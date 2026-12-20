import { Bot, InlineKeyboard, webhookCallback } from 'grammy';
import type { Request, Response } from 'express';
import { executeStorePurchase, tpCall } from './tpClient.ts';
import { getLocalOrders, getPartnerConfig, logBotActivity } from './store.ts';
import { calculateSellPrice, mapTpErrorToUzbek } from '../shared/pricing.ts';
import {
  formatUzs,
  normalizePostLink,
  normalizeTelegramUsername,
  validateGiftComment,
  validatePlayerId,
  validateTonConnectLink,
} from '../shared/validation.ts';
import { attachAdminHandlers } from './botAdmin.ts';
import { cardBlock, detailBlock, emo, monoTable, priceBoardCard, progressBar, statusBadge, welcomeCard } from './botUi.ts';
import type {
  BotStatusInfo,
  PartnerConfig,
  ProductKey,
  TpDonatGame,
  TpGiftItem,
  TpNumberCountry,
  TpOrder,
} from '../shared/types.ts';

type ConversationStep =
  | { flow: 'stars_amount' }
  | { flow: 'stars_username'; amount: number }
  | { flow: 'post_stars_amount' }
  | { flow: 'post_stars_link'; amount: number }
  | { flow: 'premium_username'; months: number }
  | { flow: 'gift_username'; giftId: number; giftName: string; sellPrice: number }
  | { flow: 'gift_comment'; giftId: number; giftName: string; sellPrice: number; username: string }
  | { flow: 'donat_player'; packageId: number; title: string; sellPrice: number }
  | { flow: 'rent_connect'; orderId: number };

const userSessions = new Map<number, ConversationStep>();
const sessionTouchedAt = new Map<number, number>();
const SESSION_TTL_MS = 30 * 60 * 1000;

function setSession(userId: number, step: ConversationStep): void {
  userSessions.set(userId, step);
  sessionTouchedAt.set(userId, Date.now());
}

function getSession(userId: number): ConversationStep | undefined {
  const step = userSessions.get(userId);
  if (!step) return undefined;
  const touched = sessionTouchedAt.get(userId) || 0;
  if (Date.now() - touched > SESSION_TTL_MS) {
    clearSession(userId);
    return undefined;
  }
  return step;
}

function clearSession(userId: number): void {
  userSessions.delete(userId);
  sessionTouchedAt.delete(userId);
}

setInterval(() => {
  const now = Date.now();
  for (const [id, touched] of sessionTouchedAt) {
    if (now - touched > SESSION_TTL_MS) {
      clearSession(id);
    }
  }
}, 60_000).unref?.();

let botInstance: Bot | null = null;
let botRunning = false;
let botUsernameCache: string | null = null;
let botLastError: string | null = null;
let activeMode: 'polling' | 'webhook' | 'simulator' = 'simulator';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function getWebAppUrl(): string {
  const url = (process.env.APP_URL || '').trim();
  if (url && url !== 'MY_APP_URL' && url.startsWith('https://')) {
    return url;
  }
  return '';
}

function isProductEnabled(config: PartnerConfig, product: ProductKey): boolean {
  return config.enabledProducts?.[product] !== false;
}

function enabledProductCount(config: PartnerConfig): number {
  return (['stars', 'post_stars', 'premium', 'gift', 'donat', 'number'] as ProductKey[]).filter((k) =>
    isProductEnabled(config, k)
  ).length;
}

function buildMainMenuKeyboard(webAppUrl: string, config: PartnerConfig): InlineKeyboard {
  const kb = new InlineKeyboard();
  if (config.botShowWebAppButton && webAppUrl) {
    kb.webApp('🛍 WebApp Do‘konni ochish', webAppUrl).row();
  }

  const productButtons: Array<{ label: string; cb: string }> = [];
  if (isProductEnabled(config, 'stars')) productButtons.push({ label: '⭐ Stars olish', cb: 'menu:stars' });
  if (isProductEnabled(config, 'premium')) productButtons.push({ label: '💎 Telegram Premium', cb: 'menu:premium' });
  if (isProductEnabled(config, 'gift')) productButtons.push({ label: '🎁 Giftlar', cb: 'menu:gift' });
  if (isProductEnabled(config, 'donat')) productButtons.push({ label: '🎮 O‘yin Donat', cb: 'menu:donat' });
  if (isProductEnabled(config, 'number')) productButtons.push({ label: '📱 TG Nomer', cb: 'menu:number' });
  productButtons.push({ label: '📦 Buyurtmalarim', cb: 'menu:orders' });
  if (isProductEnabled(config, 'post_stars')) productButtons.push({ label: '📢 Postga Stars', cb: 'menu:post_stars' });
  productButtons.push({ label: '❓ Qo‘llanma', cb: 'menu:help' });

  for (let i = 0; i < productButtons.length; i += 2) {
    const first = productButtons[i];
    const second = productButtons[i + 1];
    if (first && second) {
      kb.text(first.label, first.cb).text(second.label, second.cb).row();
    } else if (first) {
      kb.text(first.label, first.cb).row();
    }
  }
  return kb;
}

function formatOrderSummaryUz(order: TpOrder, sellPrice: number): string {
  const cfg = getPartnerConfig();
  const done = !['processing', 'checking'].includes(order.status);
  const details: Array<{ icon: string; label: string; value: string }> = [];
  if (order.username) details.push({ icon: 'user', label: 'Qabul qiluvchi', value: `@${escapeHtml(order.username)}` });
  if (order.post) details.push({ icon: 'link', label: 'Post', value: escapeHtml(order.post) });
  if (order.player_id) details.push({ icon: 'game', label: 'Player ID', value: `<code>${escapeHtml(order.player_id)}</code>` });
  if (order.phone) {
    details.push({ icon: 'phone', label: 'Raqam', value: `<code>${escapeHtml(order.phone)}</code>` });
    details.push({
      icon: 'warn',
      label: 'Eslatma',
      value: '<i>Kirish uchun Nicegram, iMe yoki Plus Messenger ilovasidan foydalaning.</i>',
    });
  }
  if (order.code) details.push({ icon: 'key', label: 'Kirish kodi', value: `<code>${escapeHtml(order.code)}</code>` });
  if (order.password) details.push({ icon: 'key', label: '2FA parol', value: `<code>${escapeHtml(order.password)}</code>` });
  if (order.status === 'failed' && order.error) {
    details.push({ icon: 'fail', label: 'Sabab', value: escapeHtml(order.error.message) });
  }
  const head = [
    `${emo(cfg, 'hash')} <b>Buyurtma #${escapeHtml(order.number)}</b>`,
    `${emo(cfg, 'cart')} <b>${escapeHtml(order.title)}</b>`,
    `${emo(cfg, 'money')} <b>${formatUzs(sellPrice)}</b>`,
    `${emo(cfg, 'orders')} ${statusBadge(cfg, order.status)}`,
    `<code>${progressBar(done ? 1 : order.status === 'checking' ? 0.7 : 0.35)}</code>`,
  ].join('\n');
  return details.length ? `${head}\n${detailBlock(cfg, details)}` : head;
}

