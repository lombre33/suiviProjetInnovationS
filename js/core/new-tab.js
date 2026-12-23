/**
 * Ouvrir une page du widget dans un nouvel onglet (clic molette, Ctrl/Cmd/Maj + clic sur TOUTE entrée de navigation : barre, sous-header
 * Finance, onglets et vues de chaque page) — demande d'Antoine du 30/11/2026, étendue à toutes les entrées le 08/12/2026 (« On n'oublie
 * ENCORE des consignes, c'est maladif ») : le registre des entrées est plus bas (EXTRA_TABS, NavHistory.TAB_GROUPS), gardé par
 * tests/suite-new-tab-balayage.js et par le parcours.
 *
 * Le widget vit dans une iframe de Grist : ouvrir SON adresse seule (github.io) perdrait l'API Grist. Le nouvel onglet doit donc
 * être la PAGE GRIST qui affiche le widget, et le widget qui s'y charge doit savoir quelle page ouvrir. Deux problèmes, deux
 * solutions :
 *
 *  1. Dire au nouvel onglet quelle page afficher. L'adresse (ou son #hash) de la page Grist n'est pas lisible par le widget
 *     (iframe d'une autre origine), et Grist ne la transmet pas : on passe donc par le localStorage du widget, partagé entre les
 *     onglets (même origine, même site parent). L'onglet d'origine y dépose une DEMANDE ({id, view, tabs, at, from} : la page — ou « page:vue » — et les onglets à y choisir) ; le widget du
 *     nouvel onglet la reprend au démarrage (takeRequest), l'efface, affiche la page et écrit un ACCUSÉ DE RÉCEPTION. Une demande
 *     expire en 30 s (jamais de saut de page surprise plus tard), et l'onglet qui l'a déposée ne la reprend jamais lui-même
 *     (rechargement de l'onglet d'origine).
 *  2. Connaître l'adresse de la page Grist. Rien d'officiel : elle est déduite, dans l'ordre, (a) de document.referrer quand le
 *     navigateur l'envoie en entier, (b) de l'adresse saisie une fois par la personne (dialogue, localStorage), (c) de
 *     getAccessToken().baseUrl (.../o/<équipe>/api/docs/<docId>) + origine du parent + numéro de page de la section du widget
 *     (_grist_Views_section.parentId, la section dont l'adresse est celle de CE widget) → <origine>/o/<équipe>/<docId>/_/p/<n>.
 *     Si rien ne marche, ou si le nouvel onglet n'a pas rendu d'accusé dans les 20 s (mauvaise adresse, ouverture bloquée), un
 *     message cliquable propose de saisir l'adresse : jamais d'échec silencieux.
 *
 * Aucune dépendance sur les pages : js/app.js câble les clics (toute entrée du registre) et la reprise de la demande au démarrage.
 */
