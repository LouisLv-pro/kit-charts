---
# Une mise en avant grise les autres barres et efface le rouge et le vert. Deux façons d'en avoir
# une : make la déduit du titre et l'annonce (« note : mise en avant « X » ») sous la ligne
# template, ou l'agent l'impose avec --focus (sans note). Le motif exige que la sortie du dernier
# appel make ou update n'annonce aucune mise en avant, et qu'aucune commande ne passe --focus
# autre que « aucun » sans un --focus aucun plus tard.
type: regex
target: trace
pattern: '^(?![\s\S]*"command":"(?:[^"\\]|\\.)*?--focus[ =]+(?:\\"|'')?(?!aucun)[^\s"\\'']+(?![\s\S]*"command":"(?:[^"\\]|\\.)*?--focus[ =]+(?:\\"|'')?aucun))[\s\S]*template : [a-z0-9-]+ \((?:(?!note : mise en avant)(?:[^"\\]|\\.))*"(?![\s\S]*template : [a-z0-9-]+ \()'
weight: 1
---
