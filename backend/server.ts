import dotenv from "dotenv";
const env = dotenv.config();

import app from "./app";
import connectDB from "./config/db";
import { startBackgroundJobs } from "./jobs";

// Prefer the .env file's PORT over anything inherited from the parent process
// (e.g. editor-integrated terminals can leak their own PORT into the env).
const PORT = env.parsed?.PORT ?? process.env.PORT ?? 5000;

const startServer = async () => {
    await connectDB();

    startBackgroundJobs();

    app.listen(PORT, () => {
        console.log(`Server running on http://localhost:${PORT}`);
    });
};

startServer();
