CREATE TABLE "ShippingProfile" (
  "userId" TEXT PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "addresses" JSONB NOT NULL,
  "dispatch" JSONB
);
ALTER TABLE "BuyRequest" ADD COLUMN "recipient" JSONB, ADD COLUMN "shipment" JSONB;
