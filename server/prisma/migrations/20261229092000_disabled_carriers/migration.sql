ALTER TABLE "ShippingProfile" ADD COLUMN "disabledCarriers" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
