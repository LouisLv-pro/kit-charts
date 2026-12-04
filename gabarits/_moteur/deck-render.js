/**
 * @file gabarits/_moteur/deck-render.js
 * @description Moteur de re-rendu navigateur des diapositives kit-charts : destruction propre des
 * instances Chart.js, reconstruction via KitChartsChrome + KitChartsGabarits + window.KitCharts[id],
 * application dynamique des styles/thèmes (via KitChartsTheme.applyRootThemeVars), aperçu temps
 * réel pour le tableur, ajustement des chiffres-clés, devicePixelRatio et hydratation à l'ouverture.
 * Module UMD : navigateur (window.KitChartsDeckRender) et Node (module.exports).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.KitChartsDeckRender = api;
})(globalThis, function () {
  'use strict';

  const W = 1920;
  const ZOOM = 2;

  const POLARITY_METRIC_TYPE = {
    HIGHER_IS_BETTER: 'gain',
    LOWER_IS_BETTER: 'cost',
    NEUTRAL_CATEGORICAL: 'neutral'
  };
  const POLARITY_FIELD = {
    HIGHER_IS_BETTER: 'higher-is-better',
    LOWER_IS_BETTER: 'lower-is-better'
  };
  const SIGNED_BAR_TEMPLATES = new Set([
    'bar-chart-horizontal',
    'bar-chart-vertical',
    'lollipop-chart'
  ]);
  const FOCUS_BY_INDEX = new Set([
    'bar-chart-vertical',
    'bar-chart-horizontal',
    'lollipop-chart',
    'polar-area-chart',
    'pie-chart',
    'doughnut-chart',
    'box-plot',
    'violin-plot',
    'box-strip-plot'
  ]);
  const FOCUS_BY_SERIES = new Set(['slope-chart', 'multi-line-chart']);
  const NO_FOCUS = new Set(['aucun', 'aucune', 'none', '']);
  const POLARITY_FIELD_TEMPLATES = new Set([
    'kpi-standard',
    'kpi-bullet',
    'kpi-comparative',
    'kpi-composite',
    'kpi-distribution',
    'kpi-sparkline',
    'kpi-target'
  ]);

  let previewCounter = 0;

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normalizeText(text) {
    return String(text == null ? '' : text)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  function deepClone(obj) {
    if (obj === undefined || obj === null) return obj;
    return JSON.parse(JSON.stringify(obj));
  }

  function findTemplateMeta(templateId, catalog) {
    const list = (catalog && catalog.templates) || [];
    for (let i = 0; i < list.length; i++) {
      if (list[i] && list[i].id === templateId) return list[i];
    }
    return null;
  }

  function destroyChartsIn(el) {
    if (!el || typeof window === 'undefined' || !window.Chart || !window.Chart.getChart) return;
    const canvases = el.querySelectorAll('canvas');
    for (let i = 0; i < canvases.length; i++) {
      const ch = window.Chart.getChart(canvases[i]);
      if (ch && typeof ch.destroy === 'function') {
        try {
          ch.destroy();
        } catch (e) {
          // ignore cleanup failure
        }
      }
    }
  }

  // --- Préparation des données (polarité, focus, barres signées : parité avec compile-chart.js) --

  function applyPolarity(data, templateId, polarity) {
    const metricType = POLARITY_METRIC_TYPE[polarity];
    if (!metricType || !data || typeof data !== 'object' || Array.isArray(data)) return data;
    const out = Object.assign({}, data);
    if (out.metricType === undefined) out.metricType = metricType;
    if (
      POLARITY_FIELD_TEMPLATES.has(templateId) &&
      out.polarity === undefined &&
      POLARITY_FIELD[polarity]
    ) {
      out.polarity = POLARITY_FIELD[polarity];
    }
    if (Array.isArray(data.datasets)) {
      out.datasets = data.datasets.map(function (ds) {
        const hasValence =
          ds &&
          (ds.valence !== undefined || Array.isArray(ds.valences) || ds.direction !== undefined);
        return hasValence && ds.metricType === undefined
          ? Object.assign({}, ds, { metricType: metricType })
          : ds;
      });
    }
    return out;
  }

  function applyFocus(data, templateId, focus) {
    if (
      focus === null ||
      focus === undefined ||
      focus === false ||
      NO_FOCUS.has(normalizeText(focus))
    ) {
      return data;
    }
    if (!data || typeof data !== 'object' || !Array.isArray(data.datasets)) return data;
    const mode = FOCUS_BY_INDEX.has(templateId)
      ? 'index'
      : FOCUS_BY_SERIES.has(templateId)
        ? 'series'
        : null;
    if (!mode) return data;
    const wanted = normalizeText(focus);
    const candidates =
      mode === 'index'
        ? Array.isArray(data.labels)
          ? data.labels.map(String)
          : []
        : data.datasets.map(function (d) {
            return String((d && d.label) || '');
          });
    const at = candidates.findIndex(function (name) {
      return normalizeText(name) === wanted;
    });
    if (at < 0) return data;
    const out = Object.assign({}, data);
    if (mode === 'index') {
      out.datasets = data.datasets.map(function (d, i) {
        return i === 0 ? Object.assign({}, d, { focusIndex: at }) : d;
      });
    } else {
      out.datasets = data.datasets.map(function (d, i) {
        return Object.assign({}, d, { role: i === at ? 'focal' : 'context' });
      });
    }
    return out;
  }

  function applySignedValences(data, templateId, polarity) {
    if (!SIGNED_BAR_TEMPLATES.has(templateId) || !POLARITY_FIELD[polarity]) return data;
    if (!data || !Array.isArray(data.datasets) || data.datasets.length !== 1) return data;
    const ds = data.datasets[0];
    if (
      !ds ||
      !Array.isArray(ds.data) ||
      !ds.data.some(function (v) {
        return typeof v === 'number' && v < 0;
      })
    ) {
      return data;
    }
    const written = [
      'valences',
      'valence',
      'direction',
      'emphasisRoles',
      'roles',
      'emphasisRole',
      'role',
      'focusIndex',
      'backgroundColor'
    ];
    if (
      written.some(function (k) {
        return ds[k] !== undefined;
      })
    ) {
      return data;
    }
    const valences = ds.data.map(function (v) {
      return typeof v === 'number' ? Math.sign(v) : 0;
    });
    const metricType = ds.metricType || POLARITY_METRIC_TYPE[polarity];
    return Object.assign({}, data, {
      datasets: [Object.assign({}, ds, { valences: valences, metricType: metricType })]
    });
  }

  function buildChartFragment(chartEntry, ids, height, catalog) {
    const meta = findTemplateMeta(chartEntry.templateId, catalog);
    const rawHtml =
      (meta && meta.htmlTemplate) ||
      '<div id="{{CONTAINER_ID}}" class="kit-charts-card" data-template-id="' +
        escapeHtml(chartEntry.templateId) +
        '"><div class="kit-charts-canvas-wrap" style="position:relative;height:{{HEIGHT}}px;width:100%;"><canvas id="{{CANVAS_ID}}"></canvas></div></div>';
    const footnote =
      chartEntry.footnote ||
      (chartEntry.spec && chartEntry.spec.layout && chartEntry.spec.layout.footnote) ||
      '';
    const title =
      (chartEntry.spec && chartEntry.spec.layout && chartEntry.spec.layout.title) ||
      (meta && meta.name) ||
      chartEntry.templateId;
    const subtitle =
      (chartEntry.spec && chartEntry.spec.layout && chartEntry.spec.layout.subtitle) || '';
    const htmlSource = footnote
      ? rawHtml
      : rawHtml.replace(
          /[ \t]*<p class="kit-charts-footnote"[^>]*>\{\{FOOTNOTE\}\}<\/p>\r?\n?/g,
          ''
        );
    return htmlSource
      .replace(/\{\{CONTAINER_ID\}\}/g, escapeHtml(ids.containerId))
      .replace(/\{\{CANVAS_ID\}\}/g, escapeHtml(ids.canvasId))
      .replace(/\{\{TABLE_ID\}\}/g, escapeHtml(ids.tableId))
      .replace(/\{\{TITLE\}\}/g, escapeHtml(title))
      .replace(/\{\{SUBTITLE\}\}/g, escapeHtml(subtitle))
      .replace(/\{\{HEIGHT\}\}/g, escapeHtml(String(height)))
      .replace(/\{\{FOOTNOTE\}\}/g, escapeHtml(footnote));
  }

  function mountSingleChart(chartEntry, ids, themeName, catalog, commonMax) {
    const templateId = chartEntry.templateId;
    const meta = findTemplateMeta(templateId, catalog);
    const container = document.getElementById(ids.containerId);
    const setStatus = function (status, reason) {
      if (!container) return;
      container.setAttribute('data-kc-render', status);
      if (reason) container.setAttribute('data-kc-error', String(reason).slice(0, 500));
      else container.removeAttribute('data-kc-error');
    };
    try {
      const spec = chartEntry.spec || {};
      const polarity =
        chartEntry.polarity ||
        (spec.colorStrategy && spec.colorStrategy.metricPolarity) ||
        spec.metricPolarity ||
        null;
      const focus =
        chartEntry.focus !== undefined
          ? chartEntry.focus
          : spec.cognitiveFeatures && spec.cognitiveFeatures.focus !== undefined
            ? spec.cognitiveFeatures.focus
            : null;
      const showDataLabels =
        chartEntry.showDataLabels !== undefined
          ? chartEntry.showDataLabels
          : spec.cognitiveFeatures
            ? spec.cognitiveFeatures.showDataLabels
            : undefined;
      const footnote = chartEntry.footnote || (spec.layout && spec.layout.footnote) || '';

      let data =
        spec.formattedData !== undefined
          ? deepClone(spec.formattedData)
          : deepClone(spec.data || null);
      if (data && typeof data === 'object') {
        if (polarity) data = applyPolarity(data, templateId, polarity);
        if (focus !== null && focus !== undefined) data = applyFocus(data, templateId, focus);
        if (polarity) data = applySignedValences(data, templateId, polarity);
      }

      const mod =
        (typeof window !== 'undefined' && window.KitCharts && window.KitCharts[templateId]) || null;
      const isCard = Boolean(
        (meta && meta.isCard) || (mod && typeof mod.renderCard === 'function')
      );
      const isTable = Boolean(meta && meta.isTable);
      if (isCard && data && typeof data === 'object') {
        if (data.title === undefined && spec.layout && spec.layout.title)
          data.title = spec.layout.title;
        if (data.footnote === undefined && footnote) data.footnote = footnote;
      }

      if (
        container &&
        window.KitChartsTheme &&
        typeof window.KitChartsTheme.applyThemeToContainer === 'function'
      ) {
        window.KitChartsTheme.applyThemeToContainer(container, themeName);
      }

      const chartOpts = Object.assign({}, spec.options || {}, {
        colorStrategy: Object.assign({}, spec.colorStrategy || {}, {
          themeName: themeName,
          metricPolarity: polarity || undefined
        }),
        cognitiveFeatures: Object.assign({}, spec.cognitiveFeatures || {}, {
          focus: focus !== null ? focus : undefined,
          showDataLabels: showDataLabels
        }),
        metricPolarity: polarity || undefined,
        showDataLabels: showDataLabels,
        layout: Object.assign({}, spec.layout || {}, { footnote: footnote })
      });

      const renderTargetId = isTable ? ids.tableId : ids.canvasId;
      let chartInstance = null;
      if (mod && typeof mod.renderCard === 'function') {
        chartInstance = mod.renderCard(ids.containerId, data, themeName);
      } else if (mod && typeof mod.createChart === 'function') {
        chartInstance = mod.createChart(renderTargetId, data, themeName, chartOpts);
      } else {
        throw new Error('module du template ' + templateId + ' introuvable');
      }

      const axisMax =
        typeof commonMax === 'number' && isFinite(commonMax)
          ? commonMax
          : typeof chartEntry.valueAxisMax === 'number' && isFinite(chartEntry.valueAxisMax)
            ? chartEntry.valueAxisMax
            : null;
      const canvas = document.getElementById(ids.canvasId);
      if (axisMax !== null && canvas && window.Chart && window.Chart.getChart) {
        const sharedChart = window.Chart.getChart(canvas);
        if (sharedChart && sharedChart.options && sharedChart.options.scales) {
          const valueAxis = sharedChart.options.indexAxis === 'y' ? 'x' : 'y';
          if (sharedChart.options.scales[valueAxis]) {
            sharedChart.options.scales[valueAxis].max = axisMax;
            sharedChart.update('none');
          }
        }
      }

      const invalid = container && container.querySelector('[data-kc-invalid]');
      if (invalid) {
        setStatus('invalid', invalid.getAttribute('data-kc-invalid'));
        return { ok: false, chart: chartInstance, error: invalid.getAttribute('data-kc-invalid') };
      }
      const host = document.getElementById(renderTargetId);
      const chartOk = Boolean(
        canvas && window.Chart && window.Chart.getChart && window.Chart.getChart(canvas)
      );
      const domOk = Boolean(host && host.tagName !== 'CANVAS' && host.children.length > 0);
      const cardOk = Boolean(isCard && container && container.children.length > 0);
      if (chartOk || domOk || cardOk) {
        setStatus('ok');
        return { ok: true, chart: chartInstance, error: null };
      }
      setStatus('error', 'rendu vide : aucun graphique, aucun DOM');
      return { ok: false, chart: chartInstance, error: 'rendu vide' };
    } catch (err) {
      const msg = err && err.message ? err.message : String(err);
      setStatus('error', msg);
      return { ok: false, chart: null, error: msg };
    }
  }

  // --- Annotation des champs modifiables en place (WYSIWYG) ------------------------------------

  function annotateEditableFields(sectionEl, slide) {
    if (!sectionEl || !slide) return;
    const g = slide.gabarit;
    const titleEl = sectionEl.querySelector('[data-kc-role="title"]');
    if (titleEl) titleEl.setAttribute('data-kc-field', 'title');

    if (g === 'couverture') {
      const coverSub = sectionEl.querySelector('.kc-cover-subtitle');
      if (coverSub) coverSub.setAttribute('data-kc-field', 'subtitle');
      const byline = sectionEl.querySelector('.kc-cover-byline');
      if (byline) byline.setAttribute('data-kc-field', 'byline');
    } else if (g === 'intercalaire') {
      const partEl = sectionEl.querySelector('.kc-struct > p[data-kc-role="text"]');
      if (partEl) partEl.setAttribute('data-kc-field', 'partLabel');
    } else if (g === 'resume' || g === 'sommaire') {
      const lis = sectionEl.querySelectorAll('.kc-struct-list > li');
      for (let i = 0; i < lis.length; i++) {
        lis[i].setAttribute('data-kc-field', 'items.' + i);
      }
    } else if (g === 'conclusion') {
      const cols = sectionEl.querySelectorAll('.kc-struct-col');
      const hasItems = Array.isArray(slide.items) && slide.items.length > 0;
      const hasActions = Array.isArray(slide.actions) && slide.actions.length > 0;
      if (hasItems && cols[0]) {
        const itemLis = cols[0].querySelectorAll('.kc-struct-list > li');
        for (let i = 0; i < itemLis.length; i++) {
          itemLis[i].setAttribute('data-kc-field', 'items.' + i);
        }
      }
      const actionCol = hasItems ? cols[1] : cols[0];
      if (hasActions && actionCol) {
        const actionLis = actionCol.querySelectorAll('.kc-struct-list > li');
        for (let i = 0; i < actionLis.length; i++) {
          actionLis[i].setAttribute('data-kc-field', 'actions.' + i);
        }
      }
    } else {
      const subEl = sectionEl.querySelector('.kc-head [data-kc-role="note"]');
      if (subEl) subEl.setAttribute('data-kc-field', 'subtitle');
      const commentEl = sectionEl.querySelector('.kc-comment');
      if (commentEl) commentEl.setAttribute('data-kc-field', 'comment');
      const cap1 = sectionEl.querySelector('.kc-compare-caption--1');
      if (cap1) cap1.setAttribute('data-kc-field', 'captions.0');
      const cap2 = sectionEl.querySelector('.kc-compare-caption--2');
      if (cap2) cap2.setAttribute('data-kc-field', 'captions.1');
      if (g === 'rangee-kpi') {
        const slots = sectionEl.querySelectorAll('.kc-kpi-slot');
        for (let i = 0; i < slots.length; i++) {
          slots[i].setAttribute('data-kc-chart-index', String(i));
        }
      } else {
        const zones = sectionEl.querySelectorAll('.kc-slide-chart');
        for (let i = 0; i < zones.length; i++) {
          zones[i].setAttribute('data-kc-chart-index', String(i));
        }
      }
    }
  }

  // --- Construction d'une <section> de diapositive ---------------------------------------------

  function buildSlideSection(slide, index, state, catalog, styleMeta) {
    const n = index + 1;
    const total = state.slides.length;
    const Model = window.KitChartsDeckModel;
    const charts = Array.isArray(slide.charts) ? slide.charts : [];
    const chartIdsList = [];
    const chartFragments = charts.map(function (ch, ci) {
      const ids = {
        containerId: 'diapo-' + n + '-graphique-' + (ci + 1),
        canvasId: 'diapo-' + n + '-canvas-' + (ci + 1),
        tableId: 'diapo-' + n + '-graphique-' + (ci + 1) + '-table'
      };
      chartIdsList.push(ids);
      const zone = Model
        ? Model.zoneFor(styleMeta, slide.gabarit, ci, Boolean(slide.comment))
        : { x: 120, y: 270, w: 1680, h: 680 };
      const hasFoot = Boolean(
        ch.footnote || (ch.spec && ch.spec.layout && ch.spec.layout.footnote)
      );
      const height =
        slide.gabarit === 'tableau'
          ? Math.max(200, Math.round(zone.h - (hasFoot ? 32 : 0)))
          : Model
            ? Model.chartHeight(zone, hasFoot)
            : Math.max(100, Math.round(zone.h / 2 - (hasFoot ? 32 : 0)));
      return buildChartFragment(ch, ids, height, catalog);
    });

    const slideView = {
      n: n,
      total: total,
      gabarit: slide.gabarit,
      title: slide.title,
      subtitle: slide.subtitle,
      comment: slide.comment,
      notes: slide.notes,
      charts: chartFragments,
      captions: slide.captions || [],
      items: slide.items || [],
      actions: slide.actions || [],
      partLabel: slide.partLabel || null,
      sectionTitle: slide.sectionTitle || null,
      author: slide.gabarit === 'couverture' ? state.author : null,
      date: slide.gabarit === 'couverture' ? state.date : null,
      deckTitle: state.title || ''
    };

    const isDarkStyle = Boolean(styleMeta && styleMeta.mode === 'sombre');
    const resolvedLogo =
      (isDarkStyle
        ? state.logoDarkDataUri || state.logoLightDataUri
        : state.logoLightDataUri || state.logoDarkDataUri) ||
      state.logoDataUri ||
      null;
    const gctx = {
      esc: escapeHtml,
      brand: {
        name: (state.brand && state.brand.name) || '',
        logoDataUri: resolvedLogo,
        footer: (state.brand && state.brand.footer) || null
      }
    };

    const chromeHtml =
      window.KitChartsChrome && typeof window.KitChartsChrome.renderChrome === 'function'
        ? window.KitChartsChrome.renderChrome(slideView, gctx)
        : '';
    const gabaritMod = window.KitChartsGabarits && window.KitChartsGabarits[slide.gabarit];
    const bodyHtml =
      gabaritMod && typeof gabaritMod.render === 'function'
        ? gabaritMod.render(slideView, gctx)
        : '';

    const section = document.createElement('section');
    section.className = 'kc-slide kc-slide--' + slide.gabarit;
    section.id = 'diapo-' + n;
    section.setAttribute('data-kc-slide', String(n));
    section.setAttribute('data-kc-gabarit', slide.gabarit);
    const density = Model ? Model.computeDensity(slide) : 1;
    section.setAttribute('data-kc-density', String(density));
    if (!slide.structure && slide.subtitle && String(slide.subtitle).trim()) {
      section.setAttribute('data-kc-subtitle', '');
    }
    if (slide.hidden) {
      section.setAttribute('data-kc-hidden', 'true');
    }
    section.tabIndex = -1;
    const label =
      n === 1
        ? slide.title || ''
        : 'Diapositive ' + n + ' sur ' + total + ' : ' + (slide.title || '');
    section.setAttribute('aria-label', label);

    section.innerHTML =
      chromeHtml +
      bodyHtml +
      '<template class="kc-slide-notes">' +
      escapeHtml(typeof slide.notes === 'string' ? slide.notes : '') +
      '</template>';

    annotateEditableFields(section, slide);

    return { section: section, chartIdsList: chartIdsList };
  }

  function mountSlideCharts(slide, chartIdsList, themeName, catalog) {
    const Model = window.KitChartsDeckModel;
    const commonMax = Model ? Model.computeCommonMax(slide) : null;
    const charts = Array.isArray(slide.charts) ? slide.charts : [];
    charts.forEach(function (ch, ci) {
      const ids = chartIdsList[ci];
      if (ids) mountSingleChart(ch, ids, themeName, catalog, commonMax);
    });
  }

  // --- Ajustement chiffres-clés & netteté devicePixelRatio -------------------------------------

  function boxSize(el) {
    if (!el || !el.clientWidth) return null;
    const cs = window.getComputedStyle(el);
    const w =
      el.clientWidth - parseFloat(cs.paddingLeft || '0') - parseFloat(cs.paddingRight || '0');
    const h =
      el.clientHeight - parseFloat(cs.paddingTop || '0') - parseFloat(cs.paddingBottom || '0');
    return w > 0 && h > 0 ? { w: w, h: h } : null;
  }

  function applyRatios(rootEl, currentOneBased, scale) {
    if (!rootEl || !window.Chart || typeof window.Chart.getChart !== 'function') return;
    const scaler = rootEl.querySelector('[data-kc-scaler]');
    let effectiveScale = scale;
    if (!(effectiveScale > 0)) {
      effectiveScale = scaler ? scaler.getBoundingClientRect().width / W : 1;
      if (!(effectiveScale > 0)) effectiveScale = 1;
    }
    const base = window.devicePixelRatio || 1;
    const sharp = Math.max(base, base * effectiveScale * ZOOM);
    const slides = rootEl.querySelectorAll('section[data-kc-slide]');
    const current =
      typeof currentOneBased === 'number' && currentOneBased >= 1 ? currentOneBased : 1;
    for (let i = 0; i < slides.length; i++) {
      const sec = slides[i];
      const target = Math.abs(i + 1 - current) <= 1 ? sharp : base;
      const canvases = sec.querySelectorAll('canvas');
      for (let j = 0; j < canvases.length; j++) {
        const canvas = canvases[j];
        const chart = window.Chart.getChart(canvas);
        const size = boxSize(canvas.parentNode);
        if (!chart || !size) continue;
        if (chart.options.responsive !== false) {
          chart.options.responsive = false;
          chart.update('none');
        }
        chart.options.devicePixelRatio = target;
        chart.resize(size.w, size.h);
      }
    }
  }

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
    return { num: num, size: size };
  }

  function fitKeyFigures(slideEl) {
    if (!slideEl || !slideEl.classList) return;
    if (slideEl.classList.contains('kc-slide--chiffre-cle')) {
      const card = slideEl.querySelector('[data-template-id="kpi-standard"] > .kpi-card');
      const title = slideEl.querySelector('[data-kc-role="title"]');
      const floor = title ? (1.5 * parseFloat(window.getComputedStyle(title).fontSize)) / ZOOM : 0;
      fitSingleKpi(card, 4, floor, null);
    } else if (slideEl.classList.contains('kc-slide--rangee-kpi')) {
      const cards = Array.prototype.slice.call(
        slideEl.querySelectorAll('[data-template-id="kpi-standard"] > .kpi-card')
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
    } else if (slideEl.classList.contains('kc-slide--kpi-graphique')) {
      const hero = slideEl.querySelector('.kc-kpi-hero');
      const heroCard = hero && hero.querySelector('[data-template-id="kpi-standard"] > .kpi-card');
      fitSingleKpi(heroCard, 2, 24, hero);
    }
  }

  // --- API publique de re-rendu ----------------------------------------------------------------

  function activeStyleMeta(store) {
    const state = store.getState();
    const stylesCatalog = store.getStylesCatalog();
    const styles = (stylesCatalog && stylesCatalog.styles) || {};
    return styles[state.style] || styles[stylesCatalog && stylesCatalog.activeStyleId] || null;
  }

  function currentSlideIndex(rootEl) {
    const cur = rootEl && rootEl.querySelector('section[data-kc-slide][aria-current="true"]');
    const n = cur ? Number(cur.getAttribute('data-kc-slide')) : 1;
    return n >= 1 ? n : 1;
  }

  function renderAll(store, rootEl) {
    if (!store || !rootEl) return;
    const state = store.getState();
    const catalog = store.getCatalog();
    const styleMeta = activeStyleMeta(store);
    const scaler = rootEl.querySelector('[data-kc-scaler]');
    if (!scaler) return;

    const prevCurrent = currentSlideIndex(rootEl);
    destroyChartsIn(scaler);
    scaler.innerHTML = '';

    const mounted = [];
    let totalCharts = 0;
    const slides = Array.isArray(state.slides) ? state.slides : [];
    const clampedCurrent = slides.length ? Math.min(slides.length, Math.max(1, prevCurrent)) : 1;

    slides.forEach(function (slide, idx) {
      const built = buildSlideSection(slide, idx, state, catalog, styleMeta);
      if (idx + 1 === clampedCurrent) built.section.setAttribute('aria-current', 'true');
      scaler.appendChild(built.section);
      totalCharts += Array.isArray(slide.charts) ? slide.charts.length : 0;
      mounted.push({ slide: slide, chartIdsList: built.chartIdsList, section: built.section });
    });

    rootEl.setAttribute('data-kc-page', String(totalCharts));

    mounted.forEach(function (item) {
      mountSlideCharts(item.slide, item.chartIdsList, state.theme, catalog);
    });

    const activeSection = mounted[clampedCurrent - 1] && mounted[clampedCurrent - 1].section;
    if (activeSection) fitKeyFigures(activeSection);
    applyRatios(rootEl, clampedCurrent);
  }

  function renderSlideAt(store, rootEl, index) {
    if (!store || !rootEl) return;
    const state = store.getState();
    const slides = Array.isArray(state.slides) ? state.slides : [];
    const slide = slides[index];
    if (!slide) return;
    const scaler = rootEl.querySelector('[data-kc-scaler]');
    if (!scaler) return;
    const existing = scaler.querySelectorAll('section[data-kc-slide]')[index];
    if (!existing) {
      renderAll(store, rootEl);
      return;
    }

    const wasCurrent = existing.getAttribute('aria-current') === 'true';
    destroyChartsIn(existing);

    const catalog = store.getCatalog();
    const styleMeta = activeStyleMeta(store);
    const built = buildSlideSection(slide, index, state, catalog, styleMeta);
    if (wasCurrent) built.section.setAttribute('aria-current', 'true');
    scaler.replaceChild(built.section, existing);

    const totalCharts = slides.reduce(function (acc, s) {
      return acc + (Array.isArray(s.charts) ? s.charts.length : 0);
    }, 0);
    rootEl.setAttribute('data-kc-page', String(totalCharts));

    mountSlideCharts(slide, built.chartIdsList, state.theme, catalog);
    if (wasCurrent) fitKeyFigures(built.section);
    applyRatios(rootEl, currentSlideIndex(rootEl));
  }

  function applyStyleAndTheme(store, rootEl) {
    if (!store || !rootEl) return;
    const state = store.getState();
    const Model = window.KitChartsDeckModel;
    const styleMeta = activeStyleMeta(store);
    const themeName = state.theme || 'colorbrewer-accessible';
    const themeTokens =
      window.KitChartsTheme &&
      window.KitChartsTheme.THEMES &&
      window.KitChartsTheme.THEMES[themeName]
        ? window.KitChartsTheme.THEMES[themeName]
        : window.KitChartsTheme && typeof window.KitChartsTheme.getThemeTokens === 'function'
          ? window.KitChartsTheme.getThemeTokens(themeName)
          : {};

    let chartFont = null;
    if (styleMeta && Model) {
      const vars = Model.computeStylePalette(styleMeta, themeTokens, state.brand);
      const fonts = Model.computeFontStacks(styleMeta, state.brand);
      chartFont = fonts.chart;

      const faceRules = [];
      const styleFaces = Array.isArray(styleMeta.fontFaces) ? styleMeta.fontFaces : [];
      styleFaces.forEach(function (f) {
        if (!f || !f.dataUri) return;
        faceRules.push(
          '@font-face { font-family: "' +
            f.family +
            '"; src: url(' +
            f.dataUri +
            ') format("woff2"); font-weight: ' +
            f.weight +
            '; font-style: normal; font-display: block; }'
        );
      });
      const brandFaces =
        state.brand && Array.isArray(state.brand.fontFaces) ? state.brand.fontFaces : [];
      brandFaces.forEach(function (f) {
        if (!f || !f.dataUri) return;
        faceRules.push(
          '@font-face { font-family: "' +
            f.family +
            '"; src: url(' +
            f.dataUri +
            ') format("' +
            (f.format || 'woff2') +
            '"); font-weight: ' +
            f.weight +
            '; font-style: normal; font-display: block; }'
        );
      });

      const dsLines = Object.keys(vars).map(function (k) {
        return '  --ds-' + k + ': ' + vars[k] + ';';
      });
      dsLines.push('  --ds-font-heading: ' + fonts.heading + ';');
      dsLines.push('  --ds-font-body: ' + fonts.body + ';');

      const cssText = faceRules
        .concat([
          'body,\n.kc-deck[data-kc-style] {\n' + dsLines.join('\n') + '\n}',
          Model.buildZonesCss(styleMeta),
          styleMeta.css || ''
        ])
        .join('\n');

      let activeStyleEl = document.getElementById('kc-active-style');
      if (!activeStyleEl) {
        activeStyleEl = document.createElement('style');
        activeStyleEl.id = 'kc-active-style';
        document.head.appendChild(activeStyleEl);
      }
      activeStyleEl.textContent = cssText;
      rootEl.setAttribute('data-kc-style', styleMeta.id);
    }

    if (window.KitChartsTheme && typeof window.KitChartsTheme.applyRootThemeVars === 'function') {
      window.KitChartsTheme.applyRootThemeVars(themeName, chartFont);
    }
    if (
      window.KitChartsDeckStyle &&
      typeof window.KitChartsDeckStyle.setActiveStyle === 'function' &&
      styleMeta
    ) {
      window.KitChartsDeckStyle.setActiveStyle(styleMeta, themeName);
    }

    renderAll(store, rootEl);
  }

  function renderChartPreview(containerEl, chartEntry, themeName, styleMeta, catalog) {
    if (!containerEl || !chartEntry) return { ok: false, chart: null, error: 'conteneur absent' };
    destroyChartsIn(containerEl);
    containerEl.innerHTML = '';

    previewCounter += 1;
    const ids = {
      containerId: 'kc-preview-box-' + previewCounter,
      canvasId: 'kc-preview-canvas-' + previewCounter,
      tableId: 'kc-preview-table-' + previewCounter
    };
    const height = Math.max(220, Math.round((containerEl.clientHeight || 320) - 24));
    containerEl.innerHTML = buildChartFragment(chartEntry, ids, height, catalog);

    if (
      styleMeta &&
      window.KitChartsDeckStyle &&
      typeof window.KitChartsDeckStyle.setActiveStyle === 'function'
    ) {
      window.KitChartsDeckStyle.setActiveStyle(styleMeta, themeName);
    }
    return mountSingleChart(
      chartEntry,
      ids,
      themeName || 'colorbrewer-accessible',
      catalog,
      chartEntry.valueAxisMax
    );
  }

  function captureSlideClone(slideEl) {
    if (!slideEl) return null;
    const clone = slideEl.cloneNode(true);
    clone.removeAttribute('id');
    clone.removeAttribute('aria-current');
    clone.removeAttribute('tabindex');

    const origCanvases = slideEl.querySelectorAll('canvas');
    const cloneCanvases = clone.querySelectorAll('canvas');
    for (let i = 0; i < origCanvases.length && i < cloneCanvases.length; i++) {
      const srcCanvas = origCanvases[i];
      const dstCanvas = cloneCanvases[i];
      try {
        const img = document.createElement('img');
        img.src = srcCanvas.toDataURL('image/png');
        img.alt = srcCanvas.getAttribute('aria-label') || '';
        img.className = dstCanvas.className;
        img.style.cssText = dstCanvas.style.cssText;
        img.style.width = (srcCanvas.clientWidth || srcCanvas.width) + 'px';
        img.style.height = (srcCanvas.clientHeight || srcCanvas.height) + 'px';
        img.style.display = 'block';
        if (dstCanvas.parentNode) dstCanvas.parentNode.replaceChild(img, dstCanvas);
      } catch (e) {
        // canvas illisible : laissé tel quel
      }
    }

    // Retire tout attribut d'édition ou id dupliqué dans le clone
    const withEditable = clone.querySelectorAll('[contenteditable]');
    for (let i = 0; i < withEditable.length; i++) {
      withEditable[i].removeAttribute('contenteditable');
    }
    const withId = clone.querySelectorAll('[id]');
    for (let i = 0; i < withId.length; i++) {
      withId[i].removeAttribute('id');
    }
    return clone;
  }

  function hydrateIfEdited(store, rootEl) {
    if (!store || !rootEl) return false;
    const state = store.getState();
    if (!state || state.edited !== true) return false;
    applyStyleAndTheme(store, rootEl);
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.setAttribute('data-kc-hydrated', 'true');
    }
    return true;
  }

  return {
    renderAll: renderAll,
    renderSlideAt: renderSlideAt,
    applyStyleAndTheme: applyStyleAndTheme,
    renderChartPreview: renderChartPreview,
    fitKeyFigures: fitKeyFigures,
    applyRatios: applyRatios,
    captureSlideClone: captureSlideClone,
    hydrateIfEdited: hydrateIfEdited,
    annotateEditableFields: annotateEditableFields
  };
});
