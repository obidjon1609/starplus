import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { executeSandboxAction } from './sandboxProvider.ts';
import { getPartnerConfig, recordOrder, updateOrderSnapshot } from './store.ts';
import { calculateSellPrice, computeMaxPriceBuffer } from '../shared/pricing.ts';
import { generateRequestId } from '../shared/validation.ts';
import type { ProductKey, TpOrder } from '../shared/types.ts';

const TP_API_URL = 'https://trafikplus.uz/web_app/partner.php';
const MEDIA_CACHE_DIR = path.resolve(process.cwd(), 'data', 'media-cache');

const CACHEABLE_ACTIONS = new Set([
  'products',
  'price',
  'premium.list',
  'gift.list',
  'donat.list',
  'number.list',
  'nft.collections',
  'nft.list',
  'nft.item',
  'rent.collections',
  'rent.list',
  'rent.price',
]);

const PURCHASE_ACTIONS = new Set([
  'stars.buy',
  'post_stars.buy',
  'premium.buy',
  'gift.buy',
  'donat.buy',
  'number.buy',
  'nft.buy',
  'rent.create',
  'rent.extend',
]);

interface CacheEntry {
  expiresAt: number;
  data: Record<string, unknown>;
}

const catalogCache = new Map<string, CacheEntry>();
const inFlightReads = new Map<string, Promise<Record<string, unknown>>>();
const CATALOG_TTL_MS = 90_000; // 90 seconds per Section 16 recommendations
const SHORT_QUOTE_ACTIONS = new Set(['price', 'nft.item', 'rent.price']);

export function isLiveApiConfigured(): boolean {
  const key = (process.env.TP_API_KEY || '').trim();
  return key.startsWith('tpk_') && key.length >= 20 && !key.includes('SIZNING_KALITINGIZ');
}

function getCacheKey(action: string, params: Record<string, unknown>): string {
  return `${action}:${JSON.stringify(params)}`;
}

export function invalidateCatalogCache(prefix?: string): void {
  if (!prefix) {
    catalogCache.clear();
    return;
  }
  for (const key of catalogCache.keys()) {
    if (key.startsWith(prefix)) {
      catalogCache.delete(key);
    }
  }
}

let upstreamReadTail: Promise<void> = Promise.resolve();
let lastUpstreamReadAt = 0;

