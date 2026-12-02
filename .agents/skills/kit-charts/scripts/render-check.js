/**
 * @file .agents/skills/kit-charts/scripts/render-check.js
 * @description Contrôle du rendu réel d'une page compilée, dans Chrome headless (zéro dépendance npm).
 * Le linter ne lit que la spec ; ce script ouvre la page via le protocole DevTools (CDP) sur une
 * seule instance Chrome multi-onglets (avec pool de profils réutilisés) et lit le statut que le
 * script d'initialisation compilé pose sur le conteneur : data-kc-render = ok | invalid | error.
 *
 * Usage :
 *   node render-check.js output/<slug>/index.html [autres.html...] [--json]
 *   node render-check.js --all-templates [--only id1,id2] [--json]
 *
 * Codes de sortie : 0 tout est rendu, 1 au moins un rendu en échec, 2 Chrome introuvable.
 * Le réseau est requis pour les pages CDN : Chart.js et ses plugins viennent du CDN épinglé.
 */

'use strict';

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const { spawn, spawnSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '../../../..');
const REGISTRY_PATH = path.join(ROOT_DIR, '.agents/skills/kit-charts/registry.json');
const VIRTUAL_TIME_BUDGET_MS = 10000;
const PROCESS_TIMEOUT_MS = 45000;
const LAUNCH_TIMEOUT_MS = 15000;
const PAGE_TIMEOUT_MS = 15000;
const POLL_INTERVAL_MS = 20;
const COMPLETE_GRACE_MS = 400;
const DECK_READY_GRACE_MS = 2500;
const CONCURRENCY = 4;

const sleep = ms => new Promise(r => setTimeout(r, ms));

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
 * Résume une liste de couples `[status, reason]` en un statut de page unique.
 * Le pire statut l'emporte (`error > invalid > ok`), avec la raison du premier fautif.
 * @param {Array<[string, string]>} statuses
 * @param {number} [expectedCount]
 * @returns {{status: string, reason: string, charts: number}}
 */
function summarizeStatuses(statuses, expectedCount) {
  if (!statuses.length) {
    return {
      status: 'error',
      reason: "aucun statut data-kc-render : le script d'initialisation ne s'est pas exécuté",
      charts: 0
    };
  }
  const rank = { ok: 0, invalid: 1, error: 2 };
  let worstIdx = 0;
  for (let i = 1; i < statuses.length; i++) {
    if ((rank[statuses[i][0]] ?? 2) > (rank[statuses[worstIdx][0]] ?? 2)) worstIdx = i;
  }
  const [worstStatus, worstReason] = statuses[worstIdx];
  const expected = expectedCount > 0 ? expectedCount : statuses.length;
  if (expected > statuses.length && worstStatus === 'ok') {
    return {
      status: 'error',
      reason: `${expected - statuses.length} graphique(s) de la page sans statut de rendu`,
      charts: statuses.length
    };
  }
  const prefix =
    statuses.length > 1 && worstStatus !== 'ok'
      ? `graphique ${worstIdx + 1}/${statuses.length} : `
      : '';
  return {
    status: worstStatus,
    reason: worstReason ? prefix + worstReason : '',
    charts: statuses.length
  };
}

/**
 * Extrait le statut de rendu du DOM sérialisé. Une page à plusieurs graphiques porte un statut
 * par graphique : le pire l'emporte (error > invalid > ok), avec la raison du premier fautif.
 * @param {string} dom
 * @returns {{status: string, reason: string, charts: number}}
 */
