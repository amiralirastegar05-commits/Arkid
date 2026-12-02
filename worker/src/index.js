import { validateInitData } from "./eitaa.js";
import {
  AdminError,
  claimEitaaAccount,
  copySnapshotIfEmpty,
  createEitaaUser,
  createMagicLink,
  findEitaaAccount,
  getAdminUser,
  insertEitaaAccount,
  updateEitaaAccount,
  updateEitaaUser,
} from "./supabase-admin.js";

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...headers,
    },
  });

function allowedOrigins(env) {
  return (env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin");
  const allowed = allowedOrigins(env);
  if (!origin || !allowed.includes(origin)) return null;

  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "Authorization, Content-Type",
    "access-control-max-age": "86400",
    vary: "Origin",
  };
}

async function verifySupabaseUser(request, env) {
  const authorization = request.headers.get("Authorization") || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) return { ok: false, status: 401 };

  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) {
    return { ok: false, status: 503, reason: "auth_not_configured" };
  }

  const baseUrl = env.SUPABASE_URL.replace(/\/+$/, "");
  let response;
  try {
    response = await fetch(`${baseUrl}/auth/v1/user`, {
      method: "GET",
      headers: {
        apikey: env.SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${match[1]}`,
      },
    });
  } catch (_) {
    return { ok: false, status: 503, reason: "auth_unavailable" };
  }

  if (response.status >= 500 || response.status === 429) return { ok: false, status: 503, reason: "auth_unavailable" };
  if (!response.ok) return { ok: false, status: 401 };

  let user;
  try {
    user = await response.json();
  } catch (_) {
    return { ok: false, status: 503, reason: "auth_unavailable" };
  }
  if (!user || typeof user.id !== "string" || !user.id) {
    return { ok: false, status: 401 };
  }

  return { ok: true, user };
}

async function readJsonBody(request, limit = 8192) {
  const raw = await request.text();
  if (raw.length > limit) return { tooLarge: true };
  if (!raw) return { value: {} };
  try {
    const value = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return { value: {} };
    return { value };
  } catch (_) {
    return { value: null };
  }
}

const EITAA_EMAIL_DOMAIN = "users.arkid.app";
export const eitaaEmail = (id) => `eitaa-${id}@${EITAA_EMAIL_DOMAIN}`;

const DEFAULT_WELCOME_TEXT =
  "سلام {name} 👋\n\nبه **آرکید** خوش آمدی!\nبازی‌های کلاسیک، رکوردها و پیشرفتت اینجا در حساب آرکید نگه داشته می‌شود.";

async function sendWelcomeMessage(env, profile) {
  if (!profile.allows_write_to_pm) return { sent: false, reason: "no_permission" };
  if (!env.EITAA_BOT_TOKEN) return { sent: false, reason: "not_configured" };

  const text = String(env.EITAA_WELCOME_TEXT || DEFAULT_WELCOME_TEXT).replace(/\{name\}/g, profile.name);
  const url = env.EITAA_SEND_MESSAGE_URL || "https://eitaayar.ir/api/app/sendMessage";
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: env.EITAA_BOT_TOKEN, chat_id: profile.id, text }),
    });
    if (!response.ok) return { sent: false, reason: "send_failed" };
    const body = await response.json().catch(() => null);
    return body && body.ok === true ? { sent: true } : { sent: false, reason: "send_failed" };
  } catch (_) {
    return { sent: false, reason: "send_failed" };
  }
}

async function handleEitaaLogin(request, env, headers) {
  if (!env.EITAA_BOT_TOKEN) return json({ error: "eitaa_not_configured" }, 503, headers);

  const body = await readJsonBody(request);
  if (body.tooLarge) return json({ error: "request_too_large" }, 413, headers);
  if (!body.value) return json({ error: "invalid_json" }, 400, headers);

  const check = await validateInitData(body.value.initData, env.EITAA_BOT_TOKEN, {
    maxAge: Number(env.EITAA_AUTH_MAX_AGE || 0) || undefined,
  });
  if (!check.ok) {
    const status = check.reason === "eitaa_not_configured" ? 503 : 401;
    return json({ error: "invalid_init_data", reason: check.reason }, status, headers);
  }

  const profile = check.user;
  let account = await findEitaaAccount(env, profile.id);
  let isNew = false;

  if (!account) {
    let user = null;
    try {
      user = await createEitaaUser(env, { email: eitaaEmail(profile.id), profile });
    } catch (error) {
      if (!(error instanceof AdminError) || error.reason !== "user_exists") throw error;
      // Lost a race with another first login: the mapping may exist now.
      account = await findEitaaAccount(env, profile.id);
      if (!account) return json({ error: "login_conflict" }, 409, headers);
    }

    if (!account && user) {
      const inserted = await insertEitaaAccount(env, {
        eitaa_user_id: profile.id,
        supabase_user_id: user.id,
        email: user.email || eitaaEmail(profile.id),
        first_name: profile.first_name,
        last_name: profile.last_name,
        username: profile.username,
        language_code: profile.language_code,
        photo_url: profile.photo_url || null,
        allows_write_to_pm: profile.allows_write_to_pm,
      });
      account = inserted || (await findEitaaAccount(env, profile.id));
      isNew = Boolean(account);
    }
  }

  if (!account) return json({ error: "login_failed" }, 502, headers);

  const email = account.email || eitaaEmail(profile.id);
  const patch = {
    last_login_at: new Date().toISOString(),
    first_name: profile.first_name,
    last_name: profile.last_name,
    username: profile.username,
    language_code: profile.language_code,
    photo_url: profile.photo_url || null,
    allows_write_to_pm: profile.allows_write_to_pm,
  };

  // Metadata refresh must never block an otherwise valid login.
  await updateEitaaUser(env, account.supabase_user_id, profile).catch(() => {});
  await updateEitaaAccount(env, profile.id, patch).catch(() => {});

  let welcome = null;
  if (!account.welcome_sent_at) {
    welcome = await sendWelcomeMessage(env, profile);
    if (welcome.sent) await updateEitaaAccount(env, profile.id, { welcome_sent_at: new Date().toISOString() }).catch(() => {});
  }

  const link = await createMagicLink(env, email);

  return json(
    {
      ok: true,
      token_hash: link.token_hash,
      type: link.type,
      is_new: isNew,
      profile: { name: profile.name, avatar: profile.photo_url || null },
      welcome: Boolean(welcome && welcome.sent),
    },
    200,
    headers
  );
}

async function handleEitaaLink(request, env, headers) {
  if (!env.EITAA_BOT_TOKEN) return json({ error: "eitaa_not_configured" }, 503, headers);

  const auth = await verifySupabaseUser(request, env);
  if (!auth.ok) return json({ error: auth.reason || "unauthorized" }, auth.status, headers);

  const body = await readJsonBody(request);
  if (body.tooLarge) return json({ error: "request_too_large" }, 413, headers);
  if (!body.value) return json({ error: "invalid_json" }, 400, headers);

  const check = await validateInitData(body.value.initData, env.EITAA_BOT_TOKEN, {
    maxAge: Number(env.EITAA_AUTH_MAX_AGE || 0) || undefined,
  });
  if (!check.ok) {
    const status = check.reason === "eitaa_not_configured" ? 503 : 401;
    return json({ error: "invalid_init_data", reason: check.reason }, status, headers);
  }

  const profile = check.user;
  const currentUserId = auth.user.id;
  const existing = await findEitaaAccount(env, profile.id);

  if (existing && existing.supabase_user_id === currentUserId) {
    return json({ ok: true, linked: true, already: true, merged: false }, 200, headers);
  }

  if (existing) {
    const owner = await getAdminUser(env, existing.supabase_user_id);
    const autoCreated = owner && owner.app_metadata && owner.app_metadata.provider === "eitaa";
    if (!autoCreated) {
      // Never move a link that belongs to a real e-mail account.
      return json({ error: "linked_to_another_account" }, 409, headers);
    }

    // The signed-in account proved e-mail ownership and initData proved the
    // Eitaa identity: merge the auto-created progress into the signed-in one.
    const snapshot = await copySnapshotIfEmpty(env, existing.supabase_user_id, currentUserId);
    const claimed = await claimEitaaAccount(env, profile.id, currentUserId, existing.supabase_user_id);
    if (!claimed) return json({ error: "merge_conflict" }, 409, headers);

    return json(
      { ok: true, linked: true, already: false, merged: true, snapshot },
      200,
      headers
    );
  }

  const inserted = await insertEitaaAccount(env, {
    eitaa_user_id: profile.id,
    supabase_user_id: currentUserId,
    email: auth.user.email || eitaaEmail(profile.id),
    first_name: profile.first_name,
    last_name: profile.last_name,
    username: profile.username,
    language_code: profile.language_code,
    photo_url: profile.photo_url || null,
    allows_write_to_pm: profile.allows_write_to_pm,
  });
  if (!inserted) return json({ error: "link_conflict" }, 409, headers);

  return json({ ok: true, linked: true, already: false, merged: false }, 200, headers);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Health is deliberately public and carries no credentials or private data.
    if (url.pathname === "/health" && request.method === "GET") {
      return json({ ok: true, service: "arkid-api", version: 2 }, 200, { "access-control-allow-origin": "*" });
    }

    const cors = corsHeaders(request, env);
    const origin = request.headers.get("Origin");

    if (origin && !cors) {
      return json({ error: "origin_not_allowed" }, 403, { vary: "Origin" });
    }

    if (request.method === "OPTIONS") {
      if (!cors) return new Response(null, { status: 403 });
      return new Response(null, { status: 204, headers: cors });
    }

    const headers = cors || { vary: "Origin" };

    try {
      if (request.method === "GET" && url.pathname === "/v1/me") {
        const result = await verifySupabaseUser(request, env);
        if (!result.ok) {
          return json({ error: result.reason || "unauthorized" }, result.status, headers);
        }

        return json(
          {
            id: result.user.id,
            email: result.user.email ?? null,
            email_confirmed_at: result.user.email_confirmed_at ?? null,
            created_at: result.user.created_at ?? null,
          },
          200,
          headers
        );
      }

      if (request.method === "POST" && url.pathname === "/v1/eitaa/login") {
        return await handleEitaaLogin(request, env, headers);
      }

      if (request.method === "POST" && url.pathname === "/v1/eitaa/link") {
        return await handleEitaaLink(request, env, headers);
      }
    } catch (error) {
      if (error instanceof AdminError) {
        return json({ error: error.reason }, error.status, headers);
      }
      return json({ error: "server_error" }, 500, headers);
    }

    return json({ error: "not_found" }, 404, headers);
  },
};
