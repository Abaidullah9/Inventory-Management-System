import cron from "node-cron";
import { prisma } from "../config/db";
import { logger } from "../utils/logger";
import { eventBus } from "../isc/event-emitter";

/** Every 5 minutes: emit a low-stock event for items at or below their reorder point. */
export const startLowStockAlertsJob = (): void => {
    cron.schedule("*/5 * * * *", async () => {
        try {
            const items = await prisma.inventoryItem.findMany({
                include: {
                    product: { select: { sku: true } },
                    location: { select: { name: true } }
                }
            });

            const low = items.filter((item) => item.quantityOnHand <= item.reorderPoint);
            if (low.length === 0) {
                return;
            }

            eventBus.emit("low-stock", {
                items: low.map((item) => ({
                    sku: item.product.sku,
                    quantityOnHand: item.quantityOnHand,
                    reorderPoint: item.reorderPoint,
                    locationName: item.location.name
                }))
            });
        } catch (error) {
            logger.error({ error }, "low-stock job failed");
        }
    });
};
