/**
 * @file gabarits/_moteur/editor-filmstrip.js
 * Pellicule des diapositives (.kc-deck-list) : boutons [data-kc-goto="n"] au texte strict "n. Titre",
 * pastilles discrètes hors bouton (gabarit / clé / masquée / alerte), réordonnancement drag & drop
 * et Alt+Flèche haut/bas, et barre d'actions en bas de pellicule.
 * Expose window.KitChartsEditorFilmstrip.
 */
(function (root) {
  'use strict';

  const GABARIT_LABELS = {
    couverture: 'Couverture',
    resume: 'Résumé',
    sommaire: 'Sommaire',
    intercalaire: 'Intercalaire',
    conclusion: 'Conclusion',
    graphique: 'Graphique',
    'graphique-commentaire': 'Graphique + texte',
    comparaison: 'Comparaison',
    'chiffre-cle': 'Chiffre-clé',
    'rangee-kpi': 'Rangée KPI',
    'kpi-graphique': 'KPI + graphique',
    tableau: 'Tableau'
  };

  function init(ctx) {
    const store = ctx.store || null;
    const rootEl = ctx.rootEl;
    const getCurrentIndex = ctx.getCurrentIndex;
    const onSelect = ctx.onSelect || function () {};
    const onAction = ctx.onAction || function () {};
    const getIssues =
      ctx.getIssues ||
      function () {
        if (
          store &&
          root.KitChartsEditorChecks &&
          typeof root.KitChartsEditorChecks.auditDeck === 'function'
        ) {
          return root.KitChartsEditorChecks.auditDeck(
            store.getState(),
            rootEl,
            typeof store.getCatalog === 'function' ? store.getCatalog() : null
          );
        }
        return [];
      };

    const listEl = rootEl.querySelector('.kc-deck-list');
    if (!listEl) {
      return { render: function () {} };
    }

    let olEl = listEl.querySelector('ol');
    if (!olEl) {
      olEl = document.createElement('ol');
      listEl.appendChild(olEl);
    }

    let actionsBar = null;
    let hideBtn = null;
    let deleteBtn = null;
    let dragFromIndex = -1;

    function buildActionsBar() {
      if (!store) return;
      if (listEl.querySelector('.kc-film-actions')) {
        actionsBar = listEl.querySelector('.kc-film-actions');
        return;
      }
      actionsBar = document.createElement('div');
      actionsBar.className = 'kc-film-actions';
      actionsBar.setAttribute('role', 'toolbar');
      actionsBar.setAttribute('aria-label', 'Actions sur la diapositive');

      const defs = [
        { id: 'add', label: '+ Ajouter', title: 'Ajouter une diapositive' },
        { id: 'duplicate', label: 'Dupliquer', title: 'Dupliquer la diapositive courante' },
        { id: 'copy-json', label: 'Copier JSON', title: 'Copier la diapositive en JSON' },
        { id: 'paste-json', label: 'Coller JSON', title: 'Coller un fragment JSON' },
        {
          id: 'toggle-hide',
          label: 'Masquer',
          title: 'Masquer ou afficher en présentation et PDF'
        },
        {
          id: 'delete',
          label: 'Supprimer',
          title: 'Supprimer la diapositive courante',
          danger: true
        }
      ];

      defs.forEach(function (d) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'kc-film-action-btn' + (d.danger ? ' kc-film-action-btn--danger' : '');
        btn.textContent = d.label;
        btn.title = d.title;
        btn.setAttribute('data-kc-film-action', d.id);
        btn.addEventListener('click', function () {
          onAction(d.id, { slideIndex: getCurrentIndex() });
        });
        if (d.id === 'toggle-hide') hideBtn = btn;
        if (d.id === 'delete') deleteBtn = btn;
        actionsBar.appendChild(btn);
      });

      listEl.appendChild(actionsBar);
    }

    // --- Drag & drop pour réordonner ----------------------------------------------------------
    function clearDropIndicators() {
      const items = olEl.querySelectorAll('.kc-drop-before, .kc-drop-after, .kc-dragging');
      for (let i = 0; i < items.length; i++) {
        items[i].classList.remove('kc-drop-before', 'kc-drop-after', 'kc-dragging');
      }
    }

    if (store) {
      olEl.addEventListener('dragstart', function (e) {
        const li =
          e.target && e.target.closest ? e.target.closest('li[data-kc-slide-index]') : null;
        if (!li) return;
        dragFromIndex = Number(li.getAttribute('data-kc-slide-index'));
        li.classList.add('kc-dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', String(dragFromIndex));
        }
      });

      olEl.addEventListener('dragover', function (e) {
        if (dragFromIndex < 0) return;
        const li =
          e.target && e.target.closest ? e.target.closest('li[data-kc-slide-index]') : null;
        if (!li) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
        const items = olEl.querySelectorAll('.kc-drop-before, .kc-drop-after');
        for (let i = 0; i < items.length; i++) {
          items[i].classList.remove('kc-drop-before', 'kc-drop-after');
        }
        const rect = li.getBoundingClientRect();
        const after = e.clientY > rect.top + rect.height / 2;
        li.classList.add(after ? 'kc-drop-after' : 'kc-drop-before');
      });

      olEl.addEventListener('dragleave', function (e) {
        const li =
          e.target && e.target.closest ? e.target.closest('li[data-kc-slide-index]') : null;
        if (li) li.classList.remove('kc-drop-before', 'kc-drop-after');
      });

      olEl.addEventListener('dragend', function () {
        dragFromIndex = -1;
        clearDropIndicators();
      });

      olEl.addEventListener('drop', function (e) {
        if (dragFromIndex < 0) return;
        e.preventDefault();
        const li =
          e.target && e.target.closest ? e.target.closest('li[data-kc-slide-index]') : null;
        const from = dragFromIndex;
        dragFromIndex = -1;
        if (!li) {
          clearDropIndicators();
          return;
        }
        const targetIdx = Number(li.getAttribute('data-kc-slide-index'));
        const after = li.classList.contains('kc-drop-after');
        clearDropIndicators();
        if (!Number.isFinite(targetIdx) || targetIdx < 0) return;
        let to = after ? targetIdx + 1 : targetIdx;
        if (from < to) to -= 1;
        if (to !== from) {
          onAction('move', { from, to });
        }
      });
    }

    // --- Clic sur [data-kc-goto] --------------------------------------------------------------
    olEl.addEventListener('click', function (e) {
      const btn = e.target && e.target.closest ? e.target.closest('[data-kc-goto]') : null;
      if (!btn) return;
      const num = Number(btn.getAttribute('data-kc-goto'));
      if (Number.isFinite(num) && num >= 1) onSelect(num - 1);
    });

    function render() {
      if (!store) return;
      const state = store.getState();
      const slides = Array.isArray(state.slides) ? state.slides : [];
      const curIdx = getCurrentIndex();
      const issues = getIssues() || [];

      const issuesBySlide = new Map();
      for (let i = 0; i < issues.length; i++) {
        const iss = issues[i];
        const idx = typeof iss.slideIndex === 'number' ? iss.slideIndex : -1;
        if (idx < 0) continue;
        const entry = issuesBySlide.get(idx) || { errors: 0, warnings: 0, messages: [] };
        if (iss.severity === 'error') entry.errors += 1;
        else entry.warnings += 1;
        entry.messages.push(iss.message);
        issuesBySlide.set(idx, entry);
      }

      // Section unique éventuelle
      const secHeading = listEl.querySelector('.kc-deck-section');
      if (state.singleSection) {
        if (secHeading) secHeading.textContent = state.singleSection;
      } else if (secHeading) {
        secHeading.remove();
      }

      const activeEl = document.activeElement;
      const focusedGoto =
        activeEl && olEl.contains(activeEl) && activeEl.matches('[data-kc-goto]')
          ? Number(activeEl.getAttribute('data-kc-goto'))
          : -1;

      const frag = document.createDocumentFragment();
      for (let i = 0; i < slides.length; i++) {
        const s = slides[i];
        const n = i + 1;
        const li = document.createElement('li');
        li.className = 'kc-film-item';
        li.setAttribute('data-kc-slide-index', String(i));
        li.draggable = true;
        if (s.hidden) li.classList.add('kc-film-item--hidden');
        if (s.key) li.classList.add('kc-film-item--key');
        if (s.structure) li.classList.add('kc-film-item--structure');

        // Invariant absolu : texte strict "n. Titre" dans [data-kc-goto="n"]
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('data-kc-goto', String(n));
        btn.textContent = n + '. ' + (s.title || s.gabarit || 'Diapositive');
        if (i === curIdx) btn.setAttribute('aria-current', 'true');
        li.appendChild(btn);

        // Pastilles discrètes HORS du bouton (non focalisables pour préserver Tab goto:1 -> goto:2)
        const meta = document.createElement('div');
        meta.className = 'kc-film-meta';
        meta.setAttribute('aria-hidden', 'true');

        const gabTag = document.createElement('span');
        gabTag.className = 'kc-film-badge';
        gabTag.textContent = GABARIT_LABELS[s.gabarit] || s.gabarit || '';
        meta.appendChild(gabTag);

        if (s.key) {
          const keyTag = document.createElement('span');
          keyTag.className = 'kc-film-badge kc-film-badge--key';
          keyTag.textContent = 'Clé';
          meta.appendChild(keyTag);
        }
        if (s.appendix) {
          const appTag = document.createElement('span');
          appTag.className = 'kc-film-badge kc-film-badge--appendix';
          appTag.textContent = 'Annexe';
          meta.appendChild(appTag);
        }
        if (s.hidden) {
          const hidTag = document.createElement('span');
          hidTag.className = 'kc-film-badge kc-film-badge--hidden';
          hidTag.textContent = 'Masquée';
          meta.appendChild(hidTag);
        }
        const issInfo = issuesBySlide.get(i);
        if (issInfo) {
          const totalIss = issInfo.errors + issInfo.warnings;
          const issTag = document.createElement('span');
          issTag.className =
            'kc-film-badge ' +
            (issInfo.errors > 0 ? 'kc-film-badge--error' : 'kc-film-badge--warning');
          issTag.textContent = (issInfo.errors > 0 ? '!' : '⚠') + ' ' + totalIss;
          issTag.title = issInfo.messages.join(' — ');
          meta.appendChild(issTag);
        }

        li.appendChild(meta);
        frag.appendChild(li);
      }

      olEl.textContent = '';
      olEl.appendChild(frag);

      // Restaure le focus si l'utilisateur naviguait dans la liste
      if (focusedGoto >= 1) {
        const targetBtn = olEl.querySelector(
          '[data-kc-goto="' + Math.min(focusedGoto, slides.length) + '"]'
        );
        if (targetBtn) targetBtn.focus({ preventScroll: true });
      }

      // Maintient le bouton courant visible dans la zone scrollable
      const activeBtn = olEl.querySelector('[data-kc-goto][aria-current="true"]');
      if (activeBtn) {
        const top = activeBtn.offsetTop - olEl.offsetTop;
        if (top < olEl.scrollTop) olEl.scrollTop = top;
        else if (top + activeBtn.offsetHeight > olEl.scrollTop + olEl.clientHeight) {
          olEl.scrollTop = top + activeBtn.offsetHeight - olEl.clientHeight;
        }
      }

      // Met à jour la barre d'actions
      const curSlide = slides[curIdx];
      if (hideBtn && curSlide) {
        hideBtn.textContent = curSlide.hidden ? 'Afficher' : 'Masquer';
        hideBtn.setAttribute('aria-pressed', curSlide.hidden ? 'true' : 'false');
      }
      if (deleteBtn) {
        deleteBtn.disabled = slides.length <= 1;
      }
    }

    buildActionsBar();

    return { render };
  }

  root.KitChartsEditorFilmstrip = { init };
})(globalThis);
