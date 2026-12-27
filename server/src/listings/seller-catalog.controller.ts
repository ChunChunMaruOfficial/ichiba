import { BadRequestException, Body, ConflictException, Controller, Get, Post, Query, UseInterceptors } from '@nestjs/common';
import { NoFilesInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { AuthUser, CurrentUser } from '../auth/auth.guard.js';
import { CATEGORIES, COLORS, CONDITIONS, MATERIALS, SELLER_SIZE_SYSTEMS, SIZES } from '../catalog/catalog.js';
import { canonicalBrand } from '../catalog/brands.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { LISTING_MIN_SIDE, photoUrls } from '../media/media.service.js';
import { ListingInput } from './listings.dto.js';
import { marketFor } from './market.js';

const text = z
  .string()
  .trim()
  .max(2200)
  .refine((s) => !s.includes(String.fromCharCode(0)))
  .default('');
const row = z
  .object({
    line: z.number().int().positive(),
    article: text,
    version: text,
    sku: text,
    title: text,
    category: text,
    size: text,
    price: text,
    brand: text,
    color: text,
    material: text,
    season: text,
    condition: text,
    description: text,
    quantity: text,
    city: text,
  })
  .strict();
const input = z
  .object({
    rows: z.array(row).min(1).max(300),
    confirm: z.string().length(64).optional(),
    covers: z.record(z.string(), z.uuid()).optional(),
  })
  .strict();
type Row = z.infer<typeof row>;
const digest = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const norm = (s: string) => s.trim().toLowerCase().replaceAll('ё', 'е');
const choice = (v: string, labels: { value: string; label: string }[]) =>
  labels.find((x) => [norm(x.value), norm(x.label)].includes(norm(v)))?.value ?? v;
const seasons = ['Весна', 'Лето', 'Осень', 'Зима', 'Демисезон', 'Всесезонный'];
const display = (v: string | null, labels: { value: string; label: string }[]) =>
  labels.find((x) => x.value === v)?.label ?? v;
const fields = {
  id: true,
  title: true,
  category: true,
  price: true,
  brand: true,
  color: true,
  season: true,
  material: true,
  description: true,
  condition: true,
  city: true,
  sizeValue: true,
  sizes: true,
  stockQuantity: true,
  updatedAt: true,
  status: true,
  scheduledAt: true,
  saleType: true,
  priceNegotiable: true,
  minOfferPrice: true,
  autoAcceptPrice: true,
  importKey: true,
  sellerSku: true,
  subcategory: true,
  sizeSystem: true,
  hasTags: true,
  requestItems: { select: { listingId: true }, take: 1 },
  photos: { where: { isCover: true }, take: 1, select: { provider: true, key: true } },
} satisfies Prisma.ListingSelect;
type Item = Prisma.ListingGetPayload<{ select: typeof fields }>;
function exported(l: Item) {
  return {
    article: l.id,
    version: l.updatedAt.toISOString(),
    sku: l.sellerSku,
    title: l.title,
    category: CATEGORIES.find((c) => c.slug === l.category)?.label ?? l.category,
    price: l.price,
    size: l.sizes.length ? l.sizes.join('|') : l.sizeValue,
    brand: l.brand,
    condition: display(l.condition, CONDITIONS),
    color: display(l.color, COLORS),
    material: l.material,
    season: l.season,
    quantity: l.stockQuantity,
    city: l.city,
    description: l.description,
    status: l.status,
    cover: l.photos[0] ? photoUrls(l.photos[0]).m : '',
  };
}
function normalize(r: Row, old?: Item) {
  const cat = CATEGORIES.find((c) => [norm(c.slug), norm(c.label)].includes(norm(r.category)));
  const sizes = [
    ...new Set(
      r.size
        .split(/[|,]/)
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean),
    ),
  ];
  const system = SELLER_SIZE_SYSTEMS.find(
    (k) => (!cat || cat.sizeSystems.includes(k)) && sizes.every((s) => (SIZES[k] as readonly string[]).includes(s)),
  );
  const price = r.price.replace(/\s*(BYN|руб\.?)$/i, '').replace(/[,.]0+$/, '');
  if (!r.title) throw new Error('Нет названия');
  if (r.sku.length > 100) throw new Error('Код продавца длиннее 100 символов');
  if (price && !/^\d+$/.test(price)) throw new Error('Цена должна быть целой в BYN');
  if (r.quantity && !/^\d+$/.test(r.quantity)) throw new Error('Остаток должен быть целым числом');
  if (r.category && !cat) throw new Error('Неизвестная категория');
  if (sizes.length && !system) throw new Error('Проверьте размеры и категорию');
  const match = (s: string, values: string[]) => values.find((x) => norm(x) === norm(s)) ?? s;
  const data = {
    title: r.title,
    price: price ? Number(price) : null,
    category: cat?.slug ?? null,
    sizeSystem: sizes.length ? system! : null,
    sizeValue: sizes[0] ?? null,
    sizes: sizes.length > 1 ? sizes : [],
    condition: r.condition ? choice(r.condition, CONDITIONS) : null,
    color: r.color ? choice(r.color, COLORS) : null,
    brand: canonicalBrand(r.brand || null),
    material: r.material ? match(r.material, MATERIALS) : null,
    season: r.season ? match(r.season, seasons) : null,
    description: r.description || null,
    city: r.city || null,
    stockQuantity: r.quantity ? Number(r.quantity) : null,
  };
  if (old && exported(old).size === r.size && old.category === data.category) {
    Object.assign(data, { sizeSystem: old.sizeSystem, sizeValue: old.sizeValue, sizes: old.sizes });
  }
  const checked = ListingInput.safeParse({ ...data, subcategory: old?.subcategory });
  if (!checked.success) {
    const names: Record<string, string> = {
      title: 'Название',
      price: 'Цена (1–100 000 BYN)',
      category: 'Категория',
      color: 'Цвет',
      size: 'Размер',
      condition: 'Состояние',
      brand: 'Бренд',
      season: 'Сезон',
      material: 'Материал',
      city: 'Город',
      description: 'Описание',
      stockQuantity: 'Остаток',
      subcategory: 'Подкатегория',
    };
    throw new Error('Проверьте поля — ' + checked.error.issues.map((i) => names[String(i.path[0])] ?? i.path[0]).join(', '));
  }
  return { ...data, condition: checked.data.condition ?? null };
}

