/**
 * Gabarit « couverture » : titre, sous-titre, auteur et date.
 * Module UMD : render(slide, ctx) renvoie le HTML intérieur de la diapositive.
 */
(function (root, factory) {
  const gabarit = factory();
  if (typeof module === 'object' && module.exports) module.exports = gabarit;
  else {
    root.KitChartsGabarits = root.KitChartsGabarits || {};
    root.KitChartsGabarits.couverture = gabarit;
  }
})(globalThis, function () {
  function render(slide, ctx) {
    const e = (t) => ctx.esc(t == null ? '' : String(t));
    const line = (cls, text) =>
      text ? `<p class="${cls}" data-kc-role="text">${e(text)}</p>` : '';
    const byline = [slide.author, slide.date].filter(Boolean).join(' · ');
    return (
      '<div class="kc-struct">' +
      `<h1 data-kc-role="title">${e(slide.title || slide.deckTitle)}</h1>` +
      line('kc-cover-subtitle', slide.subtitle) +
      line('kc-cover-byline', byline) +
      '</div>'
    );
  }
  return { render };
});
