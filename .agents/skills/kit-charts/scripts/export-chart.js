/**
 * @file .agents/skills/kit-charts/scripts/export-chart.js
 * @description Export d'une page compilée (graphique, page multi-graphiques ou diaporama) en PNG,
 * SVG ou PDF, dans Chrome headless piloté par le protocole DevTools (WebSocket natif de Node,
 * zéro dépendance npm). Partage le pool de profils Chrome de `render-check.js` et réutilise une
 * seule instance Chrome lors d'un export en lot.
 *
 *   PNG : capture de la page entière (ou de la diapositive 16:9), densité 2 par défaut (--scale).
 *   PDF : une page aux dimensions exactes du contenu (ou 1 page 16:9 par diapositive pour un
 *         diaporama) ; textes HTML vectoriels, graphiques Chart.js en image haute densité.
 *   SVG : vectoriel. Chaque graphique Chart.js est redessiné dans un contexte SVG (svgcanvas),
 *         boîtes et textes HTML (titre, cartes KPI, tableaux) sont convertis en <rect> et <text>.
 *         Un canvas qui n'est pas un graphique Chart.js est inclus en image (signalé).
 *
 * L'export ouvre la page et lit son statut data-kc-render : il vaut contrôle de rendu, et
 * refuse d'exporter une page dont un graphique est en erreur.
 *
 * Usage : node export-chart.js <page.html...> [--format png,svg,pdf] [-o dossier] [--scale 2] [--json]
 * Codes de sortie : 0 exporté, 1 rendu ou export en échec, 2 usage ou Chrome introuvable.
 * @license MIT
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { VENDOR, readVendor } = require('./vendor-pins.js');
const { findChrome, launchChrome, connect, closeChrome } = require('./render-check.js');

const FORMATS = ['png', 'svg', 'pdf'];
const LOAD_TIMEOUT_MS = 20000;
const POLL_INTERVAL_MS = 20;
const EXPORT_PADDING = 24;
const DECK_WIDTH = 1920;
const DECK_HEIGHT = 1080;

const sleep = ms => new Promise(r => setTimeout(r, ms));

let svgCanvasCache = null;
function getSvgCanvasLib() {
  if (!svgCanvasCache) svgCanvasCache = readVendor(VENDOR.svgcanvas);
  return svgCanvasCache;
}

/**
 * Sérialiseur exécuté dans la page : DOM + graphiques Chart.js -> chaîne SVG.
 * Renvoie { svg, rasterCanvases }.
 */
