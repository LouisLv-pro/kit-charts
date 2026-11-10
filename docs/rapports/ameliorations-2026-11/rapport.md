# Améliorations de kit-charts : compte rendu de la session du 10 novembre 2026

## En une minute

Quatre audits ont cherché ce qui gêne le plus la transmission du message : graphiques, diapositives,
outillage pour les agents (CLI et skill), exploration à l'écran. Six améliorations ont été
retenues, codées et prouvées. Tout est sur une branche à part, rien n'a été poussé.

| Amélioration                        | Nature                | Avant                                                  | Après                                      |
| ----------------------------------- | --------------------- | ------------------------------------------------------ | ------------------------------------------ |
| 1. Un graphique juste par défaut    | cognitif, esthétique  | 5 graphiques faux ou trompeurs sur 6 cas, « 0 erreur » | 6 graphiques justes sur 6, mêmes commandes |
| 2. Une sortie reproductible         | déterminisme          | deux `make` identiques, deux pages différentes         | pages identiques octet pour octet          |
| 3. Un contrôle de rendu plus rapide | vitesse               | `check` : 1,29 s                                       | 0,96 s (26 % de moins, 10 % hors ligne)    |
| 4. Un skill plus léger              | coût en tokens        | 2 445 tokens, 69 659 lus sur 9 cas                     | 2 303 tokens, 65 825 lus (5,5 % de moins)  |
| 5. Un test d'export réparé          | fiabilité des preuves | `test:export` 6 sur 7                                  | 7 sur 7                                    |

| 6. Une diapositive chiffre-clé lisible | esthétique, cognitif | chiffre de 67 px dans une carte bordée | chiffre de 168 px, sans carte, 3 styles |

La planche [planche.png](planche.png) montre les six cas de graphiques avant et après, côte à
côte. La planche [planche-diapositives.png](planche-diapositives.png) montre la diapositive
chiffre-clé dans les trois styles.

**Avec de vrais agents.** Sur quatre demandes qui ne nomment pas le graphique, Sonnet livre 3
pages justes sur 12 avec l'ancienne version et 12 sur 12 avec la nouvelle (livrables jugés par
script). À savoir : deux corrections sont nées de ces essais mêmes. Une phrase du skill a été
écrite après l'échec du cas « budget » (1 juste sur 3 sans elle). Une règle de priorité a été
changée après l'échec d'une quatrième demande, écrite pour vérifier (0 juste sur 3 avant le
correctif). Le 12 sur 12 est donc mesuré sur des demandes qui ont servi à régler le kit. Les 9
cas d'eval historiques, eux, ne montrent ni régression ni gain : ils imposent presque tous le
graphique.

Une réserve à lire avant le reste : le gain de vitesse vient surtout du cache des scripts, pas de
la création du profil Chrome (voir le point 3).

## Où est le travail

Une autre session écrivait dans le dossier pendant celle-ci (spec et evals du diaporama modifiées
à 12 h 50). Le travail a donc été isolé, comme le demande la règle du projet (un worktree par
session).

- Worktree : `.claude/worktrees/ameliorations`, branche `ameliorations-kit`. Rien n'est poussé,
  aucune PR. `feat/diaporamas` et ses fichiers non commités n'ont pas été touchés.
- Base : le commit `3c36b51`, un instantané de l'arbre de travail tel qu'il était à 12 h 55
  (fichiers suivis et non suivis, sans `.env`). Il n'est sur aucune autre branche.
- Voir les changements : `git diff 3c36b51..ameliorations-kit`.
- Les reprendre : une fois `feat/diaporamas` commité, `git cherry-pick 3c36b51..ameliorations-kit`. Ne pas fusionner ni pousser la branche : elle porte l'instantané, donc le travail
  non commité des diaporamas.
- Conflits : aucun à ce jour. À la fin de la session, aucun fichier du dossier principal n'avait
  changé depuis l'instantané (comparaison des deux arbres). Si le travail sur les diaporamas
  reprend avant le cherry-pick, les fichiers à surveiller sont `SKILL.md`, `compile-chart.js`,
  `make-chart.js`, `render-check.js`, `package.json`, `themes/theme-tokens.js` et
  `gabarits/_commun/diaporama.css` (seul fichier des diaporamas touché, pour le point 6).
- `catalog-bundle.js` est généré : en cas de conflit, le refaire avec `npm run build` plutôt que
  le résoudre à la main.
