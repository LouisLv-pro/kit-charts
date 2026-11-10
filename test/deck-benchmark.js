#!/usr/bin/env node
// @ts-check
/**
 * @file test/deck-benchmark.js
 * @description Coût en tokens d'un diaporama pour un agent, sur les 3 cas d'eval `deck-*` :
 * parcours de référence figé (N écritures de données + `make`, une page, `compile`) contre
 * parcours `deck` (lecture du skill, `describe-deck`, écriture de `deck.json`, `deck`, et pour le
 * cas lourd une correction puis un second appel).
 *
 * Même modèle de coût que test/token-benchmark.js (tokens lus cumulés + tokens écrits, 1 token
 * pour 3,5 caractères). Les sorties sont réelles : chaque commande est exécutée. Les données de
 * chaque cas viennent du `scaffold_script` de son `case.yaml` (une seule source de vérité avec
 * l'eval). Le skill du parcours de référence est figé dans
 * test/fixtures/benchmark/deck-reference.md.
 *
 * Usage : node test/deck-benchmark.js [--json] [--assert]
 *   --json    écrit le résultat en JSON sur la sortie standard
 *   --assert  sort en 1 si, sur un cas, deck ne coûte pas au moins 30 % de moins, ou si un
 *             appel de deck ne sort pas en 0 (npm test)
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const CLI = path.join(ROOT, 'bin/kit-charts.js');
const EVALS = path.join(ROOT, '.agents/skills/kit-charts/evals');
const SKILL_PATH = path.join(ROOT, '.agents/skills/kit-charts/SKILL.md');
const REFERENCE_PATH = path.join(__dirname, 'fixtures/benchmark/deck-reference.md');
const REFERENCE_CUT = '---8<--- SKILL.md figé ---';
const MIN_GAIN_PERCENT = 30;
const { conversationCost, tokens } = require('./token-benchmark.js');
const { slugify } = require(path.join(ROOT, '.agents/skills/kit-charts/scripts/make-chart.js'));

const HIGHER = 'HIGHER_IS_BETTER';

/**
 * Les demandes qu'un agent écrirait pour chaque cas. `decks[0]` : premier jet ; `decks[1]` :
 * demande corrigée après les avertissements (cas lourd seulement).
 * @type {Array<{ name: string, decks: any[] }>}
 */
