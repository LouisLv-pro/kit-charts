# 0004 : Gabarits en 1920×1080, hors du registre des templates

Date : 2026-11-06. Statut : acceptée.

## Contexte

Les diapositives doivent garder la même géométrie à l'écran, en plein écran, en PDF et en
PowerPoint. Les pages actuelles se réorganisent selon la largeur (`max-width`, `test:narrow`).
Les gabarits sont un nouveau type d'objet : il faut décider s'ils entrent dans le registre.

## Décision

- Géométrie de référence : 1920×1080 px. La diapositive est mise à l'échelle
  (`transform: scale`), jamais réorganisée. Chart.js reçoit un `devicePixelRatio` qui tient compte
  de l'échelle.
- Les gabarits vivent dans `gabarits/<id>/` (`gabarit.js`, `gabarit.json`), hors de
  `registry.json`, des snapshots et du compte des 73 templates.
- Le titre, le logo, le numéro et le pied de page sont au même endroit sur toutes les
  diapositives de preuve.

## Raisons

- 1920×1080 correspond exactement au 16:9 de PowerPoint (`LAYOUT_WIDE`, 13,33 × 7,5 pouces à
  144 px par pouce) : les positions passent telles quelles à l'export. Option écartée :
  1280×720, moins net en plein écran et sans correspondance entière.
- Hors registre : le recommandeur, le linter et les tests des templates ne changent pas. Un
  gabarit n'est pas un graphique.
- Positions fixes : un changement de mise en page doit signifier un changement de sens
  (changements informatifs, Kosslyn 2012).

## Conséquences

- `test:narrow` ne s'applique pas aux diaporamas : remplacé par des contrôles d'échelle à
  1280×720 et 3840×2160 (`npm run test:deck`).
- `package.json` `files` inclut `gabarits/`.
- Revenir en arrière : changer la constante de géométrie et les tailles de texte des gabarits.
