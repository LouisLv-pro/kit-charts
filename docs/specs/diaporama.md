# Spec : Diaporama (phase 1, le cœur)

Statut : validée. Date : 2026-11-06. Relue par trois critiques indépendantes (testabilité,
cohérence avec le code, manques) avant les tests.

Feuille de route : phase 1 (cette spec), puis `diaporama-marque-skill.md`, `diaporama-edition.md`,
`diaporama-pptx.md`, `diaporama-complements.md`. Décisions : 0003 à 0006.

Amendée le 2026-11-10 par `diaporama-styles.md` (décision 0007) : l'apparence, les polices, les
variables de couleur des diapositives et la place des graphiques viennent du style choisi. Les
passages concernés (§ 3 zones, § 7 polices et variables, § 8 hors ligne) y renvoient.

## Objectif

Un agent écrit une demande courte (`deck.json`) qui cite des analyses déjà calculées, lance
`kit-charts deck deck.json`, et obtient en un appel un diaporama HTML 16:9 complet : graphiques
choisis et audités, gabarits prouvés, structure ajoutée, enchaînement vérifié. Le modèle n'écrit
ni HTML, ni `formattedData`, ni mise en page.

Exemple : « Bilan commercial 2026 », 2 sections, 6 analyses dans `analyses/`. L'agent écrit
30 lignes de `deck.json`. Le CLI produit 11 diapositives et 6 graphiques (composition au § 5).

## Vocabulaire

Défini dans `docs/glossary.md` : diaporama, diapositive, gabarit, marque, analyse, diapositive de
preuve, diapositive de structure, diapositive lourde, titre-constat, fil rouge, mesure.

## Comportement attendu

### 1. La demande `deck.json`

Champs du diaporama (`DECK_FIELDS`, exportés par `validate-deck.js`) :

| Champ                        | Obligatoire | Rôle                                                                                                                                 |
| ---------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `title`                      | oui         | titre de la couverture                                                                                                               |
| `subtitle`, `author`, `date` | non         | couverture ; `date` est une chaîne libre affichée telle quelle                                                                       |
| `data`                       | oui         | dossier d'analyses, ou fichier unique avec une colonne `analysis`                                                                    |
| `brand`                      | non         | chemin d'un `marque.json`. Absent : marque neutre (textes du thème, pas de logo)                                                     |
| `theme`                      | non         | thème cognitif des graphiques (un des 10). Absent : `colorbrewer-accessible`, ou `nord-cognitive-dark` si la marque a `isDark: true` |
| `sections`                   | oui         | liste de `{ title, slides: [...] }`                                                                                                  |
| `conclusion`                 | non         | 1 à 3 actions (chaînes). `[]` vaut absent                                                                                            |

Champs d'une diapositive de preuve (`SLIDE_FIELDS`) :

| Champ                                                | Obligatoire        | Rôle                                                                                                               |
| ---------------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------ |
| `analysis` ou `analyses`                             | oui, l'un des deux | id d'une analyse, ou tableau de 2 ids distincts (comparaison ou KPI+graphique), ou 3 à 4 cartes KPI (`rangee-kpi`) |
| `title`                                              | oui                | le titre-constat                                                                                                   |
| `subtitle`                                           | non                | unité, périmètre, période                                                                                          |
| `polarity`                                           | oui                | une des 4 polarités                                                                                                |
| `measure`                                            | non                | la mesure (« CA »). Seule une `measure` écrite déclenche les règles de mesure                                      |
| `comment`                                            | non                | texte à côté du graphique                                                                                          |
| `notes`                                              | non                | notes de l'orateur                                                                                                 |
| `key`                                                | non                | `true` : le titre entre dans le fil rouge (résumé et conclusion)                                                   |
| `appendix`                                           | non                | `true` : la diapositive part en annexe                                                                             |
| `gabarit`                                            | non                | id d'un gabarit imposé                                                                                             |
| `labels`                                             | non                | `false` : retire les étiquettes de valeur (comme `--no-labels`)                                                    |
| `captions`                                           | non                | comparaison : légende courte de chaque graphique (défaut : l'id de l'analyse)                                      |
| `intent`, `template`, `focus`, `columns`, `footnote` | non                | mêmes sens que les options de `make` (`columns` : `{ label, value, series, x, y, r }`)                             |

