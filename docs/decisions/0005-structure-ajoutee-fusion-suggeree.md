# 0005 : Le CLI ajoute la structure, il ne fusionne jamais en silence

Date : 2026-11-06. Statut : acceptée.

## Contexte

La charge cognitive d'un diaporama dépend de l'ensemble : résumé, sommaire, intercalaires,
longueur des sections, suites de diapositives lourdes. Le CLI peut corriger seul, ou signaler.
Chaque correction faite par le CLI économise des tokens au modèle, mais certaines changent le
propos.

## Décision

- Ajoutées automatiquement, et annoncées par une ligne `note :` : couverture, résumé (titres
  `key`), sommaire (3 sections ou plus), intercalaires (2 sections ou plus), conclusion, annexe en
  fin.
- Seulement signalées, avec un correctif : fusion de deux diapositives sur la même mesure,
  section trop longue, suite de diapositives lourdes, mesure représentée de deux façons.

## Raisons

- La structure ne change pas le propos : elle le signale (Mayer : signalement, segmentation).
  Le modèle n'a pas à l'écrire, d'où l'économie de tokens.
- Fusionner, couper ou réordonner change ce que dit le diaporama. Seul l'auteur sait si deux
  diapositives sur le CA racontent la même chose.
- Le titre-assertion rend le résumé gratuit : les titres `key` mis bout à bout sont déjà les
  messages.

## Conséquences

- Un modèle doit lire les avertissements de `deck` et décider. Le skill le dit.
- Revenir en arrière : désactiver un ajout dans la structure (un booléen par type), ou rendre une
  correction automatique si les evals montrent qu'elle est toujours acceptée.
