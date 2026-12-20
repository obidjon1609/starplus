import {
  normalizePostLink,
  normalizeTelegramUsername,
  validateGiftComment,
  validatePlayerId,
  validateRequestId,
  validateTonConnectLink,
} from '../shared/validation.ts';
import type {
  TpDonatGame,
  TpGiftItem,
  TpNftItem,
  TpNumberCountry,
  TpOrder,
  TpProductSummary,
} from '../shared/types.ts';
import {
  TELEGRAM_RENT_GIFTS,
  buildTelegramNftCollections,
  buildTelegramNftItems,
} from './telegramNftCatalog.ts';

// Realistic deterministic Sandbox data matching TrafikPlus Partner API v1.0 schemas
// Used automatically only when TP_API_KEY is not configured in server environment.

let sandboxBalance = 250_000_000;
let nextOrderSeq = 1542;
let requestsTotal = 1284;

const PREMIUM_PACKAGES = [
  { months: 3, title: '3 oy', price: 179000 },
  { months: 6, title: '6 oy', price: 329000 },
  { months: 12, title: '1 yil', price: 599000 },
];

const GIFTS: TpGiftItem[] = [
  { id: 1, name: 'Ayiqcha', emoji: '🧸', category: 'Oddiy giftlar', price: 7000 },
  { id: 2, name: 'Yurak', emoji: '💝', category: 'Oddiy giftlar', price: 9000 },
  { id: 3, name: 'Sovg‘a qutisi', emoji: '🎁', category: 'Oddiy giftlar', price: 14000 },
  { id: 4, name: 'Atirgul', emoji: '🌹', category: 'Oddiy giftlar', price: 14000 },
  { id: 5, name: 'Tort', emoji: '🎂', category: 'Bayram giftlari', price: 27000 },
  { id: 6, name: 'Guldasta', emoji: '💐', category: 'Bayram giftlari', price: 27000 },
  { id: 7, name: 'Raketa', emoji: '🚀', category: 'VIP giftlar', price: 27000 },
  { id: 8, name: 'Kubok', emoji: '🏆', category: 'VIP giftlar', price: 54000 },
  { id: 9, name: 'Uzuk', emoji: '💍', category: 'VIP giftlar', price: 54000 },
  { id: 10, name: 'Olmos', emoji: '💎', category: 'VIP giftlar', price: 54000 },
];

const DONAT_GAMES: TpDonatGame[] = [
  {
    game_id: 1,
    name: 'PUBG Mobile',
    packages: [
      { id: 1, name: '60 UC', price: 12000 },
      { id: 2, name: '120 UC', price: 23000 },
      { id: 3, name: '325 UC', price: 61000 },
      { id: 4, name: '660 UC', price: 120000 },
      { id: 5, name: '1800 UC', price: 305000 },
    ],
  },
  {
    game_id: 2,
    name: 'Free Fire',
    packages: [
      { id: 6, name: '100 olmos', price: 11000 },
      { id: 7, name: '310 olmos', price: 32000 },
      { id: 8, name: '520 olmos', price: 52000 },
      { id: 9, name: '1060 olmos', price: 104000 },
    ],
  },
  {
    game_id: 3,
    name: 'Mobile Legends',
    packages: [
      { id: 10, name: '86 olmos', price: 18500 },
      { id: 11, name: '172 olmos', price: 36000 },
      { id: 12, name: '429 olmos', price: 89000 },
    ],
  },
];

const NUMBER_COUNTRIES: TpNumberCountry[] = [
  { code: 'ID', name: 'Indonesia', price: 4500, available: 40 },
  { code: 'US', name: 'USA', price: 7500, available: 12 },
  { code: 'KZ', name: 'Kazakhstan', price: 9500, available: 18 },
  { code: 'TR', name: 'Turkey', price: 11000, available: 9 },
  { code: 'GB', name: 'United Kingdom', price: 14500, available: 6 },
];

const NFT_ITEMS: Array<TpNftItem & { sold?: boolean }> = buildTelegramNftItems();

const RENT_ITEMS = [...TELEGRAM_RENT_GIFTS];

interface StoredSandboxOrder {
  order: TpOrder;
  fingerprint: string;
  codeChecks: number;
}

const sandboxOrders = new Map<number, StoredSandboxOrder>();
const requestIdIndex = new Map<string, number>();

function nowUnix(): number {
  return Math.floor(Date.now() / 1000);
}

