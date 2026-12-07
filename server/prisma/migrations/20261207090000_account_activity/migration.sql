BEGIN;
CREATE OR REPLACE FUNCTION activity_capture() RETURNS trigger LANGUAGE plpgsql AS $$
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
   IF TG_OP='INSERT' THEN
     code := 'user_registered'; meta := meta || jsonb_build_object('operation','Регистрация пользователя');
   ELSIF a->>'brandVerifiedAt' IS NULL AND b->>'brandVerifiedAt' IS NOT NULL THEN
     code := 'brand_registered'; title := b->>'brandName'; meta := meta || jsonb_build_object('operation','Регистрация бренда');
   ELSIF coalesce(linked_before,false) IS DISTINCT FROM coalesce(linked_after,false) OR linked_after AND a->>'tgChatId' IS DISTINCT FROM b->>'tgChatId' THEN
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
 ELSIF TG_TABLE_NAME IN ('review_audit_log','ModerationAction') THEN
   seller := coalesce(rowdata->>'actorId',rowdata->>'moderatorId'); typ := coalesce(rowdata->>'targetType','review');
   eid := coalesce(rowdata->>'reviewId',rowdata->>'targetId'); code := 'seller_action';
   meta := meta || jsonb_build_object('operation',rowdata->>'action');
 ELSIF TG_TABLE_NAME='BuyRequest' THEN
   IF TG_OP='UPDATE' AND a->>'status'=b->>'status' THEN RETURN NULL; END IF;
   typ := 'order'; seller := b->>'sellerId'; code := 'deal_'||lower(b->>'status'); d := activity_diff(a,b,ARRAY['status']);
 ELSE
   -- Other explicit account actions. Store the model, operation and entity id only.
   -- Rows created by background housekeeping or for another person's notification are excluded.
   seller := coalesce(actor, CASE WHEN jsonb_array_length(coalesce(ctx->'accounts','[]'))=1 THEN ctx->'accounts'->>0 END);
   seller := coalesce(seller,rowdata->>'actorId',rowdata->>'moderatorId',rowdata->>'authorId',rowdata->>'userId');
   IF seller IS NULL THEN RETURN NULL; END IF;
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
CREATE TRIGGER activity_capture AFTER INSERT OR UPDATE OR DELETE ON "review_audit_log" FOR EACH ROW EXECUTE FUNCTION activity_capture();
CREATE TRIGGER activity_capture AFTER INSERT OR UPDATE OR DELETE ON "ModerationAction" FOR EACH ROW EXECUTE FUNCTION activity_capture();
CREATE TRIGGER activity_capture AFTER INSERT OR UPDATE OR DELETE ON "ReviewThread" FOR EACH ROW EXECUTE FUNCTION activity_capture();
CREATE TRIGGER activity_capture AFTER INSERT OR UPDATE OR DELETE ON "ReviewMessage" FOR EACH ROW EXECUTE FUNCTION activity_capture();
CREATE TRIGGER activity_capture AFTER INSERT OR UPDATE OR DELETE ON "Offer" FOR EACH ROW EXECUTE FUNCTION activity_capture();
CREATE TRIGGER activity_capture AFTER INSERT OR UPDATE OR DELETE ON "Suggestion" FOR EACH ROW EXECUTE FUNCTION activity_capture();
CREATE TRIGGER activity_capture AFTER INSERT OR UPDATE OR DELETE ON "ShopSource" FOR EACH ROW EXECUTE FUNCTION activity_capture();
CREATE TRIGGER activity_capture AFTER INSERT OR UPDATE OR DELETE ON "TgSource" FOR EACH ROW EXECUTE FUNCTION activity_capture();
CREATE TRIGGER activity_capture AFTER INSERT OR UPDATE OR DELETE ON "AssistantAction" FOR EACH ROW EXECUTE FUNCTION activity_capture();
CREATE TRIGGER activity_capture AFTER INSERT OR UPDATE OR DELETE ON "BuyRequestItem" FOR EACH ROW EXECUTE FUNCTION activity_capture();
CREATE TRIGGER activity_capture AFTER INSERT OR UPDATE OR DELETE ON "Auction" FOR EACH ROW EXECUTE FUNCTION activity_capture();
COMMIT;
