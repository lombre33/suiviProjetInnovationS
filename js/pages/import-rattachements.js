/**
 * Rattachements dans le tableau de review (04/12/2026) — l'affichage et les clics ; les règles sont dans import-rattachements-logic.js.
 *
 * Maquette validée par Antoine (« un outil unifié ») : sous chaque projet de l'export qui a plusieurs lignes dans Grist, un bloc « Dans Grist · N lignes » :
 * le chef de file (celui qui porte l'export), les lignes déjà rattachées, celles à rattacher (case cochée : rien n'est écrit sans « Écrire »), celles à qualifier
 * (réattribution ou prolongation : jamais devinée). Un petit bouton sous le nom du projet plie et déplie le bloc : aucune ligne de plus dans la barre ni dans les puces.
 * La page d'import fournit ses outils (état, historique des choix, rendu) par `install` ; ce fichier n'écrit rien dans Grist.
 */
(function (global) {
  'use strict';

  let hooks = null;
  const R = () => global.ImportRattachements;
  const esc = value => (global.CoreUtils ? global.CoreUtils.escapeHtml(value) : String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[ch])));
  const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
  const NATURE_LABEL = { reattribution: 'Réattribution (montant en plus)', prolongation: 'Prolongation (même montant, plus long)' };
  const FR_NUMBER = new Intl.NumberFormat('fr-FR');
  const money = n => FR_NUMBER.format(Math.round((Number(n) || 0) * 100) / 100);
  const short = (text, max = 30) => (String(text).length > max ? String(text).slice(0, max - 1).trimEnd() + '…' : String(text));

  function install(h) { hooks = h; }
  const state = () => (hooks ? hooks.state() : null);
  const actionable = info => !!(info && (info.pending || info.todo || info.toAttach));
  // Ouvert d'office quand il y a quelque chose à faire ; replié sinon (tout est déjà rattaché).
  function isOpen(row) {
    const s = state(), info = row.rattach;
    if (!info) return false;
    if (s.dosOpen && s.dosOpen.has(row.key)) return s.dosOpen.get(row.key);
    return actionable(info);
  }
  const countLabel = info => {
    const bits = [];
    if (info.todo) bits.push(`${info.todo} à qualifier`);
    const left = info.lines.filter(line => line.role === 'toAttach').length;
    if (left) bits.push(`${left} à rattacher`);
    return bits.length ? ` · ${bits.join(' · ')}` : ' · rattachées';
  };

  // Le bouton posé sous le nom du projet : « ▾ 4 lignes dans Grist · 2 à rattacher ».
  function toggleHtml(row) {
    const info = row.rattach;
    if (!info) return '';
    const open = isOpen(row);
    return `<button type="button" class="ih-ra-toggle${actionable(info) ? ' is-todo' : ''}" data-ih-ra-toggle="${esc(row.key)}" aria-expanded="${open}" aria-label="${esc(plural(info.lines.length, 'ligne', 'lignes') + ' dans Grist' + countLabel(info))}" title="Les lignes de Projets (Grist) qui portent les N° OPE de ce projet : clic pour ${open ? 'replier' : 'déplier'}"><span class="ih-ra-tg" aria-hidden="true">${open ? '▾' : '▸'}</span> ${plural(info.lines.length, 'ligne', 'lignes')}${esc(countLabel(info))}</button>`;
  }

  // Indice sous la liste « réattribution ou prolongation ? » : ce que dit la dernière décision de l'export (jamais appliqué tout seul).
  function decisionHint(row) {
    const L = global.ImportHistoriqueLogic;
    const decisions = row.lines.flatMap(line => line.decisions || []).filter(dec => dec && dec.number);
    if (!decisions.length || !L) return '';
    const last = decisions.slice().sort((a, b) => (Number(a.date) || 0) - (Number(b.date) || 0))[decisions.length - 1];
    const kind = L.decisionKind(last);
    const when = last.date != null ? ` du ${new Date(last.date * 1000).toISOString().slice(0, 10).split('-').reverse().join('/')}` : '';
    if (kind === 're') return `Décision n° ${esc(last.number)}${when} : + ${money(last.amount)} €, comme une réattribution.`;
    if (kind === 'pro') return `Décision n° ${esc(last.number)}${when} : même montant, comme une prolongation.`;
    return '';
  }

  // Doublon de Projets (point 14, 07/12/2026) : la pastille orange et « Fusionner… » sur la ligne de Grist concernée (js/pages/duplicates-ui.js).
  const dupHtml = id => (global.DuplicatesUI && global.DuplicatesUI.groupOfProject(id) ? `${global.DuplicatesUI.flagHtml(id, 'ih-ra-chip is-warn')}${global.DuplicatesUI.mergeButtonHtml(id, 'ih-ra-merge')}${global.DuplicatesUI.dismissButtonHtml(id, 'ih-ra-dismiss')}` : '');
  // Prolongation ou réattribution sans projet parent (14/12/2026) : la pastille sur la ligne de Grist concernée ; sous le dossier, la ligne « Sans parent » porte déjà les boutons qui écrivent (js/pages/parent-check-ui.js).
  const parentChip = id => (global.ParentCheckUI ? global.ParentCheckUI.flagHtml(id, 'ih-ra-chip is-warn') : '');
  const parentActs = id => (global.ParentCheckUI && global.ParentCheckUI.orphanOf(id) ? global.ParentCheckUI.actionsHtml(id, 'ih-ra-merge') : '');
  // Les lignes de Grist montrent le TITRE COMPLET du projet (point 20, 07/12/2026) : une ligne d'en-tête, sur la même grille que les lignes, le dit (jamais « Projet » ni « Nom »).
  const nameLabel = () => (global.ImportHistoriqueLogic ? global.ImportHistoriqueLogic.NAME_LABEL : 'Titre complet');
  const colsHtml = (labels, cls) => `<div class="ih-ra-cols ${cls || ''}">${labels.map(([text, mod]) => `<span class="${mod}">${esc(text)}</span>`).join('')}</div>`;
  function lineHtml(row, info, line) {
    const key = esc(row.key);
    const first = line.role === 'chief' ? `<input type="radio" checked disabled name="ih-ra-chief-${key}" aria-label="Chef de file : ${esc(line.name)}" title="Chef de file : la ligne qui porte le projet d'UB Invest">`
      : (line.role === 'attached' || line.role === 'toAttach' || line.role === 'qualify') ? `<input type="radio" name="ih-ra-chief-${key}" data-ih-ra-chief="${key}|${line.id}" aria-label="Prendre « ${esc(line.name)} » comme chef de file" title="Prendre cette ligne comme chef de file du projet">`
        : '<span></span>';
    let state$ = '', cls = '';
    if (line.role === 'chief') state$ = '<span class="ih-ra-chip is-acc">chef de file · porte le dossier</span>';
    else if (line.role === 'attached') state$ = `<span class="ih-ra-chip is-ok">✓ déjà rattachée${line.parentId && line.parentId !== info.chiefId && line.parentName ? ' à ' + esc(short(line.parentName)) : ''}</span>`;
    else if (line.role === 'above') state$ = '<span class="ih-ra-chip">projet parent du chef de file</span>';
    else if (line.role === 'elsewhere') state$ = `<span class="ih-ra-chip is-warn" title="Cette ligne est déjà rattachée à un autre projet : rien n'est proposé.">rattachée ailleurs${line.parentName ? ' : ' + esc(short(line.parentName)) : ''}</span>`;
    else if (line.role === 'toAttach') {
      if (line.blocked) state$ = `<span class="ih-ra-chip is-warn" title="${esc(line.blocked)}">non écrite : colonne Projet parent indisponible</span>`;
      else { cls = line.checked ? 'is-pend' : ''; state$ = `<label class="ih-ra-check"><input type="checkbox" data-ih-ra-on="${key}|${line.id}"${line.checked ? ' checked' : ''}> rattachée à <b>${esc(short(info.chiefName))}</b></label>`; }
    } else if (line.role === 'qualify') {
      if (line.blocked) state$ = `<span class="ih-ra-chip is-warn" title="${esc(line.blocked)}">Type non écrit : colonne indisponible</span>`;
      else {
        cls = line.choice ? 'is-pend' : 'is-ask';
        const hint = line.choice ? '' : `<span class="ih-ra-hint">Même titre complet que son parent, Type « Projet » : réattribution ou prolongation ? ${decisionHint(row)}</span>`;
        state$ = `<select class="ih-ra-select${line.choice ? '' : ' is-todo'}" data-ih-ra-nat="${key}|${line.id}" aria-label="Nature de la ligne « ${esc(line.name)} »"><option value="">À choisir…</option>${Object.keys(NATURE_LABEL).map(value => `<option value="${value}"${line.choice === value ? ' selected' : ''}>${NATURE_LABEL[value]}</option>`).join('')}</select>${hint}`;
      }
    }
    state$ += dupHtml(line.id) + parentChip(line.id);
    const tag = line.typeTag ? `<small class="ih-typetag">${esc(line.typeTag)}</small>` : '';
    return `<div class="ih-ra-line ${cls}" data-ih-ra-line="${line.id}"><span class="ih-ra-first">${first}</span><span class="ih-ra-name"><span class="ih-ra-nm">${esc(line.name)}</span><small>${esc([line.programme, line.date].filter(Boolean).join(' · '))}</small></span>`
      + `<span class="ih-ra-type">${tag || '<span class="ih-faint">Projet</span>'}</span><span class="ih-ra-state">${state$}</span><span class="ih-ra-opes">${line.opes.length ? line.opes.map(ope => `<span class="ih-mono">${esc(ope)}</span>`).join('') : '<span class="ih-faint">aucune OPE</span>'}</span></div>`;
  }

  // La ligne du tableau qui porte le bloc, sous la ligne du projet (même principe que les réattributions regroupées).
  function rowsHtml(row, colspan) {
    const info = row.rattach;
    if (!info || !isOpen(row)) return '';
    const key = esc(row.key), left = info.lines.filter(line => line.role === 'toAttach' && !line.blocked);
    const all = left.length > 1 ? `<button type="button" class="ih-ra-all" data-ih-ra-all="${key}">${left.every(line => line.checked) ? 'Tout décocher' : 'Tout cocher'}</button>` : '';
    return `<tr class="ih-tr ih-ra-tr" data-ih-ra="${key}"><td class="s1 ih-ra-gutter"></td><td colspan="${colspan}" class="ih-ra-wrap"><div class="ih-ra-block"><div class="ih-ra-head"><b>Dans Grist · ${plural(info.lines.length, 'ligne', 'lignes')}</b><span class="ih-ra-why">La ligne qui porte le projet d'UB Invest est le chef de file ; les autres lignes qui ont ses N° OPE lui sont rattachées (Projet parent). Rien n'est écrit avant « Écrire ».</span>${all}</div>${colsHtml([['', 'ih-ra-c-first'], [nameLabel(), ''], ['Type', 'ih-ra-c-type'], ['Rattachement', ''], ['OPE', 'ih-ra-c-opes']])}${info.lines.map(line => lineHtml(row, info, line)).join('')}</div></td></tr>`;
  }

  // « Sans dossier » : sous le tableau, les lignes de Grist que l'export ne cite pas et que rien ne rattache (poste, réattribution, prolongation sans OPE ni parent). Une liste de recherche par ligne : le dossier.
  const ORPHANS_KEY = '__sans-dossier';
  const norm = value => (global.ImportHistoriqueLogic ? global.ImportHistoriqueLogic.normalize(value) : String(value == null ? '' : value).toLowerCase());
  const MORE_KEY = '__sans-dossier-plus';
  const orphanInfo = () => { const s = state(); return s && s.table && s.table.orphans && s.table.orphans.lines.length ? s.table.orphans : null; };
  const orphanCount = () => { const info = orphanInfo(); return info ? info.main.length : 0; }; // la puce Rattachements compte les postes / dérivés ; les autres lignes ne font pas de bruit
  const orphansShown = () => { const s = state(); return !!(orphanInfo() && s && (s.filter === 'all' || s.filter === 'rat')); };
  const orphansOpen = () => { const s = state(); return s && s.dosOpen && s.dosOpen.has(ORPHANS_KEY) ? s.dosOpen.get(ORPHANS_KEY) : true; };
  // La liste « autres lignes » : repliée d'office ; ouverte par la recherche (elle les retrouve), ou si un choix y a déjà été fait.
  const moreOpen = info => { const s = state(); if (norm(s.search || '')) return true; if (s.dosOpen && s.dosOpen.has(MORE_KEY)) return s.dosOpen.get(MORE_KEY); return info.more.some(line => line.pickId); };
  function matching(lines) {
    const s = state(), needle = norm(s.search || '');
    return needle ? lines.filter(line => norm([line.name, line.label, line.acronyme, line.typeTag, line.programme, line.date, 'aucune OPE', 'sans dossier'].join(' ')).includes(needle)) : lines;
  }
  function orphanRowHtml(info, line) {
    const options = info.dossiers.filter(item => item.id !== line.id).map(item => `<option value="${item.id}" title="${esc(item.name)}"${line.pickId === item.id ? ' selected' : ''}>${esc(item.name)}${item.typeTag ? ' · ' + esc(item.typeTag) : ''}${item.programme || item.date ? ' · ' + esc([item.programme, item.date].filter(Boolean).join(' · ')) : ''}</option>`).join('');
    let state$;
    if (line.blocked) state$ = `<span class="ih-ra-chip is-warn" title="${esc(line.blocked)}">non écrite : colonne Projet parent indisponible</span>`;
    else {
      const placeholder = line.declined ? 'Laissé sans dossier — rattacher à…' : 'Rattacher à… (chercher un projet)';
      const ss = info.dossiers.length >= 10 ? ' data-ss="closed"' : '';
      state$ = `<select class="ih-ra-select${line.pickId ? '' : ' is-todo'}"${ss} data-ih-ra-orphan="${line.id}" aria-label="Projet auquel rattacher « ${esc(line.name)} »"><option value=""${line.pickId ? '' : ' selected'} disabled hidden>${esc(placeholder)}</option>${options}<option value="none">Laisser sans dossier</option></select>${line.suggested ? '<span class="ih-ra-chip is-acc" title="Même nom que ce projet : proposé d\'office, à changer ou à refuser dans la liste.">proposé</span>' : ''}`;
    }
    state$ += dupHtml(line.id) + parentChip(line.id) + parentActs(line.id);
    const tag = line.typeTag ? `<small class="ih-typetag">${esc(line.typeTag)}</small>` : '<span class="ih-faint">Projet</span>';
    return `<div class="ih-ra-line ih-ra-orph ${line.pickId ? 'is-pend' : (line.primary ? 'is-ask' : '')}" data-ih-ra-orph-line="${line.id}"><span class="ih-ra-name"><span class="ih-ra-nm">${esc(line.name)}</span><small>${esc([line.programme, line.date, 'aucune OPE'].filter(Boolean).join(' · '))}</small></span><span class="ih-ra-type">${tag}</span><span class="ih-ra-state">${state$}</span></div>`;
  }
  function orphansHtml() {
    if (!orphansShown()) return '';
    const info = orphanInfo(), main = matching(info.main), more = matching(info.more), open = orphansOpen();
    if (!main.length && !more.length) return '';
    const title = info.main.length ? `<b>${plural(main.length, 'ligne qu\'UB Invest ne cite pas', 'lignes qu\'UB Invest ne cite pas')}</b>` : '<b>Aucun poste ni réattribution sans dossier</b>';
    const head = `<button type="button" class="ih-ra-orph-head" data-ih-ra-orph-toggle aria-expanded="${open}"><span class="ih-ra-tg" aria-hidden="true">${open ? '▾' : '▸'}</span> <span class="ih-ra-chip">Sans dossier</span> ${title}${info.pending ? ` <span class="ih-ra-chip is-acc">${plural(info.pending, 'rattachement à écrire', 'rattachements à écrire')}</span>` : ''}</button>`;
    let body = '';
    if (open) {
      const showMore = moreOpen(info);
      const moreHead = more.length ? `<button type="button" class="ih-ra-orph-more" data-ih-ra-more-toggle aria-expanded="${showMore}"><span class="ih-ra-tg" aria-hidden="true">${showMore ? '▾' : '▸'}</span> ${showMore ? 'Masquer' : 'Voir aussi'} ${plural(more.length, 'autre ligne sans OPE ni parent', 'autres lignes sans OPE ni parent')} <small>(tous Types : projets hors UB Invest, postes oubliés…)</small></button>` : '';
      body = `<p class="ih-ra-orph-why">Poste, ingénierie, réattribution ou prolongation sans OPE ni parent : le dashboard les affiche à 0 € sans dire à quoi elles se rattachent. Choisis le projet (le dossier) auquel chacune appartient ; rien n'est écrit avant « Écrire ».</p>${main.length || more.length ? colsHtml([[nameLabel(), ''], ['Type', 'ih-ra-c-type'], ['Rattacher à', '']], 'is-orph') : ''}${main.map(line => orphanRowHtml(info, line)).join('')}${moreHead}${showMore ? more.map(line => orphanRowHtml(info, line)).join('') : ''}`;
    }
    return `<section class="ih-ra-orphans" data-ih-ra-orphans>${head}${body}</section>`;
  }
  // Après chaque rendu : les listes de recherche du bloc (composant commun, le <select> reste la source de vérité).
  function afterRender(root) {
    const box = root && root.querySelector && root.querySelector('[data-ih-ra-orphans]');
    if (box && global.SearchSelect) global.SearchSelect.enhanceAll(box);
    // Une liste qui s'ouvre près du bas de la fenêtre se fait voir en entier (au-dessus de la barre d'écriture collée en bas).
    if (root && !root.__raLayout) { root.__raLayout = true; root.addEventListener('ss-layout', event => { const list = event.target && event.target.closest && event.target.closest('[data-ih-ra-orphans]') ? event.target.querySelector('select.ih-ss-list') : null; if (list && list.scrollIntoView && list.offsetParent) list.scrollIntoView({ block: 'nearest' }); }); }
  }

  // Clics (renvoie vrai quand le clic est pour nous) et changements de la page d'import.
  function onClick(event) {
    if (!hooks) return false;
    const s = state(), target = event.target;
    const toggle = target.closest && target.closest('[data-ih-ra-toggle]');
    if (toggle) {
      const key = toggle.getAttribute('data-ih-ra-toggle'), row = s.table && s.table.rows.find(item => item.key === key);
      if (row) { if (!s.dosOpen) s.dosOpen = new Map(); s.dosOpen.set(key, !isOpen(row)); s.editing = null; hooks.render(); }
      return true;
    }
    const orphToggle = target.closest && target.closest('[data-ih-ra-orph-toggle]');
    if (orphToggle) { if (!s.dosOpen) s.dosOpen = new Map(); s.dosOpen.set(ORPHANS_KEY, !orphansOpen()); hooks.render(); return true; }
    const moreToggle = target.closest && target.closest('[data-ih-ra-more-toggle]');
    if (moreToggle) { if (!s.dosOpen) s.dosOpen = new Map(); const info = orphanInfo(); s.dosOpen.set(MORE_KEY, !(info && moreOpen(info))); hooks.render(); return true; }
    const all = target.closest && target.closest('[data-ih-ra-all]');
    if (all) {
      const key = all.getAttribute('data-ih-ra-all'), row = s.table && s.table.rows.find(item => item.key === key);
      if (!row || !row.rattach) return true;
      const left = row.rattach.lines.filter(line => line.role === 'toAttach' && !line.blocked), on = !left.every(line => line.checked);
      hooks.recordChoices(`${on ? 'rattachement' : 'non-rattachement'} des lignes de « ${row.entry.name} »`, () => { left.forEach(line => { if (on) s.edits.delete(R().offKey(key, line.id)); else s.edits.set(R().offKey(key, line.id), 'off'); }); return true; });
      hooks.recompute(); hooks.render();
      return true;
    }
    return !!(target.closest && (target.closest('.ih-ra-block') || target.closest('[data-ih-ra-orphans]'))); // un clic dans ces blocs n'ouvre aucun panneau d'édition
  }
  function onChange(event) {
    if (!hooks) return false;
    const s = state(), target = event.target;
    const rowOf = key => s.table && s.table.rows.find(item => item.key === key);
    const split = attr => { const raw = target.getAttribute(attr) || '', at = raw.lastIndexOf('|'); return [raw.slice(0, at), Number(raw.slice(at + 1))]; };
    if (target.matches && target.matches('[data-ih-ra-on]')) {
      const [key, id] = split('data-ih-ra-on'), row = rowOf(key), line = row && row.rattach && row.rattach.lines.find(item => item.id === id);
      if (!line) return true;
      hooks.recordChoices(`${target.checked ? 'rattachement' : 'non-rattachement'} de « ${line.name} »`, () => { if (target.checked) s.edits.delete(R().offKey(key, id)); else s.edits.set(R().offKey(key, id), 'off'); return true; });
      hooks.recompute(); hooks.render();
      return true;
    }
    if (target.matches && target.matches('[data-ih-ra-nat]')) {
      const [key, id] = split('data-ih-ra-nat'), row = rowOf(key), line = row && row.rattach && row.rattach.lines.find(item => item.id === id);
      if (!line) return true;
      hooks.recordChoices(`nature de « ${line.name} »`, () => { if (target.value) s.edits.set(R().natKey(key, id), target.value); else s.edits.delete(R().natKey(key, id)); return true; });
      hooks.recompute(); hooks.render();
      return true;
    }
    if (target.matches && target.matches('[data-ih-ra-orphan]')) {
      const id = Number(target.getAttribute('data-ih-ra-orphan')), info = s.table && s.table.orphans, line = info && info.lines.find(item => item.id === id);
      if (!line) return true;
      hooks.recordChoices(target.value && target.value !== 'none' ? `rattachement de « ${line.name} » (sans dossier)` : `« ${line.name} » laissé sans dossier`, () => { if (target.value) s.edits.set(R().orphanKey(id), target.value); else s.edits.delete(R().orphanKey(id)); return true; });
      hooks.recompute(); hooks.render();
      return true;
    }
    if (target.matches && target.matches('[data-ih-ra-chief]')) {
      const [key, id] = split('data-ih-ra-chief'), row = rowOf(key), line = row && row.rattach && row.rattach.lines.find(item => item.id === id);
      if (!line) return true;
      hooks.recordChoices(`chef de file de « ${row.entry.name} » : « ${line.name} »`, () => { hooks.setDecision(key, { mode: 'project', projectId: id, confirmed: true }); return true; });
      hooks.recompute(); hooks.render();
      return true;
    }
    return false;
  }

  global.ImportRattachementsUI = { install, toggleHtml, rowsHtml, orphansHtml, orphanCount, afterRender, onClick, onChange, isOpen, actionable };
})(window);