// Seed two initial realistic orders so the Orders tab looks populated on first load
function seedInitialOrders(): void {
  if (sandboxOrders.size > 0) return;
  const ts = nowUnix();
  const seed1: TpOrder = {
    id: 1532,
    number: 'W1532',
    request_id: 'seed-stars-1532',
    product: 'stars',
    status: 'completed',
    title: '500 Stars',
    price: 140000,
    refunded: 0,
    created_at: ts - 3600,
    updated_at: ts - 3591,
    username: 'durov',
    amount: 500,
  };
  const seed2: TpOrder = {
    id: 1541,
    number: 'W1541',
    request_id: 'seed-rent-1541',
    product: 'rent',
    status: 'active',
    title: 'Lol Pop #119301',
    price: 8200,
    refunded: 0,
    created_at: ts - 1800,
    updated_at: ts - 1720,
    item_id: 63001,
    category: 'gift',
    name: 'Lol Pop #119301',
    collection: 'Lol Pop',
    num: 119301,
    image: '',
    days: 7,
    start_at: ts - 1720,
    end_at: ts - 1720 + 7 * 86400,
    seconds_left: 7 * 86400 - 1720,
    connected: false,
    extending: false,
    paid_total: 8200,
    extensions: [],
    can_extend: true,
  };
  sandboxOrders.set(seed1.id, { order: seed1, fingerprint: 'seed-1', codeChecks: 0 });
  requestIdIndex.set('seed-stars-1532', seed1.id);
  sandboxOrders.set(seed2.id, { order: seed2, fingerprint: 'seed-2', codeChecks: 0 });
  requestIdIndex.set('seed-rent-1541', seed2.id);
}
seedInitialOrders();

function advanceSandboxOrderState(entry: StoredSandboxOrder): TpOrder {
  const o = entry.order;
  const elapsed = nowUnix() - o.created_at;

  if (o.status === 'processing') {
    if (o.product === 'donat' && elapsed >= 4) {
      o.status = 'completed';
      o.updated_at = nowUnix();
    } else if (o.product === 'nft') {
      const step = Math.min(4, 1 + Math.floor(elapsed / 2));
      o.step = step;
      if (step >= 4) {
        o.status = 'completed';
      }
      o.updated_at = nowUnix();
    } else if (o.product === 'rent' && elapsed >= 3) {
      const days = o.days || 1;
      const start = o.created_at + 3;
      o.status = 'active';
      o.start_at = start;
      o.end_at = start + days * 86400;
      o.seconds_left = Math.max(0, o.end_at - nowUnix());
      o.can_extend = true;
      o.updated_at = nowUnix();
    }
  }

  if (o.product === 'rent' && o.status === 'active' && o.end_at) {
    o.seconds_left = Math.max(0, o.end_at - nowUnix());
    if (o.extending && o.extensions && o.extensions.length > 0) {
      const lastExt = o.extensions[o.extensions.length - 1];
      if (lastExt.status === 'processing' && nowUnix() - lastExt.created_at >= 3) {
        lastExt.status = 'completed';
        o.days = (o.days || 0) + lastExt.days;
        o.end_at += lastExt.days * 86400;
        o.seconds_left = Math.max(0, o.end_at - nowUnix());
        o.paid_total = (o.paid_total || o.price) + lastExt.price;
        o.extending = false;
        o.can_extend = o.seconds_left > 360;
        o.updated_at = nowUnix();
      }
    }
  }

  return structuredClone(o);
}

function checkIdempotency(
  requestId: string | undefined,
  fingerprint: string
): { duplicate?: Record<string, unknown>; error?: Record<string, unknown> } {
  if (!requestId) return {};
  const valid = validateRequestId(requestId);
  if (!valid) {
    return {
      error: {
        ok: false,
        error: 'invalid_request_id',
        message: 'request_id 1–36 belgi; lotin harflari, raqamlar va - _ . : bo‘lishi kerak.',
      },
    };
  }
  const existingId = requestIdIndex.get(valid);
  if (existingId !== undefined) {
    const existing = sandboxOrders.get(existingId);
    if (existing) {
      if (existing.fingerprint !== fingerprint) {
        return {
          error: {
            ok: false,
            error: 'duplicate_request',
            message: 'Bu request_id boshqa parametrlar bilan ishlatilgan.',
            order_id: existing.order.id,
          },
        };
      }
      return {
        duplicate: {
          ok: true,
          order: advanceSandboxOrderState(existing),
          duplicate: true,
          balance: sandboxBalance,
        },
      };
    }
  }
  return {};
}

function createSandboxOrder(
  orderBase: Omit<TpOrder, 'id' | 'number' | 'created_at' | 'updated_at' | 'refunded'>,
  fingerprint: string
): TpOrder {
  const id = nextOrderSeq++;
  const ts = nowUnix();
  const order: TpOrder = {
    id,
    number: `W${id}`,
    refunded: 0,
    created_at: ts,
    updated_at: ts,
    ...orderBase,
  };
  sandboxOrders.set(id, { order, fingerprint, codeChecks: 0 });
  if (order.request_id) {
    requestIdIndex.set(order.request_id, id);
  }
  return structuredClone(order);
}

