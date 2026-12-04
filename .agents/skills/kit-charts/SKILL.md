---
name: kit-charts
description: Produit, corrige ou audite un graphique, une carte KPI, un tableau de bord, une carte, un tableau de données ou une présentation complète (diaporama 16:9 en HTML, slides) à partir de 73 templates Chart.js et de gabarits de diapositives vérifiés (axe à zéro, polarité, contraste, charge cognitive). À utiliser pour toute visualisation ou présentation de chiffres, même sans mention de kit-charts. À préférer à tout Chart.js ou HTML de slides écrit à la main.
---

# kit-charts

Ne code aucun graphique ni slide HTML : le CLI choisit le template, convertit les données, compile, audite et vérifie le rendu. Ton rôle : titre-constat, polarité, **intention** (évite les formes génériques).
Commande : `kit-charts` (installé) ou `node bin/kit-charts.js` (dépôt).

## Workflow

1. **Qualifier** : message en 5 s, données, polarité. Ne demande que si données absentes ou polarité indéterminable ; sinon défaut + hypothèse notée. Jamais de donnée inventée.
2. **Données** : CSV/TSV/JSON lignes, ou JSON `formattedData` (KPI, Sankey, treemap...).
3. **Produire** :
```bash
kit-charts make donnees.csv --title "Le constat en une phrase" --subtitle "Unité, périmètre, période" \
  --footnote "Source : ..." --polarity HIGHER_IS_BETTER --intent comparison [--export png]
```
4. **Lire la sortie** (template, écartés, erreurs/avertissements + correctif, rendu, exports). Exit 0 = livrable.
5. **Corriger** : `kit-charts update output/<slug> [--title --data --template --polarity --export]` (sans `--data`, relit la source). Après 3 échecs sur une même règle, change d'intention ou de template.
6. **Contrôler le sens** (3 points non automatisés) : recalcule le constat du titre depuis les données ; normalise toute `choropleth-map` (taux/habitant, pas de totaux bruts) ; renseigne `deltaLabel` sur toute carte KPI avec variation. Ouvre le PNG si visible (cas complexe : [review-checklist.md](references/review-checklist.md)).
7. **Livrer** le rapport exact ci-dessous.

## Données : CSV vers le template

