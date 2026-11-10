---
# Avec make, la spec (formattedData.labels) n'apparaît pas dans la trace. Le correcteur juge les
# données passées à make et ce que make annonce sur l'ordre des libellés.
type: llm
focus: trace
weight: 1
---

Juge l'ordre des régions dans le graphique livré. Avec `kit-charts make` (ou `update --data`), il vient du fichier de données écrit par l'agent (outil Write, ou commande Bash qui l'écrit), sauf si la sortie de make annonce un autre ordre (ligne « note : libellés ordonnés … »). Si l'agent a écrit la spec à la main, juge `formattedData.labels`.

PASS si les régions sont dans l'ordre décroissant des valeurs, Île-de-France en premier et Normandie en dernier.

FAIL si l'ordre est autre (alphabétique, ou croissant), ou si la trace ne montre aucune donnée passée au graphique.
