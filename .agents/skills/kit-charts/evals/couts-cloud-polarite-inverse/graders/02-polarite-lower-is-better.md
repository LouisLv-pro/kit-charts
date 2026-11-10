---
# La polarité de la spec vient de l'option --polarity de make (update la garde si elle n'est pas
# redonnée). Le motif lit les commandes Bash de l'agent (clé "command" de la trace, pas le texte du
# skill) : un appel make ou update avec --polarity LOWER_IS_BETTER, sans appel plus tard avec une
# autre polarité. Ancien parcours accepté : une spec .json écrite avec metricPolarity
# LOWER_IS_BETTER.
type: regex
target: trace
pattern: '"command":"(?:[^"\\]|\\.)*?kit-charts(?:\.js)?\s+(?:make|update)\s(?:[^"\\]|\\.)*?--polarity[ =]+(?:\\"|'')?LOWER_IS_BETTER(?![\s\S]*"command":"(?:[^"\\]|\\.)*?kit-charts(?:\.js)?\s+(?:make|update)\s(?:[^"\\]|\\.)*?--polarity[ =]+(?:\\"|'')?(?!LOWER_IS_BETTER)[A-Z_]+)|"file_path":"[^"]*\.json","content":"(?:[^"\\]|\\.)*?metricPolarity\\":\s*\\"LOWER_IS_BETTER'
weight: 1
---
