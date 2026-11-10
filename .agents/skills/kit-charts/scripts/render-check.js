/**
 * @file .agents/skills/kit-charts/scripts/render-check.js
 * @description Contrôle du rendu réel d'une page compilée, dans Chrome headless (zéro dépendance npm).
 * Le linter ne lit que la spec ; ce script ouvre la page et lit le statut que le script
 * d'initialisation compilé pose sur le conteneur : data-kc-render = ok | invalid | error.
 *
 * Usage :
 *   node render-check.js output/<slug>/index.html [autres.html...] [--json]
 *   node render-check.js --all-templates [--only id1,id2] [--json]
 *
 * Codes de sortie : 0 tout est rendu, 1 au moins un rendu en échec, 2 Chrome introuvable.
 * Le réseau est requis : Chart.js et ses plugins viennent du CDN épinglé (vendor-pins.js).
 */

'use strict';

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '../../../..');
const REGISTRY_PATH = path.join(ROOT_DIR, '.agents/skills/kit-charts/registry.json');
const VIRTUAL_TIME_BUDGET_MS = 10000;
const PROCESS_TIMEOUT_MS = 45000;
const CONCURRENCY = 4;

/**
 * Trouve un exécutable Chrome ou Chromium : CHROME_PATH d'abord, puis les emplacements usuels.
 * @returns {string|null}
 */
function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  for (const bin of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) {
    const r = spawnSync('which', [bin], { encoding: 'utf8' });
    if (r.status === 0 && r.stdout.trim()) return r.stdout.trim();
  }
  return null;
}

/**
 * Extrait le statut de rendu du DOM sérialisé. Une page à plusieurs graphiques porte un statut
 * par graphique : le pire l'emporte (error > invalid > ok), avec la raison du premier fautif.
 * @param {string} dom
 * @returns {{status: string, reason: string, charts: number}}
 */
function parseRenderStatus(dom) {
  const tags = [...dom.matchAll(/<[^>]*\bdata-kc-render="([^"]*)"[^>]*>/g)];
  if (!tags.length) {
    return { status: 'error', reason: 'aucun statut data-kc-render : le script d\'initialisation ne s\'est pas exécuté', charts: 0 };
  }
  const decode = r => r.replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  const rank = { ok: 0, invalid: 1, error: 2 };
  let worst = tags[0];
  tags.forEach(t => { if ((rank[t[1]] ?? 2) > (rank[worst[1]] ?? 2)) worst = t; });
  const reason = (worst[0].match(/\bdata-kc-error="([^"]*)"/) || [])[1] || '';
  const expected = Number((dom.match(/\bdata-kc-page="(\d+)"/) || [])[1] || tags.length);
  if (expected > tags.length && worst[1] === 'ok') {
    return { status: 'error', reason: `${expected - tags.length} graphique(s) de la page sans statut de rendu`, charts: tags.length };
  }
  const prefix = tags.length > 1 && worst[1] !== 'ok' ? `graphique ${tags.indexOf(worst) + 1}/${tags.length} : ` : '';
  return { status: worst[1], reason: reason ? prefix + decode(reason) : '', charts: tags.length };
}

// Profils Chrome réutilisés d'un contrôle à l'autre (un profil neuf coûte cher à créer).
// Exclusivité sans verrou : un profil libre `idle-*` est pris par un renommage atomique en
// `busy-<pid>-*` ; deux contrôles simultanés ne peuvent pas gagner le même renommage. Au plus
// PROFILE_POOL_MAX profils libres, cache disque borné : le dossier ne grossit pas sans fin.
const PROFILE_POOL_DIR = path.join(os.tmpdir(), 'kc-chrome-profiles');
const PROFILE_POOL_MAX = CONCURRENCY;
const DISK_CACHE_BYTES = 50 * 1024 * 1024;

/** Le processus pid tourne-t-il encore ? @param {number} pid */
function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
}

/** Retire les profils `busy-*` laissés par un contrôle interrompu (processus mort ou trop vieux). */
function sweepAbandonedProfiles(entries) {
  for (const name of entries) {
    const m = name.match(/^busy-(\d+)-/);
    if (!m) continue;
    const dir = path.join(PROFILE_POOL_DIR, name);
    try {
      const old = Date.now() - fs.statSync(dir).mtimeMs > 2 * PROCESS_TIMEOUT_MS;
      if (!isAlive(Number(m[1])) || old) fs.rmSync(dir, { recursive: true, force: true });
    } catch (e) { /* déjà retiré par un autre contrôle */ }
  }
}

