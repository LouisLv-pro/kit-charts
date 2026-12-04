# Spec : Atelier autonome d'édition et de présentation de diaporama

Statut : **validée**. Date : 2026-12-04.

## Objectif

Transformer le fichier HTML autonome produit par `kit-charts deck` en un **atelier complet d'édition directe et de présentation**, fonctionnant hors ligne (`file://`, sans serveur ni dépendance externe), et strictement fidèle aux **12 gabarits 1920×1080**, aux **73 templates Chart.js**, aux **6 styles de diaporama**, aux **10 thèmes cognitifs WCAG 2.2** et aux règles cognitives de `kit-charts`.

La personne qui reçoit le diaporama peut corriger un texte, modifier ou coller des données Excel/Google Sheets, changer de template, de gabarit, de style ou de thème, copier/coller des fragments JSON avec un agent IA, enregistrer un nouveau HTML autonome, présenter en plein écran avec fenêtre orateur et exporter un PDF 16:9 — le tout sans relancer d'agent.

## Architecture embarquée (hybride SSR + hydratation)

Chaque page produite par `kit-charts deck` embarque :

- `data-kc-standalone="true"` sur `<html>` et rendu initial pré-calculé (SSR, `data-kc-render="ok"`).
- `<style id="kc-active-style">` pour le style actif (`<= 300 Ko`, polices WOFF2 incluses).
- `<script id="kc-deck-state" type="application/json">` : état canonique v1 du diaporama (synchronisé en direct et réécrit par découpage d'indices à l'enregistrement).
- `<script id="kc-deck-catalog" type="application/json">` : les **12 gabarits** (`gabarit.json`) et les **73 templates** (`registry.json` + fragments `template.html`).
- `<script id="kc-styles-catalog" type="application/json">` : les **6 styles** complets (`editorial`, `institutionnel`, `suisse`, `lisible`, `projection`, `observatoire`) avec CSS et polices WOFF2 base64.
- L'intégralité des **73 templates** (`window.KitCharts[id]`), `stat-helpers.js`, `world-atlas.js`, les **10 thèmes cognitifs** (`themes/theme-tokens.js`), tous les plugins Chart.js requis et les modules du moteur (`gabarits/_moteur/*.js`).
- Invariant strict : zéro écriture de `--kc-*:` ou `--chart-*:` dans `gabarits/` (le changement de thème passe exclusivement par `window.KitChartsTheme.applyRootThemeVars()`).

## Périmètre fonctionnel livré

### 1. Édition directe (WYSIWYG), pellicule & Inspecteur

- **Manipulation directe dès l'ouverture** : clic sur un titre, sous-titre, commentaire, légende, puce, action, auteur/date ou note de l'orateur (`[data-kc-notes]`) → édition directe en texte brut (`contenteditable`, `Entrée` valide, `Échap` annule, `blur` enregistre).
- **Historique Undo / Redo** : pile de 200 états (`Ctrl+Z`, `Ctrl+Maj+Z` / `Ctrl+Y`), sans perte lors d'éditions texte, tableur, réordonnancement, style/thème ou collage JSON.
- **Pellicule gauche** : boutons `[data-kc-goto="n"]` conservant le format strict `n. Titre`, réordonnancement par glisser-déposer et `Alt+Flèche haut / bas`, barre d'actions (`+ Ajouter`, `Dupliquer`, `Copier JSON`, `Coller JSON`, `Masquer / Afficher`, `Supprimer`).
- **Inspecteur droit repliable** (replié par défaut) à 4 onglets :
  1. **Contenu** : champs structurés avec compteurs en direct (`titre / 90 car.`, `commentaire / 30 mots`, `action / 15 mots`), sélection parmi les templates compatibles, polarité métier, focus, étiquettes, source (`footnote`), échelle commune.
  2. **Diapositive** : changement de gabarit Kit (préservation des champs communs), options `Point clé`, `Annexe`, `Masquée`, `Section`, et synchronisation Résumé & Conclusion.
  3. **Apparence** : 6 styles Kit, 10 thèmes cognitifs, réglages et marque.
  4. **Contrôles** : audit cognitif temps réel (`DECK_TITLE_LENGTH`, `TITLE_IS_TOPIC`, `DECK_COMMENT_WORDS`, `DECK_ACTION_WORDS`, `DECK_CONCLUSION_LIMIT`, `DECK_KEY_LIMIT`, `DECK_HEAVY_STREAK`, `COGNITIVE_BAR_VERTICAL_LIMIT`, `COGNITIVE_MULTI_LINE_LIMIT`, `DOM_TEXT_OVERFLOW`).

### 2. Tableur de données (73 templates)

- Double-clic sur tout graphique, carte KPI ou tableau → ouverture de la modale `<dialog>` Tableur avec aperçu réel Chart.js temps réel.
- **Analyse française et tableur Excel / Google Sheets** (`sheet-parse.js`) : nombres français/financiers (`1 234,5`, `12,4 %`, `1 200 €`, `-3,2`, `(45)`, espaces insécables `\u00A0`/`\u202F`), collage/copie TSV, détection automatique des en-têtes et unités communes.
- **4 modes couvrant 100 % des 73 templates** : tableur catégoriel & tableaux dataviz (`table`), nuages/bulles (`xy`), formulaire KPI (`kpi`), et onglet JSON brut pour les templates arborescents/flux/géo (`sankey-diagram`, `treemap`, `choropleth-map`, `gantt-progress`, etc.).
- Changement de template en direct parmi les 73, alertes cognitives en direct et protection contre la fermeture avec modifications non appliquées.

