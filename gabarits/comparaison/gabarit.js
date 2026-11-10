/**
 * Gabarit « comparaison » : titre-constat et deux graphiques côte à côte, chacun avec sa légende.
 * Module UMD : render(slide, ctx) renvoie le HTML intérieur de la diapositive.
 */
(function (root, factory) {
  const gabarit = factory();
  if (typeof module === 'object' && module.exports) module.exports = gabarit;
  else {
    root.KitChartsGabarits = root.KitChartsGabarits || {};
    root.KitChartsGabarits.comparaison = gabarit;
  }
})(globalThis, function () {
  function render(slide, ctx) {
    const e = (t) => ctx.esc(t == null ? '' : String(t));
    const subtitle = slide.subtitle ? `<p data-kc-role="note">${e(slide.subtitle)}</p>` : '';
    const charts = slide.charts || [];
    const captions = slide.captions || [];
    const column = (i) =>
      `<p class="kc-compare-caption kc-compare-caption--${i + 1}" data-kc-role="text">${e(captions[i])}</p>` +
      `<div class="kc-slide-chart kc-slide-chart--${i + 1}"><div class="kc-chart-zoom">${charts[i] || ''}</div></div>`;
    const comment =
      slide.comment && String(slide.comment).trim()
        ? `<p class="kc-comment" data-kc-role="text">${e(slide.comment)}</p>`
        : '';
    return (
      `<header class="kc-head"><h2 data-kc-role="title">${e(slide.title)}</h2>${subtitle}</header>` +
      column(0) +
      column(1) +
      comment
    );
  }
  return { render };
});
