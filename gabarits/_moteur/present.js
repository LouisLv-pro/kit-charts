/**
 * Mode présentation complet pour les diaporamas kit-charts (navigateur, ES2018+).
 * Expose window.KitChartsPresent = { init(ctx) }.
 *
 * API retournée par init(ctx) :
 *   { enter(startIndex?), leave(), isActive(), openMinutesDialog(), openGrid(), openHelp(), hasMinutes() }
 *
 * Aucune donnée saisie ne passe par innerHTML (createElement / textContent uniquement).
 * Aucune écriture de variable du thème (uniquement des classes et variables --present-*).
 */
(function () {
  'use strict';

  const IDLE_DELAY = 3000;
  const INDICATOR_DELAY = 2000;
  const NEXT_KEYS = ['ArrowRight', 'ArrowDown', ' ', 'PageDown'];
  const PREVIOUS_KEYS = ['ArrowLeft', 'ArrowUp', 'PageUp'];
  const FULLSCREEN_LEFT_MESSAGE = 'Plein écran quitté : cliquer pour y revenir';
  const HINT_MESSAGE = '? : raccourcis';
  const ZOOM_MESSAGE = 'Zoom : cliquer une zone';
  const ZOOM_FACTOR = 2;
  const MAX_PLANNED_DURATION = 600;
  const PLANNED_ERROR = 'Entier de 0 à 600';
  const WARNING_RATIO = 0.1;
  const NOTES_SIZES = 5;
  const DEFAULT_NOTES_SIZE = 3;
  const PLUS_KEYS = ['+', '='];
  const MINUS_KEYS = ['-', '−'];
  const SPEAKER_WINDOW_NAME = 'kc-orateur';
  const SPEAKER_WINDOW_BLOCKED_MESSAGE =
    'Fenêtre orateur bloquée : autoriser les fenêtres surgissantes pour ce fichier';
  const CLEAR_LABEL = 'Vider le relevé';
  const CLEAR_CONFIRM_LABEL = 'Confirmer : tout effacer';

  const GROUPS = ['Navigation', 'Notes', 'Affichage', 'Relevé', 'Généralités'];
  const SHORTCUTS = [
    {
      group: 'Navigation',
      keys: ['Flèche droite', 'Flèche bas', 'Espace', 'Page suivante'],
      label: 'Diapositive suivante'
    },
    {
      group: 'Navigation',
      keys: ['Flèche gauche', 'Flèche haut', 'Page précédente'],
      label: 'Diapositive précédente'
    },
    {
      group: 'Navigation',
      keys: ['Début', 'Fin', 'numéro puis Entrée'],
      label: 'Première, dernière diapositive, aller à'
    },
    { group: 'Navigation', keys: ['Retour arrière'], label: 'Revenir avant le dernier saut' },
    { group: 'Navigation', keys: ['G'], label: "Vue d'ensemble" },
    { group: 'Notes', keys: ['N'], label: 'Notes et chronomètre' },
    { group: 'Notes', keys: ['+', '−'], label: 'Agrandir, réduire le texte des notes' },
    { group: 'Notes', keys: ['P'], label: 'Mettre en pause, reprendre le chronomètre' },
    { group: 'Notes', keys: ['T'], label: 'Régler la durée prévue' },
    { group: 'Affichage', keys: ['O'], label: 'Fenêtre orateur' },
    { group: 'Affichage', keys: ['B', '.'], label: 'Écran noir' },
    { group: 'Affichage', keys: ['W'], label: 'Écran blanc' },
    { group: 'Affichage', keys: ['L'], label: 'Pointeur laser' },
    { group: 'Affichage', keys: ['Z'], label: 'Zoom ×2' },
    { group: 'Relevé', keys: ['R'], label: 'Relevé (remarques et actions)' },
    { group: 'Généralités', keys: ['?', 'H'], label: 'Aide raccourcis' },
    { group: 'Généralités', keys: ['Échap', 'F'], label: 'Quitter la présentation' }
  ];

  /** Mémoire locale de secours si KitChartsDeckStorage et localStorage sont indisponibles. */
  const memoryMinutes = Object.create(null);
  const memoryMinutesNotKept = Object.create(null);
  const memoryPrefs = Object.create(null);

  function el(tag, className, text, doc) {
    const node = (doc || document).createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  function formatTime(seconds) {
    const mins = Math.floor(seconds / 60);
    return pad2(mins) + ':' + pad2(seconds % 60);
  }

  function formatEntryTime(iso, refIso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    const time = pad2(date.getHours()) + ':' + pad2(date.getMinutes());
    const refDate = refIso ? new Date(refIso) : new Date();
    if (!Number.isNaN(refDate.getTime()) && date.toDateString() === refDate.toDateString()) {
      return time;
    }
    return pad2(date.getDate()) + '/' + pad2(date.getMonth() + 1) + ' ' + time;
  }

  function parsePlannedDuration(text) {
    if (typeof text !== 'string' || !/^\d+$/.test(text)) return NaN;
    const value = Number(text);
    return value <= MAX_PLANNED_DURATION ? value : NaN;
  }

  function prefersReducedMotion() {
    return Boolean(
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  function listenerTo(list) {
    return function (target, type, handler, capture) {
      target.addEventListener(type, handler, capture);
      list.push([target, type, handler, capture]);
    };
  }

  function removeListeners(list) {
    list.forEach(function (entry) {
      try {
        entry[0].removeEventListener(entry[1], entry[2], entry[3]);
      } catch {
        // Cible devenue inaccessible (fenêtre fermée ou rechargée).
      }
    });
    list.length = 0;
  }

  function fromSpeakerWindow(event) {
    const node = event && event.target;
    const doc = node && (node.nodeType === 9 ? node : node.ownerDocument);
    return Boolean(doc) && doc !== document;
  }

  // ---------------------------------------------------------------------------------------
  // Accès stockage (délègue à KitChartsDeckStorage avec repli autonome)
  // ---------------------------------------------------------------------------------------

  function getStorage() {
    return window.KitChartsDeckStorage || null;
  }

  function loadPref(key, fallback) {
    const storage = getStorage();
    if (storage && typeof storage.loadPref === 'function') {
      return storage.loadPref(key, fallback);
    }
    try {
      const raw = localStorage.getItem('kit-charts:v1:pref:' + key);
      if (raw !== null) return JSON.parse(raw);
    } catch {
      // Stockage indisponible.
    }
    return Object.prototype.hasOwnProperty.call(memoryPrefs, key) ? memoryPrefs[key] : fallback;
  }

  function savePref(key, value) {
    const storage = getStorage();
    if (storage && typeof storage.savePref === 'function') {
      return storage.savePref(key, value);
    }
    if (value === null || value === undefined) delete memoryPrefs[key];
    else memoryPrefs[key] = value;
    try {
      if (value === null || value === undefined) {
        localStorage.removeItem('kit-charts:v1:pref:' + key);
      } else {
        localStorage.setItem('kit-charts:v1:pref:' + key, JSON.stringify(value));
      }
      return true;
    } catch {
      return false;
    }
  }

  function normalizeMinutes(raw) {
    const list = Array.isArray(raw) ? raw : raw && Array.isArray(raw.entries) ? raw.entries : null;
    if (!list) return { entries: [] };
    return {
      entries: list
        .filter(function (entry) {
          return entry && typeof entry.text === 'string' && entry.text.trim();
        })
        .map(function (entry) {
          return {
            id:
              typeof entry.id === 'string' && entry.id
                ? entry.id
                : 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
            kind: entry.kind === 'action' ? 'action' : 'remark',
            text: entry.text,
            slideNumber: Number(entry.slideNumber) || 1,
            at: typeof entry.at === 'string' ? entry.at : new Date().toISOString()
          };
        })
    };
  }

  function loadMinutes(deckId) {
    const storage = getStorage();
    if (storage && typeof storage.loadMinutes === 'function') {
      return normalizeMinutes(storage.loadMinutes(deckId));
    }
    try {
      const raw = localStorage.getItem('kit-charts:v1:minutes:' + deckId);
      if (raw) return normalizeMinutes(JSON.parse(raw));
    } catch {
      memoryMinutesNotKept[deckId] = true;
    }
    return normalizeMinutes(memoryMinutes[deckId]);
  }

  function saveMinutes(deckId, minutes) {
    const normalized = normalizeMinutes(minutes);
    const storage = getStorage();
    if (storage && typeof storage.saveMinutes === 'function') {
      return Boolean(storage.saveMinutes(deckId, normalized.entries));
    }
    memoryMinutes[deckId] = normalized;
    try {
      localStorage.setItem('kit-charts:v1:minutes:' + deckId, JSON.stringify(normalized));
      memoryMinutesNotKept[deckId] = false;
      return true;
    } catch {
      memoryMinutesNotKept[deckId] = true;
      return false;
    }
  }

  function minutesNotKept(deckId) {
    const storage = getStorage();
    if (storage && typeof storage.minutesNotKept === 'function') {
      return Boolean(storage.minutesNotKept(deckId));
    }
    return Boolean(memoryMinutesNotKept[deckId]);
  }

  function downloadTextFile(filename, text) {
    const storage = getStorage();
    if (storage && typeof storage.downloadText === 'function') {
      storage.downloadText(filename, text, 'text/plain;charset=utf-8');
      return;
    }
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  function copyPlainText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard
        .writeText(text)
        .then(function () {
          return true;
        })
        .catch(function () {
          return fallbackCopy(text);
        });
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return Boolean(ok);
    } catch {
      return false;
    }
  }

  // ---------------------------------------------------------------------------------------
  // Clonage fidèle d'une diapositive 1920x1080 (canvas -> img) et mise à l'échelle miniature
  // ---------------------------------------------------------------------------------------

  function sanitizeSlideClone(clone) {
    if (!clone) return null;
    clone.removeAttribute('aria-current');
    clone.removeAttribute('data-kc-slide');
    clone.removeAttribute('tabindex');
    clone.removeAttribute('id');
    clone.setAttribute('aria-hidden', 'true');
    const nodes = clone.querySelectorAll('[id], [data-kc-render], [data-kc-slide], [tabindex]');
    Array.prototype.forEach.call(nodes, function (node) {
      node.removeAttribute('id');
      node.removeAttribute('data-kc-render');
      node.removeAttribute('data-kc-slide');
      node.removeAttribute('tabindex');
    });
    return clone;
  }

  function captureSlideClone(slideEl) {
    if (!slideEl) return null;
    const renderer = window.KitChartsDeckRender;
    if (renderer && typeof renderer.captureSlideClone === 'function') {
      try {
        return sanitizeSlideClone(renderer.captureSlideClone(slideEl));
      } catch {
        // Repli local ci-dessous.
      }
    }
    const clone = slideEl.cloneNode(true);
    const origCanvases = slideEl.querySelectorAll('canvas');
    const cloneCanvases = clone.querySelectorAll('canvas');
    for (let i = 0; i < origCanvases.length && i < cloneCanvases.length; i += 1) {
      const orig = origCanvases[i];
      const dup = cloneCanvases[i];
      try {
        if (orig.width > 0 && orig.height > 0) {
          const img = document.createElement('img');
          img.src = orig.toDataURL('image/png');
          img.alt = '';
          img.className = orig.className;
          img.style.cssText = orig.style.cssText;
          if (!img.style.width) img.style.width = (orig.clientWidth || orig.width) + 'px';
          if (!img.style.height) img.style.height = (orig.clientHeight || orig.height) + 'px';
          img.style.display = 'block';
          if (dup.parentNode) dup.parentNode.replaceChild(img, dup);
        }
      } catch {
        // Canvas non exportable : on laisse la copie telle quelle.
      }
    }
    return sanitizeSlideClone(clone);
  }

  function fitThumbFrame(frame, availWidth, availHeight) {
    if (!frame || !(availWidth > 0)) return;
    const rawW = availHeight > 0 ? Math.min(availWidth, (availHeight * 16) / 9) : availWidth;
    const w = Math.max(1, Math.floor(rawW));
    const h = Math.max(1, Math.round((w * 9) / 16));
    frame.style.width = w + 'px';
    frame.style.height = h + 'px';
    frame.style.setProperty('--present-thumb-scale', String(w / 1920));
  }

  function mountSlideClone(frame, slideEl, targetDoc) {
    if (!frame) return;
    const clone = captureSlideClone(slideEl);
    if (!clone) {
      frame.replaceChildren();
      return;
    }
    const imported =
      targetDoc && targetDoc !== document ? targetDoc.importNode(clone, true) : clone;
    frame.replaceChildren(imported);
  }

  // ---------------------------------------------------------------------------------------
  // Construction du tableau des raccourcis (partagé overlay présentation + <dialog> éditeur)
  // ---------------------------------------------------------------------------------------

  function buildHelpGroups(doc) {
    const groupsEl = el('div', 'kc-present-help-groups', undefined, doc);
    GROUPS.forEach(function (group) {
      const list = el('dl', 'kc-present-help-list', undefined, doc);
      SHORTCUTS.filter(function (s) {
        return s.group === group;
      }).forEach(function (shortcut) {
        const term = el('dt', 'kc-present-help-keys', undefined, doc);
        shortcut.keys.forEach(function (keyLabel) {
          term.appendChild(el('kbd', 'kc-present-key', keyLabel, doc));
        });
        list.appendChild(term);
        list.appendChild(el('dd', 'kc-present-help-label', shortcut.label, doc));
      });
      const section = el('div', 'kc-present-help-group', undefined, doc);
      section.appendChild(el('h3', 'kc-present-help-heading', group, doc));
      section.appendChild(list);
      groupsEl.appendChild(section);
    });
    return groupsEl;
  }

  function buildHelpOverlay(doc) {
    const help = el('div', 'kc-present-help', undefined, doc);
    help.hidden = true;
    const panel = el('section', 'kc-present-help-panel', undefined, doc);
    panel.setAttribute('aria-label', 'Raccourcis clavier');
    panel.appendChild(el('h2', 'kc-present-help-title', 'Raccourcis clavier', doc));
    panel.appendChild(buildHelpGroups(doc));
    help.appendChild(panel);
    return help;
  }

  // ---------------------------------------------------------------------------------------
  // Gestion des modales natives <dialog> (repli backdrop + reset returnValue)
  // ---------------------------------------------------------------------------------------

  function wireModalDialog(dialog) {
    dialog.setAttribute('closedby', 'any');
    if (
      typeof window.HTMLDialogElement === 'undefined' ||
      !('closedBy' in window.HTMLDialogElement.prototype)
    ) {
      let pointerDownOutside = false;
      const isOutside = function (event) {
        const r = dialog.getBoundingClientRect();
        return (
          event.clientX < r.left ||
          event.clientX > r.right ||
          event.clientY < r.top ||
          event.clientY > r.bottom
        );
      };
      dialog.addEventListener('pointerdown', function (event) {
        pointerDownOutside = isOutside(event);
      });
      dialog.addEventListener('pointerup', function (event) {
        if (pointerDownOutside && isOutside(event)) {
          dialog.close();
        }
        pointerDownOutside = false;
      });
    }
    dialog.addEventListener('close', function () {
      dialog.returnValue = '';
    });
  }

  // ---------------------------------------------------------------------------------------
  // Contrôleur par instance de diaporama
  // ---------------------------------------------------------------------------------------

  function init(rawCtx) {
    const ctx = rawCtx || {};
    const rootEl = ctx.rootEl || document.querySelector('[data-kc-deck]');
    if (!rootEl) {
      return {
        enter: function () {
          return false;
        },
        leave: function () {},
        isActive: function () {
          return false;
        },
        openMinutesDialog: function () {},
        openGrid: function () {},
        openHelp: function () {},
        hasMinutes: function () {
          return false;
        }
      };
    }

    /** @type {any} */
    let session = null;
    /** @type {HTMLDialogElement | null} */
    let minutesDialog = null;
    /** @type {HTMLDialogElement | null} */
    let helpDialog = null;
    /** @type {HTMLDialogElement | null} */
    let gridDialog = null;

    function getDeckState() {
      if (ctx.store && typeof ctx.store.getState === 'function') {
        return ctx.store.getState();
      }
      return null;
    }

    function getDeckId() {
      const deck = getDeckState();
      if (deck && typeof deck.id === 'string' && deck.id.trim()) return deck.id.trim();
      const attr = rootEl.getAttribute('data-kc-deck-id');
      return attr || 'diaporama';
    }

    function getDeckTitle() {
      const deck = getDeckState();
      if (deck && typeof deck.title === 'string' && deck.title.trim()) return deck.title.trim();
      const nameEl = rootEl.querySelector('.kc-deck-name');
      if (nameEl && nameEl.textContent.trim()) return nameEl.textContent.trim();
      return document.title || 'Présentation';
    }

    function getSlideElements() {
      return Array.prototype.slice.call(rootEl.querySelectorAll('section[data-kc-slide]'));
    }

    function getSlideCount() {
      const deck = getDeckState();
      if (deck && Array.isArray(deck.slides) && deck.slides.length > 0) {
        return deck.slides.length;
      }
      return getSlideElements().length;
    }

    function getSlideData(index) {
      const deck = getDeckState();
      if (deck && Array.isArray(deck.slides)) return deck.slides[index] || null;
      return null;
    }

    function isSlideHidden(index) {
      const data = getSlideData(index);
      if (data && data.hidden === true) return true;
      const slideEl = getSlideElements()[index];
      return Boolean(slideEl && slideEl.getAttribute('data-kc-hidden') === 'true');
    }

    function getVisibleIndices() {
      const count = getSlideCount();
      const list = [];
      for (let i = 0; i < count; i += 1) {
        if (!isSlideHidden(i)) list.push(i);
      }
      return list;
    }

    function nearestVisible(visible, index) {
      for (let i = 0; i < visible.length; i += 1) {
        if (visible[i] >= index) return visible[i];
      }
      return visible[visible.length - 1];
    }

    function getSlideTitle(index) {
      const data = getSlideData(index);
      if (data && typeof data.title === 'string' && data.title.trim()) return data.title.trim();
      const slideEl = getSlideElements()[index];
      const titleEl = slideEl && slideEl.querySelector('[data-kc-role="title"]');
      return titleEl ? titleEl.textContent.trim() : '';
    }

    function getSlideNotes(index) {
      const data = getSlideData(index);
      if (data && typeof data.notes === 'string') return data.notes.trim();
      const slideEl = getSlideElements()[index];
      const tpl = slideEl && slideEl.querySelector('template.kc-slide-notes');
      return tpl ? tpl.content.textContent.trim() : '';
    }

    function getCurrentZeroIndex() {
      if (typeof ctx.getCurrentIndex === 'function') {
        const idx = ctx.getCurrentIndex();
        if (Number.isInteger(idx) && idx >= 0) return idx;
      }
      const slides = getSlideElements();
      for (let i = 0; i < slides.length; i += 1) {
        if (slides[i].getAttribute('aria-current') === 'true') return i;
      }
      return 0;
    }

    function getActiveSlideEl() {
      return rootEl.querySelector('section[data-kc-slide][aria-current="true"]');
    }

    function getStageEl() {
      return rootEl.querySelector('[data-kc-stage]');
    }

    function getScalerEl() {
      return rootEl.querySelector('[data-kc-scaler]');
    }

    function announceGlobal(text) {
      const live = rootEl.querySelector('[data-kc-live]');
      if (live) live.textContent = text;
    }

    function notifyMinutesChange(count) {
      if (typeof ctx.onMinutesChange === 'function') {
        try {
          ctx.onMinutesChange(count);
        } catch {
          // Callback externe ignoré s'il échoue.
        }
      }
    }

    function navigateDeckTo(index) {
      if (typeof ctx.goTo === 'function') {
        ctx.goTo(index);
        return;
      }
      const slides = getSlideElements();
      slides.forEach(function (sec, i) {
        if (i === index) sec.setAttribute('aria-current', 'true');
        else sec.removeAttribute('aria-current');
      });
    }

    // -------------------------------------------------------------------------------------
    // Construction du DOM de présentation (inséré dans rootEl pour le plein écran)
    // -------------------------------------------------------------------------------------

    function buildPresentationDom() {
      const notes = el('aside', 'kc-present-notes');
      notes.hidden = true;
      notes.setAttribute('aria-label', "Notes de l'orateur");

      const now = el('p', 'kc-present-now');
      const position = el('p', 'kc-present-position');

      const clockRow = el('div', 'kc-present-clock-row');
      const clock = el('p', 'kc-present-clock', '00:00');
      clock.setAttribute('role', 'timer');
      const clockBadge = el('span', 'kc-present-clock-badge');
      clockBadge.hidden = true;
      const paused = el('p', 'kc-present-paused', 'En pause');
      paused.hidden = true;
      clockRow.append(clock, clockBadge, paused);

      const planned = el('form', 'kc-present-planned');
      planned.hidden = true;
      const plannedLabel = el('label', 'kc-present-planned-label', 'Durée prévue (minutes)');
      const plannedInput = el('input', 'kc-present-input');
      plannedInput.type = 'text';
      plannedInput.inputMode = 'numeric';
      plannedInput.autocomplete = 'off';
      plannedLabel.appendChild(plannedInput);
      const plannedError = el('p', 'kc-present-warning', PLANNED_ERROR);
      plannedError.setAttribute('role', 'alert');
      plannedError.hidden = true;
      planned.append(plannedLabel, plannedError);

      const head = el('div', 'kc-present-notes-head');
      head.append(now, position, clockRow, planned);

      const notesText = el('p', 'kc-present-notes-text');
      const nextBox = el('div', 'kc-present-next');
      const nextFrame = el('div', 'kc-present-thumb-frame kc-present-next-frame');
      const nextEmpty = el('p', 'kc-present-next-empty', 'Dernière diapositive');
      nextBox.append(nextFrame, nextEmpty);

      const nextSection = el('div', 'kc-present-next-section');
      nextSection.append(el('h2', 'kc-present-label', 'Diapositive suivante'), nextBox);
      notes.append(head, el('h2', 'kc-present-label', 'Notes'), notesText, nextSection);

      const minutes = el('section', 'kc-present-minutes');
      minutes.hidden = true;
      minutes.setAttribute('aria-label', 'Relevé');
      const minutesHead = el('div', 'kc-present-minutes-head');
      const minutesClose = el('button', 'kc-present-button', 'Fermer');
      minutesClose.type = 'button';
      minutesHead.append(el('h2', 'kc-present-label', 'Relevé'), minutesClose);

      const minutesForm = el('form', 'kc-present-minutes-form');
      const minutesInput = el('input', 'kc-present-input');
      minutesInput.type = 'text';
      minutesInput.autocomplete = 'off';
      minutesInput.placeholder = 'Remarque, ou ! action';
      minutesInput.setAttribute('aria-label', 'Nouvelle entrée du relevé');
      const minutesKind = el('button', 'kc-present-button', 'Remarque');
      minutesKind.type = 'button';
      minutesKind.setAttribute('aria-label', "Type de l'entrée : remarque (cliquer pour changer)");
      minutesForm.append(minutesInput, minutesKind);

      const minutesWarning = el(
        'p',
        'kc-present-warning',
        'Le relevé ne sera pas gardé après fermeture : pensez à le copier.'
      );
      minutesWarning.setAttribute('role', 'status');
      minutesWarning.hidden = true;

      const minutesList = el('ul', 'kc-present-minutes-list');
      minutes.append(minutesHead, minutesForm, minutesWarning, minutesList);

      const side = el('div', 'kc-present-side');
      side.hidden = true;
      side.append(notes, minutes);

      const grid = el('div', 'kc-present-grid');
      grid.hidden = true;
      grid.setAttribute('role', 'group');
      grid.setAttribute('aria-label', "Vue d'ensemble");

      const black = el('div', 'kc-present-black');
      black.hidden = true;

      const help = buildHelpOverlay(document);

      const indicator = el('div', 'kc-present-indicator');
      const indicatorText = el('span', 'kc-present-indicator-text');
      indicator.appendChild(indicatorText);

      const progress = el('div', 'kc-present-progress');
      const progressBar = el('div', 'kc-present-progress-bar');
      progress.appendChild(progressBar);

      const live = el('p', 'kc-present-live');
      live.setAttribute('aria-live', 'polite');

      const laser = el('div', 'kc-present-laser');
      laser.hidden = true;

      const mountedNodes = [side, grid, black, help, laser, indicator, progress, live];
      return {
        mountedNodes: mountedNodes,
        side: side,
        notes: notes,
        now: now,
        position: position,
        clock: clock,
        clockBadge: clockBadge,
        paused: paused,
        planned: planned,
        plannedInput: plannedInput,
        plannedError: plannedError,
        notesText: notesText,
        nextSection: nextSection,
        nextBox: nextBox,
        nextFrame: nextFrame,
        nextEmpty: nextEmpty,
        minutes: minutes,
        minutesClose: minutesClose,
        minutesForm: minutesForm,
        minutesInput: minutesInput,
        minutesKind: minutesKind,
        minutesWarning: minutesWarning,
        minutesList: minutesList,
        grid: grid,
        black: black,
        help: help,
        indicator: indicator,
        indicatorText: indicatorText,
        progress: progress,
        progressBar: progressBar,
        live: live,
        laser: laser
      };
    }

    // -------------------------------------------------------------------------------------
    // Mise à l'échelle des vignettes et de la fenêtre orateur
    // -------------------------------------------------------------------------------------

    function fitThumbnails(state) {
      const dom = state.dom;
      if (!state.speakerWindow && !dom.notes.hidden && dom.nextFrame.firstChild) {
        fitThumbFrame(dom.nextFrame, dom.nextBox.clientWidth, 0);
      }
      const frames = dom.grid.querySelectorAll('.kc-present-cell-frame');
      Array.prototype.forEach.call(frames, function (frame) {
        if (frame instanceof HTMLElement && frame.parentElement) {
          fitThumbFrame(frame, frame.parentElement.clientWidth, 0);
        }
      });
    }

    function fitSpeakerWindow(state) {
      const sw = state.speakerWindow;
      if (!sw || !sw.ready) return;
      const areaStyle = sw.window.getComputedStyle(sw.area);
      const padX =
        parseFloat(areaStyle.paddingLeft || '0') + parseFloat(areaStyle.paddingRight || '0');
      const padY =
        parseFloat(areaStyle.paddingTop || '0') + parseFloat(areaStyle.paddingBottom || '0');
      fitThumbFrame(
        sw.frame,
        Math.max(1, sw.area.clientWidth - padX),
        Math.max(1, sw.area.clientHeight - padY)
      );
      if (state.dom.nextFrame.firstChild) {
        fitThumbFrame(
          state.dom.nextFrame,
          state.dom.nextBox.clientWidth,
          state.dom.nextBox.clientHeight
        );
      }
    }

    function refit(state) {
      fitSpeakerWindow(state);
      fitThumbnails(state);
    }

    function numberOf(state, index) {
      return state.visible.indexOf(index) + 1;
    }

    // -------------------------------------------------------------------------------------
    // Indicateur discret et barre de progression
    // -------------------------------------------------------------------------------------

    function updateIndicator(state) {
      const dom = state.dom;
      const rank = Math.max(1, numberOf(state, state.index));
      const label = rank + ' / ' + state.visible.length;
      const title = getSlideTitle(state.index);
      dom.indicatorText.textContent =
        state.message || (state.numberBuffer ? 'Aller à : ' + state.numberBuffer : label);
      dom.progressBar.style.width = (rank / state.visible.length) * 100 + '%';
      dom.position.textContent = label;
      dom.live.textContent =
        state.message ||
        'Diapositive ' + rank + ' sur ' + state.visible.length + (title ? ' : ' + title : '');
    }

    function flashIndicator(state) {
      const indicator = state.dom.indicator;
      indicator.classList.add('kc-present-indicator--visible');
      clearTimeout(state.indicatorTimer);
      if (state.message) return;
      state.indicatorTimer = setTimeout(function () {
        indicator.classList.remove('kc-present-indicator--visible');
      }, INDICATOR_DELAY);
    }

    function showStickyMessage(state, text) {
      state.message = text;
      updateIndicator(state);
      flashIndicator(state);
    }

    function clearStickyMessage(state) {
      if (!state.message) return;
      state.message = '';
      updateIndicator(state);
      state.dom.indicator.classList.remove('kc-present-indicator--visible');
    }

    // -------------------------------------------------------------------------------------
    // Focus et navigation entre diapositives visibles
    // -------------------------------------------------------------------------------------

    function focusActiveSlide() {
      const active = getActiveSlideEl();
      if (active && typeof active.focus === 'function') {
        active.focus({ preventScroll: true });
      }
    }

    function restoreFocus(state) {
      if (state.speakerWindow) {
        state.speakerWindow.layer.focus();
      } else if (state.dom.grid.hidden) {
        focusActiveSlide();
      }
    }

    function focusField(state, input) {
      if (state.speakerWindow) state.speakerWindow.window.focus();
      input.focus();
    }

    function updateNotes(state) {
      const dom = state.dom;
      if (dom.notes.hidden) return;
      const text = getSlideNotes(state.index);
      dom.notesText.textContent = text || 'Aucune note pour cette diapositive.';
      dom.notesText.classList.toggle('kc-present-notes-text--empty', !text);
      const nextIndex = state.visible[state.visible.indexOf(state.index) + 1];
      dom.nextEmpty.hidden = nextIndex !== undefined;
      dom.nextFrame.hidden = nextIndex === undefined;
      if (nextIndex === undefined) {
        dom.nextFrame.replaceChildren();
      } else {
        const slides = getSlideElements();
        const targetDoc = state.speakerWindow ? state.speakerWindow.doc : document;
        mountSlideClone(dom.nextFrame, slides[nextIndex], targetDoc);
        if (state.speakerWindow) fitSpeakerWindow(state);
        else fitThumbFrame(dom.nextFrame, dom.nextBox.clientWidth, 0);
      }
    }

    function renderSpeakerWindowSlide(state) {
      const sw = state.speakerWindow;
      if (!sw) return;
      const slides = getSlideElements();
      mountSlideClone(sw.frame, slides[state.index], sw.doc);
      fitSpeakerWindow(state);
    }

    function showSlide(state, index) {
      const changed = index !== state.index || !state.initialized;
      state.index = index;
      state.initialized = true;
      if (changed) {
        resetZoom(state, true);
        navigateDeckTo(index);
        if (!state.speakerWindow && state.dom.grid.hidden) {
          const activeEl = document.activeElement;
          const inSide =
            activeEl instanceof Element &&
            (state.dom.minutes.contains(activeEl) || state.dom.planned.contains(activeEl));
          if (!inSide) focusActiveSlide();
        }
        renderSpeakerWindowSlide(state);
      }
      state.numberBuffer = '';
      updateIndicator(state);
      flashIndicator(state);
      updateNotes(state);
    }

    function go(state, offset) {
      const rank = state.visible.indexOf(state.index) + offset;
      const target = state.visible[Math.min(Math.max(rank, 0), state.visible.length - 1)];
      showSlide(state, target);
    }

    function jumpTo(state, index) {
      if (index !== state.index) state.jumpFrom = state.index;
      showSlide(state, index);
    }

    function jumpBy(state, offset) {
      const rank = state.visible.indexOf(state.index) + offset;
      const target = state.visible[Math.min(Math.max(rank, 0), state.visible.length - 1)];
      jumpTo(state, target);
    }

    function jumpBack(state) {
      if (state.jumpFrom !== null) jumpTo(state, state.jumpFrom);
    }

    function goToNumber(state, num) {
      if (!(num >= 1)) return;
      jumpTo(state, state.visible[Math.min(num, state.visible.length) - 1]);
    }

    // -------------------------------------------------------------------------------------
    // Panneau latéral, chronomètre, durée prévue et taille des notes
    // -------------------------------------------------------------------------------------

    function updateSide(state) {
      const dom = state.dom;
      dom.side.hidden = dom.notes.hidden && dom.minutes.hidden;
    }

    function setNotesOpen(state, open) {
      const dom = state.dom;
      dom.notes.hidden = !open;
      rootEl.classList.toggle('kc-present--notes', open);
      if (!open) closePlanned(state);
      updateSide(state);
      updateNotes(state);
      refit(state);
      renderClock(state);
    }

    function toggleNotes(state) {
      if (state.speakerWindow) return;
      setNotesOpen(state, state.dom.notes.hidden);
    }

    function elapsedSeconds(state) {
      const end = state.pausedAt === null ? Date.now() : state.pausedAt;
      return Math.max(0, Math.floor((end - state.startedAt - state.pausedTotal) / 1000));
    }

    function renderClock(state) {
      const dom = state.dom;
      const now = new Date();
      dom.now.textContent = pad2(now.getHours()) + ':' + pad2(now.getMinutes());
      const elapsed = elapsedSeconds(state);
      let text = formatTime(elapsed);
      let warning = false;
      let late = false;
      if (state.plannedDuration > 0) {
        const total = state.plannedDuration * 60;
        late = elapsed > total;
        warning = !late && total - elapsed < total * WARNING_RATIO;
        text += late
          ? ' / dépassé de ' + formatTime(elapsed - total)
          : ' / reste ' + formatTime(total - elapsed);
      }
      dom.clock.textContent = text;
      dom.clock.classList.toggle('kc-present-clock--warning', warning);
      dom.clock.classList.toggle('kc-present-clock--late', late);
      dom.clockBadge.hidden = !warning && !late;
      dom.clockBadge.classList.toggle('kc-present-clock-badge--warning', warning);
      dom.clockBadge.classList.toggle('kc-present-clock-badge--late', late);
      dom.clockBadge.textContent = late ? 'Dépassé' : warning ? 'Bientôt fini' : '';
      dom.paused.hidden = state.pausedAt === null;
    }

    function togglePause(state) {
      if (state.pausedAt === null) {
        state.pausedAt = Date.now();
      } else {
        state.pausedTotal += Date.now() - state.pausedAt;
        state.pausedAt = null;
      }
      renderClock(state);
    }

    function plannedIsOpen(state) {
      return !state.dom.planned.hidden;
    }

    function openPlanned(state) {
      if (state.dom.notes.hidden) setNotesOpen(state, true);
      const dom = state.dom;
      dom.planned.hidden = false;
      dom.plannedError.hidden = true;
      dom.plannedInput.value = state.plannedDuration > 0 ? String(state.plannedDuration) : '';
      focusField(state, dom.plannedInput);
      dom.plannedInput.select();
    }

    function closePlanned(state) {
      if (!plannedIsOpen(state)) return;
      state.dom.planned.hidden = true;
      restoreFocus(state);
    }

    function submitPlanned(state) {
      const text = state.dom.plannedInput.value.trim();
      const duration = text === '' ? 0 : parsePlannedDuration(text);
      if (Number.isNaN(duration)) {
        state.dom.plannedError.hidden = false;
        return;
      }
      state.plannedDuration = duration;
      savePref('planned-duration:' + state.deckId, duration > 0 ? duration : null);
      closePlanned(state);
      renderClock(state);
    }

    function handlePlannedKey(state, event) {
      if (!plannedIsOpen(state)) return false;
      const key = event.key;
      const planned = state.dom.planned;
      const minutes = state.dom.minutes;
      const minutesFocused = !minutes.hidden && minutes.contains(event.target);
      if (key === 'Escape' && (planned.contains(event.target) || !minutesFocused)) {
        event.preventDefault();
        closePlanned(state);
        return true;
      }
      if (!planned.contains(event.target)) return false;
      if (key === 'PageDown' || key === 'PageUp') {
        event.preventDefault();
        go(state, key === 'PageDown' ? 1 : -1);
      }
      return true;
    }

    function loadNotesSize() {
      const size = Number(loadPref('notes-size', DEFAULT_NOTES_SIZE));
      return Number.isInteger(size) && size >= 1 && size <= NOTES_SIZES ? size : DEFAULT_NOTES_SIZE;
    }

    function loadPlannedDuration(deckId) {
      const raw = loadPref('planned-duration:' + deckId, 0);
      if (
        typeof raw === 'number' &&
        Number.isInteger(raw) &&
        raw >= 0 &&
        raw <= MAX_PLANNED_DURATION
      ) {
        return raw;
      }
      const parsed = parsePlannedDuration(raw ? String(raw) : '');
      return Number.isNaN(parsed) ? 0 : parsed;
    }

    function applyNotesSize(state) {
      rootEl.setAttribute('data-kc-notes-size', String(state.notesSize));
      if (state.speakerWindow) {
        state.speakerWindow.layer.setAttribute('data-kc-notes-size', String(state.notesSize));
      }
    }

    function changeNotesSize(state, step) {
      if (state.dom.notes.hidden) return;
      state.notesSize = Math.min(Math.max(state.notesSize + step, 1), NOTES_SIZES);
      savePref('notes-size', state.notesSize);
      applyNotesSize(state);
    }

    // -------------------------------------------------------------------------------------
    // Pointeur laser (L) et zoom ×2 (Z)
    // -------------------------------------------------------------------------------------

    function getSlideRect() {
      const active = getActiveSlideEl();
      if (active) return active.getBoundingClientRect();
      const scaler = getScalerEl();
      return scaler ? scaler.getBoundingClientRect() : null;
    }

    function pointerOnSlide(state) {
      const pointer = state.pointer;
      const rect = state.zoomRect || getSlideRect();
      if (!pointer || !rect || !(rect.width > 0) || !(rect.height > 0)) return false;
      return (
        pointer.x >= rect.left &&
        pointer.x <= rect.right &&
        pointer.y >= rect.top &&
        pointer.y <= rect.bottom
      );
    }

    function renderLaser(state) {
      const laser = state.dom.laser;
      const covered = Boolean(state.screen) || !state.dom.help.hidden || !state.dom.grid.hidden;
      const visible = state.laser && !covered && pointerOnSlide(state);
      laser.hidden = !visible;
      if (visible) {
        laser.style.left = state.pointer.x + 'px';
        laser.style.top = state.pointer.y + 'px';
      }
    }

    function wakePointer(state) {
      rootEl.classList.remove('kc-present--idle');
      clearTimeout(state.idleTimer);
      if (state.laser) return;
      state.idleTimer = setTimeout(function () {
        rootEl.classList.add('kc-present--idle');
      }, IDLE_DELAY);
    }

    function toggleLaser(state) {
      state.laser = !state.laser;
      rootEl.classList.toggle('kc-present--laser', state.laser);
      wakePointer(state);
      renderLaser(state);
    }

    function resetZoom(state, instant) {
      if (!state.zoom) return false;
      const wasArmed = state.zoom === 'armed';
      const stage = getStageEl();
      const scaler = getScalerEl();
      state.zoom = null;
      rootEl.classList.remove('kc-present--zoom-armed', 'kc-present--zoomed');
      if (instant || prefersReducedMotion()) {
        rootEl.classList.remove('kc-present--zoom-transition');
      } else {
        rootEl.classList.add('kc-present--zoom-transition');
      }
      if (scaler) {
        scaler.style.transform = state.savedScalerTransform || '';
        if (instant) {
          void scaler.offsetWidth;
        }
      }
      if (stage) {
        stage.style.clipPath = '';
      }
      state.savedScalerTransform = '';
      state.zoomRect = null;
      if (wasArmed) clearStickyMessage(state);
      return true;
    }

    function armZoom(state) {
      state.zoom = 'armed';
      rootEl.classList.add('kc-present--zoom-armed');
      showStickyMessage(state, ZOOM_MESSAGE);
    }

    function zoomAt(state, event) {
      const stage = getStageEl();
      const scaler = getScalerEl();
      const rect = getSlideRect();
      if (!stage || !scaler || !rect || !(rect.width > 0) || !(rect.height > 0)) {
        resetZoom(state, true);
        return;
      }
      const stageRect = stage.getBoundingClientRect();
      const ox = rect.left - stageRect.left;
      const oy = rect.top - stageRect.top;
      const baseScale = rect.width / 1920;
      const x = Math.min(
        Math.max(rect.width / 2 - ZOOM_FACTOR * (event.clientX - rect.left), -rect.width),
        0
      );
      const y = Math.min(
        Math.max(rect.height / 2 - ZOOM_FACTOR * (event.clientY - rect.top), -rect.height),
        0
      );
      state.savedScalerTransform = scaler.style.transform;
      state.zoomRect = rect;
      state.zoom = 'zoomed';
      rootEl.classList.remove('kc-present--zoom-armed');
      rootEl.classList.add('kc-present--zoomed');
      if (!prefersReducedMotion()) {
        rootEl.classList.add('kc-present--zoom-transition');
      }
      clearStickyMessage(state);
      const insetRight = Math.max(0, stageRect.width - (ox + rect.width));
      const insetBottom = Math.max(0, stageRect.height - (oy + rect.height));
      stage.style.clipPath =
        'inset(' +
        Math.max(0, oy) +
        'px ' +
        insetRight +
        'px ' +
        insetBottom +
        'px ' +
        Math.max(0, ox) +
        'px)';
      scaler.style.transform =
        'translate(' + (ox + x) + 'px, ' + (oy + y) + 'px) scale(' + baseScale * ZOOM_FACTOR + ')';
    }

    function handleZoomKey(state, key) {
      if (!state.zoom) return false;
      if (key === 'z' || key === 'Z' || key === 'Escape') {
        resetZoom(state, false);
      } else if (NEXT_KEYS.includes(key) || PREVIOUS_KEYS.includes(key)) {
        resetZoom(state, true);
        go(state, NEXT_KEYS.includes(key) ? 1 : -1);
      } else if (['Home', 'End', 'Backspace', 'Enter'].includes(key) || /^[0-9]$/.test(key)) {
        resetZoom(state, true);
        return false;
      } else if (state.zoom === 'armed') {
        showStickyMessage(state, ZOOM_MESSAGE);
      }
      return true;
    }

    function handleZoomClick(state, event) {
      if (!state.zoom) return false;
      const rect = getSlideRect();
      const onSlide = Boolean(
        rect &&
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom
      );
      if (state.zoom === 'zoomed' || !onSlide) resetZoom(state, false);
      else zoomAt(state, event);
      return true;
    }

    // -------------------------------------------------------------------------------------
    // Relevé de réunion (R) pendant la présentation
    // -------------------------------------------------------------------------------------

    function persistMinutes(state) {
      const saved = saveMinutes(state.deckId, state.minutes);
      state.dom.minutesWarning.hidden = saved;
      notifyMinutesChange(state.minutes.entries.length);
    }

    function refreshMinutesWarning(state) {
      state.dom.minutesWarning.hidden = !minutesNotKept(state.deckId);
    }

    function renderMinutesPanel(state) {
      const list = state.dom.minutesList;
      const doc = list.ownerDocument || document;
      list.replaceChildren();
      state.minutes.entries
        .slice()
        .reverse()
        .forEach(function (entry) {
          const item = el('li', 'kc-present-entry', undefined, doc);
          const isAction = entry.kind === 'action';
          const badge = el(
            'span',
            'kc-present-badge' + (isAction ? ' kc-present-badge--action' : ''),
            isAction ? 'Action' : 'Remarque',
            doc
          );
          const metaParts = ['Diapo ' + entry.slideNumber, formatEntryTime(entry.at)].filter(
            Boolean
          );
          const removeBtn = el('button', 'kc-present-button', 'Supprimer', doc);
          removeBtn.type = 'button';
          removeBtn.dataset.entryId = entry.id;
          removeBtn.setAttribute('aria-label', 'Supprimer : ' + entry.text);
          item.append(
            badge,
            el('span', 'kc-present-entry-meta', metaParts.join(' · '), doc),
            el('p', 'kc-present-entry-text', entry.text, doc),
            removeBtn
          );
          list.appendChild(item);
        });
    }

    function setMinutesKind(state, kind) {
      state.minutesKind = kind;
      const isAction = kind === 'action';
      state.dom.minutesKind.textContent = isAction ? 'Action' : 'Remarque';
      state.dom.minutesKind.classList.toggle('kc-present-button--action', isAction);
      state.dom.minutesKind.setAttribute(
        'aria-label',
        "Type de l'entrée : " + (isAction ? 'action' : 'remarque') + ' (cliquer pour changer)'
      );
    }

    function addEntry(state, rawValue) {
      let text = String(rawValue || '').trim();
      let kind = state.minutesKind;
      if (text.startsWith('!')) {
        kind = 'action';
        text = text.slice(1).trim();
      }
      if (!text) return;
      const entry = {
        id: 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        kind: kind,
        text: text,
        slideNumber: Math.max(1, numberOf(state, state.index)),
        at: new Date().toISOString()
      };
      state.minutes.entries.push(entry);
      state.minutesAdded.add(entry.id);
      persistMinutes(state);
      renderMinutesPanel(state);
      setMinutesKind(state, 'remark');
    }

    function deleteEntry(state, id) {
      state.minutes.entries = state.minutes.entries.filter(function (entry) {
        return entry.id !== id;
      });
      state.minutesAdded.delete(id);
      persistMinutes(state);
      renderMinutesPanel(state);
      state.dom.minutesInput.focus();
    }

    function openMinutesPanel(state) {
      state.dom.minutes.hidden = false;
      refreshMinutesWarning(state);
      updateSide(state);
      refit(state);
      focusField(state, state.dom.minutesInput);
    }

    function closeMinutesPanel(state) {
      state.dom.minutes.hidden = true;
      updateSide(state);
      refit(state);
      restoreFocus(state);
    }

    function handleSpeakerWindowMinutesKey(state, event) {
      const key = event.key;
      if (state.dom.minutes.contains(event.target)) {
        if (key === 'Escape') {
          event.preventDefault();
          restoreFocus(state);
        } else if (key === 'PageDown' || key === 'PageUp') {
          event.preventDefault();
          go(state, key === 'PageDown' ? 1 : -1);
        }
        return true;
      }
      if (key === 'r' || key === 'R') {
        event.preventDefault();
        focusField(state, state.dom.minutesInput);
        return true;
      }
      return false;
    }

    function handleMinutesKey(state, event) {
      const minutes = state.dom.minutes;
      if (minutes.hidden) return false;
      if (state.speakerWindow) return handleSpeakerWindowMinutesKey(state, event);
      const key = event.key;
      if (key === 'Escape') {
        event.preventDefault();
        closeMinutesPanel(state);
        return true;
      }
      if (minutes.contains(event.target)) {
        if (key === 'PageDown' || key === 'PageUp') {
          event.preventDefault();
          go(state, key === 'PageDown' ? 1 : -1);
        }
        return true;
      }
      if (key === 'r' || key === 'R') {
        event.preventDefault();
        state.dom.minutesInput.focus();
        return true;
      }
      return false;
    }

    // -------------------------------------------------------------------------------------
    // Vue d'ensemble grille (G) en présentation
    // -------------------------------------------------------------------------------------

    function buildGridCells(container, indices, currentIndex, showHiddenBadge) {
      const slides = getSlideElements();
      container.replaceChildren();
      indices.forEach(function (idx, rankIdx) {
        const title = getSlideTitle(idx);
        const hidden = isSlideHidden(idx);
        const rankNum = rankIdx + 1;
        const cell = el('button', 'kc-present-cell');
        cell.type = 'button';
        cell.dataset.index = String(idx);
        cell.setAttribute(
          'aria-label',
          'Diapositive ' + rankNum + (title ? ' : ' + title : '') + (hidden ? ' (masquée)' : '')
        );
        if (idx === currentIndex) cell.setAttribute('aria-current', 'true');

        const box = el('span', 'kc-present-cell-box');
        const frame = el('span', 'kc-present-thumb-frame kc-present-cell-frame');
        mountSlideClone(frame, slides[idx], document);
        box.appendChild(frame);

        const meta = el('span', 'kc-present-cell-meta');
        meta.appendChild(el('span', 'kc-present-cell-number', String(rankNum)));
        if (title) meta.appendChild(el('span', 'kc-present-cell-title', title));
        if (showHiddenBadge && hidden) {
          meta.appendChild(el('span', 'kc-present-cell-hidden', 'Masquée'));
        }
        cell.append(box, meta);
        container.appendChild(cell);
      });
    }

    function openGridOverlay(state) {
      const grid = state.dom.grid;
      buildGridCells(grid, state.visible, state.index, false);
      grid.hidden = false;
      renderLaser(state);
      fitThumbnails(state);
      const current = grid.querySelector('[aria-current="true"]');
      if (current instanceof HTMLElement) current.focus();
    }

    function closeGridOverlay(state) {
      state.dom.grid.hidden = true;
      state.dom.grid.replaceChildren();
      restoreFocus(state);
      renderLaser(state);
    }

    function moveInGrid(state, key) {
      const cells = Array.prototype.slice.call(state.dom.grid.querySelectorAll('.kc-present-cell'));
      if (!cells.length) return;
      const pos = Math.max(cells.indexOf(document.activeElement), 0);
      let columns = 1;
      while (columns < cells.length && cells[columns].offsetTop === cells[0].offsetTop) {
        columns += 1;
      }
      const offsets = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns, ArrowUp: -columns };
      let target = pos + (offsets[key] || 0);
      if (key === 'Home') target = 0;
      if (key === 'End') target = cells.length - 1;
      cells[Math.min(Math.max(target, 0), cells.length - 1)].focus();
    }

    function selectGridCell(state, target) {
      const cell = target instanceof Element ? target.closest('.kc-present-cell') : null;
      if (!(cell instanceof HTMLElement)) return;
      const idx = Number(cell.dataset.index);
      closeGridOverlay(state);
      jumpTo(state, idx);
    }

    function handleGridKey(state, key) {
      if (key === 'Escape' || key === 'g' || key === 'G') closeGridOverlay(state);
      else if (key === 'Enter' || key === ' ') selectGridCell(state, document.activeElement);
      else if (key.startsWith('Arrow') || key === 'Home' || key === 'End') moveInGrid(state, key);
    }

    // -------------------------------------------------------------------------------------
    // Écran noir (B / .) ou blanc (W) et Aide (? / H)
    // -------------------------------------------------------------------------------------

    function updateSpeakerWindowScreen(state) {
      const sw = state.speakerWindow;
      if (!sw) return;
      sw.screen.hidden = !state.screen;
      sw.screen.textContent = state.screen === 'white' ? 'Écran blanc' : 'Écran noir';
    }

    function showScreen(state, color) {
      const black = state.dom.black;
      black.hidden = !color;
      black.classList.toggle('kc-present-black--white', color === 'white');
      state.dom.progress.hidden = Boolean(color);
      state.screen = color;
      updateSpeakerWindowScreen(state);
      renderLaser(state);
      if (!color) refit(state);
    }

    function helpIsOpen(state) {
      return (
        !state.dom.help.hidden || Boolean(state.speakerWindow && !state.speakerWindow.help.hidden)
      );
    }

    function helpOf(state, event) {
      return fromSpeakerWindow(event) && state.speakerWindow
        ? state.speakerWindow.help
        : state.dom.help;
    }

    function openHelpOverlay(state, event) {
      helpOf(state, event).hidden = false;
      renderLaser(state);
    }

    function closeHelpOverlay(state, event) {
      if (event) {
        helpOf(state, event).hidden = true;
      } else {
        state.dom.help.hidden = true;
        if (state.speakerWindow) state.speakerWindow.help.hidden = true;
      }
      renderLaser(state);
    }

    function closeOpenLayers(state) {
      let closed = false;
      if (!state.dom.minutes.hidden && !state.speakerWindow) {
        closeMinutesPanel(state);
        closed = true;
      }
      if (plannedIsOpen(state)) {
        closePlanned(state);
        closed = true;
      }
      if (helpIsOpen(state)) {
        closeHelpOverlay(state, null);
        closed = true;
      }
      if (state.screen) {
        showScreen(state, null);
        closed = true;
      }
      if (resetZoom(state, false)) closed = true;
      if (!state.dom.grid.hidden) {
        closeGridOverlay(state);
        closed = true;
      }
      if (state.numberBuffer) {
        state.numberBuffer = '';
        updateIndicator(state);
        closed = true;
      }
      return closed;
    }

    // -------------------------------------------------------------------------------------
    // Fenêtre orateur (O)
    // -------------------------------------------------------------------------------------

    function cloneStylesToSpeaker(doc) {
      doc.documentElement.style.cssText = document.documentElement.style.cssText;
      const kcStyle = document.documentElement.getAttribute('data-kc-style');
      if (kcStyle) doc.documentElement.setAttribute('data-kc-style', kcStyle);
      const loads = [];
      const nodes = document.querySelectorAll('link[rel="stylesheet"], style');
      Array.prototype.forEach.call(nodes, function (node) {
        if (node.tagName === 'STYLE') {
          const style = doc.createElement('style');
          style.textContent = node.textContent;
          doc.head.appendChild(style);
          return;
        }
        const link = doc.createElement('link');
        link.rel = 'stylesheet';
        loads.push(
          new Promise(function (resolve) {
            link.addEventListener('load', resolve);
            link.addEventListener('error', resolve);
          })
        );
        link.href = node.href;
        doc.head.appendChild(link);
      });
      return Promise.all(loads);
    }

    function openBlankPopup() {
      let win = null;
      try {
        win = window.open('', SPEAKER_WINDOW_NAME, 'popup');
        if (!win) return null;
        const doc = win.document;
        doc.open();
        doc.write(
          '<!doctype html><html lang="fr"><head><meta charset="utf-8"></head><body></body></html>'
        );
        doc.close();
        return win;
      } catch {
        try {
          if (win) win.close();
        } catch {
          // Fenêtre inutilisable.
        }
        return null;
      }
    }

    function onSpeakerWindowClick(state, event) {
      clearStickyMessage(state);
      if (state.speakerWindow && !state.speakerWindow.help.hidden) {
        closeHelpOverlay(state, event);
        return;
      }
      if (state.screen || !state.dom.grid.hidden) return;
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest('.kc-present-speaker-frame, .kc-present-next')
      ) {
        go(state, 1);
      }
    }

    function openSpeakerWindow(state) {
      const win = openBlankPopup();
      if (!win) {
        showStickyMessage(state, SPEAKER_WINDOW_BLOCKED_MESSAGE);
        return;
      }
      const doc = win.document;
      doc.title = 'Orateur : ' + getDeckTitle();
      const dom = state.dom;

      const layer = el('div', 'kc-present-speaker', undefined, doc);
      layer.tabIndex = -1;
      layer.setAttribute('role', 'region');
      layer.setAttribute('aria-label', 'Fenêtre orateur');

      const left = el('div', 'kc-present-speaker-left', undefined, doc);
      const area = el('div', 'kc-present-speaker-area', undefined, doc);
      const frame = el('div', 'kc-present-thumb-frame kc-present-speaker-frame', undefined, doc);
      const screenBadge = el('p', 'kc-present-speaker-screen', '', doc);
      screenBadge.hidden = true;
      area.append(frame, screenBadge);
      left.append(area, dom.nextSection);

      const help = buildHelpOverlay(doc);
      layer.append(left, dom.side, help);
      doc.body.appendChild(layer);

      const sw = {
        window: win,
        doc: doc,
        layer: layer,
        area: area,
        frame: frame,
        screen: screenBadge,
        help: help,
        ready: false,
        listeners: []
      };
      const listen = listenerTo(sw.listeners);
      listen(doc, 'keydown', onKeydown, true);
      listen(layer, 'click', function (event) {
        onSpeakerWindowClick(state, event);
      });
      listen(win, 'resize', function () {
        refit(state);
      });
      listen(win, 'pagehide', function () {
        closeSpeakerWindow(state);
      });
      state.speakerWindow = sw;

      resetZoom(state, true);
      rootEl.classList.remove('kc-present--notes');
      dom.notes.hidden = false;
      dom.minutes.hidden = false;
      dom.minutesClose.hidden = true;
      updateSide(state);
      refreshMinutesWarning(state);
      applyNotesSize(state);
      renderSpeakerWindowSlide(state);
      updateSpeakerWindowScreen(state);
      updateNotes(state);
      renderClock(state);
      refit(state);

      cloneStylesToSpeaker(doc)
        .then(function () {
          return doc.fonts ? doc.fonts.ready : null;
        })
        .then(function () {
          if (state.speakerWindow !== sw) return;
          sw.ready = true;
          refit(state);
        });
      layer.focus();
    }

    function restoreSide(state) {
      const dom = state.dom;
      try {
        dom.notes.appendChild(dom.nextSection);
        rootEl.insertBefore(dom.side, dom.grid);
      } catch {
        // Document de la fenêtre orateur déjà libéré.
      }
    }

    function releaseSpeakerWindow(state) {
      const sw = state.speakerWindow;
      if (!sw) return;
      state.speakerWindow = null;
      try {
        sw.window.close();
      } catch {
        // Fenêtre déjà fermée.
      }
      removeListeners(sw.listeners);
    }

    function closeSpeakerWindow(state) {
      if (!state.speakerWindow) return;
      const dom = state.dom;
      restoreSide(state);
      releaseSpeakerWindow(state);
      dom.minutes.hidden = true;
      dom.minutesClose.hidden = false;
      resetZoom(state, true);
      setNotesOpen(state, false);
      focusActiveSlide();
    }

    function toggleSpeakerWindow(state) {
      if (state.speakerWindow) closeSpeakerWindow(state);
      else openSpeakerWindow(state);
    }

    function tick(state) {
      if (state.speakerWindow && state.speakerWindow.window.closed) {
        closeSpeakerWindow(state);
      } else {
        renderClock(state);
      }
    }

    // -------------------------------------------------------------------------------------
    // Plein écran et verrouillage Échap
    // -------------------------------------------------------------------------------------

    function enterFullscreen(state) {
      if (!rootEl.requestFullscreen) {
        state.fullscreenLeft = false;
        return;
      }
      try {
        const promise = rootEl.requestFullscreen();
        if (promise && typeof promise.catch === 'function') {
          promise.catch(function () {
            state.fullscreenLeft = false;
          });
        }
      } catch {
        state.fullscreenLeft = false;
      }
    }

    function lockEscape() {
      try {
        const attempt =
          navigator.keyboard &&
          typeof navigator.keyboard.lock === 'function' &&
          navigator.keyboard.lock(['Escape']);
        if (attempt && typeof attempt.catch === 'function') {
          attempt.catch(function () {});
        }
      } catch {
        // Verrouillage indisponible : la sortie progressive reste active.
      }
    }

    function unlockEscape() {
      try {
        if (navigator.keyboard && typeof navigator.keyboard.unlock === 'function') {
          navigator.keyboard.unlock();
        }
      } catch {
        // Rien à déverrouiller.
      }
    }

    function onFullscreenChange() {
      const state = session;
      if (!state) return;
      const fsEl = document.fullscreenElement;
      if (fsEl && (fsEl === rootEl || rootEl.contains(fsEl))) {
        state.wasFullscreen = true;
        state.fullscreenLeft = false;
        if (state.message === FULLSCREEN_LEFT_MESSAGE) clearStickyMessage(state);
        lockEscape();
      } else if (!fsEl) {
        state.wasFullscreen = false;
        unlockEscape();
        if (closeOpenLayers(state) || state.speakerWindow) {
          state.fullscreenLeft = true;
          showStickyMessage(state, FULLSCREEN_LEFT_MESSAGE);
          refit(state);
        } else {
          leave();
        }
      }
    }

    // -------------------------------------------------------------------------------------
    // Aiguillage clavier (7 couches) et clic en présentation
    // -------------------------------------------------------------------------------------

    function handlePresentKey(state, event) {
      const key = event.key;
      if (NEXT_KEYS.includes(key)) go(state, 1);
      else if (PREVIOUS_KEYS.includes(key)) go(state, -1);
      else if (key === 'Home') jumpBy(state, -Infinity);
      else if (key === 'End') jumpBy(state, Infinity);
      else if (key === 'Backspace') jumpBack(state);
      else if (key === 'n' || key === 'N') toggleNotes(state);
      else if (key === 'r' || key === 'R') openMinutesPanel(state);
      else if (key === 'p' || key === 'P') togglePause(state);
      else if (key === 't' || key === 'T') openPlanned(state);
      else if (PLUS_KEYS.includes(key)) changeNotesSize(state, 1);
      else if (MINUS_KEYS.includes(key)) changeNotesSize(state, -1);
      else if (key === 'o' || key === 'O') toggleSpeakerWindow(state);
      else if (key === 'l' || key === 'L') toggleLaser(state);
      else if (key === 'z' || key === 'Z') armZoom(state);
      else if (key === 'g' || key === 'G') openGridOverlay(state);
      else if (key === 'b' || key === 'B' || key === '.') showScreen(state, 'black');
      else if (key === 'w' || key === 'W') showScreen(state, 'white');
      else if (key === '?' || key === 'h' || key === 'H') openHelpOverlay(state, event);
      else if (key === 'Escape' || key === 'f' || key === 'F') leave();
    }

    function onKeydown(event) {
      const state = session;
      if (!state) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (document.querySelector('dialog[open]')) return;
      event.stopPropagation();
      const key = event.key;
      if (key === 'Shift' || key === 'Tab' || /^F\d+$/.test(key)) return;
      clearStickyMessage(state);

      // Couche 1 : durée prévue (T) et relevé (R).
      if (
        (!state.screen || state.speakerWindow) &&
        (handlePlannedKey(state, event) || handleMinutesKey(state, event))
      ) {
        return;
      }

      event.preventDefault();
      if (fromSpeakerWindow(event) && /^[lLzZ]$/.test(key)) return;

      // Couche 2 : aide raccourcis.
      if (!helpOf(state, event).hidden) {
        if (key === 'Escape' || key === '?' || key === 'h' || key === 'H') {
          closeHelpOverlay(state, event);
        }
        return;
      }
      // Couche 3 : écran noir ou blanc.
      if (state.screen) {
        showScreen(state, null);
        return;
      }
      // Couche 4 : zoom ×2.
      if (handleZoomKey(state, key)) return;
      // Couche 5 : vue d'ensemble grille.
      if (!state.dom.grid.hidden) {
        handleGridKey(state, key);
        return;
      }
      // Couche 6 : numéro en cours de saisie.
      if (/^[0-9]$/.test(key)) {
        state.numberBuffer = (state.numberBuffer + key).slice(0, 3);
        updateIndicator(state);
        flashIndicator(state);
        return;
      }
      if (key === 'Enter' && state.numberBuffer) {
        goToNumber(state, Number(state.numberBuffer));
        return;
      }
      if (key === 'Escape' && state.numberBuffer) {
        state.numberBuffer = '';
        updateIndicator(state);
        return;
      }
      if (key === 'Backspace' && state.numberBuffer) {
        state.numberBuffer = state.numberBuffer.slice(0, -1);
        updateIndicator(state);
        flashIndicator(state);
        return;
      }
      // Couche 7 : présentation principale.
      handlePresentKey(state, event);
    }

    function onClick(event) {
      const state = session;
      if (!state) return;
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest('.kc-deck-bar, .kc-deck-list, .kc-deck-notes, .kc-deck-inspector, dialog')
      ) {
        return;
      }
      event.stopPropagation();
      clearStickyMessage(state);
      if (!state.dom.help.hidden) closeHelpOverlay(state, event);
      else if (state.fullscreenLeft) enterFullscreen(state);
      else if (state.screen) showScreen(state, null);
      else if (handleZoomClick(state, event)) return;
      else if (!state.dom.grid.hidden) selectGridCell(state, target);
      else if (!(target instanceof Element && target.closest('.kc-present-side'))) {
        go(state, 1);
      }
    }

    // -------------------------------------------------------------------------------------
    // Entrée / sortie du mode présentation
    // -------------------------------------------------------------------------------------

    function teardown(state) {
      if (session === state) session = null;
      removeListeners(state.listeners);
      clearTimeout(state.idleTimer);
      clearTimeout(state.indicatorTimer);
      clearInterval(state.clockTimer);
      resetZoom(state, true);
      restoreSide(state);
      releaseSpeakerWindow(state);
      if (state.wasFullscreen) unlockEscape();
      rootEl.classList.remove(
        'kc-present--idle',
        'kc-present--laser',
        'kc-present--notes',
        'kc-present--zoom-armed',
        'kc-present--zoomed',
        'kc-present--zoom-transition'
      );
      rootEl.removeAttribute('data-kc-notes-size');
      state.dom.mountedNodes.forEach(function (node) {
        if (node && node.parentNode) node.parentNode.removeChild(node);
      });
      document.body.setAttribute('data-kc-mode', 'normal');
      if (document.fullscreenElement && document.exitFullscreen) {
        try {
          const closed = document.exitFullscreen();
          if (closed && typeof closed.catch === 'function') closed.catch(function () {});
        } catch {
          // Déjà sorti du plein écran.
        }
      }
    }

    function enter(startIndex, options) {
      if (session) return true;
      const visible = getVisibleIndices();
      if (!visible.length) return false;
      const opts = options || {};
      const deckId = getDeckId();
      const dom = buildPresentationDom();
      const state = {
        deckId: deckId,
        visible: visible,
        dom: dom,
        index: -1,
        initialized: false,
        numberBuffer: '',
        message: '',
        screen: null,
        jumpFrom: null,
        fullscreenLeft: false,
        wasFullscreen: false,
        minutes: loadMinutes(deckId),
        minutesKind: 'remark',
        minutesAdded: new Set(),
        startedAt: Date.now(),
        pausedAt: null,
        pausedTotal: 0,
        plannedDuration: loadPlannedDuration(deckId),
        notesSize: loadNotesSize(),
        laser: false,
        zoom: null,
        zoomRect: null,
        savedScalerTransform: '',
        pointer: null,
        idleTimer: 0,
        indicatorTimer: 0,
        clockTimer: 0,
        listeners: [],
        speakerWindow: null
      };

      session = state;
      dom.mountedNodes.forEach(function (node) {
        rootEl.appendChild(node);
      });
      document.body.setAttribute('data-kc-mode', 'presentation');

      const count = getSlideCount();
      const requested = Number.isInteger(startIndex) ? startIndex : getCurrentZeroIndex();
      const bounded = Math.min(Math.max(requested, 0), Math.max(0, count - 1));
      try {
        showSlide(state, nearestVisible(visible, bounded));
      } catch (err) {
        teardown(state);
        throw err;
      }

      const listen = listenerTo(state.listeners);
      listen(document, 'keydown', onKeydown, true);
      listen(rootEl, 'click', onClick, false);
      listen(
        dom.notes,
        'click',
        function (event) {
          event.stopPropagation();
          clearStickyMessage(state);
          resetZoom(state, false);
        },
        false
      );
      listen(
        dom.minutes,
        'click',
        function (event) {
          event.stopPropagation();
          clearStickyMessage(state);
          resetZoom(state, false);
        },
        false
      );
      listen(dom.minutesClose, 'click', function () {
        closeMinutesPanel(state);
      });
      listen(dom.minutesKind, 'click', function () {
        setMinutesKind(state, state.minutesKind === 'action' ? 'remark' : 'action');
      });
      listen(dom.minutesForm, 'submit', function (event) {
        event.preventDefault();
        addEntry(state, dom.minutesInput.value);
        dom.minutesInput.value = '';
      });
      listen(dom.minutesList, 'click', function (event) {
        const btn = event.target instanceof Element ? event.target.closest('button') : null;
        if (btn instanceof HTMLElement && btn.dataset.entryId) {
          deleteEntry(state, btn.dataset.entryId);
        }
      });
      listen(dom.planned, 'submit', function (event) {
        event.preventDefault();
        submitPlanned(state);
      });
      listen(rootEl, 'mousemove', function (event) {
        state.pointer = { x: event.clientX, y: event.clientY };
        wakePointer(state);
        renderLaser(state);
      });
      listen(rootEl, 'mouseleave', function () {
        state.pointer = null;
        renderLaser(state);
      });
      listen(window, 'resize', function () {
        resetZoom(state, true);
        refit(state);
        renderLaser(state);
      });
      listen(document, 'fullscreenchange', onFullscreenChange);
      listen(window, 'pagehide', function () {
        restoreSide(state);
        releaseSpeakerWindow(state);
      });

      renderMinutesPanel(state);
      applyNotesSize(state);
      renderClock(state);
      state.clockTimer = setInterval(function () {
        tick(state);
      }, 500);

      wakePointer(state);
      focusActiveSlide();

      if (!opts.skipFullscreen) {
        enterFullscreen(state);
      }

      dom.indicatorText.textContent = dom.position.textContent + ' · ' + HINT_MESSAGE;
      flashIndicator(state);
      requestAnimationFrame(function () {
        if (session === state) refit(state);
      });
      return true;
    }

    function leave() {
      const state = session;
      if (!state) return;
      const lastIndex = state.index;
      const minutesAddedCount = state.minutesAdded.size;
      teardown(state);

      const presentBtn = rootEl.querySelector('[data-kc-present]');
      if (presentBtn instanceof HTMLElement) {
        presentBtn.focus({ preventScroll: true });
      }
      if (typeof ctx.onExit === 'function') {
        ctx.onExit(lastIndex, { minutesAdded: minutesAddedCount });
      }
      if (minutesAddedCount > 0) {
        openMinutesDialog();
      }
    }

    // -------------------------------------------------------------------------------------
    // Modale <dialog> Relevé de réunion
    // -------------------------------------------------------------------------------------

    function buildMinutesPlainText(entries) {
      if (!entries.length) return '';
      const first = new Date(entries[0].at);
      const dateStr = Number.isNaN(first.getTime())
        ? ''
        : ' (' +
          pad2(first.getDate()) +
          '/' +
          pad2(first.getMonth() + 1) +
          '/' +
          first.getFullYear() +
          ')';
      const formatLine = function (entry) {
        return (
          '- ' +
          entry.text +
          ' (diapositive ' +
          entry.slideNumber +
          ', ' +
          formatEntryTime(entry.at, entries[0].at) +
          ')'
        );
      };
      const sections = [
        [
          'Actions',
          entries.filter(function (entry) {
            return entry.kind === 'action';
          })
        ],
        [
          'Remarques',
          entries.filter(function (entry) {
            return entry.kind !== 'action';
          })
        ]
      ]
        .filter(function (pair) {
          return pair[1].length > 0;
        })
        .map(function (pair) {
          return [pair[0]].concat(pair[1].map(formatLine)).join('\n');
        });
      return 'Relevé : ' + getDeckTitle() + dateStr + '\n\n' + sections.join('\n\n') + '\n';
    }

    function ensureMinutesDialog() {
      if (minutesDialog && minutesDialog.isConnected) return minutesDialog;
      const dialog = el('dialog', 'kc-present-dialog');
      dialog.setAttribute('aria-labelledby', 'kc-present-minutes-title');
      wireModalDialog(dialog);

      const head = el('div', 'kc-present-dialog-head');
      const title = el('h2', 'kc-present-dialog-title', 'Relevé de réunion');
      title.id = 'kc-present-minutes-title';
      const closeX = el('button', 'kc-present-dialog-btn', 'Fermer');
      closeX.type = 'button';
      closeX.addEventListener('click', function () {
        dialog.close();
      });
      head.append(title, closeX);

      const body = el('div', 'kc-present-dialog-body');
      const status = el('p', 'kc-present-dialog-status');
      status.setAttribute('role', 'status');

      const foot = el('div', 'kc-present-dialog-foot');
      const copyBtn = el('button', 'kc-present-dialog-btn', 'Copier');
      copyBtn.type = 'button';
      const downloadBtn = el('button', 'kc-present-dialog-btn', 'Télécharger');
      downloadBtn.type = 'button';
      const conclusionBtn = el(
        'button',
        'kc-present-dialog-btn kc-present-dialog-btn--primary',
        'Ajouter à la Conclusion'
      );
      conclusionBtn.type = 'button';
      const clearBtn = el(
        'button',
        'kc-present-dialog-btn kc-present-dialog-btn--danger',
        CLEAR_LABEL
      );
      clearBtn.type = 'button';
      const closeBtn = el('button', 'kc-present-dialog-btn', 'Fermer');
      closeBtn.type = 'button';

      foot.append(status, copyBtn, downloadBtn, conclusionBtn, clearBtn, closeBtn);
      dialog.append(head, body, foot);

      function resetClearButton() {
        clearBtn.textContent = CLEAR_LABEL;
        delete clearBtn.dataset.confirm;
      }

      function renderDialogContent() {
        const entries = loadMinutes(getDeckId()).entries;
        body.replaceChildren();
        status.textContent = '';
        resetClearButton();

        if (!entries.length) {
          body.appendChild(el('p', 'kc-present-dialog-empty', 'Le relevé est vide.'));
        } else {
          const renderGroup = function (label, isActionGroup) {
            const groupEntries = entries.filter(function (entry) {
              return (entry.kind === 'action') === isActionGroup;
            });
            if (!groupEntries.length) return;
            const sec = el('section', 'kc-present-minutes-section');
            sec.appendChild(el('h3', 'kc-present-minutes-subtitle', label));
            const ul = el('ul', 'kc-present-minutes-dl');
            groupEntries.forEach(function (entry) {
              const li = el('li', 'kc-present-minutes-item');
              li.appendChild(el('p', 'kc-present-minutes-item-text', entry.text));
              li.appendChild(
                el(
                  'span',
                  'kc-present-minutes-item-meta',
                  'Diapositive ' +
                    entry.slideNumber +
                    ' · ' +
                    formatEntryTime(entry.at, entries[0].at)
                )
              );
              ul.appendChild(li);
            });
            sec.appendChild(ul);
            body.appendChild(sec);
          };
          renderGroup('Actions', true);
          renderGroup('Remarques', false);
        }

        const hasEntries = entries.length > 0;
        const actionTexts = entries
          .filter(function (entry) {
            return entry.kind === 'action';
          })
          .map(function (entry) {
            return entry.text;
          });
        copyBtn.hidden = !hasEntries;
        downloadBtn.hidden = !hasEntries;
        clearBtn.hidden = !hasEntries;
        conclusionBtn.hidden =
          actionTexts.length === 0 || typeof ctx.onAddConclusionActions !== 'function';
      }

      copyBtn.addEventListener('click', function () {
        const entries = loadMinutes(getDeckId()).entries;
        const text = buildMinutesPlainText(entries);
        if (!text) return;
        copyPlainText(text).then(function (ok) {
          status.textContent = ok ? 'Relevé copié.' : 'Copie impossible : utilisez Télécharger.';
        });
      });

      downloadBtn.addEventListener('click', function () {
        const entries = loadMinutes(getDeckId()).entries;
        const text = buildMinutesPlainText(entries);
        if (!text) return;
        const slug = getDeckId().replace(/[^a-zA-Z0-9_-]+/g, '-') || 'diaporama';
        downloadTextFile(slug + '-releve.txt', text);
        status.textContent = 'Relevé téléchargé.';
      });

      conclusionBtn.addEventListener('click', function () {
        if (typeof ctx.onAddConclusionActions !== 'function') return;
        const actionTexts = loadMinutes(getDeckId())
          .entries.filter(function (entry) {
            return entry.kind === 'action';
          })
          .map(function (entry) {
            return entry.text;
          });
        if (!actionTexts.length) return;
        ctx.onAddConclusionActions(actionTexts);
        dialog.close();
        announceGlobal(
          actionTexts.length === 1
            ? '1 action ajoutée à la Conclusion.'
            : actionTexts.length + ' actions ajoutées à la Conclusion.'
        );
      });

      clearBtn.addEventListener('click', function () {
        if (clearBtn.dataset.confirm !== 'true') {
          clearBtn.dataset.confirm = 'true';
          clearBtn.textContent = CLEAR_CONFIRM_LABEL;
          return;
        }
        saveMinutes(getDeckId(), { entries: [] });
        notifyMinutesChange(0);
        renderDialogContent();
        closeBtn.focus();
      });

      closeBtn.addEventListener('click', function () {
        dialog.close();
      });

      dialog.addEventListener('close', resetClearButton);
      dialog._renderContent = renderDialogContent;
      document.body.appendChild(dialog);
      minutesDialog = dialog;
      return dialog;
    }

    function openMinutesDialog() {
      const dialog = ensureMinutesDialog();
      dialog._renderContent();
      if (!dialog.open) dialog.showModal();
    }

    // -------------------------------------------------------------------------------------
    // Modale <dialog> Aide raccourcis (hors présentation)
    // -------------------------------------------------------------------------------------

    function ensureHelpDialog() {
      if (helpDialog && helpDialog.isConnected) return helpDialog;
      const dialog = el('dialog', 'kc-present-dialog kc-present-dialog--wide');
      dialog.setAttribute('aria-labelledby', 'kc-present-help-dialog-title');
      wireModalDialog(dialog);

      const head = el('div', 'kc-present-dialog-head');
      const title = el('h2', 'kc-present-dialog-title', 'Raccourcis clavier');
      title.id = 'kc-present-help-dialog-title';
      const closeX = el('button', 'kc-present-dialog-btn', 'Fermer');
      closeX.type = 'button';
      closeX.addEventListener('click', function () {
        dialog.close();
      });
      head.append(title, closeX);

      const body = el('div', 'kc-present-dialog-body');
      body.appendChild(buildHelpGroups(document));

      const foot = el('div', 'kc-present-dialog-foot');
      const closeBtn = el('button', 'kc-present-dialog-btn', 'Fermer');
      closeBtn.type = 'button';
      closeBtn.addEventListener('click', function () {
        dialog.close();
      });
      foot.appendChild(closeBtn);

      dialog.append(head, body, foot);
      document.body.appendChild(dialog);
      helpDialog = dialog;
      return dialog;
    }

    function openHelp() {
      if (session) {
        openHelpOverlay(session, null);
        return;
      }
      const dialog = ensureHelpDialog();
      if (!dialog.open) dialog.showModal();
    }

    // -------------------------------------------------------------------------------------
    // Modale <dialog> Vue d'ensemble grille (hors présentation)
    // -------------------------------------------------------------------------------------

    function ensureGridDialog() {
      if (gridDialog && gridDialog.isConnected) return gridDialog;
      const dialog = el('dialog', 'kc-present-dialog kc-present-dialog--wide');
      dialog.setAttribute('aria-labelledby', 'kc-present-grid-dialog-title');
      wireModalDialog(dialog);

      const head = el('div', 'kc-present-dialog-head');
      const title = el('h2', 'kc-present-dialog-title', "Vue d'ensemble");
      title.id = 'kc-present-grid-dialog-title';
      const closeX = el('button', 'kc-present-dialog-btn', 'Fermer');
      closeX.type = 'button';
      closeX.addEventListener('click', function () {
        dialog.close();
      });
      head.append(title, closeX);

      const body = el('div', 'kc-present-dialog-body');
      const gridContainer = el('div', 'kc-present-dialog-grid');
      body.appendChild(gridContainer);

      gridContainer.addEventListener('click', function (event) {
        const cell =
          event.target instanceof Element ? event.target.closest('.kc-present-cell') : null;
        if (!(cell instanceof HTMLElement)) return;
        const idx = Number(cell.dataset.index);
        dialog.close();
        navigateDeckTo(idx);
      });

      dialog.addEventListener('close', function () {
        gridContainer.replaceChildren();
      });

      dialog.append(head, body);
      dialog._gridContainer = gridContainer;
      document.body.appendChild(dialog);
      gridDialog = dialog;
      return dialog;
    }

    function openGrid() {
      if (session) {
        openGridOverlay(session);
        return;
      }
      const dialog = ensureGridDialog();
      const count = getSlideCount();
      const allIndices = [];
      for (let i = 0; i < count; i += 1) allIndices.push(i);
      const curIdx = getCurrentZeroIndex();
      buildGridCells(dialog._gridContainer, allIndices, curIdx, true);
      if (!dialog.open) dialog.showModal();
      requestAnimationFrame(function () {
        const frames = dialog._gridContainer.querySelectorAll('.kc-present-cell-frame');
        Array.prototype.forEach.call(frames, function (frame) {
          if (frame instanceof HTMLElement && frame.parentElement) {
            fitThumbFrame(frame, frame.parentElement.clientWidth, 0);
          }
        });
        const current = dialog._gridContainer.querySelector('[aria-current="true"]');
        if (current instanceof HTMLElement) current.focus();
      });
    }

    function hasMinutes() {
      return loadMinutes(getDeckId()).entries.length > 0;
    }

    // -------------------------------------------------------------------------------------
    // Détection URL #present ou #present-N à l'ouverture
    // -------------------------------------------------------------------------------------

    function enterFromPresentMatch(match) {
      if (!match || session) return;
      const visible = getVisibleIndices();
      if (!visible.length) return;
      const requestedRank = match[1] ? Number(match[1]) : 1;
      const targetIndex =
        requestedRank >= 1 ? visible[Math.min(requestedRank, visible.length) - 1] : visible[0];
      enter(targetIndex, { skipFullscreen: true });
    }

    function checkPresentHash() {
      const match = /^#present(?:-(\d+))?$/i.exec(location.hash || '');
      enterFromPresentMatch(match);
    }

    const initialPresentMatch = /^#present(?:-(\d+))?$/i.exec(location.hash || '');
    if (initialPresentMatch) {
      setTimeout(function () {
        enterFromPresentMatch(initialPresentMatch);
      }, 0);
    }
    window.addEventListener('hashchange', checkPresentHash);

    return {
      enter: enter,
      leave: leave,
      isActive: function () {
        return session !== null;
      },
      openMinutesDialog: openMinutesDialog,
      openGrid: openGrid,
      openHelp: openHelp,
      hasMinutes: hasMinutes
    };
  }

  window.KitChartsPresent = { init: init };
})();
