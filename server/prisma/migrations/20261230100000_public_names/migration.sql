ALTER TABLE "User" ADD COLUMN "displayName" TEXT, ADD COLUMN "shopDisplayName" TEXT, ADD COLUMN "pendingShopName" TEXT, ADD COLUMN "shopSpecialization" TEXT;
ALTER TABLE "BrandApplication" ADD COLUMN "shopSpecialization" TEXT;

-- Use only the last approved public trading name. Never copy legal or shipping details.
WITH latest AS (
  SELECT DISTINCT ON ("userId") "userId", NULLIF(trim("brandName"), '') AS name
  FROM "BrandApplication" WHERE kind = 'CATALOG' AND status = 'APPROVED'
  ORDER BY "userId", "reviewedAt" DESC NULLS LAST, "createdAt" DESC, id DESC
)
UPDATE "User" u SET "shopDisplayName" = latest.name
FROM latest WHERE u.id = latest."userId" AND u."catalogApprovedAt" IS NOT NULL
  AND u."brandVerifiedAt" IS NULL AND u."shopDisplayName" IS NULL
  AND length(latest.name) BETWEEN 2 AND 60 AND latest.name !~ '[[:cntrl:]<>]';
