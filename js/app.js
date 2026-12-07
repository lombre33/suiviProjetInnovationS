/**
 * Main Application Module
 * Depends on: CoreUtils, CoreState, CoreGrist
 */
// Jalons du panneau « Diagnostic de chargement » (js/core/perf-trace.js) ; sans effet si ce module est absent.
const mark = name => window.PerfTrace?.mark(name);
mark('app.js exécuté (tous les scripts du widget sont chargés)');
function checkDependencies() { const deps = ['CoreUtils', 'CoreState', 'CoreGrist']; const missing = deps.filter(dep => !window[dep]); if (missing.length) { console.error('Missing core dependencies:', missing); return false; } return true; }
// Les scripts sont déjà chargés (fin de <body>) : test immédiat, la minuterie ne sert que si ce n'était pas le cas.
function waitForDependencies(timeout = 5000) { if (checkDependencies()) return Promise.resolve(true); return new Promise(resolve => { const start = Date.now(); const timer = setInterval(() => { if (checkDependencies()) { clearInterval(timer); resolve(true); } else if (Date.now() - start > timeout) { clearInterval(timer); resolve(false); } }, 100); }); }

// --- Rendu des pages ------------------------------------------------------------------------
// Seule la page affichée est rendue tout de suite ; les autres sont marquées « à refaire » et
// rendues à leur ouverture (showView / apparition de la vue), ou dès que le navigateur est
// inactif — avant, les cinq pages étaient reconstruites à chaque démarrage et à chaque
// enregistrement de projet, alors qu'une seule est visible.
const VIEW_RENDERERS = {
  'view-dashboard': () => window.renderDashboard?.(),
  'view-projects': () => renderProjectsKanban(CoreState.getTable('Projets') || []),
  'view-administratif': () => window.renderAdministratif?.(),
  'view-installation-fonds': () => window.renderInstallation?.(),
  'view-todo': () => window.renderTodo?.(),
  'view-instances': () => window.renderInstances?.(),
  'view-annuaire': () => window.renderAnnuaire?.()
};
const staleViews = new Set();
let idleRenderHandle = null;
// Tant que les tables autres que celles du Kanban sont en cours de lecture (démarrage en deux temps, voir initializeApp), aucune autre
// page ne se construit : elle resterait vide ; elle est « à refaire » et rendue dès que tout est lu.
let dataComplete = true;
function renderView(viewId) {
  if (!dataComplete && viewId !== 'view-projects') { staleViews.add(viewId); return; }
  staleViews.delete(viewId); VIEW_RENDERERS[viewId]?.();
}
function ensureViewRendered(viewId) { if (staleViews.has(viewId)) renderView(viewId); }
function visibleViewId() { const el = document.querySelector('.view:not(.hidden)'); return el ? el.id : null; }
// `idle: false` : pas de pré-rendu pendant les temps morts, les pages « à refaire » le sont à leur ouverture.
// `skipRendered: true` : la page affichée vient d'être rendue avec ces mêmes données (démarrage en deux temps), inutile de la refaire.
function renderAllViews({ idle = true, skipRendered = false } = {}) {
  const current = visibleViewId();
  Object.keys(VIEW_RENDERERS).forEach(viewId => {
    if (viewId === current || (!current && viewId === 'view-projects')) { if (!skipRendered) renderView(viewId); } else staleViews.add(viewId);
  });
  if (idle) scheduleIdleRenders();
}
// Pré-rend les pages restées « à refaire » pendant les temps morts, une par une, pour que le
// premier changement de page soit instantané sans bloquer le démarrage ni la saisie.
function scheduleIdleRenders() {
  if (idleRenderHandle != null || !staleViews.size) return;
  const run = () => {
    idleRenderHandle = null;
    const next = staleViews.values().next().value;
    if (next !== undefined) renderView(next);
    scheduleIdleRenders();
  };
  idleRenderHandle = typeof requestIdleCallback === 'function' ? requestIdleCallback(run, { timeout: 4000 }) : setTimeout(run, 200);
}
let viewObserver = null;
function cancelIdleRenders() {
  if (idleRenderHandle == null) return;
  if (typeof cancelIdleCallback === 'function') cancelIdleCallback(idleRenderHandle); else clearTimeout(idleRenderHandle);
  idleRenderHandle = null;
}
function observeViewVisibility() {
  if (viewObserver || typeof MutationObserver !== 'function') return;
  viewObserver = new MutationObserver(records => records.forEach(record => {
    const el = record.target;
    if (el.id && !el.classList.contains('hidden')) { ensureViewRendered(el.id); rememberView(el.id); } // aussi les retours « hors showView » (fermeture de la Rédaction)
  }));
  document.querySelectorAll('.view').forEach(view => viewObserver.observe(view, { attributes: true, attributeFilter: ['class'] }));
}
// Indicateur « Chargement des données… » d'index.html : masqué dès que la première page est prête, ou en cas d'échec.
function hideLoadingIndicator() { const el = document.getElementById('app-loading'); if (el) el.hidden = true; }
function showLoadingIndicator(text) { const el = document.getElementById('app-loading'); if (el) { if (text) el.textContent = text; el.hidden = false; } }

