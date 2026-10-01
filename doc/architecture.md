# NCU MIS 羽球會員平台架構

## Linode VPS topology

```mermaid
flowchart LR
  B[Browser] --> C[Caddy\nHTTPS + SPA]
  C -->|/api/*| A[Fastify API\nSERVICE_MODE=api]
  T[systemd timers] -->|127.0.0.1:3001\ninternal token| J[Fastify jobs\nSERVICE_MODE=jobs]
  A --> DB[(PostgreSQL 16\nprivate Docker network)]
  J --> DB
  A --> P[NCU Portal\nOAuth Authorization Code]
  A --> E[Gmail SMTP]
  GH[GitHub Actions] -->|SSH rollout| VPS[Linode VPS]
  GH -->|immutable images| R[GHCR]
  R --> VPS
```

The production origin is `https://ncumisbadminton.raiden121.work`. Caddy serves the React/Vite SPA, proxies only `/api/*` to the API container, returns an explicit 404 for `/internal/*`, and keeps browser API calls same-origin. The API and jobs containers use the same application image with separate `SERVICE_MODE` values. PostgreSQL runs on the same Linode VPS but has no public host port; API and jobs reach it through the private Compose network.

The exact Portal callback is `https://ncumisbadminton.raiden121.work/api/v1/auth/portal/callback`. Gmail SMTP and NCU Portal remain external integrations. Competition attachments and automated backups are outside this migration scope.

## Domain boundaries

| Module | Owns | Does not own |
| --- | --- | --- |
| Auth / Identity | Portal OAuth, state, identity sync, sessions, CSRF | ranking or payment decisions |
| User / Admin | role changes, bootstrap, audit actor | Portal password or raw payload |
| Membership | NORMAL/PREMIUM, Portal account boundary, code redemption | reservation ordering |
| Reservations | sessions, groups, reservations, capacity | payment settlement |
| Ranking | pure candidate ordering and frozen order | HTTP and SQL |
| Violations | late cancel, no-show, fixed two-month count, penalty | UI warning copy |
| Wallet / Check-in | ledger, QR, payment decision and atomic check-in | Portal identity |
| Notifications | in-app recipient projection, outbox, email delivery | business event decision |
| Competition | published announcements and external registration URL | registration provider |

## Data model

```mermaid
erDiagram
  USER ||--o| PORTAL_IDENTITY : has
  USER ||--o| MEMBERSHIP : has
  USER ||--o| WALLET : owns
  USER ||--o{ AUTH_SESSION : opens
  USER ||--o{ RESERVATION : makes
  USER ||--o{ VIOLATION : receives
  USER ||--o{ PENALTY : receives
  COURT_SESSION ||--o{ RESERVATION : contains
  BOOKING_GROUP ||--o{ RESERVATION : groups
  BOOKING_GROUP ||--o{ PAYMENT : pays
  RESERVATION ||--o| CHECK_IN : gets
  PAYMENT ||--o{ PAYMENT_RESERVATION : allocates
  RESERVATION ||--o{ PAYMENT_RESERVATION : allocated
  WALLET ||--o{ WALLET_TRANSACTION : records
  NOTIFICATION ||--o{ NOTIFICATION_RECIPIENT : targets
  NOTIFICATION ||--o{ NOTIFICATION_DELIVERY : delivers
  USER ||--o{ AUDIT_LOG : acts
  USER {
    uuid id PK
    enum role
  }
  PORTAL_IDENTITY {
    bigint portalId UK
    string identifier
    string studentId
    json academyRecords
    json facultyRecords
    string email
  }
  MEMBERSHIP {
    enum tier
    datetime premiumExpiresAt
  }
  AUTH_SESSION {
    string tokenHash UK
    string csrfTokenHash
    datetime expiresAt
    datetime revokedAt
  }
  COURT_SESSION {
    datetime startsAt
    int capacity
    int fee
    datetime rankingLockedAt
  }
  RESERVATION {
    enum status
    int rank
    int lockedRank
    int waitlistPosition
  }
  WALLET_TRANSACTION {
    int amount
    int balanceBefore
    int balanceAfter
    string idempotencyKey UK
  }
```

Raw Portal payload and access token are deliberately absent from this model. Optional Portal fields are nullable.

## Reservation state and ranking

