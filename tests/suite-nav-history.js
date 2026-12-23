/**
 * Non-regression suite : flèches précédent / suivant de l'en-tête (js/core/nav-history.js, 07/12/2026).
 *
 * Antoine : « on ne change pas d'URL dans le widget : peux-tu me prévoir en haut des flèches avant / arrière ? ». Le module tient un historique
 * en mémoire : la page affichée, l'onglet ou la vue choisis dans la page, le dossier ouvert du contrôle de gestion. Les boutons sont dans
 * l'en-tête (aucune ligne de plus) ; Alt+← / Alt+→ font la même chose.
 */
(function () {
  'use strict';

  const byId = id => document.getElementById(id);
  const NH = () => window.NavHistory;
  const click = el => fireMouse(el, 'click');
  const settle = () => new Promise(resolve => setTimeout(resolve, 25));
  const labels = () => NH().state().stack.map(item => item.label);
  const views = () => NH().state().stack.map(item => item.view);
  const START = 'view-installation-fonds'; // page de départ des tests : pas d'onglets de page, libellé « Installation des fonds »
  const TEST_TAB = { view: 'view-instances', attr: 'data-test-tab' }, TEST_ROW = { view: 'view-instances', attr: 'data-test-row' };
  const here = () => NH().state().index;
  const backBtn = () => byId('btn-hist-back'), forwardBtn = () => byId('btn-hist-forward');
  const visibleView = () => (document.querySelector('.view:not(.hidden)') || {}).id;

  // Une seule page visible, comme showView ; l'onglet de la barre de la page est allumé.
  function showOnly(id) {
    document.querySelectorAll('.view').forEach(view => view.classList.toggle('hidden', view.id !== id));
    document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.toggle('active', btn.dataset.view === id));
  }
  const nav = view => document.querySelector(`.nav-btn[data-view="${view}"]`);
  async function goTo(view) { showOnly(view); await settle(); }

  // État de départ rétabli après chaque test (pages, barre, historique) ; la barre reçoit le comportement que lui donne l'application.
  function snapshot() {
    const views = Array.from(document.querySelectorAll('.view')), classes = views.map(view => view.className);
    const active = Array.from(document.querySelectorAll('.nav-btn')).map(btn => btn.classList.contains('active'));
    const onNav = event => { const btn = event.target.closest && event.target.closest('.nav-btn[data-view]'); if (btn) showOnly(btn.dataset.view); };
    document.addEventListener('click', onNav);
    NH().wire();
    NH().TAB_GROUPS.push(TEST_TAB); NH().OPEN_ROWS.push(TEST_ROW); // une page sans vrais onglets, pour des onglets et des lignes fictifs
    showOnly(START);
    NH().rebase();
    return () => {
      NH().TAB_GROUPS.splice(NH().TAB_GROUPS.indexOf(TEST_TAB), 1); NH().OPEN_ROWS.splice(NH().OPEN_ROWS.indexOf(TEST_ROW), 1);
      document.removeEventListener('click', onNav);
      views.forEach((view, i) => { view.className = classes[i]; });
      document.querySelectorAll('.nav-btn').forEach((btn, i) => btn.classList.toggle('active', active[i]));
      NH().rebase();
    };
  }
  async function withStub(object, name, stub, run) {
    const original = object[name];
    object[name] = stub;
    try { await run(); } finally { object[name] = original; }
  }
  // Onglets de pages et lignes de dossier fictifs, dans les pages du squelette (retirés après le test).
  function addTabs(view, attr, values, current) {
    const host = document.createElement('div');
    host.setAttribute('data-test-tabs', '');
    values.forEach(([value, name]) => {
      const button = document.createElement('button');
      button.type = 'button'; button.setAttribute(attr, value); button.textContent = name;
      button.setAttribute('aria-selected', String(value === current));
      button.addEventListener('click', () => host.querySelectorAll('button').forEach(other => other.setAttribute('aria-selected', String(other === button))));
      host.appendChild(button);
    });
    byId(view).appendChild(host);
    return host;
  }
  function addRows(view, attr, keys) {
    const host = document.createElement('div');
    host.setAttribute('data-test-rows', '');
    keys.forEach(key => {
      const row = document.createElement('div');
      row.setAttribute(attr, key); row.setAttribute('aria-expanded', 'false'); row.tabIndex = 0; row.textContent = key;
      row.addEventListener('click', () => row.setAttribute('aria-expanded', String(row.getAttribute('aria-expanded') !== 'true')));
      host.appendChild(row);
    });
    byId(view).appendChild(host);
    return host;
  }
  const keydown = (key, extra, target) => {
    const event = new KeyboardEvent('keydown', Object.assign({ key, altKey: true, bubbles: true, cancelable: true }, extra || {}));
    (target || document.body).dispatchEvent(event);
    return event;
  };

  describe('Flèches précédent / suivant de l\'en-tête (js/core/nav-history.js)', function () {
    it('deux boutons dans l\'en-tête, désactivés au départ, dont l\'infobulle dit la raison et le raccourci', function () {
      const restore = snapshot();
      try {
        assertTrue(!!backBtn() && !!forwardBtn(), 'deux boutons');
        assertEqual(backBtn().tagName, 'BUTTON'); assertEqual(forwardBtn().tagName, 'BUTTON');
        assertEqual(backBtn().disabled, true); assertEqual(forwardBtn().disabled, true);
        assertIncludes(backBtn().title, 'Rien avant'); assertIncludes(backBtn().title, 'Alt+←');
        assertIncludes(forwardBtn().title, 'Rien après'); assertIncludes(forwardBtn().title, 'Alt+→');
        assertEqual(backBtn().getAttribute('aria-label'), backBtn().title, 'nom accessible = infobulle');
        assertEqual(byId('btn-hist-back').closest('.hist').getAttribute('role'), 'group');
      } finally { restore(); }
    });

    it('chaque page ouverte s\'ajoute ; « précédent » et « suivant » rouvrent les pages dans l\'ordre et l\'infobulle nomme la destination', async function () {
      const restore = snapshot();
      try {
        await goTo('view-dashboard'); await goTo('view-instances');
        assertDeepEqual(labels(), ['Installation des fonds', 'Finance', 'Instances']);
        assertEqual(here(), 2);
        assertEqual(backBtn().disabled, false); assertEqual(forwardBtn().disabled, true);
        assertIncludes(backBtn().title, 'Précédent : Finance');
        assertTrue(await NH().back(), 'on est allé en arrière');
        assertEqual(visibleView(), 'view-dashboard');
        assertDeepEqual(Array.from(document.querySelectorAll('.nav-btn.active')).map(btn => btn.dataset.view), ['view-dashboard'], 'l\'onglet de la barre suit');
        assertIncludes(backBtn().title, 'Précédent : Installation des fonds'); assertIncludes(forwardBtn().title, 'Suivant : Instances');
        click(backBtn()); await settle(); await settle();
        assertEqual(visibleView(), 'view-installation-fonds'); assertEqual(backBtn().disabled, true, 'au début, plus de « précédent »');
        click(forwardBtn()); await settle(); await settle();
        assertEqual(visibleView(), 'view-dashboard');
        assertDeepEqual(labels(), ['Installation des fonds', 'Finance', 'Instances'], 'se déplacer ne change pas l\'historique');
        assertEqual(here(), 1);
      } finally { restore(); }
    });

    it('un nouveau chemin efface ce qui était « après » (comme un navigateur) ; revenir sur la page déjà affichée n\'ajoute rien', async function () {
      const restore = snapshot();
      try {
        await goTo('view-dashboard'); await goTo('view-instances');
        await NH().back(); await NH().back();
        assertEqual(visibleView(), 'view-installation-fonds');
        await goTo('view-instances');
        assertDeepEqual(labels(), ['Installation des fonds', 'Instances'], 'le Dashboard et l\'ancienne suite sont oubliés');
        assertEqual(forwardBtn().disabled, true);
        await goTo('view-instances');
        NH().record();
        assertDeepEqual(labels(), ['Installation des fonds', 'Instances'], 'même page : pas d\'entrée en double');
      } finally { restore(); }
    });

    it('l\'onglet ou la vue choisis dans une page comptent (Conventions / Notifications) : « précédent » les remet, « suivant » aussi', async function () {
      const restore = snapshot();
      const tabs = addTabs('view-instances', 'data-test-tab', [['notif', 'Notifications'], ['conv', 'Conventions']], 'notif');
      try {
        await goTo('view-dashboard'); await goTo('view-instances');
        click(tabs.querySelector('[data-test-tab="conv"]')); await settle();
        assertDeepEqual(labels(), ['Installation des fonds', 'Finance', 'Instances · Notifications', 'Instances · Conventions'], 'l\'entrée de la page dit son onglet');
        await NH().back();
        assertEqual(tabs.querySelector('[data-test-tab="notif"]').getAttribute('aria-selected'), 'true', 'Notifications est de retour');
        assertEqual(visibleView(), 'view-instances');
        await NH().back();
        assertEqual(visibleView(), 'view-dashboard');
        await NH().forward(); await NH().forward();
        assertEqual(visibleView(), 'view-instances');
        assertEqual(tabs.querySelector('[data-test-tab="conv"]').getAttribute('aria-selected'), 'true', 'Conventions revient avec la page');
        assertEqual(forwardBtn().disabled, true);
      } finally { tabs.remove(); restore(); }
    });

    it('le libellé d\'un onglet est son nom court, sans son explication (« UB Invest », pas « UB Invest totaux par OPE »)', async function () {
      const restore = snapshot();
      const tabs = addTabs('view-instances', 'data-test-tab', [['ubinvest', 'UB Invest'], ['bo', 'BO']], 'ubinvest');
      try {
        tabs.querySelector('[data-test-tab="ubinvest"]').innerHTML = '<strong>UB Invest</strong> totaux par OPE';
        await goTo('view-instances');
        assertEqual(NH().state().stack[1].label, 'Instances · UB Invest');
      } finally { tabs.remove(); restore(); }
    });

    it('un onglet cliqué dans une page ouverte à l\'instant est bien noté sous cette entrée (l\'import dessine ses onglets après coup)', async function () {
      const restore = snapshot();
      try {
        await goTo('view-dashboard'); await goTo('view-instances'); // aucun onglet encore dessiné : l'entrée n'en sait rien
        assertDeepEqual(NH().state().stack[2].tabs, {});
        const tabs = addTabs('view-instances', 'data-test-tab', [['ubinvest', 'UB Invest'], ['bo', 'BO']], 'ubinvest'); // dessinés ensuite
        try {
          click(tabs.querySelector('[data-test-tab="bo"]')); await settle();
          assertDeepEqual(NH().state().stack.map(item => item.tabs['data-test-tab'] || ''), ['', '', 'ubinvest', 'bo'], 'l\'entrée de la page apprend son onglet avant le clic');
          await NH().back();
          assertEqual(tabs.querySelector('[data-test-tab="ubinvest"]').getAttribute('aria-selected'), 'true', 'UB Invest revient');
        } finally { tabs.remove(); }
      } finally { restore(); }
    });

    it('l\'import et le contrôle de gestion se rouvrent par leur open() (comme le sous-header), les autres pages par leur onglet de la barre', async function () {
      const restore = snapshot();
      try {
        const opened = [];
        await withStub(window.ImportHistoriquePage, 'open', () => { opened.push('import'); showOnly('view-import-historique'); return Promise.resolve(); }, async () => {
          await withStub(window.ControlGestionPage, 'open', () => { opened.push('cg'); showOnly('view-controle-gestion'); return Promise.resolve(); }, async () => {
            await goTo('view-dashboard'); await goTo('view-import-historique'); await goTo('view-controle-gestion');
            assertDeepEqual(views(), ['view-installation-fonds', 'view-dashboard', 'view-import-historique', 'view-controle-gestion']);
            assertEqual(NH().state().stack[2].label.indexOf('Import UB Invest'), 0); assertEqual(NH().state().stack[3].label.indexOf('Contrôle de gestion'), 0);
            await NH().back(); assertEqual(visibleView(), 'view-import-historique'); assertDeepEqual(opened, ['import']);
            await NH().back(); assertEqual(visibleView(), 'view-dashboard'); assertDeepEqual(opened, ['import'], 'le Dashboard passe par son onglet, pas par une page cachée');
            await NH().forward(); await NH().forward();
            assertEqual(visibleView(), 'view-controle-gestion'); assertDeepEqual(opened, ['import', 'import', 'cg']);
          });
        });
      } finally { restore(); }
    });

    it('la page OPE (4e entrée du sous-header) a son nom dans les flèches et se rouvre par son open(), comme l\'import et le contrôle', async function () {
      const restore = snapshot();
      try {
        const opened = [];
        await withStub(window.OpePage, 'open', () => { opened.push('ope'); showOnly('view-ope'); return Promise.resolve(); }, async () => {
          await goTo('view-dashboard'); await goTo('view-ope'); await goTo('view-installation-fonds');
          assertEqual(NH().state().stack.find(item => item.view === 'view-ope').label.indexOf('OPE'), 0, 'la destination est nommée « OPE »');
          await NH().back();
          assertEqual(visibleView(), 'view-ope'); assertDeepEqual(opened, ['ope']);
        });
      } finally { restore(); }
    });

    it('Plan d\'engagement et RH (5e et 6e entrées) ont leur nom dans les flèches, se rouvrent par leur open() ; Plan d\'engagement revient sur l\'année choisie', async function () {
      const restore = snapshot();
      const years = addTabs('view-plan-engagement', 'data-fnp-year', [['2025', '2025'], ['2026', '2026']], '2026');
      try {
        const opened = [];
        await withStub(window.PlanEngagementPage, 'open', () => { opened.push('plan'); showOnly('view-plan-engagement'); return Promise.resolve(); }, async () => {
          await withStub(window.RhPage, 'open', () => { opened.push('rh'); showOnly('view-rh'); return Promise.resolve(); }, async () => {
            await goTo('view-dashboard'); await goTo('view-plan-engagement');
            click(years.querySelector('[data-fnp-year="2025"]')); await settle();
            await goTo('view-rh'); await goTo('view-installation-fonds');
            const stack = NH().state().stack;
            assertEqual(stack.find(item => item.view === 'view-plan-engagement').label.indexOf('Plan d\'engagement'), 0, 'la destination est nommée « Plan d\'engagement »');
            assertEqual(stack.find(item => item.view === 'view-rh').label, 'RH', 'et « RH »');
            await NH().back(); assertEqual(visibleView(), 'view-rh'); assertDeepEqual(opened, ['rh']);
            await NH().back();
            assertEqual(visibleView(), 'view-plan-engagement'); assertDeepEqual(opened, ['rh', 'plan']);
            assertEqual(years.querySelector('[data-fnp-year="2025"]').getAttribute('aria-selected'), 'true', 'l\'année 2025 revient avec la page');
          });
        });
      } finally { years.remove(); restore(); }
    });

    it('le dossier ouvert d\'une page est retenu dans l\'entrée de la page, sans en ajouter à chaque ouverture ; il revient avec la page', async function () {
      const restore = snapshot();
      const rows = addRows('view-instances', 'data-test-row', ['OPE-1', 'OPE-2', 'OPE-3']);
      const isOpen = key => rows.querySelector(`[data-test-row="${key}"]`).getAttribute('aria-expanded') === 'true';
      try {
        await goTo('view-dashboard'); await goTo('view-instances');
        click(rows.querySelector('[data-test-row="OPE-2"]')); await settle();
        click(rows.querySelector('[data-test-row="OPE-3"]')); await settle();
        assertDeepEqual(labels(), ['Installation des fonds', 'Finance', 'Instances'], 'deux dossiers ouverts : toujours trois entrées');
        assertDeepEqual(NH().state().stack[2].open.map(item => item[1]), ['OPE-2', 'OPE-3']);
        await goTo('view-dashboard');
        rows.querySelectorAll('[data-test-row]').forEach(row => row.setAttribute('aria-expanded', 'false')); // la page rouverte repart fermée
        await NH().back();
        assertEqual(visibleView(), 'view-instances');
        assertTrue(!isOpen('OPE-1') && isOpen('OPE-2') && isOpen('OPE-3'), 'les mêmes dossiers sont rouverts : ' + [1, 2, 3].map(n => isOpen('OPE-' + n)).join());
        assertEqual(here(), 4 - 1 - 1 + 0, 'on est revenu sur la page, pas sur une entrée de plus'); // 0 Installation, 1 Dashboard, 2 Instances, 3 Dashboard : « précédent » = 2
        click(rows.querySelector('[data-test-row="OPE-2"]')); await settle(); // on en referme un : mémorisé aussi
        await goTo('view-dashboard'); await NH().back();
        assertTrue(!isOpen('OPE-2') && isOpen('OPE-3'), 'le dossier refermé reste fermé');
      } finally { rows.remove(); restore(); }
    });

    it('les onglets, vues et lignes repérés existent bien dans le code des pages (un renommage casserait l\'historique en silence)', async function () {
      const pageOf = { 'data-admin-tab': 'page-administratif', 'data-todo-tab': 'page-todo', 'data-annu-tab': 'page-annuaire', 'data-annu-view': 'page-annuaire', 'data-ih-tab': 'page-import-historique', 'data-cg-view': 'page-controle-gestion', 'data-cg-row': 'page-controle-gestion', 'data-cg-srow': 'page-controle-gestion' };
      const sources = {};
      for (const group of NH().TAB_GROUPS.concat(NH().OPEN_ROWS)) {
        if (!pageOf[group.attr]) continue; // groupes de test
        const file = pageOf[group.attr];
        sources[file] = sources[file] || await (await fetch('../js/pages/' + file + '.js', { cache: 'no-store' })).text();
        assertTrue(sources[file].includes(group.attr), group.attr + ' dans ' + file);
        assertTrue(/aria-selected|aria-pressed|aria-expanded/.test(sources[file]), file + ' marque l\'élément en cours (aria-…)');
      }
      ['data-admin-tab', 'data-todo-tab', 'data-annu-tab', 'data-annu-view', 'data-ih-tab', 'data-cg-view'].forEach(attr => assertTrue(NH().TAB_GROUPS.some(group => group.attr === attr), attr + ' est repéré'));
      ['data-cg-row', 'data-cg-srow'].forEach(attr => assertTrue(NH().OPEN_ROWS.some(group => group.attr === attr), attr + ' est repéré'));
    });

    it('Alt+← / Alt+→ font la même chose que les boutons ; refusés dans un champ de saisie, sous une fenêtre modale, avec Maj ou Ctrl, et sans destination (le navigateur garde son « précédent »)', async function () {
      const restore = snapshot();
      const input = document.createElement('input'); document.body.appendChild(input);
      let modal = null;
      try {
        const none = keydown('ArrowLeft'); assertEqual(none.defaultPrevented, false, 'rien avant : l\'événement n\'est pas pris');
        await goTo('view-dashboard');
        const typed = keydown('ArrowLeft', {}, input); await settle();
        assertEqual(typed.defaultPrevented, false, 'dans un champ : jamais'); assertEqual(visibleView(), 'view-dashboard');
        assertEqual(keydown('ArrowLeft', { shiftKey: true }).defaultPrevented, false, 'avec Maj : non');
        assertEqual(keydown('ArrowLeft', { ctrlKey: true }).defaultPrevented, false, 'avec Ctrl : non');
        assertEqual(keydown('ArrowLeft', { altKey: false }).defaultPrevented, false, 'sans Alt : non');
        modal = document.createElement('div'); modal.setAttribute('aria-modal', 'true'); modal.textContent = 'fenêtre'; modal.style.cssText = 'display:block;position:fixed;left:0;top:0;width:10px;height:10px'; document.body.appendChild(modal);
        const host = byId('app-dom'), shown = host.getAttribute('style'); host.style.display = 'block';
        try { assertEqual(keydown('ArrowLeft').defaultPrevented, false, 'sous une fenêtre modale : non'); assertEqual(visibleView(), 'view-dashboard'); }
        finally { if (shown == null) host.removeAttribute('style'); else host.setAttribute('style', shown); }
        modal.remove(); modal = null;
        const back = keydown('ArrowLeft'); await settle(); await settle();
        assertEqual(back.defaultPrevented, true, 'Alt+← pris');
        assertEqual(visibleView(), 'view-installation-fonds');
        assertEqual(keydown('ArrowLeft').defaultPrevented, false, 'au début : le navigateur reprend la main');
        const forward = keydown('ArrowRight'); await settle(); await settle();
        assertEqual(forward.defaultPrevented, true, 'Alt+→ pris'); assertEqual(visibleView(), 'view-dashboard');
      } finally { input.remove(); if (modal) modal.remove(); restore(); }
    });

    it('tant que les tables ne sont pas toutes lues, rien ne s\'ouvre (l\'import ou le contrôle s\'ouvriraient vides) ; le verrou de chargement met aussi de côté le clic sur une flèche', async function () {
      const restore = snapshot();
      const original = window.SuiviApp.isDataComplete;
      try {
        await goTo('view-dashboard');
        window.SuiviApp.isDataComplete = () => false;
        assertEqual(await NH().back(), false, 'refusé');
        assertEqual(visibleView(), 'view-dashboard');
        assertEqual(keydown('ArrowLeft').defaultPrevented, true, 'le raccourci est pris puis refusé : pas de double navigation du navigateur');
        window.SuiviApp.isDataComplete = original;
        assertEqual(await NH().back(), true);
        const source = await (await fetch('../js/app.js', { cache: 'no-store' })).text();
        assertTrue(/LOCKED_CLICK_SELECTOR = '[^']*\.hist-btn/.test(source), 'les flèches sont dans le verrou de chargement');
      } finally { window.SuiviApp.isDataComplete = original; restore(); }
    });

    it('rebase() repart de la page affichée (la page retenue du dernier passage n\'est pas un pas de la personne) ; l\'historique est plafonné', async function () {
      const restore = snapshot();
      try {
        await goTo('view-dashboard');
        NH().rebase();
        assertDeepEqual(labels(), ['Finance']); assertEqual(backBtn().disabled, true);
        for (let i = 0; i < 70; i++) { showOnly(i % 2 ? 'view-dashboard' : 'view-installation-fonds'); await settle(); }
        const state = NH().state();
        assertTrue(state.stack.length <= 60 && state.stack.length >= 50, 'plafond : ' + state.stack.length);
        assertEqual(state.index, state.stack.length - 1);
      } finally { restore(); }
    });

    it('mise en page (feuille du widget) : deux pastilles de 30 px dans une capsule, comme la barre ; désactivé = atténué mais lisible', async function () {
      const restore = snapshot();
      const host = byId('app-dom'), before = host.getAttribute('style');
      const style = document.createElement('style');
      style.textContent = await (await fetch('../style.css', { cache: 'no-store' })).text();
      document.head.appendChild(style);
      host.style.cssText = 'display:block;position:absolute;left:0;top:0;width:1200px';
      try {
        const pill = byId('btn-hist-back').closest('.hist').getBoundingClientRect(), a = backBtn().getBoundingClientRect(), b = forwardBtn().getBoundingClientRect();
        assertEqual(Math.round(a.width), 30); assertEqual(Math.round(a.height), 30);
        assertTrue(pill.height >= 34 && pill.height <= 38, 'capsule : ' + pill.height + ' px de haut');
        assertEqual(Math.round(b.left - a.right), 2, 'deux pastilles à 2 px l\'une de l\'autre');
        // Rendu grisé commun (23/12/2026, tests/suite-grise.js) : c'est le dessin de la flèche qui s'éteint, pas la pastille entière.
        const drawn = button => getComputedStyle(button.querySelector('svg')).opacity;
        assertEqual(drawn(backBtn()), '0.45', 'désactivé : atténué');
        assertEqual(getComputedStyle(backBtn()).cursor, 'not-allowed');
        await goTo('view-dashboard');
        assertEqual(drawn(backBtn()), '1'); assertEqual(getComputedStyle(backBtn()).cursor, 'pointer');
        assertEqual(drawn(forwardBtn()), '0.45');
      } finally {
        if (before == null) host.removeAttribute('style'); else host.setAttribute('style', before);
        style.remove(); restore();
      }
    });
  });
})();
