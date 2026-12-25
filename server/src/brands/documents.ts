/** Brand application documents: what a file must look like and the name it keeps. */

export const MAX_DOCUMENTS = 3;
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

export type DocumentMime = 'application/pdf' | 'image/jpeg' | 'image/png';

/** Extension saved beside a download: always from the sniffed type, never from the client's file name. */
export const DOCUMENT_EXT: Record<DocumentMime, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};

/** The MIME type from the file's first bytes: the extension and the browser's Content-Type are not trusted. */
export function detectDocumentMime(buf: Buffer): DocumentMime | null {
  if (buf.length >= 5 && buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  return null;
}

/** A display name for the admin: the base name only, no control characters, at most 120 characters. */
export function sanitizeFileName(name: string): string {
  const base = (name ?? '').split(/[\\/]/).pop() ?? '';
  const printable = [...base].filter((ch) => {
    const code = ch.charCodeAt(0);
    return code >= 0x20 && code !== 0x7f;
  });
  const clean = printable
    .join('')
    .replace(/[<>:"|?*]/g, '')
    .trim()
    .slice(0, 120)
    .trim();
  return clean || 'document';
}
