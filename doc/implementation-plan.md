# Commit-sized implementation plan

這份 checkout 已完成下列可獨立驗證的 slices；每一 slice 保持 domain、application、infrastructure、route 分層：

1. Monorepo、npm workspaces、共用 config/shared、Vitest、Docker PostgreSQL、Prisma schema/migrations。
2. Pulumi GCP foundation：Firebase Hosting、Cloud Run、Cloud SQL、Storage、Artifact Registry、Secret Manager、Scheduler、Tasks、Monitoring。
3. Portal OAuth、state replay protection、Basic Auth token exchange、nullable identity sync、User provisioning、HttpOnly DB session、CSRF、logout、`/me`、bootstrap Admin。
4. Membership / Premium Code：hash-only one-time code、transaction redemption、active Premium extension、revoke、RBAC。
5. Court Session / Reservation / Ranking：pure ranking service、one-hour freeze、frozen waitlist、capacity change、session cancellation、QR group。
6. Violation / Penalty：60-day rolling window、14-day penalty、late cancel、no-show job、idempotent violation creation。
7. Wallet / Check-in：immutable ledger、wallet/reservation locks、Token insufficient => full cash、partial group check-in、idempotent payment/check-in。
8. Notification / Email：in-app recipients、outbox、Cloud Tasks-compatible delivery claim/retry、Gmail SMTP App Password adapter。
9. Competition / Admin / Audit：published external registration links、role grants、admin actions and before/after audit。
10. React mobile-first shell、Portal CTA、authenticated home/profile、可用的場次／預約、wallet、通知與 Admin dashboard 頁面、API client、Tailwind/Vite build。

## Remaining production checklist

- 建立 production Portal OAuth Client，確認 production callback 與 same-domain Firebase rewrite。
- 在 GCP Secret Manager 建立 secret versions，授予 Cloud Run runtime service account，禁止 secret 出現在 build args、frontend env 或 logs。
- 設定 Cloud SQL private networking / connector、backup retention、maintenance window 與 migration deploy job。
- 將 Gmail SMTP secret 移入 Secret Manager，設定 Cloud Tasks queue target / retry / dead-letter policy。
- 將 outbox dispatcher 接到 Cloud Tasks；目前 email worker 已有 claim、lease、retry 與 internal endpoint，但尚未自動 enqueue Cloud Tasks。
- 補上 multi-session BookingGroup 操作、QR 顯示／重新取得策略，以及 signed upload 完成後的 avatar／competition attachment metadata finalize。
- 加入 Playwright critical E2E（real local Portal client）與 authenticated deployment smoke。
- 由 `workflow_dispatch` 執行 deploy，確認 Cloud Run health、Firebase rewrite、OAuth callback、session cookie、Scheduler 與 alert policy。