- Traces laissées sur la machine : une ligne `node_modules` dans `.git/info/exclude` (pour le lien
  du worktree), le dossier des profils Chrome réutilisés dans le dossier temporaire
  (`kc-chrome-profiles`, 4 profils au plus) et une quarantaine de dossiers d'essai d'eval gardés pour juger les
  livrables (`/private/tmp/e-*`, parmi ceux d'autres sessions ; mon script en a ouvert les droits
  de lecture). Ils peuvent être supprimés.

Les specs ont été écrites et décidées en autonomie, comme la mission le permettait. Elles sont au
statut « livrée » et restent à relire : [justesse-par-defaut.md](../../specs/justesse-par-defaut.md),
[sortie-reproductible.md](../../specs/sortie-reproductible.md) et
[diaporama-chiffre-cle.md](../../specs/diaporama-chiffre-cle.md). Le choix de garder le cache des
scripts est écrit dans [0008-profils-chrome-reutilises.md](../../decisions/0008-profils-chrome-reutilises.md),
avec la façon de revenir en arrière.

## 1. Un graphique juste par défaut

**Le problème.** Un agent qui appelle `make` sans imposer le graphique recevait souvent un
graphique faux, et l'audit répondait « 0 erreur ». Exemple : pour la satisfaction de 7 agences en
2023 et 2025, les deux années étaient empilées. Lille affichait « 152 », la somme de deux
pourcentages.

**Ce qui change.** Mêmes commandes, relancées par [capturer.sh](capturer.sh) :

| Cas (données dans `test/fixtures/justesse/`) | Avant                                                           | Après                                          |
| -------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------- |
| Satisfaction de 7 agences, 2023 et 2025      | années empilées, « 152 »                                        | une ligne par agence, de 2023 à 2025           |
| Écarts au budget (une hausse est mauvaise)   | tout en bleu, même image qu'en « une hausse est bonne »         | dépassements en rouge, économies en vert       |
| Budget publicitaire et ventes                | axes « Dépenses R&D » et « Croissance du CA » (texte d'exemple) | axes « Budget pub (k€) » et « Ventes (k€) »    |
| Du résultat 2024 au résultat 2025            | barres triées, totaux mêlés aux variations                      | un pont, du total de départ au total d'arrivée |
| Planning d'une migration                     | semaines et pourcentages sur le même axe                        | un planning, avec le trait du jour             |
| Carte du revenu récurrent                    | « +12.4% »                                                      | « +12,4 % »                                    |

Les règles ajoutées, en mots simples :

- Des périodes (2023, 2025, T1, janvier) ne sont jamais additionnées.
- Un planning se reconnaît à ses colonnes début, fin, avancement, ou à l'option `--today`.
- Un pont se reconnaît par le calcul : le dernier total égale le premier plus les variations,
  avec au moins une baisse. Un tableau qui finit par une ligne « Total » n'est pas pris pour un pont.
- Les titres d'axe viennent du nom des colonnes. Plus aucun texte d'exemple n'apparaît sur
  d'autres données.
- Sur des barres positives et négatives, la couleur suit le signe et la polarité.
- Les étiquettes de valeur des barres, les variations des cartes KPI et la légende « R² »
  s'écrivent à la française, avec le même nombre de décimales dans une série. Ce n'est pas
  encore vrai partout : les infobulles et quelques graphiques (planning, cartogramme, sunburst)
  affichent toujours « 80% » ou « -2,7 ».

**Preuves.**

- Captures : `exemples/avant/` et `exemples/apres/`, planche [planche.png](planche.png).
- Tests : `test/justesse-tests.js`, 40 tests, vus rouges avant le code (22 en échec sur 30 au
  premier passage).
- Navigateur : les 6 pages s'ouvrent avec le rendu « ok » et une console vide (contrôle par un
  agent Haiku avec `agent-browser`).
- Rien n'est cassé ailleurs : 73 templates rendus sur 73, 584 snapshots vérifiés. 24 snapshots ont
  été régénérés, une ligne chacun : la légende « R² = 0.99 » devient « R² = 0,99 ».
- Diaporamas : ils héritent de ces changements. La fixture `complet`, compilée avec l'ancien et
  le nouveau code, garde le même plan, les mêmes templates et 6 graphiques rendus sur 6. Seule
  différence visible : la diapositive chiffre-clé passe de « +12.4% » à « +12,4 % ». Un
  diaporama avec des décimales ou des barres négatives changera donc d'aspect après la reprise.

## 2. Une sortie reproductible

