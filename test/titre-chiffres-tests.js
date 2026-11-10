#!/usr/bin/env node
// @ts-check
/**
 * @file test/titre-chiffres-tests.js
 * @description Tests de la spec docs/specs/titre-chiffres.md : un chiffre cité dans le titre doit
 *   venir des données (règle TITLE_NUMBER_UNVERIFIED du linter, gravité avertissement).
 *
 * Comportement observable seulement : la spec est construite par `buildSpec` (make-chart.js),
 * auditée par `validateChartSpec` (validate-chart.js), et on lit la liste des avertissements.
 * Bout en bout : `kit-charts make|update … --no-check` et `kit-charts deck … --no-check --json`.
 *
 * Données d'essai : test/fixtures/titre-chiffres/ (écrites pour ce test), test/fixtures/justesse/,
 * test/fixtures/benchmark/ (les 9 cas d'eval graphiques) et test/fixtures/deck/complet/ (lus,
 * jamais modifiés). Sans Chrome ni réseau.
 *
 * Contrôle des jeux d'essai : un oracle écrit d'après la spec (valeurs que les données donnent)
 * vérifie que chaque nombre dit faux ne se déduit pas des données et que chaque nombre dit juste
 * s'en déduit. Il sert aussi à reconnaître, dans un message, une valeur proche réellement calculée.
 * Mutation attrapée : commentaire en tête de chaque section.
 * Discipline (AGENTS.md) : fautifs nommés en boucle, invariants relationnels, valeurs exactes.
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const SCRIPTS = path.join(ROOT, '.agents/skills/kit-charts/scripts');
const CLI = path.join(ROOT, 'bin/kit-charts.js');
const FIX = path.join(__dirname, 'fixtures/titre-chiffres');
const JUSTESSE = path.join(__dirname, 'fixtures/justesse');
const BENCH = path.join(__dirname, 'fixtures/benchmark');
const COMPLET = path.join(__dirname, 'fixtures/deck/complet');
const CAPTURER = path.join(ROOT, 'docs/rapports/ameliorations-2026-11/capturer.sh');
const RULE = 'TITLE_NUMBER_UNVERIFIED';

const { buildSpec } = require(path.join(SCRIPTS, 'make-chart.js'));
const { validateChartSpec } = require(path.join(SCRIPTS, 'validate-chart.js'));
const { CASES } = require('./token-benchmark.js');

// --- Mini-cadre de test --------------------------------------------------------------------

let passed = 0;
let failed = 0;
/** @param {any} cond @param {string} label @param {string} [detail] */
function check(cond, label, detail) {
  if (cond) {
    passed++;
    console.log(`  ✅ [PASS] ${label}`);
  } else {
    failed++;
    console.log(`  ❌ [FAIL] ${label}${detail ? ' | ' + detail : ''}`);
  }
}
/** @param {string[]} list */
const named = list => (list.length ? list.join(' ; ') : '');
/** @param {any} e */
const firstLine = e => String((e && e.message) || e).split('\n')[0];
/** @param {any} s @param {number} [n] */
const clip = (s, n = 260) => String(s).replace(/\s+/g, ' ').slice(0, n);

/** @param {string} title @param {() => void} fn */
function section(title, fn) {
  console.log(`\n🔹 ${title}`);
  try {
    fn();
  } catch (e) {
    check(false, `${title} : exception inattendue`, firstLine(e));
  }
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kc-titre-chiffres-'));
/** JSON lu sans lever : illisible, null. @param {string} text @returns {any} */
const parseJson = text => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};
/** @param {string[]} args */
const cli = args => {
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: tmp, encoding: 'utf8' });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
};

// --- Lecture des nombres (titres et messages) ----------------------------------------------

