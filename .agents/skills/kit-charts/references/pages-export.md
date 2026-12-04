# Pages à plusieurs graphiques, export, hors ligne

À lire seulement pour un tableau de bord, un rapport à plusieurs graphiques, un export sans
recompiler, ou une page qui doit s'ouvrir sans réseau.

## Page à plusieurs graphiques

Crée chaque graphique avec `make`, puis écris `output/<page>/page.json` et compile-le avec
`kit-charts compile output/<page>/page.json`.

```json
{ "layout": { "title": "Le message d'ensemble", "subtitle": "...", "columns": 2 },
  "colorStrategy": { "themeName": "colorbrewer-accessible" },
  "charts": ["../ventes/spec.json", "../couts/spec.json"] }
```

6 graphiques au plus, 1 à 3 colonnes, un seul thème (celui de la page). `layout.span` dans
la spec d'un graphique l'élargit et reste prioritaire sur les presets.

Presets sémantiques optionnels (`layout.preset`, grille 12 colonnes, repli 1 colonne sous `768px`) :
- `uniform` (défaut) : grille uniforme `1` à `3` colonnes (`layout.columns`).
- `kpi-band` : 2 à 4 cartes `00-kpi-card` en bandeau supérieur égal (`span 6`/`4`/`3`), puis graphiques en `span 12` (1 seul) ou `span 6` (2+).
- `hero-detail` : premier graphique pleine largeur (`span 12`), suivants en 2 colonnes (`span 6`) dessous.
- `focus-aside` : graphique principal à 67 % (`span 8`) + contexte/KPI à 33 % (`span 4`), suivants en `span 6`.

## Export

`--export png,svg,pdf` sur `make` et `update`, ou
`kit-charts export page.html --format png,svg,pdf` (PNG en densité 2, SVG vectoriel, PDF d'une
page). Refusé si le rendu est en erreur.

## Hors ligne

`--offline` inclut Chart.js et ses plugins dans la page, qui s'ouvre sans réseau.

## Pas à pas

`recommend`, `describe`, `init-spec`, `compile`, `validate`, `check` restent disponibles pour un
cas que `make` ne couvre pas. Champs de la spec : [spec-contract.md](spec-contract.md).
