# Spec : Chrome qui ne démarre pas pendant `make` et `update`

Statut : livrée (décidée en autonomie, à relire par Louis). Date : 2026-11-12.

## Objectif

Un agent qui travaille là où Chrome ne peut pas démarrer (bac à sable, conteneur d'intégration
continue) reçoit quand même le compte rendu de `make` et de `update` : template choisi, audit,
état du rendu. Il n'a pas à relancer la commande pour savoir si son graphique est juste.

Exemple métier : un agent prépare « CA 2024 par région » avec `--export png` dans un bac à
sable. Aujourd'hui il reçoit quatre lignes de pile d'appels, sans template ni audit. Il relance
une ou deux fois, et ne sait toujours pas si l'audit passe.

## Constat mesuré (eval du 12 novembre, 13 cas, 2 essais, Sonnet)

- Chrome s'arrête avec le code 21 dans le bac à sable de l'eval, sur 20 essais sur 26.
- Avec `--export png` : erreur non rattrapée (`Error: Chrome s'est arrêté (code 21)` et la pile),
  aucune ligne `template :` ni `audit :`, code de sortie 1.
- `update` rejoue l'export enregistré dans `make.json` : la panne se répète même sans `--export`.
- Sans export : la sortie est complète, mais la première ligne dit `ÉCHEC` alors que l'audit
  passe. Quand Chrome est introuvable, la même situation donne `OK` et `rendu : unchecked`.
- Effet : le cas « neuf régions » échoue 3 fois sur 4 (l'agent ne voit jamais le compte rendu
  de la bascule), et les essais touchés coûtent 1 à 5 tours de plus.

## Comportement attendu

- Chrome présent mais qui ne démarre pas, sans export demandé : première ligne `OK`, ligne
  `rendu : unchecked (Chrome n'a pas pu démarrer (code N))`, code de sortie 0. Même traitement
  que « Chrome introuvable » et que le diaporama (`deck.js`).
- Chrome qui ne démarre pas, avec `--export` (ou un export rejoué par `update`) : le compte rendu
  est complet (`template :`, `audit :`, `rendu : unchecked (...)`), suivi de
  `export <formats> : échec, <raison>`. Première ligne `ÉCHEC` et code de sortie 1, car le
  fichier demandé n'existe pas. Aucune pile d'appels, ni sur la sortie standard ni sur la sortie
  d'erreur.
- La page `index.html`, `spec.json` et `make.json` sont écrits dans les deux cas.
- Chrome qui démarre : rien ne change (rendu `ok`, exports écrits).
- Règles cognitives touchées : aucune.

## Hors périmètre

- Les commandes `kit-charts export` et `kit-charts check` appelées seules.
- Faire démarrer Chrome dans un bac à sable.
- Le texte du skill.

## Critères d'acceptation

Chaque critère nomme sa preuve. Une preuve doit pouvoir échouer (AGENTS.md, § Discipline).

- [x] Test : avec un faux Chrome qui sort en code 21 (`CHROME_PATH`), `make` sans export sort en
      code 0, commence par `OK`, et contient `audit : 0 erreur(s)` et `rendu : unchecked`
      → `test/workflow-tests.js` (écrit avant le code, vu rouge)
- [x] Test : même faux Chrome, `make --export png` contient `template :`, `audit :`,
      `rendu : unchecked` et `export png : échec`, sort en code 1, et ni la sortie standard ni la
      sortie d'erreur ne contiennent `   at` (pile d'appels) → `test/workflow-tests.js`
- [x] Test : après ce `make --export png`, `update <dossier> --template <autre>` sans `--export`
      donne aussi le compte rendu complet, sans pile → `test/workflow-tests.js`
- [x] Vérification à la main (pas un test automatique : `test/export-tests.js` n'appelle pas
      `make`) : avec le vrai Chrome, `make --export png` rend `OK`, `rendu : ok` et écrit
      `index.png` (1896×1116 px). `npm run test:export` reste à 7 sur 7.
- [x] Eval : les 13 cas rejoués sur Sonnet, 2 essais. Mesuré : 4,9 tours par essai au lieu de
      6,4, 25 essais réussis sur 26 au lieu de 22, `neuf-regions-bascule-horizontal` à 2 sur 2,
      aucune pile d'appels reçue (18 essais avant).
- [x] `npm run check` et `npm test` passent
