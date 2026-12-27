ALTER TABLE "Listing" ADD COLUMN "importKey" TEXT, ADD COLUMN "sellerSku" TEXT;
CREATE UNIQUE INDEX "Listing_active_import" ON "Listing" ("importKey")
WHERE "importKey" IS NOT NULL AND status <> 'DELETED';
