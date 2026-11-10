# Spec : Une sortie reproductible et un contrôle de rendu plus rapide

Statut : livrée. Écrite et décidée en autonomie pendant la mission du 2026-11-10, sans validation
préalable. Date : 2026-11-10.

## Objectif

Deux appels identiques de `kit-charts make` ou `compile` écrivent la même page, octet pour
octet. Un agent peut comparer deux sorties, et un `git diff` ne montre que ce qui a changé.

## Constat de départ

- Deux `make` identiques donnent deux `index.html` différents : les identifiants du conteneur et
  du canvas sont tirés au hasard (`generateId`, `compile-chart.js`). `deck`, lui, est déjà
  identique octet pour octet.
- `make` prend 1,15 s en médiane, dont 92 % dans Chrome (`check`). Chrome reçoit un profil neuf
  à chaque appel : 0,90 s contre 0,60 s avec un profil déjà créé (mesures de l'audit, bruitées).

## Comportement attendu

### 1. Identifiants stables

- Les identifiants d'une page compilée ne dépendent que de la spec et de la place du graphique
  dans la page. Même spec, même page.
- Ils restent uniques dans une page : deux graphiques identiques dans une même page à plusieurs
  graphiques ont deux identifiants différents.
- Aucun autre contenu de `index.html` ne dépend de l'heure ni du hasard. (Un horodatage dans un
  fichier voisin de la page, s'il existe, est signalé mais reste hors périmètre.)

### 2. Contrôle de rendu plus rapide (à garder seulement si le gain est mesuré)

- `check` réutilise un profil Chrome propre au processus ou mis en cache, sans jamais partager
  un profil entre deux contrôles simultanés (`CONCURRENCY = 4`, agents en parallèle).
- Le statut rendu (`ok`, `invalid`, `error`) est le même qu'avant sur les 73 templates.
- Critère de maintien : sur une page par défaut (scripts du CDN, le parcours de `make`), la
  médiane de `kit-charts check` sur 10 exécutions baisse d'au moins 20 %. Sinon le changement est
  retiré et la mesure est notée dans le rapport.
- Mesure du 2026-11-10 : 26 % sur une page par défaut, 10 % sur une page `--offline`. Le gain
  vient surtout du cache des scripts gardé par le profil réutilisé. Avec un cache rempli, `check`
  peut donc dire « ok » alors que le CDN est injoignable à ce moment.
- Décision : le cache est gardé (`docs/decisions/0008-profils-chrome-reutilises.md`, raisons et
  façon de revenir en arrière).

## Limite connue

Deux extraits (`--format snippet`) compilés depuis la même spec portent le même identifiant.
Collés dans une même page hôte, le second graphique viserait le conteneur du premier. Une page
à plusieurs graphiques (`page.json`) n'a pas ce défaut : la place du graphique entre dans
l'identifiant.

## Hors périmètre

- Garder un Chrome ouvert entre deux appels (démon).
- Les diaporamas : déjà reproductibles.

## Critères d'acceptation

- [x] Test : deux compilations de la même spec donnent le même HTML ; deux graphiques
      identiques dans une page ont des identifiants différents ; une spec différente change
      l'identifiant → `test/reproductible-tests.js` (vu rouge)
- [x] Mesure : `cmp` de deux `make` identiques, avant (différents) et après (identiques)
- [x] Mesure : médiane de `check` sur 10 exécutions, avant et après, même machine, même page
- [x] `npm run test:render` rend 73 pages sur 73 ; `npm run test:export` ne régresse pas
- [x] `npm run check` et `npm test` passent
