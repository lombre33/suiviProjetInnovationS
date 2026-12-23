/**
 * Aller à la ligne d'un projet dans une autre page (23/12/2026, audit des parcours : situer un projet demandait 9 clics et 4 saisies sur 4 pages).
 *
 * Un bouton `data-goto="conv:12"` ouvre la page (et son onglet) où le projet 12 a sa ligne, amène cette ligne au milieu de l'écran et l'entoure deux secondes. Rien d'autre à câbler :
 *  - le clic, le clic molette et Ctrl + clic (nouvel onglet du navigateur : js/core/new-tab.js) valent pour tout élément qui porte l'attribut ;
 *  - depuis une fenêtre, une saisie en cours n'est jamais perdue : la question « Abandonner la saisie ? » passe d'abord (WindowGuard.leave) ;
 *  - la ligne se montre TOUJOURS : ni un filtre, ni un volet replié ou masqué ne la cache. Le projet est « invité » (`guest`) : la page l'ajoute à ce qu'elle affiche, SANS toucher aux réglages de la
 *    personne (rien n'est enregistré), et un message le dit quand ses filtres l'auraient caché. L'invitation tombe dès qu'elle change un filtre, replie le volet ou change de page.
 *
 * Une page qui reçoit une destination (DESTINATIONS) demande `guest(view, signature)` au moment de filtrer ; `signature` = ses filtres du moment, en texte.
 *
 * API : DESTINATIONS, open(key, id), guest(view, signature), admit(), clear(), parse(text), targetOf(element).
 */
(function (global) {
  'use strict';

  const DESTINATIONS = {
    notif: { view: 'view-administratif', tabs: { 'data-admin-tab': 'notif' }, root: '#admin-col-notif', render: () => global.renderAdministratif && global.renderAdministratif(), label: 'Notifications' },
    conv: { view: 'view-administratif', tabs: { 'data-admin-tab': 'conv' }, root: '#admin-col-conv', render: () => global.renderAdministratif && global.renderAdministratif(), label: 'Conventions' },
    install: { view: 'view-installation-fonds', tabs: {}, root: '#install-zones', render: () => global.renderInstallation && global.renderInstallation(), label: 'Installation des fonds' }
  };
  const HERE_MS = 2400;
  let current = null;   // { key, view, id, signature, outside }
  let moving = false;   // pendant open(), les clics sur la barre sont les nôtres

  const doc = () => global.document;
  const parse = value => { const m = /^([a-z]+):(\d+)$/.exec(String(value || '')); return m && DESTINATIONS[m[1]] ? { key: m[1], id: m[2] } : null; };
  const visibleView = () => { const el = doc().querySelector('.view:not(.hidden)'); return el ? el.id : ''; };
  const isCurrentTab = el => el.getAttribute('aria-selected') === 'true' || el.classList.contains('is-active');
  function nameOf(id) {
    const project = global.CoreUtils.findById((global.CoreState && global.CoreState.getTable('Projets')) || [], Number(id));
    return project ? global.CoreUtils.projectName(project, 'Ce projet') : 'Ce projet';
  }

  // Le projet invité d'une page, ou null. Un filtre changé depuis l'arrivée : la personne a repris la main, l'invitation tombe.
  function guest(view, signature) {
    if (!current || current.view !== view) return null;
    if (signature !== undefined) {
      if (current.signature === undefined) current.signature = signature;
      else if (current.signature !== signature) { current = null; return null; }
    }
    return { key: current.key, id: current.id };
  }
  // La page l'appelle quand ses filtres auraient caché le projet : il est montré quand même, et le message le dira.
  function admit() { if (current) current.outside = true; return true; }
  function clear() { current = null; }

  function mark(row) {
    row.classList.remove('is-here');
    void row.offsetWidth; // relance l'animation quand on revient deux fois de suite à la même ligne
    row.classList.add('is-here');
    global.setTimeout(() => row.classList.remove('is-here'), HERE_MS);
  }

  function open(key, id) {
    const goal = DESTINATIONS[key];
    if (!goal) return false;
    moving = true;
    current = null;
    try {
      if (visibleView() !== goal.view) {
        const tab = doc().querySelector(`.nav-btn[data-view="${goal.view}"]`);
        if (tab) tab.click(); else if (global.SuiviApp) global.SuiviApp.showView(goal.view);
      }
      Object.entries(goal.tabs).forEach(([attr, value]) => { const tab = doc().querySelector(`#${goal.view} [${attr}="${value}"]`); if (tab && !isCurrentTab(tab)) tab.click(); });
      current = { key, view: goal.view, id: String(id) };
      goal.render();
    } finally { moving = false; }
    const row = doc().querySelector(`${goal.root} [data-project-id="${String(id)}"]`);
    if (!row) { current = null; global.CoreUtils.showToast(`${nameOf(id)} n'a pas de ligne dans ${goal.label}.`, true); return false; }
    row.scrollIntoView({ block: 'center', inline: 'nearest' });
    mark(row);
    const opener = row.matches('button') ? row : row.querySelector('[data-open-project]');
    if (opener) opener.focus({ preventScroll: true });
    if (current && current.outside) global.CoreUtils.showToast(`${nameOf(id)} est affiché même si vos filtres le cachent.`);
    return true;
  }

  // La destination d'un bouton, pour le nouvel onglet : la page, ses onglets, et la ligne à montrer.
  function targetOf(element) {
    const goal = element && parse(element.getAttribute('data-goto'));
    return goal ? { view: DESTINATIONS[goal.key].view, tabs: Object.assign({}, DESTINATIONS[goal.key].tabs), goto: `${goal.key}:${goal.id}` } : null;
  }

  function onClick(event) {
    const button = event.target && event.target.closest ? event.target.closest('[data-goto]') : null;
    if (!button) return;
    const goal = parse(button.getAttribute('data-goto'));
    if (!goal) return;
    const go = () => open(goal.key, goal.id), modal = button.closest('.cp-modal');
    if (modal && global.WindowGuard) global.WindowGuard.leave(modal, go); else go();
  }
  // Changer de page soi-même : l'invitation est finie, la page quittée reprend ses propres réglages.
  function onLeave(event) {
    if (moving || !current || !event.target || !event.target.closest || !event.target.closest('.nav-btn, .hist-btn, [data-subnav]')) return;
    const goal = DESTINATIONS[current.key];
    current = null;
    global.setTimeout(() => goal.render(), 0);
  }
  doc().addEventListener('click', onLeave, true);
  doc().addEventListener('click', onClick);

  global.ProjectFocus = { DESTINATIONS, open, guest, admit, clear, parse, targetOf };
})(window);
