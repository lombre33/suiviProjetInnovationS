/**
 * Sous-header du Dashboard (07/12/2026, demande d'Antoine : « accès à l'import et au contrôle de gestion depuis le Dashboard, sous-header
 * horizontal comme Conventions / Notifications »).
 *
 * Une bande sous l'en-tête, visible seulement sur les pages de la famille Dashboard : Dashboard | Import UB Invest | Contrôle de
 * gestion | OPE (types des lignes OPE, 07/12/2026) | Plan d'engagement | RH (champs texte, 07/12/2026). L'en-tête reste toujours là (l'onglet « Finance » — ex-« Dashboard » — y reste allumé sur toutes ces pages). Les raccourcis Alt+Maj+I et
 * Alt+Maj+G restent. Les deux pages cachées (ImportHistoriquePage, ControlGestionPage) restent des pages à part : le sous-header ne
 * fait que les ouvrir, comme leurs raccourcis.
 *
 * Financeur (08/12/2026, Antoine : « UN filtre par financeur, dans le sous-header, visible et actif sur TOUTES les vues Finance ») : à droite de la bande, InnovationS / Idex / Les deux,
 * le choix du Dashboard (`DashboardPage.bailleurMode()` / `setBailleurs()`, retenu par utilisateur). Chaque page Finance le lit au rendu et n'a plus son propre filtre ; un changement
 * redessine la page affichée (`onFinanceurChanged()` de la page, sinon son `render()`). Sur le contrôle de gestion, dont la barre porte déjà les entrées (INLINE), le même groupe est copié
 * dans cette barre (`finHtml()`) : jamais deux endroits, jamais une ligne de plus.
 *
 * La bande suit la page affichée : un observateur regarde les classes `hidden` des pages, donc elle se met à jour quel que soit le chemin
 * d'ouverture (onglet, raccourci, lien « Voir dans l'import », « Ouvrir le contrôle de gestion »…). Écouteurs posés sur le document :
 * `wire()` peut être rappelée sans danger.
 */
