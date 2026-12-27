import { z } from 'zod';

const text = (max: number, min = 1) => z.string().trim().min(min, 'Заполните поле').max(max);
const phone = text(30).refine((v) => /^[+\d() -]+$/.test(v) && /^\d{9,15}$/.test(v.replace(/\D/g, '')), 'Проверьте телефон');
export const carrier = z.enum(['BELPOST', 'EUROPOST', 'CDEK']);
export const providers = {
  BELPOST: { title: 'Белпочта', country: 'BY' },
  EUROPOST: { title: 'Европочта', country: 'BY' },
  CDEK: { title: 'СДЭК', country: 'RU' },
} as const;
export const recipient = z
  .object({
    carrier,
    payer: z.enum(['BUYER', 'SELLER']).optional(),
    pointCode: z.string().trim().max(40).optional(),
    kind: z.enum(['POINT', 'DOOR']),
    name: text(100, 2),
    phone,
    city: text(60),
    address: text(120, 2),
    postalCode: z
      .string()
      .trim()
      .regex(/^(\d{6})?$/, 'Индекс состоит из 6 цифр'),
  })
  .refine((v) => v.carrier !== 'BELPOST' || !!v.postalCode, { path: ['postalCode'], message: 'Укажите индекс отделения' });
const dimension = z.number().int().min(1).max(300);
export const parcel = z.object({
  name: text(50),
  weight: z.number().int().min(1).max(100000),
  length: dimension,
  width: dimension,
  height: dimension,
});
const origin = z.object({ name: text(100, 2), phone, city: text(60), address: text(140, 2) });
export const dispatch = z.object({
  payer: z.enum(['BUYER', 'SELLER', 'CHOICE']).optional(),
  carriers: z
    .array(carrier)
    .min(1)
    .max(3)
    .refine((v) => new Set(v).size === v.length),
  origin,
  origins: z.partialRecord(carrier, origin).optional(),
  templates: z.array(parcel).max(20),
});
export type Recipient = z.infer<typeof recipient>;
export type Dispatch = z.infer<typeof dispatch>;
export type Parcel = z.infer<typeof parcel>;

// A manual draft is local only. Provider adapters can later register it with a stable
// request key. A registration or label is never evidence of physical handover.
export interface ShippingAdapter {
  register(input: {
    requestId: string;
    sellerId: string;
    recipient: Recipient;
    origin: Dispatch['origin'];
    parcel: Parcel;
    items: { article: string; title: string; price: number }[];
  }): Promise<{ externalId: string; trackingNumber?: string }>;
  label(externalId: string): Promise<Uint8Array>;
  track(externalId: string): Promise<Array<{ code: string; at: Date; description: string }>>;
  cancel(externalId: string): Promise<void>;
}
export type ShippingAdapters = Partial<Record<Recipient['carrier'], ShippingAdapter>>;
