import { Response } from "express";

/**
 * Standard success response shape: { success: true, data }.
 * Controllers call this instead of hand-rolling res.json.
 */
export const sendSuccess = <T>(res: Response, data: T, status = 200): void => {
    res.status(status).json({ success: true, data });
};
