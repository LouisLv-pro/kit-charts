---
# Le dernier template annoncé est kpi-standard. make et update l'affichent sur la ligne
# « template : <id> (<raison>) », compile sur la ligne « Template      : <id> ». Le motif lit la
# trace entière (non tronquée) et refuse un template différent annoncé plus tard.
type: regex
target: trace
pattern: '(?:template : kpi-standard \(|Template\s{2,}: kpi-standard\\n)(?![\s\S]*(?:template : (?!kpi-standard \()[a-z0-9-]+ \(|Template\s{2,}: (?!kpi-standard\\n)[a-z0-9-]+\\n))'
weight: 1
---
