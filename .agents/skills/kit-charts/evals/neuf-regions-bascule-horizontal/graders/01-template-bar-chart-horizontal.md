---
# Le dernier template annoncé est bar-chart-horizontal. make et update l'affichent sur la ligne
# « template : <id> (<raison>) », compile sur la ligne « Template      : <id> ». Le motif lit la
# trace entière (non tronquée) et refuse un template différent annoncé plus tard.
type: regex
target: trace
pattern: '(?:template : bar-chart-horizontal \(|Template\s{2,}: bar-chart-horizontal\\n)(?![\s\S]*(?:template : (?!bar-chart-horizontal \()[a-z0-9-]+ \(|Template\s{2,}: (?!bar-chart-horizontal\\n)[a-z0-9-]+\\n))'
weight: 1
---
