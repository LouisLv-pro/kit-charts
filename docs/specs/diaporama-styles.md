# Spec : Styles de diaporama

Statut : validée. Date : 2026-11-10.

## Objectif

Une personne choisit une fois l'allure de ses diaporamas parmi plusieurs styles prêts (par
exemple « éditorial » pour un bilan lu à l'écran, « projection » pour une salle obscure). Tous
ses diaporamas la reprennent, avec la police et les couleurs de son entreprise en priorité.

Un style est beau pour captiver, jamais au prix de la lecture : il ne change ni les données, ni
les couleurs, ni les règles des graphiques.

## Vocabulaire

`style` (à ajouter au glossaire) : l'habillage complet des diapositives (mise en page, échelle
typographique, polices par défaut, aplats). À ne pas confondre avec le `thème` (couleurs
vérifiées des graphiques) ni avec la `marque` (couleurs, polices et logo de l'entreprise).

## Comportement attendu

### 1. Catalogue

Six styles dans `gabarits/_styles/<id>/` : `style.json`, `style.css`, `polices/*.woff2`.

| id               | Mode   | Idée                                                                                                  | Polices par défaut                              |
| ---------------- | ------ | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| `editorial`      | clair  | le titre-constat se lit comme un titre de presse, graphique pleine largeur                            | Newsreader (titres), IBM Plex Sans (texte)      |
| `institutionnel` | clair  | colonne de lecture teintée à gauche (constat, unité, commentaire), preuve à côté                      | Hanken Grotesk                                  |
| `suisse`         | clair  | grille suisse moderniste 12 col., en-tête 2 colonnes, filets fins, Data-Ink maximal (PDF/impression)  | Instrument Sans (titres), IBM Plex Sans (texte) |
| `lisible`        | clair  | accessibilité universelle WCAG AAA (`minContrast: 7`, `minFontPx: 28`, `hyphens: none`, basse vision) | Atkinson Hyperlegible Next                      |
| `projection`     | sombre | fond sombre, très grands titres condensés, intercalaire en aplat                                      | Barlow Semi Condensed (titres), Barlow (texte)  |
| `observatoire`   | sombre | sombre technique calme pour lecture écran (surface `--ds-panel`, filet d'accent, sans aplat plein)    | Space Grotesk (titres), Inter (texte)           |

`style.json` :

```json
{
  "id": "institutionnel",
  "name": "Institutionnel",
  "usage": "Comité de direction : le constat et sa preuve se lisent côte à côte",
  "mode": "clair",
  "fonts": {
    "heading": { "family": "Hanken Grotesk", "fallback": "system-ui, sans-serif" },
    "body": { "family": "Hanken Grotesk", "fallback": "system-ui, sans-serif" },
    "files": [
      { "family": "Hanken Grotesk", "file": "polices/hanken-grotesk.woff2", "weight": "500 800" }
    ]
  },
  "solid": "#0E2A47",
  "zones": {
    "graphique": [{ "x": 760, "y": 112, "w": 1120, "h": 820 }],
    "comparaison": [
      { "x": 760, "y": 148, "w": 1120, "h": 380 },
      { "x": 760, "y": 592, "w": 1120, "h": 380 }
    ]
  }
}
```

- `mode` : `clair` ou `sombre`. Un style ne vit que dans son mode.
- `minContrast` (facultatif) : plancher de contraste WCAG appliqué par `palette()` (défaut `4.5` AA ; `7` AAA sur `lisible`).
- `solid` : couleur des aplats sans marque (`#RRGGBB`), `"accent"`, ou absent (aucun aplat).
- `zones` : place et taille de chaque graphique, par gabarit de preuve. Source unique : le
  compilateur en tire la hauteur du graphique et les règles CSS de position. Elles remplacent
  `chartZones` de `gabarit.json`, qui disparaît.
- `gabarits/_commun/diaporama.css` reste la base commune (cadre 1920×1080, rôles, minima, zoom).
  L'apparence de la phase 1 disparaît : le style par défaut la remplace.

### 2. Choix du style

- `marque.json` gagne `"style": "<id>"` (facultatif) : c'est le choix fait à l'initialisation.
- `deck.json` gagne `"style": "<id>"` (facultatif) : pour un diaporama sans marque, ou une
  exception.
- Priorité : `deck.json`, puis `marque.json`, puis défaut : `editorial` si le thème des
  graphiques est clair, `projection` s'il est sombre.
- Le thème reste choisi comme en phase 1 (`theme`, sinon `isDark` de la marque). Sans `theme` ni
  marque, un `style` sombre demandé choisit `nord-cognitive-dark`.
- Le style retenu est écrit sur la racine (`data-kc-style="editorial"`), dans
  `deck-resolu.json` (`style`), dans `--json` (`style`) et sur la première ligne de la sortie :
  `diaporama : output/bilan/index.html (11 diapositives, 6 graphiques, style editorial)`.
- `describe-deck` cite les styles sur une ligne :
  `Styles : editorial, institutionnel, suisse, lisible (clairs) ; projection, observatoire (sombres)`. `--json` : `styles`.

| ruleId                      | Gravité | Règle                                                                                                               |
| --------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------- |
| `DECK_STYLE_UNKNOWN`        | erreur  | `style` inconnu dans `deck.json`. Le message liste les styles                                                       |
| `DECK_STYLE_THEME_MISMATCH` | erreur  | mode du style contraire à la clarté du thème retenu. Correctif cité : les styles du bon mode, ou le thème à changer |
| `BRAND_STYLE`               | erreur  | `style` de `marque.json` inconnu, ou de mode contraire à `isDark`. Contrôlé aussi par `brand check`                 |

Le `style` est comparé à la liste connue avant toute lecture de fichier (spec diaporama § 9).

### 3. Couleurs

Calculées à la compilation à partir du thème et de la marque, puis écrites en variables
`--ds-*` sur la racine. Les fichiers `style.css` n'emploient que ces variables : aucune couleur
écrite en dur.

| Variable           | Sans marque                                         | Avec marque                                    |
| ------------------ | --------------------------------------------------- | ---------------------------------------------- |
| `--ds-paper`       | fond du thème                                       | `colors.background` (structure seulement)      |
| `--ds-ink`         | `textPrimary` du thème                              | `colors.text` (structure seulement)            |
| `--ds-title`       | `textPrimary`                                       | règle de la phase 1 (primaire si 4,5:1)        |
| `--ds-accent`      | teinte de mise en avant du thème (`emphasis.focal`) | `colors.accent`, sinon `colors.primary`        |
| `--ds-accent-text` | l'accent, ramené à 4,5:1 sur le papier              | `colors.primary`, ramené à 4,5:1 sur le papier |
| `--ds-solid`       | `solid` du style                                    | `colors.primary`                               |
| `--ds-on-solid`    | blanc si 4,5:1 sur l'aplat, sinon noir              | idem                                           |
| `--ds-panel`       | fond du thème teinté à 6 % de son encre             | idem                                           |

- L'accent sert aux filets, jamais au texte. Le texte d'accent emploie `--ds-accent-text`.
- Sans marque, l'accent reprend la teinte de mise en avant des graphiques : l'œil relie le
  titre à la donnée mise en avant.
- Preuves (décision 0003, inchangée) : fond du thème, texte courant en `textPrimary`, pied et
  numéro en `textMuted`. Une couleur de texte qui n'atteint pas 4,5:1 sur son fond réel (par
  exemple le pied posé sur la colonne teintée) est ramenée à 4,5:1 par la variante la plus
  proche (`suggestContrastVariant`).
- Sur un aplat, tous les textes sont en `--ds-on-solid` : la hiérarchie passe par la taille et
  la graisse.
- La colonne teintée de `institutionnel` est un élément décoratif (`.kc-panel`,
  `aria-hidden="true"`) écrit dans chaque preuve. Les graphiques ne sont jamais posés dessus.

### 4. Polices

- Les polices du style sont intégrées à la page en `@font-face` (woff2 en base64, jeu latin).
  Toujours, avec ou sans `--offline` : aucune requête de police pour les diapositives.
- Poids des polices intégrées : 300 ko au plus par diaporama.
- Fichiers et licence (OFL) versés dans le dépôt : `gabarits/_styles/<id>/polices/` et
  `gabarits/_styles/POLICES.md` (famille, source, licence).
- Priorité à l'entreprise : `font-family: "<police de la marque>", "<police du style>",
<repli>`. Sans marque, la police du style.
- `marque.json` gagne `fonts.files` (facultatif) pour intégrer les polices de l'entreprise :
  `[{ "family": "Montserrat", "file": "polices/Montserrat-Bold.woff2", "weight": 700 }]`.
  Sans fichier, la police de la marque ne s'affiche que si elle est installée sur la machine.

| ruleId               | Gravité       | Règle                                                                             |
| -------------------- | ------------- | --------------------------------------------------------------------------------- |
| `BRAND_FONT_MISSING` | erreur        | fichier de police introuvable, ou en `http(s)://`                                 |
| `BRAND_FONT_FORMAT`  | erreur        | contenu ni WOFF2, ni WOFF, ni TTF, ni OTF (lu aux octets), ou `family` hors motif |
| `BRAND_FONT_HEAVY`   | avertissement | plus de 1 Mo de polices de marque au total                                        |

- Graphiques : graduations, légende et étiquettes de valeur prennent la police de texte **du
  style** (jamais celle de la marque). Tailles et couleurs inchangées (décision 0007).

### 5. Graphiques dans une diapositive

Réglages communs à tous les styles, posés par le compilateur du diaporama. Les 73 templates et
leurs snapshots ne changent pas.

- Le graphique est posé sur la page : plus de carte bordée.
- Nombres à la française sur l'axe de valeur : `1,7` et non `1.7`, jamais
  `3.8000000000000007`. Un axe déjà formaté par le template (%, €, dates) garde son format.
- Le titre d'axe est masqué quand la diapositive a un sous-titre, sauf pour les nuages de points
  et de bulles (deux axes de valeur à nommer).
- Grille masquée sur l'axe des catégories. Barres à angles droits.
- Inchangés : couleurs, axe à zéro, polarité, mise en avant, tailles de texte.

### 6. Gabarits dans chaque style

- Les douze gabarits existent dans les six styles, annexe et logo compris.
- Invariants de la spec diaporama § 4 maintenus dans chaque style : rôles, tailles minimales,
  titre, logo, numéro et pied au même endroit sur toutes les preuves, aucune animation, contraste
  d'au moins `minContrast` (4,5:1 AA par défaut, 7:1 AAA en `lisible`) de chaque texte contre le
  fond réellement peint derrière lui (colonne teintée et aplats compris).
- Un texte long ne déborde jamais : la compilation classe chaque diapositive en trois densités
  selon la longueur de ses textes (`data-kc-density="1|2|3"`) et le style réduit le corps par
  paliers, sans passer sous les minima.
- Comparaison : côte à côte en `editorial` et `projection`, l'une sous l'autre en
  `institutionnel` (mêmes catégories alignées).

Règles cognitives touchées : WCAG AA (contrastes sur aplat et colonne), cohérence (un seul
style par diaporama), redondance (titre d'axe retiré, Mayer), contiguïté (colonne de lecture).
Y=0, polarité et N ≤ 7 : inchangés.

## Notes d'implémentation

Telles que codées (`deck-style.js`) :

- Police des graphiques : le diaporama n'écrit aucune variable `--chart-*`. Il remplace la police
  du thème retenu (`fontFamily`, `fontMono`) par celle du style, à la compilation (`tokensFor`) et
  dans la page avant le premier graphique (`browserScript`), et vide l'adresse de police du thème.
- Un graphique dessiné avant le chargement d'une police garde les mesures de la police de repli :
  la page attend les polices intégrées (2 secondes au plus) avant de dessiner (`ready` de
  `assemblePage`). Sans `ready`, la page d'un graphique seul reste identique à l'octet près.
- Les réglages du § 5 passent par le greffon Chart.js `kcDeckNoAnimation` (`beforeInit`).
- `fonts.files` sans `weight` : la police sert à toutes les graisses (`font-weight: 1 1000`), sans
  faux gras. Un `weight` hors de 1 à 1000 est une erreur `BRAND_SCHEMA`.
- `DECK_STYLE_THEME_MISMATCH` ne vise que le `style` de `deck.json`. Celui de la marque est jugé
  par `BRAND_STYLE` : un seul message par cause.
- Une carte KPI est dessinée en HTML, sans canvas : dans les tests de zone, sa boîte (`.kpi-card`)
  compte comme son graphique.
- Le numéro « n / N » a une boîte de largeur fixe, alignée à droite : « 4 / 12 » et « 11 / 12 »
  restent au même endroit.
- `institutionnel` : dans la colonne de lecture, seuls les mots de 12 lettres et plus sont coupés
  (« internationalisation », jamais « de-puis »).
- Preuve : captures dans `docs/rapports/diaporama-styles/captures/` (démo « Bilan commercial
  2026 », une planche par style).

## Hors périmètre

- Variante sombre des styles clairs, variante claire des styles sombres.
- Style écrit par l'utilisateur.
- Aperçu des styles pour choisir (`brand preview`, spec `diaporama-marque-skill.md`).
- Export PowerPoint des styles (spec `diaporama-pptx.md`).

## Critères d'acceptation

- [x] Test : priorité `deck.json`, `marque.json`, défaut clair et défaut sombre ; `style` écrit
      dans `deck-resolu.json`, `--json` et la première ligne → `test/deck-tests.js`
- [x] Test : `DECK_STYLE_UNKNOWN`, `DECK_STYLE_THEME_MISMATCH`, `BRAND_STYLE` (les deux cas),
      `BRAND_FONT_MISSING`, `BRAND_FONT_FORMAT`, `BRAND_FONT_HEAVY` → `test/deck-tests.js`
- [x] Test : chaque `style.json` est complet, ses fichiers de police existent, sont des WOFF2 et
      pèsent 300 ko au plus ; aucun `style.css` ne contient de couleur en dur → `test/deck-tests.js`
- [x] Test : la page contient les `@font-face` du style et aucune adresse de police distante ;
      pile de polices marque puis style → `test/deck-tests.js`
- [x] Test : `describe-deck` cite les trois styles, en moins de 80 lignes → `test/deck-tests.js`
- [x] Test Chrome, rejoué dans les trois styles : invariants du § 6, fixture `long` sans
      débordement, graphiques dans leur zone, aucune requête réseau, police réellement chargée
      (`document.fonts.check`) → `test/deck-tests-chrome.js`
- [x] Test Chrome : axe de valeur à la française, titre d'axe masqué avec sous-titre et gardé
      pour un nuage de points, police du style dans les graduations → `test/deck-tests-chrome.js`
- [x] Test Chrome : avec marque, aplat en `colors.primary` et texte d'aplat à 4,5:1 ; sans
      marque, accent égal à la mise en avant du thème → `test/deck-tests-chrome.js`
- [x] Rendu réel : `kit-charts check` passe sur la démo compilée dans chaque style
- [x] Navigateur (`agent-browser`) : démo ouverte dans chaque style, console sans erreur,
      captures de la couverture, d'une preuve, de la comparaison et de la conclusion
- [x] Bench de tokens : `test/deck-benchmark.js --assert` passe (seuil relu si `describe-deck`
      s'allonge)
- [x] `npm run check` et `npm test` passent
