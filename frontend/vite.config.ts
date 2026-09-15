import { defineConfig, loadEnv } from "vite";
import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ mode }) => {
  const envDir = resolve(process.cwd(), "..");
  const env = loadEnv(mode, envDir, "");
  const apiBaseUrl = env.VITE_API_BASE_URL || "http://localhost:3000";

  return {
    envDir,
    plugins: [react(), tailwindcss()],
    server: {
      host: "0.0.0.0",
      port: Number(env.VITE_DEV_PORT || 5173),
      proxy: {
        "/api": {
          target: apiBaseUrl,
          changeOrigin: true,
          secure: false,
        },
      },
    },
  };
});
