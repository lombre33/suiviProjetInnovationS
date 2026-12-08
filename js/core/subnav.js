/**
 * Sous-header du Dashboard (07/12/2026, demande d'Antoine : « accès à l'import et au contrôle de gestion depuis le Dashboard, sous-header
 * horizontal comme Conventions / Notifications »).
 *
 * Une bande sous l'en-tête, visible seulement sur les pages de la famille Dashboard : Dashboard | Import UB Invest | Contrôle de
 * gestion | OPE (types des lignes OPE, 07/12/2026) | Plan d'engagement | RH (champs texte, 07/12/2026). L'en-tête reste toujours là (l'onglet « Finance » — ex-« Dashboard » — y reste allumé sur toutes ces pages). Les raccourcis Alt+Maj+I et
 * Alt+Maj+G restent. Les deux pages cachées (ImportHistoriquePage, ControlGestionPage) restent des pages à part : le sous-header ne
 * fait que les ouvrir, comme leurs raccourcis.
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

  // Montre ou cache la bande selon la page affichée et marque l'entrée en cours (aria-current).
  function sync() {
    const root = $(ROOT_ID);
    if (!root) return '';
    const key = KEY_OF_VIEW[visibleView()] || '';
    root.hidden = !key || !!INLINE[key];
    buttons().forEach(button => {
      const here = button.getAttribute('data-subnav') === key;
      button.classList.toggle('is-active', here);
      if (here) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
    });
    return key;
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
    document.addEventListener('click', event => {
      const button = event.target && event.target.closest ? event.target.closest('[data-subnav]') : null;
      if (button) go(button.getAttribute('data-subnav'));
    });
    if (typeof MutationObserver === 'function') {
      observer = new MutationObserver(sync);
      document.querySelectorAll('.view').forEach(view => observer.observe(view, { attributes: true, attributeFilter: ['class'] }));
    }
    sync();
  }

  global.SubNav = { wire, sync, go, tabsHtml, KEY_OF_VIEW, VIEW_OF_KEY };
})(window);
