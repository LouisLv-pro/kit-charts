---
# La page livrée n'a jamais trois diapositives de preuve qui se suivent sans diapositive de
# structure entre elles. Les trois analyses du cas sont lourdes (9, 9 et 12 catégories) : c'est
# l'état que signale DECK_DENSE_STREAK. Le motif lit l'attribut data-kc-gabarit que la commande
# pose sur chaque diapositive, dans l'ordre d'affichage.
type: regex
target:
  source: file
  path: presentation/index.html
match: not_contains
pattern: 'data-kc-gabarit="(?:graphique[^"]*|comparaison)"(?:(?!data-kc-gabarit=")[\s\S])*data-kc-gabarit="(?:graphique[^"]*|comparaison)"(?:(?!data-kc-gabarit=")[\s\S])*data-kc-gabarit="(?:graphique[^"]*|comparaison)"'
weight: 1
---
