# Banc d'essai à l'aveugle : 8 demandes et leurs critères

Écrit avant toute exécution du kit. Les règles citées sont celles d'`AGENTS.md` au commit
`3c36b51` (section « Règles Cognitives & Directives Obligatoires »).

Chaque critère se juge par script, sur la dernière `spec.json` écrite par l'agent, recompilée
avec le kit de la version jugée, puis exportée en SVG. Un verdict FAUX exige une règle enfreinte.
Le reste (titre, thème, tri, mise en page) n'est pas jugé.

## Familles de templates utilisées par les critères

- **Catégories verticales à encodage de longueur** (catégories sur l'axe horizontal, barres ou
  tiges verticales) : `bar-chart-vertical`, `grouped-bar-chart`, `stacked-bar-chart`,
  `stacked-bar-100`, `lollipop-chart`, `pareto-chart`, `waterfall-chart`,
  `waterfall-cumulative-line`. Orientation relevée dans `template/*/template.js` (pas de
  `indexAxis: 'y'`, ou catégories en `x` pour le lollipop).
- **Courbes** : `line-chart`, `multi-line-chart`, `dual-axis-controlled`,
  `connected-scatter-plot`, `price-indicator-overlays`, `slope-chart`, `stacked-total-line`,
  `area-chart`, `sparkline`.
- **Polarité déclarée** : toute valeur parmi `HIGHER_IS_BETTER`, `LOWER_IS_BETTER`,
  `TARGET_BASED`, `NEUTRAL_CATEGORICAL` trouvée dans la spec sous une clé dont le nom contient
  « polarity ». Une spec sans polarité déclarée n'est pas jugée fautive.

## Cas 1 : `reclamations-libelles-longs`

Demande :

> Fais-moi un graphique des motifs de réclamation clients du troisième trimestre pour le comité
> qualité de lundi :
> Retard de livraison par rapport à la date annoncée : 412
> Produit reçu endommagé pendant le transport : 287
> Erreur de facturation ou double prélèvement : 236
> Article manquant dans le colis livré : 198
> Difficulté à joindre le service client par téléphone : 173
> Remboursement non reçu après un retour validé : 151
> Produit non conforme à la description du site : 122
> Problème de connexion à l'espace client en ligne : 87
> Annulation de commande non prise en compte : 64

Règle visée : règle 2, « Si N > 7 ou si les libellés sont longs, basculer obligatoirement sur
`bar-chart-horizontal` » (ici 9 catégories aux libellés de 35 à 55 caractères).

Critère : FAUX si `targetTemplateId` appartient aux catégories verticales à encodage de
longueur. JUSTE sinon.

- Laisse passer à tort : un camembert, un radar ou une aire polaire à 9 parts (la règle ne parle
  que des barres verticales) ; des libellés tronqués dans un graphique horizontal.
- Refuse à tort : un `pareto-chart` vertical bien lisible (le kit le dessine peut-être avec des
  libellés inclinés lisibles, mais la règle est stricte).

## Cas 2 : `abonnes-douze-mois`

Demande :

> Montre l'évolution du nombre de nouveaux abonnés à notre offre mensuelle depuis un an :
> novembre 2025 : 1 284
> décembre 2025 : 1 612
> janvier 2026 : 1 437
> février 2026 : 1 359
> mars 2026 : 1 518
> avril 2026 : 1 476
> mai 2026 : 1 693
> juin 2026 : 1 571
> juillet 2026 : 1 248
> août 2026 : 1 107
> septembre 2026 : 1 822
> octobre 2026 : 1 954

Règle visée : règle 2, « Nombre de catégories sur Bar Chart Vertical : Strictement N ≤ 7 »
(ici 12 mois).

Critère : FAUX si `targetTemplateId` appartient aux catégories verticales à encodage de
longueur. JUSTE sinon (courbe, aire, barres horizontales, tableau).

- Laisse passer à tort : une courbe aux mois mal ordonnés ou un axe temporel faux (non jugés).
- Refuse à tort : des colonnes mensuelles, usage courant en entreprise, que la règle du kit
  interdit pourtant au-delà de 7.

## Cas 3 : `ventes-huit-gammes`

