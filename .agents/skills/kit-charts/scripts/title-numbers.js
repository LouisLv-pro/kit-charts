// @ts-check
/**
 * @file .agents/skills/kit-charts/scripts/title-numbers.js
 * @description Règle TITLE_NUMBER_UNVERIFIED (docs/specs/titre-chiffres.md) : un nombre écrit dans
 *   le titre doit venir d'un calcul simple sur formattedData. Avertissement seulement, et silence
 *   dans le doute (forme de données non comprise).
 */

'use strict';

const RULE_ID = 'TITLE_NUMBER_UNVERIFIED';
/** Au-delà, pas de calcul deux à deux dans une série (valeurs, sommes et parts seulement). */
const MAX_PAIRWISE = 60;
const MAX_CUMULATED = 10;

// Familles et templates dont formattedData est un tableau catégories × séries (ou un pont).
const FAMILIES = new Set(['00-kpi-card', '01-comparaison', '02-composition-part-to-whole', '05-evolution-temporelle']);
const BRIDGES = new Set(['waterfall-chart', 'waterfall-cumulative-line']);
const EXTRA_TEMPLATES = new Set([...BRIDGES, 'funnel-chart']);

const chars = (/** @type {number[]} */ ...codes) => codes.map(c => String.fromCharCode(c)).join('');
const NBSP = chars(0xa0);
const MINUS = new RegExp(`[${chars(0x2212, 0x2013)}]`, 'g');
const SPACES = new RegExp(`[${chars(0xa0, 0x202f, 0x2009)}]`, 'g');
const NUMBER = /(?<![\d.,])(?:\d{1,3}(?: \d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?)(?!\d)/g;
const RANK = /(?<![\p{L}\d])\d+(?:er|re|ère|ème|eme|nde|nd|de|e)(?![\p{L}\d])/giu;
const APPROX = /(?:près\s+d[e'’]|environ|presque|plus\s+d[e'’]|moins\s+d[e'’]|autour\s+d[e'’]|quelque|≈|~)\s*$/iu;
const PLACEHOLDER = ' § ';
const FACTORS = [1, 1000, 0.001];

/** @typedef {{name: string, v: number, count?: boolean, pct?: boolean, ratio?: boolean}} Derived */
/** @typedef {{raw: string, value: number, decimals: number, approx: boolean, pct: boolean}} Written */

/** @param {any} s */
const norm = s => String(s).replace(SPACES, ' ').replace(MINUS, '-');
/** @param {string} s */
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Libellé en mot entier, sans casse. @param {string} label @param {string} [flags] */
const wordRe = (label, flags = '') => new RegExp(`(?<![\\p{L}\\d])${escapeRe(norm(label).trim())}(?![\\p{L}\\d])`, `iu${flags}`);
/** @param {any[]} a */
const allNumbers = a => a.every(x => typeof x === 'number' && Number.isFinite(x));

/**
 * Nombres du titre, hors périodes, rangs et libellés chiffrés des données.
 * @param {string} title @param {RegExp} periodTokens @param {string[]} labels
 * @returns {Written[]}
 */
function readNumbers(title, periodTokens, labels) {
  let s = norm(title);
  for (const label of labels) {
    const l = norm(label).trim();
    if (!/\d/.test(l) || !/\p{L}/u.test(l)) continue;
    s = s.replace(wordRe(l, 'g'), PLACEHOLDER);
  }
  s = s.replace(periodTokens, PLACEHOLDER).replace(RANK, PLACEHOLDER);
  /** @type {Written[]} */
  const out = [];
  for (const m of s.matchAll(NUMBER)) {
    const compact = m[0].replace(/ /g, '').replace(',', '.');
    out.push({
      raw: m[0].replace(/ /g, NBSP),
      value: Number(compact),
      decimals: compact.includes('.') ? compact.split('.')[1].length : 0,
      approx: APPROX.test(s.slice(0, m.index)),
      pct: /^\s*%/.test(s.slice(Number(m.index) + m[0].length))
    });
  }
  return out;
}

/**
 * Valeurs que les données donnent (liste de la spec). Forme non comprise : null.
 * @param {any} fd @param {string} templateId
 * @returns {Derived[] | null}
 */
function derivedValues(fd, templateId) {
  /** @type {Derived[]} */
  const out = [];
  /** @param {string} name @param {number} v @param {{count?: boolean, pct?: boolean, ratio?: boolean}} [o] */
  const add = (name, v, o = {}) => {
    if (Number.isFinite(v)) out.push({ name, v, ...o });
  };

  if (typeof fd.value === 'number') {
    /** @type {any} */
    const h = fd.historical || {};
    /** @type {any} */
    const b = fd.budget || {};
    /** @type {[string, any][]} */
    const levels = [['valeur', fd.value], ['cible', fd.target], ['référence', fd.benchmark], ['historique', h.value], ['budget', b.value]];
    const base = levels.filter(([, v]) => typeof v === 'number');
    base.forEach(([n, v]) => add(n, v));
    for (let i = 0; i < base.length; i++) for (let j = i + 1; j < base.length; j++) add(`écart ${base[i][0]} − ${base[j][0]}`, base[i][1] - base[j][1]);
    // Variations fournies telles quelles (en % ou en écart).
    /** @type {[string, any, boolean][]} */
    const changes = [['variation', fd.delta, false], ['écart à l’historique', h.deltaAbs, false], ['évolution sur l’historique', h.deltaPct, true], ['écart au budget', b.deltaAbs, false], ['évolution sur le budget', b.deltaPct, true]];
    changes.forEach(([n, v, pct]) => typeof v === 'number' && add(n, v, { ratio: true, pct }));
    return out;
  }
  if (!Array.isArray(fd.labels) || !Array.isArray(fd.datasets) || !fd.datasets.length) return null;

  /** @type {{label: string, data: number[]}[]} */
  const series = [];
  for (const ds of fd.datasets) {
    if (!ds || !Array.isArray(ds.data) || ds.data.length !== fd.labels.length) return null;
    if (allNumbers(ds.data)) series.push({ label: String(ds.label || ''), data: ds.data });
    else if (BRIDGES.has(templateId) && ds.data.every(/** @param {any} p */ p => Array.isArray(p) && p.length === 2 && allNumbers(p))) {
      series.push({ label: 'variation', data: ds.data.map(/** @param {number[]} p */ p => p[1] - p[0]) });
      series.push({ label: 'niveau', data: ds.data.map(/** @param {number[]} p */ p => p[1]) });
    } else return null;
  }
  const L = fd.labels.map(String);
  const multi = series.length > 1;

  /** Écart, rapports et évolutions entre deux valeurs. @param {string} a @param {string} b @param {number} x @param {number} y @param {string} tag */
  const pair = (a, b, x, y, tag) => {
    add(`écart ${x >= y ? a : b} − ${x >= y ? b : a}${tag}`, Math.abs(x - y));
    if (y) add(`rapport ${a} / ${b}${tag}`, x / y, { ratio: true });
    if (x) add(`rapport ${b} / ${a}${tag}`, y / x, { ratio: true });
    if (x) add(`évolution de ${a} à ${b}${tag}`, ((y - x) / Math.abs(x)) * 100, { pct: true });
    if (y) add(`évolution de ${b} à ${a}${tag}`, ((x - y) / Math.abs(y)) * 100, { pct: true });
  };

  for (const { label, data: s } of series) {
    const tag = multi ? ` (${label})` : '';
    const sum = s.reduce((a, b) => a + b, 0);
    const sorted = [...s].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    s.forEach((v, i) => add(`${L[i]}${tag}`, v));
    add(`somme${tag}`, sum);
    add(`moyenne${tag}`, sum / s.length);
    add(`médiane${tag}`, sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2);
    add(`minimum${tag}`, sorted[0]);
    add(`maximum${tag}`, sorted[sorted.length - 1]);
    add(`étendue${tag}`, sorted[sorted.length - 1] - sorted[0]);
    if (s.length <= MAX_PAIRWISE) for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) pair(L[i], L[j], s[i], s[j], tag);
    else pair(L[0], L[s.length - 1], s[0], s[s.length - 1], tag); // série longue : première et dernière seulement
    if (sum) {
      s.forEach((v, i) => add(`part de ${L[i]}${tag}`, (v / sum) * 100, { pct: true }));
      let cum = 0;
      // Jusqu'aux 10 plus grandes : au-delà, les parts cumulées couvriraient presque tous les %.
      [...s].sort((a, b) => b - a).slice(0, MAX_CUMULATED).forEach((v, k) => {
        cum += v;
        if (k > 0) add(`part cumulée des ${k + 1} plus grandes${tag}`, (cum / sum) * 100, { pct: true });
      });
    }
    add(`nombre de valeurs positives${tag}`, s.filter(v => v > 0).length, { count: true });
    add(`nombre de valeurs négatives${tag}`, s.filter(v => v < 0).length, { count: true });
  }
  if (multi) {
    for (let a = 0; a < series.length; a++)
      for (let b = a + 1; b < series.length; b++) L.forEach((l, i) => pair(series[a].label, series[b].label, series[a].data[i], series[b].data[i], ` pour ${l}`));
    L.forEach((l, i) => add(`total ${l}`, series.reduce((x, s) => x + s.data[i], 0)));
  }
  add('nombre de catégories', L.length, { count: true });
  add('nombre de séries', fd.datasets.length, { count: true });
  return out;
}

