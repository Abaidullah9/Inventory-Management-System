import "dotenv/config";

const requireEnv = (name: string): string => {
    const value = process.env[name];
    if (!value) {
        throw new Error(`Missing required environment variable: ${name}`);
    }
    return value;
};

export const env = {
    databaseUrl: requireEnv("DATABASE_URL"),
    port: process.env.PORT ?? "5000",
    // Set JWT_SECRET in .env for anything beyond local development.
    jwtSecret: process.env.JWT_SECRET ?? "dev-secret-change-me",
    reservationTtlMinutes: Number(process.env.RESERVATION_TTL_MINUTES ?? 30)
};
