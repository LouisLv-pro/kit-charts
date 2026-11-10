// Pour chaque essai : le skill a-t-il servi, make a-t-il été appelé avec ou sans --template,
// quel template est sorti du premier make réussi, combien d'appels à make/update.
'use strict';
const r = require(process.argv[2]);
let runs = 0, usedCli = 0, noTemplate = 0, makeCalls = 0;
const rows = [];
for (const c of r.cases) {
  for (const run of (c.arms.with || [])) {
    runs++;
    const ev = (run.graders.find(g => g.evidence) || {}).evidence || '';
    const cmds = [];
    const outs = [];
    for (const line of ev.split('\n')) {
      let j; try { j = JSON.parse(line); } catch { continue; }
      const cc = j.message && j.message.content; if (!Array.isArray(cc)) continue;
      for (const b of cc) {
        if (b.type === 'tool_use' && b.name === 'Bash') cmds.push(String(b.input.command || ''));
        if (b.type === 'tool_result') outs.push(typeof b.content === 'string' ? b.content : JSON.stringify(b.content));
      }
    }
    const makes = cmds.filter(x => /kit-charts(\.js)?["']?\s+(make|update)\b|\$K\s+(make|update)\b|\bK"?\s+(make|update)\b/.test(x) || /\b(make|update)\s+\S+.*--title/.test(x));
    const firstTpl = (outs.join('\n').match(/template : ([a-z0-9-]+) \(([^;)]*)/) || []);
    const withTpl = makes.filter(x => /--template\b/.test(x)).length;
    if (makes.length) usedCli++;
    if (makes.length && withTpl < makes.length) noTemplate++;
    makeCalls += makes.length;
    rows.push(`${c.name.slice(0, 30).padEnd(30)} make/update ${makes.length} (dont --template ${withTpl})  1er template : ${firstTpl[1] || '-'} (${(firstTpl[2] || '').slice(0, 22)})  note ${run.score.toFixed(2)}`);
  }
}
console.log(rows.join('\n'));
console.log(`essais ${runs} ; CLI appelé ${usedCli} ; au moins un make sans --template ${noTemplate} ; appels make/update ${makeCalls} (${(makeCalls / Math.max(usedCli, 1)).toFixed(1)} par essai outillé)`);
