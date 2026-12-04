/**
 * @file editor-sheet.js
 * @description Modale Tableur de données (`window.KitChartsEditorSheet`) pour les 73 templates
 * `kit-charts` : tableur interactif compatible Excel / Google Sheets, formulaire KPI
 * (`00-kpi-card`), onglet JSON brut pour les structures complexes (sankey, treemap, géo, gantt),
 * aperçu temps réel, sélecteur des 73 templates et alertes cognitives en direct.
 */
(function () {
  'use strict';

  var FAMILY_LABELS = {
    '00-kpi-card': 'KPI & Indicateurs',
    '01-comparaison': 'Comparaison',
    '02-composition-part-to-whole': 'Composition',
    '03-distribution': 'Distribution',
    '04-correlation-relation': 'Corrélation & Relation',
    '05-evolution-temporelle': 'Évolution temporelle',
    '06-flux-processus': 'Flux & Processus',
    '07-hierarchie-reseau': 'Hiérarchie & Réseau',
    '08-geospatial-cartes': 'Géospatial & Cartes',
    '09-tableaux-dataviz': 'Tableaux dataviz'
  };

  var POLARITIES = [
    ['HIGHER_IS_BETTER', 'Plus haut = mieux (CA, marge, rétention)'],
    ['LOWER_IS_BETTER', 'Plus bas = mieux (churn, coûts, délais)'],
    ['TARGET_BASED', 'Objectif / cible (SLA, budget)'],
    ['NEUTRAL_CATEGORICAL', 'Catégoriel neutre (régions, segments)']
  ];

  var STYLE_ID = 'kc-ui-style-sheet';

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      ':where(dialog.kc-dialog) { padding: 0; border: 1px solid var(--kc-border-strong, #94a3b8); border-radius: 12px; background: var(--kc-bg, #fff); color: var(--kc-text-primary, #0f172a); max-width: min(96vw, 1240px); max-height: 92vh; width: 100%; box-shadow: 0 24px 64px rgba(15, 23, 42, 0.28); font-family: system-ui, -apple-system, sans-serif; }',
      ':where(dialog.kc-dialog[open]) { display: flex; flex-direction: column; overflow: hidden; }',
      ':where(dialog.kc-dialog:modal) { overscroll-behavior: contain; }',
      ':where(dialog.kc-dialog::backdrop) { background: rgba(15, 23, 42, 0.56); overscroll-behavior: contain; }',
      ':where(dialog.kc-dialog--confirm) { max-width: 440px; }',
      ':where(.kc-dialog__header) { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 14px 20px; border-bottom: 1px solid var(--kc-border, #e2e8f0); }',
      ':where(.kc-dialog__title) { margin: 0; font-size: 1.05rem; font-weight: 700; }',
      ':where(.kc-dialog__body) { flex: 1 1 auto; min-height: 0; overflow: auto; padding: 16px 20px; }',
      ':where(.kc-dialog__footer) { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 20px; border-top: 1px solid var(--kc-border, #e2e8f0); background: var(--kc-surface, #f8fafc); }',
      ':where(.kc-dialog__actions) { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }',
      ':where(.kc-btn) { font: inherit; font-size: 0.875rem; font-weight: 500; min-inline-size: 28px; min-block-size: 32px; padding: 6px 12px; border: 1px solid var(--kc-border-strong, #94a3b8); border-radius: 6px; background: var(--kc-surface, #fff); color: inherit; cursor: pointer; accent-color: var(--kc-focal, #2563eb); }',
      ':where(.kc-btn--primary) { background: var(--kc-focal, #1d4ed8); border-color: var(--kc-focal, #1d4ed8); color: #fff; font-weight: 600; }',
      ':where(.kc-btn--danger) { border-color: var(--kc-negative, #dc2626); color: var(--kc-negative, #dc2626); }',
      ':where(.kc-btn--sm) { font-size: 0.8rem; min-block-size: 28px; padding: 4px 8px; }',
      ':where(.kc-btn:disabled) { opacity: 0.45; cursor: not-allowed; }',
      ':where(.kc-btn[aria-pressed="true"]) { background: var(--kc-focal, #1d4ed8); border-color: var(--kc-focal, #1d4ed8); color: #fff; }',
      ':where(.kc-dialog :focus-visible) { outline: 3px solid var(--kc-text-primary, #0f172a); outline-offset: 2px; }',
      ':where(.kc-dialog input:user-invalid, .kc-dialog textarea:user-invalid) { border-color: var(--kc-negative, #dc2626); }',
      ':where(.kc-sheet-layout) { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(300px, 1fr); gap: 20px; min-height: 460px; }',
      '@media (max-width: 900px) { :where(.kc-sheet-layout) { grid-template-columns: 1fr; } }',
      ':where(.kc-sheet-pane) { display: flex; flex-direction: column; gap: 10px; min-width: 0; min-height: 0; }',
      ':where(.kc-sheet-tabs) { display: flex; gap: 6px; border-bottom: 1px solid var(--kc-border, #e2e8f0); padding-bottom: 8px; }',
      ':where(.kc-sheet-toolbar) { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }',
      ':where(.kc-sheet-grid-wrap) { flex: 1 1 auto; min-height: 260px; max-height: 56vh; overflow: auto; border: 1px solid var(--kc-border, #cbd5e1); border-radius: 8px; background: var(--kc-bg, #fff); }',
      ':where(.kc-sheet-grid) { width: 100%; border-collapse: collapse; font-size: 0.85rem; outline: none; }',
      ':where(.kc-sheet-grid th, .kc-sheet-grid td) { border: 1px solid var(--kc-border, #e2e8f0); padding: 6px 8px; min-width: 84px; max-width: 240px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; vertical-align: middle; }',
      ':where(.kc-sheet-grid thead th) { position: sticky; top: 0; z-index: 2; background: var(--kc-surface, #f1f5f9); font-weight: 600; text-align: left; }',
      ':where(.kc-sheet-grid .kc-sheet-rowhead) { min-width: 34px; width: 34px; text-align: center; background: var(--kc-surface, #f8fafc); color: var(--kc-text-muted, #64748b); font-weight: 500; }',
      ':where(.kc-sheet-grid [data-numeric="true"]) { text-align: right; font-variant-numeric: tabular-nums; }',
      ':where(.kc-sheet-grid [data-selected="true"]) { background: rgba(37, 99, 235, 0.14); }',
      ':where(.kc-sheet-grid [data-active="true"]) { box-shadow: inset 0 0 0 2px var(--kc-focal, #1d4ed8); }',
      ':where(.kc-sheet-grid [aria-invalid="true"]) { background: rgba(220, 38, 38, 0.14); box-shadow: inset 0 0 0 2px var(--kc-negative, #dc2626); }',
      ':where(.kc-sheet-cell-input) { width: 100%; box-sizing: border-box; font: inherit; color: inherit; background: var(--kc-bg, #fff); border: 0; outline: none; padding: 0; margin: 0; }',
      ':where(.kc-sheet-json) { width: 100%; min-height: 320px; flex: 1 1 auto; box-sizing: border-box; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.82rem; line-height: 1.45; padding: 10px; border: 1px solid var(--kc-border-strong, #94a3b8); border-radius: 8px; background: var(--kc-bg, #fff); color: inherit; resize: vertical; }',
      ':where(.kc-sheet-preview) { border: 1px solid var(--kc-border, #e2e8f0); border-radius: 8px; padding: 12px; min-height: 240px; max-height: 320px; overflow: hidden; background: var(--kc-bg, #fff); display: flex; flex-direction: column; position: relative; }',
      ':where(.kc-sheet-preview-stage) { flex: 1 1 auto; min-height: 210px; position: relative; }',
      ':where(.kc-field) { display: flex; flex-direction: column; gap: 4px; font-size: 0.85rem; }',
      ':where(.kc-field-row) { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }',
      ':where(.kc-field input, .kc-field select, .kc-field textarea) { font: inherit; color: inherit; background: var(--kc-bg, #fff); border: 1px solid var(--kc-border-strong, #94a3b8); border-radius: 6px; padding: 6px 8px; min-block-size: 32px; box-sizing: border-box; accent-color: var(--kc-focal, #2563eb); }',
      ':where(.kc-sheet-kpi-form) { display: flex; flex-direction: column; gap: 10px; overflow: auto; }',
      ':where(.kc-sheet-alerts) { display: flex; flex-direction: column; gap: 6px; }',
      ':where(.kc-alert) { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 10px; border-radius: 6px; font-size: 0.82rem; border: 1px solid var(--kc-border-strong, #94a3b8); background: var(--kc-surface, #f8fafc); }',
      ':where(.kc-alert--warn) { border-color: #d97706; }',
      ':where(.kc-alert--error) { border-color: var(--kc-negative, #dc2626); }',
      ':where(.kc-details) { border: 1px solid var(--kc-border, #e2e8f0); border-radius: 8px; padding: 8px 10px; }',
      ':where(.kc-details > summary) { cursor: pointer; font-weight: 600; font-size: 0.85rem; }',
      ':where(.kc-details__body) { display: flex; flex-direction: column; gap: 8px; margin-top: 8px; }',
      ':where(.kc-sheet-status) { font-size: 0.82rem; color: var(--kc-text-muted, #64748b); min-height: 1.2em; }',
      '@media (hover: hover) { :where(.kc-btn:not(:disabled):hover) { filter: brightness(0.95); } }'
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

  function fold(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  }

  function deepClone(obj) {
    if (obj === null || obj === undefined) return obj;
    return JSON.parse(JSON.stringify(obj));
  }

  function announceLive(msg) {
    var live = document.querySelector('[data-kc-live]');
    if (!live || !msg) return;
    live.textContent = '';
    setTimeout(function () {
      live.textContent = msg;
    }, 20);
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

  var activeDialog = null;
  var activeConfirmDialog = null;

  function confirmDiscard() {
    return new Promise(function (resolve) {
      if (!activeConfirmDialog) {
        activeConfirmDialog = el('dialog', {
          class: 'kc-dialog kc-dialog--confirm',
          'aria-labelledby': 'kc-sheet-confirm-title',
          closedby: 'any'
        });
        document.body.appendChild(activeConfirmDialog);
      }
      var dlg = activeConfirmDialog;
      dlg.replaceChildren(
        el('div', { class: 'kc-dialog__header' }, [
          el('h3', {
            id: 'kc-sheet-confirm-title',
            class: 'kc-dialog__title',
            text: 'Abandonner les modifications ?'
          })
        ]),
        el('div', { class: 'kc-dialog__body' }, [
          el('p', {
            text: 'Des modifications saisies dans le tableur n’ont pas encore été appliquées à la diapositive.'
          })
        ]),
        el('div', { class: 'kc-dialog__footer' }, [
          el('span', {}),
          el('div', { class: 'kc-dialog__actions' }, [
            el('button', {
              type: 'button',
              class: 'kc-btn',
              'data-confirm': 'cancel',
              text: 'Continuer l’édition'
            }),
            el('button', {
              type: 'button',
              class: 'kc-btn kc-btn--danger',
              'data-confirm': 'discard',
              text: 'Abandonner'
            })
          ])
        ])
      );

      function onClose() {
        var accepted = dlg.returnValue === 'discard';
        dlg.returnValue = '';
        dlg.removeEventListener('close', onClose);
        dlg.removeEventListener('click', onClick);
        resolve(accepted);
      }
      function onClick(e) {
        var btn = e.target && e.target.closest ? e.target.closest('[data-confirm]') : null;
        if (!btn) return;
        dlg.close(btn.getAttribute('data-confirm') === 'discard' ? 'discard' : 'cancel');
      }
      dlg.addEventListener('close', onClose);
      dlg.addEventListener('click', onClick);
      dlg.showModal();
    });
  }

  /**
   * Ouvre le tableur de données pour `slide.charts[chartIndex]`.
   * @param {{ store: any, slideIndex: number, chartIndex?: number, onApplied?: () => void }} opts
   */
  function open(opts) {
    ensureStyles();
    var parse = window.KitChartsSheetParse;
    if (!parse || !opts || !opts.store) return;

    var store = opts.store;
    var slideIndex = typeof opts.slideIndex === 'number' ? opts.slideIndex : 0;
    var chartIndex = typeof opts.chartIndex === 'number' ? opts.chartIndex : 0;
    var onApplied = typeof opts.onApplied === 'function' ? opts.onApplied : function () {};

    var state = store.getState();
    var slide = store.getSlide ? store.getSlide(slideIndex) : state.slides[slideIndex];
    if (!slide) return;
    if (!Array.isArray(slide.charts) || !slide.charts[chartIndex]) return;

    var catalog = (store.getCatalog && store.getCatalog()) || { templates: [] };
    var stylesCatalog = (store.getStylesCatalog && store.getStylesCatalog()) || { styles: {} };
    var templates = Array.isArray(catalog.templates) ? catalog.templates : [];

    function findTemplateMeta(id) {
      for (var i = 0; i < templates.length; i += 1) {
        if (templates[i].id === id) return templates[i];
      }
      return null;
    }

    var origChart = slide.charts[chartIndex];
    var draftTemplateId =
      origChart.templateId ||
      (origChart.spec && origChart.spec.targetTemplateId) ||
      'bar-chart-vertical';
    var draftPolarity = origChart.polarity || 'HIGHER_IS_BETTER';
    var draftFocus = origChart.focus || '';
    var draftDataLabels =
      typeof origChart.showDataLabels === 'boolean' ? origChart.showDataLabels : null;
    var draftFootnote = origChart.footnote || '';
    var draftValueAxisMax =
      origChart.valueAxisMax !== undefined && origChart.valueAxisMax !== null
        ? String(origChart.valueAxisMax)
        : '';

    var gridState = parse.chartToGrid(origChart, findTemplateMeta(draftTemplateId));
    var activeTab = gridState.mode === 'json' ? 'json' : 'visual';
    var jsonError = '';
    var unitHint = '';

    // État de sélection et édition de cellule
    var anchor = { r: 0, c: 0 };
    var cursor = { r: 0, c: 0 };
    var editing = null; // { r, c, original }
    var dragging = false;
    var confirming = false;
    var previewTimer = null;

    function snapshotKey() {
      return JSON.stringify({
        templateId: draftTemplateId,
        polarity: draftPolarity,
        focus: draftFocus,
        showDataLabels: draftDataLabels,
        footnote: draftFootnote,
        valueAxisMax: draftValueAxisMax,
        mode: gridState.mode,
        headers: gridState.headers,
        rows: gridState.rows,
        kpi: gridState.kpi,
        rawJson: gridState.rawJson
      });
    }
    var initialKey = snapshotKey();

    function isDirty() {
      return snapshotKey() !== initialKey;
    }

    if (activeDialog) {
      try {
        activeDialog.close();
      } catch (e) {
        // ignore
      }
      activeDialog.remove();
    }

    var dialog = el('dialog', {
      class: 'kc-dialog kc-dialog--sheet',
      'aria-labelledby': 'kc-sheet-title',
      closedby: 'any'
    });
    activeDialog = dialog;

    // En-tête
    var titleEl = el('h2', {
      id: 'kc-sheet-title',
      class: 'kc-dialog__title',
      text: 'Modifier les données du graphique'
    });
    var closeBtn = el('button', {
      type: 'button',
      class: 'kc-btn kc-btn--sm',
      'aria-label': 'Fermer le tableur',
      text: '✕'
    });
    var header = el('div', { class: 'kc-dialog__header' }, [titleEl, closeBtn]);

    // Colonne gauche : onglets + contenu éditeur
    var tabVisualBtn = el('button', {
      type: 'button',
      class: 'kc-btn kc-btn--sm',
      'aria-pressed': 'true',
      text: 'Tableur'
    });
    var tabJsonBtn = el('button', {
      type: 'button',
      class: 'kc-btn kc-btn--sm',
      'aria-pressed': 'false',
      text: 'JSON brut'
    });
    var tabsBar = el('div', { class: 'kc-sheet-tabs' }, [tabVisualBtn, tabJsonBtn]);
    var leftContent = el('div', { class: 'kc-sheet-pane' });
    var leftPane = el('div', { class: 'kc-sheet-pane' }, [tabsBar, leftContent]);

    // Colonne droite : aperçu + sélecteur template + réglages + alertes
    var previewStage = el('div', { class: 'kc-sheet-preview-stage' });
    var previewBox = el('div', { class: 'kc-sheet-preview' }, [previewStage]);
    var tplSearchInput = el('input', {
      type: 'search',
      placeholder: 'Filtrer parmi les 73 templates…',
      'aria-label': 'Rechercher un template parmi les 73 disponibles'
    });
    var tplSelect = el('select', { 'aria-label': 'Modèle de visualisation' });
    var polaritySelect = el('select', { 'aria-label': 'Polarité métier' });
    POLARITIES.forEach(function (pair) {
      polaritySelect.appendChild(el('option', { value: pair[0], text: pair[1] }));
    });
    polaritySelect.value = draftPolarity;

    var labelsSelect = el('select', { 'aria-label': 'Étiquettes de données' }, [
      el('option', { value: 'auto', text: 'Automatique (règles cognitives)' }),
      el('option', { value: 'true', text: 'Afficher les valeurs' }),
      el('option', { value: 'false', text: 'Masquer les valeurs' })
    ]);
    labelsSelect.value = draftDataLabels === null ? 'auto' : draftDataLabels ? 'true' : 'false';

    var focusInput = el('input', {
      type: 'text',
      value: draftFocus,
      placeholder: 'Ex. nom d’une catégorie ou série'
    });
    var footnoteInput = el('input', {
      type: 'text',
      value: draftFootnote,
      placeholder: 'Source : …'
    });
    var axisMaxInput = el('input', {
      type: 'number',
      step: 'any',
      min: '0',
      value: draftValueAxisMax,
      placeholder: 'Auto'
    });

    var advancedDetails = el('details', { class: 'kc-details' }, [
      el('summary', { text: 'Options avancées (focus, source, axe)' }),
      el('div', { class: 'kc-details__body' }, [
        el('label', { class: 'kc-field' }, [
          el('span', { text: 'Mise en avant (focus)' }),
          focusInput
        ]),
        el('label', { class: 'kc-field' }, [
          el('span', { text: 'Source / note de bas de graphique' }),
          footnoteInput
        ]),
        el('label', { class: 'kc-field' }, [
          el('span', { text: 'Plafond d’axe de valeur (Y=0 conservé)' }),
          axisMaxInput
        ])
      ])
    ]);

    var alertsBox = el('div', { class: 'kc-sheet-alerts', role: 'status', 'aria-live': 'polite' });

    var rightPane = el('div', { class: 'kc-sheet-pane' }, [
      previewBox,
      el('label', { class: 'kc-field' }, [
        el('span', { text: 'Modèle (73 templates kit-charts)' }),
        tplSearchInput,
        tplSelect
      ]),
      el('div', { class: 'kc-field-row' }, [
        el('label', { class: 'kc-field' }, [el('span', { text: 'Polarité' }), polaritySelect]),
        el('label', { class: 'kc-field' }, [el('span', { text: 'Étiquettes' }), labelsSelect])
      ]),
      advancedDetails,
      alertsBox
    ]);

    var body = el('div', { class: 'kc-dialog__body' }, [
      el('div', { class: 'kc-sheet-layout' }, [leftPane, rightPane])
    ]);

    // Pied de modale (boutons fixes, ne se décalent jamais)
    var statusEl = el('div', { class: 'kc-sheet-status', role: 'status', 'aria-live': 'polite' });
    var cancelBtn = el('button', { type: 'button', class: 'kc-btn', text: 'Annuler' });
    var applyBtn = el('button', {
      type: 'button',
      class: 'kc-btn kc-btn--primary',
      text: 'Appliquer'
    });
    var footer = el('div', { class: 'kc-dialog__footer' }, [
      statusEl,
      el('div', { class: 'kc-dialog__actions' }, [cancelBtn, applyBtn])
    ]);

    dialog.appendChild(header);
    dialog.appendChild(body);
    dialog.appendChild(footer);
    document.body.appendChild(dialog);

    // --- Sélecteur des 73 templates ---------------------------------------------------------
    function populateTemplateSelect(query) {
      var q = fold(query || '');
      tplSelect.replaceChildren();
      var byFamily = {};
      var familyOrder = [];
      templates.forEach(function (t) {
        var hay = fold(
          t.id + ' ' + (t.name || '') + ' ' + (t.description || '') + ' ' + (t.family || '')
        );
        if (q && hay.indexOf(q) === -1 && t.id !== draftTemplateId) return;
        var fam = t.family || 'autres';
        if (!byFamily[fam]) {
          byFamily[fam] = [];
          familyOrder.push(fam);
        }
        byFamily[fam].push(t);
      });
      familyOrder.sort();
      familyOrder.forEach(function (fam) {
        var grp = el('optgroup', { label: FAMILY_LABELS[fam] || fam });
        byFamily[fam].forEach(function (t) {
          grp.appendChild(
            el('option', { value: t.id, text: (t.name || t.id) + ' (' + t.id + ')' })
          );
        });
        tplSelect.appendChild(grp);
      });
      if (!tplSelect.querySelector('option[value="' + draftTemplateId + '"]')) {
        tplSelect.appendChild(el('option', { value: draftTemplateId, text: draftTemplateId }));
      }
      tplSelect.value = draftTemplateId;
    }

    // --- Calcul du draft chartEntry + validation + alertes cognitives -----------------------
    function buildDraftFormattedData() {
      if (activeTab === 'json') {
        var raw = (gridState.rawJson || '').trim();
        if (!raw) return {};
        return JSON.parse(raw);
      }
      return parse.gridToChart(origChart, gridState);
    }

    function buildDraftChartEntry() {
      var formattedData = buildDraftFormattedData();
      var nextSpec = deepClone(origChart.spec || {});
      nextSpec.targetTemplateId = draftTemplateId;
      nextSpec.formattedData = formattedData;
      var parsedMax = draftValueAxisMax !== '' ? Number(draftValueAxisMax) : null;
      return {
        templateId: draftTemplateId,
        spec: nextSpec,
        polarity: draftPolarity,
        focus: draftFocus.trim() || null,
        showDataLabels: draftDataLabels,
        footnote: draftFootnote.trim() || null,
        valueAxisMax:
          parsedMax !== null && Number.isFinite(parsedMax) && parsedMax > 0 ? parsedMax : null
      };
    }

    function isNumericCell(r, c) {
      if (r === 0) return false;
      if (gridState.mode === 'xy') {
        var meta = gridState.meta || {};
        var firstNum = (meta.multiSeries ? 1 : 0) + (meta.hasLabel ? 1 : 0);
        return c >= firstNum;
      }
      if (gridState.mode === 'table') {
        var kind = (gridState.meta && gridState.meta.kind) || 'categorical';
        if (kind === 'categorical' || kind === 'heatmap-table') return c >= 1;
      }
      return false;
    }

    function findGridErrors() {
      if (activeTab === 'json') {
        return jsonError ? [jsonError] : [];
      }
      if (gridState.mode === 'kpi') {
        var v = gridState.kpi && gridState.kpi.value;
        if (v !== '' && v !== null && v !== undefined && parse.parseNumber(v) === null) {
          return ['La valeur principale KPI doit être numérique.'];
        }
        return [];
      }
      var invalidCount = 0;
      for (var r = 0; r < gridState.rows.length; r += 1) {
        var row = gridState.rows[r] || [];
        for (var c = 0; c < gridState.headers.length; c += 1) {
          if (isNumericCell(r + 1, c) && !parse.isEmpty(row[c]) && !parse.parseNumber(row[c])) {
            invalidCount += 1;
          }
        }
      }
      if (invalidCount > 0) {
        return [
          invalidCount === 1
            ? '1 cellule numérique n’est pas reconnue comme un nombre.'
            : invalidCount + ' cellules numériques ne sont pas reconnues comme des nombres.'
        ];
      }
      return [];
    }

    function renderAlerts() {
      alertsBox.replaceChildren();
      var errors = findGridErrors();
      applyBtn.disabled = errors.length > 0;

      errors.forEach(function (msg) {
        alertsBox.appendChild(
          el('div', { class: 'kc-alert kc-alert--error' }, [
            el('span', { text: 'Erreur : ' + msg })
          ])
        );
      });

      var rowCount = gridState.rows ? gridState.rows.length : 0;
      var seriesCount = gridState.headers ? Math.max(0, gridState.headers.length - 1) : 0;

      if (draftTemplateId === 'bar-chart-vertical' && rowCount > 7) {
        var switchBtn = el('button', {
          type: 'button',
          class: 'kc-btn kc-btn--sm',
          text: 'Basculer en barres horizontales'
        });
        switchBtn.addEventListener('click', function () {
          switchTemplate('bar-chart-horizontal');
        });
        alertsBox.appendChild(
          el('div', { class: 'kc-alert kc-alert--warn' }, [
            el('span', {
              text:
                'Charge cognitive : ' +
                rowCount +
                ' catégories dépassent la limite de 7 pour les barres verticales.'
            }),
            switchBtn
          ])
        );
      }

      if (
        (draftTemplateId === 'multi-line-chart' || draftTemplateId === 'line-chart') &&
        seriesCount > 5
      ) {
        alertsBox.appendChild(
          el('div', { class: 'kc-alert kc-alert--warn' }, [
            el('span', {
              text:
                'Charge cognitive : ' +
                seriesCount +
                ' courbes dépassent la limite recommandée de 5 séries.'
            })
          ])
        );
      }

      if (draftDataLabels === true && rowCount > 12) {
        alertsBox.appendChild(
          el('div', { class: 'kc-alert kc-alert--warn' }, [
            el('span', {
              text: 'Lisibilité : évitez les étiquettes permanentes au-delà de 12 catégories.'
            })
          ])
        );
      }

      if (unitHint) {
        alertsBox.appendChild(
          el('div', { class: 'kc-alert' }, [
            el('span', { text: 'Unité commune détectée au collage : ' + unitHint })
          ])
        );
      }
    }

    function schedulePreview() {
      if (previewTimer) clearTimeout(previewTimer);
      previewTimer = setTimeout(renderPreviewNow, 80);
    }

    function renderPreviewNow() {
      previewTimer = null;
      renderAlerts();
      if (findGridErrors().length > 0) return;
      try {
        var draftChart = buildDraftChartEntry();
        var currentState = store.getState();
        var activeStyleMeta =
          (stylesCatalog.styles && stylesCatalog.styles[currentState.style]) || null;
        if (
          window.KitChartsDeckRender &&
          typeof window.KitChartsDeckRender.renderChartPreview === 'function'
        ) {
          window.KitChartsDeckRender.renderChartPreview(
            previewStage,
            draftChart,
            currentState.theme,
            activeStyleMeta,
            catalog
          );
        } else {
          previewStage.replaceChildren(
            el('p', {
              class: 'kc-sheet-status',
              text: 'Aperçu prêt (' + draftChart.templateId + ').'
            })
          );
        }
      } catch (err) {
        previewStage.replaceChildren(
          el('p', {
            class: 'kc-sheet-status',
            text: 'Aperçu indisponible : ' + (err && err.message ? err.message : String(err))
          })
        );
      }
    }

    // --- Rendu du tableur (mode 'table' | 'xy') ---------------------------------------------
    var gridTableEl = null;
    var sheetToolbarBtns = null;

    function syncSheetToolbarState() {
      if (!sheetToolbarBtns) return;
      var sel = getSelectionBounds();
      sheetToolbarBtns.delRowBtn.disabled = !(gridState.rows.length > 1 && sel.r1 >= 1);
      sheetToolbarBtns.upRowBtn.disabled = cursor.r <= 1;
      sheetToolbarBtns.downRowBtn.disabled = cursor.r < 1 || cursor.r >= gridState.rows.length;
      sheetToolbarBtns.delColBtn.disabled = !(gridState.headers.length > 2 && sel.c1 >= 1);
      sheetToolbarBtns.leftColBtn.disabled = cursor.c <= 1;
      sheetToolbarBtns.rightColBtn.disabled =
        cursor.c < 1 || cursor.c >= gridState.headers.length - 1;
    }

    function totalRows() {
      return 1 + gridState.rows.length; // 0 = headers, 1..N = rows
    }

    function totalCols() {
      return Math.max(1, gridState.headers.length);
    }

    function getCellValue(r, c) {
      if (r === 0) return gridState.headers[c] !== undefined ? String(gridState.headers[c]) : '';
      var row = gridState.rows[r - 1];
      return row && row[c] !== undefined ? String(row[c]) : '';
    }

    function setCellValue(r, c, val) {
      var str = String(val === null || val === undefined ? '' : val);
      if (r === 0) {
        gridState.headers[c] = str;
      } else {
        if (!gridState.rows[r - 1]) gridState.rows[r - 1] = [];
        gridState.rows[r - 1][c] = str;
      }
    }

    function getSelectionBounds() {
      return {
        r0: Math.min(anchor.r, cursor.r),
        r1: Math.max(anchor.r, cursor.r),
        c0: Math.min(anchor.c, cursor.c),
        c1: Math.max(anchor.c, cursor.c)
      };
    }

    function clampPos(r, c) {
      return {
        r: Math.max(0, Math.min(totalRows() - 1, r)),
        c: Math.max(0, Math.min(totalCols() - 1, c))
      };
    }

    function paintGridSelection() {
      if (!gridTableEl) return;
      var sel = getSelectionBounds();
      var multi = sel.r0 !== sel.r1 || sel.c0 !== sel.c1;
      var cells = gridTableEl.querySelectorAll('[data-r][data-c]');
      for (var i = 0; i < cells.length; i += 1) {
        var cell = cells[i];
        var r = Number(cell.getAttribute('data-r'));
        var c = Number(cell.getAttribute('data-c'));
        var inside = r >= sel.r0 && r <= sel.r1 && c >= sel.c0 && c <= sel.c1;
        cell.setAttribute('data-selected', inside && multi ? 'true' : 'false');
        cell.setAttribute('data-active', r === cursor.r && c === cursor.c ? 'true' : 'false');
        cell.setAttribute('aria-selected', inside ? 'true' : 'false');
      }
      var activeCell = gridTableEl.querySelector(
        '[data-r="' + cursor.r + '"][data-c="' + cursor.c + '"]'
      );
      if (activeCell) {
        gridTableEl.setAttribute('aria-activedescendant', activeCell.id);
        if (typeof activeCell.scrollIntoView === 'function') {
          activeCell.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
      }
      syncSheetToolbarState();
    }

    function selectCell(r, c, extend) {
      var clamped = clampPos(r, c);
      cursor = clamped;
      if (!extend) anchor = { r: clamped.r, c: clamped.c };
      paintGridSelection();
    }

    function commitCellEdit() {
      if (!editing || !gridTableEl) return;
      var input = gridTableEl.querySelector('.kc-sheet-cell-input');
      var val = input ? input.value : editing.original;
      var r = editing.r;
      var c = editing.c;
      editing = null;
      setCellValue(r, c, val);
      refreshSingleCell(r, c);
      syncRawJsonFromGrid();
      schedulePreview();
    }

    function cancelCellEdit() {
      if (!editing || !gridTableEl) return;
      var r = editing.r;
      var c = editing.c;
      var orig = editing.original;
      editing = null;
      setCellValue(r, c, orig);
      refreshSingleCell(r, c);
      gridTableEl.focus();
    }

    function startCellEdit(r, c, replaceWith) {
      if (!gridTableEl) return;
      if (editing) commitCellEdit();
      selectCell(r, c, false);
      var cell = gridTableEl.querySelector('[data-r="' + r + '"][data-c="' + c + '"]');
      if (!cell) return;
      var original = getCellValue(r, c);
      editing = { r: r, c: c, original: original };
      var input = el('input', {
        type: 'text',
        class: 'kc-sheet-cell-input',
        value: replaceWith !== undefined ? replaceWith : original,
        'aria-label': cell.getAttribute('aria-label') || 'Cellule'
      });
      cell.replaceChildren(input);
      input.focus();
      if (replaceWith === undefined) {
        input.setSelectionRange(input.value.length, input.value.length);
      }
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          commitCellEdit();
          selectCell(r + 1, c, false);
          gridTableEl.focus();
        } else if (e.key === 'Tab') {
          e.preventDefault();
          e.stopPropagation();
          commitCellEdit();
          selectCell(r, c + (e.shiftKey ? -1 : 1), false);
          gridTableEl.focus();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          cancelCellEdit();
        }
      });
      input.addEventListener('blur', function () {
        if (editing && editing.r === r && editing.c === c) {
          commitCellEdit();
        }
      });
    }

    function refreshSingleCell(r, c) {
      if (!gridTableEl) return;
      var cell = gridTableEl.querySelector('[data-r="' + r + '"][data-c="' + c + '"]');
      if (!cell) return;
      var text = getCellValue(r, c);
      cell.textContent = text;
      var invalid = isNumericCell(r, c) && !parse.isEmpty(text) && !parse.parseNumber(text);
      if (invalid) cell.setAttribute('aria-invalid', 'true');
      else cell.removeAttribute('aria-invalid');
    }

    function syncRawJsonFromGrid() {
      try {
        var built = parse.gridToChart(origChart, gridState);
        gridState.rawJson = JSON.stringify(built, null, 2);
        jsonError = '';
      } catch (e) {
        // ignore until valid
      }
    }

    function ensureGridDimensions(minRows, minCols) {
      while (gridState.headers.length < minCols) {
        var idx = gridState.headers.length;
        gridState.headers.push('Série ' + idx);
        gridState.rows.forEach(function (row) {
          while (row.length < gridState.headers.length) row.push('');
        });
      }
      while (gridState.rows.length < minRows) {
        var newRow = [];
        for (var i = 0; i < gridState.headers.length; i += 1) newRow.push('');
        gridState.rows.push(newRow);
      }
    }

    function copySelectionToTSV() {
      var sel = getSelectionBounds();
      var matrix = [];
      for (var r = sel.r0; r <= sel.r1; r += 1) {
        var line = [];
        for (var c = sel.c0; c <= sel.c1; c += 1) {
          line.push(getCellValue(r, c));
        }
        matrix.push(line);
      }
      return parse.toTSV(matrix);
    }

    function handlePasteText(rawText) {
      var block = parse.parseTSV(rawText);
      if (!block.length) return;
      var maxWidth = 0;
      for (var i = 0; i < block.length; i += 1) {
        if (block[i].length > maxWidth) maxWidth = block[i].length;
      }
      if (!maxWidth) return;

      var startR = cursor.r;
      var startC = cursor.c;

      // Si on colle un bloc avec en-têtes détectés directement sur (1, 0) ou (0, 0)
      var detected = parse.detectHeaders(block);
      if (startR === 1 && startC === 0 && detected.headerRow) {
        startR = 0;
      }

      var neededDataRows = Math.max(gridState.rows.length, startR + block.length - 1);
      var neededCols = Math.max(gridState.headers.length, startC + maxWidth);
      ensureGridDimensions(neededDataRows, neededCols);

      var numericCells = [];
      for (var r = 0; r < block.length; r += 1) {
        for (var c = 0; c < block[r].length; c += 1) {
          var tr = startR + r;
          var tc = startC + c;
          var cellText = block[r][c];
          setCellValue(tr, tc, cellText);
          if (isNumericCell(tr, tc)) numericCells.push(cellText);
        }
      }

      unitHint = parse.detectUnit(numericCells);
      anchor = { r: startR, c: startC };
      cursor = clampPos(startR + block.length - 1, startC + maxWidth - 1);
      syncRawJsonFromGrid();
      renderLeftPane();
      schedulePreview();
      statusEl.textContent = block.length + ' ligne(s) × ' + maxWidth + ' colonne(s) collée(s).';
    }

    function renderSpreadsheetPane() {
      leftContent.replaceChildren();
      var sel = getSelectionBounds();
      var canDelRow = gridState.rows.length > 1 && sel.r1 >= 1;
      var canDelCol = gridState.headers.length > 2 && sel.c1 >= 1;

      var addRowBtn = el('button', { type: 'button', class: 'kc-btn kc-btn--sm', text: '+ Ligne' });
      var delRowBtn = el('button', {
        type: 'button',
        class: 'kc-btn kc-btn--sm',
        disabled: !canDelRow,
        text: 'Suppr. ligne'
      });
      var upRowBtn = el('button', {
        type: 'button',
        class: 'kc-btn kc-btn--sm',
        title: 'Monter la ligne',
        disabled: cursor.r <= 1,
        text: '↑'
      });
      var downRowBtn = el('button', {
        type: 'button',
        class: 'kc-btn kc-btn--sm',
        title: 'Descendre la ligne',
        disabled: cursor.r < 1 || cursor.r >= gridState.rows.length,
        text: '↓'
      });
      var addColBtn = el('button', {
        type: 'button',
        class: 'kc-btn kc-btn--sm',
        text: '+ Colonne'
      });
      var delColBtn = el('button', {
        type: 'button',
        class: 'kc-btn kc-btn--sm',
        disabled: !canDelCol,
        text: 'Suppr. col.'
      });
      var leftColBtn = el('button', {
        type: 'button',
        class: 'kc-btn kc-btn--sm',
        title: 'Déplacer la colonne à gauche',
        disabled: cursor.c <= 1,
        text: '←'
      });
      var rightColBtn = el('button', {
        type: 'button',
        class: 'kc-btn kc-btn--sm',
        title: 'Déplacer la colonne à droite',
        disabled: cursor.c < 1 || cursor.c >= gridState.headers.length - 1,
        text: '→'
      });
      var copyTsvBtn = el('button', {
        type: 'button',
        class: 'kc-btn kc-btn--sm',
        text: 'Copier TSV'
      });
      sheetToolbarBtns = {
        delRowBtn: delRowBtn,
        upRowBtn: upRowBtn,
        downRowBtn: downRowBtn,
        delColBtn: delColBtn,
        leftColBtn: leftColBtn,
        rightColBtn: rightColBtn
      };

      addRowBtn.addEventListener('click', function () {
        commitCellEdit();
        var at = Math.max(0, cursor.r);
        var blank = gridState.headers.map(function (_, i) {
          return i === 0 ? 'Nouveau ' + (gridState.rows.length + 1) : '0';
        });
        gridState.rows.splice(at, 0, blank);
        cursor = anchor = { r: at + 1, c: 0 };
        syncRawJsonFromGrid();
        renderLeftPane();
        schedulePreview();
        if (gridTableEl) gridTableEl.focus();
      });

      delRowBtn.addEventListener('click', function () {
        commitCellEdit();
        var s = getSelectionBounds();
        var from = Math.max(1, s.r0);
        var count = Math.min(gridState.rows.length - 1, s.r1 - from + 1);
        if (count < 1) return;
        gridState.rows.splice(from - 1, count);
        cursor = anchor = clampPos(from, cursor.c);
        syncRawJsonFromGrid();
        renderLeftPane();
        schedulePreview();
        if (gridTableEl) gridTableEl.focus();
      });

      upRowBtn.addEventListener('click', function () {
        commitCellEdit();
        if (cursor.r <= 1) return;
        var idx = cursor.r - 1;
        var tmp = gridState.rows[idx - 1];
        gridState.rows[idx - 1] = gridState.rows[idx];
        gridState.rows[idx] = tmp;
        cursor = anchor = { r: cursor.r - 1, c: cursor.c };
        syncRawJsonFromGrid();
        renderLeftPane();
        schedulePreview();
      });

      downRowBtn.addEventListener('click', function () {
        commitCellEdit();
        if (cursor.r < 1 || cursor.r >= gridState.rows.length) return;
        var idx = cursor.r - 1;
        var tmp = gridState.rows[idx + 1];
        gridState.rows[idx + 1] = gridState.rows[idx];
        gridState.rows[idx] = tmp;
        cursor = anchor = { r: cursor.r + 1, c: cursor.c };
        syncRawJsonFromGrid();
        renderLeftPane();
        schedulePreview();
      });

      addColBtn.addEventListener('click', function () {
        commitCellEdit();
        var at = Math.max(1, cursor.c + 1);
        gridState.headers.splice(at, 0, 'Série ' + gridState.headers.length);
        gridState.rows.forEach(function (row) {
          row.splice(at, 0, '0');
        });
        cursor = anchor = { r: Math.max(1, cursor.r), c: at };
        syncRawJsonFromGrid();
        renderLeftPane();
        schedulePreview();
      });

      delColBtn.addEventListener('click', function () {
        commitCellEdit();
        var s = getSelectionBounds();
        var from = Math.max(1, s.c0);
        var maxRemovable = gridState.headers.length - 2;
        var count = Math.min(maxRemovable, s.c1 - from + 1);
        if (count < 1) return;
        gridState.headers.splice(from, count);
        gridState.rows.forEach(function (row) {
          row.splice(from, count);
        });
        cursor = anchor = clampPos(cursor.r, from);
        syncRawJsonFromGrid();
        renderLeftPane();
        schedulePreview();
      });

      leftColBtn.addEventListener('click', function () {
        commitCellEdit();
        if (cursor.c <= 1) return;
        var c = cursor.c;
        var tmpH = gridState.headers[c - 1];
        gridState.headers[c - 1] = gridState.headers[c];
        gridState.headers[c] = tmpH;
        gridState.rows.forEach(function (row) {
          var t = row[c - 1];
          row[c - 1] = row[c];
          row[c] = t;
        });
        cursor = anchor = { r: cursor.r, c: c - 1 };
        syncRawJsonFromGrid();
        renderLeftPane();
        schedulePreview();
      });

      rightColBtn.addEventListener('click', function () {
        commitCellEdit();
        if (cursor.c < 1 || cursor.c >= gridState.headers.length - 1) return;
        var c = cursor.c;
        var tmpH = gridState.headers[c + 1];
        gridState.headers[c + 1] = gridState.headers[c];
        gridState.headers[c] = tmpH;
        gridState.rows.forEach(function (row) {
          var t = row[c + 1];
          row[c + 1] = row[c];
          row[c] = t;
        });
        cursor = anchor = { r: cursor.r, c: c + 1 };
        syncRawJsonFromGrid();
        renderLeftPane();
        schedulePreview();
      });

      copyTsvBtn.addEventListener('click', function () {
        commitCellEdit();
        var fullMatrix = [gridState.headers.slice()].concat(
          gridState.rows.map(function (r) {
            return r.slice();
          })
        );
        var tsv = parse.toTSV(fullMatrix);
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(tsv).then(
            function () {
              statusEl.textContent = 'Tableau copié en TSV (format Excel / Google Sheets).';
              announceLive('Tableau copié en TSV.');
            },
            function () {
              statusEl.textContent = 'Sélectionnez les cellules puis utilisez Ctrl+C.';
            }
          );
        }
      });

      var toolbar = el('div', { class: 'kc-sheet-toolbar' }, [
        addRowBtn,
        delRowBtn,
        upRowBtn,
        downRowBtn,
        addColBtn,
        delColBtn,
        leftColBtn,
        rightColBtn,
        copyTsvBtn
      ]);

      // Grille HTML sémantique
      var table = el('table', {
        class: 'kc-sheet-grid',
        role: 'grid',
        tabindex: '0',
        'aria-label': 'Tableur de données (navigation flèches, copier-coller Excel/Sheets)'
      });
      gridTableEl = table;

      var headRow = el('tr', {}, [el('th', { class: 'kc-sheet-rowhead', text: '#' })]);
      gridState.headers.forEach(function (h, c) {
        headRow.appendChild(
          el('th', {
            id: 'kc-sheet-cell-0-' + c,
            role: 'columnheader',
            scope: 'col',
            'data-r': '0',
            'data-c': String(c),
            'aria-label': 'En-tête colonne ' + (c + 1),
            text: h
          })
        );
      });
      table.appendChild(el('thead', {}, [headRow]));

      var tbody = el('tbody');
      gridState.rows.forEach(function (row, rIdx) {
        var r = rIdx + 1;
        var tr = el('tr', {}, [
          el('th', { class: 'kc-sheet-rowhead', scope: 'row', text: String(r) })
        ]);
        for (var c = 0; c < gridState.headers.length; c += 1) {
          var text = row && row[c] !== undefined ? String(row[c]) : '';
          var num = isNumericCell(r, c);
          var invalid = num && !parse.isEmpty(text) && !parse.parseNumber(text);
          tr.appendChild(
            el(c === 0 ? 'th' : 'td', {
              id: 'kc-sheet-cell-' + r + '-' + c,
              role: c === 0 ? 'rowheader' : 'gridcell',
              scope: c === 0 ? 'row' : false,
              'data-r': String(r),
              'data-c': String(c),
              'data-numeric': num ? 'true' : false,
              'aria-invalid': invalid ? 'true' : false,
              'aria-label': (gridState.headers[c] || 'Colonne ' + (c + 1)) + ', ligne ' + r,
              text: text
            })
          );
        }
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);

      table.addEventListener('mousedown', function (e) {
        var cell = e.target && e.target.closest ? e.target.closest('[data-r][data-c]') : null;
        if (!cell) return;
        if (editing && cell.querySelector('.kc-sheet-cell-input')) return;
        commitCellEdit();
        var r = Number(cell.getAttribute('data-r'));
        var c = Number(cell.getAttribute('data-c'));
        selectCell(r, c, e.shiftKey);
        dragging = true;
        table.focus();
      });

      table.addEventListener('mouseover', function (e) {
        if (!dragging) return;
        var cell = e.target && e.target.closest ? e.target.closest('[data-r][data-c]') : null;
        if (!cell) return;
        selectCell(Number(cell.getAttribute('data-r')), Number(cell.getAttribute('data-c')), true);
      });

      table.addEventListener('dblclick', function (e) {
        var cell = e.target && e.target.closest ? e.target.closest('[data-r][data-c]') : null;
        if (!cell) return;
        startCellEdit(Number(cell.getAttribute('data-r')), Number(cell.getAttribute('data-c')));
      });

      table.addEventListener('keydown', function (e) {
        if (editing) return;
        var key = e.key;
        var ctrl = e.ctrlKey || e.metaKey;

        if (ctrl && (key === 'a' || key === 'A')) {
          e.preventDefault();
          anchor = { r: 0, c: 0 };
          cursor = { r: totalRows() - 1, c: totalCols() - 1 };
          paintGridSelection();
          return;
        }
        if (key === 'ArrowUp') {
          e.preventDefault();
          selectCell(cursor.r - 1, cursor.c, e.shiftKey);
        } else if (key === 'ArrowDown') {
          e.preventDefault();
          selectCell(cursor.r + 1, cursor.c, e.shiftKey);
        } else if (key === 'ArrowLeft') {
          e.preventDefault();
          selectCell(cursor.r, cursor.c - 1, e.shiftKey);
        } else if (key === 'ArrowRight') {
          e.preventDefault();
          selectCell(cursor.r, cursor.c + 1, e.shiftKey);
        } else if (key === 'Tab') {
          e.preventDefault();
          var nextC = cursor.c + (e.shiftKey ? -1 : 1);
          var nextR = cursor.r;
          if (nextC >= totalCols()) {
            nextC = 0;
            nextR = Math.min(totalRows() - 1, nextR + 1);
          } else if (nextC < 0) {
            nextC = totalCols() - 1;
            nextR = Math.max(0, nextR - 1);
          }
          selectCell(nextR, nextC, false);
        } else if (key === 'Home') {
          e.preventDefault();
          selectCell(ctrl ? 0 : cursor.r, 0, e.shiftKey);
        } else if (key === 'End') {
          e.preventDefault();
          selectCell(ctrl ? totalRows() - 1 : cursor.r, totalCols() - 1, e.shiftKey);
        } else if (key === 'Enter' || key === 'F2') {
          e.preventDefault();
          startCellEdit(cursor.r, cursor.c);
        } else if (key === 'Delete' || key === 'Backspace') {
          e.preventDefault();
          var s = getSelectionBounds();
          for (var rr = s.r0; rr <= s.r1; rr += 1) {
            for (var cc = s.c0; cc <= s.c1; cc += 1) {
              if (rr === 0 && cc === 0) continue;
              setCellValue(rr, cc, '');
              refreshSingleCell(rr, cc);
            }
          }
          syncRawJsonFromGrid();
          schedulePreview();
        } else if (!ctrl && !e.altKey && key.length === 1) {
          e.preventDefault();
          startCellEdit(cursor.r, cursor.c, key);
        }
      });

      var hint = el('p', {
        class: 'kc-sheet-status',
        text: 'Astuce : copiez-collez directement depuis Excel ou Google Sheets (Ctrl+V / Ctrl+C).'
      });

      leftContent.appendChild(toolbar);
      leftContent.appendChild(el('div', { class: 'kc-sheet-grid-wrap' }, [table]));
      leftContent.appendChild(hint);
      paintGridSelection();
    }

    // --- Rendu du formulaire KPI (00-kpi-card) ----------------------------------------------
    function renderKpiPane() {
      leftContent.replaceChildren();
      var kpi = gridState.kpi || (gridState.kpi = { title: '', value: 0, unit: '' });
      var form = el('div', { class: 'kc-sheet-kpi-form' });

      function fieldText(label, prop, placeholder) {
        var inp = el('input', {
          type: 'text',
          value: kpi[prop] !== undefined && kpi[prop] !== null ? String(kpi[prop]) : '',
          placeholder: placeholder || ''
        });
        inp.addEventListener('input', function () {
          kpi[prop] = inp.value;
          syncRawJsonFromGrid();
          schedulePreview();
        });
        return el('label', { class: 'kc-field' }, [el('span', { text: label }), inp]);
      }

      function fieldNum(label, prop, placeholder) {
        var val = kpi[prop];
        var inp = el('input', {
          type: 'text',
          value:
            val !== undefined && val !== null
              ? typeof val === 'number'
                ? parse.formatFrenchNumber(val)
                : String(val)
              : '',
          placeholder: placeholder || ''
        });
        inp.addEventListener('input', function () {
          var trimmed = inp.value.trim();
          if (!trimmed) {
            kpi[prop] = prop === 'value' ? '' : undefined;
          } else {
            var p = parse.parseNumber(trimmed);
            kpi[prop] = p ? p.value : trimmed;
          }
          syncRawJsonFromGrid();
          schedulePreview();
        });
        return el('label', { class: 'kc-field' }, [el('span', { text: label }), inp]);
      }

      var metricSelect = el('select', { 'aria-label': 'Nature de l’indicateur' }, [
        el('option', { value: 'gain', text: 'Gain (hausse = positif)' }),
        el('option', { value: 'cost', text: 'Coût / risque (baisse = positif)' })
      ]);
      metricSelect.value = kpi.metricType === 'cost' ? 'cost' : 'gain';
      metricSelect.addEventListener('change', function () {
        kpi.metricType = metricSelect.value;
        syncRawJsonFromGrid();
        schedulePreview();
      });

      form.appendChild(fieldText('Libellé de l’indicateur', 'title', 'Ex. Chiffre d’affaires'));
      form.appendChild(
        el('div', { class: 'kc-field-row' }, [
          fieldNum('Valeur principale', 'value', '142 850'),
          fieldText('Unité', 'unit', '€, %, ms, k€…')
        ])
      );
      form.appendChild(
        el('div', { class: 'kc-field-row' }, [
          fieldNum('Écart / Delta', 'delta', '+14,2'),
          fieldText('Libellé du delta', 'deltaLabel', 'vs N-1')
        ])
      );
      form.appendChild(
        el('div', { class: 'kc-field-row' }, [
          fieldNum('Cible (target)', 'target', '500 000'),
          fieldNum('Référence (benchmark)', 'benchmark', '125 000')
        ])
      );
      form.appendChild(
        el('label', { class: 'kc-field' }, [el('span', { text: 'Sens métier' }), metricSelect])
      );

      // Historique (sparkline / kpi-standard)
      if (Array.isArray(kpi.history) || draftTemplateId === 'kpi-sparkline') {
        var histInput = el('input', {
          type: 'text',
          value: Array.isArray(kpi.history)
            ? kpi.history.map(parse.formatFrenchNumber).join(' ; ')
            : '',
          placeholder: '110 ; 118 ; 125 ; 142'
        });
        histInput.addEventListener('input', function () {
          var nums = histInput.value
            .split(/[;\t]+/)
            .map(function (s) {
              return parse.parseNumber(s);
            })
            .filter(Boolean)
            .map(function (p) {
              return p.value;
            });
          if (nums.length) kpi.history = nums;
          else delete kpi.history;
          syncRawJsonFromGrid();
          schedulePreview();
        });
        form.appendChild(
          el('label', { class: 'kc-field' }, [
            el('span', { text: 'Historique (séparé par « ; »)' }),
            histInput
          ])
        );
      }

      // Seuils bullet
      if (Array.isArray(kpi.ranges) || draftTemplateId === 'kpi-bullet') {
        var rangesInput = el('input', {
          type: 'text',
          value: Array.isArray(kpi.ranges)
            ? kpi.ranges.map(parse.formatFrenchNumber).join(' ; ')
            : '',
          placeholder: '300 000 ; 425 000 ; 550 000'
        });
        rangesInput.addEventListener('input', function () {
          var nums = rangesInput.value
            .split(/[;\t]+/)
            .map(function (s) {
              return parse.parseNumber(s);
            })
            .filter(Boolean)
            .map(function (p) {
              return p.value;
            });
          if (nums.length) kpi.ranges = nums;
          syncRawJsonFromGrid();
          schedulePreview();
        });
        form.appendChild(
          el('label', { class: 'kc-field' }, [
            el('span', { text: 'Paliers bullet [bas ; moyen ; haut]' }),
            rangesInput
          ])
        );
      }

      form.appendChild(fieldText('Note de bas de carte', 'footnote', 'Source ou période…'));
      form.appendChild(
        el('p', {
          class: 'kc-sheet-status',
          text: 'Pour éditer des structures détaillées (segments, facteurs, seuils avancés), utilisez l’onglet « JSON brut ».'
        })
      );
      leftContent.appendChild(form);
    }

    // --- Rendu de l'onglet JSON brut (100 % des 73 templates) -------------------------------
    function renderJsonPane() {
      leftContent.replaceChildren();
      var formatBtn = el('button', {
        type: 'button',
        class: 'kc-btn kc-btn--sm',
        text: 'Formater le JSON'
      });
      var loadDefaultBtn = el('button', {
        type: 'button',
        class: 'kc-btn kc-btn--sm',
        text: 'Données d’exemple du template'
      });
      var area = el('textarea', {
        class: 'kc-sheet-json',
        spellcheck: 'false',
        'aria-label': 'Données JSON du graphique'
      });
      area.value = gridState.rawJson || '{}';

      area.addEventListener('input', function () {
        gridState.rawJson = area.value;
        try {
          JSON.parse(area.value);
          jsonError = '';
          area.setCustomValidity('');
        } catch (err) {
          jsonError = 'JSON invalide : ' + (err && err.message ? err.message : 'syntaxe');
          area.setCustomValidity(jsonError);
        }
        schedulePreview();
      });

      formatBtn.addEventListener('click', function () {
        try {
          var parsed = JSON.parse(area.value);
          area.value = JSON.stringify(parsed, null, 2);
          gridState.rawJson = area.value;
          jsonError = '';
          area.setCustomValidity('');
          schedulePreview();
        } catch (err) {
          jsonError = 'JSON invalide : ' + (err && err.message ? err.message : 'syntaxe');
          renderAlerts();
        }
      });

      loadDefaultBtn.addEventListener('click', function () {
        var mod = window.KitCharts && window.KitCharts[draftTemplateId];
        if (mod && mod.DEFAULT_DATA) {
          area.value = JSON.stringify(mod.DEFAULT_DATA, null, 2);
          gridState.rawJson = area.value;
          jsonError = '';
          area.setCustomValidity('');
          schedulePreview();
        }
      });

      leftContent.appendChild(
        el('div', { class: 'kc-sheet-toolbar' }, [formatBtn, loadDefaultBtn])
      );
      leftContent.appendChild(area);
    }

    function renderLeftPane() {
      gridTableEl = null;
      var hasVisual = gridState.mode !== 'json';
      tabVisualBtn.textContent = gridState.mode === 'kpi' ? 'Formulaire KPI' : 'Tableur';
      tabVisualBtn.disabled = !hasVisual;
      tabVisualBtn.setAttribute('aria-pressed', String(activeTab === 'visual'));
      tabJsonBtn.setAttribute('aria-pressed', String(activeTab === 'json'));

      if (activeTab === 'json' || !hasVisual) {
        activeTab = 'json';
        tabVisualBtn.setAttribute('aria-pressed', 'false');
        tabJsonBtn.setAttribute('aria-pressed', 'true');
        renderJsonPane();
      } else if (gridState.mode === 'kpi') {
        renderKpiPane();
      } else {
        renderSpreadsheetPane();
      }
    }

    function switchTemplate(newId) {
      commitCellEdit();
      if (!newId || newId === draftTemplateId) return;
      var prevMeta = findTemplateMeta(draftTemplateId);
      var nextMeta = findTemplateMeta(newId);
      var currentData;
      try {
        currentData = buildDraftFormattedData();
      } catch (e) {
        currentData = null;
      }

      draftTemplateId = newId;
      tplSelect.value = newId;

      var prevFamily = prevMeta ? prevMeta.family : '';
      var nextFamily = nextMeta ? nextMeta.family : '';
      var sameFamily = prevFamily && prevFamily === nextFamily;
      var nextEntry = {
        templateId: newId,
        spec: { targetTemplateId: newId, formattedData: sameFamily ? currentData : null }
      };

      // Conserver les données catégorielles lors d'un passage entre familles compatibles (ex: comparaison <-> évolution <-> composition)
      var compatCat = {
        '01-comparaison': true,
        '02-composition-part-to-whole': true,
        '05-evolution-temporelle': true
      };
      if (
        !sameFamily &&
        compatCat[prevFamily] &&
        compatCat[nextFamily] &&
        currentData &&
        Array.isArray(currentData.labels) &&
        Array.isArray(currentData.datasets)
      ) {
        nextEntry.spec.formattedData = currentData;
      }

      gridState = parse.chartToGrid(nextEntry, nextMeta);
      activeTab = gridState.mode === 'json' ? 'json' : 'visual';
      jsonError = '';
      cursor = anchor = { r: 0, c: 0 };
      renderLeftPane();
      renderPreviewNow();
    }

    // --- Événements globaux de la modale ----------------------------------------------------
    tabVisualBtn.addEventListener('click', function () {
      if (activeTab === 'visual') return;
      try {
        var parsed = JSON.parse(gridState.rawJson || '{}');
        gridState = parse.chartToGrid(
          {
            templateId: draftTemplateId,
            spec: { targetTemplateId: draftTemplateId, formattedData: parsed }
          },
          findTemplateMeta(draftTemplateId)
        );
        jsonError = '';
        activeTab = gridState.mode === 'json' ? 'json' : 'visual';
        renderLeftPane();
        renderPreviewNow();
      } catch (err) {
        jsonError = 'Corrigez le JSON avant de revenir au tableur.';
        renderAlerts();
      }
    });

    tabJsonBtn.addEventListener('click', function () {
      if (activeTab === 'json') return;
      commitCellEdit();
      syncRawJsonFromGrid();
      activeTab = 'json';
      renderLeftPane();
    });

    tplSearchInput.addEventListener('input', function () {
      populateTemplateSelect(tplSearchInput.value);
    });
    tplSelect.addEventListener('change', function () {
      switchTemplate(tplSelect.value);
    });
    polaritySelect.addEventListener('change', function () {
      draftPolarity = polaritySelect.value;
      schedulePreview();
    });
    labelsSelect.addEventListener('change', function () {
      var v = labelsSelect.value;
      draftDataLabels = v === 'auto' ? null : v === 'true';
      schedulePreview();
    });
    focusInput.addEventListener('input', function () {
      draftFocus = focusInput.value;
      schedulePreview();
    });
    footnoteInput.addEventListener('input', function () {
      draftFootnote = footnoteInput.value;
      schedulePreview();
    });
    axisMaxInput.addEventListener('input', function () {
      draftValueAxisMax = axisMaxInput.value;
      schedulePreview();
    });

    // Copier / Couper / Coller dans le tableur
    dialog.addEventListener('copy', function (e) {
      if (activeTab !== 'visual' || gridState.mode === 'kpi' || editing) return;
      if (!gridTableEl || document.activeElement !== gridTableEl) return;
      e.preventDefault();
      if (e.clipboardData) e.clipboardData.setData('text/plain', copySelectionToTSV());
    });

    dialog.addEventListener('cut', function (e) {
      if (activeTab !== 'visual' || gridState.mode === 'kpi' || editing) return;
      if (!gridTableEl || document.activeElement !== gridTableEl) return;
      e.preventDefault();
      if (e.clipboardData) e.clipboardData.setData('text/plain', copySelectionToTSV());
      var s = getSelectionBounds();
      for (var r = s.r0; r <= s.r1; r += 1) {
        for (var c = s.c0; c <= s.c1; c += 1) {
          if (r === 0 && c === 0) continue;
          setCellValue(r, c, '');
          refreshSingleCell(r, c);
        }
      }
      syncRawJsonFromGrid();
      schedulePreview();
    });

    dialog.addEventListener('paste', function (e) {
      if (activeTab !== 'visual' || gridState.mode === 'kpi' || editing) return;
      if (!gridTableEl || !leftContent.contains(document.activeElement)) return;
      var text = e.clipboardData ? e.clipboardData.getData('text/plain') : '';
      if (!text) return;
      e.preventDefault();
      handlePasteText(text);
    });

    function onDocMouseUp() {
      dragging = false;
    }
    document.addEventListener('mouseup', onDocMouseUp);

    function requestClose() {
      if (confirming) return;
      commitCellEdit();
      if (!isDirty()) {
        dialog.close('cancel');
        return;
      }
      confirming = true;
      confirmDiscard().then(function (discard) {
        confirming = false;
        if (discard) {
          dialog.close('cancel');
        } else if (gridTableEl) {
          gridTableEl.focus();
        }
      });
    }

    dialog.addEventListener('cancel', function (e) {
      e.preventDefault();
      if (editing) {
        cancelCellEdit();
        return;
      }
      requestClose();
    });

    attachBackdropDismiss(dialog, requestClose);
    closeBtn.addEventListener('click', requestClose);
    cancelBtn.addEventListener('click', requestClose);

    applyBtn.addEventListener('click', function () {
      commitCellEdit();
      if (findGridErrors().length > 0) return;
      var draftChart;
      try {
        draftChart = buildDraftChartEntry();
      } catch (err) {
        jsonError = err && err.message ? err.message : 'Données invalides.';
        renderAlerts();
        return;
      }
      store.commit(function (st) {
        var targetSlide = st.slides && st.slides[slideIndex];
        if (!targetSlide || !Array.isArray(targetSlide.charts)) return;
        targetSlide.charts[chartIndex] = draftChart;
      }, 'Modifier les données du graphique');

      initialKey = snapshotKey();
      dialog.close('apply');
      announceLive('Données du graphique appliquées.');
      onApplied();
    });

    dialog.addEventListener('close', function () {
      if (previewTimer) clearTimeout(previewTimer);
      document.removeEventListener('mouseup', onDocMouseUp);
      dialog.returnValue = '';
      if (activeDialog === dialog) activeDialog = null;
      dialog.remove();
    });

    populateTemplateSelect('');
    renderLeftPane();
    dialog.showModal();
    renderPreviewNow();
    if (gridTableEl) gridTableEl.focus();
  }

  function isOpen() {
    return Boolean(activeDialog && activeDialog.open);
  }

  window.KitChartsEditorSheet = {
    open: open,
    isOpen: isOpen
  };
})();
