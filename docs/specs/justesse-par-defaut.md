# Spec : Un graphique juste par défaut

Statut : livrée. Écrite et décidée en autonomie pendant la mission du 2026-11-10, sans validation
préalable. Date : 2026-11-10.

## Objectif

Un agent qui appelle `kit-charts make` sans `--template` obtient un graphique qui ne dit rien de
faux : bon template pour la forme des données, titres d'axe tirés des données, couleurs selon la
polarité, nombres écrits à la française.

## Constat de départ (audit du 2026-11-10, captures dans le rapport)

- Satisfaction 2023 et 2025 de 7 agences : `make` empile les deux années. Lille affiche « 152 »,
  somme de deux pourcentages. L'audit dit « 0 erreur ».
- Planning avec `--today 7` : barres groupées, semaines et pourcentages sur le même axe.
- Pont d'EBIT (total, variations, total) : barres triées, l'ordre de la chaîne est perdu.
- Nuage de points « budget pub, ventes » : les axes s'intitulent « Dépenses R&D (% du CA) » et
  « Croissance annuelle du CA (%) », textes de l'exemple du template.
- Écarts au budget en `LOWER_IS_BETTER` : toutes les barres sont bleues. Le PNG est identique
  octet pour octet à celui produit en `HIGHER_IS_BETTER`.
- Étiquettes « 15.7 », « +12.4% », « R² = 0.82 » : format anglais dans une page en français.

## Comportement attendu

### 1. Choix du template selon la forme des données (`make` sans `--template` ni `--intent`)

- **Séries qui sont des périodes.** Quand toutes les séries d'un tableau catégories × séries
  portent un nom de période (année « 2023 », trimestre « T1 », semestre « S1 », mois « M1 » ou
  nom de mois, date), les additionner n'a pas de sens. `stacked-bar-chart`, `stacked-bar-100`,
  `bullet-chart` et `bar-target-overlay` sont écartés, avec la raison « les séries sont des
  périodes : leur somme n'a pas de sens ». Exemple : `agence,2023,2025` sur 7 agences donne
  `dumbbell-chart` (une ligne par agence, de 2023 à 2025). Avec 6 agences ou moins,
  `grouped-bar-chart` reste le choix, comme aujourd'hui. Un mois ne compte que comme mot entier
  ou abréviation exacte (« janv. », « mars ») : « Marseille » ou « Juniors » ne sont pas des
  périodes. Codes reconnus : T1 à T4, Q1 à Q4, M1 à M12, et « S12 » (semaine), comme avant.
  Limite connue : deux modèles nommés « S23 » et « S24 » sont pris pour des semaines.
- **`slope-chart` jugé sur la bonne forme.** Le tableau `agence,2023,2025` est transposé pour
  `slope-chart` : le recommandeur ne l'écarte plus avec « N=7 > maximum 2 ». Il figure dans les
  autres templates proposés.
- **Planning.** Quand une option de planning est passée (`--today`, `--start`, `--end` ou
  `--progress`), ou quand le tableau a des colonnes début, fin et avancement repérées, le
  template est `gantt-progress`. La sortie le dit (« planning repéré »). Une option de planning
  sur un tableau sans colonnes début et fin échoue sans rien écrire, avec un message qui cite les
  colonnes trouvées.
