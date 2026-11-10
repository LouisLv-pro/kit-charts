/**
 * Gabarit « intercalaire » : titre de section avec « Partie 2 sur 3 » ou « Annexe ».
 * Module UMD : render(slide, ctx) renvoie le HTML intérieur de la diapositive.
 */
(function (root, factory) {
  const gabarit = factory();
  if (typeof module === 'object' && module.exports) module.exports = gabarit;
  else {
    root.KitChartsGabarits = root.KitChartsGabarits || {};
    root.KitChartsGabarits.intercalaire = gabarit;
  }
})(globalThis, function () {
  function render(slide, ctx) {
    const e = (t) => ctx.esc(t == null ? '' : String(t));
    const title = slide.title || slide.sectionTitle || '';
    const part =
      slide.partLabel && slide.partLabel !== title
        ? `<p data-kc-role="text">${e(slide.partLabel)}</p>`
        : '';
    return `<div class="kc-struct">${part}<h1 data-kc-role="title">${e(title)}</h1></div>`;
  }
  return { render };
});
