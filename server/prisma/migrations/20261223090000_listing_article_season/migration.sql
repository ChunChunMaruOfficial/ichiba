BEGIN;

-- Existing foreign keys use ON UPDATE CASCADE. The only product key remains
-- Listing.id, a decimal article stored as text, including in all references.
LOCK TABLE "Listing" IN ACCESS EXCLUSIVE MODE;
CREATE SEQUENCE listing_article_seq START WITH 100000001 MAXVALUE 9999999999;
ALTER SEQUENCE listing_article_seq OWNED BY "Listing".id;
ALTER TABLE "Listing" ADD COLUMN season TEXT,
  ALTER COLUMN id SET DEFAULT nextval('listing_article_seq')::text;
COMMENT ON COLUMN "Listing".id IS 'Артикул товара (article), единый для обоих каталогов';

CREATE TABLE "ListingRedirect" (
  "legacyId" TEXT PRIMARY KEY,
  article TEXT NOT NULL UNIQUE
);
INSERT INTO "ListingRedirect" ("legacyId", article)
SELECT id, nextval('listing_article_seq')::text FROM "Listing" ORDER BY "createdAt", id;

UPDATE "Listing" l SET id = r.article FROM "ListingRedirect" r WHERE l.id = r."legacyId";
ALTER TABLE "Listing" ADD CONSTRAINT listing_article_format CHECK (id ~ '^[1-9][0-9]{8,9}$');
ALTER TABLE "ListingRedirect" ADD CONSTRAINT "ListingRedirect_article_fkey"
  FOREIGN KEY (article) REFERENCES "Listing"(id) ON UPDATE CASCADE ON DELETE CASCADE;

-- Non-FK references, including the ordered lists kept by importers.
UPDATE "ShopProduct" p SET "listingId" = r.article FROM "ListingRedirect" r WHERE p."listingId" = r."legacyId";
UPDATE "TgPost" p SET "listingIds" = ARRAY(
  SELECT coalesce(r.article, x.id) FROM unnest(p."listingIds") WITH ORDINALITY x(id, n)
  LEFT JOIN "ListingRedirect" r ON r."legacyId" = x.id ORDER BY x.n
) WHERE cardinality(p."listingIds") > 0;
UPDATE "Report" p SET "targetId" = r.article FROM "ListingRedirect" r WHERE p."targetId" = r."legacyId" AND p."targetType" IN ('LISTING','APPEAL');
UPDATE "ModerationAction" p SET "targetId" = r.article FROM "ListingRedirect" r WHERE p."targetId" = r."legacyId" AND upper(p."targetType") = 'LISTING';
UPDATE "AiRun" p SET "subjectId" = r.article FROM "ListingRedirect" r WHERE p."subjectId" = r."legacyId";
UPDATE seller_activity_log p SET listing_id = r.article FROM "ListingRedirect" r WHERE p.listing_id = r."legacyId";
UPDATE seller_activity_log p SET entity_id = r.article FROM "ListingRedirect" r WHERE p.entity_id = r."legacyId";
UPDATE activity_inbox p SET listing_id = r.article FROM "ListingRedirect" r WHERE p.listing_id = r."legacyId";
UPDATE activity_inbox p SET entity_id = r.article FROM "ListingRedirect" r WHERE p.entity_id = r."legacyId";

-- Preserve historical variants and ensure repeat purchases group with them.
UPDATE "BuyRequestItem" SET "variantId" = md5(jsonb_build_array("listingId","purchasedSize","purchasedColor")::text);
UPDATE "Review" r SET "variantId" = i."variantId" FROM "BuyRequestItem" i WHERE r."orderItemId" = i.id;

-- Replace exact IDs in structured data, preserving all free text and other IDs.
CREATE FUNCTION pg_temp.article_refs(v jsonb) RETURNS jsonb LANGUAGE plpgsql STABLE STRICT AS $$
BEGIN
  CASE jsonb_typeof(v)
    WHEN 'string' THEN
      RETURN coalesce((SELECT to_jsonb(article) FROM "ListingRedirect" WHERE "legacyId" = v #>> '{}'), v);
    WHEN 'array' THEN
      RETURN coalesce((SELECT jsonb_agg(pg_temp.article_refs(value) ORDER BY ordinality) FROM jsonb_array_elements(v) WITH ORDINALITY), v);
    WHEN 'object' THEN
      RETURN coalesce((SELECT jsonb_object_agg(coalesce(r.article, e.key), pg_temp.article_refs(e.value))
        FROM jsonb_each(v) e LEFT JOIN "ListingRedirect" r ON r."legacyId" = e.key), v);
    ELSE RETURN v;
  END CASE;
END $$;
UPDATE "Notification" SET payload = pg_temp.article_refs(payload) WHERE payload ?| ARRAY['listingId','listingIds','items'];
UPDATE "AssistantAction" SET args = pg_temp.article_refs(args), snapshot = pg_temp.article_refs(snapshot);
UPDATE "AssistantMessage" SET buttons = pg_temp.article_refs(buttons) WHERE buttons IS NOT NULL;
UPDATE "Signal" SET meta = pg_temp.article_refs(meta) WHERE meta ?| ARRAY['listingId','ids','listingIds'];
DROP FUNCTION pg_temp.article_refs(jsonb);

COMMIT;