function parseRenderStatus(dom) {
  const tags = [...dom.matchAll(/<[^>]*\bdata-kc-render="([^"]*)"[^>]*>/g)];
  if (!tags.length) return summarizeStatuses([], 0);
  const decode = r =>
    r.replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  const statuses = tags.map(t => {
    const err = (t[0].match(/\bdata-kc-error="([^"]*)"/) || [])[1] || '';
    return [t[1], err ? decode(err) : ''];
  });
  const expected = Number((dom.match(/\bdata-kc-page="(\d+)"/) || [])[1] || tags.length);
  return summarizeStatuses(statuses, expected);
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
    } catch (e) {
      /* déjà retiré par un autre contrôle */
    }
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
      if (
        st.isDirectory() &&
        st.uid === process.getuid() &&
        (st.mode & 0o077) !== 0 &&
        (st.mode & 0o022) === 0
      ) {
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
    const busy = path.join(
      PROFILE_POOL_DIR,
      `busy-${process.pid}-${crypto.randomBytes(6).toString('hex')}`
    );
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
    } catch (e) {
      /* pris par un autre contrôle : profil suivant */
    }
  }
  return fs.mkdtempSync(path.join(PROFILE_POOL_DIR, `busy-${process.pid}-`));
}

/** Rend le profil au pool, ou le supprime (contrôle en échec, pool plein). */
function releaseProfile(profile, reusable) {
  if (!profile) return;
  if (path.dirname(profile) !== PROFILE_POOL_DIR) reusable = false; // profil de repli, hors du pool
  try {
    const idle = fs.readdirSync(PROFILE_POOL_DIR).filter(n => n.startsWith('idle-')).length;
    if (reusable && idle < PROFILE_POOL_MAX) {
      fs.renameSync(profile, profile.replace(/busy-(\d+)-([^/\\]+)$/, 'idle-$2'));
      return;
    }
  } catch (e) {
    /* repli : suppression */
  }
  try {
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
  } catch (e) {
    /* déjà supprimé */
  }
}

/**
 * Attend la fin d'un processus enfant (au plus `timeoutMs`), sinon l'interrompt de force.
 * @param {import('child_process').ChildProcess} child
 * @param {number} [timeoutMs]
 */
async function waitExit(child, timeoutMs = 1000) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  await new Promise(resolve => {
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch (e) {
        /* déjà arrêté */
      }
      resolve(null);
    }, timeoutMs);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve(null);
    });
  });
}

/**
 * Lance Chrome headless sur un tube DevTools POSIX (`--remote-debugging-pipe`, fd 3 écriture /
 * fd 4 lecture, messages JSON terminés par NUL) : aucun port TCP ni WebSocket requis, compatible
 * Node >= 18 et bacs à sable sans réseau. Renvoie `{ child, cdp, profile, pooled }`.
 * En cas d'échec ou de délai dépassé, tue Chrome et nettoie le profil sans fuite.
 * @param {string} chrome
 * @param {{pooled?: boolean, profile?: string, timeoutMs?: number}} [opts]
 */
