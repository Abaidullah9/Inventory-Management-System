import { asyncHandler } from "../middleware/async-handler";
import { sendSuccess } from "../middleware/response-handler";
import { getParam, getQuery } from "../middleware/validate";
import * as inventoryService from "../services/inventory.service";

export const listInventory = asyncHandler(async (req, res) => {
    const productId = typeof req.query.productId === "string" ? req.query.productId : undefined;
    const locationId = typeof req.query.locationId === "string" ? req.query.locationId : undefined;
    const rows = await inventoryService.listInventory(productId, locationId);
    sendSuccess(res, rows.map(inventoryService.withAvailable));
});

export const availableForProduct = asyncHandler(async (req, res) => {
    const rows = await inventoryService.availableForProduct(getParam(req, "productId"));
    sendSuccess(res, rows.map(inventoryService.withAvailable));
});

export const adjustStock = asyncHandler(async (req, res) => {
    sendSuccess(res, await inventoryService.adjustStock(req.body, req.user!.id));
});

export const returnStock = asyncHandler(async (req, res) => {
    sendSuccess(res, await inventoryService.returnStock(req.body, req.user!.id));
});

export const listMovements = asyncHandler(async (req, res) => {
    // validateQuery has already stored the parsed query on res.locals.
    const rows = await inventoryService.listMovements(
        getQuery<inventoryService.MovementsQuery>(res)
    );
    sendSuccess(res, rows);
});
