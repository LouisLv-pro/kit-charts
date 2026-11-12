#!/usr/bin/env node
// @ts-check
/**
 * @file test/justesse-tests.js
 * @description Tests de la spec docs/specs/justesse-par-defaut.md : un graphique juste par défaut.
 *   § 1 choix du template selon la forme des données (make sans --template ni --intent)
 *   § 2 titres d'axe tirés des données
 *   § 3 polarité sur les barres signées
 *   § 4 nombres à la française
 *
 * Comportement observable seulement : on lance `kit-charts make --no-check` (spec.json écrite,
 * sortie texte) ou on appelle les exports (`buildSpec` de make-chart.js, `prepareChart` de
 * compile-chart.js). La config Chart.js émise est obtenue comme dans la page : le script
 * d'initialisation produit par prepareChart est exécuté dans un bac à sable, puis le vrai
 * template reçoit exactement les données et options que la page lui passerait (Chart remplacé
 * par un bouchon qui capture la config, comme test/snapshot-configs.js).
 *
 * Sans Chrome ni réseau. Données d'essai : test/fixtures/justesse/, plus les
 * cas limites écrits dans un dossier temporaire. Mutation attrapée : commentaire en tête de
 * chaque section.
 * Discipline (AGENTS.md) : fautifs nommés en boucle, invariants relationnels, valeurs exactes.
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const SCRIPTS = path.join(ROOT, '.agents/skills/kit-charts/scripts');
const CLI = path.join(ROOT, 'bin/kit-charts.js');
const DATA = path.join(ROOT, 'test/fixtures/justesse');

// --- Bouchon Chart : posé avant tout require de template -------------------------------------

class StubChart {
  /** @param {any} canvas @param {any} config */
  constructor(canvas, config) {
    StubChart.last = config;
    this.config = config;
    this.data = config && config.data;
    this.options = config && config.options;
  }
  static getChart() { return null; }
  static register() {}
  destroy() {}
  update() {}
  resize() {}
  render() {}
  draw() {}
}
/** @type {any} */
StubChart.last = null;
/** @type {any} */ (global).Chart = StubChart;

const registry = require(path.join(ROOT, '.agents/skills/kit-charts/registry.json'));
const themeTokens = require(path.join(ROOT, 'themes/theme-tokens.js'));
const T = require(path.join(SCRIPTS, 'table-import.js'));
const { buildSpec } = require(path.join(SCRIPTS, 'make-chart.js'));
const { prepareChart } = require(path.join(SCRIPTS, 'compile-chart.js'));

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
const named = list => (list.length ? list.join(' ; ') : '');
const firstLine = e => String((e && e.message) || e).split('\n')[0];

/** @param {string} title @param {() => void} fn */
function section(title, fn) {
  console.log(`\n🔹 ${title}`);
  try {
    fn();
  } catch (e) {
    check(false, `${title} : exception inattendue`, firstLine(e));
  }
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kc-justesse-'));
/** @param {string} name @param {string} text */
const write = (name, text) => { const f = path.join(tmp, name); fs.writeFileSync(f, text); return f; };
/** @param {string[]} args */
const cli = args => {
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: tmp, encoding: 'utf8' });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
};
/** @param {string} dir */
const readSpec = dir => {
  const f = path.join(tmp, dir, 'spec.json');
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
};
/** buildSpec qui ne lève pas : l'erreur devient un résultat lisible. @param {any} opts */
function tryBuild(opts) {
  try {
    return buildSpec(Object.assign({ title: 'Constat', polarity: 'HIGHER_IS_BETTER' }, opts));
  } catch (e) {
    return { error: firstLine(e), spec: null, choice: { id: `(erreur : ${firstLine(e)})`, alternatives: [], rejected: [] } };
  }
}

// --- Caractères typographiques, écrits par leur code : invisibles ou ambigus dans le source ---

const NBSP = String.fromCharCode(0xa0); // espace insécable
const NNBSP = String.fromCharCode(0x202f); // espace fine insécable
const MINUS = String.fromCharCode(0x2212); // signe moins typographique
const SPACE_CLASS = `${NBSP}${NNBSP}`;

/**
 * Écriture française, tranchée une fois pour toutes : virgule décimale exigée ; signe moins
 * U+2212 (celui de la spec) ou trait d'union accepté ; espace avant « % » et entre milliers :
 * insécable U+00A0 ou fine insécable U+202F, jamais l'espace ordinaire U+0020.
 * @param {string} s
 */
const frNorm = s => String(s).split(MINUS).join('-').split(NNBSP).join(NBSP);
/** @param {string} got @param {string} want */
const isFr = (got, want) => frNorm(got) === frNorm(want);
// Pourcentage signé (« +8.5% », « −2,1 % »…) et sa forme française exigée.
const SIGNED_PERCENT = new RegExp(`[+\\-${MINUS}]\\s?\\d[\\d${SPACE_CLASS}]*(?:[.,]\\d+)?\\s*%`, 'g');
const FR_SIGNED_PERCENT = new RegExp(`^[+\\-${MINUS}]\\d[\\d${SPACE_CLASS}]*(?:,\\d+)?[${SPACE_CLASS}]%$`);
const R2_VALUE = new RegExp(`R² = ([${MINUS}-]?\\d+(?:[.,]\\d+)?)`);

// --- Config émise, comme dans la page ------------------------------------------------------

function fakeElement() {
  const gradient = { addColorStop: () => {} };
  const ctx = new Proxy({}, {
    get(target, prop) {
      if (prop === 'canvas') return {};
      if (typeof prop === 'string') return () => gradient;
      return undefined;
    }
  });
  return {
    tagName: 'CANVAS',
    parentElement: { querySelector: () => null, appendChild: () => {} },
    style: {},
    dataset: {},
    innerHTML: '',
    children: [],
    width: 800,
    height: 600,
    clientHeight: 0,
    clientWidth: 0,
    classList: { add() {}, remove() {}, toggle() {} },
    getContext: () => ctx,
    getAttribute: () => null,
    setAttribute: () => {},
    removeAttribute: () => {},
    appendChild: () => {},
    querySelector: () => null,
    querySelectorAll: () => [],
    getBoundingClientRect: () => ({ width: 800, height: 600, top: 0, left: 0 }),
    addEventListener: () => {},
    removeEventListener: () => {}
  };
}

/** @param {string} id */
const templateModule = id => require(path.join(ROOT, registry.templates.find(t => t.id === id).paths.js));

/** Décode les entités HTML courantes et retire balises et styles : le texte que lit l'œil. @param {string} html */
function visibleText(html) {
  return String(html)
    .replace(/<style[\s\S]*?<\/style>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, NBSP)
    .replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/[ \t\n]+/g, ' ');
}

