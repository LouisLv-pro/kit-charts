#!/usr/bin/env node
// @ts-check
/**
 * @file test/deck-editor-tests.js
 * @description Tests unitaires Node du moteur d'édition de diaporama kit-charts :
 *   1. sheet-parse.js (nombres français, TSV, en-têtes/unités, aller-retour table/xy/kpi/json)
 *   2. deck-model.js (12 gabarits, conversion, parité WCAG --ds-* et densité avec deck-style.js,
 *      pile Undo/Redo >= 100 états, findLostNumbers, parsePastedJson, validateFragment)
 *   3. editor-checks.js (contrôles cognitifs temps réel)
 *   4. deck-storage.js (buildHtml sûr face à </script> et $&, réouverture)
 *   5. Catalogue embarqué dans un diaporama compilé (--offline) : 12 gabarits, N templates du
 *      registre, 6 styles avec polices WOFF2.
 *
 * Usage : node test/deck-editor-tests.js   (inclus dans npm test)
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const SCRIPTS = path.join(ROOT, '.agents/skills/kit-charts/scripts');
const CLI = path.join(ROOT, 'bin/kit-charts.js');
const REGISTRY = JSON.parse(
  fs.readFileSync(path.join(ROOT, '.agents/skills/kit-charts/registry.json'), 'utf8')
);

const SheetParse = require(path.join(ROOT, 'gabarits/_moteur/sheet-parse.js'));
const DeckModel = require(path.join(ROOT, 'gabarits/_moteur/deck-model.js'));
const DeckStorage = require(path.join(ROOT, 'gabarits/_moteur/deck-storage.js'));
const EditorChecks = require(path.join(ROOT, 'gabarits/_moteur/editor-checks.js'));
const deckStyle = require(path.join(SCRIPTS, 'deck-style.js'));
const { getContrastRatio } = require(path.join(SCRIPTS, 'validate-chart.js'));
const { THEMES } = require(path.join(ROOT, 'themes/theme-tokens.js'));

let passed = 0;
let failed = 0;

/**
 * @param {boolean} cond
 * @param {string} label
 * @param {string} [detail]
 */
function check(cond, label, detail) {
  if (cond) {
    passed++;
    console.log(`  ✅ [PASS] ${label}`);
  } else {
    failed++;
    console.log(`  ❌ [FAIL] ${label}${detail ? `\n         ${detail}` : ''}`);
  }
}

/** @param {string} name */
function section(name) {
  console.log(`\n🔹 ${name}`);
}

/** Lit les dossiers de gabarits présents sur disque (hors dossiers techniques _*). */
function diskGabaritIds() {
  const dir = path.join(ROOT, 'gabarits');
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter(
      e =>
        e.isDirectory() &&
        !e.name.startsWith('_') &&
        fs.existsSync(path.join(dir, e.name, 'gabarit.json'))
    )
    .map(e => e.name)
    .sort();
}

/** Catalogue minimal fidèle au registre pour les tests unitaires Node. */
function buildTestCatalog() {
  const gabaritIds = diskGabaritIds();
  return {
    gabarits: gabaritIds.map(id =>
      JSON.parse(fs.readFileSync(path.join(ROOT, 'gabarits', id, 'gabarit.json'), 'utf8'))
    ),
    templates: REGISTRY.templates.map(t => ({
      id: t.id,
      family: t.family,
      name: t.name,
      description: t.description,
      isCard: t.family === '00-kpi-card',
      isTable: t.family === '09-tableaux-dataviz'
    }))
  };
}

/** Extrait et parse un bloc <script id="..."> JSON d'une page HTML. */
function extractJsonScript(html, id) {
  const re = new RegExp(`<script\\b[^>]*\\bid=["']${id}["'][^>]*>([\\s\\S]*?)<\\/script>`, 'i');
  const m = re.exec(html);
  if (!m) return null;
  return JSON.parse(m[1].trim());
}

// =================================================================================================
// 1. sheet-parse.js
// =================================================================================================
section('sheet-parse.js : nombres français, TSV, en-têtes/unités et aller-retour 4 modes');

