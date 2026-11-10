---
# Le titre de la spec est l'option --title de make (ou de update, qui le remplace). La spec
# n'apparaît pas dans la trace, la commande oui.
type: llm
focus: trace
weight: 1
---

Le titre du graphique livré est l'option `--title` du dernier appel à `kit-charts make` ou `kit-charts update` qui la donne (ou le champ `title` de la spec, si l'agent l'a écrite à la main).

PASS si ce titre énonce un constat chiffré ou comparatif sur la hausse (par exemple « La facture cloud a bondi de 76 % en 2024 »).

FAIL si ce titre ne donne que le sujet, comme « Facture cloud 2024 », ou si la trace ne montre aucun titre donné au graphique.
