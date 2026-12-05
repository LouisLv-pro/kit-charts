<p align="center">
  <img src="docs/banner.png" width="100%" alt="kit-charts — 73 templates Chart.js cognitifs et générateur de diaporamas 16:9">
</p>

<h1 align="center">kit-charts</h1>

<p align="center">
  <strong>73 templates Chart.js v4+ et un générateur de diaporamas 16:9 conçus pour être compris du premier coup et lisibles par tous.</strong>
</p>

<p align="center">
  <a href="#en-action">En action</a> ·
  <a href="#benchmark-du-coût-en-tokens">Coût &amp; benchmark</a> ·
  <a href="#démarrer">Démarrer</a> ·
  <a href="#les-73-templates-rangés-par-question">73 templates</a> ·
  <a href="#diaporamas-169-kit-charts-deck">Diaporamas 16:9</a> ·
  <a href="#10-thèmes-cognitifs-et-polarité-métier">10 thèmes &amp; polarité</a> ·
  <a href="#pour-les-développeurs">CLI &amp; tests</a>
</p>

---

**kit-charts** s'adresse en priorité aux assistants IA (Claude Code, Antigravity, Cursor…). Au lieu de bricoler un graphique Chart.js ou des diapositives HTML à chaque demande, l'assistant appelle un seul CLI qui choisit un template éprouvé, applique vos données, vérifie les règles de lisibilité et livre une page HTML autonome — prête à ouvrir, projeter ou exporter en PNG, SVG et PDF.

## En action

### Une commande : des données brutes au graphique audité

`kit-charts make` lit un CSV ou un JSON, sélectionne le template adapté, met automatiquement en avant l'élément cité dans le titre (`--focus`), puis valide l'axe à zéro, la polarité métier et le contraste WCAG 2.2 avant d'écrire la page.

<p align="center">
  <img src="docs/media/demo-cli-make.gif" width="100%" alt="Démonstration animée de kit-charts make : commande terminal, audit cognitif Y=0 et WCAG AAA, et mise en avant automatique de Lyon sur le graphique">
  <br>
  <sub><code>kit-charts make</code> — choix automatique du template, audit cognitif (<code>Y=0</code>, WCAG AAA) et mise au point <code>--focus</code> déduite du titre.</sub>
</p>

---

## Pourquoi ce kit ?

Un graphique généré à la volée par un LLM retombe presque toujours dans les mêmes erreurs perceptives :

| Piège fréquent | Garde-fou déterministe de kit-charts |
| :--- | :--- |
| **Axe tronqué** : un écart de 2 % semble doubler à l'œil. | **Cleveland &amp; McGill (1984)** : `beginAtZero: true` imposé à la compilation sur tous les encodages par longueur. |
| **Surcharge visuelle** : 15 barres serrées ou 10 courbes emmêlées. | **Sweller / Miller** : bascule automatique vers les barres horizontales au-delà de 7 catégories, 5 courbes max, étiquettes coupées au-delà de 12. |
| **Couleurs trompeuses** : hausse des coûts en vert ou palette illisible pour les daltoniens. | **Polarité métier explicite** (`HIGHER_IS_BETTER`, `LOWER_IS_BETTER`, `TARGET_BASED`, `NEUTRAL_CATEGORICAL`) et 10 thèmes validés en CIEDE2000 &amp; simulation daltonisme. |
| **Graphique hors sujet** : un radar à la place d'un graphique en barres ou d'un pont. | **73 templates vérifiés** avec schéma JSON strict ; toute configuration non conforme est refusée (`exit 1`). |

---

## Démarrer

### 1. Installer le CLI et activer le skill IA (dans n'importe quel projet)

```bash
npm i -g github:LouisLv-pro/kit-charts
```

Puis, dans le dossier de votre projet, donnez le kit et l'agent `dataviz` à votre assistant :

```bash
kit-charts install-skill                   # Claude Code (.claude/)
kit-charts install-skill --target agents   # Antigravity / multi-agents (.agents/)
kit-charts install-skill --target all      # Les deux (.agents/ et .claude/)
```

> Le skill [`kit-charts-setup`](.agents/skills/kit-charts-setup/SKILL.md) accompagne aussi votre assistant pas à pas pour installer le CLI, vérifier Node/Chrome et configurer en option votre marque d'entreprise (`marque.json`, logo, polices, style de diaporama).

### 2. Ou cloner le dépôt et parcourir la galerie hors ligne

```bash
git clone https://github.com/LouisLv-pro/kit-charts.git
cd kit-charts
open index.html
```