function launchChromePipe(chrome, opts = {}) {
  const pooled = Boolean(opts.pooled);
  const profile =
    opts.profile ||
    (pooled ? acquireProfile() : fs.mkdtempSync(path.join(os.tmpdir(), 'kc-export-')));
  const args = [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    '--remote-debugging-pipe',
    `--user-data-dir=${profile}`,
    '--allow-file-access-from-files'
  ];
  if (pooled) args.push(`--disk-cache-size=${DISK_CACHE_BYTES}`);
  args.push('about:blank');

  const cleanupProfile = () => {
    if (pooled) releaseProfile(profile, false);
    else {
      try {
        fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
      } catch (e) {
        /* déjà supprimé */
      }
    }
  };

  let child;
  try {
    child = spawn(chrome, args, { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
  } catch (e) {
    cleanupProfile();
    return Promise.reject(
      Object.assign(new Error(`Chrome impossible à lancer (${e.message})`), { chromeExitCode: null })
    );
  }

  const writePipe = child.stdio[3];
  const readPipe = child.stdio[4];
  let id = 0;
  let closed = false;
  let buf = Buffer.alloc(0);
  const pending = new Map();

  const rejectAll = reason => {
    const error = reason instanceof Error ? reason : new Error(String(reason));
    for (const { ko } of pending.values()) ko(error);
    pending.clear();
  };

  const cdp = {
    send(method, params = {}, sessionId) {
      return new Promise((ok, ko) => {
        if (closed || !writePipe || writePipe.destroyed || writePipe.writableEnded) {
          ko(new Error('tube DevTools fermé'));
          return;
        }
        const msgId = ++id;
        pending.set(msgId, { ok, ko });
        const payload =
          JSON.stringify(Object.assign({ id: msgId, method, params }, sessionId ? { sessionId } : {})) +
          '\0';
        writePipe.write(payload, err => {
          if (err && pending.has(msgId)) {
            pending.delete(msgId);
            ko(err);
          }
        });
      });
    },
    close() {
      closed = true;
      rejectAll('tube DevTools fermé');
      try {
        if (writePipe && !writePipe.destroyed) writePipe.end();
      } catch (e) {
        /* déjà fermé */
      }
      try {
        if (readPipe && !readPipe.destroyed) readPipe.destroy();
      } catch (e) {
        /* déjà fermé */
      }
    }
  };

  readPipe.on('data', chunk => {
    buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
    let idx;
    while ((idx = buf.indexOf(0)) >= 0) {
      const raw = buf.subarray(0, idx).toString('utf8');
      buf = buf.subarray(idx + 1);
      if (!raw) continue;
      let msg;
      try {
        msg = JSON.parse(raw);
      } catch (e) {
        continue;
      }
      if (msg.id && pending.has(msg.id)) {
        const { ok, ko } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) ko(new Error(msg.error.message));
        else ok(msg.result);
      }
    }
  });
  readPipe.on('error', () => rejectAll('tube DevTools interrompu'));
  writePipe.on('error', () => rejectAll('tube DevTools interrompu'));

  return new Promise((resolve, reject) => {
    let settled = false;
    const fail = error => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cdp.close();
      try {
        if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
      } catch (e) {
        /* déjà arrêté */
      }
      waitExit(child, 500).then(() => {
        cleanupProfile();
        reject(error);
      });
    };
    const timer = setTimeout(() => {
      fail(Object.assign(new Error('Chrome ne répond pas (DevTools)'), { chromeExitCode: null }));
    }, opts.timeoutMs || LAUNCH_TIMEOUT_MS);

    child.on('error', e => {
      fail(
        Object.assign(new Error(`Chrome impossible à lancer (${e.message})`), {
          chromeExitCode: null
        })
      );
    });
    child.on('exit', code => {
      rejectAll(`Chrome s'est arrêté (code ${code})`);
      fail(
        Object.assign(new Error(`Chrome s'est arrêté (code ${code})`), { chromeExitCode: code })
      );
    });

    // Vérifie que Chrome parle effectivement CDP avant de renvoyer la session.
    cdp.send('Browser.getVersion').then(
      () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ child, cdp, profile, pooled });
      },
      err => {
        if (settled) return;
        // Laisser l'événement 'exit' porter le code exact si Chrome vient de se fermer.
        setTimeout(() => {
          if (!settled) {
            fail(
              Object.assign(new Error(err && err.message ? err.message : 'DevTools indisponible'), {
                chromeExitCode: child.exitCode
              })
            );
          }
        }, 30);
      }
    );
  });
}

/**
 * Lance Chrome headless avec le port DevTools, renvoie `{ child, wsUrl, profile, pooled }`.
 * Si `opts.pooled` est vrai, emprunte un profil du pool `kc-chrome-profiles` ; sinon crée un
 * profil jetable (compatible avec les appelants qui le suppriment eux-mêmes).
 * En cas d'échec ou de délai dépassé, tue Chrome et nettoie le profil sans fuite.
 * @param {string} chrome
 * @param {{pooled?: boolean, profile?: string, timeoutMs?: number}} [opts]
 */
