/**
 * Flèches précédent / suivant dans l'en-tête (07/12/2026, demande d'Antoine : « on ne change pas d'URL dans le widget, peux-tu me prévoir
 * en haut des flèches avant / arrière ? »).
 *
 * Le widget ne change jamais d'adresse : le bouton « précédent » du navigateur ne sert à rien ici. Ce module tient donc un historique en
 * mémoire (par onglet du navigateur, perdu au rechargement) de ce que la personne a regardé :
 *  - la PAGE affichée (Projets, Dashboard, import UB Invest, contrôle de gestion…) ;
 *  - l'ONGLET ou la VUE choisis dans la page (Conventions / Notifications, Vue Montants / Structure, UB Invest / BO, Annuaire…) : repérés
 *    par leur attribut `data-…` (TAB_GROUPS), le bouton « en cours » étant celui qui porte aria-selected / aria-pressed ;
 *  - le DOSSIER ouvert du contrôle de gestion (OPEN_ROWS) : mémorisé dans l'entrée en cours, sans en créer une de plus à chaque
 *    ouverture (sinon dix dossiers ouverts demanderaient dix « précédent » avant de quitter la page).
 *
 * Aucune page n'est modifiée : le module regarde les pages (observateur sur la classe des `.view`, clic sur les onglets) et, pour revenir,
 * refait ce que ferait la personne : clic sur l'onglet de la barre, `open()` des deux pages cachées (comme le sous-header), clic sur
 * l'onglet ou la ligne. Les raccourcis Alt+← / Alt+→ font la même chose, sauf dans un champ de saisie ou sous une fenêtre modale, et quand
 * il n'y a rien où aller (le navigateur garde alors son propre « précédent »).
 */
