// @ts-check
/**
 * @file validate-deck.js
 * @description Règles du diaporama (spec diaporama.md, § 6 et § 7) : forme de deck.json
 * (`validateDeckSchema`) et enchaînement du plan final (`validatePlan`). Pur : aucune lecture
 * de fichier. Une issue vaut { ruleId, severity, message, fix, slide, field }.
 *
 * Règles émises ailleurs : DECK_DATA_* et DECK_ANALYSIS_UNKNOWN/EMPTY/DUPLICATE (deck-data.js),
 * BRAND_* (brand.js), DECK_GABARIT_*, DECK_COMPARISON_INCOMPATIBLE (choix du gabarit, deck.js),
 * DECK_STYLE_UNKNOWN (deck.js, d'après le catalogue de deck-style.js).
 * DECK_THEME_BRAND_MISMATCH et DECK_STYLE_THEME_MISMATCH : `validateThemeBrand` et
 * `validateStyleTheme` ci-dessous.
 */

'use strict';

const POLARITIES = ['HIGHER_IS_BETTER', 'LOWER_IS_BETTER', 'TARGET_BASED', 'NEUTRAL_CATEGORICAL'];

/** @type {{ruleId: string, severity: 'ERROR'|'WARNING'}[]} */
const RULES = [
  { ruleId: 'DECK_SCHEMA', severity: 'ERROR' },
  { ruleId: 'DECK_UNKNOWN_FIELD', severity: 'WARNING' },
  { ruleId: 'DECK_DATA_MISSING', severity: 'ERROR' },
  { ruleId: 'DECK_DATA_NO_ANALYSIS_COLUMN', severity: 'ERROR' },
  { ruleId: 'DECK_ANALYSIS_UNKNOWN', severity: 'ERROR' },
  { ruleId: 'DECK_ANALYSIS_EMPTY', severity: 'ERROR' },
  { ruleId: 'DECK_ANALYSIS_DUPLICATE', severity: 'ERROR' },
  { ruleId: 'DECK_ANALYSIS_REPEATED', severity: 'WARNING' },
  { ruleId: 'DECK_MAX_CHARTS', severity: 'ERROR' },
  { ruleId: 'DECK_GABARIT_UNKNOWN', severity: 'ERROR' },
  { ruleId: 'DECK_GABARIT_MISMATCH', severity: 'ERROR' },
  { ruleId: 'DECK_COMPARISON_INCOMPATIBLE', severity: 'ERROR' },
  { ruleId: 'DECK_THEME_BRAND_MISMATCH', severity: 'ERROR' },
  { ruleId: 'DECK_STYLE_UNKNOWN', severity: 'ERROR' },
  { ruleId: 'DECK_STYLE_THEME_MISMATCH', severity: 'ERROR' },
  { ruleId: 'DECK_CONCLUSION_LIMIT', severity: 'ERROR' },
  { ruleId: 'DECK_TITLE_TOO_LONG', severity: 'WARNING' }, // erreur au-delà de 140 caractères
  { ruleId: 'DECK_COMMENT_TOO_LONG', severity: 'WARNING' }, // erreur au-delà de 60 mots
  { ruleId: 'DECK_ACTION_TOO_LONG', severity: 'WARNING' },
  { ruleId: 'DECK_KEY_LIMIT', severity: 'WARNING' },
  { ruleId: 'DECK_KEY_IN_APPENDIX', severity: 'WARNING' },
  { ruleId: 'DECK_NO_CONCLUSION', severity: 'WARNING' },
  { ruleId: 'DECK_SECTION_EMPTY', severity: 'WARNING' },
  { ruleId: 'DECK_SECTION_TOO_LONG', severity: 'WARNING' },
  { ruleId: 'DECK_DENSE_STREAK', severity: 'WARNING' },
  { ruleId: 'DECK_TEMPLATE_MONOTONY', severity: 'WARNING' },
  { ruleId: 'DECK_SAME_MEASURE_SEQUENCE', severity: 'WARNING' },
  { ruleId: 'DECK_MEASURE_INCONSISTENT', severity: 'WARNING' },
  { ruleId: 'BRAND_SCHEMA', severity: 'ERROR' },
  { ruleId: 'BRAND_CONTRAST', severity: 'ERROR' },
  { ruleId: 'BRAND_LOGO_MISSING', severity: 'ERROR' },
  { ruleId: 'BRAND_LOGO_FORMAT', severity: 'ERROR' },
  { ruleId: 'BRAND_LOGO_SMALL', severity: 'WARNING' },
  { ruleId: 'BRAND_SVG_UNSAFE', severity: 'WARNING' },
  { ruleId: 'BRAND_SEMANTIC_CLASH', severity: 'WARNING' },
  { ruleId: 'BRAND_STYLE', severity: 'ERROR' },
  { ruleId: 'BRAND_FONT_MISSING', severity: 'ERROR' },
  { ruleId: 'BRAND_FONT_FORMAT', severity: 'ERROR' },
  { ruleId: 'BRAND_FONT_HEAVY', severity: 'WARNING' }
];

