import "dotenv/config";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { prisma } from "../config/db";
import { reserveStock } from "../models/inventory-model";
import { InsufficientStockError } from "../utils/errors";

/**
 * Phase 2 spike: 10 concurrent reserveStock(1) calls at exactly 1 unit of stock.
 *
 * If the reserve guard is NOT atomic (e.g. read-then-write), two or more callers
 * can both read "1 unit available" and both succeed → reserved ends at 2+, the
 * spike fails. The WHERE-clause guard in reserveStock serializes on the row
 * lock, so exactly one caller wins.
 */
const SKU = `SPIKE-${Date.now()}`;

let productId: string;
let locationId: string;

beforeAll(async () => {
    const location = await prisma.location.create({
        data: { name: `Spike Location ${SKU}`, type: "WAREHOUSE" }
    });
    locationId = location.id;

    const product = await prisma.product.create({
        data: { sku: SKU, name: "Spike Product", price: "100.00" }
    });
    productId = product.id;

    await prisma.inventoryItem.create({
        data: { productId, locationId, quantityOnHand: 1, quantityReserved: 0 }
    });
});

afterAll(async () => {
    await prisma.inventoryItem.deleteMany({ where: { productId } });
    await prisma.product.delete({ where: { id: productId } });
    await prisma.location.delete({ where: { id: locationId } });
    await prisma.$disconnect();
});

describe("Phase 2 spike — concurrent reserveStock", () => {
    it("exactly one of 10 concurrent reserveStock(1) calls wins at 1 unit of stock", async () => {
        const attempts = Array.from({ length: 10 }, () =>
            reserveStock(productId, locationId, 1)
        );

        const results = await Promise.allSettled(attempts);

        const fulfilled = results.filter((r) => r.status === "fulfilled");
        const rejected = results.filter(
            (r): r is PromiseRejectedResult => r.status === "rejected"
        );

        expect(fulfilled).toHaveLength(1);
        expect(rejected).toHaveLength(9);
        for (const r of rejected) {
            expect(r.reason).toBeInstanceOf(InsufficientStockError);
        }

        const row = await prisma.inventoryItem.findUniqueOrThrow({
            where: { productId_locationId: { productId, locationId } },
            select: { quantityOnHand: true, quantityReserved: true }
        });
        expect(row.quantityReserved).toBe(1);
        expect(row.quantityOnHand).toBe(1);
    });
});
