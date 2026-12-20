import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  getBotStatus,
  handleTelegramWebhookRequest,
  initializeTelegramBot,
  restartTelegramBot,
  simulateBotCommand,
} from './src/server/bot.ts';
import {
  changeAdminPasscode,
  claimAdminPasscode,
  clearBotActivity,
  createLocalCustomOrder,
  getAdminAuthStatus,
  getBotActivity,
  getLocalOrders,
  getPartnerConfig,
  getPublicStoreSettings,
  incrementPromoUsage,
  isValidAdminToken,
  resetPartnerConfig,
  revokeAdminToken,
  updatePartnerConfig,
  validateAndApplyPromo,
  verifyAdminPasscode,
} from './src/server/store.ts';
import { verifyTelegramInitData } from './src/server/telegramAuth.ts';
import {
  executeStorePurchase,
  fetchAndCacheFragmentLottie,
  fetchAndCacheTpImage,
  isLiveApiConfigured,
  rewriteMediaUrl,
  tpCall,
} from './src/server/tpClient.ts';
import { calculateSellPrice, computeMaxPriceBuffer, mapTpErrorToUzbek } from './src/shared/pricing.ts';
import {
  generateRequestId,
  normalizePostLink,
  normalizeTelegramUsername,
  validateGiftComment,
  validatePlayerId,
  validateRequestId,
  validateTonConnectLink,
} from './src/shared/validation.ts';
import type {
  ProductKey,
  PurchaseProductKey,
  TpDonatGame,
  TpGiftItem,
  TpNftCollection,
  TpNftItem,
  TpNumberCountry,
  TpOrder,
  TpProductSummary,
  TpRentItem,
} from './src/shared/types.ts';

// Production stays on 3000 (the Railway domain targets it); LOCAL_PORT is for the dev preview only.
const PORT = Number(process.env.LOCAL_PORT) || 3000;

function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction): void {
  if (!isValidAdminToken(req.header('Authorization'))) {
    res.status(401).json({ ok: false, error: 'unauthorized', message: 'Hamkor kabinetiga kirish talab qilinadi.' });
    return;
  }
  next();
}

