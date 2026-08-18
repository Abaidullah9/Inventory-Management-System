import { Request, RequestHandler, Response } from "express";
import { z, ZodTypeAny } from "zod";
import { ValidationError } from "../utils/errors";

export const paramsIdSchema = z.object({ id: z.string().min(1, "id is required") });

/**
 * Read a route param that `validateParams` has already guaranteed to exist
 * as a single string. Express 5 types params as `string | string[]`, so this
 * narrows safely instead of sprinkling casts through controllers.
 */
export const getParam = (req: Request, name: string): string => {
    const value = req.params[name];
    if (typeof value !== "string") {
        throw new ValidationError(`param ${name} is required`);
    }
    return value;
};

const toMessage = (schema: ZodTypeAny, value: unknown): string => {
    const result = schema.safeParse(value);
    if (result.success) {
        return "";
    }
    return result.error.issues
        .map((issue) => `${issue.path.join(".") || "body"}: ${issue.message}`)
        .join("; ");
};

/** Validate req.body against a Zod schema and replace it with the parsed data. */
export const validateBody = (schema: ZodTypeAny): RequestHandler => {
    return (req, _res, next) => {
        const message = toMessage(schema, req.body);
        if (message) {
            return next(new ValidationError(message));
        }
        req.body = schema.parse(req.body);
        next();
    };
};

/** Validate req.params against a Zod schema and replace it with the parsed data. */
export const validateParams = (schema: ZodTypeAny): RequestHandler => {
    return (req, _res, next) => {
        const message = toMessage(schema, req.params);
        if (message) {
            return next(new ValidationError(message));
        }
        req.params = schema.parse(req.params) as typeof req.params;
        next();
    };
};

/**
 * Validate req.query against a Zod schema. Express 5 defines req.query as a
 * getter-only property, so the parsed data is stored on res.locals instead of
 * replacing it; handlers read it back with getQuery().
 */
export const validateQuery = (schema: ZodTypeAny): RequestHandler => {
    return (req, res, next) => {
        const message = toMessage(schema, req.query);
        if (message) {
            return next(new ValidationError(message));
        }
        res.locals.query = schema.parse(req.query);
        next();
    };
};

/** Read the query object that validateQuery stored on res.locals. */
export const getQuery = <T>(res: Response): T => res.locals.query as T;
