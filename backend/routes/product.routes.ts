import { Router } from "express";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/role-guard";
import { paramsIdSchema, validateBody, validateParams } from "../middleware/validate";
import { productSchema } from "../services/product.service";
import * as productController from "../controllers/product.controller";

const router = Router();

router.get("/", productController.listProducts);
router.get("/:id", validateParams(paramsIdSchema), productController.getProduct);
router.post(
    "/",
    authenticate,
    requireRole("ADMIN", "STAFF"),
    validateBody(productSchema),
    productController.createProduct
);
router.put(
    "/:id",
    authenticate,
    requireRole("ADMIN", "STAFF"),
    validateParams(paramsIdSchema),
    validateBody(productSchema),
    productController.updateProduct
);
router.delete(
    "/:id",
    authenticate,
    requireRole("ADMIN"),
    validateParams(paramsIdSchema),
    productController.deleteProduct
);

export default router;
