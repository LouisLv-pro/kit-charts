---
# La demande (copiée par la commande à côté de la page) désigne le dossier analyses/ dans son champ
# data et cite les trois analyses par leur nom de fichier sans extension. Les chiffres viennent
# donc des fichiers, pas d'une recopie.
type: regex
target:
  source: file
  path: presentation/deck.json
pattern: '^(?=[\s\S]*"data"\s*:\s*"[^"]*analyses/?")(?=[\s\S]*"ventes-ville")(?=[\s\S]*"ca-mensuel")(?=[\s\S]*"satisfaction-agences")'
weight: 1
---
