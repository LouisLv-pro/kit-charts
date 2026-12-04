/**
 * @file .agents/skills/kit-charts/scripts/compile-chart.js
 * @description Compilateur et assembleur déterministe autonome de datavisualisations pour kit-charts.
 * Fusionne les spécifications (dataviz-spec.json), fragments DOM (template.html),
 * modules de rendu (template.js) et tokens accessibles (themes/theme-tokens.js) en pages HTML ou snippets autonomes.
 * @version 1.0.0
 * @license MIT
 */

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { validateChartSpec } = require('./validate-chart.js');
const { applyFocus } = require('./focus.js');
const {
  THEMES_PATH,
  STATS_PATH,
  WORLD_ATLAS_PATH,
  loadRegistry,
  getTemplateEntry,
  readPackageFileCached,
  readTemplateSchema,
  escapeHtml
} = require('./shared.js');

// Chargement paresseux de world-atlas.js (106 Ko) : uniquement pour choropleth-map / bubble-map.
let worldAtlasCodeCache = null;
function getWorldAtlasCode() {
  if (worldAtlasCodeCache === null) {
    worldAtlasCodeCache = fs.existsSync(WORLD_ATLAS_PATH) ? readPackageFileCached(WORLD_ATLAS_PATH) : '';
  }
  return worldAtlasCodeCache;
}

// Identifiants DOM sûrs : lettre initiale puis alphanumérique, tiret ou underscore (anti-XSS).
const SAFE_DOM_ID_RE = /^[A-Za-z][A-Za-z0-9_-]{0,127}$/;

// Détection des templates qui consomment réellement stat-helpers.js (éviter d'embarquer 11 Ko partout).
const STAT_HELPERS_USAGE_RE =
  /\b(KitChartsStatHelpers|KCStatHelpers|statHelpers|quantile|studentT|ci95|checkCIOverlap|errorBarsPlugin|findModeGap|resolveThresholds)\b/;

// Fonctions d'animation mortes dans theme-tokens.js (0 référence dans les templates), élaguées à l'inlining HTML.
const DEAD_ANIMATION_SYMBOLS = [
  'getStaggerDelay',
  'animateStagedUpdate',
  'kcPulsePlugin',
  'attachPulseAlert',
  'animateZoomDrilldown',
  'computeEventSegmentation',
  'createNarrativeScenePlayer',
  'animateWithAnticipation',
  'createAnimationTicker',
  'animatePathDrawing',
  'animateCountUp',
  'animateFocusContext',
  'animateBarChartRace',
  'animatePanCamera',
  'animateCrossTypeMorph',
  'animateAxisRescale',
  'animateMotionTrails',
  'animateSeriesBuildup',
  'initScrollytelling',
  'animateCriticalDamping',
  'kcDeltaFlashPlugin',
  'attachDeltaFlash'
];
const DEAD_ANIMATION_USAGE_RE = new RegExp(`\\b(?:${DEAD_ANIMATION_SYMBOLS.join('|')})\\b`);

// Plugins Chart.js non-core requis par template, injectés après chart.umd.min.js
// pour éviter les canvas vides (erreur 'type not registered').
// Source unique des URL épinglées : vendor-pins.js (alignée sur les previews).
const { CHART_PLUGINS, VENDOR, parsePinnedUrl, readVendor } = require('./vendor-pins.js');

// Liste ordonnée et dédoublonnée de tous les plugins Chart.js requis par les 73 templates
// (utilisée par les diaporamas autonomes pour autoriser tout changement de template en direct).
const ALL_DECK_PLUGIN_URLS = [];
Object.values(CHART_PLUGINS).forEach(urls => {
  urls.forEach(u => {
    if (!ALL_DECK_PLUGIN_URLS.includes(u)) ALL_DECK_PLUGIN_URLS.push(u);
  });
});

let allTemplatesBundleCache = null;

/**
 * Construit et met en cache en mémoire le bundle autonome des 73 templates officiels
 * (window.KitCharts[id]), sur le modèle de build-bundle.js, de façon 100 % déterministe.
 * @returns {string}
 */
function buildAllTemplatesBundle() {
  if (allTemplatesBundleCache !== null) return allTemplatesBundleCache;
  const registry = loadRegistry();
  const templates = registry.templates || [];
  const parts = [
    '(function(global) {',
    '  "use strict";',
    '  global.KitCharts = global.KitCharts || {};',
    '  var ThemeModule = global.KitChartsTheme || (global.KitCharts && global.KitCharts.Theme) || (typeof window !== "undefined" && (window.KitChartsTheme || window.KitChartsTokens)) || {};',
    '  var WorldAtlasModule = global.KitChartsWorldAtlas || (typeof window !== "undefined" && window.KitChartsWorldAtlas) || null;'
  ];
  for (const t of templates) {
    const fileContent = readFileSafe(t.paths.js);
    const factoryMatch = fileContent.match(
      /function\s*\(\s*KitChartsTheme[\s\w,]*\)\s*\{([\s\S]*)\}\s*\)\s*;\s*$/
    );
    if (factoryMatch && factoryMatch[1]) {
      parts.push(
        `  global.KitCharts[${JSON.stringify(t.id)}] = (function() {\n` +
          `    var KitChartsTheme = ThemeModule;\n` +
          `    var KitChartsWorldAtlas = WorldAtlasModule;\n` +
          `    var factory = function(KitChartsTheme, KitChartsWorldAtlas) {\n` +
          factoryMatch[1] +
          `\n    };\n` +
          `    return factory(KitChartsTheme, KitChartsWorldAtlas);\n` +
          `  })();`
      );
    } else {
      parts.push(
        `  (function() {\n` +
          `    var module = { exports: {} };\n` +
          `    var exports = module.exports;\n` +
          `    ${fileContent}\n` +
          `    if (module.exports && (module.exports.createChart || module.exports.renderCard || typeof module.exports === 'function')) {\n` +
          `      global.KitCharts[${JSON.stringify(t.id)}] = module.exports;\n` +
          `    }\n` +
          `  })();`
      );
    }
  }
  parts.push(
    '})(typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : typeof self !== "undefined" ? self : this);'
  );
  allTemplatesBundleCache = parts.join('\n').replace(/<\/script/gi, '<\\/script');
  return allTemplatesBundleCache;
}

/**
 * Charge le module de thèmes
 */
function loadThemeModule() {
  if (!fs.existsSync(THEMES_PATH)) {
    throw new Error(`Module de thème introuvable : ${THEMES_PATH}`);
  }
  return require(THEMES_PATH);
}

/**
 * Lit le contenu d'un fichier interne du paquet (mis en cache).
 */
function readFileSafe(filePath) {
  return readPackageFileCached(filePath);
}

/**
 * Valide un identifiant DOM (containerId, canvasId, tableId) contre toute injection HTML/JS.
 */
function assertSafeDomId(id, fieldName) {
  if (typeof id !== 'string' || !SAFE_DOM_ID_RE.test(id)) {
    throw new Error(
      `Identifiant DOM invalide pour ${fieldName} : "${String(id).slice(0, 60)}" (format attendu : /^[A-Za-z][A-Za-z0-9_-]{0,127}$/).`
    );
  }
  return id;
}

/**
 * Valide et normalise la hauteur d'un graphique (nombre fini strictement positif).
 */
function resolvePositiveHeight(rawHeight) {
  if (rawHeight === undefined || rawHeight === null || rawHeight === '') return 400;
  const n = typeof rawHeight === 'number' ? rawHeight : Number(rawHeight);
  if (!Number.isFinite(n) || n <= 0) {
    throw new Error(
      `Hauteur invalide (layout.height = ${JSON.stringify(rawHeight)}) : un nombre fini strictement positif est attendu.`
    );
  }
  return n;
}

/**
 * Identifiant court et reproductible : empreinte de la spec, suivie de la place du graphique
 * dans la page (unique même pour deux graphiques identiques). Même spec, même page, même id.
 * @param {string} prefix
 * @param {string} fingerprint - empreinte de la spec (specFingerprint)
 * @param {number} index - place du graphique dans la page (0 pour une page à un graphique)
 */
function generateId(prefix, fingerprint, index) {
  return `${prefix}-${fingerprint}-${index}`;
}

/** Empreinte courte (7 caractères hexadécimaux) d'une spec. */
function specFingerprint(spec) {
  return crypto.createHash('sha256').update(JSON.stringify(spec) || '').digest('hex').slice(0, 7);
}

// Polarité de la spec traduite dans le vocabulaire que lisent les templates (décision 0002).
const POLARITY_METRIC_TYPE = {
  HIGHER_IS_BETTER: 'gain',
  LOWER_IS_BETTER: 'cost',
  NEUTRAL_CATEGORICAL: 'neutral'
};
const POLARITY_FIELD = {
  HIGHER_IS_BETTER: 'higher-is-better',
  LOWER_IS_BETTER: 'lower-is-better'
};

