import type {
  BotStatusInfo,
  LocalOrderRecord,
  PartnerConfig,
  PublicStoreSettings,
  PurchaseProductKey,
  TpDonatGame,
  TpGiftItem,
  TpMeResponse,
  TpNftCollection,
  TpNftItem,
  TpNumberCountry,
  TpOrder,
  TpProductSummary,
  TpRentItem,
} from '../shared/types';

let telegramInitDataHeader = '';
let adminBearerToken = '';

export function setTelegramInitData(initData: string): void {
  telegramInitDataHeader = initData;
}

export function setAdminToken(token: string): void {
  adminBearerToken = token;
}

export function getAdminToken(): string {
  return adminBearerToken;
}

async function requestJson<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (telegramInitDataHeader) {
    headers.set('X-Telegram-Init-Data', telegramInitDataHeader);
  }
  if (adminBearerToken && url.startsWith('/api/admin')) {
    headers.set('Authorization', `Bearer ${adminBearerToken}`);
  }

  const res = await fetch(url, { ...options, headers });
  const data = (await res.json().catch(() => ({ ok: false, error: 'bad_response', message: 'Server javobi noto‘g‘ri.' }))) as T;
  return data;
}

export interface StorefrontBootstrap {
  ok: boolean;
  storeName: string;
  supportUsername: string;
  botUsername: string;
  welcomeMessage: string;
  settings: PublicStoreSettings;
  apiMode: 'live' | 'sandbox';
  products: Array<
    TpProductSummary & {
      sell_price_per_star?: number;
      packages?: Array<{ months: number; title: string; price: number; sell_price?: number }>;
    }
  >;
  telegramUser?: { id: number; first_name: string; username?: string } | null;
}

export function fetchBootstrap(): Promise<StorefrontBootstrap> {
  return requestJson<StorefrontBootstrap>('/api/storefront/bootstrap');
}

export function fetchPremiumCatalog() {
  return requestJson<{
    ok: boolean;
    packages: Array<{ months: number; title: string; sellPrice: number }>;
  }>('/api/catalog/premium');
}

export function fetchGiftCatalog() {
  return requestJson<{
    ok: boolean;
    gifts: Array<TpGiftItem & { sellPrice: number }>;
  }>('/api/catalog/gift');
}

export function fetchDonatCatalog() {
  return requestJson<{
    ok: boolean;
    games: Array<
      Omit<TpDonatGame, 'packages'> & {
        packages: Array<{ id: number; name: string; price: number; sellPrice: number }>;
      }
    >;
  }>('/api/catalog/donat');
}

export function fetchNumberCatalog() {
  return requestJson<{
    ok: boolean;
    countries: Array<TpNumberCountry & { sellPrice: number }>;
  }>('/api/catalog/number');
}

export function fetchNftCatalog(params: {
  collection?: string;
  search?: string;
  sort?: string;
  page?: number;
  limit?: number;
}) {
  const sp = new URLSearchParams();
  if (params.collection) sp.set('collection', params.collection);
  if (params.search) sp.set('search', params.search);
  if (params.sort) sp.set('sort', params.sort);
  if (params.page) sp.set('page', String(params.page));
  if (params.limit) sp.set('limit', String(params.limit));
  return requestJson<{
    ok: boolean;
    collections: Array<TpNftCollection & { minSellPrice: number }>;
    items: Array<TpNftItem & { sellPrice: number }>;
    total: number;
    page?: number;
    pages?: number;
    sale_open: boolean;
  }>(`/api/catalog/nft?${sp.toString()}`);
}

export function fetchRentCatalog(params: {
  category?: string;
  collection?: string;
  search?: string;
  sort?: string;
  page?: number;
  limit?: number;
}) {
  const sp = new URLSearchParams();
  if (params.category) sp.set('category', params.category);
  if (params.collection) sp.set('collection', params.collection);
  if (params.search) sp.set('search', params.search);
  if (params.sort) sp.set('sort', params.sort);
  if (params.page) sp.set('page', String(params.page));
  if (params.limit) sp.set('limit', String(params.limit));
  return requestJson<{
    ok: boolean;
    collections: Array<TpNftCollection & { minSellPrice: number }>;
    items: Array<TpRentItem & { sellPricePerDay: number }>;
    total: number;
    page?: number;
    pages?: number;
  }>(`/api/catalog/rent?${sp.toString()}`);
}

