import React from 'react';
import {
  ArrowUpRight,
  Flower2,
  Gem,
  Leaf,
  Moon,
  PackageCheck,
  Snowflake,
  Star,
  Sun,
} from 'lucide-react';
import type { EnabledProductsConfig, ProductKey } from '../shared/types';
import { SEASON_LIST, type SeasonKey, type SeasonPreference, type SeasonThemeConfig } from '../shared/seasons';
import { formatUzs } from '../shared/validation';

interface BentoWidgetsProps {
  activeSeason: SeasonThemeConfig;
  seasonPref: SeasonPreference;
  onSelectSeason: (pref: SeasonPreference) => void;
  isDark: boolean;
  onToggleDark: () => void;
  allowThemeSwitch?: boolean;
  enabledProducts?: EnabledProductsConfig;
  starRateUzs: number | null;
  ordersCount: number;
  nftTotalCount: number;
  onQuickSelectProduct: (product: ProductKey) => void;
  onNavigateOrders: () => void;
}

function SeasonGlyph({ season, className = 'w-4 h-4' }: { season: SeasonKey; className?: string }) {
  switch (season) {
    case 'qish':
      return <Snowflake className={className} />;
    case 'bahor':
      return <Flower2 className={className} />;
    case 'yoz':
      return <Sun className={className} />;
    case 'kuz':
      return <Leaf className={className} />;
  }
}

