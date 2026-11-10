# Spec : Suite de diapositives lourdes, fusion proposée

Statut : livrée. Date : 2026-11-10. Non relue par Louis : appliquée à sa demande explicite
(« fais en sorte que ça se fasse sans me demander de chose en plus »).

## Objectif

Quand trois diapositives lourdes se suivent, l'agent reçoit un correctif qu'il peut appliquer tel
quel, y compris dans une présentation courte à une seule partie.

## Constat de départ

Eval `deck-enchainement-lourd`, Haiku, deux séries de 3 essais du 2026-11-10 : 4 essais reçoivent
`DECK_DENSE_STREAK`, 3 livrent sans corriger. La demande dit « sans découpage en parties » et cite
trois analyses. Les trois correctifs proposés (diapositive légère, intercalaire, annexe) ne
conviennent donc pas. Le bon correctif, regrouper le chiffre d'affaires 2024 et 2025 sur une
diapositive de comparaison, n'est proposé nulle part : `DECK_SAME_MEASURE_SEQUENCE` ne se déclenche
que si `measure` est écrit.

## Comportement attendu

- `DECK_DENSE_STREAK` garde son déclenchement, sa gravité (avertissement) et son constat.
- Si la suite contient deux diapositives voisines **fusionnables**, le correctif commence par la
  fusion, écrite prête à copier, puis garde les trois autres options :
  `Correctif : fusionner les diapositives 3 et 4 : une diapositive « analyses » :
["ca-2024-ville", "ca-2025-ville"] ; ou intercaler une diapositive légère, un intercalaire, ou
mettre l'une d'elles en annexe.`
- Deux diapositives voisines sont fusionnables si chacune porte une seule analyse, si elles ont le
  même template, si ce template est d'une famille comparable (`01` à `05`, la liste de
  `DECK_COMPARISON_INCOMPATIBLE`, lue au même endroit), et si aucune n'écrit `columns`. Elles sont
  aussi dans la même section, hors annexe.
- Limite : la fusion n'est pas compilée à l'avance. Les autres champs propres à une diapositive
  (`polarity`, `focus`, `intent`) sont à choisir par l'auteur de la fusion.
- Une seule fusion est proposée : la première paire fusionnable de la suite.
- Sans paire fusionnable, le correctif reste celui d'aujourd'hui, au mot près.
- Exemple métier : chiffre d'affaires par ville en 2024, puis en 2025, puis marge par mois. Le
  message propose une seule diapositive « 2024 face à 2025 ». Il reste deux diapositives lourdes,
  la suite est rompue.
- Règles cognitives touchées : charge de l'ensemble du diaporama (suite de diapositives lourdes).
  Le CLI signale et ne fusionne jamais seul (décision 0005, inchangée).

## Hors périmètre

- Élargir `DECK_SAME_MEASURE_SEQUENCE` aux diaporamas sans `measure`.
- Changer `SKILL.md`, `describe-deck`, la demande ou les données du cas d'eval.
- Fusion automatique.
- Second levier, seulement si Haiku laisse encore l'avertissement après cette spec : retirer « pas
  une loi » du constat. Un seul essai, puis bilan.

## Critères d'acceptation

Chaque critère nomme sa preuve. Une preuve doit pouvoir échouer (AGENTS.md, § Discipline).

- [x] Test : trois lourdes voisines de même template → le message cite « fusionner », les numéros
      des deux diapositives et `"analyses": ["lourd-1", "lourd-2"]`, et garde « intercaler » →
      `test/deck-tests.js`, cas de règles `DECK_DENSE_STREAK` (écrit avant le code, vu rouge)
- [x] Test : trois lourdes voisines de templates différents, trois lourdes dont une à `columns`
      écrit, et deux comparaisons puis une lourde → pas de « fusionner » dans le message → même
      endroit
- [x] Test : appliquer la fusion proposée donne un diaporama sans `DECK_DENSE_STREAK`, exit 0 →
      même endroit
- [x] Eval : `deck-enchainement-lourd`, Haiku 6 essais et Sonnet 1 essai. Preuve lue dans les
      traces : nombre d'essais qui reçoivent l'avertissement, et parmi eux nombre qui fusionnent.
      Nouveau correcteur : les trois analyses sont dans la présentation finale.
- [x] `node test/deck-benchmark.js --assert` passe (le message plus long ne casse pas le seuil)
- [x] `npm run check` et `npm test` passent

## Résultat des evals (2026-11-10)

- Haiku, 6 essais : 4 reçoivent l'avertissement, les 4 fusionnent et relancent (avant, sur les
  deux séries de 3 essais du même jour : 1 sur 4). Petit échantillon.
  Un essai écrit la comparaison d'emblée. Score 1,0 pour ces 5 essais.
- Haiku, essai 4, en échec pour une autre raison : l'agent lit « sans découpage en parties », voit
  que `sections` est obligatoire, et renonce à `deck` pour une page à deux graphiques. Il ne reçoit
  jamais l'avertissement. Hors périmètre, signalé.
- Sonnet, 1 essai : comparaison d'emblée, 1,0.
- Second levier (« pas une loi ») : non utilisé.
