/**
 * Administratif regroupé (23/12/2026, maquette « Étapes 1 et 2 » validée par Antoine) : une seule entrée dans l'en-tête, et dans la barre de filtres la même rangée partout,
 * « Notifications | Conventions | Installation » puis « Équipe | Moi ».
 *
 * Trois pages existantes, inchangées, réunies : Administratif (équipe : notifications, conventions), Installation des fonds (équipe) et To Do (moi : les mêmes trois onglets, avec mes tâches).
 * Les boutons qui changent de page portent `data-group-go` : notif, conv, install, team, mine. Ce module dit où ils mènent (targetOf, aussi pour « nouvel onglet ») et y va (go).
 * L'en-tête ramène à la dernière des trois pages regardée (retenue dans le navigateur, jamais écrite dans Grist).
 */
(function (global) {
  'use strict';
  const PARENT = 'view-administratif', INSTALL = 'view-installation-fonds', MINE = 'view-todo';
  const VIEWS = [PARENT, INSTALL, MINE], MEMORY = 'suiviProjetInnovationS:adminGroup', KINDS = ['notif', 'conv', 'install'];
  const doc = () => global.document;
  const has = view => VIEWS.includes(view);
  const headerOf = view => (has(view) ? PARENT : view); // l'entrée de l'en-tête à allumer
  const current = (view, attr) => { const on = Array.from(doc().querySelectorAll(`#${view} [${attr}]`)).find(tab => tab.getAttribute('aria-selected') === 'true'); return on ? on.getAttribute(attr) : 'notif'; };
  const kindOf = view => (view === INSTALL ? 'install' : current(view, view === MINE ? 'data-todo-tab' : 'data-admin-tab'));
  const team = kind => (kind === 'install' ? { view: INSTALL, tabs: {} } : { view: PARENT, tabs: { 'data-admin-tab': kind } });

  // Où mène un bouton de la rangée : la même étape en changeant d'équipe à moi, la même équipe en changeant d'étape.
  function targetOf(element) {
    const button = element && element.closest ? element.closest('[data-group-go]') : null, host = button && button.closest('.view');
    if (!host || !has(host.id)) return null;
    const goal = button.getAttribute('data-group-go');
    if (goal === 'mine') return { view: MINE, tabs: { 'data-todo-tab': kindOf(host.id) } };
    if (goal === 'team') return team(kindOf(host.id));
    return KINDS.includes(goal) ? team(goal) : null;
  }
  function open(target) {
    if (!target) return;
    global.SuiviApp.goToView(target.view);
    Object.entries(target.tabs).forEach(([attr, value]) => {
      const tab = doc().querySelector(`#${target.view} [${attr}="${value}"]`);
      if (tab && tab.getAttribute('aria-selected') !== 'true') tab.click();
    });
  }
  // L'entrée « Administratif » : là où la personne en était dans le groupe ; déjà dedans, elle y reste.
  function landing() { const last = global.CoreUtils.storageGet(MEMORY); return has(last) ? last : PARENT; }
  function remember(view) { if (has(view) && landing() !== view) global.CoreUtils.storageSet(MEMORY, view); }
  function onClick(event) {
    const button = event.target && event.target.closest ? event.target.closest('[data-group-go]') : null;
    if (!button) return;
    const from = button.closest('.view'), goal = button.getAttribute('data-group-go'), target = targetOf(button);
    if (!target || (from && from.id === target.view)) return; // déjà là
    open(target);
    const same = doc().querySelector(`#${target.view} [data-group-go="${goal === 'mine' || goal === 'team' ? goal : ''}"], #${target.view} [role="tab"][aria-selected="true"]`);
    if (same) same.focus({ preventScroll: true }); // le clavier continue dans la même rangée
  }
  doc().addEventListener('click', onClick);

  global.AdminGroup = { VIEWS, PARENT, has, headerOf, targetOf, open, landing, remember, MEMORY };
})(window);
