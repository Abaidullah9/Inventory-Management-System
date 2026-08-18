import { defineConfig } from "vitest/config";

export default defineConfig({
    test: {
        // Only run source tests — never the compiled copies in dist/
        include: ["backend/**/*.test.ts"],
        exclude: ["dist/**", "node_modules/**"]
    }
});
