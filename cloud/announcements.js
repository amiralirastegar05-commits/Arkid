// ★ Arkid announcements bridge — reads public announcements from Supabase and
// lets a signed-in admin publish new ones. Only the publishable (public) key
// lives here; every write still passes Supabase row-level security.
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, isConfigured } from "./config.js";

const REST = SUPABASE_URL.replace(/\/+$/, "") + "/rest/v1";
const CACHE_KEY = "arkid_announcements_v1";
const FIELD_SET = "id,title,body,kind,link,pinned,published_at";
const configured = isConfigured();

function readCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.items)) return null;
    return parsed;
  } catch (err) {
    return null;
  }
}

function writeCache(items) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), items }));
  } catch (err) {
    /* quota / private mode: the app still works, it just cannot keep a copy */
  }
}

function baseHeaders() {
  return { apikey: SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" };
}

async function accessToken() {
  try {
    const client = window.ArkidAuth && window.ArkidAuth.getClient ? window.ArkidAuth.getClient() : null;
    if (!client) return null;
    const { data } = await client.auth.getSession();
    return (data && data.session && data.session.access_token) || null;
  } catch (err) {
    return null;
  }
}

async function currentUserId() {
  try {
    const client = window.ArkidAuth && window.ArkidAuth.getClient ? window.ArkidAuth.getClient() : null;
    if (!client) return null;
    const { data } = await client.auth.getUser();
    return (data && data.user && data.user.id) || null;
  } catch (err) {
    return null;
  }
}

function sortItems(items) {
  return (Array.isArray(items) ? items.slice() : []).sort(function (a, b) {
    if (!!b.pinned !== !!a.pinned) return b.pinned ? 1 : -1;
    return (Date.parse(b.published_at) || 0) - (Date.parse(a.published_at) || 0);
  });
}

/** Counts announcements newer than the given ISO timestamp. */
function unreadCount(items, seenAtISO) {
  const seen = Date.parse(seenAtISO || "") || 0;
  return (Array.isArray(items) ? items : []).filter(function (item) {
    return (Date.parse(item && item.published_at) || 0) > seen;
  }).length;
}

async function list(options) {
  const force = !!(options && options.force);
  const cache = readCache();
  const offlineNow = typeof navigator !== "undefined" && navigator.onLine === false;
  if (!configured || (offlineNow && !force)) {
    return { items: sortItems(cache ? cache.items : []), at: (cache && cache.at) || 0, source: "cache", offline: offlineNow };
  }
  try {
    const response = await fetch(REST + "/arkid_announcements?select=" + FIELD_SET + "&order=pinned.desc,published_at.desc&limit=40", {
      headers: baseHeaders(),
      cache: "no-store"
    });
    if (!response.ok) throw new Error("HTTP " + response.status);
    const items = sortItems(await response.json());
    writeCache(items);
    return { items, at: Date.now(), source: "network", offline: false };
  } catch (err) {
    return {
      items: sortItems(cache ? cache.items : []),
      at: (cache && cache.at) || 0,
      source: "cache",
      offline: offlineNow,
      error: String((err && err.message) || err)
    };
  }
}

async function isAdmin() {
  if (!configured) return false;
  const token = await accessToken();
  if (!token) return false;
  try {
    const response = await fetch(REST + "/arkid_admins?select=user_id&limit=1", {
      headers: Object.assign(baseHeaders(), { Authorization: "Bearer " + token }),
      cache: "no-store"
    });
    if (!response.ok) return false;
    const rows = await response.json();
    return Array.isArray(rows) && rows.length > 0;
  } catch (err) {
    return false;
  }
}

function cleanText(value, max) {
  return String(value == null ? "" : value).replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
}

async function create(input) {
  const token = await accessToken();
  if (!token) throw new Error("برای نوشتن اعلان باید با حساب مدیر وارد شوی.");
  const title = cleanText(input && input.title, 120);
  const body = cleanText(input && input.body, 2000);
  if (!title || !body) throw new Error("عنوان و متن اعلان لازم است.");
  const kind = ["info", "update", "event", "warning"].indexOf(input && input.kind) >= 0 ? input.kind : "info";
  const payload = {
    title,
    body,
    kind,
    pinned: !!(input && input.pinned),
    link: input && input.link ? cleanText(input.link, 300) : null,
    created_by: await currentUserId()
  };
  const response = await fetch(REST + "/arkid_announcements", {
    method: "POST",
    headers: Object.assign(baseHeaders(), { Authorization: "Bearer " + token, Prefer: "return=representation" }),
    body: JSON.stringify(payload)
  });
  if (!response.ok) throw new Error("ثبت اعلان ناموفق بود (کد " + response.status + ")");
  const rows = await response.json();
  return Array.isArray(rows) ? rows[0] : rows;
}

async function remove(id) {
  const token = await accessToken();
  if (!token) throw new Error("برای حذف اعلان باید با حساب مدیر وارد شوی.");
  const response = await fetch(REST + "/arkid_announcements?id=eq." + encodeURIComponent(id), {
    method: "DELETE",
    headers: Object.assign(baseHeaders(), { Authorization: "Bearer " + token })
  });
  if (!response.ok) throw new Error("حذف اعلان ناموفق بود (کد " + response.status + ")");
  return true;
}

window.ArkidAnnouncements = {
  configured,
  list,
  isAdmin,
  create,
  remove,
  unreadCount,
  readCache,
  ready: true
};
try {
  window.dispatchEvent(new CustomEvent("arkid:announcements-ready"));
} catch (err) {
  /* very old WebView: the UI polls for window.ArkidAnnouncements instead */
}
