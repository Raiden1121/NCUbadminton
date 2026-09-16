CREATE TYPE "CashLedgerStatus" AS ENUM ('ACTIVE', 'VOIDED');

ALTER TABLE "CashLedgerEntry"
  ADD COLUMN "status" "CashLedgerStatus" NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN "voidedAt" TIMESTAMPTZ(6),
  ADD COLUMN "voidedById" UUID,
  ADD COLUMN "voidReason" TEXT,
  ADD COLUMN "replacementOfId" UUID;

CREATE INDEX "CashLedgerEntry_status_occurredAt_idx" ON "CashLedgerEntry"("status", "occurredAt");
CREATE INDEX "CashLedgerEntry_replacementOfId_idx" ON "CashLedgerEntry"("replacementOfId");

ALTER TABLE "CashLedgerEntry"
  ADD CONSTRAINT "CashLedgerEntry_voidedById_fkey"
  FOREIGN KEY ("voidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
