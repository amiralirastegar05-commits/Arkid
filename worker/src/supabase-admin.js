// Server-only Supabase access for Eitaa sign-in.
// Uses the service-role key from Worker secrets; the key is never returned to
// the client and never stored in the repository.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class AdminError extends Error {
  constructor(reason, status = 502) {
    super(reason);
    this.reason = reason;
    this.status = status;
  }
}

function base(env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) throw new AdminError("supabase_not_configured", 503);
  return env.SUPABASE_URL.replace(/\/+$/, "");
}

function headers(env, extra = {}) {
  return {
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    "content-type": "application/json",
    accept: "application/json",
    ...extra,
  };
}

async function readJson(response) {
  const body = await response.text();
  if (!body) return null;
  try {
    return JSON.parse(body);
  } catch (_) {
    return null;
  }
}

async function request(env, path, init = {}) {
  let response;
  try {
    response = await fetch(`${base(env)}${path}`, { ...init, headers: headers(env, init.headers) });
  } catch (_) {
    throw new AdminError("supabase_unavailable", 503);
  }
  const body = await readJson(response);
  if (response.status >= 500 || response.status === 429) throw new AdminError("supabase_unavailable", 503);
  return { response, body };
}

export async function findEitaaAccount(env, eitaaUserId) {
  const id = Number(eitaaUserId);
  if (!Number.isSafeInteger(id) || id <= 0) throw new AdminError("invalid_user", 400);
  const { response, body } = await request(
    env,
    `/rest/v1/eitaa_accounts?eitaa_user_id=eq.${id}&select=*&limit=1`
  );
  if (!response.ok) throw new AdminError("account_lookup_failed", 502);
  return Array.isArray(body) ? body[0] || null : null;
}

export async function insertEitaaAccount(env, row) {
  // ignore-duplicates keeps a concurrent first login from stealing an existing link.
  const { response, body } = await request(env, "/rest/v1/eitaa_accounts?on_conflict=eitaa_user_id", {
    method: "POST",
    headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
    body: JSON.stringify(row),
  });
  if (!response.ok) throw new AdminError("account_link_failed", 502);
  return Array.isArray(body) ? body[0] || null : null;
}

export async function updateEitaaAccount(env, eitaaUserId, patch) {
  const id = Number(eitaaUserId);
  if (!Number.isSafeInteger(id) || id <= 0) throw new AdminError("invalid_user", 400);
  const { response, body } = await request(env, `/rest/v1/eitaa_accounts?eitaa_user_id=eq.${id}`, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(patch),
  });
  if (!response.ok) throw new AdminError("account_update_failed", 502);
  return Array.isArray(body) ? body[0] || null : null;
}

export async function claimEitaaAccount(env, eitaaUserId, supabaseUserId, expectedCurrentUserId) {
  // Only move the link when it still points at the account we inspected.
  const id = Number(eitaaUserId);
  if (!UUID.test(supabaseUserId) || !UUID.test(expectedCurrentUserId)) throw new AdminError("invalid_user", 400);
  const { response, body } = await request(
    env,
    `/rest/v1/eitaa_accounts?eitaa_user_id=eq.${id}&supabase_user_id=eq.${expectedCurrentUserId}`,
    {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ supabase_user_id: supabaseUserId }),
    }
  );
  if (!response.ok) throw new AdminError("account_merge_failed", 502);
  return Array.isArray(body) ? body[0] || null : null;
}

export async function getAdminUser(env, userId) {
  if (!UUID.test(userId)) throw new AdminError("invalid_user", 400);
  const { response, body } = await request(env, `/auth/v1/admin/users/${userId}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new AdminError("user_lookup_failed", 502);
  return body && typeof body.id === "string" ? body : null;
}

export async function createEitaaUser(env, { email, profile }) {
  const { response, body } = await request(env, "/auth/v1/admin/users", {
    method: "POST",
    body: JSON.stringify({
      email,
      email_confirm: true,
      user_metadata: {
        name: profile.name,
        full_name: profile.name,
        avatar_url: profile.photo_url || null,
        eitaa_username: profile.username || null,
        language_code: profile.language_code || null,
      },
      app_metadata: {
        provider: "eitaa",
        eitaa_user_id: String(profile.id),
      },
    }),
  });
  if (!response.ok || !body || typeof body.id !== "string") {
    // A concurrent first login may have created the address already.
    throw new AdminError(response.status === 422 ? "user_exists" : "user_create_failed", 502);
  }
  return body;
}

export async function updateEitaaUser(env, userId, profile) {
  if (!UUID.test(userId)) throw new AdminError("invalid_user", 400);
  const { response } = await request(env, `/auth/v1/admin/users/${userId}`, {
    method: "PUT",
    body: JSON.stringify({
      user_metadata: {
        name: profile.name,
        full_name: profile.name,
        avatar_url: profile.photo_url || null,
        eitaa_username: profile.username || null,
        language_code: profile.language_code || null,
      },
    }),
  });
  // Metadata refresh is best-effort; a failure must not block a valid login.
  return response.ok;
}

/** Server-generated magic link; the browser exchanges token_hash for a session. */
export async function createMagicLink(env, email) {
  const { response, body } = await request(env, "/auth/v1/admin/generate_link", {
    method: "POST",
    body: JSON.stringify({ type: "magiclink", email }),
  });
  if (!response.ok || !body || typeof body.hashed_token !== "string" || !body.hashed_token) {
    throw new AdminError("session_link_failed", 502);
  }
  return {
    token_hash: body.hashed_token,
    type: body.verification_type === "magiclink" ? "magiclink" : "magiclink",
  };
}

export async function readSnapshot(env, userId) {
  if (!UUID.test(userId)) throw new AdminError("invalid_user", 400);
  const { response, body } = await request(
    env,
    `/rest/v1/arkid_cloud_snapshots?user_id=eq.${userId}&select=revision,data,updated_at&limit=1`
  );
  if (!response.ok) throw new AdminError("snapshot_read_failed", 502);
  return Array.isArray(body) ? body[0] || null : null;
}

/** Copies the newest snapshot only into an empty destination account. */
export async function copySnapshotIfEmpty(env, sourceUserId, targetUserId) {
  const source = await readSnapshot(env, sourceUserId);
  if (!source || !source.data) return { copied: false, reason: "source_empty" };
  const target = await readSnapshot(env, targetUserId);
  if (target) return { copied: false, reason: "target_not_empty" };
  const revision = crypto.randomUUID();
  const { response } = await request(env, "/rest/v1/arkid_cloud_snapshots", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ user_id: targetUserId, revision, data: source.data }),
  });
  if (!response.ok) throw new AdminError("snapshot_copy_failed", 502);
  return { copied: true, revision };
}
