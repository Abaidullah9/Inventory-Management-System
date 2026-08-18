import { Router } from "express";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/role-guard";
import { paramsIdSchema, validateBody, validateParams } from "../middleware/validate";
import { placeOrderSchema } from "../services/order.service";
import * as orderController from "../controllers/order.controller";

const router = Router();

router.post("/", authenticate, validateBody(placeOrderSchema), orderController.placeOrder);
router.get("/", authenticate, orderController.listOrders);
router.get("/:id", authenticate, validateParams(paramsIdSchema), orderController.getOrder);
router.post("/:id/pay", authenticate, validateParams(paramsIdSchema), orderController.payOrder);
router.post(
    "/:id/ship",
    authenticate,
    requireRole("ADMIN", "STAFF"),
    validateParams(paramsIdSchema),
    orderController.shipOrder
);
router.post(
    "/:id/cancel",
    authenticate,
    validateParams(paramsIdSchema),
    orderController.cancelOrder
);
router.post(
    "/:id/deliver",
    authenticate,
    requireRole("ADMIN", "STAFF"),
    validateParams(paramsIdSchema),
    orderController.deliverOrder
);

export default router;
