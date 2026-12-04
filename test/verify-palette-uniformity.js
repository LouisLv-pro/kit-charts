#!/usr/bin/env node
/**
 * @file test/verify-palette-uniformity.js
 * @description Audit mathématique des thèmes cognitifs de kit-charts :
 *   - Contraste WCAG 2.2 (luminance relative sRGB)
 *   - Conversion sRGB -> CIE L*a*b* (illuminant D65)
 *   - Distance perceptuelle CIEDE2000 (Sharma, Wu & Dalal 2005, kL=kC=kH=1)
 *   - Simulation daltonisme (matrices de Machado, Oliveira & Fernandes 2009)
 *   - Monotonie stricte de L* sur les rampes séquentielles
 *
 * Usage :
 *   node test/verify-palette-uniformity.js
 */

'use strict';

const { THEMES, THEME_NAMES } = require('../themes/theme-tokens.js');

// Matrices de simulation de dichromatie (sévérité 1.0, RGB linéaire) — Machado et al. (2009)
const MACHADO_MATRICES = {
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998]
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881]
  ],
  tritanopia: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039]
  ]
};

// Thèmes audités avec seuils stricts AAA + CIEDE2000 + CVD (Lot 3)
const STRICT_THEMES = new Set(['obsidian-okabe-dark', 'editorial-warm-paper']);

function parseHex(hex) {
  if (typeof hex !== 'string') {
    throw new Error(`Couleur hexadécimale invalide : ${String(hex)}`);
  }
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    throw new Error(`Format hexadécimal #RRGGBB attendu, reçu : ${hex}`);
  }
  return [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255
  ];
}

function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function relativeLuminance(hex) {
  const [r, g, b] = parseHex(hex).map(srgbToLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hex1, hex2) {
  const l1 = relativeLuminance(hex1);
  const l2 = relativeLuminance(hex2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function simulateCvdLinear(linearRgb, deficiency) {
  const m = MACHADO_MATRICES[deficiency];
  if (!m) {
    throw new Error(`Type CVD inconnu : ${deficiency}`);
  }
  const [r, g, b] = linearRgb;
  return [
    clamp01(m[0][0] * r + m[0][1] * g + m[0][2] * b),
    clamp01(m[1][0] * r + m[1][1] * g + m[1][2] * b),
    clamp01(m[2][0] * r + m[2][1] * g + m[2][2] * b)
  ];
}

function linearRgbToLab(r, g, b) {
  // Matrice sRGB -> XYZ (D65) et normalisation sur le blanc de référence D65
  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
  const y = (0.2126729 * r + 0.7151522 * g + 0.072175 * b) / 1.0;
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883;
  const epsilon = 216 / 24389;
  const kappa = 24389 / 27;
  const f = (t) => (t > epsilon ? Math.cbrt(t) : (kappa * t + 16) / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function hexToLab(hex, deficiency = null) {
  let lin = parseHex(hex).map(srgbToLinear);
  if (deficiency) {
    lin = simulateCvdLinear(lin, deficiency);
  }
  return linearRgbToLab(lin[0], lin[1], lin[2]);
}

/**
 * Formule CIEDE2000 (Sharma, Wu & Dalal 2005, kL = kC = kH = 1).
 * @param {[number, number, number]} lab1
 * @param {[number, number, number]} lab2
 * @returns {number}
 */
function ciede2000(lab1, lab2) {
  const [L1, a1, b1] = lab1;
  const [L2, a2, b2] = lab2;
  const RAD = Math.PI / 180;
  const DEG = 180 / Math.PI;
  const POW25_7 = Math.pow(25, 7);

  const C1 = Math.hypot(a1, b1);
  const C2 = Math.hypot(a2, b2);
  const Cbar = (C1 + C2) / 2;
  const Cbar7 = Math.pow(Cbar, 7);
  const G = 0.5 * (1 - Math.sqrt(Cbar7 / (Cbar7 + POW25_7)));

  const a1p = (1 + G) * a1;
  const a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1);
  const C2p = Math.hypot(a2p, b2);

  const huePrime = (ap, b) => (ap === 0 && b === 0 ? 0 : (Math.atan2(b, ap) * DEG + 360) % 360);
  const h1p = huePrime(a1p, b1);
  const h2p = huePrime(a2p, b2);

  const dLp = L2 - L1;
  const dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) {
    let diff = h2p - h1p;
    if (diff > 180) diff -= 360;
    else if (diff < -180) diff += 360;
    dhp = diff;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * RAD);

  const Lbarp = (L1 + L2) / 2;
  const Cbarp = (C1p + C2p) / 2;
  let Hbarp = h1p + h2p;
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) <= 180) Hbarp = (h1p + h2p) / 2;
    else if (h1p + h2p < 360) Hbarp = (h1p + h2p + 360) / 2;
    else Hbarp = (h1p + h2p - 360) / 2;
  }

  const T =
    1 -
    0.17 * Math.cos((Hbarp - 30) * RAD) +
    0.24 * Math.cos(2 * Hbarp * RAD) +
    0.32 * Math.cos((3 * Hbarp + 6) * RAD) -
    0.2 * Math.cos((4 * Hbarp - 63) * RAD);

  const dTheta = 30 * Math.exp(-Math.pow((Hbarp - 275) / 25, 2));
  const Cbarp7 = Math.pow(Cbarp, 7);
  const RC = 2 * Math.sqrt(Cbarp7 / (Cbarp7 + POW25_7));
  const L50sq = Math.pow(Lbarp - 50, 2);
  const SL = 1 + (0.015 * L50sq) / Math.sqrt(20 + L50sq);
  const SC = 1 + 0.045 * Cbarp;
  const SH = 1 + 0.015 * Cbarp * T;
  const RT = -Math.sin(2 * dTheta * RAD) * RC;

  const tL = dLp / SL;
  const tC = dCp / SC;
  const tH = dHp / SH;
  return Math.sqrt(tL * tL + tC * tC + tH * tH + RT * tC * tH);
}

