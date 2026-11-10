---
# Avec make, la spec (formattedData) n'apparaît pas dans la trace. Le correcteur juge les données
# passées à make : des observations brutes (catégories répétées, ou une colonne par groupe)
# donnent un seul dataset dont data a un tableau par groupe, dans l'ordre des labels.
type: llm
focus: trace
weight: 1
---

Juge les données que l'agent a passées au graphique. Avec `kit-charts make` (ou `update --data`), ce sont le fichier de données qu'il a écrit (outil Write, ou commande Bash qui l'écrit) et les options de l'appel : make range les observations brutes en un seul dataset, avec un tableau d'observations par groupe, dans l'ordre des labels. Si l'agent a écrit la spec à la main, juge `formattedData`.

Condition : la dernière ligne « template : <id> » affichée par make ou update (ou « Template : <id> » de compile) annonce `violin-plot`. Sinon, FAIL : avec un autre template (box-plot par exemple), make range les mêmes données autrement.

PASS si le graphique a exactement 4 groupes, un par entrepôt (Gonesse, Saint-Priest, Lesquin, Vitrolles, dans n'importe quel ordre), chaque groupe recevant les délais de son propre entrepôt : le fichier passé à make associe chaque délai à son entrepôt, ou la spec a un seul dataset dont `data` a 4 tableaux, le i-ème correspondant au i-ème entrepôt de `formattedData.labels`.

FAIL si les données font plusieurs datasets, un nombre de groupes différent de 4, mélangent les délais de deux entrepôts, ou si la trace ne montre aucune donnée passée au graphique.
