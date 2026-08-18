import { Router } from "express";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/role-guard";
import { paramsIdSchema, validateBody, validateParams } from "../middleware/validate";
import { purchaseOrderSchema, receiveSchema } from "../services/purchase-order.service";
import * as poController from "../controllers/purchase-order.controller";

const router = Router();

router.get("/", authenticate, requireRole("ADMIN", "STAFF"), poController.listPurchaseOrders);
router.get(
    "/:id",
    authenticate,
    requireRole("ADMIN", "STAFF"),
    validateParams(paramsIdSchema),
    poController.getPurchaseOrder
);
router.post(
    "/",
    authenticate,
    requireRole("ADMIN", "STAFF"),
    validateBody(purchaseOrderSchema),
    poController.createPurchaseOrder
);
router.post(
    "/:id/receive",
    authenticate,
    requireRole("ADMIN", "STAFF"),
    validateParams(paramsIdSchema),
    validateBody(receiveSchema),
    poController.receivePO
);
router.post(
    "/:id/close",
    authenticate,
    requireRole("ADMIN", "STAFF"),
    validateParams(paramsIdSchema),
    poController.closePO
);
router.post(
    "/:id/cancel",
    authenticate,
    requireRole("ADMIN", "STAFF"),
    validateParams(paramsIdSchema),
    poController.cancelPO
);

export default router;