/** @param {string} name @param {boolean} required @param {string} role */
const field = (name, required, role) => ({ name, required, role });

const DECK_FIELDS = [
  field('title', true, 'titre de la couverture'),
  field('subtitle', false, 'sous-titre de la couverture'),
  field('author', false, 'auteur de la couverture'),
  field('date', false, 'date, texte libre affiché tel quel'),
  field('data', true, 'dossier d\'analyses, ou fichier unique avec une colonne analysis'),
  field('brand', false, 'chemin d\'un marque.json (absent : marque neutre)'),
  field('theme', false, 'thème cognitif des graphiques (un des 8)'),
  field('style', false, 'style du diaporama (absent : celui de la marque, sinon editorial ou projection)'),
  field('sections', true, 'liste de { title, slides } ; une seule section : aucun intercalaire ni sommaire'),
  field('conclusion', false, '1 à 3 actions (chaînes)')
];

const SECTION_FIELDS = [field('title', true, 'titre de la section'), field('slides', true, 'liste des diapositives de preuve')];

const SLIDE_FIELDS = [
  field('analysis', true, 'id d\'une analyse (ou analyses)'),
  field('analyses', true, '2 à 4 ids distincts : comparaison, KPI+graphique ou rangée KPI (ou analysis)'),
  field('title', true, 'titre-constat'),
  field('subtitle', false, 'unité, périmètre, période'),
  field('polarity', true, 'une des 4 polarités'),
  field('measure', false, 'la mesure (« CA ») ; déclenche les règles de mesure'),
  field('comment', false, 'texte à côté du graphique'),
  field('notes', false, 'notes de l\'orateur'),
  field('key', false, 'true : le titre entre dans le fil rouge'),
  field('appendix', false, 'true : la diapositive part en annexe'),
  field('gabarit', false, 'id d\'un gabarit imposé'),
  field('labels', false, 'false : retire les étiquettes de valeur'),
  field('captions', false, 'comparaison : légende courte de chaque graphique'),
  field('intent', false, 'comme make --intent'),
  field('template', false, 'comme make --template'),
  field('focus', false, 'comme make --focus'),
  field('columns', false, '{ label, value, series, x, y, r }'),
  field('footnote', false, 'note de bas de graphique')
];

const DENSE_LIMITS = { categories: 7, series: 3, streak: 2 };
/** Familles dont deux graphiques se comparent côte à côte (DECK_COMPARISON_INCOMPATIBLE, fusion proposée). */
const COMPARABLE_FAMILY = /^0[1-5]-/;
const TITLE_WARN = 90;
const TITLE_ERROR = 140;
const COMMENT_WARN = 30;
const COMMENT_ERROR = 60;
const ACTION_WORDS = 15;
const KEY_LIMIT = 3;
const SECTION_LIMIT = 5;
const TEMPLATE_STREAK_LIMIT = 2;
const TEMPLATE_DOMINANCE_MIN = 4;
const CONCLUSION_LIMIT = 3;

// --- Petits utilitaires -----------------------------------------------------------------------

/** @param {string} text */
function countWords(text) {
  const t = String(text || '').trim();
  return t ? t.split(/\s+/).length : 0;
}

/** @param {string} s */
function normalizeMeasure(s) {
  return String(s || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

/** @param {string} a @param {string} b */
function distance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length];
}

/** @param {any} v */
const isText = v => typeof v === 'string' && v.trim() !== '';
/** @param {any} v */
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

/** @param {{ruleId: string, severity: string, message: string, fix: string, slide?: any, field?: string|null}} i */
function issue(i) {
  return Object.assign({ slide: null, field: null }, i);
}

/**
 * Message du § 6 : <gravité> <ruleId> (section « S », diapositive n : « T ») : <constat>. Correctif : <action>.
 * @param {any} i
 */
