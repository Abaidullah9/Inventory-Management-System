import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { env } from "./env";

const adapter = new PrismaPg({ connectionString: env.databaseUrl });
const prisma = new PrismaClient({ adapter });

const connectDB = async (): Promise<void> => {
    await prisma.$connect();
    console.log("PostgreSQL Connected");
};

export default connectDB;
export { prisma };
