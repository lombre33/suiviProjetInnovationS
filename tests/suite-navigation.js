/**
 * Non-regression suite: retrouver la dernière page ouverte au rechargement (demande du 12/11/2026 : après Ctrl+Maj+R le
 * widget revenait toujours sur le Kanban).
 *  - js/app.js : la page affichée est retenue par utilisateur dans Preferences_Widget.Page_courante, avec une copie dans
 *    localStorage (suiviProjetInnovationS:lastView) écrite aussitôt ; au démarrage la page retenue est affichée avant même la
 *    lecture des tables, puis confirmée par Grist (ou par la copie, quand elle est « en attente »).
 * Un rechargement est simulé en remettant le DOM dans son état de départ (Kanban seul visible) et en vidant la mémoire de
 * l'appli, mais PAS la copie locale, ni Grist, ni l'id de la ligne de préférences — comme un vrai rechargement.
 */
(function () {
  'use strict';

  const MIRROR_KEY = 'suiviProjetInnovationS:lastView';
  const VIEWS = ['view-projects', 'view-administratif', 'view-installation-fonds', 'view-todo', 'view-instances', 'view-annuaire', 'view-dashboard'];
  const app = () => window.SuiviApp;
  const byId = id => document.getElementById(id);
  const isHidden = id => byId(id).classList.contains('hidden');
  const visibleIds = () => VIEWS.concat(['view-redaction']).filter(id => byId(id) && !isHidden(id));
  const activeNav = () => Array.from(document.querySelectorAll('.nav-btn.active')).map(btn => btn.dataset.view);
  const readMirror = () => { try { return JSON.parse(localStorage.getItem(MIRROR_KEY)); } catch (err) { return null; } };
  const writeMirror = (view, pending) => localStorage.setItem(MIRROR_KEY, JSON.stringify({ view, pending }));

  // Le squelette de test n'a pas de <main id="view-projects"> : on en pose un (retiré en fin de test) et on remet toutes les
  // pages dans l'état du HTML d'origine : le Kanban seul visible, son bouton actif.
  function prepare() {
    const dom = byId('app-dom');
    const views = Array.from(document.querySelectorAll('.view'));
    const saved = views.map(view => view.className);
    let projects = byId('view-projects');
    const created = !projects;
    if (created) { projects = document.createElement('main'); projects.id = 'view-projects'; projects.className = 'view'; dom.insertBefore(projects, dom.firstChild); }
    const activeBefore = Array.from(document.querySelectorAll('.nav-btn')).map(btn => btn.classList.contains('active'));
    showHome();
    app().staleViews.clear();
    app().cancelIdleRenders();
    const idle = holdIdleCallbacks();
    return () => {
      idle.restore();
      if (created) projects.remove();
      views.forEach((view, i) => { view.className = saved[i]; });
      document.querySelectorAll('.nav-btn').forEach((btn, i) => btn.classList.toggle('active', activeBefore[i]));
    };
  }
  function showHome() {
    VIEWS.concat(['view-redaction', 'view-import-historique', 'view-controle-gestion']).forEach(id => byId(id)?.classList.toggle('hidden', id !== 'view-projects'));
    document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.toggle('active', btn.dataset.view === 'view-projects'));
  }
  // requestIdleCallback figé : aucun rendu en temps mort ne vient fausser les pages « à refaire ».
  function holdIdleCallbacks() {
    const original = window.requestIdleCallback;
    window.requestIdleCallback = function () { return 1; };
    return { restore() { app().cancelIdleRenders(); if (original) window.requestIdleCallback = original; else delete window.requestIdleCallback; } };
  }
  // Un rechargement : le HTML repart avec le Kanban, l'appli n'a plus rien en mémoire ; la copie locale, Grist et l'id de la
  // ligne de préférences (localStorage) survivent. L'observateur de pages retient « Projets » au passage : sans ligne de
  // préférences connue (mémoire vidée), il ne peut rien écrire dans Grist, et on remet la copie d'avant à la main.
  async function reload() {
    const mirror = localStorage.getItem(MIRROR_KEY);
    app().resetLastView();
    showHome();
    await wait(0);
    if (mirror === null) localStorage.removeItem(MIRROR_KEY); else localStorage.setItem(MIRROR_KEY, mirror);
    app().staleViews.clear();
  }
  async function gristPage() {
    const table = await window.grist.docApi.fetchTable('Preferences_Widget');
    const id = Number(localStorage.getItem('suiviProjetInnovationS:prefsRowId'));
    const index = table.id.indexOf(id);
    return index < 0 || !table.Page_courante ? null : table.Page_courante[index];
  }
  async function setGristPage(value) {
    const id = Number(localStorage.getItem('suiviProjetInnovationS:prefsRowId'));
    await window.grist.docApi.applyUserActions([['UpdateRecord', 'Preferences_Widget', id, { Page_courante: value }]]);
  }
  const pageWrites = () => window.__TEST_CALLS__.filter(call => call.type === 'UpdateRecord' && call.table === 'Preferences_Widget' && call.fields && 'Page_courante' in call.fields);

  describe('Dernière page ouverte (js/app.js)', function () {
    it('premier lancement : rien n\'est retenu, le Kanban reste affiché et aucune page n\'est écrite dans Grist', async function () {
      const restore = prepare();
      try {
        await app().initializeApp();
        assertDeepEqual(visibleIds(), ['view-projects'], 'le Kanban reste la page d\'accueil');
        assertDeepEqual(activeNav(), ['view-projects']);
        assertEqual(pageWrites().length, 0, 'aucune écriture de page');
        assertEqual(readMirror(), null, 'rien dans la copie locale');
        const added = window.__TEST_CALLS__.filter(call => call.type === 'AddColumn' && call.table === 'Preferences_Widget').map(call => call.colId);
        assertTrue(added.includes('Page_courante'), `colonne Page_courante créée : ${added.join(', ')}`);
      } finally { restore(); }
    });

    it('ouvrir une page (clic sur la barre) la retient dans Preferences_Widget et dans la copie locale', async function () {
      const restore = prepare();
      try {
        await app().initializeApp();
        fire(document.querySelector('.nav-btn[data-view="view-todo"]'), 'click');
        await wait(0); // l'observateur de pages passe dans la foulée du clic, bien avant tout rechargement possible
        assertEqual(readMirror().view, 'view-todo', 'la copie locale est écrite aussitôt');
        await waitFor(() => readMirror().pending === false, 'écriture Grist confirmée');
        assertEqual(await gristPage(), 'view-todo', 'Preferences_Widget.Page_courante');
        assertDeepEqual(readMirror(), { view: 'view-todo', pending: false }, 'copie locale à jour, plus en attente');
        // Changer encore de page remplace la précédente (une seule page retenue par utilisateur).
        app().showView('view-administratif');
        await waitFor(() => readMirror().pending === false && readMirror().view === 'view-administratif', 'seconde page confirmée');
        assertEqual(await gristPage(), 'view-administratif');
      } finally { restore(); }
    });

    it('après un rechargement, la dernière page est réaffichée (bouton actif, page rendue) au lieu du Kanban', async function () {
      const restore = prepare();
      try {
        await app().initializeApp();
        app().showView('view-todo');
        await waitFor(() => readMirror().pending === false, 'page confirmée dans Grist');
        await reload();
        await app().initializeApp();
        assertDeepEqual(visibleIds(), ['view-todo'], 'To Do réaffichée');
        assertDeepEqual(activeNav(), ['view-todo'], 'le bouton To Do est actif, pas Projets');
        assertTrue(document.querySelectorAll('#todo-panels .admin-panel').length > 0, 'To Do rendue au démarrage');
        assertTrue(app().staleViews.has('view-projects'), 'le Kanban masqué n\'est pas reconstruit pour rien');
        assertFalse(app().staleViews.has('view-todo'));
        assertEqual(pageWrites().length, 1, 'le démarrage n\'écrit rien de plus : une seule écriture, celle du clic');
      } finally { restore(); }
    });

    it('l\'Annuaire (17/11/2026) est retrouvé au rechargement : bouton actif, personnes déjà affichées', async function () {
      const restore = prepare();
      try {
        await app().initializeApp();
        app().showView('view-annuaire');
        await waitFor(() => readMirror().pending === false, 'page confirmée dans Grist');
        assertEqual(await gristPage(), 'view-annuaire', 'une page ajoutée à la barre est retenue sans rien de plus');
        await reload();
        await app().initializeApp();
        assertDeepEqual(visibleIds(), ['view-annuaire'], 'Annuaire réaffichée');
        assertDeepEqual(activeNav(), ['view-annuaire']);
        assertTrue(document.querySelectorAll('#annu-content [data-person]').length > 0, 'Annuaire rendue au démarrage');
        assertFalse(app().staleViews.has('view-annuaire'));
      } finally { restore(); window.AnnuaireTesting.resetState(); }
    });

    it('la page retenue s\'affiche avant même la fin du chargement (pas d\'éclair du Kanban)', async function () {
      const restore = prepare();
      try {
        await app().initializeApp();
        app().showView('view-administratif');
        await waitFor(() => readMirror().pending === false, 'page confirmée dans Grist');
        await reload();
        const starting = app().initializeApp();
        assertDeepEqual(visibleIds(), ['view-administratif'], 'affichée tout de suite d\'après la copie locale');
        assertDeepEqual(activeNav(), ['view-administratif']);
        await starting;
        assertDeepEqual(visibleIds(), ['view-administratif']);
      } finally { restore(); }
    });

    it('sans copie locale (effacée), Grist suffit pour retrouver la page', async function () {
      const restore = prepare();
      try {
        await app().initializeApp();
        app().showView('view-installation-fonds');
        await waitFor(() => readMirror().pending === false, 'page confirmée dans Grist');
        await reload();
        localStorage.removeItem(MIRROR_KEY);
        await app().initializeApp();
        assertDeepEqual(visibleIds(), ['view-installation-fonds'], 'page lue dans Preferences_Widget');
        assertDeepEqual(activeNav(), ['view-installation-fonds']);
      } finally { restore(); }
    });

    it('copie locale « en attente » (Grist n\'a pas reçu la dernière navigation) : elle est plus récente et l\'emporte', async function () {
      const restore = prepare();
      try {
        await app().initializeApp();
        await setGristPage('view-administratif');
        await reload();
        writeMirror('view-todo', true);
        await app().initializeApp();
        assertDeepEqual(visibleIds(), ['view-todo']);
      } finally { restore(); }
    });

    it('copie locale à jour mais différente de Grist : Grist garde le dernier mot', async function () {
      const restore = prepare();
      try {
        await app().initializeApp();
        await setGristPage('view-administratif');
        await reload();
        writeMirror('view-todo', false);
        await app().initializeApp();
        assertDeepEqual(visibleIds(), ['view-administratif']);
      } finally { restore(); }
    });

    it('écriture Grist coupée (rechargement juste après le clic) : la copie reste en attente et la page est retrouvée', async function () {
      const restore = prepare();
      const api = window.grist.docApi;
      const original = api.applyUserActions;
      try {
        await app().initializeApp();
        api.applyUserActions = function (actions) {
          if (actions.some(a => a[0] === 'UpdateRecord' && a[3] && 'Page_courante' in a[3])) return Promise.reject(new Error('connexion coupée'));
          return original.call(api, actions);
        };
        app().showView('view-todo');
        await wait(30);
        assertDeepEqual(readMirror(), { view: 'view-todo', pending: true }, 'jamais confirmée par Grist : toujours en attente');
        assertEqual(await gristPage(), null, 'Grist n\'a rien reçu');
        api.applyUserActions = original;
        await reload();
        await app().initializeApp();
        assertDeepEqual(visibleIds(), ['view-todo'], 'retrouvée grâce à la copie locale');
      } finally { api.applyUserActions = original; restore(); }
    });

    it('deux navigations rapprochées : la plus récente reste retenue même si l\'écriture de la première finit après', async function () {
      const restore = prepare();
      try {
        await app().initializeApp();
        app().showView('view-todo');
        app().showView('view-installation-fonds');
        await waitFor(() => readMirror().pending === false, 'dernière page confirmée');
        assertEqual(readMirror().view, 'view-installation-fonds');
        assertEqual(await gristPage(), 'view-installation-fonds');
      } finally { restore(); }
    });

    it('une valeur inconnue ou un écran passager (Rédaction, fiche projet) n\'est jamais réaffiché : le Kanban reste la page d\'accueil', async function () {
      const restore = prepare();
      try {
        await app().initializeApp();
        for (const bad of ['view-redaction', 'view-project', 'view-inexistante', '"]; alert(1)', '']) {
          await setGristPage(bad);
          await reload();
          writeMirror(bad, false);
          await app().initializeApp();
          assertDeepEqual(visibleIds(), ['view-projects'], `« ${bad} » ignorée`);
        }
        await reload();
        localStorage.setItem(MIRROR_KEY, 'pas du json');
        await setGristPage('');
        await app().initializeApp();
        assertDeepEqual(visibleIds(), ['view-projects'], 'copie illisible ignorée');
      } finally { restore(); }
    });

    it('la Rédaction n\'écrase pas la page retenue : on retrouve Administratif, d\'où l\'on y est entré', async function () {
      const restore = prepare();
      try {
        await app().initializeApp();
        app().showView('view-administratif');
        await waitFor(() => readMirror().pending === false, 'Administratif confirmé');
        const writesBefore = pageWrites().length;
        // Ouverture de la Rédaction (js/pages/page-redaction.js, showOnly) : hors showView, un seul écran visible.
        byId('view-administratif').classList.add('hidden');
        byId('view-redaction').classList.remove('hidden');
        await wait(30);
        assertEqual(pageWrites().length, writesBefore, 'la Rédaction n\'est pas retenue');
        await reload();
        await app().initializeApp();
        assertDeepEqual(visibleIds(), ['view-administratif'], 'rechargement depuis la Rédaction : retour à Administratif');
        // Fermeture de la Rédaction (showOnly vers Administratif) : retenu comme toute page qui s'affiche.
        app().showView('view-todo');
        await waitFor(() => readMirror().view === 'view-todo' && readMirror().pending === false, 'To Do confirmée');
        byId('view-todo').classList.add('hidden');
        byId('view-redaction').classList.remove('hidden');
        await wait(10);
        byId('view-redaction').classList.add('hidden');
        byId('view-administratif').classList.remove('hidden');
        await waitFor(() => readMirror().view === 'view-administratif', 'retour d\'une page ouverte hors showView retenu');
      } finally { restore(); }
    });

    it('page Instances retrouvée : elle charge ses données elle-même (sinon elle restait vide jusqu\'à un clic sur la barre)', async function () {
      const restore = prepare();
      const original = window.InstancesPage.open;
      let opened = 0;
      try {
        await app().initializeApp();
        app().showView('view-instances');
        await waitFor(() => readMirror().pending === false, 'Instances confirmée');
        await reload();
        window.InstancesPage.open = function () { opened++; return Promise.resolve(); };
        await app().initializeApp();
        assertDeepEqual(visibleIds(), ['view-instances']);
        assertEqual(opened, 1, 'chargement de la page Instances demandé une fois');
        assertDeepEqual(activeNav(), ['view-instances']);
        // Une autre page retrouvée ne déclenche pas ce chargement.
        window.InstancesPage.open = original;
        window.InstancesPage.open = function () { opened++; return Promise.resolve(); };
        app().showView('view-todo');
        await waitFor(() => readMirror().view === 'view-todo' && readMirror().pending === false, 'To Do confirmée');
        await reload();
        await app().initializeApp();
        assertEqual(opened, 1, 'To Do retrouvée : Instances non chargée');
      } finally { window.InstancesPage.open = original; restore(); }
    });

    it('droits insuffisants pour créer la colonne : la copie locale suffit, aucune erreur au démarrage', async function () {
      const restore = prepare();
      const api = window.grist.docApi;
      const original = api.applyUserActions;
      try {
        await app().initializeApp(); // 1er lancement normal : table et ligne de préférences créées
        const table = await api.fetchTable('Preferences_Widget');
        const copy = JSON.parse(JSON.stringify(table));
        delete copy.Page_courante;
        window.__mockSetTable('Preferences_Widget', copy);
        api.applyUserActions = function (actions) {
          if (actions.some(a => a[0] === 'AddColumn' && a[2] === 'Page_courante')) return Promise.reject(new Error('droits insuffisants'));
          return original.call(api, actions);
        };
        await window.CoreGrist.loadColumnDescriptions();
        writeMirror('view-todo', true);
        await reload();
        await app().initializeApp();
        assertDeepEqual(visibleIds(), ['view-todo'], 'page retrouvée malgré l\'échec de la colonne');
        assertTrue(document.querySelectorAll('#todo-panels .admin-panel').length > 0, 'et l\'appli démarre normalement');
      } finally { api.applyUserActions = original; restore(); }
    });
  });

  // Le sous-menu (onglet, étape) de chaque page est retrouvé avec la page. Instances (étape, vue, instance) est couverte par
  // tests/suite-instances.js ; To Do et Installation ont leurs propres tests de relecture, ici on vérifie l'ensemble par le démarrage.
  describe('Sous-menus retrouvés avec la page (Administratif, To Do, Installation des fonds)', function () {
    const adminTab = key => document.querySelector(`[data-admin-tab="${key}"]`);
    const adminTabWrites = () => window.__TEST_CALLS__.filter(call => call.type === 'UpdateRecord' && call.table === 'Preferences_Widget' && call.fields && 'Admin_onglet_actif' in call.fields);
    const collapsedNotif = () => document.querySelectorAll('#admin-col-notif .admin-panel.is-collapsed').length;
    async function setPrefs(fields) {
      const id = Number(localStorage.getItem('suiviProjetInnovationS:prefsRowId'));
      await window.grist.docApi.applyUserActions([['UpdateRecord', 'Preferences_Widget', id, fields]]);
    }

    it('Administratif : l\'onglet Conventions est retenu (seul, sans écrire les volets) puis retrouvé après un rechargement', async function () {
      const restore = prepare();
      try {
        await app().initializeApp();
        app().showView('view-administratif');
        fire(adminTab('conv'), 'click');
        await waitFor(() => adminTabWrites().length === 1, 'onglet écrit dans Grist');
        assertDeepEqual(Object.keys(adminTabWrites()[0].fields), ['Admin_onglet_actif'], 'seul l\'onglet est écrit : les volets gardent leur état par défaut');
        assertEqual(adminTabWrites()[0].fields.Admin_onglet_actif, 'conv');
        await waitFor(() => readMirror().pending === false, 'page Administratif confirmée');
        // Retour sur Notifications en mémoire, puis Grist remis comme à la fermeture : le rechargement doit tout lire de Grist.
        fire(adminTab('notif'), 'click');
        await waitFor(() => adminTabWrites().length === 2, 'retour sur Notifications écrit');
        await setPrefs({ Admin_onglet_actif: 'conv' });
        await reload();
        await app().initializeApp();
        assertDeepEqual(visibleIds(), ['view-administratif']);
        assertTrue(adminTab('conv').classList.contains('is-active'), 'onglet Conventions actif');
        assertEqual(adminTab('conv').getAttribute('aria-selected'), 'true');
        assertFalse(adminTab('notif').classList.contains('is-active'));
        assertFalse(document.querySelector('[data-admin-panel="conv"]').classList.contains('is-hidden'), 'volets Conventions affichés');
        assertTrue(document.querySelector('[data-admin-panel="notif"]').classList.contains('is-hidden'), 'volets Notifications masqués');
      } finally { fire(adminTab('notif'), 'click'); restore(); }
    });

    it('Administratif : un onglet seul enregistré ne change pas l\'état par défaut des volets (les vides restent repliés)', async function () {
      const restore = prepare();
      try {
        await app().initializeApp();
        app().showView('view-administratif');
        const before = collapsedNotif();
        assertTrue(before > 0, 'précondition : des volets vides sont repliés par défaut');
        await setPrefs({ Admin_onglet_actif: 'conv' });
        await reload();
        await app().initializeApp();
        assertTrue(adminTab('conv').classList.contains('is-active'));
        assertEqual(collapsedNotif(), before, 'aucun volet déplié du seul fait d\'avoir retenu l\'onglet');
      } finally { fire(adminTab('notif'), 'click'); restore(); }
    });

    it('Administratif : un onglet enregistré inconnu est ignoré (on reste sur Notifications)', async function () {
      const restore = prepare();
      try {
        await app().initializeApp();
        app().showView('view-administratif');
        await setPrefs({ Admin_onglet_actif: 'inexistant' });
        await reload();
        await app().initializeApp();
        assertTrue(adminTab('notif').classList.contains('is-active'));
        assertFalse(adminTab('conv').classList.contains('is-active'));
      } finally { restore(); }
    });

    it('To Do et Installation des fonds : page, onglet et vue enregistrés reviennent ensemble au démarrage', async function () {
      const restore = prepare();
      try {
        await app().initializeApp();
        await setPrefs({ Todo_onglet_actif: 'conv', Todo_vue: 'all', Install_lieux: 'diese' });
        app().showView('view-todo');
        await waitFor(() => readMirror().view === 'view-todo' && readMirror().pending === false, 'To Do confirmée');
        await reload();
        await app().initializeApp();
        assertDeepEqual(visibleIds(), ['view-todo']);
        assertTrue(document.querySelector('[data-todo-tab="conv"]').classList.contains('is-active'), 'onglet Conventions de la To Do');
        assertEqual(document.getElementById('todo-view-select').value, 'all', 'vue « toute l\'équipe »');
        app().showView('view-installation-fonds');
        assertTrue(document.querySelector('[data-install-lieu="diese"]').classList.contains('is-on'), 'lieu DIESE de l\'Installation');
        assertFalse(document.querySelector('[data-install-lieu="autre"]').classList.contains('is-on'), 'et seulement DIESE');
        await waitFor(() => readMirror().view === 'view-installation-fonds' && readMirror().pending === false, 'Installation confirmée');
        await reload();
        await app().initializeApp();
        assertDeepEqual(visibleIds(), ['view-installation-fonds']);
        assertTrue(document.querySelector('[data-install-lieu="diese"]').classList.contains('is-on'), 'toujours DIESE après un nouveau rechargement');
        assertFalse(document.querySelector('[data-install-lieu="autre"]').classList.contains('is-on'));
      } finally {
        document.getElementById('todo-reset')?.click(); // onglet et vue remis à zéro pour les suites suivantes (état en mémoire de la page)
        document.getElementById('install-clear-filters')?.click(); // bascule DIESE / AUTRE remise sur les deux
        restore();
      }
    });
  });

  // Sous-pages du Dashboard (sous-header : import UB Invest, contrôle de gestion) retrouvées au rechargement (07/12/2026, point 10 d'Antoine :
  // « quand on refresh on revient sur le bon sous-menu, pas toujours sur Dashboard »). Retenues comme les pages de la barre ; le contrôle porte sa
  // vue (Montants / Structure). Au démarrage le Dashboard s'affiche d'abord (leurs données ne sont pas lues), la sous-page s'ouvre une fois tout lu.
  describe('Sous-pages du Dashboard retrouvées au rechargement (import UB Invest, contrôle de gestion)', function () {
    const SUB_VIEWS = ['view-import-historique', 'view-controle-gestion', 'view-ope', 'view-plan-engagement', 'view-rh'];
    const shownNow = () => VIEWS.concat(SUB_VIEWS).filter(id => byId(id) && !isHidden(id));
    async function withStub(object, name, stub, run) {
      const original = object[name];
      object[name] = stub;
      try { await run(); } finally { object[name] = original; }
    }
    // Remplace open() de la page : note l'état au moment de l'appel, puis affiche la page comme le fait la vraie.
    const opener = (page, view, calls) => async () => {
      calls.push({ cgView: window.ControlGestionPage.state.view, shown: visibleIds(), nav: activeNav(), complete: app().isDataComplete() });
      app().showView(view);
      document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.toggle('active', btn.dataset.view === 'view-dashboard'));
    };
    const cleanup = restore => () => { window.ControlGestionPage.state.view = 'montants'; SUB_VIEWS.forEach(id => byId(id)?.classList.add('hidden')); restore(); };

    it('ouvrir l\'import ou le contrôle les retient (copie locale aussitôt, puis Grist) ; en repartir pour une autre page retient celle-là', async function () {
      const restore = prepare(), done = cleanup(restore);
      try {
        await app().initializeApp();
        app().showView('view-import-historique'); await wait(0);
        assertEqual(readMirror().view, 'view-import-historique', 'l\'import est retenu comme une page');
        await waitFor(() => readMirror().pending === false, 'écriture Grist confirmée');
        assertEqual(await gristPage(), 'view-import-historique');
        app().showView('view-controle-gestion'); await wait(0);
        assertEqual(readMirror().view, 'view-controle-gestion:montants', 'le contrôle est retenu avec sa vue');
        await waitFor(() => readMirror().pending === false, 'écriture Grist confirmée');
        assertEqual(await gristPage(), 'view-controle-gestion:montants');
        app().showView('view-todo'); await wait(0);
        assertEqual(readMirror().view, 'view-todo', 'une page de la barre prend le relais');
        await waitFor(() => readMirror().pending === false, 'page confirmée');
        assertEqual(await gristPage(), 'view-todo');
      } finally { done(); }
    });

    it('la vue du contrôle de gestion (Montants / Structure) est retenue quand on la change, sans que la page soit touchée', async function () {
      const restore = prepare(), done = cleanup(restore);
      const button = document.createElement('button');
      button.setAttribute('data-cg-view', 'structure'); button.type = 'button';
      try {
        await app().initializeApp();
        app().showView('view-controle-gestion'); await wait(0);
        byId('view-controle-gestion').appendChild(button);
        window.ControlGestionPage.state.view = 'structure'; // ce que fait la page à ce clic
        fire(button, 'click'); await wait(5);
        assertEqual(readMirror().view, 'view-controle-gestion:structure', 'la vue choisie est retenue');
        await waitFor(() => readMirror().pending === false, 'confirmée dans Grist');
        assertEqual(await gristPage(), 'view-controle-gestion:structure');
        window.ControlGestionPage.state.view = 'montants';
        fire(button, 'click'); await wait(5);
        assertEqual(readMirror().view, 'view-controle-gestion:montants', 'et le retour à Montants aussi');
        // un clic sur ce bouton ailleurs que sur le contrôle ne retient rien
        app().showView('view-todo'); await wait(0);
        window.ControlGestionPage.state.view = 'structure';
        const elsewhere = document.createElement('button'); elsewhere.setAttribute('data-cg-view', 'structure'); byId('view-todo').appendChild(elsewhere);
        try { fire(elsewhere, 'click'); await wait(5); assertEqual(readMirror().view, 'view-todo'); } finally { elsewhere.remove(); }
      } finally { button.remove(); done(); }
    });

    it('après un rechargement sur le contrôle de gestion, Dashboard s\'affiche d\'abord puis le contrôle s\'ouvre, dans sa vue, une fois toutes les tables lues', async function () {
      const restore = prepare(), done = cleanup(restore);
      try {
        const calls = [];
        await withStub(window.ControlGestionPage, 'open', opener(window.ControlGestionPage, 'view-controle-gestion', calls), async () => {
          await app().initializeApp();
          app().showView('view-controle-gestion'); window.ControlGestionPage.state.view = 'structure'; await wait(0);
          await waitFor(() => readMirror().pending === false, 'page confirmée dans Grist');
          const writes = pageWrites().length;
          window.ControlGestionPage.state.view = 'montants'; calls.length = 0;
          writeMirror('view-controle-gestion:structure', false);
          await reload();
          await app().initializeApp();
          assertEqual(calls.length, 1, 'le contrôle est rouvert une seule fois');
          assertEqual(calls[0].cgView, 'structure', 'dans la vue où l\'on était');
          assertDeepEqual(calls[0].shown, ['view-dashboard'], 'en attendant, le Dashboard (et pas le Kanban)');
          assertDeepEqual(calls[0].nav, ['view-dashboard'], 'avec son onglet allumé');
          assertEqual(calls[0].complete, true, 'après la lecture de toutes les tables');
          assertDeepEqual(shownNow(), ['view-controle-gestion']);
          assertEqual(pageWrites().length, writes, 'rouvrir ne réécrit rien dans Grist');
        });
      } finally { done(); }
    });

    it('même chose pour l\'import UB Invest ; Grist (page retenue ailleurs, sans copie en attente) a le dernier mot', async function () {
      const restore = prepare(), done = cleanup(restore);
      try {
        const calls = [];
        await withStub(window.ImportHistoriquePage, 'open', opener(window.ImportHistoriquePage, 'view-import-historique', calls), async () => {
          await app().initializeApp();
          app().showView('view-todo'); await waitFor(() => readMirror().pending === false, 'page confirmée');
          await setGristPage('view-import-historique'); writeMirror('view-todo', false); // Grist a une page plus récente (autre onglet du navigateur)
          await reload();
          await app().initializeApp();
          assertEqual(calls.length, 1, 'l\'import est rouvert');
          assertDeepEqual(calls[0].shown, ['view-dashboard']); assertEqual(calls[0].complete, true);
          assertDeepEqual(shownNow(), ['view-import-historique']);
        });
      } finally { done(); }
    });

    it('même chose pour la page OPE (4e entrée du sous-header) : retenue comme une page, rouverte au rechargement par son open() après le Dashboard', async function () {
      const restore = prepare(), done = cleanup(restore);
      try {
        const calls = [];
        await withStub(window.OpePage, 'open', opener(window.OpePage, 'view-ope', calls), async () => {
          await app().initializeApp();
          app().showView('view-ope'); await wait(0);
          assertEqual(readMirror().view, 'view-ope', 'la page OPE est retenue');
          await waitFor(() => readMirror().pending === false, 'écriture Grist confirmée');
          assertEqual(await gristPage(), 'view-ope');
          const writes = pageWrites().length;
          calls.length = 0;
          await reload();
          await app().initializeApp();
          assertEqual(calls.length, 1, 'la page OPE est rouverte une seule fois');
          assertDeepEqual(calls[0].shown, ['view-dashboard'], 'en attendant, le Dashboard');
          assertEqual(calls[0].complete, true, 'après la lecture de toutes les tables');
          assertDeepEqual(shownNow(), ['view-ope']);
          assertDeepEqual(activeNav(), ['view-dashboard'], 'l\'onglet Dashboard reste allumé');
          assertEqual(pageWrites().length, writes, 'rouvrir ne réécrit rien dans Grist');
        });
      } finally { done(); }
    });

    it('même chose pour Plan d\'engagement et RH (5e et 6e entrées) : retenues comme une page, rouvertes au rechargement par leur open() après le Dashboard', async function () {
      for (const [view, getPage] of [['view-plan-engagement', () => window.PlanEngagementPage], ['view-rh', () => window.RhPage]]) {
        const restore = prepare(), done = cleanup(restore);
        try {
          const calls = [];
          await withStub(getPage(), 'open', opener(getPage(), view, calls), async () => {
            await app().initializeApp();
            app().showView(view); await wait(0);
            assertEqual(readMirror().view, view, view + ' est retenue');
            await waitFor(() => readMirror().pending === false, 'écriture Grist confirmée');
            assertEqual(await gristPage(), view);
            calls.length = 0;
            await reload();
            await app().initializeApp();
            assertEqual(calls.length, 1, view + ' est rouverte une seule fois');
            assertDeepEqual(calls[0].shown, ['view-dashboard'], 'en attendant, le Dashboard');
            assertEqual(calls[0].complete, true, 'après la lecture de toutes les tables');
            assertDeepEqual(shownNow(), [view]);
            assertDeepEqual(activeNav(), ['view-dashboard'], 'l\'onglet Finance reste allumé');
          });
        } finally { done(); }
      }
    });

    it('valeurs inattendues : vue inconnue = vue par défaut, page inconnue ou écrite par une autre version = Kanban, rien ne casse', async function () {
      for (const [value, expected] of [['view-controle-gestion:wat', 'view-controle-gestion'], ['view-controle-gestion', 'view-controle-gestion'], ['view-import-historique:structure', 'view-import-historique'], ['view-nope:structure', ''], ['view-todo:structure', ''], [':structure', ''], ['view-controle-gestion:structure:x', 'view-controle-gestion']]) {
        const restore = prepare(), done = cleanup(restore);
        try {
          const calls = [];
          await withStub(window.ControlGestionPage, 'open', opener(window.ControlGestionPage, 'view-controle-gestion', calls), async () => {
            await withStub(window.ImportHistoriquePage, 'open', opener(window.ImportHistoriquePage, 'view-import-historique', calls), async () => {
              await app().initializeApp(); calls.length = 0; // le premier démarrage ne compte pas
              await setGristPage(value); await reload(); writeMirror(value, false); // Grist et la copie portent la même valeur
              await app().initializeApp();
              if (expected) { assertEqual(calls.length, 1, value + ' : une page rouverte'); assertDeepEqual(shownNow(), [expected], value); }
              else { assertEqual(calls.length, 0, value + ' : rien rouvert'); assertDeepEqual(shownNow(), ['view-projects'], value + ' : le Kanban'); }
              if (value === 'view-controle-gestion:wat' || value === 'view-controle-gestion') assertEqual(calls[0].cgView, 'montants', value + ' : vue par défaut');
            });
          });
        } finally { done(); }
      }
    });

    it('si la personne est déjà partie ailleurs avant la fin de la lecture, la sous-page ne la rattrape pas', async function () {
      const restore = prepare(), done = cleanup(restore);
      try {
        const calls = [];
        await withStub(window.ControlGestionPage, 'open', opener(window.ControlGestionPage, 'view-controle-gestion', calls), async () => {
          await app().initializeApp();
          await reload(); writeMirror('view-controle-gestion:structure', false);
          const started = app().initializeApp();
          await waitFor(() => !isHidden('view-dashboard'), 'Dashboard affiché en attendant');
          app().showView('view-todo'); // la personne choisit une autre page pendant la lecture
          await started;
          assertEqual(calls.length, 0, 'le contrôle ne s\'ouvre pas par-dessus son choix');
          assertDeepEqual(visibleIds(), ['view-todo']);
        });
      } finally { done(); }
    });

    it('un clic sur la barre ou le sous-header pendant la lecture est un choix : même sur le Dashboard déjà affiché, la sous-page retenue n\'est plus rouverte', async function () {
      const restore = prepare(), done = cleanup(restore);
      try {
        const calls = [];
        await withStub(window.ControlGestionPage, 'open', opener(window.ControlGestionPage, 'view-controle-gestion', calls), async () => {
          await app().initializeApp();
          await reload(); writeMirror('view-controle-gestion:structure', false);
          const started = app().initializeApp();
          await waitFor(() => !isHidden('view-dashboard'), 'Dashboard affiché en attendant');
          fire(document.querySelector('.nav-btn[data-view="view-dashboard"]'), 'click'); // la personne clique sur Dashboard
          await started;
          assertEqual(calls.length, 0, 'son clic est respecté');
          assertDeepEqual(visibleIds(), ['view-dashboard']);
          await wait(0);
          assertEqual(readMirror().view, 'view-dashboard', 'et Dashboard est ce qui est retenu désormais');
        });
      } finally { done(); }
    });
  });
})();
