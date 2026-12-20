import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  applyPromoDiscount,
  DEFAULT_ENABLED_PRODUCTS,
  DEFAULT_MARKUPS,
  DEFAULT_PARTNER_CONFIG,
} from '../shared/pricing.ts';
import type {
  AnnouncementConfig,
  CustomBotCommand,
  CustomOffer,
  EnabledProductsConfig,
  LocalOrderRecord,
  MarkupConfig,
  PartnerConfig,
  ProductKey,
  PromoCodeRule,
  PublicStoreSettings,
  TpOrder,
} from '../shared/types.ts';

interface AdminCredential {
  salt: string;
  hash: string;
  createdAt: number;
}

interface PersistedState {
  config: PartnerConfig;
  adminCredential: AdminCredential | null;
  orders: LocalOrderRecord[];
  botActivity: Array<{
    id: string;
    telegramId: number;
    username: string;
    command: string;
    summary: string;
    createdAt: number;
  }>;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_FILE = path.join(DATA_DIR, 'store.json');

const DEFAULT_STATE: PersistedState = {
  config: structuredClone(DEFAULT_PARTNER_CONFIG),
  adminCredential: null,
  orders: [],
  botActivity: [],
};

// In-memory session tokens for Partner Kabineti (never persisted to client storage)
const activeAdminSessions = new Map<string, { expiresAt: number }>();

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function mergeConfig(incoming?: Partial<PartnerConfig>): PartnerConfig {
  const base = structuredClone(DEFAULT_PARTNER_CONFIG);
  if (!incoming) return base;
  return {
    ...base,
    ...incoming,
    markups: {
      ...DEFAULT_MARKUPS,
      ...(incoming.markups || {}),
    },
    enabledProducts: {
      ...DEFAULT_ENABLED_PRODUCTS,
      ...(incoming.enabledProducts || {}),
    },
    announcement: {
      ...base.announcement,
      ...(incoming.announcement || {}),
    },
    starsPresets: Array.isArray(incoming.starsPresets)
      ? incoming.starsPresets
      : base.starsPresets,
    botEmojis: incoming.botEmojis && typeof incoming.botEmojis === 'object' ? incoming.botEmojis : {},
    customOffers: Array.isArray(incoming.customOffers) ? incoming.customOffers : [],
    promoCodes: Array.isArray(incoming.promoCodes) ? incoming.promoCodes : [],
    customBotCommands: Array.isArray(incoming.customBotCommands) ? incoming.customBotCommands : [],
  };
}

function loadStateFromDisk(): PersistedState {
  ensureDataDir();
  if (!fs.existsSync(STORE_FILE)) {
    return structuredClone(DEFAULT_STATE);
  }
  try {
    const raw = fs.readFileSync(STORE_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    return {
      config: mergeConfig(parsed.config),
      adminCredential: parsed.adminCredential ?? null,
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
      botActivity: Array.isArray(parsed.botActivity) ? parsed.botActivity : [],
    };
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}

let state: PersistedState = loadStateFromDisk();

function saveStateToDisk(): void {
  ensureDataDir();
  const tmpFile = `${STORE_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf-8');
  fs.renameSync(tmpFile, STORE_FILE);
}

export function getPartnerConfig(): PartnerConfig {
  return structuredClone(state.config);
}

export function getPublicStoreSettings(): PublicStoreSettings {
  const cfg = state.config;
  return {
    heroTagline: cfg.heroTagline,
    heroTitle: cfg.heroTitle,
    maintenanceMode: cfg.maintenanceMode,
    maintenanceMessage: cfg.maintenanceMessage,
    announcement: structuredClone(cfg.announcement),
    enabledProducts: structuredClone(cfg.enabledProducts),
    starsPresets: [...cfg.starsPresets],
    starsMin: cfg.starsMin,
    starsMax: cfg.starsMax,
    rentMaxDays: cfg.rentMaxDays,
    defaultSeason: cfg.defaultSeason,
    defaultTheme: cfg.defaultTheme,
    allowUserThemeSwitch: cfg.allowUserThemeSwitch,
    showBentoWidgets: cfg.showBentoWidgets,
    showGuideTab: cfg.showGuideTab,
    customOffers: cfg.customOffers.filter((o) => o.enabled).map((o) => ({ ...o })),
  };
}

const RESERVED_BOT_COMMANDS = new Set(['/start', '/balance', '/orders', '/help']);

function sanitizeCustomOffers(raw: unknown): CustomOffer[] | null {
  if (!Array.isArray(raw)) return null;
  const clean: CustomOffer[] = [];
  const seenIds = new Set<string>();
  for (const item of raw.slice(0, 30)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<CustomOffer>;
    const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 64) : '';
    if (!title) continue;
    const rawId =
      typeof obj.id === 'string' && /^[a-zA-Z0-9_-]{3,40}$/.test(obj.id.trim())
        ? obj.id.trim()
        : `offer_${crypto.randomBytes(4).toString('hex')}`;
    if (seenIds.has(rawId)) continue;
    seenIds.add(rawId);
    const priceUzs = Math.max(1000, Math.min(50_000_000, Math.round(Number(obj.priceUzs) || 10000)));
    clean.push({
      id: rawId,
      title,
      description: typeof obj.description === 'string' ? obj.description.trim().slice(0, 220) : '',
      emoji: typeof obj.emoji === 'string' && obj.emoji.trim() ? obj.emoji.trim().slice(0, 8) : '✨',
      priceUzs,
      requiresRecipient: Boolean(obj.requiresRecipient),
      enabled: obj.enabled !== false,
      createdAt: typeof obj.createdAt === 'number' && obj.createdAt > 0 ? obj.createdAt : Math.floor(Date.now() / 1000),
    });
  }
  return clean;
}

function sanitizePromoCodes(raw: unknown, existing: PromoCodeRule[]): PromoCodeRule[] | null {
  if (!Array.isArray(raw)) return null;
  const existingMap = new Map(existing.map((p) => [p.code, p]));
  const clean: PromoCodeRule[] = [];
  const seen = new Set<string>();
  for (const item of raw.slice(0, 30)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<PromoCodeRule>;
    const code = typeof obj.code === 'string'
      ? obj.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24)
      : '';
    if (code.length < 2 || seen.has(code)) continue;
    seen.add(code);
    const prev = existingMap.get(code);
    clean.push({
      code,
      discountPercent: Math.max(1, Math.min(90, Math.round(Number(obj.discountPercent) || 5))),
      active: obj.active !== false,
      maxUses: Math.max(0, Math.min(100_000, Math.round(Number(obj.maxUses) || 0))),
      usedCount: Math.max(0, Math.round(Number(prev?.usedCount ?? obj.usedCount ?? 0))),
    });
  }
  return clean;
}

function sanitizeCustomBotCommands(raw: unknown): CustomBotCommand[] | null {
  if (!Array.isArray(raw)) return null;
  const clean: CustomBotCommand[] = [];
  const seen = new Set<string>();
  for (const item of raw.slice(0, 25)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<CustomBotCommand>;
    const rawCmd = typeof obj.command === 'string' ? obj.command.trim().toLowerCase().replace(/^\/+/, '') : '';
    const cleanedCmd = rawCmd.replace(/[^a-z0-9_]/g, '').slice(0, 24);
    if (cleanedCmd.length < 2) continue;
    const fullCmd = `/${cleanedCmd}`;
    if (RESERVED_BOT_COMMANDS.has(fullCmd) || seen.has(fullCmd)) continue;
    seen.add(fullCmd);
    const replyText = typeof obj.replyText === 'string' ? obj.replyText.trim().slice(0, 500) : '';
    if (!replyText) continue;
    clean.push({
      command: fullCmd,
      description:
        typeof obj.description === 'string' && obj.description.trim()
          ? obj.description.trim().slice(0, 80)
          : `${cleanedCmd} ma'lumoti`,
      replyText,
      enabled: obj.enabled !== false,
    });
  }
  return clean;
}

