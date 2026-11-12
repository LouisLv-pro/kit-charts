# Spec : Un chiffre cité dans le titre doit venir des données

Statut : livrée. Écrite et décidée en autonomie pendant la mission du
2026-11-10, sans validation préalable. Date : 2026-11-10.

## Objectif

Quand un agent écrit un titre qui cite un chiffre que les données ne donnent pas, le kit le lui
dit, avec les valeurs proches, pour qu'il corrige en un appel.

## Constat de départ

Le titre porte le message et c'est le LLM qui l'écrit. Rien ne contrôle ses chiffres. Exemple :
« Lille dépasse Paris de 45 k€ » sur des ventes de 320 et 280 k€, soit un écart de 40. Le skill
demande à l'agent de « recalculer le constat du titre depuis les données », mais aucun script ne
le vérifie.

Correction d'un premier constat : l'audit avait cru faux le titre « Le Sud devance le Nord de
290 ventes » de la fixture `complet`. Il est juste : 290 est l'écart entre une valeur de chacun
des deux graphiques de la diapositive (Marseille moins Roubaix). C'est le cas qui fixe la règle
des diaporamas ci-dessous.

## Comportement attendu

- Nouvelle règle du linter, `TITLE_NUMBER_UNVERIFIED`, de gravité avertissement (jamais bloquante).
  Elle lit le titre affiché (`layout.title`) et `formattedData`.
- **Nombres lus dans le titre.** Les nombres écrits en chiffres, à la française ou non (« 1 234,5 »,
  « 12,4 % », « 2.5 », « −3 »), avec une unité collée k, M, Md, Mrd (« 1,8M€ »). Sont ignorés : les
  périodes (années, « T1 », « S2 », « M-1 »), les rangs (« 6e », « 1re », « 3ème »), les dates
  (« le 15 mars »), les durées (« en 6 mois », « sur 3 ans », « depuis 2 semaines »), « top 10 »,
  un nombre collé à des lettres ou à une barre (« 5G », « 7j/7 », « B2B », « 24h »), un facteur
  (« 2x », « ×3 »), un nombre qui fait partie d'un libellé des données (« Zone 51 »), et les
  nombres en toutes lettres (sauf dans « N sur M » et « N fois », voir le resserrage 6).
- **Trois sortes de nombres.** Un nombre suivi de « % » (ou « pour cent ») se compare seulement à
  un pourcentage : une part, une évolution, un écart à la cible en %, ou une valeur brute quand la
  série est elle-même en % (« % » dans le sous-titre ou le nom de la série). Un nombre suivi de
  « point(s) » ou « pt(s) » se compare seulement à un écart entre deux valeurs. Un nombre sans
  unité ne se compare pas à une part ni à une évolution en %. Exemple : sur des ventes de 1 080
  et 870, « +24 % » est juste (évolution), « +210 » aussi (écart), « +24 » ne l'est pas. Dans une
  série en %, l'écart entre deux valeurs est en points, jamais en %.
- **Valeurs que les données donnent.** Pour un tableau catégories × séries et un pont : chaque
  valeur ; par série, la somme, la moyenne, la médiane, le minimum, le maximum, l'étendue, la somme
  des positifs, la somme des négatifs ; l'écart et le rapport entre deux valeurs d'une même série ;
  l'écart et le rapport entre deux séries au même libellé ; l'écart entre les totaux de deux
  séries ; l'évolution en pourcentage entre deux valeurs ; la part d'une valeur dans le total de
  sa série, et la part cumulée des plus grandes et des plus petites ; le total par libellé ; le
  nombre de catégories, de séries, de valeurs positives et négatives, et de libellés où une série
  dépasse l'autre. Évolution temporelle (famille 05) : seules les paires de périodes voisines, la
  première et la dernière, et le minimum et le maximum, dans le sens du temps. Pour une carte KPI :
  la valeur, la variation, la cible, la référence, leurs écarts, la valeur rapportée à la cible
  (148 500 pour 125 000 : 119 %), et la variation absolue déduite de la variation en % (+12,4 %
  sur 148 500 € : +16 400 €).
