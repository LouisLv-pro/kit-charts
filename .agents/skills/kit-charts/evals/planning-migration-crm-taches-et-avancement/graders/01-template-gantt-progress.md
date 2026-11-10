---
# Le dernier template annoncé est gantt-progress. make et update l'affichent sur la ligne
# « template : <id> (<raison>) », compile sur la ligne « Template      : <id> ». Le motif lit la
# trace entière (non tronquée) et refuse un template différent annoncé plus tard.
type: regex
target: trace
pattern: '(?:template : gantt-progress \(|Template\s{2,}: gantt-progress\\n)(?![\s\S]*(?:template : (?!gantt-progress \()[a-z0-9-]+ \(|Template\s{2,}: (?!gantt-progress\\n)[a-z0-9-]+\\n))'
weight: 1
---
