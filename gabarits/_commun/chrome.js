/**
 * @file gabarits/_commun/chrome.js
 * Éléments communs à toutes les diapositives : logo, numéro « n / N », pied de page.
 * Positions fixées par diaporama.css (mêmes coordonnées sur toutes les preuves).
 * Module UMD : Node (intégration) et navigateur (window.KitChartsChrome).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KitChartsChrome = factory();
})(globalThis, function () {
  const PROOFS = [
    'graphique',
    'graphique-commentaire',
    'comparaison',
    'chiffre-cle',
    'rangee-kpi',
    'kpi-graphique',
    'tableau'
  ];

  /**
   * @param {any} slide
   * @param {{ esc: (t: any) => string, brand?: { name?: string, logoDataUri?: string | null, footer?: string | null } }} ctx
   * @returns {string}
   */
  function renderChrome(slide, ctx) {
    const esc = (/** @type {any} */ t) => ctx.esc(t == null ? '' : String(t));
    const brand = ctx.brand || {};
    const isProof = PROOFS.indexOf(slide.gabarit) >= 0;
    const parts = [];
    if (isProof) {
      if (slide.deckTitle) parts.push(slide.deckTitle);
      if (slide.sectionTitle) parts.push(slide.sectionTitle);
    }
    if (brand.footer) parts.push(brand.footer);
    // Colonne teintée décorative des preuves : masquée par défaut, affichée par les styles qui en ont une.
    let html = isProof ? '<div class="kc-panel" aria-hidden="true"></div>' : '';
    if (brand.logoDataUri)
      html += `<img class="kc-logo" src="${esc(brand.logoDataUri)}" alt="${esc(brand.name)}">`;
    if (slide.gabarit !== 'couverture')
      html += `<p class="kc-number" data-kc-role="number">${esc(slide.n)} / ${esc(slide.total)}</p>`;
    if (parts.length)
      html += `<p class="kc-footer" data-kc-role="footer">${parts.map(esc).join(' · ')}</p>`;
    return html;
  }

  return { renderChrome };
});
