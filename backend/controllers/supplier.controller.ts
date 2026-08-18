import { asyncHandler } from "../middleware/async-handler";
import { sendSuccess } from "../middleware/response-handler";
import { getParam } from "../middleware/validate";
import * as supplierService from "../services/supplier.service";

export const listSuppliers = asyncHandler(async (req, res) => {
    sendSuccess(res, await supplierService.listSuppliers());
});

export const getSupplier = asyncHandler(async (req, res) => {
    sendSuccess(res, await supplierService.getSupplier(getParam(req, "id")));
});

export const createSupplier = asyncHandler(async (req, res) => {
    sendSuccess(res, await supplierService.createSupplier(req.body), 201);
});

export const updateSupplier = asyncHandler(async (req, res) => {
    sendSuccess(res, await supplierService.updateSupplier(getParam(req, "id"), req.body));
});

export const deleteSupplier = asyncHandler(async (req, res) => {
    sendSuccess(res, await supplierService.deleteSupplier(getParam(req, "id")));
});
