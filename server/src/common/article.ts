import { z } from 'zod';
import { ZodPipe } from './zod.js';

/** Decimal text throughout the API, including listingId in nested objects. */
export const Article = z.string().regex(/^[1-9]\d{8,9}$/, 'Неверный артикул');
export const articlePipe = new ZodPipe(Article);
