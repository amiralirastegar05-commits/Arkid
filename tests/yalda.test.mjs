import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../arcade-yalda.js', import.meta.url), 'utf8');
const css = await readFile(new URL('../arcade-yalda.css', import.meta.url), 'utf8');
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const sw = await readFile(new URL('../sw.js', import.meta.url), 'utf8');

function keyOf(iso) {
  const d = new Date(iso);
  return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
}

function storage(seed = {}) {
  const map = new Map(Object.entries(seed).map(([k, v]) => [k, JSON.stringify(v)]));
  return {
    map,
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: key => { map.delete(key); }
  };
}

/* ماژول را در یک زمینهٔ ساختگی اجرا می‌کند و API عمومی را برمی‌گرداند */
function boot({search = '', now = '2026-12-16T12:00:00Z', seed = {}} = {}) {
  const ls = storage(seed);
  const fixed = new Date(now).getTime();
  class FakeDate extends Date {
    constructor(...args) { if (args.length === 0) super(fixed); else super(...args); }
    static now() { return fixed; }
  }
  const root = { dataset: { theme: 'gold' }, classList: { add() {}, remove() {}, toggle() {} } };
  const document = {
    readyState: 'loading',
    documentElement: root,
    body: { classList: { add() {}, remove() {}, toggle() {} }, appendChild() {} },
    addEventListener() {},
    getElementById() { return null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    createElement() { return { style: { setProperty() {} }, setAttribute() {}, appendChild() {}, addEventListener() {}, classList: { add() {} } }; }
  };
  const window = { addEventListener() {}, matchMedia: () => ({ matches: false }) };
  const context = { window, document, location: { search }, localStorage: ls, Date: FakeDate, console, setTimeout, clearTimeout, setInterval, clearInterval, Intl, Math, JSON, Number, String, Array, Object, CustomEvent: class {} };
  window.document = document;
  window.localStorage = ls;
  vm.createContext(context);
  vm.runInContext(source, context, { filename: 'arcade-yalda.js' });
  return { api: window.ArkidYalda, ls, root };
}

test('the Yalda card is wired above the header with its own stylesheet and script', () => {
  assert.match(html, /<link rel="stylesheet" href="arcade-yalda\.css">/);
  assert.match(html, /<script src="arcade-yalda\.js" defer><\/script>/);
  assert.match(source, /document\.body\.insertBefore\(card, header\)/);
  assert.match(source, /card\.id = "ylCard"/);
  assert.match(css, /#ylCard\{/);
  assert.match(css, /prefers-reduced-motion/);
});

test('the event window is 24 Azar to 2 Dey and hides itself outside it', () => {
  assert.match(source, /p\.m === 9 && p\.d >= 24/);
  assert.match(source, /p\.m === 10 && p\.d <= 2/);
  assert.equal(boot({now: '2026-12-16T12:00:00Z'}).api.active(), true, '25 Azar is inside');
  assert.equal(boot({now: '2026-12-20T12:00:00Z'}).api.active(), true, '29 Azar is inside');
  assert.equal(boot({now: '2026-12-22T12:00:00Z'}).api.active(), true, '1 Dey is inside');
  assert.equal(boot({now: '2026-12-23T12:00:00Z'}).api.active(), true, '2 Dey is inside');
  assert.equal(boot({now: '2026-12-14T12:00:00Z'}).api.active(), false, '23 Azar is before the event');
  assert.equal(boot({now: '2026-12-24T12:00:00Z'}).api.active(), false, '3 Dey is after the event');
  assert.equal(boot({now: '2026-11-19T12:00:00Z', search: '?yalda=1'}).api.active(), true, 'preview flag forces the event');
  const soon = boot({now: '2026-12-14T12:00:00Z'}).api;
  assert.equal(soon.teaser(), true, '23 Azar shows the teaser card');
  assert.equal(soon.visible(), true, 'the teaser card is visible before the event');
  assert.equal(boot({now: '2026-11-19T12:00:00Z'}).api.visible(), false, 'no card far from Yalda');
});

test('the countdown points at the Yalda night and then at the end of the event', () => {
  const wait = boot({now: '2026-11-19T12:00:00Z'}).api.remaining();
  assert.equal(wait.label, 'تا شروع رویداد');
  assert.equal(wait.days, 25, '28 Aban 12:00 → 24 Azar 00:00');
  assert.equal(wait.h, 12);
  const before = boot({now: '2026-12-16T12:00:00Z'}).api.remaining();
  assert.equal(before.days, 5, '25 Azar 12:00 → 30 Azar 18:00 is 5 days and 6 hours');
  assert.equal(before.h, 6);
  assert.equal(before.past, false);
  assert.equal(before.label, 'تا شب یلدا');
  const during = boot({now: '2026-12-21T20:00:00Z'}).api.remaining();
  assert.equal(during.past, true);
  assert.equal(during.label, 'تا پایان رویداد');
  assert.equal(during.days, 2, 'Yalda night to 2 Dey 23:59');
});

test('progress is measured from the real hub stats and the points history', () => {
  const today = new Date('2026-12-16T12:00:00Z').getTime();
  const {api, ls} = boot({
    now: '2026-12-16T12:00:00Z',
    seed: {
      arcade_stats: { dailyStreak: 4, playsPerGame: {}, scoresPerGame: { snake: 100, tetris: 50 } },
      yl_plays_v1: { [keyOf('2026-12-16T12:00:00Z')]: ['snake', 'tetris', 'pong'] },
      arcade_points_history: [{ amount: 400, at: today }, { amount: 100, at: today }, { amount: 900, at: today - 3 * 86400000 }]
    }
  });
  const first = api.progress();
  assert.equal(first.plays, 3);
  assert.equal(first.streak, 4);
  assert.equal(first.points, 500, 'only today’s points count');
  assert.equal(first.records, 0, 'the snapshot is taken from the current best scores');
  ls.setItem('arcade_stats', JSON.stringify({ dailyStreak: 4, scoresPerGame: { snake: 140, tetris: 50 } }));
  assert.equal(api.progress().records, 1, 'a beaten personal best is detected');
});

test('the Yalda theme is automatic during the event and can be switched off', () => {
  const {api, ls, root} = boot({now: '2026-12-16T12:00:00Z'});
  api.applyTheme();
  assert.equal(root.dataset.theme, 'yalda');
  assert.equal(api.themeActive(), true);
  api.noteThemeChoice('gold');
  assert.ok(ls.getItem('yl_theme_off'), 'picking another theme disables the Yalda theme');
  api.applyTheme();
  assert.equal(root.dataset.theme, 'gold');
  api.noteThemeChoice('yalda');
  api.applyTheme();
  assert.equal(root.dataset.theme, 'yalda');
  const outside = boot({now: '2026-12-28T12:00:00Z'});
  outside.api.applyTheme();
  assert.equal(outside.root.dataset.theme, 'gold', 'after the event the theme is collected');
});

test('rewards are points, XP and two event cosmetics, each stage claimable once', () => {
  const stages = source.slice(source.indexOf('var STAGES = ['), source.indexOf('var WHEEL = ['));
  assert.equal((stages.match(/id: "s\d"/g) || []).length, 4);
  for (const id of ['s1', 's2', 's3', 's4']) assert.match(stages, new RegExp(`id: "${id}"`));
  for (const points of [50, 100, 200, 300]) assert.match(stages, new RegExp(`points: ${points}`));
  assert.match(stages, /item: "frame-anar"/);
  assert.match(stages, /item: "badge-yalda"/);
  assert.doesNotMatch(source, /coins?/i, 'no coin economy is touched');
  assert.match(source, /function claim\(/);
  assert.match(source, /if \(done\[id\]\) return;/);
  assert.match(source, /h\.addPoints\(stage\.points/);
  assert.match(source, /h\.addItem\(stage\.item\)/);
  assert.match(sw, /arcade-2026-11-v41/);
  assert.match(sw, /'arcade-yalda\.css','arcade-yalda\.js'/);
});

test('the two Yalda cosmetics exist but never show up for sale in the shop', () => {
  assert.match(html, /id:'frame-anar'[^}]*kind:'frame'[^}]*event:'yalda'/);
  assert.match(html, /id:'badge-yalda'[^}]*kind:'badge'[^}]*event:'yalda'/);
  assert.match(html, /SHOP_ITEMS\.filter\(item => item\.cat === currentShopCat && !item\.event\)/);
  assert.match(html, /auStoreItems\(\)\{return SHOP_ITEMS\.filter\(i=>!i\.event/);
  assert.match(html, /addItem:addItem,hasItem:hasItem/);
});

test('the theme is registered in the app theme list only while the event runs', () => {
  assert.match(html, /AU\.themes\.push\('yalda'\);AU\.themeNames\.push\('یلدا'\)/);
  assert.match(html, /p\.month *=== *9 *&& *p\.day *>= *24/);
  assert.match(html, /p\.month *=== *10 *&& *p\.day *<= *2/);
  assert.match(html, /'✸'\]\[i\]/);
  assert.match(css, /html\[data-theme="yalda"\]/);
});
