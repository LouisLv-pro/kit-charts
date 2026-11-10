#!/usr/bin/env bash
# Rejoue les cas du constat de départ (docs/specs/justesse-par-defaut.md) et exporte un PNG par cas.
# Mêmes commandes avant et après : seul le code du kit change.
# Usage, depuis la racine du dépôt : bash docs/rapports/ameliorations-2026-11/capturer.sh <dossier de sortie>
set -u
OUT="$1"
D="test/fixtures/justesse"
K="node bin/kit-charts.js make"
mkdir -p "$OUT"

run() { # run <nom> <args de make...>
  local name="$1"; shift
  $K "$@" --export png -o "$OUT/$name" > "$OUT/$name.txt" 2>&1
  echo "$name : exit $? ; $(grep -m1 '^template' "$OUT/$name.txt")"
}

run satisfaction "$D/satisfaction.csv" --title "Lille passe de la 6e à la 1re place en satisfaction" \
  --subtitle "Part de clients satisfaits, en %, 2023 et 2025" --polarity HIGHER_IS_BETTER
run planning "$D/planning.csv" --title "La reprise des données prend du retard" \
  --subtitle "Chantiers de la migration, en semaines" --polarity TARGET_BASED --today 7
run ebit "$D/ebit.csv" --title "L'EBIT recule de 1,2 M€ malgré l'effet volume" \
  --subtitle "Du résultat 2024 au résultat 2025, en M€" --polarity HIGHER_IS_BETTER
run budget-ventes "$D/budget-ventes.csv" --title "Les ventes suivent le budget publicitaire" \
  --subtitle "Budget et ventes par campagne, en k€" --polarity HIGHER_IS_BETTER \
  --x "Budget pub (k€)" --y "Ventes (k€)"
run ecarts-budget "$D/ecarts-budget.csv" --title "Quatre services dépassent leur budget" \
  --subtitle "Écart au budget, en %" --polarity LOWER_IS_BETTER
run mrr "$D/mrr.json" --template kpi-standard --title "Le MRR progresse de 12,4 % en novembre" \
  --subtitle "MRR de novembre, en €" --polarity HIGHER_IS_BETTER
