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
    if (el.id && !el.classList.contains('hidden')) { ensureViewRendered(el.id); rememberView(locationOf(el.id)); } // aussi les retours « hors showView » (fermeture de la Rédaction)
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
const LAST_VIEW_STORAGE_KEY = 'suiviProjetInnovationS:lastView';
let navPrefsRowId = null;
let rememberedView = null;
function isRestorableView(viewId) {
  return typeof viewId === 'string' && /^view-[\w-]+$/.test(viewId) && !!document.getElementById(viewId) && !!document.querySelector(`.nav-btn[data-view="${viewId}"]`);
}
// Sous-pages du Dashboard (sous-header : import UB Invest, contrôle de gestion, OPE) : retenues comme les pages de la barre, à la même place
// (Page_courante). Le contrôle porte aussi sa vue (« view-controle-gestion:structure »). Elles ne sont pas des onglets de la barre : au
// rechargement le Dashboard s'affiche d'abord (leurs données ne sont pas lues), la sous-page s'ouvre une fois toutes les tables lues.
const SUB_PAGES = { 'view-import-historique': () => window.ImportHistoriquePage, 'view-controle-gestion': () => window.ControlGestionPage, 'view-ope': () => window.OpePage, 'view-plan-engagement': () => window.PlanEngagementPage, 'view-rh': () => window.RhPage };
const SUB_VIEWS = { 'view-controle-gestion': ['montants', 'structure'] };
const SUB_VIEW_ATTR = { 'view-controle-gestion': 'data-cg-view' }; // l'onglet qui porte cette vue (js/core/new-tab.js la demande par cet attribut)
// « view-xxx » ou « view-controle-gestion:vue » → la forme retenue, ou '' si ce n'est pas une page connue (valeur d'une autre version, illisible…).
function normalizeLocation(raw) {
  if (typeof raw !== 'string') return '';
  const [view, sub = ''] = raw.trim().split(':');
  if (isRestorableView(view) && !sub) return view;
  if (SUB_PAGES[view] && document.getElementById(view)) {
    const views = SUB_VIEWS[view];
    return views && views.includes(sub) ? `${view}:${sub}` : view;
  }
  return '';
}
// Où est la personne : la page affichée, et la vue du contrôle de gestion s'il l'est.
function locationOf(viewId) {
  if (viewId === 'view-controle-gestion') { const page = window.ControlGestionPage; return `${viewId}:${page && page.state && page.state.view === 'structure' ? 'structure' : 'montants'}`; }
  return viewId;
}
let pendingSubPage = null;
let pendingTabs = null; // onglets demandés par un nouvel onglet (js/core/new-tab.js) : choisis une fois la page dessinée
// Un clic sur la barre, le sous-header ou les flèches pendant la lecture est un choix de la personne : la sous-page retenue n'est plus rouverte.
function cancelPendingSubPage(event) {
  if (event.target && event.target.closest && event.target.closest('.nav-btn, [data-subnav], .hist-btn')) { pendingSubPage = null; pendingTabs = null; }
}
// Ouvre la sous-page retenue une fois toutes les tables lues ; si la personne est déjà partie ailleurs entre-temps, on ne la ramène pas.
async function openPendingSubPage() {
  const target = pendingSubPage; pendingSubPage = null;
  document.removeEventListener('click', cancelPendingSubPage, true);
  if (!target || visibleViewId() !== 'view-dashboard') return false;
  const page = SUB_PAGES[target.view] && SUB_PAGES[target.view]();
  if (!page || typeof page.open !== 'function') return false;
  if (target.sub && page.state) page.state.view = target.sub;
  await page.open();
  return true;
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
function restoreView(raw) {
  const location = normalizeLocation(raw);
  if (!location) return false;
  const [view, sub] = location.split(':');
  rememberedView = location;
  const shown = SUB_PAGES[view] ? 'view-dashboard' : view; // une sous-page s'ouvre plus tard : en attendant, son Dashboard
  pendingSubPage = SUB_PAGES[view] ? { view, sub: sub || '' } : null;
  document.removeEventListener('click', cancelPendingSubPage, true);
  if (pendingSubPage) document.addEventListener('click', cancelPendingSubPage, true);
  if (visibleViewId() !== shown) showView(shown);
  setActiveNav(shown);
  return true;
}
function rememberView(raw) {
  const location = normalizeLocation(raw);
  if (!location || location === rememberedView) return;
  if (pendingSubPage && location === 'view-dashboard') return; // le Dashboard n'est là qu'en attendant la sous-page retenue : ce n'est pas un choix de la personne
  rememberedView = location;
  writeStoredView(location, true);
  saveViewToGrist(location);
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
      const cachedId = CoreUtils.getCachedPrefsRowId(); // même ligne que les pages (page-projets.js…)
      const row = cachedId ? CoreUtils.findById(rows, cachedId) : null;
      if (row) { navPrefsRowId = row.id; saved = String(row.Page_courante || '').trim(); }
    }
  } catch (err) { console.warn('Chargement de la dernière page ouverte a échoué :', err.message); }
  const stored = readStoredView();
  return (stored.pending ? [stored.view, saved] : [saved, stored.view]).map(normalizeLocation).find(Boolean) || '';
}
// Pour les tests : repart d'un navigateur qui n'a encore rien retenu.
function resetLastView() {
  rememberedView = null; navPrefsRowId = null;
  try { localStorage.removeItem(LAST_VIEW_STORAGE_KEY); } catch (err) { /* ignore */ }
}