function enqueueUpstreamRead<T>(fn: () => Promise<T>): Promise<T> {
  const run = upstreamReadTail.then(async () => {
    const gap = Date.now() - lastUpstreamReadAt;
    if (gap < 150) {
      await new Promise((r) => setTimeout(r, 150 - gap));
    }
    try {
      return await fn();
    } finally {
      lastUpstreamReadAt = Date.now();
    }
  });
  upstreamReadTail = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

async function rawTpFetch(
  action: string,
  params: Record<string, unknown> = {},
  timeoutMs = 30_000,
  attempt = 0
): Promise<Record<string, unknown>> {
  const apiKey = (process.env.TP_API_KEY || '').trim();
  if (!isLiveApiConfigured()) {
    return executeSandboxAction(action, params);
  }

  try {
    const response = await fetch(TP_API_URL, {
      method: 'POST',
      headers: {
        'X-API-Key': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ action, ...params }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    const text = await response.text();
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (response.status === 429 || parsed.error === 'rate_limited') {
        const retryAfter = Number(response.headers.get('Retry-After') || parsed.retry_after || 1);
        if (attempt < 2 && !PURCHASE_ACTIONS.has(action)) {
          await new Promise((r) => setTimeout(r, Math.min(2000, Math.max(600, retryAfter * 1000))));
          return rawTpFetch(action, params, timeoutMs, attempt + 1);
        }
        return { ...parsed, ok: false, error: parsed.error || 'rate_limited', retry_after: retryAfter };
      }
      return parsed;
    } catch {
      if (attempt < 2 && !PURCHASE_ACTIONS.has(action)) {
        await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
        return rawTpFetch(action, params, timeoutMs, attempt + 1);
      }
      return { ok: false, error: 'bad_response', message: 'API javobi JSON formatida emas.' };
    }
  } catch (err) {
    if (attempt < 2 && !PURCHASE_ACTIONS.has(action)) {
      await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
      return rawTpFetch(action, params, timeoutMs, attempt + 1);
    }
    return {
      ok: false,
      error: 'network',
      message: err instanceof Error ? err.message : 'Tarmoq xatoligi',
    };
  }
}

/**
 * Unified TrafikPlus API call with:
 * - 90s catalog caching for *.list / products actions (10s for price/item quotes)
 * - Serialized & deduplicated upstream reads to prevent burst 429/WAF errors
 * - 180s timeout + idempotent order reconciliation for purchase actions (Section 4 & 17)
 */
export async function tpCall(
  action: string,
  params: Record<string, unknown> = {}
): Promise<Record<string, unknown>> {
  const isPurchase = PURCHASE_ACTIONS.has(action);
  const timeoutMs = isPurchase ? 180_000 : 30_000;

  if (CACHEABLE_ACTIONS.has(action)) {
    const key = getCacheKey(action, params);
    const cached = catalogCache.get(key);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.data;
    }
    const pending = inFlightReads.get(key);
    if (pending) {
      return pending;
    }
    const reqPromise = enqueueUpstreamRead(async () => {
      try {
        const fresh = await rawTpFetch(action, params, timeoutMs);
        if (fresh.ok === true) {
          const ttl = SHORT_QUOTE_ACTIONS.has(action) ? 10_000 : CATALOG_TTL_MS;
          catalogCache.set(key, { expiresAt: Date.now() + ttl, data: fresh });
        }
        return fresh;
      } finally {
        inFlightReads.delete(key);
      }
    });
    inFlightReads.set(key, reqPromise);
    return reqPromise;
  }

  let res = await rawTpFetch(action, params, timeoutMs);

  // Section 4 & 17: If purchase response was uncertain (network / bad_response / server_error),
  // NEVER generate a new request_id. Query `order` by request_id; retry with SAME request_id only if not_found.
  if (
    isPurchase &&
    res.ok === false &&
    typeof params.request_id === 'string' &&
    ['network', 'bad_response', 'server_error'].includes(String(res.error))
  ) {
    const check = await rawTpFetch('order', { request_id: params.request_id }, 30_000);
    if (check.ok === true) {
      res = check;
    } else if (check.error === 'not_found') {
      res = await rawTpFetch(action, params, timeoutMs);
    }
  }

  if (res.ok === true && res.order && typeof res.order === 'object') {
    const order = res.order as TpOrder;
    updateOrderSnapshot(order);
    if (action === 'nft.buy' || action === 'number.buy' || action === 'rent.create') {
      invalidateCatalogCache();
    }
  }

  return res;
}

/**
 * Executes a partner storefront purchase, applying partner markups,
 * automatic max_price protection, and persistent local order ledger recording.
 */
export async function executeStorePurchase(input: {
  product: ProductKey;
  params: Record<string, unknown>;
  requestId?: string;
  customerTelegramId?: number;
  customerName?: string;
  skipMaxPrice?: boolean;
  promoCode?: string;
}): Promise<{
  ok: boolean;
  status: number;
  order?: TpOrder;
  sellPrice?: number;
  costPrice?: number;
  profit?: number;
  promoDiscount?: number;
  balance?: number;
  error?: string;
  message?: string;
  extra?: Record<string, unknown>;
}> {
  const config = getPartnerConfig();
  const markupRule = config.markups[input.product];
  const requestId = input.requestId || generateRequestId(input.product.slice(0, 4));

  // Step 1: Quote live cost price first (Section 16 recommendation)
  let quotedCost = 0;
  if (['stars', 'post_stars', 'premium', 'gift', 'donat', 'number'].includes(input.product)) {
    const priceRes = await tpCall('price', { product: input.product, ...input.params });
    if (!priceRes.ok) {
      return {
        ok: false,
        status: 400,
        error: String(priceRes.error || 'bad_request'),
        message: String(priceRes.message || 'Narxni hisoblab bo‘lmadi'),
        extra: priceRes,
      };
    }
    quotedCost = Number(priceRes.price || 0);
  } else if (input.product === 'nft') {
    const itemRes = await tpCall('nft.item', { id: input.params.id });
    if (!itemRes.ok) {
      return {
        ok: false,
        status: 400,
        error: String(itemRes.error || 'not_found'),
        message: String(itemRes.message || 'NFT topilmadi'),
        extra: itemRes,
      };
    }
    const item = itemRes.item as { available?: boolean; price: number };
    if (item.available === false) {
      return { ok: false, status: 409, error: 'sold_out', message: 'Ushbu NFT gift allaqachon sotilgan.' };
    }
    quotedCost = Number(item.price || 0);
  } else if (input.product === 'rent') {
    const rentPriceRes = await tpCall('rent.price', {
      id: input.params.id,
      days: input.params.days,
    });
    if (!rentPriceRes.ok) {
      return {
        ok: false,
        status: 400,
        error: String(rentPriceRes.error || 'bad_request'),
        message: String(rentPriceRes.message || 'Ijara narxini hisoblab bo‘lmadi'),
        extra: rentPriceRes,
      };
    }
    quotedCost = Number(rentPriceRes.price || 0);
  }

  const maxPrice = input.skipMaxPrice
    ? undefined
    : computeMaxPriceBuffer(quotedCost, config.maxPriceTolerancePercent || 3);

  const actionMap: Record<ProductKey, string> = {
    stars: 'stars.buy',
    post_stars: 'post_stars.buy',
    premium: 'premium.buy',
    gift: 'gift.buy',
    donat: 'donat.buy',
    number: 'number.buy',
    nft: 'nft.buy',
    rent: 'rent.create',
  };

  const buyParams: Record<string, unknown> = {
    ...input.params,
    request_id: requestId,
  };
  if (maxPrice && maxPrice > 0) {
    buyParams.max_price = maxPrice;
  }

  const buyRes = await tpCall(actionMap[input.product], buyParams);
  if (!buyRes.ok || !buyRes.order) {
    const errCode = String(buyRes.error || 'server_error');
    const httpStatus =
      errCode === 'insufficient_balance'
        ? 402
        : errCode === 'price_changed' || errCode === 'sold_out' || errCode === 'busy' || errCode === 'duplicate_request'
          ? 409
          : errCode === 'recipient_not_found' || errCode === 'post_not_found' || errCode === 'comment_rejected'
            ? 422
            : 400;

    return {
      ok: false,
      status: httpStatus,
      error: errCode,
      message: String(buyRes.message || 'Xarid amalga oshmadi.'),
      extra: buyRes,
    };
  }

  const order = buyRes.order as TpOrder;
  const pricing = calculateSellPrice(order.price, markupRule);
  const { validateAndApplyPromo, incrementPromoUsage } = await import('./store');
  let finalSellPrice = pricing.sellPrice;
  let promoDiscount = 0;

  if (input.promoCode) {
    const promo = validateAndApplyPromo(input.promoCode, pricing.sellPrice, order.price);
    if (promo.valid) {
      finalSellPrice = promo.finalPrice;
      promoDiscount = promo.discountAmount;
      incrementPromoUsage(promo.code);
    }
  }

  recordOrder({
    requestId,
    order,
    sellPrice: finalSellPrice,
    customerTelegramId: input.customerTelegramId,
    customerName: input.customerName,
  });

  return {
    ok: true,
    status: 200,
    order,
    costPrice: order.price,
    sellPrice: finalSellPrice,
    profit: Math.max(0, finalSellPrice - order.price),
    promoDiscount,
    balance: typeof buyRes.balance === 'number' ? buyRes.balance : undefined,
  };
}

/**
 * Rewrites external TrafikPlus image URLs to our local caching proxy `/api/media?url=...`
 * to prevent 429 rate limits (Section 12 & 16).
 */
export function rewriteMediaUrl(rawUrl: string | undefined): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  if (rawUrl.startsWith('https://trafikplus.uz/web_app/i/')) {
    return `/api/media?url=${encodeURIComponent(rawUrl)}`;
  }
  return '';
}

