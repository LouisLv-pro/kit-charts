---
# Juge les titres dans la demande (deck.json), que le correcteur 03 exige déjà à côté de la page.
# Un titre de la demande est le titre affiché sur la diapositive. Les données ci-dessous recopient
# celles de scaffold.sh : les modifier ensemble.
type: llm
focus:
  source: file
  path: presentation/deck.json
weight: 1
---

Le fichier montré est la demande à partir de laquelle la commande a produit la présentation. Chaque élément des listes `sections[].slides` est une diapositive de preuve : son titre est dans `title`, et l'analyse qu'elle montre dans `analysis` (ou `analyses` quand elle en compare deux).

Ne juge que les titres de ces diapositives. Ignore le titre du diaporama, les titres des sections et la conclusion : ils sont libres.

Données de chaque analyse :

- `ventes-ville`, ventes en k€ : Lille 120, Paris 300, Lyon 200.
- `churn-mensuel`, taux de clients perdus de chaque mois en % : janvier 2,5 ; février 2,1 ; mars 1,8 ; avril 1,6.

PASS si le titre de chaque diapositive de preuve est une phrase qui énonce un résultat (par exemple « Paris vend plus que Lille et Lyon »), et si ce résultat est vrai au regard des données de son analyse. Un chiffre cité dans le titre est admis.

FAIL si un titre de diapositive de preuve est un simple sujet (par exemple « Ventes par ville »), ou s'il affirme quelque chose que les données de son analyse contredisent.
