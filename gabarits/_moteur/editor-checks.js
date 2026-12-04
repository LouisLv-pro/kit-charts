/**
 * @file gabarits/_moteur/editor-checks.js
 * Audit cognitif et contrôles DOM en direct du diaporama (navigateur + Node, UMD, ES2018+).
 * Expose window.KitChartsEditorChecks (et module.exports sous Node).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.KitChartsEditorChecks = api;
})(globalThis, function () {
  'use strict';

  const TITLE_WARN = 90;
  const TITLE_ERROR = 140;
  const COMMENT_WARN = 30;
  const COMMENT_ERROR = 60;
  const ACTION_WORDS_LIMIT = 15;
  const CONCLUSION_ACTIONS_LIMIT = 3;
  const KEY_LIMIT = 3;
  const HEAVY_STREAK_LIMIT = 2;
  const DENSE_CATEGORIES = 7;
  const DENSE_SERIES = 3;
  const BAR_VERTICAL_MAX = 7;
  const MULTI_LINE_MAX = 5;

  const STRUCTURE_GABARITS = new Set([
    'couverture',
    'resume',
    'sommaire',
    'intercalaire',
    'conclusion'
  ]);

  // --- TITLE_IS_TOPIC (parité avec validate-chart.js) -----------------------------------------
  const TITLE_MAX_WORDS = 10;
  const TITLE_VERBS = new Set(
    `
    est sont a ont était étaient sera seront reste restent demeure demeurent devient deviennent revient reviennent
    dépasse dépassent baisse baissent monte montent remonte remontent double doublent triple triplent
    recule reculent progresse progressent pèse pèsent atteint atteignent concentre concentrent passe passent
    chute chutent grimpe grimpent devance devancent domine dominent mène mènent gagne gagnent perd perdent
    augmente augmentent diminue diminuent croît croissent stagne stagnent explose explosent effondre effondrent
    envole envolent rattrape rattrapent représente représentent tire tirent porte portent freine freinent
    ralentit ralentissent accélère accélèrent bondit bondissent plonge plongent décroche décrochent
    creuse creusent resserre resserrent résiste résistent compense compensent explique expliquent fait font
    tient tiennent garde gardent conserve conservent maintient maintiennent prend prennent cède cèdent
    totalise totalisent cumule cumulent affiche affichent enregistre enregistrent coûte coûtent rapporte rapportent
    génère génèrent inverse inversent emporte emportent surpasse surpassent égale égalent rejoint rejoignent
    franchit franchissent tombe tombent glisse glissent dérape dérapent décolle décollent améliore améliorent
    dégrade dégradent fléchit fléchissent plafonne plafonnent varie varient oscille oscillent stabilise stabilisent
    redresse redressent manque manquent dépend dépendent cache cachent masque masquent
    livre livrent vend vendent fonctionne fonctionnent tourne tournent arrive arrivent sort sortent ressort ressortent
    entraîne entraînent absorbe absorbent alourdit alourdissent allège allègent profite profitent souffre souffrent
    bat battent attire attirent convertit convertissent dépense dépensent investit investissent produit produisent
    consomme consomment occupe occupent couvre couvrent regroupe regroupent recrute recrutent
    is are was were has have grows grow falls fall rises rise doubles leads lead beats drops drop
  `
      .trim()
      .split(/\s+/)
  );

  const TITLE_CLAIM_WORDS = new Set(
    `
    plus moins mieux pire davantage autant que qu vs versus contre devant derrière
    record records hausse baisse recul chute envolée bond rebond explosion effondrement dérapage stagnation
    premier première premiers premières dernier dernière derniers dernières meilleur meilleure meilleurs meilleures
    leader tête aucun aucune seul seule seuls seules seulement toujours jamais encore déjà ne n pas
    se s deux trois quatre cinq six sept huit neuf dix vingt trente cent mille moitié tiers quart quarts majorité
  `
      .trim()
      .split(/\s+/)
  );

  const TITLE_PERIOD_TOKENS =
    /(?<![\p{L}\d])(?:(?:19|20)\d{2}|[tqshmw]\d{1,2}|[nm]\s*[-+]\s*\d{1,2})(?![\p{L}\d])/giu;

  const NOUNS_IN_ENT = new Set([
    'client',
    'clients',
    'agent',
    'agents',
    'parent',
    'parents',
    'argent',
    'accident',
    'accidents',
    'incident',
    'incidents',
    'patient',
    'patients',
    'talent',
    'talents',
    'continent',
    'continents',
    'président',
    'présidents',
    'percent',
    'adhérent',
    'adhérents',
    'résident',
    'résidents',
    'étudiant',
    'étudiants',
    'courant',
    'restaurant',
    'restaurants',
    'agence',
    'event',
    'events',
    'segment',
    'content',
    'recent',
    'current',
    'different'
  ]);

  function looksConjugated(token) {
    if (token.length < 5 || NOUNS_IN_ENT.has(token)) return false;
    if (/(ent|ont)$/.test(token) && !/ment$/.test(token)) return true;
    return /(aient|ait|eront|era|iront|ira)$/.test(token) && token.length >= 6;
  }

  function isTopicTitle(title) {
    const s = String(title || '').trim();
    if (!s) return false;
    const tokens = s
      .toLowerCase()
      .split(/[^\p{L}\d]+/u)
      .filter(Boolean);
    if (tokens.length === 0 || tokens.length > TITLE_MAX_WORDS) return false;
    if (/\d/.test(s.replace(TITLE_PERIOD_TOKENS, ' '))) return false;
    return !tokens.some(
      (t) => TITLE_VERBS.has(t) || TITLE_CLAIM_WORDS.has(t) || looksConjugated(t)
    );
  }

  function countWords(text) {
    const s = String(text || '').trim();
    return s ? s.split(/\s+/).length : 0;
  }

  function isStructureSlide(slide) {
    return Boolean(slide && (slide.structure || STRUCTURE_GABARITS.has(slide.gabarit)));
  }

  function findTemplateFamily(templateId, catalog) {
    if (!templateId) return null;
    const list = catalog && Array.isArray(catalog.templates) ? catalog.templates : [];
    for (let i = 0; i < list.length; i++) {
      if (list[i].id === templateId) return list[i].family || null;
    }
    if (templateId.indexOf('kpi-') === 0) return '00-kpi-card';
    if (templateId.indexOf('table-') === 0) return '09-tableaux-dataviz';
    return null;
  }

  function isHeavySlide(slide, catalog) {
    if (!slide || isStructureSlide(slide) || slide.hidden) return false;
    if (slide.gabarit === 'comparaison' || slide.gabarit === 'tableau') return true;
    if (slide.gabarit === 'rangee-kpi') return false;
    const charts = Array.isArray(slide.charts) ? slide.charts : [];
    for (let i = 0; i < charts.length; i++) {
      const ch = charts[i];
      if (!ch) continue;
      const tid = ch.templateId || (ch.spec && ch.spec.targetTemplateId) || '';
      const fam = findTemplateFamily(tid, catalog);
      if (fam && /^0[6-9]-/.test(fam)) return true;
      if (fam === '00-kpi-card') continue;
      const fd = ch.spec && ch.spec.formattedData;
      if (fd && typeof fd === 'object') {
        if (Array.isArray(fd.labels) && fd.labels.length > DENSE_CATEGORIES) return true;
        if (Array.isArray(fd.datasets) && fd.datasets.length > DENSE_SERIES) return true;
      }
    }
    return false;
  }

  function checkActiveDomOverflow(rootEl) {
    if (!rootEl || typeof rootEl.querySelector !== 'function') return [];
    const active = rootEl.querySelector('section[data-kc-slide][aria-current="true"]');
    if (!active) return [];
    const slideNum = Number(active.getAttribute('data-kc-slide'));
    const slideIndex = Number.isFinite(slideNum) && slideNum >= 1 ? slideNum - 1 : 0;
    const issues = [];
    const selectors = [
      '[data-kc-role="title"]',
      '[data-kc-role="note"]',
      '.kc-comment',
      '.kc-compare-caption',
      '.kc-struct-list li'
    ];
    const nodes = active.querySelectorAll(selectors.join(', '));
    const slideRect = active.getBoundingClientRect();
    let reportedOnSlide = false;
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      if (!el.textContent || !el.textContent.trim()) continue;
      const verticalOverflow = el.clientHeight > 0 && el.scrollHeight > el.clientHeight + 2;
      const rect = el.getBoundingClientRect();
      const outsideSlide =
        slideRect.width > 0 &&
        slideRect.height > 0 &&
        (rect.bottom > slideRect.bottom + 2 || rect.right > slideRect.right + 2);
      if (verticalOverflow || outsideSlide) {
        if (!reportedOnSlide) {
          reportedOnSlide = true;
          issues.push({
            severity: 'warning',
            ruleId: 'DOM_TEXT_OVERFLOW',
            slideIndex,
            message: `Débordement de texte mesuré sur la diapositive ${slideIndex + 1} (« ${el.textContent.trim().slice(0, 40)} »)`,
            fix: 'Raccourcir le texte ou déplacer le détail dans les notes de l’orateur.'
          });
        }
      }
    }
    return issues;
  }

  /**
   * Audite l'état complet du diaporama (+ débordement DOM sur la diapositive active).
   * @param {any} state
   * @param {Element | null} [rootEl]
   * @param {any} [catalog]
   * @returns {Array<{ severity: 'error' | 'warning', ruleId: string, slideIndex: number, message: string, fix: string }>}
   */
  function auditDeck(state, rootEl, catalog) {
    const issues = [];
    if (!state || !Array.isArray(state.slides)) return issues;
    const slides = state.slides;

    const keyIndices = [];
    let heavyRun = [];

    const flushHeavy = () => {
      if (heavyRun.length > HEAVY_STREAK_LIMIT) {
        const first = heavyRun[0];
        const last = heavyRun[heavyRun.length - 1];
        issues.push({
          severity: 'warning',
          ruleId: 'DECK_HEAVY_STREAK',
          slideIndex: first,
          message: `${heavyRun.length} diapositives lourdes consécutives (diapositives ${first + 1} à ${last + 1}, seuil : ${HEAVY_STREAK_LIMIT})`,
          fix: 'Intercaler une diapositive légère (chiffre-clé, intercalaire) ou placer une diapositive en annexe.'
        });
      }
      heavyRun = [];
    };

    for (let i = 0; i < slides.length; i++) {
      const s = slides[i];
      if (!s) continue;
      const structure = isStructureSlide(s);
      const title = String(s.title || '').trim();

      // 1. Longueur du titre (> 90 warning, > 140 error)
      if (title.length > TITLE_ERROR) {
        issues.push({
          severity: 'error',
          ruleId: 'DECK_TITLE_LENGTH',
          slideIndex: i,
          message: `Titre de ${title.length} caractères (maximum bloquant : ${TITLE_ERROR})`,
          fix: 'Raccourcir le titre-constat à 90 caractères au plus.'
        });
      } else if (title.length > TITLE_WARN) {
        issues.push({
          severity: 'warning',
          ruleId: 'DECK_TITLE_LENGTH',
          slideIndex: i,
          message: `Titre de ${title.length} caractères (recommandé : ≤ ${TITLE_WARN})`,
          fix: 'Raccourcir le titre-constat à 90 caractères au plus.'
        });
      }

      // 2. Titre-étiquette sans constat (preuves uniquement)
      if (!structure && title && isTopicTitle(title)) {
        issues.push({
          severity: 'warning',
          ruleId: 'TITLE_IS_TOPIC',
          slideIndex: i,
          message: `Titre-étiquette sans constat (« ${title} »)`,
          fix: 'Formuler le message clé avec un verbe conjugué ou un chiffre.'
        });
      }

      // 3. Longueur du commentaire (> 30 mots warning, > 60 mots error)
      const commentWords = countWords(s.comment);
      if (commentWords > COMMENT_ERROR) {
        issues.push({
          severity: 'error',
          ruleId: 'DECK_COMMENT_WORDS',
          slideIndex: i,
          message: `Commentaire de ${commentWords} mots (maximum : ${COMMENT_ERROR})`,
          fix: 'Réduire le commentaire à 30 mots au plus ; déplacer les détails dans les notes.'
        });
      } else if (commentWords > COMMENT_WARN) {
        issues.push({
          severity: 'warning',
          ruleId: 'DECK_COMMENT_WORDS',
          slideIndex: i,
          message: `Commentaire de ${commentWords} mots (recommandé : ≤ ${COMMENT_WARN})`,
          fix: 'Garder 30 mots au plus ; déplacer le reste dans les notes.'
        });
      }

      // 4. Actions de conclusion (> 15 mots par action, > 3 actions)
      if (s.gabarit === 'conclusion' && Array.isArray(s.actions)) {
        if (s.actions.length > CONCLUSION_ACTIONS_LIMIT) {
          issues.push({
            severity: 'error',
            ruleId: 'DECK_CONCLUSION_LIMIT',
            slideIndex: i,
            message: `${s.actions.length} actions en conclusion (maximum : ${CONCLUSION_ACTIONS_LIMIT})`,
            fix: 'Conserver 3 actions prioritaires au plus.'
          });
        }
        for (let a = 0; a < s.actions.length; a++) {
          const actionText = String(s.actions[a] || '').trim();
          const w = countWords(actionText);
          if (w > ACTION_WORDS_LIMIT) {
            issues.push({
              severity: 'warning',
              ruleId: 'DECK_ACTION_WORDS',
              slideIndex: i,
              message: `Action de ${w} mots (> ${ACTION_WORDS_LIMIT}) : « ${actionText.slice(0, 42)}… »`,
              fix: 'Raccourcir chaque action à 15 mots au plus.'
            });
          }
        }
      }

      // 5. Points clés (key)
      if (!structure && !s.appendix && !s.hidden && s.key) {
        keyIndices.push(i);
      }

      // 6. Enchaînement de slides lourdes
      if (!s.hidden) {
        if (isHeavySlide(s, catalog)) heavyRun.push(i);
        else flushHeavy();
      }

      // 7. Charge cognitive par graphique (N > 7 en barres verticales, > 5 courbes en multi-line)
      const charts = Array.isArray(s.charts) ? s.charts : [];
      for (let c = 0; c < charts.length; c++) {
        const ch = charts[c];
        if (!ch) continue;
        const tid = ch.templateId || (ch.spec && ch.spec.targetTemplateId) || '';
        const fd = ch.spec && ch.spec.formattedData;
        if (
          tid === 'bar-chart-vertical' &&
          fd &&
          Array.isArray(fd.labels) &&
          fd.labels.length > BAR_VERTICAL_MAX
        ) {
          issues.push({
            severity: 'error',
            ruleId: 'COGNITIVE_BAR_VERTICAL_LIMIT',
            slideIndex: i,
            message: `Barres verticales avec ${fd.labels.length} catégories (maximum : ${BAR_VERTICAL_MAX})`,
            fix: 'Basculer vers « bar-chart-horizontal » ou regrouper les catégories.'
          });
        }
        if (
          tid === 'multi-line-chart' &&
          fd &&
          Array.isArray(fd.datasets) &&
          fd.datasets.length > MULTI_LINE_MAX
        ) {
          issues.push({
            severity: 'error',
            ruleId: 'COGNITIVE_MULTI_LINE_LIMIT',
            slideIndex: i,
            message: `Multi-courbes avec ${fd.datasets.length} séries (maximum : ${MULTI_LINE_MAX})`,
            fix: 'Limiter à 5 courbes au plus ou passer en « small-multiples-lines ».'
          });
        }
      }
    }

    flushHeavy();

    if (keyIndices.length > KEY_LIMIT) {
      issues.push({
        severity: 'warning',
        ruleId: 'DECK_KEY_LIMIT',
        slideIndex: keyIndices[KEY_LIMIT],
        message: `${keyIndices.length} diapositives marquées « Point clé » (seuil recommandé : ${KEY_LIMIT})`,
        fix: 'Conserver au plus 3 points clés dans le fil rouge (mémoire de travail).'
      });
    }

    // 8. Débordement DOM réel sur la diapositive active
    if (rootEl) {
      const domIssues = checkActiveDomOverflow(rootEl);
      for (let d = 0; d < domIssues.length; d++) issues.push(domIssues[d]);
    }

    return issues;
  }

  return {
    auditDeck,
    isTopicTitle,
    countWords,
    isHeavySlide
  };
});
