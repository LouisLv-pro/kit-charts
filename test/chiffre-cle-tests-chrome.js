#!/usr/bin/env node
// @ts-check
/**
 * @file test/chiffre-cle-tests-chrome.js
 * @description La diapositive chiffre-clé met le chiffre en valeur (docs/specs/diaporama-chiffre-cle.md).
 * Dans Chrome headless (protocole DevTools, sans dépendance), en mode présentation 1920×1080, pour les
 * trois styles : taille effective du chiffre, absence de carte, position verticale, badge de variation,
 * libellés, chevauchements et débordements. Plus un chiffre long avec un commentaire de trois lignes,
 * un témoin de géométrie sur une diapositive « graphique », et kpi-standard hors diaporama.
 *
 * Taille effective d'un texte : taille calculée (getComputedStyle) × échelle réellement appliquée à
 * l'élément (hauteur à l'écran / offsetHeight, ce qui compte le scale(2) de .kc-chart-zoom), ramenée
 * au repère 1920×1080 de la diapositive. La hauteur de la boîte de texte (Range) sert de contre-mesure.
 *
 * Les éléments de la carte KPI sont trouvés par leur texte (valeur, variation, libellés de la spec
 * résolue), jamais par leur structure : l'implémentation peut réécrire le balisage.
 *
 * Usage : node test/chiffre-cle-tests-chrome.js   Sans Chrome : exit 2.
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
const DECK_FIXTURES = path.join(__dirname, 'fixtures/deck');
const OWN_FIXTURES = path.join(__dirname, 'fixtures/chiffre-cle');
const { launchChrome, connect } = require(path.join(SCRIPTS, 'export-chart.js'));
const { findChrome } = require(path.join(SCRIPTS, 'render-check.js'));
const { compileChart } = require(path.join(SCRIPTS, 'compile-chart.js'));

const STYLE_IDS = ['editorial', 'institutionnel', 'lisible', 'observatoire', 'projection', 'suisse'];
const STYLES_DIR = path.join(ROOT, 'gabarits/_styles');

// Seuils de la spec (docs/specs/diaporama-chiffre-cle.md § Comportement attendu).
const NUMBER_MIN_PX = 150;
const NUMBER_TITLE_RATIO = 2;
const CENTER_MIN = 0.45;
const CENTER_MAX = 0.65;
const BADGE_MIN_PX = 40;
const BADGE_MAX_GAP_PX = 120;
const LABEL_MIN_PX = 28;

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

const sleep = (/** @type {number} */ ms) => new Promise(r => setTimeout(r, ms));
/** @param {any} e */
const firstLine = e => String((e && e.message) || e).split('\n')[0];
/** @param {string} file */
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
/** @param {number} x */
const r1 = x => Math.round(x * 10) / 10;

/**
 * Compile un diaporama avec la commande, hors ligne, sans contrôle de rendu.
 * @param {string} deckFile @param {string} out
 */
function compileDeck(deckFile, out) {
  const r = spawnSync(process.execPath, [CLI, 'deck', deckFile, '-o', out, '--offline', '--no-check'], { encoding: 'utf8', timeout: 180000 });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

/** Collecte des exceptions et des erreurs console de la page, posée avant tout script. */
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
})();`;

/**
 * Outils de mesure dans la page. root : la section de la diapositive (ou le body hors diaporama).
 * Coordonnées et tailles ramenées au repère de la diapositive (1920×1080) par l'échelle s.
 */
const TOOLS = `
  function squash(t) { return String(t || '').replace(/[\\s\\u00a0\\u202f]+/g, ''); }
  function textNodes(el) {
    var w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    var out = [];
    for (var n = w.nextNode(); n; n = w.nextNode()) if (n.textContent.trim()) out.push(n);
    return out;
  }
  // Rectangle des glyphes (union des boîtes de texte), pas de la boîte du bloc qui peut être pleine largeur.
  function textRect(el) {
    var l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    textNodes(el).forEach(function (n) {
      var rg = document.createRange();
      rg.selectNodeContents(n);
      Array.prototype.forEach.call(rg.getClientRects(), function (q) {
        if (q.width <= 0 || q.height <= 0) return;
        l = Math.min(l, q.left); t = Math.min(t, q.top); r = Math.max(r, q.right); b = Math.max(b, q.bottom);
      });
    });
    return l === Infinity ? null : { left: l, top: t, right: r, bottom: b };
  }
  function lineCount(el) {
    var tops = [];
    textNodes(el).forEach(function (n) {
      var rg = document.createRange();
      rg.selectNodeContents(n);
      Array.prototype.forEach.call(rg.getClientRects(), function (q) {
        if (q.width <= 0 || q.height <= 0) return;
        var y = Math.round(q.top);
        if (!tops.some(function (x) { return Math.abs(x - y) <= 2; })) tops.push(y);
      });
    });
    return tops.length;
  }
  // Échelle verticale appliquée par le CSS entre el et stop (exclu) : produit des transform et des zoom.
  // Exacte au sous-pixel (la diapositive elle-même, mise à l'échelle par le moteur, est exclue).
  function cssScale(el, stop) {
    var k = 1;
    for (var e = el; e && e !== stop; e = e.parentElement) {
      var cs = getComputedStyle(e);
      if (cs.transform && cs.transform !== 'none') { var m = new DOMMatrix(cs.transform); k *= Math.hypot(m.c, m.d); }
      var z = parseFloat(cs.zoom);
      if (z > 0) k *= z;
    }
    return k;
  }
  // Même échelle lue à l'écran (hauteur affichée / offsetHeight, arrondi entier) : contre-mesure.
  function rectScale(el, s) {
    var r = el.getBoundingClientRect();
    return el.offsetHeight > 0 ? r.height / el.offsetHeight / s : null;
  }
  // Taille de police effective : calculée × échelle du CSS, dans le repère 1920×1080 de la diapositive.
  function effFont(el, stop) {
    return parseFloat(getComputedStyle(el).fontSize) * cssScale(el, stop);
  }
  // Plus petite taille effective parmi les textes d'un élément.
  function minEffFont(el, stop) {
    var min = Infinity;
    textNodes(el).forEach(function (n) { min = Math.min(min, effFont(n.parentElement, stop)); });
    return min;
  }
  // Éléments les plus profonds (aucun descendant ne vérifie aussi pred), hors rôles du gabarit.
  function deepest(root, pred) {
    var all = Array.prototype.filter.call(root.querySelectorAll('*'), function (el) {
      return !el.closest('[data-kc-role]') && pred(el);
    });
    return all.filter(function (el) { return !all.some(function (o) { return o !== el && el.contains(o); }); });
  }
  function alpha(c) {
    if (!c || c === 'transparent') return 0;
    var m = c.match(/[\\d.]+/g) || [];
    return m.length > 3 ? Number(m[3]) : 1;
  }
  // Ancêtres de el (jusqu'à stop exclu) qui dessinent une carte : bordure, fond ou ombre visibles.
  // Un fond de la couleur exacte de stop (la diapositive) ne se voit pas : il n'est pas compté.
  function boxedAncestors(el, stop) {
    var out = [];
    var paper = stop ? getComputedStyle(stop).backgroundColor : '';
    for (var e = el; e && e !== stop; e = e.parentElement) {
      var cs = getComputedStyle(e);
      var why = [];
      ['Top', 'Right', 'Bottom', 'Left'].forEach(function (side) {
        if (parseFloat(cs['border' + side + 'Width']) > 0 && cs['border' + side + 'Style'] !== 'none' && cs['border' + side + 'Style'] !== 'hidden' && alpha(cs['border' + side + 'Color']) > 0) why.push('bordure ' + side.toLowerCase() + ' ' + cs['border' + side + 'Width']);
      });
      if (alpha(cs.backgroundColor) > 0 && cs.backgroundColor !== paper) why.push('fond ' + cs.backgroundColor);
      if (cs.backgroundImage && cs.backgroundImage !== 'none') why.push('image de fond');
      if (cs.boxShadow && cs.boxShadow !== 'none') why.push('ombre ' + cs.boxShadow);
      if (why.length) out.push((e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : '')) + ' : ' + why.join(', '));
    }
    return out;
  }
  function rgbHex(c) {
    var m = (c.match(/[\\d.]+/g) || [0, 0, 0]).slice(0, 3);
    return '#' + m.map(function (x) { return Math.round(Number(x)).toString(16).padStart(2, '0'); }).join('').toUpperCase();
  }
