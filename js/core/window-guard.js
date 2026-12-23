/**
 * Base commune des fenêtres (17/12/2026, audit approfondi M4 : « aucune des sept fenêtres ne retient Tab, Échap ne dit rien après une saisie, la croix perd la saisie
 * sans question, la fiche projet n'a pas de focus à l'ouverture »).
 *
 * Une seule règle pour toutes les fenêtres du widget (`.cp-modal` : fiche projet, ligne OPE, personne, poste, structure, avis de convention), au lieu d'un code par fenêtre :
 *  1. Tab reste dans la fenêtre du dessus : Tab sur le dernier élément revient au premier, Maj+Tab sur le premier va au dernier, un focus resté derrière rentre dans la fenêtre.
 *     Un calendrier ou une autre fenêtre (visionneuse de pièce jointe…) qui a le focus garde sa propre touche Tab.
 *  2. À l'ouverture, le focus entre dans la fenêtre (sa boîte, sauf si un champ l'a déjà pris) ; à la fermeture, il retourne à ce qui l'a ouverte.
 *  3. La croix et Échap posent LA MÊME question quand la personne a commencé à saisir (repère `data-cp-touched` d'EscapeClose) : « Abandonner la saisie ? » avec deux
 *     boutons, « Continuer la saisie » (par défaut) et « Abandonner ». Le pied de la fenêtre est remplacé par la question (rien ne se recouvre, la hauteur ne change pas),
 *     le reste de la fenêtre ne répond plus tant que la question est posée. Échap pendant la question = « Continuer la saisie ». « Annuler » reste un geste explicite
 *     (le bouton dit ce qu'il fait) : il ferme sans question.
 *  4. Exception : la création d'un projet garde sa saisie en brouillon (project-draft-ui) ; si le brouillon est gardé quelque part, la fermeture est déjà sûre et ne demande rien.
 *
 * Hors périmètre : les fenêtres qui ne sont pas des `.cp-modal` (visionneuse PDF, dialogue de doublons, fenêtres de l'import, tiroir d'alertes).
 *
 * API : requestClose(modal), questionOpen(modal), dismissQuestion(modal), abandon(modal), needsQuestion(modal), tabbables(modal), escape(modal) (testés).
 */
