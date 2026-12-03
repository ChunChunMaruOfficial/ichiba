BEGIN;
CREATE TYPE "AuditSource" AS ENUM ('web','bot','api','system');
CREATE TYPE "AuditAction" AS ENUM ('PRODUCT_CREATED', 'PRODUCT_UPDATED', 'PRICE_CHANGED', 'PRODUCT_PUBLISHED', 'PRODUCT_SCHEDULED', 'PRODUCT_UNPUBLISHED', 'PRODUCT_BUMPED', 'PRODUCT_SOLD', 'PRODUCT_DELETED', 'STOCK_CHANGED', 'IMAGE_ADDED', 'IMAGE_REMOVED', 'PROFILE_UPDATED', 'LOGIN', 'LOGOUT', 'BOT_CONNECTED', 'BOT_DISCONNECTED', 'BOT_COMMAND', 'BOT_CALLBACK', 'BOT_MESSAGE_RECEIVED', 'BUYER_MESSAGE_REPLIED', 'ORDER_STATUS_CHANGED', 'OFFER_COUNTERED', 'OFFER_ACCEPTED', 'OFFER_DECLINED', 'LIKERS_OFFER', 'AUCTION_CANCELLED', 'BRAND_APPLIED', 'LOOK_CREATED', 'SELLER_ACTION');
CREATE FUNCTION audit_kind(code text) RETURNS "AuditAction" LANGUAGE sql IMMUTABLE AS $$
  SELECT (CASE split_part(code, 'deal_', 1) WHEN '' THEN 'ORDER_STATUS_CHANGED'
    WHEN 'listing_created' THEN 'PRODUCT_CREATED'
    WHEN 'listing_edited' THEN 'PRODUCT_UPDATED'
    WHEN 'price_changed' THEN 'PRICE_CHANGED'
    WHEN 'listing_published' THEN 'PRODUCT_PUBLISHED'
    WHEN 'listing_scheduled' THEN 'PRODUCT_SCHEDULED'
    WHEN 'listing_hidden' THEN 'PRODUCT_UNPUBLISHED'
    WHEN 'listing_bumped' THEN 'PRODUCT_BUMPED'
    WHEN 'listing_sold' THEN 'PRODUCT_SOLD'
    WHEN 'listing_deleted' THEN 'PRODUCT_DELETED'
    WHEN 'stock_changed' THEN 'STOCK_CHANGED'
    WHEN 'image_added' THEN 'IMAGE_ADDED'
    WHEN 'image_removed' THEN 'IMAGE_REMOVED'
    WHEN 'profile_edited' THEN 'PROFILE_UPDATED'
    WHEN 'login' THEN 'LOGIN'
    WHEN 'logout' THEN 'LOGOUT'
    WHEN 'bot_connected' THEN 'BOT_CONNECTED'
    WHEN 'bot_disconnected' THEN 'BOT_DISCONNECTED'
    WHEN 'bot_command' THEN 'BOT_COMMAND'
    WHEN 'bot_callback' THEN 'BOT_CALLBACK'
    WHEN 'bot_message_received' THEN 'BOT_MESSAGE_RECEIVED'
    WHEN 'buyer_message_replied' THEN 'BUYER_MESSAGE_REPLIED'
    WHEN 'deal' THEN 'ORDER_STATUS_CHANGED'
    WHEN 'offer_countered' THEN 'OFFER_COUNTERED'
    WHEN 'offer_accepted' THEN 'OFFER_ACCEPTED'
    WHEN 'offer_declined' THEN 'OFFER_DECLINED'
    WHEN 'likers_offer' THEN 'LIKERS_OFFER'
    WHEN 'auction_cancelled' THEN 'AUCTION_CANCELLED'
    WHEN 'brand_applied' THEN 'BRAND_APPLIED'
    WHEN 'look_created' THEN 'LOOK_CREATED'
    WHEN 'seller_action' THEN 'SELLER_ACTION'
    ELSE 'SELLER_ACTION' END)::"AuditAction"
$$;

