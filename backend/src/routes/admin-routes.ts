import { AppError } from "../lib/errors.js";
import { requireAdmin, requireCsrf, requireSuperAdmin, requireUser } from "./guards.js";
import { adminAuditLogQuerySchema, adminDashboardDetailsQuerySchema, adminUserQuerySchema, idParamSchema, penaltyIdParamSchema, penaltyResetSchema, roleBodySchema, userIdParamSchema } from "./schemas.js";
import { serializeAdminAuditLog, serializeAdminDashboard, serializeAdminDashboardDetails, serializeAdminSessionDetails, serializeAdminUserActivity } from "./serializers.js";
import type { RouteContext } from "./types.js";

export function registerAdminRoutes({ app, config, auth, admin }: RouteContext): void {
  if (!admin) return;

  app.get("/api/v1/admin/users", async (request) => {
    const actor = await requireUser(request, config, auth);
    requireAdmin(actor);
    const query = adminUserQuerySchema.parse(request.query ?? {});
    return admin.listUsers(query.search ? { search: query.search } : {});
  });

  app.get("/api/v1/admin/dashboard", async (request) => {
    const actor = await requireUser(request, config, auth);
    requireAdmin(actor);
    return serializeAdminDashboard(await admin.getDashboard({ viewerAdminId: actor.id }));
  });

  app.get("/api/v1/admin/dashboard/details", async (request) => {
    const actor = await requireUser(request, config, auth);
    requireAdmin(actor);
    const query = adminDashboardDetailsQuerySchema.parse(request.query ?? {});
    if (!admin.getDashboardDetails) {
      throw new AppError({ statusCode: 501, code: "ADMIN_DETAILS_UNAVAILABLE", message: "管理明細功能尚未啟用。" });
    }
    return serializeAdminDashboardDetails(await admin.getDashboardDetails({ section: query.section }));
  });

  app.post("/api/v1/admin/penalties/:penaltyId/reset", async (request, reply) => {
    await requireCsrf(request, config, auth);
    const actor = await requireUser(request, config, auth);
    requireAdmin(actor);
    const params = penaltyIdParamSchema.parse(request.params);
    const body = penaltyResetSchema.parse(request.body);
    if (!admin.resetPenalty) {
      throw new AppError({ statusCode: 501, code: "PENALTY_RESET_UNAVAILABLE", message: "Penalty 重置功能尚未啟用。" });
    }
    await admin.resetPenalty({ penaltyId: params.penaltyId, actorAdminId: actor.id, reason: body.reason });
    return reply.status(204).send();
  });

  app.get("/api/v1/admin/court-sessions/:id/details", async (request) => {
    const actor = await requireUser(request, config, auth);
    requireAdmin(actor);
    const params = idParamSchema.parse(request.params);
    if (!admin.getSessionDetails) {
      throw new AppError({ statusCode: 501, code: "ADMIN_DETAILS_UNAVAILABLE", message: "管理明細功能尚未啟用。" });
    }
    return serializeAdminSessionDetails(await admin.getSessionDetails(params.id));
  });

  app.get("/api/v1/admin/users/:userId/activity", async (request) => {
    const actor = await requireUser(request, config, auth);
    requireAdmin(actor);
    const params = userIdParamSchema.parse(request.params);
    if (!admin.getUserActivity) {
      throw new AppError({ statusCode: 501, code: "ADMIN_DETAILS_UNAVAILABLE", message: "管理明細功能尚未啟用。" });
    }
    return serializeAdminUserActivity(await admin.getUserActivity(params.userId));
  });

  app.get("/api/v1/admin/audit-logs", async (request) => {
    const actor = await requireUser(request, config, auth);
    requireAdmin(actor);
    const query = adminAuditLogQuerySchema.parse(request.query ?? {});
    if (!admin.getAuditLogs) {
      throw new AppError({ statusCode: 501, code: "ADMIN_DETAILS_UNAVAILABLE", message: "管理明細功能尚未啟用。" });
    }
    const filters = {
      ...(query.entityType ? { entityType: query.entityType } : {}),
      ...(query.entityId ? { entityId: query.entityId } : {}),
      ...(query.limit ? { limit: query.limit } : {}),
    };
    return (await admin.getAuditLogs(filters)).map(serializeAdminAuditLog);
  });

  app.post("/api/v1/admin/users/:userId/role", async (request, reply) => {
    await requireCsrf(request, config, auth);
    const actor = await requireUser(request, config, auth);
    requireSuperAdmin(actor);
    const params = userIdParamSchema.parse(request.params);
    const body = roleBodySchema.parse(request.body);
    await admin.changeRole({ actorAdminId: actor.id, targetUserId: params.userId, role: body.role });
    return reply.status(204).send();
  });
}