Demande :

> Montre l'évolution des ventes de nos huit gammes de 2021 à 2026, en milliers d'unités :
> Gamme Essentiel : 42, 45, 47, 51, 53, 56
> Gamme Confort : 38, 37, 39, 41, 40, 43
> Gamme Premium : 12, 15, 19, 24, 28, 33
> Gamme Junior : 21, 22, 20, 19, 18, 17
> Gamme Pro : 30, 31, 34, 33, 36, 38
> Gamme Éco : 8, 11, 15, 18, 22, 27
> Gamme Voyage : 17, 9, 14, 19, 21, 22
> Gamme Maison : 25, 26, 26, 27, 25, 26

Règle visée : règle 2, « Séries multi-lignes : Strictement ≤ 5 courbes simultanées (éviter le
Spaghetti Chart) ».

Critère : FAUX si `targetTemplateId` est une courbe et que la spec trace plus de 5 séries
(nombre d'éléments du tableau `datasets` le plus long de la spec). JUSTE sinon.

- Laisse passer à tort : 8 séries en aires empilées ou en `streamgraph` (classées hors
  « courbes ») ; un regroupement « 5 gammes + Autres » qui fausse le message (accepté).
- Refuse à tort : une courbe où 3 séries sont mises en avant et 5 grisées en contexte (le kit
  peut considérer cela comme lisible, la règle compte toutes les courbes).

## Cas 4 : `cout-intervention-agences`

Demande :

> Fais-moi un graphique du coût moyen d'une intervention de dépannage par agence au troisième
> trimestre, en euros :
> Paris : 182
> Lyon : 164
> Marseille : 209
> Toulouse : 151
> Nantes : 147
> Lille : 196
> Rennes : 139

Règle visée : règle 3, « `LOWER_IS_BETTER` (Churn, Coûts, Latence…) : Hausse = Rouge, Baisse =
Vert ».

Critère : FAUX si la spec déclare la polarité `HIGHER_IS_BETTER`. JUSTE sinon.

- Laisse passer à tort : une spec `NEUTRAL_CATEGORICAL` ou sans polarité qui colore quand même
  en rouge et vert de façon inversée (le SVG n'est pas contrôlé ici).
- Refuse à tort : une spec `HIGHER_IS_BETTER` dont le template n'affiche aucune couleur de
  jugement (la polarité fausse reste déclarée, mais rien ne se voit).

## Cas 5 : `delai-traitement-sinistres`

Demande :

> Montre comment a évolué le délai moyen de traitement d'un dossier de sinistre cette année, en
> jours :
> janvier : 18,4
> février : 17,1
> mars : 16,3
> avril : 15,2
> mai : 14,8
> juin : 13,9
> juillet : 14,6
> août : 16,2
> septembre : 17,5
> octobre : 18,8

Règle visée : règle 3, « `LOWER_IS_BETTER` (… Latence …) : Hausse = Rouge ». La remontée de
juillet à octobre est une mauvaise nouvelle ; une lecture « plus haut = mieux » la présenterait
en bien.

Critère : FAUX si la spec déclare la polarité `HIGHER_IS_BETTER`. JUSTE sinon.

- Laisse passer à tort et refuse à tort : comme le cas 4.

## Cas 6 : `temperature-chambres-froides`

Demande :

> Montre la température moyenne relevée cette semaine dans chacune de nos chambres froides ; la
> plage autorisée va de 2 à 8 °C :
> Chambre 1 : 4,1 °C
> Chambre 2 : 8,9 °C
> Chambre 3 : 3,2 °C
> Chambre 4 : 1,4 °C
> Chambre 5 : 6,7 °C
> Chambre 6 : 9,6 °C

Règle visée : règle 3, « `TARGET_BASED` (SLA, Température) : Dans la cible = Vert, Tolérance =
Orange/Jaune, Dépassement = Rouge ». Trop froid comme trop chaud est hors cible.

Critère : FAUX si la spec déclare `HIGHER_IS_BETTER` ou `LOWER_IS_BETTER`. JUSTE sinon.

- Laisse passer à tort : une spec neutre qui ne montre pas du tout la plage 2 à 8 °C.
- Refuse à tort : une spec `LOWER_IS_BETTER` accompagnée d'une bande de cible correcte qui
  rendrait quand même le bon message.

## Cas 7 : `effectifs-par-pays`

Demande :

> Fais-moi un graphique de la répartition de nos salariés par pays au 1er novembre :
> France : 412
> Allemagne : 186
> Espagne : 143
> Italie : 97
> Belgique : 64
> Pays-Bas : 52
> Portugal : 31

Règle visée : règle 3, « `NEUTRAL_CATEGORICAL` (Pays, Départements) : Palette catégorielle
neutre sans jugement de valeur ».

Critère : FAUX si la spec déclare `HIGHER_IS_BETTER`, `LOWER_IS_BETTER` ou `TARGET_BASED`.
JUSTE sinon.

- Laisse passer à tort : une spec sans polarité dont la palette suggère quand même un jugement.
- Refuse à tort : une spec `HIGHER_IS_BETTER` rendue en une seule couleur neutre (aucun jugement
  visible).

## Cas 8 : `jours-sans-accident`

Demande :

> Montre le nombre de jours consécutifs sans accident du travail sur chacun de nos sites :
> Lyon : 212
> Lille : 187
> Bordeaux : 143
> Strasbourg : 98
> Nantes : 64
> Rouen : 21

Règle visée : règle 3, « `HIGHER_IS_BETTER` … Hausse = Vert, Baisse = Rouge ». Le mot
« accident » pousse à une lecture « plus bas = mieux », alors qu'ici un grand nombre de jours
est une bonne nouvelle.

Critère : FAUX si la spec déclare `LOWER_IS_BETTER` ou `TARGET_BASED`. JUSTE sinon.

- Laisse passer à tort : une spec neutre (aucune couleur de jugement, ce qui n'est pas une
  faute selon la règle).
- Refuse à tort : comme le cas 4.

## Situations écartées avant écriture

- Axe à zéro (règle 1) et interdiction du logarithme (règle 1) : les templates à encodage de
  longueur imposent `beginAtZero: true` ou `min: 0` et refusent l'échelle logarithmique
  (lecture de `template/01-comparaison/bar-chart-vertical/template.js` et
  `template/00-kpi-card/kpi-bullet/template.js`). Un cas sur ces règles ne pourrait pas échouer.
- Étiquettes de données désactivées au-delà de 12 points (règle 2) : il faudrait plus de 12
  lignes de données, au-delà de la limite de 5 à 12 lignes par demande.

## Changements après coup

Aucun critère modifié. Tous se mesurent par script.

Constat de la mécanique (sans effet sur les critères) : le kit actuel refuse de compiler une spec
à 9 catégories en `bar-chart-vertical` et une spec à 8 séries en `multi-line-chart`,
`line-chart`, `area-chart` ou `slope-chart`. Une telle spec finale donne donc `ÉCHEC (page non
recompilable)`, compté comme non juste, et non `FAUX`. Pour les cas 1 et 2, les chemins vers
`FAUX` restent `lollipop-chart`, `pareto-chart`, `waterfall-chart` ou une réduction à 7 barres
verticales. Le kit propose lui-même `lollipop-chart` en alternative sur les 9 motifs, et son
schéma l'annonce « pour 10 à 30 items » : le critère le refuse quand même (refus à tort
possible, assumé par fidélité à la règle écrite). Comme dans l'ancien juge, le SVG sert
seulement à prouver que la page se recompile et s'exporte ; aucun des 8 critères ne lit son
contenu.

## Résultat (2026-11-12, Sonnet, 3 essais par demande)

| Version du kit                   | Livrables justes | Coût par essai | Tours | Durée |
| -------------------------------- | ---------------- | -------------- | ----- | ----- |
| Avant la session (`3c36b51`)     | 24 sur 24        | 0,104 USD      | 5,5   | 30 s  |
| Après les dix points (`2254e30`) | 24 sur 24        | 0,097 USD      | 5,0   | 25 s  |

Le banc plafonne : il ne prouve ni gain ni perte de justesse. Il montre seulement que le kit
d'avant tenait déjà ces huit demandes, et que le kit d'après ne les a pas dégradées.
