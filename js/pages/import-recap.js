/**
 * Récap de ce qui sera écrit (07/12/2026) — l'affichage dans la fenêtre « Écrire dans Grist » ; les règles sont dans import-recap-logic.js.
 *
 * Antoine : « j'aime bien les cartes pour le récap, mais au clic sur une carte ou sur les détails il faut que ce soit plus clair, en mode tableau récap : quels projets (parents ?), OPE, programme,
 * etc. ». Les tuiles restent ; « Voir le détail » ouvre le récap PAR PROJET (projet, parent, programme, ce qui change, ses OPE) et un clic sur une tuile ouvre le tableau de ce qu'elle compte, avec
 * l'avant et l'après. Rien n'est écrit ici : c'est une lecture du plan d'écriture.
 */
(function (global) {
  'use strict';

  let hooks = null;
  const esc = value => (global.CoreUtils ? global.CoreUtils.escapeHtml(value) : String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[ch])));
  const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
  // Compteur du plan -> tableau qui le détaille.
  const SECTION_OF = {
    projetsCrees: 'projetsCrees', projetsLies: 'projetsLies', opesCreees: 'opesCreees', opesCompletees: 'opesCompletees', montantsEcrits: 'montants', bailleursEcrits: 'bailleurs', reversesEcrits: 'reverses',
    rattaches: 'rattaches', typesQualifies: 'types', instancesRattachees: 'instances', seancesCreees: 'seances', textesEcrits: 'textes', opesRetirees: 'retirees', correspondances: 'correspondances', grandsCrees: 'grandsCrees', programmesRenommes: 'renommes'
  };

  function install(h) { hooks = h; }
  const state = () => (hooks ? hooks.state() : null);
  const cache = new WeakMap();
  // Le récap se déduit du tableau (recalculé à chaque correction) : calculé une fois par tableau.
  function recap() {
    const s = state();
    if (!s || !s.table || !global.ImportRecap) return null;
    if (!cache.has(s.table)) cache.set(s.table, global.ImportRecap.build(s.table));
    return cache.get(s.table);
  }
  const current = () => { const s = state(), r = recap(); return s && s.recapKey && r && r.sections[s.recapKey] ? s.recapKey : null; };
  const isOn = counter => !!SECTION_OF[counter] && current() === SECTION_OF[counter];
  const tileAttrs = counter => (SECTION_OF[counter] ? ` data-ih-recap="${SECTION_OF[counter]}" aria-pressed="${isOn(counter)}"` : '');

  // Icône du type d'OPE (RH / Projet / Reversement, js/core/ope-type.js) à gauche d'un N° OPE : rien quand l'OPE n'a pas de type (ou n'existe pas encore dans Grist).
  const opeIcon = type => (global.OpeType && type ? global.OpeType.icon(type) : '');
  // Une cellule : texte, { t, sub, tone, title }, ou une pile de lignes (tableau de { t, sub, tone } ou de { n, tags, tone } pour les OPE).
  function item(c) {
    if (c && typeof c === 'object' && 'n' in c) return `<span class="ih-rc-line is-${c.tone || 'plain'}">${opeIcon(c.type)}<span class="ih-mono">${esc(c.n)}</span>${c.tags && c.tags.length ? ` <small>${esc(c.tags.join(' · '))}</small>` : ''}</span>`;
    if (c && typeof c === 'object') return `<span class="ih-rc-line is-${c.tone || 'plain'}"${c.title ? ` title="${esc(c.title)}"` : ''}>${c.ope ? opeIcon(c.type) : ''}${esc(c.t)}${c.sub ? ` <small>${esc(c.sub)}</small>` : ''}</span>`;
    return `<span class="ih-rc-line">${esc(c)}</span>`;
  }
  const cellHtml = c => (Array.isArray(c) ? c.map(item).join('') : item(c));
  function tableHtml(columns, rows, total) {
    const more = total > rows.length ? `<p class="ih-muted ih-rc-more">… et ${plural(total - rows.length, 'ligne', 'lignes')} de plus (les ${rows.length} premières sont montrées).</p>` : '';
    return `<div class="ih-rc-scroll"><table class="ih-rc-t"><thead><tr>${columns.map(col => `<th scope="col">${esc(col)}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${(row.cells || row).map(c => `<td>${cellHtml(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${more}`;
  }

  // Le contenu du volet « Voir le détail » : le tableau d'une tuile, ou le récap par projet.
  function detailHtml() {
    const r = recap();
    if (!r) return '';
    const key = current();
    if (key) {
      const sec = r.sections[key];
      return `<div class="ih-rc" data-ih-rc="${esc(key)}"><div class="ih-rc-bar"><b>${esc(sec.title)}</b> <span class="ih-muted">${sec.total}</span><button type="button" class="ih-linkbtn" data-ih-recap-back>← Récap par projet</button></div>`
        + (sec.intro ? `<p class="ih-rc-intro">${esc(sec.intro)}</p>` : '') + tableHtml(sec.columns, sec.rows, sec.total) + '</div>';
    }
    const ov = r.overview;
    const body = ov.rows.length ? tableHtml(ov.columns, ov.rows, ov.total) : '<p class="ih-muted">Aucun projet n\'est écrit pour l\'instant.</p>';
    return `<div class="ih-rc" data-ih-rc="projets"><div class="ih-rc-bar"><b>Récap par projet</b> <span class="ih-muted">${plural(ov.total, 'projet', 'projets')}</span></div>`
      + '<p class="ih-rc-intro">Ce qui est ajouté (vert) ou modifié (bleu) pour chaque projet. Clique sur une tuile pour voir l\'avant et l\'après d\'un type d\'écriture.</p>' + body + '</div>';
  }

  function onClick(event) {
    if (!hooks || !event.target.closest) return false;
    const s = state(), tile = event.target.closest('[data-ih-recap]'), back = event.target.closest('[data-ih-recap-back]');
    if (!tile && !back) return false;
    if (back) s.recapKey = null;
    else { const key = tile.getAttribute('data-ih-recap'); s.recapKey = s.recapKey === key ? null : key; }
    s.openBoxes.add('write-detail');
    hooks.render();
    const box = global.document && global.document.querySelector('#ih-write-modal .ih-wm-detail');
    if (box && box.scrollIntoView) { try { box.scrollIntoView({ block: 'nearest' }); } catch (err) { /* anciens navigateurs */ } }
    return true;
  }

  global.ImportRecapUI = { install, detailHtml, tileAttrs, isOn, onClick, SECTION_OF };
})(window);
