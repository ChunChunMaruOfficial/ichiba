ALTER TABLE "User" ADD COLUMN "shopAssistant" JSONB;
ALTER TABLE "Thread" ADD COLUMN "assistantPaused" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Message" ADD COLUMN "assistantReply" BOOLEAN NOT NULL DEFAULT false;
UPDATE "BuyRequest" SET "chatDecision" = NULL WHERE "chatDecision" IS NOT NULL;
