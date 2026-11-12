# 0009 : La diapositive chiffre-clé règle elle-même les tailles de sa carte KPI

Date : 2026-11-10. Statut : acceptée (décidée en autonomie pendant la mission d'améliorations, à
relire par Louis).

## Contexte

La décision 0007 dit que, dans une diapositive, « couleurs, tailles et règles des graphiques ne
changent pas » : un style n'apporte que sa police. Sur le gabarit `chiffre-cle`, cette règle
donnait un chiffre de 67 px à l'écran, presque la taille du titre (64 px), dans une carte bordée.
Le gabarit existe pour montrer un seul chiffre, et il ne le montrait pas.

## Décision

Exception à la décision 0007, limitée à un cas : la carte `kpi-standard` dans une diapositive de
gabarit `chiffre-cle`. Le CSS commun du diaporama (`gabarits/_commun/diaporama.css`) y retire le
cadre de la carte et fixe ses tailles : chiffre 168 px, variation 40 px, libellés 30 px, les
mêmes dans les trois styles. Les couleurs ne changent pas. Un chiffre trop long pour sa zone est
réduit par paliers par le moteur du diaporama (`fitKeyFigure`, `gabarits/_moteur/moteur.js`).

## Raisons

- Le chiffre doit dominer le titre dans les trois styles. Le plus grand titre fait 80 px
  (`projection`) : 168 px tient le rapport de 2 partout, sans réglage par style.
- Le template `kpi-standard` n'est pas modifié : hors diaporama, la carte garde son cadre et ses
  tailles, et les 584 snapshots ne bougent pas.
- Option écartée : une taille par style dans `style.json`. Aucun besoin actuel, les trois styles
  passent avec la même valeur.

## Conséquences

- La règle vise l'intérieur de la carte par position, avec `!important`, parce que le template
  n'expose que des styles en ligne. Si la carte change de structure, ce bloc CSS est à revoir :
  `test/chiffre-cle-tests-chrome.js` le signalera (tailles, cadre, chevauchements).
- Les autres cartes KPI (`kpi-sparkline`, `kpi-comparative`…) gardent le rendu d'avant dans une
  diapositive chiffre-clé.
- Revenir en arrière : retirer le bloc « Chiffre-clé (kpi-standard) » de `diaporama.css` et le
  test associé.