/**
 * Exécute le script d'initialisation de prepareChart dans un bac à sable pour capturer ce que la
 * page passe au template, puis appelle le vrai template avec ces arguments.
 * @param {any} spec
 * @returns {{config: any, text: string}}
 */
function emitted(spec) {
  const part = prepareChart(spec);
  /** @type {any} */
  let captured = null;
  const sandbox = {
    document: { getElementById: () => fakeElement(), body: fakeElement() },
    window: {},
    KitCharts: {
      [part.templateId]: {
        createChart: (target, data, theme, options) => { captured = { kind: 'chart', data, theme, options }; },
        ...(typeof templateModule(part.templateId).renderCard === 'function'
          ? { renderCard: (target, data, theme) => { captured = { kind: 'card', data, theme }; } }
          : {})
      }
    },
    console: { error() {}, warn() {}, log() {} }
  };
  vm.runInNewContext(part.initScriptContent, sandbox);
  if (!captured) throw new Error(`le script d'initialisation de ${part.templateId} n'a pas appelé le template`);
  const mod = templateModule(part.templateId);
  if (captured.kind === 'card') {
    const el = fakeElement();
    mod.renderCard(el, captured.data, captured.theme);
    return { config: null, text: visibleText(el.innerHTML) };
  }
  StubChart.last = null;
  const result = mod.createChart(fakeElement(), captured.data, captured.theme, captured.options);
  return { config: StubChart.last || (result && result.config) || null, text: '' };
}

/** Config émise par le template avec son DEFAULT_DATA (comme les snapshots). @param {string} id */
function defaultConfig(id) {
  StubChart.last = null;
  try {
    const result = templateModule(id).createChart(fakeElement(), null, themeTokens.DEFAULT_THEME, {});
    return StubChart.last || (result && result.config) || null;
  } catch (e) {
    return null;
  }
}

/** Titres d'axe affichés : { x: 'texte', y: 'texte' }. @param {any} config */
function axisTitles(config) {
  /** @type {Record<string, string>} */
  const out = {};
  const scales = (config && config.options && config.options.scales) || {};
  for (const [axis, scale] of Object.entries(scales)) {
    const t = scale && scale.title;
    if (t && t.display !== false && t.text !== undefined && t.text !== null && String(t.text).trim() !== '') {
      out[axis] = Array.isArray(t.text) ? t.text.join(' ') : String(t.text);
    }
  }
  return out;
}

