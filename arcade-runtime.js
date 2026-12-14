/* ★ Arkid Runtime — دو چیز کوچک که تجربهٔ APK/WebView را بهتر می‌کند:
   ۱) نشانگر «آفلاین» تا کاربر بداند چرا چیزی تازه نمی‌آید.
   ۲) دکمهٔ برگشت اندروید: اول پنجرهٔ باز بسته می‌شود، بعد اپ خارج می‌شود. */
(function () {
  "use strict";

  /* ---------- ۱) نشانگر آفلاین ---------- */
  var pill = null;

  function ensurePill() {
    if (pill && pill.isConnected) return pill;
    pill = document.createElement("div");
    pill.className = "arkid-offline-pill";
    pill.setAttribute("role", "status");
    pill.setAttribute("aria-live", "polite");
    pill.innerHTML = '<span class="dot" aria-hidden="true"></span><span>آفلاین — نسخهٔ ذخیره‌شده</span>';
    document.body.appendChild(pill);
    return pill;
  }

  function injectStyle() {
    if (document.getElementById("arkidRuntimeStyle")) return;
    var style = document.createElement("style");
    style.id = "arkidRuntimeStyle";
    style.textContent =
      ".arkid-offline-pill{position:fixed;left:50%;transform:translateX(-50%);z-index:9000;display:none;" +
        "align-items:center;gap:7px;padding:7px 13px;border-radius:999px;font-family:inherit;font-size:11px;font-weight:800;" +
        "background:rgba(12,16,26,.92);border:1px solid rgba(245,197,24,.45);color:#ffe9a8;" +
        "box-shadow:0 10px 24px rgba(0,0,0,.45);backdrop-filter:blur(6px);pointer-events:none;white-space:nowrap}" +
      ".arkid-offline-pill.show{display:inline-flex}" +
      ".arkid-offline-pill .dot{width:7px;height:7px;border-radius:50%;background:#f5c518;box-shadow:0 0 0 3px rgba(245,197,24,.18)}" +
      ".arkid-offline-pill{bottom:calc(14px + env(safe-area-inset-bottom,0px))}" +
      ".arkid-offline-pill.above-nav{bottom:calc(96px + env(safe-area-inset-bottom,0px))}" +
      ".arkid-offline-pill.top-pill{top:calc(58px + env(safe-area-inset-top,0px));bottom:auto}" +
      "@media (prefers-reduced-motion:reduce){.arkid-offline-pill{transition:none}}";
    document.head.appendChild(style);
  }

  function syncOffline() {
    injectStyle();
    var bar = ensurePill();
    var offline = navigator.onLine === false;
    var hasNav = !!document.querySelector(".bottom-nav");
    var hasHeader = !!document.querySelector("header, .game-header");
    bar.classList.toggle("above-nav", hasNav);
    bar.classList.toggle("top-pill", !hasNav && hasHeader);
    bar.classList.toggle("show", offline);
    document.documentElement.classList.toggle("arkid-offline", offline);
  }

  /* ---------- ۲) دکمهٔ برگشت اندروید ---------- */
  var guardPushed = false;

  function visibleModals() {
    var selector = ".about-modal.show, [id$='Modal'].show, [data-arkid-modal].show, .modal.show, dialog[open]";
    var nodes = Array.prototype.slice.call(document.querySelectorAll(selector));
    return nodes.filter(function (el) {
      var style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") return false;
      var rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    }).sort(function (a, b) {
      return (Number(getComputedStyle(b).zIndex) || 0) - (Number(getComputedStyle(a).zIndex) || 0);
    });
  }

  function closeModalElement(el) {
    var id = el.id;
    var hub = window.ArkidHub || null;
    if (id && hub && typeof hub.closeModal === "function") {
      try { hub.closeModal(id); return true; } catch (err) {}
    }
    if (id && typeof window.closeModal === "function") {
      try { window.closeModal(id); return true; } catch (err) {}
    }
    if (id && typeof window.auClose === "function") {
      try { window.auClose(id); return true; } catch (err) {}
    }
    el.classList.remove("show", "open");
    if (el.tagName === "DIALOG" && typeof el.close === "function") { try { el.close(); } catch (err) {} }
    Array.prototype.forEach.call(el.querySelectorAll(".about-backdrop, .modal-backdrop"), function (back) {
      back.classList.remove("show");
    });
    return true;
  }

  function pushGuard() {
    if (guardPushed) return;
    try {
      history.pushState({ arkidBackGuard: 1 }, "");
      guardPushed = true;
    } catch (err) {}
  }

  function onPopState() {
    var open = visibleModals();
    if (open.length) {
      closeModalElement(open[0]);
      // یک نگهبان تازه بگذار تا پرس بعدی هم به اپ نرسد
      guardPushed = false;
      pushGuard();
      return;
    }
    // هیچ پنجره‌ای باز نیست → اجازه بده اپ/صفحه بسته شود
  }

  function boot() {
    syncOffline();
    window.addEventListener("online", syncOffline);
    window.addEventListener("offline", syncOffline);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) syncOffline(); });

    pushGuard();
    window.addEventListener("popstate", onPopState);
    window.ArkidRuntime = { syncOffline: syncOffline, visibleModals: visibleModals };
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true });
  else boot();
})();
