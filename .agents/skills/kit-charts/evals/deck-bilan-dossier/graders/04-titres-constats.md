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

- `ventes-ville`, ventes 2025 en k€ : Lille 320, Paris 280, Lyon 240, Nantes 190, Bordeaux 150.
- `ca-mensuel`, chiffre d'affaires de chaque mois de 2025 en k€ : janvier 100, février 102, mars 105, avril 107, mai 109, juin 111, juillet 112, août 110, septembre 114, octobre 116, novembre 118, décembre 121.
- `satisfaction-agences`, satisfaction en % : Roubaix 82, Tourcoing 77, Arras 71, Dunkerque 64.

PASS si le titre de chaque diapositive de preuve est une phrase qui énonce un résultat (par exemple « Lille mène les ventes 2025 »), et si ce résultat est vrai au regard des données de son analyse. Un chiffre cité dans le titre est admis.

FAIL si un titre de diapositive de preuve est un simple sujet (par exemple « Ventes par ville »), ou s'il affirme quelque chose que les données de son analyse contredisent.
