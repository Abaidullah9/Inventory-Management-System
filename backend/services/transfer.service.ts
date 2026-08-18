import { z } from "zod";
import { Prisma, TransferStatus } from "@prisma/client";
import { prisma } from "../config/db";
import { logger } from "../utils/logger";
import { eventBus } from "../isc/event-emitter";
import { addStock, removeStock } from "../models/inventory-model";
import {
    InsufficientStockError,
    InvalidStateError,
    NotFoundError,
    ValidationError
} from "../utils/errors";

export const transferSchema = z.object({
    fromLocationId: z.string().min(1, "fromLocationId is required"),
    toLocationId: z.string().min(1, "toLocationId is required"),
    items: z
        .array(
            z.object({
                productId: z.string().min(1, "productId is required"),
                quantity: z.number().int().positive("quantity must be positive")
            })
        )
        .min(1, "at least one item is required")
});

export type TransferInput = z.infer<typeof transferSchema>;

const TRANSFER_TRANSITIONS: Record<TransferStatus, TransferStatus[]> = {
    PENDING: ["APPROVED", "CANCELLED"],
    APPROVED: ["IN_TRANSIT", "CANCELLED"],
    IN_TRANSIT: ["COMPLETED"],
    COMPLETED: [],
    CANCELLED: []
};

const assertTransition = (from: TransferStatus, to: TransferStatus): void => {
    if (!TRANSFER_TRANSITIONS[from].includes(to)) {
        throw new InvalidStateError(`Cannot transition transfer from ${from} to ${to}`);
    }
};

const transition = async (
    tx: Prisma.TransactionClient,
    transferId: string,
    from: TransferStatus,
    to: TransferStatus
) => {
    assertTransition(from, to);
    const result = await tx.transfer.updateMany({
        where: { id: transferId, status: from },
        data: { status: to }
    });
    if (result.count === 0) {
        throw new InvalidStateError(`Transfer is not in state ${from}`);
    }
};

export const listTransfers = () =>
    prisma.transfer.findMany({
        orderBy: { createdAt: "desc" },
        include: { items: true, fromLocation: true, toLocation: true }
    });

export const getTransfer = async (id: string) => {
    const transfer = await prisma.transfer.findUnique({
        where: { id },
        include: { items: { include: { product: true } }, fromLocation: true, toLocation: true }
    });
    if (!transfer) {
        throw new NotFoundError("Transfer");
    }
    return transfer;
};

export async function createTransfer(input: TransferInput) {
    if (input.fromLocationId === input.toLocationId) {
        throw new ValidationError("from and to locations must be different");
    }
    return prisma.$transaction(async (tx) => {
        const from = await tx.location.findUnique({ where: { id: input.fromLocationId } });
        const to = await tx.location.findUnique({ where: { id: input.toLocationId } });
        if (!from || !to) {
            throw new NotFoundError("Location");
        }

        const transfer = await tx.transfer.create({
            data: {
                fromLocationId: input.fromLocationId,
                toLocationId: input.toLocationId
            }
        });

        for (const item of input.items) {
            await tx.transferItem.create({
                data: {
                    transferId: transfer.id,
                    productId: item.productId,
                    quantity: item.quantity
                }
            });
        }

        return tx.transfer.findUniqueOrThrow({
            where: { id: transfer.id },
            include: { items: true }
        });
    });
}

export async function approveTransfer(transferId: string) {
    return prisma.$transaction(async (tx) => {
        const transfer = await tx.transfer.findUnique({
            where: { id: transferId },
            include: { items: true }
        });
        if (!transfer) {
            throw new NotFoundError("Transfer");
        }

        // availability check at the source location
        for (const item of transfer.items) {
            const inventory = await tx.inventoryItem.findUnique({
                where: {
                    productId_locationId: {
                        productId: item.productId,
                        locationId: transfer.fromLocationId
                    }
                },
                select: { quantityOnHand: true, quantityReserved: true }
            });
            const available = (inventory?.quantityOnHand ?? 0) - (inventory?.quantityReserved ?? 0);
            if (available < item.quantity) {
                throw new InsufficientStockError(item.productId, transfer.fromLocationId, item.quantity);
            }
        }

        await transition(tx, transferId, transfer.status, "APPROVED");
        return tx.transfer.findUniqueOrThrow({ where: { id: transferId }, include: { items: true } });
    });
}

export async function startTransfer(transferId: string) {
    return prisma.$transaction(async (tx) => {
        const transfer = await tx.transfer.findUnique({ where: { id: transferId } });
        if (!transfer) {
            throw new NotFoundError("Transfer");
        }
        await transition(tx, transferId, transfer.status, "IN_TRANSIT");
        return tx.transfer.findUniqueOrThrow({ where: { id: transferId }, include: { items: true } });
    });
}

export async function completeTransfer(transferId: string) {
    return prisma.$transaction(async (tx) => {
        const transfer = await tx.transfer.findUnique({
            where: { id: transferId },
            include: { items: true }
        });
        if (!transfer) {
            throw new NotFoundError("Transfer");
        }
        await transition(tx, transferId, transfer.status, "COMPLETED");

        for (const item of transfer.items) {
            // carry the source location's cost basis with the stock
            const source = await tx.inventoryItem.findUnique({
                where: {
                    productId_locationId: {
                        productId: item.productId,
                        locationId: transfer.fromLocationId
                    }
                },
                select: { averageUnitCost: true }
            });

            await removeStock(item.productId, transfer.fromLocationId, item.quantity, tx);
            await addStock(
                item.productId,
                transfer.toLocationId,
                item.quantity,
                tx,
                source?.averageUnitCost ?? 0
            );

            await tx.stockMovement.create({
                data: {
                    productId: item.productId,
                    locationId: transfer.fromLocationId,
                    type: "TRANSFER_OUT",
                    quantity: -item.quantity,
                    referenceId: transfer.id,
                    referenceType: "TRANSFER"
                }
            });
            await tx.stockMovement.create({
                data: {
                    productId: item.productId,
                    locationId: transfer.toLocationId,
                    type: "TRANSFER_IN",
                    quantity: item.quantity,
                    referenceId: transfer.id,
                    referenceType: "TRANSFER"
                }
            });
        }

        logger.info({ transferId }, "transfer completed");
        eventBus.emit("transfer-completed", { transferId });

        return tx.transfer.findUniqueOrThrow({
            where: { id: transferId },
            include: { items: true }
        });
    });
}

export async function cancelTransfer(transferId: string) {
    return prisma.$transaction(async (tx) => {
        const transfer = await tx.transfer.findUnique({ where: { id: transferId } });
        if (!transfer) {
            throw new NotFoundError("Transfer");
        }
        await transition(tx, transferId, transfer.status, "CANCELLED");
        return tx.transfer.findUniqueOrThrow({ where: { id: transferId }, include: { items: true } });
    });
}