`;

/**
 * Mesure de la diapositive chiffre-clé n. exp : valeur, variation, libellés attendus (spec résolue).
 * @param {number} n @param {{value: string, delta: string, arrow: string, measure: string, deltaLabel: string, theme: string, sign: number, metricType: string}} exp
 */
const measureKpiSlide = (n, exp) => `(function (n, exp) {
  ${TOOLS}
  var sec = document.querySelector('section[data-kc-slide="' + n + '"]');
  if (!sec) return { error: 'diapositive ' + n + ' introuvable' };
  var base = sec.getBoundingClientRect();
  var s = base.width / 1920;
  function rel(q) { return q ? { l: (q.left - base.left) / s, t: (q.top - base.top) / s, r: (q.right - base.left) / s, b: (q.bottom - base.top) / s } : null; }
  function find(pred) { var d = deepest(sec, pred); return d.length ? d[0] : null; }
  var num = find(function (el) { return squash(el.textContent).indexOf(squash(exp.value)) >= 0; });
  var badge = find(function (el) { var t = squash(el.textContent); return t.indexOf(exp.arrow) >= 0 && t.indexOf(squash(exp.delta)) >= 0; });
  var anyArrow = find(function (el) { return /[▲▼]/.test(el.textContent); });
  var label = find(function (el) { return squash(el.textContent) === squash(exp.measure); });
  var compare = find(function (el) { return squash(el.textContent).indexOf(squash(exp.deltaLabel)) >= 0; });
  var title = sec.querySelector('[data-kc-role="title"]');
  var comment = sec.querySelector('.kc-comment');
  var footer = sec.querySelector('[data-kc-role="footer"]');
  var pageNo = sec.querySelector('[data-kc-role="number"]');
  var host = sec.querySelector('[data-template-id]');

  var badgeColor = null;
  var expectedColor = null;
  if (badge) {
    var digits = textNodes(badge).filter(function (t) { return squash(t.textContent).indexOf(squash(exp.delta)) >= 0; })[0];
    badgeColor = digits ? rgbHex(getComputedStyle(digits.parentElement).color) : null;
  }
  if (window.KitChartsTheme && host) {
    var tokens = KitChartsTheme.getThemeTokens(exp.theme, host);
    expectedColor = String(KitChartsTheme.getValenceColor(tokens, exp.sign, exp.metricType)).toUpperCase();
  }

  // Boîtes comparées pour les chevauchements et débordements.
  var boxes = [];
  function add(name, el, useText) {
    if (!el) return;
    var q = useText ? textRect(el) : el.getBoundingClientRect();
    if (!q) return;
    // Rognage : rectangle visible à travers chaque ancêtre qui coupe ce qui dépasse.
    var clipped = [];
    for (var e = el.parentElement; e && e !== sec; e = e.parentElement) {
      var cs = getComputedStyle(e);
      if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
      var c = e.getBoundingClientRect();
      if (q.left < c.left - 1 || q.right > c.right + 1 || q.top < c.top - 1 || q.bottom > c.bottom + 1) clipped.push(e.tagName.toLowerCase() + '.' + String(e.className).split(' ')[0]);
    }
    boxes.push({ name: name, r: rel(q), clipped: clipped });
  }
  add('chiffre', num, true);
  add('badge', badge, false);
  add('libellé', label, true);
  add('comparaison', compare, true);
  add('commentaire', comment, true);
  add('titre', title, true);
  add('pied', footer, true);
  add('numéro de page', pageNo, true);

  var nr = num ? rel(textRect(num)) : null;
  return {
    scale: s,
    mode: document.body.getAttribute('data-kc-mode'),
    current: sec.getAttribute('aria-current'),
    found: { chiffre: !!num, badge: !!badge, libelle: !!label, comparaison: !!compare, titre: !!title, commentaire: !!comment, pied: !!footer, numero: !!pageNo },
    anyArrow: anyArrow ? anyArrow.textContent.replace(/\\s+/g, ' ').trim() : null,
    numberText: num ? num.textContent.replace(/\\s+/g, ' ').trim() : null,
    numberFont: num ? effFont(num, sec) : null,
    numberCssScale: num ? cssScale(num, sec) : null,
    numberRectScale: num ? rectScale(num, s) : null,
    numberGlyphH: nr ? nr.b - nr.t : null,
    numberCenter: nr ? (nr.t + nr.b) / 2 : null,
    numberRect: nr,
    titleFont: title ? effFont(title, sec) : null,
    badgeFont: badge ? minEffFont(badge, sec) : null,
    badgeText: badge ? badge.textContent.replace(/\\s+/g, ' ').trim() : null,
    badgeRect: badge ? rel(badge.getBoundingClientRect()) : null,
    badgeColor: badgeColor,
    expectedColor: expectedColor,
    labelFont: label ? minEffFont(label, sec) : null,
    compareFont: compare ? minEffFont(compare, sec) : null,
    boxed: num ? boxedAncestors(num, sec) : null,
    commentLines: comment ? lineCount(comment) : null,
    boxes: boxes
  };
})(${JSON.stringify(n)}, ${JSON.stringify(exp)})`;

/**
 * Formes longues : chiffre (sans son unité), unité, note de bas de carte et autres parties, mesurés
 * séparément, plus la zone du graphique (.kc-slide-chart). Rectangles des glyphes, non rognés.
 * @param {number} n @param {{value: string, unit: string, footnote: string, delta: string, arrow: string, measure: string, deltaLabel: string}} exp
 */
const measureForm = (n, exp) => `(function (n, exp) {
  ${TOOLS}
  var sec = document.querySelector('section[data-kc-slide="' + n + '"]');
  if (!sec) return { error: 'diapositive ' + n + ' introuvable' };
  var base = sec.getBoundingClientRect();
  var s = base.width / 1920;
  function rel(q) { return q ? { l: (q.left - base.left) / s, t: (q.top - base.top) / s, r: (q.right - base.left) / s, b: (q.bottom - base.top) / s } : null; }
  function find(pred) { var d = deepest(sec, pred); return d.length ? d[0] : null; }
  function rectOf(nodes) {
    var l = Infinity, t = Infinity, r = -Infinity, b = -Infinity, tops = [];
    nodes.forEach(function (nd) {
      var rg = document.createRange();
      rg.selectNodeContents(nd);
      Array.prototype.forEach.call(rg.getClientRects(), function (q) {
        if (q.width <= 0 || q.height <= 0) return;
        l = Math.min(l, q.left); t = Math.min(t, q.top); r = Math.max(r, q.right); b = Math.max(b, q.bottom);
        var y = Math.round(q.top);
        if (!tops.some(function (x) { return Math.abs(x - y) <= 2; })) tops.push(y);
      });
    });
    return l === Infinity ? null : { rect: rel({ left: l, top: t, right: r, bottom: b }), lines: tops.length };
  }
  var num = find(function (el) { return squash(el.textContent).indexOf(squash(exp.value)) >= 0; });
  var unit = exp.unit ? find(function (el) { return squash(el.textContent) === squash(exp.unit) && (!num || num.contains(el)); }) : null;
  var note = exp.footnote ? find(function (el) { return squash(el.textContent).indexOf(squash(exp.footnote)) >= 0; }) : null;
  var badge = find(function (el) { var t = squash(el.textContent); return t.indexOf(exp.arrow) >= 0 && t.indexOf(squash(exp.delta)) >= 0; });
  var label = find(function (el) { return squash(el.textContent) === squash(exp.measure); });
  var compare = find(function (el) { return squash(el.textContent).indexOf(squash(exp.deltaLabel)) >= 0; });
  var zone = sec.querySelector('.kc-slide-chart');
  var digitNodes = num ? textNodes(num).filter(function (t) { return !unit || !unit.contains(t); }) : [];
  var digits = rectOf(digitNodes);
  var parts = [];
  function add(name, el, nodes) {
    if (!el) return;
    var m = nodes ? rectOf(nodes) : rectOf(textNodes(el));
    if (m) parts.push({ name: name, r: m.rect, lines: m.lines });
  }
  add('chiffre', num, digitNodes);
  add('unité', unit);
  add('badge', badge);
  add('libellé', label);
  add('comparaison', compare);
  add('note', note);
  var others = [];
  [['commentaire', sec.querySelector('.kc-comment')], ['titre', sec.querySelector('[data-kc-role="title"]')], ['pied', sec.querySelector('[data-kc-role="footer"]')], ['numéro de page', sec.querySelector('[data-kc-role="number"]')]].forEach(function (p) {
    if (!p[1]) return;
    var m = rectOf(textNodes(p[1]));
    if (m) others.push({ name: p[0], r: m.rect });
  });
  var title = sec.querySelector('[data-kc-role="title"]');
  return {
    found: { chiffre: !!num, unite: !exp.unit || !!unit, note: !exp.footnote || !!note, badge: !!badge, libelle: !!label, comparaison: !!compare, zone: !!zone },
    numberText: num ? num.textContent.replace(/\\s+/g, ' ').trim() : null,
    numberFont: digitNodes.length ? effFont(digitNodes[0].parentElement, sec) : null,
    titleFont: title ? effFont(title, sec) : null,
    digitLines: digits ? digits.lines : null,
    zone: zone ? rel(zone.getBoundingClientRect()) : null,
    parts: parts,
    others: others
  };
})(${JSON.stringify(n)}, ${JSON.stringify(exp)})`;

/** Zone graphique d'une diapositive : rectangle de .kc-slide-chart, de .kc-chart-zoom et du canvas. */
const measureChartSlide = (/** @type {number} */ n) => `(function (n) {
  var sec = document.querySelector('section[data-kc-slide="' + n + '"]');
  var base = sec.getBoundingClientRect();
  var s = base.width / 1920;
  function rel(el) { if (!el) return null; var q = el.getBoundingClientRect(); return { x: (q.left - base.left) / s, y: (q.top - base.top) / s, w: q.width / s, h: q.height / s }; }
  return { zone: rel(sec.querySelector('.kc-slide-chart')), zoom: rel(sec.querySelector('.kc-chart-zoom')), canvas: rel(sec.querySelector('canvas')) };
})(${JSON.stringify(n)})`;

/** Carte kpi-standard hors diaporama : ancêtres dessinant une carte autour du chiffre, taille du chiffre. */
const measureStandalone = (/** @type {string} */ value) => `(function (value) {
  ${TOOLS}
  var d = deepest(document.body, function (el) { return squash(el.textContent).indexOf(squash(value)) >= 0; });
  var num = d.length ? d[0] : null;
  if (!num) return { found: false };
  return { found: true, boxed: boxedAncestors(num, document.body), font: parseFloat(getComputedStyle(num).fontSize) };
})(${JSON.stringify(value)})`;

/** @param {{l: number, t: number, r: number, b: number}} a @param {{l: number, t: number, r: number, b: number}} b */
const gap = (a, b) => {
  const dx = Math.max(0, b.l - a.r, a.l - b.r);
  const dy = Math.max(0, b.t - a.b, a.t - b.b);
  return Math.hypot(dx, dy);
};
/** @param {{l: number, t: number, r: number, b: number}} a @param {{l: number, t: number, r: number, b: number}} b */
const overlaps = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1;
/** @param {any} r */
const box = r => (r ? `[${[r.l, r.t, r.r, r.b].map(Math.round).join(', ')}]` : 'absent');

async function main() {
  const chrome = findChrome();
  if (!chrome) {
    console.error('Chrome introuvable : tests de la diapositive chiffre-clé ignorés (CHROME_PATH).');
    process.exit(2);
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kc-chiffre-cle-'));
  /** @type {{child: any, profile: string} | null} */
  let browser = null;
  try {
    // --- Compilation --------------------------------------------------------------------------
    console.log('\n🔹 Compilation des pages (kit-charts deck --offline, style forcé dans une copie du deck)');
    // Le style projection est sombre : une marque claire le refuse (DECK_STYLE_THEME_MISMATCH). Comme dans
    // deck-tests-chrome.js, il est compilé avec la marque sombre des fixtures quand le deck a une marque.
    /** @param {string} src @param {string} style @param {string} label */
    const compileStyled = (src, style, label) => {
      const d = readJson(src);
      d.data = path.resolve(path.dirname(src), d.data);
      const isDark = readJson(path.join(STYLES_DIR, style, 'style.json')).mode === 'sombre';
      if (d.brand) d.brand = isDark ? path.join(DECK_FIXTURES, 'marques/sombre/marque.json') : path.resolve(path.dirname(src), d.brand);
      delete d.theme;
      d.style = style;
      const dir = path.join(tmp, `src-${label}`);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'deck.json'), JSON.stringify(d, null, 2));
      const out = path.join(tmp, `out-${label}`);
      const r = compileDeck(path.join(dir, 'deck.json'), out);
      return { code: r.code, msg: r.out.split('\n').slice(0, 3).join(' | '), html: path.join(out, 'index.html'), resolved: r.code === 0 ? readJson(path.join(out, 'deck-resolu.json')) : null };
    };
    /** @type {Record<string, any>} */
    const complet = {};
    /** @type {Record<string, any>} */
    const longue = {};
    /** @type {Record<string, any>} */
    const formes = {};
    for (const style of STYLE_IDS) {
      complet[style] = compileStyled(path.join(DECK_FIXTURES, 'complet/deck.json'), style, `complet-${style}`);
      check(complet[style].code === 0, `complet compilé, style ${style} (exit 0)`, complet[style].msg);
      longue[style] = compileStyled(path.join(OWN_FIXTURES, 'deck.json'), style, `long-${style}`);
      check(longue[style].code === 0, `chiffre long compilé, style ${style} (exit 0)`, longue[style].msg);
      formes[style] = compileStyled(path.join(OWN_FIXTURES, 'formes/deck.json'), style, `formes-${style}`);
      check(formes[style].code === 0, `formes longues compilées, style ${style} (exit 0)`, formes[style].msg);
    }

    // kpi-standard seul, mêmes données que la diapositive de complet.
    const kpiData = Object.assign({ title: 'MRR 2026' }, readJson(path.join(DECK_FIXTURES, 'complet/analyses/kpi-mrr.json')));
    const standaloneHtml = path.join(tmp, 'kpi-standard/index.html');
    /** @type {any} */
    let standalone;
    try {
      standalone = compileChart({ targetTemplateId: 'kpi-standard', layout: { title: 'Revenu récurrent' }, formattedData: kpiData }, { output: standaloneHtml, offline: true, strict: false });
    } catch (e) {
      standalone = { success: false, error: firstLine(e) };
    }
    check(!!standalone.success && standalone.outputPath === standaloneHtml, 'kpi-standard compilé seul (compileChart)', standalone.error || '');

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
    await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });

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
    const frames = () => ev('document.fonts.ready.then(function () { return new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(r); }); }); })');
    /** @type {string[]} */
    let pageErrors = [];
    const collect = async () => {
      const got = await ev('window.__kcErrors ? window.__kcErrors.splice(0) : []').catch(() => []);
      pageErrors.push(...got);
    };
    /** Ouvre une page (via about:blank) et attend que chaque graphique ait un statut de rendu. */
    const openPage = async (/** @type {string} */ file, /** @type {boolean} */ deck, hash = '') => {
      await collect();
      await send('Page.navigate', { url: 'about:blank' });
      await waitFor(`location.href === 'about:blank' && document.readyState === 'complete'`, 3000);
      await send('Page.navigate', { url: pathToFileURL(file).href + hash });
      const done = `(function () {
        var all = document.querySelectorAll('[data-kc-render]');
        return all.length > 0 && Array.prototype.every.call(all, function (x) { return ['ok', 'invalid', 'error'].indexOf(x.getAttribute('data-kc-render')) >= 0; });
      })()`;
      const ready = await waitFor(deck ? `document.readyState === 'complete' && !!document.querySelector('[data-kc-deck]') && !!document.querySelector('section[aria-current="true"]') && ${done}` : `document.readyState === 'complete' && ${done}`, 20000);
      if (ready) await frames();
      return ready;
    };
    const press = async (/** @type {string} */ key, /** @type {string} */ code, /** @type {number} */ vk) => {
      const base = { key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: 0 };
      await send('Input.dispatchKeyEvent', Object.assign({ type: 'keyDown', text: key }, base));
      await send('Input.dispatchKeyEvent', Object.assign({ type: 'keyUp' }, base));
      await sleep(60);
    };
    /** Ouvre la page, passe en mode présentation (plein écran refusé, comme dans deck-tests-chrome.js), va à la diapositive n. */
    const present = async (/** @type {string} */ file, /** @type {number} */ n) => {
      const ready = await openPage(file, true);
      if (!ready) return { ok: false, why: 'page non prête (statuts de rendu absents)' };
      await ev(`Element.prototype.requestFullscreen = function () { return Promise.reject(new DOMException('refus simulé', 'NotAllowedError')); }; true`);
      await ev('document.activeElement && document.activeElement.blur(); true');
      await press('f', 'KeyF', 70);
      const entered = await waitFor(`document.body.getAttribute('data-kc-mode') === 'presentation'`);
      await ev(`location.hash = '#${n}'; true`);
      const there = await waitFor(`(function () { var s = document.querySelector('section[data-kc-slide="${n}"]'); return !!s && s.getAttribute('aria-current') === 'true'; })()`);
      await frames();
      await sleep(150);
      return { ok: entered && there, why: `mode présentation ${entered ? 'obtenu' : 'non obtenu'}, diapositive ${n} ${there ? 'courante' : 'non courante'}` };
    };
    /** Une section de test : exceptions de la page = échec. */
    const scenario = async (/** @type {string} */ title, /** @type {() => Promise<any>} */ fn) => {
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

    /** Valeurs attendues lues dans la spec résolue de la diapositive chiffre-clé. */
    const expectationsOf = (/** @type {any} */ resolved) => {
      const slide = resolved.slides.find((/** @type {any} */ s) => s.gabarit === 'chiffre-cle');
      if (!slide) return null;
      const spec = slide.specs[0];
      const fd = spec.formattedData;
      return {
        n: slide.n,
        exp: {
          value: Number(fd.value).toLocaleString('fr-FR'),
          delta: Math.abs(fd.delta).toLocaleString('fr-FR'),
          arrow: fd.delta >= 0 ? '▲' : '▼',
          sign: fd.delta >= 0 ? 1 : -1,
          measure: fd.title,
          deltaLabel: fd.deltaLabel,
          theme: spec.colorStrategy.themeName,
          metricType: fd.metricType || 'gain'
        }
      };
    };

    /** Aucun chevauchement entre les boîtes, rien hors de la diapositive ni rogné. @param {any} m @param {string} tag */
    const checkLayout = (m, tag) => {
      const want = ['chiffre', 'badge', 'commentaire', 'titre', 'pied', 'numéro de page'];
      const names = m.boxes.map((/** @type {any} */ b) => b.name);
      const missing = want.filter(w => !names.includes(w));
      check(missing.length === 0, `${tag}chiffre, badge, commentaire, titre, pied et numéro de page présents dans la diapositive`, `absents : ${missing.join(', ')}`);
      /** @type {string[]} */
      const hits = [];
      for (let i = 0; i < m.boxes.length; i++) {
        for (let j = i + 1; j < m.boxes.length; j++) {
          const a = m.boxes[i];
          const b = m.boxes[j];
          if (overlaps(a.r, b.r)) hits.push(`${a.name} ${box(a.r)} et ${b.name} ${box(b.r)}`);
        }
      }
      check(hits.length === 0, `${tag}aucun chevauchement (${names.join(', ')})`, hits.slice(0, 3).join(' ; '));
      const out = m.boxes.filter((/** @type {any} */ b) => b.r.l < -1 || b.r.t < -1 || b.r.r > 1921 || b.r.b > 1081 || b.clipped.length > 0);
      check(out.length === 0, `${tag}rien ne sort de la diapositive ni n'est rogné par son conteneur`, out.slice(0, 3).map((/** @type {any} */ b) => `${b.name} ${box(b.r)}${b.clipped.length ? ` rogné par ${b.clipped.join(', ')}` : ' hors de 1920×1080'}`).join(' ; '));
    };

    /** @type {Array<string>} */
    const summary = [];

    // 1. Fixture complet, trois styles ---------------------------------------------------------
    for (const style of STYLE_IDS) {
      const c = complet[style];
      const tag = `[${style}] `;
      // Mutations attrapées : chiffre laissé à la taille de la carte (2,1rem × 2), carte bordée ou sur fond,
      // bloc collé en haut de la diapositive, badge resté à 0,75rem ou posé loin du chiffre, couleur de
      // polarité perdue ou flèche retirée, libellés en petites capitales, chevauchement avec le pied.
      await scenario(`Style ${style} : la diapositive chiffre-clé met le chiffre en valeur (présentation 1920×1080)`, async () => {
        if (c.code !== 0) return check(false, `${tag}page compilée`, c.msg);
        const e = expectationsOf(c.resolved);
        if (!e) return check(false, `${tag}une diapositive chiffre-clé dans deck-resolu.json`, 'aucune');
        const p = await present(c.html, e.n);
        check(p.ok, `${tag}mode présentation, diapositive ${e.n} courante`, p.why);
        /** @type {any} */
        const m = await ev(measureKpiSlide(e.n, e.exp));
        if (m.error) return check(false, `${tag}mesure de la diapositive`, m.error);
        const notFound = Object.keys(m.found).filter(k => !m.found[k]);
        const allFound = m.found.chiffre && m.found.badge && m.found.libelle && m.found.comparaison && m.found.titre;
        check(allFound, `${tag}chiffre « ${e.exp.value} », badge ${e.exp.arrow} ${e.exp.delta}, libellé « ${e.exp.measure} » et « ${e.exp.deltaLabel} » trouvés par leur texte`, `introuvables : ${notFound.join(', ')} ; flèche vue : ${m.anyArrow}`);
        // Un bug, un FAIL : sans ces éléments, les mesures suivantes n'ont pas de sens.
        if (!allFound) return;

        summary.push(`${style} : chiffre ${r1(m.numberFont)} px (échelle CSS ${r1(m.numberCssScale)}, boîte de texte ${r1(m.numberGlyphH)} px), titre ${r1(m.titleFont)} px, centre ${r1(m.numberCenter)} (${r1((m.numberCenter / 1080) * 100)} %), badge ${r1(m.badgeFont)} px à ${m.badgeRect && m.numberRect ? r1(gap(m.badgeRect, m.numberRect)) : '?'} px, libellé ${r1(m.labelFont)} px, comparaison ${r1(m.compareFont)} px, carte : ${m.boxed ? m.boxed.length : '?'} ancêtre(s) dessiné(s)`);

        // Taille effective : deux contre-mesures. L'échelle du CSS (transform, zoom) égale à 6 % près celle
        // lue à l'écran, et une boîte de texte d'une ligne entre 0,8 et 2,5 fois la police effective.
        const scaleGap = m.numberRectScale ? Math.abs(m.numberCssScale - m.numberRectScale) / m.numberRectScale : Infinity;
        const ratio = m.numberGlyphH / m.numberFont;
        check(m.numberFont > 0 && scaleGap <= 0.06 && ratio >= 0.8 && ratio <= 2.5, `${tag}mesure cohérente : échelle du CSS égale à celle lue à l'écran, boîte de texte proportionnée à la police`, `échelle CSS ${m.numberCssScale}, à l'écran ${r1(m.numberRectScale)} ; police ${r1(m.numberFont)} px, boîte ${r1(m.numberGlyphH)} px`);
        check(m.numberFont >= NUMBER_MIN_PX, `${tag}chiffre d'au moins ${NUMBER_MIN_PX} px de police effective`, `${r1(m.numberFont)} px`);
        check(m.numberFont >= NUMBER_TITLE_RATIO * m.titleFont, `${tag}chiffre d'au moins ${NUMBER_TITLE_RATIO} fois la police du titre`, `chiffre ${r1(m.numberFont)} px, titre ${r1(m.titleFont)} px (rapport ${r1(m.numberFont / m.titleFont)})`);

        check(Array.isArray(m.boxed) && m.boxed.length === 0, `${tag}pas de carte : aucune bordure, aucun fond, aucune ombre autour du chiffre`, (m.boxed || []).slice(0, 3).join(' ; '));

        const rel = m.numberCenter / 1080;
        check(rel >= CENTER_MIN && rel <= CENTER_MAX, `${tag}centre vertical du chiffre entre ${CENTER_MIN * 100} % et ${CENTER_MAX * 100} % de la hauteur`, `centre à y = ${r1(m.numberCenter)}, soit ${r1(rel * 100)} %`);

        check(m.badgeFont >= BADGE_MIN_PX, `${tag}badge de variation d'au moins ${BADGE_MIN_PX} px de police effective`, `${r1(m.badgeFont)} px (« ${m.badgeText} »)`);
        const g = m.badgeRect && m.numberRect ? gap(m.badgeRect, m.numberRect) : Infinity;
        check(g < BADGE_MAX_GAP_PX, `${tag}badge à moins de ${BADGE_MAX_GAP_PX} px du chiffre`, `écart ${r1(g)} px, badge ${box(m.badgeRect)}, chiffre ${box(m.numberRect)}`);
        check(!!m.badgeColor && !!m.expectedColor && m.badgeColor === m.expectedColor, `${tag}badge à la couleur de polarité (getValenceColor du thème ${e.exp.theme}) et flèche ${e.exp.arrow}`, `couleur ${m.badgeColor}, attendue ${m.expectedColor}, badge « ${m.badgeText} »`);

        check(m.labelFont >= LABEL_MIN_PX, `${tag}libellé de la mesure (« ${e.exp.measure} ») d'au moins ${LABEL_MIN_PX} px effectifs`, `${r1(m.labelFont)} px`);
        check(m.compareFont >= LABEL_MIN_PX, `${tag}texte de comparaison (« ${e.exp.deltaLabel} ») d'au moins ${LABEL_MIN_PX} px effectifs`, `${r1(m.compareFont)} px`);

        checkLayout(m, tag);
      });
    }

    // 2. Chiffre long et commentaire de trois lignes ------------------------------------------
    // Mutations attrapées : chiffre agrandi sans limite de largeur (« 1 248 500 € » rogné par la zone ou
    // hors de la diapositive), commentaire de trois lignes qui passe sous le pied ou le numéro de page,
    // badge qui recouvre le chiffre quand il passe à la ligne.
    for (const style of STYLE_IDS) {
      const c = longue[style];
      const tag = `[chiffre long, ${style}] `;
      await scenario(`Style ${style} : chiffre long et commentaire de trois lignes, rien ne déborde`, async () => {
        if (c.code !== 0) return check(false, `${tag}page compilée`, c.msg);
        const e = expectationsOf(c.resolved);
        if (!e) return check(false, `${tag}une diapositive chiffre-clé dans deck-resolu.json`, 'aucune');
        const p = await present(c.html, e.n);
        check(p.ok, `${tag}mode présentation, diapositive ${e.n} courante`, p.why);
        /** @type {any} */
        const m = await ev(measureKpiSlide(e.n, e.exp));
        if (m.error) return check(false, `${tag}mesure de la diapositive`, m.error);
        check(m.found.chiffre && m.found.badge, `${tag}chiffre « ${e.exp.value} » et badge ${e.exp.arrow} ${e.exp.delta} trouvés`, `chiffre ${m.numberText}, flèche vue ${m.anyArrow}`);
        if (!m.found.chiffre || !m.found.badge) return;
        check(m.commentLines === 3, `${tag}le commentaire s'affiche sur trois lignes (la fixture prouve quelque chose)`, `${m.commentLines} ligne(s)`);
        checkLayout(m, tag);
        summary.push(`chiffre long ${style} : chiffre ${r1(m.numberFont)} px, ${box(m.numberRect)}, commentaire ${m.commentLines} lignes`);
      });
    }

    // 2 bis. Formes longues : chiffre de 11 chiffres signé à décimales, unité longue, note de deux lignes,
    // et les trois ensemble. Mutations attrapées : chiffre en nowrap à 168 px qui sort de la zone et
    // recouvre le commentaire ; unité gardée sur la ligne du chiffre ; note plus haute que sa place ;
    // chiffre coupé sur deux lignes ou tronqué ; chiffre réduit sous 2 fois le titre.
    /** @type {Record<string, {unit: boolean, footnote: boolean, number: boolean}>} */
    const FORMS = {
      'Le résultat net plonge au troisième trimestre': { number: true, unit: false, footnote: false },
      'Le revenu par client actif progresse': { number: false, unit: true, footnote: false },
      'Le revenu récurrent atteint un niveau record': { number: false, unit: false, footnote: true },
      'La marge par client actif recule fortement': { number: true, unit: true, footnote: true }
    };
    for (const style of STYLE_IDS) {
      const c = formes[style];
      await scenario(`Style ${style} : formes longues du chiffre-clé, rien ne sort de la zone ni ne recouvre`, async () => {
        if (c.code !== 0) return check(false, `[formes, ${style}] page compilée`, c.msg);
        const slides = c.resolved.slides.filter((/** @type {any} */ s) => s.gabarit === 'chiffre-cle');
        check(slides.length === 4, `[formes, ${style}] quatre diapositives chiffre-clé`, `${slides.length}`);
        for (const slide of slides) {
          const form = FORMS[slide.title];
          const fd = slide.specs[0].formattedData;
          const tag = `[${form.number ? 'chiffre signé' : ''}${form.unit ? `${form.number ? ', ' : ''}unité longue` : ''}${form.footnote ? `${form.number || form.unit ? ', ' : ''}note longue` : ''}, ${style}] `;
          const exp = {
            value: Number(fd.value).toLocaleString('fr-FR'),
            unit: fd.unit || '',
            footnote: fd.footnote || '',
            delta: Math.abs(fd.delta).toLocaleString('fr-FR'),
            arrow: fd.delta >= 0 ? '▲' : '▼',
            measure: fd.title,
            deltaLabel: fd.deltaLabel
          };
          const p = await present(c.html, slide.n);
          check(p.ok, `${tag}mode présentation, diapositive ${slide.n} courante`, p.why);
          /** @type {any} */
          const m = await ev(measureForm(slide.n, exp));
          if (m.error) return check(false, `${tag}mesure de la diapositive`, m.error);
          const missing = Object.keys(m.found).filter(k => !m.found[k]);
          check(missing.length === 0, `${tag}chiffre « ${exp.value} », unité, note, badge, libellés et zone trouvés`, `introuvables : ${missing.join(', ')} ; chiffre vu : ${m.numberText}`);
          if (missing.length) continue;
          const z = m.zone;
          const out = m.parts.filter((/** @type {any} */ q) => q.r.l < z.l - 1 || q.r.t < z.t - 1 || q.r.r > z.r + 1 || q.r.b > z.b + 1);
          check(out.length === 0, `${tag}chiffre, unité, badge, libellés et note tiennent dans la zone ${box(z)}`, out.map((/** @type {any} */ q) => `${q.name} ${box(q.r)}`).join(' ; '));
          const all = m.parts.concat(m.others);
          /** @type {string[]} */
          const hits = [];
          for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) if (overlaps(all[i].r, all[j].r)) hits.push(`${all[i].name} ${box(all[i].r)} et ${all[j].name} ${box(all[j].r)}`);
          check(hits.length === 0, `${tag}aucun chevauchement (carte, commentaire, titre, pied, numéro)`, hits.slice(0, 3).join(' ; '));
          check(m.digitLines === 1, `${tag}le chiffre reste entier sur une ligne`, `${m.digitLines} ligne(s), « ${m.numberText} »`);
          // Les trois formes ensemble ne tiennent pas en hauteur à 2 fois le titre de projection (80 px) :
          // dernier recours à 1,5 fois (docs/specs/diaporama-chiffre-cle.md).
          const ratio = form.number && form.unit && form.footnote ? 1.5 : NUMBER_TITLE_RATIO;
          check(m.numberFont >= ratio * m.titleFont - 0.5, `${tag}chiffre d'au moins ${ratio} fois le titre`, `chiffre ${r1(m.numberFont)} px, titre ${r1(m.titleFont)} px`);
          if (form.unit) {
            const d = m.parts.find((/** @type {any} */ q) => q.name === 'chiffre');
            const u = m.parts.find((/** @type {any} */ q) => q.name === 'unité');
            check(!!d && !!u && u.r.t >= d.r.b - 2, `${tag}l'unité longue passe sous le chiffre`, `chiffre ${box(d && d.r)}, unité ${box(u && u.r)}`);
          }
          if (form.footnote) {
            const nt = m.parts.find((/** @type {any} */ q) => q.name === 'note');
            check(!!nt && nt.lines === 2, `${tag}la note s'affiche sur deux lignes (la fixture prouve quelque chose)`, `${nt ? nt.lines : 0} ligne(s)`);
          }
          // Chiffre court sans unité longue : la note de deux lignes tient sans réduire le chiffre.
          if (!form.number && !form.unit) check(Math.abs(m.numberFont - 168) <= 0.5, `${tag}« ${exp.value} » garde 168 px`, `${r1(m.numberFont)} px`);
          summary.push(`formes ${style}, « ${slide.title} » : chiffre ${r1(m.numberFont)} px (titre ${r1(m.titleFont)}), ${m.parts.map((/** @type {any} */ q) => `${q.name} ${box(q.r)}`).join(', ')}, zone ${box(z)}`);
        }
      });
    }

    // 2 ter. Les chiffres courts gardent 168 px (148 500 € et 1 248 500 €, trois styles).
    // Mutation attrapée : réduction appliquée à tous les chiffres au lieu des seuls trop larges.
    for (const style of STYLE_IDS) {
      await scenario(`Style ${style} : 148 500 € et 1 248 500 € gardent 168 px`, async () => {
        for (const [name, c] of [['complet', complet[style]], ['chiffre long', longue[style]]]) {
          if (c.code !== 0) { check(false, `[${name}, ${style}] page compilée`, c.msg); continue; }
          const e = expectationsOf(c.resolved);
          if (!e) { check(false, `[${name}, ${style}] une diapositive chiffre-clé`, 'aucune'); continue; }
          const p = await present(c.html, e.n);
          check(p.ok, `[${name}, ${style}] mode présentation, diapositive ${e.n} courante`, p.why);
          /** @type {any} */
          const m = await ev(measureKpiSlide(e.n, e.exp));
          check(!!m.numberFont && Math.abs(m.numberFont - 168) <= 0.5, `[${name}, ${style}] « ${e.exp.value} » à 168 px`, `${m.numberFont ? r1(m.numberFont) : '?'} px`);
        }
      });
    }

    // 3. Témoin : une diapositive « graphique » garde sa zone ---------------------------------
    // Mutation attrapée : la règle du chiffre-clé appliquée à toutes les zones (taille ou position de
    // .kc-slide-chart changée, scale(2) de .kc-chart-zoom retiré ou modifié pour tous les gabarits).
    for (const style of STYLE_IDS) {
      const c = complet[style];
      const tag = `[témoin graphique, ${style}] `;
      await scenario(`Style ${style} : la diapositive « graphique » garde sa zone (style.json)`, async () => {
        if (c.code !== 0) return check(false, `${tag}page compilée`, c.msg);
        const slide = c.resolved.slides.find((/** @type {any} */ s) => s.gabarit === 'graphique');
        const zones = readJson(path.join(STYLES_DIR, style, 'style.json')).zones || {};
        const want = (zones.graphique || [])[0];
        if (!slide || !want) return check(false, `${tag}diapositive graphique et zone de style.json`, `diapositive ${slide ? slide.n : 'absente'}, zone ${JSON.stringify(want)}`);
        const p = await present(c.html, slide.n);
        check(p.ok, `${tag}mode présentation, diapositive ${slide.n} courante`, p.why);
        /** @type {any} */
        const z = await ev(measureChartSlide(slide.n));
        const near = (/** @type {any} */ a, /** @type {any} */ b) => !!a && !!b && ['x', 'y', 'w', 'h'].every(k => Math.abs(a[k] - b[k]) <= 1);
        const fmt = (/** @type {any} */ r) => (r ? JSON.stringify([r.x, r.y, r.w, r.h].map(Math.round)) : 'absente');
        check(near(z.zone, want), `${tag}zone graphique à la position et à la taille de style.json`, `zone ${fmt(z.zone)}, style.json ${fmt(want)}`);
        check(near(z.zoom, z.zone), `${tag}la zone agrandie (.kc-chart-zoom) couvre exactement sa zone`, `agrandie ${fmt(z.zoom)}, zone ${fmt(z.zone)}`);
        const inside = !!z.canvas && !!z.zone && z.canvas.x >= z.zone.x - 1 && z.canvas.y >= z.zone.y - 1 && z.canvas.x + z.canvas.w <= z.zone.x + z.zone.w + 1 && z.canvas.y + z.canvas.h <= z.zone.y + z.zone.h + 1;
        check(inside, `${tag}le canvas tient dans la zone`, `canvas ${fmt(z.canvas)}, zone ${fmt(z.zone)}`);
      });
    }

    // 4. Hors diaporama : kpi-standard garde sa carte ------------------------------------------
    // Mutation attrapée : bordure, fond ou taille retirés du template kpi-standard lui-même (ou par une
    // règle CSS globale) au lieu d'une règle limitée à la diapositive chiffre-clé.
    await scenario('Hors diaporama : kpi-standard compilé seul garde sa carte bordée', async () => {
      if (!standalone.success) return check(false, 'page kpi-standard compilée', standalone.error || '');
      const ready = await openPage(standaloneHtml, false);
      check(ready, 'la page kpi-standard est prête (statut de rendu posé)');
      const value = Number(kpiData.value).toLocaleString('fr-FR');
      /** @type {any} */
      const k = await ev(measureStandalone(value));
      check(k.found, `chiffre « ${value} » trouvé dans la carte`, 'introuvable');
      const bordered = (k.boxed || []).filter((/** @type {string} */ x) => x.includes('bordure'));
      check(bordered.length > 0, 'la carte autour du chiffre garde une bordure', `ancêtres dessinés : ${(k.boxed || []).join(' ; ') || 'aucun'}`);
      check(k.found && k.font < NUMBER_MIN_PX, `le chiffre garde sa taille de carte (sous ${NUMBER_MIN_PX} px : la règle de diapositive ne fuit pas)`, `${k.font} px`);
    });

    console.log('\n🔹 Mesures');
    summary.forEach(s => console.log(`  · ${s}`));
    cdp.close();
  } finally {
    if (browser) {
      const b = browser;
      b.child.kill('SIGKILL');
      await new Promise(r => (b.child.exitCode !== null ? r(null) : b.child.once('exit', r)));
      fs.rmSync(b.profile, { recursive: true, force: true, maxRetries: 3 });
    }
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  console.log(`\n🏁 Diapositive chiffre-clé dans Chrome : ${passed}/${passed + failed} tests réussis`);
  process.exit(failed ? 1 : 0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
