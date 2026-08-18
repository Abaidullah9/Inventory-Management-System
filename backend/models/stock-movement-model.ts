import { Prisma, MovementType, MovementReferenceType } from "@prisma/client";
import { prisma } from "../config/db";

type Tx = Prisma.TransactionClient;

export interface CreateStockMovementInput {
    productId: string;
    locationId: string;
    type: MovementType;
    quantity: number;
    unitCost?: Prisma.Decimal | number | string | null;
    referenceId?: string | null;
    referenceType?: MovementReferenceType | null;
    reason?: string | null;
    performedById?: string | null;
}

/**
 * Append a row to the stock audit ledger. Always called inside the same
 * transaction as the inventory change it describes, so the ledger can never
 * drift from the actual stock.
 */
export async function createStockMovement(
    input: CreateStockMovementInput,
    tx: Tx = prisma
) {
    const { unitCost, referenceId, referenceType, reason, performedById } = input;

    return tx.stockMovement.create({
        data: {
            productId: input.productId,
            locationId: input.locationId,
            type: input.type,
            quantity: input.quantity,
            unitCost:
                unitCost === null || unitCost === undefined
                    ? null
                    : new Prisma.Decimal(unitCost),
            referenceId: referenceId ?? null,
            referenceType: referenceType ?? null,
            reason: reason ?? null,
            performedById: performedById ?? null
        }
    });
}

/**
 * Trace audit rows back to their source document (uses the referenceId index).
 * Example: all movements caused by ORDER-123, optionally filtered by type.
 */
export async function findMovementsByReference(
    referenceId: string,
    referenceType?: MovementReferenceType,
    tx: Tx = prisma
) {
    return tx.stockMovement.findMany({
        where: {
            referenceId,
            ...(referenceType !== undefined ? { referenceType } : {})
        },
        orderBy: { createdAt: "desc" }
    });
}