/**
 * Complète formattedData depuis colorStrategy.metricPolarity, sans rien écraser : metricType à la
 * racine, metricType des séries qui portent une valence, et `polarity` si le template la lit.
 * Lignes, nœuds et indicateurs gardent leur propre nature. L'entrée n'est pas modifiée.
 *
 * @param {Object} data - formattedData de la spec
 * @param {string} metricPolarity - HIGHER_IS_BETTER, LOWER_IS_BETTER, TARGET_BASED, NEUTRAL_CATEGORICAL
 * @param {Object} [opts] - { polarityField: true si le schéma du template déclare `polarity` }
 * @returns {Object} copie complétée (ou l'entrée telle quelle si rien à compléter)
 */
function applyMetricPolarity(data, metricPolarity, opts = {}) {
  const metricType = POLARITY_METRIC_TYPE[metricPolarity];
  if (!metricType || !data || typeof data !== 'object' || Array.isArray(data)) return data;
  const out = Object.assign({}, data);
  if (out.metricType === undefined) out.metricType = metricType;
  if (opts.polarityField && out.polarity === undefined && POLARITY_FIELD[metricPolarity]) {
    out.polarity = POLARITY_FIELD[metricPolarity];
  }
  if (Array.isArray(data.datasets)) {
    out.datasets = data.datasets.map(ds => {
      const hasValence = ds && (ds.valence !== undefined || Array.isArray(ds.valences) || ds.direction !== undefined);
      return hasValence && ds.metricType === undefined ? Object.assign({}, ds, { metricType }) : ds;
    });
  }
  return out;
}

// Barres à une série qui savent colorer chaque barre par valence (datasets[0].valences).
const SIGNED_BAR_TEMPLATES = new Set(['bar-chart-horizontal', 'bar-chart-vertical', 'lollipop-chart']);

/**
 * Barres signées : une série unique avec au moins une valeur négative, en HIGHER_IS_BETTER ou
 * LOWER_IS_BETTER, reçoit une valence par barre (le signe de sa valeur) et sa nature. Exemple :
 * écarts au budget en LOWER_IS_BETTER, un dépassement (+8 %) est rouge, une économie (−4 %) verte.
 * Sans effet si la série porte déjà des couleurs, des valences, des rôles ou une mise en avant :
 * ce qui est écrit dans les données garde la priorité. L'entrée n'est pas modifiée.
 * @param {Object} data - formattedData, polarité et mise en avant déjà appliquées
 * @param {string} templateId
 * @param {string} metricPolarity
 * @returns {Object}
 */
/**
 * Les barres de ce graphique se colorent-elles selon leur signe ? Une série unique, au moins une
 * valeur négative, polarité HIGHER_IS_BETTER ou LOWER_IS_BETTER, template de barres à une série.
 */
function hasSignedBars(data, templateId, metricPolarity) {
  if (!SIGNED_BAR_TEMPLATES.has(templateId) || !POLARITY_FIELD[metricPolarity]) return false;
  if (!data || !Array.isArray(data.datasets) || data.datasets.length !== 1) return false;
  const ds = data.datasets[0];
  return Boolean(ds && Array.isArray(ds.data) && ds.data.some(v => typeof v === 'number' && v < 0));
}

function applySignedValences(data, templateId, metricPolarity) {
  if (!hasSignedBars(data, templateId, metricPolarity)) return data;
  const ds = data.datasets[0];
  const written = ['valences', 'valence', 'direction', 'emphasisRoles', 'roles', 'emphasisRole', 'role', 'focusIndex', 'backgroundColor'];
  if (written.some(k => ds[k] !== undefined)) return data;
  const valences = ds.data.map(v => (typeof v === 'number' ? Math.sign(v) : 0));
  const metricType = ds.metricType || POLARITY_METRIC_TYPE[metricPolarity];
  return Object.assign({}, data, { datasets: [Object.assign({}, ds, { valences, metricType })] });
}

/** Le schéma du template déclare-t-il formattedData.polarity ? */
function schemaHasPolarity(templateEntry) {
  const schema = readTemplateSchema(templateEntry);
  if (!schema) return false;
  const props =
    (schema.properties && schema.properties.formattedData && schema.properties.formattedData.properties) ||
    schema.properties ||
    {};
  return Object.prototype.hasOwnProperty.call(props, 'polarity');
}

/**
 * Prépare un graphique : validation, fragment DOM et script d'initialisation.
 * Partagé par la page à un graphique (compileChart) et la page à plusieurs (compilePage).
 *
 * @param {Object} userSpec - Spécification dataviz
 * @param {Object} [options={}] - { strict, theme, skipValidation, validationReport }
 * @returns {Object} parties du graphique
 */
