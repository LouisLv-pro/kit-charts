#!/usr/bin/env node
// @ts-check
/**
 * @file test/deck-editor-tests-chrome.js
 * @description Tests E2E réels dans Chrome headless (protocole DevTools, zéro dépendance) du
 * moteur HTML d'édition et de présentation de diaporama kit-charts :
 *   1. Édition directe WYSIWYG + Undo/Redo + Contrôles cognitifs en direct
 *   2. Tableur de données (double-clic, édition, collage TSV Excel → Chart.getChart, Undo) +
 *      bascule vers des templates avancés parmi les 73 (treemap, sankey-diagram)
 *   3. Galerie (ajout rangee-kpi & graphique-commentaire), pellicule, Alt+ArrowUp, masquage,
 *      suppression + Ctrl+Z
 *   4. Changement de style (editorial -> institutionnel -> projection -> lisible AAA) et de thème
 *      (viridis-perceptual, obsidian-okabe-dark) en direct
 *   5. Copier / Coller JSON (fragment aller-retour, alerte « chiffres perdus », dataviz-spec.json)
 *   6. Enregistrement HTML autonome (buildHtml) + réouverture hydratée + export PDF exact
 *   7. Mode présentation complet (F, saut 5+Entrée, Retour arrière, slide masquée sautée, N/P/T/+/-,
 *      G, B/./W, L, Z ×2, R + ! Action + Ajouter à la Conclusion, ?, perte plein écran).
 *
 * Usage : node test/deck-editor-tests-chrome.js   (inclus dans npm run test:deck)
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const SCRIPTS = path.join(ROOT, '.agents/skills/kit-charts/scripts');
const CLI = path.join(ROOT, 'bin/kit-charts.js');
const FIXTURES = path.join(__dirname, 'fixtures/deck');
const { launchChrome, connect } = require(path.join(SCRIPTS, 'export-chart.js'));
const { findChrome } = require(path.join(SCRIPTS, 'render-check.js'));
const { getContrastRatio } = require(path.join(SCRIPTS, 'validate-chart.js'));

let passed = 0;
let failed = 0;

/**
 * @param {boolean} cond
 * @param {string} label
 * @param {string} [detail]
 */
function check(cond, label, detail) {
  if (cond) {
    passed++;
    console.log(`  ✅ [PASS] ${label}`);
  } else {
    failed++;
    console.log(`  ❌ [FAIL] ${label}${detail ? `\n         ${detail}` : ''}`);
  }
}

const sleep = (/** @type {number} */ ms) => new Promise(r => setTimeout(r, ms));
/** @param {any} e */
const firstLine = e => String((e && e.message) || e).split('\n')[0];

const INIT = `(function () {
  window.__kcErrors = [];
  window.__kcAllowNav = false;
  window.addEventListener('beforeunload', function (e) {
    if (window.__kcAllowNav) e.stopImmediatePropagation();
  }, true);
  window.addEventListener('error', function (e) {
    window.__kcErrors.push('exception : ' + (e.message || (e.target && (e.target.src || e.target.href)) || 'ressource'));
  }, true);
  window.addEventListener('unhandledrejection', function (e) {
    window.__kcErrors.push('promesse rejetée : ' + ((e.reason && e.reason.message) || e.reason));
  });
  var origErr = console.error;
  console.error = function () {
    window.__kcErrors.push('console.error : ' + Array.prototype.slice.call(arguments).join(' '));
    return origErr.apply(console, arguments);
  };
})();`;

const KEYS = {
  right: { key: 'ArrowRight', code: 'ArrowRight', vk: 39 },
  left: { key: 'ArrowLeft', code: 'ArrowLeft', vk: 37 },
  up: { key: 'ArrowUp', code: 'ArrowUp', vk: 38 },
  down: { key: 'ArrowDown', code: 'ArrowDown', vk: 40 },
  enter: { key: 'Enter', code: 'Enter', vk: 13, text: '\r' },
  escape: { key: 'Escape', code: 'Escape', vk: 27 },
  backspace: { key: 'Backspace', code: 'Backspace', vk: 8 },
  z: { key: 'z', code: 'KeyZ', vk: 90, text: 'z' },
  Z: { key: 'Z', code: 'KeyZ', vk: 90, text: 'Z' },
  f: { key: 'f', code: 'KeyF', vk: 70, text: 'f' },
  n: { key: 'n', code: 'KeyN', vk: 78, text: 'n' },
  p: { key: 'p', code: 'KeyP', vk: 80, text: 'p' },
  t: { key: 't', code: 'KeyT', vk: 84, text: 't' },
  g: { key: 'g', code: 'KeyG', vk: 71, text: 'g' },
  b: { key: 'b', code: 'KeyB', vk: 66, text: 'b' },
  dot: { key: '.', code: 'Period', vk: 190, text: '.' },
  w: { key: 'w', code: 'KeyW', vk: 87, text: 'w' },
  l: { key: 'l', code: 'KeyL', vk: 76, text: 'l' },
  r: { key: 'r', code: 'KeyR', vk: 82, text: 'r' },
  plus: { key: '+', code: 'Equal', vk: 187, text: '+' },
  minus: { key: '-', code: 'Minus', vk: 189, text: '-' },
  question: { key: '?', code: 'Slash', vk: 191, text: '?' },
  d5: { key: '5', code: 'Digit5', vk: 53, text: '5' }
};
const MOD = { alt: 1, ctrl: 2, meta: 4, shift: 8 };

/**
 * Compte les pages d'un fichier PDF généré par Chrome (`PrintToPDF`).
 * @param {string} pdfPath
 * @returns {number}
 */
function countPdfPages(pdfPath) {
  const buf = fs.readFileSync(pdfPath);
  const str = buf.toString('latin1');
  const m = str.match(/\/Type\s*\/Page\b(?!s)/g);
  return m ? m.length : 0;
}