function formatIssue(i) {
  const sev = i.severity === 'ERROR' ? 'erreur' : 'avertissement';
  const dot = s => String(s || '').trim().replace(/[.\s]+$/, '');
  let where = '';
  if (i.slide) {
    const section = i.slide.section ? `section « ${i.slide.section} », ` : '';
    where = `${section}diapositive ${i.slide.n} : « ${i.slide.title} »`;
    if (i.field) where += `, champ ${i.field}`;
  } else if (i.field) {
    where = i.field;
  }
  return `${sev} ${i.ruleId}${where ? ` (${where})` : ''} : ${dot(i.message)}. Correctif : ${dot(i.fix)}.`;
}

// --- Forme de deck.json ---------------------------------------------------------------------

/** Champ connu le plus proche d'un champ inconnu. */
function nearest(name, known) {
  let best = '';
  let bestD = Infinity;
  known.forEach(k => {
    const d = distance(name.toLowerCase(), k.toLowerCase());
    if (d < bestD) [best, bestD] = [k, d];
  });
  return bestD <= Math.max(3, Math.floor(name.length / 2)) ? best : '';
}

/**
 * @param {any} deck
 * @param {{themeNames?: string[]}} [opts]
 * @returns {{errors: any[], warnings: any[]}}
 */
function validateDeckSchema(deck, opts = {}) {
  const errors = [];
  const warnings = [];
  /** @param {string} p @param {string} message @param {string} fix */
  const bad = (p, message, fix) => errors.push(issue({ ruleId: 'DECK_SCHEMA', severity: 'ERROR', message: `${p} : ${message}`, fix, field: p }));
  /** Champ texte obligatoire non vide. */
  const requireText = (obj, name, p) => {
    if (obj[name] === undefined || obj[name] === null) return bad(p, 'champ obligatoire absent', `ajouter « ${name} »`);
    if (typeof obj[name] !== 'string') return bad(p, 'doit être du texte', 'écrire une chaîne de caractères');
    if (!obj[name].trim()) bad(p, 'champ vide', 'écrire un texte');
  };
  const optionalType = (obj, name, p, type) => {
    if (obj[name] === undefined) return;
    if (type === 'array' ? !Array.isArray(obj[name]) : typeof obj[name] !== type) bad(p, `doit être de type ${type === 'boolean' ? 'booléen (true ou false)' : type === 'string' ? 'texte' : 'liste'}`, 'corriger le type');
  };
  const unknownFields = (obj, known, p) =>
    Object.keys(obj).forEach(k => {
      if (known.includes(k)) return;
      const near = nearest(k, known);
      warnings.push(
        issue({
          ruleId: 'DECK_UNKNOWN_FIELD',
          severity: 'WARNING',
          message: `Champ inconnu « ${k} »${near ? `, proche de « ${near} »` : ''}`,
          fix: near ? `écrire « ${near} »` : 'retirer ce champ',
          field: p ? `${p}.${k}` : k
        })
      );
    });

  if (!isObject(deck)) {
    bad('(racine)', 'deck.json doit être un objet', 'écrire { "title": …, "data": …, "sections": […] }');
    return { errors, warnings };
  }
  unknownFields(deck, DECK_FIELDS.map(f => f.name), '');
  requireText(deck, 'title', 'title');
  ['subtitle', 'author', 'date', 'brand', 'style'].forEach(k => optionalType(deck, k, k, 'string'));
  requireText(deck, 'data', 'data');
  if (deck.theme !== undefined) {
    const names = opts.themeNames || [];
    if (typeof deck.theme !== 'string' || (names.length && !names.includes(deck.theme))) bad('theme', `thème inconnu « ${deck.theme} »`, names.length ? `choisir parmi : ${names.join(', ')}` : 'écrire un nom de thème');
  }

  if (deck.conclusion !== undefined) {
    if (!Array.isArray(deck.conclusion)) bad('conclusion', 'doit être une liste d\'actions', 'écrire ["action 1", "action 2"]');
    else deck.conclusion.forEach((a, i) => !isText(a) && bad(`conclusion[${i}]`, 'action vide ou qui n\'est pas du texte', 'écrire l\'action ou la retirer'));
  }

  let bodyProofs = 0;
  const emptySections = [];
  if (deck.sections === undefined || deck.sections === null) bad('sections', 'champ obligatoire absent', 'ajouter « sections » : [{ title, slides }]');
  else if (!Array.isArray(deck.sections)) bad('sections', 'doit être une liste', 'écrire [{ title, slides }]');
  else if (!deck.sections.length) bad('sections', 'liste vide', 'ajouter au moins une section');
  else {
    deck.sections.forEach((s, i) => {
      const sp = `sections[${i}]`;
      if (!isObject(s)) return bad(sp, 'doit être un objet { title, slides }', 'écrire { "title": …, "slides": […] }');
      unknownFields(s, SECTION_FIELDS.map(f => f.name), sp);
      requireText(s, 'title', `${sp}.title`);
      if (s.slides === undefined || s.slides === null) return bad(`${sp}.slides`, 'champ obligatoire absent', 'ajouter « slides »');
      if (!Array.isArray(s.slides)) return bad(`${sp}.slides`, 'doit être une liste', 'écrire une liste de diapositives');
      if (!s.slides.length) return bad(`${sp}.slides`, 'liste vide', 'ajouter au moins une diapositive');
      let body = 0;
      s.slides.forEach((p, j) => {
        if (validateSlideShape(p, `${sp}.slides[${j}]`, bad, unknownFields, requireText, optionalType) && !p.appendix) body++;
      });
      bodyProofs += body;
      if (!body && isText(s.title)) emptySections.push({ i, title: s.title });
    });
    if (!errors.length && !bodyProofs) bad('sections', 'aucune diapositive de preuve hors annexe', 'mettre au moins une diapositive sans appendix');
    else if (bodyProofs) {
      emptySections.forEach(e =>
        warnings.push(
          issue({
            ruleId: 'DECK_SECTION_EMPTY',
            severity: 'WARNING',
            message: `La section « ${e.title} » n'a aucune diapositive hors annexe : ni intercalaire ni entrée de sommaire`,
            fix: 'retirer l\'appendix d\'une diapositive, ou retirer la section',
            field: `sections[${e.i}]`
          })
        )
      );
    }
  }
  return { errors, warnings };
}

