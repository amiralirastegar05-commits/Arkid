/* ★ ایتا: پیاده‌سازی دکمهٔ بازگشت رسمی کیت توسعه (BackButton)
   ------------------------------------------------------------------
   SDK فقط از آدرس رسمی در <head> بارگذاری می‌شود:
     <script src="https://developer.eitaa.com/eitaa-web-app.js" defer></script>
   این فایل هیچ SDK‌ای را کپی یا جایگزین نمی‌کند و فقط اگر همان SDK
   واقعاً وجود داشته باشد، BackButton را نمایش/مخفی می‌کند.
   در تلگرام، بله، سروش، آی‌گپ و مرورگرهای عادی این فایل کاملاً بی‌اثر است.
   ------------------------------------------------------------------
   - در هاب: پنجرهٔ arkidCanGoBack / arkidBackAction تصمیم می‌گیرند
     (مودال باز، منوی کنار، ...). در ریشه دکمه مخفی می‌شود.
   - در صفحهٔ بازی‌ها و صفحات داخلی: دکمه نمایش داده می‌شود و
     دیالوگ باز (اگر باشد) بسته می‌شود، وگرنه به هاب برمی‌گردد. */
(function () {
  'use strict';

  /* یک بار در هر صفحه: از ثبت چندبارهٔ handler جلوگیری می‌کند. */
  if (window.__arkidEitaaBack) return;
  window.__arkidEitaaBack = true;

  var visible = null;   // null = هنوز وضعیتی اعمال نشده
  var bound = false;
  var retryTimer = 0;
  var retries = 0;

  function webApp() {
    try { return window.Eitaa && window.Eitaa.WebApp ? window.Eitaa.WebApp : null; } catch (e) { return null; }
  }

  function backButton() {
    try {
      var bb = webApp() && webApp().BackButton;
      if (!bb || typeof bb.show !== 'function' || typeof bb.hide !== 'function') return null;
      return bb;
    } catch (e) { return null; }
  }

  function onHub() {
    var path = '';
    try { path = location.pathname || ''; } catch (e) { path = ''; }
    return /\/$/.test(path) || /\/index\.html?$/i.test(path);
  }

  function hubLink() {
    try {
      var link = document.querySelector('a[href$="index.html"]');
      if (link && link.href) return link.href;
    } catch (e) {}
    return 'index.html';
  }

  function wantVisible() {
    if (onHub() && typeof window.arkidCanGoBack === 'function') {
      try { return !!window.arkidCanGoBack(); } catch (e) { return false; }
    }
    return !onHub();
  }

  function fallbackBack() {
    var dialog = null;
    try { dialog = document.querySelector('dialog[open]'); } catch (e) {}
    if (dialog) {
      try { dialog.close(); return; } catch (e) {}
    }
    if (onHub()) return;
    try { location.href = hubLink(); } catch (e) {}
  }

  function goBack() {
    if (typeof window.arkidBackAction === 'function') {
      try { window.arkidBackAction(); } catch (e) { fallbackBack(); }
    } else {
      fallbackBack();
    }
    /* بعد از بسته‌شدن مودال/منو وضعیت دکمه به‌روز می‌شود. */
    setTimeout(refresh, 0);
  }

  function refresh() {
    var bb = backButton();
    if (!bb) return false;
    var want = false;
    try { want = wantVisible(); } catch (e) { want = false; }
    if (want === visible) return true;
    try {
      if (want) bb.show(); else bb.hide();
      visible = want;
    } catch (e) {}
    return true;
  }

  function bind() {
    var bb = backButton();
    if (!bb) return false;
    if (!bound) {
      bound = true;
      var app = webApp();
      var handler = function () { goBack(); };
      try {
        if (typeof bb.onClick === 'function') bb.onClick(handler);
        else if (app && typeof app.onEvent === 'function') app.onEvent('backButtonClicked', handler);
      } catch (e) {}
    }
    refresh();
    return true;
  }

  function start() {
    retries = 0;
    if (bind()) return;
    /* SDK با defer می‌آید؛ چند تلاش کوتاه کافی است و بعد از آن فقط
       اگر واقعاً لازم شد دوباره بررسی می‌کنیم. */
    retryTimer = setInterval(function () {
      retries += 1;
      if (bind() || retries > 20) { clearInterval(retryTimer); retryTimer = 0; }
    }, 250);
  }

  window.ArkidBackButton = {
    refresh: refresh,
    isAvailable: function () { return !!backButton(); },
    isVisible: function () { return visible === true; }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
  window.addEventListener('load', bind);
  /* بازگشت از bfcache یا برگشت به تب: وضعیت دکمه دوباره هماهنگ می‌شود. */
  window.addEventListener('pageshow', refresh);
})();
