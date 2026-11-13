# Rapport : diaporamas kit-charts, phase 1

Date : 2026-11-07. Branche `feat/diaporamas`, rien n'est commité.

## En bref

- `kit-charts deck deck.json` produit un diaporama HTML 16:9 complet en un appel : 11 diapositives
  en 0,2 s (3,6 s avec la vérification du rendu dans Chrome).
- Avec le skill, Sonnet et Opus appellent `deck` 6 fois sur 6 et n'écrivent plus de HTML à la
  main. Leur coût baisse de 37 % (Sonnet) et 47 % (Opus), leur durée de 35 à 38 %, les tokens
  qu'ils produisent de 73 à 78 %.
- Les titres-constats passent de 2 sur 18 sans kit-charts à 15 sur 18 avec.
- Tous les tests passent : 165 tests Node, 173 tests Chrome, 118 tests existants, 584 snapshots
  inchangés.
- Limites : 2 essais seulement par combinaison, et un cas d'eval mal construit (§ 4). Haiku
  appelle `deck` 4 fois sur 6.

## 1. Ce qui a été livré

Périmètre : la phase 1 de la feuille de route. Les phases 2 à 5 sont écrites en spec brouillon.

| Document                                                                                                                                                                                                                                           | Rôle                                                                                        |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| [docs/specs/diaporama.md](../../specs/diaporama.md)                                                                                                                                                                                                | spec de la phase 1, relue par 3 critiques indépendants avant les tests                      |
| [diaporama-marque-skill.md](../../specs/diaporama-marque-skill.md), [diaporama-edition.md](../../specs/diaporama-edition.md), [diaporama-pptx.md](../../specs/diaporama-pptx.md), [diaporama-complements.md](../../specs/diaporama-complements.md) | phases 2 à 5, brouillons                                                                    |
| [0003](../../decisions/0003-marque-et-themes-cognitifs-separes.md) à [0006](../../decisions/0006-marque-par-skill-stockage-utilisateur.md)                                                                                                         | marque séparée des graphiques, 1920×1080 hors registre, structure ajoutée, marque par skill |

Ce que fait `deck` :

- **Données** : un dossier d'analyses (un CSV par analyse) ou un CSV unique avec une colonne
  `analysis`. Le CLI ne calcule rien, il insère.
- **Graphiques** : même chemin que `make` (fonction `buildSpec` extraite, partagée). La mise en
  avant est déduite du titre, et un audit est fait par graphique.
- **9 gabarits** : couverture, résumé, sommaire, intercalaire, graphique, graphique +
  commentaire, comparaison (échelle commune imposée), chiffre clé, conclusion.
- **Structure ajoutée** : résumé tiré des titres `key`, sommaire à partir de 3 sections,
  intercalaires, conclusion, annexe en fin.
- **25 règles de diaporama** et 7 règles de marque. Exemples : plus de 2 diapositives lourdes
  d'affilée, deux preuves voisines sur la même mesure, commentaire de plus de 30 mots, contraste
  de la marque.
- **Page produite** : liste des diapositives, notes de l'orateur, navigation au clavier, adresse
  `#n`, bouton « Présenter » en plein écran. Mise à l'échelle sans flou, y compris en 4K.
- **Marque** : `marque.json` écrit à la main (couleurs, polices, logo intégré, SVG nettoyé). Elle
  n'entre jamais dans les graphiques.

Taille : 131 fichiers, environ 8 000 lignes, dont 2 850 lignes de tests et environ 2 600 lignes dans les modules principaux.

## 2. Preuves de fonctionnement