// --- Page ouverte dans un nouvel onglet (clic molette / Ctrl+clic sur TOUTE entrée de navigation) : js/core/new-tab.js -------------
// Le nouvel onglet reprend la demande déposée par l'onglet d'origine : { view, tabs } = la page (ou la sous-page : import, contrôle de
// gestion et sa vue, OPE, Plan d'engagement, RH) et les onglets à y choisir. Cette page remplace la dernière page retenue (c'est la plus
// récente) ; Grist n'est écrit qu'une fois la ligne de préférences connue (voir initializeApp). Rend la page retenue, ou '' si la
// demande ne désigne aucune page connue (elle est alors ignorée).
function openRequestedView(request) {
  const target = typeof request === 'string' ? { view: request, tabs: {} } : (request || {});
  const view = target.view, tabs = Object.assign({}, target.tabs);
  const attr = SUB_VIEW_ATTR[view], sub = attr ? tabs[attr] : '';
  const location = normalizeLocation(sub ? `${view}:${sub}` : view);
  if (!location) return '';
  if (attr) delete tabs[attr]; // la vue du contrôle de gestion est déjà dans l'adresse de la page
  restoreView(location); // affiche la page (le Dashboard en attendant une sous-page) sans rien écrire
  writeStoredView(location, true); // la plus récente : Grist la retient dès que la ligne de préférences est connue
  pendingTabs = Object.keys(tabs).length ? { view, tabs } : null;
  return location;
}
// Une fois toutes les tables lues et la sous-page ouverte : les onglets demandés (UB Invest / BO, Conventions, Annuaire…). Si la personne est
// déjà partie ailleurs entre-temps, on ne la ramène pas.
async function applyPendingTabs() {
  const target = pendingTabs; pendingTabs = null;
  if (!target || !window.NewTab || visibleViewId() !== target.view) return false;
  return (await window.NewTab.applyTabs(target.view, target.tabs)).length > 0;
}
let newTabWired = false;
function wireNewTabNav() {
  if (newTabWired || !window.NewTab) return; newTabWired = true;
  const NT = window.NewTab;
  // Toute entrée de navigation : barre, sous-header Finance, onglets et vues de chaque page (registre : NewTab.controlSelector()).
  const control = event => {
    const element = event.target && event.target.closest ? event.target.closest(NT.controlSelector()) : null;
    const target = element ? NT.targetOf(element) : null;
    return target ? { element, target } : null;
  };
  const open = (event, hit) => { event.preventDefault(); event.stopImmediatePropagation(); Promise.resolve(NT.openTarget(hit.target)).catch(err => console.warn('Ouverture dans un nouvel onglet :', err && err.message)); };
  // Écouteurs de capture sur le document : ils passent avant ceux de la barre (page Instances, Dashboard…) et avant le verrou de
  // chargement, donc un clic « nouvel onglet » ne change jamais la page de l'onglet courant.
  document.addEventListener('mousedown', event => { if (event.button === 1 && control(event)) event.preventDefault(); }, true); // pas de défilement automatique
  document.addEventListener('auxclick', event => { if (event.button !== 1) return; const hit = control(event); if (hit) open(event, hit); }, true);
  document.addEventListener('click', event => { if (!(event.ctrlKey || event.metaKey || event.shiftKey)) return; const hit = control(event); if (hit) open(event, hit); }, true);
  // Les entrées dessinées après coup par les pages disent aussi comment ouvrir un nouvel onglet : l'infobulle est posée au premier survol.
  document.addEventListener('mouseover', event => { const hit = control(event); if (hit) NT.addHint(hit.element); }, true);
  // Adresse de la page Grist cherchée au premier survol d'une entrée (jamais au démarrage : aucune lecture de plus), pour que le
  // clic ouvre l'onglet sans attendre — le navigateur n'accepte d'ouvrir un onglet que peu de temps après le geste.
  let prepared = false;
  document.addEventListener('pointerover', event => { if (prepared || !control(event)) return; prepared = true; Promise.resolve(NT.prepare()).catch(() => { /* préparation facultative : au clic, l'adresse est cherchée de nouveau et un échec est alors dit à la personne */ }); }, true);
  NT.hintAll(document); // les entrées déjà dessinées (barre, sous-header, onglets de index.html)
}

