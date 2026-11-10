/* global window, Chart */
/* Réglages Chart.js communs aux maquettes (lus dans window.KC_DIRECTION). Ils ne touchent ni aux
   données, ni à l'axe à zéro, ni aux couleurs de polarité : seulement la typographie, les
   graduations, la grille et les titres d'axe redondants avec le sous-titre de la diapositive. */
(function () {
  if (typeof Chart === 'undefined') return;
  var cfg = window.KC_DIRECTION || {};
  Chart.register({
    id: 'kcDirection',
    beforeInit: function (chart) {
      var o = chart.config.options || (chart.config.options = {});
      o.locale = 'fr-FR';
      o.maintainAspectRatio = false;
      var scales = o.scales || {};
      Object.keys(scales).forEach(function (k) {
        var s = scales[k];
        if (!s || typeof s !== 'object') return;
        // Le sous-titre de la diapositive porte déjà l'unité : le titre d'axe (souvent le nom
        // brut de la colonne, « ca_2026 ») est retiré.
        s.title = Object.assign({}, s.title, { display: false });
        s.ticks = Object.assign({}, s.ticks);
        s.ticks.font = Object.assign({}, s.ticks.font, {
          family: cfg.font,
          size: cfg.tick || 12,
          weight: 400
        });
        if (cfg.tickColor) s.ticks.color = cfg.tickColor;
        // Axe de valeur : nombres à la française (1,7 et non 1.7 ; jamais 3.8000000000000007).
        var valueAxis = o.indexAxis === 'y' ? 'x' : 'y';
        var isValue = k === valueAxis && (!s.type || s.type === 'linear');
        if (isValue) {
          s.ticks.callback = function (v) {
            return typeof v === 'number'
              ? v.toLocaleString('fr-FR', { maximumFractionDigits: 2 })
              : v;
          };
        }
        if (s.grid) {
          s.grid = Object.assign({}, s.grid);
          if (cfg.grid) s.grid.color = cfg.grid;
          if (cfg.gridX === false && (k === 'x' || k === 'xAxis')) s.grid.display = false;
        }
        s.border = Object.assign({}, s.border, { display: cfg.axisLine !== false });
      });
      var plugins = o.plugins || (o.plugins = {});
      if (plugins.legend && plugins.legend.labels) {
        plugins.legend.labels.font = Object.assign({}, plugins.legend.labels.font, {
          family: cfg.font,
          size: cfg.tick || 12
        });
      }
      if (cfg.squareBars && chart.config.type === 'bar') {
        (chart.config.data.datasets || []).forEach(function (d) {
          d.borderRadius = 0;
        });
      }
    }
  });
})();
