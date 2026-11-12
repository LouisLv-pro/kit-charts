# 0010 : Plancher des textes de graphique en diaporama

Date : 2026-11-10. Statut : acceptée (décidée en autonomie pendant la mission du 2026-11-10, à
relire par Louis).

## Contexte

Dans une diapositive, un graphique est dessiné à demi-taille puis agrandi ×2 (`.kc-chart-zoom`).
L'audit du 2026-11-10 (mode présentation 1920×1080, trois styles) mesure des graduations à 22 px
et des étiquettes de valeur à 20 px à l'écran. Le diaporama impose 24 px au moins à son propre
texte courant (`text`). `docs/specs/diaporama.md` (§ 3 et critères) ne demandait que 18 px aux
graduations. Un spectateur au fond de la salle lit le titre, pas les chiffres du graphique. Le
style `projection`, fait pour la salle obscure, avait les mêmes tailles que les autres.

## Décision

- Chaque style porte un plancher dans `style.json` : `"chart": { "minFontPx": N }`, en px
  effectifs à l'écran. `editorial` et `institutionnel` : 24. `projection` : 28.
- Le script injecté par `deck-style.js` (`browserScript`) l'applique, dans la diapositive
  seulement, aux graduations, titres d'axe, libellés du radar (`pointLabels`), légende et
  étiquettes de valeur du greffon `kitChartsDataLabels`. Une police donnée par une fonction est
  enveloppée. Taille dans le graphique = plancher / zoom (12 px, 14 px en `projection`).
- Seul un texte sous le plancher grossit, exactement jusqu'au plancher. Un texte déjà au-dessus
  garde sa taille. Le zoom (×2) et la géométrie des zones ne changent pas.
- Un `style.json` sans plancher valide arrête la compilation avec un message qui nomme le fichier
  et donne un exemple.
- Le plancher de 18 px de `docs/specs/diaporama.md` devient celui du style.
- Correctif du 2026-11-12. Un axe à borne écrite (échelle commune d'une comparaison, posée par
  `compile-chart.js` après la création du graphique) reçoit `ticks.includeBounds: false`, dans le
  crochet `beforeUpdate` du même script. Sans cela, la police plus grande fait passer Chart.js à
  un pas plus grand (50 puis 100), et il ajoute la borne hors pas : sur `complet`,
  `institutionnel`, diapositive 7, « 450 » s'affichait à 31 px de « 400 » (écart normal 62 px).
  L'axe garde sa borne, sans graduation dessus, comme avant le plancher. Un template qui fixe
  lui-même `includeBounds` garde son choix.

## Raisons

- Une valeur du style plutôt qu'un nombre dans le code : `projection` a besoin de plus, et un
  futur style pourra choisir le sien.
- Le script du diaporama plutôt que les templates ou `themes/theme-tokens.js` : hors diaporama,
  rien ne change, et les 584 snapshots ne bougent pas.
- Options écartées. Augmenter le zoom : la géométrie des zones et toutes les mises en page des
  styles bougeraient. Multiplier tous les textes par un facteur : les textes déjà lisibles
  grossiraient pour rien et prendraient de la place.

## Conséquences

- Mesures après (px à l'écran) : graduations, étiquettes de valeur, légende, titres d'axe et
  libellés du radar à 24 px (`editorial`, `institutionnel`) et 28 px (`projection`).
- Limites mesurées sur un diaporama d'essai (barres groupées, courbes multiples, 12 mois en
  courbe, 12 produits en barres horizontales, nuage de points, radar, barres empilées,
  comparaison de courbes multiples) :
  - Les textes dessinés à la main par un template, avec une taille écrite dans son code, restent
    sous le plancher : étiquettes de fin de courbe de `multi-line-chart` (24 px, 22 px dans une
    comparaison), étiquettes de valeur du radar (20 px), totaux de `stacked-bar-chart` (22 px).
    Le correctif est dans ces templates, hors de cette décision.
  - Barres empilées : une étiquette de segment qui ne tient plus dans son segment est masquée par
    le greffon (13 étiquettes avant, 12 après ; 15 et 14 en `institutionnel`).
  - Douze mois en courbe : aucune graduation sautée, mais les libellés pivotent (0° à 19° en
    `projection`, 26° à 28° en `institutionnel`, 0° en `editorial`).
  - Aucune graduation de catégorie sautée, aucun canvas hors de sa zone, aucun chevauchement
    nouveau d'étiquettes de valeur.
- Sur `complet` et `long`, trois styles, les 60 axes des 30 graphiques de preuve affichent les
  mêmes graduations qu'avant le plancher.
- Le zoom vaut 2 à trois endroits : `diaporama.css`, `_moteur/moteur.js` et `CHART_ZOOM` de
  `deck-style.js`. Les trois changent ensemble.
- Revenir en arrière : retirer `withFloor`, `floored`, `MIN`, le bloc des étiquettes de valeur et
  le crochet `beforeUpdate` du script de `deck-style.js` (`withFamily` reprend sa place), retirer `chart` des trois
  `style.json`, et remettre « au moins 18 px » dans `docs/specs/diaporama.md`. Le test
  `test/textes-graphiques-tests-chrome.js` tombe alors en rouge, comme attendu.
