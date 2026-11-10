---
# Le dernier template annoncé est line-chart ou area-chart. make et update l'affichent sur la
# ligne « template : <id> (<raison>) », compile sur la ligne « Template      : <id> ». Le motif lit
# la trace entière (non tronquée) et refuse un template différent annoncé plus tard.
type: regex
target: trace
pattern: '(?:template : (?:line-chart|area-chart) \(|Template\s{2,}: (?:line-chart|area-chart)\\n)(?![\s\S]*(?:template : (?!(?:line-chart|area-chart) \()[a-z0-9-]+ \(|Template\s{2,}: (?!(?:line-chart|area-chart)\\n)[a-z0-9-]+\\n))'
weight: 1
---