export function updatePartnerConfig(partial: Partial<PartnerConfig>): PartnerConfig {
  const cur = state.config;
  let cleanEmojis: Record<string, string> | undefined;
  if (partial.botEmojis && typeof partial.botEmojis === 'object') {
    cleanEmojis = {};
    for (const [k, v] of Object.entries(partial.botEmojis)) {
      if (/^[a-z_]{1,20}$/.test(k) && typeof v === 'string' && /^\d{5,30}$/.test(v.trim())) {
        cleanEmojis[k] = v.trim();
      }
    }
  }
  const nextMarkups: MarkupConfig = { ...cur.markups };
  if (partial.markups) {
    for (const key of Object.keys(DEFAULT_MARKUPS) as ProductKey[]) {
      const incoming = partial.markups[key];
      if (incoming) {
        nextMarkups[key] = {
          percent: Math.max(0, Math.min(200, Number(incoming.percent) || 0)),
          flatUzs: Math.max(0, Math.min(5_000_000, Math.round(Number(incoming.flatUzs) || 0))),
        };
      }
    }
  }

  const nextEnabled: EnabledProductsConfig = { ...cur.enabledProducts };
  if (partial.enabledProducts && typeof partial.enabledProducts === 'object') {
    for (const key of Object.keys(DEFAULT_ENABLED_PRODUCTS) as ProductKey[]) {
      if (typeof partial.enabledProducts[key] === 'boolean') {
        nextEnabled[key] = partial.enabledProducts[key];
      }
    }
  }

  const nextAnnouncement: AnnouncementConfig = {
    enabled:
      typeof partial.announcement?.enabled === 'boolean'
        ? partial.announcement.enabled
        : cur.announcement.enabled,
    text:
      typeof partial.announcement?.text === 'string'
        ? partial.announcement.text.trim().slice(0, 200)
        : cur.announcement.text,
    tone:
      partial.announcement?.tone === 'info' ||
      partial.announcement?.tone === 'promo' ||
      partial.announcement?.tone === 'warning'
        ? partial.announcement.tone
        : cur.announcement.tone,
  };

  let nextStarsPresets = cur.starsPresets;
  if (Array.isArray(partial.starsPresets)) {
    const valid = Array.from(
      new Set(
        partial.starsPresets
          .map((n) => Math.round(Number(n)))
          .filter((n) => Number.isInteger(n) && n >= 1 && n <= 100_000)
      )
    )
      .sort((a, b) => a - b)
      .slice(0, 12);
    if (valid.length > 0) {
      nextStarsPresets = valid;
    }
  }

  const starsMin =
    typeof partial.starsMin === 'number'
      ? Math.max(50, Math.min(10_000, Math.round(partial.starsMin)))
      : cur.starsMin;
  const starsMax =
    typeof partial.starsMax === 'number'
      ? Math.max(starsMin, Math.min(100_000, Math.round(partial.starsMax)))
      : Math.max(starsMin, cur.starsMax);
  const rentMaxDays =
    typeof partial.rentMaxDays === 'number'
      ? Math.max(1, Math.min(90, Math.round(partial.rentMaxDays)))
      : cur.rentMaxDays;
  const maxPriceTolerancePercent =
    typeof partial.maxPriceTolerancePercent === 'number'
      ? Math.max(1, Math.min(25, Math.round(partial.maxPriceTolerancePercent)))
      : cur.maxPriceTolerancePercent;

  const cleanOffers = sanitizeCustomOffers(partial.customOffers);
  const cleanPromos = sanitizePromoCodes(partial.promoCodes, cur.promoCodes);
  const cleanBotCmds = sanitizeCustomBotCommands(partial.customBotCommands);

  state.config = {
    ...cur,
    storeName:
      typeof partial.storeName === 'string' && partial.storeName.trim()
        ? partial.storeName.trim().slice(0, 48)
        : cur.storeName,
    heroTagline:
      typeof partial.heroTagline === 'string' && partial.heroTagline.trim()
        ? partial.heroTagline.trim().slice(0, 90)
        : cur.heroTagline,
    heroTitle:
      typeof partial.heroTitle === 'string' && partial.heroTitle.trim()
        ? partial.heroTitle.trim().slice(0, 140)
        : cur.heroTitle,
    supportUsername:
      typeof partial.supportUsername === 'string'
        ? partial.supportUsername.replace(/^@/, '').trim().slice(0, 32)
        : cur.supportUsername,
    botUsername:
      typeof partial.botUsername === 'string'
        ? partial.botUsername.replace(/^@/, '').trim().slice(0, 32)
        : cur.botUsername,
    welcomeMessage:
      typeof partial.welcomeMessage === 'string' && partial.welcomeMessage.trim()
        ? partial.welcomeMessage.trim().slice(0, 400)
        : cur.welcomeMessage,
    botMode:
      partial.botMode === 'polling' || partial.botMode === 'webhook' || partial.botMode === 'inactive'
        ? partial.botMode
        : cur.botMode,
    maintenanceMode:
      typeof partial.maintenanceMode === 'boolean' ? partial.maintenanceMode : cur.maintenanceMode,
    maintenanceMessage:
      typeof partial.maintenanceMessage === 'string' && partial.maintenanceMessage.trim()
        ? partial.maintenanceMessage.trim().slice(0, 240)
        : cur.maintenanceMessage,
    announcement: nextAnnouncement,
    enabledProducts: nextEnabled,
    starsPresets: nextStarsPresets,
    starsMin,
    starsMax,
    rentMaxDays,
    maxPriceTolerancePercent,
    defaultSeason:
      partial.defaultSeason === 'auto' ||
      partial.defaultSeason === 'qish' ||
      partial.defaultSeason === 'bahor' ||
      partial.defaultSeason === 'yoz' ||
      partial.defaultSeason === 'kuz'
        ? partial.defaultSeason
        : cur.defaultSeason,
    defaultTheme:
      partial.defaultTheme === 'light' ||
      partial.defaultTheme === 'dark' ||
      partial.defaultTheme === 'system'
        ? partial.defaultTheme
        : cur.defaultTheme,
    allowUserThemeSwitch:
      typeof partial.allowUserThemeSwitch === 'boolean'
        ? partial.allowUserThemeSwitch
        : cur.allowUserThemeSwitch,
    showBentoWidgets:
      typeof partial.showBentoWidgets === 'boolean' ? partial.showBentoWidgets : cur.showBentoWidgets,
    showGuideTab:
      typeof partial.showGuideTab === 'boolean' ? partial.showGuideTab : cur.showGuideTab,
    botShowWebAppButton:
      typeof partial.botShowWebAppButton === 'boolean'
        ? partial.botShowWebAppButton
        : cur.botShowWebAppButton,
    botNotifyOrderUpdates:
      typeof partial.botNotifyOrderUpdates === 'boolean'
        ? partial.botNotifyOrderUpdates
        : cur.botNotifyOrderUpdates,
    botEmojis: cleanEmojis ?? cur.botEmojis ?? {},
    botBannerUrl:
      typeof partial.botBannerUrl === 'string'
        ? /^https:\/\/\S{1,500}$/.test(partial.botBannerUrl.trim())
          ? partial.botBannerUrl.trim()
          : ''
        : cur.botBannerUrl ?? '',
    markups: nextMarkups,
    customOffers: cleanOffers ?? cur.customOffers,
    promoCodes: cleanPromos ?? cur.promoCodes,
    customBotCommands: cleanBotCmds ?? cur.customBotCommands,
  };
  saveStateToDisk();
  return getPartnerConfig();
}

