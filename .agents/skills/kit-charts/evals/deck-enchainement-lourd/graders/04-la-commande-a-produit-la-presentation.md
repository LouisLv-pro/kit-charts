---
# La page demandée existe et vient de la commande deck : seule cette commande pose le bloc
# data-kc-deck (une page de make ne l'a pas), et seulement si elle sort en code 0. Le correcteur lit
# la page livrée, pas les fichiers posés à côté : un agent qui range le dossier n'est pas pénalisé.
type: regex
target:
  source: file
  path: presentation/index.html
pattern: '<div class="kc-deck" data-kc-deck\b'
weight: 1
---
