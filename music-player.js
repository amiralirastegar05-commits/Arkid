/* ★ Arkid Music Player — پخش‌کنندهٔ موسیقی محلی
   ---------------------------------------------------------------
   • فایل‌ها فقط با File API از حافظهٔ دستگاه خوانده می‌شوند (هیچ آپلودی).
   • برای هر فایل یک ObjectURL موقت ساخته می‌شود و هنگام پاک‌کردن/جایگزینی
     آزاد می‌شود. هیچ آدرس بلابی در localStorage یا Supabase ذخیره نمی‌شود.
   • فقط «بلندی صدا» (یک عدد) و تنظیمات ساده به‌صورت محلی ذخیره می‌شوند.
   • فهرست پخش در حافظهٔ همین صفحه است؛ با رفرش پاک می‌شود (طبق درخواست).
*/
(function (root) {
  'use strict';
  var VOLUME_KEY = 'arcade_music_volume_v1';
  var MAX_FILES = 30;
  var state = {
    files: [],          /* {name, url, size, type} */
    index: -1,
    shuffle: false,
    repeatOne: false,
    open: false,
    mounted: false,
    audio: null,
    fab: null
  };

  function $(id) { return document.getElementById(id); }
  function fa(n) {
    var digits = '۰۱۲۳۴۵۶۷۸۹';
    return String(n).replace(/\d/g, function (d) { return digits[+d]; });
  }
  function clock(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    var m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return fa(m) + ':' + fa(s < 10 ? '0' + s : s);
  }
  function supported(file) {
    var a = state.audio;
    if (!a) return false;
    var type = (file.type || '').toLowerCase();
    var ext = (file.name.split('.').pop() || '').toLowerCase();
    if (type && a.canPlayType(type)) return true;
    var guess = { mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac', opus: 'audio/ogg' }[ext];
    return !!(guess && a.canPlayType(guess));
  }

  var html = '' +
    '<button class="amp-fab" type="button" aria-expanded="false" aria-controls="ampPanel" aria-label="پخش‌کنندهٔ موسیقی">' +
      '<span class="amp-eq" aria-hidden="true"><i></i><i></i><i></i></span>' +
      '<span class="amp-fab-text">موسیقی</span>' +
    '</button>' +
    '<div class="amp-panel" id="ampPanel" hidden role="dialog" aria-label="پخش‌کنندهٔ موسیقی محلی">' +
      '<div class="amp-head"><div><small>LOCAL MUSIC</small><h2>پخش‌کنندهٔ موسیقی</h2></div>' +
        '<button class="amp-close" type="button" data-amp="close" aria-label="بستن پخش‌کننده">✕</button></div>' +
      '<div class="amp-now">' +
        '<span class="amp-art" aria-hidden="true">🎧</span>' +
        '<div class="amp-meta"><b id="ampName" dir="auto">فایلی انتخاب نشده</b><small id="ampState" role="status" aria-live="polite">از دستگاهت موسیقی اضافه کن</small></div>' +
      '</div>' +
      '<div class="amp-seek"><input id="ampSeek" type="range" min="0" max="1000" value="0" step="1" aria-label="جای پخش" disabled></div>' +
      '<div class="amp-times"><span id="ampNow">۰:۰۰</span><span id="ampDur">۰:۰۰</span></div>' +
      '<div class="amp-controls">' +
        '<button type="button" data-amp="shuffle" class="amp-toggle" aria-pressed="false" aria-label="پخش درهم" title="پخش درهم"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M17 3l4 4-4 4V8h-2.2c-1 0-1.6.4-2.3 1.3l-1.2 1.6-1.2-1.6C9.2 8.2 8.2 8 7 8H3V6h4c1.7 0 3.1.3 4.4 1.9l.6.8.6-.8C13.9 6.3 15.3 6 17 6V3zM3 16h4c1.2 0 2.2-.2 3.1-1.3l1.2-1.6 1.2 1.6c.7.9 1.3 1.3 2.3 1.3H17v-3l4 4-4 4v-3h-2.2c-1.7 0-3.1-.3-4.4-1.9l-.6-.8-.6.8C7.9 18.7 6.5 19 4.8 19H3v-3z"/></svg></button>' +
        '<button type="button" data-amp="prev" aria-label="قبلی" title="قبلی"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7.5 5h2v14h-2zM20 5v14L9.5 12z"/></svg></button>' +
        '<button type="button" data-amp="play" class="amp-play" aria-label="پخش" title="پخش/توقف"><svg class="amp-i-play" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 5v14l11-7z"/></svg><svg class="amp-i-pause" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg></button>' +
        '<button type="button" data-amp="next" aria-label="بعدی" title="بعدی"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M14.5 5h2v14h-2zM4 5v14L14.5 12z"/></svg></button>' +
        '<button type="button" data-amp="repeat" class="amp-toggle" aria-pressed="false" aria-label="تکرار یک آهنگ" title="تکرار یک آهنگ"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z"/></svg></button>' +
      '</div>' +
      '<div class="amp-volume"><span aria-hidden="true"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 9h3l5-4v14l-5-4H4V9zm12.5-1.6a6 6 0 010 9.2l-1.4-1.4a4 4 0 000-6.4l1.4-1.4zM14.7 9.6a3 3 0 010 4.8l-1.4-1.4a1 1 0 000-2l1.4-1.4z"/></svg></span><input id="ampVolume" type="range" min="0" max="100" value="80" aria-label="بلندی صدا"></div>' +
      '<ul class="amp-list" id="ampList" aria-label="فهرست آهنگ‌ها"></ul>' +
      '<div class="amp-actions">' +
        '<label class="amp-add"><span class="amp-ico"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z"/></svg></span> افزودن موسیقی<input id="ampInput" type="file" accept="audio/*,.mp3,.wav,.ogg,.oga,.m4a,.aac,.opus" multiple hidden></label>' +
        '<button type="button" data-amp="clear">پاک کردن فهرست</button>' +
      '</div>' +
      '<p class="amp-note">فایل‌ها فقط در همین دستگاه پخش می‌شوند؛ نه آپلود می‌شوند و نه آدرسشان ذخیره می‌شود. با بستن صفحه فهرست پاک می‌شود.</p>' +
    '</div>';

  function mount() {
    if (state.mounted || !document.body) return;
    var audio = document.createElement('audio');
    audio.preload = 'metadata';
    audio.id = 'ampAudio';
    audio.setAttribute('playsinline', '');
    document.body.appendChild(audio);
    state.audio = audio;

    var host = document.createElement('div');
    host.className = 'amp';
    host.id = 'arcadeMusicPlayer';
    host.dataset.state = 'idle';
    host.innerHTML = html;
    document.body.appendChild(host);
    state.fab = host.querySelector('.amp-fab');
    state.mounted = true;

    var savedVolume = 80;
    try { var v = Number(localStorage.getItem(VOLUME_KEY)); if (isFinite(v) && v >= 0 && v <= 100) savedVolume = v; } catch (_) {}
    audio.volume = savedVolume / 100;
    $('ampVolume').value = String(savedVolume);
    $('ampVolume').style.setProperty('--amp-fill', savedVolume + '%');

    host.addEventListener('click', onClick);
    $('ampInput').addEventListener('change', onFiles);
    $('ampVolume').addEventListener('input', onVolume);
    $('ampSeek').addEventListener('input', onSeek);
    audio.addEventListener('timeupdate', paintTime);
    audio.addEventListener('loadedmetadata', paintTime);
    audio.addEventListener('play', function () { setPlayIcon(true); });
    audio.addEventListener('pause', function () { setPlayIcon(false); });
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', function () {
      if (state.index < 0) return;
      setStatus('این فایل در این مرورگر پخش نمی‌شود', 'err');
      setPlayIcon(false);
    });

    dockToHeader();
    paintList();
  }

  /* ★ در صفحه‌های بازی: دکمهٔ موزیک مینیمال و چسبیده به نوار بالا (کنار دکمهٔ توقف/خانه) */
  var dockedToHeader = false;
  function dockToHeader() {
    if (root.ARKID_MUSIC_DOCK !== 'header') return false;
    var fab = state.fab;
    var panel = $('ampPanel');
    if (!fab || !panel) return false;
    fab.classList.add('amp-fab-mini');
    var header = document.querySelector('header, .game-header, .top-bar, .topbar');
    var host = $('arcadeMusicPlayer');
    if (header) {
      var spacer = header.querySelector('.header-spacer');
      if (spacer) header.insertBefore(fab, spacer); else header.appendChild(fab);
      /* اگر نوار بالای بازی در این لحظه پنهان است، دکمه را شناور نگه می‌داریم */
      if (fab.getBoundingClientRect().width >= 8) {
        document.body.appendChild(panel);
        panel.classList.add('amp-panel-docked');
        /* دکمه از میزبان بیرون رفته؛ کلیکش را مستقیم وصل می‌کنیم */
        if (!fab.dataset.ampBound) {
          fab.addEventListener('click', onClick);
          fab.dataset.ampBound = '1';
        }
        dockedToHeader = true;
        window.addEventListener('resize', placeDockedPanel, { passive: true });
        window.addEventListener('scroll', placeDockedPanel, { passive: true });
        return true;
      }
      if (host) host.appendChild(fab);
    }
    /* بازی بدون نوار بالای قابل‌دیدن: دکمهٔ کوچک شناور پایین-چپ */
    if (host) host.classList.add('amp-solo');
    return false;
  }
  function placeDockedPanel() {
    var panel = $('ampPanel'), fab = state.fab;
    if (!panel || !dockedToHeader || panel.hidden || !fab) return;
    var r = fab.getBoundingClientRect();
    var width = panel.offsetWidth || Math.min(330, window.innerWidth - 20);
    var left = Math.round(r.right - width);
    left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
    panel.style.top = Math.round(r.bottom + 8) + 'px';
    panel.style.left = left + 'px';
    panel.style.right = 'auto';
    panel.style.bottom = 'auto';
  }

  function onClick(event) {
    var action = event.target.closest('[data-amp]');
    if (!action) {
      if (event.target.closest('.amp-fab')) togglePanel();
      return;
    }
    var name = action.dataset.amp;
    if (name === 'close') return togglePanel(false);
    if (name === 'play') return togglePlay();
    if (name === 'prev') return step(-1);
    if (name === 'next') return step(1);
    if (name === 'shuffle') {
      state.shuffle = !state.shuffle;
      action.setAttribute('aria-pressed', String(state.shuffle));
      setStatus(state.shuffle ? 'پخش درهم روشن شد' : 'پخش درهم خاموش شد');
      return;
    }
    if (name === 'repeat') {
      state.repeatOne = !state.repeatOne;
      action.setAttribute('aria-pressed', String(state.repeatOne));
      setStatus(state.repeatOne ? 'تکرار یک آهنگ روشن شد' : 'تکرار خاموش شد');
      return;
    }
    if (name === 'clear') clearAll();
  }

  function togglePanel(force) {
    var host = $('arcadeMusicPlayer');
    if (!host) return;
    state.open = typeof force === 'boolean' ? force : !state.open;
    $('ampPanel').hidden = !state.open;
    if (state.open) placeDockedPanel();
    host.classList.toggle('amp-open', state.open);
    if (state.fab) state.fab.setAttribute('aria-expanded', String(state.open));
    if (state.open) setStatus(state.files.length ? 'آمادهٔ پخش' : 'از دستگاهت موسیقی اضافه کن');
  }

  function setStatus(message, kind) {
    var box = $('ampState');
    if (!box) return;
    box.textContent = message;
    box.dataset.kind = kind || '';
  }

  function setPlayIcon(playing) {
    var button = document.querySelector('[data-amp="play"]');
    if (button) {
      button.classList.toggle('is-playing', !!playing);
      button.setAttribute('aria-label', playing ? 'توقف' : 'پخش');
    }
    var host = $('arcadeMusicPlayer');
    if (host) host.dataset.state = playing ? 'playing' : (state.files.length ? 'paused' : 'idle');
  }

  function onFiles(event) {
    var picked = Array.prototype.slice.call(event.target.files || []);
    event.target.value = '';
    if (!picked.length) return;
    var accepted = 0, rejected = 0;
    picked.forEach(function (file) {
      if (!supported(file)) { rejected++; return; }
      if (state.files.length >= MAX_FILES) { rejected++; return; }
      state.files.push({ name: file.name, url: URL.createObjectURL(file), size: file.size, type: file.type });
      accepted++;
    });
    paintList();
    if (accepted) {
      if (state.index < 0) load(state.files.length - accepted, true);
      setStatus(rejected ? fa(accepted) + ' فایل اضافه شد؛ ' + fa(rejected) + ' فایل پشتیبانی/ظرفیت نشد' : 'آهنگ‌ها آماده‌اند؛ ▶ را بزن', rejected ? 'warn' : '');
    } else {
      setStatus('این فایل پخش نمی‌شود (MP3، WAV یا OGG امتحان کن)', 'err');
    }
    if (!state.open) togglePanel(true);
  }

  function load(index, autoplay) {
    if (!state.files[index]) return;
    state.index = index;
    var track = state.files[index];
    state.audio.src = track.url;
    $('ampName').textContent = track.name;
    $('ampName').title = track.name;
    $('ampSeek').disabled = false;
    $('ampSeek').value = '0';
    $('ampNow').textContent = '۰:۰۰';
    $('ampDur').textContent = '۰:۰۰';
    paintList();
    if (autoplay) {
      var attempt = state.audio.play();
      if (attempt && attempt.catch) attempt.catch(function () {
        setStatus('برای شروع، ▶ را بزن');
        setPlayIcon(false);
      });
    }
  }

  function togglePlay() {
    if (!state.files.length) {
      togglePanel(true);
      setStatus('اول یک فایل موسیقی از دستگاهت اضافه کن', 'warn');
      return;
    }
    if (state.index < 0) return load(0, true);
    if (state.audio.paused) {
      var attempt = state.audio.play();
      if (attempt && attempt.catch) attempt.catch(function () { setStatus('پخش ممکن نشد؛ فایل دیگری امتحان کن', 'err'); });
    } else {
      state.audio.pause();
    }
  }

  function step(delta) {
    if (!state.files.length) return;
    var next;
    if (state.shuffle && state.files.length > 1) {
      do { next = Math.floor(Math.random() * state.files.length); } while (next === state.index);
    } else {
      next = (state.index + delta + state.files.length) % state.files.length;
    }
    load(next, true);
  }

  function onEnded() {
    if (state.repeatOne) { state.audio.currentTime = 0; state.audio.play().catch(function () {}); return; }
    if (state.files.length > 1) step(1);
    else setPlayIcon(false);
  }

  function paintTime() {
    var audio = state.audio;
    var duration = audio.duration;
    if (isFinite(duration) && duration > 0) {
      $('ampSeek').value = String(Math.round(audio.currentTime / duration * 1000));
      $('ampDur').textContent = clock(duration);
      $('ampSeek').style.setProperty('--amp-fill', (audio.currentTime / duration * 100) + '%');
    }
    $('ampNow').textContent = clock(audio.currentTime);
  }

  function onSeek(event) {
    var audio = state.audio;
    if (!isFinite(audio.duration) || !audio.duration) return;
    audio.currentTime = Number(event.target.value) / 1000 * audio.duration;
    event.target.style.setProperty('--amp-fill', (Number(event.target.value) / 10) + '%');
  }

  function onVolume(event) {
    var value = Number(event.target.value);
    state.audio.volume = value / 100;
    event.target.style.setProperty('--amp-fill', value + '%');
    try { localStorage.setItem(VOLUME_KEY, String(value)); } catch (_) {}
  }

  function paintList() {
    var list = $('ampList');
    if (!list) return;
    if (!state.files.length) {
      list.innerHTML = '<li class="amp-empty">هنوز آهنگی اضافه نکردی</li>';
      return;
    }
    list.innerHTML = state.files.map(function (track, index) {
      return '<li><button type="button" class="' + (index === state.index ? 'amp-current' : '') +
        '" data-track="' + index + '" aria-current="' + (index === state.index) + '">' +
        '<span class="amp-idx">' + fa(index + 1) + '</span>' +
        '<span class="amp-title" dir="auto">' + escapeHTML(track.name) + '</span>' +
        '<span class="amp-len">' + sizeLabel(track.size) + '</span>' +
        '</button></li>';
    }).join('') + '<li class="amp-count">' + fa(state.files.length) + ' فایل · فقط تا بسته‌شدن این صفحه</li>';
    list.querySelectorAll('[data-track]').forEach(function (button) {
      button.addEventListener('click', function () { load(Number(button.dataset.track), true); });
    });
  }

  function sizeLabel(bytes) {
    if (!bytes) return '';
    if (bytes < 1048576) return fa(Math.max(1, Math.round(bytes / 1024))) + 'KB';
    return fa(Math.max(1, Math.round(bytes / 1048576))) + 'MB';
  }

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function releaseAll() {
    state.files.forEach(function (track) { try { URL.revokeObjectURL(track.url); } catch (_) {} });
    state.files = [];
    state.index = -1;
  }

  function clearAll() {
    state.audio.pause();
    state.audio.removeAttribute('src');
    state.audio.load();
    releaseAll();
    $('ampName').textContent = 'فایلی انتخاب نشده';
    $('ampSeek').disabled = true;
    $('ampSeek').value = '0';
    $('ampNow').textContent = '۰:۰۰';
    $('ampDur').textContent = '۰:۰۰';
    setPlayIcon(false);
    setStatus('فهرست پاک شد', '');
    paintList();
  }

  var api = {
    init: mount,
    open: function () { mount(); togglePanel(true); },
    toggle: togglePlay,
    panel: togglePanel,
    setFiles: function (files) { /* برای تست: FileList یا آرایه */ onFiles({ target: { files: files, value: '' } }); },
    getPlaylist: function () { return state.files.map(function (t) { return t.name; }); },
    isPlaying: function () { return !!state.audio && !state.audio.paused; }
  };
  root.ArcadeMusic = api;

  function boot() {
    if (!document.body) return;
    mount();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();

  root.addEventListener('pagehide', function () {
    try { if (state.audio) state.audio.pause(); } catch (_) {}
  });
})(typeof window !== 'undefined' ? window : globalThis);
