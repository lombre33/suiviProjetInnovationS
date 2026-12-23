/* Prolongation ou réattribution sans projet parent (14/12/2026) — ce que les pages hôtes (Contrôle de gestion, Import) en montrent ; les règles sont dans parent-check-logic.js.
 *
 * Antoine (14/12) : « j'ai un projet qui n'a que deux prolongations, et pas de projet parent renseigné ni même créé. Ça devrait être une anomalie. » Comme un doublon, c'est une anomalie posée SUR LA LIGNE du
 * projet, jamais dans un écran à part : une pastille orange « Sans parent », une phrase dans le détail, et des boutons qui ÉCRIVENT tout de suite dans Grist, sans fenêtre :
 *  - « Rattacher à X » : la ligne initiale de même nom existe déjà dans Grist, un clic la désigne comme parent ;
 *  - « Rattacher à… » : une liste de recherche (tous les projets, ceux de même nom d'abord) ; choisir un projet l'écrit ;
 *  - « Créer le projet initial » : aucune ligne initiale n'existe, elle est créée (titre complet, acronyme, programme) puis devient le parent.
 * Tout passe par `ImportHistoriquePage.fixParentNow` : une écriture de Projets par ligne, la valeur d'avant au journal, un lot annulable. Le retour est dit en toutes lettres (✓ ce qui est écrit, ✕ la raison exacte) ;
 * quand la colonne ne s'écrit pas (formule, absente), la fiche s'ouvre avec sa raison à côté : seul cas où le widget ne peut vraiment pas écrire.
 * Les pages appellent flagHtml / noteHtml / actionsHtml à leur dessin ; la lecture est synchrone (les projets sont déjà en mémoire) et mémorisée.
 */
