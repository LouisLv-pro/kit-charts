/**
 * Gabarit « rangee-kpi » : titre-constat, rangée équilibrée de 2 à 4 chiffres clés, commentaire optionnel.
 * Module UMD : render(slide, ctx) renvoie le HTML intérieur de la diapositive.
 */
(function (root, factory) {
  const gabarit = factory();
  if (typeof module === 'object' && module.exports) module.exports = gabarit;
  else {
    root.KitChartsGabarits = root.KitChartsGabarits || {};
    root.KitChartsGabarits['rangee-kpi'] = gabarit;
  }
})(globalThis, function () {
  function render(slide, ctx) {
    const e = (t) => ctx.esc(t == null ? '' : String(t));
    const subtitle = slide.subtitle ? `<p data-kc-role="note">${e(slide.subtitle)}</p>` : '';
    const charts = slide.charts || [];
    const slots = charts
      .map(
        (chart) => `<div class="kc-kpi-slot"><div class="kc-kpi-zoom">${chart || ''}</div></div>`
      )
      .join('');
    const comment =
      slide.comment && String(slide.comment).trim()
        ? `<p class="kc-comment" data-kc-role="text">${e(slide.comment)}</p>`
        : '';
    return (
      `<header class="kc-head"><h2 data-kc-role="title">${e(slide.title)}</h2>${subtitle}</header>` +
      `<div class="kc-slide-chart kc-slide-chart--kpi-row" data-kc-kpi-count="${charts.length}">${slots}</div>` +
      comment
    );
  }
  return { render };
});
