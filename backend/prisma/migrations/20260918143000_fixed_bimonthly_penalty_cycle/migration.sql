-- Align currently active penalties with the fixed two-month business cycle.
-- Historical violations remain unchanged; only active end dates are extended
-- when their previous period would end before the current cycle does.
UPDATE "Penalty"
SET "endAt" = (
  date_trunc('month', CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Taipei')
  + INTERVAL '2 months'
  - INTERVAL '1 millisecond'
) AT TIME ZONE 'Asia/Taipei'
WHERE "startAt" <= CURRENT_TIMESTAMP
  AND "endAt" > CURRENT_TIMESTAMP
  AND "endAt" < (
    date_trunc('month', CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Taipei')
    + INTERVAL '2 months'
    - INTERVAL '1 millisecond'
  ) AT TIME ZONE 'Asia/Taipei';
