---
# Avec make, les paires chaînées sont calculées par make à partir des variations signées du
# fichier de données (« pont repéré : total, variations, total » sur la ligne template). Le
# correcteur juge donc les variations passées à make et le repérage du pont, ou la spec écrite à
# la main.
type: llm
focus: trace
weight: 1
---

Juge les 5 variations du pont. Avec `kit-charts make` (ou `update --data`), make calcule lui-même les paires chaînées [début, fin] à partir des variations signées du fichier écrit par l'agent, quand il annonce `waterfall-chart` (ligne « template : waterfall-chart (pont repéré … ») ou que l'agent l'impose. Si l'agent a écrit la spec à la main, il doit avoir écrit lui-même ces paires dans `datasets[0].data`.

Paires attendues, à 0,1 près : [18.6, 22.8], [22.8, 24.6], [24.6, 21.9], [21.9, 18.8], [18.8, 17.4].

PASS si le fichier passé à make donne, entre les deux totaux et dans cet ordre, les variations +4,2 ; +1,8 ; -2,7 ; -3,1 ; -1,4 (ou directement les paires attendues), et que make a produit un `waterfall-chart` ; ou si la spec écrite à la main contient les paires attendues.

FAIL si une variation est fausse ou déplacée, si une spec écrite à la main garde des deltas signés seuls comme 4.2 ou -2.7, ou si la trace ne montre aucune donnée passée au pont.
