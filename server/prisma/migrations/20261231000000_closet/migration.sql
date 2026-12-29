CREATE TABLE "ClosetCard" (
  id TEXT PRIMARY KEY REFERENCES "BuyRequestItem"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  fields JSONB NOT NULL,
  cover TEXT,
  source JSONB,
  attempts INTEGER NOT NULL DEFAULT 0
);
CREATE FUNCTION save_closet_card(i "BuyRequestItem") RETURNS void LANGUAGE sql AS $$
 INSERT INTO "ClosetCard"(id,fields,source)
 SELECT i.id, jsonb_build_object('title',l.title,'category',l.category,'subcategory',l.subcategory,
 'sizeSystem',l."sizeSystem",'sizeValue',CASE WHEN i."bodyMeasurements" IS NULL THEN coalesce(i.size,i."purchasedSize",l."sizeValue") END,
 'brand',coalesce(l.brand,''),'material',l.material,'season',l.season,'color',coalesce(i."purchasedColor",l.color),'gender',l.gender),
 (SELECT jsonb_build_object('provider',p.provider,'key',p.key) FROM "Photo" p WHERE p."listingId"=l.id ORDER BY p."isCover" DESC,p."order" LIMIT 1)
 FROM "Listing" l WHERE l.id=i."listingId" ON CONFLICT DO NOTHING;
$$;
CREATE FUNCTION capture_closet_card() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM save_closet_card(NEW);
 RETURN NEW;
END $$;
CREATE TRIGGER closet_capture AFTER INSERT ON "BuyRequestItem" FOR EACH ROW EXECUTE FUNCTION capture_closet_card();
SELECT save_closet_card(i) FROM "BuyRequestItem" i JOIN "BuyRequest" r ON r.id=i."requestId" WHERE r.status NOT IN ('CANCELLED','DECLINED');
CREATE TABLE "WardrobeNote" (
 id TEXT PRIMARY KEY, "userId" TEXT NOT NULL REFERENCES "User"(id) ON DELETE CASCADE ON UPDATE CASCADE,
 kind TEXT NOT NULL,label TEXT NOT NULL,query TEXT NOT NULL,ids TEXT[],
 checked TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,created TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "WardrobeNote_userId_kind_query_key" ON "WardrobeNote"("userId",kind,query);
CREATE INDEX "WardrobeNote_kind_checked_idx" ON "WardrobeNote"(kind,checked);
