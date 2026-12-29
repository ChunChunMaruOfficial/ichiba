import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import { isIP } from 'node:net';
import ipaddr from 'ipaddr.js';
import { marked } from 'marked';
import { appUrl } from '../mail/templates.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { PUBLIC_PROFILE } from '../users/visibility.js';

type Result = 'valid' | 'broken' | 'unknown';
type Target = { href: string; item?: string; url?: URL };
const itemPath = /^\/item\/([1-9]\d{8,9}|[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})(?:-[^/]*)?\/?$/i;

export function articleLinks(body: string): Target[] {
  const base = new URL(appUrl());
  const links: Target[] = [];
  marked.walkTokens(marked.lexer(body.replace(/</g, '&lt;'), { gfm: true }), token => {
    if (token.type !== 'link') return;
    const href = token.href;
    if (!/^(?:https?:\/\/|\/(?!\/))/i.test(href)) return;
    try {
      const url = new URL(href, base);
      url.hash = '';
      const local = [base.hostname, 'ichiba.by', 'www.ichiba.by'].includes(url.hostname);
      const item = local && itemPath.exec(decodeURI(url.pathname));
      links.push(item ? { href, item: item[1].toLowerCase() } : { href, url });
    } catch {
      links.push({ href });
    }
  });
  return links;
}

// Only contact public HTTPS endpoints. Pin the validated address for the connection,
// including on every redirect. No cookies, credentials, response bodies or custom ports.
async function probe(url: URL, signal: AbortSignal, redirects = 3): Promise<Result> {
  if (url.protocol !== 'https:' || url.port || url.username || url.password || isIP(url.hostname) || url.hostname.startsWith('[')) return 'unknown';
  const { address } = await lookup(url.hostname, { family: 4 });
  if (ipaddr.parse(address).range() !== 'unicast' || signal.aborted) return 'unknown';
  const response = await new Promise<{ status: number; location?: string }>((resolve, reject) => {
    request(url, {
      method: 'HEAD', family: 4, agent: false, signal,
      lookup: (_, __, done) => done(null, address, 4),
    }, res => {
      resolve({ status: res.statusCode ?? 0, location: res.headers.location });
      res.destroy();
    }).on('error', reject).end();
  });
  if (response.status >= 200 && response.status < 300) return 'valid';
  if (response.status === 404 || response.status === 410) return 'broken';
  if (response.status >= 300 && response.status < 400 && response.location && redirects) {
    return probe(new URL(response.location, url), signal, redirects - 1);
  }
  return 'unknown';
}

// Trigger on list views. Keep remote requests off the response path and deduplicate across articles.
const cache = new Map<string, { result: Result | 'pending'; expires: number }>();
const queue: URL[] = [];
let active = 0;
function drain() {
  while (active < 4 && queue.length) {
    const url = queue.shift()!;
    active++;
    void probe(url, AbortSignal.timeout(5000)).catch(() => 'unknown' as const).then(result => {
      const days = result === 'unknown' ? 1 : 7;
      cache.set(url.href, { result, expires: Date.now() + days * 86400000 });
      active--;
      drain();
    });
  }
}

function remote(url: URL) {
  const hit = cache.get(url.href);
  if (hit && hit.expires > Date.now()) return hit.result;
  if (queue.length >= 128 || url.href.length > 2048) return 'unknown';
  if (cache.size >= 4096) cache.delete(cache.keys().next().value!);
  cache.set(url.href, { result: 'pending', expires: Date.now() + 300000 });
  queue.push(url);
  drain();
  return 'pending';
}

export async function linkReports(db: PrismaService, rows: { body: string }[]) {
  const groups = rows.map(row => articleLinks(row.body));
  const ids = [...new Set(groups.flatMap(group => group.flatMap(link => link.item ? [link.item] : [])))];
  const live = new Set<string>();
  for (let i = 0; i < ids.length; i += 1000) {
    const batch = ids.slice(i, i + 1000);
    const items = await db.listing.findMany({
      where: {
        OR: [{ id: { in: batch } }, { redirect: { legacyId: { in: batch } } }],
        status: { in: ['PUBLISHED', 'RESERVED', 'SOLD'] }, hiddenByAdmin: false, hiddenByBlock: false, seller: PUBLIC_PROFILE,
      },
      select: { id: true, redirect: { select: { legacyId: true } } },
    });
    for (const item of items) {
      live.add(item.id);
      if (item.redirect) live.add(item.redirect.legacyId);
    }
  }
  return groups.map(group => {
    const report = { total: group.length, valid: 0, pending: 0, broken: [] as string[], unknown: [] as string[] };
    for (const { href, item, url } of group) {
      const result = item ? (live.has(item) ? 'valid' : 'broken') : url ? remote(url) : 'broken';
      if (result === 'valid' || result === 'pending') report[result]++;
      else report[result].push(href);
    }
    return report;
  });
}
