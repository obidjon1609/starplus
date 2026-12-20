import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeTelegramUsername,
  normalizePostLink,
  validatePlayerId,
  validateRequestId,
  validateTonConnectLink,
  validateGiftComment,
  formatUzs,
  buildFragmentGiftSlug,
  isValidFragmentGiftSlug,
} from './validation.ts';
import {
  applyPromoDiscount,
  calculateSellPrice,
  computeMaxPriceBuffer,
  DEFAULT_PARTNER_CONFIG,
  mapTpErrorToUzbek,
} from './pricing.ts';
import {
  clampViewportScale,
  detectCurrentSeason,
  resolveActiveSeason,
} from './seasons.ts';

test('normalizeTelegramUsername handles @, t.me URLs, and invalid usernames', () => {
  assert.equal(normalizeTelegramUsername('@durov'), 'durov');
  assert.equal(normalizeTelegramUsername('https://t.me/durov'), 'durov');
  assert.equal(normalizeTelegramUsername('t.me/my_bot_99/'), 'my_bot_99');
  assert.equal(normalizeTelegramUsername('abc'), null); // too short (<4)
  assert.equal(normalizeTelegramUsername('1234user'), null); // starts with digit
  assert.equal(normalizeTelegramUsername('bad user!'), null);
});

test('normalizePostLink accepts public and private t.me post URLs', () => {
  assert.equal(normalizePostLink('https://t.me/durov/123'), 'https://t.me/durov/123');
  assert.equal(normalizePostLink('t.me/durov/456'), 'https://t.me/durov/456');
  assert.equal(normalizePostLink('https://t.me/c/1234567890/45'), 'https://t.me/c/1234567890/45');
  assert.equal(normalizePostLink('https://t.me/durov'), null); // missing post ID
  assert.equal(normalizePostLink('https://evil.com/durov/123'), null);
});

test('validatePlayerId enforces 4-20 numeric digits', () => {
  assert.equal(validatePlayerId('5123456789'), '5123456789');
  assert.equal(validatePlayerId('123'), null);
  assert.equal(validatePlayerId('51234abc'), null);
});

test('validateRequestId and validateTonConnectLink enforce protocol rules', () => {
  assert.equal(validateRequestId('ord-10293:v1'), 'ord-10293:v1');
  assert.equal(validateRequestId('bad id with spaces'), null);
  assert.equal(validateTonConnectLink('tc://?v=2&id=4f9a1c0e7b2d'), 'tc://?v=2&id=4f9a1c0e7b2d');
  assert.equal(validateTonConnectLink('https://fragment.com'), null);
});

test('validateGiftComment enforces 200 char limit', () => {
  assert.deepEqual(validateGiftComment('Tabriklayman!'), { valid: true, cleaned: 'Tabriklayman!' });
  const tooLong = 'a'.repeat(201);
  assert.equal(validateGiftComment(tooLong).valid, false);
});

test('calculateSellPrice and applyPromoDiscount compute markup, profit, and cost floor accurately', () => {
  const res = calculateSellPrice(140000, { percent: 10, flatUzs: 2000 });
  assert.equal(res.costPrice, 140000);
  assert.equal(res.sellPrice, 156000);
  assert.equal(res.profit, 16000);
  assert.equal(computeMaxPriceBuffer(100000, 3), 103000);

  const promo = applyPromoDiscount(156000, 5, 140000);
  assert.equal(promo.discountAmount, 7800);
  assert.equal(promo.finalPrice, 148200);

  // Cost floor prevents accidental loss-making discounts on API products
  const floored = applyPromoDiscount(156000, 50, 140000);
  assert.equal(floored.finalPrice, 140000);
  assert.equal(DEFAULT_PARTNER_CONFIG.enabledProducts.stars, true);
});

test('mapTpErrorToUzbek maps critical error codes with recovery metadata', () => {
  const busy = mapTpErrorToUzbek('busy');
  assert.equal(busy.retryableSameRequestId, true);
  assert.equal(busy.refunded, false);

  const notFound = mapTpErrorToUzbek('recipient_not_found');
  assert.equal(notFound.refunded, true);

  assert.equal(formatUzs(140000), '140 000 UZS');
});

test('buildFragmentGiftSlug derives safe Fragment collectible slugs across NFT and Rent formats', () => {
  assert.equal(buildFragmentGiftSlug('astralshard', 1069), 'astralshard-1069');
  assert.equal(buildFragmentGiftSlug('Eternal Candle', 3498), 'eternalcandle-3498');
  assert.equal(buildFragmentGiftSlug('Durov’s Cap', 1), 'durovscap-1');
  assert.equal(buildFragmentGiftSlug("Khabib's Papakha", 77), 'khabibspapakha-77');
  assert.equal(buildFragmentGiftSlug('Jack-in-the-Box', 100), 'jackinthebox-100');
  assert.equal(buildFragmentGiftSlug('../etc/passwd', 1), 'etcpasswd-1');
  assert.equal(buildFragmentGiftSlug('Fragment Usernames', null), null);
  assert.equal(isValidFragmentGiftSlug('plushpepe-1001'), true);
  assert.equal(isValidFragmentGiftSlug('../plushpepe-1001'), false);
});

test('detectCurrentSeason and resolveActiveSeason map months and preferences accurately', () => {
  assert.equal(detectCurrentSeason(new Date('2026-12-07T12:00:00Z')), 'qish');
  assert.equal(detectCurrentSeason(new Date('2026-01-15T12:00:00Z')), 'qish');
  assert.equal(detectCurrentSeason(new Date('2026-04-10T12:00:00Z')), 'bahor');
  assert.equal(detectCurrentSeason(new Date('2026-07-20T12:00:00Z')), 'yoz');
  assert.equal(detectCurrentSeason(new Date('2026-10-05T12:00:00Z')), 'kuz');

  assert.equal(resolveActiveSeason('auto', new Date('2026-12-07T12:00:00Z')).key, 'qish');
  assert.equal(resolveActiveSeason('bahor', new Date('2026-12-07T12:00:00Z')).key, 'bahor');
  assert.equal(clampViewportScale(320), 'mobile-sm');
  assert.equal(clampViewportScale(390), 'mobile');
  assert.equal(clampViewportScale(820), 'tablet');
  assert.equal(clampViewportScale(1440), 'desktop');
});


