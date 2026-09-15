import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["frontend/**/*.test.ts", "backend/**/*.test.ts"],
    environment: "node",
    globals: false,
  },
});
