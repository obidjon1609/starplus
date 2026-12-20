import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  KeyRound,
  Link2,
  Plus,
  RefreshCw,
  Smartphone,
  XCircle,
} from 'lucide-react';
import type { OrderStatus, TpOrder } from '../shared/types';
import { ALL_PRODUCT_LABELS } from '../shared/pricing';
import { buildFragmentGiftSlug, formatCompactDate, formatUzs, generateRequestId } from '../shared/validation';
import {
  connectRentOrder,
  extendRentOrder,
  fetchOrders,
  fetchSingleOrder,
  requestNumberCode,
} from '../utils/api';
import { CollectibleVisual } from './ProductArtwork';

interface OrdersViewProps {
  refreshSignal: number;
}

const STATUS_FILTERS: Array<{ id: string; label: string }> = [
  { id: '', label: 'Barchasi' },
  { id: 'processing', label: 'Jarayonda' },
  { id: 'active', label: 'Faol ijara' },
  { id: 'completed', label: 'Bajarilgan' },
  { id: 'failed', label: 'Bekor qilingan' },
];

function StatusBadge({ status }: { status: OrderStatus }) {
  if (status === 'completed' || status === 'active' || status === 'finished') {
    const label =
      status === 'active' ? 'Faol ijara' : status === 'finished' ? 'Yakunlangan' : 'Bajarildi';
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }
  if (status === 'failed') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700 dark:text-rose-400">
        <XCircle className="w-3.5 h-3.5 shrink-0" />
        <span>Bajarilmadi (pul qaytdi)</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
      <Clock className="w-3.5 h-3.5 shrink-0" />
      <span>{status === 'checking' ? 'Tekshirilmoqda' : 'Jarayonda'}</span>
    </span>
  );
}

