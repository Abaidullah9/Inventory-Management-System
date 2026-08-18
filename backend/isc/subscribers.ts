import { logger } from "../utils/logger";
import { eventBus } from "./event-emitter";

interface LowStockItem {
    sku: string;
    quantityOnHand: number;
    reorderPoint: number;
    locationName: string;
}

/**
 * Subscribers react to events AFTER the emitting $transaction has committed,
 * so they never observe rolled-back state. Mock email = structured log lines.
 */
export const registerSubscribers = (): void => {
    eventBus.on("order-placed", (data: { orderId: string; orderNumber: string }) => {
        logger.info(data, "[event] order placed — mock email: order confirmation");
    });

    eventBus.on("order-cancelled", (data: { orderId: string }) => {
        logger.info(data, "[event] order cancelled — mock email: cancellation notice");
    });

    eventBus.on("purchase-order-received", (data: { poId: string }) => {
        logger.info(data, "[event] purchase order received");
    });

    eventBus.on("transfer-completed", (data: { transferId: string }) => {
        logger.info(data, "[event] transfer completed");
    });

    eventBus.on("low-stock", (data: { items: LowStockItem[] }) => {
        logger.warn(data, "[event] LOW STOCK ALERT — mock email to purchasing");
    });
};
