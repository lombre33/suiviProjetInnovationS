/**
 * « Où en est-il » : l'avancement d'un projet en une ligne, en tête de sa fiche, et le passage au projet précédent / suivant (23/12/2026, audit des parcours validé par Antoine).
 *
 * Avant : situer un projet (instance, notification, convention, installation, OPE) demandait 9 clics et 4 saisies sur 4 pages. Ici : cinq étapes, dans l'ordre du dossier ; un clic sur une étape
 * mène à sa ligne (js/core/project-focus.js) ou à l'onglet de la fiche qui la porte.
 *
 * Règles (avis du fil expert métier, 23/12/2026) :
 *  - VERT = validé, rien d'autre : une séance passée, une notification signée, une convention signée, une ligne disponible, une OPE présente dans le DERNIER envoi d'UB Invest ;
 *  - ORANGE = un N° d'OPE saisi dans Grist et absent du dernier envoi, rien d'autre (Antoine, 23/12/2026 : « ce n'est pas du tout censé arriver, sauf erreur de saisie sur UB Invest ») ; la page Finance V2 dit pareil ;
 *  - tout le reste est gris (« en cours », « pas commencé », une ligne sans numéro) : ni un écart, ni une modification ;
 *  - deux étapes parlent d'argent installé et ne se contredisent pas parce qu'elles disent d'où elles viennent : « Installation » est suivie à la main dans Grist, « OPE » est lue dans l'envoi ;
 *  - aucun montant ici, jamais un engagé ou un payé « du projet ».
 * Les étapes se lisent par les fonctions des pages (AdministratifStages, InstallationLogic, DashboardLogic) : jamais une seconde règle.
 *
 * API : steps(project), mount(modal), show(modal, record, options), siblings(id), setClock(fn), lastSend (testés).
 */
