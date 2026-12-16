-- Nullable: existing rows have no reminders sent yet.
ALTER TABLE "BuyRequest" ADD COLUMN "reminded24At" TIMESTAMP(3);
ALTER TABLE "BuyRequest" ADD COLUMN "reminded6At" TIMESTAMP(3);
ALTER TABLE "Offer" ADD COLUMN "reminded24At" TIMESTAMP(3);
ALTER TABLE "Offer" ADD COLUMN "reminded6At" TIMESTAMP(3);