function launchChrome(chrome, opts = {}) {
  const pooled = Boolean(opts.pooled);
  const profile =
    opts.profile ||
    (pooled ? acquireProfile() : fs.mkdtempSync(path.join(os.tmpdir(), 'kc-export-')));
  const args = [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    '--allow-file-access-from-files'
  ];
  if (pooled) args.push(`--disk-cache-size=${DISK_CACHE_BYTES}`);
  args.push('about:blank');

  const cleanupProfile = () => {
    if (pooled) releaseProfile(profile, false);
    else {
      try {
        fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
      } catch (e) {
        /* déjà supprimé */
      }
    }
  };

  let child;
  try {
    child = spawn(chrome, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  } catch (e) {
    cleanupProfile();
    return Promise.reject(Object.assign(new Error(`Chrome impossible à lancer (${e.message})`), { chromeExitCode: null }));
  }

  return new Promise((resolve, reject) => {
    let err = '';
    let settled = false;
    const fail = error => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
      } catch (e) {
        /* déjà arrêté */
      }
      waitExit(child, 500).then(() => {
        cleanupProfile();
        reject(error);
      });
    };
    const timer = setTimeout(() => {
      fail(
        Object.assign(new Error('Chrome ne répond pas (DevTools)'), { chromeExitCode: null })
      );
    }, opts.timeoutMs || LAUNCH_TIMEOUT_MS);

    child.stderr.on('data', d => {
      if (settled) return;
      err += d;
      const m = err.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) {
        settled = true;
        clearTimeout(timer);
        resolve({ child, wsUrl: m[1], profile, pooled });
      }
    });
    child.on('error', e => {
      fail(
        Object.assign(new Error(`Chrome impossible à lancer (${e.message})`), {
          chromeExitCode: null
        })
      );
    });
    // chromeExitCode : Chrome n'a pas démarré (bac à sable), distinct d'une erreur de la page.
    child.on('exit', code => {
      fail(
        Object.assign(new Error(`Chrome s'est arrêté (code ${code})`), { chromeExitCode: code })
      );
    });
  });
}

/**
 * Client DevTools minimal : `send(method, params, sessionId)` -> résultat, sessions « flatten ».
 * Rejette proprement les requêtes en attente si la connexion se ferme ou expire.
 * @param {string} wsUrl
 * @param {number} [timeoutMs]
 */
function connect(wsUrl, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const ws = new WebSocket(wsUrl);
    let id = 0;
    const pending = new Map();
    const rejectAll = reason => {
      const error = reason instanceof Error ? reason : new Error(String(reason));
      for (const { ko } of pending.values()) ko(error);
      pending.clear();
    };
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        ws.close();
      } catch (e) {
        /* déjà fermé */
      }
      reject(new Error('délai de connexion DevTools dépassé'));
    }, timeoutMs);

    ws.onmessage = ev => {
      const raw = typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8');
      const msg = JSON.parse(raw);
      if (msg.id && pending.has(msg.id)) {
        const { ok, ko } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) ko(new Error(msg.error.message));
        else ok(msg.result);
      }
    };
    ws.onerror = () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(new Error('connexion DevTools impossible'));
      }
      rejectAll('connexion DevTools interrompue');
    };
    ws.onclose = () => {
      rejectAll('connexion DevTools fermée');
    };
    ws.onopen = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        send(method, params = {}, sessionId) {
          return new Promise((ok, ko) => {
            if (ws.readyState !== WebSocket.OPEN) {
              ko(new Error('connexion DevTools fermée'));
              return;
            }
            const msgId = ++id;
            pending.set(msgId, { ok, ko });
            ws.send(
              JSON.stringify(Object.assign({ id: msgId, method, params }, sessionId ? { sessionId } : {}))
            );
          });
        },
        close() {
          try {
            ws.close();
          } catch (e) {
            /* déjà fermé */
          }
        }
      });
    };
  });
}

