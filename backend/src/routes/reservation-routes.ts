import { AppError } from "../lib/errors.js";
import { isAdminRole } from "../modules/auth/domain/roles.js";
import { assertWholeHourSession } from "../modules/reservations/domain/pricing.js";
import { requireAdmin, requireCsrf, requireUser } from "./guards.js";
import { cancelBodySchema, capacitySchema, idParamSchema, reservationCreateSchema, reservationIdParamSchema, sessionCreateSchema, sessionRangeQuerySchema } from "./schemas.js";
import { serializeReservation, serializeSession, serializeSessionParticipant } from "./serializers.js";
import type { RouteContext } from "./types.js";

export function registerReservationRoutes({ app, config, auth, reservations }: RouteContext): void {
  if (!reservations) return;

  app.get("/api/v1/court-sessions", async (request) => {
    const user = await requireUser(request, config, auth);
    void user;
    const query = sessionRangeQuerySchema.parse(request.query ?? {});
    const sessions = await reservations.listSessions({
      ...(query.from ? { from: new Date(query.from) } : {}),
      ...(query.to ? { to: new Date(query.to) } : {}),
    });
    return sessions.map(serializeSession);
  });

  app.get("/api/v1/court-sessions/:id/participants", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, async (request) => {
    const user = await requireUser(request, config, auth);
    void user;
    if (!reservations.listSessionParticipants) {
      throw new AppError({ statusCode: 501, code: "SESSION_PARTICIPANTS_UNAVAILABLE", message: "場次名單功能尚未啟用。" });
    }
    const params = idParamSchema.parse(request.params);
    return {
      sessionId: params.id,
      participants: (await reservations.listSessionParticipants(params.id)).map(serializeSessionParticipant),
    };
  });

  app.get("/api/v1/me/reservations", async (request) => {
    const user = await requireUser(request, config, auth);
    const result = await reservations.listMyReservations(user.id);
    return result.map(serializeReservation);
  });

  app.delete("/api/v1/me/reservations/:reservationId", async (request, reply) => {
    await requireCsrf(request, config, auth);
    const user = await requireUser(request, config, auth);
    if (!reservations.hideMyReservation) {
      throw new AppError({ statusCode: 501, code: "RESERVATION_HISTORY_UNAVAILABLE", message: "預約紀錄功能尚未啟用。" });
    }
    const params = reservationIdParamSchema.parse(request.params);
    await reservations.hideMyReservation(user.id, params.reservationId);
    return reply.status(204).send();
  });

  app.post("/api/v1/court-sessions/:id/reservations", async (request, reply) => {
    await requireCsrf(request, config, auth);
    const user = await requireUser(request, config, auth);
    if (isAdminRole(user.role)) {
      throw new AppError({ statusCode: 409, code: "ADMIN_PARTICIPATION_REQUIRED", message: "管理員請使用場次參與功能，不建立一般會員預約。" });
    }
    const params = idParamSchema.parse(request.params);
    const body = reservationCreateSchema.parse(request.body ?? {});
    const result = await reservations.reserve({ userId: user.id, courtSessionId: params.id, paymentPreference: body.paymentPreference });
    return reply.status(201).send(serializeReservation(result));
  });

  app.delete("/api/v1/reservations/:reservationId", async (request, reply) => {
    await requireCsrf(request, config, auth);
    const user = await requireUser(request, config, auth);
    const params = reservationIdParamSchema.parse(request.params);
    const body = cancelBodySchema.parse(request.body ?? {});
    const result = await reservations.cancel({
      userId: user.id,
      reservationId: params.reservationId,
      ...(body.reason ? { reason: body.reason } : {}),
    });
    return reply.send(serializeReservation(result));
  });

  app.post("/api/v1/admin/court-sessions/:id/participation", async (request, reply) => {
    await requireCsrf(request, config, auth);
    const admin = await requireUser(request, config, auth);
    requireAdmin(admin);
    const params = idParamSchema.parse(request.params);
    await reservations.joinAdminParticipation({ courtSessionId: params.id, adminUserId: admin.id });
    return reply.status(204).send();
  });

  app.delete("/api/v1/admin/court-sessions/:id/participation", async (request, reply) => {
    await requireCsrf(request, config, auth);
    const admin = await requireUser(request, config, auth);
    requireAdmin(admin);
    const params = idParamSchema.parse(request.params);
    await reservations.cancelAdminParticipation({ courtSessionId: params.id, adminUserId: admin.id });
    return reply.status(204).send();
  });

  app.post("/api/v1/admin/court-sessions", async (request, reply) => {
    await requireCsrf(request, config, auth);
    const user = await requireUser(request, config, auth);
    requireAdmin(user);
    const body = sessionCreateSchema.parse(request.body);
    const startsAt = new Date(body.startsAt);
    const endsAt = new Date(body.endsAt);
    assertWholeHourSession({ startsAt, endsAt });
    const result = await reservations.createSessions({ startsAt, endsAt, courtCount: body.courtCount, actorAdminId: user.id });
    return reply.status(201).send(result.map(serializeSession));
  });

  app.post("/api/v1/admin/court-sessions/:id/lock", async (request, reply) => {
    await requireCsrf(request, config, auth);
    const user = await requireUser(request, config, auth);
    requireAdmin(user);
    const params = idParamSchema.parse(request.params);
    await reservations.lockSession({ courtSessionId: params.id, actorAdminId: user.id });
    return reply.status(204).send();
  });

  app.patch("/api/v1/admin/court-sessions/:id", async (request, reply) => {
    await requireCsrf(request, config, auth);
    const admin = await requireUser(request, config, auth);
    requireAdmin(admin);
    const params = idParamSchema.parse(request.params);
    const body = sessionCreateSchema.parse(request.body);
    if (!reservations.updateSession) {
      throw new AppError({ statusCode: 501, code: "SESSION_EDIT_UNAVAILABLE", message: "場次編輯功能尚未啟用。" });
    }
    const result = await reservations.updateSession({
      courtSessionId: params.id,
      startsAt: new Date(body.startsAt),
      endsAt: new Date(body.endsAt),
      courtCount: body.courtCount,
      actorAdminId: admin.id,
    });
    return reply.send(serializeSession(result));
  });

  app.patch("/api/v1/admin/court-sessions/:id/capacity", async (request, reply) => {
    await requireCsrf(request, config, auth);
    const user = await requireUser(request, config, auth);
    requireAdmin(user);
    const params = idParamSchema.parse(request.params);
    const body = capacitySchema.parse(request.body);
    const result = await reservations.changeCapacity({ courtSessionId: params.id, capacity: body.capacity, actorAdminId: user.id });
    return reply.send(serializeSession(result));
  });

  app.post("/api/v1/admin/court-sessions/:id/cancel", async (request, reply) => {
    await requireCsrf(request, config, auth);
    const user = await requireUser(request, config, auth);
    requireAdmin(user);
    const params = idParamSchema.parse(request.params);
    const body = cancelBodySchema.parse(request.body ?? {});
    await reservations.cancelSession({
      courtSessionId: params.id,
      actorAdminId: user.id,
      ...(body.reason ? { reason: body.reason } : {}),
    });
    return reply.status(204).send();
  });
}
