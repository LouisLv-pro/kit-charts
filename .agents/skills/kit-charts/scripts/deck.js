// @ts-check
/**
 * @file deck.js
 * @description Diaporama en un appel (spec docs/specs/diaporama.md) : `kit-charts deck deck.json`
 * lit la demande, résout les analyses, construit chaque graphique par le chemin de `make`
 * (buildSpec), ajoute la structure (couverture, résumé, sommaire, intercalaires, conclusion,
 * annexe), choisit les gabarits, vérifie l'enchaînement, assemble une page unique et l'écrit de
 * façon atomique. Aussi : `describe-deck` (contrat en bref) et `brand check` (marque seule).
 *
 * Codes de sortie : 0 conforme, 1 erreur bloquante ou rendu en échec (rien n'est écrit), 2 usage.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '../../../..');
const GABARITS_DIR = path.join(ROOT_DIR, 'gabarits');
const themeTokens = require(path.join(ROOT_DIR, 'themes/theme-tokens.js'));
const { buildSpec, slugify, loadSource } = require('./make-chart.js');
const { prepareChart, assemblePage } = require('./compile-chart.js');
const { escapeHtml, loadRegistry, getTemplateEntry, readPackageFileCached } = require('./shared.js');
const { validateChartSpec, LENGTH_ENCODED_TEMPLATES } = require('./validate-chart.js');
const VD = require('./validate-deck.js');
const { resolveAnalyses, rowsToKpiObject, resolveUserPath } = require('./deck-data.js');
const { loadBrand, checkBrand } = require('./brand.js');
const DS = require('./deck-style.js');
const { INTENTS } = require('./recommend-template.js');

const DARK_THEME = 'nord-cognitive-dark';
const KPI_FAMILY = '00-kpi-card';
const TABLE_FAMILY = '09-tableaux-dataviz';
const KPI_CHART_FAMILY = /^0[1-6]-/;
const { COMPARABLE_FAMILY } = VD;
const STACKED = new Set(['stacked-bar-chart']);
/** Templates dont l'axe de valeur est déjà ramené à 0-100 % : pas d'échelle commune en valeurs brutes. */
const NORMALIZED_AXIS = new Set(['stacked-bar-100']);
const WRITTEN = ['index.html', 'deck.json', 'deck-resolu.json'];

class UsageError extends Error {}

// --- Gabarits ---------------------------------------------------------------------------------

/** @type {Map<string, {meta: any, module: any}> | null} */
let gabaritCache = null;
/** Gabarits sur disque (gabarits/<id>/gabarit.json) : la seule liste admise. */
function loadGabarits() {
  if (gabaritCache) return gabaritCache;
  gabaritCache = new Map();
  fs.readdirSync(GABARITS_DIR, { withFileTypes: true })
    .filter(e => e.isDirectory() && !e.name.startsWith('_') && fs.existsSync(path.join(GABARITS_DIR, e.name, 'gabarit.json')))
    .map(e => e.name)
    .sort()
    .forEach(id => {
      const dir = path.join(GABARITS_DIR, id);
      gabaritCache.set(id, { meta: JSON.parse(fs.readFileSync(path.join(dir, 'gabarit.json'), 'utf8')), module: require(path.join(dir, 'gabarit.js')) });
    });
  return gabaritCache;
}

// --- Petits utilitaires ---------------------------------------------------------------------

/** @param {any} v @param {number} i */
const pick = (v, i) => (Array.isArray(v) ? v[i] : v);
/** @param {any} v */
const text = v => (typeof v === 'string' && v.trim() ? v.trim() : null);
/** @param {any} o */
const clone = o => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));

/** @param {string} id */
const familyOf = id => {
  const t = getTemplateEntry(id);
  return (t && t.family) || null;
};

/** @type {Map<string, string>} */
const staticAssetCache = new Map();
/** @param {string} rel */
function readGabaritAsset(rel) {
  if (!staticAssetCache.has(rel)) staticAssetCache.set(rel, fs.readFileSync(path.join(GABARITS_DIR, rel), 'utf8'));
  return /** @type {string} */ (staticAssetCache.get(rel));
}

/** @param {string} rel @returns {string | null} */
function readOptionalGabaritAsset(rel) {
  const full = path.join(GABARITS_DIR, rel);
  if (!fs.existsSync(full)) return null;
  return readGabaritAsset(rel);
}

const ENGINE_MODULES = [
  'deck-model.js',
  'deck-storage.js',
  'deck-render.js',
  'sheet-parse.js',
  'editor-checks.js',
  'editor-appearance.js',
  'editor-gallery.js',
  'editor-sheet.js',
  'editor-fragments.js',
  'editor-stage.js',
  'editor-filmstrip.js',
  'editor-inspector.js',
  'present.js',
  'moteur.js'
];

const LS = String.fromCharCode(0x2028);
const LINE_SEPARATORS = new RegExp(`[${LS}${String.fromCharCode(0x2029)}]`, 'g');
/** JSON compact et sûr pour <script type="application/json"> (<, >, U+2028, U+2029 échappés). @param {any} value */
function compactScriptJson(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(LINE_SEPARATORS, c => (c === LS ? '\\u2028' : '\\u2029'));
}

/** @type {string | null} */
let deckCatalogJsonCache = null;
/** Catalogue statique des 12 gabarits et 73 templates (JSON pré-sérialisé, mis en cache). */
function getDeckCatalogJson() {
  if (deckCatalogJsonCache !== null) return deckCatalogJsonCache;
  const gabarits = [...loadGabarits().values()].map(g => g.meta);
  const registry = loadRegistry();
  const templates = (registry.templates || []).map((/** @type {any} */ t) => {
    const htmlTemplate = readPackageFileCached(t.paths.html);
    const jsContent = readPackageFileCached(t.paths.js);
    return {
      id: t.id,
      family: t.family,
      name: t.name,
      description: t.description,
      dataRequirements: t.dataRequirements,
      supportedFeatures: t.supportedFeatures,
      htmlTemplate,
      isCard: /function\s+renderCard\b/.test(jsContent),
      isTable: htmlTemplate.includes('{{TABLE_ID}}')
    };
  });
  deckCatalogJsonCache = compactScriptJson({ gabarits, templates });
  return deckCatalogJsonCache;
}

