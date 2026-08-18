import { ErrorRequestHandler, RequestHandler, Response } from "express";
import { Prisma } from "@prisma/client";
import {
    EmailAlreadyRegisteredError,
    ForbiddenError,
    InsufficientStockError,
    InvalidCredentialsError,
    InvalidQuantityError,
    InvalidStateError,
    InventoryItemNotFoundError,
    NotFoundError,
    ProductNotFoundError,
    ReservationMismatchError,
    UnauthorizedError,
    ValidationError
} from "../utils/errors";

const sendError = (res: Response, status: number, message: string): void => {
    res.status(status).json({ success: false, message });
};

/** 404 for any route that doesn't exist. */
export const notFoundHandler: RequestHandler = (req, res) => {
    sendError(res, 404, "Route not found");
};

/** Central error mapping: domain errors and known Prisma errors -> HTTP status. */
export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
    // --- domain errors -----------------------------------------------------
    if (err instanceof InvalidQuantityError || err instanceof ValidationError) {
        return sendError(res, 400, err.message);
    }
    if (err instanceof InvalidCredentialsError || err instanceof UnauthorizedError) {
        return sendError(res, 401, err.message);
    }
    if (err instanceof ForbiddenError) {
        return sendError(res, 403, err.message);
    }
    if (
        err instanceof InventoryItemNotFoundError ||
        err instanceof ProductNotFoundError ||
        err instanceof NotFoundError
    ) {
        return sendError(res, 404, err.message);
    }
    if (
        err instanceof InsufficientStockError ||
        err instanceof ReservationMismatchError ||
        err instanceof InvalidStateError ||
        err instanceof EmailAlreadyRegisteredError
    ) {
        return sendError(res, 409, err.message);
    }

    // --- known Prisma errors -----------------------------------------------
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
        if (err.code === "P2002") {
            return sendError(res, 409, "A record with that value already exists");
        }
        if (err.code === "P2025") {
            return sendError(res, 404, "Record not found");
        }
        if (err.code === "P2003") {
            return sendError(res, 400, "Referenced record does not exist");
        }
    }

    // --- unexpected --------------------------------------------------------
    console.error(err);
    sendError(res, 500, "Internal server error");
};