{
  /** @type {Array<[string, number, string]>} */
  const numberCases = [
    ['1 234,5', 1234.5, ''],
    ['12,4 %', 12.4, '%'],
    ['1 200 €', 1200, '€'],
    ['-3,2', -3.2, ''],
    ['(45)', -45, ''],
    ['(1 250,5 €)', -1250.5, '€'],
    ['1\u00A0234,5', 1234.5, ''],
    ['2\u202F500,75\u202F%', 2500.75, '%'],
    ['+8,5 k€', 8.5, 'k€'],
    ['−14,2', -14.2, '']
  ];
  const badNumbers = [];
  for (const [raw, expVal, expUnit] of numberCases) {
    const res = SheetParse.parseNumber(raw);
    if (!res || Math.abs(res.value - expVal) > 1e-9 || res.unit !== expUnit) {
      badNumbers.push(`${JSON.stringify(raw)} -> ${JSON.stringify(res)} (attendu ${expVal} / ${JSON.stringify(expUnit)})`);
    }
  }
  check(
    badNumbers.length === 0,
    `parseNumber analyse ${numberCases.length} formats français/financiers (espaces, NBSP, NNBSP, devises, parenthèses)`,
    badNumbers.join(' ; ')
  );

  const invalidRaw = ['', '   ', 'Bonjour', '1,2,3', '€ 100 %', NaN, Infinity, null, undefined];
  const badInvalid = invalidRaw.filter(v => SheetParse.parseNumber(v) !== null);
  check(
    badInvalid.length === 0,
    'parseNumber rejette les entrées non numériques ou ambiguës',
    `accepté à tort : ${badInvalid.map(v => String(v)).join(', ')}`
  );

  // parseTSV + guillemets + CRLF + toTSV
  const tsvInput = 'Région\t"Ventes ""2026"""\tMarge\r\n"Île-de-\nFrance"\t1 234,5\t12,4 %\r\nNord\t890\t9,8 %';
  const matrix = SheetParse.parseTSV(tsvInput);
  check(
    matrix.length === 3 &&
      matrix[0][1] === 'Ventes "2026"' &&
      matrix[1][0] === 'Île-de-\nFrance' &&
      matrix[2][2] === '9,8 %',
    'parseTSV gère CRLF, guillemets doublés et retours ligne internes',
    JSON.stringify(matrix)
  );

  const hdrBoth = SheetParse.detectHeaders(matrix);
  const hdrNone = SheetParse.detectHeaders([
    ['10', '20'],
    ['30', '40']
  ]);
  const hdrColOnly = SheetParse.detectHeaders([
    ['Nord', '150'],
    ['Sud', '280']
  ]);
  check(
    hdrBoth.headerRow === true &&
      hdrBoth.headerColumn === true &&
      hdrNone.headerRow === false &&
      hdrNone.headerColumn === false &&
      hdrColOnly.headerRow === false &&
      hdrColOnly.headerColumn === true,
    'detectHeaders distingue en-tête ligne+colonne, colonne seule et matrice purement numérique',
    JSON.stringify({ hdrBoth, hdrNone, hdrColOnly })
  );

  check(
    SheetParse.detectUnit(['12,4 %', '9,8 %', '']) === '%' &&
      SheetParse.detectUnit(['1 200 €', '(300 €)']) === '€' &&
      SheetParse.detectUnit(['12 %', '100 €']) === '',
    'detectUnit détecte une unité homogène et renvoie vide sur mélange'
  );

  const exportedTsv = SheetParse.toTSV([
    ['Région', 'Montant'],
    ['Nord\tOuest', 1234.5]
  ]);
  const reparsed = SheetParse.parseTSV(exportedTsv);
  check(
    exportedTsv.includes('1234,5') &&
      reparsed.length === 2 &&
      reparsed[1][0] === 'Nord\tOuest' &&
      reparsed[1][1] === '1234,5',
    'toTSV sérialise avec virgule française et échappe les tabulations (aller-retour exact)',
    exportedTsv
  );

  // Aller-retour mode 'table' (catégoriel Chart.js)
  const catChart = {
    templateId: 'bar-chart-vertical',
    spec: {
      targetTemplateId: 'bar-chart-vertical',
      formattedData: {
        labels: ['Nord', 'Sud', 'Est'],
        datasets: [
          { label: '2025', data: [120, 145.5, 98] },
          { label: '2026', data: [150, 180.25, 112] }
        ]
      }
    }
  };
  const catGrid = SheetParse.chartToGrid(catChart, { id: 'bar-chart-vertical', family: '01-comparaison' });
  catGrid.rows[0][1] = '1 250,5 €';
  const catBack = SheetParse.gridToChart(catChart, catGrid);
  check(
    catGrid.mode === 'table' &&
      catBack.labels.join(',') === 'Nord,Sud,Est' &&
      catBack.datasets.length === 2 &&
      catBack.datasets[0].data[0] === 1250.5 &&
      catBack.datasets[1].data[1] === 180.25,
    'chartToGrid / gridToChart : aller-retour mode table (catégoriel Chart.js)',
    JSON.stringify(catBack)
  );

  // Aller-retour mode 'table' (tableau objet dataviz)
  const tblChart = {
    templateId: 'table-bar-in-cell',
    spec: {
      targetTemplateId: 'table-bar-in-cell',
      formattedData: {
        columns: [
          { key: 'region', label: 'Région', align: 'left' },
          { key: 'ca', label: 'CA', format: 'currency', align: 'right' }
        ],
        rows: [
          { region: 'France', ca: 420 },
          { region: 'Allemagne', ca: 380 }
        ]
      }
    }
  };
  const tblGrid = SheetParse.chartToGrid(tblChart, {
    id: 'table-bar-in-cell',
    family: '09-tableaux-dataviz',
    isTable: true
  });
  tblGrid.rows[1][1] = '510,5 €';
  const tblBack = SheetParse.gridToChart(tblChart, tblGrid);
  check(
    tblGrid.mode === 'table' &&
      tblBack.rows[0].region === 'France' &&
      tblBack.rows[1].ca === 510.5,
    'chartToGrid / gridToChart : aller-retour tableau objet (09-tableaux-dataviz)',
    JSON.stringify(tblBack)
  );

  // Aller-retour mode 'xy' (bulles multi-séries avec libellé et taille z)
  const xyChart = {
    templateId: 'bubble-chart',
    spec: {
      targetTemplateId: 'bubble-chart',
      formattedData: {
        datasets: [
          { label: 'Europe', data: [{ label: 'Paris', x: 10.5, y: 24, z: 80 }] },
          { label: 'Asie', data: [{ label: 'Tokyo', x: 18, y: 31.2, z: 120 }] }
        ]
      }
    }
  };
  const xyGrid = SheetParse.chartToGrid(xyChart, { id: 'bubble-chart', family: '04-correlation-relation' });
  const xyBack = SheetParse.gridToChart(xyChart, xyGrid);
  check(
    xyGrid.mode === 'xy' &&
      xyBack.datasets.length === 2 &&
      xyBack.datasets[0].label === 'Europe' &&
      xyBack.datasets[0].data[0].x === 10.5 &&
      xyBack.datasets[0].data[0].z === 80 &&
      xyBack.datasets[1].data[0].label === 'Tokyo' &&
      xyBack.datasets[1].data[0].y === 31.2,
    'chartToGrid / gridToChart : aller-retour mode xy (bulles multi-séries)',
    JSON.stringify(xyBack)
  );

  // Aller-retour mode 'kpi'
  const kpiChart = {
    templateId: 'kpi-standard',
    spec: {
      targetTemplateId: 'kpi-standard',
      formattedData: { title: 'ARR', value: 42.8, unit: 'M€', delta: 18.5, target: 40 }
    }
  };
  const kpiGrid = SheetParse.chartToGrid(kpiChart, {
    id: 'kpi-standard',
    family: '00-kpi-card',
    isCard: true
  });
  kpiGrid.kpi.value = '48,6';
  kpiGrid.kpi.delta = '-2,4 %';
  const kpiBack = SheetParse.gridToChart(kpiChart, kpiGrid);
  check(
    kpiGrid.mode === 'kpi' && kpiBack.value === 48.6 && kpiBack.delta === -2.4 && kpiBack.target === 40,
    'chartToGrid / gridToChart : aller-retour mode kpi (nombres français convertis)',
    JSON.stringify(kpiBack)
  );

  // Aller-retour mode 'json' (sankey-diagram)
  const sankeyChart = {
    templateId: 'sankey-diagram',
    spec: {
      targetTemplateId: 'sankey-diagram',
      formattedData: {
        flows: [
          { from: 'Source A', to: 'Cible B', flow: 42 },
          { from: 'Source A', to: 'Cible C', flow: 18 }
        ]
      }
    }
  };
  const jsonGrid = SheetParse.chartToGrid(sankeyChart, {
    id: 'sankey-diagram',
    family: '06-flux-processus'
  });
  const jsonBack = SheetParse.gridToChart(sankeyChart, jsonGrid);
  check(
    jsonGrid.mode === 'json' &&
      Array.isArray(jsonBack.flows) &&
      jsonBack.flows.length === 2 &&
      jsonBack.flows[0].flow === 42,
    'chartToGrid / gridToChart : aller-retour mode json (sankey-diagram)',
    JSON.stringify(jsonBack)
  );
}

