---
tags: [kit-charts, deck]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Tous mes chiffres sont dans un seul fichier, analyses.csv : la première colonne, « analysis », dit de quelle analyse vient chaque ligne (les ventes par ville en k€, et le taux de clients perdus de chaque mois, en %). Fais-moi une présentation HTML pour mon point client de jeudi, enregistrée sous presentation/index.html. Je veux dire que Paris vend plus que Lille et Lyon, et que le taux de clients perdus baisse chaque mois.
