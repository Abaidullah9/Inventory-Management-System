import "dotenv/config";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import app from "../app";
import { prisma } from "../config/db";

interface HealthResponse {
    success: boolean;
    data: {
        status: string;
        db: string;
        uptime: number;
        uptimeHuman: string;
        timestamp: string;
    };
}

describe("GET /api/health", () => {
    let server: ReturnType<typeof app.listen>;
    let baseUrl: string;

    beforeAll(async () => {
        server = app.listen(0);
        const address = server.address();
        if (address === null || typeof address === "string") {
            throw new Error("Expected a TCP port");
        }
        baseUrl = `http://127.0.0.1:${address.port}`;
    });

    afterAll(async () => {
        server.closeAllConnections?.();
        await new Promise<void>((resolve) => server.close(() => resolve()));
        await prisma.$disconnect();
    });

    it("reports ok with the database connected and uptime", async () => {
        const res = await fetch(`${baseUrl}/api/health`);
        expect(res.status).toBe(200);

        const body = (await res.json()) as HealthResponse;
        expect(body.success).toBe(true);
        expect(body.data.status).toBe("ok");
        expect(body.data.db).toBe("connected");
        expect(body.data.uptime).toBeGreaterThanOrEqual(0);
        expect(typeof body.data.uptimeHuman).toBe("string");
        expect(typeof body.data.timestamp).toBe("string");
    });
});
