# Format `marque.json` et thèmes cognitifs

Référence exacte du contrat vérifié par `kit-charts brand check marque.json [--theme X]` (source : `brand.js` et `deck-style.js`).

## Séparation marque vs thème cognitif

- **La marque (`marque.json`)** habille la structure des diaporamas : couverture, titres, aplats, logo, polices, pied de page.
- **Le thème cognitif (`--theme` / `deck.json: "theme"`)** contrôle les palettes des graphiques, la polarité métier (`HIGHER_IS_BETTER`, `LOWER_IS_BETTER`, `TARGET_BASED`, `NEUTRAL_CATEGORICAL`) et l'accessibilité daltonisme/WCAG 2.2 AA. La marque ne modifie jamais les couleurs des séries de données.

## Schéma complet de `marque.json`

```json
{
  "name": "Acme",
  "isDark": false,
  "style": "editorial",
  "colors": {
    "primary": "#0B3D91",
    "accent": "#2E6FBF",
    "text": "#1A1F2C",
    "background": "#FFFFFF"
  },
  "logo": {
    "light": "logo-clair.svg",
    "dark": "logo-sombre.svg"
  },
  "fonts": {
    "heading": "Montserrat",
    "body": "Inter",
    "files": [
      { "family": "Montserrat", "file": "polices/Montserrat-Bold.woff2", "weight": 700 },
      { "family": "Inter", "file": "polices/Inter-Regular.woff2", "weight": 400 }
    ]
  },
  "footer": "Acme · Confidentiel"
}
```

### Détail des champs

| Champ                          | Requis | Format / Contraintes                                                                                                 |
| :----------------------------- | :----: | :------------------------------------------------------------------------------------------------------------------- |
| `name`                         |  Oui   | Chaîne non vide (nom de l'entreprise ou de l'équipe).                                                                |
| `isDark`                       |  Non   | Booléen (`false` par défaut). Doit correspondre au mode de `style`.                                                  |
| `style`                        |  Non   | Style de diaporama par défaut : `editorial` ou `institutionnel` (clairs), `projection` (sombre).                     |
| `colors.primary`               |  Oui   | `#RRGGBB` (couleur principale de la marque : aplats, titres si contraste ≥ 4,5:1).                                   |
| `colors.text`                  |  Oui   | `#RRGGBB` (encre principale ; contraste ≥ 4,5:1 exigé sur `colors.background`).                                      |
| `colors.background`            |  Oui   | `#RRGGBB` (fond papier des diapositives de structure).                                                               |
| `colors.accent`                |  Non   | `#RRGGBB` (accent secondaire optionnel).                                                                             |
| `logo.light` / `logo.dark`     |  Non   | Chemin local relatif à `marque.json` (ou `~/...`), SVG ou PNG uniquement. Jamais d'URL `http://`/`https://`.         |
| `fonts.heading` / `fonts.body` |  Non   | Nom simple (`^[A-Za-z0-9 '-]{1,64}$`), ex. `"Montserrat"`.                                                           |
| `fonts.files`                  |  Non   | Liste `{ family, file, weight? }` (`woff2`, `woff`, `ttf`, `otf`). `weight` : entier `1..1000` ou plage `"200 800"`. |
| `footer`                       |  Non   | Texte affiché en pied de diapositive.                                                                                |

## Règles vérifiées par `kit-charts brand check`

| Règle                           | Gravité   | Contrôle et correctif                                                                                                        |
| :------------------------------ | :-------- | :--------------------------------------------------------------------------------------------------------------------------- |
| `BRAND_SCHEMA`                  | `ERROR`   | Structure JSON, types, format `#RRGGBB` et noms de polices valides.                                                          |
| `BRAND_STYLE`                   | `ERROR`   | `style` doit exister et correspondre au mode `isDark` (`editorial`/`institutionnel` pour `false`, `projection` pour `true`). |
| `BRAND_CONTRAST`                | `ERROR`   | Contraste `colors.text` sur `colors.background` ≥ 4,5:1 (WCAG AA). Le CLI propose la variante `#RRGGBB` la plus proche.      |
| `BRAND_LOGO_MISSING`            | `ERROR`   | Fichier logo introuvable ou adresse distante `http(s)://`. Copier le fichier à côté de `marque.json`.                        |
| `BRAND_LOGO_FORMAT`             | `ERROR`   | Le fichier logo n'est ni un SVG ni un PNG valide (vérifié par octets).                                                       |
| `BRAND_LOGO_SMALL`              | `WARNING` | Logo PNG < 400 px de large (risque de flou en plein écran 1920×1080). Préférer un SVG ou un PNG ≥ 400 px.                    |
| `BRAND_SVG_UNSAFE`              | `WARNING` | Code actif retiré du SVG (`<script>`, `on*`, `javascript:`, `<foreignObject>`). Exporter un SVG propre.                      |
| `BRAND_FONT_MISSING` / `FORMAT` | `ERROR`   | Fichier police introuvable, URL distante, ou format hors WOFF2/WOFF/TTF/OTF.                                                 |
| `BRAND_FONT_HEAVY`              | `WARNING` | Poids cumulé de `fonts.files` > 1 Mo. Garder 1 à 2 graisses en WOFF2.                                                        |
| `BRAND_SEMANTIC_CLASH`          | `WARNING` | `primary` ou `accent` trop proche (`deltaE76 < 20`) du vert `positive` ou du rouge `negative` du thème cognitif associé.     |

## Les 8 thèmes cognitifs (pour graphiques et diaporamas)

| Thème                        | Mode   | Usage recommandé                                                |
| :--------------------------- | :----- | :-------------------------------------------------------------- |
| `colorbrewer-accessible`     | Clair  | Par défaut, polyvalent et sûr pour le daltonisme.               |
| `tableau-stone-categorical`  | Clair  | Sobre, rapports corporate et comités de direction.              |
| `tufte-minimalist-executive` | Clair  | Minimaliste noir/gris + 1 couleur d'accentuation.               |
| `okabe-ito-cud`              | Clair  | Palette universelle de référence pour le daltonisme.            |
| `paul-tol-scientific`        | Clair  | Multi-courbes et séries scientifiques.                          |
| `viridis-perceptual`         | Clair  | Dégradé perceptuellement uniforme, lisible imprimé N&B.         |
| `atkinson-hyperlegible`      | Clair  | Contraste maximal (accessibilité malvoyants).                   |
| `nord-cognitive-dark`        | Sombre | Par défaut en mode sombre (`isDark: true`, style `projection`). |

## Utiliser la marque dans `deck.json`

Référence le chemin de `marque.json` (relatif à `deck.json`, absolu ou `~/...`) dans le champ `"brand"` :

```json
{
  "title": "Bilan annuel 2026",
  "data": "analyses",
  "brand": ".kit-charts/marque/marque.json",
  "theme": "tableau-stone-categorical",
  "conclusion": ["Prioriser le recrutement sur Lyon"],
  "sections": [
    {
      "title": "Chiffre d'affaires",
      "slides": [
        {
          "analysis": "ca-region",
          "key": true,
          "title": "Lyon porte la moitié de la croissance",
          "subtitle": "En k€, exercice 2026",
          "polarity": "HIGHER_IS_BETTER"
        }
      ]
    }
  ]
}
```

Pour les graphiques isolés (`kit-charts make`), passe le thème cognitif choisi avec `--theme <theme>`.
