import { test } from "node:test";
import assert from "node:assert/strict";
import worker, { eitaaEmail } from "../src/index.js";
import { computeInitDataHash, parseInitData, validateInitData } from "../src/eitaa.js";

const BOT = "5768337691:TEST-TOKEN-NOT-REAL";
const USER_ID = "8a7b6c5d-4e3f-4a2b-9c8d-7e6f5a4b3c2d";
const AUTO_ID = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const env = {
  ALLOWED_ORIGINS: "https://site.example",
  SUPABASE_URL: "https://db.example",
  SUPABASE_PUBLISHABLE_KEY: "public-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-secret",
  EITAA_BOT_TOKEN: BOT,
};

async function makeInitData({
  token = BOT,
  id = 279058397,
  firstName = "مهدی",
  lastName = "هاشمی",
  authDate = Math.floor(Date.now() / 1000),
  allowsWrite = true,
  user = null,
} = {}) {
  const params = new URLSearchParams();
  params.set("auth_date", String(authDate));
  params.set("chat_instance", "-3788475317572404878");
  params.set("chat_type", "private");
  params.set("user", JSON.stringify(user || {
    id, first_name: firstName, last_name: lastName, language_code: "fa", allows_write_to_pm: allowsWrite,
  }));
  const pairs = [...params].map(([k, v]) => `${k}=${v}`).sort().join("\n");
  const hash = await computeInitDataHash(pairs, token);
  return `${params.toString()}&hash=${hash}`;
}

const post = (path, body, extra = {}) =>
  new Request(`https://worker.example${path}`, {
    method: "POST",
    headers: { Origin: "https://site.example", "content-type": "application/json", ...extra },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

function backend(state) {
  return async (input, init = {}) => {
    const url = new URL(String(input));
    const method = (init.method || "GET").toUpperCase();
    const body = init.body ? JSON.parse(init.body) : null;
    state.calls.push({ path: url.pathname, search: url.search, method, body });

    if (url.hostname === "eitaayar.ir") {
      state.welcome = body;
      return Response.json({ ok: true, result: "success" });
    }
    if (url.pathname === "/auth/v1/user") {
      return Response.json(state.authUser || { id: USER_ID, email: "player@example.test" });
    }
    if (url.pathname === "/rest/v1/eitaa_accounts" && method === "GET") {
      return Response.json(state.account ? [state.account] : []);
    }
    if (url.pathname === "/rest/v1/eitaa_accounts" && method === "POST") {
      state.inserted = body;
      state.account = body;
      return Response.json([body], { status: 201 });
    }
    if (url.pathname === "/rest/v1/eitaa_accounts" && method === "PATCH") {
      state.patched = body;
      Object.assign(state.account, body);
      return Response.json([state.account]);
    }
    if (url.pathname === "/auth/v1/admin/users" && method === "POST") {
      state.created = body;
      return Response.json({ id: USER_ID, email: body.email }, { status: 200 });
    }
    if (url.pathname.startsWith("/auth/v1/admin/users/") && method === "GET") {
      return Response.json(state.owner || { id: AUTO_ID, app_metadata: { provider: "eitaa" } });
    }
    if (url.pathname.startsWith("/auth/v1/admin/users/") && method === "PUT") {
      state.metadata = body;
      return Response.json({ id: USER_ID });
    }
    if (url.pathname === "/auth/v1/admin/generate_link") {
      state.linkFor = body.email;
      return Response.json({ hashed_token: "hashed-token-value", verification_type: "magiclink" });
    }
    if (url.pathname === "/rest/v1/arkid_cloud_snapshots" && method === "GET") {
      const wanted = url.searchParams.get("user_id")?.replace("eq.", "");
      return Response.json(state.snapshots?.[wanted] ? [state.snapshots[wanted]] : []);
    }
    if (url.pathname === "/rest/v1/arkid_cloud_snapshots" && method === "POST") {
      state.copied = body;
      return new Response(null, { status: 201 });
    }
    return Response.json({ error: "unexpected " + url.pathname }, { status: 500 });
  };
}

async function withBackend(state, run) {
  const original = globalThis.fetch;
  globalThis.fetch = backend(state);
  try {
    return await run();
  } finally {
    globalThis.fetch = original;
  }
}

test("the official Eitaa example validates with the documented algorithm", async () => {
  const initData = [
    "auth_date=1709144340",
    "device_id=5d41402abc4b2a76b9719d911017c592",
    "chat_instance=-3788475317572404878",
    "chat_type=private",
    "user=%7B%22id%22%3A279058397%2C%22first_name%22%3A%22%D9%85%D9%87%D8%AF%DB%8C%22%2C%22last_name%22%3A%22%D9%87%D8%A7%D8%B4%D9%85%DB%8C%22%2C%22language_code%22%3A%22fa%22%2C%22allows_write_to_pm%22%3Atrue%7D",
    "hash=c3bb1efcada7b75eec382110554ab07e57622e982a72cac38ba3e64f51d40bb9",
  ].join("&");
  const result = await validateInitData(initData, "5768337691:AAGDAe6rjxu1cUgxK4BizYi--Utc3J9v5AU", {
    now: 1709144340 * 1000,
  });
  assert.equal(result.ok, true);
  assert.equal(result.user.id, 279058397);
  assert.equal(result.user.name, "مهدی هاشمی");
  assert.equal(result.user.allows_write_to_pm, true);
});

test("tampered, expired, future and user-less initData are rejected", async () => {
  const valid = await makeInitData();
  const tampered = valid.replace(/hash=[0-9a-f]+$/, "hash=" + "0".repeat(64));
  assert.equal((await validateInitData(tampered, BOT)).reason, "invalid_signature");

  const expired = await makeInitData({ authDate: Math.floor(Date.now() / 1000) - 90000 });
  assert.equal((await validateInitData(expired, BOT)).reason, "expired");

  const future = await makeInitData({ authDate: Math.floor(Date.now() / 1000) + 3600 });
  assert.equal((await validateInitData(future, BOT)).reason, "auth_date_in_future");

  const noUser = "auth_date=1709144340&hash=" + "a".repeat(64);
  assert.equal((await validateInitData(noUser, BOT)).reason, "missing_user");

  const wrongToken = await makeInitData({ token: "999:OTHER" });
  assert.equal((await validateInitData(wrongToken, BOT)).reason, "invalid_signature");
  assert.equal((await validateInitData(valid, "")).reason, "eitaa_not_configured");

  const parsed = parseInitData(valid);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.hash.length, 64);
});

test("first Eitaa login creates the linked Supabase user, session link and welcome message", async () => {
  const state = { account: null, calls: [] };
  const initData = await makeInitData();
  const response = await withBackend(state, () =>
    worker.fetch(post("/v1/eitaa/login", { initData }), env)
  );
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.ok, true);
  assert.equal(payload.token_hash, "hashed-token-value");
  assert.equal(payload.type, "magiclink");
  assert.equal(payload.is_new, true);
  assert.equal(payload.welcome, true);

  assert.equal(state.created.email, eitaaEmail(279058397));
  assert.equal(state.created.app_metadata.provider, "eitaa");
  assert.equal(state.created.user_metadata.name, "مهدی هاشمی");
  assert.equal(state.inserted.eitaa_user_id, 279058397);
  assert.equal(state.inserted.supabase_user_id, USER_ID);
  assert.equal(state.linkFor, eitaaEmail(279058397));
  assert.equal(state.welcome.chat_id, 279058397);
  assert.ok(!state.welcome.text.includes("{name}"));
  assert.equal(state.calls.some((call) => call.path === "/rest/v1/eitaa_accounts" && call.method === "POST"), true);

  const raw = JSON.stringify(payload);
  for (const secret of [BOT, "service-secret", "public-key", initData]) assert.equal(raw.includes(secret), false);
});

