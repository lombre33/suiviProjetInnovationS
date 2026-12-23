/**
 * Page « Import de l'historique financier » (outil one-shot, 18/11/2026). Tableau de contrôle validé par Antoine sur la maquette v6 :
 * une ligne par projet de l'export, une colonne par champ, des cellules colorées (vert = ajouté, bleu = modifié, orange = écart à trancher
 * (Grist ou export : le projet reste « À régler » tant que ce n'est pas fait), rouge = anomalie), un clic sur une valeur pour la changer.
 *
 * Page cachée : pas dans la barre de navigation, on l'ouvre avec Alt+Maj+I (ou ImportHistoriquePage.open()). Les règles sont dans
 * import-historique-logic.js ; cette page lit, affiche, collecte les corrections et écrit.
 *
 * Parcours : lecture du journal Import_Financements (fichier Excel chargé par la page, ou envoi par formulaire) -> rapprochement de chaque
 * projet de l'export avec un projet de Grist -> tableau (rien n'est écrit : chaque cellule montre ce qui sera ajouté ou modifié, et
 * l'écriture reste bloquée tant qu'il y a une anomalie) -> écriture (création des projets et lignes OPE manquants, rattachement) avec un
 * journal Import_Journal qui rend chaque lot annulable.
 *
 * Écrit dans Grist : Lignes_OPE, Projets (seulement ce que décrit import-historique-logic.js) et Import_Journal. Aucun montant.
 * Les filtres ne sont pas retenus par utilisateur : l'outil sert une fois, puis se supprime.
 */
(function (global) {
  'use strict';

  const L = global.ImportHistoriqueLogic;
  const K = global.ImportLotsLogic;
  const F = global.ImportForm;
  const D = global.ImportDetailLogic;
  const esc = value => CoreUtils.escapeHtml(value);
  const $ = id => document.getElementById(id);
  const trimEnd = value => (value == null ? '' : String(value)).replace(/\s+$/g, '');
  const FILTERS = [['all', 'Tous'], ['todo', 'À régler'], ['later', 'Plus tard'], ['rat', 'Rattachements'], ['mod', 'Modifications'], ['add', 'Ajouts'], ['same', 'Inchangés'], ['skip', 'Écartés']];
  const ROW_LABEL = { add: 'Ajout', mod: 'Modification', same: 'Inchangé', tbd: 'À confirmer', skip: 'Écarté' };
  const ROW_CLASS = { add: 'is-add', mod: 'is-mod', same: 'is-same', tbd: 'is-bad', skip: 'is-skip' };
  // Les dates de l'import (07/12/2026, Antoine, règle définitive après deux essais jugés « pas clairs du tout » : « date début projet (opérationnel) : on s'en contre-fout, jamais traité par notre widget ;
  // date début : récupérer sur l'instance ; date d'ouverture de l'OPE : stockée dans la table OPE »). Trois dates, trois noms, jamais un autre : « Début (instance) » (la date de la séance rattachée, une
  // information : aucun choix, aucune fenêtre), « Ouverture OPE » (UB Invest, écrite dans `Lignes_OPE`, colonne facultative) et « Fin OPE » (UB Invest, écrite dans `Lignes_OPE`). `Projets.Date_debut_Projet`,
  // `Date_de_fin_Projet` et `Date_limite_financement` ne sont jamais écrites par l'import ; la date limite se voit dans une colonne facultative.
  const DATE_WORDS = {
    start: { head: 'Début (instance)', help: 'Début (instance) : la date de la séance d\'instance rattachée au projet (colonne Instance), son début. Rien à choisir ici : pour la changer, change l\'instance. L\'import ne touche jamais à « Date_debut_Projet » (le début opérationnel).' },
    end: { head: 'Fin OPE', help: 'Fin OPE : la date de fin de l\'OPE dans UB Invest, la seule fin que l\'import écrit (sur la ligne OPE). La date limite de financement de la fiche projet n\'est jamais modifiée : elle s\'affiche dans la colonne facultative « Date limite de financement ». La fin opérationnelle du projet n\'est pas prise en compte.' }
  };
  const COLUMNS = [['name', L.NAME_LABEL], ['acr', L.ACRONYM_LABEL], ['prog', 'Programme'], ['start', 'Début (instance)'], ['end', 'Fin OPE'], ['stat', 'Statut du projet'], ['inst', 'Instance'], ['dec', 'N° décision']];
  // La colonne « Instance » n'apparaît que quand l'export donne une instance (un export d'avant n'a pas la colonne : le tableau reste comme avant).
  const activeColumns = () => COLUMNS.filter(([kind]) => (kind !== 'inst' || !!(state.table && state.table.instance && state.table.instance.shown)) && (kind !== 'dec' || !!(state.table && state.table.decisions && state.table.decisions.shown)));
  const TABLE_MAX_AGE_MS = 10 * 60 * 1000;

  // Mode réduit (30/11/2026, Antoine : « que ça ne prenne pas 1/3 de l'écran avant le tableau quand je fais mes reprises ») : en-tête du widget, puces et ligne de comptage
  // disparaissent, il ne reste que la barre et le tableau. Retenu dans ce navigateur (une préférence d'affichage, rien à écrire dans Grist).
  const COMPACT_KEY = 'suiviProjetInnovationS:importReduit';
  const readCompact = () => { try { return localStorage.getItem(COMPACT_KEY) === '1'; } catch (err) { return false; } };
  // Filtre « Financeur » de la barre (30/11/2026, Antoine : le programme commence en 2022-2023 et l'export contient des OPE plus anciennes, sans doute Idex) : même principe,
  // une préférence d'affichage retenue dans ce navigateur. Rien n'est exclu de l'écriture : il ne fait que réduire la liste.
  const BAILLEUR_FILTER_KEY = 'suiviProjetInnovationS:importFinanceur'; // ancien filtre propre à l'import (08/12/2026 : remplacé par le financeur du sous-header) ; la clé n'est plus que nettoyée
  // Colonnes facultatives (01/12/2026, Antoine : « le tableau d'import doit proposer une colonne pour chaque élément importé, pour la transparence et la clarté » ; menu « Colonnes ») :
  // Description et commentaire d'UB Invest, commentaire de la ligne OPE (ce qui sera écrit), bailleur, montants. Rien n'est affiché d'office (la page reste aussi légère qu'avant) ;
  // le choix est retenu dans ce navigateur. Chaque case montre deux lignes au plus (un clic la déplie en entier) et se pose À DROITE de « Lignes OPE · structure » : les colonnes
  // habituelles gardent leur place.
  const COLS_KEY = 'suiviProjetInnovationS:importColonnes';
  const EXTRA_COLUMNS = [
    ['desc', 'Description UB Invest', 230, 'La description du projet, lue dans UB Invest.'],
    ['cmt', 'Commentaire UB Invest', 230, 'Le commentaire de la partie finance d\'UB Invest, par OPE.'],
    ['note', 'Commentaire ligne OPE', 250, 'Ce qui sera écrit dans « Commentaire ligne OPE » de Projets : ton commentaire et la note des dates qui ne collent pas.'],
    ['bail', 'Bailleur', 150, 'Le financeur de chaque OPE d\'après UB Invest, et ce qui sera noté sur la ligne OPE.'],
    ['amt', 'Montants', 270, 'Attribué, consommé et disponible de chaque OPE, et ce qui change dans Lignes_OPE.'],
    ['lib', 'Libellé OPE', 250, 'Le libellé de l\'opération et la ligne budgétaire de chaque OPE d\'après UB Invest, et ce qui sera écrit dans Lignes_OPE (colonnes « Libellé de l\'opération » et « Ligne budgétaire »).'],
    ['part', 'Budget du projet', 250, 'La part de ce projet dans chaque OPE d\'après UB Invest, année par année : écrite « sans masse » dans la fiche projet (colonne « Sans masse »). Rien n\'est deviné : tu la répartis ensuite entre Fonctionnement, Investissement et Personnel.'],
    ['open', 'Ouverture OPE', 150, 'La date d\'ouverture de chaque OPE dans UB Invest, qui sera écrite dans « Date d\'ouverture de l\'OPE » de la ligne OPE (Lignes_OPE).'],
    ['limit', 'Date limite de financement', 190, 'La date limite saisie dans la fiche projet : l\'import ne la modifie jamais. Elle diffère de la fin de l\'OPE (colonne « Fin OPE »), notamment en cas de renouvellement.']
  ];
  const LINES_WIDTH = 340; // « Lignes OPE · structure » garde une largeur confortable quand des colonnes facultatives font défiler le tableau (852 px = colonnes fixes, 980 avec Instance)
  const EXTRA_IDS = new Set(EXTRA_COLUMNS.map(item => item[0]));
  // Tri et filtres par colonne du tableau de review (03/12/2026, Antoine : « un moyen de filtrer par colonne et de trier sur le tableau de review »). Une préférence d'affichage retenue dans ce navigateur
  // (donc par utilisateur), comme les colonnes : rien n'est exclu de l'écriture, le tableau est seulement réduit ou rangé autrement. Les filtres retiennent les valeurs MASQUÉES : une valeur nouvelle d'un
  // prochain import s'affiche d'office, jamais cachée par un vieux filtre.
  const VIEW_KEY = 'suiviProjetInnovationS:importTri';
  const VIEW_COLS = ['status', 'name', 'acr', 'prog', 'start', 'end', 'stat', 'inst', 'dec', 'amount', 'lines'];
  function readView() {
    const view = { sort: null, hide: {} };
    try {
      const saved = JSON.parse(localStorage.getItem(VIEW_KEY) || '{}');
      if (saved && saved.sort && VIEW_COLS.includes(saved.sort.col) && (saved.sort.dir === 'asc' || saved.sort.dir === 'desc')) view.sort = { col: saved.sort.col, dir: saved.sort.dir };
      Object.keys((saved && saved.hide) || {}).forEach(col => { if (VIEW_COLS.includes(col) && Array.isArray(saved.hide[col]) && saved.hide[col].length) view.hide[col] = new Set(saved.hide[col].map(String)); });
    } catch (err) { /* stockage bloqué ou illisible : pas de tri ni de filtre */ }
    return view;
  }
  const saveView = () => {
    try {
      const hide = {}; Object.keys(state.colHide).forEach(col => { if (state.colHide[col].size) hide[col] = Array.from(state.colHide[col]); });
      if (state.sort || Object.keys(hide).length) localStorage.setItem(VIEW_KEY, JSON.stringify({ sort: state.sort, hide })); else localStorage.removeItem(VIEW_KEY);
    } catch (err) { /* stockage bloqué : valable pour cette séance */ }
  };
  const readCols = () => { try { const list = JSON.parse(localStorage.getItem(COLS_KEY) || '[]'); return new Set(Array.isArray(list) ? list.filter(id => EXTRA_IDS.has(id)) : []); } catch (err) { return new Set(); } };
  const saveCols = () => { try { if (state.cols.size) localStorage.setItem(COLS_KEY, JSON.stringify(Array.from(state.cols))); else localStorage.removeItem(COLS_KEY); } catch (err) { /* stockage bloqué : valable pour cette séance seulement */ } };
  const extraColumns = () => EXTRA_COLUMNS.filter(item => state.cols.has(item[0]));
  const state = freshState();
  function freshState() {
    return {
      compact: readCompact(), dosOpen: new Map(), cols: readCols(), sort: readView().sort, colHide: readView().hide, colMenu: null, colsMenu: false, xOpen: new Set(), scope: null, writeScope: null, dossier: null, embed: null, embedKey: '', embedDismissed: null, bulk: null, phase: 'idle', error: '', rows: [], lines: [], ignored: 0, total: 0, issues: [], entries: [], orphans: [], ctx: null, matches: new Map(),
      decisions: new Map(), edits: new Map(), table: null, editing: null, applyAll: true, ack: false, nextBad: 0,
      filter: 'all', search: '', detail: [], totals: null, journal: [], lots: [], tables: {}, info: null, readAt: 0, writing: false,
      result: null, undo: null, openBoxes: new Set(), recapKey: null, _refocus: null, setAside: 0, discovered: [], form: null, formError: '', formAccept: false, formBusy: false, fd: null, fdAck: false, fdEdit: null, fdSearch: '', fdProjects: new Set(), fdCommentError: null, fdMasseError: null, rangsFor: null, rangsJournal: null, rangsFound: null,
      prepared: [], preparedHidden: false, preparedDetail: false, preparedTimer: null, hist: { past: [], future: [] }, flash: '', flashTimer: null, tools: false, confirmWrite: false, formSync: null, upload: null, removing: null, clearing: false, showKids: true, tab: 'ubinvest', bilan: null, bilanOpen: false, bilanPop: false, draft: { rowId: null, saved: '', timer: null, error: '', confirm: false }
    };
  }
  // Repart de zéro (utilisé par les tests ; l'application, elle, ne l'appelle jamais : un rechargement garde le brouillon).
  // `keepColumns` : garde le choix de colonnes retenu dans le navigateur (les tests y simulent le rechargement de la page).
  function resetState(options) {
    releaseEmbed();
    clearTimeout(state.draft && state.draft.timer); clearTimeout(state.preparedTimer); clearTimeout(state.flashTimer);
    try { CoreUtils.storageRemove('suiviProjetInnovationS:importBrouillon'); CoreUtils.storageRemove('suiviProjetInnovationS:importBilan'); localStorage.removeItem(BAILLEUR_FILTER_KEY); if (!(options && options.keepColumns)) localStorage.removeItem(COLS_KEY); } catch (err) { /* stockage bloqué */ }
    Object.assign(state, freshState());
  }

  const FR_NUMBER = new Intl.NumberFormat('fr-FR'); // un seul formateur (toLocaleString('fr-FR') en recrée un à chaque appel : coûteux sur des milliers de cellules)
  const money = n => FR_NUMBER.format(Math.round((Number(n) || 0) * 100) / 100);
  const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
  // Un bouton grisé dit toujours pourquoi : la raison vide = le bouton répond.
  const offAttrs = reason => (reason ? ` disabled title="${esc(reason)}"` : '');
  const ACK_FIRST = 'Cocher d\'abord « J\'ai relu le tableau »', FD_FIRST = 'Cocher d\'abord « J\'ai relu les changements »', FORM_FIRST = 'Cocher d\'abord la case au-dessus';
  const dateFr = iso => String(iso).split('-').reverse().join('/');
  const shownValue = (kind, value) => ((kind === 'start' || kind === 'end') && value ? dateFr(value) : value);

  // ----------------------------------------------------------------------------------------------------------
  // Lecture
  // ----------------------------------------------------------------------------------------------------------

  async function readTable(name) { try { return await CoreGrist.getTable(name); } catch (err) { return null; } }

  // Les colonnes de Projets : le schéma lu par le widget ; à défaut (métadonnées illisibles), celles que la table lue a rendues (toutes les colonnes de chaque ligne) ; sinon inconnues.
  function projectColumnSet(rows) {
    const known = CoreGrist.knownColumns('Projets');
    if (known) return known;
    const first = (rows || state.tables.Projets || [])[0];
    return first ? new Set(Object.keys(first)) : null;
  }
  async function readGrist() {
    await CoreGrist.ready();
    // Séances (Suivi_Instance) et instances (Instances) : pour rapprocher l'instance et la date de l'export ; une table illisible (null) coupe seulement cette fonction.
    // Décisions d'instances (Suivi_Descisions_Instances, 14/12/2026) : le N° de décision d'UB Invest rattaché au projet ; table illisible = la colonne « N° décision » n'existe pas.
    const [projets, lignes, programmes, structures, detail, journal, lots, seances, instanceTypes, grandsProgrammes, decisions] = await Promise.all(
      ['Projets', 'Lignes_OPE', 'Programmes', 'Structures', L.DETAIL_TABLE, L.JOURNAL_TABLE, L.LOTS_TABLE, 'Suivi_Instance', 'Instances', L.BAILLEUR_TABLE, L.DECISION_TABLE].map(readTable));
    state.tables = { Projets: projets || [], Lignes_OPE: lignes || [], Programmes: programmes || [], Structures: structures || [], [L.DETAIL_TABLE]: detail || [], Suivi_Instance: seances || [], Instances: instanceTypes || [], [L.BAILLEUR_TABLE]: grandsProgrammes || [], [L.DECISION_TABLE]: decisions || [] };
    state.detail = detail || [];
    state.journal = journal || [];
    state.lots = lots || [];
    state.ctx = L.buildContext({
      projets: projets || [], lignes: lignes || [], programmes: programmes || [], structures: structures || [],
      isFormula: (table, col) => CoreGrist.isFormulaColumn(table, col),
      hasColumn: (table, col) => { const known = CoreGrist.knownColumns(table); return !known || known.has(col); },
      statusChoices: CoreGrist.columnChoices('Projets', 'Statut_operationnel_projet'),
      typeChoices: CoreGrist.columnChoices('Projets', 'Type_projet'),
      withAmounts: true, withInfo: true, withShare: !!(global.CoreOpes && global.CoreOpes.shareRule && global.CoreOpes.shareRule.validated), projectColumns: () => projectColumnSet(projets), withTexts: true, withBailleur: true, grandsProgrammes: grandsProgrammes || [],
      seances: seances || [], instanceTypes: instanceTypes || [], withInstance: !!seances, decisions: decisions || [], withDecisions: !!decisions
    });
    state.readAt = Date.now();
  }

  // ----------------------------------------------------------------------------------------------------------
  // Brouillon de tri (24/11/2026, demande d'Antoine) : les choix et corrections faits dans le tableau (décisions de rapprochement, valeurs prises
  // ou corrigées) sont enregistrés automatiquement TANT QUE « Écrire » n'a pas été cliqué, pour trier 94 projets en plusieurs séances. Une seule ligne
  // de Import_Brouillon dans Grist (retrouvée d'un navigateur ou d'un poste à l'autre), plus une copie locale écrite aussitôt : un rechargement
  // lancé juste après un clic peut couper l'écriture dans Grist, la copie la plus récente fait alors foi. Rien d'autre n'est écrit tant que
  // tu n'as pas validé : le brouillon ne touche ni Projets, ni Lignes_OPE.
  // ----------------------------------------------------------------------------------------------------------
  const DRAFT_TABLE = 'Import_Brouillon';
  const DRAFT_COLUMNS = [{ id: 'Contenu', type: 'Text', label: 'Choix en cours' }, { id: 'Nb_choix', type: 'Int', label: 'Nombre de choix' }, { id: 'Modifie_le', type: 'DateTime:Europe/Paris', label: 'Modifié le' }];
  const DRAFT_STORAGE_KEY = 'suiviProjetInnovationS:importBrouillon';
  const DRAFT_DELAY_MS = 600;
  const draftCount = () => state.edits.size + state.decisions.size;
  const draftJson = () => (draftCount() ? JSON.stringify({ v: 1, edits: Array.from(state.edits), decisions: Array.from(state.decisions) }) : '');
  function readLocalDraft() {
    try { const raw = JSON.parse(CoreUtils.storageGet(DRAFT_STORAGE_KEY) || 'null'); if (raw && typeof raw.json === 'string') return { json: raw.json, at: Number(raw.at) || 0 }; }
    catch (err) { /* copie illisible ou stockage bloqué : comme s'il n'y en avait pas */ }
    return null;
  }
  function writeLocalDraft(json) {
    try { CoreUtils.storageSet(DRAFT_STORAGE_KEY, JSON.stringify({ json, at: Math.floor(Date.now() / 1000) })); }
    catch (err) { /* navigation privée / stockage bloqué : le brouillon ne sera que dans Grist */ }
  }
  // Écrit le brouillon dans Grist s'il a changé depuis la dernière écriture. Au mieux : un échec est dit dans la page, jamais bloquant.
  async function flushDraft() {
    const d = state.draft;
    clearTimeout(d.timer); d.timer = null;
    const json = draftJson();
    if (json === d.saved) return true;
    if (!CoreGrist.gristInstance) return false;
    try {
      const fields = { Contenu: json, Nb_choix: draftCount(), Modifie_le: Math.floor(Date.now() / 1000) };
      if (d.rowId) await CoreGrist.gristInstance.docApi.applyUserActions([['UpdateRecord', DRAFT_TABLE, d.rowId, fields]]);
      else {
        const result = await CoreGrist.gristInstance.docApi.applyUserActions([['AddRecord', DRAFT_TABLE, null, fields]]);
        d.rowId = Array.isArray(result && result.retValues) ? result.retValues[0] : null;
      }
      d.saved = json; d.error = '';
      return true;
    } catch (err) {
      d.error = CoreUtils.failureReason(err, { what: 'enregistrement du brouillon de tri', table: DRAFT_TABLE });
      console.warn('Import : brouillon non enregistré dans Grist :', err);
      return false;
    }
  }
  // Appelée à chaque changement du tableau : copie locale tout de suite, Grist après une courte pause (une rafale de clics = une écriture).
  function scheduleDraft() {
    const d = state.draft, json = draftJson();
    if (json === d.saved && !d.timer) return;
    writeLocalDraft(json);
    clearTimeout(d.timer);
    d.timer = setTimeout(() => { flushDraft().then(() => { if (!state.draft.timer) render(); }); }, DRAFT_DELAY_MS);
  }
  // Au chargement d'une séance neuve (rien en mémoire) : reprend le brouillon le plus récent, celui de Grist ou la copie locale.
  async function restoreDraft() {
    if (draftCount()) return;
    const d = state.draft;
    let remote = null;
    try {
      CoreGrist.invalidateTable(DRAFT_TABLE);
      const rows = (await readTable(DRAFT_TABLE)) || [];
      const row = rows[rows.length - 1];
      if (row) { d.rowId = row.id; remote = { json: String(row.Contenu || ''), at: Number(row.Modifie_le) || 0 }; d.saved = remote.json; }
    } catch (err) { console.warn('Import : brouillon de Grist illisible :', err); }
    const local = readLocalDraft();
    const chosen = local && (!remote || local.at >= remote.at) ? local : remote;   // à égalité à la seconde, la copie locale est au moins aussi récente (écrite à chaque changement, Grist après une pause)
    if (!chosen || !chosen.json) return;
    try {
      const data = JSON.parse(chosen.json);
      if (!data || !Array.isArray(data.edits) || !Array.isArray(data.decisions)) return;
      state.edits = new Map(data.edits); state.decisions = new Map(data.decisions);
      state.result = { kind: 'info', floating: true, message: `Brouillon retrouvé : ${plural(draftCount(), 'choix ou correction', 'choix ou corrections')} de ta dernière séance. Rien n'est écrit dans Projets ni Lignes_OPE tant que tu n'as pas cliqué sur « Écrire ».` };
    } catch (err) { console.warn('Import : brouillon illisible, ignoré :', err); }
  }
  async function clearDraft() {
    recordChoices('tous les choix de tri (« Repartir de zéro »)', () => { state.edits = new Map(); state.decisions = new Map(); });
    state.ack = false; state.draft.confirm = false;
    if (state.entries.length) recompute();
    writeLocalDraft('');
    await flushDraft();
    render();
    flash('Choix de tri oubliés. Ctrl+Z les rétablit.');
  }
  // Menu ⋯ Outils : « Repartir de zéro » et sa confirmation. La ligne d'état garde le nombre de choix enregistrés et, surtout, l'échec d'enregistrement.
  function draftMenuHtml() {
    const n = draftCount(), d = state.draft;
    if (!n) return '';
    if (d.confirm) return `<div class="ih-menu-confirm"><span class="ih-warn-inline">Oublier ces ${plural(n, 'choix', 'choix')} de tri ?</span> ${confirmBtns(dangerBtn('id="ih-draft-clear-confirm"', `Oui, oublier ces ${n} choix`), keepBtn('id="ih-draft-clear-cancel"', 'Garder'))}</div>`;
    return `<button type="button" class="ih-item" id="ih-draft-clear" title="Efface les choix de tri enregistrés automatiquement (rien n'est écrit dans Grist)">Repartir de zéro<span class="ih-muted">${plural(n, 'choix', 'choix')}</span></button>`;
  }
  function draftNoteHtml() {
    const n = draftCount(), d = state.draft;
    const warn = d.error ? ` <span class="ih-warn-inline" role="alert">⚠ non enregistré dans Grist : ${esc(d.error)} (copie gardée dans ce navigateur) <button type="button" class="ih-linkbtn" id="ih-draft-retry">Réessayer</button></span>` : '';
    return (n ? ` · <span class="ih-muted ih-choices" title="Enregistrés automatiquement dans Grist (table ${DRAFT_TABLE}) jusqu'à « Écrire »">${plural(n, 'choix', 'choix')}<span class="ih-wide-only"> ${n > 1 ? 'enregistrés' : 'enregistré'}</span></span>` : '') + warn;
  }

  // Le tableau se déduit de ce qui est lu, des décisions de rapprochement et des valeurs corrigées : recalculé à chaque correction.
  // Un dossier d'UB Invest SANS N° OPE (Antoine, 10/12/2026 : « Suivi zoonoses » absent de Grist alors que le projet existe) n'est pas dans le tableau de l'import (il n'a rien à rattacher par N° OPE) : le Contrôle de gestion
  // peut pourtant lui prêter sa ligne (embedRow) pour choisir le projet de Grist. Le tableau ne contient alors que cette ligne ; elle n'est JAMAIS écrite par « Écrire » (planFromTable), son choix s'écrit tout de suite (linkProjectNow).
  function bareDossier(key) {
    if (!state.bareLines || !state.bareLines.length || !state.entries) return null;
    if (!state.bareCache) {
      const grouped = L.groupProjects(state.bareLines, L.checkLines(state.bareLines));
      const entries = grouped.entries.filter(entry => entry.opes.length && entry.opes.every(ope => !ope.key) && !state.entries.some(other => other.key === entry.key));
      entries.forEach(entry => { entry.bare = true; });
      const matches = L.matchAll(state.entries.concat(entries), state.ctx);
      state.bareCache = new Map(entries.map(entry => [entry.key, { entry, match: matches.get(entry.key) }]));
    }
    return state.bareCache.get(key) || null;
  }
  function recompute() {
    const bare = state.embed && state.embed.bareKey ? bareDossier(state.embed.bareKey) : null;
    state.table = bare
      ? L.buildTable({ entries: [bare.entry], matches: new Map([[bare.entry.key, bare.match]]), decisions: state.decisions, edits: state.edits, ctx: state.ctx, now: Date.now() })
      : L.buildTable({ entries: state.entries, matches: state.matches, decisions: state.decisions, edits: state.edits, ctx: state.ctx, now: Date.now(), scope: state.writeScope });
    scheduleDraft();
    notifyEmbed();
  }

  // ----------------------------------------------------------------------------------------------------------
  // Annuler / rétablir (30/11/2026, demande urgente d'Antoine : un mauvais clic l'a obligé à « tout vider »). Chaque correction ou choix du tableau
  // (valeur d'une cellule, nature, statut, projet relié, conflit, « appliquer aux autres », oubli des choix) est une étape ; Ctrl+Z annule la dernière,
  // Ctrl+Y ou Ctrl+Maj+Z la rétablit, sur 100 étapes. Seuls les choix de tri sont concernés (rien n'est écrit dans Grist avant « Écrire ») : on garde
  // une copie des deux tables de choix (state.edits, state.decisions) avant chaque changement. La pile vit le temps de la séance ; « Écrire » la vide.
  // ----------------------------------------------------------------------------------------------------------
  const HIST_MAX = 100;
  const cloneChoices = () => ({ edits: new Map(state.edits), decisions: new Map(Array.from(state.decisions, ([key, value]) => [key, value && typeof value === 'object' ? Object.assign({}, value) : value])) });
  const choicesKey = choices => JSON.stringify([Array.from(choices.edits), Array.from(choices.decisions)]);
  const histEmpty = () => ({ past: [], future: [] });
  // Exécute `change` (qui modifie edits / decisions) ; si quelque chose a bougé, l'état d'avant devient une étape annulable et « rétablir » repart de zéro.
  function recordChoices(label, change) {
    const before = cloneChoices(), key = choicesKey(before);
    const result = change();
    if (choicesKey(cloneChoices()) !== key) {
      state.hist.past.push({ label, snap: before });
      if (state.hist.past.length > HIST_MAX) state.hist.past.shift();
      state.hist.future = [];
    }
    return result;
  }
  // Libellé d'une étape pour le message et l'infobulle : « Programme de « Projet X » ».
  function choiceLabel(editor) {
    const id = editor.getAttribute('data-ih-in') || '', type = editor.getAttribute('data-ih-type') || '', key = editor.getAttribute('data-ih-row') || id.split('|')[0];
    const row = state.table && state.table.rows.find(item => item.key === key), name = row ? ` de « ${row.entry.name} »` : '';
    if (type === 'status' || type === 'other') return 'statut' + name;
    if (type === 'conflict') return 'choix d\'une OPE déjà reliée' + name;
    if (type === 'insttype') return 'instance de Grist' + name;
    if (type === 'kind') return 'nature d\'une décision' + name;
    const kind = id.split('|')[1];
    return (L.KIND_LABEL[kind] ? L.KIND_LABEL[kind].toLowerCase() : 'valeur') + name;
  }
  // Message de quelques secondes à la place de la note du pied de page (sans nouvelle ligne) ; sur une page sans pied de page, dans le bandeau de résultat.
  const FLASH_MS = 4500;
  function flash(text) {
    clearTimeout(state.flashTimer);
    const note = document.querySelector('#ih-root .ih-actions-bar .ih-note');
    if (!note) { state.result = { kind: 'info', message: text }; render(); return; }
    state.flash = text; note.textContent = text; note.title = text; note.classList.add('is-flash'); note.classList.remove('visually-hidden');
    state.flashTimer = setTimeout(() => {
      state.flash = '';
      const el = document.querySelector('#ih-root .ih-actions-bar .ih-note');
      if (el) { el.innerHTML = restNote(); el.removeAttribute('title'); el.classList.remove('is-flash'); el.classList.toggle('visually-hidden', !state.embed); }
    }, FLASH_MS);
  }
  function stepHistory(direction) {
    const from = direction === 'undo' ? state.hist.past : state.hist.future, to = direction === 'undo' ? state.hist.future : state.hist.past;
    if (!from.length) { flash(direction === 'undo' ? 'Rien à annuler.' : 'Rien à rétablir.'); return false; }
    const item = from.pop();
    to.push({ label: item.label, snap: cloneChoices() });
    state.edits = new Map(item.snap.edits);
    state.decisions = new Map(Array.from(item.snap.decisions, ([key, value]) => [key, value && typeof value === 'object' ? Object.assign({}, value) : value]));
    state.editing = null; state.removing = null; state.ack = false;
    if (state.entries.length) recompute(); else scheduleDraft();
    render();
    flash(`${direction === 'undo' ? '↶ Annulé' : '↷ Rétabli'} : ${item.label}.`);
    return true;
  }
  // Ctrl+Z / Ctrl+Y / Ctrl+Maj+Z (Cmd sur Mac) sur la page d'import ; un champ de texte garde son propre annuler (la saisie en cours).
  function onHistoryKey(event) {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    const k = String(event.key || '').toLowerCase();
    const direction = k === 'z' ? (event.shiftKey ? 'redo' : 'undo') : k === 'y' && !event.shiftKey ? 'redo' : null;
    if (!direction) return;
    const view = $('view-import-historique');
    if (!state.embed && (!view || view.classList.contains('hidden')) || state.tab !== 'ubinvest' || state.phase !== 'ready' || state.writing || state.confirmWrite) return;
    const target = event.target;
    if (target && target.matches && target.matches('textarea, [contenteditable="true"], input:not([type="checkbox"]):not([type="radio"]):not([type="button"])')) return;
    event.preventDefault();
    stepHistory(direction);
  }

  function analyse() {
    // Un envoi refusé ou annulé, l'essai et un envoi incomplet ne comptent pas (ImportLotsLogic.activeRows).
    const active = K.activeRows(state.rows, state.lots);
    const versions = L.latestVersions(active);
    state.bareLines = versions.bare || []; state.bareCache = null; // les dossiers sans N° OPE : hors du tableau, prêtés seulement au Contrôle de gestion (bareDossier)
    state.lines = versions.lines; state.ignored = versions.ignored; state.total = state.rows.length; state.setAside = state.rows.length - active.length;
    state.issues = L.checkLines(state.lines);
    const grouped = L.groupProjects(state.lines, state.issues);
    state.entries = grouped.entries; state.orphans = grouped.orphans;
    state.matches = L.matchAll(state.entries, state.ctx);
    state.totals = L.checkTotals(state.lines, state.entries, state.detail);
    recompute();
  }

  // Ce dont l'outil a besoin dans Grist, créé à l'ouverture : le journal Import_Financements (colonnes de l'export) et Import_Journal.
  // Seul ce qui manque est ajouté ; rien d'existant n'est modifié.
  async function prepare() {
    await CoreGrist.ready();
    const done = [];
    if (await CoreGrist.ensureTable(L.SOURCE_TABLE, L.SOURCE_COLUMNS)) done.push(`table ${L.SOURCE_TABLE} (${L.SOURCE_COLUMNS.length} colonnes)`);
    else if (await CoreGrist.ensureColumns(L.SOURCE_TABLE, L.SOURCE_COLUMNS)) done.push(`colonnes ajoutées à ${L.SOURCE_TABLE}`);
    if (await CoreGrist.ensureTable(L.JOURNAL_TABLE, L.JOURNAL_COLUMNS)) done.push(`table ${L.JOURNAL_TABLE}`);
    else await CoreGrist.ensureColumns(L.JOURNAL_TABLE, L.JOURNAL_COLUMNS);
    if (await CoreGrist.ensureTable(L.LOTS_TABLE, L.LOTS_COLUMNS)) done.push(`table ${L.LOTS_TABLE}`);
    else await CoreGrist.ensureColumns(L.LOTS_TABLE, L.LOTS_COLUMNS);
    if (await CoreGrist.ensureTable(DRAFT_TABLE, DRAFT_COLUMNS)) done.push(`table ${DRAFT_TABLE}`);
    else await CoreGrist.ensureColumns(DRAFT_TABLE, DRAFT_COLUMNS);
    if (done.length) state.prepared = state.prepared.concat(done);
  }

  // Un lot « Chargement antérieur aux lots » marqué Valide à tort (un seul projet écrit lors d'un test suffisait) repasse à valider : sans cela la file
  // d'attente ne le voit pas. Au mieux, une seule fois (le statut corrigé n'est plus candidat).
  async function repairLegacyLots() {
    const plan = L.planLegacyRepair(state.rows, state.lots, state.journal);
    if (!plan.actions.length) return;
    try {
      await CoreGrist.gristInstance.docApi.applyUserActions(plan.actions);
      CoreGrist.invalidateTable(L.LOTS_TABLE);
      state.lots = (await readTable(L.LOTS_TABLE)) || [];
      state.prepared = state.prepared.concat(['lot « Chargement antérieur aux lots » remis à valider (il était marqué Validé sans être écrit)']);
    } catch (err) { console.warn('Import historique : correction du statut du chargement antérieur impossible :', err); }
  }

  // Lignes d'un chargement d'avant les lots (colonne Lot vide) : rattachées à un lot « Reprise unique » créé ici, une seule fois.
  // Au mieux : un échec laisse la page utilisable (les lignes restent sans lot, l'outil les traite quand même).
  async function adoptLegacyRows() {
    const plan = L.planLegacyLot(state.rows, state.lots, state.journal, new Date());
    if (!plan) return;
    try {
      const actions = [];
      if (plan.create) actions.push(['AddRecord', L.LOTS_TABLE, null, plan.create]);
      for (let i = 0; i < plan.ids.length; i += L.CHUNK) plan.ids.slice(i, i + L.CHUNK).forEach(id => actions.push(['UpdateRecord', L.SOURCE_TABLE, id, { Lot: plan.lot }]));
      for (let i = 0; i < actions.length; i += L.CHUNK) await CoreGrist.gristInstance.docApi.applyUserActions(actions.slice(i, i + L.CHUNK));
      CoreGrist.invalidateTable(L.SOURCE_TABLE); CoreGrist.invalidateTable(L.LOTS_TABLE);
      state.rows = await CoreGrist.getTable(L.SOURCE_TABLE);
      state.lots = (await readTable(L.LOTS_TABLE)) || [];
    } catch (err) { console.warn('Import historique : rattachement des anciennes lignes à un lot impossible :', err); }
  }

  // Formulaire du script (js/pages/import-form.js) : état lu dans les métadonnées de Grist. Au mieux : une lecture refusée est dite, jamais devinée
  // (créer un formulaire « à l'aveugle » en ferait un doublon).
  const metaIo = () => ({ fetch: name => CoreGrist.gristInstance.docApi.fetchTable(name), apply: async actions => (await CoreGrist.gristInstance.docApi.applyUserActions(actions)).retValues });
  async function readForm() {
    try { state.form = await F.read(metaIo(), L.SOURCE_TABLE); state.formError = ''; }
    catch (err) { state.form = null; state.formError = CoreUtils.failureReason(err, { what: 'lecture du formulaire du script', table: '_grist_Views_section' }); }
  }

  // Un formulaire déjà créé reçoit les champs des colonnes ajoutées depuis (ex. « Détail des décisions ») : le widget gère colonne ET champ, la personne
  // n'a rien à ajouter dans Grist. Au mieux : un refus est dit en console et dans la boîte du formulaire, jamais bloquant.
  async function syncFormFields() {
    state.formSync = null;
    if (!state.form || !state.form.exists) return;
    try {
      const wanted = L.SOURCE_COLUMNS.map(col => col.id);
      const result = await F.syncFields(metaIo(), L.SOURCE_TABLE, wanted);
      state.formSync = result;
      if (result.added.length) state.prepared = state.prepared.concat([`champ${result.added.length > 1 ? 's' : ''} ajouté${result.added.length > 1 ? 's' : ''} au formulaire du script : ${result.added.join(', ')}`]);
    } catch (err) {
      console.warn('Import historique : mise à niveau des champs du formulaire impossible :', err);
      state.formSync = { added: [], skipped: [], error: CoreUtils.failureReason(err, { what: 'ajout des champs manquants au formulaire du script', table: '_grist_Views_section_field' }) };
    }
  }

  // Envois du script arrivés depuis la dernière ouverture : une ligne Import_Lots « A valider » chacun (rien d'autre n'est écrit). Au mieux :
  // un échec laisse la page utilisable, les envois comptent alors comme « à valider » (ImportLotsLogic.activeRows).
  async function discoverLots() {
    const plan = K.planDiscovery(state.rows, state.lots, new Date());
    state.discovered = plan.created;
    if (!plan.actions.length) return;
    try {
      await CoreGrist.gristInstance.docApi.applyUserActions(plan.actions);
      CoreGrist.invalidateTable(L.LOTS_TABLE);
      state.lots = (await readTable(L.LOTS_TABLE)) || [];
    } catch (err) { console.warn('Import historique : enregistrement des nouveaux envois impossible :', err); }
  }

  // Une seule lecture à la fois : l'écran qui prête la ligne (Contrôle de gestion) attend celle qui est en cours au lieu d'en lancer une seconde par-dessus (écriture puis relecture, 07/12/2026).
  let loadingNow = null;
  function load() {
    const run = loadNow();
    loadingNow = run;
    const done = () => { if (loadingNow === run) loadingNow = null; };
    run.then(done, done);
    return run;
  }
  // 07/12/2026 (Antoine : « j'ai renommé le projet par sa fiche, le nom n'est pas mis à jour partout : en haut c'est l'ancien, dans le tableau d'import le bon ») : l'import garde ses propres copies de Grist
  // (projets, lignes OPE, programmes…), lues à l'ouverture. Quand l'application relit les tables après un enregistrement venu d'ailleurs (fiche projet, page OPE, doublons : `tables-refreshed`), il relit
  // les siennes et rejoue sa comparaison, sans toucher à l'export ni au brouillon : la ligne prêtée au Contrôle de gestion montre le nom réel et actuel du projet, sans rechargement.
  let refreshing = null;
  function refreshFromGrist() {
    if (state.phase !== 'ready' || loadingNow || state.writing) return Promise.resolve(false); // ouverte ou en train d'écrire : la lecture en cours (ou celle qui suit l'écriture) est déjà la bonne
    if (refreshing) return refreshing;
    const run = (async () => {
      for (let waited = 0; state.editing && waited < 20; waited += 1) await new Promise(resolve => setTimeout(resolve, 300)); // une cellule en cours de saisie n'est pas redessinée sous les doigts
      if (state.phase !== 'ready' || loadingNow || state.writing) return false;
      try { await readGrist(); analyse(); render(); return true; }
      catch (err) { console.warn('Import historique : relecture des tables de Grist impossible :', err); return false; }
    })();
    refreshing = run;
    const done = () => { if (refreshing === run) refreshing = null; };
    run.then(done, done);
    return run;
  }
  global.addEventListener('tables-refreshed', event => { if (!(event && event.detail && event.detail.source === 'import')) refreshFromGrist(); }); // une écriture de l'import relit déjà ses tables elle-même
  async function loadNow() {
    state.phase = 'loading'; state.error = ''; state.editing = null; render();
    try {
      try { await prepare(); }
      catch (err) { throw Object.assign(new Error('Préparation de Grist impossible (création de ' + L.SOURCE_TABLE + ' et de ses colonnes)'), { cause: err }); }
      let rows;
      try { rows = await CoreGrist.getTable(L.SOURCE_TABLE); }
      catch (err) {
        // 08/12/2026 : une lecture qui échoue (réseau, accès, Grist qui ne répond plus) n'est PAS « la table n'existe pas » : on le dit vraiment, avec la raison de Grist.
        let exists = false;
        try { exists = await CoreGrist.tableExists(L.SOURCE_TABLE); } catch (inner) { exists = false; }
        if (exists) throw Object.assign(new Error('Lecture de ' + L.SOURCE_TABLE + ' impossible'), { cause: err });
        state.phase = 'missing'; render(); return;
      }
      state.rows = rows || [];
      await readGrist();
      await adoptLegacyRows();
      await repairLegacyLots();
      await discoverLots();
      await readForm();
      await syncFormFields();
      await restoreDraft();
      analyse();
      if (confirmLeadsOfSavedEdits()) { recompute(); scheduleDraft(); }   // rétroactif : un brouillon d'avant la règle « corriger une case = accord sur la piste »
      state.phase = 'ready';
      if (!state.bilan) state.bilan = readBilan();   // le bilan de la dernière écriture survit au rechargement de la page
    } catch (err) {
      console.error('Import historique :', err);
      state.phase = 'error'; state.error = CoreUtils.failureReason(err, { what: 'ouverture de l\'import de l\'historique' });
    }
    render();
  }

  // ----------------------------------------------------------------------------------------------------------
  // Décisions et corrections
  // ----------------------------------------------------------------------------------------------------------

  const decisionOf = key => state.decisions.get(key) || { mode: 'auto' };
  function setDecision(key, patch) {
    if (state.embed && state.embed.bareKey === key) { chooseForBare(key, patch); return; } // un dossier sans N° OPE : le choix s'écrit tout de suite, il n'entre jamais au brouillon
    state.decisions.set(key, Object.assign({}, decisionOf(key), patch)); state.ack = false;
  }
  // Le projet de Grist choisi pour un dossier sans N° OPE : « C'est le même projet » (lien Dossiers_UB_Invest), écrit, dit, annulable avec le lot ; l'erreur exacte s'affiche si Grist refuse.
  function chooseForBare(key, patch) {
    const found = bareDossier(key);
    if (!found || patch.mode !== 'project' || !patch.projectId) return;
    // linkProjectNow écrit, dit le résultat (state.result), relit Grist et prévient l'écran qui prête la ligne ; un refus sans message de sa part (« déjà relié ») se lit aussi.
    Promise.resolve(linkProjectNow(Number(patch.projectId), found.entry.name)).then(outcome => {
      if (outcome && outcome.ok === false) { state.result = { kind: 'error', message: 'Liaison impossible : ' + (outcome.message || 'raison inconnue') }; render(); notifyEmbed(); }
    }).catch(err => failWrite(err));
  }
  // 30/11/2026 (Antoine, ligne #49 : « la même erreur sort dans la colonne avec l'ID et dans la colonne projet ; quand je corrige, ça reste rouge à gauche ») : un projet « À confirmer »
  // avec une piste (nom proche) est comparé à ce projet de Grist ; corriger l'une de ses cases (Projet, programme, structure d'une OPE…) vaut accord sur cette piste. Le statut
  // passe au vert sans second clic : la case corrigée et la case Statut disent la même chose, une seule décision (annulable avec Ctrl+Z, comme les autres choix).
  // Sans piste (plusieurs projets en conflit), rien n'est deviné : le statut reste à régler.
  function confirmLeadByEdit(cellId) {
    const target = findEditTarget(cellId);
    if (!target || !target.row) return;
    const row = target.row;
    if (row.state !== 'tbd' || row.match.status !== 'maybe' || !row.match.projectId || decisionOf(row.key).mode !== 'auto') return;
    setDecision(row.key, { mode: 'project', projectId: row.match.projectId, confirmed: true });
  }

  // 01/12/2026 (Antoine : « le bug de la première colonne qui passe en erreur pour un problème lié au nom ne semble pas avoir été corrigé rétroactivement ») : la règle ci-dessus ne jouait qu'au moment
  // de la correction. Un brouillon enregistré avant elle garde donc des projets « À confirmer » dont une case est déjà corrigée : à la réouverture, ces corrections valent accord sur la piste,
  // comme si elles venaient d'être faites. Seul un statut « À confirmer » avec une piste unique et sans choix déjà fait (mode auto) est touché ; renvoie vrai si une décision a changé.
  function confirmLeadsOfSavedEdits() {
    if (!state.edits.size || !state.table) return false;
    const rows = new Set();
    state.edits.forEach((value, id) => { const target = findEditTarget(id); if (target && target.kind === 'cell' && target.row) rows.add(target.row); });
    let changed = false;
    rows.forEach(row => {
      if (row.state !== 'tbd' || row.match.status !== 'maybe' || !row.match.projectId || decisionOf(row.key).mode !== 'auto') return;
      state.decisions.set(row.key, { mode: 'project', projectId: row.match.projectId, confirmed: true }); changed = true;
    });
    return changed;
  }

  // N° de ligne (30/11/2026, demande d'Antoine : « pour s'y retrouver ») : la place du projet dans la liste complète (ordre alphabétique des projets),
  // la même quel que soit le filtre ou la recherche. Affiché sous le statut ; « #12 » dans la recherche retrouve la ligne 12.
  let numbered = { table: null, map: new Map() };
  const numberOf = row => {
    if (numbered.table !== state.table) numbered = { table: state.table, map: new Map(state.table.rows.map((item, i) => [item.key, i + 1])) };
    return numbered.map.get(row.key) || 0;
  };

  const hasRattach = row => !!(row.rattach && (row.rattach.pending || row.rattach.todo || row.rattach.toAttach));
  function rowMatches(row) { return rowMatchesFilter(row, state.filter, null); }
  // `except` : la colonne dont on dresse la liste de valeurs (son propre filtre ne compte pas, sinon les valeurs masquées disparaîtraient de la liste qui permet de les remettre).
  const rowMatchesExcept = (row, except) => rowMatchesFilter(row, state.filter, except);
  // `f` : la puce (Tous, À régler…). Le même test sert à la liste et aux nombres des puces : ce que la puce annonce est ce qu'elle montre.
  // `bare` : la puce seule, sans les filtres d'affichage (financeur, recherche, colonnes) : de quoi savoir si un tableau vide est dû à ces filtres ou si la puce est simplement vide.
  function rowMatchesFilter(row, f, except, bare) {
    if (!bare && !colPass(row, except)) return false;
    // Chaque projet est dans une seule case (comme les compteurs) : « À régler » = au moins une anomalie ; Ajouts, Modifications, Inchangés = les projets prêts ; Écartés.
    if ((f === 'add' || f === 'mod' || f === 'same') && (row.state !== f || row.anomalies)) return false;
    if (f === 'skip' && row.state !== 'skip') return false;
    if (f === 'todo' && (!row.anomalies || row.later)) return false;
    if (f === 'later' && !row.later) return false;
    if (f === 'rat' && !hasRattach(row)) return false; // 04/12/2026 : les projets dont des lignes de Grist sont à rattacher ou à qualifier (une puce de plus, pas une ligne de plus)
    if (!bare && !state.dossier && !finPass(row)) return false; // le financeur du sous-header (un dossier ouvert depuis le contrôle de gestion s'affiche toujours)
    if (!bare && state.dossier && !state.dossier.keys.includes(row.key)) return false; // ouvert sur un dossier précis depuis le Contrôle de gestion (07/12/2026)
    const needle = bare ? '' : L.normalize(state.search);
    // Une instance d'export inconnue de Grist demande un choix : le projet reste visible (une séance à créer se règle en bloc avec « Créer N séances manquantes »).
    // 17/12/2026 (audit M8 : « Tous 31 » contre « 37 projets » au pied) : un projet « inchangé » dont « Écrire » écrit quelque chose (description, montants) n'est pas « déjà à jour » : le pied de page le compte « à écrire », donc « Tous » le montre aussi.
    if (f === 'all' && row.state === 'same' && !row.anomalies && !needle && !(state.dossier && !bare) && !(row.inst && row.inst.state === 'type') && !hasRattach(row) && !pendingWrite(row)) return false; // un projet dont on vient de décocher les rattachements reste là : sinon le bloc disparaît sous les doigts // sans différence avec Grist : pas proposé d'office (la recherche les retrouve toujours)
    if (!needle) return true;
    const typed = state.search.trim();
    if (typed.startsWith('#')) return numberOf(row) === Number(typed.slice(1));
    return L.normalize(searchText(row)).includes(needle);
  }
  // Ce que la recherche lit (04/12/2026, Antoine : « un champ de recherche en haut qui filtre tout : nom, OPE, etc. ») : tout ce que le tableau montre pour le projet (statut, nom, acronyme, programme, dates, statut
  // du projet, instance, structure et N° OPE de chaque ligne, financeurs, N° de décision), le projet de Grist auquel il est relié (nom, acronyme, type) et les lignes de Grist de son dossier (« Dans Grist »).
  function searchText(row) {
    const entry = row.entry, parts = [statusLabelOf(row), entry.name, entry.programme, (entry.financeurs || []).join(' '), (entry.bailleurs || []).join(' '), (entry.opes || []).map(o => `${o.ope} ${(o.structures || []).join(' ')}`).join(' '),
      (entry.opes || []).flatMap(o => (o.decisions || []).map(d => d.number)).join(' '), (entry.decisions || []).join(' ')];
    Object.keys(row.cells || {}).forEach(kind => { const v = row.cells[kind] && row.cells[kind].v; if (v != null && typeof v !== 'object') parts.push(String(v)); });
    (row.lines || []).forEach(line => { parts.push(line.ope || '', line.cell && line.cell.v != null ? String(line.cell.v) : ''); });
    if (row.target) parts.push(row.target.name || '', row.target.acronyme || '', row.target.label || '', row.target.typeTag || '');
    if (row.rattach) (row.rattach.lines || []).forEach(line => parts.push(line.name || '', line.acronyme || '', line.typeTag || ''));
    return parts.filter(Boolean).join(' ');
  }

  // Montant attribué (04/12/2026, Antoine : « le montant attribué total des projets dans le tableau de review, pour voir ce que représentent en montant les x projets à régler ») : la somme des lignes
  // d'UB Invest du projet (dernières versions), le même chiffre pour la colonne, les totaux des puces, du pied de page et de la liste affichée. Rien à écrire : c'est une lecture de l'export.
  const euros = n => `${FR_NUMBER.format(Math.round(Number(n) || 0))} €`;
  const eurosShort = n => { const v = Number(n) || 0; return Math.abs(v) >= 1e6 ? `${(v / 1e6).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} M€` : Math.abs(v) >= 1e3 ? `${Math.round(v / 1e3).toLocaleString('fr-FR')} k€` : `${Math.round(v)} €`; };
  const amountOf = row => Number(row.entry.attribue) || 0;
  const sumAmount = rows => rows.reduce((total, row) => total + amountOf(row), 0);
  const shownLabel = n => (n > 1 ? `pour les ${n} projets affichés` : 'pour le projet affiché');
  const shownRows = () => state.table.rows.filter(rowMatches);
  // Les montants des cases du pied de page (celles de buildTable : un projet dans une seule) ; le pied de page compte tout, filtres d'affichage ou non.
  const pendingWrite = row => !!(row.writes && row.writes.length); // « Écrire » écrit quelque chose pour cette ligne (même « inchangée » : description, montants…)
  function tallyAmounts() {
    const out = { todo: 0, later: 0, ready: 0, same: 0, skip: 0, todoAbsent: 0 };
    state.table.rows.forEach(row => {
      const a = amountOf(row);
      if (row.state === 'skip') out.skip += a;
      else if (row.anomalies && row.later) out.later += a;
      else if (row.anomalies) { out.todo += a; if (row.state === 'add') out.todoAbsent += a; } // todoAbsent : les « à régler » que Grist ne connaît pas encore
      else if (row.state === 'add' || row.state === 'mod' || (row.state === 'same' && pendingWrite(row))) out.ready += a;
      else if (row.state === 'same') out.same += a;
    });
    return out;
  }
  // Rapprochement des attribués (04/12/2026, Antoine : « que les projets qui ne sont pas déjà présents dans le dashboard (en à régler car des soucis sur certaines colonnes) ; mon cas d'usage c'est de voir si en tout
  // j'ai bien tous mes attribués ») : le total de l'export UB Invest = ce que Grist a déjà (projets trouvés : modifications et inchangés) + ce que Grist n'a pas encore (projets absents) + les rapprochements à
  // confirmer + les écartés. Chaque projet est dans une seule case, quel que soit son statut ; le détail (inchangés, à écrire, à régler, plus tard) précise pourquoi un projet attend. Montants de l'export, tels
  // que la colonne « Attribué ».
  function reconcileAmounts() {
    const part = row => (row.later ? 'later' : row.anomalies ? 'todo' : row.state === 'same' && !pendingWrite(row) ? 'same' : 'ready');
    const bucket = () => ({ n: 0, amount: 0, parts: { same: { n: 0, amount: 0 }, ready: { n: 0, amount: 0 }, todo: { n: 0, amount: 0 }, later: { n: 0, amount: 0 } } });
    const groups = { grist: bucket(), absent: bucket(), tbd: bucket(), skip: bucket() };
    state.table.rows.forEach(row => {
      const a = amountOf(row), g = row.state === 'skip' ? groups.skip : row.state === 'tbd' ? groups.tbd : row.state === 'add' ? groups.absent : groups.grist;
      g.n++; g.amount += a;
      if (g !== groups.skip) { const p = g.parts[part(row)]; p.n++; p.amount += a; }
    });
    const rowsTotal = groups.grist.amount + groups.absent.amount + groups.tbd.amount + groups.skip.amount;
    const linesTotal = state.lines.reduce((sum, line) => sum + (Number(line.Montant_attribue) || 0), 0);
    const other = Math.abs(linesTotal - rowsTotal) > 0.5 ? linesTotal - rowsTotal : 0; // lignes de l'export qui n'entrent dans aucun projet du tableau (sans nom de projet…)
    return Object.assign(groups, { total: rowsTotal + other, other, projects: state.table.rows.length });
  }
  function reconcileHtml() {
    const r = reconcileAmounts();
    const partLabels = [['same', 'inchangés'], ['ready', 'à écrire'], ['todo', 'à régler'], ['later', 'plus tard']];
    const sub = g => partLabels.filter(([k]) => g.parts[k].n).map(([k, label]) => `<tr class="is-sub"><td>${label}</td><td>${g.parts[k].n}</td><td>${eurosShort(g.parts[k].amount)}</td></tr>`).join('');
    const main = (label, g, cls, title) => (g.n ? `<tr class="is-main${cls ? ` ${cls}` : ''}"${title ? ` title="${esc(title)}"` : ''}><td>${label}</td><td>${g.n}</td><td>${euros(g.amount)}</td></tr>${sub(g)}` : '');
    return `<div class="ih-recon" data-ih-recon>
      <p class="ih-recon-head"><b>Rapprochement avec Grist</b><span class="ih-muted"> · ${plural(r.projects, 'projet', 'projets')}</span></p>
      <table class="ih-recon-t"><tbody>
        <tr class="is-total"><td>Total d'UB Invest</td><td>${r.projects}</td><td>${euros(r.total)}</td></tr>
        ${main('= déjà dans Grist', r.grist, '', 'Projets trouvés dans Grist (modifications et inchangés), même quand une case reste à régler.')}
        ${main('+ absents de Grist', r.absent, 'is-absent', 'Projets que Grist ne connaît pas encore : à ajouter. Ceux qui attendent à cause d\'une case à régler sont dans « à régler ».')}
        ${main('+ à confirmer', r.tbd, '', 'Le rapprochement avec un projet de Grist n\'est pas encore tranché : on ne sait pas si le projet y est.')}
        ${main('+ écartés', r.skip, '', 'Projets mis de côté : jamais écrits.')}
        ${r.other ? `<tr class="is-main" title="Lignes d'UB Invest qui ne sont dans aucun projet du tableau (sans nom de projet…)."><td>+ lignes sans projet</td><td></td><td>${euros(r.other)}</td></tr>` : ''}
      </tbody></table></div>`;
  }
  function chipAmounts() {
    const amounts = {};
    FILTERS.forEach(([id]) => { amounts[id] = sumAmount(state.table.rows.filter(row => rowMatchesFilter(row, id, null))); });
    return amounts;
  }
  function chipCounts() {
    const counts = {};
    FILTERS.forEach(([id]) => { counts[id] = state.table.rows.filter(row => rowMatchesFilter(row, id, null)).length; });
    return counts;
  }
  // Les filtres d'affichage en cours, en clair (financeur, colonnes, recherche) : de quoi expliquer un tableau vide ou un nombre qui baisse.
  function displayFilterParts() {
    const parts = [];
    if (state.dossier) parts.push(`dossier « ${state.dossier.label} »`);
    if (!state.dossier && finMode() !== 'both') parts.push(`financeur « ${FIN_NAME[finMode()]} »`);
    const n = colFilterCount();
    if (n) parts.push(plural(n, 'filtre de colonne', 'filtres de colonnes'));
    if (state.search.trim()) parts.push(`recherche « ${state.search.trim()} »`);
    return parts;
  }
  function clearDisplayFilters() {
    state.search = ''; state.colHide = {}; state.editing = null; state.colMenu = null; state.dossier = null;
    saveView();
    // « Effacer ces filtres » lève aussi le financeur du sous-header (il fait partie de ce qui masque des projets) : « Les deux ».
    if (finMode() !== 'both' && global.SubNav && global.SubNav.setFinanceur(('both'))) return; // la page se redessine toute seule (onFinanceurChanged)
    render();
  }

  // ----------------------------------------------------------------------------------------------------------
  // Tri et filtres par colonne (03/12/2026)
  // ----------------------------------------------------------------------------------------------------------
  // Chaque colonne du tableau (sauf les colonnes facultatives, des textes libres) a un petit ▾ dans son en-tête : aucune ligne de plus. Il ouvre une fenêtre posée par-dessus (position fixe) :
  // trier, chercher une valeur, cocher celles à garder. Un filtre masque des valeurs ; une ligne reste affichée si au moins une de ses valeurs n'est pas masquée (« Lignes OPE · structure » en a plusieurs).
  const EMPTY_VALUE = '(vide)';
  const COL_LABELS = { status: 'Statut', amount: 'Attribué', lines: 'Lignes OPE · structure' };
  COLUMNS.forEach(([kind, label]) => { COL_LABELS[kind] = label; });
  const STATUS_ORDER = ['À régler', 'À confirmer', 'Plus tard', 'Rattachement', 'Modification', 'Ajout', 'Inchangé', 'Écarté'];
  const viewColumns = () => ['status'].concat(activeColumns().map(([kind]) => kind), ['amount', 'lines']);
  function statusLabelOf(row) {
    if (row.later) return 'Plus tard';
    if (row.anomalies > 0 && ['add', 'mod', 'same'].includes(row.state)) return 'À régler';
    if (row.shareOnly && row.state === 'mod') return 'Budget';
    return row.structOnly && row.state === 'mod' ? 'Rattachement' : ROW_LABEL[row.state];
  }
  // Les valeurs de la colonne pour cette ligne, telles qu'elles s'affichent dans le tableau.
  function colValuesOf(row, col) {
    if (col === 'status') return [statusLabelOf(row)];
    if (col === 'lines') { const list = Array.from(new Set(row.lines.map(line => (line.cell && line.cell.v) || EMPTY_VALUE))); return list.length ? list : [EMPTY_VALUE]; }
    const cell = row.cells[col];
    if (!cell) return [EMPTY_VALUE];
    if (cell.v == null || cell.v === '') {
      if (col === 'inst' && cell.none) return ['sans instance'];
      if (col === 'inst' && cell.pending) return [instancePending(cell)];
      if (col === 'dec' && cell.pending) return [decisionPending(cell)];
      return [EMPTY_VALUE];
    }
    return [String(shownValue(col, cell.v))];
  }
  function colPass(row, except) {
    const cols = viewColumns();
    return Object.keys(state.colHide).every(col => {
      const hide = state.colHide[col];
      if (col === except || !hide || !hide.size || !cols.includes(col)) return true;
      return colValuesOf(row, col).some(value => !hide.has(value));
    });
  }
  // Ordre d'une colonne : le statut suit STATUS_ORDER, une date l'ordre chronologique, le reste l'ordre alphabétique (chiffres à leur valeur) ; une case vide passe toujours en dernier.
  const collator = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' });
  function sortKeyOf(row, col) {
    if (col === 'status') return STATUS_ORDER.indexOf(statusLabelOf(row));
    if (col === 'lines') return row.lines.length ? String(row.lines[0].ope) : '';
    if (col === 'amount') return amountOf(row) || ''; // un projet sans montant passe en dernier, quel que soit le sens
    const cell = row.cells[col];
    return cell && cell.v != null ? String(cell.v) : '';
  }
  function sortedRows(rows) {
    if (!state.sort || !viewColumns().includes(state.sort.col)) return rows;
    const { col, dir } = state.sort, sign = dir === 'desc' ? -1 : 1;
    const emptyKey = key => key === '' || key == null;
    return rows.map((row, index) => ({ row, index, key: sortKeyOf(row, col) })).sort((a, b) => {
      if (emptyKey(a.key) !== emptyKey(b.key)) return emptyKey(a.key) ? 1 : -1;
      if (emptyKey(a.key)) return a.index - b.index;
      const diff = typeof a.key === 'number' ? a.key - b.key : collator.compare(a.key, b.key);
      return sign * diff || a.index - b.index;
    }).map(item => item.row);
  }
  // Valeurs de la colonne avec le nombre de projets, parmi ceux que les autres filtres laissent voir ; les valeurs déjà masquées restent dans la liste (pour les remettre), même à 0.
  function colValueCounts(col) {
    const counts = new Map();
    (state.table ? state.table.rows : []).filter(row => rowMatchesExcept(row, col)).forEach(row => colValuesOf(row, col).forEach(value => counts.set(value, (counts.get(value) || 0) + 1)));
    (state.colHide[col] ? Array.from(state.colHide[col]) : []).forEach(value => { if (!counts.has(value)) counts.set(value, 0); });
    const values = Array.from(counts.keys());
    const order = (a, b) => {
      if ((a === EMPTY_VALUE) !== (b === EMPTY_VALUE)) return a === EMPTY_VALUE ? 1 : -1;
      if (col === 'status') return STATUS_ORDER.indexOf(a) - STATUS_ORDER.indexOf(b);
      if (col === 'start' || col === 'end') return collator.compare(a.split('/').reverse().join('-'), b.split('/').reverse().join('-'));
      return collator.compare(a, b);
    };
    return values.sort(order).map(value => ({ value, n: counts.get(value) }));
  }
  const colViewActive = () => !!state.sort || Object.keys(state.colHide).some(col => state.colHide[col].size && viewColumns().includes(col));
  const colFilterCount = () => Object.keys(state.colHide).filter(col => state.colHide[col].size && viewColumns().includes(col)).length;
  function colViewNote() {
    if (!colViewActive()) return '';
    const n = colFilterCount(), sort = state.sort ? `tri « ${esc(COL_LABELS[state.sort.col])} » ${state.sort.dir === 'asc' ? '▲' : '▼'}` : '';
    const parts = [n ? plural(n, 'filtre de colonne', 'filtres de colonnes') : '', sort].filter(Boolean).join(' · ');
    return ` · <button type="button" class="ih-link ih-colview" data-ih-colclear-all title="Retire le tri et les filtres des colonnes : tous les projets reviennent dans leur ordre d'origine">${parts} — effacer</button>`;
  }
  // L'en-tête d'une colonne : son titre et le ▾ (▲ ou ▼ quand elle est triée, en couleur quand elle est filtrée). Le dessin du ▾ est en CSS : le texte de l'en-tête ne change pas.
  function thInner(col, label) {
    const filtered = !!(state.colHide[col] && state.colHide[col].size), sorted = state.sort && state.sort.col === col ? state.sort.dir : '';
    const hint = [sorted ? (sorted === 'asc' ? 'trié croissant' : 'trié décroissant') : '', filtered ? `${plural(state.colHide[col].size, 'valeur masquée', 'valeurs masquées')}` : ''].filter(Boolean).join(', ');
    return `<span class="ih-th-t">${label}</span><button type="button" class="ih-th-btn${filtered ? ' is-filter' : ''}${sorted ? ' is-sort' : ''}" data-ih-colmenu="${col}"${sorted ? ` data-sort="${sorted}"` : ''} aria-haspopup="dialog" aria-expanded="${!!(state.colMenu && state.colMenu.col === col)}" aria-label="Trier ou filtrer la colonne ${esc(label)}${hint ? ' (' + hint + ')' : ''}" title="Trier ou filtrer cette colonne${hint ? ' : ' + hint : ''}"></button>`;
  }
  const colPopEl = () => $('ih-colpop');
  // Les valeurs de la liste qui passent la recherche du champ de la fenêtre.
  function colListed(col) {
    const needle = L.normalize((state.colMenu && state.colMenu.search) || '');
    return colValueCounts(col).filter(item => !needle || L.normalize(item.value).includes(needle));
  }
  function colListHtml(col) {
    const hide = state.colHide[col] || new Set();
    const items = colListed(col);
    if (!items.length) return '<li class="ih-colpop-none">Aucune valeur ne correspond.</li>';
    return items.map(item => `<li><label class="ih-colpop-item"><input type="checkbox" data-ih-colval="${esc(item.value)}"${hide.has(item.value) ? '' : ' checked'}><span class="ih-colpop-v">${esc(item.value)}</span><span class="ih-muted">${item.n}</span></label></li>`).join('');
  }
  function colPopHtml() {
    const m = state.colMenu;
    if (!m || state.phase !== 'ready' || !state.table || state.tab !== 'ubinvest' || !viewColumns().includes(m.col)) return '';
    const col = m.col, label = COL_LABELS[col], date = col === 'start' || col === 'end';
    const sorted = state.sort && state.sort.col === col ? state.sort.dir : '';
    const total = colValueCounts(col).length, active = sorted || (state.colHide[col] && state.colHide[col].size);
    const sortBtn = (dir, text) => `<button type="button" class="ih-colpop-sort${sorted === dir ? ' is-on' : ''}" data-ih-sort="${dir}" aria-pressed="${sorted === dir}">${dir === 'asc' ? '▲' : '▼'} ${text}</button>`;
    if (col === 'amount') { // un montant se trie, il ne se filtre pas par valeur : la fenêtre donne le total de ce qui est affiché
      const shown = shownRows();
      return `<div class="ih-colpop" id="ih-colpop" role="dialog" aria-label="Trier : ${esc(label)}">
      <div class="ih-colpop-head"><strong>Montant attribué</strong><button type="button" class="ih-drawer-x" data-ih-colmenu-close aria-label="Fermer">✕</button></div>
      <div class="ih-colpop-sorts">${sortBtn('asc', 'Plus petit d\'abord')}${sortBtn('desc', 'Plus grand d\'abord')}</div>
      ${reconcileHtml()}
      <p class="ih-colpop-total"><b>${euros(sumAmount(shown))}</b> attribués ${shownLabel(shown.length)} dans le tableau</p>
      <div class="ih-colpop-foot"><span class="ih-muted">Somme des lignes d'UB Invest.</span>${sorted ? `<button type="button" class="ih-link" data-ih-colclear>Effacer ici</button>` : ''}</div>
    </div>`;
    }
    return `<div class="ih-colpop" id="ih-colpop" role="dialog" aria-label="Trier et filtrer : ${esc(label)}">
      <div class="ih-colpop-head"><strong>${esc(label)}</strong><button type="button" class="ih-drawer-x" data-ih-colmenu-close aria-label="Fermer">✕</button></div>
      <div class="ih-colpop-sorts">${sortBtn('asc', date ? 'Plus ancien d\'abord' : col === 'status' ? 'Urgent d\'abord' : 'A → Z')}${sortBtn('desc', date ? 'Plus récent d\'abord' : col === 'status' ? 'Urgent en dernier' : 'Z → A')}</div>
      ${total > 7 ? `<input type="search" class="ih-colpop-search" data-ih-colsearch placeholder="Chercher une valeur (${total})…" autocomplete="off" aria-label="Chercher une valeur de ${esc(label)}" value="${esc(m.search || '')}">` : ''}
      <div class="ih-colpop-all"><button type="button" class="ih-link" data-ih-colall="all">Tout cocher</button><button type="button" class="ih-link" data-ih-colall="none">Tout décocher</button></div>
      <ul class="ih-colpop-list" data-ih-collist>${colListHtml(col)}</ul>
      <div class="ih-colpop-foot"><span class="ih-muted">Décoché = masqué. Rien n'est exclu de l'écriture.</span>${active ? `<button type="button" class="ih-link" data-ih-colclear>Effacer ici</button>` : ''}</div>
    </div>`;
  }
  function placeColPop() {
    const el = colPopEl(), root = $('ih-root');
    if (!el || !root || !state.colMenu) return;
    const fromSummary = state.colMenu.from === 'summary'; // la fenêtre du montant s'ouvre aussi depuis le résumé (« X M€ attribués ▾ ») : elle se place sous le bouton cliqué
    const anchor = Array.from(root.querySelectorAll('[data-ih-colmenu]')).find(item => item.getAttribute('data-ih-colmenu') === state.colMenu.col && item.hasAttribute('data-ih-from') === fromSummary);
    if (!anchor || !anchor.getBoundingClientRect) return;
    const r = anchor.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, vw = global.innerWidth || 1200, vh = global.innerHeight || 800;
    let top = r.bottom + 6;
    if (top + h > vh - 12) top = r.top - h - 6 >= 12 ? r.top - h - 6 : Math.max(12, vh - h - 12);
    el.style.left = Math.max(12, Math.min(r.left - 12, vw - w - 12)) + 'px';
    el.style.top = top + 'px';
  }
  function closeColMenu() {
    if (!state.colMenu) return;
    state.colMenu = null;
    const el = colPopEl(); if (el) el.remove();
    const root = $('ih-root'); if (root) root.querySelectorAll('[data-ih-colmenu]').forEach(btn => btn.setAttribute('aria-expanded', 'false'));
  }
  function toggleColMenu(col, from) {
    if (state.colMenu && state.colMenu.col === col && (state.colMenu.from || '') === (from || '')) { closeColMenu(); return; }
    state.colMenu = { col, search: '', from: from || '' };
    state.editing = null; state.editDraft = null;
    render();
    const input = colPopEl() && colPopEl().querySelector('[data-ih-colsearch]'); if (input) input.focus();
  }
  function setSort(col, dir) {
    state.sort = state.sort && state.sort.col === col && state.sort.dir === dir ? null : { col, dir };
    saveView(); render();
  }
  function setColHidden(col, values, hidden) {
    const hide = state.colHide[col] || (state.colHide[col] = new Set());
    values.forEach(value => { if (hidden) hide.add(value); else hide.delete(value); });
    if (!hide.size) delete state.colHide[col];
    saveView();
  }
  function clearColView(col) {
    if (col) { delete state.colHide[col]; if (state.sort && state.sort.col === col) state.sort = null; }
    else { state.colHide = {}; state.sort = null; }
    saveView(); render();
  }
  // Rend la fenêtre redessinée à l'identique (la page est refaite à chaque choix) : même liste défilée au même endroit, même case au clavier.
  function keepColPop(redraw) {
    const list = colPopEl() && colPopEl().querySelector('[data-ih-collist]'), top = list ? list.scrollTop : 0;
    const search = colPopEl() && colPopEl().querySelector('[data-ih-colsearch]'), hadFocus = search && document.activeElement === search;
    const focused = document.activeElement && document.activeElement.getAttribute ? document.activeElement.getAttribute('data-ih-colval') : null;
    redraw();
    const again = colPopEl();
    if (!again) return;
    const nextList = again.querySelector('[data-ih-collist]'); if (nextList) nextList.scrollTop = top;
    if (hadFocus) { const input = again.querySelector('[data-ih-colsearch]'); if (input) { input.focus(); try { input.setSelectionRange(input.value.length, input.value.length); } catch (err) { /* champ sans sélection */ } } }
    else if (focused != null) { const box = Array.from(again.querySelectorAll('[data-ih-colval]')).find(item => item.getAttribute('data-ih-colval') === focused); if (box) box.focus(); }
  }

  // ----------------------------------------------------------------------------------------------------------
  // Rendu : tableau
  // ----------------------------------------------------------------------------------------------------------

  // Deux imports qui n'ont rien à voir, deux onglets dans le bandeau (même ligne, pas de place perdue) :
  //  - UB Invest : le script, totaux par OPE (attribué, consommé, disponible), une ligne par OPE et financeur, liés aux projets -> Lignes_OPE ;
  //  - BO : le fichier FD02, détail par OPE (une ligne par engagement) -> Depenses_OPE, jamais Lignes_OPE.
  const TABS = [['ubinvest', 'UB Invest', 'totaux par OPE'], ['bo', 'BO', 'détail par OPE']];
  function tabsHtml() {
    return `<div class="ih-tabs" role="tablist" aria-label="Quel import ?">${TABS.map(([id, name, hint]) => `<button type="button" role="tab" class="ih-tab${state.tab === id ? ' is-on' : ''}" data-ih-tab="${id}" aria-selected="${state.tab === id}" title="${esc(name + ' : ' + hint)}"><strong>${name}</strong> <span class="ih-muted">${hint}</span></button>`).join('')}</div>`;
  }
  // Pas de bouton de retour habituel : l'import fait partie du Dashboard et son sous-header (js/core/subnav.js) ramène au Dashboard ou au Contrôle de gestion.
  // Seul cas : ouvert depuis le Contrôle de gestion sur un dossier (07/12/2026), il revient au contrôle de gestion et dit quel dossier est affiché (« Tout afficher » rend le tableau entier).
  const backHtml = () => (state.dossier && state.dossier.back
    ? `<button type="button" class="btn btn-secondary" id="ih-back" title="Retour à la comparaison de structure du Contrôle de gestion">← ${esc(state.dossier.backLabel || 'Retour')}</button><span class="ih-dossier"><span class="ih-dossier-name" title="Dossier « ${esc(state.dossier.label)} »">Dossier « ${esc(state.dossier.label)} »</span><button type="button" class="ih-link" data-ih-clear-filters>Tout afficher</button></span>`
    : '');
  const headerHtml = () => `<div class="project-filters ih-bar">${backHtml()}${tabsHtml()}${bilanPillHtml()}</div>`;
  const plainHeaderHtml = () => `<div class="project-filters ih-bar">${backHtml()}<strong class="ih-title">Imports financiers</strong></div>`;

  // Interrupteur d'affichage des réattributions sous leurs projets (menu ⋯ Outils) ; seulement quand l'export en contient.
  function kidsLinkHtml() {
    if (!state.table || !state.table.rows.some(row => childrenOf(row).length)) return '';
    return `<button type="button" class="ih-item" data-ih-kids="1" aria-pressed="${state.showKids}" title="Les nouvelles décisions d'une OPE s'affichent en ligne décalée sous leur projet">${state.showKids ? 'Masquer' : 'Afficher'} ${plural(kidCount(), 'réattribution', 'réattributions')}</button>`;
  }

  // Menu ⋯ Outils (30/11/2026, maquette validée par Antoine) : les commandes qui étaient des liens dans une phrase. Toujours présent dans la page, caché
  // tant qu'il n'est pas ouvert.
  function toolsMenuHtml() {
    const item = (attrs, label, hint) => `<button type="button" class="ih-item" ${attrs}>${label}${hint ? `<span class="ih-muted">${hint}</span>` : ''}</button>`;
    const form = state.form && state.form.exists ? (state.form.published ? 'publié' : 'pas publié') : state.form ? 'à créer' : '';
    return `<div class="ih-menu" id="ih-tools-menu" role="menu"${state.tools ? '' : ' hidden'}>
      ${item('id="ih-pick"', 'Charger un autre fichier', 'xlsx')}${queueMenuHtml()}${draftMenuHtml()}${kidsLinkHtml()}${global.ImportCorrespondancesUI ? global.ImportCorrespondancesUI.menuItem(item) : ''}
      <div class="ih-menu-sep"></div>${item('data-ih-open-box="formulaire"', 'Formulaire du script', form)}</div>`;
  }

  // Filtre « Financeur » : seulement quand l'export en cite au moins deux (sinon rien à filtrer). Nombre de projets entre parenthèses ; « Tous les financeurs » = aucun filtre.
  // Bailleurs d'un projet : ceux de l'export, écrits comme la table Grands programmes les nomme (« IDEX » = « IdEx »), sinon tels quels.
  const canonBailleur = name => { const gp = state.ctx && state.ctx.grands ? state.ctx.grands.byN.get(L.normalize(name)) : null; return gp ? gp.name : name; };
  const bailleursOfRow = row => Array.from(new Set((row.entry.bailleurs || []).map(canonBailleur)));
  // Le financeur du sous-header (js/core/subnav.js ; 08/12/2026 : l'import n'a plus son propre menu « Financeur »). Même classement que le Dashboard : un bailleur vide ou InnovationS = 'inn', tout autre = 'idex'.
  const FIN_NAME = { inn: 'InnovationS', idex: 'Idex', both: 'Les deux' };
  const finMode = () => (global.DashboardPage && typeof global.DashboardPage.bailleurMode === 'function' ? global.DashboardPage.bailleurMode() : 'both');
  // Un dossier passe le filtre quand l'un de ses bailleurs est du financeur choisi (un dossier sans bailleur compte comme InnovationS) ; la règle est celle du Dashboard (DashboardLogic.financeurScope : une seule lecture du filtre).
  function finPass(row) {
    const DL = global.DashboardLogic;
    if (!DL || !DL.financeurScope) return true;
    const scope = DL.financeurScope(finMode());
    const classes = bailleursOfRow(row).map(name => DL.bailleurClass(name));
    return (classes.length ? classes : ['inn']).some(cls => scope.keeps(cls));
  }

  // Menu « Colonnes » (01/12/2026) : un bouton dans la barre (même ligne, pas de place perdue) ; chaque entrée coche une colonne facultative, avec le nombre de projets qui ont une valeur.
  // Le menu reste ouvert pendant qu'on coche (on voit le tableau changer) ; Échap ou un clic ailleurs le ferme.
  function colsHtml() {
    if (!state.table) return '';
    const items = EXTRA_COLUMNS.map(([id, label, , hint]) => {
      const n = state.table.rows.filter(row => !xcContent(row, id).empty).length, on = state.cols.has(id);
      return `<button type="button" class="ih-item ih-colitem" role="menuitemcheckbox" aria-checked="${on}" data-ih-col="${id}" title="${esc(hint)}"><span><i class="ih-ck${on ? ' is-on' : ''}" aria-hidden="true">${on ? '✓' : ''}</i>${esc(label)}</span><span class="ih-muted">${n}</span></button>`;
    }).join('');
    const n = state.cols.size;
    return `<div class="ih-cols"><button type="button" class="btn btn-secondary${n ? ' is-on' : ''}" id="ih-cols-btn" aria-haspopup="true" aria-expanded="${state.colsMenu}" title="Choisir les colonnes d'éléments importés à ajouter au tableau (description, commentaires, bailleur, montants). Retenu pour toi.">Colonnes${n ? ` <span class="kanban-count">${n}</span>` : ''}</button>`
      + `<div class="ih-menu ih-menu-cols" id="ih-cols-menu" role="menu"${state.colsMenu ? '' : ' hidden'}>${items}<div class="ih-menu-sep"></div><p class="ih-menu-note">Le nombre est celui des projets qui ont une valeur. Deux lignes au plus par case : un clic la déplie.</p>${n ? '<button type="button" class="ih-item" data-ih-cols-none="1">Tout masquer</button>' : ''}</div></div>`;
  }
  function closeCols() {
    state.colsMenu = false;
    const menu = $('ih-cols-menu'), btn = $('ih-cols-btn');
    if (menu) menu.hidden = true;
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }

  // Contenu d'une colonne facultative pour un projet : { empty, html, write, status } — `write` quand la valeur sera écrite dans Grist (barre bleue à gauche de la case), `status` dit où elle en est.
  // Un projet écarté ou pas encore décidé n'écrit rien (`row.plain`).
  const FAINT = '<span class="ih-faint">—</span>';
  const opeTag = (row, line) => (row.lines.length > 1 ? `<b class="ih-xo">${opeIcon(line.ope)}${esc(line.ope)}</b> ` : '');
  let amountIndex = null; // « entrée|OPE » -> changements de montants du plan, recalculé à chaque rendu du tableau (seulement quand la colonne Montants est affichée)
  let infoIndex = null; // « entrée|OPE » -> libellé / ligne budgétaire que le plan écrit sur la ligne OPE (seulement quand la colonne « Libellé OPE » est affichée)
  const infoChanges = plan => (plan.phase1 || []).filter(op => op.table === 'Lignes_OPE' && Object.keys(op.fields || {}).some(col => L.INFO_IDS.has(col))).map(op => ({ entry: op.entry, ope: String(op.label || '').replace(/^OPE /, ''), fields: op.fields, before: op.before || {} }));
  function xcContent(row, id) {
    const entry = row.entry, written = !row.plain;
    if (id === 'desc' || id === 'cmt') {
      const item = row.texts && row.texts[id === 'desc' ? 'desc' : 'comment'];
      const commented = entry.opes.filter(ope => ope.comment);
      const body = id === 'desc' ? esc(entry.description || '') : commented.map(ope => `${entry.opes.length > 1 ? `<b class="ih-xo">${opeIcon(ope.ope)}${esc(ope.ope)}</b> ` : ''}${esc(ope.comment)}`).join('<br>');
      if (!(id === 'desc' ? entry.description : commented.length)) return { empty: true, html: FAINT, write: false, status: id === 'desc' ? 'Aucune description dans UB Invest.' : 'Aucun commentaire dans UB Invest.' };
      const write = written && !!item && item.write;
      const status = !item || !written ? 'Lu dans UB Invest.' : item.write ? (item.g ? 'Remplacera le texte de Projets (l\'ancien reste au journal).' : 'Sera écrit dans Projets à l\'import.') : 'Déjà dans Projets, identique.';
      return { empty: false, html: body, write, status };
    }
    if (id === 'note') {
      const shown = row.lines.map(line => ({ line, text: line.comment && line.comment.write ? line.comment.final : (line.comment ? line.comment.g : ''), write: !!(line.comment && line.comment.write) })).filter(item => item.text);
      if (!shown.length) return { empty: true, html: FAINT, write: false, status: 'Aucun commentaire de ligne OPE, rien à écrire.' };
      const write = written && shown.some(item => item.write);
      const column = shown[0].line.comment.column.replace(/_/g, ' ');
      return {
        empty: false, write, html: shown.map(item => `${opeTag(row, item.line)}${esc(item.text).replace(/\n/g, '<br>')}`).join('<br>'),
        status: write ? `Sera écrit dans « ${column} » de Projets, à la suite de ce qui y est déjà (rien n'est effacé).` : `Déjà dans « ${column} » de Projets : rien à écrire.`
      };
    }
    if (id === 'lib') {
      const shown = row.lines.filter(line => line.infos && L.INFO_COLUMNS.some(col => line.infos[col.id]));
      if (!shown.length) return { empty: true, html: FAINT, write: false, status: 'Aucun libellé ni ligne budgétaire dans UB Invest.' };
      const changed = shown.filter(line => infoIndex && infoIndex.has(row.key + '|' + line.ope));
      const part = (line, col) => esc(line.infos[col] || '—'), was = value => (value == null ? '' : String(value).trim());
      const what = line => { const item = infoIndex.get(row.key + '|' + line.ope), cols = L.INFO_COLUMNS.filter(col => col.id in item.fields); return `${line.ope} (${cols.map(col => col.label + (was(item.before[col.id]) ? ' : avant « ' + was(item.before[col.id]) + ' »' : ' : nouveau')).join(', ')})`; };
      return {
        empty: false, write: written && changed.length > 0,
        html: shown.map(line => `${opeTag(row, line)}${part(line, 'Libelle_Operation_IGEO')} <small>· ${part(line, 'Ligne_Budgetaire_IGEO')}</small>`).join('<br>'),
        status: written && changed.length ? `Sera écrit dans Lignes_OPE : ${changed.map(what).join(' ; ')}.` : 'Libellé et ligne budgétaire déjà identiques dans Lignes_OPE, ou projet pas écrit.'
      };
    }
    if (id === 'bail') {
      const shown = row.lines.map(line => {
        const raw = (entry.opes.find(ope => ope.key === line.key) || {}).bailleurs || [], b = line.bailleur;
        const names = b && b.e.length ? b.e.concat(b.unknown.map(name => name + ' ?')) : raw.map(canonBailleur);
        return { line, names, fill: !!(written && b && b.on && (line.isNew || b.write) && b.e.length) };
      }).filter(item => item.names.length);
      if (!shown.length) return { empty: true, html: FAINT, write: false, status: 'Aucun financeur dans UB Invest.' };
      const write = shown.some(item => item.fill);
      return {
        empty: false, write, html: shown.map(item => `${opeTag(row, item.line)}${esc(item.names.join(' + '))}`).join('<br>'),
        status: write ? 'Le bailleur sera noté dans « Bailleur » de la ligne OPE (Grands programmes).' : 'Financeur d\'UB Invest ; déjà noté sur la ligne OPE ou rien à noter.'
      };
    }
    // Budget du projet (10/12/2026, Antoine : « la part de chaque projet est forcément dispo sur UB Invest » ; « une colonne "sans masse" plutôt que de deviner ») : la part du projet dans chaque OPE, année par année, posée dans
    // les colonnes « sans masse » de Projets. Les trois masses saisies dans la fiche ne sont jamais touchées : seul ce qu'elles ne couvrent pas va « sans masse ».
    if (id === 'part') {
      const shown = row.lines.filter(line => line.share && line.share.on);
      if (!shown.length) return { empty: true, html: FAINT, write: false, status: 'Aucune part de ce projet à poser dans la fiche (aucun montant dans UB Invest).' };
      const write = written && shown.some(line => line.share.write);
      const yearsOf = line => Object.keys(line.share.wanted).map(Number).filter(year => line.share.wanted[year] !== 0).sort((a, b) => a - b);
      const status = shown.map(line => {
        const share = line.share, head = `${line.ope} : `;
        if (share.why) return `${head}pas écrit, ${share.why}`;
        if (!share.write) return `${head}déjà dans la fiche, identique.`;
        return `${head}${share.cells.map(cell => `${cell.year} → ${money(cell.value)} € sans masse${cell.typed ? ` (${money(cell.typed)} € déjà répartis par masse)` : ''}${cell.before != null && Number(cell.before) !== 0 ? `, avant ${money(cell.before)} €` : ''}`).join(' ; ')}${share.unsplit ? `. UB Invest ne donne pas l'année de ${money(share.unsplit.amount)} € : posés sur ${share.unsplit.year}, l'année du N° OPE` : ''}.`;
      }).join(' ');
      return {
        empty: false, write,
        html: shown.map(line => {
          const years = yearsOf(line);
          const body = line.share.why && !years.length ? '<small>pas écrit</small>' : years.map(year => `${year} : ${money(line.share.wanted[year])} €`).join(' · ') + (line.share.why ? ' <small>pas écrit</small>' : '');
          return `${opeTag(row, line)}${body}`;
        }).join('<br>'),
        status: (write ? 'Sera écrit « sans masse » dans la fiche du projet (annulable avec le lot). ' : 'Rien à écrire. ') + status
      };
    }
    // Ouverture OPE (07/12/2026, Antoine : « date ouverture OPE : stockée dans la table OPE ») : la date d'ouverture de chaque OPE dans UB Invest, écrite dans `Lignes_OPE.Date_ouverture_OPE` ; ce n'est ni le début du projet ni la création de la fiche.
    if (id === 'open') {
      const shown = row.lines.filter(line => line.opening && line.opening.e);
      if (!shown.length) return { empty: true, html: FAINT, write: false, status: 'Aucune date d\'ouverture dans UB Invest.' };
      const write = shown.some(line => line.opening.e !== line.opening.g);
      return {
        empty: false, write, html: shown.map(line => `${opeTag(row, line)}${esc(dateFr(line.opening.e))}${line.opening.g && line.opening.g !== line.opening.e ? ` <small>avant : ${esc(dateFr(line.opening.g))}</small>` : ''}`).join('<br>'),
        status: write ? 'Sera écrite dans « Date d\'ouverture de l\'OPE » de la ligne OPE.' : 'Déjà dans la ligne OPE, identique.'
      };
    }
    // Date limite de financement (07/12/2026, Antoine : « garder les deux dates et parfois pouvoir les afficher ») : celle de la fiche projet de Grist, à voir, jamais écrite par l'import.
    if (id === 'limit') {
      const project = row.target || (row.match && row.match.projectId ? state.ctx.projectById.get(Number(row.match.projectId)) : null), limit = row.cells.end && row.cells.end.limit, ope = row.cells.end && row.cells.end.v;
      const status = 'Saisie dans la fiche projet : l\'import ne la modifie jamais.';
      if (!project) return { empty: true, html: FAINT, write: false, status: 'Projet pas encore dans Grist : pas de date limite.' };
      if (!limit) return { empty: true, html: FAINT, write: false, status: 'Aucune date limite de financement dans la fiche projet. ' + status };
      return { empty: false, write: false, html: `${esc(dateFr(limit))}${ope && ope !== limit ? ` <small>Fin OPE ${esc(dateFr(ope))}</small>` : ''}`, status };
    }
    // Montants : l'attribué et le consommé / disponible de chaque OPE, tels que l'export les donne.
    const amt = row.lines.filter(line => line.amounts && Object.keys(line.amounts).some(k => k !== 'conflict' && line.amounts[k] != null));
    if (!amt.length) return { empty: true, html: FAINT, write: false, status: 'Aucun montant dans UB Invest.' };
    const fmt = v => (v == null ? '—' : money(v) + ' €');
    const changed = row.lines.filter(line => amountIndex && amountIndex.has(row.key + '|' + line.ope));
    return {
      empty: false, write: written && changed.length > 0,
      html: amt.map(line => { const a = line.amounts; return `${opeTag(row, line)}attribué ${fmt(a.Montant_attribue)} · consommé AE ${fmt(a.Consomme_AE)} / CP ${fmt(a[L.CP_COLUMN])} · disponible AE ${fmt(a.Disponible_AE)} / CP ${fmt(a.Disponible_CP)}${a.Date_fin_OPE != null ? ` · Fin OPE ${dayFr(a.Date_fin_OPE)}` : ''}`; }).join('<br>'),
      status: written && changed.length ? `Change dans Lignes_OPE : ${changed.map(line => `${line.ope} (${amountIndex.get(row.key + '|' + line.ope).changes.map(c => c.label).join(', ')})`).join(' ; ')}.` : 'Montants déjà identiques dans Lignes_OPE, ou projet pas écrit.'
    };
  }
  function xcTd(row, id) {
    const c = xcContent(row, id), key = row.key + '|' + id, open = state.xOpen.has(key);
    const wait = c.write && row.anomalies ? ' Pas encore : le projet est « À régler » et n\'est pas écrit tant qu\'il ne l\'est pas.' : '';
    return `<td class="ih-xc ih-xc-${id}${open ? ' is-open' : ''}${c.write ? ' is-write' : ''}${c.empty ? ' is-empty' : ''}" data-ih-xc="${esc(key)}" tabindex="0" aria-expanded="${open}" title="${esc(c.status + wait + (c.empty ? '' : ' Clic : ' + (open ? 'replier' : 'tout lire') + '.'))}"><div class="ih-xb">${c.html}</div></td>`;
  }

  function barHtml() {
    const t = state.table;
    // Après un import validé, un nouvel envoi du script ramène TOUS les projets : ceux qui n'ont aucune différence avec Grist (« Inchangés ») ne sont plus proposés d'office
    // (30/11/2026, Antoine) ; la première puce devient « À voir » (tout sauf eux) et ils restent un clic plus loin (puce « Inchangés »), ou trouvés par la recherche.
    // 04/12/2026 (Antoine : « Modifications dit 3 mais aucun projet listé » : le filtre Financeur cachait les 3) : le nombre d'une puce est celui des projets qu'elle montre avec les filtres en cours (financeur,
    // recherche, colonnes) ; sans filtre, c'est le compte du pied de page. Le pied de page, lui, compte toujours tout (ce qui s'écrit ne dépend pas de l'affichage).
    const totals = { all: t.projects - t.okSame, todo: t.todo, later: t.later, rat: t.rows.filter(hasRattach).length, mod: t.okMod, add: t.okAdd, same: t.okSame, skip: t.skip };
    const counts = chipCounts(), amounts = chipAmounts(), filtered = displayFilterParts();
    if (global.ImportRattachementsUI) { const extra = global.ImportRattachementsUI.orphanCount(); totals.rat += extra; counts.rat += extra; } // les lignes « Sans dossier » comptent dans la puce Rattachements
    if (global.ImportSensInverseUI) { const extra = global.ImportSensInverseUI.pendingCount(); totals.todo += extra; counts.todo += extra; } // un projet de Grist qui porte des OPE en trop est « À régler » (review dans les deux sens, 04/12/2026)
    const chipTitle = id => {
      const tip = id === 'all' && t.okSame ? `Tous les projets sauf les ${t.okSame} déjà à jour dans Grist (puce « Inchangés »)` : id === 'same' && t.pendingSame ? `Sans différence d'identité avec Grist ; ${plural(t.pendingSame, 'projet a', 'projets ont')} pourtant quelque chose à écrire (description, montants) : ${t.pendingSame > 1 ? 'ils sont comptés' : 'il est compté'} « à écrire » au pied de page` : '';
      const hidden = (totals[id] || 0) - (counts[id] || 0);
      const cut = filtered.length && hidden > 0 ? `${plural(hidden, 'projet masqué', 'projets masqués')} par : ${filtered.join(', ')}` : '';
      const absent = id === 'todo' && counts.todo ? sumAmount(state.table.rows.filter(row => row.state === 'add' && rowMatchesFilter(row, 'todo', null))) : 0;
      const text = [counts[id] ? `${euros(amounts[id])} attribués${absent && absent !== amounts[id] ? ` (dont ${euros(absent)} de projets absents de Grist)` : ''}` : '', tip, cut].filter(Boolean).join(' · ');
      return text ? ` title="${esc(text)}"` : '';
    };
    const chips = FILTERS.filter(([id]) => (id !== 'later' || t.later || state.filter === 'later') && (id !== 'rat' || counts.rat || state.filter === 'rat')).map(([id, label]) => `<button type="button" class="ih-chip${state.filter === id ? ' is-on' : ''}${id !== 'all' && !counts[id] ? ' is-zero' : ''}" data-ih-filter="${id}" aria-pressed="${state.filter === id}"${chipTitle(id)}>${id === 'all' && t.okSame ? 'À voir' : label} <span class="kanban-count">${counts[id] || 0}</span></button>`).join('');
    return `<div class="project-filters ih-bar" role="search" aria-label="Filtres de l'import">
      ${backHtml()}
      ${tabsHtml()}
      <div class="ih-chips" role="group" aria-label="Filtrer les projets">${chips}</div>
      <label class="filter-search"><span class="visually-hidden">Recherche</span><input id="ih-search" type="search" placeholder="Chercher : titre complet, acronyme, N° OPE…" title="Cherche dans tout le tableau : statut, titre complet, acronyme, programme, dates, instance, structure, N° OPE, financeur, N° de décision, le projet de Grist relié et les lignes « Dans Grist » ou « Sans dossier »" autocomplete="off" value="${esc(state.search)}"></label>
      <button type="button" class="btn btn-secondary ih-compact-btn" id="ih-compact" aria-pressed="${state.compact}" aria-label="${state.compact ? 'Afficher l\'en-tête et les puces' : 'Réduire l\'en-tête et les puces'}" title="${state.compact ? 'Afficher de nouveau l\'en-tête du widget, les puces et les compteurs' : 'Réduire : seuls la barre et le tableau restent (retenu pour toi)'}">${state.compact ? '▾ Afficher' : '▴ Réduire'}</button>
 ${bilanPillHtml()}
      ${colsHtml()}
      <div class="ih-tools"><button type="button" class="btn btn-secondary" id="ih-tools-btn" aria-haspopup="true" aria-expanded="${state.tools}">⋯ Outils</button>${toolsMenuHtml()}</div>
    </div>`;
  }

  // Légende du volet « Couleurs » : une ligne par couleur, avec ce qu'elle veut dire pour l'écriture.
  function legendHtml() {
    const sw = (cls, label, hint) => `<span><i class="ih-sw c-${cls}"></i><span><b>${label}</b><em>${hint}</em></span></span>`;
    return `<div class="ih-legend" aria-label="Légende">${sw('add', 'Ajouté', 'Ce qui sera créé dans Grist (projet, ligne OPE ou valeur).')}${sw('fill', 'Modifié', 'Valeur d\'UB Invest prise : elle complète une cellule vide ou remplace celle de Grist.')}${sw('conf', 'Écart à régler', 'UB Invest et Grist ne sont pas d\'accord : choisis ce que tu gardes (Grist ou UB Invest). Le projet reste « À régler » et n\'est pas écrit tant que ce n\'est pas fait.')}${sw('bad', 'Anomalie à régler', 'Bloque l\'écriture du projet tant qu\'elle n\'est pas réglée.')}<span class="ih-hint">Clique sur une valeur du tableau pour la changer.</span></div>`;
  }

  // Boutons d'une confirmation (30/11/2026, Antoine : deux liens de même couleur séparés par un espace, « pas clair du tout ») : le geste qui retire ou
  // défait est un bouton rouge plein, celui qui garde est vert, à distance l'un de l'autre. Les ids et attributs de clic ne changent pas.
  const dangerBtn = (attrs, label) => `<button type="button" class="ih-cbtn is-danger" ${attrs}>${label}</button>`;
  const keepBtn = (attrs, label) => `<button type="button" class="ih-cbtn is-keep" ${attrs}>${label}</button>`;
  const confirmBtns = (yes, no) => `<span class="ih-confirm-btns">${yes}${no}</span>`;

  // Les cinq volets du bandeau d'état sont des puces d'une ligne qui ouvrent leur contenu dans un volet sur le côté (rien ne pousse le tableau vers le bas) ;
  // « formulaire » n'a pas de puce, il s'ouvre depuis le menu ⋯ Outils. Les autres boîtes (lots écrits, BO) restent des volets dans la page.
  const PILLS = new Set(['envois', 'montants', 'checks', 'totals', 'rangs', 'legende', 'formulaire', 'correspondances']);
  // Intitulé court de la puce (une seule ligne) ; le titre complet est dans l'infobulle et en tête du volet.
  const PILL_SHORT = { envois: 'Envois', montants: 'Montants', checks: 'Contrôles', totals: 'Totaux', rangs: 'Rangs OPE' };
  function toneOf(id) {
    if (id === 'envois') return (state.cards || []).some(card => card.status === 'A valider') ? 'is-warn' : 'is-ok';   // à relire OU mis de côté (incomplet, doublé) : un envoi que le widget n'a pas pris ne passe jamais inaperçu
    if (id === 'checks') return state.issues.length ? 'is-warn' : 'is-ok';
    if (id === 'totals') return state.totals && state.totals.available ? (state.totals.gaps ? 'is-bad' : 'is-ok') : 'is-off';
    if (id === 'montants') return 'is-info';
    if (id === 'rangs') return rangsFound().count ? 'is-warn' : 'is-ok';
    return 'is-off';
  }
  function boxHtml(id, title, summary, body, open) {
    if (PILLS.has(id)) {
      return `<details class="ih-box ih-vol ${toneOf(id)}" data-ih-box="${id}"${state.openBoxes.has(id) ? ' open' : ''}><summary title="${esc(title)}"><strong>${PILL_SHORT[id] || title}</strong>${summary ? ` <span class="ih-muted">${summary}</span>` : ''}</summary><div class="ih-box-body"><div class="ih-drawer-head"><h3 class="ih-drawer-title">${title}</h3><button type="button" class="ih-drawer-x" data-ih-close-box="${id}" aria-label="Fermer">✕</button></div>${body}</div></details>`;
    }
    const isOpen = open || state.openBoxes.has(id);
    return `<details class="ih-box" data-ih-box="${id}"${isOpen ? ' open' : ''}><summary><strong>${title}</strong>${summary ? ` <span class="ih-muted">${summary}</span>` : ''}</summary><div class="ih-box-body">${body}</div></details>`;
  }

  function checksHtml() {
    const byCheck = new Map();
    state.issues.forEach(issue => { if (!byCheck.has(issue.check)) byCheck.set(issue.check, []); byCheck.get(issue.check).push(issue); });
    const labels = [...L.CHECKS, { id: 'projet-vide', label: 'Chaque ligne a un titre complet de projet' }];
    const list = labels.map(check => {
      const found = byCheck.get(check.id) || [];
      return `<li class="${found.length ? 'is-warn' : 'is-ok'}"><span aria-hidden="true">${found.length ? '⚠' : '✓'}</span> ${esc(check.label)}${found.length ? ` <strong>${plural(found.length, 'écart', 'écarts')}</strong>` : ''}</li>`;
    }).join('');
    const details = state.issues.length
      ? `<table class="ih-table"><thead><tr><th>N° OPE</th><th>${L.NAME_LABEL}</th><th>Écart</th></tr></thead><tbody>${state.issues.slice(0, 200).map(i => `<tr class="${i.level === 'error' ? 'is-error' : ''}"><td class="ih-mono">${esc(i.ope)}</td><td>${esc(i.project)}</td><td>${esc(i.message)}</td></tr>`).join('')}</tbody></table>${state.issues.length > 200 ? `<p class="ih-muted">… et ${state.issues.length - 200} autres.</p>` : ''}`
      : '<p class="ih-muted">Aucun écart.</p>';
    return `<ul class="ih-checks">${list}</ul>${details}`;
  }

  function totalsHtml(options) {
    const t = state.totals;
    if (!t || !t.available) return `<p class="ih-muted">Le détail BO (table ${L.DETAIL_TABLE}, export FD02) n'est pas encore importé : le contrôle des totaux UB Invest / BO est impossible pour l'instant.</p>`;
    const gaps = t.rows.filter(r => r.status !== 'ok');
    const head = `<p class="${t.gaps ? 'ih-warn' : 'ih-okline'}"><strong>${t.gaps ? '⚠' : '✓'}</strong> Consommé UB Invest, comparé à la somme du détail BO : <strong>${t.gaps ? plural(t.gaps, 'OPE en écart', 'OPE en écart') : 'tous les OPE concordent'}</strong> sur ${t.rows.length}. Total AE ${money(t.total.export.ae)} / ${money(t.total.detail.ae)}, CP ${money(t.total.export.cp)} / ${money(t.total.detail.cp)} (UB Invest / détail BO).</p>`;
    const rows = gaps.slice(0, options && options.max || 30).map(r => `<tr><td class="ih-mono">${esc(r.ope)}</td><td>${esc(r.project)}</td><td class="ih-num">${money(r.exportAE)}</td><td class="ih-num">${r.status === 'sans-detail' ? '—' : money(r.detailAE)}</td><td class="ih-num">${money(r.exportCP)}</td><td class="ih-num">${r.status === 'sans-detail' ? '—' : money(r.detailCP)}</td><td>${r.status === 'sans-detail' ? 'Aucun détail' : 'Écart de ' + money(r.diffAE) + ' AE, ' + money(r.diffCP) + ' CP'}</td></tr>`).join('');
    const table = gaps.length ? `<table class="ih-table"><thead><tr><th>N° OPE</th><th>${L.NAME_LABEL}</th><th>AE UB Invest</th><th>AE détail BO</th><th>CP UB Invest</th><th>CP détail BO</th><th></th></tr></thead><tbody>${rows}</tbody></table>${gaps.length > 30 ? `<p class="ih-muted">… et ${gaps.length - 30} autres.</p>` : ''}` : '';
    const extra = t.extra.length ? `<p class="ih-muted">${plural(t.extra.length, 'N° OPE présent', 'N° OPE présents')} dans le détail BO mais pas dans UB Invest.</p>` : '';
    return head + table + extra;
  }

  // Éditeur d'une cellule (un champ du projet, ou la structure d'une ligne OPE) : choix dans la liste de Grist, date, ou texte.
  function optionsOf(kind, cell) {
    if (kind === 'prog') return state.ctx.programmeList.map(p => p.label);
    if (kind === 's') return state.ctx.structureList.map(s => s.label);
    if (kind === 'inst') return state.ctx.instance.seanceList.slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.label.localeCompare(b.label, 'fr'))).map(item => item.label);
    if (kind === 'stat') { const list = state.ctx.statusChoices || []; return cell && cell.willAdd && !list.includes(cell.v) ? list.concat([cell.v]) : list; }
    return null;
  }
  // Un choix dans une liste est montré en LISTE OUVERTE (toutes les valeurs d'un coup, grande, lisible) dans le panneau d'édition : il ne s'applique qu'au clic sur Valider
  // (ou Entrée, ou double-clic sur une valeur). Rien n'est sélectionné d'avance quand la case n'a pas de valeur déjà choisie.
  // Les entrées sont [valeur, libellé HTML], ou { group: 'titre', items: [...] } pour un groupe titré (suggestion, puis tous les autres).
  // Champ de recherche des longues listes (30/11/2026, Antoine : « il me faut un champ de texte pour sélection dynamique sinon impossible à trouver ») : à partir de SEARCH_MIN valeurs,
  // le <select> porte data-ss et SearchSelect (composant) lui ajoute un champ qui filtre ses options ; le <select> reste la source de vérité.
  const SEARCH_MIN = global.SearchSelect ? global.SearchSelect.MIN_OPTIONS : 10;
  const optionCount = options => options.reduce((n, o) => n + (o.group ? o.items.length : 1), 0);
  const searchAttr = (options, mode) => (optionCount(options) >= SEARCH_MIN ? ` data-ss="${mode}"` : '');
  const listbox = (attrs, options, selected) => {
    const rows = options.reduce((n, o) => n + (o.group ? o.items.length + 1 : 1), 0);
    const one = ([value, label]) => `<option value="${esc(value)}" title="${esc(String(label).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'))}"${selected != null && value === selected ? ' selected' : ''}>${label}</option>`;
    return `<select size="${Math.min(Math.max(rows, 3), 9)}"${searchAttr(options, 'open')} ${attrs}>${options.map(o => (o.group ? `<optgroup label="${esc(o.group)}">${o.items.map(one).join('')}</optgroup>` : one(o))).join('')}</select>`;
  };
  // Liste à une seule ligne, sans « size » (01/12/2026, Antoine : « je ne comprends rien du tout » devant une fenêtre dont la moitié était une grande liste de types) : le type d'une ligne est
  // facultatif, il n'a pas à occuper 9 lignes ; la valeur par défaut « Ne pas indiquer » reste visible.
  const plainSelect = (attrs, options, selected) => `<select ${attrs}>${options.map(([value, label]) => `<option value="${esc(value)}"${value === selected ? ' selected' : ''}>${label}</option>`).join('')}</select>`;
  // Liste FERMÉE (30/11/2026, Antoine : « trop long d'avoir la dropdown déjà ouverte ») : pour les longues listes (programmes, structures, statuts), le panneau ne montre qu'une
  // ligne ; un clic l'ouvre. Le premier choix est une invite grisée : tant qu'on n'a rien choisi, Valider reste indisponible.
  const closedList = (attrs, options, selected, placeholder) => {
    const one = ([value, label]) => `<option value="${esc(value)}" title="${esc(String(label).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'))}"${selected != null && value === selected ? ' selected' : ''}>${label}</option>`;
    return `<select${searchAttr(options, 'closed')} ${attrs}><option value=""${selected == null ? ' selected' : ''} disabled hidden>${esc(placeholder)}</option>${options.map(o => (o.group ? `<optgroup label="${esc(o.group)}">${o.items.map(one).join('')}</optgroup>` : one(o))).join('')}</select>`;
  };
  // Raccourcis de la suggestion : de grands boutons au-dessus de la liste fermée ; cliquer l'un choisit la valeur correspondante dans la liste (rien n'est appliqué avant Valider).
  const quickPicks = quicks => `<div class="ih-quick" role="group" aria-label="Suggestions">${quicks.map(q => `<button type="button" class="ih-quick-btn" data-ih-quick="${esc(q.value)}" aria-pressed="false"><b>${q.title}</b><small>${q.note}</small></button>`).join('')}</div>`;
  // La ligne de l'export est rapprochée d'un projet de Grist (confirmé, ou piste « nom proche ») : c'est lui que les cases comparent.
  // Nom complet de la structure à côté de son acronyme quand il est rempli dans Structures (30/11/2026, Antoine : « « CRPP — Centre de Recherche Paul Pascal » ») : suggestion, liste, recherche.
  const structureShown = label => {
    const found = label && state.ctx && state.ctx.structureList ? state.ctx.structureList.find(item => item.label === label) : null;
    return found && found.full && found.full !== label ? `${label} — ${found.full}` : label;
  };
  const hasGristProject = row => !!row.target || (row.state === 'tbd' && !!row.match.projectId);
  // Commentaire saisi dans le panneau (30/11/2026, Antoine : « pouvoir ajouter un commentaire, par exemple sur la ligne OPE dans ma cellule commentaire OPE, depuis le panneau de revue ») :
  // un champ texte sous la valeur. Il s'écrit dans la colonne de l'équipe, jamais dans celle du commentaire d'UB Invest ; il suit le brouillon (Ctrl+Z) et part à « Écrire ».
  function commentHtml(row, comment, what, label, column) {
    if (!comment || row.state === 'skip') return '';
    const value = comment.edit !== null ? comment.edit : comment.g;
    const note = comment.g ? 'Ce que tu écris remplace le commentaire actuel de Grist (affiché ici) ; vide, il l\'efface.' : (row.target ? 'Vide dans Grist : ce que tu écris y sera ajouté.' : 'Écrit dans le projet à sa création.');
    const added = comment.note ? `<p class="ih-edit-note ih-edit-added"><b>Ajouté à la suite, sans rien effacer :</b> ${esc(comment.note)}</p>` : '';
    return `${added}<div class="ih-edit-comment"><label class="ih-edit-sub" for="ih-cmt-${esc(comment.id)}">${esc(label)}</label><textarea id="ih-cmt-${esc(comment.id)}" class="ih-in ih-comment" rows="3" data-ih-in="${esc(comment.id)}" data-ih-type="comment" data-ih-row="${esc(row.key)}" data-ih-orig="${esc(comment.g)}" aria-label="${esc(label)}">${esc(value)}</textarea><p class="ih-edit-note">${esc(note)} (${esc(column)}).</p></div>`;
  }
  // Appliquer un choix d'écart à plusieurs projets (01/12/2026, Antoine : « valider, valider pour toutes les valeurs similaires, valider pour toute la colonne, avec une confirmation ») :
  // sous la liste « Garder Grist / Prendre UB Invest », trois portées (ce projet seulement, d'office ; les semblables ; toute la colonne parmi les projets affichés) puis le même « Valider » ;
  // hors « ce projet seulement », une confirmation en boutons colorés dit combien de projets sont touchés. Un seul Ctrl+Z défait le tout. La portée est oubliée à chaque case ouverte.
  const visibleKeySet = () => new Set(state.table.rows.filter(rowMatches).map(row => row.key));
  const scopeOf = () => (state.scope && state.scope.id === state.editing ? state.scope.value : 'one');
  function scopeHtml(cell) {
    const { similar, column } = L.bulkConf(state.table, cell.id, visibleKeySet());
    if (!similar.length && !column.length) return '';
    const scope = scopeOf() === 'similar' && !similar.length ? 'one' : scopeOf() === 'column' && !column.length ? 'one' : scopeOf();
    const opt = (value, label, hint) => `<label class="ih-scope-opt"><input type="radio" name="ih-scope" data-ih-scope="${value}"${scope === value ? ' checked' : ''}> ${label}${hint ? ` <small>${hint}</small>` : ''}</label>`;
    return `<fieldset class="ih-scope"><legend class="ih-edit-sub">Appliquer ce choix à</legend>${opt('one', 'ce projet seulement')}`
      + (similar.length ? opt('similar', `${similar.length === 1 ? 'l\'autre écart semblable' : `les ${similar.length} écarts semblables`}`, 'affichés, même valeur dans Grist et dans UB Invest') : '')
      + (column.length ? opt('column', `toute la colonne « ${esc(L.KIND_LABEL[cell.kind])} »`, `${plural(column.length, 'autre écart affiché', 'autres écarts affichés')}`) : '') + '</fieldset>';
  }
  const goBtn = (attrs, label) => `<button type="button" class="ih-cbtn is-go" ${attrs}>${label}</button>`;
  function bulkFootHtml(cell, pending) {
    const total = pending.n + 1, label = L.KIND_LABEL[cell.kind];
    const what = pending.side === 'grist' ? CoreLabels.keepGristFor(total) : CoreLabels.takeUbFor(total);
    return `<div class="ih-edit-foot ih-edit-bulk" role="alertdialog" aria-label="Confirmer"><p class="ih-edit-bulktext"><b>${what} ?</b> `
      + `${pending.scope === 'similar' ? `Écarts « ${esc(label)} » affichés qui disent la même chose (même valeur dans Grist et dans UB Invest), pas ceux que le filtre masque.` : `Tous les écarts « ${esc(label)} » affichés dans le tableau, pas ceux que le filtre masque.`} `
      + 'Rien n\'est écrit dans Grist avant « Écrire » ; un seul Ctrl+Z défait tout.</p>'
      + `${confirmBtns(goBtn('data-ih-bulk-yes="1"', `Oui : ${what}`), keepBtn('data-ih-bulk-one="1"', 'Seulement celui-ci'))} <button type="button" class="btn btn-secondary" data-ih-bulk-no="1">Retour</button></div>`;
  }
  function editorHtml(cell, row) {
    const id = esc(cell.id), label = esc(L.KIND_LABEL[cell.kind]);
    const attrs = `class="ih-in ih-list" data-ih-in="${id}" data-ih-type="cell" aria-label="${label}"`;
    let control;
    const options = optionsOf(cell.kind, cell);
    // Instance rattachée (30/11/2026) : instance inconnue de Grist = la liste des instances de Grist (le choix est retenu pour toutes les lignes du même nom) ; sinon les séances, celles du même jour d'abord.
    if (cell.kind === 'inst' && row && row.inst) {
      const m = row.inst, I = state.ctx.instance;
      if (cell.pending === 'type') {
        const types = I.typeList.slice().sort((a, b) => a.name.localeCompare(b.name, 'fr')), near = new Set((m.candidates || []).map(t => t.id));
        const items = types.map(t => [String(t.id), esc(t.name)]);
        const top = items.filter(([v]) => near.has(Number(v)));
        return closedList(`class="ih-in ih-list" data-ih-in="${esc(m.typeKey)}" data-ih-type="insttype" data-ih-row="${esc(row.key)}" aria-label="Instance de Grist pour « ${esc(m.name)} »"`,
          top.length ? [{ group: 'Instances qui ressemblent', items: top.map(([v, l]) => [v, l]) }, { group: 'Toutes les instances', items: items.filter(([v]) => !near.has(Number(v))) }] : items, null, `Choisir l'instance de Grist (${items.length})…`);
      }
      if (cell.state !== 'conf' && options && options.length) {
        const all = options.map(o => [o, esc(o)]), sameDay = (m.sameDay || []).filter(label => options.includes(label));
        const groups = sameDay.length ? [{ group: 'Séances du même jour', items: sameDay.map(label => [label, esc(label)]) }, { group: 'Toutes les séances', items: all.filter(([v]) => !sameDay.includes(v)).concat([['__none', 'Ne pas renseigner']]) }] : all.concat([['__none', 'Ne pas renseigner']]);
        return closedList(`class="ih-in ih-list" data-ih-in="${esc(cell.id)}" data-ih-type="cell" aria-label="Séance"`, groups, options.includes(cell.v) ? cell.v : null, `Choisir une séance (${options.length})…`);
      }
    }
    // 30/11/2026 (Antoine : « l'import confond deux projets, je veux ajouter comme dit dans l'export sans toucher au projet existant ») : le panneau du Projet ne propose pas
    // seulement de garder le nom de Grist ou de prendre celui de l'export : ce peut être un AUTRE projet. Le projet de Grist n'est alors jamais modifié.
    const notSame = cell.kind === 'name' && row && hasGristProject(row);
    if (cell.state === 'conf') {
      // 01/12/2026 (Antoine : « on ne lit pas la fin de la ligne ») : une liste ouverte ne passe pas à la ligne, le texte long était coupé à droite. Les libellés restent courts ;
      // les valeurs entières sont dans les faits du haut du panneau, et l'explication de « nouveau projet » est dans la note sous la liste.
      // Point 20 (07/12/2026) : sur un titre complet ou un acronyme, le choix le dit (« Prendre le titre complet de l'export : … »), jamais seulement « l'export ». Une liste fermée ne passe pas à la ligne :
      // la valeur est raccourcie pour que le libellé entier tienne (70 signes ; la liste en montre une quinzaine de plus), la valeur entière est dite plus haut dans la fenêtre (« Dans Grist » / « Dans l'export », ou le tableau de contexte).
      // 08/12/2026 (Antoine : « « garder grist : [acronyme] » ou « prendre l'import [acronyme] », c'est encore le même retour, ce n'est pas clair ») : le bouton dit le côté, toujours
      // « Garder Grist : X » / « Prendre UB Invest : Y » (CoreLabels) ; le champ concerné (titre complet, acronyme…) est dit une fois, dans le titre de la fenêtre.
      const wide = cell.kind === 'name' || cell.kind === 'acr' ? 48 : 40;
      // Le nom d'UB Invest ne remplace jamais le titre complet d'un projet de Grist par un nom plus COURT et sans rapport avec lui (Antoine, 10/12/2026) : pas de « Prendre UB Invest » dans ce cas.
      const choices = [[cell.g, esc(CoreLabels.keepGrist(shownValue(cell.kind, cell.g), wide))]];
      if (!(notSame && cell.g != null && cell.alt != null && !L.titleReplaceable(cell.g, cell.alt))) choices.push([cell.alt, esc(CoreLabels.takeUb(shownValue(cell.kind, cell.alt), wide))]);
      // 03/12/2026 (Antoine : « un projet à part MAIS avec le projet similaire en projet parent ») : « nouveau projet » peut aussi être relié à un projet parent (le plus ancien des semblables est proposé, modifiable).
      if (notSame) { choices.push(['__new', 'Ce n\'est pas le même projet : créer un nouveau projet']); if (canChild()) choices.push(['__child', 'Pas le même projet : nouveau, avec un projet parent…']); choices.push(['__other', 'Ce n\'est pas celui-là : choisir un autre projet de Grist…']); }
      control = listbox(attrs, choices, null) + (notSame ? '<p class="ih-edit-note ih-edit-listnote">« Créer un nouveau projet » ne modifie pas le projet de Grist.</p>' : '') + scopeHtml(cell);
    } else if (options && options.length) {
      // Une structure se retrouve par son nom complet autant que par son acronyme (la valeur écrite reste l'acronyme) : le nom suit l'acronyme dans la liste, et la recherche le lit.
      const shownOf = o => esc(cell.kind === 's' ? structureShown(o) : o);
      const all = options.map(o => [o, shownOf(o)]), near = cell.state === 'bad' && cell.hint ? options.find(o => o === cell.hint) : null;
      const placeholder = `Choisir dans la liste (${options.length})…`;
      if (near) {
        // Valeur inconnue avec un libellé proche (30/11/2026) : la suggestion passe EN HAUT (boutons, puis premier groupe de la liste) ; pour un programme, on propose aussi de renommer
        // celui de Grist comme UB Invest l'appelle. Rien n'est présélectionné : choisir la suggestion reste un geste, puis Valider.
        const programme = cell.kind === 'prog' && state.ctx.canRename ? state.ctx.programmeList.find(p => p.label === near) : null;
        const top = [[near, `${shownOf(near)} · suggestion`]], quicks = [{ value: near, title: shownOf(near), note: programme ? 'Suggestion : le libellé le plus proche dans Grist' : 'Suggestion : le libellé le plus proche' }];
        const exportName = row && row.entry ? String(row.entry.programme || '').trim() : ''; // le nom de la ligne d'export, jamais celui de Grist auquel `cell.e` est parfois ramené (point 19)
        if (programme && exportName && exportName !== programme.label) {
          top.push([`__rename:${programme.id}`, `Renommer « ${esc(near)} » en « ${esc(exportName)} »`]);
          quicks.push({ value: `__rename:${programme.id}`, title: 'Renommer comme UB Invest', note: `Le programme de Grist « ${esc(near)} » devient « ${esc(exportName)} » (annulable)` });
        }
        control = quickPicks(quicks) + '<p class="ih-edit-sub">Ou une autre valeur de la liste</p>'
          + closedList(attrs, [{ group: programme ? 'Suggestion' : 'Suggestion (libellé proche)', items: top }, { group: 'Tous les autres', items: all.filter(([value]) => value !== near).concat([['__none', 'Ne pas renseigner']]) }], null, placeholder);
      } else control = closedList(attrs, all.concat([['__none', 'Ne pas renseigner']]), options.includes(cell.v) ? cell.v : null, placeholder);
    } else if (cell.kind === 'start' || cell.kind === 'end') {
      control = DateInput.markup({ cls: 'ih-in ih-big', iso: cell.v || '', aria: L.KIND_LABEL[cell.kind], attrs: `data-ih-in="${id}" data-ih-type="cell"` });
    } else {
      control = `<input type="text" class="ih-in ih-big" data-ih-in="${id}" data-ih-type="cell" aria-label="${label}" value="${esc(cell.v || '')}">`;
    }
    if (notSame && cell.state !== 'conf') control += `<p class="ih-edit-notsame">Ce n'est pas le même projet ? <button type="button" class="ih-linkbtn" data-ih-notsame="new">Créer un nouveau projet</button> ${canChild() ? '<button type="button" class="ih-linkbtn" data-ih-notsame="child">Nouveau projet avec un parent…</button> ' : ''}<button type="button" class="ih-linkbtn" data-ih-notsame="other">Choisir un autre projet de Grist…</button><small>Le projet de Grist n'est pas touché.</small></p>`;
    const others = L.similarBad(state.table, cell.id).length;
    if (others) control += `<label class="ih-all"><input type="checkbox" data-ih-all${state.applyAll ? ' checked' : ''}> Appliquer aussi ${others === 1 ? 'à l\'autre' : `aux ${others} autres`} « ${esc(cell.raw)} »</label>`;
    return control;
  }
  // Instance rattachée (30/11/2026) : texte court de la case quand la séance n'existe pas encore, et son explication.
  function instanceInfoOf(cell) { const hit = state.table && state.table.rows.find(item => item.cells.inst === cell); return hit && hit.inst ? hit.inst : null; }
  function instancePending(cell) {
    const m = instanceInfoOf(cell);
    if (!m) return '';
    if (cell.pending === 'partial') return m.name ? `${shortLabel(m.name, 30)} · sans date` : 'date seule'; // information, pas un souci : gris, sans ⚠ ni italique (code couleur du 07/12/2026)
    if (cell.pending === 'type') return `? ${shortLabel(m.name, 30)}`;
    return '';
  }
  function instanceTitle(cell) {
    const m = instanceInfoOf(cell);
    if (!m) return '';
    if (cell.none) return `Tu as choisi de ne pas rattacher d'instance à ce projet (« ${m.name} », ${dateFr(m.date)}). Clique pour revenir dessus.`;
    if (cell.pending === 'partial') return m.why;
    const wait = cell.toSettle ? ' Le projet reste « À régler » tant que ce n\'est pas tranché.' : '';
    if (cell.pending === 'type') return `« ${m.name} » (${dateFr(m.date)}) : aucune instance de Grist ne porte ce nom. Clique pour choisir l'instance, la créer ou ne rien rattacher.${wait}`;
    return '';
  }
  // N° de décision (14/12/2026) : la décision d'UB Invest de la ligne face à la table des décisions d'instances de Grist. Un n° non proposé (plusieurs n°, séance introuvable…) est dit en gris : c'est une information, jamais un souci de plus.
  function decisionInfoOf(cell) { const hit = state.table && state.table.rows.find(item => item.cells.dec === cell); return hit && hit.dec ? hit.dec : null; }
  function decisionPending(cell) {
    const d = decisionInfoOf(cell);
    if (!d) return '';
    if (cell.pending === 'several') return `${d.numbers.length} n° possibles`;
    if (cell.pending === 'ambiguous') return 'plusieurs lignes';
    if (cell.pending === 'rows') return 'n° sur plusieurs décisions';
    if (cell.pending === 'noseance') return `${shortLabel(d.shown || '', 14)} · sans séance`;
    return '';
  }
  function decisionTitle(cell) {
    const d = decisionInfoOf(cell);
    if (!d) return '';
    const known = `Décisions d'UB Invest de cette ligne : ${d.numbers.length ? d.numbers.join(', ') : '(aucune)'}.`;
    if (cell.pending === 'several') return `${known} Plusieurs n° possibles : le widget n'en devine aucun, rien n'est écrit. Choisis la séance de la ligne (colonne « Instance ») pour retenir sa décision.`;
    if (cell.pending === 'ambiguous') return `${known} Plusieurs lignes de même titre se partagent ces décisions : la décision de cette ligne n'est pas devinée, rien n'est écrit.`;
    if (cell.pending === 'rows') return `${known} Ce n° est porté par plusieurs décisions de Grist : rien n'est deviné ni écrit.`;
    if (cell.pending === 'noseance') return `${known} Cette décision n'est pas dans Grist et aucune séance ne peut la porter : une décision se range toujours sous une séance. Rattache d'abord l'instance (colonne « Instance »).`;
    if (d.create) return `${known} Ce n° n'est pas encore dans la table des décisions d'instances : « Écrire » crée la décision sous la séance du même jour, une seule fois pour tous les projets qui la citent, puis relie le projet. Annulable avec l'envoi.`;
    return '';
  }
  function cellInner(cell) {
    if (cell.v == null || cell.v === '') {
      // Instance rattachée : ce que l'export dit quand la séance n'est pas (encore) dans Grist ; un clic sur la case ouvre le panneau qui la crée.
      if (cell.kind === 'inst' && cell.none) return `<span class="v ih-faint" title="${esc(instanceTitle(cell))}">sans instance</span>`;
      if (cell.kind === 'inst' && cell.pending) return `<span class="v ${cell.pending === 'partial' ? 'ih-faint' : 'ih-pend'}" title="${esc(instanceTitle(cell))}">${esc(instancePending(cell))}</span>`;
      if (cell.kind === 'dec' && cell.pending) return `<span class="v ih-faint" title="${esc(decisionTitle(cell))}">${esc(decisionPending(cell))}</span>`;
      return '<span class="v ih-faint">—</span>';
    }
    let html = `<span class="v">${esc(shownValue(cell.kind, cell.v))}</span>${cell.typeTag ? ` <small class="ih-typetag" title="Type de la ligne dans Projets">${esc(cell.typeTag)}</small>` : ''}`;
    if (cell.info && cell.differs) html += `<small class="src" title="Fin OPE d'avant dans Grist, remplacée par celle d'UB Invest quand tu écris">avant : ${esc(shownValue(cell.kind, cell.g))}</small>`;
    if (cell.state === 'conf') html += `<small class="alt">UB Invest : ${esc(shownValue(cell.kind, cell.alt))}</small>`;
    // Le statut d'un projet qui existe déjà n'est jamais proposé par l'import (seulement pour un projet créé) : une valeur ici est celle de Grist (30/11/2026).
    if (cell.kind === 'stat' && cell.state === 'same' && cell.g != null) html += '<small class="src">valeur de Grist, inchangée</small>';
    if (cell.kind === 'dec' && (cell.state === 'fill' || cell.state === 'add') && decisionInfoOf(cell) && decisionInfoOf(cell).create) html += '<small class="src">décision à créer</small>';
    if (cell.state === 'bad') html += `<small class="err">${esc(cell.err)}</small>${cell.hint ? `<small class="hint">proche : ${esc(cell.kind === 's' ? structureShown(cell.hint) : cell.hint)}</small>` : ''}`;
    return html;
  }
  // 03/12/2026 : plusieurs lignes réattribuées / prolongées de même nom, l'export donne plusieurs décisions : l'instance de CETTE ligne n'est pas devinée (rien n'est proposé).
  const instanceAmbiguous = cell => { const m = cell.kind === 'inst' ? instanceInfoOf(cell) : null; return !!(m && m.ambiguous); };
  const endTitle = cell => (cell.state === 'bad' ? 'Fin avant l\'ouverture de l\'OPE : la donnée est à corriger dans UB Invest (elle ne se modifie pas ici). ' : '') + `Fin OPE (UB Invest) : ${cell.e == null ? '(vide)' : shownValue('end', cell.e)} · Fin OPE dans Grist : ${cell.g == null ? '(vide)' : shownValue('end', cell.g)}`
    + (cell.limit ? ` · Date limite de financement (fiche projet) : ${shownValue('end', cell.limit)}` : '') + ' · L\'import n\'écrit que la fin de l\'OPE, jamais la date limite de financement ni la fin du projet.';
  // Début (instance) : la date de la séance rattachée ; rien à choisir (la case n'est pas cliquable), pour la changer on change l'instance.
  const startTitle = cell => (cell.v ? `Début (instance) : ${shownValue('start', cell.v)} · date de la séance d'instance rattachée (${cell.instance}).` : 'Début (instance) : aucune instance rattachée, donc pas de date de début.')
    + ' Pour la changer, change l\'instance. L\'import ne touche jamais à « Date_debut_Projet » (début opérationnel du projet).';
  const cellTitle = cell => (cell.kind === 'start' ? startTitle(cell) : cell.info ? endTitle(cell) : cell.kind === 'inst' && cell.pending ? instanceTitle(cell)
    : cell.kind === 'dec' && (cell.pending || (decisionInfoOf(cell) && decisionInfoOf(cell).create)) ? decisionTitle(cell)
    : instanceAmbiguous(cell) ? 'Plusieurs décisions dans UB Invest et plusieurs lignes réattribuées / prolongées de même titre complet : l\'instance de cette ligne n\'est pas devinée (rien n\'est proposé). Clique pour choisir une séance à la main.'
    : cellTitleBase(cell));
  const cellTitleBase = cell => `Grist : ${cell.g == null ? '(vide)' : shownValue(cell.kind, cell.g)} · UB Invest : ${cell.e == null ? '(vide)' : shownValue(cell.kind, cell.e)}`
    + (cell.via ? ` · UB Invest dit « ${cell.via} » : correspondance retenue (menu ⋯ Outils › Correspondances)` : '')
    + (cell.willAdd ? ` · « ${cell.v} » n'est pas encore dans la liste de choix de ce champ : l'écriture l'y ajoutera.` : '')
    + (cell.kind === 'stat' && cell.state === 'same' && cell.g != null ? ' · Le statut d\'un projet qui existe déjà n\'est jamais changé par l\'import (il ne propose un statut que pour un projet créé).' : '');

  // Description et commentaire finance d'UB Invest (30/11/2026, Antoine : « me les afficher via info-bulles au clic dans l'interface de review ») : un ⓘ dans la cellule du
  // projet (seulement quand l'export en a), qui ouvre une bulle. Il ne change pas la hauteur de la ligne (posé en haut à droite de la cellule).
  const hasInfo = row => !!(row.entry.description || row.entry.comment);
  const infoBtnHtml = row => (hasInfo(row)
    ? `<button type="button" class="ih-bubble-btn${state.info === row.key ? ' is-on' : ''}" data-ih-info="${esc(row.key)}" aria-label="Description et commentaire UB Invest de ${esc(row.entry.name)}" aria-expanded="${state.info === row.key}" title="Description et commentaire d'UB Invest (clic)">ⓘ</button>` : '');
  function cellTd(row, kind) {
    const cell = row.cells[kind], editing = state.editing === cell.id, info = kind === 'name' && hasInfo(row);
    return `<td class="c c-${cell.state}${cell.toSettle ? ' c-open' : ''}${editing ? ' editing' : ''}${kind === 'name' ? ' s2' : ''}${info ? ' has-bubble' : ''}${cell.info ? ' c-info' : ''}${kind === 'name' && row.target ? ' has-open' : ''}"${cell.info || (kind === 'dec' && cell.state !== 'conf') ? '' : ` data-ih-cell="${esc(cell.id)}" tabindex="0"`} title="${esc(cellTitle(cell))}">${cellInner(cell)}${kind === 'name' && global.ImportRattachementsUI ? global.ImportRattachementsUI.toggleHtml(row) : ''}${info ? infoBtnHtml(row) : ''}${kind === 'name' && row.target ? openProjectBtn(row.target) : ''}</td>`;
  }
  // Le projet de Grist de la ligne : un petit bouton ↗ (il ne change pas la hauteur de la ligne) ouvre sa modale ; cliquer ailleurs dans la case ouvre toujours la fenêtre de choix.
  const openProjectBtn = project => `<button type="button" class="ih-open-btn" data-ih-open-project="${esc(project.id)}" aria-label="Ouvrir le projet ${esc(candidateName(project))} (${esc(programmeOf(project) || 'sans programme')})" title="${esc('Ouvrir le projet : ' + nameTip(project))}"></button>`;
  const bubbleEl = () => $('ih-bubble');
  function bubbleHtml() {
    const row = state.info && state.table ? state.table.rows.find(item => item.key === state.info) : null;
    if (!row || !hasInfo(row)) return '';
    const entry = row.entry, texts = row.texts || {};
    // Où en est ce texte dans Projets : rien d'écrit pour un projet écarté ou pas encore décidé ; sinon à écrire, remplacé (avec l'ancienne valeur) ou déjà identique.
    const status = item => {
      if (!item || row.plain) return '';
      if (item.write) return item.g ? `<small class="ih-bubble-state is-diff">Remplacera dans Projets : « ${esc(shortLabel(item.g, 90))} »</small>` : '<small class="ih-bubble-state">À écrire dans Projets à l\'import</small>';
      return '<small class="ih-bubble-state is-ok">Déjà dans Projets, identique</small>';
    };
    const block = (title, body, item) => `<section><h4>${title}</h4>${body}${status(item)}</section>`;
    const commented = entry.opes.filter(ope => ope.comment);
    let html = '';
    if (entry.description) html += block('Description du projet', `<p>${esc(entry.description)}</p>`, texts.desc);
    if (commented.length) html += block('Commentaire de la partie finance', commented.map(ope => `${entry.opes.length > 1 ? `<b class="ih-bubble-ope">${opeIcon(ope.ope)}${esc(ope.ope)}</b>` : ''}<p>${esc(ope.comment)}</p>`).join(''), texts.comment);
    else html += '<section><h4>Commentaire de la partie finance</h4><p class="ih-faint">Aucun commentaire dans UB Invest.</p></section>';
    if (!entry.description) html = '<section><h4>Description du projet</h4><p class="ih-faint">Aucune description dans UB Invest.</p></section>' + html;
    return `<div class="ih-bubble" id="ih-bubble" role="dialog" aria-label="Description et commentaire UB Invest"><div class="ih-bubble-head"><h3>${esc(entry.name)}</h3><button type="button" class="ih-drawer-x" data-ih-info-close aria-label="Fermer">✕</button></div>${html}<p class="ih-bubble-foot">Lus dans UB Invest. À « Écrire », ils vont dans les colonnes <i>Description UB Invest</i> et <i>Commentaire financement UB Invest</i> de Projets.</p></div>`;
  }
  // Sous le ⓘ (au-dessus quand il n'y a pas la place), dans l'écran.
  function placeBubble() {
    const el = bubbleEl(), root = $('ih-root');
    if (!el || !root || !state.info) return;
    const anchor = Array.from(root.querySelectorAll('[data-ih-info]')).find(item => item.getAttribute('data-ih-info') === state.info);
    if (!anchor || !anchor.getBoundingClientRect) return;
    const r = anchor.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, vw = global.innerWidth || 1200, vh = global.innerHeight || 800;
    let top = r.bottom + 6;
    if (top + h > vh - 12) top = r.top - h - 6 >= 12 ? r.top - h - 6 : Math.max(12, vh - h - 12);
    el.style.left = Math.max(12, Math.min(r.left, vw - w - 12)) + 'px';
    el.style.top = top + 'px';
  }
  function closeInfo() {
    state.info = null;
    const el = bubbleEl(); if (el) el.remove();
    const root = $('ih-root'); if (root) root.querySelectorAll('.ih-bubble-btn.is-on').forEach(btn => { btn.classList.remove('is-on'); btn.setAttribute('aria-expanded', 'false'); });
  }

  // Type de la ligne (30/11/2026, Antoine : « si même nom, s'il a un doute il peut me l'indiquer et me proposer d'indiquer si prolongation / réattribution ») : quand Grist a déjà une ligne
  // de ce nom, le panneau le dit et propose le type (les valeurs du Choice Projets.Type_projet de Grist). Le choix s'écrit dans Projets.Type_projet à « Écrire » (projet créé, ou ligne liée).
  function typeBlockHtml(row, childChosen) {
    const always = !!(row.sameName && row.sameName.length); // sinon le type n'est demandé que pour une ligne fille
    const choices = state.ctx.typeChoices || [], chosen = row.type.edit || '';
    const names = (row.sameName || []).map(p => `« ${nameSpan(p, 40)} »${tagOf(p) ? ` (${esc(tagOf(p))})` : ''}`).join(', ');
    const warn = always
      ? `Grist a déjà ${row.sameName.length > 1 ? 'des lignes' : 'une ligne'} au même titre complet : ${names}. Une prolongation ou une réattribution est une ligne de plus du même projet, pas un doublon : dis de quel type est celle-ci.`
      : 'Prolongation, réattribution… : le type de cette nouvelle ligne.';
    return `<div class="ih-edit-type"${always || childChosen ? '' : ' hidden'}${always ? ' data-ih-always="1"' : ''}><p class="ih-edit-sub">Type de cette ligne</p><p class="ih-edit-note">${warn}</p>`
      + plainSelect(`class="ih-in ih-list ih-type-list" data-ih-in="${esc(row.key)}|type" data-ih-type="rowtype" data-ih-row="${esc(row.key)}" aria-label="Type de la ligne"`,
        [['', 'Ne pas indiquer (pas de changement)']].concat(choices.map(c => [c, esc(L.typeOptionLabel(c))])), chosen || '') + '</div>';
  }
  // Ligne fille (30/11/2026, Antoine : « ici il faudrait pouvoir rattacher à un projet parent/fils ») : créer le projet de l'export comme prolongation ou réattribution d'un projet de Grist,
  // relié par Projets.Projet_Parent_le_cas_echeant_ (colonne existante du Grist d'Antoine : jamais créée ici). Le projet parent n'est pas modifié.
  const canChild = () => state.ctx.hasColumn('Projets', L.PARENT_COLUMN) && !state.ctx.isFormula('Projets', L.PARENT_COLUMN);
  function childBlockHtml(row, shown, d) {
    if (!canChild()) return '';
    // Parent proposé (03/12/2026) : le plus ancien des projets semblables (date de début), l'origine de sa chaîne s'il est lui-même une ligne fille ; la liste (avec recherche) le change.
    const guess = shown && !(d.mode === 'child' && d.parentId) ? L.guessParent(row, state.ctx) : null;
    const lead = d.mode === 'child' && d.parentId ? String(d.parentId) : (guess ? String(guess.id) : (row.match.projectId ? String(row.match.projectId) : (row.sameName && row.sameName[0] ? String(row.sameName[0].id) : null)));
    const all = state.ctx.projects.slice().sort((a, b) => a.label.localeCompare(b.label, 'fr')).map(p => [String(p.id), `${esc(p.label)}${p.name && p.name !== p.label ? ' — ' + esc(p.name) : ''}${p.typeTag ? ' · ' + esc(p.typeTag) : ''}`]);
    const why = guess ? ` Proposé : le plus ancien des projets semblables. La liste permet d'en choisir un autre.` : '';
    return `<div class="ih-edit-child"${shown ? '' : ' hidden'}><p class="ih-edit-sub">Projet parent</p><p class="ih-edit-note">La nouvelle ligne est créée à part, reliée à ce projet (colonne « Projet parent »). Le projet de Grist n'est pas modifié.${why}</p>`
      + closedList(`class="ih-in ih-list" data-ih-in="${esc(row.key)}|parent" data-ih-type="parent" data-ih-row="${esc(row.key)}" aria-label="Projet parent"`, all, lead && all.some(([value]) => value === lead) ? lead : null, `Choisir le projet parent (${all.length})…`) + '</div>';
  }
  // Les OPE du projet, côté Grist et côté export (30/11/2026, projet « AMI Science Po ») : sans cela, une structure « Science Po » dans l'export face à « BSA » dans Grist ne dit pas de quelle OPE il s'agit.
  // Affichée seulement quand le projet a plusieurs OPE ; la ligne ouverte est en gras.
  function opesFact(row, line) {
    const grist = (line.gristLines || []).filter(item => item), exp = row.entry.opes || [];
    if (exp.length < 2 && grist.length < 2) return '';
    const bold = (html, on) => (on ? `<b>${html}</b>` : html);
    const inGrist = grist.length ? grist.map(item => bold(`${esc(`OPE ${item.rank} · `)}${opeIconOf(item.ope, item.id)}${esc(`${item.ope} · ${item.structure || '—'}`)}`, item.id === line.existingId)).join('<br>') : '<span class="ih-faint">aucune ligne OPE</span>';
    const inExport = exp.map(ope => bold(`${opeIcon(ope.ope)}${esc(`${ope.ope} · ${ope.structure || '—'}`)}`, ope.key === line.key)).join('<br>');
    return editFact('OPE du projet dans Grist', inGrist) + editFact('OPE du projet dans UB Invest', inExport);
  }
  // La liste « Quel projet de Grist ? » d'un dossier SANS N° OPE : les projets qui lui ressemblent d'abord, puis tous les autres (avec la recherche des longues listes). Pas de « nouveau projet », « ligne fille »
  // ni « écarter » : ce dossier n'est pas écrit par « Écrire », son rattachement s'écrit dès qu'un projet est choisi (« Créer dans Grist : … » reste dans le bandeau du Contrôle de gestion).
  function bareStatusEditorHtml(row) {
    const match = row.match, candidates = (match.candidates || []).map(c => state.ctx.projects.find(p => p.id === c.id)).filter(Boolean);
    const current = (match.status === 'sure' || match.status === 'maybe') && match.projectId ? 'p:' + match.projectId : null;
    const item = p => ['p:' + p.id, `${esc(candidateName(p))}${p.name && p.label && p.name !== p.label ? ` (${esc(p.label)})` : ''}${tagOf(p) ? ' · ' + esc(tagOf(p)) : ''}`];
    const rest = state.ctx.projects.filter(p => !candidates.some(c => c.id === p.id)).sort((a, b) => a.label.localeCompare(b.label, 'fr'));
    const groups = (candidates.length ? [{ group: 'Projets qui lui ressemblent', items: candidates.map(item) }] : []).concat([{ group: candidates.length ? 'Tous les autres projets de Grist' : 'Tous les projets de Grist', items: rest.map(item) }]);
    return `<p class="ih-edit-sub">Projets de Grist : ${esc(L.NAME_LABEL.toLowerCase())} (${esc(L.ACRONYM_LABEL.toLowerCase())}) · programme · type</p>`
      + listbox(`class="ih-in ih-list" data-ih-in="${esc(row.key)}|status" data-ih-type="status" data-ih-row="${esc(row.key)}" aria-label="Projet de Grist pour ${esc(row.entry.name)}"`, groups, current);
  }
  function statusEditorHtml(row) {
    if (row.entry.bare) return bareStatusEditorHtml(row);
    const match = row.match, d = decisionOf(row.key);
    let current = null;
    if (d.mode === 'skip') current = 'skip'; else if (d.mode === 'new') current = 'new'; else if (d.mode === 'other') current = 'other'; else if (d.mode === 'child') current = 'child';
    else if (d.mode === 'project' && d.projectId) current = 'p:' + d.projectId;
    else if (match.status === 'sure') current = 'p:' + match.projectId; else if (match.status === 'new') current = 'new';
    const candidates = match.candidates.slice();
    if (d.mode === 'project' && d.projectId && !candidates.some(c => c.id === d.projectId)) {
      const picked = state.ctx.projects.find(p => p.id === d.projectId);
      candidates.push({ id: d.projectId, label: picked ? picked.label : '#' + d.projectId, name: picked ? picked.name : '', type: picked ? picked.typeTag : '', programme: picked ? picked.programme : '', score: 1 });
    }
    const options = candidates.map(c => ['p:' + c.id, `→ ${esc(candidateName(c))}${c.name && c.label && c.name !== c.label ? ` (${esc(c.label)})` : ''}${tagOf(c) ? ` · ${esc(tagOf(c))}` : ''}${c.score < 1 ? ` (${Math.round(c.score * 100)} %)` : ''}${c.best ? ' · titre complet le plus proche' : ''}`]);
    options.push(['new', 'Créer un nouveau projet']);
    if (canChild()) options.push(['child', 'Créer une ligne fille (prolongation, réattribution)…']);
    options.push(['other', 'Autre projet…'], ['skip', 'Écarter ce projet']);
    if (pendingOf(row).length) options.push(['remove', 'Retirer de la file d\'attente…']);
    // Point 20 : un projet de Grist se lit toujours « titre complet (acronyme) », dans les deux listes ; la légende le dit une fois.
    let html = `<p class="ih-edit-sub">Projets de Grist : ${esc(L.NAME_LABEL.toLowerCase())} (${esc(L.ACRONYM_LABEL.toLowerCase())}) · programme · type</p>` + listbox(`class="ih-in ih-list" data-ih-in="${esc(row.key)}|status" data-ih-type="status" data-ih-row="${esc(row.key)}" aria-label="Projet de Grist pour ${esc(row.entry.name)}"`, options, current);
    // La liste de tous les projets de Grist n'apparaît que si « Autre projet… » est retenu (sans rien appliquer avant Valider).
    html += `<div class="ih-edit-other"${current === 'other' ? '' : ' hidden'}><p class="ih-edit-sub">Tous les projets de Grist</p>`
      + listbox(`class="ih-in ih-list" data-ih-in="${esc(row.key)}|other" data-ih-type="other" data-ih-row="${esc(row.key)}" aria-label="Autre projet"`,
        state.ctx.projects.slice().sort((a, b) => a.label.localeCompare(b.label, 'fr')).map(p => [String(p.id), `${esc(candidateName(p))}${p.name && p.label && p.name !== p.label ? ` (${esc(p.label)})` : ''}${tagOf(p) ? ' · ' + esc(tagOf(p)) : ''}`]), null) + '</div>';
    html += childBlockHtml(row, current === 'child', d) + typeBlockHtml(row, current === 'child');
    return html;
  }
  // Lignes d'un projet encore dans la file d'attente (envois à valider) : celles qu'on peut retirer.
  const pendingOf = row => K.pendingRowsOf(state.rows, state.lots, row.key);

  // « À confirmer » (30/11/2026, Antoine : « quelle est la problématique d'une ligne qui affiche ça ? ») : le widget ne sait pas QUEL projet de Grist est
  // celui de cette ligne de l'export (le sien, pour le compléter, ou aucun, pour en créer un). Le message nomme les projets en cause et dit quoi faire.
  const shortLabel = (label, max = 26) => (label.length > max ? label.slice(0, max - 1).trimEnd() + '…' : label);
  const candidateName = c => c.name || c.label; // le nom du projet (l'acronyme, `label`, ne parle qu'à ceux qui le connaissent)
  // Une mention de projet (07/12/2026, Antoine : « indiquer en plus des projets leur programme à chaque fois que l'on mentionne un projet » et « un nom de projet trop long : on saute une ligne, ou au survol
  // le nom complet, et potentiellement le programme »). `tagOf` : programme · type, entre parenthèses derrière le nom ; `nameTip` : l'info-bulle (nom entier, programme, type) ; `nameSpan` : le nom, raccourci
  // seulement s'il le faut, avec cette info-bulle. Un libellé de liste n'est jamais raccourci : il passe à la ligne.
  const programmeOf = c => (c && c.programme != null ? c.programme : ((state.ctx && state.ctx.projects.find(p => p.id === Number(c && c.id))) || {}).programme) || '';
  const tagOf = c => [programmeOf(c), c && (c.type || c.typeTag)].filter(Boolean).join(' · ');
  const nameTip = c => [candidateName(c), programmeOf(c) ? 'Programme ' + programmeOf(c) : '', c.type || c.typeTag || ''].filter(Boolean).join(' · ');
  const nameSpan = (c, max) => `<span class="ih-pn" title="${esc(nameTip(c))}">${esc(shortLabel(candidateName(c), max))}</span>`;
  const ownerOf = conflict => ({ id: (conflict.ownerIds || [])[0], name: conflict.ownerName || conflict.owner, label: conflict.owner, programme: conflict.ownerProgramme || '' }); // le projet de Grist qui porte déjà l'OPE
  const leadOf = row => { const m = row.match, cands = m.candidates || []; return cands.find(c => c.id === m.projectId) || cands[0] || null; };
  const pctOf = m => { const hit = /\((\d+) %\)/.exec(m.reason || ''); return hit ? Number(hit[1]) : 0; };
  // Une piste « par le nom » seulement (aucun N° OPE ni N° de décision en commun) : la raison commence par la nature de la ressemblance.
  const nameLead = row => row.match.status === 'maybe' && !row.match.byType && !row.match.byName && /^(même titre complet|titre complet proche|même acronyme|acronyme)/.test(row.match.reason || '');
  function tbdHow(row) {
    const m = row.match, cands = m.candidates || [];
    const names = cands.slice(0, 2).map(c => `« ${shortLabel(candidateName(c))} »${tagOf(c) ? ' (' + tagOf(c) + ')' : ''}${c.best ? ' (titre complet le plus proche)' : ''}`).join(' · ') + (cands.length > 2 ? ` · +${cands.length - 2}` : '');
    if (m.status === 'conflict') {
      const lead = m.rung === 1 ? 'N° OPE déjà dans' : m.rung === 2 ? 'N° décision cité par' : 'Même titre complet que';
      return `${lead} ${plural(cands.length, 'projet', 'projets')} : ${names}. Clique pour choisir.`;
    }
    // Une piste par le nom : une question, pas un diagnostic (la fenêtre explique le reste). Le pourcentage est dit seulement s'il n'est pas de 100 %.
    const lead = leadOf(row);
    if (lead && nameLead(row)) { const pct = pctOf(m); return `même projet que « ${shortLabel(candidateName(lead), 34)} »${programmeOf(lead) ? ' (' + programmeOf(lead) + ')' : ''} ?${pct && pct < 100 ? ` (${pct} %)` : ''}`; }
    return `${m.reason}${names ? ' : ' + names : ''}. Clique pour confirmer.`;
  }
  function tbdWhy(row) {
    const m = row.match, cands = (m.candidates || []).map(c => `« ${candidateName(c)}${c.name && c.label && c.name !== c.label ? ' (' + c.label + ')' : ''} »${tagOf(c) ? ' (' + tagOf(c) + ')' : ''}${c.best ? ' (titre complet le plus proche)' : ''}`).join(', ');
    const decisions = m.rung === 2 && row.entry.decisions && row.entry.decisions.length ? ` (${row.entry.decisions.join(', ')})` : '';
    const why = m.status === 'conflict' ? m.reason.replace('Ce N° décision', 'Ce N° décision' + decisions) : m.reason;
    return `${why}${cands ? ' : ' + cands : ''}`;
  }
  const tbdTitle = row => `À confirmer : le widget hésite sur le projet de Grist qui correspond à cette ligne. ${tbdWhy(row)}. Cliquer pour dire quel projet de Grist est celui de cette ligne, créer un nouveau projet, ou écarter celle-ci. Tant que ce n'est pas décidé, ce projet n'est pas écrit.`;
  // Le texte de la fenêtre « Quel projet de Grist ? » (01/12/2026, Antoine : « sur cette modale je ne comprends rien du tout sur le souci et ce que je dois faire ») : le souci, puis ce qu'il faut faire,
  // en deux phrases simples, sans pourcentage ni jargon. Rien de rouge : ce n'est pas une erreur de l'export, le widget demande seulement de trancher.
  function tbdAsk(row) {
    const m = row.match, cands = m.candidates || [], lead = leadOf(row);
    const q = c => `« ${esc(candidateName(c))} »${tagOf(c) ? ` (${esc(tagOf(c))})` : ''}`;
    const exportName = `« ${esc(row.entry.name)} »`;
    const names = cands.slice(0, 3).map(q).join(', ') + (cands.length > 3 ? ` et ${cands.length - 3} autre${cands.length > 4 ? 's' : ''}` : '');
    const decisions = (row.entry.decisions || []).join(', ');
    let what, todo;
    if (m.status === 'conflict') {
      what = m.rung === 1 ? `Les N° OPE de ${exportName} sont déjà dans plusieurs projets de Grist : ${names}.`
        : m.rung === 2 ? `Le N° de décision de ${exportName}${decisions ? ` (${esc(decisions)})` : ''} est cité par plusieurs projets de Grist : ${names}, et le titre complet d'UB Invest ne permet pas de choisir.`
          : `Plusieurs projets de Grist portent le même titre complet que ${exportName} : ${names}.`;
      todo = 'Choisis ci-dessous le projet de Grist qui correspond à cette ligne. Si aucun ne convient, « Créer un nouveau projet ».';
    } else if (lead && nameLead(row)) {
      const pct = pctOf(m), why = m.reason || '';
      what = /^même titre complet/.test(why) ? `${exportName} porte le même titre complet que le projet ${q(lead)} déjà dans Grist.`
        : /^titre complet proche/.test(why) ? `Le titre complet de ${exportName} est proche (${pct} %) de celui du projet ${q(lead)} déjà dans Grist, sans être identique.`
          : `${exportName} rappelle l'acronyme du projet ${q(lead)} déjà dans Grist.`;
      what += ' Mais aucun N° OPE ni N° de décision d\'UB Invest n\'est déjà dans ce projet : le widget ne peut pas savoir si c\'est le même.';
      if (m.pool) what += ` Il a cherché parmi les ${m.pool.size} projets qui portent la même ligne OPE (${esc(m.pool.opes.join(', '))}), donc le même programme.`;
      todo = `Même projet ? Choisis « → ${esc(candidateName(lead))} » puis Valider : l'import le complète (ce qui est déjà rempli dans Grist ne change que si tu le décides). Sinon, « Créer un nouveau projet ».`;
    } else {
      what = `${esc(m.reason)}${names ? ` : ${names}` : ''}.`;
      todo = 'Choisis la ligne de Grist qui correspond ; si UB Invest est une prolongation ou une réattribution, indique son type plus bas.';
    }
    return `<p><b>Le souci :</b> ${what}</p><p><b>À faire :</b> ${todo} Tant que ce n'est pas décidé, ce projet n'est pas écrit.</p>`;
  }

  function statusTd(row) {
    if (state.removing === row.key) {
      const n = pendingOf(row).length;
      return `<td class="s1 st ih-remove-confirm"><span class="ih-warn-inline">Retirer ce projet de la file d'attente ?</span><small>Ses ${plural(n, 'ligne reçue', 'lignes reçues')} ne comptent plus (elles restent au journal). Le prochain envoi du script le remettra.</small>`
        + `${confirmBtns(dangerBtn(`data-ih-remove-yes="${esc(row.key)}"`, 'Oui, retirer'), keepBtn('data-ih-remove-no="1"', 'Garder'))}</td>`;
    }
    const id = row.key + '|status', editing = state.editing === id, blocked = row.match.status === 'blocked';
    let how;
    if (row.state === 'skip') how = row.reason;
    else if (row.state === 'add') how = row.parent ? `ligne fille de « ${shortLabel(candidateName(row.parent), 40)} »${tagOf(row.parent) ? ' (' + tagOf(row.parent) + ')' : ''}` : 'absent de Grist';
    else if (row.state === 'tbd') how = tbdHow(row);
    else how = 'trouvé par ' + (row.match.rung === 1 ? (row.match.family ? 'N° OPE (chef de file)' : 'N° OPE') : row.match.rung === 2 ? (row.match.byName ? 'N° décision et titre complet' : 'N° décision') : row.match.reason);
    if (row.noOpWhy) how += ` · écart non écrit : ${row.noOpWhy}`; // classé « Inchangé » parce que rien ne peut s'écrire
    if (row.rattach && row.rattach.pending) how += ` · ${plural(row.rattach.pending, 'rattachement à écrire', 'rattachements à écrire')}`;
    if (row.rattach && row.rattach.todo) how += ` · ${plural(row.rattach.todo, 'ligne à qualifier', 'lignes à qualifier')}`;
    // 01/12/2026 (Antoine : « si orange quelque part → à régler ») : la pastille dit la même chose que la puce « À régler » et le pied de page. Un projet qui a une case rouge ou orange est « À régler » ;
    // sa nature (ajout, modification, inchangé) passe dans la ligne du dessous.
    const todo = row.anomalies > 0 && ['add', 'mod', 'same'].includes(row.state) && !row.later;
    if (todo) how = `${ROW_LABEL[row.state].toLowerCase()} · ${how}`;
    if (row.later) how = `${ROW_LABEL[row.state].toLowerCase()} · ${how}`;
    // « Plus tard » (03/12/2026) : un petit bouton à côté de la pastille (aucune place de plus) sort le projet de « À régler » ; dans « Plus tard », le même emplacement le renvoie vers « À régler ».
    const laterBtn = row.state === 'skip' || !row.anomalies ? ''
      : row.later ? `<button type="button" class="ih-later-btn" data-ih-unlater="${esc(row.key)}" title="Renvoyer ce projet vers « À régler »" aria-label="Renvoyer ce projet vers À régler">↩</button>`
        : `<button type="button" class="ih-later-btn" data-ih-later="${esc(row.key)}" title="Plus tard : sort ce projet de « À régler » vers la catégorie « Plus tard ». Il n'est pas écrit tant qu'il n'est pas tranché." aria-label="Mettre ce projet de côté : plus tard">⏱</button>`;
    const inner = `<span class="ih-pill ${row.later ? 'is-later' : todo ? 'is-bad' : ROW_CLASS[row.state]}">${row.later ? 'Plus tard' : todo ? 'À régler' : statusLabelOf(row)}</span>${laterBtn}<small><span class="ih-mono ih-rownum" title="N° de ligne : place du projet dans la liste complète, par ordre alphabétique (la recherche « #${numberOf(row)} » le retrouve)">#${numberOf(row)}</span> · ${esc(how)}</small>`;
    return `<td class="s1 st${row.state === 'tbd' ? ' c-bad' : ''}${editing ? ' editing' : ''}"${blocked ? '' : ` data-ih-cell="${esc(id)}" tabindex="0" title="${esc(row.state === 'tbd' ? tbdTitle(row) : row.match.reason + (row.state === 'add' && row.parent ? ` · ligne fille de « ${candidateName(row.parent)} »${tagOf(row.parent) ? ' (' + tagOf(row.parent) + ')' : ''}` : '') + ' : cliquer pour changer')}"`}>${inner}</td>`;
  }

  // Rang de la ligne OPE (OPE 1 à 4 = une colonne de Projets). Plusieurs lignes dans la même colonne (projet « AMI Science Po » : OPE-2026-0258 et -0259, toutes deux « OPE 1 ») :
  // « OPE 1 · 2 lignes » avec l'explication au survol, pour ne pas croire à un doublon de rang.
  const rankTag = (row, line) => {
    const mates = line.slotMates || [];
    const many = mates.length ? ` · ${mates.length + 1} lignes` : '';
    const title = mates.length ? `Rang ${line.rank} du projet : ${mates.length + 1} lignes OPE sont rangées dans la même colonne « ${line.rank > 1 ? 'Ligne OPE ' + line.rank : 'Ligne OPE'} » de Projets (avec ${mates.map(item => item.ope).join(', ')}).` : 'Rang de la ligne dans le projet';
    return `<small class="ih-rank${mates.length ? ' is-many' : ''}" title="${esc(title)}">OPE ${line.rank}${many}</small>`;
  };
  // Ligne de reversement (30/11/2026, Antoine) : « installé chez → reversé à », dans la même ligne que la structure (la hauteur de la puce ne change pas).
  const reverseTag = line => {
    const r = line.reverse;
    if (!r || !r.like || (!r.g && !r.write)) return '';
    const who = structureShown(r.g || r.e);
    return ` <small class="ih-rev${r.write ? ' is-fill' : ''}" title="${esc(r.write ? `Ligne de reversement : UB Invest cite le partenaire « ${who} », qui sera écrit dans « Reversé à » (« Installé chez » n'est pas touchée).` : `Ligne de reversement : installée chez ${line.cell.v || '—'}, reversée à « ${who} ».`)}">→ ${esc(shortLabel(who, 36))}</small>`;
  };
  // Bailleur de la ligne OPE (30/11/2026) : dans la même ligne que le N° OPE (la hauteur de la puce ne change pas). InnovationS en gris discret ; tout autre financeur connu (Idex…) en gris soutenu, SANS orange
  // (07/12/2026, Antoine : « le orange est réservé aux erreurs ») ; orange seulement pour un financeur absent de Grands programmes (« MESRI ? ») ; liseré bleu quand il sera écrit sur la ligne OPE
  // (nouvelle ligne, ou bailleur qui manque à Grist).
  const bailleurTag = line => {
    const b = line.bailleur;
    if (!b || !b.on || (!b.e.length && !b.unknown.length)) return '';
    const fill = line.isNew || b.write;
    const other = b.e.some(name => L.normalize(name) !== 'innovations') || b.unknown.length > 0;
    const shown = b.e.concat(b.unknown.map(name => name + ' ?')).join(' + ');
    const unknown = b.unknown.length ? ` « ${b.unknown.join(', ')} » n'est pas dans les Grands programmes : ouvre la case de la ligne pour l'ajouter ou le rattacher à l'un d'eux.` : '';
    const added = (b.names || []).filter(item => item.state === 'add').map(item => item.name);
    const via = (b.names || []).filter(item => item.state === 'alias').map(item => `« ${item.raw} » = ${item.name}`);
    const title = b.e.length ? (fill ? `Bailleur de l'OPE : ${b.e.join(', ')} (financeur d'UB Invest), à noter dans « Bailleur » de la ligne OPE${b.g.length ? ` qui a déjà ${b.g.join(', ')}` : ''}.` : `Bailleur de l'OPE : ${b.g.join(', ')}, déjà noté dans Grist.`) + (added.length ? ` ${added.join(', ')} sera ajouté aux Grands programmes à « Écrire ».` : '') + (via.length ? ` Rattaché : ${via.join(' ; ')}.` : '') + unknown : unknown.trim();
    return ` <small class="ih-bail${other ? ' is-other' : ''}${b.unknown.length ? ' is-unknown' : ''}${fill ? ' is-fill' : ''}" title="${esc(title)}">${esc(shown)}</small>`;
  };
  // Financeur de l'export absent de Grands programmes (07/12/2026, Antoine : « c'est qui le truc de MESRI non noté ? ») : une phrase qui dit QUI et CE QUI MANQUE, et deux gestes, tous deux annulables (Ctrl+Z)
  // et valables pour TOUTES les lignes OPE de ce financeur : l'ajouter aux Grands programmes (créé à « Écrire »), ou le rattacher à un grand programme de Grist (retenu pour les imports suivants).
  const CO = () => global.ImportCorrespondances;
  const bailleurLinesOf = n => { const keys = new Set(); (state.table ? state.table.rows : []).forEach(row => row.lines.forEach(line => { if (line.bailleur && (line.bailleur.names || []).some(item => item.n === n)) keys.add(line.key); })); return keys.size; };
  function bailleurAskHtml(line) {
    const b = line && line.bailleur;
    if (!b || !b.on || !b.names || !state.table || !CO()) return '';
    const grands = (state.table.ctx.grands && state.table.ctx.grands.list) || [];
    const linked = item => { const value = state.edits.get(CO().overrideKey('bail', item.n)); return item.state === 'alias' && !!value && value !== CO().FORGET; };
    return b.names.filter(item => item.state === 'unknown' || item.state === 'add' || linked(item)).map(item => {
      const lines = plural(bailleurLinesOf(item.n), 'ligne OPE', 'lignes OPE'), name = `<b>${esc(shortLabel(item.raw, 30))}</b>`;
      if (item.state === 'unknown') {
        const picks = grands.map(g => [String(g.id), esc(g.name)]);
        return `<div class="ih-edit-bail" data-ih-bail="${esc(item.n)}"><p class="ih-edit-problem">${name} n'est pas dans les Grands programmes : son bailleur n'est pas noté (${lines} d'UB Invest).</p>`
          + `<div class="ih-edit-create"><button type="button" class="btn btn-secondary" data-ih-bail-add="${esc(item.n)}" title="Crée « ${esc(item.raw)} » dans la table Grands programmes à « Écrire », puis le note comme bailleur de ${esc(lines)} (annulable avec le lot).">Ajouter ${esc(shortLabel(item.raw, 22))}</button>`
          + (picks.length ? closedList(`data-ih-bail-set="${esc(item.n)}" aria-label="Rattacher « ${esc(item.raw)} » à un grand programme" title="Le nom « ${esc(item.raw)} » sera reconnu comme ce grand programme, à cet import et aux suivants (colonne « Noms UB Invest » de Grands programmes)."`, picks, null, 'Rattacher à…') : '')
          + '</div></div>';
      }
      const what = item.state === 'add' ? `sera ajouté aux Grands programmes à « Écrire », puis noté sur ${lines}.` : `sera noté comme <b>${esc(item.name)}</b> sur ${lines}, et retenu pour les imports suivants.`;
      return `<p class="ih-edit-added ih-edit-bail" data-ih-bail="${esc(item.n)}">${name} ${what} <button type="button" class="ih-linkbtn" data-ih-bail-undo="${esc(item.n)}">Annuler</button></p>`;
    }).join('');
  }
  // Le choix d'un financeur : ajouter aux Grands programmes ('add'), le rattacher à un grand programme ('link'), ou revenir en arrière (rien).
  function chooseBailleur(n, mode, id) {
    if (!n || !CO()) return;
    const label = mode === 'add' ? 'financeur à ajouter aux Grands programmes' : mode === 'link' ? 'financeur rattaché à un grand programme' : 'choix du financeur';
    recordChoices(label, () => {
      state.edits.delete(L.BAILLEUR_ADD_PREFIX + n); state.edits.delete(CO().overrideKey('bail', n));
      if (mode === 'add') state.edits.set(L.BAILLEUR_ADD_PREFIX + n, '1');
      else if (mode === 'link' && id) state.edits.set(CO().overrideKey('bail', n), String(id));
    });
    state.ack = false;
    recompute(); render();
    if (mode === 'add') flash('Le grand programme sera ajouté à « Écrire » (Ctrl+Z pour annuler).');
    else if (mode === 'link') flash('Le financeur est rattaché ; la correspondance sera retenue à « Écrire » (Ctrl+Z pour annuler).');
  }
  function linesTd(row) {
    const chips = row.lines.map(line => {
      const editing = state.editing === line.id;
      const c = line.cell, conflict = line.conflict && !line.conflict.resolved;
      const inner = `${row.lines.length > 1 || line.rank > 1 ? `${rankTag(row, line)} ` : ''}${refOpe(line.ope, line.existingId, 'ih-mono')}${line.shared ? ' <small class="ih-rank" title="OPE partagée par plusieurs projets (OPE RH) : rattachée à chacun">partagée</small>' : ''} · <span>${esc(c.v || c.raw || '—')}</span>${reverseTag(line)}${bailleurTag(line)}`
          + (line.state === 'bad' ? `<small class="err"${conflict ? ` title="${esc(nameTip(ownerOf(line.conflict)))}"` : ''}>${esc(conflict ? 'Déjà sur ' + line.conflict.owner + (line.conflict.ownerProgramme ? ' (' + line.conflict.ownerProgramme + ')' : '') : c.err)}</small>${!conflict && c.hint ? `<small class="hint">proche : ${esc(c.kind === 's' ? structureShown(c.hint) : c.hint)}</small>` : ''}` : '')
          + (c.state === 'conf' ? `<small class="alt">UB Invest : ${esc(c.alt)}</small>` : '')
          + (c.replaces && c.g != null ? `<small class="src" title="${esc(`Ligne OPE sans N° OPE qui reçoit celui d'UB Invest : sa structure d'avant (${c.g}) est remplacée par celle d'UB Invest. Choisis celle de Grist dans la case pour la garder.`)}">avant : ${esc(c.g)}</small>` : '')
          + (line.conflict && line.conflict.move ? `<small class="alt" title="${esc(`Cette OPE sera retirée de « ${nameTip(ownerOf(line.conflict))} » à « Écrire » (annulable avec le lot)`)}">retirée de ${esc(shortLabel(line.conflict.owner, 28))}</small>` : '')
          + (line.comment && line.comment.write ? `<span class="ih-cmt" title="${esc('Commentaire à écrire dans ' + line.comment.column + ' : ' + line.comment.final)}" aria-label="Commentaire de la ligne OPE à écrire">💬</span>` : '')
          + (state.showKids && line.decisions && line.decisions.length > 1 ? `<small class="ih-dec" title="Les décisions suivantes sont dessous">décision initiale ${esc(line.decisions[0].number || 'sans n°')}${line.decisions[0].date != null ? ' · ' + dayFr(line.decisions[0].date) : ''} · ${money(line.decisions[0].amount)} €</small>` : '');
      return `<span class="ih-ln c-${line.state}${editing ? ' editing' : ''}" data-ih-cell="${esc(line.id)}" tabindex="0" title="${esc((line.isNew ? 'Nouvelle ligne OPE' : 'Ligne OPE déjà dans Grist') + (c.via ? ` · UB Invest dit « ${c.via} » : correspondance retenue` : ''))}">${inner}</span>`;
    }).join('');
    return `<td class="lines"><div class="ih-lines">${chips}</div></td>`;
  }

  // ----------------------------------------------------------------------------------------------------------
  // Panneau d'édition d'une case (30/11/2026, Antoine : « quand on travaille sur une case il faudrait que ça s'agrandisse, et que ça ne s'applique pas dès
  // qu'on choisit un élément de la liste »). Cliquer une case ouvre ce panneau sous elle (le tableau ne bouge plus) : la valeur actuelle, ce que dit l'export,
  // le problème s'il y en a un, une grande liste ou un champ de saisie, puis Valider / Annuler. RIEN n'est appliqué avant Valider (ou Entrée, ou double-clic sur
  // une valeur de la liste) ; Échap, Annuler ou un clic ailleurs abandonnent sans rien changer. Un choix validé s'annule avec Ctrl+Z comme avant.
  // ----------------------------------------------------------------------------------------------------------

  // Ce que la case ouverte désigne : { kind: 'status' | 'conflict' | 'cell', row, cell?, line? }.
  function findEditTarget(id) {
    if (!id || !state.table) return null;
    for (const row of state.table.rows) {
      if (id === row.key + '|status') return { kind: 'status', row };
      for (const k of Object.keys(row.cells)) if (row.cells[k].id === id) return { kind: 'cell', row, cell: row.cells[k] };
      for (const line of row.lines) if (line.id === id) return line.conflict && !line.conflict.resolved ? { kind: 'conflict', row, line } : { kind: 'cell', row, cell: line.cell, line };
    }
    return null;
  }
  const editFact = (label, value, cls) => `<div class="ih-edit-fact${cls ? ' ' + cls : ''}"><dt>${label}</dt><dd>${value}</dd></div>`;
  // Deux faits « Dans Grist » / « Dans l'export » (valeurs en texte brut, null = vide) : une seule ligne quand les deux disent la même chose.
  const pairFacts = (gLabel, g, eLabel, e) => {
    const shown = value => (value == null ? '<span class="ih-faint">(vide)</span>' : esc(value));
    if (g != null && e != null && String(g).trim() === String(e).trim()) return editFact('Grist et UB Invest', shown(g));
    return editFact(gLabel, shown(g)) + editFact(eLabel, shown(e));
  };
  // Tableau de contexte (07/12/2026, Antoine, fenêtre « N° OPE … déjà utilisé » : « un tableau de contexte très simple : en lignes le projet de Grist et celui de l'export, en colonnes l'OPE indiqué sur
  // Grist et l'OPE indiqué sur UB Invest, comme ça j'ai tous les éléments pour faire mon choix »). Une ligne par projet de Grist en cause, puis la ligne de l'export ; `marked` : les N° OPE à mettre en gras
  // (celui qui pose question). Une pure lecture : rien n'est calculé ici qui ne soit déjà dans le tableau d'import.
  const opeColumnRank = col => Number((/_(\d+)$/.exec(col) || [0, 1])[1]);
  // Les N° OPE des lignes OPE du projet, dans l'ordre de ses colonnes, avec l'id de leur ligne (pour ouvrir sa modale) ; `blank` : celles dont le N° OPE est vide (ligne créée dans Grist, pas encore numérotée).
  // Elles ne sont pas des N° : le tableau les compte à part.
  function gristOpesOf(project) {
    const raw = project && state.ctx.projectById.get(Number(project.id));
    const out = { opes: [], blank: 0 };
    if (!raw) return out;
    Object.keys(raw).filter(col => /^Ligne_OPE(_\d+)?$/.test(col)).sort((a, b) => opeColumnRank(a) - opeColumnRank(b))
      .flatMap(col => L.refListIds(raw[col])).forEach(id => {
        const ligne = state.ctx.ligneById.get(id), ope = ligne ? String(ligne.N_OPE || '').trim() : '';
        if (!ligne) out.opes.push({ ope: '#' + id, id: 0 }); else if (ope) out.opes.push({ ope, id }); else out.blank++;
      });
    return out;
  }
  const exportOpesOf = entry => Array.from(new Set((entry.opes || []).map(ope => ope.ope).filter(Boolean)));
  // Ce que l'export dit des OPE d'un projet de Grist : celles de la ligne d'export que ce projet porte (une autre que celle qu'on ouvre), sinon rien.
  const gristProjectIdOf = row => Number(row.target ? row.target.id : (row.state === 'tbd' && row.match ? row.match.projectId : 0)) || 0; // le projet de Grist de la ligne : le sien, ou la piste en attente de choix
  function exportOpesOfGristProject(project, except) {
    const other = state.table.rows.find(item => item !== except && gristProjectIdOf(item) === Number(project.id));
    return other ? exportOpesOf(other.entry) : [];
  }
  // Références cliquables (07/12/2026, Antoine : « rendre les références cliquables en ouvrant leur modale au clic : OPE, projet ») : un N° OPE qui existe dans Grist ouvre la modale de sa ligne OPE, un projet
  // de Grist ouvre la modale du projet. Ce qui n'existe pas (encore) dans Grist reste du texte.
  const ligneIdOfOpe = ope => ((state.ctx.ligneIdsByKey.get(L.opeKey(ope)) || [])[0]) || 0;
  // Icône du type d'OPE (RH / Projet / Reversement, js/core/ope-type.js, fil « Étiqueter les OPE par type ») à gauche de chaque N° OPE : rien quand l'OPE n'a pas de type ou n'est pas encore dans Grist.
  const opeIconOf = (code, ligneId) => { const ligne = ligneId && state.ctx && state.ctx.ligneById ? state.ctx.ligneById.get(Number(ligneId)) : null; return window.OpeType && ligne ? window.OpeType.icon(ligne.Type_ligne_OPE) : ''; };
  const opeIcon = code => opeIconOf(code, ((state.ctx && state.ctx.ligneIdsByKey && state.ctx.ligneIdsByKey.get(L.opeKey(code))) || [])[0]);
  const refOpe = (label, ligneId, cls) => (ligneId
    ? `<button type="button" class="ih-ref ${cls || ''}" data-ih-open-ope="${ligneId}" title="Ouvrir la ligne OPE ${esc(label)}">${opeIconOf(label, ligneId)}${esc(label)}</button>`
    : `<span class="${cls || ''}">${opeIcon(label)}${esc(label)}</span>`);
  const refProject = (html, projectId, label) => (projectId
    ? `<button type="button" class="ih-ref" data-ih-open-project="${projectId}" title="Ouvrir le projet${label ? ' ' + esc(label) : ''}">${html}</button>` : html);
  function contextTableHtml(row, gristProjects, marked) {
    const hot = new Set((marked || []).map(n => String(n).trim().toLowerCase()));
    const blankHelp = 'Une ligne OPE de ce projet n\'a pas encore de N° OPE dans Grist (table Lignes_OPE) : l\'import ne peut pas la comparer à UB Invest.';
    const ope = item => refOpe(item.ope, item.id, `ih-ctx-ope${hot.has(String(item.ope).trim().toLowerCase()) ? ' is-hot' : ''}`);
    const cell = (list, blank) => (list.length || blank ? list.map(ope).join('')
      + (blank ? `<span class="ih-ctx-blank"><span class="ih-faint">${blank} ligne${blank > 1 ? 's' : ''} sans numéro</span><span class="ih-q" tabindex="0" role="img" aria-label="${esc(blankHelp)}" title="${esc(blankHelp)}">?</span></span>` : '') : '<span class="ih-faint">—</span>');
    const gristCell = project => { const g = gristOpesOf(project); return cell(g.opes, g.blank); };
    const exportCell = names => cell(names.map(n => ({ ope: n, id: ligneIdOfOpe(n) })), 0);
    // Le nom en gras (entier : il passe à la ligne, jamais coupé), puis « programme · nature du projet ».
    const label = (name, what, project, programme) => `<th scope="row"><b>${refProject(esc(name), project ? project.id : 0, name)}</b><small>${esc([programme, what].filter(Boolean).join(' · '))}</small></th>`;
    const lines = gristProjects.slice(0, 4).map(project => `<tr>${label(project.name || project.label, 'Projet de Grist', project, project.programme)}<td>${gristCell(project)}</td><td>${exportCell(exportOpesOfGristProject(project, row))}</td></tr>`);
    const own = gristProjectIdOf(row) ? state.ctx.projectById.get(gristProjectIdOf(row)) : null;
    lines.push(`<tr>${label(row.entry.name, 'Projet d\'UB Invest', null, row.entry.programme)}<td>${own && !gristProjects.some(project => Number(project.id) === Number(own.id)) ? gristCell(own) : cell([])}</td><td>${exportCell(exportOpesOf(row.entry))}</td></tr>`);
    return `<table class="ih-ctx"><thead><tr><th scope="col">${L.NAME_LABEL}</th><th scope="col">OPE Grist</th><th scope="col">OPE UB Invest</th></tr></thead><tbody>${lines.join('')}</tbody></table>`;
  }
  function editPanelHtml() {
    const target = findEditTarget(state.editing);
    if (!target) return '';
    const { row } = target;
    let title, subtitle = '', facts = '', context = '', problem = '', ask = '', extra = '', typeAfter = '', body, soft = false;
    if (target.kind === 'status') {
      title = 'Quel projet de Grist ?';
      const decisions = (row.entry.decisions || []).join(', ');
      // Le tableau de contexte dit déjà la ligne de l'export et ses N° OPE (une information, une fois) : il ne reste ici que les N° de décision.
      const candidates = (row.match.candidates || []).map(c => state.ctx.projects.find(p => p.id === c.id)).filter(Boolean);
      const known = candidates.length ? candidates : (row.target ? [state.ctx.projects.find(p => p.id === row.target.id)].filter(Boolean) : []);
      context = contextTableHtml(row, known, exportOpesOf(row.entry));
      facts = decisions ? editFact('N° décision', esc(decisions)) : '';
      if (row.state === 'tbd') ask = tbdAsk(row); else problem = row.match.reason;
      body = statusEditorHtml(row);
    } else if (target.kind === 'conflict') {
      const { line } = target;
      title = `N° OPE ${line.ope} déjà utilisé`;
      // 07/12/2026 (Antoine : « un tableau de contexte très simple ») : le projet de Grist qui porte déjà l'OPE, le projet de l'export, et les OPE que chacun indique ; l'OPE qui pose question est en gras.
      context = contextTableHtml(row, (line.conflict.ownerIds || []).map(id => state.ctx.projects.find(p => p.id === Number(id))).filter(Boolean), [line.ope]);
      // 04/12/2026 (Antoine : « retirer une OPE d'un projet ») : « Déplacer ici » retire l'OPE du projet de Grist qui la porte (rangée là à tort) ; la valeur d'avant est gardée, annulable avec le lot.
      // Le choix vaut pour les autres N° OPE de ce projet qui sont dans le même cas (même projet d'origine).
      const same = row.lines.filter(item => item.conflict && !item.conflict.resolved && item.id !== line.id && item.conflict.owner === line.conflict.owner).length;
      problem = 'Ce N° OPE est déjà dans un autre projet de Grist.';
      body = listbox(`class="ih-in ih-list" data-ih-in="${esc(line.id)}" data-ih-type="conflict" data-ih-row="${esc(row.key)}" aria-label="Décision"`, [['keep', 'Rattacher aussi à ce projet'], ['move', `Déplacer ici : la retirer de « ${esc(ownerOf(line.conflict).name)} »${tagOf(ownerOf(line.conflict)) ? ' (' + esc(tagOf(ownerOf(line.conflict))) + ')' : ''}${same ? ` (et ${same === 1 ? 'l\'autre OPE' : same + ' autres OPE'} dans ce cas)` : ''}`], ['skip', 'Écarter ce projet, garder Grist']], null);
    } else {
      const { cell, line } = target;
      title = line ? `${L.KIND_LABEL[cell.kind]} · ${line.ope}` : L.KIND_LABEL[cell.kind];
      // 07/12/2026 (Antoine, point 15 : « la première ligne "Projet", elle correspond à quoi ? elle alourdit et fausse plus qu'autre chose ») : une fenêtre ne dit une information qu'une fois. Le nom du projet
      // n'est plus une ligne (pour la case « Nom », c'est déjà « Dans l'export ») : il est dans le titre, sauf pour la case « Nom » dont il est la valeur. Grist et l'export qui disent la même chose : une seule ligne.
      const nameKey = value => String(value == null ? '' : value).replace(/\s+/g, ' ').trim().toLowerCase();
      if (cell.kind !== 'name' && ![cell.g, cell.e].some(value => value != null && nameKey(shownValue(cell.kind, value)) === nameKey(row.entry.name))) subtitle = L.NAME_LABEL + ' : ' + row.entry.name; // un acronyme qui est le titre complet du projet : déjà dit par la ligne ; le sous-titre dit toujours de quel nom il s'agit (point 20)
      // Programme : ce que dit l'export est le nom de SA ligne, pas le programme de Grist auquel une correspondance le ramène (point 19 : « Grist et export : Pré-maturation » cachait « Prematuration »).
      const exportShown = cell.kind === 'prog' && row && row.entry && String(row.entry.programme || '').trim() ? String(row.entry.programme).trim() : (cell.e == null ? null : shownValue(cell.kind, cell.e));
      facts = pairFacts('Dans Grist', cell.g == null ? null : shownValue(cell.kind, cell.g), 'Dans UB Invest', exportShown)
        + (line ? opesFact(row, line) : '')
        + (line && line.reverse && line.reverse.like ? editFact('Reversé à', line.reverse.g ? esc(structureShown(line.reverse.g)) : line.reverse.write ? `${esc(structureShown(line.reverse.e))} <small>(sera renseigné)</small>` : '<span class="ih-faint">(vide)</span>') : '')
        + (line && line.bailleur && line.bailleur.on && (line.bailleur.e.length || line.bailleur.g.length || line.bailleur.unknown.length) ? editFact('Bailleur', `${esc(line.bailleur.g.join(', ') || '—')}${line.bailleur.e.length && (line.isNew || line.bailleur.write) ? ` <small>(${line.isNew ? 'sera noté' : 'sera complété'} : ${esc(line.bailleur.add.join(', '))})</small>` : ''}`) : '');
      // « Est-ce le même projet ? » (nom différent entre Grist et l'export) : le même tableau de contexte, pour comparer leurs OPE avant de trancher.
      if (cell.kind === 'name' && cell.state === 'conf' && hasGristProject(row)) {
        const same = row.target || state.ctx.projectById.get(Number(row.match.projectId)), project = same ? state.ctx.projects.find(p => p.id === Number(same.id)) : null;
        if (project) { context = contextTableHtml(row, [project], exportOpesOf(row.entry)); facts = ''; } // le tableau de contexte dit déjà le nom de Grist et celui de l'export : ni « Dans Grist » ni « Dans l'export » en plus
      }
      if (cell.state === 'bad') problem = `${cell.err}${cell.hint ? ` · proche : ${cell.kind === 's' ? structureShown(cell.hint) : cell.hint}` : ''}`;
      if (cell.state === 'bad' && cell.kind === 's' && global.StructureModal && cell.e) {
        extra = `<div class="ih-edit-create"><button type="button" class="btn btn-secondary" data-ih-edit-create-structure>+ Créer la structure « ${esc(shortLabel(cell.e, 40))} »…</button><span class="ih-muted">Elle est enregistrée dans Grist (table Structures) dès que tu valides sa fenêtre.</span></div>`;
      }
      else if (cell.state === 'conf') soft = true, problem = cell.kind === 'name' && hasGristProject(row) ? 'Grist et UB Invest ne disent pas la même chose : est-ce le même projet ? Si oui, laquelle garder ; sinon, crée-le comme nouveau projet.' : 'Grist et UB Invest ne disent pas la même chose : laquelle garder ?';
      else if (cell.willAdd) problem = `« ${cell.v} » n'est pas encore dans la liste de choix de ce champ : l'écriture l'y ajoutera.`;
      if (cell.kind === 'inst' && row.inst && row.inst.state !== 'none') {
        const m = row.inst;
        facts = pairFacts('Dans Grist', cell.g == null ? null : cell.g, 'Instance d\'UB Invest', m.name || '—')
          + editFact('Date de l\'instance', m.date ? esc(dateFr(m.date)) : '—')
          + (m.state === 'found' && String(m.seance.label).trim() !== String(cell.g == null ? '' : cell.g).trim() ? editFact('Séance dans Grist', esc(m.seance.label)) : '');
        if (cell.none) problem = 'Ce projet n\'aura pas d\'instance rattachée : il peut être écrit comme cela.';
        else if (cell.pending === 'partial') problem = m.why;
        else if (cell.pending === 'type') problem = `Aucune instance de Grist ne s'appelle « ${m.name} ».${m.candidates.length > 1 ? ' Plusieurs lui ressemblent : laquelle ?' : ''} Choisis dans la liste l'instance de Grist qui correspond.`;
        else if (m.state === 'create') problem = `La séance du ${dateFr(m.date)} de « ${m.typeName} » n'existe pas encore dans Grist : elle sera créée à « Écrire » (annulable avec le lot).`;
        const noneBtn = cell.none
          ? `<div class="ih-edit-create"><button type="button" class="btn btn-secondary" data-ih-inst-some="${esc(row.key)}">Rattacher quand même une instance</button><span class="ih-muted">Annulable (Ctrl+Z).</span></div>`
          : (cell.pending === 'type' || m.state === 'create')
            ? `<div class="ih-edit-create"><button type="button" class="btn btn-secondary" data-ih-inst-none="${esc(row.key)}">Pas d'instance pour ce projet</button><span class="ih-muted">Le projet est écrit sans instance rattachée · annulable (Ctrl+Z).</span></div>` : '';
        if (cell.none) extra = noneBtn;
        else if (cell.pending === 'type') {
          const picks = (m.candidates || []).slice(0, 3).map(t => `<button type="button" class="btn btn-secondary" data-ih-inst-pick="${esc(m.typeKey)}" data-ih-id="${t.id}">C'est « ${esc(shortLabel(t.name, 30))} »</button>`).join(' ');
          // 01/12/2026 (Antoine : « CTO Institution c'est le CTO Innovation : si je valide, ça le fait pour chaque ligne ? ») : choisir l'instance de Grist est le geste normal et vaut pour TOUTES les lignes de
          // l'export qui portent ce nom ; la séance (la date) se règle ensuite ligne par ligne. « Créer une instance » est l'exception : sous la liste, en bouton discret.
          if (picks) extra = `<div class="ih-edit-create">${picks}</div>`;
          const sameName = state.table.rows.filter(item => item.inst && item.inst.state === 'type' && item.inst.nName === m.nName).length;
          typeAfter = `<p class="ih-edit-note ih-edit-added">Ton choix vaut pour <b>${plural(sameName, 'projet', 'projets')}</b> dont UB Invest dit « ${esc(m.name)} ». Le type d'instance est réglé une fois ; les séances (une par date) se rattachent d'elles-mêmes, et celles qui n'existent pas encore dans Grist sont créées à « Écrire » (annulable avec le lot).</p>`
            + `<div class="ih-edit-create"><button type="button" class="btn btn-secondary" data-ih-inst-newtype="${esc(m.typeKey)}" data-ih-date="${esc(m.date)}" data-ih-name="${esc(m.nName)}">Aucune ne convient : créer l'instance « ${esc(shortLabel(m.name, 24))} »</button><span class="ih-muted">Avec sa séance du ${esc(dateFr(m.date))} ; un clic, annulable (Ctrl+Z).</span></div>`;
        }
        if (!cell.none && noneBtn) { if (cell.pending === 'type') typeAfter += noneBtn; else extra = (extra || '') + noneBtn; }
      }
      extra = (extra || '') + bailleurAskHtml(line);
      body = editorHtml(cell, row) + typeAfter + (line ? commentHtml(row, line.comment, 'ligne OPE', `Commentaire ligne OPE — ${line.ope}`, `colonne « Commentaire ligne OPE »${line.rank > 1 ? ` de l'OPE ${line.rank}` : ''} de Projets`) : '')
        + (cell.kind === 'name' ? commentHtml(row, row.projectComment, 'projet', 'Commentaire du suivi du projet', 'colonne « Commentaire général suivi projet » de Projets') : '');
    }
    return `<div class="ih-edit${context ? ' has-ctx' : ''}" id="ih-edit" role="dialog" aria-label="${esc(subtitle ? `${title} · ${subtitle}` : title)}">
      <div class="ih-edit-head" data-ih-drag title="Glisser pour déplacer cette fenêtre (double-clic : la remettre sous la case)"><span class="ih-edit-grip" aria-hidden="true">⠿</span><h3 class="ih-edit-title">${esc(title)}${subtitle ? `<small class="ih-edit-title-sub">${esc(subtitle)}</small>` : ''}</h3><button type="button" class="ih-drawer-x" data-ih-edit-cancel aria-label="Annuler">✕</button></div>
      ${context}${facts ? `<dl class="ih-edit-facts">${facts}</dl>` : ''}
      ${problem ? `<p class="ih-edit-problem${soft ? ' is-soft' : ''}">${esc(problem)}</p>` : ''}${ask ? `<div class="ih-edit-ask">${ask}</div>` : ''}
      ${extra}
      <div class="ih-edit-body">${body}</div>
      <p class="ih-edit-hint" role="status"></p>
      ${target.kind === 'cell' && state.bulk && state.bulk.id === state.editing ? bulkFootHtml(target.cell, state.bulk) : '<div class="ih-edit-foot"><span class="ih-edit-keys">Entrée valide · Échap annule</span><button type="button" class="btn btn-secondary" data-ih-edit-cancel>Annuler</button><button type="button" class="btn btn-primary" data-ih-edit-ok>Valider</button></div>'}
    </div>`;
  }
  const editPanel = () => $('ih-edit');
  // Place le panneau sous la case (au-dessus quand il n'y a pas la place), dans l'écran.
  function placeEditPanel() {
    const panel = editPanel(), root = $('ih-root');
    if (!panel || !root || !state.editing) return;
    const anchor = Array.from(root.querySelectorAll('[data-ih-cell]')).find(el => el.getAttribute('data-ih-cell') === state.editing);
    if (!anchor || !anchor.getBoundingClientRect) return;
    const r = anchor.getBoundingClientRect(), pw = panel.offsetWidth, ph = panel.offsetHeight, vw = global.innerWidth || 1200, vh = global.innerHeight || 800;
    // Fenêtre déplacée à la main (01/12/2026, Antoine : « pouvoir la glisser où l'on veut pour lire les colonnes cachées derrière ») : elle reste là où elle a été posée (fixe à l'écran, le tableau
    // défile dessous), seulement ramenée dans l'écran si la fenêtre ou la taille de l'écran change.
    if (state.editPos && state.editPos.id === state.editing) {
      panel.classList.add('is-moved');
      panel.style.left = Math.max(12, Math.min(state.editPos.left, vw - pw - 12)) + 'px';
      panel.style.top = Math.max(12, Math.min(state.editPos.top, vh - Math.min(ph, 120) - 12)) + 'px';
      return;
    }
    let top = r.bottom + 6;
    if (top + ph > vh - 12) top = r.top - ph - 6 >= 12 ? r.top - ph - 6 : Math.max(12, vh - ph - 12);
    panel.style.left = Math.max(12, Math.min(r.left, vw - pw - 12)) + 'px';
    panel.style.top = top + 'px';
  }
  // Valider n'est possible que quand une valeur est choisie dans la liste (un champ de saisie peut être vidé : retour à l'export).
  function syncEditOk() {
    const panel = editPanel(); if (!panel) return;
    const ok = panel.querySelector('[data-ih-edit-ok]'), first = panel.querySelector('[data-ih-in]');
    if (!ok || !first) return;
    let ready = true;
    if (first.tagName === 'SELECT') {
      ready = !!first.value;
      if (first.getAttribute('data-ih-type') === 'status' && first.value === 'other') { const other = panel.querySelector('[data-ih-type="other"]'); ready = !!(other && other.value); }
      if (first.getAttribute('data-ih-type') === 'status' && first.value === 'child') { const parent = panel.querySelector('[data-ih-type="parent"]'), type = panel.querySelector('[data-ih-type="rowtype"]'); ready = !!(parent && parent.value && type && type.value); }
    }
    if (!ready && first.tagName === 'SELECT' && first.getAttribute('data-ih-type') === 'cell') ready = Array.from(panel.querySelectorAll('[data-ih-type="comment"]')).some(c => trimEnd(c.value) !== trimEnd(c.getAttribute('data-ih-orig')) || state.edits.has(c.getAttribute('data-ih-in'))); // commentaire seul
    global.CoreUtils.greyOut(ok, ready ? '' : 'Choisir d\'abord une valeur');
  }
  // Les raccourcis de suggestion reflètent la valeur de la liste fermée : celui dont la valeur est choisie est « enfoncé ».
  function syncQuick(panel) {
    const select = panel && panel.querySelector('select[data-ih-in]');
    if (!select) return;
    panel.querySelectorAll('[data-ih-quick]').forEach(btn => { const on = select.value === btn.getAttribute('data-ih-quick'); btn.classList.toggle('is-on', on); btn.setAttribute('aria-pressed', String(on)); });
  }
  const editHint = text => { const el = editPanel() && editPanel().querySelector('.ih-edit-hint'); if (el) { el.textContent = text; el.classList.toggle('is-warn', !!text); } };
  // Après un rendu : le brouillon d'édition (ce qui a été choisi sans valider) est remis, le premier champ prend le focus, le panneau est placé.
  function openedEditPanel() {
    const panel = editPanel(); if (!panel) return;
    const draft = state.editDraft && state.editDraft.id === state.editing ? state.editDraft.values : null;
    panel.querySelectorAll('[data-ih-in]').forEach(control => {
      const id = control.getAttribute('data-ih-in');
      if (draft && id in draft && !control.hasAttribute('data-dp')) control.value = draft[id];
    });
    const status = panel.querySelector('[data-ih-type="status"]');
    if (status) toggleStatusBlocks(panel, status.value);
    if (global.SearchSelect) global.SearchSelect.enhanceAll(panel);
    syncEditOk(); syncQuick(panel);
    // Le focus va au champ de recherche de la liste quand il y en a un (la liste fermée ne s'ouvre qu'au clic, à la frappe ou avec ↓) ; « Autre projet… » déjà retenu : à sa liste.
    const first = panel.querySelector('[data-ih-in]');
    const SS = global.SearchSelect;
    const deep = status && status.value === 'other' ? panel.querySelector('.ih-edit-other') : status && status.value === 'child' ? panel.querySelector('.ih-edit-child') : null;
    if (SS && deep && SS.focusIn(deep)) { /* focus donné */ }
    else if (first && first.closest && first.closest('.ih-ss')) first.closest('.ih-ss').querySelector('.ih-ss-input').focus({ preventScroll: true });
    else if (first) first.focus({ preventScroll: true });
    placeEditPanel();
  }
  // Glisser la fenêtre par son en-tête (souris, stylet ou doigt) ; la position est retenue tant que la fenêtre reste ouverte sur cette case.
  function startEditDrag(event) {
    const panel = editPanel(), head = event.target.closest && event.target.closest('[data-ih-drag]');
    if (!panel || !head || (event.target.closest && event.target.closest('button')) || (event.button != null && event.button !== 0)) return;
    const box = panel.getBoundingClientRect(), dx = event.clientX - box.left, dy = event.clientY - box.top, id = state.editing;
    const move = ev => {
      const vw = global.innerWidth || 1200, vh = global.innerHeight || 800;
      const left = Math.max(12, Math.min(ev.clientX - dx, vw - panel.offsetWidth - 12)), top = Math.max(12, Math.min(ev.clientY - dy, vh - 60));
      panel.style.left = left + 'px'; panel.style.top = top + 'px'; state.editPos = { id, left, top };
      panel.classList.add('is-moved');
    };
    const stop = () => { global.removeEventListener('pointermove', move); global.removeEventListener('pointerup', stop); global.removeEventListener('pointercancel', stop); panel.classList.remove('is-dragging'); };
    panel.classList.add('is-dragging');
    try { if (head.setPointerCapture && event.pointerId != null) head.setPointerCapture(event.pointerId); } catch (err) { /* sans capture, le glissement suit quand même la fenêtre */ }
    global.addEventListener('pointermove', move); global.addEventListener('pointerup', stop); global.addEventListener('pointercancel', stop);
    event.preventDefault();
  }
  function resetEditPos() { state.editPos = null; const panel = editPanel(); if (panel) panel.classList.remove('is-moved'); placeEditPanel(); }
  function closeEdit() {
    state.editing = null; state.editDraft = null; state.editPos = null; state.scope = null; state.bulk = null;
    const panel = editPanel(); if (panel) panel.remove();
    const root = $('ih-root'); if (root) root.querySelectorAll('.editing').forEach(el => el.classList.remove('editing'));
  }
  // Les blocs du panneau Statut qui dépendent du choix : la liste de tous les projets (« Autre projet… »), le projet parent et le type (« ligne fille »).
  function toggleStatusBlocks(panel, value) {
    const other = panel.querySelector('.ih-edit-other'), child = panel.querySelector('.ih-edit-child'), type = panel.querySelector('.ih-edit-type');
    if (other) other.hidden = value !== 'other';
    if (child) child.hidden = value !== 'child';
    if (type) type.hidden = !(type.hasAttribute('data-ih-always') || value === 'child');
  }
  function editChanged(control) {
    if (!state.editDraft || state.editDraft.id !== state.editing) state.editDraft = { id: state.editing, values: {} };
    state.editDraft.values[control.getAttribute('data-ih-in')] = control.value;
    const panel = editPanel();
    if (panel && control.getAttribute('data-ih-type') === 'status') { toggleStatusBlocks(panel, control.value); }
    editHint('');
    syncEditOk(); syncQuick(panel);
    if (global.SearchSelect) global.SearchSelect.refresh(panel);
    placeEditPanel();
  }
  // « + Créer la structure » (30/11/2026, Antoine : « moyen de créer la structure, quitte à faire apparaître une modale dédiée ») : ouvre la fenêtre de l'Annuaire
  // (StructureModal) préremplie avec le libellé de l'export et la tutelle trouvée d'après la colonne Établissement ; une fois la structure enregistrée dans Grist (action
  // explicite de la fenêtre), le tableau est relu et la case la retrouve. Fermer la fenêtre sans enregistrer ne change rien.
  async function createStructureFromEdit() {
    const target = findEditTarget(state.editing);
    if (!target || !target.cell || target.cell.kind !== 's' || !global.StructureModal) return;
    const cellId = target.cell.id, name = target.cell.e || '';
    const wanted = L.normalize(target.line && target.line.etablissement);
    const etabs = (global.CoreState && global.CoreState.getTable ? global.CoreState.getTable('Etablissements') : []) || [];
    const etab = wanted ? etabs.find(row => [row.Acronyme, row.Nom_complet, row.Nom_Complet].some(v => v && L.normalize(v) === wanted)) : null;
    let saved = null;
    try { saved = await global.StructureModal.ask({ initialName: name, tutelle: etab ? etab.id : 0 }); }
    catch (err) { state.result = { kind: 'error', message: 'La fenêtre de création de la structure n\'a pas pu s\'ouvrir : ' + CoreUtils.failureReason(err, { what: 'création d\'une structure', table: 'Structures' }) }; render(); return; }
    if (!saved) return; // fenêtre fermée sans enregistrer : le panneau reste ouvert, rien n'a changé
    const label = String(saved.Acronyme || '').trim() || String(saved.Nom_Complet || '').trim() || name;
    try {
      CoreGrist.invalidateTable('Structures');
      await readGrist(); analyse();
      const cell = state.table.cellIndex.get(cellId);
      if (cell && cell.state === 'bad') { recordChoices('structure créée', () => L.applyChoice(state.table, state.edits, cellId, label, false)); recompute(); }
    } catch (err) { state.result = { kind: 'error', message: 'La structure est créée, mais Grist n\'a pas pu être relu : ' + CoreUtils.failureReason(err, { op: 'read', table: 'Structures' }) + ' Recharge la page.' }; }
    state.prepared = state.prepared.concat([`structure « ${label} »`]); state.preparedHidden = false; clearTimeout(state.preparedTimer); state.preparedTimer = null;
    state.editing = null; state.editDraft = null;
    render();
  }

  // « Ce n'est pas le même projet » depuis une case sans écart (pas de liste de choix) : même décision que dans la liste, en un clic ; annulable avec Ctrl+Z.
  function notSameProject(mode) {
    const target = findEditTarget(state.editing);
    if (!target || !target.row) return;
    const key = target.row.key;
    const patch = mode === 'new' ? { mode: 'new', projectId: null } : mode === 'child' ? { mode: 'child', parentId: null, projectId: null } : { mode: 'other', projectId: null };
    recordChoices(`projet « ${target.row.entry.name} » : pas le même projet`, () => { setDecision(key, patch); state.edits.delete(state.editing); return true; });
    state.editing = mode === 'other' || mode === 'child' ? key + '|status' : null; state.editDraft = null; // « autre projet » et « parent » : le choix suit dans le panneau du statut
    recompute(); render();
  }

  // Valider : applique le choix (une étape de l'historique, annulable avec Ctrl+Z), referme le panneau et recalcule le tableau.
  function applyEdit(options = {}) {
    const panel = editPanel(); if (!panel || !state.editing) return;
    if (state.bulk && state.bulk.id === state.editing && !options.confirmed && !options.single) return; // une confirmation est ouverte : Entrée ne la valide pas à la place de la personne
    const controls = Array.from(panel.querySelectorAll('[data-ih-in]'));
    let editor = controls[0];
    if (!editor) return;
    const typeControl = controls.find(control => control.getAttribute('data-ih-type') === 'rowtype');
    const commentControls = controls.filter(control => control.getAttribute('data-ih-type') === 'comment');
    const orig = control => trimEnd(control.getAttribute('data-ih-orig'));
    const commentChanged = commentControls.some(control => trimEnd(control.value) !== orig(control) || state.edits.has(control.getAttribute('data-ih-in')));
    const commentOnly = editor.tagName === 'SELECT' && !editor.value && commentChanged && editor.getAttribute('data-ih-type') === 'cell'; // la valeur de la case ne change pas
    if (editor.getAttribute('data-ih-type') === 'status' && editor.value === 'other') {
      editor = controls.find(control => control.getAttribute('data-ih-type') === 'other');
      if (!editor || !editor.value) { editHint('Choisis le projet dans la liste.'); return; }
    } else if (editor.tagName === 'SELECT' && !editor.value && !commentOnly) { editHint('Choisis une valeur dans la liste, ou Annule.'); return; }
    if (editor.hasAttribute('data-dp') && DateInput.iso(editor) === null) { editHint('Date incomplète : jj/mm/aaaa.'); return; }
    const renaming = editor.value.startsWith && editor.value.startsWith('__rename:') ? state.ctx.programmeById.get(Number(editor.value.slice(9))) : null;
    const exportName = renaming ? L.exportProgrammeOf(state.table, editor.getAttribute('data-ih-in')) : ''; // le nom de l'export (point 19), pas celui de Grist
    if (editor.getAttribute('data-ih-type') === 'status' && editor.value === 'child') {
      const parent = controls.find(control => control.getAttribute('data-ih-type') === 'parent');
      if (!parent || !parent.value) { editHint('Choisis le projet parent dans la liste.'); return; }
      if (!typeControl || !typeControl.value) { editHint('Choisis le type de la ligne : prolongation, réattribution…'); return; }
    }
    // Écart orange : « Appliquer à… » plusieurs projets (les semblables, toute la colonne) demande d'abord une confirmation, qui dit combien de projets sont touchés ; rien ne change avant.
    let bulk = null;
    if (!options.single && editor.tagName === 'SELECT' && editor.getAttribute('data-ih-type') === 'cell' && scopeOf() !== 'one') {
      const target = findEditTarget(state.editing), cell = target && target.kind === 'cell' ? target.cell : null;
      const side = cell && cell.state === 'conf' ? (editor.value === String(cell.g) ? 'grist' : editor.value === String(cell.alt) ? 'export' : null) : null;
      if (side) {
        const found = L.bulkConf(state.table, cell.id, visibleKeySet()), cells = scopeOf() === 'similar' ? found.similar : found.column;
        if (cells.length) {
          if (!options.confirmed) { state.bulk = { id: state.editing, scope: scopeOf(), side, n: cells.length }; render(); return; }
          bulk = { side, cells };
        }
      }
    }
    // Les commentaires saisis dans le panneau : une saisie identique à celle de Grist ne laisse aucun choix.
    const saveComments = () => commentControls.forEach(control => {
      const id = control.getAttribute('data-ih-in'), value = trimEnd(control.value);
      if (value === orig(control)) state.edits.delete(id); else state.edits.set(id, value);
    });
    const commitAll = () => {
      const done = commentOnly ? true : commit(editor);
      if (!done) return false;
      if (bulk) L.applySide(state.edits, bulk.cells, bulk.side);
      saveComments();
      if (typeControl) { const key = typeControl.getAttribute('data-ih-row'); if (typeControl.value) state.edits.set(key + '|type', typeControl.value); else state.edits.delete(key + '|type'); }
      return true;
    };
    const goOther = editor.value === '__other' || editor.value === '__child', rowKeyOf = (findEditTarget(state.editing) || { row: {} }).row.key;
    if (recordChoices(bulk ? `${bulk.side === 'grist' ? 'Grist gardé' : 'UB Invest pris'} pour ${bulk.cells.length + 1} projets (${L.KIND_LABEL[bulk.cells[0].kind].toLowerCase()})` : choiceLabel(editor), commitAll)) { state.editing = goOther && rowKeyOf ? rowKeyOf + '|status' : null; state.editDraft = null; }
    state.scope = null; state.bulk = null;
    recompute(); render();
    if (bulk) flash(`${bulk.side === 'grist' ? 'Grist gardé' : 'UB Invest pris'} pour ${bulk.cells.length + 1} projets (Ctrl+Z pour annuler d'un coup).`);
    if (renaming && exportName) flash(`« ${renaming.label} » sera renommé « ${exportName} » dans Grist à l'écriture (Ctrl+Z pour annuler).`);
  }

  // Réattributions regroupées sous leur projet (26/11/2026) : la première décision d'une OPE (la plus ancienne) est l'initiale, les suivantes
  // sont des lignes décalées dessous. Affichage seulement : rien n'est écrit dans Projets pour elles. La nature (réattribution, prolongation, à
  // ignorer) est proposée d'après le montant et se change dans la liste ; ce choix part dans le brouillon avec les autres.
  const dayFr = seconds => (seconds == null ? '' : dateFr(new Date(seconds * 1000).toISOString().slice(0, 10)));
  const kindKey = (row, line, dec) => `${row.key}|k|${line.key}|${dec.number}`;
  function childrenOf(row) {
    if (row.state === 'skip') return [];
    return row.lines.flatMap(line => (line.decisions || []).slice(1).map(dec => {
      const chosen = state.edits.get(kindKey(row, line, dec));
      return { line, dec, kind: chosen && L.DECISION_KINDS[chosen] ? chosen : L.decisionKind(dec) };
    }));
  }
  const extraFill = () => (state.cols.size ? `<td colspan="${state.cols.size}"></td>` : '');
  function childRowsHtml(row) {
    const kids = childrenOf(row);
    return kids.map((child, i) => {
      const { line, dec, kind } = child, id = kindKey(row, line, dec);
      const select = `<select class="ih-in ih-kind k-${kind}" data-ih-in="${esc(id)}" data-ih-type="kind" data-ih-default="${L.decisionKind(dec)}" aria-label="Nature de la décision ${esc(dec.number || 'sans numéro')}">`
        + Object.keys(L.DECISION_KINDS).map(k => `<option value="${k}"${k === kind ? ' selected' : ''}>${esc(L.DECISION_KINDS[k])}</option>`).join('') + '</select>';
      const amount = kind === 'ign' ? '<span class="ih-muted">—</span>' : dec.amount > 0 ? `<b class="ih-plus">+ ${money(dec.amount)} €</b>` : '<span class="ih-warn-inline">0 € · à qualifier</span>';
      const notAccepted = dec.amount === 0 && L.decisionKind(dec) === 'ign' && dec.status ? ` · ${esc(dec.status)}` : '';
      return `<tr class="ih-tr ih-child${i === kids.length - 1 ? ' is-last' : ''}" data-ih-child="${esc(row.key)}"><td class="s1"><div class="ih-indent"></div></td>`
        + `<td colspan="${activeColumns().length + 1}"><div class="ih-kid">${select}<span class="ih-mono">${esc(dec.number || 'sans n°')}</span> <small>nouvelle décision${dec.date != null ? ' du ' + dayFr(dec.date) : ''}${notAccepted}</small></div></td>`
        + `<td class="lines"><span class="ih-mono">${opeIcon(line.ope)}${esc(line.ope)}</span> ${amount} <small>${kind === 'ign' ? 'ignorée' : 'signalée seulement'}</small></td>${extraFill()}</tr>`;
    }).join('');
  }
  const kidCount = () => state.table.rows.reduce((n, row) => n + childrenOf(row).filter(child => child.kind !== 'ign').length, 0);

  function amountTd(row) {
    const a = amountOf(row);
    return `<td class="ih-amt${a ? '' : ' ih-faint'}" title="${esc(a ? `Montant attribué total : ${euros(a)} (somme des lignes d'UB Invest)` : 'Aucun montant attribué dans UB Invest pour ce projet')}">${a ? esc(euros(a)) : '—'}</td>`;
  }
  function rowHtml(row) {
    return `<tr class="ih-tr is-${row.state}${row.later ? ' is-later' : ''}" data-ih-entry="${esc(row.key)}">${statusTd(row)}${activeColumns().map(([kind]) => cellTd(row, kind)).join('')}${amountTd(row)}${linesTd(row)}${extraColumns().map(([id]) => xcTd(row, id)).join('')}</tr>${global.ImportRattachementsUI ? global.ImportRattachementsUI.rowsHtml(row, activeColumns().length + 2 + state.cols.size) : ''}${parentRowHtml(row)}${state.showKids ? childRowsHtml(row) : ''}`;
  }
  // Prolongation ou réattribution sans projet parent (14/12/2026) : le projet de Grist du dossier n'a pas de parent ; la phrase et les boutons qui écrivent sont sous la ligne (jamais dans la ligne prêtée au contrôle de
  // gestion, qui porte déjà les siens dans le détail du dossier).
  const parentRowHtml = row => (global.ParentCheckUI && !state.embed ? global.ParentCheckUI.rowHtml(row, activeColumns().length + 2 + state.cols.size) : '');

  // Tableau vide (04/12/2026, Antoine, puce « Rattachements (12) » + financeur InnovationS : « Masqués par : financeur InnovationS » alors que les 12 étaient les lignes « Sans dossier », en bas) : on ne
  // met les filtres d'affichage en cause que s'ils cachent vraiment des projets de la puce ; sinon on dit ce qui est vrai (puce vide, ou lignes « Sans dossier » juste en dessous).
  function emptyMessage() {
    const parts = displayFilterParts(), hidden = parts.length ? state.table.rows.filter(row => rowMatchesFilter(row, state.filter, null, true)).length : 0;
    if (hidden) return `Aucun projet ne correspond à ce filtre. <b>Masqués par :</b> ${esc(parts.join(', '))}. <button type="button" class="ih-link" data-ih-clear-filters>Effacer ces filtres</button>`;
    const gristPending = state.filter === 'todo' && global.ImportSensInverseUI ? global.ImportSensInverseUI.pendingCount() : 0;
    if (gristPending) return `Aucun projet d'UB Invest à régler. ${gristPending > 1 ? `Les ${gristPending} projets de Grist à vérifier sont` : 'Le projet de Grist à vérifier est'} juste en dessous.`;
    const orphans = state.filter === 'rat' && global.ImportRattachementsUI ? (global.ImportRattachementsUI.orphansHtml().match(/data-ih-ra-orph-line=/g) || []).length : 0; // celles que le bloc montre vraiment (la recherche peut en cacher)
    if (orphans) return `Aucun projet d'UB Invest n'a de ligne de Grist à rattacher. ${orphans > 1 ? `Les ${orphans} lignes « Sans dossier » sont` : 'La ligne « Sans dossier » est'} juste en dessous.`;
    return parts.length ? 'Aucun projet dans cette catégorie, même sans les filtres d\'affichage.' : 'Aucun projet ne correspond à ce filtre.';
  }

  // Doublons de Projets (point 14, 07/12/2026) : lecture en arrière-plan ; la pastille « Doublon » et « Fusionner… » se posent sur les lignes du bloc « Dans Grist » (import-rattachements.js).
  const dupRefresh = () => { const view = $('view-import-historique'); if (state.phase === 'ready' && state.table && (state.embed || (view && !view.classList.contains('hidden')))) render(); };
  function tableHtml() {
    if (global.DuplicatesUI) global.DuplicatesUI.warm('import', dupRefresh);
    const visible = sortedRows(state.table.rows.filter(rowMatches));
    const head = `<th class="s1">${thInner('status', 'Statut')}</th><th class="s2">${thInner('name', L.NAME_LABEL)}</th>${activeColumns().slice(1).map(([kind, label]) => `<th${kind === 'inst' ? ' class="ih-th-inst" title="Instance rattachée : la séance de Grist qui correspond à l\'instance et à la date d\'UB Invest. Sa date est le début du projet (colonne « Début (instance) »)."' : kind === 'dec' ? ' class="ih-th-dec" title="N° de décision d\'UB Invest : la décision d\'instance de Grist (table « Suivi décisions instances ») à laquelle le projet est relié. Une décision absente de la table est créée sous la séance du même jour."' : DATE_WORDS[kind] ? ` title="${esc(DATE_WORDS[kind].help)}"` : ''}>${thInner(kind, label)}</th>`).join('')}<th class="ih-th-amt" title="Montant attribué total du projet : la somme des lignes d'UB Invest">${thInner('amount', 'Attribué')}</th><th${state.cols.size ? ` class="ih-th-lines" style="width:${LINES_WIDTH}px"` : ''}>${thInner('lines', 'Lignes OPE · structure')}</th>${extraColumns().map(([id, label, width, hint]) => `<th class="ih-th-x" style="width:${width}px" title="${esc(hint)}">${esc(label)}</th>`).join('')}`;
    const withInst = activeColumns().some(([kind]) => kind === 'inst'), withDec = activeColumns().some(([kind]) => kind === 'dec');
    // Largeur des colonnes facultatives : la table prend la place qu'il faut (le tableau défile alors à l'horizontale), « Lignes OPE · structure » garde la sienne.
    const extraWidth = extraColumns().reduce((sum, item) => sum + item[2], 0);
    if (state.cols.has('amt') && state.table) amountIndex = new Map(K.amountChanges(state.table.plan).map(item => [item.entry + '|' + item.ope, item]));
    if (state.cols.has('lib') && state.table) infoIndex = new Map(infoChanges(state.table.plan).map(item => [item.entry + '|' + item.ope, item]));
    const allSame = !visible.length && state.filter === 'all' && !state.search.trim() && state.table.okSame && state.table.okSame === state.table.rows.length && !(global.ImportSensInverseUI && global.ImportSensInverseUI.pendingCount());
    const body = visible.length ? visible.map(rowHtml).join('') : allSame ? `<tr><td colspan="${activeColumns().length + 3 + state.cols.size}" class="ih-empty"><strong>✓ Tout est à jour.</strong> Les ${state.table.okSame} projets d'UB Invest sont déjà dans Grist, sans différence. <button type="button" class="ih-link" data-ih-filter="same">Voir les inchangés</button></td></tr>` : `<tr><td colspan="9" class="ih-empty">${state.table.rows.length ? emptyMessage() : 'Le journal ne contient aucune ligne rattachable (N° OPE manquant).'}</td></tr>`;
    const tableStyle = extraWidth ? ` style="min-width:${(withInst ? 1124 : 996) + LINES_WIDTH + extraWidth}px"` : '';
    return `<div class="ih-grid" aria-live="polite"><table class="ih-t${withInst ? ' has-inst' : ''}${withDec ? ' has-dec' : ''}${extraWidth ? ' has-extra' : ''}"${tableStyle}><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>${state.embed ? '' : `${global.ImportRattachementsUI ? global.ImportRattachementsUI.orphansHtml() : ''}${global.ImportSensInverseUI ? global.ImportSensInverseUI.sectionHtml() : ''}${global.DuplicatesUI ? global.DuplicatesUI.recentHtml() : ''}`}`;
  }

  // Pied de page (maquette validée le 30/11/2026) : un seul chiffre (« N projets à régler », le détail des cellules en infobulle), « Prochaine » et
  // « Écrire N actions… », qui ouvre le récapitulatif avec la case « J'ai relu le tableau » et le bouton d'écriture.
  // Pied de page (30/11/2026, Antoine : « OK + à régler devrait retomber sur le total ») : tout est compté en PROJETS, une seule fois chacun :
  // N projets = R à régler + K à écrire + J déjà à jour + E écartés. Le nombre d'ACTIONS (écritures dans Grist) n'est que dans la fenêtre de confirmation.
  function tallyHtml() {
    const t = state.table, ready = t.toWrite != null ? t.toWrite : t.ready, same = t.okSame, am = tallyAmounts(); // « à écrire » = les projets que « Écrire » touche (point 21) : un projet « inchangé » dont la description ou les montants s'écrivent y est, pas dans « déjà à jour »
    const money$ = n => (n ? ` <span class="ih-amt-inline">(${eurosShort(n)})</span>` : '');
    // « dont X absents de Grist » : seulement les « à régler » que Grist ne connaît pas encore (Antoine, 04/12/2026) ; les autres sont déjà dans le dashboard.
    const absent$ = am.todo && am.todoAbsent && am.todoAbsent !== am.todo ? ` <span class="ih-amt-inline">(${eurosShort(am.todo)}<span class="ih-wide-only">, dont ${eurosShort(am.todoAbsent)} absents de Grist</span>)</span>` : money$(am.todo);
    const gristTodo = global.ImportSensInverseUI ? global.ImportSensInverseUI.pendingCount() : 0;
    const parts = [t.todo ? `<b class="is-bad">${t.todo} à régler</b>${absent$}` : gristTodo ? '' : '<span class="is-ok">rien à régler</span>'].filter(Boolean);
    if (gristTodo) parts.push(`<b class="is-bad" title="Projets de Grist qui portent des OPE qu'UB Invest donne à d'autres projets : section « Dans Grist » sous le tableau. Ils comptent dans la puce « À régler » mais pas dans les projets d'UB Invest.">${plural(gristTodo, 'projet de Grist à vérifier', 'projets de Grist à vérifier')}</b>`);
    if (t.later) parts.push(`<span class="is-later" title="Mis de côté avec le bouton ⏱ : ni à régler, ni écrits. Puce « Plus tard » pour les retrouver.">${t.later} plus tard</span>${money$(am.later)}`);
    if (ready) parts.push(`${ready} à écrire${money$(am.ready)}`);
    if (same) parts.push(`${same} déjà à jour`);
    if (t.skip) parts.push(plural(t.skip, 'écarté', 'écartés'));
    const title = `Chaque projet d'UB Invest est compté une seule fois : ${t.projects} = ${t.todo} à régler (au moins une cellule rouge ou orange, ${plural(t.left, 'anomalie', 'anomalies')} en tout) + ${t.later} plus tard (mis de côté, non écrits) + ${ready} à écrire (créés ou complétés dans Grist) + ${same} déjà à jour (rien à changer) + ${t.skip} écartés. Montants attribués (entre parenthèses) : ${euros(am.todo)} à régler (dont ${euros(am.todoAbsent)} de projets absents de Grist, le reste est déjà dans Grist), ${euros(am.later)} plus tard, ${euros(am.ready)} à écrire, ${euros(am.same)} déjà à jour, ${euros(am.skip)} écartés, ${euros(am.todo + am.later + am.ready + am.same + am.skip)} en tout.`;
    // 17/12/2026 (audit M8) : le pied compte TOUS les projets (ce qui s'écrit ne dépend pas de l'affichage) ; quand un filtre d'affichage (financeur du sous-header, recherche, colonnes) en cache, la puce « Tous » en montre moins :
    // le pied le dit avec le même mot, au lieu de laisser deux nombres sans explication.
    const filteredBy = displayFilterParts();
    const inTable = t.rows.filter(row => rowMatchesFilter(row, 'all', null)).length, expectedInTable = t.projects - t.okSame;
    const hiddenNote = filteredBy.length && inTable < expectedInTable ? ` <span class="ih-muted" title="${esc(`${plural(expectedInTable - inTable, 'projet masqué', 'projets masqués')} par : ${filteredBy.join(', ')}`)}" data-ih-tally-shown>· ${inTable} affiché${inTable > 1 ? 's' : ''}, ${expectedInTable - inTable} hors filtres</span>` : '';   // « hors filtres » : le chiffre de « à écrire » les compte (règle d'Antoine du 08/12 ; contre-essai M8 du 17/12)
    return `<span class="ih-tally" title="${esc(title)}"><b>${plural(t.projects, 'projet', 'projets')}</b>${hiddenNote} : ${parts.join(' · ')}</span>`;
  }

  // Note du pied de page (remplacée quelques secondes par un message d'annulation).
  function footNote() {
    const t = state.table;
    if (!t) return '';
    const later = t.later ? ` (+ ${t.later} plus tard)` : '';
    const gristTodo = global.ImportSensInverseUI ? global.ImportSensInverseUI.pendingCount() : 0;
    if (!t.plan.actionCount && !t.todo && gristTodo) return `Rien à écrire pour l'instant : ${plural(gristTodo, 'projet de Grist reste', 'projets de Grist restent')} à vérifier${later}.`;
    if (!t.plan.actionCount) return t.todo ? `Rien à écrire pour l'instant : ${plural(t.todo, 'projet reste', 'projets restent')} à régler${later}.` : t.later ? `Rien à écrire pour l'instant : ${plural(t.later, 'projet est', 'projets sont')} mis de côté (plus tard).` : 'Rien à écrire : tout est déjà à jour dans Grist.';
    // Écriture partielle (30/11/2026, Antoine : « oui, écriture partielle ») : « Écrire » envoie les projets prêts ; ceux qui restent à régler ne sont pas touchés.
    return t.todo ? `${plural(t.todo, 'projet à régler ne sera', 'projets à régler ne seront')} pas écrit${t.todo > 1 ? 's' : ''}${later}.` : t.later ? `${plural(t.later, 'projet plus tard ne sera', 'projets plus tard ne seront')} pas écrit${t.later > 1 ? 's' : ''}.` : 'Prêt à écrire.';
  }
  // Note de la barre quand la ligne d'un dossier est prêtée à un autre écran : ce que « Écrire » fera de CE dossier (l'écriture, elle, est celle de tout l'import : les projets prêts).
  // Le retour d'une écriture, dans la ligne prêtée (Contrôle de gestion, 07/12/2026, Antoine : « j'ai validé, je reviens sur la ligne et je ne sais pas si la commande est partie ») : une ligne, au-dessus
  // de la barre d'écriture, qui dit ce qui s'est passé (nombre de projets écrits, lot, ou la raison exacte du refus) ; le bilan complet s'ouvre d'un clic. Elle reste jusqu'à ce qu'on la ferme
  // ou qu'on ouvre un autre dossier.
  const embedClock = iso => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); };
  function embedResultHtml() {
    const r = state.result;
    if (!state.embed || !r || r === state.embedDismissed || (r.tab || 'ubinvest') !== 'ubinvest') return '';
    const b = state.bilan && r.kind === 'written' && r.value && state.bilan.lot === r.value.lot ? state.bilan : null;
    const when = b ? ` à ${embedClock(b.at)}` : '';
    let tone, msg;
    if (r.kind === 'written' && r.value) {
      const e = r.value, n = b ? b.written : e.ajouts.Projets.length + e.modifs.Projets.length;
      if (e.error) {
        tone = 'is-error';
        const why = String(CoreUtils.failureReason(e.error, { what: 'écriture dans ' + L.SOURCE_TABLE, table: L.SOURCE_TABLE })).trim();
        msg = `<b>✕ Écriture interrompue${esc(when)}.</b> ${esc(why)}${/[.!?]$/.test(why) ? '' : '.'} ${notesInline(writeNotes(e))}`;
      } else {
        const check = b && b.problems.length;
        tone = check ? 'is-warn' : 'is-ok';
        msg = `<b>${check ? '⚠' : '✓'} ${plural(n, 'projet écrit', 'projets écrits')} dans Grist${esc(when)}.</b> Lot ${esc(e.lot)}${check ? ` · ${plural(b.problems.length, 'à vérifier', 'à vérifier')}` : ''}${b ? ` · relu : ${b.clean} sur ${b.written} à jour` : ''}.`;
        // Ce qui est à vérifier se lit ICI, avec sa cause (point 21 : « erreur silencieuse ») ; le bilan complet reste à un clic.
        if (check) msg += `<span class="ih-er-why">${b.problems.slice(0, 3).map(p => `<b>${esc(p.name)}</b> : ${esc(p.cause)}`).join('<br>')}${b.problems.length > 3 ? `<br>… et ${plural(b.problems.length - 3, 'autre', 'autres')} (voir le bilan)` : ''}</span>`;
      }
    } else if (r.kind === 'error') { tone = 'is-error'; msg = `<b>✕ Rien n'a été écrit.</b> ${esc(r.message)}`; }
    else if (r.kind === 'info' && !r.floating) { tone = 'is-ok'; msg = esc(r.message); }
    else return '';
    const bilan = (tone === 'is-error' ? '<button type="button" class="btn btn-secondary" data-ih-retry-write>Réessayer l\'écriture</button>' : '') + (b ? '<button type="button" class="btn btn-secondary" data-ih-bilan-pop aria-haspopup="dialog">Voir le bilan</button>' : '');
    return `<div class="ih-embed-result ${tone}" role="${tone === 'is-error' ? 'alert' : 'status'}"><span class="ih-er-msg">${msg}</span><span class="ih-er-acts">${bilan}<button type="button" class="ih-toast-x" data-ih-embed-dismiss aria-label="Fermer le message">✕</button></span></div>`;
  }
  function embedNote() {
    const t = state.table, row = t && state.dossier ? t.rows.find(item => item.key === state.dossier.keys[0]) : null;
    if (!row) return footNote();
    // Point 21 (07/12/2026) : la barre dit ce que « Écrire » fera de CE dossier avec les mêmes chiffres que le bouton : un dossier « inchangé » dont la description ou les montants s'écrivent est prêt, pas « à jour ».
    const mine = pendingWrite(row), ready = row.anomalies > 0 ? false : (row.state === 'mod' || row.state === 'add' || mine), others = Math.max(0, (t.toWrite != null ? t.toWrite : t.ready) - (ready ? 1 : 0));
    // 10/12/2026 (Antoine : « il ne s'est rien passé ») : quand ce dossier n'a rien à écrire mais « Écrire » écrit d'AUTRES projets, la barre les nomme (acronyme de Grist, sinon nom de l'export) : on sait ce qui part.
    const otherNames = t.rows.filter(item => item.key !== row.key && item.state !== 'skip' && !(item.anomalies > 0) && (item.state === 'mod' || item.state === 'add' || pendingWrite(item)))
      .map(item => (item.target ? CoreUtils.projectName(item.target) : item.entry.name)).filter(Boolean);
    const namesOf = otherNames.length ? ` (${otherNames.slice(0, 3).map(name => shortLabel(name, 28)).join(', ')}${otherNames.length > 3 ? '…' : ''})` : '';
    const with$ = others ? ` avec ${plural(others, 'autre projet prêt', 'autres projets prêts')}` : '';
    if (row.state === 'skip') return 'Écarté : « Écrire » ne l\'écrit pas.';
    if (row.anomalies > 0 && row.later) return 'Mis de côté (⏱) : « Écrire » ne l\'écrit pas.';
    // 07/12/2026 (Antoine : « ça laisse "rien à écrire" » sans dire pourquoi) : la barre nomme chaque case qui reste à trancher ; un clic ouvre sa fenêtre (« Prochaine » ne sert pas ici : la ligne est seule).
    if (row.anomalies > 0) {
      const buttons = L.unsettled(row).map(item => (item.id
        ? `<button type="button" class="ih-todo-btn" data-ih-todo="${esc(item.id)}" title="Ouvre cette case : ${esc(item.label)}">${esc(item.label)}</button>`
        : `<button type="button" class="ih-todo-btn" data-ih-ra-toggle="${esc(row.key)}" title="Ouvre les lignes de Grist de ce projet">${esc(item.label)}</button>`)).join(' ');
      return `<b class="ih-todo-lead">À trancher :</b> ${buttons}${others ? ` · « Écrire » écrit ${plural(others, 'autre projet prêt', 'autres projets prêts')}` : ''}`;
    }
    if (!ready) return others ? `Rien à écrire pour ce dossier : « Écrire » écrit ${plural(others, 'autre projet prêt', 'autres projets prêts')}${esc(namesOf)}.` : 'À jour : rien à écrire pour ce dossier.';
    const what = row.writes && row.writes.length ? ` (${row.writes.slice(0, 3).join(', ')}${row.writes.length > 3 ? '…' : ''})` : '';
    return `Prêt : « Écrire » l'écrit${what}${with$}.`;
  }
  // La note au repos (HTML) : dans la ligne prêtée, elle porte les boutons « À trancher », que le message d'un geste ne doit pas faire disparaître.
  const restNote = () => (state.embed ? embedNote() : esc(footNote()));
  // Annuler / rétablir à la souris, à côté de « Prochaine » (même ligne) ; Ctrl+Z et Ctrl+Y font la même chose au clavier.
  function historyButtonsHtml() {
    const past = state.hist.past, future = state.hist.future;
    const undoTitle = past.length ? `Annuler : ${past[past.length - 1].label} (Ctrl+Z)` : 'Rien à annuler (Ctrl+Z)';
    const redoTitle = future.length ? `Rétablir : ${future[future.length - 1].label} (Ctrl+Y)` : 'Rien à rétablir (Ctrl+Y)';
    return `<span class="ih-hist"><button type="button" class="ih-hbtn" id="ih-hist-undo" title="${esc(undoTitle)}" aria-label="Annuler la dernière correction"${past.length ? '' : ' disabled'}>↶</button><button type="button" class="ih-hbtn" id="ih-hist-redo" title="${esc(redoTitle)}" aria-label="Rétablir la correction annulée"${future.length ? '' : ' disabled'}>↷</button></span>`;
  }

  // Financeurs de l'export absents de la table Grands programmes (01/12/2026, Antoine : « le truc en orange, c'est forcément dans les projets à régler ? pas dans ceux qui seront écrits ? ») :
  // ce n'est PAS un écart de case (donc pas orange, jamais « À régler »), c'est une information sur les projets ÉCRITS : on dit combien, et comment noter le bailleur.
  function bailleurGapHtml(plan) {
    const gaps = (plan.bailleursManquants || []).filter(g => g.name);
    if (!gaps.length) return '';
    const list = gaps.map(g => `« ${esc(g.name)} » (${plural(g.lignes, 'ligne OPE', 'lignes OPE')}, ${plural(g.projets, 'projet écrit', 'projets écrits')})`).join(', ');
    return `<br><b class="ih-info-inline">ⓘ Bailleur non noté pour ${gaps.length > 1 ? 'ces financeurs' : 'ce financeur'} (l'écriture n'est pas bloquée) :</b> ${list} ${gaps.length > 1 ? 'ne sont pas' : 'n\'est pas'} dans la table Grands programmes. Les projets sont écrits quand même, sans ${gaps.length > 1 ? 'eux' : 'lui'} comme bailleur. Pour ${gaps.length > 1 ? 'les noter' : 'le noter'} : cherche ${gaps.map(g => `« ${esc(g.name)} »`).join(' ou ')} dans le tableau, ouvre sa ligne OPE (case « Structure ») et choisis « Ajouter » ou « Rattacher à… ».`;
  }
  const RECAP_UI = () => global.ImportRecapUI || null;
  function actionsHtml() {
    // Point 17 (07/12/2026) : le nombre d'une tuile (et celui de la version texte) est le nombre de lignes de son tableau, pas le compteur du plan.
    const t = state.table, plan = t.plan, c = Object.assign({}, plan.counts, RECAP_UI() ? RECAP_UI().totals() : {});
    const recap = `<b>Prêt à écrire : ${plural(t.toWrite != null ? t.toWrite : t.ready, 'projet', 'projets')}</b>, soit ${plural(plan.actionCount, 'action', 'actions')} dans Grist.<br>${plural(c.projetsCrees, 'projet créé', 'projets créés')}, ${plural(c.projetsLies, 'projet complété', 'projets complétés')}, ${plural(c.opesCreees, 'ligne OPE créée', 'lignes OPE créées')}, ${plural(c.opesCompletees, 'ligne OPE complétée', 'lignes OPE complétées')}${c.montantsEcrits ? `, ${plural(c.montantsEcrits, 'ligne OPE avec ses montants', 'lignes OPE avec leurs montants')}` : ''}${c.libellesEcrits ? `, ${plural(c.libellesEcrits, 'ligne OPE avec son libellé et sa ligne budgétaire', 'lignes OPE avec leur libellé et leur ligne budgétaire')}` : ''}${c.reversesEcrits ? `, ${plural(c.reversesEcrits, 'ligne OPE avec son partenaire de reversement (« Reversé à »)', 'lignes OPE avec leur partenaire de reversement (« Reversé à »)')}` : ''}${c.bailleursEcrits ? `, ${plural(c.bailleursEcrits, 'ligne OPE avec son bailleur', 'lignes OPE avec leur bailleur')}` : ''}${c.rattaches ? `, ${plural(c.rattaches, 'ligne de Grist rattachée à son projet (Projet parent)', 'lignes de Grist rattachées à leur projet (Projet parent)')}` : ''}${c.typesQualifies ? `, ${plural(c.typesQualifies, 'type de ligne écrit (réattribution ou prolongation)', 'types de ligne écrits (réattribution ou prolongation)')}` : ''}${c.instancesRattachees ? `, ${plural(c.instancesRattachees, 'projet avec son instance rattachée', 'projets avec leur instance rattachée')}` : ''}${c.seancesCreees ? `, ${plural(c.seancesCreees, 'séance d\'instance créée', 'séances d\'instance créées')}${c.instancesCreees ? ` (dont ${plural(c.instancesCreees, 'instance créée', 'instances créées')})` : ''}` : ''}${c.textesEcrits ? `, ${plural(c.textesEcrits, 'projet avec sa description ou son commentaire UB Invest', 'projets avec leur description ou leur commentaire UB Invest')}` : ''}${c.programmesRenommes ? `, ${plural(c.programmesRenommes, 'programme renommé comme UB Invest', 'programmes renommés comme UB Invest')} (${(t.renames || []).map(r => `« ${esc(r.from)} » → « ${esc(r.to)} »`).join(', ')})` : ''}.${plan.neededChoices && plan.neededChoices.length ? `<br>${plan.neededChoices.length > 1 ? 'Ces statuts sont' : 'Ce statut est'} ajouté${plan.neededChoices.length > 1 ? 's' : ''} à la liste de choix du statut du projet (Grist ne l'a pas encore) : ${plan.neededChoices.map(v => `« ${esc(v)} »`).join(', ')}.` : ''}${bailleurGapHtml(plan)}${t.todo ? `<br><b class="is-bad">${plural(t.todo, 'projet reste à régler', 'projets restent à régler')} : ${t.todo > 1 ? 'ils ne sont pas écrits' : 'il n\'est pas écrit'}</b>. ${t.todo > 1 ? 'Ils restent' : 'Il reste'} dans le tableau (envoi ouvert), pour une prochaine écriture.` : ''}${t.later ? `<br><b class="is-later">${plural(t.later, 'projet « plus tard » n\'est', 'projets « plus tard » ne sont')} pas écrit${t.later > 1 ? 's' : ''}</b> : mis de côté, ${t.later > 1 ? 'ils restent' : 'il reste'} dans la catégorie « Plus tard ».` : ''} Rien n'est écrit avant ton clic.`;
    // 04/12/2026 (Antoine : « cette pop-up reste illisible » : un gros paragraphe d'énumérations) : la fenêtre montre l'essentiel d'un coup d'œil, des chiffres en tuiles (seulement ceux qui ne sont pas à zéro) et au plus
    // quelques lignes courtes sur ce qui n'est PAS écrit ; l'ancien récapitulatif, mot pour mot, est dans « Voir le détail » (replié).
    // 07/12/2026 (Antoine : « au clic sur une carte… un tableau récap clair ») : chaque tuile ouvre le tableau de ce qu'elle compte (ImportRecapUI), sous les tuiles.
    const tile = (key, n, one, many, warn, hint) => (n ? `<${RECAP_UI() ? 'button type="button"' : 'div'} class="ih-kpi${warn ? ' is-warn' : ''}${RECAP_UI() && RECAP_UI().isOn(key) ? ' is-on' : ''}"${hint ? ` title="${esc(hint)}"` : ''}${RECAP_UI() ? RECAP_UI().tileAttrs(key) : ''}><b>${n}</b> <span>${n > 1 ? many : one}</span></${RECAP_UI() ? 'button' : 'div'}>` : '');
    const tiles = tile('projetsCrees', c.projetsCrees, 'projet créé', 'projets créés') + tile('projetsLies', c.projetsLies, 'projet complété', 'projets complétés') + tile('opesCreees', c.opesCreees, 'ligne OPE créée', 'lignes OPE créées') + tile('opesCompletees', c.opesCompletees, 'ligne OPE complétée', 'lignes OPE complétées')
      + tile('montantsEcrits', c.montantsEcrits, 'ligne OPE avec ses montants', 'lignes OPE avec leurs montants') + tile('libellesEcrits', c.libellesEcrits, 'ligne OPE avec son libellé', 'lignes OPE avec leur libellé', false, 'Le libellé de l\'opération et la ligne budgétaire d\'UB Invest, posés sur la ligne OPE (annulable avec le lot)') + tile('bailleursEcrits', c.bailleursEcrits, 'ligne OPE avec son bailleur', 'lignes OPE avec leur bailleur') + tile('reversesEcrits', c.reversesEcrits, 'ligne OPE avec « Reversé à »', 'lignes OPE avec « Reversé à »')
      + tile('partsEcrites', c.partsEcrites, 'projet avec son budget « sans masse »', 'projets avec leur budget « sans masse »', false, 'La part de chaque projet dans ses OPE, année par année, d\'après UB Invest, posée « sans masse » dans la fiche projet (annulable avec le lot)')
      + tile('rattaches', c.rattaches, 'ligne rattachée à son projet', 'lignes rattachées à leur projet') + tile('typesQualifies', c.typesQualifies, 'type de ligne écrit', 'types de ligne écrits')
      + tile('instancesRattachees', c.instancesRattachees, 'instance rattachée', 'instances rattachées') + tile('seancesCreees', c.seancesCreees, 'séance d\'instance créée', 'séances d\'instance créées') + tile('decisionsCreees', c.decisionsCreees, 'décision d\'instance créée', 'décisions d\'instance créées', false, 'Le n° de décision d\'UB Invest n\'était pas dans la table des décisions d\'instances : il y est ajouté sous la séance du même jour (annulable avec le lot)') + tile('decisionsRattachees', c.decisionsRattachees, 'projet relié à sa décision', 'projets reliés à leur décision') + tile('textesEcrits', c.textesEcrits, 'projet avec ses textes UB Invest', 'projets avec leurs textes UB Invest')
      + tile('opesRetirees', c.opesRetirees, 'ligne OPE retirée d\'un autre projet', 'lignes OPE retirées d\'un autre projet', true, 'Déplacées : retirées du projet de Grist où elles étaient rangées (valeur d\'avant gardée, annulable avec le lot)')
      + tile('grandsCrees', c.grandsCrees, 'grand programme ajouté', 'grands programmes ajoutés', false, 'Financeur d\'UB Invest ajouté à la table Grands programmes pour noter le bailleur des lignes OPE (annulable avec le lot)')
      + tile('correspondances', c.correspondances, 'correspondance retenue', 'correspondances retenues', false, 'Le nom qu\'UB Invest donne à un programme, une structure, une instance ou un financeur est noté dans la colonne « Noms UB Invest » de Grist : reconnu aux imports suivants (annulable avec le lot)')
      + tile('programmesRenommes', c.programmesRenommes, 'programme renommé', 'programmes renommés', true, (t.renames || []).map(r => `« ${r.from} » → « ${r.to} »`).join(', ') + ' (détail ci-dessous)');
    const gaps = (plan.bailleursManquants || []).filter(g => g.name).length, statuts = plan.neededChoices ? plan.neededChoices.length : 0;
    const lines = [
      t.todo ? `<li class="is-bad"><b>${plural(t.todo, 'projet à régler', 'projets à régler')}</b> : ${t.todo > 1 ? 'non écrits' : 'non écrit'}, ${t.todo > 1 ? 'ils restent' : 'il reste'} dans le tableau</li>` : '',
      t.later ? `<li class="is-later"><b>${plural(t.later, 'projet « plus tard »', 'projets « plus tard »')}</b> : ${t.later > 1 ? 'non écrits' : 'non écrit'}, mis de côté</li>` : '',
      gaps ? `<li class="ih-info-inline">ⓘ ${gaps > 1 ? `${gaps} financeurs absents` : '1 financeur absent'} de Grands programmes : bailleur non noté</li>` : '',
      statuts ? `<li>+ ${statuts > 1 ? `${statuts} statuts ajoutés` : '1 statut ajouté'} à la liste de choix du statut du projet</li>` : ''
    ].filter(Boolean).join('');
    const blocked = !plan.actionCount; // les projets à régler ne bloquent plus : ils ne sont simplement pas écrits (écriture partielle)
    const note = state.flash ? esc(state.flash) : restNote();
    const toWrite = t.toWrite != null ? t.toWrite : t.ready;
    const label = toWrite ? `Écrire ${plural(toWrite, 'projet', 'projets')}…` : plan.actionCount ? 'Écrire…' : 'Rien à écrire';
    return `<div class="ih-actions-bar"><div class="ih-left">${tallyHtml()}<button type="button" class="btn btn-secondary" id="ih-next"${t.left ? ' title="Aller au prochain projet à régler"' : ' disabled title="Plus aucun projet à régler"'}>Prochaine ↓</button>${historyButtonsHtml()}</div>
      <div class="ih-right"><span class="ih-note${state.flash ? ' is-flash' : state.embed ? '' : ' visually-hidden'}"${state.flash ? ` title="${esc(state.flash)}"` : ''}>${note}</span>${lastWriteHtml()}<button type="button" class="btn btn-primary" id="ih-write-open"${blocked || state.writing ? ' disabled' : ''} title="${esc(blocked ? (t.todo ? `Rien n'est prêt à être écrit : ${plural(t.todo, 'projet reste', 'projets restent')} à régler.` : 'Tout est déjà à jour dans Grist.') : (t.todo ? `Écrit les ${toWrite} projets prêts ; ${plural(t.todo, 'projet à régler n\'est', 'projets à régler ne sont')} pas écrit${t.todo > 1 ? 's' : ''}.` : 'Ouvre le récapitulatif avant d\'écrire.'))}">${label}</button></div></div>
      <div class="ih-modal-back" id="ih-write-modal"${state.confirmWrite && !blocked ? '' : ' hidden'}><div class="ih-modal ih-wm" role="dialog" aria-modal="true" aria-label="Écrire dans Grist"><h3>Écrire dans Grist</h3>
        <p class="ih-wm-head"><b>${plural(toWrite, 'projet prêt', 'projets prêts')}</b> · ${plural(plan.actionCount, 'action', 'actions')} dans Grist</p>
        ${tiles ? `<div class="ih-kpis ih-wm-kpis">${tiles}</div>` : ''}${lines ? `<ul class="ih-wm-lines">${lines}</ul>` : ''}
        <details class="ih-wm-detail" data-ih-box="write-detail"${state.openBoxes.has('write-detail') ? ' open' : ''}><summary>Voir le détail${RECAP_UI() ? ' : ce qui est ajouté / modifié, projet par projet' : ''}</summary>${RECAP_UI() ? RECAP_UI().detailHtml() : ''}${RECAP_UI() ? `<details class="ih-rc-text" data-ih-box="write-text"${state.openBoxes.has('write-text') ? ' open' : ''}><summary>Version texte</summary><p class="ih-note">${recap}</p></details>` : `<p class="ih-note">${recap}</p>`}</details>
        <p class="ih-muted">Rien n'est écrit avant ton clic. Le journal permet d'annuler le lot.</p>
        <label class="ih-ack"><input type="checkbox" id="ih-ack"${state.ack ? ' checked' : ''}${offAttrs(blocked ? 'Rien à écrire' : '')}> J'ai relu le tableau</label>
        <div class="ih-modal-acts"><button type="button" class="btn btn-secondary" data-ih-write-cancel>Retour</button><button type="button" class="btn btn-primary" id="ih-write"${offAttrs(state.writing ? 'Écriture en cours' : blocked ? 'Rien à écrire' : state.ack ? '' : ACK_FIRST)}>Écrire ${plural(plan.actionCount, 'action', 'actions')} dans Grist</button></div></div></div>`;
  }

  // ----------------------------------------------------------------------------------------------------------
  // Envois reçus (script UB Invest ou fichier) : un envoi n'écrit rien tant qu'il n'est pas validé ; « Écrire » valide ceux du tableau.
  // ----------------------------------------------------------------------------------------------------------

  const whenFr = seconds => (seconds ? new Date(seconds * 1000).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', ' à') : '—');
  const LOT_TAG = { 'A valider': ['is-maybe', 'À valider'], Valide: ['is-ok', 'Validé'], Refuse: ['is-bad', 'Refusé'], Annule: ['is-bad', 'Annulé'], Remplace: ['is-skip', 'Remplacé'] };

  function diffText(card) {
    const d = card.diff;
    if (!d) return '';
    if (d.first) return `première réception : ${plural(d.added, 'ligne', 'lignes')}`;
    const parts = [];
    if (d.added) parts.push(`<b class="ih-plus">+${d.added}</b> ${d.added > 1 ? 'nouvelles' : 'nouvelle'}`);
    if (d.changed) parts.push(`<b>${d.changed}</b> ${d.changed > 1 ? 'modifiées' : 'modifiée'}`);
    if (d.gone) parts.push(`<b class="ih-minus">${d.gone}</b> ${d.gone > 1 ? 'disparues' : 'disparue'} (gardées, à vérifier)`);
    parts.push(parts.length ? `${d.same} ${d.same > 1 ? 'inchangées' : 'inchangée'}` : 'identique à l\'envoi validé');
    return parts.join(' · ');
  }

  function envoisHtml() {
    const cards = K.lotCards(state.rows, state.lots);
    state.cards = cards;
    if (!cards.length) return '';
    const review = cards.filter(card => card.status === 'A valider' && !card.excluded).length;
    const aside = cards.filter(card => card.status === 'A valider' && card.excluded).length;   // incomplet ou doublé : le widget l'a mis de côté, « Refuser » le règle
    const items = cards.map(card => {
      const [cls, label] = LOT_TAG[card.status] || ['is-skip', card.status];
      const photo = card.photo ? [card.photo.added && plural(card.photo.added, 'projet ajouté', 'projets ajoutés'), card.photo.changed && plural(card.photo.changed, 'projet modifié', 'projets modifiés'), card.photo.gone && plural(card.photo.gone, 'ligne disparue', 'lignes disparues')].filter(Boolean).join(', ') : '';
      const source = card.source === 'Fichier' ? `fichier ${esc(card.file || '')}` : 'script';
      const action = card.status === 'A valider' ? `<button type="button" class="btn btn-secondary" data-ih-refuse="${esc(card.lot)}">Refuser</button>`
        : card.status === 'Refuse' ? `<button type="button" class="btn btn-secondary" data-ih-restore="${esc(card.lot)}">Rétablir</button>` : '';
      return `<li><div class="ih-lot-head"><span class="ih-mono">${esc(whenFr(card.time))}</span> <span class="ih-tag ${cls}">${label}</span>${action}</div>
        <div class="ih-muted">${source} · ${plural(card.count, 'ligne', 'lignes')}${diffText(card) ? ' · ' + diffText(card) : ''}${photo ? ' · ' + photo : ''}</div>
        ${card.excluded ? `<div class="ih-warn-inline">${esc(card.excluded)}</div>` : ''}${card.note && !card.excluded ? `<div class="ih-muted">${esc(card.note)}</div>` : ''}</li>`;
    }).join('');
    return boxHtml('envois', 'Envois reçus', aside ? `<span class="ih-warn-inline">${plural(aside, 'envoi mis de côté', 'envois mis de côté')}</span>` : review ? `<span class="ih-warn-inline">${plural(review, 'envoi à relire', 'envois à relire')}</span>` : plural(cards.length, 'envoi', 'envois'),
      `<ul class="ih-lots">${items}</ul>${K.queueSummary(state.rows, state.lots).lots ? '<p><button type="button" class="btn btn-secondary" data-ih-clear-from-drawer>Vider la file d\'attente</button></p>' : ''}<p class="ih-muted">Un envoi n'écrit rien dans Grist tant que tu ne l'as pas validé : relis le tableau et les montants ci-dessous, puis « Écrire ». Un envoi refusé ne compte plus.</p>`, review > 0);
  }

  // Valeur d'un montant ou d'une date pour la relecture (jamais de nombre brut, dates en jj/mm/aaaa).
  function formatAmount(type, value) {
    if (value == null || value === '') return '—';
    if (type === 'Date') return dateFr(new Date(value * 1000).toISOString().slice(0, 10));
    if (type === 'Numeric') return money(value) + ' €';
    return String(value);
  }

  const AMOUNT_MAIN = new Set(['Montant_attribue', 'Consomme_AE', L.CP_COLUMN, 'Disponible_AE', 'Disponible_CP', 'Date_ouverture_OPE', 'Date_fin_OPE']);
  function montantsHtml() {
    const t = state.table, changes = K.amountChanges(t.plan);
    const names = new Map(t.rows.map(row => [row.key, row.entry.name]));
    const conflicts = state.entries.flatMap(entry => entry.opes.filter(ope => ope.amounts && ope.amounts.conflict).map(ope => ({ ope: ope.ope, project: entry.name })));
    if (!changes.length && !conflicts.length) return '';
    const MAX = 150;
    const rows = changes.slice(0, MAX).map(item => {
      // Les cinq montants qui comptent s'affichent toujours ; le reste (attribué par année, dates, financeur, ligne budgétaire) seulement quand une valeur
      // déjà présente change : à la première écriture, il serait du bruit (une ligne par champ), il est résumé en une mention.
      const shownChanges = item.changes.filter(change => AMOUNT_MAIN.has(change.id) || (item.kind !== 'add' && change.before != null && change.before !== ''));
      const hidden = item.changes.length - shownChanges.length;
      const parts = shownChanges.map(change => `<span class="ih-chg"><b>${esc(change.label)}</b> ${item.kind === 'add' || change.before == null || change.before === '' ? '' : esc(formatAmount(change.type, change.before)) + ' → '}${esc(formatAmount(change.type, change.after))}</span>`)
        .concat(hidden ? [`<span class="ih-muted">+ ${plural(hidden, 'autre champ', 'autres champs')}</span>`] : []);
      return `<tr><td class="ih-mono">${esc(item.ope)}${item.kind === 'add' ? ' <span class="ih-tag is-ok">nouvelle ligne</span>' : ''}</td><td>${esc(names.get(item.entry) || '')}</td><td class="ih-chgs">${parts.join(' ')}</td></tr>`;
    }).join('');
    const warn = conflicts.length ? `<p class="ih-warn"><strong>⚠</strong> ${plural(conflicts.length, 'N° OPE donne', 'N° OPE donnent')} un consommé différent d'une ligne d'UB Invest à l'autre (la version la plus récente est retenue) : ${conflicts.slice(0, 6).map(c => `<span class="ih-mono">${esc(c.ope)}</span>`).join(', ')}${conflicts.length > 6 ? ', …' : ''}.</p>` : '';
    const table = changes.length ? `<div class="ih-money"><table class="ih-table"><thead><tr><th>N° OPE</th><th>${L.NAME_LABEL}</th><th>Ce qui change dans Lignes_OPE</th></tr></thead><tbody>${rows}</tbody></table></div>${changes.length > MAX ? `<p class="ih-muted">… et ${changes.length - MAX} autres.</p>` : ''}` : '<p class="ih-muted">Aucun montant ne change.</p>';
    const review = (state.cards || []).some(card => card.status === 'A valider' && !card.excluded);
    return boxHtml('montants', 'Montants à écrire dans Lignes_OPE', changes.length ? plural(changes.length, 'ligne OPE', 'lignes OPE') : 'aucun changement', warn + table
      + '<p class="ih-muted">L\'attribué s\'additionne d\'une ligne de financement à l\'autre ; le consommé et le disponible valent pour tout le N° OPE (une seule fois). Colonnes simples créées par l\'outil, défaites avec le lot.</p>', review && changes.length > 0);
  }

  function formHtml() {
    const f = state.form, table = L.SOURCE_TABLE;
    let summary, body;
    if (!f) {
      summary = 'état illisible';
      body = `<p class="ih-warn"><strong>⚠</strong> L'état du formulaire n'a pas pu être lu : ${esc(state.formError)}. Rien n'est créé tant qu'on ne sait pas s'il existe déjà.</p><p><button type="button" class="btn btn-secondary" id="ih-form-reload">Relire</button></p>`;
    } else if (!f.exists) {
      summary = 'à créer';
      body = `<p>Le script UB Invest envoie ses lignes par un formulaire Grist, qui ne sait qu'<strong>ajouter</strong> des lignes à ${table}. L'outil le crée <strong>sans le publier</strong> : tu décides ensuite.</p>
        <p><button type="button" class="btn btn-primary" id="ih-form-create"${offAttrs(state.formBusy ? 'Écriture en cours' : '')}>Créer le formulaire</button></p>`;
    } else if (!f.published) {
      summary = 'créé, pas publié';
      body = `<p>Formulaire créé sur la page « ${esc(f.pageName)} » de Grist : <strong>pas publié</strong>, le script ne peut pas encore envoyer.</p>
        <label class="ih-ack"><input type="checkbox" id="ih-form-accept"${state.formAccept ? ' checked' : ''}> Je comprends que le lien du formulaire permet à quiconque l'a d'ajouter des lignes à ${table} (rien d'autre : ni lire, ni modifier), et qu'aucun envoi ne compte avant ma validation.</label>
        <p><button type="button" class="btn btn-primary" id="ih-form-publish"${offAttrs(state.formBusy ? 'Écriture en cours' : state.formAccept ? '' : FORM_FIRST)}>Publier le formulaire</button></p>`;
    } else {
      summary = 'publié';
      body = `<p><span class="ih-tag is-ok">Publié</span> Le script peut envoyer. Il reste une seule chose à faire à la main, car seul Grist connaît le lien :</p>
        <ol class="ih-steps"><li>Dans Grist, ouvre la page « ${esc(f.pageName)} », puis <strong>Partager</strong> → <strong>Copier le lien</strong> du formulaire.</li>
        <li>Colle-le seul sur une ligne dans <span class="ih-mono">C:\\Users\\&lt;toi&gt;\\.secrets\\innovations\\grist.txt</span> (jamais dans un message ni dans le code).</li>
        <li>Teste : <span class="ih-mono">py src\\envoyer_grist.py --essai</span>, puis <span class="ih-mono">--envoyer</span>.</li></ol>
        <p><button type="button" class="btn btn-secondary" id="ih-form-unpublish"${offAttrs(state.formBusy ? 'Écriture en cours' : '')}>Dépublier le formulaire</button></p><p class="ih-muted">Dépublié, le lien cesse de fonctionner ; rien ne se perd.</p>`;
    }
    const sync = f && f.exists && state.formSync;
    if (sync && (sync.skipped.length || sync.error)) {
      body += `<p class="ih-warn"><strong>⚠</strong> ${sync.error ? esc(sync.error) : `${esc(sync.reason || 'mise en page illisible')} : le champ ${sync.skipped.map(esc).join(', ')} n'a pas pu être ajouté au formulaire`}. Le script le signalera « non envoyée » ; rien d'autre n'est touché. Dans Grist, ajoute-le à la main au formulaire (page « ${esc(f.pageName)} »).</p>`;
    }
    return boxHtml('formulaire', 'Formulaire du script', summary, body, false);
  }

  async function formAction(run, message, what) {
    if (state.formBusy) return;
    state.formBusy = true; render();
    try { state.form = await run(); state.result = { kind: 'info', message: typeof message === 'function' ? message(state.form) : message }; }
    catch (err) { state.result = { kind: 'error', message: 'Formulaire du script : ' + CoreUtils.failureReason(err, { what, table: '_grist_Views_section' }) }; }
    state.formBusy = false; state.formAccept = false;
    await readForm(); render();
  }
  const createForm = () => formAction(() => F.create(metaIo(), L.SOURCE_TABLE),
    form => `Formulaire créé (pas publié) sur la page « ${form.pageName} » de Grist${form.renamed === false ? ' : Grist n\'a pas laissé renommer la page' : ''}.`, 'création du formulaire');
  const publishForm = () => { if (state.formAccept && state.form) formAction(() => F.publish(metaIo(), state.form), 'Formulaire publié. Copie son lien dans Grist (Partager) pour le script : voir les étapes dans « Formulaire du script ».', 'publication du formulaire'); };
  const unpublishForm = () => formAction(() => F.unpublish(metaIo(), state.form), 'Formulaire dépublié : son lien ne fonctionne plus.', 'dépublication du formulaire');

  // ----------------------------------------------------------------------------------------------------------
  // Détail des dépenses (export FD02, une fois par mois) : fichier Excel lu ici, comparé à Depenses_OPE, relu, puis écrit avec le journal.
  // ----------------------------------------------------------------------------------------------------------

  let detailInput = null;
  function ensureDetailInput() {
    if (detailInput && detailInput.isConnected) return detailInput;
    const host = $('view-import-historique') || document.body;
    detailInput = document.createElement('input');
    detailInput.type = 'file'; detailInput.id = 'ih-file-fd02'; detailInput.hidden = true;
    detailInput.accept = '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    detailInput.addEventListener('change', () => { const file = detailInput.files && detailInput.files[0]; if (file) readDetailFile(file); detailInput.value = ''; });
    host.appendChild(detailInput);
    return detailInput;
  }

  // Fichier lu : seul un fichier qui n'est pas un FD02 (colonnes obligatoires absentes, aucune ligne de données) est refusé. Une cellule illisible, une ligne de totaux, une ligne vide
  // ne refusent JAMAIS le fichier (Antoine, 08/12/2026) : le reste est chargé, la ligne fautive est rendue « À régler » (Corriger / Ignorer).
  async function readDetailFile(file) {
    state.fd = { phase: 'reading', name: file.name }; state.fdAck = false; state.result = null; render();
    try {
      const book = await global.XlsxReader.read(await file.arrayBuffer());
      const parsed = D.readFd02(book.rows, global.XlsxReader.excelDateToUnix);
      if (parsed.missing.length || (!parsed.records.length && !parsed.pending.length)) { state.fd = { phase: 'error', name: file.name, parsed }; render(); return; }
      // Lecture fraîche : Depenses_OPE a pu changer (import précédent, autre onglet).
      CoreGrist.invalidateTable(L.DETAIL_TABLE);
      const existingRows = (await readTable(L.DETAIL_TABLE)) || [];
      const opeKeys = new Set(state.ctx ? state.ctx.ligneIdsByKey.keys() : []);
      state.fd = refreshDetail({ phase: 'ready', name: file.name, sheet: book.sheetName, parsed, fixes: new Map(), comments: new Map(), masses: new Map(), existingRows, existing: existingRows.length, opeKeys, fixError: null });
    } catch (err) { state.fd = { phase: 'error', name: file.name, message: err.message || String(err) }; }
    render();
  }

  // Recalcule ce qui dépend des choix de la personne (lignes corrigées / ignorées) : lignes à charger, plan d'écriture, contrôle des totaux du fichier.
  function refreshDetail(f) {
    f.settled = D.settle(f.parsed, f.fixes);
    f.plan = D.planDetail({ records: f.settled.records, existing: f.existingRows, opeKeys: f.opeKeys, held: f.settled.held, comments: f.comments, masses: f.masses, natureColumn: f.parsed.natureColumn });
    f.control = D.control(f.parsed.totals, f.settled.records);
    return f;
  }
  const fdLineTitle = item => [item.ope, item.object].filter(Boolean).join(' · ');
  const fdCellId = (line, id) => `${line}|${id}`;

  // ---- Relecture des lignes de dépenses (08/12/2026, Antoine : N° OPE cliquable, projets associés, programme, montants, commentaire par ligne) ----
  // Une ligne = une ligne de dépenses : N° OPE (ouvre sa ligne OPE), projets associés (ouvrent le projet), programme, objet (+ N° EJ), trois montants. Sous la ligne, une ligne de détail
  // seulement quand elle a quelque chose à dire : son commentaire (ou son éditeur), la clé qu'elle partage avec une autre ligne du fichier.
  let fdInfoCtx = null, fdInfoProjects = null;
  function fdOpeInfo(code) {
    const ctx = state.ctx;
    if (!ctx) return { ligneId: 0, projects: [], programmes: [] };
    if (fdInfoCtx !== ctx) { fdInfoCtx = ctx; fdInfoProjects = new Map(ctx.projects.map(item => [item.id, item])); }
    const ids = ctx.ligneIdsByKey.get(L.opeKey(code)) || [];
    const projectIds = Array.from(new Set(ids.flatMap(id => ctx.projectsByLigne.get(id) || [])));
    const projects = projectIds.map(id => ({ id, name: CoreUtils.projectName(ctx.projectById.get(id), `Projet #${id}`), programme: (fdInfoProjects.get(id) || {}).programme || '' }));
    return { ligneId: ids[0] || 0, projects, programmes: Array.from(new Set(projects.map(item => item.programme).filter(Boolean))) };
  }
  const FD_AMOUNT_IDS = new Set(D.AMOUNT_VIEW.map(item => item[0]));
  const fdLines = list => (list.length === 1 ? `ligne ${list[0]}` : `lignes ${list.slice(0, -1).join(', ')} et ${list[list.length - 1]}`);

  // Une ligne de Grist, au même format qu'une ligne de la relecture (tableau « Lignes déjà dans Depenses_OPE »).
  function fdGristItem(row) {
    return { key: 'id:' + row.id, line: 0, ope: String(row.Code_operation == null ? '' : row.Code_operation).trim(), object: String(row.Libelle_objet || row.Num_EJ || '').trim(), ej: String(row.Num_EJ || '').trim(),
      values: Object.fromEntries(D.AMOUNT_VIEW.map(([id]) => [id, row[id] == null || row[id] === '' ? null : Number(row[id])])), shared: false, twins: [], existingId: Number(row.id), comment: String(row[D.COMMENT_COLUMN] || '').trim(), kind: 'grist', diffs: [], nature: String(row.Nature_depense || '').trim(), masse: D.masseOfRecord(row, null) };
  }
  // Le commentaire d'une ligne : celui de Grist, sinon celui tapé pour une ligne pas encore écrite (`f.comments`, écrit avec la ligne).
  const fdCommentOf = (item, f) => (item.existingId ? item.comment : ((f && f.comments && f.comments.get(item.key)) || ''));

  // ---- Grande masse (08/12/2026, Antoine : « la colonne Nature Dépenses du Excel : FCT fonctionnement, PRS personnel, INV investissement ») ----
  // La masse se LIT dans la nature (rien n'est réécrit : une ligne déjà importée est classée sans réimport). Une nature inconnue n'est jamais classée au hasard ni perdue : la ligne reste telle
  // quelle, sa case « Masse » est orange (« À régler ») et la personne choisit la masse de cette nature (une ligne par nature, pas par ligne de dépenses).
  const fdMasseGaps = f => (f ? f.plan.masseGaps : D.masseGaps({ records: [], existing: state.detail, masses: new Map(), blank: true }));
  function fdMasseCell(item, f) {
    if (item.masse) return `<td class="ih-fd-ms">${esc(D.masseLabel(item.masse))}</td>`;
    if (f && f.parsed && f.parsed.natureColumn === false) return '<td class="ih-fd-ms"><span class="ih-faint">—</span></td>';
    return `<td class="ih-fd-ms"><span class="ih-tag is-maybe" title="${esc(item.nature ? `Nature « ${item.nature} » non reconnue` : 'Nature vide')}">À régler</span></td>`;
  }
  function fdMasseGapsHtml(gaps) {
    if (!gaps.length) return '';
    const lines = gaps.reduce((sum, gap) => sum + gap.lines, 0), error = state.fdMasseError;
    const rows = gaps.map(gap => {
      const bad = error && error.key === gap.key ? `<span class="ih-warn-inline ih-fd-bad">${esc(error.message)}</span>` : '';
      const buttons = (global.DashboardLogic ? global.DashboardLogic.MASSES : []).map(id => `<button type="button" class="btn btn-secondary ih-fd-btn" data-fd-masse="${esc(gap.key)}" data-fd-masse-to="${id}" aria-label="Masse ${esc(D.masseLabel(id))} pour la nature ${esc(gap.nature || 'vide')}">${esc(D.masseLabel(id))}</button>`).join(' ');
      return `<tr class="is-pending"><td><b>${gap.nature ? `« ${esc(gap.nature)} »` : 'vide'}</b></td><td class="ih-fd-num">${gap.lines}</td><td class="ih-fd-act">${buttons}${bad}</td></tr>`;
    }).join('');
    return `<div class="ih-fd-gaps"><p class="ih-warn"><strong>⚠</strong> ${plural(gaps.length, 'nature de dépenses non reconnue', 'natures de dépenses non reconnues')} : ${plural(lines, 'ligne reste', 'lignes restent')} sans masse <span class="ih-q" tabindex="0" role="img" aria-label="Quelles natures sont reconnues ?" title="Reconnues d'office dans la colonne « Nature Dépenses » : FCT (fonctionnement), INV (investissement), PRS (personnel), et M10 / M20 / M30. Pour une autre valeur, tu choisis la masse : la nature de la ligne ne change pas, la masse choisie est gardée à côté.">?</span></p><div class="ih-money ih-fd-pending"><table class="ih-table"><thead><tr><th>Nature Dépenses</th><th class="ih-fd-num">Lignes</th><th>Masse à retenir</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
  }
  // Ce que le Dashboard lit déjà des lignes de Grist, par masse (aucun fichier chargé).
  function fdMasseSummaryHtml() {
    const count = D.masseCounts(state.detail);
    if (!count.total || !global.DashboardLogic) return '';
    const parts = global.DashboardLogic.MASSES.map(id => `${esc(D.masseLabel(id))} <b>${count[id]}</b>`);
    return `<p class="ih-fd-masses"><span class="ih-muted">Masses lues dans « Nature Dépenses » :</span> ${parts.join(' · ')}${count.unset ? ` · <span class="ih-tag is-maybe">À régler</span> <b>${count.unset}</b>` : ''}</p>`;
  }
  async function fdChooseMasse(key, masse) {
    const f = state.fd && state.fd.phase === 'ready' ? state.fd : null;
    if (!global.DashboardLogic || !global.DashboardLogic.MASSES.includes(masse)) return;
    const gap = fdMasseGaps(f).find(item => item.key === key);
    if (!gap) return;
    state.fdMasseError = null;
    if (gap.ids.length) {   // lignes déjà dans Grist : enregistré tout de suite (comme un commentaire) ; celles du fichier pas encore écrites prennent la masse avec elles
      try {
        await CoreGrist.ensureColumns(L.DETAIL_TABLE, D.MASSE_COLUMNS);
        await CoreGrist.gristInstance.docApi.applyUserActions(gap.ids.map(id => ['UpdateRecord', L.DETAIL_TABLE, id, { [D.MASSE_COLUMN]: masse }]));
      } catch (err) {
        state.fdMasseError = { key, message: 'Non enregistré : ' + CoreUtils.failureReason(err, { what: 'écriture de la masse', table: L.DETAIL_TABLE }) };
        render(); return;
      }
      gap.ids.forEach(id => [fdDetailRow(id), f && f.existingRows.find(row => Number(row.id) === id)].forEach(row => { if (row) row[D.MASSE_COLUMN] = masse; }));
      CoreGrist.invalidateTable(L.DETAIL_TABLE);
    }
    if (f) { f.masses.set(key, masse); if (gap.added) state.fdAck = false; refreshDetail(f); }
    render();
  }

  function fdRowHtml(item, f, cols) {
    const info = fdOpeInfo(item.ope), open = state.fdProjects.has(item.key);
    const ope = item.ope ? refOpe(item.ope, info.ligneId, 'ih-mono') : '<span class="ih-faint">—</span>';
    let projects;
    if (!info.projects.length) projects = '<span class="ih-faint">—</span>';
    else if (info.projects.length === 1) projects = `<span class="ih-fd-clip is-wrap" title="${esc(info.projects[0].name)}">${refProject(esc(info.projects[0].name), info.projects[0].id, info.projects[0].name)}</span>`;
    else projects = `<button type="button" class="ih-linkbtn" data-fd-projects="${esc(item.key)}" aria-expanded="${open}">${info.projects.length} projets</button>${open ? `<span class="ih-fd-plist">${info.projects.map(proj => `<span class="ih-fd-clip" title="${esc(proj.name)}">${refProject(esc(proj.name), proj.id, proj.name)}</span>`).join('')}</span>` : ''}`;
    const programme = info.programmes.length ? info.programmes.map(name => `<span class="ih-fd-clip" title="${esc(name)}">${esc(name)}</span>`).join('') : '<span class="ih-faint">—</span>';
    const other = (item.diffs || []).filter(d => !FD_AMOUNT_IDS.has(d.id)).map(d => `<span class="ih-chg"><b>${esc(d.label)}</b> <s class="ih-fd-was">${esc(formatAmount(d.type, d.before))}</s> <span class="ih-fd-new">${esc(formatAmount(d.type, d.after))}</span></span>`).join('');
    const objet = `<span class="ih-fd-clip is-wrap" title="${esc(item.object)}">${esc(item.object || '—')}</span>${item.ej && item.ej !== item.object ? `<span class="ih-muted ih-mono">EJ ${esc(item.ej)}</span>` : ''}${other}`;
    const masse = fdMasseCell(item, f);
    const amounts = D.AMOUNT_VIEW.map(([id]) => {
      const now = item.values[id], diff = (item.diffs || []).find(d => d.id === id);
      return `<td class="ih-fd-num">${diff ? `<s class="ih-fd-was">${esc(formatAmount('Numeric', diff.before))}</s> <span class="ih-fd-new">${esc(formatAmount('Numeric', now))}</span>` : esc(formatAmount('Numeric', now))}</td>`;
    }).join('');
    const comment = fdCommentOf(item, f), editing = state.fdEdit === item.key;
    const act = `<td class="ih-fd-act"><button type="button" class="btn btn-secondary ih-fd-btn" data-fd-comment="${esc(item.key)}" aria-label="${comment ? 'Modifier' : 'Ajouter'} le commentaire de la ligne ${esc(item.ope)} ${esc(item.object)}">${comment ? 'Modifier' : 'Commenter'}</button></td>`;
    let detail = '';
    const same = item.shared ? `<span class="ih-fd-same"><span class="ih-tag is-maybe">Même clé</span> que la ${esc(fdLines(item.twins))} du fichier</span>${f && item.line ? ` <button type="button" class="btn btn-secondary ih-fd-btn" data-fd-ignore="${item.line}">Ignorer la ligne</button>` : ''}` : '';
    if (editing) {
      const err = state.fdCommentError && state.fdCommentError.key === item.key ? state.fdCommentError : null;
      detail = `<span class="ih-fd-edit"><input class="ih-in ih-fd-cin" id="ih-fd-cin" type="text" data-fd-cin="${esc(item.key)}" value="${esc(err ? err.raw : comment)}" placeholder="Commentaire sur cette ligne de dépenses" aria-label="Commentaire de la ligne ${esc(item.ope)} ${esc(item.object)}"> <button type="button" class="btn btn-primary ih-fd-btn" data-fd-save="${esc(item.key)}">${err ? 'Réessayer' : 'Enregistrer'}</button> <button type="button" class="btn btn-secondary ih-fd-btn" data-fd-cancel-comment>Annuler</button>${err ? `<span class="ih-warn-inline ih-fd-bad">${esc(err.message)}</span>` : ''}</span>`;
    } else if (comment) detail = `<span class="ih-fd-cmt"><b>Commentaire</b> ${esc(comment)}</span>`;
    const sub = detail || same ? `<tr class="ih-fd-sub"><td colspan="${cols}">${same}${same && detail ? ' ' : ''}${detail}</td></tr>` : '';
    return `<tr class="ih-fd-row${item.kind === 'mod' ? ' is-mod' : ''}${item.shared ? ' has-same' : ''}" data-fd-line="${item.line || ''}"><td class="ih-fd-ope">${ope}</td><td class="ih-fd-pj">${projects}</td><td class="ih-fd-pg">${programme}</td><td class="ih-fd-obj">${objet}</td>${masse}${amounts}${act}</tr>${sub}`;
  }
  function fdTableHtml(items, f, empty) {
    if (!items.length) return empty || '';
    const cols = 6 + D.AMOUNT_VIEW.length;
    const head = `<tr><th>N° OPE</th><th>Projets</th><th>Programme</th><th>Objet de gestion</th><th>Masse</th>${D.AMOUNT_VIEW.map(([, label, source]) => `<th class="ih-fd-num" title="${esc(source)}">${esc(label)}</th>`).join('')}<th></th></tr>`;
    return `<div class="ih-money ih-fd-lines"><table class="ih-table ih-fd-table"><thead>${head}</thead><tbody>${items.slice(0, FD_LIMIT).map(item => fdRowHtml(item, f, cols)).join('')}</tbody></table></div>${items.length > FD_LIMIT ? `<p class="ih-muted">… et ${items.length - FD_LIMIT} autres${f ? '' : ' : affine la recherche'}.</p>` : ''}`;
  }
  // Les lignes déjà dans Depenses_OPE (aucun fichier chargé) : on y met ou corrige un commentaire à tout moment. Recherche sur l'OPE, l'objet, l'EJ, le projet, le programme, le commentaire.
  function fdGristHtml() {
    const rows = state.detail.filter(row => Number(row.id)).map(fdGristItem);
    if (!rows.length) return '';
    const fold = value => L.normalize(value);
    const q = fold(state.fdSearch), match = item => { const info = fdOpeInfo(item.ope); return fold([item.ope, item.object, item.ej, item.comment, info.projects.map(proj => proj.name).join(' '), info.programmes.join(' ')].join(' ')).includes(q); };
    const shown = q ? rows.filter(match) : rows;
    return `${fdMasseSummaryHtml()}${fdMasseGapsHtml(fdMasseGaps(null))}<div class="ih-fd-search"><input class="ih-in" type="search" id="ih-fd-search" value="${esc(state.fdSearch)}" placeholder="Chercher une OPE, un projet, un programme, un commentaire" aria-label="Chercher dans les lignes de dépenses"> <span class="ih-muted">${q ? `${shown.length} sur ` : ''}${plural(rows.length, 'ligne', 'lignes')}</span></div>${fdTableHtml(shown, null, '<p class="ih-muted">Aucune ligne ne correspond.</p>')}`;
  }

  // « Lignes à régler » : une ligne de tableau par cellule illisible (la ligne du fichier, son N° OPE et « Ignorer la ligne » ne sont dits qu'une fois, sur la première).
  function fdPendingHtml(f) {
    const items = f.parsed.pending.concat(f.settled.ignored.filter(item => !item.cells.length)).sort((x, y) => x.line - y.line);   // + les lignes lisibles que la personne a écartées (même clé)
    if (!items.length) return '';
    const tag = (cls, label) => `<span class="ih-tag ${cls}">${label}</span>`;
    const rows = items.map(item => {
      const choice = f.fixes.get(item.line), ignored = choice === 'ignore', values = choice && typeof choice === 'object' ? choice : {};
      const span = Math.max(1, item.cells.length);
      if (!item.cells.length) return `<tr class="is-skip"><td><b>${item.line}</b></td><td class="ih-fd-what"><span class="ih-mono">${esc(item.ope || '—')}</span>${item.object ? `<span class="ih-muted ih-fd-objline" title="${esc(item.object)}">${esc(item.object)}</span>` : ''}</td><td><span class="ih-muted">Même clé qu'une autre ligne</span></td><td>${tag('is-skip', 'Ignorée')}</td><td class="ih-fd-act"><button type="button" class="btn btn-secondary ih-fd-btn" data-fd-restore="${item.line}">Rétablir</button></td></tr>`;
      const head = first => first
        ? `<td rowspan="${span}"><b>${item.line}</b></td><td rowspan="${span}" class="ih-fd-what"><span class="ih-mono">${esc(item.ope || '—')}</span>${item.object ? `<span class="ih-muted ih-fd-objline" title="${esc(item.object)}">${esc(item.object)}</span>` : ''}</td>`
        : '';
      return item.cells.map((cell, i) => {
        const fix = values[cell.id], first = i === 0;
        const line = head(first);
        const column = `<td><b>${esc(cell.label)}</b><span class="ih-muted ih-fd-read">lu : « ${esc(cell.value)} »</span></td>`;
        const last = first ? `<td rowspan="${span}" class="ih-fd-act">${ignored
          ? `<button type="button" class="btn btn-secondary ih-fd-btn" data-fd-restore="${item.line}">Rétablir</button>`
          : `<button type="button" class="btn btn-secondary ih-fd-btn" data-fd-ignore="${item.line}">Ignorer la ligne</button>`}</td>` : '';
        let middle;
        if (ignored) middle = `<td>${tag('is-skip', 'Ignorée')}</td>`;
        else if (fix) middle = `<td>${tag('is-new', 'Corrigée')} <b class="ih-fd-new">${esc(fix.skip ? 'vide' : formatAmount(cell.type, fix.value))}</b> <button type="button" class="ih-linkbtn" data-fd-undo="${esc(fdCellId(item.line, cell.id))}">Défaire</button></td>`;
        else {
          const hint = cell.type === 'Numeric' ? 'ex. 1 234,56' : cell.type === 'Date' ? 'jj/mm/aaaa' : cell.type === 'Int' ? 'ex. 2026' : 'valeur';
          const bad = f.fixError && f.fixError.cell === fdCellId(item.line, cell.id);
          middle = `<td><span class="ih-fd-fix"><input class="ih-in ih-fd-in" type="text" data-fd-in="${esc(fdCellId(item.line, cell.id))}" placeholder="${hint}, ou vide" aria-label="Valeur de « ${esc(cell.label)} », ligne ${item.line}"${bad ? ' aria-invalid="true"' : ''}${bad ? ` value="${esc(f.fixError.raw)}"` : ''}> <button type="button" class="btn btn-primary ih-fd-btn" data-fd-fix="${esc(fdCellId(item.line, cell.id))}">Corriger</button></span>${bad ? `<span class="ih-warn-inline ih-fd-bad">Illisible : ${hint}.</span>` : ''}</td>`;
        }
        return `<tr class="${ignored ? 'is-skip' : fix ? '' : 'is-pending'}">${line}${column}${middle}${last}</tr>`;
      }).join('');
    }).join('');
    const left = f.settled.pending.length;
    return `<div class="ih-money ih-fd-pending"><table class="ih-table"><thead><tr><th>Ligne</th><th>N° OPE · objet</th><th>Cellule</th><th>Valeur à mettre</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>${left ? '<p class="ih-muted ih-fd-note">Les lignes à régler ne sont pas écrites tant qu\'elles ne sont ni corrigées ni ignorées.</p>' : ''}`;
  }

  // Contrôle des totaux du fichier (ligne « Somme : ») : vert quand la somme des lignes chargées lui est égale, orange avec les colonnes en écart sinon.
  function fdControlHtml(f) {
    const c = f.control;
    if (!c) return '';
    if (c.ok) return `<p class="ih-fd-ctl is-ok"><span class="ih-tag is-ok">✓ Totaux conformes</span> la somme des lignes chargées = la ligne ${c.line} du fichier (« ${esc(c.label)} »)</p>`;
    const rows = c.bad.map(col => `<tr><td>${esc(col.label)}</td><td class="ih-fd-num">${esc(money(col.file))} €</td><td class="ih-fd-num">${esc(money(col.loaded))} €</td><td class="ih-fd-num"><b>${col.diff > 0 ? '+' : ''}${esc(money(col.diff))} €</b></td></tr>`).join('');
    return `<div class="ih-fd-ctl is-gap"><p><span class="ih-tag is-maybe">Écart de totaux</span> les lignes chargées ≠ la ligne ${c.line} du fichier (« ${esc(c.label)} »)</p><div class="ih-money"><table class="ih-table ih-fd-gap"><thead><tr><th>Colonne</th><th>Ligne ${c.line}</th><th>Lignes chargées</th><th>Écart</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
  }

  const FD_LIMIT = 150;
  function detailHtml() {
    const f = state.fd, inGrist = state.detail.length;
    const summary = f && f.phase === 'ready' ? `${plural(f.plan.counts.lignes, 'ligne', 'lignes')} à relire` : `${plural(inGrist, 'ligne', 'lignes')} dans ${L.DETAIL_TABLE}`;
    const pick = label => `<button type="button" class="btn ${f && f.phase === 'ready' ? 'btn-secondary' : 'btn-primary'}" id="ih-fd-pick">${label}</button>`;
    let body;
    if (!f) {
      body = `<p>Chaque mois, charge le fichier BO FD02 « Consommation détaillée des AE » (Excel) : rien n'est écrit avant ta relecture. <span class="ih-q" tabindex="0" role="img" aria-label="Comment les lignes sont retrouvées" title="Le fichier est lu ici, dans ton navigateur. Les lignes de ${L.DETAIL_TABLE} sont retrouvées par leur engagement (exercice, code opération, numéro d'EJ…), jamais supprimées ; tes commentaires restent sur leur ligne d'un import à l'autre.">?</span></p><p>${pick('Choisir le fichier FD02')}</p>${fdGristHtml()}`;
    } else if (f.phase === 'reading') body = `<p class="ih-muted" role="status">Lecture de ${esc(f.name)}…</p>`;
    else if (f.phase === 'writing') body = `<p class="ih-muted" role="status">Écriture dans ${L.DETAIL_TABLE}…</p>`;
    else if (f.phase === 'error') {
      const p = f.parsed;
      let why;
      if (f.message) why = esc(f.message);
      else if (p.noHeader) why = 'ce n\'est pas un export FD02 (aucune ligne d\'en-têtes avec « Exercice » et « Code Opération »).';
      else if (p.missing.length) why = `il manque ${plural(p.missing.length, 'colonne', 'colonnes')} : ${p.missing.map(m => '« ' + esc(m) + ' »').join(', ')}${p.unknown.length ? `. Colonnes non reconnues : ${p.unknown.map(esc).join(', ')}` : ''}.`;
      else why = 'aucune ligne avec un code opération.';
      body = `<div class="ih-banner is-error" role="alert"><strong>Fichier non chargé</strong> (${esc(f.name)}) : ${why}<p>${pick('Choisir un autre fichier')}</p></div>`;
    } else {
      const p = f.parsed, c = f.plan.counts, left = f.settled.pending.length;
      const notes = [];
      if (p.donneesAu) notes.push('données au ' + dateFr(new Date(p.donneesAu * 1000).toISOString().slice(0, 10)));
      if (p.exercices.length) notes.push((p.exercices.length > 1 ? 'exercices ' : 'exercice ') + p.exercices.join(', '));
      if (p.ignored) notes.push(plural(p.ignored, 'ligne sans code opération ignorée', 'lignes sans code opération ignorées'));
      if (p.unknown.length) notes.push('colonnes non utilisées : ' + p.unknown.map(esc).join(', '));
      const warnings = [];
      if (f.plan.noOpe.length) warnings.push(`${plural(f.plan.noOpe.length, 'N° OPE du fichier n\'est', 'N° OPE du fichier ne sont')} dans aucune ligne OPE de Grist (leurs dépenses apparaîtront « sans projet ») : ${f.plan.noOpe.slice(0, 6).map(k => `<span class="ih-mono">${esc(k)}</span>`).join(', ')}${f.plan.noOpe.length > 6 ? ', …' : ''}. <button type="button" class="ih-linkbtn" data-fd-create-ope="${esc(f.plan.noOpe[0])}">Créer ${esc(f.plan.noOpe[0])}</button>`);
      if (c.memeCle) warnings.push(`${plural(c.memeCle, 'ligne a la même clé qu\'une autre', 'lignes ont la même clé qu\'une autre')} : chacune est écrite, numérotée dans l'ordre du fichier. <button type="button" class="ih-linkbtn" data-fd-see-same>Voir</button><span class="ih-q" tabindex="0" role="img" aria-label="Pourquoi une même clé ?" title="La clé d'une ligne de dépenses est : exercice, code opération, type d'objet, N° EJ, nature, sous-SO, code analytique, destination. Deux lignes du fichier qui ont toutes la même sont deux versements distincts du même engagement : c'est normal, les deux sont écrites (la 2e s'appelle « #2 » dans Grist) et un réimport les retrouve dans l'ordre du fichier. Si c'est un doublon, « Ignorer la ligne » écarte l'une des deux.">?</span>`);
      if (p.natureColumn === false) warnings.push('la colonne « Nature Dépenses » n\'est pas dans ce fichier : aucune masse ne peut être reconnue. <button type="button" class="ih-linkbtn" data-ih-fd-retry>Choisir un autre fichier</button>');
      if (c.absentes) warnings.push(`${plural(c.absentes, 'ligne de Grist n\'est plus dans ce fichier', 'lignes de Grist ne sont plus dans ce fichier')} (même exercice) : gardées telles quelles.`);
      const table = f.plan.changes.length ? fdTableHtml(f.plan.changes, f) : '<p class="ih-okline"><strong>✓</strong> Rien à écrire : tout est déjà dans Grist.</p>';
      const toWrite = f.plan.actionCount;
      body = `<p><strong>${esc(f.name)}</strong> <span class="ih-muted">· feuille ${esc(f.sheet || '')}${notes.length ? ' · ' + notes.join(' · ') : ''}</span></p>
        <p class="ih-fd-counts">${plural(c.lignes, 'ligne', 'lignes')} : <b class="ih-plus">+${c.ajoutees}</b> ${c.ajoutees > 1 ? 'nouvelles' : 'nouvelle'} · <b>${c.modifiees}</b> ${c.modifiees > 1 ? 'modifiées' : 'modifiée'} · ${c.inchangees} ${c.inchangees > 1 ? 'inchangées' : 'inchangée'}${left ? ` · <b class="ih-warn-inline">${left} à régler</b>` : ''}</p>
        ${fdControlHtml(f)}${fdPendingHtml(f)}${warnings.map(w => `<p class="ih-warn"><strong>⚠</strong> ${w}</p>`).join('')}${fdMasseGapsHtml(f.plan.masseGaps)}${table}
        <div class="ih-actions-bar"><label class="ih-ack"><input type="checkbox" id="ih-fd-ack"${state.fdAck ? ' checked' : ''}${offAttrs(toWrite ? '' : 'Rien à écrire')}> J'ai relu les changements</label>
        <button type="button" class="btn btn-primary" id="ih-fd-write"${offAttrs(!toWrite ? 'Rien à écrire' : state.fdAck ? '' : FD_FIRST)}>Écrire ${plural(toWrite, 'ligne', 'lignes')} dans ${L.DETAIL_TABLE}</button>
        ${pick('Choisir un autre fichier')} <button type="button" class="btn btn-secondary" id="ih-fd-cancel">Annuler</button></div>`;
    }
    return boxHtml('detail', 'Import BO : détail des dépenses (export FD02)', summary, body, !!f && f.phase !== 'reading');
  }

  // ---- Commentaire d'une ligne de dépenses : écrit dans Depenses_OPE.Commentaire (colonne créée au premier enregistrement), jamais touché par l'import. Une ligne déjà dans Grist s'enregistre
  // tout de suite ; une ligne pas encore écrite garde son commentaire (`f.comments`) et l'écrit avec elle.
  const fdDetailRow = id => state.detail.find(row => Number(row.id) === Number(id));
  function fdOpenComment(key) {
    state.fdEdit = key; state.fdCommentError = null; state._refocus = 'ih-fd-cin'; render();
  }
  function fdCloseComment() { state.fdEdit = null; state.fdCommentError = null; render(); }
  async function fdSaveComment(key) {
    const input = $('ih-fd-cin');
    if (!input || state.fdEdit !== key) return;
    const value = input.value.trim(), f = state.fd && state.fd.phase === 'ready' ? state.fd : null;
    const existingId = key.startsWith('id:') ? Number(key.slice(3)) : (f && f.plan.changes.find(change => change.key === key) || {}).existingId || 0;
    if (!existingId) {   // ligne pas encore dans Grist : écrite avec elle
      if (!f) return;
      if (value) f.comments.set(key, value); else f.comments.delete(key);
      state.fdEdit = null; state.fdCommentError = null; refreshDetail(f); render(); return;
    }
    try {
      await CoreGrist.ensureColumns(L.DETAIL_TABLE, D.COMMENT_COLUMNS);   // la colonne est créée ici, au premier commentaire (type Texte)
      await CoreGrist.gristInstance.docApi.applyUserActions([['UpdateRecord', L.DETAIL_TABLE, existingId, { [D.COMMENT_COLUMN]: value }]]);
    } catch (err) {
      state.fdCommentError = { key, raw: value, message: 'Non enregistré : ' + CoreUtils.failureReason(err, { what: 'écriture du commentaire', table: L.DETAIL_TABLE }) };
      state._refocus = 'ih-fd-cin'; render(); return;
    }
    // La même ligne, partout où elle est lue (écran, lignes de Grist lues pour la relecture) : le commentaire se retrouve sans recharger.
    [fdDetailRow(existingId), f && f.existingRows.find(row => Number(row.id) === existingId)].forEach(row => { if (row) row[D.COMMENT_COLUMN] = value; });
    CoreGrist.invalidateTable(L.DETAIL_TABLE);
    state.fdEdit = null; state.fdCommentError = null;
    if (f) refreshDetail(f);
    render();
  }

  async function writeDetail() {
    const f = state.fd;
    if (!f || f.phase !== 'ready' || !state.fdAck || !f.plan.actionCount) return;
    f.phase = 'writing'; render();
    try {
      // Depenses_OPE est créée par le Dashboard à sa première ouverture : sinon, ici, à l'identique.
      if (!(await CoreGrist.ensureTable(L.DETAIL_TABLE, D.COLUMNS))) await CoreGrist.ensureColumns(L.DETAIL_TABLE, D.COLUMNS);
      await CoreGrist.ensureColumns(L.DETAIL_TABLE, D.COMMENT_COLUMNS);   // le commentaire de la personne : sa colonne est créée ici au premier enregistrement
      if (f.plan.phase1.some(op => op.fields && D.MASSE_COLUMN in op.fields)) await CoreGrist.ensureColumns(L.DETAIL_TABLE, D.MASSE_COLUMNS);   // idem la masse choisie
      await ensureJournal();
      const result = await L.execute(f.plan, io());
      state.result = { kind: 'detail', tab: 'bo', value: result, plan: f.plan, name: f.name };
      if (!result.error) {
        const seconds = Math.floor(Date.now() / 1000), c = f.plan.counts;
        const previous = state.lots.filter(row => row.Type === 'Détail' && row.Statut === 'Valide').map(row => row.Lot).sort().pop() || '';
        const fields = Object.assign(L.newLotFields({ lot: L.lotIdOf(new Date()), type: 'Détail', source: 'Fichier', fichier: f.name, recuLe: seconds, lignes: c.lignes }),
          { Statut: 'Valide', Donnees_au: f.parsed.donneesAu || null, Compare_a: previous, Ajoutees: c.ajoutees, Modifiees: c.modifiees, Inchangees: c.inchangees, Absentes: c.absentes, Anomalies: f.settled.pending.length, Valide_le: seconds, Lot_journal: result.lot });
        try { await CoreGrist.gristInstance.docApi.applyUserActions([['AddRecord', L.LOTS_TABLE, null, fields]]); CoreGrist.invalidateTable(L.LOTS_TABLE); }
        catch (err) { result.lotError = CoreUtils.failureReason(err, { what: 'enregistrement du lot', table: L.LOTS_TABLE }); }
      }
    } catch (err) { state.result = { kind: 'error', tab: 'bo', message: 'Écriture du détail impossible : ' + CoreUtils.failureReason(err, { what: 'écriture dans ' + L.DETAIL_TABLE, table: L.DETAIL_TABLE }) }; }
    CoreGrist.invalidateTable(L.DETAIL_TABLE); CoreGrist.invalidateTable(L.JOURNAL_TABLE);
    // Des lignes restent à régler : elles ne sont pas perdues, l'écran reste ouvert dessus (le reste est écrit, il apparaît « inchangé »). Sinon, la relecture est finie.
    let again = null;
    if (f.settled.pending.length && state.result && state.result.kind === 'detail' && !state.result.value.error) {
      try { f.existingRows = (await readTable(L.DETAIL_TABLE)) || []; f.existing = f.existingRows.length; f.phase = 'ready'; f.comments = new Map(); f.masses = new Map(); again = refreshDetail(f); } catch (err) { again = null; }
    }
    state.fd = again; state.fdAck = false;
    await load();
    notifyChanged();
  }

  // Choix sur les lignes à régler : corriger une cellule, ignorer la ligne, rétablir, défaire. Tout recalcule le plan (et exige une nouvelle relecture : la case « J'ai relu » se décoche).
  function fdChoice(change) {
    const f = state.fd;
    if (!f || f.phase !== 'ready') return;
    change(f);
    state.fdAck = false;
    refreshDetail(f);
    render();
  }
  function fdFix(cellKey) {
    const f = state.fd;
    if (!f || f.phase !== 'ready') return;
    const [line, id] = [Number(cellKey.split('|')[0]), cellKey.slice(cellKey.indexOf('|') + 1)];
    const item = f.parsed.pending.find(entry => entry.line === line), cell = item && item.cells.find(entry => entry.id === id);
    const input = Array.from(document.querySelectorAll('[data-fd-in]')).find(el => el.getAttribute('data-fd-in') === cellKey);
    if (!cell || !input) return;
    const raw = input.value, parsedValue = D.parseFix(cell, raw, global.XlsxReader && global.XlsxReader.excelDateToUnix);
    if (parsedValue.error) { f.fixError = { cell: cellKey, raw }; render(); const again = Array.from(document.querySelectorAll('[data-fd-in]')).find(el => el.getAttribute('data-fd-in') === cellKey); if (again) again.focus(); return; }
    f.fixError = null;
    fdChoice(() => {
      const current = f.fixes.get(line);
      const values = current && typeof current === 'object' ? current : {};
      f.fixes.set(line, Object.assign({}, values, { [id]: parsedValue.skip ? { skip: true } : { value: parsedValue.value } }));
    });
  }
  function fdUndo(cellKey) {
    const line = Number(cellKey.split('|')[0]), id = cellKey.slice(cellKey.indexOf('|') + 1);
    fdChoice(f => {
      const current = f.fixes.get(line);
      if (!current || typeof current !== 'object') return;
      const values = Object.assign({}, current); delete values[id];
      if (Object.keys(values).length) f.fixes.set(line, values); else f.fixes.delete(line);
    });
  }

  // Un lot est du BO quand sa ligne Import_Lots est de type « Détail » (fichier FD02) ; tout le reste est de l'import UB Invest.
  const boLotIds = () => new Set(state.lots.filter(row => row.Type === 'Détail').flatMap(row => [row.Lot_journal, row.Lot]).filter(Boolean));   // lot du journal (Lot_journal) ou du fichier
  // Date et heure d'un lot (Europe/Paris) : l'horodatage du journal, sinon celui que porte l'identifiant « LOT-AAAAMMJJTHHMMSS » (UTC).
  function lotSecondsOf(lot) {
    const h = lot.horodatage;
    if (typeof h === 'number' && h > 0) return h;
    const parsed = typeof h === 'string' ? Date.parse(h) : NaN;
    if (Number.isFinite(parsed)) return parsed / 1000;
    const m = /^LOT-(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})$/.exec(String(lot.lot || ''));
    if (m) { const [y, mo, d, hh, mm, ss] = m.slice(1).map(Number); return Date.UTC(y, mo - 1, d, hh, mm, ss) / 1000; }
    return null;
  }

  // Fenêtre d'annulation d'un lot : dit toujours ce qui va se passer, pourquoi un bouton est absent, et quoi faire ensuite.
  function undoHtml(lot, undo) {
    const plan = undo.plan, { mode } = L.undoMode(plan, undo.kind), table = L.SOURCE_TABLE;
    const cancel = keepBtn('data-ih-undo-cancel', mode === 'undo' || mode === 'close' ? 'Garder' : 'Fermer');
    const why = plan.skipped.length ? ` (${esc(Array.from(new Set(plan.skipped.map(s => s.why))).join(' ; '))})` : '';
    if (mode === 'undo') {
      const head = undo.kind === 'chargement'
        ? plural(plan.actions.length, 'ligne sera retirée de ' + table, 'lignes seront retirées de ' + table) + '. Les projets déjà écrits à partir de ce fichier restent : annule d\'abord leur lot.'
        : plural(plan.actions.length, 'action sera défaite', 'actions seront défaites');
      return `<div class="ih-undo"><p>${head}${plan.skipped.length ? `, ${plural(plan.skipped.length, 'ligne laissée', 'lignes laissées')}${why}` : ''}.</p>
        ${confirmBtns(dangerBtn(`data-ih-undo-confirm="${esc(lot)}"`, 'Confirmer l\'annulation'), cancel)}</div>`;
    }
    if (mode === 'close') {
      const text = undo.kind === 'chargement'
        ? `<strong>Il n'y a plus rien à retirer.</strong> Aucune ligne de ce fichier n'est dans ${table} (déjà retirées ?). « Clore le chargement » le marque annulé au journal ; rien d'autre ne change.`
        : `<strong>Il n'y a plus rien à défaire.</strong> ${plural(plan.skipped.length, 'ligne écrite par ce lot n\'existe', 'lignes écrites par ce lot n\'existent')} plus dans Grist (supprimée${plan.skipped.length > 1 ? 's' : ''} à la main ?). « Clore le lot » le marque annulé au journal ; rien ne change dans Projets ni Lignes_OPE.`;
      return `<div class="ih-undo"><p>${text}</p>
        ${confirmBtns(dangerBtn(`data-ih-undo-confirm="${esc(lot)}"`, undo.kind === 'chargement' ? 'Clore le chargement' : 'Clore le lot'), cancel)}</div>`;
    }
    if (mode === 'blocked') {
      const byWhy = new Map();
      plan.skipped.forEach(item => byWhy.set(item.why, (byWhy.get(item.why) || 0) + 1));
      const reasons = Array.from(byWhy, ([reason, n]) => `${plural(n, 'ligne', 'lignes')} : ${esc(reason)}`).join(' ; ');
      return `<div class="ih-undo"><p><strong>Rien ne peut être défait automatiquement.</strong> ${reasons}. L'outil ne touche pas à ce qui a changé depuis l'écriture : défais ces changements dans Grist (ou retire la ligne OPE de l'autre projet), puis rouvre cette fenêtre. Sinon, laisse le lot tel quel.</p>${cancel}</div>`;
    }
    return `<div class="ih-undo"><p><strong>Rien à annuler.</strong> Le journal ne garde aucune écriture active pour ce lot.</p>${cancel}</div>`;
  }

  function lotsHtml(tab) {
    const bo = boLotIds();
    const lots = L.summarizeLots(state.journal).filter(lot => bo.has(lot.lot) === (tab === 'bo'));
    if (!lots.length) return '';
    const undo = state.undo;
    const rows = lots.map(lot => {
      const done = lot.annules === lot.total;
      let extra = '';
      if (undo && undo.lot === lot.lot) extra = undoHtml(lot.lot, undo);
      const label = lot.kind === 'chargement'
        ? `fichier ${esc((lot.info && lot.info.fichier) || '')}, ${plural((lot.info && lot.info.lignes) || 0, 'ligne', 'lignes')}`
        : `${plural(lot.ajouts, 'ajout', 'ajouts')}, ${plural(lot.modifs, 'modification', 'modifications')}${lot.annules ? `, ${lot.annules} annulé${lot.annules > 1 ? 's' : ''}` : ''}`;
      const seconds = lotSecondsOf(lot);
      return `<li>${seconds ? `<strong class="ih-lot-when">${esc(whenFr(seconds))}</strong> ` : ''}<span class="ih-muted">${seconds ? '· ' : ''}${label} · </span><span class="ih-mono ih-lot-id" title="Identifiant du lot dans le journal">${esc(lot.lot)}</span>
        ${done ? '<span class="ih-tag is-ok">annulé</span>' : `<button type="button" class="btn btn-secondary" data-ih-undo="${esc(lot.lot)}">${lot.kind === 'chargement' ? 'Annuler ce chargement' : 'Annuler ce lot'}</button>`}${extra}</li>`;
    }).join('');
    return boxHtml('lots', tab === 'bo' ? 'Lots BO écrits' : 'Lots UB Invest écrits et fichiers chargés', plural(lots.length, 'lot', 'lots'), `<ul class="ih-lots">${rows}</ul>`, !!undo);
  }

  // Le résultat de la dernière action. Le bilan d'une écriture UB Invest n'est plus un bandeau qui pousse le tableau vers le bas (30/11/2026, Antoine : « cet élément prend de la place en haut
  // alors que l'on a besoin de place ») : c'est une bulle « Dernière écriture » ouverte depuis la barre de filtres (voir bilanPillHtml / bilanPopHtml). Sans bilan (relecture impossible),
  // l'ancien bandeau d'une ligne reste le repli.
  function resultHtml() { return resultMainHtml(state.tab === 'ubinvest' ? state.bilan : null); }

  // Ce que l'écriture a fait, hors compteurs : colonnes créées, séances créées, statuts ajoutés, et ce qui reste à faire à la main. { text, warn } : `warn` = à lire.
  function writeNotes(e) {
    const out = [], add = (text, warn) => out.push({ text, warn: !!warn });
    const n = e.ajouts.Projets.length + e.ajouts.Lignes_OPE.length + e.modifs.Projets.length + e.modifs.Lignes_OPE.length;
    if (e.error) {
      add(n ? `${plural(n, 'écriture est passée', 'écritures sont passées')} avant l'arrêt${e.journalError ? ', mais le journal n\'a pas pu être enregistré : le lot ne sera pas annulable' : ` (lot ${e.lot}, annulable ci-dessous)`}.` : 'Rien n\'a été écrit.', true);
      return out;
    }
    if (e.projetsRestants) add(`${plural(e.projetsRestants, 'projet reste à régler', 'projets restent à régler')} : non écrit${e.projetsRestants > 1 ? 's' : ''}, l'envoi reste ouvert.`, true);
    if (e.projetsPlusTard) add(`${plural(e.projetsPlusTard, 'projet « plus tard » n\'est', 'projets « plus tard » ne sont')} pas écrit${e.projetsPlusTard > 1 ? 's' : ''} : ${e.projetsPlusTard > 1 ? 'ils restent' : 'il reste'} dans la catégorie « Plus tard », l'envoi reste ouvert.`);
    if (e.colonnesCreees && e.colonnesCreees.length) add(`${plural(e.colonnesCreees.length, 'colonne créée', 'colonnes créées')} dans Projets pour ${e.rangMax > 2 ? `les OPE 2 à ${e.rangMax}` : 'l\'OPE 2'}.`);
    if (e.colonnesMontants && e.colonnesMontants.length) add(`${plural(e.colonnesMontants.length, 'colonne de montants créée', 'colonnes de montants créées')} dans Lignes_OPE.`);
    if (e.colonnesInfo && e.colonnesInfo.length) add(`${plural(e.colonnesInfo.length, 'colonne créée', 'colonnes créées')} dans Lignes_OPE pour le libellé et la ligne budgétaire (texte).`);
    if (e.infoRefusees && e.infoRefusees.length) add(`Libellé / ligne budgétaire non écrits : ${e.infoRefusees.map(col => `« ${col} »`).join(', ')} de Lignes_OPE ${e.infoRefusees.length > 1 ? 'sont des colonnes à formule' : 'est une colonne à formule'}, le widget n'y écrit pas. Dans Grist, supprime-la (ou convertis-la en colonne de données) : l'import la recrée en texte.`, true);
    if (e.colonneReversement && e.colonneReversement.length) add('Colonne « Reversé à » créée dans Lignes_OPE.');
    if (e.colonneBailleur) add('Colonne « Bailleur » créée dans Lignes_OPE (liste de Grands programmes).');
    if (e.bailleurConverti) add(`Colonne « Bailleur » convertie en liste de Grands programmes (${plural(e.bailleurConverti, 'ligne reportée', 'lignes reportées')}).`);
    if (e.bailleursPerdus && e.bailleursPerdus.length) add(`Absents de Grands programmes, non reportés : ${e.bailleursPerdus.map(v => `« ${v} »`).join(', ')}.`, true);
    if (e.bailleursInconnus && e.bailleursInconnus.length) {
      const counted = new Map((e.bailleursManquants || []).map(g => [g.name, g]));
      add(`Financeur absent de Grands programmes, bailleur non noté : ${e.bailleursInconnus.map(v => `« ${v} »${counted.has(v) ? ` (${plural(counted.get(v).lignes, 'ligne OPE', 'lignes OPE')})` : ''}`).join(', ')}. Dans l'import, cherche son nom, ouvre sa ligne OPE et choisis « Ajouter » ou « Rattacher à… ».`, true);
    }
    if (e.grandsAjoutes && e.grandsAjoutes.length) add(`${plural(e.grandsAjoutes.length, 'grand programme ajouté', 'grands programmes ajoutés')} à la table Grands programmes : ${e.grandsAjoutes.map(v => `« ${v} »`).join(', ')} (bailleur noté sur les lignes OPE écrites).`);
    if (e.seancesCreees) add(`${plural(e.seancesCreees, 'séance créée', 'séances créées')} dans Suivi_Instance (sans numéro : à renseigner).`);
    if (e.instancesCreees) add(`${plural(e.instancesCreees, 'instance créée', 'instances créées')} dans Instances.`);
    if (e.decisionsCreees) add(`${plural(e.decisionsCreees, 'décision créée', 'décisions créées')} dans Suivi_Descisions_Instances, sous la séance du même jour.`);
    if (e.colonnesTextes && e.colonnesTextes.length) add(`${plural(e.colonnesTextes.length, 'colonne créée', 'colonnes créées')} dans Projets pour la description et le commentaire UB Invest.`);
    if (e.colonnesParts && e.colonnesParts.length) add(`${plural(e.colonnesParts.length, 'colonne « Sans masse » créée', 'colonnes « Sans masse » créées')} dans Projets (${e.colonnesParts.slice(0, 4).join(', ')}${e.colonnesParts.length > 4 ? '…' : ''}).`);
    if (e.colonnesCorrespondances && e.colonnesCorrespondances.length) add(`Colonne « Noms UB Invest » créée dans ${e.colonnesCorrespondances.join(', ')} (les correspondances retenues par l'import).`);
    if (e.correspondances) add(`${plural(e.correspondances, 'correspondance retenue', 'correspondances retenues')} : le nom qu'UB Invest donne à un programme, une structure, une instance ou un financeur est reconnu aux imports suivants (menu ⋯ Outils › Correspondances).`);
    if (e.statutsAjoutes && e.statutsAjoutes.length) add(`${e.statutsAjoutes.length > 1 ? 'Statuts ajoutés' : 'Statut ajouté'} à la liste de choix : ${e.statutsAjoutes.map(v => `« ${v} »`).join(', ')}.`);
    if (e.statutsNonAjoutes && e.statutsNonAjoutes.length) add(`Grist n'a pas pu ajouter ${e.statutsNonAjoutes.map(v => `« ${v} »`).join(', ')} à la liste de choix du statut du projet (droits sur la colonne ?) : à ajouter à la main, sinon il s'affiche en erreur.`, true);
    if (e.lotError) add(`Le lot n'a pas pu être marqué « Valide » dans ${L.LOTS_TABLE} : ${e.lotError}.`, true);
    return out;
  }
  const notesInline = notes => notes.map(note => (note.warn ? `<b>${esc(note.text)}</b>` : esc(note.text))).join(' ');

  function resultMainHtml(bilan) {
    const r = state.result;
    if (!r || (r.tab || 'ubinvest') !== state.tab) return '';   // le résultat d'un import ne s'affiche pas dans l'onglet de l'autre
    if (r.kind === 'written') {
      if (bilan && r.value && r.value.lot === bilan.lot) return '';   // le bilan (bulle de la barre) dit tout : rien ne pousse le tableau
      const e = r.value;
      if (e.error) return `<div class="ih-banner is-error" role="alert"><strong>Écriture interrompue.</strong> ${esc(CoreUtils.failureReason(e.error, { what: 'écriture dans ' + L.SOURCE_TABLE, table: L.SOURCE_TABLE }))} ${notesInline(writeNotes(e))} <button type="button" class="ih-linkbtn" data-ih-retry-write>Réessayer l'écriture</button></div>`;
      return `<div class="ih-banner is-ok" role="status"><strong>✓ Écrit.</strong> Lot ${esc(e.lot)} : ${plural(e.ajouts.Projets.length, 'projet créé', 'projets créés')}, ${plural(e.modifs.Projets.length, 'projet complété', 'projets complétés')}, ${plural(e.ajouts.Lignes_OPE.length, 'ligne OPE créée', 'lignes OPE créées')}, ${plural(e.modifs.Lignes_OPE.length, 'ligne OPE complétée', 'lignes OPE complétées')}. Journal enregistré. ${notesInline(writeNotes(e))}</div>`;
    }
    if (r.kind === 'detail') {
      const e = r.value, n = (e.ajouts[L.DETAIL_TABLE] || []).length, m = (e.modifs[L.DETAIL_TABLE] || []).length;
      if (e.error) return `<div class="ih-banner is-error" role="alert"><strong>Écriture interrompue.</strong> ${esc(CoreUtils.failureReason(e.error, { what: 'écriture dans ' + L.DETAIL_TABLE, table: L.DETAIL_TABLE }))} ${n + m ? `${plural(n + m, 'ligne est passée', 'lignes sont passées')} avant l'arrêt${e.journalError ? ', mais le journal n\'a pas pu être enregistré : le lot ne sera pas annulable' : ` (lot ${esc(e.lot)}, annulable ci-dessous)`}.` : 'Rien n\'a été écrit.'} <button type="button" class="ih-linkbtn" data-ih-fd-retry>Recharger le fichier</button></div>`;
      return `<div class="ih-banner is-ok" role="status"><strong>✓ Écrit.</strong> Lot ${esc(e.lot)} : ${plural(n, 'ligne ajoutée', 'lignes ajoutées')}, ${plural(m, 'ligne modifiée', 'lignes modifiées')} dans ${L.DETAIL_TABLE} (${esc(r.name)}). Journal enregistré, annulable ci-dessous.${e.lotError ? ` <b>Le lot n'a pas pu être enregistré dans ${L.LOTS_TABLE} :</b> ${esc(e.lotError)}.` : ''}</div>`;
    }
    if (r.kind === 'loaded') return `<div class="ih-banner is-ok" role="status"><strong>✓ Fichier chargé.</strong> ${plural(r.count, 'ligne ajoutée', 'lignes ajoutées')} à ${L.SOURCE_TABLE} (lot ${esc(r.lotId)} « A valider », annulable plus bas).${r.lotError ? ` <b>Le lot n'a pas pu être enregistré dans ${L.LOTS_TABLE} :</b> ${esc(r.lotError)}.` : ''} Relis le tableau, corrige les anomalies, puis écris.</div>`;
    if (r.kind === 'undone' && r.closed) return `<div class="ih-banner is-ok" role="status"><strong>✓ ${r.unit ? 'Chargement clos' : 'Lot clos'}.</strong> Il n'y avait plus rien à défaire : il est marqué annulé au journal, rien n'a changé dans Projets ni Lignes_OPE.</div>`;
    if (r.kind === 'undone') return `<div class="ih-banner is-ok" role="status"><strong>${r.unit ? '✓ Chargement annulé.' : '✓ Lot annulé.'}</strong> ${r.unit ? plural(r.done, 'ligne retirée', 'lignes retirées') : plural(r.done, 'action défaite', 'actions défaites')}${r.skipped ? `, ${plural(r.skipped, 'ligne laissée', 'lignes laissées')} car modifiée${r.skipped > 1 ? 's' : ''} depuis` : ''}.</div>`;
    if (r.kind === 'info' && r.floating) return infoToastHtml(r);
    if (r.kind === 'info') return `<div class="ih-banner is-ok" role="status">${esc(r.message)}</div>`;
    return `<div class="ih-banner is-error" role="alert">${esc(r.message)} <button type="button" class="ih-linkbtn" data-ih-refresh>Relire Grist</button></div>`;
  }

  // Message d'information de l'ouverture (« Brouillon retrouvé… », `floating`) : comme le message ci-dessous, il flotte, se ferme d'un clic et s'efface seul au lieu de pousser le tableau vers le bas.
  const INFO_MS = 12000;
  function infoToastHtml(r) {
    if (r.hidden) return '';
    if (!r.timer && typeof setTimeout === 'function') {
      r.timer = setTimeout(() => { r.hidden = true; const el = root$().querySelector('.ih-info-toast'); if (el) el.remove(); }, INFO_MS);
    }
    return `<div class="ih-toast ih-info-toast" role="status"><span>${esc(r.message)}</span><button type="button" class="ih-toast-x" data-ih-dismiss-info aria-label="Fermer le message">✕</button></div>`;
  }

  // Message d'une seule fois (« Créé dans Grist : … ») : un message flottant qui se ferme d'un clic et s'efface seul, au lieu de deux lignes permanentes
  // au-dessus du tableau.
  const PREPARED_MS = 15000;
  function preparedHtml() {
    if (!state.prepared.length || state.preparedHidden) return '';
    if (!state.preparedTimer && typeof setTimeout === 'function') {
      state.preparedTimer = setTimeout(() => { state.preparedHidden = true; const el = root$().querySelector('.ih-prepared'); if (el) el.remove(); }, PREPARED_MS);
    }
    // 30/11/2026 (Antoine : « ce message est un peu relou, c'est ok de l'avoir mais vraiment tout en bas ») : une bande discrète tout en bas de l'écran, d'une ligne ; plusieurs
    // structures créées se résument (« 11 structures créées »), le détail est au survol ou au clic sur « détail ».
    const parts = preparedSummary(state.prepared), full = state.prepared.map(esc).join(', '), summarized = parts.length !== state.prepared.length || parts.some((part, i) => part !== state.prepared[i]);
    const shown = state.preparedDetail ? full : parts.map(esc).join(', ');
    return `<div class="ih-prepared ih-toast ih-strip-bottom${state.preparedDetail ? ' is-open' : ''}" role="status" title="${esc(state.prepared.join(' · '))}"><span class="ih-prepared-text"><strong>Créé dans Grist :</strong> ${shown}.</span>`
      + `${summarized ? `<button type="button" class="ih-linkbtn ih-prepared-more" data-ih-prepared-detail aria-expanded="${!!state.preparedDetail}">${state.preparedDetail ? 'réduire' : 'détail'}</button>` : ''}<button type="button" class="ih-toast-x" data-ih-dismiss-prepared aria-label="Fermer le message">✕</button></div>`;
  }
  // Les structures créées se regroupent (« 11 structures créées ») ; le reste est dit tel quel.
  function preparedSummary(list) {
    const structures = list.filter(item => /^structure /.test(item)), others = list.filter(item => !/^structure /.test(item));
    return (structures.length > 1 ? [`${structures.length} structures créées`] : structures).concat(others);
  }
  const root$ = () => $('ih-root') || document.body;

  // ----------------------------------------------------------------------------------------------------------
  // Chargement du fichier Excel (lu dans le navigateur, ajouté à Import_Financements)
  // ----------------------------------------------------------------------------------------------------------

  function uploadHtml() {
    const u = state.upload;
    if (!u) return '';
    const again = '<button type="button" class="btn btn-secondary" id="ih-pick">Choisir un autre fichier</button>';
    if (u.phase === 'reading') return `<p class="ih-muted" role="status">Lecture de ${esc(u.name)}…</p>`;
    if (u.phase === 'writing') return `<p class="ih-muted" role="status">Chargement de ${esc(u.name)} dans Grist…</p>`;
    if (u.phase === 'error') {
      let why;
      if (u.message) why = esc(u.message);
      else if (u.missing && u.missing.length) why = `il manque ${plural(u.missing.length, 'colonne', 'colonnes')} : ${u.missing.map(m => '« ' + esc(m) + ' »').join(', ')}.`;
      else if (u.errorCount) why = `${plural(u.errorCount, 'valeur illisible', 'valeurs illisibles')}. ${u.errors.map(e => `Ligne ${e.line}, « ${esc(e.column)} » : ${esc(e.value)}`).join(' ; ')}${u.errorCount > u.errors.length ? ' ; …' : ''}`;
      else why = 'aucune ligne avec un N° OPE.';
      return `<div class="ih-banner is-error" role="alert"><strong>Fichier non chargé</strong> (${esc(u.name)}) : ${why}<p>${again}</p></div>`;
    }
    const notes = [];
    if (u.ignored) notes.push(`${plural(u.ignored, 'ligne sans N° OPE ignorée', 'lignes sans N° OPE ignorées')}`);
    if (u.unknown && u.unknown.length) notes.push(`colonnes non utilisées : ${u.unknown.map(esc).join(', ')}`);
    if (state.total) notes.push(`la table contient déjà ${plural(state.total, 'ligne', 'lignes')} : les nouvelles versions remplacent les anciennes`);
    return `<div class="ih-upload"><p><strong>${esc(u.name)}</strong> <span class="ih-muted">· feuille ${esc(u.sheet)}</span></p>
      <p>${plural(u.records.length, 'ligne', 'lignes')} · ${plural(u.projets, 'projet', 'projets')} · ${plural(u.opes, 'N° OPE', 'N° OPE')}${notes.length ? `<br><span class="ih-muted">${notes.join(' · ')}</span>` : ''}</p>
      <p><button type="button" class="btn btn-primary" id="ih-upload-confirm">Charger ces lignes dans Grist</button> <button type="button" class="btn btn-secondary" id="ih-upload-cancel">Annuler</button></p></div>`;
  }

  let fileInput = null;
  function ensureFileInput() {
    if (fileInput && fileInput.isConnected) return fileInput;
    const host = $('view-import-historique') || document.body;
    fileInput = document.createElement('input');
    fileInput.type = 'file'; fileInput.id = 'ih-file'; fileInput.hidden = true;
    fileInput.accept = '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    fileInput.addEventListener('change', () => { const file = fileInput.files && fileInput.files[0]; if (file) readFile(file); fileInput.value = ''; });
    host.appendChild(fileInput);
    return fileInput;
  }

  async function readFile(file) {
    state.upload = { phase: 'reading', name: file.name }; state.result = null; render();
    try {
      const book = await global.XlsxReader.read(await file.arrayBuffer(), 'Reporting');
      const parsed = L.readExport(book.rows, new Date(), global.XlsxReader.excelDateToUnix);
      const failed = parsed.missing.length || parsed.errorCount || !parsed.records.length;
      state.upload = Object.assign({ phase: failed ? 'error' : 'ready', name: file.name, sheet: book.sheetName }, parsed);
    } catch (err) { state.upload = { phase: 'error', name: file.name, message: err.message || String(err) }; }
    render();
  }

  async function loadFile() {
    const u = state.upload;
    if (!u || u.phase !== 'ready') return;
    u.phase = 'writing'; render();
    const docApi = CoreGrist.gristInstance.docApi;
    let added = 0;
    try {
      await prepare();
      const when = new Date();
      const lot = 'CHARGEMENT-' + when.toISOString().replace(/[-:T]/g, '').slice(0, 14);
      const journal = await docApi.applyUserActions([['AddRecord', L.JOURNAL_TABLE, null, { Lot: lot, Horodatage: when.toISOString(), Table_modifiee: L.SOURCE_TABLE, Ligne: 0, Operation: 'chargement', Avant: '', Annule: false,
        Apres: JSON.stringify({ exporte_le: u.exporteLe, fichier: u.name, feuille: u.sheet, lignes: u.records.length, lot: u.lot }) }]]);
      try {
        for (let i = 0; i < u.records.length; i += L.CHUNK) {
          await docApi.applyUserActions(u.records.slice(i, i + L.CHUNK).map(record => ['AddRecord', L.SOURCE_TABLE, null, record]));
          added += Math.min(L.CHUNK, u.records.length - i);
        }
      } catch (err) {
        if (!added) { try { await docApi.applyUserActions([['UpdateRecord', L.JOURNAL_TABLE, Number(journal.retValues[0]), { Annule: true }]]); } catch (ignored) { /* le lot reste listé, vide */ } }
        if (!added) throw err;
        throw new Error(`${plural(added, 'ligne est passée', 'lignes sont passées')} avant l\'arrêt (chargement annulable plus bas) : ${CoreUtils.failureReason(err, { what: 'chargement du fichier dans ' + L.SOURCE_TABLE, table: L.SOURCE_TABLE })}`);
      }
      let lotError = '';
      try { await docApi.applyUserActions([['AddRecord', L.LOTS_TABLE, null, L.newLotFields({ lot: u.lot, type: L.LOT_TYPE_ONESHOT, source: 'Fichier', fichier: u.name, recuLe: u.exporteLe, lignes: u.records.length })]]); }
      catch (err) { lotError = CoreUtils.failureReason(err, { what: 'enregistrement du lot', table: L.LOTS_TABLE }); }
      state.result = { kind: 'loaded', count: added, lot, lotId: u.lot, lotError };
      state.upload = null;
    } catch (err) {
      state.result = { kind: 'error', message: 'Chargement impossible : ' + (added ? err.message : CoreUtils.failureReason(err, { what: 'chargement du fichier dans ' + L.SOURCE_TABLE, table: L.SOURCE_TABLE })) };
      state.upload = null;
    }
    CoreGrist.invalidateTable(L.SOURCE_TABLE); CoreGrist.invalidateTable(L.JOURNAL_TABLE); CoreGrist.invalidateTable(L.LOTS_TABLE);
    await load();
  }

  // Vider la file d'attente (tout ce qui est reçu mais pas encore écrit) ou la remettre : confirmation avant tout retrait, rien n'est supprimé.
  function queueMenuHtml() {
    const q = K.queueSummary(state.rows, state.lots), removed = K.removedProjects(state.rows, state.lots);
    let html = '';
    if (state.clearing) {
      html += `<div class="ih-menu-confirm"><span class="ih-warn-inline">Vider la file d'attente (${plural(q.lots, 'envoi', 'envois')}, ${plural(q.projects, 'projet', 'projets')}) ?</span> ${confirmBtns(dangerBtn('id="ih-queue-clear-confirm"', 'Oui, vider'), keepBtn('id="ih-queue-clear-cancel"', 'Garder'))}</div>`;
    } else if (q.lots) {
      html += `<button type="button" class="ih-item" id="ih-queue-clear" title="Refuse les envois à valider : ils ne comptent plus (rien n'est supprimé, « Rétablir » les remet)">Vider la file d'attente<span class="ih-muted">${plural(q.lots, 'envoi', 'envois')}</span></button>`;
    }
    if (removed.length) html += `<button type="button" class="ih-item" id="ih-queue-unremove" title="Les projets retirés de la file reviennent dans le tableau">Remettre les projets retirés<span class="ih-muted">${removed.length}</span></button>`;
    return html;
  }

  // Bandeau d'état (une ligne) : cinq puces qui ouvrent un volet sur le côté, et les compteurs. Les écarts de l'export et « détail BO absent » sont dans
  // les puces Contrôles et Totaux ; les commandes dans le menu ⋯ Outils.
  // Le montant attribué des projets que le tableau affiche en ce moment (la puce choisie, avec les filtres) : « ce que représentent les projets à régler » en cliquant sur la puce.
  function amountSummary() {
    if (!state.table) return '';
    const shown = shownRows(), total = sumAmount(shown);
    return total ? `<span class="ih-amt-wrap"> · <button type="button" class="ih-amt-btn" data-ih-colmenu="amount" data-ih-from="summary" aria-haspopup="dialog" aria-expanded="${!!(state.colMenu && state.colMenu.col === 'amount' && state.colMenu.from === 'summary')}" title="${esc(`${euros(total)} attribués ${shownLabel(shown.length)} dans le tableau (somme des lignes d'UB Invest). Cliquer : rapprochement avec Grist (déjà dans Grist + absents de Grist = total d'UB Invest).`)}"><strong>${eurosShort(total)}</strong><span class="ih-wide-only"> attribués affichés</span> ▾</button></span>` : '';
  }
  function summaryHtml() {
    const long = `${state.lines.length} lignes de financement (dernière version, sur ${state.total} reçues${state.setAside ? `, ${state.setAside} d'envois mis de côté` : ''}${state.ignored ? `, ${state.ignored} sans N° OPE ignorées` : ''})`;
    // Le nombre de projets n'est qu'à un endroit (puce « Tous » et pied de page) : ici, seulement ce qui vient de l'export.
    const opes = state.entries.reduce((sum, e) => sum + e.opes.length, 0);
    return `<p class="ih-summary${state.draft.error ? ' has-warn' : ''}" title="${esc(long)}"><strong>${state.lines.length}</strong> ${state.lines.length > 1 ? 'lignes' : 'ligne'}<span class="ih-wide-only"> d'UB Invest</span> · <strong>${opes}</strong> <span class="ih-wide-only">N° </span>OPE${amountSummary()}${colViewNote()}${draftNoteHtml()}</p>`;
  }

  // Rangs OPE (08/12/2026, Antoine : « il a créé des OPE 2 sur des projets au lieu de prendre leur OPE 1, ça met le bazar partout ») : les projets dont une OPE est rangée deux fois, dont l'OPE 1 est vide
  // alors qu'un rang plus haut est rempli, ou dont l'OPE 1 n'a pas de N° OPE (« N° à venir ») alors qu'une OPE réelle est rangée plus haut (ImportRangs). Le volet est toujours là et liste CHAQUE contrôle
  // passé avec son résultat ; chaque projet trouvé porte son bouton, « Tout ranger » les règle d'un coup, en UN lot annulable.
  // Les lignes de Lignes_OPE créées par un import (journal : ajouts non annulés) ne servent qu'à choisir, entre plusieurs OPE réelles rangées plus haut, celle que l'import a créée : le repérage n'en dépend pas.
  const createdLignes = () => global.ImportRangs.createdBy(state.journal);
  function rangsFound() {
    if (!state.ctx || !global.ImportRangs) return { projects: [], count: 0 };
    if (state.rangsFor !== state.ctx || state.rangsJournal !== state.journal) { state.rangsFor = state.ctx; state.rangsJournal = state.journal; state.rangsFound = global.ImportRangs.analyse(state.ctx, { created: createdLignes() }); }
    return state.rangsFound;
  }
  function rangsHtml() {
    const found = rangsFound();
    // Toujours dans la rangée des puces, même à 0 (08/12/2026, Antoine : « où est-ce ? ») : sa présence dit que le contrôle a tourné et que ce widget est la bonne version.
    const total = state.ctx ? state.ctx.projects.length : 0;
    // Chaque contrôle passé est listé avec son résultat (Antoine, 08/12 12:29 : « Contrôlé sur 256 projets : aucune… » ne disait pas ce qui avait été regardé) : ✓ rien trouvé, ⚠ N projets.
    const controls = `<ul class="ih-checks" aria-label="Contrôles passés sur ${plural(total, 'projet', 'projets')} de Grist">${global.ImportRangs.CONTROLS.map(control => {
      const n = found.counts ? found.counts[control.kind] || 0 : 0;
      return `<li class="${n ? 'is-warn' : 'is-ok'}" data-ih-rangs-control="${control.kind}"><span aria-hidden="true">${n ? '⚠' : '✓'}</span> ${esc(control.label)} : <strong>${n ? plural(n, 'projet', 'projets') : 'aucun'}</strong></li>`;
    }).join('')}</ul><p class="ih-muted ih-rg-scope">Contrôlé sur ${plural(total, 'projet', 'projets')} de Grist.</p>`;
    if (!found.count) return boxHtml('rangs', 'Projets dont les OPE sont mal rangées', plural(0, 'projet', 'projets'), controls, false);
    const label = item => (!item.kinds.includes('dup') ? `Remettre en OPE ${item.fillRank}` : item.kinds.length > 1 ? 'Remettre en ordre' : 'Retirer le doublon');
    const opes = note => note.opes.map(ope => refOpe(ope.label, ope.id, 'ih-ctx-ope')).join(' ');
    const nameOf = item => CoreUtils.projectName(state.ctx.projectById.get(item.id)) || item.label;
    const rows = found.projects.map(item => `<tr><td>${refProject(esc(nameOf(item)), item.id, item.name)}</td>
      <td><ul class="ih-rg-list">${item.notes.map(note => `<li>${opes(note)} <span class="ih-faint">·</span> <span>${esc(note.text)}</span> <span class="ih-faint">· ${esc(note.action)}</span>${note.change ? `<span class="ih-chg"><b>${esc(note.change.label)}</b> <s class="ih-fd-was">${esc(note.change.before)}</s> <span class="ih-fd-new">${esc(note.change.after)}</span></span>` : ''}</li>`).join('')}</ul></td>
      <td>${Object.keys(item.fields).length ? `<button type="button" class="btn btn-secondary" data-ih-rangs="${item.id}"${offAttrs(state.writing ? 'Écriture en cours' : '')}>${label(item)}</button>`
        : `<button type="button" class="btn btn-secondary ih-ref" data-ih-open-project="${item.id}" title="Le widget ne peut pas choisir quel budget garder : ouvre la fiche pour en retirer un.">Ouvrir la fiche</button>`}</td></tr>`).join('');
    const bar = `<p class="ih-rg-bar"><span class="ih-muted">Un projet range ses OPE sans trou ni doublon, l'OPE 1 d'abord.</span> <button type="button" class="btn btn-primary" data-ih-rangs-all${offAttrs(state.writing ? 'Écriture en cours' : '')}>Tout ranger</button></p>`;
    return boxHtml('rangs', 'Projets dont les OPE sont mal rangées', plural(found.count, 'projet', 'projets'),
      `${controls}${bar}<div class="ih-money"><table class="ih-table"><thead><tr><th>${L.ACRONYM_LABEL}</th><th>Ce qui est mal rangé</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`, false);
  }
  // Remet en ordre les projets choisis (tous sans liste) : UNE écriture par projet, journalisée en un lot annulable (« Annuler ce lot » dans les lots écrits).
  async function fixRangs(ids) {
    if (state.writing || state.phase !== 'ready' || !state.ctx || !global.ImportRangs) return;
    const plan = global.ImportRangs.plan(state.ctx, ids, { created: createdLignes() });
    if (!plan.actionCount) { state.result = { kind: 'info', message: 'Rien à remettre en ordre : ces projets sont déjà à jour.' }; render(); return; }
    state.writing = true; render();
    let result = null, failure = '';
    try {
      await ensureJournal();
      result = await L.execute(plan, io());
      if (result.error) failure = CoreUtils.failureReason(result.error, { what: 'remise en ordre des OPE', table: 'Projets' });
    } catch (err) { failure = CoreUtils.failureReason(err, { what: 'remise en ordre des OPE', table: 'Projets' }); }
    state.writing = false;
    if (failure) { state.result = { kind: 'error', message: 'Remise en ordre impossible : ' + failure }; render(); return; }
    state.result = { kind: 'info', message: `✓ ${plural(plan.actionCount, 'projet remis en ordre', 'projets remis en ordre')} (lot ${result.lot}, annulable plus bas, dans les lots écrits).` };
    CoreGrist.invalidateTable(L.JOURNAL_TABLE); CoreGrist.invalidateTable('Projets'); CoreGrist.invalidateTable('Lignes_OPE');
    await load();
    notifyChanged();
  }

  // « Remettre en ordre » depuis le Contrôle de gestion (Antoine, 10/12/2026, « 24h de l'innovation mars 2027 » : budget en OPE 1, ligne OPE-2026-0673 en OPE 2) : le même plan que « Tout ranger » de l'import
  // (ImportRangs.plan), UN lot annulable, sans ouvrir ni fenêtre ni fiche. `ids` : les projets à ranger. Rend { ok, message, lot, written } ; un projet déjà en ordre n'est pas réécrit.
  async function fixRangsNow(ids) {
    if (!state.writing && state.phase !== 'ready') await load(); // le contrôle n'a pas forcément ouvert l'import
    if (state.writing || state.phase !== 'ready') return { ok: false, message: 'L\'import est occupé : réessaie dans un instant.' };
    if (!state.ctx || !global.ImportRangs) return { ok: false, message: 'Les projets de Grist ne sont pas lus : réessaie dans un instant.' };
    const plan = global.ImportRangs.plan(state.ctx, ids, { created: createdLignes() });
    if (!plan.actionCount) return { ok: true, message: 'Rien à remettre en ordre : ces projets sont déjà à jour.', written: 0 };
    state.writing = true;
    let result = null, failure = '';
    try {
      await ensureJournal();
      result = await L.execute(plan, io());
      if (result.error) failure = CoreUtils.failureReason(result.error, { what: 'remise en ordre des OPE', table: 'Projets' });
    } catch (err) { failure = CoreUtils.failureReason(err, { what: 'remise en ordre des OPE', table: 'Projets' }); }
    state.writing = false;
    if (failure) { state.result = { kind: 'error', message: 'Remise en ordre impossible : ' + failure }; render(); return { ok: false, message: failure }; }
    CoreGrist.invalidateTable(L.JOURNAL_TABLE); CoreGrist.invalidateTable('Projets'); CoreGrist.invalidateTable('Lignes_OPE');
    const message = `✓ ${plural(plan.actionCount, 'projet remis en ordre', 'projets remis en ordre')} (lot ${result.lot}, annulable dans l'import).`;
    state.result = { kind: 'info', message };
    await load();
    notifyChanged();
    return { ok: true, message, lot: result.lot, written: plan.actionCount };
  }

  // « Prolongation sans projet parent » (Antoine, 14/12/2026 : « j'ai un projet qui n'a que deux prolongations, et pas de projet parent renseigné ni même créé ») : TOUT DE SUITE, sans fenêtre, comme les autres
  // correctifs du contrôle. `spec` : { ids, parentId } rattache les lignes à un projet qui existe ; { ids, create: true } crée d'abord le projet initial (titre complet, acronyme et programme des prolongations) puis le
  // leur donne pour parent. Une écriture de Projets par ligne, la valeur d'avant gardée au journal : un lot annulable (« Annuler ce lot » dans les lots écrits). Rien d'autre n'est touché : le Type n'est jamais
  // changé. Rend { ok, message, lot, written } ou { ok: false, message, cannotWrite? } avec la raison exacte (`cannotWrite` : colonne en formule ou absente, seul cas où la fiche s'ouvre).
  async function fixParentNow(spec) {
    if (!state.writing && state.phase !== 'ready') await load(); // le contrôle n'a pas forcément ouvert l'import
    if (state.writing || state.phase !== 'ready') return { ok: false, message: 'L\'import est occupé : réessaie dans un instant.' };
    if (!state.ctx || !global.ParentCheck) return { ok: false, message: 'Les projets de Grist ne sont pas lus : réessaie dans un instant.' };
    const built = global.ParentCheck.plan(state.tables.Projets || [], spec || {}, (table, fields) => L.writable(state.ctx, table, fields));
    if (built.nothing) return { ok: true, message: built.error, written: 0 };
    if (built.error) return { ok: false, message: built.error, cannotWrite: !!built.cannotWrite };
    state.writing = true;
    let result = null, failure = '';
    try {
      await ensureJournal();
      result = await L.execute({ phase0: [], phase1: built.phase1, phase2: built.phase2 }, io());
      if (result.error) failure = CoreUtils.failureReason(result.error, { what: 'rattachement au projet parent', table: 'Projets' });
    } catch (err) { failure = CoreUtils.failureReason(err, { what: 'rattachement au projet parent', table: 'Projets' }); }
    state.writing = false;
    if (failure) { state.result = { kind: 'error', message: 'Rattachement impossible : ' + failure }; render(); return { ok: false, message: failure }; }
    CoreGrist.invalidateTable(L.JOURNAL_TABLE); CoreGrist.invalidateTable('Projets');
    const lines = plural(built.count, 'ligne', 'lignes');
    const message = built.created
      ? `✓ Projet initial « ${built.parentName} » créé et ${lines} rattachée${built.count > 1 ? 's' : ''} (lot ${result.lot}, annulable dans l'import). Il reste à compléter dans sa fiche : porteur, budget…`
      : `✓ « ${built.label} » : ${lines} rattachée${built.count > 1 ? 's' : ''} à « ${built.parentName} » (lot ${result.lot}, annulable dans l'import).`;
    state.result = { kind: 'info', message };
    await load();
    notifyChanged();
    return { ok: true, message, lot: result.lot, written: built.count };
  }

  function stripHtml() {
    const issues = state.issues.length, blocked = state.table.rows.filter(r => r.match.status === 'blocked').length;
    return `<div class="ih-strip">${envoisHtml()}${montantsHtml()}`
      + boxHtml('checks', 'Contrôles d\'UB Invest', issues ? plural(issues, 'écart', 'écarts') + (blocked ? ` · ${plural(blocked, 'projet écarté', 'projets écartés')}` : '') : '7 sur 7 réussis', checksHtml(), false)
      + boxHtml('totals', 'Contrôle des totaux : UB Invest / BO', state.totals && state.totals.available ? (state.totals.gaps ? plural(state.totals.gaps, 'écart', 'écarts') : 'concordants') : 'détail BO absent', totalsHtml(), false)
      + rangsHtml()
      + boxHtml('legende', 'Couleurs', '', legendHtml(), false) + formHtml() + (global.ImportCorrespondancesUI ? global.ImportCorrespondancesUI.boxHtml(boxHtml) : '') + summaryHtml() + '</div>';
  }

  // La bulle du bilan est posée après le dessin de la page (position fixe : elle ne change la hauteur de rien).
  function render() {
    renderBody();
    const root = $('ih-root'), pop = root ? bilanPopHtml() : '';
    if (pop) { root.insertAdjacentHTML('beforeend', pop); placeBilanPop(); }
    const colPop = root ? colPopHtml() : '';
    if (colPop) { root.insertAdjacentHTML('beforeend', colPop); placeColPop(); }
  }
  function renderBody() {
    const root = $('ih-root');
    if (!root) return;
    // Le mode réduit ne s'applique qu'au tableau (c'est lui qui porte le bouton pour en sortir).
    const view = $('view-import-historique');
    if (view) view.classList.toggle('is-compact', !!state.compact && state.phase === 'ready' && !!state.total && state.tab !== 'bo');
    if (state.phase === 'loading' || state.phase === 'idle') { root.innerHTML = '<p class="ih-empty" role="status">Lecture du journal et des projets…</p>'; return; }
    if (state.phase === 'missing') {
      root.innerHTML = `${plainHeaderHtml()}
        <div class="ih-empty"><p><strong>La table ${L.SOURCE_TABLE} n'existe pas encore dans ce document.</strong></p><p class="ih-muted">Elle est créée une fois côté Grist (colonnes d'UB Invest, puis un formulaire publié) : voir le dossier export-financier. Quand elle contient les lignes d'UB Invest, rouvre cette page.</p><button type="button" class="btn btn-secondary" id="ih-reload">Relire</button></div>`;
      return;
    }
    if (state.phase === 'error') {
      // Écriture faite, relecture impossible : on le dit AVEC le retour de l'écriture (« ✓ écrit, lot … ») plutôt que d'effacer l'un par l'autre.
      const written = state.result && state.result.kind === 'written' && state.result.value && !state.result.value.error
        ? `<div class="ih-banner is-warn" role="status"><b>✓ Écrit dans Grist</b> (lot ${esc(state.result.value.lot)}), mais Grist n'a pas pu être relu ensuite : ${esc(state.error)} <button type="button" class="btn btn-secondary" id="ih-reload">Réessayer</button></div>` : '';
      root.innerHTML = `${plainHeaderHtml()}${written || `<div class="ih-empty ih-banner is-error" role="alert">${esc(state.error)} <button type="button" class="btn btn-secondary" id="ih-reload">Réessayer</button></div>`}`;
      return;
    }
    if (!state.total) {
      const busy = state.upload && state.upload.phase !== 'error';
      if (state.tab === 'bo') { root.innerHTML = (state.embed ? '' : headerHtml()) + resultHtml() + detailHtml() + lotsHtml('bo'); return; }
      root.innerHTML = `${headerHtml()}${preparedHtml()}${resultHtml()}${uploadHtml()}${formHtml()}
        ${busy ? '' : `<div class="ih-empty"><p><strong>Charge le fichier Excel d'UB Invest</strong></p><p class="ih-muted">Choisis le fichier d'UB Invest de tous les projets. Il est lu ici, dans ton navigateur, et ses lignes sont ajoutées à Grist. Tu verras ensuite un tableau, une ligne par projet, pour tout vérifier avant d'écrire.</p><button type="button" class="btn btn-primary" id="ih-pick">Choisir le fichier Excel</button><p class="ih-muted">Les lignes arrivent autrement (formulaire) ? <button type="button" class="ih-link" id="ih-reload">Relire</button></p></div>`}${lotsHtml()}`;
      return;
    }
    if (state.tab === 'bo') { root.innerHTML = (state.embed ? '' : headerHtml()) + resultHtml() + detailHtml() + lotsHtml('bo'); return; }
    const t = state.table;
    const grid = root.querySelector('.ih-grid'), scrollLeft = grid ? grid.scrollLeft : 0, scrollTop = grid ? grid.scrollTop : 0;
    // Ligne d'un dossier dans un autre écran (embedRow) : seulement le tableau (une ligne), la barre d'actions, le panneau d'édition et la bulle.
    root.innerHTML = state.embed ? tableHtml() + embedResultHtml() + actionsHtml() + editPanelHtml() + bubbleHtml()
      : barHtml() + uploadHtml() + resultHtml() + stripHtml() + tableHtml() + actionsHtml() + lotsHtml('ubinvest') + preparedHtml() + editPanelHtml() + bubbleHtml();
    const newGrid = root.querySelector('.ih-grid');
    if (newGrid) { newGrid.scrollLeft = scrollLeft; newGrid.scrollTop = scrollTop; }
    if (global.ImportRattachementsUI) global.ImportRattachementsUI.afterRender(root);
    if (global.ImportCorrespondancesUI) global.ImportCorrespondancesUI.afterRender(root);
    if (editPanel()) openedEditPanel();
    if (bubbleEl()) placeBubble();
    else if (state._refocus) { const el = $(state._refocus); if (el) { el.focus(); try { el.setSelectionRange(el.value.length, el.value.length); } catch (err) { /* champ sans sélection */ } } }
    state._refocus = null;
  }

  // ----------------------------------------------------------------------------------------------------------
  // Actions
  // ----------------------------------------------------------------------------------------------------------

  async function ensureJournal() {
    await CoreGrist.ensureTable(L.JOURNAL_TABLE, L.JOURNAL_COLUMNS);
    await CoreGrist.ensureColumns(L.JOURNAL_TABLE, L.JOURNAL_COLUMNS);
  }
  const io = () => ({
    apply: async actions => (await CoreGrist.gristInstance.docApi.applyUserActions(actions)).retValues,
    addJournal: rows => CoreGrist.gristInstance.docApi.applyUserActions(rows.map(row => ['AddRecord', L.JOURNAL_TABLE, null, row])),
    now: () => new Date()
  });
  function notifyChanged() { try { global.dispatchEvent(new CustomEvent('project-created', { detail: { source: 'import' } })); } catch (err) { /* aucun écouteur */ } notifyEmbed(); }

  // Écriture réussie : les lots du tableau passent en « Valide » (photo du contrôle, lien vers le lot du journal annulable).
  async function validateLots(table, result) {
    const lots = Array.from(new Set(state.lines.map(line => line.Lot).filter(Boolean)));
    // Lignes disparues : dans le dernier envoi validé, pas dans le plus récent (elles restent comptées, avec leur ancienne version).
    const reference = K.referenceLot(state.lots), newest = lots.slice().sort().pop();
    const gone = reference && newest && !lots.includes(reference) ? K.compareLots(K.rowsOfLot(state.rows, newest), K.rowsOfLot(state.rows, reference)).gone.length : 0;
    const actions = L.planLotValidation(state.lots, { lots, counts: { add: table.add, mod: table.mod, same: table.same, left: table.left + table.leftLater, gone }, journalLot: result.lot, now: new Date() });
    if (actions.length) await CoreGrist.gristInstance.docApi.applyUserActions(actions);
    CoreGrist.invalidateTable(L.LOTS_TABLE);
  }

  // OPE 2 à 4 (24/11/2026) : leurs colonnes de Projets sont créées par le widget, comme à l'enregistrement d'un projet à plusieurs OPE.
  // Rend la liste des colonnes créées (vide quand le plan n'écrit que l'OPE 1 ou que les colonnes existent déjà).
  async function ensureSlotColumns(plan) {
    if (!global.CoreOpes) return [];
    // Totaux de Projets (formules Grist) sur 2029 et les OPE 2 à 4 existantes (js/core/ope-totals.js), même quand l'import n'écrit que l'OPE 1 ; au mieux.
    if (!plan.neededRank || plan.neededRank < 2) { if (global.CoreOpeTotals) await global.CoreOpeTotals.adaptAndNotify(1); return []; }
    const describe = col => (CoreGrist.getColumnDescription && CoreGrist.getColumnDescription('Projets', col)) || '';
    const missing = global.CoreOpes.missingColumns(CoreGrist.knownColumns('Projets'), plan.neededRank, describe);
    const which = plan.neededRank > 2 ? `des OPE 2 à ${plan.neededRank}` : 'de l\'OPE 2';
    if (missing.length) {
      try { await CoreGrist.ensureColumns('Projets', missing); }
      catch (error) {
        throw Object.assign(new Error(`les colonnes ${which} n'ont pas pu être créées dans la table Projets (${error.message}). Rien n'a été écrit.`),
          { cause: error, gristAccess: { op: 'write', table: 'Projets', columns: missing.map(col => col.id), what: `création des colonnes ${which} dans Projets` } });
      }
    }
    await global.CoreOpes.ensureDisplays(plan.neededRank); // colonne affichée des colonnes référence des OPE 2 à 4 (jamais bloquant)
    // Totaux de Projets (formules Grist) additionnés sur les OPE 2 à 4 existantes (js/core/ope-totals.js) ; au mieux, ne bloque jamais l'import.
    if (global.CoreOpeTotals) await global.CoreOpeTotals.adaptAndNotify(plan.neededRank);
    return missing.map(col => col.id);
  }

  // Montants (24/11/2026) : leurs colonnes de Lignes_OPE sont créées par le widget juste avant d'écrire (colonnes simples, aucune formule).
  async function ensureAmountColumns(plan) {
    if (!plan.neededAmounts) return [];
    const known = CoreGrist.knownColumns('Lignes_OPE');
    const missing = L.AMOUNT_COLUMNS.filter(col => !known || !known.has(col.id));
    if (!missing.length) return [];
    try { await CoreGrist.ensureColumns('Lignes_OPE', missing); }
    catch (error) {
      throw Object.assign(new Error(`les colonnes des montants n'ont pas pu être créées dans la table Lignes_OPE (${error.message}). Rien n'a été écrit.`),
        { cause: error, gristAccess: { op: 'write', table: 'Lignes_OPE', columns: missing.map(col => col.id), what: 'création des colonnes de montants dans Lignes_OPE' } });
    }
    return missing.map(col => col.id);
  }

  // Libellé et ligne budgétaire (15/12/2026) : deux colonnes TEXTE de Lignes_OPE, créées par le widget juste avant d'écrire si elles n'existent pas (une colonne `Libelle_Operation_IGEO` déjà là est reprise telle quelle).
  async function ensureInfoColumns(plan) {
    if (!plan.neededInfo) return [];
    const known = CoreGrist.knownColumns('Lignes_OPE');
    const missing = L.INFO_COLUMNS.filter(col => !known || !known.has(col.id));
    if (!missing.length) return [];
    try { await CoreGrist.ensureColumns('Lignes_OPE', missing); }
    catch (error) {
      throw Object.assign(new Error(`les colonnes « ${missing.map(col => col.label).join(' » et « ')} » n'ont pas pu être créées dans la table Lignes_OPE (${error.message}). Rien n'a été écrit.`),
        { cause: error, gristAccess: { op: 'write', table: 'Lignes_OPE', columns: missing.map(col => col.id), what: 'création des colonnes de libellé et de ligne budgétaire dans Lignes_OPE' } });
    }
    return missing.map(col => col.id);
  }

  // « Reversé à » (30/11/2026) : sa colonne de Lignes_OPE (Ref:Structures, colonne affichée Acronyme) est créée par le widget juste avant d'écrire.
  async function ensureReverseColumn(plan) {
    if (!plan.neededReverse) return [];
    const known = CoreGrist.knownColumns('Lignes_OPE');
    if (known && known.has(L.REVERSE_COLUMN)) return [];
    try { await CoreGrist.ensureColumns('Lignes_OPE', [L.reverseColumnDef()]); }
    catch (error) {
      throw Object.assign(new Error(`la colonne « Reversé à » n'a pas pu être créée dans la table Lignes_OPE (${error.message}). Rien n'a été écrit.`),
        { cause: error, gristAccess: { op: 'write', table: 'Lignes_OPE', columns: [L.REVERSE_COLUMN], what: 'création de la colonne « Reversé à » dans Lignes_OPE' } });
    }
    return [L.REVERSE_COLUMN];
  }

  // Bailleur (30/11/2026) : la colonne « Bailleur » de Lignes_OPE est une liste de références vers la table Grands programmes (colonne affichée Nom) ; le widget la crée juste avant d'écrire.
  // Créée d'abord comme liste de choix (15:21, avant la demande d'Antoine : « le typage prend le nom de la table Grands programmes ») : elle est alors CONVERTIE, et ses valeurs
  // (les noms déjà notés) sont relues avant, puis réécrites en références. Rend { created, converted, lost }.
  const choiceNamesOf = value => (Array.isArray(value) ? value.filter((item, i) => typeof item === 'string' && item && !(i === 0 && item === 'L')) : typeof value === 'string' && value ? value.split(',').map(item => item.trim()).filter(Boolean) : []);
  const CONVERTIBLE_TYPES = ['ChoiceList', 'Choice', 'Text'];
  async function ensureBailleurColumn(plan) {
    const none = { created: false, converted: 0, lost: [] };
    const known = CoreGrist.knownColumns('Lignes_OPE'), def = L.bailleurColumnDef(), type = (CoreGrist.columnTypes('Lignes_OPE') || {})[L.BAILLEUR_COLUMN];
    // Une colonne « Bailleur » d'avant (liste de choix) est convertie à la première écriture, même si ce lot n'a aucun bailleur à noter : le typage est celui de Grands programmes.
    const legacy = !!state.ctx && state.ctx.withBailleur && !!known && known.has(L.BAILLEUR_COLUMN) && !!type && CONVERTIBLE_TYPES.includes(type);
    if (!plan.neededBailleur && !legacy) return none;
    const fail = (what, error) => Object.assign(new Error(`${what} (${error.message}). Rien n'a été écrit.`), { cause: error, gristAccess: { op: 'write', table: 'Lignes_OPE', columns: [L.BAILLEUR_COLUMN], what } });
    if (!known || !known.has(L.BAILLEUR_COLUMN)) {
      try { await CoreGrist.ensureColumns('Lignes_OPE', [def]); }
      catch (error) { throw fail('la colonne « Bailleur » n\'a pas pu être créée dans la table Lignes_OPE', error); }
      return Object.assign({}, none, { created: true });
    }
    if (!type || type === def.type) return none;
    if (!CONVERTIBLE_TYPES.includes(type)) throw fail(`la colonne « Bailleur » de Lignes_OPE est de type ${type} : changez-la en liste de références vers Grands programmes (ou supprimez-la, le widget la recréera)`, new Error('type inattendu'));
    // Colonne d'avant (liste de choix) : noms relus, colonne convertie, puis références réécrites ; un nom absent de Grands programmes est perdu (et dit).
    const rows = (state.tables.Lignes_OPE || []).map(row => ({ id: Number(row.id), names: choiceNamesOf(row[L.BAILLEUR_COLUMN]) })).filter(row => row.names.length);
    try { await CoreGrist.convertColumn('Lignes_OPE', L.BAILLEUR_COLUMN, def); }
    catch (error) { throw fail('la colonne « Bailleur » n\'a pas pu être convertie en liste de Grands programmes', error); }
    const lost = [], actions = [];
    rows.forEach(row => {
      const ids = row.names.map(name => { const gp = state.ctx.grands.byN.get(L.normalize(name)); if (!gp) lost.push(name); return gp ? gp.id : 0; }).filter(Boolean);
      actions.push(['UpdateRecord', 'Lignes_OPE', row.id, { [L.BAILLEUR_COLUMN]: ['L', ...Array.from(new Set(ids))] }]);
    });
    try { for (let start = 0; start < actions.length; start += 200) await CoreGrist.gristInstance.docApi.applyUserActions(actions.slice(start, start + 200)); }
    catch (error) { throw fail('les bailleurs déjà notés n\'ont pas pu être reportés dans la colonne convertie', error); }
    return { created: false, converted: rows.length, lost: Array.from(new Set(lost)) };
  }

  // « Sans masse » (10/12/2026) : les colonnes `c{année}_M00_Sans_masse[_rang]` de Projets que ce plan écrit et qui n'existent pas encore sont créées juste avant d'écrire (Numeric, avec leur bulle d'aide).
  async function ensureShareColumns(plan) {
    const needed = (plan && plan.neededShare) || [];
    if (!needed.length || !global.CoreOpes) return [];
    const known = projectColumnSet();
    const missing = needed.filter(item => !known || !known.has(item.column)).map(item => global.CoreOpes.noMassDefinition(item.rank, item.year));
    if (!missing.length) return [];
    try { await CoreGrist.ensureColumns('Projets', missing); }
    catch (error) {
      throw Object.assign(new Error(`les colonnes « sans masse » n'ont pas pu être créées dans la table Projets (${error.message}). Rien n'a été écrit.`),
        { cause: error, gristAccess: { op: 'write', table: 'Projets', columns: missing.map(col => col.id), what: 'création des colonnes « sans masse » dans Projets' } });
    }
    return missing.map(col => col.id);
  }

  // Description et commentaire finance d'UB Invest (30/11/2026) : leurs deux colonnes de Projets sont créées par le widget juste avant d'écrire (texte simple, avec une bulle d'aide).
  async function ensureTextColumns(plan) {
    if (!plan.neededTexts) return [];
    const known = CoreGrist.knownColumns('Projets');
    const missing = L.TEXT_COLUMNS.filter(col => !known || !known.has(col.id)).map(({ key, ...column }) => column);
    if (!missing.length) return [];
    try { await CoreGrist.ensureColumns('Projets', missing); }
    catch (error) {
      throw Object.assign(new Error(`les colonnes de la description et du commentaire UB Invest n'ont pas pu être créées dans la table Projets (${error.message}). Rien n'a été écrit.`),
        { cause: error, gristAccess: { op: 'write', table: 'Projets', columns: missing.map(col => col.id), what: 'création des colonnes de la description et du commentaire UB Invest dans Projets' } });
    }
    return missing.map(col => col.id);
  }

  // Correspondances retenues (04/12/2026) : la colonne « Noms UB Invest » des tables Programmes, Structures et Instances (texte simple) est créée par le widget juste avant d'écrire.
  async function ensureAliasColumns(plan) {
    const created = [];
    for (const table of plan.neededAliases || []) {
      const known = CoreGrist.knownColumns(table);
      if (known && known.has(L.ALIAS_COLUMN)) continue;
      try { await CoreGrist.ensureColumns(table, [global.ImportCorrespondances.columnDef()]); }
      catch (error) {
        throw Object.assign(new Error(`la colonne « Noms UB Invest » n'a pas pu être créée dans la table ${table} (${error.message}). Rien n'a été écrit.`),
          { cause: error, gristAccess: { op: 'write', table, columns: [L.ALIAS_COLUMN], what: `création de la colonne des correspondances dans ${table}` } });
      }
      created.push(table);
    }
    return created;
  }

  // Statut proposé (30/11/2026) : la liste de choix de Projets.Statut_operationnel_projet n'avait pas la valeur que l'import fabrique. Comme la modale d'un projet,
  // le widget l'ajoute à la liste avant d'écrire (les autres choix et leurs couleurs restent). Rend { added, failed } ; un refus de Grist (droits) ne bloque pas l'écriture :
  // la valeur s'écrit quand même, et le message dit qu'il faut l'ajouter à la main.
  async function ensureStatusChoices(plan) {
    const wanted = plan.neededChoices || [];
    if (!wanted.length) return { added: [], failed: [] };
    const have = CoreGrist.columnChoices('Projets', 'Statut_operationnel_projet');
    const missing = wanted.filter(value => !have.includes(value));
    if (!missing.length) return { added: [], failed: [] };
    try { await CoreGrist.ensureChoices('Projets', 'Statut_operationnel_projet', have.concat(missing)); } catch (err) { console.warn('Statut du projet : liste de choix non mise à jour', err.message); }
    const now = CoreGrist.columnChoices('Projets', 'Statut_operationnel_projet');
    return { added: missing.filter(value => now.includes(value)), failed: missing.filter(value => !now.includes(value)) };
  }

  // Décisions qui font CRÉER un projet : une fois écrit, le projet existe ; garder la décision le recréerait à la relecture (voir write()).
  const CREATING_MODES = ['new', 'child'];

  // ----------------------------------------------------------------------------------------------------------
  // Bilan de l'écriture (30/11/2026, Antoine : « je n'ai pas de bilan… que quand ça reload ça me fasse un feedback des ajouts, réussite, échec, soucis en plus »).
  // Construit APRÈS la relecture de Grist (ImportHistoriqueLogic.buildBilan) : chaque projet écrit doit revenir « déjà à jour », ses montants doivent être dans Lignes_OPE ;
  // sinon la cause est dite. Gardé dans ce navigateur (une préférence d'affichage, rien à écrire dans Grist) : il se retrouve après un rechargement, jusqu'à la croix ou la
  // prochaine écriture.
  // ----------------------------------------------------------------------------------------------------------
  const BILAN_KEY = 'suiviProjetInnovationS:importBilan';
  function readBilan() { try { const raw = JSON.parse(CoreUtils.storageGet(BILAN_KEY) || 'null'); return raw && raw.v === 1 ? raw : null; } catch (err) { return null; } }
  function saveBilan(bilan) { try { if (bilan) CoreUtils.storageSet(BILAN_KEY, JSON.stringify(bilan)); else CoreUtils.storageRemove(BILAN_KEY); } catch (err) { /* stockage bloqué : le bilan reste affiché jusqu'au rechargement */ } }
  function makeBilan(tableBefore, plan) {
    const r = state.result;
    if (!r || !state.table || state.phase !== 'ready' || (r.kind !== 'written' && r.kind !== 'error')) return;
    try {
      const bilan = L.buildBilan({ plan, tableBefore, tableAfter: state.table, result: r.kind === 'written' ? r.value : null, error: r.kind === 'error' ? r.message : '' });
      if (r.kind === 'written' && r.value.error) bilan.error = CoreUtils.failureReason(r.value.error, { what: 'écriture dans ' + L.SOURCE_TABLE, table: L.SOURCE_TABLE });
      if (r.kind === 'written') bilan.notes = writeNotes(r.value);
      state.bilan = bilan; state.bilanOpen = false; state.bilanPop = r.kind === 'written' && !state.embed; saveBilan(bilan); // une écriture ouvre la bulle d'elle-même ; une erreur se lit dans son bandeau

    } catch (err) { console.warn('Import : bilan de l\'écriture impossible :', err); }
    render();
  }
  const clockFr = iso => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); };
  const moneyFr = value => (typeof value === 'number' ? money(value) : esc(String(value)));
  // Le bilan, en bulle (30/11/2026, Antoine : « le fond c'est bien le bilan que l'on voulait mais la forme… à faire plus sérieusement propre » et « cet élément prend de la place en haut :
  // à minima le volet repliable, peut-être une bulle “dernières actions” dans le bandeau de filtre »). Une puce « Dernière écriture » dans la barre de filtres (aucune ligne de plus), qui ouvre
  // une bulle flottante : en-tête court, quatre compteurs, quelques vérifications d'une ligne, ce qui a été préparé dans Grist, puis le détail par projet replié. Elle s'ouvre toute seule après
  // une écriture ; ensuite elle se retrouve d'un clic (même après un rechargement de la page).
  const bilanTone = b => (b.error ? 'is-error' : b.problems.length ? 'is-warn' : 'is-ok');
  function bilanPillHtml() {
    const b = state.tab === 'ubinvest' ? state.bilan : null;
    if (!b) return '';
    const glyph = b.error ? '✕' : b.problems.length ? '⚠' : '✓';
    const hint = b.error ? 'écriture non terminée' : b.problems.length ? 'à vérifier' : 'tout est à jour';
    return `<button type="button" class="btn btn-secondary ih-last ${bilanTone(b)}${state.bilanPop ? ' is-on' : ''}" data-ih-bilan-pop aria-haspopup="dialog" aria-expanded="${!!state.bilanPop}" title="${esc(`Bilan de la dernière écriture (${clockFr(b.at)}) : ${hint}`)}"><span class="ih-last-dot" aria-hidden="true">${glyph}</span> Dernière écriture</button>`;
  }
  const bilanPopEl = () => $('ih-bilan-pop');
  function bilanPopHtml() {
    const b = state.tab === 'ubinvest' && state.bilanPop ? state.bilan : null;
    if (!b) return '';
    const m = b.made, written = b.problems.filter(p => p.kind === 'ecrit'), fresh = b.problems.filter(p => p.kind === 'nouveau');
    const badge = b.error ? (m ? 'Écriture interrompue' : 'Écriture impossible') : b.problems.length ? '⚠ Écrit, à vérifier' : '✓ Écrit';
    const tile = (n, one, many, always) => (n || always ? `<div class="ih-kpi${n ? '' : ' is-zero'}"><b>${n}</b> <span>${n > 1 ? many : one}</span></div>` : '');
    const kpis = m ? tile(m.projetsCrees, 'projet créé', 'projets créés', true) + tile(m.projetsCompletes, 'projet complété', 'projets complétés', true) + tile(m.opesCreees, 'ligne OPE créée', 'lignes OPE créées', true) + tile(m.opesCompletees, 'ligne OPE complétée', 'lignes OPE complétées', true)
      + tile(m.bailleursEcrits, 'bailleur noté', 'bailleurs notés') + tile(m.grandsCrees, 'grand programme ajouté', 'grands programmes ajoutés') + tile(m.seancesCreees, 'séance créée', 'séances créées') + tile(m.decisionsCreees, 'décision créée', 'décisions créées') + tile(m.decisionsRattachees, 'décision reliée', 'décisions reliées') + tile(m.instancesRattachees, 'instance rattachée', 'instances rattachées') + tile(m.reversesEcrits, 'reversé à noté', 'reversés à notés') : '';
    const check = (ok, html) => `<li class="${ok ? 'is-ok' : 'is-warn'}"><span class="ih-chk" aria-hidden="true">${ok ? '✓' : '⚠'}</span><span>${html}</span></li>`;
    const checks = [];
    if (b.written) checks.push(written.length ? check(false, `Relu depuis Grist : <b>${b.clean} sur ${b.written}</b> projets écrits sont « déjà à jour », <b>${plural(written.length, 'ne l\'est pas', 'ne le sont pas')}</b>.`)
      : check(true, `Relu depuis Grist : <b>${b.written > 1 ? `les ${b.written} projets écrits sont` : 'le projet écrit est'}</b> bien « déjà à jour ».`));
    if (fresh.length) checks.push(check(false, `<b>${plural(fresh.length, 'autre projet est devenu', 'autres projets sont devenus')} « à régler »</b> sans avoir été écrit${fresh.length > 1 ? 's' : ''}.`));
    if (b.montants && b.montants.ecrits) checks.push(check(!b.montants.absents, (b.montants.absents ? `<b>Montants : ${plural(b.montants.absents, 'N° OPE sans', 'N° OPE sans')} ses montants dans Lignes_OPE</b> après l'écriture.` : `Montants : ${plural(b.montants.verifies, 'N° OPE retrouvé', 'N° OPE retrouvés')} dans Lignes_OPE.`)
      + ` <span class="ih-q" tabindex="0" role="img" aria-label="Où sont les montants ?" title="Dans la table Lignes_OPE (une ligne par N° OPE) : « Montant attribué », « Attribué ${CoreYears.FIRST} » à « Attribué ${CoreYears.LAST} », « Consommé AE », « Total CP consommé », « Disponible AE », « Disponible CP » et « Données UB Invest au ». Ils ne sont pas copiés dans Projets.">?</span>`));
    checks.push(check(!b.left, b.left ? `<b>${plural(b.left, 'projet reste à régler', 'projets restent à régler')}</b> sur ${b.total}.` : `Plus aucun projet à régler sur ${b.total}.`));
    const notes = (b.notes || []).map(note => `<li class="${note.warn ? 'is-warn' : ''}">${esc(note.text)}</li>`).join('');
    const problems = b.problems.map(p => `<li><b>${esc(p.name)}</b> <span class="ih-muted">(${p.kind === 'ecrit' ? 'écrit, mais pas relu à l\'identique' : 'devenu à régler, non écrit'})</span> : ${esc(p.cause)}</li>`);
    const items = (b.items || []).map(it => `<li><b>${esc(it.name)}</b> : ${[it.projet ? `projet ${it.projet}` : '', it.opesCreees ? plural(it.opesCreees, 'ligne OPE créée', 'lignes OPE créées') : '', it.opesCompletees ? plural(it.opesCompletees, 'ligne OPE complétée', 'lignes OPE complétées') : ''].filter(Boolean).join(', ') || 'rien à écrire'}${it.ok ? '' : ' ⚠'}`
      + `${it.montants.map(mt => `<br><span class="ih-muted">${esc(mt.ope)} : ${mt.valeurs.map(([label, value]) => `${esc(label)} ${moneyFr(value)}`).join(' · ')}</span>`).join('')}</li>`);
    const detail = items.length ? `<div class="ih-pop-more"><button type="button" class="ih-linkbtn" data-ih-bilan-detail aria-expanded="${!!state.bilanOpen}">Projets écrits (${b.written}) · ${state.bilanOpen ? 'réduire' : 'voir le détail'}</button>`
      + `${state.bilanOpen ? `<div class="ih-bilan-detail"><ul class="ih-bilan-list">${items.join('')}</ul>${b.itemsCut ? `<p class="ih-muted">… et ${b.itemsCut} autres.</p>` : ''}</div>` : ''}</div>` : '';
    return `<div class="ih-banner ih-bilan ih-pop ${bilanTone(b)}" id="ih-bilan-pop" role="dialog" aria-label="Dernière écriture">`
      + `<div class="ih-pop-head"><div class="ih-pop-title"><h3>Dernière écriture</h3><span class="ih-pop-badge">${badge}</span></div><button type="button" class="ih-drawer-x" data-ih-bilan-close aria-label="Fermer">✕</button></div>`
      + `<p class="ih-pop-sub">${esc(clockFr(b.at))} · lot ${esc(b.lot)}${b.made ? ' · journal enregistré' : ''}</p>`
      + `${b.error ? `<p class="ih-pop-error"><b>${m ? 'Interrompue' : 'Impossible'} :</b> ${esc(b.error)}${m ? '' : ' Rien n\'a été écrit.'} <button type="button" class="ih-linkbtn" data-ih-retry-write>Réessayer l'écriture</button></p>` : ''}`
      + `${kpis ? `<div class="ih-kpis">${kpis}</div>` : ''}<ul class="ih-pop-checks">${checks.join('')}</ul>${notes ? `<ul class="ih-notes">${notes}</ul>` : ''}`
      + `${problems.length ? `<p class="ih-bilan-h">À vérifier</p><ul class="ih-bilan-list">${problems.join('')}</ul>` : ''}${detail}`
      + `<p class="ih-pop-foot"><button type="button" class="ih-linkbtn" data-ih-bilan-clear>Masquer ce bilan</button></p></div>`;
  }
  // Sous la puce, calée à droite (au-dessus quand il n'y a pas la place), dans l'écran.
  function placeBilanPop() {
    const el = bilanPopEl(), root = $('ih-root');
    if (!el || !root) return;
    const anchor = root.querySelector('[data-ih-bilan-pop]');
    if (!anchor || !anchor.getBoundingClientRect) return;
    const r = anchor.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, vw = global.innerWidth || 1200, vh = global.innerHeight || 800;
    let top = r.bottom + 6;
    if (top + h > vh - 12) top = r.top - h - 6 >= 12 ? r.top - h - 6 : Math.max(12, vh - h - 12);
    el.style.left = Math.max(12, Math.min(r.right - w, vw - w - 12)) + 'px';
    el.style.top = top + 'px';
  }
  function closeBilanPop() {
    state.bilanPop = false;
    const el = bilanPopEl(); if (el) el.remove();
    const root = $('ih-root'); if (root) root.querySelectorAll('[data-ih-bilan-pop]').forEach(btn => { btn.classList.remove('is-on'); btn.setAttribute('aria-expanded', 'false'); });
  }

  // Ce que « Écrire » ferait, sans les objets de l'export : deux plans identiques écrivent exactement la même chose.
  const planSignature = plan => { try { return JSON.stringify([plan.phase0 || [], plan.phase1, plan.phaseD || [], plan.phase2], (key, value) => (key === 'entry' ? undefined : value)); } catch (err) { return ''; } };

  // Journal des demandes d'« Écrire » (10/12/2026, Antoine : « il ne s'est rien passé, erreur silencieuse » depuis 3 jours) : chaque demande, son plan et ce que Grist a répondu, gardés dans la page (`window.__SUIVI_WRITE_LOG__`,
  // console) et RÉSUMÉS à côté du bouton, quoi qu'il arrive ensuite à la ligne de retour (relecture, redessin de l'écran qui accueille l'import).
  function noteWrite(kind, text) {
    const entry = { at: new Date().toISOString(), kind, text: String(text) };
    state.lastWrite = entry;
    try { (global.__SUIVI_WRITE_LOG__ = global.__SUIVI_WRITE_LOG__ || []).push(entry); if (global.__SUIVI_WRITE_LOG__.length > 50) global.__SUIVI_WRITE_LOG__.shift(); } catch (err) { /* journal facultatif */ }
    try { console.info('Import historique : écriture', kind, '-', entry.text); } catch (err) { /* console absente */ }
  }
  function lastWriteHtml() {
    const w = state.lastWrite;
    if (!w) return '';
    const glyph = w.kind === 'ok' ? '✓' : w.kind === 'start' ? '…' : w.kind === 'info' ? 'ⓘ' : '✕';
    return `<small class="ih-lastwrite is-${w.kind}" data-ih-lastwrite title="${esc(w.text)}">Dernière demande d'écriture, ${esc(embedClock(w.at))} : ${glyph} ${esc(shortLabel(w.text, 140))}</small>`;
  }
  // Tout refus et toute exception d'« Écrire » se lisent (08/12/2026, Antoine : « rien ne se passe, erreur silencieuse ») : le retour est la ligne ✕ du dossier prêté ou la bannière de l'import.
  function failWrite(err) {
    console.error('Import historique : écriture impossible :', err);
    state.writing = false; state.ack = false; state.confirmWrite = false; if (state.writeScope) { state.writeScope = null; recompute(); } 
    state.result = { kind: 'error', message: 'Écriture impossible : ' + CoreUtils.failureReason(err, { what: 'écriture dans Grist' }) };
    noteWrite('error', state.result.message);
    try { render(); } catch (inner) { console.error(inner); }
    try { notifyEmbed(); } catch (inner) { console.error(inner); }
  }
  function refuseWrite(kind, message) {
    state.confirmWrite = false; state.ack = false; if (state.writeScope) { state.writeScope = null; recompute(); } 
    state.result = { kind, message };
    noteWrite(kind === 'info' ? 'info' : 'error', message);
    render(); notifyEmbed();
  }
  async function write() {
    let t = state.table;
    if (state.writing) { refuseWrite('error', 'Une écriture est déjà en cours : attends son résultat.'); return; }
    if (!t) { refuseWrite('error', 'Le tableau d\'import n\'est pas lu : rien n\'a été écrit. Rouvre l\'import.'); return; }
    if (!t.plan.actionCount) { refuseWrite('info', 'Rien à écrire : tout est déjà à jour dans Grist.'); return; }
    if (Date.now() - state.readAt > TABLE_MAX_AGE_MS) {
      // Grist a pu changer depuis la lecture : on relit, on garde les corrections. Si ce qui sera écrit n'a pas changé, on écrit (07/12/2026, Antoine : « j'ai cliqué sur Écrire et rien ne s'est passé » :
      // un refus de plus pour rien) ; sinon on dit ce qui a changé et on demande une nouvelle relecture avant d'écrire.
      const wanted = planSignature(t.plan);
      let same = false;
      try {
        state.rows = await CoreGrist.getTable(L.SOURCE_TABLE); await readGrist(); analyse();
        same = !!wanted && !!state.table && planSignature(state.table.plan) === wanted;
        if (!same) state.result = { kind: 'error', message: 'Le tableau datait de plus de 10 minutes : il vient d\'être relu depuis Grist et ce qui sera écrit a changé. Vérifie-le, puis écris.' };
      } catch (err) { state.result = { kind: 'error', message: 'Relecture de Grist impossible : ' + CoreUtils.failureReason(err, { op: 'read', table: L.SOURCE_TABLE }) }; }
      if (!same) { state.ack = false; state.confirmWrite = false; if (state.writeScope) { state.writeScope = null; recompute(); } render(); notifyEmbed(); return; }
      t = state.table;
    }
    state.writing = true;
    const plan = t.plan;
    noteWrite('start', `${plural(plan.actionCount, 'action', 'actions')} envoyée${plan.actionCount > 1 ? 's' : ''} à Grist (${plural(t.toWrite != null ? t.toWrite : t.ready, 'projet', 'projets')}).`);
    const writeBtn = $('ih-write'); if (writeBtn) { global.CoreUtils.greyOut(writeBtn, 'Écriture en cours'); writeBtn.textContent = 'Écriture en cours…'; }
    let written = false;
    try {
      await ensureJournal();
      const createdColumns = await ensureSlotColumns(t.plan);
      const amountColumns = await ensureAmountColumns(t.plan);
      const infoColumns = await ensureInfoColumns(t.plan);
      const reverseColumns = await ensureReverseColumn(t.plan);
      const bailleurColumn = await ensureBailleurColumn(t.plan);
      const textColumns = await ensureTextColumns(t.plan);
      const shareColumns = await ensureShareColumns(t.plan);
      const aliasColumns = await ensureAliasColumns(t.plan);
      const statusChoices = await ensureStatusChoices(t.plan);
      const result = await L.execute(t.plan, io());
      result.colonnesCreees = createdColumns; result.rangMax = t.plan.neededRank; result.colonnesMontants = amountColumns; result.colonnesInfo = infoColumns; result.infoRefusees = t.plan.infoRefusees || []; result.colonneReversement = reverseColumns; result.bailleursInconnus = t.plan.bailleursInconnus || []; result.grandsAjoutes = t.plan.grandsAjoutes || []; result.bailleursManquants = t.plan.bailleursManquants || []; result.seancesCreees = t.plan.counts.seancesCreees || 0; result.instancesCreees = t.plan.counts.instancesCreees || 0; result.decisionsCreees = t.plan.counts.decisionsCreees || 0; result.decisionsRattachees = t.plan.counts.decisionsRattachees || 0; result.colonneBailleur = bailleurColumn.created; result.bailleurConverti = bailleurColumn.converted; result.bailleursPerdus = bailleurColumn.lost; result.colonnesTextes = textColumns; result.colonnesParts = shareColumns; result.colonnesCorrespondances = aliasColumns; result.correspondances = t.plan.counts.correspondances || 0; result.statutsAjoutes = statusChoices.added; result.statutsNonAjoutes = statusChoices.failed;
      if (statusChoices.added.length) state.prepared = state.prepared.concat([`statut${statusChoices.added.length > 1 ? 's' : ''} ajouté${statusChoices.added.length > 1 ? 's' : ''} à la liste de choix du statut du projet : ${statusChoices.added.map(v => '« ' + v + ' »').join(', ')}`]);
      result.projetsRestants = t.todo; result.projetsPlusTard = t.later; // écriture partielle : les projets à régler (et ceux mis de côté) ne sont pas écrits, l'envoi reste à valider
      state.result = { kind: 'written', value: result };
      written = !result.error;
      noteWrite(result.error ? 'error' : 'ok', result.error
        ? 'écriture interrompue : ' + CoreUtils.failureReason(result.error, { what: 'écriture dans ' + L.SOURCE_TABLE, table: L.SOURCE_TABLE })
        : `${plural(result.ajouts.Projets.length + result.modifs.Projets.length, 'projet écrit', 'projets écrits')} (lot ${result.lot}).`);
      if (written && !t.todo && !t.later) {
        try { await validateLots(t, result); }
        catch (err) { result.lotError = CoreUtils.failureReason(err, { what: 'validation des lots', table: L.LOTS_TABLE }); }
      }
    } catch (err) { state.result = { kind: 'error', message: 'Écriture impossible : ' + CoreUtils.failureReason(err, { what: 'écriture des corrections dans ' + L.SOURCE_TABLE, table: L.SOURCE_TABLE }) }; noteWrite('error', state.result.message); }
    state.writing = false; state.ack = false; state.confirmWrite = false; if (state.writeScope) { state.writeScope = null; recompute(); }
    // Tout est écrit : un « nouveau projet » forcé ferait un doublon, on l'oublie. Les autres choix et les corrections restent,
    // sinon le tableau relu re-signalerait les mêmes anomalies sur des projets déjà traités.
    // Écriture partielle : seuls les projets réellement écrits oublient leur « nouveau projet » ; un projet resté à régler garde son choix.
    // 30/11/2026 (Antoine : « 25 bugs sont apparus d'un coup ») : « nouveau projet » ET « ligne fille » (qui créent aussi un projet) sont oubliés une fois le projet écrit ; un « nouveau »
    // gardé aurait recréé le projet à la relecture (ses N° OPE sont désormais pris : « déjà dans… », anomalie). Le brouillon est réécrit TOUT DE SUITE : sans cela, la relecture
    // (qui reprend le brouillon quand plus rien n'est en mémoire) ressuscitait les anciens choix.
    if (written) {
      const kept = new Set(t.rows.filter(row => (row.state !== 'skip' && (row.state === 'tbd' || row.anomalies)) || (t.scope && !t.scope.has(row.key))).map(row => row.key)); // un dossier que ce plan n'écrit pas (« Écrire maintenant », Finance V2) garde son choix
      state.decisions = new Map(Array.from(state.decisions).filter(([key, d]) => !CREATING_MODES.includes(d.mode) || kept.has(key)));
      state.hist = histEmpty();
      scheduleDraft(); await flushDraft();
    }
    CoreGrist.invalidateTable(L.JOURNAL_TABLE);
    // Ce qui suit l'écriture (relecture, bilan) ne doit jamais effacer son retour : une exception ici se dit, l'écriture, elle, a eu lieu.
    try { await load(); await makeBilan(t, plan); }
    catch (err) { console.error('Import historique : relecture après l\'écriture impossible :', err); state.afterWriteError = CoreUtils.failureReason(err, { what: 'relecture après l\'écriture' }); render(); }
    notifyChanged();
  }

  // Renomme TOUT DE SUITE un programme de Grist (Contrôle de gestion, 07/12/2026, Antoine : « pourquoi ce n'est pas appliqué directement ? ») : le renommage choisi (déjà au brouillon) est écrit seul, avec le
  // journal et le lot annulable de « Écrire », sans les autres projets. Rend { ok, message, lot }.
  async function renameProgrammeNow(programmeId) {
    const id = Number(programmeId), t = state.table, wanted = t && (t.renames || []).find(item => item.id === id);
    if (state.writing || state.phase !== 'ready') return { ok: false, message: 'L\'import est occupé : réessaie dans un instant.' };
    if (!wanted) return { ok: false, message: 'Aucun renommage à appliquer pour ce programme.' };
    state.writing = true;
    let result = null, failure = '';
    try {
      await ensureJournal();
      const op = { table: 'Programmes', kind: 'update', id: wanted.id, fields: { Programme: wanted.to }, before: { Programme: wanted.from }, label: `Programme « ${wanted.from} » renommé « ${wanted.to} »` };
      result = await L.execute({ phase0: [], phase1: [op], phase2: [] }, io());
      if (result.error) failure = CoreUtils.failureReason(result.error, { what: 'renommage du programme', table: 'Programmes' });
    } catch (err) { failure = CoreUtils.failureReason(err, { what: 'renommage du programme', table: 'Programmes' }); }
    state.writing = false;
    if (failure) { state.result = { kind: 'error', message: 'Renommage impossible : ' + failure }; render(); return { ok: false, message: failure }; }
    // Écrit : le renommage quitte le brouillon (le tableau relu voit déjà le nouveau nom) et n'est plus annulable avec Ctrl+Z, seulement avec le lot.
    state.edits.delete(L.renameKey(id)); state.hist = histEmpty(); scheduleDraft(); await flushDraft();
    CoreGrist.invalidateTable(L.JOURNAL_TABLE); CoreGrist.invalidateTable('Programmes');
    const message = `✓ Programme renommé : « ${wanted.from} » devient « ${wanted.to} » (lot ${result.lot}, annulable dans l'import).`;
    state.result = { kind: 'info', message };
    await load();
    notifyChanged();
    return { ok: true, message, lot: result.lot };
  }

  // Retient TOUT DE SUITE une correspondance de programme « nom de l'export = programme de Grist » (Contrôle de gestion, 07/12/2026 : « Garder « SPARK-Bordeaux » ») : le choix est déjà au brouillon
  // (clé `alias|prog|<nom>`), seule la mise à jour de la colonne Noms_UB_Invest de ce programme est écrite (colonne créée au besoin), avec le journal et le lot annulable de « Écrire ».
  async function keepProgrammeNow(programmeId, exportName) {
    return keepNow({ table: 'Programmes', kind: 'prog', what: 'correspondance de programme', none: 'Aucune correspondance à retenir pour ce programme.' }, programmeId, exportName, id => ((state.table.ctx.programmeList.find(item => item.id === id) || {}).label || id));
  }
  // Retient TOUT DE SUITE le nom que l'export donne à un projet dont l'acronyme est volontairement différent (Contrôle de gestion, 07/12/2026, Antoine : « on garde : la ligne prend le nom Grist, sans alerte,
  // et le nom UB Invest associé s'affiche en dessous »). Même chemin que pour un programme : la colonne Noms_UB_Invest de Projets (créée au besoin), journal et lot annulable.
  // « C'est le même projet » (Contrôle de gestion, 10/12/2026) : relie TOUT DE SUITE un dossier d'UB Invest sans N° OPE à un projet de Grist (colonne Dossiers_UB_Invest de Projets, créée au besoin ; valeur d'avant
  // au journal : lot annulable). Ce n'est PAS accepter l'écart d'acronyme : la ligne garde cet écart, « Garder Grist » le retient (Noms_UB_Invest). `unlinkProjectNow` défait le lien (« Pas le même projet »).
  async function setLinkNow(projectId, exportName, add) {
    if (!state.writing && state.phase !== 'ready') await load(); // le contrôle n'a pas forcément ouvert l'import
    if (state.writing || state.phase !== 'ready' || !state.table) return { ok: false, message: 'L\'import est occupé : réessaie dans un instant.' };
    const id = Number(projectId), name = String(exportName == null ? '' : exportName).trim(), wanted = L.normalize(name), projet = (state.tables.Projets || []).find(row => Number(row.id) === id);
    if (!projet) return { ok: false, message: 'Projet introuvable : relance la comparaison.' };
    if (!wanted) return { ok: false, message: 'Aucun nom de dossier à relier.' };
    const AC = global.ImportCorrespondances, before = L.linksOf(projet), has = before.some(item => L.normalize(item) === wanted);
    if (add && has) return { ok: false, message: `« ${name} » est déjà relié à « ${CoreUtils.projectName(projet)} ».` };
    if (!add && !has) return { ok: false, message: `« ${name} » n'est plus relié à ce projet.` };
    const after = add ? before.concat([name]) : before.filter(item => L.normalize(item) !== wanted), label = CoreUtils.projectName(projet, `#${id}`);
    state.writing = true;
    let result = null, failure = '';
    try {
      await ensureJournal();
      const known = CoreGrist.knownColumns('Projets');
      if (!(known && known.has(L.LINK_COLUMN))) await CoreGrist.ensureColumns('Projets', [L.linkColumnDef()]);
      const op = { table: 'Projets', kind: 'update', id, fields: { [L.LINK_COLUMN]: AC.join(after) }, before: { [L.LINK_COLUMN]: L.linksOf(projet).length ? AC.join(before) : '' }, label: add ? `Dossier UB Invest « ${name} » relié à « ${label} »` : `Dossier UB Invest « ${name} » détaché de « ${label} »` };
      result = await L.execute({ phase0: [], phase1: [], phase2: [op] }, io());
      if (result.error) failure = CoreUtils.failureReason(result.error, { what: 'liaison du dossier', table: 'Projets' });
    } catch (err) { failure = CoreUtils.failureReason(err, { what: 'liaison du dossier', table: 'Projets' }); }
    state.writing = false;
    if (failure) { state.result = { kind: 'error', message: 'Liaison impossible : ' + failure }; render(); return { ok: false, message: failure }; }
    CoreGrist.invalidateTable(L.JOURNAL_TABLE); CoreGrist.invalidateTable('Projets');
    const message = add
      ? `✓ C'est le même projet : « ${name} » (UB Invest) est « ${label} » (Grist), lot ${result.lot}, annulable dans l'import. Il reste à dire quel acronyme garder.`
      : `✓ « ${name} » n'est plus relié à « ${label} » (lot ${result.lot}, annulable dans l'import).`;
    state.result = { kind: 'info', message };
    await load();
    notifyChanged();
    return { ok: true, message, lot: result.lot };
  }
  const linkProjectNow = (projectId, exportName) => setLinkNow(projectId, exportName, true);
  const unlinkProjectNow = (projectId, exportName) => setLinkNow(projectId, exportName, false);
  // « Garder Grist : X » / « Prendre UB Invest : Y » sur UN projet de Grist proposé pour un dossier sans N° OPE (Contrôle de gestion, 10/12/2026, Antoine : « pourquoi le faire en deux étapes ? ») : le dossier est RELIÉ au projet
  // ET le nom est réglé dans le même geste, en UNE écriture (une ligne du journal, un lot annulable) : `mode` 'keep' retient le nom d'UB Invest (Noms_UB_Invest, plus d'alerte, le projet garde son acronyme), 'take' écrit
  // le nom d'UB Invest dans Projets.Acronyme. Même colonnes que « C'est le même projet » puis « Garder » / « Prendre », sans l'étape du milieu. Rend { ok, message, lot }.
  async function linkAndSettleNow(projectId, exportName, mode) {
    if (!state.writing && state.phase !== 'ready') await load(); // le contrôle n'a pas forcément ouvert l'import
    if (state.writing || state.phase !== 'ready' || !state.table) return { ok: false, message: 'L\'import est occupé : réessaie dans un instant.' };
    const id = Number(projectId), name = String(exportName == null ? '' : exportName).trim(), wanted = L.normalize(name), projet = (state.tables.Projets || []).find(row => Number(row.id) === id);
    if (!projet) return { ok: false, message: 'Projet introuvable : relance la comparaison.' };
    if (!wanted) return { ok: false, message: 'Aucun nom de dossier à relier.' };
    const AC = global.ImportCorrespondances, label = CoreUtils.projectName(projet, `#${id}`), fields = {}, before = {};
    const links = L.linksOf(projet);
    if (!links.some(item => L.normalize(item) === wanted)) { fields[L.LINK_COLUMN] = AC.join(links.concat([name])); before[L.LINK_COLUMN] = links.length ? AC.join(links) : ''; }
    if (mode === 'keep') {
      const aliases = AC.parse(projet[L.ALIAS_COLUMN]);
      if (!aliases.some(item => L.normalize(item) === wanted)) { fields[L.ALIAS_COLUMN] = AC.join(aliases.concat([name])); before[L.ALIAS_COLUMN] = aliases.length ? AC.join(aliases) : ''; }
    } else {
      if (state.ctx && state.ctx.isFormula('Projets', 'Acronyme')) return { ok: false, message: 'la colonne Acronyme de Projets est une formule : le widget ne peut pas y écrire' };
      if (String(projet.Acronyme == null ? '' : projet.Acronyme) !== name) { fields.Acronyme = name; before.Acronyme = projet.Acronyme == null ? '' : projet.Acronyme; }
    }
    if (!Object.keys(fields).length) return { ok: false, message: `« ${name} » est déjà relié à « ${label} » et son nom est déjà réglé.` };
    state.writing = true;
    let result = null, failure = '';
    try {
      await ensureJournal();
      const known = CoreGrist.knownColumns('Projets');
      if (L.LINK_COLUMN in fields && !(known && known.has(L.LINK_COLUMN))) await CoreGrist.ensureColumns('Projets', [L.linkColumnDef()]);
      if (L.ALIAS_COLUMN in fields) await ensureAliasColumns({ neededAliases: ['Projets'] });
      const op = { table: 'Projets', kind: 'update', id, fields, before, label: mode === 'keep' ? `Dossier UB Invest « ${name} » relié à « ${label} », acronyme de Grist gardé` : `Dossier UB Invest « ${name} » relié à « ${label} », acronyme d'UB Invest repris` };
      result = await L.execute({ phase0: [], phase1: [], phase2: [op] }, io());
      if (result.error) failure = CoreUtils.failureReason(result.error, { what: 'liaison du dossier', table: 'Projets' });
    } catch (err) { failure = CoreUtils.failureReason(err, { what: 'liaison du dossier', table: 'Projets' }); }
    state.writing = false;
    if (failure) { state.result = { kind: 'error', message: 'Liaison impossible : ' + failure }; render(); return { ok: false, message: failure }; }
    CoreGrist.invalidateTable(L.JOURNAL_TABLE); CoreGrist.invalidateTable('Projets');
    const message = mode === 'keep'
      ? `✓ « ${name} » (UB Invest) est « ${label} » (Grist) : le projet garde son acronyme, plus aucun écart (lot ${result.lot}, annulable dans l'import).`
      : `✓ « ${name} » (UB Invest) est « ${label} » (Grist) : l'acronyme du projet devient « ${name} » (lot ${result.lot}, annulable dans l'import).`;
    state.result = { kind: 'info', message };
    await load();
    notifyChanged();
    return { ok: true, message, lot: result.lot };
  }
  const linkAndKeepNow = (projectId, exportName) => linkAndSettleNow(projectId, exportName, 'keep');
  const linkAndTakeNow = (projectId, exportName) => linkAndSettleNow(projectId, exportName, 'take');
  async function keepProjectNow(projectId, exportName) {
    return keepNow({ table: 'Projets', kind: 'proj', what: 'correspondance de projet', none: 'Aucune correspondance à retenir pour ce projet.' }, projectId, exportName, id => ((state.table.ctx.projects.find(item => item.id === id) || {}).label || id));
  }
  async function keepNow(nature, targetId, exportName, labelOf) {
    const id = Number(targetId), key = global.ImportCorrespondances.overrideKey(nature.kind, L.normalize(exportName)), t = state.table;
    const found = t && t.correspondances ? t.correspondances.ops.find(item => item.table === nature.table && item.id === id) : null;
    if (state.writing || state.phase !== 'ready') return { ok: false, message: 'L\'import est occupé : réessaie dans un instant.' };
    if (!found) return { ok: false, message: nature.none };
    // Un dossier sans N° OPE n'est pas dans le tableau d'import : le plan ne connaît alors que le nom NORMALISÉ (« formation des personnels a l innovation 2027 »). C'est le nom de l'export, tel qu'il s'écrit, qui est retenu
    // (il s'affiche sous le nom de Grist) : la forme normalisée est remplacée par `exportName`.
    const AC = global.ImportCorrespondances, wanted = L.normalize(exportName);
    const op = AC && found.fields && AC.COLUMN in found.fields ? Object.assign({}, found, { fields: Object.assign({}, found.fields, { [AC.COLUMN]: AC.join(AC.parse(found.fields[AC.COLUMN]).map(item => (L.normalize(item) === wanted ? String(exportName).trim() : item))) }) }) : found;
    state.writing = true;
    let result = null, failure = '';
    try {
      await ensureJournal();
      await ensureAliasColumns({ neededAliases: [nature.table] });
      result = await L.execute({ phase0: [], phase1: [op], phase2: [] }, io());
      if (result.error) failure = CoreUtils.failureReason(result.error, { what: nature.what, table: nature.table });
    } catch (err) { failure = CoreUtils.failureReason(err, { what: nature.what, table: nature.table }); }
    state.writing = false;
    if (failure) { state.result = { kind: 'error', message: 'Correspondance impossible : ' + failure }; render(); return { ok: false, message: failure }; }
    state.edits.delete(key); state.hist = histEmpty(); scheduleDraft(); await flushDraft();
    CoreGrist.invalidateTable(L.JOURNAL_TABLE); CoreGrist.invalidateTable(nature.table);
    const message = `✓ Correspondance retenue : « ${exportName} » = « ${labelOf(id)} » (lot ${result.lot}, annulable dans l'import).`;
    state.result = { kind: 'info', message };
    await load();
    notifyChanged();
    return { ok: true, message, lot: result.lot };
  }

  // Crée TOUT DE SUITE un programme de Grist du nom de l'export (Contrôle de gestion, 07/12/2026 : « Ajouter « SPARK » à la table Programmes » est un bouton, pas « à la main ») : une ligne de
  // Programmes, avec le journal et le lot annulable de « Écrire » (l'annulation la supprime si aucun projet n'y est rangé). Rend { ok, message, lot }.
  async function createProgrammeNow(name) {
    if (!state.writing && state.phase !== 'ready') await load(); // le contrôle n'a pas forcément ouvert l'import
    const label = String(name || '').trim(), t = state.table;
    if (state.writing || state.phase !== 'ready') return { ok: false, message: 'L\'import est occupé : réessaie dans un instant.' };
    if (!label) return { ok: false, message: 'Aucun nom de programme à créer.' };
    if (t && t.ctx.programmeList.some(item => item.n === L.normalize(label))) return { ok: false, message: `Le programme « ${label} » existe déjà dans Grist.` };
    state.writing = true;
    let result = null, failure = '';
    try {
      await ensureJournal();
      const op = { table: 'Programmes', kind: 'add', tmp: 'programme:' + L.normalize(label), fields: { Programme: label }, label: `Programme « ${label} » créé` };
      result = await L.execute({ phase0: [], phase1: [op], phase2: [] }, io());
      if (result.error) failure = CoreUtils.failureReason(result.error, { what: 'création du programme', table: 'Programmes' });
    } catch (err) { failure = CoreUtils.failureReason(err, { what: 'création du programme', table: 'Programmes' }); }
    state.writing = false;
    if (failure) { state.result = { kind: 'error', message: 'Création impossible : ' + failure }; render(); return { ok: false, message: failure }; }
    CoreGrist.invalidateTable(L.JOURNAL_TABLE); CoreGrist.invalidateTable('Programmes');
    const message = `✓ Programme « ${label} » créé (lot ${result.lot}, annulable dans l'import).`;
    state.result = { kind: 'info', message };
    await load();
    notifyChanged();
    return { ok: true, message, lot: result.lot };
  }

  // Crée TOUT DE SUITE un projet de Grist à partir d'un dossier d'UB Invest (Contrôle de gestion, 10/12/2026, Antoine : « ça m'ouvre la modale que je ne peux pas valider… dans le cadre des imports, l'outil fait les
  // ajouts directement dans Grist ») : titre complet, acronyme et programme du dossier, aucune OPE (le dossier n'en a pas), la ligne est écrite avec le journal et le lot annulable de « Écrire ». Aucune fenêtre : la
  // fiche du projet se complète ensuite (porteur, budget…). `spec` : { titre, acronyme, programmeId }. Rend { ok, message, lot }.
  async function createProjectNow(spec) {
    if (!state.writing && state.phase !== 'ready') await load(); // le contrôle n'a pas forcément ouvert l'import
    if (state.writing || state.phase !== 'ready' || !state.table) return { ok: false, message: 'L\'import est occupé : réessaie dans un instant.' };
    const planned = L.planCreateProject(state.table.ctx, spec || {});
    if (planned.error) return { ok: false, message: planned.error };
    state.writing = true;
    let result = null, failure = '';
    try {
      await ensureJournal();
      result = await L.execute({ phase0: [], phase1: [], phase2: [planned.op] }, io());
      if (result.error) failure = CoreUtils.failureReason(result.error, { what: 'création du projet', table: 'Projets' });
    } catch (err) { failure = CoreUtils.failureReason(err, { what: 'création du projet', table: 'Projets' }); }
    state.writing = false;
    if (failure) { state.result = { kind: 'error', message: 'Création impossible : ' + failure }; render(); return { ok: false, message: failure }; }
    CoreGrist.invalidateTable(L.JOURNAL_TABLE); CoreGrist.invalidateTable('Projets');
    const message = `✓ Projet « ${spec.titre} » créé dans Grist (lot ${result.lot}, annulable dans l'import). Il reste à compléter dans sa fiche : porteur, budget…`;
    state.result = { kind: 'info', message };
    await load();
    notifyChanged();
    return { ok: true, message, lot: result.lot };
  }

  // Écrit TOUT DE SUITE une ou plusieurs colonnes de la fiche d'un projet que l'import ne traite pas : un dossier sans N° OPE (Contrôle de gestion, 10/12/2026, Antoine : « l'outil fait les ajouts directement dans
  // Grist »). `spec` : { projectId, fields: { colonne: valeur }, what: 'Programme', shown: 'SAT', label: 'acronyme du projet' }. La valeur d'avant de chaque colonne est gardée au journal : annulable avec le lot, comme
  // « Écrire ». Rien n'est écrit si la colonne n'est pas modifiable par le widget (formule, absente) : la raison exacte est rendue. Rend { ok, message, lot }.
  async function setProjectFieldsNow(spec) {
    if (!state.writing && state.phase !== 'ready') await load(); // le contrôle n'a pas forcément ouvert l'import
    if (state.writing || state.phase !== 'ready' || !state.table) return { ok: false, message: 'L\'import est occupé : réessaie dans un instant.' };
    const id = Number(spec && spec.projectId), fields = (spec && spec.fields) || {}, projet = (state.tables.Projets || []).find(row => Number(row.id) === id);
    if (!projet) return { ok: false, message: 'Projet introuvable : relance la comparaison.' };
    const usable = L.writable(state.table.ctx, 'Projets', fields), lost = Object.keys(fields).filter(col => !(col in usable));
    if (!Object.keys(fields).length || lost.length) return { ok: false, message: lost.length ? `la colonne ${lost.join(', ')} de Projets n'est pas modifiable par le widget (formule ou absente)` : 'Aucune valeur à écrire.' };
    const before = {};
    Object.keys(fields).forEach(col => { before[col] = projet[col] == null || (Array.isArray(projet[col]) && !projet[col].length) ? (typeof fields[col] === 'number' ? 0 : '') : projet[col]; });
    if (Object.keys(fields).every(col => JSON.stringify(before[col]) === JSON.stringify(fields[col]))) return { ok: false, message: `Grist a déjà cette valeur (${spec.what} de « ${spec.label} »).` };
    state.writing = true;
    let result = null, failure = '';
    try {
      await ensureJournal();
      const op = { table: 'Projets', kind: 'update', id, fields, before, label: `${spec.what} de « ${spec.label} » repris d'UB Invest (depuis le contrôle de gestion)` };
      result = await L.execute({ phase0: [], phase1: [], phase2: [op] }, io());
      if (result.error) failure = CoreUtils.failureReason(result.error, { what: `écriture de ${spec.what}`, table: 'Projets' });
    } catch (err) { failure = CoreUtils.failureReason(err, { what: `écriture de ${spec.what}`, table: 'Projets' }); }
    state.writing = false;
    if (failure) { state.result = { kind: 'error', message: 'Écriture impossible : ' + failure }; render(); return { ok: false, message: failure }; }
    CoreGrist.invalidateTable(L.JOURNAL_TABLE); CoreGrist.invalidateTable('Projets');
    const message = `✓ ${spec.what} de « ${spec.label} » : « ${spec.shown} » écrit dans Grist (lot ${result.lot}, annulable dans l'import).`;
    state.result = { kind: 'info', message };
    await load();
    notifyChanged();
    return { ok: true, message, lot: result.lot };
  }

  // Retire TOUT DE SUITE des bailleurs d'une ligne OPE (Contrôle de gestion, 07/12/2026 : « Retirer IdEx du bailleur de OPE-… » est un bouton, pas « à la main ») : seule la colonne Bailleur de cette ligne
  // est réécrite (valeur d'avant gardée au journal : annulable avec le lot, comme « Écrire »). Rend { ok, message, lot }.
  async function removeBailleurNow(ligneId, removeIds) {
    if (!state.writing && state.phase !== 'ready') await load(); // le contrôle n'a pas forcément ouvert l'import
    const id = Number(ligneId), drop = new Set((removeIds || []).map(Number)), ligne = (state.tables.Lignes_OPE || []).find(row => Number(row.id) === id);
    if (state.writing || state.phase !== 'ready') return { ok: false, message: 'L\'import est occupé : réessaie dans un instant.' };
    if (!ligne) return { ok: false, message: 'Ligne OPE introuvable : relance la comparaison.' };
    const before = L.bailleurIdsOf(ligne[L.BAILLEUR_COLUMN]), after = before.filter(item => !drop.has(item));
    if (after.length === before.length) return { ok: false, message: 'Ces bailleurs ne sont plus notés sur la ligne OPE.' };
    state.writing = true;
    let result = null, failure = '';
    try {
      await ensureJournal();
      const op = { table: 'Lignes_OPE', kind: 'update', id, fields: { [L.BAILLEUR_COLUMN]: ['L', ...after] }, before: { [L.BAILLEUR_COLUMN]: ['L', ...before] }, label: `Bailleur de la ligne OPE ${ligne.N_OPE || '#' + id} : ${before.length - after.length} retiré(s)` };
      result = await L.execute({ phase0: [], phase1: [op], phase2: [] }, io());
      if (result.error) failure = CoreUtils.failureReason(result.error, { what: 'retrait d\'un bailleur', table: 'Lignes_OPE' });
    } catch (err) { failure = CoreUtils.failureReason(err, { what: 'retrait d\'un bailleur', table: 'Lignes_OPE' }); }
    state.writing = false;
    if (failure) { state.result = { kind: 'error', message: 'Retrait impossible : ' + failure }; render(); return { ok: false, message: failure }; }
    CoreGrist.invalidateTable(L.JOURNAL_TABLE); CoreGrist.invalidateTable('Lignes_OPE');
    const message = `✓ ${before.length - after.length} bailleur(s) retiré(s) de la ligne OPE ${ligne.N_OPE || '#' + id} (lot ${result.lot}, annulable dans l'import).`;
    state.result = { kind: 'info', message };
    await load();
    notifyChanged();
    return { ok: true, message, lot: result.lot };
  }

  // « Retirer OPE-… de ce projet » (Contrôle de gestion, 10/12/2026, Antoine : « j'ai cliqué sur retirer une OPE et j'ai ce message : UB Invest liste ce projet sans N° OPE, l'import ne l'écrit pas ») : un dossier d'export sans
  // N° OPE n'a aucune ligne dans le tableau d'import, donc aucun « Écrire » n'écrirait jamais le choix posé au brouillon. Le retrait s'écrit TOUT DE SUITE : une mise à jour de Projets (les rangs qui portent la ligne, valeur d'avant
  // gardée au journal : annulable avec le lot, comme « Écrire »). La ligne OPE reste dans Lignes_OPE, le budget du rang n'est pas touché. Rend { ok, message, lot }.
  async function removeOpeNow(projectId, ligneId) {
    if (!state.writing && state.phase !== 'ready') await load(); // le contrôle n'a pas forcément ouvert l'import
    if (state.writing || state.phase !== 'ready') return { ok: false, message: 'L\'import est occupé : réessaie dans un instant.' };
    const planned = L.planRemoveOpes(state.ctx, projectId, [ligneId]);
    if (planned.error) return { ok: false, message: planned.error };
    const ligne = (state.tables.Lignes_OPE || []).find(row => Number(row.id) === Number(ligneId)), code = ligne ? (ligne.N_OPE || '#' + ligneId) : '#' + ligneId, name = planned.op.label;
    planned.op.label = `OPE ${code} retirée du projet « ${name} »`;
    state.writing = true;
    let result = null, failure = '';
    try {
      await ensureJournal();
      result = await L.execute({ phase0: [], phase1: [], phase2: [planned.op] }, io());
      if (result.error) failure = CoreUtils.failureReason(result.error, { what: 'retrait d\'une OPE', table: 'Projets' });
    } catch (err) { failure = CoreUtils.failureReason(err, { what: 'retrait d\'une OPE', table: 'Projets' }); }
    state.writing = false;
    if (failure) { state.result = { kind: 'error', message: 'Retrait impossible : ' + failure }; render(); return { ok: false, message: failure }; }
    CoreGrist.invalidateTable(L.JOURNAL_TABLE); CoreGrist.invalidateTable('Projets');
    const message = `✓ ${code} retirée du projet « ${name} » (lot ${result.lot}, annulable dans l'import) · la ligne OPE reste dans Lignes_OPE.`;
    state.result = { kind: 'info', message };
    await load();
    notifyChanged();
    return { ok: true, message, lot: result.lot };
  }

  // « Prendre UB Invest : X € » (Contrôle de gestion, 08/12/2026, Antoine : « je ne sais pas quel est le souci ni comment le corriger » : part de 0 € dans la fiche d'un projet, 78 470 € chez UB Invest) : écrit TOUT DE SUITE,
  // dans la fiche du projet qui porte l'OPE, les cases budget du rang de cette OPE (une masse, année par année). La valeur d'avant de chaque case est gardée au journal : annulable avec le lot, comme « Écrire ».
  // Rien n'est écrit si une case a changé depuis l'affichage (la page dit laquelle). Rend { ok, message, lot }.
  async function takeAmountNow(take) {
    if (!state.writing && state.phase !== 'ready') await load(); // le contrôle n'a pas forcément ouvert l'import
    if (state.writing || state.phase !== 'ready') return { ok: false, message: 'L\'import est occupé : réessaie dans un instant.' };
    if (!take || !Array.isArray(take.cells) || !take.cells.length) return { ok: false, message: 'Aucun montant à écrire pour cette OPE.' };
    const id = Number(take.projectId), projet = (state.tables.Projets || []).find(row => Number(row.id) === id);
    if (!projet) return { ok: false, message: 'Projet introuvable : relance la comparaison.' };
    const moved = take.cells.find(cell => Math.abs((Number(projet[cell.column]) || 0) - (Number(cell.before) || 0)) > 0.005);
    if (moved) return { ok: false, message: `La case ${moved.column} de « ${take.label} » a changé depuis l'affichage : relance la comparaison.` };
    state.writing = true;
    let result = null, failure = '';
    const fields = {}, before = {};
    take.cells.forEach(cell => { fields[cell.column] = cell.value; before[cell.column] = cell.before; });
    try {
      await ensureJournal();
      // Colonnes « sans masse » créées par le widget au premier usage (Antoine, 18/11 : « le widget crée lui-même ce dont il a besoin ») : jamais « la colonne n'existe pas ».
      await ensureShareColumns({ neededShare: take.cells.filter(cell => cell.create).map(cell => ({ column: cell.column, rank: take.rank, year: cell.year })) });
      const op = { table: 'Projets', kind: 'update', id, fields, before, label: `Budget de « ${take.label} » (OPE ${take.code}) : ${take.cells.length} case(s) « sans masse » reprise(s) d'UB Invest` };
      result = await L.execute({ phase0: [], phase1: [], phase2: [op] }, io());
      if (result.error) failure = CoreUtils.failureReason(result.error, { what: 'reprise du montant d\'UB Invest', table: 'Projets' });
    } catch (err) { failure = CoreUtils.failureReason(err, { what: 'reprise du montant d\'UB Invest', table: 'Projets' }); }
    state.writing = false;
    if (failure) { state.result = { kind: 'error', message: 'Écriture impossible : ' + failure }; render(); return { ok: false, message: failure }; }
    CoreGrist.invalidateTable(L.JOURNAL_TABLE); CoreGrist.invalidateTable('Projets');
    const eurOf = value => (global.DashboardLogic && global.DashboardLogic.eur ? global.DashboardLogic.eur(value) : value);
    const massLabel = 'sans masse';
    const message = `✓ ${global.DashboardLogic && global.DashboardLogic.eur ? global.DashboardLogic.eur(take.total) : take.total} repris d'UB Invest dans la fiche de « ${take.label} » (OPE ${take.code}, rang ${take.rank}, ${massLabel}, ${take.cells.length} case${take.cells.length > 1 ? 's' : ''}) · lot ${result.lot}, annulable dans l'import.${take.unsplit ? ` UB Invest ne répartit pas ${eurOf(take.unsplit.amount)} par année : ils sont posés sur ${take.unsplit.year}, à répartir dans la fiche.` : ''}`;
    state.result = { kind: 'info', message };
    await load();
    notifyChanged();
    return { ok: true, message, lot: result.lot };
  }

  // « Prendre UB Invest : X € » sur une LIGNE OPE pas à jour (Contrôle de gestion, vue Montants, audit C1 du 17/12/2026 : « Attribué UB Invest » lit désormais le dernier envoi, la ligne OPE de Grist en est la copie) : écrit
  // TOUT DE SUITE, sur les lignes OPE désignées (par id de ligne Grist, jamais par le nom), les montants que le dernier envoi dit de leur N° OPE : les mêmes colonnes et la même agrégation que « Écrire » (`amountFields`,
  // `aggregateOpe` : attribué, années, consommé, disponible, dates), seulement ce qui diffère. Un lot annulable (la valeur d'avant de chaque case est au journal). Une OPE absente du dernier envoi n'est jamais écrite
  // (R2 : une ligne disparue n'est plus comptée, rien à prendre). Rend { ok, message, lot, written } ou { ok: false, message } avec la raison exacte.
  async function takeLigneAmountsNow(ids) {
    if (!state.writing && state.phase !== 'ready') await load(); // le contrôle n'a pas forcément ouvert l'import
    if (state.writing || state.phase !== 'ready') return { ok: false, message: 'L\'import est occupé : réessaie dans un instant.' };
    if (!state.ctx) return { ok: false, message: 'Les projets de Grist ne sont pas lus : réessaie dans un instant.' };
    const wanted = Array.from(new Set((ids || []).map(Number).filter(Boolean)));
    if (!wanted.length) return { ok: false, message: 'Aucune ligne OPE à mettre à jour.' };
    const ops = [], codes = [];
    let total = 0;
    wanted.forEach(id => {
      const ligne = (state.tables.Lignes_OPE || []).find(row => Number(row.id) === id);
      const key = ligne ? L.opeKey(ligne.N_OPE) : '';
      const lines = key ? state.lines.filter(line => L.opeKey(line.N_OPE) === key) : [];
      if (!ligne || !lines.length) return;
      const amounts = L.aggregateOpe(lines), amount = L.amountFields(amounts, ligne), code = String(ligne.N_OPE == null ? '' : ligne.N_OPE).trim();
      if (!amount) return;
      const fields = L.writable(state.ctx, 'Lignes_OPE', amount.fields);
      if (!Object.keys(fields).length) return;
      const before = {}; Object.keys(fields).forEach(col => { before[col] = amount.before[col]; });
      ops.push({ table: 'Lignes_OPE', kind: 'update', id, fields, before, label: `OPE ${code}` });
      codes.push(code); total += Number(amounts.Montant_attribue) || 0;
    });
    if (!ops.length) return { ok: true, message: 'Rien à mettre à jour : la ligne OPE de Grist a déjà les montants du dernier envoi d\'UB Invest.', written: 0 };
    state.writing = true;
    let result = null, failure = '';
    try {
      await ensureAmountColumns({ neededAmounts: true });
      await ensureJournal();
      result = await L.execute({ phase0: [], phase1: [], phase2: ops }, io());
      if (result.error) failure = CoreUtils.failureReason(result.error, { what: 'mise à jour de la ligne OPE', table: 'Lignes_OPE' });
    } catch (err) { failure = CoreUtils.failureReason(err, { what: 'mise à jour de la ligne OPE', table: 'Lignes_OPE' }); }
    state.writing = false;
    if (failure) { state.result = { kind: 'error', message: 'Écriture impossible : ' + failure }; render(); return { ok: false, message: failure }; }
    CoreGrist.invalidateTable(L.JOURNAL_TABLE); CoreGrist.invalidateTable('Lignes_OPE');
    const money = value => (global.DashboardLogic && global.DashboardLogic.eur ? global.DashboardLogic.eur(value) : String(value));
    // Le consommé et le disponible suivent l'attribué quand ils ont changé dans l'envoi (les mêmes montants que « Écrire ») : le message le dit, jamais un chiffre qui bouge sans prévenir.
    const withConso = ops.some(op => Object.keys(op.fields).some(col => /^Consomme|^Disponible|^totalCP/.test(col)));
    const message = `✓ ${ops.length > 1 ? `${ops.length} lignes OPE mises à jour` : `Ligne OPE ${codes[0]} mise à jour`} avec UB Invest : ${money(total)} attribués${withConso ? ', consommé et disponible compris' : ''} (lot ${result.lot}, annulable dans l'import).`;
    state.result = { kind: 'info', message };
    await load();
    notifyChanged();
    return { ok: true, message, lot: result.lot, written: ops.length };
  }

  // « Rétablir les acronymes entiers (N) » (Contrôle de gestion, 08/12/2026, Antoine : « le nom complet tronqué, c'était ton code qui a cassé des noms entiers ? ») : remet, EN UN SEUL LOT annulable, le nom complet dans
  // Projets.Acronyme de chaque projet dont l'import avait coupé l'acronyme à 40 caractères. `items` : [{ id, label, from, to }] (StructureCompareLogic.cutNamesOf). Seule la colonne Acronyme est touchée (le titre
  // complet n'a jamais été coupé) ; la valeur d'avant de chaque projet est au journal. Un acronyme modifié depuis l'affichage est laissé tel quel et dit. Rend { ok, message, lot, written, skipped }.
  async function restoreNamesNow(items, w) {
    if (!state.writing && state.phase !== 'ready') await load(); // le contrôle n'a pas forcément ouvert l'import
    if (state.writing || state.phase !== 'ready') return { ok: false, message: 'L\'import est occupé : réessaie dans un instant.' };
    if (state.ctx && state.ctx.isFormula('Projets', 'Acronyme')) return { ok: false, message: 'la colonne Acronyme de Projets est une formule : le widget ne peut pas y écrire' };
    const projets = new Map((state.tables.Projets || []).map(row => [Number(row.id), row])), ops = [], skipped = [];
    (items || []).forEach(item => {
      const row = projets.get(Number(item.id));
      if (!row || String(row.Acronyme == null ? '' : row.Acronyme) !== String(item.from)) { skipped.push(item.label); return; } // changé depuis l'affichage : on n'écrase pas
      if (!item.to || item.to === item.from) return;
      ops.push({ table: 'Projets', kind: 'update', id: Number(item.id), fields: { Acronyme: item.to }, before: { Acronyme: row.Acronyme == null ? '' : row.Acronyme }, label: w.opLabel(item) });
    });
    if (!ops.length) return { ok: false, message: skipped.length ? `${skipped.length} acronyme${skipped.length > 1 ? 's ont' : ' a'} changé depuis l'affichage : relance la comparaison.` : w.none };
    state.writing = true;
    let result = null, failure = '';
    try {
      await ensureJournal();
      result = await L.execute({ phase0: [], phase1: [], phase2: ops }, io());
      if (result.error) failure = CoreUtils.failureReason(result.error, { what: w.what, table: 'Projets' });
    } catch (err) { failure = CoreUtils.failureReason(err, { what: w.what, table: 'Projets' }); }
    state.writing = false;
    if (failure) { state.result = { kind: 'error', message: 'Écriture impossible : ' + failure }; render(); return { ok: false, message: failure }; }
    CoreGrist.invalidateTable(L.JOURNAL_TABLE); CoreGrist.invalidateTable('Projets');
    const message = `✓ ${ops.length} ${w.done(ops.length)} (lot ${result.lot}, annulable dans l'import)${skipped.length ? ` · ${skipped.length} laissé${skipped.length > 1 ? 's' : ''} tel${skipped.length > 1 ? 's' : ''} quel${skipped.length > 1 ? 's' : ''} (changé${skipped.length > 1 ? 's' : ''} depuis l'affichage)` : ''}.`;
    state.result = { kind: 'info', message };
    await load();
    notifyChanged();
    return { ok: true, message, lot: result.lot, written: ops.length, skipped };
  }
  const restoreCutNamesNow = items => restoreNamesNow(items, {
    none: 'Aucun nom coupé à rétablir.', what: 'rétablissement des acronymes coupés',
    opLabel: item => `Acronyme de « ${item.label} » rétabli en entier`,
    done: count => `nom${count > 1 ? 's' : ''} rétabli${count > 1 ? 's' : ''} en entier dans l'acronyme`
  });
  // « Rétablir (N) » les acronymes ÉCRASÉS (Antoine, 10/12/2026, SPARK : trois projets de Grist appelés « Advancing Ebselen ») : l'acronyme d'AVANT, tel que le journal de l'import l'a gardé, est remis en un seul lot
  // annulable (StructureCompareLogic.overwrittenNamesOf). Seule la colonne Acronyme est écrite ; un acronyme changé depuis l'affichage est laissé tel quel et dit.
  const restoreOverwrittenNamesNow = items => restoreNamesNow(items, {
    none: 'Aucun acronyme écrasé à rétablir.', what: 'rétablissement des acronymes écrasés',
    opLabel: item => `Acronyme de « ${item.label} » rétabli : « ${item.to} » (celui d'avant l'écrasement)`,
    done: count => `acronyme${count > 1 ? 's' : ''} d'avant rétabli${count > 1 ? 's' : ''}`
  });

  // Refuser un envoi (il ne compte plus ni pour le tableau ni pour le Dashboard) ou le rétablir : seul Import_Lots change.
  async function changeLotStatus(actions, message) {
    if (!actions.length) return;
    try {
      await CoreGrist.gristInstance.docApi.applyUserActions(actions);
      state.result = { kind: 'info', message };
    } catch (err) { state.result = { kind: 'error', message: 'Changement impossible : ' + CoreUtils.failureReason(err, { what: 'changement de statut d\'un envoi', table: L.LOTS_TABLE }) }; }
    CoreGrist.invalidateTable(L.LOTS_TABLE);
    state.ack = false;
    await load();
  }
  const refuseLot = lot => changeLotStatus(K.planRefusal(state.lots, lot), `Envoi du ${whenFr(K.lotTime(lot))} refusé : il ne compte plus. « Rétablir » le remet à valider.`);
  const restoreLot = lot => changeLotStatus(K.planRestore(state.lots, lot), `Envoi du ${whenFr(K.lotTime(lot))} rétabli : il est de nouveau à valider.`);

  // Les choix de tri d'un projet (rapprochement, valeurs corrigées) n'ont plus d'objet quand le projet quitte la file.
  function forgetChoices(keys) {
    keys.forEach(key => {
      state.decisions.delete(key);
      Array.from(state.edits.keys()).filter(id => id.startsWith(key + '|')).forEach(id => state.edits.delete(id));
    });
    // Brouillon à jour tout de suite : sans cela, le rechargement qui suit (séance « vide ») le relirait et ressusciterait les choix oubliés.
    scheduleDraft();
  }
  async function applyQueueActions(actions, message, errorWhat, table) {
    try {
      await CoreGrist.gristInstance.docApi.applyUserActions(actions);
      state.result = { kind: 'info', message };
    } catch (err) { state.result = { kind: 'error', message: 'Changement impossible : ' + CoreUtils.failureReason(err, { what: errorWhat, table }) }; }
    CoreGrist.invalidateTable(L.SOURCE_TABLE); CoreGrist.invalidateTable(L.LOTS_TABLE);
    state.ack = false;
    await load();
  }
  // Un projet à la fois : ses lignes reçues (envois à valider) gardent l'horodatage du retrait et ne comptent plus.
  async function removeProject(key) {
    state.removing = null;
    const entry = state.entries.find(e => e.key === key), actions = K.planRemoveProject(state.rows, state.lots, key);
    if (!actions.length) { render(); return; }
    recordChoices(`choix de tri de « ${entry ? entry.name : key} » (retiré de la file)`, () => forgetChoices([key]));
    await applyQueueActions(actions, `« ${entry ? entry.name : key} » retiré de la file d'attente (${plural(actions.length, 'ligne', 'lignes')}). Il reste au journal ; « Les remettre » le rétablit, et le prochain envoi du script le remettra aussi.`,
      'retrait d\'un projet de la file d\'attente', L.SOURCE_TABLE);
  }
  // Tout d'un coup : les envois à valider passent en Refuse, les choix de tri des projets concernés sont oubliés.
  async function clearQueue() {
    state.clearing = false;
    const actions = K.planClearQueue(state.lots);
    if (!actions.length) { render(); return; }
    recordChoices('choix de tri des projets de la file vidée', () => forgetChoices(state.entries.filter(entry => K.pendingRowsOf(state.rows, state.lots, entry.key).length).map(entry => entry.key)));
    await applyQueueActions(actions, `File d'attente vidée : ${plural(actions.length, 'envoi refusé', 'envois refusés')}. Rien n'est supprimé : « Rétablir » (dans Envois reçus) les remet à valider.`, 'refus des envois en attente', L.LOTS_TABLE);
  }
  async function restoreRemoved() {
    const actions = K.planRestoreRemoved(state.rows, state.lots);
    if (!actions.length) return;
    await applyQueueActions(actions, `${plural(K.removedProjects(state.rows, state.lots).length, 'projet remis', 'projets remis')} dans la file d'attente.`, 'remise de projets dans la file d\'attente', L.SOURCE_TABLE);
  }

  async function startUndo(lot) {
    await readGrist();
    const isLoad = state.journal.some(row => row.Lot === lot && row.Operation === 'chargement');
    if (isLoad) { try { state.rows = await CoreGrist.getTable(L.SOURCE_TABLE); } catch (err) { /* lecture déjà faite plus haut */ } }
    state.undo = { lot, kind: isLoad ? 'chargement' : 'ecriture', plan: isLoad ? L.planUnload(state.journal, lot, state.rows) : L.planUndo(state.journal, lot, state.tables) };
    render();
  }
  // Le lot du fichier annulé (ou les lots dont l'écriture est annulée) passent en « Annule » dans Import_Lots. Au mieux : l'annulation reste faite.
  async function cancelLots(undo) {
    try {
      let args;
      if (undo.kind === 'chargement') {
        const row = state.journal.find(r => r.Lot === undo.lot && r.Operation === 'chargement');
        let info = {}; try { info = JSON.parse((row && row.Apres) || '{}'); } catch (err) { info = {}; }
        args = { lot: info.lot, note: undo.close ? 'Chargement clos : fichier déjà retiré' : 'Chargement annulé' };
      } else args = { journalLot: undo.lot, note: undo.close ? 'Lot clos : lignes déjà supprimées' : 'Écritures annulées' };
      const actions = L.planLotCancel(state.lots, args);
      if (actions.length) await CoreGrist.gristInstance.docApi.applyUserActions(actions);
      CoreGrist.invalidateTable(L.LOTS_TABLE);
    } catch (err) { console.warn('Import historique : lot non marqué annulé :', err); }
  }
  async function confirmUndo(lot) {
    const undo = state.undo;
    const { mode, ids } = undo ? L.undoMode(undo.plan, undo.kind) : { mode: 'empty', ids: [] };
    if (!undo || undo.lot !== lot || (mode !== 'undo' && mode !== 'close')) return;
    undo.close = mode === 'close';
    try {
      // « Clore » : rien à défaire (lignes déjà supprimées), seules les lignes du journal sont marquées annulées.
      const actions = mode === 'close' ? ids.map(id => ['UpdateRecord', L.JOURNAL_TABLE, Number(id), { Annule: true }])
        : undo.plan.actions.concat(undo.plan.done.map(id => ['UpdateRecord', L.JOURNAL_TABLE, Number(id), { Annule: true }]));
      // Retirer les lignes d'un chargement de fichier est le seul retrait permis dans Import_Financements (js/core/source-guard.js) : le widget l'a ajouté, il le défait.
      const writeAll = async () => { for (let i = 0; i < actions.length; i += L.CHUNK) await CoreGrist.gristInstance.docApi.applyUserActions(actions.slice(i, i + L.CHUNK)); };
      if (undo.kind === 'chargement' && global.SourceGuard) await global.SourceGuard.allowRemoval(global.SourceGuard.removalsIn(actions), writeAll); else await writeAll();
      await cancelLots(undo);
      state.result = { kind: 'undone', tab: boLotIds().has(lot) ? 'bo' : 'ubinvest', done: undo.plan.actions.length, skipped: undo.plan.skipped.length, unit: undo.kind === 'chargement', closed: mode === 'close' };
    } catch (err) { state.result = { kind: 'error', message: 'Annulation impossible : ' + CoreUtils.failureReason(err, { what: 'annulation d\'un lot', table: L.SOURCE_TABLE }) }; }
    state.undo = null;
    await load();
    notifyChanged();
  }

  // Une valeur choisie ou saisie dans l'éditeur ouvert. Renvoie false quand le choix n'est pas fini (l'éditeur reste ouvert).
  function commit(editor) {
    // Champ date jj/mm/aaaa (DateInput) : la valeur échangée reste l'ISO ; une saisie fausse laisse l'éditeur ouvert.
    const isDate = editor.hasAttribute('data-dp');
    const type = editor.getAttribute('data-ih-type'), id = editor.getAttribute('data-ih-in'), value = isDate ? DateInput.iso(editor) : editor.value;
    if (value === null) return false;
    if (type === 'kind') { // nature d'une nouvelle décision : un choix de tri comme les autres, sans effet sur « J'ai relu le tableau » (rien ne s'écrit pour elle)
      if (value === editor.getAttribute('data-ih-default')) state.edits.delete(id); else state.edits.set(id, value);
      return true;
    }
    if (type === 'status') {
      const key = editor.getAttribute('data-ih-row');
      if (value === '') return false;
      if (value === 'new') setDecision(key, { mode: 'new', projectId: null });
      else if (value === 'skip') setDecision(key, { mode: 'skip' });
      else if (value === 'other') { setDecision(key, { mode: 'other', projectId: null }); return false; } // le choix du projet suit
      else if (value === 'child') {
        const parent = editor.closest('.ih-edit') && editor.closest('.ih-edit').querySelector('[data-ih-type="parent"]');
        if (!parent || !parent.value) return false;
        setDecision(key, { mode: 'child', parentId: Number(parent.value), projectId: null });
      }
      else if (value === 'remove') { state.removing = key; state.editing = null; return false; } // la confirmation suit
      else if (value.startsWith('p:')) setDecision(key, { mode: 'project', projectId: Number(value.slice(2)), confirmed: true });
    } else if (type === 'other') {
      if (!value) return false;
      setDecision(editor.getAttribute('data-ih-row'), { mode: 'project', projectId: Number(value), confirmed: true });
    } else if (type === 'insttype') { // instance de Grist choisie pour un nom de l'export (clé inst-type|<nom>) : retenu pour toutes les lignes du même nom
      if (!value) return false;
      state.edits.set(id, value);
    } else if (type === 'conflict') {
      if (value === '') return false;
      if (value === 'skip') setDecision(editor.getAttribute('data-ih-row'), { mode: 'skip' });
      else if (value === 'move') { // les autres N° OPE du projet qui viennent du même projet de Grist suivent (un seul geste pour « tout ce projet est rangé dans le mauvais projet »)
        const found = findEditTarget(id), owner = found && found.line && found.line.conflict ? found.line.conflict.owner : null;
        state.edits.set(id, 'move');
        if (found && found.row && owner) found.row.lines.forEach(item => { if (item.conflict && !item.conflict.resolved && item.conflict.owner === owner) state.edits.set(item.conflict.id, 'move'); });
      } else state.edits.set(id, 'keep'); // l'identifiant du conflit est <projet>|c|<N° OPE>
    } else {
      if (value === '' && editor.tagName === 'SELECT') return false;
      if (value === '') state.edits.delete(id); // champ vidé : retour à la valeur de l'export
      else if (value.startsWith('__rename:')) { if (!L.renameProgramme(state.table, state.edits, id, Number(value.slice(9)))) return false; } // le programme de Grist prend le nom d'UB Invest à l'écriture
      else if (value === '__new' || value === '__other' || value === '__child') { // « Ce n'est pas le même projet » : décision du rapprochement, le projet de Grist n'est pas touché
        const target = findEditTarget(id);
        if (!target) return false;
        setDecision(target.row.key, value === '__new' ? { mode: 'new', projectId: null } : value === '__child' ? { mode: 'child', parentId: null, projectId: null } : { mode: 'other', projectId: null }); // « parent » : le projet parent (proposé) et le type se choisissent ensuite
        state.edits.delete(id); // le nom choisi pour le projet de Grist ne vaut pas pour le nouveau projet
      }
      else L.applyChoice(state.table, state.edits, id, value, state.applyAll);
      if (type === 'cell' && value !== '__new' && value !== '__other' && value !== '__child') confirmLeadByEdit(id);
    }
    state.ack = false;
    return true;
  }

  // Séances de Grist à créer : depuis le 01/12/2026 (Antoine : « juste créer les instances CTO auto, ne garder que si anomalie ») elles sont créées à « Écrire » sans validation quand l'instance est
  // connue ; seul le choix de l'instance de Grist pour un nom inconnu (ou « Pas d'instance pour ce projet ») est un choix de tri : brouillon, annulable avec Ctrl+Z.
  function afterInstanceChoice(message) {
    state.ack = false; state.editing = null; state.editDraft = null;
    recompute(); render();
    if (message) flash(message);
  }

  // « Plus tard » (03/12/2026) : met un projet à régler de côté (catégorie « Plus tard », pas écrit), ou le renvoie vers « À régler ». Un choix du brouillon : annulable, retenu d'un import à l'autre.
  function setLater(rowKey, on) {
    if (!rowKey) return;
    const row = state.table && state.table.rows.find(item => item.key === rowKey);
    recordChoices(on ? 'projet mis de côté (plus tard)' : 'projet renvoyé vers À régler', () => { if (on) state.edits.set(L.laterKey(rowKey), '1'); else state.edits.delete(L.laterKey(rowKey)); });
    state.ack = false; state.editing = null; state.editDraft = null;
    if (on && state.filter === 'todo') state.nextBad = 0;
    recompute(); render();
    const name = row ? `« ${row.entry.name} »` : 'Le projet';
    flash(on ? `${name} est mis de côté : catégorie « Plus tard », pas écrit (Ctrl+Z pour annuler).` : `${name} est renvoyé vers « À régler » (Ctrl+Z pour annuler).`);
  }
  // « Pas d'instance pour ce projet » (01/12/2026) : règle la case orange d'une instance qu'on ne veut pas rattacher ; le projet s'écrit sans. Un choix par projet, annulable.
  function noInstance(rowKey, on) {
    if (!rowKey) return;
    recordChoices(on ? 'projet sans instance' : 'instance à rattacher', () => { if (on) state.edits.set(L.noInstanceKey(rowKey), '1'); else state.edits.delete(L.noInstanceKey(rowKey)); });
    afterInstanceChoice(on ? 'Ce projet sera écrit sans instance rattachée (Ctrl+Z pour annuler).' : '');
  }
  function pickInstanceType(typeKey, id) {
    if (!typeKey || !id) return;
    recordChoices('instance de Grist', () => state.edits.set(typeKey, String(id)));
    afterInstanceChoice('');
  }
  function newInstanceType(typeKey, nName, date) {
    if (!typeKey || !nName || !date) return;
    recordChoices('instance à créer', () => state.edits.set(typeKey, 'new'));
    afterInstanceChoice('L\'instance et ses séances seront créées à « Écrire » (Ctrl+Z pour annuler).');
  }
  function onChange(event) {
    const target = event.target;
    if (global.ImportRattachementsUI && global.ImportRattachementsUI.onChange(event)) return; // cases, natures et chef de file du bloc « Dans Grist »
    if (global.ImportCorrespondancesUI && global.ImportCorrespondancesUI.onChange(event)) return; // changer la correspondance d'un nom d'export (04/12/2026)
    if (target.matches && target.matches('[data-ih-bail-set]')) { chooseBailleur(target.getAttribute('data-ih-bail-set'), 'link', target.value); return; } // « Rattacher à… » un financeur absent de Grands programmes (07/12/2026)
    if (target.matches('[data-ih-colval]') && state.colMenu) { // une case de la fenêtre de colonne : coché = affiché, décoché = masqué
      const col = state.colMenu.col, value = target.getAttribute('data-ih-colval'), hidden = !target.checked;
      keepColPop(() => { setColHidden(col, [value], hidden); render(); });
      return;
    }
    if (target.matches('[data-ih-in]') && target.closest('.ih-edit')) {
      editChanged(target); // 30/11/2026 : un choix dans le panneau d'édition ne s'applique qu'au clic sur Valider
    } else if (target.matches('[data-ih-in]')) {
      if (target.hasAttribute('data-dp') && DateInput.iso(target) === null) return; // saisie à moitié tapée : le champ est signalé, on ne le réaffiche pas
      if (recordChoices(choiceLabel(target), () => commit(target))) state.editing = null;
      recompute(); render();
    } else if (target.matches('[data-ih-all]')) {
      state.applyAll = target.checked;
    } else if (target.matches('[data-ih-scope]')) {
      state.scope = { id: state.editing, value: target.getAttribute('data-ih-scope') }; state.bulk = null;
    } else if (target.id === 'ih-fd-ack') {
      state.fdAck = target.checked;
      const write = $('ih-fd-write'); global.CoreUtils.greyOut(write, !state.fd || !state.fd.plan.actionCount ? 'Rien à écrire' : target.checked ? '' : FD_FIRST);
    } else if (target.id === 'ih-form-accept') {
      state.formAccept = target.checked;
      const publish = $('ih-form-publish'); global.CoreUtils.greyOut(publish, state.formBusy ? 'Écriture en cours' : target.checked ? '' : FORM_FIRST);
    } else if (target.id === 'ih-ack') {
      state.ack = target.checked;
      const btn = $('ih-write');
      global.CoreUtils.greyOut(btn, !state.table.plan.actionCount ? 'Rien à écrire' : target.checked ? '' : ACK_FIRST);
    }
  }

  function onInput(event) {
    if (event.target.matches && event.target.matches('[data-ih-in]') && event.target.closest('.ih-edit')) { editChanged(event.target); return; }
    if (event.target.id === 'ih-fd-search') { state.fdSearch = event.target.value; state._refocus = 'ih-fd-search'; render(); return; }
    if (event.target.id === 'ih-search') { state.search = event.target.value; state._refocus = 'ih-search'; render(); }
    if (event.target.matches && event.target.matches('[data-ih-colsearch]') && state.colMenu) { // la recherche d'une valeur ne redessine que la liste de la fenêtre
      state.colMenu.search = event.target.value;
      const list = colPopEl() && colPopEl().querySelector('[data-ih-collist]');
      if (list) list.innerHTML = colListHtml(state.colMenu.col);
    }
  }

  function goToNextAnomaly() {
    const root = $('ih-root');
    // Les cases rouges ET orange (01/12/2026 : un projet n'est « À régler » que par elles) : sans cela « Prochaine » ne trouvait rien quand il ne restait que des écarts orange.
    const bad = root ? Array.from(root.querySelectorAll('.ih-grid .ih-tr:not(.is-later) .c-bad, .ih-grid .ih-tr:not(.is-later) .c-conf, .ih-grid .ih-tr:not(.is-later) .c-open, .ih-grid .ih-tr:not(.is-later) .ih-ln.c-bad, .ih-grid .ih-tr:not(.is-later) .ih-ln.c-conf')) : [];
    if (!bad.length) return;
    state.nextBad = state.nextBad % bad.length;
    const target = bad[state.nextBad++];
    if (target.scrollIntoView) target.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
    target.classList.add('flash'); setTimeout(() => target.classList.remove('flash'), 1400);
  }

  // Ferme le menu ⋯ Outils, le volet ouvert ou le message d'une seule fois sans toucher au reste de la page.
  function closeTools() {
    state.tools = false;
    const menu = $('ih-tools-menu'), btn = $('ih-tools-btn');
    if (menu) menu.hidden = true;
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }
  function closeDrawers(except) {
    const root = $('ih-root');
    if (!root) return;
    root.querySelectorAll('.ih-vol[open]').forEach(box => { if (box.getAttribute('data-ih-box') !== except) box.open = false; });
  }
  function closeWriteModal(keepScope) {
    state.confirmWrite = false;
    const modal = $('ih-write-modal');
    if (modal) modal.hidden = true;
    if (state.writeScope && !keepScope) { state.writeScope = null; recompute(); render(); } // « Retour » : le plan est de nouveau celui de tout le tableau (« Écrire » le garde : write() l'écrit puis le lève)
  }
  // Ouvre la modale de la ligne OPE ou du projet de Grist ; à sa fermeture l'import relit Grist (les choix faits dans le tableau sont gardés) : un N° OPE ou un programme corrigé là-bas se voit ici aussitôt.
  async function refreshFromGrist() {
    if (state.phase !== 'ready') return;
    try { await readGrist(); analyse(); } catch (err) { console.error('Import historique : relecture après la modale', err); return; }
    // La relecture du BO dépend aussi de Grist (OPE créée, projet ou programme modifié) : ses lignes se recalculent, les choix de la personne sont gardés.
    if (state.fd && state.fd.phase === 'ready') { state.fd.opeKeys = new Set(state.ctx ? state.ctx.ligneIdsByKey.keys() : []); refreshDetail(state.fd); }
    render();
  }
  function whenModalCloses(id, hiddenClass, callback) {
    const modal = document.getElementById(id);
    if (!modal || typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(() => { if (modal.classList.contains(hiddenClass)) { observer.disconnect(); callback(); } });
    observer.observe(modal, { attributes: true, attributeFilter: ['class'] });
  }
  function openReference(el) {
    const opeId = Number(el.getAttribute('data-ih-open-ope')), projectId = Number(el.getAttribute('data-ih-open-project'));
    if (opeId) { if (typeof global.openEditOpeModal === 'function') global.openEditOpeModal(opeId, () => { refreshFromGrist(); }); return; }
    const project = projectId && state.ctx ? state.ctx.projectById.get(projectId) : null;
    if (project && global.ProjectModal && typeof global.ProjectModal.open === 'function') { global.ProjectModal.open(project); whenModalCloses('cp-project-modal', 'cp-hidden', refreshFromGrist); }
  }
  // Un clic ailleurs ferme les menus et bulles de la page (Outils, Colonnes, menu d'une colonne, bulle d'aide, bilan), OÙ QU'IL SOIT : sur la page, mais aussi sur l'en-tête, le sous-header ou le fond
  // (Antoine, 10/12/2026 : un panneau déroulant qui ne se ferme qu'en retournant sur son bouton). L'écoute est sur le DOCUMENT, en capture : celle de la page (`#ih-root`) ne voit pas les clics hors d'elle.
  // Ces fermetures retirent seulement la fenêtre : la ligne cliquée reste vivante (rien n'est redessiné).
  function closeMenusOutside(event) {
    const target = event.target;
    if (!target || !target.closest) return;
    if (state.tools && !target.closest('.ih-tools')) closeTools();
    if (state.colsMenu && !target.closest('.ih-cols')) closeCols();
    if (state.info && !target.closest('.ih-bubble') && !target.closest('[data-ih-info]')) closeInfo();
    if (state.colMenu && !target.closest('.ih-colpop') && !target.closest('[data-ih-colmenu]')) closeColMenu();
    if (state.bilanPop && !target.closest('.ih-pop') && !target.closest('[data-ih-bilan-pop]') && !target.closest('#ih-write-modal')) closeBilanPop();
  }
  // Échap ferme le menu ouvert même quand le focus est retombé sur la page (<body>) : la page ne l'écoutait que si le focus était dedans.
  function escapeMenusOutside(event) {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
    if (!(state.tools || state.colsMenu || state.colMenu || state.bilanPop)) return;
    event.preventDefault();
    closeTools(); closeCols(); closeColMenu(); closeBilanPop();
  }
  function onClick(event) {
    const target = event.target;
    if (!target.closest('.ih-vol')) closeDrawers();
    if (state.editing && !target.closest('.ih-edit') && !target.closest('[data-ih-cell]')) closeEdit(); // un clic ailleurs abandonne la saisie, sans rien appliquer
    const ref = target.closest && target.closest('[data-ih-open-ope], [data-ih-open-project]');
    if (ref) { event.preventDefault(); event.stopPropagation(); openReference(ref); return; } // une référence (N° OPE, projet) ouvre sa modale, jamais la fenêtre de choix de la case qui la contient
    if (global.ImportRattachementsUI && global.ImportRattachementsUI.onClick(event)) return; // bloc « Dans Grist » sous un projet (rattachements, 04/12/2026)
    if (global.ImportRecapUI && global.ImportRecapUI.onClick(event)) return; // tuiles et tableau récap de la fenêtre « Écrire » (07/12/2026)
    if (global.ImportCorrespondancesUI && global.ImportCorrespondancesUI.onClick(event)) return; // fenêtre « Correspondances » (04/12/2026)
    if (global.ImportSensInverseUI && global.ImportSensInverseUI.onClick(event)) return; // section « Dans Grist, à vérifier » (review dans les deux sens, 04/12/2026)
    const infoBtn = target.closest('[data-ih-info]');
    if (infoBtn) {
      const key = infoBtn.getAttribute('data-ih-info');
      if (state.editing) closeEdit();
      state.info = state.info === key ? null : key;
      render();
      return;
    }
    if (target.closest('[data-ih-info-close]')) { closeInfo(); return; }
    // Colonne facultative : un clic déplie la case (tout le texte), un second la replie. Sélectionner du texte à la souris ne la plie pas.
    const xc = target.closest('[data-ih-xc]');
    if (xc && !target.closest('button')) {
      if (global.getSelection && String(global.getSelection() || '').length) return;
      const key = xc.getAttribute('data-ih-xc');
      if (state.xOpen.has(key)) state.xOpen.delete(key); else state.xOpen.add(key);
      render();
      return;
    }
    // « Plus tard » : le bouton est DANS la cellule Statut (qui ouvre un panneau au clic) ; il agit seul, sans ouvrir le panneau.
    const laterEl = target.closest('[data-ih-later], [data-ih-unlater]');
    if (laterEl) { if (laterEl.hasAttribute('data-ih-later')) setLater(laterEl.getAttribute('data-ih-later'), true); else setLater(laterEl.getAttribute('data-ih-unlater'), false); return; }
    // Tri et filtres par colonne (03/12/2026) : le ▾ de l'en-tête ouvre la fenêtre ; ses boutons agissent tout de suite (rien à valider : une préférence d'affichage).
    const colBtn = target.closest('[data-ih-colmenu]');
    if (colBtn) { toggleColMenu(colBtn.getAttribute('data-ih-colmenu'), colBtn.hasAttribute('data-ih-from') ? 'summary' : ''); return; }
    if (target.closest('[data-ih-colmenu-close]')) { closeColMenu(); return; }
    if (state.colMenu) {
      const col = state.colMenu.col, sortBtn = target.closest('[data-ih-sort]'), allBtn = target.closest('[data-ih-colall]');
      if (sortBtn) { keepColPop(() => setSort(col, sortBtn.getAttribute('data-ih-sort'))); return; }
      if (allBtn) { const values = colListed(col).map(item => item.value), hide = allBtn.getAttribute('data-ih-colall') === 'none'; keepColPop(() => { setColHidden(col, values, hide); render(); }); return; }
      if (target.closest('[data-ih-colclear]')) { keepColPop(() => clearColView(col)); return; }
    }
    if (target.closest('[data-ih-colclear-all]')) { clearColView(null); return; }
    if (target.closest('[data-ih-clear-filters]')) { clearDisplayFilters(); return; }
    if (target.classList && target.classList.contains('ih-modal-back')) { closeWriteModal(); return; }
    if (target.tagName === 'OPTION' && target.closest('.ih-edit') && global.SearchSelect) {
      // « Autre projet… » / « Créer une ligne fille… » choisi à la souris : la liste qui apparaît a son champ de recherche, prêt à taper.
      const select = target.closest('select'), panel = target.closest('.ih-edit');
      if (select && select.getAttribute('data-ih-type') === 'status') global.SearchSelect.focusIn(panel.querySelector(select.value === 'other' ? '.ih-edit-other' : select.value === 'child' ? '.ih-edit-child' : '.ih-none'));
    }
    if (target.closest('select, input, label, [data-dp-open]')) return;
    // Une case qui reste à trancher, nommée dans la barre d'un dossier (ligne prêtée à un autre écran) : un clic ouvre sa fenêtre et ramène la case à l'écran.
    const todoBtn = target.closest('[data-ih-todo]');
    if (todoBtn) {
      const id = todoBtn.getAttribute('data-ih-todo'), box = $('ih-root');
      const anchor = box ? Array.from(box.querySelectorAll('[data-ih-cell]')).find(el => el.getAttribute('data-ih-cell') === id) : null;
      if (anchor && anchor.scrollIntoView) anchor.scrollIntoView({ block: 'nearest', inline: 'nearest' }); // la case revient à l'écran AVANT que sa fenêtre se pose dessous
      state.editing = id; state.editDraft = null; state.info = null; state.scope = null; state.bulk = null;
      render();
      return;
    }
    const cell = target.closest('[data-ih-cell]');
    if (cell) {
      const id = cell.getAttribute('data-ih-cell');
      state.editing = state.editing === id ? null : id;
      state.editDraft = null; state.info = null; state.scope = null; state.bulk = null;
      render();
      return;
    }
    const button = target.closest('button, summary');
    if (!button) return;
    if (button.hasAttribute('data-ih-quick')) {
      const select = button.closest('.ih-edit') && button.closest('.ih-edit').querySelector('select[data-ih-in]');
      if (select) { select.value = button.getAttribute('data-ih-quick'); editChanged(select); }
    }
    else if (button.hasAttribute('data-ih-notsame')) notSameProject(button.getAttribute('data-ih-notsame'));
    else if (button.hasAttribute('data-ih-edit-ok')) applyEdit();
    else if (button.hasAttribute('data-ih-bulk-yes')) applyEdit({ confirmed: true });
    else if (button.hasAttribute('data-ih-bulk-one')) { state.scope = null; state.bulk = null; applyEdit({ single: true }); }
    else if (button.hasAttribute('data-ih-bulk-no')) { state.bulk = null; render(); }
    else if (button.hasAttribute('data-ih-edit-create-structure')) createStructureFromEdit();
    else if (button.hasAttribute('data-ih-bail-add')) chooseBailleur(button.getAttribute('data-ih-bail-add'), 'add');
    else if (button.hasAttribute('data-ih-bail-undo')) chooseBailleur(button.getAttribute('data-ih-bail-undo'), 'undo');
    else if (button.hasAttribute('data-ih-inst-none')) noInstance(button.getAttribute('data-ih-inst-none'), true);
    else if (button.hasAttribute('data-ih-inst-some')) noInstance(button.getAttribute('data-ih-inst-some'), false);
    else if (button.hasAttribute('data-ih-inst-pick')) pickInstanceType(button.getAttribute('data-ih-inst-pick'), button.getAttribute('data-ih-id'));
    else if (button.hasAttribute('data-ih-inst-newtype')) newInstanceType(button.getAttribute('data-ih-inst-newtype'), button.getAttribute('data-ih-name'), button.getAttribute('data-ih-date'));
    else if (button.hasAttribute('data-ih-edit-cancel')) closeEdit();
    else if (button.id === 'ih-back') {
      const back = state.dossier && state.dossier.back;
      if (back) { state.dossier = null; back(); return; }
    }
    else if (button.id === 'ih-reload') load();
    else if (button.id === 'ih-draft-retry') { flushDraft().then(() => render()); }
    else if (button.hasAttribute('data-ih-retry-write')) { closeBilanPop(); const opened = openWriteConfirm(); if (!opened.ok) flash(opened.reason); }
    else if (button.hasAttribute('data-ih-fd-retry')) ensureDetailInput().click();
    else if (button.hasAttribute('data-ih-refresh')) { state.result = null; refreshFromGrist(); }
    else if (button.id === 'ih-tools-btn') {
      state.tools = !state.tools;
      const menu = $('ih-tools-menu'); if (menu) menu.hidden = !state.tools;
      button.setAttribute('aria-expanded', String(state.tools));
    }
    else if (button.id === 'ih-cols-btn') {
      state.colsMenu = !state.colsMenu;
      const menu = $('ih-cols-menu'); if (menu) menu.hidden = !state.colsMenu;
      button.setAttribute('aria-expanded', String(state.colsMenu));
    }
    else if (button.hasAttribute('data-ih-col')) {
      const id = button.getAttribute('data-ih-col');
      if (state.cols.has(id)) state.cols.delete(id); else state.cols.add(id);
      saveCols(); state.editing = null; render();
    }
    else if (button.hasAttribute('data-ih-cols-none')) { state.cols.clear(); saveCols(); state.editing = null; render(); }
    else if (button.id === 'ih-pick') { closeTools(); ensureFileInput().click(); }
    else if (button.hasAttribute('data-ih-open-box')) { const id = button.getAttribute('data-ih-open-box'); state.tools = false; closeDrawers(); state.openBoxes.add(id); render(); }
    else if (button.hasAttribute('data-ih-close-box')) { const box = button.closest('[data-ih-box]'); if (box) box.open = false; }
    else if (button.id === 'ih-compact') {
      state.compact = !state.compact;
      try { localStorage.setItem(COMPACT_KEY, state.compact ? '1' : '0'); } catch (err) { /* stockage bloqué : valable pour cette séance seulement */ }
      render();
    }
    else if (button.hasAttribute('data-ih-dismiss-info')) { if (state.result && state.result.kind === 'info') { state.result.hidden = true; clearTimeout(state.result.timer); } const el = button.closest('.ih-info-toast'); if (el) el.remove(); }
    else if (button.hasAttribute('data-ih-bilan-detail')) { state.bilanOpen = !state.bilanOpen; render(); }
    else if (button.hasAttribute('data-ih-embed-dismiss')) { state.embedDismissed = state.result; render(); }
    else if (button.hasAttribute('data-ih-bilan-pop')) { state.bilanPop = !state.bilanPop; render(); }
    else if (button.hasAttribute('data-ih-bilan-close')) closeBilanPop();
    else if (button.hasAttribute('data-ih-bilan-clear')) { state.bilan = null; state.bilanOpen = false; state.bilanPop = false; saveBilan(null); render(); }
    else if (button.hasAttribute('data-ih-prepared-detail')) { state.preparedDetail = !state.preparedDetail; render(); }
    else if (button.hasAttribute('data-ih-dismiss-prepared')) { state.preparedHidden = true; if (state.preparedTimer) { clearTimeout(state.preparedTimer); state.preparedTimer = null; } const el = button.closest('.ih-prepared'); if (el) el.remove(); }
    else if (button.hasAttribute('data-ih-clear-from-drawer')) { closeDrawers(); state.openBoxes.delete('envois'); state.clearing = true; state.tools = true; render(); }
    else if (button.id === 'ih-hist-undo') stepHistory('undo');
    else if (button.id === 'ih-hist-redo') stepHistory('redo');
    else if (button.id === 'ih-write-open') openWriteConfirm();
    else if (button.hasAttribute('data-ih-write-cancel')) closeWriteModal();
    else if (button.id === 'ih-queue-clear') { state.clearing = true; render(); }
    else if (button.id === 'ih-queue-clear-cancel') { state.clearing = false; render(); }
    else if (button.id === 'ih-queue-clear-confirm') { state.tools = false; clearQueue(); }
    else if (button.id === 'ih-queue-unremove') { state.tools = false; restoreRemoved(); }
    else if (button.hasAttribute('data-ih-remove-yes')) removeProject(button.getAttribute('data-ih-remove-yes'));
    else if (button.hasAttribute('data-ih-remove-no')) { state.removing = null; render(); }
    else if (button.id === 'ih-draft-clear') { state.draft.confirm = true; render(); }
    else if (button.id === 'ih-draft-clear-cancel') { state.draft.confirm = false; render(); }
    else if (button.id === 'ih-draft-clear-confirm') { state.tools = false; clearDraft(); }
    else if (button.id === 'ih-upload-confirm') loadFile();
    else if (button.id === 'ih-upload-cancel') { state.upload = null; render(); }
    else if (button.id === 'ih-next') goToNextAnomaly();
    else if (button.id === 'ih-write') { closeWriteModal(true); write().catch(failWrite); }
    else if (button.hasAttribute('data-ih-tab')) { state.tab = button.getAttribute('data-ih-tab') === 'bo' ? 'bo' : 'ubinvest'; state.editing = null; state.colMenu = null; state.undo = null; render(); }
    else if (button.hasAttribute('data-ih-kids')) { state.showKids = !state.showKids; state.editing = null; state.tools = false; render(); }
    else if (button.hasAttribute('data-ih-filter')) { const f = button.getAttribute('data-ih-filter'); state.filter = state.filter === f ? 'all' : f; state.editing = null; render(); }
    else if (button.id === 'ih-fd-pick') ensureDetailInput().click();
    else if (button.id === 'ih-fd-write') writeDetail();
    else if (button.id === 'ih-fd-cancel') { state.fd = null; state.fdAck = false; render(); }
    else if (button.hasAttribute('data-ih-rangs')) fixRangs([Number(button.getAttribute('data-ih-rangs'))]);
    else if (button.hasAttribute('data-ih-rangs-all')) fixRangs(null);
    else if (button.hasAttribute('data-fd-ignore')) fdChoice(f => f.fixes.set(Number(button.getAttribute('data-fd-ignore')), 'ignore'));
    else if (button.hasAttribute('data-fd-restore')) fdChoice(f => f.fixes.delete(Number(button.getAttribute('data-fd-restore'))));
    else if (button.hasAttribute('data-fd-fix')) fdFix(button.getAttribute('data-fd-fix'));
    else if (button.hasAttribute('data-fd-create-ope')) {   // une OPE du fichier absente de Grist : la créer (modale commune), puis relire
      if (typeof global.openCreateOpeModal !== 'function') return;
      global.openCreateOpeModal(button.getAttribute('data-fd-create-ope'), document.createElement('input'));
      if (typeof MutationObserver !== 'undefined') { const watch = new MutationObserver(() => { if (!document.getElementById('cp-ope-modal')) { watch.disconnect(); refreshFromGrist(); } }); watch.observe(document.body, { childList: true }); }
    }
    else if (button.hasAttribute('data-fd-masse')) fdChooseMasse(button.getAttribute('data-fd-masse'), button.getAttribute('data-fd-masse-to'));
    else if (button.hasAttribute('data-fd-comment')) fdOpenComment(button.getAttribute('data-fd-comment'));
    else if (button.hasAttribute('data-fd-save')) fdSaveComment(button.getAttribute('data-fd-save'));
    else if (button.hasAttribute('data-fd-cancel-comment')) fdCloseComment();
    else if (button.hasAttribute('data-fd-projects')) { const key = button.getAttribute('data-fd-projects'); if (state.fdProjects.has(key)) state.fdProjects.delete(key); else state.fdProjects.add(key); render(); }
    else if (button.hasAttribute('data-fd-see-same')) {
      const rows = Array.from(document.querySelectorAll('.ih-fd-row.has-same'));
      const row = rows[(state.fdSame = ((state.fdSame || 0) % (rows.length || 1))) ] || null; state.fdSame += 1;
      if (row) { if (row.scrollIntoView) row.scrollIntoView({ block: 'center', behavior: 'smooth' }); row.classList.add('flash'); setTimeout(() => row.classList.remove('flash'), 1400); }
    }
    else if (button.hasAttribute('data-fd-undo')) fdUndo(button.getAttribute('data-fd-undo'));
    else if (button.id === 'ih-form-create') createForm();
    else if (button.id === 'ih-form-publish') publishForm();
    else if (button.id === 'ih-form-unpublish') unpublishForm();
    else if (button.id === 'ih-form-reload') { readForm().then(render); }
    else if (button.hasAttribute('data-ih-refuse')) refuseLot(button.getAttribute('data-ih-refuse'));
    else if (button.hasAttribute('data-ih-restore')) restoreLot(button.getAttribute('data-ih-restore'));
    else if (button.hasAttribute('data-ih-undo')) startUndo(button.getAttribute('data-ih-undo'));
    else if (button.hasAttribute('data-ih-undo-confirm')) confirmUndo(button.getAttribute('data-ih-undo-confirm'));
    else if (button.hasAttribute('data-ih-undo-cancel')) { state.undo = null; render(); }
  }

  const pageShown = () => { const view = $('view-import-historique'); return !!view && !view.classList.contains('hidden'); };
  function onKeydown(event) {
    if (event.key === 'Escape' && state.fdEdit && event.target.matches && event.target.matches('[data-fd-cin]')) { event.preventDefault(); fdCloseComment(); return; }
    if (event.key === 'Escape' && state.colsMenu) { closeCols(); return; }
    if (event.key === 'Escape' && state.colMenu) { event.preventDefault(); closeColMenu(); return; }
    if (event.key === 'Escape' && (state.tools || state.confirmWrite || (event.target.closest && $('ih-root') && $('ih-root').querySelector('.ih-vol[open]')))) { closeTools(); closeWriteModal(); closeDrawers(); }
    else if (event.key === 'Escape' && state.info && !state.editing) { event.preventDefault(); closeInfo(); }
    else if (event.key === 'Escape' && state.editing) { event.preventDefault(); closeEdit(); }
    else if (event.key === 'Enter' && state.editing && event.target.closest && event.target.closest('.ih-edit') && !event.target.closest('button') && (event.target.tagName !== 'TEXTAREA' || event.ctrlKey || event.metaKey)) { event.preventDefault(); applyEdit(); } // dans un commentaire, Entrée passe à la ligne ; Ctrl+Entrée valide
    else if (event.key === 'Enter' && event.target.matches && event.target.matches('[data-ih-cell], [data-ih-xc]')) event.target.click();
    else if (event.key === 'Enter' && event.target.matches && event.target.matches('[data-fd-cin]')) { event.preventDefault(); fdSaveComment(event.target.getAttribute('data-fd-cin')); }
    else if (event.key === 'Enter' && event.target.matches && event.target.matches('[data-fd-in]')) { event.preventDefault(); fdFix(event.target.getAttribute('data-fd-in')); }
  }

  function onToggle(event) {
    const box = event.target.closest && event.target.closest('[data-ih-box]');
    if (box) {
      const id = box.getAttribute('data-ih-box');
      if (box.open) { state.openBoxes.add(id); if (PILLS.has(id)) { closeDrawers(id); PILLS.forEach(other => { if (other !== id) state.openBoxes.delete(other); }); } }
      else state.openBoxes.delete(id);
      if (id === 'write-detail' && global.ImportRecapUI) global.ImportRecapUI.syncTiles(); // les tuiles suivent le volet : replié, plus aucune n'est allumée
    }
  }

  let wired = false;
  let outsideWired = false;
  function wire() {
    const root = rootEl || $('ih-root');
    if (!root || wired === root) return;
    wired = root;
    root.addEventListener('change', onChange);
    root.addEventListener('input', onInput);
    root.addEventListener('click', onClick);
    root.addEventListener('keydown', onKeydown);
    if (!outsideWired) { outsideWired = true; document.addEventListener('click', closeMenusOutside, true); document.addEventListener('keydown', escapeMenusOutside); } // une fois pour toutes : l'écoute est sur le document
    root.addEventListener('toggle', onToggle, true);
    root.addEventListener('pointerdown', startEditDrag);
    root.addEventListener('dblclick', event => { if (event.target.closest && event.target.closest('[data-ih-drag]') && !event.target.closest('button')) { resetEditPos(); return; } });
    root.addEventListener('dblclick', event => { if (event.target.closest && event.target.closest('.ih-edit select, .ih-edit [data-ih-quick]')) applyEdit(); });
    root.addEventListener('ss-layout', () => { if (state.editing) placeEditPanel(); }); // une liste de recherche s'ouvre ou se réduit : le panneau change de hauteur
    root.addEventListener('scroll', () => { if (state.editing) placeEditPanel(); if (state.info) placeBubble(); if (state.colMenu) placeColPop(); }, true);
    global.addEventListener('resize', () => { if (state.editing) placeEditPanel(); if (state.info) placeBubble(); if (state.colMenu) placeColPop(); });
  }

  async function open() {
    releaseEmbed(); // l'import revient dans sa vue (il pouvait être prêté au Contrôle de gestion)
    state.embedKey = '';
    state.dossier = null; // une ouverture ordinaire (Alt+Maj+I, menu) montre tout le tableau
    wire(); ensureFileInput(); ensureDetailInput();
    if (global.SuiviApp && typeof global.SuiviApp.showView === 'function') global.SuiviApp.showView('view-import-historique');
    else { document.querySelectorAll('.view').forEach(view => view.classList.add('hidden')); $('view-import-historique')?.classList.remove('hidden'); }
    document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.toggle('active', btn.id === 'btn-dashboard')); // l'import fait partie du Dashboard (menu ▾ de l'onglet) : l'onglet reste allumé
    await load();
  }

  // Alt+Maj+I : ouvre l'outil (page cachée, comme le diagnostic de chargement en Alt+Maj+D).
  document.addEventListener('keydown', event => {
    if (event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey && event.code === 'KeyI') { event.preventDefault(); open(); }
    else if (event.key === 'Escape' && state.bilanPop && !state.editing && !state.confirmWrite && !state.info) { event.preventDefault(); closeBilanPop(); } // la bulle du bilan se ferme d'Échap même sans focus dans la page
    else if (event.key === 'Escape' && !event.defaultPrevented && pageShown() && !($('ih-root') && $('ih-root').contains(event.target))) onKeydown(event); // menus (Colonnes, Outils, colonne) et fenêtres : le focus retombe sur <body> quand un clic refait l'écran
    else onHistoryKey(event);
  });

  // Dernière chance d'écrire le brouillon quand la page se ferme ou se cache (la copie locale est déjà écrite).
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushDraft(); });
  global.addEventListener('pagehide', () => { flushDraft(); });

  // Les rattachements (bloc « Dans Grist » sous chaque projet) empruntent l'état, l'historique des choix et le rendu de la page.
  if (global.ImportRattachementsUI) global.ImportRattachementsUI.install({ state: () => state, recordChoices, recompute, render, setDecision });
  if (global.ImportSensInverseUI) global.ImportSensInverseUI.install({ state: () => state, recordChoices, recompute, render });
  if (global.ImportRecapUI) global.ImportRecapUI.install({ state: () => state, render });
  if (global.ImportCorrespondancesUI) global.ImportCorrespondancesUI.install({ state: () => state, recordChoices, recompute, render });
  // Pose des choix au brouillon depuis un autre écran (Contrôle de gestion, « correctifs proposés », 04/12/2026) : mêmes choix, même pile annulable (Ctrl+Z ici), même brouillon que si on les
  // faisait dans le tableau ; rien n'est écrit dans Grist. `change(stores)` modifie { decisions, edits, table } et rend faux si rien n'a pu se poser. Charge la page si elle ne l'est pas encore.
  // Ouvre la fenêtre « Écrire dans Grist » (récapitulatif, case « J'ai relu », bouton) sans passer par la barre d'actions : le Contrôle de gestion l'ouvre tout de suite après un choix posé au brouillon (Antoine,
  // 07/12/2026 : « propose-le moi directement, comme ça je relis et pouf ça part »). `{ ok:false, reason }` quand rien n'est prêt à être écrit (dossiers encore à régler, tout déjà à jour) : la raison est celle
  // de l'infobulle du bouton « Écrire ». La fenêtre vit dans la page de l'import (ou dans la ligne d'import prêtée à un autre écran) : elle doit être affichée.
  // `options.scope` : les clés des dossiers à écrire (« Écrire maintenant » d'un dossier du Contrôle de gestion : ce dossier, et lui seul ; 10/12/2026, Antoine : « quand je clique sur écrire maintenant ça change
  // aussi sur l'autre projet » : le plan reprenait aussi les choix posés plus tôt sur d'autres dossiers). La fenêtre n'annonce et n'écrit que ce plan-là ; fermée ou écrite, le plan redevient celui de tout le tableau.
  function openWriteConfirm(options) {
    const scope = options && Array.isArray(options.scope) && options.scope.length ? options.scope.slice() : null;
    if (state.phase === 'ready' && !state.writing && (scope || state.writeScope)) { state.writeScope = scope; recompute(); render(); }
    const open = $('ih-write-open'), modal = $('ih-write-modal');
    const refuse = reason => { if (state.writeScope) { state.writeScope = null; recompute(); render(); } return { ok: false, reason }; };
    if (state.phase !== 'ready' || !open || !modal) return refuse('L\'import n\'est pas affiché.');
    if (state.writing) return refuse('Une écriture est déjà en cours.');
    if (open.disabled) return refuse(open.getAttribute('title') || 'Rien n\'est prêt à être écrit.');
    state.confirmWrite = true; modal.hidden = false;
    const ack = $('ih-ack'); if (ack) ack.focus();
    return { ok: true, reason: '' };
  }
  async function applyChoices(label, change) {
    if (state.phase !== 'ready') await load();
    if (state.phase !== 'ready' || !state.table) return false;
    const placed = recordChoices(label, () => change({ decisions: state.decisions, edits: state.edits, table: state.table }));
    if (!placed) return false;
    state.ack = false;
    if (state.entries.length) recompute();
    render();
    return true;
  }
  // La ligne d'un dossier dans un autre écran (Contrôle de gestion, 07/12/2026, Antoine : « afficher sa ligne avec ses valeurs dans l'UI du tableau d'import, que je puisse faire les modifs puis tout traiter ») :
  // le VRAI tableau (mêmes cellules, mêmes panneaux, même brouillon, même Ctrl+Z), filtré sur ce dossier, dans un conteneur de l'écran qui l'accueille. Rien n'est copié : #ih-root est déplacé dans le conteneur
  // (ses écouteurs le suivent) et rendu à sa vue par releaseEmbed(). L'écran qui l'accueille appelle releaseEmbed() avant de redessiner le conteneur, puis embedRow() de nouveau.
  // `onChange` est appelé (au plus une fois par tour) quand les choix ou l'écriture changent le tableau.
  let rootEl = null, embedTimer = null;
  // Pendant une lecture ou une écriture, l'écran qui accueille la ligne n'est pas redessiné (il détacherait #ih-root en plein travail et relancerait une lecture) : on attend la fin, puis on le prévient.
  function notifyEmbed() {
    if (!state.embed || !state.embed.onChange || embedTimer) return;
    const flush = () => {
      embedTimer = null;
      if (!state.embed || !state.embed.onChange) return;
      if (state.writing || state.phase === 'loading') { embedTimer = setTimeout(flush, 120); return; }
      state.embed.onChange();
    };
    embedTimer = setTimeout(flush, 0);
  }
  function releaseEmbed() {
    clearTimeout(embedTimer); embedTimer = null;
    const root = rootEl, view = $('view-import-historique'), e = state.embed;
    if (root && view && root.parentNode !== view) view.appendChild(root);
    if (root) root.classList.remove('is-embedded');
    if (!e) return false;
    if (e.host && e.host.classList) e.host.classList.remove('ih-embed');
    Object.assign(state, { filter: e.saved.filter, search: e.saved.search, tab: e.saved.tab, dossier: e.saved.dossier, editing: null, colMenu: null, info: null });
    state.embed = null;
    if (e.bareKey && state.entries && state.entries.length) recompute(); // le tableau redevient celui de l'import (la ligne d'un dossier sans N° OPE n'y a jamais sa place)
    return true;
  }
  async function embedRow(host, key, options) {
    const root = rootEl || $('ih-root'), opts = options || {};
    if (!host || !root || !key) return false;
    rootEl = root; wire();
    if (state.phase === 'loading' && loadingNow) await loadingNow;
    if (refreshing) await refreshing; // les tables viennent d'être relues : la ligne prêtée se dessine sur les données à jour
    if (state.phase !== 'ready') await load();
    if (state.phase !== 'ready' || !state.table || !host.isConnected || (opts.stillWanted && !opts.stillWanted())) return false; // le conteneur peut avoir été redessiné pendant la lecture
    if (state.embed && state.embed.bareKey && state.embed.bareKey !== key) { state.embed.bareKey = null; recompute(); } // le tableau prêté à un dossier sans N° OPE ne contient que lui
    let row = state.table.rows.find(item => item.key === key);
    if (!row && bareDossier(key)) {
      if (!state.embed) state.embed = { saved: { filter: state.filter, search: state.search, tab: state.tab, dossier: state.dossier } };
      state.embed.bareKey = key; recompute();
      row = state.table.rows.find(item => item.key === key);
    }
    if (!row) { if (state.embed && !state.embed.host) { state.embed = null; recompute(); } return false; }
    if (state.embedKey !== key) { state.embedDismissed = state.result; state.embedKey = key; } // le résultat d'une écriture d'avant ne se lit pas sous un autre dossier
    if (!state.embed) state.embed = { saved: { filter: state.filter, search: state.search, tab: state.tab, dossier: state.dossier } };
    state.embed.host = host; state.embed.onChange = typeof opts.onChange === 'function' ? opts.onChange : null;
    state.dossier = { keys: [row.key], label: opts.label || row.entry.name, back: null, backLabel: '' };
    state.tab = 'ubinvest'; state.filter = 'all'; state.search = ''; state.editing = opts.edit === 'status' ? row.key + '|status' : null; state.colMenu = null; state.info = null; // `edit` : « Rattacher à un projet de Grist… » ouvre tout de suite la liste « Quel projet de Grist ? »
    host.classList.add('ih-embed'); host.appendChild(root); root.classList.add('is-embedded');
    render();
    return true;
  }
  // --- Finance V2 (23/12/2026) : les mêmes écritures, demandées par un autre écran -----------------------------------------------------------------------
  // Le plan d'écriture de ces dossiers, et d'eux seuls, sans rien changer à l'import : ce que Finance V2 montre dans « Prêts à écrire » est exactement ce que writeReadyNow écrira.
  const planOf = keys => (state.table && state.ctx ? L.planFromTable(Object.assign({}, state.table, { scope: new Set(keys) }), state.ctx) : null);
  const signatureOf = keys => { const plan = planOf(keys); return plan ? planSignature(plan) : ''; };
  // Écrit ces dossiers, et eux seuls : même journal, même lot annulable, même relecture que « Écrire ». `read` = la signature du plan au moment où la personne l'a relu : s'il a changé depuis, rien n'est écrit.
  // Rend { ok, message, lot }.
  async function writeReadyNow(keys, read) {
    if (!state.writing && state.phase !== 'ready') await load();
    if (state.writing || state.phase !== 'ready' || !state.table) return { ok: false, message: 'L\'import est occupé : réessayez dans un instant.' };
    const wanted = Array.from(new Set(keys || [])), rows = state.table.rows.filter(row => wanted.includes(row.key));
    if (!rows.length || rows.length < wanted.length) return { ok: false, message: 'Ce projet n\'est plus dans le dernier envoi d\'UB Invest : la liste vient d\'être relue.' };
    const blocked = rows.find(row => row.state === 'skip' || row.anomalies || row.state === 'tbd');
    if (blocked) return { ok: false, message: `« ${blocked.entry.name} » a encore une case à choisir.` };
    if (read && signatureOf(wanted) !== read) return { ok: false, message: 'Ce qui sera écrit a changé depuis votre lecture : relisez la liste, puis écrivez.', changed: true };
    state.writeScope = wanted; recompute();
    const count = state.table.plan.actionCount, before = state.result, lost = Array.from(new Set(state.table.rows.filter(row => wanted.includes(row.key)).flatMap(row => row.lostCols || [])));
    if (!count) { state.writeScope = null; recompute(); return { ok: false, message: 'Rien à écrire : tout est déjà à jour dans Grist.' }; }
    await write();
    if (state.writeScope) { state.writeScope = null; recompute(); }
    const result = state.result;
    if (!result || result === before) return { ok: false, message: state.error || 'Grist n\'a pas répondu : réessayez dans un instant.' };
    if (result.kind !== 'written') return { ok: false, message: result.message || 'Écriture impossible.' };
    const value = result.value || {};
    if (value.error) return { ok: false, message: CoreUtils.failureReason(value.error, { what: 'écriture dans Grist', table: 'Projets' }), lot: value.lot };
    return { ok: true, message: `✓ ${rows.length > 1 ? `${rows.length} projets écrits` : `${rows[0].entry.name} écrit`} dans Grist${lost.length ? `, sauf ${lost.length > 1 ? 'les colonnes' : 'la colonne'} ${lost.join(', ')} : Grist ne ${lost.length > 1 ? 'les' : 'la'} connaît pas ou la calcule lui-même` : ''}.`, lot: value.lot };
  }
  // Annule un lot écrit à l'instant (« Annuler » à côté du message, Finance V2) : la même annulation que dans la liste des lots. Rend { ok, message }.
  async function undoLotNow(lot) {
    if (state.writing || state.phase !== 'ready' || !lot) return { ok: false, message: 'L\'import est occupé : réessayez dans un instant.' };
    try { await startUndo(lot); await confirmUndo(lot); }
    catch (err) { state.undo = null; return { ok: false, message: CoreUtils.failureReason(err, { what: 'annulation d\'un lot', table: L.JOURNAL_TABLE }) }; }
    const result = state.result;
    if (!state.undo && result && result.kind === 'undone') return { ok: true, message: `Annulé : ${plural(result.done, 'écriture défaite', 'écritures défaites')}${result.skipped ? `, ${plural(result.skipped, 'gardée', 'gardées')} (valeur changée depuis)` : ''}.` };
    state.undo = null; render();
    return { ok: false, message: result && result.kind === 'error' ? result.message : 'plus rien à défaire dans ce lot (déjà annulé, ou valeurs changées depuis).' };
  }
  // L'écran « BO » (fichier à déposer, relecture, écriture, lots) dans un autre écran : le vrai, déplacé comme la ligne d'un dossier (embedRow), rendu par releaseEmbed().
  async function embedBo(host, options) {
    const root = rootEl || $('ih-root'), opts = options || {};
    if (!host || !root) return false;
    rootEl = root; wire(); ensureDetailInput();
    if (state.phase === 'loading' && loadingNow) await loadingNow;
    if (state.phase !== 'ready') await load();
    if (state.phase !== 'ready' || !host.isConnected || (opts.stillWanted && !opts.stillWanted())) return false;
    if (!state.embed) { state.embed = { saved: { filter: state.filter, search: state.search, tab: state.tab, dossier: state.dossier } }; if (!state.boShown) { state.boShown = true; state.openBoxes.add('detail'); } } // la première fois, le volet est ouvert : c'est pour lui qu'on vient
    state.embed.host = host; state.embed.onChange = typeof opts.onChange === 'function' ? opts.onChange : null;
    state.tab = 'bo'; state.editing = null; state.colMenu = null; state.info = null;
    host.classList.add('ih-embed'); host.appendChild(root); root.classList.add('is-embedded');
    render();
    return true;
  }
  // Ouvre l'import sur un dossier précis (Contrôle de gestion, 07/12/2026 : « afficher sa ligne dans l'UI du tableau d'import, que je puisse faire les modifs puis tout traiter ») : le vrai tableau, filtré sur ce
  // dossier, avec toutes ses actions ; « Tout afficher » rend le tableau entier, « ← Contrôle de gestion » revient là d'où l'on vient. Le pied de page et « Écrire » restent ceux de tout l'import.
  async function openOnDossier(keys, options) {
    const wanted = (keys || []).filter(Boolean);
    await open();
    if (state.phase !== 'ready' || !state.table || !wanted.length) return false;
    const rows = state.table.rows.filter(row => wanted.includes(row.key));
    if (!rows.length) return false;
    const opts = options || {};
    state.dossier = { keys: rows.map(row => row.key), label: opts.label || rows[0].entry.name, back: typeof opts.back === 'function' ? opts.back : null, backLabel: opts.backLabel || '' };
    state.tab = 'ubinvest'; state.filter = 'all'; state.search = ''; state.colHide = {}; state.editing = null; state.colMenu = null;
    render();
    return true;
  }
  global.ImportHistoriquePage = { open, load, render, state, resetState, onFinanceurChanged: () => { state.editing = null; render(); }, write, renameProgrammeNow, keepProgrammeNow, keepProjectNow, linkProjectNow, unlinkProjectNow, createProgrammeNow, createProjectNow, setProjectFieldsNow, removeBailleurNow, removeOpeNow, takeAmountNow, takeLigneAmountsNow, linkAndKeepNow, linkAndTakeNow, fixRangsNow, fixParentNow, restoreCutNamesNow, restoreOverwrittenNamesNow, flushDraft, stepHistory, reconcileAmounts, applyChoices, openWriteConfirm, openOnDossier, refreshFromGrist, embedRow, embedBo, releaseEmbed, planOf, signatureOf, writeReadyNow, undoLotNow, SOURCE_TABLE: L.SOURCE_TABLE, DRAFT_TABLE };
})(window);
