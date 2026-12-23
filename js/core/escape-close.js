/**
 * Échap ferme la fenêtre ouverte (07/12/2026, passe de fiabilisation : le « parcours » du vrai index.html a constaté qu'aucune fenêtre du widget ne se fermait à la
 * touche Échap, alors que la checklist d'interface le demande : « Clavier : Tab, Entrée, Échap »).
 *
 * Une seule règle, pour toutes les fenêtres du widget (`.cp-modal` : fiche projet, ligne OPE, personne, poste, structure, convention…), au lieu d'un
 * écouteur par fenêtre. Échap fait exactement ce que fait le bouton × de la fenêtre (on clique sa croix : son nettoyage propre s'exécute), mais JAMAIS :
 *  - sans demander, si la personne a commencé à modifier la fenêtre (une saisie, un choix, une case : repère `data-cp-touched`) : une touche tapée par réflexe ne doit
 *    pas perdre une fiche à moitié remplie. Depuis le 17/12/2026 Échap n'est plus muet : il « clique » la croix, qui pose la question « Abandonner la saisie ? »
 *    (window-guard.js) ; « Annuler » reste un geste volontaire, sans question ;
 *  - si un calendrier ou une bulle d'aide est ouvert, ou si quelqu'un a déjà traité la touche (preventDefault) ; si une liste déroulante est ouverte dans la
 *    fenêtre, Échap la referme (elle-même, même si le focus l'a quittée) et la fenêtre reste ;
 *  - pendant une saisie accentuée (composition) ;
 *  - avec Ctrl, Alt ou Cmd enfoncés.
 * La fenêtre la plus récente (la dernière dans la page) est fermée d'abord : Échap deux fois referme une fiche ouverte depuis une autre.
 *
 * API : topModal(), closeTop(), isTouched(modal), markTouched(modal), MODAL, CLOSERS, NEUTRAL_BUTTON (testés).
 */
(function (global) {
  'use strict';

  const MODAL = '.cp-modal:not(.cp-hidden)';
  // La croix de la fenêtre ; à défaut, son bouton d'annulation / de fermeture (les fenêtres secondaires de la fiche projet ont chacune la leur).
  const CLOSERS = '[data-cp-close], [data-cp-convention-close], [data-cp-convention-7030-close], [data-cp-cancel]';
  // Ce qui, dans une fenêtre, compte comme « j'ai commencé à la modifier » en dehors des champs : un bouton d'action (retirer une pastille, cocher un interrupteur…),
  // pas les onglets ni la croix.
  const NEUTRAL_BUTTON = '[role="tab"], [data-cp-close], [data-cp-cancel], [data-cp-convention-close], [data-cp-convention-7030-close], [data-cp-tab], .cp-tab, [data-cp-prev], [data-cp-next], [data-goto], [data-cp-way], [data-cp-sibling], .help-icon, .cp-ope-head, [data-cp-abandon-keep], [data-cp-abandon-go]';
  const OPEN_LIST = '[role="listbox"]:not([hidden]), .combo-list:not([hidden]), .cp-ref-list:not(.cp-hidden)';

  const shown = el => !el.hidden && !el.classList.contains('cp-hidden') && el.getAttribute('aria-hidden') !== 'true';

  function topModal(root) {
    const all = Array.from((root || document).querySelectorAll(MODAL)).filter(shown);
    return all.length ? all[all.length - 1] : null;
  }
  function closerOf(modal) { return modal ? modal.querySelector(CLOSERS) : null; }
  function isTouched(modal) { return !!(modal && modal.hasAttribute('data-cp-touched')); }

  // Échap = la croix de la fenêtre (17/12/2026, audit M4). Une fenêtre modifiée ne se ferme plus en silence : la croix pose la question « Abandonner la saisie ? »
  // (js/core/window-guard.js), et Échap aussi puisqu'il « clique » cette croix ; une question déjà posée est refermée par Échap (« Continuer la saisie »).
  function closeTop(root) {
    const modal = topModal(root);
    const closer = closerOf(modal);
    if (!modal || !closer) return false;
    const guard = global.WindowGuard;
    if (!guard && isTouched(modal)) return false;   // sans la question, une saisie ne se ferme jamais d'une touche
    if (guard && guard.escape(modal)) return true;
    closer.click();
    return true;
  }

  // Le repère « modifiée » tombe dès que la fenêtre est refermée : la fiche projet est une seule fenêtre réutilisée (masquée, puis réaffichée), son repère ne doit pas survivre à la session.
  function setTouched(modal) {
    if (modal.hasAttribute('data-cp-touched')) return;
    modal.setAttribute('data-cp-touched', '1');
    if (typeof MutationObserver !== 'function') return;
    const observer = new MutationObserver(() => {
      if (!modal.isConnected || modal.classList.contains('cp-hidden') || modal.hidden) { modal.removeAttribute('data-cp-touched'); observer.disconnect(); }
    });
    observer.observe(modal, { attributes: true, attributeFilter: ['class', 'hidden'] });
  }

  // Seuls les gestes de la personne comptent (`isTrusted`) : en s'ouvrant, une fiche remplit ses champs et déclenche elle-même des « input » / « change » / « click »
  // programmatiques, qui ne sont pas une modification.
  function touch(event) {
    if (!event.isTrusted) return;
    const target = event.target;
    const modal = target && target.closest ? target.closest('.cp-modal') : null;
    if (!modal) return;
    if (event.type === 'click') {
      const button = target.closest('button, [role="button"], input[type="checkbox"], input[type="radio"], label');
      if (!button || button.matches(NEUTRAL_BUTTON)) return;
    }
    setTouched(modal);
  }

  // Deux temps. À la CAPTURE (avant que l'élément visé ne traite la touche) on regarde ce qui est ouvert : une liste de choix dans la fenêtre (on la referme nous-mêmes :
  // le focus a pu la quitter, plus personne ne la fermerait), un calendrier ou une bulle d'aide (leur propre code les ferme). À la remontée, on ne ferme la fenêtre que
  // si rien de tout cela n'était ouvert et si personne n'a traité la touche. Une liste ouverte + Échap = la liste se ferme, la fenêtre reste ; Échap encore = la fenêtre se ferme.
  let held = null;   // l'événement dont la touche est déjà prise (liste, calendrier, bulle)
  function hideList(list) { if (list.classList.contains('cp-ref-list')) list.classList.add('cp-hidden'); else list.hidden = true; }
  function onKeydownCapture(event) {
    if (event.key !== 'Escape' || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    const modal = topModal();
    if (!modal) return;
    if (document.querySelector('.dp-pop, .help-tooltip-bubble:not([hidden])')) { held = event; return; }
    const lists = Array.from(modal.querySelectorAll(OPEN_LIST));
    if (lists.length) { lists.forEach(hideList); held = event; }
  }
  function onKeydown(event) {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    if (held === event) { held = null; return; }
    if (!topModal()) return;
    if (closeTop()) event.preventDefault();
  }

  // Phase de capture : le repère est posé avant que la fenêtre ne traite elle-même le geste, la touche Échap est regardée avant l'élément visé.
  document.addEventListener('input', touch, true);
  document.addEventListener('change', touch, true);
  document.addEventListener('click', touch, true);
  document.addEventListener('keydown', onKeydownCapture, true);
  document.addEventListener('keydown', onKeydown);

  // Pose le repère « modifiée » à la main (pour les tests, qui ne peuvent pas produire de geste de confiance).
  function markTouched(modal) { if (modal) setTouched(modal); }

  global.EscapeClose = { MODAL, CLOSERS, NEUTRAL_BUTTON, topModal, closeTop, isTouched, markTouched };
})(window);
