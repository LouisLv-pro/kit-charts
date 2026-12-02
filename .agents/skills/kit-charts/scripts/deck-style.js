// @ts-check
/**
 * @file deck-style.js
 * @description Styles de diaporama (spec docs/specs/diaporama-styles.md, décision 0007) : lit le
 * catalogue `gabarits/_styles/<id>/` (style.json, style.css, polices), calcule les variables du
 * diaporama (--ds-*), intègre les polices en base64, place les graphiques dans leurs zones et
 * prépare le script qui règle les graphiques pour une diapositive.
 *
 * Le style habille la page. Il ne change ni les données, ni les couleurs, ni les règles des
 * graphiques : seules leur police et quelques finitions (angles droits, grille, nombres à la
 * française) suivent la diapositive.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { getContrastRatio } = require('./validate-chart.js');
const { suggestContrastVariant } = require('./brand.js');

const STYLES_DIR = path.resolve(__dirname, '../../../../gabarits/_styles');
const DEFAULT_LIGHT = 'editorial';
const DEFAULT_DARK = 'projection';
const MIN_CONTRAST = 4.5;
/** Part de l'encre du thème dans la colonne teintée. */
const PANEL_TINT = 0.06;
const FOOTNOTE_PX = 32;
/** Zoom des graphiques d'une diapositive (.kc-chart-zoom de gabarits/_commun/diaporama.css, ZOOM de _moteur/moteur.js). */
const CHART_ZOOM = 2;
const FONT_MIME = { woff2: 'font/woff2', woff: 'font/woff', truetype: 'font/ttf', opentype: 'font/otf' };

// --- Catalogue ----------------------------------------------------------------------------------

/** @type {Map<string, any> | null} */
let cache = null;
/** Styles sur disque (gabarits/_styles/<id>/style.json) : la seule liste admise. */
function loadStyles() {
  if (cache) return cache;
  const found = new Map();
  if (fs.existsSync(STYLES_DIR)) {
    fs.readdirSync(STYLES_DIR, { withFileTypes: true })
      .filter(e => e.isDirectory() && fs.existsSync(path.join(STYLES_DIR, e.name, 'style.json')))
      .map(e => e.name)
      .sort()
      .forEach(id => {
        const dir = path.join(STYLES_DIR, id);
        found.set(id, Object.assign(JSON.parse(fs.readFileSync(path.join(dir, 'style.json'), 'utf8')), { id, dir }));
      });
  }
  cache = found;
  return found;
}

/** @returns {string[]} */
const styleIds = () => [...loadStyles().keys()];
/** @param {any} style */
const isDarkStyle = style => style.mode === 'sombre';
/** Ids des styles d'un mode. @param {boolean} dark @returns {string[]} */
const idsOfMode = dark => [...loadStyles().values()].filter(s => isDarkStyle(s) === dark).map(s => s.id);
/** Style par défaut d'un mode. @param {boolean} dark */
const defaultStyleId = dark => (dark ? DEFAULT_DARK : DEFAULT_LIGHT);

/** « editorial, institutionnel (clairs) ; projection (sombre) » */
function stylesLine() {
  const part = (/** @type {string[]} */ ids, /** @type {string} */ word) => (ids.length ? `${ids.join(', ')} (${word}${ids.length > 1 ? 's' : ''})` : '');
  return [part(idsOfMode(false), 'clair'), part(idsOfMode(true), 'sombre')].filter(Boolean).join(' ; ');
}

// --- Couleurs ------------------------------------------------------------------------------------

/** Mélange de deux couleurs #RRGGBB : (1 - t) de a, t de b. @param {string} a @param {string} b @param {number} t */
function mix(a, b, t) {
  const ch = (/** @type {string} */ c, /** @type {number} */ i) => parseInt(c.slice(i, i + 2), 16);
  return (
    '#' +
    [1, 3, 5]
      .map(i =>
        Math.round(ch(a, i) * (1 - t) + ch(b, i) * t)
          .toString(16)
          .padStart(2, '0')
      )
      .join('')
      .toUpperCase()
  );
}

