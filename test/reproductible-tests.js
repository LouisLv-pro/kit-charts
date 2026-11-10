#!/usr/bin/env node
// @ts-check
/**
 * @file test/reproductible-tests.js
 * @description Tests de la spec docs/specs/sortie-reproductible.md, § 1 (identifiants stables).
 * Le § 2 (contrôle de rendu plus rapide) est une mesure de temps, pas un test.
 *
 * Deux compilations de la même spec doivent écrire la même page, octet pour octet, même quand
 * le hasard (Math.random) et l'horloge (Date) diffèrent d'un appel à l'autre : chaque paire est
 * compilée sous deux tirages et deux horloges différents, ce qui rend un identifiant tiré au
 * hasard visible à coup sûr. Les identifiants restent uniques dans une page à plusieurs
 * graphiques, et dépendent de la spec.
 *
 * Comportement observable seulement : `compileChart`, `compilePage` (compile-chart.js) et
 * `kit-charts make --no-check`. Sans Chrome ni réseau.
 * Discipline (AGENTS.md) : fautifs nommés en boucle, invariants relationnels (tous les templates
 * du registre), valeurs exactes.
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const SCRIPTS = path.join(ROOT, '.agents/skills/kit-charts/scripts');
const CLI = path.join(ROOT, 'bin/kit-charts.js');
const DATA = path.join(ROOT, 'test/fixtures/justesse');
const registry = require(path.join(ROOT, '.agents/skills/kit-charts/registry.json'));
const themeTokens = require(path.join(ROOT, 'themes/theme-tokens.js'));
const { compileChart, compilePage } = require(path.join(SCRIPTS, 'compile-chart.js'));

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

// --- Hasard et horloge maîtrisés -----------------------------------------------------------

/** PRNG déterministe (mulberry32). @param {number} seed */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const RealDate = Date;
const realRandom = Math.random;
const DAY = 24 * 3600 * 1000;

/**
 * Exécute fn avec un tirage et une horloge donnés (décalage en jours), puis restaure.
 * @template R
 * @param {{seed: number, shiftDays: number}} env
 * @param {() => R} fn
 * @returns {R}
 */
function under(env, fn) {
  const offset = env.shiftDays * DAY;
  class ShiftedDate extends RealDate {
    /** @param {any[]} args */
    constructor(...args) {
      if (args.length) super(.../** @type {[any]} */ (args));
      else super(RealDate.now() + offset);
    }
    static now() { return RealDate.now() + offset; }
  }
  Math.random = mulberry32(env.seed);
  /** @type {any} */ (global).Date = ShiftedDate;
  try {
    return fn();
  } finally {
    Math.random = realRandom;
    /** @type {any} */ (global).Date = RealDate;
  }
}
const ENV_A = { seed: 11, shiftDays: 0 };
const ENV_B = { seed: 987654, shiftDays: 400 };