function prepareChart(userSpec, options = {}) {
  if (!userSpec || typeof userSpec !== 'object' || Array.isArray(userSpec)) {
    throw new Error('Spécification invalide : objet JSON attendu.');
  }
  const registry = loadRegistry();
  const themeModule = loadThemeModule();

  // Résolution du template cible
  const templateId = userSpec.targetTemplateId || userSpec.templateId || userSpec.template || options.template;
  if (!templateId) {
    throw new Error('Spécification invalide : aucun "targetTemplateId" spécifié.');
  }

  const templateEntry = getTemplateEntry(templateId);
  if (!templateEntry) {
    throw new Error(`Template "${templateId}" non trouvé dans le registre officiel (${registry.templates?.length || 0} templates).`);
  }

  // La polarité de la spec complète les données avant validation et rendu (décision 0002).
  // Copie : la spec de l'utilisateur (et sa copie spec.json) reste intacte.
  const metricPolarity = userSpec.colorStrategy?.metricPolarity || userSpec.metricPolarity;
  const dataKey = userSpec.formattedData ? 'formattedData' : (userSpec.data ? 'data' : null);
  const polarized = metricPolarity && dataKey
    ? Object.assign({}, userSpec, {
      [dataKey]: applyMetricPolarity(userSpec[dataKey], metricPolarity, { polarityField: schemaHasPolarity(templateEntry) })
    })
    : userSpec;
  // Mise en avant (cognitiveFeatures.focus) traduite en focusIndex ou en rôles, même principe.
  const focus = userSpec.cognitiveFeatures && userSpec.cognitiveFeatures.focus;
  const focused = focus !== undefined && dataKey
    ? Object.assign({}, polarized, { [dataKey]: applyFocus(polarized[dataKey], templateId, focus) })
    : polarized;
  // Barres signées : couleur sémantique du signe, après la mise en avant qui garde la priorité.
  const rawSpec = metricPolarity && dataKey
    ? Object.assign({}, focused, { [dataKey]: applySignedValences(focused[dataKey], templateId, metricPolarity) })
    : focused;

  // Résolution du thème (imposé par la page dans une page à plusieurs graphiques)
  const themeName = options.theme || rawSpec.colorStrategy?.themeName || rawSpec.theme || themeModule.DEFAULT_THEME || 'colorbrewer-accessible';
  const tokens = themeModule.getThemeTokens ? themeModule.getThemeTokens(themeName) : {};

  // Validation de la spec (sautée uniquement si l'appelant a déjà validé la spec)
  const validationReport = options.skipValidation
    ? (options.validationReport || { valid: true, errors: [], warnings: [], errorsCount: 0, warningsCount: 0, summary: '' })
    : validateChartSpec(rawSpec, { strict: options.strict });
  if (options.strict && !validationReport.valid) {
    throw new Error(`Échec de validation de la spec dataviz${options.label ? ` (${options.label})` : ''} :\n${validationReport.errors.map(e => ` - [${e.ruleId}] ${e.message}${e.suggestion ? `\n   Correctif : ${e.suggestion}` : ''}`).join('\n')}`);
  }

  // Chargement des fichiers du triplet (mis en cache)
  const htmlTemplateContent = readFileSafe(templateEntry.paths.html);
  const jsTemplateContent = readFileSafe(templateEntry.paths.js);

  // Détermination des métadonnées de layout (hauteur et identifiants DOM validés anti-XSS)
  const layout = rawSpec.layout || {};
  const title = layout.title || rawSpec.title || templateEntry.name;
  const subtitle = layout.subtitle || rawSpec.subtitle || templateEntry.description;
  const height = resolvePositiveHeight(layout.height !== undefined ? layout.height : rawSpec.height);
  const footnote = layout.footnote || rawSpec.footnote || '';

  // IDs uniques pour le DOM, reproductibles : spec de l'utilisateur et place dans la page
  const fingerprint = specFingerprint(userSpec);
  const index = options.index || 0;
  const containerId = assertSafeDomId(
    layout.containerId !== undefined ? layout.containerId : generateId(`kc-container-${templateId}`, fingerprint, index),
    'layout.containerId'
  );
  const canvasId = assertSafeDomId(
    layout.canvasId !== undefined ? layout.canvasId : generateId(`kc-canvas-${templateId}`, fingerprint, index),
    'layout.canvasId'
  );

  // Données formatées ou données brutes
  const chartData = rawSpec.formattedData || rawSpec.data || null;

  // Options avancées passées à createChart
  const chartOpts = Object.assign({}, rawSpec.options || {}, {
    colorStrategy: Object.assign({}, rawSpec.colorStrategy || {}, options.theme ? { themeName } : {}),
    cognitiveFeatures: rawSpec.cognitiveFeatures || {},
    metricPolarity: rawSpec.colorStrategy?.metricPolarity || rawSpec.metricPolarity,
    showDataLabels: rawSpec.cognitiveFeatures?.showDataLabels,
    layout: layout
  });

  // Remplacement des balises dans template.html.
  // Sans footnote, le pied de carte des graphiques et tableaux est retiré (pas de ligne vide).
  const htmlSource = footnote
    ? htmlTemplateContent
    : htmlTemplateContent.replace(/[ \t]*<p class="kit-charts-footnote"[^>]*>\{\{FOOTNOTE\}\}<\/p>\r?\n?/g, '');
  let domFragment = htmlSource
    .replace(/\{\{CONTAINER_ID\}\}/g, escapeHtml(containerId))
    .replace(/\{\{CANVAS_ID\}\}/g, escapeHtml(canvasId))
    .replace(/\{\{TITLE\}\}/g, escapeHtml(title))
    .replace(/\{\{SUBTITLE\}\}/g, escapeHtml(subtitle))
    .replace(/\{\{HEIGHT\}\}/g, escapeHtml(String(height)))
    .replace(/\{\{FOOTNOTE\}\}/g, escapeHtml(footnote));

  // Cartes KPI : renderCard() dessine la carte complète ; layout.footnote (et layout.title) y sont
  // reportés quand formattedData ne les fournit pas. L'échappement HTML est fait par les templates
  // eux-mêmes, au point d'injection (escapeHtml de theme-tokens.js).
  const isCardTemplate = /function\s+renderCard\b/.test(jsTemplateContent);
  let renderData = chartData;
  if (isCardTemplate && renderData && typeof renderData === 'object') {
    renderData = Object.assign({}, renderData);
    if (renderData.title === undefined && layout.title) renderData.title = layout.title;
    if (renderData.footnote === undefined && footnote) renderData.footnote = footnote;
  }
  // Les JSON sérialisés dans <script> ont leurs < en \u003c : aucune donnée ne peut fermer le bloc.

  // Construction du script d'initialisation
  const serializedData = renderData ? scriptJson(renderData) : 'null';
  const serializedOptions = scriptJson(chartOpts);
  const serializedTheme = scriptJson(themeName);

  // Cible du rendu : les tableaux s'hydratent dans {{TABLE_ID}}, les cartes KPI dessinent
  // leur propre carte dans le conteneur (renderCard, comme les previews), le reste sur le canvas.
  const isTable = htmlTemplateContent.includes('{{TABLE_ID}}');
  // Ids fixés par l'appelant (diaporama) : HTML identique d'une compilation à l'autre.
  const tableId = assertSafeDomId(
    layout.containerId ? `${containerId}-table` : generateId(`kc-table-${templateId}`, fingerprint, index),
    'tableId'
  );

  // Échelle commune (comparaison d'un diaporama) : maximum imposé à l'axe de valeur après
  // création, sans toucher au template. Le minimum reste celui du template (0, Y=0).
  const valueAxisMax = rawSpec.cognitiveFeatures && rawSpec.cognitiveFeatures.valueAxis && rawSpec.cognitiveFeatures.valueAxis.max;
  const valueAxisScript = typeof valueAxisMax === 'number' && isFinite(valueAxisMax)
    ? `
    const sharedChart = canvas && typeof Chart !== 'undefined' && Chart.getChart ? Chart.getChart(canvas) : null;
    if (sharedChart && sharedChart.options && sharedChart.options.scales) {
      const valueAxis = sharedChart.options.indexAxis === 'y' ? 'x' : 'y';
      if (sharedChart.options.scales[valueAxis]) {
        sharedChart.options.scales[valueAxis].max = ${JSON.stringify(valueAxisMax)};
        sharedChart.update('none');
      }
    }`
    : '';
  const renderTargetId = isTable ? tableId : canvasId;
  domFragment = domFragment.replace(/\{\{TABLE_ID\}\}/g, escapeHtml(tableId));

  const jsContainerId = scriptJson(containerId);
  const jsCanvasId = scriptJson(canvasId);
  const jsTemplateId = scriptJson(templateId);
  const jsRenderTargetId = scriptJson(renderTargetId);
  const jsChartGlobalKey = scriptJson(`chart_${templateId.replace(/[^a-zA-Z0-9]/g, '_')}`);

  // Statut de rendu posé sur le conteneur, lu par test/render-check.js et `kit-charts check` :
  // data-kc-render = ok | invalid | error, data-kc-error = raison.
  const initScriptContent = `
(function() {
  const container = document.getElementById(${jsContainerId});
  function setStatus(status, reason) {
    if (!container) return;
    container.setAttribute('data-kc-render', status);
    if (reason) container.setAttribute('data-kc-error', String(reason).slice(0, 500));
  }
  try {
    const customData = ${serializedData};
    const themeName = ${serializedTheme};
    const options = ${serializedOptions};
    const canvas = document.getElementById(${jsCanvasId});
    const mod = (typeof KitCharts !== 'undefined' && KitCharts[${jsTemplateId}]) || null;

    if (container && typeof KitChartsTheme !== 'undefined' && KitChartsTheme.applyThemeToContainer) {
      KitChartsTheme.applyThemeToContainer(container, themeName);
    }

    let result = null;
    if (mod && typeof mod.renderCard === 'function') {
      result = mod.renderCard(${jsContainerId}, customData, themeName);
    } else if (mod && typeof mod.createChart === 'function') {
      result = mod.createChart(${jsRenderTargetId}, customData, themeName, options);
    } else if (typeof createChart === 'function') {
      result = createChart(${jsRenderTargetId}, customData, themeName, options);
    } else {
      throw new Error('module du template ' + ${jsTemplateId} + ' introuvable');
    }
    window[${jsChartGlobalKey}] = result;${valueAxisScript}

    const earlyErrors = window.__kcErrors || [];
    const invalid = container && container.querySelector('[data-kc-invalid]');
    if (earlyErrors.length) {
      setStatus('error', earlyErrors[0]);
    } else if (invalid) {
      setStatus('invalid', invalid.getAttribute('data-kc-invalid'));
    } else {
      const host = document.getElementById(${jsRenderTargetId});
      const chartOk = canvas && typeof Chart !== 'undefined' && Chart.getChart && Chart.getChart(canvas);
      const domOk = host && host.tagName !== 'CANVAS' && host.children.length > 0;
      const cardOk = mod && typeof mod.renderCard === 'function' && container && container.children.length > 0;
      let painted = false;
      if (!chartOk && !domOk && !cardOk && canvas && canvas.width && canvas.height) {
        const px = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
        for (let i = 3; i < px.length; i += 4) { if (px[i] !== 0) { painted = true; break; } }
      }
      if (chartOk || domOk || cardOk || painted) setStatus('ok');
      else setStatus('error', 'rendu vide : aucun graphique, aucun DOM, canvas vierge');
    }
  } catch (err) {
    setStatus('error', err && err.message ? err.message : err);
    console.error('[kit-charts] Erreur lors de l\\'initialisation du graphique ' + ${jsTemplateId} + ':', err);
  }
})();
  `.trim();

  return {
    templateId,
    templateEntry,
    themeName,
    tokens,
    validationReport,
    title,
    domFragment,
    initScriptContent,
    jsTemplateContent,
    plugins: CHART_PLUGINS[templateId] || [],
    needsAtlas: templateId === 'choropleth-map' || templateId === 'bubble-map',
    needsStatHelpers: STAT_HELPERS_USAGE_RE.test(jsTemplateContent)
  };
}

/** Variables CSS de thème injectées dans :root (page) ou sur l'enveloppe (snippet). */
function themeCssVars(tokens) {
  return `
    --kc-bg: ${tokens.bg || '#FFFFFF'};
    --kc-bg-card: ${tokens.surface || tokens.surfaceRaised || '#FFFFFF'};
    --kc-border: ${tokens.border || '#E2E8F0'};
    --kc-border-strong: ${tokens.borderStrong || '#CBD5E1'};
    --kc-text-primary: ${tokens.textPrimary || '#0F172A'};
    --kc-text-secondary: ${tokens.textSecondary || '#334155'};
    --kc-text-muted: ${tokens.textMuted || '#64748B'};
    --kc-font-family: ${tokens.fontFamily || 'Inter, sans-serif'};
    --kc-font-mono: ${tokens.fontMono || 'monospace'};
    --kc-focal: ${tokens.emphasis?.focal || tokens.palette?.[0] || '#2B8CBE'};
    --kc-positive: ${tokens.semantic?.positive || '#2E7D32'};
    --kc-negative: ${tokens.semantic?.negative || '#C62828'};
    --kc-warning: ${tokens.semantic?.warning || '#EF6C00'};
  `;
}