En comparaison, `polarity`, `intent`, `template`, `focus` et `columns` acceptent une valeur
(appliquée aux deux) ou un tableau de 2 valeurs (dans l'ordre de `analyses`).

`comment`, `notes` et les actions sont du texte brut : sauts de ligne gardés
(`white-space: pre-line`), aucun Markdown ni HTML interprété.

Chemins : `data` et `brand` sont relatifs au dossier de `deck.json` ; `~/` désigne le dossier
personnel ; les chemins absolus sont acceptés.

### 2. Résolution des analyses

- `data` est un dossier : chaque fichier `.csv`, `.tsv` ou `.json` du premier niveau est une
  analyse, id = nom sans extension. Fichiers cachés ignorés. Deux fichiers de même id :
  `DECK_ANALYSIS_DUPLICATE`.
- `data` est un fichier : il doit avoir une colonne `analysis`. Les lignes d'une analyse sont
  celles qui portent son id ; la colonne `analysis` est retirée, puis toute colonne vide sur ces
  lignes. Une cellule est vide si elle ne contient que des espaces, ou `null` en JSON.
  Exemple : `analysis,ville,ca,mois,churn` ; l'analyse `ventes-ville` garde `ville,ca`. Les lignes
  ainsi filtrées repassent par `parseTable` (tableau d'objets) : la détection des colonnes
  numériques se fait sur l'analyse seule, comme pour un fichier.
- JSON en lignes : un tableau d'objets. Un `.json` qui contient un **objet** est un
  `formattedData` prêt à l'emploi (cas des cartes KPI : `value`, `unit`, `delta`…).
- KPI en fichier unique : une analyse d'une seule ligne, avec `intent: "kpi"` ou un `template` de
  la famille `00-kpi-card`, devient l'objet `formattedData` de ses colonnes.
- Le CLI ne calcule rien : pas de somme, pas de filtre au-delà de l'id.
- Une analyse peut servir plusieurs fois (corps et annexe, par exemple).
- Analyse fournie mais jamais citée : une ligne `note :`.

### 3. Graphique de chaque diapositive de preuve

- `make-chart.js` est découpé : une fonction pure `buildSpec(opts)` renvoie
  `{ spec, choice, mapping, focusSource }` sans rien écrire ni lancer Chrome (chargement, choix du
  template, conversion des colonnes, ordre des libellés ordonnés, mise en avant, textes des cartes
  KPI). `make` appelle `buildSpec` puis écrit ; `deck` appelle `buildSpec` pour chaque analyse.
- Chaque analyse passe donc par le chemin de `make` : choix du template par le recommandeur,
  conversion des colonnes, mise en avant déduite du titre, audit. Pour une diapositive à un
  graphique, la spec produite a les mêmes `targetTemplateId`, `formattedData`,
  `colorStrategy.metricPolarity`, `cognitiveFeatures.focus`, `layout.title`, `layout.subtitle` et
  `layout.footnote` qu'un `make` avec les mêmes options (`layout.height` est fixé par le gabarit).
- Une erreur bloquante d'un graphique bloque le diaporama (exit 1, rien n'est écrit) ; le message
  cite la règle et la diapositive.
- Un seul thème cognitif pour tout le diaporama.
- Le titre-constat est écrit une fois, dans la diapositive. L'en-tête propre du graphique
  (`.kit-charts-header`) est masqué par le CSS du diaporama (pas de redondance) ; la spec reste
  celle de `make`. Le sous-titre de la diapositive porte l'unité.
- Les correctifs repris de l'audit d'un graphique sont traduits en champs de `deck.json` :
  `--template X` devient `"template": "X"`, `--focus aucun` devient `"focus": "aucun"`,
  `--no-labels` devient `"labels": false`.
- Les templates sont dimensionnés pour une carte web d'environ 900 px. Les zones graphiques d'une
  diapositive sont donc dessinées à demi-taille puis agrandies ×2 (`transform: scale(2)`) : les
  templates gardent leurs tailles natives (graduations de 11 px, 22 px projetés). La taille
  effective des graduations, étiquettes, légendes et titres d'axe vaut au moins le plancher du
  style à 1920×1080 (`chart.minFontPx` : 24 px, 28 px en `projection`, décision 0010). La place et la taille
  de chaque zone viennent du style (`style.json`, spec `diaporama-styles.md` § 1).
- `deck` fixe `layout.containerId` et `layout.canvasId` à partir du numéro de diapositive (HTML
  identique d'une compilation à l'autre). Le moteur du diaporama retrouve les graphiques par
  `Chart.getChart(canvas)`, jamais par `window['chart_…']`.

### 4. Gabarits

Douze gabarits dans `gabarits/<id>/` (5 de structure et 7 de preuve) : `gabarit.js` (module UMD, `render(slide, ctx)` renvoie le
HTML intérieur de la diapositive ; `ctx.esc` échappe le texte) et `gabarit.json` :

```json
{
  "id": "graphique-commentaire",
  "name": "Constat, graphique et commentaire",
  "charts": 1,
  "comment": "requis",
  "families": [],
  "usage": "Un graphique qui demande une lecture guidée",
  "sources": ["Mayer, contiguïté spatiale"],
  "fondement": "fort"
}
```

`charts` : 0 (structure), 1, 2 ou plage `[2, 4]` (`rangee-kpi`). `comment` : `requis`, `permis` ou `interdit`. `families` :
familles de templates acceptées (vide = toutes). `fondement` : `fort`, `modéré` ou `convention`.

| id                      | Contenu                                                 | charts   | comment  | families             | Fondement                                                       |
| ----------------------- | ------------------------------------------------------- | -------- | -------- | -------------------- | --------------------------------------------------------------- |
| `couverture`            | titre, sous-titre, auteur, date, logo                   | 0        | interdit |                      | convention                                                      |
| `resume`                | 1 à 3 titres du fil rouge                               | 0        | interdit |                      | primauté, mémoire de travail (Cowan)                            |
| `sommaire`              | titres des sections non vides                           | 0        | interdit |                      | signalement (Mayer), organisateur préalable                     |
| `intercalaire`          | titre de section, « Partie 2 sur 3 » ou « Annexe »      | 0        | interdit |                      | segmentation, signalement (Mayer)                               |
| `graphique`             | titre-constat + un graphique pleine largeur             | 1        | interdit |                      | assertion-preuve (Alley)                                        |
| `graphique-commentaire` | titre-constat + graphique + commentaire à droite        | 1        | requis   |                      | contiguïté spatiale (Mayer)                                     |
| `comparaison`           | titre-constat + 2 graphiques côte à côte                | 2        | permis   | 01 à 05, ou 00 et 00 | compatibilité (Kosslyn), petits multiples (Tufte)               |
| `chiffre-cle`           | titre-constat + carte KPI en grand, commentaire dessous | 1        | permis   | 00                   | saillance (Kosslyn)                                             |
| `rangee-kpi`            | titre-constat + 2 à 4 cartes KPI en rangée, commentaire | `[2, 4]` | permis   | 00                   | mémoire de travail 4±1 (Cowan), proximité (Gestalt), Sweller    |
| `kpi-graphique`         | titre-constat + 1 KPI héros + 1 graphique explicatif    | 2        | permis   | 00 + 01 à 06         | pyramide de Minto, double codage (Paivio), contiguïté (Mayer)   |
| `tableau`               | titre-constat + 1 tableau natif 1× (≥ 24 px, sans zoom) | 1        | permis   | 09                   | adéquation cognitive (Vessey 1991), typographie tabulaire (Few) |
| `conclusion`            | « À retenir » puis actions                              | 0        | interdit |                      | récence                                                         |

Choix du gabarit d'une preuve, la première règle qui s'applique gagne :

1. `gabarit` imposé, s'il est compatible.
2. `analyses` de 3 ou 4 cartes `00-kpi-card` → `rangee-kpi` (également activable pour 2 KPI via `gabarit: "rangee-kpi"`).
3. `analyses` mixtes (1 `00-kpi-card` + 1 famille `01` à `06`, quel que soit l'ordre) → `kpi-graphique` (le KPI est placé en slot 1).
4. `analyses` à 2 ids compatibles → `comparaison`.
5. 1 analyse `00-kpi-card` → `chiffre-cle`.
6. 1 analyse `09-tableaux-dataviz` → `tableau` (rendu natif 1× sans `scale(2)`).
7. `comment` présent → `graphique-commentaire`.
8. sinon → `graphique`.

Incompatibilité d'un `gabarit` imposé (`DECK_GABARIT_MISMATCH`) : nombre d'analyses différent de
`charts`, commentaire présent sur un gabarit `interdit` ou absent sur un `requis`, famille hors
`families`, gabarit de structure imposé sur une preuve. Id inconnu : `DECK_GABARIT_UNKNOWN`.

`chiffre-cle` : la carte reçoit `measure` comme titre (« CA 2026 »), jamais le titre-constat.

`comparaison` :

- Le template retenu pour la première analyse est imposé à la seconde (même forme pour comparer,
  Kosslyn). Les deux graphiques sont des familles `01` à `05`, ou deux cartes KPI. Sinon, ou si
  la seconde analyse ne se lit pas avec ce template : `DECK_COMPARISON_INCOMPATIBLE`, qui cite
  les deux templates et propose deux diapositives.
- Chaque graphique porte sa légende (`captions`, sinon l'id de l'analyse) au-dessus de lui.
- Échelle commune si même `measure`, même template et template d'encodage par longueur
  (`LENGTH_ENCODED_TEMPLATES`) : la spec de chaque graphique reçoit
  `cognitiveFeatures.valueAxis: { max }`, le plus grand maximum des deux (total de pile pour un
  empilé). Le minimum reste 0 (Y=0). Le compilateur impose ce maximum à l'axe de valeur après
  création du graphique (`chart.options.scales.<axe>.max`, puis `update`), sans changer les
  templates ni leurs snapshots. Champ documenté dans `spec-contract.md`. Sinon, pas d'échelle
  commune, et une ligne `note :` le dit.

Invariants de tous les gabarits (décision 0004) :

- Les textes sont marqués par rôle : `data-kc-role="title|text|note|number|footer"`.
- Titre, logo, numéro et pied de page au même endroit sur toutes les preuves (à 1 px près).
- Tailles minimales à 1920×1080 : `title` 44 px, `text` 24 px, `note`, `number` et `footer` 18 px.
- Aucune animation ni transition (`animation-name: none`, `transition-duration: 0s`, Chart.js
  `animation: false`). Aucune image hors logo et graphiques.
- Contraste d'au moins 4,5:1 pour chaque texte marqué, contre le fond de sa diapositive.

### 5. Structure ajoutée par le CLI, ordre et numéro

Une section est **non vide** si elle a au moins une preuve sans `appendix`.

Ordre final, sans exception :

1. `couverture`.
2. `resume` : les 3 premiers titres `key` du corps (hors annexe), s'il y en a.
3. `sommaire` : si au moins 3 sections non vides. L'annexe n'y figure pas.
4. Pour chaque section non vide, dans l'ordre de `deck.json` : `intercalaire` (si au moins 2
   sections non vides), puis ses preuves sans `appendix`, dans l'ordre de l'auteur.
5. `conclusion` : « À retenir » (les mêmes 3 titres `key` que le résumé), puis les actions de
   `conclusion`. `key` seules : « À retenir » seul. Actions seules : actions seules. Ni l'un ni
   l'autre : pas de conclusion, avertissement `DECK_NO_CONCLUSION`.
6. `intercalaire` « Annexe », dès qu'une preuve a `appendix: true`, quel que soit le nombre de
   sections. L'annexe ne compte ni comme section ni comme partie.
7. Les preuves `appendix`, dans leur ordre d'apparition dans `deck.json`.

Numéro unique : la position dans l'ordre final, structure comprise, de 1 à N. Le même dans
l'adresse (`#n`), l'`aria-label`, le pied « n / N », la sortie texte, `--json` (`slides[].n`) et
chaque message de règle. Il est calculé sur le plan complet avant tout contrôle. La couverture
compte mais n'affiche pas son numéro. « Partie k sur K » compte les sections non vides. Avec une
seule section, son titre apparaît dans la liste de gauche et en pied de page des preuves.

Une ligne `note :` par type d'ajout, avec le nombre (`note : 2 intercalaires ajoutés`). La
couverture n'a pas de note. Sans `key` : `note : résumé non ajouté : aucune diapositive key`.

La fusion de diapositives n'est jamais faite en silence : elle est suggérée (décision 0005).

Composition de la fixture complète `test/fixtures/deck/complet/` : 1 couverture, 2 resume,
3 intercalaire (Partie 1), 4 graphique, 5 graphique-commentaire, 6 intercalaire (Partie 2),
7 comparaison, 8 chiffre-cle, 9 conclusion, 10 intercalaire (Annexe), 11 graphique (annexe).
6 analyses, 6 graphiques.

### 6. Règles du diaporama (`validate-deck.js`)

Toutes les règles sont listées dans `RULES` (`[{ ruleId, severity }]`), exporté par
`validate-deck.js` ; `describe-deck` lit cette source.

| ruleId                         | Gravité                                                       | Règle                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------ | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DECK_SCHEMA`                  | erreur                                                        | champ obligatoire absent, vide ou fait d'espaces (`title`, `data`, `sections`, `slides`, titre de section, titre et `polarity` d'une preuve) ; mauvais type ; polarité hors des 4 ; `analysis` et `analyses` ensemble ; `analyses` qui n'est pas 2 à 4 ids distincts ; aucune preuve hors annexe ; action vide ; `theme` inconnu (liste des 10) ; police de marque hors `^[A-Za-z0-9 '-]{1,64}$`. Le message donne le chemin JSON (`sections[1].slides[0].title`) |
| `DECK_UNKNOWN_FIELD`           | avertissement                                                 | champ inconnu (diaporama, section, diapositive), avec le champ connu le plus proche                                                                                                                                                                                                                                                                                                                                                                               |
| `DECK_DATA_MISSING`            | erreur                                                        | `data` introuvable, ou dossier sans fichier lisible                                                                                                                                                                                                                                                                                                                                                                                                               |
| `DECK_DATA_NO_ANALYSIS_COLUMN` | erreur                                                        | fichier unique sans colonne `analysis`                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `DECK_ANALYSIS_UNKNOWN`        | erreur                                                        | id absent ; le message liste les ids disponibles                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `DECK_ANALYSIS_EMPTY`          | erreur                                                        | analyse sans ligne (en-tête seul), ou `.json` illisible, avec la raison                                                                                                                                                                                                                                                                                                                                                                                           |
| `DECK_ANALYSIS_DUPLICATE`      | erreur                                                        | deux fichiers de même id dans le dossier                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `DECK_ANALYSIS_REPEATED`       | avertissement                                                 | même analyse, même template et même polarité sur deux preuves du corps                                                                                                                                                                                                                                                                                                                                                                                            |
| `DECK_MAX_CHARTS`              | erreur                                                        | plus de 2 analyses non-KPI sur une diapositive, ou plus de 4 cartes KPI (`rangee-kpi`)                                                                                                                                                                                                                                                                                                                                                                            |
| `DECK_GABARIT_UNKNOWN`         | erreur                                                        | gabarit imposé inconnu ; le message liste les ids                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `DECK_GABARIT_MISMATCH`        | erreur                                                        | gabarit imposé incompatible (§ 4)                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `DECK_COMPARISON_INCOMPATIBLE` | erreur                                                        | comparaison de deux templates incompatibles (§ 4)                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `DECK_THEME_BRAND_MISMATCH`    | erreur                                                        | `theme` clair avec une marque `isDark: true`, ou l'inverse (`isDark` des thèmes dans `theme-tokens.js`). Sans marque : jamais                                                                                                                                                                                                                                                                                                                                     |
| `DECK_CONCLUSION_LIMIT`        | erreur                                                        | plus de 3 actions                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `DECK_TITLE_TOO_LONG`          | avertissement au-delà de 90 caractères, erreur au-delà de 140 | titre de preuve                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `DECK_COMMENT_TOO_LONG`        | avertissement au-delà de 30 mots, erreur au-delà de 60        | mots = `comment.trim().split(/\s+/).length`                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `DECK_ACTION_TOO_LONG`         | avertissement                                                 | action de plus de 15 mots                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `DECK_KEY_LIMIT`               | avertissement                                                 | plus de 3 diapositives `key` dans le corps                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `DECK_KEY_IN_APPENDIX`         | avertissement                                                 | `key` sur une preuve en annexe (ignorée)                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `DECK_NO_CONCLUSION`           | avertissement                                                 | ni `key` ni `conclusion`                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `DECK_SECTION_EMPTY`           | avertissement                                                 | section sans preuve hors annexe (ni intercalaire ni entrée de sommaire)                                                                                                                                                                                                                                                                                                                                                                                           |
| `DECK_SECTION_TOO_LONG`        | avertissement                                                 | plus de 5 preuves hors annexe dans une section                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `DECK_DENSE_STREAK`            | avertissement                                                 | plus de 2 diapositives lourdes voisines                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `DECK_SAME_MEASURE_SEQUENCE`   | avertissement                                                 | deux preuves voisines, même section, même `measure` écrite, un graphique chacune (et pas déjà `DECK_ANALYSIS_REPEATED`) : suggère une diapositive `analyses: [a, b]`                                                                                                                                                                                                                                                                                              |
| `DECK_MEASURE_INCONSISTENT`    | avertissement                                                 | même `measure` écrite avec deux templates ou deux polarités différents (annexe comprise)                                                                                                                                                                                                                                                                                                                                                                          |

Précisions :

- Une diapositive est **lourde** si : gabarit `comparaison` ; ou gabarit `tableau` (famille `09`) ; ou un graphique (y compris dans `kpi-graphique`) avec plus de 7
  catégories (`formattedData.labels.length`) ou plus de 3 séries
  (`formattedData.datasets.length`) ; ou un template des familles `06` à `09` (lues dans
  `registry.json`). `rangee-kpi` (≤ 4 chunks de Cowan) et `kpi-graphique` avec un graphique léger ne sont pas lourdes. Seuils exportés : `DENSE_LIMITS = { categories: 7, series: 3, streak: 2 }`.
- `DECK_DENSE_STREAK` se calcule sur l'ordre final ; toute diapositive non lourde ou de
  structure remet le compte à zéro. Le message cite la première et la dernière diapositive de la
  suite, le seuil franchi et le mot « convention ». Si deux diapositives voisines de la suite sont
  fusionnables, le correctif commence par la fusion prête à copier
  (`docs/specs/diaporama-suite-lourde.md`).
- `measure` est comparée après `trim`, minuscules et retrait des accents.
- Format d'un message : `<gravité> <ruleId> (section « <titre> », diapositive <n> : « <titre> ») :
<constat>. Correctif : <action>.` Une règle de niveau diaporama cite le champ (`conclusion`,
  `theme`, `brand`) à la place de la diapositive.

### 7. La marque saisie à la main

`marque.json` (chemins relatifs au fichier) :

```json
{
  "name": "Acme",
  "isDark": false,
  "colors": {
    "primary": "#0B3D91",
    "accent": "#F2A900",
    "text": "#1A1A1A",
    "background": "#FFFFFF"
  },
  "fonts": { "heading": "Montserrat", "body": "Inter" },
  "logo": { "light": "logo.svg", "dark": "logo-blanc.svg" },
  "footer": "Confidentiel"
}
```

- Preuves : fond du thème des graphiques (décision 0003) ; titre en `colors.primary` si son
  contraste sur ce fond atteint 4,5:1, sinon `colors.text`.
- Preuves : texte courant en `textPrimary` du thème, pied de page et numéro en `textMuted`.
  `colors.accent` ne sert jamais pour du texte.
- Structure (couverture, résumé, sommaire, intercalaires, conclusion) : fond `colors.background`.
- Polices jamais téléchargées : `font-family: "<marque>", "<police du style>", <repli>`. Les
  polices du style sont intégrées à la page, celles de la marque aussi si `fonts.files` les
  fournit (spec `diaporama-styles.md` § 4).
- La marque ne touche jamais les graphiques : les gabarits et les styles n'emploient que des
  variables `--ds-*` (spec `diaporama-styles.md` § 3) et n'écrivent ni variable `--chart-*` ou
  `--kc-*`, ni attribut `data-theme`. Une marque aux couleurs extrêmes ne change pas la config
  Chart.js émise.
- `style` (facultatif) : le style de diaporama choisi à l'initialisation (spec
  `diaporama-styles.md` § 2).
- Logo intégré en `<img src="data:image/svg+xml;base64,…">` ou `data:image/png;base64,…`,
  jamais en SVG en ligne ni en URL distante. Le SVG est aussi nettoyé (`<script>`, `<svg:script>`,
  attributs `on*` quelle que soit la casse, `javascript:` dans `href` et `xlink:href`,
  `<foreignObject>`). Le format est lu aux octets (signature PNG, racine `<svg`), pas à
  l'extension.

`kit-charts brand check <marque.json> [--theme X]` contrôle la marque seule. Thème associé :
`--theme`, sinon `nord-cognitive-dark` si `isDark`, sinon `colorbrewer-accessible`.

| ruleId                 | Gravité       | Règle                                                                                                                     |
| ---------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `BRAND_SCHEMA`         | erreur        | `name`, `colors.primary`, `colors.text` ou `colors.background` absent, couleur non `#RRGGBB`, police hors du motif du § 6 |
| `BRAND_CONTRAST`       | erreur        | `text` sur `background` sous 4,5:1. Le message propose après « Correctif » une variante `#RRGGBB` qui passe               |
| `BRAND_LOGO_MISSING`   | erreur        | fichier introuvable, ou logo en `http(s)://`                                                                              |
| `BRAND_LOGO_FORMAT`    | erreur        | contenu ni SVG ni PNG                                                                                                     |
| `BRAND_LOGO_SMALL`     | avertissement | PNG de moins de 400 px de large                                                                                           |
| `BRAND_SVG_UNSAFE`     | avertissement | SVG qui contenait un des motifs nettoyés                                                                                  |
| `BRAND_SEMANTIC_CLASH` | avertissement | `primary` ou `accent` à ΔE76 (CIELAB D65) inférieur à 20 du `semantic.positive` ou `semantic.negative` du thème associé   |

La fonction ΔE76 est exportée et testée sur des valeurs de référence. `deck` applique les mêmes
contrôles : une erreur de marque bloque le diaporama. Les règles `BRAND_*` sont dans `RULES`.

### 8. La page produite

- Un seul fichier `index.html` autonome. `--offline` intègre les bibliothèques. Les polices du
  style sont intégrées dans tous les cas (aucune requête de police).
- **Vue normale** : liste des diapositives à gauche (`<ol>` de `<button>`, numéro et titre),
  diapositive courante au centre, notes de l'orateur dessous (si présentes). La liste peut
  défiler dans son propre conteneur ; la page, jamais (`scrollWidth ≤ innerWidth`,
  `scrollHeight ≤ innerHeight`), et la diapositive courante est entièrement visible.
- **Diapositive courante** : `aria-current="true"` sur sa section et sur son bouton (un seul de
  chaque). Les autres sont en `visibility: hidden`, position absolue : mises en page et dessinées,
  hors de l'arbre d'accessibilité. Aucune en `display: none`.
- **Navigation** : flèche droite, Espace, Page suivante : suivante. Flèche gauche, Page
  précédente : précédente. Début, Fin. Flèches haut et bas dans la liste. Les raccourcis ne
  s'appliquent pas avec Ctrl, Cmd ou Alt enfoncé, ni quand le focus est sur un bouton ou un lien
  (leur action native prime). L'adresse suit (`#3`) ; ouvrir avec `#3` affiche la troisième ; une
  adresse hors bornes ou non numérique (`#0`, `#99`, `#abc`) affiche la première et réécrit
  `#1`, sans erreur. Chaque changement est annoncé dans une zone `aria-live="polite"`
  (« Diapositive 4 sur 11 : <titre> »).
- **Mode présentation** : état `body[data-kc-mode="presentation"]` (sinon `normal`). Entrée par le
  bouton « Présenter » (`<button type="button" aria-keyshortcuts="F">`, atteint par Tab, activé
  par Entrée et Espace) ou la touche F. Il demande le plein écran (`requestFullscreen`) ; si le
  navigateur refuse, le mode s'affiche dans la fenêtre, sans erreur dans la console. Une
  diapositive à la fois, fond noir autour, clic pour avancer. Sortie par `fullscreenchange`
  (Échap géré par le navigateur) ou par Échap quand le plein écran a été refusé. En entrant, le
  focus passe sur la section courante (`tabindex="-1"`) ; à la sortie, il revient sur le bouton.
- **Échelle** : la diapositive est dessinée en 1920×1080 puis mise à l'échelle
  (`transform: scale`) pour tenir dans la zone. À chaque changement de taille (redimensionnement,
  plein écran) et de diapositive, l'échelle est recalculée, et le `devicePixelRatio` des
  graphiques de la diapositive courante et de ses deux voisines vaut échelle effective ×
  `window.devicePixelRatio` (au moins `window.devicePixelRatio`) ; les autres gardent
  `window.devicePixelRatio`. Pas de flou en plein écran sur un écran 4K.
- **Rendu réel** : un seul `data-kc-page` dans la page, sur la racine du diaporama, égal au
  nombre total de graphiques. Chaque graphique porte son `data-kc-render`. Chaque canvas a une
  largeur et une hauteur non nulles après chargement. `kit-charts check` fonctionne sans
  changement.
- **Accessibilité** : chaque diapositive est une `section` avec
  `aria-label="Diapositive 3 sur 11 : <titre>"` (la couverture : son titre). Contour de focus
  visible, contraste d'au moins 3:1.

### 9. Sécurité

- Tout texte venu de `deck.json` ou `marque.json` passe par `escapeHtml` (de `compile-chart.js`)
  avant d'entrer dans le HTML, attributs compris. Un gabarit n'écrit jamais un texte brut.
- Tout JSON injecté dans un `<script>` est sérialisé avec `<` échappé en `<` et U+2028,
  U+2029 échappés, comme `compile-chart.js`.
- `gabarit`, `theme` et `template` sont comparés à la liste connue (12 gabarits, 10 thèmes,
  registre) avant toute lecture de fichier : jamais de chemin construit depuis la demande.

### 10. Les commandes

```bash
kit-charts deck deck.json [-o output/<slug>] [--offline] [--no-check] [--force] [--json]
kit-charts describe-deck [--json]   # contrat de deck.json, gabarits, règles, en bref
kit-charts brand check marque.json [--theme X] [--json]
```

Sortie de `deck` (compacte, comme `make`) :

```
diaporama : output/bilan-commercial-2026/index.html (11 diapositives, 6 graphiques)
   1 couverture
   2 resume                 2 titres
   4 graphique              bar-chart-vertical     ventes-ville   Lille mène les ventes 2026
   5 graphique-commentaire  line-chart             ca-mensuel     audit : MISSING_UNIT
  ...
note : 3 intercalaires ajoutés
avertissement DECK_DENSE_STREAK (section « Clients », diapositive 7 : « … ») : … Correctif : …
fil rouge : Lille mène les ventes 2026 > Le CA progresse de 18 % sur l'année
rendu : ok (6/6 graphiques)
```

- Les avertissements d'audit d'un graphique tiennent sur la ligne de sa diapositive, en ruleIds
  seulement. Le détail va dans `deck-resolu.json` et `--json`.
- `fil rouge :` : les titres `key` du corps ; sans `key`, les titres des preuves du corps (5 au
  plus, puis « … »), séparés par « > ».
- Slug : `slugify(title)` de `make-chart.js` (exporté), défaut `diaporama`. `-o` est relatif au
  dossier courant ; s'il finit par `.html`, son dossier est pris.
- Dossier de sortie existant qui contient un `deck.json` : les trois fichiers sont remplacés, les
  autres gardés. Dossier existant sans `deck.json` : exit 2, sauf `--force`.
- Écriture atomique : dossier temporaire voisin, puis renommage. Jamais de dossier partiel.
- Fichiers écrits : `index.html`, `deck.json` (copie octet par octet de la demande) et
  `deck-resolu.json` :
  `{ version: 1, source: { deck, data, brand } (chemins absolus), theme, slides: [{ n, gabarit,
section, analyses, templates, specs, title }] }`.
- Codes de sortie :
  - 0 : conforme (avertissements permis), rendu ok, ignoré (`--no-check`) ou non vérifié (Chrome qui ne démarre pas, par exemple dans un bac à
    sable : `rendu : non vérifié (Chrome n'a pas pu démarrer (code N))` ; Chrome
    introuvable : `rendu : non vérifié (Chrome introuvable, CHROME_PATH)`).
  - 1 : erreur bloquante (diaporama, marque, graphique, chemin cité introuvable) : rien n'est
    écrit et un dossier existant reste intact. Ou rendu réel en échec : rien n'est déplacé vers
    la sortie ; la page fautive reste dans le dossier temporaire cité par le message, et la ligne
    `rendu` cite la diapositive fautive.
  - 2 : usage (`deck.json` absent ou JSON illisible, option inconnue, dossier occupé).
- `--json` : stdout ne contient que le JSON
  `{ valid, outputPath, slides: [{ n, gabarit, templates, title }], notes, errors, warnings,
render }` ; `render` vaut `{ status: "skipped" }` avec `--no-check`.
- `describe-deck` cite chaque champ de `DECK_FIELDS` et `SLIDE_FIELDS`, chaque gabarit de
  `gabarits/*/gabarit.json` et chaque entrée de `RULES`, en moins de 80 lignes.

### 11. Le skill et l'agent

- `SKILL.md` gagne une section « Diaporama » de moins de 40 lignes : quand l'utiliser, la
  commande, un exemple de `deck.json`, lire les avertissements et corriger, renvoi vers
  `kit-charts describe-deck`.
- `.agents/agents/dataviz.md` : une ligne pour la demande de présentation.

Règles cognitives touchées : Y=0 (échelle commune en comparaison), polarité (par diapositive),
WCAG AA (marque, textes, focus), N ≤ 7 (diapositive lourde), titre-constat (`TITLE_IS_TOPIC`
appliquée à chaque preuve).

## Notes d'implémentation (imposées par le code existant)

- `deck` n'utilise ni `compileChart` ni `compilePage` (limite de 6 graphiques, `spec.json`
  écrit à côté, media query de 760 px). `compile-chart.js` exporte `prepareChart`,
  `assemblePage` et `escapeHtml` ; `assemblePage` accepte une option `shell: 'diaporama'` qui
  remplace le CSS du `body` et du conteneur. `deck` appelle `prepareChart` par graphique,
  `assemblePage` une fois, et écrit lui-même.
- `deltaE76` est ajouté à `validate-chart.js` à côté de `getContrastRatio`, et exporté.
- `bin/kit-charts.js` route `brand` puis lit la sous-commande `check`.
- `kit-charts validate` sur une page de diaporama (`data-kc-deck`) renvoie vers
  `deck-resolu.json` au lieu d'auditer un seul graphique sur N.
- Les thèmes : `isDark` et les alias viennent de `themes/theme-tokens.js` (`THEME_NAMES`,
  `DEFAULT_THEME`), jamais recopiés.

## Hors périmètre

- Extraction de la marque depuis des ressources : `diaporama-marque-skill.md`.
- Édition du texte dans le HTML, export PDF : `diaporama-edition.md`.
- Export PowerPoint : `diaporama-pptx.md`.
- Gabarit `annexe` dédiée, miniatures visuelles, vue orateur, couleur
  constante d'une entité d'un graphique à l'autre, glossaire des KPI, `audience`, `duration`,
  `deck update`, galerie des gabarits : `diaporama-complements.md`.
- Pas d'agrégation de données par le CLI.

## Critères d'acceptation

Chaque critère nomme sa preuve. Une preuve doit pouvoir échouer (AGENTS.md, § Discipline).
Fixtures dans `test/fixtures/deck/` : `complet/` (composition du § 5), `csv-unique/`,
`sommaire/` (3 sections), `long/` (textes au maximum permis), `piege/` (tous les champs texte
valent `</script><img src=x onerror=alert(1)>`), marques claire, sombre et à SVG piégé (motifs
`<script>`, `ONLOAD`, `javascript:`, `<foreignObject>`, plus un `<path>` de dessin).

Tests Node (`test/deck-tests.js`, dans `npm test`) :

- [ ] § Résolution : la fixture `analysis,ville,ca,mois,churn` et le dossier équivalent donnent
      exactement le `formattedData` écrit en dur dans le test (lu dans `deck-resolu.json`) ;
      KPI en objet JSON et en ligne unique donnent le même objet
- [ ] § Erreurs : chaque erreur de résolution et `DECK_SCHEMA` (chemin JSON cité) sortent en 1 ;
      le dossier de sortie, pré-rempli d'un `index.html` témoin, est inchangé et sans nouveau
      fichier ; une preuve dont le graphique viole `PIE_DONUT_MAX_SLICES` sort en 1 et cite la
      règle et la diapositive ; `deck.json` absent → 2 ; option inconnue → 2
- [ ] § Parité avec make : les 9 cas de `test/token-benchmark.js` (CASES), en diapositive à un
      graphique, donnent les mêmes champs du § 3 que `make`
- [ ] § Gabarits : chaque règle de choix (ordre 1 à 5) et chaque cause de
      `DECK_GABARIT_MISMATCH`, `DECK_GABARIT_UNKNOWN`, `DECK_COMPARISON_INCOMPATIBLE` ;
      `chiffre-cle` avec commentaire : commentaire présent, carte titrée par `measure`
- [ ] § Échelle commune : deux analyses de même `measure` en barres, maxima 120 et 410 : les deux
      specs ont le même `cognitiveFeatures.valueAxis.max`, au moins 410 ; deux `measure`
      différentes : aucun `valueAxis`
- [ ] § Structure : `--json`.slides[].gabarit de la fixture `complet` égal à la liste du § 5 ;
      `sommaire` présent à 3 sections non vides, absent à 2 ; section vidée par l'annexe ;
      une seule section avec annexe ; aucune `key` ; `key` en annexe ; numéros identiques dans
      `--json`, `aria-label`, pied et messages
- [ ] § Enchaînement : chaque règle de `RULES` sur un cas qui la viole et un qui la respecte, aux
      seuils (30 mots, 3 actions, 3 `key`, 5 preuves, 2 lourdes : respect ; juste au-dessus :
      violation ; 3 lourdes coupées par un intercalaire : respect ; deux KPI sans `measure` :
      respect). Contre-preuve : l'ensemble des ruleIds produits par ces cas est égal à `RULES`
- [ ] § Thème : toutes les specs de `deck-resolu.json` ont le même `themeName` ; défauts et
      `DECK_THEME_BRAND_MISMATCH` sur les 4 combinaisons (sombre + colorbrewer : erreur ; sombre
      sans `theme` : ok ; claire + nord : erreur ; sans marque + nord : ok)
- [ ] § Marque : chaque règle `BRAND_*` ; le test décode la data URI du logo piégé : aucun des
      motifs, `<path` gardé ; aucun `src` ou `href` de logo en `http` ; la variante proposée par
      `BRAND_CONTRAST` passe 4,5:1 ; ΔE76 sur valeurs de référence ; primaire égal à
      `semantic.positive` → `BRAND_SEMANTIC_CLASH`, couleur éloignée → rien ; une marque aux
      couleurs extrêmes donne des specs de graphique identiques à la fixture sans marque
- [ ] § Sécurité : la fixture `piege` compile ; le HTML ne contient ni `<img src=x` ni
      `onerror=` hors texte échappé ; même nombre de balises `<script>` qu'une fixture saine
- [ ] § Commande : sortie en 0 ; `deck.json` écrit identique octet par octet ; `deck-resolu.json`
      a autant d'entrées que `--json`.slides, mêmes gabarits et templates ; `index.html` a
      autant de `section[aria-label]` que de diapositives ; sortie texte de moins de 40 lignes
      sur `complet` (dont au moins deux graphiques avec un avertissement d'audit) ;
      `JSON.parse(stdout)` a exactement les clés du § 10 ; ligne `fil rouge` attendue ; dossier
      occupé sans `deck.json` → 2, avec `--force` → 0
- [ ] § Contrat : `describe-deck` cite chaque élément de `DECK_FIELDS`, `SLIDE_FIELDS`,
      `gabarits/*/gabarit.json` et `RULES`
- [ ] § Rendu : le DOM de `complet` privé d'un `data-kc-render` donne
      `parseRenderStatus(...).status === 'error'`

Bench (dans `npm test`) :

- [ ] `test/deck-benchmark.js --assert` : référence figée dans
      `test/fixtures/benchmark/deck-reference.md` (lecture du SKILL.md, N × écriture du CSV et
      `make --no-check`, écriture d'une page à N graphiques, `compile`) contre le parcours deck
      (lecture du SKILL.md, `describe-deck`, écriture de `deck.json`, `deck --no-check`, plus un
      second appel après correction pour le cas lourd) ; sur chaque cas d'eval `deck-*`, le premier
      passage de deck coûte au moins 30 % de moins que la référence, le parcours complet
      (correction comprise) coûte moins, et chaque appel sort en 0.
      Amendé le 2026-11-07 : le critère initial (30 % sur le parcours complet) comparait un
      parcours deck avec un tour de correction à une référence sans correction, qui ne voit pas
      les problèmes d'enchaînement. Mesure au moment de l'amendement : 1er passage 31 à 47 %,
      parcours complet du cas lourd 12 %.

Chrome (`test/deck-tests-chrome.js`, `npm run test:deck`, modèle CDP de `test/narrow-tests.js`,
fixture compilée `--offline`, échec sur toute exception ou erreur console, sans Chrome : exit 2) :

- [ ] `kit-charts check` sur `complet` : tous les graphiques `ok` ; chaque canvas a une taille
      non nulle
- [ ] Flèche droite (`Input.dispatchKeyEvent`) : `aria-current` passe à la 2e, `location.hash`
      vaut `#2` ; `#3` ouvre la troisième ; `#0`, `#99`, `#abc` → `#1` ; Tab puis Entrée sur le
      4e bouton de la liste → `#4`
- [ ] Clic sur « Présenter » (`Input.dispatchMouseEvent`) → `data-kc-mode="presentation"` ; clic
      → `#2` ; `document.exitFullscreen()` ou Échap → `normal`
- [ ] À 1280×720 puis 3840×2160 sans recharger (`Emulation.setDeviceMetricsOverride`), en vue
      normale et en présentation : pas de défilement de page, diapositive courante entière ;
      `canvas.width ≥ largeur affichée × devicePixelRatio` ; idem à 1920×1080 avec
      `deviceScaleFactor: 2`
- [ ] Échelle commune : `Chart.getChart(canvas).scales.<axe>.max` identique sur les deux
      graphiques de la comparaison
- [ ] Gabarits : position du titre, du logo, du numéro et du pied identique à 1 px près sur
      toutes les preuves ; tailles calculées par rôle (44, 24, 18 px) ; taille effective des
      graduations des graphiques au moins le plancher du style (24 px, 28 px en `projection`,
      décision 0010) ; contraste de chaque rôle au moins 4,5:1 ;
      aucune animation ni transition
- [ ] Marque : primaire qui passe → titre de preuve en primaire ; primaire qui échoue → titre en
      `colors.text` ; fond de la couverture = `colors.background` ; aucune requête réseau de
      police ; fixture `long` : aucun texte ne déborde de son cadre (`scrollHeight ≤
clientHeight`)

Autres :

- [ ] `npm run test:cli` : le paquet installé lance `kit-charts deck` sur une fixture, exit 0
      (prouve que `gabarits/` est publié)
- [ ] Navigateur (`agent-browser`) : vue normale, navigation, mode présentation ; console sans
      erreur ; captures `output/<fixture>/verif-*.png`
- [ ] Eval : 3 cas `.agents/skills/kit-charts/evals/deck-*` (tags `[kit-charts, deck]`) : dossier
      simple, enchaînement lourd à corriger, CSV unique. Correcteurs : `deck` appelé et sorti en
      0 ; aucun HTML écrit à la main ; cas lourd : plus de `DECK_DENSE_STREAK` au dernier appel ;
      CSV unique : `data` pointe le fichier. Exécutés sur Haiku, Sonnet et Opus (rapport).
- [ ] `npm run check` et `npm test` passent

Revue (hors tests) : code de `make` partagé et non recopié ; `docs/architecture.md`,
`spec-contract.md` et `docs/glossary.md` à jour ; `package.json` `files` inclut `gabarits/`.