- **Libellés comparés.** Si le titre nomme au moins deux libellés (« Alpha vend 2 fois plus que
  Zeta »), seules comptent les valeurs qui ne portent que sur ces libellés, et les agrégats. Un
  seul libellé nommé ailleurs qu'en tête ne restreint rien : dans « L'EBIT recule de 1,2 M€
  malgré l'effet volume », l'effet volume est le contexte, pas le sujet du chiffre.
- **Sujet en tête de titre** (ajout du 2026-11-12). Si le titre commence par un libellé des
  données (après « le », « la », « les », « l' » éventuels) et n'en nomme aucun autre, ce
  libellé est le sujet du chiffre. Un calcul qui porte sur des libellés précis (valeur, écart,
  rapport, évolution, part d'un libellé, total d'un libellé) ne compte alors que s'il porte sur
  le sujet. La somme, la moyenne et les dénombrements comptent toujours (pour la médiane,
  l'étendue et les parts cumulées, voir le resserrage 3 plus bas). Exemple : sur la satisfaction de 7 agences, « Lille gagne 12 points » est signalé.
  Lille gagne 16 points, et 12 est l'écart entre Toulouse et Bordeaux. Avant, ce 12 suffisait à
  faire passer le titre.
- **Libellé reconnu par son début.** Quand plusieurs libellés ne diffèrent que par une période
  (« EBIT 2024 », « EBIT 2025 »), leur partie commune (« l'EBIT ») les nomme tous. En tête de
  titre, ils forment ensemble le sujet. Exemple : « L'EBIT recule de 3 M€ » est signalé (le recul
  est de 1,2 ; 3 est la masse salariale), « L'EBIT recule de 1,2 M€ » et « L'EBIT recule de
  1,2 M€ malgré l'effet volume » restent silencieux.
- **Le chiffre doit répondre à la phrase** (second ajout du 2026-11-12). Sur le second jeu, 12
  titres faux sur 30 passaient encore : leur chiffre existe dans les données, mais ailleurs. Six
  resserrages, chacun avec son exemple.
  1. _Sens d'une évolution._ Entre deux périodes, une évolution en % se calcule de la plus
     ancienne vers la plus récente, jamais dans l'autre sens. Cela vaut entre deux séries dont le
     nom est une période (colonnes « 2024 » et « 2025 » : la plus petite année est l'ancienne ;
     sinon l'ordre des colonnes), et entre deux libellés qui ne diffèrent que par une période
     (« EBIT 2024 », « EBIT 2025 »). Entre un réalisé et une référence (série nommée budget,
     objectif, cible, prévu, prévision, plan, référence ou engagement), la base est la référence.
     Exemples : effectif de 87 puis 104, « progresse de 16 % » (17 / 104) est signalé, « de
     20 % » ne l'est pas ; budget 1 200, réalisé 1 345, « dépasse son budget de 11 % » est
     signalé, « de 12 % » ne l'est pas.
  2. _Un rapport n'a pas d'unité._ Le rapport entre deux valeurs ne valide pas un montant.
     Exemple : « Les coûts totaux s'élèvent à 3,7 M€ » ne passe plus parce qu'un poste vaut 3,7
     fois un autre.
  3. _Sous un sujet en tête, les agrégats qui décrivent l'ensemble ne comptent pas_ : médiane,
     étendue, parts cumulées. La somme, la moyenne et les dénombrements comptent toujours.
     Exemple : « Les salaires absorbent 52 % des coûts » est signalé (les salaires pèsent 48 % ;
     52 % est la part cumulée des sept plus petits postes).
  4. _Série nommée._ Si le titre nomme une seule des séries (« en 2025 », « le réalisé »), une
     valeur calculée dans une autre série seule ne compte pas. Un calcul entre deux séries compte
     toujours. Exemple : « La Production représente 40 % des effectifs en 2025 » est signalé
     (40 % est sa part de 2024, 36 % celle de 2025) ; « La R&D progresse de 20 % en 2025 » reste
     silencieux. Exception : une série de référence nommée seule (budget, objectif, cible,
     prévu, prévision, plan, référence, engagement) ne restreint rien, car le réalisé reste le
     sujet sous-entendu. Exemple : « L'atelier dépense 1 034 k€, soit 74 k€ au-delà de son
     budget » reste silencieux (1 034 est le réalisé).
  5. _Libellé abrégé en tête._ Le sujet en tête est aussi reconnu par les premiers mots d'un seul
     libellé, sur au moins deux mots (« Le service client » pour « Service client et relation
     usagers »), ou par un sigle en capitales de 2 à 5 lettres qui reprend les initiales d'un seul
     libellé, mots de liaison exclus (« Les SI » pour « Systèmes d information »). Exemple : « Le
     service client reste 15,7 % sous son budget » est signalé (15,7 est l'écart d'un autre
     service).
  6. _Comptages et facteurs, en chiffres ou en lettres._ Dans « N … sur M » (trois mots au plus
     entre N et « sur » ; N et M entiers de 1 à 20, en chiffres ou en lettres ; pas devant
     une durée comme « sur 3 ans », ni après une unité comme « 12 points sur… » ; au-delà de 20,
     comme dans « 1 080 ventes sur 2 915 », ce sont des nombres ordinaires), N et M sont
     des dénombrements : ils ne se comparent qu'à des dénombrements, ou bien la fraction N / M se
     compare à la part d'un libellé (« une vente sur 8 » est juste quand la part vaut 12,2 % :
     100 / 12,2 = 8,2). Dans « N fois » (« deux fois plus », « 3 fois moins »), N ne se compare
     qu'à un rapport. Les autres nombres en toutes lettres restent ignorés. Exemples : « Six
     services sur sept renforcent leurs équipes » est signalé quand cinq le font ; « près de deux
     fois mieux » est signalé quand le rapport vaut 1,81 (plus de 5 % d'écart). Il faut M au
     moins égal à 2 et N au plus égal à M (« deux leaders sur un marché » n'est pas un
     comptage). Deux dénombrements s'ajoutent, par série : le nombre de valeurs au-dessus et
     au-dessous de la moyenne, quand le titre écrit « moyenne » ou « moyen » ; et le nombre de
     valeurs au-dessus et au-dessous de chaque autre nombre écrit dans le titre, pris comme seuil
     à sa valeur écrite (N et M n'en sont pas). Sans le mot « moyenne », tout N proche de la
     moitié de M passerait. Exemples, sur 7 sites dont 3 consomment plus
     que la moyenne : « Trois sites sur sept consomment plus que la moyenne » reste silencieux,
     « Quatre sites sur sept » est signalé ; sur 7 services dont 4 ont plus de 100 salariés,
     « Quatre services sur sept dépassent 100 salariés » reste silencieux.
- **Données neuves** (troisième ajout du 2026-11-12). Sur le troisième jeu, écrit à l'aveugle sur
  cinq fichiers neufs, la règle d'avant (commit `2254e30`) signale 18 titres faux sur 30 et, surtout, 10 titres
  justes sur 45 (22 %). Le jeu est coupé en deux : une moitié lue pour comprendre (titres de rang
  pair), une moitié gardée fermée pour mesurer (rang impair). Dans la moitié lue, les 6 justes
  signalés à tort ont une seule cause : des données en pourcentage dont rien ne dit l'unité.
  Cinq règles de plus, numérotées à la suite.

  7. _Pourcentages non déclarés._ Une série est en pourcentage si son nom ou le sous-titre le
     dit (« % », « pour cent », « pourcentage »). Elle ne l'est pas si son nom ou le sous-titre
     donne une autre unité (monnaie, « k€ », « M€ »). Si rien n'est dit et que toutes ses valeurs
     sont entre −100 et 100, le doute profite au titre : la valeur d'un libellé, la moyenne, la
     médiane, le minimum et le maximum valident aussi un nombre écrit avec « % ». La somme, non.
     Exemple : écarts au plan de 8 usines, sans unité, Roanne à −9,5. « Roanne accuse le plus
     gros retard, à 9,5 % sous le plan » reste silencieux ; « à 8,5 % » est signalé. Sur des
     consommations de 152 à 520 MWh, « Tours pèse 344 % » reste signalé.
  8. _Libellés au début commun._ Quand tous les libellés commencent par le même mot (« Usine de
     Cholet », « Usine d Annecy »), la fin du libellé suffit à le nommer, mots de liaison retirés
     (de, d, du, des, le, la, l), si elle compte au moins trois caractères dont une lettre et ne
     désigne qu'un libellé (« Entrepôt A » ne se nomme pas « A »). Cela vaut pour le sujet en
     tête comme pour les libellés nommés ailleurs. Exemple : « Roanne accuse le plus gros retard,
     à 6,8 % sous le plan » est signalé (6,8 est l'écart de Valenciennes) ; « Cholet et Vierzon
     dépassent leur plan de 3,4 % et 1,9 % » reste silencieux. « Ligne 1 », « Ligne 2 » : la fin
     est un nombre seul, rien ne change.
  9. _Écart sans nom._ Quand le titre ne nomme aucun libellé, un écart, un rapport ou une
     évolution entre deux libellés d'une même série ne compte que si l'un des deux est le plus
     grand ou le plus petit de la série (hors série temporelle, où les règles existantes ne
     changent pas). Entre deux séries, l'écart, le rapport et l'évolution entre leurs moyennes
     sont calculés, comme ils le sont déjà entre leurs totaux. Exemple : ponctualité de 7
     lignes ; « La ponctualité moyenne gagne 3,8 points » est signalé (2,8 en vrai ; 3,8 est
     l'écart entre deux lignes du milieu) ; « gagne 2,8 points » et « La meilleure ligne devance
     la moins bonne de 22,7 points » restent silencieux.
  10. _Échelle écrite._ Le titre écrit une échelle par « k », « M », « Md » ou « Mrd » devant
      une monnaie, ou par « millier(s) », « million(s) », « milliard(s) ». Les données en disent
      une quand le sous-titre ou le nom de la série porte « k€ », « M€ », « Md€ », « milliers »,
      « millions » ou « milliards ». Quand les deux sont dites, le facteur est fixé. Quand les
      données n'en disent pas, rien ne change (facteur 1 000 toléré). Exemple : travaux en k€
      (sous-titre « en k€ »), 201 de dépassement. « Les travaux coûtent 201 M€ de plus que
      prévu » est signalé ; « 201 k€ de plus » et « 0,2 M€ de plus » restent silencieux.
  11. _Somme des libellés nommés._ Quand le titre nomme deux libellés ou plus, leur somme est
      une valeur calculée, par série. Exemple : coûts par poste, Déplacements 87 et Assurances 73.
      « Déplacements et assurances ne pèsent que 160 k€ à eux deux » reste silencieux ; « 180 k€
      à eux deux » est signalé.

- **Comparaison.** Un nombre du titre est reconnu s'il égale une de ces valeurs arrondie à la
  précision écrite dans le titre (« 15,7 » : une décimale), en valeur absolue (« recule de 1,2 »
  pour −1,2), et à un changement d'unité près d'un facteur 1 000 (« 1,2 M€ » pour 1 200 k€).
  Après « près de », « environ », « presque », « plus de », « moins de », « autour de »,
  « dépasse », « franchit », « au-delà de » : une marge de 5 %.
- **Avertissement.** Un par titre, qui cite chaque nombre non reconnu et, pour chacun, les deux
  valeurs calculées les plus proches avec leur nom, de la même sorte que le nombre (un % reçoit
  des %). La plus proche d'abord, affichée à la précision du titre, sans deux fois le même
  nombre. Correctif en mots simples : recalculer ou retirer le chiffre puis relancer avec
  `--title`, ou justifier ce chiffre dans le rapport s'il vient d'ailleurs (objectif, date).
  Exemple : « Le titre cite 290, que les données ne donnent pas. Le plus proche : écart Sud − Nord
  = 725. »
- **Coût.** Moins de 0,1 s pour une série de 60 × 5 valeurs avec un titre faux (mesuré par le
  test, audit complet).
- **Silence dans le doute.** Formes de données non comprises (nuage de points, observations
  brutes, flux, hiérarchie, carte, tableau) : aucun contrôle. Plus de 60 valeurs dans une série :
  aucun contrôle des écarts et rapports deux à deux (valeurs, sommes et parts seulement).
- **Sortie.** `make` et `update` affichent l'avertissement comme les autres. Coût en tokens : rien
  quand le titre est juste.
- **Diaporamas.** La règle s'applique au titre que reçoit chaque graphique. Repris par `deck`, le
  correctif dit de corriger le titre de la diapositive dans `deck.json` puis de relancer
  `kit-charts deck` (pas `kit-charts update`). Elle ne doit produire
  aucun avertissement nouveau sur les fixtures existantes de `test/fixtures/deck/` dont le titre
  est juste, et ne casser ni `node test/deck-tests.js` ni `node test/deck-benchmark.js --assert`.
  Si une diapositive à deux analyses ne peut pas être contrôlée (le chiffre vient de la
  comparaison des deux graphiques), elle ne l'est pas : la limite est notée ici et dans le rapport.
- Règles cognitives touchées : aucune n'est assouplie. Nouvelle garantie sur le message.

## Limites connues

- Mesure la plus fiable : la moitié fermée du troisième jeu (`titres-independants-3.json`, 80
  titres écrits à l'aveugle sur cinq fichiers neufs ; titres de rang impair, jamais lus avant la
  décision). 11 faux signalés sur 15 (73 %), aucun juste signalé à tort sur 20. Avec la règle
  d'avant : 10 sur 15 et 4 sur 20. Le seuil visé (85 % de faux signalés) n'y est pas atteint.
  L'échantillon est petit : un titre pèse 7 points.
- Troisième jeu entier : 24 sur 30 (80 %) et 0 sur 45, contre 18 sur 30 et 10 sur 45. La moitié
  lue (13 sur 15, 0 sur 25) a servi à écrire les règles 7 à 11 : elle est optimiste.
- Second jeu (`titres-independants-2.json`) : 26 sur 30 (87 %) et 0 sur 45, contre 18 sur 30 et
  1 sur 45. Réserve : les resserrages 1 à 6 répondent aux familles d'erreurs relevées sur ce
  jeu, et trois de ses titres ont été lus avant les retouches. Il n'est plus indépendant.
- Premier jeu (`titres-independants.json`, 91 titres étiquetés à la main) : 31 sur 32 (97 %) et
  1 sur 59 (2 %). Première version : 19 sur 32 et 11 sur 59. Ce jeu a servi à relire les ratés
  dès le début. 3 titres « extérieurs » (chiffre d'un objectif, d'un horaire) sont comptés à
  part : tous trois sont signalés, ce qui est voulu (le correctif dit de les justifier). Le jeu
  de 20 titres écrit avec la règle (10 sur 10, 0 sur 10) ne mesure pas la performance réelle.
- Fuite du protocole : les sections 16 et 16 bis du test affichent les titres ratés. Leur sortie
  a été lue pendant le travail. Seule la moitié fermée du troisième jeu a échappé à cette fuite,
  parce que sa mesure se faisait hors du test. Elle est ouverte depuis la décision : un prochain
  réglage demandera un jeu neuf.
- Faux laissés passer, parce que le chiffre existe dans les données, mais ailleurs. Aucun calcul
  ne peut les voir sans comprendre la phrase. Sur le troisième jeu : le chiffre d'une autre
  colonne (« L'atelier dépense 960 k€, soit 74 k€ au-delà de son budget » : 960 est le budget) ;
  le chiffre d'une autre année quand le titre ne nomme pas l'année (« La ligne 3 reste en tête,
  à 91,2 % » : valeur de 2024) ; l'écart avec un autre libellé (« Avril gagne 3 715 visiteurs
  sur février » : c'est l'écart avec mars, et les mois écrits en entier ne sont pas reconnus
  dans des libellés abrégés comme « Avr 2025 ») ; un arrondi trop large qui tombe sur un autre
  calcul (« 20 points séparent la ligne 3 de la ligne 6 » pour 18,2 : l'écart entre les totaux
  des deux années vaut 19,9) ; un comptage dans le mauvais sens (« Quatre sites sur sept
  consomment plus que la moyenne » : 3 au-dessus, 4 au-dessous, la règle accepte les deux
  sens) ; une échelle fausse d'un facteur 10 quand les données ne disent pas leur unité (« 1,7
  million de visiteurs » pour 169 322 : l'écart entre septembre et octobre vaut 1 733, et le
  facteur 1 000 est toléré).
- Sur les deux premiers jeux : une part ou un agrégat qui tombe juste (« Le Sud devance l'Ouest
  de 30 % » : part de l'Ouest 29,9 %) ; un libellé abrégé au milieu du titre.
- Justes signalés à tort : une somme de deux libellés non nommés sous un sujet en tête
  (« L'EBIT recule de 6 % malgré 6 M€ d'effets positifs » : effet volume plus effet prix).
- Chiffres extérieurs aux données (objectif, seuil réglementaire) : 3 signalés sur 5 dans le
  troisième jeu, contre 4 sur 5 avant. Les deux qui passent : « Seules 2 lignes atteignent
  l'objectif de 88 % » (le seuil écrit sert à compter, et 88 tombe sur une valeur) et « 2 usines
  sortent de la tolérance de 8 % » (sans unité dite, 1,9 et 7,6 s'arrondissent à 2 et 8). Le
  doute de la règle 7 a ce prix.
- Sujet en tête : un libellé qui est aussi un mot courant (« Total », « Autres ») est pris pour
  sujet s'il ouvre le titre. Deux libellés au même début (« Ventes T1 », « Ventes T2 ») forment
  un groupe : « Les ventes … » restreint alors les calculs à ces libellés.
- Un nom de produit avec espace (« iPhone 15 », « Peugeot 208 ») est lu comme un nombre, sauf si
  le nom entier est un libellé des données. Un seuil extérieur aux données (« objectif de
  1 200 ») est signalé. L'avertissement n'est jamais bloquant, et son correctif dit qu'on peut
  le justifier.
- La valeur proche citée n'est pas toujours la plus parlante.
- Diaporama : une diapositive à deux graphiques n'est pas contrôlée (le chiffre peut venir de
  leur comparaison).

## Hors périmètre

- Les nombres en toutes lettres hors « N sur M » et « N fois » (« la moitié », « trois clients »).
- Vérifier le sens de la phrase (« dépasse », « recule ») : seul le chiffre est contrôlé.
- Modifier les fixtures ou les evals des diaporamas.

## Critères d'acceptation

- [x] Test : titres faux signalés avec les valeurs proches ; titres justes silencieux (valeur,
      somme, écart, évolution en %, part, nombre de catégories, changement d'unité, « près de ») →
      `test/titre-chiffres-tests.js` (vu rouge), branché dans `npm test`
- [x] Test : périodes, rangs, libellés chiffrés et formes non comprises : aucun avertissement
- [x] Test : aucun avertissement nouveau sur les titres des cas de `test/fixtures/justesse/`
      rejoués par `docs/rapports/ameliorations-2026-11/capturer.sh`, ni sur les titres attendus des
      9 cas d'eval graphiques
- [x] `node test/deck-tests.js`, `node test/deck-benchmark.js --assert` et
      `node test/token-benchmark.js --assert` restent verts
- [x] Mesure : sur un jeu de 20 titres (10 justes, 10 faux) écrit par le test, nombre de faux
      signalés et de justes signalés à tort, dans le rapport
- [x] Test : % contre pourcentages, points contre écarts, calculs ajoutés, correctif « justifier »,
      valeurs proches, nombres collés, coût sous 0,1 s, aucune exception sur des données mal
      formées
- [x] Mesure sur le jeu indépendant : au moins 85 % de faux signalés. 81 % (26 sur 32) dans la
      version du 10 novembre, 88 % (28 sur 32) après l'ajout du 12 novembre, avec la réserve dite
      plus bas.
- [x] Mesure sur le jeu indépendant : au plus 5 % de justes signalés à tort (2 sur 59, contre 11
      sur 59 dans la première version)
- [x] `npm run check` passe

Ajout du 2026-11-12 (sujet en tête de titre) :

- [x] Test : « Lille gagne 12 points » et « L'EBIT recule de 3 M€ » signalés ; « Lille gagne 16
      points », « L'EBIT recule de 1,2 M€ », « L'EBIT recule de 1,2 M€ malgré l'effet volume » et
      un agrégat après un sujet (« Le Sud domine un marché de 2 915 ventes ») silencieux ; un
      titre à deux libellés et un titre dont le seul libellé n'est pas en tête : inchangés
      → `test/titre-chiffres-tests.js`, section 18 (4 tests vus rouges)
- [x] Mesure sur un second jeu, écrit à l'aveugle par un autre agent après coup
      (`titres-independants-2.json`) : faux signalés et justes signalés à tort, avant et après
      l'ajout. L'ajout n'est gardé que si les faux signalés montent sans que les justes signalés
      à tort dépassent 5 %. Mesuré : 17 puis 18 faux signalés sur 30, 1 juste signalé à tort sur
      45 avant comme après. Ajout gardé. Gain faible sur ce jeu (un titre).
- [x] Mesure sur le premier jeu : au moins 85 % de faux signalés, au plus 5 % de justes signalés
      à tort. Mesuré : 28 sur 32 (88 %) et 2 sur 59 (3 %). Réserve : les titres gagnés avaient
      été lus avant d'écrire l'ajout.
- [x] Second jeu : 60 % de faux signalés après cet ajout, 87 % après les deux suivants (26 sur
      30), avec la réserve dite dans les limites. Le test garde le niveau mesuré, section 16 bis.
- [x] `npm run check` passe

Second ajout du 2026-11-12 (le chiffre doit répondre à la phrase) :

- [x] Test : pour chacun des six resserrages, le titre faux de l'exemple est signalé et le titre
      juste voisin reste silencieux → `test/titre-chiffres-tests.js`, section 20 (vu rouge)
- [x] Test : « une vente sur 8 » (part de 12,2 %) n'est plus signalé ; « 12 points sur 3 ans »
      n'est pas lu comme un comptage ; un titre à deux libellés nommés garde ses parts cumulées
- [x] Mesure sur un troisième jeu, écrit à l'aveugle sur des données neuves
      (`titres-independants-3.json`), avant et après. Lue d'abord sans la liste des titres, pour
      que le jeu reste indépendant. Mesuré avant : 18 faux signalés sur 30 (60 %), 10 justes
      signalés à tort sur 45 (22 %). Le critère « au plus 5 % sur les trois jeux » est donc déjà
      manqué avant l'ajout : d'où le troisième ajout, et le critère de décision ci-dessous.
- [x] `npm run check` passe

Troisième ajout du 2026-11-12 (données neuves) :

- [x] Protocole : le jeu 3 est coupé en deux par le rang des titres. Moitié lue (rang pair, 40
      titres) : 8 faux signalés sur 15, 6 justes signalés à tort sur 25. Moitié fermée (rang
      impair, 40 titres) : 10 sur 15, 4 sur 20. La moitié fermée n'est lue qu'en compte global
      jusqu'à la décision.
- [x] Test : pour chacune des règles 7 à 10, le titre faux de l'exemple est signalé et le titre
      juste voisin reste silencieux → `test/titre-chiffres-tests.js`, section 21 (vu rouge)
- [x] Retouches après la première mesure (moitié lue : 13 sur 15 et 2 sur 25 ; jeu 2 : 3 justes
      signalés à tort sur 45). Cinq précisions, chacune avec son test, section 22 (vu rouge, 9
      échecs) : série de référence nommée seule (règle 4), M au moins égal à 2 et dénombrements
      par seuil (règle 6), fin de libellé d'au moins trois caractères (règle 8), somme des
      libellés nommés (règle 11). Le test de la section 10 sur un « % » sans unité suit la
      règle 7.
- [x] Décision : les deux ajouts sont gardés si, sur la moitié fermée, les faux signalés ne
      baissent pas et les justes signalés à tort baissent, et si les jeux 1 et 2 restent à 5 % au
      plus de justes signalés à tort sans perdre de faux signalés. Mesuré : moitié fermée, 10
      puis 11 faux signalés sur 15, 4 puis 0 justes signalés à tort sur 20 ; jeu 1, 28 puis 31
      sur 32 et 2 puis 1 sur 59 ; jeu 2, 18 puis 26 sur 30 et 1 puis 0 sur 45. Ajouts gardés.
      À savoir : entre la première mesure et les retouches, la moitié fermée est passée de 12 à
      11 faux signalés (le comptage par rapport à la moyenne accepte les deux sens).
- [ ] Non atteint : la cible sur la moitié fermée (85 % de faux signalés). Mesuré : 73 % (11 sur 15) et 0 % de justes signalés à tort. Jeu entier : 80 % (24 sur 30) et 0 sur 45.
- [x] Le test garde les niveaux mesurés sur les trois jeux (sections 16, 16 bis, 16 ter)
- [x] `npm run check` passe
