#!/usr/bin/env node
// @ts-check
/**
 * Maquettes des directions visuelles : pose l'habillage d'une direction (polices, CSS, réglages
 * Chart.js) sur un diaporama déjà compilé par `kit-charts deck`. Rien n'est changé dans les
 * gabarits : on voit ce que donnerait chaque direction avec le contenu réel.
 *
 * Usage : node habiller.js <index.html du diaporama> <dossier de la direction> <sortie.html>
 * Le dossier de la direction contient polices.txt (URL des polices, facultatif), style.css et
 * reglages.js (objet window.KC_DIRECTION). directions/commun.js applique les réglages.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const [src, dir, out] = process.argv.slice(2);
if (!src || !dir || !out) {
  console.error('Usage : node habiller.js <index.html> <dossier direction> <sortie.html>');
  process.exit(2);
}
const read = (/** @type {string} */ f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '');
const html = fs.readFileSync(src, 'utf8');
const fonts = read(path.join(dir, 'polices.txt')).trim();
const css = read(path.join(dir, 'style.css'));
const reglages = read(path.join(dir, 'reglages.js'));
const commun = read(path.join(__dirname, 'directions', 'commun.js'));
const inject = [
  fonts ? `<link rel="stylesheet" href="${fonts}">` : '',
  `<style id="kc-direction">\n${css}\n</style>`,
  `<script>\n${reglages}\n${commun}\n</script>`
].join('\n');
if (!html.includes('</head>')) throw new Error('Page sans </head>');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html.replace('</head>', `${inject}\n</head>`));
console.log(`habillage ${path.basename(dir)} : ${out}`);
