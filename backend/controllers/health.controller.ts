import { Request, Response } from "express";
import { prisma } from "../config/db";
import { sendSuccess } from "../middleware/response-handler";

const formatUptime = (seconds: number): string => {
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    const parts: string[] = [];
    if (days > 0) parts.push(`${days}d`);
    if (hours > 0) parts.push(`${hours}h`);
    if (minutes > 0) parts.push(`${minutes}m`);
    parts.push(`${secs}s`);
    return parts.join(" ");
};

const buildPayload = (db: "connected" | "unreachable") => {
    const uptime = process.uptime();
    return {
        status: db === "connected" ? "ok" : "degraded",
        db,
        uptime,
        uptimeHuman: formatUptime(uptime),
        timestamp: new Date().toISOString()
    };
};

/**
 * Liveness + readiness probe for ops monitoring / load balancers.
 * 200 with `{ success: true, data }` when the process is up AND the database
 * answers; 503 with `{ success: false, message }` when the DB is unreachable.
 */
export const check = async (_req: Request, res: Response): Promise<void> => {
    try {
        await prisma.$queryRaw`SELECT 1`;
        sendSuccess(res, buildPayload("connected"));
    } catch (err) {
        console.error("Health check: database unreachable", err);
        res.status(503).json({
            success: false,
            message: "Database unreachable",
            data: buildPayload("unreachable")
        });
    }
};
