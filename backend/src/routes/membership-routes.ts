import { AppError } from "../lib/errors.js";
import { requireAdmin, requireCsrf, requireSuperAdmin, requireUser } from "./guards.js";
import {
  premiumCodeBatchSchema,
  premiumCodeCreateSchema,
  premiumCodeIdParamSchema,
  premiumCodeRedeemSchema,
} from "./schemas.js";
import { serializeMembershipCode } from "./serializers.js";
import type { RouteContext } from "./types.js";

export function registerMembershipRoutes({ app, config, auth, membership }: RouteContext): void {
  if (!membership) return;

  app.get("/api/v1/membership", async (request) => {
    const user = await requireUser(request, config, auth);
    const result = await membership.getMembership(user.id);
    return {
      tier: result.tier,
      expiresAt: result.expiresAt?.toISOString() ?? null,
      ...(result.expectedGraduationAt !== undefined ? { expectedGraduationAt: result.expectedGraduationAt?.toISOString() ?? null } : {}),
    };
  });

  app.post("/api/v1/membership/premium-codes/redeem", { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (request, reply) => {
    await requireCsrf(request, config, auth);
    const user = await requireUser(request, config, auth);
    const body = premiumCodeRedeemSchema.parse(request.body);
    const result = await membership.redeem({ userId: user.id, code: body.code });
    return reply.send({
      tier: result.tier,
      expiresAt: result.expiresAt?.toISOString() ?? null,
      ...(result.expectedGraduationAt !== undefined ? { expectedGraduationAt: result.expectedGraduationAt?.toISOString() ?? null } : {}),
    });
  });

  app.get("/api/v1/admin/premium-codes", async (request) => {
    const user = await requireUser(request, config, auth);
    requireAdmin(user);
    if (!membership.listCodes) throw new AppError({ statusCode: 501, code: "MEMBERSHIP_CODE_LIST_UNAVAILABLE", message: "入會碼清單功能尚未啟用。" });
    const results = await membership.listCodes({ viewerRole: user.role });
    return results
      .filter((result) => user.role === "SUPER_ADMIN" || result.grant === "PREMIUM_MEMBERSHIP")
      .map(serializeMembershipCode);
  });

  app.post("/api/v1/admin/premium-codes", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (request, reply) => {
    await requireCsrf(request, config, auth);
    const user = await requireUser(request, config, auth);
    requireAdmin(user);
    const body = premiumCodeCreateSchema.parse(request.body);
    if (body.grant !== "PREMIUM_MEMBERSHIP") requireSuperAdmin(user);
    const result = await membership.createCode({
      createdById: user.id,
      grant: body.grant,
      ...(body.recipientUserId ? { recipientUserId: body.recipientUserId } : {}),
    });
    return reply.status(201).send(serializeMembershipCode(result));
  });

  app.post("/api/v1/admin/premium-codes/batch", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (request, reply) => {
    await requireCsrf(request, config, auth);
    const user = await requireUser(request, config, auth);
    requireAdmin(user);
    const body = premiumCodeBatchSchema.parse(request.body);
    if (body.grant !== "PREMIUM_MEMBERSHIP") requireSuperAdmin(user);
    if (!membership.createCodes) throw new AppError({ statusCode: 501, code: "MEMBERSHIP_CODE_BATCH_UNAVAILABLE", message: "批次入會碼功能尚未啟用。" });
    const results = await membership.createCodes({
      createdById: user.id,
      grant: body.grant,
      count: body.count,
      ...(body.recipientUserIds ? { recipientUserIds: body.recipientUserIds } : {}),
    });
    return reply.status(201).send(results.map(serializeMembershipCode));
  });

  app.post("/api/v1/admin/premium-codes/:codeId/revoke", async (request, reply) => {
    await requireCsrf(request, config, auth);
    const user = await requireUser(request, config, auth);
    requireAdmin(user);
    const params = premiumCodeIdParamSchema.parse(request.params);
    await membership.revokeCode({ codeId: params.codeId, actorAdminId: user.id });
    return reply.status(204).send();
  });

  app.delete("/api/v1/admin/premium-codes/:codeId", async (request, reply) => {
    await requireCsrf(request, config, auth);
    const user = await requireUser(request, config, auth);
    requireAdmin(user);
    const params = premiumCodeIdParamSchema.parse(request.params);
    if (!membership.deleteCode) throw new AppError({ statusCode: 501, code: "MEMBERSHIP_CODE_DELETE_UNAVAILABLE", message: "入會碼刪除功能尚未啟用。" });
    await membership.deleteCode({ codeId: params.codeId, actorAdminId: user.id });
    return reply.status(204).send();
  });
}