ALTER TABLE "SellerActivity" RENAME TO seller_activity_log;
ALTER TABLE seller_activity_log RENAME "userId" TO seller_id;
ALTER TABLE seller_activity_log RENAME "listingId" TO listing_id;
ALTER TABLE seller_activity_log RENAME at TO created_at;
ALTER TABLE seller_activity_log RENAME action TO legacy_code;
ALTER TABLE seller_activity_log ALTER created_at TYPE timestamptz(3) USING created_at AT TIME ZONE 'UTC';
ALTER TABLE seller_activity_log ADD COLUMN action "AuditAction",
 ADD COLUMN seller_display_name text, ADD COLUMN entity_type text, ADD COLUMN entity_id text, ADD COLUMN entity_title text,
 ADD COLUMN source "AuditSource" NOT NULL DEFAULT 'system', ADD COLUMN changes jsonb NOT NULL DEFAULT '{}',
 ADD COLUMN metadata jsonb NOT NULL DEFAULT '{}', ADD COLUMN pending boolean NOT NULL DEFAULT false;
UPDATE seller_activity_log SET action=audit_kind(legacy_code), entity_type=CASE WHEN listing_id IS NOT NULL THEN 'product' END,
 entity_id=listing_id, metadata='{"legacy":true}', detail=CASE WHEN legacy_code LIKE 'deal_%' THEN NULL ELSE detail END;
ALTER TABLE seller_activity_log ALTER action SET NOT NULL;
CREATE INDEX seller_activity_log_seller_id_idx ON seller_activity_log(seller_id);
CREATE INDEX seller_activity_log_action_created_at_idx ON seller_activity_log(action,created_at);
CREATE INDEX activity_delivery_idx ON seller_activity_log(pending,created_at,id);
CREATE TABLE seller_activity_settings(id text PRIMARY KEY, digest boolean NOT NULL DEFAULT false,
 digest_day text, muted text[] NOT NULL DEFAULT '{}', filter "AuditAction"[] NOT NULL DEFAULT '{}');
-- Small transactional inbox. The worker promotes committed events in batches; rollback discards them.
CREATE TABLE activity_inbox (LIKE seller_activity_log INCLUDING DEFAULTS);
ALTER TABLE activity_inbox ADD PRIMARY KEY(id);
ALTER TABLE seller_activity_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE activity_inbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE seller_activity_settings ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION activity_diff(a jsonb,b jsonb,keys text[]) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
 SELECT coalesce(jsonb_object_agg(k,jsonb_build_object('old',a->k,'new',b->k)), '{}') FROM unnest(keys) k
 WHERE coalesce(a->k,'null'::jsonb) IS DISTINCT FROM coalesce(b->k,'null'::jsonb)
$$;
CREATE FUNCTION activity_capture() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
 a jsonb; b jsonb; rowdata jsonb; d jsonb := '{}'; actor text; seller text; label text; title text;
 item text; section "ListingMarket"; typ text; eid text; code text; src "AuditSource"; ctx jsonb := '{}';
 tag text; meta jsonb; fields text[]; hidden text; linked_before boolean; linked_after boolean;
