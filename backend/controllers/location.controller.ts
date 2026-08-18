import { asyncHandler } from "../middleware/async-handler";
import { sendSuccess } from "../middleware/response-handler";
import { getParam } from "../middleware/validate";
import * as locationService from "../services/location.service";

export const listLocations = asyncHandler(async (req, res) => {
    sendSuccess(res, await locationService.listLocations());
});

export const getLocation = asyncHandler(async (req, res) => {
    sendSuccess(res, await locationService.getLocation(getParam(req, "id")));
});

export const createLocation = asyncHandler(async (req, res) => {
    sendSuccess(res, await locationService.createLocation(req.body), 201);
});

export const updateLocation = asyncHandler(async (req, res) => {
    sendSuccess(res, await locationService.updateLocation(getParam(req, "id"), req.body));
});

export const deleteLocation = asyncHandler(async (req, res) => {
    sendSuccess(res, await locationService.deleteLocation(getParam(req, "id")));
});