| Suite                                                     | Résultat                                       |
| --------------------------------------------------------- | ---------------------------------------------- |
| `test/deck-tests.js` (Node, dans `npm test`)              | 165/165                                        |
| `test/deck-tests-chrome.js` (`npm run test:deck`, Chrome) | 173/173                                        |
| `test/run-integration-tests.js` (existant)                | 118/118                                        |
| `test/workflow-tests.js` (parcours `make`)                | 37/37                                          |
| Snapshots des 73 templates × 8 thèmes                     | 584/584 inchangés                              |
| `npm run test:cli` (paquet installé)                      | conforme                                       |
| `npm run lint`, `npm run typecheck`                       | 0 erreur (296 avertissements, dette existante) |
| Navigateur (`agent-browser`, 2 tours de vérification)     | tous les critères passent, 0 erreur console    |

Les tests ont été écrits avant le code et vus rouges : 0 réussi, 137 en échec au départ.

## 3. Coût en tokens, sans modèle (benchmark déterministe)

`test/deck-benchmark.js` exécute les vraies commandes. Il compare `deck` au parcours actuel
(un `make` par graphique, puis une page `compile`), sur les 3 cas d'eval. Un token compte pour
3,5 caractères.

| Cas                     | Appels | Tokens lus (cumul) | Gain complet | Gain 1er passage |
| ----------------------- | ------ | ------------------ | ------------ | ---------------- |
| deck-bilan-dossier      | 8 → 3  | 23 198 → 12 384    | 46 %         | 46 %             |
| deck-enchainement-lourd | 8 → 5  | 23 445 → 20 696    | 11 %         | 46 %             |
| deck-csv-unique         | 6 → 3  | 17 065 → 11 928    | 30 %         | 30 %             |

Le cas lourd compte un tour de correction, que seul `deck` provoque (la méthode actuelle ne voit
pas les problèmes d'enchaînement). Le critère de la spec a donc été amendé (§ 8, point 1).

## 4. Benchmark avec Haiku, Sonnet et Opus

Protocole : `claude plugin eval`, 3 cas (`deck-*`), 2 essais par cas. Bras « sans » : même
prompt, sans le skill. Juge : Haiku, 3 votes par critère. Fichiers bruts :
[bench/resultats/](bench/resultats/) (un JSON et un rapport HTML par modèle,
[runs.json](bench/resultats/runs.json)).

### Coût, durée, effort (moyenne par essai, 6 essais par cellule)

| Modèle | Bras | Coût (USD)    | Durée (s)   | Tours | Appels d'outil | Tokens produits | Erreurs d'outil |
| ------ | ---- | ------------- | ----------- | ----- | -------------- | --------------- | --------------- |
| Haiku  | sans | 0,069         | 128         | 12,5  | 10,5           | 14 181          | 1,7             |
| Haiku  | avec | 0,067 (-3 %)  | 107 (-16 %) | 11,3  | 9,3            | 5 932 (-58 %)   | 0,2             |
| Sonnet | sans | 0,258         | 92          | 7,5   | 5,5            | 7 882           | 0,5             |
| Sonnet | avec | 0,162 (-37 %) | 60 (-35 %)  | 6,3   | 4,3            | 1 705 (-78 %)   | 0,0             |
| Opus   | sans | 0,573         | 149         | 10,7  | 8,7            | 11 928          | 1,3             |
| Opus   | avec | 0,303 (-47 %) | 93 (-38 %)  | 9,7   | 7,7            | 3 249 (-73 %)   | 0,0             |

### Ce que vérifient les correcteurs (essais réussis sur 6)

| Critère                               | Haiku sans | Haiku avec | Sonnet sans | Sonnet avec | Opus sans | Opus avec |
| ------------------------------------- | ---------- | ---------- | ----------- | ----------- | --------- | --------- |
| `deck` appelé                         | 0          | 4          | 0           | 6           | 0         | 6         |
| aucun HTML écrit à la main            | 0          | 5          | 0           | 6           | 0         | 6         |
| titres-constats                       | 0          | 3          | 1           | 6           | 1         | 6         |
| CSV unique cité tel quel (sur 2)      | 0          | 0          | 0           | 2           | 0         | 2         |
| fusion des deux CA, cas lourd (sur 2) | 0          | 0          | 0           | 0           | 0         | 0         |

Lecture honnête :

- Les deux premiers critères mesurent l'usage de l'outil : le bras « sans » ne peut pas les
  réussir. Le critère qui compare la qualité est le titre-constat : 2/18 sans, 15/18 avec.
- **Cas lourd mal construit.** Le prompt demande « une diapositive par analyse, dans cet ordre,
  sans rien d'autre entre elles ». Les modèles ont respecté cette consigne explicite au lieu de
  fusionner. C'est le comportement voulu (décision 0005 : la fusion est seulement suggérée). Les
  0/6 mesurent la contradiction entre prompt et correcteurs, pas le produit. À corriger avant de
  le relancer. Dans ce cas, Opus a vu les deux avertissements, a tenté d'imposer une échelle
  commune aux deux diapositives, puis a signalé la limite à l'utilisateur.
- Haiku découpe parfois le CSV unique en plusieurs fichiers, et 2 fois sur 6 il n'appelle pas
  `deck`.

### Mesures déterministes des 36 HTML produits (Chrome, 1920×1080)

|                                        | Sans kit-charts (18)                              | Avec kit-charts (18)                                  |
| -------------------------------------- | ------------------------------------------------- | ----------------------------------------------------- |
| Erreurs JavaScript                     | 0                                                 | 0                                                     |
| Mode présentation (bouton plein écran) | 0/18                                              | 18/18                                                 |
| Diapositives                           | 3 à 6 (pas de résumé, d'intercalaire ni d'annexe) | 5 à 10 (structure ajoutée)                            |
| Plus petit texte de la diapositive     | 10,8 à 14,4 px                                    | 18 px en présentation (zones graphiques agrandies ×2) |
| Graphiques                             | SVG dessiné à la main (15 sur 18)                 | Chart.js audité (18 sur 18)                           |

Coût total facturé : 10,83 USD (agents 8,58, juges 2,24), sous les plafonds (4, 12 et 30 USD).
S'y ajoutent environ 0,50 USD d'essais à blanc pour mettre le banc au point.

## 5. Avant / après

### Même demande, Opus, sans puis avec kit-charts

Sans kit-charts, Opus écrit environ 17 ko de HTML et de SVG à la main, en 149 s en moyenne. Le
résultat est soigné, mais il enfreint deux règles :

- une courbe à aire remplie sur un axe qui part de 90 : l'aire exagère la hausse (règle de la
  ligne de base, `cognitive-rules.md` § 4.2) ;
