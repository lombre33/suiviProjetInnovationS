/**
 * Non-regression suite: ouvrir une page du widget dans un nouvel onglet (demande du 30/11/2026 : clic molette / Ctrl+clic sur
 * la barre de navigation).
 *  - js/core/new-tab.js : demandes d'ouverture relayées d'un onglet à l'autre par le localStorage (reprise une seule fois,
 *    expiration, jamais par l'onglet qui les a déposées), adresse de la page Grist (referrer, adresse saisie, déduction par
 *    getAccessToken + _grist_Views_section), dialogue de saisie, accusé de réception.
 *  - js/app.js : clics (molette, Ctrl/Cmd/Maj + clic) interceptés AVANT les écouteurs de la barre, reprise de la demande au
 *    démarrage du nouvel onglet (la page demandée remplace la dernière page retenue).
 */
(function () {
  'use strict';

  const NT = () => window.NewTab;
  const app = () => window.SuiviApp;
  const byId = id => document.getElementById(id);
  const VIEWS = ['view-projects', 'view-administratif', 'view-installation-fonds', 'view-todo', 'view-instances', 'view-annuaire', 'view-dashboard'];
  // To Do n'est plus une entrée de l'en-tête : « Moi », dans la barre d'Administratif (js/core/admin-group.js).
  const navButton = view => document.querySelector(view === 'view-todo' ? '#view-administratif [data-group-go="mine"]' : `.nav-btn[data-view="${view}"]`);
  const visibleIds = () => VIEWS.concat(['view-redaction']).filter(id => byId(id) && !byId(id).classList.contains('hidden'));
  const activeNav = () => Array.from(document.querySelectorAll('.nav-btn.active')).map(btn => btn.dataset.view);
  const readMirror = () => { try { return JSON.parse(localStorage.getItem('suiviProjetInnovationS:lastView')); } catch (err) { return null; } };
  const pageWrites = () => window.__TEST_CALLS__.filter(call => call.type === 'UpdateRecord' && call.table === 'Preferences_Widget' && call.fields && 'Page_courante' in call.fields);
  const REFERRER_FULL = 'https://grist.example.org/o/equipe/AbCd1234/Suivi/p/4?x=1#a1.s2';
  const ENV_REFERRER = { referrer: REFERRER_FULL, ancestorOrigin: 'https://grist.example.org', widgetUrl: 'https://widgets.example.org/suivi/' };

  // Une demande venue d'un AUTRE onglet (le sessionStorage de celui-ci a un autre identifiant).
  function postFromOtherTab(view, id, at) {
    const list = JSON.parse(localStorage.getItem(NT()._internals.REQUEST_KEY) || '[]');
    list.push({ id, view, at: at === undefined ? Date.now() : at, from: 'autre-onglet' });
    localStorage.setItem(NT()._internals.REQUEST_KEY, JSON.stringify(list));
  }
  // window.open espionné (aucun vrai onglet) ; restitué par restore().
  function spyOpen() {
    const original = window.open; const calls = [];
    window.open = function () { calls.push(Array.from(arguments)); return null; };
    return { calls, restore() { window.open = original; } };
  }
  function mouse(type, init) { return new MouseEvent(type, Object.assign({ bubbles: true, cancelable: true }, init)); }
  // Un Grist de pacotille : jeton d'accès + métadonnées des sections (pour la déduction de l'adresse).
  function fakeGrist({ baseUrl = 'https://grist.example.org/o/equipe/api/docs/AbCd1234', sections = null, failToken = false } = {}) {
    return {
      docApi: {
        getAccessToken: async () => { if (failToken) throw new Error('refusé'); return { token: 't', baseUrl, ttlMsecs: 1000 }; },
        fetchTable: async name => { if (name !== '_grist_Views_section' || !sections) throw new Error('table inconnue'); return sections; }
      }
    };
  }
  const customSection = (url, viewId) => ({ id: [1, 2], parentKey: ['record', 'custom'], parentId: [0, viewId], options: ['{}', JSON.stringify({ customView: JSON.stringify({ mode: 'url', url, access: 'full' }) })] });

  // Squelette de test : pas de <main id="view-projects"> (posé le temps du test), Kanban seul visible, comme suite-navigation.js.
  function prepare() {
    const dom = byId('app-dom');
    const views = Array.from(document.querySelectorAll('.view'));
    const saved = views.map(view => view.className);
    let projects = byId('view-projects');
    const created = !projects;
    if (created) { projects = document.createElement('main'); projects.id = 'view-projects'; projects.className = 'view'; dom.insertBefore(projects, dom.firstChild); }
    const activeBefore = Array.from(document.querySelectorAll('.nav-btn')).map(btn => btn.classList.contains('active'));
    VIEWS.concat(['view-redaction']).forEach(id => byId(id)?.classList.toggle('hidden', id !== 'view-projects'));
    document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.toggle('active', btn.dataset.view === 'view-projects'));
    app().staleViews.clear(); app().cancelIdleRenders();
    const idleOriginal = window.requestIdleCallback;
    window.requestIdleCallback = function () { return 1; };
    return () => {
      app().cancelIdleRenders();
      if (idleOriginal) window.requestIdleCallback = idleOriginal; else delete window.requestIdleCallback;
      if (created) projects.remove();
      views.forEach((view, i) => { view.className = saved[i]; });
      document.querySelectorAll('.nav-btn').forEach((btn, i) => btn.classList.toggle('active', activeBefore[i]));
      NT().reset();
      byId('toast').classList.add('hidden');
    };
  }

  describe('Nouvel onglet : demandes d\'ouverture (js/core/new-tab.js)', function () {
    it('une demande venue d\'un autre onglet est reprise une seule fois, effacée, et accusée', function () {
      NT().reset();
      postFromOtherTab('view-instances', 'req-1');
      assertEqual(NT().takeRequest(), 'view-instances', 'la page demandée');
      assertEqual(localStorage.getItem(NT()._internals.ACK_KEY), 'req-1', 'accusé de réception écrit pour l\'onglet d\'origine');
      assertEqual(NT().takeRequest(), '', 'une seconde lecture ne trouve plus rien : pas de saut de page au rechargement');
      assertEqual(localStorage.getItem(NT()._internals.REQUEST_KEY), null, 'liste vidée');
      NT().reset();
    });

    it('plusieurs demandes : la plus ancienne d\'abord ; une demande expirée (30 s) ou illisible est ignorée', function () {
      NT().reset();
      const now = Date.now();
      postFromOtherTab('view-todo', 'a', now - 31000);
      postFromOtherTab('view-annuaire', 'b', now - 2000);
      postFromOtherTab('view-instances', 'c', now - 1000);
      assertEqual(NT().takeRequest(now), 'view-annuaire', 'l\'expirée est écartée, la plus ancienne valable est servie');
      assertEqual(NT().takeRequest(now), 'view-instances');
      assertEqual(NT().takeRequest(now), '');
      localStorage.setItem(NT()._internals.REQUEST_KEY, '{pas du json');
      assertEqual(NT().takeRequest(), '', 'valeur illisible : comme s\'il n\'y avait rien');
      NT().reset();
    });

    it('l\'onglet qui a déposé la demande ne la reprend jamais (rechargement de l\'onglet d\'origine)', function () {
      NT().reset();
      assertTrue(NT().postRequest('view-todo', 'mine'), 'dépôt réussi');
      assertEqual(NT().takeRequest(), '', 'même onglet : ignorée');
      assertEqual(NT()._internals.loadRequests(Date.now()).length, 1, 'elle reste pour le vrai nouvel onglet');
      NT().reset();
    });
  });

  describe('Nouvel onglet : adresse de la page Grist (js/core/new-tab.js)', function () {
    it('referrer complet : adresse de la page sans ?requête ni #ancre ; origine seule : inutilisable', function () {
      assertEqual(NT()._internals.fromReferrer({ referrer: REFERRER_FULL }), 'https://grist.example.org/o/equipe/AbCd1234/Suivi/p/4');
      assertEqual(NT()._internals.fromReferrer({ referrer: 'https://grist.example.org/' }), '', 'origine seule (le cas courant)');
      assertEqual(NT()._internals.fromReferrer({ referrer: '' }), '');
      assertEqual(NT()._internals.fromReferrer({ referrer: 'javascript:alert(1)' }), '', 'jamais autre chose que http(s)');
    });

    it('adresse saisie : https, un chemin, même origine que la page Grist ; ancre et requête retirées', function () {
      const env = { ancestorOrigin: 'https://grist.example.org', referrer: '' };
      const n = NT()._internals.normalizeEntered;
      assertEqual(n(' https://grist.example.org/o/equipe/AbCd1234/Suivi/p/4#a1.s2 ', env).url, 'https://grist.example.org/o/equipe/AbCd1234/Suivi/p/4');
      assertTrue(/https:\/\//.test(n('pas une adresse', env).error), 'texte libre refusé');
      assertTrue(/site Grist/.test(n('https://grist.example.org/', env).error), 'l\'accueil du site ne suffit pas');
      assertTrue(/grist\.example\.org/.test(n('https://autre.example.com/doc/p/1', env).error), 'autre site refusé, l\'origine attendue est citée');
      assertTrue(!!n('http://exemple.org/doc/p/1', {}).error, 'http refusé (hors machine locale)');
    });

    it('déduction : origine du parent + préfixe d\'équipe + identifiant du document (jeton) + page de la section de CE widget', async function () {
      const sections = customSection('https://widgets.example.org/suivi/index.html?access=full', 7);
      const result = await NT()._internals.deriveUrl(Object.assign({}, ENV_REFERRER, { referrer: 'https://grist.example.org/', grist: fakeGrist({ sections }) }));
      assertEqual(result.url, 'https://grist.example.org/o/equipe/AbCd1234/_/p/7');
    });

    it('déduction : serveur de documents d\'une autre origine (préfixe d\'équipe inconnu) ; section d\'un autre widget ignorée', async function () {
      const sections = { id: [1, 2], parentKey: ['custom', 'custom'], parentId: [3, 9], options: [
        JSON.stringify({ customView: JSON.stringify({ url: 'https://autre.example.org/widget/' }) }),
        JSON.stringify({ customView: { url: 'https://widgets.example.org/suivi' } }) ] };
      const grist = fakeGrist({ baseUrl: 'https://docs-worker.example.net/api/docs/AbCd1234', sections });
      const result = await NT()._internals.deriveUrl(Object.assign({}, ENV_REFERRER, { referrer: '', grist }));
      assertEqual(result.url, 'https://grist.example.org/AbCd1234/_/p/9', 'seule la section dont l\'adresse est celle de ce widget compte');
    });

    it('déduction impossible : message clair et adresse proposée sans la page (jamais d\'adresse inventée)', async function () {
      const noSection = await NT()._internals.deriveUrl(Object.assign({}, ENV_REFERRER, { grist: fakeGrist({ sections: customSection('https://autre.example.org/', 2) }) }));
      assertEqual(noSection.url, undefined);
      assertTrue(/page Grist/.test(noSection.error), noSection.error);
      assertEqual(noSection.suggestion, 'https://grist.example.org/o/equipe/AbCd1234');
      const noApi = await NT()._internals.deriveUrl(Object.assign({}, ENV_REFERRER, { grist: null }));
      assertTrue(!!noApi.error && !noApi.url);
    });

    it('ordre : referrer complet, puis adresse saisie, puis déduction ; la déduction en échec rend l\'erreur', async function () {
      NT().reset();
      try {
        const sections = customSection('https://widgets.example.org/suivi/', 7);
        NT().setEnvironment(Object.assign({}, ENV_REFERRER, { grist: fakeGrist({ sections }) }));
        assertEqual((await NT()._internals.resolveUrl()).how, 'referrer', 'le referrer complet passe en premier');
        NT().setEnvironment(Object.assign({}, ENV_REFERRER, { referrer: 'https://grist.example.org/', grist: fakeGrist({ sections }) }));
        assertEqual((await NT()._internals.resolveUrl()).how, 'derived');
        localStorage.setItem(NT()._internals.URL_KEY, 'https://grist.example.org/o/equipe/AbCd1234/Suivi/p/2');
        const saved = await NT()._internals.resolveUrl();
        assertEqual(saved.how, 'saved', 'l\'adresse saisie passe avant la déduction (aucune lecture de plus)');
        assertEqual(saved.url, 'https://grist.example.org/o/equipe/AbCd1234/Suivi/p/2');
        NT().reset();
        NT().setEnvironment(Object.assign({}, ENV_REFERRER, { referrer: 'https://grist.example.org/', grist: fakeGrist({ failToken: true }) }));
        const failed = await NT()._internals.resolveUrl();
        assertEqual(failed.url, '');
        assertTrue(!!failed.error, 'la raison est donnée');
      } finally { NT().reset(); }
    });
  });

  describe('Nouvel onglet : clics sur la barre de navigation (js/app.js)', function () {
    async function setup() {
      const restore = prepare();
      NT().setEnvironment(ENV_REFERRER);
      await app().initializeApp();
      NT().setEnvironment(ENV_REFERRER);
      return restore;
    }

    it('Ctrl+clic, Cmd+clic, Maj+clic et clic molette ouvrent la page dans un nouvel onglet SANS quitter la page courante', async function () {
      const restore = await setup(); const spy = spyOpen();
      try {
        const before = { visible: visibleIds(), active: activeNav() };
        const button = navButton('view-todo');
        let pageClicks = 0; button.addEventListener('click', () => { pageClicks++; });
        button.dispatchEvent(mouse('click', { ctrlKey: true }));
        button.dispatchEvent(mouse('click', { metaKey: true }));
        button.dispatchEvent(mouse('click', { shiftKey: true }));
        button.dispatchEvent(mouse('auxclick', { button: 1 }));
        await waitFor(() => spy.calls.length === 4, 'quatre ouvertures');
        spy.calls.forEach(call => {
          assertEqual(call[0], 'https://grist.example.org/o/equipe/AbCd1234/Suivi/p/4', 'la page Grist qui affiche le widget');
          assertEqual(call[1], '_blank');
          assertTrue(/noopener/.test(call[2]), 'sans lien retour vers l\'onglet d\'origine');
        });
        assertEqual(pageClicks, 0, 'les écouteurs de la barre (page Instances, Dashboard…) ne sont pas déclenchés');
        assertDeepEqual(visibleIds(), before.visible, 'la page de cet onglet ne change pas');
        assertDeepEqual(activeNav(), before.active);
        assertEqual(NT()._internals.loadRequests(Date.now()).filter(r => r.view === 'view-todo').length, 4, 'une demande par onglet ouvert');
      } finally { spy.restore(); restore(); }
    });

    it('le clic molette n\'active pas le défilement automatique du navigateur (mousedown annulé)', async function () {
      const restore = await setup();
      try {
        const down = mouse('mousedown', { button: 1 });
        navButton('view-annuaire').dispatchEvent(down);
        assertTrue(down.defaultPrevented, 'mousedown du bouton du milieu annulé');
        const left = mouse('mousedown', { button: 0 });
        navButton('view-annuaire').dispatchEvent(left);
        assertFalse(left.defaultPrevented, 'clic gauche : rien de changé');
      } finally { restore(); }
    });

    it('un clic simple navigue toujours dans l\'onglet courant, sans rien ouvrir ; les autres boutons du milieu (droit) ne font rien', async function () {
      const restore = await setup(); const spy = spyOpen();
      try {
        fire(navButton('view-todo'), 'click');
        assertDeepEqual(visibleIds(), ['view-todo']);
        assertDeepEqual(activeNav(), ['view-administratif'], 'To Do vit sous Administratif');
        navButton('view-annuaire').dispatchEvent(mouse('auxclick', { button: 2 }));
        await wait(30);
        assertEqual(spy.calls.length, 0, 'aucun onglet ouvert');
        assertEqual(NT()._internals.loadRequests(Date.now()).length, 0, 'aucune demande déposée');
      } finally { spy.restore(); restore(); }
    });

    it('les boutons de la barre disent comment ouvrir un nouvel onglet (infobulle)', async function () {
      const restore = await setup();
      try {
        assertTrue(/molette|Ctrl/i.test(navButton('view-instances').title), navButton('view-instances').title);
      } finally { restore(); }
    });
  });

  describe('Nouvel onglet : démarrage du widget dans l\'onglet ouvert (js/app.js)', function () {
    it('la page demandée s\'affiche à la place de la dernière page retenue, est retenue dans le navigateur, et la demande est consommée', async function () {
      const restore = prepare();
      try {
        localStorage.setItem('suiviProjetInnovationS:lastView', JSON.stringify({ view: 'view-administratif', pending: false })); // la page de l'onglet d'origine
        postFromOtherTab('view-todo', 'req-start');
        await app().initializeApp();
        assertDeepEqual(visibleIds(), ['view-todo'], 'To Do ouverte, pas Administratif');
        assertDeepEqual(activeNav(), ['view-administratif'], 'son entrée de l\'en-tête est active');
        assertTrue(document.querySelectorAll('#todo-panels .admin-panel').length > 0, 'page rendue');
        assertEqual(localStorage.getItem(NT()._internals.ACK_KEY), 'req-start', 'accusé pour l\'onglet d\'origine');
        assertEqual(NT()._internals.loadRequests(Date.now()).length, 0, 'demande consommée');
        assertEqual(readMirror().view, 'view-todo', 'retenue dans le navigateur : un rechargement de CET onglet la retrouve');
        assertEqual(pageWrites().length, 0, 'rien n\'est écrit dans Grist (audit M1)');
      } finally { restore(); }
    });

    it('demande périmée, d\'une page inconnue ou de ce même onglet : ignorée, la dernière page retenue reste affichée', async function () {
      const restore = prepare();
      try {
        localStorage.setItem('suiviProjetInnovationS:lastView', JSON.stringify({ view: 'view-administratif', pending: false }));
        postFromOtherTab('view-instances', 'old', Date.now() - 60000);
        postFromOtherTab('view-qui-n-existe-pas', 'unknown');
        NT().postRequest('view-annuaire', 'mine');
        await app().initializeApp();
        assertDeepEqual(visibleIds(), ['view-administratif'], 'aucune des trois n\'est appliquée');
        assertEqual(NT()._internals.loadRequests(Date.now()).filter(r => r.id === 'mine').length, 1, 'la demande de cet onglet attend toujours son vrai nouvel onglet');
      } finally { restore(); }
    });
  });

  describe('Nouvel onglet : accusé de réception et saisie de l\'adresse (js/core/new-tab.js)', function () {
    const toastText = () => (byId('toast').classList.contains('hidden') ? '' : byId('toast').textContent);

    it('sans accusé dans le délai : message cliquable, demande retirée (pas de saut de page surprise plus tard)', async function () {
      const restore = prepare(); const spy = spyOpen(); const delay = NT().config.ackTimeoutMs;
      try {
        NT().config.ackTimeoutMs = 40;
        NT().setEnvironment(ENV_REFERRER);
        await NT().openView('view-instances');
        assertEqual(spy.calls.length, 1);
        assertEqual(NT()._internals.loadRequests(Date.now()).length, 1, 'demande déposée');
        await waitFor(() => /nouvel onglet n'a pas affiché/.test(toastText()), 'message d\'échec');
        assertEqual(NT()._internals.loadRequests(Date.now()).length, 0, 'demande retirée');
        byId('toast').click(); // « Cliquez ici pour la vérifier » ouvre la saisie de l'adresse
        assertTrue(!!byId('nt-url-modal'), 'dialogue d\'adresse');
      } finally { NT().config.ackTimeoutMs = delay; spy.restore(); restore(); }
    });

    it('avec accusé : aucun message ; une adresse déduite qui a marché est gardée pour les prochaines fois', async function () {
      const restore = prepare(); const spy = spyOpen(); const delay = NT().config.ackTimeoutMs;
      try {
        NT().config.ackTimeoutMs = 60;
        NT().setEnvironment(Object.assign({}, ENV_REFERRER, { referrer: 'https://grist.example.org/', grist: fakeGrist({ sections: customSection('https://widgets.example.org/suivi/', 5) }) }));
        await NT().openView('view-todo');
        const request = NT()._internals.loadRequests(Date.now())[0];
        localStorage.setItem(NT()._internals.ACK_KEY, request.id); // le widget du nouvel onglet a repris la demande
        await wait(120);
        assertEqual(toastText(), '', 'rien à signaler');
        assertEqual(localStorage.getItem(NT()._internals.URL_KEY), 'https://grist.example.org/o/equipe/AbCd1234/_/p/5', 'adresse déduite mémorisée');
      } finally { NT().config.ackTimeoutMs = delay; spy.restore(); restore(); }
    });

    it('adresse introuvable : la barre demande de coller l\'adresse (une seule fois), la valide, l\'enregistre et ouvre le nouvel onglet', async function () {
      const restore = prepare(); const spy = spyOpen(); const delay = NT().config.ackTimeoutMs;
      try {
        NT().config.ackTimeoutMs = 60000;
        NT().setEnvironment({ referrer: 'https://grist.example.org/', ancestorOrigin: 'https://grist.example.org', widgetUrl: 'https://widgets.example.org/suivi/', grist: fakeGrist({ failToken: true }) });
        const opening = NT().openView('view-annuaire');
        await waitFor(() => byId('nt-url-modal'), 'dialogue de saisie');
        assertTrue(/Adresse de la page Grist/.test(byId('nt-url-modal').textContent));
        const input = byId('nt-url-input'), error = byId('nt-url-modal').querySelector('.cp-error');
        input.value = 'https://ailleurs.example.com/doc/p/1';
        byId('nt-url-modal').querySelector('[data-nt-save]').click();
        assertTrue(/grist\.example\.org/.test(error.textContent), 'mauvaise origine refusée : ' + error.textContent);
        assertEqual(spy.calls.length, 0, 'rien d\'ouvert tant que l\'adresse n\'est pas bonne');
        input.value = 'https://grist.example.org/o/equipe/AbCd1234/Suivi/p/4#a1.s2';
        byId('nt-url-modal').querySelector('[data-nt-save]').click();
        assertTrue(await opening, 'ouverture lancée');
        assertEqual(spy.calls[0][0], 'https://grist.example.org/o/equipe/AbCd1234/Suivi/p/4');
        assertEqual(localStorage.getItem(NT()._internals.URL_KEY), 'https://grist.example.org/o/equipe/AbCd1234/Suivi/p/4', 'adresse mémorisée');
        assertFalse(!!byId('nt-url-modal'), 'dialogue fermé');
        // Les fois suivantes : plus de dialogue, ouverture directe.
        NT().setEnvironment({ referrer: 'https://grist.example.org/', ancestorOrigin: 'https://grist.example.org', widgetUrl: 'https://widgets.example.org/suivi/', grist: fakeGrist({ failToken: true }) });
        assertTrue(await NT().openView('view-todo'));
        assertEqual(spy.calls.length, 2);
      } finally { NT().config.ackTimeoutMs = delay; spy.restore(); restore(); }
    });

    it('Annuler (ou Échap) dans la saisie : rien n\'est ouvert ni enregistré', async function () {
      const restore = prepare(); const spy = spyOpen();
      try {
        NT().setEnvironment({ referrer: '', ancestorOrigin: '', widgetUrl: 'https://widgets.example.org/suivi/', grist: fakeGrist({ failToken: true }) });
        const opening = NT().openView('view-todo');
        await waitFor(() => byId('nt-url-modal'), 'dialogue de saisie');
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        assertFalse(await opening, 'annulé');
        assertFalse(!!byId('nt-url-modal'));
        assertEqual(spy.calls.length, 0);
        assertEqual(localStorage.getItem(NT()._internals.URL_KEY), null);
      } finally { spy.restore(); restore(); }
    });
  });
})();
