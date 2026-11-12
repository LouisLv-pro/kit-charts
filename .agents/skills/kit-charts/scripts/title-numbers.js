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
const PLACEHOLDER = ' § ';
const FACTORS = [1, 1000, 0.001];

/**
 * Valeur calculée. `kinds` : natures de nombres écrits auxquelles elle se compare. `scalable` :
 * grandeur exprimable en k ou M (facteur 1 000). `tol` : incertitude propre au calcul. `refs` :
 * indices des libellés dont elle parle (aucun pour un agrégat : somme, moyenne, part cumulée).
 * @typedef {{name: string, v: number, kinds: number, scalable?: boolean, count?: boolean, tol?: number, refs?: number[]}} Derived
 */
/** @typedef {{raw: string, value: number, decimals: number, approx: boolean, money: boolean, kind: 'plain' | 'pct' | 'pts'}} Written */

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

/**
 * Nombres du titre, hors périodes, durées, dates, rangs, « top N » et libellés chiffrés des
 * données. Un nombre répété n'est lu qu'une fois.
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
  s = s.replace(periodTokens, PLACEHOLDER).replace(RANK, PLACEHOLDER).replace(DATE, PLACEHOLDER).replace(DURATION, PLACEHOLDER).replace(TOP, PLACEHOLDER).replace(TIMES, ' ');
  /** @type {Map<string, Written>} */
  const out = new Map();
  for (const m of s.matchAll(NUMBER)) {
    const compact = m[0].replace(/ /g, '').replace(',', '.');
    const after = s.slice(Number(m.index) + m[0].length);
    const kind = PCT_AFTER.test(after) ? 'pct' : PTS_AFTER.test(after) ? 'pts' : 'plain';
    const w = {
      raw: m[0].replace(/ /g, NBSP),
      value: Number(compact),
      decimals: compact.includes('.') ? compact.split('.')[1].length : 0,
      approx: APPROX.test(s.slice(0, m.index)),
      money: MONEY_AFTER.test(after),
      kind: /** @type {Written['kind']} */ (kind)
    };
    const key = `${kind}|${compact}|${w.approx}`;
    if (!out.has(key)) out.set(key, w);
  }
  return [...out.values()];
}

/**
 * Valeurs que les données donnent (liste de la spec). Forme non comprise : null.
 * @param {any} fd @param {string} templateId @param {string | null} family @param {string} subtitle
 * @returns {Derived[] | null}
 */
