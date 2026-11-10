# Spec : Présentation sans parties, une seule section suffit

Statut : livrée. Date : 2026-11-10. Non relue par Louis : appliquée à sa demande explicite
(« Oui, traite-le », après « fais en sorte que ça se fasse sans me demander de chose en plus »).

## Objectif

Un agent à qui l'on demande une présentation « sans découpage en parties » sait, en lisant
`kit-charts describe-deck`, qu'une seule section convient, et garde la commande `deck`.

## Constat de départ

Eval `deck-enchainement-lourd`, Haiku, 1 essai sur 12 du 2026-11-10. L'agent lit `describe-deck`,
voit `sections*` obligatoire, et écrit : « Le deck impose des sections, donc il ne convient pas à
un format sans parties. » Il assemble alors une page à deux graphiques avec `make`. Or une seule
section ne crée ni intercalaire ni sommaire (déjà testé, `§ Structure`). Rien ne le dit à l'agent.

## Comportement attendu

- `describe-deck` (texte) : le champ `sections*` porte la précision
  `[{ title*, slides* }] ; une seule : aucun intercalaire`.
- `describe-deck --json` : le rôle du champ `sections` dit la même chose
  (`liste de { title, slides } ; une seule section : aucun intercalaire ni sommaire`).
- Exemple métier : « une présentation courte pour le comité, sans parties » donne une demande à
  une section, donc couverture, résumé, preuves, conclusion.
- Aucun changement de rendu, de règle ni de code de sortie.
- Règles cognitives touchées : aucune.

## Limites connues

- Le titre de l'unique section reste affiché en pied de page des preuves et dans la liste des
  diapositives (comportement voulu et testé). La précision ne dit donc pas « sans parties ».
  Masquer ce titre serait un changement de rendu, à décider à part.
- `describe-deck` est relu à chaque appel suivant : la précision coûte des tokens. Le cas
  `deck-csv-unique` du benchmark n'a presque pas de marge (seuil 30 %). Si l'assertion casse, la
  précision se raccourcit, le seuil ne bouge pas.

## Hors périmètre

- `SKILL.md`, la demande et les données des cas d'eval.
- Rendre `sections` facultatif (une liste `slides` au niveau du diaporama).

## Critères d'acceptation

Chaque critère nomme sa preuve. Une preuve doit pouvoir échouer (AGENTS.md, § Discipline).

- [x] Test : `describe-deck` cite la précision sur la ligne `Diaporama`, et `--json` la porte dans
      le rôle de `sections` → `test/deck-tests.js`, `§ Contrat : describe-deck` (écrit avant le
      code, vu rouge : 2 échecs, puis 205 réussis). Le comportement annoncé est déjà prouvé par
      `§ Structure` (une seule section : pas d'intercalaire).
- [x] `node test/deck-benchmark.js --assert` passe. Gain non arrondi de `deck-csv-unique` :
      29,6 % (12163 tokens contre 17282), affiché 30 %. Le seuil ne tient que par l'arrondi.
- [x] Eval : les trois cas `deck`, Haiku 3 essais chacun et Sonnet 1 essai. Contrôle de
      non-régression seulement : la faute visée arrive 1 fois sur 12, zéro abandon sur une série
      ne prouve pas le gain. Lu dans les traces : essais qui lancent `deck`, essais qui
      l'abandonnent.
- [x] `npm run check` et `npm test` passent

## Résultats (2026-11-10, une seule série)

- Seul `deck-enchainement-lourd` porte la demande « sans découpage en parties » : la précision
  n'est mise à l'épreuve que sur 3 essais Haiku et 1 essai Sonnet. Les 4 gardent `deck`.
- `deck-enchainement-lourd` : Haiku 3 sur 3, Sonnet 1 sur 1. Un essai Haiku reprend la précision
  dans son raisonnement (« une seule section, donc aucun intercalaire »). Les deux essais avertis
  appliquent la fusion proposée.
- `deck-csv-unique` : Haiku 3 sur 3, Sonnet 1 sur 1.
- `deck-bilan-dossier` : Haiku 2 sur 3, Sonnet 1 sur 1. L'essai à 0,6 tient au cas d'eval, sans
  lien avec cette spec (correcteurs réécrits depuis, voir la note en fin de liste) : l'agent
  génère dans `presentation/build`, déplace
  `index.html` puis supprime le dossier, donc `deck-resolu.json`, que lisent deux correcteurs.
  La trace montre que `deck` a tourné et que `presentation/index.html` est livré. Les autres
  correcteurs passent. Les titres n'ont pas été jugés (le correcteur a planté faute de fichier).
- Portée : la faute arrivait 1 fois sur 12 essais Haiku de ce cas. Zéro abandon sur 3 essais
  arrive environ trois fois sur quatre sans aucun changement. La série ne prouve donc pas le
  gain. Elle montre l'absence de régression sur les trois cas. Seul indice : un essai Haiku
  cite la précision au moment de choisir une seule section.
- Note (même jour, à la demande de Louis) : les correcteurs 04 et 05 de `deck-bilan-dossier`
  jugent maintenant le livrable. 05 lit `presentation/index.html` (bloc `data-kc-deck`, que seule
  la commande `deck` pose). 04 lit la demande `presentation/deck.json`, les données du cas étant
  recopiées dans le correcteur. Preuve : l'essai fautif rejoué dans un cas jetable (anciens
  correcteurs en échec, nouveaux réussis, titre « Ventes par ville » refusé par 3 votes sur 3),
  puis le cas relancé : Haiku 3 sur 3, Sonnet 1 sur 1. Ce que l'essai perdait vraiment : le
  détail d'audit de chaque graphique, vers lequel `kit-charts check` renvoie sans vérifier que
  le fichier existe.
- Note (même jour, suite) : même réécriture pour `deck-csv-unique` (04, 05) et
  `deck-enchainement-lourd` (03 à 07). Plus aucun correcteur ne lit `deck-resolu.json`. La page
  donne le bloc `data-kc-deck` et l'ordre des gabarits (`data-kc-gabarit`, correcteur 03). La
  demande donne les titres et les analyses (05, 06, 07). Preuves : anciens et nouveaux motifs
  comparés sur 10 variantes de demande, verdicts égaux sauf deux (voir limite) ; rejeu dans le
  harnais, bonne demande 5 sur 5, demande fautive refusée par 03, 05 et 06 ; série des trois
  cas : Haiku 9 sur 9, Sonnet 3 sur 3.
- Limites de ces correcteurs. Une diapositive mise en annexe est jugée par 05 à sa place dans
  la demande, pas à sa place affichée : deux chiffres d'affaires voisins dans la demande, dont
  un en annexe, sont refusés (l'ancien correcteur les acceptait). Les correcteurs de
  `deck-enchainement-lourd` exigent maintenant `presentation/deck.json`. Le refus de 07 (une
  analyse retirée) et celui d'un titre contredit par les chiffres n'ont pas été vus dans le
  harnais, seulement en local pour 07. Les chiffres de chaque cas existent en deux endroits
  (`scaffold.sh` et le correcteur des titres).
