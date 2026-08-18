import { z } from "zod";
import { OrderStatus, Prisma } from "@prisma/client";
import { prisma } from "../config/db";
import { env } from "../config/env";
import { generateOrderNumber } from "../utils/numbers";
import { logger } from "../utils/logger";
import { eventBus } from "../isc/event-emitter";
import {
    consumeReservedStock,
    releaseReservedStock,
    reserveStock
} from "../models/inventory-model";
import {
    InsufficientStockError,
    InvalidStateError,
    NotFoundError,
    ProductNotFoundError
} from "../utils/errors";

export const placeOrderSchema = z.object({
    items: z
        .array(
            z.object({
                productId: z.string().min(1, "productId is required"),
                quantity: z.number().int().positive("quantity must be a positive integer")
            })
        )
        .min(1, "at least one item is required"),
    preferredLocationId: z.string().min(1).optional().nullable()
});

export type PlaceOrderInput = z.infer<typeof placeOrderSchema>;

type Tx = Prisma.TransactionClient;

// --- order status state machine ---------------------------------------------
const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
    PENDING: ["PAID", "CANCELLED"],
    PAID: ["PICKING", "PARTIALLY_FULFILLED", "SHIPPED", "CANCELLED"],
    PICKING: ["PACKED", "CANCELLED"],
    PACKED: ["SHIPPED", "CANCELLED"],
    SHIPPED: ["DELIVERED"],
    DELIVERED: [],
    PARTIALLY_FULFILLED: ["SHIPPED", "CANCELLED"],
    BACKORDERED: ["PENDING", "PAID", "CANCELLED"],
    CANCELLED: []
};

const assertTransition = (from: OrderStatus, to: OrderStatus): void => {
    if (!ORDER_TRANSITIONS[from].includes(to)) {
        throw new InvalidStateError(`Cannot transition order from ${from} to ${to}`);
    }
};

const transitionStatus = async (
    tx: Tx,
    orderId: string,
    from: OrderStatus,
    to: OrderStatus
): Promise<void> => {
    assertTransition(from, to);
    const result = await tx.order.updateMany({
        where: { id: orderId, status: from },
        data: { status: to }
    });
    if (result.count === 0) {
        throw new InvalidStateError(`Order is not in state ${from}`);
    }
};

/** Pick the best location for a product: preferred first, then priority. */
const pickLocation = async (
    tx: Tx,
    productId: string,
    quantity: number,
    preferredLocationId: string | null
): Promise<string | null> => {
    const rows = await tx.$queryRaw<Array<{ locationId: string }>>`
        SELECT ii."locationId"
        FROM "InventoryItem" ii
        JOIN "Location" l ON l."id" = ii."locationId"
        WHERE ii."productId" = ${productId}
          AND l."isActive" = true
          AND (ii."quantityOnHand" - ii."quantityReserved") >= ${quantity}
        ORDER BY (ii."locationId" = ${preferredLocationId}) DESC, l."priority" ASC
        LIMIT 1
    `;
    return rows[0]?.locationId ?? null;
};

const getUnitCost = async (tx: Tx, productId: string, locationId: string | null) => {
    if (!locationId) {
        return new Prisma.Decimal(0);
    }
    const item = await tx.inventoryItem.findUnique({
        where: { productId_locationId: { productId, locationId } },
        select: { averageUnitCost: true }
    });
    return item?.averageUnitCost ?? new Prisma.Decimal(0);
};

export async function placeOrder(input: PlaceOrderInput, customerId: string) {
    const expiresAt = new Date(Date.now() + env.reservationTtlMinutes * 60_000);

    const result = await prisma.$transaction(async (tx) => {
        const order = await tx.order.create({
            data: {
                orderNumber: generateOrderNumber(),
                customerId,
                preferredLocationId: input.preferredLocationId ?? null
            }
        });

        let anyBackordered = false;

        for (const item of input.items) {
            const product = await tx.product.findUnique({ where: { id: item.productId } });
            if (!product) {
                throw new ProductNotFoundError(item.productId);
            }

            const locationId = await pickLocation(
                tx,
                item.productId,
                item.quantity,
                input.preferredLocationId ?? null
            );
            const unitCost = await getUnitCost(tx, item.productId, locationId);

            const orderItem = await tx.orderItem.create({
                data: {
                    orderId: order.id,
                    productId: item.productId,
                    quantity: item.quantity,
                    unitPrice: product.price,
                    unitCost
                }
            });

            if (locationId) {
                await reserveStock(item.productId, locationId, item.quantity, tx);

                await tx.stockReservation.create({
                    data: {
                        orderId: order.id,
                        orderItemId: orderItem.id,
                        productId: item.productId,
                        locationId,
                        quantity: item.quantity,
                        expiresAt
                    }
                });

                await tx.stockMovement.create({
                    data: {
                        productId: item.productId,
                        locationId,
                        type: "RESERVATION_PLACED",
                        quantity: item.quantity,
                        referenceId: order.id,
                        referenceType: "ORDER",
                        performedById: customerId
                    }
                });
            } else {
                if (!product.allowBackorder) {
                    throw new InsufficientStockError(item.productId, "any active location", item.quantity);
                }
                anyBackordered = true;
                await tx.orderItem.update({
                    where: { id: orderItem.id },
                    data: { quantityBackordered: item.quantity }
                });
            }
        }

        await tx.order.update({
            where: { id: order.id },
            data: { status: anyBackordered ? "BACKORDERED" : "PENDING" }
        });

        return tx.order.findUniqueOrThrow({
            where: { id: order.id },
            include: { items: true, reservations: true }
        });
    });

    logger.info(
        { orderId: result.id, orderNumber: result.orderNumber, customerId },
        "order placed"
    );
    eventBus.emit("order-placed", { orderId: result.id, orderNumber: result.orderNumber });

    return result;
}