### 3. Galerie, Apparence & Copier/Coller JSON

- **Galerie (`+ Diapo`)** : les 12 gabarits Kit (7 Preuves + 5 Structure) avec miniatures fidèles au style actif, suivis du sélecteur filtrable des 73 templates groupés par les 10 familles.
- **Styles & thèmes en direct** : bascule instantanée entre les 6 styles (injection WOFF2 hors ligne dans `<style id="kc-active-style">`) et les 10 thèmes cognitifs avec couplage automatique clair/sombre (`color-scheme`), recalcul WCAG AA (4,5:1) / AAA (7:1 pour `lisible`) et re-rendu Chart.js sans erreur ; modale Réglages & Marque (couleurs avec contrôle de contraste, import logo PNG/SVG/WebP en data URI).
- **Copier / Coller JSON** : copie d'une diapositive (`kit-charts-slides`, sans `id` ni `hidden`) ou du diaporama complet ; collage tolérant les clôtures ` ```json `, la prose autour et les multi-blocs, prenant en charge `kit-charts-slides`, `dataviz-spec.json` et `kit-charts-deck`, avec garde-fou **« chiffres perdus »** au remplacement.

### 4. Persistance autonome & Export PDF

- **Brouillon automatique** dans `localStorage` (`kit-charts:v1:draft:<id>`) avec bandeau discret de reprise à la réouverture.
- **Enregistrer (`Ctrl+S`)** : réécrit uniquement `<script id="kc-deck-state">` avec `edited: true` par découpage d'indices (immunisé contre `</script>` et `$&`), via File System Access API (`showSaveFilePicker`) ou repli téléchargement `.html`.
- **Ouvrir (`Ctrl+O`)** : réouverture d'un diaporama `.html` ou `.json` avec validation structurelle.
- **Hydratation & Export PDF** : à la réouverture d'un fichier enregistré (`edited: true`), le DOM est hydraté immédiatement (`data-kc-hydrated="true"`). `kit-charts export <deck.html> --format pdf` attend cette hydratation et exporte 1 page 16:9 par diapositive visible en excluant les slides masquées (`[data-kc-hidden="true"]`) et le chrome éditeur (`@page { size: 1920px 1080px; margin: 0; }`).

### 5. Mode présentation complet

- Entrée via bouton `Présenter`, touche `F` ou URL `#present` / `#present-N`.
- Navigation clavier/clic, saut par numéro + `Entrée`, va-et-vient (`Retour arrière`), saut automatique des diapositives masquées.
- Ordre strict des 7 couches et gestion progressive de la perte de plein écran (bannière « Plein écran quitté : cliquer pour y revenir »).
- **Notes & Chronomètre (`N`)** : notes courantes, miniature suivante, heure, chronomètre (`P` pause/reprise), durée prévue (`T`, 0–600 min, alertes < 10 % et dépassement), taille des notes (`+`/`−`, 5 crans).
- **Fenêtre Orateur (`O`)** : fenêtre synchronisée second écran.
- **Vue d'ensemble grille (`G`)**, **écran noir (`B`/`.`) / blanc (`W`)**, **pointeur laser (`L`)**, **zoom ×2 borné (`Z`)**, **aide raccourcis (`?`/`H`)**.
- **Relevé de réunion (`R`)** : saisie de remarques et d'actions (`!`), persistance par deck, modale `<dialog>` à la sortie (Copier, Télécharger `.txt`, **Ajouter les actions à la Conclusion**, Vider en 2 clics).

## Hors périmètre

- Export PowerPoint (`.pptx`), traité séparément dans [`diaporama-pptx.md`](diaporama-pptx.md).

## Critères d'acceptation (vérifiés)

- [x] Tests unitaires Node (`test/deck-editor-tests.js`, dans `npm test`) : `sheet-parse.js`, `deck-model.js` (12 gabarits, parité WCAG/densité, Undo/Redo >= 100, chiffres perdus, fragments), `editor-checks.js`, `deck-storage.js` (`</script>`, `$&`), catalogue embarqué (12 gabarits, 73 templates, 6 styles WOFF2).
- [x] Tests E2E Chrome headless (`test/deck-editor-tests-chrome.js`, dans `npm run test:deck`) : WYSIWYG + Undo/Redo + Contrôles, Tableur TSV Excel + templates avancés (`treemap`, `sankey-diagram`), Galerie/pellicule/`Alt+ArrowUp`/masquer/supprimer, 6 styles & thèmes (dont `projection` sombre et `lisible` AAA 7:1), Copier/Coller JSON + garde-fou chiffres perdus + `dataviz-spec.json`, Enregistrement autonome + hydratation + export PDF exact (slides masquées exclues), Mode présentation complet — zéro exception ni `console.error`.
- [x] Non-régression complète : `npm run check`, `npm run test:deck` et `npm run test:export` passent à 100 %.
