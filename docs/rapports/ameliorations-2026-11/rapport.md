# Améliorations de kit-charts : compte rendu des 10 et 12 novembre 2026

## En une minute

Quatre audits ont cherché ce qui gêne le plus la transmission du message : graphiques, diapositives,
outillage pour les agents (CLI et skill), exploration à l'écran. Dix améliorations ont été
retenues, codées et prouvées (six le 10 novembre, quatre ensuite). Rien n'a été poussé. Les 26
premiers commits sont déjà sur `feat/diaporamas`, les suivants sur une branche à part (voir
« Où est le travail »).

| Amélioration                                         | Nature                          | Avant                                                      | Après                                                                                             |
| ---------------------------------------------------- | ------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| 1. Un graphique juste par défaut                     | cognitif, esthétique            | 5 graphiques faux ou trompeurs sur 6 cas, « 0 erreur »     | 6 graphiques justes sur 6, mêmes commandes                                                        |
| 2. Une sortie reproductible                          | déterminisme                    | deux `make` identiques, deux pages différentes             | pages identiques octet pour octet                                                                 |
| 3. Un contrôle de rendu plus rapide                  | vitesse                         | `check` : 1,29 s                                           | 0,96 s (26 % de moins, 10 % hors ligne)                                                           |
| 4. Un skill plus léger                               | coût en tokens                  | 2 445 tokens, 69 659 lus sur 9 cas                         | 2 324 tokens, 66 392 lus (4,7 % de moins)                                                         |
| 5. Un test d'export réparé                           | fiabilité des preuves           | `test:export` 6 sur 7                                      | 7 sur 7                                                                                           |
| 6. Une diapositive chiffre-clé lisible               | esthétique, cognitif            | chiffre de 67 px dans une carte bordée                     | chiffre de 168 px, sans carte, 3 styles                                                           |
| 7. Un chiffre faux dans un titre est signalé         | cognitif                        | aucun contrôle                                             | 11 titres faux signalés sur 15 (jeu neuf, fermé jusqu'à la décision), aucune fausse alerte sur 20 |
| 8. Des graphiques lisibles en salle                  | esthétique, cognitif            | graduations 22 px, valeurs 20 px                           | 24 px, 28 px en style projection                                                                  |
| 9. Des evals qui jugent le vrai parcours             | fiabilité des preuves           | 6 essais réussis sur 18 (correcteurs périmés)              | 22 sur 26 à code égal, et les 4 échecs désignent un vrai défaut (point 10)                        |
| 10. Un compte rendu même quand Chrome ne démarre pas | coût, fiabilité pour les agents | 22 essais réussis sur 26, 6,4 tours et 0,121 USD par essai | 25 sur 26, 4,9 tours et 0,108 USD par essai                                                       |

**Comment lire les preuves.** Chaque ligne a sa propre mesure avant et après, détaillée dans sa
section : un compte de graphiques justes, une durée, un nombre de tokens, une taille en pixels. Le
jeu d'eval de 13 cas, lui, ne mesure que le point 10. Il rend 22 essais réussis sur 26 avant comme
après les points 1 à 8, parce que ses cas imposent presque tous le graphique à tracer : il ne
peut pas voir ces gains. Ce n'est pas une preuve qu'ils existent, ni qu'ils manquent.

Trois planches montrent l'avant et l'après, côte à côte : [planche.png](planche.png) (six cas de
graphiques), [planche-diapositives.png](planche-diapositives.png) (diapositive chiffre-clé, trois
styles) et [planche-textes.png](planche-textes.png) (textes des graphiques en diapositive).

**Avec de vrais agents.** Sur quatre demandes qui ne nomment pas le graphique, Sonnet livre 3
pages justes sur 12 avec l'ancienne version et 12 sur 12 avec la nouvelle (livrables jugés par
script). À savoir : deux corrections sont nées de ces essais mêmes. Une phrase du skill a été
écrite après l'échec du cas « budget » (1 juste sur 3 sans elle). Une règle de priorité a été
changée après l'échec d'une quatrième demande, écrite pour vérifier (0 juste sur 3 avant le
correctif). Le 12 sur 12 est donc mesuré sur des demandes qui ont servi à régler le kit. Les 9
cas d'eval historiques, eux, ne montrent ni régression ni gain : ils imposent presque tous le
graphique.

**Contre-épreuve à l'aveugle.** Huit demandes neuves, écrites par un autre agent qui ne savait
pas ce qui avait changé : 24 livrables justes sur 24 avec l'ancienne version, 24 sur 24 avec
celle de 16 h le 12 novembre (`2254e30`). Pas de régression, pas de gain de justesse prouvé sur
des demandes quelconques. Le coût par essai baisse de 0,104 à 0,097 USD. Aucun essai avec de
vrais agents n'a tourné sur les derniers ajouts à la règle du titre (point 7).

