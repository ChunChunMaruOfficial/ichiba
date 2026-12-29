import type { PhotoUrls } from "./api";

export type ListingStatus = "DRAFT" | "PUBLISHED" | "RESERVED" | "SOLD" | "HIDDEN" | "BLOCKED" | "DELETED";
export type Condition = "NEW_WITH_TAGS" | "LIKE_NEW" | "GOOD" | "VISIBLE_WEAR";
export type DeliveryMethod = "IN_PERSON" | "PICKUP" | "DELIVERY";
/** OTHER only on imported items with an unknown size («Уточняйте»); sellers pick from the grids. */
export type SizeSystem = "ALPHA" | "RU" | "SHOE_EU" | "JEANS_W" | "OTHER";
/** "Для кого"; null (or a legacy UNISEX) means the item fits anyone. */
export type Gender = "FEMALE" | "MALE";
export type MeasurementKey = "shoulders" | "chest" | "waist" | "hips" | "length" | "sleeve" | "inseam" | "foot_length";

/** Коды валют отображения цен (lib/money.ts): BYN — базовая, остальные по курсу НБ РБ. */
export type CurrencyCode = "BYN" | "USD" | "EUR" | "RUB" | "PLN" | "UAH" | "GBP" | "CNY" | "KZT";

export interface VideoView {
  id: string;
  url: string;
  mime: string;
  poster: string;
  width: number;
  height: number;
  durationMs: number;
}
export type RequestStatus =
  | "CREATED"
  | "PENDING_SELLER"
  | "ACCEPTED"
  | "DECLINED"
  | "COUNTER_OFFERED"
  | "WAITING_PAYMENT"
  | "WAITING_HANDOVER"
  | "HANDED_OVER"
  | "IN_TRANSIT"
  | "RECEIVED"
  | "COMPLETED"
  | "CANCELLED"
  | "DISPUTED";

/** How the site looks for this person; absent keys mean the default (lib/prefs.ts). */
export interface UiPrefs {
  cardStyle?: "minimal" | "detailed";
  theme?: "system" | "light" | "dark";
  /** The «Ichiba» assistant chat stays on top of the list of chats (the default) or takes its place by time. */
  assistantPinned?: boolean;
  /** The currency prices are shown in; BYN (absent) means no conversion (lib/money.ts CURRENCIES). */
  currency?: CurrencyCode;
  /** Валюты в веере ценника (кроме основной): пусто — ценник один, без подсказок. */
  peekCurrencies?: CurrencyCode[];
  /** Что скрывать в профиле от чужих глаз (каждое — показывать по умолчанию). */
  hideListingsCount?: boolean;
  hideSoldCount?: boolean;
  hideFollowers?: boolean;
  hideRegistrationDate?: boolean;
}

/** A button under a message of the «Ichiba» assistant: `press` goes back to the server, `link` opens a page. */
export interface AssistantButton {
  id: string;
  label: string;
  kind: "press" | "link";
  path?: string;
}

export interface AssistantMessage {
  id: string;
  fromBot: boolean;
  body: string;
  buttons: AssistantButton[][] | null;
  createdAt: string;
}

/** The assistant's row in the list of chats. */
export interface AssistantSummary {
  lastMessage: string;
  fromBot: boolean;
  lastMessageAt: string;
  unread: boolean;
}

/** The groups of mailed notifications, each switched on or off on its own (server: mail/templates NOTIFY_GROUPS). */
export type NotifyGroup = "requests" | "offers" | "auctions" | "reviews" | "disputes" | "moderation";

