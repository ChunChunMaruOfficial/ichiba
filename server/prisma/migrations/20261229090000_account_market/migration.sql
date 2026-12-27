UPDATE "Listing" AS l
SET "market" = 'CATALOG'
FROM "User" AS u
WHERE l."sellerId" = u.id
  AND (u."brandVerifiedAt" IS NOT NULL OR u."catalogApprovedAt" IS NOT NULL)
  AND l."market" = 'RESALE' AND NOT l."marketByAdmin" AND l.status <> 'DELETED';
