/**
 * @file editor-fragments.js
 * @description Copier / Coller JSON en direct (`window.KitChartsEditorFragments`) : copie de
 * diapositive (`kit-charts-slides`) ou de diaporama complet avec repli `<dialog>`, et modale
 * Coller JSON validée en direct (3 formats : `kit-charts-slides`, `dataviz-spec.json`,
 * `kit-charts-deck`) avec avertissement « chiffres perdus » au remplacement.
 */
(function () {
  'use strict';

  var STYLE_ID = 'kc-ui-style-fragments';
  var KPI_FAMILY = '00-kpi-card';
  var TABLE_FAMILY = '09-tableaux-dataviz';

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      ':where(dialog.kc-dialog--paste, dialog.kc-dialog--copy) { max-width: min(94vw, 760px); max-height: 90vh; width: 100%; }',
      ':where(.kc-paste-textarea) { width: 100%; min-height: 220px; box-sizing: border-box; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.82rem; line-height: 1.45; padding: 10px; border: 1px solid var(--kc-border-strong, #94a3b8); border-radius: 8px; background: var(--kc-bg, #fff); color: inherit; resize: vertical; }',
      ':where(.kc-paste-options) { display: flex; flex-wrap: wrap; gap: 14px; margin: 12px 0; padding: 10px 12px; border: 1px solid var(--kc-border, #cbd5e1); border-radius: 8px; background: var(--kc-surface, #f8fafc); }',
      ':where(.kc-paste-radio) { display: inline-flex; align-items: center; gap: 6px; font-size: 0.86rem; cursor: pointer; accent-color: var(--kc-focal, #2563eb); }',
      ':where(.kc-paste-radio[data-disabled="true"]) { opacity: 0.5; cursor: not-allowed; }',
      ':where(.kc-paste-feedback) { display: flex; flex-direction: column; gap: 8px; margin-top: 10px; }'
    ].join('\n');
    document.head.appendChild(style);
  }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === false || v === null || v === undefined) return;
        if (k === 'text') node.textContent = String(v);
        else if (k === 'class') node.className = String(v);
        else if (k === 'value') node.value = String(v);
        else if (k === 'checked') node.checked = Boolean(v);
        else if (k === 'disabled') node.disabled = Boolean(v);
        else node.setAttribute(k, String(v));
      });
    }
    if (children) {
      (Array.isArray(children) ? children : [children]).forEach(function (child) {
        if (child === null || child === undefined || child === false) return;
        node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
      });
    }
    return node;
  }

  function deepClone(v) {
    if (v === null || v === undefined) return v;
    return JSON.parse(JSON.stringify(v));
  }

  function notify(msg, announce) {
    if (typeof announce === 'function') announce(msg);
    var live = document.querySelector('[data-kc-live]');
    if (live && msg) {
      live.textContent = '';
      setTimeout(function () {
        live.textContent = msg;
      }, 20);
    }
  }

  function attachBackdropDismiss(dialog, onDismiss) {
    var downOutside = false;
    function isOutside(e) {
      if (e.target !== dialog) return false;
      var rect = dialog.getBoundingClientRect();
      return (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      );
    }
    dialog.addEventListener('pointerdown', function (e) {
      downOutside = isOutside(e);
    });
    dialog.addEventListener('pointerup', function (e) {
      if (downOutside && isOutside(e)) {
        downOutside = false;
        onDismiss();
      } else {
        downOutside = false;
      }
    });
  }

  function openCopyFallbackDialog(title, jsonText) {
    ensureStyles();
    var dlg = el('dialog', {
      class: 'kc-dialog kc-dialog--copy',
      'aria-labelledby': 'kc-copy-fallback-title',
      closedby: 'any'
    });
    var area = el('textarea', {
      class: 'kc-paste-textarea',
      readonly: 'readonly',
      'aria-label': title
    });
    area.value = jsonText;

    var selectBtn = el('button', {
      type: 'button',
      class: 'kc-btn',
      text: 'Tout sélectionner'
    });
    var closeBtn = el('button', {
      type: 'button',
      class: 'kc-btn kc-btn--primary',
      text: 'Fermer'
    });
    var xBtn = el('button', {
      type: 'button',
      class: 'kc-btn kc-btn--sm',
      'aria-label': 'Fermer',
      text: '✕'
    });

    selectBtn.addEventListener('click', function () {
      area.focus();
      area.select();
    });
    function close() {
      dlg.close();
    }
    closeBtn.addEventListener('click', close);
    xBtn.addEventListener('click', close);
    attachBackdropDismiss(dlg, close);
    dlg.addEventListener('close', function () {
      dlg.returnValue = '';
      dlg.remove();
    });

    dlg.appendChild(
      el('div', { class: 'kc-dialog__header' }, [
        el('h2', { id: 'kc-copy-fallback-title', class: 'kc-dialog__title', text: title }),
        xBtn
      ])
    );
    dlg.appendChild(
      el('div', { class: 'kc-dialog__body' }, [
        el('p', {
          class: 'kc-sheet-status',
          text: 'Le presse-papiers automatique est bloqué par le navigateur : appuyez sur Ctrl+C (ou Cmd+C) pour copier le JSON ci-dessous.'
        }),
        area
      ])
    );
    dlg.appendChild(
      el('div', { class: 'kc-dialog__footer' }, [
        el('span', {}),
        el('div', { class: 'kc-dialog__actions' }, [selectBtn, closeBtn])
      ])
    );

    document.body.appendChild(dlg);
    dlg.showModal();
    area.focus();
    area.select();
  }

  function copyJsonWithFallback(jsonText, successMsg, fallbackTitle, announce) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(jsonText).then(
        function () {
          notify(successMsg, announce);
        },
        function () {
          openCopyFallbackDialog(fallbackTitle, jsonText);
        }
      );
    } else {
      openCopyFallbackDialog(fallbackTitle, jsonText);
    }
  }

  /**
   * Copie la diapositive `slideIndex` au format fragment `{ format: "kit-charts-slides", version: 1, slides: [cleanSlide] }`.
   * @param {any} store
   * @param {number} slideIndex
   * @param {(msg: string) => void} [announce]
   */
  function copySlide(store, slideIndex, announce) {
    if (!store) return;
    var state = store.getState();
    var slide = store.getSlide
      ? store.getSlide(slideIndex)
      : state.slides && state.slides[slideIndex];
    if (!slide) return;
    var clean = deepClone(slide);
    delete clean.id;
    delete clean.hidden;
    var payload = {
      format: 'kit-charts-slides',
      version: 1,
      slides: [clean]
    };
    copyJsonWithFallback(
      JSON.stringify(payload, null, 2),
      'Diapositive copiée au format JSON (kit-charts-slides).',
      'Copier la diapositive (JSON)',
      announce
    );
  }

  /**
   * Copie l'état complet du diaporama au format JSON.
   * @param {any} store
   * @param {(msg: string) => void} [announce]
   */
  function copyDeck(store, announce) {
    if (!store) return;
    var state = deepClone(store.getState());
    state.format = 'kit-charts-deck';
    state.version = state.version || 1;
    copyJsonWithFallback(
      JSON.stringify(state, null, 2),
      'Diaporama complet copié au format JSON.',
      'Copier le diaporama (JSON)',
      announce
    );
  }

  // --- Analyse et validation des 3 formats collés -------------------------------------------

  function fallbackParsePastedJson(rawText) {
    var text = String(rawText || '').trim();
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch (e) {
      // Continuer : extraire blocs ```json ... ``` ou objets JSON dans du texte
    }
    var blocks = [];
    var fenceRe = /```(?:json)?\s*([\s\S]*?)```/gi;
    var match = fenceRe.exec(text);
    while (match) {
      try {
        blocks.push(JSON.parse(match[1].trim()));
      } catch (err) {
        // bloc non JSON ignoré
      }
      match = fenceRe.exec(text);
    }
    if (!blocks.length) {
      // Scanner les objets JSON équilibrés `{ ... }`
      var depth = 0;
      var start = -1;
      var inStr = false;
      var esc = false;
      for (var i = 0; i < text.length; i += 1) {
        var ch = text[i];
        if (inStr) {
          if (esc) esc = false;
          else if (ch === '\\') esc = true;
          else if (ch === '"') inStr = false;
        } else if (ch === '"') {
          inStr = true;
        } else if (ch === '{') {
          if (depth === 0) start = i;
          depth += 1;
        } else if (ch === '}') {
          depth -= 1;
          if (depth === 0 && start >= 0) {
            try {
              blocks.push(JSON.parse(text.slice(start, i + 1)));
            } catch (err2) {
              // ignorer fragment invalide
            }
            start = -1;
          }
        }
      }
    }
    if (!blocks.length) return null;
    if (blocks.length === 1) return blocks[0];
    // Fusionner plusieurs fragments kit-charts-slides en un seul
    var mergedSlides = [];
    blocks.forEach(function (b) {
      if (b && Array.isArray(b.slides)) {
        b.slides.forEach(function (s) {
          mergedSlides.push(s);
        });
      } else if (b && b.gabarit) {
        mergedSlides.push(b);
      }
    });
    if (mergedSlides.length) {
      return { format: 'kit-charts-slides', version: 1, slides: mergedSlides };
    }
    return blocks[0];
  }

  function findTemplateFamily(templateId, catalog) {
    var list = (catalog && catalog.templates) || [];
    for (var i = 0; i < list.length; i += 1) {
      if (list[i].id === templateId) return list[i].family || '';
    }
    if (templateId && templateId.indexOf('kpi-') === 0) return KPI_FAMILY;
    if (templateId && templateId.indexOf('table-') === 0) return TABLE_FAMILY;
    return '';
  }

  function specToSlide(spec, catalog) {
    var tplId = spec.targetTemplateId || spec.templateId || 'bar-chart-vertical';
    var fam = findTemplateFamily(tplId, catalog);
    var gabarit =
      fam === KPI_FAMILY ? 'chiffre-cle' : fam === TABLE_FAMILY ? 'tableau' : 'graphique';
    var title =
      (spec.layout && spec.layout.title) ||
      spec.title ||
      (spec.formattedData && spec.formattedData.title) ||
      'Nouveau graphique';
    var subtitle = (spec.layout && spec.layout.subtitle) || spec.subtitle || '';
    var footnote = (spec.layout && spec.layout.footnote) || spec.footnote || null;
    var polarity =
      (spec.semanticPolarity && spec.semanticPolarity.polarity) ||
      spec.polarity ||
      'HIGHER_IS_BETTER';
    return {
      gabarit: gabarit,
      structure: false,
      hidden: false,
      section: null,
      sectionTitle: null,
      appendix: false,
      key: false,
      title: String(title),
      subtitle: String(subtitle),
      measure: null,
      comment: null,
      notes: '',
      partLabel: null,
      items: [],
      actions: [],
      captions: [],
      charts: [
        {
          templateId: tplId,
          spec: {
            targetTemplateId: tplId,
            formattedData: deepClone(spec.formattedData || null)
          },
          polarity: polarity,
          focus: (spec.cognitiveFeatures && spec.cognitiveFeatures.focus) || null,
          showDataLabels:
            spec.cognitiveFeatures && typeof spec.cognitiveFeatures.dataLabels === 'boolean'
              ? spec.cognitiveFeatures.dataLabels
              : null,
          footnote: footnote,
          valueAxisMax: null
        }
      ]
    };
  }

  function makeFreshSlideId(idx) {
    return 'slide-' + Date.now() + '-' + idx + '-' + Math.floor(Math.random() * 10000);
  }

  function normalizeSlide(rawSlide, idx) {
    var s = deepClone(rawSlide || {});
    s.id = makeFreshSlideId(idx);
    if (typeof s.hidden !== 'boolean') s.hidden = false;
    if (!Array.isArray(s.items)) s.items = [];
    if (!Array.isArray(s.actions)) s.actions = [];
    if (!Array.isArray(s.captions)) s.captions = [];
    if (!Array.isArray(s.charts)) s.charts = [];
    if (typeof s.title !== 'string') s.title = s.gabarit || 'Diapositive';
    if (typeof s.notes !== 'string') s.notes = '';
    return s;
  }

  function fallbackExtractNumbers(obj) {
    var found = [];
    var seen = {};
    function walk(v) {
      if (v === null || v === undefined) return;
      if (typeof v === 'number' && Number.isFinite(v)) {
        var k = String(v);
        if (!seen[k]) {
          seen[k] = true;
          found.push(k);
        }
        return;
      }
      if (typeof v === 'string') {
        var matches = v.match(/-?\d+(?:[\s\u00A0\u202F]\d{3})*(?:[.,]\d+)?/g);
        if (matches) {
          matches.forEach(function (m) {
            var norm = m.replace(/[\s\u00A0\u202F]/g, '').replace(',', '.');
            if (!seen[norm]) {
              seen[norm] = true;
              found.push(m.trim());
            }
          });
        }
        return;
      }
      if (Array.isArray(v)) {
        v.forEach(walk);
      } else if (typeof v === 'object') {
        Object.keys(v).forEach(function (key) {
          if (key === 'id' || key === 'version' || key === 'templateId') return;
          walk(v[key]);
        });
      }
    }
    walk(obj);
    return found;
  }

  function detectLostNumbers(oldSlide, newSlides, otherSlides) {
    if (
      window.KitChartsDeckModel &&
      typeof window.KitChartsDeckModel.findLostNumbers === 'function'
    ) {
      try {
        var res = window.KitChartsDeckModel.findLostNumbers(oldSlide, newSlides, otherSlides);
        if (Array.isArray(res)) return res;
      } catch (e) {
        // fallback below
      }
    }
    var oldNums = fallbackExtractNumbers(oldSlide);
    var keptPool = fallbackExtractNumbers(newSlides).concat(fallbackExtractNumbers(otherSlides));
    var keptSet = {};
    keptPool.forEach(function (n) {
      keptSet[
        String(n)
          .replace(/[\s\u00A0\u202F]/g, '')
          .replace(',', '.')
      ] = true;
    });
    return oldNums.filter(function (n) {
      var norm = String(n)
        .replace(/[\s\u00A0\u202F]/g, '')
        .replace(',', '.');
      return !keptSet[norm];
    });
  }

  /**
   * Analyse le texte collé et normalise le résultat pour les 3 formats pris en charge.
   */
  function analyzePastedText(rawText, catalog) {
    var trimmed = String(rawText || '').trim();
    if (!trimmed) {
      return { ok: false, empty: true, errors: [] };
    }

    var model = window.KitChartsDeckModel;
    var parsed = null;
    if (model && typeof model.parsePastedJson === 'function') {
      try {
        var pRes = model.parsePastedJson(trimmed);
        // parsePastedJson peut retourner l'objet direct ou { ok, value | data | parsed }
        if (pRes && typeof pRes === 'object') {
          if ('ok' in pRes) {
            parsed = pRes.ok ? pRes.data || pRes.value || pRes.parsed || null : null;
          } else {
            parsed = pRes;
          }
        }
      } catch (e) {
        parsed = null;
      }
    }
    if (!parsed) {
      parsed = fallbackParsePastedJson(trimmed);
    }
    if (!parsed || typeof parsed !== 'object') {
      return {
        ok: false,
        empty: false,
        errors: ['Aucun bloc JSON valide trouvé dans le texte collé.']
      };
    }

    // Appel au validateur partagé du modèle si disponible
    if (model && typeof model.validateFragment === 'function') {
      try {
        var v = model.validateFragment(parsed, catalog);
        if (v && typeof v === 'object') {
          var isValid = v.ok === true || v.valid === true;
          if (!isValid && Array.isArray(v.errors) && v.errors.length > 0) {
            return { ok: false, empty: false, errors: v.errors.map(String) };
          }
          if (!isValid && typeof v.error === 'string' && v.error) {
            return { ok: false, empty: false, errors: [v.error] };
          }
        }
      } catch (e) {
        // continuer avec la validation locale
      }
    }

    // Format 1 : fragment kit-charts-slides
    if (parsed.format === 'kit-charts-slides' && Array.isArray(parsed.slides)) {
      if (!parsed.slides.length) {
        return { ok: false, empty: false, errors: ['Le fragment ne contient aucune diapositive.'] };
      }
      var validSlides = parsed.slides.every(function (s) {
        return s && typeof s === 'object' && typeof s.gabarit === 'string';
      });
      if (!validSlides) {
        return {
          ok: false,
          empty: false,
          errors: ['Chaque diapositive du fragment doit préciser un « gabarit ».']
        };
      }
      return {
        ok: true,
        kind: 'kit-charts-slides',
        slides: parsed.slides.map(normalizeSlide),
        summary:
          parsed.slides.length === 1
            ? 'Fragment reconnu : 1 diapositive (« ' +
              (parsed.slides[0].title || parsed.slides[0].gabarit) +
              ' »).'
            : 'Fragment reconnu : ' + parsed.slides.length + ' diapositives.'
      };
    }

    // Format 2 : dataviz-spec.json (graphique unique)
    if (typeof parsed.targetTemplateId === 'string' && 'formattedData' in parsed) {
      var slideFromSpec = normalizeSlide(specToSlide(parsed, catalog), 0);
      return {
        ok: true,
        kind: 'dataviz-spec',
        slides: [slideFromSpec],
        summary:
          'Spécification graphique reconnue : « ' +
          parsed.targetTemplateId +
          ' » (gabarit ' +
          slideFromSpec.gabarit +
          ').'
      };
    }

    // Format 3 : kit-charts-deck (diaporama complet)
    if (
      (parsed.format === 'kit-charts-deck' ||
        (typeof parsed.title === 'string' && Array.isArray(parsed.slides))) &&
      Array.isArray(parsed.slides) &&
      parsed.slides.length > 0
    ) {
      var deckCopy = deepClone(parsed);
      delete deckCopy.format;
      deckCopy.version = deckCopy.version || 1;
      deckCopy.slides = deckCopy.slides.map(normalizeSlide);
      return {
        ok: true,
        kind: 'kit-charts-deck',
        deck: deckCopy,
        slides: deckCopy.slides,
        summary:
          'Diaporama complet reconnu : « ' +
          (deckCopy.title || 'Sans titre') +
          ' » (' +
          deckCopy.slides.length +
          ' diapositives).'
      };
    }

    return {
      ok: false,
      empty: false,
      errors: [
        'Format JSON non reconnu. Formats acceptés : kit-charts-slides, dataviz-spec.json (targetTemplateId + formattedData) ou diaporama complet (kit-charts-deck).'
      ]
    };
  }

  var activePasteDialog = null;

  /**
   * Ouvre la modale Coller JSON (3 formats pris en charge, validation en direct, garde-fou
   * « chiffres perdus »).
   * @param {{ store: any, slideIndex?: number, onApplied?: (targetIndex: number) => void }} opts
   */
  function openPasteDialog(opts) {
    ensureStyles();
    if (!opts || !opts.store) return;

    var store = opts.store;
    var slideIndex = typeof opts.slideIndex === 'number' ? opts.slideIndex : 0;
    var onApplied = typeof opts.onApplied === 'function' ? opts.onApplied : function () {};

    var state = store.getState();
    var catalog = (store.getCatalog && store.getCatalog()) || { gabarits: [], templates: [] };
    var slideCount = Array.isArray(state.slides) ? state.slides.length : 0;
    var displayNum = Math.min(slideCount, Math.max(1, slideIndex + 1));

    if (activePasteDialog) {
      try {
        activePasteDialog.close();
      } catch (e) {
        // ignore
      }
      activePasteDialog.remove();
    }

    var dialog = el('dialog', {
      class: 'kc-dialog kc-dialog--paste',
      'aria-labelledby': 'kc-paste-title',
      closedby: 'any'
    });
    activePasteDialog = dialog;

    var textarea = el('textarea', {
      class: 'kc-paste-textarea',
      spellcheck: 'false',
      placeholder:
        'Collez ici un fragment kit-charts-slides, une spec dataviz-spec.json ou un diaporama complet (les blocs ```json et le texte autour sont tolérés)…',
      'aria-label': 'Contenu JSON à coller'
    });

    var radioInsert = el('input', {
      type: 'radio',
      name: 'kc-paste-mode',
      value: 'insert',
      checked: true
    });
    var radioReplace = el('input', {
      type: 'radio',
      name: 'kc-paste-mode',
      value: 'replace',
      disabled: slideCount === 0
    });
    var replaceLabel = el(
      'label',
      { class: 'kc-paste-radio', 'data-disabled': slideCount === 0 ? 'true' : 'false' },
      [radioReplace, el('span', { text: 'Remplacer la diapositive ' + displayNum })]
    );
    var optionsBox = el('div', { class: 'kc-paste-options' }, [
      el('label', { class: 'kc-paste-radio' }, [
        radioInsert,
        el('span', { text: 'Insérer après la diapositive ' + displayNum })
      ]),
      replaceLabel
    ]);

    var feedbackBox = el('div', {
      class: 'kc-paste-feedback',
      role: 'status',
      'aria-live': 'polite'
    });

    var closeBtn = el('button', {
      type: 'button',
      class: 'kc-btn kc-btn--sm',
      'aria-label': 'Fermer',
      text: '✕'
    });
    var cancelBtn = el('button', { type: 'button', class: 'kc-btn', text: 'Annuler' });
    var applyBtn = el('button', {
      type: 'button',
      class: 'kc-btn kc-btn--primary',
      disabled: true,
      text: 'Appliquer le collage'
    });

    var currentResult = { ok: false, empty: true, errors: [] };

    function refreshValidation() {
      currentResult = analyzePastedText(textarea.value, catalog);
      feedbackBox.replaceChildren();

      if (currentResult.empty) {
        applyBtn.disabled = true;
        optionsBox.hidden = false;
        return;
      }

      if (!currentResult.ok) {
        applyBtn.disabled = true;
        (currentResult.errors || []).forEach(function (err) {
          feedbackBox.appendChild(
            el('div', { class: 'kc-alert kc-alert--error' }, [el('span', { text: err })])
          );
        });
        return;
      }

      applyBtn.disabled = false;
      feedbackBox.appendChild(
        el('div', { class: 'kc-alert' }, [el('span', { text: currentResult.summary })])
      );

      if (currentResult.kind === 'kit-charts-deck') {
        optionsBox.hidden = true;
        feedbackBox.appendChild(
          el('div', { class: 'kc-alert kc-alert--warn' }, [
            el('span', {
              text: 'Le diaporama entier sera remplacé (opération annulable en une étape avec Ctrl+Z).'
            })
          ])
        );
        return;
      }

      optionsBox.hidden = false;
      var multi = currentResult.slides.length > 1;
      radioReplace.disabled = multi || slideCount === 0;
      replaceLabel.setAttribute('data-disabled', radioReplace.disabled ? 'true' : 'false');
      if (radioReplace.disabled && radioReplace.checked) {
        radioInsert.checked = true;
      }
      if (multi) {
        feedbackBox.appendChild(
          el('p', {
            class: 'kc-sheet-status',
            text: 'Le remplacement d’une seule diapositive est désactivé lorsque le fragment contient plusieurs diapositives.'
          })
        );
      }

      // Garde-fou « chiffres perdus » si mode Remplacer
      if (radioReplace.checked && slideCount > 0 && state.slides[slideIndex]) {
        var oldSlide = state.slides[slideIndex];
        var otherSlides = state.slides.filter(function (_, i) {
          return i !== slideIndex;
        });
        var lost = detectLostNumbers(oldSlide, currentResult.slides, otherSlides);
        if (lost.length > 0) {
          feedbackBox.appendChild(
            el('div', { class: 'kc-alert kc-alert--warn' }, [
              el('span', {
                text:
                  'Avertissement — chiffres présents sur la diapositive remplacée et absents du collage : ' +
                  lost.slice(0, 12).join(', ') +
                  (lost.length > 12 ? '…' : '')
              })
            ])
          );
        }
      }
    }

    textarea.addEventListener('input', refreshValidation);
    radioInsert.addEventListener('change', refreshValidation);
    radioReplace.addEventListener('change', refreshValidation);

    function closeDialog() {
      dialog.close('cancel');
    }

    closeBtn.addEventListener('click', closeDialog);
    cancelBtn.addEventListener('click', closeDialog);
    attachBackdropDismiss(dialog, closeDialog);

    applyBtn.addEventListener('click', function () {
      refreshValidation();
      if (!currentResult.ok) return;

      var targetIndex = slideIndex;
      if (currentResult.kind === 'kit-charts-deck') {
        if (typeof store.replaceState === 'function') {
          store.replaceState(currentResult.deck, 'Coller un diaporama JSON');
        } else {
          store.commit(function (st) {
            Object.keys(currentResult.deck).forEach(function (k) {
              st[k] = currentResult.deck[k];
            });
          }, 'Coller un diaporama JSON');
        }
        targetIndex = 0;
        notify('Diaporama collé (' + currentResult.deck.slides.length + ' diapositives).');
      } else {
        var replaceMode = radioReplace.checked && !radioReplace.disabled;
        var incoming = currentResult.slides.map(function (s, idx) {
          return normalizeSlide(s, idx);
        });
        store.commit(
          function (st) {
            if (replaceMode && st.slides[slideIndex]) {
              st.slides.splice(slideIndex, 1, incoming[0]);
              targetIndex = slideIndex;
            } else {
              var pos = Math.min(st.slides.length, Math.max(0, slideIndex + 1));
              var args = [pos, 0].concat(incoming);
              Array.prototype.splice.apply(st.slides, args);
              targetIndex = pos;
            }
          },
          replaceMode ? 'Remplacer la diapositive par JSON' : 'Insérer depuis JSON'
        );
        notify(
          replaceMode
            ? 'Diapositive remplacée depuis le JSON.'
            : incoming.length + ' diapositive(s) insérée(s) depuis le JSON.'
        );
      }

      dialog.close('apply');
      onApplied(targetIndex);
    });

    dialog.addEventListener('close', function () {
      dialog.returnValue = '';
      if (activePasteDialog === dialog) activePasteDialog = null;
      dialog.remove();
    });

    dialog.appendChild(
      el('div', { class: 'kc-dialog__header' }, [
        el('h2', { id: 'kc-paste-title', class: 'kc-dialog__title', text: 'Coller un JSON' }),
        closeBtn
      ])
    );
    dialog.appendChild(
      el('div', { class: 'kc-dialog__body' }, [textarea, optionsBox, feedbackBox])
    );
    dialog.appendChild(
      el('div', { class: 'kc-dialog__footer' }, [
        el('span', {
          class: 'kc-sheet-status',
          text: 'Formats : kit-charts-slides · dataviz-spec.json · kit-charts-deck'
        }),
        el('div', { class: 'kc-dialog__actions' }, [cancelBtn, applyBtn])
      ])
    );

    document.body.appendChild(dialog);
    dialog.showModal();
    textarea.focus();
  }

  window.KitChartsEditorFragments = {
    copySlide: copySlide,
    copyDeck: copyDeck,
    openPasteDialog: openPasteDialog
  };
})();
