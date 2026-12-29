import { Body, Controller, Get, Header, Post, Query, UseGuards } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { Public } from '../auth/auth.guard.js';
import { Article } from '../common/article.js';
import { ZodPipe } from '../common/zod.js';
import { AdminGuard } from '../moderation/moderation.js';
import { PrismaService } from '../prisma/prisma.service.js';

const market = z.enum(['brands', 'resale', 'all']);
const visit = z.object({
  id: z.uuid(),
  term: z.string().max(180),
  market,
  results: z.number().int().min(0).max(10000000),
  opened: Article.optional(),
  found: z.boolean().optional(),
});
const scope = z.object({ days: z.enum(['7', '30', '90']).default('30'), market: market.optional() });

export function cleanTerm(value: string) {
  const term = value.normalize('NFKC').toLowerCase().replaceAll('ё', 'е').trim().replace(/\s+/gu, ' ');
  if (!term || /[@+:\/]|www\.|\p{L}\.\p{L}|(?:\d[\s().-]*){7}/u.test(term)) return 'скрытый запрос';
  return term;
}

@Controller()
export class DemandController {
  constructor(private db: PrismaService) {}

  @Public()
  @Post('demand/visit')
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  async record(@Body(new ZodPipe(visit)) event: z.infer<typeof visit>) {
    const { id, market, results, found } = event;
    const term = cleanTerm(event.term);
    const opened = results ? (event.opened ?? null) : null;
    // The initial impression can arrive after the click. Preserve both independently.
    await this.db.$executeRaw`INSERT INTO "SearchVisit" (id,term,market,results,opened,found)
      VALUES (${id}::uuid,${term},${market},${results},${opened},${found ?? null})
      ON CONFLICT (id) DO UPDATE SET opened=COALESCE("SearchVisit".opened,excluded.opened),
      found=COALESCE(excluded.found,"SearchVisit".found)
      WHERE "SearchVisit".term=excluded.term AND "SearchVisit".market=excluded.market`;
    return { ok: true };
  }

  @Cron('0 20 3 * * *')
  async expire() {
    await this.db.$executeRaw`DELETE FROM "SearchVisit" WHERE at < now() - interval '90 days'`;
  }

  @Get('admin/demand')
  @UseGuards(AdminGuard)
  @Header('Cache-Control', 'private, no-store')
  async report(@Query(new ZodPipe(scope)) filters: z.infer<typeof scope>) {
    const since = new Date(Date.now() - Number(filters.days) * 86400000);
    const zone = filters.market ?? null;
    type Row = {
      term: string | null;
      total: number;
      empty: number;
      opened: number;
      yes: number;
      answers: number;
      product: string | null;
      hits: number;
    };
    const rows = await this.db.$queryRaw<Row[]>`
      WITH visits AS (
        SELECT term,results,opened,found FROM "SearchVisit"
        WHERE at>=${since} AND (${zone}::text IS NULL OR market=${zone})
      ), popular AS (
        SELECT DISTINCT ON (term) term,opened AS product,count(*)::int AS hits FROM visits
        WHERE opened IS NOT NULL GROUP BY term,opened ORDER BY term,count(*) DESC,opened
      ), groups AS (
        SELECT term,count(*)::int AS total,count(*) FILTER(WHERE results=0)::int AS empty,
          count(opened)::int AS opened,count(found)::int AS answers,count(*) FILTER(WHERE found)::int AS yes
        FROM visits GROUP BY GROUPING SETS ((term),())
        HAVING grouping(term)=1 OR (count(*)>=3 AND term<>'скрытый запрос')
      )
      SELECT g.*,p.product,coalesce(p.hits,0) AS hits,l.title
      FROM groups g LEFT JOIN popular p USING(term) LEFT JOIN "Listing" l ON l.id=p.product AND l.status IN ('PUBLISHED','SOLD','RESERVED')
      ORDER BY g.term IS NULL DESC,g.total DESC,g.term LIMIT 501`;
    return { summary: rows[0], rows: rows.slice(1) };
  }
}
