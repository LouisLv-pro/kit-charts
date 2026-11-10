#!/usr/bin/env bash
# Benchmark des 3 cas d'eval deck-* sur Haiku, Sonnet et Opus, avec et sans le skill kit-charts.
# Chaque run est un agent Claude complet facturé sur le compte de l'utilisateur : plafonds par modèle.
# Usage : bash docs/rapports/diaporama-phase1/bench/lancer-evals.sh [runs]
set -u
cd "$(dirname "$0")/../../../.." || exit 2
RUNS="${1:-2}"
OUT="docs/rapports/diaporama-phase1/bench/resultats"
mkdir -p "$OUT"
cap() { case "$1" in haiku) echo 4 ;; sonnet) echo 12 ;; opus) echo 30 ;; esac; }
for MODEL in haiku sonnet opus; do
  CAP_USD="$(cap "$MODEL")"
  echo "== $MODEL (plafond $CAP_USD USD)"
  claude plugin eval .agents/skills/kit-charts \
    --tag deck --model "$MODEL" --runs "$RUNS" --ablation with-without -j 3 \
    --scaffold --trust-plugin --allow-tools Bash Write Edit --keep-temp --no-publish \
    --max-cost-usd "$CAP_USD" \
    --output-dir "$OUT/$MODEL" --json "$OUT/$MODEL.json" --report "$OUT/$MODEL.html" \
    > "$OUT/$MODEL.log" 2>&1
  echo "sortie $MODEL : $?"
done
