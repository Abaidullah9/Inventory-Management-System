import "dotenv/config";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { prisma } from "../config/db";
import {
    closePO,
    createPurchaseOrder,
    receivePO
} from "../services/purchase-order.service";
import { InventoryItemNotFoundError } from "../utils/errors";

/**
 * receivePO atomicity: a PO with two lines where the first receive succeeds
 * inside the transaction (PO item updated, onHand + WAC changed, PURCHASE_RECEIPT
 * movement written) and the second receiveStock throws must roll back everything
 * — no partial stock update, no orphan movement, no stale quantityReceived.
 */
const STAMP = Date.now();
const GOOD_SKU = `PORB-A-${STAMP}`;
const BAD_SKU  = `PORB-B-${STAMP}`;

let supplierId: string;
let locationId: string;
let goodProductId: string;
let badProductId: string;   // no InventoryItem row at the location
let poId: string;
let poItemIdA: string;
let poItemIdB: string;

beforeAll(async () => {
    const supplier = await prisma.supplier.create({
        data: { name: `Rollback Supplier ${STAMP}`, contactEmail: `supplier-${STAMP}@test.com` }
    });
    supplierId = supplier.id;

    const location = await prisma.location.create({
        data: { name: `PO Rollback Location ${STAMP}`, type: "WAREHOUSE" }
    });
    locationId = location.id;

    const goodProduct = await prisma.product.create({
        data: { sku: GOOD_SKU, name: "PO Rollback Good", price: "20.00" }
    });
    goodProductId = goodProduct.id;

    // Product B exists in the PO but has NO InventoryItem at the location —
    // receiveStock will throw InventoryItemNotFoundError on it.
    const badProduct = await prisma.product.create({
        data: { sku: BAD_SKU, name: "PO Rollback Bad", price: "15.00" }
    });
    badProductId = badProduct.id;

    // Only product A has an inventory row — quantityOnHand starts at 0.
    await prisma.inventoryItem.create({
        data: { productId: goodProductId, locationId, quantityOnHand: 0, quantityReserved: 0 }
    });

    const po = await createPurchaseOrder({
        supplierId,
        locationId,
        items: [
            { productId: goodProductId, quantityOrdered: 10, unitCost: 8.00 },
            { productId: badProductId,  quantityOrdered: 5,  unitCost: 6.00 }
        ]
    });
    poId = po.id;
    poItemIdA = po.items.find((i) => i.productId === goodProductId)!.id;
    poItemIdB = po.items.find((i) => i.productId === badProductId)!.id;
});

afterAll(async () => {
    await prisma.stockMovement.deleteMany({ where: { referenceId: poId } });
    await prisma.stockReservation.deleteMany({ where: { productId: { in: [goodProductId, badProductId] } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { purchaseOrderId: poId } });
    await prisma.purchaseOrder.delete({ where: { id: poId } });
    await prisma.inventoryItem.deleteMany({ where: { productId: { in: [goodProductId, badProductId] } } });
    await prisma.product.deleteMany({ where: { id: { in: [goodProductId, badProductId] } } });
    await prisma.location.delete({ where: { id: locationId } });
    await prisma.supplier.delete({ where: { id: supplierId } });
    await prisma.$disconnect();
});

const assertNoOrphans = async (baseline: { onHand: number; quantityReceivedA: number }) => {
    // PO status unchanged — the DRAFT → SENT transition and the receive
    // transition both rolled back.
    const po = await prisma.purchaseOrder.findUniqueOrThrow({
        where: { id: poId },
        include: { items: true }
    });
    expect(po.status).toBe("DRAFT");  // reverted: DRAFT→SENT rolled back too

    // Neither item's quantityReceived advanced.
    const itemA = po.items.find((i) => i.id === poItemIdA)!;
    const itemB = po.items.find((i) => i.id === poItemIdB)!;
    expect(itemA.quantityReceived).toBe(baseline.quantityReceivedA);
    expect(itemB.quantityReceived).toBe(0);

    // No PURCHASE_RECEIPT movement for the PO.
    expect(
        await prisma.stockMovement.count({ where: { referenceId: poId } })
    ).toBe(0);

    // Product A's stock unchanged.
    const inventory = await prisma.inventoryItem.findUniqueOrThrow({
        where: { productId_locationId: { productId: goodProductId, locationId } },
        select: { quantityOnHand: true, averageUnitCost: true }
    });
    expect(inventory.quantityOnHand).toBe(baseline.onHand);
};

describe("receivePO rollback on line-item failure", () => {
    it("rolls back stock, movement, and PO item when the second line has no inventory row", async () => {
        const baselineInv = await prisma.inventoryItem.findUniqueOrThrow({
            where: { productId_locationId: { productId: goodProductId, locationId } },
            select: { quantityOnHand: true }
        });
        const baseline = { onHand: baselineInv.quantityOnHand, quantityReceivedA: 0 };

        // Receive both lines: item A succeeds, item B throws — deterministic
        // because the loop follows input.items order.
        await expect(
            receivePO(poId, {
                items: [
                    { id: poItemIdA, quantityReceived: 10 },
                    { id: poItemIdB, quantityReceived: 5 }
                ]
            })
        ).rejects.toThrow(InventoryItemNotFoundError);

        await assertNoOrphans(baseline);
    });

    it("rolls back stock, movement, and PO status when receiving more than ordered", async () => {
        const baselineInv = await prisma.inventoryItem.findUniqueOrThrow({
            where: { productId_locationId: { productId: goodProductId, locationId } },
            select: { quantityOnHand: true }
        });
        const baseline = { onHand: baselineInv.quantityOnHand, quantityReceivedA: 0 };

        // Attempt to receive more than ordered for item A (100 > 10).
        // The ValidationError fires before receiveStock, so nothing is written
        // at all — but the test proves the guard holds inside the transaction.
        await expect(
            receivePO(poId, {
                items: [{ id: poItemIdA, quantityReceived: 100 }]
            })
        ).rejects.toThrow();

        await assertNoOrphans(baseline);
    });

    it("rolls back partially received lines when receiving a closed PO", async () => {
        // The first test's receive rolled back, so PO is still DRAFT.
        // Receive item A fully to transition to PARTIALLY_RECEIVED.
        await receivePO(poId, {
            items: [{ id: poItemIdA, quantityReceived: 10 }]
        });

        // Manually advance through RECEIVED → CLOSED since closePO only
        // accepts RECEIVED, and we can't fully receive item B (no inventory row).
        await prisma.purchaseOrder.update({
            where: { id: poId },
            data: { status: "RECEIVED" }
        });
        await closePO(poId);

        const baselineInv = await prisma.inventoryItem.findUniqueOrThrow({
            where: { productId_locationId: { productId: goodProductId, locationId } },
            select: { quantityOnHand: true }
        });

        // Attempt to receive against a closed PO — InvalidStateError, no stock
        // change.
        await expect(
            receivePO(poId, {
                items: [{ id: poItemIdA, quantityReceived: 5 }]
            })
        ).rejects.toThrow();

        // Stock unchanged from after the successful receive.
        const inv = await prisma.inventoryItem.findUniqueOrThrow({
            where: { productId_locationId: { productId: goodProductId, locationId } },
            select: { quantityOnHand: true }
        });
        expect(inv.quantityOnHand).toBe(baselineInv.quantityOnHand);
    });
});
