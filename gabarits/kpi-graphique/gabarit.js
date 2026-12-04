/**
 * Gabarit « kpi-graphique » : titre-constat, chiffre clé héros en ancre et graphique explicatif.
 * Module UMD : render(slide, ctx) renvoie le HTML intérieur de la diapositive.
 */
(function (root, factory) {
  const gabarit = factory();
  if (typeof module === 'object' && module.exports) module.exports = gabarit;
  else {
    root.KitChartsGabarits = root.KitChartsGabarits || {};
    root.KitChartsGabarits['kpi-graphique'] = gabarit;
  }
})(globalThis, function () {
  function render(slide, ctx) {
    const e = (t) => ctx.esc(t == null ? '' : String(t));
    const subtitle = slide.subtitle ? `<p data-kc-role="note">${e(slide.subtitle)}</p>` : '';
    const charts = slide.charts || [];
    const comment =
      slide.comment && String(slide.comment).trim()
        ? `<p class="kc-comment" data-kc-role="text">${e(slide.comment)}</p>`
        : '';
    return (
      `<header class="kc-head"><h2 data-kc-role="title">${e(slide.title)}</h2>${subtitle}</header>` +
      `<div class="kc-slide-chart kc-slide-chart--1 kc-kpi-hero"><div class="kc-chart-zoom">${charts[0] || ''}</div></div>` +
      `<div class="kc-slide-chart kc-slide-chart--2"><div class="kc-chart-zoom">${charts[1] || ''}</div></div>` +
      comment
    );
  }
  return { render };
});
