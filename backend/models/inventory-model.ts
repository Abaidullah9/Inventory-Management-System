import { Prisma } from "@prisma/client";
import { prisma } from "../config/db";
import {
    InsufficientStockError,
    InventoryItemNotFoundError,
    InvalidQuantityError,
    ReservationMismatchError
} from "../utils/errors";

/**
 * Transaction client for threading: every write method accepts a tx so it can
 * run inside a `prisma.$transaction(async (tx) => { ... })` block. When called
 * without one, it uses the shared client (each statement is still atomic on its
 * own, but spans multiple statements must be wrapped by the caller).
 */
type Tx = Prisma.TransactionClient;

interface AvailableRow {
    quantityOnHand: number;
    quantityReserved: number;
}

/**
 * Defensive check at the lowest data layer: quantities are Int columns, so
 * reject zero, negatives, and fractions before they can ever reach the DB
 * (e.g. a caller bug of quantity: -5 would otherwise "succeed" through the
 * >= guard and inflate available stock).
 */
function assertPositiveQuantity(quantity: number): void {
    if (!Number.isInteger(quantity) || quantity <= 0) {
        throw new InvalidQuantityError(quantity);
    }
}

function assertNonNegativeInteger(quantity: number): void {
    if (!Number.isInteger(quantity) || quantity < 0) {
        throw new InvalidQuantityError(quantity);
    }
}

/**
 * Atomically reserve `quantity` units for a product at a location by
 * incrementing quantityReserved. Succeeds only if available stock
 * (quantityOnHand - quantityReserved) is at least `quantity`.
 *
 * The guard lives in the WHERE clause, so concurrent reservations on the same
 * row are serialized by Postgres row locking: exactly one wins.
 *
 * Throws InsufficientStockError when the guard fails.
 */
export async function reserveStock(
    productId: string,
    locationId: string,
    quantity: number,
    tx: Tx = prisma
): Promise<void> {
    assertPositiveQuantity(quantity);

    const rows = await tx.$queryRaw<AvailableRow[]>`
        UPDATE "InventoryItem"
        SET "quantityReserved" = "quantityReserved" + ${quantity},
            "updatedAt" = now()
        WHERE "productId" = ${productId}
          AND "locationId" = ${locationId}
          AND ("quantityOnHand" - "quantityReserved") >= ${quantity}
        RETURNING "quantityOnHand", "quantityReserved"
    `;

    if (rows.length === 0) {
        throw new InsufficientStockError(productId, locationId, quantity);
    }
}

/**
 * Release a previously reserved quantity back into availability
 * (order cancelled or reservation expired). Guarded so it can never drive
 * quantityReserved below zero.
 *
 * Throws ReservationMismatchError when the reserved quantity is lower than
 * requested (a reservation-bookkeeping bug, distinct from overselling).
 */
export async function releaseReservedStock(
    productId: string,
    locationId: string,
    quantity: number,
    tx: Tx = prisma
): Promise<void> {
    assertPositiveQuantity(quantity);

    const rows = await tx.$queryRaw<AvailableRow[]>`
        UPDATE "InventoryItem"
        SET "quantityReserved" = "quantityReserved" - ${quantity},
            "updatedAt" = now()
        WHERE "productId" = ${productId}
          AND "locationId" = ${locationId}
          AND "quantityReserved" >= ${quantity}
        RETURNING "quantityOnHand", "quantityReserved"
    `;

    if (rows.length === 0) {
        throw new ReservationMismatchError(productId, locationId, quantity);
    }
}

/**
 * Consume reserved stock at fulfillment time: decreases both quantityOnHand and
 * quantityReserved atomically (the SALE movement). Guarded so quantityReserved
 * can never go negative.
 *
 * Throws ReservationMismatchError when the reserved quantity is lower than
 * requested.
 */
export async function consumeReservedStock(
    productId: string,
    locationId: string,
    quantity: number,
    tx: Tx = prisma
): Promise<void> {
    assertPositiveQuantity(quantity);

    const rows = await tx.$queryRaw<AvailableRow[]>`
        UPDATE "InventoryItem"
        SET "quantityOnHand" = "quantityOnHand" - ${quantity},
            "quantityReserved" = "quantityReserved" - ${quantity},
            "updatedAt" = now()
        WHERE "productId" = ${productId}
          AND "locationId" = ${locationId}
          AND "quantityReserved" >= ${quantity}
        RETURNING "quantityOnHand", "quantityReserved"
    `;

    if (rows.length === 0) {
        throw new ReservationMismatchError(productId, locationId, quantity);
    }
}

