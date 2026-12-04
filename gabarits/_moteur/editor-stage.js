/**
 * @file gabarits/_moteur/editor-stage.js
 * Édition directe WYSIWYG sur la diapositive, double-clic tableur, zoom de scène
 * et synchronisation des notes éditables dans [data-kc-notes].
 * Expose window.KitChartsEditorStage.
 */
(function (root) {
  'use strict';

  const W = 1920;
  const H = 1080;
  const ZOOM_OPTIONS = [
    { value: 'fit', label: 'Ajuster' },
    { value: '50', label: '50 %' },
    { value: '75', label: '75 %' },
    { value: '100', label: '100 %' },
    { value: '125', label: '125 %' },
    { value: '150', label: '150 %' },
    { value: '200', label: '200 %' }
  ];

  function supportsPlaintextOnly() {
    if (typeof document === 'undefined') return false;
    const probe = document.createElement('div');
    probe.setAttribute('contenteditable', 'plaintext-only');
    return probe.contentEditable === 'plaintext-only';
  }

  function insertPlainTextAtCursor(text) {
    const clean = String(text || '');
    if (typeof document.queryCommandSupported === 'function') {
      try {
        if (document.execCommand('insertText', false, clean)) return;
      } catch {
        // Repli Selection / Range ci-dessous
      }
    }
    const sel = window.getSelection && window.getSelection();
    if (!sel || !sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    range.deleteContents();
    const node = document.createTextNode(clean);
    range.insertNode(node);
    range.setStartAfter(node);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  /**
   * Identifie le champ du modèle correspondant à un élément texte cliqué sur une diapositive.
   * @param {Element} target
   * @param {Element} section
   * @param {any} slide
   */
  function resolveFieldDescriptor(target, section, slide) {
    if (!target || !section || !slide) return null;

    // 1. Attribut explicite data-kc-field si présent (ex. posé par deck-render.js)
    const explicit = target.closest('[data-kc-field]');
    if (explicit && section.contains(explicit)) {
      const f = explicit.getAttribute('data-kc-field') || '';
      if (f === 'title') return { el: explicit, kind: 'title', multiline: false };
      if (f === 'subtitle') return { el: explicit, kind: 'subtitle', multiline: false };
      if (f === 'comment') return { el: explicit, kind: 'comment', multiline: true };
      if (f === 'partLabel') return { el: explicit, kind: 'partLabel', multiline: false };
      if (f === 'byline') return { el: explicit, kind: 'byline', multiline: false };
      const capM = /^captions\[(\d+)\]$/.exec(f);
      if (capM) return { el: explicit, kind: 'caption', index: Number(capM[1]), multiline: false };
      const itemM = /^items\[(\d+)\]$/.exec(f);
      if (itemM) return { el: explicit, kind: 'item', index: Number(itemM[1]), multiline: false };
      const actM = /^actions\[(\d+)\]$/.exec(f);
      if (actM) return { el: explicit, kind: 'action', index: Number(actM[1]), multiline: false };
    }

    // 2. Correspondance par sélecteurs canoniques des 12 gabarits
    const titleEl = target.closest('[data-kc-role="title"]');
    if (titleEl && section.contains(titleEl)) {
      return { el: titleEl, kind: 'title', multiline: false };
    }

    const headNote = target.closest('.kc-head [data-kc-role="note"]');
    if (headNote && section.contains(headNote)) {
      return { el: headNote, kind: 'subtitle', multiline: false };
    }

    const coverSub = target.closest('.kc-cover-subtitle');
    if (coverSub && section.contains(coverSub)) {
      return { el: coverSub, kind: 'subtitle', multiline: false };
    }

    const coverMeta = target.closest('.kc-cover-byline, .kc-cover-meta');
    if (coverMeta && section.contains(coverMeta)) {
      return { el: coverMeta, kind: 'byline', multiline: false };
    }

    const commentEl = target.closest('.kc-comment');
    if (commentEl && section.contains(commentEl)) {
      return { el: commentEl, kind: 'comment', multiline: true };
    }

    const captionEl = target.closest('.kc-compare-caption');
    if (captionEl && section.contains(captionEl)) {
      const caps = Array.prototype.slice.call(section.querySelectorAll('.kc-compare-caption'));
      const idx = caps.indexOf(captionEl);
      if (idx >= 0) return { el: captionEl, kind: 'caption', index: idx, multiline: false };
    }

    const liEl = target.closest('.kc-struct-list li');
    if (liEl && section.contains(liEl)) {
      const ol = liEl.parentElement;
      const lis = ol ? Array.prototype.slice.call(ol.children) : [];
      const idx = lis.indexOf(liEl);
      if (idx >= 0) {
        if (slide.gabarit === 'conclusion') {
          const col = liEl.closest('.kc-struct-col');
          const isActions =
            (col && col.querySelector('.kc-struct-sub')) ||
            ((!slide.items || !slide.items.length) &&
              Array.isArray(slide.actions) &&
              slide.actions.length > 0);
          return {
            el: liEl,
            kind: isActions ? 'action' : 'item',
            index: idx,
            multiline: false
          };
        }
        return { el: liEl, kind: 'item', index: idx, multiline: false };
      }
    }

    if (slide.gabarit === 'intercalaire') {
      const partEl = target.closest('.kc-struct p[data-kc-role="text"]');
      if (partEl && section.contains(partEl)) {
        return { el: partEl, kind: 'partLabel', multiline: false };
      }
    }

    return null;
  }

  /**
   * Identifie l'index du graphique double-cliqué sur la diapositive (0-based), ou -1.
   * @param {Element} target
   * @param {Element} section
   */
  function resolveChartIndex(target, section) {
    if (!target || !section) return -1;
    const kpiSlot = target.closest('.kc-kpi-slot');
    if (kpiSlot && section.contains(kpiSlot)) {
      const slots = Array.prototype.slice.call(section.querySelectorAll('.kc-kpi-slot'));
      return slots.indexOf(kpiSlot);
    }
    const chartBox = target.closest('.kc-slide-chart');
    if (chartBox && section.contains(chartBox)) {
      const boxes = Array.prototype.slice.call(section.querySelectorAll('.kc-slide-chart'));
      const idx = boxes.indexOf(chartBox);
      return idx >= 0 ? idx : 0;
    }
    return -1;
  }

  function init(ctx) {
    const store = ctx.store || null;
    const rootEl = ctx.rootEl;
    const getCurrentIndex = ctx.getCurrentIndex;
    const onEditChart = ctx.onEditChart || function () {};
    const onAfterMutate = ctx.onAfterMutate || function () {};
    const onZoomChange = ctx.onZoomChange || function () {};

    const stage = rootEl.querySelector('[data-kc-stage]');
    const scaler = rootEl.querySelector('[data-kc-scaler]');
    const notesBox = rootEl.querySelector('[data-kc-notes]');
    const plainMode = supportsPlaintextOnly() ? 'plaintext-only' : 'true';

    let zoomMode = 'fit';
    let activeEdit = null;
    let zoomSelect = null;
    let notesText = null;
    let notesCommitTimer = null;

    function inPresentation() {
      return document.body.getAttribute('data-kc-mode') === 'presentation';
    }

    // --- Notes de l'orateur éditables dans [data-kc-notes] ------------------------------------
    // Invariant absolu : [data-kc-notes].textContent.trim() === texte strict des notes ("" si vide).
    function ensureNotesText() {
      if (!notesBox) return null;
      notesText = notesBox.querySelector('.kc-deck-notes-text');
      if (!notesText) {
        notesText = document.createElement('div');
        notesText.className = 'kc-deck-notes-text';
        notesBox.appendChild(notesText);
      }
      if (store && !notesText.hasAttribute('data-kc-notes-bound')) {
        notesText.setAttribute('data-kc-notes-bound', 'true');
        notesText.setAttribute('contenteditable', plainMode);
        notesText.setAttribute('aria-label', 'Notes de la diapositive courante');
        notesText.setAttribute('spellcheck', 'true');

        notesText.addEventListener('paste', function (e) {
          e.preventDefault();
          const txt = e.clipboardData ? e.clipboardData.getData('text/plain') : '';
          insertPlainTextAtCursor(txt);
        });

        const commitNotes = function () {
          if (!store) return;
          const idx = getCurrentIndex();
          const slide = store.getSlide(idx);
          if (!slide) return;
          const raw = notesText.textContent || '';
          const cleaned = raw.trim() === '' ? '' : raw.replace(/\r\n/g, '\n');
          if (cleaned === '') notesText.textContent = '';
          const prev = typeof slide.notes === 'string' ? slide.notes : '';
          if (cleaned === prev) return;
          store.commit(function (draft) {
            if (draft.slides[idx]) draft.slides[idx].notes = cleaned;
          }, 'Édition des notes');
          const sec = rootEl.querySelector('section[data-kc-slide="' + (idx + 1) + '"]');
          if (sec) {
            let tpl = sec.querySelector('template.kc-slide-notes');
            if (!tpl) {
              tpl = document.createElement('template');
              tpl.className = 'kc-slide-notes';
              sec.appendChild(tpl);
            }
            tpl.textContent = cleaned;
          }
          onAfterMutate(idx, { field: 'notes', reRender: false });
        };

        notesText.addEventListener('input', function () {
          if ((notesText.textContent || '').trim() === '') {
            notesText.textContent = '';
          }
          if (notesCommitTimer) clearTimeout(notesCommitTimer);
          notesCommitTimer = setTimeout(commitNotes, 350);
        });

        notesText.addEventListener('blur', function () {
          if (notesCommitTimer) {
            clearTimeout(notesCommitTimer);
            notesCommitTimer = null;
          }
          commitNotes();
        });
      }
      return notesText;
    }

    function syncNotes(index, forceShow) {
      if (!notesBox) return;
      const el = ensureNotesText();
      if (!el) return;
      const slides = store
        ? store.getState().slides || []
        : Array.prototype.slice.call(rootEl.querySelectorAll('section[data-kc-slide]'));
      let text;
      let anyNotes;
      if (store) {
        const s = store.getSlide(index);
        text = s && typeof s.notes === 'string' ? s.notes : '';
        anyNotes = slides.some(function (sl) {
          return sl && typeof sl.notes === 'string' && sl.notes.trim().length > 0;
        });
      } else {
        const sec = slides[index];
        const tpl = sec && sec.querySelector('template.kc-slide-notes');
        text = tpl ? tpl.content.textContent.trim() : '';
        anyNotes = slides.some(function (secEl) {
          const t = secEl.querySelector('template.kc-slide-notes');
          return t && t.content.textContent.trim().length > 0;
        });
      }
      if (document.activeElement !== el) {
        el.textContent = text;
      }
      notesBox.hidden = !anyNotes && !forceShow;
      el.tabIndex = el.scrollHeight > el.clientHeight ? 0 : store ? 0 : -1;
    }

    // --- Édition en place (WYSIWYG) -----------------------------------------------------------
    function finishEdit(commitChanges) {
      if (!activeEdit) return;
      const edit = activeEdit;
      activeEdit = null;
      const el = edit.desc.el;
      el.removeEventListener('keydown', edit.onKeyDown);
      el.removeEventListener('paste', edit.onPaste);
      el.removeEventListener('blur', edit.onBlur);
      el.removeAttribute('contenteditable');
      el.classList.remove('kc-editing-active');

      if (!commitChanges || !store) {
        el.textContent = edit.originalText;
        return;
      }

      const raw = (el.textContent || '').replace(/\r\n/g, '\n');
      const nextText = edit.desc.multiline ? raw.trim() : raw.replace(/\s+/g, ' ').trim();
      if (nextText === edit.originalText) {
        el.textContent = edit.originalText;
        return;
      }

      const idx = edit.slideIndex;
      const desc = edit.desc;
      let label = 'Édition texte';
      store.commit(function (draft) {
        const s = draft.slides[idx];
        if (!s) return;
        if (desc.kind === 'title') {
          s.title = nextText;
          if (s.gabarit === 'couverture') draft.title = nextText;
          label = 'Édition du titre';
        } else if (desc.kind === 'subtitle') {
          s.subtitle = nextText;
          if (s.gabarit === 'couverture') draft.subtitle = nextText;
          label = 'Édition du sous-titre';
        } else if (desc.kind === 'comment') {
          s.comment = nextText;
          label = 'Édition du commentaire';
        } else if (desc.kind === 'partLabel') {
          s.partLabel = nextText;
          label = 'Édition du libellé de partie';
        } else if (desc.kind === 'byline') {
          const parts = nextText
            .split('·')
            .map(function (p) {
              return p.trim();
            })
            .filter(Boolean);
          s.author = parts[0] || '';
          s.date = parts.slice(1).join(' · ');
          draft.author = s.author;
          draft.date = s.date;
          label = 'Édition auteur / date';
        } else if (desc.kind === 'caption') {
          if (!Array.isArray(s.captions)) s.captions = [];
          s.captions[desc.index] = nextText;
          label = 'Édition de légende';
        } else if (desc.kind === 'item') {
          if (!Array.isArray(s.items)) s.items = [];
          s.items[desc.index] = nextText;
          label = 'Édition de liste';
        } else if (desc.kind === 'action') {
          if (!Array.isArray(s.actions)) s.actions = [];
          s.actions[desc.index] = nextText;
          label = "Édition d'action";
        }
      }, label);

      el.textContent = nextText;

      // Met à jour la densité, aria-label et les chiffres-clés
      const updatedSlide = store.getSlide(idx);
      const total = (store.getState().slides || []).length;
      if (updatedSlide && edit.section) {
        if (
          root.KitChartsDeckModel &&
          typeof root.KitChartsDeckModel.computeDensity === 'function'
        ) {
          const d = root.KitChartsDeckModel.computeDensity(updatedSlide);
          if (d) edit.section.setAttribute('data-kc-density', d);
        }
        if (desc.kind === 'title') {
          const ariaLabel =
            idx === 0
              ? updatedSlide.title || ''
              : 'Diapositive ' + (idx + 1) + ' sur ' + total + ' : ' + (updatedSlide.title || '');
          edit.section.setAttribute('aria-label', ariaLabel);
        }
        if (
          root.KitChartsDeckRender &&
          typeof root.KitChartsDeckRender.fitKeyFigures === 'function'
        ) {
          root.KitChartsDeckRender.fitKeyFigures(edit.section);
        }
      }

      onAfterMutate(idx, { field: desc.kind, reRender: false });
    }

    function startEdit(desc, section, slideIndex) {
      if (activeEdit && activeEdit.desc.el === desc.el) return;
      if (activeEdit) finishEdit(true);

      const el = desc.el;
      const originalText = (el.textContent || '').replace(/\r\n/g, '\n').trim();
      el.setAttribute('contenteditable', plainMode);
      el.classList.add('kc-editing-active');

      const onPaste = function (e) {
        e.preventDefault();
        const raw = e.clipboardData ? e.clipboardData.getData('text/plain') : '';
        const txt = desc.multiline ? raw : raw.replace(/[\r\n]+/g, ' ');
        insertPlainTextAtCursor(txt);
      };

      const onKeyDown = function (e) {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          finishEdit(false);
          return;
        }
        if (e.key === 'Enter') {
          if (!desc.multiline || e.ctrlKey || e.metaKey) {
            e.preventDefault();
            e.stopPropagation();
            el.blur();
          }
        }
      };

      const onBlur = function () {
        finishEdit(true);
      };

      activeEdit = {
        desc,
        section,
        slideIndex,
        originalText,
        onPaste,
        onKeyDown,
        onBlur
      };

      el.addEventListener('paste', onPaste);
      el.addEventListener('keydown', onKeyDown);
      el.addEventListener('blur', onBlur);
      el.focus({ preventScroll: true });
    }

    if (stage && store) {
      stage.addEventListener('click', function (e) {
        if (inPresentation()) return;
        const target = e.target;
        if (!(target instanceof Element)) return;
        if (target.closest('.kc-deck-zoom')) return;
        const section = target.closest('section[data-kc-slide][aria-current="true"]');
        if (!section) return;
        const idx = getCurrentIndex();
        const slide = store.getSlide(idx);
        if (!slide) return;
        const desc = resolveFieldDescriptor(target, section, slide);
        if (desc) {
          startEdit(desc, section, idx);
        }
      });

      stage.addEventListener('dblclick', function (e) {
        if (inPresentation()) return;
        const target = e.target;
        if (!(target instanceof Element)) return;
        if (target.closest('.kc-editing-active, .kc-deck-zoom')) return;
        const section = target.closest('section[data-kc-slide][aria-current="true"]');
        if (!section) return;
        const idx = getCurrentIndex();
        const slide = store.getSlide(idx);
        if (!slide || !Array.isArray(slide.charts) || !slide.charts.length) return;
        const chartIndex = resolveChartIndex(target, section);
        if (chartIndex >= 0 && chartIndex < slide.charts.length) {
          e.preventDefault();
          onEditChart(idx, chartIndex);
        }
      });
    }

    // --- Zoom de scène (Ajuster, 50 % à 200 %) -----------------------------------------------
    function buildZoomControl() {
      if (!stage || !store) return;
      if (stage.querySelector('.kc-deck-zoom')) return;
      const wrap = document.createElement('div');
      wrap.className = 'kc-deck-zoom';
      wrap.setAttribute('aria-label', 'Zoom de la scène');

      const outBtn = document.createElement('button');
      outBtn.type = 'button';
      outBtn.className = 'kc-zoom-btn';
      outBtn.textContent = '−';
      outBtn.setAttribute('aria-label', 'Réduire le zoom');
      outBtn.title = 'Réduire le zoom';

      const sel = document.createElement('select');
      sel.className = 'kc-zoom-select';
      sel.setAttribute('aria-label', 'Niveau de zoom');
      ZOOM_OPTIONS.forEach(function (opt) {
        const o = document.createElement('option');
        o.value = opt.value;
        o.textContent = opt.label;
        sel.appendChild(o);
      });
      sel.value = zoomMode;
      zoomSelect = sel;

      const inBtn = document.createElement('button');
      inBtn.type = 'button';
      inBtn.className = 'kc-zoom-btn';
      inBtn.textContent = '+';
      inBtn.setAttribute('aria-label', 'Augmenter le zoom');
      inBtn.title = 'Augmenter le zoom';

      const numericSteps = [50, 75, 100, 125, 150, 200];
      function stepZoom(dir) {
        if (zoomMode === 'fit') {
          const curScale = scaler ? scaler.getBoundingClientRect().width / W : 1;
          const pct = Math.round(curScale * 100);
          let next = dir > 0 ? 100 : 50;
          for (let i = 0; i < numericSteps.length; i++) {
            if (dir > 0 && numericSteps[i] > pct + 2) {
              next = numericSteps[i];
              break;
            }
            if (dir < 0 && numericSteps[i] < pct - 2) {
              next = numericSteps[i];
            }
          }
          setZoom(String(next));
          return;
        }
        const cur = Number(zoomMode);
        const pos = numericSteps.indexOf(cur);
        const target = pos >= 0 ? numericSteps[pos + dir] : null;
        if (target) setZoom(String(target));
        else if (dir < 0 && pos === 0) setZoom('fit');
      }

      outBtn.addEventListener('click', function () {
        stepZoom(-1);
      });
      inBtn.addEventListener('click', function () {
        stepZoom(1);
      });
      sel.addEventListener('change', function () {
        setZoom(sel.value);
      });

      wrap.appendChild(outBtn);
      wrap.appendChild(sel);
      wrap.appendChild(inBtn);
      stage.appendChild(wrap);
    }

    function applyZoom() {
      if (!stage || !scaler) return null;
      if (inPresentation() || zoomMode === 'fit') {
        stage.removeAttribute('data-kc-zoom');
        scaler.style.removeProperty('transform');
        scaler.style.removeProperty('margin');
        return null;
      }
      const pct = Number(zoomMode);
      if (!Number.isFinite(pct) || pct <= 0) {
        zoomMode = 'fit';
        stage.removeAttribute('data-kc-zoom');
        scaler.style.removeProperty('transform');
        return null;
      }
      const s = pct / 100;
      stage.setAttribute('data-kc-zoom', String(pct));
      const pad = 24;
      const w = Math.max(0, stage.clientWidth - 2 * pad);
      const h = Math.max(0, stage.clientHeight - 2 * pad);
      const x = Math.max(pad, (w - W * s) / 2 + pad);
      const y = Math.max(pad, (h - H * s) / 2 + pad);
      scaler.style.transform = 'translate(' + x + 'px, ' + y + 'px) scale(' + s + ')';
      return s;
    }

    function setZoom(mode) {
      const next = String(mode || 'fit');
      zoomMode = next;
      if (zoomSelect && zoomSelect.value !== next) zoomSelect.value = next;
      const s = applyZoom();
      onZoomChange(zoomMode, s);
    }

    function getZoom() {
      return zoomMode;
    }

    buildZoomControl();
    ensureNotesText();

    return {
      syncNotes,
      applyZoom,
      setZoom,
      getZoom,
      commitActiveEdit: function () {
        if (activeEdit) finishEdit(true);
      }
    };
  }

  root.KitChartsEditorStage = { init };
})(globalThis);
