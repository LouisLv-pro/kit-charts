/**
 * Gabarit « graphique » : titre-constat et un graphique pleine largeur.
 * Module UMD : render(slide, ctx) renvoie le HTML intérieur de la diapositive.
 */
(function (root, factory) {
  const gabarit = factory();
  if (typeof module === 'object' && module.exports) module.exports = gabarit;
  else {
    root.KitChartsGabarits = root.KitChartsGabarits || {};
    root.KitChartsGabarits.graphique = gabarit;
  }
})(globalThis, function () {
  function render(slide, ctx) {
    const e = (t) => ctx.esc(t == null ? '' : String(t));
    const subtitle = slide.subtitle ? `<p data-kc-role="note">${e(slide.subtitle)}</p>` : '';
    const chart = (slide.charts || [])[0] || '';
    return (
      `<header class="kc-head"><h2 data-kc-role="title">${e(slide.title)}</h2>${subtitle}</header>` +
      `<div class="kc-slide-chart"><div class="kc-chart-zoom">${chart}</div></div>`
    );
  }
  return { render };
});
