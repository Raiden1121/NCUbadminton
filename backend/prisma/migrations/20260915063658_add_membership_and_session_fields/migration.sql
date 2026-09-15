-- AlterTable
ALTER TABLE "CourtSession" ADD COLUMN     "fee" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "PremiumCode" ADD COLUMN     "durationDays" INTEGER NOT NULL DEFAULT 30;