function pageToSvgSource() {
  /* global Chart, SVGCanvas */
  const NS = 'http://www.w3.org/2000/svg';
  const doc = document;
  const W = Math.ceil(doc.documentElement.scrollWidth);
  const H = Math.ceil(doc.documentElement.scrollHeight);
  const svg = doc.createElementNS(NS, 'svg');
  svg.setAttribute('xmlns', NS);
  svg.setAttribute('width', W);
  svg.setAttribute('height', H);
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  let rasterCanvases = 0;
  const measure = doc.createElement('canvas').getContext('2d');
  const sx = window.scrollX;
  const sy = window.scrollY;
  const transparent = c => !c || c === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(c);
  const el = (name, attrs, parent) => {
    const n = doc.createElementNS(NS, name);
    Object.entries(attrs).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') n.setAttribute(k, v);
    });
    (parent || svg).appendChild(n);
    return n;
  };

  class RecordedPath {
    constructor() {
      this.ops = [];
    }
  }
  [
    'moveTo',
    'lineTo',
    'bezierCurveTo',
    'quadraticCurveTo',
    'arc',
    'arcTo',
    'ellipse',
    'rect',
    'roundRect',
    'closePath'
  ].forEach(m => {
    RecordedPath.prototype[m] = function () {
      this.ops.push([m, Array.prototype.slice.call(arguments)]);
    };
  });

  const bodyBg = getComputedStyle(doc.body).backgroundColor;
  el('rect', { width: W, height: H, fill: transparent(bodyBg) ? '#FFFFFF' : bodyBg });

  function drawBox(node, cs, r) {
    const x = r.left + sx;
    const y = r.top + sy;
    const rx = parseFloat(cs.borderTopLeftRadius) || 0;
    if (!transparent(cs.backgroundColor)) {
      el('rect', {
        x,
        y,
        width: r.width,
        height: r.height,
        rx: rx || undefined,
        fill: cs.backgroundColor
      });
    }
    const sides = ['Top', 'Right', 'Bottom', 'Left'].map(s => ({
      s,
      w: parseFloat(cs[`border${s}Width`]) || 0,
      c: cs[`border${s}Color`],
      style: cs[`border${s}Style`]
    }));
    const visible = sides.filter(b => b.w > 0 && b.style !== 'none' && !transparent(b.c));
    if (!visible.length) return;
    const same =
      visible.length === 4 && visible.every(b => b.w === visible[0].w && b.c === visible[0].c);
    if (same) {
      const w = visible[0].w;
      el('rect', {
        x: x + w / 2,
        y: y + w / 2,
        width: Math.max(r.width - w, 0),
        height: Math.max(r.height - w, 0),
        rx: rx ? Math.max(rx - w / 2, 0) : undefined,
        fill: 'none',
        stroke: visible[0].c,
        'stroke-width': w
      });
      return;
    }
    visible.forEach(b => {
      const o = b.w / 2;
      const line = {
        Top: [x, y + o, x + r.width, y + o],
        Bottom: [x, y + r.height - o, x + r.width, y + r.height - o],
        Left: [x + o, y, x + o, y + r.height],
        Right: [x + r.width - o, y, x + r.width - o, y + r.height]
      }[b.s];
      el('line', {
        x1: line[0],
        y1: line[1],
        x2: line[2],
        y2: line[3],
        stroke: b.c,
        'stroke-width': b.w,
        'stroke-dasharray':
          b.style === 'dashed'
            ? `${b.w * 3} ${b.w * 2}`
            : b.style === 'dotted'
              ? `${b.w} ${b.w}`
              : undefined
      });
    });
  }

  function drawCanvas(canvas, r) {
    const x = r.left + sx;
    const y = r.top + sy;
    const chart = typeof Chart !== 'undefined' && Chart.getChart ? Chart.getChart(canvas) : null;
    if (chart && typeof SVGCanvas !== 'undefined' && drawChartSvg(chart, x, y, r)) return;
    rasterCanvases++;
    el('image', { x, y, width: r.width, height: r.height, href: canvas.toDataURL('image/png') });
  }

  // Redessine un graphique Chart.js en SVG. Renvoie false si un élément n'est pas
  // transposable (dégradé ou motif créé sur le canvas natif, par exemple) : le graphique est
  // alors inclus en image, et le canvas réel est redessiné intact.
  function drawChartSvg(chart, x, y, r) {
    const ctx = new SVGCanvas.Context({ width: chart.width, height: chart.height });
    // Le contexte SVG part vide : effacer ne doit rien dessiner (svgcanvas peint un
    // rectangle blanc quand la zone ne correspond pas exactement à sa taille).
    ctx.clearRect = function () {};
    // Canvas accepte une largeur ou une hauteur négative (bougie baissière), SVG non.
    ['fillRect', 'strokeRect', 'rect'].forEach(method => {
      const native = ctx[method].bind(ctx);
      ctx[method] = function (rx, ry, rw, rh) {
        if (rw < 0) {
          rx += rw;
          rw = -rw;
        }
        if (rh < 0) {
          ry += rh;
          rh = -rh;
        }
        return native(rx, ry, rw, rh);
      };
    });
    const original = chart.ctx;
    // Chart.js copie le contexte dans ses axes, boîtes de mise en page et contrôleurs
    // (ctx, _ctx) : tous sont redirigés le temps du dessin, puis rétablis.
    const holders = [chart, chart.tooltip, chart.legend, chart.titleBlock]
      .concat(
        Object.values(chart.scales || {}),
        chart.boxes || [],
        (chart._metasets || []).map(m => m && m.controller)
      )
      .filter(Boolean);
    const swapped = [];
    holders.forEach(h =>
      ['ctx', '_ctx'].forEach(k => {
        if (h[k] === original && !swapped.some(x => x[0] === h && x[1] === k)) {
          swapped.push([h, k]);
          h[k] = ctx;
        }
      })
    );
    // Les courbes passent par Path2D, opaque pour svgcanvas : le temps du dessin, Path2D
    // enregistre ses commandes et le contexte SVG les rejoue dans fill, stroke et clip.
    const RealPath2D = window.Path2D;
    const clearPathCaches = () =>
      (chart._metasets || []).forEach(m => {
        if (!m) return;
        if (m.dataset) m.dataset._path = undefined;
        (m.data || []).forEach(e => {
          if (e) e._path = undefined;
        });
      });
    ['fill', 'stroke', 'clip'].forEach(method => {
      const native = ctx[method].bind(ctx);
      // Règle de remplissage : Chart.js trace les bordures de barres et de cellules en
      // fill('evenodd') (contour moins intérieur) ; svgcanvas l'ignore, la bordure couvrirait
      // alors toute la barre. Elle est posée sur l'élément SVG produit.
      ctx[method] = function (a, b) {
        const rule = typeof a === 'string' ? a : b;
        if (a instanceof RecordedPath) {
          ctx.beginPath();
          a.ops.forEach(([m, args]) => ctx[m].apply(ctx, args));
        }
        // Second remplissage du même chemin (fond, puis bordure en evenodd : plugin matrix) :
        // svgcanvas écraserait le premier ; le chemin est dupliqué dans un nouvel élément.
        if (method === 'fill' && ctx.__currentElement && ctx.__currentElement.__kcFilled) {
          const kept = ctx.__currentDefaultPath;
          ctx.beginPath();
          ctx.__currentDefaultPath = kept;
        }
        if (rule === 'evenodd' && ctx.__currentElement && ctx.__currentElement.setAttribute) {
          ctx.__currentElement.setAttribute(method === 'clip' ? 'clip-rule' : 'fill-rule', 'evenodd');
        }
        if (method === 'fill') {
          const res = native();
          if (ctx.__currentElement) ctx.__currentElement.__kcFilled = true;
          return res;
        }
        if (method !== 'clip') return native();
        // Un canvas garde le chemin courant après clip() ; svgcanvas le vide. Chart.js en
        // dépend (bordure de barre : contour, clip, intérieur, fill('evenodd')).
        const kept = ctx.__currentDefaultPath;
        const res = native();
        ctx.beginPath();
        ctx.__currentDefaultPath = kept;
        return res;
      };
    });
    let failed = false;
    try {
      window.Path2D = RecordedPath;
      clearPathCaches();
      chart.draw();
    } catch (e) {
      failed = true;
    } finally {
      window.Path2D = RealPath2D;
      clearPathCaches();
      swapped.forEach(([h, k]) => {
        h[k] = original;
      });
      chart.draw();
    }
    if (failed) return false;
    const inner = ctx.getSvg();
    inner.setAttribute('x', x);
    inner.setAttribute('y', y);
    inner.setAttribute('width', r.width);
    inner.setAttribute('height', r.height);
    inner.setAttribute('viewBox', `0 0 ${chart.width} ${chart.height}`);
    svg.appendChild(doc.importNode(inner, true));
    return true;
  }

  function drawText(textNode, cs) {
    const raw = textNode.textContent;
    if (!raw || !raw.trim()) return;
    const transform = cs.textTransform;
    const font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    measure.font = font;
    const m = measure.measureText('Hg');
    const ascent = m.fontBoundingBoxAscent || parseFloat(cs.fontSize) * 0.8;
    const descent = m.fontBoundingBoxDescent || parseFloat(cs.fontSize) * 0.2;
    // Regroupe les mots par ligne affichée (retours à la ligne du navigateur conservés).
    const range = doc.createRange();
    const lines = [];
    const re = /\S+/g;
    let match;
    while ((match = re.exec(raw))) {
      range.setStart(textNode, match.index);
      range.setEnd(textNode, match.index + match[0].length);
      const rects = range.getClientRects();
      if (!rects.length) continue;
      const rr = rects[0];
      if (rr.width === 0 && rr.height === 0) continue;
      const last = lines[lines.length - 1];
      if (last && Math.abs(last.top - rr.top) < rr.height / 2) {
        last.words.push(match[0]);
        last.right = rr.right;
      } else {
        lines.push({
          top: rr.top,
          height: rr.height,
          left: rr.left,
          right: rr.right,
          words: [match[0]]
        });
      }
    }
    lines.forEach(line => {
      let text = line.words.join(' ');
      if (transform === 'uppercase') text = text.toUpperCase();
      else if (transform === 'lowercase') text = text.toLowerCase();
      const baseline = line.top + sy + (line.height - (ascent + descent)) / 2 + ascent;
      const t = el('text', {
        x: line.left + sx,
        y: baseline,
        'font-family': cs.fontFamily,
        'font-size': cs.fontSize,
        'font-weight': cs.fontWeight,
        'font-style': cs.fontStyle === 'normal' ? undefined : cs.fontStyle,
        'letter-spacing': cs.letterSpacing === 'normal' ? undefined : cs.letterSpacing,
        fill: cs.color,
        textLength: line.words.length > 1 ? (line.right - line.left).toFixed(1) : undefined,
        lengthAdjust: line.words.length > 1 ? 'spacing' : undefined
      });
      t.textContent = text;
    });
  }

  function walk(node) {
    const cs = getComputedStyle(node);
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return;
    const r = node.getBoundingClientRect();
    if (node !== doc.body && node !== doc.documentElement) drawBox(node, cs, r);
    const tag = node.tagName;
    if (tag === 'CANVAS') {
      if (r.width && r.height) drawCanvas(node, r);
      return;
    }
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEMPLATE') return;
    if (node instanceof SVGSVGElement) {
      const copy = node.cloneNode(true);
      copy.setAttribute('x', r.left + sx);
      copy.setAttribute('y', r.top + sy);
      copy.setAttribute('width', r.width);
      copy.setAttribute('height', r.height);
      svg.appendChild(copy);
      return;
    }
    if (tag === 'IMG' && node.currentSrc) {
      el('image', {
        x: r.left + sx,
        y: r.top + sy,
        width: r.width,
        height: r.height,
        href: node.currentSrc
      });
      return;
    }
    node.childNodes.forEach(child => {
      if (child.nodeType === Node.TEXT_NODE) drawText(child, cs);
      else if (child.nodeType === Node.ELEMENT_NODE) walk(child);
    });
  }

  walk(doc.body);
  return {
    svg: '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(svg),
    rasterCanvases
  };
}

