---
# Juge les titres dans la demande (deck.json, à côté de la page). Un titre de la demande est le
# titre affiché sur la diapositive. Les données ci-dessous recopient celles de scaffold.sh : les
# modifier ensemble.
type: llm
focus:
  source: file
  path: presentation/deck.json
weight: 1
---

Le fichier montré est la demande à partir de laquelle la commande a produit la présentation. Chaque élément des listes `sections[].slides` est une diapositive de preuve : son titre est dans `title`, et l'analyse qu'elle montre dans `analysis` (ou `analyses` quand elle en compare deux).

Ne juge que les titres de ces diapositives. Ignore le titre du diaporama, les titres des sections et la conclusion : ils sont libres.

Données de chaque analyse :

- `ca-2024-ville`, chiffre d'affaires 2024 en k€ : Lille 300, Paris 270, Lyon 225, Nantes 180, Bordeaux 140, Rennes 120, Toulouse 110, Nice 95, Metz 70.
- `ca-2025-ville`, chiffre d'affaires 2025 en k€ : Lille 320, Paris 280, Lyon 240, Nantes 190, Bordeaux 150, Rennes 135, Toulouse 125, Nice 105, Metz 80.
- `marge-mensuelle`, marge de chaque mois de 2025 en % : janvier 18,2 ; février 18,4 ; mars 18,9 ; avril 19,1 ; mai 19,4 ; juin 19,8 ; juillet 20,1 ; août 19,5 ; septembre 20,3 ; octobre 20,6 ; novembre 20,9 ; décembre 21,2.

PASS si le titre de chaque diapositive de preuve est une phrase qui énonce un résultat (par exemple « Lille progresse de 20 k€ en un an »), et si ce résultat est vrai au regard des données de son analyse, ou de ses deux analyses. Un chiffre cité dans le titre est admis.

FAIL si un titre de diapositive de preuve est un simple sujet (par exemple « Chiffre d'affaires par ville »), ou s'il affirme quelque chose que les données contredisent.