/**
 * Vrai dossier (pas un lien), à l'utilisateur courant et, si demandé, fermé au groupe et aux autres.
 * Sous Windows (pas de `getuid`), seul le type est vérifié : droits POSIX absents.
 * @param {string} dir @param {boolean} privateMode
 */
function isOwnDir(dir, privateMode) {
  const st = fs.lstatSync(dir);
  if (!st.isDirectory()) return false;
  if (typeof process.getuid !== 'function') return true;
  return st.uid === process.getuid() && (!privateMode || (st.mode & 0o077) === 0);
}

/**
 * Crée le pool en 0o700, ou vérifie celui qui existe. Le dossier temporaire est partagé sous Linux :
 * un pool préparé par un autre compte (lien, propriétaire, droits ouverts) n'est jamais utilisé.
 * @returns {boolean} le pool est sûr
 */
function openPool() {
  try {
    const created = fs.mkdirSync(PROFILE_POOL_DIR, { recursive: true, mode: 0o700 });
    if (!created && typeof process.getuid === 'function') {
      // Pool créé en 0o755 par une version antérieure : resserré s'il est à nous et que personne
      // d'autre n'a pu y écrire. Un pool ouvert en écriture (0o777) reste refusé.
      const st = fs.lstatSync(PROFILE_POOL_DIR);
      if (st.isDirectory() && st.uid === process.getuid() && (st.mode & 0o077) !== 0 && (st.mode & 0o022) === 0) {
        fs.chmodSync(PROFILE_POOL_DIR, 0o700);
      }
    }
    return isOwnDir(PROFILE_POOL_DIR, true);
  } catch (e) {
    return false;
  }
}

/** Emprunte un profil libre, ou en crée un. @returns {string} dossier du profil, à usage exclusif */
function acquireProfile() {
  // Pool refusé : profil neuf et privé, supprimé après usage (releaseProfile).
  if (!openPool()) return fs.mkdtempSync(path.join(os.tmpdir(), 'kc-profile-'));
  const entries = fs.readdirSync(PROFILE_POOL_DIR);
  sweepAbandonedProfiles(entries);
  for (const name of entries.filter(n => n.startsWith('idle-'))) {
    const busy = path.join(PROFILE_POOL_DIR, `busy-${process.pid}-${crypto.randomBytes(6).toString('hex')}`);
    const idle = path.join(PROFILE_POOL_DIR, name);
    try {
      if (!isOwnDir(idle, false)) continue; // lien ou entrée étrangère : jamais empruntée
      // Le renommage garde le mtime : sans ce rafraîchissement, un profil libre depuis longtemps
      // serait jugé « trop vieux » dès l'emprunt et supprimé par un balayage voisin. Rafraîchi
      // avant le renommage, il n'existe jamais de `busy-*` vieilli, même un instant.
      const now = new Date();
      fs.utimesSync(idle, now, now);
      fs.renameSync(idle, busy);
      return busy;
    } catch (e) { /* pris par un autre contrôle : profil suivant */ }
  }
  return fs.mkdtempSync(path.join(PROFILE_POOL_DIR, `busy-${process.pid}-`));
}

/** Rend le profil au pool, ou le supprime (contrôle en échec, pool plein). */
function releaseProfile(profile, reusable) {
  if (path.dirname(profile) !== PROFILE_POOL_DIR) reusable = false; // profil de repli, hors du pool
  try {
    const idle = fs.readdirSync(PROFILE_POOL_DIR).filter(n => n.startsWith('idle-')).length;
    if (reusable && idle < PROFILE_POOL_MAX) {
      fs.renameSync(profile, profile.replace(/busy-(\d+)-([^/\\]+)$/, 'idle-$2'));
      return;
    }
  } catch (e) { /* repli : suppression */ }
  fs.rmSync(profile, { recursive: true, force: true });
}

/**
 * Ouvre une page dans Chrome headless et renvoie son statut de rendu.
 * @param {string} chrome - Exécutable
 * @param {string} htmlPath - Page compilée
 * @returns {Promise<{file: string, status: string, reason: string}>}
 */
