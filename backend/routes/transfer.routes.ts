import { Router } from "express";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/role-guard";
import { paramsIdSchema, validateBody, validateParams } from "../middleware/validate";
import { transferSchema } from "../services/transfer.service";
import * as transferController from "../controllers/transfer.controller";

const router = Router();

router.get("/", authenticate, requireRole("ADMIN", "STAFF"), transferController.listTransfers);
router.get(
    "/:id",
    authenticate,
    requireRole("ADMIN", "STAFF"),
    validateParams(paramsIdSchema),
    transferController.getTransfer
);
router.post(
    "/",
    authenticate,
    requireRole("ADMIN", "STAFF"),
    validateBody(transferSchema),
    transferController.createTransfer
);
router.post(
    "/:id/approve",
    authenticate,
    requireRole("ADMIN", "STAFF"),
    validateParams(paramsIdSchema),
    transferController.approveTransfer
);
router.post(
    "/:id/start",
    authenticate,
    requireRole("ADMIN", "STAFF"),
    validateParams(paramsIdSchema),
    transferController.startTransfer
);
router.post(
    "/:id/complete",
    authenticate,
    requireRole("ADMIN", "STAFF"),
    validateParams(paramsIdSchema),
    transferController.completeTransfer
);
router.post(
    "/:id/cancel",
    authenticate,
    requireRole("ADMIN", "STAFF"),
    validateParams(paramsIdSchema),
    transferController.cancelTransfer
);

export default router;