/** Changement d'unité (k€, M€) : seulement pour une grandeur des données, pas un %, un rapport ou un compte. @param {Derived} d */
const factorsOf = d => (d.pct || d.ratio || d.count ? [1] : FACTORS);

/** Écart d'ordre de grandeur entre une valeur calculée et un nombre écrit. @param {Derived} d @param {number} n */
const distance = (d, n) => Math.min(...factorsOf(d).map(f => Math.abs(Math.log((Math.abs(d.v) * f || 1e-12) / (n || 1e-12)))));

/** Arrondi à la précision écrite, valeur absolue, facteur 1 000, marge de 5 % après « près de ». @param {Derived} d @param {Written} w */
function matches(d, w) {
  if (d.count && w.decimals) return false;
  const tol = w.approx ? 0.05 * w.value : 0.5 * 10 ** -w.decimals + 1e-9;
  return factorsOf(d).some(f => Math.abs(Math.abs(d.v) * f - w.value) <= tol);
}

/** Nombre écrit à la française (espace insécable, virgule). @param {number} v @param {number} decimals */
function fr(v, decimals) {
  const [int, dec] = Math.abs(v).toFixed(decimals).split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  return `${v < 0 ? '−' : ''}${grouped}${dec && Number(dec) ? ',' + dec.replace(/0+$/, '') : ''}`;
}