/** Couleur normalisée « r,g,b » (hex 3, 6 ou 8 chiffres, rgb[a]) ; sinon la chaîne en minuscules. @param {any} c */
function rgb(c) {
  const s = String(c === undefined || c === null ? '' : c).trim().toLowerCase();
  let m = s.match(/^#([0-9a-f]{3})$/);
  if (m) return m[1].split('').map(h => parseInt(h + h, 16)).join(',');
  m = s.match(/^#([0-9a-f]{6})([0-9a-f]{2})?$/);
  if (m) return [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)).join(',');
  m = s.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (m) return [m[1], m[2], m[3]].map(Number).join(',');
  return s;
}

/** Couleur de remplissage de chaque barre de la première série (chaîne, tableau ou fonction). @param {any} config */
function barColors(config) {
  const ds = config.data.datasets[0];
  const n = config.data.labels.length;
  const v = ds.backgroundColor;
  return Array.from({ length: n }, (_, i) => {
    let c = Array.isArray(v) ? v[i] : v;
    if (typeof c === 'function') {
      c = c({ dataIndex: i, datasetIndex: 0, dataset: ds, raw: ds.data[i], parsed: { x: ds.data[i], y: ds.data[i] }, type: 'data', chart: { data: config.data, options: config.options } });
    }
    return rgb(c);
  });
}

/** Appelle le formateur d'étiquettes comme chartjs-plugin-datalabels. @param {any} config @param {number} i */
function formatLabel(config, i) {
  const fmt = config.options && config.options.plugins && config.options.plugins.datalabels && config.options.plugins.datalabels.formatter;
  if (typeof fmt !== 'function') return { none: true, out: '' };
  const ds = config.data.datasets[0];
  const out = fmt(ds.data[i], { dataIndex: i, datasetIndex: 0, dataset: ds, active: false, chart: { data: config.data, options: config.options } });
  return { none: false, out: Array.isArray(out) ? out.join(' ') : String(out) };
}

const SAT = path.join(DATA, 'satisfaction.csv');
const PLANNING = path.join(DATA, 'planning.csv');
const EBIT = path.join(DATA, 'ebit.csv');
const ECARTS = path.join(DATA, 'ecarts-budget.csv');
const BUDGET = path.join(DATA, 'budget-ventes.csv');
const MRR = path.join(DATA, 'mrr.json');
const X_COL = 'Budget pub (k€)';
const Y_COL = 'Ventes (k€)';

const STACKERS = ['stacked-bar-chart', 'stacked-bar-100', 'bullet-chart', 'bar-target-overlay'];
const PERIOD_REASON = 'les séries sont des périodes : leur somme n\'a pas de sens';
const SIGNED_TEMPLATES = ['bar-chart-horizontal', 'bar-chart-vertical', 'lollipop-chart'];

/** Agences de satisfaction.csv, en-têtes des deux séries remplacés. @param {string} a @param {string} b */
function agencies(a, b, rows = 7) {
  const lines = fs.readFileSync(SAT, 'utf8').trim().split('\n');
  return [`agence,${a},${b}`, ...lines.slice(1, 1 + rows)].join('\n') + '\n';
}

try {
  // ==========================================================================================
  section('§ 1. Choix du template selon la forme des données', () => {
    // Mutation : retirer l'écart des séries-périodes dans le recommandeur (Lille à « 152 »
    // revient en stacked-bar-chart) ; ne plus transposer pour juger slope-chart ; ne plus
    // repérer le planning (--today ou colonnes début, fin, avancement) ; ne plus repérer le pont
    // (ou le repérer sans vérifier la somme, ou dès 3 lignes) ; traiter toute table à deux
    // séries comme des périodes (le témoin « Produit A, Produit B » rougit).

    const sat = cli(['make', SAT, '--title', 'Lille passe de la 6e à la 1re place en satisfaction', '--subtitle', 'Part de clients satisfaits, en %, 2023 et 2025', '--polarity', 'HIGHER_IS_BETTER', '--no-check', '-o', 'output/satisfaction']);
    const satSpec = readSpec('output/satisfaction');
    check(sat.code === 0 && satSpec.targetTemplateId === 'dumbbell-chart',
      `make satisfaction.csv (7 agences, 2023 et 2025) : dumbbell-chart retenu (exit ${sat.code}, reçu ${satSpec.targetTemplateId})`);

    // Séries-périodes : aucune ne finit empilée, la raison est citée sur chaque écarté.
    const periodHeaders = [['2023', '2025'], ['T1', 'T2'], ['S1', 'S2'], ['M1', 'M2'], ['janvier', 'juin'], ['2024-01-31', '2024-06-30']];
    const stacked = [];
    const noReason = [];
    for (const [a, b] of periodHeaders) {
      const r = tryBuild({ data: write(`periodes-${a}.csv`, agencies(a, b)) });
      const tag = `${a},${b}`;
      const kept = STACKERS.filter(id => r.choice.id === id || r.choice.alternatives.includes(id));
      if (kept.length) stacked.push(`${tag} → ${kept.join(', ')}${kept.includes(r.choice.id) ? ' (retenu)' : ''}`);
      const stackRejected = r.choice.rejected.filter(x => STACKERS.some(id => x.startsWith(`${id} (`)));
      const missing = stackRejected.filter(x => !x.includes(PERIOD_REASON));
      if (!stackRejected.length || missing.length) noReason.push(`${tag} : ${stackRejected.length ? missing.join(', ') : 'aucun template empilé écarté'}`);
    }
    check(stacked.length === 0, `Séries-périodes (années, trimestres, semestres, mois, dates) : aucun template empilé retenu ni proposé (${STACKERS.join(', ')})`, named(stacked));
    check(noReason.length === 0, `Séries-périodes : chaque template empilé écarté porte la raison « ${PERIOD_REASON} »`, named(noReason));

    const control = tryBuild({ data: write('produits.csv', agencies('Produit A', 'Produit B')) });
    const wrongReason = control.choice.rejected.filter(x => x.includes(PERIOD_REASON));
    check(!control.error && wrongReason.length === 0, `Témoin « Produit A, Produit B » (pas des périodes) : la raison des périodes n'est pas citée (reçu ${control.choice.id})`, named(wrongReason));

    // Faux mois et faux codes : un nom de mois ne compte que comme mot entier ou abréviation
    // exacte ; M1 à M12, pas « M3 Pro ». « S12 » reste une semaine (voir le test des semaines).
    const notPeriods = [['Marseille', 'Mayenne'], ['Marketing', 'Maisons'], ['Décathlon', 'Juniors'], ['Marchés', 'Novotel'], ['M3 Pro', 'M4 Pro'], ['M13', 'M14']];
    // Semaines « S1 » à « S12 » en lignes : toujours lues comme une évolution (courbe), comme avant.
    const weeks = tryBuild({ data: write('semaines.csv', 'semaine,commandes\n' + [120, 132, 128, 141, 150, 149, 158, 163, 171, 169, 180, 188].map((v, i) => `S${i + 1},${v}`).join('\n') + '\n') });
    check(!weeks.error && weeks.choice.id === 'line-chart', `Semaines S1 à S12 en lignes : line-chart retenu (reçu ${weeks.error ? weeks.error.message : weeks.choice.id})`);
    const falsePeriods = [];
    for (const [a, b] of notPeriods) {
      const r = tryBuild({ data: write(`pas-periodes-${a}.csv`, agencies(a, b)) });
      if (r.error || r.choice.rejected.some(x => x.includes(PERIOD_REASON))) falsePeriods.push(`${a},${b} → ${r.choice.id}`);
    }
    check(falsePeriods.length === 0, `Témoins « ${notPeriods.map(p => p.join(', ')).join(' ; ')} » : pas des périodes, la raison n'est pas citée`, named(falsePeriods));
    const { isTemporalLabel } = require(path.join(SCRIPTS, 'recommend-template.js'));
    const realPeriods = ['janvier', 'Février', 'mars', 'août', 'Décembre 2024', 'janv.', 'Févr', 'fév.', 'avr.', 'mai', 'juin', 'juil.', 'sept.', 'Oct', 'nov.', 'déc.', 'Jan 24', 'Feb', 'May', 'September', 'T1', 'T4', 'Q3 2024', 'S1', 'S2', 'M1', 'M12', '2024', '2024-03'];
    const missed = realPeriods.filter(l => !isTemporalLabel(l));
    check(missed.length === 0, 'Vraies périodes (mois entiers ou abrégés, T1 à T4, Q1 à Q4, S1, S2, M1 à M12, années, dates) : toujours reconnues', named(missed));

    const six = tryBuild({ data: write('six-agences.csv', agencies('2023', '2025', 6)) });
    check(six.choice.id === 'grouped-bar-chart', `6 agences, 2023 et 2025 : grouped-bar-chart reste le choix (reçu ${six.choice.id})`);

    const slope = tryBuild({ data: SAT });
    const slopeRejected = slope.choice.rejected.filter(x => x.startsWith('slope-chart (') && /N=7 > maximum 2/.test(x));
    check(slopeRejected.length === 0, 'slope-chart jugé sur le tableau transposé : plus écarté pour « N=7 > maximum 2 »', named(slopeRejected));
    check(slope.choice.alternatives.includes('slope-chart'), `slope-chart figure dans les autres templates proposés (autres : ${slope.choice.alternatives.join(', ') || 'aucun'})`);

    const plan = cli(['make', PLANNING, '--title', 'La reprise des données prend du retard', '--subtitle', 'Chantiers de la migration, en semaines', '--polarity', 'TARGET_BASED', '--today', '7', '--no-check', '-o', 'output/planning']);
    const planSpec = readSpec('output/planning');
    check(plan.code === 0 && planSpec.targetTemplateId === 'gantt-progress', `make planning.csv --today 7 : gantt-progress retenu (exit ${plan.code}, reçu ${planSpec.targetTemplateId})`);
    check(/planning repéré/.test(plan.out), 'make planning --today : la sortie dit « planning repéré »', plan.out.split('\n').slice(0, 3).join(' / '));

    // --today sur un tableau qui n'est pas un planning : message clair, échec, rien d'écrit.
    const noPlan = cli(['make', write('ventes-produits.csv', 'produit,ventes\nA,10\nB,20\nC,30\n'), '--title', 'Les ventes de C dominent', '--polarity', 'HIGHER_IS_BETTER', '--today', '7', '--no-check', '-o', 'output/pas-planning']);
    const noPlanClear = /--today/.test(noPlan.out) && /planning/i.test(noPlan.out) && /d[ée]but/i.test(noPlan.out) && /fin/i.test(noPlan.out) && /produit, ventes/.test(noPlan.out) && !/undefined/.test(noPlan.out);
    check(noPlan.code !== 0 && noPlanClear && !fs.existsSync(path.join(tmp, 'output/pas-planning')),
      `make produit,ventes --today 7 : échec lisible (planning, colonnes début et fin, colonnes trouvées), rien d'écrit (exit ${noPlan.code})`, noPlan.out.split('\n').slice(0, 3).join(' / '));

    const planCols = cli(['make', PLANNING, '--title', 'La reprise des données prend du retard', '--polarity', 'TARGET_BASED', '--no-check', '-o', 'output/planning-colonnes']);
    const planColsSpec = readSpec('output/planning-colonnes');
    check(planCols.code === 0 && planColsSpec.targetTemplateId === 'gantt-progress', `make planning.csv sans option (colonnes debut, fin, avancement) : gantt-progress retenu (exit ${planCols.code}, reçu ${planColsSpec.targetTemplateId})`);

    const ebit = cli(['make', EBIT, '--title', 'L\'EBIT recule de 1,2 M€ malgré l\'effet volume', '--subtitle', 'Du résultat 2024 au résultat 2025, en M€', '--polarity', 'HIGHER_IS_BETTER', '--no-check', '-o', 'output/ebit']);
    const ebitSpec = readSpec('output/ebit');
    check(ebit.code === 0 && ebitSpec.targetTemplateId === 'waterfall-chart', `make ebit.csv (total, variations, total) : waterfall-chart retenu (exit ${ebit.code}, reçu ${ebitSpec.targetTemplateId})`);
    check(/pont repéré : total, variations, total/.test(ebit.out), 'make ebit : la sortie dit « pont repéré : total, variations, total »', ebit.out.split('\n').slice(0, 3).join(' / '));

    // Pont valide : somme juste à l'arrondi des décimales écrites (10,25 + 1,1 + 2,2 - 0,4 ne vaut
    // pas 13,15 en flottant), avec au moins une variation négative.
    const bridges = {
      'arrondi des décimales': 'poste,valeur\nStock début,10.25\nEntrées,1.1\nRetours,2.2\nCasse,-0.4\nStock fin,13.15\n'
    };
    const notBridged = Object.entries(bridges)
      .map(([name, csv], i) => [name, tryBuild({ data: write(`pont-${i}.csv`, csv) }).choice.id])
      .filter(([, id]) => id !== 'waterfall-chart')
      .map(([name, id]) => `${name} → ${id}`);
    check(notBridged.length === 0, 'Pont valide (somme juste à l\'arrondi des décimales écrites) : waterfall-chart retenu', named(notBridged));

    // Pas des ponts : somme fausse, moins de 4 lignes, première négative sans variation négative,
    // série signée quelconque (écarts au budget).
    const ebitRows = fs.readFileSync(EBIT, 'utf8');
    const notBridges = {
      'somme fausse (EBIT 2025 = 17,9)': ebitRows.replace('EBIT 2025,17.4', 'EBIT 2025,17.9'),
      '3 lignes': 'poste,valeur\nDépart,10\nHausse,5\nArrivée,15\n',
      // Sans variation négative, rien ne distingue un pont d'un tableau qui finit par son total.
      'tableau avec ligne Total': 'produit,ventes\nA,10\nB,20\nC,30\nTotal,60\n',
      'variations toutes positives': 'poste,valeur\nCA 2024,100\nNouveaux clients,12\nHausse de prix,5.5\nExport,2.5\nCA 2025,120\n',
      'première négative, variations positives': 'poste,valeur\nRésultat 2024,-5\nVentes,2\nPrix,3\nCoûts évités,4\nRésultat 2025,4\n',
      'écarts au budget': fs.readFileSync(ECARTS, 'utf8'),
      // Une série mensuelle dont la somme tombe juste par hasard n'est pas un pont.
      'série mensuelle': 'mois,Résultat\nJanvier,5\nFévrier,-2\nMars,-1\nAvril,2\n'
    };
    const falseBridges = Object.entries(notBridges)
      .map(([name, csv], i) => [name, tryBuild({ data: write(`pas-pont-${i}.csv`, csv) }).choice.id])
      .filter(([, id]) => id === 'waterfall-chart')
      .map(([name]) => name);
    check(falseBridges.length === 0, 'Pas des ponts (somme fausse, 3 lignes, ligne Total, aucune variation négative, écarts au budget, série mensuelle) : pas de waterfall-chart', named(falseBridges));

    const monthly = tryBuild({ data: write('serie-mensuelle.csv', notBridges['série mensuelle']) });
    check(!monthly.error && monthly.choice.id !== 'waterfall-chart', `Série mensuelle (Janvier à Avril) : un template est retenu, pas un pont (reçu ${monthly.choice.id})`);

    // --template et --intent gardent la priorité.
    const forced = [
      ['satisfaction --template stacked-bar-chart', tryBuild({ data: SAT, template: 'stacked-bar-chart' }).choice.id, 'stacked-bar-chart'],
      ['ebit --template bar-chart-horizontal', tryBuild({ data: EBIT, template: 'bar-chart-horizontal' }).choice.id, 'bar-chart-horizontal']
    ].filter(([, got, want]) => got !== want).map(([name, got]) => `${name} → ${got}`);
    check(forced.length === 0, '--template garde la priorité sur le repérage (périodes, pont)', named(forced));
    const ebitIntent = tryBuild({ data: EBIT, intent: 'comparison' });
    check(!ebitIntent.error && ebitIntent.choice.id !== 'waterfall-chart', `ebit --intent comparison : rien ne change, pas de pont imposé (reçu ${ebitIntent.choice.id})`);
  });

  // ==========================================================================================
  section('§ 2. Titres d\'axe tirés des données', () => {
    // Mutation : garder les textes d'exemple codés dans template.js (« Dépenses R&D (% du CA) »
    // sur scatter-plot, « PIB par habitant (k$) » sur bubble-chart…) au lieu de lire le nom des
    // colonnes ; retirer la lecture d'un tableau --x --y pour connected-scatter-plot.

    const shapes = registry.templates.map(t => ({ id: t.id, ...T.shapeOfTemplate(templateModule(t.id).DEFAULT_DATA, t.id) }));
    const xyTemplates = shapes.filter(s => s.shape === 'xy');
    const labelTemplates = shapes.filter(s => s.shape === 'labels-datasets');

    // Nuages : un template qui titre ses deux axes avec DEFAULT_DATA les titre avec les colonnes.
    const titledXY = xyTemplates.filter(s => { const d = axisTitles(defaultConfig(s.id)); return d.x && d.y; });
    const wrongTitles = [];
    for (const s of titledXY) {
      const r = tryBuild({ data: BUDGET, template: s.id, mapping: { x: X_COL, y: Y_COL, r: s.sizeKey ? Y_COL : undefined } });
      if (r.error) { wrongTitles.push(`${s.id} : ${r.error}`); continue; }
      const got = axisTitles(emitted(r.spec).config);
      if (got.x !== X_COL || got.y !== Y_COL) wrongTitles.push(`${s.id} : x « ${got.x || '(aucun)'} », y « ${got.y || '(aucun)'} »`);
    }
    check(titledXY.length > 0 && wrongTitles.length === 0,
      `--x "${X_COL}" --y "${Y_COL}" : titres d'axe = noms de colonnes sur les ${titledXY.length} nuages titrés (${titledXY.map(s => s.id).join(', ')})`, named(wrongTitles));

    // Nuage relié depuis un tableau.
    // Colonnes distinctes des titres de l'exemple (« Chômage (%) », « Inflation (%) ») : un template
    // qui garderait ses textes d'exemple ne peut pas passer par coïncidence.
    const connectedCsv = write('budget-annuel.csv', `annee,${X_COL},${Y_COL}\n2019,27.6,40.4\n2020,42.5,106.3\n2021,49.9,124.5\n2022,61.2,157.2\n2023,75.4,151\n2024,88.5,214.6\n`);
    const connected = tryBuild({ data: connectedCsv, template: 'connected-scatter-plot', mapping: { x: X_COL, y: Y_COL, label: 'annee' } });
    const connectedTitles = connected.error ? null : axisTitles(emitted(connected.spec).config);
    check(connectedTitles && connectedTitles.x === X_COL && connectedTitles.y === Y_COL,
      'connected-scatter-plot depuis un tableau (--x --y) : titres d\'axe = noms de colonnes',
      connected.error || JSON.stringify(connectedTitles));

    // Nuage relié proposé seulement avec une colonne de temps : relier 12 magasins suggérerait
    // une trajectoire qui n'existe pas.
    const towns = ['Lyon', 'Nantes', 'Lille', 'Rennes', 'Brest', 'Nice', 'Metz', 'Caen', 'Tours', 'Dijon', 'Reims', 'Pau'];
    const storeRows = (key, i) => `${key},${200 + i * 37},${300 + i * 41 + (i % 3) * 20}`;
    const storeCsv = (head, keys) => write(`nuage-${head}.csv`, `${head},Surface (m²),Ventes (k€)\n${keys.map(storeRows).join('\n')}\n`);
    const storeMap = { x: 'Surface (m²)', y: 'Ventes (k€)' };
    const proposes = r => r.choice.id === 'connected-scatter-plot' || r.choice.alternatives.includes('connected-scatter-plot');
    const stores = tryBuild({ data: storeCsv('magasin', towns), mapping: storeMap });
    check(!stores.error && !proposes(stores), `Nuage de 12 magasins sans colonne de temps : connected-scatter-plot ni retenu ni proposé (reçu ${stores.choice.id}, autres : ${stores.choice.alternatives.join(', ') || 'aucun'})`);
    const timed = [
      ['colonne year', tryBuild({ data: storeCsv('year', towns.map((t, i) => String(2013 + i))), mapping: storeMap })],
      ['libellés en périodes', tryBuild({ data: storeCsv('periode', towns.map((t, i) => `${2013 + i}-01`)), mapping: storeMap })]
    ].filter(([, r]) => r.error || !proposes(r)).map(([name, r]) => `${name} → ${r.choice.id} (autres : ${r.choice.alternatives.join(', ') || 'aucun'})`);
    check(timed.length === 0, 'Nuage avec une colonne de temps (year, ou libellés en périodes) : connected-scatter-plot reste proposé', named(timed));

    // Nuage relié depuis des données JSON sans titre d'axe : aucun texte de l'exemple
    // (courbe de Phillips) ; sans titre fourni, l'axe n'a pas de titre.
    const connectedDefaults = Object.values(axisTitles(defaultConfig('connected-scatter-plot')));
    const ownData = {
      datasets: [{
        label: 'Budget et ventes, 2019 à 2024',
        data: [[27.6, 40.4], [42.5, 106.3], [49.9, 124.5], [61.2, 157.2], [75.4, 151], [88.5, 214.6]].map(([x, y], i) => ({ x, y, year: 2019 + i }))
      }]
    };
    const connectedJson = tryBuild({ loaded: { formattedData: ownData }, template: 'connected-scatter-plot', title: 'Les ventes suivent le budget' });
    const connectedJsonTitles = connectedJson.error ? null : axisTitles(emitted(connectedJson.spec).config);
    check(connectedDefaults.length > 0 && connectedJsonTitles !== null && Object.keys(connectedJsonTitles).length === 0,
      `connected-scatter-plot sur d'autres données JSON, sans titre d'axe fourni : axes sans titre (exemple : « ${connectedDefaults.join(' », « ')} »)`,
      connectedJson.error || JSON.stringify(connectedJsonTitles));

    // Balayage : aucun titre d'axe d'exemple ne réapparaît avec d'autres données.
    // « Densité » (density-plot) nomme la grandeur calculée par le template, pas un exemple.
    const COMPUTED_AXIS = { 'density-plot': ['Densité'] };
    const leaks = [];
    const swept = [];
    for (const s of [...xyTemplates, ...labelTemplates]) {
      const defaults = Object.values(axisTitles(defaultConfig(s.id)));
      if (!defaults.length) continue;
      const r = s.shape === 'xy'
        ? tryBuild({ data: BUDGET, template: s.id, mapping: { x: X_COL, y: Y_COL, r: s.sizeKey ? Y_COL : undefined } })
        : tryBuild({ data: SAT, template: s.id });
      if (r.error) { leaks.push(`${s.id} : ${r.error}`); continue; }
      swept.push(s.id);
      const got = Object.values(axisTitles(emitted(r.spec).config));
      const same = got.filter(t => defaults.includes(t) && !(COMPUTED_AXIS[s.id] || []).includes(t));
      if (same.length) leaks.push(`${s.id} : « ${same.join(' », « ')} »`);
    }
    check(leaks.length === 0, `Aucun titre d'axe d'exemple dans la config émise pour d'autres données (${swept.length} templates à titres d'axe balayés)`, named(leaks));
  });

  // ==========================================================================================
  section('§ 3. Polarité sur les barres signées', () => {
    // Mutation : ignorer metricPolarity pour les barres à une série (toutes bleues, PNG
    // identique en LOWER_IS_BETTER et HIGHER_IS_BETTER) ; inverser LOWER et HIGHER ; coder la
    // couleur en dur au lieu de semantic.* du thème ; colorer aussi sans négatif, en neutre ou
    // par-dessus une mise en avant.
    const THEMES = themeTokens.THEME_NAMES;
    const TITLE = 'Écarts au budget par service';

    const wrongSign = [];
    for (const id of SIGNED_TEMPLATES) {
      for (const theme of THEMES) {
        const sem = themeTokens.getThemeTokens(theme).semantic;
        for (const polarity of ['HIGHER_IS_BETTER', 'LOWER_IS_BETTER']) {
          const r = tryBuild({ data: ECARTS, template: id, theme, polarity, title: TITLE });
          if (r.error) { wrongSign.push(`${id} × ${theme} × ${polarity} : ${r.error}`); continue; }
          const { config } = emitted(r.spec);
          const values = config.data.datasets[0].data;
          const good = polarity === 'HIGHER_IS_BETTER' ? (v => v >= 0) : (v => v < 0);
          const want = values.map(v => rgb(good(v) ? sem.positive : sem.negative));
          const got = barColors(config);
          const bad = config.data.labels.map((l, i) => [l, got[i], want[i]]).filter(([, g, w]) => g !== w);
          if (bad.length) wrongSign.push(`${id} × ${theme} × ${polarity} : ${bad.length}/${values.length} barres (ex. « ${bad[0][0]} » ${bad[0][1]} au lieu de ${bad[0][2]})`);
        }
      }
    }
    check(wrongSign.length === 0, `Barres signées (${SIGNED_TEMPLATES.join(', ')} × ${THEMES.length} thèmes) : chaque barre a la couleur sémantique de son signe (LOWER : positif = negative)`, named(wrongSign.slice(0, 6)) + (wrongSign.length > 6 ? ` ; +${wrongSign.length - 6}` : ''));

    const defaultSem = themeTokens.getThemeTokens(themeTokens.DEFAULT_THEME).semantic;
    const semantic = [rgb(defaultSem.positive), rgb(defaultSem.negative)];
    const absCsv = write('ecarts-absolus.csv', fs.readFileSync(ECARTS, 'utf8').replace(/,-/g, ','));
    /** @param {string} data @param {string} id @param {string} polarity @param {string} [focus] */
    const colorsFor = (data, id, polarity, focus) => {
      const r = tryBuild({ data, template: id, polarity, focus, title: TITLE });
      if (r.error) return { error: r.error, labels: [], colors: [] };
      const { config } = emitted(r.spec);
      return { error: null, labels: config.data.labels, colors: barColors(config) };
    };
    const sorted = list => list.slice().sort().join('|');

    // Titre qui cite un seul libellé, sans --focus : sur des barres signées, le rouge et le vert
    // du signe priment sur la mise en avant déduite du titre (--focus l'impose toujours).
    // Mutation : laisser la mise en avant déduite du titre griser les barres.
    const cited = [];
    for (const id of SIGNED_TEMPLATES) {
      const r = tryBuild({ data: ECARTS, template: id, polarity: 'LOWER_IS_BETTER', title: 'Ressources humaines dépasse son budget de 2,2 %' });
      if (r.error) { cited.push(`${id} : ${r.error}`); continue; }
      const stray = [...new Set(barColors(emitted(r.spec).config))].filter(c => !semantic.includes(c));
      const deduced = (r.spec.cognitiveFeatures || {}).focus;
      if (stray.length || deduced !== undefined) cited.push(`${id} : couleurs hors signe ${stray.join(' ') || 'aucune'}, mise en avant ${deduced === undefined ? 'aucune' : `« ${deduced} »`}`);
    }
    check(cited.length === 0, 'Titre citant un seul service, sans --focus, sur barres signées : chaque barre garde la couleur de son signe, aucune mise en avant déduite', named(cited));

    const noNegative = [];
    for (const id of SIGNED_TEMPLATES) {
      const hi = colorsFor(absCsv, id, 'HIGHER_IS_BETTER');
      const lo = colorsFor(absCsv, id, 'LOWER_IS_BETTER');
      if (hi.error || lo.error) { noNegative.push(`${id} : ${hi.error || lo.error}`); continue; }
      if (hi.colors.join('|') !== lo.colors.join('|')) noNegative.push(`${id} : HIGHER ${hi.colors.join(' ')} ≠ LOWER ${lo.colors.join(' ')}`);
      else if (hi.colors.some(c => semantic.includes(c))) noNegative.push(`${id} : couleur sémantique sur une série sans négatif`);
    }
    check(noNegative.length === 0, 'Série sans valeur négative : couleurs identiques en HIGHER et LOWER, aucune couleur sémantique (inchangé)', named(noNegative));

    const neutral = [];
    for (const id of SIGNED_TEMPLATES) {
      for (const polarity of ['NEUTRAL_CATEGORICAL', 'TARGET_BASED']) {
        const signed = colorsFor(ECARTS, id, polarity);
        const plain = colorsFor(absCsv, id, polarity);
        if (signed.error || plain.error) { neutral.push(`${id} × ${polarity} : ${signed.error || plain.error}`); continue; }
        if (signed.colors.some(c => semantic.includes(c))) neutral.push(`${id} × ${polarity} : couleur sémantique sur une barre`);
        else if (sorted(signed.colors) !== sorted(plain.colors)) neutral.push(`${id} × ${polarity} : couleurs ${signed.colors.join(' ')} ≠ série sans négatif ${plain.colors.join(' ')}`);
      }
    }
    check(neutral.length === 0, 'NEUTRAL_CATEGORICAL et TARGET_BASED sur barres signées : mêmes couleurs que sans négatif, aucune couleur sémantique (inchangé)', named(neutral));

    const FOCUS = 'Systèmes d information';
    const focus = [];
    for (const id of SIGNED_TEMPLATES) {
      for (const polarity of ['HIGHER_IS_BETTER', 'LOWER_IS_BETTER']) {
        const r = colorsFor(ECARTS, id, polarity, FOCUS);
        if (r.error) { focus.push(`${id} × ${polarity} : ${r.error}`); continue; }
        const i = r.labels.indexOf(FOCUS);
        const others = r.colors.filter((c, k) => k !== i);
        const greys = new Set(others);
        if (i < 0) focus.push(`${id} × ${polarity} : « ${FOCUS} » absent des libellés`);
        else if (greys.size !== 1) focus.push(`${id} × ${polarity} : ${greys.size} couleurs hors mise en avant (${[...greys].join(' ')})`);
        else if (semantic.includes(others[0]) || others[0] === r.colors[i]) focus.push(`${id} × ${polarity} : le reste (${others[0]}) n'est pas un gris distinct de l'élément cité (${r.colors[i]})`);
      }
    }
    check(focus.length === 0, `--focus "${FOCUS}" sur barres signées : le reste partage un gris non sémantique, distinct de l'élément cité (la mise en avant garde la priorité)`, named(focus));

    // Mise en avant non déduite : la sortie de make le dit, sans quoi l'agent croit le libellé coloré.
    // Mutation : abandonner la mise en avant en silence ; annoncer la note aussi sans libellé cité ;
    // l'annoncer en NEUTRAL_CATEGORICAL où la mise en avant reste déduite.
    const HR = 'Ressources humaines';
    const skipped = `pas de mise en avant de « ${HR} »`;
    const make = (/** @type {string} */ title, /** @type {string} */ polarity, /** @type {string} */ dir) =>
      cli(['make', ECARTS, '--template', 'bar-chart-horizontal', '--title', title, '--polarity', polarity, '--no-check', '-o', `output/${dir}`]);
    const signedCited = make('Ressources humaines dépasse son budget de 2,2 %', 'LOWER_IS_BETTER', 'note-signe-cite');
    const noteLine = signedCited.out.split('\n').find(l => l.includes(skipped)) || '';
    check(signedCited.code === 0 && /^note : /.test(noteLine.trim()) && noteLine.includes('rouge et le vert') && noteLine.includes(`--focus "${HR}"`),
      `make, titre citant « ${HR} » sur barres signées : la sortie annonce la mise en avant non déduite et comment l'imposer`,
      `exit ${signedCited.code} ; sortie : ${signedCited.out.trim().split('\n').slice(0, 8).join(' | ')}`);
    const signedPlain = make('Deux services dépassent leur budget', 'LOWER_IS_BETTER', 'note-signe-sans');
    check(signedPlain.code === 0 && !signedPlain.out.includes('pas de mise en avant'),
      'make, titre sans libellé sur barres signées : aucune note de mise en avant',
      `exit ${signedPlain.code} ; sortie : ${signedPlain.out.trim().split('\n').slice(0, 8).join(' | ')}`);
    const neutralCited = make('Ressources humaines dépasse son budget de 2,2 %', 'NEUTRAL_CATEGORICAL', 'note-neutre');
    check(neutralCited.code === 0 && !neutralCited.out.includes('pas de mise en avant') && neutralCited.out.includes(`mise en avant « ${HR} » (citée dans le titre`),
      `make en NEUTRAL_CATEGORICAL, titre citant « ${HR} » : mise en avant déduite et annoncée comme avant`,
      `exit ${neutralCited.code} ; sortie : ${neutralCited.out.trim().split('\n').slice(0, 8).join(' | ')}`);
  });

  // ==========================================================================================
  section('§ 4. Nombres à la française', () => {
    // Mutation : formateur d'étiquettes qui rend la valeur brute (Chart.js écrit « 15.7 ») ou
    // toFixed/toString ; décimales non alignées dans la série (« 4 » à côté de « 4,1 ») ; delta
    // KPI en `${delta}%` (« +12.4% ») ; R² en toFixed (« R² = 0.82 »).

    const labelCases = [];
    for (const id of SIGNED_TEMPLATES) {
      const r = tryBuild({ data: ECARTS, template: id, title: 'Écarts au budget par service' });
      if (r.error) { labelCases.push(`${id} : ${r.error}`); continue; }
      const { config } = emitted(r.spec);
      const values = config.data.datasets[0].data;
      for (const [v, want] of [[15.7, '15,7'], [-12.5, `${MINUS}12,5`]]) {
        const f = formatLabel(config, values.indexOf(v));
        if (f.none) { labelCases.push(`${id} : aucun formateur d'étiquettes`); break; }
        if (!isFr(f.out, String(want))) labelCases.push(`${id} : ${v} → « ${f.out} » au lieu de « ${want} »`);
      }
    }
    check(labelCases.length === 0, `Étiquettes de valeur (${SIGNED_TEMPLATES.join(', ')}) : « 15,7 » et « ${MINUS}12,5 »`, named(labelCases));

    const sameDecimals = [];
    const decimalsCsv = write('decimales.csv', 'produit,ventes\nAlpha,4\nBêta,4.1\nGamma,3.6\nDelta,2.5\nEpsilon,5.2\n');
    for (const id of SIGNED_TEMPLATES) {
      const r = tryBuild({ data: decimalsCsv, template: id, title: 'Ventes par produit' });
      if (r.error) { sameDecimals.push(`${id} : ${r.error}`); continue; }
      const { config } = emitted(r.spec);
      const f = formatLabel(config, config.data.datasets[0].data.indexOf(4));
      if (f.none) sameDecimals.push(`${id} : aucun formateur d'étiquettes`);
      else if (!isFr(f.out, '4,0')) sameDecimals.push(`${id} : 4 → « ${f.out} » au lieu de « 4,0 » (série à une décimale)`);
    }
    check(sameDecimals.length === 0, 'Même nombre de décimales dans une série : « 4,0 » à côté de « 4,1 »', named(sameDecimals));

    // Décimales d'une série : celles écrites dans les données, plafonnées à 1 dès 10, à 2 entre
    // 1 et 10, à 3 sous 1. Un zéro arrondi n'a pas de signe.
    const fmtSeries = (data, v) => themeTokens.formatSeriesLabel(v, { dataset: { data } });
    const ruleCases = [
      [[0.04, 0.12, 0.023], ['0,040', '0,120', '0,023']],
      [[15.7, -12.5, 4], ['15,7', `${MINUS}12,5`, '4,0']],
      [[2.345, 4.1], ['2,35', '4,10']],
      [[0.04, -0.04, 0.5], ['0,04', `${MINUS}0,04`, '0,50']],
      [[15.7, -0.04], ['15,7', '0,0']],
      // Total calculé : le bruit du flottant (3.3000000000000003) n'ajoute pas de décimale.
      [[1.1, 2.2, 1.1 + 2.2], ['1,1', '2,2', '3,3']]
    ];
    const wrongRule = [];
    for (const [data, wants] of ruleCases) {
      data.forEach((v, i) => { const got = String(fmtSeries(data, v)); if (!isFr(got, String(wants[i]))) wrongRule.push(`[${data.join(', ')}] : ${v} → « ${got} » au lieu de « ${wants[i]} »`); });
    }
    check(wrongRule.length === 0, 'formatSeriesLabel : décimales écrites, plafonnées selon la plus grande valeur (« 0,040 », « 2,35 », « 4,0 »), zéro arrondi sans signe', named(wrongRule));

    // Petites valeurs dans les templates qui rendaient la valeur brute avant le formateur commun.
    const smallCsv = write('petites.csv', 'produit,part,autre\nAlpha,0.04,0.5\nBêta,0.12,0.3\nGamma,0.023,0.2\n');
    const erased = [];
    for (const id of ['bar-chart-horizontal', 'grouped-bar-chart', 'lollipop-chart', 'stacked-bar-chart']) {
      const r = tryBuild({ data: smallCsv, template: id, title: 'Parts par produit' });
      if (r.error) { erased.push(`${id} : ${r.error}`); continue; }
      const { config } = emitted(r.spec);
      const ds = config.data.datasets[0].data;
      for (const [v, want] of [[0.04, '0,040'], [0.023, '0,023']]) {
        const f = formatLabel(config, ds.indexOf(v));
        if (f.none) { erased.push(`${id} : aucun formateur d'étiquettes`); break; }
        if (!isFr(f.out, String(want))) erased.push(`${id} : ${v} → « ${f.out} » au lieu de « ${want} »`);
      }
    }
    check(erased.length === 0, 'Petites valeurs (0,04, 0,023) : « 0,040 », « 0,023 » sur bar-chart-horizontal, grouped-bar-chart, lollipop-chart, stacked-bar-chart', named(erased));

    // Balayage des formateurs d'étiquettes des templates catégories × séries : jamais « 4.1 ».
    const englishLabels = [];
    let formatters = 0;
    for (const t of registry.templates) {
      if (T.shapeOfTemplate(templateModule(t.id).DEFAULT_DATA, t.id).shape !== 'labels-datasets') continue;
      const r = tryBuild({ data: decimalsCsv, template: t.id, title: 'Ventes par produit' });
      if (r.error) continue;
      let config;
      // Une série là où le template en attend deux : il le signale en console, hors sujet ici.
      const consoleError = console.error;
      console.error = () => {};
      try { config = emitted(r.spec).config; } catch (e) { continue; } finally { console.error = consoleError; }
      if (!config || !config.data || !Array.isArray(config.data.datasets) || !config.data.datasets[0]) continue;
      const data = config.data.datasets[0].data;
      let has = false;
      for (let i = 0; i < data.length; i++) {
        let f;
        try { f = formatLabel(config, i); } catch (e) { break; }
        if (f.none) break;
        has = true;
        if (/\d\.\d/.test(f.out)) { englishLabels.push(`${t.id} : « ${f.out} »`); break; }
      }
      if (has) formatters++;
    }
    check(formatters > 0 && englishLabels.length === 0, `Formateurs d'étiquettes des templates catégories × séries (${formatters} balayés) : aucune décimale à l'anglaise`, named(englishLabels));

    // Delta de carte KPI : ancré sur « +12,4 » (le titre peut citer « 12,4 % » sans le delta).
    const kpi = tryBuild({ data: MRR, template: 'kpi-standard', title: 'Le MRR progresse en novembre' });
    const kpiText = kpi.error ? '' : emitted(kpi.spec).text;
    const kpiDelta = (frNorm(kpiText).match(/\+12[.,]4\s?%?/) || [''])[0];
    check(kpiText.length > 0 && frNorm(kpiText).includes(frNorm(`+12,4${NBSP}%`)), 'Delta de la carte kpi-standard (mrr.json) : « +12,4 % »', kpi.error || `reçu « ${kpiDelta || '(delta introuvable)'} »`);

    // Balayage des cartes KPI avec leur DEFAULT_DATA : tout pourcentage signé à la française.
    const badDeltas = [];
    let cards = 0;
    for (const t of registry.templates) {
      const mod = templateModule(t.id);
      if (typeof mod.renderCard !== 'function') continue;
      cards++;
      const el = fakeElement();
      try { mod.renderCard(el, null, themeTokens.DEFAULT_THEME); } catch (e) { badDeltas.push(`${t.id} : ${firstLine(e)}`); continue; }
      const found = visibleText(el.innerHTML).match(SIGNED_PERCENT) || [];
      const bad = found.filter(s => !FR_SIGNED_PERCENT.test(s));
      if (bad.length) badDeltas.push(`${t.id} : « ${bad.join(' », « ')} »`);
    }
    check(cards > 0 && badDeltas.length === 0, `Deltas des ${cards} cartes KPI (DEFAULT_DATA) : virgule décimale, espace insécable avant « % »`, named(badDeltas));

    // R² : valeur calculée ici sur budget-ventes.csv (moindres carrés), écrite avec une virgule.
    const pts = fs.readFileSync(BUDGET, 'utf8').trim().split('\n').slice(1).map(l => l.split(',').map(Number));
    const n = pts.length;
    const mx = pts.reduce((s, p) => s + p[0], 0) / n;
    const my = pts.reduce((s, p) => s + p[1], 0) / n;
    const sxy = pts.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0);
    const sxx = pts.reduce((s, p) => s + (p[0] - mx) ** 2, 0);
    const syy = pts.reduce((s, p) => s + (p[1] - my) ** 2, 0);
    const r2 = (sxy * sxy) / (sxx * syy);
    const r2Fr = r2.toFixed(2).replace('.', ',');
    const badR2 = [];
    for (const id of ['scatter-plot', 'scatter-regression', 'joint-scatter-marginals']) {
      const r = tryBuild({ data: BUDGET, template: id, mapping: { x: X_COL, y: Y_COL }, title: 'Les ventes suivent le budget publicitaire' });
      if (r.error) { badR2.push(`${id} : ${r.error}`); continue; }
      const labels = emitted(r.spec).config.data.datasets.map(d => String(d.label || '')).filter(l => l.includes('R²'));
      if (!labels.length) { badR2.push(`${id} : aucune légende R²`); continue; }
      for (const label of labels) {
        const m = label.match(R2_VALUE);
        const written = m ? m[1] : '';
        const decimals = written.includes(',') ? written.split(',')[1].length : 0;
        const value = Number(frNorm(written).replace(',', '.'));
        // Toute la légende calculée : « r = 0.906 » à côté de « R² = 0,82 » reste un défaut.
        if (!written.includes(',') || Math.abs(value - r2) > 10 ** -decimals || /\d\.\d/.test(label)) badR2.push(`${id} : « ${label} » (attendu R² = ${r2Fr})`);
      }
    }
    check(badR2.length === 0, `Légende R² calculée (scatter-plot, scatter-regression, joint-scatter-marginals) : « R² = ${r2Fr} »`, named(badR2));
  });
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log('\n======================================================================');
console.log(` Justesse par défaut : ${passed}/${passed + failed} tests réussis, ${failed} en échec`);
console.log('======================================================================');
process.exit(failed ? 1 : 0);
