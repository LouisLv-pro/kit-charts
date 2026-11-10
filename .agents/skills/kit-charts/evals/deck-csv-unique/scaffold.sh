#!/usr/bin/env bash
# Données du cas, écrites dans le dossier de travail de l'agent (context.scaffold_script).
cat > analyses.csv <<'EOF'
analysis,ville,ca,mois,churn
ventes-ville,Lille,120,,
ventes-ville,Paris,300,,
ventes-ville,Lyon,200,   ,
churn-mensuel,,,Jan,2.5
churn-mensuel,,,Fév,2.1
churn-mensuel,,,Mar,1.8
churn-mensuel,   ,,Avr,1.6
EOF
