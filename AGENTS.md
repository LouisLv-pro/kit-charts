# Directives & Architecture Agentique : kit-charts

Règles fondamentales, agent et procédures pour tout agent IA intervenant sur ce dépôt (graphiques et diaporamas Chart.js).

## Agent unique : `dataviz`

Toute tâche de datavisualisation ou de diaporama relève de l'agent [`dataviz`](.agents/agents/dataviz.md), en trois postures :
1. **Qualifier** : question métier, données, polarité, thème, sortie. Hypothèses notées, sans interrogatoire.
2. **Construire** : `kit-charts make` (graphique) ou `kit-charts deck` (diaporama) ; `compile-chart.js` / `deck.js` refusent toute entrée non conforme (exit 1).
3. **Auditer** : zéro erreur bloquante, rendu vérifié, puis contrôles humains du sens (`SKILL.md` étape 6, et [`review-checklist.md`](.agents/skills/kit-charts/references/review-checklist.md) au besoin).

Le workflow complet et le format du rapport sont dans [`.agents/skills/kit-charts/SKILL.md`](.agents/skills/kit-charts/SKILL.md).

## Règles cognitives obligatoires (non négociables)

1. **Cleveland & McGill (1984)** : axe de valeur à zéro (`beginAtZero: true`, Y=0) sur tous les encodages par longueur (bar, column, lollipop, bullet, waterfall, pareto) ; échelle logarithmique interdite sur la longueur.
2. **Charge cognitive (Sweller / Miller)** : `bar-chart-vertical` limité à N <= 7 (sinon `bar-chart-horizontal`) ; `multi-line-chart` limité à <= 5 courbes ; DataLabels permis si N <= 7 (ou <= 12 en barres horizontales/bullet), désactivés si N > 12. En diaporama : <= 2 diapositives lourdes consécutives, <= 5 preuves par section, <= 3 `key`, titre <= 90 car., commentaire <= 30 mots.
3. **Polarité métier** :
   - `HIGHER_IS_BETTER` (CA, marge, rétention) : hausse = vert (`semantic.positive`), baisse = rouge (`semantic.negative`).
   - `LOWER_IS_BETTER` (churn, coûts, latence, pannes, délais) : hausse = rouge, baisse = vert.
   - `TARGET_BASED` (SLA, budget, température) : cible = vert, tolérance = orange, dépassement = rouge.
   - `NEUTRAL_CATEGORICAL` (pays, départements) : palette catégorielle sans jugement.
4. **Accessibilité WCAG 2.2, infobulles et rendu** : contraste texte/fond >= 4,5:1 (AA) et >= 7:1 (AAA), jamais la couleur seule ; `animation: false` par défaut ; infobulles anti-occlusion (Mayer).

## Outillage déterministe

Point d'entrée unique : `kit-charts` (`bin/kit-charts.js`, sans installation : `node bin/kit-charts.js`). Délègue aux scripts de `.agents/skills/kit-charts/scripts/` et aux gabarits 16:9 de `gabarits/`.

```bash
# Parcours par défaut (un appel)
kit-charts make data.csv --title "Le constat" --subtitle "Unité, période" --polarity HIGHER_IS_BETTER [--intent X] [--export png,svg,pdf] [--offline]
kit-charts update output/<slug> [--data data.csv] [--title ...]      # garde template, thème, polarité, colonnes
kit-charts deck deck.json [-o output/<slug>] [--offline]             # diaporama HTML 16:9 complet (gabarits/ + styles)
kit-charts describe-deck [--json]                                    # contrat de deck.json, gabarits, styles et seuils
kit-charts brand check marque.json [--theme X] [--json]              # contrôle marque seule (couleurs, contraste, logo)
kit-charts compile output/<page>/page.json                           # page multi-graphiques (charts: [spec ou chemin])
kit-charts export output/<slug>/index.html --format png,svg,pdf

# Pas à pas (cas non couverts par make)
kit-charts recommend data.json --intent comparison
kit-charts describe <id>
kit-charts init-spec <id> -o output/<slug>/spec.json
kit-charts compile output/<slug>/spec.json -o output/<slug>/index.html  # exit 1 si erreur bloquante, --force debug seul
kit-charts validate output/<slug>/index.html --json
kit-charts check output/<slug>/index.html

# Qualité et tests (toute modification d'un template ou gabarit DOIT passer ces portes)
npm run check        # format:check, lint, typecheck, test
npm test             # intégration, workflow make, justesse, titre-chiffres, pool, deck, snapshots --check, benchmarks tokens/deck --assert
npm run test:render  # rendu réel des 73 templates (Chrome + réseau)
npm run test:deck    # rendu réel diaporamas, chiffre-clé, textes graphiques (Chrome)
npm run test:export  # PNG, SVG, PDF (Chrome, hors ligne)
npm run test:narrow  # petits écrans sans débordement (Chrome)
npm run test:cli     # paquet installé
npm run bench        # coût en tokens graphiques (`node test/deck-benchmark.js` pour diaporamas)

# Snapshots (après modification intentionnelle d'un template ; relire le diff avant commit)
npm run snapshots && node test/snapshot-configs.js --check

# Dépendances épinglées (scripts/vendor-pins.js)
npm run vendor -- --update-hashes
```