function checkPage(chrome, htmlPath) {
  const abs = path.resolve(htmlPath);
  const profile = acquireProfile();
  const args = [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--hide-scrollbars', `--user-data-dir=${profile}`, `--disk-cache-size=${DISK_CACHE_BYTES}`,
    `--virtual-time-budget=${VIRTUAL_TIME_BUDGET_MS}`, '--dump-dom', `file://${abs}`
  ];
  return new Promise(resolve => {
    const child = spawn(chrome, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, PROCESS_TIMEOUT_MS);
    child.stdout.on('data', d => { out += d; });
    child.on('error', () => {}); // lancement impossible : traité par 'close' (code non nul, aucune sortie)
    child.on('close', code => {
      clearTimeout(timer);
      releaseProfile(profile, !timedOut && code === 0);
      // Chrome qui ne démarre pas (bac à sable, droits) : la page n'a pas pu être vérifiée, ce n'est
      // pas un défaut de la page. Statut distinct, que l'appelant peut traiter en « non vérifié ».
      if (!out && !timedOut && code !== 0) {
        resolve({ file: abs, status: 'unavailable', reason: `Chrome n'a pas pu démarrer (code ${code})` });
        return;
      }
      const parsed = out ? parseRenderStatus(out) : { status: 'error', reason: 'Chrome n\'a rien renvoyé (délai dépassé ?)' };
      resolve(Object.assign({ file: abs }, parsed));
    });
  });
}

/**
 * Vérifie une liste de pages avec une concurrence bornée.
 */
async function checkPages(chrome, files) {
  const results = new Array(files.length);
  let next = 0;
  const worker = async () => {
    while (next < files.length) {
      const i = next++;
      results[i] = await checkPage(chrome, files[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, files.length) }, worker));
  return results;
}

/**
 * Compile chaque template du registre avec son DEFAULT_DATA fourni comme formattedData
 * (le chemin qu'emprunte un agent) et renvoie les pages produites.
 */
function compileAllTemplates(onlyIds) {
  const { compileChart } = require('./compile-chart.js');
  const registry = JSON.parse(fs.readFileSync(REGISTRY_PATH, 'utf8'));
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kc-render-'));
  const pages = [];
  for (const t of registry.templates) {
    if (onlyIds && !onlyIds.includes(t.id)) continue;
    const mod = require(path.join(ROOT_DIR, t.paths.js));
    const res = compileChart({
      targetTemplateId: t.id,
      layout: { title: t.name, footnote: 'Contrôle de rendu kit-charts' },
      formattedData: mod.DEFAULT_DATA
    }, { strict: false, output: path.join(outDir, t.id, 'index.html') });
    pages.push({ id: t.id, file: res.outputPath });
  }
  return { outDir, pages };
}

async function main() {
  const args = process.argv.slice(2);
  const asJson = args.includes('--json');
  const chrome = findChrome();
  if (!chrome) {
    console.error('Chrome ou Chromium introuvable. Définir CHROME_PATH vers l\'exécutable.');
    process.exit(2);
  }

  let pages;
  let outDir = null;
  if (args.includes('--all-templates')) {
    const onlyIdx = args.indexOf('--only');
    const only = onlyIdx >= 0 ? String(args[onlyIdx + 1] || '').split(',').filter(Boolean) : null;
    const compiled = compileAllTemplates(only);
    pages = compiled.pages;
    outDir = compiled.outDir;
  } else {
    pages = args.filter(a => !a.startsWith('--')).map(f => ({ id: path.basename(path.dirname(path.resolve(f))) + '/' + path.basename(f), file: f }));
  }
  if (pages.length === 0) {
    console.error('Usage : render-check.js <page.html...> | --all-templates [--only id1,id2] [--json]');
    process.exit(2);
  }

  const results = await checkPages(chrome, pages.map(p => p.file));
  const report = results.map((r, i) => ({ id: pages[i].id, status: r.status, reason: r.reason, file: r.file }));
  const failed = report.filter(r => r.status !== 'ok');

  if (asJson) {
    console.log(JSON.stringify({ total: report.length, failed: failed.length, results: report }, null, 2));
  } else {
    report.forEach(r => console.log(`${r.status === 'ok' ? '✅' : '❌'} ${r.id.padEnd(28)} ${r.status}${r.reason ? ' : ' + r.reason : ''}`));
    console.log(`\nRendu réel : ${report.length - failed.length}/${report.length} pages rendues.`);
  }
  if (outDir && failed.length === 0) fs.rmSync(outDir, { recursive: true, force: true });
  else if (outDir) console.error(`Pages en échec conservées dans ${outDir}`);
  process.exit(failed.length ? 1 : 0);
}

if (require.main === module) {
  main();
}

module.exports = { findChrome, checkPage, checkPages, parseRenderStatus, compileAllTemplates };