export interface Me {
  eripTree?: EripTree | null;
  eripUrl?: string | null;
  id: string;
  username: string;
  avatar?: PhotoUrls | null;
  email: string | null;
  phone: string | null;
  city: string | null;
  bio: string | null;
  role: "USER" | "ADMIN";
  onboardedAt: string | null;
  createdAt: string;
  emailVerified: boolean;
  /** `notifyOff`: groups of notifications not copied to the bound address (settings → «Уведомления на почту»). */
  emailPrefs: { deals: boolean; notifyOff?: NotifyGroup[] };
  uiPrefs: UiPrefs | null;
  chatDecisionAvailable?: boolean;
  /** Confirmed address for notification emails (settings → «Уведомления на почту»); null = site only. */
  notifyEmail: string | null;
  /** Notifications in Telegram (settings → Telegram). */
  telegram?: { available: boolean; linked: boolean; username: string | null; linkedAt: string | null; prefs: TelegramPrefs };
  sizes: PreferredSizes | null;
  bodyMeasurements: BodyMeasurements | null;
  bundleDiscounts: BundleTier[];
  deliveryNote?: string | null;
  freeShippingFrom?: number | null;
  unreadNotifications: number;
  pendingSales: number;
  pendingOffers: number;
  cartCount: number;
  purchaseIndicator?: "active" | "action" | null;
  unreadMessages: number;
  /** Has listed anything: seller tools are shown only then. */
  isSeller: boolean;
  /** Brand status: the sell form offers the seals then. */
  isBrand?: boolean;
  /** The brand's public name, when this account is a verified brand (the author card shows it instead of @nick). */
  brandName?: string | null;
  displayName?: string | null;
  shopDisplayName?: string | null;
  pendingShopName?: string | null;
  shopSpecialization?: string | null;
  catalogApprovedAt?: string | null;
  /** The journal's author card: the JSON-LD kind, the display name, a line under the name, whitelisted profile links. */
  authorType: "PERSON" | "ORGANIZATION";
  authorName: string | null;
  jobTitle: string | null;
  sameAs: string[];
}

/** Groups the Telegram bot sends; all on until switched off. */
export interface TelegramPrefs {
  deals: boolean;
  offers: boolean;
  auctions: boolean;
  chat: boolean;
  /** Someone saved an item, put it in a cart or followed the shop (anonymous, at most hourly per item). */
  interest: boolean;
  /** The evening summary of the day. */
  digest: boolean;
  favorites: boolean;
  account: boolean;
}

export interface PreferredSizes {
  clothing?: string[];
  shoes?: string[];
  jeans?: string[];
}

export interface BodyMeasurements {
  height?: number | null;
  chest?: number | null;
  waist?: number | null;
  hips?: number | null;
  footLength?: number | null;
}

/** The part of the profile measurements a made-to-measure order carries. */
export type TailorMeasurements = Pick<BodyMeasurements, "height" | "chest" | "waist" | "hips">;

export interface BundleTier {
  minItems: number;
  percent: number;
}

export interface FitHint {
  verdict: "good" | "snug" | "loose" | "small" | "large";
  title: string;
  details: string[];
  basis: "measurements" | "size";
}

export interface Cover {
  width: number;
  height: number;
  urls: PhotoUrls;
}

export interface Card {
  favoritesCount?: number;
  previews?: string[];
  id: string;
  /** URL words after the id (lib/item-path.ts). */
  article?: string;
  slug?: string;
  title: string;
  price: number | null;
  /** «Цена договорная»: no price, bought through an offer or a chat. */
  priceNegotiable?: boolean;
  /** «Несколько размеров»: a size is picked on the item page. */
  sizeSystem?: SizeSystem | null;
  cartSizes?: string[];
  deliveryOptions?: DeliveryMethod[];
  stockSizes?: string[];
  multiSize?: boolean;
  /** «Новое»: с биркой (true) или без (false). */
  multipleItems?: boolean;
  stockQuantity?: number | null;
  hasTags?: boolean | null;
  previousPrice: number | null;
  originalPrice?: number | null;
  hasVideo?: boolean;
  scheduledAt?: string | null;
  size: string | null;
  condition: Condition | null;
  brand: string | null;
  category: string | null;
  subcategory?: string | null;
  status: ListingStatus;
  cover: Cover | null;
  /** `brand`: a «Бренд» seller's name, shown instead of the nickname (missing from an older server). */
  seller: { id: string; displayName?: string | null; username: string; brand?: string | null };
  isFavorite: boolean;
  /** The seller has the «Бренд» status. */
  isBrand?: boolean;
  /** Seals the brand chose for the item: brand, new, hit, original. */
  labels?: Array<"brand" | "new" | "hit" | "original">;
  publishedAt: string | null;
  saleType?: "FIXED" | "AUCTION";
  auction?: { endsAt: string; currentBid: number | null; startPrice: number; bidsCount: number } | null;
  /**
   * The owner's own wardrobe only: views, ♡, contacts (wrote, offered a price, asked to buy), photos, and the days
   * since publication (null for a draft).
   */
  stats?: { views: number; favorites: number; contacts: number; photos: number; days: number | null } | null;
}