/** État canonique embarqué dans <script id="kc-deck-state" type="application/json">. @param {any} ctx */
function buildDeckState(ctx) {
  const { plan, deck, themeName, style, brand, logo, logoDataUri, single } = ctx;
  const serializedBrand = brand
    ? {
        name: brand.name,
        isDark: Boolean(brand.isDark),
        style: brand.style || null,
        colors: clone(brand.colors),
        fonts: clone(brand.fonts),
        footer: brand.footer || null,
        fontFaces: (brand.fontFiles || []).map((/** @type {any} */ f) => ({
          family: f.family,
          weight: f.weight,
          format: f.format,
          dataUri: `data:${DS.FONT_MIME[f.format] || 'font/woff2'};base64,${f.bytes.toString('base64')}`
        }))
      }
    : null;
  return {
    version: 1,
    id: slugify(deck.title.trim(), 'diaporama'),
    edited: false,
    title: deck.title.trim(),
    subtitle: text(deck.subtitle),
    author: text(deck.author),
    date: text(deck.date),
    theme: themeName,
    style: style.id,
    brand: serializedBrand,
    logoDataUri: logoDataUri || null,
    logoLightDataUri: (logo && logo.light) || null,
    logoDarkDataUri: (logo && logo.dark) || null,
    singleSection: single || null,
    slides: plan.map((/** @type {any} */ e) => ({
      id: `s-${e.n}`,
      gabarit: e.gabarit,
      structure: Boolean(e.structure),
      hidden: false,
      section: e.section ? e.section.title : null,
      sectionTitle: e.sectionTitle || null,
      appendix: Boolean(e.appendix),
      key: Boolean(e.key),
      title: e.title,
      subtitle: e.structure ? (e.gabarit === 'couverture' ? text(deck.subtitle) : null) : text(e.src && e.src.subtitle),
      measure: e.measure || null,
      comment: e.comment || null,
      notes: e.structure ? '' : (e.src && typeof e.src.notes === 'string' ? e.src.notes : ''),
      partLabel: e.partLabel || null,
      items: Array.isArray(e.items) ? e.items.slice() : [],
      actions: Array.isArray(e.actions) ? e.actions.slice() : [],
      captions: Array.isArray(e.captions) ? e.captions.slice() : [],
      charts: (e.specs || []).map((/** @type {any} */ sp, /** @type {number} */ i) => ({
        templateId: sp.targetTemplateId,
        spec: clone(sp),
        polarity: (e.polarities && e.polarities[i]) || (sp.colorStrategy && sp.colorStrategy.metricPolarity) || null,
        focus: sp.cognitiveFeatures && sp.cognitiveFeatures.focus !== undefined ? sp.cognitiveFeatures.focus : null,
        showDataLabels: sp.cognitiveFeatures ? sp.cognitiveFeatures.showDataLabels : undefined,
        footnote: (sp.layout && sp.layout.footnote) || '',
        valueAxisMax:
          sp.cognitiveFeatures && sp.cognitiveFeatures.valueAxis && typeof sp.cognitiveFeatures.valueAxis.max === 'number'
            ? sp.cognitiveFeatures.valueAxis.max
            : null
      }))
    }))
  };
}

/** Référence d'une diapositive pour un message (format du § 6). @param {any} e */
function ref(e) {
  return { n: e.n, title: e.title || e.gabarit, section: e.section ? e.section.title : e.gabarit === 'conclusion' ? 'Conclusion' : null };
}

/**
 * @param {string} ruleId @param {'ERROR'|'WARNING'} severity @param {any} entry diapositive du plan (ou null)
 * @param {string} message @param {string} fix @param {string|null} [field]
 */
function issue(ruleId, severity, entry, message, fix, field = null) {
  return { ruleId, severity, message, fix, slide: entry ? ref(entry) : null, field: entry ? null : field };
}

/** Maximum « rond » au-dessus de v (450 pour 410) : graduations lisibles. @param {number} v */
function niceMax(v) {
  if (!(v > 0)) return v;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const step = [1, 1.2, 1.25, 1.5, 2, 2.5, 3, 4, 4.5, 5, 6, 7, 7.5, 8, 9, 10].find(s => s * p >= v - 1e-9) || 10;
  return Number((step * p).toPrecision(12));
}

/** Plus grande valeur portée par l'axe de valeur (total de pile pour un empilé), ou null. */
function valueMax(spec) {
  const fd = spec.formattedData;
  if (!fd || !Array.isArray(fd.datasets) || !fd.datasets.length) return null;
  const num = v => (typeof v === 'number' ? v : v && typeof v === 'object' ? Number(v.y !== undefined ? v.y : v.x) : Number(v));
  if (STACKED.has(spec.targetTemplateId)) {
    const n = Math.max(...fd.datasets.map(d => (Array.isArray(d.data) ? d.data.length : 0)));
    let max = -Infinity;
    for (let i = 0; i < n; i++) max = Math.max(max, fd.datasets.reduce((a, d) => a + Math.max(0, num(d.data[i]) || 0), 0));
    return isFinite(max) ? max : null;
  }
  const all = fd.datasets.flatMap(d => (Array.isArray(d.data) ? d.data.map(num) : [])).filter(x => isFinite(x));
  return all.length ? Math.max(...all) : null;
}

// --- Plan (ordre final, § 5) ------------------------------------------------------------------

/**
 * Plan complet numéroté, calculé depuis deck.json seul (avant toute résolution) : le numéro
 * d'une diapositive est le même partout, messages d'erreur compris.
 * @param {any} deck demande de forme valide
 */
function buildPlan(deck) {
  const sections = deck.sections;
  /** @type {any[]} */
  const proofs = [];
  sections.forEach((sec, i) =>
    sec.slides.forEach((p, j) => proofs.push({ src: p, path: `sections[${i}].slides[${j}]`, section: { index: i, title: sec.title.trim() }, appendix: p.appendix === true }))
  );
  const body = proofs.filter(p => !p.appendix);
  const appendix = proofs.filter(p => p.appendix);
  const nonEmpty = sections.map((_, i) => i).filter(i => body.some(p => p.section.index === i));
  const keyTitles = body.filter(p => p.src.key === true).map(p => p.src.title.trim()).slice(0, 3);
  const actions = Array.isArray(deck.conclusion) ? deck.conclusion.map(a => String(a).trim()) : [];
  const single = nonEmpty.length === 1;

  /** @type {any[]} */
  const plan = [];
  const add = e =>
    plan.push(
      Object.assign(
        { n: plan.length + 1, structure: false, section: null, appendix: false, key: false, measure: null, comment: null, actions: [], items: [], analyses: [], templates: [], families: [], specs: [], polarities: [], parts: [], audit: [] },
        e
      )
    );
  const proofEntry = p => {
    const ids = Array.isArray(p.src.analyses) ? p.src.analyses.map(x => String(x).trim()) : [String(p.src.analysis).trim()];
    return {
      gabarit: null,
      src: p.src,
      path: p.path,
      section: p.section,
      appendix: p.appendix,
      key: p.src.key === true,
      title: p.src.title.trim(),
      measure: text(p.src.measure),
      comment: text(p.src.comment),
      analyses: ids,
      polarities: ids.map((_, i) => pick(p.src.polarity, i)),
      sectionTitle: single ? p.section.title : null
    };
  };

  add({ gabarit: 'couverture', structure: true, title: deck.title.trim() });
  if (keyTitles.length) add({ gabarit: 'resume', structure: true, title: 'En résumé', items: keyTitles });
  if (nonEmpty.length >= 3) add({ gabarit: 'sommaire', structure: true, title: 'Sommaire', items: nonEmpty.map(i => sections[i].title.trim()) });
  nonEmpty.forEach((i, k) => {
    if (nonEmpty.length >= 2) add({ gabarit: 'intercalaire', structure: true, title: sections[i].title.trim(), partLabel: `Partie ${k + 1} sur ${nonEmpty.length}` });
    body.filter(p => p.section.index === i).forEach(p => add(proofEntry(p)));
  });
  if (keyTitles.length || actions.length) add({ gabarit: 'conclusion', structure: true, title: keyTitles.length ? 'À retenir' : 'Prochaines actions', items: keyTitles, actions });
  if (appendix.length) {
    add({ gabarit: 'intercalaire', structure: true, title: 'Annexe', partLabel: 'Annexe' });
    appendix.forEach(p => add(proofEntry(p)));
  }
  return { plan, keyTitles, nonEmpty, single: single ? sections[nonEmpty[0]].title.trim() : null };
}