function pairwiseStats(colors, deficiency = null) {
  const labs = colors.map((c) => hexToLab(c, deficiency));
  let min = Infinity;
  let minPair = '';
  let sum = 0;
  let count = 0;
  for (let i = 0; i < labs.length; i++) {
    for (let j = i + 1; j < labs.length; j++) {
      const d = ciede2000(labs[i], labs[j]);
      if (d < min) {
        min = d;
        minPair = `${i}-${j}`;
      }
      sum += d;
      count++;
    }
  }
  return { min, avg: count > 0 ? sum / count : 0, minPair };
}

function sequentialStats(sequential) {
  const labs = sequential.map((c) => hexToLab(c));
  let min = Infinity;
  let sum = 0;
  let strictlyIncreasing = labs.length >= 2;
  let strictlyDecreasing = labs.length >= 2;
  for (let i = 0; i < labs.length - 1; i++) {
    const d = ciede2000(labs[i], labs[i + 1]);
    if (d < min) min = d;
    sum += d;
    if (labs[i + 1][0] <= labs[i][0]) strictlyIncreasing = false;
    if (labs[i + 1][0] >= labs[i][0]) strictlyDecreasing = false;
  }
  const steps = Math.max(1, labs.length - 1);
  return {
    min,
    avg: sum / steps,
    monotone: strictlyIncreasing || strictlyDecreasing,
    direction: strictlyIncreasing ? 'asc' : strictlyDecreasing ? 'desc' : 'non-monotone',
    lStart: labs[0][0],
    lEnd: labs[labs.length - 1][0]
  };
}

/**
 * Vérifie la justesse numérique du moteur CIEDE2000 sur des paires publiées
 * (Sharma, Wu & Dalal 2005, Table 1) pour empêcher toute régression silencieuse.
 */