Une réserve à lire avant le reste : le gain de vitesse vient surtout du cache des scripts, pas de
la création du profil Chrome (voir le point 3).

## Où est le travail

Une autre session écrivait dans le dossier pendant celle-ci (spec et evals du diaporama modifiées
à 12 h 50). Le travail a donc été isolé, comme le demande la règle du projet (un worktree par
session).

- Worktree : `.claude/worktrees/ameliorations`, branche `ameliorations-kit`. Rien n'est poussé,
  aucune PR.
- Base : le commit `3c36b51`, un instantané de l'arbre de travail tel qu'il était le 10 novembre
  à 12 h 55 (fichiers suivis et non suivis, sans `.env`).
- Déjà repris, avec ton accord : les 26 premiers commits sont sur `feat/diaporamas`, qui pointe
  sur `2254e30`. Voir ces changements : `git diff 3c36b51..2254e30`.
- Pas encore repris : les derniers commits de `ameliorations-kit` (les deux ajouts du soir à la
  règle du titre, point 7, et ce rapport). Ils suivent `2254e30` sans bifurcation. Voir :
  `git log 2254e30..ameliorations-kit`. Les reprendre, depuis le dossier principal :
  `git merge --ff-only ameliorations-kit`. Ce n'est pas fait : c'est ta branche.
- `catalog-bundle.js` est généré : en cas de conflit, le refaire avec `npm run build` plutôt que
  le résoudre à la main.
- Vu dans le dossier principal, non touché : 33 fichiers non suivis sous
  `.agents/skills/kit-charts/evals/*/graders/`. Ce sont les anciens correcteurs d'eval,
  supprimés par le commit `d7c777b` (point 9) : mêmes chemins, mêmes contenus, octet pour octet.
  Leurs dossiers ont été modifiés le 12 novembre vers 21 h 12. Cause inconnue : aucune session
  Claude de ce projet n'a lancé de commande à cette heure-là (journaux relus). Une
  synchronisation du Bureau est possible, sans preuve. Les correcteurs à jour sont suivis par
  git. À toi de voir s'il faut supprimer ces copies.
- Traces laissées sur la machine : une ligne `node_modules` dans `.git/info/exclude` (pour le lien
  du worktree), le dossier des profils Chrome réutilisés dans le dossier temporaire
  (`kc-chrome-profiles`, 4 profils au plus) et une quarantaine de dossiers d'essai d'eval gardés pour juger les
  livrables (`/private/tmp/e-*`, parmi ceux d'autres sessions ; mon script en a ouvert les droits
  de lecture). Ils peuvent être supprimés.

Les specs ont été écrites et décidées en autonomie, comme la mission le permettait. Elles sont au
statut « livrée » et restent à relire : [justesse-par-defaut.md](../../specs/justesse-par-defaut.md),
[sortie-reproductible.md](../../specs/sortie-reproductible.md),
[diaporama-chiffre-cle.md](../../specs/diaporama-chiffre-cle.md),
[titre-chiffres.md](../../specs/titre-chiffres.md),
[diaporama-textes-graphiques.md](../../specs/diaporama-textes-graphiques.md) et
[chrome-indisponible.md](../../specs/chrome-indisponible.md). Trois décisions
disent comment revenir en arrière :
[0008](../../decisions/0008-profils-chrome-reutilises.md) (cache des scripts gardé),
[0009](../../decisions/0009-chiffre-cle-tailles-propres-au-gabarit.md) (tailles du chiffre-clé) et
[0010](../../decisions/0010-plancher-des-textes-de-graphique-en-diaporama.md) (plancher des textes).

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
- Sur des barres positives et négatives, la couleur suit le signe et la polarité. Si le titre
  cite une barre (« Lille… »), elle n'est plus mise en avant en gris et bleu, et `make` le dit
  en une ligne, avec l'option pour l'imposer (`--focus "Lille"`). Ajout du 12 novembre.
- Les étiquettes de valeur des barres, les variations des cartes KPI et la légende « R² »
  s'écrivent à la française, avec le même nombre de décimales dans une série. Ce n'est pas
  encore vrai partout : les infobulles et quelques graphiques (planning, cartogramme, sunburst)
  affichent toujours « 80% » ou « -2,7 ».

**Preuves.**

