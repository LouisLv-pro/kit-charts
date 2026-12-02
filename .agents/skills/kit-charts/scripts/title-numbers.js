// @ts-check
/**
 * @file .agents/skills/kit-charts/scripts/title-numbers.js
 * @description Règle TITLE_NUMBER_UNVERIFIED (docs/specs/titre-chiffres.md) : un nombre écrit dans
 *   le titre doit venir d'un calcul simple sur formattedData, de même nature (un « % » se compare
 *   à un pourcentage, des « points » à un écart). Avertissement seulement, et silence dans le doute
 *   (forme de données non comprise).
 */

'use strict';

const RULE_ID = 'TITLE_NUMBER_UNVERIFIED';
/** Au-delà, pas de calcul deux à deux dans une série (première et dernière valeur seulement). */
const MAX_PAIRWISE = 60;
const MAX_CUMULATED = 10;

// Familles et templates dont formattedData est un tableau catégories × séries (ou un pont).
const FAMILIES = new Set(['00-kpi-card', '01-comparaison', '02-composition-part-to-whole', '05-evolution-temporelle']);
const TEMPORAL = '05-evolution-temporelle';
const BRIDGES = new Set(['waterfall-chart', 'waterfall-cumulative-line']);
const EXTRA_TEMPLATES = new Set([...BRIDGES, 'funnel-chart']);

// Nature d'un nombre écrit : simple, suivi de « % », suivi de « points ».
const PLAIN = 1;
const PCT = 2;
const PTS = 4;
const ALL = PLAIN | PCT | PTS;
/** @type {Record<string, number>} */
const KIND_BIT = { plain: PLAIN, pct: PCT, pts: PTS };