La galerie fonctionne directement en `file://`, sans serveur : changez de thème en un clic et ouvrez chaque carte pour consulter le cas d'usage et les limites du template.

<p align="center">
  <img src="docs/media/mockup-gallery.png" width="100%" alt="Rendu final de la galerie interactive kit-charts présentant les 73 templates dont bullet-chart, waterfall-chart, kpi-sparkline et dumbbell-chart">
  <br>
  <sub>Rendu final de la galerie (<code>index.html</code>) — 73 templates classés par question métier, contrôlés en axe Y=0, polarité et contraste WCAG AAA.</sub>
</p>

### 3. Demander un graphique ou un diaporama en langage naturel

```text
"Compare les ventes de chaque région à leur objectif de l'année, en thème sombre, avec les retards bien visibles."
```

L'agent unique `dataviz` ([`.agents/agents/dataviz.md`](.agents/agents/dataviz.md)) suit trois étapes définies dans le skill [`kit-charts`](.agents/skills/kit-charts/SKILL.md) :

1. **Qualifier** — clarifie le constat en une phrase, la polarité métier et l'intention (`--intent`).
2. **Construire** — exécute `kit-charts make` (graphique) ou `kit-charts deck` (diaporama 16:9). Toute violation cognitive est bloquée avant écriture.
3. **Auditer** — vérifie le contraste, `Y=0`, le tri, la présence de l'unité, la cohérence entre le titre-constat et les chiffres, puis le rendu réel dans Chrome headless (`check`).

Sur les bancs d'essai du dépôt (`npm run bench`), `make` consomme **84 % de tokens lus en moins** que le parcours pas à pas (2 actions au lieu de 7). Pour actualiser un graphique le mois suivant, `kit-charts update output/<slug> --data nouveau.csv` conserve automatiquement le template, le thème, la polarité et les colonnes.

---

## Benchmark du coût en tokens

À chaque appel d'outil d'un agent IA, tout le contexte accumulé (skill, commandes, sorties précédentes) est relu par le modèle. Réduire le nombre d'aller-retours et la verbosité du CLI divise directement la facture de tokens et la latence — sans sacrifier aucune vérification cognitive.

Les deux bancs d'essai du dépôt exécutent les vraies commandes CLI et font partie de `npm test` (`--assert`) afin d'empêcher toute régression de coût :

### Synthèse des gains mesurés