@Controller('seller-catalog')
export class SellerCatalogController {
  constructor(private readonly db: PrismaService) {}

  @Get('export')
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  async export(@CurrentUser() user: AuthUser, @Query('after') after?: string) {
    if (after && !/^\d{1,24}$/.test(after)) throw new BadRequestException();
    const items = await this.db.listing.findMany({
      where: { sellerId: user.id, status: { not: 'DELETED' }, ...(after ? { id: { gt: after } } : {}) },
      orderBy: { id: 'asc' },
      select: fields,
      take: 301,
    });
    return { rows: items.slice(0, 300).map(exported), next: items.length > 300 ? items[299].id : null };
  }

  @Post('import')
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @UseInterceptors(NoFilesInterceptor({ limits: { fields: 1, fieldSize: 2_000_000, parts: 2 } }))
  async run(@CurrentUser() user: AuthUser, @Body('table') table: string) {
    let body: z.infer<typeof input>;
    try {
      body = input.parse(JSON.parse(table));
    } catch {
      throw new BadRequestException('Проверьте таблицу. До 300 строк, до 2000 символов в описании.');
    }
    const { rows, confirm, covers } = body;
    if (new Set(rows.map((r) => r.line)).size !== rows.length) throw new BadRequestException();
    const sellerId = user.id;
    const me = await this.db.user.findUniqueOrThrow({
      where: { id: sellerId },
      select: { city: true, brandVerifiedAt: true, catalogApprovedAt: true },
    });
    const market = marketFor(me);
    const keys = rows.map((r) =>
      digest([
        sellerId,
        r.sku
          ? ['sku', norm(r.sku)]
          : [
              'item',
              ...[r.title, r.brand, r.size, r.color, r.category, r.material, r.condition, r.season, r.description].map(norm),
            ],
      ]),
    );
    const existing = await this.db.listing.findMany({
      where: {
        sellerId,
        status: { not: 'DELETED' },
        OR: [{ id: { in: rows.map((r) => r.article).filter(Boolean) } }, { importKey: { in: keys } }],
      },
      select: fields,
    });
    const seen = new Set<string>();
    const plan = rows.map((r, i) => {
      const base = {
        line: r.line,
        title: r.title,
        article: r.article,
        size: r.size,
        price: r.price,
        category: r.category,
        brand: r.brand,
      };
      const old = existing.find((l) => l.id === r.article);
      const duplicate = existing.find((l) => l.importKey === keys[i]);
      const key = r.article || keys[i];
      if (seen.has(key)) return { ...base, problem: 'Повтор в таблице' };
      seen.add(key);
      if (r.version && !r.article) return { ...base, problem: 'Восстановите артикул из выгрузки' };
      if (r.article && !old) return { ...base, problem: 'Артикул не найден в вашем каталоге' };
      if (!old && duplicate) return { ...base, article: duplicate.id, skip: 'Уже загружено · № ' + duplicate.id };
      if (
        old &&
        (old.status !== 'DRAFT' ||
          old.requestItems.length > 0 ||
          old.scheduledAt ||
          old.saleType !== 'FIXED' ||
          old.priceNegotiable ||
          old.minOfferPrice != null ||
          old.autoAcceptPrice != null)
      )
        return { ...base, skip: 'Защищено от изменений' };
      if (old && r.version !== old.updatedAt.toISOString()) return { ...base, problem: 'Скачайте свежую версию черновика' };
      if (old && r.sku && r.sku !== old.sellerSku && r.sku !== "'" + old.sellerSku)
        return { ...base, problem: 'Нельзя менять код продавца' };
      try {
        const prior = old && exported(old);
        // Empty cells never erase data from a seller's draft.
        const merged = { ...r };
        if (prior) {
          for (const k of Object.keys(r) as (keyof Row)[]) {
            if (k === 'line') continue;
            const value = String(prior[k] ?? '');
            // A leading apostrophe protects spreadsheets from formulas during export.
            if (!merged[k] || (/^[=+@-]/.test(value) && merged[k] === "'" + value)) merged[k] = value;
          }
        } else if (!merged.city) merged.city = me.city ?? '';
        const data = normalize(merged, old);
        if (
          prior &&
          Object.keys(data).every(
            (k) => JSON.stringify(old![k as keyof Item]) === JSON.stringify(data[k as keyof typeof data]),
          )
        )
          return { ...base, skip: 'Без изменений' };
        return {
          ...base,
          ...{ title: data.title, price: data.price, size: merged.size, category: merged.category, brand: data.brand },
          data,
          old,
          importKey: keys[i],
          sku: merged.sku || null,
          attributes: {
            sku: merged.sku,
            color: display(data.color, COLORS),
            condition: display(data.condition, CONDITIONS),
            material: data.material,
            season: data.season,
            quantity: data.stockQuantity,
            city: data.city,
            description: data.description,
          },
        };
      } catch (err) {
        return { ...base, problem: err instanceof Error ? err.message : 'Проверьте строку' };
      }
    });
    const preview = plan.map((p) => {
      if (!('data' in p)) return p;
      const { old, importKey: _key, data, ...summary } = p;
      return { ...summary, action: old ? 'update' : 'create', details: data, cover: old ? exported(old).cover : '' };
    });
    const token = digest([sellerId, market, rows, preview]);
    if (!confirm) return { preview, token, market };
    if (confirm !== token) throw new ConflictException('Каталог изменился. Проверьте таблицу ещё раз.');
    const saved = await this.db
      .$transaction(
        async (tx) => {
          const results = [];
          // Keep simultaneous imports in the same lock order.
          plan.sort((a, b) => a.article.localeCompare(b.article));
          for (const p of plan) {
            if (!('data' in p)) continue;
            const { data, old } = p;
            const values = {
              ...data,
              ...(data.stockQuantity != null ? { multipleItems: true } : {}),
              ...(data.condition !== 'NEW_WITH_TAGS' ? { hasTags: null } : {}),
            };
            let id: string;
            if (old) {
              const changed = await tx.listing.updateMany({
                where: {
                  id: old.id,
                  sellerId,
                  updatedAt: old.updatedAt,
                  status: 'DRAFT',
                  scheduledAt: null,
                  requestItems: { none: {} },
                },
                data: values,
              });
              if (!changed.count) throw new ConflictException('Черновик изменён. Повторите проверку.');
              id = old.id;
            } else {
              const item = await tx.listing.create({
                data: {
                  ...values,
                  sellerId,
                  market,
                  importKey: p.importKey,
                  sellerSku: p.sku,
                  deliveryOptions: ['IN_PERSON'],
                },
                select: { id: true },
              });
              id = item.id;
              const cover = covers?.[String(p.line)];
              if (cover) {
                const linked = await tx.photo.updateMany({
                  where: {
                    id: cover,
                    ownerId: sellerId,
                    listingId: null,
                    messageId: null,
                    avatarOf: null,
                    articleCoverOf: null,
                    brandApplicationLogos: { none: {} },
                    width: { gte: LISTING_MIN_SIDE },
                    height: { gte: LISTING_MIN_SIDE },
                  },
                  data: { listingId: id, isCover: true, order: 0 },
                });
                if (!linked.count) throw new ConflictException('Обложка недоступна. Выберите фото заново.');
              }
            }
            results.push({ line: p.line, id, title: data.title });
          }
          return results;
        },
        { timeout: 30000 },
      )
      .catch((err) => {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')
          throw new ConflictException('Эти товары уже загружены. Повторите проверку.');
        throw err;
      });
    return { saved };
  }
}
