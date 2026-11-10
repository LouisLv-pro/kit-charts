---
# Dans la demande (copiée par la commande à côté de la page), le champ data pointe le fichier
# analyses.csv lui-même, en chemin relatif ou absolu, et les diapositives citent les deux analyses
# par leur identifiant. Le fichier n'a donc pas été découpé à la main en plusieurs CSV.
type: regex
target:
  source: file
  path: presentation/deck.json
pattern: '^(?=[\s\S]*"data"\s*:\s*"[^"]*analyses\.csv")(?=[\s\S]*"ventes-ville")(?=[\s\S]*"churn-mensuel")'
weight: 1
---
