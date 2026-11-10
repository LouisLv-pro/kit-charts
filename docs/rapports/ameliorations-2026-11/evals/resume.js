// Résume un res.json de `claude plugin eval` : note, réussite, coût, durée, tours par cas.
'use strict';
const r = require(process.argv[2]);
const rows = [];
let runs = 0,
  cost = 0,
  dur = 0,
  turns = 0,
  passed = 0,
  score = 0;
for (const c of r.cases) {
  const list = (c.arms && c.arms.with) || [];
  const s = list.reduce((a, x) => a + (x.score || 0), 0) / (list.length || 1);
  const p = list.filter((x) => x.passed).length;
  const ko = {};
  list.forEach((x) =>
    (x.graders || []).forEach((g) => {
      if (!g.passed) ko[g.name.slice(0, 2)] = (ko[g.name.slice(0, 2)] || 0) + 1;
    })
  );
  rows.push(
    `${c.name.slice(0, 44).padEnd(44)} note ${s.toFixed(2)}  réussis ${p}/${list.length}  tours ${(list.reduce((a, x) => a + (x.turns || 0), 0) / (list.length || 1)).toFixed(1)}  KO ${
      Object.entries(ko)
        .map(([k, v]) => `${k}×${v}`)
        .join(' ') || '-'
    }`
  );
  list.forEach((x) => {
    runs++;
    cost += x.costUsd || 0;
    dur += x.durationSeconds || 0;
    turns += x.turns || 0;
    passed += x.passed ? 1 : 0;
    score += x.score || 0;
  });
}
console.log(rows.join('\n'));
console.log(
  `TOTAL essais ${runs} ; note moyenne ${(score / runs).toFixed(3)} ; essais réussis ${passed}/${runs} ; coût agent ${cost.toFixed(2)} USD (${(cost / runs).toFixed(3)} par essai) ; durée ${(dur / runs).toFixed(0)} s par essai ; tours ${(turns / runs).toFixed(1)} par essai ; partiel ${r.partial}`
);