const MINUS = String.fromCharCode(0x2212); // signe moins typographique
const SPACES = [0xa0, 0x202f, 0x2009].map(c => String.fromCharCode(c)); // insécable, fine, fine
/** Espaces typographiques ramenées à l'espace ordinaire, moins typographique au trait d'union. @param {string} s */
const norm = s => {
  let out = String(s).split(MINUS).join('-');
  for (const sp of SPACES) out = out.split(sp).join(' ');
  return out;
};
const NUMBER = /(?<!\d)(?:\d{1,3}(?: \d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?)(?!\d)/g;
/**
 * Nombres écrits dans un texte, à la française ou non : « 1 080 », « 12,4 », « 2.5 ».
 * @param {string} text
 * @returns {{raw: string, value: number, decimals: number}[]}
 */
function numbersIn(text) {
  return (norm(text).match(NUMBER) || []).map(raw => {
    const compact = raw.replace(/ /g, '').replace(',', '.');
    const dec = compact.includes('.') ? compact.split('.')[1].length : 0;
    return { raw, value: Number(compact), decimals: dec };
  });
}
/** @param {string} written */
const valueOf = written => numbersIn(written)[0].value;

// --- Oracle : valeurs que les données donnent, d'après la spec -------------------------------

/**
 * Valeurs dérivées d'un formattedData compris (tableau catégories × séries, pont, carte KPI).
 * `count: true` pour les dénombrements (catégories, séries, positives, négatives).
 * Forme non comprise : null.
 * @param {any} fd
 * @returns {{name: string, v: number, count?: boolean}[] | null}
 */
function derivedValues(fd) {
  /** @type {{name: string, v: number, count?: boolean}[]} */
  const out = [];
  /** @param {string} name @param {number} v @param {boolean} [count] */
  const add = (name, v, count) => { if (Number.isFinite(v)) out.push({ name, v, count }); };
  if (fd && typeof fd.value === 'number') {
    const base = [['valeur', fd.value], ['variation', fd.delta], ['cible', fd.target], ['référence', fd.reference], ['référence', fd.baseline]]
      .filter(([, v]) => typeof v === 'number');
    base.forEach(([n, v]) => add(String(n), Number(v)));
    for (const [n1, v1] of base) for (const [n2, v2] of base) if (n1 !== n2) add(`${n1} − ${n2}`, Number(v1) - Number(v2));
    return out;
  }
  if (!fd || !Array.isArray(fd.labels) || !Array.isArray(fd.datasets)) return null;
  /** @type {number[][]} */
  const series = [];
  for (const ds of fd.datasets) {
    if (!Array.isArray(ds.data)) return null;
    if (ds.data.every(/** @param {any} x */ x => typeof x === 'number')) series.push(ds.data);
    else if (ds.data.every(/** @param {any} x */ x => Array.isArray(x) && x.length === 2 && x.every(y => typeof y === 'number'))) {
      series.push(ds.data.map(/** @param {number[]} p */ p => p[1] - p[0])); // pont : pas de chaque étape
      series.push(ds.data.map(/** @param {number[]} p */ p => p[1])); // pont : niveau atteint
    } else return null;
  }
  const L = fd.labels;
  /** @param {string} tag @param {number} a @param {number} b */
  const pair = (tag, a, b) => {
    add(`écart ${tag}`, a - b);
    if (b) { add(`rapport ${tag}`, a / b); add(`évolution ${tag}`, ((a - b) / Math.abs(b)) * 100); }
  };
  for (const s of series) {
    const sum = s.reduce((a, b) => a + b, 0);
    const sorted = [...s].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    s.forEach((v, i) => add(String(L[i]), v));
    add('somme', sum); add('moyenne', sum / s.length); add('médiane', median);
    add('minimum', sorted[0]); add('maximum', sorted[sorted.length - 1]); add('étendue', sorted[sorted.length - 1] - sorted[0]);
    for (let i = 0; i < s.length; i++) for (let j = 0; j < s.length; j++) if (i !== j) pair(`${L[i]} / ${L[j]}`, s[i], s[j]);
    s.forEach((v, i) => add(`part ${L[i]}`, (v / sum) * 100));
    let cum = 0;
    [...s].sort((a, b) => b - a).forEach((v, k) => { cum += v; add(`part des ${k + 1} plus grandes`, (cum / sum) * 100); });
    add('positives', s.filter(v => v > 0).length, true);
    add('négatives', s.filter(v => v < 0).length, true);
  }
  for (let a = 0; a < series.length; a++) for (let b = 0; b < series.length; b++) if (a !== b) L.forEach(/** @param {string} l @param {number} i */ (l, i) => pair(`${l} (séries)`, series[a][i], series[b][i]));
  L.forEach(/** @param {string} l @param {number} i */ (l, i) => add(`total ${l}`, series.reduce((x, s) => x + s[i], 0)));
  add('catégories', L.length, true);
  add('séries', fd.datasets.length, true);
  return out;
}

/**
 * Un nombre écrit est-il donné par les données ? Arrondi à sa précision écrite, en valeur
 * absolue, à un facteur 1 000 près ; « ~ » en tête : marge de 5 % (après « près de »…).
 * @param {{name: string, v: number}[]} values @param {string} written
 */
function derivable(values, written) {
  const approx = written.startsWith('~');
  const n = numbersIn(written.replace('~', ''))[0];
  const tol = 0.5 * 10 ** -n.decimals + 1e-9;
  return values.some(({ v }) => [1, 1000, 0.001].some(f => {
    const x = Math.abs(v) * f;
    return approx ? Math.abs(x - n.value) <= 0.05 * n.value : Math.abs(x - n.value) <= tol;
  }));
}

// --- Jeux de données et lint d'un titre --------------------------------------------------

/** @type {Record<string, {file: string, template?: string, mapping?: any, polarity?: string}>} */
const DATA = {
  region: { file: path.join(FIX, 'ventes-region.csv') }, // Nord 355, Sud 1 080, Est 610, Ouest 870
  mensuel: { file: path.join(FIX, 'ca-mensuel.csv') }, // 250 en janvier, 281 en juin : +12,4 %
  marques: { file: path.join(FIX, 'ventes-marques.csv') }, // total 1 000 : Alpha 27 %
  boutiques: { file: path.join(FIX, 'commandes-boutiques.csv') }, // Gare 291
  zones: { file: path.join(FIX, 'livraisons-zones.csv') }, // libellés chiffrés
  agences: { file: path.join(FIX, 'ca-agences.csv') }, // en k€ : Lyon 1 240
  budget: { file: path.join(FIX, 'budget-realise.csv') }, // deux séries : Paris 1 200 puis 1 345
  filiales: { file: path.join(FIX, 'resultats-filiales.csv') }, // signé : 3 positives, 2 négatives sur 5
  ecarts: { file: path.join(JUSTESSE, 'ecarts-budget.csv'), polarity: 'LOWER_IS_BETTER' }, // 4 positives sur 7
  satisfaction: { file: path.join(JUSTESSE, 'satisfaction.csv') }, // Lille 68 puis 84
  pont: { file: path.join(JUSTESSE, 'ebit.csv') }, // 18,6 puis 17,4
  kpi: { file: path.join(JUSTESSE, 'mrr.json'), template: 'kpi-standard' } // variation 12,4
};

/** @type {Map<string, any>} */
const cache = new Map();
/**
 * Construit la spec puis l'audite. Une erreur de construction est un résultat lisible.
 * @param {string} data @param {string} title @param {any} [extra]
 */
function lint(data, title, extra = {}) {
  const key = `${data}\u0000${title}`;
  if (cache.has(key)) return cache.get(key);
  const d = DATA[data];
  let res;
  try {
    const opts = Object.assign({ data: d.file, title, polarity: d.polarity || 'HIGHER_IS_BETTER', template: d.template, mapping: d.mapping }, extra);
    res = auditSpec(buildSpec(opts).spec);
  } catch (e) {
    res = { error: firstLine(e), rule: [], ruleErrors: [], values: null };
  }
  cache.set(key, res);
  return res;
}
/** @param {any} spec */
function auditSpec(spec) {
  const report = validateChartSpec(spec);
  return {
    error: null,
    spec,
    rule: (report.warnings || []).filter(/** @param {any} w */ w => w.ruleId === RULE),
    ruleErrors: (report.errors || []).filter(/** @param {any} w */ w => w.ruleId === RULE),
    values: derivedValues(spec.formattedData)
  };
}
/** Texte complet d'un avertissement (message et correctif). @param {any} w */
const textOf = w => `${w.message || ''} ${w.suggestion || w.fix || ''}`;
/** @param {any} r */
const received = r => (r.error ? `construction : ${r.error}` : r.rule.length ? r.rule.map(/** @param {any} w */ w => `« ${clip(textOf(w))} »`).join(' + ') : 'aucun avertissement');

/**
 * Défauts d'un avertissement sur un titre faux : un seul, qui cite chaque nombre fautif et au
 * moins une valeur proche réellement calculée depuis les données (absente du titre).
 * @param {any} r @param {string} title @param {string[]} nums
 * @returns {string|null}
 */
function faultyWarning(r, title, nums) {
  if (r.error) return `construction : ${r.error}`;
  if (r.ruleErrors.length) return `${RULE} rangé en erreur (attendu : avertissement)`;
  if (r.rule.length !== 1) return `${r.rule.length} avertissement(s) ${RULE} (attendu : 1) : ${received(r)}`;
  const text = textOf(r.rule[0]);
  const inMsg = numbersIn(text);
  const missing = nums.filter(w => !inMsg.some(t => t.value === valueOf(w)));
  if (missing.length) return `ne cite pas ${missing.join(', ')} : « ${clip(text)} »`;
  const inTitle = numbersIn(title).map(t => t.value);
  // Dénombrements compris : pour « 4 filiales sur 5 », la valeur proche est « positives : 3 ».
  const near = inMsg.filter(t => !inTitle.includes(t.value) && derivable(r.values || [], t.raw));
  if (!near.length) return `aucune valeur proche calculée depuis les données : « ${clip(text)} »`;
  return null;
}

// --- Cas ---------------------------------------------------------------------------------

/** Titres faux. `nums` : nombres fautifs tels qu'écrits. */
const FAUX = [
  { data: 'region', title: 'Le Sud devance le Nord de 290 ventes', nums: ['290'], what: 'écart faux (355 et 1 080 : 725)' },
  { data: 'mensuel', title: 'Le chiffre d\'affaires progresse de 25 % de janvier à juin', nums: ['25'], what: 'évolution fausse (+12,4 %)' },
  { data: 'marques', title: 'Alpha pèse 40 % des ventes', nums: ['40'], what: 'part fausse (27 %)' },
  { data: 'region', title: 'L\'Est réalise 480 ventes', nums: ['480'], what: 'valeur inventée (610)' },
  { data: 'region', title: 'Les régions totalisent 3 100 ventes', nums: ['3 100'], what: 'total faux (2 915)' },
  { data: 'kpi', title: 'Le MRR progresse de 20 %', nums: ['20'], what: 'carte KPI : variation fausse (12,4 %)' },
  { data: 'boutiques', title: 'La Gare passe 300 commandes', nums: ['300'], what: 'sans « près de », pas de marge (291)' },
  { data: 'zones', title: 'La Zone 51 livre 500 colis', nums: ['500'], what: 'libellé chiffré et valeur fausse (340)' },
  { data: 'filiales', title: '4 filiales sur 5 sont bénéficiaires', nums: ['4'], what: 'nombre de valeurs positives faux (3)' },
  { data: 'budget', title: 'Paris dépasse son budget de 170 k€', nums: ['170'], what: 'deux séries : écart faux (145)' },
  { data: 'pont', title: 'L\'EBIT recule de 2,5 M€', nums: ['2,5'], what: 'pont : écart faux (1,2)' },
  { data: 'satisfaction', title: 'Lille gagne 21 points de satisfaction', nums: ['21'], what: 'deux séries : écart faux (16)' }
];

/** Titres justes. `nums` : nombres à reconnaître (« ~ » : après « près de »). */
const JUSTES = [
  { data: 'region', title: 'Le Sud réalise 1 080 ventes', nums: ['1 080'], what: 'une valeur' },
  { data: 'region', title: 'Les régions totalisent 2 915 ventes', nums: ['2 915'], what: 'une somme' },
  { data: 'region', title: 'Le Sud devance le Nord de 725 ventes', nums: ['725'], what: 'écart entre deux catégories (maximum et minimum)' },
  { data: 'region', title: 'L\'Ouest devance l\'Est de 260 ventes', nums: ['260'], only: /^écart (?!.*\(séries\))/, what: 'écart entre deux catégories quelconques' },
  { data: 'budget', title: 'Paris dépasse son budget de 145 k€', nums: ['145'], only: /\(séries\)$/, what: 'écart entre deux séries au même libellé' },
  { data: 'mensuel', title: 'Le chiffre d\'affaires progresse de 12,4 % de janvier à juin', nums: ['12,4'], what: 'évolution en %, première et dernière valeur' },
  { data: 'marques', title: 'Alpha pèse 27 % des ventes', nums: ['27'], what: 'part du total' },
  { data: 'marques', title: 'Les trois premières marques réalisent 67,5 % des ventes', nums: ['67,5'], what: 'part cumulée des plus grandes' },
  { data: 'region', title: 'Les 4 régions totalisent 2 915 ventes', nums: ['4', '2 915'], what: 'nombre de catégories' },
  { data: 'ecarts', title: '4 services sur 7 dépassent leur budget', nums: ['4', '7'], what: 'nombre de valeurs positives (titre du rapport)' },
  { data: 'filiales', title: '3 filiales sur 5 sont bénéficiaires', nums: ['3', '5'], only: /^(positives|négatives|catégories|séries)$/, what: 'nombre de valeurs positives et de catégories' },
  { data: 'pont', title: 'L\'EBIT recule de 1,2 M€', nums: ['1,2'], what: 'valeur absolue (18,6 puis 17,4)' },
  { data: 'ecarts', title: 'Le service client reste 12,5 % sous son budget', nums: ['12,5'], what: 'valeur absolue d\'une valeur négative (−12,5)' },
  { data: 'agences', title: 'Lyon réalise 1,2 M€ de chiffre d\'affaires', nums: ['1,2'], what: 'changement d\'unité (1 240 k€)' },
  { data: 'region', title: 'Le Sud pèse 37 % des ventes', nums: ['37'], what: 'arrondi à la précision du titre (37,05 %)' },
  { data: 'boutiques', title: 'La Gare enregistre près de 300 commandes', nums: ['~300'], what: '« près de 300 » pour 291' },
  { data: 'satisfaction', title: 'Lille gagne 16 points de satisfaction', nums: ['16'], what: 'deux séries : écart au même libellé' },
  { data: 'kpi', title: 'Le MRR progresse de 12,4 %', nums: ['12,4'], what: 'carte KPI : variation' }
];

/** Nombres ignorés : la règle ne doit pas les lire. `probe` : nombre lu par erreur. */
const IGNORES = [
  { data: 'boutiques', title: 'La Gare mène les commandes en 2026', probe: '2026', what: 'année' },
  { data: 'boutiques', title: 'La Gare mène les commandes au T4', probe: '4', what: 'trimestre « T4 »' },
  { data: 'kpi', title: 'Le MRR bat son record du S2', probe: '2', what: 'semestre « S2 »' },
  { data: 'kpi', title: 'Le MRR dépasse son niveau de M-1', probe: '1', what: '« M-1 »' },
  { data: 'kpi', title: 'Le MRR passe de la 6e à la 1re place du secteur', probe: '6', what: 'rangs « 6e », « 1re »' },
  { data: 'boutiques', title: 'Le Centre n\'est que 12e du réseau', probe: '12', what: 'rang « 12e »' },
  { data: 'zones', title: 'La Zone 51 reste derrière la Zone 12', probe: '51', what: 'nombres de libellés (« Zone 51 », « Zone 12 »)' },
  { data: 'boutiques', title: 'Sept commandes sur dix passent par la Gare', probe: '7', what: 'nombres en toutes lettres' },
  { data: 'boutiques', title: 'La Gare mène les commandes', probe: '', what: 'titre sans chiffre' }
];

/** Mesure de la spec : 20 titres, 10 justes et 10 faux, sur des jeux de données variés. */
const MESURE_JUSTES = [
  { data: 'region', title: 'Le Sud réalise 1 080 ventes', nums: ['1 080'] },
  { data: 'region', title: 'Le Sud pèse 37 % des ventes', nums: ['37'] },
  { data: 'mensuel', title: 'Le chiffre d\'affaires moyen atteint 262,8 k€ par mois', nums: ['262,8'] },
  { data: 'marques', title: 'Les deux premières marques font 48,5 % des ventes', nums: ['48,5'] },
  { data: 'ecarts', title: 'Les systèmes d\'information dépassent leur budget de 15,7 %', nums: ['15,7'] },
  { data: 'kpi', title: 'Le MRR atteint près de 150 000 €', nums: ['~150 000'] },
  { data: 'pont', title: 'L\'EBIT 2025 s\'établit à 17,4 M€', nums: ['17,4'] },
  { data: 'budget', title: 'Paris dépasse son budget de 145 k€', nums: ['145'] },
  { data: 'agences', title: 'Les trois agences totalisent 2,9 M€', nums: ['2,9'] },
  { data: 'boutiques', title: 'La Gare enregistre près de 300 commandes', nums: ['~300'] }
];
const MESURE_FAUX = [
  { data: 'region', title: 'Le Sud réalise 1 250 ventes', nums: ['1 250'] },
  { data: 'region', title: 'Le Sud devance l\'Est de 290 ventes', nums: ['290'] },
  { data: 'mensuel', title: 'Le chiffre d\'affaires moyen atteint 275 k€ par mois', nums: ['275'] },
  { data: 'marques', title: 'Les deux premières marques font 58 % des ventes', nums: ['58'] },
  { data: 'ecarts', title: 'Les systèmes d\'information dépassent leur budget de 19,5 %', nums: ['19,5'] },
  { data: 'kpi', title: 'Le MRR atteint 160 000 €', nums: ['160 000'] },
  { data: 'pont', title: 'L\'EBIT 2025 s\'établit à 16,2 M€', nums: ['16,2'] },
  { data: 'budget', title: 'Paris dépasse son budget de 170 k€', nums: ['170'] },
  { data: 'agences', title: 'Les trois agences totalisent 3,4 M€', nums: ['3,4'] },
  { data: 'boutiques', title: 'La Gare enregistre 300 commandes', nums: ['300'] }
];

try {
  // Mutation attrapée : aucune ; garde du test lui-même. Un jeu d'essai mal calculé (nombre dit
  // faux qui se déduit des données, ou l'inverse) ferait passer ou rougir un cas pour une mauvaise
  // raison. Les jeux de données compris doivent aussi être lus par l'oracle.
  section('0. Contrôle des jeux d\'essai (oracle écrit d\'après la spec)', () => {
    const bad = [];
    for (const c of [...FAUX, ...MESURE_FAUX]) {
      const r = lint(c.data, c.title);
      if (!r.values) { bad.push(`${c.data} : forme non lue par l'oracle (${r.error || 'formattedData'})`); continue; }
      for (const w of c.nums) if (derivable(r.values, w)) bad.push(`faux « ${c.title} » : ${w} se déduit des données`);
    }
    for (const c of [...JUSTES, ...MESURE_JUSTES]) {
      const r = lint(c.data, c.title);
      if (!r.values) { bad.push(`${c.data} : forme non lue par l'oracle (${r.error || 'formattedData'})`); continue; }
      for (const w of c.nums) if (!derivable(r.values, w)) bad.push(`juste « ${c.title} » : ${w} ne se déduit pas des données`);
      // `only` : le cas ne prouve un calcul que si ce calcul est le seul chemin vers le nombre.
      const only = /** @type {any} */ (c).only;
      if (only) for (const w of c.nums) if (derivable(r.values.filter(/** @param {any} x */ x => !only.test(x.name)), w)) bad.push(`juste « ${c.title} » : ${w} se déduit aussi sans ${only}`);
    }
    // Nombres ignorés : seuls ceux qui ne se déduisent pas des données prouvent quelque chose.
    const weak = IGNORES.filter(c => c.probe && derivable(lint(c.data, c.title).values || [], c.probe)).map(c => `${c.what} (${c.probe})`);
    console.log(`  ℹ️  nombres ignorés qui se déduisent aussi des données (cas faibles, gardés pour mémoire) : ${named(weak) || 'aucun'}`);
    check(bad.length === 0, `Jeux d'essai cohérents : ${FAUX.length + MESURE_FAUX.length} titres faux, ${JUSTES.length + MESURE_JUSTES.length} titres justes`, named(bad));
  });

  // Mutation attrapée : règle absente ; règle qui ne lit pas les écarts, les évolutions, les parts,
  // le pont, les deux séries ou la carte KPI ; marge de 5 % appliquée sans « près de » ;
  // message qui ne cite pas le nombre fautif, ou qui ne donne aucune valeur calculée ; gravité
  // ERROR au lieu d'avertissement ; correctif sans l'option `--title`.
  section('1. Titres faux : signalés, nombre fautif et valeur proche cités', () => {
    for (const c of FAUX) {
      const r = lint(c.data, c.title);
      const fault = faultyWarning(r, c.title, c.nums);
      check(!fault, `${c.what} : « ${c.title} » signalé, ${c.nums.join(', ')} et une valeur proche cités`, fault || '');
    }
    const noFlag = FAUX.map(c => ({ c, r: lint(c.data, c.title) })).filter(({ r }) => r.rule.length && !textOf(r.rule[0]).includes('--title'));
    const flagged = FAUX.filter(c => lint(c.data, c.title).rule.length).length;
    check(flagged === FAUX.length && noFlag.length === 0, `Correctif de chaque avertissement : relancer avec --title (${flagged} sur ${FAUX.length} signalés)`, named(noFlag.map(({ c, r }) => `« ${c.title} » : « ${clip(textOf(r.rule[0]))} »`)));
  });

  // Mutation attrapée : valeur, somme, écart, écart entre séries, évolution, part, part cumulée,
  // dénombrement, valeur absolue, facteur 1 000, arrondi ou marge « près de » oubliés par la règle.
  section('2. Titres justes : aucun avertissement', () => {
    for (const c of JUSTES) {
      const r = lint(c.data, c.title);
      check(!r.error && r.rule.length === 0 && r.ruleErrors.length === 0, `${c.what} : « ${c.title} » silencieux`, received(r));
    }
  });

  // Mutation attrapée : années, trimestres, rangs ou libellés chiffrés lus comme des nombres à
  // vérifier ; nombres en toutes lettres convertis. Les jeux « boutiques » et « zones » sont
  // compris par la règle (section 1 : « La Gare passe 300 commandes » et « La Zone 51 livre
  // 500 colis » signalés), donc le silence
  // ici vient bien de l'exclusion.
  section('3. Périodes, rangs, libellés chiffrés, toutes lettres : ignorés', () => {
    for (const c of IGNORES) {
      const r = lint(c.data, c.title);
      check(!r.error && r.rule.length === 0, `${c.what} : « ${c.title} » silencieux`, received(r));
    }
    // Avec un nombre faux à côté : le seul fautif cité est le nombre faux, jamais l'année.
    const mixed = 'Au T4 2026, la Gare passe 450 commandes';
    const r = lint('boutiques', mixed);
    const fault = faultyWarning(r, mixed, ['450']);
    const cites2026 = r.rule.length && numbersIn(textOf(r.rule[0])).some(t => t.value === valueOf('2026'));
    check(!fault && !cites2026, `« ${mixed} » : 450 cité, 2026 jamais présenté comme fautif`, fault || (cites2026 ? `cite 2026 : « ${clip(textOf(r.rule[0]))} »` : ''));
  });

  // Mutation attrapée : règle appliquée à toute forme de données (nuage de points, observations
  // brutes, flux) au lieu de se taire dans le doute.
  section('4. Formes non comprises : aucun contrôle, même avec un chiffre faux', () => {
    const scatter = (() => {
      try {
        return auditSpec(buildSpec({ data: path.join(JUSTESSE, 'budget-ventes.csv'), title: 'Chaque campagne rapporte 999 k€ de ventes', polarity: 'HIGHER_IS_BETTER', mapping: { x: 'Budget pub (k€)', y: 'Ventes (k€)' } }).spec);
      } catch (e) { return { error: firstLine(e), rule: [] }; }
    })();
    const observations = (() => {
      try {
        return auditSpec(buildSpec({ data: path.join(FIX, 'delais-observations.csv'), title: 'Rungis livre en 99 heures', polarity: 'LOWER_IS_BETTER' }).spec);
      } catch (e) { return { error: firstLine(e), rule: [] }; }
    })();
    const sankey = auditSpec({
      targetTemplateId: 'sankey-diagram',
      layout: { title: 'Le réseau perd 999 TWh', subtitle: 'Flux d\'énergie, en TWh' },
      colorStrategy: { themeName: 'colorbrewer-accessible', metricPolarity: 'NEUTRAL_CATEGORICAL' },
      formattedData: { datasets: [{ label: 'Flux (TWh)', data: [
        { from: 'Nucléaire', to: 'Réseau', flow: 68 },
        { from: 'Éolien', to: 'Réseau', flow: 32 },
        { from: 'Réseau', to: 'Résidentiel', flow: 45 },
        { from: 'Réseau', to: 'Industrie', flow: 38 },
        { from: 'Réseau', to: 'Pertes', flow: 17 }
      ] }] }
    });
    for (const [what, r] of /** @type {[string, any][]} */ ([['nuage de points (budget-ventes.csv)', scatter], ['observations brutes (delais-observations.csv)', observations], ['flux (Sankey)', sankey]])) {
      check(!r.error && r.rule.length === 0, `${what}${r.spec ? ` [${r.spec.targetTemplateId}]` : ''} : titre au chiffre faux non contrôlé`, received(r));
    }
  });

  // Mutation attrapée : un avertissement par nombre au lieu d'un par titre ; seul le premier
  // nombre fautif cité.
  section('5. Deux nombres faux dans un titre : un seul avertissement, les deux cités', () => {
    const title = 'L\'Est réalise 480 ventes sur 3 100';
    const r = lint('region', title);
    const fault = faultyWarning(r, title, ['480', '3 100']);
    check(!fault, `« ${title} » : un avertissement, 480 et 3 100 cités`, fault || '');
  });

  // Mutation attrapée : make ou update qui n'affichent pas l'avertissement ; règle rendue
  // bloquante (code de sortie non nul) ; avertissement émis sur un titre juste (coût en tokens).
  section('6. Bout en bout : make et update --no-check', () => {
    const src = DATA.region.file;
    const bad = cli(['make', src, '--title', 'Le Sud devance le Nord de 290 ventes', '--polarity', 'HIGHER_IS_BETTER', '-o', 'faux', '--no-check']);
    const line = bad.out.split('\n').find(l => l.includes(`[${RULE}]`)) || '';
    check(bad.code === 0 && line !== '' && numbersIn(line).some(t => t.value === 290), `make, titre faux : sortie 0 et ligne [${RULE}] citant 290`, `code ${bad.code} ; ${clip(line || bad.out)}`);
    const good = cli(['make', src, '--title', 'Le Sud devance le Nord de 725 ventes', '--polarity', 'HIGHER_IS_BETTER', '-o', 'juste', '--no-check']);
    check(good.code === 0 && !good.out.includes(RULE), `make, titre juste : sortie 0, aucune mention de ${RULE}`, `code ${good.code} ; ${clip(good.out)}`);
    const upd = cli(['update', 'juste', '--title', 'Le Sud devance le Nord de 290 ventes', '--no-check']);
    const updLine = upd.out.split('\n').find(l => l.includes(`[${RULE}]`)) || '';
    check(upd.code === 0 && updLine !== '' && numbersIn(updLine).some(t => t.value === 290), `update --title faux : sortie 0 et ligne [${RULE}] citant 290`, `code ${upd.code} ; ${clip(updLine || upd.out)}`);
  });

  // Mutation attrapée : faux positif sur un titre réel du rapport (rang, « 1,2 M€ » d'un pont,
  // « 12,4 % » d'une carte KPI) ou d'un cas d'eval (« 65 ventes », « 76 % en 2024 », « semaine 7 »).
  section('7. Garde-fou : titres du rapport (capturer.sh) et des cas d\'eval graphiques', () => {
    const script = fs.readFileSync(CAPTURER, 'utf8').replace(/\\\n\s*/g, ' ');
    const runs = script.split('\n').filter(l => /^run \S+ /.test(l));
    const bad = [];
    let seen = 0;
    for (const l of runs) {
      const name = (l.match(/^run (\S+)/) || [])[1];
      const file = (l.match(/"\$D\/([^"]+)"/) || [])[1];
      const title = (l.match(/--title "([^"]+)"/) || [])[1];
      const pol = (l.match(/--polarity (\S+)/) || [])[1];
      const tpl = (l.match(/--template (\S+)/) || [])[1];
      const x = (l.match(/--x "([^"]+)"/) || [])[1];
      const y = (l.match(/--y "([^"]+)"/) || [])[1];
      if (!file || !title || !pol) { bad.push(`${name} : ligne illisible`); continue; }
      seen++;
      try {
        const r = auditSpec(buildSpec({ data: path.join(JUSTESSE, file), title, polarity: pol, template: tpl, mapping: x && y ? { x, y } : undefined }).spec);
        if (r.rule.length) bad.push(`${name} « ${title} » : ${received(r)}`);
      } catch (e) { bad.push(`${name} : construction, ${firstLine(e)}`); }
    }
    check(seen === runs.length && seen > 0 && bad.length === 0, `Rapport : les ${runs.length} titres de capturer.sh silencieux`, named(bad));

    const badEval = [];
    for (const c of CASES) {
      const file = ['.csv', '.json'].map(ext => path.join(BENCH, c.name + ext)).find(f => fs.existsSync(f));
      if (!file) { badEval.push(`${c.name} : données introuvables`); continue; }
      try {
        const r = auditSpec(buildSpec({ data: file, title: c.title, subtitle: c.subtitle, polarity: c.polarity, template: c.template, intent: c.intent }).spec);
        if (r.rule.length) badEval.push(`${c.name} « ${c.title} » : ${received(r)}`);
      } catch (e) { badEval.push(`${c.name} : construction, ${firstLine(e)}`); }
    }
    check(badEval.length === 0, `Evals : les ${CASES.length} titres des cas graphiques (test/token-benchmark.js) silencieux`, named(badEval));
  });

  // Mutation attrapée : règle absente des diaporamas ; règle appliquée graphique par graphique
  // sur une diapositive à deux analyses (290 = Marseille − Roubaix ne se lit qu'en comparant les
  // deux graphiques : la spec demande de ne pas la contrôler) ; faux positif sur un titre juste.
  section('8. Diaporamas : fixture complet et titre faux sur une diapositive à un graphique', () => {
    const out = path.join(tmp, 'deck-complet');
    const r = cli(['deck', path.join(COMPLET, 'deck.json'), '-o', out, '--no-check', '--json']);
    const j = parseJson(r.out.slice(r.out.indexOf('{')));
    check(r.code === 0 && !!j, 'deck complet --json : sortie 0 et JSON lisible', `code ${r.code} ; ${clip(r.out)}`);
    if (!j) return;
    const ruleWarnings = (j.warnings || []).filter(/** @param {any} w */ w => w.ruleId === RULE);
    const comparison = (j.slides || []).find(/** @param {any} s */ s => s.gabarit === 'comparaison');
    const onOthers = ruleWarnings.filter(/** @param {any} w */ w => !comparison || !w.slide || w.slide.n !== comparison.n);
    check(onOthers.length === 0, 'deck complet : aucun avertissement sur les diapositives au titre juste', named(onOthers.map(/** @param {any} w */ w => `diapo « ${w.slide && w.slide.title} » : « ${clip(w.message)} »`)));
    const onComparison = ruleWarnings.filter(/** @param {any} w */ w => comparison && w.slide && w.slide.n === comparison.n);
    check(!!comparison && onComparison.length === 0, `deck complet : diapositive à deux analyses « ${comparison ? comparison.title : '?'} » non contrôlée (chiffre tiré de la comparaison des deux graphiques)`, named(onComparison.map(/** @param {any} w */ w => `« ${clip(w.message)} »`)));

    // Chaque graphique de cette diapositive, audité seul, est bien signalé : le silence du
    // diaporama vient du traitement des deux analyses, pas d'une règle muette.
    const resolu = parseJson(fs.existsSync(path.join(out, 'deck-resolu.json')) ? fs.readFileSync(path.join(out, 'deck-resolu.json'), 'utf8') : '');
    const slide = resolu && comparison ? resolu.slides.find(/** @param {any} s */ s => s.n === comparison.n) : null;
    const specs = slide ? slide.specs : [];
    const alone = specs.map(/** @param {any} spec */ spec => {
      const a = auditSpec(spec);
      return { labels: spec.formattedData.labels.join(', '), fault: faultyWarning(a, spec.layout.title, ['290']) };
    });
    const badAlone = alone.filter(/** @param {any} x */ x => x.fault).map(/** @param {any} x */ x => `${x.labels} : ${x.fault}`);
    check(specs.length >= 2 && badAlone.length === 0, `Graphiques de la diapositive à deux analyses audités seuls (${specs.length}) : « 290 » signalé sur chacun`, specs.length < 2 ? 'diapositive ou deck-resolu.json introuvable' : named(badAlone));

    // Diaporama dont une diapositive à un seul graphique porte un titre faux : signalée.
    const deck = JSON.parse(fs.readFileSync(path.join(COMPLET, 'deck.json'), 'utf8'));
    deck.data = path.join(COMPLET, deck.data);
    deck.brand = path.resolve(COMPLET, deck.brand);
    const target = deck.sections[0].slides[0]; // analyse ventes-ville : Lille 320, Paris 280…
    target.title = 'Lille réalise 450 k€ de chiffre d\'affaires';
    const deckFile = path.join(tmp, 'deck-faux.json');
    fs.writeFileSync(deckFile, JSON.stringify(deck));
    const r2 = cli(['deck', deckFile, '-o', path.join(tmp, 'deck-faux'), '--no-check', '--json']);
    const j2 = parseJson(r2.out.slice(r2.out.indexOf('{')));
    const hits = j2 ? (j2.warnings || []).filter(/** @param {any} w */ w => w.ruleId === RULE && w.slide && w.slide.title === target.title) : [];
    const cites = hits.some(/** @param {any} w */ w => numbersIn(`${w.message} ${w.fix || ''}`).some(t => t.value === 450));
    check(r2.code === 0 && hits.length === 1 && cites, `deck, diapositive « ${target.title} » : un avertissement citant 450`, j2 ? `code ${r2.code} ; ${hits.length} avertissement(s) ${RULE} ; ${named(hits.map(/** @param {any} w */ w => clip(w.message)))}` : clip(r2.out));
  });

  // Mutation attrapée : règle trop permissive (faux non signalés) ou trop stricte (justes
  // signalés) ; la mesure demandée par la spec (10 sur 10, 0 sur 10).
  section('9. Mesure : 20 titres, 10 justes et 10 faux', () => {
    const missed = MESURE_FAUX.filter(c => lint(c.data, c.title).rule.length === 0);
    const wrong = MESURE_JUSTES.filter(c => lint(c.data, c.title).rule.length > 0);
    const caught = MESURE_FAUX.length - missed.length;
    console.log(`  📏 faux signalés : ${caught} sur ${MESURE_FAUX.length} ; justes signalés à tort : ${wrong.length} sur ${MESURE_JUSTES.length}`);
    check(missed.length === 0, `Faux signalés : ${caught} sur ${MESURE_FAUX.length}`, named(missed.map(c => `« ${c.title} »`)));
    check(wrong.length === 0, `Justes signalés à tort : ${wrong.length} sur ${MESURE_JUSTES.length}`, named(wrong.map(c => `« ${c.title} » : ${received(lint(c.data, c.title))}`)));
  });
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log('\n======================================================================');
console.log(` Titre et chiffres : ${passed}/${passed + failed} tests réussis, ${failed} en échec`);
console.log('======================================================================');
process.exit(failed ? 1 : 0);