/**
 * Ferme proprement une session Chrome CDP (`Browser.close` puis repli SIGKILL) et rend/supprime
 * son profil sans jamais laisser de processus ou dossier orphelin.
 * @param {{child?: any, cdp?: any, profile?: string, pooled?: boolean}} session
 * @param {boolean} [reusable=true]
 */
async function closeChrome(session, reusable = true) {
  if (!session) return;
  const { child, cdp, profile, pooled } = session;
  let graceful = false;
  if (cdp) {
    let closeTimer;
    try {
      await Promise.race([
        cdp.send('Browser.close').then(() => {
          graceful = true;
        }),
        new Promise(r => {
          closeTimer = setTimeout(r, 300);
        })
      ]);
    } catch (e) {
      /* déjà fermé */
    } finally {
      clearTimeout(closeTimer);
    }
    cdp.close();
  }
  if (child && child.exitCode === null && child.signalCode === null) {
    if (graceful) await waitExit(child, 400);
    if (child.exitCode === null && child.signalCode === null) {
      try {
        child.kill('SIGKILL');
      } catch (e) {
        /* déjà arrêté */
      }
      await waitExit(child, 300);
    }
  }
  if (profile) {
    if (pooled) releaseProfile(profile, reusable && (!child || child.exitCode === 0));
    else {
      try {
        fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
      } catch (e) {
        /* déjà supprimé */
      }
    }
  }
}

/** Expression évaluée dans chaque onglet pour lire les statuts `data-kc-render` sans sérialiser le DOM. */
const READ_RENDER_STATUS_EXPR = `(function () {
  var ready = document.readyState === 'complete';
  var nodes = Array.prototype.slice.call(document.querySelectorAll('[data-kc-render]'));
  var page = document.querySelector('[data-kc-page]');
  var expected = page ? Number(page.getAttribute('data-kc-page')) : 1;
  var isDeck = Boolean(document.querySelector('[data-kc-deck]'));
  return {
    ready: ready,
    expected: expected,
    isDeck: isDeck,
    statuses: nodes.map(function (x) {
      return [x.getAttribute('data-kc-render') || '', x.getAttribute('data-kc-error') || ''];
    })
  };
})()`;

/**
 * Vérifie une page dans un onglet dédié d'une instance Chrome CDP déjà lancée.
 * @param {any} cdp
 * @param {string} htmlPath
 * @returns {Promise<{file: string, status: string, reason: string, charts: number}>}
 */
async function checkTab(cdp, htmlPath) {
  const abs = path.resolve(htmlPath);
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  try {
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const send = (m, p) => cdp.send(m, p, sessionId);

    const nav = await send('Page.navigate', { url: pathToFileURL(abs).href });
    if (nav && nav.errorText) {
      return {
        file: abs,
        status: 'error',
        reason: `chargement impossible (${nav.errorText})`,
        charts: 0
      };
    }

    const deadline = Date.now() + PAGE_TIMEOUT_MS;
    let readySince = 0;
    let lastSnap = null;
    while (Date.now() < deadline) {
      const ev = await send('Runtime.evaluate', {
        expression: READ_RENDER_STATUS_EXPR,
        returnByValue: true
      }).catch(() => null);
      const snap = ev && !ev.exceptionDetails && ev.result ? ev.result.value : null;
      if (snap) {
        lastSnap = snap;
        const needed = Math.max(1, snap.expected || 1);
        if (snap.ready && snap.statuses.length >= needed) {
          return Object.assign({ file: abs }, summarizeStatuses(snap.statuses, snap.expected));
        }
        if (snap.ready) {
          if (!readySince) readySince = Date.now();
          const grace = snap.isDeck ? DECK_READY_GRACE_MS : COMPLETE_GRACE_MS;
          if (Date.now() - readySince >= grace) {
            return Object.assign({ file: abs }, summarizeStatuses(snap.statuses, snap.expected));
          }
        }
      }
      await sleep(POLL_INTERVAL_MS);
    }

    if (lastSnap) {
      return Object.assign({ file: abs }, summarizeStatuses(lastSnap.statuses, lastSnap.expected));
    }
    return { file: abs, status: 'error', reason: 'Chrome n\'a pas répondu dans le délai', charts: 0 };
  } finally {
    await cdp.send('Target.closeTarget', { targetId }).catch(() => {});
  }
}

