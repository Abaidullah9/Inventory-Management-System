import { asyncHandler } from "../middleware/async-handler";
import { sendSuccess } from "../middleware/response-handler";
import { getParam } from "../middleware/validate";
import * as productService from "../services/product.service";

export const listProducts = asyncHandler(async (req, res) => {
    sendSuccess(res, await productService.listProducts());
});

export const getProduct = asyncHandler(async (req, res) => {
    sendSuccess(res, await productService.getProduct(getParam(req, "id")));
});

export const createProduct = asyncHandler(async (req, res) => {
    sendSuccess(res, await productService.createProduct(req.body), 201);
});

export const updateProduct = asyncHandler(async (req, res) => {
    sendSuccess(res, await productService.updateProduct(getParam(req, "id"), req.body));
});

export const deleteProduct = asyncHandler(async (req, res) => {
    sendSuccess(res, await productService.deleteProduct(getParam(req, "id")));
});