**Le problème.** Deux appels identiques de `make` donnaient deux pages différentes : les
identifiants internes étaient tirés au hasard. Impossible de comparer deux sorties, et chaque
`git diff` montrait du bruit.

**Ce qui change.** Les identifiants viennent du contenu de la spec et de la place du graphique
dans la page.

**Preuves.** `cmp` sur deux `make` identiques : « differ » avant, identiques après.
`test/reproductible-tests.js` : 6 tests, dont les 73 templates compilés deux fois.

**Limite.** Deux extraits (`--format snippet`) de la même spec ont le même identifiant. À ne pas
coller deux fois dans une même page.

## 3. Un contrôle de rendu plus rapide

**Le problème.** `make` passe l'essentiel de son temps dans Chrome, pour vérifier le rendu.
Chaque contrôle créait un profil Chrome neuf.

**Ce qui change.** Les profils sont réutilisés. Deux contrôles simultanés ne partagent jamais le
même profil, et le dossier ne grossit pas (4 profils libres au plus).

**Preuves.** Dix exécutions de chaque version, en alternance, même page, même machine :

| Mesure (médiane)                                  | Avant  | Après  | Gain |
| ------------------------------------------------- | ------ | ------ | ---- |
| `kit-charts check`, page par défaut (scripts CDN) | 1,29 s | 0,96 s | 26 % |
| `kit-charts make` entier, page par défaut         | 1,22 s | 0,91 s | 25 % |
| `kit-charts check`, page `--offline`              | 1,08 s | 0,97 s | 10 % |

`test/render-pool-tests.js` (20 tests) couvre le partage, le nettoyage, la borne du dossier et
ses droits d'accès.

**À savoir.** Le gain vient surtout du cache : un profil réutilisé garde les scripts de Chart.js
déjà téléchargés. Sur une page hors ligne, qui ne télécharge rien, il reste 10 %. Conséquence :
avec un cache déjà rempli, `check` peut dire « ok » alors que le CDN est injoignable à ce moment.
Les adresses sont à version exacte, donc une mauvaise adresse reste détectée. La spec demandait
20 % sur la page par défaut : le critère est tenu, mais pour une autre raison que prévu. Si tu
préfères un contrôle qui retélécharge toujours, il suffit de revenir à un profil neuf par appel.

## 4. Un skill plus léger

**Le problème.** `SKILL.md` est relu à chaque appel de l'agent. Deux passages (pages à plusieurs
graphiques et export, commandes pas à pas) ne servent ni à `make` ni à `deck`.

**Ce qui change.** Ces passages sont dans `references/pages-export.md`, lu seulement au besoin.
Le skill dit aussi ce que `make` repère désormais seul, et quelle polarité choisir pour des
écarts positifs et négatifs (ajout issu des essais avec de vrais agents, voir plus bas).

**Preuves.** Les deux bancs de mesure du dépôt, inchangés :

| Mesure                                 | Avant  | Après  |
| -------------------------------------- | ------ | ------ |
| Taille de `SKILL.md` (tokens)          | 2 445  | 2 303  |
| Tokens lus, 9 cas `make`               | 69 659 | 65 825 |
| Tokens lus, 3 cas de diaporama         | 45 211 | 43 223 |
| Gain du cas de diaporama le plus lourd | 10 %   | 13 %   |

**Limites.** Ces bancs comptent chaque relecture du skill au prix fort : ils ignorent le cache de
prompt, donc le gain réel en dollars est plus faible. Aucun cas d'eval ne demande une page à
plusieurs graphiques ou un export seul : le bon usage de la nouvelle référence n'est pas prouvé.

## 5. Un test d'export réparé