// --- Graphiques d'une diapositive de preuve -------------------------------------------------

/**
 * Source d'une analyse pour buildSpec : copie (une analyse peut servir deux fois). Une analyse
 * d'une seule ligne devient l'objet d'une carte KPI si l'intention ou le template le demande.
 */
function sourceOf(analysis, intent, template) {
  if (analysis.formattedData) return loadSource(clone(analysis.formattedData));
  const kpi = intent === 'kpi' || (template && familyOf(template) === KPI_FAMILY);
  if (kpi && analysis.table.rows.length === 1) return { formattedData: rowsToKpiObject(analysis.table) };
  return { table: structuredClone(analysis.table) }; // garde le Set des colonnes numériques
}

/** Options de buildSpec pour le graphique i d'une diapositive. */
function chartOptions(entry, i, analyses, themeName, templateOverride) {
  const s = entry.src;
  const template = templateOverride || pick(s.template, i);
  const intent = pick(s.intent, i);
  return {
    loaded: sourceOf(analyses.get(entry.analyses[i]), intent, template),
    title: entry.title,
    subtitle: s.subtitle,
    footnote: s.footnote,
    polarity: pick(s.polarity, i),
    theme: themeName,
    intent,
    template,
    focus: pick(s.focus, i),
    mapping: clone(pick(s.columns, i)) || {},
    dataLabels: typeof s.labels === 'boolean' ? s.labels : undefined
  };
}

/** @param {number | number[]} charts @param {number} n */
function chartsAccepts(charts, n) {
  return Array.isArray(charts) ? n >= charts[0] && n <= charts[1] : charts === n;
}

/** @param {number | number[]} charts */
function chartsLabel(charts) {
  return Array.isArray(charts) ? `${charts[0]} à ${charts[1]}` : String(charts);
}

/**
 * Construit les graphiques d'une preuve et choisit son gabarit (§ 3 et § 4).
 * @returns {{errors: any[], notes: string[]}}
 */