```mermaid
stateDiagram-v2
  [*] --> CONFIRMED: reserve / rank within capacity
  [*] --> WAITLISTED: reserve / rank after capacity
  CONFIRMED --> WAITLISTED: capacity reduced before/after lock
  WAITLISTED --> CONFIRMED: cancellation promotes frozen tail
  CONFIRMED --> CANCELLED: member cancellation
  WAITLISTED --> CANCELLED: member cancellation
  CONFIRMED --> CHECKED_IN: admin scans QR
  CONFIRMED --> NO_SHOW: scheduler after grace period
  CONFIRMED --> SESSION_CANCELLED: admin cancels session
  WAITLISTED --> SESSION_CANCELLED: admin cancels session
```

Before lock, candidates sort by:

```text
Admin > Premium normal > Premium penalty > Normal normal > Normal penalty
```

Ties sort by `reservedAt`, then stable reservation id. At `startsAt - 1 hour` (or explicit admin lock), the current order is written to `lockedRank`. After that point, capacity changes and cancellations preserve the existing order; a new reservation is appended to the frozen tail. Controllers never accept a rank override.

Late-cancel violations use a fixed two-month cycle threshold of 4; no-show violations use a threshold of 2. Either threshold creates a penalty through the end of the current cycle, and the unique reservation violation key makes scheduler retries safe.

```text
reserve(sessionId, userId):
  BEGIN
  SELECT CourtSession FOR UPDATE
  if session is inside one-hour window: freeze current active order
  reject if user already has active reservation
  create BookingGroup with hash(QR opaque token)
  create Reservation as temporary WAITLISTED
  load active candidates + effective membership + active penalty
  ranked = Ranking.rank(candidates, capacity, lockedOrder)
  update rank/status/waitlistPosition for every active row
  COMMIT
  return reservation and raw QR token once
```

## Check-in transaction

```text
checkIn(qr, reservationIds, idempotencyKey):
  BEGIN
  resolve QR by hash; verify operator ADMIN
  if Payment/CheckIn for this key exists: return saved result
  SELECT Wallet FOR UPDATE
  SELECT group reservations FOR UPDATE
  select requested confirmed reservations (or all confirmed in group)
  total = sum(session.fee)
  decision = Token if balance >= total, otherwise full Cash
  if Token: update wallet and append immutable ledger row
  create Payment and PaymentReservation rows
  create one CheckIn per selected reservation
  update reservations to CHECKED_IN
  COMMIT
```

A cash fallback never creates a partial Token debit. Unique idempotency keys cover payment, wallet transaction and check-in retries.

## systemd jobs and asynchronous work

| Trigger | Schedule | Boundary | Idempotency |
| --- | --- | --- | --- |
| No-show job | every 5 minutes, Asia/Taipei | systemd → loopback `/internal/jobs/no-show` | unique `Violation.reservationId` |
| Expiry cleanup | every 10 minutes, Asia/Taipei | systemd → loopback `/internal/jobs/cleanup` | status／`archivedAt` transition is repeat-safe |
| Email delivery | every minute, Asia/Taipei | systemd → loopback `/internal/jobs/email` | claim `PENDING` delivery rows |
| Session cancellation | synchronous transaction | `OutboxJob` created with session key | `session-cancel:{id}` |
| Notification email | after publish | `OutboxJob` → Gmail SMTP worker | `notification-email:{id}` |

The jobs container is published only on `127.0.0.1:3001`. Each systemd service calls the matching `/internal/jobs/*` route with `X-Internal-Job-Token`; Caddy never proxies these paths. The jobs service keeps constant-time token comparison and idempotency rules. The local `job:no-show`, `job:cleanup` and `job:email` scripts remain development/operator fallbacks.

Important notification events (reservation status changes, session cancellation and penalty activation) are written in the same database transaction as the business change. Email delivery is deliberately outside that transaction: an outbox row is claimed with a lease, then retried without duplicating the in-app notification.

## Cost and operational posture

The baseline uses one low-resource Linode VPS for approximately 250 users. Docker Compose supervises the API, jobs, web and PostgreSQL containers with bounded memory/CPU limits; PostgreSQL uses conservative memory settings, and a systemd monitor records low-memory, swap and disk warnings. GHCR stores immutable images and GitHub Actions deploys them over pinned SSH. The design intentionally does not add a second VPS, managed database, CDN, autoscaling layer or attachment volume. Automated offsite backups and restore drills are separate follow-up work, not a capability of this release.
