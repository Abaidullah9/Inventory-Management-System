import "dotenv/config";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { prisma } from "../config/db";
import { placeOrder } from "../services/order.service";
import { InsufficientStockError } from "../utils/errors";

/**
 * Concurrency spike at the order level: 5 concurrent placeOrder calls each
 * ordering 1 unit of a product that has exactly 1 unit of stock.
 *
 * Each call runs its own transaction: pickLocation reads availability, then
 * reserveStock's WHERE-clause guard (quantityOnHand - quantityReserved >= qty)
 * serializes on the row lock. Exactly one caller wins the reservation; the
 * other four re-evaluate the guard after the winner commits, find 0 available,
 * and throw InsufficientStockError — which rolls back their entire order.
 *
 * A read-then-write implementation (check availability, then update) lets two
 * callers both pass the check before either writes → two orders, two
 * reservations, quantityReserved = 2 at 1 unit of stock. This test fails then.
 */
const STAMP = Date.now();
const SKU = `ORD-CONC-${STAMP}`;
const CONCURRENCY = 5;

let customerId: string;
let locationId: string;
let productId: string;

beforeAll(async () => {
    const customer = await prisma.user.create({
        data: {
            email: `order-concurrency-${STAMP}@example.com`,
            passwordHash: "not-checked-in-this-test",
            role: "CUSTOMER"
        }
    });
    customerId = customer.id;

    const location = await prisma.location.create({
        data: { name: `Order Concurrency Location ${STAMP}`, type: "WAREHOUSE" }
    });
    locationId = location.id;

    // allowBackorder defaults to false — a losing call must throw
    // InsufficientStockError, not silently become a BACKORDERED order.
    const product = await prisma.product.create({
        data: { sku: SKU, name: "Order Concurrency Product", price: "25.00" }
    });
    productId = product.id;

    await prisma.inventoryItem.create({
        data: { productId, locationId, quantityOnHand: 1, quantityReserved: 0 }
    });
});

afterAll(async () => {
    await prisma.stockMovement.deleteMany({ where: { productId } });
    await prisma.stockReservation.deleteMany({ where: { productId } });
    await prisma.orderItem.deleteMany({ where: { productId } });
    await prisma.order.deleteMany({ where: { customerId } });
    await prisma.inventoryItem.deleteMany({ where: { productId } });
    await prisma.product.delete({ where: { id: productId } });
    await prisma.location.delete({ where: { id: locationId } });
    await prisma.user.delete({ where: { id: customerId } });
    await prisma.$disconnect();
});

describe("concurrent placeOrder — no overselling", () => {
    it("exactly one of 5 concurrent placeOrder(1) calls wins at 1 unit of stock", async () => {
        const attempts = Array.from({ length: CONCURRENCY }, () =>
            placeOrder({ items: [{ productId, quantity: 1 }] }, customerId)
        );

        const results = await Promise.allSettled(attempts);

        const fulfilled = results.filter((r) => r.status === "fulfilled");
        const rejected = results.filter(
            (r): r is PromiseRejectedResult => r.status === "rejected"
        );

        expect(fulfilled).toHaveLength(1);
        expect(rejected).toHaveLength(CONCURRENCY - 1);
        for (const r of rejected) {
            expect(r.reason).toBeInstanceOf(InsufficientStockError);
        }

        // --- the winner's transaction is the ONLY one that committed ---

        expect(await prisma.order.count({ where: { customerId } })).toBe(1);
        expect(await prisma.orderItem.count({ where: { productId } })).toBe(1);
        expect(
            await prisma.stockReservation.count({ where: { productId } })
        ).toBe(1);
        expect(
            await prisma.stockMovement.count({ where: { productId } })
        ).toBe(1);

        // Exactly 1 of the 1 available units is reserved — nothing oversold.
        const inventory = await prisma.inventoryItem.findUniqueOrThrow({
            where: { productId_locationId: { productId, locationId } },
            select: { quantityOnHand: true, quantityReserved: true }
        });
        expect(inventory.quantityOnHand).toBe(1);
        expect(inventory.quantityReserved).toBe(1);
    });
});