async function pollAndNotifyOrder(
  bot: Bot,
  chatId: number,
  tpOrderId: number,
  sellPrice: number
): Promise<void> {
  if (!getPartnerConfig().botNotifyOrderUpdates) return;
  for (let i = 0; i < 24; i++) {
    await new Promise((r) => setTimeout(r, 5000));
    const check = await tpCall('order', { order_id: tpOrderId });
    if (!check.ok || !check.order) continue;
    const ord = check.order as TpOrder;
    if (!['processing', 'checking'].includes(ord.status)) {
      const kb = new InlineKeyboard();
      if (ord.product === 'rent' && ord.status === 'active') {
        kb.text('🔗 Fragment ulash (tc://)', `rent:connect:${ord.id}`);
      }
      await bot.api
        .sendMessage(
          chatId,
          `${emo(getPartnerConfig(), 'orders')} <b>Buyurtma holati yangilandi!</b>\n\n${formatOrderSummaryUz(ord, sellPrice)}`,
          { parse_mode: 'HTML', reply_markup: kb }
        )
        .catch(() => {});
      return;
    }
  }
}

function maybeNotifyOrderUpdate(
  bot: Bot,
  chatId: number,
  order: TpOrder,
  sellPrice: number
): void {
  const config = getPartnerConfig();
  if (!config.botNotifyOrderUpdates) return;
  if (!['processing', 'checking'].includes(order.status)) return;
  void pollAndNotifyOrder(bot, chatId, order.id, sellPrice);
}

function getBotAdminIds(): Set<number> {
  const raw = (process.env.BOT_ADMIN_IDS || process.env.ADMIN_TELEGRAM_IDS || '')
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);
  return new Set(raw);
}

function isBotAdmin(userId: number | undefined): boolean {
  const admins = getBotAdminIds();
  if (admins.size === 0) return true;
  return userId !== undefined && admins.has(userId);
}

