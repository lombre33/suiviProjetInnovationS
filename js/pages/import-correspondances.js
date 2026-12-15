/**
 * Correspondances retenues (04/12/2026) — la fenêtre « Correspondances » de la review ; les règles sont dans import-correspondances-logic.js.
 *
 * Un volet sur le côté (comme le formulaire du script), ouvert depuis ⋯ Outils : rien dans la barre, aucune ligne de plus. Il liste ce que l'import sait déjà (« SPARK » = « SPARK-Bordeaux »), d'où
 * cela vient (retenue dans Grist, déduite des projets déjà reliés, choisie dans cette séance), et laisse la changer ou l'oublier. Les changements sont des choix du brouillon (annulables avec Ctrl+Z) ;
 * rien n'est écrit dans Grist avant « Écrire ».
 */
(function (global) {
  'use strict';

  let hooks = null;
  const C = () => global.ImportCorrespondances;
  const esc = value => (global.CoreUtils ? global.CoreUtils.escapeHtml(value) : String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[ch])));
  const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;

  function install(h) { const before = hooks; hooks = h; return before; } // (renvoie les rappels d'avant : un test les remet en place)
  const state = () => (hooks ? hooks.state() : null);
  const info = () => { const s = state(); return s && s.table && s.table.correspondances ? s.table.correspondances : null; };
  const count = () => { const i = info(); return i ? i.count : 0; };

  // La liste de Grist d'une nature : [{ id, label }].
  function options(kind) {
    const s = state(), K = C().kindOf(kind);
    return K && s && s.table ? K.list(s.table.ctx).map(item => ({ id: item.id, label: K.shown(item) })) : [];
  }

  const SEARCH_MIN = global.SearchSelect ? global.SearchSelect.MIN_OPTIONS : 10;
  const SOURCE = {
    grist: m => 'retenue dans Grist',
    deduit: m => `déduite de ${plural(m.from || 0, 'projet déjà relié', 'projets déjà reliés')} (rien d'écrit)`,
    choix: () => 'choisie dans cette séance : écrite à « Écrire »',
    modifie: () => 'modifiée : écrite à « Écrire »',
    oublie: () => 'oubliée : retirée de Grist à « Écrire »'
  };

  function rowHtml(m) {
    const key = `${m.kind}|${m.n}`, forgotten = m.source === 'oublie';
    const used = m.used ? ` · <span title="Combien de fois ce nom revient dans le fichier d\'UB Invest chargé">${m.used} fois dans UB Invest</span>` : '';
    // Les listes de Grist (structures, instances, programmes) comptent des dizaines de lignes : à partir de SEARCH_MIN valeurs, un champ de recherche (SearchSelect, variante champ ; 15/12/2026).
    const list = forgotten ? [] : options(m.kind), ss = list.length >= SEARCH_MIN ? ' data-ss="closed" data-ss-variant="field"' : '';
    const choose = forgotten ? `<span class="ih-co-to">${esc(m.targetLabel)}</span>`
      : `<select class="ih-co-select"${ss} data-ih-co-set="${esc(key)}" aria-label="Élément de Grist pour « ${esc(m.raw)} »">${list.map(o => `<option value="${o.id}"${o.id === m.targetId ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`;
    const act = forgotten
      ? `<button type="button" class="ih-linkbtn" data-ih-co-undo="${esc(key)}">Rétablir</button>`
      : `<button type="button" class="ih-linkbtn" data-ih-co-forget="${esc(key)}" title="Ce nom d'UB Invest ne sera plus rapproché de cet élément : la question sera reposée">Oublier</button>`;
    return `<li class="ih-co-row${forgotten ? ' is-forgotten' : ''}${m.pendingWrite ? ' is-pending' : ''}" data-ih-co-row="${esc(key)}"><span class="ih-co-kind">${esc(m.kindLabel)}</span>`
      + `<span class="ih-co-from" title="Le nom dans UB Invest">« ${esc(m.raw)} »</span><span class="ih-co-arrow" aria-hidden="true">=</span>${choose}`
      + `<small class="ih-co-src is-${m.source}">${esc(SOURCE[m.source](m))}${used}</small>${act}</li>`;
  }

  // Le contenu du volet. `box` est la fonction de la page qui dessine un volet (titre, résumé, contenu).
  function boxHtml(box) {
    const i = info();
    if (!i) return '';
    const summary = i.count ? plural(i.count, 'retenue', 'retenues') + (i.pending ? ` · ${i.pending} à écrire` : '') : 'aucune';
    const body = `<p class="ih-co-intro">Les noms qu'UB Invest donne à tes programmes, structures, instances et grands programmes (financeurs). Une correspondance est retenue dans la colonne « Noms UB Invest » de l'élément de Grist (créée à « Écrire », modifiable dans Grist) : le nom est reconnu à tous les imports suivants, sans question.</p>`
      + (i.list.length ? `<ul class="ih-co-list">${i.list.map(rowHtml).join('')}</ul>` : '<p class="ih-muted">Aucune correspondance pour l\'instant. Quand tu corriges toutes les cases d\'un même nom d\'UB Invest vers le même élément de Grist (« SPARK » → « SPARK-Bordeaux »), elle est retenue.</p>');
    return box('correspondances', 'Correspondances retenues', summary, body, false);
  }
  // L'entrée du menu ⋯ Outils.
  function menuItem(item) {
    const i = info();
    return i ? item('data-ih-open-box="correspondances"', 'Correspondances', i.count ? `${i.count}${i.pending ? ` · ${i.pending} à écrire` : ''}` : '') : '';
  }

  function change(kind, n, apply) {
    const s = state(), key = C().overrideKey(kind, n), label = `correspondance « ${n} »`;
    hooks.recordChoices(label, () => { apply(s.edits, key); return true; });
    hooks.recompute(); hooks.render();
  }
  function onClick(event) {
    if (!hooks || !event.target.closest) return false;
    const forget = event.target.closest('[data-ih-co-forget]'), undo = event.target.closest('[data-ih-co-undo]');
    if (!forget && !undo) return !!event.target.closest('.ih-co-list');
    const [kind, ...rest] = String((forget || undo).getAttribute(forget ? 'data-ih-co-forget' : 'data-ih-co-undo')).split('|');
    change(kind, rest.join('|'), (edits, key) => { if (forget) edits.set(key, C().FORGET); else edits.delete(key); });
    return true;
  }
  function onChange(event) {
    if (!hooks || !event.target.matches || !event.target.matches('[data-ih-co-set]')) return false;
    const [kind, ...rest] = String(event.target.getAttribute('data-ih-co-set')).split('|'), n = rest.join('|'), id = event.target.value, i = info();
    const current = i && i.list.find(m => m.kind === kind && m.n === n);
    change(kind, n, (edits, key) => { if (current && String(current.targetId) === String(id)) return; edits.set(key, String(id)); });
    return true;
  }

  // Après chaque rendu de la page : les listes longues du volet deviennent des champs de recherche (le <select> reste la source de vérité).
  function afterRender(root) {
    const list = root && root.querySelector && root.querySelector('.ih-co-list');
    if (list && global.SearchSelect) global.SearchSelect.enhanceAll(list);
  }

  global.ImportCorrespondancesUI = { install, boxHtml, menuItem, onClick, onChange, count, info, afterRender };
})(window);
