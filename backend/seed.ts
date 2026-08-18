import "dotenv/config";

import bcrypt from "bcrypt";
import { prisma } from "./config/db";

// Supplier.name and Location.name are not unique in the schema, so upsert by
// name is impossible — use find-or-create instead.
async function getOrCreateSupplier(
    name: string,
    data: { contactEmail: string; contactPhone: string }
): Promise<{ id: string; name: string }> {
    const existing = await prisma.supplier.findFirst({ where: { name } });
    if (existing) {
        return existing;
    }
    return prisma.supplier.create({ data: { name, ...data } });
}

async function getOrCreateLocation(
    name: string,
    type: "WAREHOUSE" | "RETAIL",
    priority: number
): Promise<{ id: string; name: string }> {
    const existing = await prisma.location.findFirst({ where: { name } });
    if (existing) {
        return existing;
    }
    return prisma.location.create({ data: { name, type, priority } });
}

async function getOrCreateAdmin(email: string, password: string): Promise<void> {
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
        return;
    }
    await prisma.user.create({
        data: {
            email,
            passwordHash: await bcrypt.hash(password, 10),
            role: "ADMIN",
            isActive: true
        }
    });
}

async function main(): Promise<void> {
    await prisma.$transaction(async (tx) => {
        // --- Admin user ---------------------------------------------------
        await getOrCreateAdmin("admin@example.com", "admin123");

        // --- Suppliers -----------------------------------------------------
        const abcElectronics = await getOrCreateSupplier("ABC Electronics", {
            contactEmail: "abc@electronics.com",
            contactPhone: "0300-1234567"
        });

        const techDistributors = await getOrCreateSupplier("Tech Distributors", {
            contactEmail: "sales@techdist.com",
            contactPhone: "0321-7654321"
        });

        // --- Locations -----------------------------------------------------
        const mainWarehouse = await getOrCreateLocation("Main Warehouse", "WAREHOUSE", 0);
        const downtownRetail = await getOrCreateLocation("Downtown Retail", "RETAIL", 1);

        // --- Products ------------------------------------------------------
        const products = [
            {
                sku: "IPHONE-15-128",
                name: "iPhone 15 128GB",
                description: "6.1-inch smartphone",
                price: "199999.00",
                allowBackorder: false,
                quantityOnHand: 1, // spike-ready: exactly one unit of stock
                averageUnitCost: "150000.0000",
                reorderPoint: 10
            },
            {
                sku: "MACBOOK-AIR-13",
                name: "MacBook Air 13-inch",
                description: "M2 chip, 8GB RAM, 256GB SSD",
                price: "419999.00",
                allowBackorder: false,
                quantityOnHand: 25,
                averageUnitCost: "350000.0000",
                reorderPoint: 5
            },
            {
                sku: "MOUSE-WL-001",
                name: "Wireless Mouse",
                description: "Bluetooth, rechargeable",
                price: "4999.00",
                allowBackorder: true,
                quantityOnHand: 50,
                averageUnitCost: "2500.0000",
                reorderPoint: 20
            }
        ];

        for (const p of products) {
            const product = await tx.product.upsert({
                where: { sku: p.sku },
                update: {
                    name: p.name,
                    description: p.description,
                    price: p.price,
                    allowBackorder: p.allowBackorder,
                    isActive: true
                },
                create: {
                    sku: p.sku,
                    name: p.name,
                    description: p.description,
                    price: p.price,
                    allowBackorder: p.allowBackorder,
                    isActive: true
                }
            });

            await tx.inventoryItem.upsert({
                where: {
                    productId_locationId: {
                        productId: product.id,
                        locationId: mainWarehouse.id
                    }
                },
                update: {
                    quantityOnHand: p.quantityOnHand,
                    quantityReserved: 0,
                    averageUnitCost: p.averageUnitCost,
                    reorderPoint: p.reorderPoint
                },
                create: {
                    productId: product.id,
                    locationId: mainWarehouse.id,
                    quantityOnHand: p.quantityOnHand,
                    quantityReserved: 0,
                    averageUnitCost: p.averageUnitCost,
                    reorderPoint: p.reorderPoint
                }
            });
        }

        console.log("Seeded:");
        console.log("  - Admin user: admin@example.com / admin123 (ADMIN)");
        console.log(`  - Suppliers: ${abcElectronics.name}, ${techDistributors.name}`);
        console.log(`  - Locations: ${mainWarehouse.name}, ${downtownRetail.name}`);
        console.log(`  - Products (at ${mainWarehouse.name}):`);
        for (const p of products) {
            console.log(`      ${p.sku} — ${p.name}: ${p.quantityOnHand} on hand`);
        }
    });

    await prisma.$disconnect();
}

main().catch(async (error) => {
    console.error("Seeding failed:", error);
    await prisma.$disconnect();
    process.exit(1);
});