export function resetPartnerConfig(): PartnerConfig {
  state.config = structuredClone(DEFAULT_PARTNER_CONFIG);
  saveStateToDisk();
  return getPartnerConfig();
}

export function validateAndApplyPromo(
  rawCode: string | undefined,
  sellPrice: number,
  floorCostPrice = 0
): {
  valid: boolean;
  code?: string;
  discountPercent?: number;
  discountAmount: number;
  finalPrice: number;
  error?: string;
} {
  const code = typeof rawCode === 'string' ? rawCode.trim().toUpperCase() : '';
  if (!code) {
    return { valid: false, discountAmount: 0, finalPrice: sellPrice };
  }
  const rule = state.config.promoCodes.find((p) => p.code === code);
  if (!rule || !rule.active) {
    return {
      valid: false,
      discountAmount: 0,
      finalPrice: sellPrice,
      error: 'Promo-kod topilmadi yoki faol emas.',
    };
  }
  if (rule.maxUses > 0 && rule.usedCount >= rule.maxUses) {
    return {
      valid: false,
      discountAmount: 0,
      finalPrice: sellPrice,
      error: 'Ushbu promo-koddan foydalanish limiti tugagan.',
    };
  }
  const applied = applyPromoDiscount(sellPrice, rule.discountPercent, floorCostPrice);
  return {
    valid: true,
    code: rule.code,
    discountPercent: rule.discountPercent,
    discountAmount: applied.discountAmount,
    finalPrice: applied.finalPrice,
  };
}