/**
 * Repli `--dump-dom` pour les environnements Node < 22 sans `WebSocket` global.
 * @param {string} chrome
 * @param {string} htmlPath
 */
function checkPageDumpDom(chrome, htmlPath) {
  const abs = path.resolve(htmlPath);
  const profile = acquireProfile();
  const args = [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    `--user-data-dir=${profile}`,
    `--disk-cache-size=${DISK_CACHE_BYTES}`,
    `--virtual-time-budget=${VIRTUAL_TIME_BUDGET_MS}`,
    '--dump-dom',
    pathToFileURL(abs).href
  ];
  return new Promise(resolve => {
    const child = spawn(chrome, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, PROCESS_TIMEOUT_MS);
    child.stdout.on('data', d => {
      out += d;
    });
    child.on('error', () => {});
    child.on('close', code => {
      clearTimeout(timer);
      releaseProfile(profile, !timedOut && code === 0);
      if (!out && !timedOut && code !== 0) {
        resolve({
          file: abs,
          status: 'unavailable',
          reason: `Chrome n'a pas pu démarrer (code ${code})`,
          charts: 0
        });
        return;
      }
      const parsed = out
        ? parseRenderStatus(out)
        : { status: 'error', reason: "Chrome n'a rien renvoyé (délai dépassé ?)", charts: 0 };
      resolve(Object.assign({ file: abs }, parsed));
    });
  });
}

/**
 * Vérifie une liste de pages sur une seule instance Chrome CDP multi-onglets (concurrence bornée).
 * Réutilise un profil du pool `kc-chrome-profiles` pour toute la durée du lot.
 * @param {string} chrome
 * @param {string[]} files
 * @returns {Promise<Array<{file: string, status: string, reason: string, charts: number}>>}
 */
async function checkPages(chrome, files) {
  if (!files.length) return [];
  const usePipe = process.platform !== 'win32';
  if (!usePipe && typeof WebSocket !== 'function') {
    const results = new Array(files.length);
    let next = 0;
    const worker = async () => {
      while (next < files.length) {
        const i = next++;
        results[i] = await checkPageDumpDom(chrome, files[i]);
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, files.length) }, worker));
    return results;
  }

  let session;
  try {
    session = usePipe
      ? await launchChromePipe(chrome, { pooled: true })
      : await launchChrome(chrome, { pooled: true });
  } catch (err) {
    const reason =
      err.chromeExitCode !== undefined
        ? `Chrome n'a pas pu démarrer (code ${err.chromeExitCode})`
        : err.message;
    return files.map(f => ({ file: path.resolve(f), status: 'unavailable', reason, charts: 0 }));
  }

  let reusable = false;
  try {
    if (!session.cdp) session.cdp = await connect(session.wsUrl);
    const results = new Array(files.length);
    let next = 0;
    const worker = async () => {
      while (next < files.length) {
        const i = next++;
        try {
          results[i] = await checkTab(session.cdp, files[i]);
        } catch (err) {
          results[i] = {
            file: path.resolve(files[i]),
            status: 'error',
            reason: err && err.message ? err.message : String(err),
            charts: 0
          };
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, files.length) }, worker));
    reusable = true;
    return results;
  } catch (err) {
    return files.map(f => ({
      file: path.resolve(f),
      status: 'unavailable',
      reason: `Chrome DevTools inaccessible (${err.message})`,
      charts: 0
    }));
  } finally {
    await closeChrome(session, reusable);
  }
}