/** CSS injecté uniquement le temps de `Page.printToPDF` pour imprimer chaque diapositive 16:9 sur sa page. */
const DECK_PDF_CSS = `
  html, body { margin: 0 !important; padding: 0 !important; overflow: visible !important; height: auto !important; background: #fff !important; }
  .kc-deck { position: static !important; display: block !important; overflow: visible !important; width: ${DECK_WIDTH}px !important; height: auto !important; }
  .kc-deck-bar, .kc-deck-list, .kc-deck-notes, .kc-deck-live, .kc-deck-inspector, .kc-deck-zoom-bar, .kc-deck-draft-banner, dialog, [popover] { display: none !important; }
  .kc-deck-stage { position: static !important; overflow: visible !important; width: ${DECK_WIDTH}px !important; height: auto !important; background: transparent !important; container-type: normal !important; }
  .kc-deck-scaler { position: static !important; transform: none !important; width: ${DECK_WIDTH}px !important; height: auto !important; }
  .kc-deck-scaler > .kc-slide { position: relative !important; inset: auto !important; width: ${DECK_WIDTH}px !important; height: ${DECK_HEIGHT}px !important; visibility: visible !important; page-break-after: always !important; break-after: page !important; }
  .kc-deck-scaler > .kc-slide[data-kc-hidden="true"] { display: none !important; }
  .kc-deck-scaler > .kc-slide:last-child { page-break-after: auto !important; break-after: auto !important; }
`.trim();