const CASES = [
  {
    name: 'deck-bilan-dossier',
    decks: [
      {
        title: 'Bilan commercial 2025',
        data: 'analyses',
        sections: [
          {
            title: 'Bilan 2025',
            slides: [
              {
                analysis: 'ventes-ville',
                title: 'Lille mène les ventes 2025',
                subtitle: "Chiffre d'affaires par ville, en k€",
                polarity: HIGHER,
                template: 'bar-chart-vertical',
                key: true
              },
              {
                analysis: 'ca-mensuel',
                title: "Le chiffre d'affaires progresse tout au long de l'année",
                subtitle: 'Par mois, en k€',
                polarity: HIGHER,
                template: 'line-chart',
                comment: "La hausse est régulière. Seul le mois d'août recule.",
                key: true
              },
              {
                analysis: 'satisfaction-agences',
                title: "Dunkerque est l'agence la moins satisfaite",
                subtitle: 'Clients satisfaits, en %',
                polarity: HIGHER,
                template: 'bar-chart-horizontal'
              }
            ]
          }
        ],
        conclusion: ["Étendre l'offre de Lille à Rennes", "Relancer l'agence de Dunkerque"]
      }
    ]
  },
  {
    name: 'deck-enchainement-lourd',
    decks: [
      {
        title: "Chiffre d'affaires et marge",
        data: 'analyses',
        sections: [
          {
            title: 'Résultats',
            slides: [
              {
                analysis: 'ca-2024-ville',
                title: "Lille réalise le plus gros chiffre d'affaires 2024",
                subtitle: 'Par ville, en k€',
                polarity: HIGHER,
                template: 'bar-chart-horizontal',
                measure: 'CA',
                key: true
              },
              {
                analysis: 'ca-2025-ville',
                title: "Lille garde la tête du chiffre d'affaires en 2025",
                subtitle: 'Par ville, en k€',
                polarity: HIGHER,
                template: 'bar-chart-horizontal',
                measure: 'CA'
              },
              {
                analysis: 'marge-mensuelle',
                title: 'La marge gagne trois points sur 2025',
                subtitle: 'Par mois, en %',
                polarity: HIGHER,
                template: 'line-chart',
                measure: 'Marge'
              }
            ]
          }
        ],
        conclusion: ['Étendre le suivi mensuel de la marge à toutes les agences']
      },
      {
        title: "Chiffre d'affaires et marge",
        data: 'analyses',
        sections: [
          {
            title: 'Résultats',
            slides: [
              {
                analyses: ['ca-2024-ville', 'ca-2025-ville'],
                title: "Lille garde la tête du chiffre d'affaires de 2024 à 2025",
                subtitle: 'Par ville, en k€',
                polarity: HIGHER,
                template: 'bar-chart-horizontal',
                measure: 'CA',
                captions: ['2024', '2025'],
                key: true
              },
              {
                analysis: 'marge-mensuelle',
                title: 'La marge gagne trois points sur 2025',
                subtitle: 'Par mois, en %',
                polarity: HIGHER,
                template: 'line-chart',
                measure: 'Marge'
              }
            ]
          }
        ],
        conclusion: ['Étendre le suivi mensuel de la marge à toutes les agences']
      }
    ]
  },
  {
    name: 'deck-csv-unique',
    decks: [
      {
        title: 'Clients et ventes',
        data: 'analyses.csv',
        sections: [
          {
            title: 'Clients',
            slides: [
              {
                analysis: 'ventes-ville',
                title: 'Paris vend plus que Lille et Lyon',
                subtitle: "Chiffre d'affaires, en k€",
                polarity: HIGHER,
                template: 'bar-chart-vertical',
                key: true
              },
              {
                analysis: 'churn-mensuel',
                title: 'Le taux de clients perdus baisse chaque mois',
                subtitle: 'Clients perdus, en %',
                polarity: 'LOWER_IS_BETTER',
                template: 'line-chart',
                key: true
              }
            ]
          }
        ]
      }
    ]
  }
];

/** @param {string} s */
const quote = s => (/^[\w./:@%,+-]+$/.test(s) ? s : `"${String(s).replace(/"/g, '\\"')}"`);

/**
 * @param {string[]} args
 * @param {string} cwd
 */
