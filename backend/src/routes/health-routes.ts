import type { RouteContext } from "./types.js";

export function registerHealthRoutes({ app }: RouteContext): void {
  app.get("/api/v1/healthz", async () => ({ status: "ok" }));
}
