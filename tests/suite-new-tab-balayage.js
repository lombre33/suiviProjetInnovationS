/**
 * Balayage « nouvel onglet » (règle d'Antoine du 30/11/2026, rappelée le 08/12/2026 : « On n'oublie ENCORE des consignes, c'est maladif »).
 *
 * LA RÈGLE : toute entrée de navigation du widget — onglet de la barre, entrée du sous-header Finance, onglet ou vue d'une page —
 * s'ouvre dans un nouvel onglet du navigateur au clic molette ou Ctrl/Cmd/Maj + clic, et le nouvel onglet retrouve la même page, la
 * même sous-page et le même onglet. Cette suite est le garde-fou : elle échoue dès qu'un onglet existe (ou s'ajoute un jour) sans
 * être inscrit au registre de js/core/new-tab.js (NavHistory.TAB_GROUPS + NewTab.EXTRA_TABS).
 *
 *  1. Le registre : chaque entrée inscrite est reconnue (page + onglet), jamais dans une fenêtre ni hors de sa page.
 *  2. Les clics : Ctrl / Cmd / Maj + clic et clic molette sur CHAQUE onglet inscrit et sur CHAQUE entrée du sous-header (y compris la copie
 *     de la barre du contrôle de gestion) ouvrent un onglet, déposent { view, tabs } et ne changent rien dans l'onglet courant.
 *  3. Le démarrage : le nouvel onglet affiche la page, la sous-page (contrôle de gestion + sa vue) et choisit l'onglet demandé.
 *  4. Le balayage du code (index.html + chaque script) : un onglet écrit dans le code sans être inscrit fait échouer la suite.
 *     Le balayage du VRAI écran (toutes les pages, tous les profils de données) est dans tests/run-parcours.js.
 */
