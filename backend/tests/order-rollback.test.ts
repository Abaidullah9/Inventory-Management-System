import "dotenv/config";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { prisma } from "../config/db";
import { releaseReservedStock } from "../models/inventory-model";
import { payOrder, placeOrder, shipOrder } from "../services/order.service";
import {
    InsufficientStockError,
    ProductNotFoundError,
    ReservationMismatchError
} from "../utils/errors";

/**
 * placeOrder atomicity: an order with two lines where line 1 succeeds inside
 * the transaction (order + item + reservation + RESERVATION_PLACED movement +
 * reserved stock) and line 2 throws must roll back EVERYTHING. No orphan
 * order, order item, reservation, or stock movement may survive, and the
 * reserved stock must be returned to the row.
 */
const STAMP = Date.now();
const GOOD_SKU = `RB-GOOD-${STAMP}`;
const BAD_SKU = `RB-BAD-${STAMP}`;
const SHIP_SKU = `RB-SHIP-${STAMP}`;

let customerId: string;
let locationId: string;
let goodProductId: string;
let badProductId: string;
let shipProductId: string;

beforeAll(async () => {
    const customer = await prisma.user.create({
        data: {
            email: `rollback-${STAMP}@example.com`,
            passwordHash: "not-checked-in-this-test",
            role: "CUSTOMER"
        }
    });
    customerId = customer.id;

    const location = await prisma.location.create({
        data: { name: `Rollback Location ${STAMP}`, type: "WAREHOUSE" }
    });
    locationId = location.id;

    const goodProduct = await prisma.product.create({
        data: { sku: GOOD_SKU, name: "Rollback Good Product", price: "10.00" }
    });
    goodProductId = goodProduct.id;

    // Second line product has NO sellable stock and backorders disabled, so
    // placeOrder throws InsufficientStockError mid-transaction.
    const badProduct = await prisma.product.create({
        data: { sku: BAD_SKU, name: "Rollback Bad Product", price: "20.00" }
    });
    badProductId = badProduct.id;

    // Dedicated product for the shipOrder mid-consumption test: two lines of
    // this product reserve 2 + 3 = 5 units, and onHand 10 leaves headroom.
    const shipProduct = await prisma.product.create({
        data: { sku: SHIP_SKU, name: "Rollback Ship Product", price: "30.00" }
    });
    shipProductId = shipProduct.id;

    await prisma.inventoryItem.create({
        data: { productId: goodProductId, locationId, quantityOnHand: 5, quantityReserved: 0 }
    });
    await prisma.inventoryItem.create({
        data: { productId: badProductId, locationId, quantityOnHand: 0, quantityReserved: 0 }
    });
    await prisma.inventoryItem.create({
        data: { productId: shipProductId, locationId, quantityOnHand: 10, quantityReserved: 0 }
    });
});

afterAll(async () => {
    const allProducts = [goodProductId, badProductId, shipProductId];
    await prisma.stockMovement.deleteMany({ where: { productId: { in: allProducts } } });
    await prisma.stockReservation.deleteMany({ where: { productId: { in: allProducts } } });
    await prisma.orderItem.deleteMany({ where: { productId: { in: allProducts } } });
    await prisma.order.deleteMany({ where: { customerId } });
    await prisma.inventoryItem.deleteMany({ where: { productId: { in: allProducts } } });
    await prisma.product.deleteMany({ where: { id: { in: allProducts } } });
    await prisma.location.delete({ where: { id: locationId } });
    await prisma.user.delete({ where: { id: customerId } });
    await prisma.$disconnect();
});

const assertNoOrphans = async () => {
    // No order ever committed for this customer.
    expect(await prisma.order.count({ where: { customerId } })).toBe(0);

    // Nothing left behind for either product in any dependent table.
    expect(
        await prisma.orderItem.count({ where: { productId: { in: [goodProductId, badProductId] } } })
    ).toBe(0);
    expect(
        await prisma.stockReservation.count({ where: { productId: { in: [goodProductId, badProductId] } } })
    ).toBe(0);
    expect(
        await prisma.stockMovement.count({ where: { productId: { in: [goodProductId, badProductId] } } })
    ).toBe(0);

    // The successful line's reservation was rolled back: nothing is reserved
    // and on-hand quantity is untouched.
    const good = await prisma.inventoryItem.findUniqueOrThrow({
        where: { productId_locationId: { productId: goodProductId, locationId } },
        select: { quantityOnHand: true, quantityReserved: true }
    });
    expect(good.quantityReserved).toBe(0);
    expect(good.quantityOnHand).toBe(5);
};

