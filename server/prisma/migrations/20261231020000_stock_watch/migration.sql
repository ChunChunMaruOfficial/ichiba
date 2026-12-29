CREATE TABLE "RestockWatch" (
 "listingId" TEXT NOT NULL REFERENCES "Listing"(id) ON UPDATE CASCADE ON DELETE CASCADE,
 "userId" TEXT NOT NULL REFERENCES "User"(id) ON UPDATE CASCADE ON DELETE CASCADE,
 size TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY ("listingId","userId",size)
);
CREATE INDEX "RestockWatch_userId_idx" ON "RestockWatch"("userId");
CREATE TABLE "StockPoint" (
 id SERIAL PRIMARY KEY, "listingId" TEXT NOT NULL REFERENCES "Listing"(id) ON UPDATE CASCADE ON DELETE CASCADE,
 at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, quantity INT, sizes TEXT[]
);
CREATE INDEX "StockPoint_listingId_at_idx" ON "StockPoint"("listingId",at);

CREATE FUNCTION record_stock(l "Listing") RETURNS void LANGUAGE sql AS $$
 INSERT INTO "StockPoint" ("listingId",quantity,sizes)
 SELECT l.id, CASE WHEN l.status='SOLD' THEN 0 WHEN l.status IN ('PUBLISHED','RESERVED') THEN
   CASE WHEN l."multipleItems" THEN l."stockQuantity" WHEN cardinality(l.sizes)<=1 THEN 1 END END,
   CASE WHEN cardinality(l.sizes)>0 THEN l.sizes ELSE array_remove(ARRAY[l."sizeValue"],NULL) END
 WHERE l.status IN ('PUBLISHED','RESERVED','SOLD','HIDDEN');
$$;
CREATE FUNCTION stock_changed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' AND (OLD.status,OLD.sizes,OLD."sizeValue",OLD."stockQuantity",OLD."multipleItems")
   IS NOT DISTINCT FROM (NEW.status,NEW.sizes,NEW."sizeValue",NEW."stockQuantity",NEW."multipleItems") THEN RETURN NEW; END IF;
 PERFORM record_stock(NEW);
 RETURN NEW;
END $$;
CREATE TRIGGER stock_point AFTER INSERT OR UPDATE OF status,sizes,"sizeValue","stockQuantity","multipleItems" ON "Listing"
 FOR EACH ROW EXECUTE FUNCTION stock_changed();
SELECT record_stock(l) FROM "Listing" l WHERE l.status IN ('PUBLISHED','RESERVED','SOLD','HIDDEN');
ALTER TABLE "ShopProduct" ADD COLUMN "catalogSizes" TEXT[] DEFAULT ARRAY[]::TEXT[];