function getTelegramUser(req: express.Request) {
  const initData = req.header('X-Telegram-Init-Data');
  const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  return verifyTelegramInitData(initData, botToken);
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '256kb' }));
  app.use(express.urlencoded({ extended: false }));

  // ── Health & Telegram Webhook ──────────────────────────────────────
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, mode: isLiveApiConfigured() ? 'live' : 'sandbox' });
  });

  app.post('/api/telegram/webhook', (req, res) => {
    void handleTelegramWebhookRequest(req, res);
  });

  // ── Media & Fragment Official Lottie Caching Proxy ─────────────────
  app.get('/api/media', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const result = await fetchAndCacheTpImage(rawUrl);
    if (!result.ok) {
      res.status('status' in result ? result.status : 502).end();
      return;
    }
    res.setHeader('Content-Type', result.contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(result.filePath);
  });

  app.get('/api/nft-lottie/:slug', async (req, res) => {
    const slug = String(req.params.slug || '');
    const result = await fetchAndCacheFragmentLottie(slug);
    if (!result.ok) {
      res.status('status' in result ? result.status : 502).end();
      return;
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    res.sendFile(result.filePath);
  });

  // ── Storefront Bootstrap (strictly public fields; NO promoCodes / credentials) ──
  app.get('/api/storefront/bootstrap', async (req, res) => {
    const config = getPartnerConfig();
    const settings = getPublicStoreSettings();
    const tgUser = getTelegramUser(req);
    const productsRes = await tpCall('products');
    const rawProducts = (productsRes.products as TpProductSummary[] | undefined) || [];

    const products = rawProducts
      .filter((p) => config.enabledProducts[p.product] !== false)
      .map((p) => {
        if (p.product === 'stars' || p.product === 'post_stars') {
          const base = Number(p.price_per_star || 0);
          const rule = config.markups[p.product];
          const sellPerStar = Math.round(base * (1 + (rule?.percent || 0) / 100));
          return { ...p, sell_price_per_star: sellPerStar };
        }
        if (p.product === 'premium' && Array.isArray(p.packages)) {
          return {
            ...p,
            packages: p.packages.map((pkg) => ({
              ...pkg,
              sell_price: calculateSellPrice(pkg.price, config.markups.premium).sellPrice,
            })),
          };
        }
        return p;
      });

    res.json({
      ok: true,
      storeName: config.storeName,
      supportUsername: config.supportUsername,
      botUsername: config.botUsername,
      welcomeMessage: config.welcomeMessage,
      markups: config.markups,
      settings,
      apiMode: isLiveApiConfigured() ? 'live' : 'sandbox',
      telegramUser: tgUser,
      products,
    });
  });

  // ── Catalog Endpoints (with Partner Markup applied) ────────────────
  app.get('/api/catalog/premium', async (_req, res) => {
    const config = getPartnerConfig();
    const raw = await tpCall('premium.list');
    if (!raw.ok) {
      res.status(400).json(raw);
      return;
    }
    const packages = ((raw.packages as Array<{ months: number; title: string; price: number }>) || []).map((pkg) => ({
      months: pkg.months,
      title: pkg.title,
      sellPrice: calculateSellPrice(pkg.price, config.markups.premium).sellPrice,
    }));
    res.json({ ok: true, packages, currency: 'UZS' });
  });

  app.get('/api/catalog/gift', async (_req, res) => {
    const config = getPartnerConfig();
    const raw = await tpCall('gift.list');
    if (!raw.ok) {
      res.status(400).json(raw);
      return;
    }
    const gifts = ((raw.gifts as TpGiftItem[]) || []).map((g) => ({
      ...g,
      sellPrice: calculateSellPrice(g.price, config.markups.gift).sellPrice,
    }));
    res.json({ ok: true, gifts, currency: 'UZS' });
  });

  app.get('/api/catalog/donat', async (req, res) => {
    const config = getPartnerConfig();
    const gameId = req.query.game_id ? Number(req.query.game_id) : undefined;
    const raw = await tpCall('donat.list', gameId ? { game_id: gameId } : {});
    if (!raw.ok) {
      res.status(400).json(raw);
      return;
    }
    const games = ((raw.games as TpDonatGame[]) || []).map((g) => ({
      ...g,
      packages: g.packages.map((p) => ({
        ...p,
        sellPrice: calculateSellPrice(p.price, config.markups.donat).sellPrice,
      })),
    }));
    res.json({ ok: true, games, currency: 'UZS' });
  });

  app.get('/api/catalog/number', async (_req, res) => {
    const config = getPartnerConfig();
    const raw = await tpCall('number.list');
    if (!raw.ok) {
      res.status(400).json(raw);
      return;
    }
    const countries = ((raw.countries as TpNumberCountry[]) || []).map((c) => ({
      ...c,
      sellPrice: calculateSellPrice(c.price, config.markups.number).sellPrice,
    }));
    res.json({ ok: true, countries, currency: 'UZS' });
  });

  app.get('/api/catalog/nft', async (req, res) => {
    const config = getPartnerConfig();
    const colRaw = await tpCall('nft.collections');
    const listRaw = await tpCall('nft.list', {
      collection: typeof req.query.collection === 'string' && req.query.collection ? req.query.collection : undefined,
      search: typeof req.query.search === 'string' && req.query.search ? req.query.search : undefined,
      sort: typeof req.query.sort === 'string' ? req.query.sort : 'price_asc',
      page: req.query.page ? Number(req.query.page) : 1,
      limit: Math.min(100, Math.max(1, req.query.limit ? Number(req.query.limit) : 100)),
    });

    if (!listRaw.ok) {
      res.status(400).json(listRaw);
      return;
    }

    const collections = ((colRaw.collections as TpNftCollection[]) || []).map((c) => ({
      ...c,
      image: rewriteMediaUrl(c.image),
      minSellPrice: calculateSellPrice(c.min_price, config.markups.nft).sellPrice,
    }));

    const items = ((listRaw.items as TpNftItem[]) || []).map((item) => ({
      ...item,
      image: rewriteMediaUrl(item.image),
      sellPrice: calculateSellPrice(item.price, config.markups.nft).sellPrice,
    }));

    res.json({
      ok: true,
      collections,
      items,
      total: listRaw.total,
      page: listRaw.page,
      pages: listRaw.pages,
      ready: listRaw.ready,
      sale_open: listRaw.sale_open,
    });
  });

  app.get('/api/catalog/rent', async (req, res) => {
    const config = getPartnerConfig();
    const category = req.query.category === 'username' ? 'username' : req.query.category === 'gift' ? 'gift' : undefined;
    const colRaw = await tpCall('rent.collections', category ? { category } : {});
    const listRaw = await tpCall('rent.list', {
      category,
      collection: typeof req.query.collection === 'string' && req.query.collection ? req.query.collection : undefined,
      search: typeof req.query.search === 'string' && req.query.search ? req.query.search : undefined,
      sort: typeof req.query.sort === 'string' ? req.query.sort : 'price_asc',
      page: req.query.page ? Number(req.query.page) : 1,
      limit: Math.min(100, Math.max(1, req.query.limit ? Number(req.query.limit) : 50)),
    });

    if (!listRaw.ok) {
      res.status(400).json(listRaw);
      return;
    }

    const collections = ((colRaw.collections as TpNftCollection[]) || []).map((c) => ({
      ...c,
      image: rewriteMediaUrl(c.image),
      minSellPrice: calculateSellPrice(c.min_price, config.markups.rent).sellPrice,
    }));

    const items = ((listRaw.items as TpRentItem[]) || []).map((item) => ({
      ...item,
      image: rewriteMediaUrl(item.image),
      sellPricePerDay: calculateSellPrice(item.price_per_day, config.markups.rent).sellPrice,
    }));

    res.json({
      ok: true,
      collections,
      items,
      total: Number(listRaw.total || items.length),
      page: Number(listRaw.page || 1),
      pages: Number(listRaw.pages || 1),
      categories: listRaw.categories || ['gift', 'username'],
    });
  });

  // ── Live Quote (Price Check + Promo Validation) ────────────────────
  app.post('/api/quote', async (req, res) => {
    const config = getPartnerConfig();
    const { product, promoCode, offerId, ...params } = req.body as {
      product: PurchaseProductKey;
      promoCode?: string;
      offerId?: string;
      [key: string]: unknown;
    };
    if (!product) {
      res.status(400).json({ ok: false, error: 'missing_param', message: 'product parametri majburiy.' });
      return;
    }

    if (config.maintenanceMode) {
      res.json({
        ok: false,
        available: false,
        error: 'maintenance',
        message: config.maintenanceMessage,
      });
      return;
    }

    if (product === 'custom') {
      const offer = config.customOffers.find((o) => o.id === String(offerId || '') && o.enabled);
      if (!offer) {
        res.json({
          ok: false,
          available: false,
          error: 'not_found',
          message: 'Maxsus taklif topilmadi yoki o‘chirilgan.',
        });
        return;
      }
      const promo = validateAndApplyPromo(promoCode, offer.priceUzs, 0);
      res.json({
        ok: true,
        product,
        available: true,
        sellPrice: promo.finalPrice,
        originalSellPrice: offer.priceUzs,
        promoApplied: promo.valid ? promo.code : undefined,
        promoDiscount: promo.discountAmount,
        promoError: promo.error,
        currency: 'UZS',
      });
      return;
    }

    if (config.enabledProducts[product] === false) {
      res.json({
        ok: false,
        available: false,
        error: 'product_disabled',
        message: 'Ushbu xizmat admin paneldan vaqtincha o‘chirilgan.',
      });
      return;
    }

    let costPrice = 0;
    let sellPrice = 0;
    let available = true;
    let saleOpen = true;
    let days: unknown;

    if (product === 'rent') {
      const requestedDays = Number(params.days || 1);
      if (requestedDays > config.rentMaxDays) {
        res.json({
          ok: false,
          available: false,
          error: 'invalid_days',
          message: `Maksimal ijara muddati ${config.rentMaxDays} kun etib belgilangan.`,
        });
        return;
      }
      const raw = await tpCall('rent.price', {
        id: params.id ? Number(params.id) : undefined,
        order_id: params.order_id ? Number(params.order_id) : undefined,
        days: requestedDays,
      });
      if (!raw.ok) {
        const g = mapTpErrorToUzbek(String(raw.error || ''), String(raw.message || ''), raw as Record<string, number>);
        res.json({ ok: false, available: false, error: raw.error, message: g.description, guidance: g });
        return;
      }
      const calc = calculateSellPrice(Number(raw.price || 0), config.markups.rent);
      costPrice = calc.costPrice;
      sellPrice = calc.sellPrice;
      days = raw.days;
    } else if (product === 'nft') {
      const raw = await tpCall('nft.item', { id: String(params.id || '') });
      if (!raw.ok || !raw.item) {
        res.json({ ok: false, available: false, error: raw.error || 'not_found', message: 'NFT topilmadi.' });
        return;
      }
      const item = raw.item as TpNftItem;
      const calc = calculateSellPrice(item.price, config.markups.nft);
      costPrice = calc.costPrice;
      sellPrice = calc.sellPrice;
      available = item.available !== false;
      saleOpen = raw.sale_open !== false;
    } else {
      if (product === 'stars') {
        const amt = Number(params.amount || 0);
        if (amt < config.starsMin || amt > config.starsMax) {
          res.json({
            ok: false,
            available: false,
            error: 'invalid_amount',
            message: `Stars miqdori ${config.starsMin} dan ${config.starsMax} gacha bo‘lishi kerak.`,
          });
          return;
        }
      }
      const raw = await tpCall('price', { product, ...params });
      if (!raw.ok) {
        const g = mapTpErrorToUzbek(String(raw.error || ''), String(raw.message || ''), raw as Record<string, number>);
        res.json({ ok: false, error: raw.error, message: g.description, guidance: g });
        return;
      }
      const calc = calculateSellPrice(Number(raw.price || 0), config.markups[product]);
      costPrice = calc.costPrice;
      sellPrice = calc.sellPrice;
    }

    const promo = validateAndApplyPromo(promoCode, sellPrice, costPrice);
    res.json({
      ok: true,
      product,
      available,
      sale_open: saleOpen,
      days,
      sellPrice: promo.finalPrice,
      originalSellPrice: sellPrice,
      promoApplied: promo.valid ? promo.code : undefined,
      promoDiscount: promo.discountAmount,
      promoError: promo.error,
      currency: 'UZS',
    });
  });

  // ── Idempotent Purchase Endpoint ───────────────────────────────────
  app.post('/api/purchase', async (req, res) => {
    const config = getPartnerConfig();
    const body = req.body as {
      product?: PurchaseProductKey;
      requestId?: string;
      promoCode?: string;
      offerId?: string;
      username?: string;
      post?: string;
      amount?: number;
      months?: number;
      gift_id?: number;
      comment?: string;
      package_id?: number;
      player_id?: string;
      country?: string;
      id?: string | number;
      recipient?: string;
      days?: number;
    };

    if (config.maintenanceMode) {
      res.status(503).json({
        ok: false,
        error: 'maintenance',
        message: config.maintenanceMessage,
      });
      return;
    }

    const product = body.product;
    if (!product) {
      res.status(400).json({ ok: false, error: 'missing_param', message: 'Mahsulot turi ko‘rsatilmagan.' });
      return;
    }

    const requestId = body.requestId ? validateRequestId(body.requestId) : generateRequestId(product.slice(0, 4));
    if (!requestId) {
      res.status(400).json({ ok: false, error: 'invalid_request_id', message: 'request_id formati noto‘g‘ri.' });
      return;
    }

    const tgUser = getTelegramUser(req);

    // Custom admin-defined storefront offer purchase
    if (product === 'custom') {
      const offer = config.customOffers.find((o) => o.id === String(body.offerId || '') && o.enabled);
      if (!offer) {
        res.status(404).json({ ok: false, error: 'not_found', message: 'Maxsus taklif topilmadi yoki o‘chirilgan.' });
        return;
      }
      let cleanRecipient: string | undefined;
      if (offer.requiresRecipient) {
        const parsed = normalizeTelegramUsername(String(body.username || body.recipient || ''));
        if (!parsed) {
          res.status(400).json({ ok: false, error: 'invalid_recipient', message: 'Telegram username noto‘g‘ri (@durov).' });
          return;
        }
        cleanRecipient = parsed;
      }
      const promo = validateAndApplyPromo(body.promoCode, offer.priceUzs, 0);
      if (body.promoCode && promo.error) {
        res.status(400).json({ ok: false, error: 'invalid_promo', message: promo.error });
        return;
      }
      if (promo.valid) {
        incrementPromoUsage(promo.code);
      }
      const record = createLocalCustomOrder({
        requestId,
        offer,
        finalPrice: promo.finalPrice,
        recipient: cleanRecipient,
        customerTelegramId: tgUser?.id,
        customerName: tgUser?.username || tgUser?.first_name || 'WebApp Mijoz',
      });
      res.json({
        ok: true,
        requestId,
        order: record.order,
        sellPrice: record.sellPrice,
      });
      return;
    }

    if (config.enabledProducts[product] === false) {
      res.status(403).json({
        ok: false,
        error: 'product_disabled',
        message: 'Ushbu xizmat bo‘limi admin tomonidan vaqtincha o‘chirilgan.',
      });
      return;
    }

    const params: Record<string, unknown> = {};

    if (product === 'stars') {
      const username = normalizeTelegramUsername(String(body.username || ''));
      if (!username) {
        res.status(400).json({ ok: false, error: 'invalid_recipient', message: 'Telegram username noto‘g‘ri (@durov).' });
        return;
      }
      const amount = Number(body.amount);
      if (!Number.isInteger(amount) || amount < config.starsMin || amount > config.starsMax) {
        res.status(400).json({
          ok: false,
          error: 'invalid_amount',
          message: `Stars miqdori ${config.starsMin}–${config.starsMax} oralig‘ida bo‘lishi kerak.`,
        });
        return;
      }
      params.username = username;
      params.amount = amount;
    } else if (product === 'post_stars') {
      const post = normalizePostLink(String(body.post || ''));
      if (!post) {
        res.status(400).json({ ok: false, error: 'invalid_post_link', message: 'Post havolasi noto‘g‘ri (https://t.me/kanal/123).' });
        return;
      }
      const amount = Number(body.amount);
      if (!Number.isInteger(amount) || amount < 1 || amount > 100000) {
        res.status(400).json({ ok: false, error: 'invalid_amount', message: 'Stars miqdori 1–100000 oralig‘ida bo‘lishi kerak.' });
        return;
      }
      params.post = post;
      params.amount = amount;
    } else if (product === 'premium') {
      const username = normalizeTelegramUsername(String(body.username || ''));
      if (!username) {
        res.status(400).json({ ok: false, error: 'invalid_recipient', message: 'Telegram username noto‘g‘ri.' });
        return;
      }
      const months = Number(body.months);
      if (![3, 6, 12].includes(months)) {
        res.status(400).json({ ok: false, error: 'invalid_months', message: 'Faqat 3, 6 yoki 12 oylik obuna mavjud.' });
        return;
      }
      params.username = username;
      params.months = months;
    } else if (product === 'gift') {
      const username = normalizeTelegramUsername(String(body.username || ''));
      if (!username) {
        res.status(400).json({ ok: false, error: 'invalid_recipient', message: 'Telegram username noto‘g‘ri.' });
        return;
      }
      const commentCheck = validateGiftComment(body.comment);
      if (!commentCheck.valid) {
        res.status(400).json({ ok: false, error: 'comment_rejected', message: 'Izoh 200 belgidan oshmasligi kerak.' });
        return;
      }
      params.gift_id = Number(body.gift_id);
      params.username = username;
      if (commentCheck.cleaned) params.comment = commentCheck.cleaned;
    } else if (product === 'donat') {
      const playerId = validatePlayerId(String(body.player_id || ''));
      if (!playerId) {
        res.status(400).json({ ok: false, error: 'invalid_player_id', message: 'O‘yinchi ID 4–20 ta raqamdan iborat bo‘lishi kerak.' });
        return;
      }
      params.package_id = Number(body.package_id);
      params.player_id = playerId;
    } else if (product === 'number') {
      const country = String(body.country || '').trim().toUpperCase();
      if (!country) {
        res.status(400).json({ ok: false, error: 'missing_param', message: 'Davlat tanlanmagan.' });
        return;
      }
      params.country = country;
    } else if (product === 'nft') {
      const recipient = normalizeTelegramUsername(String(body.recipient || ''));
      if (!recipient) {
        res.status(400).json({ ok: false, error: 'invalid_recipient', message: 'Qabul qiluvchi username noto‘g‘ri.' });
        return;
      }
      if (!body.id) {
        res.status(400).json({ ok: false, error: 'missing_param', message: 'NFT gift tanlanmagan.' });
        return;
      }
      params.id = String(body.id);
      params.recipient = recipient;
    } else if (product === 'rent') {
      const days = Number(body.days);
      if (!Number.isInteger(days) || days < 1 || days > config.rentMaxDays) {
        res.status(400).json({
          ok: false,
          error: 'invalid_days',
          message: `Ijara kunlari 1–${config.rentMaxDays} oralig‘ida bo‘lishi kerak.`,
        });
        return;
      }
      if (!body.id) {
        res.status(400).json({ ok: false, error: 'missing_param', message: 'Ijara mahsuloti tanlanmagan.' });
        return;
      }
      params.id = Number(body.id);
      params.days = days;
    } else {
      res.status(400).json({ ok: false, error: 'invalid_param', message: 'Noto‘g‘ri mahsulot turi.' });
      return;
    }

    const result = await executeStorePurchase({
      product,
      params,
      requestId,
      promoCode: body.promoCode,
      customerTelegramId: tgUser?.id,
      customerName: tgUser?.username || tgUser?.first_name || 'WebApp Mijoz',
    });

    if (!result.ok || !result.order) {
      const guidance = mapTpErrorToUzbek(
        result.error || 'server_error',
        result.message,
        result.extra as Record<string, number>
      );
      res.status(result.status).json({
        ok: false,
        error: result.error,
        message: guidance.description,
        guidance,
        requestId,
      });
      return;
    }

    res.json({
      ok: true,
      requestId,
      order: {
        ...result.order,
        image: rewriteMediaUrl(result.order.image),
      },
      sellPrice: result.sellPrice,
      promoDiscount: result.promoDiscount,
    });
  });

  // ── Orders & Post-Purchase Actions ─────────────────────────────────
  app.get('/api/orders', async (req, res) => {
    const product = typeof req.query.product === 'string' && req.query.product ? req.query.product : undefined;
    const status = typeof req.query.status === 'string' && req.query.status ? req.query.status : undefined;

    const tpOrdersRes = await tpCall('orders', { product: product === 'custom' ? undefined : product, status, limit: 50 });
    const localOrders = getLocalOrders({ product, status });
    const localMap = new Map(localOrders.map((o) => [o.tpOrderId, o]));
    const config = getPartnerConfig();

    const rawOrders = product === 'custom' ? [] : ((tpOrdersRes.orders as TpOrder[] | undefined) || []);
    const upstreamOrders = rawOrders.map((ord) => {
      const local = localMap.get(ord.id);
      const sellPrice =
        local?.sellPrice ||
        (ord.product !== 'custom'
          ? calculateSellPrice(ord.price, config.markups[ord.product as ProductKey]).sellPrice
          : ord.price);
      return {
        ...ord,
        image: rewriteMediaUrl(ord.image),
        sellPrice,
      };
    });

    const customOrders = localOrders
      .filter((o) => o.product === 'custom')
      .map((o) => ({
        ...o.order,
        sellPrice: o.sellPrice,
      }));

    const merged = [...customOrders, ...upstreamOrders].sort((a, b) => b.created_at - a.created_at);
    res.json({ ok: true, orders: merged, total: merged.length });
  });

  app.get('/api/orders/:id', async (req, res) => {
    const orderId = Number(String(req.params.id).replace(/^W/i, ''));
    if (!Number.isInteger(orderId) || orderId <= 0) {
      res.status(400).json({ ok: false, error: 'invalid_param', message: 'Buyurtma raqami noto‘g‘ri.' });
      return;
    }
    const localCustom = getLocalOrders().find((o) => o.tpOrderId === orderId && o.product === 'custom');
    if (localCustom) {
      res.json({ ok: true, order: localCustom.order, sellPrice: localCustom.sellPrice });
      return;
    }
    const raw = await tpCall('order', { order_id: orderId });
    if (!raw.ok || !raw.order) {
      res.status(404).json(raw);
      return;
    }
    const ord = raw.order as TpOrder;
    const config = getPartnerConfig();
    const local = getLocalOrders().find((o) => o.tpOrderId === ord.id);
    const sellPrice =
      local?.sellPrice ||
      (ord.product !== 'custom'
        ? calculateSellPrice(ord.price, config.markups[ord.product as ProductKey]).sellPrice
        : ord.price);

    res.json({
      ok: true,
      order: { ...ord, image: rewriteMediaUrl(ord.image) },
      sellPrice,
    });
  });

  app.post('/api/orders/:id/number-code', async (req, res) => {
    const orderId = Number(String(req.params.id).replace(/^W/i, ''));
    const raw = await tpCall('number.code', { order_id: orderId });
    if (!raw.ok) {
      const guidance = mapTpErrorToUzbek(String(raw.error || ''), String(raw.message || ''));
      res.status(raw.error === 'not_found' ? 404 : 409).json({
        ok: false,
        error: raw.error,
        message: guidance.description,
        guidance,
      });
      return;
    }
    res.json({
      ok: true,
      code: raw.code,
      password: raw.password || null,
      order: raw.order,
    });
  });

  app.post('/api/orders/:id/rent-connect', async (req, res) => {
    const orderId = Number(String(req.params.id).replace(/^W/i, ''));
    const link = validateTonConnectLink(String(req.body?.link || ''));
    if (!link) {
      res.status(400).json({
        ok: false,
        error: 'invalid_link',
        message: 'Fragment TON Connect havolasi tc:// bilan boshlanishi kerak.',
      });
      return;
    }
    const raw = await tpCall('rent.connect', { order_id: orderId, link });
    if (!raw.ok) {
      const guidance = mapTpErrorToUzbek(String(raw.error || ''), String(raw.message || ''));
      res.status(400).json({ ok: false, error: raw.error, message: guidance.description, guidance });
      return;
    }
    res.json({ ok: true, order: raw.order });
  });

  app.post('/api/orders/:id/rent-extend', async (req, res) => {
    const orderId = Number(String(req.params.id).replace(/^W/i, ''));
    const days = Number(req.body?.days || 0);
    const config = getPartnerConfig();
    if (!Number.isInteger(days) || days < 1 || days > config.rentMaxDays) {
      res.status(400).json({
        ok: false,
        error: 'invalid_days',
        message: `Kunlar soni 1–${config.rentMaxDays} oralig‘ida bo‘lishi kerak.`,
      });
      return;
    }
    const priceCheck = await tpCall('rent.price', { order_id: orderId, days });
    if (!priceCheck.ok) {
      res.status(400).json({ ok: false, error: priceCheck.error, message: priceCheck.message });
      return;
    }
    const maxPrice = computeMaxPriceBuffer(Number(priceCheck.price || 0), config.maxPriceTolerancePercent || 3);
    const requestId = validateRequestId(String(req.body?.requestId || '')) || generateRequestId('ext');
    const raw = await tpCall('rent.extend', { order_id: orderId, days, max_price: maxPrice, request_id: requestId });
    if (!raw.ok) {
      const guidance = mapTpErrorToUzbek(String(raw.error || ''), String(raw.message || ''));
      res.status(400).json({ ok: false, error: raw.error, message: guidance.description, guidance });
      return;
    }
    const sellAddition = calculateSellPrice(Number(priceCheck.price || 0), config.markups.rent).sellPrice;
    res.json({ ok: true, order: raw.order, sellAddition });
  });

  // ── Partner Kabineti & Bot Control Routes (Auth Protected) ─────────
  app.get('/api/admin/auth-status', (req, res) => {
    const status = getAdminAuthStatus();
    const authenticated = isValidAdminToken(req.header('Authorization'));
    res.json({ ok: true, ...status, authenticated });
  });

  app.post('/api/admin/claim', (req, res) => {
    const passcode = String(req.body?.passcode || '');
    const result = claimAdminPasscode(passcode);
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  app.post('/api/admin/login', (req, res) => {
    const passcode = String(req.body?.passcode || '');
    const result = verifyAdminPasscode(passcode);
    if (!result.ok) {
      res.status(401).json(result);
      return;
    }
    res.json(result);
  });

  app.post('/api/admin/logout', (req, res) => {
    revokeAdminToken(req.header('Authorization'));
    res.json({ ok: true });
  });

  app.post('/api/admin/change-passcode', requireAdmin, (req, res) => {
    const currentPasscode = String(req.body?.currentPasscode || '');
    const newPasscode = String(req.body?.newPasscode || '');
    const result = changeAdminPasscode(currentPasscode, newPasscode);
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  app.get('/api/admin/overview', requireAdmin, async (_req, res) => {
    const [meRes, balRes] = await Promise.all([tpCall('me'), tpCall('balance')]);
    const orders = getLocalOrders();
    const totalRevenue = orders
      .filter((o) => o.status !== 'failed')
      .reduce((acc, o) => acc + o.sellPrice, 0);
    const totalProfit = orders
      .filter((o) => o.status !== 'failed')
      .reduce((acc, o) => acc + o.profit, 0);

    res.json({
      ok: true,
      liveApiConfigured: isLiveApiConfigured(),
      me: meRes.ok ? meRes : null,
      balance: balRes.ok ? balRes.balance : null,
      config: getPartnerConfig(),
      botStatus: getBotStatus(),
      botActivity: getBotActivity(20),
      stats: {
        ordersCount: orders.length,
        totalRevenue,
        totalProfit,
      },
      recentLedger: orders.slice(0, 50),
    });
  });

  app.put('/api/admin/config', requireAdmin, async (req, res) => {
    const updated = updatePartnerConfig(req.body || {});
    res.json({ ok: true, config: updated, botStatus: getBotStatus() });
  });

  app.post('/api/admin/config/reset', requireAdmin, async (_req, res) => {
    const config = resetPartnerConfig();
    const botStatus = await restartTelegramBot();
    res.json({ ok: true, config, botStatus });
  });

  app.post('/api/admin/bot/restart', requireAdmin, async (_req, res) => {
    const botStatus = await restartTelegramBot();
    res.json({ ok: true, botStatus });
  });

  app.post('/api/admin/activity/clear', requireAdmin, (_req, res) => {
    clearBotActivity();
    res.json({ ok: true });
  });

  app.post('/api/admin/bot/simulate', requireAdmin, async (req, res) => {
    const command = String(req.body?.command || '/start');
    const result = await simulateBotCommand(command);
    res.json({ ok: true, ...result });
  });

  // ── Vite / Static Frontend Serving ─────────────────────────────────
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`StarPulse server listening on http://0.0.0.0:${PORT}`);
    void initializeTelegramBot();
  });
}

void startServer();