function buildProof(entry, ctx) {
  const { analyses, themeName, gabarits, style } = ctx;
  /** @type {any[]} */
  const errors = [];
  /** @type {string[]} */
  const notes = [];
  const s = entry.src;
  let ids = entry.analyses.slice();
  let order = ids.map((_, i) => i);
  if (ids.length > 4) return { errors, notes }; // DECK_MAX_CHARTS : émise par validatePlan
  const mismatch = (msg, fix) => errors.push(issue('DECK_GABARIT_MISMATCH', 'ERROR', entry, msg, fix));

  const imposed = typeof s.gabarit === 'string' ? gabarits.get(s.gabarit) : null;
  if (imposed) {
    const m = imposed.meta;
    if (m.charts === 0) return mismatch(`Le gabarit « ${m.id} » est une diapositive de structure, ajoutée par le CLI`, 'retirer « gabarit » : le CLI ajoute lui-même la structure'), { errors, notes };
    if (ids.length <= 2 && !chartsAccepts(m.charts, ids.length)) {
      return mismatch(`Le gabarit « ${m.id} » porte ${chartsLabel(m.charts)} graphique(s), la diapositive cite ${ids.length} analyse(s)`, `retirer « gabarit », ou citer ${chartsLabel(m.charts)} analyse(s)`), { errors, notes };
    }
    if (entry.comment && m.comment === 'interdit') return mismatch(`Le gabarit « ${m.id} » n'accepte pas de commentaire`, 'retirer « comment » (le mettre dans « notes »), ou choisir graphique-commentaire'), { errors, notes };
    if (!entry.comment && m.comment === 'requis') return mismatch(`Le gabarit « ${m.id} » demande un commentaire`, 'écrire « comment », ou retirer « gabarit »'), { errors, notes };
  }

  const buildError = (id, err) =>
    errors.push(issue('CHART_BUILD_FAILED', 'ERROR', entry, `Graphique de l'analyse « ${id} » impossible : ${String(err && err.message ? err.message : err).replace(/\s+/g, ' ')}`, (err && err.details && err.details.hint) || 'imposer un template (« template ») ou une intention (« intent »), ou préciser les colonnes (« columns »)'));

  /** @type {any[]} */
  const built = [];
  try {
    built.push(buildSpec(chartOptions(entry, 0, analyses, themeName)));
  } catch (err) {
    buildError(ids[0], err);
    return { errors, notes };
  }
  const t0 = built[0].spec.targetTemplateId;
  const f0 = familyOf(t0);
  let isKpiGraphique = false;

  if (ids.length >= 3) {
    if (f0 !== KPI_FAMILY) return { errors, notes }; // DECK_MAX_CHARTS : émise par validatePlan
    for (let i = 1; i < ids.length; i++) {
      let bi;
      try {
        bi = buildSpec(chartOptions(entry, i, analyses, themeName));
      } catch (err) {
        buildError(ids[i], err);
        return { errors, notes };
      }
      if (familyOf(bi.spec.targetTemplateId) !== KPI_FAMILY) return { errors, notes }; // DECK_MAX_CHARTS
      built.push(bi);
    }
    entry.families = built.map(b => familyOf(b.spec.targetTemplateId));
    if (imposed && !chartsAccepts(imposed.meta.charts, ids.length)) {
      const m = imposed.meta;
      mismatch(`Le gabarit « ${m.id} » porte ${chartsLabel(m.charts)} graphique(s), la diapositive cite ${ids.length} analyse(s)`, `retirer « gabarit », ou citer ${chartsLabel(m.charts)} analyse(s)`);
      return { errors, notes };
    }
  } else if (ids.length === 2) {
    const wanted = pick(s.template, 1);
    const scalarTemplate = typeof s.template === 'string';
    const incompatible = (t1, why) =>
      errors.push(
        issue(
          'DECK_COMPARISON_INCOMPATIBLE',
          'ERROR',
          entry,
          `Comparaison impossible entre ${t0} (${ids[0]}) et ${t1} (${ids[1]}) : ${why}`,
          `faire deux diapositives : une pour ${ids[0]}, une pour ${ids[1]}`
        )
      );
    let b1Free = null;
    if (!scalarTemplate && (f0 === KPI_FAMILY || KPI_CHART_FAMILY.test(String(f0)))) {
      try {
        b1Free = buildSpec(chartOptions(entry, 1, analyses, themeName));
      } catch {
        b1Free = null;
      }
    }
    const t1Free = b1Free ? b1Free.spec.targetTemplateId : null;
    const f1Free = t1Free ? familyOf(t1Free) : null;
    const isPairKpiChart =
      Boolean(b1Free) &&
      ((f0 === KPI_FAMILY && KPI_CHART_FAMILY.test(String(f1Free))) ||
        (KPI_CHART_FAMILY.test(String(f0)) && f1Free === KPI_FAMILY));
    if (isPairKpiChart) {
      if (imposed && imposed.meta.id === 'comparaison') {
        incompatible(t1Free, 'une comparaison montre deux graphiques de même forme');
        return { errors, notes };
      }
      if (f1Free === KPI_FAMILY) {
        built.unshift(b1Free);
        order = [1, 0];
        ids = [ids[1], ids[0]];
        entry.analyses = ids;
        entry.polarities = [entry.polarities[1], entry.polarities[0]];
      } else {
        built.push(b1Free);
      }
      isKpiGraphique = true;
    } else if (imposed && imposed.meta.id === 'rangee-kpi' && f0 === KPI_FAMILY && f1Free === KPI_FAMILY) {
      built.push(b1Free);
    } else if (imposed && imposed.meta.id === 'kpi-graphique') {
      mismatch(
        'Le gabarit « kpi-graphique » demande une carte KPI (00-kpi-card) et un graphique (familles 01 à 06)',
        'retirer « gabarit », ou associer une carte KPI et un graphique des familles 01 à 06'
      );
      return { errors, notes };
    } else {
      if (wanted && wanted !== t0) {
        incompatible(wanted, 'une comparaison montre deux graphiques de même forme');
        return { errors, notes };
      }
      if (!(f0 === KPI_FAMILY || COMPARABLE_FAMILY.test(String(f0)))) {
        incompatible(t0, `la famille ${f0} ne se compare pas côte à côte (familles 01 à 05, ou deux cartes KPI)`);
        return { errors, notes };
      }
      try {
        built.push(buildSpec(chartOptions(entry, 1, analyses, themeName, t0)));
      } catch (err) {
        incompatible(t0, `la seconde analyse ne se lit pas avec ce template (${String(err && err.message ? err.message : err).replace(/\s+/g, ' ')})`);
        return { errors, notes };
      }
    }
  }

  // Choix du gabarit : la première règle qui s'applique gagne.
  let gabarit;
  if (imposed) gabarit = imposed.meta.id;
  else if (ids.length >= 3) gabarit = 'rangee-kpi';
  else if (isKpiGraphique) gabarit = 'kpi-graphique';
  else if (ids.length === 2) gabarit = 'comparaison';
  else if (f0 === KPI_FAMILY) gabarit = 'chiffre-cle';
  else if (f0 === TABLE_FAMILY) gabarit = 'tableau';
  else if (entry.comment) gabarit = 'graphique-commentaire';
  else gabarit = 'graphique';
  const meta = gabarits.get(gabarit).meta;
  if (imposed && Array.isArray(meta.families) && meta.families.length) {
    const bad = built.find(b => !meta.families.includes(familyOf(b.spec.targetTemplateId)));
    if (bad) {
      const badTpl = bad.spec.targetTemplateId;
      mismatch(`Le gabarit « ${gabarit} » n'accepte pas la famille ${familyOf(badTpl)} (${badTpl})`, `retirer « gabarit », ou choisir un template des familles ${meta.families.join(', ')}`);
      return { errors, notes };
    }
  }
  entry.gabarit = gabarit;

  const captions = ids.map((id, i) => text(pick(s.captions, order[i])) || id);
  built.forEach((b, i) => {
    const spec = b.spec;
    // La zone du graphique vient du style : le graphique est dessiné à sa taille, sans marge de carte.
    const zone = DS.zoneFor(style, gabarit, i, Boolean(entry.comment));
    // Carte KPI : titrée par la mesure, sinon par sa légende en comparaison/rangée, sinon par l'id de
    // l'analyse. Jamais par le titre-constat, déjà écrit en tête de la diapositive (spec § 4).
    const fd = spec.formattedData;
    if (familyOf(spec.targetTemplateId) === KPI_FAMILY && fd && typeof fd === 'object' && fd.title === spec.layout.title) {
      if (gabarit === 'rangee-kpi') fd.title = captions[i];
      else fd.title = entry.measure || (gabarit === 'comparaison' ? captions[i] : ids[i]);
    }
    spec.layout.height =
      gabarit === 'tableau'
        ? Math.max(200, Math.round(zone.h - (spec.layout.footnote ? 32 : 0)))
        : DS.chartHeight(zone, Boolean(spec.layout.footnote));
    spec.layout.containerId = `diapo-${entry.n}-graphique-${i + 1}`;
    spec.layout.canvasId = `diapo-${entry.n}-canvas-${i + 1}`;
  });

  // Échelle commune : même mesure écrite, même template, encodage par longueur (comparaison seule).
  if (gabarit === 'comparaison' && built.length === 2) {
    const [a, b] = built.map(x => x.spec);
    const same = a.targetTemplateId === b.targetTemplateId && LENGTH_ENCODED_TEMPLATES.has(a.targetTemplateId);
    const normalized = NORMALIZED_AXIS.has(a.targetTemplateId);
    const maxes = [valueMax(a), valueMax(b)];
    if (entry.measure && same && !normalized && maxes.every(m => m !== null)) {
      const max = niceMax(Math.max(...maxes));
      [a, b].forEach(sp => {
        sp.cognitiveFeatures.valueAxis = { max };
      });
    } else {
      const why = !entry.measure
        ? 'aucune « measure » écrite'
        : !same
          ? `template ${a.targetTemplateId} non lu par longueur`
          : normalized
            ? `axe de ${a.targetTemplateId} déjà en pourcentage (0 à 100 %)`
            : 'pas de valeur numérique commune';
      notes.push(`échelle commune non appliquée (diapositive ${entry.n}) : ${why}`);
    }
  }

  entry.specs = built.map(b => b.spec);
  entry.templates = built.map(b => b.spec.targetTemplateId);
  entry.families = entry.templates.map(familyOf);
  entry.captions = captions;

  // Audit de chaque graphique (comme make) et préparation pour la page.
  built.forEach((b, i) => {
    const prefix = built.length > 1 ? `${ids[i]} : ` : '';
    const report = validateChartSpec(b.spec);
    const part = prepareChart(b.spec, { strict: false, theme: themeName, label: `diapositive ${entry.n}` });
    const seen = new Set();
    [...report.errors, ...part.validationReport.errors].forEach(e => {
      if (seen.has(e.ruleId)) return;
      seen.add(e.ruleId);
      errors.push(issue(e.ruleId, 'ERROR', entry, prefix + e.message, e.suggestion || 'corriger la diapositive (template, focus, labels)'));
    });
    // Deux analyses : le chiffre du titre peut venir de leur comparaison, non contrôlable graphique par graphique.
    report.warnings.filter(w => built.length === 1 || w.ruleId !== 'TITLE_NUMBER_UNVERIFIED').forEach(w => entry.audit.push({ ruleId: w.ruleId, message: prefix + w.message, fix: w.deckSuggestion || w.suggestion || '' }));
    entry.parts.push(part);
  });
  return { errors, notes };
}

// --- Page --------------------------------------------------------------------------------------

