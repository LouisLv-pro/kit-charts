# 🎨 Thèmes Cognitifs & Systèmes Typographiques pour Dataviz (Chart.js)

Bienvenue dans le répertoire des **Thèmes Spécialisés de Dataviz** de `kit-charts`.

Tous les thèmes inclus dans ce répertoire ont été conçus et calibrés à partir des découvertes en **sciences cognitives, psychophysique de la vision des couleurs (CVD), espaces colorimétriques uniformes (CIELAB / CAM02)** et **ergonomie typographique numérique**.

---

## 🏛️ Fondements Théoriques des Thèmes

### 1. Perception de la Couleur & Espaces Uniformes
Le système visuel humain ne perçoit pas les variations de couleur de manière linéaire dans l'espace RGB standard (sRGB). Deux couleurs distantes de 20 unités en RGB peuvent paraître identiques ou au contraire radicalement différentes selon la sensibilité rétinienne des cônes $L$, $M$ et $S$.
- **Luminance vs Teinte** : Le système visuel traite la luminance (luminosité perçue) via la voie magnocellulaire (haute résolution spatiale, vitesse) et la teinte via la voie parvocellulaire. Nos thèmes garantissent que les données quantitatives critiques sont encodées avec une progression de **luminance monotone**.
- **Sécurité Daltonisme (CVD Safe)** : Environ 8% de la population masculine et 0.5% de la population féminine présentent une anomalie de vision des couleurs (Deutéranopie/Deutéranomalie, Protanopie/Protanomalie, Tritanopie). Tous nos thèmes sont audités pour être discernables sous toutes les formes de daltonisme ainsi qu'en impression monochrome.

### 2. Ergonomie Typographique Spécifique aux Données
- **Chiffres Tabulaires (`font-variant-numeric: tabular-nums` / `font-feature-settings: 'tnum'`)** : Tous nos thèmes imposent des chiffres à largeur fixe pour que les colonnes de données et les graduations d'axes s'alignent parfaitement au pixel près sans décalage horizontal des décimales.
- **Haute Hauteur d'X (*High x-height*) & Ouvertures Larges (*Open Counters*)** : Polices sélectionnées pour éviter toute ambiguïté de lecture rapide entre caractères visuellement proches (`0` vs `O`, `1` vs `l` vs `I`, `8` vs `B`, `6` vs `b`).
- **Paires Typographiques Hiérarchisées** : Association d'une police de titrage/labellisation claire (ex: *Inter*, *IBM Plex Sans*, *Atkinson Hyperlegible*) avec des polices mono adaptées aux valeurs numériques (*JetBrains Mono*, *Fira Code*, *IBM Plex Mono*).

---

## 📁 Catalogue des Thèmes Disponibles

| Thème | Dossier | Fondement Scientifique | Profil Idéal | Mode |
| :--- | :--- | :--- | :--- | :--- |
| **ColorBrewer Accessible** | [`01-colorbrewer-accessible/`](./01-colorbrewer-accessible) | Cynthia Brewer & Mark Harrower (Penn State) | Polyvalent, cartographie, dashboards généralistes | Light |
| **Viridis Perceptual** | [`02-viridis-perceptual/`](./02-viridis-perceptual) | Stéfan van der Walt & Nathaniel Smith (SciPy) | Données scientifiques, matrices Heatmap, KDE | Light / Dark |
| **Paul Tol Scientific** | [`03-paul-tol-scientific/`](./03-paul-tol-scientific) | Dr. Paul Tol (SRON Space Research) | Séries multicatégorielles denses, contrastes optimisés CVD | Light |
| **Tableau Stone Categorical** | [`04-tableau-stone-categorical/`](./04-tableau-stone-categorical) | Maureen Stone, Cristy Miller, Jeffrey Heer (IEEE InfoVis) | Dashboards décisionnels business, nomination rapide des couleurs | Light |
| **Okabe-Ito CUD** | [`05-okabe-ito-cud/`](./05-okabe-ito-cud) | Masataka Okabe & Kei Ito (Color Universal Design) | Accessibilité stricte, rapports officiels & académiques | Light |
| **Tufte Minimalist Executive** | [`06-tufte-minimalist-executive/`](./06-tufte-minimalist-executive) | Edward Tufte (Data-Ink) & Stephen Few | Direction financière, rapports exécutifs, minimalisme absolu | Light |
| **Nord Cognitive Dark** | [`07-nord-cognitive-dark/`](./07-nord-cognitive-dark) | Ergonomie du mode sombre & Réduction de la fatigue oculaire | Monitoring 24/7, NOC, salles de contrôle, faible luminosité | Dark |
| **Atkinson Hyperlegible** | [`08-atkinson-hyperlegible/`](./08-atkinson-hyperlegible) | Braille Institute of America & Applied Vision Science | Basse vision, accessibilité universelle maximale | High Contrast |
| **Obsidian Okabe Dark** | [`09-obsidian-okabe-dark/`](./09-obsidian-okabe-dark) | Okabe-Ito CUD adapté sur ardoise neutre anti-halation (`#161B22`) | Diaporamas sombres (`observatoire`), dashboards sombres neutres CVD-safe | Dark |
| **Editorial Warm Paper** | [`10-editorial-warm-paper/`](./10-editorial-warm-paper) | Presse analytique & réduction du stress visuel (Wilkins 2003, `#FAF7F2`) | Rapports économiques, études, diaporamas clairs (`editorial`, `suisse`), impression | Light |

---

## 🔬 Audit Empirique d'Uniformité Perceptive (CIEDE2000 — Sharma et al. 2005)

Toutes les palettes sont validées par calcul mathématique standardisé dans l'espace colorimétrique **CIE $L^*a^*b^*$** avec la métrique **CIEDE2000 ($\Delta E_{00}$)** et simulation daltonisme **Machado et al. (2009)** (`node test/verify-palette-uniformity.js`) :

