import { asyncHandler } from "../middleware/async-handler";
import { sendSuccess } from "../middleware/response-handler";
import * as reportService from "../services/report.service";

export const stockValuation = asyncHandler(async (req, res) => {
    sendSuccess(res, await reportService.stockValuation());
});

export const cogs = asyncHandler(async (req, res) => {
    sendSuccess(res, await reportService.cogs());
});

export const lowStock = asyncHandler(async (req, res) => {
    sendSuccess(res, await reportService.lowStock());
});
