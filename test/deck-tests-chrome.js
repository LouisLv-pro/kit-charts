#!/usr/bin/env node
// @ts-check
/**
 * @file test/deck-tests-chrome.js
 * @description Le diaporama dans Chrome headless (protocole DevTools, sans dépendance) : rendu,
 * navigation clavier et adresse, mode présentation, échelle à plusieurs tailles de fenêtre,
 * échelle commune d'une comparaison, invariants des gabarits, marque. Critères « Chrome » de
 * docs/specs/diaporama.md. Les pages sont compilées par `kit-charts deck --offline` dans un
 * dossier temporaire : aucun réseau requis. Échec sur toute exception ou erreur console de la
 * page. Sans Chrome : exit 2 (comme kit-charts check).
 *
 * Usage : node test/deck-tests-chrome.js   (ou npm run test:deck)
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const SCRIPTS = path.join(ROOT, '.agents/skills/kit-charts/scripts');
const CLI = path.join(ROOT, 'bin/kit-charts.js');
const FIXTURES = path.join(__dirname, 'fixtures/deck');
const { launchChrome, connect } = require(path.join(SCRIPTS, 'export-chart.js'));
const { findChrome } = require(path.join(SCRIPTS, 'render-check.js'));
const { getContrastRatio } = require(path.join(SCRIPTS, 'validate-chart.js'));
const themeTokens = require(path.join(ROOT, 'themes/theme-tokens.js'));
const { suggestContrastVariant } = require(path.join(SCRIPTS, 'brand.js'));

let passed = 0;
let failed = 0;
/** @param {boolean} cond @param {string} label @param {string} [detail] */
function check(cond, label, detail) {
  if (cond) {
    passed++;
    console.log(`  ✅ [PASS] ${label}`);
  } else {
    failed++;
    console.log(`  ❌ [FAIL] ${label}${detail ? `\n         ${detail}` : ''}`);
  }
}

const checkRoot = check;
const sleep = (/** @type {number} */ ms) => new Promise(r => setTimeout(r, ms));
/** @param {any} e */
const firstLine = e => String((e && e.message) || e).split('\n')[0];
/** @param {number[]} rgb */
const toHex = rgb => '#' + rgb.map(x => Math.round(x).toString(16).padStart(2, '0')).join('');

