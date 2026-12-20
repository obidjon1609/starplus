import test from 'node:test';
import assert from 'node:assert/strict';
import { executeSandboxAction } from './sandboxProvider.ts';

test('sandbox stars.buy enforces request_id idempotency and duplicate_request protection', () => {
  const reqId = 'test-stars-idem-1';
  const first = executeSandboxAction('stars.buy', {
    username: '@durov',
    amount: 100,
    request_id: reqId,
  });
  assert.equal(first.ok, true);
  const firstOrder = first.order as { id: number; status: string; price: number };
  assert.equal(firstOrder.status, 'completed');
  assert.equal(firstOrder.price, 28000);

  // Same request_id + same params returns duplicate: true without double charging
  const repeat = executeSandboxAction('stars.buy', {
    username: 'durov',
    amount: 100,
    request_id: reqId,
  });
  assert.equal(repeat.ok, true);
  assert.equal(repeat.duplicate, true);
  assert.equal(repeat.balance, first.balance);

  // Same request_id + DIFFERENT params returns duplicate_request error
  const mismatch = executeSandboxAction('stars.buy', {
    username: 'durov',
    amount: 200,
    request_id: reqId,
  });
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.error, 'duplicate_request');
});

test('sandbox max_price protection blocks purchase when price exceeds limit', () => {
  const res = executeSandboxAction('stars.buy', {
    username: 'durov',
    amount: 500,
    max_price: 1000,
    request_id: 'test-maxprice-1',
  });
  assert.equal(res.ok, false);
  assert.equal(res.error, 'price_changed');
  assert.equal(res.price, 140000);
});

test('sandbox number.buy and number.code lifecycle works', () => {
  const buy = executeSandboxAction('number.buy', {
    country: 'US',
    request_id: 'test-num-1',
  });
  assert.equal(buy.ok, true);
  const ord = buy.order as { id: number; phone: string };
  assert.ok(ord.phone.startsWith('+1202'));

  const code1 = executeSandboxAction('number.code', { order_id: ord.id });
  assert.equal(code1.ok, false);
  assert.equal(code1.error, 'code_not_ready');

  const code2 = executeSandboxAction('number.code', { order_id: ord.id });
  assert.equal(code2.ok, true);
  assert.ok(typeof code2.code === 'string' && code2.code.length === 5);
});

test('sandbox rent.connect validates tc:// link on active rental', () => {
  const bad = executeSandboxAction('rent.connect', {
    order_id: 1541,
    link: 'https://fragment.com/invalid',
  });
  assert.equal(bad.ok, false);
  assert.equal(bad.error, 'invalid_link');

  const good = executeSandboxAction('rent.connect', {
    order_id: 1541,
    link: 'tc://?v=2&id=4f9a1c0e7b2d',
  });
  assert.equal(good.ok, true);
  assert.equal((good.order as { connected: boolean }).connected, true);
});

test('sandbox nft.collections and nft.list expose full Telegram NFT gift catalog with filtering & pagination', () => {
  const colsRes = executeSandboxAction('nft.collections');
  assert.equal(colsRes.ok, true);
  const collections = colsRes.collections as Array<{ id: string; name: string; count: number }>;
  assert.ok(collections.length >= 120, `Expected >=120 NFT collections, got ${collections.length}`);

  const expectedCollections = [
    'Plush Pepes',
    'Durov’s Caps',
    'Heart Lockets',
    'Astral Shards',
    'Khabib’s Papakhas',
    'Snoop Doggs',
    'Loot Bags',
    'Nail Bracelets',
    'Heroic Helmets',
    'Xmas Stockings',
  ];
  for (const name of expectedCollections) {
    assert.ok(
      collections.some((c) => c.name === name),
      `Missing Telegram NFT collection: ${name}`
    );
  }

  const page1 = executeSandboxAction('nft.list', { page: 1, limit: 24, sort: 'name_asc' });
  assert.equal(page1.ok, true);
  assert.equal((page1.items as unknown[]).length, 24);
  assert.ok((page1.pages as number) >= 5);

  const astralFilter = executeSandboxAction('nft.list', { collection: 'astralshard' });
  assert.equal(astralFilter.ok, true);
  const astralItems = astralFilter.items as Array<{ collection_id: string; name: string }>;
  assert.ok(astralItems.length >= 1);
  assert.ok(astralItems.every((i) => i.collection_id === 'astralshard'));

  const searchRes = executeSandboxAction('nft.list', { search: 'Papakha' });
  assert.equal(searchRes.ok, true);
  assert.ok((searchRes.items as Array<{ collection: string }>).some((i) => i.collection.includes('Papakha')));
});

test('sandbox nft.buy purchases high-value Telegram NFT collectible and marks it sold', () => {
  const buy = executeSandboxAction('nft.buy', {
    id: 'astralshard-714',
    recipient: '@durov',
    request_id: 'test-nft-buy-1',
  });
  assert.equal(buy.ok, true);
  const order = buy.order as { product: string; status: string; title: string };
  assert.equal(order.product, 'nft');
  assert.equal(order.title, 'Astral Shard #714');

  const secondCheck = executeSandboxAction('nft.item', { id: 'astralshard-714' });
  assert.equal(secondCheck.ok, true);
  assert.equal((secondCheck.item as { available: boolean }).available, false);
});

test('sandbox rent.collections and rent.list expose all Telegram NFT collections with filtering & pagination', () => {
  const rentCols = executeSandboxAction('rent.collections', { category: 'gift' });
  assert.equal(rentCols.ok, true);
  const cols = rentCols.collections as Array<{ id: string; name: string; count: number }>;
  assert.ok(cols.length >= 120, `Expected >=120 Rent NFT collections, got ${cols.length}`);
  assert.ok(cols.some((c) => c.name === 'Plush Pepe'));
  assert.ok(cols.some((c) => c.name === 'Durov’s Glasses'));

  const page1 = executeSandboxAction('rent.list', { category: 'gift', page: 1, limit: 24, sort: 'price_asc' });
  assert.equal(page1.ok, true);
  assert.equal((page1.items as unknown[]).length, 24);
  assert.ok((page1.pages as number) >= 5);

  const filtered = executeSandboxAction('rent.list', { category: 'gift', collection: 'Plush Pepe' });
  assert.equal(filtered.ok, true);
  assert.ok((filtered.items as Array<{ collection_id: string }>).every((x) => x.collection_id === 'Plush Pepe'));
});