- Captures : `exemples/avant/` et `exemples/apres/`, planche [planche.png](planche.png).
- Tests : `test/justesse-tests.js`, 43 tests, vus rouges avant le code (22 en échec sur 30 au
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
| Taille de `SKILL.md` (tokens)          | 2 445  | 2 324  |
| Tokens lus, 9 cas `make`               | 69 659 | 66 392 |
| Tokens lus, 3 cas de diaporama         | 45 211 | 43 517 |
| Gain du cas de diaporama le plus lourd | 10 %   | 13 %   |

Remesuré le 12 novembre sur le code livré. Le skill a repris 21 tokens depuis le 10 novembre
(2 303) : une phrase sur la mise en avant des écarts signés.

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

**Correctif du 12 novembre : un chiffre long ne déborde plus.** Trois formes cassaient la
diapositive : un chiffre long et signé (« −123 456 789,1 »), une unité longue (« 148 500 € par
client actif »), une note longue. Le chiffre ou l'unité étaient coupés. Désormais l'unité passe
à la ligne sous le chiffre, et le chiffre rétrécit par paliers jusqu'à tenir.

| Forme (style éditorial)             | Avant                                | Après                   |
| ----------------------------------- | ------------------------------------ | ----------------------- |
| Chiffre signé « −123 456 789,1 »    | dernier chiffre coupé                | entier, 144 px          |
| Unité longue « € par client actif » | unité coupée (« € par client acti ») | entière, chiffre 160 px |
| Chiffre, unité et note tous longs   | chiffre coupé, unité invisible       | tout tient, 120 px      |

Captures : `diapositives/formes-avant-*.png` et `formes-apres-*.png` (4 formes). Tests : 111
mesures de plus dans `test/chiffre-cle-tests-chrome.js` (207 au total), 16 vues rouges.

**Limites.** Seule la carte `kpi-standard` est concernée : les autres cartes KPI gardent leur
rendu d'avant. Quand chiffre, unité et note sont tous longs, le chiffre descend à 120 px, sous
le double du titre. L'ajustement se fait à l'affichage de la diapositive : sans JavaScript, un
chiffre long déborde comme avant. La règle vise l'intérieur de la carte par position, faute de
noms stables dans le template : elle est à revoir si la carte change.

## 7. Un chiffre faux dans un titre est signalé

**Le problème.** Le titre porte le message, et c'est l'agent qui l'écrit. Rien ne contrôlait ses
chiffres. Exemple : « Lille dépasse Paris de 45 k€ » sur des ventes de 320 et 280 k€, soit un
écart de 40.

**Ce qui change.** L'audit compare chaque chiffre du titre à ce que les données donnent :
valeurs, sommes, écarts, parts, évolutions en pourcentage. Un chiffre introuvable donne un
avertissement, jamais bloquant, avec les valeurs proches. Exemple réel :

```
make ventes.csv --title "Lille devance Paris de 60 ventes"
avert. Le titre cite 60, que les données ne donnent pas. Les plus proches : écart Lille − Paris = 40
```

Le même titre avec « 40 » ne dit rien. Un pourcentage ne se compare qu'à un pourcentage, des
« points » qu'à un écart. Un chiffre qui vient d'ailleurs (un objectif) peut être justifié dans
le rapport.

**Ajout du 12 novembre : le sujet du titre.** Quand le titre commence par un libellé des données
(« Lille gagne 12 points »), le chiffre doit porter sur ce libellé. Avant, 12 passait : c'est
l'écart entre Toulouse et Bordeaux. Lille gagne 16 points. De même, « l'EBIT » désigne « EBIT
2024 » et « EBIT 2025 » : « L'EBIT recule de 3 M€ » est signalé (le recul est de 1,2).

**Ajouts du 12 novembre au soir : le chiffre doit répondre à la phrase.** Après le premier ajout,
4 titres faux sur 10 passaient encore : leur chiffre existait dans les données, mais ailleurs.
Onze règles de plus, chacune avec son exemple dans la [spec](../../specs/titre-chiffres.md). Les
principales, en mots simples :

- Une évolution se calcule de l'ancien vers le récent, et un dépassement par rapport au budget.
  Budget 1 200, réalisé 1 345 : « dépasse son budget de 11 % » est signalé, « de 12 % » passe.
- Le titre dit « en 2025 » : le chiffre de 2024 ne compte plus. « La Production représente 40 %
  des effectifs en 2025 » est signalé (40 % est la part de 2024).
- Les comptages en lettres sont lus. « Six services sur sept renforcent leurs équipes » est
  signalé quand cinq le font. « Une vente sur 8 » passe quand la part vaut 12 %.
- Une usine se nomme par sa ville. « Roanne » désigne « Usine de Roanne ».
- Des données en pourcentage qui ne disent pas leur unité ne déclenchent plus d'alerte à tort.
- « 201 M€ » est signalé quand les données sont en k€.

Exemple réel, avant et après, sur les écarts au plan de 8 usines (`make` sur
`test/fixtures/titre-chiffres/jeu3/ecarts-production.csv`) :

| Titre                                                               | Avant (`2254e30`)                                                         | Après (`3560862`)                                    |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------- |
| Juste : « Roanne accuse le plus gros retard, à 9,5 % sous le plan » | 1 avertissement, à tort                                                   | aucun avertissement                                  |
| Faux : « … à 6,8 % sous le plan »                                   | signalé, indice inutile (« évolution de Roanne à Valenciennes = 28,4 % ») | signalé, indice utile (« Usine de Roanne = −9,5 % ») |

**Preuves.** Trois jeux de titres, étiquetés juste ou faux à part de la règle, dans
`test/fixtures/titre-chiffres/`. Le troisième (80 titres sur cinq fichiers de données neufs) a
été écrit par un autre agent, qui n'a lu ni la règle ni ses tests. Je l'ai coupé en deux avant
de l'ouvrir : une moitié lue pour comprendre les ratés, une moitié gardée fermée jusqu'à la
décision. La règle n'a jamais été réglée sur la moitié fermée : c'est la mesure la plus fiable.

Avant = version de 16 h (`2254e30`). Après = version livrée (`3560862`).

| Jeu                                   | Faux signalés, avant | Faux signalés, après | Justes signalés à tort, avant | Justes signalés à tort, après |
| ------------------------------------- | -------------------- | -------------------- | ----------------------------- | ----------------------------- |
| Troisième jeu, moitié fermée          | 10 sur 15 (67 %)     | 11 sur 15 (73 %)     | 4 sur 20 (20 %)               | 0 sur 20                      |
| Troisième jeu, moitié lue             | 8 sur 15 (53 %)      | 13 sur 15 (87 %)     | 6 sur 25 (24 %)               | 0 sur 25                      |
| Troisième jeu entier                  | 18 sur 30 (60 %)     | 24 sur 30 (80 %)     | 10 sur 45 (22 %)              | 0 sur 45                      |
| Second jeu (80 titres), avec réserve  | 18 sur 30 (60 %)     | 26 sur 30 (87 %)     | 1 sur 45 (2 %)                | 0 sur 45                      |
| Premier jeu (91 titres), avec réserve | 28 sur 32 (88 %)     | 31 sur 32 (97 %)     | 2 sur 59 (3 %)                | 1 sur 59 (2 %)                |

Pour mémoire, la toute première version (10 novembre) donnait sur le premier jeu 19 faux signalés
sur 32 et 11 justes signalés à tort sur 59. La durée sur un grand tableau (60 × 5 valeurs) est
passée de 585 ms à moins de 100 ms, plafond tenu par un test.

- Le gain le plus net est ailleurs que prévu. Sur des données neuves, la règle de 16 h
  criait au loup une fois sur cinq (10 titres justes signalés sur 45). La version livrée : zéro
  sur 45. Une fausse alerte pousse l'agent à « corriger » un titre juste (effet attendu, non
  mesuré avec de vrais agents).
