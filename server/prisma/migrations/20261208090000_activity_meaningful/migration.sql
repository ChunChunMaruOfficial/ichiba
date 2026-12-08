-- Журнал активности: каждое событие получает внятное имя действия вместо безликого
-- «выполнил действие <operation>». Ветка seller_action (прошлая «на всё остальное»)
-- удалена: что нельзя описать словами — не логируется вовсе.
-- Новые значения enum используются только в теле PL/pgSQL (компилируется лениво),
-- поэтому их можно добавлять и применять в одной транзакции.
ALTER TYPE "AuditAction" ADD VALUE 'PRODUCT_RESERVED';
ALTER TYPE "AuditAction" ADD VALUE 'BID_PLACED';
ALTER TYPE "AuditAction" ADD VALUE 'AUTOBID_SET';
ALTER TYPE "AuditAction" ADD VALUE 'AUTOBID_REMOVED';
ALTER TYPE "AuditAction" ADD VALUE 'FAVORITED';
ALTER TYPE "AuditAction" ADD VALUE 'UNFAVORITED';
ALTER TYPE "AuditAction" ADD VALUE 'CART_ADDED';
ALTER TYPE "AuditAction" ADD VALUE 'CART_REMOVED';
ALTER TYPE "AuditAction" ADD VALUE 'FOLLOWED';
ALTER TYPE "AuditAction" ADD VALUE 'UNFOLLOWED';
ALTER TYPE "AuditAction" ADD VALUE 'COLLECTION_CHANGED';
ALTER TYPE "AuditAction" ADD VALUE 'REVIEW_CREATED';
ALTER TYPE "AuditAction" ADD VALUE 'REVIEW_UPDATED';
ALTER TYPE "AuditAction" ADD VALUE 'REVIEW_REPLIED';
ALTER TYPE "AuditAction" ADD VALUE 'MESSAGE_EDITED';
ALTER TYPE "AuditAction" ADD VALUE 'MESSAGE_DELETED';
ALTER TYPE "AuditAction" ADD VALUE 'MESSAGE_PINNED';
ALTER TYPE "AuditAction" ADD VALUE 'REACTION_ADDED';
ALTER TYPE "AuditAction" ADD VALUE 'REPORT_FILED';
ALTER TYPE "AuditAction" ADD VALUE 'COMPLAINT_CREATED';
ALTER TYPE "AuditAction" ADD VALUE 'JOURNAL_SUBMITTED';
ALTER TYPE "AuditAction" ADD VALUE 'JOURNAL_ARTICLE_EDITED';
ALTER TYPE "AuditAction" ADD VALUE 'ASSISTANT_ASKED';
ALTER TYPE "AuditAction" ADD VALUE 'LOOK_UPDATED';
ALTER TYPE "AuditAction" ADD VALUE 'LOOK_DELETED';
ALTER TYPE "AuditAction" ADD VALUE 'IMPORT_TOGGLED';
ALTER TYPE "AuditAction" ADD VALUE 'USER_REGISTERED';
ALTER TYPE "AuditAction" ADD VALUE 'BRAND_REGISTERED';
ALTER TYPE "AuditAction" ADD VALUE 'OFFER_MADE';
ALTER TYPE "AuditAction" ADD VALUE 'SUGGESTION_SENT';

