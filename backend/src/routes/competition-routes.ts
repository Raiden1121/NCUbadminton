import { AppError } from "../lib/errors.js";
import { requireAdmin, requireCsrf, requireUser } from "./guards.js";
import { competitionCreateSchema, competitionIdParamSchema } from "./schemas.js";
import { serializeCompetition } from "./serializers.js";
import type { RouteContext } from "./types.js";

export function registerCompetitionRoutes({ app, config, auth, competitions }: RouteContext): void {
  if (!competitions) return;

  app.get("/api/v1/competitions", async () => (await competitions.listPublished()).map(serializeCompetition));

  app.post("/api/v1/admin/competitions", async (request, reply) => {
    await requireCsrf(request, config, auth);
    const admin = await requireUser(request, config, auth);
    requireAdmin(admin);
    const body = competitionCreateSchema.parse(request.body);
    const result = await competitions.create({
      title: body.title,
      category: body.category,
      description: body.description,
      startsAt: new Date(body.startsAt),
      publish: body.publish,
      actorAdminId: admin.id,
      ...(body.location ? { location: body.location } : {}),
      ...(body.registrationUrl ? { registrationUrl: body.registrationUrl } : {}),
    });
    return reply.status(201).send(serializeCompetition(result));
  });

  app.post("/api/v1/admin/competitions/:competitionId/archive", async (request, reply) => {
    await requireCsrf(request, config, auth);
    const admin = await requireUser(request, config, auth);
    requireAdmin(admin);
    const params = competitionIdParamSchema.parse(request.params);
    await competitions.archive({ competitionId: params.competitionId, actorAdminId: admin.id });
    return reply.status(204).send();
  });

  app.patch("/api/v1/admin/competitions/:competitionId", async (request, reply) => {
    await requireCsrf(request, config, auth);
    const admin = await requireUser(request, config, auth);
    requireAdmin(admin);
    const params = competitionIdParamSchema.parse(request.params);
    const body = competitionCreateSchema.parse(request.body);
    if (!competitions.update) {
      throw new AppError({ statusCode: 501, code: "COMPETITION_EDIT_UNAVAILABLE", message: "比賽公告編輯功能尚未啟用。" });
    }
    const result = await competitions.update({
      competitionId: params.competitionId,
      title: body.title,
      category: body.category,
      description: body.description,
      startsAt: new Date(body.startsAt),
      publish: body.publish,
      actorAdminId: admin.id,
      ...(body.location ? { location: body.location } : {}),
      ...(body.registrationUrl ? { registrationUrl: body.registrationUrl } : {}),
    });
    return reply.send(serializeCompetition(result));
  });
}