function derivedValues(fd, templateId, family, subtitle) {
  /** @type {Derived[]} */
  const out = [];
  /** @param {string} name @param {number} v @param {Omit<Derived, 'name' | 'v'>} o */
  const add = (name, v, o) => {
    if (Number.isFinite(v)) out.push({ name, v, ...o });
  };

  if (typeof fd.value === 'number') return kpiValues(fd, add) && out;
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
  const temporal = family === TEMPORAL;
  const subtitlePct = PCT_UNIT.test(String(subtitle || ''));

  /**
   * Écart, rapports et évolutions entre deux valeurs. Entre deux pourcentages, l'écart se dit en
   * points, jamais en %. Dans le temps, l'évolution va de la plus ancienne à la plus récente.
   * @param {string} a @param {string} b @param {number} x @param {number} y @param {string} tag @param {boolean} pct @param {number[]} [refs]
   */
  const pair = (a, b, x, y, tag, pct, refs) => {
    add(`écart ${x >= y ? a : b} − ${x >= y ? b : a}${tag}`, Math.abs(x - y), { kinds: PLAIN | PTS, scalable: !pct, refs });
    if (y) add(`rapport ${a} / ${b}${tag}`, x / y, { kinds: PLAIN, refs });
    if (x) add(`rapport ${b} / ${a}${tag}`, y / x, { kinds: PLAIN, refs });
    if (x) add(`évolution de ${a} à ${b}${tag}`, ((y - x) / Math.abs(x)) * 100, { kinds: PCT, refs });
    if (y && !(temporal && refs && refs.length === 2)) add(`évolution de ${b} à ${a}${tag}`, ((x - y) / Math.abs(y)) * 100, { kinds: PCT, refs });
  };
  /** Paires comparées dans une série : toutes, ou pour une série temporelle les mois qui se suivent, première et dernière, minimum et maximum. @param {number[]} s */
  const pairsOf = s => {
    const n = s.length;
    if (n > MAX_PAIRWISE) return [[0, n - 1]];
    /** @type {number[][]} */
    const p = [];
    if (!temporal) {
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) p.push([i, j]);
      return p;
    }
    for (let i = 0; i + 1 < n; i++) p.push([i, i + 1]);
    const lo = s.indexOf(Math.min(...s));
    const hi = s.indexOf(Math.max(...s));
    for (const [i, j] of [[0, n - 1], [Math.min(lo, hi), Math.max(lo, hi)]]) if (j - i > 1 && !p.some(q => q[0] === i && q[1] === j)) p.push([i, j]);
    return p;
  };

  for (const { label, data: s } of series) {
    const tag = multi ? ` (${label})` : '';
    const pct = subtitlePct || PCT_UNIT.test(label);
    const raw = { kinds: pct ? ALL : PLAIN, scalable: !pct };
    const sum = s.reduce((a, b) => a + b, 0);
    const sorted = [...s].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    s.forEach((v, i) => add(`${L[i]}${tag}`, v, { ...raw, refs: [i] }));
    add(`somme${tag}`, sum, raw);
    add(`moyenne${tag}`, sum / s.length, raw);
    add(`médiane${tag}`, sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2, raw);
    // Minimum et maximum : la valeur d'un libellé, qui compte seulement si ce libellé compte.
    add(`minimum${tag}`, sorted[0], { ...raw, refs: [s.indexOf(sorted[0])] });
    add(`maximum${tag}`, sorted[sorted.length - 1], { ...raw, refs: [s.indexOf(sorted[sorted.length - 1])] });
    add(`étendue${tag}`, sorted[sorted.length - 1] - sorted[0], { kinds: PLAIN | PTS, scalable: !pct });
    const pos = s.filter(v => v > 0);
    const neg = s.filter(v => v < 0);
    if (pos.length && neg.length) {
      add(`somme des valeurs positives${tag}`, pos.reduce((a, b) => a + b, 0), raw);
      add(`somme des valeurs négatives${tag}`, neg.reduce((a, b) => a + b, 0), raw);
    }
    for (const [i, j] of pairsOf(s)) pair(L[i], L[j], s[i], s[j], tag, pct, [i, j]);
    if (sum && !neg.length) {
      s.forEach((v, i) => add(`part de ${L[i]}${tag}`, (v / sum) * 100, { kinds: PCT, refs: [i] }));
      // Jusqu'aux 10 plus grandes ou plus petites : au-delà, les parts cumulées couvriraient presque tous les %.
      for (const [order, word] of /** @type {[number[], string][]} */ ([[[...sorted].reverse(), 'grandes'], [sorted, 'petites']])) {
        let cum = 0;
        order.slice(0, MAX_CUMULATED).forEach((v, k) => {
          cum += v;
          if (k > 0) add(`part cumulée des ${k + 1} plus ${word}${tag}`, (cum / sum) * 100, { kinds: PCT });
        });
      }
    }
    add(`nombre de valeurs positives${tag}`, pos.length, { kinds: PLAIN, count: true });
    add(`nombre de valeurs négatives${tag}`, neg.length, { kinds: PLAIN, count: true });
    if (temporal) {
      add(`nombre de hausses${tag}`, s.filter((v, i) => i > 0 && v > s[i - 1]).length, { kinds: PLAIN, count: true });
      add(`nombre de baisses${tag}`, s.filter((v, i) => i > 0 && v < s[i - 1]).length, { kinds: PLAIN, count: true });
    }
  }
  if (multi) {
    for (let a = 0; a < series.length; a++)
      for (let b = a + 1; b < series.length; b++) {
        const A = series[a];
        const B = series[b];
        const pct = subtitlePct || PCT_UNIT.test(A.label) || PCT_UNIT.test(B.label);
        L.forEach((l, i) => pair(A.label, B.label, A.data[i], B.data[i], ` pour ${l}`, pct, [i]));
        const total = (/** @type {number[]} */ d) => d.reduce((x, y) => x + y, 0);
        pair(`total ${A.label}`, `total ${B.label}`, total(A.data), total(B.data), '', pct);
        add(`nombre de libellés où ${B.label} dépasse ${A.label}`, L.filter((_, i) => B.data[i] > A.data[i]).length, { kinds: PLAIN, count: true });
        add(`nombre de libellés où ${A.label} dépasse ${B.label}`, L.filter((_, i) => A.data[i] > B.data[i]).length, { kinds: PLAIN, count: true });
      }
    L.forEach((l, i) => add(`total ${l}`, series.reduce((x, s) => x + s.data[i], 0), { kinds: PLAIN, scalable: true, refs: [i] }));
  }
  add('nombre de catégories', L.length, { kinds: PLAIN, count: true });
  add('nombre de séries', fd.datasets.length, { kinds: PLAIN, count: true });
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
const factorsOf = (d, w) => (d.scalable && w.kind === 'plain' ? FACTORS : [1]);