(function (global) {
  'use strict';

  const U = () => global.CoreUtils;
  const esc = value => U().escapeHtml(value);
  const table = name => (global.CoreState && global.CoreState.getTable(name)) || [];
  const refId = value => { const raw = Array.isArray(value) ? value.filter(item => item !== 'L')[0] : (value && typeof value === 'object' ? value.id ?? value.rowId : value); const id = Number(raw); return Number.isFinite(id) && id > 0 ? id : 0; };
  let clock = () => new Date();

  const ORDER = ['instance', 'notif', 'conv', 'install', 'ope'];
  // Mots courts des étapes, dans l'ordre des volets des pages (un de plus ou de moins dans une page se voit dans tests/suite-ou-en-est-il.js).
  const NOTIF = ['Infos saisies', 'En relecture', 'Prête pour CTO', 'Complète', 'En signature VP', 'Signée', 'Transmise', 'Archivée'];
  const CONV = ['En rédaction', 'En relecture', 'En signature', 'Signée', 'En cours'];
  const INSTALL = ['Ligne à créer', 'En attente DF', 'OPE disponible', 'Projet en cours', 'Reliquats', 'Clôturé'];
  const NOTIF_DONE = 5, CONV_DONE = 3, INSTALL_DONE = 2;

  // --- Le dernier envoi d'UB Invest : les N° d'OPE qu'il porte ---------------------------------------------------------------------------------
  // Lu une fois, au premier projet qui a un N° d'OPE, par la même fonction que le Contrôle de gestion ; relu après un import et au bout de dix minutes (le script peut avoir tourné entre-temps).
  const lastSend = { ttlMs: 600000, keys: null, at: 0, pending: null, failed: false, reset() { this.keys = null; this.at = 0; this.pending = null; this.failed = false; } };
  const opeKey = value => global.DashboardLogic.opeKey(value);
  function readLastSend() {
    if (lastSend.pending) return lastSend.pending;
    if (lastSend.keys && Date.now() - lastSend.at < lastSend.ttlMs) return null;
    if (!global.DashboardLogic || !global.CoreGrist || !global.CoreGrist.gristInstance) return null;
    lastSend.pending = Promise.all([global.CoreGrist.getTable('Import_Financements'), Promise.resolve(global.CoreGrist.getTable('Import_Lots')).catch(() => [])])
      .then(([rows, lots]) => { lastSend.keys = new Set(global.DashboardLogic.exportLinesRaw(rows || [], lots || []).map(line => opeKey(line.N_OPE)).filter(Boolean)); lastSend.failed = false; })
      .catch(() => { lastSend.failed = true; if (!lastSend.keys) lastSend.keys = new Set(); })
      .then(() => { lastSend.at = Date.now(); lastSend.pending = null; });
    return lastSend.pending;
  }

  // --- Les cinq étapes ------------------------------------------------------------------------------------------------------------------------
  // { key, name, text, state: 'done' | 'now' | 'none', title, goto | tab } : `goto` = la ligne dans une autre page, `tab` = un onglet de la fiche ; ni l'un ni l'autre = rien à ouvrir.
  const hidden = (name, id, word) => { const h = global.CoreAccess ? global.CoreAccess.unresolvedRef(name, id, word) : null; return h ? { text: 'Non lisible', state: 'none', title: h.title || h.label } : null; };

  function instanceStep(project) {
    const id = refId(project.Instance_ratachee), step = { key: 'instance', name: 'Instance', tab: 'dates' };
    if (!id) return Object.assign(step, { text: 'À choisir', state: 'none', title: 'Aucune instance rattachée' });
    const row = U().findById(table('Suivi_Instance'), id);
    if (!row) return Object.assign(step, hidden('Suivi_Instance', id, 'Instance') || { text: 'Introuvable', state: 'none', title: 'Cette instance n\'existe plus dans Grist' });
    const full = U().trimmed(row.Nom || row.name), now = clock(), iso = U().gristDateToInput(row.date);
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12).toISOString().slice(0, 10), day = iso ? iso.split('-').reverse().join('/') : '';
    const past = !!iso && iso <= today;
    return Object.assign(step, { text: full.split(' - ')[0] || 'Sans nom', state: past ? 'done' : 'now', title: `${full.split(' - ')[0]}${day ? `, ${past ? 'passée' : 'à venir'} le ${day}` : ''}` });
  }
  function notifStep(project) {
    const S = global.AdministratifStages;
    if (!S || U().tableAbsent('Notifications')) return null;   // table retirée du document : l'étape n'existe plus
    const at = S.notif(project.id), step = { key: 'notif', name: 'Notification' };
    if (at < 0) return Object.assign(step, { text: 'Pas commencée', state: 'none', title: `Aucune notification en cours pour ce projet${global.CoreAccess ? global.CoreAccess.missingRowNote('Notifications') : ''}` });
    return Object.assign(step, { text: NOTIF[at], state: at >= NOTIF_DONE ? 'done' : 'now', title: NOTIF[at], goto: `notif:${project.id}` });
  }
  function convStep(project) {
    const S = global.AdministratifStages, step = { key: 'conv', name: 'Convention' };
    if (!S) return null;
    if (!S.needsConvention(project)) return Object.assign(step, { text: 'Sans reversement', state: 'none', title: 'Pas de convention de reversement pour ce projet', tab: 'conventions' });
    const at = S.conv(project);
    if (at < 0) return Object.assign(step, { text: 'À rédiger', state: 'none', title: 'Convention prévue, pas encore commencée', tab: 'conventions' });
    return Object.assign(step, { text: CONV[at], state: at >= CONV_DONE ? 'done' : 'now', title: CONV[at], goto: `conv:${project.id}` });
  }
  function installStep(project) {
    const L = global.InstallationLogic, step = { key: 'install', name: 'Installation', goto: `install:${project.id}` };
    if (!L) return null;
    const at = L.rawJalonIndex(project), source = ' (suivi à la main dans Grist)';
    if (at < 0) return Object.assign(step, { text: 'Pas commencée', state: 'none', title: `Aucune étape saisie${source}` });
    const word = at === 0 && L.zoneForProject(project) === 'prolongation' ? 'Ligne à prolonger' : INSTALL[at];
    return Object.assign(step, { text: word, state: at >= INSTALL_DONE ? 'done' : 'now', title: word + source });
  }
  function opeStep(project) {
    const ids = global.CoreOpes ? global.CoreOpes.ligneIds(project) : [refId(project.Ligne_OPE)].filter(Boolean), step = { key: 'ope', name: 'OPE · UB Invest', tab: 'budget' };
    if (!ids.length) return Object.assign(step, { text: 'Aucune ligne', state: 'none', title: 'Aucune ligne OPE rattachée à ce projet' });
    const rows = ids.map(id => U().findById(table('Lignes_OPE'), id));
    if (rows.every(row => !row)) return Object.assign(step, hidden('Lignes_OPE', ids[0], 'Ligne OPE') || { text: 'Introuvable', state: 'none', title: 'Cette ligne OPE n\'existe plus dans Grist' });
    const codes = rows.map(row => U().trimmed(row && row.N_OPE)), known = codes.filter(Boolean), many = ids.length > 1;
    if (!known.length) return Object.assign(step, { text: many ? `${ids.length} sans numéro` : 'Sans numéro', state: 'none', title: 'Le N° d\'OPE n\'est pas encore saisi' });
    const short = many ? `${ids.length} OPE` : known[0];
    if (!lastSend.keys) return Object.assign(step, { text: short, state: 'none', title: `${known.join(', ')} : lecture du dernier envoi d'UB Invest…`, reading: true });
    if (lastSend.failed && !lastSend.keys.size) return Object.assign(step, { text: short, state: 'none', title: `${known.join(', ')} : le dernier envoi d'UB Invest n'a pas pu être lu` });
    const found = known.filter(code => lastSend.keys.has(opeKey(code)));
    if (found.length === ids.length) return Object.assign(step, { text: short, state: 'done', title: `${known.join(', ')} : dans le dernier envoi d'UB Invest` });
    const absent = known.filter(code => !found.includes(code));
    return Object.assign(step, { text: many ? `${found.length} sur ${ids.length} dans l'envoi` : 'Pas dans l\'envoi', state: absent.length ? 'warn' : 'none',
      title: absent.length ? `${absent.join(', ')} : N° saisi dans Grist, pas dans le dernier envoi d'UB Invest : à vérifier` : `${known.join(', ')} dans l'envoi, ${ids.length - known.length} ligne sans numéro` });
  }
  const READERS = { instance: instanceStep, notif: notifStep, conv: convStep, install: installStep, ope: opeStep };
  const steps = project => ORDER.map(key => READERS[key](project)).filter(Boolean);

  // --- Le projet précédent / suivant : l'ordre de la page d'où la fiche a été ouverte ----------------------------------------------------------
  const attrs = () => ((global.CoreCopy && global.CoreCopy.PROJECT_REFS) || '[data-open-project]').split(',').map(part => part.trim().replace(/^\[|\]$/g, ''));
  function siblings(id) {
    const view = global.document.querySelector('.view:not(.hidden)');
    if (!view) return [];
    const names = attrs(), seen = new Set();
    view.querySelectorAll(names.map(name => `[${name}]`).concat('.project-card[data-project-id]').join(',')).forEach(el => {
      if (!el.getClientRects().length) return; // un volet replié, une ligne masquée : pas dans la liste
      const own = names.map(name => el.getAttribute(name)).find(Boolean) || el.getAttribute('data-project-id');
      if (/^\d+$/.test(own || '')) seen.add(own);
    });
    const list = Array.from(seen).filter(own => U().findById(table('Projets'), Number(own)));
    return list.length > 1 && list.includes(String(id)) ? list : [];
  }

  // --- Dans la fiche --------------------------------------------------------------------------------------------------------------------------
  const TICK = '<svg viewBox="0 0 12 12" width="8" height="8" aria-hidden="true"><path d="M2 6.4 4.8 9 10 3.4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const STATE_WORD = { done: 'fait', now: 'en cours', none: 'pas commencé', warn: 'à vérifier' };
  const stepHtml = step => {
    const inner = `<i class="cp-way-dot" aria-hidden="true">${step.state === 'done' ? TICK : ''}</i><span class="cp-way-name">${esc(step.name)}</span><span class="cp-way-text">${esc(step.text)}</span>`;
    const said = `class="cp-way-step is-${step.state}" data-way-step="${step.key}" title="${esc(`${step.name} : ${step.title}`)}" aria-label="${esc(`${step.name}, ${STATE_WORD[step.state]} : ${step.title}`)}"`;
    if (step.goto) return `<button type="button" ${said} data-goto="${esc(step.goto)}">${inner}</button>`;
    return step.tab ? `<button type="button" ${said} data-cp-way="${esc(step.tab)}">${inner}</button>` : `<span ${said} role="note">${inner}</span>`;
  };
  function draw(modal) {
    const bar = modal.querySelector('[data-cp-way-bar]'), record = modal._projectRecord;
    if (!bar || !record) return;
    const list = steps(U().findById(table('Projets'), Number(record.id)) || record);
    bar.style.setProperty('--n', list.length);
    bar.innerHTML = list.map(stepHtml).join('');
    if (!list.some(step => step.key === 'ope' && /\d/.test(step.text))) return;
    const reading = readLastSend();
    if (reading) reading.then(() => { if (modal.isConnected && modal._projectRecord === record && !bar.hidden) draw(modal); });
  }
  function drawSiblings(modal) {
    const box = modal.querySelector('[data-cp-siblings]'), list = modal._siblings || [], at = list.indexOf(String(modal._projectRecord && modal._projectRecord.id));
    box.hidden = at < 0;
    if (at < 0) return;
    box.querySelector('.cp-sib-count').textContent = `${at + 1} sur ${list.length}`;
    const focused = box.contains(global.document.activeElement);
    [[-1, 'précédent', 'Premier'], [1, 'suivant', 'Dernier']].forEach(([delta, word, end]) => {
      const button = box.querySelector(`[data-cp-sibling="${delta}"]`), other = list[at + delta], project = other && U().findById(table('Projets'), Number(other));
      U().greyOut(button, '');
      button.title = project ? `Projet ${word} : ${U().projectName(project, 'sans nom')}` : '';
      button.setAttribute('aria-label', button.title || `Projet ${word}`);
      if (!project) U().greyOut(button, `${end} projet de la liste`);
    });
    // Arrivé au bout au clavier : le bouton grisé perd le focus, l'autre le prend.
    if (focused && !box.contains(global.document.activeElement)) { const live = box.querySelector('[data-cp-sibling]:not(:disabled)'); if (live) live.focus(); }
  }

  // Le squelette, posé une fois par la fiche projet : la ligne sous le titre, les deux flèches à côté.
  const BAR = '<div class="cp-way" data-cp-way-bar role="group" aria-label="Où en est le projet" hidden></div>';
  const ARROWS = '<span class="cp-siblings" data-cp-siblings role="group" aria-label="Autres projets de la liste" hidden>' +
    '<button type="button" data-cp-sibling="-1"><span aria-hidden="true">‹</span></button><span class="cp-sib-count"></span><button type="button" data-cp-sibling="1"><span aria-hidden="true">›</span></button></span>';
  function mount(modal) {
    modal.addEventListener('click', event => {
      const target = event.target && event.target.closest ? event.target : null;
      const tab = target && target.closest('[data-cp-way]');
      if (tab) { modal._setActiveTab(tab.getAttribute('data-cp-way')); return; }
      const arrow = target && target.closest('[data-cp-sibling]');
      if (!arrow || arrow.disabled) return;
      const list = modal._siblings || [], next = list[list.indexOf(String(modal._projectRecord.id)) + Number(arrow.dataset.cpSibling)];
      const project = next && U().findById(table('Projets'), Number(next));
      if (project) global.WindowGuard.leave(modal, () => global.ProjectModal.open(project, { tab: modal.dataset.activeTab, siblings: list }), { stay: true });
    });
  }
  // À chaque ouverture. En création : ni ligne, ni flèches (il n'y a encore rien à situer).
  function show(modal, record, options) {
    modal.querySelector('[data-cp-way-bar]').hidden = !record;
    modal._siblings = record ? ((options && options.siblings) || siblings(record.id)) : [];
    // La fenêtre peut rester ouverte d'un projet à l'autre : son nom (lecteur d'écran) suit son titre.
    modal.querySelector('.cp-box').setAttribute('aria-label', modal.querySelector('.cp-head h2').textContent);
    if (record) draw(modal);
    drawSiblings(modal);
  }
  global.addEventListener('tables-refreshed', event => { const source = event && event.detail && event.detail.source; if (source === 'import' || source === 'undo') lastSend.at = 0; });

  global.ProjectWay = { ORDER, NOTIF, CONV, INSTALL, BAR, ARROWS, steps, siblings, mount, show, lastSend, setClock(fn) { clock = typeof fn === 'function' ? fn : () => new Date(); } };
})(window);
