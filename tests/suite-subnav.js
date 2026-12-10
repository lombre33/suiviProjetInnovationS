/**
 * Non-regression suite : sous-header du Dashboard (07/12/2026).
 *
 * Antoine : « l'accès au tableau d'import et au contrôle de gestion ne passe plus par raccourci, mais par un sous-header horizontal dans le
 * Dashboard, comme Conventions / Notifications, et on garde l'en-tête tout le temps ». Une bande sous l'en-tête (Dashboard | Import UB Invest |
 * Contrôle de gestion), visible seulement sur ces trois pages.
 *  - js/core/subnav.js : la bande suit la page affichée, marque l'entrée en cours, ouvre l'import et le contrôle (comme Alt+Maj+I / Alt+Maj+G) ;
 *  - js/pages/page-import-historique.js, page-controle-gestion.js : l'onglet Dashboard de l'en-tête reste allumé sur l'import et le contrôle (avant,
 *    aucun onglet ne l'était) ; leur bouton de retour « ← Dashboard » disparaît (le sous-header fait le retour).
 * Les raccourcis Alt+Maj+I et Alt+Maj+G restent (testés dans suite-import-historique.js et suite-controle-gestion.js).
 */
(function () {
  'use strict';

  const byId = id => document.getElementById(id);
  const SN = () => window.SubNav;
  const click = el => fireMouse(el, 'click');
  const bar = () => byId('subnav');
  const tab = name => document.querySelector(`#subnav [data-subnav="${name}"]`);
  const tabs = () => Array.from(document.querySelectorAll('#subnav [data-subnav]'));
  const activeNames = () => tabs().filter(button => button.classList.contains('is-active')).map(button => button.getAttribute('data-subnav'));
  const activeIds = () => Array.from(document.querySelectorAll('.nav-btn.active')).map(btn => btn.id || btn.dataset.view);

  // Une seule page visible, comme le fait showView : la bande se règle sur elle (appel direct, sans attendre l'observateur).
  const showOnly = id => { document.querySelectorAll('.view').forEach(view => view.classList.toggle('hidden', view.id !== id)); return SN().sync(); };

  // Remet les pages et la barre dans l'état de départ d'une suite.
  function snapshot() {
    const views = Array.from(document.querySelectorAll('.view')), classes = views.map(view => view.className);
    const active = Array.from(document.querySelectorAll('.nav-btn')).map(btn => btn.classList.contains('active'));
    SN().wire();
    return () => {
      views.forEach((view, i) => { view.className = classes[i]; });
      document.querySelectorAll('.nav-btn').forEach((btn, i) => btn.classList.toggle('active', active[i]));
      SN().sync();
    };
  }
  // Remplace une méthode le temps d'un test.
  async function withStub(object, name, stub, run) {
    const original = object[name];
    object[name] = stub;
    try { await run(); } finally { object[name] = original; }
  }
  // Le squelette de test est caché (display:none) : on l'affiche le temps du test, avec la feuille de style du widget, pour mesurer la vraie mise en page.
  async function visibly(fn, sheets) {
    const host = byId('app-dom'), before = host.getAttribute('style');
    const style = document.createElement('style');
    style.textContent = (await Promise.all((sheets || ['../style.css']).map(async url => (await fetch(url, { cache: 'no-store' })).text()))).join('\n');
    document.head.appendChild(style);
    if ((sheets || []).includes('../css/fonts.css')) {
      // La vraie police du widget (Manrope, hébergée dans le dépôt) : la mesure ne dépend plus de la police de la machine (Inter en local, DejaVu Sans sur la CI).
      await Promise.all([500, 600, 700, 800].map(weight => document.fonts.load(`${weight} 13px Manrope`)));
      await document.fonts.ready;
      if (!document.fonts.check('700 13px Manrope')) { style.remove(); throw new Error('police Manrope introuvable : la mesure de mise en page serait faussée'); }
    }
    host.style.cssText = 'display:block;position:absolute;left:0;top:0;width:1200px';
    try { await fn(); } finally {
      if (before == null) host.removeAttribute('style'); else host.setAttribute('style', before);
      style.remove();
    }
  }

  describe('Sous-header du Dashboard (js/core/subnav.js)', function () {
    it('la bande a six entrées dans l\'ordre Dashboard, Import UB Invest, Contrôle de gestion, OPE, Plan d\'engagement, RH ; les raccourcis sont dits au survol', function () {
      assertTrue(!!bar(), 'bande présente');
      assertDeepEqual(tabs().map(button => button.getAttribute('data-subnav')), ['dashboard', 'import', 'cg', 'ope', 'plan', 'rh']);
      assertDeepEqual(tabs().map(button => button.textContent.trim()), ['Dashboard', 'Import UB Invest', 'Contrôle de gestion', 'OPE', 'Plan d\'engagement', 'RH']);
      assertEqual(byId('btn-dashboard').textContent.trim(), 'Finance', 'l\'onglet principal s\'appelle Finance ; « Dashboard » est une page de Finance, à l\'entrée de la bande');
      assertIncludes(document.querySelector('#subnav .subnav-tabs').getAttribute('aria-label'), 'Finance');
      assertIncludes(tab('import').title, 'Alt+Maj+I'); assertIncludes(tab('cg').title, 'Alt+Maj+G');
      assertTrue(tabs().every(button => button.tagName === 'BUTTON'), 'de vrais boutons : Tab et Entrée marchent');
      assertEqual(document.querySelectorAll('.nav-btn[data-view="view-import-historique"], .nav-btn[data-view="view-controle-gestion"]').length, 0, 'les deux pages ne sont pas des onglets de l\'en-tête');
      assertEqual(document.querySelectorAll('.nav-btn[data-view="view-ope"], .nav-btn[data-view="view-plan-engagement"], .nav-btn[data-view="view-rh"]').length, 0, 'ni la page OPE, ni Plan d\'engagement, ni RH : des entrées du sous-header, pas des onglets de plus');
      assertEqual(document.querySelectorAll('.nav-caret, .nav-menu').length, 0, 'plus de menu ▾ : le sous-header le remplace');
    });

    it('la bande n\'apparaît que sur Dashboard, Import UB Invest, Contrôle de gestion et OPE, et marque l\'entrée de la page affichée (aria-current)', function () {
      const restore = snapshot();
      try {
        const current = () => tabs().filter(button => button.getAttribute('aria-current') === 'page').map(button => button.getAttribute('data-subnav'));
        showOnly('view-dashboard'); assertEqual(bar().hidden, false); assertDeepEqual(activeNames(), ['dashboard']); assertDeepEqual(current(), ['dashboard']);
        showOnly('view-import-historique'); assertEqual(bar().hidden, false); assertDeepEqual(activeNames(), ['import']); assertDeepEqual(current(), ['import']);
        showOnly('view-controle-gestion'); assertEqual(bar().hidden, true, 'sur le contrôle, les entrées sont dans sa barre de filtres : un seul bandeau'); assertDeepEqual(activeNames(), ['cg']); assertDeepEqual(current(), ['cg']);
        showOnly('view-ope'); assertEqual(bar().hidden, false, 'sur la page OPE, la bande est là'); assertDeepEqual(activeNames(), ['ope']); assertDeepEqual(current(), ['ope']);
        showOnly('view-plan-engagement'); assertEqual(bar().hidden, false, 'sur Plan d\'engagement, la bande est là'); assertDeepEqual(activeNames(), ['plan']); assertDeepEqual(current(), ['plan']);
        showOnly('view-rh'); assertEqual(bar().hidden, false, 'sur RH, la bande est là'); assertDeepEqual(activeNames(), ['rh']); assertDeepEqual(current(), ['rh']);
        ['view-administratif', 'view-todo', 'view-annuaire', 'view-instances', 'view-installation-fonds'].forEach(id => {
          showOnly(id);
          assertEqual(bar().hidden, true, 'cachée sur ' + id);
          assertDeepEqual(activeNames(), [], 'aucune entrée marquée sur ' + id);
        });
      } finally { restore(); }
    });

    it('elle suit la page toute seule, quel que soit le chemin d\'ouverture (raccourci, lien, onglet) : un observateur surveille les pages', async function () {
      const restore = snapshot();
      try {
        showOnly('view-todo');
        assertEqual(bar().hidden, true);
        byId('view-import-historique').classList.remove('hidden'); byId('view-todo').classList.add('hidden'); // comme le fait showView, sans passer par la bande
        await waitFor(() => !bar().hidden && activeNames().join() === 'import', 'la bande suit l\'ouverture de l\'import');
        byId('view-import-historique').classList.add('hidden'); byId('view-controle-gestion').classList.remove('hidden');
        await waitFor(() => bar().hidden && activeNames().join() === 'cg', 'sur le contrôle la bande s\'efface (ses entrées sont dans la barre de la page)');
        byId('view-controle-gestion').classList.add('hidden'); byId('view-annuaire').classList.remove('hidden');
        await waitFor(() => bar().hidden, 'la bande se cache hors de la famille Dashboard');
      } finally { restore(); }
    });

    it('« OPE » ouvre la page des types de lignes OPE ; sur la page déjà affichée, un clic ne relance rien', async function () {
      const restore = snapshot();
      try {
        const opened = [];
        await withStub(window.OpePage, 'open', () => { opened.push('ope'); return Promise.resolve(); }, async () => {
          showOnly('view-dashboard');
          click(tab('ope')); assertDeepEqual(opened, ['ope']);
          showOnly('view-ope');
          click(tab('ope')); assertDeepEqual(opened, ['ope'], 'déjà sur la page : rien n\'est relancé');
        });
      } finally { restore(); }
    });

    it('« Plan d\'engagement » et « RH » ouvrent leur page ; sur la page déjà affichée, un clic ne relance rien ; l\'onglet Finance reste allumé', async function () {
      const restore = snapshot();
      try {
        const opened = [];
        await withStub(window.PlanEngagementPage, 'open', () => { opened.push('plan'); return Promise.resolve(); }, async () => {
          await withStub(window.RhPage, 'open', () => { opened.push('rh'); return Promise.resolve(); }, async () => {
            showOnly('view-dashboard');
            click(tab('plan')); assertDeepEqual(opened, ['plan']);
            click(tab('rh')); assertDeepEqual(opened, ['plan', 'rh']);
            showOnly('view-plan-engagement'); click(tab('plan')); assertDeepEqual(opened, ['plan', 'rh'], 'déjà sur Plan d\'engagement : rien');
            showOnly('view-rh'); click(tab('rh')); assertDeepEqual(opened, ['plan', 'rh'], 'déjà sur RH : rien');
          });
        });
        // Les vraies pages ouvertes : Finance (btn-dashboard) est le seul onglet allumé, la bande marque l'entrée.
        document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.toggle('active', btn.id === 'btn-projects'));
        await window.PlanEngagementPage.open();
        assertDeepEqual(activeIds(), ['btn-dashboard']); assertDeepEqual(activeNames(), ['plan']);
        await window.RhPage.open();
        assertDeepEqual(activeIds(), ['btn-dashboard']); assertDeepEqual(activeNames(), ['rh']);
        window.PlanEngagementPage.resetState(); window.RhPage.resetState();
      } finally { restore(); }
    });

    it('largeur : à 1 100 px la bande à six entrées tient sur UNE ligne, sans rien rogner, et reste à 37 px de haut', async function () {
      const restore = snapshot();
      try {
        await visibly(() => {
          byId('app-dom').style.width = '1052px'; // la fenêtre de 1 100 px moins les marges de la page
          showOnly('view-dashboard');
          const nav = bar().querySelector('.subnav-tabs'), box = bar().getBoundingClientRect();
          assertTrue(box.height >= 32 && box.height <= 40, 'une seule ligne : ' + box.height + ' px');
          assertTrue(nav.getBoundingClientRect().width <= 1052 - 48, 'largeur des entrées : ' + Math.round(nav.getBoundingClientRect().width) + ' px');
          assertTrue(nav.scrollWidth <= nav.clientWidth + 1, 'rien ne déborde');
          const tops = tabs().map(button => Math.round(button.getBoundingClientRect().top));
          assertEqual(new Set(tops).size, 1, 'les six entrées sur la même ligne');
        });
      } finally { restore(); }
    });

    // CI rouge du 08/12 au 10/12 (parcours, 14 « coupe ») : la puce « 1 négatif écarté −1 000 € » finissait à 1 110 px dans une fenêtre de 1 100 px. En local elle finissait à 1 094 px,
    // déjà DANS la marge de 24 px de la page : la bande n'avait aucune marge, et la CI (texte un peu plus large, hinting) la faisait déborder. On exige donc de la PLACE, pas « ça tient tout juste ».
    // 10/12/2026 : la puce n'existe plus que sur les pages hors Dashboard et seulement quand les négatifs sont AFFICHÉS (« Négatifs affichés », sans chiffre) : mêmes marges exigées.
    it('largeur : à 1 100 px la puce « Négatifs affichés » reste dans la marge de la page ET la bande garde ≥ 40 px libres entre les entrées et le Financeur (la CI rend le texte plus large) ; masqués, la bande ne montre rien', async function () {
      const restore = snapshot();
      const slot = () => bar().querySelector('.subnav-neg');
      const before = slot().innerHTML, mode = window.NegativeAmounts.mode();
      try {
        await visibly(() => {
          byId('app-dom').style.width = '1052px';
          showOnly('view-dashboard');
          window.NegativeAmounts.setMode('ecartes');
          slot().innerHTML = window.NegativeToggle.chipHtml();
          assertEqual(bar().querySelector('.neg-chip'), null, 'masqués : aucune puce dans la bande');
          assertEqual(Math.round(slot().getBoundingClientRect().width), 0, 'masqués : l\'emplacement ne prend aucune place');
          const gapMasked = bar().querySelector('.subnav-fin').getBoundingClientRect().left - bar().querySelector('.subnav-tabs').getBoundingClientRect().right;
          window.NegativeAmounts.setMode('inclus');
          slot().innerHTML = window.NegativeToggle.chipHtml({ count: 12, total: -12345 });
          const box = bar().getBoundingClientRect(), chip = bar().querySelector('.neg-chip').getBoundingClientRect();
          const tabsRight = bar().querySelector('.subnav-tabs').getBoundingClientRect().right, finLeft = bar().querySelector('.subnav-fin').getBoundingClientRect().left;
          const text = bar().querySelector('.neg-chip').textContent.trim();
          assertTrue(chip.right <= box.right - 24 + 0.5, '« ' + text + ' » finit à ' + Math.round(chip.right) + ' px, dans la marge de la page (limite ' + (Math.round(box.right) - 24) + ' px)');
          assertTrue(finLeft - tabsRight >= 40, '« ' + text + ' » : seulement ' + Math.round(finLeft - tabsRight) + ' px libres entre les entrées et le Financeur (il en faut 40 ; ' + Math.round(gapMasked) + ' sans puce)');
          assertEqual(Math.round(bar().getBoundingClientRect().height) <= 40, true, 'une seule ligne');
        }, ['../style.css', '../css/fonts.css']);
      } finally { slot().innerHTML = before; window.NegativeAmounts.setMode(mode); restore(); }
    });

    // Antoine, 10/12/2026 : « un bouton dans le filtre en haut avec les programmes » ; règle du 19/09 : un nouveau contrôle va dans le bandeau existant, JAMAIS une ligne de plus. À 1 100 px le bandeau du Dashboard
    // peut déjà passer sur deux lignes (les champs se partagent la place) : le bouton ne doit ni ajouter une ligne, ni sortir du bandeau, ni écraser un champ sous sa largeur minimale.
    it('largeur : à 1 100 px le bouton « Afficher les négatifs » du filtre du Dashboard n\'ajoute pas de ligne au bandeau, reste dedans (rien ne déborde) et laisse ≥ 100 px à chaque champ', async function () {
      const restore = snapshot();
      const mode = window.NegativeAmounts.mode();
      try {
        await visibly(() => {
          byId('app-dom').style.width = '1052px';
          showOnly('view-dashboard');
          const filters = document.querySelector('#view-dashboard .db-filters'), slot = filters.querySelector('.db-neg-slot');
          [['ecartes', 'masqués'], ['inclus', 'affichés']].forEach(([next, label]) => {
            window.NegativeAmounts.setMode(next);
            window.NegativeToggle.refresh();
            slot.style.display = 'none';
            const without = Math.round(filters.getBoundingClientRect().height);
            slot.style.display = '';
            const box = filters.getBoundingClientRect(), button = filters.querySelector('.db-neg').getBoundingClientRect();
            assertTrue(Math.round(box.height) <= without + 1, label + ' : le bandeau passe de ' + without + ' à ' + Math.round(box.height) + ' px : le bouton ajoute une ligne');
            assertTrue(button.right <= box.right - 12 + 0.5 && button.left >= box.left, label + ' : le bouton (' + Math.round(button.left) + '–' + Math.round(button.right) + ' px) sort du bandeau (' + Math.round(box.left) + '–' + Math.round(box.right) + ' px)');
            assertTrue(filters.scrollWidth <= filters.clientWidth + 1, label + ' : rien ne déborde du bandeau');
            filters.querySelectorAll('.filter-combo input, .filter-search input').forEach(input => assertTrue(input.getBoundingClientRect().width >= 100, label + ' : un champ est écrasé à ' + Math.round(input.getBoundingClientRect().width) + ' px'));
            assertEqual(Math.round(button.height), 36, label + ' : même hauteur que les champs');
          });
        }, ['../style.css', '../kanban.css', '../css/dashboard.css', '../css/fonts.css']);
      } finally { window.NegativeAmounts.setMode(mode); window.NegativeToggle.refresh(); restore(); }
    });

    it('« Import UB Invest » ouvre la page d\'import et « Contrôle de gestion » le contrôle (comme Alt+Maj+I et Alt+Maj+G) ; sur la page déjà affichée, un clic ne relance rien', async function () {
      const restore = snapshot();
      try {
        const opened = [];
        await withStub(window.ImportHistoriquePage, 'open', () => { opened.push('import'); return Promise.resolve(); }, async () => {
          await withStub(window.ControlGestionPage, 'open', () => { opened.push('cg'); return Promise.resolve(); }, async () => {
            showOnly('view-dashboard');
            click(tab('import')); assertDeepEqual(opened, ['import']);
            click(tab('cg')); assertDeepEqual(opened, ['import', 'cg']);
            showOnly('view-import-historique');
            click(tab('import')); assertDeepEqual(opened, ['import', 'cg'], 'déjà sur l\'import : rien n\'est relancé');
            showOnly('view-controle-gestion');
            click(tab('cg')); assertDeepEqual(opened, ['import', 'cg'], 'déjà sur le contrôle : rien n\'est relancé');
          });
        });
      } finally { restore(); }
    });

    it('« Dashboard » passe par l\'onglet Dashboard de l\'en-tête (même chemin que son clic : page retenue, rendu, nouvel onglet) ; sur le Dashboard, rien', function () {
      const restore = snapshot();
      try {
        let clicks = 0;
        const count = () => { clicks += 1; };
        byId('btn-dashboard').addEventListener('click', count);
        try {
          showOnly('view-import-historique');
          click(tab('dashboard'));
          assertEqual(clicks, 1, 'l\'onglet Dashboard a reçu le clic');
          showOnly('view-dashboard');
          click(tab('dashboard'));
          assertEqual(clicks, 1, 'déjà sur le Dashboard : rien');
        } finally { byId('btn-dashboard').removeEventListener('click', count); }
      } finally { restore(); }
    });

    it('wire() est sans danger si on la rappelle : un clic ouvre la page une seule fois', async function () {
      const restore = snapshot();
      try {
        SN().wire(); SN().wire();
        let opened = 0;
        await withStub(window.ControlGestionPage, 'open', () => { opened += 1; return Promise.resolve(); }, async () => {
          showOnly('view-dashboard');
          click(tab('cg'));
          assertEqual(opened, 1, 'un seul écouteur');
        });
      } finally { restore(); }
    });

    it('mise en page (feuille de style du widget) : cachée elle n\'occupe rien ; visible elle est fine (≤ 40 px), entrées assez hautes pour être cliquées, marges dans l\'échelle', async function () {
      const restore = snapshot();
      try {
        await visibly(() => {
          showOnly('view-todo');
          assertEqual(getComputedStyle(bar()).display, 'none', 'cachée : display none (l\'attribut hidden n\'est pas battu par display:flex)');
          showOnly('view-dashboard');
          const box = bar().getBoundingClientRect();
          assertTrue(box.height >= 32 && box.height <= 40, 'bande fine : ' + box.height + ' px');
          tabs().forEach(button => assertTrue(button.getBoundingClientRect().height >= 24, 'entrée assez haute pour être cliquée'));
          assertEqual(getComputedStyle(bar()).marginBottom, '12px', 'espace dessous : 12 px (échelle 4·8·12·16·24)');
          const labels = tabs().map(button => getComputedStyle(button).fontSize);
          assertEqual(new Set(labels).size, 1, 'une seule taille de texte dans la bande');
          const active = tab('dashboard');
          assertTrue(getComputedStyle(active).color !== getComputedStyle(tab('cg')).color, 'l\'entrée en cours se distingue (couleur) en plus du fond');
        });
      } finally { restore(); }
    });
  });

  describe('Onglet Dashboard allumé et plus de boutons de retour redondants (import, contrôle de gestion)', function () {
    it('ouvrir le contrôle de gestion allume l\'onglet Dashboard (et lui seul) ; les six entrées sont dans SA barre de filtres (un seul bandeau), « Contrôle de gestion » marquée ; plus de « ← Dashboard » ni de titre visible', async function () {
      const restore = snapshot();
      try {
        document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.toggle('active', btn.id === 'btn-projects'));
        await window.ControlGestionPage.open();
        assertDeepEqual(activeIds(), ['btn-dashboard'], 'Dashboard seul est allumé');
        assertEqual(byId('view-controle-gestion').classList.contains('hidden'), false);
        await waitFor(() => bar().hidden, 'la bande du haut est cachée : une seule barre');
        const inline = () => Array.from(byId('cg-root').querySelectorAll('.cg-top [data-subnav]'));
        assertDeepEqual(inline().map(button => button.getAttribute('data-subnav')), ['dashboard', 'import', 'cg', 'ope', 'plan', 'rh'], 'les six entrées, dans la barre du contrôle');
        const planInline = inline().find(button => button.getAttribute('data-subnav') === 'plan');
        assertEqual(planInline.textContent.trim(), 'Plan', 'nom COURT dans la barre du contrôle (la place manque à 1 100 px)');
        assertEqual(planInline.title.split('\n')[0], 'Plan d\'engagement', 'le nom entier reste au survol (en tête ; la phrase « clic molette » peut suivre)');
        assertEqual(inline().find(button => button.getAttribute('data-subnav') === 'import').textContent.trim(), 'Import UB Invest', 'les autres gardent leur nom entier');
        assertDeepEqual(inline().filter(button => button.classList.contains('is-active')).map(button => button.getAttribute('data-subnav')), ['cg']);
        assertEqual(inline().filter(button => button.getAttribute('aria-current') === 'page').length, 1, 'une seule entrée « page en cours »');
        // un clic sur « Structure UB Invest » redessine la barre : les entrées y sont toujours, « Contrôle de gestion » marquée
        click(byId('cg-root').querySelector('[data-cg-view="structure"]'));
        await waitFor(() => inline().length === 6 && inline().some(button => button.getAttribute('data-subnav') === 'cg' && button.classList.contains('is-active')), 'barre redessinée avec ses entrées');
        click(byId('cg-root').querySelector('[data-cg-view="montants"]'));
        assertEqual(byId('cg-root').querySelector('[data-cg-back]'), null, 'le sous-header fait le retour');
        const title = byId('cg-root').querySelector('.cg-top h2');
        assertTrue(!!title && title.classList.contains('visually-hidden') && title.textContent.trim() === 'Contrôle de gestion', 'le titre reste pour les lecteurs d\'écran, sans occuper la barre');
        // « Import UB Invest » de la barre du contrôle ouvre l'import (même chemin que la bande) ; « Contrôle de gestion » ne relance rien
        const opened = [];
        await withStub(window.ImportHistoriquePage, 'open', () => { opened.push('import'); return Promise.resolve(); }, async () => {
          await withStub(window.ControlGestionPage, 'open', () => { opened.push('cg'); return Promise.resolve(); }, async () => {
            click(inline().find(button => button.getAttribute('data-subnav') === 'cg')); assertDeepEqual(opened, [], 'déjà sur le contrôle : rien');
            click(inline().find(button => button.getAttribute('data-subnav') === 'import')); assertDeepEqual(opened, ['import']);
          });
        });
        window.ControlGestionPage.back(); // la fonction de retour existe toujours
        assertEqual(byId('view-dashboard').classList.contains('hidden'), false);
        assertDeepEqual(activeIds(), ['btn-dashboard']);
        window.ControlGestionPage.resetState();
      } finally { restore(); }
    });

    it('mise en page : la barre du contrôle (entrées + Vue + Financeur du sous-header + recherche) tient sur UNE ligne (feuilles du widget, 1 100 px), sur les deux vues (Montants ET Structure : le financeur y est aussi)', async function () {
      const restore = snapshot();
      try {
        await visibly(async () => {
          // Le bouton « Anomalies » de la vue Structure n'existe que quand les données d'import sont lues : jeu d'essai commun (suite-structure-compare), jamais ce qu'un test d'avant a laissé en mémoire.
          await window.__cgKit.loadPage();
          await waitFor(() => !!byId('cg-root').querySelector('.cg-top [data-subnav]'), 'barre du contrôle');
          const top = byId('cg-root').querySelector('.cg-top'), box = top.getBoundingClientRect();
          assertTrue(box.height <= 70, 'une seule ligne de contrôles : ' + box.height + ' px (deux lignes feraient ~100 px)');
          assertTrue(top.querySelector('.subnav-tabs').getBoundingClientRect().height === top.querySelector('.cg-seg').getBoundingClientRect().height, 'mêmes hauteurs que les bascules');
          assertEqual(top.querySelector('.subnav-fin').getBoundingClientRect().height, top.querySelector('.cg-seg').getBoundingClientRect().height, 'le financeur a la hauteur des autres bascules');
          assertEqual(top.querySelector('.cg-seg-lbl'), null, 'plus de mots « Vue » / « Financeur » (la place sert aux entrées ; ils restent en nom accessible et au survol)');
          assertTrue(!!top.querySelector('[aria-label="Vue"]') && !!top.querySelector('[aria-label="Financeur"]'), 'groupes toujours nommés');
          click(top.querySelector('[data-cg-view="structure"]'));
          await waitFor(() => !!byId('cg-root').querySelector('[data-cg-view="structure"].is-on'), 'vue Structure');
          assertTrue(byId('cg-root').querySelector('.cg-top').getBoundingClientRect().height <= 70, 'vue Structure : une ligne');
          assertEqual(byId('cg-root').querySelectorAll('.cg-top [data-subnav-fin]').length, 3, 'vue Structure : le financeur est là aussi (il s\'y applique)');
          // Le texte d'invite du champ de recherche se lit EN ENTIER (relecture indépendante du 08/12 : « N° OPE, a… » coupé au milieu d'un mot) : sa largeur, dans la police réelle du champ, tient dans le champ.
          const placeholderFits = label => {
            const input = byId('cg-search'), css = getComputedStyle(input), ctx = document.createElement('canvas').getContext('2d');
            ctx.font = `${css.fontStyle} ${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
            const need = ctx.measureText(input.getAttribute('placeholder')).width, room = input.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
            assertTrue(need <= room, `${label} : l'invite « ${input.getAttribute('placeholder')} » (${Math.round(need)} px) tient dans le champ (${Math.round(room)} px)`);
          };
          // La largeur de travail d'Antoine (capture à 1 100 px, guide d'interface) : avec la 4e entrée « OPE », la recherche passait à la ligne (102 px) ; elle doit tenir, entrées comprises.
          // Largeur de la barre = celle qu'elle a dans une fenêtre de 1 100 px (1 052 px : la fenêtre moins les marges de la page), quelle que soit la mise en page du squelette de test.
          byId('app-dom').style.width = '1100px';
          const barWidth = () => byId('cg-root').querySelector('.cg-top').getBoundingClientRect().width;
          byId('app-dom').style.width = (1100 + 1052 - barWidth()) + 'px';
          assertTrue(Math.abs(barWidth() - 1052) < 1.5, 'barre réglée à 1 052 px : ' + barWidth());
          click(byId('cg-root').querySelector('[data-cg-view="montants"]'));
          await waitFor(() => !!byId('cg-root').querySelector('[data-cg-view="montants"].is-on') && !!byId('cg-root').querySelector('[data-subnav-fin]'), 'vue Montants');
          const narrow = byId('cg-root').querySelector('.cg-top'), search = narrow.querySelector('.filter-search').getBoundingClientRect();
          assertTrue(narrow.getBoundingClientRect().height <= 70, 'à 1 100 px, vue Montants : une seule ligne (' + narrow.getBoundingClientRect().height + ' px)');
          assertTrue(search.width >= 96, 'et la recherche reste utilisable, bouton « Anomalies » et filtre Financeur compris (' + Math.round(search.width) + ' px)');
          assertEqual(Math.round(search.top), Math.round(narrow.querySelector('.subnav-tabs').getBoundingClientRect().top), 'sur la même ligne que les entrées');
          assertTrue(narrow.scrollWidth <= narrow.clientWidth, 'rien ne déborde de la barre');
          placeholderFits('vue Montants');
          // La vue Structure a le même bouton « Anomalies » (variante A d'Antoine, 08/12) : la barre reste sur UNE ligne, la recherche aussi large qu'en Montants.
          click(byId('cg-root').querySelector('[data-cg-view="structure"]'));
          await waitFor(() => !!byId('cg-root').querySelector('[data-cg-view="structure"].is-on') && !!byId('cg-abtn'), 'vue Structure avec son bouton « Anomalies »');
          const sbar = byId('cg-root').querySelector('.cg-top'), ssearch = sbar.querySelector('.filter-search').getBoundingClientRect();
          assertTrue(sbar.getBoundingClientRect().height <= 70, 'à 1 100 px, vue Structure : une seule ligne (' + sbar.getBoundingClientRect().height + ' px)');
          assertTrue(ssearch.width >= 96, 'la recherche reste utilisable, bouton « Anomalies » compris (' + Math.round(ssearch.width) + ' px)');
          assertEqual(Math.round(ssearch.top), Math.round(sbar.querySelector('.subnav-tabs').getBoundingClientRect().top), 'sur la même ligne que les entrées');
          assertTrue(sbar.scrollWidth <= sbar.clientWidth, 'rien ne déborde de la barre (Structure)');
          placeholderFits('vue Structure');
        }, ['../css/fonts.css', '../style.css', '../kanban.css', '../css/controle-gestion.css']);
        window.ControlGestionPage.resetState();
      } finally { restore(); }
    });

    it('ouvrir l\'import (Alt+Maj+I) allume l\'onglet Dashboard (et lui seul), la bande marque « Import UB Invest », et il n\'a plus de bouton de retour habituel', async function () {
      const restore = snapshot();
      try {
        document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.toggle('active', btn.id === 'btn-projects'));
        document.dispatchEvent(new KeyboardEvent('keydown', { altKey: true, shiftKey: true, code: 'KeyI', bubbles: true }));
        await waitFor(() => !byId('view-import-historique').classList.contains('hidden'), 'page d\'import ouverte');
        assertDeepEqual(activeIds(), ['btn-dashboard'], 'Dashboard seul est allumé');
        await waitFor(() => !bar().hidden && activeNames().join() === 'import', 'bande sur l\'import');
        await waitFor(() => !!byId('ih-root').querySelector('.ih-bar'), 'barre de l\'import');
        assertEqual(byId('ih-back'), null, 'pas de « ← Dashboard » : le sous-header fait le retour');
      } finally { restore(); }
    });
  });
})();