async function initializeApp() {
  try {
    mark('initialisation démarrée (DOM prêt)');
    window.CoreAccess?.mountUi(); // pastilles ⚠ du diagnostic d'accès : cachées tant que tout va bien (aucune ligne ajoutée)
    wireNewTabNav();
    wireUndo(); // Ctrl+Z / Ctrl+Y et boutons ↶ ↷ de l'en-tête (js/core/undo.js)
    window.SubNav?.wire(); // sous-header du Dashboard (import UB Invest, contrôle de gestion)
    window.NavHistory?.wire(); // flèches précédent / suivant de l'en-tête
    // Onglet ouvert par un clic molette / Ctrl+clic : la page demandée remplace la dernière page retenue.
    const request = window.NewTab ? window.NewTab.takeTarget() : null;
    const requestedLocation = request ? openRequestedView(request) : '';
    const openedFromRequest = !!requestedLocation;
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
    if (openedFromRequest) saveViewToGrist(requestedLocation); // la ligne de préférences est connue maintenant : Grist retient aussi cette page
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
    // Sous-page du Dashboard retenue (import UB Invest, contrôle de gestion) : ouverte maintenant que toutes les tables sont lues.
    await openPendingSubPage().catch(err => console.warn('Réouverture de la dernière sous-page :', err && err.message));
    // La page Instances ne charge ses données qu'à l'ouverture depuis la barre : retrouvée au rechargement, elle doit les charger elle-même.
    if (visibleViewId() === 'view-instances') Promise.resolve(window.InstancesPage?.open?.()).catch(() => {});
    // Nouvel onglet ouvert sur un onglet d'une page (UB Invest / BO, Conventions, Annuaire…) : choisi maintenant que la page est dessinée.
    await applyPendingTabs().catch(err => console.warn('Onglets demandés par le nouvel onglet :', err && err.message));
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
  { const name = CoreUtils.projectName(project, 'Projet'); document.getElementById('project-title').textContent = window.CoreProjectType ? CoreProjectType.withType(name, project) : name; }
  document.getElementById('project-status').textContent = project.Statut_Macro || 'N/A';
  document.getElementById('project-owner').textContent = holder;
  document.getElementById('project-description').textContent = project.Description_rapide_projet || 'Aucune description';
  showView('view-project');
}
window.openProject = viewProject;
function showView(viewId) { document.querySelectorAll('.view').forEach(view => view.classList.add('hidden')); document.getElementById(viewId)?.classList.remove('hidden'); ensureViewRendered(viewId); }
function showError(message) { const container = document.getElementById('error-container'), errorText = document.getElementById('error-text'); if (container && errorText) { errorText.textContent = message; container.classList.remove('hidden'); setTimeout(() => container.classList.add('hidden'), 5000); } else console.error(message); }
let eventsWired = false;
async function refreshAfterProjectSaved(event) {
  try {
    applyTables(await CoreGrist.loadAllTables());
    // Une écriture de l'import change aussi l'export validé, le brouillon, les séances et les instances que lit le Dashboard (alertes, Contrôle de gestion) : relus avec les tables, avant le redessin.
    if (event && event.detail && event.detail.source === 'import' && window.DashboardPage?.reloadImportData) await window.DashboardPage.reloadImportData();
    renderAllViews();
    window.CoreAccess?.flush();
    // Les tables de Grist viennent d'être relues : les pages qui comparent ce que Grist contient (Contrôle de gestion) se recalculent à cet instant, pas après un délai deviné.
    globalThis.dispatchEvent(new CustomEvent('tables-refreshed', { detail: { source: (event && event.detail && event.detail.source) || '' } })); // `source` : qui a écrit (import, doublons, page OPE… ; vide = fiche projet)
  } catch (error) {
    console.error('Project refresh error:', error);
  }
}
// Annuler / rétablir (js/core/undo.js) : une écriture défaite ou refaite dans une table que le widget lit partout (projets, OPE, annuaire, instances…) relit ces tables et redessine,
// comme après l'enregistrement d'une fiche. Les pages qui gardent leurs propres tables (Instances) s'abonnent elles-mêmes (CoreUndo.onApplied).
let undoWired = false;
function wireUndo() {
  if (!window.CoreUndo) return;
  window.CoreUndo.wire();
  if (undoWired) return; undoWired = true;
  window.CoreUndo.onApplied(({ tables }) => {
    const known = window.CoreGrist && window.CoreGrist.tableNames ? window.CoreGrist.tableNames() : [];
    if ((tables || []).some(table => known.includes(table))) return refreshAfterProjectSaved({ detail: { source: 'undo' } });
    return null;
  });
}
function setupEventListeners() {
  if (eventsWired) return; eventsWired = true;
  document.querySelectorAll('.nav-btn[data-view]').forEach(button => button.addEventListener('click', () => { showView(button.dataset.view); document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.remove('active')); button.classList.add('active'); }));
  document.getElementById('btn-new-project')?.addEventListener('click', () => window.ProjectModal?.open());
  document.getElementById('btn-back')?.addEventListener('click', () => { showView('view-projects'); document.getElementById('btn-projects')?.classList.add('active'); });
  // La vue Montants / Structure du contrôle de gestion fait partie de ce qui est retenu (aucune page n'est touchée : on regarde le clic).
  document.addEventListener('click', event => {
    if (event.target && event.target.closest && event.target.closest('[data-cg-view]')) setTimeout(() => { if (visibleViewId() === 'view-controle-gestion') rememberView(locationOf('view-controle-gestion')); }, 0);
  });
  document.getElementById('error-close')?.addEventListener('click', () => document.getElementById('error-container')?.classList.add('hidden'));
  globalThis.addEventListener('project-created', refreshAfterProjectSaved);
}
// Points d'entrée exposés pour les tests (tests/suite-app.js) ; tests/index.html pose
// __SUIVI_SKIP_AUTOINIT__ pour que le chargement de ce fichier ne lance pas l'application.
window.SuiviApp = { wireUndo, isDataComplete: () => dataComplete, EARLY_TABLES, initializeApp, renderAllViews, renderView, ensureViewRendered, showView, staleViews, cancelIdleRenders, VIEW_RENDERERS, refreshAfterProjectSaved, resetLastView, wireNewTabNav, openRequestedView, applyPendingTabs };
if (!window.__SUIVI_SKIP_AUTOINIT__) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initializeApp); else initializeApp(); }
