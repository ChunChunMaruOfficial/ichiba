ALTER TABLE "Listing" ADD COLUMN "multipleItems" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "stockQuantity" INTEGER,
  ADD CONSTRAINT "listing_stock_valid" CHECK ("stockQuantity" IS NULL OR ("multipleItems" AND "stockQuantity" BETWEEN 0 AND 999999));
