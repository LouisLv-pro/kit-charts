---
# Avec make, la spec (datasets[0].tasks, todayWeek) n'apparaît pas dans la trace. make repère un
# planning (colonnes début, fin, avancement) et en tire datasets[0].tasks ; --today N donne
# todayWeek. Le correcteur juge le fichier passé à make et l'option --today.
type: llm
focus: trace
weight: 1
---

Juge les données que l'agent a passées au planning. Avec `kit-charts make` (ou `update --data`), ce sont le fichier qu'il a écrit (outil Write, ou commande Bash qui l'écrit) et les options de l'appel : make transforme chaque ligne qui a un début, une fin et un avancement en une tâche de `datasets[0].tasks` (label, start, end, progress), et l'option `--today 7` donne `todayWeek` 7. Si l'agent a écrit la spec à la main, juge `datasets[0]`.

Condition : la dernière ligne « template : <id> » affichée par make ou update (ou « Template : <id> » de compile) annonce `gantt-progress`. Sinon, FAIL : avec un autre template, make n'écrit pas de tâches.

PASS si le planning a 6 tâches portant chacune un libellé, une semaine de début, une semaine de fin et un avancement, et si la semaine du jour vaut 7 : un fichier de 6 lignes de ce type passé à make avec `--today 7`, ou une spec dont `datasets[0].tasks` a 6 objets de ce type et `datasets[0].todayWeek` vaut 7, sans tâches encodées dans `datasets[0].data`.

FAIL si une tâche manque, si la semaine du jour n'est pas 7 ou n'est pas donnée, si les tâches sont encodées comme des barres simples dans `data`, ou si la trace ne montre aucune donnée passée au planning.
