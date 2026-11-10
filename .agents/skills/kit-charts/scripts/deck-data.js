// @ts-check
/**
 * @file deck-data.js
 * @description Résolution des analyses d'un diaporama (spec diaporama.md, § 2) : un dossier
 * (un fichier = une analyse) ou un fichier unique avec une colonne `analysis`. Ne calcule rien.
 *
 * Les erreurs ont la forme { ruleId, severity, message, fix, path, slide: null, field: path } :
 * `path` est le chemin JSON de l'élément fautif de deck.json (`data`, `sections[0].slides[1].analysis`).
 * Les notes sont des textes sans préfixe : l'appelant écrit « note : ».
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { parseTable, parseNumber } = require('./table-import.js');

const DATA_FILE = /\.(csv|tsv|json)$/i;

/**
 * Chemin relatif au dossier de deck.json ; `~/` désigne le dossier personnel.
 * @param {string} p
 * @param {string} baseDir
 */
function resolveUserPath(p, baseDir) {
  const s = String(p);
  if (s === '~' || s.startsWith('~/')) return path.join(os.homedir(), s.slice(2));
  return path.isAbsolute(s) ? s : path.resolve(baseDir, s);
}

const isEmptyCell = v => v === null || v === undefined || String(v).trim() === '';

/** @param {string} ruleId @param {string} message @param {string} fix @param {string} p */
function problem(ruleId, message, fix, p) {
  return { ruleId, severity: 'ERROR', message, fix, path: p, slide: null, field: p };
}

/**
 * Objet formattedData d'une analyse d'une seule ligne (carte KPI) : nombres lus, texte gardé,
 * cellules vides ignorées.
 * @param {{columns: string[], rows: any[]}} table
 */
function rowsToKpiObject(table) {
  const row = table.rows[0] || {};
  /** @type {Record<string, any>} */
  const out = {};
  table.columns.forEach(c => {
    const cell = row[c];
    if (isEmptyCell(cell)) return;
    const n = parseNumber(cell);
    out[c] = typeof n === 'number' ? n : String(cell).trim();
  });
  return out;
}

/** Lit un fichier : { table } (lignes), { formattedData } (objet JSON). Lève une Error lisible sinon. */
function readAnalysisFile(file) {
  const text = fs.readFileSync(file, 'utf8');
  if (!/\.json$/i.test(file)) return { table: parseTable(text) };
  const json = JSON.parse(text);
  if (Array.isArray(json)) return { table: parseTable(json) };
  if (json && typeof json === 'object') return { formattedData: json };
  throw new Error('le JSON doit être un tableau d\'objets ou un objet');
}

/** Analyses citées par deck.json : [{ id, path }]. Tolère un deck mal formé. */
function citedAnalyses(deck) {
  /** @type {{id: string, path: string}[]} */
  const out = [];
  const sections = deck && Array.isArray(deck.sections) ? deck.sections : [];
  sections.forEach((s, i) => {
    const slides = s && Array.isArray(s.slides) ? s.slides : [];
    slides.forEach((p, j) => {
      const base = `sections[${i}].slides[${j}]`;
      if (!p || typeof p !== 'object') return;
      if (typeof p.analysis === 'string') out.push({ id: p.analysis.trim(), path: `${base}.analysis` });
      if (Array.isArray(p.analyses)) p.analyses.forEach((id, k) => typeof id === 'string' && out.push({ id: id.trim(), path: `${base}.analyses[${k}]` }));
    });
  });
  return out;
}

/** Analyses d'un fichier unique : les lignes d'un id, sans la colonne analysis ni les colonnes vides. */
function splitSingleFile(file, errors) {
  let parsed;
  try {
    parsed = readAnalysisFile(file);
  } catch (e) {
    errors.push(problem('DECK_DATA_MISSING', `Fichier de données illisible : ${path.basename(file)} (${e.message})`, 'donner un fichier .csv, .tsv ou .json de lignes', 'data'));
    return { found: new Map(), broken: new Map() };
  }
  const table = parsed.table;
  if (!table || !table.columns.includes('analysis')) {
    errors.push(problem('DECK_DATA_NO_ANALYSIS_COLUMN', `Le fichier ${path.basename(file)} n'a pas de colonne « analysis »`, 'ajouter une colonne analysis qui porte l\'id de chaque ligne, ou donner un dossier', 'data'));
    return { found: new Map(), broken: new Map() };
  }
  /** @type {Map<string, any[]>} */
  const byId = new Map();
  table.rows.forEach(r => {
    const id = isEmptyCell(r.analysis) ? '' : String(r.analysis).trim();
    if (id) byId.set(id, (byId.get(id) || []).concat([r]));
  });
  const found = new Map();
  const broken = new Map();
  const cols = table.columns.filter(c => c !== 'analysis');
  byId.forEach((rows, id) => {
    const kept = cols.filter(c => rows.some(r => !isEmptyCell(r[c])));
    if (!kept.length) return broken.set(id, 'aucune colonne remplie pour cette analyse');
    const objs = rows.map(r => Object.fromEntries(kept.map(c => [c, r[c]])));
    found.set(id, { id, file, table: parseTable(objs) });
  });
  return { found, broken };
}

