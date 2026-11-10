# Diaporamas : trois directions visuelles

Date : 2026-11-07. Maquettes, rien n'est changé dans les gabarits.

Même contenu, mêmes graphiques et mêmes règles cognitives. Seul l'habillage change : CSS et
réglages Chart.js posés sur un diaporama compilé par `kit-charts deck`. Planche :
[planche.png](planche.png). Pages complètes à ouvrir dans le navigateur :
`output/esth-directions/{a-editorial,b-grille,c-projection}.html` (`F` pour présenter).

## Acquis communs aux trois directions

Ces points améliorent la lecture, quelle que soit la direction retenue :

- Graphique posé sur la page, sans carte bordée.
- Étiquettes de valeur en police proportionnelle, plus de chasse fixe.
- Titre d'axe retiré quand le sous-titre porte déjà l'unité. Fini les noms bruts comme
  `ca_2026` (redondance, Mayer).
- Nombres à la française sur l'axe de valeur : `1,7` et non `1.7`, jamais `3.8000000000000007`.
- Barres à angles droits, grille horizontale seule, plus de bandeau noir en haut des
  diapositives de structure.
- Marges de 120 px et une échelle typographique franche.
- L'accent reprend la teinte de mise en avant des graphiques : l'œil relie le titre à la donnée.

## A. Éditorial

|              |                                                                              |
| ------------ | ---------------------------------------------------------------------------- |
| Idée         | le titre-constat est composé comme un titre de presse, tout le reste se tait |
| Couleurs     | encre `#1B2333`, gris `#5E6B7E`, papier `#FFFFFF`, accent `#1C6A94`          |
| Polices      | Newsreader (titres, serif), IBM Plex Sans (texte et chiffres)                |
| Mise en page | titre en haut sur toute la largeur, graphique pleine largeur dessous         |
| Pour         | sérieux, très lisible, imprimable ; la typographie donne seule le caractère  |
| Contre       | le plus classique des trois ; dépend d'une serif bien rendue                 |

## B. Institutionnel (refait le 2026-11-07)

|              |                                                                                                          |
| ------------ | -------------------------------------------------------------------------------------------------------- |
| Idée         | chaque preuve a sa colonne de lecture teintée (constat, unité, commentaire) à gauche, la preuve à droite |
| Couleurs     | marine `#0E2A47`, encre `#102A43`, gris `#4B5A6A`, colonne `#F1F4F8`, accent `#2B8CBE` et `#1C6A94`      |
| Police       | Hanken Grotesk, du 500 au 800                                                                            |
| Mise en page | couverture et intercalaires en aplat marine plein ; comparaison empilée, villes alignées verticalement   |
| Pour         | texte et graphique se lisent ensemble (contiguïté spatiale) ; allure institutionnelle, sans panneau vide |
| Contre       | graphique moins large que A et C ; le titre-constat doit tenir en 4 ou 5 lignes de colonne               |

Corrigé par rapport à la première version : plus de panneau sombre vide, plus de petit texte isolé
en bas, résumé et conclusion en grands énoncés (56 à 76 px), listes de conclusion alignées.

## C. Projection

|              |                                                                                     |
| ------------ | ----------------------------------------------------------------------------------- |
| Idée         | en salle obscure, fond sombre et donnée claire ; grands titres condensés            |
| Couleurs     | fond `#1F2430`, texte `#ECEFF4`, gris `#A3AEC2`, accent `#88C0D0`                   |
| Polices      | Barlow Semi Condensed (titres), Barlow (texte et chiffres)                          |
| Mise en page | titre très grand en haut, graphique pleine largeur ; intercalaire en aplat d'accent |
| Pour         | le plus captivant à l'écran ; un seul moment fort, l'intercalaire                   |
| Contre       | impose le thème sombre des graphiques ; moins adapté à l'impression et au PDF       |

## Ce que coûte la mise en œuvre

- **Polices** : les quatre familles sont sous licence libre (OFL). Pour rester hors ligne, elles
  seraient intégrées au HTML, soit environ 100 à 200 ko de plus par diaporama.
- **Gabarits** : les positions et tailles passent dans `diaporama.css` et `chrome.js`. Les acquis
  communs vont dans le compilateur (réglages Chart.js propres au diaporama), sans toucher aux
  73 templates ni à leurs snapshots.
- **Tests** : les positions, les tailles minimales et les contrastes changent. Les tests Chrome
  (`test:deck`) sont à mettre à jour avec la direction choisie.
- **Décision 0003** : B et C donnent un fond de couleur aux diapositives de structure. C'est déjà
  permis ; les preuves gardent le fond du thème.
- On peut aussi garder deux directions, par exemple A pour l'impression et C pour la salle, avec
  un champ `style` dans `deck.json`. Mais cela rouvre une forme de « mode » : à décider en
  connaissance de cause.

## Fichiers

- `habiller.js` : pose une direction sur un diaporama compilé.
- `directions/<id>/` : `polices.txt`, `style.css`, `reglages.js` ; `directions/commun.js`.
- `capturer.sh` : captures en mode présentation, 1920×1080.
- `demo/` : la demande et les analyses de la démo.