CREATE OR REPLACE FUNCTION activity_capture() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
 a jsonb; b jsonb; rowdata jsonb; d jsonb := '{}'; actor text; seller text; label text; title text;
 item text; section "ListingMarket"; typ text; eid text; code text; knd "AuditAction"; src "AuditSource"; ctx jsonb := '{}';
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
     WHEN d?'status' AND b->>'status'='SOLD' THEN 'listing_sold' WHEN d?'status' AND b->>'status'='RESERVED' THEN 'listing_reserved'
     WHEN d?'price' THEN 'price_changed'
     WHEN d ?| ARRAY['sizeValue','sizes','extraSizes'] THEN 'stock_changed' WHEN d?'scheduledAt' THEN 'listing_scheduled'
     WHEN d?'lastBumpAt' THEN 'listing_bumped' ELSE 'listing_edited' END;
   knd := (CASE code WHEN 'listing_created' THEN 'PRODUCT_CREATED' WHEN 'listing_deleted' THEN 'PRODUCT_DELETED'
     WHEN 'listing_published' THEN 'PRODUCT_PUBLISHED' WHEN 'listing_hidden' THEN 'PRODUCT_UNPUBLISHED'
     WHEN 'listing_sold' THEN 'PRODUCT_SOLD' WHEN 'listing_reserved' THEN 'PRODUCT_RESERVED' WHEN 'price_changed' THEN 'PRICE_CHANGED'
     WHEN 'stock_changed' THEN 'STOCK_CHANGED' WHEN 'listing_scheduled' THEN 'PRODUCT_SCHEDULED' WHEN 'listing_bumped' THEN 'PRODUCT_BUMPED'
     ELSE 'PRODUCT_UPDATED' END)::"AuditAction";
 ELSIF TG_TABLE_NAME IN ('Photo','Video') THEN
   item := coalesce(b->>'listingId',a->>'listingId'); IF item IS NULL THEN RETURN NULL; END IF;
   d := activity_diff(a,b,ARRAY['listingId','order','isCover','isDefect']);
   IF d='{}' THEN RETURN NULL; END IF;
   SELECT l."sellerId",l.title,l.market INTO seller,title,section FROM "Listing" l WHERE l.id=item;
   typ := 'product'; meta := meta || jsonb_build_object('mediaId',eid); eid := item;
   code := CASE WHEN TG_TABLE_NAME='Video' THEN 'listing_edited' WHEN b->>'listingId' IS NULL THEN 'image_removed'
     WHEN a->>'listingId' IS NULL THEN 'image_added' ELSE 'listing_edited' END;
   knd := (CASE code WHEN 'image_added' THEN 'IMAGE_ADDED' WHEN 'image_removed' THEN 'IMAGE_REMOVED' ELSE 'PRODUCT_UPDATED' END)::"AuditAction";
 ELSIF TG_TABLE_NAME='User' THEN
   seller := eid; typ := 'user';
   linked_before := a->>'tgChatId' IS NOT NULL AND a->>'tgSessionVersion'=a->>'sessionVersion';
   linked_after := b->>'tgChatId' IS NOT NULL AND b->>'tgSessionVersion'=b->>'sessionVersion';
   IF TG_OP='INSERT' THEN
     -- Регистрация: каждое создание аккаунта, не только будущих продавцов.
     code := 'user_registered'; knd := 'USER_REGISTERED'::"AuditAction"; d := '{}';
   ELSIF a->>'brandVerifiedAt' IS NULL AND b->>'brandVerifiedAt' IS NOT NULL THEN
     code := 'brand_registered'; knd := 'BRAND_REGISTERED'::"AuditAction"; title := b->>'brandName'; d := '{}';
   ELSIF coalesce(linked_before,false) IS DISTINCT FROM coalesce(linked_after,false) OR linked_after AND a->>'tgChatId' IS DISTINCT FROM b->>'tgChatId' THEN
     code := CASE WHEN linked_after THEN 'bot_connected' ELSE 'bot_disconnected' END;
     knd := (CASE code WHEN 'bot_connected' THEN 'BOT_CONNECTED' ELSE 'BOT_DISCONNECTED' END)::"AuditAction";
   ELSE
     fields := ARRAY['username','city','bio','brandName','avatarId','bundleDiscounts','uiPrefs','emailPrefs','tgPrefs'];
     d := activity_diff(a,b,fields);
     -- Record changes to private fields by name only.
     FOREACH hidden IN ARRAY ARRAY['phone','email','notifyEmail','bodyMeasurements','sizes','deletedAt'] LOOP
       IF a->hidden IS DISTINCT FROM b->hidden THEN meta := jsonb_set(meta,'{fields}',coalesce(meta->'fields','[]') || to_jsonb(hidden)); END IF;
     END LOOP;
     IF d='{}' AND NOT meta?'fields' THEN RETURN NULL; END IF;
     code := 'profile_edited'; knd := 'PROFILE_UPDATED'::"AuditAction";
     -- Профиль правит только заметный участник: продажи, бренд или ручной допуск в каталог.
     IF NOT EXISTS(SELECT FROM "Listing" WHERE "sellerId"=seller) AND rowdata->>'brandVerifiedAt' IS NULL AND rowdata->>'catalogApprovedAt' IS NULL THEN RETURN NULL; END IF;
   END IF;
 ELSIF TG_TABLE_NAME='Offer' THEN
   -- Первое предложение покупателя (ответы продавца пишет recordActivity при событии).
   IF TG_OP<>'INSERT' OR rowdata->>'from'<>'BUYER' THEN RETURN NULL; END IF;
   item := rowdata->>'listingId'; IF item IS NULL THEN RETURN NULL; END IF;
   SELECT l.title,l.market INTO title,section FROM "Listing" l WHERE l.id=item;
   typ := 'product'; eid := item; seller := rowdata->>'buyerId';
   d := activity_diff('{}',b,ARRAY['amount','round']);
   code := 'offer_made'; knd := 'OFFER_MADE'::"AuditAction";
 ELSIF TG_TABLE_NAME='Suggestion' THEN
   IF TG_OP<>'INSERT' THEN RETURN NULL; END IF;
   seller := rowdata->>'userId'; typ := 'suggestion'; eid := rowdata->>'id'; d := '{}';
   meta := meta || jsonb_build_object('text',substring(rowdata->>'text' FROM 1 FOR 80));
   code := 'suggestion_sent'; knd := 'SUGGESTION_SENT'::"AuditAction";
 ELSIF TG_TABLE_NAME IN ('review_audit_log','ModerationAction') THEN
   -- Действия модераторов по отзывам и жалобам: кто и какое действие (operation несёт код).
   seller := coalesce(rowdata->>'actorId',rowdata->>'moderatorId'); typ := coalesce(rowdata->>'targetType','review');
   eid := coalesce(rowdata->>'reviewId',rowdata->>'targetId'); d := '{}';
   meta := meta || jsonb_build_object('operation',rowdata->>'action');
   code := 'seller_action'; knd := 'SELLER_ACTION'::"AuditAction";
 ELSIF TG_TABLE_NAME='BuyRequest' THEN
   IF TG_OP='UPDATE' AND a->>'status'=b->>'status' THEN RETURN NULL; END IF;
   typ := 'order'; seller := b->>'sellerId'; code := 'deal_'||lower(b->>'status'); knd := 'ORDER_STATUS_CHANGED'::"AuditAction"; d := activity_diff(a,b,ARRAY['status']);
   -- Кто двигал сделку: у событий обеих сторон продавец в журнале свой, покупателю ставится detail.
   meta := meta || jsonb_build_object('buyer',b->>'buyerId');
 ELSIF TG_TABLE_NAME='Bid' THEN
   -- Ставка: только новая (автоставка системы пишет Bid со своим bidder'ом-владельцем лимита).
   IF TG_OP<>'INSERT' THEN RETURN NULL; END IF;
   item := (SELECT "listingId" FROM "Auction" WHERE id=rowdata->>'auctionId');
   IF item IS NULL THEN RETURN NULL; END IF;
   SELECT l.title,l.market INTO title,section FROM "Listing" l WHERE l.id=item;
   typ := 'product'; eid := item; seller := rowdata->>'bidderId';
   d := jsonb_build_object('amount',jsonb_build_object('old',NULL::jsonb,'new',(rowdata->>'amount')::int));
   code := 'bid_placed'; knd := 'BID_PLACED'::"AuditAction";
 ELSIF TG_TABLE_NAME='AutoBid' THEN
   item := (SELECT "listingId" FROM "Auction" WHERE id=rowdata->>'auctionId');
   IF item IS NULL THEN RETURN NULL; END IF;
   SELECT l.title,l.market INTO title,section FROM "Listing" l WHERE l.id=item;
   typ := 'product'; eid := item; seller := coalesce(b->>'bidderId',a->>'bidderId');
   IF TG_OP='DELETE' OR (TG_OP='UPDATE' AND b->>'active'='false') THEN
     code := 'autobid_removed'; knd := 'AUTOBID_REMOVED'::"AuditAction";
   ELSE
     IF TG_OP='UPDATE' AND a->>'maxAmount'=b->>'maxAmount' AND b->>'active'='true' THEN RETURN NULL; END IF;
     code := 'autobid_set'; knd := 'AUTOBID_SET'::"AuditAction";
     d := '{}'; -- предел в detail, он не для сравнения «старое → новое»
   END IF;
   meta := meta || jsonb_build_object('limit',coalesce(b->>'maxAmount',a->>'maxAmount'));
 ELSIF TG_TABLE_NAME='Favorite' THEN
   -- Удалённая вместе с вещью связь — каскад БД, а не действие человека: глубина триггера > 1.
   IF TG_OP='DELETE' AND pg_trigger_depth()>1 THEN RETURN NULL; END IF;
   item := coalesce(b->>'listingId',a->>'listingId'); IF item IS NULL THEN RETURN NULL; END IF;
   SELECT l.title,l.market INTO title,section FROM "Listing" l WHERE l.id=item;
   typ := 'product'; eid := item; seller := coalesce(b->>'userId',a->>'userId');
   code := CASE WHEN TG_OP='DELETE' THEN 'unfavorited' ELSE 'favorited' END;
   knd := (CASE code WHEN 'favorited' THEN 'FAVORITED' ELSE 'UNFAVORITED' END)::"AuditAction";
 ELSIF TG_TABLE_NAME='CartItem' THEN
   IF TG_OP='DELETE' AND pg_trigger_depth()>1 THEN RETURN NULL; END IF;
   item := coalesce(b->>'listingId',a->>'listingId'); IF item IS NULL THEN RETURN NULL; END IF;
   SELECT l.title,l.market INTO title,section FROM "Listing" l WHERE l.id=item;
   typ := 'product'; eid := item; seller := coalesce(b->>'userId',a->>'userId');
   -- Смена размера — то же «в корзине»: пишем только правку размера в detail.
   IF TG_OP='UPDATE' THEN
     IF a->>'size' IS NOT DISTINCT FROM b->>'size' THEN RETURN NULL; END IF;
     code := 'cart_changed_size'; knd := 'CART_ADDED'::"AuditAction";
     meta := meta || jsonb_build_object('size',b->>'size');
   ELSE
     code := CASE WHEN TG_OP='DELETE' THEN 'cart_removed' ELSE 'cart_added' END;
     knd := (CASE code WHEN 'cart_added' THEN 'CART_ADDED' ELSE 'CART_REMOVED' END)::"AuditAction";
   END IF;
 ELSIF TG_TABLE_NAME='Follow' THEN
   item := coalesce(b->>'sellerId',a->>'sellerId'); IF item IS NULL THEN RETURN NULL; END IF;
   SELECT u.username INTO title FROM "User" u WHERE u.id=item;
   typ := 'user'; eid := item; seller := coalesce(b->>'followerId',a->>'followerId');
   code := CASE WHEN TG_OP='DELETE' THEN 'unfollowed' ELSE 'followed' END;
   knd := (CASE code WHEN 'followed' THEN 'FOLLOWED' ELSE 'UNFOLLOWED' END)::"AuditAction";
 ELSIF TG_TABLE_NAME='Collection' THEN
   IF TG_OP='DELETE' AND pg_trigger_depth()>1 THEN RETURN NULL; END IF;
   seller := coalesce(b->>'userId',a->>'userId');
   title := coalesce(b->>'name',a->>'name'); typ := 'collection'; eid := coalesce(b->>'id',a->>'id');
   IF TG_OP='UPDATE' THEN d := activity_diff(a,b,ARRAY['name']); IF d='{}' THEN RETURN NULL; END IF; END IF;
   code := 'collection_changed'; knd := 'COLLECTION_CHANGED'::"AuditAction";
 ELSIF TG_TABLE_NAME='CollectionItem' THEN
   IF TG_OP='UPDATE' THEN RETURN NULL; END IF; -- положение вещи в подборке не событие
   IF TG_OP='DELETE' AND pg_trigger_depth()>1 THEN RETURN NULL; END IF;
   item := coalesce(b->>'listingId',a->>'listingId'); IF item IS NULL THEN RETURN NULL; END IF;
   SELECT l.title,l.market INTO title,section FROM "Listing" l WHERE l.id=item;
   seller := coalesce(b->>'userId',a->>'userId');
   eid := coalesce(b->>'collectionId',a->>'collectionId'); typ := 'collection'; d := '{}';
   meta := meta || jsonb_build_object('collection',COALESCE((SELECT c.name FROM "Collection" c WHERE c.id=eid),''));
   code := 'collection_item'; knd := 'COLLECTION_CHANGED'::"AuditAction";
 ELSIF TG_TABLE_NAME='Message' THEN
   -- Триггер здесь только на UPDATE: новое сообщение в чате — тема другого журнала.
   IF a->>'deletedAt' IS DISTINCT FROM b->>'deletedAt' AND b->>'deletedAt' IS NOT NULL THEN
     code := 'message_deleted'; knd := 'MESSAGE_DELETED'::"AuditAction";
   ELSIF a->>'editedAt' IS DISTINCT FROM b->>'editedAt' AND b->>'editedAt' IS NOT NULL THEN
     code := 'message_edited'; knd := 'MESSAGE_EDITED'::"AuditAction";
   ELSE RETURN NULL; END IF;
   seller := b->>'senderId'; typ := 'message'; eid := b->>'id'; d := '{}';
   item := (SELECT t."listingId" FROM "Thread" t WHERE t.id=b->>'threadId');
   IF item IS NOT NULL THEN SELECT l.title,l.market INTO title,section FROM "Listing" l WHERE l.id=item; END IF;
 ELSIF TG_TABLE_NAME='MessagePin' THEN
   IF TG_OP<>'INSERT' THEN RETURN NULL; END IF; -- открепление самим собой не событие
   seller := rowdata->>'userId'; typ := 'message'; eid := rowdata->>'messageId';
   item := (SELECT t."listingId" FROM "Thread" t WHERE t.id=rowdata->>'threadId');
   IF item IS NOT NULL THEN SELECT l.title,l.market INTO title,section FROM "Listing" l WHERE l.id=item; END IF;
   code := 'message_pinned'; knd := 'MESSAGE_PINNED'::"AuditAction"; d := '{}';
 ELSIF TG_TABLE_NAME='MessageReaction' THEN
   IF TG_OP='DELETE' THEN RETURN NULL; END IF; -- снял реакцию — не событие
   IF TG_OP='UPDATE' AND a->>'emoji'=b->>'emoji' THEN RETURN NULL; END IF;
   -- UPDATE с другим эмодзи = сменил реакцию; текст эмодзи кладём в metadata.
   seller := coalesce(b->>'userId',a->>'userId'); typ := 'message'; eid := coalesce(b->>'messageId',a->>'messageId');
   meta := meta || jsonb_build_object('emoji',coalesce(b->>'emoji',a->>'emoji'));
   item := (SELECT t."listingId" FROM "Thread" t JOIN "Message" m ON m."threadId"=t.id WHERE m.id=eid LIMIT 1);
   IF item IS NOT NULL THEN SELECT l.title,l.market INTO title,section FROM "Listing" l WHERE l.id=item; END IF;
   code := 'reaction_added'; knd := 'REACTION_ADDED'::"AuditAction"; d := '{}';
 ELSIF TG_TABLE_NAME='Review' THEN
   IF TG_OP='DELETE' THEN RETURN NULL; END IF;
   seller := rowdata->>'authorId'; typ := 'review'; eid := rowdata->>'id';
   item := coalesce(b->>'listingId',a->>'listingId');
   IF item IS NOT NULL THEN SELECT l.title,l.market INTO title,section FROM "Listing" l WHERE l.id=item; END IF;
   IF TG_OP='INSERT' THEN
     code := 'review_created'; knd := 'REVIEW_CREATED'::"AuditAction";
     meta := meta || jsonb_build_object('stars',rowdata->>'rating');
     d := '{}';
   ELSE
     IF a->>'reply' IS DISTINCT FROM b->>'reply' AND b->>'reply' IS NOT NULL THEN
       code := 'review_reply'; knd := 'REVIEW_REPLIED'::"AuditAction";
     ELSE
       d := activity_diff(a,b,ARRAY['rating','tags']);
       IF d='{}' THEN RETURN NULL; END IF;
       code := 'review_updated'; knd := 'REVIEW_UPDATED'::"AuditAction";
     END IF;
   END IF;
 ELSIF TG_TABLE_NAME='Report' THEN
   -- Только жалобы живых пользователей: автоматические (reporter null) и решения модераторов не логируются.
   IF TG_OP<>'INSERT' OR rowdata->>'reporterId' IS NULL THEN RETURN NULL; END IF;
   seller := rowdata->>'reporterId'; typ := 'report'; eid := rowdata->>'id'; d := '{}';
   code := 'report_filed'; knd := 'REPORT_FILED'::"AuditAction";
   meta := meta || jsonb_build_object('target',rowdata->>'targetType');
   IF rowdata->>'targetType'='LISTING' THEN
     item := rowdata->>'targetId'; SELECT l.title,l.market INTO title,section FROM "Listing" l WHERE l.id=item;
   END IF;
 ELSIF TG_TABLE_NAME='Complaint' THEN
   IF TG_OP<>'INSERT' OR rowdata->>'userId' IS NULL THEN RETURN NULL; END IF; -- ответы поддержки — работа самой поддержки
   seller := rowdata->>'userId'; typ := 'complaint'; eid := rowdata->>'id'; d := '{}';
   title := 'Обращение № '||COALESCE(rowdata->>'number','—');
   meta := meta || jsonb_build_object('topic',rowdata->>'topic');
   code := 'complaint_created'; knd := 'COMPLAINT_CREATED'::"AuditAction";
 ELSIF TG_TABLE_NAME='JournalArticle' THEN
   IF TG_OP<>'UPDATE' THEN RETURN NULL; END IF;
   seller := coalesce(b->>'authorId',a->>'authorId'); typ := 'article'; eid := coalesce(b->>'id',a->>'id');
   title := coalesce(b->>'title',a->>'title');
   d := activity_diff(a,b,ARRAY['title','body','rubric','submittedAt']);
   IF d='{}' THEN RETURN NULL; END IF;
   IF a->>'submittedAt' IS NULL AND b->>'submittedAt' IS NOT NULL THEN
     code := 'journal_submitted'; knd := 'JOURNAL_SUBMITTED'::"AuditAction";
   ELSE
     code := 'journal_article_edited'; knd := 'JOURNAL_ARTICLE_EDITED'::"AuditAction";
   END IF;
 ELSIF TG_TABLE_NAME='AssistantMessage' THEN
   -- Вопросы ассистенту (от человека боту ответы не события).
   IF TG_OP<>'INSERT' OR rowdata->>'fromBot'='true' THEN RETURN NULL; END IF;
   seller := rowdata->>'userId'; typ := 'assistant'; eid := rowdata->>'id'; d := '{}';
   meta := meta || jsonb_build_object('question',substring(rowdata->>'body' FROM 1 FOR 80));
   code := 'assistant_asked'; knd := 'ASSISTANT_ASKED'::"AuditAction";
 ELSIF TG_TABLE_NAME='Look' THEN
   seller := coalesce(b->>'userId',a->>'userId'); typ := 'look'; eid := coalesce(b->>'id',a->>'id');
   title := coalesce(b->>'title',a->>'title');
   IF TG_OP='DELETE' THEN
     code := 'look_deleted'; knd := 'LOOK_DELETED'::"AuditAction"; d := '{}';
   ELSE
     d := activity_diff(a,b,ARRAY['title']);
     IF d='{}' THEN RETURN NULL; END IF; -- создание образа пишет self-service recordActivity, чтобы связать вещи
     code := 'look_updated'; knd := 'LOOK_UPDATED'::"AuditAction";
   END IF;
 ELSIF TG_TABLE_NAME='LookItem' THEN
   -- Состав образа перезаписывается целиком при каждом сохранении: событием является сам образ (ветка Look).
   RETURN NULL;
 ELSIF TG_TABLE_NAME='TgSource' OR TG_TABLE_NAME='ShopSource' THEN
   -- Пауза/возобновление импорта канала или магазина (кнопка в «Импортах» или настройка источника).
   IF TG_OP<>'UPDATE' OR a->>'enabled' IS NOT DISTINCT FROM b->>'enabled' THEN RETURN NULL; END IF;
   seller := coalesce(b->>'userId',a->>'userId');
   typ := CASE WHEN TG_TABLE_NAME='TgSource' THEN 'channel' ELSE 'shop' END;
   eid := coalesce(b->>'id',a->>'id');
   title := CASE WHEN TG_TABLE_NAME='TgSource' THEN '@'||coalesce(b->>'channel',a->>'channel') ELSE coalesce(b->>'key',a->>'key') END;
   d := activity_diff(a,b,ARRAY['enabled']);
   code := 'import_toggled'; knd := 'IMPORT_TOGGLED'::"AuditAction";
 ELSE
   -- Нет осмысленного описания — нет записи: журнал не содержит безликих «выполнил действие».
   RETURN NULL;
 END IF;
 IF seller IS NULL THEN RETURN NULL; END IF;
 SELECT coalesce(CASE WHEN "brandVerifiedAt" IS NOT NULL THEN nullif("brandName",'') END, username) INTO label FROM "User" WHERE id=seller;
 IF src IN ('web','api') AND actor IS DISTINCT FROM seller THEN src := 'system'; END IF;
 IF src='bot' AND (actor IS NOT NULL AND actor<>seller OR actor IS NULL AND NOT coalesce((ctx->'accounts') ? seller,false)) AND code <> 'bot_connected' THEN src := 'system'; END IF;
 INSERT INTO activity_inbox(id,seller_id,seller_display_name,legacy_code,action,source,entity_type,entity_id,entity_title,listing_id,market,changes,metadata,created_at,pending)
 VALUES(gen_random_uuid()::text,seller,coalesce(label,seller),code,knd,src,typ,eid,title,item,section,d,meta,clock_timestamp(),true);
 RETURN NULL;
EXCEPTION WHEN OTHERS THEN
 RAISE WARNING 'ichiba activity capture failed on % (%): %',TG_TABLE_NAME,TG_OP,SQLSTATE;
 RETURN NULL;
END $$;

-- Импорты каналов и магазинов теперь тоже под триггером (переключение паузы должно попадать в журнал).
DROP TRIGGER IF EXISTS activity_capture ON "TgSource";
CREATE TRIGGER activity_capture AFTER INSERT OR UPDATE OR DELETE ON "TgSource" FOR EACH ROW EXECUTE FUNCTION activity_capture();
DROP TRIGGER IF EXISTS activity_capture ON "ShopSource";
CREATE TRIGGER activity_capture AFTER INSERT OR UPDATE OR DELETE ON "ShopSource" FOR EACH ROW EXECUTE FUNCTION activity_capture();
