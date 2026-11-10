---
# Avec make, la spec (datasets[0].data) n'apparaît pas dans la trace. make lit un tableau total de
# départ, variations signées, total d'arrivée, et en tire une barre par ligne, dans l'ordre. Le
# correcteur juge le fichier passé à make.
type: llm
focus: trace
weight: 1
---

Juge les données que l'agent a passées au pont. Avec `kit-charts make` (ou `update --data`), c'est le fichier qu'il a écrit (outil Write, ou commande Bash qui l'écrit) : make en tire une barre par ligne, dans l'ordre, et écrit les totaux en paire [0, total]. Si l'agent a écrit la spec à la main, juge `datasets[0].data`.

Condition : la dernière ligne « template : <id> » affichée par make ou update (ou « Template : <id> » de compile) annonce `waterfall-chart`. Sinon, FAIL : avec un autre template, make range les mêmes données autrement.

PASS si le pont compte 7 barres, la première étant le total 18,6 (EBIT 2024) et la dernière le total 17,4 (EBIT 2025) : un fichier de 7 lignes dans cet ordre passé à make, ou une spec dont `datasets[0].data` a 7 éléments commençant par 18.6 et finissant par 17.4, chacun en nombre seul ou en paire [0, total].

FAIL si le nombre de barres n'est pas 7, si un total manque ou n'est pas à sa place, ou si la trace ne montre aucune donnée passée au pont.
