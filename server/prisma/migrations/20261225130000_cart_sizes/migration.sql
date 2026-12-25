ALTER TABLE "CartItem" ADD COLUMN "extraSizes" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "BuyRequestItem" DROP CONSTRAINT "BuyRequestItem_pkey",
  ADD CONSTRAINT "BuyRequestItem_pkey" PRIMARY KEY ("requestId", "listingId", "variantId");