/** Contrôle une diapositive ; renvoie vrai si elle est utilisable. */
function validateSlideShape(p, sp, bad, unknownFields, requireText, optionalType) {
  if (!isObject(p)) {
    bad(sp, 'doit être un objet', 'écrire { "analysis": …, "title": …, "polarity": … }');
    return false;
  }
  unknownFields(p, SLIDE_FIELDS.map(f => f.name), sp);
  requireText(p, 'title', `${sp}.title`);
  const hasOne = p.analysis !== undefined;
  const hasMany = p.analyses !== undefined;
  const compare = hasMany && !hasOne;
  const n = Array.isArray(p.analyses) ? p.analyses.length : 0;
  const polarities = compare && Array.isArray(p.polarity) && n >= 2 && p.polarity.length === n ? p.polarity : [p.polarity];
  if (p.polarity === undefined || p.polarity === null) bad(`${sp}.polarity`, 'champ obligatoire absent', `ajouter « polarity » parmi ${POLARITIES.join(', ')}`);
  else if (!polarities.every(x => POLARITIES.includes(x))) bad(`${sp}.polarity`, `polarité inconnue « ${p.polarity} »`, `choisir parmi ${POLARITIES.join(', ')}`);

  if (hasOne && hasMany) bad(sp, '« analysis » et « analyses » ensemble', 'garder l\'un des deux');
  else if (!hasOne && !hasMany) bad(sp, 'ni « analysis » ni « analyses »', 'ajouter l\'id de l\'analyse (« analysis ») ou 2 à 4 ids (« analyses »)');
  else if (hasOne && !isText(p.analysis)) bad(`${sp}.analysis`, 'doit être l\'id d\'une analyse (texte)', 'écrire un id');
  else if (hasMany) {
    const a = p.analyses;
    if (!Array.isArray(a) || a.some(x => !isText(x))) bad(`${sp}.analyses`, 'doit être une liste d\'ids (texte)', 'écrire ["id-1", "id-2"]');
    else if (a.length < 2) bad(`${sp}.analyses`, 'doit contenir 2 à 4 ids distincts', 'écrire 2 à 4 ids différents, ou « analysis » pour un seul graphique');
    else if (a.length <= 4 && new Set(a.map(x => x.trim())).size !== a.length) bad(`${sp}.analyses`, 'doit contenir des ids distincts', 'écrire des ids différents');
  }

  ['subtitle', 'measure', 'comment', 'notes', 'gabarit', 'footnote'].forEach(k => optionalType(p, k, `${sp}.${k}`, 'string'));
  ['key', 'appendix', 'labels'].forEach(k => optionalType(p, k, `${sp}.${k}`, 'boolean'));
  if (p.captions !== undefined && (!Array.isArray(p.captions) || p.captions.some(c => typeof c !== 'string'))) bad(`${sp}.captions`, 'doit être une liste de textes', 'écrire ["légende 1", "légende 2"]');
  ['intent', 'template', 'focus'].forEach(k => {
    const v = p[k];
    if (v === undefined) return;
    const ok = typeof v === 'string' || (compare && Array.isArray(v) && n >= 2 && v.length === n && v.every(x => typeof x === 'string'));
    if (!ok) bad(`${sp}.${k}`, compare ? `doit être un texte ou une liste de ${n >= 2 ? n : 2} textes` : 'doit être un texte', 'corriger la valeur');
  });
  if (p.columns !== undefined) {
    const ok = isObject(p.columns) || (compare && Array.isArray(p.columns) && n >= 2 && p.columns.length === n && p.columns.every(isObject));
    if (!ok) bad(`${sp}.columns`, compare ? `doit être un objet ou une liste de ${n >= 2 ? n : 2} objets` : 'doit être un objet { label, value, series, x, y, r }', 'corriger la valeur');
  }
  return true;
}

