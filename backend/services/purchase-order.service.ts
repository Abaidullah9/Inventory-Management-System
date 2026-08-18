import { z } from "zod";
import { PurchaseOrderStatus } from "@prisma/client";
import { prisma } from "../config/db";
import { generatePONumber } from "../utils/numbers";
import { logger } from "../utils/logger";
import { eventBus } from "../isc/event-emitter";
import { receiveStock } from "../models/inventory-model";
import { InvalidStateError, NotFoundError, ValidationError } from "../utils/errors";

export const purchaseOrderSchema = z.object({
    supplierId: z.string().min(1, "supplierId is required"),
    locationId: z.string().min(1, "locationId is required"),
    items: z
        .array(
            z.object({
                productId: z.string().min(1, "productId is required"),
                quantityOrdered: z.number().int().positive("quantityOrdered must be positive"),
                unitCost: z.coerce.number().positive("unitCost must be positive")
            })
        )
        .min(1, "at least one item is required")
});

export const receiveSchema = z.object({
    items: z
        .array(
            z.object({
                id: z.string().min(1, "item id is required"),
                quantityReceived: z.number().int().positive("quantityReceived must be positive")
            })
        )
        .min(1, "at least one item to receive")
});

export type PurchaseOrderInput = z.infer<typeof purchaseOrderSchema>;
export type ReceiveInput = z.infer<typeof receiveSchema>;

const PO_TRANSITIONS: Record<PurchaseOrderStatus, PurchaseOrderStatus[]> = {
    DRAFT: ["SENT", "CANCELLED"],
    SENT: ["PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED"],
    PARTIALLY_RECEIVED: ["RECEIVED", "CANCELLED"],
    RECEIVED: ["CLOSED"],
    CLOSED: [],
    CANCELLED: []
};

const assertTransition = (from: PurchaseOrderStatus, to: PurchaseOrderStatus): void => {
    if (!PO_TRANSITIONS[from].includes(to)) {
        throw new InvalidStateError(`Cannot transition purchase order from ${from} to ${to}`);
    }
};

export const listPurchaseOrders = () =>
    prisma.purchaseOrder.findMany({
        orderBy: { createdAt: "desc" },
        include: { items: true }
    });

export const getPurchaseOrder = async (id: string) => {
    const po = await prisma.purchaseOrder.findUnique({
        where: { id },
        include: { items: { include: { product: true } }, supplier: true, location: true }
    });
    if (!po) {
        throw new NotFoundError("PurchaseOrder");
    }
    return po;
};

export async function createPurchaseOrder(input: PurchaseOrderInput) {
    return prisma.$transaction(async (tx) => {
        const supplier = await tx.supplier.findUnique({ where: { id: input.supplierId } });
        if (!supplier) {
            throw new NotFoundError("Supplier");
        }
        const location = await tx.location.findUnique({ where: { id: input.locationId } });
        if (!location) {
            throw new NotFoundError("Location");
        }

        const po = await tx.purchaseOrder.create({
            data: {
                poNumber: generatePONumber(),
                supplierId: input.supplierId,
                locationId: input.locationId
            }
        });

        for (const item of input.items) {
            await tx.purchaseOrderItem.create({
                data: {
                    purchaseOrderId: po.id,
                    productId: item.productId,
                    quantityOrdered: item.quantityOrdered,
                    unitCost: item.unitCost
                }
            });
        }

        return tx.purchaseOrder.findUniqueOrThrow({
            where: { id: po.id },
            include: { items: true }
        });
    });
}

/** Receive stock against one or more PO lines (weighted average cost update). */
export async function receivePO(poId: string, input: ReceiveInput) {
    return prisma.$transaction(async (tx) => {
        const po = await tx.purchaseOrder.findUnique({
            where: { id: poId },
            include: { items: true }
        });
        if (!po) {
            throw new NotFoundError("PurchaseOrder");
        }
        if (po.status === "CANCELLED" || po.status === "CLOSED") {
            throw new InvalidStateError(`Cannot receive a ${po.status} purchase order`);
        }
        if (po.status === "DRAFT") {
            assertTransition(po.status, "SENT");
            await tx.purchaseOrder.update({ where: { id: poId }, data: { status: "SENT" } });
        }

        for (const r of input.items) {
            const item = po.items.find((i) => i.id === r.id);
            if (!item) {
                throw new NotFoundError("PurchaseOrderItem");
            }
            if (item.quantityReceived + r.quantityReceived > item.quantityOrdered) {
                throw new ValidationError(
                    `Receiving ${r.quantityReceived} for item ${item.id} exceeds ordered ${item.quantityOrdered}`
                );
            }

            await tx.purchaseOrderItem.update({
                where: { id: item.id },
                data: { quantityReceived: { increment: r.quantityReceived } }
            });

            await receiveStock(item.productId, po.locationId, r.quantityReceived, item.unitCost, tx);

            await tx.stockMovement.create({
                data: {
                    productId: item.productId,
                    locationId: po.locationId,
                    type: "PURCHASE_RECEIPT",
                    quantity: r.quantityReceived,
                    unitCost: item.unitCost,
                    referenceId: po.id,
                    referenceType: "PURCHASE_ORDER"
                }
            });
        }

        const items = await tx.purchaseOrderItem.findMany({ where: { purchaseOrderId: po.id } });
        const allReceived = items.every((i) => i.quantityReceived >= i.quantityOrdered);
        const next = allReceived ? "RECEIVED" : "PARTIALLY_RECEIVED";
        await tx.purchaseOrder.update({ where: { id: poId }, data: { status: next } });

        logger.info({ poId, received: input.items.length }, "purchase order received");
        eventBus.emit("purchase-order-received", { poId });

        return tx.purchaseOrder.findUniqueOrThrow({
            where: { id: poId },
            include: { items: true }
        });
    });
}

export async function closePO(poId: string) {
    return prisma.$transaction(async (tx) => {
        const po = await tx.purchaseOrder.findUnique({ where: { id: poId } });
        if (!po) {
            throw new NotFoundError("PurchaseOrder");
        }
        assertTransition(po.status, "CLOSED");
        await tx.purchaseOrder.update({ where: { id: poId }, data: { status: "CLOSED" } });
        return tx.purchaseOrder.findUniqueOrThrow({ where: { id: poId } });
    });
}

export async function cancelPO(poId: string) {
    return prisma.$transaction(async (tx) => {
        const po = await tx.purchaseOrder.findUnique({ where: { id: poId } });
        if (!po) {
            throw new NotFoundError("PurchaseOrder");
        }
        assertTransition(po.status, "CANCELLED");
        await tx.purchaseOrder.update({ where: { id: poId }, data: { status: "CANCELLED" } });
        return tx.purchaseOrder.findUniqueOrThrow({ where: { id: poId } });
    });
}
