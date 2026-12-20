/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { GuideView } from './components/GuideView';
import { OrdersView } from './components/OrdersView';
import { PartnerConsoleView } from './components/PartnerConsoleView';
import { StorefrontView } from './components/StorefrontView';
import { TopNav, type AppTab } from './components/TopNav';
import { resolveActiveSeason, type SeasonPreference } from './shared/seasons';
import { fetchBootstrap, fetchOrders, setTelegramInitData, type StorefrontBootstrap } from './utils/api';
import { initTelegramWebApp } from './utils/telegramWebApp';

const SEASON_STORAGE_KEY = 'starpulse_season_pref';
const THEME_STORAGE_KEY = 'starpulse_theme_pref';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('store');
  const [bootstrap, setBootstrap] = useState<StorefrontBootstrap | null>(null);
  const [ordersCount, setOrdersCount] = useState(0);
  const [ordersRefreshSignal, setOrdersRefreshSignal] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [hasUserSeasonOverride, setHasUserSeasonOverride] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(SEASON_STORAGE_KEY);
      return saved === 'qish' || saved === 'bahor' || saved === 'yoz' || saved === 'kuz';
    } catch {
      return false;
    }
  });

  const [hasUserThemeOverride, setHasUserThemeOverride] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      return saved === 'dark' || saved === 'light';
    } catch {
      return false;
    }
  });

  const [seasonPref, setSeasonPref] = useState<SeasonPreference>(() => {
    try {
      const saved = localStorage.getItem(SEASON_STORAGE_KEY);
      if (saved === 'qish' || saved === 'bahor' || saved === 'yoz' || saved === 'kuz') {
        return saved;
      }
    } catch {
      // Ignore storage failures
    }
    return 'auto';
  });

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
    } catch {
      // Ignore storage failures
    }
    return false;
  });

  const activeSeason = useMemo(() => resolveActiveSeason(seasonPref), [seasonPref]);

  useEffect(() => {
    document.documentElement.setAttribute('data-season', activeSeason.key);
  }, [activeSeason.key]);

  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDark]);

  const applySettingsDefaults = useCallback(
    (boot: StorefrontBootstrap) => {
      const settings = boot.settings;
      if (!settings) return;

      if (!settings.allowUserThemeSwitch || !hasUserSeasonOverride) {
        setSeasonPref(settings.defaultSeason);
      }

      if (!settings.allowUserThemeSwitch || !hasUserThemeOverride) {
        if (settings.defaultTheme === 'dark') {
          setIsDark(true);
        } else if (settings.defaultTheme === 'light') {
          setIsDark(false);
        } else if (typeof window !== 'undefined' && window.matchMedia) {
          setIsDark(window.matchMedia('(prefers-color-scheme: dark)').matches);
        }
      }

      if (settings.showGuideTab === false && activeTab === 'guide') {
        setActiveTab('store');
      }
    },
    [activeTab, hasUserSeasonOverride, hasUserThemeOverride]
  );

  const loadAppData = useCallback(async () => {
    try {
      const [boot, ords] = await Promise.all([fetchBootstrap(), fetchOrders()]);
      if (boot.ok) {
        setBootstrap(boot);
        setLoadError(null);
        applySettingsDefaults(boot);
      } else {
        setLoadError("Ma'lumotlarni yuklab bo'lmadi.");
      }
      if (ords.ok) {
        setOrdersCount(ords.total || ords.orders.length);
      }
    } catch {
      setLoadError('Server bilan aloqa uzildi.');
    }
  }, [applySettingsDefaults]);

  useEffect(() => {
    const tg = initTelegramWebApp();
    if (tg.initData) {
      setTelegramInitData(tg.initData);
    }
    try {
      const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
      if (!savedTheme && tg.colorScheme === 'dark') {
        setIsDark(true);
      }
    } catch {
      if (tg.colorScheme === 'dark') {
        setIsDark(true);
      }
    }
    void loadAppData();
  }, [loadAppData]);

  const handleSelectSeason = useCallback((pref: SeasonPreference) => {
    setSeasonPref(pref);
    setHasUserSeasonOverride(pref !== 'auto');
    try {
      localStorage.setItem(SEASON_STORAGE_KEY, pref);
    } catch {
      // Ignore
    }
  }, []);

  const handleToggleDark = useCallback(() => {
    setIsDark((prev) => {
      const next = !prev;
      setHasUserThemeOverride(true);
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next ? 'dark' : 'light');
      } catch {
        // Ignore
      }
      return next;
    });
  }, []);

  const handleOrderCreated = useCallback(() => {
    setOrdersRefreshSignal((n) => n + 1);
    setOrdersCount((c) => c + 1);
  }, []);

  if (loadError && !bootstrap) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="ios-widget p-6 max-w-sm w-full text-center space-y-3">
          <p className="font-display font-semibold text-stone-900 dark:text-white">{loadError}</p>
          <button
            type="button"
            onClick={() => void loadAppData()}
            className="ios-tap px-5 py-2.5 rounded-[14px] ios-accent-bg text-sm font-semibold"
          >
            Qayta yuklash
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col text-stone-900 dark:text-stone-100">
      <TopNav
        storeName={bootstrap?.storeName || 'StarPulse Market'}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        ordersCount={ordersCount}
        showGuideTab={bootstrap?.settings?.showGuideTab !== false}
      />

      <main className="flex-1">
        {!bootstrap ? (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
            <div className="h-24 ios-widget animate-pulse" />
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-32 ios-widget animate-pulse" />
              ))}
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8">
              <div className="lg:col-span-7 h-96 ios-widget animate-pulse" />
              <div className="lg:col-span-5 h-80 ios-widget animate-pulse" />
            </div>
          </div>
        ) : (
          <>
            {activeTab === 'store' && (
              <StorefrontView
                bootstrap={bootstrap}
                activeSeason={activeSeason}
                seasonPref={seasonPref}
                onSelectSeason={handleSelectSeason}
                isDark={isDark}
                onToggleDark={handleToggleDark}
                ordersCount={ordersCount}
                onOrderCreated={handleOrderCreated}
                onNavigateOrders={() => setActiveTab('orders')}
              />
            )}
            {activeTab === 'orders' && <OrdersView refreshSignal={ordersRefreshSignal} />}
            {activeTab === 'partner' && (
              <PartnerConsoleView onConfigUpdated={() => void loadAppData()} />
            )}
            {activeTab === 'guide' && bootstrap?.settings?.showGuideTab !== false && (
              <GuideView
                botUsername={bootstrap.botUsername}
                supportUsername={bootstrap.supportUsername}
                apiMode={bootstrap.apiMode}
                onOpenStore={() => setActiveTab('store')}
              />
            )}
          </>
        )}
      </main>

      <footer className="hidden md:block border-t border-[var(--cream-border)] bg-[var(--cream-surface)]">
        <div className="max-w-7xl mx-auto px-6 py-5 flex items-center justify-between text-xs text-stone-500 dark:text-stone-400">
          <span>
            © {new Date().getFullYear()} {bootstrap?.storeName || 'StarPulse Market'}
          </span>
          <div className="flex items-center gap-6">
            <span>Bot: @{bootstrap?.botUsername || 'starpulse_market_bot'}</span>
            <span>Aloqa: @{bootstrap?.supportUsername || 'starpulse_support'}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