- Critère de décision, écrit avant la mesure : garder les ajouts si, sur la moitié fermée, les
  faux signalés ne baissent pas et les fausses alertes baissent, sans recul sur les deux premiers
  jeux. Tenu.
- Tests : `test/titre-chiffres-tests.js`, 230 tests (114 à 16 h). Ceux de chaque
  ajout ont été vus rouges avant le code. Les trois mesures sont rejouées à chaque `npm test`,
  avec un plancher au niveau mesuré.
- Aucun avertissement nouveau sur les titres justes des fixtures et des cas d'eval.

**Limites.**

- Le chiffre à retenir est celui de la moitié fermée : 11 titres faux signalés sur 15 (73 %).
  La cible que je m'étais fixée, 85 %, n'est pas atteinte. L'échantillon est petit : un titre
  pèse 7 points.
- Les 87 % et 97 % des deux premiers jeux sont optimistes. Leurs ratés ont été lus avant d'écrire
  les règles, et le test affiche les titres manqués à chaque lancement. Seule la moitié fermée
  a échappé à cette fuite, parce que sa mesure se faisait hors du test.
- Entre la première mesure et les dernières retouches, la moitié fermée est passée de 12 à 11
  faux signalés. Le titre perdu : « Quatre sites sur sept consomment plus que la moyenne du
  réseau » (3 au-dessus, 4 au-dessous : la règle accepte les deux sens). Non corrigé, pour ne
  pas régler la règle sur la moitié fermée.
