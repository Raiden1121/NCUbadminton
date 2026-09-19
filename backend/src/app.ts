import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyInstance } from "fastify";
import { z } from "zod";
import { AppError } from "./lib/errors.js";
import { registerAccountingRoutes } from "./routes/accounting-routes.js";
import { registerAdminRoutes } from "./routes/admin-routes.js";
import { registerCheckInRoutes } from "./routes/check-in-routes.js";
import { registerCompetitionRoutes } from "./routes/competition-routes.js";
import { registerHealthRoutes } from "./routes/health-routes.js";
import { registerJobRoutes } from "./routes/job-routes.js";
import { registerMembershipRoutes } from "./routes/membership-routes.js";
import { registerNotificationRoutes } from "./routes/notification-routes.js";
import { registerPublicRoutes } from "./routes/public-routes.js";
import { registerReservationRoutes } from "./routes/reservation-routes.js";
import { registerStorageRoutes } from "./routes/storage-routes.js";
import { registerWalletRoutes } from "./routes/wallet-routes.js";
import type { AppDependencies } from "./routes/types.js";

export type { AppDependencies } from "./routes/types.js";

export async function buildApp(dependencies: AppDependencies): Promise<FastifyInstance> {
  const { config } = dependencies;
  const trustedProxyHops = config.TRUST_PROXY_HOPS ?? (config.NODE_ENV === "production" ? 1 : 0);
  const app = Fastify({
    logger: config.NODE_ENV === "test" ? false : {
      level: "info",
      redact: ["req.headers.authorization", "req.headers.x-internal-job-token", "req.headers.cookie", "res.headers.set-cookie"],
      serializers: {
        req(request) {
          return {
            method: request.method,
            url: request.url,
            hostname: request.hostname,
            remoteAddress: request.ip,
            // TEMPORARY: used to calibrate TRUST_PROXY_HOPS behind Firebase
            // Hosting. Remove once the hop count is set -- it logs client IPs.
            forwardedFor: request.headers["x-forwarded-for"],
          };
        },
      },
    },
    requestIdHeader: "x-request-id",
    trustProxy: trustedProxyHops > 0 ? (_address, hop) => hop < trustedProxyHops : false,
  });

  await app.register(cookie);
  await app.register(helmet);
  await app.register(cors, {
    origin: config.FRONTEND_URL,
    credentials: true,
    exposedHeaders: ["X-CSRF-Token"],
    allowedHeaders: ["Content-Type", "X-CSRF-Token", "Idempotency-Key"],
  });
  await app.register(rateLimit, { max: 120, timeWindow: "1 minute" });

  app.setNotFoundHandler((request, reply) => reply.status(404).send({
    error: { code: "NOT_FOUND", message: "找不到這個 API 路徑。", details: {}, requestId: request.id },
  }));

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send({
        error: {
          code: error.code,
          message: error.message,
          details: error.details ?? {},
          requestId: request.id,
        },
      });
    }

    if (error instanceof z.ZodError) {
      return reply.status(400).send({
        error: {
          code: "VALIDATION_ERROR",
          message: "請求資料格式不正確。",
          details: { issues: error.issues },
          requestId: request.id,
        },
      });
    }

    const rateLimitError = error as { statusCode?: number };
    if (rateLimitError.statusCode === 429) {
      return reply.status(429).send({
        error: {
          code: "RATE_LIMIT_EXCEEDED",
          message: "請求過於頻繁，請稍後再試。",
          details: {},
          requestId: request.id,
        },
      });
    }

    const fastifyValidation = error as { validation?: unknown };
    if (fastifyValidation.validation) {
      return reply.status(400).send({
        error: {
          code: "VALIDATION_ERROR",
          message: "請求資料格式不正確。",
          details: { issues: fastifyValidation.validation },
          requestId: request.id,
        },
      });
    }

    request.log.error(error);
    return reply.status(500).send({
      error: {
        code: "INTERNAL_ERROR",
        message: "系統發生未預期錯誤。",
        details: {},
        requestId: request.id,
      },
    });
  });

  const routeContext = { ...dependencies, app };
  registerHealthRoutes(routeContext);

  if (config.SERVICE_MODE === "jobs") {
    registerJobRoutes(routeContext);
  }

  if (config.SERVICE_MODE === "api") {
    registerPublicRoutes(routeContext);
    registerMembershipRoutes(routeContext);
    registerReservationRoutes(routeContext);
    registerCheckInRoutes(routeContext);
    registerWalletRoutes(routeContext);
    registerAccountingRoutes(routeContext);
    registerNotificationRoutes(routeContext);
    registerCompetitionRoutes(routeContext);
    registerAdminRoutes(routeContext);
    registerStorageRoutes(routeContext);
  }

  return app;
}