// =================================================================================================
// 2. deck-model.js
// =================================================================================================
section('deck-model.js : gabarits, conversion, parité WCAG/densité, Undo/Redo, fragments');

{
  const catalog = buildTestCatalog();
  const gabarits = diskGabaritIds();

  // Création de tous les gabarits Kit présents sur disque
  const badCreated = [];
  for (const g of gabarits) {
    const s = DeckModel.createDefaultSlide(g, null, catalog);
    const isStruct = DeckModel.STRUCTURE_GABARITS.has(g);
    if (!s || s.gabarit !== g || s.structure !== isStruct || typeof s.id !== 'string' || !s.title) {
      badCreated.push(`${g} (champs de base invalides)`);
      continue;
    }
    if (!isStruct && (!Array.isArray(s.charts) || s.charts.length === 0)) {
      badCreated.push(`${g} (aucun graphique créé)`);
    }
    if (isStruct && Array.isArray(s.charts) && s.charts.length > 0) {
      badCreated.push(`${g} (structure ne doit pas avoir de charts)`);
    }
  }
  check(
    badCreated.length === 0 && gabarits.length >= 12,
    `createDefaultSlide crée des slides valides pour les ${gabarits.length} gabarits sur disque`,
    badCreated.join(' ; ')
  );

  // Changement de gabarit conserve titre, sous-titre, commentaire et notes
  const original = DeckModel.createDefaultSlide('graphique-commentaire', 'bar-chart-vertical', catalog);
  original.title = 'Le chiffre d’affaires grimpe de 18 % au T4';
  original.subtitle = 'En millions d’euros, périmètre Europe';
  original.comment = 'La croissance est tirée par le segment entreprise.';
  original.notes = 'Insister sur la résilience des renouvellements.';

  const toCompare = DeckModel.convertSlideGabarit(original, 'comparaison', catalog);
  const toKpiGraph = DeckModel.convertSlideGabarit(toCompare, 'kpi-graphique', catalog);
  const backToComment = DeckModel.convertSlideGabarit(toKpiGraph, 'graphique-commentaire', catalog);
  const toResume = DeckModel.convertSlideGabarit(original, 'resume', catalog);

  check(
    toCompare.gabarit === 'comparaison' &&
      toCompare.charts.length === 2 &&
      toCompare.title === original.title &&
      toCompare.subtitle === original.subtitle &&
      toCompare.comment === original.comment &&
      toCompare.notes === original.notes &&
      toKpiGraph.charts.length === 2 &&
      toKpiGraph.charts[0].templateId.startsWith('kpi-') &&
      backToComment.title === original.title &&
      backToComment.comment === original.comment &&
      backToComment.notes === original.notes &&
      toResume.structure === true &&
      toResume.charts.length === 0 &&
      toResume.title === original.title &&
      toResume.notes === original.notes,
    'convertSlideGabarit préserve titre, sous-titre, commentaire et notes à travers les conversions',
    JSON.stringify({
      cmpCharts: toCompare.charts.length,
      kpiCharts: toKpiGraph.charts.map(c => c.templateId),
      resumeCharts: toResume.charts.length
    })
  );

  // Parité exacte de computeStylePalette avec deck-style.js:palette() sur tous les styles
  const stylesMap = deckStyle.loadStyles();
  const sampleBrand = {
    colors: { primary: '#0B3D91', accent: '#F2A900', background: '#FFFFFF', text: '#111827' }
  };
  const paletteMismatches = [];
  const lisibleFails = [];

  for (const [styleId, styleObj] of stylesMap.entries()) {
    const isDark = styleObj.mode === 'sombre';
    const themeName = isDark ? 'nord-cognitive-dark' : 'colorbrewer-accessible';
    const tokens = THEMES[themeName];
    for (const brand of [null, sampleBrand]) {
      if (isDark && brand) continue; // marque claire réservée aux styles clairs
      const expected = deckStyle.palette(styleObj, tokens, brand);
      const actual = DeckModel.computeStylePalette(styleObj, tokens, brand);
      const keys = new Set([...Object.keys(expected), ...Object.keys(actual)]);
      for (const k of keys) {
        if (String(expected[k] || '').toUpperCase() !== String(actual[k] || '').toUpperCase()) {
          paletteMismatches.push(
            `${styleId}/${brand ? 'marque' : 'nu'}.${k} : model=${actual[k]} vs deck-style=${expected[k]}`
          );
        }
      }
      if (styleId === 'lisible') {
        const checksAAA = [
          ['ink/paper', actual.ink, actual.paper],
          ['ink-soft/paper', actual['ink-soft'], actual.paper],
          ['panel-ink/panel', actual['panel-ink'], actual.panel],
          ['panel-muted/panel', actual['panel-muted'], actual.panel],
          ['proof-muted/bg', actual['proof-muted'], tokens.bg]
        ];
        for (const [pair, fg, bg] of checksAAA) {
          const ratio = getContrastRatio(fg, bg);
          if (ratio < 7) {
            lisibleFails.push(`${brand ? 'marque' : 'nu'} ${pair}=${ratio.toFixed(2)} (< 7)`);
          }
        }
      }
    }
  }
  check(
    paletteMismatches.length === 0,
    `computeStylePalette a une parité exacte avec deck-style.js:palette() sur les ${stylesMap.size} styles`,
    paletteMismatches.slice(0, 6).join(' ; ')
  );
  check(
    lisibleFails.length === 0,
    'computeStylePalette garantit le contraste AAA (>= 7:1) sur le style lisible',
    lisibleFails.join(' ; ')
  );

  // Parité exacte de computeDensity avec deck-style.js:densityOf()
  const densityCases = [
    { gabarit: 'couverture', structure: true, title: 'Bilan 2026' },
    { gabarit: 'couverture', structure: true, title: 'Bilan annuel consolidé et trajectoire produit 2026–2028' },
    { gabarit: 'intercalaire', structure: true, title: 'Une partie très longue qui dépasse largement les soixante caractères pour tester le palier trois' },
    { gabarit: 'sommaire', structure: true, items: ['A', 'B', 'C'] },
    { gabarit: 'sommaire', structure: true, items: ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7'] },
    { gabarit: 'conclusion', structure: true, items: ['Court'], actions: ['Une action volontairement beaucoup plus longue que quatre-vingt-dix caractères pour atteindre le palier trois'] },
    { gabarit: 'graphique', structure: false, title: 'Le CA grimpe de 12 %', subtitle: 'En M€', comment: null },
    {
      gabarit: 'graphique-commentaire',
      structure: false,
      title: 'La croissance du segment entreprise compense le ralentissement observé au premier semestre',
      subtitle: 'Unité : millions d’euros courants, périmètre consolidé Europe et Amérique du Nord',
      comment: 'Texte d’accompagnement développé qui détaille l’effet volume et l’effet prix sur les quatre trimestres consécutifs de l’exercice.'
    }
  ];
  const densityMismatches = [];
  for (let i = 0; i < densityCases.length; i++) {
    const c = densityCases[i];
    const exp = deckStyle.densityOf(c, c.subtitle);
    const act = DeckModel.computeDensity(c, c.subtitle);
    if (exp !== act) {
      densityMismatches.push(`cas#${i} (${c.gabarit}) : model=${act} vs deck-style=${exp}`);
    }
  }
  check(
    densityMismatches.length === 0,
    `computeDensity a une parité exacte avec deck-style.js:densityOf() (${densityCases.length} cas)`,
    densityMismatches.join(' ; ')
  );

  // Pile Undo / Redo >= 100 états
  const initState = {
    version: 1,
    id: 'test-undo',
    edited: false,
    title: 'Initial',
    theme: 'colorbrewer-accessible',
    style: 'editorial',
    slides: [DeckModel.createDefaultSlide('couverture', null, catalog)]
  };
  const store = DeckModel.createStore(initState, catalog, { activeStyleId: 'editorial', styles: {} });
  const TOTAL_EDITS = 120;
  for (let i = 1; i <= TOTAL_EDITS; i++) {
    store.commit(draft => {
      draft.slides[0].title = `Étape ${i}`;
    }, `edit-${i}`);
  }
  check(
    store.getSlide(0).title === `Étape ${TOTAL_EDITS}` && store.canUndo() && !store.canRedo() && store.isDirty(),
    `createStore enregistre ${TOTAL_EDITS} états consécutifs et marque dirty=true`
  );

  let undoneCount = 0;
  for (let i = 0; i < 105; i++) {
    if (store.undo()) undoneCount++;
  }
  const titleAfter105Undo = store.getSlide(0).title;
  let redoneCount = 0;
  for (let i = 0; i < 105; i++) {
    if (store.redo()) redoneCount++;
  }
  const titleAfter105Redo = store.getSlide(0).title;
  store.markSaved();
  check(
    undoneCount === 105 &&
      titleAfter105Undo === `Étape ${TOTAL_EDITS - 105}` &&
      redoneCount === 105 &&
      titleAfter105Redo === `Étape ${TOTAL_EDITS}` &&
      !store.isDirty(),
    'Pile Undo/Redo >= 100 états : 105 annulations puis 105 rétablissements exacts + markSaved()',
    `undone=${undoneCount} (${titleAfter105Undo}), redone=${redoneCount} (${titleAfter105Redo})`
  );

  // findLostNumbers
  const oldSlide = {
    title: 'Le chiffre d’affaires atteint 1 250 k€ (+14,5 %)',
    comment: 'Marge nette à 28 % sur la période.',
    charts: [
      {
        templateId: 'bar-chart-vertical',
        spec: { formattedData: { labels: ['A', 'B'], datasets: [{ data: [420, 830] }] } }
      }
    ]
  };
  const newSlide = {
    title: 'Le chiffre d’affaires atteint 1 250 k€',
    comment: 'Résultat en hausse.',
    charts: [
      {
        templateId: 'bar-chart-vertical',
        spec: { formattedData: { labels: ['A', 'B'], datasets: [{ data: [420, 900] }] } }
      }
    ]
  };
  const otherSlides = [{ title: 'La marge nette reste à 28 %' }];
  const lost = DeckModel.findLostNumbers(oldSlide, [newSlide], otherSlides);
  check(
    lost.some(n => n.includes('14,5')) &&
      lost.includes('830') &&
      !lost.some(n => n.replace(/\s/g, '') === '1250') &&
      !lost.some(n => n.includes('28')),
    'findLostNumbers repère les chiffres disparus (14,5 %, 830) sans faux positif sur ceux conservés ailleurs (1 250, 28 %)',
    `lost=${JSON.stringify(lost)}`
  );

  // parsePastedJson (clôtures ```json, prose autour, multi-blocs)
  const fenced = 'Voici la diapositive mise à jour :\n```json\n{"format":"kit-charts-slides","version":1,"slides":[{"gabarit":"resume","title":"Synthèse","items":["Point 1"]}]}\n```\nBonne relecture !';
  const pFenced = DeckModel.parsePastedJson(fenced);
  const multiProse =
    'Slide 1 : {"gabarit":"resume","title":"Bloc 1","items":["A"]} puis Slide 2 : {"gabarit":"conclusion","title":"Bloc 2","actions":["Agir"]}';
  const pMulti = DeckModel.parsePastedJson(multiProse);
  const pBad = DeckModel.parsePastedJson('Ceci ne contient aucun JSON.');
  check(
    pFenced.ok === true &&
      pFenced.data.format === 'kit-charts-slides' &&
      pMulti.ok === true &&
      pMulti.data.format === 'kit-charts-slides' &&
      pMulti.data.slides.length === 2 &&
      pBad.ok === false,
    'parsePastedJson extrait les blocs ```json, la prose autour et fusionne plusieurs blocs JSON',
    JSON.stringify({ fencedOk: pFenced.ok, multiLen: pMulti.data && pMulti.data.slides && pMulti.data.slides.length, badOk: pBad.ok })
  );

  // validateFragment : kit-charts-slides, dataviz-spec.json (chart / kpi / table), kit-charts-deck, rejet invalide
  const vSlides = DeckModel.validateFragment(pFenced.data, catalog);
  const vSpecChart = DeckModel.validateFragment(
    {
      targetTemplateId: 'line-chart',
      layout: { title: 'La rétention atteint 94 %' },
      formattedData: { labels: ['T1', 'T2'], datasets: [{ label: 'Rétention', data: [91, 94] }] }
    },
    catalog
  );
  const vSpecKpi = DeckModel.validateFragment(
    { targetTemplateId: 'kpi-standard', formattedData: { title: 'NPS', value: 64 } },
    catalog
  );
  const vSpecTable = DeckModel.validateFragment(
    { targetTemplateId: 'table-bar-in-cell', formattedData: { columns: [], rows: [] } },
    catalog
  );
  const vDeck = DeckModel.validateFragment(
    {
      format: 'kit-charts-deck',
      title: 'Deck complet',
      theme: 'colorbrewer-accessible',
      style: 'editorial',
      slides: [{ gabarit: 'couverture', title: 'Deck complet' }]
    },
    catalog
  );
  const vInvalidGabarit = DeckModel.validateFragment(
    { format: 'kit-charts-slides', slides: [{ gabarit: 'gabarit-inexistant', title: 'Test' }] },
    catalog
  );
  const vInvalidTpl = DeckModel.validateFragment(
    { targetTemplateId: 'template-inexistant', formattedData: {} },
    catalog
  );
  check(
    vSlides.valid === true &&
      vSlides.kind === 'slides' &&
      vSpecChart.valid === true &&
      vSpecChart.kind === 'spec' &&
      vSpecChart.slides[0].gabarit === 'graphique' &&
      vSpecKpi.valid === true &&
      vSpecKpi.slides[0].gabarit === 'chiffre-cle' &&
      vSpecTable.valid === true &&
      vSpecTable.slides[0].gabarit === 'tableau' &&
      vDeck.valid === true &&
      vDeck.kind === 'deck' &&
      vInvalidGabarit.valid === false &&
      vInvalidTpl.valid === false,
    'validateFragment reconnaît kit-charts-slides, dataviz-spec.json (graphique/KPI/tableau), kit-charts-deck et rejette les IDs inconnus',
    JSON.stringify({
      slides: vSlides.valid,
      specChart: vSpecChart.slides[0] && vSpecChart.slides[0].gabarit,
      specKpi: vSpecKpi.slides[0] && vSpecKpi.slides[0].gabarit,
      specTable: vSpecTable.slides[0] && vSpecTable.slides[0].gabarit,
      deck: vDeck.valid,
      badGab: vInvalidGabarit.valid,
      badTpl: vInvalidTpl.valid
    })
  );
}

// =================================================================================================
// 3. editor-checks.js (contrôles cognitifs en direct)
// =================================================================================================
section('editor-checks.js : détection des alertes cognitives en direct');

{
  const catalog = buildTestCatalog();
  const noisyDeck = {
    slides: [
      { gabarit: 'couverture', structure: true, title: 'Présentation' },
      {
        gabarit: 'graphique-commentaire',
        structure: false,
        title: 'Chiffre d’affaires 2026', // TITLE_IS_TOPIC
        comment: Array(35).fill('mot').join(' '), // > 30 mots
        charts: [
          {
            templateId: 'bar-chart-vertical',
            spec: {
              targetTemplateId: 'bar-chart-vertical',
              formattedData: {
                labels: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], // N=8 > 7
                datasets: [{ label: 'S1', data: [1, 2, 3, 4, 5, 6, 7, 8] }]
              }
            }
          }
        ]
      },
      {
        gabarit: 'graphique',
        structure: false,
        title: 'Ce titre volontairement très long dépasse nettement la limite recommandée de quatre-vingt-dix caractères sur la diapositive',
        charts: [{ templateId: 'line-chart', spec: { targetTemplateId: 'line-chart', formattedData: { labels: ['T1'], datasets: [{ data: [1] }] } } }]
      }
    ]
  };
  const issues = EditorChecks.auditDeck(noisyDeck, null, catalog);
  const rules = new Set(issues.map(i => i.ruleId));
  check(
    rules.has('TITLE_IS_TOPIC') &&
      rules.has('DECK_COMMENT_WORDS') &&
      rules.has('COGNITIVE_BAR_VERTICAL_LIMIT') &&
      rules.has('DECK_TITLE_LENGTH'),
    'auditDeck signale TITLE_IS_TOPIC, DECK_COMMENT_WORDS, COGNITIVE_BAR_VERTICAL_LIMIT et DECK_TITLE_LENGTH',
    `règles trouvées : ${[...rules].join(', ')}`
  );
}

