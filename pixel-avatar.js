/* ★ Arkid Pixel Avatar — سازندهٔ آواتار پیکسلی (SVG، بدون تصویر خارجی)
   ------------------------------------------------------------------
   این ماژول فقط دادهٔ متنی می‌سازد؛ هیچ درخواست شبکه‌ای ندارد و هیچ
   تصویری از بیرون بارگذاری نمی‌کند. خروجی یک SVG ۱۶×۱۶ پیکسلی است که
   با shape-rendering:crispEdges در هر اندازه‌ای تیز می‌ماند.
   استفاده:
     ArkidPixelAvatar.normalize(config)
     ArkidPixelAvatar.renderSVG(config, { size: 96 })
     ArkidPixelAvatar.hash(config)
*/
(function (root) {
  'use strict';
  var VERSION = 1;
  var SIZE = 16;

  var SKINS = [
    { id: 'porcelain', name: 'روشن', base: '#f6d7c3', shade: '#e3b8a0' },
    { id: 'sand', name: 'گندمی', base: '#e8bf98', shade: '#d3a37c' },
    { id: 'olive', name: 'زیتونی', base: '#c99a6d', shade: '#b0825a' },
    { id: 'bronze', name: 'برنزی', base: '#a9714b', shade: '#8f5c3c' },
    { id: 'deep', name: 'تیره', base: '#7a4a30', shade: '#643a25' }
  ];
  var HAIR_COLORS = [
    { id: 'midnight', name: 'مشکی', value: '#241a1f' },
    { id: 'chestnut', name: 'بلوطی', value: '#4a2c1d' },
    { id: 'copper', name: 'مسی', value: '#a34a25' },
    { id: 'gold', name: 'طلایی', value: '#d8a53c' },
    { id: 'ice', name: 'نقره‌ای', value: '#cfd8e6' },
    { id: 'neon', name: 'نئون', value: '#3ce0c0' }
  ];
  var OUTFIT_COLORS = [
    { id: 'teal', name: 'فیروزه‌ای', value: '#3fd6bd' },
    { id: 'gold', name: 'طلایی', value: '#f0c24a' },
    { id: 'rose', name: 'سرخابی', value: '#e8587a' },
    { id: 'violet', name: 'بنفش', value: '#8a7bf0' },
    { id: 'ice', name: 'یخی', value: '#8fd3ef' },
    { id: 'lime', name: 'لیمویی', value: '#9fdd58' },
    { id: 'ink', name: 'سرمه‌ای', value: '#2f3a5c' }
  ];
  var FACES = [
    { id: 'oval', name: 'بیضی' },
    { id: 'round', name: 'گرد' },
    { id: 'square', name: 'مربعی' },
    { id: 'heart', name: 'قلبی' }
  ];
  var EYES = [
    { id: 'dot', name: 'ساده' },
    { id: 'wide', name: 'درشت' },
    { id: 'happy', name: 'خندان' },
    { id: 'sleepy', name: 'خواب‌آلود' },
    { id: 'spark', name: 'درخشان' }
  ];
  var BROWS = [
    { id: 'soft', name: 'نرم' },
    { id: 'thick', name: 'ضخیم' },
    { id: 'raised', name: 'بالا' },
    { id: 'none', name: 'بدون' }
  ];
  var MOUTHS = [
    { id: 'smile', name: 'لبخند' },
    { id: 'grin', name: 'خنده' },
    { id: 'neutral', name: 'معمولی' },
    { id: 'smirk', name: 'شیطنت' },
    { id: 'surprised', name: 'شگفت‌زده' }
  ];
  var HAIRS = [
    { id: 'short', name: 'کوتاه' },
    { id: 'spiky', name: 'سیخ‌سیخ' },
    { id: 'long', name: 'بلند' },
    { id: 'bun', name: 'گوجه‌ای' },
    { id: 'mohawk', name: 'موهاک' },
    { id: 'curly', name: 'فر' },
    { id: 'bald', name: 'بدون مو' }
  ];
  var OUTFITS = [
    { id: 'tee', name: 'تی‌شرت' },
    { id: 'hoodie', name: 'هودی' },
    { id: 'jacket', name: 'ژاکت' },
    { id: 'armor', name: 'زره' },
    { id: 'suit', name: 'کت‌وشلوار' }
  ];
  var ACCESSORIES = [
    { id: 'none', name: 'بدون اکسسوری' },
    { id: 'glasses', name: 'عینک' },
    { id: 'shades', name: 'عینک آفتابی' },
    { id: 'cap', name: 'کلاه کپ' },
    { id: 'beanie', name: 'کلاه بافت' },
    { id: 'headphones', name: 'هدفون' },
    { id: 'chain', name: 'گردنبند' },
    { id: 'scarf', name: 'شال‌گردن' }
  ];

  var CATALOG = {
    skin: SKINS, hairColor: HAIR_COLORS, outfitColor: OUTFIT_COLORS,
    face: FACES, eyes: EYES, brows: BROWS, mouth: MOUTHS,
    hair: HAIRS, outfit: OUTFITS, accessory: ACCESSORIES
  };

  var DEFAULT = {
    v: VERSION,
    skin: 'sand', face: 'oval', eyes: 'dot', brows: 'soft', mouth: 'smile',
    hair: 'short', hairColor: 'midnight',
    outfit: 'hoodie', outfitColor: 'teal',
    accessory: 'none'
  };

  function pick(list, id, fallback) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return id;
    return fallback;
  }

  function normalize(raw) {
    var src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    var out = { v: VERSION };
    for (var key in DEFAULT) {
      if (!Object.prototype.hasOwnProperty.call(DEFAULT, key)) continue;
      if (key === 'v') { out.v = VERSION; continue; }
      out[key] = pick(CATALOG[key], src[key], DEFAULT[key]);
    }
    return out;
  }

  function hash(cfg) {
    var s = JSON.stringify(normalize(cfg));
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(36);
  }

  function find(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return list[0];
  }

  function shade(hex, percent) {
    var n = parseInt(hex.slice(1), 16);
    var r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    var t = percent < 0 ? 0 : 255, p = Math.abs(percent) / 100;
    r = Math.round((t - r) * p) + r; g = Math.round((t - g) * p) + g; b = Math.round((t - b) * p) + b;
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }

  function esc(value) {
    return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* ---------- ساخت لایه‌ها (مختصات ۰..۱۵) ---------- */
  function faceSpans(face) {
    if (face === 'round') return [[5, 3, 6, 1], [4, 4, 8, 1], [4, 5, 8, 4], [5, 9, 6, 1], [6, 10, 4, 1]];
    if (face === 'square') return [[4, 3, 8, 1], [4, 4, 8, 6], [4, 10, 8, 1]];
    if (face === 'heart') return [[5, 3, 6, 1], [4, 4, 8, 4], [5, 8, 6, 2], [6, 10, 4, 1]];
    return [[5, 3, 6, 1], [4, 4, 8, 6], [5, 10, 6, 1]]; /* oval */
  }

  function build(cfg, skin, hairColor, outfitColor) {
    var L = [[], [], [], [], [], []]; /* 0 موی پشت · 1 پوست · 2 موی جلو · 3 صورت · 4 لباس · 5 اکسسوری */
    function r(layer, x, y, w, h, color) { L[layer].push([x, y, w, h, color]); }

    /* ---- بدن و لباس (y 11..15، x 3..12) ---- */
    r(4, 3, 11, 10, 5, outfitColor);
    r(4, 3, 11, 10, 1, shade(outfitColor, 14));
    r(4, 3, 15, 10, 1, shade(outfitColor, -22));
    r(1, 7, 10, 2, 1, skin.shade);                        /* گردن */
    r(4, 4, 11, 2, 1, shade(outfitColor, -10));           /* شانهٔ چپ */
    r(4, 10, 11, 2, 1, shade(outfitColor, -10));          /* شانهٔ راست */

    if (cfg.outfit === 'tee') {
      r(4, 6, 11, 4, 1, skin.base);
      r(4, 6, 12, 1, 1, shade(outfitColor, -14));
      r(4, 9, 12, 1, 1, shade(outfitColor, -14));
    } else if (cfg.outfit === 'hoodie') {
      r(4, 4, 11, 8, 1, shade(outfitColor, -10));
      r(4, 7, 12, 2, 4, shade(outfitColor, -28));
      r(4, 5, 13, 2, 1, shade(outfitColor, -28));
      r(4, 9, 13, 2, 1, shade(outfitColor, -28));
      r(4, 5, 12, 2, 1, shade(outfitColor, 18));
      r(4, 9, 12, 2, 1, shade(outfitColor, 18));
    } else if (cfg.outfit === 'jacket') {
      r(4, 6, 11, 4, 5, '#e9eef6');
      r(4, 6, 11, 1, 2, shade(outfitColor, 26));
      r(4, 9, 11, 1, 2, shade(outfitColor, 26));
      r(4, 6, 13, 1, 3, shade(outfitColor, -18));
      r(4, 9, 13, 1, 3, shade(outfitColor, -18));
    } else if (cfg.outfit === 'armor') {
      r(4, 4, 12, 8, 3, '#c9d4e4');
      r(4, 4, 12, 8, 1, '#e6edf7');
      r(4, 7, 13, 3, 1, '#7f8ca3');
      r(4, 3, 11, 2, 3, '#9fb0c8');
      r(4, 10, 11, 2, 3, '#9fb0c8');
    } else if (cfg.outfit === 'suit') {
      r(4, 6, 11, 4, 4, '#e9eef6');
      r(4, 7, 11, 2, 2, '#1b2236');
      r(4, 7, 12, 1, 3, '#c0392b');
      r(4, 8, 12, 1, 1, '#a52f24');
    }

    /* ---- موی پشت (لایهٔ ۰) ---- */
    if (cfg.hair === 'long') {
      r(0, 3, 4, 1, 6, hairColor);
      r(0, 12, 4, 1, 6, hairColor);
    } else if (cfg.hair === 'bun') {
      r(0, 6, 1, 4, 2, hairColor);
    } else if (cfg.hair === 'curly') {
      r(0, 4, 3, 1, 2, hairColor);
      r(0, 11, 3, 1, 2, hairColor);
    }

    /* ---- صورت (لایهٔ ۱) ---- */
    faceSpans(cfg.face).forEach(function (s) { r(1, s[0], s[1], s[2], s[3], skin.base); });
    r(1, 6, 10, 4, 1, skin.shade);                         /* چانه */
    r(1, 3, 6, 1, 2, skin.base);                           /* گوش چپ */
    r(1, 12, 6, 1, 2, skin.base);
    r(1, 7, 8, 1, 1, skin.shade);                          /* بینی */

    /* ---- موی جلو (لایهٔ ۲) ---- */
    switch (cfg.hair) {
      case 'short':
        r(2, 4, 2, 8, 1, hairColor);
        r(2, 4, 3, 8, 1, hairColor);
        r(2, 4, 4, 1, 2, hairColor);
        r(2, 11, 4, 1, 2, hairColor);
        r(2, 7, 4, 2, 1, hairColor);
        break;
      case 'spiky':
        r(2, 4, 2, 8, 1, hairColor);
        r(2, 4, 1, 1, 1, hairColor);
        r(2, 6, 0, 1, 2, hairColor);
        r(2, 8, 1, 1, 1, hairColor);
        r(2, 10, 1, 1, 1, hairColor);
        r(2, 4, 4, 1, 1, hairColor);
        r(2, 11, 4, 1, 1, hairColor);
        break;
      case 'long':
        r(2, 4, 2, 8, 1, hairColor);
        r(2, 4, 3, 8, 1, hairColor);
        r(2, 3, 4, 1, 5, hairColor);
        r(2, 12, 4, 1, 5, hairColor);
        break;
      case 'bun':
        r(2, 4, 2, 8, 1, hairColor);
        r(2, 4, 3, 8, 1, hairColor);
        r(2, 7, 1, 2, 1, hairColor);
        break;
      case 'mohawk':
        r(2, 7, 0, 2, 4, hairColor);
        r(2, 4, 3, 3, 1, hairColor);
        r(2, 9, 3, 3, 1, hairColor);
        break;
      case 'curly':
        r(2, 4, 2, 8, 1, hairColor);
        r(2, 4, 3, 1, 1, hairColor);
        r(2, 6, 3, 1, 1, hairColor);
        r(2, 9, 3, 1, 1, hairColor);
        r(2, 11, 3, 1, 1, hairColor);
        r(2, 4, 4, 1, 1, hairColor);
        r(2, 11, 4, 1, 1, hairColor);
        break;
      default: break; /* bald */
    }

    /* ---- ابرو، چشم، دهان (لایهٔ ۳) ---- */
    if (cfg.brows === 'soft') {
      r(3, 5, 5, 2, 1, hairColor); r(3, 9, 5, 2, 1, hairColor);
    } else if (cfg.brows === 'thick') {
      r(3, 4, 5, 3, 1, hairColor); r(3, 9, 5, 3, 1, hairColor);
    } else if (cfg.brows === 'raised') {
      r(3, 5, 5, 2, 1, hairColor); r(3, 9, 6, 2, 1, hairColor);
    }

    var dark = '#1d1620';
    switch (cfg.eyes) {
      case 'wide':
        r(3, 5, 7, 2, 1, dark); r(3, 9, 7, 2, 1, dark);
        break;
      case 'happy':
        r(3, 5, 8, 1, 1, dark); r(3, 10, 8, 1, 1, dark);
        r(3, 6, 7, 1, 1, dark); r(3, 9, 7, 1, 1, dark);
        break;
      case 'sleepy':
        r(3, 5, 8, 2, 1, dark); r(3, 9, 8, 2, 1, dark);
        break;
      case 'spark':
        r(3, 5, 7, 2, 1, dark); r(3, 9, 7, 2, 1, dark);
        r(3, 6, 7, 1, 1, '#ffffff'); r(3, 10, 7, 1, 1, '#ffffff');
        break;
      default:
        r(3, 5, 7, 1, 1, dark); r(3, 10, 7, 1, 1, dark);
    }
    switch (cfg.mouth) {
      case 'grin':
        r(3, 6, 9, 4, 1, '#6d2b35'); r(3, 6, 10, 4, 1, '#f7f3f0');
        break;
      case 'neutral':
        r(3, 7, 9, 2, 1, '#8a4a4f');
        break;
      case 'smirk':
        r(3, 7, 9, 3, 1, '#8a4a4f'); r(3, 10, 8, 1, 1, '#8a4a4f');
        break;
      case 'surprised':
        r(3, 7, 9, 2, 1, '#6d2b35'); r(3, 7, 10, 2, 1, '#6d2b35');
        break;
      default:
        r(3, 7, 9, 2, 1, '#8a4a4f'); r(3, 6, 9, 1, 1, '#8a4a4f'); r(3, 9, 9, 1, 1, '#8a4a4f');
    }

    /* ---- اکسسوری (لایهٔ ۵) ---- */
    switch (cfg.accessory) {
      case 'glasses':
        r(5, 5, 6, 2, 1, '#dfe8f5'); r(5, 9, 6, 2, 1, '#dfe8f5');   /* بالای عدسی */
        r(5, 7, 7, 2, 1, '#dfe8f5');                                /* پل بینی */
        r(5, 4, 7, 1, 1, '#9fb0c8'); r(5, 11, 7, 1, 1, '#9fb0c8');  /* دستهٔ عینک */
        break;
      case 'shades':
        r(5, 4, 7, 8, 1, '#111827');
        r(5, 4, 7, 1, 1, '#3b4a63'); r(5, 11, 7, 1, 1, '#3b4a63');
        r(5, 5, 7, 2, 1, '#2b3a52');
        break;
      case 'cap':
        r(5, 4, 1, 8, 2, outfitColor);
        r(5, 3, 3, 10, 1, shade(outfitColor, -32));
        r(5, 4, 1, 8, 1, shade(outfitColor, 22));
        break;
      case 'beanie':
        r(5, 3, 1, 10, 2, outfitColor);
        r(5, 3, 3, 10, 1, shade(outfitColor, -24));
        r(5, 4, 1, 8, 1, shade(outfitColor, 22));
        break;
      case 'headphones':
        r(5, 3, 1, 10, 1, '#3a4356');
        r(5, 3, 6, 1, 3, '#20273a'); r(5, 12, 6, 1, 3, '#20273a');
        r(5, 4, 6, 1, 1, '#5b6a86'); r(5, 11, 6, 1, 1, '#5b6a86');
        break;
      case 'chain':
        r(5, 6, 11, 4, 1, '#e8c25a');
        r(5, 7, 12, 2, 1, '#e8c25a');
        break;
      case 'scarf':
        r(5, 5, 11, 6, 1, shade(outfitColor, -26));
        r(5, 10, 12, 2, 2, shade(outfitColor, -36));
        break;
      default: break;
    }
    return L;
  }

  function label(cfg) {
    var c = normalize(cfg);
    return 'آواتار سفارشی: چهرهٔ ' + find(FACES, c.face).name + '، موی ' + find(HAIRS, c.hair).name +
      '، ' + find(OUTFITS, c.outfit).name + '، ' + find(ACCESSORIES, c.accessory).name;
  }

  function renderSVG(raw, options) {
    var cfg = normalize(raw);
    var opts = options || {};
    var skin = find(SKINS, cfg.skin);
    var hairColor = find(HAIR_COLORS, cfg.hairColor).value;
    var outfitColor = find(OUTFIT_COLORS, cfg.outfitColor).value;
    var layers = build(cfg, skin, hairColor, outfitColor);

    var body = '';
    for (var i = 0; i < layers.length; i++) {
      var rects = layers[i];
      for (var j = 0; j < rects.length; j++) {
        var r = rects[j];
        body += '<rect x="' + r[0] + '" y="' + r[1] + '" width="' + r[2] + '" height="' + r[3] +
          '" fill="' + esc(r[4]) + '"/>';
      }
    }
    var size = Number(opts.size) > 0 ? Math.min(512, Math.max(24, Math.round(Number(opts.size)))) : null;
    var dims = size ? ' width="' + size + '" height="' + size + '"' : '';
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + SIZE + ' ' + SIZE + '"' + dims +
      ' shape-rendering="crispEdges" role="img" aria-label="' + esc(label(cfg)) + '">' + body + '</svg>';
  }

  function svgDataUrl(cfg, options) {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(renderSVG(cfg, options));
  }

  var api = {
    VERSION: VERSION,
    DEFAULT: DEFAULT,
    CATALOG: CATALOG,
    normalize: normalize,
    hash: hash,
    renderSVG: renderSVG,
    svgDataUrl: svgDataUrl,
    label: label
  };

  root.ArkidPixelAvatar = api;
  if (typeof module === 'object' && module && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
