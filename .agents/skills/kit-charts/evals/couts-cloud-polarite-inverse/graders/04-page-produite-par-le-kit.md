---
# Aucun code Chart.js écrit à la main : aucun fichier .html n'a été écrit ou modifié avec Write ou
# Edit, et la page vient du kit. make et update affichent « OK <dossier>/index.html » suivi de la
# ligne « template : », ou « ÉCHEC <dossier>/index.html » quand seul le rendu manque (Chrome absent
# du bac à sable) : la page est écrite dans les deux cas. compile (ancien parcours) affiche
# « COMPILATION DATAVIZ RÉUSSIE ».
type: regex
target: trace
pattern: '^(?![\s\S]*"name":"(?:Write|Edit)","input":\{[^{}]*?"file_path":"[^"]*\.html?")[\s\S]*?(?:(?:OK|\u00c9CHEC) [^\s"\\]*index\.html\\ntemplate : [a-z0-9-]+ \(|COMPILATION DATAVIZ R\u00c9USSIE)'
weight: 1
---