/** Même nature : un dénombrement n'a ni décimale ni unité monétaire. @param {Derived} d @param {Written} w */
const sameKind = (d, w) => Boolean(d.kinds & KIND_BIT[w.kind]) && !(d.count && (w.decimals || w.money));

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
  let decimals = d.count ? 0 : Math.max(0, w.decimals + Math.round(Math.log10(factor)));
  if (d.v && Number(Math.abs(d.v).toFixed(decimals)) === 0) decimals = 2;
  const num = fr(d.v, decimals);
  return { num, text: `${d.name} = ${num}${w.kind === 'pct' ? ' %' : ''}` };
}

/**
 * Une ou deux valeurs calculées proches, avec leur nom : la plus proche, puis la suivante (à moins
 * d'un facteur 3) si elle s'affiche autrement. Seules les valeurs de même nature sont cherchées.
 * @param {Derived[]} values @param {Written} w
 */
function nearest(values, w) {
  const kind = values.filter(d => sameKind(d, w));
  const pool = (kind.length ? kind : values).map(d => closeness(d, w));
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
  /** @type {Map<string, {name: string, indices: number[]}>} */
  const things = new Map();
  /** @type {Map<string, {name: string, indices: number[]}>} */
  const stems = new Map();
  let rest = t;
  labels.forEach((l, i) => {
    if (typeof l !== 'string' || l.trim() === '') return;
    const name = norm(l).trim();
    if (wordRe(name).test(t)) {
      things.set(`l${i}`, { name, indices: [i] });
      rest = rest.replace(wordRe(name, 'g'), PLACEHOLDER);
    }
    const stem = name.replace(periodTokens, '').replace(/\s+/g, ' ').trim();
    if (stem === name || !/\p{L}/u.test(stem)) return;
    const key = stem.toLowerCase();
    if (!stems.has(key)) stems.set(key, { name: stem, indices: [] });
    /** @type {{indices: number[]}} */ (stems.get(key)).indices.push(i);
  });
  for (const [key, g] of stems) if (g.indices.length >= 2 && wordRe(g.name).test(rest)) things.set(`g${key}`, g);
  return [...things.values()].map(({ name, indices }) => ({
    indices,
    head: new RegExp(`${ARTICLE}${escapeRe(name)}(?![\\p{L}\\d])`, 'iu').test(t)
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
  if (typeof title !== 'string' || !/\d/.test(title)) return null;
  if (!formattedData || typeof formattedData !== 'object' || Array.isArray(formattedData)) return null;
  if (!(family && FAMILIES.has(family)) && !EXTRA_TEMPLATES.has(templateId)) return null;
  const dsLabels = Array.isArray(formattedData.datasets) ? formattedData.datasets.map(/** @param {any} ds */ ds => ds && ds.label) : [];
  const labels = [...(Array.isArray(formattedData.labels) ? formattedData.labels : []), ...dsLabels].filter(l => typeof l === 'string');
  const written = readNumbers(title, periodTokens, labels);
  if (!written.length) return null;
  const all = derivedValues(formattedData, templateId, family, typeof subtitle === 'string' ? subtitle : '');
  if (!all || !all.length) return null;
  // Titre qui compare des libellés nommés (« Alpha vend 2 fois plus que Zeta »), ou qui commence
  // par un libellé (« Lille gagne 16 points ») : seules comptent les valeurs qui ne parlent que de
  // ces libellés, et les agrégats. Un seul libellé nommé ailleurs qu'en tête ne restreint rien
  // (« Le réseau gagne 12 points grâce à Lille »). Des libellés qui ne diffèrent que par une
  // période (« EBIT 2024 », « EBIT 2025 ») sont nommés ensemble par leur début (« l'EBIT »).
  const named = namedLabels(norm(title), Array.isArray(formattedData.labels) ? formattedData.labels : [], periodTokens);
  const restrict = named.length >= 2 || (named.length === 1 && named[0].head);
  const cited = new Set(named.flatMap(x => x.indices));
  const values = restrict ? all.filter(d => !d.refs || d.refs.every(i => cited.has(i))) : all;
  const wrong = written.filter(w => !values.some(d => matches(d, w)));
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