function verifyCiede2000Reference() {
  const fixtures = [
    {
      name: 'Sharma2005-P1',
      a: [50.0, 2.6772, -79.7751],
      b: [50.0, 0.0, -82.7485],
      expected: 2.0425
    },
    {
      name: 'Sharma2005-P2',
      a: [50.0, 3.1571, -77.2803],
      b: [50.0, 0.0, -82.7485],
      expected: 2.8615
    },
    {
      name: 'Sharma2005-P17 (discontinuité teinte 0/360)',
      a: [50.0, 2.5, 0.0],
      b: [73.0, 25.0, -18.0],
      expected: 27.1492
    }
  ];
  const errors = [];
  for (const f of fixtures) {
    const got = ciede2000(f.a, f.b);
    if (Math.abs(got - f.expected) > 0.001) {
      errors.push(`${f.name} : attendu ${f.expected}, obtenu ${got.toFixed(4)}`);
    }
  }
  return errors;
}

function auditTheme(name, theme) {
  const failures = [];
  const bg = theme.bg;
  const strict = STRICT_THEMES.has(name);

  const tp = contrastRatio(theme.textPrimary, bg);
  const ts = contrastRatio(theme.textSecondary, bg);
  const tm = contrastRatio(theme.textMuted, bg);
  const pos = contrastRatio(theme.semantic.positive, bg);
  const neg = contrastRatio(theme.semantic.negative, bg);

  const tpFloor = strict ? 7.0 : 4.5;
  if (tp < tpFloor) {
    failures.push(
      `textPrimary ${theme.textPrimary} sur ${bg} = ${tp.toFixed(2)}:1 (< ${tpFloor}:1)`
    );
  }
  if (ts < 4.5) {
    failures.push(`textSecondary ${theme.textSecondary} sur ${bg} = ${ts.toFixed(2)}:1 (< 4.5:1)`);
  }
  if (pos < 3.0) {
    failures.push(
      `semantic.positive ${theme.semantic.positive} sur ${bg} = ${pos.toFixed(2)}:1 (< 3.0:1)`
    );
  }
  if (neg < 3.0) {
    failures.push(
      `semantic.negative ${theme.semantic.negative} sur ${bg} = ${neg.toFixed(2)}:1 (< 3.0:1)`
    );
  }

  const seq = sequentialStats(theme.sequential);
  if (!seq.monotone) {
    failures.push(
      `sequential non strictement monotone en L* (${seq.lStart.toFixed(1)} -> ${seq.lEnd.toFixed(1)})`
    );
  }

  const cat8 = pairwiseStats(theme.palette);
  const top5 = theme.palette.slice(0, 5);
  const deut5 = pairwiseStats(top5, 'deuteranopia');
  const prot5 = pairwiseStats(top5, 'protanopia');
  const trit5 = pairwiseStats(top5, 'tritanopia');
  const paletteContrasts = theme.palette.map((c) => contrastRatio(c, bg));
  const minPalContrast = Math.min(...paletteContrasts);

  if (strict) {
    for (const key of ['positive', 'negative', 'warning', 'info', 'neutral']) {
      const hex = theme.semantic && theme.semantic[key];
      const ratio = hex ? contrastRatio(hex, bg) : 0;
      if (ratio < 4.5) {
        failures.push(`semantic.${key} ${hex} sur ${bg} = ${ratio.toFixed(2)}:1 (< 4.5:1)`);
      }
    }
    if (theme.palette.length !== 8) {
      failures.push(`palette doit contenir 8 couleurs (reçu ${theme.palette.length})`);
    }
    if (minPalContrast < 3.5) {
      failures.push(`contraste minimal palette = ${minPalContrast.toFixed(2)}:1 (< 3.5:1)`);
    }
    if (cat8.min < 15) {
      failures.push(
        `Min dE00 catégoriel (8) = ${cat8.min.toFixed(1)} [paire ${cat8.minPair}] (< 15)`
      );
    }
    if (deut5.min < 10) {
      failures.push(
        `Min dE00 deutéranopie (top-5) = ${deut5.min.toFixed(1)} [paire ${deut5.minPair}] (< 10)`
      );
    }
    if (prot5.min < 10) {
      failures.push(
        `Min dE00 protanopie (top-5) = ${prot5.min.toFixed(1)} [paire ${prot5.minPair}] (< 10)`
      );
    }
  }

  return {
    name,
    strict,
    isDark: Boolean(theme.isDark),
    tp,
    ts,
    tm,
    pos,
    neg,
    minPalContrast,
    catMin: cat8.min,
    catAvg: cat8.avg,
    deut5Min: deut5.min,
    prot5Min: prot5.min,
    trit5Min: trit5.min,
    seqMin: seq.min,
    seqAvg: seq.avg,
    seqMonotone: seq.monotone,
    seqLStart: seq.lStart,
    seqLEnd: seq.lEnd,
    failures
  };
}

