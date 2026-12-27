ALTER TABLE "Message" ADD COLUMN "orderEvent" BOOLEAN NOT NULL DEFAULT false;

-- A single event per committed transition, even if a purchase contains multiple items
-- or an acceptance writes both ACCEPTED and WAITING_HANDOVER.
CREATE FUNCTION ichiba_order_note(r "BuyRequest", actor text, stamp timestamp, historic boolean)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  item text;
  tid text;
  note text;
BEGIN
  SELECT i."listingId" INTO item FROM "BuyRequestItem" i
    LEFT JOIN "Thread" t ON t."listingId" = i."listingId" AND t."buyerId" = r."buyerId"
    WHERE i."requestId" = r.id
    ORDER BY (t."requestId" = r.id) DESC NULLS LAST, t."lastMessageAt" DESC NULLS LAST, i.id LIMIT 1;
  IF item IS NULL THEN RETURN; END IF;

  IF historic AND EXISTS (SELECT 1 FROM "Thread" t JOIN "Message" m ON m."threadId" = t.id
    WHERE t."buyerId" = r."buyerId" AND t."listingId" = item) THEN RETURN; END IF;
  INSERT INTO "Thread" (id,"listingId","buyerId","sellerId","requestId","lastMessageAt","createdAt")
    VALUES (gen_random_uuid()::text,item,r."buyerId",r."sellerId",r.id,stamp,r."createdAt")
    ON CONFLICT ("listingId","buyerId") DO UPDATE
      SET "requestId" = excluded."requestId", "lastMessageAt" = greatest("Thread"."lastMessageAt",stamp)
      WHERE "Thread"."sellerId" = r."sellerId" AND
        ("Thread"."requestId" IS NULL OR "Thread"."requestId" = r.id OR
          EXISTS (SELECT 1 FROM "BuyRequest" prev WHERE prev.id = "Thread"."requestId" AND prev."createdAt" < r."createdAt"))
    RETURNING id INTO tid;
  IF tid IS NULL THEN RETURN; END IF;

  note := CASE r.status::text
    WHEN 'PENDING_SELLER' THEN 'Покупатель отправил запрос'
    WHEN 'ACCEPTED' THEN CASE WHEN r.source::text = 'AUCTION' THEN 'Аукцион выигран' ELSE 'Цена согласована' END
    WHEN 'WAITING_HANDOVER' THEN CASE WHEN actor = r."buyerId" THEN 'Покупатель выбрал способ получения' ELSE 'Заказ принят' END
    WHEN 'IN_TRANSIT' THEN 'Заказ отправлен' || CASE WHEN r."trackingNumber" ~ '^[A-Za-z0-9 -]{4,40}$' THEN ' · Трек ' || r."trackingNumber" ELSE '' END
    WHEN 'HANDED_OVER' THEN 'Продавец передал заказ'
    WHEN 'RECEIVED' THEN 'Заказ получен'
    WHEN 'COMPLETED' THEN CASE WHEN actor = r."buyerId" THEN 'Покупатель подтвердил получение' ELSE 'Сделка завершена' END
    WHEN 'CANCELLED' THEN 'Заказ отменён'
    WHEN 'DECLINED' THEN 'Запрос отклонён'
    WHEN 'DISPUTED' THEN 'Открыт спор'
    WHEN 'WAITING_PAYMENT' THEN 'Ожидается оплата'
    WHEN 'COUNTER_OFFERED' THEN 'Предложена другая цена'
    ELSE 'Заказ создан' END;

  INSERT INTO "Message" (id,"threadId","senderId",body,"createdAt","orderEvent")
    VALUES (gen_random_uuid()::text,tid,
      CASE WHEN actor IN (r."buyerId",r."sellerId") THEN actor ELSE r."sellerId" END,
      '№' || r.number || ' · ' || note, stamp, true);
  IF historic THEN
    UPDATE "Thread" SET "sellerReadAt" = stamp, "buyerReadAt" = stamp WHERE id = tid;
  END IF;
END $$;

-- No new unread badges or resurfacing of hidden correspondence during migration.
DO $$
DECLARE r "BuyRequest";
BEGIN
  FOR r IN SELECT b.* FROM "BuyRequest" b
    WHERE NOT EXISTS (SELECT 1 FROM "Thread" t WHERE t."requestId" = b.id AND EXISTS
      (SELECT 1 FROM "Message" m WHERE m."threadId" = t.id))
    ORDER BY b."createdAt" DESC
  LOOP
    PERFORM ichiba_order_note(r, NULL, r."updatedAt", true);
  END LOOP;
END $$;

CREATE FUNCTION ichiba_chat_event() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r "BuyRequest";
BEGIN
  IF NEW.status::text = 'CREATED' THEN RETURN NULL; END IF;
  SELECT * INTO r FROM "BuyRequest" WHERE id = NEW."requestId";
  IF FOUND AND r.status = NEW.status THEN
    PERFORM ichiba_order_note(r, NEW."byUserId", NEW.at, false);
  END IF;
  RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER ichiba_chat_event AFTER INSERT ON "BuyRequestEvent"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ichiba_chat_event();
