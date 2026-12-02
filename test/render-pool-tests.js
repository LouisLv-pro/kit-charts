#!/usr/bin/env node
// @ts-check
/**
 * @file test/render-pool-tests.js
 * @description Tests du pool de profils Chrome et du moteur CDP multi-onglets de render-check.js
 * (docs/specs/sortie-reproductible.md, § 2).
 *
 * Sans vrai Chrome ni réseau : un faux Chrome (script Node parlant le protocole DevTools sur un
 * WebSocket local éphémère) reçoit `--user-data-dir=…`, pose un verrou `kc-lock` dans son profil
 * (échec si le profil est déjà utilisé), enregistre les URL naviguées, vérifie que son profil
 * existe encore à la fermeture (`Browser.close`), et répond aux commandes CDP.
 *
 * Pool isolé : les contrôles tournent dans un processus enfant dont TMPDIR pointe vers un dossier
 * temporaire du test (`os.tmpdir()` suit TMPDIR), donc le pool est `<tmp du test>/kc-chrome-profiles`.
 *
 * Mutations qui font rougir chaque cas :
 * (a) retirer `fs.utimesSync` à l'emprunt : profils âgés supprimés en cours d'usage.
 * (b) remplacer `!isAlive(pid) || old` par `old` : le profil du processus mort reste.
 * (c) retirer `idle < PROFILE_POOL_MAX` dans releaseProfile : > 4 profils libres restent.
 * (d) emprunter un profil libre sans le renommer : verrou `kc-lock` en collision.
 * (e)-(h) sécurité POSIX du dossier de pool (droits 0o777, liens symboliques, mode 0o700).
 * (i) spawner 1 Chrome par page dans checkPages : `chrome-args.log` compte 8 lancements au lieu de 1.
 * (j) revenir à `file://${abs}` : `#` et espace non encodés dans l'URL reçue par `Page.navigate`.
 * (k)-(l) fuite de profil ou de processus Chrome quand Chrome sort en code 21 ou quand `connect()` échoue.
 * (m) `runCli()` in-process sans `process.exit`.
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const RENDER_CHECK = path.join(ROOT, '.agents/skills/kit-charts/scripts/render-check.js');
const EXPORT_CHART = path.join(ROOT, '.agents/skills/kit-charts/scripts/export-chart.js');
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
const FAIL_CHROME = path.join(WORK, 'fail-chrome');
const DEAD_WS_CHROME = path.join(WORK, 'dead-ws-chrome');
const RUNNER = path.join(WORK, 'runner.js');
const CHROME_LOG = path.join(WORK, 'chrome-args.log');
const NAV_LOG = path.join(WORK, 'chrome-nav.log');

// Faux Chrome CDP minimal sur tube POSIX (--remote-debugging-pipe, fd 3 lecture / fd 4 écriture)
// Aucun port TCP ni réseau requis : tourne partout, y compris en bac à sable strict.
fs.writeFileSync(
  FAKE_CHROME,
  `#!${process.execPath}
'use strict';
const fs = require('fs');
const path = require('path');

const arg = process.argv.find(a => a.startsWith('--user-data-dir='));
const dir = arg ? arg.slice('--user-data-dir='.length) : '';
const lock = path.join(dir, 'kc-lock');
let real = '';
try { real = fs.realpathSync(dir); } catch (e) {}
fs.appendFileSync(${JSON.stringify(CHROME_LOG)}, JSON.stringify({ dir, real, pid: process.pid }) + '\\n');

let lockError = '';
try {
  fs.mkdirSync(lock);
} catch (e) {
  lockError = (e.code === 'EEXIST' ? 'profil partagé' : 'profil absent au départ') + ' ' + path.basename(dir);
}

const r = fs.createReadStream(null, { fd: 3 });
const w = fs.createWriteStream(null, { fd: 4 });
let targetSeq = 0;
let buf = Buffer.alloc(0);

const reply = (id, result) => {
  if (!w.destroyed && !w.writableEnded) w.write(JSON.stringify({ id, result }) + '\\0');
};

r.on('data', chunk => {
  buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
  let idx;
  while ((idx = buf.indexOf(0)) >= 0) {
    const raw = buf.subarray(0, idx).toString('utf8');
    buf = buf.subarray(idx + 1);
    if (!raw) continue;
    const msg = JSON.parse(raw);
    if (msg.method === 'Target.createTarget') {
      reply(msg.id, { targetId: 't-' + (++targetSeq) });
    } else if (msg.method === 'Target.attachToTarget') {
      reply(msg.id, { sessionId: 's-' + msg.params.targetId });
    } else if (msg.method === 'Page.navigate') {
      fs.appendFileSync(${JSON.stringify(NAV_LOG)}, JSON.stringify({ url: msg.params.url }) + '\\n');
      reply(msg.id, { frameId: 'f1' });
    } else if (msg.method === 'Runtime.evaluate') {
      setTimeout(() => {
        let st = ['ok', ''];
        if (lockError) st = ['error', lockError];
        else if (!fs.existsSync(dir)) st = ['error', 'profil supprimé pendant usage ' + path.basename(dir)];
        else if (!fs.existsSync(lock)) st = ['error', 'verrou disparu ' + path.basename(dir)];
        reply(msg.id, { result: { value: { ready: true, expected: 1, isDeck: false, statuses: [st] } } });
      }, 80);
    } else if (msg.method === 'Browser.close') {
      if (!lockError && fs.existsSync(lock)) {
        try { fs.rmdirSync(lock); } catch (e) {}
      }
      reply(msg.id, {});
      w.end(() => process.exit(0));
    } else {
      reply(msg.id, {});
    }
  }
});
`,
  { mode: 0o755 }
);

// Faux Chrome qui sort immédiatement en code 21 (bac à sable)
fs.writeFileSync(
  FAIL_CHROME,
  `#!/bin/sh\necho "sandbox: operation not permitted" >&2\nexit 21\n`,
  { mode: 0o755 }
);

// Faux Chrome qui annonce un port WebSocket fermé mais reste vivant (pour tester le nettoyage si connect échoue)
fs.writeFileSync(
  DEAD_WS_CHROME,
  `#!${process.execPath}
const fs = require('fs');
fs.writeFileSync(${JSON.stringify(path.join(WORK, 'dead-ws.pid'))}, String(process.pid));
process.stderr.write('DevTools listening on ws://127.0.0.1:1/devtools/browser/dead\\n');
setInterval(() => {}, 1000);
`,
  { mode: 0o755 }
);

fs.writeFileSync(
  RUNNER,
  `const { checkPage, checkPages } = require(${JSON.stringify(RENDER_CHECK)});
const mode = process.argv[2];
const n = Number(process.argv[3]);
const chrome = process.argv[4] || ${JSON.stringify(FAKE_CHROME)};
const files = process.argv.slice(5);
const list = files.length ? files : Array.from({ length: n }, (_, i) => 'page-' + i + '.html');
const run = async () => {
  if (mode === 'batch') return checkPages(chrome, list);
  // mode 'concurrent' : n processus Chrome concurrents (comme n agents en parallèle)
  const out = new Array(list.length);
  let next = 0;
  const worker = async () => {
    while (next < list.length) {
      const i = next++;
      out[i] = await checkPage(chrome, list[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, list.length) }, worker));
  return out;
};
run().then(r => process.stdout.write(JSON.stringify(r)));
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
 * Lance des contrôles dans un enfant au TMPDIR isolé.
 * @param {string} tmp @param {'concurrent'|'batch'} mode @param {number} n @param {string} [chrome] @param {string[]} [files]
 * @returns {{file: string, status: string, reason: string}[]}
 */
