CREATE TYPE "PaymentPreference" AS ENUM ('TOKEN', 'CASH');

ALTER TABLE "BookingGroup"
ADD COLUMN "qrTokenCiphertext" TEXT,
ADD COLUMN "paymentPreference" "PaymentPreference" NOT NULL DEFAULT 'TOKEN';
