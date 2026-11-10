---
# Avec make, la spec (formattedData.datasets) n'apparaît pas dans la trace. Le correcteur juge les
# données passées à make : une ligne par agence avec ses deux valeurs donne, après transposition
# pour slope-chart, un dataset par agence.
type: llm
focus: trace
weight: 1
---

Juge les données que l'agent a passées au graphique. Avec `kit-charts make` (ou `update --data`), ce sont le fichier de données qu'il a écrit (outil Write, ou commande Bash qui l'écrit) et les options de l'appel. Pour `slope-chart`, make transpose un tableau à une ligne par agence : chaque ligne devient un dataset dont `data` vaut [valeur 2023, valeur 2025]. Si l'agent a écrit la spec à la main, juge `formattedData.datasets`.

Condition : la dernière ligne « template : <id> » affichée par make ou update (ou « Template : <id> » de compile) annonce `slope-chart`. Sinon, FAIL : avec un autre template, make range les mêmes données autrement.

PASS si le graphique a 7 lignes, une par agence, chacune avec [valeur 2023, valeur 2025] (Lille [68, 84], Marseille [74, 70]) : le fichier passé à make a une ligne par agence avec ses deux valeurs, ou la spec a 7 datasets de cette forme.

FAIL si les données font une série par année (un dataset 2023 et un dataset 2025), s'il manque une agence, ou si la trace ne montre aucune donnée passée au graphique.