test("returning Eitaa users reuse their account and never get a second welcome", async () => {
  const state = {
    calls: [],
    account: {
      eitaa_user_id: 279058397, supabase_user_id: USER_ID, email: eitaaEmail(279058397),
      welcome_sent_at: "2026-01-01T00:00:00.000Z",
    },
  };
  const initData = await makeInitData();
  const response = await withWorkerFetch(state, () => worker.fetch(post("/v1/eitaa/login", { initData }), env));
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.is_new, false);
  assert.equal(payload.welcome, false);
  assert.equal(state.created, undefined, "no second auth user is created");
  assert.equal(state.welcome, undefined, "no second welcome message is sent");
  assert.equal(state.patched.last_login_at !== undefined, true);
});

test("the welcome message is skipped when the user did not grant write permission", async () => {
  const state = { account: { eitaa_user_id: 1, supabase_user_id: USER_ID, email: eitaaEmail(1), welcome_sent_at: null }, calls: [] };
  const initData = await makeInitData({ id: 1, allowsWrite: false });
  const response = await withBackend(state, () => worker.fetch(post("/v1/eitaa/login", { initData }), env));
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.welcome, false);
  assert.equal(state.welcome, undefined);
});

test("login rejects forged and expired initData without touching Supabase", async () => {
  const state = { calls: [] };
  const forged = await makeInitData({ token: "111:ATTACKER" });
  const forgedResponse = await withBackend(state, () => worker.fetch(post("/v1/eitaa/login", { initData: forged }), env));
  assert.equal(forgedResponse.status, 401);
  assert.equal((await forgedResponse.json()).reason, "invalid_signature");

  const expired = await makeInitData({ authDate: Math.floor(Date.now() / 1000) - 172800 });
  const expiredResponse = await withBackend(state, () => worker.fetch(post("/v1/eitaa/login", { initData: expired }), env));
  assert.equal(expiredResponse.status, 401);
  assert.equal((await expiredResponse.json()).reason, "expired");
  assert.equal(state.calls.length, 0, "no database call before signature validation");
});

