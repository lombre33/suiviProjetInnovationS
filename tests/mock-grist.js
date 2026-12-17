/**
 * In-browser mock of window.grist (the real docs.getgrist.com/grist-plugin-api.js
 * global), backed by tests/fixtures.js. Mirrors the REAL Grist plugin API contract:
 * applyUserActions() resolves to { actionNum, retValues: [...] }, one entry per
 * action, where an AddRecord's retValue is the new row's plain numeric id
 * (confirmed against Grist's own docs/community examples — NOT wrapped in
 * {id: ...}). Getting this shape right matters: it's what exposed the
 * person-modal.js id-extraction bug documented in the audit findings.
 *
 * Must be loaded AFTER tests/fixtures.js and BEFORE js/core/grist-api.js.
 */
(function (global) {
  'use strict';

  function cloneFixtures() {
    return JSON.parse(JSON.stringify(global.__FIXTURES__));
  }

  let store = cloneFixtures();
  global.__TEST_CALLS__ = [];
  // Lectures reçues par Grist (nom de table, une entrée par appel de fetchTable ARRIVÉ au document : une lecture servie par la mémoire du démarrage n'y figure pas).
  global.__TEST_READS__ = [];

  function columnCount(table) {
    return table.id.length;
  }

  function ensureColumn(table, key) {
    if (!table[key]) table[key] = new Array(columnCount(table)).fill(null);
    return table[key];
  }

  // Comme Grist : `rowId` explicite (AddRecord, table, 12, {…}) recrée la ligne sous son identifiant d'origine (annulation d'une suppression) ; refusé si une ligne le porte déjà.
  function addRecord(tableName, fields, rowId) {
    const table = store[tableName] || (store[tableName] = { id: [] });
    const explicit = Number.isInteger(rowId) && rowId > 0;
    if (explicit && table.id.includes(rowId)) throw new Error(`Mock Grist: record ${rowId} already exists in ${tableName}`);
    const newId = explicit ? rowId : (table.id.length ? Math.max(...table.id) : 0) + 1;
    table.id.push(newId);
    // Every existing column must grow by one slot (null unless provided).
    Object.keys(table).forEach(key => {
      if (key === 'id') return;
      ensureColumn(table, key);
    });
    Object.keys(fields || {}).forEach(key => ensureColumn(table, key));
    const rowIndex = table.id.length - 1;
    Object.keys(table).forEach(key => {
      if (key === 'id') return;
      table[key][rowIndex] = Object.prototype.hasOwnProperty.call(fields || {}, key) ? fields[key] : (table[key][rowIndex] ?? null);
    });
    global.__TEST_CALLS__.push({ type: 'AddRecord', table: tableName, fields, id: newId });
    return newId;
  }

  function updateRecord(tableName, id, fields) {
    const table = store[tableName];
    if (!table) throw new Error(`Mock Grist: table ${tableName} does not exist`);
    const rowIndex = table.id.indexOf(Number(id));
    if (rowIndex === -1) throw new Error(`Mock Grist: record ${id} not found in ${tableName}`);
    Object.keys(fields || {}).forEach(key => {
      ensureColumn(table, key);
      table[key][rowIndex] = fields[key];
    });
    global.__TEST_CALLS__.push({ type: 'UpdateRecord', table: tableName, id: Number(id), fields });
    return null;
  }

  // Comme Grist : une écriture groupée (même colonnes, plusieurs lignes) ; le journal de test garde une trace par ligne, comme UpdateRecord.
  function bulkUpdateRecord(tableName, ids, columns) {
    (ids || []).forEach((id, at) => {
      const fields = {};
      Object.keys(columns || {}).forEach(key => { fields[key] = columns[key][at]; });
      updateRecord(tableName, id, fields);
    });
    return null;
  }

  function removeRecord(tableName, id) {
    const table = store[tableName];
    if (!table) throw new Error(`Mock Grist: table ${tableName} does not exist`);
    const rowIndex = table.id.indexOf(Number(id));
    if (rowIndex === -1) throw new Error(`Mock Grist: record ${id} not found in ${tableName}`);
    Object.keys(table).forEach(key => table[key].splice(rowIndex, 1));
    global.__TEST_CALLS__.push({ type: 'RemoveRecord', table: tableName, id: Number(id) });
    return null;
  }

  function addTable(tableId, colDefs) {
    if (store[tableId]) throw new Error(`Mock Grist: table ${tableId} already exists`);
    const table = { id: [] };
    (colDefs || []).forEach(col => { table[col.id] = []; });
    store[tableId] = table;
    global.__TEST_CALLS__.push({ type: 'AddTable', table: tableId, colDefs });
    return { id: tableId };
  }

  function modifyColumn(tableId, colId, colInfo) {
    const table = store[tableId];
    if (!table || !Object.prototype.hasOwnProperty.call(table, colId)) throw new Error(`Mock Grist: column ${colId} does not exist in ${tableId}`);
    // Comme Grist : la formule modifiée se relit ensuite dans les métadonnées, quand le test les a installées.
    const metaTables = store._grist_Tables, metaCols = store._grist_Tables_column;
    if (metaTables && metaCols && metaCols.colId && metaTables.tableId.includes(tableId)) {
      const tableRef = metaTables.id[metaTables.tableId.indexOf(tableId)];
      const at = metaCols.id.findIndex((ref, i) => metaCols.parentId[i] === tableRef && metaCols.colId[i] === colId);
      if (at !== -1) Object.keys(colInfo || {}).forEach(key => { if (metaCols[key]) metaCols[key][at] = colInfo[key]; });
    }
    global.__TEST_CALLS__.push({ type: 'ModifyColumn', table: tableId, colId, colInfo });
    return null;
  }

  // Comme Grist : une colonne d'aide (gristHelper_Display) est créée et devient le displayCol de la colonne, quand les métadonnées sont installées.
  function setDisplayFormula(tableId, fieldRef, colRef, formula) {
    const metaCols = store._grist_Tables_column;
    if (metaCols && metaCols.displayCol) {
      const at = metaCols.id.indexOf(Number(colRef));
      if (at !== -1) metaCols.displayCol[at] = 100000 + Number(colRef);
    }
    global.__TEST_CALLS__.push({ type: 'SetDisplayFormula', table: tableId, fieldRef, colRef, formula });
    return null;
  }

  function addColumn(tableId, colId, colInfo) {
    const table = store[tableId];
    if (!table) throw new Error(`Mock Grist: table ${tableId} does not exist`);
    if (Object.prototype.hasOwnProperty.call(table, colId)) throw new Error(`Mock Grist: column ${colId} already exists in ${tableId}`);
    ensureColumn(table, colId);
    // Comme Grist : la colonne apparaît aussi dans les métadonnées, quand le test les a installées.
    const metaTables = store._grist_Tables, metaCols = store._grist_Tables_column;
    if (metaTables && metaCols && metaCols.colId && metaTables.tableId.includes(tableId)) {
      metaCols.id.push((metaCols.id.length ? Math.max(...metaCols.id) : 0) + 1);
      Object.keys(metaCols).forEach(key => {
        if (key === 'id') return;
        if (key === 'parentId') metaCols.parentId.push(metaTables.id[metaTables.tableId.indexOf(tableId)]);
        else if (key === 'colId') metaCols.colId.push(colId);
        else metaCols[key].push(key === 'description' ? '' : null);
      });
    }
    global.__TEST_CALLS__.push({ type: 'AddColumn', table: tableId, colId, colInfo });
    return { colId };
  }

  // Options du widget (WidgetAPI de Grist) : null = aucune, comme activeCustomOptions côté Grist. Le pont Grist -> widget
  // imbriqué (js/core/grist-bridge.js) y range celles de publipostage+ sous une clé dédiée.
  let widgetOptions = null;
  const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

  global.grist = {
    ready: async function () { return undefined; },
    getOption: async function (key) { return widgetOptions && hasOwn(widgetOptions, key) ? widgetOptions[key] : undefined; },
    setOption: async function (key, value) { widgetOptions = Object.assign({}, widgetOptions, { [key]: value }); },
    getOptions: async function () { return widgetOptions; },
    setOptions: async function (options) { widgetOptions = Object.assign({}, options); },
    clearOptions: async function () { widgetOptions = null; },
    docApi: {
      getDocName: async function () { return 'Document de test'; },
      getAccessToken: async function () { return { token: 'jeton-de-test', baseUrl: 'http://127.0.0.1/api/docs/test', ttlMsecs: 60000 }; },
      fetchTable: async function (name) {
        global.__TEST_READS__.push(name);
        const table = store[name];
        // Real Grist rejects/omits unknown tables; CoreGrist.loadAllTables() already
        // catches per-table errors and falls back to [], so throwing here is realistic.
        if (!table) throw new Error(`Mock Grist: unknown table ${name}`);
        return JSON.parse(JSON.stringify(table));
      },
      // Comme Grist : les tables de métadonnées (_grist_*) se lisent avec fetchTable mais ne sont pas listées.
      listTables: async function () { return Object.keys(store).filter(name => !name.startsWith('_grist_')); },
      applyUserActions: async function (actions) {
        const retValues = actions.map(function (action) {
          const type = action[0];
          if (type === 'AddRecord') return addRecord(action[1], action[3], action[2]);
          if (type === 'UpdateRecord') return updateRecord(action[1], action[2], action[3]);
          if (type === 'BulkUpdateRecord') return bulkUpdateRecord(action[1], action[2], action[3]);
          if (type === 'RemoveRecord') return removeRecord(action[1], action[2]);
          if (type === 'BulkRemoveRecord') { (action[2] || []).forEach(id => removeRecord(action[1], id)); return null; }
          if (type === 'AddTable') return addTable(action[1], action[2]);
          if (type === 'AddColumn') return addColumn(action[1], action[2], action[3]);
          if (type === 'ModifyColumn') return modifyColumn(action[1], action[2], action[3]);
          if (type === 'SetDisplayFormula') return setDisplayFormula(action[1], action[2], action[3], action[4]);
          throw new Error(`Mock Grist: unsupported action type ${type}`);
        });
        return { actionNum: global.__TEST_CALLS__.length, retValues };
      }
    }
  };

  // Supprime une table du document (Antoine a supprimé Notifications, 08/12/2026) : fetchTable échoue ensuite comme pour toute table inconnue.
  global.__mockDropTable = function (name) { delete store[name]; };
  // Installe/remplace une table du magasin (ex. les métadonnées _grist_Tables* du test du pont Grist).
  global.__mockSetTable = function (name, table) { store[name] = JSON.parse(JSON.stringify(table)); };
  global.__mockWidgetOptions = function () { return widgetOptions; };
  global.__mockSetWidgetOptions = function (options) { widgetOptions = options; };

  // Full reset between tests: fresh fixture data, cleared call log, cleared app state.
  // Also clears the localStorage key page-projets.js uses to remember "my"
  // Preferences_Widget row id across page loads (see loadUserPreferences()) —
  // without this, a row created by one test would leak into the next.
  global.__resetMockGrist = function () {
    store = cloneFixtures();
    widgetOptions = null;
    global.__TEST_CALLS__.length = 0;
    global.__TEST_READS__.length = 0;
    if (global.CoreUtils && typeof global.CoreUtils.resetPrefsRowSession === 'function') global.CoreUtils.resetPrefsRowSession(); // lignes de préférences créées pendant ce test (js/core/utils.js)
    // Les clés « par document » (CoreUtils.scopedKey : `clé:<document>`) et leur ancienne forme sans document : toutes repartent de rien.
    try {
      ['prefsRowId', 'brouillons', 'refus', 'importBrouillon', 'importBilan'].forEach(name => {
        const base = 'suiviProjetInnovationS:' + name;
        Object.keys(localStorage).filter(key => key === base || key.startsWith(base + ':')).forEach(key => localStorage.removeItem(key));
      });
    } catch (err) { /* ignore */ }
    // Dernière page ouverte (js/app.js) : copie locale et mémoire de l'appli, sinon la page d'un test serait « retrouvée » par le suivant.
    if (global.SuiviApp && typeof global.SuiviApp.resetLastView === 'function') global.SuiviApp.resetLastView();
    try { localStorage.removeItem('suiviProjetInnovationS:lastView'); } catch (err) { /* ignore */ }
    // Nouvel onglet (js/core/new-tab.js) : demandes, accusé, adresse saisie et environnement simulé d'un test ne passent pas au suivant.
    if (global.NewTab && typeof global.NewTab.reset === 'function') global.NewTab.reset();
    if (global.CoreState && typeof global.CoreState.clearState === 'function') {
      global.CoreState.clearState();
    }
    // Noms de pièces jointes et jeton d'accès mémorisés (js/core/attachments.js) : propres à chaque test.
    if (global.CoreAttachments && typeof global.CoreAttachments.resetCaches === 'function') global.CoreAttachments.resetCaches();
    // Diagnostic d'accès (js/core/access-diagnostic.js) : lectures, journal et identité d'un test ne doivent pas déborder sur le suivant.
    if (global.CoreAccess && typeof global.CoreAccess._reset === 'function') global.CoreAccess._reset();
    // Brouillons de projet et refus de droits retenus (js/core/drafts.js, js/core/rights.js) : gardés dans le navigateur, donc à vider entre deux tests (leurs écouteurs, eux, restent).
    if (global.CoreDrafts && typeof global.CoreDrafts._reset === 'function') global.CoreDrafts._reset();
    if (global.CoreRights && typeof global.CoreRights._reset === 'function') global.CoreRights._reset();
    if (global.ProjectDraftUi && global.ProjectDraftUi.settings) global.ProjectDraftUi.settings.autosaveMs = 300;
    // Formules de totaux déjà vérifiées pendant la session (js/core/ope-totals.js) : propres à chaque test.
    if (global.CoreOpeTotals && typeof global.CoreOpeTotals._reset === 'function') global.CoreOpeTotals._reset();
    // Pile d'annulation et copie des tables (js/core/undo.js) : celles d'un test ne passent pas au suivant (les écouteurs des pages, eux, restent).
    if (global.CoreUndo && typeof global.CoreUndo._reset === 'function') global.CoreUndo._reset();
    // CoreGrist caches its ready() promise/instance module-privately; give tests a
    // fresh handshake each time by re-running ready() (idempotent: sets the same
    // window.grist as gristInstance again).
    if (global.CoreGrist) {
      global.CoreGrist.ready();
      // Vide le cache des descriptions de colonnes (bulles d'aide, js/components/help-tooltip.js) :
      // interne à grist-api.js, jamais réinitialisé par le rechargement du magasin ci-dessus. Sans
      // cet appel, une description posée par un test (via __mockSetTable('_grist_Tables_column', ...))
      // resterait visible dans tous les tests suivants, y compris d'autres suites.
      return global.CoreGrist.loadColumnDescriptions();
    }
  };
})(window);