| Parcours mesuré | Avant (référence figée) | Avec `kit-charts` | Économie |
| :--- | :---: | :---: | :---: |
| **Graphiques (`make`) — 9 cas d'essai** | | | |
| Appels d'outils par graphique | 7 appels | **2 appels** | **−71 %** |
| Tokens lus cumulés *(total 9 cas)* | 358 033 | **57 158** | **−84 %** |
| Tokens écrits par le modèle *(total 9 cas)* | 4 799 | **1 126** | **−77 %** |
| Taille du skill chargé en contexte | 4 044 tokens | **1 982 tokens** | **−51 %** |
| **Diaporamas 16:9 (`deck`) — 3 cas d'essai** | | | |
| Appels d'outils *(total 3 cas)* | 22 appels | **11 appels** | **−50 %** |
| Tokens lus cumulés *(parcours complet)* | 63 708 | **37 722** | **−40 %** *(jusqu'à −55 % au 1er jet)* |

<details>
<summary>Voir le détail par cas d'essai et la méthodologie</summary>

**Graphiques** (`npm run bench` — `test/token-benchmark.js`, parcours pas à pas `recommend → describe → init-spec → spec → compile → validate → check` vs `make`) :

| Cas d'essai | Appels | Tokens écrits | Tokens lus (cumul) | Gain |
| :--- | :---: | :---: | :---: | :---: |
| `axe-tronque-refuse` | 7 → 2 | 312 → 75 | 38 726 → 6 190 | **−84 %** |
| `classement-satisfaction-agences-2023-2025` | 7 → 2 | 607 → 104 | 40 321 → 6 299 | **−84 %** |
| `couts-cloud-polarite-inverse` | 7 → 2 | 465 → 108 | 39 100 → 6 292 | **−84 %** |
| `delais-livraison-observations-brutes` | 7 → 2 | 866 → 298 | 41 323 → 6 887 | **−83 %** |
| `kpi-mrr-avec-reference` | 7 → 2 | 252 → 76 | 37 432 → 6 205 | **−83 %** |
| `neuf-regions-bascule-horizontal` | 7 → 2 | 462 → 127 | 40 037 → 6 367 | **−84 %** |
| `parts-de-marche-trop-de-tranches` | 7 → 2 | 439 → 104 | 39 171 → 6 277 | **−84 %** |
| `planning-migration-crm-taches` | 7 → 2 | 825 → 121 | 42 500 → 6 335 | **−85 %** |
| `pont-ebit-variations-en-paires-chainees` | 7 → 2 | 571 → 113 | 39 423 → 6 306 | **−84 %** |
| **Total (9 cas)** | **63 → 18** | **4 799 → 1 126** | **358 033 → 57 158** | **−84 %** |

**Diaporamas 16:9** (`node test/deck-benchmark.js` — assemblage multi-appels figé vs `kit-charts deck`) :

| Cas d'essai | Appels | Tokens lus (cumul) | Gain total | Gain 1er passage |
| :--- | :---: | :---: | :---: | :---: |
| `deck-bilan-dossier` *(dossier d'analyses)* | 8 → 3 | 23 198 → 10 270 | **−55 %** | **−55 %** |
| `deck-enchainement-lourd` *(avec passe de correction)* | 8 → 5 | 23 445 → 17 619 | **−23 %** | **−55 %** |
| `deck-csv-unique` *(CSV à colonne `analysis`)* | 6 → 3 | 17 065 → 9 833 | **−42 %** | **−42 %** |
| **Total (3 cas)** | **22 → 11** | **63 708 → 37 722** | **−40 %** | — |

*Méthodologie : 1 token estimé pour 3,5 caractères (français + JSON), prompt système et message utilisateur exclus car identiques dans les deux parcours, sorties CLI réelles mesurées contre les skills de référence figés dans `test/fixtures/benchmark/`. Reproductible localement via `npm run bench` et `node test/deck-benchmark.js`.*

</details>

---

## Les 73 templates, rangés par question

| Vous voulez… | Templates représentatifs | Règle cognitive appliquée |
| :--- | :--- | :--- |
| **Afficher un chiffre clé** | `kpi-standard`, `kpi-sparkline`, `kpi-bullet` | Valeur principale lisible en un clin d'œil avec période de référence et delta. |
| **Comparer des valeurs** | `bar-chart-vertical`, `bar-chart-horizontal`, `bullet-chart`, `dumbbell-chart`, `slope-chart` | Barres toujours ancrées à zéro ; bascule en horizontal au-delà de 7 catégories. |
| **Découper un total** | `doughnut-chart`, `stacked-bar-100`, `treemap`, `waffle-chart` | Parts sommant à 100 %, nombre de tranches borné, aucune perspective 3D. |
| **Observer une répartition** | `box-plot`, `violin-plot`, `histogramme`, `density-plot` | Médiane, dispersion et valeurs atypiques visibles sans lissage trompeur. |
| **Relier deux mesures** | `scatter-plot`, `bubble-chart`, `matrix-heatmap`, `connected-scatter` | Encodage des bulles par surface (jamais par rayon), titres d'axes explicites. |
| **Suivre une évolution** | `line-chart`, `multi-line-chart`, `area-chart`, `fan-chart` | Temps lu de gauche à droite, 5 courbes maximum pour éviter le « spaghetti ». |
| **Montrer des étapes ou flux** | `waterfall-chart`, `funnel-chart`, `sankey-diagram`, `gantt-progress` | Taux de passage ou contribution signée affichés directement sur le flux. |
| **Détailler une hiérarchie** | `sunburst`, `dendrogram`, `marimekko-chart`, `circle-packing` | Profondeur bornée à 3 niveaux pour préserver la lecture rapide. |
| **Cartographier des territoires** | `choropleth-map`, `bubble-map`, `cartogram-tilegram` | Normalisation par habitant ou taux plutôt que totaux bruts biaisés par la taille. |
| **Enrichir un tableau** | `table-kpi-scorecard`, `table-bar-in-cell`, `table-sparkline` | Chiffres tabulaires alignés à droite, micro-barres et statuts intégrés. |

> Tous les templates embarquent des **infobulles anti-occlusion** (démonstration dans `template/tooltip/`) qui affichent le détail au survol sans masquer les points voisins.

---

## 10 thèmes cognitifs et polarité métier

Chaque thème est audité mathématiquement dans l'espace **CIE L\*a\*b\*** (métrique **CIEDE2000**, monotonie stricte de luminance et simulation daltonisme Machado) et associe une couleur sémantique à la polarité de l'indicateur.

<p align="center">
  <img src="docs/media/demo-themes-polarity.gif" width="100%" alt="Démonstration animée de la polarité métier LOWER_IS_BETTER et du changement de thème entre ColorBrewer Accessible, Obsidian Okabe Dark et Editorial Warm Paper">
  <br>
  <sub>Inversion de polarité (<code>LOWER_IS_BETTER</code> passe −34 % de délais en vert) et bascule instantanée entre les thèmes WCAG 2.2.</sub>
</p>

### Polarité métier

- **`HIGHER_IS_BETTER`** *(CA, marge, rétention, NPS)* — hausse en vert, baisse en rouge.
- **`LOWER_IS_BETTER`** *(coûts, churn, latence, pannes, délais)* — hausse en rouge, baisse en vert.
- **`TARGET_BASED`** *(SLA, budget, stock, planning)* — vert sur cible, orange en tolérance, rouge hors cible.
- **`NEUTRAL_CATEGORICAL`** *(pays, segments, canaux)* — palette catégorielle sans jugement de valeur.

### Catalogue des 10 thèmes

| Thème | Mode | Profil recommandé |
| :--- | :---: | :--- |
| **`colorbrewer-accessible`** *(défaut)* | Clair | Polyvalent, dashboards généralistes et cartographie. |
| **`editorial-warm-paper`** | Clair | Papier chaud anti-fatigue (`#FAF7F2`), études et diaporamas `editorial` / `suisse`. |
| **`obsidian-okabe-dark`** | Sombre | Ardoise neutre anti-halation (`#161B22`) + Okabe-Ito, diaporamas `observatoire`. |
| **`nord-cognitive-dark`** | Sombre | Doux pour les yeux, monitoring 24/7 et faible luminosité. |
| **`okabe-ito-cud`** | Clair | Color Universal Design : accessibilité daltonisme stricte. |
| **`tufte-minimalist-executive`** | Clair | Minimalisme exécutif noir/gris avec une seule couleur d'accent. |
| **`tableau-stone-categorical`** | Clair | Rapports business, nomination rapide des couleurs. |
| **`paul-tol-scientific`** | Clair | Séries multicatégorielles denses à fort contraste perceptif. |
| **`viridis-perceptual`** | Clair / Sombre | Dégradé perceptivement uniforme, lisible imprimé en noir et blanc. |
| **`atkinson-hyperlegible`** | Contraste élevé | Basse vision et accessibilité universelle maximale. |

Le détail des audits CIEDE2000 figure dans [`themes/README.md`](themes/README.md).

---

## Diaporamas 16:9 (`kit-charts deck`)

Pour présenter plusieurs constats reliés par un fil rouge, un seul fichier `deck.json` référence un dossier d'analyses (ou un CSV unique à colonne `analysis`) et génère un diaporama HTML 16:9 complet — autonome, éditable et projetable directement dans le navigateur.

<p align="center">
  <img src="docs/media/demo-deck-present.gif" width="100%" alt="Démonstration animée du moteur de diaporama kit-charts deck : navigation par pellicule, changement de style Éditorial vers Observatoire et ouverture des notes de l'orateur avec chronomètre">
  <br>
  <sub>Moteur de diaporama intégré — pellicule interactive, changement de style à la volée et notes de l'orateur chronométrées.</sub>
</p>

### Ce que le générateur construit automatiquement

- **Structure narrative** : couverture, résumé exécutif (diapositives marquées `key`), sommaire (dès 3 sections), intercalaires (dès 2 sections), conclusion actionnable et annexe.
- **12 gabarits 16:9 vérifiés (`gabarits/`)** : `graphique`, `graphique-commentaire`, `comparaison` *(échelle commune automatique sur une même mesure)*, `chiffre-cle`, `kpi-graphique`, `rangee-kpi`, `tableau`, plus les 5 gabarits de structure (`couverture`, `resume`, `sommaire`, `intercalaire`, `conclusion`).
- **6 styles indépendants des données** : `editorial`, `institutionnel`, `lisible`, `suisse` *(clairs)* et `observatoire`, `projection` *(sombres)*, combinables avec votre marque (`marque.json` audité par `kit-charts brand check`).
- **Garde-fous d'enchaînement (`DECK_*`)** : limites de titres (≤ 90 car.), commentaires (≤ 30 mots), pas plus de 2 diapositives lourdes consécutives, ni de répétition mécanique du même template.
- **Éditeur intégré &amp; mode présentation complet** : édition WYSIWYG des textes/données, pellicule, inspecteur, vue d'ensemble (`G`), notes et chronomètre (`N`), fenêtre orateur dédiée (`O`), pointeur laser (`L`), zoom ×2 (`Z`), écrans noir/blanc (`B`/`W`) et relevé de remarques/actions (`R`).

<p align="center">
  <img src="docs/media/mockup-deck-showcase.png" width="100%" alt="Rendu final de deux diapositives 16:9 générées par kit-charts deck : style clair Editorial Warm Paper avec waterfall-chart et style sombre Observatoire avec dumbbell-chart">
  <br>
  <sub>Rendu final d'un même <code>deck.json</code> — à l'arrière-plan le style clair <code>editorial</code> (gabarit <code>kpi-graphique</code> + waterfall), au premier plan le style sombre <code>observatoire</code> (dumbbell <code>LOWER_IS_BETTER</code>).</sub>
</p>

---

## Pour les développeurs

### Commandes CLI

```bash
# Parcours recommandé (un seul appel)
kit-charts make ventes.csv --title "Lyon dépasse Paris" --subtitle "CA 2026, en k€" \
  --polarity HIGHER_IS_BETTER --intent comparison --export png,svg,pdf

kit-charts update output/lyon-depasse-paris --data ventes-novembre.csv   # actualiser sans tout refaire
kit-charts deck deck.json [-o output/bilan] [--offline]                  # diaporama HTML 16:9 complet
kit-charts describe-deck [--json]                                        # contrat deck.json, 12 gabarits, 6 styles
kit-charts brand check marque.json [--theme X]                           # auditer couleurs, contrastes et logo
kit-charts compile output/bilan/page.json                                # page multi-graphiques
kit-charts export output/bilan/index.html --format png,svg,pdf           # export Chrome headless
```

Ajoutez `--offline` pour embarquer Chart.js et ses plugins (versions et empreintes vérifiées dans `vendor/`) dans un fichier qui s'ouvre sans connexion internet.

```bash
# Parcours pas à pas (cas avancés)
kit-charts list [--family 01-comparaison]
kit-charts recommend data.json --intent comparison
kit-charts describe bullet-chart
kit-charts init-spec bullet-chart -o output/mon-graphique/spec.json
kit-charts compile output/mon-graphique/spec.json -o output/mon-graphique/index.html
kit-charts validate output/mon-graphique/index.html --json
kit-charts check output/mon-graphique/index.html
```

Sans installation globale, exécutez `node bin/kit-charts.js <commande>` depuis la racine du dépôt.

### Tests et qualité

```bash
npm run build        # régénère catalog-bundle.js à partir des 73 templates
npm run check        # format:check, lint, typecheck et npm test
npm test             # intégration, make, justesse, titre-chiffres, pool, deck, éditeur, snapshots, benchmarks tokens
npm run test:render  # rendu réel des 73 templates dans Chrome (réseau requis)
npm run test:deck    # rendu réel des diaporamas, chiffre-clé, textes graphiques et éditeur (Chrome)
npm run test:export  # export PNG, SVG et PDF dans Chrome (hors ligne)
npm run test:narrow  # lisibilité sur téléphone et tablette dans Chrome (hors ligne)
npm run test:cli     # teste le paquet installé et toutes ses commandes
npm run bench        # coût en tokens graphiques (node test/deck-benchmark.js pour les diaporamas)
```

Après une modification intentionnelle d'un template, régénérez les configurations figées via `npm run snapshots` et vérifiez le diff avant commit. Les règles complètes d'ingénierie et de test sont dans [`AGENTS.md`](AGENTS.md).

### Organisation du dépôt

```text
kit-charts/
├── index.html              # Galerie interactive des 73 templates (sans serveur)
├── catalog-bundle.js       # Bundle généré de tous les templates (npm run build)
├── bin/kit-charts.js       # Point d'entrée CLI unique
├── template/               # 73 templates répartis en 10 familles (00 à 09) + tooltip/
├── gabarits/               # 12 gabarits 16:9, moteur WYSIWYG/présentation (_moteur/) et 6 styles (_styles/)
├── themes/                 # 10 thèmes cognitifs WCAG 2.2, helpers stats et world-atlas
├── vendor/                 # Chart.js v4+ et plugins épinglés pour le mode --offline
├── docs/                   # Bannière, médias du README (docs/media/), architecture, glossaire et specs
├── test/                   # Suites d'intégration, rendu Chrome, éditeur, snapshots et benchmarks tokens
└── .agents/                # Agent dataviz, skills (kit-charts, kit-charts-setup), règles et scripts
```

---

## Contribuer &amp; Licence

- **Proposer un template, un gabarit ou un thème** : suivez la structure d'un dossier existant et validez avec `npm run check`.
- **Signaler un problème** : ouvrez une [issue GitHub](https://github.com/LouisLv-pro/kit-charts/issues).
- **Licence MIT** : libre pour vos projets personnels, professionnels et vos assistants IA.
