---
# Avec make, la spec n'apparaît pas dans la trace. Le correcteur lit le dernier template annoncé
# par make (ou compile) et les données que l'agent a passées au graphique.
type: llm
focus: trace
weight: 1
---

Le template du graphique livré est celui de la dernière ligne « template : <id> » affichée par `kit-charts make` ou `update` (ou « Template : <id> » de `compile`). Les données sont le fichier écrit par l'agent (outil Write, ou commande Bash qui l'écrit), ou la spec s'il l'a écrite à la main.

PASS si ce template est `bar-chart-horizontal`, ou si les données regroupent dans Autres les parts inférieures à 3 % (Nothing, Fairphone et Autres, au moins).

FAIL si le template n'est pas `bar-chart-horizontal` et que les petites parts restent séparées, ou si la trace ne montre aucun graphique produit.
