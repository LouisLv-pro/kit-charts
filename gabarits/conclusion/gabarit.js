/**
 * Gabarit « conclusion » : « À retenir » puis les actions.
 * Module UMD : render(slide, ctx) renvoie le HTML intérieur de la diapositive.
 */
(function (root, factory) {
  const gabarit = factory();
  if (typeof module === 'object' && module.exports) module.exports = gabarit;
  else {
    root.KitChartsGabarits = root.KitChartsGabarits || {};
    root.KitChartsGabarits.conclusion = gabarit;
  }
})(globalThis, function () {
  function render(slide, ctx) {
    const e = (t) => ctx.esc(t == null ? '' : String(t));
    const list = (texts) =>
      `<ol class="kc-struct-list">${texts.map((t) => `<li data-kc-role="text">${e(t)}</li>`).join('')}</ol>`;
    const items = slide.items || [];
    const actions = slide.actions || [];
    const columns = [];
    if (items.length) columns.push(`<div class="kc-struct-col">${list(items)}</div>`);
    if (actions.length) {
      const sub = items.length ? '<p class="kc-struct-sub" data-kc-role="text">Actions</p>' : '';
      columns.push(`<div class="kc-struct-col">${sub}${list(actions)}</div>`);
    }
    return `<div class="kc-struct"><h1 data-kc-role="title">${e(slide.title || 'À retenir')}</h1><div class="kc-struct-cols">${columns.join('')}</div></div>`;
  }
  return { render };
});
