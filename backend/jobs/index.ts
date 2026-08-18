import { registerSubscribers } from "../isc/subscribers";
import { startExpireReservationsJob } from "./expire-reservations";
import { startLowStockAlertsJob } from "./low-stock-alerts";

export const startBackgroundJobs = (): void => {
    registerSubscribers();
    startExpireReservationsJob();
    startLowStockAlertsJob();
    console.log("Background jobs started");
};