(function (global) {
  'use strict';

  const MAX = 60;
  // Onglets et vues repérés dans chaque page : l'attribut qui porte la valeur choisie.
  const TAB_GROUPS = [
    { view: 'view-administratif', attr: 'data-admin-tab' },
    { view: 'view-todo', attr: 'data-todo-tab' },
    { view: 'view-annuaire', attr: 'data-annu-tab' },
    { view: 'view-annuaire', attr: 'data-annu-view' },
    { view: 'view-import-historique', attr: 'data-ih-tab' },
    { view: 'view-controle-gestion', attr: 'data-cg-view' },
    { view: 'view-plan-engagement', attr: 'data-fnp-year' },
    { view: 'view-finance-v2', attr: 'data-fv-tab' },          // Finance V2 : Dashboard / Import UB Invest / Notes
    { view: 'view-finance-v2', attr: 'data-fv-source-tab' },   // son import : UB Invest / BO
    { view: 'view-finance-v2', attr: 'data-fv-list-tab' },     // À régler / Prêts à écrire / À signaler / Rien à faire
    { view: 'view-finance-v2', attr: 'data-fnp-year' }         // ses notes : l'exercice du plan d'engagement
  ];
  // Lignes qui se déplient pour montrer un dossier (aria-expanded).
  const OPEN_ROWS = [
    { view: 'view-controle-gestion', attr: 'data-cg-row' },
    { view: 'view-controle-gestion', attr: 'data-cg-srow' }
  ];
  const controlSelector = () => [...TAB_GROUPS, ...OPEN_ROWS].map(item => `[${item.attr}]`).join(',');
  const PAGE_NAMES = { 'view-todo': 'Mes tâches', 'view-import-historique': 'Import UB Invest', 'view-controle-gestion': 'Contrôle de gestion', 'view-ope': 'OPE', 'view-plan-engagement': 'Plan d\'engagement', 'view-rh': 'RH', 'view-project': 'Projet' };

  const $ = id => document.getElementById(id);
  const clean = text => String(text || '').replace(/\s+/g, ' ').trim();
  const visibleView = () => { const el = document.querySelector('.view:not(.hidden)'); return el ? el.id : ''; };
  const esc = value => (global.CSS && CSS.escape ? CSS.escape(String(value)) : String(value).replace(/["\\]/g, '\\$&'));
  const isCurrent = el => el.getAttribute('aria-selected') === 'true' || el.getAttribute('aria-pressed') === 'true';
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

  let stack = [], index = -1, moving = false, wired = false, timer = null;

  function pageName(view) {
    const tab = document.querySelector(`.nav-btn[data-view="${esc(view)}"]`);
    if (tab) return clean(tab.textContent);
    return PAGE_NAMES[view] || clean((document.getElementById(view) || {}).getAttribute && document.getElementById(view).getAttribute('aria-label')) || 'Page';
  }

  // Ce que la page affiche en ce moment : sa page, ses onglets / vues, ses dossiers ouverts, et un libellé court pour l'infobulle.
  function capture() {
    const view = visibleView();
    if (!view) return null;
    const tabs = {}, parts = [pageName(view)];
    TAB_GROUPS.filter(group => group.view === view).forEach(group => {
      const on = Array.from(document.querySelectorAll(`#${esc(view)} [${group.attr}]`)).find(isCurrent);
      if (!on) return;
      tabs[group.attr] = on.getAttribute(group.attr);
      const name = clean((on.querySelector('strong') || on).textContent); // le nom court (« UB Invest »), pas son explication
      if (name && !parts.includes(name)) parts.push(name);
    });
    const open = [];
    OPEN_ROWS.filter(group => group.view === view).forEach(group => {
      document.querySelectorAll(`#${esc(view)} [${group.attr}][aria-expanded="true"]`).forEach(row => open.push([group.attr, row.getAttribute(group.attr)]));
    });
    open.sort((a, b) => (a[0] + a[1]).localeCompare(b[0] + b[1]));
    return { view, tabs, open, label: parts.join(' · ') };
  }
  const sameSpot = (a, b) => a.view === b.view && JSON.stringify(a.tabs) === JSON.stringify(b.tabs);

  // Boutons : désactivés quand il n'y a rien où aller (l'infobulle le dit), sinon l'infobulle nomme la destination.
  function refreshUi() {
    const set = (id, delta, word, keys) => {
      const button = $(id);
      if (!button) return;
      const target = stack[index + delta];
      const text = target ? `${word} : ${target.label} (${keys})` : `Rien ${delta < 0 ? 'avant' : 'après'} (${keys})`;
      button.disabled = !target || moving;
      button.title = text; button.setAttribute('aria-label', text);
    };
    set('btn-hist-back', -1, 'Précédent', 'Alt+←');
    set('btn-hist-forward', 1, 'Suivant', 'Alt+→');
  }

  // Note ce qui est affiché : nouvelle entrée si la page ou l'onglet a changé ; sinon (dossiers ouverts) l'entrée en cours est mise à jour.
  function record() {
    timer = null;
    if (moving) return;
    const here = capture();
    if (!here) return;
    const current = stack[index];
    if (current && sameSpot(current, here)) { current.open = here.open; current.label = here.label; refreshUi(); return; }
    stack.splice(index + 1); // un nouveau chemin efface ce qui était « après »
    stack.push(here);
    if (stack.length > MAX) stack.shift();
    index = stack.length - 1;
    refreshUi();
  }
  function schedule() { if (timer == null) timer = setTimeout(record, 0); }

  // Avant un clic sur un onglet ou une ligne : l'entrée en cours est mise à jour (une page ouverte par `open()` dessine ses onglets après coup).
  function syncCurrent() {
    if (moving) return;
    const here = capture(), current = stack[index];
    if (here && current && current.view === here.view) { current.tabs = here.tabs; current.open = here.open; current.label = here.label; }
  }

  // Ouvre la page : même chemin que la personne (onglet de la barre) ; l'import et le contrôle, comme le sous-header et leurs raccourcis.
  async function openView(view) {
    if (visibleView() === view) return;
    const SUB_PAGE = { 'view-import-historique': () => global.ImportHistoriquePage, 'view-controle-gestion': () => global.ControlGestionPage, 'view-ope': () => global.OpePage, 'view-plan-engagement': () => global.PlanEngagementPage, 'view-rh': () => global.RhPage };
    if (SUB_PAGE[view]) {
      const page = SUB_PAGE[view]();
      if (page && typeof page.open === 'function') await page.open();
      return;
    }
    const app = global.SuiviApp;
    if (global.AdminGroup && global.AdminGroup.has(view) && app && app.goToView) { app.goToView(view); return; } // l'entrée « Administratif » ramène à la dernière page du groupe, pas forcément à celle-ci
    const tab = document.querySelector(`.nav-btn[data-view="${esc(view)}"]`);
    if (tab) { tab.click(); return; }
    if (global.SuiviApp && global.SuiviApp.showView) global.SuiviApp.showView(view);
  }
  // Attend que l'écran ait dessiné ce qu'on cherche (la lecture d'une page cachée est asynchrone) ; rend vrai ou faux au bout du délai.
  async function until(test, ms) {
    const end = Date.now() + ms;
    while (Date.now() < end) { if (test()) return true; await pause(25); }
    return !!test();
  }
  const rowOf = (view, attr, key) => document.querySelector(`#${esc(view)} [${attr}="${esc(key)}"]`);

  async function restore(target) {
    await openView(target.view);
    if (visibleView() !== target.view) return;
    for (const [attr, value] of Object.entries(target.tabs)) {
      const buttons = Array.from(document.querySelectorAll(`#${esc(target.view)} [${attr}]`));
      const wanted = buttons.find(button => button.getAttribute(attr) === value);
      if (wanted && !isCurrent(wanted)) { wanted.click(); await pause(0); }
    }
    if (target.open.length) await until(() => target.open.every(([attr, key]) => rowOf(target.view, attr, key)) , 3000);
    const wantedSet = new Set(target.open.map(item => item.join('\u0000')));
    OPEN_ROWS.filter(group => group.view === target.view).forEach(group => {
      document.querySelectorAll(`#${esc(target.view)} [${group.attr}]`).forEach(row => {
        const isOpen = row.getAttribute('aria-expanded') === 'true', wanted = wantedSet.has([group.attr, row.getAttribute(group.attr)].join('\u0000'));
        if (isOpen !== wanted) row.click();
      });
    });
  }

  // Va à l'entrée d'avant (-1) ou d'après (+1). Rend vrai si on y est allé.
  async function go(delta) {
    const target = stack[index + delta];
    if (!target || moving) return false;
    if (global.SuiviApp && typeof global.SuiviApp.isDataComplete === 'function' && !global.SuiviApp.isDataComplete()) return false; // tables pas toutes lues : l'import ou le contrôle s'ouvriraient vides
    moving = true; index += delta; refreshUi();
    try { await restore(target); }
    catch (err) { console.warn('Navigation précédent / suivant :', err && err.message); }
    finally { if (timer != null) { clearTimeout(timer); timer = null; } moving = false; const real = capture(); if (real && real.view === target.view) { target.tabs = Object.assign({}, real.tabs); target.open = real.open; } refreshUi(); }
    return true;
  }
  const back = () => go(-1), forward = () => go(1);

  const typing = el => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
  const modalOpen = () => Array.from(document.querySelectorAll('[aria-modal="true"]')).some(el => !el.hidden && el.getClientRects().length > 0);

  function onKeydown(event) {
    if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      if (typing(event.target) || modalOpen()) return;
      const delta = event.key === 'ArrowLeft' ? -1 : 1;
      if (!stack[index + delta] || moving) return; // rien où aller : le navigateur garde son propre « précédent »
      event.preventDefault();
      go(delta);
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') { if (event.target && event.target.closest && event.target.closest(controlSelector())) { syncCurrent(); schedule(); } }
  }

  // Branche les écouteurs (sans danger si rappelée) et note la page affichée. À rappeler par rebase() quand la page retenue est rétablie.
  function wire() {
    if (wired) { return; }
    wired = true;
    const backButton = $('btn-hist-back'), forwardButton = $('btn-hist-forward');
    if (backButton) backButton.addEventListener('click', back);
    if (forwardButton) forwardButton.addEventListener('click', forward);
    document.addEventListener('keydown', onKeydown);
    document.addEventListener('click', event => {
      if (event.target && event.target.closest && event.target.closest(controlSelector())) { syncCurrent(); schedule(); }
    }, true);
    if (typeof MutationObserver === 'function') {
      const observer = new MutationObserver(schedule);
      document.querySelectorAll('.view').forEach(view => observer.observe(view, { attributes: true, attributeFilter: ['class'] }));
    }
    rebase();
  }
  // Repart de la page affichée (au démarrage : la page retenue du dernier passage n'est pas un « pas » de la personne).
  function rebase() {
    if (timer != null) { clearTimeout(timer); timer = null; }
    const here = capture();
    stack = here ? [here] : []; index = here ? 0 : -1;
    refreshUi();
  }

  global.NavHistory = { wire, rebase, go, back, forward, record, state: () => ({ stack: stack.map(item => Object.assign({}, item)), index }), TAB_GROUPS, OPEN_ROWS };
})(window);
