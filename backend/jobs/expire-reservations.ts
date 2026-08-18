import cron from "node-cron";
import { prisma } from "../config/db";
import { logger } from "../utils/logger";
import { releaseReservedStock } from "../models/inventory-model";

/**
 * Every minute: release ACTIVE reservations past their expiresAt — return the
 * reserved quantity to available stock and mark the reservation EXPIRED.
 */
export const startExpireReservationsJob = (): void => {
    cron.schedule("* * * * *", async () => {
        try {
            const expired = await prisma.stockReservation.findMany({
                where: { status: "ACTIVE", expiresAt: { lt: new Date() } },
                take: 100
            });
            if (expired.length === 0) {
                return;
            }

            for (const reservation of expired) {
                await prisma.$transaction(async (tx) => {
                    const row = await tx.stockReservation.findUnique({
                        where: { id: reservation.id }
                    });
                    if (!row || row.status !== "ACTIVE") {
                        return;
                    }

                    await releaseReservedStock(row.productId, row.locationId, row.quantity, tx);
                    await tx.stockReservation.update({
                        where: { id: row.id },
                        data: { status: "EXPIRED" }
                    });
                    await tx.stockMovement.create({
                        data: {
                            productId: row.productId,
                            locationId: row.locationId,
                            type: "RESERVATION_RELEASED",
                            quantity: -row.quantity,
                            referenceId: row.orderId,
                            referenceType: "ORDER"
                        }
                    });
                });
            }

            logger.info({ count: expired.length }, "expired reservations released");
        } catch (error) {
            logger.error({ error }, "expire-reservations job failed");
        }
    });
};
