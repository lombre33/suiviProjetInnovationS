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
    projetsCrees: 'projetsCrees', projetsLies: 'projetsLies', opesCreees: 'opesCreees', opesCompletees: 'opesCompletees', montantsEcrits: 'montants', libellesEcrits: 'libelles', bailleursEcrits: 'bailleurs', reversesEcrits: 'reverses',
    rattaches: 'rattaches', typesQualifies: 'types', instancesRattachees: 'instances', seancesCreees: 'seances', decisionsRattachees: 'decisions', decisionsCreees: 'decisionsCreees', textesEcrits: 'textes', opesRetirees: 'retirees', correspondances: 'correspondances', grandsCrees: 'grandsCrees', programmesRenommes: 'renommes'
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
  // Le tableau choisi : seulement s'il a des lignes (une tuile à zéro n'existe pas ; un tableau vide ne s'affiche jamais, le récap par projet prend la place).
  const current = () => { const s = state(), r = recap(); return s && s.recapKey && r && r.sections[s.recapKey] && r.sections[s.recapKey].total > 0 ? s.recapKey : null; };
  // Point 17 (07/12/2026, Antoine : « c'est quand la carte apparaît décochée que les projets sont affichés ») : une tuile n'est allumée que si SON tableau est sous les yeux, c'est-à-dire le détail
  // ouvert ET ce tableau choisi ; volet replié ou récap par projet affiché : aucune tuile allumée.
  const showing = () => { const s = state(); return !!s && s.openBoxes.has('write-detail') ? current() : null; };
  const isOn = counter => !!SECTION_OF[counter] && showing() === SECTION_OF[counter];
  const tileAttrs = counter => (SECTION_OF[counter] ? ` data-ih-recap="${SECTION_OF[counter]}" aria-pressed="${isOn(counter)}"` : '');
  // Le nombre de chaque tuile est le nombre de lignes de son tableau (jamais le compteur du plan, qui compte autrement) : { compteur -> lignes }, vide quand il n'y a pas de récap.
  function totals() {
    const r = recap(), out = {};
    if (!r) return out;
    Object.keys(SECTION_OF).forEach(counter => { const sec = r.sections[SECTION_OF[counter]]; if (sec) out[counter] = sec.total; });
    return out;
  }
  // Ouvrir ou refermer le volet « Voir le détail » à la main ne refait pas la fenêtre : les tuiles suivent le contenu affiché.
  function syncTiles() {
    const doc = global.document;
    if (!doc) return;
    const on = showing();
    doc.querySelectorAll('#ih-write-modal [data-ih-recap]').forEach(tile => {
      const active = tile.getAttribute('data-ih-recap') === on;
      tile.classList.toggle('is-on', active);
      tile.setAttribute('aria-pressed', String(active));
    });
  }

  // Icône du type d'OPE (RH / Projet / Reversement, js/core/ope-type.js) à gauche d'un N° OPE : rien quand l'OPE n'a pas de type (ou n'existe pas encore dans Grist).
  const opeIcon = type => (global.OpeType && type ? global.OpeType.icon(type) : '');
  // Une cellule : texte, { t, sub, tone, title }, ou une pile de lignes (tableau de { t, sub, tone } ou de { n, tags, tone } pour les OPE).
  function item(c) {
    if (c && typeof c === 'object' && 'n' in c) return `<span class="ih-rc-line is-${c.tone || 'plain'}">${opeIcon(c.type)}<span class="ih-mono">${esc(c.n)}</span>${c.tags && c.tags.length ? ` <small>${esc(c.tags.join(' · '))}</small>` : ''}</span>`;
    if (c && typeof c === 'object') return `<span class="ih-rc-line is-${c.tone || 'plain'}"${c.title ? ` title="${esc(c.title)}"` : ''}>${c.ope ? opeIcon(c.type) : ''}${esc(c.t)}${c.sub ? ` <small>${esc(c.sub)}</small>` : ''}</span>`;
    return `<span class="ih-rc-line">${esc(c)}</span>`;
  }
  const cellHtml = c => (Array.isArray(c) ? c.map(item).join('') : item(c));
  // Une ligne = un sujet. Un sujet qui a plusieurs faits (un projet complété sur trois champs) a des lignes de continuation (`rest`) : son nom, une seule fois, couvre toutes ses lignes (rowspan).
  function rowHtml(row) {
    const cells = row.cells || row, rest = row.rest || [];
    const first = `<tr>${cells.map((c, i) => `<td${i === 0 && rest.length ? ` rowspan="${rest.length + 1}"` : ''}>${cellHtml(c)}</td>`).join('')}</tr>`;
    return first + rest.map(line => `<tr class="ih-rc-cont">${line.map(c => `<td>${cellHtml(c)}</td>`).join('')}</tr>`).join('');
  }
  function tableHtml(columns, rows, total) {
    const more = total > rows.length ? `<p class="ih-muted ih-rc-more">… et ${plural(total - rows.length, 'ligne', 'lignes')} de plus (les ${rows.length} premières sont montrées).</p>` : '';
    return `<div class="ih-rc-scroll"><table class="ih-rc-t"><thead><tr>${columns.map(col => `<th scope="col">${esc(col)}</th>`).join('')}</tr></thead><tbody>${rows.map(rowHtml).join('')}</tbody></table></div>${more}`;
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
      + '<p class="ih-rc-intro">Ce qui est ajouté ou modifié (en bleu) pour chaque projet. Clique sur une tuile pour voir l\'avant et l\'après d\'un type d\'écriture.</p>' + body + '</div>';
  }

  function onClick(event) {
    if (!hooks || !event.target.closest) return false;
    const s = state(), tile = event.target.closest('[data-ih-recap]'), back = event.target.closest('[data-ih-recap-back]');
    if (!tile && !back) return false;
    if (back) s.recapKey = null;
    else { const key = tile.getAttribute('data-ih-recap'); s.recapKey = showing() === key ? null : key; } // la tuile dont le tableau est sous les yeux le referme ; toute autre l'affiche (volet replié compris)
    s.openBoxes.add('write-detail');
    hooks.render();
    const box = global.document && global.document.querySelector('#ih-write-modal .ih-wm-detail');
    if (box && box.scrollIntoView) { try { box.scrollIntoView({ block: 'nearest' }); } catch (err) { /* anciens navigateurs */ } }
    return true;
  }

  global.ImportRecapUI = { install, detailHtml, tileAttrs, isOn, totals, syncTiles, onClick, SECTION_OF };
})(window);
