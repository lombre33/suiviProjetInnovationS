/**
 * Grist API Module
 * Loads the real Grist tables and normalizes them for the UI.
 */
(function (global) {
  'use strict';

  // 'Etablissement' (singulier) n'existe pas dans le document et rien ne le lit : le demander coûtait une requête en erreur à chaque lecture.
  const TABLE_NAMES = ['Projets', 'Annuaire', 'Postes2', 'Structures',
    'Programmes', 'Etablissements', 'Suivi_Instance', 'Lignes_OPE', 'Notifications'];

  // docApi.fetchTable returns column-oriented data; the UI consumes records.
  function toRecords(table) {
    if (!table || !Array.isArray(table.id)) return [];
    const columns = Object.keys(table).filter(key => key !== 'id');
    return table.id.map((id, index) => {
      const record = { id };
      columns.forEach(column => { record[column] = table[column]?.[index]; });
      return record;
    });
  }

  function mapProjects(rows, annuaire) {
    const people = new Map(annuaire.map(person => [person.id, person.nom_et_Prenom ||
      [person.Prenom, person.NOM].filter(Boolean).join(' ')]));
    // Budget d'un projet = celui de l'année EN COURS (audit C2, 17/12/2026 : « 2026 » écrit en dur, le 01/01/2027 il aurait montré l'année passée) ; CoreYears.current().
    const year = global.CoreYears ? global.CoreYears.current() : new Date().getFullYear();
    return rows.map(project => {
      // Plusieurs OPE par projet (24/11/2026) : le budget de l'année additionne les OPE 1 à 4. Lu dans les colonnes de montants plutôt que dans Total_AAAA :
      // cette formule Grist ne couvre que l'OPE 1 tant que le widget ne l'a pas adaptée (js/core/ope-totals.js), puis couvre déjà les OPE 2 à 4.
      const all = global.CoreOpes ? global.CoreOpes.yearAmount(project, year) : 0;
      const budget = all || project[`Total_${year}`] || project.Montant_annuel_charge_attribue || 0;
      return {
        ...project,
        // Display aliases keep the existing renderer independent from Grist names.
        Nom: project.Projet || project.Acronyme || '',
        Statut: project.Statut_Macro || project.Statut_operationnel_projet || '',
        Progression: Number(project.Progression ?? 0),
        Propriétaire: people.get(project.Porteur_1) || '',
        Budget: budget
      };
    });
  }

  // Pose la description (métadonnée _grist_Tables_column.description) des colonnes
  // qu'on vient de créer. Les références de ligne des métadonnées ne se connaissent
  // qu'après coup, d'où la relecture. Silencieux en cas d'échec (droits, schéma de
  // métadonnées inattendu) : la colonne existe, seule la bulle d'aide manquera.
  async function describeColumns(tableId, columns) {
    const wanted = columns.filter(col => col.description);
    if (!wanted.length) return;
    try {
      const [tables, cols] = await Promise.all([
        gristInstance.docApi.fetchTable('_grist_Tables'),
        gristInstance.docApi.fetchTable('_grist_Tables_column')
      ]);
      const tableRef = tables.id[tables.tableId.indexOf(tableId)];
      const actions = [];
      wanted.forEach(col => {
        const at = cols.id.findIndex((ref, i) => cols.parentId[i] === tableRef && cols.colId[i] === col.id);
        if (at !== -1) actions.push(['UpdateRecord', '_grist_Tables_column', cols.id[at], { description: col.description }]);
      });
      if (actions.length) await gristInstance.docApi.applyUserActions(actions);
    } catch (err) {
      console.warn(`Description des colonnes de ${tableId} non enregistrée :`, err.message);
    }
  }

  // Colonne affichée (« SHOW COLUMN ») d'une colonne référence. Une colonne Ref / RefList créée par l'API n'en a AUCUNE : Grist y montre le numéro de
  // ligne (« 3 ») au lieu de la valeur (Antoine, 26/11/2026, sur Ligne_OPE_installe_chez_2). Le réglage d'une colonne = visibleCol (la colonne de la table
  // cible à montrer) + displayCol (colonne d'aide gristHelper_Display, créée par l'action SetDisplayFormula) — ce que fait l'interface de Grist.
  // RÈGLE : toute colonne référence créée par le widget porte `display: { like?, column? }` (`like` : colonne de la même table dont on recopie le réglage,
  // `column` : colonne de la table cible à montrer sinon) ; à défaut, la première colonne « texte » de la table cible, comme le fait Grist.
  const isRefType = type => /^Ref(List)?:/.test(String(type || ''));
  const refTarget = type => String(type).split(':')[1];
  const IDENTIFYING_TYPES = ['Text', 'Any', 'Numeric', 'Int', 'Date', 'DateTime', 'Choice'];
  // Mémoire de la session : « table.colonne » dont l'affichage est déjà réglé ou vérifié (aucune relecture des métadonnées ensuite).
  const displayChecked = new Set();
  function pickDisplayColumn(cols, targetRef) {
    const candidates = [];
    cols.id.forEach((ref, i) => {
      const colId = String(cols.colId[i] || '');
      if (cols.parentId[i] !== targetRef || /^(gristHelper_|manualSort$)/.test(colId)) return;
      if (IDENTIFYING_TYPES.includes(String(cols.type ? cols.type[i] : '').split(':')[0])) candidates.push({ ref, pos: cols.parentPos ? Number(cols.parentPos[i]) || 0 : i });
    });
    candidates.sort((a, b) => a.pos - b.pos);
    return candidates.length ? candidates[0].ref : 0;
  }
  // Règle l'affichage des colonnes référence de `specs` ([{id, type, display?}]) qui n'en ont pas encore (jamais celle d'une colonne déjà réglée,
  // à la main ou par un passage précédent). Rend les colId réglés ; lève si Grist refuse (droits de structure) : l'appelant décide d'en tenir compte.
  async function applyReferenceDisplay(tableId, specs) {
    const refs = specs.filter(spec => isRefType(spec.type));
    if (!refs.length) return [];
    const [tables, cols] = await Promise.all([gristInstance.docApi.fetchTable('_grist_Tables'), gristInstance.docApi.fetchTable('_grist_Tables_column')]);
    const tableRefOf = id => tables.id[tables.tableId.indexOf(id)];
    const colAt = (parent, colId) => cols.id.findIndex((ref, i) => cols.parentId[i] === parent && cols.colId[i] === colId);
    const tableRef = tableRefOf(tableId);
    const actions = [], done = [];
    refs.forEach(spec => {
      const at = colAt(tableRef, spec.id);
      if (at === -1) return;
      const already = cols.visibleCol && cols.displayCol && cols.visibleCol[at] && cols.displayCol[at];
      if (already) { displayChecked.add(`${tableId}.${spec.id}`); return; }
      const targetRef = tableRefOf(refTarget(spec.type));
      if (!targetRef) return;
      const display = spec.display || {};
      let visible = 0;
      if (display.like && cols.visibleCol) { const base = colAt(tableRef, display.like); if (base !== -1) visible = cols.visibleCol[base] || 0; }
      if (!visible && display.column) { const target = colAt(targetRef, display.column); if (target !== -1) visible = cols.id[target]; }
      if (!visible) visible = pickDisplayColumn(cols, targetRef);
      if (!visible) return;
      actions.push(['UpdateRecord', '_grist_Tables_column', cols.id[at], { visibleCol: visible }]);
      actions.push(['SetDisplayFormula', tableId, null, cols.id[at], `$${spec.id}.${cols.colId[cols.id.indexOf(visible)]}`]);
      done.push(spec.id);
    });
    if (actions.length) await gristInstance.docApi.applyUserActions(actions);
    refs.forEach(spec => { if (done.includes(spec.id)) displayChecked.add(`${tableId}.${spec.id}`); });
    return done;
  }
  // Au mieux, comme describeColumns : la colonne existe, seul son affichage resterait un numéro.
  async function displayNewColumns(tableId, columns) {
    try { await applyReferenceDisplay(tableId, columns); }
    catch (err) { console.warn(`Colonne affichée des colonnes référence de ${tableId} non réglée :`, err.message); }
  }

  // Colonnes « table.colonne » dont la conversion en référence a déjà été essayée pendant cette session (réussie, bloquée ou refusée) : une seule tentative.
  const conversionTried = new Set();
  const isEmptyCell = value => value == null || value === '' || value === 0 || value === '0';

  let gristInstance = null;
  let readyPromise = null;
  // Descriptions de colonnes (bulles d'aide) : {tableId: {colId: description}},
  // lues une seule fois depuis les métadonnées _grist_Tables / _grist_Tables_column
  // (même source que js/core/grist-bridge.js) et mises en cache pour le reste de la
  // session — le schéma du document ne change pas pendant que le widget tourne.
  // null tant que loadColumnDescriptions() n'a pas été appelée ou a échoué (droits
  // d'accès insuffisants, document hors Grist) : getColumnDescription() renvoie alors
  // '' partout, donc aucune icône d'aide nulle part plutôt qu'une erreur bloquante.
  let columnDescriptions = null;
  // Types de colonnes ({tableId: {colId: 'Ref:Instances'…}}), lus avec les descriptions (mêmes métadonnées, aucun appel de plus).
  let columnTypeMap = null;
  // Options d'affichage brutes (widgetOptions, JSON) des colonnes Choice / ChoiceList, lues avec les descriptions :
  // ensureChoices() sait ainsi sans aller-retour si la liste de choix d'une colonne est à jour.
  let choiceOptionsMap = null;
  // Colonnes calculées (formule non vide, hors colonne « vide » d'un Grist neuf dont isFormula est vrai sans formule) :
  // {tableId: {colId: true}}, lues avec les descriptions. Le widget lit ces colonnes mais ne les écrit jamais.
  let formulaMap = null;
  // Colonne affichée des références ({tableId: {colId: colId de la table cible}}), lue avec les types : c'est le réglage « Colonne à afficher » de Grist.
  let visibleMap = null;
  // Libellés des colonnes ({tableId: {colId: libellé}}), lus avec les descriptions : l'annulation les cite (« Statut macro »).
  let labelMap = null;
  // Schéma connu du document : {tableId: Set(colId)}, rempli par loadColumnDescriptions()
  // (mêmes métadonnées, une seule lecture) puis tenu à jour par ensureTable/ensureColumns.
  // Connaissance POSITIVE seulement : une table/colonne présente ici existe, l'absence ne
  // prouve rien (métadonnées illisibles, table créée par ailleurs) — on retombe alors sur
  // la vérification d'origine (listTables / fetchTable). Sert à ne plus relire des tables
  // entières ou refaire un aller-retour uniquement pour constater que tout existe déjà.
  const knownSchema = new Map();
  // Lectures partagées pendant le démarrage (voir openSharedWindow) : plusieurs pages
  // lisaient chacune la table Preferences_Widget en entier (9 lectures au total).
  const sharedFetches = new Map();
  let sharedWindowOpen = false;
  // Lectures partagées au démarrage, QUELLE QUE SOIT la façon de lire (audit M3, 17/12/2026 : Preferences_Widget lue 18 fois, _grist_Tables 7 fois, _grist_Tables_column 7
  // fois pendant l'ouverture, souvent par des appels directs à docApi.fetchTable qui échappent à `getTable(…, { shared: true })`). Pendant la fenêtre de démarrage, ces trois
  // tables (préférences et schéma : petites, lues par presque toutes les pages) ne sont demandées qu'une fois à Grist ; toute écriture vide aussitôt cette mémoire, avant
  // comme après sa réponse (une lecture partie entre-temps n'est jamais gardée). La fenêtre fermée, chaque lecture va chez Grist comme avant.
  const WINDOW_READ_TABLES = new Set(['Preferences_Widget', '_grist_Tables', '_grist_Tables_column']);
  const windowReads = new Map();
  let windowCacheInstalledOn = null;
  function installWindowReadCache(docApi) {
    if (!docApi || windowCacheInstalledOn === docApi || typeof docApi.fetchTable !== 'function' || typeof docApi.applyUserActions !== 'function') return;
    windowCacheInstalledOn = docApi;
    const fetchTable = docApi.fetchTable.bind(docApi);
    const applyUserActions = docApi.applyUserActions.bind(docApi);
    const wrappedFetch = function (name, ...rest) {
      if (!sharedWindowOpen || !WINDOW_READ_TABLES.has(name) || rest.length) return fetchTable(name, ...rest);
      let pending = windowReads.get(name);
      if (!pending) {
        pending = fetchTable(name);
        windowReads.set(name, pending);
        pending.catch(() => { if (windowReads.get(name) === pending) windowReads.delete(name); }); // un échec n'est pas mémorisé
      }
      return pending;
    };
    docApi.fetchTable = Object.assign(wrappedFetch, docApi.fetchTable); // garde les repères des enveloppes d'en dessous (__accessWrapped…) : une seule enveloppe d'accès reste reconnue
    const wrappedApply = function (...args) {
      windowReads.clear();
      const done = () => { windowReads.clear(); };
      let result;
      try { result = applyUserActions(...args); } catch (err) { done(); throw err; }
      Promise.resolve(result).then(done, done);
      return result;
    };
    docApi.applyUserActions = Object.assign(wrappedApply, docApi.applyUserActions);
  }
  // Toute lecture de table passe par là : durée de chaque lecture notée pour le panneau « Diagnostic de chargement » (js/core/perf-trace.js).
  function fetchRaw(name) {
    const read = () => gristInstance.docApi.fetchTable(name);
    const promise = global.PerfTrace ? global.PerfTrace.track('lecture : ' + name, read, global.PerfTrace.cellsOfTable) : read();
    // Une lecture en échec (table absente, refusée) efface ce qu'on croyait savoir ; le diagnostic d'accès note ce que chaque table a rendu
    // (lignes, colonnes reçues) ou la raison de son échec, sans aucun appel de plus (js/core/access-diagnostic.js).
    return promise.then(data => { learnColumns(name, data); if (global.CoreAccess) global.CoreAccess.noteRead(name, data); return data; },
      err => { seenColumns.delete(name); if (global.CoreAccess) global.CoreAccess.noteReadFailure(name, err); throw err; });
  }
  // Une table lue existe et a ces colonnes : connaissance positive, tenue À PART du schéma (knownSchema, que knownColumns() expose tel quel :
  // « null » quand les métadonnées sont illisibles). Sert seulement à ensureTable / ensureColumns : aucune requête pour une table déjà lue,
  // sans attendre la lecture (plus lourde) des métadonnées _grist_Tables_column.
  const seenColumns = new Map();
  // Tables que le dernier chargement n'a pas pu lire (droits d'accès de l'utilisateur, table absente) : {nom → message}. Le widget les traite
  // comme vides ; readFailure() permet à un champ de dire « illisible » au lieu d'afficher un numéro de ligne qu'il ne sait pas résoudre.
  const readFailures = new Map();
  function learnColumns(name, data) {
    if (!data || typeof data !== 'object' || Array.isArray(data) || name.indexOf('_grist_') === 0) return;
    const seen = seenColumns.get(name) || new Set(['id']);
    Object.keys(data).forEach(col => seen.add(col));
    seenColumns.set(name, seen);
  }
  const columnsOf = tableId => knownSchema.get(tableId) || seenColumns.get(tableId);
  const CoreGrist = {
    get gristInstance() { return gristInstance; },
    ready(timeoutMs = 10000) {
      if (readyPromise) return readyPromise;
      readyPromise = (async () => {
        const maxWait = Date.now() + timeoutMs;
        while (!window.grist && Date.now() < maxWait) {
          await new Promise(resolve => setTimeout(resolve, 50));
        }
        if (!window.grist) throw new Error(`Grist API non disponible après ${timeoutMs} ms : le widget n'est pas ouvert dans Grist (ou le script grist-plugin-api.js est bloqué par le réseau ou le navigateur)`);
        await (global.PerfTrace ? global.PerfTrace.track('grist.ready (accès au document)', () => window.grist.ready({ requiredAccess: 'full' })) : window.grist.ready({ requiredAccess: 'full' }));
        gristInstance = window.grist;
        // Identifiant du document (une fois) : toute mémoire du navigateur qui désigne une ligne, un brouillon ou un refus en dépend (CoreUtils.storageGet…).
        if (global.CoreUtils && global.CoreUtils.resolveDocumentKey) await global.CoreUtils.resolveDocumentKey(gristInstance.docApi);
        // Le référentiel UB Invest (Import_Financements) n'est jamais réécrit : refus centralisé, au plus près de Grist, donc valable pour toutes les pages, l'annulation et les widgets imbriqués (js/core/source-guard.js).
        if (global.SourceGuard) global.SourceGuard.install(gristInstance.docApi);
        // Annuler / rétablir (js/core/undo.js) : branché AVANT l'instrumentation d'accès, donc au plus près de Grist ; les refus d'écriture restent annotés par celle-ci.
        if (global.CoreUndo) global.CoreUndo.install(gristInstance.docApi);
        // Chaque lecture / écriture ratée est enregistrée avec son contexte (table, ligne, colonnes) pour expliquer le refus en clair.
        if (global.CoreAccess) global.CoreAccess.instrument(gristInstance.docApi);
        installWindowReadCache(gristInstance.docApi); // au plus près des pages : une lecture déjà faite pendant le démarrage n'est pas redemandée à Grist
        return gristInstance;
      })();
      return readyPromise;
    },
    // `{ shared: true }` : tant que la fenêtre de démarrage est ouverte (openSharedWindow),
    // une seule lecture est faite puis partagée entre tous les appelants (lecture seule :
    // ne pas modifier les lignes renvoyées). Fenêtre fermée, c'est une lecture ordinaire.
    async getTable(name, options) {
      if (!gristInstance) throw new Error('CoreGrist not ready - call ready() first');
      if (options && options.shared && sharedWindowOpen) {
        let pending = sharedFetches.get(name);
        if (!pending) {
          pending = fetchRaw(name).then(toRecords);
          sharedFetches.set(name, pending);
          // Un échec n'est pas mémorisé (ex. table pas encore créée) : l'appelant suivant relit.
          pending.catch(() => { if (sharedFetches.get(name) === pending) sharedFetches.delete(name); });
        }
        return pending;
      }
      const data = await fetchRaw(name);
      return toRecords(data);
    },
    // Message d'erreur de la dernière lecture ratée de cette table ('' si elle a été lue).
    readFailure(name) { return readFailures.get(name) || ''; },
    // true quand la table n'existe PLUS dans le document (supprimée : Antoine, table Notifications, 08/12/2026), par opposition à une table qu'une règle d'accès refuse ou
    // dont la lecture a échoué. Preuve : la lecture a échoué ET soit le schéma lu dans les métadonnées ne la liste pas, soit le message de Grist dit « table inconnue ».
    // Une table absente se traite comme vide, sans alerte : le widget ne la recrée JAMAIS (c'est un choix d'Antoine, pas une panne).
    tableAbsent(name) {
      const failure = readFailures.get(name);
      if (!failure) return false;
      if (knownSchema.size) return !knownSchema.has(name);
      return /table[^.]{0,40}(not found|does not exist|unknown)|unknown table|no such table|KeyError/i.test(failure) && !/blocked|access|denied|forbidden/i.test(failure);
    },
    // Tables lues au démarrage (le « Tester les accès » du diagnostic les relit).
    tableNames() { return TABLE_NAMES.slice(); },
    openSharedWindow() { sharedWindowOpen = true; },
    closeSharedWindow() { sharedWindowOpen = false; sharedFetches.clear(); windowReads.clear(); },
    // À appeler après avoir écrit dans la table (ajout de ligne, de colonne) : la prochaine
    // lecture partagée doit la relire.
    invalidateTable(name) { sharedFetches.delete(name); windowReads.delete(name); },
    // Colonnes connues d'une table (Set) ou null si le schéma n'a pas pu être lu.
    knownColumns(tableId) { return knownSchema.get(tableId) || null; },
    // Identifiants des tables connues (vide si le schéma n'a pas pu être lu : l'appelant retombe sur docApi.listTables()).
    knownTableIds() { return Array.from(knownSchema.keys()); },
    async ensureTable(tableId, columns) {
      if (!gristInstance) throw new Error('CoreGrist not ready - call ready() first');
      if (columnsOf(tableId)) return false;
      const existing = await gristInstance.docApi.listTables();
      if (existing.includes(tableId)) return false;
      await gristInstance.docApi.applyUserActions([['AddTable', tableId, columns.map(({ display, ...col }) => col)]]);
      knownSchema.set(tableId, new Set(['id', ...columns.map(col => col.id)]));
      seenColumns.delete(tableId);
      sharedFetches.delete(tableId);
      await displayNewColumns(tableId, columns);
      return true;
    },
    // Ajoute les colonnes manquantes à une table déjà existante (ensureTable ne
    // crée la table QUE si elle est absente, et ignore les colonnes demandées
    // sinon — nécessaire pour qu'une table Grist partagée entre plusieurs pages,
    // comme Preferences_Widget, puisse grandir au fil des besoins de chacune).
    // Une colonne peut porter `description` : texte posé en métadonnée de la colonne
    // (il alimente les bulles d'aide, cf. HelpTooltip) — au mieux : un échec n'annule
    // jamais la création des colonnes.
    async ensureColumns(tableId, columns) {
      if (!gristInstance) throw new Error('CoreGrist not ready - call ready() first');
      const known = columnsOf(tableId);
      if (known && columns.every(col => known.has(col.id))) return false;
      const existing = await gristInstance.docApi.fetchTable(tableId);
      const existingIds = new Set(Object.keys(existing));
      const missing = columns.filter(col => !existingIds.has(col.id));
      if (!missing.length) { knownSchema.set(tableId, existingIds); seenColumns.delete(tableId); return false; }
      await gristInstance.docApi.applyUserActions(missing.map(col => {
        const { id, description, display, ...colInfo } = col;
        return ['AddColumn', tableId, id, colInfo];
      }));
      missing.forEach(col => existingIds.add(col.id));
      // Une colonne Choice créée avec ses choix : la liste est connue tout de suite (ensureChoices / columnChoices la voient sans relire le schéma).
      if (columnTypeMap) missing.forEach(col => { if (col.type) (columnTypeMap[tableId] = columnTypeMap[tableId] || {})[col.id] = String(col.type); });
      if (choiceOptionsMap) missing.forEach(col => { if (/^Choice/.test(String(col.type)) && col.widgetOptions) (choiceOptionsMap[tableId] = choiceOptionsMap[tableId] || {})[col.id] = String(col.widgetOptions); });
      knownSchema.set(tableId, existingIds);
      seenColumns.delete(tableId);
      sharedFetches.delete(tableId);
      await describeColumns(tableId, missing);
      await displayNewColumns(tableId, missing);
      return true;
    },
    // Change le type d'une colonne existante (ex. liste de choix -> liste de références) : ModifyColumn, puis la colonne affichée d'une colonne référence (`display`), puis la description.
    // Les valeurs déjà écrites ne sont PAS converties par Grist de façon fiable : l'appelant les relit avant et les réécrit après. Lève si Grist refuse (droits de structure).
    async convertColumn(tableId, colId, colInfo) {
      if (!gristInstance) throw new Error('CoreGrist not ready - call ready() first');
      const { id, description, display, ...info } = colInfo;
      await gristInstance.docApi.applyUserActions([['ModifyColumn', tableId, colId, info]]);
      if (columnTypeMap) (columnTypeMap[tableId] = columnTypeMap[tableId] || {})[colId] = String(info.type);
      if (choiceOptionsMap && choiceOptionsMap[tableId]) delete choiceOptionsMap[tableId][colId];
      seenColumns.delete(tableId); sharedFetches.delete(tableId); displayChecked.delete(`${tableId}.${colId}`);
      await describeColumns(tableId, [{ id: colId, description }]);
      await displayNewColumns(tableId, [{ id: colId, type: info.type, display }]);
      return true;
    },
    // La table existe-t-elle dans le document ? Schéma déjà lu d'abord (aucun appel) ; une absence ne prouve rien (métadonnées illisibles, table créée depuis) : on interroge alors
    // Grist. `trustSchema` : au démarrage, quand le schéma a été lu, une table qui n'y figure pas est absente (aucun appel de plus, voir la suite « Démarrage du widget »).
    async tableExists(tableId, options) {
      if (knownSchema.has(tableId)) return true;
      if (options && options.trustSchema && knownSchema.size) return false;
      if (!gristInstance) return false;
      try { return (await gristInstance.docApi.listTables()).includes(tableId); }
      catch (err) { return false; }
    },
    // Le type de cette colonne, tel que Grist le connaît ('Ref:Instances', 'Text'…), ou '' quand les métadonnées n'ont pas pu être lues.
    columnType(tableId, colId) { return (columnTypeMap && columnTypeMap[tableId] && columnTypeMap[tableId][colId]) || ''; },
    // Une colonne référence (Ref:… ou RefList:…) : { table, column } = la table cible et la colonne que Grist affiche pour elle ('' si le réglage n'est pas lu) ; null pour toute autre colonne.
    // Sert à lire un NOM à la place de l'identifiant rendu par l'API (« 11 » au lieu de « Action 1 »).
    refDisplay(tableId, colId) {
      const match = /^Ref(?:List)?:(.+)$/.exec(this.columnType(tableId, colId));
      return match ? { table: match[1], column: (visibleMap && visibleMap[tableId] && visibleMap[tableId][colId]) || '' } : null;
    },
    // Vrai quand la colonne est connue comme une référence (Ref:…) ; faux pour du texte ou quand le type est inconnu.
    isReferenceColumn(tableId, colId) { return /^Ref:/.test(this.columnType(tableId, colId)); },
    // Rapprochement par identifiant (un numéro de ligne écrit en texte) : l'identifiant s'il existe dans la table cible, sinon 0. Pour convertToReference.
    matchById(value, target) { const id = Number(value); return target.ids.has(id) ? id : 0; },
    // Convertit EN PLACE une colonne Texte déjà créée par le widget en référence (règle d'Antoine du 30/11/2026 : une colonne qui désigne une entité est une
    // référence, jamais un libellé). `spec` = {id, type: 'Ref:Table', display?} comme pour ensureColumns. Chaque valeur est rapprochée de la ligne de la table cible par
    // `options.match(valeur, cible)` (cible = {rows, ids}) : l'identifiant de la ligne, ou 0 quand rien ne correspond.
    //  - Par défaut une valeur sans correspondance BLOQUE la conversion (rien n'est écrit, `unmatched` les liste) : une référence ne peut pas garder un texte inconnu.
    //  - `options.lenient` : la valeur sans correspondance est vidée (préférences d'écran : l'oubli est sans conséquence).
    // Une seule tentative par colonne et par session ; jamais d'exception (le widget retombe sur le texte, que tout le code sait encore lire).
    // Rend { status: 'converted' | 'already' | 'blocked' | 'failed' | 'skipped', unmatched?, rows?, error? }.
    async convertToReference(tableId, spec, options = {}) {
      if (!gristInstance) throw new Error('CoreGrist not ready - call ready() first');
      const key = `${tableId}.${spec.id}`;
      if (!isRefType(spec.type)) return { status: 'skipped', reason: 'le type visé n\'est pas une référence' };
      const current = this.columnType(tableId, spec.id);
      if (current === spec.type) return { status: 'already' };
      if (!current) return { status: 'skipped', reason: 'colonne ou métadonnées inconnues' };
      if (!/^(Text|Any)$/.test(current)) return { status: 'skipped', reason: `type ${current} non converti` };
      if (conversionTried.has(key)) return { status: 'skipped', reason: 'déjà essayé dans cette session' };
      conversionTried.add(key);
      try {
        const docApi = gristInstance.docApi;
        const [data, targetData] = await Promise.all([docApi.fetchTable(tableId), docApi.fetchTable(refTarget(spec.type))]);
        const rows = toRecords(data);
        const targetRows = toRecords(targetData);
        const target = { rows: targetRows, ids: new Set(targetRows.map(row => row.id)) };
        const match = options.match || (() => 0);
        const values = [], unmatched = [];
        rows.forEach(row => {
          const old = row[spec.id];
          if (isEmptyCell(old)) { values.push(0); return; }
          const id = Number(match(old, target)) || 0;
          if (!id && !options.lenient && !unmatched.includes(String(old))) unmatched.push(String(old));
          values.push(id);
        });
        if (unmatched.length) return { status: 'blocked', unmatched };
        const actions = [['ModifyColumn', tableId, spec.id, { type: spec.type }]];
        if (rows.length) actions.push(['BulkUpdateRecord', tableId, rows.map(row => row.id), { [spec.id]: values }]);
        await docApi.applyUserActions(actions);
        columnTypeMap[tableId][spec.id] = spec.type;
        sharedFetches.delete(tableId);
        await displayNewColumns(tableId, [spec]);
        return { status: 'converted', rows: values.filter(Boolean).length };
      } catch (err) {
        console.warn(`Conversion de ${key} en référence impossible (droits de structure ?) :`, err.message);
        return { status: 'failed', error: err };
      }
    },
    // Règle l'affichage des colonnes référence DÉJÀ créées qui n'en ont pas (créées avant la règle, ou à la main sans « colonne affichée »). Une fois par
    // session et par colonne ; rend les colId réglés ; lève si Grist refuse (l'appelant fait au mieux).
    async ensureReferenceDisplay(tableId, specs) {
      if (!gristInstance) throw new Error('CoreGrist not ready - call ready() first');
      const known = columnsOf(tableId);
      const pending = specs.filter(spec => isRefType(spec.type) && !displayChecked.has(`${tableId}.${spec.id}`) && (!known || known.has(spec.id)));
      if (!pending.length) return [];
      return applyReferenceDisplay(tableId, pending);
    },
    // À appeler une fois au démarrage (js/app.js) : peuple le cache lu par
    // getColumnDescription(). Ne renvoie rien et n'écrit jamais rien dans Grist ;
    // une erreur (droits, document non-Grist dans les tests) laisse juste le cache
    // vide, chaque bulle d'aide reste alors absente plutôt que de bloquer l'appli.
    async loadColumnDescriptions() {
      if (!gristInstance) throw new Error('CoreGrist not ready - call ready() first');
      try {
        const [tables, cols] = await Promise.all([fetchRaw('_grist_Tables'), fetchRaw('_grist_Tables_column')]);
        const tableIdByRef = new Map();
        tables.id.forEach((ref, i) => tableIdByRef.set(ref, tables.tableId[i]));
        const byTable = {};
        const typeMap = {};
        const choiceMap = {};
        const formulas = {};
        const visible = {};
        const labels = {};
        const colIdByRef = new Map();
        cols.id.forEach((ref, i) => colIdByRef.set(ref, cols.colId[i]));
        const schema = new Map();
        tableIdByRef.forEach(tableId => schema.set(tableId, new Set(['id'])));
        cols.id.forEach((ref, i) => {
          const tableId = tableIdByRef.get(cols.parentId[i]);
          if (tableId) {
            schema.get(tableId).add(cols.colId[i]);
            if (cols.label && cols.label[i]) (labels[tableId] = labels[tableId] || {})[cols.colId[i]] = String(cols.label[i]);
            if (cols.type && cols.type[i]) (typeMap[tableId] = typeMap[tableId] || {})[cols.colId[i]] = String(cols.type[i]);
            if (cols.visibleCol && cols.visibleCol[i] && colIdByRef.get(cols.visibleCol[i])) (visible[tableId] = visible[tableId] || {})[cols.colId[i]] = colIdByRef.get(cols.visibleCol[i]);
            if (cols.widgetOptions && /^Choice/.test(String(cols.type && cols.type[i]))) (choiceMap[tableId] = choiceMap[tableId] || {})[cols.colId[i]] = String(cols.widgetOptions[i] || '');
            if (cols.isFormula && cols.isFormula[i] && cols.formula && String(cols.formula[i] || '').trim()) (formulas[tableId] = formulas[tableId] || {})[cols.colId[i]] = true;
          }
          const description = cols.description ? cols.description[i] : '';
          if (!tableId || !description) return;
          if (!byTable[tableId]) byTable[tableId] = {};
          byTable[tableId][cols.colId[i]] = description;
        });
        columnDescriptions = byTable;
        columnTypeMap = typeMap;
        choiceOptionsMap = choiceMap;
        formulaMap = formulas;
        visibleMap = visible;
        labelMap = labels;
        knownSchema.clear(); seenColumns.clear(); // le schéma lu fait foi
        displayChecked.clear();
        conversionTried.clear();
        schema.forEach((set, tableId) => knownSchema.set(tableId, set));
      } catch (err) {
        console.warn('Chargement des descriptions de colonnes a échoué :', err.message);
        columnDescriptions = {};
        columnTypeMap = null;
        choiceOptionsMap = null;
        formulaMap = null;
        visibleMap = null;
        labelMap = null;
        knownSchema.clear(); seenColumns.clear(); // schéma illisible : retour aux vérifications d'origine
        conversionTried.clear();
      }
    },
    // Met la liste de choix d'une colonne Choice existante à jour (libellé d'étape renommé) : remplace `choices`
    // dans ses options d'affichage et garde le reste (couleurs…). Aucun appel quand la liste est déjà la bonne ou
    // que la colonne n'est pas connue du schéma lu au démarrage (illisible, ou créée depuis avec les bons choix).
    // Au mieux, comme la description des colonnes : un échec (droits) laisse la liste telle quelle.
    async ensureChoices(tableId, colId, choices) {
      if (!gristInstance) throw new Error('CoreGrist not ready - call ready() first');
      const raw = choiceOptionsMap && choiceOptionsMap[tableId] ? choiceOptionsMap[tableId][colId] : undefined;
      if (raw === undefined) return false;
      let options = {};
      try { options = raw ? JSON.parse(raw) : {}; } catch (err) { options = {}; }
      const current = Array.isArray(options.choices) ? options.choices : [];
      if (current.length === choices.length && current.every((choice, i) => choice === choices[i])) return false;
      try {
        const [tables, cols] = await Promise.all([
          gristInstance.docApi.fetchTable('_grist_Tables'),
          gristInstance.docApi.fetchTable('_grist_Tables_column')
        ]);
        const tableRef = tables.id[tables.tableId.indexOf(tableId)];
        const at = cols.id.findIndex((ref, i) => cols.parentId[i] === tableRef && cols.colId[i] === colId);
        if (at === -1) return false;
        const next = JSON.stringify({ ...options, choices: choices.slice() });
        await gristInstance.docApi.applyUserActions([['UpdateRecord', '_grist_Tables_column', cols.id[at], { widgetOptions: next }]]);
        choiceOptionsMap[tableId][colId] = next;
        return true;
      } catch (err) {
        console.warn(`Liste de choix de ${tableId}.${colId} non mise à jour :`, err.message);
        return false;
      }
    },
    // '' quand le schéma n'a pas (encore) été chargé, que la table/colonne est
    // inconnue, ou que la colonne n'a aucune description dans Grist — jamais
    // d'exception : c'est ce qui décide d'afficher ou non l'icône d'aide.
    // Types des colonnes d'une table ({colId: 'Ref:Instances'…}) ou null quand les métadonnées n'ont pas pu être lues.
    columnTypes(tableId) { return (columnTypeMap && columnTypeMap[tableId]) || null; },
    // true seulement quand la colonne est connue comme calculée (formule) ; false quand elle ne l'est pas ou que les métadonnées n'ont pas pu être lues.
    isFormulaColumn(tableId, colId) { return !!(formulaMap && formulaMap[tableId] && formulaMap[tableId][colId]); },
    // Libellé d'une colonne tel qu'il est écrit dans Grist ('' quand il est inconnu).
    columnLabel(tableId, colId) { return (labelMap && labelMap[tableId] && labelMap[tableId][colId]) || ''; },
    // Choix proposés par une colonne Choice (liste vide quand elle est inconnue, illisible ou sans choix).
    columnChoices(tableId, colId) {
      const raw = choiceOptionsMap && choiceOptionsMap[tableId] ? choiceOptionsMap[tableId][colId] : '';
      try { const choices = raw ? JSON.parse(raw).choices : []; return Array.isArray(choices) ? choices.map(String) : []; } catch (err) { return []; }
    },
    getColumnDescription(tableId, colId) {
      return (columnDescriptions && columnDescriptions[tableId] && columnDescriptions[tableId][colId]) || '';
    },
    // Lit toutes les tables du widget en parallèle (une seule vague de requêtes) mais rend la main en deux temps :
    //  - `critical` : seulement les tables demandées (par défaut aucune), dès qu'elles sont lues ;
    //  - `all` : toutes, quand les autres le sont aussi.
    // `Projets` est complétée (alias d'affichage) une seule fois, avec `Annuaire` : lister les deux ensemble dans `critical`.
    loadAllTablesStaged(criticalNames) {
      const reads = {};
      readFailures.clear();
      TABLE_NAMES.forEach(name => {
        reads[name] = this.getTable(name).catch(err => { console.warn(`Table ${name} failed:`, err.message); readFailures.set(name, (err && err.message) || 'lecture refusée'); return []; });
      });
      const settle = async names => {
        const rows = await Promise.all(names.map(name => reads[name]));
        return Object.fromEntries(names.map((name, i) => [name, rows[i]]));
      };
      let projects = null;
      const complete = tables => {
        if (!tables.Projets) return tables;
        if (!projects) projects = mapProjects(tables.Projets, tables.Annuaire || []);
        return Object.assign({}, tables, { Projets: projects });
      };
      const first = (criticalNames || []).filter(name => TABLE_NAMES.includes(name));
      const critical = settle(first).then(complete);
      const all = Promise.all([critical, settle(TABLE_NAMES.filter(name => !first.includes(name)))]).then(([a, b]) => complete(Object.assign({}, a, b)));
      return { critical, all };
    },
    async loadAllTables() {
      return this.loadAllTablesStaged([]).all;
    }
  };
  global.CoreGrist = CoreGrist;
})(window);