(function (global) {
  'use strict';

  const PC = () => global.ParentCheck;
  const esc = value => (global.CoreUtils ? global.CoreUtils.escapeHtml(value) : String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[ch])));
  const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
  const short = (value, max) => { const text = String(value == null ? '' : value); return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text; };
  const MAX_OPTIONS = 30;
  const store = { cache: null, busy: false, pop: null, toast: null };
  let layer = null, toastTimer = null;

  // --- Lecture (synchrone, mémorisée) -------------------------------------------------------------------------------
  const poolOf = () => (global.CoreState && typeof global.CoreState.getTable === 'function' && global.CoreState.getTable('Projets')) || [];
  function read() {
    const rows = poolOf(), last = rows.length ? rows[rows.length - 1] : null, cache = store.cache;
    if (cache && !cache.stale && cache.rows === rows && cache.len === rows.length && cache.last === last) return cache;
    const list = PC() ? PC().orphans(rows) : [];
    store.cache = { rows, len: rows.length, last, stale: false, list, byId: new Map(list.map(item => [item.id, item])) };
    return store.cache;
  }
  const orphanOf = id => read().byId.get(Number(id)) || null;
  const firstOf = ids => (ids || []).map(Number).find(id => id > 0 && read().byId.has(id)) || 0;
  const count = () => read().list.length;
  // Les lignes de Grist d'un dossier de l'import : celle qui lui est rapprochée, ses lignes rattachées et, quand le rapprochement reste à trancher (plusieurs lignes de même nom : le cas de deux prolongations sans
  // parent), toutes les candidates ; chacune qui est sans parent compte.
  const idsOfRow = row => Array.from(new Set([row && row.target && row.target.id, row && row.match && row.match.projectId]
    .concat(((row && row.rattach && row.rattach.lines) || []).map(line => line.id), ((row && row.match && row.match.candidates) || []).map(item => item.id || item.projectId), ((row && row.sameName) || []).map(item => item.id))
    .map(Number).filter(id => id > 0)));

  // --- Ce que les pages hôtes posent sur leurs lignes -----------------------------------------------------------------
  // La pastille : orange (c'est une anomalie), trois mots au plus ; la phrase du détail dit le reste.
  function flagHtml(id, cls) {
    const item = orphanOf(id);
    if (!item) return '';
    return `<span class="${esc(cls || '')} pc-flag" title="${esc(`${item.typeLabel} sans projet parent : aucun projet n'est renseigné comme parent de « ${item.name} ».`)}">Sans parent</span>`;
  }
  const noteHtml = (id, bare) => { const item = orphanOf(id); return item ? PC().note(item, bare) : ''; };
  // Les boutons, à poser dans la colonne « où corriger » : le geste principal d'abord (rattacher à la ligne initiale de même nom, sinon créer le projet initial), puis la liste de recherche.
  function actionsHtml(id, cls) {
    const item = orphanOf(id);
    if (!item) return '';
    const ids = item.group.join(','), many = item.group.length > 1, c = esc(cls || 'pc-btn');
    const who = many ? `les ${item.group.length} lignes` : 'cette ligne';
    const lead = item.initials[0];
    const main = lead
      ? `<button type="button" class="${c} is-main" data-pc-attach="${ids}|${lead.id}" title="${esc(`Écrit « ${lead.name} » comme projet parent de ${who} (lot annulable dans l'import).`)}">Rattacher à ${esc(short(lead.name, 24))}</button>`
      : `<button type="button" class="${c} is-main" data-pc-create="${ids}" title="${esc(`Crée le projet initial « ${item.title || item.name} » (titre complet, acronyme et programme de ${who}) puis le désigne comme parent (lot annulable dans l'import).`)}">Créer le projet initial</button>`;
    const pick = `<button type="button" class="${c}" data-pc-pick="${ids}" aria-haspopup="listbox" aria-expanded="false" title="Choisis dans la liste le projet qui devient le parent de ${esc(who)} : il est écrit tout de suite.">Rattacher à…</button>`;
    return `<span class="pc-acts" data-pc-acts="${ids}">${main}${pick}</span>`;
  }
  // Une ligne de plus sous un dossier de l'import dont le projet de Grist est sans parent : la phrase et les boutons, visibles d'office (jamais un avertissement sans geste).
  function rowHtml(row, colspan) {
    const id = firstOf(idsOfRow(row));
    if (!id) return '';
    return `<tr class="ih-tr pc-tr" data-pc-row="${esc(row.key)}"><td class="s1 pc-gutter"></td><td colspan="${colspan}" class="pc-wrap"><div class="pc-block">${flagHtml(id, 'pc-chip')}<span class="pc-txt">${noteHtml(id)}</span>${actionsHtml(id, 'pc-btn')}</div></td></tr>`;
  }

  // --- Le retour d'un geste ------------------------------------------------------------------------------------------
  function ensureLayer() {
    if (layer && layer.isConnected) return layer;
    layer = global.document.createElement('div');
    layer.id = 'pc-layer';
    global.document.body.appendChild(layer);
    return layer;
  }
  function drawToast() {
    const host = ensureLayer();
    host.querySelector('[data-pc-toast]')?.remove();
    const t = store.toast;
    if (!t) return;
    const el = global.document.createElement('div');
    el.className = `pc-toast${t.failed ? ' is-bad' : ''}`;
    el.setAttribute('data-pc-toast', ''); el.setAttribute('role', t.failed ? 'alert' : 'status');
    el.innerHTML = `<span>${esc(t.text)}</span>${t.projectId ? `<button type="button" class="pc-btn" data-pc-fiche="${esc(t.projectId)}" title="La colonne ne s'écrit pas depuis le widget : ouvre la fiche pour la renseigner.">Ouvrir la fiche</button>` : ''}<button type="button" class="pc-link" data-pc-close>Fermer</button>`;
    host.appendChild(el);
  }
  function toast(text, failed, projectId) {
    store.toast = { text, failed: !!failed, projectId: projectId || 0 };
    clearTimeout(toastTimer);
    if (!failed) toastTimer = setTimeout(() => { store.toast = null; drawToast(); }, 14000);
    drawToast();
  }
  // Le retour est dit à côté du bouton (il ne disparaît pas avec la page qui se redessine) ET dans l'avis : ✓ ce qui est écrit, ✕ la raison exacte.
  async function run(button, spec, busy) {
    if (store.busy) return;
    const page = global.ImportHistoriquePage;
    if (!page || typeof page.fixParentNow !== 'function') { toast('✕ Non écrit : l\'import n\'est pas disponible ici.', true); return; }
    store.busy = true; closePop();
    const label = button ? button.textContent : '';
    if (button) { global.CoreUtils.greyOut(button, 'Écriture en cours'); button.textContent = busy; }
    let outcome = { ok: false, message: 'Écriture impossible.' };
    try { outcome = await page.fixParentNow(spec); } catch (err) { console.warn('Projet parent : écriture impossible :', err); outcome = { ok: false, message: (err && err.message) || 'Écriture impossible.' }; }
    store.busy = false;
    if (store.cache) store.cache.stale = true;
    if (!outcome.ok) {
      if (button && button.isConnected) { global.CoreUtils.greyOut(button, ''); button.textContent = 'Réessayer'; }
      toast(`✕ Non écrit : ${outcome.message}`, true, outcome.cannotWrite ? (spec.ids || [])[0] : 0);
      return;
    }
    if (button && button.isConnected) { global.CoreUtils.greyOut(button, ''); button.textContent = label; }
    // Deux lignes de même nom et de même Type ne sont des « doublons » que tant que rien ne les relie : une fois rattachées au même parent, le soupçon tombe. La liste des doublons se relit d'elle-même (sinon « Doublon ? » reste affiché jusqu'au prochain rechargement).
    const dup = global.DuplicatesUI;
    if (dup && typeof dup.load === 'function') Promise.resolve().then(() => dup.load()).catch(() => {});
    toast(outcome.message, false);
  }

  // --- « Rattacher à… » : la liste de recherche, posée par-dessus (position fixe : aucune hauteur de plus dans la page) -----------
  function popHtml() {
    const P = store.pop, rows = poolOf();
    const pt = global.CoreProjectType, needle = P.query.trim();
    const found = P.list.filter(item => !needle || (pt && pt.matches(item.row, needle, rows)));
    const shown = found.slice(0, MAX_OPTIONS);
    const options = shown.map(item => `<button type="button" class="pc-opt${item.same ? ' is-same' : ''}" role="option" data-pc-choose="${esc(P.ids.join(','))}|${item.id}" title="${esc(`Écrire « ${item.name} » comme projet parent (lot annulable dans l'import)`)}"><span class="pc-on">${esc(item.name)}</span>${item.tag ? `<small>${esc(item.tag)}</small>` : ''}${item.same ? '<small class="pc-same">même nom</small>' : ''}</button>`).join('');
    const more = found.length > shown.length ? `<p class="pc-more">${esc(plural(found.length - shown.length, 'autre projet', 'autres projets'))} : précise la recherche.</p>` : (found.length ? '' : '<p class="pc-more">Aucun projet ne correspond.</p>');
    return `<input type="search" class="pc-q" placeholder="Chercher le projet parent…" aria-label="Chercher le projet parent" autocomplete="off" value="${esc(P.query)}"><div class="pc-list" role="listbox" aria-label="Projets">${options}</div>${more}`;
  }
  function placePop(el) {
    const P = store.pop, rect = P.button.getBoundingClientRect(), width = 320;
    const left = Math.max(8, Math.min(rect.left, global.innerWidth - width - 8));
    const below = global.innerHeight - rect.bottom;
    el.style.left = `${left}px`;
    if (below >= 280 || below >= rect.top) { el.style.top = `${rect.bottom + 4}px`; el.style.bottom = ''; } else { el.style.bottom = `${global.innerHeight - rect.top + 4}px`; el.style.top = ''; }
  }
  function drawPop(keepFocus) {
    const host = ensureLayer();
    const old = host.querySelector('[data-pc-pop]');
    const hadFocus = keepFocus && old && old.contains(global.document.activeElement);
    const caret = hadFocus && old.querySelector('.pc-q') ? old.querySelector('.pc-q').selectionStart : null;
    old?.remove();
    if (!store.pop) return;
    const el = global.document.createElement('div');
    el.className = 'pc-pop'; el.setAttribute('data-pc-pop', ''); el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Choisir le projet parent');
    el.innerHTML = popHtml();
    host.appendChild(el);
    placePop(el);
    const q = el.querySelector('.pc-q');
    if (q && (!keepFocus || hadFocus)) { q.focus(); if (caret != null) { try { q.setSelectionRange(caret, caret); } catch (err) { /* champ sans sélection */ } } }
  }
  function openPop(button) {
    const ids = String(button.getAttribute('data-pc-pick') || '').split(',').map(Number).filter(Boolean);
    const list = PC() ? PC().candidates(poolOf(), ids) : [];
    closePop();
    store.pop = { ids, button, list, query: '' };
    button.setAttribute('aria-expanded', 'true');
    drawPop(false);
  }
  function closePop() {
    const P = store.pop;
    store.pop = null;
    if (P && P.button) P.button.setAttribute('aria-expanded', 'false');
    if (layer) layer.querySelector('[data-pc-pop]')?.remove();
  }

  const parseTarget = raw => { const at = String(raw || '').lastIndexOf('|'); return { ids: String(raw).slice(0, at < 0 ? undefined : at).split(',').map(Number).filter(Boolean), parentId: at < 0 ? 0 : Number(String(raw).slice(at + 1)) }; };
  function openFiche(id) {
    const row = poolOf().find(item => Number(item.id) === Number(id));
    if (row && global.ProjectModal && global.ProjectModal.open) global.ProjectModal.open(row, {});
  }

  // Les contrôles posés dans les pages hôtes : un écouteur du document, en phase de capture, pour que la ligne qui les porte (elle se déplie au clic) ne réagisse pas en même temps ; un clic ailleurs et Échap
  // referment la liste (règle des menus déroulants, `docs/ui-guidelines.md` §8).
  global.document.addEventListener('click', event => {
    const target = event.target && event.target.closest ? event.target.closest('[data-pc-attach],[data-pc-create],[data-pc-pick],[data-pc-choose],[data-pc-close],[data-pc-fiche]') : null;
    const insidePop = !!(event.target && event.target.closest && event.target.closest('[data-pc-pop]'));
    if (store.pop && !insidePop && !(target && target === store.pop.button)) closePop();
    if (!target) return;
    event.preventDefault(); event.stopPropagation();
    if (target.hasAttribute('data-pc-close')) { store.toast = null; drawToast(); }
    else if (target.hasAttribute('data-pc-fiche')) openFiche(target.getAttribute('data-pc-fiche'));
    else if (target.hasAttribute('data-pc-pick')) { if (target.disabled) return; if (store.pop && store.pop.button === target) closePop(); else openPop(target); }
    else if (target.hasAttribute('data-pc-attach')) { const t = parseTarget(target.getAttribute('data-pc-attach')); run(target, { ids: t.ids, parentId: t.parentId }, 'Rattachement…'); }
    else if (target.hasAttribute('data-pc-create')) run(target, { ids: parseTarget(target.getAttribute('data-pc-create')).ids, create: true }, 'Création…');
    else if (target.hasAttribute('data-pc-choose')) { const t = parseTarget(target.getAttribute('data-pc-choose')), opener = store.pop && store.pop.button; run(opener || target, { ids: t.ids, parentId: t.parentId }, 'Rattachement…'); }
  }, true);
  global.document.addEventListener('input', event => {
    if (!store.pop || !event.target || !event.target.classList || !event.target.classList.contains('pc-q')) return;
    store.pop.query = event.target.value;
    drawPop(true);
  });
  global.document.addEventListener('keydown', event => {
    if (!store.pop) return;
    if (event.key === 'Escape') { const opener = store.pop.button; event.preventDefault(); closePop(); if (opener && opener.isConnected && opener.focus) opener.focus(); return; }
    if (event.key === 'Enter' && event.target && event.target.classList && event.target.classList.contains('pc-q')) {
      const first = layer && layer.querySelector('[data-pc-pop] [data-pc-choose]');
      if (first) { event.preventDefault(); first.click(); }
    }
  });
  // Une écriture quelque part : la lecture est périmée et la liste ouverte n'est plus d'actualité.
  global.addEventListener('tables-refreshed', () => { if (store.cache) store.cache.stale = true; closePop(); });

  global.ParentCheckUI = {
    orphanOf, firstOf, count, idsOfRow, flagHtml, noteHtml, actionsHtml, rowHtml, state: store,
    _reset() { closePop(); Object.assign(store, { cache: null, busy: false, pop: null, toast: null }); if (layer) layer.innerHTML = ''; }
  };
})(window);
