# Spec : Marque configurée par un skill (phase 2)

Statut : brouillon. Date : 2026-11-06.

## Objectif

Une personne donne une fois ses ressources (site, charte PDF, modèle PowerPoint, logo) et ses
indications (« fond sombre », « plus sobre que le site »). Un agent, guidé par le skill
`kit-charts-marque`, en tire un `marque.json` valide, réutilisé ensuite par tous les diaporamas.

## Comportement attendu

- Skill `.agents/skills/kit-charts-marque/` : `SKILL.md`, `references/marque-format.md` (le format
  de la phase 1, champ par champ), `references/extraction.md`, `evals/`. Installé par
  `install-skill` avec le skill principal.
- Déroulé de l'agent :
  1. Recueillir ressources et indications. Hypothèses notées, pas d'interrogatoire.
  2. Extraire : .pptx décompressé (`ppt/theme/theme1.xml` : 12 couleurs, polices des titres et du
     texte ; `ppt/media/` : logo) ; site (variables CSS, `theme-color`, polices, logo SVG de
     l'en-tête) ; PDF lu directement ; logo examiné à l'œil (écarter logo partenaire, icône).
  3. Décider des rôles (primary, accent, text, background, polices, variantes de logo). Chaque
     choix cite sa source. Ordre de confiance : indications de l'utilisateur, .pptx, charte, site.
  4. Écrire `marque.json` et copier les logos dans le dossier de la marque. Copier aussi les
     fichiers de police de l'entreprise s'ils sont fournis (`fonts.files`, spec
     `diaporama-styles.md` § 4) : sans eux, la police ne s'affiche que si elle est installée.
  5. `kit-charts brand check` jusqu'à zéro erreur.
  6. `kit-charts brand preview` : mini-diaporama de 3 diapositives (couverture, preuve,
     conclusion) dans chaque style du bon mode (clair ou sombre). Captures montrées à
     l'utilisateur, qui choisit son style : il est écrit dans `marque.json` (`style`, spec
     `diaporama-styles.md` § 2). Puis ajustements.
- Stockage (décision 0006) : `~/.kit-charts/marques/<nom>/` par défaut, `--project` pour
  `.kit-charts/marque/` dans le projet. `deck.json` accepte `"brand": "acme"` (nom) en plus d'un
  chemin. Une marque par défaut : `kit-charts brand use acme`.
- Règles cognitives touchées : WCAG AA (contrôlé par `brand check`), confusion avec les couleurs
  sémantiques (`BRAND_SEMANTIC_CLASH`).

## Hors périmètre

- Extraction automatique par le CLI (abandonnée au profit du skill, décision 0006).
- Lecture d'un PDF par le CLI.

## Critères d'acceptation

- [ ] Test : `brand preview` produit 3 diapositives et passe `check`
- [ ] Test : `"brand": "acme"` résout `~/.kit-charts/marques/acme/marque.json` (HOME de test)
- [ ] Eval : 6 cas (site seul, .pptx seul, charte qui contredit le site, logo entouré de
      partenaires, indication contraire aux ressources, marque rouge vif proche du rouge sémantique)
- [ ] `npm run check` et `npm test` passent
