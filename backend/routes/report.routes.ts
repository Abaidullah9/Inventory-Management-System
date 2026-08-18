import { Router } from "express";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/role-guard";
import * as reportController from "../controllers/report.controller";

const router = Router();

router.get(
    "/valuation",
    authenticate,
    requireRole("ADMIN", "STAFF"),
    reportController.stockValuation
);
router.get("/cogs", authenticate, requireRole("ADMIN", "STAFF"), reportController.cogs);
router.get(
    "/low-stock",
    authenticate,
    requireRole("ADMIN", "STAFF"),
    reportController.lowStock
);

export default router;
