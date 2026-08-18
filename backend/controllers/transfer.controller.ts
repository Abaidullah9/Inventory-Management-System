import { asyncHandler } from "../middleware/async-handler";
import { sendSuccess } from "../middleware/response-handler";
import { getParam } from "../middleware/validate";
import * as transferService from "../services/transfer.service";

export const listTransfers = asyncHandler(async (req, res) => {
    sendSuccess(res, await transferService.listTransfers());
});

export const getTransfer = asyncHandler(async (req, res) => {
    sendSuccess(res, await transferService.getTransfer(getParam(req, "id")));
});

export const createTransfer = asyncHandler(async (req, res) => {
    sendSuccess(res, await transferService.createTransfer(req.body), 201);
});

export const approveTransfer = asyncHandler(async (req, res) => {
    sendSuccess(res, await transferService.approveTransfer(getParam(req, "id")));
});

export const startTransfer = asyncHandler(async (req, res) => {
    sendSuccess(res, await transferService.startTransfer(getParam(req, "id")));
});

export const completeTransfer = asyncHandler(async (req, res) => {
    sendSuccess(res, await transferService.completeTransfer(getParam(req, "id")));
});

export const cancelTransfer = asyncHandler(async (req, res) => {
    sendSuccess(res, await transferService.cancelTransfer(getParam(req, "id")));
});