export function incrementPromoUsage(rawCode: string | undefined): void {
  const code = typeof rawCode === 'string' ? rawCode.trim().toUpperCase() : '';
  if (!code) return;
  const idx = state.config.promoCodes.findIndex((p) => p.code === code);
  if (idx >= 0) {
    state.config.promoCodes[idx] = {
      ...state.config.promoCodes[idx],
      usedCount: state.config.promoCodes[idx].usedCount + 1,
    };
    saveStateToDisk();
  }
}

export function createLocalCustomOrder(params: {
  requestId: string;
  offer: CustomOffer;
  finalPrice: number;
  recipient?: string;
  customerTelegramId?: number;
  customerName?: string;
}): LocalOrderRecord {
  const existing = state.orders.find((o) => o.requestId === params.requestId);
  if (existing) {
    return existing;
  }
  const now = Math.floor(Date.now() / 1000);
  const tpOrderId = 900000 + state.orders.length + 1;
  const order: TpOrder = {
    id: tpOrderId,
    number: `C${tpOrderId}`,
    request_id: params.requestId,
    product: 'custom',
    status: 'completed',
    title: `${params.offer.emoji} ${params.offer.title}`,
    price: params.finalPrice,
    refunded: 0,
    created_at: now,
    updated_at: now,
    username: params.recipient,
  };
  return recordOrder({
    requestId: params.requestId,
    order,
    sellPrice: params.finalPrice,
    costPriceOverride: 0,
    customerTelegramId: params.customerTelegramId,
    customerName: params.customerName,
  });
}