/** La couleur si elle se lit sur ce fond (4,5:1), sinon sa variante la plus proche qui se lit. */
const readable = (/** @type {string} */ color, /** @type {string} */ bg) => (getContrastRatio(color, bg) >= MIN_CONTRAST ? color : suggestContrastVariant(color, bg));

/**
 * Variables --ds-* d'un diaporama (spec § 3). Les preuves restent sur le fond du thème : la marque
 * n'habille que la structure, le titre des preuves et les aplats.
 * @param {any} style @param {any} tokens jetons du thème @param {any} brand marque normalisée ou null
 * @returns {Record<string, string>}
 */
function palette(style, tokens, brand) {
  const C = brand ? brand.colors : null;
  const paper = C ? C.background : tokens.bg;
  const ink = C ? C.text : tokens.textPrimary;
  const accent = C ? C.accent || C.primary : tokens.emphasis.focal;
  const title = C ? (getContrastRatio(C.primary, tokens.bg) >= MIN_CONTRAST ? C.primary : C.text) : tokens.textPrimary;
  const solid = C ? C.primary : style.solid === 'accent' ? accent : style.solid || null;
  const panel = mix(tokens.bg, tokens.textPrimary, PANEL_TINT);
  /** @type {Record<string, string>} */
  const vars = {
    paper,
    ink,
    'ink-soft': readable(mix(ink, paper, 0.38), paper),
    title,
    accent,
    'accent-text': readable(C ? C.primary : accent, paper),
    panel,
    'panel-ink': readable(tokens.textPrimary, panel),
    'panel-muted': readable(tokens.textMuted, panel),
    'panel-title': readable(title, panel),
    'proof-muted': readable(tokens.textMuted, tokens.bg)
  };
  if (solid) {
    vars.solid = solid;
    vars['on-solid'] = getContrastRatio('#FFFFFF', solid) >= MIN_CONTRAST ? '#FFFFFF' : '#000000';
  }
  return vars;
}

// --- Polices ----------------------------------------------------------------------------------------

/** @param {string} family @param {string} fallback */
const stack = (family, fallback) => `"${family}", ${fallback}`;
/** Pile entre apostrophes pour les graphiques, KPI et tableaux : aucun guillemet double ne peut tronquer un attribut style="...". */
const chartStack = (family, fallback) => `'${String(family).replace(/'/g, '')}', ${fallback}`;

/**
 * Piles de polices : la police de la marque d'abord, puis celle du style, puis le repli. Les
 * graphiques gardent la police de texte du style, jamais celle de la marque.
 * @param {any} style @param {any} brand
 */
function fontStacks(style, brand) {
  const of = (/** @type {'heading'|'body'} */ role) => {
    const base = stack(style.fonts[role].family, style.fonts[role].fallback);
    const own = brand && brand.fonts ? brand.fonts[role] : null;
    return own ? `"${own}", ${base}` : base;
  };
  return { heading: of('heading'), body: of('body'), chart: chartStack(style.fonts.body.family, style.fonts.body.fallback) };
}

/** @param {string} family @param {Buffer} bytes @param {string} format @param {string|number} weight */
function fontFace(family, bytes, format, weight) {
  return `@font-face { font-family: "${family}"; src: url(data:${FONT_MIME[format]};base64,${bytes.toString('base64')}) format("${format}"); font-weight: ${weight}; font-style: normal; font-display: block; }`;
}

/** @type {Map<string, string[]>} */
const styleFontFacesCache = new Map();
/** @type {Map<string, string>} */
const styleCssCache = new Map();

