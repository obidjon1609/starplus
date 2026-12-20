import type {
  EnabledProductsConfig,
  MarkupConfig,
  MarkupRule,
  PartnerConfig,
  ProductKey,
  PurchaseProductKey,
} from './types.ts';

export const DEFAULT_MARKUPS: MarkupConfig = {
  stars: { percent: 8, flatUzs: 0 },
  post_stars: { percent: 10, flatUzs: 0 },
  premium: { percent: 7, flatUzs: 5000 },
  gift: { percent: 10, flatUzs: 1000 },
  donat: { percent: 8, flatUzs: 1500 },
  number: { percent: 15, flatUzs: 1500 },
  nft: { percent: 6, flatUzs: 0 },
  rent: { percent: 12, flatUzs: 1000 },
};

export const DEFAULT_ENABLED_PRODUCTS: EnabledProductsConfig = {
  stars: true,
  post_stars: true,
  premium: true,
  gift: true,
  donat: true,
  number: true,
  nft: true,
  rent: true,
};

export const DEFAULT_PARTNER_CONFIG: PartnerConfig = {
  storeName: 'StarPulse Market',
  heroTagline: 'Tezkor raqamli xizmatlar markazi',
  heroTitle: 'Telegram Stars, Premium va NFT kolleksiyalar bir joyda',
  supportUsername: 'starpulse_support',
  botUsername: 'starpulse_market_bot',
  markups: { ...DEFAULT_MARKUPS },
  welcomeMessage:
    "Assalomu alaykum! Telegram Stars, Premium, Giftlar, O'yin donatlari, TG nomerlar va NFT ijarasini tezkor va xavfsiz xarid qiling.",
  botMode: 'polling',
  maintenanceMode: false,
  maintenanceMessage:
    'Tizimda qisqa texnik yangilanish ketmoqda. Birozdan so‘ng qayta urinib ko‘ring.',
  announcement: {
    enabled: false,
    text: '',
    tone: 'promo',
  },
  enabledProducts: { ...DEFAULT_ENABLED_PRODUCTS },
  starsPresets: [50, 100, 250, 500, 1000, 2500],
  starsMin: 50,
  starsMax: 100000,
  rentMaxDays: 90,
  maxPriceTolerancePercent: 3,
  defaultSeason: 'auto',
  defaultTheme: 'light',
  allowUserThemeSwitch: true,
  showBentoWidgets: true,
  showGuideTab: true,
  botShowWebAppButton: true,
  botNotifyOrderUpdates: true,
  botEmojis: {},
  botBannerUrl: '',
  customOffers: [],
  promoCodes: [],
  customBotCommands: [],
};

export function calculateSellPrice(
  costPrice: number,
  rule?: MarkupRule
): { costPrice: number; sellPrice: number; profit: number } {
  const safeCost = Math.max(0, Math.round(costPrice));
  if (!rule) {
    return { costPrice: safeCost, sellPrice: safeCost, profit: 0 };
  }
  const pct = Math.max(0, Math.min(200, Number(rule.percent) || 0));
  const flat = Math.max(0, Math.round(Number(rule.flatUzs) || 0));
  const markupAmount = Math.round((safeCost * pct) / 100) + flat;
  const sellPrice = safeCost + markupAmount;
  return {
    costPrice: safeCost,
    sellPrice,
    profit: sellPrice - safeCost,
  };
}

export function applyPromoDiscount(
  sellPrice: number,
  discountPercent: number,
  floorCostPrice = 0
): { finalPrice: number; discountAmount: number } {
  const safeSell = Math.max(0, Math.round(sellPrice));
  const safePct = Math.max(0, Math.min(90, Number(discountPercent) || 0));
  const rawDiscount = Math.round((safeSell * safePct) / 100);
  const minFloor = Math.max(0, Math.round(floorCostPrice));
  const finalPrice = Math.max(minFloor, safeSell - rawDiscount);
  return {
    finalPrice,
    discountAmount: Math.max(0, safeSell - finalPrice),
  };
}