function attachBotHandlers(bot: Bot): void {
  attachAdminHandlers(bot);

  bot.command('start', async (ctx) => {
    const userId = ctx.from?.id || 0;
    clearSession(userId);
    const config = getPartnerConfig();
    if (config.maintenanceMode) {
      return ctx.reply(`🛠️ <b>${escapeHtml(config.storeName)}</b>\n\n${escapeHtml(config.maintenanceMessage)}`, {
        parse_mode: 'HTML',
      });
    }
    const webAppUrl = getWebAppUrl();
    logBotActivity({
      telegramId: userId,
      username: ctx.from?.username || ctx.from?.first_name || 'user',
      command: '/start',
      summary: 'Asosiy menyu ochildi',
    });

    const card = welcomeCard(config, enabledProductCount(config));
    const reply_markup = buildMainMenuKeyboard(webAppUrl, config);
    // Banner goes as its own message so menu edits (editMessageText) keep working on the card.
    if (config.botBannerUrl) {
      await ctx.replyWithPhoto(config.botBannerUrl).catch(() => {});
    }
    await ctx.reply(card, { parse_mode: 'HTML', reply_markup });
  });

  async function sendPriceBoard(ctx: any, edit: boolean) {
    const config = getPartnerConfig();
    const res = isProductEnabled(config, 'premium') ? await tpCall('premium.list') : null;
    const premium =
      res && res.ok && Array.isArray(res.packages)
        ? (res.packages as Array<{ title: string; price: number }>)
        : null;
    const text = priceBoardCard(config, premium, new Date());
    const kb = new InlineKeyboard().text('🔄 Yangilash', 'widget:prices').text('🛍 Xarid qilish', 'menu:home');
    if (edit) {
      await ctx.editMessageText(text, { parse_mode: 'HTML', reply_markup: kb }).catch(() => {});
    } else {
      await ctx.reply(text, { parse_mode: 'HTML', reply_markup: kb });
    }
  }

  bot.command('narx', (ctx) => sendPriceBoard(ctx, false));
  bot.callbackQuery('widget:prices', async (ctx) => {
    await ctx.answerCallbackQuery({ text: 'Yangilandi' });
    await sendPriceBoard(ctx, true);
  });

  bot.command('balance', async (ctx) => {
    const userId = ctx.from?.id || 0;
    if (!isBotAdmin(userId)) {
      return ctx.reply('🔒 Bu buyruq faqat admin uchun.');
    }
    const res = await tpCall('balance');
    logBotActivity({
      telegramId: userId,
      username: ctx.from?.username || 'user',
      command: '/balance',
      summary: res.ok ? `Balans: ${formatUzs(Number(res.balance || 0))}` : 'Balans xatosi',
    });
    if (!res.ok) {
      return ctx.reply(`${emo(getPartnerConfig(), 'fail')} Balansni olishda xatolik: ${String(res.message || res.error)}`, { parse_mode: 'HTML' });
    }
    return ctx.reply(`💰 <b>Hamkor API balansi:</b> <code>${formatUzs(Number(res.balance || 0))}</code>`, {
      parse_mode: 'HTML',
    });
  });

  bot.command('cancel', async (ctx) => {
    const userId = ctx.from?.id || 0;
    const hadSession = userSessions.has(userId);
    clearSession(userId);
    const cfg = getPartnerConfig();
    await ctx.reply(
      hadSession
        ? `${emo(cfg, 'fail')} Jarayon bekor qilindi.`
        : `${emo(cfg, 'menu')} Bekor qilinadigan jarayon yo‘q.`,
      { parse_mode: 'HTML' }
    );
  });

  bot.command('orders', async (ctx) => {
    const userId = ctx.from?.id || 0;
    const orders = getLocalOrders({ customerTelegramId: userId }).slice(0, 8);
    if (orders.length === 0) {
      return ctx.reply('📦 Sizda hali buyurtmalar yo‘q. /start orqali xarid qiling.');
    }
    const text = orders
      .map((o) => `• <b>#${escapeHtml(o.number)}</b> — ${escapeHtml(o.title)} (${escapeHtml(o.status)}) · ${formatUzs(o.sellPrice)}`)
      .join('\n');
    return ctx.reply(`📦 <b>So‘nggi buyurtmalaringiz:</b>\n\n<blockquote expandable>${text}</blockquote>`, { parse_mode: 'HTML' });
  });

  bot.command('help', async (ctx) => {
    const config = getPartnerConfig();
    const extraCmds = (config.customBotCommands || [])
      .filter((c) => c.enabled)
      .map((c) => `• <code>${escapeHtml(c.command)}</code> — ${escapeHtml(c.description)}`)
      .join('\n');
    await ctx.reply(
      `❓ <b>Yordam va ko‘rsatmalar</b>\n\n` +
        `• <b>Stars & Premium:</b> Username (@durov) kiriting, 5–60 soniyada yetkaziladi.\n` +
        `• <b>TG Nomer:</b> Raqam olgach <i>Nicegram, iMe yoki Plus Messenger</i> ilovasida kiring va «Kirish kodini olish» tugmasini bosing.\n` +
        `• <b>NFT Ijara:</b> Fragment.com da «Connect TON» → «Copy Link» orqali <code>tc://...</code> havolani oling.\n` +
        (extraCmds ? `\n📌 <b>Qo‘shimcha buyruqlar:</b>\n${extraCmds}\n` : '\n') +
        `Qo‘llab-quvvatlash: @${escapeHtml(config.supportUsername)}`,
      { parse_mode: 'HTML' }
    );
  });

  bot.callbackQuery('menu:home', async (ctx) => {
    await ctx.answerCallbackQuery();
    clearSession(ctx.from.id);
    const config = getPartnerConfig();
    if (config.maintenanceMode) {
      return ctx.editMessageText(`🛠️ ${escapeHtml(config.maintenanceMessage)}`, { parse_mode: 'HTML' });
    }
    await ctx.editMessageText(
      welcomeCard(config, enabledProductCount(config)),
      {
        parse_mode: 'HTML',
        reply_markup: buildMainMenuKeyboard(getWebAppUrl(), config),
      }
    )
  });

  bot.callbackQuery('menu:help', async (ctx) => {
    await ctx.answerCallbackQuery();
    const config = getPartnerConfig();
    const kb = new InlineKeyboard().text('⬅️ Orqaga', 'menu:home');
    await ctx.editMessageText(
      `${emo(config, 'help')} <b>Ko‘rsatmalar</b>\n\n` +
        `<blockquote>1. Barcha xaridlar takrorlanmas <code>request_id</code> va narx himoyasi bilan himoyalangan.\n` +
        `2. TG Nomer uchun <b>Nicegram, iMe yoki Plus Messenger</b> ishlating.\n` +
        `3. Aloqa: @${escapeHtml(config.supportUsername)}</blockquote>`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  });

  bot.callbackQuery('menu:stars', async (ctx) => {
    const config = getPartnerConfig();
    if (config.maintenanceMode || !isProductEnabled(config, 'stars')) {
      return ctx.answerCallbackQuery({ text: 'Bu xizmat vaqtincha o‘chirilgan.', show_alert: true });
    }
    await ctx.answerCallbackQuery();
    setSession(ctx.from.id, { flow: 'stars_amount' });
    const presets = config.starsPresets.length > 0 ? config.starsPresets : [50, 100, 500, 1000];
    const kb = new InlineKeyboard();
    for (let i = 0; i < presets.length; i += 2) {
      const a = presets[i];
      const b = presets[i + 1];
      const qa = calculateSellPrice(a * 280, config.markups.stars).sellPrice;
      kb.text(`⭐ ${a} (${formatUzs(qa)})`, `stars:amt:${a}`);
      if (b !== undefined) {
        const qb = calculateSellPrice(b * 280, config.markups.stars).sellPrice;
        kb.text(`⭐ ${b} (${formatUzs(qb)})`, `stars:amt:${b}`);
      }
      kb.row();
    }
    kb.text('⬅️ Orqaga', 'menu:home');

    await ctx.editMessageText(
      `${emo(config, 'star')} <b>Telegram Stars (Profilga)</b>\n\n` +
        `<blockquote>Tezkor miqdorni tanlang yoki ${config.starsMin}–${config.starsMax} oralig‘ida son yozing:</blockquote>\n\n` +
        monoTable(
          ['Miqdor', 'Narx'],
          presets.slice(0, 6).map((n) => [`${n} ⭐`, formatUzs(calculateSellPrice(n * 280, config.markups.stars).sellPrice)])
        ),
      { parse_mode: 'HTML', reply_markup: kb }
    );
  });

  bot.callbackQuery(/^stars:amt:(\d+)$/, async (ctx) => {
    const config = getPartnerConfig();
    if (config.maintenanceMode || !isProductEnabled(config, 'stars')) {
      return ctx.answerCallbackQuery({ text: 'Bu xizmat vaqtincha o‘chirilgan.', show_alert: true });
    }
    await ctx.answerCallbackQuery();
    const amount = Number(ctx.match[1]);
    setSession(ctx.from.id, { flow: 'stars_username', amount });
    await ctx.editMessageText(
      `${emo(config, 'star')} <b>${amount} Stars</b>\n\n` +
        cardBlock(config, 'user', 'Qabul qiluvchi', 'Telegram username yuboring (masalan: <code>@durov</code>):'),
      { parse_mode: 'HTML', reply_markup: new InlineKeyboard().text('⬅️ Bekor qilish', 'menu:home') }
    );
  });

  bot.callbackQuery('menu:post_stars', async (ctx) => {
    const config = getPartnerConfig();
    if (config.maintenanceMode || !isProductEnabled(config, 'post_stars')) {
      return ctx.answerCallbackQuery({ text: 'Bu xizmat vaqtincha o‘chirilgan.', show_alert: true });
    }
    await ctx.answerCallbackQuery();
    setSession(ctx.from.id, { flow: 'post_stars_amount' });
    const kb = new InlineKeyboard()
      .text('⭐ 25 Stars', 'pstars:amt:25')
      .text('⭐ 50 Stars', 'pstars:amt:50')
      .row()
      .text('⭐ 100 Stars', 'pstars:amt:100')
      .text('⭐ 250 Stars', 'pstars:amt:250')
      .row()
      .text('⬅️ Orqaga', 'menu:home');
    await ctx.editMessageText(
      cardBlock(config, 'mega', 'Kanal/Guruh postiga Stars', 'Miqdorni tanlang yoki 1–100000 oralig‘ida son yozing:'),
      { parse_mode: 'HTML', reply_markup: kb }
    );
  });

  bot.callbackQuery(/^pstars:amt:(\d+)$/, async (ctx) => {
    const config = getPartnerConfig();
    if (config.maintenanceMode || !isProductEnabled(config, 'post_stars')) {
      return ctx.answerCallbackQuery({ text: 'Bu xizmat vaqtincha o‘chirilgan.', show_alert: true });
    }
    await ctx.answerCallbackQuery();
    const amount = Number(ctx.match[1]);
    setSession(ctx.from.id, { flow: 'post_stars_link', amount });
    await ctx.editMessageText(
      `${emo(config, 'mega')} <b>${amount} Stars (post)</b>\n\n` +
        cardBlock(config, 'link', 'Post havolasi', 'Masalan: <code>https://t.me/durov/123</code>'),
      { parse_mode: 'HTML', reply_markup: new InlineKeyboard().text('⬅️ Bekor qilish', 'menu:home') }
    );
  });

  bot.callbackQuery('menu:premium', async (ctx) => {
    const config = getPartnerConfig();
    if (config.maintenanceMode || !isProductEnabled(config, 'premium')) {
      return ctx.answerCallbackQuery({ text: 'Bu xizmat vaqtincha o‘chirilgan.', show_alert: true });
    }
    await ctx.answerCallbackQuery();
    const res = await tpCall('premium.list');
    if (!res.ok || !Array.isArray(res.packages)) {
      return ctx.editMessageText(`${emo(config, 'fail')} Premium paketlarini yuklab bo‘lmadi.`, { parse_mode: 'HTML' });
    }
    const kb = new InlineKeyboard();
    for (const pkg of res.packages as Array<{ months: number; title: string; price: number }>) {
      const sell = calculateSellPrice(pkg.price, config.markups.premium).sellPrice;
      kb.text(`💎 ${pkg.title} — ${formatUzs(sell)}`, `prem:m:${pkg.months}`).row();
    }
    kb.text('⬅️ Orqaga', 'menu:home');
    const pkgRows = (res.packages as Array<{ title: string; price: number }>).map((p) => [
      p.title,
      formatUzs(calculateSellPrice(p.price, config.markups.premium).sellPrice),
    ]);
    return ctx.editMessageText(
      `${emo(config, 'premium')} <b>Telegram Premium obunasi</b>\n\n` +
        `<blockquote>Muddatni tanlang:</blockquote>\n\n` +
        monoTable(['Paket', 'Narx'], pkgRows),
      { parse_mode: 'HTML', reply_markup: kb }
    );
  });

  bot.callbackQuery(/^prem:m:(\d{1,3})$/, async (ctx) => {
    const config = getPartnerConfig();
    if (config.maintenanceMode || !isProductEnabled(config, 'premium')) {
      return ctx.answerCallbackQuery({ text: 'Bu xizmat vaqtincha o‘chirilgan.', show_alert: true });
    }
    await ctx.answerCallbackQuery();
    const months = Number(ctx.match[1]);
    setSession(ctx.from.id, { flow: 'premium_username', months });
    await ctx.editMessageText(
      `${emo(config, 'premium')} <b>${months} oylik Telegram Premium</b>\n\n` +
        cardBlock(config, 'user', 'Qabul qiluvchi', 'Username kiriting (@durov):'),
      { parse_mode: 'HTML', reply_markup: new InlineKeyboard().text('⬅️ Bekor qilish', 'menu:home') }
    );
  });

  bot.callbackQuery('menu:gift', async (ctx) => {
    const config = getPartnerConfig();
    if (config.maintenanceMode || !isProductEnabled(config, 'gift')) {
      return ctx.answerCallbackQuery({ text: 'Bu xizmat vaqtincha o‘chirilgan.', show_alert: true });
    }
    await ctx.answerCallbackQuery();
    const res = await tpCall('gift.list');
    if (!res.ok || !Array.isArray(res.gifts)) {
      return ctx.editMessageText(`${emo(config, 'fail')} Giftlar ro‘yxatini yuklab bo‘lmadi.`, { parse_mode: 'HTML' });
    }
    const allGifts = (res.gifts as TpGiftItem[]) || [];
    const kb = new InlineKeyboard();
    for (const gift of allGifts.slice(0, 20)) {
      const sell = calculateSellPrice(gift.price, config.markups.gift).sellPrice;
      kb.text(`${gift.emoji} ${gift.name} — ${formatUzs(sell)}`, `gift:pick:${gift.id}`).row();
    }
    kb.text('⬅️ Orqaga', 'menu:home');
    const moreHint = allGifts.length > 20 ? `\n\n<i>Ko‘rsatilmoqda: dastlabki 20 ta (jami ${allGifts.length}).</i>` : '';
    return ctx.editMessageText(
      `${emo(config, 'gift')} <b>Telegram Giftlar</b>\n\n` +
        `<blockquote>Sovg‘ani tanlang · jami <b>${allGifts.length}</b> ta</blockquote>${moreHint}`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  });

  bot.callbackQuery(/^gift:pick:(\d+)$/, async (ctx) => {
    const config = getPartnerConfig();
    if (config.maintenanceMode || !isProductEnabled(config, 'gift')) {
      return ctx.answerCallbackQuery({ text: 'Bu xizmat vaqtincha o‘chirilgan.', show_alert: true });
    }
    await ctx.answerCallbackQuery();
    const giftId = Number(ctx.match[1]);
    const res = await tpCall('gift.list');
    const gift = (res.gifts as TpGiftItem[] | undefined)?.find((g) => g.id === giftId);
    if (!gift) return ctx.reply(`${emo(config, 'fail')} Gift topilmadi.`, { parse_mode: 'HTML' });
    const sellPrice = calculateSellPrice(gift.price, config.markups.gift).sellPrice;
    setSession(ctx.from.id, {
      flow: 'gift_username',
      giftId: gift.id,
      giftName: `${gift.emoji} ${gift.name}`,
      sellPrice,
    });
    return ctx.editMessageText(
      `${emo(config, 'gift')} <b>${gift.emoji} ${escapeHtml(gift.name)}</b> — <b>${formatUzs(sellPrice)}</b>\n\n` +
        cardBlock(config, 'user', 'Qabul qiluvchi', 'Username kiriting (masalan: <code>@durov</code>):'),
      { parse_mode: 'HTML', reply_markup: new InlineKeyboard().text('⬅️ Bekor qilish', 'menu:home') }
    );
  });

  bot.callbackQuery('menu:donat', async (ctx) => {
    const config = getPartnerConfig();
    if (config.maintenanceMode || !isProductEnabled(config, 'donat')) {
      return ctx.answerCallbackQuery({ text: 'Bu xizmat vaqtincha o‘chirilgan.', show_alert: true });
    }
    await ctx.answerCallbackQuery();
    const res = await tpCall('donat.list');
    if (!res.ok || !Array.isArray(res.games)) {
      return ctx.editMessageText(`${emo(config, 'fail')} O‘yin donatlari ro‘yxatini yuklab bo‘lmadi.`, { parse_mode: 'HTML' });
    }
    const kb = new InlineKeyboard();
    for (const game of res.games as TpDonatGame[]) {
      kb.text(`🎮 ${game.name} (${game.packages.length} paket)`, `donat:game:${game.game_id}`).row();
    }
    kb.text('⬅️ Orqaga', 'menu:home');
    return ctx.editMessageText(
      `${emo(config, 'game')} <b>O‘yin Donatlari</b>\n\n` +
        cardBlock(config, 'game', 'O‘yinni tanlang', `<b>${(res.games as TpDonatGame[]).length}</b> ta o‘yin mavjud:`),
      { parse_mode: 'HTML', reply_markup: kb }
    );
  });

  bot.callbackQuery(/^donat:game:(\d+)$/, async (ctx) => {
    const config = getPartnerConfig();
    if (config.maintenanceMode || !isProductEnabled(config, 'donat')) {
      return ctx.answerCallbackQuery({ text: 'Bu xizmat vaqtincha o‘chirilgan.', show_alert: true });
    }
    await ctx.answerCallbackQuery();
    const gameId = Number(ctx.match[1]);
    const res = await tpCall('donat.list', { game_id: gameId });
    const game = (res.games as TpDonatGame[] | undefined)?.[0];
    if (!game) return ctx.reply(`${emo(config, 'fail')} O‘yin topilmadi.`, { parse_mode: 'HTML' });
    const kb = new InlineKeyboard();
    for (const pkg of game.packages) {
      const sell = calculateSellPrice(pkg.price, config.markups.donat).sellPrice;
      kb.text(`${pkg.name} — ${formatUzs(sell)}`, `donat:pkg:${pkg.id}`).row();
    }
    kb.text('⬅️ Orqaga', 'menu:donat');
    return ctx.editMessageText(
      `${emo(config, 'game')} <b>${escapeHtml(game.name)}</b>\n\n` +
        cardBlock(config, 'cart', 'Paketni tanlang', `<b>${game.packages.length}</b> ta paket:`),
      { parse_mode: 'HTML', reply_markup: kb }
    );
  });

  bot.callbackQuery(/^donat:pkg:(\d+)$/, async (ctx) => {
    const config = getPartnerConfig();
    if (config.maintenanceMode || !isProductEnabled(config, 'donat')) {
      return ctx.answerCallbackQuery({ text: 'Bu xizmat vaqtincha o‘chirilgan.', show_alert: true });
    }
    await ctx.answerCallbackQuery();
    const packageId = Number(ctx.match[1]);
    const res = await tpCall('donat.list');
    const games = (res.games as TpDonatGame[]) || [];
    let title = `Paket #${packageId}`;
    let basePrice = 0;
    for (const g of games) {
      const p = g.packages.find((x) => x.id === packageId);
      if (p) {
        title = `${g.name} — ${p.name}`;
        basePrice = p.price;
        break;
      }
    }
    const sellPrice = calculateSellPrice(basePrice, config.markups.donat).sellPrice;
    setSession(ctx.from.id, { flow: 'donat_player', packageId, title, sellPrice });
    return ctx.editMessageText(
      `${emo(config, 'game')} <b>${escapeHtml(title)}</b> — <b>${formatUzs(sellPrice)}</b>\n\n` +
        cardBlock(config, 'user', 'O‘yinchi ID', 'Faqat raqamlar, 4–20 xona:'),
      { parse_mode: 'HTML', reply_markup: new InlineKeyboard().text('⬅️ Bekor qilish', 'menu:home') }
    );
  });

  bot.callbackQuery('menu:number', async (ctx) => {
    const config = getPartnerConfig();
    if (config.maintenanceMode || !isProductEnabled(config, 'number')) {
      return ctx.answerCallbackQuery({ text: 'Bu xizmat vaqtincha o‘chirilgan.', show_alert: true });
    }
    await ctx.answerCallbackQuery();
    const res = await tpCall('number.list');
    if (!res.ok || !Array.isArray(res.countries)) {
      return ctx.editMessageText(`${emo(config, 'fail')} Davlatlar ro‘yxatini yuklab bo‘lmadi.`, { parse_mode: 'HTML' });
    }
    const kb = new InlineKeyboard();
    for (const c of res.countries as TpNumberCountry[]) {
      const sell = calculateSellPrice(c.price, config.markups.number).sellPrice;
      kb.text(`${c.name} (${c.available} ta) — ${formatUzs(sell)}`, `num:buy:${c.code}`).row();
    }
    kb.text('⬅️ Orqaga', 'menu:home');
    return ctx.editMessageText(
      `${emo(config, 'phone')} <b>Telegram Akkaunt (Nomer)</b>\n\n` +
        cardBlock(config, 'warn', 'Muhim', 'Kod olish uchun <b>Nicegram, iMe yoki Plus Messenger</b> ilovasidan foydalaning.') +
        `\n\nDavlatni tanlang:`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  });

  bot.callbackQuery(/^num:buy:([A-Z]{2,4})$/, async (ctx) => {
    const config = getPartnerConfig();
    if (config.maintenanceMode || !isProductEnabled(config, 'number')) {
      return ctx.answerCallbackQuery({ text: 'Bu xizmat vaqtincha o‘chirilgan.', show_alert: true });
    }
    await ctx.answerCallbackQuery({ text: 'Raqam olinmoqda...' });
    const country = ctx.match[1];
    const purchase = await executeStorePurchase({
      product: 'number',
      params: { country },
      customerTelegramId: ctx.from.id,
      customerName: ctx.from.username || ctx.from.first_name,
    });
    if (!purchase.ok || !purchase.order) {
      const g = mapTpErrorToUzbek(purchase.error || 'server_error', purchase.message, purchase.extra);
      return ctx.editMessageText(`${emo(config, 'fail')} <b>${escapeHtml(g.title)}</b>\n${escapeHtml(g.description)}`, {
        parse_mode: 'HTML',
        reply_markup: new InlineKeyboard().text('⬅️ Orqaga', 'menu:number'),
      });
    }
    logBotActivity({
      telegramId: ctx.from.id,
      username: ctx.from.username || ctx.from.first_name,
      command: 'number.buy',
      summary: `${purchase.order.title} (${purchase.order.phone})`,
    });
    if (ctx.chat) {
      maybeNotifyOrderUpdate(bot, ctx.chat.id, purchase.order, purchase.sellPrice || purchase.order.price);
    }
    const kb = new InlineKeyboard()
      .text('🔑 Kirish kodini olish', `num:code:${purchase.order.id}`)
      .row()
      .text('🏠 Bosh menyu', 'menu:home');
    return ctx.editMessageText(
      `${emo(config, 'ok')} <b>Raqam berildi!</b>\n\n${formatOrderSummaryUz(purchase.order, purchase.sellPrice || purchase.order.price)}`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  });

  bot.callbackQuery(/^num:code:(\d+)$/, async (ctx) => {
    const orderId = Number(ctx.match[1]);
    const res = await tpCall('number.code', { order_id: orderId });
    if (!res.ok) {
      const g = mapTpErrorToUzbek(String(res.error || ''), String(res.message || ''));
      return ctx.answerCallbackQuery({ text: g.title, show_alert: true });
    }
    await ctx.answerCallbackQuery({ text: 'Kod topildi!' });
    const code = String(res.code || '');
    const password = res.password ? `\n🔐 2FA Parol: <code>${escapeHtml(String(res.password))}</code>` : '';
    return ctx.reply(`${emo(getPartnerConfig(), 'key')} <b>Buyurtma #W${orderId} kodi:</b> <code>${escapeHtml(code)}</code>${password}`, {
      parse_mode: 'HTML',
    });
  });

  bot.callbackQuery('menu:orders', async (ctx) => {
    await ctx.answerCallbackQuery();
    const orders = getLocalOrders({ customerTelegramId: ctx.from.id }).slice(0, 6);
    const kb = new InlineKeyboard().text('⬅️ Orqaga', 'menu:home');
    if (orders.length === 0) {
      return ctx.editMessageText('📦 Sizda hali buyurtmalar mavjud emas.', { reply_markup: kb });
    }
    const text = orders
      .map((o) => `• <b>#${escapeHtml(o.number)}</b> — ${escapeHtml(o.title)} (${escapeHtml(o.status)}) · ${formatUzs(o.sellPrice)}`)
      .join('\n');
    return ctx.editMessageText(
      `${emo(getPartnerConfig(), 'orders')} <b>So‘nggi buyurtmalaringiz</b>\n\n<blockquote expandable>\n${text}\n</blockquote>`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  });

  bot.callbackQuery(/^rent:connect:(\d+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const orderId = Number(ctx.match[1]);
    setSession(ctx.from.id, { flow: 'rent_connect', orderId });
    await ctx.reply(
      `${emo(getPartnerConfig(), 'link')} <b>Fragment ulash (Buyurtma #W${orderId})</b>\n\nfragment.com → Connect TON → Copy Link orqali olingan <code>tc://...</code> havolani yuboring:`,
      { parse_mode: 'HTML' }
    );
  });

  bot.on('message:text', async (ctx) => {
    const userId = ctx.from?.id;
    if (!userId) return;
    const text = ctx.message.text.trim();
    const config = getPartnerConfig();

    // Handle admin-defined dynamic bot commands (e.g. /aksiya)
    if (text.startsWith('/')) {
      const cmdToken = text.split(/\s+/)[0].split('@')[0].toLowerCase();
      const customCmd = (config.customBotCommands || []).find(
        (c) => c.enabled && c.command.toLowerCase() === cmdToken
      );
      if (customCmd) {
        logBotActivity({
          telegramId: userId,
          username: ctx.from?.username || ctx.from?.first_name || 'user',
          command: customCmd.command,
          summary: 'Maxsus buyruq bajarildi',
        });
        return ctx.reply(escapeHtml(customCmd.replyText), { parse_mode: 'HTML' });
      }
    }

    // Any slash-command message cancels an in-progress conversation step
    if (text.startsWith('/')) {
      clearSession(userId);
      return;
    }

    const session = getSession(userId);
    if (!session) return;

    if (config.maintenanceMode) {
      clearSession(userId);
      return ctx.reply(`🛠️ ${config.maintenanceMessage}`);
    }

    if (session.flow === 'stars_amount') {
      const amount = Number(text);
      if (!Number.isInteger(amount) || amount < config.starsMin || amount > config.starsMax) {
        return ctx.reply(`${emo(config, 'warn')} Miqdor ${config.starsMin} dan ${config.starsMax} gacha butun son bo‘lishi kerak.`, { parse_mode: 'HTML' });
      }
      setSession(userId, { flow: 'stars_username', amount });
      return ctx.reply(
        `${emo(config, 'star')} <b>${amount} Stars</b>\n\n` +
          cardBlock(config, 'user', 'Qabul qiluvchi', 'Telegram username yuboring (masalan: <code>@durov</code>):'),
        { parse_mode: 'HTML' }
      );
    }

    if (session.flow === 'stars_username') {
      const username = normalizeTelegramUsername(text);
      if (!username) {
        return ctx.reply(`${emo(config, 'warn')} Username noto‘g‘ri. Masalan: @durov yoki durov`, { parse_mode: 'HTML' });
      }
      clearSession(userId);
      const waitMsg = await ctx.reply(`${emo(config, 'wait')} Buyurtma yuborilmoqda...`, { parse_mode: 'HTML' });
      const res = await executeStorePurchase({
        product: 'stars',
        params: { username, amount: session.amount },
        customerTelegramId: userId,
        customerName: ctx.from?.username || ctx.from?.first_name,
      });
      if (!res.ok || !res.order) {
        const g = mapTpErrorToUzbek(res.error || 'server_error', res.message, res.extra);
        return ctx.api.editMessageText(
          ctx.chat.id,
          waitMsg.message_id,
          `${emo(config, 'fail')} <b>${escapeHtml(g.title)}</b>\n${escapeHtml(g.description)}`,
          { parse_mode: 'HTML' }
        );
      }
      logBotActivity({
        telegramId: userId,
        username: ctx.from?.username || 'user',
        command: 'stars.buy',
        summary: `${res.order.title} -> @${username}`,
      });
      await ctx.api.editMessageText(
        ctx.chat.id,
        waitMsg.message_id,
        `${emo(config, 'ok')} <b>Buyurtma qabul qilindi!</b>\n\n${formatOrderSummaryUz(res.order, res.sellPrice || res.order.price)}`,
        { parse_mode: 'HTML' }
      );
      maybeNotifyOrderUpdate(bot, ctx.chat.id, res.order, res.sellPrice || res.order.price);
      return;
    }

    if (session.flow === 'post_stars_amount') {
      const amount = Number(text);
      if (!Number.isInteger(amount) || amount < 1 || amount > 100000) {
        return ctx.reply(`${emo(config, 'warn')} Miqdor 1 dan 100 000 gacha butun son bo‘lishi kerak.`, { parse_mode: 'HTML' });
      }
      setSession(userId, { flow: 'post_stars_link', amount });
      return ctx.reply(
        `${emo(config, 'mega')} <b>${amount} Stars (post)</b>\n\n` +
          cardBlock(config, 'link', 'Post havolasi', 'Masalan: <code>https://t.me/kanal/123</code>'),
        { parse_mode: 'HTML' }
      );
    }

    if (session.flow === 'post_stars_link') {
      const post = normalizePostLink(text);
      if (!post) return ctx.reply(`${emo(config, 'warn')} Post havolasi noto‘g‘ri. Masalan: https://t.me/durov/123`, { parse_mode: 'HTML' });
      clearSession(userId);
      const res = await executeStorePurchase({
        product: 'post_stars',
        params: { post, amount: session.amount },
        customerTelegramId: userId,
        customerName: ctx.from?.username || ctx.from?.first_name,
      });
      if (!res.ok || !res.order) {
        const g = mapTpErrorToUzbek(res.error || 'server_error', res.message, res.extra);
        return ctx.reply(`${emo(config, 'fail')} <b>${escapeHtml(g.title)}</b>\n${escapeHtml(g.description)}`, { parse_mode: 'HTML' });
      }
      await ctx.reply(
        `${emo(config, 'ok')} <b>Bajarildi!</b>\n\n${formatOrderSummaryUz(res.order, res.sellPrice || res.order.price)}`,
        { parse_mode: 'HTML' }
      );
      maybeNotifyOrderUpdate(bot, ctx.chat.id, res.order, res.sellPrice || res.order.price);
      return;
    }

    if (session.flow === 'premium_username') {
      const username = normalizeTelegramUsername(text);
      if (!username) return ctx.reply(`${emo(config, 'warn')} Username noto‘g‘ri.`, { parse_mode: 'HTML' });
      clearSession(userId);
      const waitMsg = await ctx.reply(`${emo(config, 'wait')} Premium obuna yuborilmoqda...`, { parse_mode: 'HTML' });
      const res = await executeStorePurchase({
        product: 'premium',
        params: { username, months: session.months },
        customerTelegramId: userId,
        customerName: ctx.from?.username || ctx.from?.first_name,
      });
      if (!res.ok || !res.order) {
        const g = mapTpErrorToUzbek(res.error || 'server_error', res.message, res.extra);
        return ctx.api.editMessageText(
          ctx.chat.id,
          waitMsg.message_id,
          `${emo(config, 'fail')} <b>${escapeHtml(g.title)}</b>\n${escapeHtml(g.description)}`,
          { parse_mode: 'HTML' }
        );
      }
      await ctx.api.editMessageText(
        ctx.chat.id,
        waitMsg.message_id,
        `${emo(config, 'ok')} <b>Premium yuborildi!</b>\n\n${formatOrderSummaryUz(res.order, res.sellPrice || res.order.price)}`,
        { parse_mode: 'HTML' }
      );
      maybeNotifyOrderUpdate(bot, ctx.chat.id, res.order, res.sellPrice || res.order.price);
      return;
    }

    if (session.flow === 'gift_username') {
      const username = normalizeTelegramUsername(text);
      if (!username) return ctx.reply(`${emo(config, 'warn')} Username noto‘g‘ri.`, { parse_mode: 'HTML' });
      setSession(userId, {
        flow: 'gift_comment',
        giftId: session.giftId,
        giftName: session.giftName,
        sellPrice: session.sellPrice,
        username,
      });
      return ctx.reply(
        `${emo(config, 'pencil')} <b>Giftga izoh</b>\n\n<blockquote>Izoh yozing (izohsiz yuborish uchun "-" yozing, maks. 200 belgi):</blockquote>`,
        { parse_mode: 'HTML' }
      );
    }

    if (session.flow === 'gift_comment') {
      const comment = text === '-' ? '' : text;
      const check = validateGiftComment(comment);
      if (!check.valid) return ctx.reply(`${emo(config, 'warn')} Izoh 200 belgidan oshmasligi kerak.`, { parse_mode: 'HTML' });
      clearSession(userId);
      const res = await executeStorePurchase({
        product: 'gift',
        params: { gift_id: session.giftId, username: session.username, comment: check.cleaned },
        customerTelegramId: userId,
        customerName: ctx.from?.username || ctx.from?.first_name,
      });
      if (!res.ok || !res.order) {
        const g = mapTpErrorToUzbek(res.error || 'server_error', res.message, res.extra);
        return ctx.reply(`${emo(config, 'fail')} <b>${escapeHtml(g.title)}</b>\n${escapeHtml(g.description)}`, { parse_mode: 'HTML' });
      }
      await ctx.reply(
        `${emo(config, 'gift')} <b>Gift yuborildi!</b>\n\n${formatOrderSummaryUz(res.order, res.sellPrice || res.order.price)}`,
        { parse_mode: 'HTML' }
      );
      maybeNotifyOrderUpdate(bot, ctx.chat.id, res.order, res.sellPrice || res.order.price);
      return;
    }

    if (session.flow === 'donat_player') {
      const playerId = validatePlayerId(text);
      if (!playerId) return ctx.reply(`${emo(config, 'warn')} Player ID faqat raqamlardan iborat bo‘lishi kerak (4–20 xona).`, { parse_mode: 'HTML' });
      clearSession(userId);
      const res = await executeStorePurchase({
        product: 'donat',
        params: { package_id: session.packageId, player_id: playerId },
        customerTelegramId: userId,
        customerName: ctx.from?.username || ctx.from?.first_name,
      });
      if (!res.ok || !res.order) {
        const g = mapTpErrorToUzbek(res.error || 'server_error', res.message, res.extra);
        return ctx.reply(`${emo(config, 'fail')} <b>${escapeHtml(g.title)}</b>\n${escapeHtml(g.description)}`, { parse_mode: 'HTML' });
      }
      await ctx.reply(
        `${emo(config, 'game')} <b>Buyurtma qabul qilindi!</b>\n\n${formatOrderSummaryUz(res.order, res.sellPrice || res.order.price)}`,
        { parse_mode: 'HTML' }
      );
      maybeNotifyOrderUpdate(bot, ctx.chat.id, res.order, res.sellPrice || res.order.price);
      return;
    }

    if (session.flow === 'rent_connect') {
      const link = validateTonConnectLink(text);
      if (!link) return ctx.reply(`${emo(config, 'warn')} Havola tc:// bilan boshlanishi kerak.`, { parse_mode: 'HTML' });
      clearSession(userId);
      const res = await tpCall('rent.connect', { order_id: session.orderId, link });
      if (!res.ok) {
        const g = mapTpErrorToUzbek(String(res.error || ''), String(res.message || ''));
        return ctx.reply(`${emo(config, 'fail')} <b>${escapeHtml(g.title)}</b>\n${escapeHtml(g.description)}`, { parse_mode: 'HTML' });
      }
      return ctx.reply(`${emo(config, 'ok')} Buyurtma #W${session.orderId} Fragment akkauntiga muvaffaqiyatli ulandi!`, { parse_mode: 'HTML' });
    }
  });
}

export async function initializeTelegramBot(): Promise<BotStatusInfo> {
  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const config = getPartnerConfig();
  if (!token || token.length < 20) {
    botRunning = false;
    activeMode = 'simulator';
    return getBotStatus();
  }

  if (botInstance) {
    return getBotStatus();
  }

  if (config.botMode === 'inactive') {
    botRunning = false;
    activeMode = 'simulator';
    return getBotStatus();
  }

  try {
    const bot = new Bot(token);
    attachBotHandlers(bot);

    const me = await bot.api.getMe();
    botUsernameCache = me.username || config.botUsername;
    const customCommands = (config.customBotCommands || [])
      .filter((c) => c.enabled)
      .slice(0, 20)
      .map((c) => ({
        command: c.command.replace(/^\//, ''),
        description: c.description.slice(0, 80),
      }));
    await bot.api.setMyCommands([
      { command: 'start', description: 'Asosiy menyu va WebApp do‘kon' },
      { command: 'narx', description: 'Narxlar tablosi' },
      { command: 'balance', description: 'Hamkor balansini tekshirish' },
      { command: 'orders', description: 'So‘nggi buyurtmalar' },
      { command: 'cancel', description: 'Jarayonni bekor qilish' },
      { command: 'help', description: 'Yordam va kirish ko‘rsatmalari' },
      ...customCommands,
    ]);

    const appUrl = getWebAppUrl();
    if (config.botMode === 'webhook' && appUrl) {
      const webhookUrl = `${appUrl.replace(/\/+$/, '')}/api/telegram/webhook`;
      const secret = (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim() || undefined;
      await bot.api.setWebhook(webhookUrl, { secret_token: secret });
      activeMode = 'webhook';
      botRunning = true;
    } else {
      await bot.api.deleteWebhook({ drop_pending_updates: false }).catch(() => {});
      void bot
        .start({
          onStart: () => {
            botRunning = true;
          },
        })
        .catch((err) => {
          botRunning = false;
          botLastError = err instanceof Error ? err.message : 'Polling xatosi';
        });
      activeMode = 'polling';
      botRunning = true;
    }

    botInstance = bot;
    botLastError = null;
  } catch (err) {
    botLastError = err instanceof Error ? err.message : 'Bot ishga tushishida xatolik';
    botRunning = false;
  }

  return getBotStatus();
}

export async function restartTelegramBot(): Promise<BotStatusInfo> {
  if (botInstance) {
    try {
      await botInstance.stop();
    } catch {
      // Ignore stop error if webhook mode
    }
    botInstance = null;
  }
  botRunning = false;
  botLastError = null;
  return initializeTelegramBot();
}

export async function handleTelegramWebhookRequest(req: Request, res: Response): Promise<void> {
  if (!botInstance) {
    res.status(503).json({ ok: false, error: 'bot_not_configured' });
    return;
  }
  const secret = (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
  if (secret) {
    const headerSecret = req.header('X-Telegram-Bot-Api-Secret-Token');
    if (headerSecret !== secret) {
      res.status(403).json({ ok: false, error: 'invalid_webhook_secret' });
      return;
    }
  }
  const handler = webhookCallback(botInstance, 'express');
  await handler(req, res);
}

export function getBotStatus(): BotStatusInfo {
  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const config = getPartnerConfig();
  const appUrl = getWebAppUrl();
  const customEnabledCount = (config.customBotCommands || []).filter((c) => c.enabled).length;
  return {
    configured: token.length >= 20,
    running: botRunning,
    mode: token.length >= 20 && config.botMode !== 'inactive' ? activeMode : 'simulator',
    botUsername: botUsernameCache || config.botUsername || null,
    webhookUrl: appUrl ? `${appUrl.replace(/\/+$/, '')}/api/telegram/webhook` : null,
    lastError: botLastError,
    commandsCount: 5 + customEnabledCount,
  };
}

/**
 * Allows the Partner Console in the WebApp to test bot commands interactively
 * even before a real TELEGRAM_BOT_TOKEN is added to Secrets.
 */
export async function simulateBotCommand(command: string): Promise<{
  replyText: string;
  buttons: Array<{ label: string; callback: string }>;
}> {
  const config = getPartnerConfig();
  const trimmed = command.trim();
  const lower = trimmed.toLowerCase();

  if (config.maintenanceMode) {
    return {
      replyText: `🛠️ ${config.storeName}\n\n${config.maintenanceMessage}`,
      buttons: [{ label: '🔄 Qayta tekshirish', callback: '/start' }],
    };
  }

  // Dynamic admin custom commands
  const matchedCustom = (config.customBotCommands || []).find(
    (c) => c.enabled && c.command.toLowerCase() === lower
  );
  if (matchedCustom) {
    logBotActivity({
      telegramId: 99001,
      username: 'preview_user',
      command: matchedCustom.command,
      summary: 'Maxsus buyruq sinovi',
    });
    return {
      replyText: matchedCustom.replyText,
      buttons: [{ label: '🏠 Bosh menyu', callback: '/start' }],
    };
  }

  if (lower === '/start' || lower === 'start') {
    logBotActivity({
      telegramId: 99001,
      username: 'preview_user',
      command: '/start',
      summary: 'Bot menyusi sinovdan o‘tkazildi',
    });
    const buttons: Array<{ label: string; callback: string }> = [];
    if (config.botShowWebAppButton) {
      buttons.push({ label: '🛍 WebApp Do‘konni ochish', callback: 'webapp' });
    }
    if (isProductEnabled(config, 'stars')) buttons.push({ label: '⭐ Stars olish', callback: '/stars' });
    if (isProductEnabled(config, 'premium')) buttons.push({ label: '💎 Telegram Premium', callback: '/premium' });
    if (isProductEnabled(config, 'gift')) buttons.push({ label: '🎁 Giftlar', callback: '/gifts' });
    if (isProductEnabled(config, 'number')) buttons.push({ label: '📱 TG Nomer', callback: '/numbers' });

    return {
      replyText: `${config.storeName}\n\n${config.welcomeMessage}\n\nQuyidagi bo‘limlardan birini tanlang:`,
      buttons,
    };
  }

  if (lower === '/cancel') {
    return {
      replyText: '❌ Jarayon bekor qilindi.',
      buttons: [{ label: '🏠 Bosh menyu', callback: '/start' }],
    };
  }

  if (lower === '/orders') {
    return {
      replyText: '📦 Buyurtmalaringiz WebApp do‘konidagi "Buyurtmalar" bo‘limida ko‘rinadi.',
      buttons: [{ label: '🏠 Bosh menyu', callback: '/start' }],
    };
  }

  if (lower === '/balance') {
    const res = await tpCall('balance');
    return {
      replyText: res.ok
        ? `💰 Hamkor API balansi: ${formatUzs(Number(res.balance || 0))}`
        : `❌ Balans xatosi: ${String(res.message || res.error)}`,
      buttons: [{ label: '🔄 Yangilash', callback: '/balance' }],
    };
  }

  if (lower === '/stars') {
    if (!isProductEnabled(config, 'stars')) {
      return {
        replyText: '⚠️ Stars bo‘limi admin paneldan vaqtincha o‘chirilgan.',
        buttons: [{ label: '🏠 Bosh menyu', callback: '/start' }],
      };
    }
    const sampleA = config.starsPresets[0] || 500;
    const sampleB = config.starsPresets[1] || 1000;
    const qa = calculateSellPrice(sampleA * 280, config.markups.stars).sellPrice;
    const qb = calculateSellPrice(sampleB * 280, config.markups.stars).sellPrice;
    return {
      replyText: `⭐ Telegram Stars (Profilga)\n\nJoriy sotuv narxlari:\n• ${sampleA} Stars — ${formatUzs(qa)}\n• ${sampleB} Stars — ${formatUzs(qb)}\n\nMiqdor (${config.starsMin}–${config.starsMax}) va @username yuboring.`,
      buttons: [
        { label: `⭐ ${sampleA} Stars`, callback: '/stars' },
        { label: '🏠 Bosh menyu', callback: '/start' },
      ],
    };
  }

  if (lower === '/premium') {
    if (!isProductEnabled(config, 'premium')) {
      return {
        replyText: '⚠️ Premium bo‘limi admin paneldan vaqtincha o‘chirilgan.',
        buttons: [{ label: '🏠 Bosh menyu', callback: '/start' }],
      };
    }
    const res = await tpCall('premium.list');
    const pkgs = (res.packages as Array<{ title: string; price: number }> | undefined) || [];
    const lines = pkgs
      .map((p) => `• ${p.title} — ${formatUzs(calculateSellPrice(p.price, config.markups.premium).sellPrice)}`)
      .join('\n');
    return {
      replyText: `💎 Telegram Premium paketlari:\n\n${lines}`,
      buttons: [{ label: '🏠 Bosh menyu', callback: '/start' }],
    };
  }

  if (lower === '/gifts') {
    if (!isProductEnabled(config, 'gift')) {
      return {
        replyText: '⚠️ Giftlar bo‘limi admin paneldan vaqtincha o‘chirilgan.',
        buttons: [{ label: '🏠 Bosh menyu', callback: '/start' }],
      };
    }
    const res = await tpCall('gift.list');
    const gifts = (res.gifts as TpGiftItem[] | undefined) || [];
    const lines = gifts
      .slice(0, 5)
      .map((g) => `${g.emoji} ${g.name} — ${formatUzs(calculateSellPrice(g.price, config.markups.gift).sellPrice)}`)
      .join('\n');
    return {
      replyText: `🎁 Telegram Giftlar:\n\n${lines}`,
      buttons: [{ label: '🏠 Bosh menyu', callback: '/start' }],
    };
  }

  if (lower === '/numbers') {
    if (!isProductEnabled(config, 'number')) {
      return {
        replyText: '⚠️ TG Nomer bo‘limi admin paneldan vaqtincha o‘chirilgan.',
        buttons: [{ label: '🏠 Bosh menyu', callback: '/start' }],
      };
    }
    const res = await tpCall('number.list');
    const countries = (res.countries as TpNumberCountry[] | undefined) || [];
    const lines = countries
      .map((c) => `• ${c.name} (${c.available} ta) — ${formatUzs(calculateSellPrice(c.price, config.markups.number).sellPrice)}`)
      .join('\n');
    return {
      replyText: `📱 TG Nomerlar (Nicegram / iMe / Plus):\n\n${lines}`,
      buttons: [{ label: '🏠 Bosh menyu', callback: '/start' }],
    };
  }

  const customHints = (config.customBotCommands || [])
    .filter((c) => c.enabled)
    .map((c) => c.command)
    .join(', ');

  return {
    replyText:
      `Buyruq: "${trimmed}"\n\nMavjud buyruqlar: /start, /balance, /orders, /cancel, /stars, /premium, /gifts, /numbers` +
      (customHints ? `, ${customHints}` : ''),
    buttons: [{ label: '🏠 Bosh menyu', callback: '/start' }],
  };
}
