import { ActivityInterceptor } from './activity/activity.interceptor.js';
import { ActivityLogService } from './activity/activity-log.service.js';
import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AiController } from './ai/ai.controller.js';
import { AiService } from './ai/ai.service.js';
import { ChatGuard } from './ai/chat-guard.js';
import { AiEnsemble } from './ai/ensemble/ensemble.js';
import { ListingModerator } from './ai/moderation.js';
import { NegotiationAdvisor } from './ai/negotiation.js';
import { PhotoChecker } from './ai/photo-check.js';
import { ImageEmbedders } from './ai/embeddings.js';
import { PhotoIndex } from './ai/photo-index.js';
import { PhotoSearch } from './ai/photo-search.js';
import { PriceAdvisor } from './ai/price.js';
import { SearchParser } from './ai/search-parse.js';
import { ProductReviewsController, ReviewAdminController } from './reviews/product-reviews.js';
import { ReviewJobs } from './reviews/jobs.js';
import { LocalReviewStorage,ReviewStorage } from './reviews/storage.js';
import { ReviewsController, ReviewsService } from './reviews/reviews.js';
import { StatsController, StatsService } from './stats/stats.js';
import { AuctionsController, AuctionsService } from './auctions/auctions.js';
import { AuthController } from './auth/auth.controller.js';
import { CartController } from './cart/cart.js';
import { ShopAssistant, ShopAssistantController } from './chat/shop-assistant.js';
import { ChatController, ChatService } from './chat/chat.js';
import { CollectionsController } from './collections/collections.js';
import { EventsModule } from './events/events.js';
import { inProcessSchedulerEnabled, LazyMaintenanceMiddleware, lazyMaintenanceEnabled, MaintenanceController, MaintenanceService } from './maintenance/maintenance.js';
import { RedisModule, RedisService, RedisThrottlerStorage } from './redis/redis.js';
import { MailModule } from './mail/mail.module.js';
import { FollowingController } from './follows/following.js';
import { AdminDataController } from './moderation/admin-data.js';
import { RatesController, RatesService } from './rates/rates.js';
import { LooksController, LooksService } from './looks/looks.js';
import { AdminController, AdminGuard, ReportsController } from './moderation/moderation.js';
import { OffersController, OffersService } from './offers/offers.js';
import { SwipeController } from './swipe/swipe.js';
import { AuthGuard } from './auth/auth.guard.js';
import { AuthService } from './auth/auth.service.js';
import { CodeSenderService } from './auth/code-sender.service.js';
import { PrivacyController, PrivacyService } from './privacy/privacy.js';
import { FavoritesController } from './favorites/favorites.controller.js';
import { FollowsController } from './follows/follows.controller.js';
import { BrandsController } from './catalog/brands.controller.js';
import { ListingsController } from './listings/listings.controller.js';
import { ListingsService } from './listings/listings.service.js';
import { MediaController } from './media/media.controller.js';
import { MediaService } from './media/media.service.js';
import { NotificationsModule } from './notifications/notifications.service.js';
import { PrismaModule } from './prisma/prisma.service.js';
import { RecommendationsService } from './recommendations/recommendations.service.js';
import { AdminDisputesController, DisputesService } from './requests/disputes.js';
import { CarriersController } from './shipping/carriers.controller.js';
import { DeliveryController, DeliveryOperations } from './shipping/operations.js';
import { ShippingController } from './shipping/shipping.controller.js';
import { ChatDecisionController } from './requests/chat-decision.js';
import { StockController } from './stats/stock.js';
import { DemandController } from "./stats/demand.js";
import { ClosetController } from './requests/closet.js';
import { RequestsController } from './requests/requests.controller.js';
import { RequestsService } from './requests/requests.service.js';
import { UsersController, UsersService } from './users/users.service.js';
import { NotifyEmailController } from './users/notify-email.js';
import { TgPostParser } from './tg/parse.js';
import { AdminBrandApplicationsController, BrandApplicationsController, BrandApplicationsService } from './brands/brand-applications.js';
import { PrivateUploadsService } from './brands/private-storage.js';
import { AdminComplaintsController, ComplaintsController, ComplaintsService } from './complaints/complaints.js';
import { AdminJournalController, JournalController, JournalService } from './journal/journal.js';
import { MediaBackupService } from './backup/media-backup.js';
import { TgImportService } from './tg/tg-import.service.js';
import { HandListingsService } from './listings/hand-listings.js';
import { ShopImportService } from './shops/shop-import.service.js';
import { TelegramBotService, TelegramController } from './telegram/telegram.js';
import { AdminBotController, AdminBotService } from './telegram/admin/admin-bot.js';
import { AdminLogNotifier } from './telegram/admin/log-notifier.js';
import { TelegramInterest } from './telegram/interest.js';
import { SeoController, SeoService } from './seo/seo.service.js';
import { SeoWriter } from './seo/seo-writer.js';
import { LandingController, LandingService } from './seo/landing.service.js';
import { AdminActivityController } from './activity/admin-activity.controller.js';
import { SellerCatalogController } from './listings/seller-catalog.controller.js';
import { AdminImportsController } from './listings/admin-imports.controller.js';
import { AssistantController } from './assistant/assistant.controller.js';
import { AssistantService } from './assistant/assistant.service.js';

