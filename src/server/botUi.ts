import type { PartnerConfig, OrderStatus } from '../shared/types.ts';
import { calculateSellPrice } from '../shared/pricing.ts';
import { formatUzs } from '../shared/validation.ts';

export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Emoji slots an admin can map to a Telegram premium custom emoji id. */
export const BOT_EMOJI_SLOTS: Record<string, { fallback: string; label: string }> = {
  logo: { fallback: '✨', label: 'Do‘kon sarlavhasi' },
  star: { fallback: '⭐', label: 'Stars' },
  premium: { fallback: '💎', label: 'Premium' },
  gift: { fallback: '🎁', label: 'Giftlar' },
  game: { fallback: '🎮', label: 'O‘yin donat' },
  phone: { fallback: '📱', label: 'TG Nomer' },
  orders: { fallback: '📦', label: 'Buyurtmalar' },
  money: { fallback: '💳', label: 'Summa' },
  ok: { fallback: '✅', label: 'Muvaffaqiyat' },
  fail: { fallback: '❌', label: 'Xato' },
  wait: { fallback: '⏳', label: 'Kutilmoqda' },
  fire: { fallback: '🔥', label: 'Aksiya' },
};

/**
 * Renders a slot as <tg-emoji> when a custom emoji id is configured.
 * Telegram shows the inner plain emoji where custom emoji are not allowed,
 * so this degrades safely.
 */
export function emo(config: PartnerConfig, slot: string): string {
  const meta = BOT_EMOJI_SLOTS[slot];
  const fallback = meta?.fallback ?? '•';
  const id = config.botEmojis?.[slot];
  return id && /^\d{5,30}$/.test(id) ? `<tg-emoji emoji-id="${id}">${fallback}</tg-emoji>` : fallback;
}

export function statusBadge(config: PartnerConfig, status: OrderStatus | string): string {
  switch (status) {
    case 'completed':
    case 'active':
      return `${emo(config, 'ok')} Bajarildi`;
    case 'failed':
    case 'cancelled':
    case 'refunded':
      return `${emo(config, 'fail')} ${escapeHtml(String(status))}`;
    default:
      return `${emo(config, 'wait')} Jarayonda`;
  }
}

const BAR_LEN = 10;
export function progressBar(ratio: number): string {
  const filled = Math.max(0, Math.min(BAR_LEN, Math.round(ratio * BAR_LEN)));
  return '▰'.repeat(filled) + '▱'.repeat(BAR_LEN - filled);
}

export function welcomeCard(config: PartnerConfig, enabledCount: number): string {
  return (
    `${emo(config, 'logo')} <b>${escapeHtml(config.storeName)}</b>\n` +
    `<blockquote>${escapeHtml(config.welcomeMessage)}</blockquote>\n` +
    `${emo(config, 'fire')} <b>${enabledCount}</b> ta xizmat faol · tezkor yetkazish\n\n` +
    `Quyidagi bo‘limlardan birini tanlang:`
  );
}

/** Price board widget: live sell prices with the store's markups applied. */
export function priceBoardCard(
  config: PartnerConfig,
  premium: Array<{ title: string; price: number }> | null,
  updatedAt: Date
): string {
  const lines: string[] = [`${emo(config, 'money')} <b>Narxlar tablosi</b>`, ''];
  if (config.enabledProducts.stars !== false) {
    const presets = (config.starsPresets.length ? config.starsPresets : [50, 100, 500, 1000]).slice(0, 4);
    lines.push(`${emo(config, 'star')} <b>Telegram Stars</b>`);
    lines.push(
      '<blockquote>' +
        presets
          .map((n) => `${n} ⭐ — <b>${formatUzs(calculateSellPrice(n * 280, config.markups.stars).sellPrice)}</b>`)
          .join('\n') +
        '</blockquote>'
    );
  }
  if (config.enabledProducts.premium !== false && premium && premium.length) {
    lines.push(`${emo(config, 'premium')} <b>Telegram Premium</b>`);
    lines.push(
      '<blockquote>' +
        premium
          .map((p) => `${escapeHtml(p.title)} — <b>${formatUzs(calculateSellPrice(p.price, config.markups.premium).sellPrice)}</b>`)
          .join('\n') +
        '</blockquote>'
    );
  }
  const t = new Date(updatedAt.getTime() + 5 * 3600_000);
  const hhmm = `${String(t.getUTCHours()).padStart(2, '0')}:${String(t.getUTCMinutes()).padStart(2, '0')}`;
  lines.push(`<i>Yangilandi: ${hhmm} (Toshkent)</i>`);
  return lines.join('\n');
}
