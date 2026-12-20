import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PARTNER_CONFIG } from '../shared/pricing.ts';
import { emo, priceBoardCard, progressBar, welcomeCard } from './botUi.ts';
import { isStrictAdmin } from './botAdmin.ts';

test('emo falls back to plain emoji and renders tg-emoji when mapped', () => {
  assert.equal(emo(DEFAULT_PARTNER_CONFIG, 'star'), '⭐');
  const cfg = { ...DEFAULT_PARTNER_CONFIG, botEmojis: { star: '5368324170671202286' } };
  assert.equal(emo(cfg, 'star'), '<tg-emoji emoji-id="5368324170671202286">⭐</tg-emoji>');
  const bad = { ...DEFAULT_PARTNER_CONFIG, botEmojis: { star: '"><b>' } };
  assert.equal(emo(bad, 'star'), '⭐');
});

test('cards render', () => {
  assert.equal(progressBar(0.5), '▰▰▰▰▰▱▱▱▱▱');
  assert.match(welcomeCard(DEFAULT_PARTNER_CONFIG, 6), /<blockquote>/);
  assert.match(priceBoardCard(DEFAULT_PARTNER_CONFIG, [{ title: '3 oy', price: 100000 }], new Date()), /3 oy/);
});

test('admin check is strict when no ids configured', () => {
  delete process.env.BOT_ADMIN_IDS;
  delete process.env.ADMIN_TELEGRAM_IDS;
  assert.equal(isStrictAdmin(1), false);
  process.env.BOT_ADMIN_IDS = '1, 2';
  assert.equal(isStrictAdmin(2), true);
  assert.equal(isStrictAdmin(3), false);
});