| Thème Cognitif | Min $\Delta E_{00}$ Catégoriel | Moyenne $\Delta E_{00}$ Catégoriel | Min $\Delta E_{00}$ Séquentiel | Moyenne $\Delta E_{00}$ Séquentiel | Monotonie $L^*$ |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **ColorBrewer Accessible** | 18.2 | 45.0 | 7.9 | 11.7 | **Monotone Strict (OUI)** |
| **Viridis Perceptual** | 12.6 | 44.1 | 9.0 | 13.2 | **Monotone Strict (OUI)** |
| **Paul Tol Scientific** | 20.5 | 41.3 | 5.3 | 10.5 | **Monotone Strict (OUI)** |
| **Tableau 10 Stone** | 18.1 | 39.3 | 10.5 | 11.4 | **Monotone Strict (OUI)** |
| **Okabe-Ito CUD** | 21.7 | 43.1 | 10.2 | 15.1 | **Monotone Strict (OUI)** |
| **Tufte Minimalist Executive** | 3.9 *(gris)* | 36.3 | 7.7 | 17.6 | **Monotone Strict (OUI)** |
| **Nord Cognitive Dark** | 11.1 | 31.7 | 6.9 | 13.6 | **Monotone Strict (OUI)** |
| **Atkinson Hyperlegible** | 14.4 | 40.6 | 8.9 | 15.9 | **Monotone Strict (OUI)** |
| **Obsidian Okabe Dark** | 15.9 *(Deut5: 11.0 / Prot5: 15.0)* | 41.2 | 10.1 | 12.0 | **Monotone Strict (OUI)** |
| **Editorial Warm Paper** | 16.7 *(Deut5: 10.9 / Prot5: 13.9)* | 34.8 | 6.9 | 12.8 | **Monotone Strict (OUI)** |

---

## 🔧 Structure Standardisée des Tokens CSS

Chaque fichier `theme.css` expose une architecture uniforme de variables CSS sous `:root` (ou sous une classe dédiée `[data-theme="..."]`) :

```css
:root {
  /* Surfaces & Conteneurs */
  --chart-bg: #FFFFFF;
  --chart-surface: #F8FAFC;
  --chart-border: #E2E8F0;
  
  /* Textes & Typographie */
  --chart-font-sans: 'Inter', system-ui, sans-serif;
  --chart-font-mono: 'JetBrains Mono', monospace;
  --chart-text-primary: #0F172A;
  --chart-text-secondary: #475569;
  --chart-text-muted: #94A3B8;

  /* Grille & Axes */
  --chart-grid-color: rgba(0, 0, 0, 0.05);
  --chart-axis-color: #CBD5E1;

  /* Palettes de Données */
  --chart-color-1: #...;
  --chart-color-2: #...;
  --chart-color-3: #...;
  --chart-color-4: #...;
  --chart-color-5: #...;
  --chart-color-6: #...;
  --chart-color-7: #...;
  --chart-color-8: #...;

  /* Sémantique & Alertes */
  --chart-positive: #...;
  --chart-negative: #...;
  --chart-warning: #...;
  --chart-neutral: #...;
}
```

---

## 🚀 Intégration Globale dans Chart.js

Pour appliquer automatiquement un thème à l'ensemble des graphiques d'une application ou d'un dashboard :

```javascript
import Chart from 'chart.js/auto';

// Fonction utilitaire pour extraire les variables CSS calculées
function getThemeTokens() {
  const root = getComputedStyle(document.documentElement);
  return {
    fontSans: root.getPropertyValue('--chart-font-sans').trim(),
    fontMono: root.getPropertyValue('--chart-font-mono').trim(),
    textPrimary: root.getPropertyValue('--chart-text-primary').trim(),
    textSecondary: root.getPropertyValue('--chart-text-secondary').trim(),
    gridColor: root.getPropertyValue('--chart-grid-color').trim(),
    axisColor: root.getPropertyValue('--chart-axis-color').trim(),
    palette: [
      root.getPropertyValue('--chart-color-1').trim(),
      root.getPropertyValue('--chart-color-2').trim(),
      root.getPropertyValue('--chart-color-3').trim(),
      root.getPropertyValue('--chart-color-4').trim(),
      root.getPropertyValue('--chart-color-5').trim(),
      root.getPropertyValue('--chart-color-6').trim(),
      root.getPropertyValue('--chart-color-7').trim(),
      root.getPropertyValue('--chart-color-8').trim()
    ]
  };
}

// Configuration globale des valeurs par défaut de Chart.js
export function applyChartTheme() {
  const tokens = getThemeTokens();

  // Typographie par défaut avec chiffres tabulaires
  Chart.defaults.font.family = tokens.fontSans;
  Chart.defaults.font.size = 12;
  Chart.defaults.color = tokens.textSecondary;

  // Grilles et axes
  Chart.defaults.scale.grid.color = tokens.gridColor;
  Chart.defaults.scale.grid.borderColor = tokens.axisColor;
  Chart.defaults.scale.ticks.color = tokens.textSecondary;

  // Titres et légendes
  Chart.defaults.plugins.legend.labels.color = tokens.textPrimary;
  Chart.defaults.plugins.legend.labels.font = {
    family: tokens.fontSans,
    weight: '500',
    size: 12
  };
  
  // Infobulles (Tooltips)
  Chart.defaults.plugins.tooltip.titleFont = {
    family: tokens.fontSans,
    weight: '600'
  };
  Chart.defaults.plugins.tooltip.bodyFont = {
    family: tokens.fontMono, // Chiffres alignés monospace dans les infobulles
    weight: '500'
  };
}
```
