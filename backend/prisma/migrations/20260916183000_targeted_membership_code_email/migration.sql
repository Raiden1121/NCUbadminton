ALTER TABLE "PremiumCode"
  ADD COLUMN "recipientUserId" UUID;

CREATE INDEX "PremiumCode_recipientUserId_status_idx"
  ON "PremiumCode"("recipientUserId", "status");

ALTER TABLE "PremiumCode"
  ADD CONSTRAINT "PremiumCode_recipientUserId_fkey"
  FOREIGN KEY ("recipientUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "NotificationDelivery"
  ADD COLUMN "premiumCodeId" UUID;

CREATE UNIQUE INDEX "NotificationDelivery_premiumCodeId_key"
  ON "NotificationDelivery"("premiumCodeId");

ALTER TABLE "NotificationDelivery"
  ADD CONSTRAINT "NotificationDelivery_premiumCodeId_fkey"
  FOREIGN KEY ("premiumCodeId") REFERENCES "PremiumCode"("id") ON DELETE CASCADE ON UPDATE CASCADE;
