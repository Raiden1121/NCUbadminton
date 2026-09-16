ALTER TABLE "Reservation" ADD COLUMN "fee" INTEGER NOT NULL DEFAULT 0;

UPDATE "Reservation" AS reservation
SET "fee" = session."fee"
FROM "CourtSession" AS session
WHERE reservation."courtSessionId" = session."id";
