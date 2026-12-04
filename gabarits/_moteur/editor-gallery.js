/**
 * @file editor-gallery.js
 * @description Modale Galerie des 12 gabarits Kit (7 Preuves + 5 Structure) et sélecteur
 * recherchable des 73 templates (groupés par les 10 familles) (`window.KitChartsEditorGallery`).
 */
(function () {
  'use strict';

  var PROOF_ORDER = [
    'graphique',
    'graphique-commentaire',
    'comparaison',
    'chiffre-cle',
    'rangee-kpi',
    'kpi-graphique',
    'tableau'
  ];

  var STRUCTURE_ORDER = ['couverture', 'resume', 'sommaire', 'intercalaire', 'conclusion'];

  var DEFAULT_TEMPLATE_BY_GABARIT = {
    graphique: 'bar-chart-vertical',
    'graphique-commentaire': 'line-chart',
    comparaison: 'bar-chart-vertical',
    'chiffre-cle': 'kpi-standard',
    'rangee-kpi': 'kpi-standard',
    'kpi-graphique': 'kpi-standard',
    tableau: 'table-bar-in-cell'
  };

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

  var STYLE_ID = 'kc-ui-style-gallery';

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      ':where(dialog.kc-dialog--gallery) { max-width: min(95vw, 1080px); max-height: 90vh; width: 100%; }',
      ':where(.kc-gallery-section) { margin-bottom: 18px; }',
      ':where(.kc-gallery-section__title) { margin: 0 0 10px; font-size: 0.92rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--kc-text-muted, #64748b); }',
      ':where(.kc-gallery-grid) { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 12px; list-style: none; margin: 0; padding: 0; }',
      ':where(.kc-gallery-card) { display: flex; flex-direction: column; gap: 8px; width: 100%; height: 100%; text-align: left; padding: 10px; border: 1px solid var(--kc-border, #cbd5e1); border-radius: 10px; background: var(--kc-bg, #fff); color: inherit; cursor: pointer; font: inherit; }',
      ':where(.kc-gallery-card[aria-current="true"]) { border-color: var(--kc-focal, #1d4ed8); box-shadow: inset 0 0 0 2px var(--kc-focal, #1d4ed8); }',
      ':where(.kc-gallery-thumb) { aspect-ratio: 16 / 9; width: 100%; border-radius: 6px; border: 1px solid var(--kc-border, #cbd5e1); background: var(--ds-paper, var(--kc-bg, #fff)); color: var(--ds-ink, var(--kc-text-primary, #0f172a)); padding: 8px; box-sizing: border-box; display: flex; flex-direction: column; gap: 5px; overflow: hidden; }',
      ':where(.kc-gallery-thumb--solid) { background: var(--ds-solid, var(--ds-accent, var(--kc-focal, #1d4ed8))); color: var(--ds-on-solid, #fff); justify-content: center; }',
      ':where(.kc-thumb-bar) { height: 6px; width: 58%; border-radius: 2px; background: currentColor; opacity: 0.85; }',
      ':where(.kc-thumb-sub) { height: 4px; width: 38%; border-radius: 2px; background: currentColor; opacity: 0.4; }',
      ':where(.kc-thumb-body) { flex: 1 1 auto; display: flex; gap: 6px; min-height: 0; align-items: stretch; }',
      ':where(.kc-thumb-box) { flex: 1 1 0; border-radius: 4px; background: var(--ds-panel, rgba(148, 163, 184, 0.22)); border: 1px solid rgba(148, 163, 184, 0.35); display: flex; align-items: flex-end; justify-content: space-around; padding: 4px; gap: 3px; }',
      ':where(.kc-thumb-col) { flex: 1 1 0; border-radius: 2px 2px 0 0; background: var(--ds-accent, var(--kc-focal, #2563eb)); opacity: 0.85; }',
      ':where(.kc-thumb-kpi) { flex: 1 1 0; border-radius: 4px; background: var(--ds-panel, rgba(148, 163, 184, 0.18)); border: 1px solid rgba(148, 163, 184, 0.35); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; }',
      ':where(.kc-thumb-num) { width: 46%; height: 10px; border-radius: 2px; background: var(--ds-accent, var(--kc-focal, #2563eb)); }',
      ':where(.kc-thumb-comment) { flex: 0.55 1 0; border-radius: 4px; background: var(--ds-panel, rgba(148, 163, 184, 0.2)); padding: 5px; display: flex; flex-direction: column; gap: 4px; }',
      ':where(.kc-thumb-line) { height: 3px; border-radius: 2px; background: currentColor; opacity: 0.45; }',
      ':where(.kc-gallery-card__head) { display: flex; align-items: baseline; justify-content: space-between; gap: 6px; }',
      ':where(.kc-gallery-card__name) { font-weight: 700; font-size: 0.9rem; }',
      ':where(.kc-gallery-card__badge) { font-size: 0.72rem; padding: 2px 6px; border-radius: 999px; background: var(--kc-surface, #f1f5f9); border: 1px solid var(--kc-border, #cbd5e1); white-space: nowrap; }',
      ':where(.kc-gallery-card__usage) { margin: 0; font-size: 0.78rem; line-height: 1.35; color: var(--kc-text-muted, #475569); }',
      ':where(.kc-gallery-tpl-bar) { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 12px; }',
      ':where(.kc-gallery-search) { flex: 1 1 240px; min-block-size: 34px; padding: 6px 10px; font: inherit; border: 1px solid var(--kc-border-strong, #94a3b8); border-radius: 6px; background: var(--kc-bg, #fff); color: inherit; }',
      ':where(.kc-gallery-chips) { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 14px; }',
      ':where(.kc-gallery-tpl-grid) { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px; list-style: none; margin: 0; padding: 0; }',
      ':where(.kc-gallery-tpl-card) { display: flex; flex-direction: column; gap: 4px; width: 100%; height: 100%; text-align: left; padding: 10px; border: 1px solid var(--kc-border, #cbd5e1); border-radius: 8px; background: var(--kc-bg, #fff); color: inherit; cursor: pointer; font: inherit; }',
      ':where(.kc-gallery-tpl-card__name) { font-weight: 600; font-size: 0.86rem; }',
      ':where(.kc-gallery-tpl-card__id) { font-size: 0.74rem; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--kc-text-muted, #64748b); }',
      ':where(.kc-gallery-tpl-card__desc) { margin: 0; font-size: 0.78rem; line-height: 1.35; color: var(--kc-text-muted, #475569); }',
      '@media (hover: hover) { :where(.kc-gallery-card:hover, .kc-gallery-tpl-card:hover) { border-color: var(--kc-focal, #1d4ed8); } }'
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

  function barsBox(heights) {
    return el(
      'div',
      { class: 'kc-thumb-box' },
      heights.map(function (h) {
        var c = el('span', { class: 'kc-thumb-col' });
        c.style.height = h + '%';
        return c;
      })
    );
  }

  function kpiMini() {
    return el('div', { class: 'kc-thumb-kpi' }, [
      el('span', { class: 'kc-thumb-num' }),
      el('span', { class: 'kc-thumb-sub' })
    ]);
  }

  function linesBox(count) {
    var items = [];
    for (var i = 0; i < count; i += 1) {
      var l = el('span', { class: 'kc-thumb-line' });
      l.style.width = 88 - (i % 3) * 16 + '%';
      items.push(l);
    }
    return el('div', { class: 'kc-thumb-comment' }, items);
  }

  function buildThumb(gabaritId) {
    if (gabaritId === 'couverture' || gabaritId === 'intercalaire') {
      return el(
        'div',
        { class: 'kc-gallery-thumb kc-gallery-thumb--solid', 'aria-hidden': 'true' },
        [el('span', { class: 'kc-thumb-bar' }), el('span', { class: 'kc-thumb-sub' })]
      );
    }
    var thumb = el('div', { class: 'kc-gallery-thumb', 'aria-hidden': 'true' }, [
      el('span', { class: 'kc-thumb-bar' })
    ]);
    var body = el('div', { class: 'kc-thumb-body' });

    if (gabaritId === 'graphique') {
      body.appendChild(barsBox([45, 78, 62, 92, 54]));
    } else if (gabaritId === 'graphique-commentaire') {
      body.appendChild(barsBox([40, 72, 85, 60]));
      body.appendChild(linesBox(4));
    } else if (gabaritId === 'comparaison') {
      body.appendChild(barsBox([50, 82, 65]));
      body.appendChild(barsBox([68, 42, 90]));
    } else if (gabaritId === 'chiffre-cle') {
      body.appendChild(kpiMini());
    } else if (gabaritId === 'rangee-kpi') {
      body.appendChild(kpiMini());
      body.appendChild(kpiMini());
      body.appendChild(kpiMini());
    } else if (gabaritId === 'kpi-graphique') {
      body.appendChild(kpiMini());
      body.appendChild(barsBox([38, 66, 84, 72]));
    } else if (gabaritId === 'tableau') {
      body.appendChild(linesBox(5));
    } else if (gabaritId === 'conclusion') {
      body.appendChild(linesBox(3));
      body.appendChild(linesBox(3));
    } else {
      body.appendChild(linesBox(4));
    }
    thumb.appendChild(body);
    return thumb;
  }

  function chartsBadge(charts) {
    if (charts === 0) return 'Structure';
    if (Array.isArray(charts)) return charts[0] + '–' + charts[1] + ' KPI';
    if (charts === 1) return '1 visuel';
    return charts + ' visuels';
  }

  function fallbackCreateSlide(gabaritId, templateId, catalog) {
    if (
      window.KitChartsDeckModel &&
      typeof window.KitChartsDeckModel.createDefaultSlide === 'function'
    ) {
      return window.KitChartsDeckModel.createDefaultSlide(gabaritId, templateId, catalog);
    }
    var isStruct = STRUCTURE_ORDER.indexOf(gabaritId) !== -1;
    var slide = {
      id: 'slide-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
      gabarit: gabaritId,
      structure: isStruct,
      hidden: false,
      section: null,
      sectionTitle: null,
      appendix: false,
      key: false,
      title: 'Nouvelle diapositive',
      subtitle: '',
      measure: null,
      comment:
        gabaritId === 'graphique-commentaire' ? 'Point d’attention principal à retenir.' : null,
      notes: '',
      partLabel: gabaritId === 'intercalaire' ? 'Nouvelle partie' : null,
      items: isStruct ? ['Premier message clé', 'Deuxième message clé'] : [],
      actions: gabaritId === 'conclusion' ? ['Première action à mener'] : [],
      captions: gabaritId === 'comparaison' ? ['Série A', 'Série B'] : [],
      charts: []
    };
    if (!isStruct) {
      var tpl = templateId || DEFAULT_TEMPLATE_BY_GABARIT[gabaritId] || 'bar-chart-vertical';
      var count =
        gabaritId === 'comparaison' || gabaritId === 'kpi-graphique'
          ? 2
          : gabaritId === 'rangee-kpi'
            ? 3
            : 1;
      for (var i = 0; i < count; i += 1) {
        var tId =
          gabaritId === 'kpi-graphique'
            ? i === 0
              ? 'kpi-standard'
              : tpl === 'kpi-standard'
                ? 'bar-chart-vertical'
                : tpl
            : tpl;
        slide.charts.push({
          templateId: tId,
          spec: { targetTemplateId: tId, formattedData: null },
          polarity: 'HIGHER_IS_BETTER',
          focus: null,
          showDataLabels: null,
          footnote: null,
          valueAxisMax: null
        });
      }
    }
    return slide;
  }

  var activeDialog = null;

  /**
   * Ouvre la modale Galerie des 12 gabarits et 73 templates.
   * @param {{ store: any, mode?: 'add'|'change', slideIndex?: number, onSelect?: (idx: number) => void }} opts
   */
  function open(opts) {
    ensureStyles();
    if (!opts || !opts.store) return;

    var store = opts.store;
    var mode = opts.mode === 'change' ? 'change' : 'add';
    var slideIndex = typeof opts.slideIndex === 'number' ? opts.slideIndex : 0;
    var onSelect = typeof opts.onSelect === 'function' ? opts.onSelect : function () {};

    var state = store.getState();
    var catalog = (store.getCatalog && store.getCatalog()) || { gabarits: [], templates: [] };
    var gabaritsById = {};
    (catalog.gabarits || []).forEach(function (g) {
      gabaritsById[g.id] = g;
    });
    var templates = Array.isArray(catalog.templates) ? catalog.templates : [];
    var currentSlide =
      mode === 'change'
        ? store.getSlide
          ? store.getSlide(slideIndex)
          : state.slides[slideIndex]
        : null;
    var currentGabarit = currentSlide ? currentSlide.gabarit : null;

    if (activeDialog) {
      try {
        activeDialog.close();
      } catch (e) {
        // ignore
      }
      activeDialog.remove();
    }

    var dialog = el('dialog', {
      class: 'kc-dialog kc-dialog--gallery',
      'aria-labelledby': 'kc-gallery-title',
      closedby: 'any'
    });
    activeDialog = dialog;

    var step = 'gabarits'; // 'gabarits' | 'templates'
    var pickedGabarit = null;
    var selectedFamily = 'all';
    var showAllTemplates = false;
    var searchQuery = '';

    var titleEl = el('h2', {
      id: 'kc-gallery-title',
      class: 'kc-dialog__title',
      text: mode === 'add' ? 'Ajouter une diapositive' : 'Changer de gabarit'
    });
    var closeBtn = el('button', {
      type: 'button',
      class: 'kc-btn kc-btn--sm',
      'aria-label': 'Fermer la galerie',
      text: '✕'
    });
    var header = el('div', { class: 'kc-dialog__header' }, [titleEl, closeBtn]);
    var body = el('div', { class: 'kc-dialog__body' });
    var footerHint = el('span', { class: 'kc-sheet-status' });
    var backBtn = el('button', {
      type: 'button',
      class: 'kc-btn',
      text: '← Retour aux 12 gabarits'
    });
    var quickUseBtn = el('button', {
      type: 'button',
      class: 'kc-btn kc-btn--primary',
      text: 'Utiliser le modèle par défaut'
    });
    var cancelBtn = el('button', { type: 'button', class: 'kc-btn', text: 'Annuler' });
    var footerActions = el('div', { class: 'kc-dialog__actions' }, [
      backBtn,
      quickUseBtn,
      cancelBtn
    ]);
    var footer = el('div', { class: 'kc-dialog__footer' }, [footerHint, footerActions]);

    dialog.appendChild(header);
    dialog.appendChild(body);
    dialog.appendChild(footer);
    document.body.appendChild(dialog);

    function commitChoice(gabaritId, templateId) {
      var targetIdx = slideIndex;
      if (mode === 'add') {
        var newSlide = fallbackCreateSlide(gabaritId, templateId, catalog);
        store.commit(
          function (st) {
            var pos = Math.min(st.slides.length, Math.max(0, slideIndex + 1));
            st.slides.splice(pos, 0, newSlide);
            targetIdx = pos;
          },
          'Ajouter une diapositive (' + gabaritId + ')'
        );
        announceLive('Diapositive ajoutée.');
      } else {
        store.commit(
          function (st) {
            var existing = st.slides[slideIndex];
            if (!existing) return;
            var converted;
            if (
              window.KitChartsDeckModel &&
              typeof window.KitChartsDeckModel.convertSlideGabarit === 'function'
            ) {
              converted = window.KitChartsDeckModel.convertSlideGabarit(
                existing,
                gabaritId,
                catalog
              );
            } else {
              converted = fallbackCreateSlide(gabaritId, templateId, catalog);
              converted.id = existing.id;
              converted.title = existing.title;
              converted.subtitle = existing.subtitle;
              converted.comment = existing.comment;
              converted.notes = existing.notes;
            }
            if (templateId && Array.isArray(converted.charts) && converted.charts.length > 0) {
              var targetChartIdx =
                gabaritId === 'kpi-graphique' && converted.charts.length > 1 ? 1 : 0;
              if (converted.charts[targetChartIdx].templateId !== templateId) {
                converted.charts[targetChartIdx].templateId = templateId;
                converted.charts[targetChartIdx].spec = {
                  targetTemplateId: templateId,
                  formattedData: null
                };
              }
            }
            st.slides[slideIndex] = converted;
            targetIdx = slideIndex;
          },
          'Changer de gabarit (' + gabaritId + ')'
        );
        announceLive('Gabarit de la diapositive modifié.');
      }
      dialog.close('select');
      onSelect(targetIdx);
    }

    function renderGabaritSection(heading, ids) {
      var list = el('ul', { class: 'kc-gallery-grid' });
      ids.forEach(function (id) {
        var meta = gabaritsById[id] || {
          id: id,
          name: id,
          charts: STRUCTURE_ORDER.indexOf(id) !== -1 ? 0 : 1,
          usage: ''
        };
        var cardBtn = el(
          'button',
          {
            type: 'button',
            class: 'kc-gallery-card',
            'data-gabarit-id': id,
            'aria-current': currentGabarit === id ? 'true' : false
          },
          [
            buildThumb(id),
            el('div', { class: 'kc-gallery-card__head' }, [
              el('span', { class: 'kc-gallery-card__name', text: meta.name || id }),
              el('span', { class: 'kc-gallery-card__badge', text: chartsBadge(meta.charts) })
            ]),
            el('p', { class: 'kc-gallery-card__usage', text: meta.usage || '' })
          ]
        );
        cardBtn.addEventListener('click', function () {
          if (meta.charts === 0 || STRUCTURE_ORDER.indexOf(id) !== -1) {
            commitChoice(id, null);
          } else {
            pickedGabarit = meta;
            step = 'templates';
            selectedFamily = 'all';
            showAllTemplates = false;
            searchQuery = '';
            renderStep();
          }
        });
        list.appendChild(el('li', {}, [cardBtn]));
      });
      return el('section', { class: 'kc-gallery-section' }, [
        el('h3', { class: 'kc-gallery-section__title', text: heading }),
        list
      ]);
    }

    function compatibleTemplatesFor(gab) {
      if (!gab || showAllTemplates) return templates;
      var fams = Array.isArray(gab.families) && gab.families.length ? gab.families : null;
      if (!fams) return templates;
      if (gab.id === 'kpi-graphique') {
        // Pour kpi-graphique, le KPI est slot 0, on choisit le graphique explicatif slot 1
        return templates.filter(function (t) {
          return fams.indexOf(t.family) !== -1 && t.family !== '00-kpi-card';
        });
      }
      return templates.filter(function (t) {
        return fams.indexOf(t.family) !== -1;
      });
    }

    function renderTemplatesStep() {
      body.replaceChildren();
      backBtn.hidden = false;
      quickUseBtn.hidden = false;

      var defaultTpl =
        pickedGabarit.id === 'kpi-graphique'
          ? 'bar-chart-vertical'
          : DEFAULT_TEMPLATE_BY_GABARIT[pickedGabarit.id] || 'bar-chart-vertical';

      titleEl.textContent =
        (mode === 'add' ? 'Ajouter : ' : 'Convertir en : ') +
        (pickedGabarit.name || pickedGabarit.id);
      footerHint.textContent =
        'Choisissez un modèle parmi les 73 templates kit-charts (ou utilisez le modèle par défaut).';

      var baseList = compatibleTemplatesFor(pickedGabarit);
      var availableFamilies = [];
      var famSeen = {};
      baseList.forEach(function (t) {
        if (!famSeen[t.family]) {
          famSeen[t.family] = true;
          availableFamilies.push(t.family);
        }
      });
      availableFamilies.sort();

      var searchInput = el('input', {
        type: 'search',
        class: 'kc-gallery-search',
        value: searchQuery,
        placeholder: 'Rechercher parmi les templates (ex. barres, waterfall, treemap, KPI)…',
        'aria-label': 'Rechercher un template'
      });

      var toggleAllBtn = null;
      if (Array.isArray(pickedGabarit.families) && pickedGabarit.families.length > 0) {
        toggleAllBtn = el('button', {
          type: 'button',
          class: 'kc-btn kc-btn--sm',
          'aria-pressed': String(showAllTemplates),
          text: showAllTemplates ? 'Recommandés uniquement' : 'Afficher les 73 templates'
        });
        toggleAllBtn.addEventListener('click', function () {
          showAllTemplates = !showAllTemplates;
          selectedFamily = 'all';
          renderTemplatesStep();
        });
      }

      var searchBar = el('div', { class: 'kc-gallery-tpl-bar' }, [searchInput, toggleAllBtn]);
      var chipsBar = el('div', { class: 'kc-gallery-chips' });
      var listHost = el('div');

      function renderFiltered() {
        chipsBar.replaceChildren();
        var chipAll = el('button', {
          type: 'button',
          class: 'kc-btn kc-btn--sm',
          'aria-pressed': String(selectedFamily === 'all'),
          text: 'Toutes (' + baseList.length + ')'
        });
        chipAll.addEventListener('click', function () {
          selectedFamily = 'all';
          renderFiltered();
        });
        chipsBar.appendChild(chipAll);

        availableFamilies.forEach(function (fam) {
          var chip = el('button', {
            type: 'button',
            class: 'kc-btn kc-btn--sm',
            'aria-pressed': String(selectedFamily === fam),
            text: FAMILY_LABELS[fam] || fam
          });
          chip.addEventListener('click', function () {
            selectedFamily = fam;
            renderFiltered();
          });
          chipsBar.appendChild(chip);
        });

        var q = fold(searchQuery.trim());
        var filtered = baseList.filter(function (t) {
          if (selectedFamily !== 'all' && t.family !== selectedFamily) return false;
          if (!q) return true;
          var hay = fold(
            t.id +
              ' ' +
              (t.name || '') +
              ' ' +
              (t.description || '') +
              ' ' +
              (FAMILY_LABELS[t.family] || t.family)
          );
          return hay.indexOf(q) !== -1;
        });

        listHost.replaceChildren();
        if (!filtered.length) {
          listHost.appendChild(
            el('p', {
              class: 'kc-sheet-status',
              text: 'Aucun template ne correspond à cette recherche.'
            })
          );
          return;
        }

        var grouped = {};
        var famOrder = [];
        filtered.forEach(function (t) {
          if (!grouped[t.family]) {
            grouped[t.family] = [];
            famOrder.push(t.family);
          }
          grouped[t.family].push(t);
        });
        famOrder.sort();

        famOrder.forEach(function (fam) {
          var ul = el('ul', { class: 'kc-gallery-tpl-grid' });
          grouped[fam].forEach(function (t) {
            var btn = el(
              'button',
              { type: 'button', class: 'kc-gallery-tpl-card', 'data-template-id': t.id },
              [
                el('span', { class: 'kc-gallery-tpl-card__name', text: t.name || t.id }),
                el('span', { class: 'kc-gallery-tpl-card__id', text: t.id }),
                el('p', {
                  class: 'kc-gallery-tpl-card__desc',
                  text: t.description || ''
                })
              ]
            );
            btn.addEventListener('click', function () {
              commitChoice(pickedGabarit.id, t.id);
            });
            ul.appendChild(el('li', {}, [btn]));
          });
          listHost.appendChild(
            el('section', { class: 'kc-gallery-section' }, [
              el('h3', {
                class: 'kc-gallery-section__title',
                text: (FAMILY_LABELS[fam] || fam) + ' · ' + grouped[fam].length
              }),
              ul
            ])
          );
        });
      }

      searchInput.addEventListener('input', function () {
        searchQuery = searchInput.value;
        renderFiltered();
      });

      quickUseBtn.onclick = function () {
        commitChoice(pickedGabarit.id, defaultTpl);
      };

      body.appendChild(searchBar);
      body.appendChild(chipsBar);
      body.appendChild(listHost);
      renderFiltered();
      searchInput.focus({ preventScroll: true });
    }

    function renderStep() {
      if (step === 'templates' && pickedGabarit) {
        renderTemplatesStep();
        return;
      }
      backBtn.hidden = true;
      quickUseBtn.hidden = true;
      titleEl.textContent = mode === 'add' ? 'Ajouter une diapositive' : 'Changer de gabarit';
      footerHint.textContent =
        mode === 'add'
          ? 'La nouvelle diapositive est insérée après la diapositive courante.'
          : 'Le titre, le commentaire, les notes et les graphiques compatibles sont conservés.';
      body.replaceChildren(
        renderGabaritSection('Preuves (7 gabarits)', PROOF_ORDER),
        renderGabaritSection('Structure (5 gabarits)', STRUCTURE_ORDER)
      );
    }

    backBtn.addEventListener('click', function () {
      step = 'gabarits';
      pickedGabarit = null;
      renderStep();
    });

    function closeDialog() {
      dialog.close('cancel');
    }

    closeBtn.addEventListener('click', closeDialog);
    cancelBtn.addEventListener('click', closeDialog);
    attachBackdropDismiss(dialog, closeDialog);

    dialog.addEventListener('close', function () {
      dialog.returnValue = '';
      if (activeDialog === dialog) activeDialog = null;
      dialog.remove();
    });

    renderStep();
    dialog.showModal();
  }

  window.KitChartsEditorGallery = {
    open: open
  };
})();
