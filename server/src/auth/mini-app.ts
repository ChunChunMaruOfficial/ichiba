import { createHmac, timingSafeEqual } from 'node:crypto';

/** Telegram Mini Apps sign the decoded, alphabetically sorted fields with a bot-specific secret. */
export function miniAppIdentity(raw: string, token: string, now = Date.now()): string | null {
  const fields = new URLSearchParams(raw);
  if (!token || new Set(fields.keys()).size !== [...fields.keys()].length) return null;
  const hash = fields.get('hash') ?? '';
  const date = Number(fields.get('auth_date'));
  if (!/^[a-f0-9]{64}$/.test(hash) || !Number.isSafeInteger(date) || date < now / 1000 - 600 || date > now / 1000 + 30) return null;
  fields.delete('hash');
  fields.sort();
  const data = [...fields].map(([key, value]) => key + '=' + value).join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(token).digest();
  if (!timingSafeEqual(Buffer.from(hash, 'hex'), createHmac('sha256', secret).update(data).digest())) return null;
  try {
    const id = JSON.parse(fields.get('user') ?? 'null')?.id;
    return Number.isSafeInteger(id) && id > 0 ? String(id) : null;
  } catch {
    return null;
  }
}
