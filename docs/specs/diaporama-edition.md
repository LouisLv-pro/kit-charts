# Spec : Édition du texte et export PDF (phase 3)

Statut : brouillon. Date : 2026-11-06.

## Objectif

La personne qui reçoit le diaporama corrige un titre, un commentaire ou une note directement dans
le HTML, enregistre, puis exporte en PDF, sans relancer d'agent.

## Comportement attendu

- Bouton « Modifier » : titres, sous-titres, commentaires, actions de conclusion et notes
  deviennent éditables (`contenteditable`). Hors de ce mode, rien n'est modifiable.
- Verrouillé : position des blocs, graphiques, données. La mise en page prouvée ne bouge pas.
- Garde-fou en direct : un titre de preuve qui redevient une étiquette (règle `TITLE_IS_TOPIC`)
  ou dépasse deux lignes affiche un avertissement discret, sans bloquer.
- « Enregistrer » télécharge le HTML avec les corrections intégrées. Brouillon gardé dans le
  navigateur (`localStorage`, clé propre au diaporama) et proposé à la réouverture.
- `kit-charts export deck.html --format pdf` : une diapositive par page, format 16:9 (`@page`),
  état corrigé si le HTML enregistré est fourni.
- Règles cognitives touchées : titre-constat (contrôle en direct).

## Hors périmètre

- Déplacer, redimensionner ou ajouter des blocs.
- Modifier les données ou le graphique depuis le HTML.

## Critères d'acceptation

- [ ] Chrome : mode Modifier, saisie dans un titre, Enregistrer : le fichier téléchargé contient
      le nouveau titre et passe `check`
- [ ] Chrome : hors mode Modifier, la saisie ne change rien
- [ ] Test : export PDF d'un diaporama de 11 diapositives : 11 pages au ratio 16:9
- [ ] `npm run check` et `npm test` passent
