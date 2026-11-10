# 0003 : La marque habille la diapositive, jamais les graphiques

Date : 2026-11-06. Statut : acceptée.

## Contexte

Un diaporama porte deux identités : celle de l'entreprise (couleurs, police, logo) et celle des
graphiques (un des 8 thèmes cognitifs, contrastes et polarités vérifiés). Une couleur de marque
dans un graphique peut casser la polarité (marque rouge sur une hausse de CA) ou le contraste.
Un fond de marque peut aussi rendre illisibles les axes et les étiquettes du thème.

## Décision

- Les graphiques gardent un thème cognitif, choisi pour tout le diaporama.
- La marque habille la diapositive : titres, accent, police, logo, pied de page.
- Le fond des diapositives de preuve suit le thème des graphiques. Le fond de marque
  (`colors.background`) ne sert qu'aux diapositives de structure (couverture, résumé, sommaire,
  intercalaires, conclusion).
- La marque déclare `isDark`. Le diaporama choisit un thème compatible, ou refuse
  (`DECK_THEME_BRAND_MISMATCH`).
- Une couleur de marque trop proche du vert ou du rouge sémantique du thème est signalée
  (`BRAND_SEMANTIC_CLASH`).

## Raisons

- Les règles cognitives des graphiques restent intactes : rien à revérifier par entreprise.
- Option écartée : fond de marque partout sous contrôle de contraste. Il faudrait recalculer les
  couleurs d'axe, de grille et d'étiquette de chaque thème pour chaque marque, sans garantie.
- Le contrôle de proximité sémantique évite qu'un bandeau rouge de marque se lise comme « mauvais ».

## Conséquences

- Une marque à fond sombre impose un thème sombre (`nord-cognitive-dark`).
- Revenir en arrière : autoriser `colors.background` sur les preuves dans les gabarits, et
  ajouter un contrôle de contraste du thème sur ce fond.
