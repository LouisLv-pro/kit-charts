---
# Le dernier template annoncé est violin-plot. make et update l'affichent sur la ligne
# « template : <id> (<raison>) », compile sur la ligne « Template      : <id> ». Le motif lit la
# trace entière (non tronquée) et refuse un template différent annoncé plus tard.
type: regex
target: trace
pattern: '(?:template : violin-plot \(|Template\s{2,}: violin-plot\\n)(?![\s\S]*(?:template : (?!violin-plot \()[a-z0-9-]+ \(|Template\s{2,}: (?!violin-plot\\n)[a-z0-9-]+\\n))'
weight: 1
---
