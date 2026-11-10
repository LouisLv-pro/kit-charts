#!/usr/bin/env bash
# Capture des diapositives d'une maquette en mode présentation, fenêtre 1920x1080.
# Usage : bash capturer.sh <page.html> <préfixe de sortie> [numéros de diapositives...]
set -u
PAGE="$1"; PREFIX="$2"; shift 2
SLIDES="${*:-1 4 7 9}"
export AGENT_BROWSER_SESSION=maquettes
agent-browser set viewport 1920 1080 >/dev/null 2>&1
for n in $SLIDES; do
  agent-browser open "file://${PAGE}#${n}" >/dev/null 2>&1
  agent-browser eval "location.reload()" >/dev/null 2>&1
  sleep 3
  agent-browser eval "document.activeElement && document.activeElement.blur(); true" >/dev/null 2>&1
  agent-browser press f >/dev/null 2>&1
  sleep 1
  agent-browser eval "document.activeElement && document.activeElement.blur(); true" >/dev/null 2>&1
  agent-browser screenshot "${PREFIX}-${n}.png" >/dev/null 2>&1 && echo "${PREFIX}-${n}.png"
done
agent-browser errors 2>/dev/null | tail -3
