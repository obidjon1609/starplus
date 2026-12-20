import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Calculator,
  Database,
  Download,
  KeyRound,
  Layers,
  Lock,
  LogOut,
  Megaphone,
  Palette,
  Percent,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  CustomBotCommand,
  CustomOffer,
  PartnerConfig,
  ProductKey,
  PromoCodeRule,
} from '../shared/types';
import {
  ALL_PRODUCT_LABELS,
  calculateSellPrice,
  DEFAULT_ENABLED_PRODUCTS,
  PRODUCT_LABELS,
} from '../shared/pricing';
import { formatCompactDate, formatUzs } from '../shared/validation';
import {
  changeAdminPasscodeApi,
  claimAdminPasscodeApi,
  clearAdminBotActivityApi,
  fetchAdminAuthStatus,
  fetchAdminOverview,
  loginAdminApi,
  logoutAdminApi,
  resetAdminConfigApi,
  restartAdminBotApi,
  setAdminToken,
  simulateBotCommandApi,
  updateAdminConfig,
  type AdminOverviewResponse,
} from '../utils/api';
import { ProductIcon } from './ProductArtwork';
import { ToggleSwitch } from './admin/ToggleSwitch';

interface PartnerConsoleViewProps {
  onConfigUpdated: () => void;
}

type AdminTabKey = 'general' | 'services' | 'pricing' | 'design' | 'bot' | 'system';

const ADMIN_TABS: Array<{ key: AdminTabKey; label: string; icon: React.ReactNode }> = [
  { key: 'general', label: 'Umumiy', icon: <Settings className="w-4 h-4" /> },
  { key: 'services', label: 'Xizmatlar', icon: <Layers className="w-4 h-4" /> },
  { key: 'pricing', label: 'Narx & Promo', icon: <Percent className="w-4 h-4" /> },
  { key: 'design', label: 'Dizayn', icon: <Palette className="w-4 h-4" /> },
  { key: 'bot', label: 'Bot', icon: <Bot className="w-4 h-4" /> },
  { key: 'system', label: 'Tizim', icon: <Database className="w-4 h-4" /> },
];

