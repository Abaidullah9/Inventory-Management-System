import { Router } from "express";
import { z } from "zod";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/role-guard";
import { validateBody, validateParams, validateQuery } from "../middleware/validate";
import { adjustSchema, movementsQuerySchema, returnSchema } from "../services/inventory.service";
import * as inventoryController from "../controllers/inventory.controller";

const router = Router();

const productIdParam = z.object({ productId: z.string().min(1) });

router.get("/", inventoryController.listInventory);
router.get("/available/:productId", validateParams(productIdParam), inventoryController.availableForProduct);
router.get(
    "/movements",
    authenticate,
    requireRole("ADMIN", "STAFF"),
    validateQuery(movementsQuerySchema),
    inventoryController.listMovements
);
router.post(
    "/adjust",
    authenticate,
    requireRole("ADMIN", "STAFF"),
    validateBody(adjustSchema),
    inventoryController.adjustStock
);
router.post(
    "/return",
    authenticate,
    requireRole("ADMIN", "STAFF"),
    validateBody(returnSchema),
    inventoryController.returnStock
);

export default router;
