# Spec : La diapositive chiffre-clé met le chiffre en valeur

Statut : livrée. Écrite et décidée en autonomie pendant la mission du
2026-11-10, sans validation préalable. Date : 2026-11-10.

## Objectif

Sur une diapositive chiffre-clé, le spectateur au fond de la salle lit d'abord le chiffre, puis
sa variation, puis le commentaire.

## Constat de départ (audit du 2026-11-10, fixture `complet`, diapositive 8, trois styles)

- Le chiffre « 148 500 » fait 68 px de haut à l'écran, presque la taille du titre (64 px). Rien
  ne le distingue du reste.
- Il est enfermé dans une carte bordée, comme dans une page de tableau de bord. Les autres
  graphiques d'une diapositive n'ont pas de carte.
- Le contenu s'arrête vers y = 600 sur 1080 : la moitié basse de la diapositive est vide.
- Le libellé de la carte (« MRR 2026 ») est en petites capitales grises, loin du chiffre.

## Comportement attendu

Dans une diapositive de gabarit `chiffre-cle`, pour les trois styles (`editorial`,
`institutionnel`, `projection`), en mode présentation 1920×1080 :

- **Le chiffre domine.** Sa taille de police effective est au moins 2 fois celle du titre de la
  diapositive, et au moins 150 px.
- **Pas de carte.** Aucune bordure, aucun fond, aucune ombre autour de la carte KPI : le chiffre
  est posé sur la diapositive, comme les autres graphiques.
- **Le bloc occupe la diapositive.** Le centre vertical du chiffre est entre 45 % et 65 % de la
  hauteur de la diapositive. Il ne reste pas de moitié vide.
- **La variation reste lisible.** Le badge de variation (« +12,4 % ») fait au moins 40 px de
  police effective, garde sa couleur de polarité et sa flèche, et se lit à côté ou juste sous le
  chiffre, à moins de 120 px de lui.
- **Le libellé de la mesure** (« MRR 2026 ») et le texte de comparaison (« vs octobre ») font au
  moins 28 px.
- **Rien ne déborde ni ne se chevauche** : le chiffre, le badge, le commentaire, le titre, le
  pied et le numéro de page ne se recouvrent pas, y compris avec un chiffre long (« 1 248 500 € »)
  et un commentaire de trois lignes.
- **Formes longues** (« −123 456 789,12 € », unité « € par client actif et par mois », note de
  bas de carte de deux lignes, ou les trois ensemble) : rien ne sort de la zone du graphique ni
  ne recouvre le commentaire, le titre, le pied ou le numéro. L'unité passe sous le chiffre quand
  elle ne tient pas à droite. Le chiffre n'est jamais coupé ni tronqué : quand il ne tient pas
  dans la zone, le moteur du diaporama réduit sa police par paliers de 8 px jusqu'à ce que tout
  tienne. Il garde ainsi 2 fois le titre dès que c'est possible. Seul le cumul des trois formes
  peut le faire descendre jusqu'à 1,5 fois le titre (en `projection`, titre de 80 px). Les
  chiffres courts (« 148 500 € », « 1 248 500 € ») gardent 168 px.
- Les autres gabarits ne changent pas : les captures et mesures des autres diapositives de la
  fixture `complet` sont identiques.
- Le template `kpi-standard` n'est pas modifié : hors diaporama, la carte KPI garde sa bordure et
  ses tailles. Les 584 snapshots ne bougent pas.
- Règles cognitives touchées : saillance (Kosslyn), un message par diapositive. Contraste WCAG
  inchangé (mêmes couleurs).

## Hors périmètre

- Les autres cartes KPI (`kpi-sparkline`, `kpi-comparative`…) dans une diapositive chiffre-clé :
  elles gardent leur rendu actuel si la règle ne s'y applique pas proprement. Le cas est noté
  dans le rapport.
- La taille des textes dans les autres graphiques (piste séparée).
- Résumé, sommaire, conclusion.

## Critères d'acceptation

- [x] Test Chrome : sur la fixture `complet`, dans les 3 styles, les mesures ci-dessus (tailles
      effectives, absence de bordure, position verticale, distances, aucun chevauchement) →
      `test/chiffre-cle-tests-chrome.js` (vu rouge), lancé par `npm run test:deck`
- [x] Test Chrome : chiffre long et commentaire de trois lignes, aucun débordement
- [x] Test Chrome : formes longues (fixture `test/fixtures/chiffre-cle/formes/`), 3 styles :
      tout dans la zone, aucun chevauchement, chiffre sur une ligne, unité dessous, rapport au
      titre ; 148 500 € et 1 248 500 € gardent 168 px → `test/chiffre-cle-tests-chrome.js`
      (vu rouge)
- [x] `npm run test:deck` (440 tests existants) reste vert ; `node test/deck-tests.js` reste vert
- [x] Snapshots : `node test/snapshot-configs.js --check` vert sans régénération
- [x] Captures avant et après de la diapositive 8, 3 styles, dans
      `docs/rapports/ameliorations-2026-11/diapositives/`
- [x] `npm run check` passe