// --- Démarrage en deux temps -------------------------------------------------------------------------------------
// Le Kanban s'affiche dès que SES tables sont lues, sans attendre les autres tables ni le schéma. SES tables = toutes celles qu'il résout en libellés :
// Projets, Annuaire (porteur, accompagnateur), Programmes (badge et filtre Programme), Suivi_Instance (filtre Instance et CTO épinglés). Ce Kanban
// n'est PAS reconstruit une fois tout lu (renderAllViews({ skipRendered }) : la page affichée « vient d'être rendue avec ces mêmes données ») :
// une table qui lui manquerait ici resterait absente de ses cartes jusqu'au prochain filtre ou enregistrement — les badges auraient affiché
// « Programme (id 1) non lisible » au lieu du nom (26/11/2026). Toute table que page-projets.js lit doit donc figurer dans cette liste
// (tests/suite-performance.js le vérifie en espionnant les lectures du Kanban).
// Le temps que le reste arrive, tout ce qui ouvrirait une autre page ou une fiche (barre de navigation, cartes, « Nouveau projet »)
// est mis de côté — ces écrans ont besoin de tables encore absentes — puis rejoué dès que tout est lu. Filtres et repli des
// colonnes restent utilisables.
const EARLY_TABLES = ['Projets', 'Annuaire', 'Programmes', 'Suivi_Instance'];
const LOCKED_CLICK_SELECTOR = '.nav-btn, [data-subnav], .hist-btn, #btn-new-project, .project-card, [data-open-project]'; // [data-subnav] : sous-header du Dashboard (import, contrôle de gestion) ; .hist-btn : flèches précédent / suivant (elles rouvrent ces pages)
let pendingClick = null;
function loadingGuard(event) {
  if (dataComplete) return;
  const target = event.target && event.target.closest ? event.target.closest(LOCKED_CLICK_SELECTOR) : null;
  if (!target) return;
  event.stopPropagation(); event.preventDefault();
  pendingClick = target;
  showLoadingIndicator('Chargement en cours : votre clic sera pris en compte dans un instant…');
}
function lockUntilDataComplete() {
  dataComplete = false; pendingClick = null;
  document.addEventListener('click', loadingGuard, true);
  showLoadingIndicator('Chargement des autres tables…');
}
function unlockDataComplete() {
  if (dataComplete) return;
  dataComplete = true;
  document.removeEventListener('click', loadingGuard, true);
  const replay = pendingClick; pendingClick = null;
  if (replay && replay.isConnected) replay.click();
}
function applyTables(tables) { Object.entries(tables).forEach(([name, data]) => CoreState.setTable(name, data)); }