/**
 * Ouvre une page dans Chrome headless (CDP) et renvoie son statut de rendu.
 * @param {string} chrome - Exécutable
 * @param {string} htmlPath - Page compilée
 * @returns {Promise<{file: string, status: string, reason: string, charts: number}>}
 */
async function checkPage(chrome, htmlPath) {
  const [res] = await checkPages(chrome, [htmlPath]);
  return res;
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
    const res = compileChart(
      {
        targetTemplateId: t.id,
        layout: { title: t.name, footnote: 'Contrôle de rendu kit-charts' },
        formattedData: mod.DEFAULT_DATA
      },
      { strict: false, output: path.join(outDir, t.id, 'index.html') }
    );
    pages.push({ id: t.id, file: res.outputPath });
  }
  return { outDir, pages };
}

/**
 * Point d'entrée CLI réutilisable in-process (sans `process.exit`).
 * @param {string[]} args
 * @returns {Promise<number>} code de sortie (0, 1 ou 2)
 */
async function runCli(args) {
  const asJson = args.includes('--json');
  if (args.includes('--help') || args.includes('-h')) {
    console.log('Usage : kit-charts check <page.html...> | --all-templates [--only id1,id2] [--json]');
    return 0;
  }
  const chrome = findChrome();
  if (!chrome) {
    console.error("Chrome ou Chromium introuvable. Définir CHROME_PATH vers l'exécutable.");
    return 2;
  }

  let pages;
  let outDir = null;
  if (args.includes('--all-templates')) {
    const onlyIdx = args.indexOf('--only');
    const only =
      onlyIdx >= 0
        ? String(args[onlyIdx + 1] || '')
            .split(',')
            .filter(Boolean)
        : null;
    const compiled = compileAllTemplates(only);
    pages = compiled.pages;
    outDir = compiled.outDir;
  } else {
    const onlyIdx = args.indexOf('--only');
    pages = args
      .filter((a, i) => !a.startsWith('-') && (onlyIdx < 0 || i !== onlyIdx + 1))
      .map(f => ({
        id: path.basename(path.dirname(path.resolve(f))) + '/' + path.basename(f),
        file: f
      }));
  }
  if (pages.length === 0) {
    console.error('Usage : render-check.js <page.html...> | --all-templates [--only id1,id2] [--json]');
    return 2;
  }

  const results = await checkPages(
    chrome,
    pages.map(p => p.file)
  );
  const report = results.map((r, i) => ({
    id: pages[i].id,
    status: r.status,
    reason: r.reason,
    file: r.file
  }));
  const failed = report.filter(r => r.status !== 'ok');

  if (asJson) {
    console.log(JSON.stringify({ total: report.length, failed: failed.length, results: report }, null, 2));
  } else {
    report.forEach(r =>
      console.log(
        `${r.status === 'ok' ? '✅' : '❌'} ${r.id.padEnd(28)} ${r.status}${r.reason ? ' : ' + r.reason : ''}`
      )
    );
    console.log(`\nRendu réel : ${report.length - failed.length}/${report.length} pages rendues.`);
  }
  if (outDir && failed.length === 0) fs.rmSync(outDir, { recursive: true, force: true });
  else if (outDir) console.error(`Pages en échec conservées dans ${outDir}`);
  return failed.length ? 1 : 0;
}

if (require.main === module) {
  runCli(process.argv.slice(2)).then(
    code => {
      process.exitCode = code;
    },
    err => {
      console.error(err && err.stack ? err.stack : err);
      process.exitCode = 1;
    }
  );
}

module.exports = {
  findChrome,
  checkPage,
  checkPages,
  parseRenderStatus,
  summarizeStatuses,
  compileAllTemplates,
  acquireProfile,
  releaseProfile,
  launchChrome,
  launchChromePipe,
  connect,
  closeChrome,
  DISK_CACHE_BYTES,
  runCli
};
