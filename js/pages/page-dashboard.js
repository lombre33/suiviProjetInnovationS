/**
 * Page Dashboard — attribué et consommé du programme (18/11/2026, d'après la maquette validée le 10/11).
 *
 * En haut : deux graphiques à détail progressif (année > programme > projet, et l'inverse) qui se filtrent entre eux et filtrent la
 * liste ; en dessous, un volet par programme (attribué, consommé) qui contient ses projets (attribué, consommé, statut modifiable) ;
 * sous chaque projet, un volet « Dépenses » (lignes de l'export FD02). Les règles de calcul sont dans dashboard-logic.js.
 *
 * Écrit dans Grist : seulement Projets.Statut_operationnel_projet (liste déroulante d'un projet) et la ligne de préférences de
 * l'utilisateur (Preferences_Widget, colonnes Dash_*). La table Depenses_OPE est créée à la première ouverture si elle manque,
 * puis seulement lue (les dépenses y sont importées par ailleurs). Lue à l'ouverture de la page, pas au démarrage du widget.
 *
 * Préférences par utilisateur : années, programmes, statuts, recherche, mesure (CP/AE), graphiques ouverts (repliés par défaut). Les volets ouverts
 * ne sont pas retenus : ils sont repliés à chaque ouverture (demande d'Antoine du 10/11).
 */
