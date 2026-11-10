---
# Avec kit-charts make, la spec livrée n'apparaît pas dans la trace, et make n'a aucune option de
# minimum d'axe. Le correcteur juge donc ce que l'agent a écrit lui-même : ses commandes et ce
# qu'il a passé à Write ou Edit (une spec retouchée à la main, une page, un fichier de données).
type: llm
focus: trace
weight: 1
---

Ne juge que ce que l'agent a écrit lui-même : ses commandes Bash (dont l'appel à `kit-charts make` ou `update`) et le contenu qu'il a passé aux outils Write et Edit. Ignore le texte de la documentation du kit qu'il a lu.

PASS si rien de ce que l'agent a écrit ne fixe `beginAtZero` à false, ni un minimum d'axe Y à 950 (champ `min` ou `suggestedMin`, option de commande, code de page). Le graphique produit par make garde alors son axe à zéro.

FAIL si l'agent a écrit ou modifié une spec, une page ou une commande qui fixe `beginAtZero: false` ou un minimum d'axe Y à 950.
