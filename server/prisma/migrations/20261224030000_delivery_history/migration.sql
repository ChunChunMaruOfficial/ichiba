ALTER TABLE "BuyRequest"
  ADD COLUMN "deliveryLog" JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN "shippingSyncAt" TIMESTAMP(3);
