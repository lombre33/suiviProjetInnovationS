/**
 * Non-regression suite : menu ▾ de l'onglet Dashboard (07/12/2026).
 *
 * Antoine : « l'accès au tableau d'import et au contrôle de gestion ne passe plus par raccourci mais par un menu sous le Dashboard, et on garde
 * l'en-tête tout le temps ». Choix fait sur maquette : menu déroulant (aucune ligne de place en plus ; le sous-header aurait ajouté 46 px aux barres
 * du Dashboard et de l'import).
 *  - js/core/nav-menu.js : la flèche ouvre trois entrées (Dashboard, Import UB Invest, Contrôle de gestion), clavier et souris, entrée en cours marquée ;
 *  - js/pages/page-import-historique.js, page-controle-gestion.js : l'onglet Dashboard reste allumé quand une de ces pages est ouverte (avant, aucun onglet
 *    ne l'était) ; le bouton de retour de l'import (« ← Dashboard », comme celui du contrôle) ramène au Dashboard, onglet allumé.
 * Les raccourcis Alt+Maj+I et Alt+Maj+G restent (testés dans suite-import-historique.js et suite-controle-gestion.js).
 */
(function () {
  'use strict';

  const byId = id => document.getElementById(id);
  const NM = () => window.NavMenu;
  const click = el => fireMouse(el, 'click');
  const key = (el, k) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  const items = () => Array.from(document.querySelectorAll('#nav-dashboard-menu .nav-menu-item'));
  const itemOf = name => document.querySelector(`#nav-dashboard-menu [data-nav-menu="${name}"]`);
  const menu = () => byId('nav-dashboard-menu');
  const caret = () => byId('btn-dashboard-menu');
  const activeIds = () => Array.from(document.querySelectorAll('.nav-btn.active')).map(btn => btn.id || btn.dataset.view);

  // Remet la barre et les pages dans l'état de départ d'une suite : menu fermé, aucun onglet allumé de plus.
  function snapshot() {
    const views = Array.from(document.querySelectorAll('.view')), classes = views.map(view => view.className);
    const active = Array.from(document.querySelectorAll('.nav-btn')).map(btn => btn.classList.contains('active'));
    NM().wire();
    return () => {
      NM().close();
      views.forEach((view, i) => { view.className = classes[i]; });
      document.querySelectorAll('.nav-btn').forEach((btn, i) => btn.classList.toggle('active', active[i]));
    };
  }
  // Une seule page visible (les suites précédentes laissent parfois une autre page affichée : l'entrée « en cours » du menu, et donc le premier focus, en dépendent).
  const showOnly = id => document.querySelectorAll('.view').forEach(view => view.classList.toggle('hidden', view.id !== id));
  // Remplace une méthode le temps d'un test.
  async function withStub(object, name, stub, run) {
    const original = object[name];
    object[name] = stub;
    try { await run(); } finally { object[name] = original; }
  }

  // Le squelette de test est caché (display:none) : le focus n'y marche pas. On l'affiche le temps du test, avec la feuille de style du widget si
  // `withCss` (pour mesurer la vraie mise en page, dont l'attribut hidden face à display:flex).
  async function visibly(fn, withCss) {
    const host = byId('app-dom'), before = host.getAttribute('style'), styles = [];
    if (withCss) { const style = document.createElement('style'); style.textContent = await (await fetch('../style.css', { cache: 'no-store' })).text(); document.head.appendChild(style); styles.push(style); }
    host.style.cssText = 'display:block;position:absolute;left:0;top:0;width:1200px';
    try { await fn(); } finally {
      if (before == null) host.removeAttribute('style'); else host.setAttribute('style', before);
      styles.forEach(style => style.remove());
    }
  }

  describe('Menu de l\'onglet Dashboard (js/core/nav-menu.js)', function () {
    it('la barre contient la flèche et le menu fermé, avec trois entrées dont les raccourcis clavier', function () {
      const restore = snapshot();
      try {
        assertTrue(!!caret() && !!menu(), 'flèche et menu présents');
        assertEqual(menu().hidden, true, 'fermé au départ');
        assertEqual(caret().getAttribute('aria-expanded'), 'false');
        assertEqual(caret().getAttribute('aria-haspopup'), 'menu');
        assertDeepEqual(items().map(item => item.getAttribute('data-nav-menu')), ['dashboard', 'import', 'cg']);
        assertIncludes(itemOf('import').textContent, 'Alt+Maj+I'); assertIncludes(itemOf('cg').textContent, 'Alt+Maj+G');
        assertTrue(!!document.querySelector('.nav-split > #btn-dashboard + #btn-dashboard-menu'), 'l\'onglet Dashboard et sa flèche sont côte à côte');
        assertEqual(document.querySelectorAll('#btn-dashboard[data-view="view-dashboard"].nav-btn').length, 1, 'l\'onglet Dashboard garde son rôle (page, nouvel onglet, page retenue)');
        assertEqual(document.querySelectorAll('.nav-btn[data-view="view-import-historique"], .nav-btn[data-view="view-controle-gestion"]').length, 0, 'les deux pages ne sont pas des onglets de la barre');
      } finally { restore(); }
    });

    it('un clic sur la flèche ouvre le menu, un second le referme ; un clic ailleurs, ou sur l\'onglet Dashboard, le referme aussi', function () {
      const restore = snapshot();
      try {
        click(caret());
        assertEqual(menu().hidden, false); assertEqual(caret().getAttribute('aria-expanded'), 'true'); assertTrue(NM().isOpen());
        click(caret());
        assertEqual(menu().hidden, true); assertEqual(caret().getAttribute('aria-expanded'), 'false');
        click(caret()); click(document.body);
        assertEqual(menu().hidden, true, 'clic ailleurs : fermé');
        click(caret()); click(byId('btn-dashboard'));
        assertEqual(menu().hidden, true, 'clic sur l\'onglet Dashboard : fermé');
      } finally { restore(); }
    });

    it('« Import UB Invest » ouvre la page d\'import (comme Alt+Maj+I) et ferme le menu ; « Contrôle de gestion » ouvre le contrôle (comme Alt+Maj+G)', async function () {
      const restore = snapshot();
      try {
        const opened = [];
        await withStub(window.ImportHistoriquePage, 'open', () => { opened.push('import'); return Promise.resolve(); }, async () => {
          await withStub(window.ControlGestionPage, 'open', () => { opened.push('cg'); return Promise.resolve(); }, async () => {
            click(caret()); click(itemOf('import'));
            assertDeepEqual(opened, ['import']); assertEqual(menu().hidden, true, 'le menu se referme');
            click(caret()); click(itemOf('cg'));
            assertDeepEqual(opened, ['import', 'cg']); assertEqual(menu().hidden, true);
          });
        });
      } finally { restore(); }
    });

    it('« Dashboard » revient à la page Dashboard par l\'onglet de la barre (même chemin que son clic : page retenue, rendu, nouvel onglet)', function () {
      const restore = snapshot();
      try {
        let clicks = 0;
        const count = () => { clicks += 1; };
        byId('btn-dashboard').addEventListener('click', count);
        try { click(caret()); click(itemOf('dashboard')); } finally { byId('btn-dashboard').removeEventListener('click', count); }
        assertEqual(clicks, 1, 'l\'onglet Dashboard a reçu le clic');
        assertEqual(menu().hidden, true);
      } finally { restore(); }
    });

    it('au clavier : ↓ sur la flèche ouvre et place le focus ; ↑↓ parcourent en boucle ; Début/Fin ; Échap referme et rend le focus à la flèche', async function () {
      const restore = snapshot();
      try { await visibly(() => {
        showOnly('view-todo'); // aucune entrée « en cours » : le focus d'ouverture va à la première
        caret().focus();
        key(caret(), 'ArrowDown');
        assertEqual(menu().hidden, false, 'ouvert au clavier');
        assertEqual(document.activeElement, itemOf('dashboard'), 'focus sur la première entrée (ou l\'entrée en cours)');
        key(document.activeElement, 'ArrowDown'); assertEqual(document.activeElement, itemOf('import'));
        key(document.activeElement, 'ArrowDown'); assertEqual(document.activeElement, itemOf('cg'));
        key(document.activeElement, 'ArrowDown'); assertEqual(document.activeElement, itemOf('dashboard'), 'en boucle');
        key(document.activeElement, 'ArrowUp'); assertEqual(document.activeElement, itemOf('cg'), 'en boucle vers le haut');
        key(document.activeElement, 'Home'); assertEqual(document.activeElement, itemOf('dashboard'));
        key(document.activeElement, 'End'); assertEqual(document.activeElement, itemOf('cg'));
        key(document.activeElement, 'Escape');
        assertEqual(menu().hidden, true, 'Échap referme');
        assertEqual(document.activeElement, caret(), 'le focus revient à la flèche');
        key(caret(), 'Escape');
        assertEqual(menu().hidden, true, 'Échap menu fermé : rien ne se passe');
      }); } finally { restore(); }
    });

    it('Tab sort du menu et le referme (aucun menu oublié ouvert)', async function () {
      const restore = snapshot();
      try { await visibly(() => {
        showOnly('view-todo');
        NM().open(true);
        assertEqual(menu().hidden, false);
        assertEqual(document.activeElement, itemOf('dashboard'), 'le focus est dans le menu');
        key(document.activeElement, 'Tab');
        assertEqual(menu().hidden, true);
      }); } finally { restore(); }
    });

    it('l\'entrée de la page affichée est marquée (aria-current) à l\'ouverture : Dashboard, Import, Contrôle de gestion', function () {
      const restore = snapshot();
      try {
        const show = showOnly;
        const current = () => items().filter(item => item.getAttribute('aria-current') === 'page').map(item => item.getAttribute('data-nav-menu'));
        show('view-dashboard'); NM().open(); assertDeepEqual(current(), ['dashboard']); assertTrue(itemOf('dashboard').classList.contains('is-current')); NM().close();
        show('view-import-historique'); NM().open(); assertDeepEqual(current(), ['import']); NM().close();
        show('view-controle-gestion'); NM().open(); assertDeepEqual(current(), ['cg']); NM().close();
        show('view-todo'); NM().open(); assertDeepEqual(current(), [], 'une autre page : aucune entrée marquée'); NM().close();
      } finally { restore(); }
    });

    it('mise en page (feuille de style du widget) : fermé il n\'occupe rien ; ouvert il flotte sous l\'onglet, à son aplomb, sans pousser la page', async function () {
      const restore = snapshot();
      try { await visibly(() => {
        const split = document.querySelector('.nav-split');
        assertEqual(getComputedStyle(menu()).display, 'none', 'fermé : display none (l\'attribut hidden n\'est pas battu par display:flex)');
        const heightBefore = byId('app-dom').getBoundingClientRect().height, splitBefore = split.getBoundingClientRect();
        NM().open();
        const box = menu().getBoundingClientRect(), tab = split.getBoundingClientRect();
        assertEqual(getComputedStyle(menu()).position, 'absolute', 'flottant');
        assertTrue(box.top >= tab.bottom, 'sous l\'onglet');
        assertTrue(Math.abs(box.left - tab.left) <= 1, 'aligné à gauche de l\'onglet Dashboard');
        assertTrue(box.width >= 260, 'assez large pour « Contrôle de gestion » et son raccourci');
        assertEqual(byId('app-dom').getBoundingClientRect().height, heightBefore, 'aucune hauteur de plus pour la page : le menu ne pousse rien');
        assertEqual(split.getBoundingClientRect().height, splitBefore.height, 'l\'onglet ne change pas de hauteur');
        items().forEach(item => assertTrue(item.getBoundingClientRect().height >= 36, 'entrée assez haute pour être cliquée'));
      }, true); } finally { restore(); }
    });

    it('wire() est sans danger si on la rappelle : un clic sur la flèche n\'ouvre pas puis ne referme pas aussitôt', function () {
      const restore = snapshot();
      try {
        NM().wire(); NM().wire();
        click(caret());
        assertEqual(menu().hidden, false, 'un seul écouteur : ouvert');
      } finally { restore(); }
    });
  });

  describe('Onglet Dashboard allumé sur l\'import et le contrôle de gestion', function () {
    it('ouvrir le contrôle de gestion allume l\'onglet Dashboard (et lui seul) ; « ← Dashboard » le laisse allumé', async function () {
      const restore = snapshot();
      try {
        document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.toggle('active', btn.id === 'btn-projects'));
        await window.ControlGestionPage.open();
        assertDeepEqual(activeIds(), ['btn-dashboard'], 'Dashboard seul est allumé');
        assertEqual(byId('view-controle-gestion').classList.contains('hidden'), false);
        const back = byId('cg-root').querySelector('[data-cg-back]');
        if (back) click(back);
        assertDeepEqual(activeIds(), ['btn-dashboard']);
        window.ControlGestionPage.resetState();
      } finally { restore(); }
    });

    it('ouvrir l\'import (Alt+Maj+I) allume l\'onglet Dashboard et lui seul ; « ← Dashboard » ramène au Dashboard, toujours seul allumé', async function () {
      const restore = snapshot();
      try {
        document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.toggle('active', btn.id === 'btn-projects'));
        document.dispatchEvent(new KeyboardEvent('keydown', { altKey: true, shiftKey: true, code: 'KeyI', bubbles: true }));
        await waitFor(() => !byId('view-import-historique').classList.contains('hidden'), 'page d\'import ouverte');
        assertDeepEqual(activeIds(), ['btn-dashboard'], 'Dashboard seul est allumé');
        await waitFor(() => !!byId('ih-back'), 'bouton retour');
        assertEqual(byId('ih-back').textContent.trim(), '← Dashboard', 'le bouton dit où il mène, comme celui du contrôle de gestion');
        click(byId('ih-back'));
        assertEqual(byId('view-dashboard').classList.contains('hidden'), false, 'le Dashboard est affiché');
        assertEqual(byId('view-import-historique').classList.contains('hidden'), true, 'l\'import est refermé');
        assertDeepEqual(activeIds(), ['btn-dashboard'], 'un seul onglet allumé : Dashboard');
      } finally { restore(); }
    });
  });
})();
