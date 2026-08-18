import { Router } from "express";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/role-guard";
import { paramsIdSchema, validateBody, validateParams } from "../middleware/validate";
import { supplierSchema } from "../services/supplier.service";
import * as supplierController from "../controllers/supplier.controller";

const router = Router();

router.get("/", supplierController.listSuppliers);
router.get("/:id", validateParams(paramsIdSchema), supplierController.getSupplier);
router.post(
    "/",
    authenticate,
    requireRole("ADMIN", "STAFF"),
    validateBody(supplierSchema),
    supplierController.createSupplier
);
router.put(
    "/:id",
    authenticate,
    requireRole("ADMIN", "STAFF"),
    validateParams(paramsIdSchema),
    validateBody(supplierSchema),
    supplierController.updateSupplier
);
router.delete(
    "/:id",
    authenticate,
    requireRole("ADMIN"),
    validateParams(paramsIdSchema),
    supplierController.deleteSupplier
);

export default router;