function formatSecondsLeft(sec: number | undefined): string {
  if (!sec || sec <= 0) return 'Tugagan';
  const days = Math.floor(sec / 86400);
  const hours = Math.floor((sec % 86400) / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  if (days > 0) return `${days} kun ${hours} soat qoldi`;
  return `${hours} soat ${mins} daqiqa qoldi`;
}

export function OrdersView({ refreshSignal }: OrdersViewProps) {
  const [orders, setOrders] = useState<Array<TpOrder & { sellPrice: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [productFilter, setProductFilter] = useState('');
  const [actionFeedback, setActionFeedback] = useState<Record<number, string>>({});
  const [connectInputs, setConnectInputs] = useState<Record<number, string>>({});
  const [extendDays, setExtendDays] = useState<Record<number, number>>({});
  const [busyOrderId, setBusyOrderId] = useState<number | null>(null);

  const loadOrders = async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    const res = await fetchOrders({
      status: statusFilter || undefined,
      product: productFilter || undefined,
    });
    if (res.ok) {
      setOrders(res.orders);
    }
    setLoading(false);
  };

  useEffect(() => {
    void loadOrders(true);
  }, [statusFilter, productFilter, refreshSignal]);

  // Auto-poll any processing/checking/extending orders every 4 seconds
  useEffect(() => {
    const pending = orders.filter(
      (o) => o.status === 'processing' || o.status === 'checking' || o.extending
    );
    if (pending.length === 0) return;

    const timer = setInterval(async () => {
      await Promise.all(
        pending.slice(0, 5).map(async (ord) => {
          const check = await fetchSingleOrder(ord.id);
          if (check.ok && check.order) {
            setOrders((prev) =>
              prev.map((x) =>
                x.id === ord.id ? { ...check.order!, sellPrice: check.sellPrice || x.sellPrice } : x
              )
            );
          }
        })
      );
    }, 4000);

    return () => clearInterval(timer);
  }, [orders]);

  const handleGetCode = async (orderId: number) => {
    setBusyOrderId(orderId);
    const res = await requestNumberCode(orderId);
    setBusyOrderId(null);
    if (!res.ok) {
      setActionFeedback((p) => ({
        ...p,
        [orderId]: res.message || 'Kod hali tayyor emas. 5–10 soniyadan keyin urinib ko‘ring.',
      }));
      return;
    }
    if (res.order) {
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, ...res.order! } : o))
      );
    }
    setActionFeedback((p) => ({
      ...p,
      [orderId]: `Kirish kodi: ${res.code}${res.password ? ` · 2FA: ${res.password}` : ''}`,
    }));
  };

  const handleConnectRent = async (orderId: number) => {
    const link = (connectInputs[orderId] || '').trim();
    if (!link) return;
    setBusyOrderId(orderId);
    const res = await connectRentOrder(orderId, link);
    setBusyOrderId(null);
    if (!res.ok) {
      setActionFeedback((p) => ({
        ...p,
        [orderId]: res.message || 'Fragment havolasini ulab bo‘lmadi.',
      }));
      return;
    }
    if (res.order) {
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, ...res.order! } : o))
      );
    }
    setActionFeedback((p) => ({
      ...p,
      [orderId]: 'Fragment akkauntiga muvaffaqiyatli ulandi.',
    }));
  };

  const handleExtendRent = async (orderId: number) => {
    const days = extendDays[orderId] || 3;
    setBusyOrderId(orderId);
    const res = await extendRentOrder(orderId, days, generateRequestId('ext'));
    setBusyOrderId(null);
    if (!res.ok) {
      setActionFeedback((p) => ({
        ...p,
        [orderId]: res.message || 'Muddatni uzaytirib bo‘lmadi.',
      }));
      return;
    }
    if (res.order) {
      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId
            ? { ...o, ...res.order!, sellPrice: o.sellPrice + (res.sellAddition || 0) }
            : o
        )
      );
    }
    setActionFeedback((p) => ({
      ...p,
      [orderId]: `${days} kunga uzaytirish so‘rovi yuborildi (1–2 daqiqada tasdiqlanadi).`,
    }));
  };

  return (
    <section className="max-w-6xl mx-auto px-3 sm:px-6 py-5 sm:py-8 pb-32 md:pb-12 space-y-5 sm:space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--cream-border)] pb-5">
        <div className="min-w-0">
          <h1 className="font-display text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-100">
            Buyurtmalar va faol xizmatlar
          </h1>
          <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 mt-1">
            Jarayondagi buyurtmalar avtomatik yangilanadi. TG Nomer kodi va NFT ijara ulash shu yerda boshqariladi.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadOrders(true)}
          className="ios-tap min-h-[42px] px-4 py-2 rounded-[18px] border border-[var(--cream-border)] bg-[var(--cream-surface)] text-sm font-semibold text-stone-700 dark:text-stone-200 hover:border-stone-400/50 inline-flex items-center gap-2 self-start sm:self-auto shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Yangilash</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-[22px] ios-track overflow-x-auto scrollbar-none max-w-full">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`ios-tap min-h-[38px] px-3.5 py-1.5 rounded-[16px] text-xs font-semibold whitespace-nowrap shrink-0 transition-all ${
                statusFilter === f.id
                  ? 'ios-accent-bg shadow-xs'
                  : 'text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <select
          aria-label="Mahsulot turi bo‘yicha filtrlash"
          value={productFilter}
          onChange={(e) => setProductFilter(e.target.value)}
          className="min-h-[44px] px-3 rounded-[18px] border border-[var(--cream-border)] bg-[var(--cream-surface)] text-stone-800 dark:text-stone-200 text-[16px] sm:text-xs font-medium"
        >
          <option value="">Barcha mahsulotlar</option>
          {(Object.keys(ALL_PRODUCT_LABELS) as Array<keyof typeof ALL_PRODUCT_LABELS>).map((key) => (
            <option key={key} value={key}>
              {ALL_PRODUCT_LABELS[key]}
            </option>
          ))}
        </select>
      </div>

      {/* List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-28 ios-widget animate-pulse" />
          ))}
        </div>
      ) : orders.length === 0 ? (
        <div className="ios-widget p-8 sm:p-10 text-center space-y-2">
          <p className="font-display text-lg font-semibold text-stone-900 dark:text-stone-100">
            Buyurtmalar topilmadi
          </p>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            Tanlangan filtr bo‘yicha buyurtmalar mavjud emas.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((ord) => (
            <article
              key={ord.id}
              className="ios-widget p-4 sm:p-5 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3.5 min-w-0">
                  {(ord.product === 'nft' || (ord.product === 'rent' && ord.category !== 'username')) &&
                    ord.collection &&
                    ord.num && (
                      <div className="w-14 h-14 rounded-[18px] overflow-hidden shrink-0 border border-[var(--cream-border)]">
                        <CollectibleVisual
                          src={ord.image}
                          fragmentSlug={buildFragmentGiftSlug(ord.collection, ord.num)}
                          title={ord.title}
                        />
                      </div>
                    )}
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
                      <span className="font-mono font-semibold text-stone-800 dark:text-stone-200">
                        #{ord.number}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{ALL_PRODUCT_LABELS[ord.product] || ord.product}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{formatCompactDate(ord.created_at)}</span>
                    </div>
                    <h2 className="font-display text-base sm:text-lg font-semibold text-stone-900 dark:text-stone-100 break-words">
                      {ord.title}
                    </h2>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-stone-600 dark:text-stone-400">
                      {ord.username && <span className="break-all">Qabul qiluvchi: @{ord.username}</span>}
                      {ord.recipient && <span className="break-all">Qabul qiluvchi: @{ord.recipient}</span>}
                      {ord.post && <span className="break-all max-w-full">{ord.post}</span>}
                      {ord.player_id && <span className="font-mono">Player ID: {ord.player_id}</span>}
                    </div>
                  </div>
                </div>

                <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                  <span className="font-mono text-base font-bold text-stone-900 dark:text-stone-100 tabular-nums">
                    {formatUzs(ord.sellPrice)}
                  </span>
                  <StatusBadge status={ord.status} />
                </div>
              </div>

              {/* Error reason */}
              {ord.status === 'failed' && ord.error && (
                <p className="text-xs text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30 p-3 rounded-[18px] border border-rose-200 dark:border-rose-900">
                  {ord.error.message}
                </p>
              )}

              {/* NFT 4-step progress */}
              {ord.product === 'nft' && typeof ord.step === 'number' && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-3 border-t border-[var(--cream-border)]">
                  {[
                    { s: 1, label: '1. Qabul qilindi' },
                    { s: 2, label: '2. Sotib olinmoqda' },
                    { s: 3, label: '3. Yuborilmoqda' },
                    { s: 4, label: '4. Yetkazildi' },
                  ].map((item) => {
                    const done = (ord.step || 0) >= item.s;
                    return (
                      <div
                        key={item.s}
                        className={`px-3 py-2 rounded-[16px] text-xs font-medium border ${
                          done
                            ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                            : 'ios-track text-stone-500 dark:text-stone-400'
                        }`}
                      >
                        {item.label}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* TG Number Controls */}
              {ord.product === 'number' && ord.phone && (
                <div className="pt-3 border-t border-[var(--cream-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start sm:items-center gap-3 min-w-0">
                    <Smartphone className="w-4 h-4 ios-accent-text shrink-0 mt-0.5 sm:mt-0" />
                    <div className="text-xs flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
                      <span className="text-stone-500">Raqam:</span>
                      <span className="font-mono font-bold text-sm text-stone-900 dark:text-stone-100 select-all break-all">
                        {ord.phone}
                      </span>
                      {ord.code && (
                        <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                          Kod: {ord.code}
                        </span>
                      )}
                      {ord.password && (
                        <span className="font-mono text-stone-700 dark:text-stone-300 break-all">
                          2FA: {ord.password}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busyOrderId === ord.id}
                    onClick={() => void handleGetCode(ord.id)}
                    className="ios-tap min-h-[44px] px-4 py-2 rounded-[18px] ios-accent-bg text-xs font-semibold whitespace-nowrap shrink-0 w-full sm:w-auto"
                  >
                    {busyOrderId === ord.id ? 'Tekshirilmoqda...' : 'Kirish kodini olish'}
                  </button>
                </div>
              )}

              {/* NFT Rent Controls */}
              {ord.product === 'rent' && ord.status === 'active' && (
                <div className="pt-3 border-t border-[var(--cream-border)] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-stone-600 dark:text-stone-300 font-medium">
                      <KeyRound className="w-3.5 h-3.5 inline mr-1.5 ios-accent-text" />
                      {ord.days} kun · {formatSecondsLeft(ord.seconds_left)}
                    </span>
                    <span
                      className={`font-medium ${
                        ord.connected ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {ord.connected ? 'Fragment ulangan' : 'Fragment ulanmagan'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        aria-label="Fragment TON Connect havolasi"
                        value={connectInputs[ord.id] || ''}
                        onChange={(e) =>
                          setConnectInputs((p) => ({ ...p, [ord.id]: e.target.value }))
                        }
                        placeholder="tc://?v=2&id=..."
                        className="flex-1 min-h-[44px] px-3 rounded-[18px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] text-stone-900 dark:text-stone-100 text-[16px] sm:text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[var(--season-accent)]"
                      />
                      <button
                        type="button"
                        disabled={busyOrderId === ord.id}
                        onClick={() => void handleConnectRent(ord.id)}
                        className="ios-tap min-h-[44px] px-3.5 rounded-[18px] ios-accent-bg text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        <span>{ord.connected ? 'Qayta ulash' : 'Fragment ulash'}</span>
                      </button>
                    </div>

                    <div className="flex gap-2">
                      <select
                        aria-label="Uzaytirish kunlari"
                        value={extendDays[ord.id] || 3}
                        onChange={(e) =>
                          setExtendDays((p) => ({ ...p, [ord.id]: Number(e.target.value) }))
                        }
                        className="min-h-[44px] px-3 rounded-[18px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] text-stone-900 dark:text-stone-100 text-[16px] sm:text-xs font-medium"
                      >
                        <option value={1}>+1 kun</option>
                        <option value={3}>+3 kun</option>
                        <option value={7}>+7 kun</option>
                        <option value={14}>+14 kun</option>
                        <option value={30}>+30 kun</option>
                      </select>
                      <button
                        type="button"
                        disabled={busyOrderId === ord.id || ord.extending}
                        onClick={() => void handleExtendRent(ord.id)}
                        className="ios-tap flex-1 min-h-[44px] px-3 rounded-[18px] border border-[var(--cream-border)] bg-[var(--cream-surface)] hover:border-stone-400/50 text-xs font-semibold text-stone-800 dark:text-stone-100 inline-flex items-center justify-center gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{ord.extending ? 'Uzaytirilmoqda...' : 'Muddatni uzaytirish'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {actionFeedback[ord.id] && (
                <p className="text-xs font-medium ios-accent-text break-words">
                  {actionFeedback[ord.id]}
                </p>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
