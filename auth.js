(() => {
  'use strict';

  let configured = false;
  let auth = null;
  let session = null;
  let mode = 'signin';
  let authListenersBound = false;

  const esc = value => String(value || '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);

  function userLabel(user) {
    if (!user) return configured ? 'ورود / ثبت‌نام' : 'موقتاً در دسترس نیست';
    const name = user.user_metadata?.name || user.user_metadata?.full_name || '';
    const email = typeof user.email === 'string' ? user.email : '';
    const synthetic = email.endsWith('@users.arkid.app');
    if (email && !synthetic) return email;
    if (name) return name;
    return user.app_metadata?.provider === 'eitaa' ? 'حساب ایتا' : 'حساب آرکید';
  }

  function isEitaaSession(user) {
    return user?.app_metadata?.provider === 'eitaa';
  }

  function eitaaAutoState() {
    try { return window.ArkidEitaaAuth?.state || null; } catch (_) { return null; }
  }

  function eitaaNotes(user) {
    if (isEitaaSession(user)) {
      return '<p class="arkid-auth-note">این حساب از طریق ایتا ساخته شده و در هر بازدید بدون ورود دوباره فعال می‌شود.</p>';
    }
    let canLink = false;
    try { canLink = !!window.ArkidEitaaAuth?.canLink?.(); } catch (_) {}
    const auto = eitaaAutoState();
    const eitaa = (() => { try { return !!window.ArkidEitaaAuth?.isEitaa?.(); } catch (_) { return false; } })();
    if (canLink) {
      return '<div class="arkid-auth-actions"><button class="arkid-auth-btn" id="arkidEitaaLink" type="button">اتصال این حساب به ایتا</button></div>' +
        '<p class="arkid-auth-note">با اتصال، همین حساب با هویت ایتای شما شناخته می‌شود. اگر پیشرفت قبلی در حساب ایتا باشد و این حساب پشتیبان نداشته باشد، به آن منتقل می‌شود و چیزی پاک نمی‌شود.</p>';
    }
    if (eitaa && auto && auto.status === 'failed') {
      return '<p class="arkid-auth-note">ورود خودکار ایتا انجام نشد. اگر اطلاعات ورود ایتا منقضی شده باشد، برنامک را دوباره باز کنید؛ می‌توانید با ایمیل هم وارد شوید.</p>';
    }
    return '';
  }

  function updateBackupNotice() {
    const notice = document.getElementById('backupNotice');
    if (!notice) return;
    const user = session?.user?.id;
    let state = 'unknown', dismissed = false;
    try {
      state = window.ArkidHubEnhancements.backupState(localStorage, user);
      const snooze = JSON.parse(localStorage.getItem('arkid_backup_snooze_v1') || 'null');
      dismissed = !!(snooze && snooze.user === user && Number.isFinite(snooze.until) && snooze.until > Date.now());
    } catch (_) {}
    notice.hidden = !user || state === 'recent' || dismissed;
    document.getElementById('backupNoticeText').textContent = state === 'old' ? 'بیش از یک هفته از آخرین پشتیبان تأییدشده در این دستگاه گذشته است. پشتیبان دستی است.' : 'زمان آخرین پشتیبان تأییدشده در این دستگاه مشخص نیست. پشتیبان دستی است.';
  }

  function setMenuState(user) {
    const label = document.querySelector('#arkidAccountButton .arkid-account-state');
    if (label) label.textContent = userLabel(user);
    const button = document.getElementById('arkidAccountButton');
    if (button) button.setAttribute('aria-label', user ? `حساب ${userLabel(user)}` : 'ورود یا ساخت حساب آرکید');
    updateBackupNotice();
  }

  function setStatus(message, kind = '') {
    const status = document.getElementById('arkidAuthStatus');
    if (!status) return;
    status.textContent = message;
    status.dataset.kind = kind;
  }

  function setBusy(busy) {
    document.querySelectorAll('#arkidAuthDialog button').forEach(button => {
      if (button.dataset.keepEnabled !== 'true') button.disabled = busy;
    });
    const submit = document.getElementById('arkidAuthSubmit');
    if (submit) submit.textContent = busy ? 'در حال انجام…' : (mode === 'signup' ? 'ساخت حساب' : 'ورود به حساب');
  }

  function render() {
    const dialog = document.getElementById('arkidAuthDialog');
    if (!dialog) return;
    const title = session ? 'حساب آرکید' : (mode === 'signup' ? 'ساخت حساب آرکید' : 'ورود به آرکید');
    const body = session ? `
      <div class="arkid-auth-account"><span class="arkid-auth-avatar pixel-avatar" id="arkidAuthAvatar" role="img" aria-label="آواتار شما"></span><strong>${esc(session.user?.user_metadata?.name || session.user?.user_metadata?.full_name || 'بازیکن آرکید')}</strong><small dir="ltr">${esc(typeof session.user?.email === 'string' && !session.user.email.endsWith('@users.arkid.app') ? session.user.email : 'ایتا · خودکار')}</small></div>
      <p class="arkid-auth-note">ورود شما فعال است. پیشرفت به‌طور پیش‌فرض محلی است. پشتیبان ابری دستی است و اطلاعات به‌طور خودکار ادغام نمی‌شوند.</p>
      <p class="arkid-auth-note">پیش از پشتیبان، بازی‌ها و برگه‌های دیگر را ببند. این داده‌ها به حساب فعلی تعلق خواهند گرفت.</p>
      <div class="arkid-auth-actions"><button class="arkid-auth-btn" id="arkidCloudUpload" type="button">پشتیبان ابری</button><a class="arkid-auth-btn" id="arkidCloudRestore" href="cloud/restore.html">بازیابی یا جایگزینی پیشرفت</a></div>
      ${eitaaNotes(session.user)}
      <div class="arkid-auth-actions"><button class="arkid-auth-btn" id="arkidSignOut" type="button">خروج از حساب</button></div>
      <p id="arkidAuthStatus" class="arkid-auth-status" role="status" aria-live="polite"></p>` : `
      <p class="arkid-auth-copy">${mode === 'signup' ? 'با ایمیل و گذرواژه حساب بساز؛ ممکن است لازم باشد ایمیلت را تأیید کنی.' : (auth?.supportsGoogle?.() ? 'با ایمیل و گذرواژه وارد شو یا از ورود گوگل استفاده کن.' : 'با ایمیل و گذرواژه وارد شو.')}</p>
      ${(() => { try { return window.ArkidEitaaAuth?.isEitaa?.() ? '<p class="arkid-auth-note">داخل ایتا هستی؛ ورود به‌صورت خودکار انجام می‌شود. اگر خودکار وارد نشدی، می‌توانی همین‌جا با ایمیل وارد شوی.</p>' : ''; } catch (_) { return ''; } })()}
      <form class="arkid-auth-form" id="arkidAuthForm">
        ${mode === 'signup' ? '<label>نام نمایشی<input name="displayName" type="text" maxlength="40" autocomplete="nickname" required></label>' : ''}
        <label>ایمیل<input name="email" type="email" autocomplete="email" required></label>
        <label>گذرواژه<input name="password" type="password" minlength="8" autocomplete="${mode === 'signup' ? 'new-password' : 'current-password'}" required></label>
        <div class="arkid-auth-actions"><button class="arkid-auth-btn primary" id="arkidAuthSubmit" type="submit">${mode === 'signup' ? 'ساخت حساب' : 'ورود به حساب'}</button>
        ${auth?.supportsGoogle?.() ? '<button class="arkid-auth-btn" id="arkidGoogleSignIn" type="button">ادامه با Google</button>' : ''}</div>
      </form>
      <p id="arkidAuthStatus" class="arkid-auth-status" role="status" aria-live="polite"></p>
      ${configured ? '' : '<p class="arkid-auth-note">اتصال حساب آرکید هنوز در دسترس نیست. کمی بعد دوباره تلاش کن.</p>'}
      <button class="arkid-auth-toggle" id="arkidAuthToggle" type="button">${mode === 'signup' ? 'از قبل حساب داری؟ ورود' : 'حساب نداری؟ ثبت‌نام'}</button>
      <a class="arkid-auth-restore" href="cloud/restore.html">پیشرفت قبلی داری؟ بازیابی پشتیبان ←</a>`;
    dialog.innerHTML = `<section class="arkid-auth"><header class="arkid-auth-head"><div class="arkid-auth-brand"><span class="arkid-auth-icon" aria-hidden="true">✦</span><div><small dir="ltr">ARKID ACCOUNT</small><h2 id="arkidAuthTitle">${title}</h2></div></div><button class="arkid-auth-close" id="arkidAuthClose" type="button" aria-label="بستن">✕</button></header>${body}</section>`;

    const avatarSlot = document.getElementById('arkidAuthAvatar');
    if (avatarSlot && typeof window.arkidPaintAvatar === 'function') window.arkidPaintAvatar(avatarSlot);
    document.getElementById('arkidAuthClose').addEventListener('click', () => dialog.close());
    document.getElementById('arkidAuthToggle')?.addEventListener('click', () => {
      mode = mode === 'signup' ? 'signin' : 'signup';
      render();
    });
    document.getElementById('arkidAuthForm')?.addEventListener('submit', submitEmailForm);
    document.getElementById('arkidGoogleSignIn')?.addEventListener('click', signInWithGoogle);
    document.getElementById('arkidSignOut')?.addEventListener('click', signOut);
    document.getElementById('arkidEitaaLink')?.addEventListener('click', linkEitaaAccount);
    document.getElementById('arkidCloudUpload')?.addEventListener('click', uploadCloud);
    document.getElementById('arkidCloudRestore')?.addEventListener('click', event => {
      if (!window.arkidHasVolatileData?.()) return;
      event.preventDefault();
      setStatus('بخشی از پیشرفت فقط در حافظه است؛ پیش از خروج از این صفحه از آن نسخه پشتیبان بگیر.', 'error');
    });
    setBusy(false);
  }

  async function submitEmailForm(event) {
    event.preventDefault();
    if (!auth || !configured) return setStatus('ورود در حال حاضر در دسترس نیست. کمی بعد دوباره تلاش کن.', 'error');
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') || '').trim();
    const password = String(form.get('password') || '');
    setBusy(true);
    setStatus(mode === 'signup' ? 'در حال ساخت حساب…' : 'در حال ورود…');
    try {
      let result;
      if (mode === 'signup') {
        const displayName = String(form.get('displayName') || '').trim();
        result = await auth.signUp(email, password, displayName);
        if (result.error) throw result.error;
        if (result.data.session) {
          session = result.data.session;
          setMenuState(session.user);
          render();
          return setStatus('حساب ساخته شد و وارد شدی.', 'success');
        }
        setStatus('حساب ساخته شد. لینک تأیید را از ایمیلت باز کن، سپس وارد شو.', 'success');
      } else {
        result = await auth.signIn(email, password);
        if (result.error) throw result.error;
        session = result.data.session;
        setMenuState(session?.user);
        render();
        setStatus('با موفقیت وارد شدی.', 'success');
      }
    } catch (error) {
      setStatus(window.ArkidMessages.message(error, 'login'), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function signInWithGoogle() {
    if (!auth || !configured) return setStatus('ورود در حال حاضر در دسترس نیست. کمی بعد دوباره تلاش کن.', 'error');
    setBusy(true);
    try {
      const { error } = await auth.signInWithGoogle();
      if (error) throw error;
    } catch (error) {
      setStatus(window.ArkidMessages.message(error, 'login'), 'error');
      setBusy(false);
    }
  }

  async function linkEitaaAccount() {
    if (!window.ArkidEitaaAuth?.link) return;
    setBusy(true);
    setStatus('در حال اتصال حساب به ایتا…');
    try {
      const result = await window.ArkidEitaaAuth.link();
      if (!result.ok) {
        const reasons = {
          no_sdk: 'این صفحه داخل ایتا باز نشده است؛ برای اتصال، برنامک را از ایتا باز کن.',
          no_session: 'برای اتصال، ابتدا با ایمیل و گذرواژه وارد شو.',
          linked_to_another_account: 'این هویت ایتا قبلاً به حساب دیگری وصل شده است. برای جلوگیری از جابه‌جایی پیشرفت، هیچ تغییری انجام نشد.',
          merge_conflict: 'اتصال انجام نشد چون وضعیت حساب هم‌زمان تغییر کرد. دوباره تلاش کن.',
          network: 'اتصال اینترنت را بررسی کن و دوباره تلاش کن.',
          auth_unavailable: 'اتصال حساب کمی بعد دوباره در دسترس می‌شود.'
        };
        return setStatus(reasons[result.reason] || 'اتصال به ایتا انجام نشد. دوباره تلاش کن.', 'error');
      }
      setStatus(result.merged ? (result.snapshotCopied ? 'حساب ایتا به این حساب وصل شد و پیشرفت قبلی آن هم منتقل شد.' : 'حساب ایتا به این حساب وصل شد. پیشرفت قبلی دست‌نخورده باقی ماند.') : 'حساب ایتا به این حساب وصل شد.', 'success');
      render();
    } catch (error) {
      setStatus(window.ArkidMessages.message(error), 'error');
    } finally { setBusy(false); }
  }

  async function signOut() {
    if (!auth || !configured) return;
    setBusy(true);
    try {
      const { error } = await auth.signOut();
      if (error) throw error;
      session = null;
      setMenuState(null);
      mode = 'signin';
      render();
      setStatus('از حساب خارج شدی.', 'success');
    } catch (error) {
      setStatus(window.ArkidMessages.message(error), 'error');
    } finally { setBusy(false); }
  }

  async function uploadCloud() {
    if (!session?.user?.id) return;
    if (window.arkidHasVolatileData?.()) return setStatus('برخی داده‌ها فقط در حافظه هستند؛ فضای ذخیره‌سازی را بررسی کن و پیش از بستن صفحه نسخه پشتیبان بگیر.', 'error');
    if (!confirm('پشتیبان‌گیری دستی از داده‌های محلی برای این حساب؟ همه بازی‌ها و برگه‌های دیگر را ببندید. در صورت تعارض، هیچ داده‌ای بازنویسی نمی‌شود.')) return;
    const user = session.user.id;
    setBusy(true);
    setStatus('در حال ذخیره پشتیبان…');
    try {
      const result = await auth.snapshots.upload(auth.getClient(), user, localStorage);
      if (window.arkidHasVolatileData?.()) return setStatus('پشتیبان ذخیره شد، اما داده‌های جدید فقط در حافظه هستند؛ پیش از بستن صفحه از آن‌ها نسخه بگیر.', 'error');
      if (!result.localChanged && session?.user?.id === user) {
        try { window.ArkidHubEnhancements.recordBackup(localStorage, user); } catch (_) {}
        updateBackupNotice();
      }
      setStatus(result.localChanged ? 'پشتیبان ذخیره شد، اما داده محلی در حین ذخیره تغییر کرد؛ دوباره پشتیبان بگیر.' : 'پشتیبان ابری ذخیره شد.', 'success');
    } catch (error) {
      setStatus(window.ArkidMessages.message(error, 'upload'), 'error');
    } finally { setBusy(false); }
  }

  function openDialog() {
    const dialog = document.getElementById('arkidAuthDialog');
    if (!dialog.open) {
      render();
      dialog.showModal();
      document.getElementById('arkidAuthClose').focus();
    }
  }

  function init() {
    window.addEventListener('arkid-eitaa-state', () => {
      setMenuState(session?.user);
      if (document.getElementById('arkidAuthDialog')?.open) render();
    });
    const noticeOpen = document.getElementById('backupNoticeOpen');
    if (noticeOpen && !noticeOpen.dataset.bound) {
      noticeOpen.dataset.bound = 'true';
      noticeOpen.addEventListener('click', openDialog);
      document.getElementById('backupNoticeDismiss').addEventListener('click', () => {
        try { localStorage.setItem('arkid_backup_snooze_v1', JSON.stringify({user:session?.user?.id, until:Date.now()+86400000})); } catch (_) {}
        document.getElementById('backupNotice').hidden = true;
      });
      window.addEventListener('storage', updateBackupNotice);
      window.addEventListener('focus', updateBackupNotice);
    }
    const sideMenu = document.querySelector('.side-menu-panel');
    const profileButton = sideMenu?.querySelector('[data-action="profile"]');
    if (sideMenu && profileButton && !document.getElementById('arkidAccountButton')) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'sm-item';
      button.id = 'arkidAccountButton';
      button.innerHTML = '<span aria-hidden="true">🔐</span><span>حساب آرکید</span><span class="arkid-account-state"></span>';
      profileButton.after(button);
      button.addEventListener('click', event => {
        event.stopPropagation();
        if (typeof window.closeSideMenu === 'function') window.closeSideMenu();
        openDialog();
      });

      const dialog = document.createElement('dialog');
      dialog.id = 'arkidAuthDialog';
      dialog.setAttribute('aria-labelledby', 'arkidAuthTitle');
      dialog.addEventListener('click', event => {
        if (event.target === dialog) dialog.close();
      });
      document.body.append(dialog);
    }
    if (!sideMenu || !profileButton) return;
    if (!window.ArkidAuth) {
      window.addEventListener('arkid-auth-ready', init, { once: true });
      return setMenuState(null);
    }
    auth = window.ArkidAuth;
    configured = auth.isConfigured();
    setMenuState(null);
    if (!configured || authListenersBound) return;
    authListenersBound = true;
    auth.getSession().then(({ data, error }) => {
      if (error) setStatus(window.ArkidMessages.message(error), 'error');
      session = data?.session || null;
      setMenuState(session?.user);
      if (document.getElementById('arkidAuthDialog')?.open) render();
    });
    auth.onAuthStateChange((event, nextSession) => {
      session = nextSession;
      setMenuState(session?.user);
      if (event === 'SIGNED_IN' && document.getElementById('arkidAuthDialog')?.open) render();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
