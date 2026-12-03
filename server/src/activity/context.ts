import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { isIP } from 'node:net';

export interface ActivityContext {
  source: 'web' | 'api' | 'bot' | 'system';
  actor?: string;
  accounts?: string[];
  metadata: { requestId: string; ip?: string; userAgent?: string; command?: string; operation?: string };
}
export const activitySource = new AsyncLocalStorage<string>();
export const activityContext = new AsyncLocalStorage<ActivityContext>();
export function httpContext(req: {
  ip?: string;
  headers: Record<string, unknown>;
  user?: { id: string };
  cookies?: Record<string, unknown>;
}): ActivityContext {
  const agent = String(req.headers['user-agent'] ?? '');
  // Keep the client family only. Raw UA strings may contain arbitrary identifiers.
  const family = agent.match(/Edg|Firefox|Chrome|Safari|curl|PostmanRuntime/i)?.[0];
  return {
    source: req.cookies?.ichiba_token || !req.headers.authorization ? 'web' : 'api',
    actor: req.user?.id,
    metadata: { requestId: randomUUID(), ...(req.ip && isIP(req.ip) ? { ip: req.ip } : {}), ...(family ? { userAgent: family } : {}) },
  };
}
export function auditSqlTags(): Record<string, string> {
  const ctx = activityContext.getStore();
  if (!ctx) return {};
  const assistant = activitySource.getStore();
  const tagged = assistant ? { ...ctx, metadata: { ...ctx.metadata, via: assistant } } : ctx;
  return { ichiba_audit: Buffer.from(JSON.stringify(tagged)).toString('hex') };
}
