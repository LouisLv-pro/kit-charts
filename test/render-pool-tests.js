#!/usr/bin/env node
// @ts-check
/**
 * @file test/render-pool-tests.js
 * @description Tests du pool de profils Chrome de render-check.js (docs/specs/sortie-reproductible.md, § 2).
 *
 * Sans vrai Chrome ni réseau : un faux Chrome (script Node) reçoit `--user-data-dir=…`, pose un
 * verrou `kc-lock` dans son profil (échec si le profil est déjà utilisé), attend un court instant,
 * vérifie que son profil existe encore, puis écrit un DOM avec `data-kc-render`. Un profil
 * supprimé pendant l'usage ou partagé donne `data-kc-render="error"` avec la raison.
 *
 * Pool isolé : les contrôles tournent dans un processus enfant dont TMPDIR pointe vers un dossier
 * temporaire du test (`os.tmpdir()` suit TMPDIR), donc le pool est `<tmp du test>/kc-chrome-profiles`.
 *
 * Mutations qui font rougir chaque cas (vérifiées à la main) :
 * (a) retirer le rafraîchissement du mtime à l'emprunt (`fs.utimesSync`) : 3 profils sur 4 supprimés.
 * (b) remplacer `!isAlive(pid) || old` par `old` : le profil du processus mort reste.
 * (c) retirer `idle < PROFILE_POOL_MAX` dans releaseProfile : 6 profils libres restent.
 * (d) emprunter un profil libre sans le renommer (`return path.join(PROFILE_POOL_DIR, name)`) :
 *     plusieurs contrôles prennent le même dossier, le verrou du faux Chrome le signale.
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const RENDER_CHECK = path.join(ROOT, '.agents/skills/kit-charts/scripts/render-check.js');
const POOL_MAX = 4; // CONCURRENCY de render-check.js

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

const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'kc-pool-test-'));
const FAKE_CHROME = path.join(WORK, 'fake-chrome');
const RUNNER = path.join(WORK, 'runner.js');

fs.writeFileSync(
  FAKE_CHROME,
  `#!${process.execPath}
const fs = require('fs');
const path = require('path');
const arg = process.argv.find(a => a.startsWith('--user-data-dir='));
const dir = arg ? arg.slice('--user-data-dir='.length) : '';
const lock = path.join(dir, 'kc-lock');
const fail = reason => { process.stdout.write('<div data-kc-render="error" data-kc-error="' + reason + ' ' + path.basename(dir) + '"></div>'); process.exit(0); };
try { fs.mkdirSync(lock); } catch (e) { fail(e.code === 'EEXIST' ? 'profil partagé' : 'profil absent au départ'); }
setTimeout(() => {
  if (!fs.existsSync(dir)) fail('profil supprimé pendant usage');
  try { fs.rmdirSync(lock); } catch (e) { fail('verrou disparu'); }
  process.stdout.write('<div data-kc-render="ok"></div>');
}, 300);
`,
  { mode: 0o755 }
);

fs.writeFileSync(
  RUNNER,
  `const { checkPages } = require(${JSON.stringify(RENDER_CHECK)});
const n = Number(process.argv[2]);
const files = Array.from({ length: n }, (_, i) => 'page-' + i + '.html');
checkPages(${JSON.stringify(FAKE_CHROME)}, files).then(r => process.stdout.write(JSON.stringify(r)));
`
);

/**
 * Crée un dossier TMPDIR isolé et renvoie le chemin de son pool.
 * @param {string} name
 */
function freshTmp(name) {
  const tmp = path.join(WORK, name);
  const pool = path.join(tmp, 'kc-chrome-profiles');
  fs.mkdirSync(pool, { recursive: true });
  return { tmp, pool };
}

/**
 * Lance n contrôles (concurrence de render-check) dans un enfant au TMPDIR isolé.
 * @param {string} tmp @param {number} n
 * @returns {{file: string, status: string, reason: string}[]}
 */
function runChecks(tmp, n) {
  const r = spawnSync(process.execPath, [RUNNER, String(n)], {
    encoding: 'utf8',
    env: { ...process.env, TMPDIR: tmp }
  });
  if (r.status !== 0) throw new Error(`runner en échec (${r.status}) : ${r.stderr}`);
  return JSON.parse(r.stdout);
}

/** @param {string} pool @param {string} prefix */
const entries = (pool, prefix) => fs.readdirSync(pool).filter(n => n.startsWith(prefix));

/** @param {string} pool @param {number} count @param {number} ageMs */
function seedIdle(pool, count, ageMs) {
  const t = (Date.now() - ageMs) / 1000;
  for (let i = 0; i < count; i++) {
    const dir = path.join(pool, `idle-seed${i}`);
    fs.mkdirSync(dir);
    fs.utimesSync(dir, t, t);
  }
}

/** @param {{status: string, reason: string}[]} results */
const failures = results => results.filter(r => r.status !== 'ok').map(r => `${r.status} ${r.reason}`);

// (a) Pool vieilli : un profil libre depuis longtemps ne doit pas être jugé abandonné à l'emprunt.
console.log('\n🔹 (a) Pool vieilli, 4 contrôles simultanés');
{
  const { tmp, pool } = freshTmp('a');
  seedIdle(pool, 4, 10 * 60 * 1000);
  const results = runChecks(tmp, 4);
  const bad = failures(results);
  check(bad.length === 0, 'aucun profil supprimé en cours d\'usage, 4 statuts ok', bad.join(' ; '));
  check(entries(pool, 'busy-').length === 0, 'aucun profil busy- ne reste', entries(pool, 'busy-').join(', '));
}

// (b) Profil d'un processus mort : retiré au contrôle suivant.
console.log('\n🔹 (b) Profil busy d\'un processus mort');
{
  const { tmp, pool } = freshTmp('b');
  const dead = spawnSync(process.execPath, ['-e', '']).pid;
  const orphan = `busy-${dead}-orphelin`;
  fs.mkdirSync(path.join(pool, orphan)); // mtime frais : seul le pid mort le désigne
  const results = runChecks(tmp, 1);
  check(failures(results).length === 0, 'le contrôle passe', failures(results).join(' ; '));
  check(!fs.existsSync(path.join(pool, orphan)), `${orphan} est retiré`);
}

// (c) Borne des profils libres : un pool en surplus (deux processus ont rendu un profil de trop)
// revient sous la borne au contrôle suivant.
console.log('\n🔹 (c) Borne des profils libres');
{
  const { tmp, pool } = freshTmp('c');
  seedIdle(pool, POOL_MAX + 2, 0);
  const results = runChecks(tmp, 10);
  check(failures(results).length === 0, '10 statuts ok', failures(results).join(' ; '));
  const idle = entries(pool, 'idle-').length;
  check(idle <= POOL_MAX, `au plus ${POOL_MAX} profils libres après 10 contrôles`, `${idle} profils libres`);
}

// (d) Exclusivité : deux contrôles simultanés n'utilisent jamais le même profil.
console.log('\n🔹 (d) Exclusivité des profils');
{
  const { tmp, pool } = freshTmp('d');
  seedIdle(pool, 2, 0);
  const results = runChecks(tmp, 8);
  const shared = results.filter(r => /profil partagé|verrou disparu/.test(r.reason)).map(r => r.reason);
  check(shared.length === 0, 'aucun profil partagé entre contrôles simultanés', shared.join(' ; '));
  check(failures(results).length === 0, '8 statuts ok', failures(results).join(' ; '));
}

fs.rmSync(WORK, { recursive: true, force: true });
console.log(`\n${passed} réussi(s), ${failed} échec(s)`);
process.exit(failed ? 1 : 0);
