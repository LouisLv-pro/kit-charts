#!/usr/bin/env bash
# Mesure déterministe des HTML produits par les evals (bras avec et sans kit-charts), dans Chrome
# (agent-browser), fenêtre 1920x1080 : erreurs JavaScript, plus petite taille de texte visible,
# mode présentation, nombre de diapositives, canvas et SVG.
# Usage : bash mesurer-sorties.sh <dossier des copies> > mesures.jsonl
set -u
D="$1"
export AGENT_BROWSER_SESSION=mesures
agent-browser set viewport 1920 1080 >/dev/null 2>&1
MEASURE='(() => {
  const vis = e => { const s = getComputedStyle(e); const r = e.getBoundingClientRect();
    return s.visibility !== "hidden" && s.display !== "none" && r.width > 0 && r.height > 0; };
  const texts = [...document.querySelectorAll("body *")].filter(e =>
    [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && vis(e));
  const sizes = texts.map(e => parseFloat(getComputedStyle(e).fontSize)).filter(x => x > 0);
  const present = [...document.querySelectorAll("button, a, [role=button]")].some(b =>
    /présent|plein[ -]écran|fullscreen/i.test((b.textContent || "") + " " + (b.getAttribute("aria-label") || "") + " " + (b.title || "")));
  return JSON.stringify({ minFont: sizes.length ? Math.min(...sizes) : null,
    slides: document.querySelectorAll("section, .slide").length, present,
    canvas: document.querySelectorAll("canvas").length, svg: document.querySelectorAll("svg").length,
    deck: !!document.querySelector("[data-kc-deck]") });
})()'
for dir in "$D"/*/; do
  name="$(basename "$dir")"
  agent-browser errors --clear >/dev/null 2>&1
  agent-browser open "file://${dir}page.html" >/dev/null 2>&1
  sleep 2
  m="$(agent-browser eval "$MEASURE" 2>/dev/null | tail -1)"
  e="$(agent-browser errors 2>/dev/null | grep -c -v '^\s*$')"
  printf '{"name":"%s","errors":%s,"m":%s}\n' "$name" "${e:-0}" "${m:-null}"
done
