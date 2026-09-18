import { AppError } from "../lib/errors.js";
import { requireAdmin, requireCsrf, requireUser } from "./guards.js";
import { checkInBodySchema } from "./schemas.js";
import type { RouteContext } from "./types.js";

export function registerCheckInRoutes({ app, config, auth, checkIn }: RouteContext): void {
  if (!checkIn) return;

  app.post("/api/v1/admin/check-ins", async (request, reply) => {
    await requireCsrf(request, config, auth);
    const user = await requireUser(request, config, auth);
    requireAdmin(user);
    const body = checkInBodySchema.parse(request.body);
    const idempotencyHeader = request.headers["idempotency-key"];
    const idempotencyKey = Array.isArray(idempotencyHeader) ? idempotencyHeader[0] : idempotencyHeader;
    if (!idempotencyKey) {
      throw new AppError({ statusCode: 400, code: "IDEMPOTENCY_KEY_REQUIRED", message: "缺少冪等請求識別碼。" });
    }
    const result = await checkIn.checkIn({
      qrToken: body.qrToken,
      adminUserId: user.id,
      idempotencyKey,
      ...(body.reservationIds ? { reservationIds: body.reservationIds } : {}),
    });
    return reply.send(result);
  });
}
