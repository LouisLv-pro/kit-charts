# Spec : Compléments du diaporama (phase 5)

Statut : brouillon. Date : 2026-11-06.

## Objectif

Compléter le catalogue de gabarits, réduire encore la charge sur l'ensemble du diaporama, et
permettre de refaire une seule diapositive.

## Comportement attendu

- Gabarits ajoutés : `rangee-kpi` (4 KPI au plus, limites de capacité), `tableau` (valeurs exactes
  à retrouver, adéquation cognitive de Vessey 1991), `annexe` dédiée.
- Miniatures visuelles dans la vue normale.
- Vue orateur : seconde fenêtre (notes, diapositive suivante, chronomètre), synchronisée par
  `BroadcastChannel`.
- Couleur constante d'une entité d'un graphique à l'autre (Lille reste bleue partout), calculée à
  l'échelle du diaporama.
- `glossary` : un CSV `kpi,definition`. Un KPI est défini en sous-titre à sa première apparition
  (pré-entraînement, Mayer). Règle `DECK_UNDEFINED_KPI` si absent du glossaire.
- `audience` : `direction` ou `experts`. Ajuste les seuils (renversement par l'expertise,
  Kalyuga 2003) : moins de densité et plus de définitions pour la direction.
- `duration` (minutes) : plafond de diapositives de preuve (convention : 1 à 2 minutes chacune).
- `kit-charts deck update deck.json --slide N` : refait une diapositive depuis `deck-resolu.json`.
- Galerie des gabarits dans `index.html`.

## Hors périmètre

- L'agent d'analyse (questions, calculs, plan) : projet séparé.

## Critères d'acceptation

À détailler à l'ouverture de la phase.
