export type ProductKey =
  | 'stars'
  | 'post_stars'
  | 'premium'
  | 'gift'
  | 'donat'
  | 'number'
  | 'nft'
  | 'rent';

export type PurchaseProductKey = ProductKey | 'custom';

export type OrderStatus =
  | 'processing'
  | 'completed'
  | 'active'
  | 'finished'
  | 'failed'
  | 'checking';

export interface TpPartnerInfo {
  id: number;
  telegram_id: number;
  username: string;
  name: string;
  status: string;
}

export interface TpLimits {
  requests_per_minute: number;
  purchases_per_minute: number;
  live_per_minute: number;
  parallel_purchases: number;
}

export interface TpMeResponse {
  ok: true;
  partner: TpPartnerInfo;
  balance: number;
  currency: 'UZS';
  api: {
    version: string;
    enabled: boolean;
    key_created_at: number;
    requests_total: number;
  };
  limits: TpLimits;
  time: number;
}

export interface TpProductSummary {
  product: ProductKey;
  name: string;
  available: boolean;
  price_per_star?: number;
  min?: number;
  max?: number;
  packages?: Array<{ months: number; title: string; price: number }>;
  count?: number;
  sale_open?: boolean;
  categories?: Array<'gift' | 'username'>;
}

export interface TpGiftItem {
  id: number;
  name: string;
  emoji: string;
  category: string;
  price: number;
}

export interface TpDonatPackage {
  id: number;
  name: string;
  price: number;
}

export interface TpDonatGame {
  game_id: number;
  name: string;
  packages: TpDonatPackage[];
}

export interface TpNumberCountry {
  code: string;
  name: string;
  price: number;
  available: number;
}

export interface TpNftItem {
  id: string;
  name: string;
  collection: string;
  collection_id: string;
  num: number;
  price: number;
  image: string;
  image_large?: string;
  available?: boolean;
  checked?: boolean;
}

export interface TpNftCollection {
  id: string;
  name: string;
  count: number;
  min_price: number;
  image: string;
}

export interface TpRentItem {
  id: number;
  name: string;
  collection: string;
  collection_id: string;
  num: number | null;
  category: 'gift' | 'username';
  price_per_day: number;
  min_days: number;
  max_days: number;
  image: string;
  attributes?: Array<{ name: string; value: string }>;
  available?: boolean;
  checked?: boolean;
}

export interface TpRentExtension {
  id: number;
  request_id: string;
  days: number;
  price: number;
  status: 'processing' | 'completed' | 'failed';
  created_at: number;
}

export interface TpOrderError {
  code: string;
  message: string;
}

export interface TpOrder {
  id: number;
  number: string;
  request_id: string | null;
  product: PurchaseProductKey;
  status: OrderStatus;
  title: string;
  price: number;
  refunded: number;
  created_at: number;
  updated_at: number;
  // Optional product-specific fields
  username?: string;
  amount?: number;
  post?: string;
  months?: number;
  gift_id?: number;
  comment?: string;
  package_id?: number;
  game?: string;
  package?: string;
  player_id?: string;
  country?: string;
  country_name?: string;
  phone?: string | null;
  code?: string | null;
  password?: string | null;
  item_id?: string | number;
  name?: string;
  collection?: string;
  num?: number | null;
  image?: string;
  recipient?: string;
  step?: number;
  category?: 'gift' | 'username';
  days?: number;
  start_at?: number | null;
  end_at?: number | null;
  seconds_left?: number;
  connected?: boolean;
  extending?: boolean;
  paid_total?: number;
  extensions?: TpRentExtension[];
  can_extend?: boolean;
  error?: TpOrderError;
}

export interface MarkupRule {
  percent: number; // e.g., 10 for +10%
  flatUzs: number; // e.g., 2000 for +2000 UZS
}

export type MarkupConfig = Record<ProductKey, MarkupRule>;

export type EnabledProductsConfig = Record<ProductKey, boolean>;

export interface AnnouncementConfig {
  enabled: boolean;
  text: string;
  tone: 'info' | 'promo' | 'warning';
}

export interface CustomOffer {
  id: string;
  title: string;
  description: string;
  emoji: string;
  priceUzs: number;
  requiresRecipient: boolean;
  enabled: boolean;
  createdAt: number;
}

export interface PromoCodeRule {
  code: string;
  discountPercent: number;
  active: boolean;
  maxUses: number; // 0 means unlimited
  usedCount: number;
}

export interface CustomBotCommand {
  command: string; // e.g. "/aksiya"
  description: string;
  replyText: string;
  enabled: boolean;
}

export interface PartnerConfig {
  storeName: string;
  heroTagline: string;
  heroTitle: string;
  supportUsername: string;
  botUsername: string;
  markups: MarkupConfig;
  welcomeMessage: string;
  botMode: 'polling' | 'webhook' | 'inactive';
  maintenanceMode: boolean;
  maintenanceMessage: string;
  announcement: AnnouncementConfig;
  enabledProducts: EnabledProductsConfig;
  starsPresets: number[];
  starsMin: number;
  starsMax: number;
  rentMaxDays: number;
  maxPriceTolerancePercent: number;
  defaultSeason: 'auto' | 'qish' | 'bahor' | 'yoz' | 'kuz';
  defaultTheme: 'light' | 'dark' | 'system';
  allowUserThemeSwitch: boolean;
  showBentoWidgets: boolean;
  showGuideTab: boolean;
  botShowWebAppButton: boolean;
  botNotifyOrderUpdates: boolean;
  /** Premium custom emoji ids by slot (see BOT_EMOJI_SLOTS). Empty = plain emoji. */
  botEmojis: Record<string, string>;
  /** Optional https image sent with the /start welcome card. */
  botBannerUrl: string;
  customOffers: CustomOffer[];
  promoCodes: PromoCodeRule[];
  customBotCommands: CustomBotCommand[];
}

export interface PublicStoreSettings {
  heroTagline: string;
  heroTitle: string;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  announcement: AnnouncementConfig;
  enabledProducts: EnabledProductsConfig;
  starsPresets: number[];
  starsMin: number;
  starsMax: number;
  rentMaxDays: number;
  defaultSeason: 'auto' | 'qish' | 'bahor' | 'yoz' | 'kuz';
  defaultTheme: 'light' | 'dark' | 'system';
  allowUserThemeSwitch: boolean;
  showBentoWidgets: boolean;
  showGuideTab: boolean;
  customOffers: CustomOffer[];
}

export interface LocalOrderRecord {
  requestId: string;
  tpOrderId: number;
  number: string;
  product: PurchaseProductKey;
  title: string;
  costPrice: number;
  sellPrice: number;
  profit: number;
  status: OrderStatus;
  customerTelegramId?: number;
  customerName?: string;
  createdAt: number;
  updatedAt: number;
  order: TpOrder;
}

export interface ApiErrorPayload {
  ok: false;
  error: string;
  message: string;
  param?: string;
  min?: number;
  max?: number;
  price?: number;
  balance?: number;
  shortage?: number;
  order_id?: number;
  refunded?: boolean;
  retry_after?: number;
}

export interface BotStatusInfo {
  configured: boolean;
  running: boolean;
  mode: 'polling' | 'webhook' | 'simulator';
  botUsername: string | null;
  webhookUrl: string | null;
  lastError: string | null;
  commandsCount: number;
}
