-- Make the payments table provider-neutral (Cashfree replaces Razorpay).
-- Safe to re-run: each step checks the current state first.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'payments' AND column_name = 'razorpayOrderId') THEN
    ALTER TABLE "payments" RENAME COLUMN "razorpayOrderId" TO "providerOrderId";
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'payments' AND column_name = 'razorpayPaymentId') THEN
    ALTER TABLE "payments" RENAME COLUMN "razorpayPaymentId" TO "providerPaymentId";
  END IF;
END $$;
ALTER INDEX IF EXISTS "payments_razorpayOrderId_key" RENAME TO "payments_providerOrderId_key";
ALTER INDEX IF EXISTS "payments_razorpayPaymentId_key" RENAME TO "payments_providerPaymentId_key";
ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "provider" TEXT NOT NULL DEFAULT 'cashfree';