export const listOrders = (customerId?: string) =>
    prisma.order.findMany({
        where: customerId ? { customerId } : {},
        orderBy: { createdAt: "desc" },
        include: { items: true }
    });

export const getOrder = async (id: string) => {
    const order = await prisma.order.findUnique({
        where: { id },
        include: { items: { include: { product: true } }, reservations: true }
    });
    if (!order) {
        throw new NotFoundError("Order");
    }
    return order;
};

export async function payOrder(orderId: string) {
    return prisma.$transaction(async (tx) => {
        const order = await tx.order.findUnique({ where: { id: orderId } });
        if (!order) {
            throw new NotFoundError("Order");
        }
        await transitionStatus(tx, orderId, order.status, "PAID");
        return tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
    });
}

export async function shipOrder(orderId: string, performedById: string) {
    return prisma.$transaction(async (tx) => {
        const order = await tx.order.findUnique({
            where: { id: orderId },
            include: {
                items: true,
                reservations: { where: { status: "ACTIVE" } }
            }
        });
        if (!order) {
            throw new NotFoundError("Order");
        }
        const current = order.status as OrderStatus;
        if (!["PAID", "PICKING", "PACKED"].includes(current)) {
            throw new InvalidStateError(`Cannot ship order in state ${current}`);
        }

        for (const reservation of order.reservations) {
            const orderItem = order.items.find((i) => i.id === reservation.orderItemId);

            await consumeReservedStock(
                reservation.productId,
                reservation.locationId,
                reservation.quantity,
                tx
            );
            await tx.stockReservation.update({
                where: { id: reservation.id },
                data: { status: "CONSUMED" }
            });
            await tx.stockMovement.create({
                data: {
                    productId: reservation.productId,
                    locationId: reservation.locationId,
                    type: "SALE",
                    quantity: -reservation.quantity,
                    unitCost: orderItem?.unitCost ?? new Prisma.Decimal(0),
                    referenceId: order.id,
                    referenceType: "ORDER",
                    performedById
                }
            });
            await tx.orderItem.update({
                where: { id: reservation.orderItemId },
                data: { quantityFulfilled: { increment: reservation.quantity } }
            });
        }

        const items = await tx.orderItem.findMany({ where: { orderId: order.id } });
        const allFulfilled = items.every((i) => i.quantityFulfilled >= i.quantity);
        const to: OrderStatus = allFulfilled ? "SHIPPED" : "PARTIALLY_FULFILLED";
        await transitionStatus(tx, orderId, current, to);

        logger.info({ orderId, performedById }, "order shipped");

        return tx.order.findUniqueOrThrow({
            where: { id: orderId },
            include: { items: true, reservations: true }
        });
    });
}

export async function cancelOrder(orderId: string) {
    return prisma.$transaction(async (tx) => {
        const order = await tx.order.findUnique({
            where: { id: orderId },
            include: { reservations: { where: { status: "ACTIVE" } } }
        });
        if (!order) {
            throw new NotFoundError("Order");
        }
        const current = order.status as OrderStatus;
        await transitionStatus(tx, orderId, current, "CANCELLED");

        for (const reservation of order.reservations) {
            await releaseReservedStock(
                reservation.productId,
                reservation.locationId,
                reservation.quantity,
                tx
            );
            await tx.stockReservation.update({
                where: { id: reservation.id },
                data: { status: "RELEASED" }
            });
            await tx.stockMovement.create({
                data: {
                    productId: reservation.productId,
                    locationId: reservation.locationId,
                    type: "RESERVATION_RELEASED",
                    quantity: -reservation.quantity,
                    referenceId: order.id,
                    referenceType: "ORDER"
                }
            });
        }

        logger.info({ orderId }, "order cancelled");
        eventBus.emit("order-cancelled", { orderId });

        return tx.order.findUniqueOrThrow({
            where: { id: orderId },
            include: { reservations: true }
        });
    });
}

export async function deliverOrder(orderId: string) {
    return prisma.$transaction(async (tx) => {
        const order = await tx.order.findUnique({ where: { id: orderId } });
        if (!order) {
            throw new NotFoundError("Order");
        }
        await transitionStatus(tx, orderId, order.status, "DELIVERED");
        return tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
    });
}
