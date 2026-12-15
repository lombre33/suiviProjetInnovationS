/**
 * Champ de recherche pour une longue liste de choix UNIQUE (30/11/2026, Antoine : « il me faut un champ de texte pour sélection dynamique sinon impossible à trouver »).
 *
 * Le composant « améliore » un <select> déjà dans la page : le <select> reste la source de vérité (sa valeur, ses événements `change`, ses tests), le composant ajoute
 * au-dessus un champ texte qui filtre ses options en direct. Utilisé par le panneau de revue de l'import financier (structures, programmes, tous les projets de Grist,
 * projet parent) ; FilterCombo reste, lui, le champ des FILTRES à choix multiple.
 *
 * Deux présentations, d'après l'attribut `data-ss` du <select> :
 *  - « open »   : la liste reste affichée (grande liste des projets) ; le champ filtre au-dessus.
 *  - « closed » : une seule ligne (le champ, qui montre la valeur choisie) tant qu'on n'y touche pas ; un clic, la frappe ou ↓ ouvre la liste dessous ; un clic sur
 *                 une valeur la referme.
 *
 * Comportement :
 *  - le texte tapé retient les options dont le libellé contient TOUS les mots (sans casse ni accents) : « sci po 2024 » ne garde que ce qui contient sci, po et 2024 ;
 *  - la première proposition est choisie d'office : Entrée (gérée par la page : valider) l'applique ; ↑/↓ changent de proposition ;
 *  - aucun résultat : la liste le dit, plus aucune valeur n'est choisie (la page garde Valider grisé) ;
 *  - Échap pendant une recherche l'abandonne (la valeur d'avant revient) et garde le panneau ouvert ; sans recherche, l'événement passe à la page, qui annule ;
 *  - liste « closed » : le focus quitte le champ et la liste = retour au libellé choisi, liste refermée ; les groupes (<optgroup>) sont conservés.
 *
 * Hors de l'import (15/12/2026, Antoine : « vérifier s'il reste des drop down sans champ de recherche dynamique ») : `data-ss="closed" data-ss-variant="field"` donne un champ de formulaire
 * ordinaire (le libellé choisi, une flèche, la liste en surimpression sous le champ). Cette variante se ferme aussi au clic ailleurs et à Échap (écoute sur le document, comme tout menu
 * du widget) ; `data-ss-placeholder` remplace l'invite « Taper pour chercher (N)… » ; une option `data-ss-pin` (« + Créer une personne ») reste affichée quelle que soit la recherche. Quand la page refait les options (innerHTML), `SearchSelect.reload(select)` relit la liste ; `SearchSelect.field(select, { placeholder, min })` fait tout d'un geste (champ à partir de `min` options, liste native en dessous).
 *
 * SearchSelect.enhanceAll(root) -> nombre de listes améliorées ; SearchSelect.refresh(root) : remet le libellé choisi dans le champ après un changement fait ailleurs
 * (raccourci de suggestion) ; SearchSelect.focusIn(bloc) : donne le focus au champ ; SearchSelect.MIN_OPTIONS : nombre d'options à partir duquel la page ajoute data-ss.
 * Le composant prévient la page d'un changement de hauteur par un événement `ss-layout` (qui remonte), pour qu'elle replace son panneau.
 */
