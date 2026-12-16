import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");

test("announcements module only ever uses the public publishable key", async () => {
  const source = await read("cloud/announcements.js");
  assert.match(source, /import \{ SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, isConfigured \} from "\.\/config\.js"/);
  assert.doesNotMatch(source, /service_role|service-role|SUPABASE_SERVICE/);
  assert.doesNotMatch(source, /eyJhbGciOi/); // no hard-coded JWT
  assert.match(source, /arkid_announcements/);
  assert.match(source, /arkid_admins/);
  assert.match(source, /Authorization: "Bearer " \+ token/);
  assert.match(source, /window\.ArkidAnnouncements = \{/);
});

test("unreadCount only counts announcements newer than the seen timestamp", async () => {
  const source = await read("cloud/announcements.js");
  const start = source.indexOf("function unreadCount");
  assert.ok(start > 0, "unreadCount not found");
  const end = source.indexOf("\n}", start) + 2;
  const sandbox = { Date };
  vm.createContext(sandbox);
  vm.runInContext(source.slice(start, end) + "\nthis.unreadCount = unreadCount;", sandbox);
  const items = [
    { published_at: "2026-11-01T10:00:00.000Z" },
    { published_at: "2026-11-05T10:00:00.000Z" },
    { published_at: "2026-11-09T10:00:00.000Z" }
  ];
  assert.equal(sandbox.unreadCount(items, "2026-11-04T00:00:00.000Z"), 2);
  assert.equal(sandbox.unreadCount(items, "2026-11-10T00:00:00.000Z"), 0);
  assert.equal(sandbox.unreadCount(items, ""), 3);
  assert.equal(sandbox.unreadCount(null, "2026-11-04T00:00:00.000Z"), 0);
});

test("announcements migration is additive and locked down by row level security", async () => {
  const sql = await read("supabase/migrations/008_announcements.sql");
  assert.match(sql, /create table if not exists public\.arkid_announcements/);
  assert.match(sql, /create table if not exists public\.arkid_admins/);
  assert.match(sql, /alter table public\.arkid_announcements enable row level security/);
  assert.match(sql, /alter table public\.arkid_admins enable row level security/);
  assert.match(sql, /for select to anon, authenticated/);
  assert.match(sql, /published_at <= now\(\)/);
  assert.match(sql, /exists \(select 1 from public\.arkid_admins a where a\.user_id = \(select auth\.uid\(\)\)\)/);
  assert.match(sql, /on conflict \(user_id\) do nothing/);
  // never touches existing data
  assert.doesNotMatch(sql, /drop table/i);
  assert.doesNotMatch(sql, /delete from public\.(profiles|arkid_cloud_snapshots)/i);
  assert.doesNotMatch(sql, /truncate/i);
});

test("hub wires the bell to the inbox and keeps the achievements tab working", async () => {
  const html = await read("index.html");
  assert.match(html, /<script src="arcade-inbox\.js" defer><\/script>/);
  assert.match(html, /<script src="arcade-runtime\.js" defer><\/script>/);
  assert.match(html, /<script type="module" src="cloud\/announcements\.js"><\/script>/);
  assert.match(html, /case'notifications':\(window\.ArkidInbox&&typeof ArkidInbox\.open==='function'\)\?ArkidInbox\.open\(\)/);
  assert.match(html, /ArkidInbox\.unreadCount\(\)/);
  const inbox = await read("arcade-inbox.js");
  assert.match(inbox, /data-inbox-tab="ach"/);
  assert.match(inbox, /openAchievements\(\)/);
  assert.match(inbox, /data-inbox-publish/);
  assert.match(inbox, /arkid_ann_seen_at/);
  // پنل مدیر در دید عموم نیست: نه فرم، نه دکمهٔ ورود، نه راهنما
  assert.doesNotMatch(inbox, /data-inbox-login/);
  assert.match(inbox, /var state = \{[^}]*composer: false/);
  assert.match(inbox, /if \(state\.composer\) \{/);
  assert.match(inbox, /state\.admin && state\.composer/);
  // قفل مخفی: پنج ضربه روی عنوان یا لینک ?admin=1
  assert.match(inbox, /TAP_COUNT = 5/);
  assert.match(inbox, /query\.get\("admin"\) === "1"/);
  // بستن پنجره: ضربدر، پس‌زمینه، Esc
  assert.match(inbox, /event\.target\.closest\("\[data-close\]"\).*about-backdrop/);
  assert.match(inbox, /event\.key !== "Escape"/);
});

test("runtime adds an offline pill and a back-button guard on every page", async () => {
  const runtime = await read("arcade-runtime.js");
  assert.match(runtime, /arkid-offline-pill/);
  assert.match(runtime, /addEventListener\("popstate", onPopState\)/);
  assert.match(runtime, /history\.pushState/);
  assert.match(runtime, /closeModal\(id\)/);
  const pages = ["index.html", "tetris.html", "mushroom-platformer.html", "game-runner.html", "snake.html"];
  for (const page of pages) {
    const html = await read(page);
    assert.match(html, /arcade-runtime\.js/, page + " must load the runtime script");
  }
  const sw = await read("sw.js");
  assert.match(sw, /arcade-2026-11-v42/);
  assert.match(sw, /'arcade-inbox\.js'/);
  assert.match(sw, /'arcade-runtime\.js'/);
  assert.match(sw, /'cloud\/announcements\.js'/);
});