test("missing bot token is a configuration error, not a crash", async () => {
  const response = await worker.fetch(post("/v1/eitaa/login", { initData: "x" }), { ...env, EITAA_BOT_TOKEN: "" });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "eitaa_not_configured" });
});

test("CORS stays limited to configured origins for the new endpoints", async () => {
  const preflight = await worker.fetch(
    new Request("https://worker.example/v1/eitaa/login", {
      method: "OPTIONS",
      headers: { Origin: "https://site.example", "access-control-request-method": "POST" },
    }),
    env
  );
  assert.equal(preflight.status, 204);
  assert.match(preflight.headers.get("access-control-allow-methods"), /POST/);
  assert.equal(preflight.headers.get("access-control-allow-origin"), "https://site.example");

  const blocked = await worker.fetch(
    new Request("https://worker.example/v1/eitaa/login", {
      method: "POST",
      headers: { Origin: "https://evil.example", "content-type": "application/json" },
      body: "{}",
    }),
    env
  );
  assert.equal(blocked.status, 403);
});

test("linking needs a Supabase session and refuses another account's Eitaa id", async () => {
  const initData = await makeInitData({ id: 555 });
  const unauthorized = await withBackend({ calls: [] }, () => worker.fetch(post("/v1/eitaa/link", { initData }), env));
  assert.equal(unauthorized.status, 401);

  const foreign = {
    calls: [],
    account: { eitaa_user_id: 555, supabase_user_id: AUTO_ID, email: "owner@example.test" },
    owner: { id: AUTO_ID, app_metadata: { provider: "email" } },
  };
  const conflict = await withBackend(foreign, () =>
    worker.fetch(post("/v1/eitaa/link", { initData }, { Authorization: "Bearer session-token" }), env)
  );
  assert.equal(conflict.status, 409);
  assert.deepEqual(await conflict.json(), { error: "linked_to_another_account" });
});

test("linking merges an auto-created Eitaa account into the signed-in account without data loss", async () => {
  const state = {
    calls: [],
    account: { eitaa_user_id: 777, supabase_user_id: AUTO_ID, email: eitaaEmail(777) },
    owner: { id: AUTO_ID, app_metadata: { provider: "eitaa" } },
    snapshots: {
      [AUTO_ID]: { revision: "11111111-1111-4111-8111-111111111111", data: { schema: 1, storage: { arcade_points: "12" } } },
    },
  };
  const initData = await makeInitData({ id: 777 });
  const response = await withBackend(state, () =>
    worker.fetch(post("/v1/eitaa/link", { initData }, { Authorization: "Bearer session-token" }), env)
  );
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.linked, true);
  assert.equal(payload.merged, true);
  assert.equal(payload.snapshot.copied, true);
  assert.equal(state.copied.user_id, USER_ID);
  assert.equal(state.copied.data.storage.arcade_points, "12");
  assert.equal(state.account.supabase_user_id, USER_ID, "the link now points at the signed-in account");
});

test("linking a brand-new Eitaa identity attaches it to the current account", async () => {
  const state = { account: null, calls: [] };
  const initData = await makeInitData({ id: 888 });
  const response = await withBackend(state, () =>
    worker.fetch(post("/v1/eitaa/link", { initData }, { Authorization: "Bearer session-token" }), env)
  );
  assert.equal(response.status, 200);
  assert.equal((await response.json()).merged, false);
  assert.equal(state.inserted.eitaa_user_id, 888);
  assert.equal(state.inserted.supabase_user_id, USER_ID);
  assert.equal(state.inserted.email, "player@example.test");
});

test("oversized or malformed bodies are rejected before any validation", async () => {
  const huge = await worker.fetch(post("/v1/eitaa/login", { initData: "a".repeat(9000) }), env);
  assert.equal(huge.status, 413);
  const bad = await worker.fetch(post("/v1/eitaa/login", "{not json"), env);
  assert.equal(bad.status, 400);
});

// `withBackend` installs the mock for the duration of a single fetch; the
// returning-user test above also needs it when it makes several calls.
async function withWorkerFetch(state, run) {
  const original = globalThis.fetch;
  globalThis.fetch = backend(state);
  try {
    return await run();
  } finally {
    globalThis.fetch = original;
  }
}