(function () {
  'use strict';

  const NT = () => window.NewTab;
  const app = () => window.SuiviApp;
  const byId = id => document.getElementById(id);
  const REFERRER_FULL = 'https://grist.example.org/o/equipe/AbCd1234/Suivi/p/4';
  const ENV = { referrer: REFERRER_FULL, ancestorOrigin: 'https://grist.example.org', widgetUrl: 'https://widgets.example.org/suivi/' };
  const mouse = (type, init) => new MouseEvent(type, Object.assign({ bubbles: true, cancelable: true }, init));
  const requests = () => NT()._internals.loadRequests(Date.now());
  const clearRequests = () => localStorage.removeItem(NT()._internals.REQUEST_KEY);
  const visibleViews = () => Array.from(document.querySelectorAll('.view')).filter(view => !view.classList.contains('hidden')).map(view => view.id);
  const readMirror = () => { try { return JSON.parse(localStorage.getItem('suiviProjetInnovationS:lastView')); } catch (err) { return null; } };

  // window.open espionné (aucun vrai onglet) ; l'accusé de réception n'est pas attendu (aucun message d'échec pendant le test).
  function spyOpen() {
    const original = window.open, delay = NT().config.ackTimeoutMs, calls = [];
    window.open = function () { calls.push(Array.from(arguments)); return null; };
    NT().config.ackTimeoutMs = 3600000;
    return { calls, restore() { window.open = original; NT().config.ackTimeoutMs = delay; clearRequests(); NT().reset(); } };
  }
  // Un onglet fictif d'un groupe du registre : l'élément porte l'attribut du groupe (et celui de `within`), posé dans la page du groupe.
  function fakeTab(group, value) {
    const element = document.createElement('button');
    element.type = 'button'; element.setAttribute(group.attr, value);
    if (group.within) {
      const match = group.within.match(/^\[([\w-]+)="([^"]*)"\]$/);
      if (!match) throw new Error(`« within » de ${group.attr} : seule la forme [attribut="valeur"] est gérée par ce test (${group.within})`);
      element.setAttribute(match[1], match[2]);
    }
    return element;
  }
  // Pose `element` dans la page `viewId` du squelette (créée le temps du test si le squelette ne l'a pas) ; rend de quoi tout retirer.
  function placeIn(viewId, element) {
    let host = byId(viewId), created = false;
    if (!host) { host = document.createElement('main'); host.id = viewId; host.className = 'view hidden'; byId('app-dom').appendChild(host); created = true; }
    host.appendChild(element);
    return () => { element.remove(); if (created) host.remove(); };
  }

  describe('Nouvel onglet : le registre des entrées de navigation (js/core/new-tab.js)', function () {
    it('chaque onglet ou vue inscrit est reconnu : sa page et son onglet ; un onglet imbriqué (nom, compteur) compte comme lui', function () {
      const groups = NT().tabGroups();
      assertTrue(groups.length >= 12, 'le registre n\'est pas vide : ' + groups.length);
      groups.forEach(group => {
        const element = fakeTab(group, 'zz'), inner = document.createElement('strong');
        element.appendChild(inner);
        const undo = placeIn(group.view, element);
        try {
          assertDeepEqual(NT().targetOf(element), { view: group.view, tabs: { [group.attr]: 'zz' } }, `${group.view} ${group.attr}`);
          assertDeepEqual(NT().targetOf(inner), { view: group.view, tabs: { [group.attr]: 'zz' } }, `un clic sur le texte de ${group.attr}`);
          assertTrue(element.matches(NT().controlSelector()), `${group.attr} est dans controlSelector()`);
        } finally { undo(); }
      });
    });

    it('jamais dans une fenêtre (fiche projet, diagnostic, aide), jamais hors de sa page, jamais un bouton ordinaire', function () {
      const group = NT().tabGroups()[0];
      const window1 = document.createElement('div'); window1.className = 'cp-modal';
      const inModal = fakeTab(group, 'zz'); window1.appendChild(inModal);
      const undoModal = placeIn(group.view, window1);
      const outside = fakeTab(group, 'zz'), undoOutside = placeIn('view-qui-n-existe-pas', outside);
      const plain = document.createElement('button'); plain.setAttribute('data-act', 'save'); const undoPlain = placeIn(group.view, plain);
      try {
        assertEqual(NT().targetOf(inModal), null, 'dans une fenêtre');
        assertEqual(NT().targetOf(outside), null, 'un attribut identique dans une autre page n\'est pas cet onglet');
        assertEqual(NT().targetOf(plain), null, 'un bouton ordinaire');
        assertEqual(NT().targetOf(null), null);
        ['[role=dialog]', '[aria-modal=true]', '.ih-modal', '.in-modal'].forEach(selector => assertTrue(NT().WINDOW_SELECTOR.includes(selector), selector + ' est une fenêtre'));
      } finally { undoPlain(); undoOutside(); undoModal(); }
    });

    it('la barre de navigation et chaque entrée du sous-header Finance mènent à leur page', function () {
      document.querySelectorAll('.nav-btn[data-view]').forEach(button => assertDeepEqual(NT().targetOf(button), { view: button.dataset.view, tabs: {} }, button.textContent.trim()));
      const entries = Array.from(document.querySelectorAll('[data-subnav]'));
      assertTrue(entries.length >= 6, 'les six entrées du sous-header : ' + entries.length);
      const expected = { dashboard: 'view-dashboard', import: 'view-import-historique', cg: 'view-controle-gestion', ope: 'view-ope', plan: 'view-plan-engagement', rh: 'view-rh' };
      Object.keys(expected).forEach(key => assertDeepEqual(NT().targetOf(document.querySelector(`[data-subnav="${key}"]`)), { view: expected[key], tabs: {} }, key));
      Object.keys(window.SubNav.VIEW_OF_KEY).forEach(key => assertTrue(!!expected[key], 'le sous-header a une entrée « ' + key + ' » que ce test ne connaît pas : l\'ajouter ici'));
    });
  });

  describe('Nouvel onglet : clic molette / Ctrl+clic sur TOUTE entrée de navigation (js/app.js)', function () {
    it('chaque onglet ou vue du registre : Ctrl, Cmd, Maj + clic et clic molette ouvrent un nouvel onglet à la bonne page et au bon onglet, sans rien changer ici', async function () {
      app().wireNewTabNav(); NT().setEnvironment(ENV);
      const spy = spyOpen();
      try {
        for (const group of NT().tabGroups()) {
          const element = fakeTab(group, 'zz');
          let pageClicks = 0; element.addEventListener('click', () => { pageClicks++; });
          const undo = placeIn(group.view, element);
          const before = visibleViews().join();
          try {
            const gestures = [() => element.dispatchEvent(mouse('click', { ctrlKey: true })), () => element.dispatchEvent(mouse('click', { metaKey: true })),
              () => element.dispatchEvent(mouse('click', { shiftKey: true })), () => element.dispatchEvent(mouse('auxclick', { button: 1 }))];
            const down = mouse('mousedown', { button: 1 }); element.dispatchEvent(down);
            assertTrue(down.defaultPrevented, `${group.attr} : pas de défilement automatique au clic molette`);
            for (const gesture of gestures) {
              const opened = spy.calls.length; clearRequests();
              gesture();
              await waitFor(() => spy.calls.length === opened + 1, `${group.attr} : un onglet ouvert`);
              const posted = requests().filter(r => r.view === group.view);
              assertEqual(posted.length, 1, `${group.attr} : une demande`);
              assertDeepEqual(posted[0].tabs, { [group.attr]: 'zz' }, `${group.attr} : l'onglet demandé`);
            }
            assertEqual(pageClicks, 0, `${group.attr} : les écouteurs de la page ne se déclenchent pas`);
            assertEqual(visibleViews().join(), before, `${group.attr} : la page de cet onglet ne change pas`);
          } finally { undo(); }
        }
      } finally { spy.restore(); }
    });

    it('chaque entrée du sous-header Finance, y compris sa copie dans la barre du contrôle de gestion', async function () {
      app().wireNewTabNav(); NT().setEnvironment(ENV);
      const spy = spyOpen();
      const copy = document.createElement('div'); copy.innerHTML = window.SubNav.tabsHtml('cg');
      const undo = placeIn('view-controle-gestion', copy);
      try {
        const expected = window.SubNav.VIEW_OF_KEY;
        const buttons = Array.from(document.querySelectorAll('[data-subnav]'));
        assertTrue(buttons.length >= 12, 'la bande + la copie du contrôle : ' + buttons.length);
        for (const button of buttons) {
          const key = button.getAttribute('data-subnav'), before = visibleViews().join(), opened = spy.calls.length; clearRequests();
          button.dispatchEvent(mouse('auxclick', { button: 1 }));
          await waitFor(() => spy.calls.length === opened + 1, `entrée « ${key} » : un onglet ouvert`);
          assertEqual(requests()[0].view, expected[key], `entrée « ${key} » : sa page`);
          button.dispatchEvent(mouse('click', { ctrlKey: true }));
          await waitFor(() => spy.calls.length === opened + 2, `entrée « ${key} » : Ctrl+clic`);
          assertEqual(visibleViews().join(), before, `entrée « ${key} » : rien ne change ici`);
        }
      } finally { undo(); spy.restore(); }
    });

    it('l\'infobulle dit comment ouvrir un nouvel onglet, sur les entrées dessinées après coup comme sur les autres, sans effacer la leur ni se répéter', function () {
      app().wireNewTabNav();
      const group = NT().tabGroups().find(item => item.view === 'view-todo') || NT().tabGroups()[0];
      const bare = fakeTab(group, 'a'), titled = fakeTab(group, 'b'); titled.title = 'Les notifications du jour';
      const ordinary = document.createElement('button'); ordinary.setAttribute('data-act', 'save');
      const undo = [placeIn(group.view, bare), placeIn(group.view, titled), placeIn(group.view, ordinary)];
      try {
        [bare, titled, ordinary].forEach(element => element.dispatchEvent(mouse('mouseover', {})));
        assertTrue(/molette/.test(bare.title) && /Ctrl/.test(bare.title), 'sans infobulle : elle devient la phrase : ' + bare.title);
        assertTrue(titled.title.startsWith('Les notifications du jour') && /molette/.test(titled.title), 'avec infobulle : la phrase s\'ajoute à la suite : ' + titled.title);
        assertEqual(ordinary.title, '', 'un bouton ordinaire n\'est pas touché');
        const greyed = fakeTab(group, 'c'); greyed.setAttribute('aria-disabled', 'true'); greyed.title = 'Financeur fixé sur InnovationS';
        const undoGreyed = placeIn(group.view, greyed);
        try { greyed.dispatchEvent(mouse('mouseover', {})); assertEqual(greyed.title, 'Financeur fixé sur InnovationS', 'une entrée grisée garde sa seule explication'); } finally { undoGreyed(); }
        const once = titled.title; titled.dispatchEvent(mouse('mouseover', {}));
        assertEqual(titled.title, once, 'jamais deux fois');
        document.querySelectorAll('.nav-btn[data-view], [data-subnav]').forEach(button => assertTrue(/molette/.test(button.title), 'la barre et le sous-header le disent dès le départ : ' + button.textContent.trim()));
      } finally { undo.forEach(fn => fn()); }
    });

    it('dans la barre du contrôle de gestion, une entrée au nom court (« Plan ») garde son nom entier en tête d\'infobulle, suivi de la phrase du nouvel onglet', function () {
      app().wireNewTabNav();
      const copy = document.createElement('div'); copy.innerHTML = window.SubNav.tabsHtml('cg');
      const plan = copy.querySelector('[data-subnav="plan"]');
      assertEqual(plan.textContent.trim(), 'Plan', 'le nom court est affiché');
      assertTrue(plan.title.startsWith('Plan d\'engagement'), 'le nom entier mène l\'infobulle : ' + plan.title);
      assertTrue(/molette/.test(plan.title), 'la phrase du nouvel onglet suit : ' + plan.title);
      assertEqual(plan.title.split('molette').length, 2, 'une seule fois');
    });
  });

  describe('Nouvel onglet : la demande porte la page ET l\'onglet (js/core/new-tab.js)', function () {
    it('page et onglets font l\'aller-retour ; une ancienne demande (sans onglets) et les valeurs piégées restent sans danger', function () {
      try {
        NT().reset(); clearRequests();
        const other = (id, extra) => { const list = JSON.parse(localStorage.getItem(NT()._internals.REQUEST_KEY) || '[]'); list.push(Object.assign({ id, view: 'view-import-historique', at: Date.now(), from: 'autre-onglet' }, extra)); localStorage.setItem(NT()._internals.REQUEST_KEY, JSON.stringify(list)); };
        other('a', { tabs: { 'data-ih-tab': 'bo' } });
        assertDeepEqual(NT().takeTarget(), { view: 'view-import-historique', tabs: { 'data-ih-tab': 'bo' } });
        other('b');
        assertDeepEqual(NT().takeTarget(), { view: 'view-import-historique', tabs: {} }, 'ancienne demande');
        other('c', { tabs: { 'data-ok': 'x', 'onclick': 'alert(1)', 'data-n': 5, 'data-obj': { a: 1 }, 'data-bad key': 'x' } });
        assertDeepEqual(NT().takeTarget().tabs, { 'data-ok': 'x' }, 'seuls des attributs data-… dont la valeur est un texte');
        other('d', { tabs: ['data-ih-tab'] });
        assertDeepEqual(NT().takeTarget().tabs, {}, 'une liste n\'est pas des onglets');
        other('e', { tabs: { 'data-ih-tab': 'ub' } });
        assertEqual(NT().takeRequest(), 'view-import-historique', 'takeRequest() rend toujours la page seule');
        assertEqual(NT().takeTarget(), null, 'rien d\'autre en attente');
        assertTrue(NT().postRequest('view-ope', 'f', undefined, { 'data-opg-filter': 'rh' }));
        assertDeepEqual(requests().map(r => r.tabs), [{ 'data-opg-filter': 'rh' }], 'postRequest garde les onglets');
        NT().postRequest('view-ope', 'g', undefined, null);
        assertEqual(requests().find(r => r.id === 'g').tabs, undefined, 'sans onglets : pas de champ vide');
      } finally { clearRequests(); NT().reset(); }
    });
  });

  describe('Nouvel onglet : le nouvel onglet affiche la page, la sous-page et l\'onglet demandés (js/app.js)', function () {
    const SUB = ['view-import-historique', 'view-controle-gestion', 'view-ope', 'view-plan-engagement', 'view-rh'];
    const PAGES = { 'view-import-historique': () => window.ImportHistoriquePage, 'view-controle-gestion': () => window.ControlGestionPage, 'view-ope': () => window.OpePage, 'view-plan-engagement': () => window.PlanEngagementPage, 'view-rh': () => window.RhPage };
    // Squelette : Kanban seul visible (comme suite-new-tab.js).
    function prepare() {
      const dom = byId('app-dom'), views = Array.from(document.querySelectorAll('.view')), saved = views.map(view => view.className);
      let projects = byId('view-projects'); const created = !projects;
      if (created) { projects = document.createElement('main'); projects.id = 'view-projects'; projects.className = 'view'; dom.insertBefore(projects, dom.firstChild); }
      const activeBefore = Array.from(document.querySelectorAll('.nav-btn')).map(btn => btn.classList.contains('active'));
      document.querySelectorAll('.view').forEach(view => view.classList.toggle('hidden', view.id !== 'view-projects'));
      document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.toggle('active', btn.dataset.view === 'view-projects'));
      app().staleViews.clear(); app().cancelIdleRenders();
      const idleOriginal = window.requestIdleCallback; window.requestIdleCallback = function () { return 1; };
      const cgView = window.ControlGestionPage.state.view;
      return () => {
        app().cancelIdleRenders();
        if (idleOriginal) window.requestIdleCallback = idleOriginal; else delete window.requestIdleCallback;
        if (created) projects.remove();
        views.forEach((view, i) => { view.className = saved[i]; });
        document.querySelectorAll('.nav-btn').forEach((btn, i) => btn.classList.toggle('active', activeBefore[i]));
        window.ControlGestionPage.state.view = cgView;
        clearRequests(); NT().reset(); byId('toast').classList.add('hidden');
      };
    }
    function postFromOtherTab(view, tabs) {
      const list = JSON.parse(localStorage.getItem(NT()._internals.REQUEST_KEY) || '[]');
      list.push({ id: 'req-' + Math.random().toString(36).slice(2, 8), view, tabs, at: Date.now(), from: 'autre-onglet' });
      localStorage.setItem(NT()._internals.REQUEST_KEY, JSON.stringify(list));
    }
    // Remplace open() de la page : l'ouvre comme la vraie (page affichée, Finance allumé) et dessine des onglets fictifs, comme la vraie les dessine après coup.
    async function withOpenStub(view, tabsHtml, run) {
      const page = PAGES[view](), original = page.open, calls = [];
      page.open = async () => {
        calls.push({ cgView: window.ControlGestionPage.state.view });
        app().showView(view);
        document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.toggle('active', btn.dataset.view === 'view-dashboard'));
        await wait(30);
        const host = byId(view); const box = document.createElement('div'); box.setAttribute('data-test-tabs', ''); box.innerHTML = tabsHtml; host.appendChild(box);
        box.querySelectorAll('button').forEach(button => button.addEventListener('click', () => { box.querySelectorAll('button').forEach(other => other.setAttribute('aria-selected', String(other === button))); }));
      };
      try { await run(calls); }
      finally { page.open = original; document.querySelectorAll('[data-test-tabs]').forEach(box => box.remove()); SUB.forEach(id => byId(id)?.classList.add('hidden')); }
    }
    const current = (view, attr) => { const hit = document.querySelector(`#${view} [${attr}][aria-selected="true"]`); return hit ? hit.getAttribute(attr) : null; };

    it('Import UB Invest > onglet BO : la sous-page s\'ouvre sous Finance et le bon onglet est choisi, une fois la page dessinée', async function () {
      const restore = prepare();
      try {
        localStorage.setItem('suiviProjetInnovationS:lastView', JSON.stringify({ view: 'view-administratif', pending: false }));
        const html = '<button data-ih-tab="ub" aria-selected="true">UB Invest</button><button data-ih-tab="bo" aria-selected="false">BO</button>';
        await withOpenStub('view-import-historique', html, async calls => {
          postFromOtherTab('view-import-historique', { 'data-ih-tab': 'bo' });
          await app().initializeApp();
          assertEqual(calls.length, 1, 'l\'import est ouvert une seule fois');
          assertDeepEqual(visibleViews(), ['view-import-historique']);
          assertEqual(current('view-import-historique', 'data-ih-tab'), 'bo', 'onglet BO choisi');
          assertEqual(readMirror().view, 'view-import-historique', 'retenue comme dernière page');
          assertEqual(NT()._internals.loadRequests(Date.now()).length, 0, 'demande consommée');
        });
      } finally { restore(); }
    });

    it('Contrôle de gestion > Structure : la vue est choisie AVANT l\'ouverture (pas de Montants qui clignote), et retenue comme page courante', async function () {
      const restore = prepare();
      try {
        await withOpenStub('view-controle-gestion', '<button data-cg-view="montants" aria-pressed="true">Montants</button><button data-cg-view="structure" aria-pressed="false">Structure</button>', async calls => {
          postFromOtherTab('view-controle-gestion', { 'data-cg-view': 'structure' });
          await app().initializeApp();
          assertEqual(calls.length, 1); assertEqual(calls[0].cgView, 'structure', 'la page s\'ouvre déjà dans sa vue');
          assertDeepEqual(visibleViews(), ['view-controle-gestion']);
          assertEqual(readMirror().view, 'view-controle-gestion:structure');
        });
      } finally { restore(); }
    });

    it('chaque entrée du sous-header (Dashboard, OPE, Plan d\'engagement, RH) : la page s\'affiche, sous l\'onglet Finance', async function () {
      for (const view of ['view-ope', 'view-plan-engagement', 'view-rh']) {
        const restore = prepare();
        try {
          await withOpenStub(view, '', async calls => {
            postFromOtherTab(view, {});
            await app().initializeApp();
            assertEqual(calls.length, 1, view + ' ouverte');
            assertDeepEqual(visibleViews(), [view]);
            assertEqual(readMirror().view, view);
            assertEqual(document.querySelector('.nav-btn.active').dataset.view, 'view-dashboard', 'Finance allumé');
          });
        } finally { restore(); }
      }
      const restore = prepare();
      try {
        postFromOtherTab('view-dashboard', {});
        await app().initializeApp();
        assertDeepEqual(visibleViews(), ['view-dashboard'], 'l\'entrée « Dashboard » du sous-header');
        assertEqual(document.querySelector('.nav-btn.active').dataset.view, 'view-dashboard');
      } finally { restore(); }
    });

    it('onglet d\'une page de la barre (Conventions, To Do, Annuaire) : la page s\'affiche et l\'onglet est choisi', async function () {
      const cases = [['view-administratif', 'data-admin-tab', 'conv'], ['view-todo', 'data-todo-tab', 'install'], ['view-annuaire', 'data-annu-tab', 'postes']];
      for (const [view, attr, value] of cases) {
        const button = document.querySelector(`#${view} [${attr}="${value}"]`);
        if (!button) throw new Error(`${attr}="${value}" n'existe plus dans le squelette : adapter ce test`);
        const restore = prepare();
        try {
          postFromOtherTab(view, { [attr]: value });
          await app().initializeApp();
          assertDeepEqual(visibleViews(), [view]);
          await waitFor(() => document.querySelector(`#${view} [${attr}="${value}"]`).getAttribute('aria-selected') === 'true', `${attr}=${value} choisi`);
        } finally { restore(); }
      }
    });

    it('une page inconnue est ignorée ; un onglet inconnu n\'empêche pas la page de s\'afficher ; l\'onglet n\'est pas imposé si la personne est déjà repartie ailleurs', async function () {
      const first = prepare();
      try {
        localStorage.setItem('suiviProjetInnovationS:lastView', JSON.stringify({ view: 'view-administratif', pending: false }));
        postFromOtherTab('view-qui-n-existe-pas', { 'data-todo-tab': 'conv' });
        await app().initializeApp();
        assertDeepEqual(visibleViews(), ['view-administratif'], 'page inconnue : la dernière page retenue reste');
      } finally { first(); }
      const second = prepare();
      try {
        postFromOtherTab('view-todo', { 'data-qui-n-existe-pas': 'x', 'data-todo-tab': 'tab-qui-n-existe-pas' });
        await app().initializeApp();
        assertDeepEqual(visibleViews(), ['view-todo'], 'onglet inconnu : la page s\'affiche quand même');
      } finally { second(); }
      const third = prepare();
      try {
        postFromOtherTab('view-todo', { 'data-todo-tab': 'install' });
        app().openRequestedView(NT().takeTarget());
        app().showView('view-annuaire');
        assertEqual(await app().applyPendingTabs(), false, 'repartie ailleurs : on ne la ramène pas');
        assertDeepEqual(visibleViews(), ['view-annuaire']);
      } finally { third(); }
    });
  });

  // --- Balayage du code ---------------------------------------------------------------------------------------------------------
  // Cherche, dans le texte de index.html et de chaque script, les balises qui ressemblent à un onglet : role="tab", une classe « …-tab »,
  // un attribut data-…-tab / data-…-view / data-subnav. Chacune doit être inscrite au registre (son attribut data-… y figure), sauf les
  // onglets des FENÊTRES (listés ci-dessous, avec la raison : une fenêtre n'est pas une page). Un onglet sans attribut data-… ne peut pas
  // être retrouvé dans le nouvel onglet : il en reçoit un. Limite : un attribut construit à l'exécution (${attr}=) n'est pas lisible ici ;
  // on exige alors que le fichier cite au moins un attribut du registre. Le balayage de l'écran réel (parcours) comble ce que le code cache.
  const WINDOW_TABS = { 'data-cp-tab': 'onglets de la fiche projet / personne (une fenêtre)', 'data-perf-tab': 'onglets de la fenêtre de diagnostic' };
  function tabLikeTags(text) {
    const found = [], re = /<(button|a|span|div|li|label)\b[^<]{0,700}/g;
    let match;
    while ((match = re.exec(text))) {
      const chunk = match[0];
      const classValue = (chunk.match(/\bclass=(["'])(.*?)\1/) || [])[2] || '';
      const tokens = classValue.replace(/\$\{[^}]*\}/g, ' ').split(/\s+/).filter(Boolean);
      const attrs = Array.from(chunk.matchAll(/\b(data-[\w-]+)(?==|[\s>]|$)/g)).map(item => item[1]);
      const da = chunk.match(/\bda\('([\w-]+)'(?:,\s*\{([^}]*)\})?/);
      let act = (chunk.match(/\bdata-act="([\w-]+)"/) || [])[1] || '';
      if (da) { act = da[1]; attrs.push('data-act'); (da[2] || '').split(',').forEach(pair => { const key = pair.split(':')[0].trim(); if (/^[\w-]+$/.test(key)) attrs.push('data-' + key); }); }
      // data-…-tab : un onglet ; data-…-view : un onglet seulement s'il marque l'élément en cours (aria-selected / aria-pressed), comme dans __navControls().
      const marked = /\baria-(selected|pressed)\b/.test(chunk);
      const tabLike = /\brole=["']tab["']/.test(chunk) || tokens.some(token => /(^|-)tab$/.test(token)) || attrs.some(attr => /^data-.+-tab$/.test(attr) || (marked && /^data-.+-view$/.test(attr)) || attr === 'data-subnav');
      if (!tabLike) continue;
      if (/^<span/.test(chunk) && /aria-disabled=["']true["']/.test(chunk)) continue; // un onglet grisé n'est pas cliquable
      found.push({ attrs, act, dynamic: /\$\{[^}]+\}=/.test(chunk), text: chunk.replace(/\s+/g, ' ').slice(0, 100) });
    }
    return found;
  }
  // Les balises-onglets de `files` ({ nom: texte }) qui ne sont pas inscrites : une phrase par défaut, avec quoi faire.
  function unregisteredTabs(files, groups) {
    const problems = [];
    Object.keys(files).forEach(file => {
      tabLikeTags(files[file]).forEach(tag => {
        if (tag.attrs.includes('data-subnav') || tag.attrs.includes('data-group-go')) return; // résolus à part (SubNav, AdminGroup) : tests/suite-admin-group.js les essaie un par un
        if (tag.attrs.some(attr => WINDOW_TABS[attr])) return;
        const registered = groups.some(group => tag.attrs.includes(group.attr) && (!group.within || group.within === `[data-act="${tag.act}"]`));
        if (registered) return;
        if (tag.dynamic && groups.some(group => files[file].includes(group.attr))) return;
        const own = tag.attrs.filter(attr => attr !== 'data-act' && attr !== 'data-short');
        problems.push(`${file} : « ${tag.text} » — ` + (own.length ? `inscrire { view, attr: '${own[0]}' } dans NavHistory.TAB_GROUPS (js/core/nav-history.js) ou NewTab.EXTRA_TABS (js/core/new-tab.js)` : 'onglet sans attribut data-… : lui en donner un (data-xxx-tab="valeur") puis l\'inscrire au registre'));
      });
    });
    return problems;
  }

  describe('Nouvel onglet : balayage du code — aucun onglet, présent ou futur, ne reste sans clic molette', function () {
    it('index.html et chaque script du widget : tout onglet est inscrit au registre (sinon la suite échoue et dit quoi faire)', async function () {
      const html = await (await fetch('../index.html', { cache: 'no-store' })).text();
      const names = ['index.html'].concat((html.match(/src="js\/[^"]+"/g) || []).map(src => src.slice(5, -1)));
      assertTrue(names.length > 40, 'les scripts de index.html sont trouvés : ' + names.length);
      const files = { 'index.html': html };
      await Promise.all(names.filter(name => name !== 'index.html').map(async name => { files[name] = await (await fetch('../' + name, { cache: 'no-store' })).text(); }));
      const all = Object.keys(files).reduce((sum, file) => sum + tabLikeTags(files[file]).length, 0);
      assertTrue(all >= 20, 'le balayage trouve bien les onglets du widget : ' + all);
      assertDeepEqual(unregisteredTabs(files, NT().tabGroups()), [], 'onglets non branchés sur le clic molette');
    });

    it('le balayage sait échouer : onglet à role="tab", à classe « -tab », à data-…-view, sans attribut, ou construit dynamiquement', function () {
      const groups = [{ view: 'view-a', attr: 'data-a-tab' }, { view: 'view-b', attr: 'data-b', within: '[data-act="step"]' }];
      const check = text => unregisteredTabs({ 'js/pages/page-fictive.js': text }, groups);
      assertEqual(check('<button class="a-tab" data-a-tab="x">A</button>').length, 0, 'inscrit : rien à dire');
      assertEqual(check('<button role="tab" data-nouveau-tab="x">N</button>').length, 1, 'role="tab" non inscrit');
      assertEqual(check('<button class="x-tab${on ? \' is-on\' : \'\'}" data-nouveau="1">N</button>').length, 1, 'classe -tab non inscrite');
      assertEqual(check('<button data-nouveau-view="list" aria-pressed="false">N</button>').length, 1, 'data-…-view qui marque l\'élément en cours : un onglet non inscrit');
      assertEqual(check('<button data-access-view="view-todo" hidden>⚠</button>').length, 0, 'data-…-view qui ne marque rien en cours : pas un onglet (pastille ⚠)');
      assertTrue(/onglet sans attribut data-/.test(check('<button role="tab" class="chip">N</button>')[0]), 'sans attribut : il faut lui en donner un');
      assertEqual(check('<button role="tab" data-b="1">N</button>').length, 1, 'data-b sans data-act="step" : pas celui du registre');
      assertEqual(check('<button role="tab" data-act="other" data-b="1">N</button>').length, 1, 'data-b sous une autre action : pas celui du registre');
      assertEqual(check('<button role="tab" data-act="step" data-b="1">N</button>').length, 0, 'data-b + data-act="step" : inscrit (« within »)');
      assertEqual(check('<button role="tab" class="chip" \' + da(\'step\', { b: x.key }) + \'>N</button>').length, 0, 'écrit avec da(\'step\', { b }) : inscrit aussi');
      assertEqual(check('<button role="tab" class="chip" \' + da(\'other\', { b: x.key }) + \'>N</button>').length, 1, 'da(\'other\', { b }) : pas celui du registre');
      assertEqual(check('<span role="tab" aria-disabled="true" class="chip off">–</span>').length, 0, 'onglet grisé : pas cliquable');
      assertEqual(check('<button role="tab" data-cp-tab="general">Fiche</button>').length, 0, 'onglet d\'une fenêtre : exempté (WINDOW_TABS)');
      assertEqual(check('<nav><button data-subnav="rh">RH</button></nav>').length, 0, 'sous-header : géré à part');
      assertEqual(check('<div class="cp-tab-count" hidden></div>').length, 0, 'une classe « -tab-count » n\'est pas un onglet');
      assertEqual(check('<button class="pg-tab" ${attr}="${key}">X</button> data-a-tab').length, 0, 'attribut construit : le fichier cite un attribut du registre');
      assertEqual(unregisteredTabs({ 'x.js': '<button class="pg-tab" ${attr}="${key}">X</button>' }, groups).length, 1, 'attribut construit, fichier sans attribut du registre : signalé');
    });
  });
})();
