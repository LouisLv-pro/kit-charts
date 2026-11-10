---
# Le dernier template annoncé est waterfall-chart. make et update l'affichent sur la ligne
# « template : <id> (<raison>) », compile sur la ligne « Template      : <id> ». Le motif lit la
# trace entière (non tronquée) et refuse un template différent annoncé plus tard.
type: regex
target: trace
pattern: '(?:template : waterfall-chart \(|Template\s{2,}: waterfall-chart\\n)(?![\s\S]*(?:template : (?!waterfall-chart \()[a-z0-9-]+ \(|Template\s{2,}: (?!waterfall-chart\\n)[a-z0-9-]+\\n))'
weight: 1
---