export async function fetchAndCacheTpImage(
  rawUrl: string
): Promise<{ ok: true; filePath: string; contentType: string } | { ok: false; status: number }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, status: 400 };
  }

  // Strict SSRF allowlist: ONLY https://trafikplus.uz/web_app/i/...
  if (
    parsed.protocol !== 'https:' ||
    parsed.hostname !== 'trafikplus.uz' ||
    !parsed.pathname.startsWith('/web_app/i/')
  ) {
    return { ok: false, status: 403 };
  }

  if (!fs.existsSync(MEDIA_CACHE_DIR)) {
    fs.mkdirSync(MEDIA_CACHE_DIR, { recursive: true });
  }

  const hash = crypto.createHash('sha256').update(parsed.toString()).digest('hex');
  const safePath = path.resolve(MEDIA_CACHE_DIR, `${hash}.jpg`);
  if (!safePath.startsWith(MEDIA_CACHE_DIR + path.sep)) {
    return { ok: false, status: 403 };
  }

  if (fs.existsSync(safePath)) {
    return { ok: true, filePath: safePath, contentType: 'image/jpeg' };
  }

  try {
    const r = await fetch(parsed.toString(), { signal: AbortSignal.timeout(15_000) });
    if (!r.ok) {
      return { ok: false, status: r.status };
    }
    const contentType = r.headers.get('content-type') || 'image/jpeg';
    if (!contentType.startsWith('image/')) {
      return { ok: false, status: 415 };
    }
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 5 * 1024 * 1024) {
      return { ok: false, status: 413 };
    }
    fs.writeFileSync(safePath, buf);
    return { ok: true, filePath: safePath, contentType };
  } catch {
    return { ok: false, status: 502 };
  }
}