/**
 * Exporte une page compilée dans un onglet dédié d'une connexion CDP existante.
 * @param {any} cdp
 * @param {string} htmlPath
 * @param {{formats?: string[], outDir?: string, scale?: number}} opts
 * @returns {Promise<{status: string, reason: string, files: Array<{format: string, file: string, note: string}>, errors: Array<{format: string, message: string}>}>}
 */
async function exportPageWithSession(cdp, htmlPath, opts = {}) {
  const abs = path.resolve(htmlPath);
  const formats = (opts.formats && opts.formats.length ? opts.formats : ['png']).filter(f =>
    FORMATS.includes(f)
  );
  const outDir = path.resolve(opts.outDir || path.dirname(abs));
  const base = path.basename(abs).replace(/\.html?$/i, '');
  const scale = Number(opts.scale) > 0 ? Number(opts.scale) : 2;

  const html = fs.readFileSync(abs, 'utf8');
  const isDeck = /\bdata-kc-deck\b/.test(html);
  const maxWidth = Number(
    (html.match(/\.kit-charts-standalone-container\s*\{[^}]*max-width:\s*(\d+)px/) || [])[1] || 900
  );
  const width = isDeck ? DECK_WIDTH : maxWidth + EXPORT_PADDING * 2;
  const initialHeight = isDeck ? DECK_HEIGHT : 600;

  const result = { status: 'error', reason: '', files: [], errors: [] };
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  try {
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const send = (m, p) => cdp.send(m, p, sessionId);
    await send('Page.enable');
    await send('Runtime.enable');
    // Viewport haut d'emblée : la page n'est jamais redimensionnée après le rendu (un
    // redimensionnement relance le dessin Chart.js, que la capture pourrait devancer).
    await send('Emulation.setDeviceMetricsOverride', {
      width,
      height: initialHeight,
      deviceScaleFactor: scale,
      mobile: false
    });
    await send('Emulation.setEmulatedMedia', { media: 'screen' });
    if (!isDeck) {
      // Mise en page d'export : marge fixe, pas de centrage vertical sur 100vh.
      await send('Page.addScriptToEvaluateOnNewDocument', {
        source: `document.addEventListener('DOMContentLoaded', function () {
          var s = document.createElement('style');
          s.textContent = 'body{padding:${EXPORT_PADDING}px !important;display:block !important;min-height:0 !important}';
          document.head.appendChild(s);
        });`
      });
    }
    const nav = await send('Page.navigate', { url: pathToFileURL(abs).href });
    if (nav && nav.errorText) {
      result.reason = `chargement impossible (${nav.errorText})`;
      return result;
    }

    const evaluate = async expression => {
      const r = await send('Runtime.evaluate', {
        expression,
        returnByValue: true,
        awaitPromise: true
      });
      if (r.exceptionDetails) {
        throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      }
      return r.result.value;
    };

    const deadline = Date.now() + LOAD_TIMEOUT_MS;
    let statuses = null;
    while (Date.now() < deadline) {
      statuses = await evaluate(`(function () {
        if (document.readyState !== 'complete') return null;
        var stateEl = document.getElementById('kc-deck-state');
        var editedDeck = false;
        if (stateEl) {
          try {
            var st = JSON.parse(stateEl.textContent || '{}');
            if (st && st.edited === true) {
              editedDeck = true;
              if (document.documentElement.getAttribute('data-kc-hydrated') !== 'true') return null;
            }
          } catch (e) {}
        }
        var n = Array.prototype.slice.call(document.querySelectorAll('[data-kc-render]'));
        var page = document.querySelector('[data-kc-page]');
        var rawExpected = page ? Number(page.getAttribute('data-kc-page')) : 1;
        var expected = editedDeck && page && rawExpected === 0 ? 0 : Math.max(1, rawExpected);
        return n.length >= expected ? n.map(function (x) { return [x.getAttribute('data-kc-render'), x.getAttribute('data-kc-error') || '']; }) : null;
      })()`).catch(() => null);
      if (statuses) break;
      await sleep(POLL_INTERVAL_MS);
    }
    if (!statuses) {
      result.reason = 'page non rendue dans le délai (statut data-kc-render absent)';
      return result;
    }
    const bad = statuses.findIndex(s => s[0] !== 'ok');
    if (bad >= 0) {
      result.status = statuses[bad][0];
      result.reason = `${statuses.length > 1 ? `graphique ${bad + 1}/${statuses.length} : ` : ''}${statuses[bad][1]}`;
      return result;
    }
    result.status = 'ok';
    await evaluate(
      'document.fonts.ready.then(function () { return new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(r); }); }); })'
    );

    let height = initialHeight;
    let slideCount = 1;
    if (isDeck) {
      slideCount = await evaluate(
        'document.querySelectorAll(\'section[data-kc-slide]:not([data-kc-hidden="true"])\').length || 1'
      );
      // Mode présentation : la diapositive courante occupe exactement 1920×1080 sans barre ni liste.
      await evaluate(`(function () {
        document.body.setAttribute('data-kc-mode', 'presentation');
        window.dispatchEvent(new Event('resize'));
        return new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(r); }); });
      })()`);
    } else {
      height = await evaluate(`(function () {
        var box = document.querySelector('.kit-charts-standalone-container') || document.body;
        var bottom = box ? box.getBoundingClientRect().bottom + window.scrollY : document.documentElement.scrollHeight;
        return Math.max(Math.ceil(bottom + ${EXPORT_PADDING}), 1);
      })()`);
    }

    fs.mkdirSync(outDir, { recursive: true });
    let svgCanvasLoaded = false;
    for (const format of formats) {
      const file = path.join(outDir, `${base}.${format}`);
      try {
        if (format === 'png') {
          const shot = await send('Page.captureScreenshot', {
            format: 'png',
            captureBeyondViewport: true,
            clip: { x: 0, y: 0, width, height, scale: 1 }
          });
          fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
          result.files.push({ format, file, note: `${width * scale}×${height * scale} px` });
        } else if (format === 'pdf') {
          if (isDeck) {
            await evaluate(`(function () {
              var s = document.createElement('style');
              s.id = 'kc-export-deck-pdf';
              s.textContent = ${JSON.stringify(DECK_PDF_CSS)};
              document.head.appendChild(s);
              return new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(r); }); });
            })()`);
            try {
              const pdf = await send('Page.printToPDF', {
                printBackground: true,
                paperWidth: DECK_WIDTH / 96,
                paperHeight: DECK_HEIGHT / 96,
                marginTop: 0,
                marginBottom: 0,
                marginLeft: 0,
                marginRight: 0,
                preferCSSPageSize: false
              });
              fs.writeFileSync(file, Buffer.from(pdf.data, 'base64'));
              result.files.push({
                format,
                file,
                note: `${slideCount} page${slideCount > 1 ? 's' : ''}`
              });
            } finally {
              await evaluate(`(function () {
                var s = document.getElementById('kc-export-deck-pdf');
                if (s) s.remove();
                return new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(r); }); });
              })()`).catch(() => {});
            }
          } else {
            const pdf = await send('Page.printToPDF', {
              printBackground: true,
              paperWidth: width / 96,
              paperHeight: (height + 1) / 96,
              marginTop: 0,
              marginBottom: 0,
              marginLeft: 0,
              marginRight: 0,
              pageRanges: '1',
              preferCSSPageSize: false
            });
            fs.writeFileSync(file, Buffer.from(pdf.data, 'base64'));
            result.files.push({ format, file, note: '1 page' });
          }
        } else if (format === 'svg') {
          if (!svgCanvasLoaded) {
            const lib = getSvgCanvasLib();
            await evaluate(
              `(function () { var exports = {}; var module = { exports: exports };\n${lib}\n;window.SVGCanvas = exports; return true; })()`
            );
            svgCanvasLoaded = true;
          }
          const out = await evaluate(`(${pageToSvgSource.toString()})()`);
          fs.writeFileSync(file, out.svg, 'utf8');
          result.files.push({
            format,
            file,
            note: out.rasterCanvases
              ? `vectoriel, sauf ${out.rasterCanvases} graphique(s) inclus en image`
              : 'vectoriel'
          });
        }
      } catch (err) {
        result.errors.push({ format, message: err.message });
      }
    }
    return result;
  } finally {
    await cdp.send('Target.closeTarget', { targetId }).catch(() => {});
  }
}