BEGIN
 -- Prisma supplies only validated context, encoded as hex, in its SQL commenter tag.
 tag := substring(current_query() from 'ichiba_audit=''([a-f0-9]+)''');
 IF tag IS NOT NULL THEN ctx := convert_from(decode(tag,'hex'),'UTF8')::jsonb; END IF;
 src := coalesce((ctx->>'source')::"AuditSource",'system');
 actor := ctx->>'actor'; meta := coalesce(ctx->'metadata','{}');
 a := CASE WHEN TG_OP='INSERT' THEN '{}' ELSE to_jsonb(OLD) END;
 b := CASE WHEN TG_OP='DELETE' THEN '{}' ELSE to_jsonb(NEW) END;
 rowdata := CASE WHEN TG_OP='DELETE' THEN a ELSE b END;
 eid := rowdata->>'id';
 IF TG_TABLE_NAME='Listing' THEN
   typ := 'product'; item := eid; seller := rowdata->>'sellerId'; title := rowdata->>'title'; section := (rowdata->>'market')::"ListingMarket";
   d := activity_diff(a,b,string_to_array('title category subcategory sizeSystem sizeValue condition hasTags price previousPrice defectsPresent defectsDescription brand color material measurements description city deliveryOptions acceptsOffers priceNegotiable saleType market auctionStep auctionReserve auctionHours minOfferPrice gender styleTags publishedAt liftedAt lastBumpAt auctionBuyNow originalPrice labels madeToMeasure madeToMeasureDays autoAcceptPrice scheduledAt groupId extraSizes sizes soldAt status sellerId hiddenByAdmin hiddenByBlock marketByAdmin',' '));
   IF TG_OP='UPDATE' AND a->'moderation'->'status' IS DISTINCT FROM b->'moderation'->'status' THEN
     d := d || jsonb_build_object('moderationStatus',jsonb_build_object('old',a->'moderation'->'status','new',b->'moderation'->'status'));
   END IF;
   IF d='{}' THEN RETURN NULL; END IF;
   code := CASE WHEN TG_OP='INSERT' THEN 'listing_created' WHEN TG_OP='DELETE' OR b->>'status'='DELETED' AND d?'status' THEN 'listing_deleted'
     WHEN d?'status' AND b->>'status'='PUBLISHED' THEN 'listing_published' WHEN d?'status' AND b->>'status'='HIDDEN' THEN 'listing_hidden'
     WHEN d?'status' AND b->>'status'='SOLD' THEN 'listing_sold' WHEN d?'price' THEN 'price_changed'
     WHEN d ?| ARRAY['sizeValue','sizes','extraSizes'] THEN 'stock_changed' WHEN d?'scheduledAt' THEN 'listing_scheduled'
     WHEN d?'lastBumpAt' THEN 'listing_bumped' ELSE 'listing_edited' END;
 ELSIF TG_TABLE_NAME IN ('Photo','Video') THEN
   item := coalesce(b->>'listingId',a->>'listingId'); IF item IS NULL THEN RETURN NULL; END IF;
   d := activity_diff(a,b,ARRAY['listingId','order','isCover','isDefect']);
   IF d='{}' THEN RETURN NULL; END IF;
   SELECT l."sellerId",l.title,l.market INTO seller,title,section FROM "Listing" l WHERE l.id=item;
   typ := 'product'; meta := meta || jsonb_build_object('mediaId',eid); eid := item;
   code := CASE WHEN TG_TABLE_NAME='Video' THEN 'listing_edited' WHEN b->>'listingId' IS NULL THEN 'image_removed'
     WHEN a->>'listingId' IS NULL THEN 'image_added' ELSE 'listing_edited' END;
 ELSIF TG_TABLE_NAME='User' THEN
   seller := eid; typ := 'user';
   linked_before := a->>'tgChatId' IS NOT NULL AND a->>'tgSessionVersion'=a->>'sessionVersion';
   linked_after := b->>'tgChatId' IS NOT NULL AND b->>'tgSessionVersion'=b->>'sessionVersion';
   IF coalesce(linked_before,false) IS DISTINCT FROM coalesce(linked_after,false) OR linked_after AND a->>'tgChatId' IS DISTINCT FROM b->>'tgChatId' THEN
     code := CASE WHEN linked_after THEN 'bot_connected' ELSE 'bot_disconnected' END;
   ELSE
     fields := ARRAY['username','city','bio','brandName','avatarId','bundleDiscounts','uiPrefs','emailPrefs','tgPrefs'];
     d := activity_diff(a,b,fields);
     -- Record changes to private fields by name only.
     FOREACH hidden IN ARRAY ARRAY['phone','email','notifyEmail','bodyMeasurements','sizes','deletedAt'] LOOP
       IF a->hidden IS DISTINCT FROM b->hidden THEN meta := jsonb_set(meta,'{fields}',coalesce(meta->'fields','[]') || to_jsonb(hidden)); END IF;
     END LOOP;
     IF TG_OP='INSERT' OR (d='{}' AND NOT meta?'fields') THEN RETURN NULL; END IF;
     code := 'profile_edited';
   END IF;
   IF NOT EXISTS(SELECT FROM "Listing" WHERE "sellerId"=seller) AND rowdata->>'brandVerifiedAt' IS NULL AND rowdata->>'catalogApprovedAt' IS NULL THEN RETURN NULL; END IF;
 ELSIF TG_TABLE_NAME='BuyRequest' THEN
   IF TG_OP='UPDATE' AND a->>'status'=b->>'status' THEN RETURN NULL; END IF;
   typ := 'order'; seller := b->>'sellerId'; code := 'deal_'||lower(b->>'status'); d := activity_diff(a,b,ARRAY['status']);
 ELSE
   -- Other explicit account actions. Store the model, operation and entity id only.
   -- Rows created by background housekeeping or for another person's notification are excluded.
   IF src NOT IN ('web','api','bot') THEN RETURN NULL; END IF;
   seller := coalesce(actor, CASE WHEN jsonb_array_length(coalesce(ctx->'accounts','[]'))=1 THEN ctx->'accounts'->>0 END);
   IF seller IS NULL OR NOT EXISTS(SELECT FROM "User" u WHERE u.id=seller AND
     (u."brandVerifiedAt" IS NOT NULL OR u."catalogApprovedAt" IS NOT NULL OR EXISTS(SELECT FROM "Listing" l WHERE l."sellerId"=u.id))) THEN RETURN NULL; END IF;
   IF TG_OP='UPDATE' AND (a-'updatedAt')=(b-'updatedAt') THEN RETURN NULL; END IF;
   typ := lower(TG_TABLE_NAME); eid := coalesce(eid,rowdata->>'listingId',rowdata->>'messageId',rowdata->>'lookId',rowdata->>'collectionId');
   IF TG_TABLE_NAME='Notification' AND (TG_OP<>'UPDATE' OR rowdata->>'userId'<>seller OR a->'readAt'=b->'readAt') THEN RETURN NULL; END IF;
   IF TG_TABLE_NAME='Message' AND (TG_OP<>'UPDATE' OR (a->'body'=b->'body' AND a->'deletedAt'=b->'deletedAt')) THEN RETURN NULL; END IF;
   IF TG_TABLE_NAME='AssistantMessage' AND (TG_OP<>'INSERT' OR rowdata->>'fromBot'='true') THEN RETURN NULL; END IF;
   IF TG_TABLE_NAME='Look' AND TG_OP='INSERT' THEN RETURN NULL; END IF;
   code := 'seller_action'; meta := meta || jsonb_build_object('operation',coalesce(meta->>'operation',typ||'.'||lower(TG_OP)));
 END IF;
 IF seller IS NULL THEN RETURN NULL; END IF;
 SELECT coalesce(CASE WHEN "brandVerifiedAt" IS NOT NULL THEN nullif("brandName",'') END, username) INTO label FROM "User" WHERE id=seller;
 IF src IN ('web','api') AND actor IS DISTINCT FROM seller THEN src := 'system'; END IF;
 IF src='bot' AND (actor IS NOT NULL AND actor<>seller OR actor IS NULL AND NOT coalesce((ctx->'accounts') ? seller,false)) AND code <> 'bot_connected' THEN src := 'system'; END IF;
 INSERT INTO activity_inbox(id,seller_id,seller_display_name,legacy_code,action,source,entity_type,entity_id,entity_title,listing_id,market,changes,metadata,created_at,pending)
 VALUES(gen_random_uuid()::text,seller,coalesce(label,seller),code,audit_kind(code),src,typ,eid,title,item,section,d,meta,clock_timestamp(),true);
 RETURN NULL;
