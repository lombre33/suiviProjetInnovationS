/**
 * Page « OPE » : le type de chaque ligne OPE (RH / Projet / Reversement) se devine, se valide en masse et se corrige ligne à ligne.
 *
 * Demande d'Antoine (07/12/2026, point 6.2, maquette interactive validée) : « il faut qu'on tag les OPE RH / projet / reversement, avec une icône à côté de leur nom, et un outil qui m'aide à
 * remplir la colonne ; juste me rajouter 2 colonnes date début / fin ». 4e entrée du sous-header du Dashboard (Dashboard | Import UB Invest | Contrôle de gestion | OPE).
 *
 * Trois temps (guide d'interface, docs/ui-guidelines.md) : la ligne de puces dit OÙ est le travail (À typer, RH, Projet, Reversement, Toutes) ; le tableau dit LEQUEL (une ligne = une OPE) ;
 * la dernière colonne dit QUOI FAIRE (« Valider » le type deviné, ou un clic sur le type voulu). Les cas sûrs sont cochés d'avance, « Valider N cochées » les écrit d'un coup,
 * tout s'annule (bouton « Annuler » de la bulle, ou Ctrl+Z). Rien n'est écrit sans validation.
 *
 * Écriture : la colonne `Lignes_OPE.Type_ligne_OPE` (CoreOpes.lineTypeColumn, créée par le widget au premier besoin), une seule écriture groupée par validation. Règles de déduction et
 * dates : js/pages/ope-types-logic.js. Filtre et recherche retenus par utilisateur (Preferences_Widget : Ope_filtre, Ope_recherche).
 */
