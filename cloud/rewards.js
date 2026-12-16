// ★ Arkid reward ledger bridge (جایزه‌نامه) — reads/writes public.arkid_rewards.
// The publishable key is public; every read and write is checked by Supabase
// row-level security (a player only sees their own rows, an admin manages all).
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, isConfigured } from "./config.js";

const REST = SUPABASE_URL.replace(/\/+$/, "") + "/rest/v1";
const FIELDS = "id,email,amount,reason,created_at,claimed_at";
const configured = isConfigured();

function baseHeaders() {
  return { apikey: SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" };
}

function client() {
  try {
    return window.ArkidAuth && window.ArkidAuth.getClient ? window.ArkidAuth.getClient() : null;
  } catch (err) {
    return null;
  }
}

async function session() {
  const c = client();
  if (!c) return null;
  try {
    const { data } = await c.auth.getSession();
    const s = data && data.session;
    if (!s || !s.access_token) return null;
    const user = s.user || {};
    return { token: s.access_token, email: String(user.email || "").toLowerCase(), userId: user.id || null };
  } catch (err) {
    return null;
  }
}

async function me() {
  const s = await session();
  return s ? { email: s.email, userId: s.userId } : null;
}

function authHeaders(token) {
  return Object.assign(baseHeaders(), { Authorization: "Bearer " + token });
}

/** جایزه‌های دریافت‌نشدهٔ همین کاربر (خالی اگر وارد نشده باشد). */
async function listMine() {
  if (!configured) return { items: [], signedIn: false, error: "" };
  const s = await session();
  if (!s || !s.email) return { items: [], signedIn: false, error: "" };
  try {
    const response = await fetch(
      REST + "/arkid_rewards?select=" + FIELDS + "&claimed_at=is.null&order=created_at.desc&limit=20",
      { headers: authHeaders(s.token), cache: "no-store" }
    );
    if (!response.ok) throw new Error("HTTP " + response.status);
    const rows = await response.json();
    return { items: Array.isArray(rows) ? rows : [], signedIn: true, error: "" };
  } catch (err) {
    return { items: [], signedIn: true, error: String((err && err.message) || err) };
  }
}

/** دریافت یک جایزه؛ مبلغ و ایمیل توسط بازیکن قابل تغییر نیست (RLS). */
async function claim(id) {
  if (!id) throw new Error("جایزهٔ نامعتبر است.");
  const s = await session();
  if (!s || !s.token) throw new Error("برای دریافت جایزه باید وارد حساب شوی.");
  const response = await fetch(REST + "/arkid_rewards?id=eq." + encodeURIComponent(id) + "&claimed_at=is.null", {
    method: "PATCH",
    headers: Object.assign(authHeaders(s.token), { Prefer: "return=representation" }),
    body: JSON.stringify({ claimed_at: new Date().toISOString(), claimed_by: s.userId })
  });
  if (!response.ok) throw new Error("دریافت جایزه ناموفق بود (کد " + response.status + ")");
  const rows = await response.json();
  if (!Array.isArray(rows) || !rows.length) throw new Error("این جایزه قبلاً دریافت شده است.");
  return rows[0];
}

async function isAdmin() {
  if (!configured) return false;
  const s = await session();
  if (!s || !s.token) return false;
  try {
    const response = await fetch(REST + "/arkid_admins?select=user_id&limit=1", {
      headers: authHeaders(s.token),
      cache: "no-store"
    });
    if (!response.ok) return false;
    const rows = await response.json();
    return Array.isArray(rows) && rows.length > 0;
  } catch (err) {
    return false;
  }
}

/** همهٔ جایزه‌ها برای مدیر (تازه‌ترین‌ها اول). */
async function listAll() {
  const s = await session();
  if (!s || !s.token) throw new Error("برای دیدن جایزه‌نامه باید با حساب مدیر وارد شوی.");
  const response = await fetch(REST + "/arkid_rewards?select=" + FIELDS + "&order=created_at.desc&limit=30", {
    headers: authHeaders(s.token),
    cache: "no-store"
  });
  if (!response.ok) throw new Error("خواندن جایزه‌نامه ناموفق بود (کد " + response.status + ")");
  const rows = await response.json();
  return Array.isArray(rows) ? rows : [];
}

function cleanEmail(value) {
  return String(value == null ? "" : value).trim().toLowerCase().slice(0, 200);
}

function cleanReason(value) {
  return String(value == null ? "" : value).replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 200);
}

/** ثبت جایزه برای یک ایمیل. */
async function create(input) {
  const s = await session();
  if (!s || !s.token) throw new Error("برای ثبت جایزه باید با حساب مدیر وارد شوی.");
  const email = cleanEmail(input && input.email);
  const amount = Math.round(Number(input && input.amount));
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("ایمیل بازیکن درست نیست.");
  if (!Number.isFinite(amount) || amount < 1 || amount > 100000) throw new Error("مقدار امتیاز باید بین ۱ تا ۱۰۰٫۰۰۰ باشد.");
  const payload = {
    email,
    amount,
    reason: cleanReason(input && input.reason) || "جایزهٔ مدیر",
    created_by: s.userId
  };
  const response = await fetch(REST + "/arkid_rewards", {
    method: "POST",
    headers: Object.assign(authHeaders(s.token), { Prefer: "return=representation" }),
    body: JSON.stringify(payload)
  });
  if (!response.ok) throw new Error("ثبت جایزه ناموفق بود (کد " + response.status + ")");
  const rows = await response.json();
  return Array.isArray(rows) ? rows[0] : rows;
}

async function remove(id) {
  const s = await session();
  if (!s || !s.token) throw new Error("برای حذف جایزه باید با حساب مدیر وارد شوی.");
  const response = await fetch(REST + "/arkid_rewards?id=eq." + encodeURIComponent(id), {
    method: "DELETE",
    headers: authHeaders(s.token)
  });
  if (!response.ok) throw new Error("حذف جایزه ناموفق بود (کد " + response.status + ")");
  return true;
}

window.ArkidRewards = {
  configured,
  me,
  listMine,
  claim,
  isAdmin,
  listAll,
  create,
  remove,
  ready: true
};
try {
  window.dispatchEvent(new CustomEvent("arkid:rewards-ready"));
} catch (err) {
  /* very old WebView: the UI checks for window.ArkidRewards itself */
}
