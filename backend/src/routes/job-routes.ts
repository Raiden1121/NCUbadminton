import { requireInternalJob } from "./guards.js";
import type { RouteContext } from "./types.js";

export function registerJobRoutes({ app, config, noShowJob, cleanupJob, emailJob }: RouteContext): void {
  if (noShowJob) {
    app.post("/internal/jobs/no-show", async (request, reply) => {
      requireInternalJob(request, config);
      return reply.send(await noShowJob());
    });
  }

  if (cleanupJob) {
    app.post("/internal/jobs/cleanup", async (request, reply) => {
      requireInternalJob(request, config);
      return reply.send(await cleanupJob());
    });
  }

  if (emailJob) {
    app.post("/internal/jobs/email", async (request, reply) => {
      requireInternalJob(request, config);
      return reply.send(await emailJob());
    });
  }
}