/** A platform edge that sets X-Real-IP sits in front (see main.ts for the trusted hops). */
const BEHIND_EDGE = !!(process.env.TRUST_PROXY || process.env.RAILWAY_ENVIRONMENT || process.env.VERCEL);

/** Single monolith (frame 28: no microservices); modules are grouped by controller/service pairs. */
@Module({
  imports: [
    PrismaModule,
    RedisModule,
    EventsModule,
    MailModule,
    NotificationsModule,
    // Serverless hosts have no timers: the same jobs run from /cron/tick instead (see maintenance.ts).
    ...(inProcessSchedulerEnabled() ? [ScheduleModule.forRoot()] : []),
    ThrottlerModule.forRootAsync({
      inject: [RedisService],
      useFactory: (redis: RedisService) => ({
        throttlers: [{ ttl: 60_000, limit: 300 }],
        // Signed-in visitors are counted per account, guests per address (the guard runs after AuthGuard, see providers).
        // Behind a trusted edge the address is its X-Real-IP (Railway's edge overwrites a client's copy; measured),
        // which also survives the Next.js rewrite; elsewhere req.ip as Express resolves it with `trust proxy`.
        getTracker: (req: Record<string, unknown>) => {
          const user = req.user as { id?: string } | undefined;
          const realIp = BEHIND_EDGE ? ((req.headers as Record<string, string | undefined>)['x-real-ip'] ?? '').split(',')[0].trim() : '';
          return user?.id ?? (realIp || (req.ip as string | undefined) || 'unknown');
        },
        // Shared counters across instances when Redis is configured; in-memory otherwise.
        storage: redis.client ? new RedisThrottlerStorage(redis.client) : undefined,
      }),
    }),
    JwtModule.register({ global: true, secret: process.env.JWT_SECRET, signOptions: { expiresIn: '30d' } }),
  ],
  controllers: [
    AuthController,
    UsersController,
    NotifyEmailController,
    MediaController,
    AiController,
    ListingsController,
    BrandsController,
    FavoritesController,
    FollowsController,
    CarriersController,
    DeliveryController,
    ShippingController,
    StockController,
    DemandController,
    ClosetController,
    RequestsController,
    ChatDecisionController,
    AdminDisputesController,
    OffersController,
    AuctionsController,
    CartController,
    ChatController,
    ShopAssistantController,
    SwipeController,
    CollectionsController,
    FollowingController,
    ReportsController,
    AdminController,
    AdminDataController,
    AdminActivityController,
    SellerCatalogController,
    AdminImportsController,
    RatesController,
    LooksController,
    ProductReviewsController, ReviewAdminController,
    ReviewsController,
    StatsController,
    PrivacyController,
    MaintenanceController,
    BrandApplicationsController,
    AdminBrandApplicationsController,
    ComplaintsController,
    AdminComplaintsController,
    JournalController,
    AdminJournalController,
    TelegramController,
    AdminBotController,
    SeoController,
    LandingController,
    AssistantController,
  ],
  providers: [
    AuthService,
    CodeSenderService,
    PrivacyService,
    UsersService,
    MediaService,
    AiEnsemble,
    AiService,
    PriceAdvisor,
    PhotoChecker,
    ImageEmbedders,
    PhotoIndex,
    PhotoSearch,
    ListingModerator,
    NegotiationAdvisor,
    SearchParser,
    ChatGuard,
    StatsService,
    {provide:ReviewStorage,useClass:LocalReviewStorage}, ReviewJobs,
    ReviewsService,
    ListingsService,
    TgPostParser,
    TgImportService,
    ShopImportService,
    HandListingsService,
    BrandApplicationsService,
    PrivateUploadsService,
    ComplaintsService,
    JournalService,
    MediaBackupService,
    RecommendationsService,
    DeliveryOperations,
    RequestsService,
    DisputesService,
    OffersService,
    AuctionsService,
    ChatService,
    ShopAssistant,
    AdminGuard,
    MaintenanceService,
    RatesService,
    LooksService,
    TelegramBotService,
    AdminBotService,
    AdminLogNotifier,
    ActivityLogService,
    { provide: APP_INTERCEPTOR, useClass: ActivityInterceptor },
    TelegramInterest,
    SeoWriter,
    SeoService,
    LandingService,
    AssistantService,
    // Order matters: the session is read first so the rate limit can key on the account.
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    if (lazyMaintenanceEnabled()) consumer.apply(LazyMaintenanceMiddleware).exclude('cron/tick', 'health').forRoutes('*path');
  }
}
