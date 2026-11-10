// @ts-check
/**
 * @file brand.js
 * @description Marque saisie à la main (spec diaporama.md, § 7) : lecture de marque.json,
 * règles BRAND_*, logo en data URI nettoyé. La marque ne touche jamais les graphiques.
 *
 * Une issue vaut { ruleId, severity, message, fix, slide: null, field }.
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { getContrastRatio, deltaE76 } = require('./validate-chart.js');
const defaultThemeTokens = require('../../../../themes/theme-tokens.js');

const HEX = /^#[0-9A-Fa-f]{6}$/;
const FONT = /^[A-Za-z0-9 '-]{1,64}$/;
const MIN_CONTRAST = 4.5;
const MIN_LOGO_WIDTH = 400;
const MIN_DELTA_E = 20;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
/** Poids total des polices d'une marque au-delà duquel la page devient lourde (1 Mo). */
const MAX_FONT_BYTES = 1024 * 1024;
/** Signatures des fichiers de police, lues aux quatre premiers octets. */
const FONT_SIGNATURES = [
  { format: 'woff2', bytes: Buffer.from('wOF2') },
  { format: 'woff', bytes: Buffer.from('wOFF') },
  { format: 'truetype', bytes: Buffer.from([0, 1, 0, 0]) },
  { format: 'opentype', bytes: Buffer.from('OTTO') }
];
/** Graisse quand le fichier n'en déclare pas : la police sert telle quelle, sans faux gras. */
const ANY_WEIGHT = '1 1000';

/** @param {string} ruleId @param {'ERROR'|'WARNING'} severity @param {string} message @param {string} fix @param {string} fieldName */
const issue = (ruleId, severity, message, fix, fieldName = 'brand') => ({ ruleId, severity, message, fix, slide: null, field: fieldName });

/** Thème associé : celui demandé, sinon selon isDark. */
function associatedTheme(themeName, isDark) {
  return themeName || (isDark ? 'nord-cognitive-dark' : defaultThemeTokens.DEFAULT_THEME);
}

/** @param {any} themeTokens module theme-tokens, ou jetons d'un thème */
function tokensOf(themeTokens, themeName) {
  if (themeTokens && typeof themeTokens.getThemeTokens === 'function') return themeTokens.getThemeTokens(themeName);
  return themeTokens || defaultThemeTokens.getThemeTokens(themeName);
}

// --- Logo ---------------------------------------------------------------------------------------

/**
 * Retire <script>, <svg:script>, attributs on*, javascript: dans href et xlink:href, <foreignObject>.
 * @param {string} text
 * @returns {{svg: string, unsafe: boolean}}
 */
