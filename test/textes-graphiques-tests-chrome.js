#!/usr/bin/env node
// @ts-check
/**
 * @file test/textes-graphiques-tests-chrome.js
 * @description Dans une diapositive, les textes des graphiques se lisent du fond de la salle
 * (docs/specs/diaporama-textes-graphiques.md). Chrome headless (protocole DevTools, sans dépendance),
 * mode présentation 1920×1080, fixtures complet et long, trois styles.
 *
 * Mesures, pour chaque canvas d'une diapositive de preuve (graphique, graphique-commentaire, comparaison) :
 * - graduations, titres d'axe et légende : config vivante du graphique (Chart.getChart, options résolues
 *   par Chart.js, donc une police donnée par une fonction est résolue avec son contexte) ;
 * - étiquettes de valeur : le greffon maison de themes/theme-tokens.js lit la config brute, une police en
 *   fonction y serait ignorée. On mesure donc ce qui est dessiné : les fillText de chart.ctx émis pendant
 *   afterDatasetsDraw lors d'un chart.draw() forcé (taille de ctx.font, boîte du texte) ;
 * - taille effective = taille × zoom de la zone (largeur à l'écran du canvas / clientWidth / échelle de la
 *   diapositive), dans le repère 1920×1080.
 *
 * Référence « aujourd'hui » (critère : un texte déjà au-dessus du plancher garde sa taille) : la même spec
 * (deck-resolu.json) compilée seule par compileChart, mesurée de la même façon, × zoom du diaporama.
 *
 * Usage : node test/textes-graphiques-tests-chrome.js   Sans Chrome : exit 2.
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
const STYLES_DIR = path.join(ROOT, 'gabarits/_styles');
const { launchChrome, connect } = require(path.join(SCRIPTS, 'export-chart.js'));
const { findChrome } = require(path.join(SCRIPTS, 'render-check.js'));
const { compileChart } = require(path.join(SCRIPTS, 'compile-chart.js'));

const STYLE_IDS = ['editorial', 'institutionnel', 'lisible', 'observatoire', 'projection', 'suisse'];
const FIXTURES = ['complet', 'long'];
/** Gabarits de preuve : diapositives qui dessinent un ou deux graphiques en canvas. */
const PROOF_GABARITS = ['graphique', 'graphique-commentaire', 'comparaison'];
/** Planchers de la spec (§ Comportement attendu) : style.json doit porter au moins ces valeurs. */
const SPEC_FLOOR_PX = { editorial: 24, institutionnel: 24, lisible: 28, observatoire: 24, projection: 28, suisse: 24 };
/** Champ de style.json qui porte le plancher (« le plancher est une valeur du style »). */
const FLOOR_FIELD = 'chart.minFontPx';
/** Zoom des zones graphiques (gabarits/_commun/diaporama.css, .kc-chart-zoom : scale(2)). La spec l'interdit de changer. */
const DECK_ZOOM = 2;
const TOL_PX = 0.5;
/** Écart minimal entre deux graduations voisines d'un axe linéaire, en part de l'écart médian de l'axe. */
const MIN_GAP_RATIO = 0.6;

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
/** @param {string} label */
const info = label => console.log(`  ·  [INFO] ${label}`);

const sleep = (/** @type {number} */ ms) => new Promise(r => setTimeout(r, ms));
/** @param {any} e */
const firstLine = e => String((e && e.message) || e).split('\n')[0];
/** @param {string} file */
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
/** @param {number} x */
const r1 = x => Math.round(x * 10) / 10;

