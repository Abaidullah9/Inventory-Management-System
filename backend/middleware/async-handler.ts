import { NextFunction, Request, RequestHandler, Response } from "express";

type AsyncHandlerFn = (req: Request, res: Response, next: NextFunction) => Promise<unknown>;

/**
 * Wraps an async controller so any rejected promise is forwarded to the
 * error-handling middleware instead of crashing the request.
 */
export const asyncHandler = (fn: AsyncHandlerFn): RequestHandler => {
    return (req, res, next) => {
        fn(req, res, next).catch(next);
    };
};