(function (global) {
  'use strict';

  const TABBABLE = 'a[href], button, input, select, textarea, summary, [tabindex]';
  const OTHER_DIALOG = '[role=dialog], [role=alertdialog], [aria-modal=true]';

  const EC = () => global.EscapeClose;
  const isShown = modal => modal.isConnected && !modal.hidden && !modal.classList.contains('cp-hidden');
  const boxOf = modal => modal.querySelector('.cp-box') || modal;
  const questionOf = modal => (modal ? modal.querySelector('.cp-abandon') : null);

  // --- Éléments qu'on peut atteindre à Tab dans une fenêtre ---------------------------------------------------------------------------------------------
  function tabbables(root) {
    return Array.from(root.querySelectorAll(TABBABLE)).filter(el => {
      if (el.disabled || el.closest('[inert], [hidden], .cp-hidden')) return false;
      if (el.tagName === 'INPUT' && el.type === 'hidden') return false;
      if (el.tagName === 'A' && !el.hasAttribute('href')) return false;
      const index = el.getAttribute('tabindex');
      if (index !== null && Number(index) < 0) return false;
      const style = global.getComputedStyle(el);
      if (style.visibility === 'hidden' || style.display === 'none') return false;
      return el.getClientRects().length > 0;
    });
  }

  function focusOn(el) { try { el.focus({ preventScroll: true }); } catch (err) { /* un élément qui ne prend pas le focus : la boîte le garde */ } }

  // --- 1. Tab reste dans la fenêtre ---------------------------------------------------------------------------------------------------------------------
  function onTab(event) {
    if (event.key !== 'Tab' || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
    const ec = EC();
    const modal = ec ? ec.topModal() : null;
    if (!modal) return;
    watch(modal);
    const active = document.activeElement;
    // Un calendrier, une visionneuse ou toute autre fenêtre qui a le focus et n'est pas dans cette fenêtre garde sa propre touche Tab.
    if (active && active.closest) {
      const other = active.closest(OTHER_DIALOG);
      if (other && !modal.contains(other) && other !== modal) return;
    }
    const list = tabbables(modal);
    const box = boxOf(modal);
    if (!list.length) { event.preventDefault(); box.setAttribute('tabindex', '-1'); focusOn(box); return; }
    const first = list[0], last = list[list.length - 1];
    const inside = !!active && modal.contains(active);
    // Un élément qui n'est pas dans la liste (une boîte, un texte qui a pris le focus au clic) : on regarde de quel côté de la liste il se trouve.
    const listed = list.includes(active);
    const afterLast = !listed && !!(last.compareDocumentPosition(active) & Node.DOCUMENT_POSITION_FOLLOWING);
    const beforeFirst = !listed && !!(first.compareDocumentPosition(active) & Node.DOCUMENT_POSITION_PRECEDING);
    if (event.shiftKey) {
      if (!inside || active === first || active === box || beforeFirst) { event.preventDefault(); focusOn(last); }
    } else if (!inside || active === last || active === box || afterLast) {
      event.preventDefault(); focusOn(first);
    }
  }

  // --- 2. Focus à l'ouverture, rendu à la fermeture ------------------------------------------------------------------------------------------------------
  // Celui qui avait le focus avant l'ouverture : le premier `focusin` dans la fenêtre dit d'où il vient (relatedTarget).
  function onFocusIn(event) {
    const target = event.target;
    const modal = target && target.closest ? target.closest('.cp-modal') : null;
    if (!modal) return;
    watch(modal);
    const from = event.relatedTarget;
    if (!modal._guardOpener && from && from !== document.body && from.nodeType === 1 && !modal.contains(from)) modal._guardOpener = from;
  }

  function onOpen(modal) {
    const box = boxOf(modal);
    if (!modal._guardOpener) {
      const active = document.activeElement;
      if (active && active !== document.body && !modal.contains(active)) modal._guardOpener = active;
    }
    // La boîte porte le nom de la fenêtre (son titre) : le lecteur d'écran dit où l'on arrive.
    const title = modal.querySelector('h2');
    if (title && !box.hasAttribute('aria-labelledby') && title.textContent.trim()) box.setAttribute('aria-label', title.textContent.trim());
    box.setAttribute('tabindex', '-1');
    if (!modal.contains(document.activeElement)) focusOn(box);
  }

  function onClose(modal) {
    clearQuestion(modal);
    const opener = modal._guardOpener;
    modal._guardOpener = null;
    const active = document.activeElement;
    const lost = !active || active === document.body || modal.contains(active);
    if (!lost) return;
    if (opener && opener.isConnected && opener.getClientRects().length) { focusOn(opener); return; }
    // Plus d'ouvreur (retiré de la page) : le focus retourne à la fenêtre qui reste ouverte dessous, sinon il reste où il est.
    const ec = EC();
    const below = ec ? ec.topModal() : null;
    if (below && below !== modal) { const box = boxOf(below); box.setAttribute('tabindex', '-1'); focusOn(box); }
  }

  const watched = new WeakSet();
  function sync(modal) {
    const now = isShown(modal);
    if (now === !!modal._guardShown) return;
    modal._guardShown = now;
    if (now) onOpen(modal); else onClose(modal);
  }
  function watch(modal) {
    if (!modal || watched.has(modal)) return;
    watched.add(modal);
    modal._guardShown = false;
    if (typeof MutationObserver === 'function') new MutationObserver(() => sync(modal)).observe(modal, { attributes: true, attributeFilter: ['class', 'hidden'] });
    sync(modal);
  }
  function scan(node) {
    if (!node || node.nodeType !== 1) return;
    if (node.classList.contains('cp-modal')) watch(node);
    else if (node.querySelector) node.querySelectorAll('.cp-modal').forEach(watch);
  }
  function unwatch(node) {
    if (!node || node.nodeType !== 1) return;
    const modals = node.classList.contains('cp-modal') ? [node] : (node.querySelectorAll ? Array.from(node.querySelectorAll('.cp-modal')) : []);
    modals.forEach(modal => { if (modal._guardShown) { modal._guardShown = false; onClose(modal); } });
  }

  // --- 3. La croix et Échap posent la même question --------------------------------------------------------------------------------------------------
  function questionOpen(modal) { return !!questionOf(modal); }

  // Faut-il demander ? Seulement si la fenêtre est modifiée, a une croix (les avis n'ont rien à perdre) et si la saisie n'est pas déjà gardée ailleurs (brouillon de création).
  function needsQuestion(modal) {
    const ec = EC();
    if (!modal || !ec || !ec.isTouched(modal)) return false;
    if (!modal.querySelector('[data-cp-close]')) return false;
    // Une fenêtre sans champ à remplir (formule à copier, avis) n'a pas de saisie à perdre : un clic sur « Copier » n'est pas une modification.
    if (!modal.querySelector('input:not([type="hidden"]):not([readonly]):not([disabled]), select:not([disabled]), textarea:not([readonly]):not([disabled])')) return false;
    const draft = modal._draft;
    if (draft && typeof draft.safeToClose === 'function') {
      try { if (draft.safeToClose()) return false; } catch (err) { /* un brouillon illisible ne dispense pas de demander */ }
    }
    return true;
  }

  function openQuestion(modal, closer) {
    if (questionOpen(modal)) return questionOf(modal);
    const box = boxOf(modal);
    const footer = box.querySelector(':scope > .cp-actions');
    const bar = document.createElement('div');
    bar.className = 'cp-abandon';
    bar.setAttribute('role', 'alertdialog');
    bar.setAttribute('aria-label', 'Abandonner la saisie ?');
    bar.innerHTML = '<div class="cp-abandon-text"><strong>Abandonner la saisie ?</strong><span>Ce qui est saisi ne sera pas enregistré.</span></div>' +
      '<button type="button" data-cp-abandon-keep>Continuer la saisie</button><button type="button" data-cp-abandon-go>Abandonner</button>';
    bar._from = document.activeElement && modal.contains(document.activeElement) ? document.activeElement : null;
    bar._closer = closer || modal.querySelector('[data-cp-close]');
    bar._inerted = [];
    if (footer) { bar.style.minHeight = footer.offsetHeight + 'px'; box.insertBefore(bar, footer); footer.hidden = true; bar._footer = footer; }
    else box.appendChild(bar);
    Array.from(box.children).forEach(child => {
      if (child === bar || child === footer || child.hasAttribute('inert')) return;
      child.setAttribute('inert', '');
      bar._inerted.push(child);
    });
    bar.querySelector('[data-cp-abandon-keep]').onclick = () => dismissQuestion(modal);
    bar.querySelector('[data-cp-abandon-go]').onclick = () => abandon(modal);
    focusOn(bar.querySelector('[data-cp-abandon-keep]'));
    return bar;
  }

  // Retire la question et rend à la fenêtre son pied et ses champs. `restore` : le focus retourne là où la personne écrivait.
  function clearQuestion(modal, restore) {
    const bar = questionOf(modal);
    if (!bar) return false;
    (bar._inerted || []).forEach(child => child.removeAttribute('inert'));
    if (bar._footer) bar._footer.hidden = false;
    bar.remove();
    if (restore) {
      const from = bar._from;
      if (from && from.isConnected && from.getClientRects().length) focusOn(from);
      else { const list = tabbables(modal); if (list.length) focusOn(list[0]); }
    }
    return true;
  }

  function dismissQuestion(modal) { return clearQuestion(modal, true); }

  // « Abandonner » : la fenêtre se ferme exactement comme par sa croix, sans repasser par la question.
  function abandon(modal) {
    const bar = questionOf(modal);
    const closer = (bar && bar._closer && bar._closer.isConnected && bar._closer) || modal.querySelector('[data-cp-close]');
    clearQuestion(modal, false);
    if (bar && bar._next) return pass(modal, bar._next, bar._stay);
    if (!closer) return false;
    modal._guardPass = true;
    try { closer.click(); } finally { modal._guardPass = false; }
    return true;
  }

  // Quitter la fiche pour aller ailleurs (une autre page, le projet suivant : 23/12/2026) : la même question d'abord si une saisie serait perdue, puis `next()`. `stay` : la fenêtre reste
  // ouverte, `next()` la remplit avec autre chose. Le repère « modifiée » tombe ici : il appartient à la fiche qu'on quitte.
  function pass(modal, next, stay) {
    if (!stay) {
      const closer = modal.querySelector('[data-cp-close]');
      modal._guardPass = true;
      try { if (closer) closer.click(); } finally { modal._guardPass = false; }
    }
    modal.removeAttribute('data-cp-touched');
    next();
    return true;
  }
  function leave(modal, next, options) {
    const stay = !!(options && options.stay);
    if (!needsQuestion(modal)) return pass(modal, next, stay);
    const bar = openQuestion(modal);
    bar._next = next; bar._stay = stay;
    return false;
  }

  // La croix : en capture sur le document, avant que la fenêtre ne traite elle-même le clic.
  function onClickCapture(event) {
    const closer = event.target && event.target.closest ? event.target.closest('[data-cp-close]') : null;
    if (!closer) return;
    const modal = closer.closest('.cp-modal');
    if (!modal || modal._guardPass) return;
    watch(modal);
    if (questionOpen(modal)) { event.preventDefault(); event.stopImmediatePropagation(); return; }
    if (!needsQuestion(modal)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    openQuestion(modal, closer);
  }

  // Échap : EscapeClose appelle ceci d'abord. Une question posée → « Continuer la saisie » ; sinon c'est la croix qui est « cliquée » (et qui pose, au besoin, la même question).
  function escape(modal) {
    if (!modal || !questionOpen(modal)) return false;
    dismissQuestion(modal);
    return true;
  }

  function requestClose(modal) {
    if (!modal) return false;
    if (escape(modal)) return true;
    const closer = modal.querySelector('[data-cp-close]');
    if (!closer) return false;
    closer.click();
    return true;
  }

  document.addEventListener('keydown', onTab, true);
  document.addEventListener('focusin', onFocusIn, true);
  document.addEventListener('click', onClickCapture, true);
  if (typeof MutationObserver === 'function' && document.body) {
    new MutationObserver(records => records.forEach(record => {
      record.addedNodes.forEach(scan);
      record.removedNodes.forEach(unwatch);
    })).observe(document.body, { childList: true });
    document.querySelectorAll('.cp-modal').forEach(watch);
  }

  global.WindowGuard = { requestClose, leave, questionOpen, dismissQuestion, abandon, needsQuestion, tabbables, escape, watch };
})(window);
