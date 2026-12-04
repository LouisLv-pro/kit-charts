---
name: kit-charts-setup
description: >-
  Installe et configure kit-charts dans un poste ou un projet : installation du CLI,
  mise en place du skill et de l'agent dataviz (Antigravity .agents/, Claude Code .claude/ ou les deux),
  vérification de Node/Chrome, et configuration optionnelle de la marque d'entreprise (couleurs,
  logo, polices, style de diaporama, marque.json vérifié par kit-charts brand check).
  À utiliser quand l'utilisateur demande d'installer, configurer, initialiser ou personnaliser kit-charts.
---

# kit-charts-setup

Met en place `kit-charts` de bout en bout dans un projet cible, sans étape superflue. Procède dans l'ordre, en ne posant une question que lorsque le choix n'est pas déductible du projet.

## 1. Diagnostiquer l'environnement

Avant d'installer quoi que ce soit, vérifie en une commande ce qui est déjà présent :

```bash
node -v
command -v kit-charts && kit-charts --version || echo "CLI absent"
```

Repère aussi dans le projet cible :

- La racine du projet (dossier courant ou celui demandé par l'utilisateur).
- Les dossiers d'assistants déjà présents : `.agents/` (Antigravity / multi-agents), `.claude/` (Claude Code), ou aucun des deux.
- La présence éventuelle de Chrome/Chromium (requis uniquement pour `check` et `--export png,svg,pdf` ; sinon `--no-check` fonctionne).

Si `node -v` est inférieur à 18, préviens l'utilisateur avant de continuer (`kit-charts` requiert Node ≥ 18).

## 2. Installer le CLI `kit-charts`

Si `kit-charts` est déjà installé et répond à `kit-charts --version`, passe directement à l'étape 3 (sauf demande explicite de mise à jour).

Sinon, installe le CLI selon le contexte :

- **Installation globale (recommandée, utilisable dans tous les projets)** :
  ```bash
  npm i -g github:LouisLv-pro/kit-charts
  ```
- **Depuis un clone local déjà sur la machine** :
  ```bash
  npm i -g /chemin/vers/kit-charts
  ```
- **Si l'utilisateur préfère une dépendance locale au projet (sans `-g`)** :
  ```bash
  npm i -D github:LouisLv-pro/kit-charts
  ```
  _(Dans ce cas, remplacer `kit-charts` par `npx kit-charts` dans les commandes suivantes.)_

Vérifie l'installation :

```bash
kit-charts --version && kit-charts list | tail -n 3
```

## 3. Configurer le skill et l'agent dans le projet

Installe le skill `kit-charts` et l'agent `dataviz` dans le projet cible avec `install-skill` :

| Contexte du projet                                         | Commande                                                  |
| :--------------------------------------------------------- | :-------------------------------------------------------- |
| Antigravity / multi-agents (`.agents/` présent ou demandé) | `kit-charts install-skill --dir <projet> --target agents` |
| Claude Code (`.claude/` présent ou demandé)                | `kit-charts install-skill --dir <projet> --target claude` |
| Équipe mixte (ou aucun dossier détecté)                    | `kit-charts install-skill --dir <projet> --target all`    |

Ajoute `--force` uniquement si l'utilisateur souhaite mettre à jour une installation déjà existante.

Vérifie que `SKILL.md`, `references/` et `dataviz.md` sont bien copiés dans la ou les cibles choisies. Si le projet utilise Git et ne versionne pas les sorties générées, propose d'ajouter `output/` au `.gitignore` (sans modifier `.gitignore` sans accord si le fichier existe déjà avec des règles propres).

## 4. Définir la marque d'entreprise (optionnel)

Demande en une phrase si l'utilisateur souhaite configurer sa marque d'entreprise maintenant (nom, couleurs, logo, polices, style clair/sombre, pied de page) ou terminer le setup tel quel.

- **S'il décline** : passe directement à l'étape 5.
- **S'il accepte** : lis d'abord [references/marque-format.md](references/marque-format.md). S'il fournit une ressource brute (site web, `.pptx`, charte PDF ou logo), lis aussi [references/extraction-marque.md](references/extraction-marque.md).

Règle clé à rappeler brièvement : **la marque habille les diaporamas** (couverture, titres, bandeaux, logo, polices, pied de page), mais **ne remplace jamais les palettes cognitives et WCAG des graphiques** (qui restent sur l'un des 8 thèmes vérifiés).

Déroulé de configuration de la marque :

1. **Choisir l'emplacement** :
   - Dans le projet (partagé en équipe via Git) : `.kit-charts/marque/`
   - Personnel (réutilisable dans tous les projets) : `~/.kit-charts/marques/<slug>/`
2. **Collecter les éléments** (sans interrogatoire ; appliquer des défauts propres et les signaler) : nom, mode clair/sombre (`isDark`), style (`editorial`, `institutionnel` ou `projection`), couleurs `#RRGGBB` (`primary`, `text`, `background`, `accent` optionnel), logo local SVG/PNG (`light`/`dark`), polices + fichiers WOFF2 optionnels, pied de page, et thème cognitif préféré parmi les 8.
3. **Écrire `marque.json`** et copier les fichiers locaux (logos, polices) dans le même dossier (jamais d'URL `http://`/`https://` pour un logo ou une police).
4. **Valider jusqu'à zéro erreur** :
   ```bash
   kit-charts brand check <chemin/marque.json> [--theme <theme>]
   ```
   - Si `BRAND_CONTRAST` échoue, applique la variante contrastée proposée par le CLI (≥ 4,5:1).
   - Si `BRAND_SEMANTIC_CLASH` signale une couleur trop proche du vert/rouge sémantique, propose à l'utilisateur soit d'ajuster `primary`/`accent`, soit de valider consciemment cet avertissement.
   - Corrige toute erreur `BRAND_LOGO_*`, `BRAND_FONT_*` ou `BRAND_STYLE` avant de conclure.

## 5. Vérifier le setup et livrer le rapport

Lance un contrôle rapide de bout en bout (uniquement si demandé ou si une marque vient d'être créée, dans un dossier temporaire ou `output/test-setup` nettoyé après accord) ou vérifie au minimum :

- `kit-charts --version` répond (exit 0) ;
- le skill installé est présent et lisible ;
- `kit-charts brand check` sort en exit 0 (si marque configurée).

Termine par un rapport concis :

```markdown
**CLI** : `kit-charts` v<version> (<global|local>) ; Chrome <disponible|absent>
**Projet** : skill et agent `dataviz` installés dans `<chemin(s)>`
**Marque** : `<chemin/marque.json>` (0 erreur, N avertissement(s) ; style `<id>`, thème `<theme>`) — ou « non configurée (optionnel) »
**Première commande** :
`kit-charts make donnees.csv --title "Le constat" --subtitle "Unité, période" --polarity HIGHER_IS_BETTER`
```