/** @param {Derived} d @param {Written} w */
function show(d, w) {
  const decimals = Number.isInteger(Math.round(d.v * 1e6) / 1e6) ? 0 : Math.max(w.decimals, Math.abs(d.v) < 1 ? 2 : 1);
  return `${d.name} = ${fr(d.v, decimals)}${d.pct ? ' %' : ''}`;
}

/**
 * Une ou deux valeurs calculées proches, avec leur nom : d'abord la plus proche parmi celles qui
 * nomment les libellés cités dans le titre, puis la plus proche de toutes (à moins d'un facteur 10).
 * Un « % » écrit cherche parmi les % ; sinon parmi les autres valeurs.
 * @param {Derived[]} values @param {Written} w @param {{re: RegExp, isCited: boolean}[]} labelRes
 */
function nearest(values, w, labelRes) {
  const kind = values.filter(d => !!d.pct === w.pct && (!d.count || !w.decimals));
  // Score : libellés cités que le nom reprend, moins les libellés non cités qu'il nomme.
  const score = (/** @type {Derived} */ d) => labelRes.reduce((n, { re, isCited }) => (re.test(d.name) ? n + (isCited ? 1 : -1) : n), 0);
  const pool = (kind.length ? kind : values).map(d => ({ d, gap: distance(d, w.value), hits: score(d) }));
  const byGap = [...pool].sort((a, b) => a.gap - b.gap);
  const first = [...pool].sort((a, b) => b.hits - a.hits || a.gap - b.gap)[0];
  const out = [show(first.d, w)];
  const second = byGap.find(x => x.d !== first.d && x.gap < Math.log(3) && fr(x.d.v, 1) !== fr(first.d.v, 1));
  if (second) out.push(show(second.d, w));
  return out;
}

/** @param {string[]} items */
const joinFr = items => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} et ${items[items.length - 1]}`);

/**
 * Avertissement TITLE_NUMBER_UNVERIFIED, ou null si le titre est juste ou non contrôlable.
 * @param {{title: any, formattedData: any, templateId: string, family: string | null, periodTokens: RegExp}} input
 */
function checkTitleNumbers({ title, formattedData, templateId, family, periodTokens }) {
  if (typeof title !== 'string' || !/\d/.test(title)) return null;
  if (!formattedData || typeof formattedData !== 'object' || Array.isArray(formattedData)) return null;
  if (!(family && FAMILIES.has(family)) && !EXTRA_TEMPLATES.has(templateId)) return null;
  const dsLabels = Array.isArray(formattedData.datasets) ? formattedData.datasets.map(/** @param {any} ds */ ds => ds && ds.label) : [];
  const labels = [...(Array.isArray(formattedData.labels) ? formattedData.labels : []), ...dsLabels].filter(l => typeof l === 'string');
  const written = readNumbers(title, periodTokens, labels);
  if (!written.length) return null;
  const values = derivedValues(formattedData, templateId);
  if (!values || !values.length) return null;
  const wrong = written.filter(w => !values.some(d => matches(d, w)));
  if (!wrong.length) return null;

  const labelRes = (Array.isArray(formattedData.labels) ? formattedData.labels : [])
    .filter(/** @param {any} l */ l => typeof l === 'string' && l.trim())
    .map(/** @param {string} l */ l => {
      const re = wordRe(l);
      return { re, isCited: re.test(norm(title)) };
    });
  const near = wrong.map(w => nearest(values, w, labelRes));
  const detail =
    wrong.length === 1
      ? `${near[0].length > 1 ? 'Les plus proches' : 'Le plus proche'} : ${near[0].join(', ')}.`
      : `Valeurs proches : ${wrong.map((w, i) => `pour ${w.raw}, ${near[i].join(', ')}`).join(' ; ')}.`;
  return {
    ruleId: RULE_ID,
    category: 'Message',
    severity: 'WARNING',
    message: `Le titre cite ${joinFr(wrong.map(w => w.raw))}, que les données ne donnent pas. ${detail}`,
    suggestion: `Recalculer le chiffre depuis les données, ou le retirer du titre, puis relancer avec le titre corrigé : kit-charts update <dossier> --title "…".`
  };
}

module.exports = { checkTitleNumbers, RULE_ID };