function sanitizeSvg(text) {
  const original = String(text);
  let svg = original;
  const jsHref = value => /^javascript:/i.test(value.replace(/&#x([0-9a-f]+);?/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/&#(\d+);?/g, (_, d) => String.fromCharCode(Number(d))).split('').filter(ch => ch.charCodeAt(0) > 32).join(''));
  for (let pass = 0; pass < 5; pass++) {
    const before = svg;
    svg = svg
      .replace(/<([\w-]+:)?script\b[\s\S]*?<\/([\w-]+:)?script\s*>/gi, '')
      .replace(/<\/?([\w-]+:)?script\b[^>]*>/gi, '')
      .replace(/<foreignObject\b[\s\S]*?<\/foreignObject\s*>/gi, '')
      .replace(/<\/?foreignObject\b[^>]*>/gi, '')
      .replace(/(?<=[\s"'/])on[a-z0-9_:-]*\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/(?<=[\s"'/])(?:xlink:)?href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi, (m, a, b, c) => (jsHref(a ?? b ?? c ?? '') ? '' : m));
    if (svg === before) break;
  }
  return { svg, unsafe: svg !== original };
}

/** Format lu aux octets : 'png', 'svg' ou null. */
function sniffFormat(buf) {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(PNG_SIGNATURE)) return 'png';
  const text = buf.toString('utf8');
  const head = (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text).trimStart();
  const rest = head.replace(/^(?:<\?xml[\s\S]*?\?>\s*|<!--[\s\S]*?-->\s*|<!DOCTYPE[^>]*>\s*)+/i, '');
  return /^<svg[\s>]/i.test(rest) ? 'svg' : null;
}

/** Logo d'une marque : { dataUri, issues } ; null si le fichier est inutilisable. */
function readLogo(spec, baseDir, label) {
  /** @type {any[]} */
  const issues = [];
  const where = `brand.logo.${label}`;
  if (/^https?:\/\//i.test(spec)) {
    issues.push(issue('BRAND_LOGO_MISSING', 'ERROR', `Le logo « ${spec} » est une adresse distante`, 'mettre le fichier du logo à côté de marque.json et écrire son nom', where));
    return { dataUri: null, issues };
  }
  const file = spec === '~' || spec.startsWith('~/') ? path.join(os.homedir(), spec.slice(2)) : path.resolve(baseDir, spec);
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
    issues.push(issue('BRAND_LOGO_MISSING', 'ERROR', `Fichier de logo introuvable : ${file}`, 'corriger le chemin (relatif à marque.json) ou ajouter le fichier', where));
    return { dataUri: null, issues, file };
  }
  const buf = fs.readFileSync(file);
  const format = sniffFormat(buf);
  if (format === 'png') {
    const width = buf.length >= 24 ? buf.readUInt32BE(16) : 0;
    if (width < MIN_LOGO_WIDTH) issues.push(issue('BRAND_LOGO_SMALL', 'WARNING', `Logo PNG de ${width} px de large, sous ${MIN_LOGO_WIDTH} px : flou en plein écran`, 'fournir un PNG d\'au moins 400 px de large, ou un SVG', where));
    return { dataUri: `data:image/png;base64,${buf.toString('base64')}`, issues, file };
  }
  if (format === 'svg') {
    const clean = sanitizeSvg(buf.toString('utf8'));
    return { dataUri: `data:image/svg+xml;base64,${Buffer.from(clean.svg, 'utf8').toString('base64')}`, issues, file, unsafe: clean.unsafe };
  }
  issues.push(issue('BRAND_LOGO_FORMAT', 'ERROR', `Le fichier ${path.basename(file)} n'est ni un SVG ni un PNG`, 'fournir un logo SVG ou PNG', where));
  return { dataUri: null, issues, file };
}

// --- Polices -------------------------------------------------------------------------------------

/** @param {any} w graisse CSS : nombre de 1 à 1000, ou plage « 200 800 » */
const validWeight = w => w === undefined || (Number.isInteger(w) && w >= 1 && w <= 1000) || (typeof w === 'string' && /^\d{1,4}( \d{1,4})?$/.test(w.trim()));

/**
 * Polices d'une marque (fonts.files) : octets, format lu aux octets, famille, graisse.
 * @param {any[]} files @param {string} baseDir
 * @returns {{fontFiles: {family: string, weight: string|number, format: string, bytes: Buffer}[], issues: any[]}}
 */
function readFonts(files, baseDir) {
  /** @type {any[]} */
  const issues = [];
  /** @type {{family: string, weight: string|number, format: string, bytes: Buffer}[]} */
  const fontFiles = [];
  let total = 0;
  files.forEach((f, i) => {
    const where = `brand.fonts.files[${i}]`;
    if (!FONT.test(f.family)) {
      issues.push(issue('BRAND_FONT_FORMAT', 'ERROR', `Nom de police non valide « ${String(f.family).slice(0, 40)} » (lettres, chiffres, espace, apostrophe, tiret, 64 caractères au plus)`, 'écrire un nom de police simple, par exemple Montserrat', `${where}.family`));
      return;
    }
    if (/^https?:\/\//i.test(f.file)) {
      issues.push(issue('BRAND_FONT_MISSING', 'ERROR', `La police « ${f.file} » est une adresse distante`, 'mettre le fichier de la police à côté de marque.json et écrire son nom', `${where}.file`));
      return;
    }
    const file = f.file === '~' || f.file.startsWith('~/') ? path.join(os.homedir(), f.file.slice(2)) : path.resolve(baseDir, f.file);
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
      issues.push(issue('BRAND_FONT_MISSING', 'ERROR', `Fichier de police introuvable : ${file}`, 'corriger le chemin (relatif à marque.json) ou ajouter le fichier', `${where}.file`));
      return;
    }
    const bytes = fs.readFileSync(file);
    const known = FONT_SIGNATURES.find(s => bytes.length >= 4 && bytes.subarray(0, 4).equals(s.bytes));
    if (!known) {
      issues.push(issue('BRAND_FONT_FORMAT', 'ERROR', `Le fichier ${path.basename(file)} n'est pas une police WOFF2, WOFF, TTF ou OTF`, 'fournir la police au format WOFF2 (le plus léger), WOFF, TTF ou OTF', `${where}.file`));
      return;
    }
    total += bytes.length;
    fontFiles.push({ family: f.family, weight: f.weight === undefined ? ANY_WEIGHT : typeof f.weight === 'string' ? f.weight.trim() : f.weight, format: known.format, bytes });
  });
  if (total > MAX_FONT_BYTES) {
    issues.push(issue('BRAND_FONT_HEAVY', 'WARNING', `Les polices de la marque pèsent ${(total / MAX_FONT_BYTES).toFixed(1).replace('.', ',')} Mo, au-delà de 1 Mo : le diaporama sera lourd à ouvrir et à envoyer`, 'garder une ou deux graisses, au format WOFF2', 'brand.fonts.files'));
  }
  return { fontFiles, issues };
}

/**
 * BRAND_STYLE : le style d'une marque doit exister et avoir le même mode (clair ou sombre) qu'elle.
 * @param {any} value @param {boolean} isDark
 * @returns {{style: string|null, issues: any[]}}
 */
function inspectStyle(value, isDark) {
  if (value === undefined) return { style: null, issues: [] };
  // Requis ici, pas en tête : deck-style.js requiert déjà ce fichier.
  const styles = require('./deck-style.js');
  const known = styles.loadStyles().get(typeof value === 'string' ? value : '');
  if (!known) {
    return { style: null, issues: [issue('BRAND_STYLE', 'ERROR', `Style inconnu « ${String(value).slice(0, 40)} »`, `choisir parmi : ${styles.styleIds().join(', ')}`, 'brand.style')] };
  }
  const dark = styles.isDarkStyle(known);
  if (dark !== isDark) {
    const fitting = styles.idsOfMode(isDark).join(', ');
    return {
      style: null,
      issues: [issue('BRAND_STYLE', 'ERROR', `Le style « ${known.id} » est ${dark ? 'sombre' : 'clair'} et la marque est ${isDark ? 'sombre' : 'claire'}`, `choisir un style ${isDark ? 'sombre' : 'clair'} (${fitting}), ou mettre isDark à ${dark}`, 'brand.style')]
    };
  }
  return { style: known.id, issues: [] };
}

// --- Variante de contraste ---------------------------------------------------------------------

/**
 * Plus proche variante de fg (même teinte, plus sombre ou plus claire) qui passe 4,5:1 sur bg.
 * @param {string} fg @param {string} bg
 * @returns {string} #RRGGBB
 */
function suggestContrastVariant(fg, bg) {
  const target = getContrastRatio('#FFFFFF', bg) >= getContrastRatio('#000000', bg) ? 255 : 0;
  const [r, g, b] = [1, 3, 5].map(i => parseInt(fg.slice(i, i + 2), 16));
  const hex = t => '#' + [r, g, b].map(c => Math.round(c + (target - c) * t).toString(16).padStart(2, '0')).join('').toUpperCase();
  for (let step = 0; step <= 100; step++) {
    const candidate = hex(step / 100);
    if (getContrastRatio(candidate, bg) >= MIN_CONTRAST) return candidate;
  }
  return hex(1);
}

// --- Règles ---------------------------------------------------------------------------------------

/**
 * @param {any} json contenu de marque.json
 * @param {string} baseDir dossier de marque.json
 * @param {string} [themeName] thème associé (sinon selon isDark)
 * @param {any} [themeTokens]
 * @returns {{errors: any[], warnings: any[], logo: {light?: string, dark?: string}, style: string|null, fontFiles: any[]}}
 */
function inspectBrand(json, baseDir, themeName, themeTokens) {
  /** @type {any[]} */
  const errors = [];
  /** @type {any[]} */
  const warnings = [];
  /** @type {{light?: string, dark?: string}} */
  const logo = {};
  /** @type {{style: string|null, fontFiles: any[]}} */
  const extra = { style: null, fontFiles: [] };
  /** @param {string} p @param {string} msg @param {string} fix */
  const schema = (p, msg, fix) => errors.push(issue('BRAND_SCHEMA', 'ERROR', `${p} : ${msg}`, fix, `brand.${p}`));

  if (!json || typeof json !== 'object' || Array.isArray(json)) {
    schema('(racine)', 'marque.json doit être un objet', 'écrire { "name": …, "colors": { … } }');
    return { errors, warnings, logo, ...extra };
  }
  if (typeof json.name !== 'string' || !json.name.trim()) schema('name', 'nom de la marque absent', 'ajouter « name »');
  if (json.isDark !== undefined && typeof json.isDark !== 'boolean') schema('isDark', 'doit être true ou false', 'écrire true ou false');
  const colors = json.colors && typeof json.colors === 'object' ? json.colors : {};
  if (!json.colors || typeof json.colors !== 'object') schema('colors', 'objet des couleurs absent', 'ajouter « colors » : { primary, text, background }');
  [['primary', true], ['text', true], ['background', true], ['accent', false]].forEach(([k, required]) => {
    const v = colors[String(k)];
    if (v === undefined) return required && json.colors && schema(`colors.${k}`, 'couleur absente', `ajouter colors.${k} au format #RRGGBB`);
    if (typeof v !== 'string' || !HEX.test(v)) schema(`colors.${k}`, `« ${v} » n'est pas au format #RRGGBB`, 'écrire six chiffres hexadécimaux, par exemple #0B3D91');
  });
  const fonts = json.fonts && typeof json.fonts === 'object' ? json.fonts : {};
  ['heading', 'body'].forEach(k => {
    if (fonts[k] !== undefined && (typeof fonts[k] !== 'string' || !FONT.test(fonts[k]))) schema(`fonts.${k}`, 'nom de police non valide (lettres, chiffres, espace, apostrophe, tiret, 64 caractères au plus)', 'écrire un nom de police simple, par exemple Montserrat');
  });
  if (json.footer !== undefined && typeof json.footer !== 'string') schema('footer', 'doit être du texte', 'écrire une chaîne');
  if (json.logo !== undefined && (!json.logo || typeof json.logo !== 'object' || ['light', 'dark'].some(k => json.logo[k] !== undefined && typeof json.logo[k] !== 'string'))) schema('logo', 'doit être { light, dark } avec des noms de fichiers', 'écrire { "light": "logo.svg" }');
  const fontList = fonts.files;
  if (fontList !== undefined && (!Array.isArray(fontList) || fontList.some(f => !f || typeof f !== 'object' || typeof f.family !== 'string' || typeof f.file !== 'string' || !validWeight(f.weight)))) {
    schema('fonts.files', 'doit être une liste de { family, file, weight } (weight : un nombre de 1 à 1000, facultatif)', 'écrire [{ "family": "Montserrat", "file": "polices/Montserrat-Bold.woff2", "weight": 700 }]');
  }
  if (errors.length) return { errors, warnings, logo, ...extra };

  const styled = inspectStyle(json.style, Boolean(json.isDark));
  extra.style = styled.style;
  const read = readFonts(fontList || [], baseDir);
  extra.fontFiles = read.fontFiles;
  [...styled.issues, ...read.issues].forEach(i => (i.severity === 'ERROR' ? errors : warnings).push(i));

  const ratio = getContrastRatio(colors.text, colors.background);
  if (ratio < MIN_CONTRAST) {
    errors.push(issue('BRAND_CONTRAST', 'ERROR', `Le texte ${colors.text} sur le fond ${colors.background} a un contraste de ${ratio.toFixed(2)}:1, sous ${MIN_CONTRAST}:1`, `utiliser ${suggestContrastVariant(colors.text, colors.background)} pour colors.text`, 'brand.colors.text'));
  }

  /** @type {Set<string>} */
  const done = new Set();
  const unsafeFiles = [];
  ['light', 'dark'].forEach(k => {
    const spec = json.logo && json.logo[k];
    if (!spec) return;
    const r = readLogo(spec, baseDir, k);
    const id = r.file || spec;
    if (r.dataUri) logo[k] = r.dataUri;
    if (done.has(id)) return;
    done.add(id);
    r.issues.forEach(i => (i.severity === 'ERROR' ? errors : warnings).push(i));
    if (r.unsafe) unsafeFiles.push(path.basename(id));
  });
  if (unsafeFiles.length) warnings.push(issue('BRAND_SVG_UNSAFE', 'WARNING', `Le logo ${unsafeFiles.join(', ')} contenait du code actif (script, on*, javascript:, foreignObject) : retiré de la page`, 'exporter le logo en SVG simple, sans script', 'brand.logo'));

  const name = associatedTheme(themeName, json.isDark);
  const semantic = (tokensOf(themeTokens, name) || {}).semantic || {};
  ['primary', 'accent'].forEach(k => {
    if (!colors[k]) return;
    ['positive', 'negative'].forEach(sem => {
      if (!semantic[sem]) return;
      const d = deltaE76(colors[k], semantic[sem]);
      if (d < MIN_DELTA_E) warnings.push(issue('BRAND_SEMANTIC_CLASH', 'WARNING', `colors.${k} ${colors[k]} est trop proche du ${sem === 'positive' ? 'vert' : 'rouge'} « ${sem} » du thème ${name} (écart ${d.toFixed(1)}, sous ${MIN_DELTA_E}) : risque de confusion avec le sens bon ou mauvais des graphiques`, `choisir pour colors.${k} une teinte plus éloignée de ${semantic[sem]}`, `brand.colors.${k}`));
    });
  });
  return { errors, warnings, logo, ...extra };
}

/**
 * @param {any} json
 * @param {string} baseDir
 * @param {string} [themeName]
 * @returns {{errors: any[], warnings: any[]}}
 */
function checkBrand(json, baseDir, themeName) {
  const { errors, warnings } = inspectBrand(json, baseDir, themeName, undefined);
  return { errors, warnings };
}

/**
 * Lit marque.json, contrôle la marque, prépare logo et couleur de titre.
 * @param {string} brandPath chemin absolu de marque.json
 * @param {{themeName?: string, themeTokens?: any}} [opts] themeTokens : module theme-tokens ou jetons du thème
 */
function loadBrand(brandPath, opts = {}) {
  /** @type {any} */
  let json;
  try {
    json = JSON.parse(fs.readFileSync(brandPath, 'utf8'));
  } catch (e) {
    const missing = e && e.code === 'ENOENT';
    return {
      brand: null,
      logo: {},
      titleColor: null,
      errors: [issue('BRAND_SCHEMA', 'ERROR', `${brandPath} ${missing ? 'introuvable' : 'illisible'} (${e.message})`, missing ? 'corriger le chemin de marque.json' : 'écrire un JSON valide', 'brand')],
      warnings: []
    };
  }
  const baseDir = path.dirname(brandPath);
  const themeName = associatedTheme(opts.themeName, json && json.isDark);
  const { errors, warnings, logo, style, fontFiles } = inspectBrand(json, baseDir, themeName, opts.themeTokens);
  if (errors.some(e => e.ruleId === 'BRAND_SCHEMA')) return { brand: null, logo, titleColor: null, errors, warnings };
  const brand = {
    name: json.name.trim(),
    isDark: Boolean(json.isDark),
    style,
    fontFiles,
    colors: { primary: json.colors.primary, accent: json.colors.accent || null, text: json.colors.text, background: json.colors.background },
    fonts: { heading: (json.fonts && json.fonts.heading) || null, body: (json.fonts && json.fonts.body) || null },
    footer: typeof json.footer === 'string' && json.footer.trim() ? json.footer.trim() : null
  };
  const bg = tokensOf(opts.themeTokens, themeName).bg;
  const titleColor = getContrastRatio(brand.colors.primary, bg) >= MIN_CONTRAST ? brand.colors.primary : brand.colors.text;
  return { brand, logo, titleColor, errors, warnings };
}

module.exports = { loadBrand, checkBrand, sanitizeSvg, suggestContrastVariant };