// =================================================================================================
// 4. deck-storage.js (buildHtml immunisé contre </script> et $&)
// =================================================================================================
section('deck-storage.js : buildHtml résiste à </script><img src=x> et $&');

{
  const hostHtml = [
    '<!DOCTYPE html>',
    '<html lang="fr" data-kc-standalone="true">',
    '<head><meta charset="utf-8"><title>Ancien — kit-charts</title></head>',
    '<body>',
    '  <script id="kc-deck-state" type="application/json">{"version":1,"id":"d1","edited":false,"title":"Ancien","slides":[]}</script>',
    '  <script>window.__canary = "OK";</script>',
    '</body>',
    '</html>'
  ].join('\n');

  const hostileTitle = 'Bilan </script><img src=x onerror=alert(1)> $& $1 $` $\' 2026';
  const nextState = {
    version: 1,
    id: 'd1',
    edited: false,
    title: hostileTitle,
    slides: [{ id: 's1', gabarit: 'couverture', title: hostileTitle }]
  };

  const built = DeckStorage.buildHtml(hostHtml, nextState);
  const scriptCloseMatches = built.match(/<\/script>/gi) || [];
  const extracted = extractJsonScript(built, 'kc-deck-state');
  const titleMatch = /<title>([\s\S]*?)<\/title>/i.exec(built);

  check(
    scriptCloseMatches.length === 2 &&
      built.includes('window.__canary = "OK"') &&
      extracted !== null &&
      extracted.edited === true &&
      extracted.title === hostileTitle &&
      extracted.slides[0].title === hostileTitle &&
      Boolean(titleMatch) &&
      !titleMatch[1].includes('<img'),
    'buildHtml échappe </script><img src=x> et préserve $&/$1/$` sans casser le HTML ni le bloc #kc-deck-state',
    `closeCount=${scriptCloseMatches.length}, extractedTitle=${extracted && extracted.title}`
  );
}

