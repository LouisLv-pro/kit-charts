# 0006 : La marque se configure par un skill et se range chez l'utilisateur

Date : 2026-11-06. Statut : acceptée.

## Contexte

La marque se configure une fois par entreprise, à partir de ressources hétérogènes (site, charte
PDF, modèle PowerPoint, logo, indications orales). Deux voies : une commande d'extraction dans le
CLI, ou un agent guidé par un skill. Il faut aussi choisir où ranger le résultat.

## Décision

- Un skill `kit-charts-marque` guide l'agent : recueillir, extraire, décider des rôles, écrire
  `marque.json`, valider, montrer un aperçu.
- Le CLI ne garde que le déterministe : `brand check` (format, contraste, logo, SVG, proximité
  sémantique) et `brand preview`.
- Stockage par défaut : `~/.kit-charts/marques/<nom>/`. Option : dans le projet
  (`.kit-charts/marque/`).
- Phase 1 : `marque.json` écrit à la main ; le skill arrive en phase 2.

## Raisons

- Le choix des rôles (quelle couleur est principale, quel logo n'est pas un partenaire) est un
  jugement, pas une extraction. Un modèle multimodal le fait mieux qu'un script.
- Le coût en tokens est payé une fois par entreprise, contrairement aux diaporamas.
- Un modèle se trompe facilement sur un contraste : `brand check` le rattrape par le calcul.
- Dossier utilisateur : une marque sert tous les projets. Le projet reste possible quand la marque
  doit être versionnée avec lui.

## Conséquences

- Pas de lecteur de PDF ni de zip dans le CLI pour la marque.
- Revenir en arrière : ajouter `brand extract` au CLI, sans changer le format de `marque.json`.
