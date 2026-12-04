/**
 * @file editor-appearance.js
 * @description Panneau Apparence, popover rapide et modale Réglages & Marque
 * (`window.KitChartsEditorAppearance`) : 6 styles Kit, 10 thèmes cognitifs avec couplage
 * automatique clair/sombre, couleurs de marque avec contrôle de contraste WCAG et logo data URI.
 */
(function () {
  'use strict';

  var STYLE_ORDER = [
    'editorial',
    'institutionnel',
    'suisse',
    'lisible',
    'projection',
    'observatoire'
  ];

  var THEME_META = [
    { id: 'colorbrewer-accessible', label: 'ColorBrewer Accessible', dark: false, badges: ['AA'] },
    { id: 'viridis-perceptual', label: 'Viridis Perceptuel', dark: false, badges: ['Perceptuel'] },
    { id: 'paul-tol-scientific', label: 'Paul Tol Scientifique', dark: false, badges: ['CUD'] },
    {
      id: 'tableau-stone-categorical',
      label: 'Tableau Stone',
      dark: false,
      badges: ['Catégoriel']
    },
    { id: 'okabe-ito-cud', label: 'Okabe-Ito CUD', dark: false, badges: ['CUD'] },
    {
      id: 'tufte-minimalist-executive',
      label: 'Tufte Exécutif',
      dark: false,
      badges: ['Sobriété']
    },
    { id: 'atkinson-hyperlegible', label: 'Atkinson Hyperlegible', dark: false, badges: ['AAA'] },
    { id: 'editorial-warm-paper', label: 'Éditorial Papier Chaud', dark: false, badges: ['AA'] },
    { id: 'nord-cognitive-dark', label: 'Nord Sombre', dark: true, badges: ['Sombre'] },
    { id: 'obsidian-okabe-dark', label: 'Obsidian Okabe', dark: true, badges: ['Sombre', 'CUD'] }
  ];

  var DARK_STYLES = { projection: true, observatoire: true };
  var lastLightStyle = 'editorial';
  var lastDarkStyle = 'projection';
  var lastLightTheme = 'colorbrewer-accessible';
  var lastDarkTheme = 'nord-cognitive-dark';

  var STYLE_ID = 'kc-ui-style-appearance';
  var MAX_LOGO_BYTES = 2 * 1024 * 1024;
  var ALLOWED_LOGO_TYPES = {
    'image/png': true,
    'image/svg+xml': true,
    'image/webp': true
  };

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      ':where(.kc-appear-section) { display: flex; flex-direction: column; gap: 8px; margin-bottom: 14px; }',
      ':where(.kc-appear-heading) { margin: 0; font-size: 0.78rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--kc-text-muted, #64748b); }',
      ':where(.kc-appear-grid) { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }',
      ':where(.kc-appear-list) { display: flex; flex-direction: column; gap: 6px; }',
      ':where(.kc-appear-card) { display: flex; flex-direction: column; gap: 4px; width: 100%; text-align: left; padding: 8px 10px; border: 1px solid var(--kc-border, #cbd5e1); border-radius: 8px; background: var(--kc-bg, #fff); color: inherit; cursor: pointer; font: inherit; min-block-size: 32px; }',
      ':where(.kc-appear-card[aria-pressed="true"]) { border-color: var(--kc-focal, #1d4ed8); box-shadow: inset 0 0 0 2px var(--kc-focal, #1d4ed8); }',
      ':where(.kc-appear-card__row) { display: flex; align-items: center; justify-content: space-between; gap: 6px; }',
      ':where(.kc-appear-card__name) { font-weight: 600; font-size: 0.84rem; }',
      ':where(.kc-appear-card__meta) { font-size: 0.74rem; color: var(--kc-text-muted, #64748b); line-height: 1.3; }',
      ':where(.kc-appear-badges) { display: flex; gap: 4px; flex-wrap: wrap; }',
      ':where(.kc-appear-badge) { font-size: 0.68rem; font-weight: 600; padding: 1px 5px; border-radius: 999px; border: 1px solid var(--kc-border-strong, #94a3b8); background: var(--kc-surface, #f1f5f9); }',
      ':where(.kc-appear-swatches) { display: inline-flex; align-items: center; gap: 3px; }',
      ':where(.kc-appear-swatch) { width: 12px; height: 12px; border-radius: 3px; border: 1px solid rgba(15, 23, 42, 0.25); display: inline-block; }',
      ':where(.kc-popover-appear) { display: flex; flex-direction: column; gap: 10px; min-width: 280px; max-width: 340px; padding: 10px; }',
      ':where(dialog.kc-dialog--brand) { max-width: min(94vw, 680px); max-height: 90vh; width: 100%; }',
      ':where(.kc-brand-grid) { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }',
      '@media (max-width: 600px) { :where(.kc-brand-grid) { grid-template-columns: 1fr; } }',
      ':where(.kc-color-input) { display: flex; align-items: center; gap: 6px; }',
      ':where(.kc-color-input input[type="color"]) { width: 34px; height: 32px; padding: 2px; border: 1px solid var(--kc-border-strong, #94a3b8); border-radius: 6px; background: transparent; cursor: pointer; flex-shrink: 0; }',
      ':where(.kc-color-input input[type="text"]) { flex: 1 1 auto; min-width: 0; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }',
      ':where(.kc-wcag-list) { display: flex; flex-direction: column; gap: 6px; margin-top: 8px; }',
      ':where(.kc-wcag-item) { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 8px; border-radius: 6px; border: 1px solid var(--kc-border, #cbd5e1); font-size: 0.8rem; }',
      ':where(.kc-logo-preview) { max-height: 56px; max-width: 180px; object-fit: contain; border: 1px solid var(--kc-border, #cbd5e1); border-radius: 6px; padding: 6px; background: var(--kc-surface, #f8fafc); }'
    ].join('\n');
    document.head.appendChild(style);
  }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === false || v === null || v === undefined) return;
        if (k === 'text') node.textContent = String(v);
        else if (k === 'class') node.className = String(v);
        else if (k === 'value') node.value = String(v);
        else if (k === 'checked') node.checked = Boolean(v);
        else if (k === 'disabled') node.disabled = Boolean(v);
        else node.setAttribute(k, String(v));
      });
    }
    if (children) {
      (Array.isArray(children) ? children : [children]).forEach(function (child) {
        if (child === null || child === undefined || child === false) return;
        node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
      });
    }
    return node;
  }

  function announceLive(msg) {
    var live = document.querySelector('[data-kc-live]');
    if (!live || !msg) return;
    live.textContent = '';
    setTimeout(function () {
      live.textContent = msg;
    }, 20);
  }

  function attachBackdropDismiss(dialog, onDismiss) {
    var downOutside = false;
    function isOutside(e) {
      if (e.target !== dialog) return false;
      var rect = dialog.getBoundingClientRect();
      return (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      );
    }
    dialog.addEventListener('pointerdown', function (e) {
      downOutside = isOutside(e);
    });
    dialog.addEventListener('pointerup', function (e) {
      if (downOutside && isOutside(e)) {
        downOutside = false;
        onDismiss();
      } else {
        downOutside = false;
      }
    });
  }

  function parseHex(hex) {
    var m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return null;
    var n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function relativeLuminance(rgb) {
    var lin = rgb.map(function (c) {
      var s = c / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  }

  function contrastRatio(hexA, hexB) {
    var a = parseHex(hexA);
    var b = parseHex(hexB);
    if (!a || !b) return null;
    var l1 = relativeLuminance(a);
    var l2 = relativeLuminance(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }

  function getThemesMap() {
    if (window.KitChartsTheme && window.KitChartsTheme.THEMES) {
      return window.KitChartsTheme.THEMES;
    }
    return {};
  }

  function isThemeDark(themeId) {
    var themes = getThemesMap();
    if (themes[themeId] && typeof themes[themeId].isDark === 'boolean') {
      return themes[themeId].isDark;
    }
    for (var i = 0; i < THEME_META.length; i += 1) {
      if (THEME_META[i].id === themeId) return THEME_META[i].dark;
    }
    return themeId === 'nord-cognitive-dark' || themeId === 'obsidian-okabe-dark';
  }

  function isStyleDark(styleId, stylesMap) {
    var meta = stylesMap && stylesMap[styleId];
    if (meta && meta.mode) return meta.mode === 'sombre';
    return Boolean(DARK_STYLES[styleId]);
  }

  function applyStyleSelection(styleId, ctx) {
    var store = ctx.store;
    var state = store.getState();
    var stylesCatalog = (store.getStylesCatalog && store.getStylesCatalog()) || { styles: {} };
    var stylesMap = stylesCatalog.styles || {};

    var nextDark = isStyleDark(styleId, stylesMap);
    var curTheme = state.theme || 'colorbrewer-accessible';
    var curThemeDark = isThemeDark(curTheme);

    if (nextDark) lastDarkStyle = styleId;
    else lastLightStyle = styleId;

    var nextTheme = curTheme;
    if (nextDark && !curThemeDark) {
      nextTheme = curTheme === 'okabe-ito-cud' ? 'obsidian-okabe-dark' : lastDarkTheme;
    } else if (!nextDark && curThemeDark) {
      nextTheme = styleId === 'lisible' ? 'atkinson-hyperlegible' : lastLightTheme;
    }

    if (isThemeDark(nextTheme)) lastDarkTheme = nextTheme;
    else lastLightTheme = nextTheme;

    store.commit(
      function (st) {
        st.style = styleId;
        st.theme = nextTheme;
      },
      'Changer de style (' + styleId + ')'
    );

    if (
      window.KitChartsDeckRender &&
      typeof window.KitChartsDeckRender.applyStyleAndTheme === 'function'
    ) {
      window.KitChartsDeckRender.applyStyleAndTheme(store, ctx.rootEl);
    }
    announceLive(
      'Style « ' + ((stylesMap[styleId] && stylesMap[styleId].name) || styleId) + ' » appliqué.'
    );
    if (typeof ctx.onChanged === 'function') ctx.onChanged();
  }

  function applyThemeSelection(themeId, ctx) {
    var store = ctx.store;
    var state = store.getState();
    var stylesCatalog = (store.getStylesCatalog && store.getStylesCatalog()) || { styles: {} };
    var stylesMap = stylesCatalog.styles || {};

    var nextDark = isThemeDark(themeId);
    var curStyle = state.style || 'editorial';
    var curStyleDark = isStyleDark(curStyle, stylesMap);

    if (nextDark) lastDarkTheme = themeId;
    else lastLightTheme = themeId;

    var nextStyle = curStyle;
    if (nextDark && !curStyleDark) {
      nextStyle = lastDarkStyle;
    } else if (!nextDark && curStyleDark) {
      nextStyle = lastLightStyle;
    }

    if (isStyleDark(nextStyle, stylesMap)) lastDarkStyle = nextStyle;
    else lastLightStyle = nextStyle;

    store.commit(
      function (st) {
        st.theme = themeId;
        st.style = nextStyle;
      },
      'Changer de thème (' + themeId + ')'
    );

    if (
      window.KitChartsDeckRender &&
      typeof window.KitChartsDeckRender.applyStyleAndTheme === 'function'
    ) {
      window.KitChartsDeckRender.applyStyleAndTheme(store, ctx.rootEl);
    }
    announceLive('Thème « ' + themeId + ' » appliqué.');
    if (typeof ctx.onChanged === 'function') ctx.onChanged();
  }

  function listStyles(store) {
    var sc = (store.getStylesCatalog && store.getStylesCatalog()) || { styles: {} };
    var map = sc.styles || {};
    var out = [];
    var seen = {};
    STYLE_ORDER.forEach(function (id) {
      seen[id] = true;
      out.push(
        map[id] || {
          id: id,
          name: id.charAt(0).toUpperCase() + id.slice(1),
          mode: DARK_STYLES[id] ? 'sombre' : 'clair',
          usage: ''
        }
      );
    });
    Object.keys(map).forEach(function (id) {
      if (!seen[id]) out.push(map[id]);
    });
    return out;
  }

  function buildThemeSwatches(themeId) {
    var themes = getThemesMap();
    var tok = themes[themeId];
    var colors = [];
    if (tok) {
      if (tok.bg) colors.push(tok.bg);
      if (Array.isArray(tok.palette)) {
        for (var i = 0; i < Math.min(4, tok.palette.length); i += 1) colors.push(tok.palette[i]);
      }
    }
    var wrap = el('span', { class: 'kc-appear-swatches', 'aria-hidden': 'true' });
    colors.forEach(function (c) {
      var dot = el('span', { class: 'kc-appear-swatch' });
      dot.style.backgroundColor = c;
      wrap.appendChild(dot);
    });
    return wrap;
  }

  /**
   * Rend l'onglet Apparence dans l'inspecteur latéral.
   * @param {HTMLElement} container
   * @param {{ store: any, rootEl: HTMLElement, onChanged?: () => void }} ctx
   */
  function renderPanel(container, ctx) {
    ensureStyles();
    if (!container || !ctx || !ctx.store) return;
    var state = ctx.store.getState();
    var styles = listStyles(ctx.store);

    // 1. Styles (6)
    var stylesGrid = el('div', { class: 'kc-appear-grid' });
    styles.forEach(function (s) {
      var badges = [
        el('span', { class: 'kc-appear-badge', text: s.mode === 'sombre' ? 'Sombre' : 'Clair' })
      ];
      if (s.minContrast >= 7) {
        badges.push(el('span', { class: 'kc-appear-badge', text: 'AAA 7:1' }));
      }
      var fontInfo =
        s.fonts && s.fonts.heading && s.fonts.body
          ? s.fonts.heading.family === s.fonts.body.family
            ? s.fonts.heading.family
            : s.fonts.heading.family + ' · ' + s.fonts.body.family
          : '';
      var btn = el(
        'button',
        {
          type: 'button',
          class: 'kc-appear-card',
          'data-style-id': s.id,
          'aria-pressed': String(state.style === s.id)
        },
        [
          el('div', { class: 'kc-appear-card__row' }, [
            el('span', { class: 'kc-appear-card__name', text: s.name || s.id }),
            el('span', { class: 'kc-appear-badges' }, badges)
          ]),
          fontInfo ? el('span', { class: 'kc-appear-card__meta', text: fontInfo }) : null,
          s.usage ? el('span', { class: 'kc-appear-card__meta', text: s.usage }) : null
        ]
      );
      btn.addEventListener('click', function () {
        applyStyleSelection(s.id, ctx);
        renderPanel(container, ctx);
      });
      stylesGrid.appendChild(btn);
    });

    // 2. Thèmes cognitifs (10)
    var themesList = el('div', { class: 'kc-appear-list' });
    THEME_META.forEach(function (t) {
      var btn = el(
        'button',
        {
          type: 'button',
          class: 'kc-appear-card',
          'data-theme-id': t.id,
          'aria-pressed': String(state.theme === t.id)
        },
        [
          el('div', { class: 'kc-appear-card__row' }, [
            el('span', { class: 'kc-appear-card__name', text: t.label }),
            buildThemeSwatches(t.id)
          ]),
          el(
            'div',
            { class: 'kc-appear-badges' },
            t.badges.map(function (b) {
              return el('span', { class: 'kc-appear-badge', text: b });
            })
          )
        ]
      );
      btn.addEventListener('click', function () {
        applyThemeSelection(t.id, ctx);
        renderPanel(container, ctx);
      });
      themesList.appendChild(btn);
    });

    // 3. Présentation & Marque
    var brandBtn = el('button', {
      type: 'button',
      class: 'kc-btn',
      text: 'Réglages de la présentation & Marque…'
    });
    brandBtn.addEventListener('click', function () {
      openBrandDialog(ctx);
    });

    var brandSummary =
      state.brand && state.brand.colors
        ? 'Couleurs de marque personnalisées actives' + (state.logoDataUri ? ' · Logo importé' : '')
        : state.logoDataUri
          ? 'Logo de marque importé'
          : 'Couleurs du thème cognitif actif';

    container.replaceChildren(
      el('section', { class: 'kc-appear-section' }, [
        el('h3', { class: 'kc-appear-heading', text: 'Style du diaporama (6)' }),
        stylesGrid
      ]),
      el('section', { class: 'kc-appear-section' }, [
        el('h3', { class: 'kc-appear-heading', text: 'Thème cognitif (10)' }),
        themesList
      ]),
      el('section', { class: 'kc-appear-section' }, [
        el('h3', { class: 'kc-appear-heading', text: 'Présentation & Marque' }),
        el('p', { class: 'kc-appear-card__meta', text: brandSummary }),
        brandBtn
      ])
    );
  }

  /**
   * Rend le menu rapide Apparence dans un `popover="auto"` de la barre d'outils.
   * @param {HTMLElement} container
   * @param {{ store: any, rootEl: HTMLElement, onChanged?: () => void }} ctx
   */
  function renderQuickPopover(container, ctx) {
    ensureStyles();
    if (!container || !ctx || !ctx.store) return;
    var state = ctx.store.getState();
    var styles = listStyles(ctx.store);

    var styleGrid = el('div', { class: 'kc-appear-grid' });
    styles.forEach(function (s) {
      var btn = el('button', {
        type: 'button',
        class: 'kc-btn kc-btn--sm',
        'data-style-id': s.id,
        'aria-pressed': String(state.style === s.id),
        text: (s.name || s.id) + (s.mode === 'sombre' ? ' (sombre)' : '')
      });
      btn.addEventListener('click', function () {
        applyStyleSelection(s.id, ctx);
        renderQuickPopover(container, ctx);
      });
      styleGrid.appendChild(btn);
    });

    var themeList = el('div', { class: 'kc-appear-list' });
    THEME_META.forEach(function (t) {
      var btn = el(
        'button',
        {
          type: 'button',
          class: 'kc-appear-card',
          'data-theme-id': t.id,
          'aria-pressed': String(state.theme === t.id)
        },
        [
          el('div', { class: 'kc-appear-card__row' }, [
            el('span', { class: 'kc-appear-card__name', text: t.label }),
            buildThemeSwatches(t.id)
          ])
        ]
      );
      btn.addEventListener('click', function () {
        applyThemeSelection(t.id, ctx);
        renderQuickPopover(container, ctx);
      });
      themeList.appendChild(btn);
    });

    var brandBtn = el('button', {
      type: 'button',
      class: 'kc-btn',
      text: 'Réglages & Marque…'
    });
    brandBtn.addEventListener('click', function () {
      var pop = container.closest ? container.closest('[popover]') : null;
      if (pop && typeof pop.hidePopover === 'function') {
        try {
          pop.hidePopover();
        } catch (e) {
          // ignore
        }
      }
      openBrandDialog(ctx);
    });

    container.replaceChildren(
      el('div', { class: 'kc-popover-appear' }, [
        el('div', { class: 'kc-appear-section' }, [
          el('h3', { class: 'kc-appear-heading', text: 'Style (6)' }),
          styleGrid
        ]),
        el('div', { class: 'kc-appear-section' }, [
          el('h3', { class: 'kc-appear-heading', text: 'Thème cognitif (10)' }),
          themeList
        ]),
        brandBtn
      ])
    );
  }

  var activeBrandDialog = null;

  /**
   * Ouvre la modale Réglages de la présentation & Marque.
   * @param {{ store: any, rootEl: HTMLElement, onChanged?: () => void }} ctx
   */
  function openBrandDialog(ctx) {
    ensureStyles();
    if (!ctx || !ctx.store) return;
    var store = ctx.store;
    var state = store.getState();

    if (activeBrandDialog) {
      try {
        activeBrandDialog.close();
      } catch (e) {
        // ignore
      }
      activeBrandDialog.remove();
    }

    var dialog = el('dialog', {
      class: 'kc-dialog kc-dialog--brand',
      'aria-labelledby': 'kc-brand-title',
      closedby: 'any'
    });
    activeBrandDialog = dialog;

    var titleInput = el('input', { type: 'text', value: state.title || '', required: 'required' });
    var subtitleInput = el('input', { type: 'text', value: state.subtitle || '' });
    var authorInput = el('input', { type: 'text', value: state.author || '' });
    var dateInput = el('input', { type: 'text', value: state.date || '' });
    var footerInput = el('input', {
      type: 'text',
      value: (state.brand && state.brand.footer) || state.footer || '',
      placeholder: 'Ex. Confidentiel — Direction Financière'
    });

    var existingColors = (state.brand && state.brand.colors) || null;
    var brandEnabled = Boolean(existingColors);
    var draftColors = {
      primary: (existingColors && existingColors.primary) || '#0E2A47',
      accent: (existingColors && existingColors.accent) || '#2563EB',
      text: (existingColors && existingColors.text) || '#0F172A',
      background: (existingColors && existingColors.background) || '#FFFFFF'
    };
    var draftLogoUri = state.logoDataUri || '';
    var logoErrorMsg = '';

    var enableBrandCheck = el('input', {
      type: 'checkbox',
      checked: brandEnabled
    });

    var colorFieldsBox = el('div', { class: 'kc-brand-grid' });
    var wcagBox = el('div', { class: 'kc-wcag-list', role: 'status', 'aria-live': 'polite' });

    function makeColorField(label, key) {
      var picker = el('input', {
        type: 'color',
        value: draftColors[key],
        'aria-label': label + ' (sélecteur)'
      });
      var hexInput = el('input', {
        type: 'text',
        value: draftColors[key],
        pattern: '^#[0-9A-Fa-f]{6}$',
        'aria-label': label + ' (code hexadécimal)'
      });
      picker.addEventListener('input', function () {
        draftColors[key] = picker.value.toUpperCase();
        hexInput.value = draftColors[key];
        renderWcag();
      });
      hexInput.addEventListener('input', function () {
        var v = hexInput.value.trim();
        if (/^#[0-9A-Fa-f]{6}$/.test(v)) {
          draftColors[key] = v.toUpperCase();
          picker.value = draftColors[key];
          renderWcag();
        }
      });
      return el('label', { class: 'kc-field' }, [
        el('span', { text: label }),
        el('div', { class: 'kc-color-input' }, [picker, hexInput])
      ]);
    }

    function wcagBadgeText(ratio) {
      if (ratio === null) return 'Invalide';
      var formatted = ratio.toFixed(1).replace('.', ',') + ':1';
      if (ratio >= 7) return formatted + ' · AAA ✓';
      if (ratio >= 4.5) return formatted + ' · AA ✓';
      return formatted + ' · Insuffisant (< 4,5:1)';
    }

    function renderWcag() {
      wcagBox.replaceChildren();
      colorFieldsBox.hidden = !enableBrandCheck.checked;
      wcagBox.hidden = !enableBrandCheck.checked;
      if (!enableBrandCheck.checked) return;

      var pairs = [
        ['Texte sur fond', draftColors.text, draftColors.background],
        ['Primaire sur fond', draftColors.primary, draftColors.background],
        ['Blanc sur primaire (aplats)', '#FFFFFF', draftColors.primary]
      ];
      pairs.forEach(function (pair) {
        var r = contrastRatio(pair[1], pair[2]);
        wcagBox.appendChild(
          el('div', { class: 'kc-wcag-item' }, [
            el('span', { text: pair[0] }),
            el('strong', { text: wcagBadgeText(r) })
          ])
        );
      });
    }

    colorFieldsBox.appendChild(makeColorField('Couleur primaire', 'primary'));
    colorFieldsBox.appendChild(makeColorField('Couleur d’accent', 'accent'));
    colorFieldsBox.appendChild(makeColorField('Couleur du texte', 'text'));
    colorFieldsBox.appendChild(makeColorField('Couleur de fond', 'background'));
    enableBrandCheck.addEventListener('change', renderWcag);

    // Logo PNG/SVG/WebP en data URI
    var logoInput = el('input', {
      type: 'file',
      accept: 'image/png,image/svg+xml,image/webp',
      'aria-label': 'Importer un logo PNG, SVG ou WebP'
    });
    var logoPreviewWrap = el('div', { class: 'kc-appear-card__row' });
    var logoStatus = el('span', { class: 'kc-appear-card__meta' });

    function renderLogoPreview() {
      logoPreviewWrap.replaceChildren();
      if (draftLogoUri) {
        var img = el('img', {
          class: 'kc-logo-preview',
          src: draftLogoUri,
          alt: 'Aperçu du logo de marque'
        });
        var removeBtn = el('button', {
          type: 'button',
          class: 'kc-btn kc-btn--sm kc-btn--danger',
          text: 'Retirer le logo'
        });
        removeBtn.addEventListener('click', function () {
          draftLogoUri = '';
          logoInput.value = '';
          logoErrorMsg = '';
          renderLogoPreview();
        });
        logoPreviewWrap.appendChild(img);
        logoPreviewWrap.appendChild(removeBtn);
      }
      logoStatus.textContent =
        logoErrorMsg ||
        (draftLogoUri ? 'Logo prêt (embarqué en data URI).' : 'Aucun logo importé.');
    }

    logoInput.addEventListener('change', function () {
      var file = logoInput.files && logoInput.files[0];
      if (!file) return;
      if (!ALLOWED_LOGO_TYPES[file.type]) {
        logoErrorMsg = 'Format non pris en charge : choisissez PNG, SVG ou WebP.';
        renderLogoPreview();
        return;
      }
      if (file.size > MAX_LOGO_BYTES) {
        logoErrorMsg = 'Fichier trop volumineux (maximum 2 Mo).';
        renderLogoPreview();
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        draftLogoUri = typeof reader.result === 'string' ? reader.result : '';
        logoErrorMsg = '';
        renderLogoPreview();
      };
      reader.onerror = function () {
        logoErrorMsg = 'Impossible de lire le fichier logo.';
        renderLogoPreview();
      };
      reader.readAsDataURL(file);
    });

    var closeBtn = el('button', {
      type: 'button',
      class: 'kc-btn kc-btn--sm',
      'aria-label': 'Fermer les réglages',
      text: '✕'
    });
    var cancelBtn = el('button', { type: 'button', class: 'kc-btn', text: 'Annuler' });
    var applyBtn = el('button', {
      type: 'button',
      class: 'kc-btn kc-btn--primary',
      text: 'Appliquer'
    });

    var body = el('div', { class: 'kc-dialog__body' }, [
      el('div', { class: 'kc-appear-section' }, [
        el('h3', { class: 'kc-appear-heading', text: 'Présentation' }),
        el('label', { class: 'kc-field' }, [el('span', { text: 'Titre' }), titleInput]),
        el('label', { class: 'kc-field' }, [el('span', { text: 'Sous-titre' }), subtitleInput]),
        el('div', { class: 'kc-brand-grid' }, [
          el('label', { class: 'kc-field' }, [el('span', { text: 'Auteur' }), authorInput]),
          el('label', { class: 'kc-field' }, [el('span', { text: 'Date' }), dateInput])
        ]),
        el('label', { class: 'kc-field' }, [el('span', { text: 'Pied de page' }), footerInput])
      ]),
      el('details', { class: 'kc-details', open: 'open' }, [
        el('summary', { text: 'Identité de marque & contraste WCAG' }),
        el('div', { class: 'kc-details__body' }, [
          el('label', { class: 'kc-appear-card__row' }, [
            el('span', { text: 'Utiliser des couleurs de marque personnalisées' }),
            enableBrandCheck
          ]),
          colorFieldsBox,
          wcagBox
        ])
      ]),
      el('details', { class: 'kc-details', open: draftLogoUri ? 'open' : false }, [
        el('summary', { text: 'Logo de marque (PNG, SVG, WebP)' }),
        el('div', { class: 'kc-details__body' }, [logoInput, logoPreviewWrap, logoStatus])
      ])
    ]);

    dialog.replaceChildren(
      el('div', { class: 'kc-dialog__header' }, [
        el('h2', {
          id: 'kc-brand-title',
          class: 'kc-dialog__title',
          text: 'Réglages de la présentation & Marque'
        }),
        closeBtn
      ]),
      body,
      el('div', { class: 'kc-dialog__footer' }, [
        el('span', {
          class: 'kc-sheet-status',
          text: 'Vérification WCAG 2.2 AA (4,5:1) / AAA (7:1)'
        }),
        el('div', { class: 'kc-dialog__actions' }, [cancelBtn, applyBtn])
      ])
    );
    document.body.appendChild(dialog);

    function closeDialog() {
      dialog.close('cancel');
    }

    closeBtn.addEventListener('click', closeDialog);
    cancelBtn.addEventListener('click', closeDialog);
    attachBackdropDismiss(dialog, closeDialog);

    applyBtn.addEventListener('click', function () {
      var nextTitle = titleInput.value.trim();
      if (!nextTitle) {
        titleInput.focus();
        return;
      }
      store.commit(function (st) {
        st.title = nextTitle;
        st.subtitle = subtitleInput.value.trim();
        st.author = authorInput.value.trim();
        st.date = dateInput.value.trim();
        var nextFooter = footerInput.value.trim();
        st.footer = nextFooter;
        if (enableBrandCheck.checked) {
          st.brand = Object.assign({}, st.brand || {}, {
            footer: nextFooter,
            colors: {
              primary: draftColors.primary,
              accent: draftColors.accent,
              text: draftColors.text,
              background: draftColors.background
            }
          });
        } else if (nextFooter) {
          st.brand = { footer: nextFooter };
        } else {
          st.brand = null;
        }
        var nextLogo = draftLogoUri || null;
        if (nextLogo !== (st.logoDataUri || null)) {
          st.logoDataUri = nextLogo;
          st.logoLightDataUri = null;
          st.logoDarkDataUri = null;
        }
      }, 'Mettre à jour les réglages et la marque');

      if (
        window.KitChartsDeckRender &&
        typeof window.KitChartsDeckRender.applyStyleAndTheme === 'function'
      ) {
        window.KitChartsDeckRender.applyStyleAndTheme(store, ctx.rootEl);
      }
      dialog.close('apply');
      announceLive('Réglages et marque appliqués.');
      if (typeof ctx.onChanged === 'function') ctx.onChanged();
    });

    dialog.addEventListener('close', function () {
      dialog.returnValue = '';
      if (activeBrandDialog === dialog) activeBrandDialog = null;
      dialog.remove();
    });

    renderWcag();
    renderLogoPreview();
    dialog.showModal();
  }

  window.KitChartsEditorAppearance = {
    renderPanel: renderPanel,
    renderQuickPopover: renderQuickPopover,
    openBrandDialog: openBrandDialog
  };
})();
