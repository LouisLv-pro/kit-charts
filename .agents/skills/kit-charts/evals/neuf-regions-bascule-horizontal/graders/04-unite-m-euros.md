---
# Avec make, le sous-titre est l'option --subtitle et le libellé de la série est le nom de la
# colonne de valeurs du fichier de données. Les deux sont dans la trace, la spec non.
type: llm
focus: trace
weight: 1
---

Juge le sous-titre et les libellés du graphique livré. Avec `kit-charts make` ou `update`, le sous-titre est l'option `--subtitle` et le libellé de la série est le nom de la colonne de valeurs du fichier de données écrit par l'agent. Si l'agent a écrit la spec à la main, juge ses champs.

PASS si le sous-titre ou un libellé mentionne l'unité M€ (par exemple « En M€, 2024 » ou une colonne « CA 2024 (M€) »).

FAIL si l'unité M€ n'apparaît ni dans le sous-titre ni dans un libellé, ou si la trace ne montre aucun appel qui produit le graphique.
