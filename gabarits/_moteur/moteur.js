/**
 * @file gabarits/_moteur/moteur.js
 * Moteur principal du diaporama kit-charts (navigateur, sans dépendance, ES2018+).
 * Pose window.KitChartsDeck.init(), appelé une fois les graphiques initialisés.
 * Orchestre le modèle, le rendu, le stockage autonome, l'édition WYSIWYG, la pellicule,
 * l'inspecteur, le tableur, la galerie, l'apparence, les fragments JSON et le mode présentation.
 */
/* global window, document, location, history, ResizeObserver, HTMLElement, requestAnimationFrame */
(function () {
  'use strict';

  const W = 1920;
  const H = 1080;
  const ZOOM = 2; // les zones graphiques sont dessinées à demi-taille puis agrandies par le gabarit
  const PADDING = 16; // marge autour de la diapositive en vue normale
  let started = false;

  function readJsonScript(id) {
    const el = document.getElementById(id);
    if (!el || !el.textContent) return null;
    try {
      return JSON.parse(el.textContent);
    } catch {
      return null;
    }
  }

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function slugify(str) {
    const base = String(str || 'diaporama')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    return base || 'diaporama';
  }

  function isTypingTarget(target) {
    return Boolean(
      target &&
      target.closest &&
      target.closest(
        'input, select, textarea, [contenteditable="true"], [contenteditable="plaintext-only"]'
      )
    );
  }

  function isInteractiveTarget(target) {
    return Boolean(
      target &&
      target.closest &&
      target.closest(
        'button, a, input, select, textarea, [contenteditable="true"], [contenteditable="plaintext-only"]'
      )
    );
  }

  function hasOpenModalDialog() {
    return Boolean(document.querySelector('dialog[open]'));
  }

  function supportsNativePopover() {
    return typeof HTMLElement !== 'undefined' && 'popover' in HTMLElement.prototype;
  }

  function supportsAnchorPosition() {
    return Boolean(
      window.CSS &&
      typeof window.CSS.supports === 'function' &&
      window.CSS.supports('position-area', 'block-end')
    );
  }

  function positionPopoverFallback(triggerBtn, popEl) {
    if (!triggerBtn || !popEl || supportsAnchorPosition()) return;
    const rect = triggerBtn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    popEl.style.position = 'fixed';
    popEl.style.margin = '0';
    // Laisse mesurer la boîte du popover une fois visible
    requestAnimationFrame(function () {
      const pw = popEl.offsetWidth || 240;
      const ph = popEl.offsetHeight || 200;
      let left = rect.left;
      if (left + pw > vw - 8) left = Math.max(8, rect.right - pw);
      let top = rect.bottom + 6;
      if (top + ph > vh - 8) top = Math.max(8, rect.top - ph - 6);
      popEl.style.left = Math.round(left) + 'px';
      popEl.style.top = Math.round(top) + 'px';
    });
  }

  function init() {
    if (started) return;
    const root = document.querySelector('[data-kc-deck]');
    if (!root) return;
    started = true;

    const Storage = window.KitChartsDeckStorage || null;
    const Model = window.KitChartsDeckModel || null;
    const Render = window.KitChartsDeckRender || null;

    // 1. Capture le HTML initial propre AVANT toute mutation DOM
    if (Storage && typeof Storage.captureSource === 'function') {
      Storage.captureSource();
    }

    // 2. Hydratation du modèle depuis les blocs JSON embarqués
    const initialState = readJsonScript('kc-deck-state');
    const catalog = readJsonScript('kc-deck-catalog');
    const stylesCatalog = readJsonScript('kc-styles-catalog');
    const store =
      initialState && Model && typeof Model.createStore === 'function'
        ? Model.createStore(initialState, catalog, stylesCatalog)
        : null;

    if (
      store &&
      initialState &&
      initialState.edited === true &&
      Render &&
      typeof Render.hydrateIfEdited === 'function'
    ) {
      Render.hydrateIfEdited(store, root);
    }

    const bar = root.querySelector('.kc-deck-bar');
    const stage = root.querySelector('[data-kc-stage]');
    const scaler = root.querySelector('[data-kc-scaler]');
    const list = root.querySelector('.kc-deck-list');
    const counter = root.querySelector('.kc-deck-counter');
    const presentBtn = root.querySelector('[data-kc-present]');
    const notesBox = root.querySelector('[data-kc-notes]');
    const live = root.querySelector('[data-kc-live]');

    let slides = [];
    let buttons = [];
    let total = 0;

    function syncDomRefs() {
      slides = Array.prototype.slice.call(root.querySelectorAll('section[data-kc-slide]'));
      buttons = Array.prototype.slice.call(root.querySelectorAll('[data-kc-goto]'));
      total = slides.length;
    }

    syncDomRefs();
    if (!total) return;

    let current = 0; // numéro 1-based (1..total)
    let scale = 1;
    let announce = false;
    let stageCtrl = null;
    let filmstripCtrl = null;
    let inspectorCtrl = null;
    let presentCtrl = null;

    // Contrôles de la barre d'outils
    let undoBtn = null;
    let redoBtn = null;
    let inspectorToggleBtn = null;
    let minutesBtn = null;
    let saveStatusEl = null;
    const deckNameEl = bar ? bar.querySelector('.kc-deck-name') : null;
    let fileInput = null;
    let filePopover = null;
    let appearancePopover = null;

    // Fallback notes (quand editor-stage n'est pas chargé ou sans store)
    const fallbackNotes = slides.map(function (s) {
      const t = s.querySelector('template.kc-slide-notes');
      return t ? t.content.textContent.trim() : '';
    });
    let fallbackNotesText = null;
    if (!window.KitChartsEditorStage && notesBox) {
      fallbackNotesText = document.createElement('div');
      fallbackNotesText.className = 'kc-deck-notes-text';
      notesBox.appendChild(fallbackNotesText);
      notesBox.hidden = !fallbackNotes.some(Boolean);
    }

    function announceText(msg) {
      if (live && msg) live.textContent = String(msg);
    }

    function parseHash() {
      const m = /^#(\d+)$/.exec(location.hash);
      const n = m ? Number(m[1]) : 0;
      return n >= 1 && n <= total ? n : 0;
    }

    function setHash(n) {
      const want = '#' + n;
      if (location.hash !== want && !/^#present(?:-\d+)?$/i.test(location.hash)) {
        history.replaceState(null, '', want);
      }
    }

    function inPresentation() {
      if (presentCtrl && typeof presentCtrl.isActive === 'function') {
        return presentCtrl.isActive();
      }
      return document.body.getAttribute('data-kc-mode') === 'presentation';
    }

    const cssScale = Boolean(
      window.CSS &&
      typeof window.CSS.supports === 'function' &&
      window.CSS.supports('transform', 'scale(tan(atan2(100cqw - 32px, 1920px)))')
    );

    // --- Mise à l'échelle & netteté Chart.js (devicePixelRatio) -------------------------------
    function boxSize(el) {
      if (!el || !el.clientWidth) return null;
      const cs = window.getComputedStyle(el);
      const w =
        el.clientWidth - parseFloat(cs.paddingLeft || '0') - parseFloat(cs.paddingRight || '0');
      const h =
        el.clientHeight - parseFloat(cs.paddingTop || '0') - parseFloat(cs.paddingBottom || '0');
      return w > 0 && h > 0 ? { w, h } : null;
    }

    function applyRatios() {
      if (Render && typeof Render.applyRatios === 'function') {
        Render.applyRatios(root, current, scale);
        return;
      }
      if (!window.Chart || typeof window.Chart.getChart !== 'function') return;
      const base = window.devicePixelRatio || 1;
      const sharp = Math.max(base, base * scale * ZOOM);
      slides.forEach(function (sec, i) {
        const target = Math.abs(i + 1 - current) <= 1 ? sharp : base;
        Array.prototype.forEach.call(sec.querySelectorAll('canvas'), function (canvas) {
          const chart = window.Chart.getChart(canvas);
          const size = boxSize(canvas.parentNode);
          if (!chart || !size) return;
          if (chart.options.responsive !== false) {
            chart.options.responsive = false;
            chart.update('none');
          }
          chart.options.devicePixelRatio = target;
          chart.resize(size.w, size.h);
        });
      });
    }

    function layout() {
      const manualScale = stageCtrl ? stageCtrl.applyZoom() : null;
      if (manualScale && !inPresentation()) {
        scale = manualScale;
      } else if (cssScale) {
        scale = scaler.getBoundingClientRect().width / W;
        if (!(scale > 0)) scale = 0.01;
      } else {
        const pad = inPresentation() ? 0 : PADDING;
        const w = stage.clientWidth;
        const h = stage.clientHeight;
        let s = Math.min((w - 2 * pad) / W, (h - 2 * pad) / H);
        if (!(s > 0)) s = 0.01;
        scale = s;
        const x = Math.max(0, (w - W * s) / 2);
        const y = Math.max(0, (h - H * s) / 2);
        scaler.style.transform = 'translate(' + x + 'px, ' + y + 'px) scale(' + s + ')';
      }
      applyRatios();
      const nt = notesBox && notesBox.querySelector('.kc-deck-notes-text');
      if (nt && !store) nt.tabIndex = nt.scrollHeight > nt.clientHeight ? 0 : -1;
    }

    // --- Ajustement chiffres-clés (fallback si deck-render absent) ----------------------------
    function fitSingleKpi(card, step, floor, boundEl) {
      const num = card && card.querySelector(':scope > div > div:first-child');
      if (!num || !card.offsetWidth) return null;
      num.style.removeProperty('font-size');
      let size = parseFloat(window.getComputedStyle(num).fontSize);
      const range = document.createRange();
      range.selectNodeContents(card);
      const fits = function () {
        const c = card.getBoundingClientRect();
        const b = boundEl ? boundEl.getBoundingClientRect() : c;
        const t = range.getBoundingClientRect();
        const tol = (0.5 * c.width) / card.offsetWidth;
        return (
          num.scrollWidth <= num.clientWidth + 1 &&
          t.left >= Math.max(c.left, b.left) - tol &&
          t.right <= Math.min(c.right, b.right) + tol &&
          t.top >= Math.max(c.top, b.top) - tol &&
          t.bottom <= Math.min(c.bottom, b.bottom) + tol
        );
      };
      while (size - step >= floor && !fits()) {
        size -= step;
        num.style.setProperty('font-size', size + 'px', 'important');
      }
      return { num, size };
    }

    function fitKeyFigures() {
      const sec = slides[current - 1];
      if (!sec) return;
      if (Render && typeof Render.fitKeyFigures === 'function') {
        Render.fitKeyFigures(sec);
        return;
      }
      if (sec.classList.contains('kc-slide--chiffre-cle')) {
        const card = sec.querySelector('[data-template-id="kpi-standard"] > .kpi-card');
        const title = sec.querySelector('[data-kc-role="title"]');
        const floor = title
          ? (1.5 * parseFloat(window.getComputedStyle(title).fontSize)) / ZOOM
          : 0;
        fitSingleKpi(card, 4, floor, null);
      } else if (sec.classList.contains('kc-slide--rangee-kpi')) {
        const cards = Array.prototype.slice.call(
          sec.querySelectorAll('[data-template-id="kpi-standard"] > .kpi-card')
        );
        const fitted = [];
        cards.forEach(function (c) {
          const slot = c.closest ? c.closest('.kc-kpi-slot') : null;
          const res = fitSingleKpi(c, 2, 18, slot);
          if (res) fitted.push(res);
        });
        if (fitted.length > 1) {
          const minSize = Math.min.apply(
            null,
            fitted.map(function (f) {
              return f.size;
            })
          );
          fitted.forEach(function (f) {
            if (f.size > minSize) f.num.style.setProperty('font-size', minSize + 'px', 'important');
          });
        }
      } else if (sec.classList.contains('kc-slide--kpi-graphique')) {
        const hero = sec.querySelector('.kc-kpi-hero');
        const heroCard =
          hero && hero.querySelector('[data-template-id="kpi-standard"] > .kpi-card');
        fitSingleKpi(heroCard, 2, 24, hero);
      }
    }

    // --- Navigation & affichage d'une diapositive ---------------------------------------------
    function show(n, focusSlide) {
      if (stageCtrl) stageCtrl.commitActiveEdit();
      syncDomRefs();
      if (!total) return;
      current = Math.min(total, Math.max(1, n));
      slides.forEach(function (sec, i) {
        if (i + 1 === current) sec.setAttribute('aria-current', 'true');
        else sec.removeAttribute('aria-current');
      });
      buttons.forEach(function (b) {
        if (Number(b.getAttribute('data-kc-goto')) === current) {
          b.setAttribute('aria-current', 'true');
          const scrollHost = (list && list.querySelector('ol')) || list;
          if (scrollHost) {
            const top = b.offsetTop - scrollHost.offsetTop;
            if (top < scrollHost.scrollTop) scrollHost.scrollTop = top;
            else if (top + b.offsetHeight > scrollHost.scrollTop + scrollHost.clientHeight) {
              scrollHost.scrollTop = top + b.offsetHeight - scrollHost.clientHeight;
            }
          }
        } else {
          b.removeAttribute('aria-current');
        }
      });
      if (counter) counter.textContent = current + ' / ' + total;
      if (stageCtrl) {
        stageCtrl.syncNotes(current - 1, false);
      } else if (fallbackNotesText) {
        fallbackNotesText.textContent = fallbackNotes[current - 1] || '';
      }
      setHash(current);
      if (announce && live && slides[current - 1]) {
        live.textContent = slides[current - 1].getAttribute('aria-label') || '';
      }
      fitKeyFigures();
      layout();
      if (filmstripCtrl) filmstripCtrl.render();
      if (inspectorCtrl) inspectorCtrl.render(false);
      if (focusSlide && slides[current - 1]) slides[current - 1].focus({ preventScroll: true });
    }

    function go(n) {
      show(n, inPresentation());
    }

    // --- Mise à jour de l'interface éditeur ---------------------------------------------------
    function updateToolbarStatus() {
      if (!store) return;
      const st = store.getState();
      if (deckNameEl && document.activeElement !== deckNameEl) {
        deckNameEl.textContent = st.title || 'Diaporama';
      }
      if (st.title) document.title = st.title;
      if (undoBtn) undoBtn.disabled = !store.canUndo();
      if (redoBtn) redoBtn.disabled = !store.canRedo();
      if (saveStatusEl) {
        const dirty = store.isDirty();
        saveStatusEl.textContent = dirty ? 'Non enregistré' : 'Enregistré';
        saveStatusEl.setAttribute('data-kc-dirty', dirty ? 'true' : 'false');
      }
    }

    function updateMinutesBadge() {
      if (!minutesBtn || !presentCtrl || typeof presentCtrl.hasMinutes !== 'function') return;
      const has = Boolean(presentCtrl.hasMinutes());
      minutesBtn.setAttribute('data-kc-has-minutes', has ? 'true' : 'false');
    }

    function refreshAll(targetOneBased) {
      if (store && Render && typeof Render.renderAll === 'function') {
        Render.renderAll(store, root);
      }
      syncDomRefs();
      updateToolbarStatus();
      const target =
        typeof targetOneBased === 'number'
          ? Math.min(total, Math.max(1, targetOneBased))
          : Math.min(total, Math.max(1, current));
      show(target, false);
    }

    function refreshSlide(slideIdx) {
      if (store && Render && typeof Render.renderSlideAt === 'function') {
        Render.renderSlideAt(store, root, slideIdx);
      } else if (store && Render && typeof Render.renderAll === 'function') {
        Render.renderAll(store, root);
      }
      syncDomRefs();
      updateToolbarStatus();
      show(slideIdx + 1, false);
    }

    // --- Actions de stockage (Enregistrer, Ouvrir, Nouvelle, Export) --------------------------
    function closePopovers() {
      [filePopover, appearancePopover].forEach(function (p) {
        if (!p) return;
        if (supportsNativePopover()) {
          try {
            if (p.matches(':popover-open')) p.hidePopover();
          } catch {
            // ignore
          }
        } else {
          p.hidden = true;
        }
      });
    }

    function saveDeck() {
      if (!store || !Storage || typeof Storage.saveDeck !== 'function') return;
      if (stageCtrl) stageCtrl.commitActiveEdit();
      const st = store.getState();
      Promise.resolve(Storage.saveDeck(st))
        .then(function (ok) {
          if (ok === false) return;
          store.markSaved();
          if (typeof Storage.clearDraft === 'function' && st.id) Storage.clearDraft(st.id);
          updateToolbarStatus();
          announceText('Diaporama enregistré.');
        })
        .catch(function (err) {
          announceText(
            'Échec de l’enregistrement : ' + (err && err.message ? err.message : String(err))
          );
        });
    }

    function triggerOpenFile() {
      if (!store || !Storage || typeof Storage.openFile !== 'function') return;
      closePopovers();
      if (!fileInput) {
        fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.accept = '.html,.htm,.json';
        fileInput.hidden = true;
        fileInput.addEventListener('change', function () {
          const f = fileInput.files && fileInput.files[0];
          fileInput.value = '';
          if (!f) return;
          Promise.resolve(Storage.openFile(f))
            .then(function (loadedState) {
              if (!loadedState || !Array.isArray(loadedState.slides)) {
                announceText('Fichier non reconnu comme diaporama kit-charts.');
                return;
              }
              if (typeof Storage.forgetFile === 'function') Storage.forgetFile();
              store.replaceState(loadedState, 'Ouverture de fichier');
              if (Render && typeof Render.applyStyleAndTheme === 'function') {
                Render.applyStyleAndTheme(store, root);
              }
              refreshAll(1);
              announceText('Diaporama chargé : ' + (loadedState.title || f.name));
            })
            .catch(function (err) {
              announceText(
                'Impossible d’ouvrir le fichier : ' +
                  (err && err.message ? err.message : String(err))
              );
            });
        });
        root.appendChild(fileInput);
      }
      fileInput.click();
    }

    function createNewDeck() {
      if (!store || !Model || typeof Model.createDefaultSlide !== 'function') return;
      closePopovers();
      const cat = typeof store.getCatalog === 'function' ? store.getCatalog() : catalog;
      const prev = store.getState();
      const cover = Model.createDefaultSlide('couverture', null, cat);
      cover.title = 'Nouvelle présentation';
      const firstProof = Model.createDefaultSlide('graphique', 'bar-chart-vertical', cat);
      const nextState = {
        version: 1,
        id: 'deck-' + Date.now().toString(36),
        edited: true,
        title: 'Nouvelle présentation',
        subtitle: '',
        author: prev.author || '',
        date: '',
        theme: prev.theme || 'colorbrewer-accessible',
        style: prev.style || 'editorial',
        brand: prev.brand || null,
        logoDataUri: prev.logoDataUri || null,
        singleSection: null,
        slides: [cover, firstProof]
      };
      if (Storage && typeof Storage.forgetFile === 'function') Storage.forgetFile();
      store.replaceState(nextState, 'Nouvelle présentation');
      refreshAll(1);
      announceText('Nouvelle présentation créée.');
    }

    function exportJsonFile() {
      if (!store || !Storage || typeof Storage.downloadText !== 'function') return;
      closePopovers();
      const st = store.getState();
      Storage.downloadText(
        slugify(st.title) + '.json',
        JSON.stringify(st, null, 2),
        'application/json'
      );
      announceText('Fichier JSON exporté.');
    }

    function exportPdfPrint() {
      closePopovers();
      if (stageCtrl) stageCtrl.commitActiveEdit();
      window.print();
    }

    function performUndo() {
      if (!store || !store.canUndo()) return;
      store.undo();
      if (Render && typeof Render.applyStyleAndTheme === 'function') {
        Render.applyStyleAndTheme(store, root);
      }
      refreshAll(current);
      announceText('Action annulée.');
    }

    function performRedo() {
      if (!store || !store.canRedo()) return;
      store.redo();
      if (Render && typeof Render.applyStyleAndTheme === 'function') {
        Render.applyStyleAndTheme(store, root);
      }
      refreshAll(current);
      announceText('Action rétablie.');
    }

    // --- Opérations sur les diapositives ------------------------------------------------------
    function openChartSheet(slideIdx, chartIdx) {
      if (
        !store ||
        !window.KitChartsEditorSheet ||
        typeof window.KitChartsEditorSheet.open !== 'function'
      ) {
        return;
      }
      window.KitChartsEditorSheet.open({
        store,
        slideIndex: slideIdx,
        chartIndex: chartIdx,
        onApplied: function () {
          refreshSlide(slideIdx);
          announceText('Données du graphique mises à jour.');
        }
      });
    }

    function moveSlide(fromIdx, toIdx) {
      if (!store) return;
      const len = (store.getState().slides || []).length;
      if (fromIdx < 0 || fromIdx >= len || toIdx < 0 || toIdx >= len || fromIdx === toIdx) return;
      store.commit(function (draft) {
        const moved = draft.slides.splice(fromIdx, 1)[0];
        draft.slides.splice(toIdx, 0, moved);
      }, 'Déplacement de diapositive');
      refreshAll(toIdx + 1);
      announceText('Diapositive déplacée en position ' + (toIdx + 1) + '.');
    }

    function syncThreadSlides() {
      if (!store) return;
      store.commit(function (draft) {
        const slidesArr = draft.slides || [];
        const keyTitles = slidesArr
          .filter(function (s) {
            return s && !s.structure && !s.appendix && !s.hidden && s.key && s.title;
          })
          .map(function (s) {
            return String(s.title).trim();
          })
          .slice(0, 3);

        const sections = [];
        slidesArr.forEach(function (s) {
          if (!s || s.structure || s.appendix || s.hidden) return;
          const secName = s.sectionTitle || (typeof s.section === 'string' ? s.section : '');
          if (secName && sections.indexOf(secName) < 0) sections.push(secName);
        });

        slidesArr.forEach(function (s) {
          if (!s) return;
          if (s.gabarit === 'resume' && keyTitles.length) s.items = keyTitles.slice();
          if (s.gabarit === 'conclusion' && keyTitles.length) s.items = keyTitles.slice();
          if (s.gabarit === 'sommaire' && sections.length) s.items = sections.slice();
        });
      }, 'Synchronisation Résumé & Conclusion');
      refreshAll(current);
      announceText('Résumé et Conclusion synchronisés avec les points clés.');
    }

    function addConclusionActions(actionTexts) {
      if (!store || !Array.isArray(actionTexts) || !actionTexts.length) return;
      let targetIdx = -1;
      store.commit(function (draft) {
        const arr = draft.slides || [];
        let conclIdx = arr.findIndex(function (s) {
          return s && s.gabarit === 'conclusion';
        });
        if (conclIdx < 0) {
          const cat = typeof store.getCatalog === 'function' ? store.getCatalog() : catalog;
          const concl =
            Model && typeof Model.createDefaultSlide === 'function'
              ? Model.createDefaultSlide('conclusion', null, cat)
              : {
                  id: 'slide-' + Date.now().toString(36),
                  gabarit: 'conclusion',
                  structure: true,
                  hidden: false,
                  title: 'À retenir',
                  items: [],
                  actions: [],
                  charts: []
                };
          const annexIdx = arr.findIndex(function (s) {
            return s && (s.appendix || (s.gabarit === 'intercalaire' && s.partLabel === 'Annexe'));
          });
          if (annexIdx >= 0) {
            arr.splice(annexIdx, 0, concl);
            conclIdx = annexIdx;
          } else {
            arr.push(concl);
            conclIdx = arr.length - 1;
          }
        }
        if (!Array.isArray(arr[conclIdx].actions)) arr[conclIdx].actions = [];
        actionTexts.forEach(function (txt) {
          const clean = String(txt || '').trim();
          if (clean) arr[conclIdx].actions.push(clean);
        });
        targetIdx = conclIdx;
      }, 'Ajout des actions du relevé à la conclusion');
      if (targetIdx >= 0) {
        refreshAll(targetIdx + 1);
        announceText('Actions ajoutées à la diapositive Conclusion.');
      }
    }

    function handleAction(action, payload) {
      if (!store) return;
      const idx =
        payload && typeof payload.slideIndex === 'number' ? payload.slideIndex : current - 1;

      if (action === 'add') {
        if (
          window.KitChartsEditorGallery &&
          typeof window.KitChartsEditorGallery.open === 'function'
        ) {
          window.KitChartsEditorGallery.open({
            store,
            mode: 'add',
            slideIndex: idx,
            onSelect: function (newIdx) {
              refreshAll(newIdx + 1);
              announceText('Diapositive ajoutée.');
            }
          });
        } else if (Model && typeof Model.createDefaultSlide === 'function') {
          const cat = typeof store.getCatalog === 'function' ? store.getCatalog() : catalog;
          const created = Model.createDefaultSlide('graphique', 'bar-chart-vertical', cat);
          store.commit(function (draft) {
            draft.slides.splice(idx + 1, 0, created);
          }, 'Ajout de diapositive');
          refreshAll(idx + 2);
        }
        return;
      }

      if (action === 'change-gabarit') {
        if (
          window.KitChartsEditorGallery &&
          typeof window.KitChartsEditorGallery.open === 'function'
        ) {
          window.KitChartsEditorGallery.open({
            store,
            mode: 'change',
            slideIndex: idx,
            onSelect: function (targetIdx) {
              refreshAll(targetIdx + 1);
              announceText('Gabarit modifié.');
            }
          });
        }
        return;
      }

      if (action === 'duplicate') {
        const src = store.getSlide(idx);
        if (!src) return;
        const copy = deepClone(src);
        copy.id = 'slide-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
        store.commit(function (draft) {
          draft.slides.splice(idx + 1, 0, copy);
        }, 'Duplication de diapositive');
        refreshAll(idx + 2);
        announceText('Diapositive dupliquée.');
        return;
      }

      if (action === 'delete') {
        const len = (store.getState().slides || []).length;
        if (len <= 1) return;
        store.commit(function (draft) {
          draft.slides.splice(idx, 1);
        }, 'Suppression de diapositive');
        refreshAll(Math.min(idx + 1, len - 1));
        announceText('Diapositive supprimée.');
        return;
      }

      if (action === 'toggle-hide') {
        store.commit(function (draft) {
          if (draft.slides[idx]) draft.slides[idx].hidden = !draft.slides[idx].hidden;
        }, 'Visibilité de la diapositive');
        refreshSlide(idx);
        return;
      }

      if (action === 'move' && payload) {
        moveSlide(payload.from, payload.to);
        return;
      }

      if (action === 'copy-json') {
        if (
          window.KitChartsEditorFragments &&
          typeof window.KitChartsEditorFragments.copySlide === 'function'
        ) {
          window.KitChartsEditorFragments.copySlide(store, idx, announceText);
        }
        return;
      }

      if (action === 'paste-json') {
        if (
          window.KitChartsEditorFragments &&
          typeof window.KitChartsEditorFragments.openPasteDialog === 'function'
        ) {
          window.KitChartsEditorFragments.openPasteDialog({
            store,
            slideIndex: idx,
            onApplied: function (targetIdx) {
              if (Render && typeof Render.applyStyleAndTheme === 'function') {
                Render.applyStyleAndTheme(store, root);
              }
              refreshAll((typeof targetIdx === 'number' ? targetIdx : idx) + 1);
            }
          });
        }
        return;
      }

      if (action === 'sync-thread') {
        syncThreadSlides();
        return;
      }

      if (action === 'slide-updated') {
        refreshSlide(idx);
        return;
      }

      if (action === 'notes-updated') {
        if (stageCtrl) stageCtrl.syncNotes(idx, true);
        updateToolbarStatus();
        return;
      }

      if (action === 'style-changed') {
        syncDomRefs();
        updateToolbarStatus();
        show(current, false);
      }
    }

    // --- Bandeau non bloquant de reprise de brouillon localStorage ----------------------------
    function maybeShowDraftBanner() {
      if (!store || !Storage || typeof Storage.loadDraft !== 'function') return;
      const st = store.getState();
      if (!st || !st.id) return;
      const draft = Storage.loadDraft(st.id);
      if (!draft) return;
      const draftState = draft.state && Array.isArray(draft.state.slides) ? draft.state : draft;
      if (!draftState || !Array.isArray(draftState.slides)) return;
      if (
        JSON.stringify(draftState.slides) === JSON.stringify(st.slides) &&
        draftState.title === st.title
      ) {
        return;
      }

      const banner = document.createElement('div');
      banner.className = 'kc-deck-draft-banner';
      banner.setAttribute('role', 'status');

      const msg = document.createElement('span');
      msg.textContent = 'Un brouillon local plus récent existe pour ce diaporama.';
      banner.appendChild(msg);

      const resumeBtn = document.createElement('button');
      resumeBtn.type = 'button';
      resumeBtn.className = 'kc-btn kc-btn--primary';
      resumeBtn.textContent = 'Reprendre le brouillon';
      resumeBtn.addEventListener('click', function () {
        store.replaceState(draftState, 'Reprise du brouillon');
        if (Render && typeof Render.applyStyleAndTheme === 'function') {
          Render.applyStyleAndTheme(store, root);
        }
        banner.remove();
        refreshAll(1);
        announceText('Brouillon restauré.');
      });

      const keepBtn = document.createElement('button');
      keepBtn.type = 'button';
      keepBtn.className = 'kc-btn kc-btn--subtle';
      keepBtn.textContent = 'Garder le fichier';
      keepBtn.addEventListener('click', function () {
        if (typeof Storage.clearDraft === 'function') Storage.clearDraft(st.id);
        banner.remove();
      });

      banner.appendChild(resumeBtn);
      banner.appendChild(keepBtn);
      if (stage) stage.appendChild(banner);
    }

    // --- Enrichissement dynamique de .kc-deck-bar ---------------------------------------------
    // Invariants Tab stricts :
    // 1. [data-kc-present] atteint en <= 8 appuis Tab (< 10)
    // 2. [data-kc-present] est le DERNIER contrôle focalisable de .kc-deck-bar,
    //    afin que le Tab suivant tombe directement sur [data-kc-goto="1"] puis [data-kc-goto="2"].
    function enrichToolbar() {
      if (!bar || !store) return;

      // Titre éditable au clic + pastille d'état
      if (deckNameEl) {
        deckNameEl.classList.add('kc-deck-name--editable');
        deckNameEl.title = 'Cliquer pour renommer le diaporama';
        deckNameEl.addEventListener('click', function () {
          if (deckNameEl.isContentEditable) return;
          const prev = deckNameEl.textContent || '';
          deckNameEl.setAttribute('contenteditable', 'true');
          deckNameEl.focus();
          const finish = function (commit) {
            deckNameEl.removeAttribute('contenteditable');
            deckNameEl.removeEventListener('keydown', onKey);
            deckNameEl.removeEventListener('blur', onBlur);
            const next = (deckNameEl.textContent || '').replace(/\s+/g, ' ').trim();
            if (!commit || !next || next === prev) {
              deckNameEl.textContent = prev;
              return;
            }
            store.commit(function (draft) {
              draft.title = next;
              if (draft.slides[0] && draft.slides[0].gabarit === 'couverture') {
                draft.slides[0].title = next;
              }
            }, 'Renommage du diaporama');
            refreshSlide(0);
          };
          const onKey = function (e) {
            if (e.key === 'Enter') {
              e.preventDefault();
              finish(true);
            } else if (e.key === 'Escape') {
              e.preventDefault();
              finish(false);
            }
          };
          const onBlur = function () {
            finish(true);
          };
          deckNameEl.addEventListener('keydown', onKey);
          deckNameEl.addEventListener('blur', onBlur);
        });
      }

      saveStatusEl = document.createElement('span');
      saveStatusEl.className = 'kc-deck-save-status';
      saveStatusEl.setAttribute('data-kc-save-status', '');
      saveStatusEl.textContent = 'Enregistré';

      const actions = document.createElement('div');
      actions.className = 'kc-bar-actions';

      const makeBtn = function (label, opts) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'kc-bar-btn' + (opts && opts.cls ? ' ' + opts.cls : '');
        b.textContent = label;
        if (opts && opts.title) b.title = opts.title;
        if (opts && opts.ariaLabel) b.setAttribute('aria-label', opts.ariaLabel);
        if (opts && opts.keyshortcuts) b.setAttribute('aria-keyshortcuts', opts.keyshortcuts);
        if (opts && opts.disabled) b.disabled = true;
        if (opts && opts.attr) b.setAttribute(opts.attr, opts.attrVal || '');
        return b;
      };

      // Undo / Redo (disabled à l'ouverture -> 0 Tab au chargement)
      undoBtn = makeBtn('↶', {
        title: 'Annuler (Ctrl+Z)',
        ariaLabel: 'Annuler',
        disabled: true,
        attr: 'data-kc-undo',
        cls: 'kc-bar-btn--icon'
      });
      undoBtn.addEventListener('click', performUndo);

      redoBtn = makeBtn('↷', {
        title: 'Rétablir (Ctrl+Maj+Z)',
        ariaLabel: 'Rétablir',
        disabled: true,
        attr: 'data-kc-redo',
        cls: 'kc-bar-btn--icon'
      });
      redoBtn.addEventListener('click', performRedo);

      // 1. + Diapo
      const addBtn = makeBtn('+ Diapo', {
        title: 'Ajouter une diapositive',
        attr: 'data-kc-add-slide'
      });
      addBtn.addEventListener('click', function () {
        handleAction('add', { slideIndex: current - 1 });
      });

      // 2. Apparence (popover="auto")
      const appBtn = makeBtn('Apparence', {
        title: 'Styles, thèmes et marque',
        attr: 'data-kc-menu-btn',
        attrVal: 'appearance',
        cls: 'kc-bar-btn--anchor-appearance'
      });

      // 3. Fichier (popover="auto")
      const fileBtn = makeBtn('Fichier', {
        title: 'Ouvrir, Enregistrer, JSON, PDF',
        attr: 'data-kc-menu-btn',
        attrVal: 'file',
        cls: 'kc-bar-btn--anchor-file'
      });

      // 4. Inspecteur (toggle replié par défaut)
      inspectorToggleBtn = makeBtn('Inspecteur', {
        title: "Afficher ou replier l'inspecteur",
        attr: 'data-kc-inspector-toggle'
      });
      inspectorToggleBtn.setAttribute('aria-pressed', 'false');
      inspectorToggleBtn.addEventListener('click', function () {
        if (inspectorCtrl) inspectorCtrl.toggle();
      });

      // 5. Grille (G)
      const gridBtn = makeBtn('Grille', {
        title: "Vue d'ensemble (G)",
        keyshortcuts: 'G',
        attr: 'data-kc-grid-btn'
      });
      gridBtn.addEventListener('click', function () {
        if (presentCtrl && typeof presentCtrl.openGrid === 'function') presentCtrl.openGrid();
      });

      // 6. Relevé
      minutesBtn = makeBtn('Relevé', {
        title: 'Relevé de réunion',
        attr: 'data-kc-minutes-btn'
      });
      minutesBtn.addEventListener('click', function () {
        if (presentCtrl && typeof presentCtrl.openMinutesDialog === 'function') {
          presentCtrl.openMinutesDialog();
        }
      });

      // 7. Aide (?)
      const helpBtn = makeBtn('?', {
        title: 'Aide raccourcis (?)',
        ariaLabel: 'Aide raccourcis',
        keyshortcuts: '?',
        attr: 'data-kc-help-btn',
        cls: 'kc-bar-btn--icon'
      });
      helpBtn.addEventListener('click', function () {
        if (presentCtrl && typeof presentCtrl.openHelp === 'function') presentCtrl.openHelp();
      });

      actions.appendChild(undoBtn);
      actions.appendChild(redoBtn);
      actions.appendChild(addBtn);
      actions.appendChild(appBtn);
      actions.appendChild(fileBtn);
      actions.appendChild(inspectorToggleBtn);
      actions.appendChild(gridBtn);
      actions.appendChild(minutesBtn);
      actions.appendChild(helpBtn);

      // Insertion dans .kc-deck-bar AVANT .kc-deck-counter et [data-kc-present]
      const insertBeforeEl = counter || presentBtn || null;
      bar.insertBefore(saveStatusEl, insertBeforeEl);
      bar.insertBefore(actions, insertBeforeEl);

      // --- Popover Apparence ---
      appearancePopover = document.createElement('div');
      appearancePopover.id = 'kc-pop-appearance';
      appearancePopover.className = 'kc-popover kc-popover--appearance';
      if (supportsNativePopover()) {
        appearancePopover.setAttribute('popover', 'auto');
        appBtn.setAttribute('popovertarget', 'kc-pop-appearance');
        appearancePopover.addEventListener('toggle', function (e) {
          if (e.newState === 'open') {
            renderAppearancePopover();
            positionPopoverFallback(appBtn, appearancePopover);
          }
        });
      } else {
        appearancePopover.hidden = true;
        appBtn.addEventListener('click', function () {
          const willOpen = appearancePopover.hidden;
          closePopovers();
          if (willOpen) {
            renderAppearancePopover();
            appearancePopover.hidden = false;
            positionPopoverFallback(appBtn, appearancePopover);
          }
        });
      }

      // --- Popover Fichier ---
      filePopover = document.createElement('div');
      filePopover.id = 'kc-pop-file';
      filePopover.className = 'kc-popover kc-popover--menu';
      filePopover.setAttribute('role', 'menu');

      const addMenuItem = function (label, shortcut, handler) {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'kc-menu-item';
        item.setAttribute('role', 'menuitem');
        const txt = document.createElement('span');
        txt.textContent = label;
        item.appendChild(txt);
        if (shortcut) {
          const kbd = document.createElement('kbd');
          kbd.className = 'kc-menu-kbd';
          kbd.textContent = shortcut;
          item.appendChild(kbd);
        }
        item.addEventListener('click', function () {
          closePopovers();
          handler();
        });
        filePopover.appendChild(item);
      };

      const addMenuSep = function () {
        const hr = document.createElement('hr');
        hr.className = 'kc-menu-sep';
        filePopover.appendChild(hr);
      };

      addMenuItem('Ouvrir…', 'Ctrl+O', triggerOpenFile);
      addMenuItem('Nouvelle présentation', '', createNewDeck);
      addMenuSep();
      addMenuItem('Enregistrer', 'Ctrl+S', saveDeck);
      addMenuSep();
      addMenuItem('Copier la diapositive (JSON)', '', function () {
        handleAction('copy-json', { slideIndex: current - 1 });
      });
      addMenuItem('Copier le diaporama (JSON)', '', function () {
        if (
          window.KitChartsEditorFragments &&
          typeof window.KitChartsEditorFragments.copyDeck === 'function'
        ) {
          window.KitChartsEditorFragments.copyDeck(store, announceText);
        }
      });
      addMenuItem('Coller JSON…', '', function () {
        handleAction('paste-json', { slideIndex: current - 1 });
      });
      addMenuSep();
      addMenuItem('Exporter en PDF (Imprimer)', 'Ctrl+P', exportPdfPrint);
      addMenuItem('Exporter en JSON', '', exportJsonFile);
      addMenuSep();
      addMenuItem('Réglages & Marque…', '', function () {
        if (
          window.KitChartsEditorAppearance &&
          typeof window.KitChartsEditorAppearance.openBrandDialog === 'function'
        ) {
          window.KitChartsEditorAppearance.openBrandDialog({
            store,
            rootEl: root,
            onChanged: function () {
              handleAction('style-changed');
            }
          });
        }
      });

      if (supportsNativePopover()) {
        filePopover.setAttribute('popover', 'auto');
        fileBtn.setAttribute('popovertarget', 'kc-pop-file');
        filePopover.addEventListener('toggle', function (e) {
          if (e.newState === 'open') {
            positionPopoverFallback(fileBtn, filePopover);
          }
        });
      } else {
        filePopover.hidden = true;
        fileBtn.addEventListener('click', function () {
          const willOpen = filePopover.hidden;
          closePopovers();
          if (willOpen) {
            filePopover.hidden = false;
            positionPopoverFallback(fileBtn, filePopover);
          }
        });
      }

      root.appendChild(appearancePopover);
      root.appendChild(filePopover);
    }

    function renderAppearancePopover() {
      if (!appearancePopover || !store) return;
      appearancePopover.textContent = '';
      if (
        window.KitChartsEditorAppearance &&
        typeof window.KitChartsEditorAppearance.renderQuickPopover === 'function'
      ) {
        window.KitChartsEditorAppearance.renderQuickPopover(appearancePopover, {
          store,
          rootEl: root,
          onChanged: function () {
            handleAction('style-changed');
          }
        });
      } else {
        const p = document.createElement('p');
        p.className = 'kc-insp-muted';
        p.textContent = 'Module Apparence non chargé.';
        appearancePopover.appendChild(p);
      }
    }

    // --- Initialisation des sous-modules UI ---------------------------------------------------
    if (window.KitChartsEditorStage && typeof window.KitChartsEditorStage.init === 'function') {
      stageCtrl = window.KitChartsEditorStage.init({
        store,
        rootEl: root,
        getCurrentIndex: function () {
          return current - 1;
        },
        onEditChart: openChartSheet,
        onAfterMutate: function (slideIdx) {
          updateToolbarStatus();
          if (filmstripCtrl) filmstripCtrl.render();
          if (inspectorCtrl) inspectorCtrl.render(false);
          if (store && Storage && typeof Storage.saveDraft === 'function') {
            Storage.saveDraft(store.getState());
          }
        },
        onZoomChange: function () {
          layout();
        }
      });
    }

    if (
      store &&
      window.KitChartsEditorFilmstrip &&
      typeof window.KitChartsEditorFilmstrip.init === 'function'
    ) {
      filmstripCtrl = window.KitChartsEditorFilmstrip.init({
        store,
        rootEl: root,
        getCurrentIndex: function () {
          return current - 1;
        },
        onSelect: function (idx) {
          go(idx + 1);
        },
        onAction: handleAction
      });
    }

    if (
      store &&
      window.KitChartsEditorInspector &&
      typeof window.KitChartsEditorInspector.init === 'function'
    ) {
      inspectorCtrl = window.KitChartsEditorInspector.init({
        store,
        rootEl: root,
        getCurrentIndex: function () {
          return current - 1;
        },
        onAction: handleAction,
        onEditChart: openChartSheet,
        onGoTo: function (oneBased) {
          go(oneBased);
        },
        onToggleChange: function (isOpenNow) {
          if (inspectorToggleBtn) {
            inspectorToggleBtn.setAttribute('aria-pressed', isOpenNow ? 'true' : 'false');
          }
          layout();
        }
      });
    }

    if (store && typeof store.subscribe === 'function') {
      store.subscribe(function (evt) {
        updateToolbarStatus();
        if (evt && evt.state) {
          const stateScript = document.getElementById('kc-deck-state');
          if (stateScript) stateScript.textContent = JSON.stringify(evt.state);
        }
        if (evt && evt.dirty && Storage && typeof Storage.saveDraft === 'function') {
          Storage.saveDraft(evt.state);
        }
      });
    }

    enrichToolbar();
    maybeShowDraftBanner();

    // --- Mode présentation (délégué à KitChartsPresent si présent, sinon repli intégré) -------
    function enterFallback() {
      if (document.body.getAttribute('data-kc-mode') === 'presentation') return;
      document.body.setAttribute('data-kc-mode', 'presentation');
      layout();
      if (slides[current - 1]) slides[current - 1].focus({ preventScroll: true });
      try {
        const asked = root.requestFullscreen && root.requestFullscreen();
        if (asked && typeof asked.catch === 'function') asked.catch(function () {});
      } catch {
        // plein écran indisponible : le mode reste dans la fenêtre
      }
    }

    function leaveFallback() {
      if (document.body.getAttribute('data-kc-mode') !== 'presentation') return;
      document.body.setAttribute('data-kc-mode', 'normal');
      if (document.fullscreenElement && document.exitFullscreen) {
        const closed = document.exitFullscreen();
        if (closed && typeof closed.catch === 'function') closed.catch(function () {});
      }
      layout();
      if (presentBtn) presentBtn.focus({ preventScroll: true });
    }

    if (window.KitChartsPresent && typeof window.KitChartsPresent.init === 'function') {
      presentCtrl = window.KitChartsPresent.init({
        store,
        rootEl: root,
        getCurrentIndex: function () {
          return current - 1;
        },
        goTo: function (idx) {
          show(idx + 1, inPresentation());
        },
        onExit: function () {
          layout();
          updateMinutesBadge();
          if (presentBtn) presentBtn.focus({ preventScroll: true });
        },
        onMinutesChange: updateMinutesBadge,
        onAddConclusionActions: addConclusionActions
      });
      updateMinutesBadge();
    } else {
      document.addEventListener('fullscreenchange', function () {
        if (!document.fullscreenElement) leaveFallback();
      });
      stage.addEventListener('click', function () {
        if (inPresentation()) go(current + 1);
      });
    }

    function enterPresentation() {
      closePopovers();
      if (stageCtrl) stageCtrl.commitActiveEdit();
      if (presentCtrl && typeof presentCtrl.enter === 'function') {
        presentCtrl.enter(current - 1);
      } else {
        enterFallback();
      }
    }

    // --- Commandes & raccourcis globaux -------------------------------------------------------
    if (presentBtn) presentBtn.addEventListener('click', enterPresentation);

    // Clic liste (quand editor-filmstrip n'est pas initialisé)
    if (!filmstripCtrl && list) {
      list.addEventListener('click', function (e) {
        const b = e.target && e.target.closest ? e.target.closest('[data-kc-goto]') : null;
        if (b) go(Number(b.getAttribute('data-kc-goto')));
      });
    }

    document.addEventListener('keydown', function (e) {
      // Laisse present.js gérer intégralement les touches en présentation
      if (presentCtrl && typeof presentCtrl.isActive === 'function' && presentCtrl.isActive()) {
        return;
      }

      const key = e.key;
      const target = e.target;

      // Mode présentation de repli (sans present.js)
      if (!presentCtrl && inPresentation() && key === 'Escape') {
        e.preventDefault();
        leaveFallback();
        return;
      }

      // Ne jamais intercepter quand une modale <dialog> est ouverte
      if (hasOpenModalDialog()) return;

      // Raccourcis avec Ctrl / Cmd (édition)
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const lower = key.toLowerCase();
        if (lower === 's' && store) {
          e.preventDefault();
          saveDeck();
          return;
        }
        if (lower === 'o' && store) {
          e.preventDefault();
          triggerOpenFile();
          return;
        }
        if (lower === 'z' && !e.shiftKey && store && !isTypingTarget(target)) {
          e.preventDefault();
          performUndo();
          return;
        }
        if (((lower === 'z' && e.shiftKey) || lower === 'y') && store && !isTypingTarget(target)) {
          e.preventDefault();
          performRedo();
          return;
        }
        return;
      }

      // Déplacement de diapositive : Alt+Flèche haut / bas
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        if ((key === 'ArrowUp' || key === 'ArrowDown') && store && !isTypingTarget(target)) {
          e.preventDefault();
          moveSlide(current - 1, current - 1 + (key === 'ArrowDown' ? 1 : -1));
        }
        return;
      }

      // Aucune navigation clavier si un modificateur est actif
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const inList = target && target.closest && target.closest('.kc-deck-list');
      if ((key === 'ArrowDown' || key === 'ArrowUp') && inList) {
        e.preventDefault();
        const next = current + (key === 'ArrowDown' ? 1 : -1);
        if (next < 1 || next > total) return;
        go(next);
        syncDomRefs();
        if (buttons[next - 1]) buttons[next - 1].focus({ preventScroll: true });
        return;
      }

      // Sur un contrôle interactif ou un champ éditable, l'action native prime.
      if (isInteractiveTarget(target)) return;

      let to = 0;
      if (key === 'ArrowRight' || key === ' ' || key === 'PageDown') to = current + 1;
      else if (key === 'ArrowLeft' || key === 'PageUp') to = current - 1;
      else if (key === 'Home') to = 1;
      else if (key === 'End') to = total;
      else if (key === 'f' || key === 'F') {
        e.preventDefault();
        enterPresentation();
        return;
      } else if (
        (key === 'g' || key === 'G') &&
        presentCtrl &&
        typeof presentCtrl.openGrid === 'function'
      ) {
        e.preventDefault();
        presentCtrl.openGrid();
        return;
      } else if (key === '?' && presentCtrl && typeof presentCtrl.openHelp === 'function') {
        e.preventDefault();
        presentCtrl.openHelp();
        return;
      }

      if (!to) return;
      e.preventDefault();
      go(to);
    });

    window.addEventListener('hashchange', function () {
      const n = parseHash();
      if (n) show(n, inPresentation());
    });

    window.addEventListener('beforeunload', function (e) {
      if (store && store.isDirty()) {
        e.preventDefault();
        e.returnValue = '';
      }
    });

    // Recalcul au redimensionnement, au plein écran et au changement de densité de l'écran.
    window.addEventListener('resize', layout);
    if (typeof ResizeObserver === 'function') new ResizeObserver(layout).observe(stage);
    function watchRatio() {
      if (!window.matchMedia) return;
      const mq = window.matchMedia('(resolution: ' + (window.devicePixelRatio || 1) + 'dppx)');
      const onChange = function () {
        mq.removeEventListener('change', onChange);
        layout();
        watchRatio();
      };
      mq.addEventListener('change', onChange);
    }
    watchRatio();

    if (!document.body.getAttribute('data-kc-mode')) {
      document.body.setAttribute('data-kc-mode', 'normal');
    }
    updateToolbarStatus();
    show(parseHash() || 1, false);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitKeyFigures);
    announce = true;
  }

  window.KitChartsDeck = { init };
})();