// --- Dernière page ouverte (retrouvée au rechargement) -----------------------------------------
// Chaque changement de page est retenu par utilisateur dans Preferences_Widget.Page_courante (colonne auto-créée), avec une
// copie dans localStorage écrite aussitôt. La copie sert de filet : un rechargement lancé juste après un clic (Ctrl+Maj+R) peut
// couper l'écriture dans Grist ; la copie reste alors « en attente » (pending) et fait foi à la place de Grist, qui n'a rien
// reçu. Au démarrage, la page retenue est affichée tout de suite d'après la copie (pas d'éclair du Kanban pendant la lecture des
// tables), puis confirmée une fois les préférences lues.
// Retenues : les pages de la barre de navigation (une page ajoutée à la barre l'est donc automatiquement). Les écrans passagers
// (fiche projet, Rédaction) ne le sont pas : après un rechargement, on retrouve la page d'où l'on y était entré (Administratif).
const NAV_PREFS_TABLE = 'Preferences_Widget';
const NAV_PREFS_COLUMNS = [{ id: 'Page_courante', type: 'Text', description: 'Dernière page ouverte dans le widget par cet utilisateur : il la retrouve au rechargement. Renseignée automatiquement par le widget.' }];
const PREFS_ROWID_STORAGE_KEY = 'suiviProjetInnovationS:prefsRowId'; // même clé que les pages (page-projets.js…) : la ligne de l'utilisateur
const LAST_VIEW_STORAGE_KEY = 'suiviProjetInnovationS:lastView';
let navPrefsRowId = null;
let rememberedView = null;
function isRestorableView(viewId) {
  return typeof viewId === 'string' && /^view-[\w-]+$/.test(viewId) && !!document.getElementById(viewId) && !!document.querySelector(`.nav-btn[data-view="${viewId}"]`);
}
function readStoredView() {
  try { const raw = JSON.parse(localStorage.getItem(LAST_VIEW_STORAGE_KEY) || 'null'); if (raw && typeof raw.view === 'string') return { view: raw.view, pending: !!raw.pending }; }
  catch (err) { /* valeur illisible : comme s'il n'y en avait pas */ }
  return { view: '', pending: false };
}
function writeStoredView(view, pending) {
  try { localStorage.setItem(LAST_VIEW_STORAGE_KEY, JSON.stringify({ view, pending })); }
  catch (err) { /* navigation privée / stockage bloqué : la page ne sera retenue que dans Grist */ }
}
function setActiveNav(viewId) { document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.toggle('active', btn.dataset.view === viewId)); }
// Affiche la page retenue sans la « retenir » de nouveau : rien à écrire, c'est déjà elle.
function restoreView(viewId) {
  if (!isRestorableView(viewId)) return false;
  rememberedView = viewId;
  if (visibleViewId() !== viewId) showView(viewId);
  setActiveNav(viewId);
  return true;
}
function rememberView(viewId) {
  if (viewId === rememberedView || !isRestorableView(viewId)) return;
  rememberedView = viewId;
  writeStoredView(viewId, true);
  saveViewToGrist(viewId);
}
async function saveViewToGrist(viewId) {
  if (!navPrefsRowId || !CoreGrist.gristInstance) return; // ligne de préférences inconnue : la copie reste « en attente » et fait foi
  try {
    await CoreGrist.gristInstance.docApi.applyUserActions([['UpdateRecord', NAV_PREFS_TABLE, navPrefsRowId, { Page_courante: viewId }]]);
    if (rememberedView === viewId) writeStoredView(viewId, false); // sinon une navigation plus récente a pris le relais
  } catch (err) { console.warn('Enregistrement de la dernière page ouverte a échoué :', err.message); }
}
// Page à afficher d'après Grist (lue dans la lecture partagée des préférences : aucune lecture de plus) et la copie locale.
async function loadNavigationPreference() {
  let saved = '';
  try {
    if (CoreGrist.gristInstance) {
      await CoreGrist.ensureColumns(NAV_PREFS_TABLE, NAV_PREFS_COLUMNS); // aucun appel une fois la colonne connue
      const rows = await CoreGrist.getTable(NAV_PREFS_TABLE, { shared: true });
      let cachedId = null;
      try { cachedId = Number(localStorage.getItem(PREFS_ROWID_STORAGE_KEY)) || null; } catch (err) { /* stockage bloqué */ }
      const row = cachedId ? CoreUtils.findById(rows, cachedId) : null;
      if (row) { navPrefsRowId = row.id; saved = String(row.Page_courante || '').trim(); }
    }
  } catch (err) { console.warn('Chargement de la dernière page ouverte a échoué :', err.message); }
  const stored = readStoredView();
  return (stored.pending ? [stored.view, saved] : [saved, stored.view]).find(isRestorableView) || '';
}
// Pour les tests : repart d'un navigateur qui n'a encore rien retenu.
function resetLastView() {
  rememberedView = null; navPrefsRowId = null;
  try { localStorage.removeItem(LAST_VIEW_STORAGE_KEY); } catch (err) { /* ignore */ }
}