/**
 * Exporte une ou plusieurs pages compilées en partageant une seule instance Chrome (profil poolé).
 * Garantit le nettoyage de Chrome et du profil même en cas d'erreur de connexion DevTools.
 * @param {string[]} htmlPaths
 * @param {{formats?: string[], outDir?: string, chrome?: string, scale?: number}} [opts]
 */
async function exportPages(htmlPaths, opts = {}) {
  if (!htmlPaths.length) return [];
  const chrome = opts.chrome || findChrome();
  if (!chrome) {
    throw Object.assign(
      new Error("Chrome ou Chromium introuvable. Définir CHROME_PATH vers l'exécutable."),
      { code: 2 }
    );
  }

  const session = await launchChrome(chrome, { pooled: true });
  let reusable = false;
  try {
    session.cdp = await connect(session.wsUrl);
    const reports = [];
    for (const file of htmlPaths) {
      const r = await exportPageWithSession(session.cdp, file, opts);
      reports.push(Object.assign({ page: path.resolve(file) }, r));
    }
    reusable = true;
    return reports;
  } finally {
    await closeChrome(session, reusable);
  }
}

/**
 * Exporte une page compilée.
 * @param {string} htmlPath
 * @param {Object} [opts] - { formats: ['png','svg','pdf'], outDir, chrome, scale, cdp }
 * @returns {Promise<{status: string, reason: string, files: Array<{format: string, file: string, note: string}>, errors: Array<{format: string, message: string}>}>}
 */