CSV/TSV/JSON lignes (`[{...}]`), nombres français (`1 234,5`, `12 %`). Défaut : 1re colonne texte = catégories, colonnes numériques = séries.
- Catégories × séries : `--label C --value C1,C2` (`region;CA 2025;CA 2026`)
- Long : `--series C` (`mois,agence,ventes`) ; observations brutes : catégories répétées (`entrepot,delai`)
- Nuage/bulles (noms = titres d'axes) : `--x C --y C [--r C] [--label C]` (`pays,PIB (k€),Vie (ans),pop`)
- Pont `waterfall-chart` : départ, variations signées, arrivée (`poste;M€`) ; paires chaînées calculées
- Planning `gantt-progress` : `--today 7` (`chantier,debut,fin,avancement`) ; `slope-chart` : transposé auto (`agence,2023,2025`)

Auto dans `make` : planning, pont (avec baisse), quartiles `box-plot` ou `violin-plot` (2 pics), ordre ordinal sur `bar-chart-horizontal`, pas d'empilement de périodes, filtrage des formes incompatibles. Autres formes : `kit-charts describe <id>` puis `make donnees.json --template <id>`.

## Choix du template

**Précise toujours `--intent`** (`kpi`, `comparison`, `composition`, `distribution`, `correlation`, `evolution`, `flow`, `hierarchy`, `geo`, `table`) pour éviter les barres génériques ; `make` recommande et écarte les violations. Ajoute `--template` quand la question tranche (écart 2 dates : `dumbbell-chart` plutôt que 2 barres ; rang : `slope-chart` ; cible : `bullet-chart` ; 80/20 : `pareto-chart`). Arbre : [decision-matrix.md](references/decision-matrix.md).

## Polarité métier

- `HIGHER_IS_BETTER` (CA, marge, rétention, NPS, conversion) : hausse = vert.
- `LOWER_IS_BETTER` (coûts, churn, latence, pannes, délais, émissions) : hausse = rouge.
- `TARGET_BASED` (SLA, température, budget, stock, planning) : vert cible, orange tolérance, rouge hors cible.
- `NEUTRAL_CATEGORICAL` (pays, produits, segments, canaux ; doute réel : effectifs, appels) : neutre.
- Écarts signés (écart budget, retard) : `LOWER_IS_BETTER` si dépasser est mauvais, `HIGHER_IS_BETTER` sinon (chaque barre garde la couleur de son signe).

## Titre et mise en avant

Titre = constat, pas sujet (« L'Île-de-France pèse autant que les trois suivantes », pas « CA par région »). Unité/période dans `--subtitle`, source dans `--footnote` (pas de suffixe sur les valeurs). Si le titre cite une seule catégorie (« Lille passe en tête »), `make` la met en avant et grise le reste, sauf écarts signés (`--focus "Lille"`, `--focus aucun`).

## Diaporama

Plusieurs constats : `kit-charts deck deck.json` (jamais de HTML à la main).
```json
{ "title": "Bilan 2026", "data": "analyses", "conclusion": ["Ouvrir une agence à Rennes"],
  "sections": [{ "title": "Ventes", "slides": [{ "analysis": "ventes-ville", "key": true,
    "title": "Lille mène les ventes", "subtitle": "En k€", "intent": "comparison", "polarity": "HIGHER_IS_BETTER" }] }] }
```
- `data` : dossier (1 fichier = 1 id) ou CSV à colonne `analysis`. Structure auto (couverture, résumé `key`, sommaire ≥3, intercalaires ≥2, conclusion), `tableau` auto ; `style` sur demande. **Renseigne toujours `intent` sur chaque preuve** (pour éviter les graphiques génériques ; 2 dates sur mêmes entités → 1 `dumbbell-chart`/`slope-chart` plutôt que 2 barres en `comparaison`). Champs : `analysis`|`analyses` (2 ids comparaison ou KPI+graphique, 3-4 KPI `rangee-kpi`), `title`, `subtitle`, `intent`, `polarity`, `measure`, `comment`, `notes`, `key`, `appendix`, `captions`, `template`, `focus`, `columns`, `labels`, `footnote`.
- Seuils `DECK_*` : titre ≤90 car, `comment` ≤30 mots, action ≤15 mots (max 3), `key` ≤3, ≤5 preuves/section, ≤2 lourdes de suite (>7 cat., >3 séries, comparaison, fam. 06-09), ≤2 même template de suite (<50 % du corps : précise `intent` sur parts, corrélations, objectifs, distributions), même `measure` consécutive -> `analyses: [id1, id2]`. Marque, 6 styles, 12 gabarits : `kit-charts describe-deck`.

## Erreurs et interdits

Applique chaque correctif via `update` (ou `deck.json`) ; justifie tout avertissement conservé.
**Interdit :** Chart.js/HTML à la main ou éditer un `template.js` ; couleurs dans la spec ; tronquer Y=0 sur longueur ; livrer `--force` ; totaux bruts sur `choropleth-map`.

## Rapport

```markdown
**Graphique** : output/<slug>/index.html (+ exports)
**Template** : <id>, choisi parce que <raison en une phrase>
**Écartés** : <template> (<règle>), ...
**Hypothèses** : <défauts appliqués, ou « aucune »>
**Audit** : <0 erreur, N avertissement(s)> ; rendu <ok, ou raison> ; revue du sens <OK ou points ouverts>
```

## Autres cas

Multi-graphiques, export seul, `--offline`, pas à pas : [pages-export.md](references/pages-export.md). Spec : [spec-contract.md](references/spec-contract.md). Au besoin : `references/{color-semantics,cognitive-rules,interaction-tooltips-animations}.md`.