const chars = (/** @type {number[]} */ ...codes) => codes.map(c => String.fromCharCode(c)).join('');
const NBSP = chars(0xa0);
const MINUS = new RegExp(`[${chars(0x2212, 0x2013)}]`, 'g');
const SPACES = new RegExp(`[${chars(0xa0, 0x202f, 0x2009)}]`, 'g');
// Nombre isolé : ni collé à une lettre ou à « / » (« 5G », « B2B », « 24h », « 7j/7 »), sauf une
// unité collée (« 1,2M€ », « 150k€ »).
const NUMBER = /(?<![\d.,/\p{L}])(?:\d{1,3}(?: \d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?)(?![.,]\d)(?=(?:[kKM]|Mds?|Mrds?)(?!\p{L})|[^\p{L}\d/]|$)/gu;
const RANK = /(?<![\p{L}\d])\d+(?:er|re|ère|ème|eme|nde|nd|de|e)(?![\p{L}\d])/giu;
const MONTHS = 'janvier|février|fevrier|mars|avril|mai|juin|juillet|août|aout|septembre|octobre|novembre|décembre|decembre';
const DATE = new RegExp(`(?<![\\p{L}\\d])\\d{1,2}\\s+(?:${MONTHS})(?![\\p{L}])`, 'giu');
const DURATION = /(?<![\p{L}\d])(?:en|sur|depuis|dans|pendant)\s+\d+\s*(?:jours?|j|semaines?|mois|ans?|années?|trimestres?|semestres?|heures?|h|minutes?|min)(?![\p{L}\d])/giu;
const TOP = /(?<![\p{L}\d])top\s*\d+/giu;
const TIMES = /(?<![\p{L}\d])[x×](?=\d)|(?<=\d)[x×](?![\p{L}\d])/gu; // « x3 », « 1,9x » : rapports
const APPROX = /(?:près\s+d[e'’]|environ|presque|plus\s+d[e'’]|moins\s+d[e'’]|autour\s+d[e'’]|quelque|≈|~|dépassen?t?|franchi(?:t|ssent)|au-delà\s+d[e'’])\s*(?:les\s+)?$/iu;
const PCT_AFTER = /^\s*%/;
const PTS_AFTER = /^\s*(?:points?|pts?)(?!\p{L})/iu;
const PCT_UNIT = /%|pour\s?cent|pourcentage/i;
// Montant (« 3 M€ », « 150 k€ », « 12 euros ») : jamais un dénombrement.
const MONEY_AFTER = /^\s*(?:[kKM]|Mds?|Mrds?)?\s*(?:€|\$|£|euros?|dollars?)(?!\p{L})/iu;
const ARTICLE = String.raw`^\s*(?:(?:le|la|les)\s+|l['’]\s*)?`;
const ARTICLE_RE = new RegExp(ARTICLE, 'iu');
const PLACEHOLDER = ' § ';
const FACTORS = [1, 1000, 0.001];
// Unité autre que le pourcentage, dite par le nom de la série ou le sous-titre (règle 7).
const MONEY_UNIT = /€|\$|£|(?<!\p{L})(?:euros?|dollars?)(?!\p{L})/iu;
// Série de référence : la base d'une évolution entre un réalisé et elle (resserrage 1).
const REFERENCE = /(?<!\p{L})(?:budgets?|objectifs?|cibles?|prévue?s?|prévisions?|plans?|références?|engagements?)(?!\p{L})/iu;
const YEAR = /(?:19|20)\d{2}/;
// Sous un sujet en tête, ces agrégats décrivent l'ensemble, pas le sujet (resserrage 3).
const WHOLE_AGGREGATES = new Set(['médiane', 'étendue', 'cumul']);
// Mots de liaison retirés d'une fin de libellé (règle 8) et des initiales d'un sigle (resserrage 5).
const LIAISON_TAIL = /^(?:de|d|du|des|le|la|l)$/i;
const LIAISON_ACRONYM = /^(?:de|d|du|des|le|la|les|l|et|en|à|a|au|aux|pour|par|sur)$/i;
// Nombres en lettres, lus seulement dans « N sur M » et « N fois » (resserrage 6).
/** @type {Record<string, number>} */
const NUM_WORD = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16, 'dix-sept': 17, 'dix-huit': 18, 'dix-neuf': 19, vingt: 20 };
const WORDS = Object.keys(NUM_WORD).sort((a, b) => b.length - a.length);
const BEFORE = String.raw`(?<![\p{L}\d.,]|\d )`;
const SMALL = String.raw`${BEFORE}(\d{1,2}|${WORDS.join('|')})(?![\p{L}\d]|[.,]\d| \d{3}(?!\d))`;
// Compilation paresseuse : N_SUR_M (~4 ms) et N_FOIS (~0,9 ms) ne sont compilés que si le titre contient « sur » / « fois ».
/** @type {RegExp | null} */
let nSurMRe = null;
function getNSurMRe() {
  if (!nSurMRe) nSurMRe = new RegExp(String.raw`${SMALL}((?:\s+[\p{L}'’-]+){0,3}?)\s+sur\s+${SMALL}`, 'giu');
  return nSurMRe;
}
/** @type {RegExp | null} */
let nFoisRe = null;
function getNFoisRe() {
  if (!nFoisRe) nFoisRe = new RegExp(String.raw`${BEFORE}(\d+(?:[.,]\d+)?|${WORDS.filter(w => !/^une?$/.test(w)).join('|')})\s+fois(?!\p{L})`, 'giu');
  return nFoisRe;
}
const UNIT_FIRST = /^\s+(?:points?|pts?)(?!\p{L})/iu;
const DURATION_AFTER = /^\s*(?:jours?|semaines?|mois|ans?|années?|trimestres?|semestres?|heures?|minutes?)(?!\p{L})/iu;
// Échelle écrite dans le titre : k, M, Md, Mrd devant une monnaie, ou en mots (règle 10).
const SCALE_AFTER = /^\s*(?:(?:(Mds?|Mrds?)|(k)|(M))\s*(?:€|\$|£|euros?|dollars?)|(milliards?)|(millions?)|(milliers?))(?!\p{L})/iu;

/**
 * Valeur calculée. `kinds` : natures de nombres écrits auxquelles elle se compare. `scalable` :
 * grandeur exprimable en k ou M (facteur 1 000). `tol` : incertitude propre au calcul. `refs` :
 * indices des libellés dont elle parle (aucun pour un agrégat : somme, moyenne, part cumulée).
 * `nature` : sorte de calcul (valeur, somme, moyenne, médiane, étendue, part, cumul, écart,
 * rapport, évolution, total, compte). `serie` : index de la série d'origine quand le calcul n'en
 * touche qu'une. `extreme` : écart, rapport ou évolution entre deux libellés d'une même série,
 * dont l'un est le plus grand ou le plus petit (absent hors de ces paires et dans le temps).
 * @typedef {{name: string | (() => string), v: number, kinds: number, scalable?: boolean, count?: boolean, tol?: number, refs?: number[], nature?: string, serie?: number, extreme?: boolean}} Derived
 */
/**
 * Nombre écrit. `kind` : « count » pour N et M de « N sur M », « ratio » pour N de « N fois ».
 * `frac` : la fraction N / M dont le nombre fait partie. `factors` : changements d'unité essayés.
 * @typedef {{raw: string, value: number, decimals: number, approx: boolean, money: boolean, kind: 'plain' | 'pct' | 'pts' | 'count' | 'ratio', factors: number[], frac?: {n: number, m: number}}} Written
 */

/** @param {any} s */
const norm = s => String(s).replace(SPACES, ' ').replace(MINUS, '-');
/** @param {string} s */
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Libellé en mot entier, sans casse. @param {string} label @param {string} [flags] */
const wordRe = (label, flags = '') => new RegExp(`(?<![\\p{L}\\d])${escapeRe(norm(label).trim())}(?![\\p{L}\\d])`, `iu${flags}`);
/** @param {any[]} a */
const allNumbers = a => a.every(x => typeof x === 'number' && Number.isFinite(x));
/** @param {number} v */
const decimalsOf = v => (String(v).split('.')[1] || '').length;

/** Échelle dite par un texte (« en k€ », « milliers », « M€ ») : 1e3, 1e6, 1e9, ou 0. @param {string} text */
function scaleOf(text) {
  const t = norm(text);
  if (/(?:Mds?|Mrds?)\s?€|(?<!\p{L})milliards?(?!\p{L})/iu.test(t)) return 1e9;
  if (/M\s?€|(?<!\p{L})millions?(?!\p{L})/iu.test(t)) return 1e6;
  if (/k\s?€|(?<!\p{L})milliers?(?!\p{L})/iu.test(t)) return 1e3;
  return 0;
}

/** Valeur d'un nombre écrit en chiffres (« 3,1 ») ou en lettres (« six »). @param {string} t */
const valueOfToken = t => (t.toLowerCase() in NUM_WORD ? NUM_WORD[t.toLowerCase()] : Number(t.replace(/ /g, '').replace(',', '.')));

/**
 * Nombres du titre, hors périodes, durées, dates, rangs, « top N » et libellés chiffrés des
 * données. Un nombre répété n'est lu qu'une fois. `dataScale` : échelle dite par les données
 * (0 si aucune) ; quand le titre en écrit une aussi, le facteur est fixé.
 * @param {string} title @param {RegExp} periodTokens @param {string[]} labels @param {number} dataScale
 * @returns {Written[]}
 */
function readNumbers(title, periodTokens, labels, dataScale) {
  let s = norm(title);
  let sLower = s.toLowerCase();
  for (const label of labels) {
    const l = norm(label).trim();
    if (!/\d/.test(l) || !/\p{L}/u.test(l)) continue;
    if (!sLower.includes(l.toLowerCase())) continue;
    const next = s.replace(wordRe(l, 'g'), PLACEHOLDER);
    if (next !== s) {
      s = next;
      sLower = s.toLowerCase();
    }
  }
  s = s.replace(periodTokens, PLACEHOLDER).replace(RANK, PLACEHOLDER).replace(DATE, PLACEHOLDER).replace(DURATION, PLACEHOLDER).replace(TOP, PLACEHOLDER).replace(TIMES, ' ');
  /** @type {Written[]} */
  const special = [];
  /** @param {string} raw @param {Written['kind']} kind @param {boolean} approx @param {Written['frac']} [frac] @returns {Written} */
  const token = (raw, kind, approx, frac) => {
    const compact = raw.replace(',', '.');
    return { raw: /\d/.test(raw) ? raw : raw.toLowerCase(), value: valueOfToken(raw), decimals: compact.includes('.') ? compact.split('.')[1].length : 0, approx, money: false, kind, factors: [1], frac };
  };
  sLower = s.toLowerCase();
  // « N fois » : N ne se compare qu'à un rapport.
  if (sLower.includes('fois')) {
    s = s.replace(getNFoisRe(), (m, n, offset, str) => {
      special.push(token(n, 'ratio', APPROX.test(str.slice(0, offset))));
      return PLACEHOLDER;
    });
    sLower = s.toLowerCase();
  }
  // « N … sur M », 1 ≤ N ≤ M, 2 ≤ M ≤ 20 : des dénombrements, ou une fraction.
  if (sLower.includes('sur')) {
    s = s.replace(getNSurMRe(), (m, n, between, mm, offset, str) => {
      const [a, b] = [valueOfToken(n), valueOfToken(mm)];
      const after = str.slice(offset + m.length);
      if (a < 1 || b < 2 || a > b || b > 20 || UNIT_FIRST.test(between) || DURATION_AFTER.test(after)) return m;
      const approx = APPROX.test(str.slice(0, offset));
      special.push(token(n, 'count', approx, { n: a, m: b }), token(mm, 'count', approx, { n: a, m: b }));
      return PLACEHOLDER;
    });
  }
  /** @type {Map<string, Written>} */
  const out = new Map();
  for (const m of s.matchAll(NUMBER)) {
    const compact = m[0].replace(/ /g, '').replace(',', '.');
    const after = s.slice(Number(m.index) + m[0].length);
    const kind = PCT_AFTER.test(after) ? 'pct' : PTS_AFTER.test(after) ? 'pts' : 'plain';
    const sc = after.match(SCALE_AFTER);
    const scale = !sc ? 0 : sc[1] || sc[4] ? 1e9 : sc[2] || sc[6] ? 1e3 : 1e6;
    const w = {
      raw: m[0].replace(/ /g, NBSP),
      value: Number(compact),
      decimals: compact.includes('.') ? compact.split('.')[1].length : 0,
      approx: APPROX.test(s.slice(0, m.index)),
      money: MONEY_AFTER.test(after),
      kind: /** @type {Written['kind']} */ (kind),
      factors: kind !== 'plain' ? [1] : dataScale && scale ? [dataScale / scale] : FACTORS
    };
    const key = `${kind}|${compact}|${w.approx}`;
    if (!out.has(key)) out.set(key, w);
  }
  return [...special, ...out.values()];
}

/**
 * Valeurs que les données donnent (liste de la spec). Forme non comprise : null.
 * `thresholds` : nombres du titre pris pour seuils, et moyenne citée ; `cited` : libellés nommés par le titre.
 * `filter` : pré-filtrage poussé dans les boucles pour éviter les paires O(N²) inutiles.
 * @param {any} fd @param {string} templateId @param {string | null} family @param {string} subtitle @param {RegExp} periodTokens @param {{values: number[], mean: boolean}} thresholds @param {number[]} cited
 * @param {{restrict: boolean, citedSet: Set<number>, noNamed: boolean, keep: number}} filter
 * @returns {Derived[] | null}
 */
function derivedValues(fd, templateId, family, subtitle, periodTokens, thresholds, cited, filter) {
  /** @type {Derived[]} */
  const out = [];
  /** @param {string | (() => string)} name @param {number} v @param {Omit<Derived, 'name' | 'v'>} o */
  const add = (name, v, o) => {
    if (Number.isFinite(v)) out.push({ name, v, ...o });
  };

  if (typeof fd.value === 'number') return kpiValues(fd, add) && out;
  if (!Array.isArray(fd.labels) || !Array.isArray(fd.datasets) || !fd.datasets.length) return null;

  /** @type {{label: string, data: number[], ds: number}[]} */
  const series = [];
  for (const [k, ds] of fd.datasets.entries()) {
    if (!ds || !Array.isArray(ds.data) || ds.data.length !== fd.labels.length) return null;
    if (allNumbers(ds.data)) series.push({ label: String(ds.label || ''), data: ds.data, ds: k });
    else if (BRIDGES.has(templateId) && ds.data.every(/** @param {any} p */ p => Array.isArray(p) && p.length === 2 && allNumbers(p))) {
      series.push({ label: 'variation', data: ds.data.map(/** @param {number[]} p */ p => p[1] - p[0]), ds: k });
      series.push({ label: 'niveau', data: ds.data.map(/** @param {number[]} p */ p => p[1]), ds: k });
    } else return null;
  }
  const L = fd.labels.map(String);
  const multi = series.length > 1;
  const temporal = family === TEMPORAL;
  const subtitleText = String(subtitle || '');
  const subtitlePct = PCT_UNIT.test(subtitleText);
  const subtitleMoney = MONEY_UNIT.test(subtitleText);
  /** @param {string} l */
  const yearOf = l => Number((l.match(YEAR) || [0])[0]);
  /** @param {string} l */
  const stemOf = l => norm(l).replace(periodTokens, '').replace(/\s+/g, ' ').trim();
  /** Libellé qui n'est qu'une période (« 2025 », « T1 »). @param {string} l */
  const isPeriod = l => l.trim() !== '' && stemOf(l) === '';
  /** Sens entre deux périodes : 1 si la première est l'ancienne, −1 sinon ; à égalité, l'ordre donné. @param {string} a @param {string} b */
  const timeDir = (a, b) => (yearOf(a) && yearOf(b) && yearOf(a) !== yearOf(b) ? (yearOf(a) < yearOf(b) ? 1 : -1) : 1);
  // Libellés qui ne diffèrent que par une période (« EBIT 2024 », « EBIT 2025 ») : même tronc.
  const stems = temporal
    ? []
    : L.map(l => {
        const st = stemOf(l);
        return st !== norm(l).trim() && /\p{L}/u.test(st) ? st.toLowerCase() : '';
      });
  /** Sens des évolutions entre deux libellés d'une série (i avant j). @param {number} i @param {number} j */
  const labelDir = (i, j) => (temporal ? 1 : stems[i] && stems[i] === stems[j] ? timeDir(L[i], L[j]) : 0);
  /** Sens entre deux séries (A avant B) : la référence est la base, sinon la plus ancienne période. @param {string} A @param {string} B */
  const seriesDir = (A, B) => (REFERENCE.test(A) !== REFERENCE.test(B) ? (REFERENCE.test(A) ? 1 : -1) : isPeriod(A) && isPeriod(B) ? timeDir(A, B) : 0);

  /**
   * Écart, rapports et évolutions entre deux valeurs. Entre deux pourcentages, l'écart se dit en
   * points, jamais en %. `dir` : 1, l'évolution va de a à b seulement ; −1, de b à a ; 0, les deux.
   * Les noms sont construits paresseusement (uniquement si un écart doit être affiché dans nearest()).
   * @param {string} a @param {string} b @param {number} x @param {number} y @param {string} tag @param {boolean} pct @param {Partial<Derived>} o @param {number} dir
   */
  const pair = (a, b, x, y, tag, pct, o, dir) => {
    add(() => `écart ${x >= y ? a : b} − ${x >= y ? b : a}${tag}`, Math.abs(x - y), { ...o, kinds: PLAIN | PTS, scalable: !pct, nature: 'écart' });
    if (y) add(() => `rapport ${a} / ${b}${tag}`, x / y, { ...o, kinds: PLAIN, nature: 'rapport' });
    if (x) add(() => `rapport ${b} / ${a}${tag}`, y / x, { ...o, kinds: PLAIN, nature: 'rapport' });
    if (x && dir >= 0) add(() => `évolution de ${a} à ${b}${tag}`, ((y - x) / Math.abs(x)) * 100, { ...o, kinds: PCT, nature: 'évolution' });
    if (y && dir <= 0) add(() => `évolution de ${b} à ${a}${tag}`, ((x - y) / Math.abs(y)) * 100, { ...o, kinds: PCT, nature: 'évolution' });
  };
  /** Paires comparées dans une série : pré-filtrées par `filter.restrict` et `filter.noNamed` pour éviter O(N²). @param {number[]} s @param {number} lo @param {number} hi */
  const pairsOf = (s, lo, hi) => {
    const n = s.length;
    if (n > MAX_PAIRWISE) return [[0, n - 1]];
    /** @type {number[][]} */
    const p = [];
    if (!temporal) {
      if (filter.restrict) {
        const idx = [...filter.citedSet].filter(i => i >= 0 && i < n).sort((a, b) => a - b);
        for (let a = 0; a < idx.length; a++) for (let b = a + 1; b < idx.length; b++) p.push([idx[a], idx[b]]);
        return p;
      }
      if (filter.noNamed) {
        for (let i = 0; i < n; i++) {
          const iExt = s[i] === lo || s[i] === hi;
          for (let j = i + 1; j < n; j++) {
            if (iExt || s[j] === lo || s[j] === hi) p.push([i, j]);
          }
        }
        return p;
      }
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) p.push([i, j]);
      return p;
    }
    for (let i = 0; i + 1 < n; i++) p.push([i, i + 1]);
    const loIdx = s.indexOf(lo);
    const hiIdx = s.indexOf(hi);
    for (const [i, j] of [[0, n - 1], [Math.min(loIdx, hiIdx), Math.max(loIdx, hiIdx)]]) if (j - i > 1 && !p.some(q => q[0] === i && q[1] === j)) p.push([i, j]);
    return p;
  };

  for (const { label, data: s, ds: serie } of series) {
    if (filter.keep >= 0 && serie !== filter.keep) continue;
    const tag = multi ? ` (${label})` : '';
    const pct = subtitlePct || PCT_UNIT.test(label);
    const raw = { kinds: pct ? ALL : PLAIN, scalable: !pct, serie };
    // Pourcentage non déclaré (règle 7) : sans unité dite et entre −100 et 100, le doute profite
    // au titre pour la valeur d'un libellé, la moyenne, la médiane, le minimum et le maximum.
    const doubt = !pct && !subtitleMoney && !MONEY_UNIT.test(label) && s.every(v => Math.abs(v) <= 100);
    const level = doubt ? { ...raw, kinds: PLAIN | PCT } : raw;
    const sum = s.reduce((a, b) => a + b, 0);
    const sorted = [...s].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const [lo, hi] = [sorted[0], sorted[sorted.length - 1]];
    s.forEach((v, i) => {
      if (filter.restrict && !filter.citedSet.has(i)) return;
      add(() => `${L[i]}${tag}`, v, { ...level, refs: [i], nature: 'valeur' });
    });
    add(`somme${tag}`, sum, { ...raw, nature: 'somme' });
    add(`moyenne${tag}`, sum / s.length, { ...level, nature: 'moyenne' });
    add(`médiane${tag}`, sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2, { ...level, nature: 'médiane' });
    // Minimum et maximum : la valeur d'un libellé, qui compte seulement si ce libellé compte.
    add(`minimum${tag}`, lo, { ...level, refs: [s.indexOf(lo)], nature: 'valeur' });
    add(`maximum${tag}`, hi, { ...level, refs: [s.indexOf(hi)], nature: 'valeur' });
    add(`étendue${tag}`, hi - lo, { kinds: PLAIN | PTS, scalable: !pct, serie, nature: 'étendue' });
    const pos = s.filter(v => v > 0);
    const neg = s.filter(v => v < 0);
    if (pos.length && neg.length) {
      add(`somme des valeurs positives${tag}`, pos.reduce((a, b) => a + b, 0), { ...raw, nature: 'somme' });
      add(`somme des valeurs négatives${tag}`, neg.reduce((a, b) => a + b, 0), { ...raw, nature: 'somme' });
    }
    for (const [i, j] of pairsOf(s, lo, hi)) {
      const extreme = temporal ? undefined : s[i] === lo || s[i] === hi || s[j] === lo || s[j] === hi;
      pair(L[i], L[j], s[i], s[j], tag, pct, { refs: [i, j], serie, extreme }, labelDir(i, j));
    }
    if (sum && !neg.length) {
      s.forEach((v, i) => {
        if (filter.restrict && !filter.citedSet.has(i)) return;
        add(() => `part de ${L[i]}${tag}`, (v / sum) * 100, { kinds: PCT, refs: [i], serie, nature: 'part' });
      });
      // Jusqu'aux 10 plus grandes ou plus petites : au-delà, les parts cumulées couvriraient presque tous les %.
      for (const [order, word] of /** @type {[number[], string][]} */ ([[[...sorted].reverse(), 'grandes'], [sorted, 'petites']])) {
        let cum = 0;
        order.slice(0, MAX_CUMULATED).forEach((v, k) => {
          cum += v;
          if (k > 0) add(() => `part cumulée des ${k + 1} plus ${word}${tag}`, (cum / sum) * 100, { kinds: PCT, serie, nature: 'cumul' });
        });
      }
    }
    const count = { kinds: PLAIN, count: true, serie, nature: 'compte' };
    add(`nombre de valeurs positives${tag}`, pos.length, count);
    add(`nombre de valeurs négatives${tag}`, neg.length, count);
    // Règle 6 : au-dessus et en dessous de la moyenne, et de chaque autre nombre du titre pris pour seuil.
    // La moyenne seulement quand le titre la cite : sinon tout N proche de M / 2 passerait.
    for (const [what, t] of [...(thresholds.mean ? [['la moyenne', sum / s.length]] : []), ...thresholds.values.map(x => [String(x), x])]) {
      add(`nombre de valeurs au-dessus de ${what}${tag}`, s.filter(v => v > Number(t)).length, count);
      add(`nombre de valeurs en dessous de ${what}${tag}`, s.filter(v => v < Number(t)).length, count);
    }
    // Règle 11 : deux libellés nommés ou plus, leur somme.
    if (cited.length >= 2) add(() => `somme de ${cited.map(i => L[i]).join(' et ')}${tag}`, cited.reduce((a, i) => a + s[i], 0), { ...raw, refs: cited, nature: 'somme' });
    if (temporal) {
      add(`nombre de hausses${tag}`, s.filter((v, i) => i > 0 && v > s[i - 1]).length, count);
      add(`nombre de baisses${tag}`, s.filter((v, i) => i > 0 && v < s[i - 1]).length, count);
    }
  }
  const count = { kinds: PLAIN, count: true, nature: 'compte' };
  if (multi) {
    for (let a = 0; a < series.length; a++)
      for (let b = a + 1; b < series.length; b++) {
        const A = series[a];
        const B = series[b];
        const pct = subtitlePct || PCT_UNIT.test(A.label) || PCT_UNIT.test(B.label);
        const dir = seriesDir(A.label, B.label);
        L.forEach((l, i) => {
          if (filter.restrict && !filter.citedSet.has(i)) return;
          pair(A.label, B.label, A.data[i], B.data[i], ` pour ${l}`, pct, { refs: [i] }, dir);
        });
        const total = (/** @type {number[]} */ d) => d.reduce((x, y) => x + y, 0);
        pair(`total ${A.label}`, `total ${B.label}`, total(A.data), total(B.data), '', pct, {}, dir);
        // Écart sans nom (règle 9) : entre deux séries, aussi l'écart entre leurs moyennes.
        pair(`moyenne ${A.label}`, `moyenne ${B.label}`, total(A.data) / L.length, total(B.data) / L.length, '', pct, {}, dir);
        add(() => `nombre de libellés où ${B.label} dépasse ${A.label}`, L.filter((_, i) => B.data[i] > A.data[i]).length, count);
        add(() => `nombre de libellés où ${A.label} dépasse ${B.label}`, L.filter((_, i) => A.data[i] > B.data[i]).length, count);
      }
    L.forEach((l, i) => {
      if (filter.restrict && !filter.citedSet.has(i)) return;
      add(() => `total ${l}`, series.reduce((x, s) => x + s.data[i], 0), { kinds: PLAIN, scalable: true, refs: [i], nature: 'total' });
    });
  }
  add('nombre de catégories', L.length, count);
  add('nombre de séries', fd.datasets.length, count);
  return out;
}

/**
 * Carte KPI : niveaux, écarts entre eux, valeur rapportée à chaque niveau, variation en % et
 * variation absolue qui s'en déduit.
 * @param {any} fd @param {(name: string, v: number, o: Omit<Derived, 'name' | 'v'>) => void} add
 */
function kpiValues(fd, add) {
  const pct = typeof fd.unit === 'string' && PCT_UNIT.test(fd.unit);
  const level = { kinds: pct ? PLAIN | PCT : PLAIN, scalable: !pct };
  const gap = { kinds: PLAIN | PTS, scalable: !pct };
  /** @type {any} */
  const h = fd.historical && typeof fd.historical === 'object' ? fd.historical : {};
  /** @type {any} */
  const b = fd.budget && typeof fd.budget === 'object' ? fd.budget : {};
  /** @type {[string, any][]} */
  const levels = [['valeur', fd.value], ['cible', fd.target], ['référence', fd.benchmark], ['historique', h.value], ['budget', b.value]];
  const base = /** @type {[string, number][]} */ (levels.filter(([, v]) => typeof v === 'number' && Number.isFinite(v)));
  base.forEach(([n, v]) => add(n, v, level));
  for (let i = 0; i < base.length; i++) for (let j = i + 1; j < base.length; j++) add(`écart ${base[i][0]} − ${base[j][0]}`, base[i][1] - base[j][1], gap);
  for (const [n, ref] of base.slice(1)) {
    if (!ref) continue;
    add(`valeur rapportée à ${n}`, (fd.value / ref) * 100, { kinds: PCT });
    add(`écart à ${n} en %`, ((fd.value - ref) / Math.abs(ref)) * 100, { kinds: PCT });
  }
  /** @type {[string, any, number][]} */
  const changes = [['variation', fd.delta, pct ? ALL : PCT], ['écart à l’historique', h.deltaAbs, gap.kinds], ['évolution sur l’historique', h.deltaPct, PCT], ['écart au budget', b.deltaAbs, gap.kinds], ['évolution sur le budget', b.deltaPct, PCT]];
  changes.forEach(([n, v, kinds]) => typeof v === 'number' && add(n, v, { kinds }));
  // Variation absolue : valeur moins valeur précédente (valeur / (1 + variation)). La variation
  // est arrondie : l'incertitude qui en découle est gardée dans `tol`.
  if (!pct && typeof fd.delta === 'number' && fd.delta > -100) {
    const x = 1 + fd.delta / 100;
    const tol = (Math.abs(fd.value) * (0.5 * 10 ** -decimalsOf(fd.delta))) / 100 / (x * x);
    add('variation absolue', fd.value - fd.value / x, { kinds: PLAIN | PTS, scalable: true, tol });
  }
  return true;
}

/** Facteurs essayés : k et M seulement pour une grandeur et un nombre écrit simple. @param {Derived} d @param {Written} w */
const factorsOf = (d, w) => (d.scalable ? w.factors : [1]);

/**
 * Même nature : un dénombrement n'a ni décimale ni unité monétaire ; N et M de « N sur M » ne se
 * comparent qu'à un dénombrement, N de « N fois » qu'à un rapport ; un rapport n'est pas un montant.
 * @param {Derived} d @param {Written} w
 */
function sameKind(d, w) {
  if (w.kind === 'count') return Boolean(d.count);
  if (w.kind === 'ratio') return d.nature === 'rapport';
  if (d.nature === 'rapport' && w.money) return false;
  return Boolean(d.kinds & KIND_BIT[w.kind]) && !(d.count && (w.decimals || w.money));
}

/** Arrondi à la précision écrite, valeur absolue, facteur 1 000, marge de 5 % après « près de ». @param {Derived} d @param {Written} w */
function matches(d, w) {
  if (!sameKind(d, w)) return false;
  const tol = (w.approx ? 0.05 * w.value : 0.5 * 10 ** -w.decimals + 1e-9) + (d.tol || 0);
  return factorsOf(d, w).some(f => Math.abs(Math.abs(d.v) * f - w.value) <= tol);
}

/** Écart d'ordre de grandeur et meilleur facteur. @param {Derived} d @param {Written} w */
function closeness(d, w) {
  let gap = Infinity;
  let factor = 1;
  for (const f of factorsOf(d, w)) {
    const g = Math.abs(Math.log((Math.abs(d.v) * f || 1e-12) / (w.value || 1e-12)));
    if (g < gap) [gap, factor] = [g, f];
  }
  return { d, gap, factor };
}

/** Nombre écrit à la française (espace insécable, virgule). @param {number} v @param {number} decimals */
function fr(v, decimals) {
  const [int, dec] = Math.abs(v).toFixed(decimals).split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  return `${v < 0 ? '−' : ''}${grouped}${dec && Number(dec) ? ',' + dec.replace(/0+$/, '') : ''}`;
}

/**
 * Valeur calculée à la précision du titre, dans l'unité des données.
 * @param {{d: Derived, factor: number}} x @param {Written} w
 */
function show({ d, factor }, w) {
  let decimals = d.count ? 0 : w.kind === 'ratio' ? Math.max(2, w.decimals) : Math.max(0, w.decimals + Math.round(Math.log10(factor)));
  if (d.v && Number(Math.abs(d.v).toFixed(decimals)) === 0) decimals = 2;
  const num = fr(d.v, decimals);
  const label = typeof d.name === 'function' ? d.name() : d.name;
  return { num, text: `${label} = ${num}${w.kind === 'pct' ? ' %' : ''}` };
}

/**
 * Une ou deux valeurs calculées proches, avec leur nom : la plus proche, puis la suivante (à moins
 * d'un facteur 3) si elle s'affiche autrement. Seules les valeurs de même nature sont cherchées.
 * @param {Derived[]} values @param {Written} w
 */
function nearest(values, w) {
  const kind = values.filter(d => sameKind(d, w));
  // Faute de valeur de même nature : un dénombrement n'est proposé qu'à un nombre simple.
  const other = values.filter(d => !d.count || w.kind === 'plain');
  const pool = (kind.length ? kind : other.length ? other : values).map(d => closeness(d, w));
  let best = pool[0];
  for (const x of pool) if (x.gap < best.gap) best = x;
  const first = show(best, w);
  const out = [first.text];
  const next = pool.filter(x => x !== best && x.gap < Math.log(3)).sort((a, b) => a.gap - b.gap);
  for (const x of next) {
    const s = show(x, w);
    if (s.num !== first.num) {
      out.push(s.text);
      break;
    }
  }
  return out;
}

/**
 * Libellés que le titre nomme : chacun en mot entier, ou un groupe par son début commun quand
 * plusieurs libellés ne diffèrent que par une période. `head` : nommé en tête, après l'article.
 * @param {string} t titre normalisé @param {any[]} labels @param {RegExp} periodTokens
 * @returns {{indices: number[], head: boolean}[]}
 */
function namedLabels(t, labels, periodTokens) {
  /** @type {Map<string, {name: string, indices: number[], head?: boolean}>} */
  const things = new Map();
  /** @type {Map<string, {name: string, indices: number[]}>} */
  const stems = new Map();
  const tLower = t.toLowerCase();
  let rest = t;
  let restLower = tLower;
  labels.forEach((l, i) => {
    if (typeof l !== 'string' || l.trim() === '') return;
    const name = norm(l).trim();
    const nameLower = name.toLowerCase();
    if (tLower.includes(nameLower) && wordRe(name).test(t)) {
      things.set(`l${i}`, { name, indices: [i] });
      rest = rest.replace(wordRe(name, 'g'), PLACEHOLDER);
      restLower = rest.toLowerCase();
    }
    const stem = name.replace(periodTokens, '').replace(/\s+/g, ' ').trim();
    if (stem === name || !/\p{L}/u.test(stem)) return;
    const key = stem.toLowerCase();
    if (!stems.has(key)) stems.set(key, { name: stem, indices: [] });
    /** @type {{indices: number[]}} */ (stems.get(key)).indices.push(i);
  });
  for (const [key, g] of stems) {
    if (g.indices.length >= 2 && restLower.includes(g.name.toLowerCase()) && wordRe(g.name).test(rest)) {
      things.set(`g${key}`, g);
    }
  }

  const names = labels.map(l => (typeof l === 'string' ? norm(l).trim() : ''));
  const words = names.map(n => n.split(/\s+/));
  // Règle 8 : quand tous les libellés commencent par le même mot (« Usine de Cholet »), la fin du
  // libellé le nomme, mots de liaison retirés, si elle a trois caractères dont une lettre et n'en désigne qu'un.
  const first = (words[0] && words[0][0].toLowerCase()) || '';
  if (names.length >= 2 && words.every((w, i) => names[i] && w.length >= 2 && w[0].toLowerCase() === first)) {
    const tails = words.map(w => {
      const end = w.slice(1);
      while (end.length > 1 && LIAISON_TAIL.test(end[0])) end.shift();
      return end.join(' ');
    });
    tails.forEach((tail, i) => {
      const tailLower = tail.toLowerCase();
      if (things.has(`l${i}`) || tail.length < 3 || !restLower.includes(tailLower)) return;
      const unique = tails.filter(x => x.toLowerCase() === tailLower).length === 1;
      if (unique && /\p{L}/u.test(tail) && wordRe(tail).test(rest)) things.set(`l${i}`, { name: tail, indices: [i] });
    });
  }
  // Resserrage 5 : sujet abrégé en tête, par les premiers mots d'un seul libellé (deux au moins)
  // ou par le sigle de ses initiales (« Les SI » pour « Systèmes d information »).
  const lead = t.replace(ARTICLE_RE, '');
  const leadLower = lead.toLowerCase();
  /** @param {string} name */
  const isAtHead = name =>
    leadLower.startsWith(name.toLowerCase()) && new RegExp(`${ARTICLE}${escapeRe(name)}(?![\\p{L}\\d])`, 'iu').test(t);

  let headFound = false;
  for (const entry of things.values()) {
    entry.head = isAtHead(entry.name);
    if (entry.head) headFound = true;
  }
  if (!headFound) {
    /** @param {number} i @param {number} k */
    const prefix = (i, k) => words[i].slice(0, k).join(' ').toLowerCase();
    const short = names.flatMap((_, i) => {
      for (let k = words[i].length - 1; k >= 2; k--) {
        const p = prefix(i, k);
        if (
          leadLower.startsWith(p) &&
          new RegExp(`^${escapeRe(p)}(?![\\p{L}\\d])`, 'iu').test(lead) &&
          names.filter((_, j) => words[j].length >= k && prefix(j, k) === p).length === 1
        ) {
          return [{ name: words[i].slice(0, k).join(' '), indices: [i], head: true }];
        }
      }
      return [];
    });
    const sigle = (lead.match(/^\p{Lu}{2,5}(?![\p{L}\d])/u) || [''])[0];
    /** @param {string} n */
    const initials = n => n.normalize('NFD').replace(/\p{M}/gu, '').split(/[\s'’-]+/).filter(x => x && !LIAISON_ACRONYM.test(x)).map(x => x[0].toUpperCase()).join('');
    const bySigle = sigle ? names.flatMap((n, i) => (n && initials(n) === sigle ? [i] : [])) : [];
    if (short.length === 1) things.set(`l${short[0].indices[0]}`, short[0]);
    else if (bySigle.length === 1) things.set(`l${bySigle[0]}`, { name: sigle, indices: bySigle, head: isAtHead(sigle) });
  }
  return [...things.values()].map(({ name, indices, head }) => ({
    indices,
    head: head !== undefined ? head : isAtHead(name)
  }));
}

/** @param {string[]} items */
const joinFr = items => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} et ${items[items.length - 1]}`);

const JUSTIFY = 'ou justifier ce chiffre dans le rapport s’il vient d’ailleurs (objectif, date)';

/**
 * Avertissement TITLE_NUMBER_UNVERIFIED, ou null si le titre est juste ou non contrôlable.
 * `deckSuggestion` : correctif repris par le diaporama, où le titre se corrige dans deck.json.
 * @param {{title: any, subtitle?: any, formattedData: any, templateId: string, family: string | null, periodTokens: RegExp}} input
 */
function checkTitleNumbers({ title, subtitle, formattedData, templateId, family, periodTokens }) {
  // Sans chiffre, seuls « N sur M » et « N fois » en lettres peuvent porter un nombre.
  if (typeof title !== 'string' || !(/\d/.test(title) || /(?<!\p{L})(?:sur|fois)(?!\p{L})/iu.test(title))) return null;
  if (!formattedData || typeof formattedData !== 'object' || Array.isArray(formattedData)) return null;
  if (!(family && FAMILIES.has(family)) && !EXTRA_TEMPLATES.has(templateId)) return null;
  const dsLabels = Array.isArray(formattedData.datasets) ? formattedData.datasets.map(/** @param {any} ds */ ds => ds && ds.label) : [];
  const labels = [...(Array.isArray(formattedData.labels) ? formattedData.labels : []), ...dsLabels].filter(l => typeof l === 'string');
  const sub = typeof subtitle === 'string' ? subtitle : '';
  const dataScale = scaleOf(sub) || dsLabels.map(/** @param {any} l */ l => (typeof l === 'string' ? scaleOf(l) : 0)).find(Boolean) || 0;
  const written = readNumbers(title, periodTokens, labels, dataScale);
  if (!written.length) return null;
  // Titre qui compare des libellés nommés (« Alpha vend 2 fois plus que Zeta »), ou qui commence
  // par un libellé (« Lille gagne 16 points ») : seules comptent les valeurs qui ne parlent que de
  // ces libellés, et les agrégats. Un seul libellé nommé ailleurs qu'en tête ne restreint rien
  // (« Le réseau gagne 12 points grâce à Lille »). Des libellés qui ne diffèrent que par une
  // période (« EBIT 2024 », « EBIT 2025 ») sont nommés ensemble par leur début (« l'EBIT »).
  const t = norm(title);
  const tLower = t.toLowerCase();
  const named = namedLabels(t, Array.isArray(formattedData.labels) ? formattedData.labels : [], periodTokens);
  const subject = named.length === 1 && named[0].head;
  const restrict = named.length >= 2 || subject;
  const cited = new Set(named.flatMap(x => x.indices));
  // Série nommée seule (« en 2025 », « le réalisé ») : les calculs d'une autre série seule sont écartés.
  const namedSeries =
    dsLabels.length > 1
      ? dsLabels.flatMap(/** @param {any} l @param {number} k */ (l, k) => {
          if (typeof l !== 'string') return [];
          const trimmed = norm(l).trim();
          return trimmed && tLower.includes(trimmed.toLowerCase()) && wordRe(trimmed).test(t) ? [k] : [];
        })
      : [];
  // Une série de référence nommée seule (« son budget ») ne restreint rien (règle 4).
  const keep = namedSeries.length === 1 && !REFERENCE.test(dsLabels[namedSeries[0]]) ? namedSeries[0] : -1;
  // Seuils : les autres nombres écrits, hors « N sur M » et « N fois ».
  const thresholds = { values: [...new Set(written.filter(w => w.kind !== 'count' && w.kind !== 'ratio').map(w => w.value))], mean: /(?<!\p{L})moyen(?:ne)?s?(?!\p{L})/iu.test(t) };
  const all = derivedValues(
    formattedData,
    templateId,
    family,
    sub,
    periodTokens,
    thresholds,
    named.length >= 2 ? [...cited] : [],
    { restrict, citedSet: cited, noNamed: named.length === 0, keep }
  );
  if (!all || !all.length) return null;
  const values = all.filter(
    d =>
      !(restrict && d.refs && !d.refs.every(i => cited.has(i))) &&
      !(subject && d.nature && WHOLE_AGGREGATES.has(d.nature)) &&
      !(keep >= 0 && d.serie !== undefined && d.serie !== keep) &&
      // Écart sans nom (règle 9) : entre deux libellés d'une série, l'un doit être le plus grand ou le plus petit.
      !(named.length === 0 && d.extreme === false)
  );
  /** Fraction « N sur M » que la part d'un libellé donne (« une vente sur 8 » pour 12,2 %). @param {Written} w */
  const fraction = w => Boolean(w.frac) && values.some(d => d.nature === 'part' && d.v > 0 && Math.abs((Number(w.frac?.n) * 100) / d.v - Number(w.frac?.m)) <= (w.approx ? 0.05 * Number(w.frac?.m) : 0.5 + 1e-9));
  const wrong = written.filter(w => !fraction(w) && !values.some(d => matches(d, w)));
  if (!wrong.length) return null;

  const near = wrong.map(w => nearest(values, w));
  const detail =
    wrong.length === 1
      ? `${near[0].length > 1 ? 'Les plus proches' : 'Le plus proche'} : ${near[0].join(', ')}.`
      : `Valeurs proches : ${wrong.map((w, i) => `pour ${w.raw}, ${near[i].join(', ')}`).join(' ; ')}.`;
  return {
    ruleId: RULE_ID,
    category: 'Message',
    severity: 'WARNING',
    message: `Le titre cite ${joinFr(wrong.map(w => w.raw))}, que les données ne donnent pas. ${detail}`,
    suggestion: `Recalculer le chiffre depuis les données, ou le retirer du titre, puis relancer avec le titre corrigé : kit-charts update <dossier> --title "…" ; ${JUSTIFY}.`,
    deckSuggestion: `Corriger le titre de la diapositive dans deck.json (chiffre recalculé depuis les données, ou retiré), puis relancer kit-charts deck ; ${JUSTIFY}.`
  };
}

module.exports = { checkTitleNumbers, RULE_ID };
