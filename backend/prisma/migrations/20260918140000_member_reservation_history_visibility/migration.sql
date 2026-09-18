ALTER TABLE "Reservation"
ADD COLUMN "memberHiddenAt" TIMESTAMPTZ(6);

CREATE INDEX "Reservation_userId_memberHiddenAt_reservedAt_idx"
ON "Reservation"("userId", "memberHiddenAt", "reservedAt");
