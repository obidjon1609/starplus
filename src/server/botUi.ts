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
  menu: { fallback: '🏠', label: 'Bosh menyu' },
  help: { fallback: '❓', label: 'Yordam' },
  user: { fallback: '👤', label: 'Foydalanuvchi' },
  link: { fallback: '🔗', label: 'Havola' },
  hash: { fallback: '#', label: 'Buyurtma raqami' },
  clock: { fallback: '🕐', label: 'Vaqt' },
  warn: { fallback: '⚠️', label: 'Ogohlantirish' },
  pencil: { fallback: '✍️', label: 'Izoh' },
  key: { fallback: '🔑', label: 'Kod / parol' },
  mega: { fallback: '📢', label: 'Post Stars' },
  cart: { fallback: '🛒', label: 'Xarid' },
  refresh: { fallback: '🔄', label: 'Yangilash' },
  bolt: { fallback: '⚡', label: 'Tezkor' },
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

/**
 * Renders a monospace table inside <pre>. Telegram has no native table
 * entity, so <pre> + padded columns is the reliable approach.
 * Cells must already be plain text (no HTML tags) to keep alignment.
 */
export function monoTable(headers: string[], rows: string[][]): string {
  const all = [headers, ...rows];
  const widths = headers.map((_, i) =>
    Math.max(...all.map((r) => (r[i] ?? '').length))
  );
  const fmt = (r: string[]) =>
    r.map((c, i) => (c ?? '').padEnd(widths[i], ' ')).join('  ').replace(/\s+$/g, '');
  const head = fmt(headers);
  const sep = widths.map((w) => '─'.repeat(w)).join('  ');
  return `<pre>${[head, sep, ...rows.map(fmt)].join('\n')}</pre>`;
}

/** Section header + blockquote body — the "card block" building block. */
export function cardBlock(config: PartnerConfig, slot: string, title: string, body: string): string {
  return `${emo(config, slot)} <b>${escapeHtml(title)}</b>\n<blockquote>${body}</blockquote>`;
}

/** Key/value rows rendered as an expandable blockquote list. */
export function detailBlock(config: PartnerConfig, rows: Array<{ icon: string; label: string; value: string }>): string {
  const inner = rows
    .map((r) => `${emo(config, r.icon)} <b>${escapeHtml(r.label)}:</b> ${r.value}`)
    .join('\n');
  return `<blockquote expandable>\n${inner}\n</blockquote>`;
}

export function welcomeCard(config: PartnerConfig, enabledCount: number): string {
  return (
    `${emo(config, 'logo')} <b>${escapeHtml(config.storeName)}</b>\n` +
    `<blockquote>${escapeHtml(config.welcomeMessage)}</blockquote>\n` +
    `${emo(config, 'fire')} <b>${enabledCount}</b> ta xizmat faol · tezkor yetkazish\n\n` +
    `Quyidagi bo‘limlardan birini tanlang:`
  );
}

/** Price board widget: live sell prices as monospace tables with markups applied. */
export function priceBoardCard(
  config: PartnerConfig,
  premium: Array<{ title: string; price: number }> | null,
  updatedAt: Date
): string {
  const lines: string[] = [`${emo(config, 'money')} <b>Narxlar tablosi</b>`];
  if (config.enabledProducts.stars !== false) {
    const presets = (config.starsPresets.length ? config.starsPresets : [50, 100, 500, 1000]).slice(0, 6);
    lines.push('', `${emo(config, 'star')} <b>Telegram Stars</b>`);
    lines.push(
      monoTable(
        ['Miqdor', 'Narx'],
        presets.map((n) => [`${n} ⭐`, formatUzs(calculateSellPrice(n * 280, config.markups.stars).sellPrice)])
      )
    );
  }
  if (config.enabledProducts.premium !== false && premium && premium.length) {
    lines.push('', `${emo(config, 'premium')} <b>Telegram Premium</b>`);
    lines.push(
      monoTable(
        ['Paket', 'Narx'],
        premium.map((p) => [p.title, formatUzs(calculateSellPrice(p.price, config.markups.premium).sellPrice)])
      )
    );
  }
  const t = new Date(updatedAt.getTime() + 5 * 3600_000);
  const hhmm = `${String(t.getUTCHours()).padStart(2, '0')}:${String(t.getUTCMinutes()).padStart(2, '0')}`;
  lines.push('', `${emo(config, 'clock')} <i>Yangilandi: ${hhmm} (Toshkent)</i>`);
  return lines.join('\n');
}
