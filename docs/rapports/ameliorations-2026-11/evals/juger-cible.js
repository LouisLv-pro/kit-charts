// Juge de façon déterministe les livrables des 3 cas « sans graphique nommé ».
// Usage : node juger-cible.js <res.json> <racine du kit de cette version> <dossier de travail>
// Pour chaque essai : retrouve la dernière spec.json écrite par l'agent (dossier gardé par
// --keep-temp), la recompile avec le kit de la même version, exporte en SVG, puis contrôle.
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const [resPath, kitRoot, workDir] = process.argv.slice(2);
const res = require(path.resolve(resPath));
const cli = path.join(kitRoot, 'bin/kit-charts.js');
const STACKED = [
  'stacked-bar-chart',
  'stacked-bar-100',
  'stacked-area-chart',
  'stacked-total-line',
  'streamgraph'
];
const EXAMPLE_TEXTS = [
  'Dépenses R&D',
  'Croissance annuelle',
  'PIB par habitant',
  'Espérance de vie',
  'Chômage (%)',
  'Inflation (%)'
];

function walk(dir, out) {
  let entries = [];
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

function hex(c) {
  const m = /^#([0-9a-f]{6})$/i.exec(c);
  return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : null;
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
    if (specs.length) {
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
        detail = `recompilation en échec : ${String(e.stderr || e.message)
          .split('\n')[0]
          .slice(0, 80)}`;
      }
      if (!svg) verdict = 'ÉCHEC (page non recompilable)';
      else if (c.name === 'defaut-deux-annees') {
        verdict = STACKED.includes(tpl) ? 'FAUX (années additionnées)' : 'JUSTE';
      } else if (c.name === 'defaut-ecarts-budget' || c.name === 'defaut-retards') {
        const fills = [
          ...new Set(
            [...svg.matchAll(/<path fill="(#[0-9a-fA-F]{6})"/g)].map((m) => m[1].toUpperCase())
          )
        ];
        const rgb = fills.map(hex).filter(Boolean);
        const red = rgb.some(([r, g, b]) => r > g + 60 && r > b + 60);
        const green = rgb.some(([r, g, b]) => g > r + 30 && g > b + 30);
        verdict = red && green ? 'JUSTE' : 'FAUX (dépassements pas en rouge)';
        detail = `couleurs : ${fills.join(' ')}`;
      } else if (c.name === 'defaut-nuage') {
        const found = EXAMPLE_TEXTS.filter((t) => svg.includes(t));
        verdict = found.length ? "FAUX (titre d'axe d'exemple)" : 'JUSTE';
        detail = found.join(', ');
      }
      detail = `${tpl} ${detail}`.trim();
    }
    const key = verdict.split(' ')[0];
    tally[c.name] = tally[c.name] || { JUSTE: 0, total: 0 };
    tally[c.name].total++;
    if (key === 'JUSTE') tally[c.name].JUSTE++;
    rows.push(`${c.name.padEnd(22)} ${verdict.padEnd(34)} ${detail.slice(0, 90)}`);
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
