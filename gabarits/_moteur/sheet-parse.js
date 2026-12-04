/**
 * @file sheet-parse.js
 * @description Fonctions pures d'analyse et de conversion entre le tableur (copier-coller Excel /
 * Google Sheets, nombres français, unités) et les formats de données des 73 templates `kit-charts`.
 * Compatible navigateur (`window.KitChartsSheetParse`) et Node (`module.exports`).
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.KitChartsSheetParse = api;
  }
})(
  typeof globalThis !== 'undefined'
    ? globalThis
    : typeof window !== 'undefined'
      ? window
      : typeof self !== 'undefined'
        ? self
        : this,
  function () {
    'use strict';

    var ALL_SPACES = /[\s\u00A0\u202F\u2009]+/g;
    var MINUS_RE = /^[-−–‒]/;
    var UNIT_SRC = '(?:%|‰|(?:k|K|M|Md|Mrd|G)?[€$£¥]|[A-Za-zµ°]{1,6}\\.?)';
    var NUMBER_RE = new RegExp(
      '^([-+\\u2212\\u2013\\u2012]?)\\s*([€$£¥])?\\s*(\\d[\\d.,\\s]*|[.,]\\d+)\\s*(' +
        UNIT_SRC +
        ')?$'
    );

    var KPI_FAMILY = '00-kpi-card';
    var TABLE_FAMILY = '09-tableaux-dataviz';
    var JSON_ONLY_TEMPLATES = {
      'sankey-diagram': true,
      treemap: true,
      sunburst: true,
      'choropleth-map': true,
      'bubble-map': true,
      'cartogram-tilegram': true,
      'gantt-progress': true,
      'alluvial-diagram': true,
      'chord-diagram': true,
      'arc-diagram': true,
      dendrogram: true,
      'node-link-network': true,
      'marimekko-chart': true,
      'table-hierarchical-tree': true
    };

    function deepClone(value) {
      if (value === undefined || value === null) return value;
      return JSON.parse(JSON.stringify(value));
    }

    function isEmpty(cell) {
      if (cell === null || cell === undefined) return true;
      return String(cell).replace(ALL_SPACES, '').length === 0;
    }

    /**
     * Convertit la partie numérique (séparateurs français ou anglais) en nombre JS.
     * @param {string} digits
     * @returns {number | null}
     */
    function digitsToNumber(digits) {
      var compact = digits.replace(ALL_SPACES, '');
      var lastComma = compact.lastIndexOf(',');
      var lastDot = compact.lastIndexOf('.');
      var integer = compact;
      var decimals = '';

      if (lastComma >= 0 && lastDot >= 0) {
        var at = Math.max(lastComma, lastDot);
        integer = compact.slice(0, at);
        decimals = compact.slice(at + 1);
      } else if (lastComma >= 0 || lastDot >= 0) {
        var sep = lastComma >= 0 ? ',' : '.';
        var parts = compact.split(sep);
        if (parts.length === 2) {
          integer = parts[0];
          decimals = parts[1];
        } else {
          var restValid = true;
          for (var i = 1; i < parts.length; i += 1) {
            if (parts[i].length !== 3) {
              restValid = false;
              break;
            }
          }
          if (!restValid) return null;
        }
      }

      var whole = integer.replace(/[.,]/g, '');
      if (!/^\d*$/.test(whole) || !/^\d*$/.test(decimals) || (whole === '' && decimals === '')) {
        return null;
      }
      var num = Number((whole || '0') + (decimals ? '.' + decimals : ''));
      return Number.isFinite(num) ? num : null;
    }

    /**
     * Lit un nombre saisi ou collé (`1 234,5`, `12,4 %`, `1 200 €`, `-3,2`, `(45)`, espaces
     * insécables `\u00A0` / `\u202F`). Retourne `{ value, unit }` ou `null`.
     * @param {unknown} raw
     * @returns {{ value: number, unit: string } | null}
     */
    function parseNumber(raw) {
      if (typeof raw === 'number') {
        return Number.isFinite(raw) ? { value: raw, unit: '' } : null;
      }
      if (typeof raw !== 'string') return null;
      var source = raw.replace(ALL_SPACES, ' ').trim();
      if (!source) return null;

      var negative = false;
      var bracketed = /^\((.*)\)$/.exec(source);
      if (bracketed) {
        negative = true;
        source = bracketed[1].trim();
      }

      var match = NUMBER_RE.exec(source);
      if (!match) return null;
      var sign = match[1];
      var prefix = match[2];
      var digits = match[3];
      var suffix = match[4];
      if (prefix && suffix) return null;

      var value = digitsToNumber(digits);
      if (value === null) return null;
      if (MINUS_RE.test(sign)) negative = !negative;
      var finalValue = negative ? (value === 0 ? 0 : -value) : value;
      return { value: finalValue, unit: suffix || prefix || '' };
    }

    /**
     * Formate un nombre au format français (virgule décimale, sans séparateur de milliers pour
     * rester directement éditable et collable dans Excel français).
     * @param {unknown} n
     * @returns {string}
     */
    function formatFrenchNumber(n) {
      if (n === null || n === undefined || n === '') return '';
      if (typeof n === 'number') {
        if (!Number.isFinite(n)) return '';
        return String(n).replace('.', ',');
      }
      var parsed = parseNumber(String(n));
      if (parsed) return String(parsed.value).replace('.', ',');
      return String(n);
    }

    /**
     * Découpe du texte tabulé (Excel / Google Sheets) en matrice de cellules.
     * Gère les guillemets, les guillemets doublés (`""`) et les retours à la ligne internes.
     * @param {string} text
     * @returns {string[][]}
     */
    function parseTSV(text) {
      if (text === null || text === undefined) return [];
      var source = String(text).replace(/\r\n?/g, '\n');
      if (!source) return [];
      var rows = [];
      var row = [];
      var cell = '';
      var quoted = false;

      for (var i = 0; i < source.length; i += 1) {
        var ch = source[i];
        if (quoted) {
          if (ch === '"' && source[i + 1] === '"') {
            cell += '"';
            i += 1;
          } else if (ch === '"') {
            quoted = false;
          } else {
            cell += ch;
          }
        } else if (ch === '"' && cell === '') {
          quoted = true;
        } else if (ch === '\t') {
          row.push(cell);
          cell = '';
        } else if (ch === '\n') {
          row.push(cell);
          rows.push(row);
          row = [];
          cell = '';
        } else {
          cell += ch;
        }
      }
      if (cell !== '' || row.length > 0) {
        row.push(cell);
        rows.push(row);
      }
      return rows;
    }

    /**
     * Sérialise une matrice 2D en texte tabulé (TSV) compatible Excel / Google Sheets français.
     * @param {Array<Array<unknown>>} matrix
     * @returns {string}
     */
    function toTSV(matrix) {
      if (!Array.isArray(matrix) || !matrix.length) return '';
      return matrix
        .map(function (row) {
          if (!Array.isArray(row)) return '';
          return row
            .map(function (val) {
              var s;
              if (val === null || val === undefined) s = '';
              else if (typeof val === 'number') s = formatFrenchNumber(val);
              else s = String(val);
              if (/[\t\n\r"]/.test(s)) {
                return '"' + s.replace(/"/g, '""') + '"';
              }
              return s;
            })
            .join('\t');
        })
        .join('\n');
    }

    /**
     * Détecte une unité commune (`%`, `€`, `k€`, `M€`...) partagée par toutes les valeurs non vides.
     * @param {Array<unknown>} values Liste plate ou matrice 2D
     * @returns {string}
     */
    function detectUnit(values) {
      if (!Array.isArray(values) || !values.length) return '';
      var flat = [];
      for (var i = 0; i < values.length; i += 1) {
        if (Array.isArray(values[i])) {
          for (var j = 0; j < values[i].length; j += 1) flat.push(values[i][j]);
        } else {
          flat.push(values[i]);
        }
      }
      var foundUnit = null;
      for (var k = 0; k < flat.length; k += 1) {
        if (isEmpty(flat[k])) continue;
        var parsed = parseNumber(flat[k]);
        if (!parsed) return '';
        if (foundUnit === null) foundUnit = parsed.unit;
        else if (parsed.unit !== foundUnit) return '';
      }
      return foundUnit || '';
    }

    function isLabels(cells) {
      var hasNonEmpty = false;
      for (var i = 0; i < cells.length; i += 1) {
        if (!isEmpty(cells[i])) {
          hasNonEmpty = true;
          if (parseNumber(cells[i]) !== null) return false;
        }
      }
      return hasNonEmpty;
    }

    /**
     * Repère si la première ligne et/ou la première colonne d'un bloc collé sont des en-têtes.
     * @param {string[][]} matrix
     * @returns {{ headerRow: boolean, headerColumn: boolean }}
     */
    function detectHeaders(matrix) {
      if (!Array.isArray(matrix) || !matrix.length) {
        return { headerRow: false, headerColumn: false };
      }
      var width = 0;
      for (var r = 0; r < matrix.length; r += 1) {
        if (Array.isArray(matrix[r]) && matrix[r].length > width) width = matrix[r].length;
      }
      var cellAt = function (ri, ci) {
        return matrix[ri] && matrix[ri][ci] !== undefined ? matrix[ri][ci] : '';
      };
      var sliceRow = function (ri, from) {
        var out = [];
        for (var ci = from; ci < width; ci += 1) out.push(cellAt(ri, ci));
        return out;
      };
      var sliceCol = function (ci, from) {
        var out = [];
        for (var ri = from; ri < matrix.length; ri += 1) out.push(cellAt(ri, ci));
        return out;
      };
      var rowGuess = matrix.length > 1 && isLabels(sliceRow(0, width > 1 ? 1 : 0));
      var headerColumn = width > 1 && isLabels(sliceCol(0, rowGuess ? 1 : 0));
      var headerRow = rowGuess && isLabels(sliceRow(0, headerColumn ? 1 : 0));
      return { headerRow: headerRow, headerColumn: headerColumn };
    }

    function cloneWithout(obj, omitKeys) {
      var out = {};
      if (!obj || typeof obj !== 'object') return out;
      var skip = {};
      for (var i = 0; i < omitKeys.length; i += 1) skip[omitKeys[i]] = true;
      Object.keys(obj).forEach(function (k) {
        if (!skip[k]) out[k] = deepClone(obj[k]);
      });
      return out;
    }

    function resolveTemplateDefaultData(templateId) {
      if (
        typeof window !== 'undefined' &&
        window.KitCharts &&
        templateId &&
        window.KitCharts[templateId] &&
        window.KitCharts[templateId].DEFAULT_DATA
      ) {
        return deepClone(window.KitCharts[templateId].DEFAULT_DATA);
      }
      return null;
    }

    function isXYDatasets(datasets) {
      if (!Array.isArray(datasets) || !datasets.length) return false;
      var foundPoint = false;
      for (var i = 0; i < datasets.length; i += 1) {
        var arr = datasets[i] && datasets[i].data;
        if (!Array.isArray(arr)) return false;
        for (var j = 0; j < arr.length; j += 1) {
          var pt = arr[j];
          if (pt === null || pt === undefined) continue;
          if (typeof pt !== 'object' || Array.isArray(pt)) return false;
          if (typeof pt.x !== 'number' && typeof pt.y !== 'number') return false;
          foundPoint = true;
        }
      }
      return foundPoint;
    }

    function isScalarDatasets(datasets) {
      if (!Array.isArray(datasets) || !datasets.length) return false;
      for (var i = 0; i < datasets.length; i += 1) {
        var arr = datasets[i] && datasets[i].data;
        if (!Array.isArray(arr)) return false;
        for (var j = 0; j < arr.length; j += 1) {
          var v = arr[j];
          if (v !== null && v !== undefined && typeof v !== 'number') return false;
        }
      }
      return true;
    }

    function extractFormattedData(chartEntry, templateId) {
      if (chartEntry && chartEntry.spec && chartEntry.spec.formattedData !== undefined) {
        if (chartEntry.spec.formattedData !== null) {
          return deepClone(chartEntry.spec.formattedData);
        }
      } else if (chartEntry && chartEntry.formattedData !== undefined) {
        if (chartEntry.formattedData !== null) {
          return deepClone(chartEntry.formattedData);
        }
      }
      return resolveTemplateDefaultData(templateId);
    }

    /**
     * Convertit une entrée graphique (`chartEntry`) en état de grille éditable pour le tableur.
     * @param {any} chartEntry
     * @param {any} [templateMeta]
     * @returns {{ mode: 'table'|'xy'|'kpi'|'json', headers: string[], rows: string[][], kpi: any, rawJson: string, meta: any }}
     */
    function chartToGrid(chartEntry, templateMeta) {
      var templateId =
        (chartEntry &&
          (chartEntry.templateId || (chartEntry.spec && chartEntry.spec.targetTemplateId))) ||
        (templateMeta && templateMeta.id) ||
        '';
      var family = (templateMeta && templateMeta.family) || '';
      var isKpi =
        family === KPI_FAMILY ||
        Boolean(templateMeta && templateMeta.isCard) ||
        templateId.indexOf('kpi-') === 0;
      var isTable =
        family === TABLE_FAMILY ||
        Boolean(templateMeta && templateMeta.isTable) ||
        templateId.indexOf('table-') === 0;

      var data = extractFormattedData(chartEntry, templateId);

      // 1. Cartes KPI (famille 00-kpi-card)
      if (isKpi) {
        var kpiBase =
          data && typeof data === 'object' && !Array.isArray(data)
            ? deepClone(data)
            : {
                title: 'Indicateur clé',
                value: 0,
                unit: '',
                delta: null,
                deltaLabel: '',
                metricType: 'gain',
                footnote: ''
              };
        return {
          mode: 'kpi',
          headers: [],
          rows: [],
          kpi: kpiBase,
          rawJson: JSON.stringify(kpiBase, null, 2),
          meta: { kind: 'kpi', templateId: templateId }
        };
      }

      // 2. Templates intrinsèquement arborescents / flux / géo -> JSON brut
      if (JSON_ONLY_TEMPLATES[templateId]) {
        var jsonPayload = data !== null && data !== undefined ? data : {};
        return {
          mode: 'json',
          headers: [],
          rows: [],
          kpi: null,
          rawJson: JSON.stringify(jsonPayload, null, 2),
          meta: { kind: 'json', templateId: templateId }
        };
      }

      // 3. Tableaux dataviz (09-tableaux-dataviz) ou données tabulaires directes
      if (isTable && data && typeof data === 'object') {
        // 3a. Matrice heatmap : columns: string[], rows: [{ id, label, values: number[] }]
        if (
          Array.isArray(data.columns) &&
          data.columns.length > 0 &&
          typeof data.columns[0] === 'string' &&
          Array.isArray(data.rows) &&
          data.rows.length > 0 &&
          data.rows[0] &&
          Array.isArray(data.rows[0].values)
        ) {
          var hmHeaders = ['Ligne'].concat(data.columns.map(String));
          var hmRows = data.rows.map(function (r) {
            var vals = Array.isArray(r.values) ? r.values : [];
            return [String(r.label || r.id || '')].concat(
              vals.map(function (v) {
                return v === null || v === undefined ? '' : formatFrenchNumber(v);
              })
            );
          });
          return {
            mode: 'table',
            headers: hmHeaders,
            rows: hmRows,
            kpi: null,
            rawJson: JSON.stringify(data, null, 2),
            meta: {
              kind: 'heatmap-table',
              templateId: templateId,
              rowIds: data.rows.map(function (r) {
                return r.id || '';
              }),
              extra: cloneWithout(data, ['columns', 'rows'])
            }
          };
        }

        // 3b. Tableau à colonnes objets : columns: [{ key, label, ... }], rows: [{ [key]: val }]
        if (
          Array.isArray(data.columns) &&
          data.columns.length > 0 &&
          typeof data.columns[0] === 'object' &&
          Array.isArray(data.rows)
        ) {
          var editableCols = data.columns.filter(function (col) {
            if (!col || !col.key) return false;
            var hasScalar = data.rows.some(function (row) {
              if (!row || !(col.key in row)) return false;
              var v = row[col.key];
              return typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';
            });
            return hasScalar;
          });
          if (editableCols.length > 0) {
            var objHeaders = editableCols.map(function (col) {
              return String(col.label || col.key);
            });
            var objRows = data.rows.map(function (row) {
              return editableCols.map(function (col) {
                var v = row[col.key];
                if (v === null || v === undefined) return '';
                if (typeof v === 'number') return formatFrenchNumber(v);
                return String(v);
              });
            });
            return {
              mode: 'table',
              headers: objHeaders,
              rows: objRows,
              kpi: null,
              rawJson: JSON.stringify(data, null, 2),
              meta: {
                kind: 'object-table',
                templateId: templateId,
                allColumns: deepClone(data.columns),
                editableKeys: editableCols.map(function (c) {
                  return c.key;
                }),
                rowExtras: data.rows.map(function (r) {
                  return deepClone(r);
                }),
                extra: cloneWithout(data, ['columns', 'rows'])
              }
            };
          }
        }

        // 3c. Tableau simple { headers, rows }
        if (Array.isArray(data.headers) && Array.isArray(data.rows)) {
          return {
            mode: 'table',
            headers: data.headers.map(String),
            rows: data.rows.map(function (row) {
              return Array.isArray(row)
                ? row.map(function (v) {
                    return typeof v === 'number'
                      ? formatFrenchNumber(v)
                      : String(v == null ? '' : v);
                  })
                : [];
            }),
            kpi: null,
            rawJson: JSON.stringify(data, null, 2),
            meta: {
              kind: 'plain-table',
              templateId: templateId,
              extra: cloneWithout(data, ['headers', 'rows'])
            }
          };
        }
      }

      // 4. Graphiques XY / Bulles ({ datasets: [{ data: [{ x, y, r|z, label }] }] })
      if (data && typeof data === 'object' && isXYDatasets(data.datasets)) {
        var datasetsXY = data.datasets;
        var multiSeries = datasetsXY.length > 1;
        var hasLabel = false;
        var sizeKey = null;
        for (var s = 0; s < datasetsXY.length; s += 1) {
          var pts = datasetsXY[s].data || [];
          for (var p = 0; p < pts.length; p += 1) {
            var pt = pts[p];
            if (!pt) continue;
            if (pt.label !== undefined && pt.label !== '') hasLabel = true;
            if (!sizeKey && typeof pt.z === 'number') sizeKey = 'z';
            else if (!sizeKey && typeof pt.r === 'number') sizeKey = 'r';
          }
        }
        var xyHeaders = [];
        if (multiSeries) xyHeaders.push('Série');
        if (hasLabel) xyHeaders.push('Libellé');
        xyHeaders.push('X', 'Y');
        if (sizeKey) xyHeaders.push('Taille');

        var xyRows = [];
        datasetsXY.forEach(function (ds, dsIdx) {
          var seriesName = String(ds.label || 'Série ' + (dsIdx + 1));
          (ds.data || []).forEach(function (pt) {
            if (!pt) return;
            var r = [];
            if (multiSeries) r.push(seriesName);
            if (hasLabel) r.push(pt.label !== undefined ? String(pt.label) : '');
            r.push(
              pt.x === null || pt.x === undefined ? '' : formatFrenchNumber(pt.x),
              pt.y === null || pt.y === undefined ? '' : formatFrenchNumber(pt.y)
            );
            if (sizeKey) {
              var sv = pt[sizeKey];
              r.push(sv === null || sv === undefined ? '' : formatFrenchNumber(sv));
            }
            xyRows.push(r);
          });
        });

        return {
          mode: 'xy',
          headers: xyHeaders,
          rows: xyRows,
          kpi: null,
          rawJson: JSON.stringify(data, null, 2),
          meta: {
            kind: 'xy',
            templateId: templateId,
            multiSeries: multiSeries,
            hasLabel: hasLabel,
            sizeKey: sizeKey,
            datasetMeta: datasetsXY.map(function (ds) {
              return cloneWithout(ds, ['data']);
            }),
            extra: cloneWithout(data, ['datasets'])
          }
        };
      }

      // 5. Graphiques catégoriels standards ({ labels, datasets: [{ label, data: number[] }] })
      if (
        data &&
        typeof data === 'object' &&
        Array.isArray(data.labels) &&
        isScalarDatasets(data.datasets)
      ) {
        var catDatasets = data.datasets;
        var catHeaders = ['Catégorie'].concat(
          catDatasets.map(function (ds, idx) {
            return String(ds.label || 'Série ' + (idx + 1));
          })
        );
        var catRows = data.labels.map(function (lbl, rIdx) {
          var row = [String(lbl === null || lbl === undefined ? '' : lbl)];
          for (var c = 0; c < catDatasets.length; c += 1) {
            var val = catDatasets[c].data[rIdx];
            row.push(val === null || val === undefined ? '' : formatFrenchNumber(val));
          }
          return row;
        });
        return {
          mode: 'table',
          headers: catHeaders,
          rows: catRows,
          kpi: null,
          rawJson: JSON.stringify(data, null, 2),
          meta: {
            kind: 'categorical',
            templateId: templateId,
            datasetMeta: catDatasets.map(function (ds) {
              return cloneWithout(ds, ['data', 'label']);
            }),
            extra: cloneWithout(data, ['labels', 'datasets'])
          }
        };
      }

      // 6. Données absentes sur un template catégoriel classique -> petite grille prête à l'emploi
      if (data === null || data === undefined) {
        var starter = {
          labels: ['Catégorie A', 'Catégorie B', 'Catégorie C'],
          datasets: [{ label: 'Série 1', data: [42, 68, 55] }]
        };
        return {
          mode: 'table',
          headers: ['Catégorie', 'Série 1'],
          rows: [
            ['Catégorie A', '42'],
            ['Catégorie B', '68'],
            ['Catégorie C', '55']
          ],
          kpi: null,
          rawJson: JSON.stringify(starter, null, 2),
          meta: { kind: 'categorical', templateId: templateId, datasetMeta: [{}], extra: {} }
        };
      }

      // 7. Repli JSON brut pour toute structure spécifique (waterfall, candlestick, boxplot, etc.)
      return {
        mode: 'json',
        headers: [],
        rows: [],
        kpi: null,
        rawJson: JSON.stringify(data, null, 2),
        meta: { kind: 'json', templateId: templateId }
      };
    }

    function parseCellToNumberOrNull(cell) {
      if (isEmpty(cell)) return null;
      var parsed = parseNumber(cell);
      return parsed ? parsed.value : null;
    }

    /**
     * Reconstruit un objet `formattedData` propre depuis l'état de la grille sans muter `chartEntry`.
     * @param {any} chartEntry
     * @param {{ mode: 'table'|'xy'|'kpi'|'json', headers?: string[], rows?: string[][], kpi?: any, rawJson?: string, meta?: any }} gridState
     * @returns {any}
     */
    function gridToChart(chartEntry, gridState) {
      if (!gridState || typeof gridState !== 'object') return null;
      var mode = gridState.mode;
      var meta = gridState.meta || {};

      if (mode === 'json') {
        var text = typeof gridState.rawJson === 'string' ? gridState.rawJson.trim() : '';
        if (!text) return {};
        return JSON.parse(text);
      }

      if (mode === 'kpi') {
        var kpiOut = deepClone(gridState.kpi || {});
        ['value', 'delta', 'target', 'benchmark', 'maxScale'].forEach(function (field) {
          if (kpiOut[field] === '' || kpiOut[field] === undefined) {
            if (field !== 'value') delete kpiOut[field];
          } else if (typeof kpiOut[field] === 'string') {
            var p = parseNumber(kpiOut[field]);
            if (p) kpiOut[field] = p.value;
          }
        });
        if (typeof kpiOut.value !== 'number' || !Number.isFinite(kpiOut.value)) {
          kpiOut.value = 0;
        }
        return kpiOut;
      }

      var headers = Array.isArray(gridState.headers) ? gridState.headers : [];
      var rows = Array.isArray(gridState.rows) ? gridState.rows : [];

      if (mode === 'xy') {
        var multiSeries = Boolean(meta.multiSeries);
        var hasLabel = Boolean(meta.hasLabel);
        var sizeKey = meta.sizeKey || null;
        var colOffset = 0;
        var seriesCol = multiSeries ? colOffset++ : -1;
        var labelCol = hasLabel ? colOffset++ : -1;
        var xCol = colOffset++;
        var yCol = colOffset++;
        var sizeCol = sizeKey ? colOffset : -1;

        var grouped = {};
        var order = [];
        var fallbackLabel =
          (meta.datasetMeta && meta.datasetMeta[0] && meta.datasetMeta[0].label) || 'Série 1';

        rows.forEach(function (r) {
          if (!Array.isArray(r)) return;
          var xVal = parseCellToNumberOrNull(r[xCol]);
          var yVal = parseCellToNumberOrNull(r[yCol]);
          if (xVal === null && yVal === null) return;
          var sName =
            seriesCol >= 0 && !isEmpty(r[seriesCol]) ? String(r[seriesCol]).trim() : fallbackLabel;
          if (!grouped[sName]) {
            grouped[sName] = [];
            order.push(sName);
          }
          var pt = { x: xVal !== null ? xVal : 0, y: yVal !== null ? yVal : 0 };
          if (sizeCol >= 0) {
            var sVal = parseCellToNumberOrNull(r[sizeCol]);
            pt[sizeKey] = sVal !== null ? sVal : 1;
          }
          if (labelCol >= 0 && !isEmpty(r[labelCol])) {
            pt.label = String(r[labelCol]).trim();
          }
          grouped[sName].push(pt);
        });

        var xyDatasets = order.map(function (name, idx) {
          var base =
            meta.datasetMeta && meta.datasetMeta[idx] ? deepClone(meta.datasetMeta[idx]) : {};
          base.label = name;
          base.data = grouped[name];
          return base;
        });
        if (!xyDatasets.length) {
          xyDatasets.push({ label: fallbackLabel, data: [] });
        }
        var xyOut = deepClone(meta.extra || {});
        xyOut.datasets = xyDatasets;
        return xyOut;
      }

      // Mode 'table'
      if (meta.kind === 'heatmap-table') {
        var hmOut = deepClone(meta.extra || {});
        hmOut.columns = headers.slice(1).map(function (h, i) {
          return String(h || 'Col ' + (i + 1));
        });
        hmOut.rows = rows.map(function (r, idx) {
          var label = String((r && r[0]) || 'Ligne ' + (idx + 1));
          var id = (meta.rowIds && meta.rowIds[idx]) || 'row-' + (idx + 1);
          var values = [];
          for (var c = 1; c < headers.length; c += 1) {
            var num = parseCellToNumberOrNull(r && r[c]);
            values.push(num !== null ? num : 0);
          }
          return { id: id, label: label, values: values };
        });
        return hmOut;
      }

      if (meta.kind === 'object-table') {
        var otOut = deepClone(meta.extra || {});
        var editableKeys = Array.isArray(meta.editableKeys) ? meta.editableKeys : [];
        var allColumns = Array.isArray(meta.allColumns) ? deepClone(meta.allColumns) : [];
        // Synchroniser les libellés de colonnes modifiés dans l'en-tête
        editableKeys.forEach(function (key, idx) {
          var colDef = allColumns.find(function (c) {
            return c.key === key;
          });
          if (colDef && headers[idx] !== undefined && String(headers[idx]).trim() !== '') {
            colDef.label = String(headers[idx]).trim();
          }
        });
        // Si de nouvelles colonnes ont été ajoutées au-delà des colonnes éditables
        for (var extraC = editableKeys.length; extraC < headers.length; extraC += 1) {
          var newKey = 'col_' + (extraC + 1);
          editableKeys.push(newKey);
          allColumns.push({
            key: newKey,
            label: String(headers[extraC] || 'Colonne ' + (extraC + 1)),
            align: 'right'
          });
        }
        var colFormatByKey = {};
        allColumns.forEach(function (c) {
          colFormatByKey[c.key] = c.format || '';
        });

        otOut.columns = allColumns;
        otOut.rows = rows.map(function (r, rIdx) {
          var rowObj =
            meta.rowExtras && meta.rowExtras[rIdx] ? deepClone(meta.rowExtras[rIdx]) : {};
          editableKeys.forEach(function (key, cIdx) {
            var rawCell = r && r[cIdx] !== undefined ? String(r[cIdx]) : '';
            var origVal = rowObj[key];
            var fmt = colFormatByKey[key];
            var expectsNum =
              typeof origVal === 'number' ||
              fmt === 'number' ||
              fmt === 'currency' ||
              fmt === 'percent' ||
              fmt === 'delta' ||
              fmt === 'bar_in_cell' ||
              fmt === 'score_bar';
            if (expectsNum) {
              var parsed = parseNumber(rawCell);
              rowObj[key] = parsed ? parsed.value : isEmpty(rawCell) ? 0 : rawCell;
            } else {
              rowObj[key] = rawCell;
            }
          });
          return rowObj;
        });
        return otOut;
      }

      if (meta.kind === 'plain-table') {
        var ptOut = deepClone(meta.extra || {});
        ptOut.headers = headers.map(String);
        ptOut.rows = rows.map(function (r) {
          return Array.isArray(r) ? r.map(String) : [];
        });
        return ptOut;
      }

      // Par défaut : catégoriel Chart.js ({ labels, datasets })
      var colCount = Math.max(2, headers.length);
      var labels = [];
      var filteredRows = [];
      for (var ri = 0; ri < rows.length; ri += 1) {
        var rowArr = Array.isArray(rows[ri]) ? rows[ri] : [];
        var allEmpty = true;
        for (var ci = 0; ci < colCount; ci += 1) {
          if (!isEmpty(rowArr[ci])) {
            allEmpty = false;
            break;
          }
        }
        if (allEmpty) continue;
        labels.push(String(rowArr[0] === undefined || rowArr[0] === null ? '' : rowArr[0]));
        filteredRows.push(rowArr);
      }

      var datasets = [];
      for (var sIdx = 1; sIdx < colCount; sIdx += 1) {
        var dsMeta =
          meta.datasetMeta && meta.datasetMeta[sIdx - 1]
            ? deepClone(meta.datasetMeta[sIdx - 1])
            : {};
        var dsData = filteredRows.map(function (rowArr) {
          return parseCellToNumberOrNull(rowArr[sIdx]);
        });
        dsMeta.label =
          headers[sIdx] !== undefined && String(headers[sIdx]).trim() !== ''
            ? String(headers[sIdx]).trim()
            : 'Série ' + sIdx;
        dsMeta.data = dsData;
        datasets.push(dsMeta);
      }

      var out = deepClone(meta.extra || {});
      out.labels = labels;
      out.datasets = datasets;
      return out;
    }

    return {
      parseNumber: parseNumber,
      formatFrenchNumber: formatFrenchNumber,
      parseTSV: parseTSV,
      toTSV: toTSV,
      detectUnit: detectUnit,
      detectHeaders: detectHeaders,
      chartToGrid: chartToGrid,
      gridToChart: gridToChart,
      isEmpty: isEmpty
    };
  }
);