// --- Thème et marque --------------------------------------------------------------------------

/**
 * DECK_THEME_BRAND_MISMATCH : un `theme` explicite dont l'isDark diffère de celui de la marque.
 * Sans marque ou sans `theme` : jamais.
 * @param {string|undefined} themeName
 * @param {{isDark?: boolean}|null|undefined} brand marque normalisée
 * @param {{getThemeTokens: (name: string) => any}} themeTokens module themes/theme-tokens.js
 * @returns {any[]}
 */
function validateThemeBrand(themeName, brand, themeTokens) {
  if (!themeName || !brand) return [];
  const themeDark = Boolean(themeTokens.getThemeTokens(themeName).isDark);
  if (themeDark === Boolean(brand.isDark)) return [];
  return [
    issue({
      ruleId: 'DECK_THEME_BRAND_MISMATCH',
      severity: 'ERROR',
      message: `Le thème « ${themeName} » est ${themeDark ? 'sombre' : 'clair'} et la marque est ${brand.isDark ? 'sombre' : 'claire'}`,
      fix: `choisir un thème ${brand.isDark ? 'sombre (nord-cognitive-dark)' : 'clair'}, ou retirer « theme »`,
      field: 'theme'
    })
  ];
}

/**
 * DECK_STYLE_THEME_MISMATCH : un `style` écrit dans deck.json dont le mode (clair ou sombre)
 * diffère de celui du thème retenu. Le style d'une marque relève de BRAND_STYLE.
 * @param {{id: string, dark: boolean}} style style demandé
 * @param {{name: string, dark: boolean}} theme thème retenu
 * @param {string[]} fitting styles du mode du thème
 * @returns {any[]}
 */
function validateStyleTheme(style, theme, fitting) {
  if (style.dark === theme.dark) return [];
  return [
    issue({
      ruleId: 'DECK_STYLE_THEME_MISMATCH',
      severity: 'ERROR',
      message: `Le style « ${style.id} » est ${style.dark ? 'sombre' : 'clair'} et le thème « ${theme.name} » est ${theme.dark ? 'sombre' : 'clair'}`,
      fix: `choisir un style ${theme.dark ? 'sombre' : 'clair'} (${fitting.join(', ')}), ou changer de thème`,
      field: 'style'
    })
  ];
}

// --- Enchaînement du plan -----------------------------------------------------------------------

/**
 * Familles des templates d'une diapositive (lues sur le plan, sinon dans le registre).
 * @param {any} s diapositive du plan
 * @param {{templates?: any[]}} [registry]
 * @returns {string[]}
 */
function familiesOf(s, registry) {
  return (s.families && s.families.length ? s.families : (s.templates || []).map(id => ((registry && registry.templates) || []).find(t => t.id === id)?.family)).filter(Boolean);
}

/**
 * Diapositive lourde : comparaison, tableau, plus de 7 catégories ou 3 séries, familles 06 à 09.
 * `rangee-kpi` n'est pas lourde (<= 4 chunks) ; `kpi-graphique` ne l'est que si son graphique l'est.
 * @param {any} s diapositive du plan
 * @param {{templates?: any[]}} [registry]
 */
