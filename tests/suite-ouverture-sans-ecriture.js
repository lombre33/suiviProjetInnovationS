/**
 * Non-regression suite : OUVRIR le widget n'écrit rien d'inutile dans le document, et ne relit pas dix fois la même table — audit approfondi du 15/12/2026
 * (M1 « ouvrir le widget écrit dans le document », M3 « démarrage lourd »), lot 5, 17/12/2026.
 *
 * Ce que l'audit avait mesuré sur le jeu de test : 17 écritures au démarrage (31 `UpdateRecord Projets {Jalon_installation_fonds}` pour reprendre l'ancienne colonne
 * d'Installation, deux créations puis une suppression de ligne de préférences), une écriture `Preferences_Widget.Page_courante` à chaque changement de page, et
 * 54 lectures de tables dont Preferences_Widget 18 fois, _grist_Tables 7 fois, _grist_Tables_column 7 fois. Chaque écriture entre dans l'historique du document au nom
 * de la personne qui OUVRE ; chaque lecture inutile pèse sur Grist et sur le réseau.
 *
 * Règles (générales : elles valent pour toute page ajoutée) :
 *  - ouvrir le widget n'écrit aucune donnée de Projets ni d'aucune autre table de données ; la seule ligne qui se crée est celle de préférences de la personne, UNE fois
 *    (CoreUtils.ensurePrefsRow : une création en cours est attendue, jamais doublée) ;
 *  - aucune page n'a sa propre création de la ligne de préférences (balayage du code : un seul `AddRecord` de Preferences_Widget hors sonde d'identité) ;
 *  - une seconde ouverture, sur un document déjà initialisé, n'écrit RIEN ;
 *  - la fenêtre de démarrage ne demande qu'une fois à Grist chacune des tables de préférences et de schéma, quel que soit l'appel (getTable partagé ou docApi direct),
 *    et une écriture vide cette mémoire (jamais de lecture périmée après une écriture).
 */