export interface AuctionView {
  id: string;
  status: "ACTIVE" | "SOLD" | "NO_SALE" | "CANCELLED";
  startPrice: number;
  step: number;
  currentBid: number | null;
  minBid: number;
  bidsCount: number;
  bidders: number;
  endsAt: string;
  extendedTimes: number;
  reserveSet: boolean;
  reserveMet: boolean;
  reservePrice: number | null;
  leaderIsMe: boolean;
  myMaxBid: number | null;
  myAutoMax: number | null;
  buyNowPrice: number | null;
  buyNowAvailable: boolean;
  boughtOut: boolean;
  winnerIsMe: boolean;
  requestId: string | null;
  bids: Array<{ bidder: string; amount: number; at: string; mine: boolean; auto: boolean; buyNow: boolean }>;
}

export interface Photo {
  id: string;
  width: number;
  height: number;
  isCover: boolean;
  isDefect: boolean;
  order: number;
  urls: PhotoUrls;
}

export interface SellerSummary {
  displayName?: string | null;
  isShop?: boolean;
  shopSpecialization?: string | null;
  eripAvailable?: boolean;
  id: string;
  username: string;
  /** «Бренд» status: the brand's name, or null. */
  brand?: string | null;
  city: string | null;
  bio: string | null;
  createdAt: string;
  activeCount: number;
  soldCount: number;
  followers: number;
  following: number;
  completedDeals: number;
  isFollowing: boolean;
  rating: { avg: number; count: number } | null;
  bundleDiscounts: BundleTier[];
  deliveryNote?: string | null;
  freeShippingFrom?: number | null;
  /** The catalogue mirrors the brand's own shop («site») or Telegram channel and was read within a day. */
  sync?: { from: "site" | "telegram"; at: string } | null;
  avatar?: PhotoUrls | null;
}

/** «Образ»: an outfit a seller put together from their own items. */
export interface Look {
  isCollection?: boolean;
  id: string;
  title: string;
  createdAt: string;
  isOwner: boolean;
  items: Card[];
  total: number;
  available: number;
  owner?: { username: string; avatar: PhotoUrls | null };
}

export interface AiAttr {
  value: unknown;
  confidence: number;
  accepted_by_user: boolean;
  edited_by_user: boolean;
}

export type ListingLabel = "brand" | "new" | "hit" | "original";

export interface ListingSeo {
  /** <title> without the site name. */
  title: string;
  description: string;
  /** The item as people search for it: the product name in structured data and the photos' alt text. */
  name: string;
  slug: string;
  /** Russian spelling of a Latin brand («Кархарт»). */
  brandRu: string | null;
  /** The brand the snippet names: the field, or one the seller wrote in the title. */
  brand: string | null;
  /** The colour's name: «Чёрный». */
  color: string | null;
}