/** @font-face du style (fichiers du dépôt, mis en cache) puis de la marque (fonts.files), en base64. */
function fontFaces(style, brand) {
  const key = `${style.id}|${style.dir}`;
  let own = styleFontFacesCache.get(key);
  if (!own) {
    own = style.fonts.files.map((/** @type {any} */ f) => fontFace(f.family, fs.readFileSync(path.join(style.dir, f.file)), 'woff2', f.weight));
    styleFontFacesCache.set(key, own);
  }
  const branded = ((brand && brand.fontFiles) || []).map((/** @type {any} */ f) => fontFace(f.family, f.bytes, f.format, f.weight));
  return [...own, ...branded];
}

// --- Zones des graphiques ----------------------------------------------------------------------

/**
 * Zone du graphique i d'un gabarit de preuve, en pixels de la diapositive 1920x1080. Une
 * comparaison avec commentaire cède une bande au commentaire quand le style en prévoit une.
 * @param {any} style @param {string} gabarit @param {number} i @param {boolean} hasComment
 * @returns {{x: number, y: number, w: number, h: number}}
 */
function zoneFor(style, gabarit, i, hasComment) {
  const zones = (style.zones || {})[gabarit] || [];
  const z = zones[i] || zones[0] || { x: 120, y: 270, w: 1680, h: 680 };
  const band = gabarit === 'comparaison' && hasComment ? style.commentBand || 0 : 0;
  return { x: z.x, y: z.y, w: z.w, h: z.h - band };
}

/** Hauteur du graphique dessiné à demi-taille dans sa zone. @param {{h: number}} zone @param {boolean} hasFootnote */
const chartHeight = (zone, hasFootnote) => Math.max(100, Math.round(zone.h / 2 - (hasFootnote ? FOOTNOTE_PX : 0)));

function zonesCss(style) {
  /** @type {string[]} */
  const rules = [];
  Object.keys(style.zones || {}).forEach(gabarit => {
    const zones = style.zones[gabarit];
    zones.forEach((/** @type {any} */ z, /** @type {number} */ i) => {
      const target = zones.length > 1 ? `.kc-slide-chart--${i + 1}` : '.kc-slide-chart';
      rules.push(`.kc-slide--${gabarit} ${target} { left: ${z.x}px; top: ${z.y}px; --zw: ${z.w}px; --zh: ${z.h}px; }`);
    });
    if (gabarit === 'comparaison' && style.commentBand) {
      const h = Math.min(...zones.map((/** @type {any} */ z) => z.h)) - style.commentBand;
      rules.push(`.kc-slide--comparaison:has(.kc-comment) .kc-slide-chart { --zh: ${h}px; }`);
    }
  });
  return rules.join('\n');
}

// --- Feuille de style du diaporama ---------------------------------------------------------------

/**
 * CSS ajouté à la page : polices intégrées, variables du diaporama, zones, puis style.css.
 * @param {any} style @param {any} tokens @param {any} brand
 */
function styleCss(style, tokens, brand) {
  const fonts = fontStacks(style, brand);
  const vars = Object.entries(palette(style, tokens, brand)).map(([k, v]) => `  --ds-${k}: ${v};`);
  vars.push(`  --ds-font-heading: ${fonts.heading};`, `  --ds-font-body: ${fonts.body};`);
  const key = `${style.id}|${style.dir}`;
  let css = styleCssCache.get(key);
  if (css === undefined) {
    css = fs.readFileSync(path.join(style.dir, 'style.css'), 'utf8');
    styleCssCache.set(key, css);
  }
  return [...fontFaces(style, brand), `.kc-deck[data-kc-style] {\n${vars.join('\n')}\n}`, zonesCss(style), css].join('\n');
}

/**
 * Jetons du thème pour la page : mêmes couleurs, police de texte du style, aucune police distante.
 * @param {any} tokens @param {any} style
 */
function tokensFor(tokens, style) {
  const font = fontStacks(style, null).chart;
  const t = Object.assign({}, tokens, { fontFamily: font, fontMono: font });
  delete t.googleFontsUrl;
  return t;
}