- La moitié fermée est ouverte depuis la décision (je l'ai lue pour écrire ces limites). Un
  prochain réglage demandera un jeu neuf.
- Ce qui échappe encore, sur le troisième jeu : un chiffre qui existe dans les données, mais
  ailleurs. « L'atelier dépense 960 k€, soit 74 k€ au-delà de son budget » (960 est le budget,
  pas la dépense). « La ligne 3 reste en tête, à 91,2 % » (valeur de 2024, l'année n'est pas
  nommée). « Avril gagne 3 715 visiteurs sur février » (c'est l'écart avec mars). « Le musée
  franchit 1,7 million de visiteurs » pour 169 322 (échelle fausse d'un facteur 10, sur des
  données sans unité).
- Chiffres extérieurs aux données (objectif, seuil) : ils doivent être signalés, pour que
  l'agent les justifie. 3 le sont sur 5, contre 4 sur 5 avant. Les deux qui passent : « Seules
  2 lignes atteignent l'objectif de 88 % » et « 2 usines sortent de la tolérance de 8 % ».
  C'est le prix de la règle sur les pourcentages sans unité.
- Seul titre juste encore signalé à tort, sur les trois jeux : « L'EBIT recule de 6 % malgré
  6 M€ d'effets positifs » (somme de deux effets que le titre ne nomme pas).
- La valeur proche proposée n'est pas toujours la plus parlante. Une diapositive à deux
  graphiques n'est pas contrôlée. Les nuages de points, flux et cartes non plus.

## 8. Des graphiques lisibles du fond de la salle

**Le problème.** Dans une diapositive 1920×1080, les graduations mesuraient 22 px et les
étiquettes de valeur 20 px. C'est moins que le minimum que le diaporama s'impose pour son propre
texte (24 px). Le style `projection`, fait pour la salle obscure, avait les mêmes tailles.

**Ce qui change.** Chaque style fixe une taille minimale pour les textes de ses graphiques :
24 px en `editorial` et `institutionnel`, 28 px en `projection`. Seuls les petits textes
grossissent. Les barres, la place du graphique et la mise en page ne bougent pas.

**Preuves.**

- Planche [planche-textes.png](planche-textes.png) : détails à taille réelle et diapositives
  entières, trois styles. Captures dans `diapositives/textes-avant-*.png` et `textes-apres-*.png`.
- Tests : `test/textes-graphiques-tests-chrome.js`, 98 mesures dans Chrome sur deux diaporamas et
  trois styles, vues rouges avant le code. Aucun graphique ne déborde, aucune étiquette de
  catégorie ne disparaît.
- Hors diaporama, rien ne change : 584 snapshots identiques.

**Une régression vue et corrigée.** En regardant la planche, j'ai vu une graduation « 450 »
collée à « 400 » sur la diapositive de comparaison du style institutionnel. Le test ne
contrôlait pas la régularité des graduations. Un test a été ajouté (vu rouge), puis le
correctif : les 60 axes des 30 graphiques contrôlés affichent les mêmes graduations qu'avant.

**Limites.** Les cartes KPI et les tableaux (texte HTML) ne sont pas concernés. Quelques
templates ont des tailles écrites en dur (courbes multiples, radar, totaux des barres empilées) :
non vérifiés un par un.

## 9. Des evals qui jugent le vrai parcours

**Le problème.** Les correcteurs des 9 cas d'eval graphiques exigeaient l'ancien parcours pas à
pas (« validate-chart.js a été exécuté »). Or `make` fait l'audit lui-même. Ces critères
échouaient donc quoi que fasse l'agent : 6 essais réussis sur 18 avec Sonnet, sans rapport avec
la qualité du graphique.

**Ce qui change.** Les 40 critères sont réécrits pour lire ce que `make` produit (template
retenu, audit, polarité). Quatre cas sont ajoutés, où la demande ne nomme pas le graphique.

**Preuves.** Les 13 cas ont été rejoués avec Sonnet, 2 essais par cas, sur l'ancien code puis
sur le nouveau, avec les mêmes correcteurs.

| Mesure (26 essais)   | Ancien code (`3c36b51`) | Nouveau code (points 1 à 8) |
| -------------------- | ----------------------- | --------------------------- |
| Essais réussis       | 22                      | 22                          |
| Note moyenne         | 0,929                   | 0,923                       |
| Tours par essai      | 5,8                     | 6,4                         |
| Coût agent par essai | 0,118 USD               | 0,121 USD                   |

