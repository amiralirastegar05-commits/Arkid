/* ★ Arkid Yalda — رویداد شب یلدا: کارت بالای هدر، گردونه، روزشمار و ۴ مرحله.
   پنجرهٔ رویداد: ۲۴ آذر تا ۲ دی (تقویم شمسی). همه‌چیز سمت مرورگر است؛
   جایزه‌ها فقط امتیاز/XP هستند و هیچ برتری در بازی نمی‌دهند. */
(function () {
  "use strict";

  var KEY_PLAYS = "yl_plays_v1";
  var KEY_BEST = "yl_best_v1";
  var KEY_CLAIM = "yl_claim_v1";
  var KEY_SPIN = "yl_spin_v1";
  var KEY_THEME_OFF = "yl_theme_off";
  var PREVIEW = /[?&]yalda=1\b/.test(location.search);
  var FORCE_OFF = /[?&]yalda=0\b/.test(location.search);

  var STAGES = [
    { id: "s1", title: "شب بلند", desc: "۴ بازی مختلف را در یک روز بازی کن.", target: 4, points: 50, xp: 20, prize: "۵۰ امتیاز + ۲۰ XP" },
    { id: "s2", title: "انارِ ترک‌خورده", desc: "در ۲ بازی مختلف رکورد شخصی تازه بزن.", target: 2, points: 100, xp: 30, item: "frame-anar", prize: "۱۰۰ امتیاز + قاب انار" },
    { id: "s3", title: "کورسیِ یلدا", desc: "۳ روز پشت‌سرهم به آرکید سر بزن.", target: 3, points: 200, xp: 50, prize: "۲۰۰ امتیاز + ۵۰ XP" },
    { id: "s4", title: "یلدای طلایی", desc: "در یک روز ۱۵۰۰ امتیاز جمع کن.", target: 1500, points: 300, xp: 100, item: "badge-yalda", prize: "۳۰۰ امتیاز + نشان یلدایی + تم یلدا" }
  ];

  var WHEEL = [
    { label: "۱۰ امتیاز", points: 10 },
    { label: "۲۰ امتیاز", points: 20 },
    { label: "۳۰ امتیاز", points: 30 },
    { label: "۵۰ امتیاز", points: 50 },
    { label: "۱۰۰ امتیاز", points: 100 },
    { label: "۲۰ XP", xp: 20 },
    { label: "چرخش دوباره", again: true },
    { label: "۵ امتیاز", points: 5 }
  ];

  var card = null, modal = null, tickTimer = 0, spinning = false, spinTotal = 0;

  /* ---------- تاریخ شمسی ---------- */
  function persian(d) {
    try {
      var parts = new Intl.DateTimeFormat("en-u-ca-persian", { year: "numeric", month: "numeric", day: "numeric" }).formatToParts(d);
      var get = function (type) { var p = parts.find(function (x) { return x.type === type; }); return p ? Number(p.value) : 0; };
      return { y: get("year"), m: get("month"), d: get("day") };
    } catch (err) {
      return null;
    }
  }

  function inWindow(now) {
    if (FORCE_OFF) return false;
    if (PREVIEW) return true;
    var p = persian(now || new Date());
    if (!p) return false;
    return (p.m === 9 && p.d >= 24) || (p.m === 10 && p.d <= 2);
  }

  function todayPersian() { return persian(new Date()); }

  /* از ۱ آذر کارت پیش‌نمایش با شمارش معکوس نمایش داده می‌شود */
  function teaser() {
    if (PREVIEW) return !inWindow();
    if (FORCE_OFF) return false;
    var p = todayPersian();
    return !!p && p.m === 9 && p.d >= 1 && p.d < 24;
  }

  function visible() { return inWindow() || teaser(); }

  /* تاریخ میلادیِ یک روز مشخص از سال شمسیِ جاری (برای پنجرهٔ همین سال) */
  function persianDayOfThisYear(month, day) {
    var anchor = new Date();
    anchor.setHours(0, 0, 0, 0);
    anchor.setDate(anchor.getDate() - 400);
    var year = persian(new Date()) ? persian(new Date()).y : 0;
    for (var i = 0; i < 820; i++) {
      var p = persian(anchor);
      if (p && p.y === year && p.m === month && p.d === day) return new Date(anchor);
      anchor.setDate(anchor.getDate() + 1);
    }
    return null;
  }

  function eventStart() {
    var day = persianDayOfThisYear(9, 24);
    if (day) day.setHours(0, 0, 0, 0);
    return day;
  }

  function yaldaMoment() {
    var day = persianDayOfThisYear(9, 30);
    if (day) day.setHours(18, 0, 0, 0);
    return day;
  }

  function eventEnd() {
    var day = persianDayOfThisYear(10, 2);
    if (day) day.setHours(23, 59, 59, 0);
    return day;
  }

  /* ---------- ذخیره‌سازی ---------- */
  function store(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (err) {} }
  function load(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      return parsed == null ? fallback : parsed;
    } catch (err) { return fallback; }
  }
  function todayKey() { var d = new Date(); return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); }

  function hubStats() {
    try { return JSON.parse(localStorage.getItem("arcade_stats") || "{}") || {}; } catch (err) { return {}; }
  }

  function pointsToday() {
    var rows;
    try { rows = JSON.parse(localStorage.getItem("arcade_points_history") || "[]"); } catch (err) { rows = []; }
    if (!Array.isArray(rows)) return 0;
    var start = new Date(); start.setHours(0, 0, 0, 0);
    return rows.reduce(function (sum, row) {
      if (!row || typeof row.at !== "number" || row.at < start.getTime()) return sum;
      var amount = Number(row.amount) || 0;
      return sum + (amount > 0 ? amount : 0);
    }, 0);
  }

  function playsToday() {
    var all = load(KEY_PLAYS, {});
    var list = all && all[todayKey()];
    return Array.isArray(list) ? list : [];
  }

  function recordPlay(id) {
    if (!id) return;
    var all = load(KEY_PLAYS, {});
    var key = todayKey();
    var list = Array.isArray(all[key]) ? all[key].slice() : [];
    if (list.indexOf(id) < 0) list.push(id);
    all[key] = list;
    // فقط امروز و دیروز را نگه دار
    Object.keys(all).forEach(function (k) { if (k !== key) delete all[k]; });
    store(KEY_PLAYS, all);
  }

  function bestScores() {
    var st = hubStats();
    var map = st.scoresPerGame && typeof st.scoresPerGame === "object" ? st.scoresPerGame : {};
    return map;
  }

  function ensureSnapshot() {
    var snap = load(KEY_BEST, null);
    var key = todayKey();
    if (!snap || snap.date !== key) {
      snap = { date: key, best: bestScores() };
      store(KEY_BEST, snap);
    }
    return snap;
  }

  function newRecordsToday() {
    var snap = ensureSnapshot();
    var now = bestScores();
    var count = 0;
    Object.keys(now).forEach(function (id) {
      var before = Number(snap.best && snap.best[id]) || 0;
      if ((Number(now[id]) || 0) > before) count++;
    });
    return count;
  }

  function progressOf(stage, ctx) {
    switch (stage.id) {
      case "s1": return ctx.plays;
      case "s2": return ctx.records;
      case "s3": return ctx.streak;
      case "s4": return ctx.points;
      default: return 0;
    }
  }

  function context() {
    var st = hubStats();
    return {
      plays: playsToday().length,
      records: newRecordsToday(),
      streak: Number(st.dailyStreak) || 0,
      points: pointsToday()
    };
  }

  function claims() { return load(KEY_CLAIM, {}) || {}; }

  /* ---------- ابزار هاب ---------- */
  function hub() { return window.ArkidHub || null; }
  function toast(text, icon) { var h = hub(); if (h && h.showToast) h.showToast(text, icon || "🍉"); }
  function num(value) {
    var h = hub();
    if (h && typeof h.faNum === "function") return h.faNum(value);
    return String(value).replace(/[0-9]/g, function (d) { return "۰۱۲۳۴۵۶۷۸۹"[Number(d)]; });
  }
  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  /* ---------- تم ---------- */
  function themeWanted() {
    return !localStorage.getItem(KEY_THEME_OFF);
  }

  function savedTheme() {
    try {
      var raw = localStorage.getItem("arcade_theme");
      if (!raw) return null;
      var value = JSON.parse(raw);
      return typeof value === "string" && value !== "yalda" ? value : null;
    } catch (err) { return null; }
  }

  var themeGuard = false;

  function applyTheme() {
    var root = document.documentElement;
    if (inWindow() && themeWanted()) {
      root.dataset.theme = "yalda";
      return;
    }
    if (root.dataset.theme === "yalda" && !themeGuard) root.dataset.theme = savedTheme() || "gold";
  }

  /* اگر بخش دیگری از برنامه تم را عوض کرد، در پنجرهٔ رویداد تم یلدا دوباره برقرار می‌شود */
  function watchTheme() {
    try {
      new MutationObserver(function () {
        if (themeGuard) return;
        if (!inWindow() || !themeWanted()) return;
        if (document.documentElement.dataset.theme === "yalda") return;
        themeGuard = true;
        document.documentElement.dataset.theme = "yalda";
        themeGuard = false;
      }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    } catch (err) {}
  }

  function themeActive() {
    return inWindow() && themeWanted();
  }

  /* ---------- ذرات ---------- */
  var WATERMELON = '<svg viewBox="0 0 32 32" aria-hidden="true" focusable="false"><path d="M2.5 25.5a13.5 13.5 0 0 1 27 0z" fill="#1f6b46"/><path d="M5 25.5a11 11 0 0 1 22 0z" fill="#f7f3e8"/><path d="M6.8 25.5a9.2 9.2 0 0 1 18.4 0z" fill="#e23c4f"/><circle cx="11.4" cy="22.4" r="1.15" fill="#2a0a12"/><circle cx="16" cy="20.6" r="1.15" fill="#2a0a12"/><circle cx="20.6" cy="22.4" r="1.15" fill="#2a0a12"/></svg>';

  var FALLING = ["🍉", "🍇", "🕯", "⭐", "🥜", "🍉", "⭐"];

  function startParticles() {
    if (!inWindow()) return;
    if (document.getElementById("ylFall")) return;
    var layer = document.createElement("div");
    layer.id = "ylFall";
    layer.setAttribute("aria-hidden", "true");
    var motion = !window.matchMedia || !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!motion) { document.body.appendChild(layer); return; }
    for (var i = 0; i < 11; i++) {
      var s = document.createElement("span");
      s.textContent = FALLING[i % FALLING.length];
      s.style.left = (4 + i * 9) + "%";
      s.style.fontSize = (13 + (i % 3) * 4) + "px";
      s.style.animationDuration = (9 + (i % 5) * 2.4) + "s";
      s.style.animationDelay = (-(i * 1.7)) + "s";
      s.style.opacity = (0.5 + (i % 4) * 0.14).toFixed(2);
      layer.appendChild(s);
    }
    document.body.appendChild(layer);
    document.addEventListener("visibilitychange", function () {
      if (!layer) return;
      layer.querySelectorAll("span").forEach(function (el) {
        el.style.animationPlayState = document.hidden ? "paused" : "running";
      });
    });
  }

  /* ---------- روزشمار ---------- */
  function pad(n) { return num(String(Math.max(0, n)).padStart(2, "0")); }

  function remaining() {
    var now = Date.now();
    var start = eventStart(), moment = yaldaMoment(), end = eventEnd();
    var target = end, label = "تا پایان رویداد", past = true;
    if (start && now < start.getTime()) { target = start; label = "تا شروع رویداد"; past = false; }
    else if (moment && now < moment.getTime()) { target = moment; label = "تا شب یلدا"; past = false; }
    if (!target) return { days: 0, h: 0, m: 0, s: 0, past: true, label: "یلدا مبارک" };
    var diff = Math.max(0, target.getTime() - now);
    return {
      days: Math.floor(diff / 86400000),
      h: Math.floor(diff / 3600000) % 24,
      m: Math.floor(diff / 60000) % 60,
      s: Math.floor(diff / 1000) % 60,
      past: past,
      label: label
    };
  }

  function clockText(t) {
    if (t.days > 0) return num(t.days) + " روز " + pad(t.h) + ":" + pad(t.m);
    return pad(t.h) + ":" + pad(t.m) + ":" + pad(t.s);
  }

  function tick() {
    if (card) {
      var mini = card.querySelector(".yl-mini-clock");
      if (mini) mini.textContent = clockText(remaining());
    }
    if (modal && modal.classList.contains("show")) {
      var t = remaining();
      var box = modal.querySelector(".yl-clock");
      if (box) {
        box.querySelectorAll(".yl-unit b").forEach(function (b, i) {
          b.textContent = i === 0 ? num(t.days) : pad([t.h, t.m, t.s][i - 1]);
        });
        var label = modal.querySelector(".yl-clock-label");
        if (label) label.textContent = t.label;
      }
    }
  }

  /* ---------- کارت ---------- */
  function buildCard() {
    if (card || !visible()) return;
    var soon = !inWindow();
    card = document.createElement("button");
    card.type = "button";
    card.id = "ylCard";
    card.setAttribute("aria-label", "ورود به رویداد شب یلدا");
    card.innerHTML =
      '<span class="yl-art" aria-hidden="true">' + WATERMELON + '</span>' +
      '<span class="yl-copy">' +
        '<span class="yl-title">شب بلند یلدا</span>' +
        '<span class="yl-sub">' + (soon ? "از ۲۴ آذر: گردونه، ۴ چالش و تخفیف تا ۷۰٪" : "گردونه، ۴ چالش و تخفیف تا ۷۰٪ — تا ۲ دی") + '</span>' +
      '</span>' +
      '<span class="yl-side">' +
        '<span class="yl-mini-clock">' + esc(clockText(remaining())) + '</span>' +
        '<span class="yl-open">' + (soon ? "پیش‌نمایش" : "باز کن") + '</span>' +
      '</span>';
    card.addEventListener("click", open);
    var header = document.querySelector("header");
    if (header && header.parentNode === document.body) document.body.insertBefore(card, header);
    else document.body.prepend(card);
    tick();
  }

  /* ---------- مودال ---------- */
  function buildModal() {
    modal = document.createElement("div");
    modal.className = "about-modal wide-modal";
    modal.id = "yaldaModal";
    modal.innerHTML =
      '<div class="about-backdrop"></div>' +
      '<div class="about-card" role="dialog" aria-modal="true" aria-labelledby="ylTitle" tabindex="-1">' +
        '<div class="yl-hero">' +
          '<button class="yl-close" type="button" aria-label="بستن"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button>' +
          '<h2 id="ylTitle">شب بلند یلدا</h2>' +
          '<p class="yl-clock-label">تا شب یلدا</p>' +
          '<div class="yl-clock">' +
            '<div class="yl-unit"><b>۰</b><span>روز</span></div>' +
            '<div class="yl-unit"><b>۰۰</b><span>ساعت</span></div>' +
            '<div class="yl-unit"><b>۰۰</b><span>دقیقه</span></div>' +
            '<div class="yl-unit"><b>۰۰</b><span>ثانیه</span></div>' +
          '</div>' +
        '</div>' +
        '<div class="yl-body">' +
          '<div class="yl-wheel-wrap">' +
            '<div class="yl-wheel-stage">' +
              '<div class="yl-wheel" id="ylWheel" aria-hidden="true"></div>' +
              '<div class="yl-pointer" aria-hidden="true"></div>' +
              '<button class="yl-hub" id="ylSpinBtn" type="button">بچرخان</button>' +
            '</div>' +
            '<p class="yl-spin-note" id="ylSpinNote">هر روز یک چرخش رایگان</p>' +
            '<div id="ylResultSlot"></div>' +
          '</div>' +
          '<div class="yl-stages" id="ylStages"></div>' +
          '<div class="yl-shop" id="ylShop"></div>' +
          '<div class="yl-theme-row"><span>🎨 تم شب یلدا</span><button type="button" id="ylThemeBtn">روشن است</button></div>' +
          '<p class="yl-note">جایزه‌ها امتیاز، XP و آیتم تزئینی‌اند و هیچ برتری در بازی نمی‌دهند. تم یلدا فقط تا ۲ دی می‌ماند و بعد خودکار جمع می‌شود.</p>' +
        '</div>' +
      '</div>';
    document.body.appendChild(modal);
    modal.addEventListener("click", function (event) {
      if (event.target.closest(".yl-close") || event.target.classList.contains("about-backdrop")) close();
    });
    var wheel = modal.querySelector("#ylWheel");
    WHEEL.forEach(function (prize, i) {
      var slice = document.createElement("span");
      slice.className = "yl-slice";
      slice.style.setProperty("--a", (i * 45 + 22.5) + "deg");
      slice.innerHTML = "<b>" + esc(prize.label) + "</b>";
      wheel.appendChild(slice);
    });
    modal.querySelector("#ylSpinBtn").addEventListener("click", spin);
    modal.querySelector("#ylThemeBtn").addEventListener("click", toggleTheme);
  }

  function spinLeft() {
    var last = load(KEY_SPIN, null);
    if (last && last.date === todayKey()) return 0;
    return 1;
  }

  function renderSpin() {
    var btn = modal.querySelector("#ylSpinBtn");
    var note = modal.querySelector("#ylSpinNote");
    if (!btn) return;
    if (!inWindow()) {
      btn.disabled = true;
      note.textContent = "گردونه از ۲۴ آذر باز می‌شود؛ تا آن موقع شمارش معکوس را ببین";
      return;
    }
    var left = spinLeft();
    btn.disabled = !left || spinning;
    note.textContent = left ? "هر روز یک چرخش رایگان — امروز مانده" : "چرخش امروز انجام شد؛ فردا دوباره بیا";
  }

  function renderStages() {
    var host = modal.querySelector("#ylStages");
    if (!host) return;
    var ctx = context(), done = claims(), locked = !inWindow();
    host.innerHTML = STAGES.map(function (stage) {
      var value = Math.min(stage.target, progressOf(stage, ctx));
      var pct = Math.round((value / stage.target) * 100);
      var claimed = !!done[stage.id];
      var ready = value >= stage.target;
      var button = claimed
        ? '<button class="yl-claim claimed" type="button" disabled>دریافت شد ✓</button>'
        : '<button class="yl-claim" type="button" data-yl-claim="' + stage.id + '"' + (ready && !locked ? "" : " disabled") + ">" + (locked ? "به‌زودی" : "دریافت") + "</button>";
      return '<div class="yl-stage' + (claimed ? " done" : "") + '">' +
        '<div><h3>' + (claimed ? "🏅" : "◈") + " " + esc(stage.title) + "</h3>" +
          "<p>" + esc(stage.desc) + "</p></div>" +
        '<div style="text-align:end">' + button +
          '<div class="yl-prize">' + esc(stage.prize || num(stage.points) + " امتیاز") + "</div></div>" +
        '<div class="yl-bar"><i style="width:' + pct + '%"></i></div>' +
      "</div>";
    }).join("");
    host.querySelectorAll("[data-yl-claim]").forEach(function (btn) {
      btn.addEventListener("click", function () { claim(btn.dataset.ylClaim, btn); });
    });
  }

  function claim(id, btn) {
    var stage = STAGES.find(function (s) { return s.id === id; });
    if (!stage) return;
    var ctx = context();
    if (progressOf(stage, ctx) < stage.target) return;
    var done = claims();
    if (done[id]) return;
    done[id] = Date.now();
    store(KEY_CLAIM, done);
    var h = hub();
    if (h && h.addPoints) h.addPoints(stage.points, "جایزهٔ یلدا");
    if (h && h.addXP) h.addXP(stage.xp, "achievement");
    if (stage.item && h && h.addItem) { try { if (!h.hasItem || !h.hasItem(stage.item)) h.addItem(stage.item); } catch (err) {} }
    if (btn) { btn.disabled = true; btn.classList.add("claimed"); btn.textContent = "دریافت شد ✓"; }
    toast("جایزهٔ «" + stage.title + "» گرفته شد", "🎁");
    renderStages();
    renderCardBadge();
  }

  function renderCardBadge() {
    var done = claims();
    var finished = STAGES.every(function (s) { return done[s.id]; });
    if (!card) return;
    var side = card.querySelector(".yl-side");
    if (!side) return;
    var old = side.querySelector(".yl-badge");
    if (old) old.remove();
    if (finished && side.firstChild) {
      var badge = document.createElement("span");
      badge.className = "yl-badge";
      badge.textContent = "🏅 یلدایی";
      side.insertBefore(badge, side.firstChild);
    }
  }

  function toggleTheme() {
    var off = localStorage.getItem(KEY_THEME_OFF);
    if (off) { localStorage.removeItem(KEY_THEME_OFF); }
    else { localStorage.setItem(KEY_THEME_OFF, "1"); }
    applyTheme();
    renderThemeButton();
  }

  function renderShopDeals() {
    var host = modal && modal.querySelector("#ylShop");
    if (!host) return;
    var h = hub(), deals = h && h.yaldaDeals ? h.yaldaDeals() : null;
    if (!deals || !deals.items || !deals.items.length) { host.innerHTML = ""; return; }
    host.innerHTML =
      '<h3>🛍 تخفیف یلدایی فروشگاه</h3>' +
      '<div class="yl-shop-list">' + deals.items.map(function (item) {
        return '<button type="button" class="yl-shop-item" data-yl-shop="' + esc(item.id) + '">' +
          '<b>' + esc(item.name) + '</b>' +
          '<span>' + num(item.pct) + '٪ تخفیف · ' + num(item.price) + ' امتیاز</span>' +
        '</button>';
      }).join("") + '</div>' +
      '<p class="yl-shop-note">هر روز چند وسیلهٔ دیگر جای این‌ها می‌نشیند؛ تا ۲ دی ادامه دارد.</p>';
    host.querySelectorAll("[data-yl-shop]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        close();
        var hh = hub();
        if (hh && hh.openShop) hh.openShop();
      });
    });
  }

  function renderThemeButton() {
    var btn = modal && modal.querySelector("#ylThemeBtn");
    if (!btn) return;
    if (!inWindow()) {
      btn.disabled = true;
      btn.textContent = "از ۲۴ آذر";
      return;
    }
    btn.disabled = false;
    btn.textContent = themeWanted() ? "روشن است" : "خاموش است";
  }

  function renderResult(prize) {
    var slot = modal.querySelector("#ylResultSlot");
    if (!slot) return;
    slot.innerHTML = '<div class="yl-result">🎉 ' + esc(prize.label) + " برنده شدی!</div>";
    setTimeout(function () { if (slot) slot.innerHTML = ""; }, 6000);
  }

  function spin() {
    if (spinning || !inWindow() || !spinLeft()) return;
    spinning = true;
    var btn = modal.querySelector("#ylSpinBtn");
    if (btn) btn.disabled = true;
    var index = Math.floor(Math.random() * WHEEL.length);
    var prize = WHEEL[index];
    var wheel = modal.querySelector("#ylWheel");
    var turns = 5 + Math.floor(Math.random() * 2);
    var current = ((spinTotal % 360) + 360) % 360;
    var wanted = ((-(index * 45 + 22.5)) % 360 + 360) % 360;
    var delta = (wanted - current + 360) % 360;
    spinTotal += turns * 360 + delta;
    wheel.style.transform = "rotate(" + spinTotal + "deg)";
    setTimeout(function () {
      spinning = false;
      if (!prize.again) store(KEY_SPIN, { date: todayKey(), prize: prize.label });
      var h = hub();
      if (prize.points && h && h.addPoints) h.addPoints(prize.points, "گردونهٔ یلدا");
      if (prize.xp && h && h.addXP) h.addXP(prize.xp, "achievement");
      renderResult(prize);
      if (prize.again) toast("یک چرخش دیگر هم داری!", "🍀");
      renderSpin();
    }, 4300);
  }

  function open() {
    if (!visible()) return;
    if (!modal) buildModal();
    var h = hub();
    try {
      if (h && h.showModal) h.showModal("yaldaModal");
      else modal.classList.add("show");
    } catch (err) { modal.classList.add("show"); }
    ensureSnapshot();
    renderSpin();
    renderStages();
    renderShopDeals();
    renderThemeButton();
    tick();
  }

  function close() {
    if (!modal) return;
    var h = hub();
    try {
      if (h && h.closeModal) { h.closeModal("yaldaModal"); return; }
    } catch (err) {}
    modal.classList.remove("show");
  }

  /* ---------- راه‌اندازی ---------- */
  function trackPlay(event) {
    var trigger = event.target.closest ? event.target.closest('[data-au="play"], [data-play]') : null;
    if (!trigger) return;
    recordPlay(trigger.dataset.game || trigger.dataset.id || trigger.getAttribute("data-id") || "");
  }

  function boot() {
    watchTheme();
    applyTheme();
    if (!visible()) return;
    buildCard();
    startParticles();
    document.addEventListener("click", trackPlay, true);
    if (!tickTimer) tickTimer = setInterval(tick, 1000);
    window.addEventListener("arkid:theme-changed", applyTheme, { passive: true });
  }

  window.ArkidYalda = {
    active: function () { return inWindow(); },
    visible: visible,
    teaser: teaser,
    themeActive: themeActive,
    noteThemeChoice: function (theme) {
      if (!inWindow()) return;
      if (theme === "yalda") localStorage.removeItem(KEY_THEME_OFF);
      else localStorage.setItem(KEY_THEME_OFF, "1");
    },
    applyTheme: applyTheme,
    open: open,
    remaining: remaining,
    progress: context,
    shopDeals: function () { var h = hub(); return h && h.yaldaDeals ? h.yaldaDeals() : null; }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true });
  else boot();
})();
