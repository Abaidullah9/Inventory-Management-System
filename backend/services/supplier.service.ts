import { z } from "zod";
import { prisma } from "../config/db";
import { NotFoundError } from "../utils/errors";

export const supplierSchema = z.object({
    name: z.string().min(1, "name is required"),
    contactEmail: z.string().email("invalid email").optional().nullable(),
    contactPhone: z.string().optional().nullable()
});

export type SupplierInput = z.infer<typeof supplierSchema>;

export const listSuppliers = () =>
    prisma.supplier.findMany({ where: { isActive: true }, orderBy: { createdAt: "desc" } });

export const getSupplier = async (id: string) => {
    const supplier = await prisma.supplier.findFirst({ where: { id, isActive: true } });
    if (!supplier) {
        throw new NotFoundError("Supplier");
    }
    return supplier;
};

export const createSupplier = (input: SupplierInput) =>
    prisma.supplier.create({
        data: {
            name: input.name,
            contactEmail: input.contactEmail ?? null,
            contactPhone: input.contactPhone ?? null
        }
    });

export const updateSupplier = async (id: string, input: SupplierInput) => {
    await getSupplier(id);
    return prisma.supplier.update({
        where: { id },
        data: {
            name: input.name,
            contactEmail: input.contactEmail ?? null,
            contactPhone: input.contactPhone ?? null
        }
    });
};

export const deleteSupplier = async (id: string) => {
    await getSupplier(id);
    return prisma.supplier.update({ where: { id }, data: { isActive: false } });
};