export interface ListingDetail {
  id: string;
  /** URL words after the id (lib/item-path.ts). */
  article?: string;
  slug?: string;
  /** Search snippet built by the API from the listing's facts and the seller's text (server/src/seo). */
  seo?: ListingSeo;
  soldAt?: string | null;
  status: ListingStatus;
  title: string;
  /** Seals the brand chose for the item. */
  labels?: ListingLabel[];
  /** «Пошив по меркам»: the brand sews this model to the buyer's measurements, in `days` when stated. */
  madeToMeasure?: { days: number | null } | null;
  /** Section the item is shown in: brands = the main catalogue, resale = «Вторичка». */
  market?: "brands" | "resale";
  price: number | null;
  /** «Цена договорная»: no price, bought through an offer or a chat. */
  priceNegotiable?: boolean;
  previousPrice: number | null;
  originalPrice: number | null;
  category: string | null;
  categoryLabel: string | null;
  subcategory: string | null;
  subcategoryLabel: string | null;
  sizeSystem: SizeSystem | null;
  size: string | null;
  condition: Condition | null;
  /** «Новое»: с биркой (true) или без (false). */
  multipleItems?: boolean;
  stockQuantity?: number | null;
  hasTags?: boolean | null;
  defectsPresent: boolean | null;
  defectsDescription: string | null;
  brand: string | null;
  color: string | null;
  season?: string | null;
  material: string | null;
  measurements: Partial<Record<MeasurementKey, number | null>> | null;
  description: string | null;
  descriptionByAi: boolean;
  city: string | null;
  deliveryOptions: DeliveryMethod[];
  acceptsOffers: boolean;
  gender: Gender | "UNISEX" | null;
  styleTags: string[];
  viewsCount: number;
  favoritesCount: number;
  publishedAt: string | null;
  createdAt: string;
  blockedReason: string | null;
  photos: Photo[];
  video: VideoView | null;
  /** «Несколько размеров»: every size in stock on this one listing (empty for one size). */
  stockSizes?: string[];
  /** Other sizes of the same item; null when it's listed in one size. */
  sizes: Array<{ id: string; size: string | null; available: boolean; current: boolean }> | null;
  seller: SellerSummary;
  shipping?: { carriers: ("BELPOST" | "EUROPOST" | "CDEK")[]; payer: "BUYER" | "SELLER" | "CHOICE" } | null;
  isOwner: boolean;
  isFavorite: boolean;
  inCart: boolean;
  saleType: "FIXED" | "AUCTION";
  auction: AuctionView | null;
  myRequest: { id: string; status: RequestStatus; number: number } | null;
  /** Size hint for the signed-in buyer (null for guests and when nothing is known). */
  fit: FitHint | null;
  /** Whether the viewer has saved sizes/measurements (null for guests and the owner). */
  fitProfile: boolean | null;
  owner: {
    pendingRequests: number;
    pendingOffers: number;
    appealOpen: boolean;
    auctionStep: number | null;
    auctionReserve: number | null;
    auctionHours: number | null;
    auctionBuyNow: number | null;
    minOfferPrice: number | null;
    autoAcceptPrice: number | null;
    scheduledAt: string | null;
    likersOfferAt: string | null;
    aiAttributes: Record<string, AiAttr> | null;
    sizeSystem: SizeSystem | null;
    bump: { nextAt: string; available: boolean; count: number } | null;
  } | null;
}

export type ListingResponse = ListingDetail | { unavailable: "hidden" | "blocked"; id: string; seller: { username: string } };

export interface Deal {
  deliveryLog?: { code: string; title: string; details: string; at: string }[];
  erip?: { tree?: EripTree | null; status: "pending" | "review" | "rejected" | "paid"; url: string | null; receiptId: string | null } | null;
  sellerRating?: number | null;
  id: string;
  number: number;
  role: "buyer" | "seller";
  status: RequestStatus;
  priceTotal: number;
  subtotal: number | null;
  discountPercent: number;
  listPriceTotal: number;
  source: "BUY" | "OFFER" | "CART" | "AUCTION";
  deliveryMethod: DeliveryMethod;
  deliveryPoint: string | null;
  deliveryPayer?: "BUYER" | "SELLER" | null;
  buyerComment: string | null;
  trackingNumber: string | null;
  reason: string | null;
  cancelledByMe: boolean | null;
  expiresAt: string | null;
  handedOverAt: string | null;
  completedAt: string | null;
  createdAt: string;
  /** `sewnTo`: «Сшить по моим меркам» — the measurements the buyer sent, cm (null for a ready piece). */
  items: Array<Card & { orderItemId: string; review: Deal['review']; canReview:boolean; dealPrice: number; sewnTo?: TailorMeasurements | null }>;
  counterpart: { id: string; displayName?: string | null; username: string; phone: string | null };
  sellerCity: string | null;
  threadId: string | null;
  needsMyAction: boolean;
  review: { id: string; rating: number; text: string | null; tags: string[]; reply: string | null; createdAt: string; repliedAt: string | null; hidden: boolean; canEdit: boolean } | null;
  canReview: boolean;
  events?: Array<{ status: RequestStatus; at: string; reason: string | null; byMe: boolean }>;
}

