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

/** @type {Record<string, {file: string, template?: string, mapping?: any, polarity?: string, subtitle?: string}>} */
const DATA = {
  region: { file: path.join(FIX, 'ventes-region.csv') }, // Nord 355, Sud 1 080, Est 610, Ouest 870
  mensuel: { file: path.join(FIX, 'ca-mensuel.csv') }, // 250 en janvier, 281 en juin : +12,4 %
  marques: { file: path.join(FIX, 'ventes-marques.csv') }, // total 1 000 : Alpha 27 %
  boutiques: { file: path.join(FIX, 'commandes-boutiques.csv') }, // Gare 291
  zones: { file: path.join(FIX, 'livraisons-zones.csv') }, // libellés chiffrés
  agences: { file: path.join(FIX, 'ca-agences.csv') }, // en k€ : Lyon 1 240
  budget: { file: path.join(FIX, 'budget-realise.csv') }, // deux séries : Paris 1 200 puis 1 345
  filiales: { file: path.join(FIX, 'resultats-filiales.csv') }, // signé : 3 positives, 2 négatives sur 5
  // 4 positives sur 7. Sous-titre « en % » : une valeur de la série se compare à un « % » du titre.
  ecarts: { file: path.join(JUSTESSE, 'ecarts-budget.csv'), polarity: 'LOWER_IS_BETTER', subtitle: 'Écart au budget, en %' },
  ecartsSansUnite: { file: path.join(JUSTESSE, 'ecarts-budget.csv'), polarity: 'LOWER_IS_BETTER' },
  ecartsEnEuros: { file: path.join(JUSTESSE, 'ecarts-budget.csv'), polarity: 'LOWER_IS_BETTER', subtitle: 'Écart au budget, en k€' },
  kpiObjectif: { file: path.join(FIX, 'mrr-objectif.json'), template: 'kpi-standard' }, // 148 500 €, +12,4 %, cible 125 000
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
    const opts = Object.assign({ data: d.file, title, subtitle: d.subtitle, polarity: d.polarity || 'HIGHER_IS_BETTER', template: d.template, mapping: d.mapping }, extra);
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
  // « Sept commandes sur dix » est un « N sur M » (resserrage 6) : testé en section 20.
  { data: 'boutiques', title: 'La Gare devance cinq concurrents du quartier', probe: '5', what: 'nombre en toutes lettres hors « N sur M » et « N fois »' },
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
    // Constat 3 de la relecture. Mutation attrapée : correctif `kit-charts update <dossier>`
    // affiché dans un diaporama, où le titre se corrige dans deck.json.
    const fix = hits.length ? String(hits[0].fix || '') : '';
    check(fix.includes('deck.json') && !fix.includes('kit-charts update') && /justifier/.test(fix), 'deck : correctif propre au diaporama (titre à corriger dans deck.json, ou chiffre à justifier), sans « kit-charts update »', `« ${clip(fix)} »`);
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

  // Sections 10 à 17 : défauts trouvés par la relecture du 2026-11-10 (un test par constat).

  // Constat 1. Mutation attrapée : un « % » du titre comparé à un écart ou à une valeur brute
  // (« 20 % » accepté parce qu'un écart vaut 20 k€) ; des « points » comparés à une évolution ;
  // un nombre sans « % » comparé à une évolution en %.
  section('10. Pourcentages et points : chaque nombre se compare à un calcul de même nature', () => {
    const faux = [
      { data: 'mensuel', title: 'Le CA progresse de 20 % en 6 mois', what: '« 20 % » (vrai : 12,4 %), alors qu\'un écart vaut 20 k€' },
      { data: 'satisfaction', title: 'Lille gagne 10 points', what: '« 10 points » (vrai : 16), alors qu\'une évolution vaut 10 %' },
      { data: 'region', title: 'Le Sud devance l\'Ouest de 24 ventes', what: '« 24 » sans % (24 % est l\'évolution, l\'écart vaut 210)' },
      { data: 'ecartsEnEuros', title: 'Les SI dépassent leur budget de 15,7 %', what: 'valeur brute 15,7 en k€ (sous-titre « en k€ ») comparée à un « % »' }
    ];
    for (const c of faux) {
      const r = lint(c.data, c.title);
      check(!r.error && r.rule.length === 1, `${c.what} : « ${c.title} » signalé`, received(r));
    }
    const justes = [
      { data: 'ecarts', title: 'Les SI dépassent leur budget de 15,7 %', what: 'série en % (sous-titre « en % ») : valeur brute comparée au « % »' },
      { data: 'ecartsSansUnite', title: 'Les SI dépassent leur budget de 15,7 %', what: 'règle 7, unité non dite et valeurs entre −100 et 100 : le doute profite au titre' },
      { data: 'ecarts', title: 'Le service client économise 12,5 points', what: 'série en % : valeur brute comparée aux « points »' },
      { data: 'satisfaction', title: 'Lille gagne 16 points', what: '« points » : écart entre deux valeurs' },
      { data: 'region', title: 'Le Sud devance l\'Ouest de 24 %', what: '« % » : évolution entre deux valeurs' }
    ];
    for (const c of justes) {
      const r = lint(c.data, c.title);
      check(!r.error && r.rule.length === 0, `${c.what} : « ${c.title} » silencieux`, received(r));
    }
    // Couverture : un « n % » accepté doit venir d'une part ou d'une évolution (oracle à part).
    const region = [355, 1080, 610, 870];
    const sum = region.reduce((a, b) => a + b, 0);
    /** @type {number[]} */
    const pcts = region.map(v => (v / sum) * 100);
    for (const order of [[...region].sort((a, b) => b - a), [...region].sort((a, b) => a - b)]) {
      let cum = 0;
      order.forEach(v => { cum += v; pcts.push((cum / sum) * 100); });
    }
    for (const a of region) for (const b of region) if (a !== b) pcts.push(Math.abs((a - b) / b) * 100);
    const accepted = [];
    for (let n = 1; n <= 100; n++) if (lint('region', `Le chiffre atteint ${n} %`).rule.length === 0) accepted.push(n);
    const stray = accepted.filter(n => !pcts.some(p => Math.abs(p - n) <= 0.5 + 1e-9));
    console.log(`  ℹ️  entiers de 1 à 100 suivis de « % » acceptés sur ventes-region.csv : ${accepted.length} (${accepted.join(', ')})`);
    check(stray.length === 0, 'Entiers 1 à 100 suivis de « % » : seuls ceux qu\'une part ou une évolution donne sont acceptés', `acceptés sans part ni évolution : ${stray.join(', ')}`);
  });

  // Constat 2. Mutation attrapée : somme des valeurs positives ou négatives, écart entre les totaux
  // de deux séries, part cumulée des plus petites, carte KPI rapportée à sa cible, variation absolue
  // déduite de la variation en % : oubliés par la règle.
  section('11. Calculs courants ajoutés : titres justes silencieux, titres faux signalés', () => {
    const justes = [
      { data: 'filiales', title: 'Les pertes atteignent 1,8 M€', what: 'somme des valeurs négatives (−800 − 1 000)' },
      { data: 'filiales', title: 'Les 3 filiales bénéficiaires gagnent 2,7 M€', what: 'somme des valeurs positives (900 + 700 + 1 100)' },
      { data: 'budget', title: 'Le réalisé dépasse le budget de 162 k€ au total', what: 'écart entre les totaux de deux séries (2 862 − 2 700)' },
      { data: 'budget', title: 'Le réalisé dépasse le budget de 6 % au total', what: 'évolution entre les totaux de deux séries' },
      { data: 'marques', title: 'Les 3 dernières marques font 32 % des ventes', what: 'part cumulée des plus petites (32,5 %)' },
      { data: 'kpiObjectif', title: 'Le MRR atteint 119 % de son objectif', what: 'carte KPI : valeur rapportée à la cible (118,8 %)' },
      { data: 'kpiObjectif', title: 'Le MRR dépasse son objectif de 19 %', what: 'carte KPI : écart à la cible en % (18,8 %)' },
      { data: 'kpiObjectif', title: 'Le MRR gagne 16 400 € en un mois', what: 'carte KPI : variation absolue déduite de +12,4 % (16 383 €)' }
    ];
    for (const c of justes) {
      const r = lint(c.data, c.title);
      check(!r.error && r.rule.length === 0, `${c.what} : « ${c.title} » silencieux`, received(r));
    }
    const faux = [
      { data: 'filiales', title: 'Les pertes atteignent 2,3 M€', n: '2,3' },
      { data: 'budget', title: 'Le réalisé dépasse le budget de 210 k€ au total', n: '210' },
      { data: 'kpiObjectif', title: 'Le MRR atteint 130 % de son objectif', n: '130' },
      { data: 'kpiObjectif', title: 'Le MRR gagne 21 000 € en un mois', n: '21 000' }
    ];
    for (const c of faux) {
      const r = lint(c.data, c.title);
      const ok = !r.error && r.rule.length === 1 && numbersIn(r.rule[0].message).some(t => t.value === valueOf(c.n));
      check(ok, `« ${c.title} » signalé, ${c.n} cité`, received(r));
    }
  });

  // Constat 3. Mutation attrapée : correctif qui ne dit pas qu'un chiffre extérieur aux données
  // (date, objectif) peut se justifier (promis par la spec). Diaporama : section 8.
  section('12. Correctif : recalculer, retirer, ou justifier le chiffre', () => {
    const r = lint('region', 'Le Sud devance le Nord de 290 ventes');
    const fix = r.rule.length ? String(r.rule[0].suggestion || '') : '';
    check(fix.includes('--title') && /justifier ce chiffre dans le rapport/.test(fix), 'make : correctif avec --title et « justifier ce chiffre dans le rapport »', `« ${clip(fix)} »`);
  });

  // Constat 4. Mutation attrapée : valeur proche choisie par les libellés avant la distance
  // (« Sud = 1 080 » pour 9) ; valeur affichée plus précise que le titre (« 41,5 % » pour un
  // titre sans décimale) ; nombre répété cité deux fois.
  section('13. Valeurs proches : la plus proche d\'abord, à la précision du titre, sans doublon', () => {
    const t1 = 'Le Sud mène les ventes avec 9 vendeurs';
    const r1 = lint('region', t1);
    const m1 = r1.rule.length ? r1.rule[0].message : '';
    check(r1.rule.length === 1 && !numbersIn(m1).some(t => t.value === 1080), `« ${t1} » : la valeur proche n'est pas « Sud = 1 080 » (distance d'abord)`, `« ${clip(m1)} »`);
    const t2 = 'La Gare prend 44 % des commandes';
    const r2 = lint('boutiques', t2);
    const m2 = r2.rule.length ? norm(r2.rule[0].message) : '';
    check(r2.rule.length === 1 && m2.includes('part de Gare = 42 %') && !m2.includes('41,5'), `« ${t2} » : « part de Gare = 42 % » (41,5 % arrondi comme le titre)`, `« ${clip(m2)} »`);
    const t3 = 'L\'Est réalise 480 ventes, 480 de moins que prévu';
    const r3 = lint('region', t3);
    const m3 = r3.rule.length ? r3.rule[0].message : '';
    check(r3.rule.length === 1 && /^Le titre cite 480, que/.test(m3), `« ${t3} » : 480 cité une seule fois`, `« ${clip(m3)} »`);
  });

  // Constat 5. Mutation attrapée : nombre collé à des lettres ou à « / » (« 5G », « B2B »,
  // « 24h », « 7j/7 », « CO2 ») ou après « top » lu comme un chiffre à vérifier ; unité collée
  // (« 1,5M€ ») ignorée à tort ; durée de la période (« sur 12 mois ») ou date (« le 15 mars »)
  // lue comme un chiffre des données.
  section('14. Nombres collés, « top 10 », durées et dates : ignorés', () => {
    const ignored = [
      { data: 'region', title: 'Le Sud mène les forfaits 5G' },
      { data: 'region', title: 'Le Sud mène les ventes B2B' },
      { data: 'region', title: 'Le Sud livre en 24h' },
      { data: 'region', title: 'Le Sud réduit son CO2 plus vite' },
      { data: 'region', title: 'Le Sud mène le top 10 des ventes' },
      { data: 'boutiques', title: 'La Gare prend 42 % des commandes, ouverte 7j/7' },
      { data: 'region', title: 'Le Sud mène depuis le 15 mars' },
      { data: 'region', title: 'Le Sud mène les ventes sur 12 mois' }
    ];
    for (const c of ignored) {
      const r = lint(c.data, c.title);
      check(!r.error && r.rule.length === 0, `« ${c.title} » silencieux`, received(r));
    }
    const glued = lint('agences', 'Lyon réalise 1,8M€ de chiffre d\'affaires');
    check(glued.rule.length === 1, '« 1,8M€ » (unité collée) reste lu et signalé (Lyon : 1 240 k€)', received(glued));
    const gluedOk = lint('agences', 'Lyon réalise 1,24M€ de chiffre d\'affaires');
    check(gluedOk.rule.length === 0, '« 1,24M€ » (unité collée) reconnu', received(gluedOk));
  });

  // Constat 6. Mutation attrapée : score des libellés recalculé pour chaque valeur calculée
  // (0,46 s pour 60 × 5 valeurs avant correction).
  section('15. Coût : moins de 0,1 s pour 60 libellés × 5 séries et un titre faux', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const labels = Array.from({ length: 60 }, (_, i) => `Produit ${i}`);
    const datasets = Array.from({ length: 5 }, (_, k) => ({ label: `Série ${k}`, data: labels.map(() => Math.round(rnd() * 1000)) }));
    /** @param {string} title */
    const spec = title => ({
      targetTemplateId: 'bar-chart-vertical',
      layout: { title, subtitle: 'Ventes, en unités' },
      colorStrategy: { themeName: 'colorbrewer-accessible', metricPolarity: 'NEUTRAL_CATEGORICAL' },
      formattedData: { labels, datasets }
    });
    /** @param {string} title */
    const time = title => {
      let best = Infinity;
      for (let i = 0; i < 3; i++) {
        const t0 = process.hrtime.bigint();
        validateChartSpec(spec(title));
        best = Math.min(best, Number(process.hrtime.bigint() - t0) / 1e6);
      }
      return best;
    };
    const base = time('Le Produit trois mène les ventes');
    const wrongTitle = 'Le Produit 3 vend 123 456,7 unités, 12,3 % de plus, 7 fois';
    const ms = time(wrongTitle);
    const flagged = (validateChartSpec(spec(wrongTitle)).warnings || []).some(/** @param {any} w */ w => w.ruleId === RULE);
    console.log(`  ⏱️  règle sur 60 × 5 valeurs, titre faux : ${(ms - base).toFixed(1)} ms (audit complet ${ms.toFixed(1)} ms, sans chiffre ${base.toFixed(1)} ms)`);
    check(flagged && ms - base < 100, `Titre faux sur 60 × 5 valeurs : signalé en moins de 100 ms (${(ms - base).toFixed(1)} ms)`, flagged ? '' : 'non signalé');
  });

  // Constat 7. Mutation attrapée : règle réglée sur ses propres titres d'essai. Jeu indépendant :
  // titres réalistes de la relecture et titres écrits comme un agent les écrirait, étiquetés
  // juste ou faux par un calcul fait à la main (champ « raison »), jamais par le code de la règle.
  // « exterieur » : chiffre qui ne vient pas des données (objectif, horaire), compté à part.
  /**
   * @param {string} file jeu de titres étiquetés
   * @param {number} floor part minimale de faux signalés, en %
   * @param {string} note rappel du niveau mesuré, affiché avec le garde-fou
   */
  const measureSet = (file, floor, note) => {
    const set = JSON.parse(fs.readFileSync(path.join(FIX, file), 'utf8'));
    /** @param {any} c */
    const run = c => {
      try {
        return auditSpec(buildSpec({ data: path.join(ROOT, c.donnees), title: c.titre, subtitle: c.sousTitre, polarity: c.polarite || 'HIGHER_IS_BETTER', template: c.template }).spec);
      } catch (e) {
        return { error: firstLine(e), rule: [], ruleErrors: [], values: null };
      }
    };
    const rows = set.titres.map(/** @param {any} c */ c => ({ c, r: run(c) }));
    const broken = rows.filter(/** @param {any} x */ x => x.r.error || !['juste', 'faux', 'exterieur'].includes(x.c.etiquette) || !x.c.raison);
    check(broken.length === 0, `Jeu indépendant lisible : ${rows.length} titres, chacun étiqueté avec sa raison`, named(broken.map(/** @param {any} x */ x => `« ${x.c.titre} » : ${x.r.error || 'étiquette ou raison absente'}`)));
    const faux = rows.filter(/** @param {any} x */ x => x.c.etiquette === 'faux');
    const justes = rows.filter(/** @param {any} x */ x => x.c.etiquette === 'juste');
    const ext = rows.filter(/** @param {any} x */ x => x.c.etiquette === 'exterieur');
    const missed = faux.filter(/** @param {any} x */ x => x.r.rule.length === 0);
    const wrong = justes.filter(/** @param {any} x */ x => x.r.rule.length > 0);
    const caught = faux.length - missed.length;
    console.log(`  📏 titres indépendants : faux signalés ${caught} sur ${faux.length} ; justes signalés à tort ${wrong.length} sur ${justes.length}`);
    console.log(`  ℹ️  chiffres extérieurs aux données (non comptés) : ${ext.filter(/** @param {any} x */ x => x.r.rule.length).length} signalés sur ${ext.length}`);
    console.log(`  ℹ️  faux non signalés : ${named(missed.map(/** @param {any} x */ x => `« ${x.c.titre} »`)) || 'aucun'}`);
    console.log(`  ℹ️  justes signalés à tort : ${named(wrong.map(/** @param {any} x */ x => `« ${x.c.titre} » : ${received(x.r)}`)) || 'aucun'}`);
    check(faux.length >= 20 && caught * 100 >= floor * faux.length, `Faux signalés : ${caught} sur ${faux.length}, au moins ${floor} % (${note})`, named(missed.map(/** @param {any} x */ x => `« ${x.c.titre} »`)));
    check(justes.length >= 40 && wrong.length * 100 <= 5 * justes.length, `Justes signalés à tort : ${wrong.length} sur ${justes.length}, au plus 5 %`, named(wrong.map(/** @param {any} x */ x => `« ${x.c.titre} »`)));
  };

  // Garde-fou au niveau mesuré (31 sur 32, 97 %). Réserve : ce jeu a servi à relire les ratés.
  // Il n'est plus indépendant : le chiffre honnête est celui de la section 16 ter.
  section('16. Mesure sur le jeu indépendant (titres-independants.json)', () => {
    measureSet('titres-independants.json', 95, 'mesuré : 97 %, avec réserve');
  });

  // Mutation attrapée : règle réglée sur le premier jeu. Second jeu écrit à l'aveugle par un autre
  // agent, sans lire ni la règle ni ses tests, étiquettes recalculées par script. Garde-fou au
  // niveau mesuré (26 sur 30, 87 %). Réserve : les resserrages 1 à 6 répondent aux familles
  // d'erreurs relevées sur ce jeu, et trois de ses titres ont été lus avant les retouches.
  section('16 bis. Mesure sur le second jeu, écrit à l\'aveugle (titres-independants-2.json)', () => {
    measureSet('titres-independants-2.json', 85, 'mesuré : 87 %, avec réserve');
  });

  // Mutation attrapée : règle réglée sur les deux premiers jeux. Troisième jeu écrit à l'aveugle
  // sur cinq fichiers neufs. Une moitié (rang pair) a été lue pour écrire les règles 7 à 11,
  // l'autre (rang impair) est restée fermée jusqu'à la décision : 11 faux signalés sur 15, aucun
  // juste signalé à tort sur 20. Garde-fou au niveau mesuré sur le jeu entier (24 sur 30, 80 %) :
  // il attrape une régression, il ne dit pas que 80 % suffit (§ Limites connues de la spec).
  section('16 ter. Mesure sur le troisième jeu, données neuves (titres-independants-3.json)', () => {
    measureSet('titres-independants-3.json', 80, 'mesuré : 80 %, 73 % sur la moitié fermée, la cible de 85 % n\'est pas atteinte');
  });

  // Mutation attrapée : exception ou erreur bloquante sur une forme inattendue (null, chaînes,
  // tableaux imbriqués, carte KPI sans valeur) au lieu du silence.
  section('17. Formes inattendues : jamais d\'exception, jamais d\'erreur', () => {
    const odd = [
      { labels: ['a', 'b'], datasets: [{ label: 'x', data: [null, 3] }] },
      { labels: ['a', 'b'], datasets: [{ label: 'x', data: ['1', '2'] }] },
      { labels: ['a', 'b'], datasets: [{ label: 'x', data: [[1, 2], [3, 4]] }] },
      { labels: [null, {}], datasets: [{ label: null, data: [1, 2] }] },
      { labels: ['a', 'b'], datasets: [null] },
      { labels: [], datasets: [{ label: 'x', data: [] }] },
      { labels: ['a'], datasets: [{ label: 'x', data: [0] }] },
      { labels: ['(a+', ')b['], datasets: [{ label: '[x', data: [1, 2] }] },
      { labels: ['a', 'b'], datasets: [{ label: 'x', data: [1e308, 1e308] }] },
      { value: null }, { value: '12' }, { value: 12, historical: null }, { value: 12, budget: 'x' }, { value: 12, target: null }, { value: 12, delta: -100 }, { title: 'KPI sans valeur' }
    ];
    // Règle appelée seule : d'autres contrôles du linter, hors de cette spec, peuvent lever sur ces
    // formes (datasets: [null]).
    const { checkTitleNumbers } = require(path.join(SCRIPTS, 'title-numbers.js'));
    const bad = [];
    for (const fd of odd) {
      try {
        const w = checkTitleNumbers({ title: 'Le a vend 42 de plus en 2025, soit 12 %', subtitle: 'En %', formattedData: fd, templateId: fd.labels ? 'bar-chart-vertical' : 'kpi-standard', family: fd.labels ? '01-comparaison' : '00-kpi-card', periodTokens: /(?:19|20)\d{2}/gu });
        if (w && w.severity !== 'WARNING') bad.push(`${clip(JSON.stringify(fd), 60)} : gravité ${w.severity}`);
      } catch (e) {
        bad.push(`${clip(JSON.stringify(fd), 60)} : exception ${firstLine(e)}`);
      }
    }
    check(bad.length === 0, `${odd.length} formes inattendues : ni exception ni erreur ${RULE}`, named(bad));
  });

  // Ajout du 2026-11-12 (spec, § Sujet en tête de titre et § Libellé reconnu par son début).
  // Mutation attrapée (signalés) : sujet en tête ignoré, un calcul sur d'autres libellés fait
  // passer le titre ; « l'EBIT » non reconnu comme début commun de « EBIT 2024 » et « EBIT 2025 ».
  // Mutation attrapée (silencieux) : agrégats écartés avec les autres libellés ; part ou total du
  // sujet écartés ; sujet restreint aussi quand un second libellé est nommé, ou quand le seul
  // libellé n'est pas en tête ; « l'effet volume » pris pour le sujet ; « EBIT 2025 » seul pris
  // pour le sujet (l'écart 2024 − 2025 refusé).
  section('18. Sujet en tête de titre', () => {
    // Oracle de ce bloc : valeurs permises quand seuls comptent `labels` (null : tous) et les
    // agrégats, de la sorte du nombre (« % » : parts et évolutions ; « points » : écarts ; sans
    // unité : ni part ni évolution). Dénombrements exclus : aucun titre ici n'en cite. Le minimum
    // et le maximum ne sont pas des agrégats (la spec ne les liste pas) : ce sont les valeurs d'un
    // libellé, déjà présentes sous son nom (sur le pont, minimum = masse salariale −3,1).
    /** @type {Record<string, RegExp>} */
    const KINDS = { pct: /^(part|évolution) /, points: /^(écart |étendue$)/, brut: /^(?!part |évolution )/ };
    /** @param {any} r @param {string[]|null} labels @param {string} kind */
    const allowed = (r, labels, kind) => {
      const L = new Set(r.spec ? r.spec.formattedData.labels : []);
      /** @param {string} name */
      const refs = name => name.replace(/^(écart|rapport|évolution|part|total) /, '').replace(/ \(séries\)$/, '').split(' / ').filter(s => L.has(s));
      return (r.values || []).filter(/** @param {any} x */ x => !x.count && KINDS[kind].test(x.name) && (!labels || (!/^(minimum|maximum)$/.test(x.name) && refs(x.name).every(l => labels.includes(l)))));
    };
    const EBIT = ['EBIT 2024', 'EBIT 2025'];
    const signales = [
      { data: 'satisfaction', title: 'Lille gagne 12 points', n: '12', kind: 'points', subject: ['Lille'], what: '12 = Toulouse − Bordeaux en 2023, Lille gagne 16' },
      { data: 'pont', title: 'L\'EBIT recule de 3 M€', n: '3', kind: 'brut', subject: EBIT, what: '3 = masse salariale (−3,1), le recul est de 1,2' },
      { data: 'region', title: 'L\'Ouest creuse l\'écart de 255 ventes', n: '255', kind: 'brut', subject: ['Ouest'], what: '255 = Est − Nord, l\'Ouest est à 870' },
      { data: 'region', title: 'Le Nord pèse 21 % des ventes', n: '21', kind: 'pct', subject: ['Nord'], what: '21 % = part de l\'Est (20,9 %), le Nord pèse 12,2 %' }
    ];
    // `labels` : libellés dont le calcul doit pouvoir venir ; `notWith` : sujet qu'un correctif
    // trop large retiendrait à tort, et qui ne donne pas le nombre (le cas garde donc quelque chose).
    const silencieux = [
      { data: 'satisfaction', title: 'Lille gagne 16 points', n: '16', kind: 'points', labels: ['Lille'], what: 'écart du sujet entre ses deux séries' },
      { data: 'pont', title: 'L\'EBIT recule de 1,2 M€', n: '1,2', kind: 'brut', labels: EBIT, what: '« l\'EBIT » nomme EBIT 2024 et EBIT 2025' },
      { data: 'pont', title: 'L\'EBIT recule de 1,2 M€ malgré l\'effet volume', n: '1,2', kind: 'brut', labels: [...EBIT, 'Effet volume'], what: 'effet volume en contexte' },
      { data: 'region', title: 'Le Sud domine un marché de 2 915 ventes', n: '2 915', kind: 'brut', labels: ['Sud'], what: 'agrégat après un sujet (somme)' },
      { data: 'region', title: 'Le Sud pèse 37 % des ventes', n: '37', kind: 'pct', labels: ['Sud'], what: 'part du sujet (37,05 %)' },
      { data: 'satisfaction', title: 'Lille reste devant Lyon, à 81 en 2025', n: '81', kind: 'brut', labels: ['Lille', 'Lyon'], notWith: ['Lille'], what: 'deux libellés, chiffre du second (Lyon 2025)' },
      { data: 'satisfaction', title: 'Le réseau gagne 12 points grâce à Lille', n: '12', kind: 'points', labels: null, notWith: ['Lille'], what: 'seul libellé hors tête, chiffre d\'autres libellés (Toulouse − Bordeaux)' }
    ];

    const bad = [];
    for (const c of signales) {
      const r = lint(c.data, c.title);
      if (!derivable(allowed(r, null, c.kind), c.n)) bad.push(`signalé « ${c.title} » : ${c.n} ne vient d'aucun libellé (le cas ne prouve pas le sujet)`);
      if (derivable(allowed(r, c.subject, c.kind), c.n)) bad.push(`signalé « ${c.title} » : ${c.n} se déduit du sujet ou d'un agrégat`);
    }
    for (const c of silencieux) {
      const r = lint(c.data, c.title);
      if (!derivable(allowed(r, c.labels, c.kind), c.n)) bad.push(`silencieux « ${c.title} » : ${c.n} ne se déduit pas de ${c.labels ? c.labels.join(', ') : 'tous les libellés'}`);
      if (c.notWith && derivable(allowed(r, c.notWith, c.kind), c.n)) bad.push(`silencieux « ${c.title} » : ${c.n} se déduit aussi de ${c.notWith.join(', ')} seul (garde-fou sans effet)`);
    }
    check(bad.length === 0, `Jeux d'essai du sujet cohérents : ${signales.length} signalés, ${silencieux.length} silencieux`, named(bad));

    for (const c of signales) {
      const r = lint(c.data, c.title);
      const fault = faultyWarning(r, c.title, [c.n]);
      check(!fault, `${c.what} : « ${c.title} » signalé, ${c.n} cité`, fault || '');
    }
    for (const c of silencieux) {
      const r = lint(c.data, c.title);
      check(!r.error && r.rule.length === 0 && r.ruleErrors.length === 0, `${c.what} : « ${c.title} » silencieux`, received(r));
    }
  });

  // Second ajout du 2026-11-12 (spec, § Le chiffre doit répondre à la phrase) : six resserrages.
  // Chaque titre signalé passait avant parce que son chiffre existe ailleurs dans les données
  // (`trap`, calcul de l'ancienne lecture) ; chaque titre silencieux voisin garde le bon calcul.
  //
  // Mutation attrapée, par resserrage (signalés, puis silencieux) :
  // 1. Évolution calculée dans les deux sens entre deux périodes ou depuis le réalisé ; ordre des
  //    colonnes pris pour l'ordre du temps (colonnes « 2025, 2024 ») ; base choisie par la
  //    position de la colonne et non par son nom (« Réalisé, Budget »). Silencieux : bon sens
  //    refusé ; sens imposé aussi entre deux libellés qui ne sont pas des périodes (Ouest, Sud).
  // 2. Rapport comparé à un montant (« 3,7 M€ » = Énergie / Assurances). Silencieux : rapport
  //    retiré aussi devant « fois » ; somme refusée.
  // 3. Médiane ou part cumulée gardées sous un sujet en tête. Silencieux : part du sujet ou
  //    moyenne refusées ; parts cumulées retirées aussi quand le titre nomme deux libellés.
  // 4. Valeur, part ou somme d'une autre série acceptées quand le titre nomme sa série (« en
  //    2025 », « le réalisé »). Silencieux : calcul entre deux séries refusé avec elles.
  // 5. Libellé abrégé (« Le service client ») ou sigle (« Les SI ») non reconnu comme sujet.
  //    Silencieux : sujet abrégé reconnu, mais sa propre valeur refusée.
  // 6. « N sur M » et « N fois » lus comme des nombres ordinaires (« 3 agences sur 7 » accepté
  //    par un écart, « 6 fois » par le nombre de catégories), ou en lettres ignorés (« Six
  //    services sur sept », « près de deux fois »). Silencieux : fraction « une vente sur 8 »
  //    refusée ; « 16 points sur 3 ans » ou « 1,8 M€ sur 3,9 M€ » lus comme des comptages ;
  //    comptage juste en lettres refusé ; « N fois » juste refusé.
  section('20. Le chiffre doit répondre à la phrase', () => {
    const JEU2 = path.join(FIX, 'jeu2');
    // Jeux construits pour ce bloc : colonnes dans l'ordre inverse du temps ou de la référence,
    // et deux trimestres (période qui n'est pas une année : l'ordre des colonnes fait foi).
    const inv = path.join(tmp, 'effectifs-inverses.csv');
    fs.writeFileSync(inv, 'service,2025,2024\nCommercial,157,142\nProduction,296,318\nR&D,104,87\nSupport client,71,63\nLogistique,133,129\nRessources humaines,27,24\nFinance,36,38\n');
    const budInv = path.join(tmp, 'budget-inverse.csv');
    fs.writeFileSync(budInv, 'service,Réalisé,Budget\nParis,1345,1200\nLyon,815,860\nLille,702,640\n');
    const trim = path.join(tmp, 'commandes-trimestres.csv');
    fs.writeFileSync(trim, 'boutique,T1,T2\nGare,200,250\nCentre,160,150\nPort,120,132\n');
    Object.assign(DATA, {
      effectifs: { file: path.join(JEU2, 'effectifs-services.csv') }, // 2024 puis 2025, 7 services
      effectifsInv: { file: inv },
      couts: { file: path.join(JEU2, 'couts-postes.csv') }, // 8 postes, total 3 870 k€
      budgetInv: { file: budInv },
      trimestres: { file: trim }
    });

    // Oracle de ce bloc, écrit depuis les CSV (jamais depuis la règle).
    const E24 = [142, 318, 87, 63, 129, 24, 38];
    const E25 = [157, 296, 104, 71, 133, 27, 36];
    const COUTS = [1847, 593, 412, 354, 268, 236, 87, 73];
    const REGION = [355, 1080, 610, 870]; // Nord, Sud, Est, Ouest
    const BOUTIQUES = [291, 174, 236]; // Gare, Centre, Port
    const SAT23 = [68, 72, 70, 77, 79, 65, 74];
    const SAT25 = [84, 81, 79, 78, 76, 73, 70];
    /** @param {number[]} s */
    const sum = s => s.reduce((a, b) => a + b, 0);
    /** @param {number[]} s */
    const median = s => { const t = [...s].sort((a, b) => a - b); const m = Math.floor(t.length / 2); return t.length % 2 ? t[m] : (t[m - 1] + t[m]) / 2; };
    /** Évolution de `from` vers `to`, en %. @param {number} from @param {number} to */
    const evo = (from, to) => ((to - from) / Math.abs(from)) * 100;
    const hausses = E24.filter((v, i) => E25[i] > v).length; // services qui renforcent leurs équipes
    const baisses = E24.filter((v, i) => E25[i] < v).length;
    const reculs = SAT23.filter((v, i) => SAT25[i] < v).length; // agences qui reculent
    const progres = SAT23.filter((v, i) => SAT25[i] > v).length;

    // Valeurs permises (comme en section 18) : `labels` (null : tous) et les agrégats, de la sorte
    // du nombre, moins `exclude` (le calcul que le resserrage retire). « pctSerie » : « % » dans
    // une série en %, où une valeur brute se compare aussi au « % » (écarts exclus : des points).
    /** @type {Record<string, RegExp>} */
    const KINDS = { pct: /^(part|évolution) /, brut: /^(?!part |évolution )/, pctSerie: /^(?!écart |rapport |étendue$)/ };
    /** @param {any} r @param {string[]|null} labels @param {string} kind @param {RegExp|null} exclude */
    const allowed = (r, labels, kind, exclude) => {
      const L = new Set(r.spec ? r.spec.formattedData.labels : []);
      /** @param {string} name */
      const refs = name => name.replace(/^(écart|rapport|évolution|part|total) /, '').replace(/ \(séries\)$/, '').split(' / ').filter(s => L.has(s));
      return (r.values || []).filter(/** @param {any} x */ x => !x.count && KINDS[kind].test(x.name) && !(exclude && exclude.test(x.name)) && (!labels || (!/^(minimum|maximum)$/.test(x.name) && refs(x.name).every(l => labels.includes(l)))));
    };
    /** @param {number[]} vs */
    const asValues = vs => vs.map(v => ({ name: 'calcul', v }));
    const EBIT = ['EBIT 2024', 'EBIT 2025'];
    const SC = 'Service client et relation usagers';
    const SI = 'Systèmes d information';

    // `trap` : calcul qui faisait passer le titre ; `truth` : calculs justes voisins, qui ne
    // donnent pas le nombre ; `exclude` : nom du calcul retiré dans l'oracle générique.
    // `word` : nombre écrit en lettres dans le titre (le message doit le citer tel qu'écrit).
    const signales = [
      // 1. Sens d'une évolution.
      { data: 'effectifs', title: 'La R&D progresse de 16 %', n: '16', kind: 'pct', subject: ['R&D'], exclude: /^évolution /, trap: evo(104, 87), truth: [evo(87, 104)], what: '1. 17 / 104 (sens inverse), la hausse est de 17 / 87' },
      { data: 'effectifsInv', title: 'La R&D progresse de 16 %', n: '16', kind: 'pct', subject: ['R&D'], exclude: /^évolution /, trap: evo(104, 87), truth: [evo(87, 104)], what: '1. colonnes « 2025, 2024 » : la plus petite année reste l\'ancienne' },
      { data: 'budget', title: 'Paris dépasse son budget de 11 %', n: '~11', kind: 'pct', subject: ['Paris'], exclude: /^évolution /, trap: evo(1345, 1200), truth: [evo(1200, 1345)], what: '1. 145 / 1 345 (base : le réalisé), la base est le budget' },
      { data: 'budgetInv', title: 'Paris dépasse son budget de 11 %', n: '~11', kind: 'pct', subject: ['Paris'], exclude: /^évolution /, trap: evo(1345, 1200), truth: [evo(1200, 1345)], what: '1. colonnes « Réalisé, Budget » : la base reste le budget' },
      { data: 'pont', title: 'L\'EBIT recule de 6,9 %', n: '6,9', kind: 'pct', subject: EBIT, exclude: /^évolution /, trap: evo(17.4, 18.6), truth: [evo(18.6, 17.4)], what: '1. 1,2 / 17,4 (de EBIT 2025 vers EBIT 2024), le recul est de 1,2 / 18,6' },
      { data: 'trimestres', title: 'La Gare progresse de 20 %', n: '20', kind: 'pct', subject: ['Gare'], exclude: /^évolution /, trap: evo(250, 200), truth: [evo(200, 250)], what: '1. colonnes « T1, T2 » : de T1 vers T2' },
      // 2. Un rapport n'a pas d'unité.
      { data: 'couts', title: 'Les coûts totaux s\'élèvent à 3,7 M€', n: '3,7', kind: 'brut', subject: null, exclude: /^rapport /, trap: 268 / 73, truth: [sum(COUTS)], what: '2. 3,7 = Énergie / Assurances, le total est 3 870 k€' },
      // 3. Sous un sujet en tête, médiane, étendue et parts cumulées ne comptent pas.
      { data: 'couts', title: 'Les salaires absorbent 52 % des coûts', n: '52', kind: 'pct', subject: ['Salaires'], exclude: /^part des /, trap: ((sum(COUTS) - 1847) / sum(COUTS)) * 100, truth: [(1847 / sum(COUTS)) * 100], what: '3. 52 % = part cumulée des sept plus petits postes, les salaires pèsent 48 %' },
      { data: 'couts', title: 'Le marketing coûte 311 k€', n: '311', kind: 'brut', subject: ['Marketing'], exclude: /^médiane$/, trap: median(COUTS), truth: [354], what: '3. 311 = médiane des postes, le marketing coûte 354' },
      { data: 'pont', title: 'L\'EBIT recule de 2 M€', n: '2', kind: 'brut', subject: EBIT, exclude: /^médiane$/, trap: median([18.6, 4.2, 1.8, -2.7, -3.1, -1.4, 17.4]), truth: [18.6 - 17.4], what: '3. 2 = médiane des étapes (1,8), le recul est de 1,2' },
      // 4. Série nommée.
      { data: 'effectifs', title: 'La Production représente 40 % des effectifs en 2025', n: '40', kind: 'pct', subject: ['Production'], exclude: /^part (Production$|des 1 )/, trap: (318 / sum(E24)) * 100, truth: [(296 / sum(E25)) * 100], what: '4. 40 % = part de 2024, celle de 2025 est 36 %' },
      { data: 'effectifs', title: 'Les effectifs totalisent 801 personnes en 2025', n: '801', kind: 'brut', subject: null, exclude: /^somme$/, trap: sum(E24), truth: [sum(E25)], what: '4. 801 = total de 2024, celui de 2025 est 824' },
      { data: 'satisfaction', title: 'Lille atteint 68 en 2025', n: '68', kind: 'brut', subject: ['Lille'], exclude: /^Lille$/, trap: 68, truth: [84], what: '4. 68 = Lille en 2023, 84 en 2025' },
      { data: 'budget', title: 'Le réalisé de Lille atteint 640 k€', n: '640', kind: 'brut', subject: null, exclude: /^(Lille|minimum)$/, trap: 640, truth: [702], what: '4. 640 = budget de Lille, le réalisé est 702' },
      // 5. Libellé abrégé en tête.
      { data: 'ecarts', title: 'Le service client reste 15,7 % sous son budget', n: '15,7', kind: 'pctSerie', subject: [SC], exclude: null, trap: 15.7, truth: [12.5], what: '5. « Le service client » : 15,7 est l\'écart des systèmes d\'information' },
      { data: 'ecarts', title: 'Les SI dépassent leur budget de 8,3 %', n: '8,3', kind: 'pctSerie', subject: [SI], exclude: null, trap: 8.3, truth: [15.7], what: '5. sigle « SI » : 8,3 est l\'écart de la logistique' },
      // 6. Comptages et facteurs.
      { data: 'effectifs', title: 'Six services sur sept renforcent leurs équipes', n: '6', word: 'six', near: hausses, kind: 'count', subject: null, exclude: null, trap: null, truth: [hausses, baisses, E24.length, 2], what: `6. en lettres : ${hausses} services sur ${E24.length} renforcent leurs équipes` },
      { data: 'satisfaction', title: '3 agences sur 7 reculent', n: '3', near: reculs, kind: 'count', subject: null, exclude: null, trap: SAT23[4] - SAT25[4], truth: [reculs, progres, SAT23.length, 2], what: `6. 3 = écart de Nantes, ${reculs} agences reculent` },
      { data: 'region', title: 'Une vente sur 2 se fait dans le Nord', n: '2', kind: 'count', subject: null, exclude: null, trap: 870 / 355, truth: [REGION.length, 1, ...REGION.map(v => sum(REGION) / v)], what: '6. 2 = rapport Ouest / Nord, une vente sur 8 se fait dans le Nord' },
      { data: 'marques', title: 'Gamma vend près de deux fois plus qu\'Epsilon', n: '~2', word: 'deux', kind: 'ratio', subject: null, exclude: null, trap: null, truth: [190 / 105], what: '6. en lettres : Gamma / Epsilon = 1,81, à plus de 5 % de 2' },
      { data: 'marques', title: 'Alpha vend 6 fois plus que Zeta', n: '6', kind: 'ratio', subject: null, exclude: null, trap: 6, truth: [270 / 60], what: '6. 6 = nombre de marques, Alpha / Zeta = 4,5' },
      // `loose` : la spec ne dit pas lequel de N ou M le message cite ; un avertissement suffit.
      { data: 'boutiques', title: 'Sept commandes sur dix passent par la Gare', n: '10', loose: true, kind: 'count', subject: null, exclude: null, trap: null, truth: [3, 1, ...BOUTIQUES.map(v => (7 * sum(BOUTIQUES)) / v)], what: '6. en lettres : 7 sur 10 (70 %), la Gare pèse 41,5 % des commandes' }
    ];
    const silencieux = [
      { data: 'effectifs', title: 'La R&D progresse de 20 %', n: '20', via: evo(87, 104), what: '1. évolution de 2024 vers 2025 (19,5 %)' },
      { data: 'effectifsInv', title: 'La R&D progresse de 20 %', n: '20', via: evo(87, 104), what: '1. colonnes « 2025, 2024 » : de 2024 vers 2025' },
      { data: 'budget', title: 'Paris dépasse son budget de 12 %', n: '~12', via: evo(1200, 1345), what: '1. écart rapporté au budget (12,1 %)' },
      { data: 'budgetInv', title: 'Paris dépasse son budget de 12 %', n: '~12', via: evo(1200, 1345), what: '1. colonnes « Réalisé, Budget » : base le budget' },
      { data: 'pont', title: 'L\'EBIT recule de 6,5 %', n: '6,5', via: evo(18.6, 17.4), what: '1. de EBIT 2024 vers EBIT 2025 (−6,45 %)' },
      { data: 'trimestres', title: 'La Gare progresse de 25 %', n: '25', via: evo(200, 250), what: '1. de T1 vers T2' },
      { data: 'region', title: 'L\'Ouest reste 19 % sous le Sud', n: '19', via: evo(1080, 870), what: '1. deux libellés qui ne sont pas des périodes : les deux sens comptent (−19,4 %)' },
      { data: 'couts', title: 'Les coûts totaux s\'élèvent à 3,9 M€', n: '3,9', via: sum(COUTS), what: '2. somme (3 870 k€)' },
      { data: 'couts', title: 'Les salaires coûtent 3,1 fois la sous-traitance', n: '3,1', via: 1847 / 593, what: '2. rapport devant « fois » (3,11)' },
      { data: 'region', title: 'Le Sud vend 3 fois plus que le Nord', n: '3', via: 1080 / 355, what: '2. rapport devant « fois » (3,04)' },
      { data: 'couts', title: 'Les salaires absorbent 48 % des coûts', n: '48', via: (1847 / sum(COUTS)) * 100, what: '3. part du sujet (47,7 %)' },
      { data: 'couts', title: 'Le marketing coûte 354 k€', n: '354', via: 354, what: '3. valeur du sujet' },
      { data: 'couts', title: 'Les salaires écrasent une moyenne de 484 k€ par poste', n: '484', via: sum(COUTS) / COUTS.length, what: '3. moyenne après un sujet (483,75)' },
      { data: 'marques', title: 'Alpha et Beta font 48,5 % des ventes', n: '48,5', via: ((270 + 215) / 1000) * 100, what: '3. deux libellés nommés : part cumulée des deux plus grandes gardée' },
      { data: 'effectifs', title: 'La Production représente 36 % des effectifs en 2025', n: '36', via: (296 / sum(E25)) * 100, what: '4. part dans la série nommée (35,9 %)' },
      { data: 'effectifs', title: 'La R&D progresse de 20 % en 2025', n: '20', via: evo(87, 104), what: '4. calcul entre deux séries, avec « en 2025 »' },
      { data: 'effectifs', title: 'Les effectifs totalisent 824 personnes en 2025', n: '824', via: sum(E25), what: '4. somme de la série nommée' },
      { data: 'satisfaction', title: 'Lille atteint 84 en 2025', n: '84', via: 84, what: '4. valeur de la série nommée' },
      { data: 'budget', title: 'Le réalisé de Lille atteint 702 k€', n: '702', via: 702, what: '4. valeur de la série nommée (« le réalisé »)' },
      { data: 'ecarts', title: 'Le service client reste 12,5 % sous son budget', n: '12,5', via: 12.5, what: '5. sujet abrégé, sa propre valeur' },
      { data: 'ecarts', title: 'Les SI dépassent leur budget de 15,7 %', n: '15,7', via: 15.7, what: '5. sigle, sa propre valeur' },
      { data: 'effectifs', title: 'Cinq services sur sept renforcent leurs équipes', n: '5', via: hausses, what: '6. comptage juste en lettres' },
      { data: 'satisfaction', title: '2 agences sur 7 reculent', n: '2', via: reculs, what: '6. comptage juste en chiffres' },
      { data: 'region', title: 'Une vente sur 8 se fait dans le Nord', n: '8', via: sum(REGION) / 355, what: '6. fraction : part du Nord 12,2 %, 100 / 12,2 = 8,2' },
      { data: 'marques', title: 'Beta vend près de deux fois plus qu\'Epsilon', n: '~2', via: 215 / 105, what: '6. « près de deux fois » pour 2,05' },
      { data: 'marques', title: 'Alpha vend 4,5 fois plus que Zeta', n: '4,5', via: 270 / 60, what: '6. « N fois » juste' },
      { data: 'satisfaction', title: 'Lille gagne 16 points sur 3 ans', n: '16', via: 84 - 68, what: '6. « 16 points sur 3 ans » n\'est pas un comptage' },
      { data: 'couts', title: 'Les salaires pèsent 1,8 M€ sur 3,9 M€ de coûts', n: '1,8', via: 1847, what: '6. « sur » après une unité : pas un comptage' },
      { data: 'boutiques', title: 'Quatre commandes sur dix passent par la Gare', n: '10', via: (4 * sum(BOUTIQUES)) / 291, what: '6. fraction en lettres : 4 sur 10 pour une part de 41,5 % (4 × 100 / 41,5 = 9,6)' },
      { data: 'region', title: 'Le Sud réalise 1 080 ventes sur 2 915', n: '1 080', via: 1080, n2: '2 915', via2: sum(REGION), what: '6. au-delà de 20 : nombres ordinaires (valeur et somme)' }
    ];

    const bad = [];
    for (const c of signales) {
      const r = lint(c.data, c.title);
      if (r.error) { bad.push(`« ${c.title} » : construction, ${r.error}`); continue; }
      if (c.trap !== null && !derivable(asValues([c.trap]), c.n)) bad.push(`signalé « ${c.title} » : le piège ${c.trap} ne donne pas ${c.n} (le cas ne prouve pas le resserrage)`);
      if (derivable(asValues(c.truth), c.n)) bad.push(`signalé « ${c.title} » : ${c.n} se déduit d'un calcul juste`);
      if (c.kind in KINDS && derivable(allowed(r, c.subject, c.kind, c.exclude), c.n)) bad.push(`signalé « ${c.title} » : ${c.n} se déduit d'un autre calcul permis`);
    }
    for (const c of silencieux) {
      const r = lint(c.data, c.title);
      if (r.error) { bad.push(`« ${c.title} » : construction, ${r.error}`); continue; }
      if (!derivable(asValues([c.via]), c.n)) bad.push(`silencieux « ${c.title} » : ${c.n} ne vient pas de ${c.via}`);
      const c2 = /** @type {any} */ (c);
      if (c2.n2 && !derivable(asValues([c2.via2]), c2.n2)) bad.push(`silencieux « ${c.title} » : ${c2.n2} ne vient pas de ${c2.via2}`);
    }
    check(bad.length === 0, `Jeux d'essai du bloc 20 cohérents : ${signales.length} signalés, ${silencieux.length} silencieux`, named(bad));

    for (const c of signales) {
      const r = lint(c.data, c.title);
      /** @type {string|null} */
      let fault;
      if (c.loose) {
        fault = r.error ? `construction : ${r.error}`
          : r.ruleErrors.length ? `${RULE} rangé en erreur`
            : r.rule.length !== 1 ? `${r.rule.length} avertissement(s) ${RULE} (attendu : 1) : ${received(r)}` : null;
      } else if (c.word || c.near !== undefined) {
        // En lettres, ou comptage dont la valeur proche (libellés qui montent ou reculent) n'est
        // pas dans l'oracle commun : un avertissement, qui cite le nombre tel qu'écrit et la
        // valeur proche attendue.
        const text = r.rule.length === 1 ? norm(textOf(r.rule[0])) : '';
        const cited = c.word ? new RegExp(`(^|[^\\p{L}])${c.word}([^\\p{L}]|$)`, 'iu').test(text) : numbersIn(text).some(t => t.value === valueOf(c.n));
        fault = r.error ? `construction : ${r.error}`
          : r.ruleErrors.length ? `${RULE} rangé en erreur`
            : r.rule.length !== 1 ? `${r.rule.length} avertissement(s) ${RULE} (attendu : 1) : ${received(r)}`
              : !cited ? `ne cite pas « ${c.word || c.n} » : « ${clip(text)} »`
                : c.near !== undefined && !numbersIn(text).some(t => t.value === c.near) ? `ne cite pas la valeur proche ${c.near} : « ${clip(text)} »`
                  : null;
      } else fault = faultyWarning(r, c.title, [c.n.replace('~', '')]);
      check(!fault, `${c.what} : « ${c.title} » signalé`, fault || '');
    }
    for (const c of silencieux) {
      const r = lint(c.data, c.title);
      check(!r.error && r.rule.length === 0 && r.ruleErrors.length === 0, `${c.what} : « ${c.title} » silencieux`, received(r));
    }
  });

  // Troisième ajout du 2026-11-12 (spec, § Données neuves) : règles 7 à 10, sur les CSV du
  // dossier jeu3 (données seules, jamais la liste des titres).
  //
  // Mutation attrapée, par règle (signalés, puis silencieux) :
  // 7. Doute accordé à la somme, à une série hors de −100 à 100, ou malgré une monnaie dans le
  //    sous-titre ou le nom de la série. Silencieux : valeur d'un libellé, moyenne, médiane ou
  //    maximum refusés devant « % » quand la série ne dit pas son unité.
  // 8. Fin de libellé non reconnue (« Roanne » pour « Usine de Roanne », « Annecy » pour
  //    « Usine d Annecy », deux libellés nommés par leur fin) : aucun sujet, tout passe.
  //    Silencieux : sujet reconnu mais sa valeur refusée ; libellés « Ligne N » cassés.
  // 9. Écart entre deux libellés du milieu accepté quand le titre n'en nomme aucun. Silencieux :
  //    écart qui touche le plus grand ou le plus petit refusé ; règle appliquée aussi à une
  //    série temporelle ; ou à un titre qui nomme les deux libellés.
  // 10. Facteur 1 000 toléré alors que le sous-titre fixe l'échelle (« 201 M€ » pour 201 k€,
  //    « 1,7 milliard » pour 1 712 milliers). Silencieux : bonne échelle refusée ; tolérance
  //    retirée aussi quand les données ne disent pas leur échelle.
  section('21. Données neuves : pourcentages non déclarés, fins de libellé, écarts sans nom, échelle', () => {
    const JEU3 = path.join(FIX, 'jeu3');
    const prodNomKe = path.join(tmp, 'ecarts-production-ke.csv');
    fs.writeFileSync(prodNomKe, fs.readFileSync(path.join(JEU3, 'ecarts-production.csv'), 'utf8').replace(/^usine,ecart/, 'usine,Écart (k€)'));
    const pays = path.join(tmp, 'visiteurs-pays.csv');
    fs.writeFileSync(pays, 'pays,Visiteurs\nFrance,1712\nEspagne,1260\nItalie,1185\n');
    const PROD = path.join(JEU3, 'ecarts-production.csv');
    const TRAV = path.join(JEU3, 'budget-travaux.csv');
    Object.assign(DATA, {
      production: { file: PROD }, // écarts au plan de 8 usines, sans unité
      productionPct: { file: PROD, subtitle: 'Écart au plan, en %' },
      productionKe: { file: PROD, subtitle: 'Écart au plan, en k€' },
      productionNomKe: { file: prodNomKe },
      energie: { file: path.join(JEU3, 'energie-sites.csv') }, // 152,9 à 519,8 MWh, sans unité
      ponctualite: { file: path.join(JEU3, 'ponctualite-lignes.csv') }, // 7 lignes, 2024 et 2026
      musee: { file: path.join(JEU3, 'visites-musee.csv') }, // série mensuelle
      travaux: { file: TRAV, subtitle: 'Coûts des travaux, en k€' },
      travauxSans: { file: TRAV },
      paysMilliers: { file: pays, subtitle: 'Visiteurs, en milliers' },
      paysMillions: { file: pays, subtitle: 'Visiteurs, en millions' }
    });

    // Oracle de ce bloc, écrit depuis les CSV.
    const P = [-6.8, 3.4, 11.2, -2.7, -9.5, 1.9, 7.6, -1.1]; // Valenciennes, Cholet, Dole, Annecy, Roanne, Vierzon, Saint-Nazaire, Figeac
    const EN = [412.6, 287.3, 519.8, 198.4, 344.1, 263.7, 152.9]; // Rennes, Angers, Brest, Caen, Tours, Le Mans, Vannes
    const PO24 = [82.4, 76.9, 91.2, 68.5, 85.7, 73.1, 79.6];
    const PO26 = [88.1, 79.3, 89.6, 77.8, 86.2, 71.4, 84.9];
    const MU = [8412, 9137, 11248, 14963, 16210, 15487, 22746, 25391, 13802, 12069, 9584, 10273];
    const TB = [1480, 735, 512, 960, 388, 214];
    const TR = [1622, 688, 579, 1034, 341, 226];
    /** @param {number[]} s */
    const sum = s => s.reduce((a, b) => a + b, 0);
    /** @param {number[]} s */
    const mean = s => sum(s) / s.length;
    /** @param {number[]} s */
    const median = s => { const t = [...s].sort((a, b) => a - b); const m = Math.floor(t.length / 2); return t.length % 2 ? t[m] : (t[m - 1] + t[m]) / 2; };
    /** @param {number} from @param {number} to */
    const evo = (from, to) => ((to - from) / Math.abs(from)) * 100;
    /** Index de toutes les paires (i, j), i ≠ j, que `keep` garde. @param {number} n @param {(i: number, j: number) => boolean} keep */
    const idxPairs = (n, keep) => { const out = []; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j && keep(i, j)) out.push([i, j]); return out; };
    const ALL = () => true;
    /** @param {number[]} s @param {(i: number, j: number) => boolean} [keep] */
    const ecarts = (s, keep = ALL) => idxPairs(s.length, keep).map(([i, j]) => s[i] - s[j]);
    /** @param {number[]} s @param {(i: number, j: number) => boolean} [keep] */
    const evos = (s, keep = ALL) => idxPairs(s.length, keep).filter(([, j]) => s[j]).map(([i, j]) => evo(s[j], s[i]));
    /** @param {number[]} s @param {number[]} [only] */
    const parts = (s, only) => s.map((v, i) => ({ v, i })).filter(x => !only || only.includes(x.i)).map(x => (x.v / sum(s)) * 100);
    /** Parts cumulées des plus grandes et des plus petites. @param {number[]} s */
    const cumParts = s => [[...s].sort((a, b) => b - a), [...s].sort((a, b) => a - b)].flatMap(o => o.map((_, k) => (sum(o.slice(0, k + 1)) / sum(s)) * 100));
    /** Paires d'une série où l'un des deux est le plus grand ou le plus petit. @param {number[]} s */
    const extreme = s => /** @param {number} i @param {number} j */ (i, j) => [i, j].some(k => s[k] === Math.max(...s) || s[k] === Math.min(...s));
    /** @param {number[]} only */
    const among = only => /** @param {number} i @param {number} j */ (i, j) => only.includes(i) && only.includes(j);
    /** @param {number[]} only */
    const touching = only => /** @param {number} i @param {number} j */ (i, j) => only.includes(i) || only.includes(j);
    /** @param {number[]} vs */
    const asValues = vs => vs.map(v => ({ name: 'calcul', v }));
    const crossPO = PO26.map((v, i) => v - PO24[i]);

    // `trap` : calcul qui faisait passer le titre (null : il était déjà signalé ou lu autrement) ;
    // `pool` : tout ce que la nouvelle lecture permet, de la sorte du nombre ; aucun ne donne `n`.
    // `fixed` : échelle fixée par les données, valeur exacte que le nombre devrait égaler.
    const signales = [
      // 7. Pourcentages non déclarés.
      { data: 'production', title: 'Roanne accuse le plus gros retard, à 8,5 % sous le plan', n: '8,5', trap: null, pool: [...P, mean(P), median(P), ...parts(P), ...cumParts(P), ...evos(P)], what: '7. aucune usine à 8,5 (Roanne à −9,5)' },
      { data: 'production', title: 'Les écarts au plan cumulent 4 %', n: '4', trap: sum(P), pool: [...P, mean(P), median(P), ...parts(P), ...cumParts(P), ...evos(P)], what: '7. la somme (4,0) ne profite pas du doute' },
      { data: 'energie', title: 'Tours pèse 344 %', n: '344', trap: 344.1, pool: [...parts(EN), ...cumParts(EN), ...evos(EN)], what: '7. série hors de −100 à 100 : 344,1 MWh n\'est pas un %' },
      { data: 'productionKe', title: 'Roanne accuse le plus gros retard, à 9,5 % sous le plan', n: '9,5', trap: 9.5, pool: [...parts(P), ...cumParts(P), ...evos(P)], what: '7. sous-titre « en k€ » : pas de doute' },
      { data: 'productionNomKe', title: 'Roanne accuse le plus gros retard, à 9,5 % sous le plan', n: '9,5', trap: 9.5, pool: [...parts(P), ...cumParts(P), ...evos(P)], what: '7. série « Écart (k€) » : pas de doute' },
      // 8. Libellés au début commun.
      { data: 'productionPct', title: 'Roanne accuse le plus gros retard, à 6,8 % sous le plan', n: '6,8', trap: 6.8, pool: [P[4], mean(P), sum(P), ...parts(P, [4]), ...evos(P, touching([4]))], what: '8. « Roanne » sujet : 6,8 est l\'écart de Valenciennes (série en %)' },
      { data: 'production', title: 'Roanne accuse le plus gros retard, à 6,8 % sous le plan', n: '6,8', trap: 6.8, pool: [P[4], mean(P), median(P), ...parts(P, [4]), ...evos(P, touching([4]))], what: '8. « Roanne » sujet, série sans unité (exemple de la spec)' },
      { data: 'productionPct', title: 'Cholet et Vierzon dépassent leur plan de 3,4 % et 7,6 %', n: '~7,6', trap: 7.6, pool: [P[1], P[5], mean(P), median(P), sum(P), ...parts(P, [1, 5]), ...evos(P, among([1, 5]))], what: '8. deux libellés nommés par leur fin : 7,6 est Saint-Nazaire' },
      { data: 'productionPct', title: 'Annecy reste 1,1 % sous le plan', n: '1,1', trap: 1.1, pool: [P[3], mean(P), sum(P), ...parts(P, [3]), ...evos(P, touching([3]))], what: '8. « Annecy » pour « Usine d Annecy » : 1,1 est Figeac' },
      { data: 'ponctualite', title: 'La Ligne 4 gagne 5,7 points', n: '5,7', trap: crossPO[0], pool: [crossPO[3], ...ecarts(PO24, touching([3])), ...ecarts(PO26, touching([3])), sum(PO26) - sum(PO24)], what: '8. « Ligne 4 » nommée en entier, inchangée : 5,7 est la Ligne 1' },
      // 9. Écart sans nom.
      { data: 'ponctualite', title: 'La ponctualité moyenne gagne 3,8 points', n: '3,8', trap: PO24[1] - PO24[5], pool: [...ecarts(PO24, extreme(PO24)), ...ecarts(PO26, extreme(PO26)), ...crossPO, sum(PO26) - sum(PO24), mean(PO26) - mean(PO24)], what: '9. 3,8 = Ligne 2 − Ligne 6 en 2024 (deux lignes du milieu), la moyenne gagne 2,8' },
      { data: 'ponctualite', title: 'La Ligne 2 devance la Ligne 6 de 2,7 points en 2024', n: '2,7', trap: PO24[6] - PO24[1], pool: [...ecarts(PO24, among([1, 5])), ...ecarts(PO26, among([1, 5])), crossPO[1], crossPO[5], PO24[1] - PO26[5], PO26[1] - PO24[5]], what: '9. deux libellés nommés, inchangé : 2,7 est Ligne 7 − Ligne 2' },
      { data: 'musee', title: 'Les visites bondissent de 7 300 entre juin et juillet', n: '7 300', trap: null, pool: [...MU.slice(1).map((v, i) => v - MU[i]), MU[11] - MU[0], Math.max(...MU) - Math.min(...MU)], what: '9. série temporelle : écart voisin faux (7 259)' },
      // 10. Échelle écrite.
      { data: 'travaux', title: 'Les travaux coûtent 201 M€ de plus que prévu', n: '201', trap: sum(TR) - sum(TB), fixed: 201000, what: '10. sous-titre « en k€ » : 201 M€ vaudrait 201 000 k€' },
      { data: 'paysMilliers', title: 'La France attire 1,7 milliard de visiteurs', n: '1,7', trap: 1712 / 1000, fixed: 1.7e6, what: '10. données en milliers : 1,7 milliard vaudrait 1,7 million de milliers' },
      { data: 'paysMillions', title: 'La France attire 1,7 million de visiteurs', n: '1,7', trap: 1712 / 1000, fixed: 1.7, what: '10. données en millions : la France attire 1 712 millions' }
    ];
    const silencieux = [
      { data: 'production', title: 'Roanne accuse le plus gros retard, à 9,5 % sous le plan', n: '9,5', via: P[4], what: '7. valeur d\'un libellé, série sans unité (exemple de la spec)' },
      { data: 'production', title: 'L\'Usine de Dole affiche 11,2 % au-dessus du plan', n: '11,2', via: P[2], what: '7. valeur d\'un libellé nommé en entier' },
      { data: 'production', title: 'En moyenne, les usines sont 0,5 % au-dessus du plan', n: '0,5', via: mean(P), what: '7. moyenne' },
      { data: 'production', title: 'L\'écart médian au plan est de 0,4 %', n: '0,4', via: median(P), what: '7. médiane' },
      { data: 'production', title: 'Le meilleur écart au plan atteint 11,2 %', n: '11,2', via: Math.max(...P), what: '7. maximum, aucun libellé nommé' },
      { data: 'energie', title: 'Tours pèse 16 % de la consommation', n: '16', via: parts(EN)[4], what: '7. part, série hors de −100 à 100' },
      { data: 'productionPct', title: 'Roanne accuse le plus gros retard, à 9,5 % sous le plan', n: '9,5', via: P[4], what: '8. sujet par la fin du libellé, sa propre valeur' },
      { data: 'productionPct', title: 'Cholet et Vierzon dépassent leur plan de 3,4 % et 1,9 %', n: '3,4', via: P[1], n2: '1,9', via2: P[5], what: '8. deux libellés nommés par leur fin (exemple de la spec)' },
      { data: 'productionPct', title: 'Annecy reste 2,7 % sous le plan', n: '2,7', via: P[3], what: '8. « Annecy » pour « Usine d Annecy »' },
      { data: 'ponctualite', title: 'La Ligne 4 gagne 9,3 points', n: '9,3', via: crossPO[3], what: '8. « Ligne 4 » : la fin est un nombre seul, le libellé entier reste le nom' },
      { data: 'ponctualite', title: 'La meilleure ligne devance la moins bonne de 22,7 points', n: '22,7', via: Math.max(...PO24) - Math.min(...PO24), what: '9. écart entre le plus grand et le plus petit (exemple de la spec)' },
      { data: 'ponctualite', title: 'La meilleure ligne devance la deuxième de 5,5 points', n: '5,5', via: PO24[2] - PO24[4], what: '9. écart qui touche le plus grand (Ligne 3 − Ligne 5 en 2024)' },
      { data: 'ponctualite', title: 'La Ligne 2 devance la Ligne 6 de 3,8 points en 2024', n: '3,8', via: PO24[1] - PO24[5], what: '9. les deux libellés nommés : écart du milieu accepté' },
      { data: 'ponctualite', title: 'La ponctualité moyenne gagne 2,8 points', n: '2,8', via: mean(PO26) - mean(PO24), what: '9. écart entre les moyennes des deux séries (2,8 est aussi Ligne 1 − Ligne 7 en 2024, écart du milieu refusé)' },
      { data: 'musee', title: 'Les visites bondissent de 7 259 entre juin et juillet', n: '7 259', via: MU[6] - MU[5], what: '9. série temporelle : écart entre deux mois voisins du milieu, inchangé' },
      { data: 'travaux', title: 'Les travaux coûtent 201 k€ de plus que prévu', n: '201', via: sum(TR) - sum(TB), what: '10. même échelle que le sous-titre' },
      { data: 'travaux', title: 'Les travaux coûtent 0,2 M€ de plus que prévu', n: '0,2', via: sum(TR) - sum(TB), what: '10. 201 k€ écrits en M€' },
      { data: 'travauxSans', title: 'Les travaux coûtent 0,2 M€ de plus que prévu', n: '0,2', via: sum(TR) - sum(TB), what: '10. sans échelle dite : facteur 1 000 toléré' },
      { data: 'travauxSans', title: 'Les travaux coûtent 201 k€ de plus que prévu', n: '201', via: sum(TR) - sum(TB), what: '10. sans échelle dite : inchangé' },
      { data: 'travauxSans', title: 'Les travaux coûtent 201 M€ de plus que prévu', n: '201', via: sum(TR) - sum(TB), what: '10. sans échelle dite : facteur 1 000 toléré (comportement actuel)' },
      { data: 'paysMilliers', title: 'La France attire 1,7 million de visiteurs', n: '1,7', via: 1712, what: '10. 1 712 milliers = 1,7 million' },
      { data: 'paysMillions', title: 'La France attire 1,7 milliard de visiteurs', n: '1,7', via: 1712, what: '10. 1 712 millions = 1,7 milliard' }
    ];

    const bad = [];
    for (const c of [...signales, ...silencieux]) {
      const r = lint(c.data, c.title);
      if (r.error || !r.values) bad.push(`« ${c.title} » : ${r.error ? `construction, ${r.error}` : 'forme non lue par l\'oracle'}`);
    }
    for (const c of signales) {
      const s = /** @type {any} */ (c);
      if (s.trap !== null && !derivable(asValues([s.trap]), c.n)) bad.push(`signalé « ${c.title} » : le piège ${s.trap} ne donne pas ${c.n}`);
      if (s.pool && derivable(asValues(s.pool), c.n)) bad.push(`signalé « ${c.title} » : ${c.n} se déduit d'un calcul permis`);
      if (s.fixed !== undefined) {
        const r = lint(c.data, c.title);
        const tol = 0.5 * 10 ** -numbersIn(c.n)[0].decimals * (s.fixed / valueOf(c.n));
        const hit = (r.values || []).find(/** @param {any} x */ x => Math.abs(Math.abs(x.v) - s.fixed) <= tol);
        if (hit) bad.push(`signalé « ${c.title} » : ${hit.name} = ${hit.v} donne ${s.fixed} à l'échelle fixée`);
      }
    }
    for (const c of silencieux) {
      const s = /** @type {any} */ (c);
      if (!derivable(asValues([s.via]), c.n)) bad.push(`silencieux « ${c.title} » : ${c.n} ne vient pas de ${s.via}`);
      if (s.n2 && !derivable(asValues([s.via2]), s.n2)) bad.push(`silencieux « ${c.title} » : ${s.n2} ne vient pas de ${s.via2}`);
    }
    check(bad.length === 0, `Jeux d'essai du bloc 21 cohérents : ${signales.length} signalés, ${silencieux.length} silencieux`, named(bad));

    for (const c of signales) {
      const r = lint(c.data, c.title);
      const text = r.rule.length === 1 ? textOf(r.rule[0]) : '';
      const want = valueOf(c.n.replace('~', ''));
      const fault = r.error ? `construction : ${r.error}`
        : r.ruleErrors.length ? `${RULE} rangé en erreur`
          : r.rule.length !== 1 ? `${r.rule.length} avertissement(s) ${RULE} (attendu : 1) : ${received(r)}`
            : !numbersIn(text).some(t => t.value === want) ? `ne cite pas ${c.n.replace('~', '')} : « ${clip(text)} »`
              : null;
      check(!fault, `${c.what} : « ${c.title} » signalé`, fault || '');
    }
    for (const c of silencieux) {
      const r = lint(c.data, c.title);
      check(!r.error && r.rule.length === 0 && r.ruleErrors.length === 0, `${c.what} : « ${c.title} » silencieux`, received(r));
    }
  });

  // Retouches après la première mesure (spec, règles 4, 6, 8 et 11). Chaque précision ouvre une
  // porte : le titre juste passe, et un titre faux voisin reste signalé.
  //
  // Mutation attrapée, par précision (silencieux, puis signalés) :
  // 4. Une série de référence nommée seule (« son budget », « pour un budget ») restreint encore
  //    les calculs au budget. Signalés : l'exception laisse passer n'importe quel montant. La
  //    restriction d'une série non-référence reste prouvée en section 20 (« La Production
  //    représente 40 % des effectifs en 2025 »).
  // 6. Comptage par seuil écrit ou par la moyenne absent ; « deux … sur un » ou N plus grand
  //    que M lus comme comptages. Signalés : seuil ou moyenne qui accepte tout N.
  // 8. Fin de libellé d'un ou deux caractères acceptée (« a » nomme « Entrepôt A ») ; ou trois
  //    caractères refusés (« Sud »).
  // 11. Somme des libellés nommés absente. Signalé : somme acceptée pour tout montant.
  section('22. Retouches après la première mesure', () => {
    const entrepots = path.join(tmp, 'couts-entrepots.csv');
    fs.writeFileSync(entrepots, 'entrepot,Coût (k€)\nEntrepôt A,735\nEntrepôt B,512\nEntrepôt Nord,1622\nEntrepôt Sud,960\n');
    Object.assign(DATA, {
      travauxSous: { file: path.join(FIX, 'jeu3/budget-travaux.csv'), subtitle: 'Budget et réalisé des travaux par bâtiment, en k€' },
      effectifs: { file: path.join(FIX, 'jeu2/effectifs-services.csv') },
      conversion: { file: path.join(FIX, 'jeu2/conversion-canaux.csv'), subtitle: 'Taux de conversion, en %' },
      energie: { file: path.join(FIX, 'jeu3/energie-sites.csv') },
      entrepots: { file: entrepots },
      coutsKe: { file: path.join(FIX, 'jeu2/couts-postes.csv'), subtitle: 'Coûts par poste, en k€' }
    });

    // Oracle de ce bloc, écrit depuis les CSV.
    const TB = [1480, 735, 512, 960, 388, 214]; // Siège, Entrepôt A, Entrepôt B, Atelier, Laboratoire, Parking
    const TR = [1622, 688, 579, 1034, 341, 226];
    const E24 = [142, 318, 87, 63, 129, 24, 38];
    const E25 = [157, 296, 104, 71, 133, 27, 36];
    const CONV = [3.8, 2.6, 4.7, 1.3, 2.1, 3.2];
    const EN = [412.6, 287.3, 519.8, 198.4, 344.1, 263.7, 152.9];
    const REGION = [355, 1080, 610, 870];
    const ENT = [735, 512, 1622, 960]; // A, B, Nord, Sud
    const COUTS = [1847, 593, 412, 354, 268, 236, 87, 73];
    /** @param {number[]} s */
    const sum = s => s.reduce((a, b) => a + b, 0);
    /** @param {number[]} s */
    const mean = s => sum(s) / s.length;
    /** @param {number[]} s */
    const median = s => { const t = [...s].sort((a, b) => a - b); const m = Math.floor(t.length / 2); return t.length % 2 ? t[m] : (t[m - 1] + t[m]) / 2; };
    /** Nombre de valeurs au-dessus et au-dessous d'un seuil. @param {number[]} s @param {number} t */
    const around = (s, t) => [s.filter(v => v > t).length, s.filter(v => v < t).length];
    /** Dénombrements d'une série : taille, positives, négatives, autour de la moyenne et des seuils. @param {number[]} s @param {number[]} seuils */
    const counts = (s, seuils) => [s.length, s.filter(v => v > 0).length, s.filter(v => v < 0).length, ...around(s, mean(s)), ...seuils.flatMap(t => around(s, t))];
    /** Valeurs d'une série et calculs entre les index `only` (écarts, rapports, évolutions). @param {number[]} s @param {number[]} only */
    const among = (s, only) => only.flatMap(i => [s[i], ...only.filter(j => j !== i).flatMap(j => [s[i] - s[j], s[i] / s[j], ((s[i] - s[j]) / Math.abs(s[j])) * 100])]);
    /** Agrégats d'une série. @param {number[]} s */
    const aggs = s => [sum(s), mean(s), median(s)];
    /** @param {number[]} vs */
    const asValues = vs => vs.map(v => ({ name: 'calcul', v }));
    const ABOVE_MEAN_EN = EN.filter(v => v > mean(EN)).length;
    const LETTRES = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept'];
    /** @param {number} n */
    const enLettres = n => LETTRES[n].charAt(0).toUpperCase() + LETTRES[n].slice(1);
    // Premier N de 1 à 7 qui n'est aucun dénombrement de la série (seuils : M = 7).
    const enCounts = counts(EN, [7]);
    const faussesK = [ABOVE_MEAN_EN + 1, ABOVE_MEAN_EN + 2, ABOVE_MEAN_EN + 3].find(k => k <= 7 && !enCounts.includes(k)) || 0;
    const effCounts = [2, E24.filter((v, i) => E25[i] > v).length, E24.filter((v, i) => E25[i] < v).length, ...counts(E24, [100, 7]), ...counts(E25, [100, 7])];
    const convCounts = [1, ...counts(CONV, [3, 6])];

    // `pool` : tout ce que la nouvelle lecture permet, de la sorte du nombre ; aucun ne donne `n`.
    // `loose` : nombre en lettres, un avertissement suffit (la spec ne dit pas sa forme).
    const signales = [
      { data: 'travauxSous', title: 'L\'atelier dépense 1 120 k€, soit 74 k€ au-delà de son budget', n: '1 120', pool: [...among(TB, [3]), ...among(TR, [3]), ...TB.map(v => TB[3] - v), ...TR.map(v => TR[3] - v), TR[3] - TB[3], TB[3] + TR[3], ...aggs(TB), ...aggs(TR), sum(TR) - sum(TB)], what: '4. 1 120 n\'est ni le budget (960) ni le réalisé (1 034) de l\'atelier' },
      { data: 'travauxSous', title: 'Les travaux atteignent 4,7 M€ pour un budget de 4,3 M€', n: '4,7', pool: [...TB, ...TR, ...aggs(TB), ...aggs(TR), ...TB.map((v, i) => v + TR[i])], what: '4. 4,7 M€ : le réalisé total est 4 490 k€' },
      { data: 'effectifs', title: 'Six services sur sept dépassent 100 salariés en 2025', n: '6', loose: true, pool: effCounts, what: `6. seuil : ${E25.filter(v => v > 100).length} services dépassent 100 salariés en 2025` },
      { data: 'conversion', title: 'Quatre canaux sur six convertissent au-delà de 3 %', n: '4', loose: true, pool: convCounts, what: `6. seuil : ${CONV.filter(v => v > 3).length} canaux au-delà de 3 %` },
      { data: 'energie', title: `${enLettres(faussesK)} sites sur sept consomment plus que la moyenne`, n: String(faussesK), loose: true, pool: enCounts, what: `6. moyenne : ${ABOVE_MEAN_EN} sites au-dessus, ${faussesK} n'est aucun dénombrement` },
      { data: 'region', title: 'Deux régions dominent sur un marché de 3 100 ventes', n: '3 100', pool: [...REGION, ...aggs(REGION)], what: '6. « deux … sur un » n\'est pas un comptage, et 3 100 reste faux (total 2 915)' },
      { data: 'entrepots', title: 'Le Nord a dépensé 735 k€', n: '735', pool: [...among(ENT, [2]), ...ENT.map(v => ENT[2] - v), ...aggs(ENT)], what: '8. « a » ne nomme pas l\'Entrepôt A : 735 est le sien, le Nord a dépensé 1 622' },
      { data: 'entrepots', title: 'Le Sud a dépensé 1 622 k€', n: '1 622', pool: [...among(ENT, [3]), ...ENT.map(v => ENT[3] - v), ...aggs(ENT)], what: '8. « Sud » (trois lettres) nomme l\'Entrepôt Sud : 1 622 est le Nord' },
      { data: 'coutsKe', title: 'Déplacements et assurances ne pèsent que 180 k€ à eux deux', n: '180', pool: [...among(COUTS, [6, 7]), COUTS[6] + COUTS[7], ...aggs(COUTS)], what: '11. somme des deux postes nommés : 160, pas 180' }
    ];
    const silencieux = [
      { data: 'travauxSous', title: 'L\'atelier dépense 1 034 k€, soit 74 k€ au-delà de son budget', n: '1 034', via: TR[3], n2: '~74', via2: TR[3] - TB[3], what: '4. budget nommé seul : le réalisé reste le sujet (exemple de la spec)' },
      { data: 'travauxSous', title: 'Les travaux atteignent 4,5 M€ pour un budget de 4,3 M€', n: '4,5', via: sum(TR), n2: '4,3', via2: sum(TB), what: '4. total du réalisé, puis du budget nommé' },
      { data: 'effectifs', title: 'Quatre services sur sept dépassent 100 salariés en 2025', n: '4', via: E25.filter(v => v > 100).length, n2: '7', via2: E25.length, what: '6. dénombrement par le seuil écrit (100)' },
      { data: 'conversion', title: 'Trois canaux sur six convertissent au-delà de 3 %', n: '3', via: CONV.filter(v => v > 3).length, n2: '6', via2: CONV.length, what: '6. dénombrement par le seuil écrit (3 %)' },
      { data: 'energie', title: `${enLettres(ABOVE_MEAN_EN)} sites sur sept consomment plus que la moyenne`, n: String(ABOVE_MEAN_EN), via: ABOVE_MEAN_EN, n2: '7', via2: EN.length, what: '6. dénombrement au-dessus de la moyenne' },
      { data: 'region', title: 'Deux régions dominent sur un marché de 2 915 ventes', n: '2 915', via: sum(REGION), what: '6. M = 1 : pas un comptage' },
      { data: 'region', title: 'Huit vendeurs sur deux sites portent le Sud à 1 080 ventes', n: '1 080', via: REGION[1], what: '6. N plus grand que M : pas un comptage' },
      { data: 'entrepots', title: 'Le Nord a dépensé 1 622 k€', n: '1 622', via: ENT[2], what: '8. sujet par la fin « Nord », « a » mot courant' },
      { data: 'entrepots', title: 'Le Sud a dépensé 960 k€', n: '960', via: ENT[3], what: '8. fin de trois lettres (« Sud »)' },
      { data: 'coutsKe', title: 'Déplacements et assurances ne pèsent que 160 k€ à eux deux', n: '160', via: COUTS[6] + COUTS[7], what: '11. somme des deux postes nommés (exemple de la spec)' }
    ];

    const bad = [];
    if (!faussesK) bad.push('énergie : aucun N de 1 à 7 hors des dénombrements');
    for (const c of [...signales, ...silencieux]) {
      const r = lint(c.data, c.title);
      if (r.error || !r.values) bad.push(`« ${c.title} » : ${r.error ? `construction, ${r.error}` : 'forme non lue par l\'oracle'}`);
    }
    for (const c of signales) if (derivable(asValues(c.pool), c.n)) bad.push(`signalé « ${c.title} » : ${c.n} se déduit d'un calcul permis`);
    for (const c of silencieux) {
      const s = /** @type {any} */ (c);
      if (!derivable(asValues([s.via]), c.n)) bad.push(`silencieux « ${c.title} » : ${c.n} ne vient pas de ${s.via}`);
      if (s.n2 && !derivable(asValues([s.via2]), s.n2)) bad.push(`silencieux « ${c.title} » : ${s.n2} ne vient pas de ${s.via2}`);
    }
    check(bad.length === 0, `Jeux d'essai du bloc 22 cohérents : ${signales.length} signalés, ${silencieux.length} silencieux`, named(bad));

    for (const c of signales) {
      const r = lint(c.data, c.title);
      const text = r.rule.length === 1 ? textOf(r.rule[0]) : '';
      const fault = r.error ? `construction : ${r.error}`
        : r.ruleErrors.length ? `${RULE} rangé en erreur`
          : r.rule.length !== 1 ? `${r.rule.length} avertissement(s) ${RULE} (attendu : 1) : ${received(r)}`
            : !c.loose && !numbersIn(text).some(t => t.value === valueOf(c.n)) ? `ne cite pas ${c.n} : « ${clip(text)} »`
              : null;
      check(!fault, `${c.what} : « ${c.title} » signalé`, fault || '');
    }
    for (const c of silencieux) {
      const r = lint(c.data, c.title);
      check(!r.error && r.rule.length === 0 && r.ruleErrors.length === 0, `${c.what} : « ${c.title} » silencieux`, received(r));
    }
  });
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log('\n======================================================================');
console.log(` Titre et chiffres : ${passed}/${passed + failed} tests réussis, ${failed} en échec`);
console.log('======================================================================');
process.exit(failed ? 1 : 0);