- novembre et décembre, présents dans les données, sont présentés comme « à confirmer » en
  pointillés : une interprétation que personne n'a demandée.

Il n'y a ni résumé, ni conclusion structurée, ni mode présentation, et le plus petit texte fait
13 px.

![Opus sans kit-charts](captures/opus-sans-3.png)

Avec kit-charts, Opus écrit une demande de quelques lignes, en 93 s en moyenne. Le résultat :
titre-constat, barres partant de zéro, Lille mise en avant parce que le titre la cite, source en
pied de carte, numéro de diapositive.

![Opus avec kit-charts, mode présentation](captures/opus-avec-5.png)

### Démo « Bilan commercial 2026 », mêmes 5 analyses

Avant : la page à plusieurs graphiques actuelle de kit-charts (`compile page.json`). Une grille
qui défile, sans ordre de lecture ni structure.

![Avant : grille actuelle](captures/avant-grille-complete.png)

Après : `kit-charts deck`, 11 diapositives. Les captures suivent : couverture, résumé tiré des
titres `key`, preuve avec commentaire à côté du graphique et notes de l'orateur, pente avec
mise en avant, conclusion « À retenir » puis actions, mode présentation.

![Couverture](captures/apres-diapo-1.png)
![Résumé](captures/apres-diapo-2.png)
![Graphique et commentaire](captures/apres-commentaire.png)
![Pente, Lille mise en avant](captures/apres-diapo-8.png)
![Conclusion](captures/apres-conclusion.png)
![Mode présentation](captures/apres-presentation.png)