// Rôles marqués dans les gabarits et leur taille minimale à 1920×1080 (décision 0004).
const ROLE_MIN_PX = { title: 44, text: 24, note: 18, number: 18, footer: 18 };
const PROOF_GABARITS = ['graphique', 'graphique-commentaire', 'comparaison', 'chiffre-cle', 'rangee-kpi', 'kpi-graphique', 'tableau'];
const FONT_FLOOR_PX = 18;
const STYLES_DIR = path.join(ROOT, 'gabarits/_styles');
const STYLE_IDS = ['editorial', 'institutionnel', 'lisible', 'observatoire', 'projection', 'suisse'];
/** @param {string} id style.json d'un style, ou null s'il est absent ou illisible. */
const readStyle = id => {
  try {
    return JSON.parse(fs.readFileSync(path.join(STYLES_DIR, id, 'style.json'), 'utf8'));
  } catch {
    return null;
  }
};
const hexUp = (/** @type {string} */ s) => String(s).trim().toUpperCase();
const noQuote = (/** @type {string} */ s) => String(s).replace(/["']/g, '').trim();
/**
 * Couleur attendue d'un texte de preuve (décision 0003, spec diaporama-styles § 3) : la couleur du
 * thème, ramenée à 4,5:1 par la variante la plus proche si elle n'atteint pas 4,5:1 sur son fond réel.
 * @param {string} color @param {string} bg
 */
const expectedText = (color, bg) => (getContrastRatio(color, bg) >= 4.5 ? color : suggestContrastVariant(color, bg));

/**
 * Script injecté avant tout script de la page : collecte des exceptions et des erreurs console
 * (le client DevTools minimal ne transmet pas les événements), et outils de mesure.
 */
const INIT = `(function () {
  window.__kcErrors = [];
  window.addEventListener('error', function (e) {
    window.__kcErrors.push('exception : ' + (e.message || (e.target && (e.target.src || e.target.href)) || 'ressource'));
  }, true);
  window.addEventListener('unhandledrejection', function (e) {
    window.__kcErrors.push('promesse rejetée : ' + ((e.reason && e.reason.message) || e.reason));
  });
  var original = console.error;
  console.error = function () {
    window.__kcErrors.push('console.error : ' + Array.prototype.slice.call(arguments).join(' '));
    return original.apply(console, arguments);
  };
  function color(el) {
    var m = getComputedStyle(el).color.match(/[\\d.]+/g) || [0, 0, 0];
    return [Number(m[0]), Number(m[1]), Number(m[2])];
  }
  function parseBg(c) {
    var m = c.match(/[\\d.]+/g) || [0, 0, 0, 0];
    return { rgb: [Number(m[0]), Number(m[1]), Number(m[2])], alpha: m.length > 3 ? Number(m[3]) : 1 };
  }
  function walkBg(from) {
    for (var e = from; e; e = e.parentElement) {
      var b = parseBg(getComputedStyle(e).backgroundColor);
      if (b.alpha > 0) return b.rgb;
    }
    return [255, 255, 255];
  }
  // Fond réellement peint derrière un élément. Un .kc-panel (colonne teintée décorative, frère des
  // textes, aria-hidden) se peint sur le fond de la diapositive : on le retient quand son rectangle
  // contient le centre de l'élément. Un fond propre à l'élément ou à un de ses ancêtres, sous la
  // diapositive, reste prioritaire (comme avant).
  function effectiveBg(el) {
    var slide = el.closest ? el.closest('section[data-kc-slide]') : null;
    for (var e = el; e && e !== slide; e = e.parentElement) {
      var b = parseBg(getComputedStyle(e).backgroundColor);
      if (b.alpha > 0) return b.rgb;
    }
    if (slide && el !== slide) {
      var r = el.getBoundingClientRect();
      var cx = r.left + r.width / 2;
      var cy = r.top + r.height / 2;
      var panels = slide.querySelectorAll('.kc-panel');
      for (var i = panels.length - 1; i >= 0; i--) {
        var cs = getComputedStyle(panels[i]);
        if (cs.display === 'none' || cs.opacity === '0') continue;
        var pb = parseBg(cs.backgroundColor);
        if (pb.alpha <= 0) continue;
        var pr = panels[i].getBoundingClientRect();
        if (pr.width <= 0 || pr.height <= 0) continue;
        if (cx >= pr.left && cx <= pr.right && cy >= pr.top && cy <= pr.bottom) {
          if (pb.alpha >= 1) return pb.rgb;
          var under = walkBg(slide);
          return [0, 1, 2].map(function (k) { return Math.round(pb.rgb[k] * pb.alpha + under[k] * (1 - pb.alpha)); });
        }
      }
    }
    return walkBg(slide || el);
  }
  function minFont(el) {
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    var min = Infinity;
    for (var n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent.trim()) continue;
      min = Math.min(min, parseFloat(getComputedStyle(n.parentElement).fontSize));
    }
    return min;
  }
  window.__kcT = {
    slides: function () { return Array.prototype.slice.call(document.querySelectorAll('section[data-kc-slide]')); },
    color: color,
    effectiveBg: effectiveBg,
    minFont: minFont,
    describeActive: function () {
      var a = document.activeElement;
      if (!a) return 'aucun';
      if (a.matches('[data-kc-present]')) return 'present';
      if (a.matches('[data-kc-goto]')) return 'goto:' + a.getAttribute('data-kc-goto');
      if (a.matches('section[data-kc-slide]')) return 'slide:' + a.getAttribute('data-kc-slide');
      return a.tagName.toLowerCase();
    },
    state: function () {
      var cur = document.querySelectorAll('section[data-kc-slide][aria-current="true"]');
      var btn = document.querySelectorAll('[data-kc-goto][aria-current="true"]');
      var live = document.querySelector('[data-kc-live]');
      var counter = document.querySelector('.kc-deck-counter');
      var notes = document.querySelector('[data-kc-notes]');
      return {
        hash: location.hash,
        currentCount: cur.length,
        current: cur.length === 1 ? Number(cur[0].getAttribute('data-kc-slide')) : null,
        buttonCount: btn.length,
        button: btn.length === 1 ? Number(btn[0].getAttribute('data-kc-goto')) : null,
        mode: document.body.getAttribute('data-kc-mode'),
        live: live ? live.textContent.trim() : null,
        counter: counter ? counter.textContent.trim() : null,
        notes: notes ? notes.textContent.trim() : null,
        active: window.__kcT.describeActive(),
        fullscreen: !!document.fullscreenElement
      };
    }
  };
})();`;

/**
 * Sonde posée avant tout script de la page : à la première mise à jour de chaque graphique (dans
 * son constructeur, avant tout affichage), note si une animation est en file (Chart.animator.has)
 * et la valeur de options.animation. Une animation coupée après coup (afterInit) aurait déjà été
 * mise en file à ce moment.
 */
const PROBE_FIRST_UPDATE = `(function () {
  var C;
  Object.defineProperty(window, 'Chart', { configurable: true, get: function () { return C; }, set: function (v) {
    C = v;
    try {
      v.register({ id: 'kcTestFirstUpdate', afterUpdate: function (chart) {
        if (chart.__kcFirst) return;
        chart.__kcFirst = { animation: chart.options.animation, queued: v.animator.has(chart) };
      } });
    } catch (e) {
      (window.__kcErrors = window.__kcErrors || []).push('sonde de la première mise à jour : ' + e.message);
    }
  } });
})();`;

/** Contour de focus de l'élément actif : couleur, style, épaisseur et fonds sur lesquels il se pose. */
const FOCUS_RING = `(function () {
  var T = window.__kcT;
  var a = document.activeElement;
  if (!a || a === document.body) return null;
  var cs = getComputedStyle(a);
  var m = cs.outlineColor.match(/[\\d.]+/g) || [0, 0, 0];
  var slide = a.matches('section[data-kc-slide]');
  // Diapositive : contour à l'intérieur (outline-offset négatif), sur son propre fond. Bouton : contour
  // à l'extérieur, sur le fond de son conteneur, et sur son propre fond (bouton courant de la liste).
  var bgs = [T.effectiveBg(a)];
  if (!slide && a.parentElement) bgs.push(T.effectiveBg(a.parentElement));
  return { who: T.describeActive(), visible: a.matches(':focus-visible'), style: cs.outlineStyle, width: parseFloat(cs.outlineWidth),
    color: [Number(m[0]), Number(m[1]), Number(m[2])], bgs: bgs };
})()`;

/** Mesure de la fenêtre, de la diapositive courante et des canvas de la courante et de ses voisines. */
const MEASURE_VIEWPORT = `(function () {
  var de = document.documentElement;
  var cur = document.querySelector('section[data-kc-slide][aria-current="true"]');
  var r = cur.getBoundingClientRect();
  var n = Number(cur.getAttribute('data-kc-slide'));
  var canvases = Array.prototype.slice.call(document.querySelectorAll('section[data-kc-slide] canvas')).map(function (c) {
    var slide = Number(c.closest('section[data-kc-slide]').getAttribute('data-kc-slide'));
    var chart = window.Chart && Chart.getChart(c);
    var cr = c.getBoundingClientRect();
    return { slide: slide, near: Math.abs(slide - n) <= 1, width: c.width, height: c.height, shownWidth: cr.width,
      dpr: chart ? chart.currentDevicePixelRatio : null };
  });
  return { n: n, sw: de.scrollWidth, sh: de.scrollHeight, iw: window.innerWidth, ih: window.innerHeight, dpr: window.devicePixelRatio,
    rect: { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }, canvases: canvases };
})()`;

/** Canvas de la diapositive courante qui sortent de leur zone graphique (rognés) ou de la fenêtre. */
const MEASURE_CANVAS_FIT = `(function () {
  var cur = document.querySelector('section[data-kc-slide][aria-current="true"]');
  var tol = 1;
  return Array.prototype.slice.call(cur.querySelectorAll('canvas')).map(function (c) {
    var r = c.getBoundingClientRect();
    var zone = c.closest('.kc-slide-chart');
    var z = zone ? zone.getBoundingClientRect() : cur.getBoundingClientRect();
    var out = r.left < z.left - tol || r.top < z.top - tol || r.right > z.right + tol || r.bottom > z.bottom + tol ||
      r.right > window.innerWidth + tol || r.bottom > window.innerHeight + tol;
    return { out: out, canvas: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)],
      zone: [Math.round(z.left), Math.round(z.top), Math.round(z.right), Math.round(z.bottom)] };
  });
})()`;

/** Position, taille, couleur et contraste de chaque rôle, pour chaque diapositive. */
const MEASURE_SLIDES = `(function () {
  var T = window.__kcT;
  return T.slides().map(function (sec) {
    var base = sec.getBoundingClientRect();
    var scale = base.width / 1920;
    function rel(el) {
      if (!el) return null;
      var r = el.getBoundingClientRect();
      return { l: (r.left - base.left) / scale, t: (r.top - base.top) / scale, w: r.width / scale, h: r.height / scale };
    }
    var roles = Array.prototype.slice.call(sec.querySelectorAll('[data-kc-role]')).map(function (el) {
      return { role: el.getAttribute('data-kc-role'), text: el.textContent.trim(), font: T.minFont(el), color: T.color(el), bg: T.effectiveBg(el) };
    });
    function first(role) { return sec.querySelector('[data-kc-role="' + role + '"]'); }
    var number = first('number');
    var charts = Array.prototype.slice.call(sec.querySelectorAll('canvas')).map(function (c) {
      var chart = window.Chart && Chart.getChart(c);
      var zoom = c.clientWidth ? (c.getBoundingClientRect().width / c.clientWidth) / scale : null;
      var ticks = [];
      if (chart) {
        Object.keys(chart.scales).forEach(function (k) {
          var sc = chart.scales[k];
          var o = sc.options || {};
          if (o.display === false || (o.ticks && o.ticks.display === false) || typeof sc.getLabelItems !== 'function') return;
          var items = sc.getLabelItems();
          if (items.length) ticks.push({ axis: k, size: items[0].font.size });
        });
      }
      return { zoom: zoom, ticks: ticks, animation: chart ? chart.options.animation : 'sans graphique' };
    });
    var moving = Array.prototype.slice.call(sec.querySelectorAll('*')).filter(function (el) {
      var s = getComputedStyle(el);
      return s.animationName !== 'none' || s.transitionDuration.split(',').some(function (d) { return d.trim() !== '0s'; });
    }).map(function (el) { return el.tagName.toLowerCase() + '.' + String(el.className).slice(0, 30); });
    return {
      n: Number(sec.getAttribute('data-kc-slide')), gabarit: sec.getAttribute('data-kc-gabarit'),
      title: rel(first('title')), logo: rel(sec.querySelector('img')), images: sec.querySelectorAll('img').length,
      number: rel(number), numberText: number ? number.textContent.trim() : null, numberCount: sec.querySelectorAll('[data-kc-role="number"]').length,
      footer: rel(first('footer')), roles: roles, charts: charts, moving: moving
    };
  });
})()`;

/** Textes qui débordent de leur cadre (diapositives d'une page, courantes ou non). */
const MEASURE_OVERFLOW = `(function () {
  var bad = [];
  window.__kcT.slides().forEach(function (sec) {
    var s = sec.getBoundingClientRect();
    Array.prototype.slice.call(sec.querySelectorAll('[data-kc-role]')).forEach(function (el) {
      var box = el;
      while (box && box.clientHeight === 0) box = box.parentElement;
      var r = el.getBoundingClientRect();
      var tol = 1;
      var n = sec.getAttribute('data-kc-slide');
      var role = el.getAttribute('data-kc-role');
      if (box && box.scrollHeight > box.clientHeight + tol) bad.push('diapositive ' + n + ' ' + role + ' : hauteur ' + box.scrollHeight + ' > ' + box.clientHeight);
      if (box && box.scrollWidth > box.clientWidth + tol) bad.push('diapositive ' + n + ' ' + role + ' : largeur ' + box.scrollWidth + ' > ' + box.clientWidth);
      if (r.left < s.left - tol || r.right > s.right + tol || r.top < s.top - tol || r.bottom > s.bottom + tol) bad.push('diapositive ' + n + ' ' + role + ' : sort de la diapositive');
    });
  });
  return bad;
})()`;

/**
 * Zones : canvas, colonnes teintées (.kc-panel) et cartes de graphique de chaque diapositive, en
 * coordonnées 1920×1080 relatives à la diapositive (indépendantes de l'échelle de la fenêtre).
 * Une carte KPI est dessinée en HTML, sans canvas : sa boîte (.kpi-card) compte comme son graphique.
 */
const MEASURE_ZONES = `(function () {
  return window.__kcT.slides().map(function (sec) {
    var base = sec.getBoundingClientRect();
    var s = base.width / 1920;
    function rel(r) { return { x: (r.left - base.left) / s, y: (r.top - base.top) / s, w: r.width / s, h: r.height / s }; }
    return {
      n: Number(sec.getAttribute('data-kc-slide')), gabarit: sec.getAttribute('data-kc-gabarit'),
      canvases: Array.prototype.map.call(sec.querySelectorAll('canvas, .kpi-card'), function (c) { return rel(c.getBoundingClientRect()); }),
      panels: Array.prototype.map.call(sec.querySelectorAll('.kc-panel'), function (p) {
        var cs = getComputedStyle(p);
        return { hidden: p.getAttribute('aria-hidden'), display: cs.display, bg: cs.backgroundColor, r: rel(p.getBoundingClientRect()) };
      }),
      cards: Array.prototype.map.call(sec.querySelectorAll('.kit-charts-card'), function (k) {
        var cs = getComputedStyle(k);
        return { borders: ['Top', 'Right', 'Bottom', 'Left'].map(function (side) { return cs['border' + side + 'Width'] + ' ' + cs['border' + side + 'Style']; }),
          bg: cs.backgroundColor, shadow: cs.boxShadow };
      }),
      paint: window.__kcT.effectiveBg(sec)
    };
  });
})()`;

/** Graphiques : type, axes (graduations affichées, titre d'axe, grille, police), angles des barres. */
const MEASURE_CHARTS = `(function () {
  var fmt = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 6 });
  return window.__kcT.slides().flatMap(function (sec) {
    return Array.prototype.map.call(sec.querySelectorAll('canvas'), function (c) {
      var chart = Chart.getChart(c);
      var scales = Object.keys(chart.scales).map(function (k) {
        var sc = chart.scales[k];
        var o = sc.options || {};
        var shown = !(o.display === false || (o.ticks && o.ticks.display === false)) && typeof sc.getLabelItems === 'function';
        var items = shown ? sc.getLabelItems() : [];
        return { id: k, type: sc.type, shown: shown,
          ticks: (sc.ticks || []).map(function (t) { return { value: t.value, label: String(t.label), french: fmt.format(t.value) }; }),
          titleDisplay: !!(o.title && o.title.display), titleText: o.title && o.title.text ? String(o.title.text) : '',
          gridDisplay: !(o.grid && o.grid.display === false),
          tickFont: items.length ? String(items[0].font.family) : null };
      });
      var radii = [];
      if (chart.config.type === 'bar') {
        chart.data.datasets.forEach(function (d, i) {
          chart.getDatasetMeta(i).data.slice(0, 3).forEach(function (el) {
            var br = el.options && el.options.borderRadius;
            radii.push(br && typeof br === 'object' ? Object.keys(br).map(function (key) { return br[key]; }) : [br === undefined ? 0 : br]);
          });
        });
      }
      return { n: Number(sec.getAttribute('data-kc-slide')), type: chart.config.type, scales: scales, radii: radii };
    });
  });
})()`;

/** @type {Record<string, {key: string, code: string, vk: number, text?: string}>} */
const KEYS = {
  right: { key: 'ArrowRight', code: 'ArrowRight', vk: 39 },
  left: { key: 'ArrowLeft', code: 'ArrowLeft', vk: 37 },
  space: { key: ' ', code: 'Space', vk: 32, text: ' ' },
  pageDown: { key: 'PageDown', code: 'PageDown', vk: 34 },
  pageUp: { key: 'PageUp', code: 'PageUp', vk: 33 },
  home: { key: 'Home', code: 'Home', vk: 36 },
  end: { key: 'End', code: 'End', vk: 35 },
  tab: { key: 'Tab', code: 'Tab', vk: 9 },
  enter: { key: 'Enter', code: 'Enter', vk: 13, text: '\r' },
  escape: { key: 'Escape', code: 'Escape', vk: 27 },
  f: { key: 'f', code: 'KeyF', vk: 70, text: 'f' }
};
const MOD = { alt: 1, ctrl: 2, meta: 4 };

/**
 * Compile un diaporama avec la commande, hors ligne, sans contrôle de rendu.
 * @param {string} deckFile @param {string} out
 */
function compileDeck(deckFile, out) {
  const r = spawnSync(process.execPath, [CLI, 'deck', deckFile, '-o', out, '--offline', '--no-check'], { encoding: 'utf8', timeout: 180000 });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

/** @param {string} file */
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));

async function main() {
  const chrome = findChrome();
  if (!chrome) {
    console.error('Chrome introuvable : tests du diaporama ignorés (CHROME_PATH).');
    process.exit(2);
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kc-deck-chrome-'));
  /** @type {{child: any, profile: string} | null} */
  let browser = null;
  try {
    // --- Compilation des pages (la commande deck, hors ligne) ---------------------------------
    console.log('\n🔹 Compilation des pages avec kit-charts deck --offline');
    const deckSrc = path.join(FIXTURES, 'complet/deck.json');
    const completDeck = readJson(deckSrc);
    const completOut = path.join(tmp, 'complet');
    const compiled = compileDeck(deckSrc, completOut);
    check(compiled.code === 0, 'deck complet compilé en --offline (exit 0)', `exit ${compiled.code} : ${compiled.out.split('\n').slice(0, 3).join(' | ')}`);
    if (compiled.code !== 0) {
      console.log(`\n🏁 Diaporama dans Chrome : ${passed}/${passed + failed} tests réussis (les scénarios Chrome ont besoin de la page compilée)`);
      process.exit(1);
    }
    const completHtml = path.join(completOut, 'index.html');
    const resolved = readJson(path.join(completOut, 'deck-resolu.json'));

    const longOut = path.join(tmp, 'long');
    const long = compileDeck(path.join(FIXTURES, 'long/deck.json'), longOut);
    check(long.code === 0, 'fixture long compilée en --offline (exit 0)', long.out.split('\n').slice(0, 3).join(' | '));

    // Marque dont le primaire échoue 4,5:1 sur le fond des preuves, au fond de couverture reconnaissable.
    const FADED = { name: 'Pâle', isDark: false, colors: { primary: '#FFE066', accent: '#F2A900', text: '#202A44', background: '#FFF8E7' },
      fonts: { heading: 'Montserrat', body: 'Inter' }, logo: { light: 'logo.svg' }, footer: 'Confidentiel' };
    const fadedDir = path.join(tmp, 'marque-pale');
    fs.mkdirSync(fadedDir);
    fs.writeFileSync(path.join(fadedDir, 'marque.json'), JSON.stringify(FADED, null, 2));
    fs.copyFileSync(path.join(FIXTURES, 'marques/claire/logo.svg'), path.join(fadedDir, 'logo.svg'));
    fs.writeFileSync(path.join(fadedDir, 'deck.json'), JSON.stringify(Object.assign({}, completDeck, { brand: 'marque.json', data: path.join(FIXTURES, 'complet/analyses') }), null, 2));
    const fadedOut = path.join(tmp, 'pale');
    const faded = compileDeck(path.join(fadedDir, 'deck.json'), fadedOut);
    check(faded.code === 0, 'deck à marque pâle compilé en --offline (exit 0)', faded.out.split('\n').slice(0, 3).join(' | '));
    // Sans marque, thème sombre (permis : DECK_THEME_BRAND_MISMATCH ne joue jamais sans marque).
    const darkDir = path.join(tmp, 'sombre-sans-marque');
    fs.mkdirSync(darkDir);
    const darkDeck = Object.assign({}, completDeck, { theme: 'nord-cognitive-dark', data: path.join(FIXTURES, 'complet/analyses') });
    delete darkDeck.brand;
    fs.writeFileSync(path.join(darkDir, 'deck.json'), JSON.stringify(darkDeck, null, 2));
    const darkOut = path.join(tmp, 'sombre');
    const dark = compileDeck(path.join(darkDir, 'deck.json'), darkOut);
    check(dark.code === 0, 'deck sans marque en thème sombre compilé en --offline (exit 0)', dark.out.split('\n').slice(0, 3).join(' | '));
    if (long.code !== 0 || faded.code !== 0 || dark.code !== 0) {
      console.log(`\n🏁 Diaporama dans Chrome : ${passed}/${passed + failed} tests réussis`);
      process.exit(1);
    }
    const fadedHtml = path.join(fadedOut, 'index.html');
    const longHtml = path.join(longOut, 'index.html');
    const darkHtml = path.join(darkOut, 'index.html');
    const darkResolved = readJson(path.join(darkOut, 'deck-resolu.json'));

    // Styles (spec diaporama-styles.md) : complet et long compilés avec le style forcé dans une copie
    // du deck. Une compilation en échec fait échouer ses tests, sans arrêter la suite.
    /** @type {Array<{key: string, style: string, brand: string | null}>} */
    const STYLE_VARIANTS = [
      { key: 'editorial avec marque claire', style: 'editorial', brand: 'claire' },
      { key: 'institutionnel avec marque claire', style: 'institutionnel', brand: 'claire' },
      { key: 'suisse avec marque claire', style: 'suisse', brand: 'claire' },
      { key: 'lisible avec marque claire', style: 'lisible', brand: 'claire' },
      { key: 'lisible sans marque', style: 'lisible', brand: null },
      { key: 'observatoire avec marque sombre', style: 'observatoire', brand: 'sombre' },
      { key: 'observatoire sans marque', style: 'observatoire', brand: null },
      { key: 'projection avec marque sombre', style: 'projection', brand: 'sombre' },
      { key: 'projection sans marque', style: 'projection', brand: null },
      { key: 'editorial sans marque', style: 'editorial', brand: null }
    ];
    /** @param {string} src @param {{style: string, brand: string | null}} v @param {string} label */
    const compileStyled = (src, v, label) => {
      const d = readJson(src);
      d.data = path.resolve(path.dirname(src), d.data);
      if (v.brand) d.brand = path.join(FIXTURES, 'marques', v.brand, 'marque.json');
      else delete d.brand;
      delete d.theme;
      d.style = v.style;
      const dir = path.join(tmp, `src-${label}`);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'deck.json'), JSON.stringify(d, null, 2));
      const out = path.join(tmp, `out-${label}`);
      const r = compileDeck(path.join(dir, 'deck.json'), out);
      return { code: r.code, msg: r.out.split('\n').slice(0, 3).join(' | '), html: path.join(out, 'index.html'), resolved: r.code === 0 ? readJson(path.join(out, 'deck-resolu.json')) : null };
    };
    /** @type {Record<string, any>} */
    const styled = {};
    /** @type {Record<string, any>} */
    const styledLong = {};
    STYLE_VARIANTS.forEach((v, i) => {
      styled[v.key] = compileStyled(path.join(FIXTURES, 'complet/deck.json'), v, `complet-${i}`);
      check(styled[v.key].code === 0, `complet compilé en --offline, ${v.key} (exit 0)`, styled[v.key].msg);
      styledLong[v.key] = compileStyled(path.join(FIXTURES, 'long/deck.json'), v, `long-${i}`);
      check(styledLong[v.key].code === 0, `long compilé en --offline, ${v.key} (exit 0)`, styledLong[v.key].msg);
    });

    // --- Chrome --------------------------------------------------------------------------------
    const launched = await launchChrome(chrome);
    browser = launched;
    const cdp = await connect(launched.wsUrl);
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const send = (/** @type {string} */ m, /** @type {Object} */ p = {}) => cdp.send(m, p, sessionId);
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => null);
    await send('Page.addScriptToEvaluateOnNewDocument', { source: INIT });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: PROBE_FIRST_UPDATE });

    /** Évalue dans la page ; une exception de l'expression elle-même est une erreur du test. */
    const ev = async (/** @type {string} */ expression) => {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error(`expression en échec : ${(r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text}`);
      return r.result.value;
    };
    const waitFor = async (/** @type {string} */ expression, timeout = 8000) => {
      const deadline = Date.now() + timeout;
      while (Date.now() < deadline) {
        if (await ev(expression).catch(() => false)) return true;
        await sleep(80);
      }
      return false;
    };
    /** @type {string[]} */
    let pageErrors = [];
    const collect = async () => {
      const got = await ev('window.__kcErrors.splice(0)').catch(() => []);
      pageErrors.push(...got);
    };
    const setViewport = async (/** @type {number} */ width, /** @type {number} */ height, deviceScaleFactor = 1) => {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: false });
    };
    /** Ouvre une page (en passant par about:blank : une vraie ouverture, pas un hashchange). */
    const open = async (/** @type {string} */ file, hash = '') => {
      await collect();
      await send('Page.navigate', { url: 'about:blank' });
      await waitFor(`location.href === 'about:blank' && document.readyState === 'complete'`, 3000);
      await send('Page.navigate', { url: pathToFileURL(file).href + hash });
      const ready = await waitFor(`(function () {
        var d = document.querySelector('[data-kc-deck]');
        if (!d || document.readyState !== 'complete') return false;
        var all = document.querySelectorAll('[data-kc-render]');
        var done = Array.prototype.filter.call(all, function (x) { return ['ok', 'invalid', 'error'].indexOf(x.getAttribute('data-kc-render')) >= 0; }).length;
        return all.length === Number(d.getAttribute('data-kc-page')) && done === all.length && !!document.querySelector('section[aria-current="true"]');
      })()`, 20000);
      if (ready) await ev(`document.fonts.ready.then(function () { return new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(r); }); }); })`);
      return ready;
    };
    const state = () => ev('window.__kcT.state()');
    /** @param {string} name @param {number} [modifiers] */
    const press = async (name, modifiers = 0) => {
      const k = KEYS[name];
      const base = { key: k.key, code: k.code, windowsVirtualKeyCode: k.vk, nativeVirtualKeyCode: k.vk, modifiers };
      await send('Input.dispatchKeyEvent', Object.assign({ type: k.text ? 'keyDown' : 'rawKeyDown' }, base, k.text ? { text: k.text } : {}));
      await send('Input.dispatchKeyEvent', Object.assign({ type: 'keyUp' }, base));
      await sleep(60);
    };
    const click = async (/** @type {string} */ selector) => {
      const c = await ev(`(function () { var e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; var r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
      if (!c) throw new Error(`élément introuvable : ${selector}`);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c.x, y: c.y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: c.x, y: c.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: c.x, y: c.y, button: 'left', clickCount: 1 });
      await sleep(80);
    };
    const refuseFullscreen = () => ev(`Element.prototype.requestFullscreen = function () { return Promise.reject(new DOMException('refus simulé', 'NotAllowedError')); }; true`);
    /** Une section de test : exceptions de la page = échec. */
    const scenario = async (/** @type {string} */ title, /** @type {() => Promise<void>} */ fn) => {
      console.log(`\n🔹 ${title}`);
      pageErrors = [];
      try {
        await fn();
      } catch (e) {
        check(false, `${title} : exception du test`, firstLine(e));
      }
      await collect();
      check(pageErrors.length === 0, `${title} : aucune exception ni erreur console dans la page`, pageErrors.slice(0, 3).join(' | '));
    };

    const slideCount = resolved.slides.length;
    const chartCount = resolved.slides.reduce((/** @type {number} */ a, /** @type {any} */ s) => a + s.analyses.length, 0);
    const SLIDES = `Array.prototype.slice.call(document.querySelectorAll('section[data-kc-slide]'))`;

    // 1. Rendu réel ----------------------------------------------------------------------------
    // Mutation attrapée : moteur qui ne rend pas un graphique (statut absent ou en erreur), canvas de
    // taille nulle dans une diapositive masquée, plusieurs data-kc-page, diapositive en display:none.
    await scenario('Rendu : tous les graphiques sont dessinés', async () => {
      await setViewport(1920, 1080);
      const ready = await open(completHtml);
      check(ready, 'la page est prête (tous les graphiques ont un statut de rendu)');
      const dom = await ev(`(function () {
        var root = document.querySelectorAll('[data-kc-page]');
        var renders = Array.prototype.map.call(document.querySelectorAll('[data-kc-render]'), function (e) { return e.getAttribute('data-kc-render'); });
        var canvases = Array.prototype.map.call(document.querySelectorAll('canvas'), function (c) { return [c.width, c.height]; });
        var sections = ${SLIDES};
        return { roots: root.length, rootPage: root.length ? Number(root[0].getAttribute('data-kc-page')) : null, rootIsDeck: root.length ? root[0].hasAttribute('data-kc-deck') : false,
          renders: renders, canvases: canvases, sections: sections.length, buttons: document.querySelectorAll('[data-kc-goto]').length,
          labels: sections.map(function (s) { return s.getAttribute('aria-label'); }),
          titles: Array.prototype.map.call(document.querySelectorAll('[data-kc-goto]'), function (b) { return b.textContent.trim().replace(/^\\d+\\.\\s*/, ''); }),
          display: sections.map(function (s) { return getComputedStyle(s).display; }),
          hidden: sections.filter(function (s) { return s.getAttribute('aria-current') !== 'true'; }).map(function (s) { var cs = getComputedStyle(s); return [cs.visibility, cs.position]; }) };
      })()`);
      check(dom.roots === 1 && dom.rootIsDeck, 'un seul data-kc-page, sur la racine du diaporama', `${dom.roots} éléments data-kc-page`);
      check(dom.rootPage === chartCount, 'data-kc-page égal au nombre de graphiques de deck-resolu.json', `data-kc-page ${dom.rootPage}, graphiques ${chartCount}`);
      check(dom.renders.length === chartCount && dom.renders.every((/** @type {string} */ s) => s === 'ok'), 'chaque graphique porte data-kc-render="ok"', dom.renders.join(','));
      check(dom.canvases.length > 0 && dom.canvases.every((/** @type {number[]} */ c) => c[0] > 0 && c[1] > 0), 'chaque canvas a une largeur et une hauteur non nulles', JSON.stringify(dom.canvases));
      check(dom.sections === slideCount && dom.buttons === slideCount, 'autant de diapositives et de boutons de liste que d’entrées de deck-resolu.json', `${dom.sections} sections, ${dom.buttons} boutons, ${slideCount} attendues`);
      // Spec § 8 : la couverture porte son titre seul (comme test/deck-tests.js).
      const wrongLabel = dom.labels
        .map((/** @type {string} */ l, /** @type {number} */ i) => ({ l, i }))
        .filter((/** @type {any} */ x) => x.l !== (x.i === 0 ? dom.titles[0] : `Diapositive ${x.i + 1} sur ${slideCount} : ${dom.titles[x.i]}`));
      check(wrongLabel.length === 0, 'aria-label de chaque diapositive : « Diapositive n sur N : titre », la couverture : son titre', JSON.stringify(wrongLabel.slice(0, 2)));
      check(dom.display.every((/** @type {string} */ d) => d !== 'none'), 'aucune diapositive en display:none', dom.display.join(','));
      check(dom.hidden.length === slideCount - 1 && dom.hidden.every((/** @type {string[]} */ h) => h[0] === 'hidden' && h[1] === 'absolute'), 'les autres diapositives sont en visibility:hidden et position:absolute', JSON.stringify(dom.hidden));
      const cli = spawnSync(process.execPath, [CLI, 'check', completHtml, '--json'], { encoding: 'utf8', timeout: 120000 });
      /** @type {any} */
      let report;
      try {
        report = JSON.parse(cli.stdout);
      } catch {
        report = null;
      }
      check(cli.status === 0 && !!report && report.failed === 0 && report.results.length === 1 && report.results[0].status === 'ok', 'kit-charts check sur la page : exit 0, rendu ok', `exit ${cli.status} ${cli.stdout.slice(0, 200)}${cli.stderr.slice(0, 200)}`);
    });

    // 2. Navigation clavier, adresse, liste ----------------------------------------------------
    // Mutations : raccourci absent ou décalé, adresse non mise à jour, bornes non tenues, modificateurs
    // ignorés, hash hors bornes non réécrit, zone live muette, Tab ou Entrée sans effet sur la liste.
    await scenario('Navigation : clavier, adresse, liste, zone live', async () => {
      await setViewport(1920, 1080);
      await open(completHtml);
      const first = await state();
      check(first.currentCount === 1 && first.buttonCount === 1 && first.current === 1 && first.button === 1, 'au départ : un seul aria-current, sur la première diapositive et son bouton', JSON.stringify(first));

      for (const [mod, bits] of /** @type {Array<[string, number]>} */ ([['Ctrl', MOD.ctrl], ['Alt', MOD.alt], ['Cmd', MOD.meta]])) {
        await press('right', bits);
        const s = await state();
        check(s.current === 1 && s.hash !== '#2', `${mod} + flèche droite : aucune navigation`, JSON.stringify(s));
      }
      await press('right');
      let s = await state();
      check(s.current === 2 && s.hash === '#2' && s.button === 2 && s.currentCount === 1 && s.buttonCount === 1, 'flèche droite : aria-current passe à la 2e (section et bouton), adresse #2', JSON.stringify(s));
      check(s.counter === `2 / ${slideCount}`, 'le compteur affiche « 2 / N »', String(s.counter));

      /** @type {Array<[string, number, string]>} */
      const steps = [['space', 3, 'Espace : suivante'], ['pageDown', 4, 'Page suivante : suivante'], ['left', 3, 'flèche gauche : précédente'], ['pageUp', 2, 'Page précédente : précédente'],
        ['end', slideCount, 'Fin : dernière'], ['right', slideCount, 'flèche droite sur la dernière : reste sur la dernière'], ['home', 1, 'Début : première'], ['left', 1, 'flèche gauche sur la première : reste sur la première']];
      for (const [name, expected, label] of steps) {
        await press(name);
        s = await state();
        check(s.current === expected && s.hash === `#${expected}`, `${label} (diapositive ${expected}, adresse #${expected})`, JSON.stringify(s));
      }

      await press('right');
      await press('right');
      await press('right');
      s = await state();
      const title = await ev(`document.querySelector('[data-kc-goto="${s.current}"]').textContent.trim().replace(/^\\d+\\.\\s*/, '')`);
      check(s.live === `Diapositive ${s.current} sur ${slideCount} : ${title}`, 'la zone aria-live annonce « Diapositive n sur N : titre »', `${s.live} | attendu : Diapositive ${s.current} sur ${slideCount} : ${title}`);
      const liveRegion = await ev(`document.querySelector('[data-kc-live]').getAttribute('aria-live')`);
      check(liveRegion === 'polite', 'la zone d’annonce est aria-live="polite"', String(liveRegion));

      // Ouverture par l'adresse.
      await open(completHtml, '#3');
      s = await state();
      check(s.current === 3 && s.hash === '#3', 'ouvrir avec #3 affiche la troisième', JSON.stringify(s));
      for (const bad of ['#0', '#99', '#abc']) {
        await open(completHtml, bad);
        s = await state();
        check(s.current === 1 && s.hash === '#1' && s.currentCount === 1, `ouvrir avec ${bad} affiche la première et réécrit #1`, JSON.stringify(s));
      }

      // Tab puis Entrée sur le 4e bouton de la liste.
      await open(completHtml);
      let tabs = 0;
      while (tabs < 40 && (await state()).active !== 'goto:4') {
        await press('tab');
        tabs++;
      }
      s = await state();
      check(s.active === 'goto:4', 'Tab atteint le 4e bouton de la liste', `focus : ${s.active} après ${tabs} Tab`);
      await press('enter');
      s = await state();
      check(s.current === 4 && s.hash === '#4' && s.button === 4, 'Entrée sur le 4e bouton : diapositive 4, adresse #4', JSON.stringify(s));
      await press('right');
      s = await state();
      check(s.current === 4 && s.hash === '#4', 'flèche droite avec le focus sur un bouton : l’action native prime, pas de navigation', JSON.stringify(s));
    });

    // 3. Notes de l'orateur --------------------------------------------------------------------
    // Mutation : notes jamais affichées, ou restées affichées sur la diapositive suivante.
    await scenario('Notes de l’orateur', async () => {
      await setViewport(1920, 1080);
      await open(completHtml);
      const withNotes = completDeck.sections.flatMap((/** @type {any} */ s) => s.slides).find((/** @type {any} */ s) => s.notes);
      const found = await ev(`(function () {
        var n = ${JSON.stringify(withNotes.notes)};
        var hit = ${SLIDES}.filter(function (s) { var t = s.querySelector('template.kc-slide-notes'); return t && t.content.textContent.indexOf(n) >= 0; });
        return hit.length === 1 ? Number(hit[0].getAttribute('data-kc-slide')) : null;
      })()`);
      check(found !== null, 'les notes de deck.json se retrouvent dans exactement une diapositive', String(found));
      if (found === null) return;
      await open(completHtml, `#${found}`);
      let s = await state();
      check(s.notes !== null && s.notes.includes(withNotes.notes), `diapositive ${found} : le panneau de notes affiche les notes écrites`, String(s.notes));
      await open(completHtml, `#${found - 1}`);
      s = await state();
      check(s.notes === '', `diapositive ${found - 1} (sans notes) : le panneau de notes est vide`, String(s.notes));
    });

    // 4. Mode présentation ---------------------------------------------------------------------
    // Mutations : bouton sans effet, mode jamais quitté (Échap ou fullscreenchange), clic sans avance,
    // focus non déplacé ou non rendu, erreur console quand le plein écran est refusé.
    await scenario('Présentation : plein écran réel (ou refus du navigateur), clic, sortie', async () => {
      await setViewport(1920, 1080);
      await open(completHtml);
      const btn = await ev(`(function () { var b = document.querySelector('[data-kc-present]'); return { tag: b.tagName, type: b.getAttribute('type'), keys: b.getAttribute('aria-keyshortcuts') }; })()`);
      check(btn.tag === 'BUTTON' && btn.type === 'button' && btn.keys === 'F', 'le bouton « Présenter » est un <button type="button" aria-keyshortcuts="F">', JSON.stringify(btn));
      let s = await state();
      check(s.mode === 'normal', 'avant : data-kc-mode="normal"', String(s.mode));
      await click('[data-kc-present]');
      const entered = await waitFor(`document.body.getAttribute('data-kc-mode') === 'presentation'`);
      s = await state();
      check(entered, 'clic sur « Présenter » : data-kc-mode="presentation"', String(s.mode));
      check(s.active === 'slide:1', 'à l’entrée, le focus passe sur la section courante', `focus : ${s.active}`);
      await click('section[data-kc-slide][aria-current="true"]');
      s = await state();
      check(s.current === 2 && s.hash === '#2', 'clic sur la diapositive en présentation : diapositive 2, adresse #2', JSON.stringify(s));
      const real = await ev('!!document.fullscreenElement');
      if (real) await ev('document.exitFullscreen().then(function () { return true; })');
      else await press('escape');
      const left = await waitFor(`document.body.getAttribute('data-kc-mode') === 'normal'`);
      s = await state();
      check(left, `sortie par ${real ? 'document.exitFullscreen() (plein écran obtenu)' : 'Échap (plein écran refusé par le navigateur)'} : data-kc-mode="normal"`, JSON.stringify(s));
      check(s.active === 'present', 'à la sortie, le focus revient sur le bouton « Présenter »', `focus : ${s.active}`);
    });

    await scenario('Présentation : plein écran refusé, touche F, Tab puis Entrée et Espace, Échap', async () => {
      await setViewport(1920, 1080);
      await open(completHtml);
      await refuseFullscreen();
      await press('f');
      let s = await state();
      check(s.mode === 'presentation' && !s.fullscreen, 'touche F avec plein écran refusé : le mode s’affiche dans la fenêtre', JSON.stringify(s));
      await press('escape');
      s = await state();
      check(s.mode === 'normal' && s.active === 'present', 'Échap quand le plein écran a été refusé : retour au mode normal, focus sur le bouton', JSON.stringify(s));
      await ev('document.activeElement.blur(); true');
      await open(completHtml);
      await refuseFullscreen();
      let tabs = 0;
      while (tabs < 10 && (await state()).active !== 'present') {
        await press('tab');
        tabs++;
      }
      check((await state()).active === 'present', 'Tab atteint le bouton « Présenter »', `${tabs} Tab`);
      await press('enter');
      s = await state();
      check(s.mode === 'presentation', 'Entrée sur le bouton : mode présentation', JSON.stringify(s));
      await press('escape');
      s = await state();
      check(s.mode === 'normal' && s.active === 'present', 'Échap : retour, focus sur le bouton', JSON.stringify(s));
      await press('space');
      s = await state();
      check(s.mode === 'presentation', 'Espace sur le bouton : mode présentation', JSON.stringify(s));
    });

    // 5. Échelle à plusieurs tailles de fenêtre, sans recharger --------------------------------
    // Mutations : échelle figée au chargement, page qui défile, diapositive rognée, devicePixelRatio
    // des graphiques non recalculé (flou en 4K), voisines et lointaines confondues.
    await scenario('Échelle : 1280×720, 3840×2160 puis 1920×1080 à deviceScaleFactor 2, sans recharger', async () => {
      await setViewport(1920, 1080);
      await open(completHtml, '#7');
      await refuseFullscreen();
      /** @type {Array<[number, number, number]>} */
      const sizes = [[1280, 720, 1], [3840, 2160, 1], [1920, 1080, 2]];
      /** @type {Record<string, number>} */
      const normalWidth = {};
      for (const [w, h, dsf] of sizes) {
        await setViewport(w, h, dsf);
        for (const mode of ['normal', 'presentation']) {
          if (mode === 'presentation') {
            await ev('document.activeElement.blur(); true');
            await press('f');
            await waitFor(`document.body.getAttribute('data-kc-mode') === 'presentation'`);
          }
          // Laisse le temps au moteur de recalculer (redimensionnement), puis mesure l'état stable.
          /** @type {any} */
          let m = null;
          const ok = (/** @type {any} */ x) => x.canvases.filter((/** @type {any} */ c) => c.near).every((/** @type {any} */ c) => c.width >= c.shownWidth * x.dpr - 1);
          for (let i = 0; i < 40; i++) {
            m = await ev(MEASURE_VIEWPORT);
            // Attend aussi que les graphiques lointains aient reçu le resize : sinon la mesure part
            // avant le gestionnaire du moteur (course, pas un défaut). L'assertion ne change pas.
            const farSettled = m.canvases.filter((/** @type {any} */ c) => !c.near).every((/** @type {any} */ c) => c.dpr === m.dpr);
            if (m.dpr === dsf && ok(m) && farSettled) break;
            await sleep(100);
          }
          const tag = `${w}×${h} dSF ${dsf}, ${mode}`;
          check(m.dpr === dsf && m.iw === w && m.ih === h, `${tag} : la fenêtre émulée est celle demandée`, `dpr ${m.dpr}, ${m.iw}×${m.ih}`);
          check(m.sw <= m.iw && m.sh <= m.ih, `${tag} : la page ne défile pas`, `scroll ${m.sw}×${m.sh} pour ${m.iw}×${m.ih}`);
          check(m.rect.l >= -0.5 && m.rect.t >= -0.5 && m.rect.r <= m.iw + 0.5 && m.rect.b <= m.ih + 0.5, `${tag} : la diapositive courante est entière dans la fenêtre`, JSON.stringify(m.rect));
          const mine = m.canvases.filter((/** @type {any} */ c) => c.slide === m.n);
          check(mine.length > 0 && ok(m), `${tag} : canvas.width ≥ largeur affichée × devicePixelRatio (courante et voisines)`, JSON.stringify(m.canvases.filter((/** @type {any} */ c) => c.near)));
          const near = m.canvases.filter((/** @type {any} */ c) => c.near);
          const far = m.canvases.filter((/** @type {any} */ c) => !c.near);
          check(near.length > 0 && near.every((/** @type {any} */ c) => c.dpr >= m.dpr), `${tag} : devicePixelRatio des graphiques voisins au moins celui de la fenêtre`, JSON.stringify(near.map((/** @type {any} */ c) => c.dpr)));
          check(far.length > 0 && far.every((/** @type {any} */ c) => c.dpr === m.dpr), `${tag} : les graphiques lointains gardent le devicePixelRatio de la fenêtre`, JSON.stringify(far.map((/** @type {any} */ c) => [c.slide, c.dpr])));
          if (w === 3840) check(near.every((/** @type {any} */ c) => c.dpr > m.dpr), `${tag} : en 4K, le devicePixelRatio des voisins dépasse celui de la fenêtre`, JSON.stringify(near.map((/** @type {any} */ c) => c.dpr)));
          if (mode === 'normal') normalWidth[`${w}x${dsf}`] = m.rect.w;
          else {
            check(m.rect.w >= normalWidth[`${w}x${dsf}`] - 0.5, `${tag} : la diapositive n’est pas plus petite qu’en vue normale`, `${m.rect.w} contre ${normalWidth[`${w}x${dsf}`]}`);
            check(Math.max(m.rect.w / m.iw, m.rect.h / m.ih) >= 0.95, `${tag} : la diapositive remplit la fenêtre`, JSON.stringify(m.rect));
            await press('escape');
            await waitFor(`document.body.getAttribute('data-kc-mode') === 'normal'`);
          }
        }
      }
      // Retour à la petite taille : l'échelle se recalcule dans l'autre sens, et les voisins changent avec la diapositive.
      await setViewport(1280, 720);
      await sleep(300);
      await ev('document.activeElement.blur(); true');
      await press('home');
      /** @type {any} */
      let back = null;
      for (let i = 0; i < 40; i++) {
        back = await ev(MEASURE_VIEWPORT);
        const stale = back.canvases.filter((/** @type {any} */ c) => c.slide === 7).some((/** @type {any} */ c) => c.dpr !== back.dpr);
        if (back.n === 1 && !stale) break;
        await sleep(100);
      }
      const seven = back.canvases.filter((/** @type {any} */ c) => c.slide === 7);
      check(back.n === 1 && seven.length > 0 && seven.every((/** @type {any} */ c) => c.dpr === back.dpr), 'après retour à la diapositive 1, les graphiques de la 7 (devenue lointaine) reprennent le devicePixelRatio de la fenêtre', JSON.stringify(seven.map((/** @type {any} */ c) => c.dpr)));
      await setViewport(1000, 800);
      await open(completHtml);
      await refuseFullscreen();
      await press('f');
      await waitFor(`document.body.getAttribute('data-kc-mode') === 'presentation'`);
      const around = await ev(`(function () {
        var e = document.elementFromPoint(window.innerWidth / 2, 4);
        for (; e; e = e.parentElement) { var c = getComputedStyle(e).backgroundColor; if (c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') return c; }
        return 'transparent';
      })()`);
      check(around === 'rgb(0, 0, 0)', 'présentation dans une fenêtre qui n’est pas en 16:9 : fond noir autour de la diapositive', String(around));
    });

    // 5 bis. Graphiques entiers dans leur zone, en vue normale et en présentation ----------------
    // Mutation : le moteur redimensionne un graphique d'après sa taille affichée (transformée), si
    // bien qu'en présentation le canvas déborde de sa zone et sort de la fenêtre (axes rognés).
    await scenario('Échelle : chaque graphique tient dans sa zone, vue normale et présentation', async () => {
      const proofs = resolved.slides.filter((/** @type {any} */ s) => PROOF_GABARITS.includes(s.gabarit)).map((/** @type {any} */ s) => s.n);
      await setViewport(1920, 1080);
      await open(completHtml);
      await refuseFullscreen();
      /** @type {string[]} */
      const bad = [];
      let measured = 0;
      for (const [w, h] of [[1600, 900], [1920, 1080]]) {
        await setViewport(w, h);
        for (const mode of ['normal', 'presentation']) {
          if (mode === 'presentation') {
            await ev('document.activeElement.blur(); true');
            await press('f');
            await waitFor(`document.body.getAttribute('data-kc-mode') === 'presentation'`);
          }
          for (const n of proofs) {
            await ev(`location.hash = '#${n}'; true`);
            await waitFor(`document.querySelector('section[data-kc-slide="${n}"]').getAttribute('aria-current') === 'true'`);
            /** @type {any[]} */
            let fit = [];
            for (let i = 0; i < 20; i++) {
              await ev('new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(r); }); })');
              fit = await ev(MEASURE_CANVAS_FIT);
              if (!fit.some(f => f.out)) break;
              await sleep(100);
            }
            measured += fit.length;
            fit.filter(f => f.out).forEach(f => bad.push(`${w}×${h} ${mode} diapositive ${n} : canvas ${JSON.stringify(f.canvas)}, zone ${JSON.stringify(f.zone)}`));
          }
          if (mode === 'presentation') {
            await press('escape');
            await waitFor(`document.body.getAttribute('data-kc-mode') === 'normal'`);
          }
        }
      }
      check(measured > 0, 'des canvas de preuves sont mesurés', String(measured));
      check(bad.length === 0, 'chaque canvas reste dans sa zone graphique et dans la fenêtre (1600×900 et 1920×1080, vue normale et présentation)', bad.slice(0, 4).join(' ; '));
    });

    // 5 ter. Sans marque, thème sombre : couverture au fond du thème, intercalaires en aplat ------
    // Mutation : repli fixe (#ffffff, #1a1a1a) des diapositives de structure quand aucune marque
    // n'est donnée (couverture blanche au milieu de preuves sombres) ; intercalaire de projection
    // sans aplat (spec diaporama-styles § 1 : « intercalaire en aplat »), ou aplat d'une autre
    // couleur que `solid` du style, ou texte d'aplat hors --ds-on-solid.
    await scenario('Sans marque, thème sombre : couverture au fond du thème, intercalaires en aplat du style', async () => {
      await setViewport(1920, 1080);
      await open(darkHtml);
      const theme = themeTokens.THEMES[darkResolved.theme];
      check(darkResolved.theme === 'nord-cognitive-dark' && !!theme && theme.isDark === true, 'précondition : thème nord-cognitive-dark, sombre', String(darkResolved.theme));
      const got = await ev(`(function () {
        var T = window.__kcT;
        function info(sel) { var s = document.querySelector(sel); return s ? { bg: T.effectiveBg(s), color: T.color(s.querySelector('[data-kc-role="title"]')) } : null; }
        return { cover: info('section[data-kc-gabarit="couverture"]'), inter: info('section[data-kc-gabarit="intercalaire"]'), proof: info('section[data-kc-gabarit="graphique"]') };
      })()`);
      check(!!got.cover && !!got.proof && toHex(got.cover.bg) === toHex(got.proof.bg), 'fond de la couverture = fond des preuves (thème sombre, sans marque)', got.cover && got.proof ? `${toHex(got.cover.bg)} contre ${toHex(got.proof.bg)}` : JSON.stringify(got));
      // Spec diaporama-styles § 2 : sans theme ni marque, le style par défaut du thème sombre est projection ;
      // § 3 : sans marque, l'aplat est `solid` du style (« accent » : la teinte de mise en avant du thème).
      const projection = readStyle('projection');
      const solid = projection ? (projection.solid === 'accent' ? theme.emphasis.focal : projection.solid) : null;
      const onSolid = solid ? (getContrastRatio('#FFFFFF', solid) >= 4.5 ? '#FFFFFF' : '#000000') : null;
      check(!!got.inter && !!got.proof && !!solid && toHex(got.inter.bg).toUpperCase() === hexUp(solid), `fond des intercalaires = aplat du style projection (${solid})`, got.inter ? `${toHex(got.inter.bg)} au lieu de ${solid}` : JSON.stringify(got));
      check(!!got.inter && !!onSolid && toHex(got.inter.color).toUpperCase() === onSolid, `titre des intercalaires en blanc ou noir selon le contraste sur l'aplat (${onSolid})`, got.inter ? toHex(got.inter.color) : '');
      check(!!got.inter && !!got.proof && toHex(got.inter.bg) !== toHex(got.proof.bg), 'fond des intercalaires différent du fond des preuves (aplat, plus le fond du thème)', got.inter && got.proof ? toHex(got.inter.bg) : '');
      check(!!got.cover && toHex(got.cover.color).toLowerCase() === String(theme.textPrimary).toLowerCase(), `titre de la couverture en textPrimary du thème (${theme.textPrimary})`, got.cover ? toHex(got.cover.color) : '');
    });

    // 6. Échelle commune d'une comparaison -----------------------------------------------------
    // Mutation : le compilateur n'impose pas valueAxis.max (l'axe du Nord s'arrête vers 140).
    await scenario('Comparaison : échelle commune des deux graphiques', async () => {
      await setViewport(1920, 1080);
      await open(completHtml);
      const cmp = resolved.slides.find((/** @type {any} */ s) => s.gabarit === 'comparaison');
      const axes = await ev(`(function () {
        var sec = document.querySelector('section[data-kc-slide="${cmp.n}"]');
        return Array.prototype.map.call(sec.querySelectorAll('canvas'), function (c) { var y = Chart.getChart(c).scales.y; return { min: y.min, max: y.max }; });
      })()`);
      const maxima = completDeck.sections.flatMap((/** @type {any} */ s) => s.slides).find((/** @type {any} */ s) => s.analyses).analyses.map((/** @type {string} */ id) => {
        const rows = fs.readFileSync(path.join(FIXTURES, 'complet/analyses', `${id}.csv`), 'utf8').trim().split('\n').slice(1);
        return Math.max(...rows.map(r => Number(r.split(',')[1])));
      });
      check(axes.length === 2 && axes[0].max === axes[1].max, 'les deux graphiques ont le même maximum d’axe', JSON.stringify(axes));
      check(axes.length === 2 && axes[0].max >= Math.max(...maxima), `le maximum commun couvre la plus grande valeur des données (${Math.max(...maxima)})`, JSON.stringify(axes));
      check(axes.length === 2 && axes.every((/** @type {any} */ a) => a.min === 0), 'le minimum reste 0 (Y=0)', JSON.stringify(axes));
    });

    // 7. Gabarits : invariants -----------------------------------------------------------------
    // Mutations : titre, logo, numéro ou pied qui bougent d'un gabarit à l'autre, texte sous sa taille
    // minimale, contraste insuffisant, animation CSS ou Chart.js, graduations projetées sous 18 px,
    // numéro faux ou présent sur la couverture, image autre que le logo.
    /**
     * Invariants des gabarits (spec diaporama § 4, rejoués dans chaque style : diaporama-styles § 6).
     * @param {string} file @param {any} resolved deck-resolu.json de la page @param {string} tag préfixe des libellés @param {boolean} sameZoom @param {boolean} [withLogo] faux sans marque : pas de logo à ancrer @param {number} [minContrast] seuil WCAG (4,5 par défaut, 7 pour lisible)
     */
    const invariants = async (file, resolved, tag, sameZoom, withLogo = true, minContrast = 4.5) => {
      /** @param {boolean} cond @param {string} label @param {string} [detail] */
      const check = (cond, label, detail) => checkRoot(cond, `${tag}${label}`, detail);
      const slideCount = resolved.slides.length;
      await setViewport(1920, 1080);
      await open(file);
      /** @type {any[]} */
      const slides = await ev(MEASURE_SLIDES);
      const proofs = slides.filter(s => PROOF_GABARITS.includes(s.gabarit));
      check(slides.length === slideCount, 'toutes les diapositives sont mesurées', `${slides.length} sur ${slideCount}`);
      check(proofs.length > 1 && proofs.length === resolved.slides.filter((/** @type {any} */ s) => PROOF_GABARITS.includes(s.gabarit)).length, 'les diapositives de preuve mesurées sont celles de deck-resolu.json', `${proofs.length}`);
      /** @type {Array<[string, string]>} */
      const anchors = [['title', 'titre'], ['logo', 'logo'], ['number', 'numéro'], ['footer', 'pied de page']];
      for (const [field, label] of anchors) {
        if (field === 'logo' && !withLogo) continue;
        const missing = proofs.filter(p => !p[field]).map(p => p.n);
        check(missing.length === 0, `${label} présent sur chaque preuve`, `absent des diapositives ${missing.join(', ')}`);
        const ref = proofs.find(p => p[field]);
        const moved = ref ? proofs.filter(p => p[field] && (Math.abs(p[field].l - ref[field].l) > 1 || Math.abs(p[field].t - ref[field].t) > 1)).map(p => `${p.n} (${p[field].l.toFixed(1)}, ${p[field].t.toFixed(1)}) contre (${ref[field].l.toFixed(1)}, ${ref[field].t.toFixed(1)})`) : ['aucune référence'];
        check(moved.length === 0, `${label} à la même position sur toutes les preuves, à 1 px près`, moved.join(' ; '));
      }
      const logoRef = proofs.find(p => p.logo);
      const logoSize = logoRef ? proofs.filter(p => p.logo && (Math.abs(p.logo.w - logoRef.logo.w) > 1 || Math.abs(p.logo.h - logoRef.logo.h) > 1)).map(p => p.n) : [];
      if (withLogo) check(logoRef && logoSize.length === 0, 'logo de la même taille sur toutes les preuves', `diapositives ${logoSize.join(', ')}`);
      else check(!logoRef, 'sans marque : aucun logo dans les preuves', `diapositives ${proofs.filter(p => p.logo).map(p => p.n).join(', ')}`);
      check(slides.every(s => s.images <= 1), 'aucune image autre que le logo dans une diapositive', JSON.stringify(slides.filter(s => s.images > 1).map(s => [s.n, s.images])));

      const cover = slides.find(s => s.n === 1);
      check(!!cover && cover.numberCount === 0, 'la couverture n’affiche pas de numéro', `${cover && cover.numberCount} numéro(s)`);
      const badNumbers = slides.filter(s => s.n !== 1 && (s.numberCount !== 1 || s.numberText !== `${s.n} / ${slideCount}`)).map(s => `${s.n} : « ${s.numberText} » (${s.numberCount})`);
      check(badNumbers.length === 0, 'chaque autre diapositive affiche « n / N » une seule fois', badNumbers.join(' ; '));

      for (const [role, min] of Object.entries(ROLE_MIN_PX)) {
        const all = slides.flatMap(s => s.roles.filter((/** @type {any} */ r) => r.role === role).map((/** @type {any} */ r) => Object.assign({ n: s.n }, r)));
        const small = all.filter(r => !(r.font >= min));
        check(all.length > 0 && small.length === 0, `rôle ${role} : ${all.length} texte(s), tous d’au moins ${min} px`, small.slice(0, 3).map(r => `diapositive ${r.n} : ${r.font} px « ${r.text.slice(0, 30)} »`).join(' ; '));
      }
      const unknown = slides.flatMap(s => s.roles.filter((/** @type {any} */ r) => !(r.role in ROLE_MIN_PX)).map((/** @type {any} */ r) => `${s.n} : ${r.role}`));
      check(unknown.length === 0, 'tous les rôles marqués sont connus (title, text, note, number, footer)', unknown.join(' ; '));

      const lowContrast = slides.flatMap(s => s.roles.filter((/** @type {any} */ r) => r.text).map((/** @type {any} */ r) => ({ n: s.n, role: r.role, ratio: getContrastRatio(toHex(r.color), toHex(r.bg)) }))).filter(r => !(r.ratio >= minContrast));
      check(lowContrast.length === 0, `contraste d’au moins ${minContrast}:1 pour chaque texte marqué, contre le fond de sa diapositive`, lowContrast.slice(0, 3).map(r => `diapositive ${r.n} ${r.role} : ${r.ratio}`).join(' ; '));

      const moving = slides.flatMap(s => s.moving.map((/** @type {string} */ m) => `${s.n} ${m}`));
      check(moving.length === 0, 'aucun élément avec animation ni transition (animation-name none, transition-duration 0s)', moving.slice(0, 4).join(' ; '));
      const charts = slides.flatMap(s => s.charts);
      check(charts.length > 0 && charts.every(c => c.animation === false), 'Chart.js : animation désactivée sur chaque graphique', JSON.stringify(charts.map(c => c.animation)));

      const effective = charts.flatMap(c => c.ticks.map((/** @type {any} */ t) => ({ axis: t.axis, px: t.size * c.zoom })));
      check(effective.length > 0, 'des graduations sont mesurées', String(effective.length));
      const tiny = effective.filter(t => !(t.px >= FONT_FLOOR_PX - 0.01));
      check(tiny.length === 0, `taille effective des graduations (police × zoom des zones graphiques) d’au moins ${FONT_FLOOR_PX} px à 1920×1080`, tiny.slice(0, 3).map(t => `${t.axis} : ${t.px.toFixed(1)} px`).join(' ; '));
      const zooms = [...new Set(charts.map(c => c.zoom === null ? null : Math.round(c.zoom * 100) / 100))];
      if (sameZoom) check(zooms.length === 1 && zooms[0] !== null && zooms[0] > 1, 'toutes les zones graphiques sont agrandies du même facteur (> 1)', JSON.stringify(zooms));
    };
    await scenario('Gabarits : positions, tailles, contrastes, animations', async () => {
      await invariants(completHtml, resolved, '', true);
    });

    // 7 bis. Animation coupée dès la création -----------------------------------------------------
    // Mutation : animation: false posée après coup (afterInit puis update('none')) : l'animation
    // d'un template animé est déjà en file à la première mise à jour du graphique.
    // Les templates coupent déjà leur animation (getAccessibleAnimationOptions de theme-tokens.js
    // renvoie false) : la seconde passe les rend animés (400 ms) pour prouver que le diaporama coupe
    // l'animation lui-même, dès la création.
    const ANIMATED_TEMPLATES = `(function () {
      var K;
      Object.defineProperty(window, 'KitChartsTheme', { configurable: true, get: function () { return K; }, set: function (v) {
        K = v;
        v.getAccessibleAnimationOptions = function (t, o) { return o; };
      } });
    })();`;
    await scenario('Animation : aucune animation en file dès la création de chaque graphique', async () => {
      await setViewport(1920, 1080);
      for (const animated of [false, true]) {
        const tag = animated ? 'templates rendus animés' : 'templates tels quels';
        const added = animated ? await send('Page.addScriptToEvaluateOnNewDocument', { source: ANIMATED_TEMPLATES }) : null;
        /** @type {any[]} */
        let got;
        try {
          await open(completHtml);
          got = await ev(`Array.prototype.map.call(document.querySelectorAll('section[data-kc-slide] canvas'), function (c) {
            var ch = Chart.getChart(c);
            var n = c.closest('section[data-kc-slide]').getAttribute('data-kc-slide');
            return { n: n, probed: !!(ch && ch.__kcFirst), first: ch && ch.__kcFirst, running: ch ? Chart.animator.running(ch) : null };
          })`);
        } finally {
          if (added) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: added.identifier });
        }
        check(got.length > 0 && got.every(g => g.probed), `${tag} : chaque graphique sur canvas est vu par la sonde à sa première mise à jour`, JSON.stringify(got.map(g => [g.n, g.probed])));
        const queued = got.filter(g => !g.first || g.first.queued !== false || g.first.animation !== false);
        check(got.length > 0 && queued.length === 0, `${tag} : à la première mise à jour, options.animation vaut false et aucune animation n’est en file`, JSON.stringify(queued.map(g => [g.n, g.first])));
        check(got.every(g => g.running === false), `${tag} : après chargement, aucune animation en cours (Chart.animator.running)`, JSON.stringify(got.map(g => [g.n, g.running])));
      }
    });

    // 7 ter. Contour de focus ---------------------------------------------------------------------
    // Mutation : couleur de contour figée (#1a73e8 : 2,77:1 sur le fond de nord-cognitive-dark,
    // 2,23:1 sur ses cartes), ou contour retiré.
    /** @param {string} file @param {string} label */
    const focusRings = async (file, label) => {
      await setViewport(1920, 1080);
      await open(file);
      await refuseFullscreen();
      await ev('document.activeElement.blur(); true');
      /** @type {any[]} */
      const rings = [];
      let tabs = 0;
      while (tabs < 10 && (await state()).active !== 'present') {
        await press('tab');
        tabs++;
      }
      rings.push(await ev(FOCUS_RING));
      await press('tab'); // bouton courant de la liste (fond de carte)
      rings.push(await ev(FOCUS_RING));
      await press('tab'); // bouton suivant (fond de la liste)
      rings.push(await ev(FOCUS_RING));
      await ev('document.activeElement.blur(); true');
      await press('f'); // présentation : focus sur la couverture (diapositive de structure)
      rings.push(await ev(FOCUS_RING));
      const proof = resolved.slides.find((/** @type {any} */ s) => s.gabarit === 'graphique');
      await ev(`location.hash = '#${proof.n}'; true`);
      await waitFor(`document.activeElement && document.activeElement.getAttribute('data-kc-slide') === '${proof.n}'`);
      rings.push(await ev(FOCUS_RING));
      await press('escape');
      const who = rings.map(r => (r ? r.who : 'aucun'));
      check(who.join(', ') === ['present', 'goto:1', 'goto:2', 'slide:1', `slide:${proof.n}`].join(', '),`${label} : le focus clavier atteint le bouton « Présenter », deux boutons de la liste, la couverture et une preuve`, who.join(', '));
      const hidden = rings.filter(r => r && !(r.visible && r.style !== 'none' && r.width >= 2)).map(r => `${r.who} (${r.style} ${r.width}px)`);
      check(rings.every(Boolean) && hidden.length === 0, `${label} : contour de focus visible (:focus-visible, au moins 2 px)`, hidden.join(' ; '));
      const low = rings.filter(Boolean).flatMap(r => r.bgs.map((/** @type {number[]} */ bg) => ({ who: r.who, ratio: getContrastRatio(toHex(r.color), toHex(bg)), pair: `${toHex(r.color)} sur ${toHex(bg)}` }))).filter(x => !(x.ratio >= 3));
      check(rings.every(Boolean) && low.length === 0, `${label} : contraste du contour de focus d’au moins 3:1 contre chaque fond réel`, low.map(x => `${x.who} : ${x.pair} = ${x.ratio}`).join(' ; '));
    };
    await scenario('Contour de focus : contraste d’au moins 3:1, thème clair et thème sombre', async () => {
      await focusRings(completHtml, 'thème clair avec marque');
      await focusRings(darkHtml, 'nord-cognitive-dark sans marque');
    });

    // 8. Marque --------------------------------------------------------------------------------
    // Mutations : titre toujours en primaire (sans test de contraste) ou jamais ; fond de couverture
    // du thème au lieu de la marque ; police téléchargée (requête réseau) ; texte courant en couleur de
    // marque ; débordement d'un texte au maximum permis.
    const titleColors = async (/** @type {string} */ file) => {
      await open(file);
      return ev(`(function () {
        var T = window.__kcT;
        return T.slides().filter(function (s) { return ${JSON.stringify(PROOF_GABARITS)}.indexOf(s.getAttribute('data-kc-gabarit')) >= 0; }).map(function (s) {
          var t = s.querySelector('[data-kc-role="title"]');
          return { n: s.getAttribute('data-kc-slide'), color: T.color(t), bg: T.effectiveBg(t), family: getComputedStyle(t).fontFamily };
        });
      })()`);
    };
    await scenario('Marque : titre en couleur primaire si elle passe 4,5:1, sinon en texte', async () => {
      await setViewport(1920, 1080);
      const claire = readJson(path.join(FIXTURES, 'marques/claire/marque.json'));
      const passing = await titleColors(completHtml);
      const hexPrimary = claire.colors.primary;
      check(passing.length > 1 && passing.every((/** @type {any} */ t) => getContrastRatio(hexPrimary, toHex(t.bg)) >= 4.5), 'précondition : le primaire de la marque claire passe 4,5:1 sur le fond des preuves', JSON.stringify(passing.map((/** @type {any} */ t) => toHex(t.bg))));
      check(passing.every((/** @type {any} */ t) => toHex(t.color).toLowerCase() === hexPrimary.toLowerCase()), `primaire qui passe : titre de chaque preuve en ${hexPrimary}`, JSON.stringify(passing.map((/** @type {any} */ t) => toHex(t.color))));
      check(passing.every((/** @type {any} */ t) => t.family.replace(/["']/g, '').split(',')[0].trim() === claire.fonts.heading), `la police de titre commence par celle de la marque (${claire.fonts.heading}), sans téléchargement`, JSON.stringify(passing.map((/** @type {any} */ t) => t.family)));

      const failing = await titleColors(fadedHtml);
      check(failing.length > 1 && failing.every((/** @type {any} */ t) => getContrastRatio(FADED.colors.primary, toHex(t.bg)) < 4.5), 'précondition : le primaire de la marque pâle échoue 4,5:1 sur le fond des preuves', JSON.stringify(failing.map((/** @type {any} */ t) => toHex(t.bg))));
      check(failing.every((/** @type {any} */ t) => toHex(t.color).toLowerCase() === FADED.colors.text.toLowerCase()), `primaire qui échoue : titre de chaque preuve en colors.text (${FADED.colors.text})`, JSON.stringify(failing.map((/** @type {any} */ t) => toHex(t.color))));

      const coverBg = await ev(`(function () {
        var s = document.querySelector('section[data-kc-slide="1"]');
        var r = s.getBoundingClientRect();
        var e = document.elementFromPoint(r.left + 3, r.top + 3);
        for (; e; e = e.parentElement) { var m = getComputedStyle(e).backgroundColor.match(/[\\d.]+/g); if (m && (m.length < 4 || Number(m[3]) > 0)) return [Number(m[0]), Number(m[1]), Number(m[2])]; }
        return null;
      })()`);
      check(!!coverBg && toHex(coverBg).toUpperCase() === FADED.colors.background, `fond de la couverture = colors.background de la marque (${FADED.colors.background})`, JSON.stringify(coverBg));
      const proofBg = await ev(`window.__kcT.effectiveBg(document.querySelector('section[data-kc-gabarit="graphique"]'))`);
      check(toHex(proofBg).toUpperCase() !== FADED.colors.background, 'le fond des preuves n’est pas celui de la marque (il vient du thème des graphiques)', toHex(proofBg));
    });

    await scenario('Marque : texte courant et pied de page aux couleurs du thème, aucune requête réseau', async () => {
      await setViewport(1920, 1080);
      await open(completHtml);
      const theme = themeTokens.THEMES[resolved.theme];
      check(!!theme, 'le thème de deck-resolu.json existe dans theme-tokens.js', String(resolved.theme));
      const roles = await ev(`window.__kcT.slides().filter(function (s) { return ${JSON.stringify(PROOF_GABARITS)}.indexOf(s.getAttribute('data-kc-gabarit')) >= 0; }).flatMap(function (s) {
        return Array.prototype.map.call(s.querySelectorAll('[data-kc-role="text"], [data-kc-role="footer"], [data-kc-role="number"]'), function (e) { return { n: s.getAttribute('data-kc-slide'), role: e.getAttribute('data-kc-role'), color: window.__kcT.color(e), bg: window.__kcT.effectiveBg(e) }; });
      })`);
      // Spec diaporama-styles § 3 : textPrimary et textMuted du thème, ou leur variante ramenée à 4,5:1
      // sur le fond réellement peint (colonne teintée comprise).
      const want = (/** @type {any} */ r) => expectedText(r.role === 'text' ? theme.textPrimary : theme.textMuted, toHex(r.bg)).toLowerCase();
      const wrong = roles.filter((/** @type {any} */ r) => toHex(r.color).toLowerCase() !== want(r));
      check(roles.some((/** @type {any} */ r) => r.role === 'text') && roles.some((/** @type {any} */ r) => r.role === 'footer') && wrong.length === 0, 'preuves : texte courant en textPrimary du thème, pied et numéro en textMuted (ou leur variante à 4,5:1 sur le fond réel)', wrong.slice(0, 3).map((/** @type {any} */ r) => `${r.n} ${r.role} ${toHex(r.color)} au lieu de ${want(r)}`).join(' ; '));
      const remote = await ev(`(function () {
        var seen = performance.getEntriesByType('resource').map(function (r) { return r.name; }).filter(function (n) { return /^https?:/i.test(n); });
        var tags = Array.prototype.map.call(document.querySelectorAll('link[href], script[src], img[src]'), function (e) { return e.getAttribute('href') || e.getAttribute('src'); }).filter(function (u) { return /^(https?:)?\\/\\//i.test(u); });
        return seen.concat(tags);
      })()`);
      check(remote.length === 0, 'aucune requête réseau, de police ou autre (page hors ligne)', remote.slice(0, 3).join(' ; '));
    });

    await scenario('Fixture long : aucun texte ne déborde de son cadre', async () => {
      await setViewport(1920, 1080);
      await open(longHtml);
      const bad = await ev(MEASURE_OVERFLOW);
      check(Array.isArray(bad) && bad.length === 0, 'chaque texte marqué tient dans son cadre et dans la diapositive (scrollHeight ≤ clientHeight)', (bad || []).slice(0, 4).join(' ; '));
      const total = await ev(`${SLIDES}.length`);
      /** @type {string[]} */
      const notesOverflow = [];
      await ev('document.activeElement.blur(); true');
      await press('home');
      for (let n = 1; n <= total; n++) {
        const o = await ev(`(function () { var a = document.querySelector('[data-kc-notes]'); return a ? [a.scrollHeight, a.clientHeight, a.scrollWidth, a.clientWidth] : null; })()`);
        if (o && (o[0] > o[1] + 1 || o[2] > o[3] + 1)) notesOverflow.push(`diapositive ${n} : ${o.join('/')}`);
        await press('right');
      }
      check(notesOverflow.length === 0, 'le panneau de notes ne déborde pas, sur aucune diapositive', notesOverflow.join(' ; '));
    });

    // 9. Styles de diaporama (spec diaporama-styles.md) ---------------------------------------------
    /** Probe des polices : piles calculées, polices chargées, document.fonts.check. */
    const fontProbe = (/** @type {string} */ H, /** @type {string} */ B) => `(function () {
      var H = ${JSON.stringify(H)}, B = ${JSON.stringify(B)};
      function stack(e) { return e ? getComputedStyle(e).fontFamily.split(',').map(function (s) { return s.replace(/["']/g, '').trim(); }) : null; }
      var faces = Array.from(document.fonts).map(function (f) { return { family: f.family.replace(/["']/g, ''), status: f.status }; });
      var proof = document.querySelector('section[data-kc-gabarit="graphique"]');
      var withText = document.querySelector('section[data-kc-gabarit="graphique-commentaire"] [data-kc-role="text"]');
      return { faces: faces, title: stack(proof && proof.querySelector('[data-kc-role="title"]')), text: stack(withText),
        checkH: document.fonts.check('1em "' + H + '"'), checkB: document.fonts.check('1em "' + B + '"') };
    })()`;
    const REMOTE = `(function () {
      var seen = performance.getEntriesByType('resource').map(function (r) { return r.name; }).filter(function (n) { return /^https?:/i.test(n); });
      var tags = Array.prototype.map.call(document.querySelectorAll('link[href], script[src], img[src]'), function (e) { return e.getAttribute('href') || e.getAttribute('src'); }).filter(function (u) { return /^(https?:)?\\/\\//i.test(u); });
      return seen.concat(tags);
    })()`;
    /** @param {string} css @returns {string} #RRGGBB en majuscules */
    const cssToHex = css => toHex((css.match(/[\d.]+/g) || [0, 0, 0]).slice(0, 3).map(Number)).toUpperCase();

    // Mutations : un invariant du § 6 qui ne tient plus dans un style (titre, logo, numéro ou pied qui
    // bougent, texte sous le minimum, animation, contraste contre le fond réellement peint), police du
    // style absente ou non chargée (document.fonts), pile sans la marque devant le style, requête réseau,
    // graphique hors de sa zone de style.json ou posé sur la colonne teintée, comparaison dans le mauvais sens,
    // préservation du thème des preuves, aplat d'une autre couleur que primary, texte d'aplat sous 4,5:1,
    // accent sans marque différent de la mise en avant du thème.
    for (const v of STYLE_VARIANTS) {
      const c = styled[v.key];
      const sj = readStyle(v.style);
      const brand = v.brand ? readJson(path.join(FIXTURES, 'marques', v.brand, 'marque.json')) : null;
      const tag = `[${v.key}] `;
      await scenario(`Style ${v.key} : invariants des gabarits`, async () => {
        if (c.code !== 0) return check(false, `${tag}page compilée`, c.msg);
        const minC = sj && typeof sj.minContrast === 'number' ? sj.minContrast : 4.5;
        await invariants(c.html, c.resolved, tag, false, !!v.brand, minC);
        const root = await ev(`document.querySelector('[data-kc-deck]').getAttribute('data-kc-style')`);
        check(root === v.style && c.resolved.style === v.style, `${tag}la page porte le style ${v.style} (data-kc-style et deck-resolu.json)`, `data-kc-style ${root}, deck-resolu ${c.resolved.style}`);
      });

      await scenario(`Style ${v.key} : polices du style chargées, pile marque puis style, aucune requête réseau`, async () => {
        if (c.code !== 0 || !sj) return check(false, `${tag}page compilée et style.json lisible`, c.code !== 0 ? c.msg : `gabarits/_styles/${v.style}/style.json absent`);
        await setViewport(1920, 1080);
        await open(c.html);
        const H = sj.fonts.heading.family;
        const B = sj.fonts.body.family;
        const f = await ev(fontProbe(H, B));
        const loaded = (/** @type {string} */ fam) => f.faces.some((/** @type {any} */ x) => x.family === fam && x.status === 'loaded');
        // document.fonts.check seul est vrai pour une famille sans @font-face : on exige d'abord une police chargée.
        check(loaded(H) && loaded(B) && f.checkH && f.checkB, `${tag}police de titre (${H}) et de texte (${B}) du style chargées (document.fonts)`, JSON.stringify(f.faces));
        const wantTitle = brand ? [noQuote(brand.fonts.heading), H] : [H];
        const wantText = brand ? [noQuote(brand.fonts.body), B] : [B];
        const head = (/** @type {string[]} */ s, /** @type {number} */ n) => (s || []).slice(0, n);
        check(JSON.stringify(head(f.title, wantTitle.length)) === JSON.stringify(wantTitle), `${tag}pile du titre : ${wantTitle.join(', ')}, …`, JSON.stringify(f.title));
        check(JSON.stringify(head(f.text, wantText.length)) === JSON.stringify(wantText), `${tag}pile du texte : ${wantText.join(', ')}, …`, JSON.stringify(f.text));
        const remote = await ev(REMOTE);
        check(remote.length === 0, `${tag}aucune requête réseau, de police ou autre`, remote.slice(0, 3).join(' ; '));
      });

      await scenario(`Style ${v.key} : graphiques dans leur zone, colonne teintée, comparaison`, async () => {
        if (c.code !== 0 || !sj) return check(false, `${tag}page compilée et style.json lisible`, c.code !== 0 ? c.msg : `gabarits/_styles/${v.style}/style.json absent`);
        await setViewport(1920, 1080);
        await open(c.html);
        /** @type {any[]} */
        const zones = await ev(MEASURE_ZONES);
        const TOL = 2;
        /** @type {string[]} */
        const out = [];
        let counted = 0;
        for (const s of zones.filter(z => PROOF_GABARITS.includes(z.gabarit))) {
          const want = (sj.zones || {})[s.gabarit] || [];
          if (want.length !== s.canvases.length) out.push(`diapositive ${s.n} ${s.gabarit} : ${s.canvases.length} graphique(s) pour ${want.length} zone(s)`);
          s.canvases.forEach((/** @type {any} */ r, /** @type {number} */ i) => {
            const z = want[i];
            if (!z) return;
            counted++;
            if (r.x < z.x - TOL || r.y < z.y - TOL || r.x + r.w > z.x + z.w + TOL || r.y + r.h > z.y + z.h + TOL) out.push(`diapositive ${s.n} ${s.gabarit}[${i}] : ${JSON.stringify([r.x, r.y, r.x + r.w, r.y + r.h].map(Math.round))} hors de ${JSON.stringify([z.x, z.y, z.x + z.w, z.y + z.h])}`);
          });
        }
        check(counted > 0 && out.length === 0, `${tag}chaque canvas de preuve tient dans la zone de style.json de son gabarit (à ${TOL} px)`, out.slice(0, 3).join(' ; '));

        const proofs = zones.filter(z => PROOF_GABARITS.includes(z.gabarit));
        const cards = proofs.flatMap(z => z.cards.map((/** @type {any} */ k) => Object.assign({ n: z.n }, k)));
        const noBorder = (/** @type {string} */ b) => /^0(px)? /.test(b) || /none$/.test(b);
        const boxed = cards.filter(k => !(k.borders.every(noBorder) && /^(rgba\(0, 0, 0, 0\)|transparent)$/.test(k.bg) && k.shadow === 'none'));
        check(cards.length > 0 && boxed.length === 0, `${tag}graphique posé sur la page : carte sans bordure, sans fond, sans ombre`, boxed.slice(0, 2).map(k => `diapositive ${k.n} : ${k.borders[0]}, fond ${k.bg}, ombre ${k.shadow}`).join(' ; '));

        const cmp = proofs.find(z => z.gabarit === 'comparaison');
        const [a, b] = cmp ? cmp.canvases : [];
        if (v.style === 'institutionnel') {
          check(!!a && !!b && b.y >= a.y + a.h - TOL && Math.abs(a.x - b.x) <= TOL && Math.abs(a.w - b.w) <= TOL, `${tag}comparaison : l'une sous l'autre, mêmes colonnes alignées`, JSON.stringify([a, b].map(r => r && [r.x, r.y, r.w, r.h].map(Math.round))));
          const bad = proofs.flatMap(z => {
            const panels = z.panels.filter((/** @type {any} */ p) => p.hidden === 'true' && p.display !== 'none');
            const hit = z.canvases.some((/** @type {any} */ r) => panels.some((/** @type {any} */ p) => r.x < p.r.x + p.r.w - 1 && r.x + r.w > p.r.x + 1 && r.y < p.r.y + p.r.h - 1 && r.y + r.h > p.r.y + 1));
            return panels.length === 0 ? [`diapositive ${z.n} : aucune colonne .kc-panel[aria-hidden="true"]`] : hit ? [`diapositive ${z.n} : un graphique recouvre la colonne teintée`] : [];
          });
          check(proofs.length > 0 && bad.length === 0, `${tag}chaque preuve a sa colonne teintée décorative (.kc-panel aria-hidden), sans graphique posé dessus`, bad.slice(0, 3).join(' ; '));
          const panelVar = await ev(`getComputedStyle(document.querySelector('[data-kc-deck]')).getPropertyValue('--ds-panel')`);
          const wrongBg = proofs.flatMap(z => z.panels.filter((/** @type {any} */ p) => cssToHex(p.bg) !== hexUp(panelVar)).map(() => z.n));
          check(hexUp(panelVar) !== '' && proofs.some(z => z.panels.length > 0) && wrongBg.length === 0, `${tag}la colonne teintée est peinte en --ds-panel (${hexUp(panelVar)})`, `diapositives ${wrongBg.join(', ')}`);
        } else {
          check(!!a && !!b && b.x >= a.x + a.w - TOL && Math.abs(a.y - b.y) <= TOL * 2, `${tag}comparaison : côte à côte`, JSON.stringify([a, b].map(r => r && [r.x, r.y, r.w, r.h].map(Math.round))));
        }
      });

      await scenario(`Style ${v.key} : couleurs (preuves au fond du thème, aplat, accent)`, async () => {
        if (c.code !== 0) return check(false, `${tag}page compilée`, c.msg);
        await setViewport(1920, 1080);
        await open(c.html);
        const theme = themeTokens.THEMES[c.resolved.theme];
        /** @type {any[]} */
        const zones = await ev(MEASURE_ZONES);
        /** @type {any[]} */
        const slides = await ev(MEASURE_SLIDES);
        const offTheme = zones.filter(z => PROOF_GABARITS.includes(z.gabarit) && toHex(z.paint).toUpperCase() !== hexUp(theme.bg)).map(z => `${z.n} : ${toHex(z.paint)}`);
        check(zones.some(z => PROOF_GABARITS.includes(z.gabarit)) && offTheme.length === 0, `${tag}les preuves restent sur le fond du thème (${theme.bg}), avec ou sans marque`, offTheme.join(' ; '));
        // Texte courant, pied et numéro des preuves : couleur du thème, ou variante au seuil minContrast sur le fond réel.
        const minC = sj && typeof sj.minContrast === 'number' ? sj.minContrast : 4.5;
        const wrongText = slides
          .filter(s => PROOF_GABARITS.includes(s.gabarit))
          .flatMap(s =>
            s.roles
              .filter((/** @type {any} */ r) => ['text', 'footer', 'number'].includes(r.role))
              .map((/** @type {any} */ r) => {
                const got = toHex(r.color).toLowerCase();
                const bg = toHex(r.bg);
                const ratio = getContrastRatio(got, bg);
                const want = minC > 4.5 ? `≥ ${minC}:1` : expectedText(r.role === 'text' ? theme.textPrimary : theme.textMuted, bg).toLowerCase();
                const ok = minC > 4.5 ? ratio >= minC : got === want;
                return { n: s.n, role: r.role, got, want, ok };
              })
          )
          .filter(r => !r.ok);
        check(wrongText.length === 0, `${tag}texte courant en textPrimary, pied et numéro en textMuted du thème (ou leur variante à ${minC}:1 sur le fond réel)`, wrongText.slice(0, 3).map(r => `${r.n} ${r.role} ${r.got} au lieu de ${r.want}`).join(' ; '));
        const accent = await ev(`getComputedStyle(document.querySelector('[data-kc-deck]')).getPropertyValue('--ds-accent')`);
        const wantAccent = brand ? brand.colors.accent || brand.colors.primary : theme.emphasis.focal;
        check(hexUp(accent) === hexUp(wantAccent), `${tag}--ds-accent = ${brand ? 'colors.accent de la marque' : 'emphasis.focal du thème'} (${wantAccent})`, hexUp(accent) || 'variable absente');
        // Aplat des intercalaires : uniquement sur les styles qui déclarent solid (institutionnel, projection).
        // Sur suisse, lisible et observatoire, aucun aplat vif plein écran (paper ou panel calme).
        const inter = slides.find(s => s.gabarit === 'intercalaire');
        const titleRole = inter && inter.roles.find((/** @type {any} */ r) => r.role === 'title');
        /** @type {string | null} */
        let solid = null;
        if (sj && sj.solid !== undefined) {
          solid = brand ? brand.colors.primary : sj.solid === 'accent' ? theme.emphasis.focal : sj.solid;
        }
        if (solid) {
          check(!!titleRole && toHex(titleRole.bg).toUpperCase() === hexUp(solid), `${tag}fond des intercalaires = ${brand ? 'colors.primary' : 'solid du style'} (${solid})`, titleRole ? toHex(titleRole.bg) : 'intercalaire absente');
          const onSolid = getContrastRatio('#FFFFFF', solid) >= minC ? '#FFFFFF' : '#000000';
          const bad = (inter ? inter.roles : []).filter((/** @type {any} */ r) => r.text && (toHex(r.color).toUpperCase() !== onSolid || getContrastRatio(toHex(r.color), toHex(r.bg)) < minC)).map((/** @type {any} */ r) => `${r.role} ${toHex(r.color)}`);
          check(!!inter && bad.length === 0, `${tag}tout texte d'intercalaire en ${onSolid} (${minC}:1 sur l'aplat)`, bad.join(' ; '));
        } else if (v.style === 'observatoire' || v.style === 'suisse' || v.style === 'lisible') {
          const wantVar = v.style === 'observatoire' ? '--ds-panel' : '--ds-paper';
          const wantBg = await ev(`getComputedStyle(document.querySelector('[data-kc-deck]')).getPropertyValue('${wantVar}')`);
          const vivid = brand ? hexUp(brand.colors.primary) : hexUp(theme.emphasis.focal);
          const gotBg = titleRole ? toHex(titleRole.bg).toUpperCase() : '';
          check(!!titleRole && gotBg === hexUp(wantBg) && gotBg !== vivid, `${tag}intercalaire sans aplat vif plein écran (fond ${wantVar} = ${hexUp(wantBg)}, ≠ ${vivid})`, `fond mesuré ${gotBg || 'absent'}`);
        }
      });

      await scenario(`Style ${v.key} : fixture long sans débordement`, async () => {
        const L = styledLong[v.key];
        if (L.code !== 0) return check(false, `${tag}fixture long compilée`, L.msg);
        await setViewport(1920, 1080);
        await open(L.html);
        const bad = await ev(MEASURE_OVERFLOW);
        check(Array.isArray(bad) && bad.length === 0, `${tag}fixture long : chaque texte tient dans son cadre et dans la diapositive`, (bad || []).slice(0, 4).join(' ; '));
        /** @type {any[]} */
        const slides = await ev(MEASURE_SLIDES);
        const small = slides.flatMap(s => s.roles.filter((/** @type {any} */ r) => r.text && r.role in ROLE_MIN_PX && !(r.font >= ROLE_MIN_PX[/** @type {keyof typeof ROLE_MIN_PX} */ (r.role)])).map((/** @type {any} */ r) => `${s.n} ${r.role} ${r.font} px`));
        check(slides.length > 0 && small.length === 0, `${tag}fixture long : aucun texte sous sa taille minimale (le corps réduit par paliers ne passe pas sous les minima)`, small.slice(0, 3).join(' ; '));
      });
    }

    // 10. Graphiques dans une diapositive (spec diaporama-styles § 5) ---------------------------------
    // Mutations : axe de valeur en notation anglaise (1.7) ou en flottant brut, axe déjà formaté (%) écrasé,
    // titre d'axe gardé malgré le sous-titre ou retiré d'un nuage de points, police du thème ou de la marque
    // sur les graduations, barres arrondies, carte bordée ou fond de carte, grille sur l'axe des catégories.
    const chartData = path.join(tmp, 'donnees-graphiques');
    fs.mkdirSync(chartData, { recursive: true });
    const decimals = 'mois,valeur\nJan,0.2\nFév,0.45\nMar,0.7\nAvr,0.35\n';
    fs.writeFileSync(path.join(chartData, 'taux.csv'), decimals);
    fs.writeFileSync(path.join(chartData, 'taux-sans-sous-titre.csv'), decimals);
    fs.writeFileSync(path.join(chartData, 'taux-horizontal.csv'), decimals);
    fs.writeFileSync(path.join(chartData, 'nuage.csv'), 'agence,ventes,marge\nNord,120,14\nSud,90,9\nEst,200,22\nOuest,150,15\nCentre,60,5\n');
    fs.copyFileSync(path.join(FIXTURES, 'empile/analyses/parts-2025.csv'), path.join(chartData, 'parts.csv'));
    const chartsDeck = (/** @type {string} */ style) => ({
      title: 'Réglages des graphiques',
      data: chartData,
      style,
      sections: [{ title: 'Mesures', slides: [
        { analysis: 'taux', title: 'Le taux de retour reste sous un point', subtitle: 'Taux de retour, en points', polarity: 'LOWER_IS_BETTER', template: 'bar-chart-vertical' },
        { analysis: 'taux-sans-sous-titre', title: 'Le taux de retour culmine en mars', polarity: 'LOWER_IS_BETTER', template: 'bar-chart-vertical' },
        { analysis: 'taux-horizontal', title: 'Mars concentre le taux de retour le plus haut', subtitle: 'Taux de retour, en points', polarity: 'LOWER_IS_BETTER', template: 'bar-chart-horizontal' },
        { analysis: 'nuage', title: 'Les agences qui vendent le plus gagnent le plus', subtitle: 'Marge selon les ventes, par agence', polarity: 'HIGHER_IS_BETTER', template: 'scatter-plot', columns: { label: 'agence', x: 'ventes', y: 'marge' } },
        { analysis: 'parts', title: 'Le magasin porte la majorité des ventes', subtitle: 'Part des ventes, en %', polarity: 'NEUTRAL_CATEGORICAL', template: 'stacked-bar-100' }
      ] }],
      conclusion: ['Agir']
    });
    for (const style of STYLE_IDS) {
      const stag = `[${style}] `;
      const dir = path.join(tmp, `graphiques-${style}`);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'deck.json'), JSON.stringify(chartsDeck(style), null, 2));
      const outDir = path.join(tmp, `graphiques-${style}-out`);
      const built = compileDeck(path.join(dir, 'deck.json'), outDir);
      await scenario(`Graphiques dans une diapositive, style ${style}`, async () => {
        check(built.code === 0, `${stag}deck de graphiques compilé (exit 0)`, built.out.split('\n').slice(0, 4).join(' | '));
        if (built.code !== 0) return;
        const res = readJson(path.join(outDir, 'deck-resolu.json'));
        const sj = readStyle(style);
        const nOf = (/** @type {string} */ analysis, /** @type {string} */ template) => (res.slides.find((/** @type {any} */ s) => s.analyses[0] === analysis && s.templates[0] === template) || {}).n;
        await setViewport(1920, 1080);
        await open(path.join(outDir, 'index.html'));
        /** @type {any[]} */
        const charts = await ev(MEASURE_CHARTS);
        /** @type {any[]} */
        const zones = await ev(MEASURE_ZONES);
        const chartOf = (/** @type {number} */ n) => charts.find(x => x.n === n);
        const valueAxis = (/** @type {any} */ ch) => ch && ch.scales.find((/** @type {any} */ s) => s.type === 'linear' && s.shown);
        const nA = nOf('taux', 'bar-chart-vertical');
        const nB = nOf('taux-sans-sous-titre', 'bar-chart-vertical');
        const nC = nOf('nuage', 'scatter-plot');
        const nD = nOf('parts', 'stacked-bar-100');
        const nE = nOf('taux-horizontal', 'bar-chart-horizontal');
        check([nA, nB, nC, nD, nE].every(n => chartOf(n)), `${stag}les cinq graphiques de test sont dessinés`, JSON.stringify([nA, nB, nC, nD, nE]));

        // Axe de valeur à la française : « 0,1 » et non « 0.1 », jamais un flottant brut.
        for (const [label, n] of /** @type {Array<[string, number]>} */ ([['avec sous-titre', nA], ['sans sous-titre', nB]])) {
          const ax = valueAxis(chartOf(n));
          const fractional = ax ? ax.ticks.filter((/** @type {any} */ t) => !Number.isInteger(t.value)) : [];
          const wrong = ax ? ax.ticks.filter((/** @type {any} */ t) => t.label !== t.french) : [];
          check(!!ax && fractional.length > 0 && wrong.length === 0, `${stag}axe de valeur (${label}) : graduations à la française (virgule, sans flottant brut)`, ax ? `${fractional.length} graduation(s) décimale(s) ; libellés ${JSON.stringify(ax.ticks.map((/** @type {any} */ t) => t.label))}` : 'axe de valeur introuvable');
        }
        const pct = valueAxis(chartOf(nD));
        check(!!pct && pct.ticks.length > 0 && pct.ticks.every((/** @type {any} */ t) => /%$/.test(t.label)), `${stag}un axe déjà formaté par le template (%) garde son format`, pct ? JSON.stringify(pct.ticks.map((/** @type {any} */ t) => t.label)) : 'axe de valeur introuvable');

        // Titre d'axe : masqué avec sous-titre, gardé pour un nuage de points.
        const titled = (/** @type {number} */ n) => (chartOf(n) ? chartOf(n).scales.filter((/** @type {any} */ s) => s.titleDisplay && s.titleText.trim() !== '') : []);
        check(chartOf(nA) && titled(nA).length === 0 && titled(nB).length > 0, `${stag}titre d'axe masqué quand la diapositive a un sous-titre (et gardé sans sous-titre : le gabarit en produit un)`, `avec sous-titre : ${JSON.stringify(titled(nA).map((/** @type {any} */ s) => s.titleText))} ; sans : ${JSON.stringify(titled(nB).map((/** @type {any} */ s) => s.titleText))}`);
        const scatter = chartOf(nC);
        const shownScatter = scatter ? scatter.scales.filter((/** @type {any} */ s) => s.shown) : [];
        check(!!scatter && shownScatter.length === 2 && titled(nC).length === 2, `${stag}nuage de points avec sous-titre : les deux titres d'axe sont gardés`, JSON.stringify(shownScatter.map((/** @type {any} */ s) => [s.id, s.titleDisplay, s.titleText])));

        // Police du style sur les graduations (jamais celle de la marque ni du thème).
        const wantFont = sj ? sj.fonts.body.family : null;
        const fontBad = charts.flatMap(ch => ch.scales.filter((/** @type {any} */ s) => s.shown && s.tickFont !== null).map((/** @type {any} */ s) => ({ n: ch.n, axis: s.id, family: noQuote(s.tickFont.split(',')[0]) }))).filter(x => x.family !== wantFont);
        check(!!wantFont && charts.length > 0 && fontBad.length === 0, `${stag}graduations en police de texte du style (${wantFont})`, fontBad.slice(0, 3).map(x => `diapositive ${x.n} axe ${x.axis} : ${x.family}`).join(' ; ') || 'style.json absent');

        // Barres à angles droits, grille masquée sur l'axe des catégories.
        const bars = charts.filter(ch => ch.type === 'bar');
        const rounded = bars.filter(ch => ch.radii.length === 0 || ch.radii.some((/** @type {number[]} */ r) => r.some(x => x !== 0))).map(ch => ch.n);
        check(bars.length >= 3 && rounded.length === 0, `${stag}barres à angles droits (borderRadius 0)`, `diapositives ${rounded.join(', ')}`);
        const gridOn = [nA, nE].filter(n => chartOf(n) && chartOf(n).scales.some((/** @type {any} */ s) => s.type === 'category' && s.gridDisplay));
        check(!!chartOf(nA) && !!chartOf(nE) && gridOn.length === 0, `${stag}grille masquée sur l'axe des catégories (barres verticales et horizontales)`, `diapositives ${gridOn.join(', ')}`);

        // Carte : plus de bordure ni de fond.
        const cards = zones.filter(z => [nA, nB, nC, nD, nE].includes(z.n)).flatMap(z => z.cards.map((/** @type {any} */ k) => Object.assign({ n: z.n }, k)));
        const noBorder = (/** @type {string} */ b) => /^0(px)? /.test(b) || /none$/.test(b);
        const boxed = cards.filter(k => !(k.borders.every(noBorder) && /^(rgba\(0, 0, 0, 0\)|transparent)$/.test(k.bg)));
        check(cards.length === 5 && boxed.length === 0, `${stag}carte du graphique sans bordure ni fond`, boxed.slice(0, 2).map(k => `diapositive ${k.n} : ${k.borders[0]}, fond ${k.bg}`).join(' ; ') || `${cards.length} carte(s) trouvée(s)`);
      });
    }

    // 11. Nouveaux gabarits (rangee-kpi, kpi-graphique, tableau) dans Chrome ------------------------
    // Mutations attrapées : tableau zoomé (scale 2) ou illisible (< 24 px) ou en carte bordée,
    // cartes KPI bordées ou qui se chevauchent dans rangee-kpi / kpi-graphique, commentaire qui
    // recouvre un graphique ou sort de la diapositive, contraste AAA non tenu sur lisible.
    const newGabData = path.join(tmp, 'donnees-nouveaux-gabarits');
    fs.mkdirSync(newGabData, { recursive: true });
    fs.writeFileSync(path.join(newGabData, 'kpi-ca.json'), JSON.stringify({ title: 'CA annuel', value: 4820, unit: 'k€', delta: 14.2, deltaUnit: '%', deltaLabel: 'vs 2025', metricType: 'gain' }));
    fs.writeFileSync(path.join(newGabData, 'kpi-marge.json'), JSON.stringify({ title: 'Marge nette', value: 22.4, unit: '%', delta: 1.8, deltaUnit: 'pts', deltaLabel: 'vs 2025', metricType: 'gain' }));
    fs.writeFileSync(path.join(newGabData, 'kpi-churn.json'), JSON.stringify({ title: 'Attrition', value: 2.1, unit: '%', delta: -0.6, deltaUnit: 'pts', deltaLabel: 'vs 2025', metricType: 'cost' }));
    fs.writeFileSync(path.join(newGabData, 'ca-trim.csv'), 'trimestre,ca\nT1,980\nT2,1150\nT3,1240\nT4,1450\n');
    fs.writeFileSync(
      path.join(newGabData, 'classement.json'),
      JSON.stringify({
        title: 'Classement des agences',
        columns: [
          { key: 'rank', label: 'Rang', align: 'center', sortable: true },
          { key: 'trendRank', label: 'Évol.', align: 'center', sortable: true },
          { key: 'team', label: 'Agence', align: 'left', sortable: true },
          { key: 'region', label: 'Région', align: 'center', sortable: true },
          { key: 'score', label: 'Score', align: 'right', sortable: true, format: 'score_bar' },
          { key: 'deals', label: 'Contrats', align: 'right', sortable: true, format: 'number' },
          { key: 'conversion', label: 'Conv.', align: 'right', sortable: true, format: 'percent' }
        ],
        rows: [
          { rank: 1, prevRank: 2, team: 'Lille Nord', leader: 'S. Martin', region: 'Nord', score: 96.4, deals: 42, conversion: 34.2, activity: [18, 22, 25, 28, 35, 42] },
          { rank: 2, prevRank: 1, team: 'Lyon Sud', leader: 'M. Dupont', region: 'Sud-Est', score: 92.1, deals: 38, conversion: 31.8, activity: [24, 28, 32, 36, 38, 39] },
          { rank: 3, prevRank: 4, team: 'Nantes Ouest', leader: 'C. Leroy', region: 'Ouest', score: 88.7, deals: 33, conversion: 29.5, activity: [15, 19, 24, 28, 30, 36] },
          { rank: 4, prevRank: 3, team: 'Bordeaux', leader: 'A. Roux', region: 'Sud-Ouest', score: 84.5, deals: 29, conversion: 27.0, activity: [22, 25, 27, 28, 29, 29] },
          { rank: 5, prevRank: 5, team: 'Toulouse', leader: 'E. Rossi', region: 'Sud', score: 81.2, deals: 25, conversion: 25.4, activity: [12, 16, 20, 24, 28, 31] }
        ]
      })
    );
    const NEW_GAB_CASES = [
      { style: 'suisse', theme: 'editorial-warm-paper', minC: 4.5 },
      { style: 'lisible', theme: 'atkinson-hyperlegible', minC: 7 },
      { style: 'observatoire', theme: 'obsidian-okabe-dark', minC: 4.5 },
      { style: 'institutionnel', theme: 'colorbrewer-accessible', minC: 4.5 }
    ];
    const MEASURE_NEW_GABS = `(function () {
      function overlaps(a, b) { return Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1; }
      function boxOf(el, base, s) { var q = el.getBoundingClientRect(); return { l: (q.left - base.left) / s, t: (q.top - base.top) / s, r: (q.right - base.left) / s, b: (q.bottom - base.top) / s, w: q.width / s, h: q.height / s }; }
      function unboxed(el) {
        var cs = getComputedStyle(el);
        var noB = ['Top', 'Right', 'Bottom', 'Left'].every(function (side) { return /^0(px)? /.test(cs['border' + side + 'Width'] + ' ' + cs['border' + side + 'Style']) || /none$/.test(cs['border' + side + 'Style']); });
        return noB && /^(rgba\\(0, 0, 0, 0\\)|transparent)$/.test(cs.backgroundColor) && cs.boxShadow === 'none';
      }
      var out = {};
      ['rangee-kpi', 'kpi-graphique', 'tableau'].forEach(function (g) {
        var sec = document.querySelector('section[data-kc-gabarit="' + g + '"]');
        if (!sec) return;
        var base = sec.getBoundingClientRect();
        var s = base.width / 1920;
        var comment = sec.querySelector('.kc-comment');
        var commentBox = comment ? boxOf(comment, base, s) : null;
        if (g === 'rangee-kpi') {
          var zone = sec.querySelector('.kc-slide-chart--kpi-row');
          var zBox = zone ? boxOf(zone, base, s) : null;
          var slots = Array.prototype.map.call(sec.querySelectorAll('.kc-kpi-slot'), function (sl) { return boxOf(sl, base, s); });
          var cards = Array.prototype.slice.call(sec.querySelectorAll('.kpi-card'));
          var slotHits = [];
          for (var i = 0; i < slots.length; i++) for (var j = i + 1; j < slots.length; j++) if (overlaps(slots[i], slots[j])) slotHits.push(i + '-' + j);
          out[g] = {
            n: Number(sec.getAttribute('data-kc-slide')),
            zone: zBox,
            comment: commentBox,
            commentHit: !!(zBox && commentBox && overlaps(zBox, commentBox)),
            cards: cards.length,
            boxedCards: cards.filter(function (c) { return !unboxed(c); }).length,
            slotHits: slotHits
          };
        } else if (g === 'kpi-graphique') {
          var z1 = sec.querySelector('.kc-slide-chart--1');
          var z2 = sec.querySelector('.kc-slide-chart--2');
          var b1 = z1 ? boxOf(z1, base, s) : null;
          var b2 = z2 ? boxOf(z2, base, s) : null;
          var kpi = sec.querySelector('.kc-slide-chart--1 .kpi-card');
          var canvas = sec.querySelector('.kc-slide-chart--2 canvas');
          out[g] = {
            n: Number(sec.getAttribute('data-kc-slide')),
            z1: b1,
            z2: b2,
            comment: commentBox,
            hasKpi: !!kpi,
            kpiUnboxed: kpi ? unboxed(kpi) : false,
            hasCanvas: !!canvas && canvas.width > 0 && canvas.height > 0,
            canvasInZone: !!(canvas && b2 && (function () { var c = boxOf(canvas, base, s); return c.l >= b2.l - 2 && c.t >= b2.t - 2 && c.r <= b2.r + 2 && c.b <= b2.b + 2; })()),
            zoneOverlap: !!(b1 && b2 && overlaps(b1, b2)),
            commentOverlap: !!(commentBox && ((b1 && overlaps(b1, commentBox)) || (b2 && overlaps(b2, commentBox))))
          };
        } else if (g === 'tableau') {
          var tz = sec.querySelector('.kc-slide-chart--native');
          var tb = tz ? boxOf(tz, base, s) : null;
          var card = sec.querySelector('.kit-charts-card');
          var zoomEl = sec.querySelector('.kc-chart-zoom');
          var cells = Array.prototype.slice.call(sec.querySelectorAll('table th, table td')).filter(function (c) { return c.textContent.trim(); });
          var minCellPx = cells.length ? Math.min.apply(null, cells.map(function (c) { return parseFloat(getComputedStyle(c).fontSize); })) : 0;
          out[g] = {
            n: Number(sec.getAttribute('data-kc-slide')),
            zone: tb,
            comment: commentBox,
            commentHit: !!(tb && commentBox && overlaps(tb, commentBox)),
            hasZoom: !!zoomEl,
            cardUnboxed: card ? unboxed(card) : true,
            cells: cells.length,
            minCellPx: minCellPx
          };
        }
      });
      return out;
    })()`;
    for (const tc of NEW_GAB_CASES) {
      const gtag = `[nouveaux gabarits, ${tc.style} + ${tc.theme}] `;
      const dir = path.join(tmp, `newgab-${tc.style}`);
      fs.mkdirSync(dir, { recursive: true });
      const deckSpec = {
        title: 'Synthèse des nouveaux gabarits',
        data: newGabData,
        style: tc.style,
        theme: tc.theme,
        sections: [
          {
            title: 'Indicateurs et classement',
            slides: [
              {
                analyses: ['kpi-ca', 'kpi-marge', 'kpi-churn'],
                title: 'Les trois indicateurs clés progressent sur un an',
                subtitle: 'Bilan consolidé 2026',
                polarity: ['HIGHER_IS_BETTER', 'HIGHER_IS_BETTER', 'LOWER_IS_BETTER'],
                comment: 'La croissance du chiffre d’affaires s’accompagne d’une baisse continue de l’attrition.',
                key: true
              },
              {
                analyses: ['ca-trim', 'kpi-ca'],
                title: 'Le quatrième trimestre porte la hausse annuelle',
                subtitle: 'Chiffre d’affaires trimestriel, en k€',
                polarity: ['HIGHER_IS_BETTER', 'HIGHER_IS_BETTER'],
                template: ['bar-chart-vertical', 'kpi-standard'],
                comment: 'Le pic du T4 représente près d’un tiers du revenu annuel.'
              },
              {
                analysis: 'classement',
                title: 'Lille et Lyon dominent le classement des agences',
                subtitle: 'Scores et contrats signés en 2026',
                polarity: 'HIGHER_IS_BETTER',
                template: 'table-ranking-leaderboard',
                comment: 'Les deux premières agences dépassent 90 points sur l’exercice.'
              }
            ]
          }
        ],
        conclusion: ['Généraliser les bonnes pratiques de Lille']
      };
      fs.writeFileSync(path.join(dir, 'deck.json'), JSON.stringify(deckSpec, null, 2));
      const outDir = path.join(tmp, `newgab-${tc.style}-out`);
      const built = compileDeck(path.join(dir, 'deck.json'), outDir);
      await scenario(`Nouveaux gabarits (rangee-kpi, kpi-graphique, tableau) : ${tc.style} + ${tc.theme}`, async () => {
        check(built.code === 0, `${gtag}diaporama compilé (exit 0)`, built.out.split('\n').slice(0, 4).join(' | '));
        if (built.code !== 0) return;
        const res = readJson(path.join(outDir, 'deck-resolu.json'));
        const sj = readStyle(tc.style);
        const gabs = res.slides.map((/** @type {any} */ s) => s.gabarit);
        check(['rangee-kpi', 'kpi-graphique', 'tableau'].every(g => gabs.includes(g)), `${gtag}auto-sélection des 3 gabarits (rangee-kpi, kpi-graphique, tableau)`, gabs.join(', '));
        await setViewport(1920, 1080);
        await open(path.join(outDir, 'index.html'));
        const badOverflow = await ev(MEASURE_OVERFLOW);
        check(Array.isArray(badOverflow) && badOverflow.length === 0, `${gtag}aucun texte ne déborde de son cadre`, (badOverflow || []).slice(0, 4).join(' ; '));
        /** @type {any[]} */
        const slides = await ev(MEASURE_SLIDES);
        const lowC = slides
          .flatMap(s => s.roles.filter((/** @type {any} */ r) => r.text).map((/** @type {any} */ r) => ({ n: s.n, role: r.role, ratio: getContrastRatio(toHex(r.color), toHex(r.bg)) })))
          .filter(r => !(r.ratio >= tc.minC));
        check(lowC.length === 0, `${gtag}contraste ≥ ${tc.minC}:1 sur tous les rôles`, lowC.slice(0, 3).map(r => `diapo ${r.n} ${r.role} : ${r.ratio}`).join(' ; '));

        /** @type {any} */
        const m = await ev(MEASURE_NEW_GABS);
        const rk = m['rangee-kpi'];
        const wantRk = sj.zones['rangee-kpi'][0];
        const rkH = wantRk.h - (sj.commentBand || 0);
        check(!!rk && rk.cards === 3 && rk.boxedCards === 0 && rk.slotHits.length === 0 && !rk.commentHit, `${gtag}rangee-kpi : 3 cartes KPI sans bordure, aucun chevauchement ni collision commentaire`, JSON.stringify(rk));
        check(!!rk && !!rk.zone && Math.abs(rk.zone.l - wantRk.x) <= 2 && Math.abs(rk.zone.t - wantRk.y) <= 2 && Math.abs(rk.zone.w - wantRk.w) <= 2 && Math.abs(rk.zone.h - rkH) <= 2, `${gtag}rangee-kpi : zone conforme à style.json (commentBand inclus)`, JSON.stringify({ got: rk && rk.zone, want: { x: wantRk.x, y: wantRk.y, w: wantRk.w, h: rkH } }));

        const kg = m['kpi-graphique'];
        const orientOk = tc.style === 'institutionnel' ? kg && kg.z1 && kg.z2 && kg.z2.t >= kg.z1.b - 2 : kg && kg.z1 && kg.z2 && kg.z2.l >= kg.z1.r - 2;
        check(!!kg && kg.hasKpi && kg.kpiUnboxed && kg.hasCanvas && kg.canvasInZone && !kg.zoneOverlap && !kg.commentOverlap && orientOk, `${gtag}kpi-graphique : KPI sans carte + canvas dans sa zone, orientation ${tc.style === 'institutionnel' ? 'empilée' : 'côte à côte'}, zéro chevauchement`, JSON.stringify(kg));

        const tb = m.tableau;
        const wantTb = sj.zones.tableau[0];
        const tbH = wantTb.h - (sj.commentBand || 0);
        check(!!tb && !tb.hasZoom && tb.cardUnboxed && tb.cells >= 20 && tb.minCellPx >= 24 && !tb.commentHit, `${gtag}tableau : rendu natif 1× (sans .kc-chart-zoom), sans carte bordée, cellules ≥ 24 px, zéro collision commentaire`, JSON.stringify(tb));
        check(!!tb && !!tb.zone && Math.abs(tb.zone.l - wantTb.x) <= 2 && Math.abs(tb.zone.t - wantTb.y) <= 2 && Math.abs(tb.zone.w - wantTb.w) <= 2 && Math.abs(tb.zone.h - tbH) <= 2, `${gtag}tableau : zone conforme à style.json (commentBand inclus)`, JSON.stringify({ got: tb && tb.zone, want: { x: wantTb.x, y: wantTb.y, w: wantTb.w, h: tbH } }));
      });
    }

    cdp.close();
  } finally {
    if (browser) {
      browser.child.kill('SIGKILL');
      await new Promise(r => (browser && browser.child.exitCode !== null ? r(null) : browser && browser.child.once('exit', r)));
      fs.rmSync(browser.profile, { recursive: true, force: true, maxRetries: 3 });
    }
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  console.log(`\n🏁 Diaporama dans Chrome : ${passed}/${passed + failed} tests réussis`);
  process.exit(failed ? 1 : 0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