export interface Review {
  dispute:boolean; isSeller:boolean;
  fit: 'small'|'large'|'true'|null; size:string|null; color:string|null; height:number|null; weight:number|null; photos:string[];
  id: string;
  rating: number;
  tags: Array<{ key: string; label: string; positive: boolean }>;
  text: string | null;
  reply: string | null;
  repliedAt: string | null;
  createdAt: string;
  edited: boolean;
  author: string;
  authorName?: string | null;
  /** У автора есть публичный гардероб (живые объявления): ник — ссылка на его страницу. */
  authorHasWardrobe?: boolean;
  listing: { id: string; title: string; thumbnail?: string } | null;
  mine: boolean;
  canEdit: boolean;
  canReply: boolean;
}

export interface ReviewsPage {
  summary: { avg: number; count: number; distribution: Array<{ stars: number; count: number }>; topTags: Array<{ key: string; label: string; count: number }> };
  items: Review[];
  hasMore: boolean;
}

interface StatTotals {
  views: number;
  favorites: number;
  carts: number;
  chats: number;
  offers: number;
  requests: number;
}

export interface StatsOverview {
  days: 7 | 30;
  totals: StatTotals & { contacts: number; sales: number; revenue: number };
  previous: StatTotals & { contacts: number; sales: number; revenue: number };
  funnel: Array<{ key: string; label: string; value: number }>;
  series: Array<{ day: string; views: number; favorites: number; contacts: number }>;
  listings: Array<{ listing: Card; period: StatTotals; allTime: { views: number; favorites: number }; bump: { nextAt: string; available: boolean } | null; tips: string[] }>;
  tips: Array<{ listingId: string; title: string; text: string }>;
}

export interface ListingStats {
  allTime: { views: number; favorites: number };
  last30: StatTotals;
  series: Array<{ day: string; views: number }>;
  bump: { nextAt: string; available: boolean; lastAt: string | null; count: number } | null;
  tips: string[];
}

interface Category {
  slug: string;
  label: string;
  section: "top" | "bottom" | "shoes" | "accessories";
  group: "clothing" | "shoes" | "accessories" | "bags";
  sizeSystems: SizeSystem[];
  genders?: Gender[];
  subcategories: Array<{ slug: string; label: string }>;
}

export interface Meta {
  categories: Category[];
  genders: Array<{ value: Gender; label: string; menu: string }>;
  sizes: { ALPHA: string[]; RU: string[]; SHOE_EU: string[]; JEANS_W: string[] };
  conditions: Array<{ value: Condition; label: string; hint: string }>;
  colors: Array<{ value: string; label: string; hex: string }>;
  materials: string[];
  styleTags: string[];
  cities: string[];
  brands: string[];
}

export interface AiSuggestion {
  category: { value: string | null; confidence: number };
  subcategory: { value: string | null; confidence: number };
  color: { value: string | null; confidence: number };
  brand: { value: string | null; confidence: number };
  style_tags: { value: string[]; confidence: number };
  title: { value: string; confidence: number };
  description: { value: string; confidence: number };
  flags: { not_clothing: boolean; prohibited: boolean; inappropriate: boolean };
  model: string;
}

type OfferStatus = "PENDING" | "ACCEPTED" | "DECLINED" | "COUNTERED" | "EXPIRED" | "CANCELLED";

export interface Offer {
  id: string;
  role: "buyer" | "seller";
  round: number;
  amount: number;
  from: "BUYER" | "SELLER";
  status: OfferStatus;
  expiresAt: string;
  createdAt: string;
  requestId: string | null;
  listPrice: number | null;
  listing: Card;
  counterpart: { id: string; username: string; displayName?: string | null };
  myTurn: boolean;
  canCounter: boolean;
  /** A "скидка лайкнувшим" from the seller: accept or decline only. */
  fromLikers?: boolean;
  counterRange: { min: number; max: number } | null;
  history: Array<{ round: number; amount: number; from: "BUYER" | "SELLER"; status: OfferStatus; createdAt: string }>;
}

export interface CartGroup {
  seller: { id: string; displayName?: string | null; username: string; city: string | null; eripAvailable?: boolean; freeShippingFrom?: number | null; avatar?: PhotoUrls | null };
  items: Card[];
  deliveryOptions: DeliveryMethod[];
  subtotal: number;
  discountPercent: number;
  discount: number;
  total: number;
  availableCount: number;
  bundleTiers: BundleTier[];
  nextTier: { needItems: number; percent: number } | null;
}

