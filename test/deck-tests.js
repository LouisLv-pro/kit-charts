// @ts-check
/**
 * @file test/deck-tests.js
 * @description Tests Node du diaporama (spec docs/specs/diaporama.md, sections Résolution à
 * Rendu). Comportement observable seulement : on lance `kit-charts deck`, `describe-deck` et
 * `brand check` (code de sortie, sortie, --json, fichiers écrits, deck-resolu.json) et on appelle
 * les exports nommés par la spec. Jamais d'assertion sur le source.
 *
 * Sans Chrome ni réseau : tout `deck` est lancé avec --no-check. Les sorties vont dans un dossier
 * temporaire (jamais output/). Chaque module absent donne un FAIL nommé, sans interrompre la suite.
 *
 * Mutation attrapée par chaque section : voir le commentaire « Mutation » en tête de chaque
 * `section(...)`.
 * Discipline (AGENTS.md) : fautifs nommés en boucle, invariants relationnels, valeurs exactes.
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const util = require('util');
const zlib = require('zlib');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const SCRIPTS = path.join(ROOT, '.agents/skills/kit-charts/scripts');
const CLI = path.join(ROOT, 'bin/kit-charts.js');
const FIX = path.join(__dirname, 'fixtures/deck');
const BENCH = path.join(__dirname, 'fixtures/benchmark');
const REGLES = path.join(FIX, 'regles/analyses');
const GABARITS_DIR = path.join(ROOT, 'gabarits');
const registry = require(path.join(ROOT, '.agents/skills/kit-charts/registry.json'));
const themeTokens = require(path.join(ROOT, 'themes/theme-tokens.js'));
const { getContrastRatio } = require(path.join(SCRIPTS, 'validate-chart.js'));
const { parseRenderStatus } = require(path.join(SCRIPTS, 'render-check.js'));
const { slugify } = require(path.join(SCRIPTS, 'make-chart.js'));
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
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** Entrées triées par clé : comparer deux objets sans dépendre de l'ordre des clés. */
const sortedEntries = o => Object.keys(o || {}).sort().map(k => [k, o[k]]);
const named = list => (list.length ? list.join(' ; ') : '');
const firstLine = e => String((e && e.message) || e).split('\n')[0];
const clip = (s, n = 300) => String(s).replace(/\s+/g, ' ').slice(0, n);

/** @param {string} title @param {() => any} fn */
async function section(title, fn) {
  console.log(`\n🔹 ${title}`);
  try {
    await fn();
  } catch (e) {
    check(false, `${title} : exception inattendue`, firstLine(e));
  }
}

