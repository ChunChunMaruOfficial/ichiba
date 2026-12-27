import { BadRequestException, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile, unlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { sniffVideo, stripMp4Metadata, mp4DurationMs, MAX_VIDEO_MS } from '../media/video.js';
import sharp from 'sharp';

export abstract class ReviewStorage {
  abstract save(file: Buffer, sellerMime?: string): Promise<string>;
  abstract read(key: string): Promise<Buffer>;
  abstract remove(key: string): Promise<void>;
}
@Injectable()
export class LocalReviewStorage extends ReviewStorage {
  private dir = resolve(process.env.REVIEW_PHOTO_DIR || 'var/review-photos');
  async save(input: Buffer, sellerMime?: string) {
    if (input.length > 5 * 1024 * 1024) throw new BadRequestException('Файл должен быть не больше 5 МБ');
    let output: Buffer;
    const video = sellerMime === 'video/mp4';
    if (video) {
      const duration = sniffVideo(input, sellerMime).mime === 'video/mp4' && mp4DurationMs(input);
      if (!duration || duration < 0 || duration > MAX_VIDEO_MS) throw new BadRequestException('Выберите MP4 до 30 секунд');
      output = stripMp4Metadata(input);
    } else try {
      const image = sharp(input, { limitInputPixels: 32_000_000, failOn: 'warning' });
      const meta = await image.metadata();
      if (!['jpeg', 'png', 'webp'].includes(meta.format) || (meta.pages ?? 1) > 1) throw Error();
      output = await image.rotate().resize({ width: 1800, height: 1800, fit: 'inside', withoutEnlargement: true }).webp().toBuffer();
    } catch {
      throw new BadRequestException('Нужно изображение JPG, PNG или WebP до 5 МБ');
    }
    await mkdir(this.dir, { recursive: true });
    const key = (sellerMime ? 'seller-' : '') + randomUUID() + (video ? '.mp4' : '');
    try {
      await writeFile(join(this.dir, key), output, { flag: 'wx' });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') await this.remove(key).catch(() => undefined);
      throw e;
    }
    return key;
  }
  read(key: string) {
    return readFile(join(this.dir, key));
  }
  remove(key: string) {
    return unlink(join(this.dir, key));
  }
}
