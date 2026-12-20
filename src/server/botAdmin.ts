import { Bot, InlineKeyboard } from 'grammy';
import { tpCall } from './tpClient.ts';
import { getBotActivity, getLocalOrders, getPartnerConfig, updatePartnerConfig } from './store.ts';
import { formatUzs } from '../shared/validation.ts';
import type { ProductKey } from '../shared/types.ts';
import { BOT_EMOJI_SLOTS, escapeHtml } from './botUi.ts';

const PRODUCTS: Array<{ key: ProductKey; label: string }> = [
  { key: 'stars', label: 'Stars' },
  { key: 'post_stars', label: 'Postga Stars' },
  { key: 'premium', label: 'Premium' },
  { key: 'gift', label: 'Giftlar' },
  { key: 'donat', label: 'Donat' },
  { key: 'number', label: 'TG Nomer' },
];

/** Strict: an empty BOT_ADMIN_IDS means nobody is admin (unlike the legacy /balance check). */
export function isStrictAdmin(userId: number | undefined): boolean {
  if (!userId) return false;
  const ids = (process.env.BOT_ADMIN_IDS || process.env.ADMIN_TELEGRAM_IDS || '')
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);
  return ids.includes(userId);
}

const onOff = (v: boolean) => (v ? '🟢' : '🔴');

function panelText(): string {
  const c = getPartnerConfig();
  const orders = getLocalOrders();
  const dayAgo = Math.floor(Date.now() / 1000) - 86400;
  const today = orders.filter((o) => o.createdAt >= dayAgo);
  const profit = today.reduce((a, o) => a + (o.profit || 0), 0);
  const revenue = today.reduce((a, o) => a + (o.sellPrice || 0), 0);
  const emojiCount = Object.keys(c.botEmojis || {}).length;
  return (
    `🛠 <b>Admin panel</b> · ${escapeHtml(c.storeName)}\n\n` +
    `<blockquote>📊 <b>Oxirgi 24 soat</b>\n` +
    `Buyurtmalar: <b>${today.length}</b>\n` +
    `Tushum: <b>${formatUzs(revenue)}</b>\n` +
    `Foyda: <b>${formatUzs(profit)}</b>\n` +
    `Jami buyurtmalar: <b>${orders.length}</b></blockquote>\n` +
    `${onOff(!c.maintenanceMode)} Do‘kon: <b>${c.maintenanceMode ? 'texnik rejim' : 'ishlayapti'}</b>\n` +
    `${onOff(c.botNotifyOrderUpdates)} Buyurtma bildirishnomalari\n` +
    `✨ Premium emoji: <b>${emojiCount}/${Object.keys(BOT_EMOJI_SLOTS).length}</b> slot`
  );
}

function panelKb(): InlineKeyboard {
  const c = getPartnerConfig();
  return new InlineKeyboard()
    .text(`${c.maintenanceMode ? '▶️ Do‘konni yoqish' : '⏸ Texnik rejim'}`, 'adm:maint')
    .text(`${onOff(c.botNotifyOrderUpdates)} Bildirishnoma`, 'adm:notify')
    .row()
    .text('🧩 Xizmatlar', 'adm:products')
    .text('📜 Faollik', 'adm:activity')
    .row()
    .text('💰 Balans', 'adm:balance')
    .text('✨ Emoji', 'adm:emoji')
    .row()
    .text('🔄 Yangilash', 'adm:home');
}