/** Premier écart entre deux textes, pour un FAIL lisible. @param {string} a @param {string} b */
function firstDiff(a, b) {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (i === a.length && i === b.length) return '';
  const around = s => JSON.stringify(s.slice(Math.max(0, i - 20), i + 40));
  return `octet ${i} : ${around(a)} ≠ ${around(b)}`;
}
/** Valeurs des attributs id="…" d'une page. @param {string} html */
const idsOf = html => [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
/** Identifiants des conteneurs de graphiques. @param {string} html */
const containersOf = html => idsOf(html).filter(id => id.startsWith('kc-container-'));

/** @param {string} id */
const defaultData = id => require(path.join(ROOT, registry.templates.find(t => t.id === id).paths.js)).DEFAULT_DATA;
/** Spec minimale d'un template, sur ses données d'exemple. @param {string} id @param {string} [title] */
const specOf = (id, title = 'Le constat en une phrase') => ({
  targetTemplateId: id,
  layout: { title, subtitle: 'Unité et période' },
  colorStrategy: { themeName: themeTokens.DEFAULT_THEME, metricPolarity: 'NEUTRAL_CATEGORICAL' },
  formattedData: defaultData(id)
});

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kc-reproductible-'));

try {
  // ==========================================================================================
  section('§ 1. Même spec, même page', () => {
    // Mutation : identifiants tirés au hasard (generateId sur Math.random, l'état actuel) ou
    // horodatage écrit dans la page (new Date()) : les deux compilations d'une paire diffèrent.

    const differs = [];
    for (const t of registry.templates) {
      try {
        const a = under(ENV_A, () => compileChart(specOf(t.id)).html);
        const b = under(ENV_B, () => compileChart(specOf(t.id)).html);
        if (a !== b) differs.push(`${t.id} (${firstDiff(a, b)})`);
      } catch (e) {
        differs.push(`${t.id} : ${firstLine(e)}`);
      }
    }
    check(differs.length === 0, `compileChart : même spec, même HTML, quel que soit le hasard ou l'heure (${registry.templates.length - differs.length}/${registry.templates.length} templates)`,
      named(differs.slice(0, 3)) + (differs.length > 3 ? ` ; +${differs.length - 3}` : ''));

    // Parcours réel : deux `make` identiques, le second sous un autre tirage et une autre horloge
    // (préchargement écrit par le test dans son dossier temporaire).
    const preload = path.join(tmp, 'autre-hasard-autre-heure.js');
    fs.writeFileSync(preload, [
      '\'use strict\';',
      'const RealDate = Date;',
      `const OFFSET = ${ENV_B.shiftDays * DAY};`,
      'class ShiftedDate extends RealDate {',
      '  constructor(...args) { if (args.length) super(...args); else super(RealDate.now() + OFFSET); }',
      '  static now() { return RealDate.now() + OFFSET; }',
      '}',
      'global.Date = ShiftedDate;',
      `let s = ${ENV_B.seed};`,
      'Math.random = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };',
      ''
    ].join('\n'));
    const args = ['make', path.join(DATA, 'ecarts-budget.csv'), '--title', 'Quatre services dépassent leur budget', '--subtitle', 'Écart au budget, en %', '--polarity', 'LOWER_IS_BETTER', '--no-check', '-o', 'output/ecarts'];
    /** @param {Record<string, string>} env */
    const make = env => spawnSync(process.execPath, [CLI, ...args], { cwd: tmp, encoding: 'utf8', env: Object.assign({}, process.env, env) });
    const outDir = path.join(tmp, 'output/ecarts');
    /** @param {string} f */
    const read = f => (fs.existsSync(path.join(outDir, f)) ? fs.readFileSync(path.join(outDir, f), 'utf8') : null);
    const first = make({});
    const firstFiles = { page: read('index.html'), spec: read('spec.json'), meta: read('make.json') };
    const second = make({ NODE_OPTIONS: `--require ${preload}` });
    const secondFiles = { page: read('index.html'), spec: read('spec.json'), meta: read('make.json') };
    check(first.status === 0 && second.status === 0 && firstFiles.page !== null && firstFiles.page === secondFiles.page,
      `kit-charts make lancé deux fois à l'identique : index.html identique octet pour octet (exit ${first.status} puis ${second.status})`,
      firstFiles.page !== null && secondFiles.page !== null ? firstDiff(firstFiles.page, secondFiles.page) : 'page absente');
    // Hors périmètre de la spec : un fichier voisin qui change est signalé, sans échec.
    const neighbours = ['spec', 'meta'].filter(k => firstFiles[k] !== secondFiles[k]).map(k => (k === 'spec' ? 'spec.json' : 'make.json'));
    if (neighbours.length) console.log(`  ℹ️  [INFO] fichier(s) voisin(s) qui changent d'un make à l'autre (hors périmètre) : ${neighbours.join(', ')}`);

    const page = { layout: { title: 'Bilan du réseau', columns: 2 }, colorStrategy: { themeName: themeTokens.DEFAULT_THEME }, charts: [specOf('bar-chart-horizontal'), specOf('table-ranking-leaderboard')] };
    const pageA = under(ENV_A, () => compilePage(page).html);
    const pageB = under(ENV_B, () => compilePage(page).html);
    check(pageA === pageB, 'compilePage : même page à plusieurs graphiques, même HTML, quel que soit le hasard ou l\'heure', firstDiff(pageA, pageB));
  });

  // ==========================================================================================
  section('§ 1. Identifiants uniques dans une page, propres à chaque spec', () => {
    // Mutation : identifiant fixe par template (`kc-container-${templateId}`) ou tiré de la seule
    // spec sans la place dans la page : deux graphiques identiques se partagent un id ; ou
    // identifiant qui ne lit pas la spec : deux specs différentes gardent le même id.

    const twins = { layout: { title: 'Deux graphiques identiques' }, colorStrategy: { themeName: themeTokens.DEFAULT_THEME }, charts: [specOf('bar-chart-horizontal'), specOf('bar-chart-horizontal'), specOf('table-ranking-leaderboard'), specOf('table-ranking-leaderboard')] };
    const html = under(ENV_A, () => compilePage(twins).html);
    const ids = idsOf(html);
    const duplicates = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
    const containers = containersOf(html);
    check(containers.length === twins.charts.length && new Set(containers).size === twins.charts.length,
      `Page de ${twins.charts.length} graphiques, identiques deux à deux : ${twins.charts.length} conteneurs aux identifiants distincts (reçu ${new Set(containers).size} distincts sur ${containers.length})`);
    check(duplicates.length === 0, `Page de graphiques identiques : aucun attribut id en double (${ids.length} ids)`, named(duplicates));

    // Même tirage, même horloge : seule la spec change, l'identifiant doit changer avec elle.
    const base = specOf('bar-chart-horizontal');
    const variants = {
      'titre différent': specOf('bar-chart-horizontal', 'Un autre constat'),
      'données différentes': Object.assign({}, base, {
        formattedData: Object.assign({}, base.formattedData, {
          datasets: base.formattedData.datasets.map((ds, i) => (i === 0 ? Object.assign({}, ds, { data: ds.data.map(v => (typeof v === 'number' ? v + 1 : v)) }) : ds))
        })
      })
    };
    const baseId = containersOf(under(ENV_A, () => compileChart(base).html))[0];
    const unchanged = Object.entries(variants)
      .map(([name, spec]) => [name, containersOf(under(ENV_A, () => compileChart(spec).html))[0]])
      .filter(([, id]) => !baseId || id === baseId)
      .map(([name, id]) => `${name} : ${id}`);
    check(Boolean(baseId) && unchanged.length === 0, `Une spec différente change l'identifiant du conteneur (même tirage, même heure ; base ${baseId})`, named(unchanged));
  });
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log('\n======================================================================');
console.log(` Sortie reproductible : ${passed}/${passed + failed} tests réussis, ${failed} en échec`);
console.log('======================================================================');
process.exit(failed ? 1 : 0);