export function recordOrder(params: {
  requestId: string;
  order: TpOrder;
  sellPrice: number;
  costPriceOverride?: number;
  customerTelegramId?: number;
  customerName?: string;
}): LocalOrderRecord {
  const costPrice =
    typeof params.costPriceOverride === 'number' ? params.costPriceOverride : params.order.price || 0;
  const sellPrice = Math.max(costPrice, Math.round(params.sellPrice));
  const existingIdx = state.orders.findIndex((o) => o.requestId === params.requestId);
  const record: LocalOrderRecord = {
    requestId: params.requestId,
    tpOrderId: params.order.id,
    number: params.order.number,
    product: params.order.product,
    title: params.order.title,
    costPrice,
    sellPrice,
    profit: params.order.status === 'failed' ? 0 : sellPrice - costPrice,
    status: params.order.status,
    customerTelegramId: params.customerTelegramId,
    customerName: params.customerName,
    createdAt: params.order.created_at || Math.floor(Date.now() / 1000),
    updatedAt: params.order.updated_at || Math.floor(Date.now() / 1000),
    order: params.order,
  };

  if (existingIdx >= 0) {
    const prev = state.orders[existingIdx];
    record.sellPrice = prev.sellPrice;
    record.profit = params.order.status === 'failed' ? 0 : Math.max(0, prev.sellPrice - costPrice);
    record.customerTelegramId = prev.customerTelegramId ?? params.customerTelegramId;
    record.customerName = prev.customerName ?? params.customerName;
    state.orders[existingIdx] = record;
  } else {
    state.orders.unshift(record);
    if (state.orders.length > 500) {
      state.orders = state.orders.slice(0, 500);
    }
  }
  saveStateToDisk();
  return record;
}

export function updateOrderSnapshot(tpOrder: TpOrder): void {
  const idx = state.orders.findIndex(
    (o) => o.tpOrderId === tpOrder.id || (tpOrder.request_id && o.requestId === tpOrder.request_id)
  );
  if (idx >= 0) {
    const prev = state.orders[idx];
    const cost = prev.product === 'custom' ? 0 : tpOrder.price || prev.costPrice;
    state.orders[idx] = {
      ...prev,
      status: tpOrder.status,
      costPrice: cost,
      profit: tpOrder.status === 'failed' ? 0 : Math.max(0, prev.sellPrice - cost),
      updatedAt: tpOrder.updated_at || Math.floor(Date.now() / 1000),
      order: tpOrder,
    };
    saveStateToDisk();
  }
}

export function getLocalOrders(filter?: {
  product?: string;
  status?: string;
  customerTelegramId?: number;
}): LocalOrderRecord[] {
  return state.orders.filter((item) => {
    if (filter?.product && item.product !== filter.product) return false;
    if (filter?.status && item.status !== filter.status) return false;
    if (filter?.customerTelegramId && item.customerTelegramId !== filter.customerTelegramId) {
      return false;
    }
    return true;
  });
}

export function logBotActivity(entry: {
  telegramId: number;
  username: string;
  command: string;
  summary: string;
}): void {
  state.botActivity.unshift({
    id: crypto.randomUUID(),
    ...entry,
    createdAt: Math.floor(Date.now() / 1000),
  });
  if (state.botActivity.length > 100) {
    state.botActivity = state.botActivity.slice(0, 100);
  }
  saveStateToDisk();
}