function auditAllThemes() {
  const results = [];
  const allFailures = [];

  for (const err of verifyCiede2000Reference()) {
    allFailures.push(`[CIEDE2000-ref] ${err}`);
  }

  for (const required of STRICT_THEMES) {
    if (!THEME_NAMES.includes(required)) {
      allFailures.push(`Thème strict attendu absent de THEME_NAMES : ${required}`);
    }
  }

  for (const name of THEME_NAMES) {
    const report = auditTheme(name, THEMES[name]);
    results.push(report);
    for (const f of report.failures) {
      allFailures.push(`[${name}] ${f}`);
    }
  }

  return { results, failures: allFailures };
}

function printSummary(results) {
  const header = [
    'Thème'.padEnd(28),
    'Txt1'.padStart(6),
    'Txt2'.padStart(6),
    'PalMin'.padStart(6),
    'CatMin'.padStart(6),
    'CatAvg'.padStart(6),
    'Deut5'.padStart(6),
    'Prot5'.padStart(6),
    'SeqMin'.padStart(6),
    'SeqAvg'.padStart(6),
    'L*Mono'.padStart(6)
  ].join(' | ');
  const sep = '-'.repeat(header.length);
  console.log(
    '\n🔬 Audit Perceptuel & Accessibilité des Thèmes (WCAG 2.2 · CIEDE2000 · Machado CVD)'
  );
  console.log(sep);
  console.log(header);
  console.log(sep);
  for (const r of results) {
    const tag = r.strict ? '*' : ' ';
    const row = [
      (r.name + tag).padEnd(28),
      r.tp.toFixed(1).padStart(6),
      r.ts.toFixed(1).padStart(6),
      r.minPalContrast.toFixed(2).padStart(6),
      r.catMin.toFixed(1).padStart(6),
      r.catAvg.toFixed(1).padStart(6),
      r.deut5Min.toFixed(1).padStart(6),
      r.prot5Min.toFixed(1).padStart(6),
      r.seqMin.toFixed(1).padStart(6),
      r.seqAvg.toFixed(1).padStart(6),
      (r.seqMonotone ? 'OUI' : 'NON').padStart(6)
    ].join(' | ');
    console.log(row);
  }
  console.log(sep);
  console.log(
    '* Thème soumis aux seuils stricts (AAA >= 7:1, sem >= 4.5:1, pal >= 3.5:1, dE00 >= 15, CVD-5 >= 10)'
  );
}

if (require.main === module) {
  const { results, failures } = auditAllThemes();
  printSummary(results);
  if (failures.length > 0) {
    console.error(`\n❌ ${failures.length} violation(s) détectée(s) :`);
    for (const f of failures) {
      console.error(`   - ${f}`);
    }
    process.exit(1);
  }
  console.log(`\n✅ ${results.length} thèmes conformes (WCAG 2.2, monotonie L*, CIEDE2000 & CVD).`);
}

module.exports = {
  MACHADO_MATRICES,
  STRICT_THEMES,
  parseHex,
  relativeLuminance,
  contrastRatio,
  simulateCvdLinear,
  hexToLab,
  ciede2000,
  pairwiseStats,
  sequentialStats,
  verifyCiede2000Reference,
  auditTheme,
  auditAllThemes
};
