// @ts-check
/**
 * @file .agents/skills/kit-charts/scripts/shared.js
 * @description Utilitaires partagés et caches immuables du paquet kit-charts :
 * registre (`loadRegistry`, `getRegistryById`, `getTemplateEntry`), schémas de templates,
 * lecture en cache des fichiers internes du paquet, polarités, échappement HTML et normalisation NFD.
 * @license MIT
 */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '../../../..');
const SKILL_DIR = path.join(ROOT_DIR, '.agents/skills/kit-charts');
const REGISTRY_PATH = path.join(SKILL_DIR, 'registry.json');
const THEMES_PATH = path.join(ROOT_DIR, 'themes/theme-tokens.js');
const STATS_PATH = path.join(ROOT_DIR, 'themes/stat-helpers.js');
const WORLD_ATLAS_PATH = path.join(ROOT_DIR, 'themes/world-atlas.js');

const POLARITIES = ['HIGHER_IS_BETTER', 'LOWER_IS_BETTER', 'TARGET_BASED', 'NEUTRAL_CATEGORICAL'];

/** @type {{ templates: any[] } | null} */
let registryCache = null;
/** @type {Map<string, any> | null} */
let registryByIdCache = null;

/**
 * Charge le registre des templates (mis en cache pour la durée du processus).
 * @returns {{ templates: any[], [key: string]: any }}
 */
function loadRegistry() {
  if (!registryCache) {
    if (!fs.existsSync(REGISTRY_PATH)) {
      throw new Error(`Registre introuvable : ${REGISTRY_PATH}`);
    }
    registryCache = JSON.parse(fs.readFileSync(REGISTRY_PATH, 'utf8'));
    registryByIdCache = new Map((registryCache.templates || []).map(t => [t.id, t]));
  }
  return registryCache;
}

/**
 * Index `id -> entrée du registre` mis en cache.
 * @returns {Map<string, any>}
 */
function getRegistryById() {
  if (!registryByIdCache) loadRegistry();
  return /** @type {Map<string, any>} */ (registryByIdCache);
}

/**
 * Entrée du registre pour un identifiant de template (ou null).
 * @param {string} id
 * @returns {any | null}
 */
function getTemplateEntry(id) {
  if (!id || typeof id !== 'string') return null;
  return getRegistryById().get(id) || null;
}

/** @type {Map<string, string>} */
const packageFileCache = new Map();

/**
 * Lit un fichier immuable du paquet (template.html, template.js, theme-tokens.js, stat-helpers.js,
 * world-atlas.js...) avec mise en cache en mémoire par chemin absolu.
 * @param {string} filePath - chemin relatif à ROOT_DIR ou absolu
 * @returns {string}
 */
function readPackageFileCached(filePath) {
  const abs = path.isAbsolute(filePath) ? filePath : path.join(ROOT_DIR, filePath);
  const cached = packageFileCache.get(abs);
  if (cached !== undefined) return cached;
  if (!fs.existsSync(abs)) {
    throw new Error(`Fichier introuvable : ${abs}`);
  }
  const content = fs.readFileSync(abs, 'utf8');
  packageFileCache.set(abs, content);
  return content;
}

/** @type {Map<string, any>} */
const schemaCache = new Map();

/**
 * Charge et met en cache le schema.json d'un template du registre (null si absent ou illisible).
 * @param {any} templateMeta
 * @returns {any | null}
 */
function readTemplateSchema(templateMeta) {
  const rel = templateMeta && templateMeta.paths && templateMeta.paths.schema;
  if (!rel) return null;
  if (!schemaCache.has(rel)) {
    let schema;
    try {
      schema = JSON.parse(readPackageFileCached(rel));
    } catch (e) {
      schema = null;
    }
    schemaCache.set(rel, schema);
  }
  return schemaCache.get(rel);
}

/**
 * Échappe les caractères HTML dangereux.
 * @param {any} str
 * @returns {string}
 */
function escapeHtml(str) {
  if (typeof str !== 'string') return String(str ?? '');
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Normalisation NFD sans diacritiques (combinaisons Unicode \u0300-\u036f).
 * @param {any} text
 * @returns {string}
 */
function stripDiacritics(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Texte normalisé pour comparaison (sans accents, minuscules, espaces simples).
 * @param {any} text
 * @returns {string}
 */
function normalizeNfd(text) {
  return stripDiacritics(text).trim().toLowerCase();
}

module.exports = {
  ROOT_DIR,
  SKILL_DIR,
  REGISTRY_PATH,
  THEMES_PATH,
  STATS_PATH,
  WORLD_ATLAS_PATH,
  POLARITIES,
  loadRegistry,
  getRegistryById,
  getTemplateEntry,
  readPackageFileCached,
  readTemplateSchema,
  escapeHtml,
  stripDiacritics,
  normalizeNfd
};