function renderPage(ctx) {
  const { plan, deck, tokens, themeName, style, brand, logoDataUri, offline, single } = ctx;
  const gabarits = loadGabarits();
  const chrome = require(path.join(GABARITS_DIR, '_commun/chrome.js'));
  const esc = escapeHtml;
  const gctx = { esc, brand: { name: brand ? brand.name : '', logoDataUri: logoDataUri || null, footer: brand ? brand.footer : null } };
  const total = plan.length;
  const charts = plan.flatMap(e => e.parts);

  const sections = plan.map(e => {
    const slide = {
      n: e.n,
      total,
      gabarit: e.gabarit,
      title: e.title,
      subtitle: e.structure ? (e.gabarit === 'couverture' ? deck.subtitle : null) : e.src.subtitle,
      comment: e.comment,
      notes: e.structure ? null : e.src.notes,
      charts: e.parts.map(p => p.domFragment),
      captions: e.captions || [],
      items: e.items,
      actions: e.actions,
      partLabel: e.partLabel || null,
      sectionTitle: e.sectionTitle || null,
      author: e.gabarit === 'couverture' ? deck.author : null,
      date: e.gabarit === 'couverture' ? deck.date : null,
      deckTitle: deck.title.trim()
    };
    const inner = chrome.renderChrome(slide, gctx) + gabarits.get(e.gabarit).module.render(slide, gctx);
    const label = e.n === 1 ? e.title : `Diapositive ${e.n} sur ${total} : ${e.title}`;
    const notes = typeof slide.notes === 'string' ? slide.notes : '';
    // Densité : le style y accroche ses paliers de taille. Sous-titre : il porte déjà l'unité,
    // le titre d'axe du graphique devient inutile.
    const density = DS.densityOf(e, slide.subtitle);
    const subtitled = !e.structure && text(slide.subtitle) ? ' data-kc-subtitle' : '';
    return `<section class="kc-slide kc-slide--${e.gabarit}" id="diapo-${e.n}" data-kc-slide="${e.n}" data-kc-gabarit="${e.gabarit}" data-kc-density="${density}"${subtitled} tabindex="-1" aria-label="${esc(label)}">${inner}<template class="kc-slide-notes">${esc(notes)}</template></section>`;
  });
  const buttons = plan.map(e => `<li><button type="button" data-kc-goto="${e.n}">${e.n}. ${esc(e.title)}</button></li>`).join('');
  const bodyHtml = `<div class="kc-deck" data-kc-deck data-kc-style="${style.id}" data-kc-page="${charts.length}">
    <header class="kc-deck-bar"><span class="kc-deck-name">${esc(deck.title.trim())}</span><span class="kc-deck-counter">1 / ${total}</span><button type="button" class="kc-deck-present" data-kc-present aria-keyshortcuts="F">Présenter</button></header>
    <nav class="kc-deck-list" aria-label="Diapositives">${single ? `<p class="kc-deck-section">${esc(single)}</p>` : ''}<ol>${buttons}</ol></nav>
    <main class="kc-deck-stage" data-kc-stage><div class="kc-deck-scaler" data-kc-scaler>
${sections.join('\n')}
    </div></main>
    <aside class="kc-deck-notes" data-kc-notes aria-label="Notes de l'orateur"></aside>
    <div class="kc-deck-live" aria-live="polite" data-kc-live></div>
  </div>`;

  const presentCss = readOptionalGabaritAsset('_moteur/present.css');
  const extraCss = `\n${readGabaritAsset('_commun/diaporama.css')}\n${readGabaritAsset('_moteur/moteur.css')}${presentCss ? `\n${presentCss}` : ''}
    .kc-deck-section { margin: 12px 18px 0; font-size: 0.8rem; font-weight: 600; color: var(--kc-text-muted, #64748b); }`;
  const activeStyleCss = DS.styleCss(style, tokens, brand);

  const deckState = buildDeckState(ctx);
  const headTags = [
    `  <script id="kc-deck-state" type="application/json">\n${compactScriptJson(deckState)}\n  </script>`,
    `  <script id="kc-deck-catalog" type="application/json">\n${getDeckCatalogJson()}\n  </script>`,
    `  <script id="kc-styles-catalog" type="application/json">\n${compactScriptJson(DS.stylesCatalogPayload(style.id))}\n  </script>`
  ];

  const gabaritScripts = [
    readGabaritAsset('_commun/chrome.js').replace(/<img\b/g, '\\x3cimg'),
    ...[...gabarits.keys()].map(id => readGabaritAsset(`${id}/gabarit.js`))
  ];
  const engineScripts = ENGINE_MODULES.map(f => readOptionalGabaritAsset(`_moteur/${f}`)).filter(Boolean);

  // Après les graphiques : capture du source SSR puis démarrage du moteur du diaporama.
  const afterInit =
    'if (window.KitChartsDeckStorage) window.KitChartsDeckStorage.captureSource(); if (window.KitChartsDeck) window.KitChartsDeck.init();';
  // Les graphiques attendent les polices intégrées (sinon leurs textes seraient mesurés avec la
  // police de repli) et sont réglés pour la diapositive par le script du style, sans toucher aux
  // templates ni à leurs snapshots.
  return assemblePage({
    title: deck.title.trim(),
    tokens: DS.tokensFor(tokens, style),
    charts,
    bodyHtml,
    offline,
    extraCss,
    activeStyleCss,
    headTags,
    shell: 'diaporama',
    allThemes: true,
    includeAllTemplates: true,
    htmlAttrs: 'data-kc-standalone="true"',
    extraScripts: [DS.browserScript(style, themeName), ...gabaritScripts, .../** @type {string[]} */ (engineScripts)],
    afterInit,
    ready: DS.FONTS_READY
  });
}

// --- Sortie texte --------------------------------------------------------------------------------

/**
 * Ligne compacte d'une diapositive (la sortie est relue par l'agent).
 * @param {any} e
 */
function slideLine(e) {
  const head = ` ${e.n} ${e.gabarit}`;
  switch (e.gabarit) {
    case 'couverture':
      return head;
    case 'resume':
      return `${head} ${e.items.length} titre${e.items.length > 1 ? 's' : ''}`;
    case 'sommaire':
      return `${head} ${e.items.length} sections`;
    case 'intercalaire':
      return `${head} ${e.partLabel === e.title ? e.title : `${e.partLabel} : ${e.title}`}`;
    case 'conclusion':
      return `${head} ${[e.items.length ? `${e.items.length} titre${e.items.length > 1 ? 's' : ''}` : '', e.actions.length ? `${e.actions.length} action${e.actions.length > 1 ? 's' : ''}` : ''].filter(Boolean).join(', ')}`;
    default: {
      const audit = [...new Set(e.audit.map(a => a.ruleId))];
      return `${head} ${templatesLabel(e)} ${e.analyses.join('+')} ${audit.length ? `audit : ${audit.join(', ')}` : e.title}`;
    }
  }
}

/** @param {any} e */
const templatesLabel = e => [...new Set(e.templates)].join('+');

/** Notes de structure : une par type d'ajout, avec le nombre. */
function structureNotes(plan) {
  const count = g => plan.filter(e => e.gabarit === g).length;
  const notes = [];
  /** @type {Array<[string, string, string]>} */
  const kinds = [
    ['resume', 'résumé ajouté', 'résumés ajoutés'],
    ['sommaire', 'sommaire ajouté', 'sommaires ajoutés'],
    ['intercalaire', 'intercalaire ajouté', 'intercalaires ajoutés'],
    ['conclusion', 'conclusion ajoutée', 'conclusions ajoutées']
  ];
  kinds.forEach(([g, one, many]) => {
    const n = count(g);
    if (n) notes.push(`${n} ${n > 1 ? many : one}`);
  });
  if (!count('resume')) notes.push('résumé non ajouté : aucune diapositive key');
  return notes;
}