/**
 * Balise d'une dépendance épinglée : <script src> vers le CDN, ou contenu local vérifié
 * (SHA-384) en mode hors ligne. `</script` est neutralisé dans le contenu inliné.
 */
function vendorScriptTag(url, offline) {
  if (!offline) return `  <script src="${url}"></script>`;
  return `  <!-- ${parsePinnedUrl(url).pkg}@${parsePinnedUrl(url).version} (copie locale vérifiée) -->\n  <script>\n${readVendor(url).replace(/<\/script/gi, '<\\/script')}\n  </script>`;
}

const REGEX_PREV_KEYWORDS = new Set([
  'return',
  'case',
  'in',
  'of',
  'typeof',
  'void',
  'delete',
  'throw',
  'new',
  'else',
  'do',
  'yield',
  'await'
]);

/** Indique si un `/` à la position `pos` ouvre un littéral regex plutôt qu'une division. */
function isRegexStart(code, pos) {
  let j = pos - 1;
  while (j >= 0 && /\s/.test(code[j])) j--;
  if (j < 0) return true;
  const ch = code[j];
  if (ch === ')' || ch === ']') return false;
  if (/[A-Za-z0-9_$]/.test(ch)) {
    let k = j;
    while (k >= 0 && /[A-Za-z0-9_$]/.test(code[k])) k--;
    const word = code.slice(k + 1, j + 1);
    return REGEX_PREV_KEYWORDS.has(word);
  }
  return true;
}