/** Plancher lu dans style.json (champ chart.minFontPx), ou null s'il est absent. @param {string} id */
function floorOf(id) {
  const s = readJson(path.join(STYLES_DIR, id, 'style.json'));
  const v = s.chart && s.chart.minFontPx;
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** @param {string} deckFile @param {string} out */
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
 * Mesure des graphiques d'une racine (section de diapositive, ou body hors diaporama).
 * Tailles en px du canvas (avant zoom) ; zoom et rectangles dans le repère de la diapositive.
 */
const MEASURE = (/** @type {number | null} */ n) => `(function (n) {
  var root = n === null ? document.body : document.querySelector('section[data-kc-slide="' + n + '"]');
  if (!root) return { error: 'diapositive ' + n + ' introuvable' };
  var base = root.getBoundingClientRect();
  var s = n === null ? 1 : base.width / 1920;
  function rel(el) {
    if (!el) return null;
    var q = el.getBoundingClientRect();
    return { x: (q.left - base.left) / s, y: (q.top - base.top) / s, w: q.width / s, h: q.height / s };
  }
  function sizeOf(font) {
    if (!font) return null;
    if (window.Chart && Chart.helpers && typeof Chart.helpers.toFont === 'function') return Chart.helpers.toFont(font).size;
    return typeof font.size === 'number' ? font.size : null;
  }
  function str(l) { return Array.isArray(l) ? l.join(' ') : String(l); }
  // Textes réellement dessinés pendant un chart.draw() forcé, avec la phase du greffon (afterDatasetsDraw).
  function capture(chart) {
    var ctx = chart.ctx;
    var dpr = chart.currentDevicePixelRatio || 1;
    var out = [];
    var phase = 'autre';
    var notify = chart.notifyPlugins;
    ctx.fillText = function (text, x, y) {
      var m = ctx.getTransform();
      var px = parseFloat((String(ctx.font).match(/([\\d.]+)px/) || [])[1]);
      var w = ctx.measureText(String(text)).width;
      var al = ctx.textAlign, bl = ctx.textBaseline, rtl = ctx.direction === 'rtl';
      var x0 = al === 'center' ? x - w / 2 : (al === 'right' || (al === 'end' && !rtl) || (al === 'start' && rtl)) ? x - w : x;
      var y0 = bl === 'middle' ? y - px / 2 : (bl === 'top' || bl === 'hanging') ? y : (bl === 'bottom' || bl === 'ideographic') ? y - px : y - 0.8 * px;
      var pts = [[x0, y0], [x0 + w, y0], [x0, y0 + px], [x0 + w, y0 + px]].map(function (p) { return m.transformPoint(new DOMPoint(p[0], p[1])); });
      var xs = pts.map(function (p) { return p.x / dpr; }), ys = pts.map(function (p) { return p.y / dpr; });
      out.push({ phase: phase, text: String(text), px: px * Math.hypot(m.c, m.d) / dpr,
        box: { l: Math.min.apply(null, xs), t: Math.min.apply(null, ys), r: Math.max.apply(null, xs), b: Math.max.apply(null, ys) } });
      return CanvasRenderingContext2D.prototype.fillText.apply(this, arguments);
    };
    chart.notifyPlugins = function (hook) {
      var prev = phase;
      if (hook === 'afterDatasetsDraw') phase = 'etiquettes';
      try { return notify.apply(this, arguments); } finally { phase = prev; }
    };
    try { chart.draw(); } finally { delete ctx.fillText; chart.notifyPlugins = notify; }
    return out;
  }
  var canvases = Array.prototype.slice.call(root.querySelectorAll('canvas'));
  return {
    gabarit: n === null ? null : root.getAttribute('data-kc-gabarit'),
    current: n === null ? null : root.getAttribute('aria-current'),
    mode: document.body.getAttribute('data-kc-mode'),
    comment: n === null ? false : !!root.querySelector('.kc-comment'),
    charts: canvases.map(function (c) {
      var chart = window.Chart && Chart.getChart(c);
      var zone = c.closest('.kc-slide-chart');
      var res = { hasChart: !!chart, zoom: c.clientWidth ? c.getBoundingClientRect().width / c.clientWidth / s : null,
        canvas: rel(c), zone: rel(zone), zoomBox: rel(zone ? zone.querySelector('.kc-chart-zoom') : null), texts: [], drawn: [], categories: [], linear: [] };
      if (!chart) return res;
      res.type = chart.config.type;
      Object.keys(chart.scales).forEach(function (k) {
        var sc = chart.scales[k];
        var o = sc.options || {};
        var shown = !(o.display === false || (o.ticks && o.ticks.display === false)) && typeof sc.getLabelItems === 'function';
        var items = shown ? sc.getLabelItems() : [];
        items.forEach(function (it) { res.texts.push({ kind: 'graduations ' + k, text: str(it.label), px: it.font.size }); });
        if (o.display !== false && o.title && o.title.display && o.title.text) res.texts.push({ kind: 'titre d’axe ' + k, text: str(o.title.text), px: sizeOf(o.title.font) });
        if (sc.type === 'category') res.categories.push({ axis: k, shown: shown, labels: sc.getLabels().length, ticks: (sc.ticks || []).length, drawn: items.length });
        // Axe linéaire : position (px du canvas) et largeur de chaque graduation affichée, dans l'ordre de l'axe.
        if (sc.type === 'linear' && shown) {
          var lin = { axis: k, horizontal: sc.isHorizontal(), ticks: [] };
          items.forEach(function (it, i) {
            chart.ctx.save();
            chart.ctx.font = it.font.string;
            var w = Math.max.apply(null, [].concat(it.label).map(function (l) { return chart.ctx.measureText(String(l)).width; }));
            chart.ctx.restore();
            lin.ticks.push({ text: str(it.label), at: sc.getPixelForTick(i), w: w, size: it.font.size });
          });
          lin.ticks.sort(function (a, b) { return a.at - b.at; });
          res.linear.push(lin);
        }
      });
      var lg = chart.legend;
      if (lg && lg.options && lg.options.display && lg.legendItems && lg.legendItems.length) {
        var lpx = sizeOf(lg.options.labels && lg.options.labels.font);
        lg.legendItems.forEach(function (it) { res.texts.push({ kind: 'légende', text: str(it.text), px: lpx }); });
      }
      res.drawn = capture(chart);
      res.drawn.filter(function (d) { return d.phase === 'etiquettes'; }).forEach(function (d) { res.texts.push({ kind: 'étiquettes de valeur', text: d.text, px: d.px }); });
      // Tout autre texte dessiné (hors graduations, titres d'axe, légende et étiquettes) compte aussi.
      var known = {};
      res.texts.forEach(function (t) { known[t.text] = true; });
      Object.keys(chart.scales).forEach(function (k) {
        (typeof chart.scales[k].getLabelItems === 'function' ? chart.scales[k].getLabelItems() : []).forEach(function (it) {
          (Array.isArray(it.label) ? it.label : [it.label]).forEach(function (l) { known[String(l)] = true; });
        });
      });
      res.drawn.filter(function (d) { return d.phase !== 'etiquettes' && d.text.trim() && !known[d.text]; }).forEach(function (d) { res.texts.push({ kind: 'autre texte dessiné', text: d.text, px: d.px }); });
      return res;
    })
  };
})(${JSON.stringify(n)})`;

/** Famille de texte (graduations x et y comptent ensemble dans le tableau). @param {string} kind */
const family = kind => (kind.startsWith('graduations ') ? 'graduations' : kind.startsWith('titre d’axe ') ? 'titres d’axe' : kind);
const FAMILIES = ['graduations', 'étiquettes de valeur', 'légende', 'titres d’axe', 'autre texte dessiné'];

/** Plus grande taille par type de texte (kind) d'un graphique. @param {any[]} texts @returns {Record<string, number>} */
function maxByKind(texts) {
  /** @type {Record<string, number>} */
  const out = {};
  texts.forEach(t => {
    if (typeof t.px === 'number') out[t.kind] = Math.max(out[t.kind] || 0, t.px);
  });
  return out;
}

/** @param {{x: number, y: number, w: number, h: number} | null} r */
const fmt = r => (r ? JSON.stringify([r.x, r.y, r.w, r.h].map(Math.round)) : 'absente');
/** @param {any} a @param {any} b */
const near = (a, b) => !!a && !!b && ['x', 'y', 'w', 'h'].every(k => Math.abs(a[k] - b[k]) <= 1);
/** @param {{l: number, t: number, r: number, b: number}} a @param {{l: number, t: number, r: number, b: number}} b */
const overlaps = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1;

async function main() {
  const chrome = findChrome();
  if (!chrome) {
    console.error('Chrome introuvable : tests des textes des graphiques en diaporama ignorés (CHROME_PATH).');
    process.exit(2);
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kc-textes-graphiques-'));
  /** @type {{child: any, profile: string} | null} */
  let browser = null;
  try {
    // --- Plancher dans style.json ----------------------------------------------------------------
    // Mutation attrapée : plancher écrit en dur dans le code, ou valeur du style sous celle de la spec.
    console.log(`\n🔹 Plancher de chaque style (${FLOOR_FIELD} dans gabarits/_styles/<id>/style.json)`);
    /** @type {Record<string, number>} */
    const FLOOR = {};
    for (const style of STYLE_IDS) {
      const v = floorOf(style);
      const want = SPEC_FLOOR_PX[/** @type {'editorial'} */ (style)];
      check(v !== null && v >= want, `[${style}] plancher ${FLOOR_FIELD} dans style.json, d'au moins ${want} px`, v === null ? `plancher absent de style.json (${FLOOR_FIELD}) ; mesures comparées à la valeur de la spec, ${want} px` : `${v} px`);
      FLOOR[style] = v !== null ? Math.max(v, want) : want;
    }

    // --- Compilation ------------------------------------------------------------------------------
    console.log('\n🔹 Compilation (kit-charts deck --offline, style forcé dans une copie du deck ; référence par compileChart)');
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
    /** @type {Array<{fixture: string, style: string, deck: any, refs: Record<string, {html: string, ok: boolean, error: string}>}>} */
    const runs = [];
    for (const fixture of FIXTURES) {
      for (const style of STYLE_IDS) {
        const deck = compileStyled(path.join(DECK_FIXTURES, fixture, 'deck.json'), style, `${fixture}-${style}`);
        check(deck.code === 0, `${fixture} compilé, style ${style} (exit 0)`, deck.msg);
        /** @type {Record<string, {html: string, ok: boolean, error: string}>} */
        const refs = {};
        if (deck.resolved) {
          deck.resolved.slides
            .filter((/** @type {any} */ sl) => PROOF_GABARITS.includes(sl.gabarit))
            .forEach((/** @type {any} */ sl) => {
              sl.specs.forEach((/** @type {any} */ spec, /** @type {number} */ i) => {
                const html = path.join(tmp, `ref-${fixture}-${style}-${sl.n}-${i}`, 'index.html');
                /** @type {any} */
                let r;
                try {
                  r = compileChart(JSON.parse(JSON.stringify(spec)), { output: html, offline: true, strict: false });
                } catch (e) {
                  r = { success: false, error: firstLine(e) };
                }
                refs[`${sl.n}-${i}`] = { html, ok: !!r.success && r.outputPath === html, error: r.error || '' };
              });
            });
        }
        const bad = Object.entries(refs).filter(([, r]) => !r.ok);
        check(deck.code !== 0 || (Object.keys(refs).length > 0 && bad.length === 0), `${fixture}, ${style} : chaque graphique de preuve compilé seul par compileChart (référence)`, bad.map(([k, r]) => `${k} : ${r.error}`).join(' ; ') || 'aucun graphique de preuve');
        runs.push({ fixture, style, deck, refs });
      }
    }

    // --- Chrome ------------------------------------------------------------------------------------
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
    const openPage = async (/** @type {string} */ file, /** @type {boolean} */ deck) => {
      await collect();
      await send('Page.navigate', { url: 'about:blank' });
      await waitFor(`location.href === 'about:blank' && document.readyState === 'complete'`, 3000);
      await send('Page.navigate', { url: pathToFileURL(file).href });
      const done = `(function () {
        var all = document.querySelectorAll('[data-kc-render]');
        return all.length > 0 && Array.prototype.every.call(all, function (x) { return ['ok', 'invalid', 'error'].indexOf(x.getAttribute('data-kc-render')) >= 0; });
      })()`;
      const ready = await waitFor(deck ? `document.readyState === 'complete' && !!document.querySelector('[data-kc-deck]') && !!document.querySelector('section[aria-current="true"]') && ${done}` : `document.readyState === 'complete' && ${done}`, 20000);
      if (ready) await frames();
      return ready;
    };
    const press = async (/** @type {string} */ key, /** @type {string} */ code, /** @type {number} */ vk) => {
      const b = { key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: 0 };
      await send('Input.dispatchKeyEvent', Object.assign({ type: 'keyDown', text: key }, b));
      await send('Input.dispatchKeyEvent', Object.assign({ type: 'keyUp' }, b));
      await sleep(60);
    };
    /** Ouvre le diaporama et passe en mode présentation (plein écran refusé, comme dans deck-tests-chrome.js). */
    const present = async (/** @type {string} */ file) => {
      if (!(await openPage(file, true))) return { ok: false, why: 'page non prête (statuts de rendu absents)' };
      await ev(`Element.prototype.requestFullscreen = function () { return Promise.reject(new DOMException('refus simulé', 'NotAllowedError')); }; true`);
      await ev('document.activeElement && document.activeElement.blur(); true');
      await press('f', 'KeyF', 70);
      const entered = await waitFor(`document.body.getAttribute('data-kc-mode') === 'presentation'`);
      return { ok: entered, why: `mode présentation ${entered ? 'obtenu' : 'non obtenu'}` };
    };
    const goTo = async (/** @type {number} */ n) => {
      await ev(`location.hash = '#${n}'; true`);
      const there = await waitFor(`(function () { var s = document.querySelector('section[data-kc-slide="${n}"]'); return !!s && s.getAttribute('aria-current') === 'true'; })()`);
      await frames();
      await sleep(150);
      return there;
    };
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

    /** Tableau des tailles effectives mesurées : style → famille → [min, max]. @type {Record<string, Record<string, number[]>>} */
    const table = {};
    /** @type {any} */
    let barReference = null;

    for (const run of runs) {
      const { fixture, style, deck, refs } = run;
      const tag = `[${fixture}, ${style}] `;
      const floor = FLOOR[style];
      await scenario(`${fixture}, style ${style} : textes des graphiques en présentation 1920×1080 (plancher ${floor} px)`, async () => {
        if (deck.code !== 0) return check(false, `${tag}page compilée`, deck.msg);
        const slides = deck.resolved.slides.filter((/** @type {any} */ sl) => PROOF_GABARITS.includes(sl.gabarit));
        const kpi = deck.resolved.slides.filter((/** @type {any} */ sl) => sl.gabarit === 'chiffre-cle');
        check(slides.length > 0, `${tag}au moins une diapositive de preuve dans deck-resolu.json`, 'aucune');

        // Référence hors diaporama : mêmes specs, compilées seules.
        /** @type {Record<string, any>} */
        const refMeasure = {};
        for (const [key, r] of Object.entries(refs)) {
          if (!r.ok || !(await openPage(r.html, false))) {
            refMeasure[key] = null;
            continue;
          }
          const m = await ev(MEASURE(null));
          refMeasure[key] = m && m.charts && m.charts[0] && m.charts[0].hasChart ? m.charts[0] : null;
        }
        const firstBar = slides.find((/** @type {any} */ sl) => sl.specs[0].targetTemplateId === 'bar-chart-vertical');
        if (!barReference && firstBar && refMeasure[`${firstBar.n}-0`]) barReference = { where: `${fixture}, ${style}, diapositive ${firstBar.n}`, chart: refMeasure[`${firstBar.n}-0`] };

        const p = await present(deck.html);
        check(p.ok, `${tag}mode présentation`, p.why);
        if (!p.ok) return;

        /** @type {string[]} */
        const structure = [];
        /** @type {string[]} */
        const small = [];
        /** @type {string[]} */
        const kept = [];
        let keptCases = 0;
        let aboveCases = 0;
        /** @type {string[]} */
        const outside = [];
        /** @type {string[]} */
        const zones = [];
        /** @type {string[]} */
        const zooms = [];
        /** @type {string[]} */
        const lost = [];
        let categoryAxes = 0;
        let linearAxes = 0;
        /** @type {string[]} */
        const uneven = [];
        /** @type {string[]} */
        const tickOverlaps = [];
        /** @type {string[]} */
        const collisions = [];
        let labelsSeen = 0;
        let mins = 0;
        table[style] = table[style] || {};

        for (const sl of slides) {
          const there = await goTo(sl.n);
          if (!there) {
            structure.push(`diapositive ${sl.n} non courante`);
            continue;
          }
          /** @type {any} */
          const m = await ev(MEASURE(sl.n));
          if (m.error) {
            structure.push(m.error);
            continue;
          }
          if (m.charts.length !== sl.specs.length) structure.push(`diapositive ${sl.n} (${sl.gabarit}) : ${m.charts.length} canvas pour ${sl.specs.length} graphique(s)`);
          m.charts.forEach((/** @type {any} */ c, /** @type {number} */ i) => {
            const spec = sl.specs[i] || {};
            const name = `diapositive ${sl.n} ${spec.targetTemplateId || '?'}${sl.specs.length > 1 ? ` n° ${i + 1}` : ''}`;
            if (!c.hasChart) return structure.push(`${name} : Chart.getChart ne renvoie rien`);
            const zoom = c.zoom || 0;

            // 1. Plancher.
            const eff = c.texts.filter((/** @type {any} */ t) => typeof t.px === 'number').map((/** @type {any} */ t) => Object.assign({}, t, { eff: t.px * zoom }));
            const missing = c.texts.filter((/** @type {any} */ t) => typeof t.px !== 'number');
            if (missing.length) structure.push(`${name} : taille illisible pour ${missing.map((/** @type {any} */ t) => t.kind).join(', ')}`);
            if (eff.length) {
              mins++;
              const lo = eff.reduce((/** @type {any} */ a, /** @type {any} */ b) => (b.eff < a.eff ? b : a));
              if (lo.eff < floor - 0.01) {
                const kinds = [...new Set(eff.filter((/** @type {any} */ t) => t.eff < floor - 0.01).map((/** @type {any} */ t) => `${t.kind} ${r1(t.eff)} px`))];
                small.push(`${name} : plus petit texte ${r1(lo.eff)} px (${lo.kind}, « ${lo.text} ») ; sous le plancher : ${kinds.join(', ')}`);
              }
            }
            eff.forEach((/** @type {any} */ t) => {
              const f = family(t.kind);
              const cell = (table[style][f] = table[style][f] || [Infinity, -Infinity]);
              cell[0] = Math.min(cell[0], t.eff);
              cell[1] = Math.max(cell[1], t.eff);
            });

            // 2. Seuls les petits textes grossissent (référence compileChart × zoom du diaporama). Pour chaque type de
            // texte présent des deux côtés, sa plus grande taille : égale à celle d'avant si celle-ci atteignait déjà
            // le plancher ; sinon au plus le plancher (le texte monte au plancher, pas au-delà).
            const ref = refMeasure[`${sl.n}-${i}`];
            if (!ref) structure.push(`${name} : pas de mesure de référence (compileChart)`);
            else {
              const now = maxByKind(c.texts);
              const before = maxByKind(ref.texts);
              Object.keys(before)
                .filter(kind => kind in now)
                .forEach(kind => {
                  const was = before[kind] * DECK_ZOOM;
                  const is = now[kind] * zoom;
                  keptCases++;
                  if (was >= floor) {
                    aboveCases++;
                    if (Math.abs(is - was) > TOL_PX) kept.push(`${name} ${kind} : ${r1(is)} px, ${r1(was)} px avant (déjà au-dessus du plancher)`);
                  } else if (is > floor + TOL_PX) kept.push(`${name} ${kind} : ${r1(is)} px, ${r1(was)} px avant, plancher ${floor} px (grossi au-delà du plancher)`);
                });
            }

            // 3. Zone et zoom.
            const inside = !!c.canvas && !!c.zone && c.canvas.x >= c.zone.x - 1 && c.canvas.y >= c.zone.y - 1 && c.canvas.x + c.canvas.w <= c.zone.x + c.zone.w + 1 && c.canvas.y + c.canvas.h <= c.zone.y + c.zone.h + 1;
            if (!inside) outside.push(`${name} : canvas ${fmt(c.canvas)}, zone ${fmt(c.zone)}`);
            // Attendu lu dans style.json (zones[gabarit][i]), une comparaison avec commentaire cédant commentBand.
            const styleDef = readJson(path.join(STYLES_DIR, style, 'style.json'));
            const z = ((styleDef.zones || {})[sl.gabarit] || [])[i];
            const band = sl.gabarit === 'comparaison' && m.comment ? styleDef.commentBand || 0 : 0;
            const want = z ? { x: z.x, y: z.y, w: z.w, h: z.h - band } : null;
            if (!near(c.zone, want) || !near(c.zoomBox, c.zone)) zones.push(`${name} : zone ${fmt(c.zone)}, agrandie ${fmt(c.zoomBox)}, style.json ${fmt(want)}`);
            if (Math.abs(zoom - DECK_ZOOM) > 0.01) zooms.push(`${name} : zoom ${r1(zoom)}`);

            // 4. Aucune étiquette de catégorie perdue.
            c.categories
              .filter((/** @type {any} */ a) => a.shown)
              .forEach((/** @type {any} */ a) => {
                categoryAxes++;
                if (a.drawn !== a.labels || a.ticks !== a.labels) lost.push(`${name} axe ${a.axis} : ${a.drawn} étiquette(s) dessinée(s), ${a.ticks} graduation(s), ${a.labels} libellé(s)`);
              });

            // 4 bis. Axe linéaire : graduations régulières, libellés voisins sans chevauchement.
            c.linear.forEach((/** @type {any} */ a) => {
              linearAxes++;
              const t = a.ticks;
              const gaps = t.slice(1).map((/** @type {any} */ x, /** @type {number} */ j) => x.at - t[j].at);
              const sorted = [...gaps].sort((p, q) => p - q);
              const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
              gaps.forEach((g, j) => {
                const [p, q] = [t[j], t[j + 1]];
                if (g < MIN_GAP_RATIO * median) uneven.push(`${name} axe ${a.axis} : « ${p.text} » et « ${q.text} » à ${r1(g * zoom)} px, écart médian ${r1(median * zoom)} px`);
                // Libellés centrés sur leur graduation : en hauteur (axe vertical) ou en largeur (axe horizontal).
                const need = a.horizontal ? (p.w + q.w) / 2 : (p.size + q.size) / 2;
                if (g < need) tickOverlaps.push(`${name} axe ${a.axis} : « ${p.text} » et « ${q.text} » se chevauchent (${r1(g * zoom)} px pour ${r1(need * zoom)} px)`);
              });
            });

            // 5. Étiquettes de valeur sans chevauchement (boîtes des textes dessinés).
            const labels = c.drawn.filter((/** @type {any} */ d) => d.phase === 'etiquettes');
            labelsSeen += labels.length;
            for (let a = 0; a < labels.length; a++) {
              for (let b = a + 1; b < labels.length; b++) {
                if (overlaps(labels[a].box, labels[b].box)) collisions.push(`${name} : « ${labels[a].text} » et « ${labels[b].text} »`);
              }
            }
          });
        }

        check(structure.length === 0, `${tag}chaque diapositive de preuve a un canvas Chart.js par graphique, mesuré`, structure.slice(0, 4).join(' ; '));
        // Mutations : plancher non appliqué (tailles du thème, graduations 11 px × 2), plancher appliqué aux seules
        // graduations (étiquettes 10 px × 2), plancher de editorial utilisé en projection. Légende et titres d'axe ne
        // sont affichés sur aucune diapositive de complet ni de long : un plancher qui les oublierait passerait ici.
        check(mins > 0 && small.length === 0, `${tag}plus petite taille effective des textes de chaque graphique d'au moins ${floor} px`, small.slice(0, 6).join('\n         ') || 'aucun texte mesuré');
        // Mutations : tous les textes multipliés par un même facteur (22 × 1,3 = 28,6 px), ou forcés à une taille
        // fixe au-dessus du plancher, ou un texte déjà grand ramené au plancher.
        check(keptCases > 0 && kept.length === 0, `${tag}seuls les petits textes grossissent, jusqu'au plancher (${keptCases} type(s) de texte comparé(s) à la page compileChart × ${DECK_ZOOM})`, kept.slice(0, 4).join(' ; ') || 'aucun type de texte comparable');
        if (aboveCases === 0) info(`${tag}aucun texte n'atteint déjà ${floor} px dans la référence : le cas « garde sa taille » ne se présente pas sur ces fixtures`);
        // Mutations : canvas agrandi au-delà de sa zone pour faire de la place, zone redimensionnée, zoom porté à 2,2.
        check(outside.length === 0, `${tag}aucun canvas ne déborde de sa zone (.kc-slide-chart)`, outside.slice(0, 3).join(' ; '));
        check(zones.length === 0, `${tag}chaque zone garde la géométrie de style.json et sa zone agrandie la couvre`, zones.slice(0, 3).join(' ; '));
        check(zooms.length === 0, `${tag}zoom des graphiques inchangé (× ${DECK_ZOOM}, diaporama.css)`, zooms.slice(0, 3).join(' ; '));
        // Mutation : police agrandie sans place en plus, Chart.js saute une étiquette de catégorie sur deux (autoSkip).
        check(categoryAxes > 0 && lost.length === 0, `${tag}chaque axe de catégories dessine tous ses libellés (${categoryAxes} axe(s))`, lost.slice(0, 4).join(' ; ') || 'aucun axe de catégories trouvé');
        // Mutation : police agrandie, Chart.js passe à un pas plus grand et ajoute la borne max hors pas
        // (includeBounds) : « 450 » collée à « 400 » sur un axe 0 à 450 (comparaison à échelle commune).
        check(linearAxes > 0 && uneven.length === 0, `${tag}graduations régulières sur chaque axe linéaire (aucun écart sous ${MIN_GAP_RATIO} fois l'écart médian, ${linearAxes} axe(s))`, uneven.slice(0, 4).join(' ; ') || 'aucun axe linéaire trouvé');
        check(linearAxes > 0 && tickOverlaps.length === 0, `${tag}aucun libellé de graduation linéaire n'en chevauche un voisin`, tickOverlaps.slice(0, 4).join(' ; ') || 'aucun axe linéaire trouvé');
        // Mutation : étiquettes agrandies sans recalcul de place (barres serrées, « 1 200 » et « 1 350 » se recouvrent).
        check(labelsSeen > 0 && collisions.length === 0, `${tag}aucune étiquette de valeur n'en chevauche une autre (${labelsSeen} étiquette(s) dessinée(s))`, collisions.slice(0, 4).join(' ; ') || 'aucune étiquette de valeur capturée');

        // 7. Témoin : la diapositive chiffre-clé n'a pas de canvas (elle n'est pas mesurée ici).
        for (const sl of kpi) {
          const n = await ev(`document.querySelectorAll('section[data-kc-slide="${sl.n}"] canvas').length`);
          check(n === 0, `${tag}la diapositive chiffre-clé ${sl.n} ne dessine aucun canvas (hors de ce critère)`, `${n} canvas`);
        }
      });
    }

    // 6. Témoin hors diaporama ------------------------------------------------------------------------
    // Mutation attrapée : plancher posé dans le thème ou le template (getChartDefaultOptions) au lieu du script
    // du diaporama ; la page seule aurait alors des graduations qui, × zoom, atteignent le plancher.
    await scenario('Hors diaporama : une page compileChart (barres) garde ses graduations', async () => {
      const minFloor = Math.min(...STYLE_IDS.map(s => FLOOR[s]));
      if (!barReference) return check(false, 'page bar-chart-vertical compilée seule et mesurée', 'absente');
      const ticks = barReference.chart.texts.filter((/** @type {any} */ t) => t.kind.startsWith('graduations '));
      const max = Math.max(...ticks.map((/** @type {any} */ t) => t.px * (barReference.chart.zoom || 1)));
      check(ticks.length > 0 && max * DECK_ZOOM < minFloor, `graduations de la page seule × ${DECK_ZOOM} sous le plus petit plancher (${minFloor} px) : le plancher ne vaut qu'en diaporama`, `${barReference.where} : plus grande graduation ${r1(max)} px (× ${DECK_ZOOM} = ${r1(max * DECK_ZOOM)} px), ${ticks.length} graduation(s)`);
    });

    console.log('\n🔹 Tailles effectives mesurées (min–max, px dans le repère 1920×1080)');
    for (const style of STYLE_IDS) {
      const row = table[style] || {};
      console.log(`  · ${style} : ${FAMILIES.map(f => `${f} ${row[f] ? `${r1(row[f][0])}–${r1(row[f][1])}` : 'non affiché'}`).join(' ; ')}`);
    }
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
  console.log(`\n🏁 Textes des graphiques en diaporama : ${passed}/${passed + failed} tests réussis`);
  process.exit(failed ? 1 : 0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