/** Fil rouge : titres key du corps, sinon les titres des preuves du corps (5 au plus). */
function redThread(plan) {
  const body = plan.filter(e => !e.structure && !e.appendix);
  const keys = body.filter(e => e.key).map(e => e.title);
  if (keys.length) return keys.join(' > ');
  const titles = body.map(e => e.title);
  return titles.slice(0, 5).join(' > ') + (titles.length > 5 ? ' > …' : '');
}

// --- Commande deck --------------------------------------------------------------------------------

/** @param {string[]} args */
function parseDeckArgs(args) {
  const o = { file: null, out: null, offline: false, check: true, force: false, json: false };
  for (let i = 0; i < args.length; i++) {
    const raw = args[i];
    const eq = raw.startsWith('-') ? raw.indexOf('=') : -1;
    const a = eq > 0 ? raw.slice(0, eq) : raw;
    const inlineVal = eq > 0 ? raw.slice(eq + 1) : undefined;
    if (a === '-o' || a === '--output') {
      const val = inlineVal !== undefined ? inlineVal : args[i + 1];
      if (val === undefined || (inlineVal === undefined && val.startsWith('-'))) throw new UsageError(`${a} attend un dossier de sortie`);
      o.out = val;
      if (inlineVal === undefined) i++;
    } else if (a === '--offline') {
      if (inlineVal !== undefined) throw new UsageError(`${a} ne prend pas de valeur`);
      o.offline = true;
    } else if (a === '--no-check') {
      if (inlineVal !== undefined) throw new UsageError(`${a} ne prend pas de valeur`);
      o.check = false;
    } else if (a === '--force') {
      if (inlineVal !== undefined) throw new UsageError(`${a} ne prend pas de valeur`);
      o.force = true;
    } else if (a === '--json') {
      if (inlineVal !== undefined) throw new UsageError(`${a} ne prend pas de valeur`);
      o.json = true;
    } else if (a.startsWith('-')) throw new UsageError(`option inconnue « ${a} » (options : -o, --offline, --no-check, --force, --json)`);
    else if (!o.file) o.file = raw;
    else throw new UsageError(`argument en trop « ${raw} »`);
  }
  return o;
}

const DECK_USAGE = 'Usage : kit-charts deck deck.json [-o output/<slug>] [--offline] [--no-check] [--force] [--json]';

/**
 * Dossier de sortie : -o (relatif au dossier courant ; un .html donne son dossier), sinon
 * output/<slug du titre>.
 */
function outputDir(o, deck, cwd) {
  const target = o.out || path.join('output', slugify(deck && typeof deck.title === 'string' ? deck.title : '', 'diaporama'));
  const abs = path.resolve(cwd, target);
  return /\.html?$/i.test(abs) ? path.dirname(abs) : abs;
}

/**
 * Compile un diaporama. Ne lève pas : renvoie le résultat à afficher et le code de sortie.
 * @param {any} deck @param {Buffer} bytes @param {{deckPath: string, outDir: string, offline: boolean, check: boolean}} o
 */