export function computeMaxPriceBuffer(costPrice: number, tolerancePercent = 3): number {
  const safeCost = Math.max(0, Math.round(costPrice));
  const safeTolerance = Math.max(1, Math.min(25, Number(tolerancePercent) || 3));
  return Math.round(safeCost * (1 + safeTolerance / 100));
}

export interface ErrorGuidance {
  title: string;
  description: string;
  actionLabel?: string;
  retryableSameRequestId: boolean;
  refunded: boolean;
}

export function mapTpErrorToUzbek(
  code: string,
  fallbackMessage?: string,
  extra?: { price?: number; balance?: number; shortage?: number; min?: number; max?: number; refunded?: boolean }
): ErrorGuidance {
  switch (code) {
    case 'missing_key':
    case 'invalid_key':
      return {
        title: 'API kalit tasdiqlanmadi',
        description: 'Hamkorlik API kaliti kiritilmagan yoki eskirgan. Kabinet orqali tekshiring.',
        retryableSameRequestId: false,
        refunded: false,
      };
    case 'access_denied':
    case 'account_blocked':
      return {
        title: 'Ruxsat cheklangan',
        description: fallbackMessage || 'Hamkorlik API ruxsati berilmagan yoki hisob bloklangan.',
        retryableSameRequestId: false,
        refunded: false,
      };
    case 'insufficient_balance':
      return {
        title: 'Hamkor balansi yetarli emas',
        description: extra?.shortage
          ? `Balansda ${extra.shortage.toLocaleString('uz-UZ')} UZS yetishmayapti. Botdagi hamkor balansingizni to'ldiring.`
          : 'TrafikPlus botidagi hamkor balansingizni to‘ldiring.',
        retryableSameRequestId: false,
        refunded: false,
      };
    case 'price_changed':
      return {
        title: 'Narx o‘zgargan',
        description: extra?.price
          ? `Joriy narx ${extra.price.toLocaleString('uz-UZ')} UZS ga o‘zgardi. Pul yechilmadi.`
          : 'Mahsulot narxi o‘zgarganligi sababli xarid bekor qilindi. Pul yechilmadi.',
        actionLabel: 'Yangi narx bilan tasdiqlash',
        retryableSameRequestId: false,
        refunded: false,
      };
    case 'busy':
      return {
        title: 'Tizim vaqtincha band',
        description: 'Avvalgi xarid yakunlanmoqda. Pul yechilmadi — bir necha soniyadan so‘ng shu so‘rov bilan qayta urining.',
        actionLabel: 'Qayta urinish',
        retryableSameRequestId: true,
        refunded: false,
      };
    case 'rate_limited':
    case 'too_many_attempts':
      return {
        title: 'So‘rovlar limiti oshdi',
        description: 'Bir daqiqalik limitdan oshdingiz. Bir necha soniya kutib qayta urining.',
        actionLabel: 'Qayta urinish',
        retryableSameRequestId: true,
        refunded: false,
      };
    case 'invalid_recipient':
      return {
        title: 'Username noto‘g‘ri',
        description: 'Telegram username 4–32 belgidan iborat bo‘lishi kerak (@durov, durov yoki t.me/durov).',
        retryableSameRequestId: false,
        refunded: false,
      };
    case 'recipient_not_found':
      return {
        title: 'Foydalanuvchi topilmadi',
        description: 'Bunday Telegram username mavjud emas yoki sovg‘a qabul qilmaydi. Pul to‘liq qaytarildi.',
        retryableSameRequestId: false,
        refunded: true,
      };
    case 'invalid_post_link':
      return {
        title: 'Post havolasi noto‘g‘ri',
        description: 'Havola https://t.me/kanal/123 ko‘rinishida bo‘lishi kerak.',
        retryableSameRequestId: false,
        refunded: false,
      };
    case 'post_not_found':
      return {
        title: 'Post topilmadi',
        description: 'Ko‘rsatilgan post mavjud emas yoki Stars reaksiyasi yuborib bo‘lmaydi. Pul qaytarildi.',
        retryableSameRequestId: false,
        refunded: true,
      };
    case 'invalid_amount':
      return {
        title: 'Miqdor ruxsat etilgan oraliqda emas',
        description:
          extra?.min !== undefined && extra?.max !== undefined
            ? `Ruxsat etilgan oraliq: ${extra.min} dan ${extra.max} gacha.`
            : fallbackMessage || 'Stars miqdori noto‘g‘ri.',
        retryableSameRequestId: false,
        refunded: false,
      };
    case 'invalid_months':
      return {
        title: 'Obuna muddati noto‘g‘ri',
        description: 'Faqat 3, 6 yoki 12 oylik Telegram Premium obunasi mavjud.',
        retryableSameRequestId: false,
        refunded: false,
      };
    case 'invalid_player_id':
      return {
        title: 'O‘yinchi ID si noto‘g‘ri',
        description: 'O‘yinchi ID faqat raqamlardan iborat bo‘lib, 4–20 xonali bo‘lishi kerak.',
        retryableSameRequestId: false,
        refunded: false,
      };
    case 'comment_rejected':
      return {
        title: 'Izoh qabul qilinmadi',
        description: 'Izoh matnini qisqartiring yoki izohsiz yuboring. Pul to‘liq qaytarildi.',
        retryableSameRequestId: false,
        refunded: true,
      };
    case 'sold_out':
      return {
        title: 'Mahsulot tugagan yoki band',
        description: 'Bu mahsulot allaqachon sotilgan yoki boshqa xaridor band qilgan.',
        retryableSameRequestId: false,
        refunded: Boolean(extra?.refunded),
      };
    case 'code_not_ready':
      return {
        title: 'Kirish kodi hali kelmagan',
        description: 'Nicegram, iMe yoki Plus Messenger ilovasida kirish so‘rovini yuboring va 5–10 soniyadan keyin qayta tekshiring.',
        actionLabel: 'Kodni qayta tekshirish',
        retryableSameRequestId: false,
        refunded: false,
      };
    case 'invalid_link':
      return {
        title: 'TON Connect havolasi noto‘g‘ri yoki eskirgan',
        description: 'Fragment.com da «Connect TON» → «Copy Link» orqali tc:// bilan boshlanadigan yangi havola oling.',
        retryableSameRequestId: false,
        refunded: false,
      };
    case 'invalid_state':
      return {
        title: 'Buyurtma holati mos emas',
        description: fallbackMessage || 'Bu amal faqat faol holatdagi buyurtma uchun ishlaydi.',
        retryableSameRequestId: false,
        refunded: false,
      };
    case 'duplicate_request':
      return {
        title: 'Takroriy so‘rov aniqlandi',
        description: 'Ushbu request_id boshqa parametrlar bilan ishlatilgan. Yangi so‘rov yarating.',
        retryableSameRequestId: false,
        refunded: false,
      };
    case 'provider_error':
      return {
        title: 'Yetkazib berishda xatolik',
        description: 'Buyurtmani bajarib bo‘lmadi. Pul balansingizga to‘liq qaytarildi.',
        retryableSameRequestId: false,
        refunded: true,
      };
    case 'product_disabled':
    case 'product_unavailable':
    case 'sale_paused':
    case 'service_unavailable':
    case 'api_disabled':
    case 'maintenance':
      return {
        title: 'Xizmat vaqtincha mavjud emas',
        description: fallbackMessage || 'Bo‘limda texnik ishlar ketmoqda. Pul yechilmadi.',
        retryableSameRequestId: false,
        refunded: Boolean(extra?.refunded),
      };
    default:
      return {
        title: 'So‘rovda xatolik yuz berdi',
        description: fallbackMessage || `Xatolik kodi: ${code}`,
        retryableSameRequestId: code === 'network' || code === 'server_error',
        refunded: Boolean(extra?.refunded),
      };
  }
}

export const PRODUCT_LABELS: Record<ProductKey, string> = {
  stars: 'Stars (Profil)',
  post_stars: 'Stars (Post)',
  premium: 'Telegram Premium',
  gift: 'Giftlar',
  donat: "O'yin Donatlari",
  number: 'TG Nomer',
  nft: 'NFT Giftlar',
  rent: 'NFT Ijara',
};

export const ALL_PRODUCT_LABELS: Record<PurchaseProductKey, string> = {
  ...PRODUCT_LABELS,
  custom: 'Maxsus taklif',
};
