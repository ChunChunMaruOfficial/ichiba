import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Injectable } from '@nestjs/common';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';

/**
 * Private storage for brand application documents. Unlike the public media storage (media/storage.ts), files here are
 * never served by a public URL: only the admin download route reads them.
 *
 * Driver: PRIVATE_UPLOADS_DRIVER=s3 (S3-compatible bucket from PRIVATE_UPLOADS_BUCKET, no public-read policy) or the
 * default `local` directory PRIVATE_UPLOADS_DIR (dev). S3 credentials reuse S3_* unless PRIVATE_UPLOADS_* are set.
 */
export interface PrivateUploads {
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  /** Removes the file; a missing one counts as removed. */
  delete(key: string): Promise<void>;
}

const dir = () => resolve(process.env.PRIVATE_UPLOADS_DIR ?? 'storage/private-uploads');

/** Keys are server-generated UUIDs, but a key must never resolve outside the private directory. */
function safePath(key: string) {
  const root = dir();
  const path = resolve(root, key);
  if (path !== root && !path.startsWith(root + sep)) throw new Error('invalid private upload key');
  return path;
}

class LocalPrivateUploads implements PrivateUploads {
  async put(key: string, body: Buffer) {
    const path = safePath(key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, body, { flag: 'wx' });
  }

  get(key: string) {
    return readFile(safePath(key));
  }

  async delete(key: string) {
    await rm(safePath(key), { force: true });
  }
}

class S3PrivateUploads implements PrivateUploads {
  private readonly bucket = process.env.PRIVATE_UPLOADS_BUCKET ?? 'private-uploads';
  private readonly s3 = new S3Client({
    endpoint: process.env.PRIVATE_UPLOADS_ENDPOINT || process.env.S3_ENDPOINT || undefined,
    region: process.env.PRIVATE_UPLOADS_REGION ?? process.env.S3_REGION ?? 'us-east-1',
    forcePathStyle: true,
    credentials: {
      accessKeyId: process.env.PRIVATE_UPLOADS_ACCESS_KEY ?? process.env.S3_ACCESS_KEY ?? '',
      secretAccessKey: process.env.PRIVATE_UPLOADS_SECRET_KEY ?? process.env.S3_SECRET_KEY ?? '',
    },
    requestHandler: { connectionTimeout: 5_000, requestTimeout: 60_000 },
  });

  async put(key: string, body: Buffer, contentType: string) {
    await this.s3.send(
      new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: contentType, CacheControl: 'no-store' }),
    );
  }

  async get(key: string) {
    const res = await this.s3.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    return Buffer.from(await res.Body!.transformToByteArray());
  }

  async delete(key: string) {
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
}

const create = (): PrivateUploads => (process.env.PRIVATE_UPLOADS_DRIVER === 's3' ? new S3PrivateUploads() : new LocalPrivateUploads());

/** One storage for the app (the choose-the-driver step happens once). */
let shared: PrivateUploads | null = null;
export const privateUploads = (): PrivateUploads => (shared ??= create());

@Injectable()
export class PrivateUploadsService implements PrivateUploads {
  private readonly impl = privateUploads();
  put(key: string, body: Buffer, contentType: string) {
    return this.impl.put(key, body, contentType);
  }
  get(key: string) {
    return this.impl.get(key);
  }
  delete(key: string) {
    return this.impl.delete(key);
  }
}