/** @param {string} deckFile @param {string} out */
function compileDeck(deckFile, out) {
  const r = spawnSync(
    process.execPath,
    [CLI, 'deck', deckFile, '-o', out, '--offline', '--no-check'],
    { cwd: ROOT, encoding: 'utf8', timeout: 180000 }
  );
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

async function main() {
  const chrome = findChrome();
  if (!chrome) {
    console.error('Chrome introuvable : tests E2E éditeur ignorés (CHROME_PATH).');
    process.exit(2);
  }

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kc-deck-editor-chrome-'));
  /** @type {{ child: any, profile: string } | null} */
  let browser = null;

  try {
    console.log('\n🔹 Préparation du diaporama de test (--offline)');
    const deckSrc = path.join(FIXTURES, 'complet/deck.json');
    const outDir = path.join(tmp, 'complet');
    const compiled = compileDeck(deckSrc, outDir);
    check(
      compiled.code === 0,
      'kit-charts deck --offline compile la fixture complet (exit 0)',
      compiled.out.split('\n').slice(0, 4).join(' | ')
    );
    if (compiled.code !== 0) process.exit(1);

    const deckHtml = path.join(outDir, 'index.html');

    const launched = await launchChrome(chrome);
    browser = launched;
    const cdp = await connect(launched.wsUrl);
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const send = (/** @type {string} */ m, /** @type {Object} */ p = {}) =>
      cdp.send(m, p, sessionId);

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => null);
    await send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false
    });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: INIT });

    const ev = async (/** @type {string} */ expression) => {
      const r = await send('Runtime.evaluate', {
        expression,
        returnByValue: true,
        awaitPromise: true
      });
      if (r.exceptionDetails) {
        throw new Error(
          `expression en échec : ${(r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text}`
        );
      }
      return r.result.value;
    };

    const waitFor = async (/** @type {string} */ expression, timeout = 10000) => {
      const deadline = Date.now() + timeout;
      while (Date.now() < deadline) {
        if (await ev(expression).catch(() => false)) return true;
        await sleep(60);
      }
      return false;
    };

    /** @type {string[]} */
    let pageErrors = [];
    const collectErrors = async () => {
      const got = await ev('window.__kcErrors ? window.__kcErrors.splice(0) : []').catch(() => []);
      pageErrors.push(...got);
    };

    const openPage = async (/** @type {string} */ file, hash = '', clearStorage = true) => {
      await collectErrors();
      await ev(`window.__kcAllowNav = true; true`).catch(() => null);
      await send('Page.navigate', { url: 'about:blank' });
      await waitFor(`location.href === 'about:blank' && document.readyState === 'complete'`, 3000);
      await send('Page.navigate', { url: pathToFileURL(file).href + hash });
      const ready = await waitFor(
        `(function () {
          var d = document.querySelector('[data-kc-deck]');
          if (!d || document.readyState !== 'complete') return false;
          var all = document.querySelectorAll('[data-kc-render]');
          var done = Array.prototype.filter.call(all, function (x) {
            return ['ok', 'invalid', 'error'].indexOf(x.getAttribute('data-kc-render')) >= 0;
          }).length;
          return all.length === Number(d.getAttribute('data-kc-page')) && done === all.length && !!document.querySelector('section[aria-current="true"]');
        })()`,
        20000
      );
      if (ready) {
        if (clearStorage) {
          await ev(`(function () {
            try { localStorage.clear(); } catch (e) {}
            var b = document.querySelector('.kc-deck-draft-banner');
            if (b) b.remove();
            return true;
          })()`);
        }
        await ev(
          `document.fonts.ready.then(function () { return new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(r); }); }); })`
        );
      }
      return ready;
    };

    /** @param {keyof typeof KEYS} name @param {number} [modifiers] */
    const press = async (name, modifiers = 0) => {
      const k = KEYS[name];
      const base = {
        key: k.key,
        code: k.code,
        windowsVirtualKeyCode: k.vk,
        nativeVirtualKeyCode: k.vk,
        modifiers
      };
      const useText = k.text && !(modifiers & (MOD.ctrl | MOD.meta | MOD.alt));
      await send(
        'Input.dispatchKeyEvent',
        Object.assign({ type: useText ? 'keyDown' : 'rawKeyDown' }, base, useText ? { text: k.text } : {})
      );
      await send('Input.dispatchKeyEvent', Object.assign({ type: 'keyUp' }, base));
      await sleep(70);
    };

    const click = async (/** @type {string} */ selector, clickCount = 1) => {
      const c = await ev(`(function () {
        var e = document.querySelector(${JSON.stringify(selector)});
        if (!e) return null;
        if (typeof e.scrollIntoView === 'function') e.scrollIntoView({ block: 'center', inline: 'center' });
        var r = e.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      })()`);
      if (!c) throw new Error(`élément introuvable : ${selector}`);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c.x, y: c.y });
      for (let i = 1; i <= clickCount; i++) {
        await send('Input.dispatchMouseEvent', {
          type: 'mousePressed',
          x: c.x,
          y: c.y,
          button: 'left',
          clickCount: i
        });
        await send('Input.dispatchMouseEvent', {
          type: 'mouseReleased',
          x: c.x,
          y: c.y,
          button: 'left',
          clickCount: i
        });
      }
      await sleep(90);
    };

    /** @param {string} title @param {() => Promise<void>} fn */
    const scenario = async (title, fn) => {
      console.log(`\n🔹 ${title}`);
      pageErrors = [];
      try {
        await fn();
      } catch (e) {
        check(false, `${title} : erreur inattendue`, firstLine(e));
      }
      await collectErrors();
      check(
        pageErrors.length === 0,
        `${title} : zéro exception ni console.error`,
        pageErrors.slice(0, 4).join(' | ')
      );
    };

    // =============================================================================================
    // SCÉNARIO 1 : Édition directe WYSIWYG + Undo/Redo + Contrôles cognitifs
    // =============================================================================================
    await scenario('1. Édition directe WYSIWYG + Undo/Redo + Contrôles cognitifs', async () => {
      const ok = await openPage(deckHtml);
      check(ok, 'Page compilée ouverte et prête');

      // Aller sur la première diapositive de preuve graphique
      const proofNum = await ev(`(function () {
        var secs = Array.prototype.slice.call(document.querySelectorAll('section[data-kc-slide]'));
        var target = secs.find(function (s) {
          var g = s.getAttribute('data-kc-gabarit');
          return g === 'graphique' || g === 'graphique-commentaire';
        });
        if (!target) return 0;
        var num = Number(target.getAttribute('data-kc-slide'));
        var btn = document.querySelector('[data-kc-goto="' + num + '"]');
        if (btn) btn.click();
        return num;
      })()`);
      check(proofNum > 0, `Navigation vers la preuve n°${proofNum}`);

      const origTitle = await ev(
        `document.querySelector('section[aria-current="true"] [data-kc-role="title"]').textContent.trim()`
      );
      const editedTitle = 'Les ventes progressent de 24 % au T4 2026';

      // Clic sur le titre -> édition en place -> blur
      await click('section[aria-current="true"] [data-kc-role="title"]');
      const editState = await ev(`(function () {
        var el = document.querySelector('section[aria-current="true"] [data-kc-role="title"]');
        var isEditable = el.isContentEditable;
        el.textContent = ${JSON.stringify(editedTitle)};
        el.blur();
        return {
          isEditable: isEditable,
          stageTitle: el.textContent.trim(),
          filmText: document.querySelector('[data-kc-goto][aria-current="true"]').textContent.trim(),
          stateTitle: JSON.parse(document.getElementById('kc-deck-state').textContent).slides[${proofNum - 1}].title
        };
      })()`);
      check(
        editState.isEditable === true &&
          editState.stageTitle === editedTitle &&
          editState.filmText === `${proofNum}. ${editedTitle}` &&
          editState.stateTitle === editedTitle,
        'Édition WYSIWYG + blur met à jour la scène, la pellicule et #kc-deck-state',
        JSON.stringify(editState)
      );

      // Focus neutre puis Ctrl+Z -> retour titre original ; Ctrl+Maj+Z -> retour titre édité
      await ev(`document.body.focus()`);
      await press('z', MOD.ctrl);
      const afterUndo = await ev(`({
        stageTitle: document.querySelector('section[aria-current="true"] [data-kc-role="title"]').textContent.trim(),
        stateTitle: JSON.parse(document.getElementById('kc-deck-state').textContent).slides[${proofNum - 1}].title
      })`);
      await press('Z', MOD.ctrl | MOD.shift);
      const afterRedo = await ev(`({
        stageTitle: document.querySelector('section[aria-current="true"] [data-kc-role="title"]').textContent.trim(),
        stateTitle: JSON.parse(document.getElementById('kc-deck-state').textContent).slides[${proofNum - 1}].title
      })`);
      check(
        afterUndo.stageTitle === origTitle &&
          afterUndo.stateTitle === origTitle &&
          afterRedo.stageTitle === editedTitle &&
          afterRedo.stateTitle === editedTitle,
        'Ctrl+Z restaure le titre original et Ctrl+Maj+Z rétablit le titre édité',
        JSON.stringify({ origTitle, afterUndo, afterRedo })
      );

      // Titre > 95 caractères -> alerte dans l'onglet Contrôles de l'inspecteur
      const longTitle =
        'Ce titre de diapositive volontairement très long dépasse largement les quatre-vingt-quinze caractères autorisés';
      await click('section[aria-current="true"] [data-kc-role="title"]');
      await ev(`(function () {
        var el = document.querySelector('section[aria-current="true"] [data-kc-role="title"]');
        el.textContent = ${JSON.stringify(longTitle)};
        el.blur();
      })()`);
      await click('[data-kc-inspector-toggle]');
      await click('#kc-insp-tab-controles');
      const longCheck = await ev(`(function () {
        var panel = document.getElementById('kc-insp-panel-controles');
        return panel ? panel.textContent : '';
      })()`);
      check(
        /caractères|90/.test(longCheck),
        'Un titre de > 95 caractères déclenche une alerte dans l’onglet Contrôles',
        longCheck.slice(0, 140)
      );

      // Titre-étiquette (TITLE_IS_TOPIC) -> alerte dans Contrôles
      await click('section[aria-current="true"] [data-kc-role="title"]');
      await ev(`(function () {
        var el = document.querySelector('section[aria-current="true"] [data-kc-role="title"]');
        el.textContent = 'Chiffre d’affaires annuel';
        el.blur();
      })()`);
      const topicCheck = await ev(`(function () {
        var panel = document.getElementById('kc-insp-panel-controles');
        return panel ? panel.textContent : '';
      })()`);
      check(
        /étiquette|constat/i.test(topicCheck),
        'Un titre-étiquette déclenche une alerte TITLE_IS_TOPIC dans l’onglet Contrôles',
        topicCheck.slice(0, 140)
      );
    });

    // =============================================================================================
    // SCÉNARIO 2 : Tableur de données + 73 templates (collage TSV Excel + treemap + sankey)
    // =============================================================================================
    await scenario('2. Tableur de données (TSV Excel, Chart.js, Undo) + templates avancés (73)', async () => {
      const ok = await openPage(deckHtml);
      check(ok, 'Page ouverte pour le scénario Tableur');

      // Sélectionner la première diapositive contenant un canvas catégoriel
      const chartSlideNum = await ev(`(function () {
        var secs = Array.prototype.slice.call(document.querySelectorAll('section[data-kc-slide]'));
        var target = secs.find(function (s) {
          var c = s.querySelector('canvas');
          if (!c || !window.Chart) return false;
          var ch = window.Chart.getChart(c);
          return ch && Array.isArray(ch.data.labels) && ch.data.datasets.length >= 1;
        });
        if (!target) return 0;
        var num = Number(target.getAttribute('data-kc-slide'));
        var btn = document.querySelector('[data-kc-goto="' + num + '"]');
        if (btn) btn.click();
        return num;
      })()`);
      check(chartSlideNum > 0, `Slide avec graphique Chart.js sélectionnée (n°${chartSlideNum})`);

      const beforeData = await ev(`(function () {
        var c = document.querySelector('section[aria-current="true"] canvas');
        var ch = window.Chart.getChart(c);
        return { labels: ch.data.labels.slice(), values: ch.data.datasets[0].data.slice() };
      })()`);

      // Double-clic sur le graphique -> ouverture du <dialog> tableur
      await click('section[aria-current="true"] .kc-slide-chart canvas', 2);
      const sheetOpen = await waitFor(`!!document.querySelector('dialog.kc-dialog[open] .kc-sheet-grid')`, 4000);
      check(sheetOpen, 'Double-clic sur le graphique ouvre la modale <dialog> du tableur');

      // Vérifier que le <dialog> (monté sur body) hérite bien des variables --deck-* (fond opaque + bouton primaire lisible)
      const dialogStyles = await ev(`(function () {
        var dlg = document.querySelector('dialog.kc-dialog[open]');
        var dlgBg = getComputedStyle(dlg).backgroundColor;
        var primaryBtn = dlg.querySelector('.kc-btn--primary');
        var btnBg = primaryBtn ? getComputedStyle(primaryBtn).backgroundColor : '';
        var btnColor = primaryBtn ? getComputedStyle(primaryBtn).color : '';
        return { dlgBg: dlgBg, btnBg: btnBg, btnColor: btnColor };
      })()`);
      const isOpaque = (/** @type {string} */ c) =>
        /^rgb\(/.test(c) || (/^rgba\([^,]+,[^,]+,[^,]+,\s*([0-9.]+)\)/.test(c) && Number(RegExp.$1) >= 0.95);
      check(
        isOpaque(dialogStyles.dlgBg) &&
          isOpaque(dialogStyles.btnBg) &&
          dialogStyles.btnBg !== dialogStyles.btnColor,
        'La modale <dialog> a un fond opaque et son bouton primaire (.kc-btn--primary) est contrasté',
        JSON.stringify(dialogStyles)
      );

      // Réduire la grille à 2 lignes, coller le TSV Excel "Nord\t150\nSud\t280" puis modifier une cellule et Appliquer
      const afterPasteAndApply = await ev(`(function () {
        var dlg = document.querySelector('dialog.kc-dialog[open]');
        var table = dlg.querySelector('.kc-sheet-grid');
        // Supprimer les lignes au-delà de 2 pour que les données finales soient exactement [150, 280]
        var guard = 0;
        while (dlg.querySelectorAll('.kc-sheet-grid tbody tr').length > 2 && guard < 20) {
          var lastCell = dlg.querySelector('.kc-sheet-grid tbody tr:last-child [data-r][data-c="0"]');
          if (!lastCell) break;
          lastCell.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
          var delBtn = Array.prototype.slice.call(dlg.querySelectorAll('button')).find(function (b) {
            return b.textContent.trim() === 'Suppr. ligne';
          });
          if (!delBtn || delBtn.disabled) break;
          delBtn.click();
          guard++;
        }
        // Sélectionner la cellule (1, 0) et déclencher un vrai événement paste TSV Excel
        table = dlg.querySelector('.kc-sheet-grid');
        var cell10 = table.querySelector('[data-r="1"][data-c="0"]');
        cell10.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        table.focus();
        var dt = new DataTransfer();
        dt.setData('text/plain', 'Nord\\t150\\nSud\\t280');
        var pasteEvt = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt });
        dlg.dispatchEvent(pasteEvt);

        // Vérifier que les cellules ont bien reçu 150 et 280 puis cliquer Appliquer
        var applyBtn = Array.prototype.slice.call(dlg.querySelectorAll('button')).find(function (b) {
          return b.textContent.trim() === 'Appliquer';
        });
        applyBtn.click();

        var c = document.querySelector('section[aria-current="true"] canvas');
        var ch = window.Chart.getChart(c);
        return {
          dialogStillOpen: !!document.querySelector('dialog.kc-dialog[open]'),
          labels: ch ? ch.data.labels.slice() : null,
          values: ch && ch.data.datasets[0] ? ch.data.datasets[0].data.slice() : null,
          renderStatus: document.querySelector('section[aria-current="true"] [data-kc-render]').getAttribute('data-kc-render')
        };
      })()`);
      check(
        !afterPasteAndApply.dialogStillOpen &&
          afterPasteAndApply.renderStatus === 'ok' &&
          JSON.stringify(afterPasteAndApply.labels) === JSON.stringify(['Nord', 'Sud']) &&
          JSON.stringify(afterPasteAndApply.values) === JSON.stringify([150, 280]),
        'Collage TSV Excel + Appliquer met à jour Chart.getChart(canvas).data à [150, 280]',
        JSON.stringify(afterPasteAndApply)
      );

      // Ctrl+Z restaure exactement les données précédentes du graphique
      await ev(`document.body.focus()`);
      await press('z', MOD.ctrl);
      const afterUndoChart = await ev(`(function () {
        var c = document.querySelector('section[aria-current="true"] canvas');
        var ch = window.Chart.getChart(c);
        return { labels: ch ? ch.data.labels.slice() : null, values: ch && ch.data.datasets[0] ? ch.data.datasets[0].data.slice() : null };
      })()`);
      check(
        JSON.stringify(afterUndoChart.values) === JSON.stringify(beforeData.values) &&
          JSON.stringify(afterUndoChart.labels) === JSON.stringify(beforeData.labels),
        'Ctrl+Z après tableur restaure exactement les données Chart.js précédentes',
        JSON.stringify({ before: beforeData.values, afterUndo: afterUndoChart.values })
      );

      // Basculer sur des templates avancés parmi les 73 : treemap puis sankey-diagram
      for (const advTemplate of ['treemap', 'sankey-diagram']) {
        await click('section[aria-current="true"] .kc-slide-chart canvas', 2);
        await waitFor(`!!document.querySelector('dialog.kc-dialog[open]')`, 4000);
        const switched = await ev(`(function () {
          var dlg = document.querySelector('dialog.kc-dialog[open]');
          var sel = Array.prototype.slice.call(dlg.querySelectorAll('select')).find(function (s) {
            return Array.prototype.some.call(s.options, function (o) { return o.value === ${JSON.stringify(advTemplate)}; });
          });
          if (!sel) return { found: false };
          sel.value = ${JSON.stringify(advTemplate)};
          sel.dispatchEvent(new Event('change', { bubbles: true }));
          var applyBtn = Array.prototype.slice.call(dlg.querySelectorAll('button')).find(function (b) {
            return b.textContent.trim() === 'Appliquer';
          });
          applyBtn.click();
          var sec = document.querySelector('section[aria-current="true"]');
          var host = sec.querySelector('[data-kc-render]');
          var canvas = sec.querySelector('canvas');
          return {
            found: true,
            render: host ? host.getAttribute('data-kc-render') : null,
            templateId: host ? host.getAttribute('data-template-id') : null,
            canvasW: canvas ? canvas.width : 0,
            canvasH: canvas ? canvas.height : 0
          };
        })()`);
        check(
          switched.found &&
            switched.render === 'ok' &&
            switched.templateId === advTemplate &&
            switched.canvasW > 0 &&
            switched.canvasH > 0,
          `Bascule en direct vers le template avancé « ${advTemplate} » (73 templates) : data-kc-render="ok"`,
          JSON.stringify(switched)
        );
      }
    });

    // =============================================================================================
    // SCÉNARIO 3 : Galerie, pellicule et réordonnancement
    // =============================================================================================
    await scenario('3. Galerie (rangee-kpi & graphique-commentaire), Alt+ArrowUp, masquer, supprimer + Undo', async () => {
      const ok = await openPage(deckHtml);
      check(ok, 'Page ouverte pour le scénario Galerie & Pellicule');

      const initialCount = await ev(`document.querySelectorAll('section[data-kc-slide]').length`);

      // Ajouter une slide rangee-kpi via la galerie
      await click('[data-kc-add-slide]');
      const galleryOpen = await waitFor(`!!document.querySelector('dialog.kc-dialog--gallery[open]')`, 4000);
      check(galleryOpen, 'Bouton + Diapo ouvre la modale Galerie des 12 gabarits');

      await ev(`(function () {
        var dlg = document.querySelector('dialog.kc-dialog--gallery[open]');
        var card = dlg.querySelector('[data-gabarit-id="rangee-kpi"]');
        card.click();
        var quick = Array.prototype.slice.call(dlg.querySelectorAll('button')).find(function (b) {
          return /défaut|Utiliser/i.test(b.textContent);
        });
        if (quick && !quick.hidden) quick.click();
      })()`);
      await sleep(120);

      const afterKpiRow = await ev(`(function () {
        var sec = document.querySelector('section[aria-current="true"]');
        var renders = Array.prototype.slice.call(sec.querySelectorAll('[data-kc-render]')).map(function (el) {
          return el.getAttribute('data-kc-render');
        });
        return {
          count: document.querySelectorAll('section[data-kc-slide]').length,
          gabarit: sec.getAttribute('data-kc-gabarit'),
          renders: renders
        };
      })()`);
      check(
        afterKpiRow.count === initialCount + 1 &&
          afterKpiRow.gabarit === 'rangee-kpi' &&
          afterKpiRow.renders.length >= 2 &&
          afterKpiRow.renders.every(r => r === 'ok'),
        'Ajout d’une slide rangee-kpi via Galerie : tous les KPI rendus (data-kc-render="ok")',
        JSON.stringify(afterKpiRow)
      );

      // Ajouter une slide graphique-commentaire via la galerie
      await click('[data-kc-add-slide]');
      await waitFor(`!!document.querySelector('dialog.kc-dialog--gallery[open]')`, 4000);
      await ev(`(function () {
        var dlg = document.querySelector('dialog.kc-dialog--gallery[open]');
        dlg.querySelector('[data-gabarit-id="graphique-commentaire"]').click();
        var tplCard = dlg.querySelector('[data-template-id="line-chart"]');
        if (tplCard) tplCard.click();
      })()`);
      await sleep(120);

      const afterGraphComment = await ev(`(function () {
        var sec = document.querySelector('section[aria-current="true"]');
        var r = sec.querySelector('[data-kc-render]');
        return {
          count: document.querySelectorAll('section[data-kc-slide]').length,
          slideNum: Number(sec.getAttribute('data-kc-slide')),
          gabarit: sec.getAttribute('data-kc-gabarit'),
          render: r ? r.getAttribute('data-kc-render') : null
        };
      })()`);
      check(
        afterGraphComment.count === initialCount + 2 &&
          afterGraphComment.gabarit === 'graphique-commentaire' &&
          afterGraphComment.render === 'ok',
        'Ajout d’une slide graphique-commentaire (line-chart) : data-kc-render="ok"',
        JSON.stringify(afterGraphComment)
      );

      // Déplacer vers le haut avec Alt+ArrowUp
      const beforeMovePos = afterGraphComment.slideNum;
      await ev(`document.body.focus()`);
      await press('up', MOD.alt);
      const afterMove = await ev(`(function () {
        var sec = document.querySelector('section[aria-current="true"]');
        return {
          slideNum: Number(sec.getAttribute('data-kc-slide')),
          gabarit: sec.getAttribute('data-kc-gabarit')
        };
      })()`);
      check(
        afterMove.slideNum === beforeMovePos - 1 && afterMove.gabarit === 'graphique-commentaire',
        `Alt+ArrowUp déplace la diapositive de la position ${beforeMovePos} à ${beforeMovePos - 1}`,
        JSON.stringify(afterMove)
      );

      // Masquer la diapositive courante
      await click('[data-kc-film-action="toggle-hide"]');
      const afterHide = await ev(`(function () {
        var sec = document.querySelector('section[aria-current="true"]');
        var num = Number(sec.getAttribute('data-kc-slide'));
        var st = JSON.parse(document.getElementById('kc-deck-state').textContent);
        return {
          attr: sec.getAttribute('data-kc-hidden'),
          stateHidden: st.slides[num - 1].hidden
        };
      })()`);
      check(
        afterHide.attr === 'true' && afterHide.stateHidden === true,
        'Masquer une slide pose hidden: true et data-kc-hidden="true"',
        JSON.stringify(afterHide)
      );

      // Supprimer une slide puis annuler par Ctrl+Z
      const countBeforeDel = await ev(`document.querySelectorAll('section[data-kc-slide]').length`);
      await click('[data-kc-film-action="delete"]');
      const countAfterDel = await ev(`document.querySelectorAll('section[data-kc-slide]').length`);
      await ev(`document.body.focus()`);
      await press('z', MOD.ctrl);
      const countAfterUndoDel = await ev(`document.querySelectorAll('section[data-kc-slide]').length`);
      check(
        countAfterDel === countBeforeDel - 1 && countAfterUndoDel === countBeforeDel,
        'Supprimer une slide décrémente le total et Ctrl+Z la restaure intégralement',
        `avant=${countBeforeDel}, après=${countAfterDel}, aprèsUndo=${countAfterUndoDel}`
      );
    });

    // =============================================================================================
    // SCÉNARIO 4 : Changement de style et de thème en direct
    // =============================================================================================
    await scenario('4. Changement de style (editorial -> institutionnel -> projection -> lisible AAA) et de thème', async () => {
      const ok = await openPage(deckHtml);
      check(ok, 'Page ouverte pour le scénario Apparence');

      // Ouvrir l'inspecteur sur l'onglet Apparence
      await click('[data-kc-inspector-toggle]');
      await click('#kc-insp-tab-apparence');

      const switchStyle = async (/** @type {string} */ styleId) => {
        await ev(`(function () {
          var btn = document.querySelector('#kc-insp-panel-apparence [data-style-id=${JSON.stringify(styleId)}]');
          if (!btn) throw new Error('bouton style introuvable : ' + ${JSON.stringify(styleId)});
          btn.click();
        })()`);
        await ev(
          `new Promise(function (r) { requestAnimationFrame(function () { document.fonts.ready.then(function () { requestAnimationFrame(r); }); }); })`
        );
        return ev(`(function () {
          var st = JSON.parse(document.getElementById('kc-deck-state').textContent);
          var rootCs = getComputedStyle(document.documentElement);
          var deckEl = document.querySelector('[data-kc-deck]');
          var deckCs = getComputedStyle(deckEl);
          var loadedFonts = Array.from(document.fonts)
            .filter(function (f) { return f.status === 'loaded'; })
            .map(function (f) { return f.family.replace(/["']/g, ''); });
          var allOk = Array.prototype.every.call(document.querySelectorAll('[data-kc-render]'), function (el) {
            return el.getAttribute('data-kc-render') === 'ok';
          });
          return {
            style: st.style,
            theme: st.theme,
            colorScheme: document.documentElement.style.colorScheme,
            dsPaper: deckCs.getPropertyValue('--ds-paper').trim(),
            dsInk: deckCs.getPropertyValue('--ds-ink').trim(),
            dsProofMuted: deckCs.getPropertyValue('--ds-proof-muted').trim(),
            kcBg: rootCs.getPropertyValue('--kc-bg').trim(),
            headingFont: deckCs.getPropertyValue('--ds-font-heading').trim(),
            loadedFonts: loadedFonts,
            allOk: allOk
          };
        })()`);
      };

      const sInst = await switchStyle('institutionnel');
      check(
        sInst.style === 'institutionnel' && sInst.allOk && sInst.colorScheme === 'light',
        'Passage editorial -> institutionnel : style appliqué et graphiques redessinés (ok)',
        JSON.stringify({ style: sInst.style, scheme: sInst.colorScheme, font: sInst.headingFont })
      );

      const sProj = await switchStyle('projection');
      check(
        sProj.style === 'projection' &&
          sProj.colorScheme === 'dark' &&
          (sProj.theme === 'nord-cognitive-dark' || sProj.theme === 'obsidian-okabe-dark') &&
          sProj.loadedFonts.length > 0 &&
          sProj.allOk,
        'Passage -> projection : bascule auto thème sombre + colorScheme="dark" + polices WOFF2 chargées',
        JSON.stringify({
          style: sProj.style,
          theme: sProj.theme,
          scheme: sProj.colorScheme,
          fonts: sProj.loadedFonts.slice(0, 4)
        })
      );

      const sLis = await switchStyle('lisible');
      const lisibleInkRatio = getContrastRatio(sLis.dsInk, sLis.dsPaper);
      const lisibleMutedRatio = getContrastRatio(sLis.dsProofMuted, sLis.kcBg);
      check(
        sLis.style === 'lisible' &&
          sLis.colorScheme === 'light' &&
          lisibleInkRatio >= 7 &&
          lisibleMutedRatio >= 7 &&
          sLis.allOk,
        `Passage -> lisible : retour clair + contraste AAA >= 7:1 (ink=${lisibleInkRatio.toFixed(2)}, muted=${lisibleMutedRatio.toFixed(2)})`,
        JSON.stringify({ style: sLis.style, theme: sLis.theme, scheme: sLis.colorScheme })
      );

      // Changement de thèmes : viridis-perceptual puis obsidian-okabe-dark
      const switchTheme = async (/** @type {string} */ themeId) => {
        await ev(`(function () {
          var btn = document.querySelector('#kc-insp-panel-apparence [data-theme-id=${JSON.stringify(themeId)}]');
          if (!btn) throw new Error('bouton thème introuvable : ' + ${JSON.stringify(themeId)});
          btn.click();
        })()`);
        await sleep(120);
        return ev(`(function () {
          var st = JSON.parse(document.getElementById('kc-deck-state').textContent);
          var rootCs = getComputedStyle(document.documentElement);
          var deckCs = getComputedStyle(document.querySelector('[data-kc-deck]'));
          var allOk = Array.prototype.every.call(document.querySelectorAll('[data-kc-render]'), function (el) {
            return el.getAttribute('data-kc-render') === 'ok';
          });
          return {
            theme: st.theme,
            style: st.style,
            colorScheme: document.documentElement.style.colorScheme,
            kcFocal: rootCs.getPropertyValue('--kc-focal').trim(),
            dsAccent: deckCs.getPropertyValue('--ds-accent').trim(),
            allOk: allOk
          };
        })()`);
      };

      const tViridis = await switchTheme('viridis-perceptual');
      const tObsidian = await switchTheme('obsidian-okabe-dark');
      check(
        tViridis.theme === 'viridis-perceptual' &&
          tViridis.colorScheme === 'light' &&
          tViridis.allOk &&
          tObsidian.theme === 'obsidian-okabe-dark' &&
          tObsidian.colorScheme === 'dark' &&
          tObsidian.kcFocal !== tViridis.kcFocal &&
          tObsidian.allOk,
        'Changement de thème (viridis-perceptual -> obsidian-okabe-dark) met à jour --kc-*/--ds-* et redessine sans erreur',
        JSON.stringify({ tViridis, tObsidian })
      );
    });

    // =============================================================================================
    // SCÉNARIO 5 : Copier / Coller JSON (fragment, chiffres perdus, dataviz-spec.json)
    // =============================================================================================
    await scenario('5. Copier / Coller JSON (fragment, garde-fou chiffres perdus, dataviz-spec.json)', async () => {
      const ok = await openPage(deckHtml);
      check(ok, 'Page ouverte pour le scénario Copier/Coller JSON');

      // Aller sur une slide de preuve contenant des chiffres
      const targetNum = await ev(`(function () {
        var secs = Array.prototype.slice.call(document.querySelectorAll('section[data-kc-slide]'));
        var target = secs.find(function (s) {
          var g = s.getAttribute('data-kc-gabarit');
          return g === 'graphique' || g === 'graphique-commentaire';
        });
        var num = Number(target.getAttribute('data-kc-slide'));
        document.querySelector('[data-kc-goto="' + num + '"]').click();
        return num;
      })()`);

      // Mettre un chiffre unique dans le titre pour tester le garde-fou « chiffres perdus »
      await click('section[aria-current="true"] [data-kc-role="title"]');
      await ev(`(function () {
        var el = document.querySelector('section[aria-current="true"] [data-kc-role="title"]');
        el.textContent = 'La marge atteint 77,4 % sur le périmètre cible';
        el.blur();
      })()`);

      // Intercepter navigator.clipboard.writeText pour capturer le fragment copié
      await ev(`(function () {
        window.__copiedText = '';
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: { writeText: function (txt) { window.__copiedText = txt; return Promise.resolve(); } }
        });
      })()`);

      await click('[data-kc-film-action="copy-json"]');
      await sleep(80);
      const copied = await ev(`window.__copiedText`);
      const parsedCopied = JSON.parse(copied);
      check(
        parsedCopied.format === 'kit-charts-slides' &&
          Array.isArray(parsedCopied.slides) &&
          parsedCopied.slides.length === 1 &&
          parsedCopied.slides[0].id === undefined,
        'Copier JSON produit un fragment kit-charts-slides propre sans id interne',
        copied.slice(0, 140)
      );

      // Modifier le titre dans le fragment (en retirant le chiffre unique 77,4 %) et coller en remplacement
      parsedCopied.slides[0].title = 'La marge progresse nettement sur tout le périmètre';
      await click('[data-kc-film-action="paste-json"]');
      const pasteOpen = await waitFor(`!!document.querySelector('dialog.kc-dialog--paste[open]')`, 4000);
      check(pasteOpen, 'Coller JSON ouvre la modale <dialog>');

      const replaceCheck = await ev(`(function () {
        var dlg = document.querySelector('dialog.kc-dialog--paste[open]');
        var area = dlg.querySelector('textarea.kc-paste-textarea');
        area.value = ${JSON.stringify(JSON.stringify(parsedCopied, null, 2))};
        area.dispatchEvent(new Event('input', { bubbles: true }));
        var radioReplace = dlg.querySelector('input[type="radio"][value="replace"]');
        radioReplace.checked = true;
        radioReplace.dispatchEvent(new Event('change', { bubbles: true }));
        var feedback = dlg.querySelector('.kc-paste-feedback').textContent;
        var applyBtn = Array.prototype.slice.call(dlg.querySelectorAll('button')).find(function (b) {
          return /Remplacer|Appliquer|Insérer/i.test(b.textContent) && !b.disabled;
        });
        applyBtn.click();
        return {
          feedback: feedback,
          newTitle: document.querySelector('section[aria-current="true"] [data-kc-role="title"]').textContent.trim()
        };
      })()`);
      check(
        /chiffres? perdus?|77,4/i.test(replaceCheck.feedback) &&
          replaceCheck.newTitle === 'La marge progresse nettement sur tout le périmètre',
        'Remplacement JSON affiche l’alerte « chiffres perdus » (77,4) puis applique le nouveau titre',
        JSON.stringify(replaceCheck)
      );

      // Coller une dataviz-spec.json autonome -> nouvelle slide graphique créée et rendue ok
      const standaloneSpec = {
        targetTemplateId: 'bar-chart-horizontal',
        layout: { title: 'La région Nord domine avec 340 k€', subtitle: 'Ventes T4 en k€' },
        colorStrategy: { metricPolarity: 'HIGHER_IS_BETTER' },
        formattedData: {
          labels: ['Nord', 'Sud', 'Est'],
          datasets: [{ label: 'Ventes', data: [340, 265, 190] }]
        }
      };
      const countBeforeSpec = await ev(`document.querySelectorAll('section[data-kc-slide]').length`);
      await click('[data-kc-film-action="paste-json"]');
      await waitFor(`!!document.querySelector('dialog.kc-dialog--paste[open]')`, 4000);
      const specResult = await ev(`(function () {
        var dlg = document.querySelector('dialog.kc-dialog--paste[open]');
        var area = dlg.querySelector('textarea.kc-paste-textarea');
        area.value = ${JSON.stringify(JSON.stringify(standaloneSpec, null, 2))};
        area.dispatchEvent(new Event('input', { bubbles: true }));
        var applyBtn = Array.prototype.slice.call(dlg.querySelectorAll('button')).find(function (b) {
          return /Insérer|Appliquer/i.test(b.textContent) && !b.disabled;
        });
        applyBtn.click();
        var sec = document.querySelector('section[aria-current="true"]');
        var host = sec.querySelector('[data-kc-render]');
        return {
          count: document.querySelectorAll('section[data-kc-slide]').length,
          title: sec.querySelector('[data-kc-role="title"]').textContent.trim(),
          render: host ? host.getAttribute('data-kc-render') : null,
          templateId: host ? host.getAttribute('data-template-id') : null
        };
      })()`);
      check(
        specResult.count === countBeforeSpec + 1 &&
          specResult.title === standaloneSpec.layout.title &&
          specResult.render === 'ok' &&
          specResult.templateId === 'bar-chart-horizontal',
        'Collage d’une dataviz-spec.json crée une nouvelle slide graphique rendue (data-kc-render="ok")',
        JSON.stringify({ targetNum, specResult })
      );
    });

    // =============================================================================================
    // SCÉNARIO 6 : Enregistrement HTML autonome + réouverture hydratée + Export PDF exact
    // =============================================================================================
    await scenario('6. Enregistrement HTML autonome (buildHtml) + réouverture + Export PDF exact', async () => {
      const ok = await openPage(deckHtml);
      check(ok, 'Page ouverte pour le scénario Enregistrement & Export PDF');

      // 1. Modifier le titre de la slide 1, modifier les données d'un graphique, masquer la slide 2,
      //    passer en style projection + thème obsidian-okabe-dark
      const savedPayload = await ev(`(function () {
        // Modifier titre couverture
        var t1 = document.querySelector('section[data-kc-slide="1"] [data-kc-role="title"]');
        t1.click();
        t1.textContent = 'Rapport Autonome Persisté 2026';
        t1.blur();

        // Masquer la diapositive 2
        document.querySelector('[data-kc-goto="2"]').click();
        document.querySelector('[data-kc-film-action="toggle-hide"]').click();

        // Passer en style projection + thème obsidian-okabe-dark via l'inspecteur
        document.querySelector('[data-kc-inspector-toggle]').click();
        document.querySelector('#kc-insp-tab-apparence').click();
        document.querySelector('#kc-insp-panel-apparence [data-style-id="projection"]').click();
        document.querySelector('#kc-insp-panel-apparence [data-theme-id="obsidian-okabe-dark"]').click();

        // Modifier les données du premier graphique catégoriel via l'état sauvegardé
        var st = JSON.parse(document.getElementById('kc-deck-state').textContent);
        var chartSlideIdx = st.slides.findIndex(function (s) {
          return Array.isArray(s.charts) && s.charts.length > 0 && s.charts[0].spec && s.charts[0].spec.formattedData && Array.isArray(s.charts[0].spec.formattedData.labels);
        });
        if (chartSlideIdx >= 0) {
          st.slides[chartSlideIdx].charts[0].spec.formattedData.labels = ['Alpha', 'Bêta'];
          st.slides[chartSlideIdx].charts[0].spec.formattedData.datasets[0].data = [310, 490];
        }
        var html = window.KitChartsDeckStorage.buildHtml(window.KitChartsDeckStorage.sourceHtml(), st);
        var visibleCount = st.slides.filter(function (s) { return !s.hidden; }).length;
        return { html: html, visibleCount: visibleCount, chartSlideNum: chartSlideIdx + 1 };
      })()`);

      const savedFile = path.join(tmp, 'saved-deck.html');
      fs.writeFileSync(savedFile, savedPayload.html, 'utf8');

      // Rouvrir le fichier sauvegardé dans Chrome
      const reopened = await openPage(savedFile);
      check(reopened, 'Fichier HTML enregistré réouvert dans Chrome');

      const hydrated = await ev(`(function () {
        var s1 = document.querySelector('section[data-kc-slide="1"] [data-kc-role="title"]').textContent.trim();
        var s2Hidden = document.querySelector('section[data-kc-slide="2"]').getAttribute('data-kc-hidden');
        var st = JSON.parse(document.getElementById('kc-deck-state').textContent);
        var cSec = document.querySelector('section[data-kc-slide="' + ${savedPayload.chartSlideNum} + '"]');
        var canvas = cSec ? cSec.querySelector('canvas') : null;
        var ch = canvas && window.Chart ? window.Chart.getChart(canvas) : null;
        return {
          hydratedAttr: document.documentElement.getAttribute('data-kc-hydrated'),
          title1: s1,
          s2Hidden: s2Hidden,
          style: st.style,
          theme: st.theme,
          colorScheme: document.documentElement.style.colorScheme,
          chartValues: ch && ch.data.datasets[0] ? ch.data.datasets[0].data.slice() : null
        };
      })()`);
      check(
        hydrated.hydratedAttr === 'true' &&
          hydrated.title1 === 'Rapport Autonome Persisté 2026' &&
          hydrated.s2Hidden === 'true' &&
          hydrated.style === 'projection' &&
          hydrated.theme === 'obsidian-okabe-dark' &&
          hydrated.colorScheme === 'dark' &&
          JSON.stringify(hydrated.chartValues) === JSON.stringify([310, 490]),
        'Réouverture hydratée (data-kc-hydrated="true") : titre, masquage, style/thème sombre et données Chart.js persistés',
        JSON.stringify(hydrated)
      );

      // Export PDF via CLI kit-charts export
      const pdfOutDir = path.join(tmp, 'pdf-out');
      fs.mkdirSync(pdfOutDir, { recursive: true });
      const expRes = spawnSync(
        process.execPath,
        [CLI, 'export', savedFile, '--format', 'pdf', '-o', pdfOutDir],
        { cwd: ROOT, encoding: 'utf8', timeout: 120000 }
      );
      const pdfPath = path.join(pdfOutDir, 'saved-deck.pdf');
      const pages = fs.existsSync(pdfPath) ? countPdfPages(pdfPath) : -1;
      check(
        expRes.status === 0 && pages === savedPayload.visibleCount,
        `kit-charts export --format pdf génère exactement ${savedPayload.visibleCount} pages (slide masquée exclue)`,
        `exit=${expRes.status}, pages=${pages}, attendu=${savedPayload.visibleCount}, out=${(expRes.stderr || expRes.stdout).slice(0, 160)}`
      );
    });

    // =============================================================================================
    // SCÉNARIO 7 : Mode présentation complet
    // =============================================================================================
    await scenario('7. Mode présentation complet (saut, masquée, N/P/T/+/-, G, B/W, L, Z, R + Conclusion, ?, plein écran)', async () => {
      const ok = await openPage(deckHtml);
      check(ok, 'Page ouverte pour le scénario Mode présentation');

      // Refuser requestFullscreen nativement pour un comportement déterministe en headless
      await ev(
        `Element.prototype.requestFullscreen = function () { return Promise.reject(new DOMException('refus', 'NotAllowedError')); }; true`
      );

      // Masquer la diapositive 2 avant d'entrer en présentation pour vérifier qu'elle est sautée
      await ev(`(function () {
        document.querySelector('[data-kc-goto="2"]').click();
        document.querySelector('[data-kc-film-action="toggle-hide"]').click();
        document.querySelector('[data-kc-goto="1"]').click();
        document.body.focus();
      })()`);

      // Entrer en présentation avec F
      await press('f');
      const inPres = await ev(`document.body.getAttribute('data-kc-mode') === 'presentation'`);
      check(inPres, 'Touche F active le mode présentation');

      // Flèche droite depuis slide 1 saute la slide 2 (masquée) -> arrive sur slide 3
      await press('right');
      const afterSkipHidden = await ev(
        `Number(document.querySelector('section[aria-current="true"]').getAttribute('data-kc-slide'))`
      );
      check(
        afterSkipHidden === 3,
        'Navigation en présentation saute automatiquement la slide masquée (1 -> 3)',
        `obtenu slide ${afterSkipHidden}`
      );

      // Saut par numéro 5 + Entrée, puis Retour arrière (va-et-vient)
      await press('d5');
      await press('enter');
      const afterJump5 = await ev(
        `Number(document.querySelector('section[aria-current="true"]').getAttribute('data-kc-slide'))`
      );
      await press('backspace');
      const afterJumpBack = await ev(
        `Number(document.querySelector('section[aria-current="true"]').getAttribute('data-kc-slide'))`
      );
      check(
        afterJump5 >= 5 && afterJumpBack === 3,
        `Saut 5+Entrée (slide ${afterJump5}) puis Retour arrière revient à la slide 3`,
        `jump5=${afterJump5}, back=${afterJumpBack}`
      );

      // Notes (N) + pause chrono (P) + durée prévue (T) + taille notes (+ / -)
      await press('n');
      const notesOpen = await ev(
        `document.querySelector('[data-kc-deck]').classList.contains('kc-present--notes')`
      );
      await press('p');
      const isPaused = await ev(`!document.querySelector('.kc-present-paused').hidden`);
      await press('p'); // reprendre

      await press('t');
      const plannedApplied = await ev(`(function () {
        var inp = document.querySelector('.kc-present-planned input');
        if (!inp) return false;
        inp.value = '15';
        inp.form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        return document.querySelector('.kc-present-clock').textContent.trim();
      })()`);

      const sizeBefore = await ev(
        `getComputedStyle(document.querySelector('.kc-present-notes')).getPropertyValue('--present-notes-size').trim() || getComputedStyle(document.querySelector('.kc-present-notes-text')).fontSize`
      );
      await press('plus');
      const sizeAfterPlus = await ev(
        `getComputedStyle(document.querySelector('.kc-present-notes')).getPropertyValue('--present-notes-size').trim() || getComputedStyle(document.querySelector('.kc-present-notes-text')).fontSize`
      );
      await press('minus');
      const sizeAfterMinus = await ev(
        `getComputedStyle(document.querySelector('.kc-present-notes')).getPropertyValue('--present-notes-size').trim() || getComputedStyle(document.querySelector('.kc-present-notes-text')).fontSize`
      );
      check(
        notesOpen &&
          isPaused &&
          typeof plannedApplied === 'string' &&
          plannedApplied.includes(':') &&
          sizeAfterPlus !== sizeBefore &&
          sizeAfterMinus === sizeBefore,
        'Notes (N), Pause (P), Durée prévue (T=15 min) et Taille notes (+/-) fonctionnent',
        JSON.stringify({ notesOpen, isPaused, plannedApplied, sizeBefore, sizeAfterPlus, sizeAfterMinus })
      );
      await press('n'); // refermer notes

      // Grille (G) cliquable
      await press('g');
      const gridResult = await ev(`(function () {
        var grid = document.querySelector('.kc-present-grid');
        if (!grid || grid.hidden) return { open: false };
        var cells = grid.querySelectorAll('.kc-present-cell');
        if (cells.length >= 4) cells[3].click();
        return {
          open: true,
          cellCount: cells.length,
          closedAfterClick: grid.hidden,
          curSlide: Number(document.querySelector('section[aria-current="true"]').getAttribute('data-kc-slide'))
        };
      })()`);
      check(
        gridResult.open && gridResult.cellCount >= 5 && gridResult.closedAfterClick && gridResult.curSlide >= 4,
        'Grille (G) s’affiche et naviguer en cliquant une vignette ferme la grille',
        JSON.stringify(gridResult)
      );

      // Écran noir (B / .) et écran blanc (W)
      await press('b');
      const blackOn = await ev(`(function () {
        var el = document.querySelector('.kc-present-black');
        return !!el && !el.hidden && !el.classList.contains('kc-present-black--white');
      })()`);
      await press('escape'); // ferme écran noir
      await press('dot');
      const dotOn = await ev(`!document.querySelector('.kc-present-black').hidden`);
      await press('escape');
      await press('w');
      const whiteOn = await ev(`(function () {
        var el = document.querySelector('.kc-present-black');
        return !!el && !el.hidden && el.classList.contains('kc-present-black--white');
      })()`);
      await press('escape');
      check(
        blackOn && dotOn && whiteOn,
        'Écran noir (B et .) puis écran blanc (W) s’activent et se ferment sans quitter la présentation',
        JSON.stringify({ blackOn, dotOn, whiteOn })
      );

      // Pointeur laser (L)
      await press('l');
      const laserOn = await ev(
        `document.querySelector('[data-kc-deck]').classList.contains('kc-present--laser')`
      );
      await press('l');
      const laserOff = await ev(
        `!document.querySelector('[data-kc-deck]').classList.contains('kc-present--laser')`
      );
      check(laserOn && laserOff, 'Pointeur laser (L) s’active et se désactive');

      // Zoom ×2 (Z) borné au clic sur la slide
      await press('z');
      const zoomArmed = await ev(
        `document.querySelector('[data-kc-deck]').classList.contains('kc-present--zoom-armed')`
      );
      await click('section[aria-current="true"]');
      const zoomActive = await ev(
        `document.querySelector('[data-kc-deck]').classList.contains('kc-present--zoomed')`
      );
      await press('escape'); // ferme zoom
      const zoomClosed = await ev(
        `!document.querySelector('[data-kc-deck]').classList.contains('kc-present--zoomed')`
      );
      check(
        zoomArmed && zoomActive && zoomClosed,
        'Zoom ×2 (Z) s’arme, zoome au clic sur la diapositive et se ferme sur Échap',
        JSON.stringify({ zoomArmed, zoomActive, zoomClosed })
      );

      // Aide raccourcis (?)
      await press('question');
      const helpOpen = await ev(`!document.querySelector('.kc-present-help').hidden`);
      await press('escape');
      const helpClosed = await ev(`document.querySelector('.kc-present-help').hidden`);
      check(helpOpen && helpClosed, 'Aide raccourcis (?) s’ouvre et se ferme sur Échap');

      // Simulation perte plein écran avec couche ouverte -> ferme la couche + bannière « Plein écran quitté »
      await press('g'); // ouvre la grille
      const fsBanner = await ev(`(function () {
        document.dispatchEvent(new Event('fullscreenchange'));
        var ind = document.querySelector('.kc-present-indicator-text');
        return {
          stillInPres: document.body.getAttribute('data-kc-mode') === 'presentation',
          gridClosed: document.querySelector('.kc-present-grid').hidden,
          banner: ind ? ind.textContent.trim() : ''
        };
      })()`);
      check(
        fsBanner.stillInPres && fsBanner.gridClosed && /Plein écran quitté/i.test(fsBanner.banner),
        'Perte plein écran avec couche ouverte ferme la couche et affiche la bannière de retour',
        JSON.stringify(fsBanner)
      );

      // Relevé de réunion (R) : saisir une remarque + une "! Action" -> quitter -> modale Relevé -> Ajouter à la Conclusion
      await press('r');
      const minutesEntered = await ev(`(function () {
        var form = document.querySelector('.kc-present-minutes-form');
        var inp = form && form.querySelector('input');
        if (!form || !inp) return 0;
        inp.value = 'Point d’attention sur la marge Europe';
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        inp.value = '! Valider le budget T2 avec la finance';
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        return document.querySelectorAll('.kc-present-minutes-list li').length;
      })()`);
      check(minutesEntered === 2, `Relevé (R) enregistre 1 remarque + 1 action (! Action) (${minutesEntered} entrées)`);

      // Fermer le panneau Relevé (Échap) puis quitter la présentation (Échap) -> modale Relevé s'ouvre
      await press('escape');
      await press('escape');
      const minutesModal = await waitFor(
        `!!document.querySelector('dialog.kc-present-dialog[open]')`,
        3000
      );
      check(minutesModal, 'Sortie de présentation avec relevé non vide ouvre la modale <dialog> Relevé');

      // Cliquer « Ajouter à la Conclusion » et vérifier l'action ajoutée sur la slide Conclusion
      const addedToConclusion = await ev(`(function () {
        var dlg = document.querySelector('dialog.kc-present-dialog[open]');
        var btn = Array.prototype.slice.call(dlg.querySelectorAll('button')).find(function (b) {
          return /Ajouter à la Conclusion/i.test(b.textContent);
        });
        if (!btn || btn.hidden) return { ok: false };
        btn.click();
        var st = JSON.parse(document.getElementById('kc-deck-state').textContent);
        var concl = st.slides.find(function (s) { return s.gabarit === 'conclusion'; });
        return {
          ok: true,
          actions: concl ? concl.actions : []
        };
      })()`);
      check(
        addedToConclusion.ok &&
          Array.isArray(addedToConclusion.actions) &&
          addedToConclusion.actions.some(a => /Valider le budget T2/i.test(a)),
        '« Ajouter à la Conclusion » injecte l’action du relevé dans la diapositive Conclusion',
        JSON.stringify(addedToConclusion)
      );
    });

    await cdp.close();
  } finally {
    if (browser) {
      try {
        browser.child.kill('SIGKILL');
      } catch {
        // déjà fermé
      }
      if (browser.profile) {
        fs.rmSync(browser.profile, { recursive: true, force: true });
      }
    }
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  console.log(`\n🏁 Éditeur & Présentation dans Chrome : ${passed}/${passed + failed} tests réussis`);
  if (failed > 0) process.exit(1);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