function run(args, cwd) {
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8', timeout: 180000, maxBuffer: 64 * 1024 * 1024 });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

/**
 * Le script de préparation du cas : le fichier que désigne `context.scaffold_script` dans son
 * case.yaml (format de `claude plugin eval` : un chemin relatif au dossier du cas).
 * @param {string} name
 */
function scaffoldScript(name) {
  const yaml = fs.readFileSync(path.join(EVALS, name, 'case.yaml'), 'utf8');
  const m = yaml.match(/^context:\s*\n(?:[ \t]+.*\n)*?[ \t]+scaffold_script:\s*(\S+)\s*$/m);
  if (!m) throw new Error(`${name}/case.yaml : context.scaffold_script absent`);
  return fs.readFileSync(path.join(EVALS, name, m[1]), 'utf8');
}

/**
 * Exécute le scaffold du cas dans `dir` (comme le ferait l'eval dans le dossier courant du cas).
 * @param {string} name
 * @param {string} dir
 */
function scaffold(name, dir) {
  const r = spawnSync('bash', ['-c', scaffoldScript(name)], { cwd: dir, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`scaffold de ${name} en échec : ${r.stderr}`);
}

/** @param {any} v @param {number} i */
const pick = (v, i) => (Array.isArray(v) ? v[i] : v);

/**
 * Texte du fichier d'une analyse tel qu'un agent l'écrirait pour `make` : le fichier du dossier,
 * ou les lignes de l'analyse d'un fichier unique (colonne `analysis` et colonnes vides retirées).
 * @param {string} dir
 * @param {string} data
 * @param {string} id
 * @returns {{ name: string, text: string }}
 */
function analysisFile(dir, data, id) {
  const target = path.join(dir, data);
  if (fs.statSync(target).isDirectory()) {
    const file = fs.readdirSync(target).find(f => path.parse(f).name === id);
    if (!file) throw new Error(`analyse ${id} absente de ${data}`);
    return { name: file, text: fs.readFileSync(path.join(target, file), 'utf8') };
  }
  const [head, ...rows] = fs.readFileSync(target, 'utf8').trim().split('\n').map(l => l.split(','));
  const mine = rows.filter(r => r[0] === id);
  const keep = head.map((_, c) => c).filter(c => c > 0 && mine.some(r => (r[c] || '').trim() !== ''));
  const csv = [keep.map(c => head[c]), ...mine.map(r => keep.map(c => (r[c] || '').trim()))];
  return { name: `${id}.csv`, text: csv.map(r => r.join(',')).join('\n') + '\n' };
}

/**
 * Parcours de référence : N × (données + make), page.json, compile.
 * @param {{ name: string, decks: any[] }} c
 * @param {string} skill
 * @param {string} dir
 */
function referencePath(c, skill, dir) {
  scaffold(c.name, dir);
  const deck = c.decks[c.decks.length - 1];
  /** @type {Array<{ write: string, read: string }>} */
  const steps = [];
  /** @type {number[]} */
  const codes = [];
  /** @type {string[]} */
  const slugs = [];
  for (const section of deck.sections) {
    for (const slide of section.slides) {
      const ids = slide.analyses || [slide.analysis];
      ids.forEach((/** @type {string} */ id, /** @type {number} */ i) => {
        const file = analysisFile(dir, deck.data, id);
        fs.writeFileSync(path.join(dir, file.name), file.text);
        steps.push({ write: file.text, read: `Fichier écrit : ${file.name}` });
        const title = slide.analyses ? `${pick(slide.captions, i) || id} : ${slide.title}` : slide.title;
        const args = ['make', file.name, '--title', title, '--subtitle', slide.subtitle, '--polarity', pick(slide.polarity, i), '--template', pick(slide.template, i), '--no-check'];
        const r = run(args, dir);
        codes.push(r.code === null ? -1 : r.code);
        steps.push({ write: `kit-charts ${args.map(quote).join(' ')}`, read: r.out });
        slugs.push(slugify(title));
      });
    }
  }
  const page = { layout: { title: deck.title, columns: 2 }, colorStrategy: { themeName: 'colorbrewer-accessible' }, charts: slugs.map(s => `../${s}/spec.json`) };
  const pageText = JSON.stringify(page, null, 2);
  fs.mkdirSync(path.join(dir, 'output/page'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'output/page/page.json'), pageText);
  steps.push({ write: pageText, read: 'Fichier écrit : output/page/page.json' });
  const compileArgs = ['compile', 'output/page/page.json'];
  const r = run(compileArgs, dir);
  codes.push(r.code === null ? -1 : r.code);
  steps.push({ write: `kit-charts ${compileArgs.join(' ')}`, read: r.out });
  return { cost: conversationCost(skill, steps), codes, slugCount: new Set(slugs).size, charts: slugs.length };
}

/**
 * Parcours deck : describe-deck, écriture de la demande, deck ; correction et second appel si le
 * cas en prévoit une.
 * @param {{ name: string, decks: any[] }} c
 * @param {string} skill
 * @param {string} dir
 */
function deckPath(c, skill, dir) {
  scaffold(c.name, dir);
  /** @type {Array<{ write: string, read: string }>} */
  const steps = [];
  /** @type {number[]} */
  const codes = [];
  /** @type {string[]} */
  const outputs = [];
  const describe = run(['describe-deck'], dir);
  codes.push(describe.code === null ? -1 : describe.code);
  steps.push({ write: 'kit-charts describe-deck', read: describe.out });
  /** @type {{ cumulativeRead: number, written: number } | null} */
  let firstPass = null;
  for (const deck of c.decks) {
    const text = JSON.stringify(deck, null, 2);
    fs.writeFileSync(path.join(dir, 'deck.json'), text);
    steps.push({ write: text, read: 'Fichier écrit : deck.json' });
    const r = run(['deck', 'deck.json', '--no-check'], dir);
    codes.push(r.code === null ? -1 : r.code);
    outputs.push(r.out);
    steps.push({ write: 'kit-charts deck deck.json --no-check', read: r.out });
    if (!firstPass) firstPass = conversationCost(skill, steps);
  }
  return { cost: conversationCost(skill, steps), firstPass: firstPass || conversationCost(skill, steps), codes, outputs };
}

/**
 * @param {number} a
 * @param {number} b
 */
function pct(a, b) {
  return b ? Math.round((1 - a / b) * 100) : 0;
}

/** @param {{ cumulativeRead: number, written: number }} x */
const total = x => x.cumulativeRead + x.written;

/** @param {{ name: string, decks: any[] }} c @param {string} referenceSkill @param {string} deckSkill */
function benchCase(c, referenceSkill, deckSkill) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), `kc-deck-bench-${c.name.slice(5, 15)}-`));
  try {
    const refDir = path.join(base, 'reference');
    const deckDir = path.join(base, 'deck');
    fs.mkdirSync(refDir);
    fs.mkdirSync(deckDir);
    const reference = referencePath(c, referenceSkill, refDir);
    const deck = deckPath(c, deckSkill, deckDir);
    const gain = pct(total(deck.cost), total(reference.cost));
    // Spec § Bench (amendée le 2026-11-07) : le premier passage de deck doit coûter au moins
    // 30 % de moins que la référence, qui fait un seul passage. Le tour de correction n'existe
    // que côté deck (la référence ne voit pas les problèmes d'enchaînement) : parcours complet,
    // correction comprise, simplement moins cher que la référence.
    const firstGain = pct(total(deck.firstPass), total(reference.cost));
    /** @type {string[]} */
    const problems = [];
    if (firstGain < MIN_GAIN_PERCENT) problems.push(`premier passage de deck : ${firstGain} % de moins que la référence (au moins ${MIN_GAIN_PERCENT} % attendus)`);
    if (gain <= 0) problems.push(`parcours deck complet, correction comprise : ${gain} % de moins que la référence (moins cher attendu)`);
    deck.codes.forEach((code, i) => {
      if (code !== 0) problems.push(`appel ${i + 1} du parcours deck sorti en ${code} (0 attendu)`);
    });
    reference.codes.forEach((code, i) => {
      if (code !== 0) problems.push(`appel ${i + 1} du parcours de référence sorti en ${code} (0 attendu : base de comparaison invalide)`);
    });
    if (reference.slugCount !== reference.charts) problems.push('deux graphiques de référence portent le même titre (page.json invalide)');
    if (c.name === 'deck-enchainement-lourd') {
      // Le cas doit déclencher ce qu'il prétend tester, puis le corriger.
      const [first, last] = [deck.outputs[0], deck.outputs[deck.outputs.length - 1]];
      if (!/DECK_DENSE_STREAK/.test(first)) problems.push('le premier jet ne déclenche pas DECK_DENSE_STREAK : cas mal construit');
      if (!/DECK_SAME_MEASURE_SEQUENCE/.test(first)) problems.push('le premier jet ne déclenche pas DECK_SAME_MEASURE_SEQUENCE : cas mal construit');
      if (/DECK_DENSE_STREAK/.test(last)) problems.push('la demande corrigée affiche encore DECK_DENSE_STREAK');
    }
    return { name: c.name, charts: reference.charts, reference: reference.cost, deck: deck.cost, gain, firstGain, codes: deck.codes, problems };
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
}