(function (global) {
  'use strict';

  const ROOT_ID = 'subnav';
  // Page affichée -> entrée du sous-header ; hors de cette liste, la bande est cachée.
  const KEY_OF_VIEW = { 'view-dashboard': 'dashboard', 'view-import-historique': 'import', 'view-controle-gestion': 'cg', 'view-ope': 'ope', 'view-plan-engagement': 'plan', 'view-rh': 'rh' };
  const VIEW_OF_KEY = { dashboard: 'view-dashboard', import: 'view-import-historique', cg: 'view-controle-gestion', ope: 'view-ope', plan: 'view-plan-engagement', rh: 'view-rh' };
  // La page que chaque entrée ouvre (lue au clic : une page absente est signalée, jamais une erreur).
  const PAGE_OF_KEY = { import: () => global.ImportHistoriquePage, cg: () => global.ControlGestionPage, ope: () => global.OpePage, plan: () => global.PlanEngagementPage, rh: () => global.RhPage };
  // Pages qui portent les entrées dans leur propre barre de filtres (un seul bandeau, demande d'Antoine du 07/12) : la bande est alors cachée.
  const INLINE = { cg: true };

  const $ = id => document.getElementById(id);
  // Toutes les entrées : celles de la bande et celles qu'une page dessine dans sa propre barre (voir INLINE).
  const buttons = () => Array.from(document.querySelectorAll('[data-subnav]'));
  const visibleView = () => { const el = document.querySelector('.view:not(.hidden)'); return el ? el.id : ''; };

  let lastKey = null;
  // Montre ou cache la bande selon la page affichée et marque l'entrée en cours (aria-current).
  function sync() {
    const root = $(ROOT_ID);
    if (!root) return '';
    const key = KEY_OF_VIEW[visibleView()] || '';
    if (lastKey !== null && key !== lastKey && global.NegativePanel && typeof global.NegativePanel.close === 'function') global.NegativePanel.close(); // un panneau ouvert ne suit pas dans une autre page
    lastKey = key;
    root.hidden = !key || !!INLINE[key];
    markFin(document);
    if (global.NegativePanel && typeof global.NegativePanel.refreshChips === 'function') global.NegativePanel.refreshChips();
    buttons().forEach(button => {
      const here = button.getAttribute('data-subnav') === key;
      button.classList.toggle('is-active', here);
      if (here) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
    });
    return key;
  }

  // Le financeur courant : celui du Dashboard ('inn' par défaut, 'idex' ou 'both').
  const finMode = () => (global.DashboardPage && typeof global.DashboardPage.bailleurMode === 'function' ? global.DashboardPage.bailleurMode() : 'inn');
  // Marque, dans `scope`, le bouton du financeur en cours (classe + aria-pressed) ; fait pour la bande et, par finHtml(), pour la copie de la barre du contrôle de gestion.
  function markFin(scope) {
    const mode = finMode();
    scope.querySelectorAll('[data-subnav-fin]').forEach(button => {
      const on = button.getAttribute('data-subnav-fin') === mode;
      button.classList.toggle('is-active', on);
      button.setAttribute('aria-pressed', String(on));
    });
  }
  // Le groupe « Financeur » de la bande, copié pour la barre d'une page INLINE (index.html reste la seule source).
  function finHtml() {
    const group = document.querySelector(`#${ROOT_ID} .subnav-fin`);
    if (!group) return '';
    const copy = group.cloneNode(true);
    markFin(copy);
    return copy.outerHTML;
  }
  // Montants négatifs (08/12/2026) : la puce « N négatifs écartés » du sous-header (et sa copie dans la légende du contrôle de gestion) est dessinée par NegativePanel ; ici, seulement le relais.
  const negHtml = () => `<span class="subnav-neg subnav-neg-inline">${global.NegativePanel && global.DashboardPage ? global.NegativePanel.puceHtml(global.DashboardPage.negativesReport()) : ''}</span>`;
  // Change le réglage des montants négatifs de TOUTES les pages Finance, puis redessine celle qu'on regarde (comme le financeur : la page se refait avec les lignes lues par le réglage).
  function setNegatifs(mode) {
    const dashboard = global.DashboardPage;
    if (!dashboard || typeof dashboard.setNegatifs !== 'function' || !dashboard.setNegatifs(mode)) return false;
    const view = visibleView(), key = KEY_OF_VIEW[view];
    const page = key && PAGE_OF_KEY[key] ? PAGE_OF_KEY[key]() : null;
    try { if (page && typeof page.onNegativesChanged === 'function') page.onNegativesChanged(mode); } catch (err) { console.warn('Montants négatifs : la page n\'a pas pu se redessiner :', err && err.message); }
    sync();
    return true;
  }
  // Change le financeur de TOUTES les pages Finance, puis redessine celle qu'on regarde. Le Dashboard enregistre le choix (par utilisateur) et se redessine lui-même.
  function setFinanceur(mode) {
    const dashboard = global.DashboardPage;
    if (!dashboard || typeof dashboard.setBailleurs !== 'function' || !['inn', 'idex', 'both'].includes(mode) || mode === finMode()) { sync(); return false; }
    dashboard.setBailleurs(mode);
    sync();
    const view = visibleView(), key = KEY_OF_VIEW[view];
    const page = key && PAGE_OF_KEY[key] ? PAGE_OF_KEY[key]() : null;
    try { if (page && typeof page.onFinanceurChanged === 'function') page.onFinanceurChanged(mode); } catch (err) { console.warn('Financeur : la page n\'a pas pu se redessiner :', err && err.message); }
    return true;
  }

  // Le balisage des trois entrées pour une page de INLINE : copie de celui de la bande (index.html reste la seule source), l'entrée `active` déjà marquée.
  function tabsHtml(active) {
    const nav = document.querySelector(`#${ROOT_ID} .subnav-tabs`);
    if (!nav) return '';
    const copy = nav.cloneNode(true);
    copy.querySelectorAll('[data-subnav]').forEach(button => {
      // Dans la barre du contrôle de gestion la place manque (1 100 px) : une entrée qui porte `data-short` y prend son nom court, le nom entier reste au survol.
      const short = button.getAttribute('data-short');
      if (short) {
        // Le nom entier mène l'infobulle (le bouton n'affiche que le nom court) ; une phrase déjà là (« Clic molette… ») la suit.
        const full = button.textContent.trim(), title = button.title || '';
        button.title = title.includes(full) ? title : (title ? `${full}\n${title}` : full);
        button.textContent = short;
      }
      const here = button.getAttribute('data-subnav') === active;
      button.classList.toggle('is-active', here);
      if (here) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
    });
    return copy.outerHTML;
  }

  // Ouvre la page choisie : mêmes appels que les raccourcis clavier (Alt+Maj+I, Alt+Maj+G) et le clic sur l'onglet Finance (id btn-dashboard).
  // Déjà sur cette page : rien (l'import et le contrôle relisent leurs données à l'ouverture, inutile de les relancer).
  function go(key) {
    if (!VIEW_OF_KEY[key] || visibleView() === VIEW_OF_KEY[key]) return false;
    if (key === 'dashboard') { const tab = $('btn-dashboard'); if (tab) tab.click(); return !!tab; }
    const page = PAGE_OF_KEY[key] ? PAGE_OF_KEY[key]() : null;
    if (!page || typeof page.open !== 'function') { console.warn('Sous-header du Dashboard : page indisponible :', key); return false; }
    Promise.resolve(page.open()).catch(err => console.warn('Sous-header du Dashboard : ouverture impossible :', err && err.message));
    return true;
  }

  let wired = false, observer = null;
  function wire() {
    if (wired) { sync(); return; }
    wired = true;
    if (global.NegativePanel && typeof global.NegativePanel.wire === 'function') global.NegativePanel.wire();
    document.addEventListener('click', event => {
      const target = event.target && event.target.closest ? event.target : null;
      const fin = target ? target.closest('[data-subnav-fin]') : null;
      if (fin) { setFinanceur(fin.getAttribute('data-subnav-fin')); return; }
      const button = target ? target.closest('[data-subnav]') : null;
      if (button) go(button.getAttribute('data-subnav'));
    });
    if (typeof MutationObserver === 'function') {
      observer = new MutationObserver(sync);
      document.querySelectorAll('.view').forEach(view => observer.observe(view, { attributes: true, attributeFilter: ['class'] }));
    }
    sync();
  }

  global.SubNav = { wire, sync, go, tabsHtml, finHtml, negHtml, setFinanceur, setNegatifs, KEY_OF_VIEW, VIEW_OF_KEY };
})(window);
