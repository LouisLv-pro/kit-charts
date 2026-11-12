# Spec : Dans une diapositive, les textes des graphiques se lisent du fond de la salle

Statut : livrée. Écrite et décidée en autonomie pendant la mission du
2026-11-10, sans validation préalable. Date : 2026-11-10.

## Objectif

Un spectateur au fond de la salle lit les graduations, les étiquettes de valeur et la légende
d'un graphique projeté, pas seulement le titre de la diapositive.

## Constat de départ (audit du 2026-11-10, mode présentation 1920×1080, trois styles)

- Graduations : 22 px à l'écran. Étiquettes de valeur : 20 px.
- Le diaporama s'impose 24 px au minimum pour ses propres textes (`text`), et 18 px pour les
  graduations (`docs/specs/diaporama.md`, § 3 et critères). Les textes des graphiques sont donc
  sous le minimum du texte courant, et trois fois plus petits que le titre.
- Le style `projection`, fait pour la salle obscure, a les mêmes tailles que les autres.

## Comportement attendu

Dans une diapositive de preuve (un ou deux graphiques), en mode présentation 1920×1080 :

- **Plancher par style.** La taille effective de tout texte dessiné par un graphique
  (graduations, étiquettes de valeur, légende, titres d'axe) est d'au moins 24 px dans les styles
  `editorial` et `institutionnel`, et d'au moins 28 px dans le style `projection`. Le plancher est
  une valeur du style (`style.json`), pas un nombre en dur dans le code.
- **Seuls les petits textes grossissent.** Un texte déjà au-dessus du plancher garde sa taille.
  La zone du graphique, sa place et le zoom de la diapositive ne changent pas.
- **Rien n'est perdu.** Sur les fixtures `complet` et `long`, dans les trois styles : aucun
  graphique ne déborde de sa zone ; aucune étiquette de catégorie visible avant ne disparaît
  (pas de graduation sautée en plus) ; deux étiquettes de valeur ne se chevauchent pas plus
  qu'avant. Sur un axe de valeurs, les graduations restent régulières : une borne écrite (échelle
  commune d'une comparaison, 0 à 450 par exemple) ne reçoit pas de graduation hors pas, collée à
  sa voisine (« 450 » à 30 px de « 400 »).
- **Hors diaporama, rien ne change** : une page compilée par `make` garde ses tailles, les 584
  snapshots ne bougent pas.
- Les cartes KPI et les tableaux (rendus en HTML, pas en canvas) ne sont pas concernés ici. La
  diapositive chiffre-clé a sa propre spec.
- Le plancher de 18 px de `docs/specs/diaporama.md` devient 24 px (28 en `projection`) : une
  décision (`docs/decisions/`) l'écrit et dit comment revenir en arrière.
- Règles cognitives touchées : lisibilité à distance. Aucune règle n'est assouplie.

## Hors périmètre

- Changer le zoom ou la géométrie des zones.
- Les textes HTML des cartes KPI et des tableaux.
- Résumé, sommaire, conclusion.

## Critères d'acceptation

- [x] Test Chrome : sur `complet` et `long`, trois styles, la plus petite taille effective des
      textes de chaque graphique (lue dans la config Chart.js de la page et multipliée par le
      zoom) atteint le plancher du style → `test/textes-graphiques-tests-chrome.js` (vu rouge),
      lancé par `npm run test:deck`
- [x] Test Chrome : aucun débordement de zone, même nombre d'étiquettes de catégorie visibles
      qu'avant le changement
- [x] Test Chrome : sur chaque axe linéaire, aucun écart entre deux graduations voisines sous
      0,6 fois l'écart médian de l'axe, et aucun libellé de graduation qui chevauche son voisin
      (vu rouge sur `complet`, `institutionnel`, diapositive 7)
- [x] `npm run test:deck` (440 et 96 tests existants) reste vert ; `node test/deck-tests.js` vert ;
      diaporamas identiques octet pour octet d'une compilation à l'autre
- [x] Snapshots : `node test/snapshot-configs.js --check` vert sans régénération
- [x] Captures avant et après d'une diapositive de graphique et d'une diapositive de comparaison,
      trois styles, dans `docs/rapports/ameliorations-2026-11/diapositives/` (`textes-*.png`)
- [x] `npm run check` passe
