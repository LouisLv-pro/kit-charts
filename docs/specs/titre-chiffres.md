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
  « 12,4 % », « 2.5 », « −3 »). Sont ignorés : les périodes (années, « T1 », « S2 », « M-1 »), les
  rangs (« 6e », « 1re », « 2nd », « 3ème »), un nombre qui fait partie d'un libellé présent dans
  les données (« Zone 51 », « Produit 3 »), et les nombres en toutes lettres.
- **Valeurs que les données donnent.** Pour un tableau catégories × séries et un pont : chaque
  valeur ; par série, la somme, la moyenne, la médiane, le minimum, le maximum, l'étendue ; l'écart
  et le rapport entre deux valeurs d'une même série ; l'écart et le rapport entre deux séries au
  même libellé ; l'évolution en pourcentage entre deux valeurs (dont première et dernière) ; la
  part d'une valeur dans le total de sa série, et la part cumulée des plus grandes ; le total par
  libellé ; le nombre de catégories, de séries, de valeurs positives et de valeurs négatives.
  Pour une carte KPI : la valeur, la variation, la cible, la référence, et leurs écarts.
- **Comparaison.** Un nombre du titre est reconnu s'il égale une de ces valeurs arrondie à la
  précision écrite dans le titre (« 15,7 » : une décimale), en valeur absolue (« recule de 1,2 »
  pour −1,2), et à un changement d'unité près d'un facteur 1 000 (« 1,2 M€ » pour 1 200 k€).
  Après « près de », « environ », « presque », « plus de », « moins de », « autour de » : une
  marge de 5 %.
- **Avertissement.** Un par titre, qui cite chaque nombre non reconnu et, pour chacun, les deux
  valeurs calculées les plus proches avec leur nom (« écart Sud − Nord : 725 »). Correctif en mots
  simples, avec l'option à relancer : `--title`. Exemple de message :
  « Le titre cite 290, que les données ne donnent pas. Le plus proche : écart Sud − Nord = 725. »
- **Silence dans le doute.** Formes de données non comprises (nuage de points, observations
  brutes, flux, hiérarchie, carte, tableau) : aucun contrôle. Plus de 60 valeurs dans une série :
  aucun contrôle des écarts et rapports deux à deux (valeurs, sommes et parts seulement).
- **Sortie.** `make` et `update` affichent l'avertissement comme les autres. Coût en tokens : rien
  quand le titre est juste.
- **Diaporamas.** La règle s'applique au titre que reçoit chaque graphique. Elle ne doit produire
  aucun avertissement nouveau sur les fixtures existantes de `test/fixtures/deck/` dont le titre
  est juste, et ne casser ni `node test/deck-tests.js` ni `node test/deck-benchmark.js --assert`.
  Si une diapositive à deux analyses ne peut pas être contrôlée (le chiffre vient de la
  comparaison des deux graphiques), elle ne l'est pas : la limite est notée ici et dans le rapport.
- Règles cognitives touchées : aucune n'est assouplie. Nouvelle garantie sur le message.

## Limites connues

- Laissés passer : un petit entier qu'un compte ou un rapport donne par hasard (« 3 ans »), un
  nombre collé à des lettres (« B2B »).
- Peut parler à tort : une date (« le 15 mars »), un seuil extérieur aux données (« objectif de
  1 200 »). L'avertissement n'est jamais bloquant, et son correctif dit qu'on peut le justifier.
- La valeur proche citée n'est pas toujours la plus parlante.
- Diaporama : une diapositive à deux graphiques n'est pas contrôlée (le chiffre peut venir de
  leur comparaison).

## Hors périmètre

- Les nombres en toutes lettres (« la moitié », « trois clients »).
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
- [x] `npm run check` passe