(function (global) {
  'use strict';

  const REQUEST_KEY = 'suiviProjetInnovationS:openRequests';
  const ACK_KEY = 'suiviProjetInnovationS:openAck';
  const URL_KEY = 'suiviProjetInnovationS:gristPageUrl';
  const TAB_KEY = 'suiviProjetInnovationS:tabId';
  const config = { requestTtlMs: 30000, ackTimeoutMs: 20000 };
  const runtime = { env: null, result: null, pending: null, tabId: '', dialog: null };

  // --- Stockage (peut être bloqué : navigation privée, droits…) -----------------------------------------------------------
  function readRaw(key) { try { return global.localStorage.getItem(key); } catch (err) { return null; } }
  function writeRaw(key, value) { try { global.localStorage.setItem(key, value); return true; } catch (err) { return false; } }
  function removeRaw(key) { try { global.localStorage.removeItem(key); } catch (err) { /* ignore */ } }
  function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  // Identifiant de CET onglet : sessionStorage le garde au rechargement (l'onglet ne reprend pas sa propre demande), et un
  // onglet ouvert par window.open(…, 'noopener') repart avec un autre.
  function tabId() {
    if (runtime.tabId) return runtime.tabId;
    let id = '';
    try { id = global.sessionStorage.getItem(TAB_KEY) || ''; if (!id) { id = newId(); global.sessionStorage.setItem(TAB_KEY, id); } }
    catch (err) { id = id || newId(); }
    runtime.tabId = id;
    return id;
  }

  // --- Demandes d'ouverture (relais entre onglets) ------------------------------------------------------------------------
  function loadRequests(now) {
    let list = [];
    try { list = JSON.parse(readRaw(REQUEST_KEY) || '[]'); } catch (err) { list = []; }
    if (!Array.isArray(list)) return [];
    return list.filter(r => r && typeof r.id === 'string' && typeof r.view === 'string' && typeof r.at === 'number' && now - r.at < config.requestTtlMs && r.at <= now + 5000);
  }
  // Les onglets demandés (attribut -> valeur) : seulement des textes, jamais autre chose venu d'un stockage modifiable.
  function cleanTabs(tabs) {
    const out = {};
    if (tabs && typeof tabs === 'object' && !Array.isArray(tabs)) Object.keys(tabs).forEach(key => { if (/^data-[\w-]+$/.test(key) && typeof tabs[key] === 'string') out[key] = tabs[key]; });
    return out;
  }
  // La ligne d'un projet à montrer dans la page (« conv:12 », js/core/project-focus.js) : une destination connue et un identifiant, rien d'autre.
  const cleanGoto = value => (global.ProjectFocus && global.ProjectFocus.parse(value) ? String(value) : '');
  function saveRequests(list) {
    if (!list.length) { removeRaw(REQUEST_KEY); return true; }
    return writeRaw(REQUEST_KEY, JSON.stringify(list));
  }
  function postRequest(view, id, now, tabs, goto) {
    const at = now === undefined ? Date.now() : now;
    const list = loadRequests(at);
    const request = { id, view, at, from: tabId() };
    const clean = cleanTabs(tabs);
    if (Object.keys(clean).length) request.tabs = clean;
    if (cleanGoto(goto)) request.goto = cleanGoto(goto);
    list.push(request);
    return saveRequests(list);
  }
  function dropRequest(id) { saveRequests(loadRequests(Date.now()).filter(r => r.id !== id)); }
  // Au démarrage du widget : la plus ancienne demande venue d'un AUTRE onglet (ou '' s'il n'y en a pas). Elle est retirée de la
  // liste et accusée : l'onglet d'origine sait que le widget s'est bien chargé dans le nouvel onglet.
  // Rend la demande { view, tabs } : la page (ou « page:vue ») et les onglets à y choisir, ou null s'il n'y en a pas.
  function takeTarget(now) {
    const at = now === undefined ? Date.now() : now;
    const list = loadRequests(at);
    const me = tabId();
    const index = list.findIndex(r => r.from !== me);
    if (index < 0) { saveRequests(list); return null; }
    const taken = list.splice(index, 1)[0];
    saveRequests(list);
    writeRaw(ACK_KEY, taken.id);
    return Object.assign({ view: taken.view, tabs: cleanTabs(taken.tabs) }, cleanGoto(taken.goto) ? { goto: taken.goto } : {});
  }
  function takeRequest(now) { const target = takeTarget(now); return target ? target.view : ''; }

  // --- Entrées de navigation : le registre (règle d'Antoine du 30/11, rappelée le 08/12) ---------------------------------------
  // Une entrée de navigation = tout ce qui change de page ou d'onglet : les onglets de la barre (.nav-btn), les entrées du sous-header
  // Finance (data-subnav, aussi la copie dessinée dans la barre du contrôle de gestion) et chaque onglet / vue d'une page. TOUTES se
  // comportent pareil : clic molette ou Ctrl/Cmd/Maj + clic = la même page, au même onglet, dans un nouvel onglet du navigateur.
  // Registre des onglets : NavHistory.TAB_GROUPS (une seule liste pour les flèches ‹ › ET le nouvel onglet : { view, attr } = la
  // page et l'attribut data-… qui porte la valeur) + EXTRA_TABS ci-dessous (onglets que l'historique ne suit pas). `within` = le
  // sélecteur que l'élément doit aussi respecter (un attribut qui sert à autre chose dans la page). Un onglet neuf = UNE ligne ici
  // ou dans TAB_GROUPS ; sans elle le balayage de tests/suite-new-tab-balayage.js et le parcours échouent.
  const EXTRA_TABS = [
    { view: 'view-dashboard', attr: 'data-db-alert-tab' },                           // alertes du Dashboard : puces du résumé et onglets du volet
    { view: 'view-instances', attr: 'data-v', within: '[data-act="step"]' },          // étapes d'une séance (ODJ, invités, CR…)
    { view: 'view-ope', attr: 'data-opg-filter' },                                    // OPE : À typer / RH / Projet / Reversement / Toutes
    { view: 'view-ope', attr: 'data-opg-fin' },                                       // OPE : InnovationS / Idex / Les deux
    { view: 'view-plan-engagement', attr: 'data-fnp-fin' }                            // Plan d'engagement : financeur (fixé sur InnovationS)
  ];
  // Les fenêtres (fiche projet, diagnostic, aide…) ne sont pas des pages : leurs onglets n'ont pas de « nouvel onglet ».
  const WINDOW_SELECTOR = '.cp-modal, [role=dialog], [role=alertdialog], [aria-modal=true], .in-modal, .ih-modal, .popover, .help-popover';
  const NEW_TAB_HINT = 'Clic molette ou Ctrl+clic : ouvrir dans un nouvel onglet';
  function tabGroups() {
    const history = global.NavHistory && Array.isArray(global.NavHistory.TAB_GROUPS) ? global.NavHistory.TAB_GROUPS : [];
    return history.concat(EXTRA_TABS);
  }
  const groupSelector = group => `${group.within || ''}[${group.attr}]`;
  // Tout ce qui est une entrée de navigation (à jour des groupes ajoutés après coup).
  function controlSelector() {
    return ['.nav-btn[data-view]', '[data-subnav]', '[data-goto]', '[data-group-go]'].concat(tabGroups().map(groupSelector)).join(',');
  }
  // La destination d'un élément { view, tabs } : « view » = page, « tabs » = onglets à y choisir ; null si ce n'est pas une entrée de navigation.
  function targetOf(element) {
    const start = element && element.nodeType === 3 ? element.parentElement : element;
    if (!start || !start.closest) return null;
    // Un bouton qui mène à la ligne d'un projet dans une autre page : une entrée de navigation, même posé dans une fenêtre (fiche projet).
    const jump = start.closest('[data-goto]');
    if (jump) return global.ProjectFocus ? global.ProjectFocus.targetOf(jump) : null;
    if (start.closest(WINDOW_SELECTOR)) return null;
    const bar = start.closest('.nav-btn[data-view]');
    if (bar) return { view: bar.getAttribute('data-view'), tabs: {} };
    if (start.closest('[data-group-go]')) return global.AdminGroup ? global.AdminGroup.targetOf(start) : null; // Installation, Équipe / Moi (js/core/admin-group.js)
    const entry = start.closest('[data-subnav]');
    if (entry) {
      const map = global.SubNav && global.SubNav.VIEW_OF_KEY;
      const view = map && map[entry.getAttribute('data-subnav')];
      return view ? { view, tabs: {} } : null;
    }
    for (const group of tabGroups()) {
      const hit = start.closest(groupSelector(group));
      if (hit && hit.closest(`#${group.view}`)) return { view: group.view, tabs: { [group.attr]: hit.getAttribute(group.attr) } };
    }
    return null;
  }
  // Le survol dit comment ouvrir un nouvel onglet : la phrase est ajoutée à l'infobulle de l'entrée (ou la devient si elle n'en a pas).
  function addHint(element) {
    if (!element || !element.getAttribute || element.disabled || element.getAttribute('aria-disabled') === 'true') return; // une entrée grisée a déjà son explication
    const title = element.getAttribute('title') || '';
    if (/molette/i.test(title)) return;
    element.setAttribute('title', title ? `${title}\n${NEW_TAB_HINT}` : NEW_TAB_HINT);
  }
  function hintAll(root) {
    const scope = root && root.querySelectorAll ? root : global.document;
    if (scope) scope.querySelectorAll(controlSelector()).forEach(element => { if (targetOf(element)) addHint(element); });
  }
  const cssEscape = value => (global.CSS && global.CSS.escape ? global.CSS.escape(String(value)) : String(value).replace(/["\\]/g, '\\$&'));
  const isCurrentTab = el => el.getAttribute('aria-selected') === 'true' || el.getAttribute('aria-pressed') === 'true' || el.getAttribute('aria-current') === 'page' || /(^|[\s-])(on|active)(\s|$)/.test(el.getAttribute('class') || ''); // is-on, sel-on, in-sel-on, is-active…
  // Dans le nouvel onglet : choisit les onglets demandés une fois la page dessinée (ceux d'une sous-page n'existent qu'après son ouverture :
  // on attend jusqu'à `waitMs`). Rend la liste des onglets réellement choisis ou déjà en place.
  async function applyTabs(view, tabs, waitMs) {
    const limit = Date.now() + (waitMs === undefined ? 6000 : waitMs), done = [];
    for (const [attr, value] of Object.entries(cleanTabs(tabs))) {
      const group = tabGroups().find(item => item.view === view && item.attr === attr);
      if (!group) continue;
      const selector = `#${view} ${group.within || ''}[${attr}="${cssEscape(value)}"]`;
      let button = global.document.querySelector(selector);
      while (!button && Date.now() < limit) { await new Promise(resolve => global.setTimeout(resolve, 25)); button = global.document.querySelector(selector); }
      if (!button) continue;
      if (!isCurrentTab(button)) button.click();
      done.push(attr);
    }
    return done;
  }

  // --- Adresse de la page Grist -------------------------------------------------------------------------------------------
  function defaultEnv() {
    const loc = global.location;
    let ancestor = '';
    try { const list = loc && loc.ancestorOrigins; if (list && list.length && list[0] && list[0] !== 'null') ancestor = list[0]; } catch (err) { /* Firefox : non disponible */ }
    return { referrer: global.document ? global.document.referrer : '', ancestorOrigin: ancestor, widgetUrl: loc ? loc.href : '', grist: global.grist };
  }
  function getEnv() { return Object.assign(defaultEnv(), runtime.env || {}); }
  // Pour les tests : remplace une partie de l'environnement (referrer, ancestorOrigin, widgetUrl, grist).
  function setEnvironment(partial) { runtime.env = partial || null; runtime.result = null; runtime.pending = null; }

  // http(s) seulement (http : machine locale), jamais javascript:, data:…
  function parseHttpUrl(value) {
    try {
      const url = new URL(String(value || ''));
      const local = ['localhost', '127.0.0.1'].includes(url.hostname);
      return url.protocol === 'https:' || (url.protocol === 'http:' && local) ? url : null;
    } catch (err) { return null; }
  }
  const hasPath = url => url.pathname.replace(/\//g, '') !== '';
  function parentOrigin(env) {
    if (env.ancestorOrigin) return env.ancestorOrigin;
    const ref = parseHttpUrl(env.referrer);
    return ref ? ref.origin : '';
  }
  // (a) Le navigateur envoie parfois l'adresse complète de la page parente ; le plus souvent seulement son origine (inutilisable).
  function fromReferrer(env) {
    const url = parseHttpUrl(env.referrer);
    return url && hasPath(url) ? url.origin + url.pathname : '';
  }
  // Adresse saisie par la personne : même origine que la page Grist quand on la connaît, avec un chemin, sans #ancre ni ?requête.
  function normalizeEntered(value, env) {
    const url = parseHttpUrl(String(value || '').trim());
    if (!url) return { error: 'Collez l\'adresse complète de la page Grist (elle commence par https://).' };
    if (!hasPath(url)) return { error: 'Cette adresse n\'est que celle du site Grist : collez celle de la page qui affiche le widget.' };
    const origin = parentOrigin(env || getEnv());
    if (origin && url.origin !== origin) return { error: `Cette adresse ne vient pas de la même page Grist (elle doit commencer par ${origin}).` };
    return { url: url.origin + url.pathname };
  }
  function readSavedUrl(env) {
    const raw = readRaw(URL_KEY);
    const entered = raw ? normalizeEntered(raw, env) : null;
    return entered && entered.url ? entered.url : '';
  }
  function widgetKey(value) {
    const url = parseHttpUrl(value);
    return url ? (url.host + url.pathname).toLowerCase().replace(/index\.html$/, '').replace(/\/+$/, '') : '';
  }
  // Adresse du widget d'une section « personnalisée » (_grist_Views_section.options.customView.url).
  function customUrlOf(optionsText) {
    try {
      const options = JSON.parse(optionsText || '{}');
      const custom = typeof options.customView === 'string' ? JSON.parse(options.customView) : options.customView;
      return custom && typeof custom.url === 'string' ? custom.url : '';
    } catch (err) { return ''; }
  }
  // Numéro de page (/p/<n> dans l'adresse Grist = id de la vue) de la section qui affiche CE widget.
  async function findOwnPageId(env, api) {
    const own = widgetKey(env.widgetUrl);
    if (!own) return 0;
    const sections = await api.fetchTable('_grist_Views_section');
    if (!sections || !Array.isArray(sections.id)) return 0;
    for (let i = 0; i < sections.id.length; i++) {
      if (sections.parentKey && sections.parentKey[i] !== 'custom') continue;
      const viewId = Number(sections.parentId && sections.parentId[i]);
      if (viewId > 0 && widgetKey(customUrlOf(sections.options && sections.options[i])) === own) return viewId;
    }
    return 0;
  }
  // (c) <origine du parent>[/o/<équipe>]/<docId>/_/p/<n> à partir du jeton d'accès (baseUrl) et des métadonnées du document.
  async function deriveUrl(env) {
    const api = env.grist && env.grist.docApi;
    if (!api) return { error: 'Grist n\'est pas encore prêt.' };
    const token = await api.getAccessToken({ readOnly: true });
    const base = parseHttpUrl(token && token.baseUrl);
    const at = base ? base.pathname.indexOf('/api/docs/') : -1;
    if (!base || at < 0) return { error: 'Grist n\'a pas donné l\'adresse du document.' };
    const prefix = base.pathname.slice(0, at);
    const docId = base.pathname.slice(at + '/api/docs/'.length).split('/')[0];
    const origin = parentOrigin(env) || base.origin;
    const root = origin === base.origin ? origin + prefix : origin; // une autre origine (serveur de documents) : préfixe d'équipe inconnu
    const pageId = docId ? await findOwnPageId(env, api) : 0;
    if (!pageId) return { error: 'La page Grist qui affiche le widget n\'a pas été retrouvée.', suggestion: docId ? `${root}/${docId}` : '' };
    return { url: `${root}/${docId}/_/p/${pageId}` };
  }
  async function resolveUrl() {
    const env = getEnv();
    const referrer = fromReferrer(env);
    if (referrer) return { url: referrer, how: 'referrer' };
    const saved = readSavedUrl(env);
    if (saved) return { url: saved, how: 'saved' };
    try {
      const derived = await deriveUrl(env);
      if (derived.url) return { url: derived.url, how: 'derived' };
      return { url: '', how: '', error: derived.error, suggestion: derived.suggestion || '' };
    } catch (err) { return { url: '', how: '', error: 'Les informations du document sont illisibles (droits ?).', suggestion: '' }; }
  }
  function refresh() {
    runtime.pending = resolveUrl().then(result => { runtime.result = result; runtime.pending = null; return result; });
    return runtime.pending;
  }
  // Au démarrage, une fois Grist prêt : l'adresse est trouvée à l'avance, le clic ouvre alors l'onglet sans attendre.
  function prepare() { return runtime.pending || refresh(); }

  // --- Ouverture ----------------------------------------------------------------------------------------------------------
  function toast(message, isError, options) {
    if (global.CoreUtils && typeof global.CoreUtils.showToast === 'function') global.CoreUtils.showToast(message, isError, options || null);
  }
  function watchAck(id, result) {
    global.setTimeout(() => {
      // Le widget s'est chargé dans le nouvel onglet : une adresse déduite est bonne, on la garde (aucune lecture aux prochaines fois).
      if (readRaw(ACK_KEY) === id) { if (result && result.how === 'derived') writeRaw(URL_KEY, result.url); return; }
      dropRequest(id); // le nouvel onglet ne la reprendra plus : pas de saut de page surprise plus tard
      toast('Le nouvel onglet n\'a pas affiché le widget : le navigateur l\'a peut-être bloqué, ou l\'adresse de la page Grist est incorrecte. Cliquez ici pour la vérifier.', true,
        { duration: 15000, onClick: () => { askUrl((result && result.url) || '', '', 'Enregistrer'); } });
    }, config.ackTimeoutMs);
  }
  function launch(target, result) {
    const url = result.url, id = newId();
    if (!postRequest(target.view, id, undefined, target.tabs, target.goto)) { toast('Ouverture dans un nouvel onglet impossible : le navigateur bloque le stockage du widget.', true); return false; }
    global.open(url, '_blank', 'noopener');
    watchAck(id, result);
    return true;
  }
  // Point d'entrée des clics : ouvre la destination { view, tabs } dans un nouvel onglet (ou demande l'adresse de la page Grist si on ne la trouve pas).
  async function openTarget(target) {
    const result = runtime.result && runtime.result.url ? runtime.result : await (runtime.pending || refresh());
    if (result.url) return launch(target, result);
    const entered = await askUrl(result.suggestion || '', result.error);
    return entered ? launch(target, { url: entered, how: 'saved' }) : false;
  }
  const openView = view => openTarget({ view, tabs: {} });

  // --- Dialogue « Adresse de la page Grist » ------------------------------------------------------------------------------
  function escapeHtml(text) { return String(text == null ? '' : text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[c])); }
  // Résout avec l'adresse enregistrée, ou '' si la personne annule.
  function askUrl(prefill, reason, saveLabel) {
    const document = global.document;
    if (runtime.dialog) return runtime.dialog.promise;
    const promise = new Promise(resolve => {
      const modal = document.createElement('div');
      modal.id = 'nt-url-modal';
      modal.className = 'cp-modal cp-person-modal';
      modal.innerHTML = '<div class="cp-box" role="dialog" aria-modal="true" aria-labelledby="nt-url-title">' +
        '<div class="cp-head"><h2 id="nt-url-title">Adresse de la page Grist</h2><button type="button" data-nt-close aria-label="Fermer">×</button></div>' +
        '<div class="cp-body"><p>Pour ouvrir une page du widget dans un nouvel onglet, le widget doit connaître l\'adresse de la page Grist qui l\'affiche. ' +
        'Copiez-la dans la barre d\'adresse de votre navigateur et collez-la ici (une seule fois par navigateur).</p>' +
        (reason ? `<p class="cp-hint">${escapeHtml(reason)}</p>` : '') +
        '<div class="cp-field cp-full"><label for="nt-url-input">Adresse de la page Grist</label>' +
        `<input id="nt-url-input" type="url" autocomplete="off" spellcheck="false" placeholder="https://…" value="${escapeHtml(prefill || '')}"></div></div>` +
        '<p class="cp-error" role="alert"></p>' +
        '<div class="cp-actions"><button type="button" data-nt-cancel>Annuler</button><button type="button" data-nt-save>' + escapeHtml(saveLabel || 'Enregistrer et ouvrir') + '</button></div></div>';
      document.body.appendChild(modal);
      const input = modal.querySelector('#nt-url-input'), error = modal.querySelector('.cp-error');
      const close = value => { document.removeEventListener('keydown', onKey, true); modal.remove(); runtime.dialog = null; resolve(value); };
      const save = () => {
        const entered = normalizeEntered(input.value, getEnv());
        if (!entered.url) { error.textContent = entered.error; input.focus(); return; }
        writeRaw(URL_KEY, entered.url);
        runtime.result = { url: entered.url, how: 'saved' };
        close(entered.url);
      };
      const onKey = event => { if (event.key === 'Escape') { event.stopPropagation(); close(''); } else if (event.key === 'Enter' && modal.contains(event.target)) { event.preventDefault(); save(); } };
      document.addEventListener('keydown', onKey, true);
      modal.addEventListener('click', event => { if (event.target === modal || event.target.closest('[data-nt-close], [data-nt-cancel]')) close(''); else if (event.target.closest('[data-nt-save]')) save(); });
      input.focus(); input.select();
    });
    runtime.dialog = { promise };
    return promise;
  }

  // Pour les tests : repart d'un navigateur qui n'a rien mémorisé.
  function reset() {
    [REQUEST_KEY, ACK_KEY, URL_KEY].forEach(removeRaw);
    runtime.env = null; runtime.result = null; runtime.pending = null; runtime.tabId = '';
    try { global.sessionStorage.removeItem(TAB_KEY); } catch (err) { /* ignore */ }
    const open = global.document && global.document.getElementById('nt-url-modal');
    if (open) open.remove();
    runtime.dialog = null;
  }

  global.NewTab = {
    openView, openTarget, prepare, takeRequest, takeTarget, postRequest, askUrl, reset, setEnvironment, config,
    controlSelector, targetOf, tabGroups, hintAll, addHint, applyTabs, EXTRA_TABS, WINDOW_SELECTOR, NEW_TAB_HINT,
    _internals: { resolveUrl, fromReferrer, deriveUrl, normalizeEntered, readSavedUrl, loadRequests, tabId, REQUEST_KEY, ACK_KEY, URL_KEY }
  };
})(window);
