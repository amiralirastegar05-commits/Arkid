import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const migration = await readFile(new URL('../supabase/migrations/009_rewards.sql', import.meta.url), 'utf8');
const clientSource = await readFile(new URL('../cloud/rewards.js', import.meta.url), 'utf8');
const inbox = await readFile(new URL('../arcade-inbox.js', import.meta.url), 'utf8');
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const sw = await readFile(new URL('../sw.js', import.meta.url), 'utf8');

function loadClient({ session = { access_token: 'tok-1', user: { email: 'Player@Example.com', id: 'uid-1' } }, adminRows = [{ user_id: 'uid-1' }], responder } = {}) {
  const calls = [];
  const body = clientSource.replace(/^import .*$/gm, '');
  const context = {
    SUPABASE_URL: 'https://demo.supabase.co',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_demo',
    isConfigured: () => true,
    console,
    setTimeout,
    JSON, Math, Number, String, Object, Array, Date, Promise, encodeURIComponent, RegExp, Error,
    CustomEvent: class { constructor(type) { this.type = type; } },
    fetch: async (url, options = {}) => {
      calls.push({ url, options });
      const result = responder ? responder(url, options, calls.length) : null;
      if (result) return result;
      if (url.includes('/arkid_admins')) return { ok: true, json: async () => adminRows };
      if (options.method === 'POST') return { ok: true, json: async () => [{ id: 'new-1', amount: 500 }] };
      if (options.method === 'DELETE') return { ok: true, json: async () => ({}) };
      if (options.method === 'PATCH') return { ok: true, json: async () => [{ id: 'r1', amount: 250, claimed_at: 'now' }] };
      return { ok: true, json: async () => [{ id: 'r1', amount: 250, reason: 'جایزهٔ یلدا', claimed_at: null }] };
    }
  };
  const window = {
    dispatchEvent() {},
    ArkidAuth: { getClient: () => ({ auth: { getSession: async () => ({ data: { session } }) } }) }
  };
  context.window = window;
  vm.createContext(context);
  vm.runInContext(body + '\nglobalThis.api = window.ArkidRewards;', context);
  return { api: context.api, calls, window };
}

test('the reward ledger table is locked down by row level security', () => {
  assert.match(migration, /create table if not exists public\.arkid_rewards/);
  assert.match(migration, /alter table public\.arkid_rewards enable row level security/);
  assert.match(migration, /revoke all on public\.arkid_rewards from public, anon, authenticated/);
  assert.match(migration, /grant update \(claimed_at, claimed_by\) on public\.arkid_rewards to authenticated/,
    'players may only touch the claim columns');
  assert.doesNotMatch(migration, /grant update on public\.arkid_rewards to authenticated/);
  for (const policy of ['Players read own rewards', 'Players claim own rewards', 'Admins manage rewards']) {
    assert.ok(migration.includes(policy), policy);
  }
  assert.match(migration, /auth\.jwt\(\) ->> 'email'/);
  assert.match(migration, /amount between 1 and 100000/);
});

test('the client talks to Supabase with the player token and never with a secret', () => {
  assert.doesNotMatch(clientSource, /service_role|SERVICE_ROLE/);
  assert.match(clientSource, /apikey: SUPABASE_PUBLISHABLE_KEY/);
  assert.match(clientSource, /import \{ SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, isConfigured \}/);
  assert.match(clientSource, /arkid_rewards\?select=/);
  assert.match(clientSource, /claimed_at=is\.null/);
  assert.match(clientSource, /window\.ArkidRewards = \{/);
});

test('a player sees only their pending rewards and claims once', async () => {
  const { api, calls } = loadClient();
  const mine = await api.listMine();
  assert.equal(mine.items.length, 1);
  assert.equal(mine.items[0].amount, 250);
  const listCall = calls[0];
  assert.match(listCall.url, /claimed_at=is\.null/);
  assert.equal(listCall.options.headers.Authorization, 'Bearer tok-1');

  const claimed = await api.claim('r1');
  assert.equal(claimed.id, 'r1');
  const patch = calls.find(c => c.options.method === 'PATCH');
  assert.match(patch.url, /id=eq\.r1/);
  assert.match(patch.url, /claimed_at=is\.null/, 'a reward cannot be claimed twice');
  const payload = JSON.parse(patch.options.body);
  assert.ok(payload.claimed_at);
  assert.equal(payload.claimed_by, 'uid-1');
});

test('claiming needs a signed-in user', async () => {
  const { api } = loadClient({ session: null });
  await assert.rejects(() => api.claim('r1'), /وارد حساب/);
  const mine = await api.listMine();
  assert.equal(mine.signedIn, false);
  assert.equal(mine.items.length, 0);
});

test('the admin can grant points to an email with validation', async () => {
  const { api, calls } = loadClient();
  assert.equal(await api.isAdmin(), true);
  await assert.rejects(() => api.create({ email: 'not-an-email', amount: 100 }), /ایمیل/);
  await assert.rejects(() => api.create({ email: 'a@b.co', amount: 0 }), /مقدار امتیاز/);
  const row = await api.create({ email: '  Winner@Example.COM ', amount: 500, reason: 'جایزهٔ یلدا' });
  assert.equal(row.amount, 500);
  const post = calls.find(c => c.options.method === 'POST');
  const payload = JSON.parse(post.options.body);
  assert.equal(payload.email, 'winner@example.com');
  assert.equal(payload.amount, 500);
  assert.equal(payload.created_by, 'uid-1');
  await api.remove('new-1');
  assert.ok(calls.some(c => c.options.method === 'DELETE'));
});

test('the inbox shows the reward card and the admin ledger, and gated behind the composer', () => {
  assert.match(inbox, /function rewardsBlock\(\)/);
  assert.match(inbox, /data-reward-claim="/);
  assert.match(inbox, /function ledgerForm\(\)/);
  assert.match(inbox, /data-ledger-create/);
  assert.match(inbox, /data-ledger-del/);
  assert.match(inbox, /if \(h && typeof h\.addPoints === "function"\) h\.addPoints\(amount, reason\)/);
  assert.match(inbox, /function toEnglishDigits/);
  assert.match(inbox, /state\.admin && state\.composer/);
  assert.match(inbox, /\+ \(state\.rewards \? state\.rewards\.length : 0\)/, 'pending rewards count on the bell');
  assert.match(inbox, /loadRewards\(\);/);
  assert.match(inbox, /arkid:rewards-ready/);
  assert.match(html, /<script type="module" src="cloud\/rewards\.js"><\/script>/);
  assert.match(sw, /arcade-2026-11-v42/);
  assert.match(sw, /'cloud\/rewards\.js'/);
});
