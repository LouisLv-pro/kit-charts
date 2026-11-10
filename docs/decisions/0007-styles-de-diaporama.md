# 0007 : Plusieurs styles de diaporama, la police du style entre dans les graphiques

Date : 2026-11-10. Statut : acceptée.

## Contexte

Les diapositives de la phase 1 sont justes mais ternes. Or un compte rendu doit captiver. Trois
directions visuelles ont été maquettées (`docs/rapports/diaporama-esthetique/`). Aucune ne
convient à tous les usages : un bilan lu à l'écran, un comité de direction, une salle obscure.

Deux contraintes restent : les graphiques gardent leurs règles vérifiées (décision 0003), et
une page s'ouvre sans réseau.

## Décision

- Le kit porte plusieurs styles (`editorial`, `institutionnel`, `projection`). L'utilisateur en
  choisit un à l'initialisation de sa marque (`marque.json.style`). `deck.json.style` sert aux
  exceptions.
- Un style ne contient aucune couleur : il emploie des variables calculées depuis le thème et la
  marque. Les contrastes sont donc garantis par le calcul, pas par le style.
- Les polices par défaut de chaque style sont versées dans le dépôt (licence OFL) et intégrées à
  chaque page. La police de l'entreprise passe devant.
- Précision de la décision 0003 : la police de texte du style entre dans les graphiques
  (graduations, légende, étiquettes). La marque n'y entre toujours pas. Couleurs, tailles et
  règles des graphiques ne changent pas.
- Chaque style a un seul mode (clair ou sombre).

## Raisons

- Une diapositive où le texte et le graphique n'ont pas la même police paraît assemblée, pas
  composée. Trois polices connues se vérifient une fois ; une police de marque ne se vérifie pas
  (chasse inconnue, étiquettes qui débordent).
- Option écartée : un seul style. Le choix de l'allure appartient à l'utilisateur.
- Option écartée : polices chargées depuis Google Fonts. La page dépendrait du réseau et
  changerait d'allure hors ligne.
- Option écartée : chaque style en clair et en sombre. Six combinaisons à dessiner et à tester
  pour un besoin non exprimé.

## Conséquences

- Chaque diaporama pèse environ 100 à 300 ko de plus (polices).
- Les tests de gabarits sont rejoués dans chaque style.
- Une marque à fond sombre n'a qu'un style, `projection`, tant qu'aucun autre style sombre
  n'existe.
- Revenir en arrière : retirer le réglage de police de `deck-style.js` (`tokensFor` et
  `browserScript`) rend aux graphiques la police de leur thème ; supprimer un dossier de
  `gabarits/_styles/` retire un style.
