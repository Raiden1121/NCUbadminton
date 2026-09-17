ALTER TYPE "CashLedgerKind" ADD VALUE IF NOT EXISTS 'TOKEN_REFUND';

-- Repair only legacy open sessions that are longer than one hour and have no
-- dependent records. Sessions with reservations, admin participation, or any
-- overlapping session are left untouched for manual review.
CREATE TEMP TABLE "_HourlySessionSplits" AS
SELECT
  s."id" AS "oldId",
  slot_start AS "startsAt",
  slot_start + INTERVAL '1 hour' AS "endsAt",
  s."courtCount",
  s."capacity",
  s."fee",
  s."status",
  s."rankingLockedAt",
  s."cancelledAt",
  s."createdAt",
  s."updatedAt",
  FLOOR(EXTRACT(EPOCH FROM (s."endsAt" - s."startsAt")) / 3600)::INTEGER AS "slotCount"
FROM "CourtSession" s
CROSS JOIN LATERAL generate_series(
  s."startsAt",
  s."endsAt" - INTERVAL '1 hour',
  INTERVAL '1 hour'
) AS slots(slot_start)
WHERE s."status" = 'OPEN'
  AND s."endsAt" - s."startsAt" > INTERVAL '1 hour'
  AND MOD(EXTRACT(EPOCH FROM (s."endsAt" - s."startsAt"))::BIGINT, 3600) = 0
  AND NOT EXISTS (
    SELECT 1
    FROM "Reservation" r
    WHERE r."courtSessionId" = s."id"
  )
  AND NOT EXISTS (
    SELECT 1
    FROM "AdminParticipation" p
    WHERE p."courtSessionId" = s."id"
  )
  AND NOT EXISTS (
    SELECT 1
    FROM "CourtSession" other
    WHERE other."id" <> s."id"
      AND other."startsAt" < slot_start + INTERVAL '1 hour'
      AND other."endsAt" > slot_start
  );

DELETE FROM "_HourlySessionSplits" candidate
WHERE candidate."oldId" IN (
  SELECT "oldId"
  FROM "_HourlySessionSplits"
  GROUP BY "oldId"
  HAVING COUNT(*) <> MAX("slotCount")
);

INSERT INTO "CourtSession" (
  "id",
  "startsAt",
  "endsAt",
  "courtCount",
  "capacity",
  "fee",
  "status",
  "rankingLockedAt",
  "cancelledAt",
  "createdAt",
  "updatedAt"
)
SELECT
  gen_random_uuid(),
  "startsAt",
  "endsAt",
  "courtCount",
  "capacity",
  "fee",
  "status",
  "rankingLockedAt",
  "cancelledAt",
  "createdAt",
  "updatedAt"
FROM "_HourlySessionSplits";

DELETE FROM "CourtSession" s
USING (
  SELECT DISTINCT "oldId"
  FROM "_HourlySessionSplits"
) candidate
WHERE s."id" = candidate."oldId";
