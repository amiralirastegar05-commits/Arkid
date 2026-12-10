/* ★ Arkid Identity — یک نام برای همهٔ بازی‌ها
   ------------------------------------------------------------------
   هدف: بازی‌ها دیگر وسط بازی یا بعد از رکورد، اسم بازیکن را نپرسند.
   نام از پروفایل هاب (localStorage: arcade_profile.name) خوانده می‌شود.

   روش کار (بدون دست‌زدن به منطق داخلی بازی‌ها):
   ۱) کلیدهای *_last_name همان بازی‌ها با نام هاب هم‌تراز می‌شوند تا
      جدول رکورد و صفحهٔ پایان بازی همان نام را نشان دهند.
   ۲) اگر بازی مودال نام (#nameModal) را باز کند، نام هاب در ورودی
      نوشته و دکمهٔ ثبت (#nameSave) بلافاصله زده می‌شود؛ یعنی بازیکن
      چیزی نمی‌بیند و رکورد با همان نام هاب ثبت می‌شود.

   هیچ داده‌ای به سرور فرستاده نمی‌شود؛ فقط localStorage همان دامنه.
*/
(function (root) {
  'use strict';

  var HUB_KEY = 'arcade_profile';
  var LEGACY_KEY = 'rr_last_name';
  var GAME_NAME_KEYS = [
    'rr_last_name', '2048_last_name', 'ast_last_name', 'bk_last_name',
    'mk_last_name', 'mp_last_name', 'pong_last_name', 'runner_last_name',
    'tr_last_name'
  ];
  var FALLBACK = 'بازیکن آرکید';

  function clean(value) {
    return String(value == null ? '' : value)
      .replace(/[<>]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 14);
  }

  function readHubName() {
    try {
      var raw = localStorage.getItem(HUB_KEY);
      if (raw) {
        var profile = JSON.parse(raw);
        var name = clean(profile && profile.name);
        if (name) return name;
      }
    } catch (_) {}
    return '';
  }

  function readLegacyName() {
    try {
      var stored = clean(localStorage.getItem(LEGACY_KEY));
      if (stored && stored !== 'بازیکن') return stored;
    } catch (_) {}
    return '';
  }

  var NAME = readHubName() || readLegacyName() || FALLBACK;

  /* نام هاب را به بازی‌ها تزریق می‌کنیم تا هر جا «آخرین نام» خوانده می‌شود، همان باشد */
  try {
    for (var i = 0; i < GAME_NAME_KEYS.length; i++) {
      var key = GAME_NAME_KEYS[i];
      if (key === LEGACY_KEY || !localStorage.getItem(key)) localStorage.setItem(key, NAME);
    }
    localStorage.setItem(LEGACY_KEY, NAME);
  } catch (_) {}

  function isVisible(el) {
    return !!el && (el.offsetParent !== null || el.getClientRects().length > 0);
  }

  function submitName(modal) {
    var input = document.getElementById('nameInput');
    if (!input) return false;
    if (input.value !== NAME) {
      input.value = NAME;
      try { input.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
    }
    var save = document.getElementById('nameSave');
    if (save && !save.disabled) {
      try { save.click(); } catch (_) { return false; }
    }
    return true;
  }

  function check() {
    var modal = document.getElementById('nameModal');
    if (!modal || !isVisible(modal)) return;
    if (modal.dataset.arkidName === 'done') return;
    modal.dataset.arkidName = 'done';
    submitName(modal);
  }

  function boot() {
    var modal = document.getElementById('nameModal');
    if (modal) {
      var observer = new MutationObserver(function () {
        if (isVisible(modal)) {
          modal.dataset.arkidName = '';
          check();
        } else {
          modal.dataset.arkidName = '';
        }
      });
      observer.observe(modal, { attributes: true, attributeFilter: ['class', 'style', 'aria-hidden'] });
    }
    /* پشتیبان: اگر بازی مودال را با روش دیگری نشان داد */
    setInterval(check, 400);
    check();
  }

  root.ArkidIdentity = {
    name: NAME,
    get: function () { return NAME; },
    fallback: FALLBACK
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})(typeof window !== 'undefined' ? window : globalThis);