export function BentoWidgets({
  activeSeason,
  seasonPref,
  onSelectSeason,
  isDark,
  onToggleDark,
  allowThemeSwitch = true,
  enabledProducts,
  starRateUzs,
  ordersCount,
  nftTotalCount,
  onQuickSelectProduct,
  onNavigateOrders,
}: BentoWidgetsProps) {
  const starsEnabled = enabledProducts?.stars !== false;
  const nftEnabled = enabledProducts?.nft !== false;
  const rentEnabled = enabledProducts?.rent !== false;

  return (
    <section
      aria-label="Tezkor iOS vidjetlar"
      className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-4"
    >
      {/* Widget 1: Seasonal & Theme iOS Control Widget */}
      <div className="col-span-2 sm:col-span-1 ios-widget p-3.5 sm:p-5 flex flex-col justify-between gap-3">
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-[12px] ios-accent-tint flex items-center justify-center shrink-0">
              <SeasonGlyph season={activeSeason.key} className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="font-display text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                {activeSeason.label} fasli
              </p>
              <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                {activeSeason.monthsLabel}
              </p>
            </div>
          </div>

          {allowThemeSwitch && (
            <button
              type="button"
              data-testid="theme-toggle"
              aria-label={isDark ? 'Kunduzgi creamy rejimga o‘tish' : 'Tungi rejimga o‘tish'}
              onClick={onToggleDark}
              className="ios-tap min-h-[36px] min-w-[36px] px-2.5 rounded-[11px] ios-track text-stone-700 dark:text-stone-200 inline-flex items-center justify-center gap-1.5 text-xs font-medium shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--season-accent)]"
            >
              {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{isDark ? 'Kun' : 'Tun'}</span>
            </button>
          )}
        </div>

        {allowThemeSwitch ? (
          <div
            role="group"
            aria-label="Fasl mavzusini tanlash"
            className="grid grid-cols-4 gap-1 p-1 rounded-[14px] ios-track"
          >
            {SEASON_LIST.map((s) => {
              const active =
                seasonPref === s.key || (seasonPref === 'auto' && activeSeason.key === s.key);
              return (
                <button
                  key={s.key}
                  type="button"
                  data-testid={`season-btn-${s.key}`}
                  aria-pressed={active}
                  onClick={() => onSelectSeason(s.key)}
                  className={`ios-tap min-h-[34px] px-1.5 rounded-[10px] text-xs font-semibold transition-all whitespace-nowrap ${
                    active
                      ? 'bg-white dark:bg-[#252834] text-stone-900 dark:text-white shadow-xs'
                      : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                  }`}
                >
                  {s.label}
                </button>
              );
            })}
          </div>
        ) : (
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Do‘kon mavzusi administrator tomonidan belgilangan
          </p>
        )}
      </div>

      {/* Widget 2: Live Telegram Stars Rate Widget */}
      <button
        type="button"
        disabled={!starsEnabled}
        onClick={() => starsEnabled && onQuickSelectProduct('stars')}
        className={`col-span-1 ios-widget ios-tap p-3.5 sm:p-5 text-left flex flex-col justify-between gap-2.5 group min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--season-accent)] ${
          !starsEnabled ? 'opacity-60 cursor-not-allowed' : ''
        }`}
      >
        <div className="flex items-center justify-between w-full">
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-[12px] ios-accent-tint flex items-center justify-center shrink-0">
            <Star className="w-4 h-4" />
          </div>
          <ArrowUpRight className="w-4 h-4 text-stone-400 group-hover:text-[var(--season-accent)] transition-colors" />
        </div>
        <div className="min-w-0">
          <p className="text-[11px] sm:text-xs text-stone-500 dark:text-stone-400 truncate">
            Stars kursi
          </p>
          <p className="font-display text-sm sm:text-xl font-bold text-stone-900 dark:text-white mt-0.5 tabular-nums truncate">
            {starsEnabled ? (starRateUzs ? `${formatUzs(starRateUzs)}` : 'Jonli narx') : 'Vaqtincha yopiq'}
          </p>
          <p className="text-[11px] sm:text-xs text-stone-500 dark:text-stone-400 mt-0.5 tabular-nums truncate">
            1 star · Avtomatik
          </p>
        </div>
      </button>

      {/* Widget 4: Orders & Delivery Speed Widget (2-up with Stars on mobile) */}
      <button
        type="button"
        onClick={onNavigateOrders}
        className="col-span-1 xl:order-4 ios-widget ios-tap p-3.5 sm:p-5 text-left flex flex-col justify-between gap-2.5 group min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--season-accent)]"
      >
        <div className="flex items-center justify-between w-full">
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-[12px] ios-accent-tint flex items-center justify-center shrink-0">
            <PackageCheck className="w-4 h-4" />
          </div>
          <ArrowUpRight className="w-4 h-4 text-stone-400 group-hover:text-[var(--season-accent)] transition-colors" />
        </div>
        <div className="min-w-0">
          <p className="text-[11px] sm:text-xs text-stone-500 dark:text-stone-400 truncate">
            Buyurtmalar
          </p>
          <p className="font-display text-sm sm:text-xl font-bold text-stone-900 dark:text-white mt-0.5 tabular-nums truncate">
            {ordersCount} ta xarid
          </p>
          <p className="text-[11px] sm:text-xs text-stone-500 dark:text-stone-400 mt-0.5 tabular-nums truncate">
            5–60 soniya · Himoya
          </p>
        </div>
      </button>

      {/* Widget 3: Telegram NFT Collections Widget */}
      <div className="col-span-2 sm:col-span-1 xl:order-3 ios-widget p-3.5 sm:p-5 flex flex-col justify-between gap-3">
        <div className="flex items-center justify-between">
          <div className="w-9 h-9 rounded-[12px] ios-accent-tint flex items-center justify-center shrink-0">
            <Gem className="w-4 h-4" />
          </div>
          <span className="text-xs font-medium text-stone-500 dark:text-stone-400 tabular-nums">
            125 kolleksiya
          </span>
        </div>
        <div>
          <p className="text-xs text-stone-500 dark:text-stone-400">Original Telegram NFTlar</p>
          <p className="font-display text-lg sm:text-xl font-bold text-stone-900 dark:text-white mt-0.5 tabular-nums">
            {nftTotalCount > 0 ? `${nftTotalCount.toLocaleString('uz-UZ')}+ ta NFT` : 'Barcha turlar'}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={!nftEnabled}
            onClick={() => nftEnabled && onQuickSelectProduct('nft')}
            className="ios-tap min-h-[36px] px-2.5 rounded-[11px] ios-track text-xs font-semibold text-stone-800 dark:text-stone-100 hover:border-stone-400/50 truncate disabled:opacity-45"
          >
            NFT Gift
          </button>
          <button
            type="button"
            disabled={!rentEnabled}
            onClick={() => rentEnabled && onQuickSelectProduct('rent')}
            className="ios-tap min-h-[36px] px-2.5 rounded-[11px] ios-track text-xs font-semibold text-stone-800 dark:text-stone-100 hover:border-stone-400/50 truncate disabled:opacity-45"
          >
            NFT Ijara
          </button>
        </div>
      </div>
    </section>
  );
}
