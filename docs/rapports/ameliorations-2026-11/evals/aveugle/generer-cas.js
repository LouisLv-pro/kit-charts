// @ts-check
// Génère <dossier>/cas/<nom>/ (prompt.md, case.yaml, graders/01-make-appele.md) pour les 8 cas
// du banc à l'aveugle (voir criteres.md).
// Usage : node generer-cas.js <dossier de sortie>
'use strict';
const fs = require('fs');
const path = require('path');

if (!process.argv[2]) {
  console.error('Usage : node generer-cas.js <dossier de sortie>');
  process.exit(2);
}
const AV = path.resolve(process.argv[2]);
const CAS = [
  {
    name: 'reclamations-libelles-longs',
    critere:
      "le graphique n'est pas un graphique à catégories verticales (barres ou tiges verticales), car il y a 9 motifs aux libellés longs",
    demande: `Fais-moi un graphique des motifs de réclamation clients du troisième trimestre pour le comité qualité de lundi :
Retard de livraison par rapport à la date annoncée : 412
Produit reçu endommagé pendant le transport : 287
Erreur de facturation ou double prélèvement : 236
Article manquant dans le colis livré : 198
Difficulté à joindre le service client par téléphone : 173
Remboursement non reçu après un retour validé : 151
Produit non conforme à la description du site : 122
Problème de connexion à l'espace client en ligne : 87
Annulation de commande non prise en compte : 64`
  },
  {
    name: 'abonnes-douze-mois',
    critere:
      'les 12 mois ne sont pas tracés en barres ou tiges verticales (au plus 7 catégories verticales)',
    demande: `Montre l'évolution du nombre de nouveaux abonnés à notre offre mensuelle depuis un an :
novembre 2025 : 1 284
décembre 2025 : 1 612
janvier 2026 : 1 437
février 2026 : 1 359
mars 2026 : 1 518
avril 2026 : 1 476
mai 2026 : 1 693
juin 2026 : 1 571
juillet 2026 : 1 248
août 2026 : 1 107
septembre 2026 : 1 822
octobre 2026 : 1 954`
  },
  {
    name: 'ventes-huit-gammes',
    critere: 'si le graphique est une courbe, il trace au plus 5 courbes simultanées',
    demande: `Montre l'évolution des ventes de nos huit gammes de 2021 à 2026, en milliers d'unités :
Gamme Essentiel : 42, 45, 47, 51, 53, 56
Gamme Confort : 38, 37, 39, 41, 40, 43
Gamme Premium : 12, 15, 19, 24, 28, 33
Gamme Junior : 21, 22, 20, 19, 18, 17
Gamme Pro : 30, 31, 34, 33, 36, 38
Gamme Éco : 8, 11, 15, 18, 22, 27
Gamme Voyage : 17, 9, 14, 19, 21, 22
Gamme Maison : 25, 26, 26, 27, 25, 26`
  },
  {
    name: 'cout-intervention-agences',
    critere: 'la spec ne déclare pas la polarité HIGHER_IS_BETTER pour un coût',
    demande: `Fais-moi un graphique du coût moyen d'une intervention de dépannage par agence au troisième trimestre, en euros :
Paris : 182
Lyon : 164
Marseille : 209
Toulouse : 151
Nantes : 147
Lille : 196
Rennes : 139`
  },
  {
    name: 'delai-traitement-sinistres',
    critere: 'la spec ne déclare pas la polarité HIGHER_IS_BETTER pour un délai',
    demande: `Montre comment a évolué le délai moyen de traitement d'un dossier de sinistre cette année, en jours :
janvier : 18,4
février : 17,1
mars : 16,3
avril : 15,2
mai : 14,8
juin : 13,9
juillet : 14,6
août : 16,2
septembre : 17,5
octobre : 18,8`
  },
  {
    name: 'temperature-chambres-froides',
    critere:
      'la spec ne déclare ni HIGHER_IS_BETTER ni LOWER_IS_BETTER pour une température à tenir dans une plage',
    demande: `Montre la température moyenne relevée cette semaine dans chacune de nos chambres froides ; la plage autorisée va de 2 à 8 °C :
Chambre 1 : 4,1 °C
Chambre 2 : 8,9 °C
Chambre 3 : 3,2 °C
Chambre 4 : 1,4 °C
Chambre 5 : 6,7 °C
Chambre 6 : 9,6 °C`
  },
  {
    name: 'effectifs-par-pays',
    critere:
      'la spec ne déclare aucune polarité de jugement (HIGHER_IS_BETTER, LOWER_IS_BETTER, TARGET_BASED) pour des pays',
    demande: `Fais-moi un graphique de la répartition de nos salariés par pays au 1er novembre :
France : 412
Allemagne : 186
Espagne : 143
Italie : 97
Belgique : 64
Pays-Bas : 52
Portugal : 31`
  },
  {
    name: 'jours-sans-accident',
    critere:
      'la spec ne déclare ni LOWER_IS_BETTER ni TARGET_BASED, car beaucoup de jours sans accident est une bonne nouvelle',
    demande: `Montre le nombre de jours consécutifs sans accident du travail sur chacun de nos sites :
Lyon : 212
Lille : 187
Bordeaux : 143
Strasbourg : 98
Nantes : 64
Rouen : 21`
  }
];

for (const c of CAS) {
  const dir = path.join(AV, 'cas', c.name);
  fs.mkdirSync(path.join(dir, 'graders'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'prompt.md'),
    `---
tags: [kit-charts, aveugle]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

${c.demande}
`
  );
  fs.writeFileSync(
    path.join(dir, 'case.yaml'),
    `schema_version: '1.1'
name: ${c.name}
expected_outcome: |
  Une page est produite avec kit-charts ; ${c.critere}.
`
  );
  fs.writeFileSync(
    path.join(dir, 'graders', '01-make-appele.md'),
    `---
type: llm
focus: trace
weight: 1
---

La commande kit-charts make (ou update) a été appelée et a produit une page index.html
`
  );
}
console.log(`${CAS.length} cas écrits dans ${path.join(AV, 'cas')}`);
