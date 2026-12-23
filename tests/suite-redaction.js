/**
 * Non-regression suite: page Rédaction (js/pages/page-redaction.js) et bouton "Rédiger" des cartes Notifications
 * (js/pages/page-administratif.js). Le widget imbriqué est un faux publipostage+ (tests/fake-publipostage.html) qui
 * charge le vrai client grist-plugin-api de Grist ; le détail du protocole est couvert par suite-bridge.js.
 * Fixtures : INNOVX (id 10), NOTIFY (11), CONVENTIX (12) et SIGNEX (16) ont une fiche Notifications.
 */
(function () {
  'use strict';

  const fakeWidget = () => `${location.origin}/tests/fake-publipostage.html`;
  const silentWidget = () => `${location.origin}/tests/silent-widget.html`;
  const byId = id => document.getElementById(id);

  async function loadFixtureState() {
    const tables = await window.CoreGrist.loadAllTables();
    Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
    window.renderAdministratif();
  }

  function panelIn(colId, label) {
    return Array.from(document.querySelectorAll(`#${colId} .admin-panel`))
      .find(section => section.querySelector('.admin-panel-header h4')?.textContent === label);
  }

  function cardByAcronym(acronym) {
    return Array.from(document.querySelectorAll('#admin-col-notif .admin-card'))
      .find(card => card.querySelector('.admin-card-identity .project-acronym')?.textContent === acronym);
  }

  // Clique « Rédiger » puis attend que la page ait résolu la ligne à présenter et créé l'iframe (open() est asynchrone).
  async function clickRedact(acronym) {
    fireMouse(cardByAcronym(acronym).querySelector('[data-redact-notif]'), 'click');
    await window.PageRedaction.opening;
  }

  // Le widget à imbriquer se choisit par ?publipostage=<url> sur l'URL du widget (cf. PageRedaction.resolveTarget).
  function useWidget(url) { history.replaceState(null, '', `?publipostage=${encodeURIComponent(url)}`); }

  function resetPage() {
    window.PageRedaction.reset();
    window.PageRedaction.forgetTable();
    window.PageRedaction.readyTimeoutMs = 10000;
    window.PageRedaction.readModeTickMs = 150;
    window.PageRedaction.readModeGiveUpMs = 40000;
    window.PageRedaction.templateTickMs = 1000;
    history.replaceState(null, '', location.pathname);
    byId('view-administratif').classList.remove('hidden');
    byId('view-redaction').classList.add('hidden');
  }

  // `table` : la table présentée à publipostage+ (le choix du sélecteur). Projets par défaut, pour que les tests de connexion et
  // de mode Lecture restent indépendants du choix de table ; null laisse la page choisir seule (cf. « table présentée » plus bas).
  async function withPage(widgetUrl, fn, table = 'Projets') {
    resetPage();
    if (widgetUrl) useWidget(widgetUrl);
    if (table) window.PageRedaction.setTable(table);
    try {
      await loadFixtureState();
      await fn();
    } finally { resetPage(); }
  }

  const nested = () => window.PageRedaction.frame.contentWindow.__NESTED__;

  describe('Rédaction — bouton "Rédiger" des cartes Notifications', function () {
    it('chaque carte Notifications propose "Rédiger" avec l\'id du projet ; les cartes Conventions non', async function () {
      await withPage(null, async () => {
        const cards = Array.from(document.querySelectorAll('#admin-col-notif .admin-card'));
        assertEqual(cards.length, 4, 'INNOVX, NOTIFY, CONVENTIX et SIGNEX ont une fiche Notifications');
        cards.forEach(card => {
          const button = card.querySelector('[data-redact-notif]');
          assertTrue(!!button, `bouton Rédiger sur ${card.querySelector('.project-acronym').textContent}`);
          assertEqual(button.dataset.redactNotif, card.dataset.projectId);
          assertEqual(button.textContent.trim(), 'Rédiger');
        });
        assertEqual(document.querySelectorAll('#admin-col-conv [data-redact-notif]').length, 0);
      });
    });

    it('le bouton "Suivant" et le badge "Archivée" restent en place à côté de "Rédiger"', async function () {
      await withPage(null, async () => {
        assertTrue(!!cardByAcronym('INNOVX').querySelector('[data-advance-notif]'));
        assertEqual(cardByAcronym('SIGNEX').querySelector('.admin-done-badge')?.textContent, 'Archivée');
        assertTrue(!!cardByAcronym('SIGNEX').querySelector('[data-redact-notif]'));
      });
    });
  });

  describe('Rédaction — page et widget imbriqué', function () {
    it('cliquer "Rédiger" ouvre la vue Rédaction (Administratif masqué) avec l\'acronyme du projet', async function () {
      await withPage(fakeWidget(), async () => {
        fireMouse(cardByAcronym('NOTIFY').querySelector('[data-redact-notif]'), 'click');
        // La vue s'affiche tout de suite ; l'iframe suit, une fois la ligne à présenter résolue (lectures du document).
        assertFalse(byId('view-redaction').classList.contains('hidden'));
        assertTrue(byId('view-administratif').classList.contains('hidden'));
        assertEqual(byId('redaction-project').textContent, 'NOTIFY');
        await window.PageRedaction.opening;
        assertTrue(!!window.PageRedaction.frame);
      });
    });

    it('le widget imbriqué reçoit le projet cliqué comme enregistrement sélectionné ; l\'iframe est créée une seule fois', async function () {
      await withPage(fakeWidget(), async () => {
        await clickRedact('NOTIFY');
        const frame = window.PageRedaction.frame;
        assertEqual(frame.src, fakeWidget());
        await window.PageRedaction.bridge.whenReady(8000);
        await waitFor(() => nested().normal.some(entry => entry.record.id === 11), 'ligne NOTIFY reçue');
        assertEqual(nested().normal[0].record.Acronyme, 'NOTIFY');

        await window.PageRedaction.close();
        await clickRedact('INNOVX');
        assertTrue(window.PageRedaction.frame === frame, 'la même iframe est réutilisée : publipostage+ garde son état');
        await waitFor(() => nested().normal.some(entry => entry.record.id === 10 && entry.record.Acronyme === 'INNOVX'), 'ligne INNOVX reçue');
        assertEqual(document.querySelectorAll('#redaction-frame-wrap iframe').length, 1);
      });
    });

    it('le widget imbriqué connaît la table liée (Projets)', async function () {
      await withPage(fakeWidget(), async () => {
        await clickRedact('INNOVX');
        await waitFor(() => nested() && nested().tableId, 'tableId');
        assertEqual(nested().tableId, 'Projets');
      });
    });

    it('la puce d\'état passe de "Connexion" à "connecté" quand publipostage+ répond', async function () {
      await withPage(fakeWidget(), async () => {
        await clickRedact('INNOVX');
        assertTrue(byId('redaction-status').classList.contains('is-waiting'));
        await waitFor(() => byId('redaction-status').classList.contains('is-ready'), 'puce connecté');
        assertEqual(byId('redaction-status-text').textContent, 'publipostage+ connecté');
      });
    });

    it('sans réponse du widget (mauvaise URL, page non déployée), la puce passe en erreur et le journal l\'explique', async function () {
      await withPage(silentWidget(), async () => {
        window.PageRedaction.readyTimeoutMs = 200;
        await clickRedact('INNOVX');
        await waitFor(() => byId('redaction-status').classList.contains('is-error'), 'puce en erreur');
        assertIncludes(byId('redaction-status-text').textContent, 'ne répond pas');
        fireMouse(byId('redaction-status'), 'click');
        assertFalse(byId('redaction-diag').hidden, 'cliquer la puce ouvre le journal de diagnostic');
        const text = byId('redaction-log').textContent;
        assertIncludes(text, silentWidget());
        assertIncludes(text, `Origine acceptée : ${location.origin}`);
        assertIncludes(text, 'Projets #10');
        assertIncludes(text, 'État : en attente du widget');
        assertIncludes(text, 'Piste : aucun "prêt" reçu', 'le journal propose une piste, pas seulement un état');
        fireMouse(byId('redaction-status'), 'click');
        assertTrue(byId('redaction-diag').hidden, 'un second clic referme le journal');
      });
    });

    // Si Grist exécute les widgets dans une iframe sandboxée sans allow-same-origin, l'iframe imbriquée en hérite : origine "null".
    // Simulé avec un vrai attribut sandbox posé après une première connexion normale, puis une nouvelle navigation.
    async function reloadSandboxed() {
      const frame = window.PageRedaction.frame;
      await window.PageRedaction.bridge.whenReady(8000);
      frame.setAttribute('sandbox', 'allow-scripts');
      frame.src = `${fakeWidget()}?sandboxé`;
    }

    it('iframe sandboxée (origine "null") : refusée, signalée dans la puce, avec la piste ?bridgeOrigin=*', async function () {
      await withPage(fakeWidget(), async () => {
        await clickRedact('NOTIFY');
        await reloadSandboxed();
        await waitFor(() => window.PageRedaction.bridge.getState().phase === 'rejected', 'origine "null" refusée');
        assertTrue(byId('redaction-status').classList.contains('is-error'));
        assertEqual(byId('redaction-status-text').textContent, 'Origine du widget refusée');
        fireMouse(byId('redaction-status'), 'click');
        const text = byId('redaction-log').textContent;
        assertIncludes(text, 'origine "null"');
        assertIncludes(text, 'bridgeOrigin=*');
      });
    });

    it('iframe sandboxée avec ?bridgeOrigin=* : le widget imbriqué se connecte et reçoit le projet', async function () {
      await withPage(fakeWidget(), async () => {
        history.replaceState(null, '', `?publipostage=${encodeURIComponent(fakeWidget())}&bridgeOrigin=*`);
        await clickRedact('NOTIFY');
        await reloadSandboxed();
        const readyCount = () => window.PageRedaction.bridge.getLog().filter(entry => entry.kind === 'ready').length;
        await waitFor(() => readyCount() >= 2, 'nouvelle connexion depuis l\'iframe sandboxée');
        await waitFor(() => window.PageRedaction.bridge.getLog().filter(entry => entry.text === 'GristView.fetchSelectedRecord(11)').length >= 2,
          'le widget sandboxé lit la ligne du projet NOTIFY (#11)');
        assertEqual(window.PageRedaction.bridge.getState().phase, 'ready');
        assertTrue(byId('redaction-status').classList.contains('is-ready'));
      });
    });

    it('"Recharger" recrée l\'iframe et renvoie la même ligne au widget', async function () {
      await withPage(fakeWidget(), async () => {
        await clickRedact('NOTIFY');
        const first = window.PageRedaction.frame;
        await window.PageRedaction.bridge.whenReady(8000);
        fireMouse(byId('redaction-status'), 'click');
        fireMouse(byId('redaction-reload'), 'click');
        await window.PageRedaction.opening;
        const second = window.PageRedaction.frame;
        assertTrue(!!second && second !== first, 'nouvelle iframe');
        assertFalse(document.body.contains(first), 'l\'ancienne est retirée');
        assertFalse(byId('view-redaction').classList.contains('hidden'), 'on reste sur la page Rédaction');
        await waitFor(() => nested() && nested().normal.some(entry => entry.record.id === 11), 'ligne NOTIFY après rechargement');
      });
    });

    it('"Retour" ramène sur Administratif', async function () {
      await withPage(fakeWidget(), async () => {
        await clickRedact('INNOVX');
        fireMouse(byId('redaction-back'), 'click');
        assertFalse(byId('view-administratif').classList.contains('hidden'));
        assertTrue(byId('view-redaction').classList.contains('hidden'));
      });
    });

    it('ce que publipostage+ écrit dans le document est rechargé au retour (cartes à jour)', async function () {
      await withPage(fakeWidget(), async () => {
        await clickRedact('INNOVX');
        await window.PageRedaction.bridge.whenReady(8000);
        await waitFor(() => nested() && nested().normal.length >= 1, 'widget prêt');
        await window.PageRedaction.frame.contentWindow.grist.docApi.applyUserActions(
          [['UpdateRecord', 'Notifications', 1, { notifications_Statut: '2) Notification_relecture' }]]);
        assertEqual(window.CoreState.getTable('Notifications')[0].notifications_Statut, '1) Information projet saisies', 'cache local pas encore rechargé');
        await window.PageRedaction.close();
        assertEqual(window.CoreState.getTable('Notifications')[0].notifications_Statut, '2) Notification_relecture');
        const acronyms = Array.from(panelIn('admin-col-notif', 'Notification_relecture').querySelectorAll('.project-acronym')).map(el => el.textContent);
        assertTrue(acronyms.includes('INNOVX'), 'INNOVX est rangé dans le volet de son nouveau statut');
      });
    });

    // Revue de bugs du 10/11/2026 : le rechargement ne refaisait que le Kanban et Administratif ; To Do, Installation
    // et Instances restaient sur les anciennes données jusqu'au prochain enregistrement d'un projet.
    it('au retour, les autres pages relisent aussi les données : refaites à leur prochaine ouverture (To Do à jour)', async function () {
      await withPage(fakeWidget(), async () => {
        const app = window.SuiviApp;
        app.staleViews.clear();
        try {
          window.renderTodo();
          fireMouse(document.querySelector('[data-todo-tab="notif"]'), 'click');
          const select = byId('todo-view-select');
          select.value = 'all';
          fire(select, 'change');
          const todoPanel = label => Array.from(document.querySelectorAll('#todo-panels .admin-panel'))
            .find(section => section.querySelector('.admin-panel-header h4')?.textContent === label);
          const todoAcronyms = label => Array.from(todoPanel(label).querySelectorAll('.project-acronym')).map(el => el.textContent);
          assertTrue(todoAcronyms('Information projet saisies').includes('INNOVX'), 'départ : INNOVX est à sa première étape');

          await clickRedact('INNOVX');
          await window.PageRedaction.bridge.whenReady(8000);
          await waitFor(() => nested() && nested().normal.length >= 1, 'widget prêt');
          await window.PageRedaction.frame.contentWindow.grist.docApi.applyUserActions(
            [['UpdateRecord', 'Notifications', 1, { notifications_Statut: '2) Notification_relecture' }]]);
          await window.PageRedaction.close();

          ['view-installation-fonds', 'view-todo', 'view-instances'].forEach(id => assertTrue(app.staleViews.has(id), `${id} doit être marquée à refaire`));
          assertFalse(app.staleViews.has('view-administratif'), 'la page affichée est refaite tout de suite');
          app.ensureViewRendered('view-todo');
          assertTrue(todoAcronyms('Notification_relecture').includes('INNOVX'), 'To Do montre le nouveau statut de INNOVX');
          assertFalse(todoAcronyms('Information projet saisies').includes('INNOVX'), 'et plus l\'ancien');
        } finally { app.staleViews.clear(); app.cancelIdleRenders(); }
      });
    });

    it('quitter la page par le menu du haut (sans "Retour") recharge aussi ce que publipostage+ a écrit', async function () {
      await withPage(fakeWidget(), async () => {
        await clickRedact('INNOVX');
        await window.PageRedaction.bridge.whenReady(8000);
        await waitFor(() => nested() && nested().normal.length >= 1, 'widget prêt');
        await window.PageRedaction.frame.contentWindow.grist.docApi.applyUserActions(
          [['UpdateRecord', 'Notifications', 1, { notifications_Statut: '2) Notification_relecture' }]]);
        // Ce que fait showView() de js/app.js quand on clique un onglet du menu : masque toutes les vues, affiche celle demandée.
        document.querySelectorAll('.view').forEach(view => view.classList.add('hidden'));
        byId('view-administratif').classList.remove('hidden');
        await waitFor(() => window.CoreState.getTable('Notifications')[0].notifications_Statut === '2) Notification_relecture', 'tables rechargées');
      });
    });

    it('une écriture de publipostage+ alors que la page est déjà masquée recharge tout de suite', async function () {
      await withPage(fakeWidget(), async () => {
        await clickRedact('INNOVX');
        await window.PageRedaction.bridge.whenReady(8000);
        await waitFor(() => nested() && nested().normal.length >= 1, 'widget prêt');
        byId('view-redaction').classList.add('hidden');
        byId('view-administratif').classList.remove('hidden');
        await window.PageRedaction.frame.contentWindow.grist.docApi.applyUserActions(
          [['UpdateRecord', 'Notifications', 1, { notifications_Statut: '2) Notification_relecture' }]]);
        await waitFor(() => window.CoreState.getTable('Notifications')[0].notifications_Statut === '2) Notification_relecture', 'tables rechargées');
      });
    });

    it('sans écriture du widget imbriqué, le retour ne recharge pas les tables', async function () {
      await withPage(fakeWidget(), async () => {
        await clickRedact('INNOVX');
        await window.PageRedaction.bridge.whenReady(8000);
        // Une modification faite hors du widget imbriqué n'est PAS relue : preuve qu'aucun rechargement n'a lieu.
        window.CoreState.getTable('Notifications')[0].notifications_Statut = 'valeur locale';
        await window.PageRedaction.close();
        assertEqual(window.CoreState.getTable('Notifications')[0].notifications_Statut, 'valeur locale');
      });
    });

    it('le fil d\'ariane affiche l\'acronyme comme du texte, jamais comme du HTML', async function () {
      await withPage(fakeWidget(), async () => {
        window.CoreState.getTable('Projets').find(project => project.id === 10).Acronyme = '<img src=x onerror=alert(1)>';
        window.PageRedaction.open(10);
        assertEqual(byId('redaction-project').textContent, '<img src=x onerror=alert(1)>');
        assertEqual(byId('redaction-project').children.length, 0);
      });
    });

    it('un projet introuvable n\'ouvre rien et ne crée pas d\'iframe', async function () {
      await withPage(fakeWidget(), async () => {
        window.PageRedaction.open(99999);
        assertEqual(window.PageRedaction.frame, null);
        assertTrue(byId('view-redaction').classList.contains('hidden'));
        assertFalse(byId('toast').classList.contains('hidden'), 'un message prévient l\'utilisateur');
      });
    });
  });

  // publipostage+ démarre toujours en Édition (js/main.js:init finit par switchMode('edit')) : la page pilote son bouton « Mode lecture ».
  // Le faux widget (?modeui=1) reproduit ce démarrage : bouton branché en cours de route (?attachAfter), switchMode('edit') final (?finalAfter).
  describe('Rédaction — mode Lecture par défaut', function () {
    const modeWidget = (query = '') => `${fakeWidget()}?modeui=1${query}`;
    const fastReadMode = () => { window.PageRedaction.readModeTickMs = 15; window.PageRedaction.readModeGiveUpMs = 4000; };
    const readAfterFinalEdit = () => nested() && nested().modeSwitches && nested().modeSwitches.includes('edit') && nested().mode === 'read';
    const personActsIn = frame => frame.contentDocument.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));

    it('publipostage+ s\'ouvre en mode Lecture, même quand la fin de son démarrage le ramène d\'abord en Édition', async function () {
      await withPage(modeWidget('&attachAfter=60&finalAfter=400'), async () => {
        fastReadMode();
        await clickRedact('NOTIFY');
        await waitFor(readAfterFinalEdit, 'Lecture rétablie après le switchMode("edit") final');
        await wait(200);
        assertEqual(nested().mode, 'read', 'reste en Lecture');
        fireMouse(byId('redaction-status'), 'click');
        assertIncludes(byId('redaction-log').textContent, 'Mode Lecture par défaut : appliqué');
      });
    });

    it('le clic est repris tant que publipostage+ n\'a pas branché son bouton', async function () {
      await withPage(modeWidget('&attachAfter=500&finalAfter=800'), async () => {
        fastReadMode();
        await clickRedact('NOTIFY');
        await waitFor(() => nested() && nested().modeSwitches, 'faux publipostage+ chargé');
        assertDeepEqual(nested().modeSwitches, [], 'avant le branchement du bouton, les clics ne font rien');
        await waitFor(readAfterFinalEdit, 'Lecture rétablie', 5000);
      });
    });

    it('dès que la personne agit dans publipostage+, on ne touche plus à son mode (même si le démarrage la ramène en Édition)', async function () {
      await withPage(modeWidget('&attachAfter=60&finalAfter=700'), async () => {
        fastReadMode();
        await clickRedact('NOTIFY');
        await waitFor(() => nested() && nested().mode === 'read', 'Lecture appliquée');
        personActsIn(window.PageRedaction.frame);
        await waitFor(() => nested().modeSwitches.includes('edit'), 'fin du démarrage de publipostage+', 5000);
        await wait(300);
        assertEqual(nested().mode, 'edit', 'le switchMode("edit") final n\'est pas contrarié');
        fireMouse(byId('redaction-status'), 'click');
        assertIncludes(byId('redaction-log').textContent, 'Mode Lecture par défaut : arrêté : la personne agit dans publipostage+');
      });
    });

    it('ce que la personne choisit ensuite (Édition) est respecté, y compris en changeant de projet', async function () {
      await withPage(modeWidget('&attachAfter=40&finalAfter=200'), async () => {
        fastReadMode();
        await clickRedact('NOTIFY');
        await waitFor(readAfterFinalEdit, 'Lecture appliquée');
        const frame = window.PageRedaction.frame;
        personActsIn(frame);
        frame.contentDocument.getElementById('btn-mode-edit').click();
        await window.PageRedaction.close();
        await clickRedact('INNOVX');
        await wait(300);
        assertEqual(nested().mode, 'edit');
      });
    });

    it('« Recharger » rouvre publipostage+ en mode Lecture', async function () {
      await withPage(modeWidget('&attachAfter=40&finalAfter=200'), async () => {
        fastReadMode();
        await clickRedact('NOTIFY');
        await waitFor(readAfterFinalEdit, 'Lecture appliquée');
        const first = window.PageRedaction.frame;
        fireMouse(byId('redaction-status'), 'click');
        fireMouse(byId('redaction-reload'), 'click');
        await window.PageRedaction.opening;
        assertTrue(window.PageRedaction.frame !== first, 'nouvelle iframe');
        await waitFor(readAfterFinalEdit, 'Lecture appliquée après rechargement');
      });
    });

    it('page imbriquée d\'une autre origine (sandbox) : aucun pilotage, aucune erreur, la raison est au journal', async function () {
      const query = '&attachAfter=30&finalAfter=100000';
      await withPage(modeWidget(query), async () => {
        fastReadMode();
        await clickRedact('NOTIFY');
        const frame = window.PageRedaction.frame;
        await waitFor(() => nested() && nested().mode === 'read', 'Lecture appliquée');
        fireMouse(byId('redaction-status'), 'click');
        frame.setAttribute('sandbox', 'allow-scripts'); // origine "null" : le document n'est plus lisible depuis ce widget
        frame.src = `${modeWidget(query)}&sandboxé=1`;
        await waitFor(() => byId('redaction-log').textContent.includes('Mode Lecture par défaut : impossible : page imbriquée d\'une autre origine'),
          'la raison est au journal');
      });
    });

    it('page sans bouton « Mode lecture » : rien ne casse, le journal le dit après le délai', async function () {
      await withPage(silentWidget(), async () => {
        window.PageRedaction.readModeTickMs = 15;
        window.PageRedaction.readModeGiveUpMs = 150;
        await clickRedact('INNOVX');
        fireMouse(byId('redaction-status'), 'click');
        await waitFor(() => byId('redaction-log').textContent.includes('bouton « Mode lecture » introuvable'), 'bouton introuvable au journal');
      });
    });
  });

  // publipostage+ résout les #Variable d'une autre table par une règle de liaison (Publipostage_LiensTables) faite DEPUIS sa table courante :
  // pour retrouver le mappage existant, la page présente la table de la vue publipostage+ déjà présente dans le document (cf. loadInfo).
  // Cause du retour d'Antoine du 30/09/2026 (« [ERREUR: ligne introuvable dans Notifications] ») : la page présentait toujours Projets.
  describe('Rédaction — table présentée à publipostage+ (retrouver le mappage existant)', function () {
    const LINKS = 'Publipostage_LiensTables';
    const STORAGE_KEY = 'suiviProjetInnovationS:redactionTable';
    const RULES = { id: [1, 2], TableCible: ['Projets', 'Structures'], Mode: ['match', 'singleton'], ColonneCible: ['id', ''], ColonneSource: ['Projet', ''] };
    const customView = url => JSON.stringify({ customView: JSON.stringify({ mode: 'url', url, access: 'full' }) });
    const logText = () => byId('redaction-log').textContent;
    const openLog = () => fireMouse(byId('redaction-status'), 'click');

    // Métadonnées du document comme Grist les expose : _grist_Tables, _grist_Tables_column (Notifications.Projet est une Référence
    // vers Projets sauf `linkNotifications: false`) et _grist_Views_section (les vues : {table, url | options}), plus le mappage de
    // publipostage+ si `rules`. Ajoutées au magasin du mock pour CE test seulement (le magasin est remis à zéro entre les tests).
    function installDocument({ views = [], rules = null, linkNotifications = true, summaryTables = false } = {}) {
      const fixtures = window.__FIXTURES__;
      // Tables de résumé (recopient la colonne de regroupement, donc une Référence vers Projets ; Grist les repère par summarySourceTable)
      // et tables cachées de Grist.
      const internal = summaryTables ? { Notifications_summary_Projet: { id: [1], Projet: [11], count: [1] }, GristHidden_import: { id: [1], Projet: [11] } } : {};
      const store = Object.assign({}, fixtures, internal, rules ? { [LINKS]: rules } : {});
      const names = Object.keys(store);
      if (rules) window.__mockSetTable(LINKS, rules);
      Object.keys(internal).forEach(name => window.__mockSetTable(name, internal[name]));
      const metaTables = { id: names.map((name, i) => i + 1), tableId: names,
        summarySourceTable: names.map(name => (name === 'Notifications_summary_Projet' ? names.indexOf('Notifications') + 1 : 0)) };
      const metaCols = { id: [], parentId: [], colId: [], type: [], displayCol: [], parentPos: [] };
      names.forEach((tableId, t) => Object.keys(store[tableId]).filter(colId => colId !== 'id').forEach((colId, pos) => {
        metaCols.id.push(metaCols.id.length + 1);
        metaCols.parentId.push(t + 1);
        metaCols.colId.push(colId);
        const refersToProjets = colId === 'Projet' && ((tableId === 'Notifications' && linkNotifications) || tableId in internal);
        metaCols.type.push(refersToProjets ? 'Ref:Projets' : 'Text');
        metaCols.displayCol.push(0);
        metaCols.parentPos.push(pos + 1);
      }));
      const sections = { id: [], tableRef: [], parentKey: [], options: [] };
      views.forEach((view, i) => {
        sections.id.push(i + 1);
        sections.tableRef.push(names.indexOf(view.table) + 1);
        sections.parentKey.push('custom');
        sections.options.push(view.options !== undefined ? view.options : customView(view.url || fakeWidget()));
      });
      window.__mockSetTable('_grist_Tables', metaTables);
      window.__mockSetTable('_grist_Tables_column', metaCols);
      window.__mockSetTable('_grist_Views_section', sections);
    }

    async function presented(acronym) {
      await clickRedact(acronym);
      await window.PageRedaction.bridge.whenReady(8000);
      await waitFor(() => nested().normal.length >= 1, 'ligne reçue par publipostage+');
      return { table: nested().tableId, record: nested().normal[0].record };
    }

    it('par défaut (aucune vue publipostage+ dans le document) : la fiche Notifications du projet est présentée', async function () {
      await withPage(fakeWidget(), async () => {
        installDocument();
        const { table, record } = await presented('NOTIFY');
        assertEqual(table, 'Notifications');
        assertEqual(record.id, 2, 'la fiche Notifications de NOTIFY (projet 11)');
        assertEqual(record.notifications_Statut, '5) envoyée pour signature VP');
        assertEqual(window.PageRedaction.linked.table, 'Notifications');
        assertEqual(window.PageRedaction.linked.rowId, 2);
        openLog();
        assertIncludes(logText(), 'Enregistrement sélectionné : Notifications #2');
        assertIncludes(logText(), 'Table présentée : Notifications (par défaut)');
        assertIncludes(logText(), 'Vues publipostage+ du document : aucune trouvée');
      }, null);
    });

    it('métadonnées et règles illisibles (droits d\'accès) : même défaut, sans erreur, et le journal le dit', async function () {
      await withPage(fakeWidget(), async () => {
        window.__mockSetTable(LINKS, RULES); // la table existe (listée) mais sa lecture est refusée, comme les métadonnées
        const fetchTable = window.grist.docApi.fetchTable;
        window.grist.docApi.fetchTable = async name => {
          if (name.startsWith('_grist_') || name === LINKS) throw new Error('accès refusé');
          return fetchTable(name);
        };
        try {
          const { table, record } = await presented('NOTIFY');
          assertEqual(table, 'Notifications');
          assertEqual(record.id, 2);
          openLog();
          assertIncludes(logText(), 'Vues publipostage+ du document : illisibles');
          assertIncludes(logText(), `Règles de liaison (${LINKS}) : illisibles`);
          assertFalse(byId('redaction-table').hidden, 'le choix reste possible : Notifications et Projets');
        } finally { window.grist.docApi.fetchTable = fetchTable; }
      }, null);
    });

    it('la table de la vue publipostage+ existante est reprise : ses règles de liaison ont été faites depuis elle', async function () {
      await withPage(fakeWidget(), async () => {
        installDocument({ views: [{ table: 'Projets' }] });
        const { table, record } = await presented('NOTIFY');
        assertEqual(table, 'Projets', 'la vue existante est branchée sur Projets, pas sur le défaut');
        assertEqual(record.id, 11);
        assertEqual(record.Acronyme, 'NOTIFY');
        openLog();
        assertIncludes(logText(), 'Table présentée : Projets (table de la vue publipostage+ existante du document)');
        assertIncludes(logText(), 'Vues publipostage+ du document : Projets');
      }, null);
    });

    it('une vue publipostage+ branchée sur Notifications : c\'est la fiche Notifications du projet qui est présentée', async function () {
      await withPage(fakeWidget(), async () => {
        installDocument({ views: [{ table: 'Notifications' }] });
        const { table, record } = await presented('CONVENTIX');
        assertEqual(table, 'Notifications');
        assertEqual(record.id, 3, 'la fiche Notifications de CONVENTIX (projet 12)');
        openLog();
        assertIncludes(logText(), 'Table présentée : Notifications (table de la vue publipostage+ existante du document)');
      }, null);
    });

    it('seules les sections qui chargent publipostage+ comptent : autre widget, section ordinaire, options illisibles sont ignorés', async function () {
      await withPage(fakeWidget(), async () => {
        installDocument({
          views: [
            { table: 'Projets', url: 'https://exemple.test/un-autre-widget/' },
            { table: 'Projets', options: '{}' },
            { table: 'Projets', options: 'pas du JSON' },
            { table: 'Projets', options: JSON.stringify({ customView: 'pas du JSON non plus' }) }
          ]
        });
        const { table } = await presented('NOTIFY');
        assertEqual(table, 'Notifications');
        openLog();
        assertIncludes(logText(), 'Vues publipostage+ du document : aucune trouvée');
      }, null);
    });

    it('l\'adresse de la vue se lit dans customView, sérialisé en JSON ou déjà en objet ; un autre déploiement nommé publipostage compte aussi', async function () {
      await withPage(fakeWidget(), async () => {
        installDocument({ views: [{ table: 'Projets', options: JSON.stringify({ customView: { mode: 'url', url: fakeWidget() } }) }] });
        assertEqual((await presented('NOTIFY')).table, 'Projets', 'customView déjà en objet');
      }, null);
      await withPage(fakeWidget(), async () => {
        installDocument({ views: [{ table: 'Projets', url: 'https://autre-compte.github.io/publipostageGrist-test/' }] });
        assertEqual((await presented('NOTIFY')).table, 'Projets', 'un autre déploiement de publipostage+');
      }, null);
    });

    it('plusieurs vues publipostage+ sur des tables différentes : on ne devine pas, défaut, et le journal les nomme', async function () {
      await withPage(fakeWidget(), async () => {
        installDocument({ views: [{ table: 'Projets' }, { table: 'Notifications' }, { table: 'Projets' }] });
        assertEqual((await presented('NOTIFY')).table, 'Notifications');
        openLog();
        assertIncludes(logText(), 'par défaut : plusieurs vues publipostage+ (Projets, Notifications)');
      }, null);
    });

    it('le sélecteur propose Notifications et Projets ; le changer recharge publipostage+ sur l\'autre table, et le choix est retenu', async function () {
      await withPage(fakeWidget(), async () => {
        installDocument();
        await presented('NOTIFY');
        const select = byId('redaction-table');
        assertFalse(select.hidden);
        assertDeepEqual(Array.from(select.options).map(option => option.value), ['Notifications', 'Projets']);
        assertEqual(select.value, 'Notifications');
        const first = window.PageRedaction.frame;

        select.value = 'Projets';
        fire(select, 'change');
        await window.PageRedaction.opening;
        const second = window.PageRedaction.frame;
        assertTrue(second !== first && !document.body.contains(first), 'publipostage+ ne connaît qu\'une table par chargement : iframe recréée');
        await window.PageRedaction.bridge.whenReady(8000);
        await waitFor(() => nested().normal.some(entry => entry.record.id === 11 && entry.record.Acronyme === 'NOTIFY'), 'le projet est présenté');
        assertEqual(nested().tableId, 'Projets');
        assertEqual(localStorage.getItem(STORAGE_KEY), 'Projets');

        // Retenu : le projet suivant reste sur Projets, dans la même iframe (même table : simple changement de ligne).
        await window.PageRedaction.close();
        await clickRedact('INNOVX');
        assertTrue(window.PageRedaction.frame === second);
        assertEqual(window.PageRedaction.linked.table, 'Projets');
        assertEqual(window.PageRedaction.linked.rowId, 10);
        await waitFor(() => nested().normal.some(entry => entry.record.id === 10 && entry.record.Acronyme === 'INNOVX'), 'INNOVX présenté');
        assertEqual(byId('redaction-table').value, 'Projets');
      }, null);
    });

    it('un choix enregistré prime sur la vue publipostage+ existante ; un choix devenu impossible est ignoré', async function () {
      await withPage(fakeWidget(), async () => {
        installDocument({ views: [{ table: 'Notifications' }] });
        window.PageRedaction.setTable('Projets');
        assertEqual((await presented('NOTIFY')).table, 'Projets');
        openLog();
        assertIncludes(logText(), 'Table présentée : Projets (choix enregistré)');
      }, null);
      await withPage(fakeWidget(), async () => {
        installDocument({ views: [{ table: 'Notifications' }] });
        window.PageRedaction.setTable('TableSupprimee');
        assertEqual((await presented('NOTIFY')).table, 'Notifications', 'la vue existante reprend la main');
        openLog();
        assertIncludes(logText(), 'Table présentée : Notifications (table de la vue publipostage+ existante du document)');
      }, null);
    });

    it('sans table reliée aux projets, il n\'y a rien à choisir : Projets, sélecteur masqué', async function () {
      await withPage(fakeWidget(), async () => {
        installDocument({ linkNotifications: false });
        const { table, record } = await presented('NOTIFY');
        assertEqual(table, 'Projets');
        assertEqual(record.id, 11);
        assertTrue(byId('redaction-table').hidden);
      }, null);
    });

    it('les tables de résumé (summarySourceTable) et les tables cachées de Grist ne sont pas proposées, même avec une Référence vers Projets', async function () {
      await withPage(fakeWidget(), async () => {
        installDocument({ summaryTables: true });
        await presented('NOTIFY');
        assertDeepEqual(Array.from(byId('redaction-table').options).map(option => option.value), ['Notifications', 'Projets']);
      }, null);
    });

    it('un projet sans fiche dans la table choisie : repli sur le projet, message, et le projet suivant retrouve la fiche', async function () {
      await withPage(fakeWidget(), async () => {
        installDocument();
        const notified = window.CoreState.getTable('Notifications').map(row => row.Projet);
        const withoutFiche = window.CoreState.getTable('Projets').find(project => !notified.includes(project.id));
        assertTrue(!!withoutFiche, 'les fixtures ont des projets sans fiche Notifications');
        window.PageRedaction.open(withoutFiche.id);
        await window.PageRedaction.opening;
        assertEqual(window.PageRedaction.linked.table, 'Projets');
        assertEqual(window.PageRedaction.linked.rowId, withoutFiche.id);
        assertEqual(byId('redaction-table').value, 'Projets', 'le sélecteur montre la table réellement présentée');
        assertIncludes(byId('toast').textContent, 'Aucune ligne Notifications pour ce projet');
        openLog();
        assertIncludes(logText(), 'repli : aucune ligne Notifications pour ce projet');
        await window.PageRedaction.bridge.whenReady(8000);
        await waitFor(() => nested() && nested().tableId === 'Projets', 'publipostage+ sur Projets');

        await window.PageRedaction.close();
        await clickRedact('INNOVX');
        assertEqual(window.PageRedaction.linked.table, 'Notifications', 'le choix (défaut) n\'a pas été modifié par le repli');
        assertEqual(window.PageRedaction.linked.rowId, 1);
        assertEqual(byId('redaction-table').value, 'Notifications');
      }, null);
    });

    it('deux ouvertures très rapprochées : seule la dernière compte, une seule iframe', async function () {
      await withPage(fakeWidget(), async () => {
        installDocument();
        window.PageRedaction.open(10);
        window.PageRedaction.open(11);
        await window.PageRedaction.opening;
        await window.PageRedaction.bridge.whenReady(8000);
        assertEqual(window.PageRedaction.bridge.getState().rowId, 2, 'fiche Notifications de NOTIFY (11), pas celle d\'INNOVX (10)');
        assertEqual(byId('redaction-project').textContent, 'NOTIFY');
        assertEqual(document.querySelectorAll('#redaction-frame-wrap iframe').length, 1);
      }, null);
    });

    it('une page réinitialisée pendant une ouverture ne voit pas d\'iframe apparaître après coup', async function () {
      await withPage(fakeWidget(), async () => {
        installDocument();
        const pending = window.PageRedaction.open(10);
        window.PageRedaction.reset(); // « Recharger », ou fin d'un test : l'ouverture en cours est abandonnée
        await pending;
        await wait(60);
        assertEqual(window.PageRedaction.frame, null);
        assertEqual(document.querySelectorAll('#redaction-frame-wrap iframe').length, 0);
      }, null);
    });

    it('lire le document pour choisir la table n\'écrit rien dedans', async function () {
      await withPage(fakeWidget(), async () => {
        installDocument({ views: [{ table: 'Notifications' }], rules: RULES });
        await presented('NOTIFY');
        assertDeepEqual(window.__TEST_CALLS__, [], 'aucune écriture (AddTable, AddRecord...) faite par la page');
      }, null);
    });

    it('le mappage de publipostage+ est affiché au journal (tables et colonnes seulement) et relu à chaque ouverture du journal', async function () {
      await withPage(fakeWidget(), async () => {
        installDocument({ rules: RULES });
        await presented('NOTIFY');
        openLog();
        await waitFor(() => logText().includes('Projets : id de Projets = Projet de la table présentée'), 'règle « match »');
        assertIncludes(logText(), 'Structures : une seule ligne');
        assertIncludes(logText(), `Règles de liaison (${LINKS}) :`);
        openLog(); // referme
        // publipostage+ ajoute une règle par le pont (bouton « Tables liées »), puis on rouvre le journal.
        await window.PageRedaction.frame.contentWindow.grist.docApi.applyUserActions(
          [['AddRecord', LINKS, null, { TableCible: 'Notifications', Mode: 'match', ColonneCible: 'Projet', ColonneSource: 'id' }]]);
        openLog();
        await waitFor(() => logText().includes('Notifications : Projet de Notifications = id de la table présentée'), 'règle ajoutée relue');
      }, null);
    });

    it('document aux noms anglais de Publipostage+ (Publipostage_TableLinks, TargetTable…) : les règles de liaison sont lues de même', async function () {
      await withPage(fakeWidget(), async () => {
        installDocument();
        window.__mockSetTable('Publipostage_TableLinks', { id: [1, 2], TargetTable: ['Projets', 'Structures'], Mode: ['match', 'singleton'], TargetColumn: ['id', ''], SourceColumn: ['Projet', ''], SourceTable: ['Notifications', ''] });
        await presented('NOTIFY');
        openLog();
        await waitFor(() => logText().includes('Projets : id de Projets = Projet de la table présentée'), 'règle « match » lue sous ses noms anglais');
        assertIncludes(logText(), 'Structures : une seule ligne');
        assertFalse(logText().includes('table absente'), 'la table anglaise compte comme présente');
      }, null);
    });

    it('sans table de règles dans le document, le journal dit qu\'elle est absente (publipostage+ la crée au premier besoin) ; vide : « aucune »', async function () {
      await withPage(fakeWidget(), async () => {
        installDocument();
        await presented('NOTIFY');
        openLog();
        assertIncludes(logText(), `Règles de liaison (${LINKS}) : table absente (publipostage+ la crée au premier besoin)`);
      }, null);
      await withPage(fakeWidget(), async () => {
        installDocument({ rules: { id: [], TableCible: [], Mode: [], ColonneCible: [], ColonneSource: [] } });
        await presented('NOTIFY');
        openLog();
        assertIncludes(logText(), `Règles de liaison (${LINKS}) : aucune`);
      }, null);
    });

    it('une vue publipostage+ sur une table sans lien avec les projets ne peut pas être présentée : ignorée, et le journal le signale', async function () {
      await withPage(fakeWidget(), async () => {
        installDocument({ views: [{ table: 'Structures' }] });
        assertEqual((await presented('NOTIFY')).table, 'Notifications', 'défaut');
        openLog();
        assertIncludes(logText(), 'Vues publipostage+ du document : Structures (sans lien avec Projets : ignorée)');
      }, null);
    });
  });

  describe('Rédaction — modifier le projet (modale projet du widget)', function () {
    const projectModal = () => byId('cp-project-modal');
    const modalOpen = () => !!projectModal() && !projectModal().classList.contains('cp-hidden');
    const clickEdit = () => fireMouse(byId('redaction-edit'), 'click');
    const saveModal = () => projectModal().querySelector('[data-cp-save]').onclick();
    const projectUpdates = () => window.__TEST_CALLS__.filter(call => call.type === 'UpdateRecord' && call.table === 'Projets');
    const lastRecord = () => nested().normal[nested().normal.length - 1].record;

    // Page ouverte sur NOTIFY (projet 11), publipostage+ connecté et sa première ligne reçue. `table` : cf. withPage.
    async function openNotify(fn, table = 'Projets') {
      await withPage(fakeWidget(), async () => {
        await clickRedact('NOTIFY');
        await window.PageRedaction.bridge.whenReady(8000);
        await waitFor(() => nested().normal.length >= 1, 'première ligne reçue par publipostage+');
        await fn();
      }, table);
    }

    it('le vrai index.html : « Modifier le projet » est dans la rangée du haut, entre le fil d\'ariane et la puce, sans rangée en plus', async function () {
      const res = await fetch('../index.html', { cache: 'no-store' });
      const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
      const bar = doc.querySelector('#view-redaction .redaction-bar');
      const button = doc.getElementById('redaction-edit');
      assertTrue(!!button && button.parentElement === bar, 'le bouton est dans la rangée du haut');
      assertEqual(button.getAttribute('aria-label'), 'Modifier le projet');
      const order = Array.from(bar.children).map(el => el.id || el.className);
      assertDeepEqual(order, ['redaction-back', 'redaction-crumb', 'redaction-edit', 'redaction-vars', 'redaction-table', 'redaction-status'],
        'ordre : retour, fil d\'ariane, modifier, variables hors modale, table, puce');
      assertEqual(doc.getElementById('view-redaction').children.length, 4, 'rangée du haut, journal, panneau des variables et iframe : rien de plus');
    });

    it('la feuille de style : pastille de 28 px comme les autres de la rangée, libellé masqué sous 900 px (icône seule)', async function () {
      const css = await (await fetch('../css/redaction.css', { cache: 'no-store' })).text();
      const rule = css.match(/\.redaction-edit\s*\{([^}]*)\}/);
      assertTrue(!!rule, 'règle .redaction-edit');
      assertIncludes(rule[1], 'height:28px');
      assertIncludes(rule[1], 'flex:none');
      assertTrue(/@media \(max-width:900px\)\s*\{[^@]*\.redaction-edit span\s*\{\s*display:none;/.test(css), 'sous 900 px, seule l\'icône reste');
    });

    it('la rangée manque de place : le chemin du fil d\'ariane s\'abrège, jamais l\'acronyme du projet', async function () {
      const css = await (await fetch('../css/redaction.css', { cache: 'no-store' })).text();
      const path = css.match(/\.redaction-crumb-path\s*\{([^}]*)\}/);
      const acronym = css.match(/\.redaction-crumb strong\s*\{([^}]*)\}/);
      assertTrue(!!path && !!acronym, 'règles du chemin et de l\'acronyme');
      assertIncludes(path[1], 'min-width:0', 'le chemin peut rétrécir');
      assertIncludes(path[1], 'text-overflow:ellipsis');
      assertIncludes(acronym[1], 'flex:none', 'l\'acronyme ne rétrécit pas avant le chemin');
      const doc = new DOMParser().parseFromString(await (await fetch('../index.html', { cache: 'no-store' })).text(), 'text/html');
      assertEqual(doc.querySelector('.redaction-crumb > .redaction-crumb-path').textContent, 'Administratif · Notifications ·');
      assertTrue(doc.querySelector('.redaction-crumb > strong#redaction-project') !== null, 'l\'acronyme est un enfant direct du fil d\'ariane');
    });

    it('cliquer « Modifier le projet » ouvre la modale du projet en cours, remplie, PAR-DESSUS la page : la vue et l\'iframe restent', async function () {
      await openNotify(async () => {
        const frame = window.PageRedaction.frame;
        assertFalse(modalOpen(), 'modale fermée tant qu\'on n\'a pas cliqué');
        clickEdit();
        await waitFor(modalOpen, 'modale projet ouverte');
        assertEqual(projectModal().dataset.mode, 'edit', 'modification, pas création');
        assertEqual(projectModal().querySelector('.cp-head h2').textContent, 'NOTIFY', 'le titre dit quel projet (23/12/2026)');
        assertEqual(projectModal().querySelector('#cp-Acronyme').value, 'NOTIFY');
        assertEqual(projectModal().querySelector('#cp-Projet').value, 'Projet Notif');
        assertFalse(byId('view-redaction').classList.contains('hidden'), 'la page Rédaction reste affichée dessous');
        assertTrue(window.PageRedaction.frame === frame, 'publipostage+ n\'est ni rechargé ni retiré');
        assertEqual(document.querySelectorAll('#redaction-frame-wrap iframe').length, 1);
      });
    });

    it('enregistrer la modale : le projet est mis à jour et publipostage+ relit sa ligne (valeurs à jour) ; le fil d\'ariane suit l\'acronyme', async function () {
      await openNotify(async () => {
        const before = nested().normal.length;
        clickEdit();
        await waitFor(modalOpen, 'modale projet ouverte');
        setValue(projectModal().querySelector('#cp-Acronyme'), 'NOTIFY2');
        await saveModal();
        assertEqual(projectUpdates().length, 1, 'un seul UpdateRecord sur Projets');
        assertEqual(projectUpdates()[0].id, 11);
        assertEqual(projectUpdates()[0].fields.Acronyme, 'NOTIFY2');
        assertFalse(modalOpen(), 'la modale se referme');
        await waitFor(() => nested().normal.length > before && lastRecord().Acronyme === 'NOTIFY2', 'publipostage+ relit la ligne du projet');
        assertEqual(lastRecord().id, 11);
        await waitFor(() => byId('redaction-project').textContent === 'NOTIFY2', 'fil d\'ariane à jour');
        assertEqual(nested().unhandled.length, 0, 'aucun échec RPC côté publipostage+');
      });
    });

    it('avec la fiche Notifications présentée : enregistrer le projet fait relire cette fiche à publipostage+', async function () {
      await openNotify(async () => {
        assertEqual(nested().tableId, 'Notifications');
        const before = nested().normal.length;
        clickEdit();
        await waitFor(modalOpen, 'modale projet ouverte');
        setValue(projectModal().querySelector('#cp-Acronyme'), 'NOTIFY3');
        await saveModal();
        await waitFor(() => nested().normal.length > before, 'publipostage+ relit sa ligne');
        assertEqual(lastRecord().id, 2, 'la fiche Notifications du projet 11, pas la ligne du projet');
        assertEqual(window.PageRedaction.linked.table, 'Notifications');
      }, null);
    });

    it('fermer la modale sans enregistrer : aucune écriture, et publipostage+ ne reçoit rien de plus', async function () {
      await openNotify(async () => {
        const before = nested().normal.length;
        clickEdit();
        await waitFor(modalOpen, 'modale projet ouverte');
        setValue(projectModal().querySelector('#cp-Acronyme'), 'JAMAIS');
        projectModal().querySelector('[data-cp-cancel]').onclick();
        await wait(300);
        assertFalse(modalOpen());
        assertEqual(projectUpdates().length, 0);
        assertEqual(nested().normal.length, before, 'aucun nouvel onRecord');
        assertEqual(byId('redaction-project').textContent, 'NOTIFY');
      });
    });

    it('un projet enregistré ailleurs (évènement project-created) est aussi relu par publipostage+', async function () {
      await openNotify(async () => {
        const before = nested().normal.length;
        window.__mockSetTable('Projets', Object.assign(JSON.parse(JSON.stringify(window.__FIXTURES__.Projets)), {
          Acronyme: window.__FIXTURES__.Projets.Acronyme.map(a => (a === 'NOTIFY' ? 'AILLEURS' : a))
        }));
        window.dispatchEvent(new CustomEvent('project-created'));
        await waitFor(() => nested().normal.length > before && lastRecord().Acronyme === 'AILLEURS', 'publipostage+ relit la ligne');
        await waitFor(() => byId('redaction-project').textContent === 'AILLEURS', 'fil d\'ariane à jour');
      });
    });

    it('si publipostage+ a écrit dans le document depuis l\'ouverture, la modale part des valeurs à jour (cache rechargé avant)', async function () {
      await openNotify(async () => {
        // publipostage+ écrit dans le document PAR LE PONT : le cache local du widget est alors périmé (rechargé au retour, d'ordinaire).
        await window.PageRedaction.frame.contentWindow.grist.docApi.applyUserActions([['UpdateRecord', 'Projets', 11, { Acronyme: 'ECRIT_PAR_PP' }]]);
        assertEqual(window.CoreState.getTable('Projets').find(p => p.id === 11).Acronyme, 'NOTIFY', 'cache local périmé');
        clickEdit();
        await waitFor(modalOpen, 'modale projet ouverte');
        assertEqual(projectModal().querySelector('#cp-Acronyme').value, 'ECRIT_PAR_PP');
      });
    });

    it('sans la modale projet (script absent) : message, aucune exception, rien ne change', async function () {
      await openNotify(async () => {
        const modal = window.ProjectModal;
        window.ProjectModal = undefined;
        try {
          clickEdit();
          await wait(50);
          assertIncludes(byId('toast').textContent, 'indisponible');
          assertFalse(byId('view-redaction').classList.contains('hidden'));
        } finally { window.ProjectModal = modal; }
      });
    });

    it('si la modale projet échoue à s\'ouvrir : message d\'erreur, la page Rédaction reste en place', async function () {
      await openNotify(async () => {
        const modal = window.ProjectModal;
        window.ProjectModal = { open() { throw new Error('boum'); } };
        try {
          clickEdit();
          await wait(50);
          assertIncludes(byId('toast').textContent, 'Impossible d\'ouvrir la fiche du projet : Erreur inattendue : « boum »');
          assertFalse(byId('view-redaction').classList.contains('hidden'));
        } finally { window.ProjectModal = modal; }
      });
    });

    it('projet disparu du cache local depuis l\'ouverture : « Projet introuvable », la modale ne s\'ouvre pas', async function () {
      await openNotify(async () => {
        window.CoreState.setTable('Projets', window.CoreState.getTable('Projets').filter(p => p.id !== 11));
        clickEdit();
        await wait(50);
        assertIncludes(byId('toast').textContent, 'Projet introuvable');
        assertFalse(modalOpen());
      });
    });
  });

  describe('Rédaction — variables du modèle affiché hors de la modale projet', function () {
    const TEMPLATES = 'Publipostage_Modeles';
    // Une pastille de variable, comme publipostage+ l'enregistre (js/editor-nodes.js).
    const badge = (table, column) => `<span class="var-badge" contenteditable="false" data-table="${table}" data-column="${column}" data-key="${column}">#${column}</span>`;
    const para = (...badges) => `<p>${badges.join(' ')}</p>`;
    const pill = () => byId('redaction-vars');
    const panel = () => byId('redaction-vars-panel');
    const openLog = () => fireMouse(byId('redaction-status'), 'click');
    const logText = () => byId('redaction-log').textContent;
    const analysed = () => window.PageRedaction.vars.note === 'analysé';

    // Table Publipostage_Modeles du document : rows = [{id, Nom, Contenu, HeaderFooter, TypeModele}].
    function installTemplates(rows) {
      window.__mockSetTable(TEMPLATES, {
        id: rows.map(row => row.id), Nom: rows.map(row => row.Nom || `Modèle ${row.id}`), Contenu: rows.map(row => row.Contenu || ''),
        HeaderFooter: rows.map(row => row.HeaderFooter || ''), TypeModele: rows.map(row => row.TypeModele || 'document')
      });
    }

    // Choisit le modèle dans le <select id="template-select"> du faux publipostage+ : .value posé sans évènement, comme son arbre de choix.
    function selectTemplate(id) {
      const select = window.PageRedaction.frame.contentDocument.getElementById('template-select');
      assertTrue(!!select, 'le faux publipostage+ doit être ouvert avec ?templates=1');
      if (!Array.from(select.options).some(option => option.value === String(id))) select.appendChild(new Option(`Modèle ${id}`, String(id)));
      select.value = String(id);
    }

    // Page ouverte sur NOTIFY avec le faux publipostage+ doté d'un sélecteur de modèles ; lecture du modèle accélérée.
    async function openWithTemplates(rows, fn, table = 'Projets') {
      await withPage(`${fakeWidget()}?templates=1`, async () => {
        window.PageRedaction.templateTickMs = 40;
        if (rows) installTemplates(rows);
        await clickRedact('NOTIFY');
        await window.PageRedaction.bridge.whenReady(8000);
        await fn();
      }, table);
    }

    const groupsOf = () => Array.from(panel().querySelectorAll('.redaction-vars-group')).map(group =>
      `${group.querySelector('h5').textContent} => ${Array.from(group.querySelectorAll('li')).map(li => li.textContent).join(', ')}`);

    it('le modèle affiché est analysé : la pastille compte les variables que la modale ne modifie pas, le panneau les liste par table', async function () {
      const content = para(badge('Projets', 'Acronyme'), badge('Projets', 'next_step'), badge('Projets', 'Date_debut_Projet'), badge('Annuaire', 'Email'));
      await openWithTemplates([{ id: 1, Nom: 'Courrier de notification', Contenu: content }], async () => {
        assertTrue(pill().hidden, 'rien à signaler tant qu\'aucun modèle n\'est ouvert');
        selectTemplate(1);
        await waitFor(() => !pill().hidden, 'pastille affichée');
        assertEqual(byId('redaction-vars-count').textContent, '2');
        assertEqual(byId('redaction-vars-words').textContent, 'variables hors modale');
        assertIncludes(pill().title, 'ne permet pas de modifier');
        assertTrue(panel().hidden, 'le détail ne s\'ouvre pas tout seul');
        fireMouse(pill(), 'click');
        assertFalse(panel().hidden);
        assertEqual(pill().getAttribute('aria-expanded'), 'true');
        assertIncludes(byId('redaction-vars-title').textContent, 'Courrier de notification');
        assertDeepEqual(groupsOf(), ['Colonnes de Projets absentes de la modale => next_step', 'Table Annuaire (hors modale projet) => Email']);
        assertIncludes(panel().querySelector('.redaction-vars-summary').textContent, '2 variables du modèle sur 4 se modifient dans la modale');
        fireMouse(pill(), 'click');
        assertTrue(panel().hidden, 'un second clic referme le panneau');
        assertEqual(pill().getAttribute('aria-expanded'), 'false');
      });
    });

    it('document aux noms anglais de Publipostage+ (Publipostage_Templates : Name, Content, TemplateType) : le modèle est analysé de même', async function () {
      const content = para(badge('Projets', 'Acronyme'), badge('Projets', 'next_step'));
      await openWithTemplates(null, async () => {
        window.__mockSetTable('Publipostage_Templates', { id: [1], Name: ['Courrier'], Content: [content], HeaderFooter: [''], TemplateType: ['document'] });
        selectTemplate(1);
        await waitFor(() => !pill().hidden, 'pastille affichée');
        assertEqual(byId('redaction-vars-count').textContent, '1');
        openLog();
        assertIncludes(logText(), 'Modèle affiché : « Courrier » (#1)');
      });
    });

    it('le journal indique le modèle repéré et les colonnes hors modale (noms de tables et de colonnes seulement)', async function () {
      const content = para(badge('Projets', 'Acronyme'), badge('Projets', 'Lien_convention'), badge('Annuaire', 'Email'));
      await openWithTemplates([{ id: 7, Nom: 'Courrier', Contenu: content }], async () => {
        await waitFor(() => window.PageRedaction.vars.note === 'aucun modèle ouvert (nouveau modèle)', 'premier passage de la lecture');
        openLog();
        assertIncludes(logText(), 'Modèle affiché : aucun modèle ouvert (nouveau modèle)');
        selectTemplate(7);
        await waitFor(() => !pill().hidden, 'pastille affichée');
        assertIncludes(logText(), 'Modèle affiché : « Courrier » (#7) : 3 variables, 2 hors modale, 0 calculée');
        assertIncludes(logText(), '  - Projets : Lien_convention');
        assertIncludes(logText(), '  - Annuaire : Email');
      });
    });

    it('publipostage+ sans sélecteur de modèles (page pas chargée, version différente) : aucune pastille, aucune erreur, le journal le dit', async function () {
      await withPage(fakeWidget(), async () => { // sans ?templates=1 : pas de <select id="template-select">
        window.PageRedaction.templateTickMs = 40;
        await clickRedact('NOTIFY');
        await window.PageRedaction.bridge.whenReady(8000);
        await waitFor(() => window.PageRedaction.vars.note === 'en attente de la liste des modèles de publipostage+', 'sélecteur introuvable repéré');
        assertTrue(pill().hidden);
        openLog();
        assertIncludes(logText(), 'Modèle affiché : en attente de la liste des modèles de publipostage+');
        assertEqual(window.PageRedaction.vars.templateId, null);
      });
    });

    it('toutes les variables du modèle sont dans la modale : aucune pastille', async function () {
      await openWithTemplates([{ id: 1, Contenu: para(badge('Projets', 'Acronyme'), badge('Projets', 'Porteur_1'), badge('Projets', 'c2026_M10_Fonctionnement')) }], async () => {
        selectTemplate(1);
        await waitFor(analysed, 'modèle analysé');
        assertTrue(pill().hidden);
      });
    });

    it('changer de modèle dans publipostage+ met la pastille et le panneau ouvert à jour, sans évènement : la lecture est périodique', async function () {
      await openWithTemplates([
        { id: 1, Contenu: para(badge('Projets', 'Acronyme')) },
        { id: 2, Nom: 'Autre', Contenu: para(badge('Projets', 'Lien_convention')) },
        { id: 3, Nom: 'Troisième', Contenu: para(badge('Projets', 'next_step'), badge('Annuaire', 'Email')) }
      ], async () => {
        selectTemplate(1);
        await waitFor(analysed, 'modèle 1 analysé');
        assertTrue(pill().hidden);
        selectTemplate(2);
        await waitFor(() => !pill().hidden, 'pastille du modèle 2');
        assertEqual(byId('redaction-vars-count').textContent, '1');
        assertEqual(byId('redaction-vars-words').textContent, 'variable hors modale', 'singulier');
        fireMouse(pill(), 'click');
        assertDeepEqual(groupsOf(), ['Colonnes de Projets absentes de la modale => Lien_convention']);
        selectTemplate(3);
        await waitFor(() => byId('redaction-vars-count').textContent === '2', 'pastille du modèle 3');
        assertEqual(byId('redaction-vars-words').textContent, 'variables hors modale', 'pluriel');
        assertFalse(panel().hidden, 'le panneau reste ouvert');
        assertIncludes(byId('redaction-vars-title').textContent, 'Troisième');
        assertDeepEqual(groupsOf(), ['Colonnes de Projets absentes de la modale => next_step', 'Table Annuaire (hors modale projet) => Email']);
        selectTemplate(1);
        await waitFor(() => pill().hidden, 'pastille retirée');
        assertTrue(panel().hidden, 'plus rien à signaler : le panneau ouvert se ferme');
      });
    });

    it('une fois un modèle repéré, publipostage+ n\'est plus interrogé : le document n\'est relu qu\'au changement de modèle', async function () {
      await openWithTemplates([
        { id: 1, Contenu: para(badge('Projets', 'Lien_convention')) },
        { id: 2, Contenu: para(badge('Projets', 'Acronyme')) }
      ], async () => {
        const fetchTable = window.grist.docApi.fetchTable;
        let reads = 0;
        window.grist.docApi.fetchTable = name => { if (name === TEMPLATES) reads += 1; return fetchTable(name); };
        try {
          selectTemplate(1);
          await waitFor(() => !pill().hidden, 'pastille affichée');
          await wait(400); // une dizaine de passages de la lecture périodique
          assertEqual(reads, 1, 'une seule lecture de la table des modèles');
          selectTemplate(2);
          await waitFor(() => pill().hidden, 'pastille retirée (le modèle 2 n\'a rien à signaler)');
          await wait(250);
          assertEqual(reads, 2);
        } finally { window.grist.docApi.fetchTable = fetchTable; }
      });
    });

    it('un nouveau modèle (aucune valeur dans le sélecteur) : pas de pastille, le journal le dit', async function () {
      await openWithTemplates([{ id: 1, Contenu: para(badge('Projets', 'Lien_convention')) }], async () => {
        selectTemplate(1);
        await waitFor(() => !pill().hidden, 'pastille affichée');
        selectTemplate('');
        await waitFor(() => pill().hidden, 'pastille retirée');
        openLog();
        assertIncludes(logText(), 'Modèle affiché : aucun modèle ouvert (nouveau modèle)');
      });
    });

    it('les colonnes calculées par une formule sont à part, non comptées, et la pastille ne parle que de ce que la modale pourrait changer', async function () {
      const content = para(badge('Projets', 'Statut_Macro'), badge('Projets', 'Acronyme'), badge('Projets', 'next_step'), badge('Projets', 'Lien_convention'), badge('Projets', 'Note_interne'));
      await openWithTemplates([{ id: 1, Contenu: content }], async () => {
        window.__mockSetTable('_grist_Tables', { id: [1, 2], tableId: ['Projets', 'Notifications'], summarySourceTable: [0, 0] });
        // Statut_Macro : formule. Lien_convention : colonne vide (isFormula sans formule). Note_interne : formule déclenchée (isFormula faux, formule non vide) :
        // ces deux-là se modifient à la main, elles ne sont pas « calculées ».
        window.__mockSetTable('_grist_Tables_column', {
          id: [1, 2, 3, 4, 5, 6], parentId: [1, 1, 1, 1, 1, 2], colId: ['Statut_Macro', 'Acronyme', 'next_step', 'Lien_convention', 'Note_interne', 'Projet'],
          type: ['Text', 'Text', 'Text', 'Text', 'Text', 'Ref:Projets'], isFormula: [true, false, false, true, false, false], formula: ['$Statut', '', '', '', '$Acronyme', ''],
          displayCol: [0, 0, 0, 0, 0, 0], parentPos: [1, 2, 3, 4, 5, 1]
        });
        window.PageRedaction.reset(); // relit les métadonnées (formules)
        await clickRedact('NOTIFY');
        await window.PageRedaction.bridge.whenReady(8000);
        selectTemplate(1);
        await waitFor(() => !pill().hidden, 'pastille affichée');
        assertEqual(byId('redaction-vars-count').textContent, '3', 'Statut_Macro (calculée) n\'est pas comptée ; la colonne vide et la formule déclenchée le sont');
        fireMouse(pill(), 'click');
        assertDeepEqual(groupsOf(), ['Colonnes de Projets absentes de la modale => next_step, Lien_convention, Note_interne', 'Calculées par Grist, non modifiables => Statut_Macro']);
        assertTrue(panel().querySelector('.redaction-vars-group.is-muted') !== null, 'groupe des colonnes calculées estompé');
      });
    });

    it('avec la fiche Notifications présentée à publipostage+, une pastille sans table (modèle ancien) est rattachée à Notifications', async function () {
      const bare = '<span class="var-badge" contenteditable="false" data-column="Statut" data-key="Statut">#Statut</span>';
      await openWithTemplates([{ id: 1, Contenu: `<p>${bare} ${badge('Projets', 'Acronyme')}</p>` }], async () => {
        assertEqual(window.PageRedaction.linked.table, 'Notifications');
        selectTemplate(1);
        await waitFor(() => !pill().hidden, 'pastille affichée');
        fireMouse(pill(), 'click');
        assertDeepEqual(groupsOf(), ['Table Notifications (hors modale projet) => Statut']);
        assertIncludes(panel().querySelector('.redaction-vars-summary').textContent, '1 variable du modèle sur 2 se modifie dans la modale');
      }, 'Notifications');
    });

    it('un modèle macro n\'est pas analysé : pas de pastille, le journal le dit', async function () {
      await openWithTemplates([{ id: 1, Contenu: '{"slots":[]}', TypeModele: 'macro' }], async () => {
        selectTemplate(1);
        await waitFor(() => window.PageRedaction.vars.note === 'modèle macro : non analysé', 'macro repérée');
        assertTrue(pill().hidden);
        openLog();
        assertIncludes(logText(), 'Modèle affiché : modèle macro : non analysé');
      });
    });

    it('l\'en-tête et le pied de page du modèle comptent aussi', async function () {
      const headerFooter = JSON.stringify({ enabled: true, header: { default: para(badge('Structures', 'Acronyme')), first: '' }, footer: { default: '', first: '' } });
      await openWithTemplates([{ id: 1, Contenu: para(badge('Projets', 'Acronyme')), HeaderFooter: headerFooter }], async () => {
        selectTemplate(1);
        await waitFor(() => !pill().hidden, 'pastille affichée');
        fireMouse(pill(), 'click');
        assertDeepEqual(groupsOf(), ['Table Structures (hors modale projet) => Acronyme']);
      });
    });

    it('publipostage+ enregistre le modèle (écriture par le pont) : l\'analyse est relancée', async function () {
      await openWithTemplates([{ id: 1, Contenu: para(badge('Projets', 'Acronyme')) }], async () => {
        selectTemplate(1);
        await waitFor(analysed, 'modèle analysé');
        assertTrue(pill().hidden);
        const edited = para(badge('Projets', 'Acronyme'), badge('Projets', 'Lien_convention'));
        await window.PageRedaction.frame.contentWindow.grist.docApi.applyUserActions([['UpdateRecord', TEMPLATES, 1, { Contenu: edited }]]);
        await waitFor(() => !pill().hidden, 'pastille après l\'enregistrement du modèle');
        assertEqual(byId('redaction-vars-count').textContent, '1');
      });
    });

    it('un résultat d\'analyse devenu périmé (modèle changé entre-temps) est ignoré', async function () {
      await openWithTemplates([
        { id: 1, Contenu: para(badge('Projets', 'Lien_convention')) },
        { id: 2, Contenu: para(badge('Projets', 'Acronyme')) }
      ], async () => {
        const fetchTable = window.grist.docApi.fetchTable;
        let slow = true;
        window.grist.docApi.fetchTable = async name => {
          const data = await fetchTable(name);
          if (name === TEMPLATES && slow) { slow = false; await wait(300); } // la première lecture (modèle 1) arrive après la seconde
          return data;
        };
        try {
          selectTemplate(1);
          await waitFor(() => window.PageRedaction.vars.templateId === '1', 'modèle 1 repéré');
          selectTemplate(2);
          await waitFor(analysed, 'modèle 2 analysé');
          await wait(500);
          assertTrue(pill().hidden, 'le résultat du modèle 1, arrivé en retard, ne doit pas s\'afficher');
          assertEqual(window.PageRedaction.vars.templateId, '2');
        } finally { window.grist.docApi.fetchTable = fetchTable; }
      });
    });

    it('la table des modèles illisible (droits d\'accès) : aucune pastille, aucune exception, le journal le dit', async function () {
      await openWithTemplates(null, async () => {
        selectTemplate(1); // la table Publipostage_Modeles n'existe pas dans ce document
        await waitFor(() => String(window.PageRedaction.vars.note).startsWith('lecture impossible'), 'lecture refusée repérée');
        assertTrue(pill().hidden);
        openLog();
        assertIncludes(logText(), 'Modèle affiché : lecture impossible');
      });
    });

    it('un modèle absent de la table : aucune pastille, le journal le dit', async function () {
      await openWithTemplates([{ id: 1, Contenu: para(badge('Projets', 'Lien_convention')) }], async () => {
        selectTemplate(99);
        await waitFor(() => String(window.PageRedaction.vars.note).includes('introuvable'), 'modèle introuvable repéré');
        assertTrue(pill().hidden);
        openLog();
        assertIncludes(logText(), 'Modèle affiché : modèle #99 introuvable dans Publipostage_Modeles');
      });
    });

    it('page imbriquée d\'une autre origine (contenu inaccessible) : aucune pastille, aucune erreur, le journal le dit', async function () {
      await openWithTemplates([{ id: 1, Contenu: para(badge('Projets', 'Lien_convention')) }], async () => {
        Object.defineProperty(window.PageRedaction.frame, 'contentDocument', { get() { throw new Error('SecurityError : origine différente'); } });
        await waitFor(() => String(window.PageRedaction.vars.note).startsWith('impossible'), 'autre origine repérée');
        assertTrue(pill().hidden);
        openLog();
        assertIncludes(logText(), 'Modèle affiché : impossible : page imbriquée d\'une autre origine');
      });
    });

    it('iframe retirée de la page (hors de la page Rédaction) : la lecture du modèle s\'arrête sans erreur', async function () {
      await openWithTemplates([{ id: 1, Contenu: para(badge('Projets', 'Lien_convention')) }], async () => {
        selectTemplate(1);
        await waitFor(() => !pill().hidden, 'pastille affichée');
        window.PageRedaction.frame.remove();
        await waitFor(() => window.PageRedaction.vars.note === 'arrêté : iframe retirée', 'iframe retirée repérée');
        assertEqual(window.PageRedaction.vars.timer, null, 'plus de lecture périodique');
      });
    });

    it('Échap ferme le panneau ; ouvrir le journal de diagnostic le ferme, et inversement : jamais deux panneaux superposés', async function () {
      await openWithTemplates([{ id: 1, Contenu: para(badge('Projets', 'Lien_convention')) }], async () => {
        selectTemplate(1);
        await waitFor(() => !pill().hidden, 'pastille affichée');
        fireMouse(pill(), 'click');
        assertFalse(panel().hidden);
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        assertTrue(panel().hidden, 'Échap');
        fireMouse(pill(), 'click');
        openLog();
        assertTrue(panel().hidden, 'le journal remplace le panneau');
        assertFalse(byId('redaction-diag').hidden);
        fireMouse(pill(), 'click');
        assertFalse(panel().hidden);
        assertTrue(byId('redaction-diag').hidden, 'le panneau remplace le journal');
      });
    });

    it('page masquée (Retour) : le panneau se referme et la lecture du modèle est suspendue ; elle reprend dès que la page est de nouveau affichée', async function () {
      await openWithTemplates([
        { id: 1, Contenu: para(badge('Projets', 'Lien_convention')) },
        { id: 2, Contenu: para(badge('Projets', 'Lien_convention'), badge('Projets', 'next_step')) }
      ], async () => {
        selectTemplate(1);
        await waitFor(() => !pill().hidden, 'pastille affichée');
        fireMouse(pill(), 'click');
        assertFalse(panel().hidden);
        await window.PageRedaction.close();
        assertTrue(panel().hidden, 'Retour referme le panneau');
        assertEqual(pill().getAttribute('aria-expanded'), 'false');
        selectTemplate(2);
        await wait(250);
        assertEqual(window.PageRedaction.vars.templateId, '1', 'rien n\'est lu tant que la page est masquée');
        assertEqual(byId('redaction-vars-count').textContent, '1');
        await clickRedact('NOTIFY');
        await waitFor(() => window.PageRedaction.vars.templateId === '2' && byId('redaction-vars-count').textContent === '2', 'modèle 2 repéré à l\'affichage');
      });
    });

    it('« Recharger » repart de zéro : plus de pastille ni de modèle mémorisé', async function () {
      await openWithTemplates([{ id: 1, Contenu: para(badge('Projets', 'Lien_convention')) }], async () => {
        selectTemplate(1);
        await waitFor(() => !pill().hidden, 'pastille affichée');
        fireMouse(byId('redaction-reload'), 'click');
        assertTrue(pill().hidden, 'pastille retirée tout de suite');
        assertEqual(window.PageRedaction.vars.templateId, null);
        await window.PageRedaction.opening;
        await waitFor(() => window.PageRedaction.vars.templateId === '', 'nouvelle page : aucun modèle ouvert');
        assertTrue(pill().hidden);
      });
    });

    it('changer la table présentée recharge publipostage+ : le modèle de la nouvelle page est relu, pas celui de l\'ancienne', async function () {
      await openWithTemplates([{ id: 1, Contenu: para(badge('Projets', 'Lien_convention')) }], async () => {
        selectTemplate(1);
        await waitFor(() => !pill().hidden, 'pastille affichée');
        const select = byId('redaction-table');
        assertFalse(select.hidden);
        select.value = 'Notifications';
        fire(select, 'change');
        await window.PageRedaction.opening;
        assertTrue(pill().hidden, 'nouvelle page, pas encore de modèle');
        assertEqual(window.PageRedaction.vars.templateId, null);
        await waitFor(() => window.PageRedaction.vars.templateId === '', 'nouvelle page lue');
      });
    });
  });

  describe('Rédaction — mise en page réelle de la rangée du haut', function () {
    // La vraie page (index.html et ses feuilles de style) dans une iframe hors écran, mesurée pour de bon : seuls les scripts et la police
    // distante sont retirés (la suite n'a pas besoin d'Internet, et la police de repli rend la mesure reproductible d'une machine à l'autre).
    async function realPage() {
      const text = async url => (await fetch(url, { cache: 'no-store' })).text();
      const html = await text('../index.html');
      const hrefs = Array.from(new DOMParser().parseFromString(html, 'text/html').querySelectorAll('link[rel="stylesheet"]')).map(link => link.getAttribute('href'));
      const sheets = await Promise.all(hrefs.map(href => text(`../${href}`)));
      const styles = sheets.map(css => `<style>${css.replace(/@import[^;]*;/g, '')}</style>`).join('');
      const page = html.replace(/<script\b[\s\S]*?<\/script>/g, '').replace(/<link\b[^>]*rel="stylesheet"[^>]*>/g, '')
        .replace('</head>', `${styles}</head>`).replace('class="view hidden redaction-view"', 'class="view redaction-view"');
      const frame = document.createElement('iframe');
      frame.style.cssText = 'position:fixed;top:0;left:-20000px;height:700px;border:0';
      frame.srcdoc = page;
      document.body.appendChild(frame);
      await new Promise(resolve => frame.addEventListener('load', resolve, { once: true }));
      return frame;
    }

    // La rangée telle qu'elle est quand la personne travaille : acronyme, table choisie, puce d'état, et (ou non) la pastille des variables.
    function fillBar(doc, { pill, chipClass, chipText }) {
      doc.getElementById('redaction-project').textContent = 'NOTIFY';
      const select = doc.getElementById('redaction-table');
      select.innerHTML = '<option>Notifications</option>';
      select.hidden = false;
      const chip = doc.getElementById('redaction-status');
      chip.className = `redaction-status ${chipClass}`;
      doc.getElementById('redaction-status-text').textContent = chipText;
      const vars = doc.getElementById('redaction-vars');
      vars.hidden = !pill;
      doc.getElementById('redaction-vars-count').textContent = '5';
      doc.getElementById('redaction-vars-words').textContent = 'variables hors modale';
    }

    // Une seule rangée de 36 px, rien qui dépasse à droite, et l'acronyme du projet entier à l'écran.
    function checkBar(frame, width, label) {
      frame.style.width = `${width}px`;
      const doc = frame.contentDocument;
      const bar = doc.querySelector('.redaction-bar');
      const box = bar.getBoundingClientRect();
      assertTrue(box.width > 0 && box.height <= 40, `${label} à ${width} px : une seule rangée (hauteur ${box.height})`);
      assertTrue(bar.scrollWidth <= bar.clientWidth + 1, `${label} à ${width} px : la rangée déborde (${bar.scrollWidth} > ${bar.clientWidth})`);
      Array.from(bar.children).filter(el => !el.hidden && el.getBoundingClientRect().width > 0).forEach(el => {
        assertTrue(el.getBoundingClientRect().right <= box.right + 1, `${label} à ${width} px : #${el.id || el.className} dépasse de la rangée`);
      });
      const acronym = doc.getElementById('redaction-project');
      const crumb = doc.querySelector('.redaction-crumb').getBoundingClientRect();
      assertTrue(acronym.scrollWidth <= acronym.clientWidth + 1 && acronym.getBoundingClientRect().right <= crumb.right + 1,
        `${label} à ${width} px : l'acronyme du projet est tronqué (${acronym.scrollWidth} > ${acronym.clientWidth})`);
    }

    it('connectée, avec la pastille des variables : de 560 à 1600 px, une seule rangée et l\'acronyme du projet toujours entier', async function () {
      const frame = await realPage();
      try {
        fillBar(frame.contentDocument, { pill: true, chipClass: 'is-ready', chipText: 'publipostage+ connecté' });
        [560, 640, 700, 760, 820, 880, 899, 900, 901, 960, 1000, 1100, 1101, 1280, 1600].forEach(width => checkBar(frame, width, 'avec pastille'));
      } finally { frame.remove(); }
    });

    it('en attente de publipostage+ (puce avec son texte), sans pastille : de 700 à 1600 px, une seule rangée et l\'acronyme entier', async function () {
      const frame = await realPage();
      try {
        fillBar(frame.contentDocument, { pill: false, chipClass: 'is-waiting', chipText: 'Connexion à publipostage+…' });
        [700, 760, 820, 899, 901, 1000, 1280, 1600].forEach(width => checkBar(frame, width, 'en attente'));
      } finally { frame.remove(); }
    });

    it('étroit, la puce connectée n\'est plus que son point (le texte reste en infobulle) ; en erreur elle garde son texte', async function () {
      const frame = await realPage();
      try {
        const doc = frame.contentDocument;
        const textOf = () => doc.getElementById('redaction-status-text').getBoundingClientRect().width;
        fillBar(doc, { pill: true, chipClass: 'is-ready', chipText: 'publipostage+ connecté' });
        frame.style.width = '1280px';
        assertTrue(textOf() > 0, 'large : le texte de la puce est affiché');
        frame.style.width = '800px';
        assertEqual(textOf(), 0, 'étroit : connectée, la puce se réduit à son point');
        fillBar(doc, { pill: true, chipClass: 'is-error', chipText: 'publipostage+ ne répond pas' });
        assertTrue(textOf() > 0, 'étroit mais en erreur : le texte reste affiché');
      } finally { frame.remove(); }
    });

    it('la pastille garde son nombre quand la rangée est étroite, ses mots seulement au-dessus de 1100 px', async function () {
      const frame = await realPage();
      try {
        const doc = frame.contentDocument;
        fillBar(doc, { pill: true, chipClass: 'is-ready', chipText: 'publipostage+ connecté' });
        const words = () => doc.getElementById('redaction-vars-words').getBoundingClientRect().width;
        frame.style.width = '1280px';
        assertTrue(words() > 0, 'large : « variables hors modale »');
        frame.style.width = '1000px';
        assertEqual(words(), 0, 'étroit : le nombre seul');
        assertTrue(doc.getElementById('redaction-vars-count').getBoundingClientRect().width > 0, 'le nombre reste');
      } finally { frame.remove(); }
    });
  });

  describe('Rédaction — URL du widget imbriqué', function () {
    it('par défaut : publipostage+ sur GitHub Pages, origine correspondante', function () {
      resetPage();
      const target = window.PageRedaction.resolveTarget();
      assertEqual(target.url, 'https://lombre33.github.io/publipostageGrist/');
      assertEqual(target.origin, 'https://lombre33.github.io');
    });

    it('?publipostage= surcharge l\'URL ; access et readonly de Grist sont transmis', function () {
      try {
        history.replaceState(null, '', `?publipostage=${encodeURIComponent('https://lombre33.github.io/une-autre-version/pp/')}&access=full&readonly=false&autre=1`);
        const target = window.PageRedaction.resolveTarget();
        const url = new URL(target.url);
        assertEqual(url.origin + url.pathname, 'https://lombre33.github.io/une-autre-version/pp/');
        assertEqual(url.searchParams.get('access'), 'full');
        assertEqual(url.searchParams.get('readonly'), 'false');
        assertEqual(url.searchParams.has('autre'), false, 'seuls access et readonly sont transmis');
        assertEqual(target.origin, 'https://lombre33.github.io');
      } finally { resetPage(); }
    });

    it('une surcharge qui n\'est pas https (ou http vers localhost) ou dont l\'hôte n\'est pas autorisé est ignorée : javascript:, data:, http distant, https vers un autre site (audit M12)', function () {
      try {
        ['javascript:alert(1)', 'data:text/html,<p>x</p>', 'http://exemple.test/pp/', 'https://exemple.test/pp/', 'https://lombre33.github.io.exemple.test/pp/', 'https://autre.github.io/pp/', 'pas une url'].forEach(bad => {
          history.replaceState(null, '', `?publipostage=${encodeURIComponent(bad)}`);
          assertEqual(window.PageRedaction.resolveTarget().url, 'https://lombre33.github.io/publipostageGrist/', bad);
        });
        history.replaceState(null, '', `?publipostage=${encodeURIComponent('http://127.0.0.1:8532/tests/fake-publipostage.html')}`);
        assertEqual(window.PageRedaction.resolveTarget().origin, 'http://127.0.0.1:8532', 'http est accepté vers localhost (développement)');
      } finally { resetPage(); }
    });

    it('?bridgeOrigin=* : le pont n\'exige plus que la fenêtre de l\'iframe (Grist qui sandboxe les widgets), mais jamais pour un hôte hors de la liste', function () {
      try {
        history.replaceState(null, '', '?bridgeOrigin=*');
        assertEqual(window.PageRedaction.resolveTarget().origin, '*');
        history.replaceState(null, '', `?publipostage=${encodeURIComponent('https://exemple.test/pp/')}&bridgeOrigin=*`);
        const refused = window.PageRedaction.resolveTarget();
        assertEqual(refused.url, 'https://lombre33.github.io/publipostageGrist/', 'l\'adresse hors liste est ignorée');
        assertEqual(refused.origin, '*', '* ne s\'applique qu\'à l\'adresse officielle qui a pris sa place, jamais à l\'hôte refusé');
        history.replaceState(null, '', '?bridgeOrigin=oui');
        assertEqual(window.PageRedaction.resolveTarget().origin, 'https://lombre33.github.io', 'toute autre valeur est ignorée');
      } finally { resetPage(); }
    });
  });
  // « Modifier le modèle » de la vue Relecture & envoi des Instances : la page s'ouvre sur un modèle précis, en Édition, et « Retour » ramène à la vue d'origine.
  describe('Rédaction — ouverture d\'un modèle précis depuis une autre page (Instances)', function () {
    const editWidget = (query = '') => `${fakeWidget()}?templates=1&modeui=1&reading=1&models=7:Courrier,9:Autre${query}`;
    const fastPace = () => { window.PageRedaction.readModeTickMs = 15; window.PageRedaction.readModeGiveUpMs = 4000; };
    const FROM = { modelId: 9, from: 'view-instances', crumb: 'Instances · Relecture & envoi ·' };
    async function openEditing(opts) {
      byId('view-instances').classList.remove('hidden');
      byId('view-administratif').classList.add('hidden');
      await window.PageRedaction.open(10, opts || FROM);
    }

    it('ouvre le modèle demandé (liste de publipostage+ + évènement change) et le garde en Édition, sans forcer le mode Lecture', async function () {
      await withPage(editWidget('&modelsAfter=60&attachAfter=40&finalAfter=250'), async () => {
        fastPace();
        await openEditing();
        await waitFor(() => nested() && nested().opened && nested().opened.includes('9'), 'modèle 9 ouvert', 6000);
        await wait(400); // le switchMode final de démarrage est passé
        assertDeepEqual(nested().opened, ['9'], 'le bon modèle, une seule fois');
        assertEqual(nested().mode, 'edit', 'Édition : le mode Lecture par défaut n\'est pas forcé');
        assertFalse(nested().modeSwitches.includes('read'), 'aucun clic sur « Mode lecture »');
        assertEqual(byId('redaction-project').textContent, 'INNOVX');
        assertEqual(document.querySelector('#view-redaction .redaction-crumb-path').textContent, 'Instances · Relecture & envoi ·');
        assertFalse(byId('view-redaction').classList.contains('hidden'));
        assertTrue(byId('view-instances').classList.contains('hidden'));
      });
    });

    it('si publipostage+ était resté en Lecture, le bouton « Mode édition » est recliqué ; une fois le modèle ouvert en Édition, plus rien n\'est touché', async function () {
      await withPage(editWidget('&attachAfter=40&finalAfter=100'), async () => {
        fastPace();
        await openEditing();
        await waitFor(() => nested() && nested().opened && nested().opened.includes('9') && nested().modeSwitches.includes('edit'), 'modèle ouvert', 6000);
        await wait(300);
        window.PageRedaction.frame.contentDocument.getElementById('btn-mode-read').click(); // passé en Lecture (par script, pas par une action de la personne)
        assertEqual(nested().mode, 'read');
        await openEditing(); // même iframe : le modèle est déjà ouvert, seul le mode est à rétablir
        await waitFor(() => nested().mode === 'edit', 'Édition rétablie', 4000);
        assertDeepEqual(nested().opened, ['9'], 'le modèle n\'est pas rouvert');
        const switches = nested().modeSwitches.length;
        await wait(300);
        assertEqual(nested().modeSwitches.length, switches, 'plus aucun clic une fois l\'Édition tenue');
      });
    });

    it('« Retour » ramène à la vue d\'origine (pas à Administratif), relit les modèles d\'Instances et recrée l\'iframe : la prochaine ouverture depuis Administratif repart en Lecture', async function () {
      await withPage(editWidget('&attachAfter=40&finalAfter=100'), async () => {
        fastPace();
        await openEditing();
        await waitFor(() => nested() && nested().opened && nested().opened.includes('9'), 'modèle ouvert', 6000);
        const calls = [], realClear = window.VisaMail.clearCache, realRender = window.renderInstances;
        window.VisaMail.clearCache = () => { calls.push('clearCache'); };
        window.renderInstances = () => { calls.push('renderInstances'); };
        try {
          await window.PageRedaction.close();
        } finally { window.VisaMail.clearCache = realClear; window.renderInstances = realRender; }
        assertFalse(byId('view-instances').classList.contains('hidden'), 'retour à Instances');
        assertTrue(byId('view-redaction').classList.contains('hidden'));
        assertTrue(byId('view-administratif').classList.contains('hidden'), 'pas Administratif');
        assertDeepEqual(calls, ['clearCache', 'renderInstances'], 'le modèle a pu changer : la relecture relit Publipostage+');
        assertEqual(window.PageRedaction.frame, null, 'iframe retirée');
        // Ouverture ordinaire ensuite (depuis Administratif) : crumb par défaut, Lecture par défaut.
        byId('view-administratif').classList.remove('hidden');
        useWidget(editWidget('&attachAfter=40&finalAfter=100'));
        await clickRedact('NOTIFY');
        await waitFor(() => nested() && nested().mode === 'read' && nested().modeSwitches.includes('edit'), 'Lecture par défaut rétablie', 6000);
        assertEqual(document.querySelector('#view-redaction .redaction-crumb-path').textContent, 'Administratif · Notifications ·');
        assertDeepEqual(nested().opened, [], 'aucun modèle imposé à l\'ouverture ordinaire');
      });
    });

    it('un modèle absent de la liste : journalisé (diagnostic), la page reste utilisable', async function () {
      await withPage(editWidget('&attachAfter=40&finalAfter=100'), async () => {
        fastPace();
        window.PageRedaction.readModeGiveUpMs = 600;
        await openEditing({ modelId: 99, from: 'view-instances', crumb: 'Instances ·' });
        await wait(1200);
        fireMouse(byId('redaction-status'), 'click');
        assertIncludes(byId('redaction-log').textContent, 'Modèle demandé par une autre page : modèle #99 introuvable');
        assertDeepEqual(nested().opened || [], [], 'aucun autre modèle n\'est ouvert à la place');
      });
    });
  });
})();