EXCEPTION WHEN OTHERS THEN
 RAISE WARNING 'ichiba activity capture failed on % (%): %',TG_TABLE_NAME,TG_OP,SQLSTATE;
 RETURN NULL;
END $$;
CREATE TRIGGER activity_capture AFTER INSERT OR UPDATE OF "title","category","subcategory","sizeSystem","sizeValue","condition","hasTags","price","previousPrice","defectsPresent","defectsDescription","brand","color","material","measurements","description","city","deliveryOptions","acceptsOffers","priceNegotiable","saleType","market","auctionStep","auctionReserve","auctionHours","minOfferPrice","gender","styleTags","publishedAt","liftedAt","lastBumpAt","auctionBuyNow","originalPrice","labels","madeToMeasure","madeToMeasureDays","autoAcceptPrice","scheduledAt","groupId","extraSizes","sizes","soldAt","status","sellerId","hiddenByAdmin","hiddenByBlock","marketByAdmin","moderation" OR DELETE ON "Listing" FOR EACH ROW EXECUTE FUNCTION activity_capture();
CREATE TRIGGER activity_capture AFTER INSERT OR UPDATE OR DELETE ON "Photo" FOR EACH ROW EXECUTE FUNCTION activity_capture();
CREATE TRIGGER activity_capture AFTER INSERT OR UPDATE OR DELETE ON "Video" FOR EACH ROW EXECUTE FUNCTION activity_capture();
CREATE TRIGGER activity_capture AFTER INSERT OR UPDATE ON "User" FOR EACH ROW EXECUTE FUNCTION activity_capture();
CREATE TRIGGER activity_capture AFTER INSERT OR UPDATE ON "BuyRequest" FOR EACH ROW EXECUTE FUNCTION activity_capture();
CREATE TRIGGER activity_capture AFTER INSERT OR UPDATE OR DELETE ON "CartItem" FOR EACH ROW EXECUTE FUNCTION activity_capture();
CREATE TRIGGER activity_capture AFTER INSERT OR UPDATE OR DELETE ON "Favorite" FOR EACH ROW EXECUTE FUNCTION activity_capture();
CREATE TRIGGER activity_capture AFTER INSERT OR UPDATE OR DELETE ON "Follow" FOR EACH ROW EXECUTE FUNCTION activity_capture();
CREATE TRIGGER activity_capture AFTER INSERT OR UPDATE OR DELETE ON "Collection" FOR EACH ROW EXECUTE FUNCTION activity_capture();
CREATE TRIGGER activity_capture AFTER INSERT OR UPDATE OR DELETE ON "CollectionItem" FOR EACH ROW EXECUTE FUNCTION activity_capture();
CREATE TRIGGER activity_capture AFTER UPDATE ON "Message" FOR EACH ROW EXECUTE FUNCTION activity_capture();
CREATE TRIGGER activity_capture AFTER INSERT OR UPDATE OR DELETE ON "MessageReaction" FOR EACH ROW EXECUTE FUNCTION activity_capture();
CREATE TRIGGER activity_capture AFTER INSERT OR UPDATE OR DELETE ON "MessagePin" FOR EACH ROW EXECUTE FUNCTION activity_capture();
CREATE TRIGGER activity_capture AFTER INSERT OR UPDATE OR DELETE ON "Review" FOR EACH ROW EXECUTE FUNCTION activity_capture();
CREATE TRIGGER activity_capture AFTER INSERT OR UPDATE OR DELETE ON "Look" FOR EACH ROW EXECUTE FUNCTION activity_capture();
CREATE TRIGGER activity_capture AFTER INSERT OR UPDATE OR DELETE ON "LookItem" FOR EACH ROW EXECUTE FUNCTION activity_capture();
CREATE TRIGGER activity_capture AFTER INSERT OR UPDATE OR DELETE ON "Report" FOR EACH ROW EXECUTE FUNCTION activity_capture();
CREATE TRIGGER activity_capture AFTER INSERT OR UPDATE OR DELETE ON "Complaint" FOR EACH ROW EXECUTE FUNCTION activity_capture();
CREATE TRIGGER activity_capture AFTER INSERT OR UPDATE OR DELETE ON "Bid" FOR EACH ROW EXECUTE FUNCTION activity_capture();
CREATE TRIGGER activity_capture AFTER INSERT OR UPDATE OR DELETE ON "AutoBid" FOR EACH ROW EXECUTE FUNCTION activity_capture();
CREATE TRIGGER activity_capture AFTER INSERT OR UPDATE OR DELETE ON "JournalArticle" FOR EACH ROW EXECUTE FUNCTION activity_capture();
CREATE TRIGGER activity_capture AFTER INSERT OR UPDATE OR DELETE ON "AssistantMessage" FOR EACH ROW EXECUTE FUNCTION activity_capture();
CREATE TRIGGER activity_capture AFTER UPDATE ON "Notification" FOR EACH ROW EXECUTE FUNCTION activity_capture();
COMMIT;
