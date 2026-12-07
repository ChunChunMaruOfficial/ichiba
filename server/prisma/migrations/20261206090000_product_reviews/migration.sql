BEGIN;
-- DropIndex
DROP INDEX "Review_requestId_key";

-- AlterTable
ALTER TABLE "BuyRequestItem" ADD COLUMN     "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
ADD COLUMN     "invitedAt" TIMESTAMP(3),
ADD COLUMN     "purchasedColor" TEXT,
ADD COLUMN     "purchasedSize" TEXT,
ADD COLUMN     "variantId" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "Review" ADD COLUMN     "color" TEXT,
ADD COLUMN     "fit" TEXT,
ADD COLUMN     "hasPhotos" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "height" INTEGER,
ADD COLUMN     "moderation" TEXT NOT NULL DEFAULT 'clean',
ADD COLUMN     "orderItemId" TEXT,
ADD COLUMN     "photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "replyModeration" TEXT NOT NULL DEFAULT 'clean',
ADD COLUMN     "size" TEXT,
ADD COLUMN     "variantId" TEXT,
ADD COLUMN     "weight" INTEGER;

-- CreateTable
CREATE TABLE "ReviewThread" (
    "reviewId" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'discussion',
    "status" TEXT NOT NULL DEFAULT 'open',
    "resolutionType" TEXT,
    "resolutionText" TEXT,
    "closedAt" TIMESTAMP(3),
    "closedBy" TEXT,

    CONSTRAINT "ReviewThread_pkey" PRIMARY KEY ("reviewId")
);

-- CreateTable
CREATE TABLE "ReviewMessage" (
    "id" TEXT NOT NULL,
    "reviewId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "moderation" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReviewMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seller_metrics" (
    "seller_id" TEXT NOT NULL,
    "response_rate_30d" DOUBLE PRECISION NOT NULL,
    "avg_response_time_hours" DOUBLE PRECISION,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "seller_metrics_pkey" PRIMARY KEY ("seller_id")
);

-- CreateTable
CREATE TABLE "review_audit_log" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "reviewId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "review_audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReviewDelivery" (
    "id" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "dueAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),

    CONSTRAINT "ReviewDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReviewThread_kind_status_idx" ON "ReviewThread"("kind", "status");

-- CreateIndex
CREATE INDEX "ReviewMessage_reviewId_createdAt_idx" ON "ReviewMessage"("reviewId", "createdAt");

-- CreateIndex
CREATE INDEX "ReviewDelivery_sentAt_dueAt_idx" ON "ReviewDelivery"("sentAt", "dueAt");

-- CreateIndex
CREATE UNIQUE INDEX "ReviewDelivery_recipientId_event_key" ON "ReviewDelivery"("recipientId", "event");

-- CreateIndex
CREATE UNIQUE INDEX "BuyRequestItem_id_key" ON "BuyRequestItem"("id");

-- CreateIndex
CREATE UNIQUE INDEX "Review_orderItemId_key" ON "Review"("orderItemId");

-- CreateIndex
CREATE INDEX "Review_variantId_idx" ON "Review"("variantId");

-- CreateIndex
CREATE INDEX "Review_createdAt_idx" ON "Review"("createdAt");

CREATE FUNCTION snapshot_review_variant() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  SELECT CASE WHEN NEW."bodyMeasurements" IS NOT NULL THEN 'По меркам' ELSE COALESCE(NEW.size,l."sizeValue") END, l.color
    INTO NEW."purchasedSize", NEW."purchasedColor" FROM "Listing" l WHERE l.id=NEW."listingId";
  NEW."variantId" := md5(jsonb_build_array(NEW."listingId", NEW."purchasedSize", NEW."purchasedColor")::text);
  SELECT "completedAt" INTO NEW."invitedAt" FROM "BuyRequest" WHERE id=NEW."requestId" AND status='COMPLETED';
  RETURN NEW;
END $$;
CREATE TRIGGER purchase_variant BEFORE INSERT ON "BuyRequestItem" FOR EACH ROW EXECUTE FUNCTION snapshot_review_variant();
UPDATE "BuyRequestItem" i SET "purchasedSize"=CASE WHEN i."bodyMeasurements" IS NOT NULL THEN 'По меркам' ELSE COALESCE(i.size,l."sizeValue") END,
  "purchasedColor"=l.color FROM "Listing" l WHERE l.id=i."listingId";
UPDATE "BuyRequestItem" SET "variantId"=md5(jsonb_build_array("listingId","purchasedSize","purchasedColor")::text);
UPDATE "BuyRequestItem" i SET "invitedAt"=r."completedAt" FROM "BuyRequest" r WHERE r.id=i."requestId" AND r.status='COMPLETED';
CREATE FUNCTION invite_product_reviews() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "BuyRequestItem" SET "invitedAt"=COALESCE("invitedAt",NEW."completedAt",now()) WHERE "requestId"=NEW.id;
  RETURN NEW;
END $$;
CREATE TRIGGER invite_reviews AFTER UPDATE OF status ON "BuyRequest" FOR EACH ROW WHEN (NEW.status='COMPLETED') EXECUTE FUNCTION invite_product_reviews();
UPDATE "Review" r SET "orderItemId"=i.id,"variantId"=i."variantId",size=i."purchasedSize",color=i."purchasedColor"
FROM "BuyRequestItem" i WHERE r."requestId"=i."requestId" AND r."listingId"=i."listingId";
ALTER TABLE "Review" ADD CHECK (rating BETWEEN 1 AND 5 AND cardinality(photos)<=5 AND "hasPhotos"=(cardinality(photos)>0));
ALTER TABLE "ReviewThread" ADD CHECK (kind IN ('discussion','dispute') AND status IN ('open','in_progress','closed')),
 ADD CHECK ((status='closed' AND kind='dispute' AND "resolutionType" IS NOT NULL AND "resolutionType" IN ('resolved_by_parties','resolved_by_admin','closed_no_response') AND "resolutionText" IS NOT NULL AND length(trim("resolutionText"))>0 AND "closedAt" IS NOT NULL AND "closedBy" IS NOT NULL)
 OR (status<>'closed' AND "resolutionType" IS NULL AND "resolutionText" IS NULL AND "closedAt" IS NULL AND "closedBy" IS NULL));
ALTER TABLE "ReviewThread" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ReviewMessage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ReviewDelivery" ENABLE ROW LEVEL SECURITY;
ALTER TABLE seller_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE review_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Review" ADD CONSTRAINT "Review_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "BuyRequestItem"(id) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ReviewThread" ADD CONSTRAINT "ReviewThread_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "Review"(id) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReviewMessage" ADD CONSTRAINT "ReviewMessage_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "ReviewThread"("reviewId") ON DELETE CASCADE ON UPDATE CASCADE;
COMMIT;