/** Analyses d'un dossier : un fichier du premier niveau = une analyse. */
function splitFolder(dir, errors) {
  const files = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter(e => e.isFile() && !e.name.startsWith('.') && DATA_FILE.test(e.name))
    .map(e => e.name)
    .sort();
  if (!files.length) {
    errors.push(problem('DECK_DATA_MISSING', `Aucun fichier .csv, .tsv ou .json lisible dans ${dir}`, 'mettre une analyse par fichier dans ce dossier', 'data'));
  }
  const found = new Map();
  const broken = new Map();
  /** @type {Map<string, string[]>} */
  const byId = new Map();
  files.forEach(f => {
    const id = f.replace(/\.[^.]+$/, '');
    byId.set(id, (byId.get(id) || []).concat([f]));
  });
  byId.forEach((names, id) => {
    if (names.length > 1) {
      errors.push(problem('DECK_ANALYSIS_DUPLICATE', `Deux fichiers pour l'analyse « ${id} » : ${names.join(', ')}`, 'garder un seul fichier par analyse', 'data'));
      return;
    }
    const file = path.join(dir, names[0]);
    try {
      const parsed = readAnalysisFile(file);
      found.set(id, Object.assign({ id, file }, parsed));
    } catch (e) {
      broken.set(id, e.message);
    }
  });
  return { found, broken };
}

/**
 * @param {any} deck demande déjà validée dans sa forme (tolère un champ manquant)
 * @param {string} deckDir dossier de deck.json
 * @returns {{ analyses: Map<string, {id: string, file: string, table?: any, formattedData?: any}>, ids: string[], errors: any[], notes: string[] }}
 */
function resolveAnalyses(deck, deckDir) {
  /** @type {any[]} */
  const errors = [];
  /** @type {string[]} */
  const notes = [];
  /** @type {Map<string, any>} */
  let analyses = new Map();
  /** @type {Map<string, string>} */
  let broken = new Map();

  const dataPath = deck && typeof deck.data === 'string' && deck.data.trim() ? resolveUserPath(deck.data.trim(), deckDir) : null;
  if (!dataPath) {
    errors.push(problem('DECK_DATA_MISSING', 'Le champ « data » est absent', 'donner un dossier d\'analyses ou un fichier avec une colonne analysis', 'data'));
  } else if (!fs.existsSync(dataPath)) {
    errors.push(problem('DECK_DATA_MISSING', `Données introuvables : ${dataPath}`, 'corriger le chemin de « data » (relatif au dossier de deck.json)', 'data'));
  } else {
    const r = fs.statSync(dataPath).isDirectory() ? splitFolder(dataPath, errors) : splitSingleFile(dataPath, errors);
    analyses = r.found;
    broken = r.broken;
  }

  const ids = [...analyses.keys()].sort();
  const cited = citedAnalyses(deck);
  const citedIds = new Set(cited.map(c => c.id));
  const dataErrors = errors.length > 0;
  cited.forEach(c => {
    if (analyses.has(c.id)) return;
    if (broken.has(c.id)) {
      errors.push(problem('DECK_ANALYSIS_EMPTY', `L'analyse « ${c.id} » est vide ou illisible : ${broken.get(c.id)}`, 'remplir le fichier (une ligne d\'en-tête et au moins une ligne de données)', c.path));
    } else if (!dataErrors) {
      errors.push(problem('DECK_ANALYSIS_UNKNOWN', `Analyse « ${c.id} » introuvable. Analyses disponibles : ${ids.join(', ') || 'aucune'}`, 'citer un des ids disponibles', c.path));
    }
  });

  const uncited = ids.filter(id => !citedIds.has(id));
  if (uncited.length) notes.push(`${uncited.length > 1 ? 'analyses fournies mais jamais citées' : 'analyse fournie mais jamais citée'} : ${uncited.join(', ')}`);
  return { analyses, ids, errors, notes };
}

module.exports = { resolveAnalyses, rowsToKpiObject, resolveUserPath };
