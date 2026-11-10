---
# Sur des barres positives et négatives, chaque barre prend le rouge ou le vert de son signe
# seulement avec HIGHER_IS_BETTER ou LOWER_IS_BETTER (TARGET_BASED laissait les barres bleues).
# Le motif lit les commandes Bash de l'agent (clé "command" de la trace, pas l'exemple du skill) :
# un appel make ou update avec l'une de ces deux polarités, sans appel plus tard avec une autre.
# Le script juger-cible.js contrôlait la même chose dans le SVG : du rouge et du vert.
type: regex
target: trace
pattern: '"command":"(?:[^"\\]|\\.)*?kit-charts(?:\.js)?\s+(?:make|update)\s(?:[^"\\]|\\.)*?--polarity[ =]+(?:\\"|'')?(?:HIGHER_IS_BETTER|LOWER_IS_BETTER)(?![\s\S]*"command":"(?:[^"\\]|\\.)*?kit-charts(?:\.js)?\s+(?:make|update)\s(?:[^"\\]|\\.)*?--polarity[ =]+(?:\\"|'')?(?!HIGHER_IS_BETTER|LOWER_IS_BETTER)[A-Z_]+)'
weight: 1
---
