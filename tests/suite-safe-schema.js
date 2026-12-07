/**
 * Non-regression suite : création SÛRE de structure Grist (js/core/safe-schema.js, 07/12/2026).
 *
 * Contexte : « Error accessing document … [MetaTableModel: tableData not yet loaded] » à l'ouverture d'Instances, juste après une création de colonne par le widget pendant le
 * chargement du document. Règle posée par Antoine et le fil de coordination : JAMAIS de table ni de colonne au chargement ; seulement à la première écriture de la personne, une fois le
 * document chargé, en UNE action groupée, jamais si la structure existe déjà ; sinon une puce « Table à créer » avec le schéma exact.
 * Cette suite vérifie le module commun, sur le mock de Grist : chaque refus n'écrit RIEN, une création = un seul envoi, aucune métadonnée (`_grist_*`) n'est touchée.
 */
(function () {
  'use strict';

  const S = () => window.CoreSafeSchema;
  const calls = () => window.__TEST_CALLS__;
  const PLAN = () => window.FinanceNotesLogic.SPECS.plan;
  const PREF_YEAR = () => window.FinanceNotesLogic.SPECS.planYear;
  const STRUCTURE = ['AddTable', 'AddColumn', 'ModifyColumn', 'RenameColumn', 'RemoveColumn', 'RemoveTable', 'SetDisplayFormula'];
  const touchesStructure = call => STRUCTURE.indexOf(call.type) >= 0 || /^_grist_/.test(String(call.table || ''));
  const columnar = (rows, columns) => { const table = { id: rows.map(row => row.id) }; columns.forEach(col => { table[col] = rows.map(row => (row[col] === undefined ? null : row[col])); }); return table; };

  // Les envois faits à Grist : une entrée par applyUserActions, avec le nom de chaque action.
  async function recording(run) {
    const original = window.grist.docApi.applyUserActions, sent = [];
    window.grist.docApi.applyUserActions = async function (actions) { sent.push(actions.map(action => action[0])); return original.apply(this, arguments); };
    try { await run(); } finally { window.grist.docApi.applyUserActions = original; }
    return sent;
  }
  async function withDocumentLoading(run) {
    const original = window.SuiviApp.isDataComplete;
    window.SuiviApp.isDataComplete = () => false;
    try { await run(); } finally { window.SuiviApp.isDataComplete = original; }
  }
  async function withSwitch(enabled, run) {
    const was = S().config.enabled;
    S().config.enabled = enabled;
    try { await run(); } finally { S().config.enabled = was; }
  }

  describe('Création sûre de structure — le schéma exact et ce qui existe', function () {
    it('describe() donne le schéma exact : table et colonnes avec leur type en français ; une colonne d\'une table partagée le dit', function () {
      assertEqual(S().describe(PLAN()), 'Table Plan_engagement : colonnes Annee (Entier), Texte (Texte)');
      assertEqual(S().describe(window.FinanceNotesLogic.SPECS.rh), 'Table Suivi_RH : colonnes Texte (Texte)');
      assertEqual(S().describe(PREF_YEAR()), 'Colonne Plan_engagement_annee (Entier) dans la table Preferences_Widget');
    });

    it('inspect() lit sans rien écrire : table absente, colonnes absentes, complète', async function () {
      calls().length = 0;
      let seen = await S().inspect(PLAN(), { live: true });
      assertEqual(seen.state, 'missing-table'); assertDeepEqual(seen.missing, ['Annee', 'Texte']);
      window.__mockSetTable('Plan_engagement', columnar([{ id: 1, Annee: 2026 }], ['Annee']));
      seen = await S().inspect(PLAN(), { live: true });
      assertEqual(seen.state, 'missing-columns'); assertDeepEqual(seen.missing, ['Texte']);
      window.__mockSetTable('Plan_engagement', columnar([{ id: 1, Annee: 2026, Texte: 'a' }], ['Annee', 'Texte']));
      seen = await S().inspect(PLAN(), { live: true });
      assertEqual(seen.state, 'ready'); assertDeepEqual(seen.missing, []);
      assertEqual(calls().length, 0, 'inspecter n\'écrit rien');
    });
  });

  describe('Création sûre de structure — les refus n\'écrivent RIEN', function () {
    it('sans geste de la personne (chargement de page) : refusé, aucune écriture', async function () {
      calls().length = 0;
      const sent = await recording(async () => {
        assertEqual((await S().ensure(PLAN())).status, 'refused');
        assertEqual((await S().ensure(PLAN(), {})).status, 'refused');
        assertEqual((await S().ensure(PLAN(), { fromUser: 'oui' })).status, 'refused', 'seul `true` compte');
        assertIncludes((await S().ensure(PLAN(), {})).reason, 'geste');
      });
      assertEqual(sent.length, 0); assertEqual(calls().length, 0);
      assertEqual((await S().inspect(PLAN(), { live: true })).state, 'missing-table');
    });

    it('document encore en chargement (le widget lit ses tables de démarrage) : refusé, aucune écriture', async function () {
      calls().length = 0;
      await withDocumentLoading(async () => {
        const sent = await recording(async () => {
          const result = await S().ensure(PLAN(), { fromUser: true });
          assertEqual(result.status, 'refused'); assertIncludes(result.reason, 'chargement');
        });
        assertEqual(sent.length, 0);
      });
      assertEqual(calls().length, 0);
    });

    it('interrupteur coupé : refusé, aucune écriture, la raison dit de créer la structure à la main', async function () {
      calls().length = 0;
      await withSwitch(false, async () => {
        const result = await S().ensure(PLAN(), { fromUser: true });
        assertEqual(result.status, 'refused'); assertIncludes(result.reason, 'à la main');
      });
      assertEqual(calls().length, 0);
    });

    it('colonne d\'une table partagée (existingOnly) dont la table est absente : refusé, la table d\'une autre page n\'est jamais créée', async function () {
      calls().length = 0;
      const result = await S().ensure(PREF_YEAR(), { fromUser: true });
      assertEqual(result.status, 'refused');
      assertEqual(calls().length, 0);
      assertEqual((await window.grist.docApi.listTables()).includes('Preferences_Widget'), false);
    });

    it('structure illisible (Grist pas prêt) : aucune écriture à l\'aveugle', async function () {
      const api = window.grist.docApi, listTables = api.listTables;
      api.listTables = async () => { throw new Error('accès refusé'); };
      try {
        calls().length = 0;
        const result = await S().ensure(PLAN(), { fromUser: true });
        assertEqual(result.status, 'failed'); assertIncludes(result.reason, 'accès refusé');
        assertEqual(calls().length, 0, 'rien n\'est écrit quand on ne peut pas lire');
      } finally { api.listTables = listTables; }
    });
  });

  describe('Création sûre de structure — une création voulue = UNE action groupée', function () {
    it('table absente : un seul envoi, un seul AddTable avec toutes ses colonnes typées ; aucune métadonnée, aucune description, aucune colonne référence', async function () {
      calls().length = 0;
      let result;
      const sent = await recording(async () => { result = await S().ensure(PLAN(), { fromUser: true }); });
      assertEqual(result.status, 'created');
      assertDeepEqual(sent, [['AddTable']], 'un seul envoi, une seule action');
      const add = calls().find(call => call.type === 'AddTable');
      assertEqual(add.table, 'Plan_engagement');
      assertDeepEqual(add.colDefs.map(col => [col.id, col.type]), [['Annee', 'Int'], ['Texte', 'Text']]);
      assertTrue(add.colDefs.every(col => !('description' in col) && !/^Ref/.test(col.type)), 'ni description ni référence');
      assertEqual(calls().filter(call => call.type !== 'AddTable').length, 0, 'rien d\'autre : pas de _grist_*, pas d\'UpdateRecord, pas d\'AddColumn');
      assertEqual((await S().inspect(PLAN(), { live: true })).state, 'ready');
    });

    it('jamais si la structure existe déjà : aucun envoi du tout', async function () {
      window.__mockSetTable('Plan_engagement', columnar([], ['Annee', 'Texte']));
      calls().length = 0;
      let result;
      const sent = await recording(async () => { result = await S().ensure(PLAN(), { fromUser: true }); });
      assertEqual(result.status, 'already');
      assertEqual(sent.length, 0); assertEqual(calls().length, 0);
    });

    it('même quand le widget croit encore la table absente : la structure est relue en direct avant d\'écrire', async function () {
      // Créée à la main par Antoine après l'ouverture de la page : aucune écriture ne doit écraser ni doubler.
      await S().inspect(PLAN());
      window.__mockSetTable('Plan_engagement', columnar([{ id: 3, Annee: 2025, Texte: 'déjà là' }], ['Annee', 'Texte']));
      calls().length = 0;
      const result = await S().ensure(PLAN(), { fromUser: true });
      assertEqual(result.status, 'already');
      assertEqual(calls().length, 0);
      assertEqual((await window.grist.docApi.fetchTable('Plan_engagement')).Texte[0], 'déjà là', 'le contenu n\'a pas bougé');
    });

    it('table présente mais colonne manquante : un seul envoi, un AddColumn par colonne manquante seulement', async function () {
      window.__mockSetTable('Plan_engagement', columnar([{ id: 1, Annee: 2026 }], ['Annee']));
      calls().length = 0;
      let result;
      const sent = await recording(async () => { result = await S().ensure(PLAN(), { fromUser: true }); });
      assertEqual(result.status, 'created');
      assertDeepEqual(sent, [['AddColumn']]);
      assertDeepEqual(calls().filter(touchesStructure).map(call => [call.type, call.table, call.colId]), [['AddColumn', 'Plan_engagement', 'Texte']]);
    });

    it('colonne de préférences : ajoutée à Preferences_Widget existante, sans toucher à ses autres colonnes ni à ses lignes', async function () {
      window.__mockSetTable('Preferences_Widget', columnar([{ id: 7, Email_utilisateur: 'a@b.fr' }], ['Email_utilisateur']));
      calls().length = 0;
      const result = await S().ensure(PREF_YEAR(), { fromUser: true });
      assertEqual(result.status, 'created');
      assertDeepEqual(calls().map(call => [call.type, call.table, call.colId]), [['AddColumn', 'Preferences_Widget', 'Plan_engagement_annee']]);
      assertEqual((await window.grist.docApi.fetchTable('Preferences_Widget')).Email_utilisateur[0], 'a@b.fr');
    });

    it('trois demandes en même temps : une seule création (file d\'attente), les deux autres trouvent la table déjà là', async function () {
      calls().length = 0;
      let results;
      const sent = await recording(async () => { results = await Promise.all([1, 2, 3].map(() => S().ensure(PLAN(), { fromUser: true }))); });
      assertDeepEqual(results.map(result => result.status), ['created', 'already', 'already']);
      assertDeepEqual(sent, [['AddTable']]);
      assertEqual(calls().filter(call => call.type === 'AddTable').length, 1);
    });

    it('un refus de Grist n\'est jamais retenté en boucle : « failed » avec la raison, une seule tentative, rien de créé', async function () {
      const api = window.grist.docApi, original = api.applyUserActions;
      let attempts = 0;
      api.applyUserActions = async function () { attempts += 1; throw new Error('Blocked by table structure rules'); };
      try {
        const result = await S().ensure(PLAN(), { fromUser: true });
        assertEqual(result.status, 'failed'); assertIncludes(result.reason, 'Blocked by table structure rules');
        assertTrue(result.error instanceof Error);
        assertEqual(attempts, 1, 'une seule tentative');
      } finally { api.applyUserActions = original; }
      assertEqual((await S().inspect(PLAN(), { live: true })).state, 'missing-table');
    });
  });

  // Personne d'autre que les pages Plan d'engagement et RH n'appelle ensure() : un appel au chargement serait vu ici.
  describe('Création sûre de structure — aucune page ne l\'appelle au chargement', function () {
    it('le code des pages ne l\'appelle que depuis un enregistrement (save) ou le choix d\'une année (persistYear), toujours avec fromUser: true', async function () {
      const source = await (await fetch('../js/pages/page-finance-notes.js', { cache: 'no-store' })).text();
      const uses = source.split('\n').filter(line => line.indexOf('CoreSafeSchema.ensure(') >= 0 && line.trim().indexOf('//') !== 0);
      assertEqual(uses.length, 2, 'deux appels : save() et persistYear()');
      assertTrue(uses.every(line => line.indexOf('fromUser: true') >= 0), 'toujours avec le geste');
      const load = source.slice(source.indexOf('async function load()'), source.indexOf('// --- Écriture'));
      assertEqual(load.indexOf('ensure('), -1, 'load() ne crée rien');
      assertEqual(load.indexOf('ensureTable'), -1); assertEqual(load.indexOf('ensureColumns'), -1);
      const files = await Promise.all(['../js/pages/page-finance-notes.js', '../js/pages/finance-notes-logic.js', '../js/core/safe-schema.js'].map(async url => (await fetch(url, { cache: 'no-store' })).text()));
      const codeLines = text => text.split('\n').filter(line => !/^\s*(\*|\/\/|\/\*)/.test(line));
      assertTrue(files.every(text => codeLines(text).every(line => line.indexOf('_grist_') < 0)), 'aucune écriture dans les métadonnées (_grist_*)');
    });
  });
})();
