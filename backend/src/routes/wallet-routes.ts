import { AppError } from "../lib/errors.js";
import { requireAdmin, requireCsrf, requireUser } from "./guards.js";
import { walletBatchRefundSchema, walletBatchTopUpSchema, walletTopUpSchema, walletUserIdParamSchema } from "./schemas.js";
import { serializeWallet } from "./serializers.js";
import type { RouteContext } from "./types.js";

export function registerWalletRoutes({ app, config, auth, wallet }: RouteContext): void {
  if (!wallet) return;

  app.get("/api/v1/wallet", async (request) => {
    const user = await requireUser(request, config, auth);
    return serializeWallet(await wallet.getWallet(user.id));
  });

  app.get("/api/v1/admin/wallets/:userId", async (request, reply) => {
    const admin = await requireUser(request, config, auth);
    requireAdmin(admin);
    const params = walletUserIdParamSchema.parse(request.params);
    return reply.send(serializeWallet(await wallet.getWallet(params.userId, { memberOnly: true })));
  });

  app.post("/api/v1/admin/wallets/topup", async (request, reply) => {
    await requireCsrf(request, config, auth);
    const admin = await requireUser(request, config, auth);
    requireAdmin(admin);
    const body = walletBatchTopUpSchema.parse(request.body);
    const idempotencyHeader = request.headers["idempotency-key"];
    const idempotencyKey = Array.isArray(idempotencyHeader) ? idempotencyHeader[0] : idempotencyHeader;
    if (!idempotencyKey) throw new AppError({ statusCode: 400, code: "IDEMPOTENCY_KEY_REQUIRED", message: "缺少冪等請求識別碼。" });
    if (!wallet.topUpMany) throw new AppError({ statusCode: 501, code: "WALLET_BATCH_TOPUP_UNAVAILABLE", message: "批次 Token 加值功能尚未啟用。" });
    const results = await wallet.topUpMany({
      userIds: body.userIds,
      operatorAdminId: admin.id,
      amount: body.amount,
      idempotencyKey,
      ...(body.reason ? { reason: body.reason } : {}),
    });
    return reply.send(results.map((result) => ({ userId: result.userId, wallet: serializeWallet(result.wallet) })));
  });

  app.post("/api/v1/admin/wallets/refund", async (request, reply) => {
    await requireCsrf(request, config, auth);
    const admin = await requireUser(request, config, auth);
    requireAdmin(admin);
    const body = walletBatchRefundSchema.parse(request.body);
    const idempotencyHeader = request.headers["idempotency-key"];
    const idempotencyKey = Array.isArray(idempotencyHeader) ? idempotencyHeader[0] : idempotencyHeader;
    if (!idempotencyKey) throw new AppError({ statusCode: 400, code: "IDEMPOTENCY_KEY_REQUIRED", message: "缺少冪等請求識別碼。" });
    if (!wallet.refundMany) throw new AppError({ statusCode: 501, code: "WALLET_REFUND_UNAVAILABLE", message: "Token 退款功能尚未啟用。" });
    const results = await wallet.refundMany({ userIds: body.userIds, operatorAdminId: admin.id, amount: body.amount, idempotencyKey });
    return reply.send(results.map((result) => ({ userId: result.userId, wallet: serializeWallet(result.wallet) })));
  });

  app.post("/api/v1/admin/wallets/:userId/topup", async (request, reply) => {
    await requireCsrf(request, config, auth);
    const admin = await requireUser(request, config, auth);
    requireAdmin(admin);
    const params = walletUserIdParamSchema.parse(request.params);
    const body = walletTopUpSchema.parse(request.body);
    const idempotencyHeader = request.headers["idempotency-key"];
    const idempotencyKey = Array.isArray(idempotencyHeader) ? idempotencyHeader[0] : idempotencyHeader;
    if (!idempotencyKey) throw new AppError({ statusCode: 400, code: "IDEMPOTENCY_KEY_REQUIRED", message: "缺少冪等請求識別碼。" });
    const result = await wallet.topUp({
      userId: params.userId,
      operatorAdminId: admin.id,
      amount: body.amount,
      idempotencyKey,
      ...(body.reason ? { reason: body.reason } : {}),
    });
    return reply.send(serializeWallet(result));
  });
}
