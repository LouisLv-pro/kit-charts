/**
 * @file gabarits/_moteur/editor-inspector.js
 * Panneau Inspecteur droit repliable (replié par défaut) à 4 onglets :
 * Contenu, Diapositive, Apparence, Contrôles.
 * Expose window.KitChartsEditorInspector.
 */
(function (root) {
  'use strict';

  const TABS = [
    { id: 'contenu', label: 'Contenu' },
    { id: 'diapositive', label: 'Diapositive' },
    { id: 'apparence', label: 'Apparence' },
    { id: 'controles', label: 'Contrôles' }
  ];

  const POLARITIES = [
    { value: 'HIGHER_IS_BETTER', label: 'Plus haut = mieux (CA, marge…)' },
    { value: 'LOWER_IS_BETTER', label: 'Plus bas = mieux (coûts, churn…)' },
    { value: 'TARGET_BASED', label: 'Objectif / seuil (SLA, budget…)' },
    { value: 'NEUTRAL_CATEGORICAL', label: 'Neutre catégoriel (pays, équipes…)' }
  ];

  const COMMENT_GABARITS = new Set([
    'graphique-commentaire',
    'chiffre-cle',
    'comparaison',
    'rangee-kpi',
    'kpi-graphique',
    'tableau'
  ]);

  const FAMILY_LABELS = {
    '00-kpi-card': '00 — Cartes KPI',
    '01-comparaison': '01 — Comparaison',
    '02-composition': '02 — Composition',
    '03-distribution': '03 — Distribution',
    '04-correlation': '04 — Corrélation',
    '05-evolution': '05 — Évolution',
    '06-flux-processus': '06 — Flux & Processus',
    '07-hierarchie-reseau': '07 — Hiérarchie & Réseau',
    '08-geospatial-cartes': '08 — Géospatial & Cartes',
    '09-tableaux-dataviz': '09 — Tableaux dataviz'
  };

  function countWords(text) {
    const s = String(text || '').trim();
    return s ? s.split(/\s+/).length : 0;
  }

  function summarizeChartData(chartEntry) {
    const fd = chartEntry && chartEntry.spec && chartEntry.spec.formattedData;
    if (!fd || typeof fd !== 'object') return 'Données par défaut du template';
    if (Array.isArray(fd.labels) && Array.isArray(fd.datasets)) {
      return (
        fd.labels.length +
        ' catégorie' +
        (fd.labels.length > 1 ? 's' : '') +
        ', ' +
        fd.datasets.length +
        ' série' +
        (fd.datasets.length > 1 ? 's' : '')
      );
    }
    if (Array.isArray(fd.columns) && Array.isArray(fd.rows)) {
      return fd.rows.length + ' lignes × ' + fd.columns.length + ' colonnes';
    }
    if (fd.value !== undefined) {
      return 'KPI : ' + String(fd.value) + (fd.unit ? ' ' + String(fd.unit) : '');
    }
    if (Array.isArray(fd.datasets)) {
      return fd.datasets.length + ' série(s)';
    }
    return 'Données structurées';
  }

  function compatibleTemplates(catalog, slide, chartIndex) {
    const all = catalog && Array.isArray(catalog.templates) ? catalog.templates : [];
    if (!all.length) return [];
    const g = slide && slide.gabarit;
    if (g === 'chiffre-cle' || g === 'rangee-kpi') {
      return all.filter(function (t) {
        return t.family === '00-kpi-card';
      });
    }
    if (g === 'tableau') {
      return all.filter(function (t) {
        return t.family === '09-tableaux-dataviz';
      });
    }
    if (g === 'kpi-graphique') {
      if (chartIndex === 0) {
        return all.filter(function (t) {
          return t.family === '00-kpi-card';
        });
      }
      return all.filter(function (t) {
        return /^0[1-6]-/.test(String(t.family || ''));
      });
    }
    if (g === 'comparaison') {
      return all.filter(function (t) {
        return t.family === '00-kpi-card' || /^0[1-5]-/.test(String(t.family || ''));
      });
    }
    return all;
  }

  function init(ctx) {
    const store = ctx.store || null;
    const rootEl = ctx.rootEl;
    const getCurrentIndex = ctx.getCurrentIndex;
    const onAction = ctx.onAction || function () {};
    const onEditChart = ctx.onEditChart || function () {};
    const onGoTo = ctx.onGoTo || function () {};
    const onToggleChange = ctx.onToggleChange || function () {};

    let open = false;
    let activeTab = 'contenu';
    let lastRenderedSlideId = null;

    // Crée le panneau droit (replié par défaut)
    let aside = rootEl.querySelector('[data-kc-inspector]');
    if (!aside) {
      aside = document.createElement('aside');
      aside.className = 'kc-deck-inspector';
      aside.setAttribute('data-kc-inspector', '');
      aside.setAttribute('aria-label', 'Inspecteur de diapositive');
      aside.hidden = true;
      rootEl.appendChild(aside);
    }

    const tabBar = document.createElement('div');
    tabBar.className = 'kc-insp-tabs';
    tabBar.setAttribute('role', 'tablist');
    tabBar.setAttribute('aria-label', "Sections de l'inspecteur");

    const tabButtons = {};
    const checksBadge = document.createElement('span');
    checksBadge.className = 'kc-insp-tab-badge';
    checksBadge.hidden = true;

    TABS.forEach(function (t) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'kc-insp-tab';
      btn.setAttribute('role', 'tab');
      btn.id = 'kc-insp-tab-' + t.id;
      btn.setAttribute('aria-controls', 'kc-insp-panel-' + t.id);
      btn.setAttribute('aria-selected', t.id === activeTab ? 'true' : 'false');
      btn.setAttribute('data-kc-insp-tab', t.id);
      btn.textContent = t.label;
      if (t.id === 'controles') btn.appendChild(checksBadge);
      btn.addEventListener('click', function () {
        openTab(t.id);
      });
      tabButtons[t.id] = btn;
      tabBar.appendChild(btn);
    });

    tabBar.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const idx = TABS.findIndex(function (t) {
        return t.id === activeTab;
      });
      const next = (idx + (e.key === 'ArrowRight' ? 1 : -1) + TABS.length) % TABS.length;
      openTab(TABS[next].id);
      tabButtons[TABS[next].id].focus();
    });

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'kc-insp-close';
    closeBtn.textContent = '×';
    closeBtn.title = "Replier l'inspecteur";
    closeBtn.setAttribute('aria-label', "Replier l'inspecteur");
    closeBtn.addEventListener('click', function () {
      toggle(false);
    });

    const topHeader = document.createElement('div');
    topHeader.className = 'kc-insp-header';
    topHeader.appendChild(tabBar);
    topHeader.appendChild(closeBtn);

    const bodyEl = document.createElement('div');
    bodyEl.className = 'kc-insp-body';
    bodyEl.setAttribute('role', 'tabpanel');
    bodyEl.id = 'kc-insp-panel-' + activeTab;
    bodyEl.setAttribute('aria-labelledby', 'kc-insp-tab-' + activeTab);

    aside.textContent = '';
    aside.appendChild(topHeader);
    aside.appendChild(bodyEl);

    function createField(labelText, controlEl, counterEl) {
      const wrap = document.createElement('div');
      wrap.className = 'kc-insp-field';
      const head = document.createElement('div');
      head.className = 'kc-insp-field-head';
      const label = document.createElement('label');
      label.className = 'kc-insp-label';
      label.textContent = labelText;
      if (controlEl.id) label.setAttribute('for', controlEl.id);
      head.appendChild(label);
      if (counterEl) head.appendChild(counterEl);
      wrap.appendChild(head);
      wrap.appendChild(controlEl);
      return wrap;
    }

    function updateCounter(el, value, limit, errorLimit, unitLabel) {
      el.textContent = value + ' / ' + limit + (unitLabel ? ' ' + unitLabel : '');
      el.classList.remove('kc-counter--warn', 'kc-counter--error');
      if (errorLimit && value > errorLimit) el.classList.add('kc-counter--error');
      else if (value > limit) el.classList.add('kc-counter--warn');
    }

    function renderListEditor(titleText, list, options) {
      const box = document.createElement('div');
      box.className = 'kc-insp-section';
      const h = document.createElement('div');
      h.className = 'kc-insp-section-title';
      h.textContent = titleText;
      box.appendChild(h);

      const items = Array.isArray(list) ? list : [];
      items.forEach(function (val, idx) {
        const row = document.createElement('div');
        row.className = 'kc-insp-list-row';

        const inp = document.createElement('input');
        inp.type = 'text';
        inp.className = 'kc-insp-input';
        inp.value = val == null ? '' : String(val);
        inp.setAttribute('aria-label', titleText + ' ' + (idx + 1));
        inp.setAttribute('data-kc-insp-key', options.keyPrefix + '-' + idx);

        let badge = null;
        if (options.wordLimit) {
          badge = document.createElement('span');
          badge.className = 'kc-insp-counter';
          updateCounter(badge, countWords(inp.value), options.wordLimit, null, 'mots');
          inp.addEventListener('input', function () {
            updateCounter(badge, countWords(inp.value), options.wordLimit, null, 'mots');
          });
        }

        inp.addEventListener('change', function () {
          options.onChange(idx, inp.value.trim());
        });

        row.appendChild(inp);

        if (options.removable !== false) {
          const rm = document.createElement('button');
          rm.type = 'button';
          rm.className = 'kc-insp-icon-btn';
          rm.textContent = '×';
          rm.title = 'Retirer';
          rm.setAttribute('aria-label', 'Retirer l’élément ' + (idx + 1));
          rm.addEventListener('click', function () {
            options.onRemove(idx);
          });
          row.appendChild(rm);
        }

        box.appendChild(row);
        if (badge) {
          const metaRow = document.createElement('div');
          metaRow.className = 'kc-insp-list-meta';
          metaRow.appendChild(badge);
          box.appendChild(metaRow);
        }
      });

      if (options.addable !== false) {
        const addBtn = document.createElement('button');
        addBtn.type = 'button';
        addBtn.className = 'kc-btn kc-btn--subtle kc-insp-add-btn';
        addBtn.textContent = '+ Ajouter';
        addBtn.addEventListener('click', function () {
          options.onAdd();
        });
        box.appendChild(addBtn);
      }

      return box;
    }

    function renderContenuTab(slide, slideIdx) {
      const frag = document.createDocumentFragment();
      const state = store.getState();
      const catalog = typeof store.getCatalog === 'function' ? store.getCatalog() : null;

      // 1. Titre + compteur / 90
      const titleInput = document.createElement('textarea');
      titleInput.id = 'kc-insp-title';
      titleInput.className = 'kc-insp-textarea';
      titleInput.rows = 2;
      titleInput.value = slide.title || '';
      titleInput.setAttribute('data-kc-insp-key', 'title');

      const titleCounter = document.createElement('span');
      titleCounter.className = 'kc-insp-counter';
      updateCounter(titleCounter, titleInput.value.length, 90, 140, 'car.');

      titleInput.addEventListener('input', function () {
        updateCounter(titleCounter, titleInput.value.length, 90, 140, 'car.');
      });
      titleInput.addEventListener('change', function () {
        const v = titleInput.value.replace(/\s+/g, ' ').trim();
        store.commit(function (draft) {
          if (!draft.slides[slideIdx]) return;
          draft.slides[slideIdx].title = v;
          if (draft.slides[slideIdx].gabarit === 'couverture') draft.title = v;
        }, 'Modification du titre');
        onAction('slide-updated', { slideIndex: slideIdx });
      });
      frag.appendChild(createField('Titre', titleInput, titleCounter));

      // 2. Sous-titre (couverture ou preuve)
      if (!slide.structure || slide.gabarit === 'couverture') {
        const subInput = document.createElement('input');
        subInput.id = 'kc-insp-subtitle';
        subInput.type = 'text';
        subInput.className = 'kc-insp-input';
        subInput.placeholder =
          slide.gabarit === 'couverture' ? 'Sous-titre du diaporama' : 'Unité, périmètre, période';
        subInput.value = slide.subtitle || '';
        subInput.setAttribute('data-kc-insp-key', 'subtitle');
        subInput.addEventListener('change', function () {
          const v = subInput.value.trim();
          store.commit(function (draft) {
            if (!draft.slides[slideIdx]) return;
            draft.slides[slideIdx].subtitle = v;
            if (draft.slides[slideIdx].gabarit === 'couverture') draft.subtitle = v;
          }, 'Modification du sous-titre');
          onAction('slide-updated', { slideIndex: slideIdx });
        });
        frag.appendChild(createField('Sous-titre', subInput));
      }

      // 3. Auteur & Date (couverture)
      if (slide.gabarit === 'couverture') {
        const authorInput = document.createElement('input');
        authorInput.id = 'kc-insp-author';
        authorInput.type = 'text';
        authorInput.className = 'kc-insp-input';
        authorInput.value = slide.author != null ? slide.author : state.author || '';
        authorInput.setAttribute('data-kc-insp-key', 'author');
        authorInput.addEventListener('change', function () {
          const v = authorInput.value.trim();
          store.commit(function (draft) {
            draft.author = v;
            if (draft.slides[slideIdx]) draft.slides[slideIdx].author = v;
          }, "Modification de l'auteur");
          onAction('slide-updated', { slideIndex: slideIdx });
        });
        frag.appendChild(createField('Auteur', authorInput));

        const dateInput = document.createElement('input');
        dateInput.id = 'kc-insp-date';
        dateInput.type = 'text';
        dateInput.className = 'kc-insp-input';
        dateInput.value = slide.date != null ? slide.date : state.date || '';
        dateInput.setAttribute('data-kc-insp-key', 'date');
        dateInput.addEventListener('change', function () {
          const v = dateInput.value.trim();
          store.commit(function (draft) {
            draft.date = v;
            if (draft.slides[slideIdx]) draft.slides[slideIdx].date = v;
          }, 'Modification de la date');
          onAction('slide-updated', { slideIndex: slideIdx });
        });
        frag.appendChild(createField('Date', dateInput));
      }

      // 4. Étiquette de partie (intercalaire)
      if (slide.gabarit === 'intercalaire') {
        const partInput = document.createElement('input');
        partInput.id = 'kc-insp-part';
        partInput.type = 'text';
        partInput.className = 'kc-insp-input';
        partInput.value = slide.partLabel || '';
        partInput.placeholder = 'Ex. Partie 1 sur 3';
        partInput.setAttribute('data-kc-insp-key', 'partLabel');
        partInput.addEventListener('change', function () {
          const v = partInput.value.trim();
          store.commit(function (draft) {
            if (draft.slides[slideIdx]) draft.slides[slideIdx].partLabel = v;
          }, 'Modification du libellé de partie');
          onAction('slide-updated', { slideIndex: slideIdx });
        });
        frag.appendChild(createField('Libellé de partie', partInput));
      }

      // 5. Commentaire + compteur / 30 mots
      if (COMMENT_GABARITS.has(slide.gabarit)) {
        const comInput = document.createElement('textarea');
        comInput.id = 'kc-insp-comment';
        comInput.className = 'kc-insp-textarea';
        comInput.rows = 3;
        comInput.value = slide.comment || '';
        comInput.placeholder = 'Commentaire synthétique (≤ 30 mots)…';
        comInput.setAttribute('data-kc-insp-key', 'comment');

        const comCounter = document.createElement('span');
        comCounter.className = 'kc-insp-counter';
        updateCounter(comCounter, countWords(comInput.value), 30, 60, 'mots');

        comInput.addEventListener('input', function () {
          updateCounter(comCounter, countWords(comInput.value), 30, 60, 'mots');
        });
        comInput.addEventListener('change', function () {
          const v = comInput.value.trim();
          store.commit(function (draft) {
            if (draft.slides[slideIdx]) draft.slides[slideIdx].comment = v;
          }, 'Modification du commentaire');
          onAction('slide-updated', { slideIndex: slideIdx });
        });
        frag.appendChild(createField('Commentaire', comInput, comCounter));
      }

      // 6. Mesure (preuves)
      if (!slide.structure) {
        const measureInput = document.createElement('input');
        measureInput.id = 'kc-insp-measure';
        measureInput.type = 'text';
        measureInput.className = 'kc-insp-input';
        measureInput.value = slide.measure || '';
        measureInput.placeholder = 'Ex. CA, Marge, NPS…';
        measureInput.setAttribute('data-kc-insp-key', 'measure');
        measureInput.addEventListener('change', function () {
          const v = measureInput.value.trim();
          store.commit(function (draft) {
            const s = draft.slides[slideIdx];
            if (!s) return;
            s.measure = v || null;
            if (
              s.gabarit === 'comparaison' &&
              root.KitChartsDeckModel &&
              typeof root.KitChartsDeckModel.computeCommonMax === 'function'
            ) {
              const commonMax = root.KitChartsDeckModel.computeCommonMax(s);
              (s.charts || []).forEach(function (ch) {
                ch.valueAxisMax = commonMax || null;
                if (ch.spec && ch.spec.cognitiveFeatures) {
                  if (commonMax) ch.spec.cognitiveFeatures.valueAxis = { max: commonMax };
                  else delete ch.spec.cognitiveFeatures.valueAxis;
                }
              });
            }
          }, 'Modification de la mesure');
          onAction('slide-updated', { slideIndex: slideIdx });
        });
        frag.appendChild(createField('Mesure', measureInput));
      }

      // 7. Listes structurées : items (resume, sommaire, conclusion)
      if (
        slide.gabarit === 'resume' ||
        slide.gabarit === 'sommaire' ||
        slide.gabarit === 'conclusion'
      ) {
        const itemsLabel =
          slide.gabarit === 'sommaire'
            ? 'Sections du sommaire'
            : slide.gabarit === 'conclusion'
              ? 'Points à retenir'
              : 'Points du résumé';
        frag.appendChild(
          renderListEditor(itemsLabel, slide.items, {
            keyPrefix: 'items',
            onChange: function (i, val) {
              store.commit(function (draft) {
                const s = draft.slides[slideIdx];
                if (!s) return;
                if (!Array.isArray(s.items)) s.items = [];
                s.items[i] = val;
              }, 'Modification de liste');
              onAction('slide-updated', { slideIndex: slideIdx });
            },
            onRemove: function (i) {
              store.commit(function (draft) {
                const s = draft.slides[slideIdx];
                if (s && Array.isArray(s.items)) s.items.splice(i, 1);
              }, "Suppression d'élément");
              onAction('slide-updated', { slideIndex: slideIdx });
            },
            onAdd: function () {
              store.commit(function (draft) {
                const s = draft.slides[slideIdx];
                if (!s) return;
                if (!Array.isArray(s.items)) s.items = [];
                s.items.push('Nouveau point');
              }, "Ajout d'élément");
              onAction('slide-updated', { slideIndex: slideIdx });
            }
          })
        );
      }

      // 8. Actions (conclusion)
      if (slide.gabarit === 'conclusion') {
        frag.appendChild(
          renderListEditor('Actions', slide.actions, {
            keyPrefix: 'actions',
            wordLimit: 15,
            onChange: function (i, val) {
              store.commit(function (draft) {
                const s = draft.slides[slideIdx];
                if (!s) return;
                if (!Array.isArray(s.actions)) s.actions = [];
                s.actions[i] = val;
              }, "Modification d'action");
              onAction('slide-updated', { slideIndex: slideIdx });
            },
            onRemove: function (i) {
              store.commit(function (draft) {
                const s = draft.slides[slideIdx];
                if (s && Array.isArray(s.actions)) s.actions.splice(i, 1);
              }, "Suppression d'action");
              onAction('slide-updated', { slideIndex: slideIdx });
            },
            onAdd: function () {
              store.commit(function (draft) {
                const s = draft.slides[slideIdx];
                if (!s) return;
                if (!Array.isArray(s.actions)) s.actions = [];
                s.actions.push('Nouvelle action prioritaire');
              }, "Ajout d'action");
              onAction('slide-updated', { slideIndex: slideIdx });
            }
          })
        );
      }

      // 9. Légendes (comparaison / rangee-kpi)
      if (slide.gabarit === 'comparaison' || slide.gabarit === 'rangee-kpi') {
        const count = Array.isArray(slide.charts) ? slide.charts.length : 0;
        const caps = Array.isArray(slide.captions) ? slide.captions.slice() : [];
        while (caps.length < count) caps.push('');
        frag.appendChild(
          renderListEditor('Légendes des graphiques', caps, {
            keyPrefix: 'captions',
            addable: false,
            removable: false,
            onChange: function (i, val) {
              store.commit(function (draft) {
                const s = draft.slides[slideIdx];
                if (!s) return;
                if (!Array.isArray(s.captions)) s.captions = [];
                s.captions[i] = val;
              }, 'Modification de légende');
              onAction('slide-updated', { slideIndex: slideIdx });
            }
          })
        );
      }

      // 10. Graphiques de la diapositive
      const charts = Array.isArray(slide.charts) ? slide.charts : [];
      if (charts.length > 0) {
        const chartsSec = document.createElement('div');
        chartsSec.className = 'kc-insp-section';
        const heading = document.createElement('div');
        heading.className = 'kc-insp-section-title';
        heading.textContent =
          charts.length > 1 ? 'Graphiques (' + charts.length + ')' : 'Graphique';
        chartsSec.appendChild(heading);

        charts.forEach(function (ch, cIdx) {
          const card = document.createElement('div');
          card.className = 'kc-insp-chart-card';

          const cardHead = document.createElement('div');
          cardHead.className = 'kc-insp-chart-head';
          const info = document.createElement('div');
          info.className = 'kc-insp-chart-summary';
          const titleLine = document.createElement('strong');
          titleLine.textContent =
            (charts.length > 1 ? '#' + (cIdx + 1) + ' · ' : '') +
            (ch.templateId || (ch.spec && ch.spec.targetTemplateId) || 'Graphique');
          const subLine = document.createElement('span');
          subLine.className = 'kc-insp-muted';
          subLine.textContent = summarizeChartData(ch);
          info.appendChild(titleLine);
          info.appendChild(subLine);
          cardHead.appendChild(info);

          const editBtn = document.createElement('button');
          editBtn.type = 'button';
          editBtn.className = 'kc-btn kc-btn--primary';
          editBtn.textContent = 'Modifier les données';
          editBtn.addEventListener('click', function () {
            onEditChart(slideIdx, cIdx);
          });
          cardHead.appendChild(editBtn);
          card.appendChild(cardHead);

          // Sélecteur de template parmi les 73 compatibles (groupés par famille)
          const tplList = compatibleTemplates(catalog, slide, cIdx);
          if (tplList.length > 0) {
            const tplSelect = document.createElement('select');
            tplSelect.id = 'kc-insp-tpl-' + cIdx;
            tplSelect.className = 'kc-insp-select';
            const currentTpl = ch.templateId || (ch.spec && ch.spec.targetTemplateId) || '';
            const byFam = new Map();
            tplList.forEach(function (t) {
              const fam = t.family || 'autres';
              if (!byFam.has(fam)) byFam.set(fam, []);
              byFam.get(fam).push(t);
            });
            byFam.forEach(function (arr, fam) {
              const og = document.createElement('optgroup');
              og.label = FAMILY_LABELS[fam] || fam;
              arr.forEach(function (t) {
                const o = document.createElement('option');
                o.value = t.id;
                o.textContent = (t.name || t.id) + ' (' + t.id + ')';
                if (t.id === currentTpl) o.selected = true;
                og.appendChild(o);
              });
              tplSelect.appendChild(og);
            });
            tplSelect.addEventListener('change', function () {
              const nextTpl = tplSelect.value;
              store.commit(function (draft) {
                const s = draft.slides[slideIdx];
                if (!s || !s.charts || !s.charts[cIdx]) return;
                s.charts[cIdx].templateId = nextTpl;
                if (s.charts[cIdx].spec) s.charts[cIdx].spec.targetTemplateId = nextTpl;
              }, 'Changement de template');
              onAction('slide-updated', { slideIndex: slideIdx });
            });
            card.appendChild(createField('Template', tplSelect));
          }

          // Polarité métier
          const polSelect = document.createElement('select');
          polSelect.id = 'kc-insp-pol-' + cIdx;
          polSelect.className = 'kc-insp-select';
          const curPol =
            ch.polarity ||
            (ch.spec && ch.spec.cognitiveFeatures && ch.spec.cognitiveFeatures.polarity) ||
            'NEUTRAL_CATEGORICAL';
          POLARITIES.forEach(function (p) {
            const o = document.createElement('option');
            o.value = p.value;
            o.textContent = p.label;
            if (p.value === curPol) o.selected = true;
            polSelect.appendChild(o);
          });
          polSelect.addEventListener('change', function () {
            const nextPol = polSelect.value;
            store.commit(function (draft) {
              const s = draft.slides[slideIdx];
              if (!s || !s.charts || !s.charts[cIdx]) return;
              s.charts[cIdx].polarity = nextPol;
              if (s.charts[cIdx].spec) {
                if (!s.charts[cIdx].spec.cognitiveFeatures) {
                  s.charts[cIdx].spec.cognitiveFeatures = {};
                }
                s.charts[cIdx].spec.cognitiveFeatures.polarity = nextPol;
              }
            }, 'Changement de polarité');
            onAction('slide-updated', { slideIndex: slideIdx });
          });
          card.appendChild(createField('Polarité métier', polSelect));

          // Options avancées dans un <details> natif
          const details = document.createElement('details');
          details.className = 'kc-insp-details';
          const summary = document.createElement('summary');
          summary.textContent = 'Options du graphique (focus, étiquettes, source)';
          details.appendChild(summary);

          const focusInput = document.createElement('input');
          focusInput.id = 'kc-insp-focus-' + cIdx;
          focusInput.type = 'text';
          focusInput.className = 'kc-insp-input';
          focusInput.placeholder = 'Catégorie ou série mise en avant';
          focusInput.value =
            ch.focus ||
            (ch.spec && ch.spec.cognitiveFeatures && ch.spec.cognitiveFeatures.highlight) ||
            '';
          focusInput.setAttribute('data-kc-insp-key', 'focus-' + cIdx);
          focusInput.addEventListener('change', function () {
            const v = focusInput.value.trim();
            store.commit(function (draft) {
              const s = draft.slides[slideIdx];
              if (!s || !s.charts || !s.charts[cIdx]) return;
              s.charts[cIdx].focus = v || null;
              if (s.charts[cIdx].spec) {
                if (!s.charts[cIdx].spec.cognitiveFeatures) {
                  s.charts[cIdx].spec.cognitiveFeatures = {};
                }
                if (v) s.charts[cIdx].spec.cognitiveFeatures.highlight = v;
                else delete s.charts[cIdx].spec.cognitiveFeatures.highlight;
              }
            }, 'Modification du focus');
            onAction('slide-updated', { slideIndex: slideIdx });
          });
          details.appendChild(createField('Focus', focusInput));

          // Étiquettes de valeur
          const dlWrap = document.createElement('label');
          dlWrap.className = 'kc-insp-check';
          const dlCheck = document.createElement('input');
          dlCheck.type = 'checkbox';
          dlCheck.checked = ch.showDataLabels !== false;
          dlCheck.addEventListener('change', function () {
            const on = dlCheck.checked;
            store.commit(function (draft) {
              const s = draft.slides[slideIdx];
              if (!s || !s.charts || !s.charts[cIdx]) return;
              s.charts[cIdx].showDataLabels = on;
              if (s.charts[cIdx].spec) {
                if (!s.charts[cIdx].spec.cognitiveFeatures) {
                  s.charts[cIdx].spec.cognitiveFeatures = {};
                }
                s.charts[cIdx].spec.cognitiveFeatures.showDataLabels = on;
              }
            }, 'Étiquettes de valeur');
            onAction('slide-updated', { slideIndex: slideIdx });
          });
          const dlText = document.createElement('span');
          dlText.textContent = 'Afficher les étiquettes de valeur';
          dlWrap.appendChild(dlCheck);
          dlWrap.appendChild(dlText);
          details.appendChild(dlWrap);

          // Source / Footnote
          const footInput = document.createElement('input');
          footInput.id = 'kc-insp-foot-' + cIdx;
          footInput.type = 'text';
          footInput.className = 'kc-insp-input';
          footInput.placeholder = 'Source : …';
          footInput.value =
            ch.footnote || (ch.spec && ch.spec.layout && ch.spec.layout.footnote) || '';
          footInput.setAttribute('data-kc-insp-key', 'footnote-' + cIdx);
          footInput.addEventListener('change', function () {
            const v = footInput.value.trim();
            store.commit(function (draft) {
              const s = draft.slides[slideIdx];
              if (!s || !s.charts || !s.charts[cIdx]) return;
              s.charts[cIdx].footnote = v || null;
              if (s.charts[cIdx].spec && s.charts[cIdx].spec.layout) {
                s.charts[cIdx].spec.layout.footnote = v || null;
              }
            }, 'Modification de la source');
            onAction('slide-updated', { slideIndex: slideIdx });
          });
          details.appendChild(createField('Source (note de bas)', footInput));

          card.appendChild(details);
          chartsSec.appendChild(card);
        });

        // Échelle commune sur comparaison
        if (slide.gabarit === 'comparaison' && charts.length === 2) {
          const scaleBox = document.createElement('div');
          scaleBox.className = 'kc-insp-info-box';
          const curMax = charts[0].valueAxisMax;
          const p = document.createElement('p');
          p.className = 'kc-insp-muted';
          p.textContent = curMax
            ? 'Échelle commune active : axe 0 → ' + curMax
            : 'Échelle commune inactive (renseigner le champ « Mesure » ci-dessus sur deux graphiques encodés par longueur).';
          scaleBox.appendChild(p);

          const syncScaleBtn = document.createElement('button');
          syncScaleBtn.type = 'button';
          syncScaleBtn.className = 'kc-btn kc-btn--subtle';
          syncScaleBtn.textContent = 'Recalculer l’échelle commune';
          syncScaleBtn.addEventListener('click', function () {
            store.commit(function (draft) {
              const s = draft.slides[slideIdx];
              if (!s || !Array.isArray(s.charts)) return;
              const commonMax =
                root.KitChartsDeckModel &&
                typeof root.KitChartsDeckModel.computeCommonMax === 'function'
                  ? root.KitChartsDeckModel.computeCommonMax(s)
                  : null;
              s.charts.forEach(function (ch) {
                ch.valueAxisMax = commonMax || null;
                if (ch.spec && ch.spec.cognitiveFeatures) {
                  if (commonMax) ch.spec.cognitiveFeatures.valueAxis = { max: commonMax };
                  else delete ch.spec.cognitiveFeatures.valueAxis;
                }
              });
            }, 'Recalcul échelle commune');
            onAction('slide-updated', { slideIndex: slideIdx });
          });
          scaleBox.appendChild(syncScaleBtn);
          chartsSec.appendChild(scaleBox);
        }

        frag.appendChild(chartsSec);
      }

      // 11. Notes de l'orateur (accès rapide même si le tiroir du bas est masqué)
      const notesInput = document.createElement('textarea');
      notesInput.id = 'kc-insp-notes';
      notesInput.className = 'kc-insp-textarea';
      notesInput.rows = 3;
      notesInput.value = slide.notes || '';
      notesInput.placeholder = 'Notes visibles par l’orateur uniquement…';
      notesInput.setAttribute('data-kc-insp-key', 'notes');
      notesInput.addEventListener('change', function () {
        const v = notesInput.value.trim();
        store.commit(function (draft) {
          if (draft.slides[slideIdx]) draft.slides[slideIdx].notes = v;
        }, 'Modification des notes');
        onAction('notes-updated', { slideIndex: slideIdx });
      });
      frag.appendChild(createField('Notes de l’orateur', notesInput));

      return frag;
    }

    function renderDiapositiveTab(slide, slideIdx) {
      const frag = document.createDocumentFragment();
      const state = store.getState();
      const catalog = typeof store.getCatalog === 'function' ? store.getCatalog() : null;
      const gabarits = catalog && Array.isArray(catalog.gabarits) ? catalog.gabarits : [];
      const meta = gabarits.find(function (g) {
        return g.id === slide.gabarit;
      });

      const gabBox = document.createElement('div');
      gabBox.className = 'kc-insp-section';
      const gabTitle = document.createElement('div');
      gabTitle.className = 'kc-insp-section-title';
      gabTitle.textContent = 'Gabarit : ' + (meta ? meta.name || meta.id : slide.gabarit);
      gabBox.appendChild(gabTitle);
      if (meta && meta.usage) {
        const usage = document.createElement('p');
        usage.className = 'kc-insp-muted';
        usage.textContent = meta.usage;
        gabBox.appendChild(usage);
      }
      const changeBtn = document.createElement('button');
      changeBtn.type = 'button';
      changeBtn.className = 'kc-btn kc-btn--primary';
      changeBtn.textContent = 'Changer de gabarit…';
      changeBtn.addEventListener('click', function () {
        onAction('change-gabarit', { slideIndex: slideIdx });
      });
      gabBox.appendChild(changeBtn);
      frag.appendChild(gabBox);

      // Options : Point clé, Annexe, Masquée
      const optsBox = document.createElement('div');
      optsBox.className = 'kc-insp-section';
      const optsTitle = document.createElement('div');
      optsTitle.className = 'kc-insp-section-title';
      optsTitle.textContent = 'Rôle dans le fil rouge';
      optsBox.appendChild(optsTitle);

      const makeCheck = function (labelText, checked, disabled, onChange) {
        const wrap = document.createElement('label');
        wrap.className = 'kc-insp-check';
        const inp = document.createElement('input');
        inp.type = 'checkbox';
        inp.checked = Boolean(checked);
        inp.disabled = Boolean(disabled);
        inp.addEventListener('change', function () {
          onChange(inp.checked);
        });
        const span = document.createElement('span');
        span.textContent = labelText;
        wrap.appendChild(inp);
        wrap.appendChild(span);
        return wrap;
      };

      optsBox.appendChild(
        makeCheck('Point clé (fil rouge)', slide.key, slide.structure, function (val) {
          store.commit(function (draft) {
            if (draft.slides[slideIdx]) draft.slides[slideIdx].key = val;
          }, 'Point clé');
          onAction('slide-updated', { slideIndex: slideIdx });
        })
      );

      optsBox.appendChild(
        makeCheck('Placer en annexe', slide.appendix, slide.structure, function (val) {
          store.commit(function (draft) {
            if (draft.slides[slideIdx]) draft.slides[slideIdx].appendix = val;
          }, 'Annexe');
          onAction('slide-updated', { slideIndex: slideIdx });
        })
      );

      optsBox.appendChild(
        makeCheck('Masquée en présentation et PDF', slide.hidden, false, function (val) {
          store.commit(
            function (draft) {
              if (draft.slides[slideIdx]) draft.slides[slideIdx].hidden = val;
            },
            val ? 'Masquer la diapositive' : 'Afficher la diapositive'
          );
          onAction('slide-updated', { slideIndex: slideIdx });
        })
      );

      frag.appendChild(optsBox);

      // Champ Section
      const secInput = document.createElement('input');
      secInput.id = 'kc-insp-section';
      secInput.type = 'text';
      secInput.className = 'kc-insp-input';
      secInput.value =
        slide.sectionTitle || (typeof slide.section === 'string' ? slide.section : '') || '';
      secInput.placeholder = 'Nom de la section';
      secInput.setAttribute('data-kc-insp-key', 'section');
      secInput.addEventListener('change', function () {
        const v = secInput.value.trim();
        store.commit(function (draft) {
          const s = draft.slides[slideIdx];
          if (!s) return;
          s.sectionTitle = v || null;
          s.section = v || null;
        }, 'Modification de la section');
        onAction('slide-updated', { slideIndex: slideIdx });
      });
      frag.appendChild(createField('Section', secInput));

      // Synchroniser Résumé & Conclusion
      const syncBox = document.createElement('div');
      syncBox.className = 'kc-insp-section';
      const syncBtn = document.createElement('button');
      syncBtn.type = 'button';
      syncBtn.className = 'kc-btn kc-btn--subtle';
      syncBtn.textContent = 'Synchroniser Résumé & Conclusion';
      syncBtn.title =
        'Recopier les titres des points clés dans les diapositives Résumé et Conclusion';
      syncBtn.addEventListener('click', function () {
        onAction('sync-thread', { slideIndex: slideIdx });
      });
      syncBox.appendChild(syncBtn);

      const quickRow = document.createElement('div');
      quickRow.className = 'kc-insp-btn-row';
      const dupBtn = document.createElement('button');
      dupBtn.type = 'button';
      dupBtn.className = 'kc-btn kc-btn--subtle';
      dupBtn.textContent = 'Dupliquer';
      dupBtn.addEventListener('click', function () {
        onAction('duplicate', { slideIndex: slideIdx });
      });
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'kc-btn kc-btn--danger';
      delBtn.textContent = 'Supprimer';
      delBtn.disabled = (state.slides || []).length <= 1;
      delBtn.addEventListener('click', function () {
        onAction('delete', { slideIndex: slideIdx });
      });
      quickRow.appendChild(dupBtn);
      quickRow.appendChild(delBtn);
      syncBox.appendChild(quickRow);
      frag.appendChild(syncBox);

      return frag;
    }

    function renderApparenceTab() {
      const box = document.createElement('div');
      box.className = 'kc-insp-appearance';
      if (
        root.KitChartsEditorAppearance &&
        typeof root.KitChartsEditorAppearance.renderPanel === 'function'
      ) {
        root.KitChartsEditorAppearance.renderPanel(box, {
          store,
          rootEl,
          onChanged: function () {
            onAction('style-changed');
          }
        });
      } else {
        const p = document.createElement('p');
        p.className = 'kc-insp-muted';
        p.textContent = 'Module Apparence non chargé.';
        box.appendChild(p);
      }
      return box;
    }

    function renderControlesTab() {
      const frag = document.createDocumentFragment();
      const issues =
        store &&
        root.KitChartsEditorChecks &&
        typeof root.KitChartsEditorChecks.auditDeck === 'function'
          ? root.KitChartsEditorChecks.auditDeck(
              store.getState(),
              rootEl,
              typeof store.getCatalog === 'function' ? store.getCatalog() : null
            )
          : [];

      const errorsCount = issues.filter(function (x) {
        return x.severity === 'error';
      }).length;
      const warnCount = issues.length - errorsCount;

      const summary = document.createElement('div');
      summary.className = 'kc-insp-checks-summary';
      if (!issues.length) {
        summary.classList.add('kc-insp-checks-summary--ok');
        summary.textContent = 'Conforme : aucune alerte cognitive ni débordement détecté.';
      } else {
        summary.textContent =
          (errorsCount ? errorsCount + ' erreur' + (errorsCount > 1 ? 's' : '') : '') +
          (errorsCount && warnCount ? ' · ' : '') +
          (warnCount ? warnCount + ' avertissement' + (warnCount > 1 ? 's' : '') : '');
      }
      frag.appendChild(summary);

      if (issues.length) {
        const ul = document.createElement('ul');
        ul.className = 'kc-insp-checks-list';
        issues.forEach(function (iss) {
          const li = document.createElement('li');
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'kc-check-item kc-check-item--' + iss.severity;

          const head = document.createElement('div');
          head.className = 'kc-check-head';
          const sev = document.createElement('span');
          sev.className = 'kc-check-sev';
          sev.textContent = iss.severity === 'error' ? 'Erreur' : 'Alerte';
          const meta = document.createElement('span');
          meta.className = 'kc-check-meta';
          meta.textContent = 'Diapo ' + (iss.slideIndex + 1) + ' · ' + iss.ruleId;
          head.appendChild(sev);
          head.appendChild(meta);

          const msg = document.createElement('div');
          msg.className = 'kc-check-msg';
          msg.textContent = iss.message;

          const fix = document.createElement('div');
          fix.className = 'kc-check-fix';
          fix.textContent = iss.fix;

          btn.appendChild(head);
          btn.appendChild(msg);
          btn.appendChild(fix);
          btn.addEventListener('click', function () {
            onGoTo(iss.slideIndex + 1);
          });

          li.appendChild(btn);
          ul.appendChild(li);
        });
        frag.appendChild(ul);
      }

      return frag;
    }

    function updateChecksBadge() {
      if (
        !store ||
        !root.KitChartsEditorChecks ||
        typeof root.KitChartsEditorChecks.auditDeck !== 'function'
      ) {
        checksBadge.hidden = true;
        return;
      }
      const issues = root.KitChartsEditorChecks.auditDeck(
        store.getState(),
        rootEl,
        typeof store.getCatalog === 'function' ? store.getCatalog() : null
      );
      if (!issues.length) {
        checksBadge.hidden = true;
        checksBadge.textContent = '';
        checksBadge.classList.remove('kc-insp-tab-badge--error');
      } else {
        const hasErr = issues.some(function (x) {
          return x.severity === 'error';
        });
        checksBadge.hidden = false;
        checksBadge.textContent = String(issues.length);
        checksBadge.classList.toggle('kc-insp-tab-badge--error', hasErr);
      }
    }

    function render(forceRebuild) {
      updateChecksBadge();
      if (!open || !store) return;

      const idx = getCurrentIndex();
      const slide = store.getSlide(idx);
      if (!slide) return;

      // Ne détruit pas le champ en cours de saisie dans l'inspecteur sur la même slide
      const activeEl = document.activeElement;
      const typingInside =
        !forceRebuild &&
        activeEl &&
        bodyEl.contains(activeEl) &&
        activeEl.matches('input, textarea, select') &&
        lastRenderedSlideId === slide.id;
      if (typingInside && activeTab === 'contenu') {
        return;
      }
      lastRenderedSlideId = slide.id;

      bodyEl.id = 'kc-insp-panel-' + activeTab;
      bodyEl.setAttribute('aria-labelledby', 'kc-insp-tab-' + activeTab);
      bodyEl.textContent = '';

      if (activeTab === 'contenu') bodyEl.appendChild(renderContenuTab(slide, idx));
      else if (activeTab === 'diapositive') bodyEl.appendChild(renderDiapositiveTab(slide, idx));
      else if (activeTab === 'apparence') bodyEl.appendChild(renderApparenceTab());
      else if (activeTab === 'controles') bodyEl.appendChild(renderControlesTab());
    }

    function openTab(tabId) {
      if (!tabButtons[tabId]) return;
      activeTab = tabId;
      TABS.forEach(function (t) {
        tabButtons[t.id].setAttribute('aria-selected', t.id === activeTab ? 'true' : 'false');
      });
      if (!open) toggle(true);
      else render(true);
    }

    function toggle(force) {
      const next = typeof force === 'boolean' ? force : !open;
      if (next === open) return;
      open = next;
      aside.hidden = !open;
      if (open) rootEl.setAttribute('data-kc-inspector-open', 'true');
      else rootEl.removeAttribute('data-kc-inspector-open');
      if (open) render(true);
      onToggleChange(open);
    }

    function isOpen() {
      return open;
    }

    return {
      render,
      toggle,
      isOpen,
      openTab
    };
  }

  root.KitChartsEditorInspector = { init };
})(globalThis);