async function runAsyncChecks() {
  const hostHtml = [
    '<!DOCTYPE html>',
    '<html lang="fr" data-kc-standalone="true">',
    '<head><meta charset="utf-8"><title>Ancien — kit-charts</title></head>',
    '<body>',
    '  <script id="kc-deck-state" type="application/json">{"version":1,"id":"d1","edited":false,"title":"Ancien","slides":[]}</script>',
    '</body>',
    '</html>'
  ].join('\n');
  const hostile = 'Bilan </script><img src=x onerror=alert(1)> $& $1 2026';
  const built = DeckStorage.buildHtml(hostHtml, {
    version: 1,
    id: 'd1',
    title: hostile,
    slides: [{ id: 's1', gabarit: 'couverture', title: hostile }]
  });
  const opened = await DeckStorage.openFile(built);
  check(
    opened.ok === true &&
      opened.kind === 'html' &&
      Boolean(opened.state) &&
      opened.state.title === hostile &&
      opened.state.edited === true,
    'openFile réextrait intact un diaporama HTML sauvé avec caractères hostiles',
    JSON.stringify({ ok: opened.ok, error: opened.error })
  );
}

// =================================================================================================
// 5. Catalogue embarqué dans un diaporama compilé (--offline)
// =================================================================================================
section('Catalogue embarqué dans un diaporama compilé (12 gabarits, 73 templates, 6 styles WOFF2)');

