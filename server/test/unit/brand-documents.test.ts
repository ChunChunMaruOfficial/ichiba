import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detectDocumentMime, sanitizeFileName } from '../../src/brands/documents.js';

const bytes = (...b: number[]) => Buffer.from(b);

test('the document type comes from the first bytes, not the name or the declared type', () => {
  assert.equal(detectDocumentMime(Buffer.from('%PDF-1.7\n')), 'application/pdf');
  assert.equal(detectDocumentMime(bytes(0xff, 0xd8, 0xff, 0xe0)), 'image/jpeg');
  assert.equal(detectDocumentMime(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)), 'image/png');
  // An HTML page or plain text renamed to .pdf, a JPEG2000/other image, a short file.
  assert.equal(detectDocumentMime(Buffer.from('<html><script>alert(1)</script>')), null);
  assert.equal(detectDocumentMime(Buffer.from('not a pdf')), null);
  assert.equal(detectDocumentMime(bytes(0x89, 0x50, 0x4e, 0x47)), null);
  assert.equal(detectDocumentMime(Buffer.alloc(0)), null);
});

test('the stored file name keeps only a safe base name', () => {
  assert.equal(sanitizeFileName('../../etc/passwd'), 'passwd');
  assert.equal(sanitizeFileName('C:\\Users\\me\\Свидетельство.pdf'), 'Свидетельство.pdf');
  assert.equal(sanitizeFileName('a\u0000b\nc.pdf'), 'abc.pdf');
  assert.equal(sanitizeFileName('   '), 'document');
  assert.equal(sanitizeFileName('x'.repeat(300) + '.pdf').length, 120);
});
