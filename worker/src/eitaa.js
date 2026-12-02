// Eitaa mini-app initData validation (server side only).
// Docs: https://developer.eitaa.com/docs/Develop/AuthorizationViaHash
// The bot token is passed in from the Worker secret and never leaves the Worker.

const encoder = new TextEncoder();
const HEX_HASH = /^[0-9a-f]{64}$/;
const MAX_INIT_DATA_LENGTH = 8192;
export const DEFAULT_MAX_AGE_SECONDS = 86400;
export const FUTURE_SKEW_SECONDS = 300;

function text(value, max = 128) {
  return typeof value === "string" ? value.slice(0, max) : "";
}

function httpsUrl(value, max = 512) {
  const url = typeof value === "string" ? value.slice(0, max) : "";
  return /^https:\/\/[^\s]+$/i.test(url) ? url : "";
}

/** Only the fields Arkid needs; never trust or persist raw initData. */
export function sanitizeUser(raw) {
  if (!raw || typeof raw !== "object") return null;
  const id = Number(raw.id);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const first_name = text(raw.first_name, 128);
  const last_name = text(raw.last_name, 128);
  const username = text(raw.username, 64);
  const name = [first_name, last_name].filter(Boolean).join(" ") || username || "بازیکن آرکید";
  return {
    id,
    first_name,
    last_name,
    username,
    name,
    language_code: text(raw.language_code, 16),
    photo_url: httpsUrl(raw.photo_url),
    allows_write_to_pm: raw.allows_write_to_pm === true,
  };
}

/**
 * Parses initData once and builds the exact data-check-string described in the
 * docs (sorted key=value pairs joined with "\n", hash excluded).
 */
export function parseInitData(raw) {
  if (typeof raw !== "string") return { ok: false, reason: "missing_init_data" };
  const value = raw.trim();
  if (!value || value.length > MAX_INIT_DATA_LENGTH) return { ok: false, reason: "malformed_init_data" };

  let params;
  try {
    params = new URLSearchParams(value);
  } catch (_) {
    return { ok: false, reason: "malformed_init_data" };
  }

  const hashes = params.getAll("hash");
  if (hashes.length !== 1) return { ok: false, reason: "invalid_signature" };
  const hash = hashes[0].toLowerCase();
  if (!HEX_HASH.test(hash)) return { ok: false, reason: "invalid_signature" };

  const pairs = [];
  for (const [key, entry] of params) {
    if (key === "hash") continue;
    if (!key) return { ok: false, reason: "malformed_init_data" };
    pairs.push(`${key}=${entry}`);
  }
  pairs.sort();

  const authDate = Number(params.get("auth_date"));
  if (!Number.isSafeInteger(authDate) || authDate <= 0) return { ok: false, reason: "malformed_init_data" };

  let userRaw = null;
  const userField = params.get("user");
  if (userField) {
    try {
      userRaw = JSON.parse(userField);
    } catch (_) {
      return { ok: false, reason: "malformed_init_data" };
    }
  }

  return {
    ok: true,
    hash,
    authDate,
    dataCheckString: pairs.join("\n"),
    user: sanitizeUser(userRaw),
    hasUser: Boolean(userField),
  };
}

function toHex(bytes) {
  let out = "";
  for (const byte of bytes) out += byte.toString(16).padStart(2, "0");
  return out;
}

async function hmacSha256(keyBytes, message) {
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return new Uint8Array(signature);
}

/** Constant-time comparison so a wrong hash cannot be guessed byte by byte. */
export function secureEqualHex(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** step 4 and 5 of the official algorithm. */
export async function computeInitDataHash(dataCheckString, botToken) {
  const secret = await hmacSha256(encoder.encode("WebAppData"), botToken);
  return toHex(await hmacSha256(secret, dataCheckString));
}

/**
 * Validates the signature and the auth_date window.
 * Returns a stable machine reason for the client, never the token or initData.
 */
export async function validateInitData(raw, botToken, options = {}) {
  if (!botToken) return { ok: false, reason: "eitaa_not_configured" };
  const parsed = parseInitData(raw);
  if (!parsed.ok) return parsed;
  if (!parsed.user) return { ok: false, reason: "missing_user" };

  const expected = await computeInitDataHash(parsed.dataCheckString, botToken);
  if (!secureEqualHex(expected, parsed.hash)) return { ok: false, reason: "invalid_signature" };

  const now = Math.floor((options.now ?? Date.now()) / 1000);
  const maxAge = Number.isFinite(options.maxAge) && options.maxAge > 0
    ? Math.floor(options.maxAge)
    : DEFAULT_MAX_AGE_SECONDS;
  if (parsed.authDate > now + FUTURE_SKEW_SECONDS) return { ok: false, reason: "auth_date_in_future" };
  if (now - parsed.authDate > maxAge) return { ok: false, reason: "expired" };

  return { ok: true, user: parsed.user, authDate: parsed.authDate, hash: parsed.hash };
}
