import { Router } from "express";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/role-guard";
import { paramsIdSchema, validateBody, validateParams } from "../middleware/validate";
import { locationSchema } from "../services/location.service";
import * as locationController from "../controllers/location.controller";

const router = Router();

router.get("/", locationController.listLocations);
router.get("/:id", validateParams(paramsIdSchema), locationController.getLocation);
router.post(
    "/",
    authenticate,
    requireRole("ADMIN", "STAFF"),
    validateBody(locationSchema),
    locationController.createLocation
);
router.put(
    "/:id",
    authenticate,
    requireRole("ADMIN", "STAFF"),
    validateParams(paramsIdSchema),
    validateBody(locationSchema),
    locationController.updateLocation
);
router.delete(
    "/:id",
    authenticate,
    requireRole("ADMIN"),
    validateParams(paramsIdSchema),
    locationController.deleteLocation
);

export default router;
