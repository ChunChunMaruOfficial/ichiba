import type { PrismaService } from '../prisma/prisma.service.js';

// One bounded row per brand and channel. PostgreSQL serializes simultaneous
// opens (multiple tabs or devices) on the unique key, including at midnight.
export async function recordBrandVisit(db: PrismaService, userId: string, channel: 'web'|'bot') {
  await db.$executeRaw`
    INSERT INTO "BrandPresence" AS p ("userId",channel,"lastAt",days)
    SELECT id, ${channel}, statement_timestamp(),
      jsonb_build_object(to_char(statement_timestamp() AT TIME ZONE 'Europe/Minsk','YYYY-MM-DD'),1)
    FROM "User" WHERE id=${userId} AND "brandVerifiedAt" IS NOT NULL
      AND "deletedAt" IS NULL AND "blockedAt" IS NULL
    ON CONFLICT ("userId",channel) DO UPDATE SET
      "lastAt" = excluded."lastAt",
      days = CASE WHEN excluded."lastAt" >= p."lastAt" + interval '30 minutes'
        THEN brand_visit_days(p.days, (excluded."lastAt" AT TIME ZONE 'Europe/Minsk')::date)
        ELSE p.days END
    WHERE p."lastAt" <= excluded."lastAt" - interval '1 minute'`;
}
