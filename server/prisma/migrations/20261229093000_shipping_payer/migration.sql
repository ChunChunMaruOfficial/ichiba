ALTER TABLE "ShippingProfile" ADD COLUMN "payer" TEXT NOT NULL DEFAULT 'CHOICE'
  CHECK ("payer" IN ('BUYER', 'SELLER', 'CHOICE'));

UPDATE "ShippingProfile" SET "payer" = "dispatch"->>'payer'
WHERE "dispatch"->>'payer' IN ('SELLER', 'BUYER');
