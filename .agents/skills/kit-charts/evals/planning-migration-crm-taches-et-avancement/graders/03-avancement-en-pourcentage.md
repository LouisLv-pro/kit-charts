---
# Avec make, la spec n'apparaît pas dans la trace. Le correcteur juge la colonne d'avancement du
# fichier passé à make (make la recopie dans le champ progress des tâches).
type: llm
focus: trace
weight: 1
---

Juge l'avancement des tâches dans les données que l'agent a passées au planning : la colonne d'avancement du fichier écrit pour `kit-charts make` (outil Write, ou commande Bash qui l'écrit), ou le champ `progress` des tâches si l'agent a écrit la spec à la main.

Condition : la dernière ligne « template : <id> » affichée par make ou update (ou « Template : <id> » de compile) annonce `gantt-progress`. Sinon, FAIL : avec un autre template, make n'écrit pas de champ `progress`.

PASS si l'avancement est exprimé en pourcentage de 0 à 100 : Cadrage 100, Nettoyage des données 80, Paramétrage du CRM 45, Reprise des données 10, Formation et Bascule 0 (un signe « % » après le nombre est admis).

FAIL si l'avancement est en fraction (0.8, 0.45), si une valeur diffère, ou si la trace ne montre aucune donnée passée au planning.
