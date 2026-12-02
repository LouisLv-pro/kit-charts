# Règles Dataviz & Garde-Fous Cognitifs (10 Familles)

Portée : tout agent générant ou auditant une visualisation `kit-charts`. Contrôlées par `validate-chart.js` et le hook `dataviz-quality-gate`.

## 1. Règles transversales

1. **Cleveland & McGill (1984)** : Position alignée > Longueur > Pente/Angle > Aire >> Teinte/Luminance.
2. **WCAG 2.2** : contraste texte/fond >= 4,5:1 (AA) / >= 7:1 (AAA), éléments graphiques >= 3:1, chiffres en monospace tabulaire (`fontMono`), jamais la couleur seule (double encodage : symboles, libellés).
3. **Polarité métier** : `HIGHER_IS_BETTER` (hausse = vert), `LOWER_IS_BETTER` (hausse = rouge), `TARGET_BASED` (cible = vert, tolérance = orange, hors cible = rouge), `NEUTRAL_CATEGORICAL` (catégoriel sans jugement).
4. **Rendu déterministe** : `animation: false` par défaut (0 ms, compatible headless/export).
5. **Infobulles et étiquettes** : anti-occlusion (Mayer) obligatoire ; DataLabels permis si N <= 7 (ou <= 12 en barres horizontales/bullet), désactivés si N > 12.

## 2. Règles par famille (73 templates)

| Famille | Règles obligatoires |
| :--- | :--- |
| **00 KPI** | Valeur monumentale (>= 24 px), badge de variation avec polarité et référence (`deltaLabel`, ex. `vs M-1`). |
| **01 Comparaison** | `beginAtZero: true` (Y=0) obligatoire et pas d'échelle log sur tous les encodages longueur ; `bar-chart-vertical` limité à N <= 7 et libellés <= 12 car. (sinon `bar-chart-horizontal` trié décroissant sauf ordre ordinal) ; marqueur d'objectif distinct sur `bullet-chart` et `bar-target-overlay`. |
| **02 Composition** | Somme = 100 % ; `pie`/`doughnut` limités à 2 à 5 tranches (max 7 absolu), parts < 3 % regroupées dans « Autres », 3D et éclatement interdits ; `stacked-bar-100` de 0 à 100 % (max 4-5 segments) ; `treemap`/`waffle` triés décroissants. |
| **03 Distribution** | `box-plot` : min, Q1, médiane, Q3, max, moustaches à 1,5 IQR, outliers isolés ; `histogramme` : classes Freedman-Diaconis/Sturges sans espace (`barPercentage: 1`, `categoryPercentage: 1`) ; `violin`/`ridgeline` : même échelle entre séries. |
| **04 Corrélation** | `scatter-plot` : ratio 1:1, alpha <= 0,4 ou jitter si N > 100 ; `bubble-chart` : Z encodé par l'**aire** (jamais le rayon) ; `matrix-heatmap` : palette séquentielle monotone ou divergente avec légende continue. |
| **05 Évolution** | Temps strictement de gauche à droite ; `multi-line-chart` <= 5 courbes (sinon top 4 + « Autres » ou petits multiples) ; `area-chart`/`streamgraph` : base Y=0 et opacité modérée (~0,25) si superposé. |
| **06 Flux** | `funnel-chart` : étapes décroissantes et taux de passage ; `waterfall-chart` : totaux ancrés à 0, variations flottantes `[début, fin]` colorées selon la polarité. |
| **07 Hiérarchie & Réseaux** | Limiter la densité d'arêtes (`sankey`, `node-link`) ; `sunburst` et `dendrogram` limités à 3 niveaux. |
| **08 Géospatial** | `choropleth-map` : normalisation obligatoire (par habitant, densité, taux ; totaux bruts interdits) ; `bubble-map` : totaux bruts en disques proportionnels à l'aire. |
| **09 Tableaux** | Nombres alignés à droite en monospace tabulaire, texte aligné à gauche. |

## 3. Interdictions absolues

1. Générer du Chart.js ou du HTML de slides à la main hors templates/gabarits.
2. Mettre des codes couleur hexadécimaux arbitraires sans passer par `themes/theme-tokens.js`.
3. Tronquer l'axe Y=0 ou mettre une échelle log sur un encodage par longueur.
4. Dépasser 7 catégories sur `bar-chart-vertical` ou 5 courbes sur `multi-line-chart`, ou livrer `--force`.
