import { requireAdmin, requireCsrf, requireUser } from "./guards.js";
import { competitionIdParamSchema, uploadRequestSchema } from "./schemas.js";
import { serializeSignedUpload } from "./serializers.js";
import type { RouteContext } from "./types.js";

export function registerStorageRoutes({ app, config, auth, storage }: RouteContext): void {
  if (!storage) return;

  app.post("/api/v1/admin/competitions/:competitionId/attachment-upload-url", async (request, reply) => {
    await requireCsrf(request, config, auth);
    const adminUser = await requireUser(request, config, auth);
    requireAdmin(adminUser);
    const params = competitionIdParamSchema.parse(request.params);
    const body = uploadRequestSchema.parse(request.body);
    const upload = await storage.createCompetitionUpload({ ...body, competitionId: params.competitionId });
    return reply.send(serializeSignedUpload(upload));
  });
}
