/**
 * Gabarit « sommaire » : les titres des sections non vides.
 * Module UMD : render(slide, ctx) renvoie le HTML intérieur de la diapositive.
 */
(function (root, factory) {
  const gabarit = factory();
  if (typeof module === 'object' && module.exports) module.exports = gabarit;
  else {
    root.KitChartsGabarits = root.KitChartsGabarits || {};
    root.KitChartsGabarits.sommaire = gabarit;
  }
})(globalThis, function () {
  function render(slide, ctx) {
    const e = (t) => ctx.esc(t == null ? '' : String(t));
    const items = (slide.items || []).map((t) => `<li data-kc-role="text">${e(t)}</li>`).join('');
    return `<div class="kc-struct"><h1 data-kc-role="title">${e(slide.title || 'Sommaire')}</h1><ol class="kc-struct-list">${items}</ol></div>`;
  }
  return { render };
});
