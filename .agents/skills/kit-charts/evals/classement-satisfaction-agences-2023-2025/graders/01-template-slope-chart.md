---
# Le dernier template annoncé est slope-chart. make et update l'affichent sur la ligne
# « template : <id> (<raison>) », compile sur la ligne « Template      : <id> ». Le motif lit la
# trace entière (non tronquée) et refuse un template différent annoncé plus tard.
type: regex
target: trace
pattern: '(?:template : slope-chart \(|Template\s{2,}: slope-chart\\n)(?![\s\S]*(?:template : (?!slope-chart \()[a-z0-9-]+ \(|Template\s{2,}: (?!slope-chart\\n)[a-z0-9-]+\\n))'
weight: 1
---