`npm run test:export` échouait avant la session (6 sur 7). Le test attendait une courbe lissée,
alors que les lignes sont droites depuis la revue visuelle (pas d'interpolation inventée). Le
produit avait raison, le test était périmé. Il passe (7 sur 7) et rougit toujours si le tracé
de la ligne disparaît de l'export SVG (vérifié en cassant le code, puis en le rétablissant).

## 6. Une diapositive chiffre-clé lisible du fond de la salle

**Le problème.** Sur la diapositive faite pour montrer un seul chiffre, ce chiffre mesurait 67 px,
à peine plus que le titre (64 px). Il était enfermé dans une carte bordée, et la moitié basse de
la diapositive restait vide. Exemple : « 148 500 € » de revenu récurrent ne ressortait pas plus
que le texte autour.

**Ce qui change.** Dans une diapositive chiffre-clé, le chiffre est posé sur la page, sans carte.
Il est centré en hauteur, et sa variation se lit juste à côté.

**Preuves.** Mesures dans la page, en mode présentation 1920×1080 :

| Mesure                          | Avant                          | Après                     |
| ------------------------------- | ------------------------------ | ------------------------- |
| Taille du chiffre               | 67 px                          | 168 px                    |
| Taille du titre (pour comparer) | 64, 58 ou 80 px selon le style | inchangée                 |
| Carte bordée autour du chiffre  | oui                            | non                       |
| Centre du chiffre, en hauteur   | 40 à 44 % de la page           | 50 à 54 %                 |
| Variation (« +12,4 % »)         | 24 px, à 600 px du chiffre     | 40 px, à 32 px du chiffre |
| Libellé et texte de comparaison | 26 px                          | 30 px                     |

- Captures : [planche-diapositives.png](planche-diapositives.png), détail dans `diapositives/`
  (3 styles, plus un chiffre long « 1 248 500 € » avec un commentaire de trois lignes).
- Tests : `test/chiffre-cle-tests-chrome.js`, 96 mesures dans Chrome, 24 vues rouges avant le
  code. Lancé par `npm run test:deck`.
- Rien d'autre ne bouge : la diapositive « graphique » donne la même capture, octet pour octet,
  avant et après. Les 440 tests existants du diaporama restent verts. Hors diaporama, la carte
  KPI garde sa bordure et ses tailles (584 snapshots identiques).
- Contraste des textes gris, calculé depuis les couleurs lues dans la page : 4,8 pour 1 sur fond
  clair, 5,4 pour 1 sur fond sombre.

- Autres formes de données, contrôlées à part dans les trois styles : une carte avec tous ses
  champs facultatifs (note de bas, comparaison longue) et une carte réduite à sa valeur. Aucun
  débordement, aucun chevauchement, captures regardées.

**Une règle du projet est pliée.** La décision 0007 dit que les tailles des graphiques ne
changent pas dans une diapositive. Ce point y fait exception, pour la seule carte `kpi-standard`
du gabarit chiffre-clé. L'exception et la façon de revenir en arrière sont écrites dans
[0009-chiffre-cle-tailles-propres-au-gabarit.md](../../decisions/0009-chiffre-cle-tailles-propres-au-gabarit.md).

**Limites.** Seule la carte `kpi-standard` est concernée : les autres cartes KPI gardent leur
rendu d'avant. Un chiffre de 10 chiffres ou plus serait rogné. La règle vise l'intérieur de la
carte par position, faute de noms stables dans le template : elle est à revoir si la carte change.

## Essais avec de vrais agents

### Quatre demandes qui ne nomment pas le graphique : 3 livrables justes sur 12, puis 12 sur 12

Quatre demandes écrites pour cette session, comme un utilisateur les formulerait : « montre
comment la satisfaction de nos agences a évolué entre 2023 et 2025 », « montre l'écart au budget
de nos services, je veux voir tout de suite qui dépasse », « montre le lien entre notre budget
publicitaire et nos ventes », « montre l'écart de délai de livraison de nos entrepôts, un écart
positif est un retard ». Sonnet, 3 essais par demande et par version, rien de publié.

Chaque livrable est jugé par un script, pas par un modèle : il reprend la spec écrite par
l'agent, la recompile avec le kit de la même version, l'exporte en SVG et regarde le résultat.

| Demande                   | Ce que le script contrôle                           | Avant        | Après         |
| ------------------------- | --------------------------------------------------- | ------------ | ------------- |
| Satisfaction 2023 et 2025 | les deux années ne sont pas additionnées            | 3 sur 3      | 3 sur 3       |
| Écarts au budget          | des barres rouges et des barres vertes dans la page | 0 sur 3      | 3 sur 3       |
| Budget pub et ventes      | aucun titre d'axe tiré de l'exemple du kit          | 0 sur 3      | 3 sur 3       |
| Retards de livraison      | des barres rouges et des barres vertes dans la page | 0 sur 3      | 3 sur 3       |
| **Livrables justes**      |                                                     | **3 sur 12** | **12 sur 12** |

La colonne « Après » est le dernier passage, sur le code livré, les quatre demandes rejouées
ensemble.

Ce que ces essais ont appris en route :

- Sur les écarts au budget, un premier passage « après » ne donnait que 1 livrable juste sur 3.
  Dans les deux autres, l'agent avait choisi la polarité `TARGET_BASED`, parce que le skill cite
  « budget » sur cette ligne, et les barres restaient bleues. Une phrase a été ajoutée au skill
  (écarts positifs et négatifs : `LOWER_IS_BETTER` si dépasser est mauvais). Résultat : 3 sur 3.
- La quatrième demande (retards de livraison) a été écrite après coup, avec d'autres mots, pour
  vérifier que le gain ne tenait pas à la formulation « budget ». Premier passage « après » :
  0 juste sur 3. La polarité était bonne, mais le titre citait un entrepôt (« Lille… »), donc la
  mise en avant déduite du titre grisait les autres barres et effaçait le rouge et le vert.
  Correctif : sur des barres positives et négatives avec une polarité, la mise en avant n'est
  plus déduite du titre (`--focus` l'impose toujours). Test rouge puis vert, résultat 3 sur 3.
- Sur la satisfaction, l'ancienne version était déjà juste : Sonnet imposait `slope-chart`. La
  nouvelle laisse `make` choisir (`dumbbell-chart`).
- Ma première formulation du troisième cas était une question (« y a-t-il un lien… ») : Sonnet
  répondait par un calcul, sans graphique, dans les deux versions. Le cas a été reformulé puis
  rejoué.

Limites : 3 essais par cas, un seul modèle, des demandes écrites par l'auteur des changements,
et deux d'entre elles ont servi à corriger le kit avant le dernier passage. Une cinquième
demande, jamais vue, pourrait encore échouer.
Les cas et le script sont dans [evals/](evals/) (`cas-cibles/`, `juger-cible.js`).

### Les 9 cas d'eval historiques : ni régression, ni gain

Les 9 cas d'eval graphiques du dépôt ont été rejoués avec `claude plugin eval`, sur la version
d'avant et sur la version d'après (avant l'ajout de la phrase sur les écarts), sans rien publier.
Résultat honnête : **aucune régression, aucun gain mesurable par ces evals.**

| Modèle (essais)         | Version | Note moyenne | Essais réussis | Skill déclenché | Coût de l'agent par essai |
| ----------------------- | ------- | ------------ | -------------- | --------------- | ------------------------- |
| Sonnet (18 par version) | avant   | 0,73         | 6 sur 18       | 17 sur 18       | 0,099 USD                 |
| Sonnet (18 par version) | après   | 0,72         | 5 sur 18       | 18 sur 18       | 0,096 USD                 |
| Haiku (27 par version)  | avant   | 0,40         | 3 sur 27       | 13 sur 27       | 0,006 USD                 |
| Haiku (27 par version)  | après   | 0,46         | 3 sur 27       | 11 sur 27       | 0,006 USD                 |

Pourquoi ces evals ne montrent rien, d'après les traces :

- Sur les trois cas où le choix par défaut a changé (classement, planning, pont), Sonnet impose
  déjà le graphique avec `--template`, dans les deux versions. Le gain du lot 1 profite aux
  appels sans `--template`, que ces cas ne provoquent pas.
- Plusieurs correcteurs exigent « validate-chart.js a été exécuté » ou lisent la spec dans la
  trace. Or `make` fait l'audit lui-même et n'affiche pas la spec : ces critères échouent pour
  les deux versions.
- Haiku ne déclenche le skill qu'une fois sur deux environ (13 puis 11 essais sur 27). Le reste
  du temps il répond par un tableau, en un tour. Les écarts entre versions sont du bruit. Les
  traces gardées par l'outil d'eval sont tronquées : le nombre d'appels du CLI n'a pas pu être
  compté de façon fiable.

Conditions de l'essai : le bac à sable des evals ne voit pas le CLI installé. Chaque version a
donc été copiée en plugin autonome, avec la ligne « Commande » du skill pointant vers la copie.
Même montage, mêmes cas, mêmes réglages pour les deux versions. Chrome ne démarre pas dans ce
bac à sable.

## Ce que la relecture a corrigé

Un agent Opus a relu tout le diff. Sept défauts réels ont été corrigés avant la fin, chacun avec
un test vu rouge :

- un profil Chrome pouvait être supprimé pendant son usage ;
- « Marseille » ou « Mayenne » étaient pris pour des mois ;
- 0,04 s'affichait « 0,0 » ;
- `--today` sur des données sans planning donnait un message illisible ;
- une série mensuelle pouvait être prise pour un pont ;
- le nuage relié était proposé sans colonne de temps ;
- un premier correctif avait cassé les séries hebdomadaires (S1 à S12), rétablies.

Le contrôle de sécurité automatique a aussi relevé que le dossier des profils Chrome était
ouvert aux autres comptes de la machine sous Linux. C'est corrigé : le
dossier est privé (droits 0700), vérifié avant chaque usage, et un dossier douteux n'est pas
utilisé. Non vérifié sur un Linux à plusieurs comptes ni sous Windows.

## Vérifications finales

Lancées sur le code livré, dans le worktree, après le dernier changement :

| Commande              | Résultat                                                                                                                    |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `npm run check`       | format, lint (0 erreur), typage et tests verts                                                                              |
| `npm test`            | intégration 118, parcours `make` 37, justesse 40, reproductible 6, pool 20, diaporama 205, 584 snapshots, 2 bancs de tokens |
| `npm run test:render` | 73 pages rendues sur 73                                                                                                     |
| `npm run test:deck`   | 440 sur 440, puis 96 sur 96 pour la diapositive chiffre-clé                                                                 |
| `npm run test:export` | 7 sur 7                                                                                                                     |
| `npm run test:narrow` | 15 sur 15                                                                                                                   |
| `npm run test:cli`    | conforme                                                                                                                    |

162 tests ont été ajoutés (40, 6, 20 et 96). Les tests existants du diaporama n'ont pas changé de
résultat.

## Limites et points non prouvés

- Les evals n'ont pas pu lancer Chrome dans leur bac à sable : le rendu y sort « indisponible »,
  pour les deux versions.
- Petits écrans (390 px) : libellés coupés sur les barres horizontales et le pont. Vu sur
  l'« après », non comparé à l'« avant ».
- Quatre templates (`bar-target-overlay`, `pareto-chart`, `stacked-total-line`,
  `price-indicator-overlays`) n'affichent plus de titre d'axe d'exemple, mais ne savent pas
  encore en recevoir un.
- Deux modèles nommés « S23 » et « S24 » en colonnes sont pris pour des semaines.
- `npm test` passe de 33 s à environ 37 s (65 tests de plus).

## Pistes vues, non traitées

Classées par gain attendu. Aucune n'a été codée.

1. **Un chiffre faux dans un titre n'est pas détecté.** Dans la fixture `complet`, « Le Sud
   devance le Nord de 290 ventes » alors que les barres donnent 355 et 1 080. Une règle pourrait
   comparer chaque chiffre du titre aux valeurs, sommes, écarts et parts calculables.
2. **Carte KPI : style en ligne coupé.** Dans `kpi-standard`, l'attribut `style` de la carte est
   coupé après la police quand son nom porte des guillemets (« IBM Plex Sans » dans un
   diaporama). La suite du style est perdue. Vérifié dans la page rendue, avant comme après,
   non corrigé.
3. **Textes des graphiques trop petits en salle.** 20 à 22 px dans une diapositive 1920×1080,
   sous le minimum de 24 px du diaporama lui-même, y compris dans le style `projection`.
4. **Le skill ne se déclenche qu'une fois sur deux avec Haiku** (24 essais sur 54). Mesuré dans
   un montage d'eval particulier (skill copié en plugin) : à confirmer avec le skill installé
   normalement avant d'en tirer une conclusion.
5. **Correcteurs des evals périmés.** Plusieurs exigent encore « validate-chart.js a été
   exécuté », alors que `make` fait l'audit lui-même. Ils échouent pour les deux versions.
6. **`describe-deck`** liste 35 codes d'erreur sans les seuils qui éviteraient la correction.
7. **Infobulles** qui masquent l'élément survolé (planning, pont, nuage, barres).
8. **`deck-tests.js`** lance 323 processus à la suite : 17 s sur les 33 s de `npm test`.
9. Courbes multiples : la première série ressort sans raison. Violon en thème sombre : médiane
   invisible. Diapositives de structure tassées en haut.

## Coût de la session

- Evals avec de vrais agents : 14,42 USD au total (13 lancements, juges compris), rien de publié.
- Sous-agents : 4 audits (3 Opus, 1 Haiku), 2 écritures de tests (Opus), 7 implémentations ou
  correctifs (Opus), 1 relecture (Opus), 2 vérifications au navigateur (Haiku).
- Le passage du contexte à 1 M n'a pas pu être fait par la session elle-même : l'application
  réserve ce choix au menu des modèles.
