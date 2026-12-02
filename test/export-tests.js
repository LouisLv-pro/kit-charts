#!/usr/bin/env node
/**
 * @file test/export-tests.js
 * @description Export PNG, SVG et PDF dans Chrome headless. Les pages sont compilées hors ligne
 * (--offline) : aucun réseau requis. Sans Chrome : exit 2 (comme kit-charts check).
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SCRIPTS = path.join(ROOT, '.agents/skills/kit-charts/scripts');
const { compileChart } = require(path.join(SCRIPTS, 'compile-chart.js'));
const { compileDeck } = require(path.join(SCRIPTS, 'deck.js'));
const { exportPage, exportPages } = require(path.join(SCRIPTS, 'export-chart.js'));
const { findChrome } = require(path.join(SCRIPTS, 'render-check.js'));
const { VENDOR, readVendor } = require(path.join(SCRIPTS, 'vendor-pins.js'));

let passed = 0;
let failed = 0;
function check(cond, label) {
  if (cond) {
    passed++;
    console.log(`  ✅ [PASS] ${label}`);
  } else {
    failed++;
    console.log(`  ❌ [FAIL] ${label}`);
  }
}

const bar = {
  targetTemplateId: 'bar-chart-horizontal',
  layout: { title: 'Lyon dépasse Paris', subtitle: 'CA 2026, en k€' },
  colorStrategy: { metricPolarity: 'HIGHER_IS_BETTER' },
  formattedData: {
    labels: ['Lyon', 'Paris', 'Lille'],
    datasets: [{ label: 'CA (k€)', data: [140, 120, 80] }]
  }
};
const line = {
  targetTemplateId: 'line-chart',
  layout: { title: 'Le CA progresse chaque trimestre', subtitle: 'CA, en k€' },
  colorStrategy: { metricPolarity: 'HIGHER_IS_BETTER' },
  formattedData: {
    labels: ['T1', 'T2', 'T3', 'T4'],
    datasets: [{ label: 'CA (k€)', data: [80, 95, 105, 120] }]
  }
};

async function main() {
  const chrome = findChrome();
  if (!chrome) {
    console.error("Chrome introuvable : tests d'export ignorés (CHROME_PATH).");
    process.exit(2);
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kc-export-test-'));
  try {
    console.log("\n🔹 Export d'une page à plusieurs graphiques (hors ligne)");
    const page = compileChart(
      { layout: { title: 'Bilan', columns: 2 }, charts: [bar, line] },
      { offline: true, output: path.join(tmp, 'bilan/index.html') }
    );
    const maxWidth = Number(page.html.match(/max-width: (\d+)px/)[1]);
    const r = await exportPage(page.outputPath, {
      formats: ['png', 'svg', 'pdf'],
      chrome,
      scale: 2
    });
    const file = f => (r.files.find(x => x.format === f) || {}).file;
    check(
      r.status === 'ok' && r.files.length === 3 && r.errors.length === 0,
      `Trois formats exportés, rendu ok (statut ${r.status}${r.errors.length ? ', ' + r.errors.map(e => e.message).join(' ; ') : ''})`
    );

    const png = file('png') ? fs.readFileSync(file('png')) : Buffer.alloc(0);
    const pngWidth = png.length > 24 ? png.readUInt32BE(16) : 0;
    check(
      png.slice(1, 4).toString() === 'PNG' && pngWidth === (maxWidth + 48) * 2,
      `PNG à densité 2 : largeur ${pngWidth} = (${maxWidth} + 48) × 2`
    );

    const svg = file('svg') ? fs.readFileSync(file('svg'), 'utf8') : '';
    check(
      /<svg[^>]*viewBox=/.test(svg) && (svg.match(/<path/g) || []).length > 10 && !/<image/.test(svg),
      `SVG vectoriel : chemins dessinés, aucune image incluse (${(svg.match(/<path/g) || []).length} chemins)`
    );
    check(
      ['Lyon dépasse Paris', 'Le CA progresse chaque trimestre', 'Lyon', 'T4'].every(t =>
        svg.includes(`>${t}<`)
      ),
      "SVG : titres HTML et libellés d'axes en texte"
    );
    // La ligne passe par Path2D : sans relecture des commandes, elle disparaît du SVG. Elle est
    // droite entre deux points (tension 0 : pas d'interpolation inventée), soit 3 segments « L »
    // pour 4 trimestres. Les barres sont remplies et la grille n'a qu'un segment par trait.
    const lines = (
      svg.match(/<path fill="none" stroke="#[0-9A-Fa-f]{6}"[^>]* d="[^"]*( L [^"]*){3}"/g) || []
    ).length;
    check(
      lines >= 1 && !/ C /.test(svg),
      `SVG : la ligne du line-chart (Path2D, 3 segments droits, aucune courbe de Bézier) est tracée (${lines})`
    );

    const pdf = file('pdf') ? fs.readFileSync(file('pdf')) : Buffer.alloc(0);
    const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
    check(pdf.slice(0, 5).toString() === '%PDF-' && pages === 1, `PDF d'une seule page (${pages})`);

    console.log("\n🔹 Refus d'exporter un rendu en échec");
    const broken = compileChart(bar, { offline: true }).html.replace(
      readVendor(VENDOR['chart.js']).replace(/<\/script/gi, '<\\/script'),
      ''
    );
    const brokenFile = path.join(tmp, 'casse/index.html');
    fs.mkdirSync(path.dirname(brokenFile), { recursive: true });
    fs.writeFileSync(brokenFile, broken);
    const b = await exportPage(brokenFile, { formats: ['png'], chrome });
    check(
      b.status !== 'ok' && b.files.length === 0 && !fs.existsSync(path.join(tmp, 'casse/index.png')),
      `Page sans Chart.js : statut ${b.status}, rien exporté (${b.reason})`
    );

    console.log('\n🔹 Export sur chemin contenant espaces et « # » (pathToFileURL)');
    const specialOut = path.join(tmp, 'rapport 2026 #1/index.html');
    const specialPage = compileChart(bar, { offline: true, output: specialOut });
    const sp = await exportPage(specialPage.outputPath, { formats: ['png'], chrome, scale: 1 });
    const spPng = (sp.files.find(x => x.format === 'png') || {}).file;
    const spBuf = spPng && fs.existsSync(spPng) ? fs.readFileSync(spPng) : Buffer.alloc(0);
    check(
      sp.status === 'ok' && spBuf.slice(1, 4).toString() === 'PNG',
      `Page dans « rapport 2026 #1 » exportée sans erreur (${sp.status}${sp.reason ? ' : ' + sp.reason : ''})`
    );

    console.log("\n🔹 Export d'un diaporama (deck 16:9, sans .kit-charts-standalone-container)");
    const deckSrc = path.join(ROOT, 'test/fixtures/deck/complet/deck.json');
    const deckBytes = fs.readFileSync(deckSrc);
    const deckObj = JSON.parse(deckBytes.toString('utf8'));
    const deckDir = path.join(tmp, 'deck-complet');
    const compiledDeck = await compileDeck(deckObj, deckBytes, {
      deckPath: deckSrc,
      outDir: deckDir,
      offline: true,
      check: false
    });
    const slideCount = compiledDeck.plan.length;
    const dk = await exportPage(compiledDeck.outputPath, {
      formats: ['png', 'svg', 'pdf'],
      chrome,
      scale: 1
    });
    const dkFile = f => (dk.files.find(x => x.format === f) || {}).file;
    const dkPng = dkFile('png') ? fs.readFileSync(dkFile('png')) : Buffer.alloc(0);
    const dkW = dkPng.length > 24 ? dkPng.readUInt32BE(16) : 0;
    const dkH = dkPng.length > 24 ? dkPng.readUInt32BE(20) : 0;
    const dkPdf = dkFile('pdf') ? fs.readFileSync(dkFile('pdf')) : Buffer.alloc(0);
    const dkPages = (dkPdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
    const dkSvg = dkFile('svg') ? fs.readFileSync(dkFile('svg'), 'utf8') : '';
    check(
      dk.status === 'ok' && dk.files.length === 3 && dk.errors.length === 0,
      `Diaporama exporté en PNG, SVG et PDF (statut ${dk.status}${dk.errors.length ? ', ' + dk.errors.map(e => e.message).join(' ; ') : ''})`
    );
    check(
      dkPng.slice(1, 4).toString() === 'PNG' && dkW === 1920 && dkH === 1080,
      `Diaporama PNG 16:9 : ${dkW}×${dkH} px (attendu 1920×1080)`
    );
    check(
      dkPdf.slice(0, 5).toString() === '%PDF-' && dkPages === slideCount,
      `Diaporama PDF multi-pages : ${dkPages} page(s) (attendu ${slideCount})`
    );
    check(
      /<svg[^>]*viewBox="0 0 1920 1080"/.test(dkSvg),
      'Diaporama SVG : viewBox 1920×1080 valide'
    );

    console.log('\n🔹 Export en lot (exportPages, une seule instance Chrome)');
    const batch1 = compileChart(bar, { offline: true, output: path.join(tmp, 'lot-1/index.html') });
    const batch2 = compileChart(line, { offline: true, output: path.join(tmp, 'lot-2/index.html') });
    const batchReports = await exportPages([batch1.outputPath, batch2.outputPath], {
      formats: ['png'],
      chrome,
      scale: 1
    });
    check(
      batchReports.length === 2 &&
        batchReports.every(x => x.status === 'ok' && x.files.length === 1 && fs.existsSync(x.files[0].file)),
      `2 pages exportées en lot via 1 instance Chrome (${batchReports.map(x => x.status).join(', ')})`
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  console.log(`\n🏁 Export : ${passed}/${passed + failed} tests réussis`);
  process.exit(failed ? 1 : 0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
