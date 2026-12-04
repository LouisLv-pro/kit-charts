/**
 * @file gabarits/_moteur/deck-storage.js
 * @description Persistance autonome d'un diaporama HTML kit-charts : capture du source SSR,
 * réécriture sûre de #kc-deck-state par découpage d'indices (immunisée contre </script> et $&),
 * File System Access API + repli téléchargement, ouverture .html/.json, brouillon et préférences.
 * Module UMD : navigateur (window.KitChartsDeckStorage) et Node (module.exports).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.KitChartsDeckStorage = api;
})(globalThis, function () {
  'use strict';

  const PREFIX = 'kit-charts:v1:';
  const LS = String.fromCharCode(0x2028);
  const PS = String.fromCharCode(0x2029);
  const LINE_SEPARATORS = new RegExp('[' + LS + PS + ']', 'g');
  const STATE_TAG_RE = /<script\b[^>]*\bid=["']kc-deck-state["'][^>]*>/i;

  let capturedSource = '';
  let fileHandle = null;
  let fileHandleDeckId = null;
  const memoryFallback = new Map();
  let storageAvailableCache = null;

  function isStorageAvailable() {
    if (storageAvailableCache !== null) return storageAvailableCache;
    try {
      if (typeof localStorage === 'undefined') {
        storageAvailableCache = false;
        return false;
      }
      const probe = PREFIX + '__probe__';
      localStorage.setItem(probe, '1');
      localStorage.removeItem(probe);
      storageAvailableCache = true;
      return true;
    } catch (e) {
      storageAvailableCache = false;
      return false;
    }
  }

  function storageGet(key) {
    if (isStorageAvailable()) {
      try {
        return localStorage.getItem(key);
      } catch (e) {
        // repli mémoire
      }
    }
    return memoryFallback.has(key) ? memoryFallback.get(key) : null;
  }

  function storageSet(key, val) {
    memoryFallback.set(key, val);
    if (isStorageAvailable()) {
      try {
        localStorage.setItem(key, val);
        return true;
      } catch (e) {
        return false;
      }
    }
    return false;
  }

  function storageRemove(key) {
    memoryFallback.delete(key);
    if (isStorageAvailable()) {
      try {
        localStorage.removeItem(key);
      } catch (e) {
        // ignoré
      }
    }
  }

  function escapeScriptJson(value) {
    return JSON.stringify(value)
      .replace(/</g, '\\u003c')
      .replace(/>/g, '\\u003e')
      .replace(LINE_SEPARATORS, function (c) {
        return c === LS ? '\\u2028' : '\\u2029';
      });
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function slugify(str) {
    const base = String(str || 'diaporama')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64);
    return base || 'diaporama';
  }

  function captureSource() {
    if (capturedSource) return capturedSource;
    if (typeof document !== 'undefined' && document.documentElement) {
      capturedSource = '<!DOCTYPE html>\n' + document.documentElement.outerHTML;
    }
    return capturedSource;
  }

  function isStandalone() {
    return (
      typeof document !== 'undefined' &&
      Boolean(document.documentElement) &&
      document.documentElement.getAttribute('data-kc-standalone') === 'true'
    );
  }

  function sourceHtml() {
    return capturedSource;
  }

  /**
   * Réécrit <script id="kc-deck-state"> dans le HTML source par découpage d'indices
   * (jamais String.prototype.replace : sûr face à </script>, $&, $1, $', $`).
   */
  function buildHtml(source, state) {
    const src = String(source || '');
    const m = STATE_TAG_RE.exec(src);
    if (!m) {
      throw new Error('Bloc <script id="kc-deck-state"> introuvable dans le HTML source.');
    }
    const contentStart = m.index + m[0].length;
    const closeIdx = src.toLowerCase().indexOf('</script>', contentStart);
    if (closeIdx < 0) {
      throw new Error('Balise fermante </script> introuvable pour #kc-deck-state.');
    }
    const nextState = Object.assign({}, state, { edited: true });
    const serialized = '\n' + escapeScriptJson(nextState) + '\n  ';
    let out = src.slice(0, contentStart) + serialized + src.slice(closeIdx);

    // Met à jour <title>...</title> par découpage d'indices si un titre est défini
    if (nextState.title && typeof nextState.title === 'string') {
      const tOpen = out.toLowerCase().indexOf('<title>');
      const tClose = tOpen >= 0 ? out.toLowerCase().indexOf('</title>', tOpen + 7) : -1;
      if (tOpen >= 0 && tClose > tOpen) {
        const newTitle = escapeHtml(nextState.title.trim()) + ' — kit-charts';
        out = out.slice(0, tOpen + 7) + newTitle + out.slice(tClose);
      }
    }
    return out;
  }

  function downloadText(filename, text, mime) {
    if (typeof document === 'undefined' || typeof Blob === 'undefined') return false;
    const blob = new Blob([String(text || '')], {
      type: mime || 'text/plain;charset=utf-8'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || 'export.txt';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      if (a.parentNode) a.parentNode.removeChild(a);
      URL.revokeObjectURL(url);
    }, 250);
    return true;
  }

  async function saveDeck(state) {
    const src = capturedSource || captureSource();
    const html = buildHtml(src, state);
    const deckId = (state && state.id) || 'diaporama';
    const suggestedName = slugify((state && state.title) || deckId) + '.html';

    if (fileHandle && fileHandleDeckId !== deckId) {
      fileHandle = null;
      fileHandleDeckId = null;
    }

    if (typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function') {
      try {
        if (!fileHandle) {
          fileHandle = await window.showSaveFilePicker({
            suggestedName: suggestedName,
            types: [
              {
                description: 'Diaporama kit-charts (HTML)',
                accept: { 'text/html': ['.html'] }
              }
            ]
          });
          fileHandleDeckId = deckId;
        }
        const writable = await fileHandle.createWritable();
        await writable.write(html);
        await writable.close();
        return { saved: true, method: 'fs-api', filename: fileHandle.name || suggestedName };
      } catch (err) {
        if (err && err.name === 'AbortError') {
          return { saved: false, cancelled: true };
        }
        // Permission révoquée ou erreur de handle : repli sur le téléchargement
        fileHandle = null;
        fileHandleDeckId = null;
      }
    }

    downloadText(suggestedName, html, 'text/html;charset=utf-8');
    return { saved: true, method: 'download', filename: suggestedName };
  }

  function forgetFile() {
    fileHandle = null;
    fileHandleDeckId = null;
  }

  function extractStateFromHtml(htmlText) {
    const m = STATE_TAG_RE.exec(htmlText);
    if (!m) return null;
    const start = m.index + m[0].length;
    const end = htmlText.toLowerCase().indexOf('</script>', start);
    if (end < 0) return null;
    return JSON.parse(htmlText.slice(start, end).trim());
  }

  async function openFile(file) {
    if (!file) return { ok: false, error: 'Aucun fichier sélectionné.' };
    let text;
    try {
      text = typeof file === 'string' ? file : await file.text();
    } catch (e) {
      return { ok: false, error: 'Impossible de lire le fichier.' };
    }
    const trimmed = String(text || '').trim();
    if (!trimmed) return { ok: false, error: 'Fichier vide.' };

    if (STATE_TAG_RE.test(trimmed)) {
      try {
        const state = extractStateFromHtml(trimmed);
        if (!state || !Array.isArray(state.slides)) {
          return { ok: false, error: 'État de diaporama invalide dans ce fichier HTML.' };
        }
        return { ok: true, kind: 'html', state: state };
      } catch (e) {
        return { ok: false, error: 'JSON #kc-deck-state illisible : ' + e.message };
      }
    }

    try {
      const data = JSON.parse(trimmed);
      return {
        ok: true,
        kind: 'json',
        data: data,
        state: data && Array.isArray(data.slides) ? data : null
      };
    } catch (e) {
      return {
        ok: false,
        error: 'Fichier non reconnu (attendu : diaporama HTML kit-charts ou fichier JSON).'
      };
    }
  }

  // --- Brouillon localStorage ------------------------------------------------------------------

  function draftKey(deckId) {
    return PREFIX + 'draft:' + (deckId || 'default');
  }

  function saveDraft(state) {
    if (!state) return false;
    const payload = JSON.stringify({ savedAt: Date.now(), state: state });
    return storageSet(draftKey(state.id), payload);
  }

  function loadDraft(deckId) {
    const raw = storageGet(draftKey(deckId));
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      return parsed && parsed.state && Array.isArray(parsed.state.slides) ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  function clearDraft(deckId) {
    storageRemove(draftKey(deckId));
  }

  // --- Relevé de réunion (minutes) & Préférences -----------------------------------------------

  function minutesKey(deckId) {
    return PREFIX + 'minutes:' + (deckId || 'default');
  }

  function loadMinutes(deckId) {
    const raw = storageGet(minutesKey(deckId));
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
      if (parsed && Array.isArray(parsed.entries)) return parsed.entries;
      return [];
    } catch (e) {
      return [];
    }
  }

  function saveMinutes(deckId, minutes) {
    const list = Array.isArray(minutes)
      ? minutes
      : minutes && Array.isArray(minutes.entries)
        ? minutes.entries
        : [];
    return storageSet(minutesKey(deckId), JSON.stringify(list));
  }

  function minutesNotKept() {
    return !isStorageAvailable();
  }

  function loadPref(key, fallback) {
    const raw = storageGet(PREFIX + 'pref:' + key);
    if (raw === null || raw === undefined) return fallback;
    try {
      return JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  }

  function savePref(key, value) {
    return storageSet(PREFIX + 'pref:' + key, JSON.stringify(value));
  }

  return {
    captureSource: captureSource,
    isStandalone: isStandalone,
    sourceHtml: sourceHtml,
    buildHtml: buildHtml,
    saveDeck: saveDeck,
    forgetFile: forgetFile,
    openFile: openFile,
    downloadText: downloadText,
    saveDraft: saveDraft,
    loadDraft: loadDraft,
    clearDraft: clearDraft,
    loadMinutes: loadMinutes,
    saveMinutes: saveMinutes,
    minutesNotKept: minutesNotKept,
    loadPref: loadPref,
    savePref: savePref
  };
});
