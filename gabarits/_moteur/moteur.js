/**
 * Moteur du diaporama (navigateur, sans dépendance, ES2018).
 * Pose window.KitChartsDeck.init(), à appeler une fois les graphiques initialisés.
 * Gère : diapositive courante, clavier, adresse #n, annonce aria-live, notes, mode présentation,
 * mise à l'échelle 1920x1080 et netteté (devicePixelRatio) des graphiques de la courante et de ses voisines.
 */
/* global window, document, location, history, ResizeObserver */
(function () {
  'use strict';

  var W = 1920;
  var H = 1080;
  var ZOOM = 2; // les zones graphiques sont dessinées à demi-taille puis agrandies par le gabarit
  var PADDING = 16; // marge autour de la diapositive en vue normale
  var started = false;

  function init() {
    if (started) return;
    var root = document.querySelector('[data-kc-deck]');
    if (!root) return;
    started = true;

    var stage = root.querySelector('[data-kc-stage]');
    var scaler = root.querySelector('[data-kc-scaler]');
    var slides = Array.prototype.slice.call(root.querySelectorAll('section[data-kc-slide]'));
    var buttons = Array.prototype.slice.call(root.querySelectorAll('[data-kc-goto]'));
    var list = root.querySelector('.kc-deck-list');
    var counter = root.querySelector('.kc-deck-counter');
    var presentBtn = root.querySelector('[data-kc-present]');
    var notesBox = root.querySelector('[data-kc-notes]');
    var live = root.querySelector('[data-kc-live]');
    var total = slides.length;
    if (!total) return;

    var current = 0; // numéro (1 à N) de la diapositive courante
    var scale = 1;
    var announce = false;

    // Les notes de chaque diapositive, lues une fois (le <template> garde le texte échappé).
    var notes = slides.map(function (s) {
      var t = s.querySelector('template.kc-slide-notes');
      return t ? t.content.textContent.trim() : '';
    });
    var notesText = null;
    if (notesBox) {
      notesText = document.createElement('div');
      notesText.className = 'kc-deck-notes-text';
      notesBox.appendChild(notesText);
      notesBox.hidden = !notes.some(Boolean);
    }

    function parseHash() {
      var m = /^#(\d+)$/.exec(location.hash);
      var n = m ? Number(m[1]) : 0;
      return n >= 1 && n <= total ? n : 0;
    }

    function setHash(n) {
      if (location.hash !== '#' + n) history.replaceState(null, '', '#' + n);
    }

    function inPresentation() {
      return document.body.getAttribute('data-kc-mode') === 'presentation';
    }

    // Échelle posée par le CSS (moteur.css) quand il sait la calculer : elle suit alors la taille
    // de la zone sans attendre l'événement resize. Sinon, le moteur la pose lui-même.
    var cssScale = !!(
      window.CSS &&
      window.CSS.supports &&
      window.CSS.supports('transform', 'scale(tan(atan2(100cqw - 32px, 1920px)))')
    );

    // Échelle de la diapositive pour tenir dans la zone, centrée.
    function layout() {
      if (cssScale) {
        scale = scaler.getBoundingClientRect().width / W;
        if (!(scale > 0)) scale = 0.01;
      } else {
        var pad = inPresentation() ? 0 : PADDING;
        var w = stage.clientWidth;
        var h = stage.clientHeight;
        var s = Math.min((w - 2 * pad) / W, (h - 2 * pad) / H);
        if (!(s > 0)) s = 0.01;
        scale = s;
        var x = Math.max(0, (w - W * s) / 2);
        var y = Math.max(0, (h - H * s) / 2);
        scaler.style.transform = 'translate(' + x + 'px, ' + y + 'px) scale(' + s + ')';
      }
      applyRatios();
      if (notesText) notesText.tabIndex = notesText.scrollHeight > notesText.clientHeight ? 0 : -1;
    }

    // Taille de mise en page du conteneur d'un canvas (boîte de contenu), hors transformations.
    // chart.resize() sans argument mesurerait la taille affichée (getBoundingClientRect), qui
    // inclut l'échelle de la diapositive et le zoom x2 : le canvas déborderait de sa zone.
    function boxSize(el) {
      if (!el || !el.clientWidth) return null;
      var cs = window.getComputedStyle(el);
      var w =
        el.clientWidth - parseFloat(cs.paddingLeft || '0') - parseFloat(cs.paddingRight || '0');
      var h =
        el.clientHeight - parseFloat(cs.paddingTop || '0') - parseFloat(cs.paddingBottom || '0');
      return w > 0 && h > 0 ? { w: w, h: h } : null;
    }

    // devicePixelRatio des graphiques : fenêtre x échelle x zoom pour la courante et ses voisines.
    // Le moteur gère seul la taille des graphiques : le mode responsive de Chart.js est coupé,
    // car il remesure la taille affichée à chaque changement de densité d'écran.
    // Chart.js ne redessine que si la taille ou le ratio change.
    function applyRatios() {
      if (!window.Chart || typeof window.Chart.getChart !== 'function') return;
      var base = window.devicePixelRatio || 1;
      var sharp = Math.max(base, base * scale * ZOOM);
      slides.forEach(function (sec, i) {
        var target = Math.abs(i + 1 - current) <= 1 ? sharp : base;
        Array.prototype.forEach.call(sec.querySelectorAll('canvas'), function (canvas) {
          var chart = window.Chart.getChart(canvas);
          var size = boxSize(canvas.parentNode);
          if (!chart || !size) return;
          if (chart.options.responsive !== false) {
            chart.options.responsive = false;
            chart.update('none');
          }
          chart.options.devicePixelRatio = target;
          chart.resize(size.w, size.h);
        });
      });
    }

    // Chiffre-clé trop large ou trop haut pour sa zone : police réduite par paliers de 4 px
    // (8 px à l'écran) jusqu'à ce que tout tienne. Il garde donc 2 fois le titre dès que c'est
    // possible ; en dernier recours (chiffre, unité et note longs ensemble), 1,5 fois. Jamais coupé.
    // Mesuré sur la diapositive affichée (les autres sont masquées), à chaque affichage.
    function fitKeyFigure() {
      var sec = slides[current - 1];
      if (sec && sec.classList.contains('kc-slide--chiffre-cle')) {
        var card = sec.querySelector('[data-template-id="kpi-standard"] > .kpi-card');
        var num = card && card.querySelector(':scope > div > div:first-child');
        if (!num || !card.offsetWidth) return;
        var title = sec.querySelector('[data-kc-role="title"]');
        num.style.removeProperty('font-size');
        var size = parseFloat(window.getComputedStyle(num).fontSize);
        var floor = title ? (1.5 * parseFloat(window.getComputedStyle(title).fontSize)) / ZOOM : 0;
        var range = document.createRange();
        range.selectNodeContents(card);
        var fits = function () {
          var c = card.getBoundingClientRect();
          var t = range.getBoundingClientRect();
          var tol = (0.5 * c.width) / card.offsetWidth; // un demi-pixel de mise en page
          return (
            num.scrollWidth <= num.clientWidth + 1 &&
            t.left >= c.left - tol &&
            t.right <= c.right + tol &&
            t.top >= c.top - tol &&
            t.bottom <= c.bottom + tol
          );
        };
        while (size - 4 >= floor && !fits()) {
          size -= 4;
          num.style.setProperty('font-size', size + 'px', 'important');
        }
      }
    }

    function show(n, focusSlide) {
      current = Math.min(total, Math.max(1, n));
      slides.forEach(function (sec, i) {
        if (i + 1 === current) sec.setAttribute('aria-current', 'true');
        else sec.removeAttribute('aria-current');
      });
      buttons.forEach(function (b) {
        if (Number(b.getAttribute('data-kc-goto')) === current) {
          b.setAttribute('aria-current', 'true');
          // Défilement de la liste seule : scrollIntoView pourrait déplacer la page.
          var top = b.offsetTop - list.offsetTop;
          if (top < list.scrollTop) list.scrollTop = top;
          else if (top + b.offsetHeight > list.scrollTop + list.clientHeight)
            list.scrollTop = top + b.offsetHeight - list.clientHeight;
        } else b.removeAttribute('aria-current');
      });
      if (counter) counter.textContent = current + ' / ' + total;
      if (notesText) notesText.textContent = notes[current - 1];
      setHash(current);
      if (announce && live) live.textContent = slides[current - 1].getAttribute('aria-label') || '';
      fitKeyFigure();
      layout();
      if (focusSlide) slides[current - 1].focus({ preventScroll: true });
    }

    function go(n) {
      show(n, inPresentation());
    }

    // Mode présentation ---------------------------------------------------------------------
    function enter() {
      if (inPresentation()) return;
      document.body.setAttribute('data-kc-mode', 'presentation');
      layout();
      slides[current - 1].focus({ preventScroll: true });
      try {
        var asked = root.requestFullscreen && root.requestFullscreen();
        if (asked && typeof asked.catch === 'function') asked.catch(function () {}); // refus : le mode reste dans la fenêtre
      } catch (e) {
        // plein écran indisponible : même repli
      }
    }

    function leave() {
      if (!inPresentation()) return;
      document.body.setAttribute('data-kc-mode', 'normal');
      if (document.fullscreenElement && document.exitFullscreen) {
        var closed = document.exitFullscreen();
        if (closed && typeof closed.catch === 'function') closed.catch(function () {});
      }
      layout();
      if (presentBtn) presentBtn.focus({ preventScroll: true });
    }

    document.addEventListener('fullscreenchange', function () {
      if (!document.fullscreenElement) leave();
    });

    // Commandes ---------------------------------------------------------------------------
    if (presentBtn) presentBtn.addEventListener('click', enter);

    list.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-kc-goto]');
      if (b) go(Number(b.getAttribute('data-kc-goto')));
    });

    stage.addEventListener('click', function () {
      if (inPresentation()) go(current + 1);
    });

    document.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var key = e.key;
      if (key === 'Escape') {
        if (inPresentation()) {
          e.preventDefault();
          leave();
        }
        return;
      }
      var target = e.target;
      var inList = target && target.closest && target.closest('.kc-deck-list');
      if ((key === 'ArrowDown' || key === 'ArrowUp') && inList) {
        e.preventDefault();
        var next = current + (key === 'ArrowDown' ? 1 : -1);
        if (next < 1 || next > total) return;
        go(next);
        buttons[next - 1].focus({ preventScroll: true });
        return;
      }
      // Sur un bouton ou un lien, l'action native prime.
      if (target && target.closest && target.closest('button, a, input, select, textarea')) return;
      var to = 0;
      if (key === 'ArrowRight' || key === ' ' || key === 'PageDown') to = current + 1;
      else if (key === 'ArrowLeft' || key === 'PageUp') to = current - 1;
      else if (key === 'Home') to = 1;
      else if (key === 'End') to = total;
      else if (key === 'f' || key === 'F') {
        e.preventDefault();
        enter();
        return;
      }
      if (!to) return;
      e.preventDefault();
      go(to);
    });

    window.addEventListener('hashchange', function () {
      var n = parseHash();
      show(n || current, inPresentation());
    });

    // Recalcul au redimensionnement, au plein écran et au changement de densité de l'écran.
    window.addEventListener('resize', layout);
    if (typeof ResizeObserver === 'function') new ResizeObserver(layout).observe(stage);
    function watchRatio() {
      if (!window.matchMedia) return;
      var mq = window.matchMedia('(resolution: ' + (window.devicePixelRatio || 1) + 'dppx)');
      var onChange = function () {
        mq.removeEventListener('change', onChange);
        layout();
        watchRatio();
      };
      mq.addEventListener('change', onChange);
    }
    watchRatio();

    document.body.setAttribute('data-kc-mode', 'normal');
    show(parseHash() || 1, false);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitKeyFigure);
    announce = true;
  }

  window.KitChartsDeck = { init: init };
})();
