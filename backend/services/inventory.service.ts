import { z } from "zod";
import { MovementReferenceType, MovementType } from "@prisma/client";
import { prisma } from "../config/db";
import { logger } from "../utils/logger";
import { addStock, setOnHand } from "../models/inventory-model";

export const adjustSchema = z.object({
    productId: z.string().min(1, "productId is required"),
    locationId: z.string().min(1, "locationId is required"),
    newCount: z.number().int().min(0, "newCount must be a non-negative integer"),
    reason: z.string().optional().default("cycle count")
});

export const returnSchema = z.object({
    productId: z.string().min(1, "productId is required"),
    locationId: z.string().min(1, "locationId is required"),
    quantity: z.number().int().positive("quantity must be positive"),
    condition: z.enum(["RESELLABLE", "DAMAGED"]).default("RESELLABLE")
});

export type AdjustInput = z.infer<typeof adjustSchema>;
export type ReturnInput = z.infer<typeof returnSchema>;

const movementTypes = Object.values(MovementType) as [MovementType, ...MovementType[]];
const referenceTypes = Object.values(MovementReferenceType) as [
    MovementReferenceType,
    ...MovementReferenceType[]
];

/** Query filters for the stock-movement audit trail. */
export const movementsQuerySchema = z.object({
    referenceType: z.enum(referenceTypes).optional(),
    referenceId: z.string().min(1, "referenceId must be a non-empty string").optional(),
    productId: z.string().min(1, "productId must be a non-empty string").optional(),
    locationId: z.string().min(1, "locationId must be a non-empty string").optional(),
    type: z.enum(movementTypes).optional(),
    performedById: z.string().min(1, "performedById must be a non-empty string").optional(),
    limit: z.coerce.number().int().min(1).max(200).default(50),
    offset: z.coerce.number().int().min(0).default(0)
});

export type MovementsQuery = z.infer<typeof movementsQuerySchema>;

/**
 * Query the stock audit ledger. Every filter is optional; referenceId hits the
 * @@index([referenceId]) so tracing a source document stays cheap.
 */
export const listMovements = (query: MovementsQuery) => {
    const {
        referenceType,
        referenceId,
        productId,
        locationId,
        type,
        performedById,
        limit,
        offset
    } = query;

    return prisma.stockMovement.findMany({
        where: {
            ...(referenceType ? { referenceType } : {}),
            ...(referenceId ? { referenceId } : {}),
            ...(productId ? { productId } : {}),
            ...(locationId ? { locationId } : {}),
            ...(type ? { type } : {}),
            ...(performedById ? { performedById } : {})
        },
        include: {
            product: { select: { id: true, sku: true, name: true } },
            location: { select: { id: true, name: true, type: true } },
            performedBy: { select: { id: true, email: true, role: true } }
        },
        orderBy: { createdAt: "desc" },
        skip: offset,
        take: limit
    });
};

/** Map an inventory row to its API shape with quantityAvailable computed on the fly. */
export const withAvailable = <T extends { quantityOnHand: number; quantityReserved: number }>(
    item: T
) => ({
    ...item,
    quantityAvailable: item.quantityOnHand - item.quantityReserved
});

export const listInventory = (productId?: string, locationId?: string) =>
    prisma.inventoryItem.findMany({
        where: {
            ...(productId ? { productId } : {}),
            ...(locationId ? { locationId } : {})
        },
        include: { product: { select: { id: true, sku: true, name: true } }, location: true },
        orderBy: [{ locationId: "asc" }, { productId: "asc" }]
    });

export const availableForProduct = (productId: string) =>
    prisma.inventoryItem.findMany({
        where: { productId },
        include: { location: true },
        orderBy: { location: { priority: "asc" } }
    });

/** Cycle-count adjustment: force onHand to the physical count (admin). */

export async function adjustStock(input: AdjustInput, performedById: string) {
    const result = await prisma.$transaction(async (tx) => {
        const delta = await setOnHand(input.productId, input.locationId, input.newCount, tx);

        if (delta !== 0) {
            await tx.stockMovement.create({
                data: {
                    productId: input.productId,
                    locationId: input.locationId,
                    type: "ADJUSTMENT",
                    quantity: delta,
                    reason: input.reason,
                    referenceType: "ADJUSTMENT",
                    performedById
                }
            });
        }

        return tx.inventoryItem.findUniqueOrThrow({
            where: {
                productId_locationId: {
                    productId: input.productId,
                    locationId: input.locationId
                }
            }
        });
    });

    logger.info({ productId: input.productId, locationId: input.locationId }, "stock adjusted");
    return result;
}

/** Return stock: resellable goes back on hand, damaged is tracked as RETURN_DAMAGED. */
export async function returnStock(input: ReturnInput, performedById: string) {
    const type = input.condition === "RESELLABLE" ? "RETURN_RESELLABLE" : "RETURN_DAMAGED";

    return prisma.$transaction(async (tx) => {
        await addStock(input.productId, input.locationId, input.quantity, tx);

        await tx.stockMovement.create({
            data: {
                productId: input.productId,
                locationId: input.locationId,
                type,
                quantity: input.quantity,
                referenceType: "ORDER",
                reason: `return: ${input.condition.toLowerCase()}`,
                performedById
            }
        });

        return tx.inventoryItem.findUniqueOrThrow({
            where: {
                productId_locationId: {
                    productId: input.productId,
                    locationId: input.locationId
                }
            }
        });
    });
}