Deux lectures honnêtes. D'abord, à code égal, on passe de 6 sur 18 à 22 sur 26 : les correcteurs
jugent enfin le graphique, pas la liste des commandes. Ensuite, ce jeu ne montre aucun gain entre
l'ancien et le nouveau code. Les améliorations 1 à 8 se prouvent ailleurs (tests, captures,
demandes ciblées), pas ici.

Ces evals ont surtout servi de détecteur. Les 4 échecs ne venaient ni des graphiques ni de la
règle du titre (signalée dans 2 essais sur 26, sans tour en plus). En lisant les traces, la cause
est apparue : Chrome ne démarre pas dans le bac à sable, et le kit répond mal à cette panne.
C'est le point 10. Résumés : [evals/correcteurs-avant.txt](evals/correcteurs-avant.txt) et
[evals/correcteurs-apres.txt](evals/correcteurs-apres.txt).

## 10. Un compte rendu même quand Chrome ne démarre pas

**Le problème.** Un agent travaille souvent là où Chrome ne peut pas démarrer (bac à sable,
serveur d'intégration). Dans les evals, c'est le cas de 20 essais sur 26. Le kit répondait mal de
deux façons :

- Avec `--export png` : quatre lignes d'erreur technique, et rien d'autre. Ni graphique retenu,
  ni audit. L'agent relançait la commande une ou deux fois pour savoir si son graphique était
  juste. `update` rejouait l'export, donc la panne.
- Sans export : la première ligne disait « ÉCHEC » alors que l'audit passait. Exemple vu : pour
  les délais de livraison par entrepôt, l'agent a cru le violon refusé et a changé de graphique.

**Ce qui change.** Chrome qui ne démarre pas n'est plus un échec du graphique : la sortie dit
`OK` et `rendu : unchecked`, comme quand Chrome est absent. Si un export était demandé, le compte
rendu est complet et finit par `export png : échec, Chrome n'a pas pu démarrer`. Quand Chrome
démarre, rien ne change.

**Avant et après, même commande** (`make ca.csv --title … --export png`, faux Chrome qui sort en
code 21) :

```text
AVANT
kit-charts : Error: Chrome s'est arrêté (code 21)
    at ChildProcess.<anonymous> (…/export-chart.js:49:60)
    at ChildProcess.emit (node:events:514:20)
    at ChildProcess._handle.onexit (node:internal/child_process:323:12)

APRÈS
ÉCHEC out/index.html
template : bar-chart-vertical (recommandé, intention comparison déduite ; autres : …)
audit : 0 erreur(s), 1 avertissement(s)
rendu : unchecked (Chrome n'a pas pu démarrer (code 21))
export png : échec, Chrome n'a pas pu démarrer (code 21)
```

**Preuves.** Trois tests écrits avant le code et vus rouges (`test/workflow-tests.js`, 40 sur
40). Avec le vrai Chrome, `make --export png` écrit toujours son image (vérifié à la main,
`test:export` 7 sur 7). Puis les 13 cas d'eval rejoués, mêmes correcteurs, même modèle :

| Mesure (26 essais)                                | Avant le correctif | Après le correctif        |
| ------------------------------------------------- | ------------------ | ------------------------- |
| Essais réussis                                    | 22                 | 25                        |
| Note moyenne                                      | 0,923              | 0,990                     |
| Tours par essai                                   | 6,4                | 4,9 (23 % de moins)       |
| Coût agent par essai                              | 0,121 USD          | 0,108 USD (11 % de moins) |
| Durée par essai                                   | 40 s               | 38 s                      |
| Essais qui reçoivent l'erreur technique           | 18                 | 0                         |
| « Délais de livraison » (violon attendu)          | 0 sur 2            | 2 sur 2                   |
| « Neuf régions » (bascule en barres horizontales) | 0 sur 2            | 2 sur 2                   |

Résumé : [evals/chrome-corrige.txt](evals/chrome-corrige.txt).

**Limites.** Deux essais par cas : un écart sur un seul cas reste du bruit. Le total (tours,
coût, erreurs techniques à zéro) et le mécanisme, lui reproductible, sont plus sûrs. L'échec
restant (carte KPI, critère de polarité, 1 essai sur 2) n'est pas expliqué. Deux pannes voisines
ne sont pas couvertes : Chrome qui démarre mais ne répond pas à temps, et le dossier temporaire
laissé après une panne. Les commandes `export` et `check` appelées seules n'ont pas changé.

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

### Huit demandes écrites à l'aveugle : 24 livrables justes sur 24, avant comme après

Pour lever la réserve ci-dessus, un autre agent (Opus) a écrit huit demandes neuves et leur
script de jugement, sans savoir ce que la session avait changé. Il n'a lu que les règles
d'`AGENTS.md` d'avant la session et la liste des graphiques. Les critères ont été écrits avant
toute exécution du kit, et aucun n'a été modifié ensuite. Exemples de demandes : neuf motifs de
réclamation aux libellés longs, un coût moyen d'intervention par agence, des températures de
chambres froides à tenir entre 2 et 8 °C, des jours sans accident par site.

Sonnet, 3 essais par demande et par version, rien de publié.

| Version du kit                   | Livrables justes | Coût par essai | Tours par essai | Durée par essai |
| -------------------------------- | ---------------- | -------------- | --------------- | --------------- |
| Avant la session (`3c36b51`)     | 24 sur 24        | 0,104 USD      | 5,5             | 30 s            |
| Après les dix points (`2254e30`) | 24 sur 24        | 0,097 USD      | 5,0             | 25 s            |

Ce que ce banc dit, et ne dit pas :

- Il plafonne. L'ancienne version livrait déjà un graphique juste sur ces huit demandes. Il ne
  prouve donc aucun gain de justesse. Il montre qu'il n'y a pas de régression.
- Le coût et le nombre de tours baissent un peu (7 % et 9 %). Sur 24 essais par version, c'est
  une tendance, pas une preuve.
- Les critères jugent la spec écrite par l'agent (type de graphique, nombre de séries, polarité
  déclarée). Ils ne lisent pas l'image : une couleur fausse sans polarité déclarée passerait.