// --- Page ouverte dans un nouvel onglet (clic molette / Ctrl+clic sur la barre) : js/core/new-tab.js -----------------------------
// Le nouvel onglet reprend la demande déposée par l'onglet d'origine. Cette page remplace la dernière page retenue (c'est la plus
// récente) ; Grist n'est écrit qu'une fois la ligne de préférences connue (voir initializeApp).
function openRequestedView(viewId) {
  if (!isRestorableView(viewId)) return false;
  rememberedView = null; // pas « déjà retenue » : rememberView doit la retenir
  if (visibleViewId() !== viewId) showView(viewId);
  setActiveNav(viewId);
  rememberView(viewId);
  return true;
}
let newTabWired = false;
function wireNewTabNav() {
  if (newTabWired || !window.NewTab) return; newTabWired = true;
  const navButton = event => (event.target && event.target.closest ? event.target.closest('.nav-btn[data-view]') : null);
  const open = (event, button) => { event.preventDefault(); event.stopImmediatePropagation(); Promise.resolve(window.NewTab.openView(button.dataset.view)).catch(err => console.warn('Ouverture dans un nouvel onglet :', err && err.message)); };
  // Écouteurs de capture sur le document : ils passent avant ceux de la barre (page Instances, Dashboard…) et avant le verrou de
  // chargement, donc un clic « nouvel onglet » ne change jamais la page de l'onglet courant.
  document.addEventListener('mousedown', event => { if (event.button === 1 && navButton(event)) event.preventDefault(); }, true); // pas de défilement automatique
  document.addEventListener('auxclick', event => { const button = navButton(event); if (button && event.button === 1) open(event, button); }, true);
  document.addEventListener('click', event => { const button = navButton(event); if (button && (event.ctrlKey || event.metaKey || event.shiftKey)) open(event, button); }, true);
  // Adresse de la page Grist cherchée au premier survol de la barre (jamais au démarrage : aucune lecture de plus), pour que le
  // clic ouvre l'onglet sans attendre — le navigateur n'accepte d'ouvrir un onglet que peu de temps après le geste.
  const bar = document.querySelector('.nav');
  if (bar) bar.addEventListener('pointerenter', () => { Promise.resolve(window.NewTab.prepare()).catch(() => { /* préparation facultative : au clic, l'adresse est cherchée de nouveau et un échec est alors dit à la personne */ }); }, { once: true });
  document.querySelectorAll('.nav-btn[data-view]').forEach(button => { if (!button.title) button.title = 'Clic molette ou Ctrl+clic : ouvrir dans un nouvel onglet'; });
}

