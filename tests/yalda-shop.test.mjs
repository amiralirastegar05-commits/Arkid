import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const css = await readFile(new URL('../arcade-yalda.css', import.meta.url), 'utf8');
const yalda = await readFile(new URL('../arcade-yalda.js', import.meta.url), 'utf8');
const sw = await readFile(new URL('../sw.js', import.meta.url), 'utf8');

const priceAt = html.indexOf('function auPrice(item)');
const dealSource = html.slice(html.indexOf('let auYaldaCache = null;'), html.indexOf('\n', priceAt));

const SHOP = [];
for (let i = 0; i < 12; i++) SHOP.push({ id: 'item-' + i, name: 'وسیلهٔ ' + i, cat: 'frames', kind: 'frame', price: 500 + i * 250 });

function boot({ now }) {
  const fixed = new Date(now).getTime();
  class FakeDate extends Date {
    constructor(...args) { if (args.length === 0) super(fixed); else super(...args); }
    static now() { return fixed; }
  }
  const context = {
    SHOP_ITEMS: SHOP,
    /* همان سبک auRandom برنامه: مولد قطعی بر پایهٔ seed رشته‌ای */
    auRandom: (seed) => {
      let h = 2166136261;
      const text = String(seed);
      for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
      return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h ^= h >>> 13; return ((h >>> 0) % 100000) / 100000; };
    },
    auDeals: () => ({ rotating: { items: [] }, rare: { itemId: null } }),
    Date: FakeDate, Intl, Math, Number, Object, Array, JSON, String
  };
  vm.createContext(context);
  vm.runInContext(dealSource + '\nglobalThis.api = {auYaldaDeals, auYaldaPercent, auYaldaDay, auPrice, auPersianDate};', context);
  return context.api;
}

test('the rotating Yalda sale only exists inside 24 Azar – 2 Dey', () => {
  assert.equal(boot({ now: '2026-11-19T12:00:00Z' }).auYaldaDeals(), null, 'outside the window there is no sale');
  assert.equal(boot({ now: '2026-12-14T12:00:00Z' }).auYaldaDeals(), null, '23 Azar is still before the sale');
  const inside = boot({ now: '2026-12-16T12:00:00Z' });
  assert.equal(inside.auYaldaDay(), 1, '25 Azar is day index 1');
  assert.ok(inside.auYaldaDeals().items.length > 0);
  assert.ok(boot({ now: '2026-12-23T12:00:00Z' }).auYaldaDeals(), '2 Dey is still inside');
  assert.equal(boot({ now: '2026-12-24T12:00:00Z' }).auYaldaDeals(), null, '3 Dey ends the sale');
});

test('every discounted item is 50 to 70 percent off and a few items take turns each day', () => {
  for (const day of ['2026-12-15T12:00:00Z', '2026-12-18T12:00:00Z', '2026-12-23T12:00:00Z']) {
    const api = boot({ now: day });
    const deals = api.auYaldaDeals();
    assert.ok(deals.items.length >= 3 && deals.items.length <= 6, 'a handful of items per day');
    for (const item of deals.items) {
      assert.ok([50, 60, 70].includes(item.pct), 'discounts stay between 50 and 70 percent');
      assert.equal(item.price, Math.max(1, Math.round(item.base * (1 - item.pct / 100))), 'the shown price matches the discount');
      assert.equal(api.auPrice(SHOP.find(i => i.id === item.id)), item.price, 'the shop charges the discounted price');
    }
    const untouched = SHOP.find(i => !deals.items.some(d => d.id === i.id));
    assert.equal(api.auPrice(untouched), untouched.price, 'items outside today’s batch keep their price');
  }
});

test('the batches rotate: different items each day and the whole shop is covered', () => {
  const seen = new Set();
  let previous = null;
  for (let offset = 0; offset < 9; offset++) {
    const api = boot({ now: new Date(Date.UTC(2026, 11, 15 + offset, 12)).toISOString() });
    const ids = api.auYaldaDeals().items.map(i => i.id).join(',');
    if (previous !== null) assert.notEqual(ids, previous, 'today’s batch differs from yesterday’s');
    previous = ids;
    api.auYaldaDeals().items.forEach(i => seen.add(i.id));
  }
  assert.equal(seen.size, SHOP.length, 'across the nine days every shop item gets its turn');
});

test('the shop and the event card both surface the Yalda sale', () => {
  assert.match(html, /function auYaldaDeals\(\)/);
  assert.match(html, /function auPrice\(item\)\{const d=auDeals\(\);let f=.*auYaldaPercent\(item\.id\)/);
  assert.match(html, /card\.classList\.toggle\('yalda-deal',!!ypct\)/);
  assert.match(html, /au-yalda">🎉 تخفیف شب یلدا/);
  assert.match(html, /yaldaDeals:auYaldaDeals,openShop:openShop/);
  assert.match(yalda, /renderShopDeals\(\)/);
  assert.match(yalda, /id="ylShop"/);
  assert.match(css, /\.shop-item\.yalda-deal\{/);
  assert.match(css, /#yaldaModal \.yl-shop-item\{/);
});

test('the parsanoo_ai channel pays 80 points like the other channels', () => {
  assert.match(html, /channelParsanoo: 80/);
  assert.match(html, /id="channelParsanooBtn"/);
  assert.match(html, /id="channelParsanooStatus"/);
  assert.match(html, /\{ key: 'channel-parsanoo', url: 'https:\/\/eitaa\.com\/parsanoo_ai'/);
  assert.match(html, /channel-arkid-eitaa\|channel-parsanoo\)\$\//, 'the claim whitelist knows the new channel');
  assert.match(html, /<b>کانال پارسانو[^<]*<\/b><small>\+۸۰ امتیاز<\/small>/);
  assert.match(sw, /arcade-2026-11-v41/);
});

test('every inline script in index.html still parses', () => {
  const scripts = [...html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  assert.ok(scripts.length >= 3, 'the page ships its app script inline');
  scripts.forEach((code, index) => {
    assert.doesNotThrow(() => new Function(code), 'inline script #' + index + ' parses');
  });
});
