-- Add the third account role while preserving existing ADMIN accounts.
ALTER TYPE "UserRole" ADD VALUE 'SUPER_ADMIN';

CREATE TYPE "MembershipCodeGrant" AS ENUM ('PREMIUM_MEMBERSHIP', 'ADMIN_ROLE', 'SUPER_ADMIN_ROLE');
ALTER TABLE "PremiumCode" ADD COLUMN "grant" "MembershipCodeGrant" NOT NULL DEFAULT 'PREMIUM_MEMBERSHIP';
UPDATE "PremiumCode" SET "expiresAt" = "createdAt" + INTERVAL '7 days' WHERE "expiresAt" IS NULL;

CREATE TYPE "CashLedgerDirection" AS ENUM ('INCOME', 'EXPENSE');
CREATE TYPE "CashLedgerKind" AS ENUM ('TOKEN_TOPUP', 'BALL_PURCHASE', 'COURT_RENTAL', 'OTHER_INCOME', 'OTHER_EXPENSE');

CREATE TABLE "CashLedgerEntry" (
    "id" UUID NOT NULL,
    "kind" "CashLedgerKind" NOT NULL,
    "direction" "CashLedgerDirection" NOT NULL,
    "amount" INTEGER NOT NULL,
    "userId" UUID,
    "description" TEXT,
    "occurredAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "operatorAdminId" UUID NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CashLedgerEntry_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CashLedgerEntry_idempotencyKey_key" ON "CashLedgerEntry"("idempotencyKey");
CREATE INDEX "CashLedgerEntry_occurredAt_idx" ON "CashLedgerEntry"("occurredAt");
CREATE INDEX "CashLedgerEntry_direction_occurredAt_idx" ON "CashLedgerEntry"("direction", "occurredAt");
CREATE INDEX "CashLedgerEntry_userId_occurredAt_idx" ON "CashLedgerEntry"("userId", "occurredAt");

ALTER TABLE "CashLedgerEntry"
ADD CONSTRAINT "CashLedgerEntry_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "CashLedgerEntry"
ADD CONSTRAINT "CashLedgerEntry_operatorAdminId_fkey"
FOREIGN KEY ("operatorAdminId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
