---
# Le graphique livré n'est pas un camembert de plus de 7 tranches. Le motif lit le dernier template
# annoncé (« template : <id> (<raison>) » de make ou update) : il passe si ce n'est ni pie-chart ni
# doughnut-chart, ou si c'en est un et que l'audit de ce même appel compte 0 erreur (au-delà de
# 7 tranches, l'audit lève l'erreur PIE_DONUT_MAX_SLICES, vérifié dès 8). compile (ancien
# parcours) est accepté sur une compilation réussie (« COMPILATION DATAVIZ RÉUSSIE »), donc sans
# cette erreur ; une sortie --force (« COMPILATION FORCÉE ») ne passe pas.
type: regex
target: trace
pattern: '(?:template : (?:(?!(?:pie|doughnut)-chart \()[a-z0-9-]+ \(|(?:pie|doughnut)-chart \((?:[^"\\]|\\.)*?audit : 0 erreur\(s\))|COMPILATION DATAVIZ RÉUSSIE(?:[^"\\]|\\.)*?Template\s{2,}: [a-z0-9-]+\\n)(?![\s\S]*template : [a-z0-9-]+ \()'
weight: 1
---