- Conséquence pour la lecture du rapport : le « 3 sur 12, puis 12 sur 12 » tient à des demandes
  qui visaient les défauts trouvés par l'audit. Sur des demandes tirées au hasard des règles, les
  deux versions font jeu égal.

Les demandes, les critères et le script sont dans [evals/aveugle/](evals/aveugle/)
(`criteres.md`, `generer-cas.js`, `juger.js`).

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

Toutes relancées le 12 novembre au soir sur le code livré (`3560862`), dans le worktree, après le
dernier changement de code :

| Commande              | Résultat                                                                                                                               |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run check`       | format, lint (0 erreur), typage et tests verts                                                                                         |
| `npm test`            | intégration 118, parcours `make` 40, justesse 43, titre 230, reproductible 6, pool 20, diaporama 205, 584 snapshots, 2 bancs de tokens |
| `npm run test:render` | 73 pages rendues sur 73                                                                                                                |
| `npm run test:deck`   | 440 sur 440, 207 sur 207 (chiffre-clé), 98 sur 98 (textes des graphiques)                                                              |
| `npm run test:export` | 7 sur 7                                                                                                                                |
| `npm run test:narrow` | 15 sur 15                                                                                                                              |
| `npm run test:cli`    | conforme                                                                                                                               |

607 tests ont été ajoutés (43, 230, 6, 20, 207, 98 et 3). Les tests existants du diaporama n'ont pas
changé de résultat.

## Limites et points non prouvés

- Les evals n'ont pas pu lancer Chrome dans leur bac à sable : le rendu n'y est jamais vérifié,
  quelle que soit la version. Le point 10 corrige la réponse du kit à cette panne, pas la panne.
- Les evals du 12 novembre comptent 2 essais par cas. Elles montrent des tendances, pas des
  écarts sûrs cas par cas.
- La règle du chiffre du titre signale 73 % des titres faux d'un jeu neuf, fermé jusqu'à la
  décision (11 sur 15). La cible de 85 % n'est pas atteinte. Les 87 % et 97 % des deux autres
  jeux sont optimistes (point 7).
- Le banc à l'aveugle de huit demandes plafonne (24 sur 24 avant comme après) : il ne prouve
  aucun gain de justesse sur des demandes quelconques.
- Aucun essai avec de vrais agents n'a tourné sur la version livrée (`3560862`). Les evals et le
  banc à l'aveugle s'arrêtent à la version de 16 h (`2254e30`). Les derniers ajouts à la règle
  du titre sont prouvés par les jeux de titres et les tests, pas par des agents.
- Les points 1 à 8 ne sont pas mesurés par le jeu d'eval de 13 cas, qui rend le même score avant
  et après. Leur preuve est la mesure propre à chaque point, et les essais sur quatre demandes
  libres (3 livrables justes sur 12, puis 12 sur 12, avec la réserve dite en tête).
- Petits écrans (390 px) : libellés coupés sur les barres horizontales et le pont. Vu sur
  l'« après », non comparé à l'« avant ».
- Quatre templates (`bar-target-overlay`, `pareto-chart`, `stacked-total-line`,
  `price-indicator-overlays`) n'affichent plus de titre d'axe d'exemple, mais ne savent pas
  encore en recevoir un.
- Deux modèles nommés « S23 » et « S24 » en colonnes sont pris pour des semaines.
- Durée de `npm test` : 33 s avant la session, environ 37 s le 10 novembre. Non remesurée au
  calme le 12 novembre : la machine était occupée par un autre projet (43 s puis 62 s mesurés
  sous charge). Les tests ajoutés à 16 h dans `npm test` (titre, 99 ; Chrome, 3) prenaient
  environ 4 s sous cette charge. Avec les 116 tests du soir, le test du titre seul prend 2,1 s.

## Pistes vues, non traitées

Classées par gain attendu. Aucune n'a été codée. Trois pistes de la première version de ce
rapport ont été traitées depuis : le chiffre du titre (point 7), les textes en salle (point 8),
les correcteurs d'eval (point 9). Le point 10 est né de la lecture des traces d'eval.

**Une erreur de ma part, rectifiée.** La première version disait que le titre « Le Sud devance
le Nord de 290 ventes » de la fixture `complet` était faux. Il est juste : 410 (Marseille) moins
120 (Roubaix) font 290. La règle du point 7 ne le signale pas.

1. **Carte KPI : style en ligne coupé.** Dans `kpi-standard`, l'attribut `style` de la carte est
   coupé après la police quand son nom porte des guillemets (« IBM Plex Sans » dans un
   diaporama). La suite du style est perdue. Vérifié dans la page rendue, avant comme après,
   non corrigé.
2. **Badge de variation peu contrasté en style projection** : 3,05 pour 1. C'est tout juste le
   minimum des grands textes (3 pour 1), et sous celui du texte courant (4,5 pour 1).
3. **Le skill ne se déclenche qu'une fois sur deux avec Haiku** (24 essais sur 54). Mesuré dans
   un montage d'eval particulier (skill copié en plugin) : à confirmer avec le skill installé
   normalement avant d'en tirer une conclusion.
4. **Correcteurs d'eval encore fragiles.** Ils lisent la trace de l'agent par motifs de texte.
   Un agent qui passe par une variable (`$KC make`) ou qui coupe la sortie (`| tail`) peut
   échouer à tort.
5. **Règle du chiffre du titre** (en partie traitée le 12 novembre, point 7). Ce qui reste : le
   sens d'un comptage (« plus que la moyenne » contre « moins que »), les mois écrits en entier
   face à des libellés abrégés (« avril » pour « Avr 2025 »), le chiffre d'une autre colonne ou
   d'une autre année quand le titre ne la nomme pas, la somme de libellés non nommés, une
   diapositive à deux graphiques. 4 titres faux sur 15 passent encore sur le jeu neuf. Un
   prochain réglage demande un jeu de titres neuf : les trois jeux actuels ont été lus.
6. **Tailles de texte écrites en dur** dans quelques templates (courbes multiples, radar, totaux
   des barres empilées) : à passer par le plancher du style.
7. **`describe-deck`** liste 35 codes d'erreur sans les seuils qui éviteraient la correction.
8. **Infobulles** qui masquent l'élément survolé (planning, pont, nuage, barres).
9. **`deck-tests.js`** lance 323 processus à la suite : 17 s sur les 33 s de `npm test`.
10. Courbes multiples : la première série ressort sans raison. Violon en thème sombre : médiane
    invisible. Diapositives de structure tassées en haut. Une donnée mal formée
    (`datasets: [null]`) fait planter une règle de l'audit.

## Coût de la session

- Evals avec de vrais agents : 28,27 USD au total (18 lancements), rien de publié. Soit 14,42 USD
  le 10 novembre (13 lancements, juges compris), trois lancements de 13 cas le 12 novembre
  (3,07, 3,15 et 2,81 USD de coût agent), puis les deux lancements du banc à l'aveugle (2,50 et
  2,32 USD).
- Sous-agents : 4 audits (3 Opus, 1 Haiku), des écritures de tests, implémentations, correctifs
  et relectures confiés à Opus pour chaque point, des captures et vérifications au navigateur
  confiées à Haiku. Pour le premier ajout du 12 novembre au point 7 : trois sous-agents Opus
  (second jeu de titres, tests, code), environ 270 000 tokens. Pour les ajouts du soir et le banc à l'aveugle :
  cinq sous-agents Opus (jeu de titres neuf, demandes à l'aveugle, tests, code), environ
  790 000 tokens, plus un sous-agent de tests arrêté en route par la limite d'usage.
- Le passage du contexte à 1 M n'a pas pu être fait par la session elle-même : l'application
  réserve ce choix au menu des modèles. C'est à toi de le faire si tu le veux pour la suite.
