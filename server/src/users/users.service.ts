import { SPECIALIZATIONS } from './public-name.js';
import { profilePhone } from '../common/profile-phone.js';
import { AiEnsemble } from '../ai/ensemble/ensemble.js';
import {
  ForbiddenException, ConflictException, BadRequestException, Body, Controller, Injectable, Get, Query, Patch } from '@nestjs/common';
import { ACTIVE_REQUEST } from '../requests/requests.service.js';
import { z } from 'zod';
import { findContacts } from '../ai/text-rules.js';
import { AuthUser, CurrentUser } from '../auth/auth.guard.js';
import { USERNAME_RE } from '../auth/auth.service.js';
import { CITIES } from '../catalog/catalog.js';
import { ZodPipe } from '../common/zod.js';
import { OffersService } from '../offers/offers.js';
import { ChatService } from '../chat/chat.js';
import { Prisma } from '../generated/prisma/client.js';
import { BundleTiersDto } from '../listings/bundle.js';
import { BodyMeasurementsDto, SizesDto } from '../listings/fit.js';
import { emailPrefsOf } from '../mail/mail.module.js';
import { NOTIFY_GROUPS } from '../mail/templates.js';
import { photoUrls } from '../media/media.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuthorNameDto, SameAsDto } from './same-as.js';
import { botEnabled } from '../telegram/bot-api.js';
import { tgPrefsOf } from '../telegram/texts.js';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly chat: ChatService,
    private readonly ai?: AiEnsemble,
  ) {}

  /** Session payload: profile + header counters (frame 05: 🔔 unread, wardrobe badge for pending sales). */
  async me(userId: string) {
    const now = new Date();
    const [user, unreadNotifications, pendingRequests, pendingOffers, cartCount, unreadMessages, listings, purchases] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: {
          id: true,
          username: true,
          email: true,
          emailVerifiedAt: true,
          phone: true,
          city: true,
          bio: true,
          sizes: true,
          bodyMeasurements: true,
          eripUrl: true, eripTree: true, bundleDiscounts: true, freeShippingFrom: true, deliveryNote: true,
          emailPrefs: true,
          uiPrefs: true,
          notifyEmail: true,
          tgChatId: true,
          tgUsername: true,
          tgLinkedAt: true,
          tgPrefs: true,
          tgSessionVersion: true,
          sessionVersion: true,
          role: true,
          onboardedAt: true,
          createdAt: true,
          brandVerifiedAt: true, displayName: true, shopDisplayName: true, pendingShopName: true, shopSpecialization: true, catalogApprovedAt: true,
          brandName: true,
          authorType: true,
          authorName: true,
          jobTitle: true,
          sameAs: true,
          avatar: { select: { key: true, provider: true } },
        },
      }),
      this.prisma.notification.count({ where: { userId, readAt: null } }),
      this.prisma.buyRequest.count({ where: { sellerId: userId, status: 'PENDING_SELLER' } }),
      // Offers waiting for my answer: incoming as a seller, counter-offers as a buyer.
      this.prisma.offer.count({
        where: { status: 'PENDING', expiresAt: { gt: now }, OR: [{ sellerId: userId, from: 'BUYER' }, { buyerId: userId, from: 'SELLER' }] },
      }),
      this.prisma.cartItem.count({ where: { userId, listing: { status: { in: ['PUBLISHED', 'RESERVED'] } } } }),
      this.chat.unreadCount(userId),
      this.prisma.listing.count({ where: { sellerId: userId, status: { not: 'DELETED' } } }),
      this.prisma.buyRequest.findMany({ where: { buyerId: userId, status: { in: ACTIVE_REQUEST } }, select: { status: true } }),
    ]);
    const { emailVerifiedAt, emailPrefs, avatar, brandVerifiedAt, tgChatId, tgUsername, tgLinkedAt, tgPrefs, tgSessionVersion, sessionVersion, ...profile } = user;
    // A link made before a password reset (or a block) is void: the bot ignores it, so the page shows it unlinked.
    const tgLinked = !!tgChatId && tgSessionVersion === sessionVersion;
    return {
      ...profile,
      chatDecisionAvailable: this.ai?.available ?? false,
      avatar: avatar ? photoUrls(avatar) : null,
      emailVerified: !!emailVerifiedAt,
      emailPrefs: emailPrefsOf(emailPrefs),
      bundleDiscounts: brandVerifiedAt ? profile.bundleDiscounts ?? [] : [],
      unreadNotifications,
      pendingSales: pendingRequests,
      pendingOffers,
      cartCount,
      purchaseIndicator: purchases.some((p) => ['ACCEPTED', 'HANDED_OVER', 'WAITING_PAYMENT'].includes(p.status)) ? 'action' : purchases.length ? 'active' : null,
      unreadMessages,
      /** Has listed anything (drafts included): seller tools in the menu only make sense then. */
      isSeller: listings > 0,
      /** Brand status: the sell form offers the seals («Бренд», «Новинка»…) only then. */
      isBrand: !!brandVerifiedAt,
      /** Notifications in Telegram (settings · Telegram): whether the bot is configured and this account linked. */
      telegram: { available: botEnabled(), linked: tgLinked, username: tgLinked ? tgUsername : null, linkedAt: tgLinked ? tgLinkedAt : null, prefs: tgPrefsOf(tgPrefs) },
    };
  }

  /** A part of the profile and settings (PATCH /users/me; the assistant chat changes settings through it too). */
  async updateMe(userId: string, dto: UpdateMe) {
    const { shopDisplayName, onboarded, foundVia, sizes, bodyMeasurements, bundleDiscounts, emailPrefs, avatarId, uiPrefs, sameAs, eripTree, ...rest } = dto;
    const shopOnly = rest.shopSpecialization !== undefined || shopDisplayName !== undefined;
    const brandOnly = eripTree !== undefined || rest.eripUrl !== undefined || rest.brandName !== undefined || bundleDiscounts !== undefined || rest.freeShippingFrom !== undefined || rest.deliveryNote !== undefined;
    const storedPrefs = uiPrefs !== undefined ? ((await this.prisma.user.findUnique({ where: { id: userId }, select: { uiPrefs: true } }))?.uiPrefs as object | null) ?? {} : undefined;
    // A part of the mail settings (one switch) is merged into what is stored, as the look settings are.
    const storedMail = emailPrefs !== undefined ? emailPrefsOf((await this.prisma.user.findUnique({ where: { id: userId }, select: { emailPrefs: true } }))?.emailPrefs) : undefined;
    if (avatarId) {
      const photo = await this.prisma.photo.findUnique({ where: { id: avatarId }, select: { ownerId: true, listingId: true, messageId: true } });
      if (!photo || photo.ownerId !== userId || photo.listingId || photo.messageId) throw new BadRequestException({ message: 'Это фото нельзя поставить на аватар' });
    }
    const json = (v: unknown) => (v ?? undefined) as Prisma.InputJsonValue | undefined;
    // A phone that moves is a phone nobody has confirmed yet.
    const phoneChange = rest.phone !== undefined ? { phone: rest.phone || null, phoneVerifiedAt: null } : {};
    try {
      await this.prisma.user.update({
        where: { id: userId, ...(shopOnly ? { catalogApprovedAt: { not: null }, brandVerifiedAt: null } : {}), ...(brandOnly ? { brandVerifiedAt: { not: null } } : {}) },
        data: {
          ...rest,
          ...(shopDisplayName !== undefined ? {pendingShopName: shopDisplayName} : {}),
          eripTree: eripTree === null ? Prisma.DbNull : eripTree,
          ...phoneChange,
          ...(sizes !== undefined ? { sizes: json(sizes) } : {}),
          ...(bodyMeasurements !== undefined ? { bodyMeasurements: json(bodyMeasurements) } : {}),
          ...(bundleDiscounts !== undefined ? { bundleDiscounts: [...bundleDiscounts].sort((a, b) => a.minItems - b.minItems) } : {}),
          ...(emailPrefs !== undefined ? { emailPrefs: { ...storedMail, ...emailPrefs } } : {}),
          ...(uiPrefs !== undefined ? { uiPrefs: { ...storedPrefs, ...uiPrefs } } : {}),
          ...(onboarded ? { onboardedAt: new Date() } : {}),
          ...(foundVia !== undefined ? { foundVia } : {}),
          // The sameAs list is not nullable in the database: an emptied list is an empty array, not null.
          ...(sameAs !== undefined ? { sameAs: sameAs ?? [] } : {}),
          ...(avatarId !== undefined ? { avatarId } : {}),
        },
      });
    } catch (e) {
      if (shopOnly && e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2025') throw new ForbiddenException({message: 'Только для магазинов'});
      if (brandOnly && e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2025') {
        throw new ForbiddenException({ message: 'Настройка доступна только подтверждённому бренду' });
      }
      // The number or the nickname belongs to another account (unique columns): say so instead of a 500.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const target = String((e.meta as { target?: unknown } | undefined)?.target ?? '');
        if (target.includes('username')) throw new ConflictException({ message: '@' + rest.username + ' занят', fields: { username: 'Ник занят' } });
        throw new ConflictException({ message: 'Этот номер уже привязан к другому аккаунту', fields: { phone: 'Номер занят' } });
      }
      throw e;
    }
    return this.me(userId);
  }
}

