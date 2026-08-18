import { asyncHandler } from "../middleware/async-handler";
import { sendSuccess } from "../middleware/response-handler";
import { getParam } from "../middleware/validate";
import * as poService from "../services/purchase-order.service";

export const listPurchaseOrders = asyncHandler(async (req, res) => {
    sendSuccess(res, await poService.listPurchaseOrders());
});

export const getPurchaseOrder = asyncHandler(async (req, res) => {
    sendSuccess(res, await poService.getPurchaseOrder(getParam(req, "id")));
});

export const createPurchaseOrder = asyncHandler(async (req, res) => {
    sendSuccess(res, await poService.createPurchaseOrder(req.body), 201);
});

export const receivePO = asyncHandler(async (req, res) => {
    sendSuccess(res, await poService.receivePO(getParam(req, "id"), req.body));
});

export const closePO = asyncHandler(async (req, res) => {
    sendSuccess(res, await poService.closePO(getParam(req, "id")));
});

export const cancelPO = asyncHandler(async (req, res) => {
    sendSuccess(res, await poService.cancelPO(getParam(req, "id")));
});
