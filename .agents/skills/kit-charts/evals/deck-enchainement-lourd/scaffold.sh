#!/usr/bin/env bash
# Données du cas, écrites dans le dossier de travail de l'agent (context.scaffold_script).
mkdir -p analyses
cat > analyses/ca-2024-ville.csv <<'EOF'
ville,ca
Lille,300
Paris,270
Lyon,225
Nantes,180
Bordeaux,140
Rennes,120
Toulouse,110
Nice,95
Metz,70
EOF
cat > analyses/ca-2025-ville.csv <<'EOF'
ville,ca
Lille,320
Paris,280
Lyon,240
Nantes,190
Bordeaux,150
Rennes,135
Toulouse,125
Nice,105
Metz,80
EOF
cat > analyses/marge-mensuelle.csv <<'EOF'
mois,marge
Jan 2025,18.2
Fév 2025,18.4
Mar 2025,18.9
Avr 2025,19.1
Mai 2025,19.4
Juin 2025,19.8
Juil 2025,20.1
Août 2025,19.5
Sep 2025,20.3
Oct 2025,20.6
Nov 2025,20.9
Déc 2025,21.2
EOF
