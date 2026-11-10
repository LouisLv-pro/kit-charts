# Spec : Export PowerPoint (phase 4)

Statut : brouillon. Date : 2026-11-06.

## Objectif

Le diaporama s'exporte en .pptx modifiable dans PowerPoint, avec la marque en masque de
diapositive, le texte en vrai texte et les notes de l'orateur.

## Comportement attendu

- Bibliothèque PptxGenJS (MIT), épinglée à version exacte dans `vendor-pins.js`, chargée
  seulement au clic (ou intégrée avec `--offline`).
- Format `LAYOUT_WIDE` (13,33 × 7,5 pouces) : 1920×1080 px à 144 px par pouce, positions reprises
  telles quelles des gabarits.
- La marque devient un masque (`defineSlideMaster`) : logo, couleurs, police, numéro.
- Titres, commentaires, actions : zones de texte natives. Notes : notes de l'orateur.
- Graphiques : images PNG haute résolution (échelle 2), qui gardent les règles cognitives.
  Templates de la famille `09` : tableaux natifs (`addTable`).
- Deux chemins : bouton « Exporter en PowerPoint » dans le HTML (état corrigé) et
  `kit-charts export deck.html --format pptx` (Chrome headless).
- Avertissement si la police de marque n'est pas une police courante : PowerPoint l'affichera
  seulement si elle est installée.

## Hors périmètre

- Graphiques natifs PowerPoint (option ultérieure, types simples seulement, axe à zéro imposé).

## Critères d'acceptation

- [ ] Test : le .pptx d'un diaporama de 11 diapositives contient 11 diapositives, les titres en
      texte, les notes, une image par graphique (lu dans le XML du zip)
- [ ] Test : les URL de PptxGenJS sont versionnées exactes (garde de `vendor-pins.js`)
- [ ] Navigateur : bouton d'export, fichier téléchargé ouvert sans erreur
- [ ] `npm run check` et `npm test` passent
