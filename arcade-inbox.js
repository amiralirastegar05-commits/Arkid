/* ★ Arkid Inbox — «اعلان‌ها» در همان زنگولهٔ هدر.
   تب اول: اعلان‌های مدیر (از Supabase) · تب دوم: دستاوردها.
   برای مدیر: فرم نوشتن اعلان + حذف. بدون هیچ کلید مخفی در مرورگر. */
(function () {
  "use strict";

  var SEEN_KEY = "arkid_ann_seen_at";
  var NOTIFIED_KEY = "arkid_ann_notified_at";
  var MODAL_ID = "inboxModal";
  var state = { tab: "ann", items: [], admin: false, loading: false, source: "cache", error: "", busy: false, composer: false, rewards: [], ledger: [], rewardBusy: false, ledgerBusy: false, ledgerError: "" };
  var TAP_WINDOW_MS = 3500, TAP_COUNT = 5;
  var taps = { count: 0, last: 0 };
  var pollTimer = 0;

  function api() {
    return window.ArkidAnnouncements || null;
  }

  function hub() {
    return window.ArkidHub || null;
  }

  function rewardsApi() {
    return window.ArkidRewards || null;
  }

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function num(value) {
    try {
      var h = hub();
      if (h && typeof h.faNum === "function") return h.faNum(value);
      if (typeof window.faNum === "function") return window.faNum(value);
    } catch (err) {}
    return String(value).replace(/[0-9]/g, function (d) { return "۰۱۲۳۴۵۶۷۸۹"[Number(d)]; });
  }

  function lsGet(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw == null ? fallback : raw;
    } catch (err) {
      return fallback;
    }
  }

  function lsSet(key, value) {
    try { localStorage.setItem(key, String(value)); } catch (err) {}
  }

  function toast(text, icon) {
    try {
      var h = hub();
      if (h && typeof h.showToast === "function") { h.showToast(text, icon || "🔔", "short"); return; }
      if (typeof window.showToast === "function") { window.showToast(text, icon || "🔔", "short"); return; }
    } catch (err) {}
  }

  function faDate(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    try {
      return d.toLocaleDateString("fa-IR", { year: "numeric", month: "long", day: "numeric" });
    } catch (err) {
      return num(d.getFullYear() + "/" + (d.getMonth() + 1) + "/" + d.getDate());
    }
  }

  var KIND_LABEL = { info: "اطلاع‌رسانی", update: "به‌روزرسانی", event: "رویداد", warning: "هشدار" };

  function cachedItems() {
    var a = api();
    if (!a) return [];
    var cache = a.readCache ? a.readCache() : null;
    return cache && Array.isArray(cache.items) ? cache.items : [];
  }

  function unreadCount() {
    var a = api();
    if (!a) return 0;
    return a.unreadCount(cachedItems(), lsGet(SEEN_KEY, ""));
  }

  function markSeen(items) {
    var newest = 0;
    (items || []).forEach(function (item) {
      var t = Date.parse(item && item.published_at) || 0;
      if (t > newest) newest = t;
    });
    if (newest) lsSet(SEEN_KEY, new Date(newest).toISOString());
    updateBadge();
  }

  function updateBadge() {
    var bell = document.getElementById("auBell");
    if (!bell) return;
    var unread = unreadCount();
    var achSeen = 0;
    try {
      var h = hub();
      achSeen = h && typeof h.safeXP === "function" ? h.safeXP(lsGet("arcade_notification_seen", 0)) : Number(lsGet("arcade_notification_seen", 0)) || 0;
    } catch (err) {}
    var achTotal = 0;
    try { var h2 = hub(); achTotal = h2 && h2.achievements ? Object.keys(h2.achievements()).length : 0; } catch (err) {}
    var total = unread + Math.max(0, achTotal - achSeen) + (state.rewards ? state.rewards.length : 0);
    bell.classList.toggle("au-unread", total > 0);
    var badge = bell.querySelector("b");
    if (badge) badge.textContent = total > 0 ? num(total) : "";
    bell.setAttribute("aria-label", total > 0 ? num(total) + " اعلان خوانده‌نشده" : "اعلان‌ها");

  }

  /* ---------- modal ---------- */

  function ensureModal() {
    if (document.getElementById(MODAL_ID)) return document.getElementById(MODAL_ID);
    var wrap = document.createElement("div");
    wrap.className = "about-modal wide-modal";
    wrap.id = MODAL_ID;
    wrap.innerHTML =
      '<div class="about-backdrop"></div>' +
      '<div class="about-card lg-glass" role="dialog" aria-modal="true" aria-labelledby="inboxTitle" tabindex="-1">' +
        '<button class="about-close" data-close="' + MODAL_ID + '" type="button" aria-label="بستن">✕</button>' +
        '<div class="about-head"><h2 id="inboxTitle">اعلان‌ها</h2></div>' +
        '<div class="inbox-tabs" role="tablist" aria-label="بخش اعلان‌ها">' +
          '<button type="button" role="tab" data-inbox-tab="ann" aria-selected="true">🔔 اعلان‌ها</button>' +
          '<button type="button" role="tab" data-inbox-tab="ach" aria-selected="false">🏆 دستاوردها</button>' +
        "</div>" +
        '<div id="inboxBody" class="inbox-body"></div>' +
      "</div>";
    document.body.appendChild(wrap);
    wrap.addEventListener("click", onClick);
    injectStyle();
    return wrap;
  }

  function injectStyle() {
    if (document.getElementById("inboxStyle")) return;
    var style = document.createElement("style");
    style.id = "inboxStyle";
    style.textContent =
      ".inbox-tabs{display:flex;gap:8px;margin:0 0 12px}" +
      ".inbox-tabs button{flex:1;min-height:38px;border-radius:12px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);color:#cfd9ea;font:inherit;font-size:12px;font-weight:800;cursor:pointer}" +
      ".inbox-tabs button[aria-selected=\"true\"]{background:rgba(245,197,24,.16);border-color:rgba(245,197,24,.55);color:#ffe9a8}" +
      "#inboxModal .about-card{height:auto;max-height:min(88vh,760px);overflow:auto;display:flex;flex-direction:column;margin:auto}" +
      ".inbox-body{max-height:min(52vh,420px);overflow:auto;overscroll-behavior:contain;display:grid;gap:10px;align-content:start}" +
      ".inbox-item{border:1px solid rgba(255,255,255,.10);border-radius:14px;padding:11px 12px;background:rgba(255,255,255,.03)}" +
      ".inbox-item.is-new{border-color:rgba(245,197,24,.45);box-shadow:0 0 0 1px rgba(245,197,24,.12) inset}" +
      ".inbox-item h3{margin:0 0 6px;font-size:13.5px;color:#fff;line-height:1.6}" +
      ".inbox-item p{margin:0;font-size:12px;line-height:1.9;color:#b9c4d6;white-space:pre-wrap}" +
      ".inbox-meta{display:flex;align-items:center;gap:8px;margin-top:8px;flex-wrap:wrap;font-size:10.5px;color:#8b98ad}" +
      ".inbox-kind{border-radius:8px;padding:2px 7px;background:rgba(78,224,193,.14);color:#8ef3dd;font-weight:800}" +
      ".inbox-kind.warning{background:rgba(255,143,166,.16);color:#ffb3c2}" +
      ".inbox-kind.update{background:rgba(245,197,24,.16);color:#ffe08a}" +
      ".inbox-newdot{width:7px;height:7px;border-radius:50%;background:#f5c518;display:inline-block}" +
      ".inbox-empty{padding:18px;text-align:center;color:#93a1b8;font-size:12px;line-height:1.9}" +
      ".inbox-del{margin-inline-start:auto;border:0;background:transparent;color:#ff8fa6;font:inherit;font-size:11px;font-weight:800;cursor:pointer;padding:4px}" +
      ".inbox-admin{border:1px dashed rgba(245,197,24,.35);border-radius:14px;padding:11px 12px;display:grid;gap:8px;margin-top:4px}" +
      ".inbox-admin summary{cursor:pointer;font-size:12px;font-weight:800;color:#ffe08a;list-style:none;display:flex;align-items:center;gap:6px}" +
      ".inbox-admin label{display:grid;gap:4px;font-size:11px;color:#9fb0c6}" +
      ".inbox-admin input[type=text],.inbox-admin textarea,.inbox-admin select{width:100%;box-sizing:border-box;border-radius:10px;border:1px solid rgba(255,255,255,.14);background:#0d1424;color:#e9eef7;font:inherit;font-size:12px;padding:9px 10px}" +
      ".inbox-admin textarea{min-height:88px;resize:vertical;line-height:1.8}" +
      ".inbox-admin .row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}" +
      ".inbox-publish{border:0;border-radius:12px;background:linear-gradient(140deg,#ffd54a,#f5c518);color:#1a1305;font:inherit;font-weight:900;font-size:12px;padding:10px 16px;cursor:pointer}" +
      ".inbox-publish[disabled]{opacity:.6;cursor:progress}" +
      ".inbox-hint{font-size:10.5px;color:#8b98ad;line-height:1.8}" +
      ".inbox-rewards{border:1px solid rgba(245,197,24,.4);border-radius:14px;padding:10px 11px;background:linear-gradient(160deg,rgba(245,197,24,.12),rgba(192,38,60,.14));display:grid;gap:8px}" +
      ".inbox-rewards h3{margin:0;font-size:12.5px;font-weight:900;color:#ffe9a8}" +
      ".inbox-reward{display:flex;align-items:center;gap:10px;justify-content:space-between;border-radius:12px;padding:8px 10px;background:rgba(6,4,12,.35);border:1px solid rgba(255,255,255,.1)}" +
      ".inbox-reward-info{display:grid;gap:2px;min-width:0}" +
      ".inbox-reward-info b{font-size:12.5px;color:#fff6e2}" +
      ".inbox-reward-info small{font-size:10.5px;color:#ffd9c4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
      ".inbox-claim{border:0;border-radius:10px;padding:8px 14px;background:linear-gradient(140deg,#ffd76a,#f5c518);color:#2a0a12;font:inherit;font-size:11.5px;font-weight:900;cursor:pointer}" +
      ".inbox-claim[disabled]{opacity:.65;cursor:progress}" +
      ".inbox-ledger .ledger-row{display:flex;align-items:center;gap:6px;font-size:10.5px;color:#b9c4d6;border-top:1px solid rgba(255,255,255,.08);padding-top:6px;flex-wrap:wrap}" +
      ".inbox-ledger .ledger-row b{color:#e9eef7;font-size:11px}" +
      ".inbox-ledger .ledger-claimed{color:#8ef3dd}" +
      ".inbox-ledger .ledger-del{margin-inline-start:auto;border:0;background:transparent;color:#ff8fa6;font:inherit;font-size:10.5px;font-weight:800;cursor:pointer;padding:2px}";
    document.head.appendChild(style);
  }

  function render() {
    var body = document.getElementById("inboxBody");
    if (!body) return;
    if (state.tab === "ach") {
      body.innerHTML = '<div class="inbox-empty">دستاوردها در پنجرهٔ همیشگی باز می‌شود…</div>';
      return;
    }
    var seenAt = Date.parse(lsGet(SEEN_KEY, "")) || 0;
    var html = rewardsBlock();
    var offlineNow = typeof navigator !== "undefined" && navigator.onLine === false;
    if (!state.items.length) {
      html += '<div class="inbox-empty">' +
        (offlineNow
          ? "آفلاین هستی؛ اعلان‌ها بعد از وصل شدن اینترنت همین‌جا می‌آیند."
          : state.error
            ? "فعلاً اعلان‌ها خوانده نشد؛ چند لحظه بعد دوباره سر بزن."
            : "هنوز اعلانی منتشر نشده است. هر خبر تازه همین‌جا و روی زنگوله می‌آید.") +
      "</div>";
    } else {
      state.items.forEach(function (item) {
        var fresh = (Date.parse(item.published_at) || 0) > seenAt;
        html += '<article class="inbox-item' + (fresh ? " is-new" : "") + '">' +
          "<h3>" + (fresh ? '<span class="inbox-newdot" aria-hidden="true"></span> ' : "") + esc(item.title) + "</h3>" +
          "<p>" + esc(item.body) + "</p>" +
          '<div class="inbox-meta">' +
            '<span class="inbox-kind ' + esc(item.kind) + '">' + esc(KIND_LABEL[item.kind] || "اطلاع‌رسانی") + "</span>" +
            (item.pinned ? "<span>📌 سنجاق‌شده</span>" : "") +
            "<span>" + esc(faDate(item.published_at)) + "</span>" +
            (item.link ? '<a href="' + esc(item.link) + '" target="_blank" rel="noopener">لینک</a>' : "") +
            (state.admin && state.composer ? '<button class="inbox-del" type="button" data-inbox-del="' + esc(item.id) + '">حذف</button>' : "") +
          "</div>" +
        "</article>";
      });
    }
    if (state.composer) {
      if (state.admin) html += adminForm();
      else {
        html += '<p class="inbox-hint">برای نوشتن اعلان باید با حساب مدیر وارد شوی (پروفایل ← حساب). ' +
          'اگر حساب مدیر را وارد کردی و این پیام ماند، یک‌بار پنجره را ببند و باز کن.</p>';
      }
    }
    body.innerHTML = html;
  }

  function rewardsBlock() {
    if (!state.rewards || !state.rewards.length) return "";
    return '<section class="inbox-rewards" aria-label="جایزه‌نامه">' +
      '<h3>🎁 جایزه‌نامهٔ تو</h3>' +
      state.rewards.map(function (row) {
        return '<div class="inbox-reward">' +
          '<div class="inbox-reward-info"><b>' + num(row.amount) + ' امتیاز</b>' +
            '<small>' + esc(row.reason || "جایزهٔ مدیر") + " · " + esc(faDate(row.created_at)) + "</small></div>" +
          '<button class="inbox-claim" type="button" data-reward-claim="' + esc(row.id) + '" data-amount="' + Number(row.amount) + '" data-reason="' + esc(row.reason || "") + '">دریافت</button>' +
        "</div>";
      }).join("") +
    "</section>";
  }

  function ledgerForm() {
    var rows = (state.ledger || []).map(function (row) {
      var when = esc(faDate(row.created_at));
      var claimed = row.claimed_at ? '<span class="ledger-claimed">✓ دریافت شد</span>' : "<span>⏳ دریافت‌نشده</span>";
      return '<div class="ledger-row"><b>' + esc(row.email) + "</b><span>" + num(row.amount) + " امتیاز</span>" +
        "<span>" + esc(row.reason || "") + "</span><span>" + when + "</span>" + claimed +
        '<button class="ledger-del" type="button" data-ledger-del="' + esc(row.id) + '">حذف</button></div>';
    }).join("");
    return '<details class="inbox-admin inbox-ledger"><summary><span aria-hidden="true">🎁</span> جایزه‌نامه — واریز امتیاز به بازیکن</summary>' +
      '<label>ایمیل بازیکن<input type="text" id="inboxRewardEmail" maxlength="200" inputmode="email" placeholder="player@example.com"></label>' +
      '<div class="row"><label style="flex:1">امتیاز<input type="text" id="inboxRewardAmount" maxlength="6" inputmode="numeric" placeholder="۲۵۰"></label>' +
        '<label style="flex:2">یادداشت<input type="text" id="inboxRewardReason" maxlength="200" placeholder="جایزهٔ شب یلدا"></label></div>' +
      '<div class="row"><button class="inbox-publish" type="button" data-ledger-create="1">ثبت جایزه</button>' +
        '<span class="inbox-hint">ایمیل همان حسابی است که بازیکن با آن وارد آرکید می‌شود؛ خودش در همین پنجره دکمهٔ «دریافت» را می‌بیند.</span></div>' +
      (state.ledgerError ? '<span class="inbox-hint">' + esc(state.ledgerError) + "</span>" : "") +
      (rows || '<span class="inbox-hint">هنوز جایزه‌ای ثبت نشده است.</span>') +
    "</details>";
  }

  function adminForm() {
    return '<details class="inbox-admin"><summary><span aria-hidden="true">+</span> نوشتن اعلان تازه</summary>' +
      '<label>عنوان<input type="text" id="inboxTitleInput" maxlength="120" placeholder="مثلاً: بازی تازه اضافه شد"></label>' +
      '<label>متن<textarea id="inboxBodyInput" maxlength="2000" placeholder="متن اعلان…"></textarea></label>' +
      '<div class="row">' +
        '<label style="flex:1">نوع<select id="inboxKindInput">' +
          '<option value="info">اطلاع‌رسانی</option><option value="update">به‌روزرسانی</option>' +
          '<option value="event">رویداد</option><option value="warning">هشدار</option>' +
        "</select></label>" +
        '<label style="flex:1">لینک (اختیاری)<input type="text" id="inboxLinkInput" maxlength="300" placeholder="https://…"></label>' +
      "</div>" +
      '<label class="row" style="gap:6px;font-size:11px;color:#cfd9ea"><input type="checkbox" id="inboxPinnedInput"> سنجاق در بالای فهرست</label>' +
      '<div class="row"><button class="inbox-publish" type="button" data-inbox-publish="1">انتشار اعلان</button>' +
      '<span class="inbox-hint">بعد از انتشار، همه بلافاصله روی زنگوله می‌بینند.</span></div>' +
    "</details>" + ledgerForm();
  }

  async function load(options) {
    var a = api();
    if (!a) { state.error = "ماژول اعلان‌ها بارگذاری نشد"; render(); return; }
    state.loading = true;
    if (options && options.rerender) render();
    var result = await a.list({ force: !!(options && options.force) });
    state.items = result.items || [];
    state.source = result.source;
    state.error = result.error || "";
    state.loading = false;
    render();
    notifyNew(state.items);
  }

  function notifyNew(items) {
    if (!items || !items.length) return;
    var last = Date.parse(lsGet(NOTIFIED_KEY, "")) || Date.parse(lsGet(SEEN_KEY, "")) || 0;
    var fresh = items.filter(function (i) { return (Date.parse(i.published_at) || 0) > last; });
    if (!fresh.length) return;
    lsSet(NOTIFIED_KEY, new Date().toISOString());
    var first = fresh[0];
    toast("اعلان تازه: " + first.title, "🔔");
    updateBadge();
  }

  function toEnglishDigits(value) {
    return String(value == null ? "" : value)
      .replace(/[۰-۹]/g, function (d) { return String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)); })
      .replace(/[٠-٩]/g, function (d) { return String("٠١٢٣٤٥٦٧٨٩".indexOf(d)); });
  }

  async function loadRewards() {
    var a = rewardsApi();
    if (!a || typeof a.listMine !== "function") return;
    try {
      var result = await a.listMine();
      state.rewards = result && Array.isArray(result.items) ? result.items : [];
    } catch (err) {
      state.rewards = [];
    }
    updateBadge();
    var modal = document.getElementById(MODAL_ID);
    if (modal && modal.classList.contains("show")) render();
  }

  async function loadLedger() {
    var a = rewardsApi();
    if (!a || !state.composer || !state.admin || typeof a.listAll !== "function") return;
    state.ledgerBusy = true;
    try {
      state.ledger = await a.listAll();
      state.ledgerError = "";
    } catch (err) {
      state.ledger = [];
      state.ledgerError = String((err && err.message) || "خواندن جایزه‌نامه ناموفق بود");
    } finally {
      state.ledgerBusy = false;
    }
    render();
  }

  async function claimReward(button) {
    var a = rewardsApi();
    if (!a || state.rewardBusy || !button) return;
    var id = button.dataset.rewardClaim;
    var amount = Number(button.dataset.amount) || 0;
    var reason = button.dataset.reason || "جایزهٔ مدیر";
    state.rewardBusy = true;
    button.disabled = true;
    button.textContent = "در حال دریافت…";
    try {
      await a.claim(id);
      var h = hub();
      if (h && typeof h.addPoints === "function") h.addPoints(amount, reason);
      state.rewards = state.rewards.filter(function (row) { return row.id !== id; });
      await loadRewards();
      render();
    } catch (err) {
      toast(String((err && err.message) || "دریافت ناموفق بود"), "⚠️");
      button.disabled = false;
      button.textContent = "دریافت";
    } finally {
      state.rewardBusy = false;
    }
  }

  async function createReward(button) {
    var a = rewardsApi();
    if (!a || state.busy || !button) return;
    var email = ((document.getElementById("inboxRewardEmail") || {}).value || "").trim();
    var amount = Number(toEnglishDigits(((document.getElementById("inboxRewardAmount") || {}).value || "").trim()));
    var reason = ((document.getElementById("inboxRewardReason") || {}).value || "").trim();
    if (!email || !amount) { toast("ایمیل و مقدار امتیاز لازم است", "⚠️"); return; }
    state.busy = true;
    button.disabled = true;
    button.textContent = "در حال ثبت…";
    try {
      await a.create({ email: email, amount: amount, reason: reason });
      toast("جایزه ثبت شد", "🎁");
      button.disabled = false;
      button.textContent = "ثبت جایزه";
      var emailInput = document.getElementById("inboxRewardEmail");
      var amountInput = document.getElementById("inboxRewardAmount");
      var reasonInput = document.getElementById("inboxRewardReason");
      if (emailInput) emailInput.value = "";
      if (amountInput) amountInput.value = "";
      if (reasonInput) reasonInput.value = "";
      await loadLedger();
    } catch (err) {
      toast(String((err && err.message) || "ثبت جایزه ناموفق بود"), "⚠️");
      button.disabled = false;
      button.textContent = "ثبت جایزه";
    } finally {
      state.busy = false;
    }
  }

  async function deleteReward(id) {
    var a = rewardsApi();
    if (!a || !id) return;
    try {
      await a.remove(id);
      toast("جایزه حذف شد", "🗑️");
      await loadLedger();
    } catch (err) {
      toast(String((err && err.message) || "حذف ناموفق بود"), "⚠️");
    }
  }

  async function refreshAdmin() {
    var a = api();
    state.admin = a && a.isAdmin ? await a.isAdmin() : false;
  }

  function onKeydown(event) {
    if (event.key !== "Escape") return;
    var modal = document.getElementById(MODAL_ID);
    if (modal && modal.classList.contains("show")) close();
  }

  function open() {
    ensureModal();
    state.tab = "ann";
    document.addEventListener("keydown", onKeydown);
    var modal = document.getElementById(MODAL_ID);
    try {
      var h = hub();
      if (h && typeof h.showModal === "function") h.showModal(MODAL_ID);
      else modal.classList.add("show");
    } catch (err) {
      modal.classList.add("show");
    }
    syncTabs();
    render();
    refreshAdmin().then(function () {
      render();
      loadLedger();
    });
    loadRewards();
    load({ force: true }).then(function () {
      markSeen(state.items);
      render();
    });
  }

  function syncTabs() {
    var modal = document.getElementById(MODAL_ID);
    if (!modal) return;
    modal.querySelectorAll("[data-inbox-tab]").forEach(function (btn) {
      btn.setAttribute("aria-selected", btn.dataset.inboxTab === state.tab ? "true" : "false");
    });
  }

  function close() {
    var modal = document.getElementById(MODAL_ID);
    if (!modal) return;
    try {
      var h = hub();
      if (h && typeof h.closeModal === "function") { h.closeModal(MODAL_ID); return; }
    } catch (err) {}
    modal.classList.remove("show");
  }

  function switchTab(tab) {
    if (tab === "ach") {
      var h = hub();
      lsSet("arcade_notification_seen", h && h.achievements ? Object.keys(h.achievements()).length : 0);
      close();
      try {
        var h = hub();
        if (h && typeof h.openAchievements === "function") h.openAchievements();
      } catch (err) {}
      updateBadge();
      return;
    }
    state.tab = "ann";
    syncTabs();
    render();
  }

  async function publish(button) {
    var a = api();
    if (!a || state.busy) return;
    var title = (document.getElementById("inboxTitleInput") || {}).value || "";
    var body = (document.getElementById("inboxBodyInput") || {}).value || "";
    var kind = (document.getElementById("inboxKindInput") || {}).value || "info";
    var link = (document.getElementById("inboxLinkInput") || {}).value || "";
    var pinned = !!(document.getElementById("inboxPinnedInput") || {}).checked;
    if (!title.trim() || !body.trim()) { toast("عنوان و متن اعلان لازم است", "⚠️"); return; }
    state.busy = true;
    if (button) { button.disabled = true; button.textContent = "در حال انتشار…"; }
    try {
      await a.create({ title: title, body: body, kind: kind, link: link, pinned: pinned });
      toast("اعلان منتشر شد", "✅");
      await load({ force: true });
      markSeen(state.items);
      render();
    } catch (err) {
      toast(String((err && err.message) || "انتشار ناموفق بود"), "⚠️");
      if (button) { button.disabled = false; button.textContent = "انتشار اعلان"; }
    } finally {
      state.busy = false;
    }
  }

  async function removeItem(id) {
    var a = api();
    if (!a || !id) return;
    try {
      await a.remove(id);
      toast("اعلان حذف شد", "🗑️");
      await load({ force: true });
      render();
    } catch (err) {
      toast(String((err && err.message) || "حذف ناموفق بود"), "⚠️");
    }
  }

  function registerTitleTap() {
    var now = Date.now();
    if (now - taps.last > TAP_WINDOW_MS) taps.count = 0;
    taps.last = now;
    taps.count += 1;
    if (taps.count < TAP_COUNT) return;
    taps.count = 0;
    unlockComposer();
  }

  function unlockComposer() {
    if (state.composer) return;
    state.composer = true;
    toast("پنل مدیر باز شد", "🔓");
    render();
    refreshAdmin().then(function () {
      render();
      loadLedger();
    });
  }

  function onClick(event) {
    if (event.target.closest("[data-close]") || event.target.classList.contains("about-backdrop")) {
      close();
      return;
    }
    if (event.target.closest("#inboxTitle")) {
      registerTitleTap();
      return;
    }
    var tab = event.target.closest("[data-inbox-tab]");
    if (tab) { switchTab(tab.dataset.inboxTab); return; }
    var claimBtn = event.target.closest("[data-reward-claim]");
    if (claimBtn) { claimReward(claimBtn); return; }
    var ledgerBtn = event.target.closest("[data-ledger-create]");
    if (ledgerBtn) { createReward(ledgerBtn); return; }
    var ledgerDel = event.target.closest("[data-ledger-del]");
    if (ledgerDel) { deleteReward(ledgerDel.dataset.ledgerDel); return; }
    var publishBtn = event.target.closest("[data-inbox-publish]");
    if (publishBtn) { publish(publishBtn); return; }
    var del = event.target.closest("[data-inbox-del]");
    if (del) { removeItem(del.dataset.inboxDel); return; }

  }

  function boot() {
    ensureModal();
    try {
      var query = new URLSearchParams(location.search);
      if (query.get("admin") === "1" || location.hash === "#admin") state.composer = true;
    } catch (err) {}
    updateBadge();
    // اولین بار: اعلان‌ها را بگیر و اگر تازه بود، نوتیفیکیشن درون‌اپی بده
    load({ force: false }).then(function () {
      notifyNew(state.items);
      updateBadge();
    });
    loadRewards();
    window.addEventListener("online", function () { load({ force: true }); loadRewards(); });
    window.addEventListener("arkid:rewards-ready", function () { loadRewards(); });
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) load({ force: false });
    });
    if (!pollTimer) {
      pollTimer = setInterval(function () {
        if (document.hidden) return;
        load({ force: true });
        loadRewards();
        if (state.admin && state.composer) loadLedger();
      }, 5 * 60 * 1000);
    }
  }

  window.ArkidInbox = {
    open: open,
    close: close,
    loadRewards: loadRewards,
    getRewards: function () { return state.rewards.slice(); },
    refresh: function () { return load({ force: true }); },
    unreadCount: unreadCount,
    updateBadge: updateBadge,
    boot: boot
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true });
  else boot();
})();
