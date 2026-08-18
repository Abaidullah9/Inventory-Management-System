import { asyncHandler } from "../middleware/async-handler";
import { sendSuccess } from "../middleware/response-handler";
import { AuthUser } from "../middleware/auth";
import { getParam } from "../middleware/validate";
import * as orderService from "../services/order.service";
import { ForbiddenError } from "../utils/errors";

const assertCanAccessOrder = (order: { customerId: string }, user: AuthUser): void => {
    if (user.role === "CUSTOMER" && order.customerId !== user.id) {
        throw new ForbiddenError();
    }
};

export const placeOrder = asyncHandler(async (req, res) => {
    const customerId = req.user!.id;
    sendSuccess(res, await orderService.placeOrder(req.body, customerId), 201);
});

export const listOrders = asyncHandler(async (req, res) => {
    const user = req.user!;
    const customerId = user.role === "CUSTOMER" ? user.id : undefined;
    sendSuccess(res, await orderService.listOrders(customerId));
});

export const getOrder = asyncHandler(async (req, res) => {
    const order = await orderService.getOrder(getParam(req, "id"));
    assertCanAccessOrder(order, req.user!);
    sendSuccess(res, order);
});

export const payOrder = asyncHandler(async (req, res) => {
    const order = await orderService.getOrder(getParam(req, "id"));
    assertCanAccessOrder(order, req.user!);
    sendSuccess(res, await orderService.payOrder(getParam(req, "id")));
});

export const shipOrder = asyncHandler(async (req, res) => {
    sendSuccess(res, await orderService.shipOrder(getParam(req, "id"), req.user!.id));
});

export const cancelOrder = asyncHandler(async (req, res) => {
    const order = await orderService.getOrder(getParam(req, "id"));
    assertCanAccessOrder(order, req.user!);
    sendSuccess(res, await orderService.cancelOrder(getParam(req, "id")));
});

export const deliverOrder = asyncHandler(async (req, res) => {
    sendSuccess(res, await orderService.deliverOrder(getParam(req, "id")));
});