async function initializeApp() {
  try {
    mark('initialisation démarrée (DOM prêt)');
    window.CoreAccess?.mountUi(); // pastilles ⚠ du diagnostic d'accès : cachées tant que tout va bien (aucune ligne ajoutée)
    wireNewTabNav();
    window.SubNav?.wire(); // sous-header du Dashboard (import UB Invest, contrôle de gestion)
    window.NavHistory?.wire(); // flèches précédent / suivant de l'en-tête
    // Onglet ouvert par un clic molette / Ctrl+clic : la page demandée remplace la dernière page retenue.
    const requestedView = window.NewTab ? window.NewTab.takeRequest() : '';
    const openedFromRequest = !!requestedView && openRequestedView(requestedView);
    if (!openedFromRequest) restoreView(readStoredView().view); // la page retenue s'affiche tout de suite (copie locale), avant la lecture des tables
    if (!await waitForDependencies()) throw new Error('Core dependencies not loaded');
    const grist = await CoreGrist.ready(); if (!grist) throw new Error('Grist API not available');
    mark('grist.ready terminé');
    // Une seule vague de requêtes, lancées ensemble : préférences, tables (celles du Kanban d'abord) puis schéma (descriptions des
    // colonnes + colonnes existantes). La table de préférences est lue une seule fois pour toutes les pages.
    CoreGrist.openSharedWindow();
    const prefsPrefetch = CoreGrist.getTable('Preferences_Widget', { shared: true }).catch(() => null); // absente au 1er lancement : les chargeurs la créent
    const stage = CoreGrist.loadAllTablesStaged(EARLY_TABLES);
    const schemaRead = CoreGrist.loadColumnDescriptions();
    // Temps 1 : de quoi afficher le Kanban (EARLY_TABLES, préférences de l'utilisateur).
    const [early] = await Promise.all([stage.critical, prefsPrefetch]);
    mark('Tables du Kanban et préférences lues');
    applyTables(early);
    if (window.loadKanbanUserPreferences) await window.loadKanbanUserPreferences();
    const preferredView = await loadNavigationPreference(); // Grist (ou la copie « en attente ») a le dernier mot
    if (openedFromRequest) saveViewToGrist(requestedView); // la ligne de préférences est connue maintenant : Grist retient aussi cette page
    else restoreView(preferredView);
    const showedEarly = !visibleViewId() || visibleViewId() === 'view-projects';
    if (showedEarly) {
      lockUntilDataComplete();
      renderView('view-projects'); setupEventListeners();
      mark('Kanban affiché (le reste des tables est encore en cours de lecture)');
    }
    // Temps 2 : le reste des tables et le schéma.
    let [tables] = await Promise.all([stage.all, schemaRead]);
    mark('toutes les tables et le schéma lus');
    // Colonnes neuves de la page Administratif : créées si besoin (1er lancement seulement), puis les tables sont relues
    // pour que les données les contiennent.
    const createdColumns = window.ensureAdministratifColumns ? await window.ensureAdministratifColumns().catch(err => { console.warn('Colonnes Administratif :', err.message); return false; }) : false;
    // Les descriptions (bulles d'aide) sont relues aussi : les colonnes neuves portent la leur.
    if (createdColumns) [tables] = await Promise.all([CoreGrist.loadAllTables(), CoreGrist.loadColumnDescriptions()]);
    mark('colonnes Administratif vérifiées');
    applyTables(tables);
    if (window.loadAdministratifUserPreferences) await window.loadAdministratifUserPreferences();
    if (window.loadInstallationUserPreferences) await window.loadInstallationUserPreferences();
    if (window.loadTodoUserPreferences) await window.loadTodoUserPreferences();
    if (window.loadInstancesUserPreferences) await window.loadInstancesUserPreferences();
    if (window.loadAnnuaireUserPreferences) await window.loadAnnuaireUserPreferences();
    if (window.loadDashboardUserPreferences) await window.loadDashboardUserPreferences();
    mark('préférences des pages chargées');
    CoreGrist.closeSharedWindow();
    {
      // Le Kanban déjà affiché est refait seulement si ses données ont été relues (colonnes créées) ; les autres pages le sont à l'ouverture.
      renderAllViews({ skipRendered: showedEarly && !createdColumns });
      if (!showedEarly) setupEventListeners();
      observeViewVisibility();
    }
    window.NavHistory?.rebase(); // la page retenue du dernier passage est le point de départ de l'historique
    unlockDataComplete(); hideLoadingIndicator();
    mark('première page affichée'); window.PerfTrace?.logToConsole();
    window.CoreAccess?.flush(); // tables lues : les colonnes attendues, les références et les refus s'affichent (pastilles, infobulles)
    // La page Instances ne charge ses données qu'à l'ouverture depuis la barre : retrouvée au rechargement, elle doit les charger elle-même.
    if (visibleViewId() === 'view-instances') Promise.resolve(window.InstancesPage?.open?.()).catch(() => {});
  } catch (error) {
    console.error('Initialization error:', error);
    if (window.CoreAccess) window.CoreAccess.toast(error, { lead: 'Échec de l\'initialisation', what: 'Démarrage du widget' }); else showError(`Échec de l'initialisation : ${error.message}`);
  }
  finally { CoreGrist.closeSharedWindow?.(); unlockDataComplete(); hideLoadingIndicator(); }
}
function viewProject(projectId) {
  const projects = CoreState.getTable('Projets') || []; const project = projects.find(p => String(p.id) === String(projectId));
  if (!project) { showError('Projet non trouvé'); return; }
  CoreState.setCurrentProject(projectId);
  const holder = project.Porteur_1 && (project.Porteur_1.NOM || project.Porteur_1.nom_et_Prenom || project.Porteur_1.name) || project.Porteur_1 || 'N/A';
  document.getElementById('project-title').textContent = window.CoreProjectType ? CoreProjectType.withType(project.Acronyme || project.Projet || 'Projet', project) : (project.Acronyme || project.Projet || 'Projet');
  document.getElementById('project-status').textContent = project.Statut_Macro || 'N/A';
  document.getElementById('project-owner').textContent = holder;
  document.getElementById('project-description').textContent = project.Description_rapide_projet || 'Aucune description';
  showView('view-project');
}
window.openProject = viewProject;
function showView(viewId) { document.querySelectorAll('.view').forEach(view => view.classList.add('hidden')); document.getElementById(viewId)?.classList.remove('hidden'); ensureViewRendered(viewId); }
function showError(message) { const container = document.getElementById('error-container'), errorText = document.getElementById('error-text'); if (container && errorText) { errorText.textContent = message; container.classList.remove('hidden'); setTimeout(() => container.classList.add('hidden'), 5000); } else console.error(message); }
let eventsWired = false;
async function refreshAfterProjectSaved() {
  try {
    applyTables(await CoreGrist.loadAllTables());
    renderAllViews();
    window.CoreAccess?.flush();
    // Les tables de Grist viennent d'être relues : les pages qui comparent ce que Grist contient (Contrôle de gestion) se recalculent à cet instant, pas après un délai deviné.
    globalThis.dispatchEvent(new Event('tables-refreshed'));
  } catch (error) {
    console.error('Project refresh error:', error);
  }
}
function setupEventListeners() {
  if (eventsWired) return; eventsWired = true;
  document.querySelectorAll('.nav-btn[data-view]').forEach(button => button.addEventListener('click', () => { showView(button.dataset.view); document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.remove('active')); button.classList.add('active'); }));
  document.getElementById('btn-new-project')?.addEventListener('click', () => window.ProjectModal?.open());
  document.getElementById('btn-back')?.addEventListener('click', () => { showView('view-projects'); document.getElementById('btn-projects')?.classList.add('active'); });
  document.getElementById('error-close')?.addEventListener('click', () => document.getElementById('error-container')?.classList.add('hidden'));
  globalThis.addEventListener('project-created', refreshAfterProjectSaved);
}
// Points d'entrée exposés pour les tests (tests/suite-app.js) ; tests/index.html pose
// __SUIVI_SKIP_AUTOINIT__ pour que le chargement de ce fichier ne lance pas l'application.
window.SuiviApp = { isDataComplete: () => dataComplete, EARLY_TABLES, initializeApp, renderAllViews, renderView, ensureViewRendered, showView, staleViews, cancelIdleRenders, VIEW_RENDERERS, refreshAfterProjectSaved, resetLastView };
if (!window.__SUIVI_SKIP_AUTOINIT__) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initializeApp); else initializeApp(); }