/**
 * Receive stock from a purchase order: increases quantityOnHand and recomputes
 * the weighted average unit cost in the same statement (Phase 5 rule: no float
 * math — Prisma.Decimal throughout).
 *
 * newAverage = (oldOnHand * oldAverage + quantity * unitCost) / (oldOnHand + quantity)
 * PostgreSQL evaluates all RHS expressions against the pre-update row.
 *
 * Throws InventoryItemNotFoundError when no inventory record exists for the
 * product/location (receiving into a row that doesn't exist must not silently
 * succeed — the caller would otherwise write a StockMovement for nothing).
 */
export async function receiveStock(
    productId: string,
    locationId: string,
    quantity: number,
    unitCost: Prisma.Decimal | number | string,
    tx: Tx = prisma
): Promise<void> {
    assertPositiveQuantity(quantity);
    const cost = new Prisma.Decimal(unitCost);

    const affected = await tx.$executeRaw`
        UPDATE "InventoryItem"
        SET "quantityOnHand" = "quantityOnHand" + ${quantity},
            "averageUnitCost" = (
                "quantityOnHand" * "averageUnitCost" + ${quantity}::numeric * ${cost}
            ) / ("quantityOnHand" + ${quantity}::numeric),
            "updatedAt" = now()
        WHERE "productId" = ${productId}
          AND "locationId" = ${locationId}
    `;

    if (affected === 0) {
        throw new InventoryItemNotFoundError(productId, locationId);
    }
}

/**
 * Add stock without touching the weighted average cost (returns, transfer-in).
 * Creates the InventoryItem row when it doesn't exist yet.
 *
 * When `unitCost` is given (transfer-in), a NEW row is seeded with that cost and
 * an EXISTING row gets a weighted-average blend, mirroring receiveStock — so
 * transferred stock keeps its cost basis instead of being valued at zero.
 */
export async function addStock(
    productId: string,
    locationId: string,
    quantity: number,
    tx: Tx = prisma,
    unitCost?: Prisma.Decimal | number | string
): Promise<void> {
    assertPositiveQuantity(quantity);
    const cost = new Prisma.Decimal(unitCost ?? 0);

    await tx.$executeRaw`
        INSERT INTO "InventoryItem" (
            "id", "productId", "locationId", "quantityOnHand", "quantityReserved",
            "averageUnitCost", "reorderPoint", "createdAt", "updatedAt"
        )
        VALUES (
            gen_random_uuid(), ${productId}, ${locationId}, ${quantity}, 0,
            ${cost}, 10, now(), now()
        )
        ON CONFLICT ("productId", "locationId")
        DO UPDATE SET
            "quantityOnHand" = "InventoryItem"."quantityOnHand" + ${quantity},
            "averageUnitCost" = (
                "InventoryItem"."quantityOnHand" * "InventoryItem"."averageUnitCost"
                + ${quantity}::numeric * ${cost}
            ) / ("InventoryItem"."quantityOnHand" + ${quantity}::numeric),
            "updatedAt" = now()
    `;
}

/**
 * Remove stock from on hand with a guard (transfer-out).
 * Throws InventoryItemNotFoundError when the row is missing or on hand is too low.
 */
export async function removeStock(
    productId: string,
    locationId: string,
    quantity: number,
    tx: Tx = prisma
): Promise<void> {
    assertPositiveQuantity(quantity);

    const rows = await tx.$queryRaw<AvailableRow[]>`
        UPDATE "InventoryItem"
        SET "quantityOnHand" = "quantityOnHand" - ${quantity},
            "updatedAt" = now()
        WHERE "productId" = ${productId}
          AND "locationId" = ${locationId}
          AND "quantityOnHand" >= ${quantity}
        RETURNING "quantityOnHand", "quantityReserved"
    `;

    if (rows.length === 0) {
        throw new InventoryItemNotFoundError(productId, locationId);
    }
}

/**
 * Force quantityOnHand to a physical count (cycle-count adjustment).
 * Returns the delta (newCount - previous) so the caller can record it.
 */
export async function setOnHand(
    productId: string,
    locationId: string,
    newCount: number,
    tx: Tx = prisma
): Promise<number> {
    assertNonNegativeInteger(newCount);

    const current = await tx.inventoryItem.findUnique({
        where: { productId_locationId: { productId, locationId } },
        select: { quantityOnHand: true }
    });
    if (!current) {
        throw new InventoryItemNotFoundError(productId, locationId);
    }

    const delta = newCount - current.quantityOnHand;
    await tx.$executeRaw`
        UPDATE "InventoryItem"
        SET "quantityOnHand" = ${newCount},
            "updatedAt" = now()
        WHERE "productId" = ${productId}
          AND "locationId" = ${locationId}
    `;
    return delta;
}
