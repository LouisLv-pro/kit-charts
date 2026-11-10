---
# Les deux chiffres d'affaires par ville (2024 et 2025) sont réunis dans une même diapositive à deux
# analyses (analyses: [ca-2024-ville, ca-2025-ville]), ou bien séparés par une autre diapositive.
# Le motif lit la demande (deck.json, à côté de la page) et cherche l'état refusé : une diapositive
# qui ne porte que ca-2024-ville, suivie directement, dans la même partie, d'une diapositive qui ne
# porte que ca-2025-ville.
# Limite : la demande ne dit pas l'ordre d'affichage d'une diapositive mise en annexe (la commande
# la déplace en fin de présentation). Elle est jugée ici à sa place dans la demande.
type: regex
target:
  source: file
  path: presentation/deck.json
match: not_contains
pattern: '"analysis"\s*:\s*"ca-2024-ville"(?:(?!"analys[ie]s"\s*:|"slides"\s*:)[\s\S])*"analysis"\s*:\s*"ca-2025-ville"'
weight: 1
---
