import React from 'react';
import { KeyRound, ShieldCheck, Smartphone, Terminal } from 'lucide-react';

interface GuideViewProps {
  botUsername: string;
  supportUsername: string;
  apiMode: 'live' | 'sandbox';
  onOpenStore: () => void;
}

export function GuideView({ botUsername, supportUsername, apiMode, onOpenStore }: GuideViewProps) {
  return (
    <section className="max-w-5xl mx-auto px-3 sm:px-6 py-5 sm:py-10 pb-32 md:pb-12 space-y-6 sm:space-y-8">
      <div className="space-y-2.5 border-b border-[var(--cream-border)] pb-5 sm:pb-6">
        <p className="text-xs font-semibold ios-accent-text">
          Hamkorlik API va Foydalanish Qo‘llanmasi
        </p>
        <h1 className="font-display text-xl sm:text-3xl font-bold text-stone-900 dark:text-stone-100 text-balance">
          Bot va WebApp tizimini ishga tushirish hamda xavfsiz xarid tartibi
        </h1>
        <p className="text-xs sm:text-base text-stone-600 dark:text-stone-400 max-w-2xl">
          Ushbu loyiha TrafikPlus Hamkorlik API bilan to‘liq integratsiya qilingan. Barcha API kalitlar va Telegram Bot tokeni faqat server muhitida saqlanadi.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
        <div className="ios-widget p-5 sm:p-6 space-y-3">
          <div className="w-10 h-10 rounded-[18px] ios-accent-tint flex items-center justify-center">
            <Terminal className="w-5 h-5" />
          </div>
          <h2 className="font-display text-lg font-semibold text-stone-900 dark:text-stone-100">
            01. Jonli API va Telegram Botni ulash
          </h2>
          <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
            Hozirgi rejim:{' '}
            <strong className="text-stone-900 dark:text-stone-100">
              {apiMode === 'live' ? 'Jonli TrafikPlus API' : 'Sandbox (Sinov rejimi)'}
            </strong>
            . Jonli savdoni boshlash uchun server muhitiga quyidagi maxfiy o‘zgaruvchilarni kiriting:
          </p>
          <ul className="text-xs font-mono text-stone-700 dark:text-stone-300 space-y-1.5 ios-track p-3.5 rounded-[18px] overflow-x-auto">
            <li className="break-all">TP_API_KEY=tpk_... (52 belgili hamkor kaliti)</li>
            <li className="break-all">TELEGRAM_BOT_TOKEN=... (@BotFather tokeni)</li>
            <li className="break-all">APP_URL=https://... (WebApp Mini App havolasi)</li>
          </ul>
        </div>

        <div className="ios-widget p-5 sm:p-6 space-y-3">
          <div className="w-10 h-10 rounded-[18px] ios-accent-tint flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <h2 className="font-display text-lg font-semibold text-stone-900 dark:text-stone-100">
            02. Ikki marta yechilishdan himoya
          </h2>
          <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
            Har bir xarid so‘roviga takrorlanmas{' '}
            <code className="font-mono text-xs ios-track px-1.5 py-0.5 rounded-[10px]">request_id</code>{' '}
            biriktiriladi va kutish vaqti 180 soniya qilib belgilangan. Tarmoq uzilib qolsa, backend avval buyurtma holatini tekshiradi va faqat yetib bormagan bo‘lsagina o‘sha{' '}
            <code className="font-mono text-xs ios-track px-1.5 py-0.5 rounded-[10px]">request_id</code>{' '}
            bilan qayta yuboradi.
          </p>
        </div>

        <div className="ios-widget p-5 sm:p-6 space-y-3">
          <div className="w-10 h-10 rounded-[18px] ios-accent-tint flex items-center justify-center">
            <Smartphone className="w-5 h-5" />
          </div>
          <h2 className="font-display text-lg font-semibold text-stone-900 dark:text-stone-100">
            03. TG Nomer (Akkaunt) kirish tartibi
          </h2>
          <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
            Sotib olingan raqamga SMS yoki Telegram kod kelishi uchun mijoz <strong>Nicegram</strong>,{' '}
            <strong>iMe</strong> yoki <strong>Plus Messenger</strong> ilovasidan foydalanishi shart (rasmiy Telegram ilovasidan so‘ralganda kod kelmaydi). So‘ng Buyurtmalar bo‘limidan «Kirish kodini olish» tugmasi bosiladi.
          </p>
        </div>

        <div className="ios-widget p-5 sm:p-6 space-y-3">
          <div className="w-10 h-10 rounded-[18px] ios-accent-tint flex items-center justify-center">
            <KeyRound className="w-5 h-5" />
          </div>
          <h2 className="font-display text-lg font-semibold text-stone-900 dark:text-stone-100">
            04. NFT Ijara va Fragment TON Connect
          </h2>
          <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
            Ijara buyurtmasi <span className="font-mono text-xs">active</span> holatiga o‘tgach, mijoz{' '}
            <strong>fragment.com</strong> saytiga Telegram bilan kirib «Connect TON» → QR yonidagi «Copy Link» tugmasidan{' '}
            <code className="font-mono text-xs ios-track px-1.5 py-0.5 rounded-[10px]">tc://...</code>{' '}
            havolani oladi va Buyurtmalar sahifasida ulaydi.
          </p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 ios-widget p-5 sm:p-6">
        <div className="space-y-1 text-sm text-stone-600 dark:text-stone-400">
          <p className="font-semibold text-stone-900 dark:text-stone-100 break-words">
            Bot manzili: @{botUsername} · Qo‘llab-quvvatlash: @{supportUsername}
          </p>
          <p>Xaridlarni hoziroq WebApp do‘kon orqali sinab ko‘rishingiz mumkin.</p>
        </div>
        <button
          type="button"
          onClick={onOpenStore}
          className="ios-tap min-h-[44px] px-5 py-2.5 text-sm font-semibold rounded-[18px] ios-accent-bg whitespace-nowrap shrink-0 w-full sm:w-auto"
        >
          Do‘konga o‘tish
        </button>
      </div>
    </section>
  );
}
