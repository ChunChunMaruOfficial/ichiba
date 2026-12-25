ALTER TABLE "Look" ADD COLUMN "isCollection" BOOLEAN NOT NULL DEFAULT false;

-- Recover only missing avatars from the latest approved brand application.
WITH approved AS (
  SELECT DISTINCT ON ("userId") "userId", "logoMediaId"
  FROM "BrandApplication"
  WHERE kind = 'BRAND' AND status = 'APPROVED'
  ORDER BY "userId", "reviewedAt" DESC NULLS LAST, "createdAt" DESC
)
UPDATE "User" u SET "avatarId" = p.id
FROM approved a JOIN "Photo" p ON p.id = a."logoMediaId" AND p."ownerId" = a."userId"
WHERE u.id = a."userId" AND u."brandVerifiedAt" IS NOT NULL AND u."avatarId" IS NULL
  AND u."deletedAt" IS NULL AND p."listingId" IS NULL AND p."messageId" IS NULL
  AND NOT EXISTS (SELECT 1 FROM "User" other WHERE other."avatarId" = p.id);
