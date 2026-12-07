/* ★ Arkid Avatar Studio — استودیوی ساخت آواتار پیکسلی
   ------------------------------------------------------------------
   - دادهٔ آواتار فقط متنی است و هیچ فایل/تصویری آپلود نمی‌شود.
   - ذخیرهٔ محلی: localStorage (arcade_avatar_custom_v1)
   - ذخیرهٔ ابری: profiles.avatar از طریق ArkidAuth.saveAvatar (اگر وارد شده باشد)
   - تغییر با رویداد arkid-avatar-change به هاب اعلام می‌شود.
*/
(function (root) {
  'use strict';
  var KEY = 'arcade_avatar_custom_v1';
  var TABS = [
    { id: 'look', name: 'چهره', icon: '🙂' },
    { id: 'hair', name: 'مو', icon: '💇' },
    { id: 'outfit', name: 'لباس', icon: '👕' },
    { id: 'accessory', name: 'اکسسوری', icon: '🕶️' }
  ];
  var state = { cfg: null, tab: 'look', saving: false, mounted: false };

  function api() { return root.ArkidPixelAvatar; }
  function el(id) { return document.getElementById(id); }

  function readLocal() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return api() ? api().normalize(parsed) : null;
    } catch (_) { return null; }
  }

  function writeLocal(cfg) {
    try {
      if (cfg) localStorage.setItem(KEY, JSON.stringify(api().normalize(cfg)));
      else localStorage.removeItem(KEY);
    } catch (_) {}
  }

  function local(cfg) {
    state.cfg = api().normalize(cfg);
    writeLocal(state.cfg);
    root.dispatchEvent(new CustomEvent('arkid-avatar-change', { detail: { config: state.cfg } }));
  }

  function summary(cfg) {
    var c = api().normalize(cfg), cat = api().CATALOG;
    function name(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i].name; return ''; }
    return name(cat.face, c.face) + ' · موی ' + name(cat.hair, c.hair) + ' · ' + name(cat.outfit, c.outfit) +
      (c.accessory === 'none' ? '' : ' · ' + name(cat.accessory, c.accessory));
  }

  function star(cfg) { return cfg ? api().renderSVG(cfg, { size: 92 }) : ''; }

  function sheetHTML() {
    return '<div class="avs-backdrop" data-avs-close></div>' +
      '<section class="avs-sheet" role="dialog" aria-modal="true" aria-labelledby="avsTitle">' +
        '<header class="avs-head"><div><small>ARKID AVATAR</small><h2 id="avsTitle">استودیوی آواتار</h2></div>' +
          '<button class="avs-x" type="button" data-avs-close aria-label="بستن استودیو">✕</button></header>' +
        '<div class="avs-stage">' +
          '<div class="avs-preview" id="avsPreview" aria-hidden="true"></div>' +
          '<div class="avs-stage-info"><b>آواتار پیکسلی تو</b><p id="avsSummary"></p>' +
            '<div class="avs-quick"><button type="button" data-avs-random>🎲 تصادفی</button>' +
            '<button type="button" data-avs-reset>♻️ بازنشانی</button></div></div>' +
        '</div>' +
        '<nav class="avs-tabs" role="tablist" aria-label="دسته‌های آواتار">' +
          TABS.map(function (t) {
            return '<button class="avs-tab" type="button" role="tab" data-avs-tab="' + t.id + '" aria-selected="false">' +
              t.icon + ' ' + t.name + '</button>';
          }).join('') +
        '</nav>' +
        '<div class="avs-panel" id="avsPanel" role="tabpanel"></div>' +
        '<footer class="avs-foot">' +
          '<button class="avs-save" type="button" id="avsSave">ذخیرهٔ آواتار</button>' +
          '<button class="avs-classic" type="button" id="avsClassic">بازگشت به آواتارهای کلاسیک</button>' +
          '<p class="avs-status" id="avsStatus" role="status" aria-live="polite"></p>' +
        '</footer>' +
      '</section>';
  }

  function mount() {
    if (state.mounted || !document.body) return;
    var host = document.createElement('div');
    host.className = 'avs';
    host.id = 'avsModal';
    host.hidden = true;
    host.innerHTML = sheetHTML();
    document.body.appendChild(host);
    state.mounted = true;

    host.addEventListener('click', function (event) {
      if (event.target.closest('[data-avs-close]')) return close();
      var tab = event.target.closest('[data-avs-tab]');
      if (tab) { state.tab = tab.dataset.avsTab; render(); return; }
      var opt = event.target.closest('[data-avs-pick]');
      if (opt) {
        var field = opt.dataset.avsField, value = opt.dataset.avsPick;
        state.cfg[field] = value;
        render();
        return;
      }
      if (event.target.closest('[data-avs-random]')) { state.cfg = randomConfig(); render(); return; }
      if (event.target.closest('[data-avs-reset]')) { state.cfg = api().normalize(api().DEFAULT); render(); return; }
    });
    el('avsSave').addEventListener('click', save);
    el('avsClassic').addEventListener('click', classic);
    document.addEventListener('keydown', function (event) {
      if (!host.hidden && event.key === 'Escape') { event.preventDefault(); close(); }
    });
  }

  function randomConfig() {
    var cat = api().CATALOG, out = { v: api().VERSION };
    ['skin', 'face', 'eyes', 'brows', 'mouth', 'hair', 'hairColor', 'outfit', 'outfitColor', 'accessory'].forEach(function (field) {
      var list = cat[field];
      out[field] = list[Math.floor(Math.random() * list.length)].id;
    });
    return api().normalize(out);
  }

  function opts(field, list, preview, current) {
    return list.map(function (item) {
      var inner = preview ? api().renderSVG(preview(item.id), { size: 40 }) : '';
      return '<button class="avs-opt" type="button" data-avs-field="' + field + '" data-avs-pick="' + item.id +
        '" aria-pressed="' + (current === item.id) + '">' + inner + '<em>' + item.name + '</em></button>';
    }).join('');
  }

  function swatches(field, list, current) {
    return list.map(function (item) {
      return '<button class="avs-swatch" type="button" data-avs-field="' + field + '" data-avs-pick="' + item.id +
        '" aria-pressed="' + (current === item.id) + '" style="background:' + item.value + '" ' +
        'aria-label="' + item.name + '" title="' + item.name + '"></button>';
    }).join('');
  }

  function panelHTML(cfg) {
    if (state.tab === 'hair') {
      return '<div class="avs-group"><h3><span>✂️</span> مدل مو</h3><div class="avs-opts">' +
        opts('hair', api().CATALOG.hair, function (id) { return with_(cfg, { hair: id }); }, cfg.hair) + '</div></div>' +
        '<div class="avs-group"><h3><span>🎨</span> رنگ مو</h3><div class="avs-swatches">' +
        swatches('hairColor', api().CATALOG.hairColor, cfg.hairColor) + '</div></div>';
    }
    if (state.tab === 'outfit') {
      return '<div class="avs-group"><h3><span>👕</span> نوع لباس</h3><div class="avs-opts">' +
        opts('outfit', api().CATALOG.outfit, function (id) { return with_(cfg, { outfit: id }); }, cfg.outfit) + '</div></div>' +
        '<div class="avs-group"><h3><span>🎨</span> رنگ لباس</h3><div class="avs-swatches">' +
        swatches('outfitColor', api().CATALOG.outfitColor, cfg.outfitColor) + '</div></div>';
    }
    if (state.tab === 'accessory') {
      return '<div class="avs-group"><h3><span>🕶️</span> اکسسوری</h3><div class="avs-opts">' +
        opts('accessory', api().CATALOG.accessory, function (id) { return with_(cfg, { accessory: id }); }, cfg.accessory) +
        '</div></div><p style="margin:0;font-size:11px;color:#9aa7be;line-height:1.9">اکسسوری‌ها فقط ظاهری‌اند و هیچ قابلیت یا داده‌ای را باز نمی‌کنند.</p>';
    }
    return '<div class="avs-group"><h3><span>🙂</span> حالت چهره</h3><div class="avs-opts">' +
      opts('face', api().CATALOG.face, function (id) { return with_(cfg, { face: id }); }, cfg.face) + '</div></div>' +
      '<div class="avs-group"><h3><span>🎨</span> رنگ پوست</h3><div class="avs-swatches">' +
      api().CATALOG.skin.map(function (s) {
        return '<button class="avs-swatch" type="button" data-avs-field="skin" data-avs-pick="' + s.id +
          '" aria-pressed="' + (cfg.skin === s.id) + '" style="background:' + s.base + '" aria-label="' + s.name + '" title="' + s.name + '"></button>';
      }).join('') + '</div></div>' +
      '<div class="avs-group"><h3><span>👀</span> چشم‌ها</h3><div class="avs-opts">' +
      opts('eyes', api().CATALOG.eyes, function (id) { return with_(cfg, { eyes: id }); }, cfg.eyes) + '</div></div>' +
      '<div class="avs-group"><h3><span>🌿</span> ابرو</h3><div class="avs-opts">' +
      opts('brows', api().CATALOG.brows, function (id) { return with_(cfg, { brows: id }); }, cfg.brows) + '</div></div>' +
      '<div class="avs-group"><h3><span>😊</span> دهان</h3><div class="avs-opts">' +
      opts('mouth', api().CATALOG.mouth, function (id) { return with_(cfg, { mouth: id }); }, cfg.mouth) + '</div></div>';
  }

  function with_(cfg, patch) {
    var out = {};
    for (var k in cfg) out[k] = cfg[k];
    for (var p in patch) out[p] = patch[p];
    return api().normalize(out);
  }

  function render() {
    if (!state.mounted) return;
    var cfg = state.cfg;
    el('avsPreview').innerHTML = star(cfg);
    el('avsSummary').textContent = summary(cfg);
    el('avsPanel').innerHTML = panelHTML(cfg);
    Array.prototype.forEach.call(document.querySelectorAll('[data-avs-tab]'), function (tab) {
      tab.setAttribute('aria-selected', String(tab.dataset.avsTab === state.tab));
    });
  }

  function status(message, kind) {
    var box = el('avsStatus');
    if (!box) return;
    box.textContent = message || '';
    box.dataset.kind = kind || '';
  }

  function save() {
    if (state.saving) return;
    var cfg = api().normalize(state.cfg);
    local(cfg);
    status('ذخیره شد ✓', 'ok');
    var auth = root.ArkidAuth;
    if (auth && typeof auth.saveAvatar === 'function') {
      state.saving = true;
      var button = el('avsSave');
      if (button) button.disabled = true;
      Promise.resolve(auth.saveAvatar(cfg)).then(function (result) {
        if (result && result.ok === false && result.reason === 'no_session') status('ذخیره شد روی این دستگاه (برای همگام‌سازی وارد حساب شو)', 'ok');
        else status('روی حساب آرکید هم ذخیره شد ✓', 'ok');
      }).catch(function () {
        status('روی این دستگاه ذخیره شد؛ همگام‌سازی ابری انجام نشد.', 'err');
      }).finally(function () {
        state.saving = false;
        if (button) button.disabled = false;
      });
    }
  }

  function classic() {
    writeLocal(null);
    root.dispatchEvent(new CustomEvent('arkid-avatar-change', { detail: { config: null } }));
    var auth = root.ArkidAuth;
    if (auth && typeof auth.saveAvatar === 'function') {
      Promise.resolve(auth.saveAvatar(null)).catch(function () {});
    }
    close();
    if (typeof root.showToast === 'function') root.showToast('آواتارهای کلاسیک فعال شد', '🎭');
  }

  function open() {
    mount();
    state.cfg = readLocal() || api().normalize(api().DEFAULT);
    state.tab = 'look';
    var host = el('avsModal');
    host.hidden = false;
    document.documentElement.style.overflow = 'hidden';
    render();
    try { el('avsSave').focus({ preventScroll: true }); } catch (_) {}
    status('');
  }

  function close() {
    var host = el('avsModal');
    if (!host || host.hidden) return;
    host.hidden = true;
    document.documentElement.style.overflow = '';
  }

  /* --- همگام‌سازی اولیه با حساب (بدون بلاک‌کردن صفحه) --- */
  function pullFromCloud(attempt) {
    var auth = root.ArkidAuth;
    if (!auth || typeof auth.getAvatar !== 'function') {
      if (attempt < 20) setTimeout(function () { pullFromCloud(attempt + 1); }, 500);
      return;
    }
    if (readLocal()) return; /* نسخهٔ محلی اولویت دارد */
    Promise.resolve(auth.getAvatar()).then(function (remote) {
      if (!remote) return;
      var cfg = api().normalize(remote);
      writeLocal(cfg);
      root.dispatchEvent(new CustomEvent('arkid-avatar-change', { detail: { config: cfg } }));
    }).catch(function () {});
  }

  var apiOut = {
    KEY: KEY,
    open: open,
    close: close,
    getConfig: readLocal,
    save: save,
    clear: classic
  };
  root.ArkidAvatarStudio = apiOut;

  function boot() {
    if (!root.ArkidPixelAvatar) return;
    pullFromCloud(0);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})(typeof window !== 'undefined' ? window : globalThis);