/** Trouve l'accolade fermante `}` correspondant à `{` en `openIdx` (hors chaînes/commentaires/regex). */
function findBalancedBraceEnd(code, openIdx) {
  let depth = 0;
  const n = code.length;
  for (let i = openIdx; i < n; i++) {
    const ch = code[i];
    if (ch === "'" || ch === '"' || ch === '`') {
      const q = ch;
      i++;
      while (i < n && code[i] !== q) {
        if (code[i] === '\\') i++;
        i++;
      }
      continue;
    }
    if (ch === '/' && code[i + 1] === '/') {
      i += 2;
      while (i < n && code[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && code[i + 1] === '*') {
      i += 2;
      while (i < n && !(code[i] === '*' && code[i + 1] === '/')) i++;
      i++;
      continue;
    }
    if (ch === '/' && isRegexStart(code, i)) {
      i++;
      let inClass = false;
      while (i < n && (inClass || code[i] !== '/')) {
        if (code[i] === '\\') i++;
        else if (code[i] === '[') inClass = true;
        else if (code[i] === ']') inClass = false;
        i++;
      }
      continue;
    }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** Supprime les commentaires JS et lignes/indentations superflues en préservant chaînes et regex. */
function stripJsCommentsAndWhitespace(code) {
  let out = '';
  const n = code.length;
  for (let i = 0; i < n; i++) {
    const ch = code[i];
    if (ch === "'" || ch === '"' || ch === '`') {
      const q = ch;
      out += ch;
      i++;
      while (i < n) {
        out += code[i];
        if (code[i] === '\\' && i + 1 < n) {
          out += code[++i];
        } else if (code[i] === q) {
          break;
        }
        i++;
      }
      continue;
    }
    if (ch === '/' && code[i + 1] === '/') {
      i += 2;
      while (i < n && code[i] !== '\n') i++;
      if (i < n && code[i] === '\n') out += '\n';
      continue;
    }
    if (ch === '/' && code[i + 1] === '*') {
      i += 2;
      while (i < n && !(code[i] === '*' && code[i + 1] === '/')) i++;
      i++;
      out += ' ';
      continue;
    }
    if (ch === '/' && isRegexStart(code, i)) {
      out += ch;
      i++;
      let inClass = false;
      while (i < n) {
        out += code[i];
        if (code[i] === '\\' && i + 1 < n) {
          out += code[++i];
        } else if (code[i] === '[') {
          inClass = true;
        } else if (code[i] === ']') {
          inClass = false;
        } else if (!inClass && code[i] === '/') {
          break;
        }
        i++;
      }
      continue;
    }
    out += ch;
  }
  return out
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean)
    .join('\n');
}

/** Supprime une déclaration top-level (`function name(...) { ... }` ou `const name = { ... };`). */
function stripTopLevelDecl(code, headerRe) {
  const m = headerRe.exec(code);
  if (!m) return code;
  const braceIdx = code.indexOf('{', m.index + m[0].length - 1);
  if (braceIdx < 0) return code;
  const endBrace = findBalancedBraceEnd(code, braceIdx);
  if (endBrace < 0) return code;
  let end = endBrace + 1;
  while (end < code.length && (code[end] === ';' || code[end] === ' ' || code[end] === '\t')) end++;
  if (code[end] === '\r') end++;
  if (code[end] === '\n') end++;
  return code.slice(0, m.index) + code.slice(end);
}

const slimThemeCache = new Map();

/**
 * Allège `themes/theme-tokens.js` pour l'inlining dans une page HTML autonome :
 * - ne conserve que le thème actif dans `THEMES` (sauf `allThemes: true` pour les diaporamas)
 * - élague les 22 fonctions d'animation mortes si aucun graphique de la page ne les référence
 * - supprime le bloc `module.exports` (inutile dans le navigateur) ainsi que commentaires et blancs.
 * Validé par `new Function(...)` et mis en cache par `(thème, gardeAnimations, allThemes)`.
 */
function slimThemeTokensForPage(activeThemeName, keepAnimations = false, allThemes = false) {
  const themeModule = loadThemeModule();
  const resolved = themeModule.getThemeTokens ? themeModule.getThemeTokens(activeThemeName) : null;
  const canonicalTheme =
    (resolved && resolved.name && themeModule.THEMES && themeModule.THEMES[resolved.name] && resolved.name) ||
    (themeModule.THEMES && themeModule.THEMES[activeThemeName] && activeThemeName) ||
    themeModule.DEFAULT_THEME ||
    'colorbrewer-accessible';
  const cacheKey = `${allThemes ? 'ALL' : canonicalTheme}|${keepAnimations ? '1' : '0'}|${allThemes ? canonicalTheme : ''}`;
  const cached = slimThemeCache.get(cacheKey);
  if (cached !== undefined) return cached;

  const rawSource = readFileSafe('themes/theme-tokens.js');
  // Cache disque : l'élagage coûte ~20 ms à froid à chaque processus ; la clé couvre le contenu exact
  // de theme-tokens.js ET le code des fonctions d'élagage, donc aucun état périmé possible.
  const diskFile = slimDiskCachePath(rawSource, canonicalTheme, keepAnimations, allThemes);
  const fromDisk = diskFile ? readSlimDiskCache(diskFile) : null;
  if (fromDisk !== null) {
    slimThemeCache.set(cacheKey, fromDisk);
    return fromDisk;
  }

  let code = rawSource;
  let slimmed = false;
  try {
    // 1. Filtrer THEMES au seul thème actif (sauf allThemes: true, qui conserve les 10 thèmes)
    const activeThemeObj = themeModule.THEMES && themeModule.THEMES[canonicalTheme];
    if (!allThemes && activeThemeObj) {
      const themesMatch = /const\s+THEMES\s*=\s*\{/.exec(code);
      if (themesMatch) {
        const openIdx = code.indexOf('{', themesMatch.index);
        const endIdx = findBalancedBraceEnd(code, openIdx);
        if (endIdx > openIdx) {
          const singleThemesJson = JSON.stringify({ [canonicalTheme]: activeThemeObj })
            .replace(/</g, '\\u003c')
            .replace(/>/g, '\\u003e');
          code = code.slice(0, openIdx) + singleThemesJson + code.slice(endIdx + 1);
          code = code.replace(
            /const\s+DEFAULT_THEME\s*=\s*['"][^'"]+['"]\s*;/,
            `const DEFAULT_THEME = ${JSON.stringify(canonicalTheme)};`
          );
        }
      }
    } else if (allThemes && activeThemeObj) {
      code = code.replace(
        /const\s+DEFAULT_THEME\s*=\s*['"][^'"]+['"]\s*;/,
        `const DEFAULT_THEME = ${JSON.stringify(canonicalTheme)};`
      );
    }

    // 2. Supprimer le bloc CommonJS `if (typeof module !== 'undefined' && module.exports) { ... }`
    code = stripTopLevelDecl(code, /if\s*\(\s*typeof\s+module\s*!==\s*['"]undefined['"]\s*&&\s*module\.exports\s*\)\s*\{/);

    // 3. Élaguer les fonctions d'animation mortes si aucun template de la page ne les appelle
    if (!keepAnimations) {
      for (const sym of DEAD_ANIMATION_SYMBOLS) {
        if (!code.includes(sym)) continue; // déjà retirée de la source : aucune passe d'élagage
        code = stripTopLevelDecl(code, new RegExp(`(^|\\n)function\\s+${sym}\\s*\\([^)]*\\)\\s*\\{`));
        code = stripTopLevelDecl(code, new RegExp(`(^|\\n)(?:const|let|var)\\s+${sym}\\s*=\\s*\\{`));
        code = code.replace(new RegExp(`^[ \\t]*${sym},?[ \\t]*\\r?\\n`, 'gm'), '');
        code = code.replace(new RegExp(`^[ \\t]*window\\.${sym}\\s*=\\s*${sym};[ \\t]*\\r?\\n`, 'gm'), '');
      }
    }

    // 4. Supprimer commentaires et lignes/indentations vides
    code = stripJsCommentsAndWhitespace(code).replace(/<\/script/gi, '<\\/script');

    // 5. Validation syntaxique stricte (filet de sécurité absolu)
    new Function(code);
    slimmed = true;
  } catch (e) {
    code = rawSource.replace(/<\/script/gi, '<\\/script');
  }

  slimThemeCache.set(cacheKey, code);
  if (slimmed && diskFile) writeSlimDiskCache(diskFile, code);
  return code;
}

/** Identifiant de l'utilisateur courant (POSIX) ou 'user' ; sert à nommer le dossier de cache privé. */
const cacheUid = () => (typeof process.getuid === 'function' ? process.getuid() : 'user');

/**
 * Dossier privé du cache disque : `<tmpdir>/kc-theme-slim-<uid>`, créé en 0700.
 * Anti-empoisonnement de /tmp (Linux multi-utilisateurs) : ce doit être un vrai dossier (ni lien
 * symbolique), appartenir à l'utilisateur courant et n'être accessible qu'à lui (POSIX) ;
 * sinon retourne null et le cache disque est désactivé (repli calcul en mémoire).
 * @returns {string | null}
 */
function slimCacheDir() {
  try {
    const dir = path.join(os.tmpdir(), `kc-theme-slim-${cacheUid()}`);
    try {
      fs.mkdirSync(dir, { mode: 0o700 });
    } catch (e) {
      if (!e || e.code !== 'EEXIST') return null;
    }
    const st = fs.lstatSync(dir);
    if (st.isSymbolicLink() || !st.isDirectory()) return null;
    if (typeof process.getuid === 'function' && (st.uid !== process.getuid() || (st.mode & 0o077) !== 0)) return null;
    return dir;
  } catch (e) {
    return null;
  }
}

/**
 * Chemin du cache disque du thème allégé, ou null s'il est désactivé (KC_NO_THEME_CACHE=1) ou si
 * le dossier privé n'est pas sûr. Clé = sha256(source brute + code des fonctions d'élagage +
 * symboles) : toute modification de theme-tokens.js ou de l'élagage change le nom du fichier.
 */
function slimDiskCachePath(rawSource, theme, keepAnimations, allThemes = false) {
  if (process.env.KC_NO_THEME_CACHE === '1') return null;
  try {
    const dir = slimCacheDir();
    if (!dir) return null;
    const h = crypto.createHash('sha256');
    h.update(rawSource);
    h.update('\0');
    h.update([slimThemeTokensForPage, stripTopLevelDecl, stripJsCommentsAndWhitespace, findBalancedBraceEnd, isRegexStart].map(String).join('\0'));
    h.update(DEAD_ANIMATION_SYMBOLS.join(','));
    const key = h.digest('hex').slice(0, 24);
    const safeTheme = String(theme).replace(/[^A-Za-z0-9-]/g, '_');
    return path.join(dir, `v1-${key}-${safeTheme}-${keepAnimations ? 'a' : 'n'}${allThemes ? '-all' : ''}.js`);
  } catch (e) {
    return null;
  }
}

/**
 * Lit le cache disque ; format `<sha256 du corps>\n<corps>`. Refuse un lien symbolique, un
 * fichier d'un autre utilisateur ou lisible par d'autres (POSIX), et tout écart de hash.
 */
function readSlimDiskCache(file) {
  try {
    const st = fs.lstatSync(file);
    if (st.isSymbolicLink() || !st.isFile()) return null;
    if (typeof process.getuid === 'function' && (st.uid !== process.getuid() || (st.mode & 0o022) !== 0)) return null;
    const data = fs.readFileSync(file, 'utf8');
    const nl = data.indexOf('\n');
    if (nl !== 64) return null;
    const body = data.slice(nl + 1);
    return crypto.createHash('sha256').update(body).digest('hex') === data.slice(0, nl) ? body : null;
  } catch (e) {
    return null;
  }
}

/** Écriture atomique (fichier temporaire 0600 exclusif puis rename) ; toute erreur est ignorée. */
function writeSlimDiskCache(file, body) {
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(tmp, `${crypto.createHash('sha256').update(body).digest('hex')}\n${body}`, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    fs.renameSync(tmp, file);
  } catch (e) {
    try { fs.rmSync(tmp, { force: true }); } catch (e2) { /* ignoré */ }
  }
}

/**
 * Assemble une page HTML autonome autour d'un ou plusieurs graphiques préparés.
 * Moteur de thèmes, fonctions statistiques et code de chaque template ne sont inclus qu'une fois.
 * `shell: 'diaporama'` remplace le CSS du body et du conteneur (page plein écran, sans marge ni
 * défilement) ; `extraScripts` (code JS, inclus après les templates) et `afterInit` (code lancé
 * après l'initialisation des graphiques) servent au moteur du diaporama. `ready` (expression JS
 * d'une promesse) retarde l'initialisation des graphiques jusqu'à sa résolution, par exemple le
 * temps que les polices intégrées soient prêtes ; sans lui, la page est inchangée.
 * @param {{title: string, tokens: Object, charts: Object[], bodyHtml: string, offline?: boolean, maxWidth?: number,
 *   extraCss?: string, activeStyleCss?: string, shell?: string, extraScripts?: string[], headTags?: string[],
 *   afterInit?: string, ready?: string, allThemes?: boolean, includeAllTemplates?: boolean, htmlAttrs?: string}} page
 */
function assemblePage({
  title,
  tokens,
  charts,
  bodyHtml,
  offline,
  maxWidth,
  extraCss,
  activeStyleCss,
  shell,
  extraScripts,
  headTags,
  afterInit,
  ready,
  allThemes,
  includeAllTemplates,
  htmlAttrs
}) {
  const deckShell = shell === 'diaporama';
  const keepAllThemes = allThemes !== undefined ? Boolean(allThemes) : deckShell;
  const embedAllTemplates = includeAllTemplates !== undefined ? Boolean(includeAllTemplates) : deckShell;
  const htmlAttrStr = htmlAttrs !== undefined ? (htmlAttrs ? ` ${htmlAttrs}` : '') : (deckShell ? ' data-kc-standalone="true"' : '');
  const activeThemeName = (tokens && tokens.name) || (charts[0] && charts[0].themeName) || 'colorbrewer-accessible';
  const keepAnimations =
    charts.some(c => DEAD_ANIMATION_USAGE_RE.test(c.jsTemplateContent || '')) ||
    (extraScripts || []).some(s => DEAD_ANIMATION_USAGE_RE.test(String(s || '')));
  const themeTokensContent = slimThemeTokensForPage(activeThemeName, keepAnimations, keepAllThemes);
  const needsStatHelpers = embedAllTemplates || charts.some(c => c.needsStatHelpers);
  const statHelpersContent = needsStatHelpers && fs.existsSync(STATS_PATH) ? readFileSafe('themes/stat-helpers.js') : '';

  // Hors ligne : pas de Google Fonts, la pile de polices du thème se replie sur les polices système.
  const googleFontsLink = tokens.googleFontsUrl && !offline
    ? `<link rel="preconnect" href="https://fonts.googleapis.com">\n  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n  <link href="${tokens.googleFontsUrl}" rel="stylesheet">`
    : '';

  // Plugins Chart.js non-core requis (ex : treemap, sankey, candlestick), dédoublonnés dans l'ordre.
  const pluginUrls = embedAllTemplates ? ALL_DECK_PLUGIN_URLS.slice() : [];
  charts.forEach(c => c.plugins.forEach(u => { if (!pluginUrls.includes(u)) pluginUrls.push(u); }));
  const chartPluginTags = pluginUrls.map(u => vendorScriptTag(u, offline)).join('\n');

  const templateScripts = [];
  if (embedAllTemplates) {
    templateScripts.push(`  <!-- Bundle Complet des 73 Templates kit-charts -->\n  <script>\n${buildAllTemplatesBundle()}\n  </script>`);
  } else {
    const seen = new Set();
    charts.forEach(c => {
      if (seen.has(c.templateId)) return;
      seen.add(c.templateId);
      templateScripts.push(`  <!-- Logique Spécifique du Template : ${c.templateId} -->\n  <script>\n${c.jsTemplateContent}\n  </script>`);
    });
  }
  const worldAtlasCode = (embedAllTemplates || charts.some(c => c.needsAtlas)) ? getWorldAtlasCode() : '';
  const initScripts = charts.map(c => c.initScriptContent).join('\n');
  const initBody = `${initScripts}${afterInit ? `\n      ${afterInit}` : ''}`;
  const inlineScript = code => `  <script>\n${String(code).replace(/<\/script/gi, '<\\/script')}\n  </script>`;
  const extraScriptTags = (extraScripts || []).map(inlineScript).join('\n');
  const headTagBlock = headTags && headTags.length ? `\n${headTags.join('\n')}` : '';
  const activeStyleBlock = activeStyleCss ? `\n  <style id="kc-active-style">\n${activeStyleCss}\n  </style>` : '';
  const rootColorScheme = deckShell ? `\n    color-scheme: ${tokens.isDark ? 'dark' : 'light'};` : '';
  const shellCss = deckShell
    ? `
    body {
      font-family: var(--kc-font-family);
      background-color: var(--kc-bg);
      color: var(--kc-text-primary);
      margin: 0;
      padding: 0;
      overflow: hidden;
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
    }`
    : `
    body {
      font-family: var(--kc-font-family);
      background-color: var(--kc-bg);
      color: var(--kc-text-primary);
      padding: 2rem;
      display: flex;
      justify-content: center;
      align-items: center;
      min-height: 100vh;
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
    }
    .kit-charts-standalone-container {
      width: 100%;
      max-width: ${maxWidth || 900}px;
      margin: 0 auto;
    }
    /* Téléphone : marge de page réduite, la place va au graphique */
    @media (max-width: 520px) {
      body { padding: 0.75rem; }
    }`;
  const body = deckShell ? bodyHtml : `<div class="kit-charts-standalone-container">\n    ${bodyHtml}\n  </div>`;

  return `<!DOCTYPE html>
<html lang="fr"${htmlAttrStr}>
<head>
  <meta charset="UTF-8">
  <script>
    // Erreurs de chargement (CDN, plugin, template) collectées avant tout le reste, pour data-kc-render.
    window.__kcErrors = [];
    window.addEventListener('error', function(e) {
      window.__kcErrors.push(e.message || ('ressource non chargée : ' + ((e.target && (e.target.src || e.target.href)) || 'inconnue')));
    }, true);
  </script>
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)} — kit-charts</title>
  ${googleFontsLink}
  <style>
    :root {
      ${themeCssVars(tokens)}${rootColorScheme}
    }
    *, *::before, *::after {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }${shellCss}${extraCss || ''}
    @media (prefers-reduced-motion: reduce) {
      * {
        animation-duration: 0.01ms !important;
        animation-iteration-count: 1 !important;
        transition-duration: 0.01ms !important;
      }
    }
  </style>${activeStyleBlock}${headTagBlock}

  <!-- Dépendances Chart.js UMD Officielles -->
${vendorScriptTag(VENDOR['chart.js'], offline)}
  <!-- Plugins Chart.js non-core requis (contrôleurs treemap / matrix / sankey / candlestick) -->
${chartPluginTags}${statHelpersContent ? `

  <!-- Fonctions Statistiques kit-charts (chargées uniquement pour les templates consommateurs) -->
  <script>
(function () {
${statHelpersContent}
})();
  </script>` : ''}

  <!-- Moteur de Thèmes kit-charts -->
  <script>
${themeTokensContent}
  </script>
${worldAtlasCode ? `
  <!-- Données Cartographiques World Atlas 110m -->
  <script>
${worldAtlasCode}
  </script>` : ''}

${templateScripts.join('\n')}${extraScriptTags ? `\n${extraScriptTags}` : ''}
</head>
<body>
  ${body}

  <script>
    document.addEventListener('DOMContentLoaded', function() {
      ${ready ? `var run = function() {\n      ${initBody}\n      };\n      (${ready}).then(run, run);` : initBody}
    });
  </script>
</body>
</html>`;
}

/**
 * Résout le chemin de sortie (toujours isolé dans un sous-dossier propre) et écrit la page
 * et sa spec à côté.
 */
function writeOutput(outputOption, html, rawSpec) {
  let absOutput = path.isAbsolute(outputOption) ? outputOption : path.resolve(process.cwd(), outputOption);
  const parsedPath = path.parse(absOutput);
  const parentDirName = path.basename(parsedPath.dir);

  // Si le fichier cible est placé directement à la racine de output/ (ex: output/mon-graph.html)
  // on l'isole automatiquement dans son sous-dossier dédié output/mon-graph/mon-graph.html
  if (parentDirName === 'output' && parsedPath.ext) {
    const subfolderName = parsedPath.name;
    absOutput = path.join(parsedPath.dir, subfolderName, `${subfolderName}.html`);
  } else if (!parsedPath.ext) {
    // Si c'est un dossier (ex: output/mon-graph), on génère index.html à l'intérieur
    absOutput = path.join(absOutput, 'index.html');
  }

  const parentDir = path.dirname(absOutput);
  if (!fs.existsSync(parentDir)) {
    fs.mkdirSync(parentDir, { recursive: true });
  }
  fs.writeFileSync(absOutput, html, 'utf8');

  // Sauvegarde automatique du contrat JSON associé dans le même sous-dossier
  if (rawSpec && typeof rawSpec === 'object') {
    fs.writeFileSync(path.join(parentDir, 'spec.json'), JSON.stringify(rawSpec, null, 2), 'utf8');
  }
  return absOutput;
}

/**
 * Compile une spécification Dataviz en page HTML autonome ou snippet.
 * Une spec qui porte `charts` (tableau de specs) est une page à plusieurs graphiques : compilePage.
 *
 * @param {Object} rawSpec - Spécification (dataviz-spec.json ou objet options)
 * @param {Object} [options={}] - Options de compilation (output, format, strict, offline)
 * @returns {Object} { success: boolean, html: string, outputPath?: string, report: Object }
 */
function compileChart(rawSpec, options = {}) {
  if (rawSpec && Array.isArray(rawSpec.charts)) return compilePage(rawSpec, options);

  const part = prepareChart(rawSpec, options);
  const { templateId, themeName, tokens, validationReport } = part;

  // Mode Snippet
  if (options.format === 'snippet') {
    const snippetHtml = `
<!-- kit-charts snippet : ${templateId} (${themeName}) -->
<div style="${themeCssVars(tokens)}">
  ${part.domFragment}
</div>
<script>
${part.initScriptContent}
</script>
    `.trim();

    return {
      success: true,
      html: snippetHtml,
      templateId,
      themeName,
      validationReport
    };
  }

  const fullHtml = assemblePage({
    title: part.title,
    tokens,
    charts: [part],
    bodyHtml: part.domFragment,
    offline: options.offline
  });

  const finalOutputPath = options.output ? writeOutput(options.output, fullHtml, rawSpec) : options.output;

  return {
    success: true,
    html: fullHtml,
    outputPath: finalOutputPath,
    templateId,
    themeName,
    validationReport,
    stats: {
      htmlLength: fullHtml.length,
      generatedAt: new Date().toISOString()
    }
  };
}

// Au-delà, le lecteur ne retient plus l'ensemble : mieux vaut deux pages.
const MAX_CHARTS_PER_PAGE = 6;
const MAX_PAGE_COLUMNS = 3;
const PAGE_PRESETS = ['uniform', 'kpi-band', 'hero-detail', 'focus-aside'];

/** Indique si une spec appartient à la famille des cartes KPI (`00-kpi-card`). */
function isKpiCardSpec(spec) {
  if (!spec || typeof spec !== 'object') return false;
  const templateId = spec.targetTemplateId || spec.templateId || spec.template;
  const entry = templateId ? getTemplateEntry(templateId) : null;
  return Boolean(entry && entry.family === '00-kpi-card');
}

/** Compte les cartes KPI consécutives en tête d'une page multi-graphiques. */
function countLeadingKpis(charts) {
  let n = 0;
  while (n < charts.length && isKpiCardSpec(charts[n])) n++;
  return n;
}

/**
 * Largeur par défaut d'une cellule (en colonnes sur une grille de 12) pour les presets sémantiques :
 * - kpi-band (Shneiderman Overview-first) : 2-4 KPI égaux en tête (6/4/3), suite en 12 ou 6
 * - hero-detail (Pyramide de Minto) : graphique 0 en 12, suivants en 6
 * - focus-aside (proportionnalité signal/contexte) : graphique 0 en 8, graphique 1 en 4, suite en 6
 */
function presetCellSpan(preset, index, total, leadingKpis) {
  if (preset === 'kpi-band') {
    if (index < leadingKpis) return 12 / Math.min(leadingKpis, 4);
    const rest = total - leadingKpis;
    return rest === 1 ? 12 : 6;
  }
  if (preset === 'hero-detail') {
    return index === 0 ? 12 : 6;
  }
  if (preset === 'focus-aside') {
    if (index === 0) return 8;
    if (index === 1) return 4;
    return 6;
  }
  return 1;
}

/**
 * Valide une page à plusieurs graphiques : chaque graphique avec validateChartSpec (erreurs
 * préfixées par charts[i]), plus les règles de page (nombre de graphiques, colonnes, preset). Le thème
 * de la page s'impose à tous les graphiques : un seul thème par page.
 * @param {Object} pageSpec - { layout, colorStrategy: { themeName }, charts: [spec, ...] }
 * @returns {Object} rapport { valid, errors, warnings, summary, charts: [rapport par graphique] }
 */
function validatePageSpec(pageSpec) {
  const errors = [];
  const warnings = [];
  const charts = Array.isArray(pageSpec.charts) ? pageSpec.charts : [];
  const layout = pageSpec.layout || {};
  if (charts.length === 0) {
    errors.push({ ruleId: 'PAGE_EMPTY', message: 'La page ne contient aucun graphique (charts vide).', suggestion: 'Ajouter au moins une spec dans charts.' });
  }
  if (charts.length > MAX_CHARTS_PER_PAGE) {
    errors.push({ ruleId: 'PAGE_TOO_MANY_CHARTS', message: `${charts.length} graphiques sur une page (maximum ${MAX_CHARTS_PER_PAGE}) : le lecteur ne retient plus l'ensemble.`, suggestion: 'Garder les graphiques qui portent le message, ou répartir sur deux pages.' });
  }
  const columns = layout.columns === undefined ? null : layout.columns;
  if (columns !== null && (!Number.isInteger(columns) || columns < 1 || columns > MAX_PAGE_COLUMNS)) {
    errors.push({ ruleId: 'PAGE_COLUMNS', message: `layout.columns = ${JSON.stringify(columns)} : entier de 1 à ${MAX_PAGE_COLUMNS} attendu.`, suggestion: '2 colonnes pour 2 à 4 graphiques, 3 pour une rangée de cartes KPI.' });
  }
  const hasPreset = layout.preset !== undefined && layout.preset !== null;
  const preset = hasPreset ? layout.preset : 'uniform';
  if (hasPreset && (typeof preset !== 'string' || !PAGE_PRESETS.includes(preset))) {
    errors.push({
      ruleId: 'PAGE_PRESET_UNKNOWN',
      message: `layout.preset = ${JSON.stringify(layout.preset)} inconnu. Presets valides : ${PAGE_PRESETS.join(', ')}.`,
      suggestion: `Utiliser un preset valide (${PAGE_PRESETS.join(', ')}) ou omettre layout.preset.`
    });
  } else if (charts.length > 0) {
    if (preset === 'kpi-band') {
      const leadingKpis = countLeadingKpis(charts);
      if (leadingKpis === 0) {
        warnings.push({
          ruleId: 'PAGE_PRESET_MISMATCH',
          message: 'Preset "kpi-band" sans carte KPI (00-kpi-card) en tête de page.',
          suggestion: 'Placer 2 à 4 cartes KPI en tête de charts, ou utiliser "hero-detail" / "uniform".'
        });
      } else if (leadingKpis > 4) {
        warnings.push({
          ruleId: 'PAGE_PRESET_MISMATCH',
          message: `Preset "kpi-band" avec ${leadingKpis} cartes KPI en tête (maximum recommandé : 4, mémoire de travail Cowan).`,
          suggestion: 'Limiter le bandeau supérieur à 2–4 cartes KPI clés.'
        });
      }
    } else if ((preset === 'hero-detail' || preset === 'focus-aside') && charts.length < 2) {
      warnings.push({
        ruleId: 'PAGE_PRESET_MISMATCH',
        message: `Preset "${preset}" utilisé avec ${charts.length} graphique (au moins 2 attendus pour établir une hiérarchie visuelle).`,
        suggestion: 'Ajouter un graphique complémentaire ou utiliser le preset "uniform".'
      });
    }
  }
  if (!layout.title || !String(layout.title).trim()) {
    warnings.push({ ruleId: 'PAGE_MISSING_TITLE', message: 'La page n\'a pas de titre (layout.title).', suggestion: 'Un titre de page qui énonce le message d\'ensemble.' });
  }
  const reports = charts.map((spec, i) => {
    const idLabel = spec && typeof spec === 'object' ? (spec.targetTemplateId || '?') : '?';
    const r = validateChartSpec(spec);
    r.errors.forEach(e => errors.push(Object.assign({}, e, { message: `charts[${i}] (${idLabel}) : ${e.message}` })));
    r.warnings.forEach(w => warnings.push(Object.assign({}, w, { message: `charts[${i}] (${idLabel}) : ${w.message}` })));
    return r;
  });
  const valid = errors.length === 0;
  return {
    valid,
    errors,
    warnings,
    charts: reports,
    summary: valid
      ? `Page conforme : ${charts.length} graphique(s), ${warnings.length} avertissement(s).`
      : `Page non conforme : ${errors.length} erreur(s) bloquante(s), ${warnings.length} avertissement(s).`
  };
}

/**
 * Compile une page à plusieurs graphiques (tableau de bord, rapport) en un seul HTML :
 * un thème, une grille, et le code partagé chargé une seule fois.
 *
 * pageSpec = {
 *   layout: { title, subtitle, footnote, columns: 1..3, preset: 'uniform'|'kpi-band'|'hero-detail'|'focus-aside' },
 *   colorStrategy: { themeName },
 *   charts: [ spec, ... ]   // specs habituelles ; layout.span élargit une cellule et prime sur le preset
 * }
 */
function compilePage(pageSpec, options = {}) {
  const themeModule = loadThemeModule();
  const firstThemed = Array.isArray(pageSpec.charts)
    ? pageSpec.charts.find(c => c && typeof c === 'object' && c.colorStrategy?.themeName)
    : null;
  const themeName =
    pageSpec.colorStrategy?.themeName ||
    firstThemed?.colorStrategy.themeName ||
    themeModule.DEFAULT_THEME ||
    'colorbrewer-accessible';
  const tokens = themeModule.getThemeTokens(themeName);
  const validationReport = validatePageSpec(pageSpec);
  if (options.strict && !validationReport.valid) {
    throw new Error(`Échec de validation de la page :\n${validationReport.errors.map(e => ` - [${e.ruleId}] ${e.message}${e.suggestion ? `\n   Correctif : ${e.suggestion}` : ''}`).join('\n')}`);
  }

  const layout = pageSpec.layout || {};
  const rawCharts = Array.isArray(pageSpec.charts) ? pageSpec.charts : [];
  const charts = rawCharts.map((spec, i) =>
    prepareChart(spec, {
      strict: false,
      theme: themeName,
      label: `charts[${i}]`,
      index: i,
      skipValidation: true,
      validationReport: validationReport.charts[i]
    })
  );
  const preset = typeof layout.preset === 'string' && PAGE_PRESETS.includes(layout.preset) ? layout.preset : 'uniform';
  const isSemanticPreset = preset !== 'uniform';
  const columns = Math.min(Math.max(parseInt(layout.columns, 10) || (charts.length >= 2 ? 2 : 1), 1), MAX_PAGE_COLUMNS);
  const gridCols = isSemanticPreset ? 12 : columns;
  const leadingKpis = preset === 'kpi-band' ? countLeadingKpis(rawCharts) : 0;
  const cells = charts.map((c, i) => {
    const rawSpan = rawCharts[i]?.layout?.span;
    const explicitSpan = rawSpan !== undefined && rawSpan !== null ? parseInt(rawSpan, 10) : NaN;
    const defaultSpan = isSemanticPreset ? presetCellSpan(preset, i, charts.length, leadingKpis) : 1;
    const span = Number.isInteger(explicitSpan) && explicitSpan >= 1 ? Math.min(explicitSpan, gridCols) : defaultSpan;
    return `<div class="kc-page-cell"${span > 1 ? ` style="grid-column: span ${span}"` : ''}>\n      ${c.domFragment}\n    </div>`;
  });
  const title = layout.title || 'kit-charts';
  const header = `<header class="kc-page-header">
      ${layout.title ? `<h1 class="kc-page-title">${escapeHtml(layout.title)}</h1>` : ''}
      ${layout.subtitle ? `<p class="kc-page-subtitle">${escapeHtml(layout.subtitle)}</p>` : ''}
    </header>`;
  const footer = layout.footnote ? `<p class="kc-page-footnote">${escapeHtml(layout.footnote)}</p>` : '';
  const bodyHtml = `<div class="kc-page" data-kc-page="${charts.length}" data-kc-preset="${preset}">
    ${header}
    <div class="kc-page-grid" style="--kc-cols: ${gridCols}">
    ${cells.join('\n    ')}
    </div>
    ${footer}
  </div>`;
  const extraCss = `
    .kc-page { display: flex; flex-direction: column; gap: 1.5rem; }
    .kc-page-title { font-size: 1.6rem; font-weight: 700; line-height: 1.25; color: var(--kc-text-primary); }
    .kc-page-subtitle { margin-top: 0.35rem; font-size: 1rem; color: var(--kc-text-secondary); }
    .kc-page-footnote { font-size: 0.8rem; color: var(--kc-text-muted); }
    .kc-page-grid { display: grid; grid-template-columns: repeat(var(--kc-cols), minmax(0, 1fr)); gap: 1.25rem; align-items: start; }
    .kc-page-cell { min-width: 0; }
    @media (max-width: 768px) {
      .kc-page-grid { grid-template-columns: minmax(0, 1fr); }
      .kc-page-cell { grid-column: auto !important; }
    }`;
  const pageMaxWidth = isSemanticPreset
    ? (preset === 'kpi-band' && leadingKpis >= 3 ? 1440 : 1240)
    : (columns === 1 ? 900 : columns === 2 ? 1240 : 1440);

  const fullHtml = assemblePage({
    title,
    tokens,
    charts,
    bodyHtml,
    offline: options.offline,
    maxWidth: pageMaxWidth,
    extraCss
  });

  const finalOutputPath = options.output ? writeOutput(options.output, fullHtml, pageSpec) : options.output;
  return {
    success: true,
    html: fullHtml,
    outputPath: finalOutputPath,
    templateId: charts.map(c => c.templateId).join(', '),
    templateIds: charts.map(c => c.templateId),
    themeName,
    validationReport,
    stats: {
      htmlLength: fullHtml.length,
      charts: charts.length,
      generatedAt: new Date().toISOString()
    }
  };
}

/**
 * JSON sûr dans un <script> : < et > en < et > (aucune donnée ne ferme le bloc ni ne
 * forme une balise), U+2028 et U+2029 échappés (fins de ligne pour JavaScript).
 */
function scriptJson(value) {
  return JSON.stringify(value, null, 2)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(LINE_SEPARATORS, c => (c === LS ? '\\u2028' : '\\u2029'));
}
const LS = String.fromCharCode(0x2028);
const LINE_SEPARATORS = new RegExp(`[${LS}${String.fromCharCode(0x2029)}]`, 'g');

/**
 * Parse les arguments CLI
 */
function parseCliArgs(args) {
  const parsed = {
    options: {
      // CLI : une erreur bloquante de validation interdit la génération (exit 1).
      // --force rétablit l'ancien comportement (génère malgré les erreurs).
      strict: true,
      format: 'html',
      validate: true
    }
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--spec' || arg === '-s') {
      parsed.specFile = args[++i];
    } else if (arg === '--template' || arg === '-t') {
      parsed.template = args[++i];
    } else if (arg === '--data' || arg === '-d') {
      parsed.data = args[++i];
    } else if (arg === '--theme') {
      parsed.theme = args[++i];
    } else if (arg === '--polarity') {
      parsed.polarity = args[++i];
    } else if (arg === '--title') {
      parsed.title = args[++i];
    } else if (arg === '--subtitle') {
      parsed.subtitle = args[++i];
    } else if (arg === '--output' || arg === '-o') {
      parsed.options.output = args[++i];
    } else if (arg === '--format') {
      parsed.options.format = args[++i];
    } else if (arg === '--strict') {
      parsed.options.strict = true;
    } else if (arg === '--offline') {
      parsed.options.offline = true;
    } else if (arg === '--force') {
      parsed.options.strict = false;
    } else if (arg === '--json') {
      parsed.options.json = true;
    } else if (arg === '--help' || arg === '-h') {
      parsed.help = true;
    } else if (!arg.startsWith('-') && !parsed.specFile) {
      parsed.specFile = arg;
    }
  }

  return parsed;
}

/**
 * Point d'entrée CLI réutilisable in-process (retourne le code de sortie sans appeler process.exit).
 * @param {string[]} [args=process.argv.slice(2)]
 * @returns {number}
 */
function runCli(args = process.argv.slice(2)) {
  const cliArgs = parseCliArgs(args);

  if (cliArgs.help) {
    console.log(`Compilateur Déterministe kit-charts (compile-chart.js)

Usage:
  node compile-chart.js <dataviz-spec.json> [options]
  node compile-chart.js --template <templateId> --data <data.json> [options]

Options:
  --spec, -s <path>       Chemin vers dataviz-spec.json
  --template, -t <id>     ID du template (ex: bar-chart-vertical, kpi-standard)
  --data, -d <path|json>  Données JSON ou chemin vers un fichier JSON
  --theme <name>          Nom du thème (défaut: colorbrewer-accessible)
  --polarity <polarity>   HIGHER_IS_BETTER | LOWER_IS_BETTER | TARGET_BASED | NEUTRAL_CATEGORICAL
  --title <title>         Titre du graphique
  --subtitle <subtitle>   Sous-titre explicatif
  --output, -o <path>     Chemin du fichier HTML/snippet généré
  --format <html|snippet> Format de sortie (défaut: html)
  --offline               Inclut Chart.js et plugins vérifiés localement
  --strict                Bloquer si erreur de validation (défaut en CLI)
  --force                 Générer malgré les erreurs bloquantes (debug)
  --json                  Sortie JSON sur stdout
  --help, -h              Afficher cette aide`);
    return 0;
  }

  try {
    let spec = {};

    if (cliArgs.specFile) {
      const absSpec = path.isAbsolute(cliArgs.specFile) ? cliArgs.specFile : path.resolve(process.cwd(), cliArgs.specFile);
      if (!fs.existsSync(absSpec)) {
        console.error(`Erreur: Fichier de spécification non trouvé: "${absSpec}"`);
        return 1;
      }
      spec = JSON.parse(fs.readFileSync(absSpec, 'utf8'));
    }

    if (cliArgs.template) spec.targetTemplateId = cliArgs.template;
    if (cliArgs.theme) {
      spec.colorStrategy = spec.colorStrategy || {};
      spec.colorStrategy.themeName = cliArgs.theme;
    }
    if (cliArgs.polarity) {
      spec.colorStrategy = spec.colorStrategy || {};
      spec.colorStrategy.metricPolarity = cliArgs.polarity;
    }
    if (cliArgs.title) {
      spec.layout = spec.layout || {};
      spec.layout.title = cliArgs.title;
    }
    if (cliArgs.subtitle) {
      spec.layout = spec.layout || {};
      spec.layout.subtitle = cliArgs.subtitle;
    }
    if (cliArgs.data) {
      if (cliArgs.data.trim().startsWith('{') || cliArgs.data.trim().startsWith('[')) {
        spec.formattedData = JSON.parse(cliArgs.data);
      } else {
        const dataPath = path.isAbsolute(cliArgs.data) ? cliArgs.data : path.resolve(process.cwd(), cliArgs.data);
        spec.formattedData = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
      }
    }

    // Par défaut si pas d'output spécifié
    if (!cliArgs.options.output) {
      const outName = `${spec.targetTemplateId || 'chart'}-${Date.now()}.html`;
      cliArgs.options.output = path.join(process.cwd(), 'output', outName);
    }

    const result = compileChart(spec, cliArgs.options);

    if (cliArgs.options.json) {
      console.log(JSON.stringify({
        success: true,
        outputPath: result.outputPath,
        templateId: result.templateId,
        themeName: result.themeName,
        validation: result.validationReport,
        stats: result.stats
      }, null, 2));
    } else {
      const status = result.validationReport.valid
        ? 'OK'
        : 'FORCÉ (--force) : sortie non conforme';
      console.log(`${status} ${result.outputPath} (${result.stats.htmlLength} o)`);
      console.log(`template : ${result.templateId} ; thème : ${result.themeName}`);
      console.log(`validation : ${result.validationReport.summary}`);
    }

    return result.validationReport.valid ? 0 : 1;
  } catch (err) {
    if (cliArgs.options && cliArgs.options.json) {
      console.error(JSON.stringify({ success: false, error: err.message }, null, 2));
    } else {
      console.error(`Erreur de compilation : ${err.message}`);
    }
    return 1;
  }
}

// Interface CLI
if (require.main === module) {
  process.exit(runCli(process.argv.slice(2)));
}

module.exports = {
  hasSignedBars,
  applyFocus,
  applyMetricPolarity,
  compileChart,
  compilePage,
  validatePageSpec,
  PAGE_PRESETS,
  prepareChart,
  assemblePage,
  buildAllTemplatesBundle,
  ALL_DECK_PLUGIN_URLS,
  scriptJson,
  slimThemeTokensForPage,
  SAFE_DOM_ID_RE,
  themeCssVars,
  escapeHtml,
  loadRegistry,
  loadThemeModule,
  runCli
};