function runChecks(tmp, mode, n, chrome = FAKE_CHROME, files = []) {
  const r = spawnSync(process.execPath, [RUNNER, mode, String(n), chrome, ...files], {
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

/** @param {string} logFile */
function takeLog(logFile) {
  if (!fs.existsSync(logFile)) return [];
  const lines = fs.readFileSync(logFile, 'utf8').trim().split('\n').filter(Boolean);
  fs.rmSync(logFile);
  return lines.map(l => JSON.parse(l));
}

// (a) Pool vieilli : un profil libre depuis longtemps ne doit pas être jugé abandonné à l'emprunt.
console.log('\n🔹 (a) Pool vieilli, 4 contrôles simultanés');
{
  const { tmp, pool } = freshTmp('a');
  seedIdle(pool, 4, 10 * 60 * 1000);
  const results = runChecks(tmp, 'concurrent', 4);
  const bad = failures(results);
  check(bad.length === 0, "aucun profil supprimé en cours d'usage, 4 statuts ok", bad.join(' ; '));
  check(entries(pool, 'busy-').length === 0, 'aucun profil busy- ne reste', entries(pool, 'busy-').join(', '));
}

// (b) Profil d'un processus mort : retiré au contrôle suivant.
console.log("\n🔹 (b) Profil busy d'un processus mort");
{
  const { tmp, pool } = freshTmp('b');
  const dead = spawnSync(process.execPath, ['-e', '']).pid;
  const orphan = `busy-${dead}-orphelin`;
  fs.mkdirSync(path.join(pool, orphan)); // mtime frais : seul le pid mort le désigne
  const results = runChecks(tmp, 'concurrent', 1);
  check(failures(results).length === 0, 'le contrôle passe', failures(results).join(' ; '));
  check(!fs.existsSync(path.join(pool, orphan)), `${orphan} est retiré`);
}

// (c) Borne des profils libres : un pool en surplus revient sous la borne au contrôle suivant.
console.log('\n🔹 (c) Borne des profils libres');
{
  const { tmp, pool } = freshTmp('c');
  seedIdle(pool, POOL_MAX + 2, 0);
  const results = runChecks(tmp, 'concurrent', 10);
  check(failures(results).length === 0, '10 statuts ok', failures(results).join(' ; '));
  const idle = entries(pool, 'idle-').length;
  check(idle <= POOL_MAX, `au plus ${POOL_MAX} profils libres après 10 contrôles`, `${idle} profils libres`);
}

// (d) Exclusivité : deux contrôles simultanés n'utilisent jamais le même profil.
console.log('\n🔹 (d) Exclusivité des profils');
{
  const { tmp, pool } = freshTmp('d');
  seedIdle(pool, 2, 0);
  const results = runChecks(tmp, 'concurrent', 8);
  const shared = results.filter(r => /profil partagé|verrou disparu/.test(r.reason)).map(r => r.reason);
  check(shared.length === 0, 'aucun profil partagé entre contrôles simultanés', shared.join(' ; '));
  check(failures(results).length === 0, '8 statuts ok', failures(results).join(' ; '));
}

// (e) à (h) : sécurité du pool (dossier temporaire partagé sous Linux). Droits POSIX requis.
/** @param {string} real @param {string} dir */
const inside = (real, dir) => real.startsWith(fs.realpathSync(dir) + path.sep);
/** Entrées du TMPDIR isolé autres que le pool (un profil de repli oublié s'y verrait). @param {string} tmp */
const leftovers = tmp => fs.readdirSync(tmp).filter(n => n !== 'kc-chrome-profiles');

if (process.platform === 'win32') {
  console.log('\n🔹 (e) à (h) ignorés sous Windows : droits POSIX absents');
} else {
  // (e) Pool préparé par un autre compte, droits ouverts : pas utilisé, profil privé de repli.
  console.log('\n🔹 (e) Pool aux droits ouverts');
  {
    const { tmp, pool } = freshTmp('e');
    fs.chmodSync(pool, 0o777);
    takeLog(CHROME_LOG);
    const results = runChecks(tmp, 'concurrent', 1);
    const got = takeLog(CHROME_LOG);
    check(failures(results).length === 0, 'statut ok', failures(results).join(' ; '));
    check(
      got.length === 1 && got.every(g => g.real && !inside(g.real, pool)),
      'le profil reçu par Chrome est hors du pool',
      JSON.stringify(got)
    );
    check(leftovers(tmp).length === 0, 'le profil de repli est supprimé après usage', leftovers(tmp).join(', '));
  }

  // (f) Pool remplacé par un lien symbolique : pas suivi, rien n'est écrit dans la cible.
  console.log('\n🔹 (f) Pool en lien symbolique');
  {
    const tmp = path.join(WORK, 'f');
    const target = path.join(WORK, 'f-cible');
    fs.mkdirSync(tmp);
    fs.mkdirSync(target, { mode: 0o700 });
    fs.symlinkSync(target, path.join(tmp, 'kc-chrome-profiles'));
    takeLog(CHROME_LOG);
    const results = runChecks(tmp, 'concurrent', 1);
    const got = takeLog(CHROME_LOG);
    check(failures(results).length === 0, 'statut ok', failures(results).join(' ; '));
    check(
      got.length === 1 && got.every(g => g.real && !inside(g.real, target)),
      'le profil reçu par Chrome est hors de la cible du lien',
      JSON.stringify(got)
    );
    check(fs.readdirSync(target).length === 0, "rien n'est écrit dans la cible", fs.readdirSync(target).join(', '));
    check(leftovers(tmp).length === 0, 'le profil de repli est supprimé après usage', leftovers(tmp).join(', '));
  }

  // (g) Entrée idle-* en lien symbolique vers un dossier extérieur : pas empruntée.
  console.log('\n🔹 (g) Profil libre en lien symbolique');
  {
    const { tmp, pool } = freshTmp('g');
    fs.chmodSync(pool, 0o700);
    const target = path.join(WORK, 'g-cible');
    fs.mkdirSync(target, { mode: 0o700 });
    const t = (Date.now() - 60 * 60 * 1000) / 1000;
    fs.utimesSync(target, t, t);
    const mtimeBefore = fs.statSync(target).mtimeMs;
    fs.symlinkSync(target, path.join(pool, 'idle-piege'));
    takeLog(CHROME_LOG);
    const results = runChecks(tmp, 'concurrent', 1);
    const got = takeLog(CHROME_LOG);
    check(failures(results).length === 0, 'statut ok', failures(results).join(' ; '));
    check(
      got.length === 1 && got.every(g => g.real && g.real !== fs.realpathSync(target) && inside(g.real, pool)),
      'Chrome reçoit un profil du pool, pas la cible du lien',
      JSON.stringify(got)
    );
    check(
      fs.readdirSync(target).length === 0 && fs.statSync(target).mtimeMs === mtimeBefore,
      "la cible du lien n'est pas modifiée"
    );
  }

  // (h) Cas normal : le pool créé par le contrôle est privé (0o700).
  console.log('\n🔹 (h) Pool créé en 0o700');
  {
    const tmp = path.join(WORK, 'h');
    fs.mkdirSync(tmp);
    const results = runChecks(tmp, 'concurrent', 1);
    check(failures(results).length === 0, 'statut ok', failures(results).join(' ; '));
    const mode = fs.lstatSync(path.join(tmp, 'kc-chrome-profiles')).mode & 0o777;
    check(mode === 0o700, 'le dossier du pool a le mode 0o700', mode.toString(8));
    takeLog(CHROME_LOG);
  }
}

// (i) Réutilisation CDP multi-onglets : 8 pages dans checkPages = 1 seule instance Chrome.
console.log('\n🔹 (i) checkPages CDP multi-onglets (1 Chrome pour 8 pages)');
{
  const { tmp, pool } = freshTmp('i');
  takeLog(CHROME_LOG);
  takeLog(NAV_LOG);
  const results = runChecks(tmp, 'batch', 8);
  const launches = takeLog(CHROME_LOG);
  const navs = takeLog(NAV_LOG);
  check(failures(results).length === 0 && results.length === 8, '8 pages vérifiées ok', failures(results).join(' ; '));
  check(launches.length === 1, `1 seule instance Chrome lancée pour 8 pages (reçu ${launches.length})`);
  check(navs.length === 8, `8 navigations CDP exécutées (reçu ${navs.length})`);
  check(entries(pool, 'busy-').length === 0, 'aucun profil busy- restant après le lot', entries(pool, 'busy-').join(', '));
}

// (j) Encodage pathToFileURL : espaces, #, ?, % correctement encodés dans Page.navigate.
console.log('\n🔹 (j) Encodage file:// sur chemins avec espaces, # et %');
{
  const { tmp } = freshTmp('j');
  takeLog(NAV_LOG);
  const tricky = path.join(WORK, 'dossier test', 'rapport #1 %20.html');
  const results = runChecks(tmp, 'batch', 1, FAKE_CHROME, [tricky]);
  const navs = takeLog(NAV_LOG);
  const url = navs[0] ? navs[0].url : '';
  check(failures(results).length === 0, 'statut ok sur chemin spécial', failures(results).join(' ; '));
  check(
    url.startsWith('file://') &&
      url.includes('dossier%20test') &&
      url.includes('rapport%20%231%20%2520.html') &&
      !url.includes('#'),
    `URL correctement encodée par pathToFileURL (${url})`
  );
}

// (k) Chrome qui sort en code 21 : statut unavailable et zéro profil busy- résiduel.
console.log('\n🔹 (k) Chrome indisponible (code 21) sans fuite de profil');
{
  const { tmp, pool } = freshTmp('k');
  const results = runChecks(tmp, 'batch', 3, FAIL_CHROME);
  const allUnavail = results.length === 3 && results.every(r => r.status === 'unavailable' && /code 21/.test(r.reason));
  check(allUnavail, '3 pages marquées unavailable (code 21)', JSON.stringify(results));
  check(entries(pool, 'busy-').length === 0, 'aucun profil busy- laissé après échec Chrome', entries(pool, 'busy-').join(', '));
  check(leftovers(tmp).length === 0, 'aucun dossier temporaire laissé hors pool', leftovers(tmp).join(', '));
}

// (l) Échec de connect(wsUrl) dans exportPage : processus Chrome tué et zéro fuite de profil.
console.log('\n🔹 (l) Nettoyage strict si connect(wsUrl) échoue (exportPage)');
{
  const { tmp, pool } = freshTmp('l');
  const dummyHtml = path.join(tmp, 'dummy.html');
  fs.writeFileSync(dummyHtml, '<div data-kc-render="ok"></div>');
  const r = spawnSync(
    process.execPath,
    [
      '-e',
      `const { exportPage } = require(${JSON.stringify(EXPORT_CHART)});
       exportPage(${JSON.stringify(dummyHtml)}, { chrome: ${JSON.stringify(DEAD_WS_CHROME)}, formats: ['png'] })
         .then(() => process.exit(0), e => { process.stdout.write(e.message); process.exit(42); });`
    ],
    { encoding: 'utf8', env: { ...process.env, TMPDIR: tmp } }
  );
  const pidFile = path.join(WORK, 'dead-ws.pid');
  const childPid = fs.existsSync(pidFile) ? Number(fs.readFileSync(pidFile, 'utf8').trim()) : 0;
  let stillAlive = false;
  if (childPid) {
    try {
      process.kill(childPid, 0);
      stillAlive = true;
    } catch (e) {
      stillAlive = false;
    }
  }
  check(r.status === 42, `exportPage rejette proprement sur DevTools mort (code ${r.status} : ${r.stdout})`);
  check(!stillAlive, `processus Chrome enfant nettoyé (pid ${childPid})`);
  check(entries(pool, 'busy-').length === 0, 'aucun profil busy- orphelin dans le pool', entries(pool, 'busy-').join(', '));
  check(
    fs.readdirSync(tmp).filter(n => n.startsWith('kc-export-') || n.startsWith('kc-profile-')).length === 0,
    'aucun dossier kc-export-* ou kc-profile-* fuité'
  );
}

// (m) runCli in-process sans process.exit (render-check et export-chart).
console.log('\n🔹 (m) runCli() in-process sans process.exit');
{
  const { tmp } = freshTmp('m');
  const r = spawnSync(
    process.execPath,
    [
      '-e',
      `const rc = require(${JSON.stringify(RENDER_CHECK)});
       const ex = require(${JSON.stringify(EXPORT_CHART)});
       (async () => {
         const c1 = await rc.runCli(['--help']);
         const c2 = await rc.runCli([]);
         const c3 = await rc.runCli(['--json', 'page-0.html']);
         const c4 = await ex.runCli(['--help']);
         const c5 = await ex.runCli([]);
         process.stdout.write('\\nCODES:' + JSON.stringify([c1, c2, c3, c4, c5]));
       })();`
    ],
    { encoding: 'utf8', env: { ...process.env, TMPDIR: tmp, CHROME_PATH: FAKE_CHROME } }
  );
  const m = r.stdout.match(/CODES:(\[[^\]]+\])/);
  const codes = m ? JSON.parse(m[1]) : null;
  check(
    r.status === 0 && JSON.stringify(codes) === JSON.stringify([0, 2, 0, 0, 2]),
    `runCli retourne les codes attendus [0,2,0,0,2] sans appeler process.exit (reçu ${JSON.stringify(codes)})`,
    r.stderr
  );
}

fs.rmSync(WORK, { recursive: true, force: true });
console.log(`\n${passed} réussi(s), ${failed} échec(s)`);
process.exit(failed ? 1 : 0);
