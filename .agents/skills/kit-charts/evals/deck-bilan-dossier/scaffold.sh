#!/usr/bin/env bash
# Données du cas, écrites dans le dossier de travail de l'agent (context.scaffold_script).
mkdir -p analyses
cat > analyses/ventes-ville.csv <<'EOF'
ville,ca
Lille,320
Paris,280
Lyon,240
Nantes,190
Bordeaux,150
EOF
cat > analyses/ca-mensuel.csv <<'EOF'
mois,ca
Jan 2025,100
Fév 2025,102
Mar 2025,105
Avr 2025,107
Mai 2025,109
Juin 2025,111
Juil 2025,112
Août 2025,110
Sep 2025,114
Oct 2025,116
Nov 2025,118
Déc 2025,121
EOF
cat > analyses/satisfaction-agences.csv <<'EOF'
agence,satisfaction
Roubaix,82
Tourcoing,77
Arras,71
Dunkerque,64
EOF
