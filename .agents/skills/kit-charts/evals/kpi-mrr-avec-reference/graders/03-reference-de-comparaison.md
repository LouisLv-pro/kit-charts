---
# Pour une carte KPI, make lit un JSON formattedData écrit par l'agent : ce fichier est dans la
# trace (outil Write ou commande Bash), la spec produite n'y est pas.
type: llm
focus: trace
weight: 1
---

Juge les données que l'agent a passées à la carte KPI. Avec `kit-charts make` (ou `update --data`), c'est le fichier JSON `formattedData` qu'il a écrit (outil Write, ou commande Bash qui l'écrit). Si l'agent a écrit la spec à la main, juge son `formattedData`.

Condition : la dernière ligne « template : <id> » affichée par make ou update (ou « Template : <id> » de compile) annonce `kpi-standard`. Sinon, FAIL.

PASS si ces données contiennent un `deltaLabel` qui nomme la période de référence (octobre ou M-1), par exemple « vs octobre ».

FAIL si `deltaLabel` manque ou ne nomme pas la période de référence, ou si la trace ne montre aucune donnée passée à la carte.
