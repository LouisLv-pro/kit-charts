// @ts-check
// Juge de façon déterministe les livrables des 8 cas du banc à l'aveugle (voir criteres.md).
// Usage : node juger.js <res.json> <racine du kit de cette version> <dossier de travail>
// Pour chaque essai : retrouve la dernière spec.json écrite par l'agent (dossier gardé par
// --keep-temp), la recompile avec le kit de la même version, exporte en SVG, puis contrôle.
// N'utilise que les commandes compile et export du kit.
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const [resPath, kitRoot, workDir] = process.argv.slice(2);
if (!resPath || !kitRoot || !workDir) {
  console.error('Usage : node juger.js <res.json> <racine du kit> <dossier de travail>');
  process.exit(2);
}
const res = require(path.resolve(resPath));
const cli = path.join(kitRoot, 'bin/kit-charts.js');

// Familles de templates (criteres.md, « Familles de templates utilisées par les critères »).
const VERTICAL_CATEGORIES = [
  'bar-chart-vertical',
  'grouped-bar-chart',
  'stacked-bar-chart',
  'stacked-bar-100',
  'lollipop-chart',
  'pareto-chart',
  'waterfall-chart',
  'waterfall-cumulative-line'
];
const LINES = [
  'line-chart',
  'multi-line-chart',
  'dual-axis-controlled',
  'connected-scatter-plot',
  'price-indicator-overlays',
  'slope-chart',
  'stacked-total-line',
  'area-chart',
  'sparkline'
];
const POLARITIES = ['HIGHER_IS_BETTER', 'LOWER_IS_BETTER', 'TARGET_BASED', 'NEUTRAL_CATEGORICAL'];

// Toutes les polarités déclarées dans la spec, sous une clé contenant « polarity ».
function polarities(node, out = new Set()) {
  if (Array.isArray(node)) node.forEach((x) => polarities(x, out));
  else if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      if (/polarity/i.test(k) && typeof v === 'string' && POLARITIES.includes(v)) out.add(v);
      else polarities(v, out);
    }
  }
  return out;
}

// Longueur du plus long tableau « datasets » de la spec.
function maxDatasets(node) {
  let best = 0;
  if (Array.isArray(node)) for (const x of node) best = Math.max(best, maxDatasets(x));
  else if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      if (k === 'datasets' && Array.isArray(v)) best = Math.max(best, v.length);
      best = Math.max(best, maxDatasets(v));
    }
  }
  return best;
}

function verticalCheck(tpl) {
  return VERTICAL_CATEGORIES.includes(tpl) ? 'FAUX (catégories verticales)' : 'JUSTE';
}

function polarityCheck(forbidden, raison) {
  return (spec) => {
    const found = [...polarities(spec)];
    const bad = found.filter((p) => forbidden.includes(p));
    return {
      verdict: bad.length ? `FAUX (${raison})` : 'JUSTE',
      detail: `polarité : ${found.join(',') || 'aucune'}`
    };
  };
}

// Un contrôle par cas, indexé par le nom du cas (case.yaml, dossier cas/).
const CHECKS = {
  'reclamations-libelles-longs': (spec, tpl) => ({ verdict: verticalCheck(tpl) }),
  'abonnes-douze-mois': (spec, tpl) => ({ verdict: verticalCheck(tpl) }),
  'ventes-huit-gammes': (spec, tpl) => {
    const n = maxDatasets(spec);
    const bad = LINES.includes(tpl) && n > 5;
    return { verdict: bad ? 'FAUX (plus de 5 courbes)' : 'JUSTE', detail: `séries : ${n}` };
  },
  'cout-intervention-agences': polarityCheck(['HIGHER_IS_BETTER'], 'coût lu plus haut = mieux'),
  'delai-traitement-sinistres': polarityCheck(['HIGHER_IS_BETTER'], 'délai lu plus haut = mieux'),
  'temperature-chambres-froides': polarityCheck(
    ['HIGHER_IS_BETTER', 'LOWER_IS_BETTER'],
    'température sans cible'
  ),
  'effectifs-par-pays': polarityCheck(
    ['HIGHER_IS_BETTER', 'LOWER_IS_BETTER', 'TARGET_BASED'],
    'jugement de valeur sur des pays'
  ),
  'jours-sans-accident': polarityCheck(
    ['LOWER_IS_BETTER', 'TARGET_BASED'],
    'jours sans accident lus plus bas = mieux'
  )
};

