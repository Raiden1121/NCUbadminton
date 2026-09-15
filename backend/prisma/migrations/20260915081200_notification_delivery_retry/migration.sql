ALTER TABLE "NotificationDelivery"
ADD COLUMN "availableAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE INDEX "NotificationDelivery_status_availableAt_createdAt_idx"
ON "NotificationDelivery"("status", "availableAt", "createdAt");
