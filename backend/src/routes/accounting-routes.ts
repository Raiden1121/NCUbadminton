import { AppError } from "../lib/errors.js";
import { requireAdmin, requireCsrf, requireUser } from "./guards.js";
import { cashCorrectionSchema, cashEntrySchema, cashSummaryQuerySchema, cashVoidSchema, entryIdParamSchema } from "./schemas.js";
import { serializeCashLedgerEntry } from "./serializers.js";
import type { RouteContext } from "./types.js";

export function registerAccountingRoutes({ app, config, auth, accounting }: RouteContext): void {
  if (!accounting) return;

  app.get("/api/v1/admin/accounting/summary", async (request) => {
    const adminUser = await requireUser(request, config, auth);
    requireAdmin(adminUser);
    const query = cashSummaryQuerySchema.parse(request.query ?? {});
    const now = new Date();
    const from = query.from ? new Date(query.from) : new Date(0);
    const to = query.to ? new Date(query.to) : now;
    const result = await accounting.getSummary({ from, to });
    return { ...result, entries: result.entries.map(serializeCashLedgerEntry) };
  });

  app.get("/api/v1/admin/accounting/entries", async (request) => {
    const adminUser = await requireUser(request, config, auth);
    requireAdmin(adminUser);
    const query = cashSummaryQuerySchema.parse(request.query ?? {});
    const now = new Date();
    const from = query.from ? new Date(query.from) : new Date(0);
    const to = query.to ? new Date(query.to) : now;
    const result = await accounting.getSummary({ from, to });
    return result.entries.map(serializeCashLedgerEntry);
  });

  app.post("/api/v1/admin/accounting/entries", async (request, reply) => {
    await requireCsrf(request, config, auth);
    const adminUser = await requireUser(request, config, auth);
    requireAdmin(adminUser);
    const body = cashEntrySchema.parse(request.body);
    const idempotencyHeader = request.headers["idempotency-key"];
    const idempotencyKey = Array.isArray(idempotencyHeader) ? idempotencyHeader[0] : idempotencyHeader;
    if (!idempotencyKey) throw new AppError({ statusCode: 400, code: "IDEMPOTENCY_KEY_REQUIRED", message: "缺少冪等請求識別碼。" });
    const result = await accounting.recordCashEntry({
      kind: body.kind,
      amount: body.amount,
      operatorAdminId: adminUser.id,
      idempotencyKey,
      ...(body.userId ? { userId: body.userId } : {}),
      ...(body.description ? { description: body.description } : {}),
      ...(body.occurredAt ? { occurredAt: new Date(body.occurredAt) } : {}),
    });
    return reply.status(201).send(serializeCashLedgerEntry(result));
  });

  app.post("/api/v1/admin/accounting/entries/:entryId/void", async (request, reply) => {
    await requireCsrf(request, config, auth);
    const adminUser = await requireUser(request, config, auth);
    requireAdmin(adminUser);
    const params = entryIdParamSchema.parse(request.params);
    const body = cashVoidSchema.parse(request.body);
    if (!accounting.voidEntry) throw new AppError({ statusCode: 501, code: "CASH_CORRECTION_UNAVAILABLE", message: "帳務更正功能尚未啟用。" });
    return reply.send(serializeCashLedgerEntry(await accounting.voidEntry({ entryId: params.entryId, actorAdminId: adminUser.id, reason: body.reason })));
  });

  app.post("/api/v1/admin/accounting/entries/:entryId/correct", async (request, reply) => {
    await requireCsrf(request, config, auth);
    const adminUser = await requireUser(request, config, auth);
    requireAdmin(adminUser);
    const params = entryIdParamSchema.parse(request.params);
    const body = cashCorrectionSchema.parse(request.body);
    const idempotencyHeader = request.headers["idempotency-key"];
    const idempotencyKey = Array.isArray(idempotencyHeader) ? idempotencyHeader[0] : idempotencyHeader;
    if (!idempotencyKey) throw new AppError({ statusCode: 400, code: "IDEMPOTENCY_KEY_REQUIRED", message: "缺少冪等請求識別碼。" });
    if (!accounting.correctEntry) throw new AppError({ statusCode: 501, code: "CASH_CORRECTION_UNAVAILABLE", message: "帳務更正功能尚未啟用。" });
    return reply.send(serializeCashLedgerEntry(await accounting.correctEntry({
      entryId: params.entryId,
      actorAdminId: adminUser.id,
      reason: body.reason,
      replacement: {
        kind: body.kind,
        amount: body.amount,
        operatorAdminId: adminUser.id,
        idempotencyKey,
        ...(body.userId ? { userId: body.userId } : {}),
        ...(body.description ? { description: body.description } : {}),
        ...(body.occurredAt ? { occurredAt: new Date(body.occurredAt) } : {}),
      },
    })));
  });
}
