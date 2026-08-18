import { z } from "zod";
import { prisma } from "../config/db";
import { NotFoundError } from "../utils/errors";

export const locationSchema = z.object({
    name: z.string().min(1, "name is required"),
    type: z.enum(["WAREHOUSE", "RETAIL"]).default("WAREHOUSE"),
    priority: z.number().int().min(0).default(0)
});

export type LocationInput = z.infer<typeof locationSchema>;

export const listLocations = () =>
    prisma.location.findMany({ where: { isActive: true }, orderBy: { priority: "asc" } });

export const getLocation = async (id: string) => {
    const location = await prisma.location.findFirst({ where: { id, isActive: true } });
    if (!location) {
        throw new NotFoundError("Location");
    }
    return location;
};

export const createLocation = (input: LocationInput) =>
    prisma.location.create({
        data: {
            name: input.name,
            type: input.type,
            priority: input.priority
        }
    });

export const updateLocation = async (id: string, input: LocationInput) => {
    await getLocation(id);
    return prisma.location.update({
        where: { id },
        data: {
            name: input.name,
            type: input.type,
            priority: input.priority
        }
    });
};

export const deleteLocation = async (id: string) => {
    await getLocation(id);
    return prisma.location.update({ where: { id }, data: { isActive: false } });
};
