import { BadGatewayException, BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { z } from 'zod';
import type { Parcel, Recipient, Dispatch } from './providers.js';

const positive = z.number().int().positive();
const account = z.object({
  clientId: z.string().min(1),
  secret: z.string().min(1),
  fromCity: positive,
  shipmentPoint: z.string().min(1),
  pointTariff: positive,
  doorTariff: positive,
  tariffCurrency: z.enum(['BYN', 'RUB']),
  live: z.boolean().default(false),
  allowOrders: z.boolean().default(false),
});
type Account = z.infer<typeof account>;
export function accountFor(id: string) {
  try {
    const parsed = account.safeParse(JSON.parse(process.env.CDEK_ACCOUNTS_JSON ?? '{}')[id]);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
const bad = () => new BadGatewayException('СДЭК не подтвердил операцию. Проверьте кабинет службы.');
const office = z.object({
  code: z.string(),
  location: z.object({ city: z.string(), city_code: positive, address: z.string(), latitude: z.number(), longitude: z.number() }),
});
export class Cdek {
  private token?: string;
  constructor(readonly cfg: Account) {}
  private async request(path: string, body?: unknown, pdf = false) {
    const url = this.cfg.live ? 'https://api.cdek.ru/v2/' : 'https://api.edu.cdek.ru/v2/';
    try {
      if (!this.token) {
        const auth = await fetch(url + 'oauth/token', {
          method: 'POST',
          body: new URLSearchParams({ grant_type: 'client_credentials', client_id: this.cfg.clientId, client_secret: this.cfg.secret }),
          redirect: 'error',
          signal: AbortSignal.timeout(7500),
        });
        if (!auth.ok) throw bad();
        this.token = z.object({ access_token: z.string().min(1) }).parse(await auth.json()).access_token;
      }
      const res = await fetch(url + path, {
        method: body ? 'POST' : 'GET',
        headers: { Authorization: 'Bearer ' + this.token, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(12000),
        redirect: 'error',
      });
      if (!res.ok) throw bad();
      if (pdf) {
        const bytes = Buffer.from(await res.arrayBuffer());
        if (bytes.subarray(0, 5).toString() !== '%PDF-') throw bad();
        return bytes;
      }
      const data = await res.json();
      if (data.errors?.length || data.requests?.some((r: { state: string }) => r.state === 'INVALID')) throw bad();
      return data;
    } catch {
      throw bad();
    }
  }
  private async city(name: string) {
    const list = z
      .array(z.object({ code: positive, city: z.string() }))
      .safeParse(await this.request('location/cities?country_codes=RU&city=' + encodeURIComponent(name)));
    const match = list.data?.filter((c) => c.city.toLowerCase() === name.trim().toLowerCase());
    if (match?.length !== 1)
      throw new BadRequestException('Не удалось однозначно определить город СДЭК. Уточните название или оформите вручную.');
    return match[0].code;
  }
  async points(city: string) {
    const id = await this.city(city);
    const list = z.array(office).safeParse(await this.request('deliverypoints?type=PVZ&is_handout=true&city_code=' + id));
    if (!list.success) throw bad();
    return list.data
      .filter((p) => p.location.city_code === id)
      .map(({ code, location: l }) => ({ code, city: l.city, address: code + ', ' + l.address, lat: l.latitude, lon: l.longitude }));
  }
  async route(a: Recipient) {
    if (a.kind === 'POINT') {
      if (!a.pointCode) throw new BadRequestException('Выберите пункт СДЭК из списка.');
      const found = (await this.points(a.city)).find((p) => p.code === a.pointCode && p.address === a.address);
      if (!found) throw new BadRequestException('Пункт СДЭК изменился. Проверьте адрес.');
    }
    return { code: await this.city(a.city), tariff: a.kind === 'POINT' ? this.cfg.pointTariff : this.cfg.doorTariff };
  }
  async quote(a: Recipient, p: Parcel) {
    const { code, tariff } = await this.route(a);
    const r = await this.request('calculator/tariff', {
      type: 1,
      tariff_code: tariff,
      from_location: { code: this.cfg.fromCity },
      to_location: { code },
      packages: [dimensions(p)],
    });
    if (typeof r.total_sum !== 'number') throw bad();
    return { amount: r.total_sum, currency: r.currency ?? this.cfg.tariffCurrency, min: r.period_min, max: r.period_max, tariff };
  }
  async register(payload: ReturnType<typeof orderPayload>) {
    if (!this.cfg.allowOrders || !this.cfg.live) throw new ServiceUnavailableException('Регистрация отключена');
    const r = await this.request('orders', payload);
    const uuid = z.uuid().safeParse(r.entity?.uuid);
    if (!uuid.success) throw bad();
    return uuid.data;
  }
  async status(id: string) {
    const data = await this.request('orders/' + encodeURIComponent(id));
    const statuses = z.array(z.object({ code: z.string(), name: z.string(), date_time: z.string() })).safeParse(data.entity?.statuses);
    const latest = statuses.data
      ?.filter((s) => Number.isFinite(Date.parse(s.date_time)))
      .sort((a, b) => Date.parse(b.date_time) - Date.parse(a.date_time))[0];
    return { latest, trackingNumber: z.string().optional().parse(data.entity?.cdek_number), state: data.requests?.[0]?.state };
  }
  async invoice(id: string) {
    const r = await this.request('print/orders', { orders: [{ order_uuid: id }], copy_count: 1 });
    if (!z.uuid().safeParse(r.entity?.uuid).success) throw bad();
    return String(r.entity.uuid);
  }
  async pdf(id: string) {
    return this.request('print/orders/' + encodeURIComponent(id) + '.pdf', undefined, true) as Promise<Buffer>;
  }
}
function dimensions({ weight, width, length, height }: Parcel) {
  return { weight, width, length, height };
}
type Order = {
  id: string;
  priceTotal: number;
  items: { listingId: string; price: number; listing: { title: string } }[];
  recipient: Recipient;
  parcel: Parcel;
  origin: Dispatch['origin'];
};
export function orderPayload(o: Order, route: { code: number; tariff: number }, from: string) {
  const a = o.recipient;
  const total = o.items.reduce((s, i) => s + i.price, 0);
  if (!total || !o.priceTotal || o.parcel.weight < o.items.length) throw new BadRequestException('Проверьте вес и стоимость посылки');
  let remaining = o.priceTotal * 100,
    weight = o.parcel.weight;
  const items = o.items.map((i, n) => {
    const last = n === o.items.length - 1;
    const value = last ? remaining : Math.floor((i.price * o.priceTotal * 100) / total);
    const grams = last ? weight : Math.floor(o.parcel.weight / o.items.length);
    remaining -= value;
    weight -= grams;
    return { name: i.listing.title, ware_key: i.listingId, amount: 1, cost: value / 100, weight: grams, payment: { value: 0 } };
  });
  return {
    type: 1,
    number: o.id,
    tariff_code: route.tariff,
    shipment_point: from,
    ...(a.kind === 'POINT'
      ? { delivery_point: a.pointCode }
      : { to_location: { code: route.code, address: a.address, postal_code: a.postalCode || undefined } }),
    sender: { name: o.origin.name, phones: [{ number: o.origin.phone }] },
    recipient: { name: a.name, phones: [{ number: a.phone }] },
    packages: [{ number: '1', ...dimensions(o.parcel), items }],
  };
}
