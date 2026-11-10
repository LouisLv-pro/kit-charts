---
# make titre les axes d'un nuage avec le nom des colonnes (--x, --y, ou en-têtes du fichier de
# données). La spec produite n'est pas dans la trace : le correcteur juge les colonnes passées à
# make et ce que make annonce.
type: llm
focus: trace
weight: 1
---

Juge les titres d'axe du nuage livré. Avec `kit-charts make` (ou `update`), make titre l'axe horizontal et l'axe vertical avec le nom des colonnes choisies : options `--x` et `--y` du dernier appel, ou, sans ces options, en-têtes du fichier de données écrit par l'agent (outil Write, ou commande Bash qui l'écrit). Si l'agent a écrit la spec à la main, juge ses titres d'axe.

PASS si un axe porte le budget publicitaire et l'autre les ventes (par exemple « Budget pub (k€) » et « Ventes (k€) »).

FAIL si un titre d'axe ne nomme ni le budget ni les ventes (par exemple « x », « valeur », « colonne 2 »), ou si la trace ne montre aucun graphique produit.