{
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kc-editor-node-'));
  try {
    const fixture = path.join(ROOT, 'test/fixtures/deck/complet/deck.json');
    const outDir = path.join(tmpDir, 'deck-complet');
    const res = spawnSync(process.execPath, [CLI, 'deck', fixture, '-o', outDir, '--offline'], {
      cwd: ROOT,
      encoding: 'utf8'
    });
    check(res.status === 0, 'kit-charts deck --offline compile le diaporama de référence (exit 0)', res.stderr || res.stdout);

    const html = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8');
    check(
      /<html\b[^>]*\bdata-kc-standalone="true"/i.test(html),
      '<html> porte data-kc-standalone="true"'
    );

    const activeStyleMatch = /<style\b[^>]*\bid=["']kc-active-style["'][^>]*>([\s\S]*?)<\/style>/i.exec(html);
    const activeStyleBytes = activeStyleMatch ? Buffer.byteLength(activeStyleMatch[1], 'utf8') : -1;
    check(
      Boolean(activeStyleMatch) && activeStyleBytes > 0 && activeStyleBytes <= 300 * 1024,
      `<style id="kc-active-style"> présent et <= 300 Ko (${Math.round(activeStyleBytes / 1024)} Ko)`
    );

    const embeddedState = extractJsonScript(html, 'kc-deck-state');
    check(
      Boolean(embeddedState) &&
        embeddedState.version === 1 &&
        embeddedState.edited === false &&
        Array.isArray(embeddedState.slides) &&
        embeddedState.slides.length >= 10,
      `#kc-deck-state embarqué (version 1, edited=false, ${embeddedState ? embeddedState.slides.length : 0} slides)`
    );

    const embeddedCatalog = extractJsonScript(html, 'kc-deck-catalog');
    const expectedGabarits = diskGabaritIds();
    const gotGabaritIds = embeddedCatalog && Array.isArray(embeddedCatalog.gabarits)
      ? embeddedCatalog.gabarits.map(g => g.id).sort()
      : [];
    const missingGabarits = expectedGabarits.filter(id => !gotGabaritIds.includes(id));
    check(
      missingGabarits.length === 0 && gotGabaritIds.length === expectedGabarits.length,
      `#kc-deck-catalog embarque exactement les ${expectedGabarits.length} gabarits sur disque`,
      missingGabarits.length ? `manquants : ${missingGabarits.join(', ')}` : `reçu ${gotGabaritIds.length}`
    );

    const expectedTemplateIds = REGISTRY.templates.map(t => t.id);
    const gotTemplates = embeddedCatalog && Array.isArray(embeddedCatalog.templates) ? embeddedCatalog.templates : [];
    const gotTemplateIds = new Set(gotTemplates.map(t => t.id));
    const missingTemplates = expectedTemplateIds.filter(id => !gotTemplateIds.has(id));
    const missingHtmlFrag = gotTemplates
      .filter(t => typeof t.htmlTemplate !== 'string' || !t.htmlTemplate.trim())
      .map(t => t.id);
    check(
      gotTemplates.length === REGISTRY.templates.length &&
        missingTemplates.length === 0 &&
        missingHtmlFrag.length === 0,
      `#kc-deck-catalog embarque les ${REGISTRY.templates.length} templates du registre avec leur fragment HTML`,
      missingTemplates.length
        ? `manquants : ${missingTemplates.join(', ')}`
        : missingHtmlFrag.length
          ? `sans htmlTemplate : ${missingHtmlFrag.join(', ')}`
          : `reçu ${gotTemplates.length}`
    );

    const embeddedStyles = extractJsonScript(html, 'kc-styles-catalog');
    const expectedStyleIds = deckStyle.styleIds();
    const styleMap = embeddedStyles && embeddedStyles.styles ? embeddedStyles.styles : {};
    const badStyles = [];
    for (const sid of expectedStyleIds) {
      const s = styleMap[sid];
      if (!s || typeof s.css !== 'string' || !s.css.trim()) {
        badStyles.push(`${sid} (css manquant)`);
        continue;
      }
      if (!Array.isArray(s.fontFaces) || s.fontFaces.length === 0) {
        badStyles.push(`${sid} (fontFaces vide)`);
        continue;
      }
      const badFont = s.fontFaces.find(
        f => !f || typeof f.dataUri !== 'string' || !f.dataUri.startsWith('data:font/woff2;base64,')
      );
      if (badFont) badStyles.push(`${sid} (fontFace non WOFF2 base64)`);
    }
    check(
      Object.keys(styleMap).length === expectedStyleIds.length && badStyles.length === 0,
      `#kc-styles-catalog embarque les ${expectedStyleIds.length} styles complets avec polices WOFF2 base64`,
      badStyles.join(' ; ')
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

runAsyncChecks().then(() => {
  console.log(`\n🏁 Éditeur diaporama (Node) : ${passed}/${passed + failed} tests réussis`);
  if (failed > 0) process.exit(1);
});
