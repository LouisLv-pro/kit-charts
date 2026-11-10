---
# Les deux années ne sont pas additionnées : le dernier template annoncé par make ou update
# (« template : <id> (<raison>) ») n'est pas un template empilé. Même liste que le script
# docs/rapports/ameliorations-2026-11/evals/juger-cible.js, qui juge la dernière spec écrite.
type: regex
target: trace
pattern: 'template : (?!(?:stacked-bar-chart|stacked-bar-100|stacked-area-chart|stacked-total-line|streamgraph) \()[a-z0-9-]+ \((?![\s\S]*template : [a-z0-9-]+ \()'
weight: 1
---