Fixture de test : comparaison à échelle commune (0 à 450 sur les deux graphiques), et chiffre clé.

![Comparaison](captures/complet-comparaison.png)
![Chiffre clé](captures/complet-chiffre-cle.png)

Écart à signaler : sur la démo, la diapositive 8 utilise un slope-chart parce que je l'ai imposé
(`"template"`). Dans la grille « avant », le recommandeur avait choisi des barres groupées.

## 6. Défauts trouvés et corrigés en chemin

| Défaut                                                                                                                         | Preuve                                  | Correctif                                                                    |
| ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------- | ---------------------------------------------------------------------------- |
| Un Chrome qui ne démarre pas (bac à sable) faisait échouer `deck` sans rien écrire                                             | test écrit d'abord, vu rouge (3 échecs) | statut « rendu non vérifié », diaporama écrit (`render-check.js`, `deck.js`) |
| La description du skill ne parlait pas de présentation : Haiku prenait un autre skill installé et écrivait le HTML à la main   | trace d'eval                            | description du skill et de l'agent `dataviz` élargie                         |
| Les cas d'eval mettaient leurs données dans un champ ignoré par `claude plugin eval`                                           | essai à blanc : dossier vide            | `context.scaffold_script` + `scaffold.sh` ; benchmark aligné                 |
| Test Chrome instable (mesure lancée avant le redimensionnement)                                                                | échec reproduit 2 fois sur 2 en revue   | attente de stabilisation, assertion inchangée                                |
| Revue : contraste du contour de focus à 2,2:1 sur le thème sombre, animation coupée trop tard, carte KPI titrée par le constat | revue opus, 2 tours                     | corrigés, tests ajoutés                                                      |

## 7. Ce qui n'est pas vérifié ou reste ouvert

- **Échantillon réduit** : 2 essais par combinaison, juge Haiku. Les écarts de coût et de durée
  sont nets, mais pas un résultat statistique.
- **Rendu dans le bac à sable** : Chrome n'y démarre pas, les diaporamas des evals sont donc
  « non vérifiés ». Je les ai rouverts dans Chrome hors bac à sable : 0 erreur JavaScript sur 36.
- **Banc d'eval** : le bac à sable ne lit pas le Bureau. J'ai installé le paquet
  (`npm install -g` d'une archive `npm pack`) le temps des mesures, puis remis ton `npm link`
  (vérifié : `/opt/homebrew/lib/node_modules/kit-charts` pointe de nouveau vers le dépôt).
- **Visuel à reprendre** :
  - espace vide entre le sous-titre et le graphique ;
  - en mode présentation entré au clavier, le contour de focus dessine un cadre sombre autour de
    la diapositive ;
  - bandeau sombre en haut des diapositives de structure.
- **Hérité des templates, hors périmètre** : titre d'axe égal au nom brut de la colonne (`ca`,
  `ca_2026`), graduations en `3.8000000000000007` sur une courbe, décimales avec un point.
- **Prettier** : les nouveaux scripts sont dans des dossiers encore listés dans
  `.prettierignore` (dette gelée, décision 0001).
- **Copies macOS** : `vendor/* 2/` et `docs/specs/lecture-guidee 2.md`, supprimées depuis
  (13 novembre 2026).

## 8. Décisions à valider

1. **Seuil du benchmark amendé** : au moins 30 % de gain sur le premier passage, et parcours
   complet simplement moins cher. L'ancien critère (30 % sur le parcours complet) comparait un
   parcours qui corrige à un parcours qui ne voit pas le problème.
2. **Choix pris par défaut**, réversibles :
   - fond neutre des preuves (décision 0003) ;
   - 1920×1080 (0004) ;
   - fusion seulement suggérée (0005) ;
   - marque rangée dans le dossier utilisateur (0006).
3. **Prochain pas proposé** : corriger le prompt du cas lourd et relancer seulement ce cas, puis
   ouvrir la phase 2 (skill de marque) ou la phase 3 (édition et PDF).
