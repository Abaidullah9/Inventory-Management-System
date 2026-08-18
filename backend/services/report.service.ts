import { Prisma } from "@prisma/client";
import { prisma } from "../config/db";

/** Stock valuation: on-hand × weighted average cost, per product and in total. */
export const stockValuation = async () => {
    const items = await prisma.inventoryItem.findMany({
        include: {
            product: { select: { id: true, sku: true, name: true } },
            location: { select: { id: true, name: true } }
        }
    });

    const perProduct = new Map<
        string,
        {
            productId: string;
            sku: string;
            name: string;
            quantityOnHand: number;
            value: Prisma.Decimal;
        }
    >();
    let total = new Prisma.Decimal(0);

    for (const item of items) {
        const value = new Prisma.Decimal(item.averageUnitCost ?? 0).mul(item.quantityOnHand);
        total = total.add(value);

        const entry = perProduct.get(item.productId) ?? {
            productId: item.productId,
            sku: item.product.sku,
            name: item.product.name,
            quantityOnHand: 0,
            value: new Prisma.Decimal(0)
        };
        entry.quantityOnHand += item.quantityOnHand;
        entry.value = entry.value.add(value);
        perProduct.set(item.productId, entry);
    }

    return { total, perProduct: Array.from(perProduct.values()) };
};

/** Cost of goods sold: the SALE movements carry negative quantity, so negate the sum. */
export const cogs = async () => {
    const sales = await prisma.stockMovement.findMany({
        where: { type: "SALE" },
        select: { quantity: true, unitCost: true, createdAt: true }
    });

    const total = sales.reduce(
        (acc, movement) =>
            acc.sub(new Prisma.Decimal(movement.unitCost ?? 0).mul(movement.quantity)),
        new Prisma.Decimal(0)
    );

    return { total: total.neg(), count: sales.length };
};

export const lowStock = async () => {
    const items = await prisma.inventoryItem.findMany({
        include: {
            product: { select: { id: true, sku: true, name: true } },
            location: { select: { id: true, name: true } }
        }
    });

    return items
        .filter((item) => item.quantityOnHand <= item.reorderPoint)
        .map((item) => ({
            ...item,
            quantityAvailable: item.quantityOnHand - item.quantityReserved
        }));
};
