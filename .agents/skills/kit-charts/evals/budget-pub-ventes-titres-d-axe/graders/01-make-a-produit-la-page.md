---
# make (ou update) a écrit la page : il affiche « OK <dossier>/index.html », ou
# « ÉCHEC <dossier>/index.html » quand seul le rendu manque (Chrome absent du bac à sable), puis la
# ligne « template : <id> (<raison>) ». Un audit en erreur affiche « ÉCHEC (spec écrite : …) »
# sans page, et ne passe pas. Le motif lit la trace entière (non tronquée).
type: regex
target: trace
pattern: '(?:OK|\u00c9CHEC) [^\s"\\]*index\.html\\ntemplate : [a-z0-9-]+ \('
weight: 1
---
