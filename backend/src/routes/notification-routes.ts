import { requireAdmin, requireCsrf, requireUser } from "./guards.js";
import { notificationIdParamSchema, notificationPublishSchema } from "./schemas.js";
import { serializeNotification } from "./serializers.js";
import type { RouteContext } from "./types.js";

export function registerNotificationRoutes({ app, config, auth, notifications }: RouteContext): void {
  if (!notifications) return;

  app.get("/api/v1/notifications", async (request) => {
    const user = await requireUser(request, config, auth);
    return (await notifications.listForUser(user.id)).map(serializeNotification);
  });

  app.post("/api/v1/notifications/read-all", async (request, reply) => {
    await requireCsrf(request, config, auth);
    const user = await requireUser(request, config, auth);
    await notifications.markAllRead(user.id);
    return reply.status(204).send();
  });

  app.delete("/api/v1/notifications", async (request, reply) => {
    await requireCsrf(request, config, auth);
    const user = await requireUser(request, config, auth);
    await notifications.deleteAllForUser(user.id);
    return reply.status(204).send();
  });

  app.post("/api/v1/notifications/:notificationId/read", async (request, reply) => {
    await requireCsrf(request, config, auth);
    const user = await requireUser(request, config, auth);
    const params = notificationIdParamSchema.parse(request.params);
    await notifications.markRead({ userId: user.id, notificationId: params.notificationId });
    return reply.status(204).send();
  });

  app.delete("/api/v1/notifications/:notificationId", async (request, reply) => {
    await requireCsrf(request, config, auth);
    const user = await requireUser(request, config, auth);
    const params = notificationIdParamSchema.parse(request.params);
    await notifications.deleteForUser({ userId: user.id, notificationId: params.notificationId });
    return reply.status(204).send();
  });

  app.post("/api/v1/admin/notifications", async (request, reply) => {
    await requireCsrf(request, config, auth);
    const admin = await requireUser(request, config, auth);
    requireAdmin(admin);
    const body = notificationPublishSchema.parse(request.body);
    const result = await notifications.publish({
      audience: body.audience,
      title: body.title,
      body: body.body,
      important: body.important,
      sendEmail: body.sendEmail,
      createdById: admin.id,
      ...(body.individualUserId ? { individualUserId: body.individualUserId } : {}),
      ...(body.individualUserIds ? { individualUserIds: body.individualUserIds } : {}),
      ...(body.courtSessionId ? { courtSessionId: body.courtSessionId } : {}),
    });
    return reply.status(201).send(result);
  });
}
