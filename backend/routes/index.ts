import { Router } from "express";
import authRoutes from "./auth.routes";
import supplierRoutes from "./supplier.routes";
import productRoutes from "./product.routes";
import locationRoutes from "./location.routes";
import inventoryRoutes from "./inventory.routes";
import orderRoutes from "./order.routes";
import purchaseOrderRoutes from "./purchase-order.routes";
import transferRoutes from "./transfer.routes";
import reportRoutes from "./report.routes";
import * as healthController from "../controllers/health.controller";

const router = Router();

router.get("/", (req, res) => {
    res.json({
        success: true,
        message: "API Working"
    });
});

router.get("/health", healthController.check);

router.use("/auth", authRoutes);
router.use("/suppliers", supplierRoutes);
router.use("/products", productRoutes);
router.use("/locations", locationRoutes);
router.use("/inventory", inventoryRoutes);
router.use("/orders", orderRoutes);
router.use("/purchase-orders", purchaseOrderRoutes);
router.use("/transfers", transferRoutes);
router.use("/reports", reportRoutes);

export default router;
