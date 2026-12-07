/**
 * Menu de l'onglet Dashboard (07/12/2026, demande d'Antoine : « accès au tableau d'import et au contrôle de gestion par un menu sous
 * le Dashboard, et on garde l'en-tête tout le temps »).
 *
 * Une flèche ▾ à côté de l'onglet Dashboard ouvre trois entrées : Dashboard, Import UB Invest (Alt+Maj+I), Contrôle de gestion (Alt+Maj+G).
 * Les deux pages cachées restent des pages à part (ImportHistoriquePage, ControlGestionPage) : le menu ne fait que les ouvrir, comme
 * leurs raccourcis. Aucune ligne de place en plus : le menu est une fenêtre flottante sous l'en-tête.
 *
 * Écouteurs posés sur le document (délégation) : le module ne dépend pas du moment où la barre est construite, et `wire()` peut être
 * rappelée sans danger.
 */
(function (global) {
  'use strict';

  const CARET_ID = 'btn-dashboard-menu';
  const MENU_ID = 'nav-dashboard-menu';
  // Entrée du menu -> page affichée quand elle est ouverte (pour marquer l'entrée en cours).
  const VIEW_OF = { dashboard: 'view-dashboard', import: 'view-import-historique', cg: 'view-controle-gestion' };

  const $ = id => document.getElementById(id);
  const items = () => Array.from(document.querySelectorAll(`#${MENU_ID} .nav-menu-item`));
  const isOpen = () => { const menu = $(MENU_ID); return !!menu && !menu.hidden; };
  const visibleView = () => { const el = document.querySelector('.view:not(.hidden)'); return el ? el.id : ''; };

  function mark() {
    const view = visibleView();
    items().forEach(item => {
      const here = VIEW_OF[item.getAttribute('data-nav-menu')] === view;
      item.classList.toggle('is-current', here);
      if (here) item.setAttribute('aria-current', 'page'); else item.removeAttribute('aria-current');
    });
  }

  function setOpen(open, focusFirst) {
    const menu = $(MENU_ID), caret = $(CARET_ID);
    if (!menu || !caret) return false;
    if (open) mark();
    menu.hidden = !open;
    caret.setAttribute('aria-expanded', String(open));
    if (open && focusFirst) { const list = items(); (list.find(item => item.classList.contains('is-current')) || list[0] || caret).focus(); }
    return true;
  }
  const open = focusFirst => setOpen(true, focusFirst);
  const close = (focusCaret) => { const done = setOpen(false); if (done && focusCaret) { const caret = $(CARET_ID); if (caret) caret.focus(); } return done; };
  const toggle = () => (isOpen() ? close() : open());

  // Ouvre la page choisie : mêmes appels que les raccourcis clavier (Alt+Maj+I, Alt+Maj+G) et le clic sur l'onglet Dashboard.
  function choose(key) {
    close();
    if (key === 'dashboard') { const tab = $('btn-dashboard'); if (tab) tab.click(); return true; }
    const page = key === 'import' ? global.ImportHistoriquePage : key === 'cg' ? global.ControlGestionPage : null;
    if (!page || typeof page.open !== 'function') { console.warn('Menu Dashboard : page indisponible :', key); return false; }
    Promise.resolve(page.open()).catch(err => console.warn('Menu Dashboard : ouverture impossible :', err && err.message));
    return true;
  }

  function move(step) {
    const list = items(); if (!list.length) return;
    const at = list.indexOf(document.activeElement);
    const next = at < 0 ? (step > 0 ? 0 : list.length - 1) : (at + step + list.length) % list.length;
    list[next].focus();
  }

  let wired = false;
  function wire() {
    if (wired) return; wired = true;
    document.addEventListener('click', event => {
      const target = event.target && event.target.closest ? event.target : null;
      if (!target) return;
      if (target.closest(`#${CARET_ID}`)) { toggle(); return; }
      const item = target.closest('.nav-menu-item');
      if (item) { choose(item.getAttribute('data-nav-menu')); return; }
      if (isOpen()) close(); // un clic ailleurs (même sur l'onglet Dashboard) referme le menu
    });
    document.addEventListener('keydown', event => {
      const caret = $(CARET_ID);
      if (!caret) return;
      if (isOpen()) {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); }
        else if (event.key === 'ArrowDown') { event.preventDefault(); move(1); }
        else if (event.key === 'ArrowUp') { event.preventDefault(); move(-1); }
        else if (event.key === 'Home') { event.preventDefault(); const list = items(); if (list[0]) list[0].focus(); }
        else if (event.key === 'End') { event.preventDefault(); const list = items(); if (list.length) list[list.length - 1].focus(); }
        else if (event.key === 'Tab') close();
      } else if (event.target === caret && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) { event.preventDefault(); open(true); }
    }, true);
  }

  global.NavMenu = { wire, open, close, toggle, isOpen, choose, mark, CARET_ID, MENU_ID };
})(window);