function isHeavy(s, registry) {
  if (!s || s.structure) return false;
  if (s.gabarit === 'comparaison' || s.gabarit === 'tableau') return true;
  if (s.gabarit === 'rangee-kpi') return false;
  const families = familiesOf(s, registry);
  if (families.some(f => /^0[6-9]-/.test(f))) return true;
  return (s.specs || []).some((sp, idx) => {
    if (families[idx] === '00-kpi-card') return false;
    const fd = sp && sp.formattedData;
    return Boolean(fd) && ((Array.isArray(fd.labels) && fd.labels.length > DENSE_LIMITS.categories) || (Array.isArray(fd.datasets) && fd.datasets.length > DENSE_LIMITS.series));
  });
}

/**
 * @param {any[]} plan ordre final, § 5
 * @param {{registry?: any}} [opts]
 * @returns {{errors: any[], warnings: any[]}}
 */
function validatePlan(plan, opts = {}) {
  const errors = [];
  const warnings = [];
  const registry = opts.registry;
  /** @param {any} s */
  const where = s => ({ n: s.n, title: s.title || s.gabarit, section: s.section ? s.section.title : s.gabarit === 'conclusion' ? 'Conclusion' : null });
  /** @param {string} ruleId @param {'ERROR'|'WARNING'} severity @param {any} s @param {string} message @param {string} fix */
  const add = (ruleId, severity, s, message, fix) => (severity === 'ERROR' ? errors : warnings).push(issue({ ruleId, severity, message, fix, slide: s ? where(s) : null }));
  /** @param {string} ruleId @param {string} fieldName @param {string} message @param {string} fix */
  const addField = (ruleId, fieldName, message, fix) => warnings.push(issue({ ruleId, severity: 'WARNING', message, fix, field: fieldName }));

  const proofs = plan.filter(s => !s.structure);
  const body = proofs.filter(s => !s.appendix);
  const sig = s => `${(s.templates || []).join('+')}|${(s.polarities || []).join('+')}`;
  const key = s => (s.analyses || []).join('+');

  // Graphiques par diapositive, titres et commentaires.
  proofs.forEach(s => {
    const count = (s.analyses || []).length;
    const fams = familiesOf(s, registry);
    const allKpi = fams.length === count && fams.every(f => f === '00-kpi-card');
    if (count > 4 || (count > 2 && !allKpi && s.gabarit !== 'rangee-kpi')) {
      const msg =
        count > 4
          ? `${count} analyses sur une diapositive, le maximum est 4 cartes KPI (ou 2 graphiques)`
          : `${count} analyses sur une diapositive, le maximum est 2 graphiques (3 ou 4 uniquement pour des cartes KPI)`;
      add('DECK_MAX_CHARTS', 'ERROR', s, msg, 'garder 1 ou 2 graphiques (ou 2 à 4 cartes KPI), et mettre les autres sur une autre diapositive');
    }
    const len = String(s.title || '').length;
    if (len > TITLE_ERROR) add('DECK_TITLE_TOO_LONG', 'ERROR', s, `Titre de ${len} caractères, au-delà de ${TITLE_ERROR}`, 'raccourcir le titre-constat à 90 caractères au plus');
    else if (len > TITLE_WARN) add('DECK_TITLE_TOO_LONG', 'WARNING', s, `Titre de ${len} caractères, au-delà de ${TITLE_WARN}`, 'raccourcir le titre-constat à 90 caractères au plus');
    const words = countWords(s.comment);
    if (words > COMMENT_ERROR) add('DECK_COMMENT_TOO_LONG', 'ERROR', s, `Commentaire de ${words} mots, au-delà de ${COMMENT_ERROR}`, 'garder 30 mots au plus, le reste va dans les notes');
    else if (words > COMMENT_WARN) add('DECK_COMMENT_TOO_LONG', 'WARNING', s, `Commentaire de ${words} mots, au-delà de ${COMMENT_WARN}`, 'garder 30 mots au plus, le reste va dans les notes');
    if (s.key && s.appendix) add('DECK_KEY_IN_APPENDIX', 'WARNING', s, 'Un titre « key » en annexe est ignoré', 'retirer key, ou sortir la diapositive de l\'annexe');
  });

  // Répétition d'une même analyse dans le corps.
  const seen = new Map();
  body.forEach(s => {
    const k = `${key(s)}|${sig(s)}`;
    if (seen.has(k)) add('DECK_ANALYSIS_REPEATED', 'WARNING', s, `Même analyse, même template et même polarité que la diapositive ${seen.get(k)}`, 'changer de template ou de polarité, ou mettre cette diapositive en annexe');
    else seen.set(k, s.n);
  });

  // key, conclusion.
  const keys = body.filter(s => s.key);
  if (keys.length > KEY_LIMIT) addField('DECK_KEY_LIMIT', 'key', `${keys.length} diapositives « key » dans le corps, le fil rouge en garde ${KEY_LIMIT}`, 'garder trois titres key (mémoire de travail)');
  const conclusion = plan.find(s => s.gabarit === 'conclusion');
  if (!conclusion) addField('DECK_NO_CONCLUSION', 'conclusion', 'Ni « key » ni « conclusion » : aucune conclusion ajoutée', 'marquer 1 à 3 titres key, ou écrire 1 à 3 actions dans « conclusion »');
  else {
    const actions = conclusion.actions || [];
    if (actions.length > CONCLUSION_LIMIT) add('DECK_CONCLUSION_LIMIT', 'ERROR', conclusion, `${actions.length} actions, le maximum est ${CONCLUSION_LIMIT}`, 'garder trois actions');
    actions.forEach(a => countWords(a) > ACTION_WORDS && add('DECK_ACTION_TOO_LONG', 'WARNING', conclusion, `Action de ${countWords(a)} mots, au-delà de ${ACTION_WORDS} : « ${String(a).slice(0, 40)}… »`, 'raccourcir l\'action à 15 mots'));
  }

  // Sections trop longues.
  /** @type {Map<number, {title: string, count: number}>} */
  const perSection = new Map();
  body.forEach(s => {
    if (!s.section) return;
    const e = perSection.get(s.section.index) || { title: s.section.title, count: 0 };
    e.count++;
    perSection.set(s.section.index, e);
  });
  perSection.forEach((e, index) => {
    if (e.count > SECTION_LIMIT) addField('DECK_SECTION_TOO_LONG', `sections[${index}]`, `La section « ${e.title} » a ${e.count} diapositives hors annexe, au-delà de ${SECTION_LIMIT}`, 'couper la section en deux, ou mettre des diapositives en annexe');
  });

  // Lourdes voisines (ordre final, toute diapositive non lourde remet le compte à zéro).
  // Deux voisines fusionnables : une analyse chacune, même template d'une famille comparable
  // (la condition de DECK_COMPARISON_INCOMPATIBLE), même section, hors annexe, sans « columns »
  // écrit (des colonnes propres à une diapositive ne se copient pas dans la fusion proposée).
  /** @param {any} a @param {any} b */
  const mergeable = (a, b) =>
    (a.analyses || []).length === 1 &&
    (b.analyses || []).length === 1 &&
    !(a.src && a.src.columns) &&
    !(b.src && b.src.columns) &&
    Boolean(a.section) &&
    Boolean(b.section) &&
    a.section.index === b.section.index &&
    !a.appendix &&
    !b.appendix &&
    (a.templates || [])[0] === (b.templates || [])[0] &&
    COMPARABLE_FAMILY.test(String(familiesOf(a, registry)[0] || ''));
  let run = [];
  const flush = () => {
    if (run.length > DENSE_LIMITS.streak) {
      const [first, last] = [run[0], run[run.length - 1]];
      const others = 'intercaler une diapositive légère, un intercalaire, ou mettre l\'une d\'elles en annexe';
      const i = run.findIndex((s, k) => k > 0 && mergeable(run[k - 1], s));
      const fix = i > 0 ? `fusionner les diapositives ${run[i - 1].n} et ${run[i].n} : une diapositive « analyses » : ["${run[i - 1].analyses[0]}", "${run[i].analyses[0]}"] ; ou ${others}` : others;
      add('DECK_DENSE_STREAK', 'WARNING', first, `${run.length} diapositives lourdes voisines (diapositives ${first.n} à ${last.n}), au-delà de ${DENSE_LIMITS.streak} : seuil de convention, pas une loi`, fix);
    }
    run = [];
  };
  plan.forEach(s => (isHeavy(s, registry) ? run.push(s) : flush()));
  flush();

  // Monotonie de template : >2 preuves voisines identiques (hors même measure), ou >=4 preuves et >=50 % du corps.
  const monotonyFix = 'préciser intent (composition, distribution, correlation, flow, table...) ou choisir une alternative cognitive adaptée (lollipop-chart, dumbbell-chart, bullet-chart, doughnut-chart...) ; conserver si cet encodage reste le plus fidèle';
  /** @param {any} s */
  const uniformTpl = s => (!s.structure && !s.appendix && Array.isArray(s.templates) && s.templates.length > 0 && s.templates.every((/** @type {string} */ t) => t === s.templates[0]) ? s.templates[0] : null);
  /** @type {Set<string>} */
  const flaggedMonotony = new Set();
  /** @type {any[]} */
  let tplRun = [];
  let tplRunId = null;
  const flushTpl = () => {
    if (tplRunId && tplRun.length > TEMPLATE_STREAK_LIMIT) {
      const m0 = normalizeMeasure(tplRun[0].measure);
      const sameMeasure = Boolean(m0) && tplRun.every(s => normalizeMeasure(s.measure) === m0);
      if (!sameMeasure) {
        const [first, last] = [tplRun[0], tplRun[tplRun.length - 1]];
        flaggedMonotony.add(tplRunId);
        add('DECK_TEMPLATE_MONOTONY', 'WARNING', first, `${tplRun.length} diapositives voisines utilisent « ${tplRunId} » (diapositives ${first.n} à ${last.n})`, monotonyFix);
      }
    }
    tplRun = [];
    tplRunId = null;
  };
  plan.forEach(s => {
    const t = uniformTpl(s);
    if (!t) return flushTpl();
    if (t === tplRunId) tplRun.push(s);
    else {
      flushTpl();
      tplRunId = t;
      tplRun = [s];
    }
  });
  flushTpl();

  if (body.length >= TEMPLATE_DOMINANCE_MIN) {
    /** @type {Map<string, {count: number, measures: Set<string>, unmeasured: number}>} */
    const counts = new Map();
    body.forEach(s => {
      const t = uniformTpl(s);
      if (!t) return;
      const e = counts.get(t) || { count: 0, measures: new Set(), unmeasured: 0 };
      e.count++;
      const m = normalizeMeasure(s.measure);
      if (m) e.measures.add(m);
      else e.unmeasured++;
      counts.set(t, e);
    });
    counts.forEach((e, t) => {
      if (flaggedMonotony.has(t)) return;
      const distinctGroups = e.unmeasured + e.measures.size;
      if (distinctGroups >= TEMPLATE_DOMINANCE_MIN && e.count * 2 >= body.length) {
        const pct = Math.round((e.count / body.length) * 100);
        addField('DECK_TEMPLATE_MONOTONY', 'sections', `Le template « ${t} » porte ${e.count} diapositives sur ${body.length} (${pct} %) dans le corps du diaporama`, monotonyFix);
      }
    });
  }

  // Mesures.
  for (let i = 1; i < plan.length; i++) {
    const [a, b] = [plan[i - 1], plan[i]];
    if (a.structure || b.structure || !a.section || !b.section || a.section.index !== b.section.index || Boolean(a.appendix) !== Boolean(b.appendix)) continue;
    const m = normalizeMeasure(a.measure);
    if (!m || m !== normalizeMeasure(b.measure) || (a.analyses || []).length !== 1 || (b.analyses || []).length !== 1) continue;
    if (key(a) === key(b) && sig(a) === sig(b)) continue;
    add('DECK_SAME_MEASURE_SEQUENCE', 'WARNING', b, `Même mesure « ${String(b.measure).trim()} » que la diapositive ${a.n}, un graphique chacune`, `fusionner : une diapositive « analyses » : ["${a.analyses[0]}", "${b.analyses[0]}"]`);
  }
  /** @type {Map<string, any>} */
  const firstOf = new Map();
  proofs.forEach(s => {
    const m = normalizeMeasure(s.measure);
    if (!m) return;
    const f = firstOf.get(m);
    if (!f) return firstOf.set(m, { s, reported: false });
    if (!f.reported && sig(f.s) !== sig(s)) {
      f.reported = true;
      add('DECK_MEASURE_INCONSISTENT', 'WARNING', s, `La mesure « ${String(s.measure).trim()} » est montrée autrement que sur la diapositive ${f.s.n} (template ou polarité différents)`, 'utiliser le même template et la même polarité pour une même mesure');
    }
  });

  return { errors, warnings };
}

module.exports = {
  RULES,
  DECK_FIELDS,
  SLIDE_FIELDS,
  SECTION_FIELDS,
  DENSE_LIMITS,
  COMPARABLE_FAMILY,
  POLARITIES,
  validateDeckSchema,
  validatePlan,
  validateThemeBrand,
  validateStyleTheme,
  isHeavy,
  countWords,
  normalizeMeasure,
  formatIssue
};
