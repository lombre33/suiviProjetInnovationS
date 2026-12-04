/**
 * Non-regression suite : page « par instance » — un compte qui ne peut pas lire certaines tables propres à la page (Antoine, 04/12/2026 : les chargées de programme ne
 * pouvaient pas ouvrir la relecture des notifications, à cause des règles d'accès posées sur les tables Instance_*).
 *
 * Avant : la page s'ouvrait « tout ou rien ». La création des tables Instance_* / Export_VP (première ouverture) est tentée pour toute table qui n'est pas listée, donc pour une table
 * CACHÉE par une règle d'accès ; le refus de Grist faisait tomber toute la page (« Page Instances indisponible »), toutes les étapes comprises.
 * Désormais : un refus ne bloque que les étapes qui lisent la table concernée (L.stepTables), chacune dit laquelle manque et pourquoi ; les autres restent ouvertes.
 * Aucune règle d'accès n'est touchée : le widget ne fait que lire ce que Grist lui renvoie. Seules Instances et Suivi_Instance restent indispensables.
 *
 * Le compte restreint est simulé sur docApi (mêmes textes de refus que Grist) : tables cachées = lecture refusée + absentes de listTables ; AddTable refusé ('AddTable' actions need full access).
 */
(function () {
  'use strict';

  const L = window.InstancesLogic;
  const setup = opts => window.__instancesTestSetup(opts);
  const root = () => document.getElementById('instances-root');
  const q = sel => root().querySelector(sel);
  const qa = sel => Array.from(root().querySelectorAll(sel));
  const text = sel => (q(sel) ? q(sel).textContent.replace(/\s+/g, ' ').trim() : '');
  const attrs = a => Object.keys(a || {}).map(k => `[data-${k}="${a[k]}"]`).join('');
  function click(act, a) {
    const el = q(`[data-act="${act}"]` + attrs(a));
    if (!el) throw new Error(`Bouton introuvable : ${act} ${JSON.stringify(a || {})}`);
    fireMouse(el, 'click');
  }
  const READ_DENIED = 'Blocked by table read access rules';
  const ADD_TABLE_DENIED = '[Sandbox] Blocked by access rules: \'AddTable\' actions need full access';
  const STRUCTURE_DENIED = 'Blocked by table structure access rules';

  // Le compte des chargées de programme : `hidden` = tables qu'il ne peut pas lire (cachées : ni lues ni listées), la création de table est refusée ;
  // `noStructure` : aucune colonne ne peut non plus être ajoutée (Instances, Suivi_Instance, Preferences_Widget comprises).
  async function asAccount(opts, run) {
    const docApi = window.grist.docApi, hidden = opts.hidden || [];
    const fetchOriginal = docApi.fetchTable, listOriginal = docApi.listTables, writeOriginal = docApi.applyUserActions;
    docApi.fetchTable = function (name, ...rest) { return hidden.indexOf(name) >= 0 ? Promise.reject(new Error(READ_DENIED)) : fetchOriginal.call(docApi, name, ...rest); };
    docApi.listTables = async function (...rest) { return (await listOriginal.call(docApi, ...rest)).filter(name => hidden.indexOf(name) < 0); };
    docApi.applyUserActions = function (actions, ...rest) {
      if (actions.some(a => a[0] === 'AddTable')) return Promise.reject(new Error(ADD_TABLE_DENIED));
      if (actions.some(a => (a[0] === 'AddColumn' || a[0] === 'ModifyColumn') && (opts.noStructure || hidden.indexOf(a[1]) >= 0))) return Promise.reject(new Error(STRUCTURE_DENIED));
      return writeOriginal.call(docApi, actions, ...rest);
    };
    window.CoreAccess.instrument(docApi); // comme au démarrage du widget : les refus sont annotés (table, action) pour l'explication
    try { return await run(); } finally { docApi.fetchTable = fetchOriginal; docApi.listTables = listOriginal; docApi.applyUserActions = writeOriginal; }
  }

  // Séance n°14 : 3 points, projets INNOVX (10, à signer), NOTIFY (11, transmise), CONVENTIX (12, signée). Aucun modèle de mail choisi : la relecture n'a rien à lire chez Publipostage+.
  const reviewData = {
    tables: tables => {
      tables.Projets.find(p => p.id === 12).Notifications_Signees = ['L', 501];
      tables.Notifications.find(n => n.Projet === 11).notifications_Statut = '7) Transmise au porteur';
    }
  };
  // La page Instances est masquée dans la page de test : on l'affiche le temps d'un test, et la lecture en arrière-plan / par iframe est coupée.
  async function open(extra) {
    const host = document.getElementById('app-dom'), view = document.getElementById('view-instances');
    window.InstancesPage._setReader(false); window.InstancesPage._setWarm(false);
    host.style.cssText = 'display:block;position:absolute;left:0;top:0;width:2000px';
    view.classList.remove('hidden');
    await setup(Object.assign({}, reviewData, extra || {}));
  }
  function done() {
    window.InstancesPage._setWarm(true); window.InstancesPage._setReader(true);
    document.getElementById('view-instances').classList.add('hidden');
    document.getElementById('app-dom').removeAttribute('style');
  }
  const openReview = async () => { click('step', { v: 'notifs' }); click('notif-vue', { v: 'relecture' }); };

  // -------------------------------------------------------------------------------------------------
  describe('Instances — compte sans droit sur certaines tables de la page', function () {
    it('règle pure : les tables lues par chaque étape ; la relecture des notifications ne lit que les points (le suivi lit aussi Export_VP)', function () {
      assertDeepEqual(L.stepTables('crmail'), [], 'l\'envoi du CR ne lit que Suivi_Instance');
      assertDeepEqual(L.stepTables('cr'), ['Instance_Relectures']);
      assertDeepEqual(L.stepTables('cellule'), ['Instance_Points']);
      assertDeepEqual(L.stepTables('notifs', 'suivi'), ['Instance_Points', 'Export_VP']);
      assertDeepEqual(L.stepTables('notifs', 'relecture'), ['Instance_Points'], 'la relecture ne lit pas Export_VP');
      assertTrue(L.stepTables('odj').indexOf('Instance_Invites') >= 0 && L.stepTables('invites').indexOf('Instance_Invites') >= 0, 'ODJ (conflits) et Invités lisent les invités');
      const copy = L.stepTables('odj'); copy.push('X');
      assertFalse(L.stepTables('odj').indexOf('X') >= 0, 'la liste rendue est une copie');
    });

    it('ensureSchema : un refus de création ne lève plus, il est rendu (table, étape, erreur) ; compte avec tous les droits : aucune anomalie', async function () {
      window.InstancesPage._reset();
      await window.CoreGrist.loadAllTables();
      const D = window.InstancesData;
      // Tables absentes du document et création refusée : rendu en anomalies, la page peut s'ouvrir.
      await asAccount({ hidden: ['Instance_Invites', 'Export_VP'] }, async () => {
        window.__mockSetTable('Instances', { id: [1], Instances: ['CTO Innovation'] });
        window.__mockSetTable('Suivi_Instance', { id: [1], Instance: [1], Nom: ['CTO#1'] });
        const result = await D.ensureSchema();
        const tables = result.issues.filter(item => item.step === 'table').map(item => item.table);
        assertTrue(tables.indexOf('Instance_Invites') >= 0 && tables.indexOf('Export_VP') >= 0, 'les deux tables cachées sont rendues : ' + tables.join(', '));
        assertTrue(result.issues.every(item => item.err instanceof Error), 'chaque anomalie porte l\'erreur de Grist');
      });
      // Compte complet : rien à signaler (et les tables manquantes sont créées comme avant).
      window.InstancesPage._reset();
      await window.CoreGrist.loadAllTables();
      const full = await D.ensureSchema();
      assertEqual(full.issues.length, 0, 'aucune anomalie : ' + full.issues.map(i => i.table + ' ' + i.err.message).join(' | '));
    });

    it('invités, relectures, validations et Export_VP illisibles : la page s\'ouvre, la relecture des notifications fonctionne (3 projets, états à signer / transmise / signée)', async function () {
      try {
        await asAccount({ hidden: ['Instance_Invites', 'Instance_Relectures', 'Instance_Validations', 'Export_VP'] }, async () => {
          await open();
          assertTrue(window.InstancesPage.state.loaded, 'la page est chargée');
          assertEqual(qa('.in-loading').length, 0, 'aucun écran « Page Instances indisponible »');
          assertDeepEqual(Object.keys(window.InstancesPage.state.access).sort(), ['Export_VP', 'Instance_Invites', 'Instance_Relectures', 'Instance_Validations'], 'tables signalées illisibles');
          await openReview();
          assertEqual(qa('.in-rrow').length, 3, 'les trois projets de la séance sont listés');
          assertEqual(qa('.in-rrow').map(r => r.querySelector('.in-rpick strong').textContent).sort().join(','), 'CONVENTIX,INNOVX,NOTIFY');
          assertFalse(text('.in-panel').includes('ne peut pas lire'), 'aucun message d\'accès sur la relecture : elle ne lit que les points');
          assertEqual(qa('.in-rrow').find(r => r.textContent.includes('INNOVX')).querySelector('.in-nst').textContent, 'À signer');
        });
      } finally { done(); }
    });

    it('chaque étape dit ce qui lui manque, et seulement elle : ODJ (invités), Invités, Compte rendu (relectures) ; Cellule op et Envoi du CR restent ouvertes', async function () {
      try {
        await asAccount({ hidden: ['Instance_Invites', 'Instance_Relectures', 'Instance_Validations', 'Export_VP'] }, async () => {
          await open();
          click('step', { v: 'odj' });
          assertIncludes(text('.in-panel .in-vempty'), 'Cette étape lit une table que votre compte ne peut pas lire', 'ODJ');
          assertIncludes(text('.in-panel .in-vempty'), 'Instance_Invites', 'la table est nommée');
          assertIncludes(text('.in-panel .in-vempty'), 'n\'a pas le droit de lire', 'la raison est dite');
          assertEqual(qa('.in-pt').length, 0, 'aucun point montré comme si l\'ordre du jour était vide');
          click('step', { v: 'invites' });
          assertIncludes(text('.in-panel .in-vempty'), 'Instance_Invites', 'Invités');
          click('step', { v: 'cr' });
          assertIncludes(text('.in-panel .in-vempty'), 'Instance_Relectures', 'Compte rendu');
          click('step', { v: 'cellule' });
          assertEqual(qa('.in-panel .in-vempty').length, 0, 'Cellule op : seulement les points, lisibles');
          assertEqual(qa('.in-coc[data-copt]').length > 0, true, 'les lignes de la cellule op sont là');
          click('step', { v: 'crmail' });
          assertEqual(qa('.in-panel .in-vempty').length, 0, 'Envoi du CR : aucune table de la page');
          assertTrue(!!q('.in-panel .in-card'), 'la date d\'envoi reste saisissable');
        });
      } finally { done(); }
    });

    it('vue d\'ensemble : une ligne nomme les tables illisibles et les étapes concernées ; compte complet : aucune ligne ni message', async function () {
      try {
        await asAccount({ hidden: ['Instance_Invites', 'Export_VP'] }, async () => {
          await open();
          const bar = text('.in-accbar');
          assertIncludes(bar, '2 tables illisibles', 'décompte');
          assertIncludes(bar, 'Instance_Invites', 'table nommée');
          assertIncludes(bar, 'Export_VP', 'table nommée');
          assertIncludes(bar, 'étapes concernées', 'étapes citées');
          assertIncludes(bar, 'Invités', 'étape Invités citée');
          assertIncludes(bar, 'Notifications', 'étape Notifications citée (suivi : Export_VP)');
          assertEqual(qa('.in-accbar details').length > 0, true, 'le détail du diagnostic d\'accès est repliable');
          assertTrue(!!q('.access-explain'), 'les classes du diagnostic d\'accès gardent leur nom (css/access.css) : pas de préfixe in-');
        });
        done();
        await open(); // compte complet
        assertEqual(qa('.in-accbar').length, 0, 'aucune ligne d\'avertissement');
        assertEqual(qa('.in-vempty').length, 0, 'aucun message d\'accès');
        assertDeepEqual(Object.keys(window.InstancesPage.state.access), [], 'aucune table signalée');
        click('step', { v: 'odj' });
        assertEqual(qa('.in-pt').length, 3, 'l\'ordre du jour s\'affiche comme avant');
      } finally { done(); }
    });

    it('Export_VP illisible : le suivi des notifications le dit, la relecture reste ouverte ; l\'inverse n\'existe pas (les points sont indispensables aux deux)', async function () {
      try {
        await asAccount({ hidden: ['Export_VP'] }, async () => {
          await open();
          click('step', { v: 'notifs' });
          click('notif-vue', { v: 'suivi' });
          assertIncludes(text('.in-panel .in-vempty'), 'Export_VP', 'suivi : la table manquante');
          assertEqual(qa('.in-rrow').length, 0);
          click('notif-vue', { v: 'relecture' });
          assertFalse(text('.in-panel').includes('ne peut pas lire'), 'relecture : aucun message d\'accès');
          assertEqual(qa('.in-rrow').length, 3, 'relecture : les projets sont là');
        });
      } finally { done(); }
    });

    it('Instance_Points illisible : la relecture le dit (jamais « Aucun projet relié » comme si la séance n\'en avait pas), l\'ODJ aussi ; Envoi du CR reste ouvert', async function () {
      try {
        await asAccount({ hidden: ['Instance_Points'] }, async () => {
          await open();
          await openReview();
          const message = text('.in-panel .in-vempty');
          assertIncludes(message, 'Instance_Points', 'la table est nommée');
          assertFalse(message.includes('Aucun projet relié'), 'pas de faux « aucun projet » : ' + message);
          assertEqual(qa('.in-rrow').length, 0);
          click('step', { v: 'odj' });
          assertIncludes(text('.in-panel .in-vempty'), 'Instance_Points', 'ODJ');
          click('step', { v: 'crmail' });
          assertEqual(qa('.in-panel .in-vempty').length, 0);
        });
      } finally { done(); }
    });

    it('Instance_Validations illisible : « Valider l\'étape » est grisé AVEC la raison (jamais un bouton grisé sans explication), le reste de l\'étape fonctionne', async function () {
      try {
        await asAccount({ hidden: ['Instance_Validations'] }, async () => {
          await open();
          assertIncludes(text('.in-accbar'), 'validations d\'étapes', 'la vue d\'ensemble prévient que les étapes paraissent non validées');
          click('step', { v: 'cellule' });
          const button = q('[data-act="validate"]');
          assertTrue(!!button, 'bouton Valider présent');
          assertTrue(button.disabled, 'grisé');
          assertIncludes(button.getAttribute('title'), 'Instance_Validations', 'la raison est dans l\'infobulle');
          assertEqual(qa('.in-panel .in-vempty').length, 0, 'l\'étape elle-même n\'est pas bloquée');
        });
      } finally { done(); }
    });

    it('table jamais créée et création refusée : le message le dit (« n\'existe pas encore », « pas le droit de la créer »), pas un refus de lecture', async function () {
      try {
        await asAccount({ noStructure: true }, async () => {
          await open({ skip: ['Instance_Relectures'] }); // jamais créée dans ce document
          click('step', { v: 'cr' });
          const message = text('.in-panel .in-vempty');
          assertIncludes(message, 'Instance_Relectures');
          assertIncludes(message, 'n\'existe pas encore', 'table absente');
          assertIncludes(message, 'pas le droit de la créer', 'création refusée');
          assertFalse(message.includes('Demandez à un propriétaire'), 'ouvrir une table en lecture ne sert à rien : elle n\'existe pas');
        });
      } finally { done(); }
    });

    it('règle par colonne sur Instance_Points (seules Seance, Ordre, Duree_min et Projets sont envoyées) : la relecture liste quand même les trois projets, avec leur heure de passage', async function () {
      try {
        await asAccount({ hidden: ['Instance_Invites', 'Instance_Relectures', 'Instance_Validations', 'Export_VP'] }, async () => {
          await open({ rows: d => { d.Instance_Points = d.Instance_Points.map(r => ({ id: r.id, Seance: r.Seance, Ordre: r.Ordre, Duree_min: r.Duree_min, Projets: r.Projets })); } });
          await openReview();
          assertEqual(qa('.in-rrow').map(r => r.querySelector('.in-rpick strong').textContent).sort().join(','), 'CONVENTIX,INNOVX,NOTIFY');
          assertIncludes(qa('.in-rrow').find(r => r.textContent.includes('INNOVX')).querySelector('.in-psub').textContent, '09:40', 'heure de passage du point INNOVX');
          assertFalse(text('.in-panel').includes('ne peut pas lire'), 'aucun message d\'accès');
        });
      } finally { done(); }
    });

    it('colonnes de Instances / Suivi_Instance impossibles à ajouter (compte sans droit de structure) : la page s\'ouvre quand même', async function () {
      try {
        await asAccount({ hidden: [], noStructure: true }, async () => {
          await open();
          assertTrue(window.InstancesPage.state.loaded, 'page chargée');
          assertEqual(qa('.in-loading').length, 0);
          await openReview();
          assertEqual(qa('.in-rrow').length, 3);
        });
      } finally { done(); }
    });

    it('Instances ou Suivi_Instance illisible : seul cas où la page entière ne s\'ouvre pas (ni instance ni séance à montrer), avec l\'explication de Grist', async function () {
      for (const name of ['Instances', 'Suivi_Instance']) {
        try {
          await asAccount({ hidden: [name] }, async () => {
            await open();
            assertFalse(window.InstancesPage.state.loaded, name + ' : page non chargée');
            const message = text('.in-loading');
            assertIncludes(message, 'Page Instances indisponible', name);
            assertIncludes(message, name, 'la table est nommée');
            assertTrue(!!q('.access-explain'), 'l\'explication du diagnostic d\'accès est mise en forme (classes non préfixées)');
          });
        } finally { done(); }
      }
    });

    it('diagnostic d\'accès (Alt+Maj+D) : la table illisible est listée avec son effet sur la page Instances ; une colonne cachée sur Instance_Points est signalée', async function () {
      try {
        await asAccount({ hidden: ['Instance_Invites'] }, async () => {
          await open();
          const problem = window.CoreAccess.problems().find(p => p.scope === 'table' && p.table === 'Instance_Invites');
          assertTrue(!!problem, 'problème « table » listé');
          assertEqual(problem.level, 'denied');
          assertTrue(problem.pages.indexOf('Instances') >= 0, 'écran Instances nommé');
          assertIncludes(problem.effect.join(' '), 'invités de la séance');
        });
        // Règle par colonne : Grist n'envoie pas Instance_Points.Projets → la relecture serait vide, le diagnostic le dit.
        done();
        await open({ rows: d => { d.Instance_Points.forEach(r => { delete r.Projets; }); } });
        window.CoreAccess.flush();
        const columns = window.CoreAccess.problems().find(p => p.scope === 'columns' && p.table === 'Instance_Points');
        assertTrue(!!columns && columns.columns.indexOf('Projets') >= 0, 'colonne Projets signalée absente');
        assertIncludes(columns.effect.join(' '), 'relecture des notifications');
      } finally { done(); }
    });
  });
})();
