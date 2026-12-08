/**
 * Review dans les deux sens (04/12/2026) — l'affichage et les clics de la section « Dans Grist, à vérifier » ; les règles sont dans import-sens-inverse-logic.js.
 *
 * Sous le tableau (comme « Sans dossier »), les projets de Grist qui portent des OPE que l'export donne à d'autres projets, avec pour chaque OPE ce que dit l'export et deux boutons :
 * « Retirer de ce projet » ou « Elle est bien ici ». Le projet compte dans la puce « À régler » tant qu'une OPE attend un choix. Aucune ligne de plus dans la barre : la section est repliable.
 * La page d'import fournit ses outils (état, historique des choix, rendu) par `install` ; ce fichier n'écrit rien dans Grist.
 */
(function (global) {
  'use strict';

  let hooks = null;
  const S = () => global.ImportSensInverse;
  const esc = value => (global.CoreUtils ? global.CoreUtils.escapeHtml(value) : String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[ch])));
  const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
  const short = (text, max = 44) => (String(text).length > max ? String(text).slice(0, max - 1).trimEnd() + '…' : String(text));
  const norm = value => (global.ImportHistoriqueLogic ? global.ImportHistoriqueLogic.normalize(value) : String(value == null ? '' : value).toLowerCase());
  const OPEN_KEY = '__sens-inverse';

  function install(h) { hooks = h; }
  const state = () => (hooks ? hooks.state() : null);
  const info = () => { const s = state(); return s && s.table && s.table.extras && s.table.extras.projects.length ? s.table.extras : null; };
  // Projets de Grist à régler (au moins une OPE sans choix) : ils comptent dans la puce « À régler ».
  const pendingCount = () => { const i = info(); return i ? i.pending : 0; };
  const shown = () => { const s = state(), i = info(); return !!(i && s && (s.filter === 'all' || (s.filter === 'todo' && i.pending))); };
  const isOpen = i => { const s = state(); return s && s.dosOpen && s.dosOpen.has(OPEN_KEY) ? s.dosOpen.get(OPEN_KEY) : i.pending > 0; };

  function matching(i) {
    const s = state(), needle = norm(s.search || '');
    let projects = i.projects;
    if (s.filter === 'todo') projects = projects.filter(project => project.pending);
    if (!needle) return projects;
    return projects.filter(project => norm([project.label, project.name, project.typeTag, 'dans grist à vérifier', project.lines.map(line => [line.ope, line.exportNames.join(' '), line.nearProject].join(' ')).join(' ')].join(' ')).includes(needle));
  }

  function lineHtml(project, line) {
    const id = `${project.id}|${line.ligneId}`;
    const names = line.exportNames.map(name => `« ${esc(short(name))} »`).join(', ');
    const why = !line.exportNames.length ? 'UB Invest ne la cite pour aucun projet (choix posé depuis le Contrôle de gestion)'
      : (line.nearProject
        ? `UB Invest la donne à ${names}, qui ressemble au projet « ${esc(short(line.nearProject))} » de Grist`
        : `UB Invest la donne à ${names}`);
    const btn = (value, label, title) => `<button type="button" class="ih-sv-btn is-${value}${line.decision === value ? ' is-on' : ''}" data-ih-sv-do="${value}" data-ih-sv-id="${esc(id)}" aria-pressed="${line.decision === value}" title="${esc(title)}">${label}</button>`;
    const act = line.blocked
      ? `<span class="ih-sv-note" title="La colonne ${esc(line.column)} de Projets est une formule : l'OPE ne peut pas être retirée ici.">non retirable : colonne en formule</span>`
      : btn('remove', 'Retirer de ce projet', `Retire cette OPE du projet « ${project.label} » dans Grist à « Écrire » (valeur d'avant gardée, annulable avec le lot). La ligne OPE elle-même n'est pas supprimée.`)
        + btn('keep', 'Elle est bien ici', 'Rien n\'est retiré ; ce choix est gardé et le projet n\'est plus à régler pour cette OPE.');
    return `<div class="ih-sv-line ${line.decision ? `is-${line.decision}` : 'is-pend'}" data-ih-sv-line="${esc(id)}"><span class="ih-mono ih-sv-ope">${global.OpeType && line.type ? global.OpeType.icon(line.type) : ''}${esc(line.ope)}</span><small class="ih-sv-rank">OPE ${line.rank}</small><span class="ih-sv-why">${why}</span><span class="ih-sv-act">${act}</span></div>`;
  }

  function projectHtml(project) {
    const left = project.lines.filter(line => !line.decision && !line.blocked);
    const all = left.length > 1 ? `<button type="button" class="ih-sv-all" data-ih-sv-all="${project.id}" title="Retire de ce projet toutes les OPE sans choix de la liste (annulable avec Ctrl+Z)">Tout retirer</button>` : '';
    const status = project.pending ? `<span class="ih-sv-chip is-todo">${plural(project.pending, 'OPE à régler', 'OPE à régler')}</span>` : '<span class="ih-sv-chip is-ok">✓ réglé</span>';
    return `<div class="ih-sv-proj" data-ih-sv-proj="${project.id}"><div class="ih-sv-ph"><b class="ih-sv-nm" title="${esc([project.name || project.label, project.programmeLabel ? 'Programme ' + project.programmeLabel : '', project.typeTag].filter(Boolean).join(' · '))}"><button type="button" class="ih-ref" data-ih-open-project="${project.id}">${esc(project.name || project.label)}</button></b>${project.programmeLabel ? `<small class="ih-typetag" title="Programme">${esc(project.programmeLabel)}</small>` : ''}${project.typeTag ? `<small class="ih-typetag">${esc(project.typeTag)}</small>` : ''}${status}${all}</div>${project.lines.map(line => lineHtml(project, line)).join('')}</div>`;
  }

  function sectionHtml() {
    if (!shown()) return '';
    const i = info(), list = matching(i), open = isOpen(i);
    if (!list.length) return '';
    const head = `<button type="button" class="ih-sv-head" data-ih-sv-toggle aria-expanded="${open}"><span class="ih-sv-tg" aria-hidden="true">${open ? '▾' : '▸'}</span> <span class="ih-sv-chip">Dans Grist</span> <b>${plural(i.projects.length, 'projet de Grist porte', 'projets de Grist portent')} des OPE qu'UB Invest donne à d'autres projets</b>${i.pending ? ` <span class="ih-sv-chip is-todo">${plural(i.pending, 'à régler', 'à régler')}</span>` : ' <span class="ih-sv-chip is-ok">✓ réglé</span>'}</button>`;
    const body = open
      ? `<p class="ih-sv-intro">La review compare aussi Grist avec UB Invest : ces OPE sont rangées dans un projet (son titre complet, en gras) qu'UB Invest ne leur associe pas. Choisis pour chacune ; rien n'est écrit sans « Écrire », annulable avec le lot.</p>${list.map(projectHtml).join('')}`
      : '';
    return `<section class="ih-sv" data-ih-sv>${head}${body}</section>`;
  }

  // Clics (renvoie vrai quand le clic est pour nous).
  function onClick(event) {
    if (!hooks) return false;
    const s = state(), target = event.target;
    if (!target.closest) return false;
    const toggle = target.closest('[data-ih-sv-toggle]');
    if (toggle) { if (!s.dosOpen) s.dosOpen = new Map(); s.dosOpen.set(OPEN_KEY, !isOpen(info() || { pending: 0 })); hooks.render(); return true; }
    const choose = target.closest('[data-ih-sv-do]');
    if (choose) {
      const [projectId, ligneId] = String(choose.getAttribute('data-ih-sv-id')).split('|').map(Number), value = choose.getAttribute('data-ih-sv-do');
      const project = info() && info().projects.find(item => item.id === projectId), line = project && project.lines.find(item => item.ligneId === ligneId);
      if (!line) return true;
      const key = S().dropKey(projectId, ligneId);
      hooks.recordChoices(`${value === 'remove' ? 'retrait' : 'maintien'} de ${line.ope} dans « ${project.label} »`, () => { if (line.decision === value) s.edits.delete(key); else s.edits.set(key, value); return true; });
      hooks.recompute(); hooks.render();
      return true;
    }
    const all = target.closest('[data-ih-sv-all]');
    if (all) {
      const projectId = Number(all.getAttribute('data-ih-sv-all')), project = info() && info().projects.find(item => item.id === projectId);
      if (!project) return true;
      hooks.recordChoices(`retrait des OPE en trop de « ${project.label} »`, () => { project.lines.filter(line => !line.decision && !line.blocked).forEach(line => s.edits.set(S().dropKey(projectId, line.ligneId), 'remove')); return true; });
      hooks.recompute(); hooks.render();
      return true;
    }
    return !!target.closest('[data-ih-sv]'); // un clic dans la section n'ouvre aucun panneau d'édition
  }

  global.ImportSensInverseUI = { install, sectionHtml, onClick, pendingCount, info };
})(window);