/** Promesse (expression JS) tenue quand les polices intégrées sont prêtes, deux secondes au plus. */
const FONTS_READY =
  'Promise.race([Promise.allSettled(Array.from(document.fonts).map(function (f) { return f.load(); })), new Promise(function (r) { setTimeout(r, 2000); })])';

/**
 * Plancher des textes d'un graphique, en px effectifs à l'écran (chart.minFontPx de style.json,
 * décision 0010). @param {any} style @returns {number}
 */
function chartMinFontPx(style) {
  const v = style.chart && style.chart.minFontPx;
  if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) {
    throw new Error(`Style « ${style.id} » : chart.minFontPx absent ou invalide dans gabarits/_styles/${style.id}/style.json (taille minimale des textes des graphiques, en px à l'écran, par exemple « "chart": { "minFontPx": 24 } »)`);
  }
  return v;
}

/**
 * Script inclus avant la création des graphiques : police du style pour le thème, puis un greffon
 * Chart.js qui règle chaque graphique pour une diapositive (lecture immédiate, spec § 5). Les textes
 * des graphiques sous le plancher du style montent au plancher (taille dans le graphique = plancher
 * / zoom), les autres gardent leur taille.
 * @param {any} style @param {string} themeName
 */
function browserScript(style, themeName) {
  const font = JSON.stringify(fontStacks(style, null).chart);
  return `(function () {
    var FONT = ${font};
    var MIN = ${chartMinFontPx(style) / CHART_ZOOM};
    var T = window.KitChartsTheme && window.KitChartsTheme.THEMES && window.KitChartsTheme.THEMES[${JSON.stringify(themeName)}];
    if (T) { T.fontFamily = FONT; T.fontMono = FONT; T.googleFontsUrl = ''; }
    if (!window.Chart || !Chart.register) return;
    var fr = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 6 });
    var PLAIN = /^-?[\\d,]*\\.?\\d+$/;
    var numeric = Chart.Ticks && Chart.Ticks.formatters ? Chart.Ticks.formatters.numeric : null;
    function withFamily(font) {
      if (typeof font === 'function') return function (ctx) { return Object.assign({}, font(ctx), { family: FONT }); };
      return Object.assign({}, font, { family: FONT });
    }
    // Police du style et taille au moins MIN ; base : taille héritée quand la police n'en donne pas.
    function floored(font, base) {
      var size = font && typeof font.size === 'number' ? font.size : base;
      return Object.assign({}, font, { family: FONT, size: Math.max(size, MIN) });
    }
    function withFloor(font, base) {
      if (typeof font === 'function') return function (ctx) { return floored(font(ctx), base); };
      return floored(font, base);
    }
    function french(callback) {
      if (!callback || callback === numeric) return function (value) { return typeof value === 'number' ? fr.format(value) : value; };
      return function (value, index, ticks) {
        var out = callback.call(this, value, index, ticks);
        if (typeof value !== 'number') return out;
        if (typeof out === 'number' || (typeof out === 'string' && PLAIN.test(out))) return fr.format(value);
        return out;
      };
    }
    Chart.register({
      id: 'kcDeckNoAnimation',
      beforeInit: function (chart) {
        chart.options.animation = false;
        var cfg = chart.config;
        var o = cfg.options || {};
        o.animation = false;
        var base = o.font && typeof o.font.size === 'number' ? o.font.size : Chart.defaults.font.size;
        o.font = withFamily(o.font);
        var slide = chart.canvas && chart.canvas.closest ? chart.canvas.closest('[data-kc-slide]') : null;
        var hideAxisTitle = !!slide && slide.hasAttribute('data-kc-subtitle') && cfg.type !== 'scatter' && cfg.type !== 'bubble';
        var scales = o.scales || {};
        Object.keys(scales).forEach(function (id) {
          var sc = scales[id];
          if (!sc || typeof sc !== 'object') return;
          sc.ticks = sc.ticks || {};
          sc.ticks.font = withFloor(sc.ticks.font, base);
          if (sc.title) sc.title.font = withFloor(sc.title.font, base);
          if (sc.pointLabels) sc.pointLabels.font = withFloor(sc.pointLabels.font, base);
          if (sc.type === 'linear') sc.ticks.callback = french(sc.ticks.callback);
          if (sc.type === 'category') sc.grid = Object.assign({}, sc.grid, { display: false });
          if (hideAxisTitle && sc.title) sc.title.display = false;
        });
        var legend = o.plugins && o.plugins.legend;
        if (legend && legend.labels) legend.labels.font = withFloor(legend.labels.font, base);
        // Étiquettes de valeur : le greffon kitChartsDataLabels lit la config brute et ignore une police
        // en fonction ; il reçoit donc une police objet. Sans taille lisible, le plancher.
        var labels = o.plugins && o.plugins.datalabels;
        if (labels && typeof labels === 'object') labels.font = floored(typeof labels.font === 'function' ? null : labels.font, MIN);
        o.elements = o.elements || {};
        o.elements.bar = Object.assign({}, o.elements.bar, { borderRadius: 0 });
        ((cfg.data && cfg.data.datasets) || []).forEach(function (d) {
          if (d && (d.type === undefined ? cfg.type === 'bar' : d.type === 'bar')) d.borderRadius = 0;
        });
      },
      // Borne écrite, même après la création (échelle commune d'une comparaison, compile-chart.js) : avec le
      // plancher, le pas grandit et Chart.js ajouterait la borne hors pas (« 450 » collée à « 400 »).
      // L'axe garde sa borne, sans graduation dessus. Config brute : chart.options résout les défauts.
      beforeUpdate: function (chart) {
        var scales = (chart.config.options && chart.config.options.scales) || {};
        Object.keys(scales).forEach(function (id) {
          var sc = scales[id];
          if (!sc || typeof sc !== 'object' || (typeof sc.max !== 'number' && typeof sc.min !== 'number')) return;
          sc.ticks = sc.ticks || {};
          if (sc.ticks.includeBounds === undefined) sc.ticks.includeBounds = false;
        });
      }
    });
  })();`;
}