export function executeSandboxAction(
  action: string,
  params: Record<string, unknown> = {}
): Record<string, unknown> {
  requestsTotal += 1;

  switch (action) {
    case 'me':
      return {
        ok: true,
        partner: {
          id: 15,
          telegram_id: 123456789,
          username: 'starpulse_partner',
          name: 'Hamkor (Sandbox)',
          status: 'active',
        },
        balance: sandboxBalance,
        currency: 'UZS',
        api: {
          version: '1.0',
          enabled: true,
          key_created_at: nowUnix() - 86400 * 7,
          requests_total: requestsTotal,
        },
        limits: {
          requests_per_minute: 120,
          purchases_per_minute: 30,
          live_per_minute: 30,
          parallel_purchases: 5,
        },
        time: nowUnix(),
      };

    case 'balance':
      return { ok: true, balance: sandboxBalance, currency: 'UZS' };

    case 'products': {
      const products: TpProductSummary[] = [
        { product: 'stars', name: 'Stars (profil)', available: true, price_per_star: 280, min: 50, max: 100000 },
        { product: 'post_stars', name: 'Stars (post)', available: true, price_per_star: 250, min: 1, max: 100000 },
        { product: 'premium', name: 'Telegram Premium', available: true, packages: PREMIUM_PACKAGES },
        { product: 'gift', name: 'Giftlar', available: true, count: GIFTS.length },
        {
          product: 'donat',
          name: "Donat (o'yinlar)",
          available: true,
          count: DONAT_GAMES.reduce((acc, g) => acc + g.packages.length, 0),
        },
        { product: 'number', name: 'Nomer (TG akkaunt)', available: true },
        { product: 'nft', name: 'NFT giftlar', available: true, count: NFT_ITEMS.length, sale_open: true },
        {
          product: 'rent',
          name: 'NFT ijara',
          available: true,
          count: RENT_ITEMS.length,
          categories: ['gift', 'username'],
        },
      ];
      return { ok: true, products, currency: 'UZS' };
    }

    case 'price': {
      const product = String(params.product || '');
      if (!product) return { ok: false, error: 'missing_param', message: 'Majburiy parametr: product', param: 'product' };
      if (product === 'stars' || product === 'post_stars') {
        const amount = Number(params.amount);
        const min = product === 'stars' ? 50 : 1;
        const max = 100000;
        if (!Number.isInteger(amount) || amount < min || amount > max) {
          return {
            ok: false,
            error: 'invalid_amount',
            message: 'Stars miqdori ruxsat etilgan oraliqda emas.',
            min,
            max,
          };
        }
        const rate = product === 'stars' ? 280 : 250;
        return { ok: true, product, price: amount * rate, currency: 'UZS', amount };
      }
      if (product === 'premium') {
        const months = Number(params.months);
        const pkg = PREMIUM_PACKAGES.find((p) => p.months === months);
        if (!pkg) return { ok: false, error: 'invalid_months', message: 'Premium muddati faqat 3, 6 yoki 12 oy.' };
        return { ok: true, product, price: pkg.price, currency: 'UZS', months };
      }
      if (product === 'gift') {
        const gift = GIFTS.find((g) => g.id === Number(params.gift_id));
        if (!gift) return { ok: false, error: 'not_found', message: 'Gift topilmadi.' };
        return { ok: true, product, price: gift.price, currency: 'UZS', gift_id: gift.id };
      }
      if (product === 'donat') {
        const pkgId = Number(params.package_id);
        for (const g of DONAT_GAMES) {
          const pkg = g.packages.find((p) => p.id === pkgId);
          if (pkg) return { ok: true, product, price: pkg.price, currency: 'UZS', package_id: pkg.id };
        }
        return { ok: false, error: 'not_found', message: 'Paket topilmadi.' };
      }
      if (product === 'number') {
        const c = NUMBER_COUNTRIES.find((x) => x.code === String(params.country || '').toUpperCase());
        if (!c) return { ok: false, error: 'not_found', message: 'Davlat topilmadi.' };
        return { ok: true, product, price: c.price, currency: 'UZS', country: c.code };
      }
      return { ok: false, error: 'invalid_param', message: 'Noto‘g‘ri product', param: 'product' };
    }

    case 'stars.buy': {
      const username = normalizeTelegramUsername(String(params.username || ''));
      if (!username) return { ok: false, error: 'invalid_recipient', message: 'Username noto‘g‘ri.' };
      const amount = Number(params.amount);
      if (!Number.isInteger(amount) || amount < 50 || amount > 100000) {
        return { ok: false, error: 'invalid_amount', message: 'Stars miqdori 50–100000 oralig‘ida bo‘lishi kerak.', min: 50, max: 100000 };
      }
      const reqId = params.request_id ? String(params.request_id) : undefined;
      const fp = `stars:${username}:${amount}`;
      const idem = checkIdempotency(reqId, fp);
      if (idem.error) return idem.error;
      if (idem.duplicate) return idem.duplicate;

      const price = amount * 280;
      const maxPrice = Number(params.max_price || 0);
      if (maxPrice > 0 && price > maxPrice) {
        return { ok: false, error: 'price_changed', message: 'Narx chegaradan yuqori.', price };
      }
      if (sandboxBalance < price) {
        return { ok: false, error: 'insufficient_balance', message: 'Balans yetarli emas.', balance: sandboxBalance, price, shortage: price - sandboxBalance };
      }
      sandboxBalance -= price;
      const order = createSandboxOrder(
        {
          request_id: reqId || null,
          product: 'stars',
          status: 'completed',
          title: `${amount} Stars`,
          price,
          username,
          amount,
        },
        fp
      );
      return { ok: true, order, balance: sandboxBalance };
    }

    case 'post_stars.buy': {
      const post = normalizePostLink(String(params.post || ''));
      if (!post) return { ok: false, error: 'invalid_post_link', message: 'Post havolasi noto‘g‘ri.' };
      const amount = Number(params.amount);
      if (!Number.isInteger(amount) || amount < 1 || amount > 100000) {
        return { ok: false, error: 'invalid_amount', message: 'Stars miqdori 1–100000 oralig‘ida bo‘lishi kerak.', min: 1, max: 100000 };
      }
      const reqId = params.request_id ? String(params.request_id) : undefined;
      const fp = `post_stars:${post}:${amount}`;
      const idem = checkIdempotency(reqId, fp);
      if (idem.error) return idem.error;
      if (idem.duplicate) return idem.duplicate;

      const price = amount * 250;
      const maxPrice = Number(params.max_price || 0);
      if (maxPrice > 0 && price > maxPrice) {
        return { ok: false, error: 'price_changed', message: 'Narx chegaradan yuqori.', price };
      }
      if (sandboxBalance < price) {
        return { ok: false, error: 'insufficient_balance', message: 'Balans yetarli emas.', balance: sandboxBalance, price, shortage: price - sandboxBalance };
      }
      sandboxBalance -= price;
      const order = createSandboxOrder(
        {
          request_id: reqId || null,
          product: 'post_stars',
          status: 'completed',
          title: `${amount} Stars (post)`,
          price,
          post,
          amount,
        },
        fp
      );
      return { ok: true, order, balance: sandboxBalance };
    }

    case 'premium.list':
      return { ok: true, packages: PREMIUM_PACKAGES, currency: 'UZS' };

    case 'premium.buy': {
      const username = normalizeTelegramUsername(String(params.username || ''));
      if (!username) return { ok: false, error: 'invalid_recipient', message: 'Username noto‘g‘ri.' };
      const months = Number(params.months);
      const pkg = PREMIUM_PACKAGES.find((p) => p.months === months);
      if (!pkg) return { ok: false, error: 'invalid_months', message: 'Premium muddati noto‘g‘ri.' };

      const reqId = params.request_id ? String(params.request_id) : undefined;
      const fp = `premium:${username}:${months}`;
      const idem = checkIdempotency(reqId, fp);
      if (idem.error) return idem.error;
      if (idem.duplicate) return idem.duplicate;

      const maxPrice = Number(params.max_price || 0);
      if (maxPrice > 0 && pkg.price > maxPrice) {
        return { ok: false, error: 'price_changed', message: 'Narx chegaradan yuqori.', price: pkg.price };
      }
      if (sandboxBalance < pkg.price) {
        return { ok: false, error: 'insufficient_balance', message: 'Balans yetarli emas.', balance: sandboxBalance, price: pkg.price, shortage: pkg.price - sandboxBalance };
      }
      sandboxBalance -= pkg.price;
      const order = createSandboxOrder(
        {
          request_id: reqId || null,
          product: 'premium',
          status: 'completed',
          title: `Telegram Premium — ${pkg.title}`,
          price: pkg.price,
          username,
          months,
        },
        fp
      );
      return { ok: true, order, balance: sandboxBalance };
    }

    case 'gift.list':
      return { ok: true, gifts: GIFTS, currency: 'UZS' };

    case 'gift.buy': {
      const giftId = Number(params.gift_id);
      const gift = GIFTS.find((g) => g.id === giftId);
      if (!gift) return { ok: false, error: 'not_found', message: 'Gift topilmadi.' };
      const username = normalizeTelegramUsername(String(params.username || ''));
      if (!username) return { ok: false, error: 'invalid_recipient', message: 'Username noto‘g‘ri.' };
      const commentCheck = validateGiftComment(params.comment ? String(params.comment) : '');
      if (!commentCheck.valid) {
        return { ok: false, error: 'comment_rejected', message: 'Izoh 200 belgidan oshmasligi kerak.' };
      }
      const reqId = params.request_id ? String(params.request_id) : undefined;
      const fp = `gift:${giftId}:${username}:${commentCheck.cleaned}`;
      const idem = checkIdempotency(reqId, fp);
      if (idem.error) return idem.error;
      if (idem.duplicate) return idem.duplicate;

      const maxPrice = Number(params.max_price || 0);
      if (maxPrice > 0 && gift.price > maxPrice) {
        return { ok: false, error: 'price_changed', message: 'Narx chegaradan yuqori.', price: gift.price };
      }
      if (sandboxBalance < gift.price) {
        return { ok: false, error: 'insufficient_balance', message: 'Balans yetarli emas.', balance: sandboxBalance, price: gift.price, shortage: gift.price - sandboxBalance };
      }
      sandboxBalance -= gift.price;
      const order = createSandboxOrder(
        {
          request_id: reqId || null,
          product: 'gift',
          status: 'completed',
          title: gift.name,
          price: gift.price,
          username,
          gift_id: gift.id,
          comment: commentCheck.cleaned,
        },
        fp
      );
      return { ok: true, order, balance: sandboxBalance };
    }

    case 'donat.list': {
      const gameId = params.game_id ? Number(params.game_id) : null;
      const games = gameId ? DONAT_GAMES.filter((g) => g.game_id === gameId) : DONAT_GAMES;
      return { ok: true, games, currency: 'UZS' };
    }

    case 'donat.buy': {
      const pkgId = Number(params.package_id);
      let foundGame: TpDonatGame | undefined;
      let foundPkg: { id: number; name: string; price: number } | undefined;
      for (const g of DONAT_GAMES) {
        const p = g.packages.find((x) => x.id === pkgId);
        if (p) {
          foundGame = g;
          foundPkg = p;
          break;
        }
      }
      if (!foundGame || !foundPkg) return { ok: false, error: 'not_found', message: 'Paket topilmadi.' };
      const playerId = validatePlayerId(String(params.player_id || ''));
      if (!playerId) return { ok: false, error: 'invalid_player_id', message: 'O‘yinchi ID 4–20 ta raqamdan iborat bo‘lishi kerak.' };

      const reqId = params.request_id ? String(params.request_id) : undefined;
      const fp = `donat:${pkgId}:${playerId}`;
      const idem = checkIdempotency(reqId, fp);
      if (idem.error) return idem.error;
      if (idem.duplicate) return idem.duplicate;

      const maxPrice = Number(params.max_price || 0);
      if (maxPrice > 0 && foundPkg.price > maxPrice) {
        return { ok: false, error: 'price_changed', message: 'Narx chegaradan yuqori.', price: foundPkg.price };
      }
      if (sandboxBalance < foundPkg.price) {
        return { ok: false, error: 'insufficient_balance', message: 'Balans yetarli emas.', balance: sandboxBalance, price: foundPkg.price, shortage: foundPkg.price - sandboxBalance };
      }
      sandboxBalance -= foundPkg.price;
      const order = createSandboxOrder(
        {
          request_id: reqId || null,
          product: 'donat',
          status: 'processing',
          title: `${foundGame.name} — ${foundPkg.name}`,
          price: foundPkg.price,
          package_id: foundPkg.id,
          game: foundGame.name,
          package: foundPkg.name,
          player_id: playerId,
        },
        fp
      );
      return { ok: true, order, balance: sandboxBalance };
    }

    case 'number.list':
      return { ok: true, countries: NUMBER_COUNTRIES, currency: 'UZS' };

    case 'number.buy': {
      const code = String(params.country || '').toUpperCase();
      const country = NUMBER_COUNTRIES.find((c) => c.code === code);
      if (!country) return { ok: false, error: 'not_found', message: 'Davlat topilmadi.' };
      if (country.available <= 0) return { ok: false, error: 'sold_out', message: 'Ushbu davlat uchun raqamlar tugagan.' };

      const reqId = params.request_id ? String(params.request_id) : undefined;
      const fp = `number:${code}`;
      const idem = checkIdempotency(reqId, fp);
      if (idem.error) return idem.error;
      if (idem.duplicate) return idem.duplicate;

      const maxPrice = Number(params.max_price || 0);
      if (maxPrice > 0 && country.price > maxPrice) {
        return { ok: false, error: 'price_changed', message: 'Narx chegaradan yuqori.', price: country.price };
      }
      if (sandboxBalance < country.price) {
        return { ok: false, error: 'insufficient_balance', message: 'Balans yetarli emas.', balance: sandboxBalance, price: country.price, shortage: country.price - sandboxBalance };
      }
      sandboxBalance -= country.price;
      country.available = Math.max(0, country.available - 1);
      const fakeSuffix = String(Math.floor(100000 + Math.random() * 899999));
      const dialCode = code === 'US' ? '+1202' : code === 'ID' ? '+62812' : code === 'KZ' ? '+7707' : code === 'TR' ? '+90532' : '+447700';
      const order = createSandboxOrder(
        {
          request_id: reqId || null,
          product: 'number',
          status: 'completed',
          title: `Telegram akkaunt — ${country.name}`,
          price: country.price,
          country: country.code,
          country_name: country.name,
          phone: `${dialCode}${fakeSuffix}`,
          code: null,
          password: null,
        },
        fp
      );
      return { ok: true, order, balance: sandboxBalance };
    }

    case 'number.code': {
      const orderId = Number(params.order_id);
      const entry = sandboxOrders.get(orderId);
      if (!entry || entry.order.product !== 'number') {
        return { ok: false, error: 'not_found', message: 'Buyurtma topilmadi.' };
      }
      entry.codeChecks += 1;
      if (entry.codeChecks === 1 && !entry.order.code) {
        return { ok: false, error: 'code_not_ready', message: 'Kirish kodi hali kelmagan. Nicegram/iMe/Plus da so‘rov yuborib, 5 soniyadan keyin qayta tekshiring.' };
      }
      if (!entry.order.code) {
        entry.order.code = String(Math.floor(10000 + Math.random() * 89999));
        entry.order.updated_at = nowUnix();
      }
      return {
        ok: true,
        code: entry.order.code,
        password: entry.order.password || null,
        order: structuredClone(entry.order),
      };
    }

    case 'nft.collections': {
      const availableItems = NFT_ITEMS.filter((i) => !i.sold);
      const collections = buildTelegramNftCollections(NFT_ITEMS);
      const prices = availableItems.map((i) => i.price);
      return {
        ok: true,
        collections,
        total: availableItems.length,
        min_price: prices.length ? Math.min(...prices) : 0,
        max_price: prices.length ? Math.max(...prices) : 0,
      };
    }

    case 'nft.list': {
      let list = NFT_ITEMS.filter((i) => !i.sold);
      if (params.collection) list = list.filter((i) => i.collection_id === String(params.collection));
      if (params.search) {
        const q = String(params.search).toLowerCase();
        list = list.filter(
          (i) =>
            i.name.toLowerCase().includes(q) ||
            i.collection.toLowerCase().includes(q) ||
            String(i.num).includes(q)
        );
      }
      if (params.max_price) {
        const mp = Number(params.max_price);
        if (mp > 0) list = list.filter((i) => i.price <= mp);
      }
      const sort = String(params.sort || 'price_asc');
      if (sort === 'price_desc') list.sort((a, b) => b.price - a.price);
      else if (sort === 'number_asc') list.sort((a, b) => a.num - b.num);
      else if (sort === 'name_asc') list.sort((a, b) => a.name.localeCompare(b.name));
      else list.sort((a, b) => a.price - b.price);

      const page = Math.max(1, Number(params.page || 1));
      const limit = Math.min(100, Math.max(1, Number(params.limit || 50)));
      const sliced = list.slice((page - 1) * limit, page * limit);
      return {
        ok: true,
        items: sliced,
        total: list.length,
        page,
        pages: Math.max(1, Math.ceil(list.length / limit)),
        limit,
        ready: true,
        sale_open: true,
      };
    }

    case 'nft.item': {
      const id = String(params.id || '');
      const item = NFT_ITEMS.find((i) => i.id === id);
      if (!item) return { ok: false, error: 'not_found', message: 'NFT gift topilmadi.' };
      return {
        ok: true,
        item: { ...item, available: !item.sold, checked: true },
        sale_open: true,
      };
    }

    case 'nft.buy': {
      const id = String(params.id || '');
      const item = NFT_ITEMS.find((i) => i.id === id);
      if (!item) return { ok: false, error: 'not_found', message: 'NFT gift topilmadi.' };
      if (item.sold) return { ok: false, error: 'sold_out', message: 'Ushbu NFT gift allaqachon sotilgan.' };
      const recipient = normalizeTelegramUsername(String(params.recipient || ''));
      if (!recipient) return { ok: false, error: 'invalid_recipient', message: 'Qabul qiluvchi username noto‘g‘ri.' };

      const reqId = params.request_id ? String(params.request_id) : undefined;
      const fp = `nft:${id}:${recipient}`;
      const idem = checkIdempotency(reqId, fp);
      if (idem.error) return idem.error;
      if (idem.duplicate) return idem.duplicate;

      const maxPrice = Number(params.max_price || 0);
      if (maxPrice > 0 && item.price > maxPrice) {
        return { ok: false, error: 'price_changed', message: 'Narx chegaradan yuqori.', price: item.price };
      }
      if (sandboxBalance < item.price) {
        return { ok: false, error: 'insufficient_balance', message: 'Balans yetarli emas.', balance: sandboxBalance, price: item.price, shortage: item.price - sandboxBalance };
      }
      sandboxBalance -= item.price;
      item.sold = true;
      const order = createSandboxOrder(
        {
          request_id: reqId || null,
          product: 'nft',
          status: 'processing',
          title: item.name,
          price: item.price,
          item_id: item.id,
          name: item.name,
          collection: item.collection,
          num: item.num,
          image: item.image,
          recipient,
          step: 1,
        },
        fp
      );
      return { ok: true, order, balance: sandboxBalance };
    }

    case 'rent.collections': {
      const cat = params.category === 'username' ? 'username' : 'gift';
      const filtered = RENT_ITEMS.filter((i) => i.category === cat);
      const map = new Map<string, { id: string; name: string; count: number; min_price: number; image: string }>();
      for (const item of filtered) {
        const cur = map.get(item.collection_id);
        if (!cur) {
          map.set(item.collection_id, {
            id: item.collection_id,
            name: item.collection,
            count: 1,
            min_price: item.price_per_day,
            image: item.image,
          });
        } else {
          cur.count += 1;
          cur.min_price = Math.min(cur.min_price, item.price_per_day);
        }
      }
      return {
        ok: true,
        category: cat,
        collections: Array.from(map.values()),
        total: filtered.length,
        min_price: filtered.length ? Math.min(...filtered.map((x) => x.price_per_day)) : 0,
        max_price: filtered.length ? Math.max(...filtered.map((x) => x.price_per_day)) : 0,
        categories: [
          { category: 'gift', count: RENT_ITEMS.filter((x) => x.category === 'gift').length },
          { category: 'username', count: RENT_ITEMS.filter((x) => x.category === 'username').length },
        ],
      };
    }

    case 'rent.list': {
      let list = [...RENT_ITEMS];
      if (params.category === 'gift' || params.category === 'username') {
        list = list.filter((i) => i.category === params.category);
      }
      if (params.collection) list = list.filter((i) => i.collection_id === String(params.collection));
      if (params.search) {
        const q = String(params.search).toLowerCase();
        list = list.filter((i) => i.name.toLowerCase().includes(q) || String(i.num || '').includes(q));
      }
      if (params.max_price) {
        const mp = Number(params.max_price);
        if (mp > 0) list = list.filter((i) => i.price_per_day <= mp);
      }
      const sort = String(params.sort || 'new');
      if (sort === 'price_asc') list.sort((a, b) => a.price_per_day - b.price_per_day);
      else if (sort === 'price_desc') list.sort((a, b) => b.price_per_day - a.price_per_day);
      else if (sort === 'number_asc') list.sort((a, b) => (a.num || 0) - (b.num || 0));
      else if (sort === 'name_asc') list.sort((a, b) => a.name.localeCompare(b.name));

      const page = Math.max(1, Number(params.page || 1));
      const limit = Math.min(100, Math.max(1, Number(params.limit || 50)));
      return {
        ok: true,
        items: list.slice((page - 1) * limit, page * limit),
        total: list.length,
        page,
        pages: Math.max(1, Math.ceil(list.length / limit)),
        limit,
        ready: true,
        categories: ['gift', 'username'],
      };
    }

    case 'rent.item': {
      const id = Number(params.id);
      const item = RENT_ITEMS.find((i) => i.id === id);
      if (!item) return { ok: false, error: 'not_found', message: 'Ijara mahsuloti topilmadi.' };
      return { ok: true, item: { ...item, checked: true } };
    }

    case 'rent.price': {
      const days = Number(params.days);
      if (params.order_id) {
        const entry = sandboxOrders.get(Number(params.order_id));
        if (!entry || entry.order.product !== 'rent') {
          return { ok: false, error: 'not_found', message: 'Ijara buyurtmasi topilmadi.' };
        }
        if (!Number.isInteger(days) || days < 1 || days > 90) {
          return { ok: false, error: 'invalid_days', message: 'Kunlar soni 1–90 oralig‘ida bo‘lishi kerak.' };
        }
        const item = RENT_ITEMS.find((i) => i.id === entry.order.item_id);
        const daily = item?.price_per_day || 1200;
        const price = Math.round(daily * days * (days >= 7 ? 0.95 : 1));
        return { ok: true, order_id: entry.order.id, days, price, currency: 'UZS' };
      }
      const id = Number(params.id);
      const item = RENT_ITEMS.find((i) => i.id === id);
      if (!item) return { ok: false, error: 'not_found', message: 'Ijara mahsuloti topilmadi.' };
      if (!Number.isInteger(days) || days < item.min_days || days > item.max_days) {
        return { ok: false, error: 'invalid_days', message: `Kunlar soni ${item.min_days}–${item.max_days} oralig‘ida bo‘lishi kerak.`, min: item.min_days, max: item.max_days };
      }
      const price = Math.round(item.price_per_day * days * (days >= 7 ? 0.95 : 1));
      return { ok: true, id: item.id, days, price, currency: 'UZS' };
    }

    case 'rent.create': {
      const id = Number(params.id);
      const item = RENT_ITEMS.find((i) => i.id === id);
      if (!item) return { ok: false, error: 'not_found', message: 'Ijara mahsuloti topilmadi.' };
      const days = Number(params.days);
      if (!Number.isInteger(days) || days < item.min_days || days > item.max_days) {
        return { ok: false, error: 'invalid_days', message: `Kunlar soni ${item.min_days}–${item.max_days} oralig‘ida bo‘lishi kerak.` };
      }
      const reqId = params.request_id ? String(params.request_id) : undefined;
      const fp = `rent.create:${id}:${days}`;
      const idem = checkIdempotency(reqId, fp);
      if (idem.error) return idem.error;
      if (idem.duplicate) return idem.duplicate;

      const price = Math.round(item.price_per_day * days * (days >= 7 ? 0.95 : 1));
      const maxPrice = Number(params.max_price || 0);
      if (maxPrice > 0 && price > maxPrice) {
        return { ok: false, error: 'price_changed', message: 'Narx chegaradan yuqori.', price };
      }
      if (sandboxBalance < price) {
        return { ok: false, error: 'insufficient_balance', message: 'Balans yetarli emas.', balance: sandboxBalance, price, shortage: price - sandboxBalance };
      }
      sandboxBalance -= price;
      const order = createSandboxOrder(
        {
          request_id: reqId || null,
          product: 'rent',
          status: 'processing',
          title: item.name,
          price,
          item_id: item.id,
          category: item.category,
          name: item.name,
          collection: item.collection,
          num: item.num,
          image: item.image,
          days,
          start_at: null,
          end_at: null,
          seconds_left: 0,
          connected: false,
          extending: false,
          paid_total: price,
          extensions: [],
          can_extend: false,
        },
        fp
      );
      return { ok: true, order, balance: sandboxBalance };
    }

    case 'rent.extend': {
      const orderId = Number(params.order_id);
      const entry = sandboxOrders.get(orderId);
      if (!entry || entry.order.product !== 'rent') {
        return { ok: false, error: 'not_found', message: 'Ijara buyurtmasi topilmadi.' };
      }
      const updated = advanceSandboxOrderState(entry);
      if (updated.status !== 'active' || updated.extending || !updated.can_extend) {
        return { ok: false, error: 'invalid_state', message: 'Buyurtmani hozir uzaytirib bo‘lmaydi.' };
      }
      const days = Number(params.days);
      if (!Number.isInteger(days) || days < 1 || days > 90) {
        return { ok: false, error: 'invalid_days', message: 'Kunlar soni 1–90 oralig‘ida bo‘lishi kerak.' };
      }
      const reqId = params.request_id ? String(params.request_id) : `ext-${Date.now()}`;
      const item = RENT_ITEMS.find((i) => i.id === updated.item_id);
      const daily = item?.price_per_day || 1200;
      const extPrice = Math.round(daily * days * (days >= 7 ? 0.95 : 1));
      const maxPrice = Number(params.max_price || 0);
      if (maxPrice > 0 && extPrice > maxPrice) {
        return { ok: false, error: 'price_changed', message: 'Narx chegaradan yuqori.', price: extPrice };
      }
      if (sandboxBalance < extPrice) {
        return { ok: false, error: 'insufficient_balance', message: 'Balans yetarli emas.', balance: sandboxBalance, price: extPrice, shortage: extPrice - sandboxBalance };
      }
      sandboxBalance -= extPrice;
      entry.order.extending = true;
      entry.order.can_extend = false;
      entry.order.extensions = entry.order.extensions || [];
      entry.order.extensions.push({
        id: Math.floor(Math.random() * 9000) + 100,
        request_id: reqId,
        days,
        price: extPrice,
        status: 'processing',
        created_at: nowUnix(),
      });
      entry.order.updated_at = nowUnix();
      return { ok: true, order: structuredClone(entry.order), balance: sandboxBalance };
    }

    case 'rent.connect': {
      const orderId = Number(params.order_id);
      const entry = sandboxOrders.get(orderId);
      if (!entry || entry.order.product !== 'rent') {
        return { ok: false, error: 'not_found', message: 'Ijara buyurtmasi topilmadi.' };
      }
      const updated = advanceSandboxOrderState(entry);
      if (updated.status !== 'active') {
        return { ok: false, error: 'invalid_state', message: 'Faqat active holatidagi ijarani ulash mumkin.' };
      }
      const link = validateTonConnectLink(String(params.link || ''));
      if (!link) {
        return { ok: false, error: 'invalid_link', message: 'Fragment TON Connect havolasi tc:// bilan boshlanishi kerak.' };
      }
      entry.order.connected = true;
      entry.order.updated_at = nowUnix();
      return { ok: true, order: structuredClone(entry.order), balance: sandboxBalance };
    }

    case 'order': {
      let entry: StoredSandboxOrder | undefined;
      if (params.order_id) {
        const cleanId = Number(String(params.order_id).replace(/^W/i, ''));
        entry = sandboxOrders.get(cleanId);
      } else if (params.request_id) {
        const mappedId = requestIdIndex.get(String(params.request_id));
        if (mappedId !== undefined) entry = sandboxOrders.get(mappedId);
      } else {
        return { ok: false, error: 'missing_param', message: 'order_id yoki request_id yuborilishi kerak.', param: 'order_id' };
      }
      if (!entry) return { ok: false, error: 'not_found', message: 'Buyurtma topilmadi.' };
      return { ok: true, order: advanceSandboxOrderState(entry) };
    }

    case 'orders': {
      let list = Array.from(sandboxOrders.values()).map((e) => advanceSandboxOrderState(e));
      list.sort((a, b) => b.created_at - a.created_at);
      if (params.product) list = list.filter((o) => o.product === String(params.product));
      if (params.status) list = list.filter((o) => o.status === String(params.status));
      const page = Math.max(1, Number(params.page || 1));
      const limit = Math.min(100, Math.max(1, Number(params.limit || 20)));
      return {
        ok: true,
        orders: list.slice((page - 1) * limit, page * limit),
        total: list.length,
        page,
        pages: Math.max(1, Math.ceil(list.length / limit)),
        limit,
      };
    }

    default:
      return { ok: false, error: 'unknown_action', message: `Noma'lum amal: ${action}` };
  }
}