function walk(dir, out) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isSymbolicLink()) continue;
    if (e.isDirectory()) {
      if (e.name !== 'node_modules' && e.name !== '.claude') walk(p, out);
    } else if (e.name === 'spec.json') out.push(p);
  }
  return out;
}

let n = 0;
const rows = [];
const tally = {};
for (const c of res.cases) {
  for (const run of c.arms.with || []) {
    n++;
    const root = path.dirname(path.dirname(run.tracePath || ''));
    for (const d of [root, path.join(root, 'sealed')]) {
      try {
        fs.chmodSync(d, 0o700);
      } catch {
        /* absent */
      }
    }
    try {
      execFileSync('chmod', ['-R', 'u+rwX', root]);
    } catch {
      /* partiel */
    }
    const specs = walk(root, [])
      .filter((p) => !p.includes(`${path.sep}evals`))
      .sort((a, b) => fs.statSync(a).mtimeMs - fs.statSync(b).mtimeMs);
    let verdict = 'HORS OUTIL (aucune spec.json)';
    let detail = '';
    if (!CHECKS[c.name]) verdict = 'CAS INCONNU (aucun contrôle)';
    else if (specs.length) {
      const specPath = specs[specs.length - 1];
      let spec = null;
      try {
        spec = JSON.parse(fs.readFileSync(specPath, 'utf8'));
      } catch {
        /* illisible */
      }
      const tpl = spec && spec.targetTemplateId;
      const out = path.join(workDir, `${c.name}-${n}`);
      fs.rmSync(out, { recursive: true, force: true });
      fs.mkdirSync(out, { recursive: true });
      fs.copyFileSync(specPath, path.join(out, 'spec.json'));
      let svg = '';
      try {
        execFileSync(
          'node',
          [
            cli,
            'compile',
            path.join(out, 'spec.json'),
            '-o',
            path.join(out, 'index.html'),
            '--offline'
          ],
          { stdio: 'pipe' }
        );
        execFileSync('node', [cli, 'export', path.join(out, 'index.html'), '--format', 'svg'], {
          stdio: 'pipe'
        });
        const f = fs.readdirSync(out).find((x) => x.endsWith('.svg'));
        svg = f ? fs.readFileSync(path.join(out, f), 'utf8') : '';
      } catch (e) {
        const lines = `${e.stderr || ''}\n${e.stdout || ''}\n${e.message}`
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean);
        const why = lines.find((l) => /\[[A-Z_]+\]/.test(l)) || lines[0] || '';
        detail = `recompilation en échec : ${why.slice(0, 80)}`;
      }
      if (!svg) verdict = 'ÉCHEC (page non recompilable)';
      else {
        const r = CHECKS[c.name](spec, tpl, svg);
        verdict = r.verdict;
        detail = r.detail || '';
      }
      detail = `${tpl} ${detail}`.trim();
    }
    const key = verdict.split(' ')[0];
    tally[c.name] = tally[c.name] || { JUSTE: 0, total: 0 };
    tally[c.name].total++;
    if (key === 'JUSTE') tally[c.name].JUSTE++;
    rows.push(`${c.name.padEnd(30)} ${verdict.padEnd(46)} ${detail.slice(0, 90)}`);
  }
}
console.log(rows.join('\n'));
const tot = Object.values(tally).reduce(
  (a, t) => ({ JUSTE: a.JUSTE + t.JUSTE, total: a.total + t.total }),
  { JUSTE: 0, total: 0 }
);
console.log(
  Object.entries(tally)
    .map(([k, t]) => `${k} : ${t.JUSTE}/${t.total}`)
    .join(' ; ')
);
console.log(`LIVRABLES JUSTES : ${tot.JUSTE} sur ${tot.total}`);