export interface ThreadSummary {
  title?: string | null;
  pinned?: boolean;
  blocked?: boolean;
  messagingDisabled?: boolean;
  id: string;
  role: "buyer" | "seller";
  listing: Card;
  counterpart: { id: string; username: string; displayName?: string | null };
  request: { id: string; number: number; status: RequestStatus; eripStatus?: string | null; priceTotal?: number; items?: { title: string; thumbnail: string | null }[] } | null;
  lastMessage: { orderEvent?: boolean; body: string; mine: boolean; createdAt: string } | null;
  lastMessageAt: string;
  unread: boolean;
  /** When the other side last read the thread ("Прочитано" under my messages). */
  counterpartReadAt: string | null;
}

type ChatMessageKind = "TEXT" | "LOCATION" | "MEDIA";

export type ChatMedia = { type: "photo"; id: string; width: number; height: number; urls: PhotoUrls } | ({ type: "video" } & VideoView);

/** A quoted message (reply) or a pinned one, as one preview line. */
export interface ChatQuote {
  id: string;
  mine: boolean;
  deleted: boolean;
  text: string;
  kind: ChatMessageKind;
  thumb: string | null;
}

export interface ChatReaction {
  emoji: string;
  count: number;
  mine: boolean;
}

export interface ChatPin {
  messageId: string;
  forAll: boolean;
  createdAt: string;
  message: ChatQuote & { createdAt: string };
}

export interface ChatMessage {
  orderEvent?: boolean;
  assistantReply?: boolean;
  id: string;
  kind?: ChatMessageKind;
  /** Text, the caption of a media message, or the preview line of a location. */
  body: string;
  mine: boolean;
  createdAt: string;
  editedAt?: string | null;
  pending?: boolean;
  /** Not sent (outbox only): shown with "retry". */
  failed?: boolean;
  /** Upload share 0…1 while media is still uploading (outbox only). */
  progress?: number;
  /** Antifraud warning, shown to the recipient only. */
  risk?: MessageRisk | null;
  /** Shown to the sender, e.g. "card number hidden". */
  notice?: string | null;
  /** A shared point on the map (location message). */
  location?: ChatLocation | null;
  media?: ChatMedia[];
  replyTo?: ChatQuote | null;
  reactions?: ChatReaction[];
}

export interface ChatLocation {
  lat: number;
  lng: number;
  /** Metres, when the point is the sender's device fix rather than a spot picked on the map. */
  accuracy?: number | null;
}

export interface CollectionSummary {
  id: string;
  name: string;
  count: number;
  covers: (string | null)[];
  hasItem?: boolean;
}

// ---------- AI ensemble ----------

export interface PriceSuggestion {
  status: "ok" | "insufficient";
  recommended: number | null;
  low: number | null;
  high: number | null;
  quickSale: number | null;
  confidence: "high" | "medium" | "low";
  facts: string[];
  reasoning: string | null;
  basis: { comparables: number; sold: number; aiVotes: number };
  comparables: Card[];
  auction: { start: number; reserve: number } | null;
  model: string;
}

export interface NegotiationAdvice {
  action: "accept" | "counter" | "decline";
  counter: number | null;
  confidence: "high" | "medium" | "low";
  facts: string[];
  reason: string | null;
  market: { low: number; high: number; recommended: number } | null;
  model: string;
}

export interface OpeningSuggestion {
  suggested: number;
  min: number;
  chance: "high" | "medium" | "low";
  facts: string[];
}

export interface SearchInterpretation {
  status: "ok" | "skip";
  filters: {
    q: string;
    category: string[];
    subcategory: string[];
    color: string[];
    size: string[];
    condition: string[];
    brand: string[];
    style: string[];
    gender: string[];
    city: string | null;
    price_min: number | null;
    price_max: number | null;
  };
  chips: Array<{ key: string; label: string }>;
  source: "rules" | "ai";
}

export interface MessageRisk {
  level: "warn" | "high";
  categories: string[];
  text: string;
  source: "rules" | "ai";
}

export type EripTree = { bank: string; service: string; account: string };