## Discipline des tests (anti-bruit)

Tout ajout ou modification de test doit respecter ces 8 règles :

1. **Un test doit pouvoir échouer.** Exhiber la mutation de prod qui le fait rougir. Interdits : `fs.existsSync()` du fichier tout juste écrit ; constante comparée à son propre littéral ; disjonctions `a || b || c` laxistes.
2. **Tester le comportement observable, jamais le source.** Interdit d'asserter `codeSource.includes('...')`. Exécuter le script et asserter sorties, codes de retour et effets réels (ex. `compile-chart.js` sort en 1 sans écrire, Bloc 10).
3. **Un bug = un FAIL lisible.** Ne pas tripler statut + `ruleId` + catégorie sur une même erreur. Regrouper en boucle en nommant les fautifs (Blocs 9 et 11).
4. **Invariants relationnels, pas de nombres magiques.** Compter depuis `registry.templates.length`, jamais `=== 74`. URLs CDN versionnées exactes depuis `scripts/vendor-pins.js`.
5. **Snapshots : filet, pas routine.** `--check` fige la config Chart.js par template x thème (PRNG seedé). Après changement voulu : régénérer, relire le diff, puis `--check`.
6. **Y=0 vérifié à l'émission (Bloc 11).** Chaque template de `LENGTH_ENCODED_TEMPLATES` (`validate-chart.js`) émet `beginAtZero:true` sur son axe de valeur et jamais `beginAtZero:false` (exemptions DOM temporaires : `kpi-bullet`, `kpi-distribution`).
7. **Économie de tokens surveillée.** `test/token-benchmark.js --assert` et `test/deck-benchmark.js --assert` (dans `npm test`) échouent si `make` ou `deck` régressent en coût ou en conformité. Garder les sorties CLI et `SKILL.md` compacts.
8. **Calculs en direct.** `themes/stat-helpers.js` (`quantile`, `mean`, `studentT`, `ci95`) : asserts sur fixtures avec valeurs exactes.

## Ressources

- [`.agents/skills/kit-charts/registry.json`](.agents/skills/kit-charts/registry.json) : registre des 73 templates (hors `template/tooltip/`).
- [`gabarits/`](gabarits/) : gabarits 16:9 de diaporama, moteur et styles (`editorial`, `institutionnel`, `projection`).
- [`.agents/agents/dataviz.md`](.agents/agents/dataviz.md) et [`.agents/skills/kit-charts/SKILL.md`](.agents/skills/kit-charts/SKILL.md) : agent unique et skill.
- [`.agents/rules/dataviz-rules.md`](.agents/rules/dataviz-rules.md) : synthèse des règles par famille.
- [`.agents/skills/kit-charts/references/`](.agents/skills/kit-charts/references/) : `spec-contract.md`, `review-checklist.md`, `decision-matrix.md`, `color-semantics.md`, `interaction-tooltips-animations.md`, `pages-export.md`, `cognitive-rules.md`.
- [`.agents/skills/kit-charts/evals/`](.agents/skills/kit-charts/evals/) : cas d'évaluation du skill (graphiques et diaporamas).
- [`docs/glossary.md`](docs/glossary.md) : vocabulaire unique du projet.
