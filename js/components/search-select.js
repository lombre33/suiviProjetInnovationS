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
        else entries.push({ node: child, value: child.value, key: norm(child.textContent) });
      }
    });
    return { entries, placeholder };
  }

  function enhance(select) {
    if (!select || select.getAttribute('data-ss-on') === '1' || !select.parentNode) return null;
    const closedMode = select.getAttribute('data-ss') === 'closed';
    const { entries, placeholder } = readEntries(select);
    const total = entries.reduce((n, entry) => n + (entry.items ? entry.items.length : 1), 0);
    if (!total) return null;
    select.setAttribute('data-ss-on', '1');

    const wrap = document.createElement('div');
    wrap.className = `ih-ss ${closedMode ? 'is-closed' : 'is-open-list'}`;
    const input = document.createElement('input');
    if (!select.id) select.id = `ih-ss-${Math.random().toString(36).slice(2, 8)}`;
    input.type = 'text';
    input.className = 'ih-in ih-big ih-ss-input';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-controls', select.id);
    input.setAttribute('aria-expanded', closedMode ? 'false' : 'true');
    input.setAttribute('aria-label', `Rechercher : ${select.getAttribute('aria-label') || 'liste'}`);
    input.placeholder = `Taper pour chercher (${total})…`;
    const count = document.createElement('span');
    count.className = 'ih-ss-count';
    count.setAttribute('aria-live', 'polite');
    select.parentNode.insertBefore(wrap, select);
    wrap.appendChild(input); wrap.appendChild(count); wrap.appendChild(select);
    select.classList.add('ih-ss-list');
    const baseRows = closedMode ? MAX_ROWS : Math.max(select.size || 0, 3); // lignes visibles de la liste entière ; elle se réduit aux résultats (au moins 3) pendant la recherche
    select.size = baseRows;

    // typed : une recherche est en cours (le champ contient le texte tapé) ; base : la valeur d'avant la recherche (Échap la rétablit).
    const state = { typed: false, base: '' };
    const labelOf = () => { const opt = select.selectedIndex >= 0 ? select.options[select.selectedIndex] : null; return opt && opt.value !== '' && !opt.disabled ? opt.textContent.trim() : ''; };
    const isOpen = () => !closedMode || wrap.classList.contains('is-open');
    const setOpen = open => { wrap.classList.toggle('is-open', open); input.setAttribute('aria-expanded', String(open || !closedMode)); };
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
        } else if (keep(entry)) { select.appendChild(entry.node); shown.push(entry.value); }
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
      if (!state.typed) { state.typed = true; state.base = select.value; }
      const before = select.value;
      const shown = render(input.value);
      const target = norm(input.value) ? (shown.length ? shown[0] : '') : (shown.includes(before) ? before : '');
      setValue(target);
      if (target !== before) fireChange();
      if (closedMode) setOpen(true);
      layout();
    }
    function abandon() { // Échap pendant une recherche
      const before = select.value, back = state.base;
      endSearch(back);
      if (closedMode) setOpen(false);
      if (select.value !== before) fireChange();
      layout();
    }
    function move(step) {
      const options = Array.from(select.options).filter(opt => !opt.disabled && opt.value !== '' && !opt.hidden);
      if (!options.length) return;
      const index = options.findIndex(opt => opt.value === select.value);
      const next = options[index < 0 ? (step > 0 ? 0 : options.length - 1) : (index + step + options.length) % options.length];
      setValue(next.value);
      if (closedMode && !state.typed) input.value = next.textContent.trim();
      fireChange();
      const top = next.offsetTop, bottom = top + next.offsetHeight;
      if (select.scrollTop > top) select.scrollTop = top; else if (select.scrollTop + select.clientHeight < bottom) select.scrollTop = bottom - select.clientHeight;
    }

    input.value = closedMode ? labelOf() : '';
    if (closedMode) setOpen(false);

    input.addEventListener('click', () => { if (closedMode && !isOpen()) { setOpen(true); layout(); } });
    input.addEventListener('input', onType);
    input.addEventListener('keydown', event => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        if (!isOpen()) { setOpen(true); layout(); }
        move(event.key === 'ArrowDown' ? 1 : -1);
      } else if (event.key === 'Escape' && state.typed) {
        event.preventDefault(); event.stopPropagation();
        abandon();
      }
    });
    if (closedMode) {
      // Un clic sur une valeur de la liste ouverte la referme et rend le focus au champ ; la barre de défilement n'est pas une valeur.
      select.addEventListener('click', event => {
        if (event.target && event.target.tagName === 'OPTION' && !event.target.disabled) { endSearch(select.value); setOpen(false); input.focus({ preventScroll: true }); layout(); }
      });
      // Le focus quitte le champ ET la liste : retour au libellé choisi, liste refermée (le temps de laisser le focus se poser).
      wrap.addEventListener('focusout', () => {
        setTimeout(() => { if (!wrap.contains(document.activeElement) && isOpen()) { endSearch(select.value); setOpen(false); layout(); } }, 0);
      });
    }
    wrap.__ssRefresh = () => { if (closedMode && !state.typed) input.value = labelOf(); };
    return { wrap, input, select };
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

  global.SearchSelect = { enhance, enhanceAll, refresh, focusIn, MIN_OPTIONS };
}(window));
