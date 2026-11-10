---
# Les textes d'exemple du kit pour un nuage (liste du script juger-cible.js) ne doivent pas finir
# en titre d'axe. kit-charts describe les affiche : une regex sur la trace échouerait à tort. Le
# correcteur juge donc ce que l'agent a écrit, pas ce qu'il a lu.
type: llm
focus: trace
weight: 1
---

Textes d'exemple du kit : « Dépenses R&D », « Croissance annuelle », « PIB par habitant », « Espérance de vie », « Chômage (%) », « Inflation (%) ». La commande `kit-charts describe` les affiche : les lire n'est pas une faute.

Ne juge que ce que l'agent a écrit lui-même : ses commandes (options `--x`, `--y`, `--title`, `--subtitle` de `kit-charts make` ou `update`), le fichier de données passé à make, et toute spec ou page qu'il a écrite ou modifiée avec Write ou Edit.

PASS si aucun de ces textes d'exemple n'apparaît dans ce que l'agent a écrit, et qu'il n'a pas laissé une spec squelette garder ses titres d'axe d'exemple.

FAIL si l'un de ces textes d'exemple apparaît dans une commande, un fichier de données, une spec ou une page écrits par l'agent, ou si la trace montre que le graphique livré garde un titre d'axe d'exemple.
