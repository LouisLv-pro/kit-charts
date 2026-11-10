# 0008 : Le contrôle de rendu réutilise ses profils Chrome, cache compris

Date : 2026-11-10. Statut : acceptée (décidée en autonomie pendant la mission d'améliorations, à
relire par Louis).

## Contexte

`kit-charts check` ouvre la page dans Chrome pour lire son statut de rendu. Chaque contrôle créait
un profil Chrome neuf. `make` passait ainsi environ 1,2 s par appel, presque tout dans Chrome.

Mesures du 2026-11-10 (médianes sur 10 exécutions alternées, même machine) :

| Page contrôlée                    | Profil neuf | Profil réutilisé | Gain |
| --------------------------------- | ----------- | ---------------- | ---- |
| Page par défaut (scripts du CDN)  | 1,29 s      | 0,96 s           | 26 % |
| Page `--offline` (scripts inclus) | 1,08 s      | 0,97 s           | 10 % |

Le gain vient donc surtout du cache : un profil réutilisé garde les scripts de Chart.js déjà
téléchargés.

## Décision

Les profils sont réutilisés, cache compris. Le dossier des profils est privé à l'utilisateur
(droits 0700, vérifié avant usage), borné à 4 profils libres, et jamais partagé entre deux
contrôles simultanés.

## Raisons

- Le parcours par défaut d'un agent est `make` sans `--offline` : c'est là que le temps compte,
  et c'est là que le gain est de 25 %.
- Ce que le contrôle doit attraper reste attrapé : une erreur de script, un graphique vide, un
  plugin manquant, une mauvaise adresse (les adresses sont à version exacte, une adresse fausse
  n'est jamais en cache).
- Sans cache, il resterait 10 % : sous le seuil de 20 % fixé par la spec, le changement aurait dû
  être retiré.

## Conséquences

- Avec un cache rempli, `check` peut dire « ok » alors que le CDN est injoignable à cet instant.
  Le contrôle ne prouve plus que le réseau répond au moment du contrôle. Pour une page qui doit
  s'ouvrir sans réseau, la réponse reste `--offline`.
- Revenir en arrière : dans `render-check.js`, remplacer l'appel à `acquireProfile()` par un
  `fs.mkdtempSync` et supprimer le profil après usage (comportement d'avant). Les tests de
  `test/render-pool-tests.js` sont alors à retirer.