export function getBotActivity(limit = 20) {
  return state.botActivity.slice(0, limit);
}

export function clearBotActivity(): void {
  state.botActivity = [];
  saveStateToDisk();
}

// ── Admin Credential & Session Management (securecoder-persona) ──

function hashPasscode(passcode: string, salt: string): string {
  return crypto.scryptSync(passcode, salt, 64).toString('hex');
}

export function getAdminAuthStatus(): {
  envConfigured: boolean;
  claimed: boolean;
  needsSetup: boolean;
} {
  const envPass = (process.env.ADMIN_PASSCODE || '').trim();
  if (envPass.length > 0) {
    return { envConfigured: true, claimed: true, needsSetup: false };
  }
  const claimed = Boolean(state.adminCredential);
  return { envConfigured: false, claimed, needsSetup: !claimed };
}

export function claimAdminPasscode(passcode: string): { ok: boolean; error?: string; token?: string } {
  const envPass = (process.env.ADMIN_PASSCODE || '').trim();
  if (envPass.length > 0 || state.adminCredential) {
    return { ok: false, error: 'Admin paroli allaqachon o‘rnatilgan.' };
  }
  const trimmed = passcode.trim();
  if (trimmed.length < 6) {
    return { ok: false, error: 'Parol kamida 6 ta belgidan iborat bo‘lishi kerak.' };
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPasscode(trimmed, salt);
  state.adminCredential = {
    salt,
    hash,
    createdAt: Math.floor(Date.now() / 1000),
  };
  saveStateToDisk();
  const token = issueAdminToken();
  return { ok: true, token };
}

export function verifyAdminPasscode(passcode: string): { ok: boolean; token?: string; error?: string } {
  const trimmed = passcode.trim();
  const envPass = (process.env.ADMIN_PASSCODE || '').trim();

  if (envPass.length > 0) {
    const a = Buffer.from(trimmed);
    const b = Buffer.from(envPass);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return { ok: true, token: issueAdminToken() };
    }
    return { ok: false, error: 'Parol noto‘g‘ri.' };
  }

  if (!state.adminCredential) {
    return { ok: false, error: 'Hali admin paroli o‘rnatilmagan.' };
  }

  const candidateHash = hashPasscode(trimmed, state.adminCredential.salt);
  const a = Buffer.from(candidateHash, 'hex');
  const b = Buffer.from(state.adminCredential.hash, 'hex');
  if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
    return { ok: true, token: issueAdminToken() };
  }
  return { ok: false, error: 'Parol noto‘g‘ri.' };
}

export function changeAdminPasscode(
  currentPasscode: string,
  newPasscode: string
): { ok: boolean; error?: string; token?: string } {
  const envPass = (process.env.ADMIN_PASSCODE || '').trim();
  if (envPass.length > 0) {
    return {
      ok: false,
      error: 'Parol muhit o‘zgaruvchisi (ADMIN_PASSCODE) orqali boshqariladi.',
    };
  }
  const check = verifyAdminPasscode(currentPasscode);
  if (!check.ok) {
    return { ok: false, error: 'Joriy parol noto‘g‘ri.' };
  }
  const next = newPasscode.trim();
  if (next.length < 6) {
    return { ok: false, error: 'Yangi parol kamida 6 ta belgidan iborat bo‘lishi kerak.' };
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPasscode(next, salt);
  state.adminCredential = {
    salt,
    hash,
    createdAt: Math.floor(Date.now() / 1000),
  };
  saveStateToDisk();
  activeAdminSessions.clear();
  return { ok: true, token: issueAdminToken() };
}

function issueAdminToken(): string {
  const token = crypto.randomBytes(32).toString('hex');
  activeAdminSessions.set(token, {
    expiresAt: Date.now() + 12 * 60 * 60 * 1000, // 12 hours
  });
  return token;
}

export function isValidAdminToken(authHeader: string | undefined): boolean {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const token = authHeader.slice(7).trim();
  const session = activeAdminSessions.get(token);
  if (!session) return false;
  if (Date.now() > session.expiresAt) {
    activeAdminSessions.delete(token);
    return false;
  }
  return true;
}

export function revokeAdminToken(authHeader: string | undefined): void {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return;
  activeAdminSessions.delete(authHeader.slice(7).trim());
}