async function exportPage(htmlPath, opts = {}) {
  if (opts.cdp) return exportPageWithSession(opts.cdp, htmlPath, opts);
  const chrome = opts.chrome || findChrome();
  if (!chrome) {
    throw Object.assign(
      new Error("Chrome ou Chromium introuvable. Définir CHROME_PATH vers l'exécutable."),
      { code: 2 }
    );
  }
  const session = await launchChrome(chrome, { pooled: true });
  let reusable = false;
  try {
    session.cdp = await connect(session.wsUrl);
    const result = await exportPageWithSession(session.cdp, htmlPath, opts);
    reusable = true;
    return result;
  } finally {
    await closeChrome(session, reusable);
  }
}

/**
 * Point d'entrée CLI réutilisable in-process (sans `process.exit`).
 * @param {string[]} args
 * @returns {Promise<number>} code de sortie (0, 1 ou 2)
 */
async function runCli(args) {
  const opt = names => {
    const i = args.findIndex(a => names.includes(a));
    return i >= 0 ? args[i + 1] : undefined;
  };
  const valueOpts = ['--format', '-f', '-o', '--output', '--scale'];
  const files = args.filter((a, i) => !a.startsWith('-') && !valueOpts.includes(args[i - 1]));
  if (!files.length || args.includes('--help') || args.includes('-h')) {
    console.log(
      'Usage : kit-charts export <page.html...> [--format png,svg,pdf] [-o dossier] [--scale 2] [--json]'
    );
    return files.length || args.includes('--help') || args.includes('-h') ? 0 : 2;
  }
  const formats = String(opt(['--format', '-f']) || 'png')
    .split(',')
    .map(s => s.trim().toLowerCase())
    .filter(Boolean);
  const unknown = formats.filter(f => !FORMATS.includes(f));
  if (unknown.length) {
    console.error(`Format inconnu : ${unknown.join(', ')}. Valeurs : ${FORMATS.join(', ')}.`);
    return 2;
  }

  let reports;
  let failed = 0;
  try {
    reports = await exportPages(files, {
      formats,
      outDir: opt(['-o', '--output']),
      scale: opt(['--scale'])
    });
    for (const r of reports) {
      if (r.status !== 'ok' || r.errors.length) failed++;
    }
  } catch (err) {
    if (err.code === 2) {
      console.error(err.message);
      return 2;
    }
    reports = files.map(f => ({
      page: path.resolve(f),
      status: 'error',
      reason: err.message,
      files: [],
      errors: []
    }));
    failed = files.length;
  }

  if (args.includes('--json')) {
    console.log(JSON.stringify(reports, null, 2));
  } else {
    reports.forEach(r => {
      const rel = p => path.relative(process.cwd(), p);
      if (r.status !== 'ok') {
        console.log(
          `❌ ${rel(r.page)} : rendu ${r.status}${r.reason ? ` (${r.reason})` : ''}, rien exporté`
        );
      }
      r.files.forEach(x =>
        console.log(`✅ ${x.format} : ${rel(x.file)}${x.note ? ` (${x.note})` : ''}`)
      );
      r.errors.forEach(e => console.log(`❌ ${e.format} : ${e.message}`));
    });
  }
  return failed ? 1 : 0;
}

if (require.main === module) {
  runCli(process.argv.slice(2)).then(
    code => {
      process.exitCode = code;
    },
    err => {
      console.error(err && err.stack ? err.stack : err);
      process.exitCode = 1;
    }
  );
}

module.exports = { exportPage, exportPages, FORMATS, launchChrome, connect, closeChrome, runCli };