export function attachAdminHandlers(bot: Bot): void {
  // Guard: every adm:* callback requires an admin.
  bot.on('callback_query:data', async (ctx, next) => {
    if (!ctx.callbackQuery.data.startsWith('adm:')) return next();
    if (!isStrictAdmin(ctx.from.id)) {
      return ctx.answerCallbackQuery({ text: '🔒 Faqat admin uchun.', show_alert: true });
    }
    return next();
  });

  bot.command('admin', async (ctx) => {
    if (!isStrictAdmin(ctx.from?.id)) return ctx.reply('🔒 Bu buyruq faqat admin uchun.');
    await ctx.reply(panelText(), { parse_mode: 'HTML', reply_markup: panelKb() });
  });

  const refresh = async (ctx: any, note?: string) => {
    await ctx.answerCallbackQuery(note ? { text: note } : undefined);
    await ctx
      .editMessageText(panelText(), { parse_mode: 'HTML', reply_markup: panelKb() })
      .catch(() => {});
  };

  bot.callbackQuery('adm:home', (ctx) => refresh(ctx));

  bot.callbackQuery('adm:maint', async (ctx) => {
    const c = getPartnerConfig();
    updatePartnerConfig({ maintenanceMode: !c.maintenanceMode });
    await refresh(ctx, c.maintenanceMode ? 'Do‘kon yoqildi' : 'Texnik rejim yoqildi');
  });

  bot.callbackQuery('adm:notify', async (ctx) => {
    const c = getPartnerConfig();
    updatePartnerConfig({ botNotifyOrderUpdates: !c.botNotifyOrderUpdates });
    await refresh(ctx);
  });

  const productsView = async (ctx: any) => {
    const c = getPartnerConfig();
    const kb = new InlineKeyboard();
    PRODUCTS.forEach((p, i) => {
      kb.text(`${onOff(c.enabledProducts[p.key] !== false)} ${p.label}`, `adm:prod:${p.key}`);
      if (i % 2 === 1) kb.row();
    });
    kb.row().text('⬅️ Panel', 'adm:home');
    await ctx.editMessageText('🧩 <b>Xizmatlarni yoqish / o‘chirish</b>', {
      parse_mode: 'HTML',
      reply_markup: kb,
    });
  };

  bot.callbackQuery('adm:products', async (ctx) => {
    await ctx.answerCallbackQuery();
    await productsView(ctx);
  });

  bot.callbackQuery(/^adm:prod:([a-z_]+)$/, async (ctx) => {
    const key = ctx.match[1] as ProductKey;
    if (!PRODUCTS.some((p) => p.key === key)) return ctx.answerCallbackQuery();
    const c = getPartnerConfig();
    updatePartnerConfig({ enabledProducts: { ...c.enabledProducts, [key]: c.enabledProducts[key] === false } });
    await ctx.answerCallbackQuery();
    await productsView(ctx).catch(() => {});
  });

  bot.callbackQuery('adm:activity', async (ctx) => {
    await ctx.answerCallbackQuery();
    const rows = getBotActivity(10);
    const text = rows.length
      ? rows
          .map((r) => `• <code>${escapeHtml(r.command)}</code> @${escapeHtml(r.username)} — ${escapeHtml(r.summary)}`)
          .join('\n')
      : 'Hozircha faollik yo‘q.';
    await ctx.editMessageText(`📜 <b>So‘nggi faollik</b>\n\n${text}`, {
      parse_mode: 'HTML',
      reply_markup: new InlineKeyboard().text('⬅️ Panel', 'adm:home'),
    });
  });

  bot.callbackQuery('adm:balance', async (ctx) => {
    await ctx.answerCallbackQuery();
    const res = await tpCall('balance');
    const text = res.ok
      ? `💰 <b>Hamkor API balansi:</b> <code>${formatUzs(Number(res.balance || 0))}</code>`
      : `❌ Balans xatosi: ${escapeHtml(String(res.message || res.error))}`;
    await ctx.editMessageText(text, {
      parse_mode: 'HTML',
      reply_markup: new InlineKeyboard().text('⬅️ Panel', 'adm:home'),
    });
  });

  bot.callbackQuery('adm:emoji', async (ctx) => {
    await ctx.answerCallbackQuery();
    const c = getPartnerConfig();
    const lines = Object.entries(BOT_EMOJI_SLOTS).map(
      ([slot, m]) => `${c.botEmojis?.[slot] ? '✨' : '▫️'} <code>${slot}</code> — ${m.label} ${m.fallback}`
    );
    await ctx.editMessageText(
      `✨ <b>Premium emoji</b>\n\n${lines.join('\n')}\n\n` +
        `Sozlash: botga premium emoji yuboring va unga javob sifatida\n<code>/setemoji slot</code> yozing (masalan <code>/setemoji star</code>).\n` +
        `Olib tashlash: <code>/clearemoji slot</code>\n\n` +
        `<i>Eslatma: bot premium emoji yuborishi uchun bot egasida Telegram Premium bo‘lishi kerak, aks holda oddiy emoji ko‘rinadi.</i>`,
      { parse_mode: 'HTML', reply_markup: new InlineKeyboard().text('⬅️ Panel', 'adm:home') }
    );
  });

  // /setemoji <slot> — reply to a message containing a custom emoji
  bot.command('setemoji', async (ctx) => {
    if (!isStrictAdmin(ctx.from?.id)) return ctx.reply('🔒 Bu buyruq faqat admin uchun.');
    const slot = String(ctx.match || '').trim().toLowerCase();
    if (!BOT_EMOJI_SLOTS[slot]) {
      return ctx.reply(`Slot noto‘g‘ri. Mavjud: ${Object.keys(BOT_EMOJI_SLOTS).join(', ')}`);
    }
    const src = ctx.message?.reply_to_message ?? ctx.message;
    const ents = [...(src?.entities ?? []), ...(src?.caption_entities ?? [])];
    const custom = ents.find((e) => e.type === 'custom_emoji') as { custom_emoji_id?: string } | undefined;
    if (!custom?.custom_emoji_id) {
      return ctx.reply('Premium emoji topilmadi. Emoji yuborilgan xabarga javob qilib /setemoji yozing.');
    }
    const c = getPartnerConfig();
    updatePartnerConfig({ botEmojis: { ...c.botEmojis, [slot]: custom.custom_emoji_id } });
    return ctx.reply(`✅ <code>${slot}</code> uchun premium emoji saqlandi.`, { parse_mode: 'HTML' });
  });

  bot.command('clearemoji', async (ctx) => {
    if (!isStrictAdmin(ctx.from?.id)) return ctx.reply('🔒 Bu buyruq faqat admin uchun.');
    const slot = String(ctx.match || '').trim().toLowerCase();
    const c = getPartnerConfig();
    if (!c.botEmojis?.[slot]) return ctx.reply('Bu slotda emoji o‘rnatilmagan.');
    const next = { ...c.botEmojis };
    delete next[slot];
    updatePartnerConfig({ botEmojis: next });
    return ctx.reply(`🗑 <code>${slot}</code> tozalandi.`, { parse_mode: 'HTML' });
  });
}
