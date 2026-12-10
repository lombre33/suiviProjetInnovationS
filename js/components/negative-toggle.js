/**
 * Bouton « Afficher les négatifs » (Antoine, 10/12/2026 : « c'est hors reporting InnovationS, donc à part un bouton dans le filtre en haut avec les programmes, afficher ou pas ;
 * sinon on ne les affiche jamais, ni d'un côté ni de l'autre »). Il remplace la puce « N négatifs écartés », le panneau « Montants négatifs » et la ligne ④ du rapprochement : par défaut
 * AUCUNE mention des montants négatifs (attributions négatives = recettes d'autres programmes), ni côté Grist ni côté UB Invest, dans aucun total.
 *
 *  - `buttonHtml(report)` : le bouton du filtre du Dashboard (à côté des programmes), toujours là, enfoncé (bleu) quand les négatifs sont affichés ;
 *  - `chipHtml(report)` : sur les AUTRES pages Finance (sous-header, légende du contrôle de gestion), rien tant que les négatifs sont masqués ; affichés, une puce bleue pour revenir en arrière
 *    (jamais des chiffres changés sans le dire, ni sans moyen de revenir) ;
 *  - la bulle dit, au survol seulement, combien de montants négatifs et pour combien d'euros (`DashboardPage.negativesReport()`).
 * Les règles de lecture sont dans `NegativeAmounts` (js/core/negative-amounts.js) ; ce composant n'écrit rien dans Grist et ne calcule aucun total.
 */
(function (global) {
  'use strict';

  const NA = () => global.NegativeAmounts;
  const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const eur = value => (global.DashboardLogic ? global.DashboardLogic.eurExact(value) : String(value)).replace(/^-/, '−');
  const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
  const shown = () => !!NA() && NA().mode() === 'inclus';
  const report = () => (global.DashboardPage && typeof global.DashboardPage.negativesReport === 'function' ? global.DashboardPage.negativesReport() : { count: 0, total: 0, pending: false });

  // La bulle (au survol) : ce que le réglage fait, avec le compte exact.
  function titleOf(rep) {
    const n = rep && rep.count ? rep.count : 0;
    const what = rep && rep.pending && !n ? 'Les montants négatifs sont en cours de lecture' : (n ? `${plural(n, 'montant négatif', 'montants négatifs')} (${eur(rep.total)})` : 'Aucun montant négatif');
    return shown()
      ? `${what} : affichés et comptés comme tous les autres montants, partout. Clic : les masquer.`
      : `${what}. Attributions négatives = recettes d'autres programmes, hors reporting InnovationS : ni affichées ni comptées, côté Grist comme côté UB Invest. Clic : les afficher.`;
  }
  const buttonHtml = rep => `<button type="button" class="db-neg${shown() ? ' is-on' : ''}" data-neg-toggle aria-pressed="${shown() ? 'true' : 'false'}" title="${esc(titleOf(rep || report()))}">Afficher les négatifs</button>`;
  const chipHtml = rep => (shown() ? `<button type="button" class="neg-chip is-set" data-neg-toggle aria-pressed="true" title="${esc(titleOf(rep || report()))}"><span class="neg-chip-l">Négatifs affichés</span></button>` : '');

  const onDashboard = () => { const view = document.getElementById('view-dashboard'); return !!view && !view.classList.contains('hidden'); };
  // Redessine tous les emplacements : le bouton du filtre du Dashboard, la puce du sous-header (hors Dashboard : il a déjà son bouton) ; la copie de la légende du contrôle est redessinée par sa page.
  function refresh() {
    const rep = report();
    document.querySelectorAll('.db-neg-slot').forEach(slot => { slot.innerHTML = buttonHtml(rep); });
    document.querySelectorAll('.subnav-neg').forEach(slot => { slot.innerHTML = onDashboard() ? '' : chipHtml(rep); });
  }
  function toggle() {
    const next = shown() ? 'ecartes' : 'inclus';
    const done = global.SubNav && global.SubNav.setNegatifs ? global.SubNav.setNegatifs(next) : (global.DashboardPage && global.DashboardPage.setNegatifs ? global.DashboardPage.setNegatifs(next) : false);
    refresh();
    return done;
  }

  let wired = false;
  function wire() {
    if (wired) return;
    wired = true;
    document.addEventListener('click', event => {
      const target = event.target && event.target.closest ? event.target : null;
      if (target && target.closest('[data-neg-toggle]')) toggle();
    });
  }

  global.NegativeToggle = { buttonHtml, chipHtml, titleOf, refresh, toggle, wire, isShown: shown };
})(window);
