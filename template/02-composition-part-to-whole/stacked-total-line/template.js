/**
 * @file 02-composition-part-to-whole/stacked-total-line/template.js
 * @description Standardized Stacked Bar/Area + Macro Total Line Template for kit-charts.
 * Combines granular part-to-whole categorical breakdown and cumulative macro total trendline.
 */

(function(global, factory) {
  if (typeof exports === 'object' && typeof module !== 'undefined') {
    module.exports = factory(require('../../../themes/theme-tokens.js'));
  } else if (typeof define === 'function' && define.amd) {
    define(['../../../themes/theme-tokens.js'], factory);
  } else {
    global = typeof globalThis !== 'undefined' ? globalThis : global || self;
    var tokens = global.KitChartsTheme || (global.KitCharts && global.KitCharts.Theme) || {};
    var exp = factory(tokens);
    global.KitCharts = global.KitCharts || {};
    global.KitCharts['stacked-total-line'] = exp;
    global.createChart = exp.createChart;
    global.DEFAULT_DATA = exp.DEFAULT_DATA;
    global.computeStackedTotals = exp.computeStackedTotals;
  }
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : typeof self !== 'undefined' ? self : this, function(KitChartsTheme) {
  'use strict';

  const getThemeTokens = (KitChartsTheme && KitChartsTheme.getThemeTokens) || (typeof window !== 'undefined' && window.getThemeTokens) || function(t) { return {}; };
  const createCompactResizePlugin = (KitChartsTheme && KitChartsTheme.createCompactResizePlugin) || (typeof window !== 'undefined' && window.createCompactResizePlugin) || function() { return { id: 'kcCompactResize' }; };
  const checkRequiredArrays = (KitChartsTheme && KitChartsTheme.checkRequiredArrays) || (typeof window !== 'undefined' && window.checkRequiredArrays) || function() { return null; };
  const renderInvalidData = (KitChartsTheme && KitChartsTheme.renderInvalidData) || (typeof window !== 'undefined' && window.renderInvalidData) || function(t, r) { if (typeof console !== 'undefined') console.error('[kit-charts] Données invalides : ' + r); return null; };
  const getChartDefaultOptions = (KitChartsTheme && KitChartsTheme.getChartDefaultOptions) || (typeof window !== 'undefined' && window.getChartDefaultOptions) || function() { return {}; };
  const getColor = (KitChartsTheme && KitChartsTheme.getColor) || (typeof window !== 'undefined' && window.getColor) || function(t, i) { return '#2B8CBE'; };
  const getAccessibleAnimationOptions = (KitChartsTheme && KitChartsTheme.getAccessibleAnimationOptions) || (typeof window !== 'undefined' && window.getAccessibleAnimationOptions) || function(t, o) { return o || {}; };
  const getDataLabelOptions = (KitChartsTheme && KitChartsTheme.getDataLabelOptions) || (typeof window !== 'undefined' && window.getDataLabelOptions) || function(t, o) { return o || {}; };
  const formatLabelValue = (KitChartsTheme && KitChartsTheme.formatLabelValue) || (typeof window !== 'undefined' && window.formatLabelValue) || function(v) { return String(v); };
  const formatSeriesLabel = (KitChartsTheme && KitChartsTheme.formatSeriesLabel) || (typeof window !== 'undefined' && window.formatSeriesLabel) || function(v) { return v; };
  const hexToRgba = (KitChartsTheme && KitChartsTheme.hexToRgba) || (typeof window !== 'undefined' && window.hexToRgba) || function(c, a) { return c; };

  const DEFAULT_THEME = (KitChartsTheme && KitChartsTheme.DEFAULT_THEME) || 'colorbrewer-accessible';

  function computeStackedTotals(labelsOrDatasets, maybeDatasets) {
    const datasets = Array.isArray(maybeDatasets) ? maybeDatasets : (Array.isArray(labelsOrDatasets) ? labelsOrDatasets : []);
    if (!Array.isArray(datasets) || datasets.length === 0) {
      const empty = [];
      empty.totals = [];
      empty.maxTotal = 0;
      empty.shares = [];
      return empty;
    }
    const len = (datasets[0] && Array.isArray(datasets[0].data)) ? datasets[0].data.length : 0;
    const totals = new Array(len).fill(0);
    datasets.forEach(ds => {
      if (Array.isArray(ds.data)) {
        ds.data.forEach((val, idx) => {
          totals[idx] += Number(val) || 0;
        });
      }
    });
    const roundedTotals = totals.map(v => Math.round(v * 10) / 10);
    const maxTotal = Math.max(...roundedTotals, 0);
    const shares = datasets.map(ds => {
      if (!Array.isArray(ds.data)) return [];
      return ds.data.map((val, idx) => (roundedTotals[idx] > 0 ? (Number(val) / roundedTotals[idx]) * 100 : 0));
    });
    roundedTotals.totals = roundedTotals;
    roundedTotals.maxTotal = maxTotal;
    roundedTotals.shares = shares;
    return roundedTotals;
  }

  const DEFAULT_DATA = {
    labels: ['T1 2024', 'T2 2024', 'T3 2024', 'T4 2024', 'T1 2025', 'T2 2025', 'T3 2025', 'T4 2025'],
    datasets: [
      { label: 'Cloud SaaS', data: [120, 145, 170, 195, 230, 260, 290, 330] },
      { label: 'Services Pro', data: [80, 85, 90, 95, 90, 85, 80, 75] },
      { label: 'Licences On-Prem', data: [110, 100, 90, 80, 70, 60, 50, 40] }
    ]
  };
  // Titre d'axe de l'exemple seul (DEFAULT_DATA ou sa copie en galerie) : jamais sur d'autres données.
  const EXAMPLE_AXIS_TITLE = 'Revenu (k€)';

  function createChart(canvasTarget, customData = null, themeName = DEFAULT_THEME, options = {}) {
    const canvas = typeof canvasTarget === 'string'
      ? (typeof document !== 'undefined' ? document.getElementById(canvasTarget) : null)
      : canvasTarget;

    if (!canvas) throw new Error(`Canvas element "${canvasTarget}" not found`);

    if (typeof Chart !== 'undefined' && Chart.getChart) {
      const existing = Chart.getChart(canvas);
      if (existing) existing.destroy();
    }

    const container = canvas.parentElement || (typeof document !== 'undefined' ? document.body : null);
    const tokens = getThemeTokens(themeName, container);
    const isDark = Boolean(tokens.isDark);
    const showDataLabels = (customData && customData.showDataLabels !== undefined)
      ? customData.showDataLabels
      : (options.showDataLabels !== undefined ? options.showDataLabels : true);

    const rawData = customData || DEFAULT_DATA;
    const isExampleData = rawData === DEFAULT_DATA || rawData.datasets === DEFAULT_DATA.datasets;
    // Données fournies mais incomplètes : refus visible, jamais de repli sur l'exemple DEFAULT_DATA.
    const invalidReason = customData ? checkRequiredArrays(rawData, ['labels', 'datasets']) : null;
    if (invalidReason) return renderInvalidData(canvas, invalidReason);
    const labels = rawData.labels;
    const rawDatasets = rawData.datasets;

    // Carte étroite (< 420 px) : seuls les totaux sont étiquetés, polices et légende réduites.
    // Recalculé au redimensionnement du conteneur (plugin kcCompactResize), pas seulement à la création
    const measureNarrow = () => {
      const cw = (canvas.clientWidth || (canvas.parentElement && canvas.parentElement.clientWidth) || 0);
      return cw > 0 ? cw < 420 : null;
    };
    let narrow = measureNarrow() === true;
    const totals = computeStackedTotals(rawDatasets);
    // Couleur neutre contrastée, distincte de toute série empilée
    const totalColor = tokens.textPrimary || (isDark ? '#ECEFF4' : '#0F172A');

    const processedDatasets = rawDatasets.map((ds, idx) => {
      const color = getColor(tokens, idx);
      return {
        type: 'bar',
        label: ds.label,
        data: ds.data,
        backgroundColor: hexToRgba(color, 0.85),
        borderColor: color,
        borderWidth: 1,
        stack: 'totalStack',
        pointStyle: 'rect',
        datalabels: {
          display: showDataLabels && !narrow
        },
        order: 2
      };
    });

    processedDatasets.push({
      type: 'line',
      label: "Chiffre d'Affaires Total",
      data: totals,
      borderColor: totalColor,
      backgroundColor: totalColor,
      borderWidth: 3,
      pointRadius: 5,
      pointHoverRadius: 7,
      pointBackgroundColor: totalColor,
      tension: 0,
      pointStyle: 'circle',
      datalabels: {
        display: false // étiquettes du total tracées par totalLabelsPlugin (au-dessus du point)
      },
      order: 1
    });

    const totalLabelsPlugin = {
      id: 'kitChartsTotalLabels',
      afterDatasetsDraw(chart) {
        if (!showDataLabels) return;
        const meta = chart.getDatasetMeta(chart.data.datasets.length - 1);
        if (!meta || !meta.data) return;
        const { ctx, chartArea } = chart;
        ctx.save();
        ctx.font = `700 ${narrow ? 10 : 12}px ${tokens.fontMono || 'monospace'}`;
        ctx.fillStyle = totalColor;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        meta.data.forEach((pt, i) => {
          if (!pt || totals[i] === undefined) return;
          ctx.fillText(formatLabelValue(totals[i]), pt.x, Math.max(chartArea.top + 12, pt.y - 9));
        });
        ctx.restore();
      }
    };

    const defaultOpts = getChartDefaultOptions(tokens);
    // Options reconstruites à chaque bascule du mode étroit (Chart.js observe déjà le conteneur)
    const buildOptions = () => ({
      ...defaultOpts,
      _kitChartsTokens: tokens,
      showDataLabels: showDataLabels,
      animation: getAccessibleAnimationOptions(tokens, { duration: 400, easing: 'easeOutQuart' }),
      interaction: {
        mode: 'index',
        intersect: false
      },
      plugins: {
        ...defaultOpts.plugins,
        datalabels: getDataLabelOptions(tokens, {
          display: showDataLabels && !narrow,
          formatter: (v, ctx) => formatSeriesLabel(v, ctx, { compactFrom: 10000, compactDecimals: 1 })
        }),
        legend: {
          display: true,
          position: 'top',
          align: narrow ? 'start' : 'end',
          labels: {
            color: tokens.textPrimary,
            font: { family: tokens.fontFamily, size: narrow ? 10 : 12 },
            usePointStyle: true,
            boxWidth: narrow ? 8 : 10,
            padding: narrow ? 8 : 10
          }
        },
        tooltip: {
          ...defaultOpts.plugins.tooltip,
          callbacks: {
            title: (items) => `Période : ${items[0].label}`,
            footer: (items) => {
              const totalVal = totals[items[0].dataIndex];
              return `Total Consolidé : ${totalVal.toLocaleString('fr-FR')} k€`;
            }
          }
        }
      },
      scales: {
        x: {
          ...defaultOpts.scales.x,
          stacked: true,
          grid: { display: false },
          ticks: {
            ...(defaultOpts.scales.x && defaultOpts.scales.x.ticks),
            font: { family: tokens.fontFamily, size: narrow ? 10 : 12 },
            maxRotation: narrow ? 0 : 50,
            autoSkip: false,
            callback: function(value) { const l = String(this.getLabelForValue(value)); return narrow ? l.replace(/ 20(\d\d)$/, ' $1') : l; }
          }
        },
        y: {
          ...defaultOpts.scales.y,
          stacked: true,
          beginAtZero: true,
          grace: '10%',
          grid: { color: tokens.gridColor },
          ticks: { ...(defaultOpts.scales.y && defaultOpts.scales.y.ticks), font: { family: tokens.fontMono || tokens.fontFamily, size: narrow ? 10 : 12 }, maxTicksLimit: narrow ? 5 : undefined },
          title: {
            display: !narrow && isExampleData,
            text: isExampleData ? EXAMPLE_AXIS_TITLE : '',
            color: tokens.textSecondary,
            font: { family: tokens.fontFamily, size: 12, weight: '500' }
          }
        }
      }
    });

    const config = {
      type: 'bar',
      data: {
        labels,
        datasets: processedDatasets
      },
      options: buildOptions(),
      plugins: [createCompactResizePlugin(measureNarrow, narrow, (next, chart) => {
        narrow = next;
        chart.options = buildOptions();
        chart.data.datasets.forEach((d) => { if (d.type === 'bar' && d.datalabels) d.datalabels.display = showDataLabels && !narrow; });
      }), totalLabelsPlugin]
    };

    if (typeof Chart === 'undefined') return { config, totals, computeStackedTotals };
    return new Chart(canvas, config);
  }

  return {
    createChart,
    DEFAULT_DATA,
    computeStackedTotals,
    getDataLabelOptions,
    formatLabelValue,
    getEmphasisStyle: (KitChartsTheme && KitChartsTheme.getEmphasisStyle),
    getValenceColor: (KitChartsTheme && KitChartsTheme.getValenceColor),
    getThresholdStatus: (KitChartsTheme && KitChartsTheme.getThresholdStatus)
  };
});