(function (global) {
  'use strict';

  const MIN_OPTIONS = 10;
  const MAX_ROWS = 8;
  const norm = value => (value == null ? '' : String(value)).trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

  // Les options (groupées ou non) du <select> d'origine, dans l'ordre. L'invite (valeur vide, désactivée) n'est pas une option du choix : elle reste en tête, jamais filtrée.
  function readEntries(select) {
    const entries = [];
    let placeholder = null;
    Array.from(select.children).forEach(child => {
      if (child.tagName === 'OPTGROUP') {
        const group = { node: child, items: [] };
        Array.from(child.children).forEach(opt => group.items.push({ node: opt, value: opt.value, key: norm(opt.textContent) }));
        entries.push(group);
      } else if (child.tagName === 'OPTION') {
        if (child.value === '' && child.disabled) placeholder = child;
        else entries.push({ node: child, value: child.value, key: norm(child.textContent), pinned: child.hasAttribute('data-ss-pin') });
      }
    });
    return { entries, placeholder };
  }

  function enhance(select) {
    if (!select || select.getAttribute('data-ss-on') === '1' || !select.parentNode) return null;
    const closedMode = select.getAttribute('data-ss') === 'closed';
    const fieldMode = closedMode && select.getAttribute('data-ss-variant') === 'field';
    const { entries, placeholder } = readEntries(select);
    // Une option `data-ss-pin` (« + Créer une personne ») reste toujours affichée, hors de la recherche et du compte.
    const total = entries.reduce((n, entry) => n + (entry.items ? entry.items.length : (entry.pinned ? 0 : 1)), 0);
    if (!total) return null;
    select.setAttribute('data-ss-on', '1');

    const wrap = document.createElement('div');
    wrap.className = `ih-ss ${closedMode ? 'is-closed' : 'is-open-list'}${fieldMode ? ' is-field' : ''}`;
    const input = document.createElement('input');
    if (!select.id) select.id = `ih-ss-${Math.random().toString(36).slice(2, 8)}`;
    input.type = 'text';
    input.className = fieldMode ? 'ih-ss-input' : 'ih-in ih-big ih-ss-input';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-controls', select.id);
    input.setAttribute('aria-expanded', closedMode ? 'false' : 'true');
    if (closedMode) input.setAttribute('aria-haspopup', 'listbox');
    input.setAttribute('aria-label', `Rechercher : ${select.getAttribute('aria-label') || 'liste'}`);
    input.placeholder = select.getAttribute('data-ss-placeholder') || `Taper pour chercher (${total})…`;
    const count = document.createElement('span');
    count.className = 'ih-ss-count';
    count.setAttribute('aria-live', 'polite');
    select.parentNode.insertBefore(wrap, select);
    wrap.appendChild(input); wrap.appendChild(count); wrap.appendChild(select);
    select.classList.add('ih-ss-list');
    const baseRows = closedMode ? MAX_ROWS : Math.max(select.size || 0, 3); // lignes visibles de la liste entière ; elle se réduit aux résultats (au moins 3) pendant la recherche
    select.size = baseRows;

    // typed : une recherche est en cours (le champ contient le texte tapé) ; base : la valeur d'avant la recherche (Échap la rétablit).
    const state = { typed: false, base: '', last: '' }; // last : dernière valeur annoncée par un « change » (variante champ : un clic n'annonce jamais deux fois le même choix)
    const labelOf = () => { const opt = select.selectedIndex >= 0 ? select.options[select.selectedIndex] : null; return opt && opt.value !== '' && !opt.disabled ? opt.textContent.trim() : ''; };
    const isOpen = () => !closedMode || wrap.classList.contains('is-open');
    // Variante champ : rien n'est appliqué à la frappe ni aux flèches (la page réagit au « change » : elle ne doit pas changer de vue à chaque lettre) ; seul Entrée ou un clic sur une valeur choisit.
    // `state.base` garde la valeur d'avant l'ouverture : fermer sans choisir (Échap, clic ailleurs) la rétablit.
    const setOpen = open => {
      const opening = open && fieldMode && !wrap.classList.contains('is-open');
      if (opening) { state.base = select.value; state.last = select.value; }
      wrap.classList.toggle('is-open', open); input.setAttribute('aria-expanded', String(open || !closedMode));
      if (opening) place();
    };
    // Variante champ : la liste s'ouvre SOUS le champ ; sans la place dessous (champ en bas d'une fenêtre ou de l'écran) et avec plus de place dessus, elle s'ouvre vers le haut (classe is-up).
    // La place se mesure dans la zone réellement visible : l'écran, et chaque conteneur qui défile ou rogne (corps d'une fenêtre).
    function place() {
      wrap.classList.remove('is-up');
      const list = select.getBoundingClientRect(), field = wrap.getBoundingClientRect();
      if (!list.height) return;
      let top = 0, bottom = global.innerHeight;
      for (let el = wrap.parentElement; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
        const overflow = global.getComputedStyle(el).overflowY;
        if (overflow === 'auto' || overflow === 'scroll' || overflow === 'hidden') { const box = el.getBoundingClientRect(); top = Math.max(top, box.top); bottom = Math.min(bottom, box.bottom); }
      }
      const below = bottom - field.bottom, above = field.top - top;
      if (list.height + 8 > below && above > below) wrap.classList.add('is-up');
    }
    const layout = () => wrap.dispatchEvent(new Event('ss-layout', { bubbles: true }));
    const fireChange = () => select.dispatchEvent(new Event('change', { bubbles: true }));
    // Choisit `value` ; une valeur vide choisit l'invite (liste fermée) ou rien du tout (jamais la ligne « Aucun résultat »).
    const setValue = value => {
      select.value = value;
      const now = select.selectedIndex >= 0 ? select.options[select.selectedIndex] : null;
      if (now && (now.value !== value || (value === '' && !placeholder))) select.selectedIndex = -1;
    };

    // Remet dans le <select> les options qui correspondent (groupes conservés) ; renvoie les valeurs affichées.
    function render(query) {
      const words = norm(query).split(/\s+/).filter(Boolean);
      const keep = item => words.every(word => item.key.includes(word));
      const shown = [];
      while (select.firstChild) select.removeChild(select.firstChild);
      if (placeholder) select.appendChild(placeholder);
      entries.forEach(entry => {
        if (entry.items) {
          const items = entry.items.filter(keep);
          if (!items.length) return;
          while (entry.node.firstChild) entry.node.removeChild(entry.node.firstChild);
          items.forEach(item => { entry.node.appendChild(item.node); shown.push(item.value); });
          select.appendChild(entry.node);
        } else if (entry.pinned) select.appendChild(entry.node);
        else if (keep(entry)) { select.appendChild(entry.node); shown.push(entry.value); }
      });
      if (words.length && !shown.length) {
        const none = document.createElement('option');
        none.disabled = true; none.value = ''; none.className = 'ih-ss-none';
        none.textContent = `Aucun résultat pour « ${query.trim()} »`;
        select.appendChild(none);
      }
      select.size = Math.max(3, Math.min(baseRows, select.options.length));
      count.textContent = words.length ? `${shown.length} sur ${total}` : '';
      return shown;
    }
    // Liste entière, plus de recherche : le champ montre le libellé choisi (liste « closed ») ou reste vide (liste « open »).
    function endSearch(value) {
      render('');
      setValue(value);
      state.typed = false;
      input.value = closedMode ? labelOf() : '';
      count.textContent = '';
    }

    function onType() {
      if (!state.typed) { state.typed = true; if (!fieldMode) state.base = select.value; }
      const before = select.value;
      const shown = render(input.value);
      const target = norm(input.value) ? (shown.length ? shown[0] : '') : (shown.includes(before) ? before : '');
      if (closedMode) setOpen(true); // (avant le choix : la variante champ y relève la valeur d'avant)
      setValue(target);
      if (target !== before && !fieldMode) fireChange();
      layout();
    }
    function abandon() { // Échap pendant une recherche
      const before = select.value, back = state.base;
      endSearch(back);
      if (closedMode) setOpen(false);
      if (!fieldMode && select.value !== before) fireChange();
      layout();
    }
    // Variante champ : Entrée choisit la valeur surlignée (un seul « change »), ferme la liste et garde le focus dans le champ.
    function commit() {
      const value = select.value;
      if (!value) return;
      endSearch(value);
      setOpen(false);
      if (value !== state.last) fireChange();
      layout();
    }
    // Montre la valeur choisie dans la liste qui vient de s'ouvrir.
    function reveal() {
      const opt = select.selectedIndex >= 0 ? select.options[select.selectedIndex] : null;
      if (opt && select.scrollTop + select.clientHeight < opt.offsetTop + opt.offsetHeight) select.scrollTop = opt.offsetTop;
    }
    function move(step) {
      const options = Array.from(select.options).filter(opt => !opt.disabled && opt.value !== '' && !opt.hidden);
      if (!options.length) return;
      const index = options.findIndex(opt => opt.value === select.value);
      const next = options[index < 0 ? (step > 0 ? 0 : options.length - 1) : (index + step + options.length) % options.length];
      setValue(next.value);
      if (fieldMode) { /* rien n'est appliqué avant Entrée ou un clic */ } else {
        if (closedMode && !state.typed) input.value = next.textContent.trim();
        fireChange();
      }
      const top = next.offsetTop, bottom = top + next.offsetHeight;
      if (select.scrollTop > top) select.scrollTop = top; else if (select.scrollTop + select.clientHeight < bottom) select.scrollTop = bottom - select.clientHeight;
    }

    input.value = closedMode ? labelOf() : '';
    if (closedMode) { setOpen(false); select.size = Math.max(3, Math.min(baseRows, select.options.length)); } // (une liste de trois valeurs n'occupe pas huit lignes)
    if (fieldMode) {
      // Le libellé choisi est sélectionné à l'arrivée dans le champ : la première lettre tapée le remplace par la recherche (comme les filtres, FilterCombo).
      let justFocused = false;
      input.addEventListener('focus', () => { justFocused = true; if (input.select) input.select(); });
      input.addEventListener('mouseup', event => { if (justFocused) { justFocused = false; event.preventDefault(); } }); // le relâchement de la souris ne désélectionne pas
    }

    input.addEventListener('click', () => { if (closedMode && !isOpen()) { setOpen(true); layout(); if (fieldMode) reveal(); } });
    input.addEventListener('input', onType);
    input.addEventListener('keydown', event => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        if (!isOpen()) { setOpen(true); layout(); if (fieldMode) reveal(); }
        move(event.key === 'ArrowDown' ? 1 : -1);
      } else if (event.key === 'Escape' && state.typed) {
        event.preventDefault(); event.stopPropagation();
        abandon();
      } else if (event.key === 'Escape' && fieldMode && isOpen()) {
        event.preventDefault(); event.stopPropagation();
        wrap.__ssClose();
      } else if (event.key === 'Enter' && fieldMode && isOpen()) {
        event.preventDefault(); event.stopPropagation();
        commit();
      }
    });
    if (closedMode) {
      // Un clic sur une valeur de la liste ouverte la referme et rend le focus au champ ; la barre de défilement n'est pas une valeur.
      select.addEventListener('click', event => {
        if (event.target && event.target.tagName === 'OPTION' && !event.target.disabled) {
          const picked = fieldMode ? event.target.value : select.value;
          endSearch(picked); setOpen(false); input.focus({ preventScroll: true });
          if (fieldMode && picked !== state.last) fireChange(); // (le navigateur l'a déjà annoncé au relâchement de la souris ; sans lui, on l'annonce ici)
          layout();
        }
      });
      select.addEventListener('change', () => { state.last = select.value; });
      // Le focus quitte le champ ET la liste : retour au libellé choisi, liste refermée (le temps de laisser le focus se poser).
      wrap.addEventListener('focusout', () => {
        setTimeout(() => { if (!wrap.contains(document.activeElement) && isOpen()) { endSearch(fieldMode ? state.base : select.value); setOpen(false); layout(); } }, 0);
      });
    }
    wrap.__ssRefresh = () => { if (closedMode && !state.typed) input.value = labelOf(); };
    // destroy : toutes les options reviennent, même au milieu d'une recherche — SAUF si la page a déjà refait les options (innerHTML) : ses options à elle ne sont pas touchées.
    const owned = new Set();
    if (placeholder) owned.add(placeholder);
    entries.forEach(entry => { owned.add(entry.node); (entry.items || []).forEach(item => owned.add(item.node)); });
    wrap.__ssReset = () => {
      const children = Array.from(select.children);
      if (!children.length || children.some(child => !owned.has(child) && !child.classList.contains('ih-ss-none'))) return;
      render('');
    };
    // Fermeture de l'extérieur (clic ailleurs, Échap) : la recherche en cours est abandonnée, le libellé choisi revient, la liste se referme.
    wrap.__ssClose = () => {
      if (!closedMode || !isOpen()) return;
      const before = select.value;
      endSearch(fieldMode || state.typed ? state.base : select.value);
      setOpen(false);
      if (!fieldMode && select.value !== before) fireChange();
      layout();
    };
    if (fieldMode) wireDocument();
    return { wrap, input, select };
  }

  // Une seule écoute pour toute la page (clic en capture + Échap), comme les autres menus : un clic ailleurs ou Échap referme toute liste de la variante champ ouverte qui ne le contient pas,
  // même si le focus n'a pas bougé (Safari ne donne pas le focus aux boutons). Les panneaux de l'import ne sont pas touchés (leur Échap annule l'édition, leur liste se ferme au départ du focus).
  let documentWired = false;
  function wireDocument() {
    if (documentWired) return;
    documentWired = true;
    // Seule la variante champ écoute le document : les listes fermées du panneau de l'import gardent leur fermeture au départ du focus (un clic sur « Valider » ne doit pas défaire la recherche avant d'être traité).
    const openOnes = () => Array.from(document.querySelectorAll('.ih-ss.is-field.is-open'));
    const outside = event => openOnes().forEach(wrap => { if (!wrap.contains(event.target) && wrap.__ssClose) wrap.__ssClose(); });
    document.addEventListener('mousedown', outside, true);
    document.addEventListener('click', outside, true);
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      openOnes().forEach(wrap => { if (wrap.__ssClose) wrap.__ssClose(); });
    });
  }

  // Défait l'amélioration : le <select> reprend sa place telle qu'il était (valeur gardée), sans le champ.
  function destroy(select) {
    if (!select || select.getAttribute('data-ss-on') !== '1') return;
    const wrap = select.closest('.ih-ss');
    if (wrap && wrap.parentNode) {
      const value = select.value;
      if (wrap.__ssReset) wrap.__ssReset();
      if (Array.from(select.options).some(opt => opt.value === value)) select.value = value;
      wrap.parentNode.insertBefore(select, wrap);
      wrap.remove();
      if (Array.from(select.options).some(opt => opt.value === value)) select.value = value;
    }
    select.removeAttribute('data-ss-on');
    select.classList.remove('ih-ss-list');
    select.removeAttribute('size');
  }

  // La page a refait les options du <select> (innerHTML) : on défait l'amélioration et on la refait sur les nouvelles options (la valeur choisie est gardée).
  function reload(select) {
    if (!select) return null;
    destroy(select);
    return enhance(select);
  }

  // Raccourci des pages hors import : fait de ce <select> un champ de recherche (variante champ) s'il compte au moins `min` options (défaut : MIN_OPTIONS), le laisse natif sinon ;
  // à rappeler après chaque refonte des options. `placeholder` : l'invite du champ vide.
  function field(select, opts) {
    if (!select) return null;
    const options = opts || {};
    const min = options.min == null ? MIN_OPTIONS : options.min;
    destroy(select);
    if (select.options.length < min) return null;
    select.setAttribute('data-ss', 'closed');
    select.setAttribute('data-ss-variant', 'field');
    if (options.placeholder) select.setAttribute('data-ss-placeholder', options.placeholder);
    return enhance(select);
  }

  function enhanceAll(root) {
    if (!root || !root.querySelectorAll) return 0;
    let n = 0;
    root.querySelectorAll('select[data-ss]').forEach(select => { if (enhance(select)) n += 1; });
    return n;
  }
  function refresh(root) {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll('.ih-ss').forEach(wrap => { if (wrap.__ssRefresh) wrap.__ssRefresh(); });
  }
  // Donne le focus au champ de la liste visible dans ce bloc ; renvoie vrai si un champ l'a pris.
  function focusIn(root) {
    if (!root || !root.querySelector) return false;
    const input = root.querySelector('.ih-ss-input');
    if (!input || input.closest('[hidden]')) return false;
    input.focus({ preventScroll: true });
    return true;
  }

  global.SearchSelect = { enhance, enhanceAll, reload, destroy, field, refresh, focusIn, MIN_OPTIONS };
}(window));
