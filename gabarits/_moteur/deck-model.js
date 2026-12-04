/**
 * @file gabarits/_moteur/deck-model.js
 * @description Modèle canonique, magasin réactif avec historique Undo/Redo (>= 150 états),
 * parité WCAG AA/AAA avec deck-style.js, calcul de densité et d'échelle commune,
 * détection des chiffres perdus et analyse/validation des fragments JSON collés.
 * Module UMD : navigateur (window.KitChartsDeckModel) et Node (module.exports).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.KitChartsDeckModel = api;
})(globalThis, function () {
  'use strict';

  const MAX_UNDO = 200;
  const MIN_CONTRAST = 4.5;
  const PANEL_TINT = 0.06;
  const FOOTNOTE_PX = 32;

  const STRUCTURE_GABARITS = new Set([
    'couverture',
    'resume',
    'sommaire',
    'intercalaire',
    'conclusion'
  ]);
  const PROOF_GABARITS = new Set([
    'graphique',
    'graphique-commentaire',
    'comparaison',
    'chiffre-cle',
    'rangee-kpi',
    'kpi-graphique',
    'tableau'
  ]);
  const ALL_GABARITS = new Set([...STRUCTURE_GABARITS, ...PROOF_GABARITS]);
  const COMMENT_BAND_GABARITS = new Set(['comparaison', 'rangee-kpi', 'tableau']);
  const KPI_FAMILY = '00-kpi-card';
  const TABLE_FAMILY = '09-tableaux-dataviz';
  const STACKED_TEMPLATES = new Set(['stacked-bar-chart']);
  const NORMALIZED_AXIS_TEMPLATES = new Set(['stacked-bar-100']);
  const LENGTH_ENCODED_TEMPLATES = new Set([
    'bar-chart-vertical',
    'bar-chart-horizontal',
    'grouped-bar-chart',
    'stacked-bar-chart',
    'stacked-bar-100',
    'bar-target-overlay',
    'lollipop-chart',
    'bullet-chart',
    'kpi-bullet',
    'pareto-chart',
    'waterfall-chart',
    'kpi-distribution'
  ]);

  let slideSeq = 1;

  function deepClone(obj) {
    if (obj === undefined) return undefined;
    return JSON.parse(JSON.stringify(obj));
  }

  function nextSlideId() {
    slideSeq += 1;
    return 's-new-' + slideSeq;
  }

  function findTemplateMeta(templateId, catalog) {
    if (!templateId || !catalog || !Array.isArray(catalog.templates)) return null;
    for (let i = 0; i < catalog.templates.length; i++) {
      if (catalog.templates[i] && catalog.templates[i].id === templateId) {
        return catalog.templates[i];
      }
    }
    return null;
  }

  function templateFamily(templateId, catalog) {
    const meta = findTemplateMeta(templateId, catalog);
    if (meta && meta.family) return meta.family;
    if (typeof templateId === 'string') {
      if (templateId.indexOf('kpi-') === 0) return KPI_FAMILY;
      if (templateId.indexOf('table-') === 0) return TABLE_FAMILY;
    }
    return null;
  }

  // --- Couleurs & contraste WCAG 2.2 (parité exacte avec validate-chart.js / deck-style.js) -----

  function parseColor(colorStr) {
    if (!colorStr || typeof colorStr !== 'string') return { r: 0, g: 0, b: 0, a: 1 };
    const str = colorStr.trim();
    if (str.charAt(0) === '#') {
      let hex = str.slice(1);
      if (hex.length === 3 || hex.length === 4) {
        hex = hex
          .split('')
          .map(function (c) {
            return c + c;
          })
          .join('');
      }
      if (hex.length >= 6) {
        const r = parseInt(hex.substring(0, 2), 16) || 0;
        const g = parseInt(hex.substring(2, 4), 16) || 0;
        const b = parseInt(hex.substring(4, 6), 16) || 0;
        const a = hex.length === 8 ? parseInt(hex.substring(6, 8), 16) / 255 : 1;
        return { r: r, g: g, b: b, a: a };
      }
    }
    if (str.indexOf('rgb') === 0) {
      const matches = str.match(/[\d.]+/g);
      if (matches && matches.length >= 3) {
        const parsedAlpha = matches.length >= 4 ? Number(matches[3]) : 1;
        return {
          r: Number(matches[0]) || 0,
          g: Number(matches[1]) || 0,
          b: Number(matches[2]) || 0,
          a: Number.isFinite(parsedAlpha) ? parsedAlpha : 1
        };
      }
    }
    const named = {
      white: { r: 255, g: 255, b: 255, a: 1 },
      black: { r: 0, g: 0, b: 0, a: 1 },
      transparent: { r: 0, g: 0, b: 0, a: 0 }
    };
    return named[str.toLowerCase()] || { r: 15, g: 23, b: 42, a: 1 };
  }

  function getRelativeLuminance(rgb) {
    const lin = function (v) {
      const c = v / 255;
      return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * lin(rgb.r) + 0.7152 * lin(rgb.g) + 0.0722 * lin(rgb.b);
  }

  function getContrastRatio(color1, color2) {
    const lum1 = getRelativeLuminance(parseColor(color1));
    const lum2 = getRelativeLuminance(parseColor(color2));
    const brightest = Math.max(lum1, lum2);
    const darkest = Math.min(lum1, lum2);
    return (brightest + 0.05) / (darkest + 0.05);
  }

  function mixHex(a, b, t) {
    const ca = parseColor(a);
    const cb = parseColor(b);
    const ch = function (va, vb) {
      return Math.round(va * (1 - t) + vb * t)
        .toString(16)
        .padStart(2, '0');
    };
    return ('#' + ch(ca.r, cb.r) + ch(ca.g, cb.g) + ch(ca.b, cb.b)).toUpperCase();
  }

  function suggestContrastVariant(fg, bg, minContrast) {
    const floor =
      typeof minContrast === 'number' && Number.isFinite(minContrast) && minContrast > 0
        ? minContrast
        : MIN_CONTRAST;
    const target = getContrastRatio('#FFFFFF', bg) >= getContrastRatio('#000000', bg) ? 255 : 0;
    const rgb = parseColor(fg);
    const channels = [rgb.r, rgb.g, rgb.b];
    const hex = function (t) {
      return (
        '#' +
        channels
          .map(function (c) {
            return Math.round(c + (target - c) * t)
              .toString(16)
              .padStart(2, '0');
          })
          .join('')
          .toUpperCase()
      );
    };
    for (let step = 0; step <= 100; step++) {
      const candidate = hex(step / 100);
      if (getContrastRatio(candidate, bg) >= floor) return candidate;
    }
    return hex(1);
  }

  function readable(color, bg, minContrast) {
    const floor =
      typeof minContrast === 'number' && Number.isFinite(minContrast) && minContrast > 0
        ? minContrast
        : MIN_CONTRAST;
    return getContrastRatio(color, bg) >= floor ? color : suggestContrastVariant(color, bg, floor);
  }

  /**
   * Calcule les variables --ds-* avec parité exacte avec deck-style.js:palette().
   */
  function computeStylePalette(styleMeta, themeTokens, brand) {
    const style = styleMeta || {};
    const tokens = themeTokens || {};
    const minContrast =
      typeof style.minContrast === 'number' &&
      Number.isFinite(style.minContrast) &&
      style.minContrast > 0
        ? style.minContrast
        : MIN_CONTRAST;
    const C = brand && brand.colors ? brand.colors : null;
    const paper = C && C.background ? C.background : tokens.bg || '#FFFFFF';
    const ink = readable(
      C && C.text ? C.text : tokens.textPrimary || '#0F172A',
      paper,
      minContrast
    );
    const accent =
      C && (C.accent || C.primary)
        ? C.accent || C.primary
        : (tokens.emphasis && tokens.emphasis.focal) ||
          (tokens.palette && tokens.palette[0]) ||
          '#2B8CBE';
    const themeBg = tokens.bg || '#FFFFFF';
    const title = C
      ? getContrastRatio(C.primary, themeBg) >= minContrast
        ? C.primary
        : readable(C.text, themeBg, minContrast)
      : readable(tokens.textPrimary || '#0F172A', themeBg, minContrast);
    const solid = C ? C.primary : style.solid === 'accent' ? accent : style.solid || null;
    const panel = mixHex(themeBg, tokens.textPrimary || '#0F172A', PANEL_TINT);
    const vars = {
      paper: paper,
      ink: ink,
      'ink-soft': readable(mixHex(ink, paper, 0.38), paper, minContrast),
      title: title,
      accent: accent,
      'accent-text': readable(C ? C.primary : accent, paper, minContrast),
      panel: panel,
      'panel-ink': readable(tokens.textPrimary || '#0F172A', panel, minContrast),
      'panel-muted': readable(tokens.textMuted || '#64748B', panel, minContrast),
      'panel-title': readable(title, panel, minContrast),
      'proof-muted': readable(tokens.textMuted || '#64748B', themeBg, minContrast)
    };
    if (solid) {
      vars.solid = solid;
      const white = getContrastRatio('#FFFFFF', solid);
      const black = getContrastRatio('#000000', solid);
      vars['on-solid'] =
        white >= minContrast
          ? '#FFFFFF'
          : black >= minContrast
            ? '#000000'
            : white >= black
              ? '#FFFFFF'
              : '#000000';
    }
    return vars;
  }

  function computeFontStacks(styleMeta, brand) {
    const fonts = (styleMeta && styleMeta.fonts) || {
      heading: { family: 'sans-serif', fallback: 'system-ui, sans-serif' },
      body: { family: 'sans-serif', fallback: 'system-ui, sans-serif' }
    };
    const of = function (role) {
      const f = fonts[role] || { family: 'sans-serif', fallback: 'system-ui, sans-serif' };
      const base = '"' + f.family + '", ' + f.fallback;
      const own = brand && brand.fonts ? brand.fonts[role] : null;
      return own ? '"' + own + '", ' + base : base;
    };
    const bodyFam = String((fonts.body && fonts.body.family) || 'sans-serif').replace(/'/g, '');
    const bodyFb = (fonts.body && fonts.body.fallback) || 'system-ui, sans-serif';
    return {
      heading: of('heading'),
      body: of('body'),
      chart: "'" + bodyFam + "', " + bodyFb
    };
  }

  function zoneFor(styleMeta, gabarit, i, hasComment) {
    const zones = (styleMeta && styleMeta.zones && styleMeta.zones[gabarit]) || [];
    const z = zones[i] || zones[0] || { x: 120, y: 270, w: 1680, h: 680 };
    const band =
      COMMENT_BAND_GABARITS.has(gabarit) && hasComment
        ? (styleMeta && styleMeta.commentBand) || 0
        : 0;
    return { x: z.x, y: z.y, w: z.w, h: z.h - band };
  }

  function chartHeight(zone, hasFootnote) {
    return Math.max(100, Math.round((zone ? zone.h : 680) / 2 - (hasFootnote ? FOOTNOTE_PX : 0)));
  }

  function buildZonesCss(styleMeta) {
    const rules = [];
    const allZones = (styleMeta && styleMeta.zones) || {};
    Object.keys(allZones).forEach(function (gabarit) {
      const zones = allZones[gabarit] || [];
      zones.forEach(function (z, i) {
        const target = zones.length > 1 ? '.kc-slide-chart--' + (i + 1) : '.kc-slide-chart';
        rules.push(
          '.kc-slide--' +
            gabarit +
            ' ' +
            target +
            ' { left: ' +
            z.x +
            'px; top: ' +
            z.y +
            'px; --zw: ' +
            z.w +
            'px; --zh: ' +
            z.h +
            'px; }'
        );
      });
      if (COMMENT_BAND_GABARITS.has(gabarit) && styleMeta && styleMeta.commentBand) {
        const minH = Math.min.apply(
          null,
          zones.map(function (z) {
            return z.h;
          })
        );
        const h = minH - styleMeta.commentBand;
        rules.push(
          '.kc-slide--' + gabarit + ':has(.kc-comment) .kc-slide-chart { --zh: ' + h + 'px; }'
        );
      }
    });
    return rules.join('\n');
  }

  // --- Densité (parité exacte avec deck-style.js:densityOf) ------------------------------------

  function computeDensity(slide, subtitleOverride) {
    const e = slide || {};
    const subtitle = subtitleOverride !== undefined ? subtitleOverride : e.subtitle;
    const len = function (s) {
      return typeof s === 'string' ? s.trim().length : 0;
    };
    const level = function (v, a, b) {
      return v > b ? 3 : v > a ? 2 : 1;
    };
    const isStruct =
      e.structure !== undefined ? Boolean(e.structure) : STRUCTURE_GABARITS.has(e.gabarit);
    if (!isStruct) {
      const t = len(e.title);
      const c = len(e.comment);
      const s = len(subtitle);
      return Math.max(
        level(t, 55, 80),
        level(c, 110, 180),
        level(s, 60, 100),
        level(t + c + s, 230, 350)
      );
    }
    if (e.gabarit === 'couverture' || e.gabarit === 'intercalaire') {
      return level(len(e.title), 30, 60);
    }
    const items = (Array.isArray(e.items) ? e.items : []).concat(
      Array.isArray(e.actions) ? e.actions : []
    );
    const longest = items.reduce(function (m, item) {
      return Math.max(m, len(item));
    }, 0);
    if (e.gabarit === 'sommaire') {
      return Math.max(level(items.length, 4, 6), level(longest, 40, 70));
    }
    return level(longest, 50, 90);
  }

  // --- Échelle commune (parité exacte avec deck.js:niceMax / valueMax) -------------------------

  function niceMax(v) {
    if (!(v > 0)) return v;
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    const steps = [1, 1.2, 1.25, 1.5, 2, 2.5, 3, 4, 4.5, 5, 6, 7, 7.5, 8, 9, 10];
    let step = 10;
    for (let i = 0; i < steps.length; i++) {
      if (steps[i] * p >= v - 1e-9) {
        step = steps[i];
        break;
      }
    }
    return Number((step * p).toPrecision(12));
  }

  function valueMax(specOrChart) {
    const spec =
      specOrChart && specOrChart.spec && !specOrChart.formattedData
        ? specOrChart.spec
        : specOrChart;
    if (!spec) return null;
    const fd = spec.formattedData || spec.data;
    if (!fd || !Array.isArray(fd.datasets) || !fd.datasets.length) return null;
    const num = function (v) {
      if (typeof v === 'number') return v;
      if (v && typeof v === 'object') return Number(v.y !== undefined ? v.y : v.x);
      return Number(v);
    };
    const tplId = spec.targetTemplateId || (specOrChart && specOrChart.templateId);
    if (STACKED_TEMPLATES.has(tplId)) {
      const n = Math.max.apply(
        null,
        fd.datasets.map(function (d) {
          return Array.isArray(d.data) ? d.data.length : 0;
        })
      );
      let max = -Infinity;
      for (let i = 0; i < n; i++) {
        let sum = 0;
        for (let j = 0; j < fd.datasets.length; j++) {
          const d = fd.datasets[j];
          const val = Array.isArray(d.data) ? num(d.data[i]) : 0;
          sum += Math.max(0, isFinite(val) ? val : 0);
        }
        max = Math.max(max, sum);
      }
      return isFinite(max) ? max : null;
    }
    let best = -Infinity;
    let found = false;
    fd.datasets.forEach(function (d) {
      if (!Array.isArray(d.data)) return;
      d.data.forEach(function (v) {
        const x = num(v);
        if (isFinite(x)) {
          found = true;
          if (x > best) best = x;
        }
      });
    });
    return found ? best : null;
  }

  function computeCommonMax(slide) {
    if (!slide || slide.gabarit !== 'comparaison') return null;
    if (!slide.measure || !String(slide.measure).trim()) return null;
    const charts = Array.isArray(slide.charts) ? slide.charts : [];
    if (charts.length !== 2) return null;
    const t0 =
      charts[0] && (charts[0].templateId || (charts[0].spec && charts[0].spec.targetTemplateId));
    const t1 =
      charts[1] && (charts[1].templateId || (charts[1].spec && charts[1].spec.targetTemplateId));
    if (!t0 || t0 !== t1) return null;
    if (!LENGTH_ENCODED_TEMPLATES.has(t0) || NORMALIZED_AXIS_TEMPLATES.has(t0)) return null;
    const m0 = valueMax(charts[0]);
    const m1 = valueMax(charts[1]);
    if (m0 === null || m1 === null) return null;
    return niceMax(Math.max(m0, m1));
  }

  // --- Création / conversion de diapositives et graphiques par défaut --------------------------

  function defaultDataForTemplate(templateId) {
    if (templateId === 'kpi-standard') {
      return {
        title: 'Indicateur clé',
        value: 142,
        unit: 'k€',
        delta: 12.4,
        deltaLabel: '+12,4 %',
        comparison: 'vs période précédente',
        metricType: 'gain'
      };
    }
    if (
      templateId === 'bar-chart-vertical' ||
      templateId === 'bar-chart-horizontal' ||
      templateId === 'lollipop-chart' ||
      templateId === 'pie-chart' ||
      templateId === 'doughnut-chart' ||
      templateId === 'polar-area-chart'
    ) {
      return {
        labels: ['Catégorie A', 'Catégorie B', 'Catégorie C', 'Catégorie D'],
        datasets: [{ label: 'Valeur', data: [42, 68, 54, 31] }]
      };
    }
    if (templateId === 'line-chart' || templateId === 'area-chart') {
      return {
        labels: ['T1', 'T2', 'T3', 'T4'],
        datasets: [{ label: 'Série A', data: [120, 145, 162, 188] }]
      };
    }
    if (
      templateId === 'grouped-bar-chart' ||
      templateId === 'stacked-bar-chart' ||
      templateId === 'stacked-bar-100' ||
      templateId === 'multi-line-chart' ||
      templateId === 'stacked-area-chart'
    ) {
      return {
        labels: ['T1', 'T2', 'T3', 'T4'],
        datasets: [
          { label: 'Série A', data: [40, 52, 61, 74] },
          { label: 'Série B', data: [35, 41, 48, 55] }
        ]
      };
    }
    // null autorisé : déclenche DEFAULT_DATA natif pour chacun des 73 templates (y compris
    // treemap, sankey, choropleth-map, candlestick, tableaux dataviz, KPI avancés, etc.)
    return null;
  }

  function createDefaultChartEntry(templateId, catalog, labelOverride) {
    const id = templateId || 'bar-chart-vertical';
    const fam = templateFamily(id, catalog);
    const formattedData = defaultDataForTemplate(id);
    if (formattedData && fam === KPI_FAMILY && labelOverride) {
      formattedData.title = labelOverride;
    }
    const polarity = 'HIGHER_IS_BETTER';
    const showDataLabels = fam !== KPI_FAMILY && fam !== TABLE_FAMILY;
    return {
      templateId: id,
      spec: {
        targetTemplateId: id,
        layout: {
          title: labelOverride || 'Graphique',
          footnote: ''
        },
        colorStrategy: {
          metricPolarity: polarity
        },
        cognitiveFeatures: {
          showDataLabels: showDataLabels
        },
        formattedData: formattedData
      },
      polarity: polarity,
      focus: null,
      showDataLabels: showDataLabels,
      footnote: '',
      valueAxisMax: null
    };
  }

  function createDefaultSlide(gabaritId, templateId, catalog) {
    const g = ALL_GABARITS.has(gabaritId) ? gabaritId : 'graphique';
    const isStruct = STRUCTURE_GABARITS.has(g);
    const base = {
      id: nextSlideId(),
      gabarit: g,
      structure: isStruct,
      hidden: false,
      section: null,
      sectionTitle: null,
      appendix: false,
      key: false,
      title: 'Nouvelle diapositive',
      subtitle: null,
      measure: null,
      comment: null,
      notes: '',
      partLabel: null,
      items: [],
      actions: [],
      captions: [],
      charts: []
    };

    if (g === 'couverture') {
      base.title = 'Titre de la présentation';
      base.subtitle = 'Sous-titre ou contexte';
      return base;
    }
    if (g === 'resume') {
      base.title = 'En résumé';
      base.items = ['Premier constat clé à retenir', 'Deuxième constat clé'];
      return base;
    }
    if (g === 'sommaire') {
      base.title = 'Sommaire';
      base.items = ['Première partie', 'Deuxième partie', 'Troisième partie'];
      return base;
    }
    if (g === 'intercalaire') {
      base.title = 'Nouvelle section';
      base.partLabel = 'Section';
      return base;
    }
    if (g === 'conclusion') {
      base.title = 'À retenir';
      base.items = ['Message clé de synthèse'];
      base.actions = ['Action prioritaire à engager'];
      return base;
    }

    // Gabarits de preuve
    const tplFam = templateId ? templateFamily(templateId, catalog) : null;
    if (g === 'chiffre-cle') {
      const kpiTpl = tplFam === KPI_FAMILY ? templateId : 'kpi-standard';
      base.title = 'L’indicateur progresse de 12 % sur la période';
      base.measure = 'Indicateur clé';
      base.comment = 'Contexte et explication du chiffre clé.';
      base.charts = [createDefaultChartEntry(kpiTpl, catalog, base.measure)];
      return base;
    }
    if (g === 'rangee-kpi') {
      const kpiTpl = tplFam === KPI_FAMILY ? templateId : 'kpi-standard';
      base.title = 'Les trois indicateurs clés progressent sur la période';
      base.captions = ['Indicateur 1', 'Indicateur 2', 'Indicateur 3'];
      base.charts = base.captions.map(function (cap) {
        return createDefaultChartEntry(kpiTpl, catalog, cap);
      });
      return base;
    }
    if (g === 'kpi-graphique') {
      const kpiTpl = tplFam === KPI_FAMILY ? templateId : 'kpi-standard';
      const detailTpl =
        templateId && tplFam !== KPI_FAMILY && tplFam !== TABLE_FAMILY ? templateId : 'line-chart';
      base.title = 'La hausse trimestrielle porte l’indicateur à 142 k€';
      base.subtitle = 'En k€';
      base.measure = 'Indicateur clé';
      base.charts = [
        createDefaultChartEntry(kpiTpl, catalog, base.measure),
        createDefaultChartEntry(detailTpl, catalog, 'Évolution')
      ];
      return base;
    }
    if (g === 'tableau') {
      const tblTpl = tplFam === TABLE_FAMILY ? templateId : 'table-standard';
      base.title = 'Synthèse détaillée par segment';
      base.subtitle = 'Valeurs consolidées';
      base.charts = [createDefaultChartEntry(tblTpl, catalog, 'Tableau')];
      return base;
    }
    if (g === 'comparaison') {
      const cmpTpl = templateId && tplFam !== TABLE_FAMILY ? templateId : 'bar-chart-vertical';
      base.title = 'La série A devance la série B sur les quatre trimestres';
      base.subtitle = 'En unités';
      base.measure = 'Indicateur';
      base.captions = ['Série A', 'Série B'];
      base.charts = [
        createDefaultChartEntry(cmpTpl, catalog, 'Série A'),
        createDefaultChartEntry(cmpTpl, catalog, 'Série B')
      ];
      const max = computeCommonMax(base);
      if (max !== null) {
        base.charts[0].valueAxisMax = max;
        base.charts[1].valueAxisMax = max;
      }
      return base;
    }
    if (g === 'graphique-commentaire') {
      const tpl = templateId || 'bar-chart-vertical';
      base.title = 'La catégorie B mène nettement le classement';
      base.subtitle = 'En unités';
      base.comment = 'Point clé qui guide la lecture du graphique ci-contre.';
      base.charts = [createDefaultChartEntry(tpl, catalog, base.title)];
      return base;
    }
    // graphique
    const tpl = templateId || 'bar-chart-vertical';
    base.title = 'La catégorie B mène nettement le classement';
    base.subtitle = 'En unités';
    base.charts = [createDefaultChartEntry(tpl, catalog, base.title)];
    return base;
  }

  function convertSlideGabarit(slide, newGabaritId, catalog) {
    const g = ALL_GABARITS.has(newGabaritId) ? newGabaritId : 'graphique';
    const next = deepClone(slide || createDefaultSlide(g, null, catalog));
    const isStruct = STRUCTURE_GABARITS.has(g);
    next.gabarit = g;
    next.structure = isStruct;
    next.items = Array.isArray(next.items) ? next.items : [];
    next.actions = Array.isArray(next.actions) ? next.actions : [];
    next.captions = Array.isArray(next.captions) ? next.captions : [];
    next.charts = Array.isArray(next.charts) ? next.charts : [];

    if (isStruct) {
      next.charts = [];
      if (g === 'resume' && !next.items.length) {
        next.items = [next.comment || next.title || 'Premier constat clé'];
      }
      if (g === 'sommaire' && !next.items.length) {
        next.items = ['Première partie', 'Deuxième partie'];
      }
      if (g === 'conclusion' && !next.items.length && !next.actions.length) {
        next.actions = ['Action prioritaire à engager'];
      }
      if (g === 'intercalaire' && !next.partLabel) {
        next.partLabel = 'Section';
      }
      return next;
    }

    const isKpiChart = function (c) {
      return c && templateFamily(c.templateId, catalog) === KPI_FAMILY;
    };
    const isTableChart = function (c) {
      return c && templateFamily(c.templateId, catalog) === TABLE_FAMILY;
    };

    if (g === 'graphique') {
      next.comment = null;
      next.charts = next.charts.length
        ? [next.charts[0]]
        : [createDefaultChartEntry('bar-chart-vertical', catalog, next.title)];
    } else if (g === 'graphique-commentaire') {
      if (!next.comment || !String(next.comment).trim()) {
        next.comment = 'Point clé qui guide la lecture du graphique ci-contre.';
      }
      next.charts = next.charts.length
        ? [next.charts[0]]
        : [createDefaultChartEntry('bar-chart-vertical', catalog, next.title)];
    } else if (g === 'chiffre-cle') {
      const kpi = next.charts.find(isKpiChart);
      next.charts = [
        kpi || createDefaultChartEntry('kpi-standard', catalog, next.measure || 'Indicateur')
      ];
    } else if (g === 'tableau') {
      const tbl = next.charts.find(isTableChart);
      next.charts = [tbl || createDefaultChartEntry('table-standard', catalog, next.title)];
    } else if (g === 'comparaison') {
      if (next.charts.length >= 2) {
        next.charts = [next.charts[0], next.charts[1]];
      } else if (next.charts.length === 1) {
        next.charts = [next.charts[0], deepClone(next.charts[0])];
      } else {
        next.charts = [
          createDefaultChartEntry('bar-chart-vertical', catalog, 'Série A'),
          createDefaultChartEntry('bar-chart-vertical', catalog, 'Série B')
        ];
      }
      if (next.captions.length < 2) {
        next.captions = [next.captions[0] || 'Série A', next.captions[1] || 'Série B'];
      }
    } else if (g === 'rangee-kpi') {
      const kpis = next.charts.filter(isKpiChart).slice(0, 4);
      while (kpis.length < 2) {
        kpis.push(
          createDefaultChartEntry('kpi-standard', catalog, 'Indicateur ' + (kpis.length + 1))
        );
      }
      next.charts = kpis;
      while (next.captions.length < kpis.length) {
        next.captions.push('Indicateur ' + (next.captions.length + 1));
      }
    } else if (g === 'kpi-graphique') {
      const kpi =
        next.charts.find(isKpiChart) ||
        createDefaultChartEntry('kpi-standard', catalog, next.measure || 'Indicateur clé');
      const other =
        next.charts.find(function (c) {
          return !isKpiChart(c) && !isTableChart(c);
        }) || createDefaultChartEntry('line-chart', catalog, 'Évolution');
      next.charts = [kpi, other];
    }
    return next;
  }

  // --- Magasin d'état avec Undo / Redo ---------------------------------------------------------

  function createStore(initialState, catalog, stylesCatalog) {
    let state = deepClone(initialState || { version: 1, slides: [] });
    const past = [];
    const future = [];
    let savedSnapshot = JSON.stringify(state);
    let dirty = false;
    const listeners = new Set();

    function notify(label) {
      const payload = { state: state, label: label || '', dirty: dirty };
      listeners.forEach(function (fn) {
        fn(payload);
      });
    }

    function pushPast(snapshot) {
      past.push(snapshot);
      if (past.length > MAX_UNDO) past.shift();
    }

    return {
      getState: function () {
        return state;
      },
      getCatalog: function () {
        return catalog || { gabarits: [], templates: [] };
      },
      getStylesCatalog: function () {
        return stylesCatalog || { activeStyleId: state.style || 'editorial', styles: {} };
      },
      getSlide: function (index) {
        if (!Array.isArray(state.slides)) return null;
        return state.slides[index] || null;
      },
      commit: function (mutatorFn, label) {
        const beforeJson = JSON.stringify(state);
        const draft = deepClone(state);
        const returned = typeof mutatorFn === 'function' ? mutatorFn(draft) : draft;
        const next = returned && typeof returned === 'object' ? returned : draft;
        const afterJson = JSON.stringify(next);
        if (afterJson === beforeJson) return false;
        pushPast(state);
        future.length = 0;
        state = next;
        dirty = afterJson !== savedSnapshot;
        notify(label || 'edit');
        return true;
      },
      replaceState: function (newState, label) {
        const next = deepClone(newState);
        const afterJson = JSON.stringify(next);
        if (afterJson === JSON.stringify(state)) return false;
        pushPast(state);
        future.length = 0;
        state = next;
        dirty = afterJson !== savedSnapshot;
        notify(label || 'replace');
        return true;
      },
      undo: function () {
        if (!past.length) return false;
        future.push(state);
        state = past.pop();
        dirty = JSON.stringify(state) !== savedSnapshot;
        notify('undo');
        return true;
      },
      redo: function () {
        if (!future.length) return false;
        past.push(state);
        state = future.pop();
        dirty = JSON.stringify(state) !== savedSnapshot;
        notify('redo');
        return true;
      },
      canUndo: function () {
        return past.length > 0;
      },
      canRedo: function () {
        return future.length > 0;
      },
      subscribe: function (fn) {
        if (typeof fn !== 'function') return function () {};
        listeners.add(fn);
        return function () {
          listeners.delete(fn);
        };
      },
      markSaved: function () {
        savedSnapshot = JSON.stringify(state);
        dirty = false;
        notify('saved');
      },
      isDirty: function () {
        return dirty;
      }
    };
  }

  // --- Détection de chiffres perdus (garde-fou au remplacement JSON) ---------------------------

  const NUM_RE = /(?<![A-Za-zÀ-ÖØ-öø-ÿ0-9])-?\d+(?:[\s\u00A0\u202F]\d{3})*(?:[.,]\d+)?%?/g;

  function normalizeNumToken(raw) {
    const s = String(raw || '')
      .replace(/[\s\u00A0\u202F]/g, '')
      .replace(',', '.')
      .replace(/%$/, '');
    const n = Number(s);
    if (!Number.isFinite(n)) return null;
    return String(n);
  }

  function collectNumbersFromValue(val, outMap) {
    if (val === null || val === undefined) return;
    if (typeof val === 'number') {
      if (Number.isFinite(val)) {
        const key = String(val);
        if (!outMap.has(key)) outMap.set(key, String(val));
      }
      return;
    }
    if (typeof val === 'string') {
      const matches = val.match(NUM_RE);
      if (matches) {
        matches.forEach(function (m) {
          const key = normalizeNumToken(m);
          if (key !== null && !outMap.has(key)) outMap.set(key, m.trim());
        });
      }
      return;
    }
    if (Array.isArray(val)) {
      val.forEach(function (item) {
        collectNumbersFromValue(item, outMap);
      });
      return;
    }
    if (typeof val === 'object') {
      Object.keys(val).forEach(function (k) {
        if (k === 'id' || k === 'version' || k === 'height' || k === 'valueAxisMax') return;
        collectNumbersFromValue(val[k], outMap);
      });
    }
  }

  function extractNumbers(slide) {
    const found = new Map();
    if (!slide || typeof slide !== 'object') return [];
    [
      slide.title,
      slide.subtitle,
      slide.comment,
      slide.items,
      slide.actions,
      slide.captions
    ].forEach(function (field) {
      collectNumbersFromValue(field, found);
    });
    if (Array.isArray(slide.charts)) {
      slide.charts.forEach(function (ch) {
        if (!ch) return;
        if (ch.footnote) collectNumbersFromValue(ch.footnote, found);
        const fd = ch.spec && (ch.spec.formattedData || ch.spec.data);
        if (fd) collectNumbersFromValue(fd, found);
      });
    }
    return Array.from(found.values());
  }

  function findLostNumbers(oldSlide, newSlides, otherSlides) {
    const oldMap = new Map();
    if (oldSlide) {
      extractNumbers(oldSlide).forEach(function (raw) {
        const key = normalizeNumToken(raw);
        if (key !== null && !oldMap.has(key)) oldMap.set(key, raw);
      });
    }
    const keptKeys = new Set();
    const pool = (Array.isArray(newSlides) ? newSlides : []).concat(
      Array.isArray(otherSlides) ? otherSlides : []
    );
    pool.forEach(function (s) {
      extractNumbers(s).forEach(function (raw) {
        const key = normalizeNumToken(raw);
        if (key !== null) keptKeys.add(key);
      });
    });
    const lost = [];
    oldMap.forEach(function (display, key) {
      if (!keptKeys.has(key)) lost.push(display);
    });
    return lost;
  }

  // --- Analyse & validation des fragments JSON collés ------------------------------------------

  function extractJsonBlocks(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return [];
    const blocks = [];

    // 1. Essai direct
    try {
      blocks.push(JSON.parse(text));
      return blocks;
    } catch (e) {
      // poursuit l'extraction depuis la prose / les blocs markdown
    }

    // 2. Blocs clôturés ```json ... ```
    const fenceRe = /```(?:json)?\s*([\s\S]*?)```/gi;
    let m;
    while ((m = fenceRe.exec(text))) {
      const inner = m[1].trim();
      if (!inner) continue;
      try {
        blocks.push(JSON.parse(inner));
      } catch (e) {
        // peut contenir plusieurs objets dans un même bloc clôturé
        scanBalancedJson(inner, blocks);
      }
    }
    if (blocks.length) return blocks;

    // 3. Objets ou tableaux équilibrés dans de la prose libre
    scanBalancedJson(text, blocks);
    return blocks;
  }

  function scanBalancedJson(text, out) {
    const n = text.length;
    let i = 0;
    while (i < n) {
      const ch = text[i];
      if (ch !== '{' && ch !== '[') {
        i++;
        continue;
      }
      const open = ch;
      const close = ch === '{' ? '}' : ']';
      let depth = 0;
      let inStr = false;
      let end = -1;
      for (let j = i; j < n; j++) {
        const c = text[j];
        if (inStr) {
          if (c === '\\') j++;
          else if (c === '"') inStr = false;
          continue;
        }
        if (c === '"') {
          inStr = true;
          continue;
        }
        if (c === open) depth++;
        else if (c === close) {
          depth--;
          if (depth === 0) {
            end = j;
            break;
          }
        }
      }
      if (end > i) {
        const slice = text.slice(i, end + 1);
        try {
          out.push(JSON.parse(slice));
          i = end + 1;
          continue;
        } catch (e) {
          // pas du JSON valide : avance d'un caractère
        }
      }
      i++;
    }
  }

  function parsePastedJson(rawText) {
    const blocks = extractJsonBlocks(rawText);
    if (!blocks.length) {
      return { ok: false, error: 'Aucun bloc JSON valide trouvé dans le texte collé.', blocks: [] };
    }
    if (blocks.length === 1) {
      return { ok: true, data: blocks[0], blocks: blocks };
    }
    // Fusionne plusieurs blocs de diapositives ou fragments en un seul fragment kit-charts-slides
    const mergedSlides = [];
    let allSlideLike = true;
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (b && typeof b === 'object' && Array.isArray(b.slides)) {
        b.slides.forEach(function (s) {
          mergedSlides.push(s);
        });
      } else if (Array.isArray(b)) {
        b.forEach(function (s) {
          mergedSlides.push(s);
        });
      } else if (b && typeof b === 'object' && (b.gabarit || b.targetTemplateId || b.title)) {
        mergedSlides.push(b);
      } else {
        allSlideLike = false;
      }
    }
    if (allSlideLike && mergedSlides.length) {
      return {
        ok: true,
        data: { format: 'kit-charts-slides', version: 1, slides: mergedSlides },
        blocks: blocks
      };
    }
    return { ok: true, data: blocks[0], blocks: blocks };
  }

  function normalizeSlideObject(raw, catalog, errors, indexLabel) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      errors.push(indexLabel + ' : une diapositive doit être un objet.');
      return null;
    }
    // Accepte aussi une spec graphique directement dans la liste de slides
    if ((raw.targetTemplateId || raw.templateId) && !raw.gabarit) {
      const wrapped = specToSlide(raw, catalog, errors, indexLabel);
      return wrapped;
    }
    const g =
      raw.gabarit || (Array.isArray(raw.charts) && raw.charts.length ? 'graphique' : 'resume');
    if (!ALL_GABARITS.has(g)) {
      errors.push(indexLabel + ' : gabarit inconnu « ' + g + ' ».');
      return null;
    }
    const knownTemplates =
      catalog && Array.isArray(catalog.templates)
        ? new Set(
            catalog.templates.map(function (t) {
              return t.id;
            })
          )
        : null;
    const charts = Array.isArray(raw.charts)
      ? raw.charts.map(function (c, ci) {
          if (!c || typeof c !== 'object') {
            errors.push(indexLabel + '.charts[' + ci + '] : objet graphique attendu.');
            return null;
          }
          const tplId = c.templateId || (c.spec && c.spec.targetTemplateId) || c.targetTemplateId;
          if (!tplId) {
            errors.push(indexLabel + '.charts[' + ci + '] : templateId manquant.');
            return null;
          }
          if (knownTemplates && knownTemplates.size > 0 && !knownTemplates.has(tplId)) {
            errors.push(indexLabel + '.charts[' + ci + '] : template inconnu « ' + tplId + ' ».');
            return null;
          }
          const spec = c.spec
            ? deepClone(c.spec)
            : {
                targetTemplateId: tplId,
                layout: c.layout || { title: raw.title || 'Graphique', footnote: c.footnote || '' },
                colorStrategy: c.colorStrategy || {
                  metricPolarity: c.polarity || 'HIGHER_IS_BETTER'
                },
                cognitiveFeatures: c.cognitiveFeatures || {
                  focus: c.focus || undefined,
                  showDataLabels: c.showDataLabels
                },
                formattedData: c.formattedData !== undefined ? deepClone(c.formattedData) : null
              };
          if (!spec.targetTemplateId) spec.targetTemplateId = tplId;
          return {
            templateId: tplId,
            spec: spec,
            polarity:
              c.polarity ||
              (spec.colorStrategy && spec.colorStrategy.metricPolarity) ||
              'HIGHER_IS_BETTER',
            focus:
              c.focus !== undefined
                ? c.focus
                : spec.cognitiveFeatures && spec.cognitiveFeatures.focus !== undefined
                  ? spec.cognitiveFeatures.focus
                  : null,
            showDataLabels:
              c.showDataLabels !== undefined
                ? c.showDataLabels
                : spec.cognitiveFeatures
                  ? spec.cognitiveFeatures.showDataLabels
                  : undefined,
            footnote: c.footnote || (spec.layout && spec.layout.footnote) || '',
            valueAxisMax: typeof c.valueAxisMax === 'number' ? c.valueAxisMax : null
          };
        })
      : [];

    return {
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : nextSlideId(),
      gabarit: g,
      structure: STRUCTURE_GABARITS.has(g),
      hidden: Boolean(raw.hidden),
      section: raw.section || null,
      sectionTitle: raw.sectionTitle || null,
      appendix: Boolean(raw.appendix),
      key: Boolean(raw.key),
      title: typeof raw.title === 'string' ? raw.title : 'Sans titre',
      subtitle: raw.subtitle != null ? String(raw.subtitle) : null,
      measure: raw.measure != null ? String(raw.measure) : null,
      comment: raw.comment != null ? String(raw.comment) : null,
      notes: typeof raw.notes === 'string' ? raw.notes : '',
      partLabel: raw.partLabel != null ? String(raw.partLabel) : null,
      items: Array.isArray(raw.items) ? raw.items.map(String) : [],
      actions: Array.isArray(raw.actions) ? raw.actions.map(String) : [],
      captions: Array.isArray(raw.captions) ? raw.captions.map(String) : [],
      charts: charts.filter(Boolean)
    };
  }

  function specToSlide(spec, catalog, errors, label) {
    const tplId = spec.targetTemplateId || spec.templateId;
    const knownTemplates =
      catalog && Array.isArray(catalog.templates)
        ? new Set(
            catalog.templates.map(function (t) {
              return t.id;
            })
          )
        : null;
    if (!tplId || (knownTemplates && knownTemplates.size > 0 && !knownTemplates.has(tplId))) {
      errors.push((label || 'spec') + ' : template inconnu « ' + String(tplId || '') + ' ».');
      return null;
    }
    const fam = templateFamily(tplId, catalog);
    const gabarit =
      fam === KPI_FAMILY ? 'chiffre-cle' : fam === TABLE_FAMILY ? 'tableau' : 'graphique';
    const layout = spec.layout || {};
    const title = layout.title || spec.title || tplId;
    const subtitle = layout.subtitle || spec.subtitle || null;
    const polarity =
      (spec.colorStrategy && spec.colorStrategy.metricPolarity) ||
      spec.metricPolarity ||
      'HIGHER_IS_BETTER';
    return {
      id: nextSlideId(),
      gabarit: gabarit,
      structure: false,
      hidden: false,
      section: null,
      sectionTitle: null,
      appendix: false,
      key: false,
      title: String(title),
      subtitle: subtitle ? String(subtitle) : null,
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
          spec: deepClone(spec),
          polarity: polarity,
          focus:
            spec.cognitiveFeatures && spec.cognitiveFeatures.focus !== undefined
              ? spec.cognitiveFeatures.focus
              : null,
          showDataLabels: spec.cognitiveFeatures
            ? spec.cognitiveFeatures.showDataLabels
            : undefined,
          footnote: layout.footnote || spec.footnote || '',
          valueAxisMax:
            spec.cognitiveFeatures &&
            spec.cognitiveFeatures.valueAxis &&
            typeof spec.cognitiveFeatures.valueAxis.max === 'number'
              ? spec.cognitiveFeatures.valueAxis.max
              : null
        }
      ]
    };
  }

  function validateFragment(obj, catalog) {
    const errors = [];
    const warnings = [];
    if (!obj || typeof obj !== 'object') {
      return {
        valid: false,
        kind: null,
        slides: [],
        deck: null,
        errors: ['Un objet ou tableau JSON est attendu.'],
        warnings: []
      };
    }

    // 1. Spec graphique unique (dataviz-spec.json)
    if ((obj.targetTemplateId || obj.templateId) && !Array.isArray(obj.slides) && !obj.gabarit) {
      const slide = specToSlide(obj, catalog, errors, 'spec');
      return {
        valid: errors.length === 0 && Boolean(slide),
        kind: 'spec',
        slides: slide ? [slide] : [],
        spec: obj,
        deck: null,
        errors: errors,
        warnings: warnings
      };
    }

    // 2. Diaporama complet (kit-charts-deck ou état de deck complet)
    const isFullDeck =
      obj.format === 'kit-charts-deck' ||
      (obj.format !== 'kit-charts-slides' &&
        Array.isArray(obj.slides) &&
        typeof obj.title === 'string' &&
        (typeof obj.theme === 'string' || typeof obj.style === 'string'));
    if (isFullDeck) {
      const slides = obj.slides
        .map(function (s, idx) {
          return normalizeSlideObject(s, catalog, errors, 'slides[' + idx + ']');
        })
        .filter(Boolean);
      if (!slides.length && !errors.length) {
        errors.push('Le diaporama ne contient aucune diapositive.');
      }
      const deck = {
        version: 1,
        id: obj.id || 'diaporama',
        edited: true,
        title: obj.title || 'Diaporama',
        subtitle: obj.subtitle || null,
        author: obj.author || null,
        date: obj.date || null,
        theme: obj.theme || 'colorbrewer-accessible',
        style: obj.style || 'editorial',
        brand: obj.brand || null,
        logoDataUri: obj.logoDataUri || null,
        singleSection: obj.singleSection || null,
        slides: slides
      };
      return {
        valid: errors.length === 0,
        kind: 'deck',
        slides: slides,
        deck: deck,
        errors: errors,
        warnings: warnings
      };
    }

    // 3. Fragment de diapositives (kit-charts-slides, tableau de slides, ou slide unique)
    let rawSlides = null;
    if (Array.isArray(obj)) rawSlides = obj;
    else if (Array.isArray(obj.slides)) rawSlides = obj.slides;
    else if (obj.gabarit || obj.title) rawSlides = [obj];

    if (!rawSlides || !rawSlides.length) {
      return {
        valid: false,
        kind: null,
        slides: [],
        deck: null,
        errors: [
          'Format JSON non reconnu (attendu : kit-charts-slides, dataviz-spec.json ou diaporama).'
        ],
        warnings: []
      };
    }

    const normalized = rawSlides
      .map(function (s, idx) {
        return normalizeSlideObject(s, catalog, errors, 'slides[' + idx + ']');
      })
      .filter(Boolean);
    return {
      valid: errors.length === 0 && normalized.length > 0,
      kind: 'slides',
      slides: normalized,
      deck: null,
      errors: errors,
      warnings: warnings
    };
  }

  return {
    STRUCTURE_GABARITS: STRUCTURE_GABARITS,
    PROOF_GABARITS: PROOF_GABARITS,
    ALL_GABARITS: ALL_GABARITS,
    LENGTH_ENCODED_TEMPLATES: LENGTH_ENCODED_TEMPLATES,
    createStore: createStore,
    createDefaultSlide: createDefaultSlide,
    createDefaultChartEntry: createDefaultChartEntry,
    convertSlideGabarit: convertSlideGabarit,
    computeStylePalette: computeStylePalette,
    computeFontStacks: computeFontStacks,
    buildZonesCss: buildZonesCss,
    zoneFor: zoneFor,
    chartHeight: chartHeight,
    getContrastRatio: getContrastRatio,
    suggestContrastVariant: suggestContrastVariant,
    computeDensity: computeDensity,
    computeCommonMax: computeCommonMax,
    niceMax: niceMax,
    valueMax: valueMax,
    extractNumbers: extractNumbers,
    findLostNumbers: findLostNumbers,
    parsePastedJson: parsePastedJson,
    validateFragment: validateFragment
  };
});
