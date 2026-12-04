# Extraire une marque depuis les ressources de l'entreprise

Guide à suivre uniquement si l'utilisateur fournit des ressources brutes (site web, modèle PowerPoint `.pptx`, charte graphique PDF ou dossier de logos) au lieu de dicter ses valeurs.

## Ordre de confiance en cas de contradiction

1. **Indications explicites de l'utilisateur** (« fond sombre », « plus sobre que le site »).
2. **Modèle PowerPoint `.pptx`** (déjà pensé pour la présentation 16:9).
3. **Charte graphique PDF**.
4. **Site web** (souvent plus saturé ou conçu pour le web marketing que pour des slides).

Cite toujours la source de chaque choix dans ton compte rendu.

## Extraction par type de ressource

### Modèle PowerPoint (`.pptx`)

Un `.pptx` est une archive ZIP. Décompresse-le dans un dossier temporaire :

- `ppt/theme/theme1.xml` : contient les 12 couleurs du thème (`dk1`, `lt1`, `dk2`, `lt2`, `accent1`..`accent6`) et les polices (`majorFont` pour `fonts.heading`, `minorFont` pour `fonts.body`).
- `ppt/media/` : contient les images embarquées (repère le logo de l'entreprise, ignore les photos décoratives et logos partenaires).

### Charte graphique PDF

- Lis directement le PDF pour relever les codes hexadécimaux officiels (`#RRGGBB`), les polices titres/corps, les règles d'usage du logo sur fond clair (`light`) vs sombre (`dark`), et la mention de pied de page éventuelle.

### Site web

- Inspecte les variables CSS racines (`:root`), `<meta name="theme-color">`, les styles calculés de `h1`/`body` (`font-family`, `color`, `background-color`) et le logo `<svg>` ou PNG de l'en-tête.
- Télécharge le logo localement dans le dossier de la marque : `marque.json` refuse toute URL distante (`BRAND_LOGO_MISSING`).

### Logo seul

- Vérifie visuellement le logo (éviter une favicon 32×32, un logo partenaire ou un fond blanc opaque collé sur un thème sombre).
- Pour un PNG, assure-toi que la largeur est ≥ 400 px (sinon avertissement `BRAND_LOGO_SMALL`). Préfère un SVG propre sans `<script>`.
- Si l'utilisateur ne dispose que d'une variante claire ou sombre, renseigne uniquement `logo.light` ou `logo.dark` selon le mode choisi.

## Arbitrage des rôles et des conflits

- **`primary`** : couleur identitaire dominante (boutons, bandeau, titres).
- **`accent`** : couleur secondaire sobre (facultative ; omettre si la charte est monochrome).
- **`background` / `text`** : privilégier un fond neutre très clair (`#FFFFFF` / `#FAF9F6`) ou sombre (`#1E2430` / `#2E3440`) garantissant un contraste ≥ 4,5:1.
- **Conflit sémantique (`BRAND_SEMANTIC_CLASH`)** : si la marque a un rouge ou un vert vif très proche des couleurs `positive`/`negative` du thème cognitif, `kit-charts brand check` émet un avertissement. Propose à l'utilisateur :
  1. d'utiliser une teinte secondaire neutre/bleue de sa charte pour `primary` ou `accent` ; ou
  2. d'assombrir/désaturer légèrement la teinte pour les slides ; ou
  3. de garder la couleur exacte en connaissance de cause (l'avertissement ne bloque pas la compilation).
- **Polices** : si la police de l'entreprise n'est pas une police système standard, demande ou copie 1 à 2 fichiers WOFF2 dans `polices/` et déclare-les dans `fonts.files` (poids total ≤ 1 Mo) pour que les diaporamas gardent exactement la typographie hors ligne et sur d'autres postes.
