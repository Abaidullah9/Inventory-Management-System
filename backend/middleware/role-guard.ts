import { RequestHandler } from "express";
import { UserRole } from "@prisma/client";
import { ForbiddenError, UnauthorizedError } from "../utils/errors";

export const requireRole = (...roles: UserRole[]): RequestHandler => {
    return (req, _res, next) => {
        if (!req.user) {
            return next(new UnauthorizedError());
        }
        if (!roles.includes(req.user.role)) {
            return next(new ForbiddenError());
        }
        next();
    };
};
