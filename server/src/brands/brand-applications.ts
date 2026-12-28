import { SPECIALIZATIONS } from '../users/public-name.js';
import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, Injectable, Logger, NotFoundException, Param, ParseUUIDPipe, Post, Query, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { randomUUID } from 'node:crypto';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import { z } from 'zod';
import { AuthUser, CurrentUser } from '../auth/auth.guard.js';
import { background } from '../common/background.js';
import { ZodPipe } from '../common/zod.js';
import { EmailOutbox, emailPrefsOf } from '../mail/mail.module.js';
import { appUrl, esc, notifyGroupOf, render } from '../mail/templates.js';
import { linkButton, TelegramNotifier } from '../telegram/notifier.js';
import { AdminGuard } from '../moderation/moderation.js';
import { reclassifySeller } from '../listings/market.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { photoUrls } from '../media/media.service.js';
import { recordActivity } from '../activity/activity.js';
import { detectDocumentMime, DOCUMENT_EXT, MAX_DOCUMENTS, MAX_DOCUMENT_BYTES, sanitizeFileName } from './documents.js';
import { PrivateUploadsService } from './private-storage.js';

/**
 * «Статус бренда»: a signed-in seller fills the form at /sellers/apply (the brand's details, an email and at least one
 * link to a social network or a site); admins hear about it in Telegram and review it in the admin panel. An approved
 * brand gets the «Бренд» seal on its items and profile; the answer also goes to the email given in the form.
 *
 * The same flow admits a seller who is not a brand (a reseller of original items) to the main catalogue
 * (kind CATALOG): the admin checks the seller and their stock; after approval their items are listed in the catalogue.
 */
const KINDS = ['BRAND', 'CATALOG'] as const;
type Kind = (typeof KINDS)[number];

const LEGAL_FORMS = ['IP', 'LLC', 'SELF_EMPLOYED', 'PERSON'] as const;
const opt = (max: number) => z.string().trim().max(max).nullish().transform((v) => v || null);
/**
 * A link the admin will open: http(s) only (no `javascript:` or `data:`), a bare «site.by/brand» gets https://.
 * Empty fields of the form pass and are dropped.
 */
const link = z
  .string()
  .trim()
  .max(200, 'До 200 символов')
  .transform((v) => (v && !/^[a-z][a-z0-9+.-]*:/i.test(v) ? `https://${v}` : v))
  .pipe(z.union([z.literal(''), z.url({ protocol: /^https?$/, error: 'Проверьте ссылку — нужен адрес сайта или соцсети' })]));

const ApplicationDto = z
  .object({
    kind: z.enum(KINDS).default('BRAND'),
    shopSpecialization: z.enum(SPECIALIZATIONS).nullish(),
    brandName: z.string().trim().min(2, 'Укажите название бренда').max(60),
    legalForm: z.enum(LEGAL_FORMS),
    legalName: opt(120),
    unp: z
      .string()
      .trim()
      .regex(/^\d{9}$/, 'УНП — 9 цифр')
      .nullish()
      .or(z.literal('').transform(() => null)),
    contactName: z.string().trim().min(2, 'Как к вам обращаться').max(80),
    // The answer is mailed here, so it is required.
    email: z.string().trim().pipe(z.email('Проверьте почту — на неё придёт ответ')),
    phone: opt(30),
    telegram: opt(40),
    // How the admin checks that the brand is real: a social network or a site is the one thing that must be there.
    links: z
      .array(link)
      .max(10, 'Не больше 10 ссылок')
      .default([])
      .transform((l) => l.filter(Boolean).slice(0, 5))
      .refine((l) => l.length > 0, 'Укажите соцсеть или сайт — по ним мы проверяем бренд'),
    description: z.string().trim().min(20, 'Расскажите о бренде хотя бы в паре предложений').max(2000),
    /// A photo of the applicant's own uploads (POST /media?for=avatar); checked against the owner in apply().
    logoMediaId: z.uuid('Логотип не найден — загрузите его ещё раз').nullish(),
  })
  .refine((d) => !['IP', 'LLC'].includes(d.legalForm) || d.unp, { message: 'Для ИП и организации нужен УНП', path: ['unp'] });

/** What the form and the admin screen show with an application: its logo URLs and the private documents' names. */
const applicationInclude = {
  logo: { select: { key: true, provider: true } },
  documents: { select: { id: true, originalName: true, mime: true, size: true, createdAt: true }, orderBy: { createdAt: 'asc' as const } },
};