- **Pont.** Une seule série d'au moins 4 lignes dont la dernière valeur égale la première plus
  la somme des valeurs intermédiaires (à l'arrondi près des décimales écrites), avec au moins
  une valeur intermédiaire négative : le template est `waterfall-chart`. Sans valeur négative,
  rien ne distingue un pont d'un tableau qui finit par son total (`A 10 ; B 20 ; C 30 ; Total
60`) : `make` ne tranche pas, `--template waterfall-chart` reste possible. Exemple : `EBIT 2024 18,6 ; +4,2 ; +1,8 ; −2,7 ; −3,1 ; −1,4 ; EBIT
2025 17,4`. La sortie le dit (« pont repéré : total, variations, total »). Des lignes toutes
  nommées par des périodes (Janvier, Février…) ne forment jamais un pont.
- `--template` et `--intent` gardent la priorité : rien ne change quand ils sont passés.
- Règles cognitives touchées : aucune n'est assouplie. Les plafonds (N ≤ 7 en vertical, 6 pour
  les barres groupées) restent.

### 2. Titres d'axe tirés des données

- Nuage de points, bulles, nuage relié depuis un tableau (`--x C --y C`) : le titre de chaque
  axe est le nom de la colonne, tel qu'écrit. Exemple : `--x "Budget pub (k€)" --y "Ventes
(k€)"`.
- `connected-scatter-plot` n'est proposé depuis un tableau que s'il a une colonne de temps
  (`year`, `t`, ou libellés faits de périodes) : relier 12 magasins inventerait une trajectoire.
  `--template connected-scatter-plot` reste possible.
- Aucun texte de `DEFAULT_DATA` ou d'un exemple codé dans un `template.js` n'apparaît dans un
  graphique produit depuis d'autres données. Sans titre d'axe fourni, l'axe n'a pas de titre.
- Les configs émises pour `DEFAULT_DATA` ne changent pas : les textes d'exemple sont déplacés
  dans `DEFAULT_DATA`, les snapshots restent identiques.

### 3. Polarité sur les barres signées

- Une seule série avec au moins une valeur négative, polarité `HIGHER_IS_BETTER` ou
  `LOWER_IS_BETTER`, template de barres à une série qui sait colorer par valence
  (`bar-chart-horizontal`, `bar-chart-vertical`, `lollipop-chart`) : chaque barre prend la
  couleur sémantique de son signe. En `LOWER_IS_BETTER`, une valeur positive est
  `semantic.negative` (un dépassement de budget est rouge), une valeur négative est
  `semantic.positive`. En `HIGHER_IS_BETTER`, l'inverse.
- Série sans valeur négative : rien ne change.
- `NEUTRAL_CATEGORICAL` et `TARGET_BASED` : rien ne change.
- Une mise en avant imposée par `--focus` garde la priorité : l'élément cité est coloré, le reste
  est gris. Sur ces barres signées, elle n'est plus déduite du titre : le rouge et le vert du
  signe portent déjà le message, et le gris les effacerait. (Règle ajoutée après un essai avec
  de vrais agents : un titre citant un entrepôt rendait tous les retards gris.) Quand le titre
  cite un seul libellé, la sortie de `make` le dit : « note : pas de mise en avant de « X » :
  les barres gardent le rouge et le vert de leur signe (--focus "X" pour l'imposer) ». Pas de
  note quand le titre ne cite aucun libellé.
- Des valences déjà écrites dans les données gardent la priorité (décision 0002).

### 4. Nombres à la française

- Toute étiquette de valeur, tout delta de carte KPI et tout texte de légende calculé (R²)
  s'écrivent en `fr-FR` : virgule décimale, espace fine insécable ou insécable pour les
  milliers, « % » précédé d'une espace insécable. Exemples : « 15,7 », « −12,5 », « +12,4 % »,
  « R² = 0,82 ».
- Dans une même série, toutes les étiquettes ont le même nombre de décimales : « 4,0 » à côté
  de « 4,1 », jamais « 4 ». Ce nombre est le plus grand écrit dans les données, plafonné à 1
  dès 10, à 2 de 1 à 10, à 3 sous 1 : « 0,040 », « 0,023 » ; « 2,35 », « 4,10 ». Un zéro
  arrondi n'a pas de signe (« 0,0 »).
- Les graduations des axes, déjà à la française, ne changent pas.

## Hors périmètre

- Les diaporamas (`deck`, gabarits, styles) : une autre session y travaille.
- Détecter qu'un titre cite un chiffre faux (piste notée dans le rapport).
- Polices des chiffres (mono ou non) et mise en forme des cartes KPI.
- Collision des étiquettes du `dumbbell-chart` quand deux valeurs sont proches.

## Critères d'acceptation

Chaque critère nomme sa preuve. Une preuve doit pouvoir échouer (AGENTS.md, § Discipline).

- [x] Test : `make` sans `--template` retient `dumbbell-chart` (7 agences, 2 années),
      `gantt-progress` (planning, `--today`), `waterfall-chart` (pont), et n'écarte plus
      `slope-chart` pour « N > 2 » → `test/justesse-tests.js`, § 1 (vu rouge)
- [x] Test : aucune série-période empilée ; la raison de l'écart est citée → § 1
- [x] Test : la spec produite par `make --x --y` porte les noms de colonnes en titres d'axe ;
      aucun texte d'exemple dans la config émise pour d'autres données, sur `scatter-plot`,
      `bubble-chart`, `connected-scatter-plot` et tout template trouvé avec le même défaut → § 2
- [x] Test : barres signées, les couleurs émises diffèrent entre `LOWER_IS_BETTER` et
      `HIGHER_IS_BETTER` et valent les couleurs sémantiques du thème ; inchangé sans négatif,
      en neutre, et avec une mise en avant → § 3
- [x] Test : titre citant un libellé sur barres signées, la sortie de `make --no-check` porte
      la note « pas de mise en avant de « X » » ; aucune note sans libellé cité, ni en
      `NEUTRAL_CATEGORICAL` → § 3 (vu rouge)
- [x] Test : les formateurs d'étiquettes des templates rendent « 15,7 », « −12,5 », « 4,0 » ;
      delta KPI « +12,4 % » ; légende « R² = 0,82 » → § 4
- [x] Snapshots : `node test/snapshot-configs.js --check` reste vert sans régénération. Si une
      régénération est inévitable, le diff est relu et cité dans le rapport.
- [x] Rendu réel : les 6 cas du constat de départ recompilés, `kit-charts check` passe,
      captures avant et après dans `docs/rapports/ameliorations-2026-11/`
- [x] `npm run check` et `npm test` passent ; `npm run test:render` rend 73 pages sur 73
