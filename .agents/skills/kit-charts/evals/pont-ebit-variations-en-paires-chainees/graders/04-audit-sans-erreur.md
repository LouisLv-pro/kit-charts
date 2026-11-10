---
# make audite lui-même la page (les mêmes règles que validate-chart.js, dont
# SCHEMA_FORMATTED_DATA) et affiche « audit : N erreur(s), M avertissement(s) ». Le dernier audit
# affiché doit compter 0 erreur. Un rendu indisponible (Chrome absent du bac à sable) n'est pas
# une erreur d'audit. Une compilation réussie par compile (ancien parcours) est aussi acceptée.
type: regex
target: trace
pattern: 'audit : 0 erreur\(s\)(?![\s\S]*audit : [1-9][0-9]* erreur\(s\))|COMPILATION DATAVIZ RÉUSSIE'
weight: 1
---
