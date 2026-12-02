// Eitaa single sign-on for Arkid.
//
// The browser only forwards the signed initData string to the Arkid Worker.
// Hash validation, auth_date checks, account creation, account linking and the
// welcome message all happen server-side with secrets that never reach this file.
// Outside Eitaa (or when the SDK is missing) every function here is a no-op.
import { API_BASE_URL, isConfigured } from './config.js';

// Test hook only; production always waits the documented window.
const SDK_WAIT_MS = Number(window.__ARKID_EITAA_WAIT_MS) >= 0 ? Number(window.__ARKID_EITAA_WAIT_MS) : 8000;
const state = {
  status: 'idle',
  reason: '',
  isEitaa: false,
  loginStarted: false,
  profile: null
};

let readyResolve;
export const ready = new Promise(resolve => { readyResolve = resolve; });

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

function webApp() {
  try { return window.Eitaa && window.Eitaa.WebApp ? window.Eitaa.WebApp : null; } catch (_) { return null; }
}

function readInitData() {
  try {
    const app = webApp();
    const value = app && app.initData;
    return typeof value === 'string' && value.trim() ? value.trim() : '';
  } catch (_) { return ''; }
}

async function waitForInitData() {
  const first = readInitData();
  if (first) return first;
  const started = Date.now();
  while (Date.now() - started < SDK_WAIT_MS) {
    await wait(200);
    const value = readInitData();
    if (value) return value;
  }
  return '';
}

async function waitForAuth() {
  if (window.ArkidAuth) return window.ArkidAuth;
  const started = Date.now();
  while (Date.now() - started < SDK_WAIT_MS) {
    await wait(100);
    if (window.ArkidAuth) return window.ArkidAuth;
  }
  return null;
}

async function currentSession(auth) {
  try {
    const { data } = await auth.getSession();
    return data?.session || null;
  } catch (_) { return null; }
}

function publish(status, extra = {}) {
  state.status = status;
  Object.assign(state, extra);
  try {
    window.dispatchEvent(new CustomEvent('arkid-eitaa-state', { detail: { ...state } }));
  } catch (_) {}
}

async function post(path, body, accessToken) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
    },
    body: JSON.stringify(body),
    cache: 'no-store',
    credentials: 'omit'
  });
  let payload = null;
  try { payload = await response.json(); } catch (_) {}
  return { ok: response.ok, status: response.status, payload: payload || {} };
}

async function signInWithEitaa() {
  if (state.loginStarted) return { ok: false, reason: 'already_running' };
  state.loginStarted = true;
  publish('waiting');

  if (!isConfigured() || !API_BASE_URL) {
    publish('unavailable', { reason: 'not_configured' });
    return { ok: false, reason: 'not_configured' };
  }

  const initData = await waitForInitData();
  if (!initData) {
    // Plain browsers, Telegram, Bale, Soroush and offline visits land here.
    publish('no_sdk');
    return { ok: false, reason: 'no_sdk' };
  }

  state.isEitaa = true;
  const auth = await waitForAuth();
  if (!auth) {
    publish('unavailable', { reason: 'auth_unavailable' });
    return { ok: false, reason: 'auth_unavailable' };
  }

  if (await currentSession(auth)) {
    // Never replace an existing session automatically; linking is explicit.
    publish('session_exists');
    return { ok: true, existing: true };
  }

  publish('signing_in');
  let result;
  try {
    result = await post('/v1/eitaa/login', { initData });
  } catch (_) {
    publish('failed', { reason: 'network' });
    return { ok: false, reason: 'network' };
  }

  if (!result.ok || !result.payload.token_hash) {
    publish('failed', { reason: result.payload.reason || result.payload.error || 'invalid_init_data' });
    return { ok: false, reason: result.payload.reason || 'invalid_init_data' };
  }

  const profile = result.payload.profile || null;
  try {
    const { error } = await auth.getClient().auth.verifyOtp({
      type: result.payload.type === 'magiclink' ? 'magiclink' : 'magiclink',
      token_hash: result.payload.token_hash
    });
    if (error) throw error;
  } catch (_) {
    publish('failed', { reason: 'session_exchange_failed' });
    return { ok: false, reason: 'session_exchange_failed' };
  }

  publish('signed_in', { profile });
  return { ok: true };
}

/** Links the current e-mail session to the Eitaa identity (explicit user action). */
async function linkEitaa() {
  const initData = readInitData() || (await waitForInitData());
  if (!initData) return { ok: false, reason: 'no_sdk' };
  const auth = await waitForAuth();
  if (!auth) return { ok: false, reason: 'auth_unavailable' };
  const session = await currentSession(auth);
  const token = session?.access_token;
  if (!token) return { ok: false, reason: 'no_session' };

  let result;
  try {
    result = await post('/v1/eitaa/link', { initData }, token);
  } catch (_) {
    return { ok: false, reason: 'network' };
  }
  if (!result.ok) return { ok: false, reason: result.payload.error || 'link_failed' };
  return {
    ok: true,
    merged: Boolean(result.payload.merged),
    snapshotCopied: Boolean(result.payload.snapshot && result.payload.snapshot.copied)
  };
}

function canLink() {
  return Boolean(readInitData()) && Boolean(window.ArkidAuth);
}

async function isLinkedSession() {
  const auth = window.ArkidAuth;
  if (!auth) return false;
  const session = await currentSession(auth);
  return session?.user?.app_metadata?.provider === 'eitaa';
}

window.ArkidEitaaAuth = Object.freeze({
  ready,
  state,
  isEitaa: () => Boolean(readInitData()),
  canLink,
  isLinkedSession,
  signIn: signInWithEitaa,
  link: linkEitaa
});

signInWithEitaa().finally(() => readyResolve(state));