(function (global) {
  'use strict';

  const VIEW_ID = 'view-ope';
  const ROOT_ID = 'ope-root';
  const COLUMN = 'Type_ligne_OPE';
  const PREFS_TABLE = 'Preferences_Widget';
  const PREFS_ROWID_STORAGE_KEY = 'suiviProjetInnovationS:prefsRowId';
  const EMAIL_TRIGGER_COLUMN = { id: 'Email_utilisateur', type: 'Text', isFormula: false, formula: 'user.Email', recalcWhen: 0 };
  const PREFS_COLUMNS = [{ id: 'Ope_filtre', type: 'Text' }, { id: 'Ope_recherche', type: 'Text' }];
  const FILTERS = ['todo', 'RH', 'Projet', 'Reversement', 'all'];
  const FILTER_LABELS = { todo: 'À typer', RH: 'RH', Projet: 'Projet', Reversement: 'Reversement', all: 'Toutes' };
  const HELP = [['Reversement', '« Reversé à » rempli, ou convention cochée'], ['RH', 'Ingénierie, ou 3 projets et plus. Dépenses ou libellé de personnel : à confirmer'], ['Projet', 'Un seul projet, sans indice de personnel'], ['À choisir', '2 projets, ou des signaux qui se contredisent']];

  const $ = id => document.getElementById(id);
  const esc = value => CoreUtils.escapeHtml(value);
  const text = value => (value == null ? '' : String(value).trim());
  const fold = value => text(value).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const table = name => (global.CoreState && CoreState.getTable(name)) || [];
  const frDate = iso => String(iso || '').split('-').reverse().join('/');
  const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
  const freshState = () => ({
    status: 'idle', error: '', model: null, exportDates: null, depenses: [], filter: '', search: '',
    sel: new Map(), // cases cochées ou décochées à la main : id → booléen (sans entrée : coché quand le type deviné est sûr)
    open: 0, help: false, toast: '', canUndo: false, hist: [], busy: false
  });
  let state = freshState();
  let toastTimer = null;

  // --- Modèle ------------------------------------------------------------------------------------------------------
  function recompute() {
    const L = global.OpeTypesLogic;
    state.model = L.compute({ lignes: table('Lignes_OPE'), projets: table('Projets'), structures: table('Structures'), depenses: state.depenses, exportDates: state.exportDates });
    if (!state.filter) state.filter = state.model.counts.todo ? 'todo' : 'all';
  }
  const rowOf = id => (state.model ? state.model.rows.find(row => row.id === Number(id)) : null) || null;
  const proposed = row => (!row.type && row.guess ? row.guess : '');
  const isChecked = row => !!proposed(row) && (state.sel.has(row.id) ? state.sel.get(row.id) : row.sure);
  const matches = (row, q) => !q || fold([row.code, row.where].concat(row.projects.map(p => p.name)).join(' ')).includes(q);
  const visibleRows = () => {
    if (!state.model) return [];
    const q = fold(state.search);
    return state.model.rows.filter(row => (state.filter === 'all' ? true : state.filter === 'todo' ? !row.type : row.type === state.filter) && matches(row, q));
  };
  // La date d'une colonne : la date, puis (en dessous, en gris) d'où elle vient quand ce n'est pas la règle.
  function startCell(row) {
    const { iso, from } = row.start;
    const opening = `Ouverture de l'OPE dans UB Invest : ${frDate(row.created)}`;
    const created = row.created && row.created !== iso ? `<small title="${esc(opening)}"><span>Ouverture OPE</span> <span>${esc(frDate(row.created).slice(0, 6) + frDate(row.created).slice(8))}</span></small>` : '';
    if (!iso) return row.created ? `<span class="opg-dim" title="${esc(opening)}">${esc(frDate(row.created))}</span><small><span>Ouverture OPE</span></small>` : '<span class="opg-dim">—</span>';
    const main = `<span title="${esc(from === 'instance' ? 'Date de l\'instance qui a validé le projet' : 'Début saisi du projet (aucune date d\'instance)')}">${esc(frDate(iso))}</span>`;
    return main + (from === 'projet' ? '<small>début projet</small>' : created);
  }
  function endCell(row) {
    const { iso, from } = row.end;
    if (!iso) return '<span class="opg-dim">—</span>';
    return from === 'grist'
      ? `<span title="Fin de l'OPE, écrite sur la ligne OPE par l'import UB Invest">${esc(frDate(iso))}</span>`
      : `<span class="opg-dim" title="Fin de l'OPE lue dans le dernier export UB Invest, pas encore écrite sur la ligne OPE">${esc(frDate(iso))}</span><small>UB Invest</small>`;
  }

  // --- Dessin ------------------------------------------------------------------------------------------------------
  const SEG_ICON = type => (global.OpeType ? global.OpeType.icon(type) : '');
  function bandHtml() {
    const counts = state.model ? state.model.counts : { all: 0, todo: 0, RH: 0, Projet: 0, Reversement: 0 };
    const chips = FILTERS.map(key => {
      const on = state.filter === key, warn = key === 'todo' && counts.todo > 0 && !on;
      return `<button type="button" class="opg-chip${on ? ' is-on' : ''}${warn ? ' is-warn' : ''}" data-opg-filter="${key}" aria-pressed="${on}">${FILTERS.indexOf(key) > 0 && key !== 'all' ? SEG_ICON(key) : ''}${esc(FILTER_LABELS[key])} <b>${counts[key]}</b></button>`;
    }).join('');
    const bulk = bulkHtml();
    const help = `<span class="opg-helpwrap"><button type="button" class="opg-q" data-opg-help aria-label="Comment les types sont devinés" aria-expanded="${state.help}">?</button>${state.help ? `<div class="opg-pop" role="note">${HELP.map(([k, v]) => `<div><b>${esc(k)}</b>${esc(v)}</div>`).join('')}</div>` : ''}</span>`;
    return `<div class="project-filters opg-band" role="search" aria-label="Filtres des OPE"><label class="filter-search"><span class="visually-hidden">Recherche</span><input id="opg-search" type="search" placeholder="N° OPE, projet…" autocomplete="off" value="${esc(state.search)}"></label>${chips}<span class="opg-sp"></span>${help}${bulk}</div>`;
  }
  // « Valider N cochées » ne touche que ce qui est à l'écran : une ligne cochée mais cachée par le filtre ou la recherche n'est jamais écrite à l'insu de l'utilisateur.
  function bulkHtml() {
    const n = proposalIds().length;
    return `<button type="button" class="opg-bulk" data-opg-bulk${n ? '' : ' disabled'} title="${n ? `Écrit seulement le type de ${plural(n, 'ligne cochée', 'lignes cochées')}. Rien n'est écrit dans l'import ni dans les projets ; l'import lira ensuite ce type.` : 'Aucune OPE cochée à l\'écran : cochez-en une dont le type est deviné'}">${n ? `Valider ${plural(n, 'cochée', 'cochées')}` : 'Valider les cochées'}</button>`;
  }
  function proposalIds() {
    return visibleRows().filter(row => isChecked(row)).map(row => row.id);
  }
  function segHtml(row) {
    const want = proposed(row);
    return `<span class="opg-seg" role="group" aria-label="Type de ${esc(row.code || 'la ligne')}">${['RH', 'Projet', 'Reversement'].map(type => {
      const on = row.type === type, prop = want === type;
      return `<button type="button" class="opg-sg${on ? ' is-on' : (prop ? ' is-prop' : '')}" data-opg-type="${row.id}|${type}" aria-pressed="${on}"${prop ? ' title="Type deviné : « Valider » l\'écrit"' : ''}>${SEG_ICON(type)}${type}</button>`;
    }).join('')}</span>`;
  }
  function rowHtml(row) {
    const want = proposed(row), open = state.open === row.id, n = row.projects.length;
    const icon = row.type ? SEG_ICON(row.type) : '<span class="ope-ty opg-unt" role="img" aria-label="OPE sans type" title="Type à choisir"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18 M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3 M12 17h.01"></path></svg></span>';
    const code = `<span class="opg-code">${icon}<button type="button" class="opg-lk" data-opg-ope-open="${row.id}" title="${esc(`Ouvrir la ligne OPE${row.where ? ` · installée chez ${row.where}` : ''}`)}">${esc(row.code || 'N° à venir')}</button></span>`;
    let projects;
    // Le nombre dit des PROJETS (un projet et ses prolongations ou réattributions n'en font qu'un, comme dans « Pourquoi ») ; un projet à plusieurs lignes montre son nom.
    const lead = (row.projects.find(item => !item.derived) || row.projects[0] || {}).name;
    const label = row.families > 1 ? plural(row.families, 'projet', 'projets') : lead;
    if (!n) projects = '<span class="opg-dim">Aucun projet</span>';
    else if (n === 1) projects = `<button type="button" class="opg-lk opg-nm" data-opg-project="${row.projects[0].id}" title="${esc(row.projects[0].name)}">${esc(row.projects[0].name)}</button>`;
    else projects = `<button type="button" class="opg-lk" data-opg-toggle="${row.id}" aria-expanded="${open}">${esc(label)}<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${open ? ' style="transform:rotate(180deg)"' : ''}><path d="M6 9l6 6 6-6"></path></svg></button>`;
    const why = row.why ? `<span class="opg-why">${row.unsure ? '<i class="opg-dot" aria-hidden="true"></i>' : ''}${esc(row.why)}</span>` : '';
    const detail = open && n > 1 ? `<div class="opg-det">${row.projects.map(p => `<div><button type="button" class="opg-lk" data-opg-project="${p.id}">${esc(p.name)}</button><span class="opg-dim">${esc(p.kind)}</span></div>`).join('')}</div>` : '';
    return `<div class="opg-rw" data-opg-row="${row.id}"><div class="opg-rg">`
      + `<input type="checkbox" data-opg-check="${row.id}"${isChecked(row) ? ' checked' : ''}${want ? '' : ' disabled'} aria-label="Cocher ${esc(row.code || 'la ligne')}">`
      + `${code}<span class="opg-pj">${projects}</span><span class="opg-dt">${startCell(row)}</span><span class="opg-dt">${endCell(row)}</span>${segHtml(row)}${why || '<span></span>'}`
      + `<span>${want ? `<button type="button" class="opg-ok" data-opg-ok="${row.id}">Valider</button>` : ''}</span></div>${detail}</div>`;
  }
  function tableHtml() {
    const rows = visibleRows();
    const sure = visibleRows().filter(row => proposed(row) && row.sure);
    const all = sure.length > 0 && sure.every(row => isChecked(row));
    const head = `<div class="opg-rg opg-hd"><input type="checkbox" data-opg-head${all ? ' checked' : ''}${sure.length ? '' : ' disabled'} aria-label="Cocher les types sûrs"><span>N° OPE</span><span>Projets</span><span>Début<br>(instance)</span><span>Fin<br>OPE</span><span>Type</span><span>Pourquoi</span><span></span></div>`;
    const body = rows.length ? rows.map(rowHtml).join('') : `<div class="opg-empty">${state.model && state.model.rows.length ? 'Aucune OPE ne correspond à ce filtre.' : 'Aucune ligne OPE dans ce document.'}</div>`;
    return `<div class="opg-card">${head}${body}</div>`;
  }
  function toastHtml() {
    return state.toast ? `<div class="opg-toast" role="status"><span>${esc(state.toast)}</span>${state.canUndo ? '<button type="button" data-opg-undo>Annuler</button>' : ''}</div>` : '';
  }
  // La frappe dans la recherche ne redessine que le tableau : le champ garde son focus et son curseur.
  function renderTable() {
    const card = document.querySelector(`#${ROOT_ID} .opg-card`);
    if (!card) { render(); return; }
    card.outerHTML = tableHtml();
    const button = document.querySelector(`#${ROOT_ID} [data-opg-bulk]`);
    if (button) button.outerHTML = bulkHtml(); // le compteur suit ce qui reste à l'écran
  }
  function render() {
    const root = $(ROOT_ID);
    if (!root) return;
    if (state.status === 'loading' && !state.model) { root.innerHTML = '<p class="opg-state" role="status">Lecture des lignes OPE…</p>'; return; }
    if (state.status === 'error') { root.innerHTML = `<p class="opg-state" role="alert">Lecture impossible : ${esc(state.error)}</p>`; return; }
    root.innerHTML = bandHtml() + tableHtml() + toastHtml();
  }

  // --- Écriture ----------------------------------------------------------------------------------------------------
  function api() {
    if (!global.CoreGrist || !CoreGrist.gristInstance) throw new Error('Grist n\'est pas prêt.');
    return CoreGrist.gristInstance;
  }
  // items : [{ id, to }] ; une seule écriture groupée. La colonne est créée au premier besoin (comme dans la fiche de la ligne OPE).
  async function write(items) {
    await CoreGrist.ensureColumns('Lignes_OPE', [CoreOpes.lineTypeColumn()]);
    // { undo: false } : la validation a sa propre annulation (bulle « Annuler », Ctrl+Z sur cette page) ; elle ne passe pas par la pile commune (js/core/undo.js).
    await api().docApi.applyUserActions([['BulkUpdateRecord', 'Lignes_OPE', items.map(item => item.id), { [COLUMN]: items.map(item => item.to) }]], { undo: false });
    const next = new Map(items.map(item => [Number(item.id), item.to]));
    CoreState.setTable('Lignes_OPE', table('Lignes_OPE').map(row => (next.has(Number(row.id)) ? { ...row, [COLUMN]: next.get(Number(row.id)) } : row)));
    recompute();
  }
  function say(message, canUndo) {
    state.toast = message; state.canUndo = !!canUndo;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { state.toast = ''; state.canUndo = false; render(); }, 6000);
  }
  // changes : [{ id, to }] ; garde de quoi annuler (le type d'avant de chaque ligne).
  async function apply(changes, message) {
    const todo = changes.filter(item => { const row = rowOf(item.id); return row && row.type !== item.to; });
    if (!todo.length || state.busy) return;
    const before = todo.map(item => ({ id: item.id, to: rowOf(item.id).type }));
    state.busy = true;
    try {
      await write(todo);
      todo.forEach(item => state.sel.delete(item.id));
      state.hist.push(before);
      say(message, true);
    } catch (err) {
      say(`Écriture impossible : ${CoreUtils.failureReason ? CoreUtils.failureReason(err, { what: 'le type des lignes OPE' }) : (err && err.message) || err}`, false);
    }
    state.busy = false;
    render();
  }
  async function undo() {
    const last = state.hist.pop();
    if (!last || state.busy) return;
    state.busy = true;
    try { await write(last); say('Annulé', false); }
    catch (err) { state.hist.push(last); say(`Annulation impossible : ${(err && err.message) || err}`, false); }
    state.busy = false;
    render();
  }

  // --- Préférences par utilisateur (Preferences_Widget : Ope_filtre, Ope_recherche) ---------------------------------
  let prefsRowId = null;
  const cachedPrefsRowId = () => { try { const raw = localStorage.getItem(PREFS_ROWID_STORAGE_KEY); return raw ? Number(raw) : null; } catch (err) { return null; } };
  async function loadPreferences() {
    if (!global.CoreGrist || !CoreGrist.gristInstance) return;
    try {
      await CoreGrist.ensureTable(PREFS_TABLE, [EMAIL_TRIGGER_COLUMN, ...PREFS_COLUMNS]);
      await CoreGrist.ensureColumns(PREFS_TABLE, PREFS_COLUMNS);
      const rows = await CoreGrist.getTable(PREFS_TABLE, { shared: true });
      const cachedId = cachedPrefsRowId();
      const row = cachedId != null ? rows.find(item => item.id === cachedId) : null;
      if (!row) {
        // Première utilisation dans ce navigateur : nouvelle ligne, partagée avec les autres pages.
        const result = await CoreGrist.gristInstance.docApi.applyUserActions([['AddRecord', PREFS_TABLE, null, {}]]);
        CoreGrist.invalidateTable(PREFS_TABLE);
        prefsRowId = CoreUtils.extractAddedRecordId(result);
        try { localStorage.setItem(PREFS_ROWID_STORAGE_KEY, String(prefsRowId)); } catch (err) { /* stockage bloqué : pas de persistance entre sessions */ }
        return;
      }
      prefsRowId = row.id;
      if (FILTERS.includes(text(row.Ope_filtre))) state.filter = text(row.Ope_filtre);
      state.search = text(row.Ope_recherche);
    } catch (err) { console.warn('Chargement des préférences OPE a échoué :', err.message); }
  }
  async function savePreferences() {
    saveSoon.cancel();
    if (!prefsRowId || !global.CoreGrist || !CoreGrist.gristInstance) return;
    try { await CoreGrist.gristInstance.docApi.applyUserActions([['UpdateRecord', PREFS_TABLE, prefsRowId, { Ope_filtre: state.filter, Ope_recherche: state.search }]]); }
    catch (err) { console.warn('Enregistrement des préférences OPE a échoué :', err.message); }
  }
  const saveSoon = CoreUtils.debounce(() => savePreferences(), 600);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveSoon.flush(); });

  // --- Données et ouverture ----------------------------------------------------------------------------------------
  // Les dates « Début / Fin » de l'export UB Invest (complément : ouverture et fin de l'OPE quand la ligne ne les porte pas encore) : lecture seule, au mieux.
  async function loadExportDates() {
    state.exportDates = null;
    try {
      ['Import_Financements', 'Import_Lots'].forEach(name => CoreGrist.invalidateTable && CoreGrist.invalidateTable(name));
      const rows = (await CoreGrist.getTable('Import_Financements').catch(() => [])) || [];
      if (!rows.length) return;
      const lots = (await CoreGrist.getTable('Import_Lots').catch(() => [])) || [];
      state.exportDates = DashboardLogic.opeDatesSplit(DashboardLogic.exportLines(rows, lots));
    } catch (err) { state.exportDates = null; }
  }
  // Les dépenses détaillées (Depenses_OPE, import BO) : seulement pour repérer les OPE de personnel (M30). Lecture seule, au mieux : illisible ou vide = pas d'indice.
  async function loadDepenses() {
    state.depenses = [];
    try { state.depenses = (await CoreGrist.getTable('Depenses_OPE').catch(() => [])) || []; } catch (err) { state.depenses = []; }
  }
  async function load() {
    state.status = 'loading'; render();
    try {
      await loadPreferences();
      await loadExportDates();
      await loadDepenses();
      recompute();
      state.status = 'ready';
    } catch (err) { state.status = 'error'; state.error = err.message || String(err); }
    render();
  }
  async function open() {
    wire();
    if (global.SuiviApp && typeof global.SuiviApp.showView === 'function') global.SuiviApp.showView(VIEW_ID);
    else { document.querySelectorAll('.view').forEach(view => view.classList.add('hidden')); $(VIEW_ID)?.classList.remove('hidden'); }
    document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.toggle('active', btn.id === 'btn-dashboard')); // l'OPE fait partie de la famille Dashboard (sous-header)
    await load();
  }
  function resetState() { clearTimeout(toastTimer); state = freshState(); prefsRowId = null; }

  // --- Événements --------------------------------------------------------------------------------------------------
  function onClick(event) {
    const hit = selector => (event.target.closest ? event.target.closest(selector) : null);
    if (state.help && !hit('.opg-helpwrap')) { state.help = false; render(); }
    let target;
    if ((target = hit('[data-opg-filter]'))) { state.filter = target.getAttribute('data-opg-filter'); saveSoon(); render(); }
    else if (hit('[data-opg-help]')) { state.help = !state.help; render(); }
    else if (hit('[data-opg-bulk]')) {
      const ids = proposalIds();
      apply(ids.map(id => ({ id, to: rowOf(id).guess })), `${plural(ids.length, 'OPE typée', 'OPE typées')}`);
    }
    else if ((target = hit('[data-opg-ok]'))) { const row = rowOf(target.getAttribute('data-opg-ok')); if (row) apply([{ id: row.id, to: row.guess }], `${row.code || 'OPE'} typée ${row.guess}`); }
    else if ((target = hit('[data-opg-type]'))) { const [id, type] = target.getAttribute('data-opg-type').split('|'), row = rowOf(id); if (row) apply([{ id: row.id, to: type }], `${row.code || 'OPE'} typée ${type}`); }
    else if ((target = hit('[data-opg-toggle]'))) { const id = Number(target.getAttribute('data-opg-toggle')); state.open = state.open === id ? 0 : id; render(); }
    else if (hit('[data-opg-undo]')) undo();
    else if ((target = hit('[data-opg-ope-open]'))) { if (typeof global.openEditOpeModal === 'function') global.openEditOpeModal(Number(target.getAttribute('data-opg-ope-open')), () => { recompute(); render(); }); }
    else if ((target = hit('[data-opg-project]'))) {
      const project = table('Projets').find(item => String(item.id) === target.getAttribute('data-opg-project'));
      if (project && global.ProjectModal && ProjectModal.open) ProjectModal.open(project, { tab: 'budget' });
    }
  }
  function onChange(event) {
    const box = event.target;
    if (box.hasAttribute && box.hasAttribute('data-opg-check')) { state.sel.set(Number(box.getAttribute('data-opg-check')), box.checked); render(); }
    else if (box.hasAttribute && box.hasAttribute('data-opg-head')) {
      visibleRows().filter(row => proposed(row) && row.sure).forEach(row => state.sel.set(row.id, box.checked));
      render();
    }
  }
  let wired = null;
  function wire() {
    const root = $(ROOT_ID);
    if (!root || wired === root) return;
    wired = root;
    root.addEventListener('click', onClick);
    root.addEventListener('change', onChange);
    root.addEventListener('input', event => { if (event.target && event.target.id === 'opg-search') { state.search = event.target.value; saveSoon(); renderTable(); } });
    root.addEventListener('keydown', event => { if (event.key === 'Escape' && state.help) { state.help = false; render(); } });
  }
  // Ctrl+Z / Cmd+Z annule la dernière validation (hors champ de saisie) tant que la page est affichée.
  document.addEventListener('keydown', event => {
    const view = $(VIEW_ID);
    if (!view || view.classList.contains('hidden') || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || String(event.key).toLowerCase() !== 'z') return;
    const el = document.activeElement;
    if (el && (el.tagName === 'INPUT' && el.type !== 'checkbox' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return;
    if (document.querySelector('.cp-modal:not(.cp-hidden)')) return;
    if (state.hist.length) { event.preventDefault(); undo(); }
  });
  // Un projet ou une ligne OPE enregistré ailleurs : les tables sont relues par l'application, la page se recalcule si elle est à l'écran.
  global.addEventListener('project-created', () => {
    setTimeout(() => { const view = $(VIEW_ID); if (view && !view.classList.contains('hidden') && state.status === 'ready') { recompute(); render(); } }, 900);
  });

  global.OpePage = { open, load, render, state: () => state, resetState, undo };
})(window);