describe("placeOrder rollback on line-item failure", () => {
    it("rolls back completely when the second line has insufficient stock", async () => {
        await expect(
            placeOrder(
                {
                    items: [
                        { productId: goodProductId, quantity: 2 },
                        { productId: badProductId, quantity: 1 }
                    ]
                },
                customerId
            )
        ).rejects.toBeInstanceOf(InsufficientStockError);

        await assertNoOrphans();
    });

    it("rolls back completely when the second line references a missing product", async () => {
        const missingProductId = "00000000-0000-0000-0000-000000000000";

        await expect(
            placeOrder(
                {
                    items: [
                        { productId: goodProductId, quantity: 2 },
                        { productId: missingProductId, quantity: 1 }
                    ]
                },
                customerId
            )
        ).rejects.toBeInstanceOf(ProductNotFoundError);

        await assertNoOrphans();
    });
});

describe("shipOrder rollback mid-consumption", () => {
    it("rolls back consumeReservedStock + SALE movement when a later reservation fails", async () => {
        // Two lines of the SAME product reserve 2 + 3 = 5 units total (two
        // ACTIVE reservations). Pay to enter a shippable state.
        const order = await placeOrder(
            { items: [{ productId: shipProductId, quantity: 2 }, { productId: shipProductId, quantity: 3 }] },
            customerId
        );
        await payOrder(order.id);

        // Simulate the reservation-expiry cron racing shipOrder: it released 2
        // units of reserved stock while the reservations are still ACTIVE.
        // quantityReserved drops 5 -> 3, so whichever reservation shipOrder
        // consumes first succeeds, and the SECOND one always fails. This release
        // is a committed standalone write — it is the pre-ship baseline that
        // the rollback must restore, not something shipOrder should undo.
        await releaseReservedStock(shipProductId, locationId, 2);
        const baseline = await prisma.inventoryItem.findUniqueOrThrow({
            where: { productId_locationId: { productId: shipProductId, locationId } },
            select: { quantityOnHand: true, quantityReserved: true }
        });
        expect(baseline.quantityReserved).toBe(3);

        await expect(shipOrder(order.id, customerId)).rejects.toBeInstanceOf(
            ReservationMismatchError
        );

        // --- full rollback: nothing about the failed ship may survive ---

        // Order still exists and never left PAID.
        const after = await prisma.order.findUniqueOrThrow({
            where: { id: order.id },
            include: { items: true, reservations: true }
        });
        expect(after.status).toBe("PAID");
        expect(await prisma.order.count({ where: { customerId } })).toBe(1);

        // Neither reservation was consumed.
        expect(after.reservations).toHaveLength(2);
        for (const reservation of after.reservations) {
            expect(reservation.status).toBe("ACTIVE");
        }

        // No line was fulfilled.
        for (const item of after.items) {
            expect(item.quantityFulfilled).toBe(0);
        }

        // No SALE movement was written; only placeOrder's two committed
        // RESERVATION_PLACED rows remain.
        const movements = await prisma.stockMovement.findMany({
            where: { referenceId: order.id }
        });
        expect(movements).toHaveLength(2);
        for (const movement of movements) {
            expect(movement.type).toBe("RESERVATION_PLACED");
        }

        // Stock restored to exactly the pre-ship baseline (reserved 3, on hand
        // 10). If consumeReservedStock had NOT rolled back, reserved would be 1
        // or 0 — this proves the consumption + SALE movement were undone.
        const inventory = await prisma.inventoryItem.findUniqueOrThrow({
            where: { productId_locationId: { productId: shipProductId, locationId } },
            select: { quantityOnHand: true, quantityReserved: true }
        });
        expect(inventory.quantityReserved).toBe(baseline.quantityReserved);
        expect(inventory.quantityOnHand).toBe(baseline.quantityOnHand);
    });
});