(function () {
  'use strict';

  const app = () => window.SuiviApp;
  const byId = id => document.getElementById(id);
  const DATA_WRITES = ['AddRecord', 'UpdateRecord', 'RemoveRecord', 'BulkAddRecord', 'BulkUpdateRecord', 'BulkRemoveRecord'];
  const STRUCTURE_WRITES = ['AddColumn', 'ModifyColumn', 'AddTable', 'RenameColumn', 'RemoveColumn', 'SetDisplayFormula'];
  const PREFS = 'Preferences_Widget';
  const callsSince = from => window.__TEST_CALLS__.slice(from);
  const text = call => `${call.type} ${call.table || ''}${call.fields ? ' {' + Object.keys(call.fields).join(',') + '}' : ''}`;
  const countBy = (list, key) => list.reduce((acc, item) => { acc[key(item)] = (acc[key(item)] || 0) + 1; return acc; }, {});

  function prepare() {
    const dom = byId('app-dom');
    const views = Array.from(document.querySelectorAll('.view'));
    const saved = views.map(view => view.className);
    let projects = byId('view-projects');
    const created = !projects;
    if (created) { projects = document.createElement('main'); projects.id = 'view-projects'; projects.className = 'view'; dom.insertBefore(projects, dom.firstChild); }
    const activeBefore = Array.from(document.querySelectorAll('.nav-btn')).map(btn => btn.classList.contains('active'));
    const original = window.requestIdleCallback;
    window.requestIdleCallback = function () { return 1; };
    app().staleViews.clear(); app().cancelIdleRenders();
    return () => {
      app().cancelIdleRenders();
      if (original) window.requestIdleCallback = original; else delete window.requestIdleCallback;
      if (created) projects.remove();
      views.forEach((view, i) => { view.className = saved[i]; });
      document.querySelectorAll('.nav-btn').forEach((btn, i) => btn.classList.toggle('active', activeBefore[i]));
    };
  }
  // Un rechargement : l'appli n'a plus rien en mémoire, Grist et le navigateur (localStorage) gardent tout.
  async function reload() {
    const mirror = localStorage.getItem('suiviProjetInnovationS:lastView');
    app().resetLastView();
    app().staleViews.clear();
    if (mirror !== null) localStorage.setItem('suiviProjetInnovationS:lastView', mirror);
    await wait(0);
  }
  // Les tables de métadonnées lues pendant le démarrage (le jeu de test n'en a pas) : un schéma minimal suffit à compter les lectures.
  function seedMeta() {
    window.__mockSetTable('_grist_Tables', { id: [1], tableId: ['Projets'] });
    window.__mockSetTable('_grist_Tables_column', { id: [], parentId: [], colId: [], type: [], widgetOptions: [], description: [] });
  }

  describe('Ouvrir le widget n\'écrit pas dans le document (audit M1)', function () {
    it('premier lancement sur des données d\'avant (anciens statuts d\'Installation) : aucune donnée de projet n\'est écrite, une seule ligne de préférences est créée', async function () {
      const restore = prepare();
      try {
        seedMeta();
        const from = window.__TEST_CALLS__.length;
        await app().initializeApp();
        const calls = callsSince(from);
        const data = calls.filter(call => DATA_WRITES.includes(call.type));
        const onData = data.filter(call => call.table !== PREFS);
        assertDeepEqual(onData.map(text), [], 'rien n\'est écrit dans les tables de données (Projets, Lignes_OPE…) par le simple fait d\'ouvrir');
        const added = data.filter(call => call.type === 'AddRecord' && call.table === PREFS).length;
        const removed = data.filter(call => call.type === 'RemoveRecord' && call.table === PREFS).length;
        assertEqual(added - removed, 1, `une seule ligne de préférences reste créée (créations ${added}, suppressions ${removed} : la différence est la ligne gardée)`);
        assertFalse(calls.some(call => /Page_courante/.test(text(call))), 'la page courante n\'est pas écrite');
        const jalons = calls.filter(call => call.type === 'UpdateRecord' && call.table === 'Projets');
        assertEqual(jalons.length, 0, 'la reprise de l\'ancien statut d\'Installation n\'est plus faite à l\'ouverture');
      } finally { restore(); }
    });

    it('une SECONDE ouverture, sur un document déjà initialisé, n\'écrit absolument rien', async function () {
      const restore = prepare();
      try {
        seedMeta();
        await app().initializeApp();
        await reload();
        const from = window.__TEST_CALLS__.length;
        await app().initializeApp();
        const writes = callsSince(from).filter(call => DATA_WRITES.concat(STRUCTURE_WRITES).includes(call.type));
        assertDeepEqual(writes.map(text), [], 'ouvrir deux fois de suite : la deuxième n\'écrit rien (ni donnée, ni colonne, ni ligne de préférences)');
      } finally { restore(); }
    });

    it('les projets qui n\'ont que l\'ancien statut d\'Installation restent lus tels quels par la page (rien n\'est perdu sans l\'écriture)', async function () {
      const restore = prepare();
      try {
        await app().initializeApp();
        const projects = window.CoreState.getTable('Projets');
        const legacy = projects.filter(p => !String(p.Jalon_installation_fonds || '').trim() && String(p.Statut_installation_fonds || '').trim());
        assertTrue(legacy.length >= 2, `le jeu de test porte des projets à l\'ancien statut (${legacy.length})`);
        legacy.forEach(project => assertTrue(window.InstallationLogic.rawJalonIndex(project) >= 0, `${project.Acronyme} : jalon lu dans l\'ancienne colonne`));
      } finally { restore(); }
    });

    it('CoreUtils.ensurePrefsRow : dix demandes en même temps (pages qui démarrent ensemble, ou un second onglet) ne créent qu\'UNE ligne', async function () {
      const restore = prepare();
      try {
        window.__mockSetTable(PREFS, { id: [1], Email_utilisateur: [''] });
        window.CoreUtils.storageRemove('suiviProjetInnovationS:prefsRowId'); // la clé du document (audit M2)
        const rows = await window.CoreGrist.getTable(PREFS);
        const before = window.__TEST_CALLS__.length;
        const answers = await Promise.all(Array.from({ length: 10 }, () => window.CoreUtils.ensurePrefsRow(rows, PREFS)));
        const adds = callsSince(before).filter(call => call.type === 'AddRecord' && call.table === PREFS);
        assertEqual(adds.length, 1, 'une seule création');
        assertEqual(new Set(answers.map(a => a.id)).size, 1, 'tout le monde reçoit la même ligne');
        assertEqual(answers.filter(a => a.created).length, 1, 'un seul appelant a créé la ligne');
        // Une page qui lit ensuite une table lue AVANT la création (sans la nouvelle ligne) retrouve la ligne : pas de seconde création.
        const again = await window.CoreUtils.ensurePrefsRow(rows, PREFS);
        assertEqual(again.id, answers[0].id);
        assertEqual(callsSince(before).filter(call => call.type === 'AddRecord' && call.table === PREFS).length, 1, 'toujours une seule création');
      } finally { restore(); }
    });

    it('aucune page n\'a sa propre création de la ligne de préférences : un seul AddRecord de Preferences_Widget hors sonde d\'identité (balayage du code)', async function () {
      const html = await (await fetch('../index.html', { cache: 'no-store' })).text();
      const files = (html.match(/src="js\/[^"]+"/g) || []).map(src => src.slice(5, -1));
      assertTrue(files.length > 80, `tous les scripts de index.html sont balayés (${files.length})`);
      const CREATION = /\[\s*'AddRecord'\s*,\s*(PREFS_TABLE|NAV_PREFS_TABLE|'Preferences_Widget')\s*,/;
      const found = [];
      for (const file of files) {
        const source = await (await fetch('../' + file, { cache: 'no-store' })).text();
        source.split('\n').forEach((line, i) => { const t = line.trim(); if (!t.startsWith('//') && !t.startsWith('*') && CREATION.test(line)) found.push(`${file}:${i + 1}`); });
      }
      // Autorisée : la sonde d'identité de To Do (ligne créée puis supprimée aussitôt pour lire l'adresse du compte). Le créateur commun (js/core/utils.js, CoreUtils.ensurePrefsRow) écrit
      // `['AddRecord', tableId, …]` avec le nom en variable : il ne ressemble pas à ce motif, c'est voulu.
      const allowed = found.filter(place => /^js\/pages\/page-todo\.js:/.test(place));
      const strangers = found.filter(place => !allowed.includes(place));
      assertDeepEqual(strangers, [], 'une page qui crée elle-même la ligne de préférences : passer par CoreUtils.ensurePrefsRow');
      assertEqual(allowed.length, 1, `la sonde d'identité de To Do, pas une de plus (${allowed.join(', ')})`);
      assertEqual(typeof window.CoreUtils.ensurePrefsRow, 'function', 'le créateur commun existe');
    });
  });

  describe('Ouvrir le widget ne relit pas dix fois la même table (audit M3)', function () {
    const readsOf = reads => countBy(reads, name => name);

    it('à l\'ouverture d\'un document déjà initialisé, Preferences_Widget, _grist_Tables et _grist_Tables_column ne sont demandées à Grist que 1 ou 2 fois (avant : 18, 7 et 7)', async function () {
      const restore = prepare();
      try {
        seedMeta();
        await app().initializeApp(); // 1re ouverture : crée tables, colonnes et ligne de préférences (écritures de structure : la mémoire est vidée à chacune)
        await reload();
        window.__TEST_READS__.length = 0;
        await app().initializeApp();
        const counts = readsOf(window.__TEST_READS__);
        const report = JSON.stringify(counts);
        assertTrue((counts[PREFS] || 0) <= 2, `Preferences_Widget : ${counts[PREFS] || 0} lectures (≤ 2). ${report}`);
        assertTrue((counts._grist_Tables || 0) <= 2, `_grist_Tables : ${counts._grist_Tables || 0} lectures (≤ 2). ${report}`);
        assertTrue((counts._grist_Tables_column || 0) <= 2, `_grist_Tables_column : ${counts._grist_Tables_column || 0} lectures (≤ 2). ${report}`);
      } finally { restore(); }
    });

    it('la mémoire du démarrage sert les lectures directes de docApi comme celles de CoreGrist.getTable, et s\'arrête quand la fenêtre se ferme', async function () {
      const restore = prepare();
      try {
        seedMeta();
        window.__mockSetTable(PREFS, { id: [1], Email_utilisateur: [''] });
        const api = window.grist.docApi;
        window.CoreGrist.openSharedWindow();
        window.__TEST_READS__.length = 0;
        await Promise.all([api.fetchTable('_grist_Tables'), api.fetchTable('_grist_Tables'), window.CoreGrist.getTable(PREFS, { shared: true }), api.fetchTable(PREFS)]);
        await api.fetchTable('_grist_Tables_column');
        await api.fetchTable('_grist_Tables_column');
        assertDeepEqual(readsOf(window.__TEST_READS__), { _grist_Tables: 1, [PREFS]: 1, _grist_Tables_column: 1 }, 'une lecture par table pendant la fenêtre');
        // Une table de données n'est jamais gardée : les pages la relisent pour voir les écritures des autres.
        window.__TEST_READS__.length = 0;
        await api.fetchTable('Projets'); await api.fetchTable('Projets');
        assertEqual(readsOf(window.__TEST_READS__).Projets, 2, 'Projets n\'est pas mise en mémoire');
        window.CoreGrist.closeSharedWindow();
        window.__TEST_READS__.length = 0;
        await api.fetchTable(PREFS); await api.fetchTable(PREFS);
        assertEqual(readsOf(window.__TEST_READS__)[PREFS], 2, 'fenêtre fermée : chaque lecture va chez Grist comme avant');
      } finally { window.CoreGrist.closeSharedWindow(); restore(); }
    });

    it('une écriture vide la mémoire : la lecture qui suit voit la ligne écrite (jamais de valeur périmée pendant le démarrage)', async function () {
      const restore = prepare();
      try {
        seedMeta();
        window.__mockSetTable(PREFS, { id: [1], Email_utilisateur: [''] });
        const api = window.grist.docApi;
        window.CoreGrist.openSharedWindow();
        const before = await api.fetchTable(PREFS);
        const added = await api.applyUserActions([['AddRecord', PREFS, null, {}]]);
        const after = await api.fetchTable(PREFS);
        assertEqual(after.id.length, before.id.length + 1, 'la ligne ajoutée est lue aussitôt');
        assertTrue(after.id.includes(Array.isArray(added.retValues) ? added.retValues[0] : added), 'et c\'est bien la nouvelle');
        // Une écriture qui échoue vide aussi la mémoire (on ne sait pas ce qui a été appliqué).
        window.__TEST_READS__.length = 0;
        await api.fetchTable(PREFS);
        assertEqual(readsOf(window.__TEST_READS__)[PREFS] || 0, 0, 'relue depuis la mémoire tant que rien n\'a changé');
        await api.applyUserActions([['UpdateRecord', 'Projets', 99999, { Acronyme: 'x' }]]).catch(() => null);
        await api.fetchTable(PREFS);
        assertEqual(readsOf(window.__TEST_READS__)[PREFS], 1, 'après toute écriture, une vraie lecture');
      } finally { window.CoreGrist.closeSharedWindow(); restore(); }
    });

    it('une lecture en échec n\'est pas mémorisée : la suivante réessaie', async function () {
      const restore = prepare();
      try {
        const api = window.grist.docApi;
        window.CoreGrist.openSharedWindow();
        let failed = false;
        try { await api.fetchTable('_grist_Tables'); } catch (err) { failed = true; } // le jeu de test n'a pas de métadonnées : la lecture échoue
        assertTrue(failed, 'table absente : la lecture échoue');
        seedMeta();
        const table = await api.fetchTable('_grist_Tables');
        assertTrue(table && table.id.length === 1, 'la table réapparue est lue (l\'échec n\'est pas resté en mémoire)');
      } finally { window.CoreGrist.closeSharedWindow(); restore(); }
    });
  });
})();