export function PartnerConsoleView({ onConfigUpdated }: PartnerConsoleViewProps) {
  const [authState, setAuthState] = useState<{
    loading: boolean;
    needsSetup: boolean;
    authenticated: boolean;
    envConfigured: boolean;
  }>({ loading: true, needsSetup: false, authenticated: false, envConfigured: false });

  const [passcodeInput, setPasscodeInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [draftConfig, setDraftConfig] = useState<PartnerConfig | null>(null);
  const [activeAdminTab, setActiveAdminTab] = useState<AdminTabKey>('general');
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);

  // Dynamic item builders
  const [newPresetVal, setNewPresetVal] = useState('');
  const [newOffer, setNewOffer] = useState({
    emoji: '🎁',
    title: '',
    description: '',
    priceUzs: '25000',
    requiresRecipient: true,
  });
  const [newPromo, setNewPromo] = useState({
    code: '',
    discountPercent: '5',
    maxUses: '0',
  });
  const [newBotCmd, setNewBotCmd] = useState({
    command: '',
    description: '',
    replyText: '',
  });

  // Live profit simulator
  const [simProduct, setSimProduct] = useState<ProductKey>('stars');
  const [simCostUzs, setSimCostUzs] = useState(140000);

  // Bot simulator & actions
  const [simCommand, setSimCommand] = useState('/start');
  const [simReply, setSimReply] = useState<{
    replyText: string;
    buttons: Array<{ label: string; callback: string }>;
  } | null>(null);
  const [simLoading, setSimLoading] = useState(false);
  const [botRestarting, setBotRestarting] = useState(false);

  // Security & System states
  const [passForm, setPassForm] = useState({ currentPasscode: '', newPasscode: '' });
  const [passNotice, setPassNotice] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const loadOverview = async () => {
    const data = await fetchAdminOverview();
    if (data.ok) {
      setOverview(data);
      setDraftConfig(data.config);
    }
  };

  useEffect(() => {
    async function init() {
      const status = await fetchAdminAuthStatus();
      setAuthState({
        loading: false,
        needsSetup: status.needsSetup,
        authenticated: status.authenticated,
        envConfigured: status.envConfigured,
      });
      if (status.authenticated) {
        await loadOverview();
      }
    }
    void init();
  }, []);

  const hasUnsavedChanges = useMemo(() => {
    if (!overview || !draftConfig) return false;
    return JSON.stringify(overview.config) !== JSON.stringify(draftConfig);
  }, [overview, draftConfig]);

  const activeServicesCount = useMemo(() => {
    if (!draftConfig) return 8;
    return (Object.keys(DEFAULT_ENABLED_PRODUCTS) as ProductKey[]).filter(
      (k) => draftConfig.enabledProducts[k] !== false
    ).length;
  }, [draftConfig]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const res = authState.needsSetup
      ? await claimAdminPasscodeApi(passcodeInput)
      : await loginAdminApi(passcodeInput);

    if (!res.ok || !res.token) {
      setAuthError(res.error || 'Kirishda xatolik.');
      return;
    }
    setAdminToken(res.token);
    setPasscodeInput('');
    setAuthState((p) => ({ ...p, needsSetup: false, authenticated: true }));
    await loadOverview();
  };

  const handleLogout = async () => {
    await logoutAdminApi();
    setAdminToken('');
    setOverview(null);
    setAuthState((p) => ({ ...p, authenticated: false }));
  };

  const saveConfigNow = async (nextConfig?: PartnerConfig) => {
    const target = nextConfig || draftConfig;
    if (!target) return;
    setSaving(true);
    setSaveNotice(null);
    setErrorNotice(null);
    const res = await updateAdminConfig(target);
    setSaving(false);
    if (res.ok) {
      setDraftConfig(res.config);
      setSaveNotice('Barcha loyiha sozlamalari saqlandi.');
      onConfigUpdated();
      await loadOverview();
    } else {
      setErrorNotice('Sozlamalarni saqlashda xatolik yuz berdi.');
    }
  };

  const runBotSim = async (cmd: string) => {
    setSimCommand(cmd);
    setSimLoading(true);
    const res = await simulateBotCommandApi(cmd);
    setSimLoading(false);
    if (res.ok) {
      setSimReply({ replyText: res.replyText, buttons: res.buttons });
    }
  };

  const handleRestartBot = async () => {
    setBotRestarting(true);
    const res = await restartAdminBotApi();
    setBotRestarting(false);
    if (res.ok) {
      setSaveNotice('Telegram bot sozlamalar bilan qayta ishga tushirildi.');
      await loadOverview();
    }
  };

  const handleResetAll = async () => {
    setSaving(true);
    const res = await resetAdminConfigApi();
    setSaving(false);
    setConfirmReset(false);
    if (res.ok) {
      setDraftConfig(res.config);
      setSaveNotice('Barcha sozlamalar standart holatga qaytarildi.');
      onConfigUpdated();
      await loadOverview();
    }
  };

  const handleChangePasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassNotice(null);
    const res = await changeAdminPasscodeApi(passForm.currentPasscode, passForm.newPasscode);
    if (!res.ok || !res.token) {
      setPassNotice(res.error || 'Parolni o‘zgartirib bo‘lmadi.');
      return;
    }
    setAdminToken(res.token);
    setPassForm({ currentPasscode: '', newPasscode: '' });
    setPassNotice('Admin paroli muvaffaqiyatli yangilandi.');
  };

  const handleExportOrdersJson = () => {
    if (!overview) return;
    const blob = new Blob([JSON.stringify(overview.recentLedger, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `starpulse-orders-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAddPreset = () => {
    if (!draftConfig) return;
    const num = Math.round(Number(newPresetVal));
    if (!Number.isInteger(num) || num < draftConfig.starsMin || num > draftConfig.starsMax) return;
    if (draftConfig.starsPresets.includes(num)) return;
    const next = [...draftConfig.starsPresets, num].sort((a, b) => a - b).slice(0, 12);
    setDraftConfig({ ...draftConfig, starsPresets: next });
    setNewPresetVal('');
  };

  const handleAddCustomOffer = () => {
    if (!draftConfig) return;
    const title = newOffer.title.trim();
    const price = Math.round(Number(newOffer.priceUzs));
    if (!title || !Number.isFinite(price) || price < 1000) return;
    const created: CustomOffer = {
      id: `offer_${Date.now().toString(36)}`,
      title: title.slice(0, 64),
      description: newOffer.description.trim().slice(0, 220),
      emoji: newOffer.emoji.trim().slice(0, 8) || '✨',
      priceUzs: price,
      requiresRecipient: newOffer.requiresRecipient,
      enabled: true,
      createdAt: Math.floor(Date.now() / 1000),
    };
    setDraftConfig({
      ...draftConfig,
      customOffers: [created, ...draftConfig.customOffers],
    });
    setNewOffer({ emoji: '🎁', title: '', description: '', priceUzs: '25000', requiresRecipient: true });
  };

  const handleAddPromoCode = () => {
    if (!draftConfig) return;
    const code = newPromo.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const pct = Math.max(1, Math.min(90, Math.round(Number(newPromo.discountPercent) || 0)));
    const maxUses = Math.max(0, Math.round(Number(newPromo.maxUses) || 0));
    if (code.length < 2) return;
    if (draftConfig.promoCodes.some((p) => p.code === code)) return;
    const created: PromoCodeRule = {
      code,
      discountPercent: pct,
      active: true,
      maxUses,
      usedCount: 0,
    };
    setDraftConfig({
      ...draftConfig,
      promoCodes: [created, ...draftConfig.promoCodes],
    });
    setNewPromo({ code: '', discountPercent: '5', maxUses: '0' });
  };

  const handleAddBotCommand = () => {
    if (!draftConfig) return;
    const raw = newBotCmd.command.trim().toLowerCase().replace(/^\/+/, '').replace(/[^a-z0-9_]/g, '');
    if (raw.length < 2 || !newBotCmd.replyText.trim()) return;
    const fullCmd = `/${raw}`;
    if (['/start', '/balance', '/orders', '/help'].includes(fullCmd)) return;
    if (draftConfig.customBotCommands.some((c) => c.command === fullCmd)) return;
    const created: CustomBotCommand = {
      command: fullCmd,
      description: newBotCmd.description.trim() || `${raw} ma'lumoti`,
      replyText: newBotCmd.replyText.trim(),
      enabled: true,
    };
    setDraftConfig({
      ...draftConfig,
      customBotCommands: [created, ...draftConfig.customBotCommands],
    });
    setNewBotCmd({ command: '', description: '', replyText: '' });
  };

  if (authState.loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center text-sm text-stone-500">
        Admin panel yuklanmoqda...
      </div>
    );
  }

  if (!authState.authenticated) {
    return (
      <section className="max-w-md mx-auto px-3 sm:px-4 py-8 sm:py-12 pb-24">
        <form
          onSubmit={(e) => void handleAuthSubmit(e)}
          className="ios-widget p-5 sm:p-6 space-y-5"
        >
          <div className="w-11 h-11 rounded-[14px] ios-accent-tint flex items-center justify-center">
            <Lock className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h1 className="font-display text-xl font-bold text-stone-900 dark:text-stone-100">
              {authState.needsSetup
                ? 'Admin panel parolini o‘rnating'
                : 'Admin panelga kirish'}
            </h1>
            <p className="text-sm text-stone-500 dark:text-stone-400">
              {authState.needsSetup
                ? 'Birinchi marta kirishda boshqaruv parolini yarating (kamida 6 ta belgi). Barcha loyiha sozlamalari shu yerdan boshqariladi.'
                : 'Xizmatlarni yoqish/o‘chirish, narx ustamalari, promo-kodlar va Telegram botni boshqarish uchun parolni kiriting.'}
            </p>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="admin-passcode"
              className="block text-sm font-medium text-stone-700 dark:text-stone-300"
            >
              Boshqaruv paroli
            </label>
            <input
              id="admin-passcode"
              type="password"
              required
              minLength={6}
              value={passcodeInput}
              onChange={(e) => setPasscodeInput(e.target.value)}
              placeholder="Kamida 6 ta belgi"
              className="w-full min-h-[44px] px-3.5 rounded-[14px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] text-stone-900 dark:text-stone-100 text-[16px] sm:text-sm focus:outline-none focus:ring-2 focus:ring-[var(--season-accent)]"
            />
          </div>

          {authError && (
            <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
              {authError}
            </p>
          )}

          <button
            type="submit"
            className="ios-tap w-full min-h-[48px] rounded-[14px] ios-accent-bg text-sm font-semibold transition-all"
          >
            {authState.needsSetup ? 'Parolni saqlash va kirish' : 'Panelga kirish'}
          </button>
        </form>
      </section>
    );
  }

  return (
    <section className="max-w-7xl mx-auto px-3 sm:px-6 py-5 sm:py-8 pb-24 md:pb-12 space-y-5 sm:space-y-6">
      {/* Header Strip */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[var(--cream-border)] pb-5">
        <div className="min-w-0">
          <h1 className="font-display text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-100">
            Admin Panel · To‘liq Loyiha Boshqaruvi
          </h1>
          <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 mt-1">
            {overview?.liveApiConfigured ? 'Jonli TrafikPlus API' : 'Sandbox (TP_API_KEY kiritilmagan)'}
            {' · '}
            Bot: {overview?.botStatus.configured ? `${overview.botStatus.mode}` : 'Simulyator'}
            {draftConfig?.maintenanceMode ? ' · Texnik rejim yoqilgan' : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={saving || !draftConfig}
            onClick={() => void saveConfigNow()}
            data-testid="admin-save-all"
            className={`ios-tap min-h-[42px] px-4 py-2 rounded-[14px] text-xs font-semibold inline-flex items-center gap-2 transition-all ${
              hasUnsavedChanges
                ? 'ios-accent-bg shadow-sm'
                : 'ios-accent-bg opacity-90'
            }`}
          >
            <Save className="w-4 h-4" />
            <span>
              {saving
                ? 'Saqlanmoqda...'
                : hasUnsavedChanges
                  ? 'O‘zgarishlarni saqlash'
                  : 'Sozlamalarni saqlash'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="ios-tap min-h-[42px] px-3.5 py-2 rounded-[14px] border border-[var(--cream-border)] bg-[var(--cream-surface)] text-xs font-semibold text-stone-700 dark:text-stone-200 hover:border-stone-400/50 inline-flex items-center gap-1.5"
          >
            <LogOut className="w-4 h-4" />
            <span>Chiqish</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {(saveNotice || errorNotice || hasUnsavedChanges) && (
        <div
          className={`px-4 py-2.5 rounded-[14px] border text-xs font-medium flex flex-wrap items-center justify-between gap-2 ${
            errorNotice
              ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
              : hasUnsavedChanges
                ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          <span>
            {errorNotice || (hasUnsavedChanges ? 'Saqlanmagan o‘zgarishlar mavjud — «Saqlash» tugmasini bosing.' : saveNotice)}
          </span>
        </div>
      )}

      {/* KPI Cards */}
      {overview && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="ios-widget p-4 sm:p-5 min-w-0">
            <p className="text-xs text-stone-500 dark:text-stone-400 truncate">Hamkor API balansi</p>
            <p className="font-display text-lg sm:text-2xl font-bold text-stone-900 dark:text-stone-100 mt-1 tabular-nums truncate">
              {overview.balance !== null ? formatUzs(overview.balance) : '—'}
            </p>
            <p className="text-[11px] sm:text-xs text-stone-500 dark:text-stone-400 mt-1 truncate">
              Limit: {overview.me?.limits.requests_per_minute || 120} so‘rov/daq
            </p>
          </div>
          <div className="ios-widget p-4 sm:p-5 min-w-0">
            <p className="text-xs text-stone-500 dark:text-stone-400 truncate">Jami sotuvlar</p>
            <p className="font-display text-lg sm:text-2xl font-bold text-stone-900 dark:text-stone-100 mt-1 tabular-nums truncate">
              {formatUzs(overview.stats.totalRevenue)}
            </p>
            <p className="text-[11px] sm:text-xs text-stone-500 dark:text-stone-400 mt-1 tabular-nums truncate">
              {overview.stats.ordersCount} ta buyurtma
            </p>
          </div>
          <div className="ios-widget p-4 sm:p-5 min-w-0">
            <p className="text-xs text-stone-500 dark:text-stone-400 truncate">Sof foyda</p>
            <p className="font-display text-lg sm:text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums truncate">
              {formatUzs(overview.stats.totalProfit)}
            </p>
            <p className="text-[11px] sm:text-xs text-stone-500 dark:text-stone-400 mt-1 truncate">
              Ustama daromadi
            </p>
          </div>
          <div className="ios-widget p-4 sm:p-5 min-w-0">
            <p className="text-xs text-stone-500 dark:text-stone-400 truncate">Faol xizmatlar</p>
            <p className="font-display text-lg sm:text-2xl font-bold ios-accent-text mt-1 tabular-nums">
              {activeServicesCount} / 8 bo‘lim
            </p>
            <p className="text-[11px] sm:text-xs text-stone-500 dark:text-stone-400 mt-1 truncate">
              +{draftConfig?.customOffers.filter((o) => o.enabled).length || 0} maxsus taklif
            </p>
          </div>
        </div>
      )}

      {/* 6-Tab Creamy iOS Segmented Bar */}
      <div
        role="tablist"
        aria-label="Admin panel bo‘limlari"
        className="flex items-center gap-1.5 p-1.5 rounded-[18px] ios-track overflow-x-auto scrollbar-none"
      >
        {ADMIN_TABS.map((tab) => {
          const active = activeAdminTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`admin-tab-${tab.key}`}
              onClick={() => setActiveAdminTab(tab.key)}
              className={`ios-tap min-h-[42px] px-3.5 sm:px-4 py-2 rounded-[13px] text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-all ${
                active
                  ? 'ios-accent-bg shadow-xs'
                  : 'text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {draftConfig && (
        <div className="space-y-6">
          {/* TAB 1: UMUMIY & REJIM */}
          {activeAdminTab === 'general' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-6 space-y-5">
                <div className="ios-widget p-4 sm:p-6 space-y-4">
                  <div className="flex items-center gap-2.5 border-b border-[var(--cream-border)] pb-3">
                    <AlertTriangle className="w-5 h-5 ios-accent-text shrink-0" />
                    <h2 className="font-display text-base sm:text-lg font-semibold text-stone-900 dark:text-stone-100">
                      Loyiha rejimi va texnik tanaffus
                    </h2>
                  </div>

                  <ToggleSwitch
                    id="toggle-maintenance"
                    testId="toggle-maintenance"
                    checked={draftConfig.maintenanceMode}
                    onChange={(next) => setDraftConfig({ ...draftConfig, maintenanceMode: next })}
                    label="Texnik rejim (Maintenance Mode)"
                    description="Yoqilganda WebApp va Bot orqali xaridlar vaqtincha to‘xtatiladi, admin panel ochiq qoladi."
                  />

                  <div className="space-y-1.5">
                    <label
                      htmlFor="maintenance-msg"
                      className="block text-xs font-medium text-stone-600 dark:text-stone-400"
                    >
                      Texnik rejim xabari
                    </label>
                    <textarea
                      id="maintenance-msg"
                      rows={2}
                      value={draftConfig.maintenanceMessage}
                      onChange={(e) =>
                        setDraftConfig({ ...draftConfig, maintenanceMessage: e.target.value })
                      }
                      className="w-full p-3 rounded-[14px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] text-stone-900 dark:text-stone-100 text-[16px] sm:text-sm focus:outline-none focus:ring-2 focus:ring-[var(--season-accent)]"
                    />
                  </div>
                </div>

                <div className="ios-widget p-4 sm:p-6 space-y-4">
                  <div className="flex items-center gap-2.5 border-b border-[var(--cream-border)] pb-3">
                    <Megaphone className="w-5 h-5 ios-accent-text shrink-0" />
                    <h2 className="font-display text-base sm:text-lg font-semibold text-stone-900 dark:text-stone-100">
                      Do‘kon e’lon banneri (Aksiya / Yangilik)
                    </h2>
                  </div>

                  <ToggleSwitch
                    id="toggle-announcement"
                    testId="toggle-announcement"
                    checked={draftConfig.announcement.enabled}
                    onChange={(next) =>
                      setDraftConfig({
                        ...draftConfig,
                        announcement: { ...draftConfig.announcement, enabled: next },
                      })
                    }
                    label="Yuqori e’lon bannerini yoqish"
                    description="Do‘kon tepasida barcha mijozlarga ko‘rinadigan muhim xabarni chiqaradi."
                  />

                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { key: 'promo', label: 'Aksiya' },
                        { key: 'info', label: 'Ma’lumot' },
                        { key: 'warning', label: 'Ogohlantirish' },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.key}
                        type="button"
                        onClick={() =>
                          setDraftConfig({
                            ...draftConfig,
                            announcement: { ...draftConfig.announcement, tone: t.key },
                          })
                        }
                        className={`ios-tap min-h-[38px] rounded-[12px] text-xs font-semibold border transition-all ${
                          draftConfig.announcement.tone === t.key
                            ? 'ios-accent-bg border-transparent'
                            : 'ios-track text-stone-700 dark:text-stone-300'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="announcement-text"
                      className="block text-xs font-medium text-stone-600 dark:text-stone-400"
                    >
                      Banner matni
                    </label>
                    <input
                      id="announcement-text"
                      type="text"
                      maxLength={200}
                      value={draftConfig.announcement.text}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          announcement: { ...draftConfig.announcement, text: e.target.value },
                        })
                      }
                      placeholder="Masalan: PROMO5 kodi bilan 5% chegirma!"
                      className="w-full min-h-[44px] px-3.5 rounded-[14px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] text-stone-900 dark:text-stone-100 text-[16px] sm:text-sm focus:outline-none focus:ring-2 focus:ring-[var(--season-accent)]"
                    />
                  </div>
                </div>
              </div>

              <div className="lg:col-span-6 ios-widget p-4 sm:p-6 space-y-4">
                <div className="flex items-center gap-2.5 border-b border-[var(--cream-border)] pb-3">
                  <ShieldCheck className="w-5 h-5 ios-accent-text shrink-0" />
                  <h2 className="font-display text-base sm:text-lg font-semibold text-stone-900 dark:text-stone-100">
                    Do‘kon brendi va sarlavhalar
                  </h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-stone-600 dark:text-stone-400">
                      Do‘kon nomi
                    </label>
                    <input
                      type="text"
                      value={draftConfig.storeName}
                      onChange={(e) => setDraftConfig({ ...draftConfig, storeName: e.target.value })}
                      className="w-full min-h-[44px] px-3.5 rounded-[14px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] text-stone-900 dark:text-stone-100 text-[16px] sm:text-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-stone-600 dark:text-stone-400">
                      Qo‘llab-quvvatlash (@username)
                    </label>
                    <input
                      type="text"
                      value={draftConfig.supportUsername}
                      onChange={(e) =>
                        setDraftConfig({ ...draftConfig, supportUsername: e.target.value })
                      }
                      className="w-full min-h-[44px] px-3.5 rounded-[14px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] text-stone-900 dark:text-stone-100 text-[16px] sm:text-sm"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-stone-600 dark:text-stone-400">
                    Bot username (@username)
                  </label>
                  <input
                    type="text"
                    value={draftConfig.botUsername}
                    onChange={(e) => setDraftConfig({ ...draftConfig, botUsername: e.target.value })}
                    className="w-full min-h-[44px] px-3.5 rounded-[14px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] text-stone-900 dark:text-stone-100 text-[16px] sm:text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-stone-600 dark:text-stone-400">
                    Asosiy sahifa kichik yorlig‘i (Tagline)
                  </label>
                  <input
                    type="text"
                    value={draftConfig.heroTagline}
                    onChange={(e) => setDraftConfig({ ...draftConfig, heroTagline: e.target.value })}
                    className="w-full min-h-[44px] px-3.5 rounded-[14px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] text-stone-900 dark:text-stone-100 text-[16px] sm:text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-stone-600 dark:text-stone-400">
                    Asosiy sahifa bosh sarlavhasi (Hero Title)
                  </label>
                  <textarea
                    rows={2}
                    value={draftConfig.heroTitle}
                    onChange={(e) => setDraftConfig({ ...draftConfig, heroTitle: e.target.value })}
                    className="w-full p-3 rounded-[14px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] text-stone-900 dark:text-stone-100 text-[16px] sm:text-sm"
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: XIZMATLAR & QO'SHISH */}
          {activeAdminTab === 'services' && (
            <div className="space-y-6">
              {/* Toggle 8 Core Services */}
              <div className="ios-widget p-4 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--cream-border)] pb-3">
                  <div>
                    <h2 className="font-display text-base sm:text-lg font-semibold text-stone-900 dark:text-stone-100">
                      Asosiy xizmatlarni yoqish yoki o‘chirish
                    </h2>
                    <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                      O‘chirilgan bo‘limlar WebApp do‘konida va Telegram bot menyusida yashiriladi.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setDraftConfig({
                        ...draftConfig,
                        enabledProducts: { ...DEFAULT_ENABLED_PRODUCTS },
                      })
                    }
                    className="ios-tap min-h-[36px] px-3 rounded-[11px] ios-track text-xs font-semibold text-stone-800 dark:text-stone-200"
                  >
                    Barchasini yoqish
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {(Object.keys(PRODUCT_LABELS) as ProductKey[]).map((key) => {
                    const enabled = draftConfig.enabledProducts[key] !== false;
                    return (
                      <div
                        key={key}
                        className={`p-3.5 rounded-[16px] border transition-all flex items-center justify-between gap-2 ${
                          enabled
                            ? 'border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#1E212A]'
                            : 'border-dashed border-stone-300 dark:border-stone-700 opacity-75'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-[10px] ios-accent-tint flex items-center justify-center shrink-0">
                            <ProductIcon product={key} className="w-4 h-4" />
                          </div>
                          <span className="text-xs sm:text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                            {PRODUCT_LABELS[key]}
                          </span>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={enabled}
                          aria-label={`${PRODUCT_LABELS[key]} yoqish/o‘chirish`}
                          data-testid={`toggle-product-${key}`}
                          onClick={() =>
                            setDraftConfig({
                              ...draftConfig,
                              enabledProducts: {
                                ...draftConfig.enabledProducts,
                                [key]: !enabled,
                              },
                            })
                          }
                          className={`ios-tap relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
                            enabled
                              ? 'ios-accent-bg border-transparent'
                              : 'bg-stone-200 dark:bg-stone-700 border-stone-300 dark:border-stone-600'
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                              enabled ? 'translate-x-5.5' : 'translate-x-1'
                            }`}
                          />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Stars Presets Builder */}
                <div className="lg:col-span-5 ios-widget p-4 sm:p-6 space-y-4">
                  <div className="border-b border-[var(--cream-border)] pb-3">
                    <h2 className="font-display text-base sm:text-lg font-semibold text-stone-900 dark:text-stone-100">
                      Tezkor Stars tugmalarini tahrirlash
                    </h2>
                    <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                      Do‘kon va botdagi tezkor tanlov tugmalariga yangi miqdor qo‘shing yoki o‘chiring.
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {draftConfig.starsPresets.map((preset) => (
                      <div
                        key={preset}
                        className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1.5 rounded-[12px] ios-track border text-xs font-mono font-semibold text-stone-900 dark:text-stone-100"
                      >
                        <span>⭐ {preset}</span>
                        {draftConfig.starsPresets.length > 1 && (
                          <button
                            type="button"
                            aria-label={`${preset} tugmasini o‘chirish`}
                            onClick={() =>
                              setDraftConfig({
                                ...draftConfig,
                                starsPresets: draftConfig.starsPresets.filter((x) => x !== preset),
                              })
                            }
                            className="p-1 rounded-md text-stone-400 hover:text-rose-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="number"
                      min={draftConfig.starsMin}
                      max={draftConfig.starsMax}
                      value={newPresetVal}
                      onChange={(e) => setNewPresetVal(e.target.value)}
                      placeholder="Masalan: 5000"
                      className="flex-1 min-h-[44px] px-3 rounded-[14px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] text-stone-900 dark:text-stone-100 text-[16px] sm:text-sm font-mono"
                    />
                    <button
                      type="button"
                      onClick={handleAddPreset}
                      className="ios-tap min-h-[44px] px-4 rounded-[14px] ios-accent-bg text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Qo‘shish</span>
                    </button>
                  </div>
                </div>

                {/* Custom Storefront Offers */}
                <div className="lg:col-span-7 ios-widget p-4 sm:p-6 space-y-5">
                  <div className="flex items-center gap-2.5 border-b border-[var(--cream-border)] pb-3">
                    <Sparkles className="w-5 h-5 ios-accent-text shrink-0" />
                    <div>
                      <h2 className="font-display text-base sm:text-lg font-semibold text-stone-900 dark:text-stone-100">
                        Yangi maxsus taklif / xizmat qo‘shish
                      </h2>
                      <p className="text-xs text-stone-500 dark:text-stone-400">
                        O‘zingizning VIP paket, kanal reklamasi yoki maxsus xizmatingizni do‘konga qo‘shing.
                      </p>
                    </div>
                  </div>

                  <div className="p-4 rounded-[16px] ios-track border space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                      <input
                        type="text"
                        aria-label="Taklif belgisi"
                        value={newOffer.emoji}
                        onChange={(e) => setNewOffer({ ...newOffer, emoji: e.target.value })}
                        placeholder="🎁"
                        className="sm:col-span-2 min-h-[44px] px-3 text-center rounded-[12px] border border-[var(--cream-border)] bg-[var(--cream-surface)] text-stone-900 dark:text-stone-100 text-[16px] sm:text-sm"
                      />
                      <input
                        type="text"
                        aria-label="Maxsus taklif nomi"
                        data-testid="new-offer-title"
                        value={newOffer.title}
                        onChange={(e) => setNewOffer({ ...newOffer, title: e.target.value })}
                        placeholder="Masalan: VIP Kanal Reklamasi"
                        className="sm:col-span-6 min-h-[44px] px-3 rounded-[12px] border border-[var(--cream-border)] bg-[var(--cream-surface)] text-stone-900 dark:text-stone-100 text-[16px] sm:text-sm"
                      />
                      <input
                        type="number"
                        min={1000}
                        step={1000}
                        aria-label="Narx (UZS)"
                        data-testid="new-offer-price"
                        value={newOffer.priceUzs}
                        onChange={(e) => setNewOffer({ ...newOffer, priceUzs: e.target.value })}
                        placeholder="50000"
                        className="sm:col-span-4 min-h-[44px] px-3 rounded-[12px] border border-[var(--cream-border)] bg-[var(--cream-surface)] text-stone-900 dark:text-stone-100 text-[16px] sm:text-sm font-mono"
                      />
                    </div>
                    <input
                      type="text"
                      aria-label="Taklif tavsifi"
                      value={newOffer.description}
                      onChange={(e) => setNewOffer({ ...newOffer, description: e.target.value })}
                      placeholder="Qisqa tavsif (ixtiyoriy)..."
                      className="w-full min-h-[42px] px-3 rounded-[12px] border border-[var(--cream-border)] bg-[var(--cream-surface)] text-stone-900 dark:text-stone-100 text-[16px] sm:text-sm"
                    />
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <label className="inline-flex items-center gap-2 text-xs text-stone-700 dark:text-stone-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newOffer.requiresRecipient}
                          onChange={(e) =>
                            setNewOffer({ ...newOffer, requiresRecipient: e.target.checked })
                          }
                          className="w-4 h-4 rounded"
                        />
                        <span>Xaridorda Telegram @username so‘ralsin</span>
                      </label>
                      <button
                        type="button"
                        data-testid="add-offer-btn"
                        onClick={handleAddCustomOffer}
                        className="ios-tap min-h-[42px] px-4 rounded-[12px] ios-accent-bg text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Taklif qo‘shish</span>
                      </button>
                    </div>
                  </div>

                  {draftConfig.customOffers.length === 0 ? (
                    <p className="text-xs text-stone-500 dark:text-stone-400">
                      Hozircha maxsus takliflar qo‘shilmagan.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {draftConfig.customOffers.map((offer) => (
                        <div
                          key={offer.id}
                          className="p-3.5 rounded-[14px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#1E212A] flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <span className="text-xl shrink-0">{offer.emoji}</span>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                                {offer.title}
                              </p>
                              <p className="font-mono text-xs ios-accent-text tabular-nums">
                                {formatUzs(offer.priceUzs)}
                                {offer.description ? ` · ${offer.description}` : ''}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={offer.enabled}
                              aria-label={`${offer.title} holati`}
                              onClick={() =>
                                setDraftConfig({
                                  ...draftConfig,
                                  customOffers: draftConfig.customOffers.map((o) =>
                                    o.id === offer.id ? { ...o, enabled: !o.enabled } : o
                                  ),
                                })
                              }
                              className={`ios-tap relative inline-flex h-6 w-11 items-center rounded-full border ${
                                offer.enabled
                                  ? 'ios-accent-bg border-transparent'
                                  : 'bg-stone-300 dark:bg-stone-700 border-transparent'
                              }`}
                            >
                              <span
                                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                                  offer.enabled ? 'translate-x-5.5' : 'translate-x-1'
                                }`}
                              />
                            </button>
                            <button
                              type="button"
                              aria-label={`${offer.title} o‘chirish`}
                              onClick={() =>
                                setDraftConfig({
                                  ...draftConfig,
                                  customOffers: draftConfig.customOffers.filter((o) => o.id !== offer.id),
                                })
                              }
                              className="p-2 rounded-[10px] text-stone-400 hover:text-rose-600"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: NARXLAR & PROMO */}
          {activeAdminTab === 'pricing' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 space-y-6">
                <div className="ios-widget p-4 sm:p-6 space-y-4">
                  <h2 className="font-display text-base sm:text-lg font-semibold text-stone-900 dark:text-stone-100 border-b border-[var(--cream-border)] pb-3">
                    Har bir bo‘lim uchun ustama (Markup)
                  </h2>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-[var(--cream-border)] text-xs text-stone-500">
                          <th className="py-2 font-medium">Bo‘lim</th>
                          <th className="py-2 font-medium text-right">Ustama (%)</th>
                          <th className="py-2 font-medium text-right">Qo‘shimcha (UZS)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--cream-border)]">
                        {(Object.keys(PRODUCT_LABELS) as ProductKey[]).map((key) => {
                          const rule = draftConfig.markups[key];
                          return (
                            <tr key={key}>
                              <td className="py-2.5 pr-2 text-xs sm:text-sm font-medium text-stone-800 dark:text-stone-200">
                                {PRODUCT_LABELS[key]}
                              </td>
                              <td className="py-2.5 text-right">
                                <input
                                  type="number"
                                  min={0}
                                  max={200}
                                  value={rule.percent}
                                  onChange={(e) =>
                                    setDraftConfig({
                                      ...draftConfig,
                                      markups: {
                                        ...draftConfig.markups,
                                        [key]: { ...rule, percent: Number(e.target.value) },
                                      },
                                    })
                                  }
                                  className="w-16 sm:w-20 min-h-[38px] px-2 text-right rounded-[10px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] font-mono text-[16px] sm:text-xs tabular-nums"
                                />
                              </td>
                              <td className="py-2.5 pl-2 text-right">
                                <input
                                  type="number"
                                  min={0}
                                  step={500}
                                  value={rule.flatUzs}
                                  onChange={(e) =>
                                    setDraftConfig({
                                      ...draftConfig,
                                      markups: {
                                        ...draftConfig.markups,
                                        [key]: { ...rule, flatUzs: Number(e.target.value) },
                                      },
                                    })
                                  }
                                  className="w-24 sm:w-28 min-h-[38px] px-2 text-right rounded-[10px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] font-mono text-[16px] sm:text-xs tabular-nums"
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Limits & Safety */}
                <div className="ios-widget p-4 sm:p-6 space-y-4">
                  <h2 className="font-display text-base sm:text-lg font-semibold text-stone-900 dark:text-stone-100 border-b border-[var(--cream-border)] pb-3">
                    Buyurtma limitlari va narx himoyasi
                  </h2>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="space-y-1">
                      <label className="block text-xs text-stone-500">Min Stars</label>
                      <input
                        type="number"
                        min={50}
                        max={10000}
                        value={draftConfig.starsMin}
                        onChange={(e) =>
                          setDraftConfig({ ...draftConfig, starsMin: Number(e.target.value) })
                        }
                        className="w-full min-h-[42px] px-3 rounded-[12px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] font-mono text-[16px] sm:text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs text-stone-500">Max Stars</label>
                      <input
                        type="number"
                        min={50}
                        max={100000}
                        value={draftConfig.starsMax}
                        onChange={(e) =>
                          setDraftConfig({ ...draftConfig, starsMax: Number(e.target.value) })
                        }
                        className="w-full min-h-[42px] px-3 rounded-[12px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] font-mono text-[16px] sm:text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs text-stone-500">Max Ijara (kun)</label>
                      <input
                        type="number"
                        min={1}
                        max={90}
                        value={draftConfig.rentMaxDays}
                        onChange={(e) =>
                          setDraftConfig({ ...draftConfig, rentMaxDays: Number(e.target.value) })
                        }
                        className="w-full min-h-[42px] px-3 rounded-[12px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] font-mono text-[16px] sm:text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs text-stone-500">max_price bufer (%)</label>
                      <input
                        type="number"
                        min={1}
                        max={25}
                        value={draftConfig.maxPriceTolerancePercent}
                        onChange={(e) =>
                          setDraftConfig({
                            ...draftConfig,
                            maxPriceTolerancePercent: Number(e.target.value),
                          })
                        }
                        className="w-full min-h-[42px] px-3 rounded-[12px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] font-mono text-[16px] sm:text-xs"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5 space-y-6">
                {/* Live Profit Calculator */}
                <div className="ios-widget p-4 sm:p-6 space-y-4">
                  <div className="flex items-center gap-2 border-b border-[var(--cream-border)] pb-3">
                    <Calculator className="w-5 h-5 ios-accent-text" />
                    <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100">
                      Jonli foyda kalkulyatori
                    </h2>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <select
                      aria-label="Bo‘limni tanlash"
                      value={simProduct}
                      onChange={(e) => setSimProduct(e.target.value as ProductKey)}
                      className="min-h-[42px] px-3 rounded-[12px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] text-[16px] sm:text-xs"
                    >
                      {(Object.keys(PRODUCT_LABELS) as ProductKey[]).map((k) => (
                        <option key={k} value={k}>
                          {PRODUCT_LABELS[k]}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={1000}
                      step={5000}
                      aria-label="Asl API tannarxi"
                      value={simCostUzs}
                      onChange={(e) => setSimCostUzs(Number(e.target.value))}
                      className="min-h-[42px] px-3 rounded-[12px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] font-mono text-[16px] sm:text-xs"
                    />
                  </div>
                  {(() => {
                    const calc = calculateSellPrice(simCostUzs, draftConfig.markups[simProduct]);
                    return (
                      <div className="p-3.5 rounded-[14px] ios-track grid grid-cols-2 gap-3 text-xs">
                        <div>
                          <p className="text-stone-500">Mijoz narxi:</p>
                          <p className="font-mono text-base font-bold text-stone-900 dark:text-white mt-0.5 tabular-nums">
                            {formatUzs(calc.sellPrice)}
                          </p>
                        </div>
                        <div>
                          <p className="text-stone-500">Sizning sof foydangiz:</p>
                          <p className="font-mono text-base font-bold text-emerald-700 dark:text-emerald-400 mt-0.5 tabular-nums">
                            +{formatUzs(calc.profit)}
                          </p>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Promo Codes Manager */}
                <div className="ios-widget p-4 sm:p-6 space-y-4">
                  <div className="border-b border-[var(--cream-border)] pb-3">
                    <h2 className="font-display text-base sm:text-lg font-semibold text-stone-900 dark:text-stone-100">
                      Promo-kodlar yaratish va boshqarish
                    </h2>
                    <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                      Server chegirmalarni tannarxdan pastga tushirmaydi (zarar ko‘rish himoyasi).
                    </p>
                  </div>

                  <div className="p-3.5 rounded-[14px] ios-track border space-y-2.5">
                    <div className="grid grid-cols-3 gap-2">
                      <input
                        type="text"
                        data-testid="new-promo-code"
                        value={newPromo.code}
                        onChange={(e) => setNewPromo({ ...newPromo, code: e.target.value.toUpperCase() })}
                        placeholder="PROMO5"
                        className="min-h-[42px] px-3 rounded-[11px] border border-[var(--cream-border)] bg-[var(--cream-surface)] font-mono text-[16px] sm:text-xs uppercase"
                      />
                      <input
                        type="number"
                        min={1}
                        max={90}
                        data-testid="new-promo-percent"
                        value={newPromo.discountPercent}
                        onChange={(e) => setNewPromo({ ...newPromo, discountPercent: e.target.value })}
                        placeholder="Chegirma %"
                        className="min-h-[42px] px-3 rounded-[11px] border border-[var(--cream-border)] bg-[var(--cream-surface)] font-mono text-[16px] sm:text-xs"
                      />
                      <input
                        type="number"
                        min={0}
                        value={newPromo.maxUses}
                        onChange={(e) => setNewPromo({ ...newPromo, maxUses: e.target.value })}
                        placeholder="Limit (0=∞)"
                        className="min-h-[42px] px-3 rounded-[11px] border border-[var(--cream-border)] bg-[var(--cream-surface)] font-mono text-[16px] sm:text-xs"
                      />
                    </div>
                    <button
                      type="button"
                      data-testid="add-promo-btn"
                      onClick={handleAddPromoCode}
                      className="ios-tap w-full min-h-[40px] rounded-[11px] ios-accent-bg text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Promo-kod qo‘shish</span>
                    </button>
                  </div>

                  {draftConfig.promoCodes.length > 0 && (
                    <div className="space-y-2">
                      {draftConfig.promoCodes.map((p) => (
                        <div
                          key={p.code}
                          className="p-3 rounded-[12px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#1E212A] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="font-mono text-sm font-bold text-stone-900 dark:text-stone-100">
                              {p.code} · <span className="ios-accent-text">-{p.discountPercent}%</span>
                            </p>
                            <p className="text-[11px] text-stone-500 tabular-nums">
                              Ishlatildi: {p.usedCount} / {p.maxUses === 0 ? 'Cheksiz' : p.maxUses}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={p.active}
                              aria-label={`${p.code} holati`}
                              onClick={() =>
                                setDraftConfig({
                                  ...draftConfig,
                                  promoCodes: draftConfig.promoCodes.map((x) =>
                                    x.code === p.code ? { ...x, active: !x.active } : x
                                  ),
                                })
                              }
                              className={`ios-tap relative inline-flex h-6 w-11 items-center rounded-full ${
                                p.active ? 'ios-accent-bg' : 'bg-stone-300 dark:bg-stone-700'
                              }`}
                            >
                              <span
                                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                                  p.active ? 'translate-x-5.5' : 'translate-x-1'
                                }`}
                              />
                            </button>
                            <button
                              type="button"
                              aria-label={`${p.code} o‘chirish`}
                              onClick={() =>
                                setDraftConfig({
                                  ...draftConfig,
                                  promoCodes: draftConfig.promoCodes.filter((x) => x.code !== p.code),
                                })
                              }
                              className="p-1.5 text-stone-400 hover:text-rose-600"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: DIZAYN & VIDJETLAR */}
          {activeAdminTab === 'design' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              <div className="ios-widget p-4 sm:p-6 space-y-5">
                <h2 className="font-display text-base sm:text-lg font-semibold text-stone-900 dark:text-stone-100 border-b border-[var(--cream-border)] pb-3">
                  Standart fasl va ko‘rinish mavzusi
                </h2>

                <div className="space-y-2">
                  <label className="block text-xs font-medium text-stone-600 dark:text-stone-400">
                    Boshlang‘ich fasl (Fasl mavzusi)
                  </label>
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                    {(
                      [
                        { key: 'auto', label: 'Avto' },
                        { key: 'qish', label: 'Qish' },
                        { key: 'bahor', label: 'Bahor' },
                        { key: 'yoz', label: 'Yoz' },
                        { key: 'kuz', label: 'Kuz' },
                      ] as const
                    ).map((s) => (
                      <button
                        key={s.key}
                        type="button"
                        onClick={() => setDraftConfig({ ...draftConfig, defaultSeason: s.key })}
                        className={`ios-tap min-h-[40px] rounded-[12px] text-xs font-semibold border ${
                          draftConfig.defaultSeason === s.key
                            ? 'ios-accent-bg border-transparent'
                            : 'ios-track text-stone-700 dark:text-stone-300'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-medium text-stone-600 dark:text-stone-400">
                    Standart yorug‘lik rejimi
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { key: 'light', label: 'Creamy Kun' },
                        { key: 'dark', label: 'Tungi (Dark)' },
                        { key: 'system', label: 'Qurilma bo‘yicha' },
                      ] as const
                    ).map((th) => (
                      <button
                        key={th.key}
                        type="button"
                        onClick={() => setDraftConfig({ ...draftConfig, defaultTheme: th.key })}
                        className={`ios-tap min-h-[40px] rounded-[12px] text-xs font-semibold border ${
                          draftConfig.defaultTheme === th.key
                            ? 'ios-accent-bg border-transparent'
                            : 'ios-track text-stone-700 dark:text-stone-300'
                        }`}
                      >
                        {th.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="ios-widget p-4 sm:p-6 space-y-3">
                <h2 className="font-display text-base sm:text-lg font-semibold text-stone-900 dark:text-stone-100 border-b border-[var(--cream-border)] pb-3">
                  Interfeys elementlarini yoqish / o‘chirish
                </h2>

                <ToggleSwitch
                  id="toggle-bento"
                  testId="toggle-bento-widgets"
                  checked={draftConfig.showBentoWidgets}
                  onChange={(next) => setDraftConfig({ ...draftConfig, showBentoWidgets: next })}
                  label="Bento vidjetlar panelini ko‘rsatish"
                  description="Stars kursi, NFT kolleksiyalari va fasl vidjetini do‘kon boshida ko‘rsatadi."
                />
                <ToggleSwitch
                  id="toggle-theme-switch"
                  checked={draftConfig.allowUserThemeSwitch}
                  onChange={(next) => setDraftConfig({ ...draftConfig, allowUserThemeSwitch: next })}
                  label="Mijozga fasl va Kun/Tun tanlash ruxsati"
                  description="O‘chirilsa, barcha mijozlar faqat siz belgilagan fasl va mavzuni ko‘radi."
                />
                <ToggleSwitch
                  id="toggle-guide-tab"
                  testId="toggle-guide-tab"
                  checked={draftConfig.showGuideTab}
                  onChange={(next) => setDraftConfig({ ...draftConfig, showGuideTab: next })}
                  label="«Qo‘llanma» bo‘limini ko‘rsatish"
                  description="Yuqori menyu va mobil pastki panelda Qo‘llanma tugmasini yoqadi yoki yashiradi."
                />
              </div>
            </div>
          )}

          {/* TAB 5: TELEGRAM BOT STUDIO */}
          {activeAdminTab === 'bot' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-6 space-y-6">
                <div className="ios-widget p-4 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2 border-b border-[var(--cream-border)] pb-3">
                    <h2 className="font-display text-base sm:text-lg font-semibold text-stone-900 dark:text-stone-100">
                      Bot ishlash rejimi va tugmalari
                    </h2>
                    <button
                      type="button"
                      disabled={botRestarting}
                      onClick={() => void handleRestartBot()}
                      className="ios-tap min-h-[36px] px-3 rounded-[11px] ios-track text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${botRestarting ? 'animate-spin' : ''}`} />
                      <span>Qayta ishga tushirish</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { key: 'polling', label: 'Polling (Avto)' },
                        { key: 'webhook', label: 'Webhook (Tez)' },
                        { key: 'inactive', label: 'To‘xtatilgan' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.key}
                        type="button"
                        onClick={() => setDraftConfig({ ...draftConfig, botMode: m.key })}
                        className={`ios-tap min-h-[40px] rounded-[12px] text-xs font-semibold border ${
                          draftConfig.botMode === m.key
                            ? 'ios-accent-bg border-transparent'
                            : 'ios-track text-stone-700 dark:text-stone-300'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-stone-600 dark:text-stone-400">
                      /start salomlashish matni
                    </label>
                    <textarea
                      rows={3}
                      value={draftConfig.welcomeMessage}
                      onChange={(e) =>
                        setDraftConfig({ ...draftConfig, welcomeMessage: e.target.value })
                      }
                      className="w-full p-3 rounded-[14px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] text-stone-900 dark:text-stone-100 text-[16px] sm:text-sm"
                    />
                  </div>

                  <ToggleSwitch
                    id="toggle-bot-webapp"
                    checked={draftConfig.botShowWebAppButton}
                    onChange={(next) =>
                      setDraftConfig({ ...draftConfig, botShowWebAppButton: next })
                    }
                    label="Bot menyusida «WebApp Do‘kon» tugmasi"
                    description="Mijozlar botdan turib WebApp oynasini ochish tugmasini ko‘radi."
                  />
                  <ToggleSwitch
                    id="toggle-bot-notify"
                    checked={draftConfig.botNotifyOrderUpdates}
                    onChange={(next) =>
                      setDraftConfig({ ...draftConfig, botNotifyOrderUpdates: next })
                    }
                    label="Buyurtma tayyor bo‘lganda xabar yuborish"
                    description="O‘yin donati yoki tekshiruvdagi buyurtma yakunlansa mijozga bot yozadi."
                  />
                </div>

                {/* Custom Bot Commands Builder */}
                <div className="ios-widget p-4 sm:p-6 space-y-4">
                  <div className="border-b border-[var(--cream-border)] pb-3">
                    <h2 className="font-display text-base sm:text-lg font-semibold text-stone-900 dark:text-stone-100">
                      Yangi bot buyrug‘i qo‘shish (/komanda)
                    </h2>
                    <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                      Masalan: /aksiya yoki /aloqa buyrug‘ini yarating — bot hamda simulyator darhol javob beradi.
                    </p>
                  </div>

                  <div className="p-3.5 rounded-[14px] ios-track border space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        data-testid="new-bot-cmd"
                        value={newBotCmd.command}
                        onChange={(e) => setNewBotCmd({ ...newBotCmd, command: e.target.value })}
                        placeholder="/aksiya"
                        className="min-h-[42px] px-3 rounded-[11px] border border-[var(--cream-border)] bg-[var(--cream-surface)] font-mono text-[16px] sm:text-xs"
                      />
                      <input
                        type="text"
                        value={newBotCmd.description}
                        onChange={(e) =>
                          setNewBotCmd({ ...newBotCmd, description: e.target.value })
                        }
                        placeholder="Menyudagi qisqa izoh"
                        className="min-h-[42px] px-3 rounded-[11px] border border-[var(--cream-border)] bg-[var(--cream-surface)] text-[16px] sm:text-xs"
                      />
                    </div>
                    <textarea
                      rows={2}
                      data-testid="new-bot-reply"
                      value={newBotCmd.replyText}
                      onChange={(e) => setNewBotCmd({ ...newBotCmd, replyText: e.target.value })}
                      placeholder="Bot yuboradigan javob matni..."
                      className="w-full p-2.5 rounded-[11px] border border-[var(--cream-border)] bg-[var(--cream-surface)] text-[16px] sm:text-xs"
                    />
                    <button
                      type="button"
                      data-testid="add-bot-cmd-btn"
                      onClick={handleAddBotCommand}
                      className="ios-tap w-full min-h-[40px] rounded-[11px] ios-accent-bg text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Buyruq qo‘shish</span>
                    </button>
                  </div>

                  {draftConfig.customBotCommands.length > 0 && (
                    <div className="space-y-2">
                      {draftConfig.customBotCommands.map((cmd) => (
                        <div
                          key={cmd.command}
                          className="p-3 rounded-[12px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#1E212A] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="font-mono text-xs font-bold ios-accent-text">
                              {cmd.command}{' '}
                              <span className="font-sans font-normal text-stone-500">
                                — {cmd.description}
                              </span>
                            </p>
                            <p className="text-xs text-stone-700 dark:text-stone-300 truncate mt-0.5">
                              {cmd.replyText}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={cmd.enabled}
                              aria-label={`${cmd.command} holati`}
                              onClick={() =>
                                setDraftConfig({
                                  ...draftConfig,
                                  customBotCommands: draftConfig.customBotCommands.map((c) =>
                                    c.command === cmd.command ? { ...c, enabled: !c.enabled } : c
                                  ),
                                })
                              }
                              className={`ios-tap relative inline-flex h-6 w-11 items-center rounded-full ${
                                cmd.enabled ? 'ios-accent-bg' : 'bg-stone-300 dark:bg-stone-700'
                              }`}
                            >
                              <span
                                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                                  cmd.enabled ? 'translate-x-5.5' : 'translate-x-1'
                                }`}
                              />
                            </button>
                            <button
                              type="button"
                              aria-label={`${cmd.command} o‘chirish`}
                              onClick={() =>
                                setDraftConfig({
                                  ...draftConfig,
                                  customBotCommands: draftConfig.customBotCommands.filter(
                                    (c) => c.command !== cmd.command
                                  ),
                                })
                              }
                              className="p-1.5 text-stone-400 hover:text-rose-600"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Bot Simulator & Activity */}
              <div className="lg:col-span-6 ios-widget p-4 sm:p-6 space-y-5">
                <div className="flex items-center justify-between gap-2 border-b border-[var(--cream-border)] pb-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Bot className="w-5 h-5 ios-accent-text shrink-0" />
                    <h2 className="font-display text-base sm:text-lg font-semibold text-stone-900 dark:text-stone-100 truncate">
                      Telegram Bot Simulyatori
                    </h2>
                  </div>
                  <span className="text-xs text-stone-500 shrink-0">
                    {overview?.botStatus.commandsCount || 4} ta buyruq
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {[
                    '/start',
                    '/balance',
                    '/stars',
                    '/premium',
                    '/gifts',
                    '/numbers',
                    ...draftConfig.customBotCommands.filter((c) => c.enabled).map((c) => c.command),
                  ].map((cmd) => (
                    <button
                      key={cmd}
                      type="button"
                      onClick={() => void runBotSim(cmd)}
                      className={`ios-tap min-h-[38px] px-3 py-1.5 rounded-[11px] font-mono text-xs border transition-all ${
                        simCommand === cmd
                          ? 'ios-accent-bg border-transparent'
                          : 'ios-track text-stone-700 dark:text-stone-300'
                      }`}
                    >
                      {cmd}
                    </button>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    aria-label="Bot buyrug‘ini kiriting"
                    value={simCommand}
                    onChange={(e) => setSimCommand(e.target.value)}
                    placeholder="/start"
                    className="flex-1 min-h-[44px] px-3 rounded-[14px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] text-stone-900 dark:text-stone-100 font-mono text-[16px] sm:text-xs"
                  />
                  <button
                    type="button"
                    disabled={simLoading}
                    onClick={() => void runBotSim(simCommand)}
                    className="ios-tap min-h-[44px] px-4 rounded-[14px] ios-accent-bg text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Sinash</span>
                  </button>
                </div>

                {simReply && (
                  <div className="pt-4 border-t border-[var(--cream-border)] space-y-3">
                    <pre className="whitespace-pre-wrap font-sans text-xs text-stone-800 dark:text-stone-200 leading-relaxed break-words">
                      {simReply.replyText}
                    </pre>
                    <div className="grid grid-cols-2 gap-1.5">
                      {simReply.buttons.map((b, idx) => (
                        <button
                          key={`${b.label}-${idx}`}
                          type="button"
                          onClick={() => {
                            if (b.callback.startsWith('/')) void runBotSim(b.callback);
                          }}
                          className="ios-tap min-h-[38px] px-2.5 py-2 rounded-[12px] ios-track text-[11px] font-medium text-stone-700 dark:text-stone-200 text-center truncate"
                        >
                          {b.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {overview && overview.botActivity.length > 0 && (
                  <div className="pt-3 border-t border-[var(--cream-border)] space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                        So‘nggi bot faolligi
                      </p>
                      <button
                        type="button"
                        onClick={async () => {
                          await clearAdminBotActivityApi();
                          await loadOverview();
                        }}
                        className="text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:underline"
                      >
                        Jurnalni tozalash
                      </button>
                    </div>
                    <div className="space-y-1.5 max-h-44 overflow-y-auto">
                      {overview.botActivity.map((act) => (
                        <div
                          key={act.id}
                          className="flex items-center justify-between text-xs text-stone-600 dark:text-stone-400 py-1 border-b border-[var(--cream-border)] last:border-0"
                        >
                          <span className="truncate max-w-[68%]">
                            <strong className="text-stone-800 dark:text-stone-200">
                              @{act.username}
                            </strong>{' '}
                            · {act.summary}
                          </span>
                          <span className="font-mono text-[11px] tabular-nums shrink-0">
                            {formatCompactDate(act.createdAt).split(',')[1] || ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 6: BUYURTMALAR & TIZIM */}
          {activeAdminTab === 'system' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Orders Ledger */}
              <div className="lg:col-span-7 ios-widget p-4 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--cream-border)] pb-3">
                  <h2 className="font-display text-base sm:text-lg font-semibold text-stone-900 dark:text-stone-100">
                    So‘nggi buyurtmalar va foyda daftari
                  </h2>
                  <button
                    type="button"
                    onClick={handleExportOrdersJson}
                    className="ios-tap min-h-[36px] px-3 rounded-[11px] ios-track text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>JSON yuklab olish</span>
                  </button>
                </div>

                {!overview || overview.recentLedger.length === 0 ? (
                  <p className="text-xs text-stone-500 dark:text-stone-400 py-6 text-center">
                    Hozircha buyurtmalar tarixi bo‘sh.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[var(--cream-border)] text-stone-500">
                          <th className="py-2 pr-2 font-medium">#</th>
                          <th className="py-2 pr-2 font-medium">Mahsulot</th>
                          <th className="py-2 pr-2 font-medium text-right">Sotuv</th>
                          <th className="py-2 pr-2 font-medium text-right">Foyda</th>
                          <th className="py-2 font-medium text-right">Holat</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--cream-border)]">
                        {overview.recentLedger.slice(0, 20).map((ord) => (
                          <tr key={ord.requestId}>
                            <td className="py-2.5 pr-2 font-mono font-semibold text-stone-800 dark:text-stone-200 whitespace-nowrap">
                              #{ord.number}
                            </td>
                            <td className="py-2.5 pr-2 min-w-[140px]">
                              <p className="font-medium text-stone-900 dark:text-stone-100 truncate max-w-[200px]">
                                {ord.title}
                              </p>
                              <p className="text-[11px] text-stone-500">
                                {ALL_PRODUCT_LABELS[ord.product] || ord.product}
                              </p>
                            </td>
                            <td className="py-2.5 pr-2 text-right font-mono tabular-nums whitespace-nowrap">
                              {formatUzs(ord.sellPrice)}
                            </td>
                            <td className="py-2.5 pr-2 text-right font-mono text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                              +{formatUzs(ord.profit)}
                            </td>
                            <td className="py-2.5 text-right font-mono text-[11px] whitespace-nowrap">
                              {ord.status}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Security & Reset */}
              <div className="lg:col-span-5 space-y-6">
                <form
                  onSubmit={(e) => void handleChangePasscode(e)}
                  className="ios-widget p-4 sm:p-6 space-y-4"
                >
                  <div className="flex items-center gap-2 border-b border-[var(--cream-border)] pb-3">
                    <KeyRound className="w-5 h-5 ios-accent-text" />
                    <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100">
                      Admin parolini almashtirish
                    </h2>
                  </div>

                  {authState.envConfigured ? (
                    <p className="text-xs text-stone-500 dark:text-stone-400">
                      Parol server muhit o‘zgaruvchisi (ADMIN_PASSCODE) orqali himoyalangan.
                    </p>
                  ) : (
                    <>
                      <input
                        type="password"
                        required
                        value={passForm.currentPasscode}
                        onChange={(e) =>
                          setPassForm({ ...passForm, currentPasscode: e.target.value })
                        }
                        placeholder="Joriy parol"
                        className="w-full min-h-[42px] px-3 rounded-[12px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] text-[16px] sm:text-xs"
                      />
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={passForm.newPasscode}
                        onChange={(e) => setPassForm({ ...passForm, newPasscode: e.target.value })}
                        placeholder="Yangi parol (kamida 6 belgi)"
                        className="w-full min-h-[42px] px-3 rounded-[12px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] text-[16px] sm:text-xs"
                      />
                      {passNotice && (
                        <p className="text-xs font-medium ios-accent-text">{passNotice}</p>
                      )}
                      <button
                        type="submit"
                        className="ios-tap w-full min-h-[42px] rounded-[12px] ios-accent-bg text-xs font-semibold"
                      >
                        Parolni yangilash
                      </button>
                    </>
                  )}
                </form>

                <div className="ios-widget p-4 sm:p-6 space-y-4">
                  <div className="flex items-center gap-2 border-b border-[var(--cream-border)] pb-3">
                    <RotateCcw className="w-5 h-5 text-rose-600 dark:text-rose-400" />
                    <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100">
                      Sozlamalarni standart holatga qaytarish
                    </h2>
                  </div>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    Barcha ustamalar, fasl, promo-kodlar va yoqish/o‘chirish holatlari boshlang‘ich holatga qaytadi. Buyurtmalar tarixi saqlanib qoladi.
                  </p>
                  {!confirmReset ? (
                    <button
                      type="button"
                      onClick={() => setConfirmReset(true)}
                      className="ios-tap w-full min-h-[42px] rounded-[12px] border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/30"
                    >
                      Standart holatga qaytarish
                    </button>
                  ) : (
                    <div className="p-3 rounded-[12px] bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 space-y-2.5">
                      <p className="text-xs font-medium text-rose-800 dark:text-rose-200">
                        Tasdiqlaysizmi? Barcha maxsus sozlamalar o‘chiriladi.
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmReset(false)}
                          className="ios-tap min-h-[38px] rounded-[10px] ios-track text-xs font-semibold"
                        >
                          Bekor qilish
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleResetAll()}
                          className="ios-tap min-h-[38px] rounded-[10px] bg-rose-600 text-white text-xs font-semibold"
                        >
                          Ha, qaytarish
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
