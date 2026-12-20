import React from 'react';
import { BookOpen, ClipboardList, Settings2, ShoppingBag } from 'lucide-react';

export type AppTab = 'store' | 'orders' | 'partner' | 'guide';

interface TopNavProps {
  storeName: string;
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  ordersCount: number;
  showGuideTab?: boolean;
}

export function TopNav({
  storeName,
  activeTab,
  onSelectTab,
  ordersCount,
  showGuideTab = true,
}: TopNavProps) {
  const navItems: Array<{ id: AppTab; label: string }> = [
    { id: 'store', label: "Do'kon" },
    { id: 'orders', label: 'Buyurtmalar' },
    { id: 'partner', label: 'Kabinet' },
    ...(showGuideTab ? [{ id: 'guide' as const, label: "Qo'llanma" }] : []),
  ];

  return (
    <>
      <header className="sticky top-0 z-30 ios-glass border-b border-[var(--cream-border)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-12 md:h-16 flex items-center justify-between gap-4 md:gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => onSelectTab('store')}
            className="font-display text-base sm:text-lg md:text-xl font-bold tracking-tight text-stone-900 dark:text-stone-100 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--season-accent)] rounded-lg"
          >
            {storeName}
          </button>

          {/* Zone 2: Clean single-line text nav links (desktop & tablet landscape) */}
          <nav aria-label="Yuqori navigatsiya" className="hidden md:flex items-center gap-7">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`py-1.5 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--season-accent)] ${
                    isActive
                      ? 'border-[var(--season-accent)] text-stone-900 dark:text-white'
                      : 'border-transparent text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single primary action button */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => onSelectTab(activeTab === 'orders' ? 'store' : 'orders')}
              className="ios-tap px-3.5 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm font-semibold rounded-[12px] ios-accent-bg transition-colors whitespace-nowrap shrink-0 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--season-accent)]"
            >
              {activeTab === 'orders' ? "Do'konga" : `Buyurtmalar (${ordersCount})`}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile & Tablet Portrait Bottom Thumb-Zone iOS Dock */}
      <nav
        aria-label="Mobil navigatsiya"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 ios-glass border-t border-[var(--cream-border)] pb-safe"
      >
        <div
          className={`grid ${showGuideTab ? 'grid-cols-4' : 'grid-cols-3'} h-14 max-w-lg mx-auto`}
        >
          <button
            type="button"
            onClick={() => onSelectTab('store')}
            className={`ios-tap min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
              activeTab === 'store'
                ? 'ios-accent-text'
                : 'text-stone-500 dark:text-stone-400'
            }`}
          >
            <ShoppingBag className="w-5 h-5" />
            <span>Do'kon</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('orders')}
            className={`ios-tap min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
              activeTab === 'orders'
                ? 'ios-accent-text'
                : 'text-stone-500 dark:text-stone-400'
            }`}
          >
            <ClipboardList className="w-5 h-5" />
            <span>Buyurtma</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('partner')}
            className={`ios-tap min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
              activeTab === 'partner'
                ? 'ios-accent-text'
                : 'text-stone-500 dark:text-stone-400'
            }`}
          >
            <Settings2 className="w-5 h-5" />
            <span>Kabinet</span>
          </button>
          {showGuideTab && (
            <button
              type="button"
              onClick={() => onSelectTab('guide')}
              className={`ios-tap min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
                activeTab === 'guide'
                  ? 'ios-accent-text'
                  : 'text-stone-500 dark:text-stone-400'
              }`}
            >
              <BookOpen className="w-5 h-5" />
              <span>Qo'llanma</span>
            </button>
          )}
        </div>
      </nav>
    </>
  );
}