export function fetchQuote(payload: Record<string, unknown>) {
  return requestJson<{
    ok: boolean;
    sellPrice?: number;
    originalSellPrice?: number;
    promoApplied?: string;
    promoDiscount?: number;
    promoError?: string;
    available?: boolean;
    sale_open?: boolean;
    error?: string;
    message?: string;
  }>('/api/quote', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export interface PurchaseResponse {
  ok: boolean;
  requestId?: string;
  order?: TpOrder;
  sellPrice?: number;
  promoDiscount?: number;
  error?: string;
  message?: string;
  guidance?: {
    title: string;
    description: string;
    actionLabel?: string;
    retryableSameRequestId: boolean;
    refunded: boolean;
  };
}

export function submitPurchase(payload: { product: PurchaseProductKey; [key: string]: unknown }): Promise<PurchaseResponse> {
  return requestJson<PurchaseResponse>('/api/purchase', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchOrders(params?: { product?: string; status?: string }) {
  const sp = new URLSearchParams();
  if (params?.product) sp.set('product', params.product);
  if (params?.status) sp.set('status', params.status);
  return requestJson<{
    ok: boolean;
    orders: Array<TpOrder & { sellPrice: number }>;
    total: number;
  }>(`/api/orders?${sp.toString()}`);
}

export function fetchSingleOrder(orderId: number) {
  return requestJson<{
    ok: boolean;
    order?: TpOrder;
    sellPrice?: number;
    error?: string;
  }>(`/api/orders/${orderId}`);
}

export function requestNumberCode(orderId: number) {
  return requestJson<{
    ok: boolean;
    code?: string;
    password?: string | null;
    order?: TpOrder;
    error?: string;
    message?: string;
  }>(`/api/orders/${orderId}/number-code`, { method: 'POST' });
}

export function connectRentOrder(orderId: number, link: string) {
  return requestJson<{
    ok: boolean;
    order?: TpOrder;
    error?: string;
    message?: string;
  }>(`/api/orders/${orderId}/rent-connect`, {
    method: 'POST',
    body: JSON.stringify({ link }),
  });
}

export function extendRentOrder(orderId: number, days: number, requestId: string) {
  return requestJson<{
    ok: boolean;
    order?: TpOrder;
    sellAddition?: number;
    error?: string;
    message?: string;
  }>(`/api/orders/${orderId}/rent-extend`, {
    method: 'POST',
    body: JSON.stringify({ days, requestId }),
  });
}

// ── Admin / Partner Console API ─────────────────────────────────────
export function fetchAdminAuthStatus() {
  return requestJson<{
    ok: boolean;
    envConfigured: boolean;
    claimed: boolean;
    needsSetup: boolean;
    authenticated: boolean;
  }>('/api/admin/auth-status');
}

export function claimAdminPasscodeApi(passcode: string) {
  return requestJson<{ ok: boolean; token?: string; error?: string }>('/api/admin/claim', {
    method: 'POST',
    body: JSON.stringify({ passcode }),
  });
}

export function loginAdminApi(passcode: string) {
  return requestJson<{ ok: boolean; token?: string; error?: string }>('/api/admin/login', {
    method: 'POST',
    body: JSON.stringify({ passcode }),
  });
}

export function logoutAdminApi() {
  return requestJson<{ ok: boolean }>('/api/admin/logout', { method: 'POST' });
}

export function changeAdminPasscodeApi(currentPasscode: string, newPasscode: string) {
  return requestJson<{ ok: boolean; token?: string; error?: string }>('/api/admin/change-passcode', {
    method: 'POST',
    body: JSON.stringify({ currentPasscode, newPasscode }),
  });
}

export interface AdminOverviewResponse {
  ok: boolean;
  liveApiConfigured: boolean;
  me: TpMeResponse | null;
  balance: number | null;
  config: PartnerConfig;
  botStatus: BotStatusInfo;
  botActivity: Array<{
    id: string;
    telegramId: number;
    username: string;
    command: string;
    summary: string;
    createdAt: number;
  }>;
  stats: {
    ordersCount: number;
    totalRevenue: number;
    totalProfit: number;
  };
  recentLedger: LocalOrderRecord[];
}

export function fetchAdminOverview() {
  return requestJson<AdminOverviewResponse>('/api/admin/overview');
}

export function updateAdminConfig(config: Partial<PartnerConfig>) {
  return requestJson<{ ok: boolean; config: PartnerConfig; botStatus?: BotStatusInfo }>('/api/admin/config', {
    method: 'PUT',
    body: JSON.stringify(config),
  });
}

export function resetAdminConfigApi() {
  return requestJson<{ ok: boolean; config: PartnerConfig; botStatus: BotStatusInfo }>('/api/admin/config/reset', {
    method: 'POST',
  });
}

export function restartAdminBotApi() {
  return requestJson<{ ok: boolean; botStatus: BotStatusInfo }>('/api/admin/bot/restart', {
    method: 'POST',
  });
}

export function clearAdminBotActivityApi() {
  return requestJson<{ ok: boolean }>('/api/admin/activity/clear', {
    method: 'POST',
  });
}

export function simulateBotCommandApi(command: string) {
  return requestJson<{
    ok: boolean;
    replyText: string;
    buttons: Array<{ label: string; callback: string }>;
  }>('/api/admin/bot/simulate', {
    method: 'POST',
    body: JSON.stringify({ command }),
  });
}
