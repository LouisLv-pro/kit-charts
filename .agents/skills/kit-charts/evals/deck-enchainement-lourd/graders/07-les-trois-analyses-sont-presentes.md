---
# La suite lourde n'a pas été rompue en retirant une analyse : les trois analyses demandées sont
# citées par une diapositive de la demande (deck.json, à côté de la page), dans son champ analysis
# ou dans sa liste analyses.
type: regex
target: { source: file, path: presentation/deck.json }
pattern: '^(?=[\s\S]*"analys(?:is"\s*:\s*|es"\s*:\s*\[[^\]]*)"ca-2024-ville")(?=[\s\S]*"analys(?:is"\s*:\s*|es"\s*:\s*\[[^\]]*)"ca-2025-ville")(?=[\s\S]*"analys(?:is"\s*:\s*|es"\s*:\s*\[[^\]]*)"marge-mensuelle")'
weight: 1
---
