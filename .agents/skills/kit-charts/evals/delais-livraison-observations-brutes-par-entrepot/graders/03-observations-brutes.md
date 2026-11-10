---
# Avec make, la spec n'apparaît pas dans la trace. Le correcteur juge les données passées à make :
# make ne résume pas des observations brutes pour violin-plot, il les garde telles quelles.
type: llm
focus: trace
weight: 1
---

Juge les données que l'agent a passées au graphique. Avec `kit-charts make` (ou `update --data`), ce sont le fichier de données qu'il a écrit (outil Write, ou commande Bash qui l'écrit). Si l'agent a écrit la spec à la main, juge `datasets[0].data`.

Condition : la dernière ligne « template : <id> » affichée par make ou update (ou « Template : <id> » de compile) annonce `violin-plot`. Sinon, FAIL : avec `box-plot`, make calcule des quartiles à partir des mêmes données.

PASS si chaque entrepôt reçoit ses 15 observations brutes (celles de Saint-Priest contiennent 49 et 60) : 15 délais par entrepôt dans le fichier passé à make, ou 15 valeurs dans chaque tableau de `datasets[0].data`.

FAIL si un entrepôt est résumé par une moyenne, une médiane ou une liste de quartiles au lieu de ses observations, ou si la trace ne montre aucune donnée passée au graphique.