async function compileDeck(deck, bytes, o) {
  /** @type {any[]} */
  const errors = [];
  /** @type {any[]} */
  const warnings = [];
  /** @type {string[]} */
  const notes = [];
  const result = { code: 1, errors, warnings, notes, plan: /** @type {any[]} */ ([]), style: /** @type {string|null} */ (null), outputPath: /** @type {string|null} */ (null), render: /** @type {any} */ ({ status: 'skipped' }), redThread: '' };
  const deckDir = path.dirname(o.deckPath);

  // 1. Forme de la demande.
  const schema = VD.validateDeckSchema(deck, { themeNames: themeTokens.THEME_NAMES });
  errors.push(...schema.errors);
  warnings.push(...schema.warnings);
  if (errors.length) return result;

  // 2. Plan complet, numéroté avant tout contrôle.
  const { plan, single } = buildPlan(deck);
  result.plan = plan;
  const proofs = plan.filter(e => !e.structure);
  const gabarits = loadGabarits();

  // 3. Listes connues avant toute lecture : styles, templates, intentions, gabarits.
  const styles = DS.loadStyles();
  if (deck.style !== undefined && !styles.has(deck.style)) {
    errors.push(issue('DECK_STYLE_UNKNOWN', 'ERROR', null, `Style inconnu « ${String(deck.style).slice(0, 40)} ». Styles : ${DS.stylesLine()}`, 'choisir un de ces styles, ou retirer « style »', 'style'));
  }
  const templateIds = new Set(loadRegistry().templates.map(t => t.id));
  proofs.forEach(e => {
    const s = e.src;
    ['template', 'intent'].forEach(k => {
      const values = Array.isArray(s[k]) ? s[k] : s[k] === undefined ? [] : [s[k]];
      values.forEach((v, i) => {
        const known = k === 'template' ? templateIds.has(v) : INTENTS.includes(v);
        if (known) return;
        const p = `${e.path}.${k}${Array.isArray(s[k]) ? `[${i}]` : ''}`;
        errors.push(issue('DECK_SCHEMA', 'ERROR', null, `${p} : ${k === 'template' ? 'template' : 'intention'} inconnu${k === 'intent' ? 'e' : ''} « ${v} »`, k === 'template' ? 'choisir un id de « kit-charts list »' : `choisir parmi ${INTENTS.join(', ')}`, p));
      });
    });
    if (typeof s.gabarit === 'string' && !gabarits.has(s.gabarit)) {
      errors.push(issue('DECK_GABARIT_UNKNOWN', 'ERROR', e, `Gabarit « ${s.gabarit} » inconnu. Gabarits : ${[...gabarits.keys()].join(', ')}`, 'choisir un de ces gabarits, ou retirer « gabarit »'));
    }
  });

  // 4. Marque, thème et style (un seul thème et un seul style pour tout le diaporama).
  let brand = null;
  let logo = {};
  let brandPath = null;
  if (text(deck.brand)) {
    brandPath = resolveUserPath(deck.brand.trim(), deckDir);
    const loaded = loadBrand(brandPath, { themeName: deck.theme, themeTokens });
    errors.push(...loaded.errors);
    warnings.push(...loaded.warnings);
    brand = loaded.brand;
    logo = loaded.logo || {};
  }
  // Thème : celui écrit, sinon celui de la marque, sinon celui du style demandé (un style sombre
  // choisit le thème sombre). Style : celui écrit, sinon celui de la marque, sinon le défaut du thème.
  const asked = styles.get(deck.style) || null;
  const wantsDark = brand ? brand.isDark : Boolean(asked && DS.isDarkStyle(asked));
  const themeName = deck.theme || (wantsDark ? DARK_THEME : themeTokens.DEFAULT_THEME);
  errors.push(...VD.validateThemeBrand(deck.theme, brand, themeTokens));
  const tokens = themeTokens.getThemeTokens(themeName);
  const themeDark = Boolean(tokens.isDark);
  const style = asked || (brand && styles.get(brand.style)) || styles.get(DS.defaultStyleId(themeDark));
  if (asked) errors.push(...VD.validateStyleTheme({ id: asked.id, dark: DS.isDarkStyle(asked) }, { name: themeName, dark: themeDark }, DS.idsOfMode(themeDark)));
  result.style = style.id;

  // 5. Analyses : erreurs rattachées à leur diapositive.
  const resolved = resolveAnalyses(deck, deckDir);
  resolved.errors.forEach(err => {
    const m = /^(sections\[\d+\]\.slides\[\d+\])\.?(.*)$/.exec(err.path || '');
    const entry = m ? proofs.find(e => e.path === m[1]) : null;
    errors.push(issue(err.ruleId, 'ERROR', entry, err.message, err.fix, err.path || 'data'));
  });
  notes.push(...resolved.notes);
  if (errors.length) return result;

  // 6. Graphiques et gabarits.
  proofs.forEach(e => {
    const r = buildProof(e, { analyses: resolved.analyses, themeName, gabarits, style });
    errors.push(...r.errors);
    notes.push(...r.notes);
  });

  // 7. Enchaînement du plan.
  const flow = VD.validatePlan(plan, { registry: loadRegistry() });
  errors.push(...flow.errors);
  warnings.push(...flow.warnings);
  result.redThread = redThread(plan);
  notes.unshift(...structureNotes(plan));
  if (errors.length) return result;

  // 8. Page et écriture atomique : dossier temporaire voisin, puis renommage.
  const logoDataUri = (tokens.isDark ? logo.dark || logo.light : logo.light || logo.dark) || null;
  const html = renderPage({ plan, deck, tokens, themeName, style, brand, logo, logoDataUri, offline: o.offline, single });
  const resolu = {
    version: 1,
    source: { deck: o.deckPath, data: resolveUserPath(deck.data.trim(), deckDir), brand: brandPath },
    theme: themeName,
    style: style.id,
    slides: plan.map(e => ({ n: e.n, gabarit: e.gabarit, section: e.section ? e.section.title : null, analyses: e.analyses, templates: e.templates, specs: e.specs, title: e.title, audit: e.audit }))
  };
  const parent = path.dirname(o.outDir);
  fs.mkdirSync(parent, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(parent, `.${path.basename(o.outDir)}-`));
  let keepTmp = false;
  try {
    fs.chmodSync(tmpDir, 0o755); // mkdtemp crée en 0700 : le dossier final doit rester lisible comme les autres
    fs.writeFileSync(path.join(tmpDir, 'index.html'), html, 'utf8');
    fs.writeFileSync(path.join(tmpDir, 'deck.json'), bytes);
    fs.writeFileSync(path.join(tmpDir, 'deck-resolu.json'), JSON.stringify(resolu, null, 2) + '\n', 'utf8');

    const chartCount = plan.reduce((a, e) => a + e.parts.length, 0);
    if (o.check) {
      const { findChrome, checkPage } = require('./render-check.js');
      const chromePath = findChrome();
      if (!chromePath) result.render = { status: 'unchecked', reason: 'Chrome introuvable, CHROME_PATH' };
      else {
        const r = await checkPage(chromePath, path.join(tmpDir, 'index.html'));
        if (r.status === 'unavailable') result.render = { status: 'unchecked', reason: r.reason };
        else if (r.status !== 'ok') {
          const k = Number((/graphique (\d+)\//.exec(r.reason || '') || [])[1] || 1);
          let seen = 0;
          const at = plan.find(e => (seen += e.parts.length) >= k);
          result.render = { status: r.status, reason: r.reason, slide: at ? at.n : null, page: path.join(tmpDir, 'index.html') };
          keepTmp = true;
          return result;
        } else result.render = { status: 'ok', charts: chartCount };
      }
    }
    if (!fs.existsSync(o.outDir)) {
      fs.renameSync(tmpDir, o.outDir);
      keepTmp = true;
    } else {
      WRITTEN.forEach(f => fs.renameSync(path.join(tmpDir, f), path.join(o.outDir, f)));
    }
    result.outputPath = path.join(o.outDir, 'index.html');
    result.code = 0;
    return result;
  } finally {
    if (!keepTmp) fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

/** @param {string[]} args @param {{cwd?: string}} [env] @returns {Promise<number>} */
async function runDeck(args, env = {}) {
  const cwd = env.cwd || process.cwd();
  let o;
  try {
    o = parseDeckArgs(args);
  } catch (e) {
    console.error(`kit-charts deck : ${e.message}\n${DECK_USAGE}`);
    return 2;
  }
  if (!o.file) {
    console.error(DECK_USAGE);
    return 2;
  }
  const deckPath = path.resolve(cwd, o.file);
  if (!fs.existsSync(deckPath) || !fs.statSync(deckPath).isFile()) {
    console.error(`kit-charts deck : ${o.file} introuvable\n${DECK_USAGE}`);
    return 2;
  }
  const bytes = fs.readFileSync(deckPath);
  let deck;
  try {
    deck = JSON.parse(bytes.toString('utf8'));
  } catch (e) {
    console.error(`kit-charts deck : ${o.file} : JSON illisible (${e.message})`);
    return 2;
  }
  const outDir = outputDir(o, deck, cwd);
  if (fs.existsSync(outDir)) {
    if (!fs.statSync(outDir).isDirectory()) {
      console.error(`kit-charts deck : ${path.relative(cwd, outDir) || outDir} est un fichier, un dossier de sortie est attendu. Choisir un autre -o.`);
      return 2;
    }
    if (!o.force) {
      const entries = fs.readdirSync(outDir);
      if (entries.length && !entries.includes('deck.json')) {
        console.error(`kit-charts deck : ${path.relative(cwd, outDir) || outDir} existe et ne vient pas d'un diaporama (pas de deck.json). Choisir un autre -o, ou --force pour y écrire (les autres fichiers sont gardés).`);
        return 2;
      }
    }
  }

  const r = await compileDeck(deck, bytes, { deckPath, outDir, offline: o.offline, check: o.check });
  const total = r.plan.length;
  const charts = r.plan.reduce((a, e) => a + e.parts.length, 0);
  if (o.json) {
    console.log(
      JSON.stringify(
        {
          valid: r.code === 0,
          outputPath: r.outputPath,
          style: r.style,
          slides: r.plan.map(e => ({ n: e.n, gabarit: e.gabarit, templates: e.templates, title: e.title })),
          notes: r.notes,
          errors: r.errors,
          warnings: r.warnings.concat(r.plan.flatMap(e => e.audit.map(a => ({ ruleId: a.ruleId, severity: 'WARNING', message: a.message, fix: a.fix, slide: ref(e), field: null })))),
          render: r.render
        },
        null,
        2
      )
    );
    return r.code;
  }
  const rel = f => {
    const x = path.relative(cwd, f);
    return x && !x.startsWith('..') ? x : f;
  };
  const lines = [];
  if (r.outputPath) lines.push(`diaporama : ${rel(r.outputPath)} (${total} diapositives, ${charts} graphiques, style ${r.style})`);
  else if (r.render.page) lines.push(`diaporama non écrit : rendu en échec (${total} diapositives, ${charts} graphiques)`);
  else lines.push(`diaporama non écrit : ${r.errors.length} erreur${r.errors.length > 1 ? 's' : ''} bloquante${r.errors.length > 1 ? 's' : ''}`);
  if (r.code === 0 || r.render.page) r.plan.forEach(e => lines.push(slideLine(e)));
  r.notes.forEach(n => lines.push(`note : ${n}`));
  r.errors.forEach(i => lines.push(VD.formatIssue(i)));
  r.warnings.forEach(i => lines.push(VD.formatIssue(i)));
  if (r.redThread && (r.code === 0 || r.render.page)) lines.push(`fil rouge : ${r.redThread}`);
  if (r.code === 0 || r.render.page) {
    const s = r.render;
    if (s.status === 'ok') lines.push(`rendu : ok (${s.charts}/${charts} graphiques)`);
    else if (s.status === 'skipped') lines.push('rendu : ignoré (--no-check)');
    else if (s.status === 'unchecked') lines.push(`rendu : non vérifié (${s.reason})`);
    else lines.push(`rendu : ${s.status} (diapositive ${s.slide} : ${s.reason}). Page gardée pour examen : ${s.page}`);
  }
  console.log(lines.join('\n'));
  return r.code;
}

// --- describe-deck --------------------------------------------------------------------------------

/** @param {string[]} args @returns {number} */
function runDescribeDeck(args) {
  const gabarits = [...loadGabarits().values()].map(g => g.meta);
  const rules = VD.RULES;
  if (args.includes('--json')) {
    const styles = [...DS.loadStyles().values()].map(s => ({ id: s.id, name: s.name, usage: s.usage, mode: s.mode }));
    console.log(JSON.stringify({ command: DECK_USAGE.replace('Usage : ', ''), deckFields: VD.DECK_FIELDS, sectionFields: VD.SECTION_FIELDS, slideFields: VD.SLIDE_FIELDS, gabarits, styles, rules, denseLimits: VD.DENSE_LIMITS }, null, 2));
    return 0;
  }
  // Sortie courte : l'agent la relit à chaque appel suivant (coût en tokens). Le détail : --json.
  const SHORT = { data: 'dossier, ou fichier à colonne analysis', brand: 'marque.json', sections: '[{ title*, slides* }] ; une seule : aucun intercalaire', conclusion: '1 à 3 actions', analyses: '2 ids (comparaison ou KPI+graphique) ou 3-4 KPI', title: 'constat', subtitle: 'unité', key: 'fil rouge', columns: '{ label, value, series, x, y, r }' };
  const list = (fields, skipShort = []) => fields.map(f => `${f.name}${f.required ? '*' : ''}${SHORT[f.name] && !skipShort.includes(f.name) ? ` (${SHORT[f.name]})` : ''}`).join(', ');
  const structure = gabarits.filter(g => g.charts === 0).map(g => g.id);
  const proofs = gabarits.filter(g => Array.isArray(g.charts) || g.charts > 0).map(g => g.id);
  const L = VD.DENSE_LIMITS;
  const lines = [
    DECK_USAGE.replace('Usage : ', ''),
    `Diaporama : ${list(VD.DECK_FIELDS, ['title', 'subtitle'])}`,
    `Preuve : ${list(VD.SLIDE_FIELDS).replace('analysis*, analyses*', 'analysis* ou analyses*')}`,
    `Gabarits : ${proofs.join(', ')} (choisis seuls) ; ${structure.join(', ')} (ajoutés)`,
    `Styles : ${DS.stylesLine()}`,
    `Limites : titre ≤90 car (erreur >140), comment ≤30 mots (erreur >60), action ≤15 mots (max 3), key ≤3, ≤5 preuves/section, ≤${L.streak} lourdes de suite (>${L.categories} cat, >${L.series} séries, comparaison, fam 06-09), ≤2 même template de suite (<50 % du corps), même measure consécutive → analyses:[a,b], même template/polarité par measure ; max 2 graphiques/diapo (ou 4 KPI). Règles complètes : --json.`
  ];
  console.log(lines.join('\n'));
  return 0;
}

// --- brand check -----------------------------------------------------------------------------------

const BRAND_USAGE = 'Usage : kit-charts brand check marque.json [--theme X] [--json]';

/** @param {string[]} args @param {{cwd?: string}} [env] @returns {number} */
function runBrand(args, env = {}) {
  const cwd = env.cwd || process.cwd();
  const [sub, ...rest] = args;
  if (sub !== 'check') {
    console.error(`kit-charts brand : sous-commande ${sub ? `inconnue « ${sub} »` : 'absente'}\n${BRAND_USAGE}`);
    return 2;
  }
  let file = null;
  let theme;
  let json = false;
  for (let i = 0; i < rest.length; i++) {
    const raw = rest[i];
    const eq = raw.startsWith('-') ? raw.indexOf('=') : -1;
    const a = eq > 0 ? raw.slice(0, eq) : raw;
    const inlineVal = eq > 0 ? raw.slice(eq + 1) : undefined;
    if (a === '--theme') {
      const val = inlineVal !== undefined ? inlineVal : rest[i + 1];
      if (val === undefined || (inlineVal === undefined && val.startsWith('-'))) {
        console.error(`kit-charts brand check : --theme attend un nom de thème\n${BRAND_USAGE}`);
        return 2;
      }
      theme = val;
      if (inlineVal === undefined) i++;
    } else if (a === '--json') {
      if (inlineVal !== undefined) {
        console.error(`kit-charts brand check : --json ne prend pas de valeur\n${BRAND_USAGE}`);
        return 2;
      }
      json = true;
    } else if (a.startsWith('-')) {
      console.error(`kit-charts brand check : option inconnue « ${a} »\n${BRAND_USAGE}`);
      return 2;
    } else if (!file) file = raw;
  }
  if (!file) {
    console.error(BRAND_USAGE);
    return 2;
  }
  if (theme !== undefined && !themeTokens.THEME_NAMES.includes(theme)) {
    console.error(`kit-charts brand check : thème inconnu « ${theme} ». Thèmes : ${themeTokens.THEME_NAMES.join(', ')}`);
    return 2;
  }
  const abs = path.resolve(cwd, file);
  /** @type {any} */
  let parsed;
  /** @type {{errors: any[], warnings: any[]}} */
  let report;
  try {
    parsed = JSON.parse(fs.readFileSync(abs, 'utf8'));
    report = checkBrand(parsed, path.dirname(abs), theme);
  } catch (e) {
    const missing = e && e.code === 'ENOENT';
    report = { errors: [{ ruleId: 'BRAND_SCHEMA', severity: 'ERROR', message: `${abs} ${missing ? 'introuvable' : `illisible (${e.message})`}`, fix: missing ? 'corriger le chemin de marque.json' : 'écrire un JSON valide', slide: null, field: 'brand' }], warnings: [] };
  }
  const associated = theme || (parsed && parsed.isDark === true ? DARK_THEME : themeTokens.DEFAULT_THEME);
  if (json) {
    console.log(JSON.stringify({ valid: !report.errors.length, file: abs, theme: associated, errors: report.errors, warnings: report.warnings }, null, 2));
  } else {
    const name = parsed && typeof parsed.name === 'string' ? parsed.name : path.basename(abs);
    console.log(`marque : ${name} (thème associé ${associated}) : ${report.errors.length ? 'non conforme' : 'conforme'}, ${report.errors.length} erreur(s), ${report.warnings.length} avertissement(s)`);
    [...report.errors, ...report.warnings].forEach(i => console.log(VD.formatIssue(i)));
  }
  return report.errors.length ? 1 : 0;
}

module.exports = { runDeck, runDescribeDeck, runBrand, compileDeck, buildPlan, loadGabarits, niceMax };
