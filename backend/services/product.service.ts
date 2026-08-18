import { z } from "zod";
import { prisma } from "../config/db";
import { NotFoundError } from "../utils/errors";

export const productSchema = z.object({
    sku: z.string().min(1, "sku is required"),
    name: z.string().min(1, "name is required"),
    description: z.string().optional().nullable(),
    price: z.coerce.number().positive("price must be positive"),
    allowBackorder: z.boolean().default(false)
});

export type ProductInput = z.infer<typeof productSchema>;

export const listProducts = () =>
    prisma.product.findMany({ where: { isActive: true }, orderBy: { createdAt: "desc" } });

export const getProduct = async (id: string) => {
    const product = await prisma.product.findFirst({ where: { id, isActive: true } });
    if (!product) {
        throw new NotFoundError("Product");
    }
    return product;
};

export const createProduct = (input: ProductInput) =>
    prisma.product.create({
        data: {
            sku: input.sku,
            name: input.name,
            description: input.description ?? null,
            price: input.price,
            allowBackorder: input.allowBackorder
        }
    });

export const updateProduct = async (id: string, input: ProductInput) => {
    await getProduct(id);
    return prisma.product.update({
        where: { id },
        data: {
            sku: input.sku,
            name: input.name,
            description: input.description ?? null,
            price: input.price,
            allowBackorder: input.allowBackorder
        }
    });
};

export const deleteProduct = async (id: string) => {
    await getProduct(id);
    return prisma.product.update({ where: { id }, data: { isActive: false } });
};