export const UpdateMeDto = z.object({
  displayName: z.string().trim().max(50).regex(/^[^<>\x00-\x1f\x7f]*$/u).refine(v => !findContacts(v).length, 'Укажите имя без контактов и ссылок').nullish().transform(v => v === '' ? null : v),
  shopSpecialization: z.enum(SPECIALIZATIONS).nullish(),
  shopDisplayName: z.string().trim().min(2).max(60).regex(/^[^<>\x00-\x1f\x7f]+$/u).refine(v => !findContacts(v).length, 'Укажите имя без контактов и ссылок').optional(),
  brandName: z.string().trim().min(2, 'Название — минимум 2 символа').max(60).optional(),
  /** The nickname, changed on the wardrobe page itself; the old /u/… address stops working. */
  username: z.string().trim().toLowerCase().regex(USERNAME_RE, 'Латиница, цифры и _, от 3 до 24 символов').optional(),
  city: z.enum(CITIES as [string, ...string[]]).nullish(),
  bio: z
    .string()
    .trim()
    .max(160, 'До 160 символов')
    // The profile is not a way around the deal: buyers write in the chat here, and contacts open up once a deal is on.
    .refine((v) => !findContacts(v).length, 'Контакты и ссылки в профиле запрещены — покупатели напишут вам в чат ichiba')
    .nullish(),
  phone: profilePhone.nullish(),
  sizes: SizesDto.nullish(),
  bodyMeasurements: BodyMeasurementsDto.nullish(),
  bundleDiscounts: BundleTiersDto.optional(),
  freeShippingFrom: z.number().int().min(1).max(1000000).nullable().optional(),
  eripTree: z.object({
    bank: z.string().trim().min(2).max(70).regex(/^[\p{L}\d .«»"()–-]+$/u, 'Проверьте название банка'),
    service: z.string().trim().min(2).max(100).regex(/^[\p{L}\d .,«»"()№/–-]+$/u, 'Проверьте название услуги').refine(v => v.replaceAll('/', '').trim().length > 1, 'Укажите услугу ЕРИП'),
    account: z.string().trim().min(1).max(64).regex(/^[\p{L}\d +()._№/–-]+$/u, 'Проверьте реквизиты'),
  }).strict().nullable().optional(),
  eripUrl: z.string().trim().max(900).refine(v => {
    try {
      const u = new URL(v);
      return u.origin === 'https://pay.raschet.by' && !u.username && !u.password && !u.hash &&
        u.pathname === '/' && u.search.length > 1 && !/[\s\\]/.test(v);
    } catch { return false; }
  }, 'Вставьте полную платёжную ссылку https://pay.raschet.by/?…').nullable().optional(),
  deliveryNote: z.string().trim().max(120).nullable().optional(),
  emailPrefs: z.object({ deals: z.boolean().optional(), notifyOff: z.array(z.enum(NOTIFY_GROUPS)).max(NOTIFY_GROUPS.length).optional() }).strict().optional(),
  /** A part of the look settings (client lib/prefs.ts): merged into what is stored. */
  uiPrefs: z
    .object({
      cardStyle: z.enum(['minimal', 'detailed']).optional(),
      theme: z.enum(['system', 'light', 'dark']).optional(),
      assistantPinned: z.boolean().optional(),
      /** The currency prices are displayed in; BYN (omitted) means no conversion (rates/rates.ts RATE_CODES). */
      currency: z.enum(['USD', 'EUR', 'RUB', 'PLN', 'UAH', 'GBP', 'CNY', 'KZT']).optional(),
      /** Extra currencies on a price tag's peek (client PriceConvert): codes shown beside the main price. */
      peekCurrencies: z.array(z.enum(['USD', 'EUR', 'RUB', 'PLN', 'UAH', 'GBP', 'CNY', 'KZT'])).max(8).optional(),
      /** What the wardrobe profile hides from other visitors (each — show by default). */
      hideListingsCount: z.boolean().optional(),
      hideSoldCount: z.boolean().optional(),
      hideFollowers: z.boolean().optional(),
      hideRegistrationDate: z.boolean().optional(),
    })
    .strict()
    .optional(),
  onboarded: z.boolean().optional(),
  /** Ключ варианта «где вы нас нашли» из онбординга (welcome): SOCIAL | SEARCH | FRIENDS | ADS | MARKET | STREET. */
  foundVia: z.enum(['SOCIAL', 'SEARCH', 'FRIENDS', 'ADS', 'MARKET', 'STREET']).nullish(),
  /** The journal's author card («Автор» step in /journal/write): the type, the name, a job line, sameAs profile links. */
  authorType: z.enum(['PERSON', 'ORGANIZATION']).optional(),
  authorName: AuthorNameDto,
  jobTitle: z.string().trim().max(60, 'До 60 символов').nullish(),
  sameAs: SameAsDto,
  /** One of the user's own uploaded photos (?for=avatar), or null to remove it. */
  avatarId: z.uuid().nullish(),
});

export type UpdateMe = z.infer<typeof UpdateMeDto>;

@Controller('users')
export class UsersController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly offers: OffersService,
  ) {}

  @Get('me/pocket')
  async pocket(@CurrentUser() user: AuthUser) {
    const sellerId = user.id;
    const since = new Date(Date.now() - 7 * 86400000);
    const [stock, followers, sales, handover, favorites, following, weeklyLikes, draft, purchases] = await Promise.all([
      this.prisma.listing.groupBy({by:['status'], where:{sellerId,status:{in:['PUBLISHED','DRAFT','RESERVED']}}, _count:true}),
      this.prisma.follow.count({where:{sellerId, createdAt:{gte:since}}}),
      this.prisma.buyRequest.count({where:{sellerId,status:'COMPLETED',completedAt:{gte:since}}}),
      this.prisma.buyRequest.count({where:{sellerId,status:'WAITING_HANDOVER'}}),
      this.prisma.favorite.count({where:{userId:sellerId,listing:{status:'PUBLISHED'}}}),
      this.prisma.follow.count({where:{followerId:sellerId}}),
      this.prisma.favorite.count({where:{listing:{sellerId,status:{not:'DELETED'}},createdAt:{gte:since}}}),
      this.prisma.listing.findFirst({where:{sellerId,status:'DRAFT',scheduledAt:null},orderBy:{updatedAt:'desc'},select:{id:true,title:true}}),
      this.prisma.buyRequest.findMany({where:{buyerId:sellerId,status:{in:['PENDING_SELLER','ACCEPTED','COUNTER_OFFERED','WAITING_PAYMENT','WAITING_HANDOVER','HANDED_OVER','IN_TRANSIT','RECEIVED','DISPUTED']}},
        orderBy:{createdAt:'desc'},take:3,select:{id:true,number:true,status:true,seller:{select:{username:true}}}}),
    ]);
    return {stock:Object.fromEntries(stock.map(r=>[r.status,r._count])),followers,sales,handover,favorites,following,weeklyLikes,draft,purchases};
  }

  @Get('me/seller-dashboard')
  async dashboard(@CurrentUser() user: AuthUser,
    @Query('section', new ZodPipe(z.enum(['summary','chats','offers','requests','likes']).default('summary'))) section: string,
    @Query('page', new ZodPipe(z.coerce.number().int().min(1).max(100000).default(1))) page: number,
  ) {
    const sellerId = user.id;
    const skip = (page - 1) * 30;
    const recent = new Date(Date.now() - 28 * 86400000);
    const likes = { listing: { sellerId, status: { not: 'DELETED' as const } }, createdAt: { gte: recent } };
    const requests = { sellerId, status: 'PENDING_SELLER' as const };
    const chats = Prisma.sql`FROM "Thread" t
      JOIN LATERAL (SELECT "senderId", "createdAt" FROM "Message"
        WHERE "threadId"=t.id AND "deletedAt" IS NULL ORDER BY "createdAt" DESC, id DESC LIMIT 1) m ON true
      JOIN "Listing" l ON l.id=t."listingId" JOIN "User" u ON u.id=t."buyerId"
      WHERE t."sellerId"=${sellerId} AND m."senderId"<>${sellerId}
        AND (t."sellerReadAt" IS NULL OR t."sellerReadAt"<m."createdAt")`;
    if (section === 'summary') {
      const [unread, offers, pending, favorites] = await Promise.all([
        this.prisma.$queryRaw<{n:number}[]>`SELECT count(*)::int n ${chats}`,
        this.prisma.offer.count({ where: { sellerId, status:'PENDING', from:'BUYER', expiresAt:{gt:new Date()} } }),
        this.prisma.buyRequest.count({ where: requests }), this.prisma.favorite.aggregate({where:likes,_count:true,_max:{createdAt:true}}),
      ]);
      return { chats:unread[0].n, offers, requests:pending, likes:favorites._count, latestLike:favorites._max.createdAt?.getTime() ?? 0 };
    }
    if (section === 'offers') return this.offers.list(sellerId, 'seller', true, { skip, take:30 });
    if (section === 'chats') {
      const rows = await this.prisma.$queryRaw<{id:string; title:string; subtitle:string}[]>`
        SELECT t.id,l.title,u.username AS subtitle ${chats} ORDER BY m."createdAt" DESC,t.id LIMIT 31 OFFSET ${skip}`;
      return { items:rows.slice(0,30), hasMore:rows.length>30 };
    }
    if (section === 'requests') {
      const rows = await this.prisma.buyRequest.findMany({ where:requests, skip, take:31,
        orderBy:[{createdAt:'asc'},{id:'asc'}], select:{id:true,number:true,buyer:{select:{username:true}}} });
      return { items:rows.slice(0,30).map(r=>({id:r.id,title:'Заявка № '+r.number,subtitle:r.buyer.username})), hasMore:rows.length>30 };
    }
    const rows = await this.prisma.$queryRaw<{id:string; title:string; count:number}[]>`
      SELECT l.id,l.title,count(*)::int AS count FROM "Favorite" f JOIN "Listing" l ON l.id=f."listingId"
      WHERE l."sellerId"=${sellerId} AND l.status<>'DELETED' AND f."createdAt">=${recent}
      GROUP BY l.id ORDER BY count DESC,l.id LIMIT 31 OFFSET ${skip}`;
    return { items:rows.slice(0,30), hasMore:rows.length>30 };
  }

  @Patch('me')
  update(@CurrentUser() user: AuthUser, @Body(new ZodPipe(UpdateMeDto)) dto: UpdateMe) {
    return this.users.updateMe(user.id, dto);
  }
}
