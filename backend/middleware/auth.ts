import { NextFunction, Request, RequestHandler, Response } from "express";
import jwt from "jsonwebtoken";
import { UserRole } from "@prisma/client";
import { env } from "../config/env";
import { UnauthorizedError } from "../utils/errors";

export interface AuthUser {
    id: string;
    role: UserRole;
}

declare global {
    namespace Express {
        interface Request {
            user?: AuthUser;
        }
    }
}

export const authenticate: RequestHandler = (req: Request, _res: Response, next: NextFunction) => {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) {
        return next(new UnauthorizedError());
    }

    const token = header.slice("Bearer ".length);

    try {
        const payload = jwt.verify(token, env.jwtSecret) as jwt.JwtPayload & {
            sub?: string;
            role?: UserRole;
        };
        if (!payload.sub || !payload.role) {
            return next(new UnauthorizedError());
        }
        req.user = { id: payload.sub, role: payload.role };
        next();
    } catch {
        next(new UnauthorizedError());
    }
};