function main() {
  const args = process.argv.slice(2);
  const referenceSkill = fs.readFileSync(REFERENCE_PATH, 'utf8').split(REFERENCE_CUT)[1];
  if (referenceSkill === undefined) throw new Error(`${path.relative(ROOT, REFERENCE_PATH)} : ligne de coupe « ${REFERENCE_CUT} » absente`);
  const deckSkill = fs.readFileSync(SKILL_PATH, 'utf8');
  const results = CASES.map(c => benchCase(c, referenceSkill, deckSkill));
  const sum = (/** @type {'reference'|'deck'} */ k, /** @type {'calls'|'written'|'cumulativeRead'} */ f) => results.reduce((a, r) => a + r[k][f], 0);
  const totals = {
    reference: { calls: sum('reference', 'calls'), written: sum('reference', 'written'), cumulativeRead: sum('reference', 'cumulativeRead') },
    deck: { calls: sum('deck', 'calls'), written: sum('deck', 'written'), cumulativeRead: sum('deck', 'cumulativeRead') }
  };

  if (args.includes('--json')) {
    console.log(JSON.stringify({ skills: { reference: path.relative(ROOT, REFERENCE_PATH), deck: path.relative(ROOT, SKILL_PATH) }, minGainPercent: MIN_GAIN_PERCENT, results, totals }, null, 2));
  } else {
    console.log(`Skill de référence : ${path.relative(ROOT, REFERENCE_PATH)} (${tokens(referenceSkill)} tokens) ; skill deck : ${path.relative(ROOT, SKILL_PATH)} (${tokens(deckSkill)} tokens)`);
    console.log(`Tokens estimés (1 pour 3,5 caractères). Rendu Chrome exclu des deux parcours. Seuil : premier passage au moins ${MIN_GAIN_PERCENT} % de moins ; parcours complet (correction comprise) moins cher.\n`);
    const pad = (/** @type {any} */ s, /** @type {number} */ n) => String(s).padEnd(n);
    const padL = (/** @type {any} */ s, /** @type {number} */ n) => String(s).padStart(n);
    console.log(`${pad('cas', 28)}${padL('appels', 9)}${padL('écrits', 15)}${padL('lus (cumul)', 19)}${padL('gain', 7)}${padL('1er passage', 13)}`);
    for (const r of results) {
      const a = r.reference;
      const b = r.deck;
      console.log(`${pad(r.name, 28)}${padL(`${a.calls} → ${b.calls}`, 9)}${padL(`${a.written} → ${b.written}`, 15)}${padL(`${a.cumulativeRead} → ${b.cumulativeRead}`, 19)}${padL(`${r.gain} %`, 7)}${padL(`${r.firstGain} %`, 13)}`);
    }
    const a = totals.reference;
    const b = totals.deck;
    console.log(`\n${pad('TOTAL (3 cas)', 28)}${padL(`${a.calls} → ${b.calls}`, 9)}${padL(`${a.written} → ${b.written}`, 15)}${padL(`${a.cumulativeRead} → ${b.cumulativeRead}`, 19)}${padL(`${pct(total(b), total(a))} %`, 7)}`);
  }

  if (args.includes('--assert')) {
    const bad = results.filter(r => r.problems.length);
    if (bad.length) {
      console.error(`Benchmark deck en échec :\n${bad.map(r => `  ${r.name} : ${r.problems.join(' ; ')}`).join('\n')}`);
      process.exit(1);
    }
  }
}

if (require.main === module) main();

module.exports = { CASES, scaffoldScript, MIN_GAIN_PERCENT };