/** Charge un module de scripts/ ; absent : un FAIL nommé, la suite continue. */
function load(rel) {
  try {
    return require(path.join(SCRIPTS, rel));
  } catch (e) {
    check(false, `module ${rel} chargeable`, firstLine(e));
    return null;
  }
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kc-deck-'));
let seq = 0;
function freshDir(label) {
  const dir = path.join(tmp, `${String(++seq).padStart(3, '0')}-${label}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Vrai spawn CLI : réservé aux tests du binaire, codes de sortie, env et routage. @param {string[]} args @param {{cwd?: string, env?: any}} [o] */
function cli(args, o = {}) {
  const r = spawnSync(process.execPath, [CLI, ...args], {
    cwd: o.cwd || tmp,
    encoding: 'utf8',
    env: o.env || process.env,
    timeout: 180000,
    maxBuffer: 64 * 1024 * 1024
  });
  const stdout = r.stdout || '';
  const stderr = r.stderr || '';
  return { code: r.status, stdout, stderr, out: stdout + stderr };
}

/** Exécution in-process de deck / brand / describe-deck (capture stdout/stderr, cwd isolé). */
/** @type {Promise<any>} */
let captureQueue = Promise.resolve();
/** @param {string[]} args @param {{cwd?: string}} [o] */
function cliInProc(args, o = {}) {
  const run = async () => {
    const [cmd, ...rest] = args;
    const origLog = console.log;
    const origErr = console.error;
    let stdout = '';
    let stderr = '';
    console.log = (...a) => {
      stdout += util.format(...a) + '\n';
    };
    console.error = (...a) => {
      stderr += util.format(...a) + '\n';
    };
    let code;
    try {
      const env = { cwd: o.cwd || tmp };
      if (cmd === 'deck') code = await DECK.runDeck(rest, env);
      else if (cmd === 'brand') code = DECK.runBrand(rest, env);
      else if (cmd === 'describe-deck') code = DECK.runDescribeDeck(rest);
      else throw new Error(`cliInProc ne gère pas la commande « ${cmd} »`);
    } finally {
      console.log = origLog;
      console.error = origErr;
    }
    return { code, stdout, stderr, out: stdout + stderr };
  };
  const next = captureQueue.then(run, run);
  captureQueue = next.catch(() => {});
  return next;
}

/**
 * Lance `deck` (toujours --no-check) via un vrai spawn CLI.
 * @param {string} deckFile
 * @param {{out?: string, json?: boolean, args?: string[], cwd?: string, env?: any, noOut?: boolean}} [o]
 */
function runDeckSpawn(deckFile, o = {}) {
  const out = o.out || path.join(freshDir('sortie'), 'out');
  const args = ['deck', deckFile, ...(o.noOut ? [] : ['-o', out]), '--no-check'];
  if (o.json) args.push('--json');
  args.push(...(o.args || []));
  const r = cli(args, { cwd: o.cwd, env: o.env });
  let json = null;
  if (o.json) {
    try {
      json = JSON.parse(r.stdout);
    } catch {
      json = null;
    }
  }
  return { r, out, json };
}

/**
 * Lance `deck` (toujours --no-check) in-process. out : dossier de sortie absolu, non créé par défaut.
 * @param {string} deckFile
 * @param {{out?: string, json?: boolean, args?: string[], cwd?: string, noOut?: boolean}} [o]
 */
async function runDeck(deckFile, o = {}) {
  const out = o.out || path.join(freshDir('sortie'), 'out');
  const args = ['deck', deckFile, ...(o.noOut ? [] : ['-o', out]), '--no-check'];
  if (o.json) args.push('--json');
  args.push(...(o.args || []));
  const r = await cliInProc(args, { cwd: o.cwd });
  let json = null;
  if (o.json) {
    try {
      json = JSON.parse(r.stdout);
    } catch {
      json = null;
    }
  }
  return { r, out, json };
}

function writeDeck(deck, label) {
  const dir = freshDir(label);
  const file = path.join(dir, 'deck.json');
  fs.writeFileSync(file, JSON.stringify(deck, null, 2));
  return file;
}

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}
function readFileSafe(file) {
  try {
    return fs.readFileSync(file);
  } catch {
    return Buffer.alloc(0);
  }
}
function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}
const readResolu = out => readJson(path.join(out, 'deck-resolu.json'));
const readHtml = out => readText(path.join(out, 'index.html'));

/** Contenu d'un dossier : noms et octets, pour prouver qu'il est resté intact. */
function snapshotDir(dir) {
  /** @type {Record<string, string>} */
  const snap = {};
  const walk = (d, prefix) => {
    fs.readdirSync(d, { withFileTypes: true }).forEach(e => {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p, prefix + e.name + '/');
      else snap[prefix + e.name] = fs.readFileSync(p).toString('base64');
    });
  };
  walk(dir, '');
  return snap;
}

/** Issues « <gravité> <ruleId> (...) » d'une sortie texte (deck, brand check). */
function issues(text) {
  return [...String(text).matchAll(/^[ \t]*(erreur|avertissement) ((?:DECK|BRAND)_[A-Z_]+)\b.*$/gm)].map(m => ({
    severity: m[1],
    ruleId: m[2],
    line: m[0].trim()
  }));
}

const unesc = s =>
  String(s)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&#x27;|&apos;/g, "'")
    .replace(/&amp;/g, '&');

/** Diapositives d'une page : { n, tag (balise ouvrante), inner }. */
function slideSections(html) {
  return [...html.matchAll(/<section\b([^>]*\bdata-kc-slide="(\d+)"[^>]*)>([\s\S]*?)<\/section>/g)].map(m => ({
    n: Number(m[2]),
    tag: m[1],
    inner: m[3]
  }));
}
const plainText = inner => unesc(inner.replace(/<template[\s\S]*?<\/template>/g, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

/** Texte de l'élément marqué data-kc-role="<role>" (balises fermantes appariées). */
function roleText(inner, role) {
  const m = new RegExp(`<([a-z0-9]+)\\b[^>]*data-kc-role="${role}"[^>]*>`, 'i').exec(inner);
  if (!m) return null;
  const rest = inner.slice(m.index + m[0].length);
  const tagRe = new RegExp(`<(/?)${m[1]}\\b[^>]*>`, 'gi');
  let depth = 1;
  let end = rest.length;
  let t;
  while ((t = tagRe.exec(rest))) {
    depth += t[1] ? -1 : 1;
    if (!depth) {
      end = t.index;
      break;
    }
  }
  return unesc(rest.slice(0, end).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

// --- Données de test ----------------------------------------------------------------------

const H = 'HIGHER_IS_BETTER';
const FR = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf'];
const words = n => Array.from({ length: n }, () => 'mot').join(' ');

/** Preuve de base : titre sans chiffre, un seul graphique en barres. */
const proof = (analysis, over = {}) =>
  Object.assign(
    {
      analysis,
      title: `Le total ${analysis.replace(/\d/g, d => FR[Number(d)])} progresse nettement`,
      subtitle: 'En k€',
      polarity: H,
      template: 'bar-chart-vertical'
    },
    over
  );
const light = (i, over = {}) => proof(`legere-${i}`, over);
const heavy = (i, over = {}) =>
  proof(`lourd-${i}`, Object.assign({ template: 'bar-chart-horizontal', title: `Le volume ${FR[i]} progresse nettement` }, over));
const kpi = (i, over = {}) => proof(`kpi-${i}`, Object.assign({ template: 'kpi-standard', subtitle: undefined }, over));
const pair = (a, b, over = {}) =>
  proof(a, Object.assign({ analysis: undefined, analyses: [a, b], title: `Le total ${a.replace(/\d/g, d => FR[Number(d)])} dépasse ${b.replace(/\d/g, d => FR[Number(d)])}` }, over));
/** @type {(sections: any[], over?: any) => any} */
const mk = (sections, over = {}) => Object.assign({ title: 'Test des règles', data: REGLES, sections, conclusion: ['Agir dès lundi'] }, over);
const sec = (title, slides) => ({ title, slides });
const two = (a, b) => [sec('Ventes', a), sec('Clients', b)];
const baseDeck = () => mk(two([light(1)], [light(2)]));
const clone = o => JSON.parse(JSON.stringify(o));

// --- Modules du diaporama (absents en phase rouge) ---------------------------------------------

const VD = load('validate-deck.js');
const BRAND = load('brand.js');
const VC = load('validate-chart.js');
const MC = load('make-chart.js');
const DECK = load('deck.js');
load('deck-data.js');

// --- Fixtures lancées une fois ---------------------------------------------------------------------

const COMPLET_FILE = path.join(FIX, 'complet/deck.json');
const COMPLET_ANALYSES = path.join(FIX, 'complet/analyses');
const gabaritsOnDisk = () => {
  try {
    return fs
      .readdirSync(GABARITS_DIR, { withFileTypes: true })
      .filter(e => e.isDirectory() && !e.name.startsWith('_') && fs.existsSync(path.join(GABARITS_DIR, e.name, 'gabarit.json')))
      .map(e => e.name)
      .sort();
  } catch {
    return [];
  }
};
const SPEC_GABARITS = [
  'chiffre-cle',
  'comparaison',
  'conclusion',
  'couverture',
  'graphique',
  'graphique-commentaire',
  'intercalaire',
  'kpi-graphique',
  'rangee-kpi',
  'resume',
  'sommaire',
  'tableau'
];
/** Les six styles de la spec diaporama-styles.md § 1 et leur mode. */
const STYLE_IDS = ['editorial', 'institutionnel', 'lisible', 'observatoire', 'projection', 'suisse'];
const STYLE_MODE = {
  editorial: 'clair',
  institutionnel: 'clair',
  lisible: 'clair',
  observatoire: 'sombre',
  projection: 'sombre',
  suisse: 'clair'
};
const STYLES_DIR = path.join(GABARITS_DIR, '_styles');
const PROOF_GABARITS = [
  'graphique',
  'graphique-commentaire',
  'comparaison',
  'chiffre-cle',
  'rangee-kpi',
  'kpi-graphique',
  'tableau'
];
const COMPLET_EXPECTED =['couverture', 'resume', 'intercalaire', 'graphique', 'graphique-commentaire', 'intercalaire', 'comparaison', 'chiffre-cle', 'conclusion', 'intercalaire', 'graphique'];

const completJson = runDeckSpawn(COMPLET_FILE, { json: true });
const completText = runDeckSpawn(COMPLET_FILE);
const completResolu = readResolu(completJson.out);
const completHtml = readHtml(completJson.out);

// ============================================================================================
(async () => {
  console.log('======================================================================');
  console.log(' 🧪 TESTS DU DIAPORAMA : kit-charts deck (phase rouge avant implémentation)');
  console.log('======================================================================');

  // Mutation : RULES oublie une règle de la spec, change une gravité, ou DENSE_LIMITS change un seuil.
  await section('Contrat de validate-deck.js : RULES, champs, seuils', () => {
    if (!VD) return check(false, 'validate-deck.js exporte RULES, DECK_FIELDS, SLIDE_FIELDS, DENSE_LIMITS, formatIssue, countWords, normalizeMeasure');
    const expected = {
      DECK_SCHEMA: 'ERROR', DECK_UNKNOWN_FIELD: 'WARNING', DECK_DATA_MISSING: 'ERROR', DECK_DATA_NO_ANALYSIS_COLUMN: 'ERROR',
      DECK_ANALYSIS_UNKNOWN: 'ERROR', DECK_ANALYSIS_EMPTY: 'ERROR', DECK_ANALYSIS_DUPLICATE: 'ERROR', DECK_ANALYSIS_REPEATED: 'WARNING',
      DECK_MAX_CHARTS: 'ERROR', DECK_GABARIT_UNKNOWN: 'ERROR', DECK_GABARIT_MISMATCH: 'ERROR', DECK_COMPARISON_INCOMPATIBLE: 'ERROR',
      DECK_THEME_BRAND_MISMATCH: 'ERROR', DECK_CONCLUSION_LIMIT: 'ERROR', DECK_TITLE_TOO_LONG: null, DECK_COMMENT_TOO_LONG: null,
      DECK_ACTION_TOO_LONG: 'WARNING', DECK_KEY_LIMIT: 'WARNING', DECK_KEY_IN_APPENDIX: 'WARNING', DECK_NO_CONCLUSION: 'WARNING',
      DECK_SECTION_EMPTY: 'WARNING', DECK_SECTION_TOO_LONG: 'WARNING', DECK_DENSE_STREAK: 'WARNING', DECK_TEMPLATE_MONOTONY: 'WARNING', DECK_SAME_MEASURE_SEQUENCE: 'WARNING',
      DECK_MEASURE_INCONSISTENT: 'WARNING', BRAND_SCHEMA: 'ERROR', BRAND_CONTRAST: 'ERROR', BRAND_LOGO_MISSING: 'ERROR',
      BRAND_LOGO_FORMAT: 'ERROR', BRAND_LOGO_SMALL: 'WARNING', BRAND_SVG_UNSAFE: 'WARNING', BRAND_SEMANTIC_CLASH: 'WARNING',
      // Spec diaporama-styles.md § 2 et § 4.
      DECK_STYLE_UNKNOWN: 'ERROR', DECK_STYLE_THEME_MISMATCH: 'ERROR', BRAND_STYLE: 'ERROR',
      BRAND_FONT_MISSING: 'ERROR', BRAND_FONT_FORMAT: 'ERROR', BRAND_FONT_HEAVY: 'WARNING'
    };
    const rules = Array.isArray(VD.RULES) ? VD.RULES : [];
    const ids = rules.map(r => r.ruleId);
    const missing = Object.keys(expected).filter(id => !ids.includes(id));
    const extra = ids.filter(id => !(id in expected));
    const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
    check(!missing.length && !extra.length && !dup.length, 'RULES : exactement les règles DECK_* du § 6 et BRAND_* du § 7, sans doublon',
      `manquantes : ${missing.join(', ') || 'aucune'} ; en trop : ${extra.join(', ') || 'aucune'} ; doublons : ${dup.join(', ') || 'aucun'}`);
    const wrongSeverity = rules.filter(r => (expected[r.ruleId] === null ? !['ERROR', 'WARNING'].includes(r.severity) : r.ruleId in expected && r.severity !== expected[r.ruleId])).map(r => `${r.ruleId}=${r.severity}`);
    check(rules.length > 0 && !wrongSeverity.length, 'RULES : chaque gravité est celle de la spec', named(wrongSeverity));

    const names = F => (Array.isArray(F) ? F.map(x => (typeof x === 'string' ? x : x && (x.name || x.field))) : F ? Object.keys(F) : []);
    const sorted = a => [...a].sort();
    check(same(sorted(names(VD.DECK_FIELDS)), sorted(['title', 'subtitle', 'author', 'date', 'data', 'brand', 'theme', 'style', 'sections', 'conclusion'])), 'DECK_FIELDS : les 9 champs du § 1 et style (spec diaporama-styles § 2)', clip(JSON.stringify(names(VD.DECK_FIELDS))));
    check(
      same(sorted(names(VD.SLIDE_FIELDS)), sorted(['analysis', 'analyses', 'title', 'subtitle', 'polarity', 'measure', 'comment', 'notes', 'key', 'appendix', 'gabarit', 'labels', 'captions', 'intent', 'template', 'focus', 'columns', 'footnote'])),
      'SLIDE_FIELDS : les 18 champs du § 1',
      clip(JSON.stringify(names(VD.SLIDE_FIELDS)))
    );
    check(same(sorted(names(VD.SECTION_FIELDS)), ['slides', 'title']), 'SECTION_FIELDS : title et slides', clip(JSON.stringify(names(VD.SECTION_FIELDS))));
    check(same(VD.DENSE_LIMITS, { categories: 7, series: 3, streak: 2 }), 'DENSE_LIMITS = { categories: 7, series: 3, streak: 2 }', JSON.stringify(VD.DENSE_LIMITS));

    check(VD.countWords && VD.countWords('un  deux\n trois ') === 3 && VD.countWords('  mot  ') === 1, 'countWords : sauts de ligne et espaces multiples comptés comme un séparateur', `${VD.countWords && VD.countWords('un  deux\n trois ')}`);
    const nm = VD.normalizeMeasure ? [VD.normalizeMeasure('  Résultat Brut '), VD.normalizeMeasure('ÇA')] : [];
    check(same(nm, ['resultat brut', 'ca']), 'normalizeMeasure : trim, minuscules, accents retirés', JSON.stringify(nm));

    const issue = { ruleId: 'DECK_KEY_LIMIT', severity: 'WARNING', message: 'Quatre diapositives key', fix: 'garder trois titres', slide: { n: 3, title: 'Lille mène', section: 'Ventes' }, field: null };
    const line = VD.formatIssue ? VD.formatIssue(issue) : '';
    check(line.startsWith('avertissement DECK_KEY_LIMIT (section « Ventes », diapositive 3 : « Lille mène ») : Quatre diapositives key') && /Correctif : garder trois titres\.?$/.test(line), 'formatIssue : format du § 6 pour une diapositive', line);
    const fieldLine = VD.formatIssue ? VD.formatIssue({ ruleId: 'DECK_CONCLUSION_LIMIT', severity: 'ERROR', message: 'Quatre actions', fix: 'en garder trois', slide: null, field: 'conclusion' }) : '';
    check(/^erreur DECK_CONCLUSION_LIMIT \([^)]*conclusion[^)]*\) : Quatre actions/.test(fieldLine) && !/diapositive/.test(fieldLine), 'formatIssue : une règle de niveau diaporama cite le champ, pas une diapositive', fieldLine);
  });

  // Mutation : isHeavy ignore une des trois causes, ou décale un seuil (> 7, > 3).
  await section('isHeavy : diapositive lourde (§ 6, précisions)', () => {
    if (!VD || typeof VD.isHeavy !== 'function') return check(false, 'isHeavy exporté par validate-deck.js');
    const fam = id => (registry.templates.find(t => t.id === id) || {}).family;
    const slide = (gabarit, template, fd) => ({ gabarit, structure: false, templates: [template], families: [fam(template)], specs: [{ targetTemplateId: template, formattedData: fd }] });
    const data = (labels, series) => ({ labels: Array.from({ length: labels }, (_, i) => `c${i}`), datasets: Array.from({ length: series }, (_, i) => ({ label: `s${i}`, data: Array.from({ length: labels }, () => 1) })) });
    const heavyOf = (g, t, fd) => VD.isHeavy(slide(g, t, fd), registry);
    check(heavyOf('graphique', 'bar-chart-horizontal', data(7, 1)) === false, '7 catégories : pas lourde');
    check(heavyOf('graphique', 'bar-chart-horizontal', data(8, 1)) === true, '8 catégories : lourde');
    check(heavyOf('graphique', 'line-chart', data(4, 3)) === false, '3 séries : pas lourde');
    check(heavyOf('graphique', 'line-chart', data(4, 4)) === true, '4 séries : lourde');
    check(heavyOf('comparaison', 'bar-chart-vertical', data(3, 1)) === true, 'gabarit comparaison : lourde');
    check(heavyOf('graphique', 'kpi-standard', { value: 1 }) === false, 'carte KPI : pas lourde');
    const multiSlide = (gabarit, templates, fds) => ({
      gabarit,
      structure: false,
      templates,
      families: templates.map(fam),
      specs: templates.map((t, i) => ({ targetTemplateId: t, formattedData: fds[i] }))
    });
    check(VD.isHeavy(multiSlide('rangee-kpi', ['kpi-standard', 'kpi-standard', 'kpi-standard'], [{ value: 1 }, { value: 2 }, { value: 3 }]), registry) === false, 'gabarit rangee-kpi (3 KPI) : pas lourde');
    check(VD.isHeavy(multiSlide('kpi-graphique', ['kpi-standard', 'bar-chart-vertical'], [{ value: 1 }, data(5, 1)]), registry) === false, 'gabarit kpi-graphique avec graphique léger : pas lourde');
    check(VD.isHeavy(multiSlide('kpi-graphique', ['kpi-standard', 'bar-chart-horizontal'], [{ value: 1 }, data(8, 1)]), registry) === true, 'gabarit kpi-graphique avec >7 catégories : lourde');
    check(VD.isHeavy(multiSlide('kpi-graphique', ['kpi-standard', 'line-chart'], [{ value: 1 }, data(4, 4)]), registry) === true, 'gabarit kpi-graphique avec >3 séries : lourde');
    check(VD.isHeavy(multiSlide('kpi-graphique', ['kpi-standard', 'waterfall-chart'], [{ value: 1 }, data(4, 1)]), registry) === true, 'gabarit kpi-graphique avec famille 06 : lourde');
    check(heavyOf('tableau', 'table-kpi-scorecard', { columns: [], rows: [] }) === true, 'gabarit tableau (famille 09) : lourde');
    const wrongFamily = registry.templates
      .filter(t => /^(0[6-9])-/.test(t.family) !== VD.isHeavy(slide('graphique', t.id, data(3, 1)), registry) && !/^00-/.test(t.family))
      .map(t => t.id);
    check(!wrongFamily.length, 'familles 06 à 09 lourdes, familles 01 à 05 légères (lues dans registry.json)', named(wrongFamily));
  });

  // Mutation : ΔE76 oublie la conversion gamma, la normalisation D65 ou la racine.
  await section('deltaE76 (validate-chart.js) sur valeurs de référence', () => {
    if (!VC || typeof VC.deltaE76 !== 'function') return check(false, 'deltaE76 exporté par validate-chart.js');
    /** @type {any[][]} */
    const refs = [['#000000', '#FFFFFF', 100], ['#FF0000', '#00FF00', 170.565], ['#FF0000', '#0000FF', 176.314], ['#808080', '#FFFFFF', 46.415], ['#FFFFFF', '#FFFFFF', 0], ['#2E7D32', '#2F7D33', 0.586]];
    const bad = refs.filter(([a, b, want]) => !(Math.abs(VC.deltaE76(a, b) - want) < 0.2)).map(([a, b, want]) => `${a}/${b} : ${VC.deltaE76(a, b)} au lieu de ${want}`);
    check(!bad.length, 'deltaE76 : 6 paires de référence (CIELAB D65, tolérance 0,2)', named(bad));
    check(Math.abs(VC.deltaE76('#FF0000', '#0000FF') - VC.deltaE76('#0000FF', '#FF0000')) < 1e-9, 'deltaE76 est symétrique');
  });

  // Mutation : buildSpec écrit des fichiers, ou ne reprend pas les choix de make.
  await section('buildSpec (make-chart.js) : pure et identique à make', () => {
    if (!MC || typeof MC.buildSpec !== 'function') return check(false, 'buildSpec exporté par make-chart.js');
    const before = fs.existsSync(path.join(ROOT, 'output')) ? fs.readdirSync(path.join(ROOT, 'output')).sort() : [];
    const c = CASES[2];
    const file = path.join(BENCH, `${c.name}.csv`);
    const res = MC.buildSpec({ data: file, title: c.title, subtitle: c.subtitle, polarity: c.polarity, template: c.template, intent: c.intent });
    const after = fs.existsSync(path.join(ROOT, 'output')) ? fs.readdirSync(path.join(ROOT, 'output')).sort() : [];
    check(same(before, after), 'buildSpec n\'écrit rien dans output/', `avant ${before.length} entrées, après ${after.length}`);
    check(res && same(Object.keys(res).sort(), ['choice', 'focusSource', 'mapping', 'spec']), 'buildSpec renvoie { spec, choice, mapping, focusSource }', res ? Object.keys(res).join(',') : 'rien');
    const dir = freshDir('make-ref');
    const made = cli(['make', file, '--title', c.title, '--subtitle', c.subtitle, '--polarity', c.polarity, '--template', c.template, '--intent', c.intent, '--no-check', '-o', path.join(dir, 'm')]);
    const ref = readJson(path.join(dir, 'm/spec.json'));
    check(made.code === 0 && ref && res && same(res.spec, ref), 'buildSpec(opts).spec égale la spec.json écrite par make avec les mêmes options', clip(JSON.stringify(res && res.spec)));
  });

  // Mutation : le CLI ne route pas la commande, ou la route sans lire le contrat de deck.json.
  await section('§ Commande : sortie, fichiers écrits, --json (fixture complet)', () => {
    const t = completText;
    const lines = t.r.stdout.split('\n').filter(l => l.trim() !== '');
    check(t.r.code === 0, 'complet : exit 0', `exit ${t.r.code} : ${clip(t.r.out)}`);
    const total = completJson.json && completJson.json.slides ? completJson.json.slides.length : 0;
    const charts = completJson.json && completJson.json.slides ? completJson.json.slides.reduce((a, s) => a + s.templates.length, 0) : 0;
    const analysesCount = fs.readdirSync(COMPLET_ANALYSES).filter(f => /\.(csv|tsv|json)$/.test(f)).length;
    check(
      new RegExp(`^diaporama : .*index\\.html \\(${total} diapositives, ${charts} graphiques, style editorial\\)$`, 'm').test(t.r.stdout) && total > 0 && charts === analysesCount,
      'ligne d\'en-tête « diaporama : …/index.html (N diapositives, M graphiques, style editorial) », M = nombre d\'analyses du dossier (spec diaporama-styles § 2 : marque claire sans style, défaut clair)',
      clip(lines[0] || t.r.out)
    );
    check(t.r.code === 0 && lines.length > 0 && lines.length < 40, 'sortie texte de moins de 40 lignes', `exit ${t.r.code}, ${lines.length} lignes`);
    const audited = lines.filter(l => /^\s*\d+\s+\S+.*\baudit : [A-Z_]+(?:[ ,]+[A-Z_]+)*\s*$/.test(l));
    check(audited.length >= 2, 'au moins deux diapositives portent un avertissement d\'audit, en ruleIds seulement', `${audited.length} ligne(s) : ${clip(lines.join(' / '), 400)}`);
    check(lines.includes('fil rouge : Lille mène les ventes 2026 > Le chiffre d\'affaires grimpe tout au long de l\'année'), 'ligne « fil rouge » : les titres key du corps, séparés par « > »', clip(lines.filter(l => /fil rouge/.test(l)).join('|') || 'absente'));
    check(lines.includes('note : 3 intercalaires ajoutés'), 'note : un seul message pour les 3 intercalaires ajoutés (Partie 1, Partie 2, Annexe)', clip(lines.filter(l => /^note/.test(l)).join('|') || 'aucune note'));
    check(lines.some(l => /^note :/.test(l)) && !lines.some(l => /^note.*couverture/i.test(l)), 'la couverture n\'a pas de note (alors que les autres ajouts en ont)');
    check(lines.some(l => /^\s*2\s+resume\s+2 titres/.test(l)), 'ligne du résumé : « 2 resume … 2 titres »', clip(lines.join(' / '), 300));

    const j = completJson.json;
    check(!!j && same(Object.keys(j).sort(), ['errors', 'notes', 'outputPath', 'render', 'slides', 'style', 'valid', 'warnings']), '--json : exactement les clés du § 10 et style (spec diaporama-styles § 2)', j ? Object.keys(j).join(',') : clip(completJson.r.out));
    check(!!j && j.valid === true && same(j.render, { status: 'skipped' }), '--json : valid vrai et render { status: "skipped" } avec --no-check', j ? JSON.stringify(j.render) : 'pas de JSON');
    const badSlideKeys = j && j.slides ? j.slides.filter(s => !same(Object.keys(s).sort(), ['gabarit', 'n', 'templates', 'title'])).map(s => `n=${s.n}`) : ['pas de JSON'];
    check(!badSlideKeys.length, '--json : chaque diapositive a { n, gabarit, templates, title }', named(badSlideKeys));
    check(!!j && path.resolve(completJson.out, 'index.html') === path.resolve(j.outputPath), '--json : outputPath désigne index.html du dossier demandé par -o', j ? j.outputPath : 'pas de JSON');
    check(completJson.r.stdout.trim().startsWith('{') && completJson.r.stdout.trim().endsWith('}'), '--json : stdout ne contient que le JSON');

    const sourceBytes = fs.readFileSync(COMPLET_FILE);
    let copy = Buffer.alloc(0);
    try {
      copy = fs.readFileSync(path.join(completJson.out, 'deck.json'));
    } catch {
      /* absent */
    }
    check(copy.length > 0 && copy.equals(sourceBytes), 'deck.json écrit : copie octet par octet de la demande', `${copy.length} octets lus, ${sourceBytes.length} attendus`);

    const r = completResolu;
    check(!!r && r.version === 1 && Array.isArray(r.slides), 'deck-resolu.json : version 1 et liste de diapositives', r ? `version ${r.version}` : 'illisible');
    check(!!r && !!j && r.slides.length === j.slides.length, 'deck-resolu.json : autant d\'entrées que --json.slides', r && j ? `${r.slides.length} contre ${j.slides.length}` : '');
    check(!!r && !!j && same(r.slides.map(s => [s.n, s.gabarit, s.templates]), j.slides.map(s => [s.n, s.gabarit, s.templates])), 'deck-resolu.json : mêmes numéros, gabarits et templates que --json');
    const wantSource = { deck: COMPLET_FILE, data: COMPLET_ANALYSES, brand: path.join(FIX, 'marques/claire/marque.json') };
    check(!!r && same(r.source, wantSource), 'deck-resolu.json : source en chemins absolus (demande, données, marque)', r ? JSON.stringify(r.source) : '');
    const missingKeys = r && r.slides ? r.slides.filter(s => ['n', 'gabarit', 'section', 'analyses', 'templates', 'specs', 'title'].some(k => !(k in s))).map(s => `n=${s.n}`) : ['illisible'];
    check(!missingKeys.length, 'deck-resolu.json : chaque diapositive a n, gabarit, section, analyses, templates, specs, title', named(missingKeys));

    const sections = slideSections(completHtml);
    const labelled = [...completHtml.matchAll(/<section\b[^>]*\baria-label="/g)].length;
    check(j && sections.length === j.slides.length && labelled === j.slides.length, 'index.html : autant de section[aria-label] que de diapositives', `${labelled} aria-label, ${sections.length} sections, ${j ? j.slides.length : '?'} diapositives`);
    check([...completHtml.matchAll(/\bdata-kc-page="/g)].length === 1, 'index.html : un seul data-kc-page', `${[...completHtml.matchAll(/\bdata-kc-page="/g)].length}`);
  });

  // Mutation : le nom de dossier est construit autrement (slug, défaut), -o .html pris tel quel, ~ ou chemin relatif mal résolus.
  await section('§ Commande : chemins (-o, slug par défaut, ~/, relatif à deck.json)', async () => {
    const cwd = freshDir('cwd');
    const slug = slugify('Bilan commercial 2026');
    const r = await cliInProc(['deck', COMPLET_FILE, '--no-check'], { cwd });
    check(r.code === 0 && r.stdout.includes(`output/${slug}/index.html`), 'sans -o : output/<slug du titre>/ relatif au dossier courant', clip(r.out));
    check(readText(path.join(cwd, 'output', slug, 'index.html')).includes('data-kc-deck'), 'sans -o : la page est dans output/<slug>/ du dossier courant');

    const odd = Object.assign(baseDeck(), { title: '???' });
    const rOdd = await cliInProc(['deck', writeDeck(odd, 'slug'), '--no-check'], { cwd });
    check(rOdd.code === 0 && rOdd.stdout.includes('output/diaporama/index.html'), 'titre sans lettre : slug par défaut « diaporama » (pas « graphique »)', clip(rOdd.out));

    const dirHtml = path.join(freshDir('o'), 'sous', 'page.html');
    const rHtml = await cliInProc(['deck', COMPLET_FILE, `-o=${dirHtml}`, '--no-check', '--json']);
    let parsed = null;
    try {
      parsed = JSON.parse(rHtml.stdout);
    } catch {
      /* hors JSON */
    }
    check(rHtml.code === 0 && !!parsed && path.resolve(parsed.outputPath) === path.join(path.dirname(dirHtml), 'index.html') && readText(path.join(path.dirname(dirHtml), 'index.html')).includes('data-kc-deck'), '-o=dossier/page.html : le dossier de ce chemin est pris, la page s\'appelle index.html', clip(rHtml.out));

    const home = freshDir('home');
    fs.cpSync(COMPLET_ANALYSES, path.join(home, 'analyses'), { recursive: true });
    const d = clone(JSON.parse(readText(COMPLET_FILE)));
    d.data = '~/analyses';
    d.brand = path.join(FIX, 'marques/claire/marque.json');
    const rHome = cli(['deck', writeDeck(d, 'tilde'), '-o', path.join(freshDir('o'), 'out'), '--no-check'], { env: Object.assign({}, process.env, { HOME: home }) });
    check(rHome.code === 0, '`~/` désigne le dossier personnel (données et marque en chemin absolu acceptées)', clip(rHome.out));

    // Mutation : l'implémentation vide le dossier, ou traite tout dossier existant comme remplaçable.
    const sourceBytes = fs.readFileSync(COMPLET_FILE);
    const occupied = path.join(freshDir('occupe'), 'out');
    fs.mkdirSync(occupied);
    fs.writeFileSync(path.join(occupied, 'autre.txt'), 'à garder');
    const beforeOccupied = snapshotDir(occupied);
    const refused = await cliInProc(['deck', COMPLET_FILE, '-o', occupied, '--no-check']);
    check(refused.code === 2 && refused.out.includes('--force') && !/Commande inconnue/.test(refused.out) && same(beforeOccupied, snapshotDir(occupied)), 'dossier occupé sans deck.json : exit 2, message utile, dossier inchangé', `exit ${refused.code} : ${clip(refused.out, 200)}`);
    const forced = await cliInProc(['deck', COMPLET_FILE, '-o', occupied, '--no-check', '--force']);
    check(forced.code === 0 && readText(path.join(occupied, 'index.html')).includes('data-kc-deck') && readText(path.join(occupied, 'autre.txt')) === 'à garder', 'dossier occupé avec --force : exit 0, page écrite, autre fichier gardé', `exit ${forced.code} : ${clip(forced.out, 200)}`);

    // --force sur un fichier ordinaire : refus propre (exit 2), jamais ENOTDIR non géré.
    const regularFile = path.join(freshDir('fichier'), 'cible.txt');
    fs.writeFileSync(regularFile, 'intact');
    const forcedFile = await cliInProc(['deck', COMPLET_FILE, '-o', regularFile, '--no-check', '--force']);
    check(forcedFile.code === 2 && /fichier/.test(forcedFile.out) && !/ENOTDIR/.test(forcedFile.out) && readText(regularFile) === 'intact', '--force sur un fichier ordinaire : exit 2 propre sans ENOTDIR, fichier intact', `exit ${forcedFile.code} : ${clip(forcedFile.out, 200)}`);

    const redo = path.join(freshDir('rejeu'), 'out');
    fs.mkdirSync(redo);
    fs.writeFileSync(path.join(redo, 'deck.json'), '{"ancien":true}');
    fs.writeFileSync(path.join(redo, 'index.html'), '<!-- ancien -->');
    fs.writeFileSync(path.join(redo, 'deck-resolu.json'), '{"ancien":true}');
    fs.writeFileSync(path.join(redo, 'autre.txt'), 'à garder');
    const replayed = await cliInProc(['deck', COMPLET_FILE, '-o', redo, '--no-check']);
    check(
      replayed.code === 0 && !readText(path.join(redo, 'index.html')).includes('ancien') && readFileSafe(path.join(redo, 'deck.json')).equals(sourceBytes) && readJson(path.join(redo, 'deck-resolu.json')) !== null && readJson(path.join(redo, 'deck-resolu.json')).version === 1 && readText(path.join(redo, 'autre.txt')) === 'à garder',
      'dossier existant avec deck.json : les trois fichiers sont remplacés, les autres gardés',
      `exit ${replayed.code} : ${clip(replayed.out, 200)}`
    );
  });

  // Mutation : les chemins relatifs sont lus depuis le dossier courant, ou la détection numérique se fait sur tout le fichier.
  await section('§ Résolution : fichier unique, dossier, KPI', async () => {
    const wantVentes = { labels: ['Lille', 'Paris', 'Lyon'], datasets: [{ label: 'ca', data: [120, 300, 200] }] };
    const wantChurn = { labels: ['Jan', 'Fév', 'Mar', 'Avr'], datasets: [{ label: 'churn', data: [2.5, 2.1, 1.8, 1.6] }] };
    const fdOf = (resolu, id) => {
      const s = resolu && resolu.slides ? resolu.slides.find(x => same(x.analyses, [id])) : null;
      return s && s.specs && s.specs[0] ? s.specs[0].formattedData : undefined;
    };
    const one = await runDeck(path.join(FIX, 'csv-unique/deck.json'), { json: true });
    const dos = await runDeck(path.join(FIX, 'csv-unique/deck-dossier.json'), { json: true });
    check(one.r.code === 0 && dos.r.code === 0, 'csv-unique et dossier équivalent : exit 0', `${clip(one.r.out, 150)} / ${clip(dos.r.out, 150)}`);
    const ro = readResolu(one.out);
    const rd = readResolu(dos.out);
    const bad = [];
    [['fichier unique', ro], ['dossier', rd]].forEach(([label, r]) => {
      if (!same(fdOf(r, 'ventes-ville'), wantVentes)) bad.push(`${label} / ventes-ville : ${clip(JSON.stringify(fdOf(r, 'ventes-ville')), 120)}`);
      if (!same(fdOf(r, 'churn-mensuel'), wantChurn)) bad.push(`${label} / churn-mensuel : ${clip(JSON.stringify(fdOf(r, 'churn-mensuel')), 120)}`);
    });
    check(!bad.length, 'colonne analysis retirée, colonnes vides retirées : formattedData exact (ventes-ville : ville,ca ; churn-mensuel : mois,churn)', named(bad));

    const kpiWant = { value: 148500, unit: '€', format: 'currency', delta: 12.4, deltaLabel: 'vs octobre', metricType: 'gain' };
    /** @type {string[][]} */
    const variants = [['objet JSON', 'deck-kpi-objet.json'], ['ligne unique + intent kpi', 'deck-kpi-ligne-intent.json'], ['ligne unique + template 00', 'deck-kpi-ligne-template.json']];
    const got = [];
    for (const [label, f] of variants) {
      const run = await runDeck(path.join(FIX, 'csv-unique', f), { json: true });
      got.push({ label, code: run.r.code, fd: fdOf(readResolu(run.out), 'mrr'), out: run.r.out });
    }
    const kpiBad = got.filter(g => g.code !== 0 || !g.fd || Object.entries(kpiWant).some(([k, v]) => g.fd[k] !== v)).map(g => `${g.label} : ${g.code !== 0 ? clip(g.out, 150) : clip(JSON.stringify(g.fd), 150)}`);
    check(!kpiBad.length, 'KPI : objet JSON et ligne unique donnent les mêmes valeurs exactes (value, unit, format, delta, deltaLabel, metricType)', named(kpiBad));
    check(got.every(g => g.fd) && [1, 2].every(i => same(sortedEntries(got[0].fd), sortedEntries(got[i].fd))),'KPI : les trois formes donnent le même objet formattedData', got.map(g => clip(JSON.stringify(g.fd), 100)).join(' / '));

    // Une analyse non citée : une ligne « note : » qui la nomme.
    const d = mk([sec('Ventes', [light(1)])]);
    const uncited = await runDeck(writeDeck(d, 'noncitee'));
    const noteLines = uncited.r.stdout.split('\n').filter(l => /^note :/.test(l));
    check(uncited.r.code === 0 && noteLines.some(l => /\blegere-2\b/.test(l)) && !noteLines.some(l => /\blegere-1\b/.test(l)), 'analyse fournie mais jamais citée : une ligne « note : » qui la nomme (et pas celle qui est citée)', clip(uncited.r.out, 400));
  });

  // Mutation : une erreur laisse un dossier partiel, écrase le dossier existant ou sort en 0.
  await section('§ Erreurs : blocage, rien d\'écrit, dossier existant intact, exit 2', async () => {
    const brandBad = (() => {
      const dir = freshDir('marque-contraste');
      fs.writeFileSync(path.join(dir, 'marque.json'), JSON.stringify({ name: 'Gris', isDark: false, colors: { primary: '#0B3D91', text: '#999999', background: '#FFFFFF' } }));
      return path.join(dir, 'marque.json');
    })();
    const tmpData = files => {
      const dir = freshDir('data');
      Object.entries(files).forEach(([n, v]) => fs.writeFileSync(path.join(dir, n), v));
      return dir;
    };
    /** @type {any[][]} */
    const cases = [
      ['analyse inconnue', mk([sec('Ventes', [proof('fantome')])]), 'DECK_ANALYSIS_UNKNOWN'],
      ['titre de diaporama absent', (() => { const d = baseDeck(); delete d.title; return d; })(), 'DECK_SCHEMA'],
      ['marque illisible en contraste', Object.assign(baseDeck(), { brand: brandBad }), 'BRAND_CONTRAST'],
      ['données manquantes', Object.assign(baseDeck(), { data: path.join(tmp, 'nexiste-pas') }), 'DECK_DATA_MISSING'],
      ['analyse vide', mk([sec('Ventes', [proof('vide')])], { data: tmpData({ 'vide.csv': 'agence,valeur\n' }) }), 'DECK_ANALYSIS_EMPTY'],
      ['analyse en double', mk([sec('Ventes', [proof('a')])], { data: tmpData({ 'a.csv': 'agence,valeur\nNord,1\n', 'a.json': '[{"agence":"Nord","valeur":1}]' }) }), 'DECK_ANALYSIS_DUPLICATE'],
      ['fichier unique sans colonne analysis', mk([sec('Ventes', [proof('a')])], { data: path.join(tmpData({ 'tout.csv': 'ville,ca\nLille,1\n' }), 'tout.csv') }), 'DECK_DATA_NO_ANALYSIS_COLUMN']
    ];
    const bad = [];
    for (const [name, deck, rule] of cases) {
      const dir = freshDir('temoin');
      const deckFile = path.join(dir, 'deck.json');
      fs.writeFileSync(deckFile, JSON.stringify(deck));
      const out = path.join(dir, 'out');
      fs.mkdirSync(out);
      fs.writeFileSync(path.join(out, 'index.html'), '<!-- TEMOIN -->');
      fs.writeFileSync(path.join(out, 'deck.json'), '{"ancien":true}');
      fs.writeFileSync(path.join(out, 'autre.txt'), 'à garder');
      const before = snapshotDir(dir);
      const r = await cliInProc(['deck', deckFile, '-o', out, '--no-check']);
      const after = snapshotDir(dir);
      if (r.code !== 1) bad.push(`${name} : exit ${r.code} au lieu de 1`);
      else if (!r.out.includes(rule)) bad.push(`${name} : ${rule} non cité (${clip(r.out, 120)})`);
      if (!same(before, after)) bad.push(`${name} : le dossier de sortie a changé (${Object.keys(after).filter(k => before[k] !== after[k]).join(', ') || 'fichiers ajoutés'})`);
    }
    check(!bad.length, 'erreur bloquante : exit 1, règle citée, dossier de sortie pré-rempli (index.html témoin) inchangé et sans nouveau fichier', named(bad));

    // Graphique qui viole PIE_DONUT_MAX_SLICES : exit 1, règle et diapositive citées.
    const pieDeck = {
      title: 'Parts de marché',
      data: BENCH,
      sections: [sec('Marché', [{ analysis: 'parts-de-marche-trop-de-tranches', title: 'Apple et Samsung détiennent plus de la moitié du marché', subtitle: 'Parts de marché, en %', polarity: 'NEUTRAL_CATEGORICAL', template: 'pie-chart' }])],
      conclusion: ['Agir']
    };
    const pie = await runDeck(writeDeck(pieDeck, 'pie'));
    check(pie.r.code === 1 && pie.r.out.includes('PIE_DONUT_MAX_SLICES') && /diapositive 2\b/.test(pie.r.out), 'camembert à trop de tranches : exit 1, cite PIE_DONUT_MAX_SLICES et la diapositive 2 (couverture = 1)', `exit ${pie.r.code} : ${clip(pie.r.out, 300)}`);

    // Usage : exit 2, avec un message qui vient bien de la commande deck (vrai binaire CLI).
    const usage = [];
    const missingFile = path.join(freshDir('x'), 'introuvable-deck.json');
    const a = cli(['deck', missingFile, '-o', path.join(freshDir('o'), 'out'), '--no-check']);
    if (a.code !== 2 || !a.out.includes('introuvable-deck.json') || /Commande inconnue/.test(a.out)) usage.push(`deck.json absent : exit ${a.code} : ${clip(a.out, 120)}`);
    const brokenFile = path.join(freshDir('x'), 'casse-deck.json');
    fs.writeFileSync(brokenFile, '{ pas du json');
    const b = cli(['deck', brokenFile, '-o', path.join(freshDir('o'), 'out'), '--no-check']);
    if (b.code !== 2 || !b.out.includes('casse-deck.json') || /Commande inconnue/.test(b.out) || /\bat .*\.js:\d+/.test(b.out)) usage.push(`JSON illisible : exit ${b.code} : ${clip(b.out, 120)}`);
    const c = cli(['deck', COMPLET_FILE, '-o', path.join(freshDir('o'), 'out'), '--no-check', '--zorglub']);
    if (c.code !== 2 || !c.out.includes('--zorglub') || /Commande inconnue/.test(c.out)) usage.push(`option inconnue : exit ${c.code} : ${clip(c.out, 120)}`);
    const d = cli(['deck']);
    if (d.code !== 2 || /Commande inconnue/.test(d.out)) usage.push(`sans argument : exit ${d.code} : ${clip(d.out, 120)}`);
    check(!usage.length, 'usage : deck.json absent, JSON illisible, option inconnue, aucun argument sortent en 2', named(usage));
  });

  // Mutation : le choix de template, les colonnes ou la mise en avant divergent de make.
  await section('§ Parité avec make : les 9 cas de token-benchmark en diapositive à un graphique', async () => {
    const bad = [];
    for (const c of CASES) {
      const file = path.join(BENCH, `${c.name}.${fs.existsSync(path.join(BENCH, `${c.name}.csv`)) ? 'csv' : 'json'}`);
      const dir = freshDir('parite');
      // make sert de référence, sans --today (SLIDE_FIELDS n'a pas de champ today : voir notes).
      const made = await MC.make({ data: file, title: c.title, subtitle: c.subtitle, polarity: c.polarity, template: c.template, intent: c.intent, check: false, out: path.join(dir, 'm') });
      const ref = readJson(path.join(dir, 'm/spec.json'));
      // Carte KPI : la carte reçoit measure comme titre ; on l'égale au titre pour comparer à make.
      const slide = { analysis: c.name, title: c.title, subtitle: c.subtitle, polarity: c.polarity, intent: c.intent, template: c.template };
      if (c.intent === 'kpi') slide.measure = c.title;
      const run = await runDeck(writeDeck({ title: 'Parité', data: BENCH, sections: [sec('Cas', [slide])], conclusion: ['Agir'] }, 'parite-deck'), { json: true });
      const resolu = readResolu(run.out);
      const spec = resolu && resolu.slides ? (resolu.slides.find(s => same(s.analyses, [c.name])) || {}).specs : null;
      const got = spec && spec[0];
      if (!made.ok || !ref) { bad.push(`${c.name} : make de référence en échec`); continue; }
      if (run.r.code !== 0 || !got) { bad.push(`${c.name} : deck exit ${run.r.code} ${clip(run.r.out, 100)}`); continue; }
      const fields = {
        targetTemplateId: s => s.targetTemplateId,
        formattedData: s => s.formattedData,
        'colorStrategy.metricPolarity': s => s.colorStrategy && s.colorStrategy.metricPolarity,
        'cognitiveFeatures.focus': s => s.cognitiveFeatures && s.cognitiveFeatures.focus,
        'layout.title': s => s.layout && s.layout.title,
        'layout.subtitle': s => s.layout && s.layout.subtitle,
        'layout.footnote': s => s.layout && s.layout.footnote
      };
      const diff = Object.entries(fields).filter(([, f]) => !same(f(got), f(ref))).map(([k]) => k);
      if (diff.length) bad.push(`${c.name} : ${diff.join(', ')}`);
    }
    check(!bad.length, `${CASES.length} cas : mêmes targetTemplateId, formattedData, polarité, mise en avant, titre, sous-titre et note que make`, named(bad));
  });

  // Mutation : l'ordre des règles de choix change, ou une cause d'incompatibilité n'est pas détectée.
  await section('§ Gabarits : règles de choix, KPI avec commentaire', async () => {
    const slides = [
      kpi(1, { title: 'Règle un : imposé bat KPI', comment: 'Commentaire un.', gabarit: 'graphique-commentaire' }),
      pair('legere-3', 'legere-4', { title: 'Règle deux : comparaison bat commentaire', comment: 'Commentaire deux.' }),
      kpi(2, { title: 'Règle trois : KPI bat commentaire', comment: 'Commentaire sous la carte.', measure: 'Taux 2026' }),
      light(5, { title: 'Règle quatre : commentaire', comment: 'Commentaire quatre.' }),
      light(6, { title: 'Règle cinq : par défaut' })
    ];
    const run = await runDeck(writeDeck(mk([sec('Choix', slides)]), 'choix'), { json: true });
    const j = run.json;
    const gab = title => (j && j.slides ? (j.slides.find(s => s.title === title) || {}).gabarit : undefined);
    /** @type {string[][]} */
    const want = [['Règle un : imposé bat KPI', 'graphique-commentaire'], ['Règle deux : comparaison bat commentaire', 'comparaison'], ['Règle trois : KPI bat commentaire', 'chiffre-cle'], ['Règle quatre : commentaire', 'graphique-commentaire'], ['Règle cinq : par défaut', 'graphique']];
    const bad = want.filter(([t, g]) => gab(t) !== g).map(([t, g]) => `« ${t} » : ${gab(t)} au lieu de ${g}`);
    check(run.r.code === 0 && !bad.length, 'ordre de choix : imposé, 2 analyses, template 00, commentaire, sinon graphique', run.r.code === 0 ? named(bad) : clip(run.r.out, 300));

    const resolu = readResolu(run.out);
    const kpiSlide = resolu && resolu.slides ? resolu.slides.find(s => s.title === 'Règle trois : KPI bat commentaire') : null;
    check(!!kpiSlide && kpiSlide.specs[0].formattedData.title === 'Taux 2026', 'chiffre-cle : la carte est titrée par measure, jamais par le titre-constat', kpiSlide ? JSON.stringify(kpiSlide.specs[0].formattedData.title) : 'diapositive absente');
    const html = slideSections(readHtml(run.out)).find(s => /Règle trois/.test(unesc(s.tag)));
    check(!!html && plainText(html.inner).includes('Commentaire sous la carte.'), 'chiffre-cle avec commentaire : le commentaire est dans la diapositive', html ? plainText(html.inner) : 'diapositive absente');
  });

  // Mutation : sans measure, la carte garde le titre-constat recopié par make (constat affiché deux
  // fois : en tête de la diapositive et sur la carte).
  await section('§ Gabarits : chiffre-cle sans measure', async () => {
    const title = 'La marge atteint un niveau record';
    const run = await runDeck(writeDeck(mk([sec('Chiffres', [kpi(1, { title })])]), 'kpi-sans-measure'), { json: true });
    const slide = (readResolu(run.out) || { slides: [] }).slides.find(s => s.title === title);
    const cardTitle = slide && slide.specs[0] && slide.specs[0].formattedData ? slide.specs[0].formattedData.title : undefined;
    check(run.r.code === 0 && !!slide && slide.gabarit === 'chiffre-cle', 'précondition : la diapositive KPI sans measure compile en chiffre-cle', run.r.code === 0 ? JSON.stringify(slide && slide.gabarit) : clip(run.r.out));
    check(typeof cardTitle === 'string' && cardTitle.trim() !== '' && cardTitle !== title, 'chiffre-cle sans measure : la carte n\'est pas titrée par le titre-constat', JSON.stringify(cardTitle));
    check(cardTitle === 'kpi-1', 'chiffre-cle sans measure : la carte est titrée par l\'id de l\'analyse (comme une légende par défaut)', JSON.stringify(cardTitle));
  });

  // Mutation : rangee-kpi, kpi-graphique ou tableau mal auto-sélectionné, KPI non remis en slot 0
  // quand inversé, tableau zoomé en scale(2) ou hauteur /2, rétrocompatibilité 2 KPI cassée, ou
  // plafond DECK_MAX_CHARTS (>2 non-KPI / >4 KPI) contourné.
  await section('§ Gabarits : rangee-kpi, kpi-graphique et tableau (auto-sélection, DOM, erreurs)', async () => {
    const dir = freshDir('nouveaux-gabarits');
    for (let i = 1; i <= 5; i++) {
      fs.writeFileSync(
        path.join(dir, `kpi-${i}.json`),
        JSON.stringify({ title: `Indicateur ${i}`, value: 100 * i, unit: 'k€', delta: 4.5 * i, deltaLabel: 'vs M-1' })
      );
    }
    fs.writeFileSync(path.join(dir, 'ventes.csv'), 'mois,ca\nJan,100\nFev,120\nMar,140\nAvr,160\n');
    fs.writeFileSync(path.join(dir, 'ventes-2.csv'), 'mois,ca\nJan,90\nFev,110\nMar,130\nAvr,150\n');
    const tblDefault = require(path.join(ROOT, 'template/09-tableaux-dataviz/table-kpi-scorecard/template.js')).DEFAULT_DATA;
    fs.writeFileSync(path.join(dir, 'scorecard.json'), JSON.stringify(tblDefault));

    const deck = {
      title: 'Nouveaux gabarits',
      data: dir,
      sections: [
        sec('Synthèse', [
          { analyses: ['kpi-1', 'kpi-2', 'kpi-3'], title: 'Trois indicateurs progressent ensemble', polarity: 'HIGHER_IS_BETTER', comment: 'Trio équilibré.' },
          { analyses: ['kpi-1', 'kpi-2', 'kpi-3', 'kpi-4'], title: 'Quatre indicateurs clés tiennent leurs cibles', polarity: ['HIGHER_IS_BETTER', 'LOWER_IS_BETTER', 'HIGHER_IS_BETTER', 'HIGHER_IS_BETTER'] },
          { analyses: ['kpi-1', 'kpi-2'], gabarit: 'rangee-kpi', title: 'Deux indicateurs en rangée explicite', polarity: 'HIGHER_IS_BETTER' },
          { analyses: ['kpi-1', 'kpi-2'], title: 'Deux indicateurs en comparaison par défaut', polarity: 'HIGHER_IS_BETTER' },
          { analyses: ['kpi-1', 'ventes'], title: 'Le chiffre clé ouvre la tendance des ventes', polarity: 'HIGHER_IS_BETTER', comment: 'Ancrage puis détail.' }
        ]),
        sec('Détail', [
          { analyses: ['ventes', 'kpi-1'], title: 'Ordre inversé remis en KPI puis graphique', polarity: ['HIGHER_IS_BETTER', 'LOWER_IS_BETTER'], captions: ['Ventes', 'Indicateur'] },
          { analysis: 'scorecard', title: 'Le tableau de bord consolide les cibles', polarity: 'HIGHER_IS_BETTER', template: 'table-kpi-scorecard', comment: 'Lecture par lignes.' }
        ])
      ],
      conclusion: ['Poursuivre le déploiement']
    };
    const run = await runDeck(writeDeck(deck, 'nouveaux-gab'), { json: true });
    check(run.r.code === 0, 'deck couvrant rangee-kpi, kpi-graphique et tableau compile (exit 0)', clip(run.r.out, 300));
    if (run.r.code === 0) {
      const res = readResolu(run.out);
      const html = readHtml(run.out);
      const secs = slideSections(html);
      const byTitle = t => (res && res.slides ? res.slides.find(s => s.title === t) : null);
      const secOf = n => secs.find(s => s.n === n);

      const s3 = byTitle('Trois indicateurs progressent ensemble');
      const s4 = byTitle('Quatre indicateurs clés tiennent leurs cibles');
      const s2r = byTitle('Deux indicateurs en rangée explicite');
      const s2c = byTitle('Deux indicateurs en comparaison par défaut');
      const skg = byTitle('Le chiffre clé ouvre la tendance des ventes');
      const srev = byTitle('Ordre inversé remis en KPI puis graphique');
      const stab = byTitle('Le tableau de bord consolide les cibles');

      check(!!s3 && s3.gabarit === 'rangee-kpi' && s3.templates.length === 3, '3 analyses KPI : auto-sélection en rangee-kpi', s3 && s3.gabarit);
      check(!!s4 && s4.gabarit === 'rangee-kpi' && s4.templates.length === 4, '4 analyses KPI : auto-sélection en rangee-kpi', s4 && s4.gabarit);
      check(!!s2r && s2r.gabarit === 'rangee-kpi' && !!s2c && s2c.gabarit === 'comparaison', '2 analyses KPI : comparaison par défaut (rétrocompatible), rangee-kpi si imposé', `${s2c && s2c.gabarit} / ${s2r && s2r.gabarit}`);
      check(!!skg && skg.gabarit === 'kpi-graphique' && same(skg.analyses, ['kpi-1', 'ventes']), 'KPI + graphique : auto-sélection en kpi-graphique', skg && `${skg.gabarit} ${JSON.stringify(skg.analyses)}`);
      check(!!srev && srev.gabarit === 'kpi-graphique' && same(srev.analyses, ['kpi-1', 'ventes']) && srev.templates[0] === 'kpi-standard', 'graphique + KPI inversé : réordonné en slot 0 KPI et slot 1 graphique', srev && `${srev.gabarit} ${JSON.stringify(srev.analyses)} ${JSON.stringify(srev.templates)}`);
      check(!!stab && stab.gabarit === 'tableau', 'analyse famille 09 : auto-sélection en tableau', stab && stab.gabarit);
      check(!!stab && stab.specs[0].layout.height >= 400, 'tableau : hauteur native (zone.h, non divisée par 2)', stab && String(stab.specs[0].layout.height));

      const html3 = secOf(s3.n);
      const html4 = secOf(s4.n);
      const htmlKg = secOf(skg.n);
      const htmlTab = secOf(stab.n);
      check(!!html3 && html3.inner.includes('kc-slide-chart--kpi-row') && html3.inner.includes('data-kc-kpi-count="3"') && (html3.inner.match(/kc-kpi-slot/g) || []).length === 3 && html3.inner.includes('kc-panel'), 'rangee-kpi (3) : conteneur grille, data-kc-kpi-count="3", 3 slots et .kc-panel');
      check(!!html4 && html4.inner.includes('data-kc-kpi-count="4"') && (html4.inner.match(/kc-kpi-slot/g) || []).length === 4, 'rangee-kpi (4) : data-kc-kpi-count="4" et 4 slots');
      check(!!htmlKg && htmlKg.inner.includes('kc-slide-chart--1 kc-kpi-hero') && htmlKg.inner.includes('kc-slide-chart--2') && htmlKg.inner.includes('kc-panel'), 'kpi-graphique : slots .kc-kpi-hero + .kc-slide-chart--2 et .kc-panel');
      check(!!htmlTab && htmlTab.inner.includes('kc-slide-chart--native') && !htmlTab.inner.includes('kc-chart-zoom') && htmlTab.inner.includes('kc-panel'), 'tableau : rendu natif .kc-slide-chart--native sans .kc-chart-zoom et avec .kc-panel');
    }

    // Rejets bloquants : >4 KPI, 2 KPI + 1 graphique, gabarits incompatibles.
    /** @type {Array<[string, any, string]>} */
    const rejects = [
      ['5 cartes KPI (>4)', { analyses: ['kpi-1', 'kpi-2', 'kpi-3', 'kpi-4', 'kpi-5'], title: 'Cinq indicateurs', polarity: 'HIGHER_IS_BETTER' }, 'DECK_MAX_CHARTS'],
      ['2 KPI + 1 graphique (3 analyses non KPI)', { analyses: ['kpi-1', 'kpi-2', 'ventes'], title: 'Mix interdit à trois', polarity: 'HIGHER_IS_BETTER' }, 'DECK_MAX_CHARTS'],
      ['KPI + graphique avec gabarit comparaison imposé', { analyses: ['kpi-1', 'ventes'], gabarit: 'comparaison', title: 'Comparaison hétérogène', polarity: 'HIGHER_IS_BETTER' }, 'DECK_COMPARISON_INCOMPATIBLE'],
      ['2 graphiques avec gabarit kpi-graphique imposé', { analyses: ['ventes', 'ventes-2'], gabarit: 'kpi-graphique', title: 'Sans KPI', polarity: 'HIGHER_IS_BETTER' }, 'DECK_GABARIT_MISMATCH'],
      ['3 KPI avec gabarit comparaison imposé', { analyses: ['kpi-1', 'kpi-2', 'kpi-3'], gabarit: 'comparaison', title: 'Trois KPI en comparaison', polarity: 'HIGHER_IS_BETTER' }, 'DECK_GABARIT_MISMATCH'],
      ['1 KPI avec gabarit rangee-kpi imposé', { analysis: 'kpi-1', gabarit: 'rangee-kpi', title: 'Un seul KPI en rangée', polarity: 'HIGHER_IS_BETTER' }, 'DECK_GABARIT_MISMATCH']
    ];
    const badRejects = [];
    for (const [label, slide, wantRule] of rejects) {
      const r = await runDeck(writeDeck({ title: 'Rejet', data: dir, sections: [sec('Test', [slide])], conclusion: ['Agir'] }, 'rejet'));
      const found = issues(r.r.out).filter(i => i.severity === 'erreur').map(i => i.ruleId);
      if (r.r.code !== 1 || !found.includes(wantRule)) badRejects.push(`${label} : exit ${r.r.code}, erreurs ${found.join(',') || 'aucune'} (attendu ${wantRule})`);
    }
    check(!badRejects.length, `${rejects.length} cas de rejet (DECK_MAX_CHARTS, DECK_COMPARISON_INCOMPATIBLE, DECK_GABARIT_MISMATCH)`, named(badRejects));
  });

  // Mutation : un gabarit, le CSS commun ou le moteur écrit une variable du thème (--kc-*) ou des
  // graphiques (--chart-*), que les graphiques hériteraient sans alerte (spec § 7).
  await section('§ Gabarits : aucune variable --kc-* ou --chart-* écrite', () => {
    const WRITES = /--(?:kc|chart)-[\w-]*\s*:/g;
    /** @param {string} dir @returns {string[]} */
    const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
    const files = walk(GABARITS_DIR).filter(f => /\.(css|js)$/.test(f));
    const found = files.flatMap(f => (readText(f).match(WRITES) || []).map(m => `${path.relative(ROOT, f)} : ${m}`));
    check(files.some(f => f.endsWith('moteur.css')) && files.some(f => f.endsWith('diaporama.css')), 'les fichiers de gabarits/ sont lus (moteur.css, diaporama.css)', String(files.length));
    check(found.length === 0, 'gabarits/ (CSS et JS) n\'écrit aucune variable --kc-* ni --chart-*', named(found));

    // Page : seul le bloc :root des variables du thème (le premier) définit des --kc-*.
    const style = (/<style>([\s\S]*?)<\/style>/.exec(completHtml || '') || [])[1] || '';
    const themeBlock = /:root\s*\{[^}]*\}/.exec(style);
    const rest = themeBlock ? style.replace(themeBlock[0], '') : style;
    const pageFound = rest.match(WRITES) || [];
    check(!!themeBlock && /--kc-bg\s*:/.test(themeBlock[0]), 'page complet : le bloc :root du thème définit les --kc-*', themeBlock ? '' : 'bloc absent');
    check(pageFound.length === 0, 'page complet : hors du bloc du thème, aucune variable --kc-* ni --chart-* écrite', named(pageFound));
  });

  // Mutation : la comparaison impose la mauvaise échelle (maximum d'une seule), ou l'impose sans mesure commune.
  await section('§ Échelle commune (comparaison)', async () => {
    const cmp = completResolu && completResolu.slides ? completResolu.slides.find(s => s.gabarit === 'comparaison') : null;
    const maxes = cmp ? cmp.specs.map(s => s.cognitiveFeatures && s.cognitiveFeatures.valueAxis && s.cognitiveFeatures.valueAxis.max) : [];
    check(!!cmp && cmp.specs.length === 2 && maxes[0] === maxes[1] && maxes[0] >= 410, 'maxima 120 et 410, même measure, barres : les deux specs ont le même valueAxis.max, au moins 410', JSON.stringify(maxes));
    const mins = cmp ? cmp.specs.map(s => s.cognitiveFeatures.valueAxis && s.cognitiveFeatures.valueAxis.min) : [];
    check(!!cmp && mins.every(m => m === undefined || m === 0), 'le minimum reste 0 (Y=0)', JSON.stringify(mins));

    const noMeasure = clone(JSON.parse(readText(COMPLET_FILE)));
    noMeasure.data = COMPLET_ANALYSES;
    noMeasure.brand = path.join(FIX, 'marques/claire/marque.json');
    delete noMeasure.sections[1].slides[0].measure;
    const runNo = await runDeck(writeDeck(noMeasure, 'sans-measure'), { json: true });
    const cmpNo = (readResolu(runNo.out) || { slides: [] }).slides.find(s => s.gabarit === 'comparaison');
    check(runNo.r.code === 0 && !!cmpNo && cmpNo.specs.every(s => !(s.cognitiveFeatures && 'valueAxis' in s.cognitiveFeatures)), 'sans measure écrite : aucun valueAxis dans les deux specs', runNo.r.code === 0 ? '' : clip(runNo.r.out));
    check(/^note : .*échelle/mi.test(runNo.r.stdout || '') || /échelle/i.test((runNo.json && runNo.json.notes ? runNo.json.notes : []).join(' ')), 'sans échelle commune : une ligne « note : » le dit', clip((runNo.json && runNo.json.notes) || runNo.r.out, 200));

    const lines = mk([sec('Courbes', [pair('courbe-1', 'courbe-2', { template: 'line-chart', measure: 'CA' })])]);
    const runLine = await runDeck(writeDeck(lines, 'courbes'), { json: true });
    const cmpLine = (readResolu(runLine.out) || { slides: [] }).slides.find(s => s.gabarit === 'comparaison');
    check(runLine.r.code === 0 && !!cmpLine && cmpLine.specs.every(s => !(s.cognitiveFeatures && 'valueAxis' in s.cognitiveFeatures)), 'même measure mais template non longueur (courbes) : aucun valueAxis', runLine.r.code === 0 ? '' : clip(runLine.r.out));

    // Axe déjà en pourcentage (stacked-bar-100, max 100 posé par le template) : un maximum en
    // valeurs brutes (210 ici) écraserait l'axe ou couperait les segments (40 ici).
    const parts = mk([sec('Canaux', [pair('parts-2025', 'parts-2026', { template: 'stacked-bar-100', measure: 'Part des ventes', subtitle: 'Part des ventes, en %' })])], { data: path.join(FIX, 'empile/analyses') });
    const runParts = await runDeck(writeDeck(parts, 'empile-100'), { json: true });
    const cmpParts = (readResolu(runParts.out) || { slides: [] }).slides.find(s => s.gabarit === 'comparaison');
    check(runParts.r.code === 0 && !!cmpParts && cmpParts.templates.every(t => t === 'stacked-bar-100') && cmpParts.specs.every(s => !(s.cognitiveFeatures && 'valueAxis' in s.cognitiveFeatures)), 'deux stacked-bar-100 de même measure : aucun valueAxis (axe déjà de 0 à 100 %)', runParts.r.code === 0 ? JSON.stringify(cmpParts ? cmpParts.specs.map(s => s.cognitiveFeatures && s.cognitiveFeatures.valueAxis) : null) : clip(runParts.r.out));
    check(/pourcentage/i.test(((runParts.json && runParts.json.notes) || []).join(' ')), 'stacked-bar-100 : une ligne « note : » dit pourquoi l\'échelle commune n\'est pas appliquée', clip((runParts.json && runParts.json.notes) || runParts.r.out, 200));
  });

  // Mutation : un ordre, un seuil de sommaire ou un numéro de la structure ajoutée change.
  await section('§ Structure : ordre, sommaire, annexe, key, numéros', async () => {
    const gabOf = run => (run.json && run.json.slides ? run.json.slides.map(s => s.gabarit) : null);
    check(same(gabOf(completJson), COMPLET_EXPECTED), 'complet : la liste des gabarits est celle du § 5 (11 diapositives)', clip(JSON.stringify(gabOf(completJson))));
    const nums = completJson.json && completJson.json.slides ? completJson.json.slides.map(s => s.n) : [];
    check(nums.length === COMPLET_EXPECTED.length && nums.every((n, i) => n === i + 1), 'complet : numéros de 1 à N dans l\'ordre final');
    const disk = {};
    gabaritsOnDisk().forEach(id => {
      disk[id] = readJson(path.join(GABARITS_DIR, id, 'gabarit.json'));
    });
    const som = await runDeck(path.join(FIX, 'sommaire/deck.json'), { json: true });
    const wrongCharts = [completJson, som].flatMap(run =>
      (run.json ? run.json.slides : []).filter(s => !disk[s.gabarit] || disk[s.gabarit].charts !== s.templates.length).map(s => `n=${s.n} ${s.gabarit} (${s.templates.length} graphique(s), gabarit.json : ${disk[s.gabarit] ? disk[s.gabarit].charts : 'absent'})`)
    );
    check(Object.keys(disk).length > 0 && !wrongCharts.length, 'chaque diapositive porte autant de graphiques que gabarit.json le dit (charts)', Object.keys(disk).length ? named(wrongCharts) : 'aucun gabarits/<id>/gabarit.json');

    const secs = slideSections(completHtml);
    const parts = secs.filter(s => s.n === 3 || s.n === 6 || s.n === 10).map(s => plainText(s.inner));
    check(parts.length === 3 && /Partie 1 sur 2/.test(parts[0]) && /Partie 2 sur 2/.test(parts[1]) && /Annexe/.test(parts[2]) && !/Partie/.test(parts[2]), 'intercalaires : « Partie 1 sur 2 », « Partie 2 sur 2 », puis « Annexe » (hors parties)', clip(parts.join(' | ')));
    const resume = secs.find(s => s.n === 2);
    check(!!resume && plainText(resume.inner).includes('Lille mène les ventes 2026') && plainText(resume.inner).includes('Le chiffre d\'affaires grimpe tout au long de l\'année'), 'résumé : les titres key du corps', resume ? clip(plainText(resume.inner)) : 'absent');
    const concl = secs.find(s => s.n === 9);
    check(!!concl && /À retenir/.test(plainText(concl.inner)) && plainText(concl.inner).includes('Étendre l\'offre de Lille à Rennes') && plainText(concl.inner).includes('Lille mène les ventes 2026'), 'conclusion : « À retenir » (titres key) puis les actions', concl ? clip(plainText(concl.inner)) : 'absente');

    // Sommaire : présent à 3 sections non vides, absent à 2 (complet).
    const somWant = ['couverture', 'resume', 'sommaire', 'intercalaire', 'graphique', 'intercalaire', 'graphique', 'intercalaire', 'graphique', 'graphique', 'conclusion', 'intercalaire', 'graphique'];
    check(same(gabOf(som), somWant) && !COMPLET_EXPECTED.includes('sommaire'), 'sommaire : présent avec 3 sections non vides (après le résumé), absent avec 2', clip(JSON.stringify(gabOf(som))));
    const somSecs = slideSections(readHtml(som.out));
    const somText = somSecs.find(s => s.n === 3) ? plainText(somSecs.find(s => s.n === 3).inner) : '';
    check(['Ventes', 'Évolution', 'Agences'].every(t => somText.includes(t)) && !/Annexe/.test(somText), 'sommaire : liste les titres des 3 sections, sans l\'annexe', clip(somText));

    // Section vidée par l'annexe : elle ne compte ni dans le sommaire, ni dans « Partie k sur K ».
    const emptied = JSON.parse(readText(path.join(FIX, 'sommaire/deck.json')));
    emptied.data = path.join(FIX, 'complet/analyses');
    emptied.sections.push(sec('Section vidée', [proof('ventes-ville', { title: 'Lille reste en tête des ventes', appendix: true, polarity: 'LOWER_IS_BETTER' })]));
    const em = await runDeck(writeDeck(emptied, 'videe'), { json: true });
    const emSecs = slideSections(readHtml(em.out));
    const emSommaire = emSecs.find(s => s.n === 3) ? plainText(emSecs.find(s => s.n === 3).inner) : '';
    const emParts = emSecs.map(s => plainText(s.inner)).filter(t => /Partie \d sur \d/.test(t)).join(' | ');
    check(same(gabOf(em), somWant.concat('graphique')) && !emSommaire.includes('Section vidée') && /Partie 3 sur 3/.test(emParts) && !/sur 4/.test(emParts), 'section vidée par l\'annexe : ni sommaire ni « Partie k sur K » (K = 3), sa preuve part en annexe', `${clip(JSON.stringify(gabOf(em)), 200)} | ${emParts}`);
    const emTxt = await runDeck(writeDeck(emptied, 'videe-txt'));
    check(issues(emTxt.r.out).some(i => i.ruleId === 'DECK_SECTION_EMPTY'), 'section vidée par l\'annexe : avertissement DECK_SECTION_EMPTY', clip(emTxt.r.out, 300));

    // Deux sections dont la seconde n'a que de l'annexe : 1 section non vide, pas d'intercalaire de partie.
    const one = mk([sec('Ventes', [light(1), light(2, { appendix: true })])]);
    const oneRun = await runDeck(writeDeck(one, 'une-section'), { json: true });
    check(same(gabOf(oneRun), ['couverture', 'graphique', 'conclusion', 'intercalaire', 'graphique']), 'une seule section avec annexe : pas d\'intercalaire de partie, mais « Annexe » dès qu\'une preuve est en annexe', clip(JSON.stringify(gabOf(oneRun))));
    const oneSecs = slideSections(readHtml(oneRun.out));
    const footer = oneSecs.find(s => s.n === 2) ? roleText(oneSecs.find(s => s.n === 2).inner, 'footer') : null;
    check(footer !== null && footer.includes('Ventes'), 'une seule section : son titre apparaît en pied de page des preuves', `pied : ${JSON.stringify(footer)}`);

    // Aucune key : pas de résumé, une note, fil rouge de 5 titres puis « … ».
    const nokey = mk([sec('Ventes', [light(1), light(2), light(3)]), sec('Clients', [light(4), light(5), light(6)])]);
    const nk = await runDeck(writeDeck(nokey, 'sans-key'));
    const titles = [1, 2, 3, 4, 5].map(i => `Le total legere-${FR[i]} progresse nettement`);
    check(nk.r.stdout.split('\n').includes('note : résumé non ajouté : aucune diapositive key') && !/^\s*\d+\s+resume\b/m.test(nk.r.stdout), 'aucune key : pas de résumé et la note « résumé non ajouté : aucune diapositive key »', clip(nk.r.out, 300));
    check(nk.r.stdout.split('\n').includes(`fil rouge : ${titles.join(' > ')} > …`), 'sans key : le fil rouge reprend les titres des preuves du corps (5 au plus, puis « … »)', clip(nk.r.stdout.split('\n').filter(l => /fil rouge/.test(l)).join('|') || nk.r.out, 300));

    // key en annexe : ignorée (avertissement), absente du résumé et du fil rouge.
    const keyApp = mk([sec('Ventes', [light(1, { key: true }), light(2, { key: true, appendix: true })])], { conclusion: undefined });
    const ka = await runDeck(writeDeck(keyApp, 'key-annexe'));
    const kaJson = await runDeck(writeDeck(keyApp, 'key-annexe-json'), { json: true });
    const kaResume = slideSections(readHtml(kaJson.out)).find(s => s.n === 2);
    check(issues(ka.r.stdout).some(i => i.ruleId === 'DECK_KEY_IN_APPENDIX') && !/fil rouge.*legere-deux/.test(ka.r.stdout) && !!kaResume && !plainText(kaResume.inner).includes('legere-deux') && plainText(kaResume.inner).includes('legere-un'), 'key en annexe : avertissement, ignorée du résumé et du fil rouge', clip(ka.r.out, 300));

    // Conclusion : key seules, actions seules, ni l'un ni l'autre.
    /** @type {any[][]} */
    const concVariants = [
      ['key seules', mk([sec('Ventes', [light(1, { key: true })])], { conclusion: undefined }), true, null],
      ['actions seules', mk([sec('Ventes', [light(1)])], { conclusion: ['Relancer les clients'] }), false, 'Relancer les clients'],
      ['conclusion vide et aucune key', mk([sec('Ventes', [light(1)])], { conclusion: [] }), null, null]
    ];
    const concBad = [];
    for (const [name, deck, retenir, action] of concVariants) {
      const run = await runDeck(writeDeck(deck, 'conclusion'), { json: true });
      const g = gabOf(run) || [];
      const last = slideSections(readHtml(run.out)).find(s => s.n === g.length);
      if (retenir === null) {
        if (g.includes('conclusion')) concBad.push(`${name} : une conclusion a été ajoutée`);
        continue;
      }
      const text = last ? plainText(last.inner) : '';
      if (g[g.length - 1] !== 'conclusion') { concBad.push(`${name} : pas de conclusion en dernier (${g.join(',')})`); continue; }
      if (/À retenir/.test(text) !== retenir) concBad.push(`${name} : « À retenir » ${retenir ? 'absent' : 'présent'}`);
      if (action && !text.includes(action)) concBad.push(`${name} : action absente`);
    }
    check(!concBad.length, 'conclusion : key seules → « À retenir » seul ; actions seules → actions seules ; ni l\'un ni l\'autre → aucune diapositive', named(concBad));
    const noConc = await runDeck(writeDeck(concVariants[2][1], 'sans-conclusion'));
    check(issues(noConc.r.out).some(i => i.ruleId === 'DECK_NO_CONCLUSION'), '`conclusion: []` vaut absent : DECK_NO_CONCLUSION', clip(noConc.r.out, 200));

    // Numéro unique : --json, texte, aria-label, pied et message de règle.
    const numRun = await runDeck(path.join(FIX, 'sommaire/deck.json'));
    const numHtml = readHtml(numRun.out);
    const jn = som.json ? som.json.slides : [];
    const total = jn.length;
    const textNums = [...numRun.r.stdout.matchAll(/^\s+(\d+)\s+([a-z-]+)/gm)].map(m => [Number(m[1]), m[2]]);
    check(jn.length > 0 && same(textNums, jn.map(s => [s.n, s.gabarit])),'numéros : la sortie texte liste les mêmes (n, gabarit) que --json', clip(JSON.stringify(textNums)));
    const nsecs = slideSections(numHtml);
    const badAria = nsecs
      .map(s => {
        const label = unesc((s.tag.match(/aria-label="([^"]*)"/) || [])[1] || '');
        const slide = jn.find(x => x.n === s.n);
        const want = s.n === 1 ? 'Bilan' : `Diapositive ${s.n} sur ${total} : ${slide ? slide.title : '?'}`;
        if (s.n === 1) return label === (slide && slide.title) ? null : `n=1 : « ${label} »`;
        return label === want ? null : `n=${s.n} : « ${label} » au lieu de « ${want} »`;
      })
      .filter(Boolean);
    check(total > 0 && nsecs.length === total && !badAria.length,'numéros : aria-label « Diapositive n sur N : titre » (couverture : son titre), même n que --json', named(badAria) || `${nsecs.length} sections pour ${total} diapositives`);
    const badFoot = nsecs.filter(s => s.n > 1 && (roleText(s.inner, 'number') || '').replace(/\s+/g, ' ') !== `${s.n} / ${total}`).map(s => `n=${s.n} : ${JSON.stringify(roleText(s.inner, 'number'))}`);
    check(nsecs.length > 1 && !badFoot.length && roleText(nsecs[0].inner, 'number') === null, 'numéros : pied « n / N » sur toutes les diapositives, absent de la couverture', named(badFoot));
    const sameMeasure = issues(numRun.r.stdout).filter(i => i.ruleId === 'DECK_SAME_MEASURE_SEQUENCE');
    const cited = sameMeasure.map(i => i.line.match(/diapositive (\d+) : « (.*?) »\)/)).filter(Boolean);
    const badMsg = cited.filter(m => !jn.some(s => s.n === Number(m[1]) && s.title === m[2])).map(m => `diapositive ${m[1]} : « ${m[2]} »`);
    check(cited.length === 1 && !badMsg.length && [9, 10].includes(Number(cited[0][1])), 'numéros : le message de règle cite le numéro et le titre de la diapositive de --json (9 ou 10)', cited.length ? named(badMsg) || '' : clip(numRun.r.out, 300));
  });

  // Mutation : une règle manquante, un seuil décalé d'un cran, ou un message hors format.
  await section('§ Enchaînement : chaque règle de RULES, cas fautif et cas conforme, aux seuils', async () => {
    const titleOf = n => `Lille mène les ventes ${'a'.repeat(n)}`.slice(0, n);
    const dataDir = files => {
      const dir = freshDir('data');
      Object.entries(files).forEach(([n, v]) => fs.writeFileSync(path.join(dir, n), v));
      return dir;
    };
    const csv = 'agence,valeur\nNord,12\nSud,18\n';
    /** @type {any[]} */
    const cases = [];
    /** @param {string} rule @param {'violation'|'respect'} kind @param {string} name @param {any} deck @param {any} [o] */
    const add = (rule, kind, name, deck, o = {}) => cases.push(Object.assign({ rule, kind, name, deck, severity: 'avertissement', slide: false }, o));
    const err = { severity: 'erreur' };
    const withSlide = o => Object.assign({ slide: true }, o);

    // DECK_SCHEMA : un cas par cause, avec le chemin JSON attendu dans le message.
    /** @type {any[][]} */
    const schema = [
      ['titre du diaporama absent', d => { delete d.title; }, 'title'],
      ['titre fait d\'espaces', d => { d.title = '   '; }, 'title'],
      ['titre de type nombre', d => { d.title = 42; }, 'title'],
      ['data absent', d => { delete d.data; }, 'data'],
      ['sections absentes', d => { delete d.sections; }, 'sections'],
      ['sections vides', d => { d.sections = []; }, 'sections'],
      ['titre de section absent', d => { delete d.sections[1].title; }, 'sections[1].title'],
      ['slides absentes', d => { delete d.sections[0].slides; }, 'sections[0].slides'],
      ['slides vide', d => { d.sections[0].slides = []; }, 'sections[0].slides'],
      ['titre de preuve absent', d => { delete d.sections[1].slides[0].title; }, 'sections[1].slides[0].title'],
      ['titre de preuve en espaces', d => { d.sections[1].slides[0].title = '  '; }, 'sections[1].slides[0].title'],
      ['polarity absente', d => { delete d.sections[1].slides[0].polarity; }, 'sections[1].slides[0].polarity'],
      ['polarity hors des 4', d => { d.sections[0].slides[0].polarity = 'BEST'; }, 'sections[0].slides[0].polarity'],
      ['analysis et analyses ensemble', d => { d.sections[0].slides[0].analyses = ['legere-1', 'legere-2']; }, 'sections[0].slides[0]'],
      ['ni analysis ni analyses', d => { delete d.sections[0].slides[0].analysis; }, 'sections[0].slides[0]'],
      ['analyses : un seul id', d => { delete d.sections[0].slides[0].analysis; d.sections[0].slides[0].analyses = ['legere-1']; }, 'sections[0].slides[0].analyses'],
      ['analyses : deux ids identiques', d => { delete d.sections[0].slides[0].analysis; d.sections[0].slides[0].analyses = ['legere-1', 'legere-1']; }, 'sections[0].slides[0].analyses'],
      ['key de mauvais type', d => { d.sections[0].slides[0].key = 'oui'; }, 'sections[0].slides[0].key'],
      ['aucune preuve hors annexe', d => { d.sections.forEach(s => s.slides.forEach(p => { p.appendix = true; })); }, 'sections'],
      ['action vide', d => { d.conclusion = ['Agir', '  ']; }, 'conclusion[1]'],
      ['conclusion de mauvais type', d => { d.conclusion = 'Agir'; }, 'conclusion'],
      ['theme inconnu', d => { d.theme = 'neon'; }, 'theme']
    ];
    schema.forEach(([name, mutate, p]) => {
      const d = baseDeck();
      mutate(d);
      add('DECK_SCHEMA', 'violation', name, d, Object.assign({ path: p }, err));
    });
    add('DECK_SCHEMA', 'respect', 'demande de base', baseDeck());
    add('DECK_SCHEMA', 'respect', 'conclusion: [] vaut absent (avec une key)', mk(two([light(1, { key: true })], [light(2)]), { conclusion: [] }));

    // DECK_UNKNOWN_FIELD : champ proche cité.
    const u1 = baseDeck(); u1.titel = 'x';
    const u2 = baseDeck(); u2.sections[0].titl = 'x';
    const u3 = baseDeck(); u3.sections[0].slides[0].polarite = 'x';
    add('DECK_UNKNOWN_FIELD', 'violation', 'champ du diaporama', u1, { near: 'title' });
    add('DECK_UNKNOWN_FIELD', 'violation', 'champ de section', u2, { near: 'title' });
    add('DECK_UNKNOWN_FIELD', 'violation', 'champ de diapositive', u3, { near: 'polarity' });
    add('DECK_UNKNOWN_FIELD', 'respect', 'aucun champ inconnu', baseDeck());

    // Données.
    add('DECK_DATA_MISSING', 'violation', 'data introuvable', Object.assign(baseDeck(), { data: path.join(tmp, 'nexiste-pas') }), err);
    add('DECK_DATA_MISSING', 'violation', 'dossier sans fichier lisible (fichier caché seulement)', Object.assign(baseDeck(), { data: dataDir({ '.cache': 'x' }) }), err);
    add('DECK_DATA_MISSING', 'respect', 'dossier de données présent', baseDeck());
    const noCol = dataDir({ 'tout.csv': 'ville,ca\nLille,1\n' });
    add('DECK_DATA_NO_ANALYSIS_COLUMN', 'violation', 'fichier unique sans colonne analysis', Object.assign(baseDeck(), { data: path.join(noCol, 'tout.csv') }), err);
    add('DECK_DATA_NO_ANALYSIS_COLUMN', 'respect', 'fichier unique avec colonne analysis', mk([sec('Clients', [proof('ventes-ville'), proof('churn-mensuel', { template: 'line-chart' })])], { data: path.join(FIX, 'csv-unique/donnees.csv') }));
    add('DECK_ANALYSIS_UNKNOWN', 'violation', 'id absent, ids disponibles listés', mk([sec('Ventes', [proof('fantome')])]), Object.assign({ lists: ['legere-1', 'legere-6', 'kpi-1'] }, withSlide(err)));
    add('DECK_ANALYSIS_UNKNOWN', 'respect', 'id présent', baseDeck());
    const emptyDir = dataDir({ 'vide.csv': 'agence,valeur\n', 'casse.json': '{ pas du json' });
    add('DECK_ANALYSIS_EMPTY', 'violation', 'analyse en-tête seul', mk([sec('Ventes', [proof('vide')])], { data: emptyDir }), err);
    add('DECK_ANALYSIS_EMPTY', 'violation', '.json illisible', mk([sec('Ventes', [proof('casse')])], { data: emptyDir }), err);
    add('DECK_ANALYSIS_EMPTY', 'respect', 'analyse avec lignes', mk([sec('Ventes', [proof('plein')])], { data: dataDir({ 'plein.csv': csv }) }));
    const dupDir = dataDir({ 'a.csv': csv, 'a.json': '[{"agence":"Nord","valeur":1},{"agence":"Sud","valeur":2}]' });
    add('DECK_ANALYSIS_DUPLICATE', 'violation', 'a.csv et a.json', mk([sec('Ventes', [proof('a')])], { data: dupDir }), err);
    add('DECK_ANALYSIS_DUPLICATE', 'respect', 'ids distincts', mk([sec('Ventes', [proof('a')])], { data: dataDir({ 'a.csv': csv, 'b.csv': csv }) }));

    // Répétition et nombre de graphiques.
    add('DECK_ANALYSIS_REPEATED', 'violation', 'même analyse, template et polarité sur deux preuves du corps', mk([sec('Ventes', [light(1), light(1, { title: 'Le total un reste nettement devant' })])]), withSlide());
    add('DECK_ANALYSIS_REPEATED', 'respect', 'seconde preuve en annexe', mk([sec('Ventes', [light(1), light(1, { title: 'Le total un reste nettement devant', appendix: true })])]));
    add('DECK_ANALYSIS_REPEATED', 'respect', 'polarité différente', mk([sec('Ventes', [light(1), light(1, { title: 'Le total un reste nettement devant', polarity: 'LOWER_IS_BETTER' })])]));
    add('DECK_MAX_CHARTS', 'violation', 'trois analyses sur une diapositive', mk([sec('Ventes', [proof('legere-1', { analysis: undefined, analyses: ['legere-1', 'legere-2', 'legere-3'] })])]), withSlide(err));
    add('DECK_MAX_CHARTS', 'respect', 'deux analyses', mk([sec('Ventes', [pair('legere-1', 'legere-2')])]));

    // Gabarits.
    add('DECK_GABARIT_UNKNOWN', 'violation', 'gabarit inconnu, ids listés', mk([sec('Ventes', [light(1, { gabarit: 'inconnu' })])]), withSlide(Object.assign({ lists: SPEC_GABARITS }, err)));
    add('DECK_GABARIT_UNKNOWN', 'violation', 'gabarit en chemin (jamais lu comme fichier)', mk([sec('Ventes', [light(1, { gabarit: '../../etc/passwd' })])]), withSlide(err));
    add('DECK_GABARIT_UNKNOWN', 'respect', 'gabarit connu', mk([sec('Ventes', [light(1, { gabarit: 'graphique' })])]));
    /** @type {any[][]} */
    const mism = [
      ['comparaison avec une seule analyse', light(1, { gabarit: 'comparaison' })],
      ['graphique avec deux analyses', pair('legere-1', 'legere-2', { gabarit: 'graphique' })],
      ['chiffre-cle avec deux analyses', pair('kpi-1', 'kpi-2', { gabarit: 'chiffre-cle', template: 'kpi-standard' })],
      ['commentaire sur un gabarit interdit (graphique)', light(1, { gabarit: 'graphique', comment: 'Un commentaire.' })],
      ['commentaire absent sur un gabarit requis', light(1, { gabarit: 'graphique-commentaire' })],
      ['famille hors families (chiffre-cle sur des barres)', light(1, { gabarit: 'chiffre-cle' })],
      ['gabarit de structure imposé : couverture', light(1, { gabarit: 'couverture' })],
      ['gabarit de structure imposé : conclusion', light(1, { gabarit: 'conclusion' })],
      ['gabarit de structure imposé : intercalaire', light(1, { gabarit: 'intercalaire' })]
    ];
    mism.forEach(([name, slide]) => add('DECK_GABARIT_MISMATCH', 'violation', name, mk([sec('Ventes', [slide])]), withSlide(err)));
    add('DECK_GABARIT_MISMATCH', 'respect', 'graphique-commentaire avec commentaire', mk([sec('Ventes', [light(1, { gabarit: 'graphique-commentaire', comment: 'Un commentaire.' })])]));
    add('DECK_GABARIT_MISMATCH', 'respect', 'chiffre-cle sur une carte KPI', mk([sec('Ventes', [kpi(1, { gabarit: 'chiffre-cle' })])]));
    add('DECK_GABARIT_MISMATCH', 'respect', 'comparaison de deux analyses', mk([sec('Ventes', [pair('legere-1', 'legere-2', { gabarit: 'comparaison' })])]));

    // Comparaison de templates.
    const cmpErr = o => withSlide(Object.assign({ lists: [], deux: true }, err, o));
    add('DECK_COMPARISON_INCOMPATIBLE', 'violation', 'deux ponts (famille 06)', mk([sec('Ventes', [pair('pont-1', 'pont-2', { template: 'waterfall-chart' })])]), cmpErr({ lists: ['waterfall-chart'] }));
    add('DECK_COMPARISON_INCOMPATIBLE', 'violation', 'deux graphiques de formes différentes (barres et courbe)', mk([sec('Ventes', [pair('legere-1', 'courbe-1', { template: ['bar-chart-vertical', 'line-chart'] })])]), cmpErr({ lists: ['bar-chart-vertical'] }));
    add('DECK_COMPARISON_INCOMPATIBLE', 'violation', 'une carte KPI et des barres forcées en comparaison', mk([sec('Ventes', [pair('kpi-1', 'legere-1', { gabarit: 'comparaison', template: ['kpi-standard', 'bar-chart-vertical'] })])]), cmpErr({ lists: ['kpi-standard'] }));
    add('DECK_COMPARISON_INCOMPATIBLE', 'violation', 'seconde analyse illisible avec le template de la première', mk([sec('Ventes', [pair('legere-1', 'texte-seul', { template: 'bar-chart-vertical' })])]), cmpErr());
    add('DECK_COMPARISON_INCOMPATIBLE', 'respect', 'deux barres', mk([sec('Ventes', [pair('legere-1', 'legere-2')])]));
    add('DECK_COMPARISON_INCOMPATIBLE', 'respect', 'deux cartes KPI', mk([sec('Ventes', [pair('kpi-1', 'kpi-2', { template: 'kpi-standard' })])]));
    add('DECK_COMPARISON_INCOMPATIBLE', 'respect', 'une carte KPI et des barres (auto-routées en kpi-graphique)', mk([sec('Ventes', [pair('kpi-1', 'legere-1', { template: ['kpi-standard', 'bar-chart-vertical'] })])]));

    // Thème et marque.
    const brandDark = path.join(FIX, 'marques/sombre/marque.json');
    const brandLight = path.join(FIX, 'marques/claire/marque.json');
    add('DECK_THEME_BRAND_MISMATCH', 'violation', 'marque sombre et thème colorbrewer-accessible', mk(two([light(1)], [light(2)]), { brand: brandDark, theme: 'colorbrewer-accessible' }), err);
    add('DECK_THEME_BRAND_MISMATCH', 'violation', 'marque sombre et thème editorial-warm-paper', mk(two([light(1)], [light(2)]), { brand: brandDark, theme: 'editorial-warm-paper' }), err);
    add('DECK_THEME_BRAND_MISMATCH', 'violation', 'marque claire et thème nord-cognitive-dark', mk(two([light(1)], [light(2)]), { brand: brandLight, theme: 'nord-cognitive-dark' }), err);
    add('DECK_THEME_BRAND_MISMATCH', 'violation', 'marque claire et thème obsidian-okabe-dark', mk(two([light(1)], [light(2)]), { brand: brandLight, theme: 'obsidian-okabe-dark' }), err);
    add('DECK_THEME_BRAND_MISMATCH', 'respect', 'marque sombre sans theme', mk(two([light(1)], [light(2)]), { brand: brandDark }));
    add('DECK_THEME_BRAND_MISMATCH', 'respect', 'marque sombre avec obsidian-okabe-dark', mk(two([light(1)], [light(2)]), { brand: brandDark, theme: 'obsidian-okabe-dark' }));
    add('DECK_THEME_BRAND_MISMATCH', 'respect', 'marque claire avec editorial-warm-paper', mk(two([light(1)], [light(2)]), { brand: brandLight, theme: 'editorial-warm-paper' }));
    add('DECK_THEME_BRAND_MISMATCH', 'respect', 'marque claire sans theme', mk(two([light(1)], [light(2)]), { brand: brandLight }));
    add('DECK_THEME_BRAND_MISMATCH', 'respect', 'sans marque avec nord-cognitive-dark', mk(two([light(1)], [light(2)]), { theme: 'nord-cognitive-dark' }));
    add('DECK_THEME_BRAND_MISMATCH', 'respect', 'sans marque avec obsidian-okabe-dark', mk(two([light(1)], [light(2)]), { theme: 'obsidian-okabe-dark' }));

    // Style (spec diaporama-styles § 2). Mutation : style jamais comparé à la liste, mode du style
    // ignoré, ou message sans les styles du bon mode.
    const LIGHT_STYLES = STYLE_IDS.filter(id => STYLE_MODE[id] === 'clair');
    const DARK_STYLES = STYLE_IDS.filter(id => STYLE_MODE[id] === 'sombre');
    const styled = over => mk(two([light(1)], [light(2)]), over);
    add('DECK_STYLE_UNKNOWN', 'violation', 'style inconnu, les styles sont listés', styled({ style: 'neon' }), Object.assign({ lists: STYLE_IDS, path: 'style' }, err));
    add('DECK_STYLE_UNKNOWN', 'violation', 'style en chemin (jamais lu comme fichier)', styled({ style: '../../etc/passwd' }), Object.assign({ lists: STYLE_IDS }, err));
    add('DECK_STYLE_UNKNOWN', 'violation', 'style inconnu et données absentes : le style est comparé avant toute lecture de fichier', styled({ style: 'neon', data: path.join(tmp, 'nexiste-pas') }), Object.assign({ lists: STYLE_IDS }, err));
    STYLE_IDS.forEach(id => add('DECK_STYLE_UNKNOWN', 'respect', `style ${id}`, styled({ style: id, theme: STYLE_MODE[id] === 'sombre' ? 'nord-cognitive-dark' : undefined })));
    add('DECK_STYLE_UNKNOWN', 'respect', 'style absent', baseDeck());
    add('DECK_UNKNOWN_FIELD', 'respect', 'style est un champ connu du diaporama', styled({ style: 'editorial' }));
    add('DECK_STYLE_THEME_MISMATCH', 'violation', 'projection (sombre) avec le thème clair colorbrewer-accessible', styled({ style: 'projection', theme: 'colorbrewer-accessible' }), Object.assign({ lists: LIGHT_STYLES, text: [/thème/i] }, err));
    add('DECK_STYLE_THEME_MISMATCH', 'violation', 'observatoire (sombre) avec le thème clair editorial-warm-paper', styled({ style: 'observatoire', theme: 'editorial-warm-paper' }), Object.assign({ lists: LIGHT_STYLES, text: [/thème/i] }, err));
    add('DECK_STYLE_THEME_MISMATCH', 'violation', 'editorial (clair) avec le thème sombre nord-cognitive-dark', styled({ style: 'editorial', theme: 'nord-cognitive-dark' }), Object.assign({ lists: DARK_STYLES, text: [/thème/i] }, err));
    add('DECK_STYLE_THEME_MISMATCH', 'violation', 'suisse (clair) avec le thème sombre obsidian-okabe-dark', styled({ style: 'suisse', theme: 'obsidian-okabe-dark' }), Object.assign({ lists: DARK_STYLES, text: [/thème/i] }, err));
    add('DECK_STYLE_THEME_MISMATCH', 'violation', 'institutionnel (clair) avec le thème sombre nord-cognitive-dark', styled({ style: 'institutionnel', theme: 'nord-cognitive-dark' }), Object.assign({ lists: DARK_STYLES }, err));
    add('DECK_STYLE_THEME_MISMATCH', 'violation', 'projection avec une marque claire (thème clair par défaut)', styled({ style: 'projection', brand: brandLight }), Object.assign({ lists: LIGHT_STYLES }, err));
    add('DECK_STYLE_THEME_MISMATCH', 'respect', 'observatoire avec obsidian-okabe-dark', styled({ style: 'observatoire', theme: 'obsidian-okabe-dark' }));
    add('DECK_STYLE_THEME_MISMATCH', 'respect', 'suisse avec editorial-warm-paper', styled({ style: 'suisse', theme: 'editorial-warm-paper' }));
    add('DECK_STYLE_THEME_MISMATCH', 'respect', 'lisible avec editorial-warm-paper', styled({ style: 'lisible', theme: 'editorial-warm-paper' }));
    add('DECK_STYLE_THEME_MISMATCH', 'violation', 'editorial avec une marque sombre (thème sombre par défaut)', styled({ style: 'editorial', brand: brandDark }), Object.assign({ lists: ['projection'] }, err));
    add('DECK_STYLE_THEME_MISMATCH', 'respect', 'projection avec nord-cognitive-dark', styled({ style: 'projection', theme: 'nord-cognitive-dark' }));
    add('DECK_STYLE_THEME_MISMATCH', 'respect', 'projection sans theme ni marque (le thème sombre est choisi)', styled({ style: 'projection' }));
    add('DECK_STYLE_THEME_MISMATCH', 'respect', 'editorial avec le thème clair par défaut', styled({ style: 'editorial' }));
    add('DECK_STYLE_THEME_MISMATCH', 'respect', 'institutionnel avec une marque claire', styled({ style: 'institutionnel', brand: brandLight }));
    add('DECK_STYLE_THEME_MISMATCH', 'respect', 'projection avec une marque sombre', styled({ style: 'projection', brand: brandDark }));

    // Conclusion, titres, commentaires, actions.
    add('DECK_CONCLUSION_LIMIT', 'violation', 'quatre actions', mk(two([light(1)], [light(2)]), { conclusion: ['a', 'b', 'c', 'd'] }), withSlide(err));
    add('DECK_CONCLUSION_LIMIT', 'respect', 'trois actions', mk(two([light(1)], [light(2)]), { conclusion: ['a', 'b', 'c'] }));
    /** @type {any[][]} */ ([[91, 'avertissement'], [140, 'avertissement'], [141, 'erreur']]).forEach(([n, s]) =>
      add('DECK_TITLE_TOO_LONG', 'violation', `titre de ${n} caractères`, mk(two([light(1, { title: titleOf(n) })], [light(2)])), withSlide({ severity: s }))
    );
    add('DECK_TITLE_TOO_LONG', 'respect', 'titre de 90 caractères', mk(two([light(1, { title: titleOf(90) })], [light(2)])));
    /** @type {any[][]} */ ([[31, 'avertissement', ' '], [31, 'avertissement', '\n'], [60, 'avertissement', ' '], [61, 'erreur', ' ']]).forEach(([n, s, sep]) =>
      add('DECK_COMMENT_TOO_LONG', 'violation', `commentaire de ${n} mots (séparés par ${sep === ' ' ? 'des espaces' : 'des sauts de ligne'})`, mk(two([light(1, { comment: Array.from({ length: n }, () => 'mot').join(sep) })], [light(2)])), withSlide({ severity: s }))
    );
    add('DECK_COMMENT_TOO_LONG', 'respect', 'commentaire de 30 mots', mk(two([light(1, { comment: words(30) })], [light(2)])));
    add('DECK_ACTION_TOO_LONG', 'violation', 'action de 16 mots', mk(two([light(1)], [light(2)]), { conclusion: [words(16)] }));
    add('DECK_ACTION_TOO_LONG', 'respect', 'action de 15 mots', mk(two([light(1)], [light(2)]), { conclusion: [words(15)] }));

    // key.
    add('DECK_KEY_LIMIT', 'violation', 'quatre key dans le corps', mk([sec('Ventes', [1, 2, 3, 4].map(i => light(i, { key: true })))]), { slide: false });
    add('DECK_KEY_LIMIT', 'respect', 'trois key', mk([sec('Ventes', [1, 2, 3].map(i => light(i, { key: true })))]));
    add('DECK_KEY_IN_APPENDIX', 'violation', 'key sur une preuve en annexe', mk(two([light(1)], [light(2, { key: true, appendix: true }), light(3)])), withSlide());
    add('DECK_KEY_IN_APPENDIX', 'respect', 'key sur une preuve du corps', mk(two([light(1, { key: true })], [light(2)])));
    add('DECK_NO_CONCLUSION', 'violation', 'ni key ni conclusion', mk(two([light(1)], [light(2)]), { conclusion: undefined }));
    add('DECK_NO_CONCLUSION', 'respect', 'key sans conclusion', mk(two([light(1, { key: true })], [light(2)]), { conclusion: undefined }));
    add('DECK_NO_CONCLUSION', 'respect', 'conclusion sans key', baseDeck());

    // Sections.
    add('DECK_SECTION_EMPTY', 'violation', 'section avec annexe seulement', mk([sec('Ventes', [light(1)]), sec('Clients', [light(2)]), sec('Vide', [light(3, { appendix: true })])]));
    add('DECK_SECTION_EMPTY', 'respect', 'chaque section a une preuve du corps', baseDeck());
    add('DECK_SECTION_TOO_LONG', 'violation', 'six preuves hors annexe', mk([sec('Ventes', [1, 2, 3, 4, 5, 6].map(i => light(i)))]));
    add('DECK_SECTION_TOO_LONG', 'respect', 'cinq preuves', mk([sec('Ventes', [1, 2, 3, 4, 5].map(i => light(i)))]));
    add('DECK_SECTION_TOO_LONG', 'respect', 'six preuves dont une en annexe', mk([sec('Ventes', [1, 2, 3, 4, 5].map(i => light(i)).concat(light(6, { appendix: true })))]));

    // Lourdes voisines.
    const streakMsg = { text: [/convention/i, /\b3\b/, /\b5\b/, /\b2\b/] };
    // Fusion proposée (docs/specs/diaporama-suite-lourde.md) : en tête du correctif, prête à copier,
    // seulement pour deux voisines à une analyse, de même template comparable.
    const mergeMsg = { text: streakMsg.text.concat([/Correctif : fusionner les diapositives 3 et 4 : une diapositive « analyses » : \["lourd-1", "lourd-2"\]/, /intercaler une diapositive légère/]) };
    const noMerge = { text: streakMsg.text.concat([/Correctif : intercaler une diapositive légère/]), notText: [/fusionner/i] };
    add('DECK_DENSE_STREAK', 'violation', 'trois diapositives lourdes voisines : fusion des deux premières proposée', mk(two([heavy(1), heavy(2), heavy(3)], [light(1)])), withSlide(mergeMsg));
    add('DECK_DENSE_STREAK', 'violation', 'trois lourdes de templates différents : pas de fusion proposée', mk(two([heavy(1), heavy(2, { template: 'lollipop-chart' }), heavy(3)], [light(1)])), withSlide(noMerge));
    add('DECK_DENSE_STREAK', 'violation', 'trois lourdes dont une à colonnes écrites : pas de fusion proposée', mk(two([heavy(1), heavy(2, { columns: { label: 'region', value: 'valeur' } }), heavy(3)], [light(1)])), withSlide(noMerge));
    add('DECK_DENSE_STREAK', 'violation', 'deux comparaisons puis une lourde (les comparaisons comptent, pas de fusion proposée)', mk(two([pair('legere-1', 'legere-2', { title: 'Le total un dépasse deux' }), pair('legere-3', 'legere-4', { title: 'Le total trois dépasse quatre' }), heavy(1)], [light(1)])), withSlide(noMerge));
    add('DECK_DENSE_STREAK', 'respect', 'la fusion proposée, une fois appliquée, rompt la suite', mk(two([pair('lourd-1', 'lourd-2', { template: 'bar-chart-horizontal', title: 'Le volume un dépasse le volume deux' }), heavy(3)], [light(1)])));
    add('DECK_DENSE_STREAK', 'respect', 'deux lourdes voisines', mk(two([heavy(1), heavy(2)], [light(1)])));
    add('DECK_DENSE_STREAK', 'respect', 'trois lourdes coupées par un intercalaire', mk(two([heavy(1), heavy(2)], [heavy(3), light(1)])));
    add('DECK_DENSE_STREAK', 'respect', 'deux lourdes, une légère, une lourde', mk([sec('Ventes', [heavy(1), heavy(2), light(1), heavy(3)])]));
    add('DECK_DENSE_STREAK', 'respect', 'deux lourdes, une carte KPI, une lourde', mk([sec('Ventes', [heavy(1), heavy(2), kpi(1), heavy(3)])]));

    // Monotonie de template (hors même measure).
    add('DECK_TEMPLATE_MONOTONY', 'violation', 'trois diapositives voisines de même template', mk([sec('Ventes', [light(1), light(2), light(3)])]), withSlide({ text: [/bar-chart-vertical/, /intent/i] }));
    add('DECK_TEMPLATE_MONOTONY', 'violation', 'même template sur 4 preuves sur 6 (>=50 %) malgré intercalaires', mk(two([light(1), light(2), kpi(1)], [light(3), light(4), kpi(2)])), { slide: false, text: [/bar-chart-vertical/, /67 %/] });
    add('DECK_TEMPLATE_MONOTONY', 'respect', 'deux preuves identiques puis un autre template', mk([sec('Ventes', [light(1), light(2), kpi(1), heavy(1)])]));
    add('DECK_TEMPLATE_MONOTONY', 'respect', 'trois preuves voisines partageant la même measure explicite', mk([sec('Ventes', [light(1, { measure: 'CA' }), light(2, { measure: 'CA' }), light(3, { measure: 'CA' })])]));
    add('DECK_TEMPLATE_MONOTONY', 'respect', 'trois preuves identiques coupées par un intercalaire (<50 %)', mk(two([light(1), light(2), kpi(1), heavy(1)], [light(3), kpi(2), heavy(2)])));

    // Mesures.
    const meas = (a, b) => mk([sec('Ventes', [light(1, a), light(2, b)])]);
    add('DECK_SAME_MEASURE_SEQUENCE', 'violation', 'deux preuves voisines, même measure', meas({ measure: 'CA' }, { measure: 'CA' }), withSlide());
    add('DECK_SAME_MEASURE_SEQUENCE', 'violation', 'même measure à la casse, aux espaces et aux accents près', meas({ measure: 'Résultat' }, { measure: ' resultat ' }), withSlide());
    add('DECK_SAME_MEASURE_SEQUENCE', 'respect', 'deux KPI sans measure', mk([sec('Chiffres', [kpi(1), kpi(2)])]));
    add('DECK_SAME_MEASURE_SEQUENCE', 'respect', 'measures différentes', meas({ measure: 'CA' }, { measure: 'Marge' }));
    add('DECK_SAME_MEASURE_SEQUENCE', 'respect', 'measure écrite sur une seule', meas({ measure: 'CA' }, {}));
    add('DECK_SAME_MEASURE_SEQUENCE', 'respect', 'même measure dans deux sections voisines', mk(two([light(1, { measure: 'CA' })], [light(2, { measure: 'CA' })])));
    add('DECK_SAME_MEASURE_SEQUENCE', 'respect', 'même analyse répétée : seule DECK_ANALYSIS_REPEATED parle', mk([sec('Ventes', [light(1, { measure: 'CA' }), light(1, { measure: 'CA', title: 'Le total un reste nettement devant' })])]), { alsoRule: 'DECK_ANALYSIS_REPEATED' });
    add('DECK_MEASURE_INCONSISTENT', 'violation', 'même measure, deux templates (annexe comprise)', mk(two([light(1, { measure: 'CA' })], [light(2), heavy(1, { measure: 'ca', template: 'bar-chart-horizontal', title: 'Le volume un progresse nettement', appendix: true })])), withSlide());
    add('DECK_MEASURE_INCONSISTENT', 'violation', 'même measure, deux polarités', mk(two([light(1, { measure: 'CA' })], [light(2, { measure: 'CA', polarity: 'LOWER_IS_BETTER' })])), withSlide());
    add('DECK_MEASURE_INCONSISTENT', 'respect', 'même measure, même template, même polarité', mk(two([light(1, { measure: 'CA' })], [light(2, { measure: 'CA' })])));
    add('DECK_MEASURE_INCONSISTENT', 'respect', 'templates différents sans measure écrite', mk(two([light(1)], [heavy(1)])));

    const produced = new Set();
    const bad = {};
    const flag = (rule, text) => ((bad[rule] = bad[rule] || []).push(text));
    const fmt = /^(erreur|avertissement) [A-Z_]+ \(.+\) : .+ Correctif : .+$/;
    for (const c of cases) {
      const dir = freshDir('regle');
      const deckFile = path.join(dir, 'deck.json');
      fs.writeFileSync(deckFile, JSON.stringify(c.deck));
      const out = path.join(freshDir('sortie'), 'out');
      const r = await cliInProc(['deck', deckFile, '-o', out, '--no-check']);
      const found = issues(r.out);
      found.forEach(i => produced.add(i.ruleId));
      const hits = found.filter(i => i.ruleId === c.rule);
      const label = `${c.kind === 'violation' ? 'fautif' : 'conforme'} « ${c.name} »`;
      if (c.kind === 'respect') {
        if (hits.length) { flag(c.rule, `${label} : ${c.rule} signalée à tort`); continue; }
        if (r.code !== 0) { flag(c.rule, `${label} : exit ${r.code} (${clip(r.out, 100)})`); continue; }
        if (c.alsoRule && !found.some(i => i.ruleId === c.alsoRule)) flag(c.rule, `${label} : ${c.alsoRule} attendue`);
        continue;
      }
      const hit = hits.find(i => i.severity === c.severity);
      if (!hit) { flag(c.rule, `${label} : ${c.rule} (${c.severity}) absente (${clip(r.out, 100)})`); continue; }
      const wantCode = c.severity === 'erreur' ? 1 : 0;
      if (r.code !== wantCode) flag(c.rule, `${label} : exit ${r.code} au lieu de ${wantCode}`);
      if (!fmt.test(hit.line)) flag(c.rule, `${label} : message hors format § 6 (${clip(hit.line, 100)})`);
      if (c.slide && !/\(section « .+ », diapositive \d+ : « .+ »\)/.test(hit.line)) flag(c.rule, `${label} : ni section ni diapositive citées`);
      if (c.path && !r.out.includes(c.path)) flag(c.rule, `${label} : chemin ${c.path} non cité`);
      if (c.near && !hit.line.includes(c.near)) flag(c.rule, `${label} : champ proche « ${c.near} » non cité`);
      (c.lists || []).forEach(id => {
        if (!hit.line.includes(id)) flag(c.rule, `${label} : « ${id} » non listé`);
      });
      if (c.deux && !/deux diapositives/i.test(hit.line)) flag(c.rule, `${label} : « deux diapositives » non proposé`);
      (c.text || []).forEach(re => {
        if (!re.test(hit.line)) flag(c.rule, `${label} : ${re} absent du message`);
      });
      (c.notText || []).forEach(re => {
        if (re.test(hit.line)) flag(c.rule, `${label} : ${re} présent à tort dans le message`);
      });
      if (c.severity === 'erreur') {
        // Rien d'écrit : ni dossier de sortie, ni dossier temporaire voisin.
        const left = fs.readdirSync(path.dirname(out)).sort();
        if (left.length) flag(c.rule, `${label} : fichiers écrits malgré l'erreur (${left.join(', ')})`);
      }
    }
    const ruleIds = Array.from(new Set(cases.map(c => c.rule)));
    ruleIds.forEach(rule => {
      const n = cases.filter(c => c.rule === rule).length;
      check(!(bad[rule] || []).length, `${rule} : ${n} cas (fautifs et conformes)`, named(bad[rule] || []));
    });
    // Contre-preuve : les règles de deck produites par ces cas sont exactement celles de RULES.
    const declared = VD && Array.isArray(VD.RULES) ? VD.RULES.map(r => r.ruleId).filter(id => id.startsWith('DECK_')) : [];
    const never = declared.filter(id => !produced.has(id));
    const unknown = [...produced].filter(id => id.startsWith('DECK_') && !declared.includes(id));
    check(declared.length > 0 && !never.length && !unknown.length, 'contre-preuve : l\'ensemble des DECK_* produits par ces cas égale celui de RULES', `RULES sans cas qui la produise : ${never.join(', ') || 'aucune'} ; produites hors RULES : ${unknown.join(', ') || 'aucune'}`);
  });

  // Mutation : un thème par diapositive, ou la valeur par défaut de thème ne tient pas compte de isDark.
  await section('§ Thème : un thème pour tout le diaporama, défauts, incompatibilités', async () => {
    /** @type {any[][]} */
    const combos = [
      ['sans marque, sans theme', {}, 'colorbrewer-accessible', 0],
      ['marque claire, sans theme', { brand: path.join(FIX, 'marques/claire/marque.json') }, 'colorbrewer-accessible', 0],
      ['marque sombre, sans theme', { brand: path.join(FIX, 'marques/sombre/marque.json') }, 'nord-cognitive-dark', 0],
      ['sans marque + nord-cognitive-dark', { theme: 'nord-cognitive-dark' }, 'nord-cognitive-dark', 0],
      ['marque claire + theme explicite tufte', { brand: path.join(FIX, 'marques/claire/marque.json'), theme: 'tufte-minimalist-executive' }, 'tufte-minimalist-executive', 0],
      ['marque sombre + colorbrewer-accessible', { brand: path.join(FIX, 'marques/sombre/marque.json'), theme: 'colorbrewer-accessible' }, null, 1],
      ['marque claire + nord-cognitive-dark', { brand: path.join(FIX, 'marques/claire/marque.json'), theme: 'nord-cognitive-dark' }, null, 1]
    ];
    const bad = [];
    for (const [name, over, want, code] of combos) {
      const run = await runDeck(writeDeck(mk(two([light(1)], [light(2), kpi(1)]), over), 'theme'), { json: true });
      if (run.r.code !== code) { bad.push(`${name} : exit ${run.r.code} au lieu de ${code}`); continue; }
      if (code === 1) {
        if (!run.r.out.includes('DECK_THEME_BRAND_MISMATCH')) bad.push(`${name} : DECK_THEME_BRAND_MISMATCH non citée`);
        continue;
      }
      const resolu = readResolu(run.out);
      const names = new Set((resolu ? resolu.slides : []).flatMap(s => s.specs.map(sp => sp.colorStrategy && sp.colorStrategy.themeName)));
      if (names.size !== 1 || !names.has(want)) bad.push(`${name} : thèmes ${[...names].join('/') || 'aucun'} au lieu de ${want}`);
      if (resolu && resolu.theme !== want) bad.push(`${name} : deck-resolu.theme = ${resolu.theme}`);
    }
    check(!bad.length, '7 combinaisons marque × theme : même themeName partout, défauts et DECK_THEME_BRAND_MISMATCH', named(bad));
  });

  // Mutation : une règle de marque manquante, un motif de SVG non nettoyé, le logo lu à l'extension.
  await section('§ Marque : règles BRAND_*, variante de contraste, thème associé', async () => {
    const CLEAN = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0L5 5"/></svg>';
    const svgWith = (rootAttr, inner) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:svg="http://www.w3.org/2000/svg" viewBox="0 0 10 10"${rootAttr}>${inner}<path d="M0 0L5 5"/></svg>`;
    const table = new Uint32Array(256).map((_, n) => {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      return c >>> 0;
    });
    const crc32 = buf => {
      let c = 0xffffffff;
      for (const b of buf) c = table[(c ^ b) & 0xff] ^ (c >>> 8);
      return (c ^ 0xffffffff) >>> 0;
    };
    const chunk = (type, data) => {
      const len = Buffer.alloc(4);
      len.writeUInt32BE(data.length);
      const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
      const crc = Buffer.alloc(4);
      crc.writeUInt32BE(crc32(body));
      return Buffer.concat([len, body, crc]);
    };
    /** PNG valide de width × 1 pixels (RGBA). */
    const png = width => {
      const ihdr = Buffer.alloc(13);
      ihdr.writeUInt32BE(width, 0);
      ihdr.writeUInt32BE(1, 4);
      ihdr[8] = 8;
      ihdr[9] = 6;
      const raw = Buffer.alloc(1 + width * 4, 0xff);
      raw[0] = 0;
      return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
    };
    const baseBrand = () => ({ name: 'Acme', isDark: false, colors: { primary: '#0B3D91', accent: '#F2A900', text: '#1A1A1A', background: '#FFFFFF' }, fonts: { heading: 'Montserrat', body: 'Inter' }, logo: { light: 'logo.svg' }, footer: 'Confidentiel' });
    /** @type {any[]} */
    const cases = [];
    const add = (rule, kind, name, o = {}) => cases.push(Object.assign({ rule, kind, name, severity: 'erreur' }, o));
    const warn = { severity: 'avertissement' };

    [
      ['name absent', b => { delete b.name; }],
      ['colors.primary absent', b => { delete b.colors.primary; }],
      ['colors.text absent', b => { delete b.colors.text; }],
      ['colors.background absent', b => { delete b.colors.background; }],
      ['couleur nommée (red)', b => { b.colors.primary = 'red'; }],
      ['couleur à trois chiffres (#FFF)', b => { b.colors.background = '#FFF'; }],
      ['police avec injection CSS', b => { b.fonts.heading = 'Arial; } body { display: none'; }],
      ['police de 65 caractères', b => { b.fonts.body = 'a'.repeat(65); }]
    ].forEach(([name, mutate]) => add('BRAND_SCHEMA', 'violation', name, { mutate }));
    add('BRAND_SCHEMA', 'respect', 'marque complète');
    add('BRAND_SCHEMA', 'respect', 'sans accent, sans logo, sans pied, sans polices', { mutate: b => { delete b.colors.accent; delete b.logo; delete b.footer; delete b.fonts; } });

    add('BRAND_CONTRAST', 'violation', 'gris clair sur blanc', { mutate: b => { b.colors.text = '#999999'; }, variantOn: '#FFFFFF' });
    add('BRAND_CONTRAST', 'violation', '#777777 sur blanc (4,48 : juste sous le seuil)', { mutate: b => { b.colors.text = '#777777'; }, variantOn: '#FFFFFF' });
    add('BRAND_CONTRAST', 'violation', 'gris foncé sur fond sombre', { mutate: b => { b.isDark = true; b.colors.text = '#444444'; b.colors.background = '#222222'; }, variantOn: '#222222' });
    add('BRAND_CONTRAST', 'respect', '#767676 sur blanc (4,54 : juste au-dessus)', { mutate: b => { b.colors.text = '#767676'; } });

    add('BRAND_LOGO_MISSING', 'violation', 'fichier introuvable', { mutate: b => { b.logo.light = 'absent.svg'; } });
    add('BRAND_LOGO_MISSING', 'violation', 'logo en http://', { mutate: b => { b.logo.light = 'http://exemple.org/logo.svg'; } });
    add('BRAND_LOGO_MISSING', 'violation', 'logo en https://', { mutate: b => { b.logo.light = 'https://exemple.org/logo.png'; } });
    add('BRAND_LOGO_MISSING', 'respect', 'fichier présent');

    add('BRAND_LOGO_FORMAT', 'violation', 'texte nommé logo.svg', { files: { 'logo.svg': "ceci n'est pas une image" } });
    add('BRAND_LOGO_FORMAT', 'respect', 'PNG nommé logo.svg (format lu aux octets)', { files: { 'logo.svg': png(400) } });
    add('BRAND_LOGO_FORMAT', 'respect', 'SVG nommé logo.png (format lu aux octets)', { mutate: b => { b.logo.light = 'logo.png'; }, files: { 'logo.png': CLEAN } });

    add('BRAND_LOGO_SMALL', 'violation', 'PNG de 399 px', Object.assign({ mutate: b => { b.logo.light = 'logo.png'; }, files: { 'logo.png': png(399) } }, warn));
    add('BRAND_LOGO_SMALL', 'respect', 'PNG de 400 px', { mutate: b => { b.logo.light = 'logo.png'; }, files: { 'logo.png': png(400) } });
    add('BRAND_LOGO_SMALL', 'respect', 'SVG (pas de largeur en pixels)');

    const motifs = {
      'balise script': svgWith('', '<script>alert(1)</script>'),
      'balise svg:script': svgWith('', '<svg:script>alert(1)</svg:script>'),
      'attribut ONLOAD en majuscules': svgWith(' ONLOAD="alert(1)"', ''),
      'attribut OnClick en casse mixte': svgWith('', '<rect OnClick="alert(1)" width="1" height="1"/>'),
      'href javascript:': svgWith('', '<a href="javascript:alert(1)"><rect width="1" height="1"/></a>'),
      'xlink:href JavaScript:': svgWith('', '<a xlink:href="JavaScript:alert(1)"><rect width="1" height="1"/></a>'),
      foreignObject: svgWith('', '<foreignObject width="5" height="5"><div xmlns="http://www.w3.org/1999/xhtml">x</div></foreignObject>')
    };
    Object.entries(motifs).forEach(([name, svg]) => add('BRAND_SVG_UNSAFE', 'violation', name, Object.assign({ files: { 'logo.svg': svg } }, warn)));
    add('BRAND_SVG_UNSAFE', 'respect', 'SVG propre');

    const nord = themeTokens.getThemeTokens('nord-cognitive-dark').semantic;
    const cb = themeTokens.getThemeTokens('colorbrewer-accessible').semantic;
    const dark = b => { b.isDark = true; b.colors.background = '#2E3440'; b.colors.text = '#ECEFF4'; };
    add('BRAND_SEMANTIC_CLASH', 'violation', 'primaire égal à semantic.positive du thème', Object.assign({ mutate: b => { b.colors.primary = cb.positive; } }, warn));
    add('BRAND_SEMANTIC_CLASH', 'violation', 'accent égal à semantic.negative du thème', Object.assign({ mutate: b => { b.colors.accent = cb.negative; } }, warn));
    add('BRAND_SEMANTIC_CLASH', 'violation', 'primaire très proche du positif (ΔE < 1)', Object.assign({ mutate: b => { b.colors.primary = '#2F7D33'; } }, warn));
    add('BRAND_SEMANTIC_CLASH', 'violation', 'marque sombre : thème associé par défaut = nord-cognitive-dark', Object.assign({ mutate: b => { dark(b); b.colors.primary = nord.positive; } }, warn));
    add('BRAND_SEMANTIC_CLASH', 'respect', 'marque sombre avec --theme colorbrewer-accessible : on compare à ce thème', { theme: 'colorbrewer-accessible', mutate: b => { dark(b); b.colors.primary = nord.positive; } });
    add('BRAND_SEMANTIC_CLASH', 'respect', 'couleurs éloignées des couleurs sémantiques');

    // Style de la marque (spec diaporama-styles § 2). Mutation : style jamais comparé à la liste,
    // ou mode du style non comparé à isDark.
    const withStyle = (style, isDark) => b => {
      if (isDark) dark(b);
      b.style = style;
    };
    add('BRAND_STYLE', 'violation', 'style inconnu', { mutate: withStyle('neon') });
    add('BRAND_STYLE', 'violation', 'style en chemin', { mutate: withStyle('../../etc/passwd') });
    add('BRAND_STYLE', 'violation', 'marque claire avec le style sombre projection', { mutate: withStyle('projection') });
    add('BRAND_STYLE', 'violation', 'marque sombre avec le style clair editorial', { mutate: withStyle('editorial', true) });
    add('BRAND_STYLE', 'violation', 'marque sombre avec le style clair institutionnel', { mutate: withStyle('institutionnel', true) });
    add('BRAND_STYLE', 'respect', 'marque claire avec editorial', { mutate: withStyle('editorial') });
    add('BRAND_STYLE', 'respect', 'marque claire avec institutionnel', { mutate: withStyle('institutionnel') });
    add('BRAND_STYLE', 'respect', 'marque sombre avec projection', { mutate: withStyle('projection', true) });
    add('BRAND_STYLE', 'respect', 'marque sans style');

    // Polices de la marque (spec § 4). Les signatures sont lues aux octets : un .woff2 texte est
    // refusé, un WOFF, un TTF ou un OTF nommé autrement est accepté. Mo : la spec ne dit pas
    // 10^6 ou 2^20 octets, les cas évitent la frontière (1,3 Mo et 0,8 Mo).
    const SIGNATURES = { woff2: Buffer.from('wOF2'), woff: Buffer.from('wOFF'), ttf: Buffer.from([0, 1, 0, 0]), otf: Buffer.from('OTTO') };
    const fontBytes = (kind, size = 2048) => Buffer.concat([SIGNATURES[kind], Buffer.alloc(size - 4, 7)]);
    const fontFiles = (...files) => b => {
      b.fonts.files = files.map(([family, file, weight]) => ({ family, file, weight: weight || 700 }));
    };
    add('BRAND_FONT_MISSING', 'violation', 'fichier de police introuvable', { mutate: fontFiles(['Montserrat', 'absente.woff2']) });
    add('BRAND_FONT_MISSING', 'violation', 'police en http://', { mutate: fontFiles(['Montserrat', 'http://exemple.org/Montserrat.woff2']) });
    add('BRAND_FONT_MISSING', 'violation', 'police en https://', { mutate: fontFiles(['Montserrat', 'https://exemple.org/Montserrat.woff2']) });
    add('BRAND_FONT_MISSING', 'violation', 'deux polices dont la seconde est absente', { mutate: fontFiles(['Montserrat', 'a.woff2'], ['Inter', 'absente.woff2']), files: { 'a.woff2': fontBytes('woff2') } });
    add('BRAND_FONT_MISSING', 'respect', 'fichier présent', { mutate: fontFiles(['Montserrat', 'a.woff2']), files: { 'a.woff2': fontBytes('woff2') } });
    add('BRAND_FONT_FORMAT', 'violation', 'texte nommé .woff2', { mutate: fontFiles(['Montserrat', 'a.woff2']), files: { 'a.woff2': "ceci n'est pas une police" } });
    add('BRAND_FONT_FORMAT', 'violation', 'image PNG nommée .ttf', { mutate: fontFiles(['Montserrat', 'a.ttf']), files: { 'a.ttf': png(400) } });
    add('BRAND_FONT_FORMAT', 'violation', 'family avec injection CSS', { mutate: fontFiles(['Mont"; } body { display: none', 'a.woff2']), files: { 'a.woff2': fontBytes('woff2') } });
    add('BRAND_FONT_FORMAT', 'violation', 'family de 65 caractères', { mutate: fontFiles(['a'.repeat(65), 'a.woff2']), files: { 'a.woff2': fontBytes('woff2') } });
    add('BRAND_FONT_FORMAT', 'respect', 'WOFF2 (signature wOF2)', { mutate: fontFiles(['Montserrat', 'a.woff2']), files: { 'a.woff2': fontBytes('woff2') } });
    add('BRAND_FONT_FORMAT', 'respect', 'WOFF nommé .woff2 (format lu aux octets)', { mutate: fontFiles(['Montserrat', 'a.woff2']), files: { 'a.woff2': fontBytes('woff') } });
    add('BRAND_FONT_FORMAT', 'respect', 'TTF nommé .woff2', { mutate: fontFiles(['Montserrat', 'a.woff2']), files: { 'a.woff2': fontBytes('ttf') } });
    add('BRAND_FONT_FORMAT', 'respect', 'OTF nommé .ttf', { mutate: fontFiles(['Montserrat', 'a.ttf']), files: { 'a.ttf': fontBytes('otf') } });
    add('BRAND_FONT_HEAVY', 'violation', 'deux polices de 650 ko (1,3 Mo au total, aucune au-dessus de 1 Mo)', Object.assign({ mutate: fontFiles(['Montserrat', 'a.woff2'], ['Inter', 'b.woff2']), files: { 'a.woff2': fontBytes('woff2', 650000), 'b.woff2': fontBytes('woff2', 650000) } }, warn));
    add('BRAND_FONT_HEAVY', 'respect', 'deux polices de 400 ko (0,8 Mo)', { mutate: fontFiles(['Montserrat', 'a.woff2'], ['Inter', 'b.woff2']), files: { 'a.woff2': fontBytes('woff2', 400000), 'b.woff2': fontBytes('woff2', 400000) } });

    const produced = new Set();
    const bad = {};
    const flag = (rule, text) => ((bad[rule] = bad[rule] || []).push(text));
    for (const c of cases) {
      const dir = freshDir('marque');
      const brand = baseBrand();
      if (c.mutate) c.mutate(brand);
      Object.entries(Object.assign({ 'logo.svg': CLEAN }, c.files)).forEach(([n, v]) => fs.writeFileSync(path.join(dir, n), v));
      const file = path.join(dir, 'marque.json');
      fs.writeFileSync(file, JSON.stringify(brand));
      const r = await cliInProc(['brand', 'check', file, ...(c.theme ? [`--theme=${c.theme}`] : [])]);
      const found = issues(r.out);
      found.forEach(i => produced.add(i.ruleId));
      const label = `${c.kind === 'violation' ? 'fautif' : 'conforme'} « ${c.name} »`;
      const hits = found.filter(i => i.ruleId === c.rule);
      if (c.kind === 'respect') {
        if (hits.length) flag(c.rule, `${label} : ${c.rule} à tort`);
        else if (r.code !== 0) flag(c.rule, `${label} : exit ${r.code} (${clip(r.out, 100)})`);
        continue;
      }
      const hit = hits.find(i => i.severity === c.severity);
      if (!hit) { flag(c.rule, `${label} : ${c.rule} (${c.severity}) absente (${clip(r.out, 100)})`); continue; }
      const wantCode = c.severity === 'erreur' ? 1 : 0;
      if (r.code !== wantCode) flag(c.rule, `${label} : exit ${r.code} au lieu de ${wantCode}`);
      if (c.variantOn) {
        const after = hit.line.split('Correctif')[1] || '';
        const variant = (after.match(/#[0-9A-Fa-f]{6}/) || [])[0];
        if (!variant) flag(c.rule, `${label} : aucune variante #RRGGBB après « Correctif »`);
        else if (getContrastRatio(variant, c.variantOn) < 4.5) flag(c.rule, `${label} : la variante ${variant} ne passe pas 4,5:1 sur ${c.variantOn}`);
      }
    }
    Array.from(new Set(cases.map(c => c.rule))).forEach(rule => {
      check(!(bad[rule] || []).length, `${rule} : ${cases.filter(c => c.rule === rule).length} cas (fautifs et conformes)`, named(bad[rule] || []));
    });
    const declared = VD && Array.isArray(VD.RULES) ? VD.RULES.map(r => r.ruleId).filter(id => id.startsWith('BRAND_')) : [];
    const never = declared.filter(id => !produced.has(id));
    const unknown = [...produced].filter(id => !declared.includes(id));
    check(declared.length > 0 && !never.length && !unknown.length, 'contre-preuve : l\'ensemble des BRAND_* produits par ces cas égale celui de RULES', `sans cas : ${never.join(', ') || 'aucune'} ; hors RULES : ${unknown.join(', ') || 'aucune'}`);

    // Fixtures de marque.
    const fixtureBad = [];
    for (const [n, code, rules] of /** @type {any[][]} */ ([['claire', 0, []], ['sombre', 0, []], ['svg-piege', 0, ['BRAND_SVG_UNSAFE']]])) {
      const r = await cliInProc(['brand', 'check', path.join(FIX, 'marques', n, 'marque.json')]);
      const got = issues(r.out).map(i => i.ruleId);
      if (r.code !== code || !same(got.sort(), rules)) fixtureBad.push(`${n} : exit ${r.code}, règles ${got.join(',') || 'aucune'} (attendu ${rules.join(',') || 'aucune'})`);
    }
    check(!fixtureBad.length, 'fixtures de marque : claire et sombre sans remarque, SVG piégé = BRAND_SVG_UNSAFE seul (avertissement, exit 0)', named(fixtureBad));
    const usage = cli(['brand', 'check']);
    check(usage.code === 2 && !/Commande inconnue/.test(usage.out), 'brand check sans fichier : exit 2', `exit ${usage.code} : ${clip(usage.out, 120)}`);
    const missing = await cliInProc(['brand', 'check', path.join(tmp, 'absente', 'marque.json')]);
    check(missing.code !== 0 && !/Commande inconnue/.test(missing.out) && missing.out.includes('marque.json'), 'brand check d\'un fichier absent : échec qui cite le fichier', `exit ${missing.code} : ${clip(missing.out, 120)}`);

    // Sanitisation et décodage du logo piégé tel qu'il entre dans la page.
    if (BRAND && typeof BRAND.sanitizeSvg === 'function') {
      const badSan = Object.entries(motifs)
        .map(([name, svg]) => [name, BRAND.sanitizeSvg(svg)])
        .filter(([, res]) => !res || res.unsafe !== true || /<script|<svg:script|\son\w+\s*=|javascript:|foreignobject/i.test(res.svg) || !res.svg.includes('<path'))
        .map(([name]) => name);
      check(!badSan.length, 'sanitizeSvg : chaque motif retiré, unsafe vrai, <path conservé', named(badSan));
      const clean = BRAND.sanitizeSvg(CLEAN);
      check(clean && clean.unsafe === false && clean.svg.includes('<path'), 'sanitizeSvg : un SVG propre n\'est pas signalé');
    } else check(false, 'sanitizeSvg exporté par brand.js');
    if (BRAND && typeof BRAND.suggestContrastVariant === 'function') {
      const badVar = [['#999999', '#FFFFFF'], ['#444444', '#222222'], ['#FFFF00', '#FFFFFF'], ['#0B3D91', '#1A1A1A']]
        .filter(([fg, bg]) => {
          const v = BRAND.suggestContrastVariant(fg, bg);
          return !/^#[0-9A-F]{6}$/i.test(v) || getContrastRatio(v, bg) < 4.5;
        })
        .map(([fg, bg]) => `${fg} sur ${bg}`);
      check(!badVar.length, 'suggestContrastVariant : une variante #RRGGBB qui passe 4,5:1', named(badVar));
    } else check(false, 'suggestContrastVariant exporté par brand.js');

    const trap = JSON.parse(readText(COMPLET_FILE));
    trap.data = COMPLET_ANALYSES;
    trap.brand = path.join(FIX, 'marques/svg-piege/marque.json');
    const trapRun = await runDeck(writeDeck(trap, 'logo-piege'));
    const imgs = [...readHtml(trapRun.out).matchAll(/<img\b[^>]*>/g)].map(m => m[0]);
    const srcs = imgs.map(t => (t.match(/\bsrc="([^"]*)"/) || [])[1] || '');
    const decoded = srcs.filter(s => /^data:image\/svg\+xml;base64,/.test(s)).map(s => Buffer.from(s.split(',')[1], 'base64').toString('utf8'));
    check(trapRun.r.code === 0 && decoded.length > 0 && decoded.every(svg => !/<script|<svg:script|\son\w+\s*=|javascript:|foreignobject/i.test(svg) && svg.includes('<path')), 'logo piégé dans la page : data URI décodée sans <script, on*=, javascript:, <foreignObject, avec <path', `exit ${trapRun.r.code}, ${decoded.length} logo(s) : ${clip(decoded[0] || trapRun.r.out, 200)}`);
    check(imgs.length > 0 && srcs.every(s => /^data:image\/(svg\+xml|png);base64,/.test(s)), 'logo : toute image de la page est une data URI (jamais d\'URL distante)', srcs.map(s => clip(s, 50)).join(' | '));
    check(issues(trapRun.r.out).some(i => i.ruleId === 'BRAND_SVG_UNSAFE'), 'deck : l\'avertissement BRAND_SVG_UNSAFE remonte', clip(trapRun.r.out, 200));

    // Une erreur de marque bloque le diaporama.
    const badBrandDir = freshDir('marque-bloque');
    fs.writeFileSync(path.join(badBrandDir, 'marque.json'), JSON.stringify(Object.assign(baseBrand(), { logo: { light: 'absent.svg' } })));
    const blocked = await runDeck(writeDeck(mk(two([light(1)], [light(2)]), { brand: path.join(badBrandDir, 'marque.json') }), 'bloque'));
    check(blocked.r.code === 1 && blocked.r.out.includes('BRAND_LOGO_MISSING'), 'deck : une erreur de marque bloque le diaporama (exit 1)', `exit ${blocked.r.code} : ${clip(blocked.r.out, 150)}`);

    // La marque ne touche pas aux graphiques : couleurs extrêmes, specs identiques à la fixture sans marque.
    const extreme = freshDir('marque-extreme');
    fs.writeFileSync(path.join(extreme, 'marque.json'), JSON.stringify({ name: 'Extrême', isDark: false, colors: { primary: '#FF00FF', accent: '#00FFFF', text: '#000000', background: '#FFFF00' }, fonts: { heading: 'Impact', body: 'Impact' } }));
    const specsOf = async over => {
      const d = JSON.parse(readText(COMPLET_FILE));
      d.data = COMPLET_ANALYSES;
      d.theme = 'colorbrewer-accessible';
      Object.assign(d, over);
      if (over.brand === null) delete d.brand;
      const run = await runDeck(writeDeck(d, 'extreme'), { json: true });
      const r = readResolu(run.out);
      return { code: run.r.code, specs: r ? r.slides.map(s => s.specs) : null, out: run.r.out };
    };
    const noBrand = await specsOf({ brand: null });
    const withExtreme = await specsOf({ brand: path.join(extreme, 'marque.json') });
    const withClaire = await specsOf({ brand: path.join(FIX, 'marques/claire/marque.json') });
    check(noBrand.code === 0 && withExtreme.code === 0 && withClaire.code === 0 && same(noBrand.specs, withExtreme.specs) && same(noBrand.specs, withClaire.specs), 'marque aux couleurs extrêmes : specs de graphique identiques à celles sans marque', `${noBrand.code}/${withExtreme.code}/${withClaire.code} ${clip(withExtreme.out, 150)}`);
  });

  // Mutation : un texte écrit sans escapeHtml, ou une page de plus avec un <script> de plus.
  await section('§ Sécurité : la fixture piège compile, rien n\'est interprété', async () => {
    const trap = await runDeck(path.join(FIX, 'piege/deck.json'));
    const sane = await runDeck(path.join(FIX, 'piege/deck-sain.json'));
    check(trap.r.code === 0 && sane.r.code === 0, 'piege et sa jumelle saine compilent (exit 0)', `${clip(trap.r.out, 200)} / ${clip(sane.r.out, 150)}`);
    const html = readHtml(trap.out);
    const ref = readHtml(sane.out);
    check(html.length > 0 && !/<img src=x/i.test(html), 'aucun « <img src=x » dans la page', `${(html.match(/<img src=x/gi) || []).length} occurrence(s)`);
    const escapedTrap = /(?:&lt;|\\{1,2}u003c)img src=x onerror=alert\(1\)(?:&gt;|\\{1,2}u003e)/gi;
    const rest = html.replace(escapedTrap, '');
    const restRef = ref.replace(escapedTrap, '');
    // Référence : la page saine (le moteur de la page peut avoir ses propres « onerror= », jamais plus).
    const nOnerror = (rest.match(/onerror=/gi) || []).length;
    const nOnerrorRef = (restRef.match(/onerror=/gi) || []).length;
    check(html.length > 0 && ref.length > 0 && nOnerror === nOnerrorRef, 'aucun « onerror= » de plus que dans la page saine, hors texte échappé (&lt;…&gt; ou \\u003c…)', `${nOnerror} contre ${nOnerrorRef} : ${(rest.match(/.{20}onerror=.{10}/gi) || []).join(' | ')}`);
    const count = (s, re) => (s.match(re) || []).length;
    check(html.length > 0 && count(html, /<script\b/gi) === count(ref, /<script\b/gi) && count(html, /<\/script>/gi) === count(ref, /<\/script>/gi), 'même nombre de balises <script> et </script> qu\'une fixture saine', `piège : ${count(html, /<script\b/gi)}/${count(html, /<\/script>/gi)}, saine : ${count(ref, /<script\b/gi)}/${count(ref, /<\/script>/gi)}`);
    check(html.length > 0 && !html.includes('</script><img'), 'aucun « </script><img » brut');

    // Attributs : un guillemet dans un titre ne doit pas fermer l'attribut aria-label.
    const attr = JSON.parse(readText(path.join(FIX, 'piege/deck-sain.json')));
    attr.data = path.join(FIX, 'piege/analyses-sain');
    attr.brand = path.join(FIX, 'piege/marque-sain/marque.json');
    attr.title = '" onmouseover="alert(1)';
    attr.sections[0].slides[0].title = '" autofocus onfocus="alert(2)';
    attr.sections[0].title = '"><b id=pwn>';
    const a = await runDeck(writeDeck(attr, 'attr'));
    const ah = readHtml(a.out);
    check(a.r.code === 0 && ah.length > 0 && !ah.includes('" onmouseover="') && !ah.includes('" autofocus onfocus="') && !ah.includes('<b id=pwn>'), 'guillemets et balises dans les titres : attributs et balises non brisés', `exit ${a.r.code} ${clip(a.r.out, 150)}`);

    // Listes connues : jamais de chemin construit depuis la demande.
    /** @type {any[][]} */
    const guards = [
      ['theme en chemin', Object.assign(baseDeck(), { theme: '../../etc/passwd' })],
      ['style en chemin', Object.assign(baseDeck(), { style: '../../etc/passwd' })],
      ['template en chemin', mk(two([light(1, { template: '../../etc/passwd' })], [light(2)]))],
      ['gabarit en chemin', mk(two([light(1, { gabarit: '../_commun/chrome' })], [light(2)]))]
    ];
    const badGuard = [];
    for (const [name, deck] of guards) {
      const r = await cliInProc(['deck', writeDeck(deck, 'garde'), '-o', path.join(freshDir('o'), 'out'), '--no-check']);
      if (r.code !== 1 || /ENOENT|TypeError|\bat .*\.js:\d+/.test(r.out) || !/DECK_|inconnu/.test(r.out)) {
        badGuard.push(`${name} : exit ${r.code} ${clip(r.out, 100)}`);
      }
    }
    check(!badGuard.length, 'theme, style, template et gabarit hors liste : exit 1 propre, sans lecture de fichier ni trace', named(badGuard));
  });

  // Mutation : describe-deck oublie un champ, un gabarit, un seuil chiffré ou une règle dans --json, ou dépasse 80 lignes.
  await section('§ Contrat : describe-deck cite champs, gabarits, seuils et règles', () => {
    const r = cli(['describe-deck']);
    const lines = r.stdout.split('\n');
    check(r.code === 0 && !/Commande inconnue/.test(r.out), 'describe-deck : exit 0', `exit ${r.code} : ${clip(r.out, 120)}`);
    check(r.code === 0 && lines.filter(l => l.trim()).length < 80, 'describe-deck : moins de 80 lignes', `${lines.length} lignes`);
    const has = id => new RegExp(`(?<![\\w-])${id.replace(/[-]/g, '\\-')}(?![\\w-])`).test(r.stdout);
    const names = F => (Array.isArray(F) ? F.map(x => (typeof x === 'string' ? x : x && (x.name || x.field))) : F ? Object.keys(F) : []);
    const fields = VD ? [...names(VD.DECK_FIELDS), ...names(VD.SLIDE_FIELDS)] : [];
    const missingFields = fields.filter(f => !has(f));
    check(fields.length > 0 && !missingFields.length, `describe-deck cite chaque champ de DECK_FIELDS et SLIDE_FIELDS (${fields.length})`, named(missingFields) || 'validate-deck.js absent');
    const disk = gabaritsOnDisk();
    check(same(disk, SPEC_GABARITS), `gabarits/*/gabarit.json : les ${SPEC_GABARITS.length} gabarits`, `sur disque : ${disk.join(', ') || 'aucun'}`);
    const missingGab = disk.filter(g => !has(g));
    check(disk.length > 0 && !missingGab.length, 'describe-deck cite chaque gabarit de gabarits/*/gabarit.json', named(missingGab) || 'aucun gabarit sur disque');
    const limLine = lines.find(l => /^Limites : /.test(l)) || '';
    const expectedLimits = [/titre ≤90/, /comment ≤30/, /action ≤15/, /key ≤3/, /≤5 preuves\/section/, /≤2 lourdes/, />7 cat/, />3 séries/, /measure.*analyses:\[a,b\]/, /--json/];
    const missingLim = expectedLimits.filter(re => !re.test(limLine)).map(re => String(re));
    check(limLine.length > 0 && !missingLim.length && !/DECK_SCHEMA/.test(r.stdout), 'describe-deck texte : seuils chiffrés actionnables sans liste brute des 38 IDs', missingLim.length ? named(missingLim) : clip(limLine, 200));
    const j = cli(['describe-deck', '--json']);
    let parsed = null;
    try {
      parsed = JSON.parse(j.stdout);
    } catch {
      /* hors JSON */
    }
    const rules = VD && Array.isArray(VD.RULES) ? VD.RULES.map(x => x.ruleId) : [];
    const jsonRules = parsed && Array.isArray(parsed.rules) ? parsed.rules.map(x => x.ruleId) : [];
    const missingRules = rules.filter(id => !jsonRules.includes(id));
    check(j.code === 0 && parsed !== null && rules.length > 0 && !missingRules.length, `describe-deck --json : JSON valide qui porte les ${rules.length} entrées de RULES`, missingRules.length ? named(missingRules) : `exit ${j.code} : ${clip(j.out, 120)}`);
    // Présentation sans parties (docs/specs/diaporama-une-seule-section.md) : l'agent doit lire
    // qu'une seule section suffit, sinon il renonce à deck. Le fait annoncé est prouvé par
    // « § Structure » (une seule section : pas d'intercalaire).
    const diapo = lines.find(l => /^Diaporama : /.test(l)) || '';
    check(/sections\* \(\[\{ title\*, slides\* \}\] ; une seule : aucun intercalaire\)/.test(diapo), 'describe-deck : sections* précise « une seule : aucun intercalaire »', clip(diapo.slice(diapo.indexOf('sections')), 100));
    const secRole = parsed && Array.isArray(parsed.deckFields) ? (parsed.deckFields.find(f => f.name === 'sections') || {}).role : null;
    check(typeof secRole === 'string' && /une seule section : aucun intercalaire ni sommaire/.test(secRole), 'describe-deck --json : le rôle de sections dit la même chose', `rôle : ${JSON.stringify(secRole)}`);
  });

  // Mutation : un Chrome qui ne démarre pas (bac à sable, droits) est pris pour une page cassée :
  // deck sort en 1 et n'écrit rien, alors que la page n'a pas pu être vérifiée (spec § 10).
  await section('§ Commande : Chrome qui ne démarre pas → rendu non vérifié, diaporama écrit', () => {
    const fakeDir = fs.mkdtempSync(path.join(tmp, 'faux-chrome-'));
    const fake = path.join(fakeDir, 'chrome');
    fs.writeFileSync(fake, '#!/bin/sh\necho "sandbox: operation not permitted" >&2\nexit 21\n');
    fs.chmodSync(fake, 0o755);
    const out = path.join(fakeDir, 'sortie');
    const r = cli(['deck', COMPLET_FILE, '-o', out], { env: Object.assign({}, process.env, { CHROME_PATH: fake }) });
    const html = (() => {
      try {
        return fs.readFileSync(path.join(out, 'index.html'), 'utf8');
      } catch {
        return '';
      }
    })();
    check(r.code === 0, 'Chrome qui sort en 21 au lancement : deck sort en 0', `exit ${r.code} : ${clip(r.out)}`);
    check(/^rendu : non vérifié \(.*\)$/m.test(r.stdout), 'ligne « rendu : non vérifié (…) »', clip(r.stdout.split('\n').filter(l => /^rendu/.test(l)).join('|') || r.out));
    check(/data-kc-deck/.test(html), 'le diaporama est écrit dans la sortie (page de diaporama lisible)', `${html.length} caractères lus`);
  });

  // Mutation : data-kc-page ne compte pas les graphiques, ou le moteur ne signale plus l'absence d'un statut.
  await section('§ Rendu : data-kc-page et statuts de rendu de la page complet', () => {
    const j = completJson.json;
    const charts = j && j.slides ? j.slides.reduce((a, s) => a + s.templates.length, 0) : 0;
    const page = [...completHtml.matchAll(/\bdata-kc-page="(\d+)"/g)].map(m => Number(m[1]));
    check(charts > 0 && page.length === 1 && page[0] === charts, 'data-kc-page porte le nombre total de graphiques (somme des templates de --json)', `data-kc-page : ${JSON.stringify(page)}, graphiques : ${charts}`);
    const dom = n => completHtml + Array.from({ length: n }, () => '<div data-kc-render="ok"></div>').join('');
    const full = parseRenderStatus(dom(charts));
    check(charts > 0 && full.status === 'ok' && full.charts === charts, 'DOM de complet avec un data-kc-render par graphique : status ok', JSON.stringify(full));
    const missing = parseRenderStatus(dom(charts - 1));
    check(charts > 0 && missing.status === 'error', 'DOM de complet privé d\'un data-kc-render : status error', JSON.stringify(missing));
    const none = parseRenderStatus(dom(0));
    check(completHtml.length > 0 && charts > 0 && none.status === 'error','DOM de complet sans aucun data-kc-render : status error', JSON.stringify(none));
  });

  // ============================================================================================
  // Styles de diaporama (spec docs/specs/diaporama-styles.md, décision 0007)
  // ============================================================================================
  const brandClaire = path.join(FIX, 'marques/claire/marque.json');
  const brandSombre = path.join(FIX, 'marques/sombre/marque.json');
  const hexUp = s => String(s).trim().toUpperCase();
  const noQuote = s => String(s).replace(/["']/g, '').trim();
  /** Octets d'un faux WOFF2 (signature réelle, contenu quelconque et déterministe). */
  const woff2Bytes = (size, fill = 3) => Buffer.concat([Buffer.from('wOF2'), Buffer.alloc(size - 4, fill)]);
  /** Copie d'une marque de fixture dans un dossier temporaire, avec champs ajoutés (et fichiers). */
  const brandCopy = (kind, patch, files = {}) => {
    const dir = freshDir('marque-style');
    fs.cpSync(path.join(FIX, 'marques', kind), dir, { recursive: true });
    const file = path.join(dir, 'marque.json');
    fs.writeFileSync(file, JSON.stringify(Object.assign(readJson(file), patch), null, 2));
    Object.entries(files).forEach(([rel, bytes]) => {
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      fs.writeFileSync(path.join(dir, rel), bytes);
    });
    return file;
  };
  /** Le diaporama complet, avec les champs donnés (data en chemin absolu, marque facultative). */
  const completWith = (over, label) => {
    const d = Object.assign(readJson(COMPLET_FILE), { data: COMPLET_ANALYSES, brand: undefined }, over);
    Object.keys(d).forEach(k => d[k] === undefined && delete d[k]);
    return writeDeck(d, label);
  };
  const styleCss = html => [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n');
  /** @font-face de la page : famille, graisse, adresses des sources. */
  const fontFaces = html =>
    [...styleCss(html).matchAll(/@font-face\s*\{([^}]*)\}/g)].map(m => {
      const fam = /font-family\s*:\s*([^;]+)/.exec(m[1]);
      const weight = /font-weight\s*:\s*([^;]+)/.exec(m[1]);
      return { family: fam ? noQuote(fam[1]) : '', weight: weight ? weight[1].trim() : '', urls: [...m[1].matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)].map(x => x[1]) };
    });
  /** Valeurs de --ds-<nom> écrites dans la page (attribut style de la racine ou règle CSS). */
  const dsValues = (html, name) => [...html.matchAll(new RegExp(`--ds-${name}\\s*:\\s*([^;"}]+)`, 'g'))].map(m => m[1].trim());
  const styleJsonOf = id => readJson(path.join(STYLES_DIR, id, 'style.json'));
  const rootTag = html => (/<[a-z]+\b[^>]*\bdata-kc-deck\b[^>]*>/.exec(html) || [''])[0];

  // Mutation : le style ne suit pas la priorité deck > marque > défaut du thème, ou n'est écrit
  // que dans un des quatre endroits (deck-resolu.json, --json, première ligne, data-kc-style).
  await section('§ Styles : priorité deck, marque, défaut clair, défaut sombre ; style écrit partout', async () => {
    const marqueInstitutionnel = brandCopy('claire', { style: 'institutionnel' });
    const marqueEditorial = brandCopy('claire', { style: 'editorial' });
    /** @type {any[][]} nom, champs du deck, style attendu, thème attendu */
    const combos = [
      ['sans marque ni style, thème clair par défaut : editorial', {}, 'editorial', 'colorbrewer-accessible'],
      ['sans marque, thème clair explicite : editorial', { theme: 'tufte-minimalist-executive' }, 'editorial', 'tufte-minimalist-executive'],
      ['sans marque, thème sombre : projection', { theme: 'nord-cognitive-dark' }, 'projection', 'nord-cognitive-dark'],
      ['marque claire sans style : editorial', { brand: brandClaire }, 'editorial', 'colorbrewer-accessible'],
      ['marque sombre sans style : projection', { brand: brandSombre }, 'projection', 'nord-cognitive-dark'],
      ['deck institutionnel sans marque', { style: 'institutionnel' }, 'institutionnel', 'colorbrewer-accessible'],
      ['deck projection sans marque ni theme : le thème sombre est choisi', { style: 'projection' }, 'projection', 'nord-cognitive-dark'],
      ['marque claire de style institutionnel, deck sans style : la marque gagne sur le défaut', { brand: marqueInstitutionnel }, 'institutionnel', 'colorbrewer-accessible'],
      ['marque institutionnel, deck editorial : le deck gagne', { brand: marqueInstitutionnel, style: 'editorial' }, 'editorial', 'colorbrewer-accessible'],
      ['marque editorial, deck institutionnel : le deck gagne', { brand: marqueEditorial, style: 'institutionnel' }, 'institutionnel', 'colorbrewer-accessible'],
      ['deck suisse avec editorial-warm-paper', { style: 'suisse', theme: 'editorial-warm-paper' }, 'suisse', 'editorial-warm-paper'],
      ['deck lisible avec editorial-warm-paper', { style: 'lisible', theme: 'editorial-warm-paper' }, 'lisible', 'editorial-warm-paper'],
      ['deck observatoire avec obsidian-okabe-dark', { style: 'observatoire', theme: 'obsidian-okabe-dark' }, 'observatoire', 'obsidian-okabe-dark'],
      ['deck observatoire sans marque ni theme : thème sombre par défaut', { style: 'observatoire' }, 'observatoire', 'nord-cognitive-dark'],
      ['marque sombre avec observatoire et obsidian-okabe-dark', { brand: brandSombre, style: 'observatoire', theme: 'obsidian-okabe-dark' }, 'observatoire', 'obsidian-okabe-dark']
    ];
    const bad = { code: [], json: [], resolu: [], line: [], attr: [], theme: [] };
    for (const [name, over, style, theme] of combos) {
      const deckFile = completWith(over, 'style');
      const run = await runDeck(deckFile, { json: true });
      if (run.r.code !== 0) { bad.code.push(`${name} : exit ${run.r.code} ${clip(run.r.out, 120)}`); continue; }
      const resolu = readResolu(run.out);
      const text = (await runDeck(deckFile)).r.stdout.split('\n')[0];
      if (!run.json || run.json.style !== style) bad.json.push(`${name} : --json.style = ${run.json && run.json.style}`);
      if (!resolu || resolu.style !== style) bad.resolu.push(`${name} : deck-resolu.style = ${resolu && resolu.style}`);
      if (!new RegExp(`^diaporama : .*index\\.html \\(\\d+ diapositives, \\d+ graphiques, style ${style}\\)$`).test(text)) bad.line.push(`${name} : « ${clip(text, 160)} »`);
      const tag = rootTag(readHtml(run.out));
      const attrs = [...tag.matchAll(/\bdata-kc-style="([^"]*)"/g)].map(m => m[1]);
      if (!(attrs.length === 1 && attrs[0] === style)) bad.attr.push(`${name} : data-kc-style = ${JSON.stringify(attrs)} sur ${clip(tag, 80)}`);
      if (!resolu || resolu.theme !== theme) bad.theme.push(`${name} : thème ${resolu && resolu.theme} au lieu de ${theme}`);
    }
    check(!bad.code.length, `${combos.length} combinaisons : chacune compile (exit 0)`, named(bad.code));
    check(!bad.theme.length && !bad.code.length, 'le thème reste choisi comme en phase 1 ; sans theme ni marque, un style sombre choisit nord-cognitive-dark', named(bad.theme));
    check(!bad.json.length && !bad.code.length, '--json : style égal au style retenu (priorité deck, marque, défaut)', named(bad.json));
    check(!bad.resolu.length && !bad.code.length, 'deck-resolu.json : style égal au style retenu', named(bad.resolu));
    check(!bad.line.length && !bad.code.length, 'première ligne : « diaporama : …/index.html (N diapositives, M graphiques, style <id>) »', named(bad.line));
    check(!bad.attr.length && !bad.code.length, 'la racine .kc-deck porte un seul data-kc-style égal au style retenu', named(bad.attr));
  });

  // Mutation : un style de mode contraire est accepté sans bruit, la liste des styles manque au message,
  // ou le style de la marque n'est pas vérifié par deck.
  await section('§ Styles : messages des règles de style (deck et brand check)', async () => {
    const unknown = await runDeck(completWith({ style: 'neon' }, 'style-inconnu'));
    const rule = issues(unknown.r.out).find(i => i.ruleId === 'DECK_STYLE_UNKNOWN');
    check(unknown.r.code === 1 && !!rule && STYLE_IDS.every(id => rule.line.includes(id)), `DECK_STYLE_UNKNOWN : exit 1, message qui liste les ${STYLE_IDS.length} styles`, clip(unknown.r.out, 240));
    const mism = await runDeck(completWith({ style: 'projection', theme: 'colorbrewer-accessible' }, 'style-mode'));
    const m = issues(mism.r.out).find(i => i.ruleId === 'DECK_STYLE_THEME_MISMATCH');
    const lightIds = STYLE_IDS.filter(id => STYLE_MODE[id] === 'clair');
    check(mism.r.code === 1 && !!m && lightIds.every(id => m.line.includes(id)) && /colorbrewer-accessible/.test(m.line), 'DECK_STYLE_THEME_MISMATCH : cite les styles clairs et le thème en cause', clip(mism.r.out, 300));
    const badBrand = brandCopy('claire', { style: 'projection' });
    const viaDeck = await runDeck(completWith({ brand: badBrand }, 'marque-style'));
    check(viaDeck.r.code === 1 && issues(viaDeck.r.out).some(i => i.ruleId === 'BRAND_STYLE'), 'deck avec une marque claire de style projection : exit 1, BRAND_STYLE cité', clip(viaDeck.r.out, 240));
    const viaBrand = await cliInProc(['brand', 'check', badBrand]);
    const b = issues(viaBrand.out).find(i => i.ruleId === 'BRAND_STYLE');
    check(viaBrand.code === 1 && !!b && b.severity === 'erreur', 'brand check : BRAND_STYLE (erreur) sur le style de mode contraire', clip(viaBrand.out, 240));
    const unknownBrand = await cliInProc(['brand', 'check', brandCopy('claire', { style: 'neon' })]);
    const u = issues(unknownBrand.out).find(i => i.ruleId === 'BRAND_STYLE');
    check(unknownBrand.code === 1 && !!u && STYLE_IDS.every(id => u.line.includes(id)), 'brand check : style inconnu, message qui liste les styles', clip(unknownBrand.out, 240));
    const asJson = await cliInProc(['brand', 'check', badBrand, '--json']);
    check(asJson.code === 1 && asJson.stdout.includes('BRAND_STYLE'), 'brand check --json : BRAND_STYLE présent', clip(asJson.out, 200));
  });

  // Mutation : un style.json incomplet, une police absente ou lourde ou d'un autre format, une zone
  // en moins, une couleur écrite en dur dans style.css, chartZones qui subsiste, POLICES.md absent.
  await section('§ Styles : catalogue (style.json complet, polices WOFF2 de 300 ko au plus, aucune couleur en dur)', () => {
    const onDisk = fs.existsSync(STYLES_DIR) ? fs.readdirSync(STYLES_DIR, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name).sort() : [];
    check(same(onDisk, [...STYLE_IDS].sort()), `gabarits/_styles/ contient exactement un dossier par style : ${STYLE_IDS.join(', ')}`, `sur disque : ${onDisk.join(', ') || 'aucun'}`);
    const DEFAULT_FONTS = {
      editorial: ['Newsreader', 'IBM Plex Sans'],
      institutionnel: ['Hanken Grotesk', 'Hanken Grotesk'],
      lisible: ['Atkinson Hyperlegible Next', 'Atkinson Hyperlegible Next'],
      observatoire: ['Space Grotesk', 'Inter'],
      projection: ['Barlow Semi Condensed', 'Barlow'],
      suisse: ['Instrument Sans', 'IBM Plex Sans']
    };
    const charts = {};
    PROOF_GABARITS.forEach(g => {
      const j = readJson(path.join(GABARITS_DIR, g, 'gabarit.json'));
      charts[g] = j ? j.charts : undefined;
    });
    const bad = { json: [], fonts: [], zones: [], css: [] };
    STYLE_IDS.forEach(id => {
      const dir = path.join(STYLES_DIR, id);
      const s = styleJsonOf(id);
      if (!s) {
        bad.json.push(`${id} : style.json absent ou illisible`);
        bad.fonts.push(`${id} : style.json absent`);
        bad.zones.push(`${id} : style.json absent`);
      } else {
        const str = v => typeof v === 'string' && v.trim() !== '';
        if (s.id !== id) bad.json.push(`${id} : id = ${JSON.stringify(s.id)}`);
        if (!str(s.name)) bad.json.push(`${id} : name absent`);
        if (!str(s.usage)) bad.json.push(`${id} : usage absent`);
        if (s.mode !== STYLE_MODE[id]) bad.json.push(`${id} : mode = ${JSON.stringify(s.mode)} au lieu de ${STYLE_MODE[id]}`);
        if (s.solid !== undefined && !(s.solid === 'accent' || /^#[0-9A-Fa-f]{6}$/.test(String(s.solid)))) bad.json.push(`${id} : solid = ${JSON.stringify(s.solid)}`);
        if (id === 'lisible' && s.minContrast !== 7) bad.json.push(`lisible : minContrast = ${JSON.stringify(s.minContrast)} au lieu de 7`);
        const f = s.fonts || {};
        ['heading', 'body'].forEach((role, i) => {
          if (!f[role] || !str(f[role].family) || !str(f[role].fallback)) bad.json.push(`${id} : fonts.${role} sans family ou fallback`);
          else if (f[role].family !== DEFAULT_FONTS[id][i]) bad.json.push(`${id} : fonts.${role}.family = ${f[role].family} au lieu de ${DEFAULT_FONTS[id][i]}`);
        });
        const files = Array.isArray(f.files) ? f.files : [];
        if (!files.length) bad.fonts.push(`${id} : fonts.files vide`);
        ['heading', 'body'].forEach(role => {
          if (f[role] && !files.some(x => x.family === f[role].family)) bad.fonts.push(`${id} : aucune police de fichier pour ${role} (${f[role].family})`);
        });
        let total = 0;
        files.forEach(x => {
          if (!x || !str(x.family) || !str(x.file) || x.weight === undefined) return bad.fonts.push(`${id} : entrée de fonts.files incomplète ${JSON.stringify(x)}`);
          const bytes = readFileSafe(path.join(dir, x.file));
          total += bytes.length;
          if (!/^polices\/[^/]+\.woff2$/.test(x.file)) bad.fonts.push(`${id} : ${x.file} hors de polices/*.woff2`);
          if (!bytes.length) bad.fonts.push(`${id} : ${x.file} introuvable ou vide`);
          else if (bytes.subarray(0, 4).toString('latin1') !== 'wOF2') bad.fonts.push(`${id} : ${x.file} n'est pas un WOFF2 (signature ${JSON.stringify(bytes.subarray(0, 4).toString('latin1'))})`);
        });
        // « 300 ko au plus par diaporama » (§ 4) : un diaporama n'embarque qu'un style, donc la somme des fichiers du style.
        if (total > 300 * 1024) bad.fonts.push(`${id} : ${Math.round(total / 1024)} ko de polices (300 ko au plus)`);
        const zones = s.zones || {};
        PROOF_GABARITS.forEach(g => {
          const z = zones[g];
          const expectedZones = Array.isArray(charts[g]) ? 1 : charts[g];
          if (!Array.isArray(z) || z.length === 0) return bad.zones.push(`${id} : zones.${g} absentes`);
          if (z.length !== expectedZones) bad.zones.push(`${id} : zones.${g} compte ${z.length} zone(s), attendu ${expectedZones}`);
          z.forEach((r, i) => {
            const ok = r && ['x', 'y', 'w', 'h'].every(k => Number.isFinite(r[k])) && r.w > 0 && r.h > 0 && r.x >= 0 && r.y >= 0 && r.x + r.w <= 1920 && r.y + r.h <= 1080;
            if (!ok) bad.zones.push(`${id} : zones.${g}[${i}] = ${JSON.stringify(r)} (x, y, w, h dans 1920×1080)`);
          });
        });
      }
      // Aucune couleur en dur : après retrait des commentaires, ni #hex, ni rgb(, ni hsl( dans une valeur.
      const css = readText(path.join(dir, 'style.css')).replace(/\/\*[\s\S]*?\*\//g, '');
      if (!css.trim()) bad.css.push(`${id} : style.css absent ou vide`);
      else {
        const hard = [...css.matchAll(/:[^;{}]*?(#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b|\brgba?\(|\bhsla?\()/g)].map(m => m[1]);
        if (hard.length) bad.css.push(`${id} : ${[...new Set(hard)].join(' ')}`);
      }
    });
    check(!bad.json.length, 'style.json de chaque style : id, name, usage, mode, solid, minContrast, polices par défaut de la spec', named(bad.json));
    check(!bad.fonts.length, 'polices de chaque style : fichiers présents, WOFF2 (signature wOF2), 300 ko au plus par style', named(bad.fonts));
    check(!bad.zones.length, `zones de chaque style : les ${PROOF_GABARITS.length} gabarits de preuve, nombre de zones cohérent, x y w h dans 1920×1080`, named(bad.zones));
    check(!bad.css.length, 'style.css de chaque style : aucune couleur en dur (ni #hex, ni rgb(, ni hsl( hors commentaires)', named(bad.css));
    const withZones = gabaritsOnDisk().filter(g => 'chartZones' in (readJson(path.join(GABARITS_DIR, g, 'gabarit.json')) || {}));
    check(gabaritsOnDisk().length === SPEC_GABARITS.length && !withZones.length, 'chartZones disparaît de chaque gabarit.json (les zones viennent des styles)', named(withZones));
    const polices = readText(path.join(STYLES_DIR, 'POLICES.md'));
    const families = [...new Set(STYLE_IDS.flatMap(id => ((styleJsonOf(id) || { fonts: { files: [] } }).fonts.files || []).map(x => x.family)))];
    const missingFam = families.filter(f => !polices.includes(f));
    check(polices.trim() !== '' && families.length > 0 && !missingFam.length && /OFL|Open Font License/.test(polices), 'gabarits/_styles/POLICES.md : chaque famille embarquée, sa licence (OFL)', polices ? named(missingFam) || 'licence OFL absente' : 'POLICES.md absent');
  });

  // Mutation : les polices du style ne sont pas intégrées en base64 (ou sont demandées à Google), la
  // pile ne met pas la police de la marque devant celle du style, une variable --ds-* se trompe de source,
  // ou minContrast: 7 sur lisible n'atteint pas WCAG AAA 7:1.
  await section('§ Styles : page (@font-face intégrées, pile de polices, variables --ds-*, AAA lisible)', async () => {
    /** @type {any[][]} style, marque, thème optionnel */
    const variants = [
      ['editorial', 'claire', undefined],
      ['editorial', null, undefined],
      ['institutionnel', 'claire', undefined],
      ['institutionnel', null, undefined],
      ['suisse', 'claire', 'editorial-warm-paper'],
      ['suisse', null, 'editorial-warm-paper'],
      ['lisible', 'claire', 'editorial-warm-paper'],
      ['lisible', null, undefined],
      ['observatoire', 'sombre', 'obsidian-okabe-dark'],
      ['observatoire', null, 'obsidian-okabe-dark'],
      ['projection', 'sombre', undefined],
      ['projection', null, undefined]
    ];
    const bad = { run: [], faces: [], weight: [], stack: [], vars: [], aaa: [] };
    const fix = (c, bg) => (getContrastRatio(c, bg) >= 4.5 ? c : BRAND && BRAND.suggestContrastVariant ? BRAND.suggestContrastVariant(c, bg) : '#??????');
    /** @type {Array<[string, string, any]>} */
    const pages = [];
    for (const [id, kind, theme] of variants) {
      const name = `${id} ${kind ? 'avec marque ' + kind : 'sans marque'}${theme ? ` (${theme})` : ''}`;
      const run = await runDeck(completWith({ style: id, theme, brand: kind ? path.join(FIX, 'marques', kind, 'marque.json') : undefined }, 'page-style'), { args: ['--offline'] });
      if (run.r.code !== 0) { bad.run.push(`${name} : exit ${run.r.code} ${clip(run.r.out, 100)}`); continue; }
      pages.push([name, readHtml(run.out), { id, kind, resolu: readResolu(run.out) }]);
    }
    // Sans --offline : les polices du style restent intégrées, aucune adresse de police dans les règles.
    pages.push(['editorial avec marque claire, sans --offline', completHtml, { id: 'editorial', kind: 'claire', resolu: completResolu }]);
    pages.forEach(([name, html, v]) => {
      const s = styleJsonOf(v.id);
      if (!s) {
        ['faces', 'weight', 'stack', 'vars'].forEach(k => bad[k].push(`${name} : style.json absent, rien à comparer`));
        return;
      }
      const css = styleCss(html);
      const faces = fontFaces(html);
      const brand = v.kind ? readJson(path.join(FIX, 'marques', v.kind, 'marque.json')) : null;
      // @font-face : une par police de fichier du style, source data:font/woff2;base64 égale au fichier du dépôt.
      s.fonts.files.forEach(x => {
        const bytes = readFileSafe(path.join(STYLES_DIR, v.id, x.file));
        const face = faces.find(f => f.family === x.family && f.urls.some(u => u === `data:font/woff2;base64,${bytes.toString('base64')}`));
        if (!face || !bytes.length) bad.faces.push(`${name} : @font-face « ${x.family} » en data:font/woff2;base64 absente ou différente du fichier`);
      });
      const remoteFace = faces.flatMap(f => f.urls).filter(u => !/^data:/.test(u));
      if (remoteFace.length) bad.faces.push(`${name} : source de police distante ${remoteFace[0]}`);
      if (/fonts\.(googleapis|gstatic)\.com/.test(css)) bad.faces.push(`${name} : adresse fonts.googleapis.com ou fonts.gstatic.com dans les règles`);
      if (!faces.length) bad.faces.push(`${name} : aucune @font-face dans la page`);
      if (brand && !s.fonts.files.length) bad.faces.push(`${name} : style sans fichiers`);
      if (v.kind === 'claire' && v.id === 'editorial' && faces.some(f => f.family === brand.fonts.heading)) bad.faces.push(`${name} : @font-face « ${brand.fonts.heading} » alors que la marque n'a pas de fonts.files`);
      const embedded = faces.flatMap(f => f.urls).filter(u => /^data:font\/woff2;base64,/.test(u)).reduce((a, u) => a + Buffer.from(u.replace(/^data:[^,]*,/, ''), 'base64').length, 0);
      if (!(embedded > 0 && embedded <= 300 * 1024)) bad.weight.push(`${name} : ${Math.round(embedded / 1024)} ko de polices intégrées (de 1 à 300 ko)`);

      // Pile : « <marque>", "<style>", <repli> » ; sans marque, la police du style en premier.
      const stacks = [...css.matchAll(/(?:font-family|--[\w-]*font[\w-]*)\s*:\s*([^;}]+)/g)].map(m => m[1].split(',').map(noQuote));
      const has = (first, second) => stacks.some(l => l[0] === first && (second === undefined || l[1] === second));
      ['heading', 'body'].forEach(role => {
        const styleFam = s.fonts[role].family;
        if (brand) {
          if (!has(brand.fonts[role], styleFam)) bad.stack.push(`${name} : aucune pile « ${brand.fonts[role]}, ${styleFam}, … » pour ${role}`);
        } else if (!has(styleFam)) bad.stack.push(`${name} : aucune pile qui commence par ${styleFam} pour ${role}`);
      });
      if (!brand && stacks.some(l => l.includes('Montserrat'))) bad.stack.push(`${name} : Montserrat (marque) dans la pile sans marque`);

      // Variables --ds-* : valeurs attendues calculées depuis le thème et la marque.
      const theme = themeTokens.THEMES[(v.resolu || {}).theme];
      if (!theme) return bad.vars.push(`${name} : thème de deck-resolu.json inconnu`);
      const C = brand && brand.colors;
      const paper = brand ? C.background : theme.bg;
      const ink = brand ? C.text : theme.textPrimary;
      const accent = brand ? C.accent || C.primary : theme.emphasis.focal;
      const title = brand ? (getContrastRatio(C.primary, theme.bg) >= 4.5 ? C.primary : C.text) : theme.textPrimary;
      const solid = brand ? C.primary : s.solid === 'accent' ? accent : s.solid;
      const minC = typeof s.minContrast === 'number' ? s.minContrast : 4.5;
      const panelHex = (dsValues(html, 'panel')[0] || '').toUpperCase();
      if (minC > 4.5) {
        // Style WCAG AAA (lisible, minContrast: 7) : chaque couleur de texte calculée atteint >= 7:1.
        /** @type {Array<[string, string]>} */
        const pairs = [
          ['ink', paper],
          ['ink-soft', paper],
          ['accent-text', paper],
          ['title', theme.bg],
          ['proof-muted', theme.bg],
          ['panel-ink', panelHex],
          ['panel-muted', panelHex],
          ['panel-title', panelHex]
        ];
        pairs.forEach(([k, bg]) => {
          const val = (dsValues(html, k)[0] || '').toUpperCase();
          const ratio = val && bg ? getContrastRatio(val, bg) : 0;
          if (ratio < minC) bad.aaa.push(`${name} : --ds-${k} (${val}) sur ${bg} = ${ratio.toFixed(2)}:1 (< ${minC}:1)`);
        });
      } else {
        const want = { paper, ink, title, accent, 'accent-text': fix(brand ? C.primary : accent, paper) };
        if (solid) {
          want.solid = solid;
          want['on-solid'] = getContrastRatio('#FFFFFF', solid) >= 4.5 ? '#FFFFFF' : '#000000';
        }
        Object.entries(want).forEach(([k, w]) => {
          const got = [...new Set(dsValues(html, k).map(hexUp))];
          if (!(got.length === 1 && got[0] === hexUp(w))) bad.vars.push(`${name} : --ds-${k} = ${got.join('/') || 'absente'} au lieu de ${hexUp(w)}`);
        });
      }
      // --ds-panel : fond du thème teinté à 6 % de son encre, à 1 près par canal (arrondi libre).
      const mix = [1, 3, 5].map(i => {
        const a = parseInt(theme.bg.slice(i, i + 2), 16);
        const b = parseInt(theme.textPrimary.slice(i, i + 2), 16);
        return a * 0.94 + b * 0.06;
      });
      const panel = dsValues(html, 'panel').map(hexUp);
      const near = panel.length > 0 && panel.every(p => /^#[0-9A-F]{6}$/.test(p) && [1, 3, 5].every((i, k) => Math.abs(parseInt(p.slice(i, i + 2), 16) - mix[k]) <= 1));
      if (!near) bad.vars.push(`${name} : --ds-panel = ${panel.join('/') || 'absente'} (attendu le fond du thème à 94 % et son encre à 6 %, soit ${mix.map(Math.round).join(',')})`);
    });
    check(!bad.run.length, `${variants.length} pages compilées en --offline (6 styles, avec et sans marque, nouveaux thèmes inclus)`, named(bad.run));
    check(!bad.faces.length, 'chaque page intègre les @font-face du style en data:font/woff2;base64 (identiques aux fichiers du dépôt), sans adresse de police distante, avec ou sans --offline', named(bad.faces));
    check(!bad.weight.length, 'polices intégrées : de 1 à 300 ko par diaporama', named(bad.weight));
    check(!bad.stack.length, 'pile de polices : marque puis style (titre et texte) ; sans marque, la police du style', named(bad.stack));
    check(!bad.vars.length, 'variables --ds-* : paper, ink, title, accent, accent-text, solid, on-solid et panel, valeurs exactes du § 3', named(bad.vars));
    check(!bad.aaa.length, 'style lisible (minContrast: 7) : toutes les variables de texte atteignent WCAG AAA (>= 7:1)', named(bad.aaa));
  });

  // Mutation : fonts.files d'une marque ignoré (police jamais intégrée), ou intégré sans la graisse demandée.
  await section('§ Styles : fonts.files d\'une marque intégré en @font-face', async () => {
    const bytes = woff2Bytes(3000, 9);
    const brand = brandCopy('claire', { fonts: { heading: 'Montserrat', body: 'Inter', files: [{ family: 'Montserrat', file: 'polices/Montserrat-Bold.woff2', weight: 700 }] } }, { 'polices/Montserrat-Bold.woff2': bytes });
    const run = await runDeck(completWith({ brand }, 'marque-police'), { args: ['--offline'] });
    check(run.r.code === 0, 'marque avec fonts.files : exit 0 (la police est un WOFF2 présent)', clip(run.r.out, 200));
    const faces = fontFaces(readHtml(run.out)).filter(f => f.family === 'Montserrat');
    check(faces.length === 1 && faces[0].urls.length === 1 && faces[0].urls[0] === `data:font/woff2;base64,${bytes.toString('base64')}` && faces[0].weight === '700', '@font-face « Montserrat » graisse 700, source = le fichier de la marque en base64', clip(JSON.stringify(faces.map(f => [f.family, f.weight, f.urls.map(u => u.slice(0, 30))])), 200));
  });

  // Mutation : describe-deck oublie les styles, les cite sans leur mode, ou dépasse 80 lignes.
  await section('§ Styles : describe-deck cite les styles', async () => {
    const r = await cliInProc(['describe-deck']);
    const lines = r.stdout.split('\n').filter(l => l.trim());
    const wantStylesLine = 'Styles : editorial, institutionnel, lisible, suisse (clairs) ; observatoire, projection (sombres)';
    check(r.code === 0 && lines.includes(wantStylesLine), `describe-deck : la ligne « ${wantStylesLine} »`, clip(lines.filter(l => /^Styles/.test(l)).join('|') || 'absente'));
    check(r.code === 0 && lines.length < 80 && lines.some(l => /^Styles/.test(l)), 'describe-deck : moins de 80 lignes, styles compris', `${lines.length} lignes`);
    const j = await cliInProc(['describe-deck', '--json']);
    let parsed = null;
    try {
      parsed = JSON.parse(j.stdout);
    } catch {
      /* hors JSON */
    }
    const ids = parsed && parsed.styles ? (Array.isArray(parsed.styles) ? parsed.styles.map(x => (typeof x === 'string' ? x : x && x.id)) : Object.keys(parsed.styles)) : [];
    const gabIds = parsed && Array.isArray(parsed.gabarits) ? parsed.gabarits.map(x => x && x.id) : [];
    check(!!parsed && same([...ids].sort(), [...STYLE_IDS].sort()), `describe-deck --json : styles porte les ${STYLE_IDS.length} ids`, clip(JSON.stringify(parsed && parsed.styles)));
    check(!!parsed && same([...gabIds].sort(), [...SPEC_GABARITS].sort()), `describe-deck --json : gabarits porte les ${SPEC_GABARITS.length} ids`, clip(JSON.stringify(gabIds)));
  });

  // Mutation : la densité n'est pas classée (attribut absent ou hors 1 à 3), ou ne suit pas la longueur des textes.
  await section('§ Styles : densité des diapositives (data-kc-density 1 à 3)', async () => {
    const longRun = await runDeck(completWith({ style: 'editorial' }, 'densite-ref'));
    const longDeck = readJson(path.join(FIX, 'long/deck.json'));
    longDeck.data = COMPLET_ANALYSES;
    const longOut = await runDeck(writeDeck(longDeck, 'densite-long'));
    check(longRun.r.code === 0 && longOut.r.code === 0, 'complet et long compilent', clip(longRun.r.out + longOut.r.out, 200));
    const dens = out =>
      slideSections(readHtml(out))
        .filter(s => PROOF_GABARITS.includes((/data-kc-gabarit="([^"]+)"/.exec(s.tag) || [])[1]))
        .map(s => (/\bdata-kc-density="([^"]*)"/.exec(s.tag) || [])[1]);
    const a = dens(longRun.out);
    const b = dens(longOut.out);
    check(a.length > 0 && b.length > 0 && [...a, ...b].every(d => ['1', '2', '3'].includes(d)), 'chaque diapositive de preuve porte data-kc-density égal à 1, 2 ou 3', JSON.stringify({ complet: a, long: b }));
    check(a.includes('1') && b.includes('3'), 'textes courts du diaporama complet : densité 1 ; textes longs de la fixture long : densité 3', JSON.stringify({ complet: a, long: b }));
  });

  // --- Bilan----------------------------------------------------------------------------------
  console.log('\n======================================================================');
  console.log(` Bilan : ${passed} réussis, ${failed} en échec`);
  console.log('======================================================================');
  fs.rmSync(tmp, { recursive: true, force: true });
  if (failed) process.exitCode = 1;
})().catch(e => {
  console.error(`Erreur inattendue du harnais : ${e && e.stack}`);
  process.exitCode = 1;
});