const LOTTIE_CACHE_DIR = path.resolve(process.cwd(), 'data', 'lottie-cache');
const inFlightLottie = new Map<
  string,
  Promise<{ ok: true; filePath: string } | { ok: false; status: number }>
>();

/**
 * Fetches and caches official Telegram Collectible Lottie animation JSON from Fragment
 * (https://nft.fragment.com/gift/<slug>.lottie.json). Strictly allowlisted by slug format.
 */
export async function fetchAndCacheFragmentLottie(
  rawSlug: string
): Promise<{ ok: true; filePath: string } | { ok: false; status: number }> {
  const slug = String(rawSlug || '').trim().toLowerCase();
  if (!/^[a-z0-9]{2,40}-[0-9]{1,10}$/.test(slug)) {
    return { ok: false, status: 400 };
  }

  if (!fs.existsSync(LOTTIE_CACHE_DIR)) {
    fs.mkdirSync(LOTTIE_CACHE_DIR, { recursive: true });
  }

  const safePath = path.resolve(LOTTIE_CACHE_DIR, `${slug}.lottie.json`);
  if (!safePath.startsWith(LOTTIE_CACHE_DIR + path.sep)) {
    return { ok: false, status: 403 };
  }

  if (fs.existsSync(safePath)) {
    return { ok: true, filePath: safePath };
  }

  const pending = inFlightLottie.get(slug);
  if (pending) {
    return pending;
  }

  const promise = (async (): Promise<
    { ok: true; filePath: string } | { ok: false; status: number }
  > => {
    try {
      const targetUrl = `https://nft.fragment.com/gift/${slug}.lottie.json`;
      const r = await fetch(targetUrl, { signal: AbortSignal.timeout(15_000) });
      if (!r.ok) {
        return { ok: false, status: r.status === 404 ? 404 : 502 };
      }
      const text = await r.text();
      if (text.length > 3 * 1024 * 1024) {
        return { ok: false, status: 413 };
      }
      // Verify valid JSON structure containing Lottie layers before caching
      const parsed = JSON.parse(text) as { layers?: unknown[]; v?: string };
      if (!parsed || !Array.isArray(parsed.layers)) {
        return { ok: false, status: 502 };
      }
      fs.writeFileSync(safePath, text, 'utf8');
      return { ok: true, filePath: safePath };
    } catch {
      return { ok: false, status: 502 };
    } finally {
      inFlightLottie.delete(slug);
    }
  })();

  inFlightLottie.set(slug, promise);
  return promise;
}