(function (global) {
  'use strict';

  const L = global.DashboardLogic;
  const PREFS_TABLE = 'Preferences_Widget';
  const EMAIL_TRIGGER_COLUMN = { id: 'Email_utilisateur', type: 'Text', isFormula: false, formula: 'user.Email', recalcWhen: 0 };
  const PREFS_COLUMNS = [
    { id: 'Dash_annees', type: 'Text' }, { id: 'Dash_programmes', type: 'Text' }, { id: 'Dash_statuts', type: 'Text' },
    { id: 'Dash_recherche', type: 'Text' }, { id: 'Dash_mesure', type: 'Text' }, { id: 'Dash_graphiques', type: 'Text' }, { id: 'Dash_moteur', type: 'Text' }, { id: 'Dash_bailleurs', type: 'Text' }, { id: 'Dash_negatifs', type: 'Text' }, { id: 'Dash_ub_totaux', type: 'Text' }, { id: 'Dash_regroupement', type: 'Text' }, { id: 'Dash_reattributions', type: 'Text' }, { id: 'Dash_horizon', type: 'Text' }
  ];
  const EXPENSES_TABLE = 'Depenses_OPE';
  // Export FD02 « Consommation détaillée des AE », une ligne par objet de gestion. Code_operation = Lignes_OPE.N_OPE.
  const EXPENSES_COLUMNS = [
    { id: 'Exercice', type: 'Int' }, { id: 'Code_operation', type: 'Text' }, { id: 'CRB', type: 'Text' }, { id: 'SO', type: 'Text' },
    { id: 'Sous_SO', type: 'Text' }, { id: 'Nature_depense', type: 'Text' }, { id: 'Code_analytique', type: 'Text' },
    { id: 'Reference_externe_operation', type: 'Text' }, { id: 'Destination', type: 'Text' }, { id: 'Libelle_destination', type: 'Text' },
    { id: 'Num_EJ', type: 'Text' }, { id: 'Type_objet', type: 'Text' }, { id: 'Libelle_objet', type: 'Text' },
    { id: 'Date_creation', type: 'Date' }, { id: 'Fournisseur', type: 'Text' }, { id: 'Etat', type: 'Text' }, { id: 'Date_validation', type: 'Date' },
    { id: 'EJ_montant_budgetaire', type: 'Numeric' }, { id: 'Montant_budgetaire_SF', type: 'Numeric' },
    { id: 'AE_consomme_hors_virement', type: 'Numeric' }, { id: 'AE_consomme_sur_virement', type: 'Numeric' },
    { id: 'AE_consomme', type: 'Numeric' }, { id: 'CP_consomme', type: 'Numeric' }, { id: 'Domaine', type: 'Text' }, { id: 'Donnees_au', type: 'Date' }
  ];
  const EXPENSES_STALE_MS = 60000; // une ouverture de la page relit les dépenses si la lecture a plus d'une minute
  const BAR_PX = 118;
  const VERTICAL_MAX = 6; // au-delà, les colonnes du graphique 1 se chevauchent : barres horizontales défilantes

  const esc = value => CoreUtils.escapeHtml(value);
  const encodeList = CoreUtils.encodeList;
  const decodeList = CoreUtils.decodeList;
  const text = value => (value == null ? '' : String(value).trim());
  const $ = id => document.getElementById(id);
  const table = name => (global.CoreState && CoreState.getTable(name)) || [];

  const state = Object.assign(L.defaultState(), {
    openProgrammes: new Set(), openExpenses: new Set(), openOpes: new Set(), opeFilters: new Map(), openKids: new Set(), orphansOpen: false, reconOpen: false, reconCauses: new Set(), reconMore: new Set(), reconOut: new Set(), // jamais retenus : repliés à chaque ouverture
    expenses: [], grands: [], refNames: {}, endHistory: new Map(), financeurs: new Map(), installes: new Map(), consommes: new Map(), decisions: new Map(), opeDates: new Map(), exportRaw: [], importRows: [], importLots: [], importAux: {}, expensesState: 'idle', expensesAt: 0, expensesError: '',
    alertsOpen: false, alertsTab: '', alertsMore: false, alertsHorizon: 6, // le tiroir se referme à chaque ouverture ; l'horizon est retenu par personne
    ubTotals: { inn: {}, idex: {} } // totaux attribués par année lus sur le site d'UB Invest et saisis dans le contrôle de gestion (retenus par personne : Dash_ub_totaux)
  });
  let model = null;
  let alerts = null;
  let control = null; // contrôle des montants OPE / Projets (OpeControlLogic)
  let recon = null; // rapprochement du total attribué avec UB Invest (DashboardLogic.reconcileAttribue), null sans export chargé
  let datasetCache = null;
  let statusRefresh = null;
  let waitingCache = null; // projets en attente dans l'import (ImportWaitingLogic), recalculés seulement quand une donnée change

  function resetState() {
    Object.assign(state, L.defaultState(), { openProgrammes: new Set(), openExpenses: new Set(), openOpes: new Set(), opeFilters: new Map(), openKids: new Set(), orphansOpen: false, reconOpen: false, reconCauses: new Set(), reconMore: new Set(), reconOut: new Set(), expenses: [], expensesState: 'idle', expensesAt: 0, expensesError: '', alertsOpen: false, alertsTab: '', alertsMore: false, alertsHorizon: 6, ubTotals: { inn: {}, idex: {} } });
    model = null; alerts = null; control = null; recon = null; datasetCache = null; waitingCache = null;
    dropBi(); biFailure = null;
    clearTimeout(statusRefresh); statusRefresh = null;
    clearTimeout(waitingTimer); waitingTimer = null;
  }
  const isVisible = () => { const view = $('view-dashboard'); return !!view && !view.classList.contains('hidden'); };

  // --- Données ----------------------------------------------------------------------------------------
  // Montants négatifs (filtre macro, 08/12/2026) : les lignes OPE, les dépenses et l'export se lisent par NegativeAmounts (écartés par défaut), jamais en brut.
  const NA = global.NegativeAmounts;
  const negatives = (source, rows) => (NA ? NA.apply(source, rows) : rows);
  function getDataset() {
    const source = { projets: table('Projets'), programmes: table('Programmes'), lignes: negatives('lignes', table('Lignes_OPE')), depenses: negatives('depenses', state.expenses), grandsProgrammes: state.grands, refNames: state.refNames, financeurs: state.financeurs, decisions: state.decisions, opeDates: state.opeDates };
    if (datasetCache && Object.keys(source).every(key => datasetCache.source[key] === source[key])) return datasetCache.dataset;
    const dataset = L.buildDataset(source);
    datasetCache = { source, dataset };
    return dataset;
  }
  const statusChoices = () => (global.CoreGrist && CoreGrist.columnChoices ? CoreGrist.columnChoices('Projets', 'Statut_operationnel_projet') : []);

  // Axe et actions des programmes : si ces colonnes sont des références, Grist rend des identifiants ; on lit les noms dans la table cible (colonne affichée réglée dans Grist).
  async function loadRefNames() {
    const out = {};
    if (!global.CoreGrist || typeof CoreGrist.refDisplay !== 'function') return out;
    for (const col of ['Axe_InnovationS', 'Actions_InnovationS']) {
      const info = CoreGrist.refDisplay('Programmes', col);
      if (!info) continue;
      let rows = [];
      try { rows = await CoreGrist.getTable(info.table); } catch (err) { console.warn(`Lecture de ${info.table} impossible (noms de ${col}) :`, err.message); }
      out[col] = L.refNameMap(rows, info.column);
    }
    return out;
  }

  // L'export UB Invest et ce que la page d'import en fait : lecture seule, au mieux (une table illisible = pas de détail, la page ne s'arrête pas).
  //  - attribué par financeur : dernières versions de Import_Financements (DashboardLogic.exportLines) ;
  //  - projets en attente dans l'import : l'export, le brouillon de tri et les tables dont l'import rapproche (ImportWaitingLogic).
  async function loadImportData() {
    ['Import_Financements', 'Import_Lots', 'Import_Brouillon', 'Import_Journal'].forEach(name => CoreGrist.invalidateTable && CoreGrist.invalidateTable(name));
    const rows = (await CoreGrist.getTable('Import_Financements').catch(() => [])) || [];
    const lots = rows.length ? (await CoreGrist.getTable('Import_Lots').catch(() => [])) || [] : [];
    const aux = {};
    if (rows.length) {
      const read = async name => (await CoreGrist.getTable(name).catch(() => null)) || null;
      aux.draft = (await read('Import_Brouillon')) || [];
      aux.journal = (await read('Import_Journal')) || []; // l'acronyme d'avant de chaque projet (acronymes écrasés)
      aux.structures = (await read('Structures')) || [];
      aux.seances = await read('Suivi_Instance');
      aux.instanceTypes = (await read('Instances')) || [];
    }
    state.importRows = rows; state.importLots = lots; state.importAux = aux; waitingCache = null;
    state.exportRaw = L.exportLinesRaw(rows, lots);
    state.noOpeRaw = L.noOpeLinesRaw(rows, lots); state.exportAll = state.exportRaw.concat(state.noOpeRaw); // R3 : les lignes de l'export sans N° OPE comptent dans le total d'UB Invest (rien d'autre n'en dit le montant)
    deriveExport();
  }
  // Ce que le Dashboard tire de l'export, lu selon le réglage « Montants négatifs » (relu quand le réglage change : la même lecture que les lignes OPE et les dépenses).
  function deriveExport() {
    const active = negatives('export', state.exportRaw);
    state.financeurs = L.financeurSplit(active);
    state.noOpe = negatives('export', state.noOpeRaw || []);
    state.consommes = L.consommeSplit(state.exportRaw); // consommé et disponible d'UB Invest, lus tels que le dernier envoi les porte (la même lecture que celle qui écrit la ligne OPE)
    state.installes = L.installeSplit(state.exportRaw); // l'installé d'UB Invest (« Montant total ») : tel que le dernier envoi le porte, sans le filtre des négatifs
    state.decisions = L.decisionSplit(active);
    state.opeDates = L.opeDatesSplit(active);
  }

  // Relit les données d'import (export, envois, brouillon, structures, séances, instances, grands programmes) : après une écriture de l'import, l'application les relit avec les tables de Grist,
  // sinon la comparaison rejoue l'import sur un brouillon et des envois d'avant l'écriture (un projet créé resterait « absent du Dashboard »). Au mieux : une table illisible = pas de détail.
  async function reloadImportData() {
    if (!global.CoreGrist || !CoreGrist.gristInstance) return false;
    try {
      state.grands = await CoreGrist.getTable('Grands_Programmes').catch(() => state.grands);
      await loadImportData();
      return true;
    } catch (err) { console.warn('Données d\'import du Dashboard non relues :', err.message || err); return false; }
  }

  async function loadExpenses(force) {
    if (!global.CoreGrist || !CoreGrist.gristInstance) return;
    if (state.expensesState === 'loading') return;
    if (!force && state.expensesState === 'ready' && Date.now() - state.expensesAt < EXPENSES_STALE_MS) return;
    state.expensesState = 'loading';
    try {
      try { await CoreGrist.ensureTable(EXPENSES_TABLE, EXPENSES_COLUMNS); }
      catch (err) { console.warn(`Création de ${EXPENSES_TABLE} impossible (droits ?) :`, err.message); }
      // Grands programmes : les noms des bailleurs notés sur les lignes OPE (liste de références) ; table illisible = pas de nom, le Dashboard ne s'arrête pas.
      state.grands = await CoreGrist.getTable('Grands_Programmes').catch(() => []);
      state.refNames = await loadRefNames();
      // Journal de l'import UB Invest : l'historique de la date de fin de chaque OPE (bulle au survol). Illisible = pas d'historique, la page ne s'arrête pas.
      try { state.endHistory = L.endHistory(await CoreGrist.getTable('Import_Journal')); } catch (err) { state.endHistory = new Map(); }
      try { await loadImportData(); } catch (err) { state.financeurs = new Map(); state.installes = new Map(); state.consommes = new Map(); state.decisions = new Map(); state.opeDates = new Map(); state.exportRaw = []; state.noOpeRaw = []; state.noOpe = []; state.exportAll = []; state.importRows = []; state.importAux = {}; waitingCache = null; }
      state.expenses = await CoreGrist.getTable(EXPENSES_TABLE);
      state.expensesState = 'ready'; state.expensesAt = Date.now(); state.expensesError = '';
    } catch (err) {
      state.expensesState = 'error'; state.expensesError = err.message || String(err); state.expenses = [];
      console.warn(`Lecture de ${EXPENSES_TABLE} impossible :`, err.message);
    }
    render();
  }

  // --- Rendu -------------------------------------------------------------------------------------------
  const ICON_CHEVRON = '<svg class="db-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"></path></svg>';
  const ICON_CHECK = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10"></path></svg>';
  const pillStyle = status => { const c = L.statusColors(status); return `background:${c.bg};color:${c.fg}`; };

  function barsHtml(chartKey, chart) {
    const max = BAR_PX;
    return `<div class="db-cols">${chart.items.map((item, index) => {
      const hAtt = Math.max(item.att > 0 ? 3 : 0, Math.round(item.ratio.att * max)), hCons = Math.max(item.cons > 0 ? 3 : 0, Math.round(item.ratio.cons * max));
      const tag = chart.level < 2 ? 'button' : 'div';
      const attrs = chart.level < 2 ? ` type="button" data-db-bar="${chartKey}:${index}"` : '';
      return `<${tag} class="db-col${item.over ? ' is-over' : ''}${chart.level < 2 ? '' : ' is-static'}"${attrs} aria-label="${esc(`${item.label} : attribué ${L.eur(item.att)}, consommé ${L.eur(item.cons)}`)}">` +
        `<span class="db-tip"><span>Attribué ${esc(L.eur(item.att))}</span><span>Consommé ${esc(L.eur(item.cons))}</span></span>` +
        `<span class="db-pct${item.warn ? ' is-warn' : (item.full ? ' is-full' : '')}">${esc(item.pct)}</span>` +
        `<span class="db-vbar" style="height:${Math.max(hAtt, hCons)}px"><span class="db-vfill" style="height:${hCons}px"></span></span>` +
        `<span class="db-lbl"><b>${esc(item.label)}</b><span>${esc(L.compact(item.att))}</span></span></${tag}>`;
    }).join('')}</div>`;
  }
  function rowsHtml(chartKey, chart) {
    return `<div class="db-hrows">${chart.items.map((item, index) => {
      const tag = chart.level < 2 ? 'button' : 'div';
      const attrs = chart.level < 2 ? ` type="button" data-db-bar="${chartKey}:${index}"` : '';
      return `<${tag} class="db-hrow${item.over ? ' is-over' : ''}${chart.level < 2 ? '' : ' is-static'}"${attrs} title="${esc(`Attribué ${L.eur(item.att)} · Consommé ${L.eur(item.cons)}`)}">` +
        `<span class="db-hname">${esc(item.label)}</span>` +
        `<span class="db-htrack"><span class="db-hatt" style="width:${(item.ratio.att * 100).toFixed(1)}%"></span><span class="db-hcons" style="width:${(item.ratio.cons * 100).toFixed(1)}%"></span></span>` +
        `<span class="db-hpct${item.warn ? ' is-warn' : (item.full ? ' is-full' : '')}">${esc(item.pct)}</span><span class="db-hamt">${esc(L.compact(item.att))}</span></${tag}>`;
    }).join('')}</div>`;
  }
  function chartCard(chartKey, chart, vertical) {
    const crumbs = chart.crumbs.map((crumb, index) =>
      `<button type="button" class="db-crumb${crumb.current ? ' is-current' : ''}" data-db-crumb="${chartKey}:${index}"${crumb.current ? ' aria-current="true"' : ''}>${index ? '<span class="db-sep">›</span>' : ''}${esc(crumb.label)}</button>`).join('');
    const body = chart.items.length ? (vertical ? barsHtml(chartKey, chart) : rowsHtml(chartKey, chart)) : '<p class="db-chart-empty">Rien à afficher pour ces filtres.</p>';
    return `<div class="db-card"><div class="db-chead"><nav class="db-crumbs" aria-label="Niveau de détail">${crumbs}</nav>` +
      `<span class="db-hint">${chart.level < 2 ? 'Cliquer pour détailler' : ''}</span></div>${body}</div>`;
  }
  function chartsHtml(m) {
    const kpi = m.kpi;
    return `<div class="db-charts-grid"><div class="db-card db-kpis">` +
      `<div><span class="db-kl"><i class="db-sw db-sw-att"></i>Attribué</span><strong class="db-kv" id="db-kpi-att">${esc(L.eur(kpi.att))}</strong></div>` +
      `<div><span class="db-kl"><i class="db-sw db-sw-cons"></i>Consommé (${m.measure})</span><strong class="db-kv" id="db-kpi-cons">${esc(L.eur(kpi.cons))}</strong>` +
      `<div class="db-kbar"><div class="db-kfill${kpi.over ? ' is-over' : ''}" style="width:${Math.min(100, kpi.pctN)}%"></div></div>` +
      `<span class="db-kp"><b class="db-kpp${L.exceeds(kpi.cons, kpi.att) ? ' is-warn' : (L.isFull(kpi.cons, kpi.att) ? ' is-full' : '')}">${esc(kpi.pct)}</b> · reste ${esc(L.eur(kpi.reste))}</span></div></div>` +
      chartCard('A', m.chartA, m.chartA.items.length <= VERTICAL_MAX) + chartCard('B', m.chartB, false) + '</div>';
  }

  // Explication de la pastille « écart » : ce que dit la ligne OPE, ce que dit le détail, et l'écart (ligne par ligne si plusieurs).
  function gapTitle(gap) {
    if (gap.kind === 'nodetail') return `Aucun détail de dépense pour ${gap.items.length > 1 ? 'ces lignes OPE' : 'cette ligne OPE'} (${L.eur(gap.CP)} consommés au total).`;
    return `Écart entre la ligne OPE (${L.eur(gap.CP)} CP) et le détail des dépenses (${L.eur(gap.detailCP)}) : ${gapSigned(gap.diffCP)}.`;
  }
  const gapSigned = value => `${value > 0 ? '+' : ''}${L.eur(value)}`;
  function gapNoteHtml(gap) {
    if (!gap) return '';
    const head = gap.kind === 'nodetail'
      ? `Aucun détail de dépense n'a été importé pour ${gap.items.length > 1 ? 'ces lignes OPE' : 'cette ligne OPE'} : ${esc(L.eur(gap.CP))} CP consommés au total sur la ligne.`
      : `Écart entre la ligne OPE et le détail des dépenses (tous exercices) : la ligne indique ${esc(L.eur(gap.CP))} CP, le détail en totalise ${esc(L.eur(gap.detailCP))}, soit ${esc(gapSigned(gap.diffCP))}.`;
    const ae = gap.withAE && gap.kind === 'gap' && Math.abs(gap.diffAE) > L.GAP_TOLERANCE ? ` En AE : ${esc(L.eur(gap.AE))} sur la ligne, ${esc(L.eur(gap.detailAE))} au détail (${esc(gapSigned(gap.diffAE))}).` : '';
    const lines = gap.items.length > 1 || gap.kind === 'gap' && gap.items.length === 1 && gap.items[0].kind === 'nodetail'
      ? `<ul class="db-gap-list">${gap.items.map(item => `<li><b>${esc(item.code)}</b> : ${item.kind === 'nodetail' ? `sans détail (${esc(L.eur(item.CP))} sur la ligne)` : `ligne ${esc(L.eur(item.CP))}, détail ${esc(L.eur(item.detailCP))} (${esc(gapSigned(item.diffCP))})`}</li>`).join('')}</ul>` : '';
    return `<div class="db-gap-note is-${gap.kind}"><p>${head}${ae}</p>${lines}</div>`;
  }
  function gapBadgeHtml(project) {
    const gap = project.gap;
    if (!gap) return '';
    return `<button type="button" class="db-gap is-${gap.kind}" data-db-exp="${esc(project.id)}" title="${esc(gapTitle(gap))}" aria-expanded="${state.openExpenses.has(project.id)}" aria-label="${esc(`${project.label} : ${gapTitle(gap)}`)}">${gap.kind === 'nodetail' ? 'sans détail' : 'écart'}</button>`;
  }

  // Une dépense d'une OPE partagée est comptée au prorata de la part du projet (copie dont `part` est le poids) : la bulle dit le montant d'origine.
  const expensePartTitle = e => (e.part ? ` title="${esc(`Part du projet : ${String(Math.round(e.part * 1000) / 10).replace('.', ',')} % de la dépense (AE ${L.eur(e.AE / e.part)}, CP ${L.eur(e.CP / e.part)})`)}"` : '');
  function expensesHtml(list, extra, gap) {
    const note = amount => `<p class="db-exp-note">${esc(L.eur(amount))} consommés sur la ligne OPE sans détail de dépense (total de la ligne OPE, non ventilé par année).</p>`;
    const gapNote = gapNoteHtml(gap);
    if (!list.length) return (extra ? note(extra) : '<p class="db-exp-empty">Aucune dépense détaillée pour ces années.</p>') + gapNote;
    const ae = list.reduce((sum, e) => sum + e.AE, 0), cp = list.reduce((sum, e) => sum + e.CP, 0);
    const rows = list.map(e => `<tr><td class="db-nowrap">${esc(e.date ? e.date.split('-').reverse().join('/') : '')}</td><td>${esc(e.fournisseur)}</td>` +
      `<td class="db-exp-obj" title="${esc(e.libelle)}">${esc(e.libelle)}</td><td class="db-nowrap">${esc(e.ej)}</td><td title="${esc(e.destinationLibelle)}">${esc(e.nature)}${e.destination ? ` · ${esc(e.destination)}` : ''}</td>` +
      `<td>${esc(e.etat)}</td><td class="db-num"${expensePartTitle(e)}>${e.AE ? esc(L.eur(e.AE)) : ''}</td><td class="db-num"${expensePartTitle(e)}>${e.CP ? esc(L.eur(e.CP)) : ''}</td></tr>`).join('');
    return `<div class="db-exp-scroll"><table class="db-exp-table"><thead><tr><th>Date</th><th>Fournisseur</th><th>Objet</th><th>N° EJ</th><th>Nature · destination</th><th>État</th><th class="db-num">AE</th><th class="db-num">CP</th></tr></thead>` +
      `<tbody>${rows}</tbody><tfoot><tr><td colspan="6">${list.length} dépense${list.length > 1 ? 's' : ''}</td><td class="db-num">${esc(L.eur(ae))}</td><td class="db-num">${esc(L.eur(cp))}</td></tr></tfoot></table></div>` +
      (extra ? note(extra) : '') + gapNote;
  }


  // « + Idex » (ou « + InnovationS » en mode Idex seul) : le projet a une OPE d'un autre bailleur, non comptée dans ses montants.
  function idexBadgeHtml(entry) {
    if (!entry.excludedOpes || !model) return '';
    const b = model.bailleur;
    const label = b.idex && !b.innovations ? '+ InnovationS' : '+ Idex';
    const which = b.idex && !b.innovations ? 'InnovationS' : 'Idex';
    const n = entry.excludedOpes;
    return `<span class="db-idex" title="${esc(`${n > 1 ? `${n} OPE de ce projet ont` : '1 OPE de ce projet a'} pour bailleur ${which} : non comptée${n > 1 ? 's' : ''} dans ces montants (puces du bandeau pour les ajouter).`)}">${label}</span>`;
  }

  // --- Détail d'un projet : une ligne par OPE, puis les dépenses de l'OPE en trois blocs par grande masse ---------------------
  const MASSE_BLOCKS = [['M10_Fonctionnement', 'Fonctionnement'], ['M20_Investissement', 'Investissement'], ['M30_Personnel', 'Personnel'], ['', 'Autres dépenses (masse non reconnue)']];
  const opeFilter = key => state.opeFilters.get(key) || { from: '', to: '', q: '', sort: 'date', dir: 'desc' };
  const opeFilterActive = f => !!(f.from || f.to || text(f.q));
  const dateIso = value => text(value);
  function opeVisibleExpenses(ope) {
    const f = opeFilter(ope.key), q = L.fold(f.q);
    const list = ope.expenses.filter(e => {
      if (f.from && (!e.date || e.date < f.from)) return false;
      if (f.to && (!e.date || e.date > f.to)) return false;
      if (q && !L.fold(`${e.fournisseur} ${e.libelle} ${e.ej} ${e.nature} ${e.destinationLibelle} ${e.etat}`).includes(q)) return false;
      return true;
    });
    const dir = f.dir === 'asc' ? 1 : -1;
    const by = { date: e => e.date || '', fournisseur: e => L.fold(e.fournisseur), libelle: e => L.fold(e.libelle), AE: e => e.AE, CP: e => e.CP, ej: e => e.ej }[f.sort] || (e => e.date || '');
    return list.slice().sort((a, b) => { const x = by(a), y = by(b); return (x < y ? -1 : x > y ? 1 : 0) * dir || a.id - b.id; });
  }
  function sortHead(key, label, ope, extraClass) {
    const f = opeFilter(ope.key), on = f.sort === key;
    return `<th${extraClass ? ` class="${extraClass}"` : ''} aria-sort="${on ? (f.dir === 'asc' ? 'ascending' : 'descending') : 'none'}"><button type="button" class="db-sortbtn${on ? ' is-sorted' : ''}" data-db-opesort="${esc(ope.key)}:${key}" title="Trier par ${esc(label.toLowerCase())}">${esc(label)}${on ? (f.dir === 'asc' ? ' ▲' : ' ▼') : ''}</button></th>`;
  }
  // D'où vient l'attribué d'une OPE (bulle sur le montant) : la ligne OPE (import UB Invest) par défaut, le saisi dans Projets en repli.
  // Une OPE partagée dont chaque projet a sa part saisie (Antoine, 10/12/2026 : « chaque projet sa part ») : le projet compte sa part de la ligne, attribué ET consommé.
  const partPct = part => `${String(Math.round(part.weight * 1000) / 10).replace('.', ',')} %`;
  function partTitle(part) {
    return `Part du projet : ${partPct(part)} de la ligne OPE ${part.code} partagée par ${part.holders} projets (total ${L.eur(part.total)}), d'après son budget saisi dans Projets. Le consommé est réparti de la même façon.`;
  }
  function partBadgeHtml(ope) {
    return ope.part ? `<span class="db-part" tabindex="0" title="${esc(partTitle(ope.part))}">Part ${esc(partPct(ope.part))}</span>` : '';
  }
  function attTitle(ope) {
    if (ope.part) return partTitle(ope.part);
    if (ope.attSource !== 'ope') return ope.withoutLine ? 'Aucune ligne OPE reliée : attribué saisi dans Projets' : 'Attribué saisi dans Projets (aucun montant UB Invest sur la ligne OPE)';
    return ope.shared ? 'Compris dans l\'attribué de l\'OPE porté par un autre projet (même ligne OPE)' : 'Attribué d\'après la ligne OPE (import UB Invest)';
  }
  function projectAttTitle(entry) {
    if ((entry.opes || []).some(ope => ope.part)) return 'Attribué d\'après la ligne OPE (import UB Invest) ; pour une OPE partagée, la part du projet (son budget saisi dans Projets)';
    if (entry.attShared) return 'Compris dans l\'attribué de l\'OPE porté par un autre projet (même ligne OPE)';
    if (entry.attSource === 'ope') return 'Attribué d\'après la ligne OPE (import UB Invest)';
    return entry.attSource === 'mixte' ? 'Attribué : ligne OPE (import UB Invest) pour certaines OPE, saisi dans Projets pour les autres' : 'Attribué saisi dans Projets (aucun montant UB Invest sur la ligne OPE)';
  }
  function masseBlockHtml(ope, mass, label, list) {
    const m = model ? model.measure : 'CP';
    const rows = list.filter(e => e.masse === mass);
    const cons = rows.reduce((sum, e) => sum + e[m], 0);
    const att = mass && ope.attMasse ? ope.attMasse[mass] : null; // null : attribué lu sur la ligne OPE, UB Invest ne le répartit pas par masse
    const fig = att !== null ? `<span>Attribué <b>${esc(L.eur(att))}</b></span><span>Consommé ${m} <b>${esc(L.eur(cons))}</b></span>` : `<span>Consommé ${m} <b>${esc(L.eur(cons))}</b></span>`;
    const head = `<div class="db-mhead"><b>${esc(label)}</b><span class="db-tag">${rows.length} dépense${rows.length > 1 ? 's' : ''}</span><span class="db-mfig">${fig}</span></div>`;
    if (!rows.length) return `<div class="db-mblock" data-db-masse="${esc(mass || 'autres')}">${head}<p class="db-exp-empty">Aucune dépense détaillée${opeFilterActive(opeFilter(ope.key)) ? ' pour ce filtre' : ' pour ces années'}.</p></div>`;
    const ae = rows.reduce((sum, e) => sum + e.AE, 0), cp = rows.reduce((sum, e) => sum + e.CP, 0);
    const body = rows.map(e => `<tr><td class="db-nowrap">${esc(e.date ? e.date.split('-').reverse().join('/') : '')}</td><td>${esc(e.fournisseur)}</td>` +
      `<td class="db-exp-obj" title="${esc(e.libelle)}">${esc(e.libelle)}</td><td class="db-nowrap">${esc(e.ej)}</td><td title="${esc(e.destinationLibelle)}">${esc(e.nature)}${e.destination ? ` · ${esc(e.destination)}` : ''}</td>` +
      `<td>${esc(e.etat)}</td><td class="db-num"${expensePartTitle(e)}>${e.AE ? esc(L.eur(e.AE)) : ''}</td><td class="db-num"${expensePartTitle(e)}>${e.CP ? esc(L.eur(e.CP)) : ''}</td></tr>`).join('');
    return `<div class="db-mblock" data-db-masse="${esc(mass || 'autres')}">${head}<div class="db-exp-scroll"><table class="db-exp-table"><thead><tr>` +
      `${sortHead('date', 'Date', ope)}${sortHead('fournisseur', 'Fournisseur', ope)}${sortHead('libelle', 'Objet', ope)}${sortHead('ej', 'N° EJ', ope)}<th>Nature · destination</th><th>État</th>${sortHead('AE', 'AE', ope, 'db-num')}${sortHead('CP', 'CP', ope, 'db-num')}</tr></thead>` +
      `<tbody>${body}</tbody><tfoot><tr><td colspan="6">${rows.length} dépense${rows.length > 1 ? 's' : ''}</td><td class="db-num">${esc(L.eur(ae))}</td><td class="db-num">${esc(L.eur(cp))}</td></tr></tfoot></table></div></div>`;
  }
  // Les trois blocs (et « Autres » seulement quand une dépense n'est pas classée), réécrits seuls pendant la frappe d'un filtre.
  function opeBlocksHtml(ope) {
    const list = opeVisibleExpenses(ope);
    const hasOther = list.some(e => !e.masse);
    return MASSE_BLOCKS.filter(([mass]) => mass || hasOther).map(([mass, label]) => masseBlockHtml(ope, mass, label, list)).join('');
  }
  // Le numéro d'une OPE est un bouton qui ouvre sa fiche (modale « Modifier la ligne OPE », Antoine 01/12/2026) : un bouton par ligne OPE.
  const opeCodeButtons = lines => lines.map(line => `<button type="button" class="db-ocode db-ocode-btn" data-db-ope-open="${esc(line.id)}" title="Ouvrir la ligne OPE">${OpeType.iconFor(line)}${esc(line.code || 'N° à venir')}</button>`).join('<span class="db-ocode-sep">, </span>');
  function opePanelHtml(entry, ope) {
    const f = opeFilter(ope.key);
    const tools = `<div class="db-ope-tools"><label>Du ${DateInput.markup({ cls: 'db-dp', iso: f.from, aria: `Dépenses de ${ope.codes[0] || 'l\'OPE'} à partir du`, attrs: `data-db-opedate="from:${esc(ope.key)}"` })}</label>` +
      `<label>au ${DateInput.markup({ cls: 'db-dp', iso: f.to, aria: `Dépenses de ${ope.codes[0] || 'l\'OPE'} jusqu'au`, attrs: `data-db-opedate="to:${esc(ope.key)}"` })}</label>` +
      `<input type="search" placeholder="Fournisseur, objet, n° EJ…" value="${esc(f.q)}" data-db-opeq="${esc(ope.key)}" aria-label="Rechercher dans les dépenses de cette OPE">` +
      `<button type="button" class="db-linkbtn" data-db-opeclear="${esc(ope.key)}"${opeFilterActive(f) ? '' : ' hidden'}>Effacer les filtres</button></div>`;
    const noLine = ope.withoutLine ? '<p class="db-exp-empty">Aucune ligne OPE n\'est rattachée à cette OPE : pas de dépense détaillée possible.</p>' : '';
    const undetailed = ope.undetailed ? `<p class="db-exp-note">${esc(L.eur(ope.undetailed))} consommés sur la ligne OPE sans détail de dépense (total de la ligne OPE, non ventilé par année).</p>` : '';
    const split = ope.financeurs && ope.financeurs.length > 1
      ? `<p class="db-exp-note" data-db-financeurs>Attribué par financeur : ${ope.financeurs.map(item => `<b>${esc(item.name)}</b> ${esc(L.eur(item.att))}${L.OPE_YEARS.filter(year => item.years[year] > 0).length ? ` (${esc(L.OPE_YEARS.filter(year => item.years[year] > 0).map(year => `${year} : ${L.eur(item.years[year])}`).join(', '))})` : ''}`).join(' · ')}. Le consommé vaut pour toute l'OPE : il ne se répartit pas par financeur.</p>` : '';
    const decisions = ope.decisions && ope.decisions.length > 1
      ? `<p class="db-exp-note" data-db-decisions>Attribué par décision : ${ope.decisions.map(item => `<b>${esc(decisionLabel(item))}</b> ${esc(L.eur(item.att))}`).join(' · ')}. Leur somme est l'attribué de l'OPE.</p>` : '';
    return `<div class="db-opep" data-db-opepanel="${esc(ope.key)}">${split}${decisions}${noLine}${ope.withoutLine ? '' : tools}<div data-db-blocks="${esc(ope.key)}">${ope.withoutLine ? '' : opeBlocksHtml(ope)}</div>${undetailed}</div>`;
  }
  // Dates de l'OPE à droite du numéro (Antoine, 04/12/2026 : « je n'étais pas censé avoir mes dates de début et de fin d'OPE ? ») : début et fin de l'OPE d'après l'export UB Invest (« Date début » la plus
  // ancienne, « Date fin » la plus tardive de ses lignes de financement) ; la fin écrite sur la ligne OPE (`Lignes_OPE.Date_fin_OPE`) l'emporte quand elle existe. Au survol de la fin, l'historique des
  // changements (prolongations) relu dans le journal de l'import. Jamais la date de l'instance du projet : c'est celle du projet, la même sur toutes ses OPE. Dans la ligne existante : aucune hauteur de plus.
  function endTitle(ope) {
    const events = [].concat(...ope.lines.map(line => state.endHistory.get(line.id) || [])).sort((a, b) => a.at.localeCompare(b.at));
    const lines = [ope.endFrom === 'export'
      ? `Fin de l'OPE : ${frDate(ope.end)} (dernier export UB Invest, la plus tardive des lignes de financement ; pas encore écrite sur la ligne OPE : « Écrire » dans l'import la note avec son historique)`
      : `Fin de l'OPE : ${frDate(ope.end)} (import UB Invest : la plus tardive des lignes de financement)`];
    if (ope.endFrom === 'export') return lines.join('\n');
    if (!events.length) lines.push('Aucun changement enregistré par l\'import depuis la première écriture de cette date.');
    else {
      lines.push('Historique :');
      events.forEach(event => {
        const when = frDate(event.at.slice(0, 10));
        if (event.created || !event.from) lines.push(`• ${when} : date posée au ${frDate(event.to)}`);
        else {
          const days = Math.round((Date.parse(event.to) - Date.parse(event.from)) / 86400000);
          const kind = days > 0 ? `prolongation de ${days} jour${days > 1 ? 's' : ''}` : days < 0 ? `date avancée de ${-days} jour${days < -1 ? 's' : ''}` : 'inchangée';
          lines.push(`• ${when} : ${frDate(event.from)} → ${frDate(event.to)} (${kind})`);
        }
      });
    }
    return lines.join('\n');
  }
  function opeDatesHtml(ope) {
    if (!ope.start && !ope.end) return '';
    const start = ope.start ? `<span class="db-ostart" title="Début de l'OPE : la plus ancienne « Date début » de ses lignes de financement dans le dernier export UB Invest">${esc(frDate(ope.start))}</span>` : '';
    const end = ope.end ? `<span class="db-oend" tabindex="0" title="${esc(endTitle(ope))}">${esc(frDate(ope.end))}</span>` : '';
    return `<span class="db-odates">${start}${start && end ? ' → ' : ''}${end}</span>`;
  }
  // OPE co-financée (Antoine, 04/12/2026) : qui a attribué quoi, par année, d'après l'export UB Invest ; le consommé (AE, CP) vaut pour toute l'OPE.
  function financeursTitle(list) {
    const years = L.OPE_YEARS;
    const lines = ['OPE co-financée : attribué par financeur (export UB Invest)'];
    list.forEach(item => {
      const detail = years.filter(year => item.years[year] > 0).map(year => `${year} : ${L.eur(item.years[year])}`).join(', ');
      lines.push(`• ${item.name} : ${L.eur(item.att)}${detail ? ` (${detail})` : ''}`);
    });
    lines.push('Le consommé (AE, CP) vaut pour toute l\'OPE : il ne se répartit pas par financeur, les pourcentages portent sur l\'OPE entière.');
    return lines.join('\n');
  }
  // OPE à plusieurs décisions d'UB Invest (Antoine, 04/12/2026) : « 2 décisions » à côté du numéro de l'OPE ; au survol, chaque décision (n°, date, montant) ; dans le volet de l'OPE, la même liste.
  // Jamais « réattribution » : le widget ne devine pas la nature d'une décision, c'est le Type d'une ligne de Projets qui la dit.
  const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  const monthYear = iso => { const m = /^(\d{4})-(\d{2})/.exec(iso || ''); return m ? `${MONTHS[Number(m[2]) - 1]} ${m[1]}` : ''; };
  const decisionLabel = item => `${item.number || 'sans n° de décision'}${item.date ? ` (${monthYear(item.date)})` : ''}`;
  function decisionsTitle(list, hint) {
    const lines = [`${list.length} décisions d'UB Invest sur cette OPE : leur somme est l'attribué affiché`];
    list.forEach(item => lines.push(`• ${decisionLabel(item)} : ${L.eur(item.att)}`));
    if (hint) lines.push('Dans Projets, ce projet n\'a qu\'une ligne : si la décision la plus récente est une réattribution ou une prolongation, créer sa ligne (Type et Projet parent) pour la voir à part. Le widget ne le devine pas.');
    return lines.join('\n');
  }
  const decisionsBadgeHtml = (list, hint) => (list && list.length > 1 ? `<span class="db-cofin db-decs" data-db-decisions-badge tabindex="0" title="${esc(decisionsTitle(list, hint))}">${list.length} décisions</span>` : '');
  // Le projet de la ligne n'a-t-il qu'une ligne dans Projets (aucune ligne rattachée dans la liste) ? Alors la 2e décision n'a pas de ligne à elle : on le dit au survol.
  const decisionsHint = entry => !(entry.kids && entry.kids.length);
  // Triangle d'alerte (Antoine, 04/12/2026 : « sur un projet, une OPE ou tout élément encore à régler dans la review, un petit triangle d'alerte ») : le projet, ou sa ligne OPE, est « À régler »
  // dans la review de l'import UB Invest. Lu dans le dernier calcul (ImportWaitingLogic) ; le clic ouvre l'import. Dans la ligne existante : aucune hauteur de plus.
  const ICON_TODO = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/></svg>';
  const waitingTodo = project => {
    const result = waitingCache && waitingCache.result;
    const info = result && result.ready && project ? result.byProject.get(project.id) : null;
    return info && info.status === 'todo' ? info : null;
  };
  // Le survol dit le souci précis (Antoine, 04/12/2026 : « au survol, que le triangle indique le souci ») : chaque case rouge ou orange encore ouverte de la review, en clair (instance, structure, dates,
  // rapprochement…), telle que le tableau d'import la montre ; au-delà de 5, le nombre de celles qui restent. Le clic ouvre l'import sur la ligne de ce projet (voir `openImportOn`).
  const MAX_CAUSES = 5;
  function todoTitle(info, what) {
    const causes = (info.causes || []).filter(Boolean);
    const lines = [causes.length ? `${what} : à régler dans l'import UB Invest` : `${what} : à régler dans l'import UB Invest (${info.anomalies} point${info.anomalies > 1 ? 's' : ''} à trancher)`];
    causes.slice(0, MAX_CAUSES).forEach(cause => lines.push(`• ${cause}`));
    if (causes.length > MAX_CAUSES) lines.push(`… et ${causes.length - MAX_CAUSES} autre${causes.length - MAX_CAUSES > 1 ? 's' : ''}`);
    lines.push(info.key ? 'Cliquer pour ouvrir l\'import sur ce projet (Alt+Maj+I).' : 'Cliquer pour ouvrir l\'import (Alt+Maj+I).');
    return lines.join('\n');
  }
  const importKeysAttr = info => (info && info.keys && info.keys.length ? ` data-db-import-keys="${esc(JSON.stringify(info.keys))}"` : '');
  const todoMarkHtml = (info, what) => (info ? `<button type="button" class="db-todo" data-db-import-open${importKeysAttr(info)} title="${esc(todoTitle(info, what))}" aria-label="${esc(`${what} : à régler dans l'import UB Invest`)}">${ICON_TODO}</button>` : '');
  // Sur la ligne du projet : seulement quand une seule de ses OPE a plusieurs décisions (sinon la liste serait ambiguë : elles sont sur les lignes OPE), et que le projet n'a pas de ligne rattachée.
  function projectDecisionsHtml(entry) {
    if (!entry.kids || entry.kids.length) return '';
    const withDecisions = (entry.opes || []).filter(ope => ope.decisions && ope.decisions.length > 1);
    return withDecisions.length === 1 ? decisionsBadgeHtml(withDecisions[0].decisions, true) : '';
  }
  const opeTodoInfo = (project, ope) => {
    const info = waitingTodo(project);
    if (!info || !info.openCodes || !info.openCodes.length) return null;
    const keys = new Set(info.openCodes.map(code => L.opeKey(code)).filter(Boolean));
    if (!ope.codes.some(code => keys.has(L.opeKey(code)))) return null;
    // Le triangle d'une ligne OPE ne dit que ce qui concerne cette OPE.
    const causes = [];
    Object.keys(info.opeCauses || {}).forEach(code => { if (ope.codes.some(own => L.opeKey(own) === L.opeKey(code))) (info.opeCauses[code] || []).forEach(cause => { if (!causes.includes(cause)) causes.push(cause); }); });
    return Object.assign({}, info, { causes });
  };
  function opeRowHtml(entry, ope, many) {
    const open = state.openOpes.has(ope.key);
    const bailleur = L.bailleurClass(ope.bailleur) === 'idx' ? `<span class="db-idex" title="Bailleur de cette OPE">${esc(ope.bailleur)}</span>` : '';
    const cofin = ope.financeurs && ope.financeurs.length > 1 ? `<span class="db-cofin" tabindex="0" title="${esc(financeursTitle(ope.financeurs))}">${ope.financeurs.length} financeurs</span>` : '';
    const decs = decisionsBadgeHtml(ope.decisions, decisionsHint(entry));
    const todo = todoMarkHtml(opeTodoInfo(entry.project, ope), `OPE ${ope.codes[0] || ope.rank}`);
    const caption = [ope.libelle, ope.withoutLine ? 'aucune ligne OPE' : ''].filter(Boolean).join(' · ');
    return `<div class="db-row db-orow${open ? ' is-open' : ''}" data-db-orow="${esc(ope.key)}">` +
      `<span class="db-name"><button type="button" class="db-ope-toggle" data-db-ope="${esc(ope.key)}" aria-expanded="${open}" aria-label="${esc(`Dépenses de l'OPE ${ope.rank} de ${entry.project.label}`)}">${ICON_CHEVRON}</button>` +
      `<span class="db-opn">${many === 'one' ? 'OPE' : `OPE ${ope.rank}`}</span>${ope.lines.length ? opeCodeButtons(ope.lines) : '<span class="db-ocode">(sans numéro)</span>'}${opeDatesHtml(ope)}${bailleur}${cofin}${partBadgeHtml(ope)}${decs}${todo}${caption ? `<span class="db-cap" title="${esc(caption)}">${esc(caption)}</span>` : ''}</span>` +
      `<span class="db-st"></span><span class="db-lim"></span><span class="db-pr">${progressHtml(ope.cons, ope.att, ope.pct, ope.over)}</span>` +
      `<span class="db-att" title="${esc(attTitle(ope))}">${esc(L.eur(ope.att))}</span><span class="db-cons${ope.over ? ' is-over' : ''}">${esc(L.eur(ope.cons))}</span></div>` +
      (open ? opePanelHtml(entry, ope) : '');
  }
  // Une ligne par OPE du projet (aussi quand il n'en a qu'une : Antoine, 01/12/2026, « en plus de l'affichage de la ligne OPE, ce truc [filtres + blocs de dépenses] uniquement
  // derrière un volet replié par défaut ») : son N° (bouton qui ouvre la ligne OPE), ses montants, et le détail des dépenses dans son volet, replié.
  function projectDetailHtml(entry) {
    const gap = gapNoteHtml(entry.project.gap);
    const many = entry.opes.length === 1 ? 'one' : 'many';
    return `<div class="db-exp db-exp-opes">${entry.opes.map(ope => opeRowHtml(entry, ope, many)).join('')}${gap ? `<div class="db-opep">${gap}</div>` : ''}</div>`;
  }

  const frDate = iso => String(iso || '').split('-').reverse().join('/');
  const staticPill = status => `<span class="db-stwrap" style="${pillStyle(status)}"><i class="db-dot" style="background:${L.statusColors(status).dot}"></i><span class="db-stlabel">${esc(status || '—')}</span></span>`;
  // Repères d'une ligne projet : plusieurs actions (liste par action), « initial » / « réattribution » (mode À plat), « + N réattributions » (dépliable).
  // Type de la ligne à côté du nom (Prolongation, Réattribution, Initiale, À qualifier… : js/core/project-type.js, demande d'Antoine du 30/11/2026). Une ligne rattachée à son projet
  // d'origine (mode « À plat ») a déjà son badge de rôle (« initial », « prolongation »…) : il porte alors le type (voir roleBadgesHtml), pas de doublon.
  function typeTagHtml(project, entry) {
    const type = project.type;
    if (!type || !type.tag || (entry && entry.role === 'reattrib' && type.kind === 'derived') || (entry && entry.role === 'initial' && type.kind === 'initial')) return '';
    return `<small class="type-tag is-${esc(type.kind)}" title="${esc(type.title)}">${esc(type.tag)}</small>`;
  }
  // Le nom d'une ligne liée à son projet d'origine par `Projet parent`. Un parent ne veut pas dire « réattribution » (04/12/2026, Antoine : « Fab Lab Coh@bit Emploi Etudiant apparaît en réattribution alors que
  // c'est une seule attribution ») : c'est le Type qui dit la nature. Prolongation ou Réattribution : le Type, comme avant. Tout autre Type (Projet, Ingénierie…, ou vide) : une simple ligne rattachée
  // au projet d'origine (même dossier UB Invest), sans rien affirmer de plus. Le contrôle de structure propose de qualifier les lignes dont le Type ne dit rien.
  const isDerivedLine = project => !!(project && project.type && project.type.kind === 'derived');
  const ATTACHED = 'Ligne rattachée';
  const linkedNoun = project => (isDerivedLine(project) ? project.type.tag : ATTACHED);
  const lcFirst = word => word.charAt(0).toLowerCase() + word.slice(1);
  // « 2 prolongations », « 1 ligne rattachée », « 3 lignes rattachées » : le nom au pluriel selon le nombre.
  const countNoun = (noun, n) => (noun === ATTACHED ? (n > 1 ? 'lignes rattachées' : 'ligne rattachée') : lcFirst(noun) + (n > 1 ? 's' : ''));
  function roleBadgesHtml(entry) {
    const project = entry.project;
    let html = '';
    if (entry.multi) html += `<span class="db-tag db-multi" title="Le programme de ce projet a plusieurs actions : il est compté dans chacune (la somme des actions peut dépasser l'axe)">${entry.multi} actions</span>`;
    if (entry.kids && entry.kids.length) {
      const open = state.openKids.has(project.id), n = entry.kids.length;
      const nouns = new Set(entry.kids.map(kid => linkedNoun(kid.project))), noun = nouns.size === 1 ? Array.from(nouns)[0] : ATTACHED;
      html += `<button type="button" class="db-tag db-kidsbtn${open ? ' is-open' : ''}" data-db-kids="${esc(project.id)}" aria-expanded="${open}" title="${noun === ATTACHED ? 'Lignes rattachées à ce projet (même dossier UB Invest ; montants additionnés dans ce total)' : `Lignes de ${lcFirst(noun)} rattachées à ce projet (montants additionnés dans ce total)`}">+ ${n} ${countNoun(noun, n)}</button>`;
    } else if (entry.role === 'initial') html += '<span class="db-tag" title="Chef de file : d\'autres lignes lui sont rattachées (colonne Projet parent), affichées sur leur propre ligne (mode « À plat »)">initial</span>';
    else if (entry.role === 'reattrib') {
      const where = entry.parentName ? ` à ${entry.parentName}` : '';
      html += isDerivedLine(project)
        ? `<span class="db-tag db-reat" title="${esc(linkedNoun(project))} : même OPE que son projet d'origine, le consommé est compté sur le projet d'origine">${esc(lcFirst(linkedNoun(project)))}</span>`
        : `<span class="db-tag db-reat db-attached" title="${esc(`Rattaché${where} (colonne Projet parent) : même dossier UB Invest. Ce n'est pas une réattribution : la nature de la ligne est son Type. Une OPE commune est comptée une seule fois, sur le projet d'origine.`)}">${esc(`rattaché${where}`)}</span>`;
    }
    return html;
  }
  // Une prolongation ou une réattribution porte le nom de sa mère : on l'appelle par sa nature (« Prolongation 2 »). Une ligne rattachée (poste, volet…) a son propre nom : on le garde, avec son type.
  function kidLabel(kids, kid) {
    const p = kid.project, noun = linkedNoun(p), same = kids.filter(other => linkedNoun(other.project) === noun);
    return isDerivedLine(p) ? (same.length > 1 ? `${noun} ${same.indexOf(kid) + 1}` : noun) : p.acronyme;
  }
  // Date limite de financement (Antoine, 07/12/2026 : « sur le projet parent la date saisie à la main, sur chaque ligne de prolongation la nouvelle date, et quand on ne déplie pas, celle qui va le plus loin ») :
  // colonne propre, distincte de la fin de l'OPE (lignes OPE, UB Invest). Un dossier replié montre la plus lointaine, déplié chaque ligne montre la sienne ; vide (« — ») quand rien n'est saisi (un projet
  // importé n'en a pas : l'import n'écrit jamais cette date).
  function limitCellHtml(entry, role) {
    const project = entry.project, kids = entry.kids || [];
    const folded = role === 'parent' && kids.length && !state.openKids.has(project.id);
    const iso = folded ? entry.limitFar : project.limit;
    if (!iso) return `<span class="db-lim is-none" title="Aucune date limite de financement saisie dans la fiche projet${folded ? ' (ni sur ses lignes rattachées)' : ''}. Les projets importés n'en ont pas : l'import ne l'écrit jamais. La fin de l'OPE est sur les lignes OPE.">—</span>`;
    let title = `Date limite de financement : ${frDate(iso)}, saisie dans la fiche projet (distincte de la fin de l'OPE).`;
    if (folded) {
      const farKid = kids.find(kid => kid.project.id === entry.limitFarId);
      title = `Date limite de financement la plus lointaine du dossier : ${frDate(iso)}, ${farKid ? `celle de « ${kidLabel(kids, farKid)} »` : 'celle du projet initial'}. Déplie les lignes rattachées pour voir la date de chacune.`;
    }
    return `<span class="db-lim${folded ? ' is-far' : ''}" title="${esc(title)}">${esc(frDate(iso))}</span>`;
  }
  function kidRowsHtml(entry) {
    const kids = entry.kids || [];
    if (!kids.length || !state.openKids.has(entry.project.id)) return '';
    return kids.map((kid, index) => {
      const p = kid.project;
      const noun = linkedNoun(p), derived = isDerivedLine(p);
      const label = kidLabel(kids, kid);
      const when = p.decisionDate ? `le ${frDate(p.decisionDate)}` : '';
      const cons = kid.cons ? esc(L.eur(kid.cons)) : '—';
      return `<div class="db-row db-prow db-kid" data-project-id="${esc(p.id)}">` +
        `<span class="db-name db-pj"><span class="db-elb" aria-hidden="true">↳</span><span class="db-who"><span class="db-acrline"><button type="button" class="db-acr" data-db-open-project="${esc(p.id)}" title="Ouvrir la fiche de cette ligne (${esc(lcFirst(noun))})">${esc(label)}</button>${todoMarkHtml(waitingTodo(p), label)}${derived ? '' : typeTagHtml(p, kid)}${p.decision ? `<span class="db-tag">${esc(p.decision)}</span>` : ''}</span>${when ? `<span class="db-cap">${esc(when)}</span>` : ''}</span></span>` +
        `<span class="db-st">${staticPill(p.statut)}</span>${limitCellHtml(kid, 'kid')}<span class="db-pr"></span>` +
        `<span class="db-att"${kid.attShared ? ' title="Compris dans l\'attribué de l\'OPE du projet d\'origine (même ligne OPE)"' : ''}>${esc(L.eur(kid.att))}</span><span class="db-cons" title="${kid.cons ? '' : 'Même ligne OPE que le projet : le consommé est compté une seule fois, sur le projet d\'origine'}">${cons}</span></div>`;
    }).join('');
  }

  function projectRowHtml(entry, statuses, helpHtml) {
    const project = entry.project, open = state.openExpenses.has(project.id);
    const status = project.statut;
    const options = (status && !statuses.includes(status) ? [status].concat(statuses) : statuses);
    const select = `<select class="db-sel" data-db-status="${esc(project.id)}" aria-label="${esc(`Statut du projet ${project.label}`)}">${status ? '' : '<option value="" selected>—</option>'}` +
      options.map(value => `<option value="${esc(value)}"${value === status ? ' selected' : ''}>${esc(value)}</option>`).join('') + '</select>';
    const dot = L.statusColors(status).dot;
    const n = entry.expenses.length;
    return `<div class="db-row db-prow${open ? ' is-open' : ''}" data-project-id="${esc(project.id)}">` +
      `<span class="db-name db-pj"><button type="button" class="db-exp-toggle" data-db-exp="${esc(project.id)}" aria-expanded="${open}" title="Dépenses détaillées" aria-label="${esc(`Dépenses de ${project.label}`)}">${ICON_CHEVRON}<span class="db-n${n ? '' : ' is-zero'}">${n}</span></button>` +
      `<span class="db-who"><span class="db-acrline"><button type="button" class="db-acr" data-db-open-project="${esc(project.id)}" title="Acronyme : ${esc(project.acronyme)}. Ouvrir la fiche projet">${esc(project.acronyme)}</button>${typeTagHtml(project, entry)}${roleBadgesHtml(entry)}${idexBadgeHtml(entry)}${projectDecisionsHtml(entry)}${todoMarkHtml(waitingTodo(project), project.acronyme)}${alertChipHtml(project)}${gapBadgeHtml(project)}</span>` +
      `${project.titre ? `<span class="db-cap" title="${esc(`Titre complet : ${project.titre}`)}">${esc(project.titre)}</span>` : ''}</span></span>` +
      `<span class="db-st"><span class="db-stwrap" style="${pillStyle(status)}"><i class="db-dot" style="background:${dot}"></i>${select}<svg class="db-stchev" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"></path></svg></span><span class="db-saved" data-db-saved="${esc(project.id)}" hidden>${ICON_CHECK}Enregistré</span></span>` +
      `${limitCellHtml(entry, 'parent')}<span class="db-pr">${progressHtml(entry.cons, entry.att, entry.pct, entry.over)}</span>` +
      `<span class="db-att" title="${esc(projectAttTitle(entry))}">${esc(L.eur(entry.att))}</span><span class="db-cons${entry.over ? ' is-over' : ''}"${entry.role === 'reattrib' && !entry.cons ? ' title="Même ligne OPE que le projet d\'origine : le consommé est compté sur celui-ci"' : ''}>${entry.role === 'reattrib' && !entry.cons ? '—' : esc(L.eur(entry.cons))}</span></div>` +
      kidRowsHtml(entry) + (open ? projectDetailHtml(entry) : '');
  }
  // Alerte orange du pourcentage : consommé > attribué, y compris quand l'attribué est à 0 (le pourcentage s'affiche alors « — »).
  function warnTitle(cons, att) {
    const measure = state.measure === 'AE' ? 'AE' : 'CP';
    return att > 0 ? `Consommé (${measure}) ${L.eur(cons)} supérieur à l'attribué ${L.eur(att)} : ${L.eur(cons - att)} de plus` : `Consommé (${measure}) ${L.eur(cons)} alors que rien n'est attribué (attribué à 0 €) : à vérifier`;
  }
  function progressHtml(cons, att, pct, over) {
    const w = att > 0 ? Math.min(100, Math.max(cons > 0 ? 2 : 0, Math.round((cons / att) * 100))) : 0; // un euro consommé se voit déjà dans la barre
    const warn = L.exceeds(cons, att);
    return `<span class="db-mini"><span class="db-mf${over ? ' is-over' : ''}" style="width:${w}%"></span></span><b class="db-pp${warn ? ' is-warn' : (L.isFull(cons, att) ? ' is-full' : '')}"${warn ? ` title="${esc(warnTitle(cons, att))}"` : ''}>${esc(pct)}</b>`;
  }
  function volHtml(group, m, statuses, helpHtml) {
    const open = state.openProgrammes.has(group.programme);
    const dots = group.statusCounts.map(s => `<span class="db-dotn" title="${esc(`${s.label || 'Sans statut'} : ${s.n}`)}"><i class="db-dot" style="background:${L.statusColors(s.label).dot}"></i>${s.n}</span>`).join('');
    return `<div class="db-vol${open ? ' is-open' : ''}" data-db-programme="${esc(group.programme)}">` +
      `<button type="button" class="db-row db-vhead" data-db-vol="${esc(group.programme)}" aria-expanded="${open}">` +
      `<span class="db-name">${ICON_CHEVRON}<span class="db-pn">${esc(group.programme)}</span><span class="db-tag">${group.count} projet${group.count > 1 ? 's' : ''}</span></span>` +
      `<span class="db-st db-dots">${dots}</span><span class="db-lim"></span><span class="db-pr">${progressHtml(group.cons, group.att, group.pct, group.over)}</span>` +
      `<span class="db-att"><b>${esc(L.eur(group.att))}</b></span><span class="db-cons${group.over ? ' is-over' : ''}"><b>${esc(L.eur(group.cons))}</b></span></button>` +
      (open ? `<div class="db-vbody">${group.projects.map(entry => projectRowHtml(entry, statuses, helpHtml)).join('')}</div>` : '') + '</div>';
  }
  // Volet par axe InnovationS (ses actions dedans) ou par action (ses projets dessous) ; mêmes têtes que les volets de programme.
  function groupVolHtml(group, m, statuses, helpHtml, sub) {
    const open = state.openProgrammes.has(group.key);
    const dots = group.statusCounts.map(s => `<span class="db-dotn" title="${esc(`${s.label || 'Sans statut'} : ${s.n}`)}"><i class="db-dot" style="background:${L.statusColors(s.label).dot}"></i>${s.n}</span>`).join('');
    const note = group.noAxe ? '<span class="db-tag db-reat" title="Ces projets appartiennent à un programme sans axe : à renseigner dans la colonne Axe_InnovationS de la table Programmes">à renseigner dans Grist</span>' : '';
    let body = '';
    if (open) body = `<div class="db-vbody">${(group.subs || []).map(subGroup => groupVolHtml(subGroup, m, statuses, helpHtml, true)).join('')}${group.projects.map(entry => projectRowHtml(entry, statuses, helpHtml)).join('')}</div>`;
    return `<div class="db-vol${sub ? ' db-sub' : ''}${open ? ' is-open' : ''}" data-db-group="${esc(group.key)}">` +
      `<button type="button" class="db-row db-vhead" data-db-vol="${esc(group.key)}" aria-expanded="${open}">` +
      `<span class="db-name">${ICON_CHEVRON}<span class="db-pn">${esc(group.label)}</span><span class="db-tag">${group.count} projet${group.count > 1 ? 's' : ''}</span>${note}</span>` +
      `<span class="db-st db-dots">${dots}</span><span class="db-lim"></span><span class="db-pr">${progressHtml(group.cons, group.att, group.pct, group.over)}</span>` +
      `<span class="db-att"><b>${esc(L.eur(group.att))}</b></span><span class="db-cons${group.over ? ' is-over' : ''}"><b>${esc(L.eur(group.cons))}</b></span></button>${body}</div>`;
  }
  function orphansHtml(m) {
    const o = m.orphans;
    if (!o) return '';
    const open = state.orphansOpen;
    return `<div class="db-vol db-vol-orphans${open ? ' is-open' : ''}"><button type="button" class="db-row db-vhead" data-db-orphans aria-expanded="${open}">` +
      `<span class="db-name">${ICON_CHEVRON}<span class="db-pn">Sans projet rattaché</span><span class="db-tag" title="Dépenses dont le code opération ne correspond à aucune ligne OPE d'un projet">${o.expenses.length} dépense${o.expenses.length > 1 ? 's' : ''}</span></span>` +
      `<span class="db-st"></span><span class="db-lim"></span><span class="db-pr"></span><span class="db-att"></span><span class="db-cons"><b>${esc(L.eur(o[m.measure]))}</b></span></button>` +
      (open ? `<div class="db-exp">${expensesHtml(o.expenses, 0)}</div>` : '') + '</div>';
  }
  // Pourquoi les dépenses manquent : la raison de Grist (règle d'accès, table absente…) en clair, le détail complet à l'infobulle.
  function expensesErrorNote() {
    const ex = global.CoreAccess ? global.CoreAccess.explain(state.expensesError, { op: 'read', table: EXPENSES_TABLE, page: 'Dashboard' }) : null;
    if (!ex) return `Table ${EXPENSES_TABLE} illisible : ${esc(state.expensesError)}`;
    return `<span title="${esc(ex.text)}">Table ${EXPENSES_TABLE} illisible : ${esc(ex.headline)}. Le consommé reste à 0 tant qu'elle n'est pas lisible (détail : survol, ou Alt+Maj+D).</span>`;
  }
  function footnoteHtml(m) {
    const notes = [];
    if (state.expensesState === 'loading' || state.expensesState === 'idle') notes.push('Chargement des dépenses…');
    if (state.expensesState === 'error') notes.push(expensesErrorNote());
    if (m.outOfRange) notes.push(`${m.outOfRange.count} dépense${m.outOfRange.count > 1 ? 's' : ''} d'un exercice hors ${L.YEARS[0]}-${L.YEARS[L.YEARS.length - 1]} (${esc(L.eur(m.outOfRange[m.measure]))} ${m.measure}) non comptée${m.outOfRange.count > 1 ? 's' : ''}.`);
    // Une alerte porte son remède (zéro impasse) : le bouton ajoute Idex au choix du sous-header, la note disparaît.
    if (m.bailleur.hidden && !m.bailleur.idex) notes.push(`${m.bailleur.hidden} projet${m.bailleur.hidden > 1 ? 's' : ''} dont toutes les OPE sont Idex ${m.bailleur.hidden > 1 ? 'ne sont pas comptés' : 'n\'est pas compté'}. <button type="button" class="db-rc-act" data-db-fin-both>Ajouter Idex</button>`);
    const gaps = m.gapCount;
    if (gaps && (gaps.gap || gaps.nodetail)) {
      const parts = [];
      if (gaps.gap) parts.push(`${gaps.gap} projet${gaps.gap > 1 ? 's' : ''} avec un écart entre la ligne OPE et le détail des dépenses`);
      if (gaps.nodetail) parts.push(`${gaps.nodetail} sans détail de dépense`);
      notes.push(`${parts.join(', ')}.`);
    }
    // La source de chaque colonne, en clair (Antoine, 08/12/2026) ; le détail est dans la bulle « ? » de chaque en-tête.
    const years = m.selYears.map(year => L.yearLabel(year)).join(', ');
    const sources = `<p class="db-src"><b>D'où viennent les montants</b> · Attribué : lignes OPE de Grist, pas le total brut d'UB Invest · Consommé : dépenses détaillées (import BO) et cumul des lignes OPE · Années : ${esc(years)} · Financeur : ${esc(RECON_PERIMETER[bailleurMode()])}</p>`;
    return sources + (notes.length ? `<p class="db-foot">${notes.join(' ')}</p>` : '');
  }

  // Ligne « Total » en tête de liste : les totaux restent visibles quand les graphiques sont repliés (c'est l'état par défaut).
  // « Sans année » décochée (Antoine, 07/12/2026 : « en désactivant sans année je n'ai plus de consommé ») : ce qui sort du total est dit sur la ligne Total, jamais un 0 muet ; un clic recoche la puce.
  function hiddenNoYearHtml(m) {
    const hidden = m.hiddenNoYear;
    if (!hidden) return '';
    const parts = [hidden.cons > 0 ? `${L.eur(hidden.cons)} de consommé ${m.measure} (cumulé, non daté ; il est compté dès que toutes les années sont cochées)` : '', hidden.att > 0 ? `${L.eur(hidden.att)} d'attribué non réparti par année` : ''].filter(Boolean);
    return `<button type="button" class="db-nyhidden" data-db-year="${L.NO_YEAR}" title="${esc(`« Sans année » est décochée : ${parts.join(' et ')} ne sont pas comptés dans ce total. Un clic la recoche.`)}">Sans année masquée</button>`;
  }
  // Écart avec UB Invest (Antoine, 07/12/2026 : « le total attribué du Dashboard est supérieur au total d'UB Invest : pourquoi ? ») : une pastille sur la ligne Total, un panneau dessous qui décompose l'écart à l'euro près.
  const signedEur = value => `${value < 0 ? '−' : '+'}${L.eur(Math.abs(value))}`;
  const RECON_CAUSES = {
    cofin: ['Part d\'un autre financeur', 'OPE co-financée : la ligne OPE porte le total de l\'OPE, UB Invest ne compte que la part du financeur choisi.', 'Voir'],
    ecart: ['Ligne OPE pas à jour', 'Montant de la ligne OPE différent de celui d\'UB Invest : « Écrire » dans l\'import le met à jour.', 'Ouvrir l\'import'],
    saisi: ['Saisi dans Projets', 'Montant tapé dans la fiche projet, sans ligne OPE chiffrée : UB Invest ne le connaît pas.', 'Ouvrir'],
    'hors-export': ['Ligne absente d\'UB Invest', 'Ligne OPE de Grist dont le N° OPE n\'est pas dans UB Invest.', 'Ouvrir'],
    annees: ['Années au-dessus du total', 'La somme des « Attribué AAAA » de la ligne dépasse son montant attribué total.', 'Ouvrir'],
    'export-seul': ['Dans UB Invest, pas dans Grist', 'OPE d\'UB Invest qu\'aucun projet du Dashboard ne porte.', 'Ouvrir l\'import'],
    'sans-ope': ['Attribué sans N° OPE', 'Financement attribué dont l\'OPE n\'est pas encore créée ou rattachée dans UB Invest : compté dans le total d\'UB Invest, listé ligne par ligne ; aucun projet de Grist ne le porte.', 'Ouvrir l\'import']
  };
  const RECON_PERIMETER = { inn: 'InnovationS', idex: 'Idex', both: 'InnovationS + Idex' };
  function reconPillHtml() {
    if (!recon) return '';
    const open = !!state.reconOpen, same = Math.abs(recon.gap) <= 0.5;
    return `<button type="button" class="db-rc-pill${same ? ' is-same' : ''}" data-db-recon aria-expanded="${open}" aria-controls="db-recon" title="${esc(same ? 'Le total attribué est celui d\'UB Invest sur le même périmètre (années, financeur et filtres choisis).' : 'Le total attribué du Dashboard n\'est pas celui d\'UB Invest sur le même périmètre (années, financeur et filtres choisis) : cliquer pour voir pourquoi, à l\'euro près.')}">UB Invest ${same ? '✓' : esc(signedEur(recon.gap))}<svg class="db-chev" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"></path></svg></button>`;
  }
  // Une cause cite ses projets : jusqu'à 2, en boutons sur la ligne ; au-delà, JAMAIS une liste en texte à la suite (Antoine, 08/12/2026 : « le pâté sur la ligne Sans N° OPE », une cinquantaine de projets) :
  // la ligne dit « N projets » et dessous une ligne par projet (acronyme cliquable, montant saisi, bouton), du plus gros montant au plus petit, les 5 premières visibles puis « Voir les N autres ».
  const RECON_VISIBLE = 5, RECON_INLINE = 2;
  const reconKey = (kind, item) => `${kind}|${item.key || ''}`;
  function reconProjectRows(kind, item, entries) {
    const key = reconKey(kind, item), open = state.reconMore.has(key), shown = open ? entries : entries.slice(0, RECON_VISIBLE), rest = entries.length - RECON_VISIBLE;
    const rows = shown.map(entry => `<tr class="db-rc-proj"><td><button type="button" class="db-acr" data-db-open-project="${esc(entry.id)}" title="Ouvrir la fiche projet">${esc(entry.label)}</button></td><td class="db-rc-r"></td>`
      + `<td class="db-rc-r">${entry.amount === undefined ? '' : esc(signedEur(entry.amount))}</td><td class="db-rc-r">${kind === 'saisi' ? `<button type="button" class="db-rc-act" data-db-open-project="${esc(entry.id)}">Ouvrir</button>` : ''}</td></tr>`).join('');
    const more = rest > 0 ? `<tr class="db-rc-more"><td colspan="4"><button type="button" class="db-rc-act" data-db-recon-more="${esc(key)}" aria-expanded="${open}">${open ? 'Replier la liste' : `Voir les ${rest} autres`}</button></td></tr>` : '';
    return rows + more;
  }
  function reconItemHtml(kind, item) {
    const entries = kind === 'saisi' && item.shares && item.shares.length ? item.shares : item.projects.map(own => ({ id: own.id, label: own.label })).sort((a, b) => String(a.label).localeCompare(String(b.label), 'fr'));
    const many = entries.length > RECON_INLINE;
    const code = item.ligneId ? `<button type="button" class="db-acr" data-db-ope-open="${esc(item.ligneId)}" title="Ouvrir la ligne OPE">${esc(item.code)}</button>` : `<b>${esc(item.code || 'Sans N° OPE')}</b>`;
    const projects = many ? `${entries.length} projets` : item.projects.map(own => `<button type="button" class="db-acr" data-db-open-project="${esc(own.id)}" title="Ouvrir la fiche projet">${esc(own.label)}</button>`).join(', ');
    // « saisi X » ne se redit pas : c'est déjà le montant de la colonne.
    const where = kind === 'export-seul' || kind === 'sans-ope' ? `UB Invest ${esc(L.eur(item.ub))}` : (kind === 'saisi' && !item.ub ? '' : `Grist ${esc(L.eur(item.grist))} · UB Invest ${esc(L.eur(item.ub))}`);
    const action = RECON_CAUSES[kind][2];
    // Plusieurs projets saisis : chaque ligne de projet porte son bouton « Ouvrir » (la ligne d'ensemble n'en a pas, il n'y aurait pas quel projet ouvrir).
    const button = kind === 'ecart' || kind === 'export-seul' || kind === 'sans-ope' ? `<button type="button" class="db-rc-act" data-db-import-open>${action}</button>`
      : (kind === 'saisi' ? (many ? '' : `<button type="button" class="db-rc-act" data-db-open-project="${esc(item.projects[0] ? item.projects[0].id : '')}">${action}</button>`) : `<button type="button" class="db-rc-act" data-db-ope-open="${esc(item.ligneId)}">${action}</button>`);
    return `<tr class="db-rc-sub"><td>${code}${projects ? ` · ${many ? `<span class="db-rc-muted">${projects}</span>` : projects}` : ''}${where ? ` <span class="db-rc-muted">· ${where}</span>` : ''}</td><td class="db-rc-r"></td><td class="db-rc-r">${esc(signedEur(item.amount))}</td><td class="db-rc-r">${button}</td></tr>`
      + (many ? reconProjectRows(kind, item, entries) : '');
  }
  // D'où vient le chiffre « UB Invest » du rapprochement (Antoine, 08/12/2026 : « aucun des deux chiffres ne match avec UB Invest, où j'ai 10 239 499,82 € ») : la date de l'envoi lu, les lignes comptées et celles
  // qui ne le sont pas (avec la raison, et un bouton quand l'import peut les rétablir), le financeur compté et le total de TOUS les financeurs, celui qu'affiche UB Invest.
  // Jour de Paris de l'envoi, affiché « jj/mm/aaaa » par le composant commun de dates (jamais une date mise en forme par la langue du navigateur : garde-fou de suite-date-input.js).
  const parisIso = seconds => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(seconds * 1000));
  const dateFr = seconds => (seconds ? (global.DateInput && DateInput.toDisplay ? DateInput.toDisplay(parisIso(seconds)) : parisIso(seconds)) : '');
  function reconSourceHtml() {
    const reading = L.exportReading(state.importRows, state.importLots);
    if (!reading) return '';
    const fixable = reading.skipped.some(item => item.why === 'lot' || item.why === 'retire');
    const skippedN = reading.skipped.reduce((sum, item) => sum + item.n, 0);
    const why = reading.skipped.map(item => `${item.n} ${item.label}`).join(' · ');
    const years = recon.scope.years.map(year => L.yearLabel(year)).join(', ');
    // Les lignes « hors filtres » (Antoine, 08/12/2026 : « un chiffre hors filtre est étiqueté, jamais mis à la place ») : du total d'UB Invest (celui qu'UB Invest affiche) au chiffre du PÉRIMÈTRE, chaque filtre fait sortir son montant
    // sur sa ligne numérotée, avec le bouton qui le remet dans le périmètre. Une ligne à 0 n'est pas affichée. Chaque ligne se déplie en ce qui la compose (Antoine, 10/12/2026 : « quelles lignes expliquent l'écart ? ») :
    // financeurs puis N° OPE (①), N° OPE (② ③).
    const out = recon.outside, det = recon.details, lines = [];
    if (Math.abs(out.autres) > 0.5) lines.push({ id: 'autres', n: '①', label: 'Autres financeurs', amount: out.autres, button: '<button type="button" class="db-rc-act" data-db-fin-both>Compter les deux</button>' });
    if (Math.abs(out.annees) > 0.5) lines.push({ id: 'annees', n: '②', label: 'Années non cochées', amount: out.annees, button: '<button type="button" class="db-rc-act" data-db-years-all>Cocher toutes les années</button>' });
    if (Math.abs(out.liste) > 0.5) lines.push({ id: 'liste', n: '③', label: `Hors des filtres de liste (${out.listeN} OPE)`, amount: out.liste, button: '<button type="button" class="db-rc-act" data-db-list-reset>Retirer les filtres</button>' });
    const sign = amount => `${amount < 0 ? '+' : '−'}${L.eurExact(Math.abs(amount))}`;   // une ligne retranche (−) ; un montant négatif d'une ligne s'ajoute (+)
    const moreRow = (key, rest) => `<tr class="db-rc-osub db-rc-omore"><td colspan="3"><button type="button" class="db-rc-act" data-db-recon-more="${esc(key)}" aria-expanded="${state.reconMore.has(key)}">${state.reconMore.has(key) ? 'Replier la liste' : `Voir les ${rest} autres`}</button></td></tr>`;
    const codeOf = row => (row.ligneId ? `<button type="button" class="db-acr" data-db-ope-open="${esc(row.ligneId)}" title="Ouvrir la ligne OPE">${esc(row.code)}</button>` : `<b>${esc(row.code)}</b>`);
    const opeRows = (key, rows, note, indent) => {
      const open = state.reconMore.has(key), shown = open ? rows : rows.slice(0, RECON_VISIBLE), rest = rows.length - RECON_VISIBLE;
      return shown.map(row => `<tr class="db-rc-osub${indent ? ' is-deep' : ''}"><td>${codeOf(row)}${note(row) ? ` <span class="db-rc-muted">· ${esc(note(row))}</span>` : ''}</td><td class="db-rc-r">${esc(sign(row.amount))}</td><td></td></tr>`).join('') + (rest > 0 ? moreRow(key, rest) : '');
    };
    const subRows = line => {
      if (!state.reconOut.has(line.id)) return '';
      if (line.id === 'autres') {
        return det.autres.map(fin => {
          const id = `autres|${fin.name}`, open = state.reconOut.has(id);
          return `<tr class="db-rc-osub db-rc-ofin${open ? ' is-open' : ''}" data-db-recon-out="${esc(id)}" tabindex="0" aria-expanded="${open}"><td><span class="db-rc-tw" aria-hidden="true">${open ? '▾' : '▸'}</span><b>${esc(fin.name)}</b> <span class="db-rc-muted">· ${fin.opes.length} OPE</span></td><td class="db-rc-r">${esc(sign(fin.amount))}</td><td></td></tr>`
            + (open ? opeRows(`out|${id}`, fin.opes, () => '', true) : '');
        }).join('');
      }
      if (line.id === 'annees') return opeRows('out|annees', det.annees, () => '');
      if (line.id === 'liste') return opeRows('out|liste', det.liste, row => (row.projects || []).slice(0, 2).join(', ') + ((row.projects || []).length > 2 ? ` +${row.projects.length - 2}` : ''));
      return '';
    };
    const showSub = recon.subtotal !== recon.ubExport && lines.some(line => line.id === 'autres');
    const subtotalRow = showSub ? `<tr class="db-rc-ubsub"><td>UB Invest · ${esc(RECON_PERIMETER[recon.perimeter])} <span class="db-rc-muted">· toutes années, sans filtre de liste</span></td><td class="db-rc-r"><b>${esc(L.eurExact(recon.subtotal))}</b></td><td></td></tr>` : '';
    const outside = lines.length ? `<table class="db-rc-out" aria-label="UB Invest : ce qui est hors filtres"><tbody><tr><td>Total d'UB Invest <span class="db-rc-muted">· tous financeurs, toutes années</span></td><td class="db-rc-r"><b>${esc(L.eurExact(recon.ubExport))}</b></td><td></td></tr>`
      + lines.map(line => {
        const open = state.reconOut.has(line.id);
        return `<tr class="db-rc-offs${open ? ' is-open' : ''}" data-db-recon-out="${esc(line.id)}" tabindex="0" aria-expanded="${open}"><td><span class="db-rc-tw" aria-hidden="true">${open ? '▾' : '▸'}</span><span class="db-rc-n" aria-hidden="true">${line.n}</span> ${esc(line.label)} <span class="db-rc-muted">· hors filtres</span></td><td class="db-rc-r">${esc(sign(line.amount, line.added))}</td><td class="db-rc-r">${line.button}</td></tr>${subRows(line)}${line.id === 'autres' ? subtotalRow : ''}`;
      }).join('')
      + `<tr class="db-rc-ubsum"><td>UB Invest dans ce périmètre</td><td class="db-rc-r"><b>${esc(L.eurExact(recon.ub))}</b></td><td></td></tr></tbody></table>` : '';
    return `<ul class="db-rc-src"><li><span>Export UB Invest${reading.date ? ` du <b>${esc(dateFr(reading.date))}</b>` : ''}</span><span class="db-rc-muted">· ${reading.total} lignes reçues, ${reading.read} comptées${skippedN ? ` · non comptées : ${esc(why)}` : ''}</span>`
      + `${fixable ? ' <button type="button" class="db-rc-act" data-db-import-open>Ouvrir l\'import</button>' : ''}</li>`
      + `<li><span>Périmètre : <b>${esc(RECON_PERIMETER[recon.perimeter])}</b></span><span class="db-rc-muted">· années ${esc(years)} · ${recon.scope.listFiltered ? 'filtres de liste actifs' : 'tous les projets'}</span></li></ul>${outside}`;
  }
  // Le nombre d'une cause dit son unité (relecture indépendante, 08/12/2026 : « OPE 1 » puis « 50 projets » dessous, deux unités pour le même fait) : des OPE, sauf pour un montant saisi dans Projets, qui compte les projets.
  function reconCountText(cause) {
    const count = cause.kind === 'saisi' ? new Set([].concat(...cause.items.map(item => item.projects.map(own => own.id)))).size : cause.items.length;
    if (cause.kind === 'sans-ope') return `${count} ligne${count > 1 ? 's' : ''}`; // des lignes sans N° OPE (R3) : jamais « 3 OPE » pour des lignes qui n'en ont pas
    return cause.kind === 'saisi' ? `${count} projet${count > 1 ? 's' : ''}` : `${count} OPE`;
  }
  function reconHtml() {
    if (!recon || !state.reconOpen) return '';
    const rows = recon.causes.map(cause => {
      const open = state.reconCauses.has(cause.kind), [label, hint] = RECON_CAUSES[cause.kind];
      return `<tr class="db-rc-cause${open ? ' is-open' : ''}" data-db-recon-cause="${esc(cause.kind)}" tabindex="0" aria-expanded="${open}" title="${esc(hint)}"><td><span class="db-rc-tw" aria-hidden="true">${open ? '▾' : '▸'}</span>${esc(label)}</td><td class="db-rc-r">${esc(reconCountText(cause))}</td><td class="db-rc-r"><b>${esc(signedEur(cause.amount))}</b></td><td></td></tr>${open ? cause.items.map(item => reconItemHtml(cause.kind, item)).join('') : ''}`;
    }).join('');
    const same = Math.abs(recon.gap) <= 0.5;
    return `<div class="db-rc" id="db-recon" role="region" aria-label="Rapprochement avec UB Invest"><div class="db-rc-top"><h3>Rapprochement avec UB Invest</h3><span class="db-rc-scope">Le périmètre du total affiché : ${esc(RECON_PERIMETER[recon.perimeter])}, mêmes années, mêmes filtres</span>`
      + `${global.HelpTooltip ? HelpTooltip.markup('Dashboard', 'Rapprochement', 'Le Dashboard additionne la ligne OPE de chaque projet (ou le montant saisi dans Projets quand il n\'y a pas de ligne chiffrée). UB Invest additionne ses lignes du même financeur. Chaque ligne du tableau est une cause ; leur somme fait exactement l\'écart.') : ''}</div>`
      + `<div class="db-rc-eq"><div><small>Dashboard · total attribué affiché</small><b>${esc(L.eurExact(recon.dashboard))}</b></div><span aria-hidden="true">−</span><div><small>UB Invest · même périmètre</small><b>${esc(L.eurExact(recon.ub))}</b></div><span aria-hidden="true">=</span><div class="${same ? '' : 'is-gap'}"><small>Écart</small><b>${esc(same ? '0 €' : signedEur(recon.gap))}</b></div></div>`
      + reconSourceHtml()
      + (rows ? `<table class="db-rc-t"><thead><tr><th>Cause</th><th class="db-rc-r">Nombre</th><th class="db-rc-r">Montant</th><th></th></tr></thead><tbody>${rows}<tr class="db-rc-sum"><td>Total des causes</td><td></td><td class="db-rc-r">${esc(signedEur(recon.total))}</td><td class="db-rc-r"><span class="db-rc-exact">${recon.exact ? '= l\'écart' : '≠ l\'écart'}</span></td></tr></tbody></table>` : '<p class="db-rc-none">Aucune différence : le total attribué est celui d\'UB Invest.</p>')
      + '</div>';
  }
  function totalHtml(m) {
    const k = m.kpi;
    return `<div class="db-row db-totalrow" title="${esc(`Reste à consommer : ${L.eur(k.reste)}`)}"><span class="db-name"><span class="db-pn">Total</span><span class="db-tag">${m.count} projet${m.count > 1 ? 's' : ''}</span>${reconPillHtml()}</span>` +
      `<span class="db-st">${hiddenNoYearHtml(m)}</span><span class="db-lim"></span><span class="db-pr">${progressHtml(k.cons, k.att, k.pct, k.over)}</span>` +
      `<span class="db-att"><b id="db-total-att">${esc(L.eur(k.att))}</b></span><span class="db-cons${k.over ? ' is-over' : ''}"><b id="db-total-cons">${esc(L.eur(k.cons))}</b></span></div>`;
  }
  function listHtml(m) {
    const help = global.HelpTooltip ? HelpTooltip.markup('Projets', 'Statut_operationnel_projet') : '';
    const seg = (label, attr, value, current, buttons) => `<span class="db-seg" role="group" aria-label="${esc(label)}">${buttons.map(([id, text, tip]) => `<button type="button" class="${current === id ? 'is-on' : ''}" ${attr}="${id}" aria-pressed="${current === id}" title="${esc(tip)}">${esc(text)}</button>`).join('')}</span>`;
    const groupSeg = m.axeAvailable ? seg('Regrouper par', 'data-db-groupby', '', m.groupBy, [['axe', 'Axe › Action › Projet', 'Un volet par axe InnovationS, puis par action (Programmes.Axe_InnovationS et Actions_InnovationS)'], ['programme', 'Programme › Projet', 'Un volet par programme']]) : '';
    const reatSeg = m.reattrib.available ? seg('Réattributions', 'data-db-reattrib', '', m.reattrib.group ? 'group' : 'flat', [['group', 'Réattributions sous leur projet', 'Une réattribution passe sous son projet, le total du projet est le projet initial plus ses réattributions'], ['flat', 'À plat', 'Une ligne par ligne de Projets, comme dans la table']]) : '';
    // Quel nom montre la colonne (Antoine, 07/12/2026 : « comme pour les dates, il faut bien préciser si on travaille sur l'acronyme ou le nom complet ») : l'acronyme en gras, le titre complet en dessous.
    // Avec les boutons de regroupement la place manque (l'en-tête ne grandit jamais) : « Acronyme » seul, l'infobulle dit le reste.
    const nameHead = full => `<span class="db-lhn" title="Acronyme du projet en gras (à défaut d'acronyme, son titre) ; son titre complet en dessous">${full ? 'Acronyme · titre complet' : 'Acronyme'}</span>`;
    // Les boutons de regroupement ont leur rangée, sur toute la largeur, AU-DESSUS des titres de colonnes (11/12/2026, Antoine : « Réattributions… / À plat » recouvrait « Statut du projet » sur un PC portable) :
    // dans la première colonne (245 px à 1000 px) ils débordaient sur la colonne voisine à toute largeur utile.
    const views = groupSeg || reatSeg ? `<span class="db-views">${groupSeg}${reatSeg}</span>` : '';
    const first = groupSeg || reatSeg ? `<span class="db-lhs">${nameHead(false)}</span>` : `<span class="db-lhs">${m.groupBy === 'axe' ? 'Axe' : 'Programme'} · ${nameHead(true)}</span>`;
    // D'où vient chaque colonne (Antoine, 08/12/2026 : « chaque colonne doit indiquer d'où elle base son total : Grist ? UB Invest ? aucun des deux chiffres ne match avec UB Invest ») : une bulle « ? » par colonne chiffrée,
    // avec sa SOURCE et les filtres appliqués (années cochées, financeur du sous-header).
    const filters = `Filtres appliqués : années ${m.selYears.map(year => L.yearLabel(year)).join(', ')} · financeur ${RECON_PERIMETER[bailleurMode()]}.`;
    const tip = (key, text) => (global.HelpTooltip ? HelpTooltip.markup('Dashboard', key, `${text} ${filters}`) : '');
    const SRC_ATT = 'Source : Grist. Somme des lignes OPE de chaque projet (montant attribué que l\'import écrit d\'après UB Invest, réparti par « Attribué AAAA ») ; à défaut de ligne chiffrée, le montant saisi dans la fiche projet. Ce n\'est pas le total brut d\'UB Invest : la pastille « UB Invest » de la ligne Total explique l\'écart.';
    const SRC_CONS = 'Source : détail des dépenses par année (import BO, tableur mensuel) ; le cumul de la ligne OPE (export UB Invest, qui ne le date pas) est rangé « Sans année » et compté dès que toutes les années sont cochées. CP ou AE selon la mesure choisie.';
    const SRC_RATE = 'Consommé ÷ attribué du même périmètre (mêmes années, même financeur). Orange au-dessus de 100 %.';
    const head = `<div class="db-row db-colhead">${views}${first}<span aria-hidden="true">Statut du projet${help}</span><span class="db-lim-h" aria-hidden="true" title="Date limite de financement : saisie dans la fiche projet (jamais écrite par l'import). Replié, un dossier montre la plus lointaine de ses prolongations. Ne pas confondre avec la fin de l'OPE (UB Invest), sur les lignes OPE.">Date limite de financement</span><span aria-hidden="true">Consommation${tip('Consommation', SRC_RATE)}</span><span class="db-r" aria-hidden="true">Attribué${tip('Attribué', SRC_ATT)}</span><span class="db-r" aria-hidden="true">Consommé${tip('Consommé', SRC_CONS)}</span></div>`;
    const total = totalHtml(m);
    if (!m.groups.length && !m.orphans) return `${head}<div class="db-card db-empty"><span>Aucun projet ne correspond à ces filtres.</span><button type="button" class="btn btn-secondary" data-db-reset>Réinitialiser les filtres</button></div>${footnoteHtml(m)}`;
    const volets = m.groupBy === 'axe' ? m.axeGroups.map(group => groupVolHtml(group, m, m.options.statuses, help, false)) : m.groups.map(group => volHtml(group, m, m.options.statuses, help));
    return head + total + reconHtml() + volets.join('') + orphansHtml(m) + footnoteHtml(m);
  }

  // Bandeau : années, listes à cases, mesure, bouton des graphiques.
  function renderBand(m) {
    const years = $('db-years');
    const yearHint = year => (year === L.NO_YEAR
      ? ' title="Montants qu\'UB Invest ne rattache à aucune année : l\'attribué non réparti entre les années et le consommé cumulé de la ligne OPE (UB Invest ne le donne pas par année ; le détail de l\'import BO le date). Décochée : ils ne sont plus comptés (une note le dit), sauf le consommé cumulé quand toutes les années sont cochées : il n\'est jamais ramené à 0 par une puce."'
      : (L.futureYears().includes(year) ? ` title="Année à venir du programme (jusqu'en ${global.CoreYears.LAST}) : décochée tant qu'on ne la coche pas"` : ''));
    if (years) years.innerHTML = m.years.map(year => `<button type="button" class="db-year${m.selYears.includes(year) ? ' is-on' : ''}" data-db-year="${year}" aria-pressed="${m.selYears.includes(year)}"${yearHint(year)}>${esc(L.yearLabel(year))}</button>`).join('');
    // Le financeur n'est plus une puce du Dashboard : un seul filtre, dans le sous-header (js/core/subnav.js, 08/12/2026). Ici seulement sa bulle d'aide, qui dit ce que « Idex » change pour ce Dashboard.
    const idexButton = document.querySelector('#subnav [data-subnav-fin="idex"]');
    if (idexButton && m.bailleur) {
      const b = m.bailleur;
      idexButton.title = `${b.idexProjects} projet${b.idexProjects > 1 ? 's ont' : ' a'} au moins une OPE Idex (ou d'un autre bailleur que InnovationS).${b.hidden && !b.idex ? ` ${b.hidden} projet${b.hidden > 1 ? 's' : ''} masqué${b.hidden > 1 ? 's' : ''} car ${b.hidden > 1 ? 'toutes leurs OPE sont' : 'toutes ses OPE sont'} Idex.` : ''} Idex n'est pas compté par défaut.`;
    }
    if (global.SubNav) global.SubNav.sync(); // le groupe « Financeur » de la bande suit le choix retenu (lu depuis les préférences)
    document.querySelectorAll('[data-db-measure]').forEach(btn => { const on = btn.dataset.dbMeasure === m.measure; btn.classList.toggle('is-on', on); btn.setAttribute('aria-pressed', String(on)); });
    const toggle = $('db-toggle-charts');
    if (toggle) { toggle.setAttribute('aria-expanded', String(state.charts)); toggle.classList.toggle('is-collapsed', !state.charts); }
    syncCombo('db-filter-programme');
    syncCombo('db-filter-statut');
    const search = $('db-filter-search');
    if (search && search !== document.activeElement && search.value !== state.search) search.value = state.search;
    const reset = $('db-clear-filters'); // l'icône n'apparaît que lorsqu'un filtre est actif (place verticale économisée)
    if (reset) reset.hidden = !(Array.isArray(state.years) || state.programmes.length || state.statuts.length || text(state.search));
  }
  // Les deux listes à cases du bandeau (js/components/filter-combo.js : recherche dans la liste, clavier, résumé au survol).
  function comboValues(id) { return id === 'db-filter-programme' ? (model ? model.options.programmes : []) : (model ? model.options.statuses : []); }
  const combos = {};
  function syncCombo(id) { if (combos[id]) combos[id].sync(); }
  function setupCombo(id) {
    const isProg = id === 'db-filter-programme', key = isProg ? 'programmes' : 'statuts';
    combos[id] = FilterCombo.attach({
      id, placeholder: isProg ? 'Tous les programmes' : 'Tous les statuts', summaryLabel: isProg ? 'programmes sélectionnés' : 'statuts sélectionnés',
      options: () => comboValues(id),
      getSelected: () => state[key],
      setSelected: next => {
        state[key] = next;
        if (state.programmes.length === 1) state.openProgrammes.add(state.programmes[0]); // un seul programme ciblé : son volet s'ouvre
        render(); persist();
      }
    });
  }

  // --- Graphiques : Grist-BI (par défaut) ou graphiques faits main ---------------------------------------------
  // Grist-BI vit dans une iframe qui doit survivre aux rendus de la page : la zone n'est jamais réécrite tant qu'il est monté ; un changement
  // de filtre recalcule sa table (DashboardBi.update). Replié : l'iframe est retirée. Sans réponse dans le délai (imbrication non vérifiée dans un
  // vrai Grist), la page revient aux graphiques faits main et le dit. La configuration des tuiles est enregistrée dans les options du widget.
  let bi = null;          // {host, ctl, rows} : Grist-BI monté (ctl absent tant que le document virtuel se prépare)
  let biFailure = null;   // texte affiché quand Grist-BI n'a pas répondu
  const biReady = () => !!(global.DashboardBi && global.VirtualDoc && global.GristBridge && gristApi());
  const gristApi = () => (global.CoreGrist && CoreGrist.gristInstance) || global.grist || null;
  function dropBi() {
    if (!bi) return;
    const entry = bi; bi = null;
    if (entry.ctl) entry.ctl.destroy();
    if (entry.host && entry.host.parentNode) entry.host.remove();
  }
  function onBiStatus(entry, status) {
    if (bi !== entry) return;
    if (status.phase === 'failed' || status.phase === 'rejected') {
      biFailure = status.phase === 'rejected'
        ? `Grist-BI répond depuis une autre adresse que celle attendue (${status.origin}).`
        : 'Grist-BI n\'a pas répondu.';
      setTimeout(render, 0); // hors du rappel : le rendu retire l'iframe
    }
  }
  function mountBi(zone, rows, mode) {
    dropBi();
    zone.innerHTML = '<div class="db-bi"><button type="button" class="db-bi-reset" title="Rétablir les quatre graphiques d\'origine de Grist-BI (annule vos changements dans Grist-BI)">Rétablir les 4 graphiques</button></div>';
    const entry = { host: zone.firstChild, ctl: null, rows, mode };
    entry.host.querySelector('.db-bi-reset').addEventListener('click', () => { if (entry.ctl) entry.ctl.resetPreset(); });
    bi = entry;
    global.DashboardBi.mount(entry.host, { grist: gristApi(), rows, mode, onStatus: status => onBiStatus(entry, status) })
      .then(ctl => {
        if (bi !== entry) { if (ctl) ctl.destroy(); return; }
        entry.ctl = ctl;
        if (ctl) ctl.update(entry.rows, entry.mode); // les filtres ont pu changer pendant la préparation
      })
      .catch(err => {
        console.warn('Grist-BI : montage impossible', err && err.message);
        if (bi === entry) { biFailure = 'Grist-BI n\'a pas pu démarrer.'; setTimeout(render, 0); }
      });
  }
  function renderCharts(m) {
    const zone = $('db-charts');
    if (!zone) return;
    zone.hidden = !state.charts;
    const wantBi = state.charts && state.engine === 'bi' && biReady() && !biFailure;
    const engine = $('db-engine');
    if (engine) {
      engine.hidden = !state.charts || !biReady();
      engine.querySelectorAll('[data-db-engine]').forEach(btn => { const on = btn.dataset.dbEngine === state.engine; btn.classList.toggle('is-on', on); btn.setAttribute('aria-pressed', String(on)); });
    }
    if (!state.charts) { dropBi(); zone.innerHTML = ''; return; } // repliés : rien n'est dessiné
    if (wantBi) {
      const rows = L.biRows(m);
      if (bi && zone.contains(bi.host)) { bi.rows = rows; bi.mode = m.groupBy; if (bi.ctl) bi.ctl.update(rows, m.groupBy); } else mountBi(zone, rows, m.groupBy);
      return;
    }
    dropBi();
    const note = state.engine === 'bi' && biFailure ? `<p class="db-bi-note" role="status">${esc(biFailure)} Graphiques simples affichés. <button type="button" class="db-linkbtn" data-db-bi-retry>Réessayer Grist-BI</button></p>` : '';
    zone.innerHTML = note + chartsHtml(m);
  }
  function setEngine(engine) {
    if (engine !== 'bi' && engine !== 'maison') return;
    if (engine === state.engine && !biFailure) return;
    state.engine = engine;
    biFailure = null;
    render(); persist();
  }

  function render() {
    const view = $('view-dashboard');
    if (!view) return;
    model = L.compute(getDataset(), state, statusChoices());
    recon = (state.financeurs instanceof Map && state.financeurs.size) || (state.noOpe || []).length ? L.reconcileAttribue(getDataset(), state.financeurs instanceof Map ? state.financeurs : new Map(), state, state.noOpe || []) : null;
    renderBand(model);
    renderCharts(model);
    alerts = global.AlertsLogic ? global.AlertsLogic.compute(getDataset(), { today: new Date(), horizon: state.alertsHorizon, bailleur: { innovations: state.innovations !== false, idex: !!state.idex }, passes: L.scopeOf(getDataset(), state).passes }) : null;
    control = global.OpeControlLogic ? global.OpeControlLogic.compute(getDataset(), { financeurs: state.financeurs, consommes: state.consommes }) : null; // le côté UB Invest = le dernier envoi, comme le Contrôle de gestion (audit R1 du 23/12/2026)
    const list = $('db-list');
    if (list) list.innerHTML = listHtml(model);
    renderAlerts();
    refreshWaitingMarks();
    if (global.NegativeToggle) global.NegativeToggle.refresh(); // le bouton « Afficher les négatifs » suit les données lues
    if (isVisible() && state.expensesState === 'idle') loadExpenses(false);
  }


  // --- Alertes de dépense (tiroir à droite, maquette v3 validée le 26/11/2026) --------------------------------------
  // Trois onglets : À compléter (OPE non renseignée), Échéances (date limite proche et rythme d'engagement trop faible), Clôtures (reliquats et
  // supposés clos). Calcul : AlertsLogic.compute (mêmes bailleurs comptés que la liste). Aucun envoi, aucune écriture : on ouvre la fiche du projet.
  const RISK_LABELS = { late: 'Échue', high: 'Risque élevé', mid: 'Risque moyen', ok: 'Dans le rythme' };
  const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;
  const pctOf = ratio => L.pctLabel(ratio);
  const barW = ratio => `${Math.max(0, Math.min(100, ratio * 100))}%`;
  function alertChipHtml(project) {
    const chip = alerts && global.AlertsLogic ? global.AlertsLogic.chipFor(alerts, project.id) : null;
    if (!chip) return '';
    const title = chip.tab === 'ope' ? 'OPE à renseigner : ouvrir les alertes' : chip.tab === 'conso' ? (chip.label === 'dépassé' ? 'Engagé ou consommé au-dessus de l\'attribué : ouvrir les alertes' : 'Paiements (CP) en retard sur le temps écoulé : ouvrir les alertes') : (chip.kind === 'late' ? 'Date limite de financement dépassée : ouvrir les alertes' : `Date limite de financement dans ${chip.label} : ouvrir les alertes`);
    return `<button type="button" class="db-chip is-${esc(chip.kind)}" data-db-alert-tab="${esc(chip.tab)}" title="${esc(title)}">${esc(chip.label)}</button>`;
  }
  function porteurOf(project) {
    const ids = L.refIds(project.row.Porteur_1);
    const person = ids.length ? table('Annuaire').find(row => row.id === ids[0]) : null;
    return person ? text(person.nom_et_Prenom) : '';
  }
  const cardHead = (item, badge) => `<div class="db-acr-row"><span class="db-acp">${esc(item.project.programme)}</span><span class="db-acn"><button type="button" class="db-acr" data-db-open-project="${esc(item.project.id)}" title="Ouvrir la fiche projet">${esc(item.project.acronyme)}</button>${typeTagHtml(item.project)}${porteurOf(item.project) ? `<span class="db-acs"> · ${esc(porteurOf(item.project))}</span>` : ''}</span>${badge}</div>`;
  function opeSubText(item) {
    const issue = item.issues[0];
    if (issue.kind === 'none') return `Action prévue : ${item.action || 'à définir'} · sans ligne, aucune dépense ne peut être rattachée`;
    if (issue.kind === 'nonum') return 'Une ligne OPE est rattachée mais sans numéro : le consommé ne peut pas la retrouver';
    if (issue.kind === 'rank') return `${L.eur(issue.amount)} saisis sur l'OPE ${issue.rank} (Budget et OPE) sans ligne OPE reliée`;
    return `${issue.code} ne figure dans aucun envoi validé : faute de frappe ?`;
  }
  // Projets de la liste « À compléter » qui attendent déjà dans l'import UB Invest (Antoine, 04/12/2026) : le même calcul que la page d'import, sur ses données.
  // Mémorisé : recalculé seulement quand l'export, le brouillon (Grist ou copie du navigateur) ou les tables de Grist changent.
  // Les données de la page d'import, telles que la page les lit (export, lots, brouillon, tables de Grist) : de quoi rejouer la review (ImportWaitingLogic) pour les alertes du Dashboard et pour la
  // comparaison de structure du Contrôle de gestion. null tant qu'aucun export n'est chargé.
  const NO_JOURNAL = []; // un seul tableau vide : la comparaison mémorisée compare les entrées par identité
  function importInputs() {
    const W = global.ImportWaitingLogic;
    if (!W || !state.importRows.length) return null;
    const aux = state.importAux || {};
    const grist = global.CoreGrist;
    return {
      rows: state.importRows, lots: state.importLots, journal: aux.journal || NO_JOURNAL, draftJson: W.pickDraft(aux.draft, W.readLocalDraft()),
      projets: table('Projets'), lignes: table('Lignes_OPE'), programmes: table('Programmes'), structures: aux.structures || [], grandsProgrammes: state.grands,
      seances: aux.seances || undefined, instanceTypes: aux.instanceTypes || [],
      isFormula: (tableId, col) => !!grist && grist.isFormulaColumn(tableId, col),
      hasColumn: (tableId, col) => { const known = grist && grist.knownColumns ? grist.knownColumns(tableId) : null; return !known || known.has(col); },
      statusChoices: grist && grist.columnChoices ? grist.columnChoices('Projets', 'Statut_operationnel_projet') : [],
      typeChoices: grist && grist.columnChoices ? grist.columnChoices('Projets', 'Type_projet') : [],
      now: Date.now()
    };
  }
  function importWaiting() {
    const W = global.ImportWaitingLogic;
    const input = importInputs();
    if (!W || !input) return null;
    const aux = state.importAux || {}, draftJson = input.draftJson;
    const inputs = [state.importRows, state.importLots, aux, table('Projets'), table('Lignes_OPE'), table('Programmes')];
    if (waitingCache && waitingCache.draftJson === draftJson && inputs.every((item, index) => waitingCache.inputs[index] === item)) return waitingCache.result;
    const result = W.compute(input);
    waitingCache = { inputs, draftJson, result };
    return result;
  }
  // Triangles « À régler » de la liste : le calcul de l'import n'est jamais fait pendant le dessin de la liste (il peut prendre un moment sur un gros export) ; la liste s'affiche avec le dernier
  // résultat, puis est redessinée une fois si le nouveau diffère.
  let waitingTimer = null;
  const waitingSig = result => (result && result.ready ? JSON.stringify(Array.from(result.byProject).filter(([, info]) => info.status === 'todo').map(([id, info]) => [id, info.anomalies, info.openCodes || [], info.causes || []])) : '');
  function refreshWaitingMarks() {
    clearTimeout(waitingTimer);
    if (!state.importRows.length) return;
    waitingTimer = setTimeout(() => {
      const before = waitingSig(waitingCache && waitingCache.result);
      const result = importWaiting();
      const list = $('db-list');
      if (result && waitingSig(result) !== before && model && list) list.innerHTML = listHtml(model);
    }, 20);
  }
  // Ouvre l'import UB Invest et se pose sur la ligne du projet (Antoine, 04/12/2026 : « quand on clique dessus, on arrive sur l'ancre du projet directement, sans avoir à le chercher »). Seuls l'API exportée de
  // la page d'import et le DOM sont utilisés : si une puce, la recherche, le filtre de financeur ou un filtre de colonne cache la ligne, ils sont levés pour cette visite (rien n'est enregistré dans la vue
  // de l'utilisateur) ; sans ligne trouvée (export non chargé, projet absent), l'import s'ouvre simplement.
  async function openImportOn(keys) {
    const page = global.ImportHistoriquePage;
    if (!page || !page.open) return;
    await page.open();
    const wanted = (keys || []).filter(Boolean);
    const st = page.state;
    if (!wanted.length || !st || !page.render) return;
    const find = () => {
      const root = document.getElementById('ih-root');
      const rows = root ? Array.from(root.querySelectorAll('tr.ih-tr[data-ih-entry]')) : [];
      for (const key of wanted) { const hit = rows.find(tr => tr.getAttribute('data-ih-entry') === key); if (hit) return hit; }
      return null;
    };
    let row = find();
    if (!row && st.phase === 'ready') {
      st.tab = 'ubinvest'; st.filter = 'all'; st.search = ''; st.colHide = {}; st.editing = null; st.colMenu = null;
      page.render();
      row = find();
      // Une ligne qu'un autre financeur masque : on lève le financeur plutôt que de ne rien montrer (le choix « Les deux » est retenu, comme tout changement de financeur).
      if (!row && bailleurMode() !== 'both') { setBailleurs('both'); page.render(); row = find(); }
    }
    if (!row) return;
    if (row.scrollIntoView) row.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
    row.classList.add('db-flash');
    setTimeout(() => row.classList.remove('db-flash'), 2600);
  }
  function waitingLine(info) {
    if (!info) return '';
    const label = info.status === 'todo' ? `à régler (${info.anomalies})` : (info.status === 'later' ? 'mis de côté (« Plus tard »)' : 'prêt à écrire');
    const codes = info.opes.length ? ` · ${info.opes.map(ope => `${ope.code || 'N° à venir'} ${ope.how}`).join(', ')}` : '';
    const title = info.status === 'ready' ? 'Le projet est dans UB Invest : « Écrire » dans l\'import crée ou relie sa ligne OPE. Cliquer pour ouvrir l\'import (Alt+Maj+I).'
      : info.status === 'later' ? 'Le projet est dans UB Invest, mis de côté dans l\'import (« Plus tard »). Cliquer pour ouvrir l\'import (Alt+Maj+I).'
        : 'Le projet est dans UB Invest : l\'import attend des corrections avant d\'écrire. Cliquer pour ouvrir l\'import (Alt+Maj+I).';
    return `<button type="button" class="db-linkbtn db-aimp is-${esc(info.status)}" data-db-import-open${importKeysAttr(info)} title="${esc(title)}">Dans l'import UB Invest : ${esc(label + codes)}</button>`;
  }
  function alertsOpeTab(a) {
    const waiting = importWaiting();
    const infoOf = item => (waiting ? waiting.byProject.get(item.project.id) || null : null);
    const inImport = a.ope.items.filter(item => infoOf(item)).length;
    const cards = a.ope.items.map(item => `<div class="db-acard">${cardHead(item, `<span class="db-rk is-ope">${esc(item.reasonLabel)}</span>`)}` +
      `<div class="db-acr-row"><div class="db-astack"><span class="db-al1">${esc(L.eur(item.amount))} ${item.issues[0].kind === 'rank' ? 'non suivis' : 'attribués'} · ${esc(item.project.statut || 'sans statut')}</span><span class="db-asub">${esc(opeSubText(item))}</span>${waitingLine(infoOf(item))}</div>` +
      `<button type="button" class="db-abtn is-main" data-db-alert-fix="${esc(item.project.id)}">Compléter la fiche</button></div></div>`).join('');
    return `<div class="db-asum is-ope"><div><div class="db-asl">Attribué sans suivi du consommé</div><div class="db-asv">${esc(L.eur(a.ope.amount))}</div></div><div class="db-asr"><span>Projets à compléter</span><b>${a.ope.items.length}</b></div>` +
      `${inImport ? `<div class="db-asr"><span>Dans l'import</span><b>${inImport}</b></div>` : ''}</div>` +
      `<p class="db-aleg">Sans ligne OPE reliée à UB Invest, ni le consommé ni les alertes d'échéance ne se calculent. Projets en cours, en retard ou en attente des fonds ; l'alerte disparaît dès que la fiche est complétée.` +
      `${inImport ? ' « Dans l\'import UB Invest » : le projet est déjà dans UB Invest, l\'import attend ses corrections (à régler), son retour de « Plus tard » ou le clic sur « Écrire » : la fiche se complète alors toute seule.' : ''}</p>` +
      (cards || '<div class="db-aempty">Toutes les OPE sont renseignées.</div>');
  }
  function alertsEchTab(a) {
    const items = a.ech.items, shown = state.alertsMore ? items : items.slice(0, 6);
    const horizons = a.horizons.map(h => `<button type="button" class="db-hzb${h === a.horizon ? ' is-on' : ''}" data-db-alert-horizon="${h}" aria-pressed="${h === a.horizon}">${h} mois</button>`).join('');
    const cards = shown.map(item => {
      const m = item.metrics, late = item.risk === 'late';
      const line1 = late ? `Échéance dépassée depuis ${plural(-m.days, 'jour')}` : `Échéance le ${frDate(m.deadline)} · dans ${plural(m.days, 'jour')}`;
      const sub = m.last30 !== null && m.last30 > 0 ? `Engagé ces 30 jours : ${L.eur(m.last30)}` : (m.sinceLast !== null ? `Aucun engagement depuis ${plural(m.sinceLast, 'jour')}` : 'Détail des dépenses non importé : engagé d\'après UB Invest');
      return `<div class="db-acard">${cardHead(item, `<span class="db-rk is-${item.risk}">${RISK_LABELS[item.risk]}</span>`)}` +
        `<div class="db-apb"><div class="db-ab"><i class="is-${item.risk}" style="width:${barW(m.aePct)}"></i><i class="db-tick" style="left:${barW(m.elapsed === null ? 0 : m.elapsed)}"></i></div><span class="db-an">${pctOf(m.aePct)}</span><span class="db-apj">${late ? 'échéance passée' : `temps écoulé : ${pctOf(m.elapsed || 0)}`}</span><span class="db-ak">${esc(L.compact(m.reste))}</span></div>` +
        `<div class="db-acr-row"><div class="db-astack"><span class="db-al1">${esc(line1)}</span><span class="db-asub">${esc(sub)}</span></div></div></div>`;
    }).join('');
    const more = items.length > 6 ? `<button type="button" class="db-linkbtn" data-db-alert-more>${state.alertsMore ? 'Voir moins' : `Voir les ${items.length - 6} autres`}</button>` : '';
    return `<div class="db-asum"><div><div class="db-asl">Reste à engager</div><div class="db-asv">${esc(L.eur(a.ech.reste))}</div></div><div class="db-asr"><span>Projets en alerte</span><b>${items.length}</b></div>` +
      `<div class="db-asr"><b>${a.ech.nextDays === null ? '—' : plural(a.ech.nextDays, 'jour')}</b><span>avant la 1re échéance</span></div></div>` +
      `<div class="db-hz" role="group" aria-label="Échéance dans"><span class="db-hzl">Échéance dans</span>${horizons}<span class="db-hzn">les échues restent affichées</span></div>` +
      `<p class="db-aleg">Rythme = part engagée (AE) de l'attribué comparée à la part du temps écoulé depuis le début du financement (repère noir). Risque élevé à ${Math.round(global.AlertsLogic.LAG_HIGH * 100)} points de retard ou plus, moyen à ${Math.round(global.AlertsLogic.LAG_MID * 100)} points ou plus (seuils à valider).</p>` +
      (cards || '<div class="db-aempty">Aucun financement à surveiller sur cet horizon.</div>') + more +
      (a.ech.noDate ? `<p class="db-aleg">${plural(a.ech.noDate, 'projet')} en cours sans date limite de financement : non suivi${a.ech.noDate > 1 ? 's' : ''}.</p>` : '');
  }
  function alertsCloTab(a) {
    const card = (item, rk, conf) => {
      const m = item.metrics, ratio = m.total > 0 ? m.cp / m.total : 0;
      const sub = conf && m.days !== null && m.days < 0 ? `Échéance dépassée depuis ${plural(-m.days, 'jour')} · sans information` : (m.deadline ? `Échéance ${frDate(m.deadline)}${conf ? '' : ' · clos'}` : (conf ? 'Sans information' : 'Clos'));
      return `<div class="db-acard">${cardHead(item, rk)}<div class="db-apb"><div class="db-ab"><i class="${conf ? 'is-mid' : 'is-blue'}" style="width:${barW(ratio)}"></i></div><span class="db-an">${pctOf(ratio)}</span><span class="db-apj">consommé (CP)</span><span class="db-ak">${esc(L.compact(item.reliquat))}</span></div>` +
        `<div class="db-acr-row"><span class="db-astack"><span class="db-asub">${esc(sub)}</span></span></div></div>`;
    };
    const rel = a.clo.rel.map(item => card(item, '<span class="db-rk is-rel">Reliquat à traiter</span>', false)).join('');
    const conf = a.clo.conf.map(item => card(item, '<span class="db-rk is-mid">Sans information</span>', true)).join('');
    return `<div class="db-asum is-rel"><div><div class="db-asl">Reliquats à traiter</div><div class="db-asv">${esc(L.eur(a.clo.reliquat))}</div></div><div class="db-asr"><span>Projets clos</span><b>${a.clo.rel.length}</b></div></div>` +
      `<p class="db-aleg">Projets au statut « cloturé avec Reliquat à traiter » : attribué − consommé (CP).</p>` + (rel || '<div class="db-aempty">Plus aucun reliquat à traiter.</div>') +
      (conf ? `<h3 class="db-agt">À CONFIRMER · SUPPOSÉS CLOS</h3>${conf}` : '');
  }
  // Consommation (30/11/2026, Antoine : « les alertes c'est à la fois sur les engagements, et sur les CP, sous- et sur-consommation »).
  const CONSO_KINDS = { aeOver: 'Engagé au-dessus de l\'attribué', cpOver: 'Consommé (CP) au-dessus de l\'attribué', cpUnder: 'Paiements (CP) en retard' };
  function consoBar(label, value, total, kind, tick, over) {
    const ratio = total > 0 ? value / total : 0;
    const cls = over ? 'is-high' : kind;
    return `<div class="db-apb"><div class="db-ab"><i class="${cls}" style="width:${barW(ratio)}"></i>${tick === null ? '' : `<i class="db-tick" style="left:${barW(tick)}"></i>`}</div><span class="db-an">${pctOf(ratio)}</span><span class="db-apj">${esc(label)}</span><span class="db-ak">${esc(L.compact(value))}</span></div>`;
  }
  function consoSub(item) {
    const m = item.metrics;
    const lines = item.flags.map(flag => {
      if (flag.kind === 'aeOver') return `Engagé ${L.eur(m.ae)} pour ${L.eur(m.total)} attribués : ${L.eur(flag.over)} de trop`;
      if (flag.kind === 'cpOver') return `Consommé (CP) ${L.eur(m.cp)} pour ${L.eur(m.total)} attribués : ${L.eur(flag.over)} de trop`;
      return m.days !== null && m.days < 0 ? `Échéance dépassée depuis ${plural(-m.days, 'jour')} : ${L.eur(Math.max(0, m.total - m.cp))} attribués non consommés (CP)` : `${pctOf(m.cpPct)} payés (CP) pour ${pctOf(m.elapsed)} du temps écoulé depuis l'instance`;
    });
    lines.push(m.source === 'ope' ? 'Attribué d\'après l\'OPE (import UB Invest)' : 'Attribué d\'après le budget saisi dans Projets (aucun montant importé sur l\'OPE)');
    return lines.map(line => `<span class="db-asub">${esc(line)}</span>`).join('');
  }
  function alertsConsoTab(a) {
    const items = a.conso.items, shown = state.alertsMore ? items : items.slice(0, 6);
    const cards = shown.map(item => {
      const m = item.metrics, over = item.flags.some(flag => flag.kind !== 'cpUnder');
      const under = item.flags.find(flag => flag.kind === 'cpUnder');
      const badge = over ? '<span class="db-rk is-high">Dépassé</span>' : `<span class="db-rk is-${under.risk}">${RISK_LABELS[under.risk]}</span>`;
      const aeOver = item.flags.some(flag => flag.kind === 'aeOver'), cpOver = item.flags.some(flag => flag.kind === 'cpOver');
      return `<div class="db-acard">${cardHead(item, badge)}${consoBar('engagé (AE)', m.ae, m.total, 'is-blue', null, aeOver)}${consoBar('consommé (CP)', m.cp, m.total, under ? `is-${under.risk}` : 'is-blue', m.elapsed, cpOver)}` +
        `<div class="db-acr-row"><div class="db-astack">${consoSub(item)}</div></div></div>`;
    }).join('');
    const more = items.length > 6 ? `<button type="button" class="db-linkbtn" data-db-alert-more>${state.alertsMore ? 'Voir moins' : `Voir les ${items.length - 6} autres`}</button>` : '';
    return `<div class="db-asum"><div><div class="db-asl">Au-dessus de l'attribué</div><div class="db-asv">${esc(L.eur(a.conso.overAmount))}</div></div><div class="db-asr"><span>Projets en dépassement</span><b>${a.conso.over}</b></div>` +
      `<div class="db-asr"><span>CP en retard</span><b>${a.conso.under}</b></div></div>` +
      `<p class="db-aleg">Engagements (AE) et paiements (CP) face à l'attribué de l'OPE. <b>Dépassé</b> : engagé ou consommé au-dessus de l'attribué. <b>CP en retard</b> : part payée en retard sur le temps écoulé depuis la date de l'instance (mêmes seuils que les échéances, même horizon) ; échéance passée : attribué non consommé. Le sous-engagement (AE) est dans les Échéances.</p>` +
      (cards || '<div class="db-aempty">Aucun dépassement ni retard de paiement sur cet horizon.</div>') + more;
  }

  // Écarts (30/11/2026, Antoine : « vérifier que les montants attribués (AE) de l'export UB Invest sur la table OPE correspondent au montant attribué au total dans Projet »).
  const ECART_TONES = { diff: 'is-high', noattrib: 'is-high', noope: 'is-mid', noproj: 'is-mid', ok: 'is-ok', absent: 'is-mid' };
  function ecartCard(item) {
    const codes = item.lines.map(line => `<button type="button" class="db-ocode db-ocode-btn" data-db-ope-open="${esc(line.id)}" title="Ouvrir la ligne OPE">${OpeType.iconFor(line)}${esc(line.code || 'N° à venir')}</button>`).join(' + ');
    const bailleurs = item.bailleurs.length ? `<span class="db-acs"> · ${esc(item.bailleurs.join(', '))}</span>` : '';
    const projects = item.projects.slice(0, 3).map(project => `<button type="button" class="db-acr" data-db-open-project="${esc(project.id)}" title="Ouvrir la fiche projet">${esc(project.label)}</button><span class="db-acs"> ${esc(L.compact(project.amount))}</span>`).join('<span class="db-acs"> · </span>') +
      (item.projects.length > 3 ? `<span class="db-acs"> · +${item.projects.length - 3}</span>` : '');
    const years = item.yearsDiffer ? `<span class="db-asub">Par année, OPE / projets : ${esc(item.years.filter(year => Math.abs(year.diff) > 1).map(year => `${year.year} ${L.compact(year.ope)} / ${L.compact(year.project)}`).join(' · '))}</span>` : '';
    const notes = [];
    if (item.bailleurs.length > 1) notes.push('OPE à plusieurs financeurs : l\'écart peut venir de la part de l\'autre financeur.');
    if (item.multi) notes.push('Plusieurs lignes OPE sur un même rang : comparées ensemble.');
    if (item.status === 'noattrib') notes.push(`Consommé (CP ${L.eur(item.consumedCP)}, AE ${L.eur(item.consumedAE)}) sans aucun attribué, ni sur l'OPE ni dans les projets : montants UB Invest pas encore écrits sur cette ligne, ou attribution à saisir.`);
    if (item.status === 'noope') notes.push('Montant à importer : « Écrire » dans l\'import UB Invest.');
    // Le côté Grist garde son nom : la copie de la ligne OPE ne se dit qu'à côté de ce qu'UB Invest dit (jamais sous l'étiquette « UB Invest »).
    if (item.absent) notes.push(`Ligne OPE (Grist) : ${L.eur(item.ligne)} · cette OPE n'est pas dans le dernier envoi d'UB Invest : vérifier son N° OPE.`);
    else if (item.stale) notes.push(`Ligne OPE (Grist) : ${L.eur(item.ligne)}, pas à jour avec le dernier envoi d'UB Invest : « Prendre UB Invest » dans le Contrôle de gestion (bouton ci-dessus) la met à jour.`);
    if (item.status === 'noproj') notes.push('Aucun montant saisi dans Budget et OPE du projet.');
    const signal = item.absent ? signalRow(item) : '';
    return `<div class="db-acard"><div class="db-acr-row"><span class="db-acn">${codes}${item.libelle ? `<span class="db-acs"> · ${esc(item.libelle)}</span>` : ''}${bailleurs}</span><span class="db-rk ${ECART_TONES[item.status]}">${esc(item.label)}</span></div>` +
      `<div class="db-acr-row db-agap"><div class="db-astack"><span class="db-asub">UB Invest (AE)</span><span class="db-al1">${item.absent ? '—' : esc(L.eur(item.ope))}</span></div><div class="db-astack"><span class="db-asub">Projets</span><span class="db-al1">${esc(L.eur(item.project))}</span></div>` +
      `<div class="db-astack"><span class="db-asub">Écart</span><span class="db-al1">${item.absent ? '—' : `${esc(item.diff > 0 ? '+' : '')}${esc(L.eur(item.diff))}`}</span></div></div>` +
      `<div class="db-astack"><span class="db-asub">${projects}</span>${years}${notes.map(note => `<span class="db-asub">${esc(note)}</span>`).join('')}</div>${signal}</div>`;
  }
  // « Signaler » (Antoine, 23/12/2026) : une OPE absente du dernier envoi « ne devrait pas arriver ». Même fenêtre que le Contrôle et Finance V2 (`CoreSignal.open` : à qui, message à copier).
  // Rien n'est écrit dans Grist ; la carte dit ensuite ✓ copié, ou ✕ la raison avec « Réessayer » (zéro impasse).
  function signalRow(item) {
    const title = global.CoreSignal ? global.CoreSignal.title('absente') : 'Prépare un message à copier';
    return `<div class="db-acr-row db-asignal"><span class="db-asub" role="status"></span><button type="button" class="db-linkbtn" data-db-signal="${esc(item.lines[0].id)}" title="${esc(title)}">Signaler</button></div>`;
  }
  function signalAbsent(button) {
    const item = control && control.items.find(entry => entry.absent && String(entry.lines[0].id) === button.dataset.dbSignal);
    const say = (label, message) => { button.textContent = label; button.previousElementSibling.textContent = message; };
    const fail = reason => say('Réessayer', `✕ Non copié : ${reason}.`);
    if (!item || !global.CoreSignal || typeof global.CoreSignal.open !== 'function') { fail('la demande n\'est plus disponible ici'); return; }
    global.CoreSignal.open('absente', { codes: item.lines.map(line => line.code), projects: item.projects.map(project => project.label) }, {
      from: button,
      onCopied: (outcome, ask) => say('Signaler', `✓ Message copié (à ${ask.to}) : à coller dans votre messagerie.`),
      onFailed: outcome => fail(outcome.reason)
    });
  }
  function alertsEcartTab(c) {
    if (!c) return '<div class="db-aempty">Contrôle indisponible.</div>';
    if (!c.available) return `<p class="db-aleg">Aucun montant UB Invest dans <b>Lignes_OPE</b> pour l'instant : l'import les écrit (colonne <code>Montant_attribue</code>) au premier « Écrire » avec les montants.</p><div class="db-aempty">Rien à comparer.</div>`;
    const gaps = c.items.filter(item => item.status !== 'ok'), shown = state.alertsMore ? gaps : gaps.slice(0, 8); // les « pas dans l'envoi » (orange) après les écarts chiffrés (ordre de la logique)
    const more = gaps.length > 8 ? `<button type="button" class="db-linkbtn" data-db-alert-more>${state.alertsMore ? 'Voir moins' : `Voir les ${gaps.length - 8} autres`}</button>` : '';
    return `<div class="db-asum is-gap"><div><div class="db-asl">Écart cumulé (OPE différentes)</div><div class="db-asv">${esc(L.eur(c.diffTotal))}</div></div><div class="db-asr"><span>OPE à vérifier</span><b>${gaps.length}</b></div><div class="db-asr"><span>OPE égales</span><b>${c.counts.ok}</b></div></div>` +
      `<p class="db-aleg">Attribué AE ${c.fromEnvoi ? 'du dernier envoi d\'UB Invest' : 'de l\'import UB Invest (<code>Lignes_OPE.Montant_attribue</code>)'} comparé, par OPE, au total saisi dans les projets qui la portent (toutes années 2023-2029, OPE 1 à 4, réattributions comprises). Tolérance : 1 €. ${c.counts.diff} différente${c.counts.diff > 1 ? 's' : ''}, ${c.counts.noope} sans montant importé, ${c.counts.noproj} sans montant saisi dans les projets, ${c.counts.noattrib} avec du consommé et aucun attribué${c.counts.absent ? `, ${c.counts.absent} pas dans l'envoi (sans écart chiffré)` : ''}.</p>` +
      '<button type="button" class="db-linkbtn db-ctrl-open" data-db-control-open title="Page dédiée : chaîne de l\'attribué au payé, huit cas à repérer, tableau par N° OPE">Ouvrir le contrôle de gestion (Alt+Maj+G)</button>' +
      (shown.map(ecartCard).join('') || '<div class="db-aempty">Les montants de toutes les OPE concordent.</div>') + more;
  }
  function renderAlerts() {
    const view = $('view-dashboard');
    if (!view || !alerts) return;
    const total = alerts.counts.total;
    const btn = $('db-alerts-btn');
    if (btn) {
      btn.hidden = false;
      btn.setAttribute('aria-expanded', String(state.alertsOpen));
      btn.classList.toggle('is-on', state.alertsOpen);
      const badge = btn.querySelector('.db-alerts-n');
      if (badge) { badge.textContent = String(total); badge.hidden = !total; }
    }
    let drawer = $('db-alerts'), scrim = $('db-alerts-scrim');
    if (!drawer) {
      view.insertAdjacentHTML('beforeend', '<div id="db-alerts-scrim" class="db-scrim" data-db-alert-close hidden></div><aside id="db-alerts" class="db-drawer" role="dialog" aria-modal="true" aria-label="Alertes de dépense" hidden></aside>');
      drawer = $('db-alerts'); scrim = $('db-alerts-scrim');
    }
    drawer.hidden = scrim.hidden = !state.alertsOpen;
    if (!state.alertsOpen) return;
    const gapCount = control && control.available ? control.counts.gaps : 0; // « pas dans l'envoi » compris : orange « à vérifier » (Antoine, 23/12/2026)
    const tab = ['ope', 'ech', 'conso', 'ecart', 'clo'].includes(state.alertsTab) ? state.alertsTab : (alerts.counts.ech || !alerts.counts.ope ? 'ech' : 'ope');
    const tabs = [['ope', 'À compléter', alerts.counts.ope], ['ech', 'Échéances', alerts.counts.ech], ['conso', 'Consommation', alerts.counts.conso], ['ecart', 'Écarts', gapCount], ['clo', 'Clôtures', alerts.counts.clo]]
      .map(([key, label, n]) => `<button type="button" class="db-ptab${tab === key ? ' is-on' : ''}" role="tab" aria-selected="${tab === key}" data-db-alert-tab="${key}">${label}<span class="db-ptn">${n}</span></button>`).join('');
    const body = tab === 'ope' ? alertsOpeTab(alerts) : (tab === 'ech' ? alertsEchTab(alerts) : (tab === 'conso' ? alertsConsoTab(alerts) : (tab === 'ecart' ? alertsEcartTab(control) : alertsCloTab(alerts))));
    const scroll = drawer.querySelector('.db-drb') ? drawer.querySelector('.db-drb').scrollTop : 0;
    drawer.innerHTML = `<div class="db-drh"><div><h2><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 22V4"></path><path d="M4 4h13l-2 4 2 4H4"></path></svg>Alertes de dépense</h2>` +
      `<p>OPE à renseigner, engagements et paiements, écarts avec l'import UB Invest, clôtures</p></div><button type="button" class="db-dx" data-db-alert-close aria-label="Fermer le panneau">&times;</button></div>` +
      `<div class="db-ptabs" role="tablist">${tabs}</div><div class="db-drb">${body}</div>`;
    const bodyEl = drawer.querySelector('.db-drb');
    if (bodyEl) bodyEl.scrollTop = scroll;
  }
  function setAlertsOpen(open) {
    state.alertsOpen = !!open;
    if (open) state.alertsMore = false;
    renderAlerts();
    if (open) { const close = document.querySelector('#db-alerts .db-dx'); if (close) close.focus(); }
    else { const btn = $('db-alerts-btn'); if (btn) btn.focus(); }
  }
  // --- Interactions ------------------------------------------------------------------------------------
  function applyDrill(chartKey, index, crumb) {
    const chart = chartKey === 'A' ? model.chartA : model.chartB;
    if (crumb) {
      chart.crumbs[index].reset.forEach(dim => Object.assign(state, L.drillState(state, dim, null)));
    } else {
      const item = chart.items[index];
      if (!item || chart.level >= 2) return;
      Object.assign(state, L.drillState(state, chart.dim, item.key));
    }
    // Un seul programme ciblé : son volet s'ouvre tout seul ; on le retient comme ouvert pour qu'il reste repliable ensuite.
    if (state.programmes.length === 1) state.openProgrammes.add(state.programmes[0]);
    render(); persist();
  }
  function toggleSet(set, value) { if (set.has(value)) set.delete(value); else set.add(value); }
  function projectRow(id) { return table('Projets').find(row => String(row.id) === String(id)); }

  async function changeStatus(select) {
    const id = select.dataset.dbStatus, value = select.value, row = projectRow(id);
    if (!row || !global.CoreGrist || !CoreGrist.gristInstance) return;
    const before = text(row.Statut_operationnel_projet);
    if (value === before) return;
    row.Statut_operationnel_projet = value; // écriture optimiste : la ligne affichée suit tout de suite, rétablie en cas d'échec
    const wrap = select.closest('.db-stwrap');
    if (wrap) { wrap.setAttribute('style', pillStyle(value)); const dot = wrap.querySelector('.db-dot'); if (dot) dot.style.background = L.statusColors(value).dot; }
    try {
      await CoreGrist.gristInstance.docApi.applyUserActions([['UpdateRecord', 'Projets', Number(id), { Statut_operationnel_projet: value }]]);
      const mark = document.querySelector(`[data-db-saved="${CSS.escape(String(id))}"]`);
      if (mark) { mark.hidden = false; setTimeout(() => { mark.hidden = true; }, 1800); }
      datasetCache = null;
      scheduleStatusRefresh();
    } catch (err) {
      row.Statut_operationnel_projet = before;
      CoreUtils.toastFailure(err, 'Échec de l\'enregistrement du statut', { what: `changement du statut du projet ${CoreUtils.projectName(row, id)}`, columns: ['Statut_operationnel_projet'] });
      datasetCache = null; render();
    }
  }
  // Statut_Macro (formule) et les autres pages dépendent du statut : relecture groupée, une seule pour une série de changements.
  function scheduleStatusRefresh() {
    clearTimeout(statusRefresh);
    statusRefresh = setTimeout(() => { if (global.SuiviApp && SuiviApp.refreshAfterProjectSaved) SuiviApp.refreshAfterProjectSaved(); }, 2500);
  }

  function onClick(event) {
    const target = event.target.closest ? event.target.closest('[data-db-recon],[data-db-recon-cause],[data-db-recon-out],[data-db-recon-more],[data-db-fin-both],[data-db-years-all],[data-db-list-reset],[data-db-year],[data-db-measure],[data-db-bar],[data-db-crumb],[data-db-vol],[data-db-exp],[data-db-open-project],[data-db-orphans],[data-db-reset],[data-db-bi-retry],[data-db-engine],[data-db-bailleur],[data-db-ope],[data-db-ope-open],[data-db-opesort],[data-db-opeclear],[data-db-groupby],[data-db-reattrib],[data-db-kids],#db-alerts-btn,[data-db-import-open],[data-db-control-open],[data-db-alert-close],[data-db-alert-tab],[data-db-alert-horizon],[data-db-alert-more],[data-db-alert-fix],[data-db-signal]') : null;
    if (!target) return;
    if (target.id === 'db-alerts-btn') {
      setAlertsOpen(!state.alertsOpen);
    } else if (target.dataset.dbAlertClose !== undefined) {
      setAlertsOpen(false);
    } else if (target.dataset.dbAlertTab !== undefined) {
      state.alertsTab = target.dataset.dbAlertTab; state.alertsMore = false;
      if (!state.alertsOpen) setAlertsOpen(true); else renderAlerts();
    } else if (target.dataset.dbAlertHorizon !== undefined) {
      state.alertsHorizon = Number(target.dataset.dbAlertHorizon); state.alertsMore = false; render(); persist();
    } else if (target.dataset.dbAlertMore !== undefined) {
      state.alertsMore = !state.alertsMore; renderAlerts();
    } else if (target.dataset.dbOpeOpen !== undefined) {
      if (typeof global.openEditOpeModal === 'function') global.openEditOpeModal(Number(target.dataset.dbOpeOpen), () => render());
    } else if (target.dataset.dbSignal !== undefined) {
      signalAbsent(target);
    } else if (target.dataset.dbControlOpen !== undefined) {
      setAlertsOpen(false);
      if (global.ControlGestionPage && ControlGestionPage.open) ControlGestionPage.open();
    } else if (target.dataset.dbImportOpen !== undefined) {
      setAlertsOpen(false);
      let keys = [];
      try { keys = JSON.parse(target.dataset.dbImportKeys || '[]'); } catch (err) { keys = []; }
      openImportOn(keys);
    } else if (target.dataset.dbAlertFix !== undefined) {
      const row = projectRow(target.dataset.dbAlertFix);
      setAlertsOpen(false);
      if (row && global.ProjectModal && ProjectModal.open) ProjectModal.open(row, { tab: 'budget' });
    } else if (target.dataset.dbRecon !== undefined) {
      state.reconOpen = !state.reconOpen; render();
    } else if (target.dataset.dbReconCause !== undefined) {
      toggleSet(state.reconCauses, target.dataset.dbReconCause); render();
    } else if (target.dataset.dbReconOut !== undefined) {
      toggleSet(state.reconOut, target.dataset.dbReconOut); render();
    } else if (target.dataset.dbFinBoth !== undefined) {
      if (global.SubNav && typeof global.SubNav.setFinanceur === 'function') global.SubNav.setFinanceur('both'); else setBailleurs('both');   // le sous-header se rallume aussi
    } else if (target.dataset.dbYearsAll !== undefined) {
      state.years = model.years.slice(); render(); persist();   // toutes les années proposées, « Sans année » comprise
    } else if (target.dataset.dbListReset !== undefined) {
      Object.assign(state, { programmes: [], statuts: [], search: '' });
      const search = $('db-filter-search'); if (search) search.value = '';
      render(); persist();
    } else if (target.dataset.dbReconMore !== undefined) {
      toggleSet(state.reconMore, target.dataset.dbReconMore); render();
    } else if (target.dataset.dbYear !== undefined) {
      state.years = L.toggleYear(state, Number(target.dataset.dbYear), model.years, model.defaultYears);
      render(); persist();
    } else if (target.dataset.dbMeasure !== undefined) {
      state.measure = target.dataset.dbMeasure; render(); persist();
    } else if (target.dataset.dbBar !== undefined) {
      const [chartKey, index] = target.dataset.dbBar.split(':'); applyDrill(chartKey, Number(index), false);
    } else if (target.dataset.dbCrumb !== undefined) {
      const [chartKey, index] = target.dataset.dbCrumb.split(':'); applyDrill(chartKey, Number(index), true);
    } else if (target.dataset.dbVol !== undefined) {
      toggleSet(state.openProgrammes, target.dataset.dbVol); render();
    } else if (target.dataset.dbExp !== undefined) {
      const id = Number(target.dataset.dbExp); toggleSet(state.openExpenses, id); render();
    } else if (target.dataset.dbOpenProject !== undefined) {
      const row = projectRow(target.dataset.dbOpenProject);
      if (state.alertsOpen) setAlertsOpen(false);
      if (row && global.ProjectModal && ProjectModal.open) ProjectModal.open(row);
      else if (global.openProject) global.openProject(target.dataset.dbOpenProject);
    } else if (target.dataset.dbOrphans !== undefined) {
      state.orphansOpen = !state.orphansOpen; render();
    } else if (target.dataset.dbEngine !== undefined) {
      setEngine(target.dataset.dbEngine);
    } else if (target.dataset.dbBiRetry !== undefined) {
      biFailure = null; render();
    } else if (target.dataset.dbReset !== undefined) {
      resetFilters();
    } else if (target.dataset.dbGroupby !== undefined) {
      state.groupBy = target.dataset.dbGroupby === 'programme' ? 'programme' : 'axe'; render(); persist();
    } else if (target.dataset.dbReattrib !== undefined) {
      state.reattrib = target.dataset.dbReattrib === 'flat' ? 'flat' : 'group'; render(); persist();
    } else if (target.dataset.dbKids !== undefined) {
      toggleSet(state.openKids, Number(target.dataset.dbKids)); render();
    } else if (target.dataset.dbOpe !== undefined) {
      toggleSet(state.openOpes, target.dataset.dbOpe); render();
    } else if (target.dataset.dbOpesort !== undefined) {
      const cut = target.dataset.dbOpesort.lastIndexOf(':'), key = target.dataset.dbOpesort.slice(0, cut), column = target.dataset.dbOpesort.slice(cut + 1); // la clé d'OPE contient déjà un « : »
      const f = Object.assign({}, opeFilter(key));
      f.dir = f.sort === column ? (f.dir === 'asc' ? 'desc' : 'asc') : (column === 'date' || column === 'AE' || column === 'CP' ? 'desc' : 'asc');
      setOpeFilter(key, { sort: column, dir: f.dir }, true);
    } else if (target.dataset.dbOpeclear !== undefined) {
      setOpeFilter(target.dataset.dbOpeclear, { from: '', to: '', q: '' }, false);
    }
  }
  // Financeur de TOUTES les pages Finance (sous-header, 08/12/2026 ; avant : puces du Dashboard + bascules propres au contrôle, à l'OPE, à l'import), retenu par personne (Dash_bailleurs) ; 'inn' (défaut), 'idex' ou 'both'.
  const bailleurMode = () => (state.idex ? (state.innovations !== false ? 'both' : 'idex') : 'inn');
  function setBailleurs(mode) {
    state.innovations = mode !== 'idex'; state.idex = mode === 'idex' || mode === 'both';
    render(); persist();
  }
  // Montants négatifs de TOUTES les pages Finance (bouton « Afficher les négatifs » du filtre du Dashboard, puce bleue du sous-header quand ils sont affichés) : le réglage vit dans NegativeAmounts,
  // retenu par personne (Dash_negatifs) ; un changement relit l'export (financeurs, décisions, dates) et redessine. Masqués par défaut : jamais comptés ni listés. `negativesReport()` : ce que le bouton annonce.
  const negativesMode = () => (NA ? NA.mode() : 'ecartes');
  function setNegatifs(mode) {
    if (!NA || !NA.setMode(mode)) return false; // l'abonné de l'init a relu l'export
    render(); persist();
    return true;
  }
  // `pending` : les dépenses ne sont pas encore lues (le bouton ne dit pas « aucun négatif » avant d'avoir regardé).
  const negativesReport = () => Object.assign(NA ? NA.report({ depenses: state.expenses, lignes: table('Lignes_OPE'), export: state.exportAll || state.exportRaw }) : { mode: 'ecartes', count: 0, total: 0, bySource: [], list: [] }, { pending: state.expensesState !== 'ready' && state.expensesState !== 'error' });
  if (NA) NA.onChange(() => { deriveExport(); });
  // Totaux d'UB Invest saisis dans le contrôle de gestion : { inn: { année: montant }, idex: { … } }, un montant null efface l'année. Rien n'est redessiné ici.
  const getUbTotals = () => state.ubTotals;
  function setUbTotal(who, year, value) {
    const key = who === 'idex' ? 'idex' : 'inn';
    if (!state.ubTotals || typeof state.ubTotals !== 'object') state.ubTotals = { inn: {}, idex: {} };
    if (value === null || value === undefined || !Number.isFinite(Number(value))) delete state.ubTotals[key][Number(year)];
    else state.ubTotals[key][Number(year)] = Number(value);
    persist();
  }
  // Filtres d'une OPE : réécrit seulement les blocs (le champ reste actif pendant la frappe).
  function setOpeFilter(key, patch, blocksOnly) {
    state.opeFilters.set(key, Object.assign({}, opeFilter(key), patch));
    if (!blocksOnly) { render(); return; }
    const panel = document.querySelector(`[data-db-opepanel="${CSS.escape(key)}"]`);
    const clear = panel && panel.querySelector('[data-db-opeclear]');
    if (clear) clear.hidden = !opeFilterActive(opeFilter(key));
    const owner = (model && model.groups.flatMap(g => g.projects).flatMap(e => e.opes).find(o => o.key === key)) || null;
    const host = document.querySelector(`[data-db-blocks="${CSS.escape(key)}"]`);
    if (owner && host) host.innerHTML = opeBlocksHtml(owner); else render();
  }
  function resetFilters() {
    Object.assign(state, { years: null, programmes: [], statuts: [], search: '' });
    const search = $('db-filter-search'); if (search) search.value = '';
    render(); persist();
  }

  // --- Préférences (Preferences_Widget) -----------------------------------------------------------------
  let prefsRowId = null;
  function applyStoredPreferences(row) {
    const years = decodeList(row.Dash_annees).map(Number).filter(year => L.YEARS.includes(year) || year === L.NO_YEAR);
    state.years = years.length ? years : null;
    state.programmes = decodeList(row.Dash_programmes);
    state.statuts = decodeList(row.Dash_statuts);
    state.search = text(row.Dash_recherche);
    if (L.MEASURES.includes(text(row.Dash_mesure))) state.measure = text(row.Dash_mesure);
    state.charts = text(row.Dash_graphiques) === '1'; // replié par défaut : seul « 1 » (ouvert) est retenu
    state.engine = text(row.Dash_moteur) === 'maison' ? 'maison' : 'bi'; // Grist-BI par défaut ; seul « maison » est retenu
    const bailleurs = text(row.Dash_bailleurs); // vide = InnovationS seul ; « idex » = Idex seul ; « les-deux » = les deux
    state.innovations = bailleurs !== 'idex'; state.idex = bailleurs === 'idex' || bailleurs === 'les-deux';
    if (NA) NA.setMode(NA.fromPref(row.Dash_negatifs)); // montants négatifs : écartés par défaut (le réglage relit l'export par l'abonné de l'init)
    state.groupBy = text(row.Dash_regroupement) === 'programme' ? 'programme' : 'axe'; // axe › action › projet par défaut
    state.reattrib = text(row.Dash_reattributions) === 'flat' ? 'flat' : 'group';  // réattributions sous leur projet par défaut
    state.alertsHorizon = [3, 12].includes(Number(text(row.Dash_horizon))) ? Number(text(row.Dash_horizon)) : 6; // échéances : 6 mois par défaut
    state.ubTotals = global.ControlGestionLogic ? global.ControlGestionLogic.cleanUbTotals(text(row.Dash_ub_totaux)) : { inn: {}, idex: {} }; // JSON { inn: { 2023: montant }, idex: { … } }
  }
  async function loadDashboardUserPreferences() {
    if (!global.CoreGrist || !CoreGrist.gristInstance) return;
    try {
      await CoreGrist.ensureTable(PREFS_TABLE, [EMAIL_TRIGGER_COLUMN, ...PREFS_COLUMNS]);
      await CoreGrist.ensureColumns(PREFS_TABLE, PREFS_COLUMNS);
      const rows = await CoreGrist.getTable(PREFS_TABLE, { shared: true });
      const found = await CoreUtils.ensurePrefsRow(rows, PREFS_TABLE); // une seule création de la ligne pour toutes les pages (js/core/utils.js)
      const row = found.row;
      if (!row) { prefsRowId = found.id; return; }
      prefsRowId = row.id;
      if (PREFS_COLUMNS.some(column => text(row[column.id]))) applyStoredPreferences(row);
    } catch (err) { console.warn('Chargement des préférences Dashboard a échoué :', err.message); }
  }
  async function savePreferences() {
    saveSoon.cancel();
    if (!prefsRowId || !global.CoreGrist || !CoreGrist.gristInstance) return;
    const fields = {
      Dash_annees: Array.isArray(state.years) ? encodeList(state.years.map(String)) : '', Dash_programmes: encodeList(state.programmes), Dash_statuts: encodeList(state.statuts),
      Dash_recherche: state.search, Dash_mesure: state.measure, Dash_graphiques: state.charts ? '1' : '', Dash_moteur: state.engine === 'maison' ? 'maison' : '',
      Dash_bailleurs: state.idex ? (state.innovations !== false ? 'les-deux' : 'idex') : '',
      Dash_negatifs: NA ? NA.toPref(NA.mode()) : '',
      Dash_regroupement: state.groupBy === 'programme' ? 'programme' : '', Dash_reattributions: state.reattrib === 'flat' ? 'flat' : '',
      Dash_horizon: state.alertsHorizon === 6 ? '' : String(state.alertsHorizon),
      Dash_ub_totaux: global.ControlGestionLogic && global.ControlGestionLogic.hasUbTotals(state.ubTotals) ? JSON.stringify(state.ubTotals) : ''
    };
    try { await CoreGrist.gristInstance.docApi.applyUserActions([['UpdateRecord', PREFS_TABLE, prefsRowId, fields]]); }
    catch (err) { console.warn('Enregistrement des préférences Dashboard a échoué :', err.message); }
  }
  const saveSoon = CoreUtils.debounce(() => savePreferences(), 600);
  const persist = () => saveSoon();
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveSoon.flush(); });

  // --- Accès Grist (diagnostic Alt+Maj+D, onglet Accès) -----------------------------------------------
  // Les totaux se calculent sur ce que Grist montre à ce compte : une ligne OPE ou un programme caché par une règle d'accès par ligne ne produit
  // aucune erreur, le consommé est simplement plus bas et le projet passe « Sans programme ». Contrôle à la demande (aucun appel Grist).
  function accessCheck() {
    const A = global.CoreAccess;
    const readable = name => { const s = A.readState(name); return !!s && s.ok; };
    const refs = value => (Array.isArray(value) ? value : [value]).filter(v => typeof v === 'number' && v > 0);
    const many = (n, one, other) => `${n} ${n > 1 ? other : one}`;
    const out = [];
    const projets = table('Projets');
    if (!projets.length) return out;
    if (readable('Lignes_OPE')) {
      const known = new Set(table('Lignes_OPE').map(row => row.id));
      const hidden = new Set(); let projects = 0;
      projets.forEach(row => {
        const ids = global.CoreOpes ? CoreOpes.ligneIds(row) : refs(row.Ligne_OPE);
        const gone = ids.filter(id => !known.has(id));
        if (gone.length) { projects += 1; gone.forEach(id => hidden.add(id)); }
      });
      if (hidden.size) out.push({
        table: 'Lignes_OPE',
        headline: `Dashboard : ${many(projects, 'projet est rattaché', 'projets sont rattachés')} à ${many(hidden.size, 'ligne OPE que votre compte ne peut pas lire', 'lignes OPE que votre compte ne peut pas lire')}`,
        effect: ['Le consommé de ces lignes n\'est pas compté : les totaux « consommé » sont sous-estimés.', 'Leurs dépenses détaillées (Depenses_OPE) apparaissent comme dépenses sans projet.'],
        detail: `Lignes_OPE est lue (${table('Lignes_OPE').length} lignes) mais ne contient pas les lignes n° ${Array.from(hidden).sort((a, b) => a - b).slice(0, 12).join(', ')}${hidden.size > 12 ? '…' : ''} que les projets référencent : règle d'accès par ligne sur Lignes_OPE (dans Grist : Règles d'accès → Lignes_OPE), ou lignes supprimées. Comparez avec « Voir en tant que ».`
      });
    }
    if (readable('Programmes')) {
      const known = new Set(table('Programmes').map(row => row.id));
      const lost = projets.filter(row => refs(row.Programme).some(id => !known.has(id)));
      if (lost.length) out.push({
        table: 'Programmes',
        headline: `Dashboard : ${many(lost.length, 'projet est classé', 'projets sont classés')} « Sans programme » alors qu'un programme leur est rattaché`,
        effect: ['Ces projets sont regroupés sous « Sans programme » et échappent au filtre du programme concerné.'],
        detail: 'Le programme existe dans Grist mais Programmes ne le montre pas à votre compte (règle d\'accès par ligne sur Programmes), ou il a été supprimé.'
      });
    }
    return out;
  }

  // --- Démarrage ----------------------------------------------------------------------------------------
  function init() {
    if (global.CoreAccess && typeof global.CoreAccess.addCheck === 'function') global.CoreAccess.addCheck('Dashboard', accessCheck);
    const view = $('view-dashboard');
    if (!view) return;
    view.addEventListener('click', onClick);
    // Échap ferme le panneau « Alertes » même quand le focus est retombé sur la page (<body>) : l'écoute de la vue ne l'entendait que si le focus était dedans.
    document.addEventListener('keydown', event => { if (event.key === 'Escape' && state.alertsOpen && !event.defaultPrevented) { event.preventDefault(); setAlertsOpen(false); } });
    view.addEventListener('keydown', event => {
      if (event.key === 'Escape' && state.alertsOpen) { event.stopPropagation(); setAlertsOpen(false); }
      // Les lignes du rapprochement qui se déplient se parcourent au clavier (Entrée ou Espace), comme au clic.
      if ((event.key === 'Enter' || event.key === ' ') && event.target.matches && event.target.matches('tr[data-db-recon-cause],tr[data-db-recon-out]')) { event.preventDefault(); event.target.click(); }
    });
    view.addEventListener('change', event => { const select = event.target.closest && event.target.closest('[data-db-status]'); if (select) changeStatus(select); });
    // Dates et recherche des dépenses d'une OPE (DateInput : « input » à la frappe, ISO ou null tant que la saisie est incomplète).
    const onOpeField = event => {
      const t = event.target;
      if (t && t.dataset && t.dataset.dbOpeq !== undefined) setOpeFilter(t.dataset.dbOpeq, { q: t.value }, true);
      else if (t && t.dataset && t.dataset.dbOpedate !== undefined) {
        const [side, key] = t.dataset.dbOpedate.split(/:(.*)/s);
        const iso = DateInput.iso(t);
        if (iso !== null) setOpeFilter(key, { [side]: iso }, true);
      }
    };
    view.addEventListener('input', onOpeField);
    view.addEventListener('change', onOpeField);
    setupCombo('db-filter-programme'); setupCombo('db-filter-statut');
    const search = $('db-filter-search');
    if (search) search.addEventListener('input', () => { state.search = search.value; render(); persist(); });
    const toggle = $('db-toggle-charts');
    if (toggle) toggle.addEventListener('click', () => { state.charts = !state.charts; render(); persist(); });
    const clear = $('db-clear-filters');
    if (clear) clear.addEventListener('click', resetFilters);
    // La page relit les dépenses à chaque ouverture si la dernière lecture date : l'import des dépenses se fait ailleurs.
    const nav = document.querySelector('.nav-btn[data-view="view-dashboard"]');
    if (nav) nav.addEventListener('click', () => { if (state.expensesState === 'ready' || state.expensesState === 'error') loadExpenses(state.expensesState === 'error'); });
    // Ouverture depuis une autre page (08/12/2026 : « Chargement des dépenses… » sans fin, ni export UB Invest ni pastille de rapprochement tant qu'on ne cliquait pas un filtre) : l'application pré-rend la page
    // cachée pendant les temps morts, où `render()` ne lit rien (page non affichée) ; à l'ouverture elle n'est pas refaite. La page lit donc ses données à l'instant où elle apparaît, quel que soit le chemin
    // (barre, sous-header, nouvel onglet, flèches ‹ ›).
    if (typeof MutationObserver === 'function') new MutationObserver(() => { if (isVisible() && state.expensesState === 'idle') loadExpenses(false); }).observe(view, { attributes: true, attributeFilter: ['class'] });
  }

  global.renderDashboard = render;
  global.loadDashboardUserPreferences = loadDashboardUserPreferences;
  global.DashboardPage = { state, render, loadExpenses, resetState, getDataset, bailleurMode, setBailleurs, negativesMode, setNegatifs, negativesReport, getUbTotals, setUbTotal, todoMarkHtml, importInputs, reloadImportData, openImportOn, getModel: () => model, resetPrefsRow: () => { prefsRowId = null; }, EXPENSES_TABLE, EXPENSES_COLUMNS, savePreferences };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})(window);