type ApplicationWithMedia = { logo?: { key: string; provider: 'LOCAL' | 'CLOUDINARY' } | null } & Record<string, unknown>;
const serializeApplication = <T extends ApplicationWithMedia>(a: T) => {
  const { logo, ...rest } = a;
  return { ...rest, logo: logo ? photoUrls(logo) : null };
};

@Injectable()
export class BrandApplicationsService {
  private readonly logger = new Logger('BrandApplications');

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly outbox: EmailOutbox,
    private readonly telegram: TelegramNotifier,
    private readonly files: PrivateUploadsService,
  ) {}

  pendingNames() {
    return this.prisma.user.findMany({
      where: { catalogApprovedAt: {not: null}, brandVerifiedAt: null, pendingShopName: {not: null}, deletedAt: null },
      select: {id:true, username:true, shopDisplayName:true, pendingShopName:true},
      orderBy: {id:'asc'},
    });
  }

  async reviewShopName(id: string, name: string, approve: boolean) {
    const result = await this.prisma.user.updateMany({
      where: {id, catalogApprovedAt:{not:null}, brandVerifiedAt:null, pendingShopName:name, deletedAt:null},
      data: {pendingShopName:null, ...(approve ? {shopDisplayName:name} : {})},
    });
    if (!result.count) throw new ConflictException({message:'Название уже изменено или рассмотрено'});
    return {ok:true};
  }

  async mine(userId: string) {
    const [user, last] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { brandVerifiedAt: true, brandName: true, catalogApprovedAt: true, avatarId: true } }),
      this.prisma.brandApplication.findFirst({ where: { userId }, orderBy: { createdAt: 'desc' }, include: applicationInclude }),
    ]);
    return {
      brand: user.brandVerifiedAt ? { name: user.brandName, since: user.brandVerifiedAt } : null,
      /** Admitted to the main catalogue without being a brand. */
      catalog: user.catalogApprovedAt ? { since: user.catalogApprovedAt } : null,
      /** The profile photo the form offers as the default logo. */
      avatarId: user.avatarId,
      application: last ? serializeApplication(last) : null,
    };
  }

  async apply(userId: string, dto: z.infer<typeof ApplicationDto>) {
    const { brand, catalog, application } = await this.mine(userId);
    if (brand) throw new ConflictException({ message: 'У вас уже есть статус бренда' });
    if (dto.kind === 'CATALOG' && catalog) throw new ConflictException({ message: 'Вы уже размещаетесь в основном каталоге' });
    if (application?.status === 'PENDING') throw new ConflictException({ message: 'Заявка уже на рассмотрении' });
    if (dto.logoMediaId) await this.assertOwnPhoto(userId, dto.logoMediaId);
    const created = await this.prisma.brandApplication.create({
      data: { userId, ...dto, logoMediaId: dto.logoMediaId ?? null },
    });
    recordActivity(this.prisma, userId, 'brand_applied', { detail: `${dto.kind === 'CATALOG' ? 'магазин' : 'бренд'}: ${dto.brandName}` });
    background(this.tellAdmins(dto), 'brand-application-telegram');
    return created;
  }

  /** The logo must be a photo this account uploaded itself (nobody attaches another user's media). */
  private async assertOwnPhoto(userId: string, photoId: string) {
    const photo = await this.prisma.photo.findUnique({ where: { id: photoId }, select: { ownerId: true, listingId: true, messageId: true } });
    if (!photo || photo.ownerId !== userId || photo.listingId || photo.messageId) {
      this.logger.warn('brand application: logo rejected (not the applicant\'s upload)');
      throw new BadRequestException({ message: 'Логотип не найден — загрузите его ещё раз', fields: { logo: 'Загрузите логотип ещё раз' } });
    }
  }

  /**
   * Attaches a private document to the account's application that is being reviewed. The type is read from the
   * file's first bytes (PDF/JPG/PNG), the size is capped at 10 MB, at most 3 documents per application.
   */
  async uploadDocument(userId: string, file?: Express.Multer.File, applicationId?: string) {
    if (!file) throw new BadRequestException({ message: 'Файл не получен' });
    const app = await this.prisma.brandApplication.findFirst({
      where: { userId, status: 'PENDING' },
      orderBy: { createdAt: 'desc' },
      select: { id: true, _count: { select: { documents: true } } },
    });
    if (!app || (applicationId && app.id !== applicationId)) throw new ConflictException({ message: 'Документы прикрепляются к анкете на рассмотрении — сначала отправьте анкету' });
    if (app._count.documents >= MAX_DOCUMENTS) throw new ConflictException({ message: `Не больше ${MAX_DOCUMENTS} документов` });
    if (file.size > MAX_DOCUMENT_BYTES) throw new BadRequestException({ message: 'Документ больше 10 МБ' });
    const mime = detectDocumentMime(file.buffer);
    if (!mime) {
      this.logger.warn(`brand application: document rejected by content (${file.size} bytes)`);
      throw new BadRequestException({ message: 'Документ должен быть PDF, JPG или PNG' });
    }
    const storageKey = randomUUID();
    const originalName = sanitizeFileName(file.originalname);
    await this.files.put(storageKey, file.buffer, mime);
    try {
      return await this.prisma.$transaction(async (tx) => {
        // Serialize attachments with each other and the admin decision, without holding a lock during storage I/O.
        const rows = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM "BrandApplication" WHERE id = ${app.id} AND "userId" = ${userId} AND status = 'PENDING' FOR UPDATE`;
        if (!rows.length) throw new ConflictException({ message: 'Анкета уже рассмотрена' });
        const existing = await tx.brandApplicationDocument.findMany({ where: { applicationId: app.id }, select: { originalName: true, size: true } });
        if (existing.length >= MAX_DOCUMENTS) throw new ConflictException({ message: `Не больше ${MAX_DOCUMENTS} документов` });
        if (existing.some((d) => d.originalName === originalName && d.size === file.size)) {
          throw new ConflictException({ message: 'Документ с таким именем и размером уже прикреплён' });
        }
        return tx.brandApplicationDocument.create({
          data: { applicationId: app.id, storageKey, originalName, mime, size: file.size },
          select: { id: true, originalName: true, mime: true, size: true, createdAt: true },
        });
      });
    } catch (e) {
      await this.files.delete(storageKey).catch(() => undefined);
      throw e;
    }
  }

  /** The admin's download: only a document that belongs to this application. */
  async documentForAdmin(applicationId: string, docId: string) {
    const doc = await this.prisma.brandApplicationDocument.findUnique({ where: { id: docId } });
    if (!doc || doc.applicationId !== applicationId) throw new NotFoundException({ message: 'Документ не найден' });
    const buffer = await this.files.get(doc.storageKey);
    return { ...doc, buffer };
  }

  /** A Telegram line to every admin with a linked chat: a brand is waiting to be let in. */
  private async tellAdmins(dto: z.infer<typeof ApplicationDto>) {

    const chats = await this.telegram.adminChats('brand_applied');
    if (!chats.length) return;
    const html = [
      `🏮 <b>Анкета ${dto.kind === 'CATALOG' ? 'магазина' : 'бренда'}</b>`,
      `«${esc(dto.brandName)}» · ${esc(dto.contactName)} · ${esc(dto.email)}`,
      ...dto.links.map((l) => esc(l)),
    ].join('\n');
    const open = linkButton('Открыть', '/admin/brands');
    for (const chatId of chats) await this.telegram.send(chatId, html, open.length ? [open] : []);
  }

  /**
   * The answer to the email given in the form. Skipped only when it is the address the account already gets its
   * notifications at (with moderation letters on): the notification itself carries the answer there.
   */
  private async mailAnswer(a: { userId: string; email: string | null; kind: string; brandName: string }, approve: boolean, note: string | null, name: string) {
    if (!a.email) return;
    const user = await this.prisma.user.findUnique({ where: { id: a.userId }, select: { username: true, notifyEmail: true, emailPrefs: true } });
    if (!user) return;
    const shop = a.kind === 'CATALOG';
    const type = shop ? (approve ? 'catalog_approved' : 'catalog_rejected') : approve ? 'brand_approved' : 'brand_rejected';
    const covered = user.notifyEmail?.toLowerCase() === a.email.toLowerCase() && !emailPrefsOf(user.emailPrefs).notifyOff.includes(notifyGroupOf(type));
    if (covered) return;
    const mail = approve
      ? render({
          subject: shop ? `«${name}» — в основном каталоге ichiba` : `«${name}» — лавка бренда на ichiba открыта`,
          preheader: shop ? 'Ваши вещи теперь в основном каталоге' : 'Печать «Бренд» уже на вашем профиле и вещах',
          title: shop ? 'Магазин допущен в каталог' : 'Статус бренда подтверждён',
          lines: [
            shop
              ? `Анкету «${name}» проверили: ваши вещи теперь показываются в основном каталоге ichiba.`
              : `Анкету «${name}» проверили: у профиля @${user.username} и всех его вещей теперь печать «Бренд».`,
            ...(note ? [`Комментарий: ${note}`] : []),
            'Выставьте первые вещи — или напишите нам, и мы перенесём ассортимент из Telegram-канала или с сайта.',
          ],
          cta: { label: 'Выставить вещь', url: `${appUrl()}/sell` },
        })
      : render({
          subject: `Анкета «${a.brandName}» — нужна доработка`,
          preheader: note ? note.slice(0, 120) : 'Анкету можно поправить и отправить снова',
          title: 'Анкету пока не одобрили',
          lines: [`Мы посмотрели анкету «${a.brandName}» и пока не можем её одобрить.`, ...(note ? [`Причина: ${note}`] : []), 'Поправьте анкету и отправьте снова — проверим ещё раз.'],
          cta: { label: 'Открыть анкету', url: `${appUrl()}/sellers/apply` },
        });
    await this.outbox.enqueue({ to: a.email, ...mail, kind: `${type}_direct`, userId: a.userId });
  }

  async list(status: string) {
    const rows = await this.prisma.brandApplication.findMany({
      where: status === 'all' ? {} : { status },
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: {
        ...applicationInclude,
        user: { select: { id: true, username: true, email: true, createdAt: true, brandVerifiedAt: true, catalogApprovedAt: true, _count: { select: { listings: { where: { status: 'PUBLISHED' } } } } } },
      },
    });
    return rows.map(serializeApplication);
  }

  /**
   * Approve or decline. The answer is final: an application already reviewed can't be reviewed again (a new one is
   * filed instead).
   */
  async review(adminId: string, id: string, approve: boolean, note: string | null, opts: { brandName?: string | null } = {}) {
    const a = await this.prisma.brandApplication.findUnique({ where: { id } });
    if (!a) throw new NotFoundException({ message: 'Заявка не найдена' });
    if (a.status !== 'PENDING') throw new ConflictException({ message: 'Заявка уже рассмотрена' });
    if (!approve && !note) throw new BadRequestException({ message: 'Напишите причину отказа — её увидит пользователь', fields: { note: 'Причина отказа' } });
    const kind = a.kind as Kind;
    const name = opts.brandName?.trim() || a.brandName;
    const discarded = await this.prisma.$transaction(async (tx) => {
      // Guarded: two admins answering at once can't both apply their answer.
      const { count } = await tx.brandApplication.updateMany({ where: { id, status: 'PENDING' }, data: { status: approve ? 'APPROVED' : 'REJECTED', adminNote: note, reviewedAt: new Date() } });
      if (!count) throw new ConflictException({ message: 'Заявка уже рассмотрена' });
      if (approve) {
        const logo = kind === 'BRAND' && a.logoMediaId
          ? await tx.photo.findFirst({ where: { id: a.logoMediaId, ownerId: a.userId, listingId: null, messageId: null }, select: { id: true } })
          : null;
        const user = await tx.user.update({
          where: { id: a.userId },
          data: kind === 'BRAND' ? { brandVerifiedAt: new Date(), brandName: name, ...(logo ? { avatarId: logo.id } : {}) } : { catalogApprovedAt: new Date(), shopDisplayName: name, pendingShopName:null, shopSpecialization: a.shopSpecialization },
          select: { brandVerifiedAt: true, catalogApprovedAt: true },
        });
        // The seller's items follow the rules again; items an admin placed by hand stay where they are.
        await reclassifySeller(tx, a.userId, user);
      }
      await tx.moderationAction.create({
        data: { moderatorId: adminId, targetType: 'USER', targetId: a.userId, action: `${kind === 'BRAND' ? 'brand' : 'catalog'}_${approve ? 'approve' : 'reject'}`, reason: note },
      });
      if (approve) return [];
      return tx.$queryRaw<{ storageKey: string }[]>`DELETE FROM "BrandApplicationDocument" WHERE "applicationId" = ${id} RETURNING "storageKey"`;
    });
    const removed = await Promise.allSettled(discarded.map((d) => this.files.delete(d.storageKey)));
    if (removed.some((r) => r.status === 'rejected')) this.logger.warn('Private document cleanup failed after rejection');
    const type = kind === 'BRAND' ? (approve ? 'brand_approved' : 'brand_rejected') : approve ? 'catalog_approved' : 'catalog_rejected';
    await this.notifications.notify(a.userId, type, { brand: name, note });
    background(this.mailAnswer(a, approve, note, name), 'brand-application-mail');
    return { ok: true };
  }

  /** Takes a status away (e.g. granted by mistake); the seller's automatically placed items follow the rules again. */
  async revoke(adminId: string, userId: string, note: string | null, kind: Kind = 'BRAND') {
    await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: userId },
        data: kind === 'BRAND' ? { brandVerifiedAt: null } : { catalogApprovedAt: null, shopDisplayName: null, pendingShopName:null, shopSpecialization: null },
        select: { brandVerifiedAt: true, catalogApprovedAt: true },
      });
      await reclassifySeller(tx, userId, user);
      await tx.moderationAction.create({ data: { moderatorId: adminId, targetType: 'USER', targetId: userId, action: kind === 'BRAND' ? 'brand_revoke' : 'catalog_revoke', reason: note } });
    });
    return { ok: true };
  }
}

@Controller('brand-application')
export class BrandApplicationsController {
  constructor(private readonly brands: BrandApplicationsService) {}

  @Get()
  mine(@CurrentUser() user: AuthUser) {
    return this.brands.mine(user.id);
  }

  @Post()
  @Throttle({ default: { limit: 5, ttl: 3600_000 } })
  apply(@CurrentUser() user: AuthUser, @Body(new ZodPipe(ApplicationDto)) dto: z.infer<typeof ApplicationDto>) {
    return this.brands.apply(user.id, dto);
  }

  /** A private document (PDF/JPG/PNG, up to 10 MB) for the application that is being reviewed. */
  @Post('documents')
  @Throttle({ default: { limit: 20, ttl: 3600_000 } })
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_DOCUMENT_BYTES + 1, files: 1, fields: 0, parts: 2 } }))
  uploadDocument(@CurrentUser() user: AuthUser, @UploadedFile() file?: Express.Multer.File, @Query('applicationId') applicationId?: string) {
    return this.brands.uploadDocument(user.id, file, applicationId);
  }
}

const ReviewDto = z.object({
  note: z.string().trim().max(1000).nullish().transform((v) => v || null),
  brandName: z.string().trim().max(60).nullish(),
  kind: z.enum(KINDS).optional(),
});

@Controller('admin/brand-applications')
@UseGuards(AdminGuard)
export class AdminBrandApplicationsController {
  constructor(private readonly brands: BrandApplicationsService) {}

  @Get()
  async list(@Query('status') status = 'PENDING') {
    return { items: await this.brands.list(status) };
  }

  @Get('shop-names')
  pendingNames() {
    return this.brands.pendingNames();
  }

  @Post('shop-names/:id')
  @HttpCode(200)
  reviewName(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(z.object({
    name:z.string().min(2).max(60), approve:z.boolean(),
  }))) dto:{name:string; approve:boolean}) {
    return this.brands.reviewShopName(id, dto.name, dto.approve);
  }

  @Post(':id/approve')
  @HttpCode(200)
  approve(@CurrentUser() admin: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(ReviewDto)) dto: z.infer<typeof ReviewDto>) {
    return this.brands.review(admin.id, id, true, dto.note, { brandName: dto.brandName });
  }

  @Post(':id/reject')
  @HttpCode(200)
  reject(@CurrentUser() admin: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(ReviewDto)) dto: z.infer<typeof ReviewDto>) {
    return this.brands.review(admin.id, id, false, dto.note);
  }

  /** Download of a private application document: attachment, never shown in the browser, only for admins. */
  @Get(':id/documents/:docId')
  async downloadDocument(@Param('id', ParseUUIDPipe) id: string, @Param('docId', ParseUUIDPipe) docId: string, @Res() res: Response) {
    const doc = await this.brands.documentForAdmin(id, docId);
    const ext = DOCUMENT_EXT[doc.mime as keyof typeof DOCUMENT_EXT] ?? 'bin';
    res.setHeader('Content-Type', doc.mime);
    res.setHeader('Content-Disposition', `attachment; filename="document.${ext}"; filename*=UTF-8''${encodeURIComponent(doc.originalName)}`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(doc.buffer);
  }

  @Post('users/:userId/revoke')
  @HttpCode(200)
  revoke(@CurrentUser() admin: AuthUser, @Param('userId', ParseUUIDPipe) userId: string, @Body(new ZodPipe(ReviewDto)) dto: z.infer<typeof ReviewDto>) {
    return this.brands.revoke(admin.id, userId, dto.note, dto.kind ?? 'BRAND');
  }
}
