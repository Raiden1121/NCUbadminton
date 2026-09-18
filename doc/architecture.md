# NCU MIS 羽球會員平台架構

## GCP topology

```mermaid
flowchart LR
  B[Browser] --> F[Firebase Hosting\nReact/Vite SPA]
  F -->|/api rewrite| R[Cloud Run\nFastify modular monolith]
  R --> P[NCU Portal\nOAuth Authorization Code]
  R -->|localhost:5432| C[Cloud SQL Auth Proxy\nsidecar]
  C --> SQL[(Cloud SQL\nPostgreSQL)]
  R --> GCS[(Cloud Storage\nprivate signed uploads)]
  R --> SM[Secret Manager]
  S[Cloud Scheduler] -->|OIDC internal job| R
  R --> T[Cloud Tasks\nemail queue]
  T --> R
  R --> E[Transactional Email Provider]
  R --> L[Cloud Logging]
  R --> M[Cloud Monitoring]
  GH[GitHub Actions] --> AR[Artifact Registry]
  AR --> R
```

Firebase Hosting serves the SPA and rewrites `/api/**` to Cloud Run so production can use one browser origin. Cloud Run is a modular monolith; each domain has separate domain/application/infrastructure boundaries, while PostgreSQL transactions remain the consistency boundary.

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

## Scheduler and asynchronous work

| Trigger | Schedule | Boundary | Idempotency |
| --- | --- | --- | --- |
| No-show job | every 5 minutes, Asia/Taipei | Cloud Scheduler → `/internal/jobs/no-show` | unique `Violation.reservationId` |
| Expiry cleanup | every 10 minutes, Asia/Taipei | Cloud Scheduler → `/internal/jobs/cleanup` | status／`archivedAt` transition is repeat-safe |
| Email delivery | Cloud Tasks push / retry | claim `PENDING` delivery rows | `NotificationDelivery` id + attempts |
| Session cancellation | synchronous transaction | `OutboxJob` created with session key | `session-cancel:{id}` |
| Notification email | after publish | `OutboxJob` → email queue | `notification-email:{id}` |

Scheduled/internal routes must require Cloud Scheduler or Cloud Tasks OIDC identity in production. The local `job:no-show`, `job:cleanup` and `job:email` scripts are operational fallbacks for development.

Important notification events (reservation status changes, session cancellation and penalty activation) are written in the same database transaction as the business change. Email delivery is deliberately outside that transaction: an outbox row is claimed with a lease, then retried without duplicating the in-app notification.

## Cost posture

The baseline uses Cloud Run scale-to-zero, a small zonal Cloud SQL instance, one private Storage bucket, Artifact Registry and managed scheduler/tasks. The largest steady cost is Cloud SQL; storage and serverless request costs should remain small for a campus club workload. Keep Cloud SQL backup retention bounded, avoid GKE/VM/Redis/Kafka, and inspect the GCP Billing console after the first month. Exact prices vary by region, quota and traffic and are intentionally not hard-coded here.