// --- Densité -----------------------------------------------------------------------------------------

/**
 * Densité d'une diapositive, de 1 (peu de texte, très grand) à 3 (beaucoup de texte, plus petit).
 * Écrite dans data-kc-density : le style y accroche ses trois paliers de taille.
 * @param {any} e diapositive du plan @param {string|null|undefined} subtitle
 * @returns {1|2|3}
 */
function densityOf(e, subtitle) {
  const len = (/** @type {any} */ s) => (typeof s === 'string' ? s.trim().length : 0);
  const level = (/** @type {number} */ v, /** @type {number} */ a, /** @type {number} */ b) => (v > b ? 3 : v > a ? 2 : 1);
  if (!e.structure) {
    const [t, c, s] = [len(e.title), len(e.comment), len(subtitle)];
    return /** @type {1|2|3} */ (Math.max(level(t, 55, 80), level(c, 110, 180), level(s, 60, 100), level(t + c + s, 230, 350)));
  }
  if (e.gabarit === 'couverture' || e.gabarit === 'intercalaire') return level(len(e.title), 30, 60);
  const items = [...(e.items || []), ...(e.actions || [])];
  const longest = Math.max(0, ...items.map(len));
  if (e.gabarit === 'sommaire') return /** @type {1|2|3} */ (Math.max(level(items.length, 4, 6), level(longest, 40, 70)));
  return level(longest, 50, 90);
}

module.exports = { loadStyles, styleIds, idsOfMode, isDarkStyle, defaultStyleId, stylesLine, palette, fontStacks, styleCss, tokensFor, browserScript, zoneFor, chartHeight, densityOf, FONTS_READY };
