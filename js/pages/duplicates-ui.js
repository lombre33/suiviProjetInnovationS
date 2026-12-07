/**
 * Doublons de Projets (point 14, 07/12/2026) — l'écran : la vue « Doublons » du Contrôle de gestion, la section de l'Import et la fenêtre de fusion.
 * Pas d'outil à part (Antoine) : la page de contrôle et l'import n'ont qu'un point d'accroche chacun ; les règles sont dans duplicates-logic.js, la suppression
 * annulable dans js/core/deletion-history.js, la détection dans js/core/structure-audit.js.
 *
 * Un écran se lit en trois temps : puces (où est le problème) → tableau (une ligne = un groupe de lignes de même projet) → « Fusionner… » / « Pas un doublon » à droite.
 * La fenêtre de fusion compare ligne par ligne : gris = inchangé, bleu = repris sur la ligne gardée, orange = choix à faire (jamais deviné). Fusionner supprime les lignes en
 * trop de Projets tout de suite, copie tout dans Historique_Suppressions, reporte les références, et se défait en un clic (Annuler, Ctrl+Z, « Annuler la fusion »).
 * Projets et OPE affichés sont cliquables (leur fiche s'ouvre par-dessus la fenêtre).
 */
(function (global) {
  'use strict';

  const DL = () => global.DuplicatesLogic;
  const DH = () => global.DeletionHistory;
  const esc = value => (global.CoreUtils ? global.CoreUtils.escapeHtml(value) : String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[ch])));
  const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
  const PARENT = 'Projet_Parent_le_cas_echeant_';
  const TAB_KEY = 'suivi.doublons.onglet';
  const TABS = [['sure', 'Quasi sûrs'], ['shell', 'Lignes vides'], ['check', 'À vérifier'], ['merged', 'Fusionnés'], ['dismissed', 'Écartés']];
  const pad = n => String(n).padStart(2, '0');

  const readTab = () => { try { const tab = global.localStorage.getItem(TAB_KEY); return TABS.some(([key]) => key === tab) ? tab : 'sure'; } catch (err) { return 'sure'; } };
  const store = { status: 'idle', error: '', result: null, input: null, groups: { open: [], dismissed: [] }, history: [], tab: readTab(), search: '', open: new Set(), helpOpen: false, modal: null, busy: '', toast: null, undo: [], importOpen: false, labels: new Map() };
  let layer = null, toastTimer = null, importHooks = null, pendingLoad = null;

  // --- Lecture -----------------------------------------------------------------------------------------------------
  function labelOfRow(row, preferred) {
    const candidates = [preferred, 'Nom', 'Acronyme', 'Projet', 'Programme', 'Libelle', 'nom_et_Prenom', 'NOM', 'Instance', 'Type'].filter(Boolean);
    for (const col of candidates) { const value = row[col]; if ((typeof value === 'string' && value.trim()) || (typeof value === 'number' && value && col !== 'id')) return String(value); }
    return '';
  }
  // Libellé des cibles de références de Projets (Programme, Instance…) : une lecture par table, jamais plus ; ce qui ne se lit pas reste « #id ».
  async function loadLabels(columns) {
    const targets = new Map();
    columns.forEach(col => { const match = /^Ref(?:List)?:(.+)$/.exec(col.type || ''); if (match && !col.isFormula && match[1] !== 'Projets' && match[1] !== 'Lignes_OPE') targets.set(match[1], col.id); });
    await Promise.all(Array.from(targets).map(async ([table, colId]) => {
      try {
        const rows = await global.CoreGrist.getTable(table);
        const shown = global.CoreGrist.refDisplay ? global.CoreGrist.refDisplay('Projets', colId) : null;
        rows.forEach(row => { const label = labelOfRow(row, shown && shown.column); if (label) store.labels.set(`${table}:${row.id}`, label); });
      } catch (err) { /* cible illisible : « #id » à la place */ }
    }));
  }
  const labelOf = (table, id) => store.labels.get(`${table}:${id}`) || '';

  function dismissedSets() { return store.history.filter(entry => entry.motif === 'écarté' && entry.status === 'Faite' && entry.modifs && entry.modifs.ids).map(entry => entry.modifs.ids); }

  async function load(quiet) {
    if (pendingLoad) return pendingLoad;
    if (!quiet || store.status !== 'ready') { store.status = 'loading'; store.error = ''; draw(); }
    pendingLoad = (async () => {
      try {
        if (!global.StructureAudit || !global.CoreGrist) throw new Error('le module de mesure n\'est pas chargé');
        const result = await global.StructureAudit.measure();
        const [history] = await Promise.all([DH().list(null, { limit: 300 }).catch(() => []), Promise.resolve()]);
        const raw = result.raw;
        const meta = raw.meta ? DH().columnsByTable(raw.meta.tables, raw.meta.columns) : new Map();
        const columns = meta.get('Projets') || [];
        await loadLabels(columns);
        store.result = result; store.history = history;
        store.input = { projets: raw.projets, lignes: raw.lignes, columns, refs: DL().countRefs(raw.incoming, raw.projets, PARENT), labelOf };
        store.groups = DL().groupsOf(result, dismissedSets());
        store.status = 'ready'; store.error = '';
      } catch (err) { store.status = 'error'; store.error = (global.CoreUtils && global.CoreUtils.failureReason ? global.CoreUtils.failureReason(err, { what: 'Lecture de Projets' }) : '') || (err && err.message) || String(err); }
      pendingLoad = null;
      draw();
    })();
    return pendingLoad;
  }

  // --- Libellés ----------------------------------------------------------------------------------------------------
  const lineOf = id => DL().describe(store.input, id);
  const nameOfGroup = group => lineOf(group.ids[0]).name || `#${group.ids[0]}`;
  const programmeOf = group => labelOf('Programmes', lineOf(group.ids[0]).programmeId) || '—';
  function pillsOf(group) {
    const word = text => text.charAt(0).toUpperCase() + text.slice(1);
    if (group.kind === 'sure') return group.signals.slice(0, 2).map(word);
    if (group.kind === 'shell') return ['Lignes vides'];
    if (group.sub === 'near') return ['Nom proche', /RH/.test(group.signals.join(' ')) ? 'OPE RH' : 'Même OPE'];
    return ['Rien en commun'];
  }
  const when = iso => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const opeIcon = ope => (global.OpeType && global.OpeType.iconFor ? global.OpeType.iconFor({ id: ope.id, code: ope.code }) : '');
  const opeButton = ope => `<button type="button" class="ih-ref dup-ope" data-dup-ope="${ope.id}" title="Ouvrir la ligne OPE ${esc(ope.code)}">${opeIcon(ope)}${esc(ope.code)}</button>`;
  const projectButton = (id, label, title) => `<button type="button" class="ih-ref" data-dup-project="${id}" title="${esc(title || `Ouvrir la fiche de ${label}`)}">${esc(label)}</button>`;

  // --- La vue (Contrôle de gestion) ---------------------------------------------------------------------------------
  const kindCount = key => store.groups.open.filter(group => group.kind === key).length;
  const mergedEntries = () => store.history.filter(entry => entry.motif === 'fusion' && entry.status === 'Faite' && entry.table === 'Projets');
  const dismissedEntries = () => store.history.filter(entry => entry.motif === 'écarté' && entry.status === 'Faite' && entry.table === 'Projets');
  const count = key => (key === 'merged' ? mergedEntries().length : (key === 'dismissed' ? dismissedEntries().length : kindCount(key)));
  const matches = text => { const needle = store.search.trim().toLowerCase(); return !needle || String(text).toLowerCase().includes(needle); };

  function chipsHtml() {
    return `<div class="dup-chips" role="group" aria-label="Filtrer les doublons">${TABS.map(([key, label]) => {
      const n = count(key), tone = key === 'merged' ? 'is-new' : (key === 'dismissed' ? 'is-same' : 'is-warn');
      return `<button type="button" class="dup-chip ${tone}${n ? '' : ' is-zero'}" data-dup-tab="${key}" aria-pressed="${store.tab === key}"><b>${n}</b>${esc(label)}</button>`;
    }).join('')}<button type="button" class="dup-q" data-dup-help aria-expanded="${store.helpOpen}" aria-label="Qu'est-ce qu'un doublon ?" title="Qu'est-ce qu'un doublon ?">?</button></div>`
      + (store.helpOpen ? '<p class="dup-help">Même nom, même Type, que « Projet parent » ne relie pas, et une OPE ou des montants en commun. Une réattribution ou une prolongation de même nom n\'est jamais un doublon.</p>' : '');
  }

  function detailHtml(group) {
    const rows = group.ids.map((id, at) => {
      const line = lineOf(id);
      const opes = line.opes.length ? line.opes.map(opeButton).join(' ') : '<span class="dup-muted">—</span>';
      const refs = line.refs.length ? line.refs.map(ref => `${esc(ref.label)} : ${ref.n}`).join(' · ') : '—';
      return `<tr><td class="${at === 0 ? 'dup-keep' : ''}">${projectButton(id, `#${id}`, `Ouvrir la fiche #${id} (${line.name})`)}</td><td>${esc(line.type)}</td><td>${opes}</td><td class="r">${line.total ? DL().money(line.total) : '—'}</td><td class="dup-muted">${refs}</td><td class="r dup-muted">${at === 0 ? 'À garder' : ''}</td></tr>`;
    }).join('');
    return `<tr class="dup-detail"><td colspan="6"><div class="dup-lines"><table><colgroup><col style="width:72px"><col style="width:104px"><col><col style="width:112px"><col style="width:192px"><col style="width:96px"></colgroup><thead><tr><th>Ligne</th><th>Type</th><th>OPE</th><th class="r">Montant</th><th>Références</th><th></th></tr></thead><tbody>${rows}</tbody></table></div></td></tr>`;
  }
  function groupRowHtml(group) {
    const open = store.open.has(group.key), name = nameOfGroup(group);
    const act = `<button type="button" class="dup-btn is-soft" data-dup-merge="${esc(group.key)}"${store.busy ? ' disabled' : ''}>Fusionner…</button><button type="button" class="dup-btn is-ghost" data-dup-dismiss="${esc(group.key)}"${store.busy ? ' disabled' : ''}>Pas un doublon</button>`;
    return `<tr class="dup-main"><td><button type="button" class="dup-chev" data-dup-toggle="${esc(group.key)}" aria-expanded="${open}" aria-label="Voir les lignes de ${esc(name)}">›</button></td><td class="dup-name">${esc(name)}</td><td class="r">${group.ids.length}</td><td class="dup-muted">${esc(programmeOf(group))}</td><td>${pillsOf(group).map(text => `<span class="dup-pill">${esc(text)}</span>`).join('')}</td><td><div class="dup-act">${act}</div></td></tr>${open ? detailHtml(group) : ''}`;
  }
  function entryRowHtml(entry, tab) {
    const kept = entry.modifs && entry.modifs.id;
    const lines = tab === 'merged' ? entry.deleted.length + 1 : ((entry.modifs && entry.modifs.ids) || []).length;
    const pill = tab === 'merged' ? '<span class="dup-pill is-new">Fusionné</span>' : '<span class="dup-pill">Pas un doublon</span>';
    const act = tab === 'merged' ? `<button type="button" class="dup-btn is-ghost" data-dup-unmerge="${entry.id}"${store.busy ? ' disabled' : ''}>Annuler la fusion</button>` : `<button type="button" class="dup-btn is-ghost" data-dup-restore="${entry.id}"${store.busy ? ' disabled' : ''}>Remettre</button>`;
    const title = tab === 'merged' ? `${entry.deleted.map(row => `#${row.id}`).join(' et ')} supprimée${entry.deleted.length > 1 ? 's' : ''}, gardée${kept ? ` #${kept}` : ''}` : '';
    return `<tr class="dup-main"><td></td><td class="dup-name"${title ? ` title="${esc(title)}"` : ''}>${esc(entry.label || '—')}</td><td class="r">${lines}</td><td class="dup-muted">${esc(when(entry.at))}</td><td>${pill}</td><td><div class="dup-act">${act}</div></td></tr>`;
  }
  function tableHtml() {
    const tab = store.tab;
    const items = tab === 'merged' || tab === 'dismissed'
      ? (tab === 'merged' ? mergedEntries() : dismissedEntries()).filter(entry => matches(entry.label))
      : store.groups.open.filter(group => group.kind === tab && matches(`${nameOfGroup(group)} ${group.ids.map(id => lineOf(id).title).join(' ')}`));
    if (!items.length) return `<div class="dup-state">${tab === 'merged' || tab === 'dismissed' ? 'Rien ici pour l\'instant.' : (store.search.trim() ? 'Aucun groupe ne correspond à la recherche.' : '✓ Plus de doublon à traiter.')}</div>`;
    const dated = tab === 'merged' || tab === 'dismissed';
    const head = `<tr><th></th><th>Projet</th><th class="r">Lignes</th><th>${dated ? 'Quand' : 'Programme'}</th><th>${dated ? 'État' : 'Pourquoi'}</th><th></th></tr>`;
    return `<table class="dup-t"><colgroup><col style="width:48px"><col><col style="width:80px"><col style="width:136px"><col style="width:248px"><col style="width:264px"></colgroup><thead>${head}</thead><tbody>${dated ? items.map(entry => entryRowHtml(entry, tab)).join('') : items.map(groupRowHtml).join('')}</tbody></table>`;
  }
  // Le motif d'erreur dit déjà « illisible » le plus souvent : ne jamais le répéter derrière un préfixe.
  const errorText = () => { const text = String(store.error || '').trim(); return /illisible/i.test(text) ? text.charAt(0).toUpperCase() + text.slice(1) : `Lecture de Projets impossible : ${text || 'erreur inconnue'}`; };
  function viewHtml() {
    if (store.status === 'loading' || store.status === 'idle') return '<div class="dup-view"><div class="dup-card"><div class="dup-state" role="status" aria-live="polite">Lecture de Projets…</div></div></div>';
    if (store.status === 'error') return `<div class="dup-view"><div class="dup-card"><div class="dup-state is-err" role="alert">${esc(errorText())}<span class="dup-sp"></span><button type="button" class="dup-btn is-soft" data-dup-retry>Réessayer</button></div></div></div>`;
    return `<div class="dup-view">${chipsHtml()}<div class="dup-card">${tableHtml()}</div></div>`;
  }

  // --- La fenêtre de fusion ----------------------------------------------------------------------------------------
  const groupByKey = key => store.groups.open.find(group => group.key === key) || null;
  const compareOf = M => DL().compare(store.input, M.ids, M.keep, M.choices);
  function ensureLayer() {
    if (layer && layer.isConnected) return layer;
    layer = global.document.createElement('div');
    layer.id = 'dup-layer';
    layer.addEventListener('click', onLayerClick);
    layer.addEventListener('change', event => { if (event.target && event.target.name === 'dup-keep' && store.modal) { store.modal.keep = Number(event.target.value); store.modal.choices = {}; drawModal(); const radio = layer.querySelector('input[name="dup-keep"]:checked'); if (radio) radio.focus(); } });
    global.document.body.appendChild(layer);
    return layer;
  }
  function cellHtml(field, item, at, c, M) {
    const row = c.header[at];
    const text = field.shown[at];
    if (field.key === '__ope') {
      const codes = item.v.map(id => { const head = c.header.find(h => h.opes.some(ope => ope.id === id)); const ope = head && head.opes.find(o => o.id === id); return ope ? opeButton(ope) : esc(`OPE #${id}`); });
      const src = field.state === 'moved' && !row.kept && item.v.some(id => !c.header[0].opes.some(ope => ope.id === id));
      return `<td class="dup-v${src ? ' is-src' : ''}">${codes.length ? codes.join(' ') : '<span class="dup-muted">—</span>'}</td>`;
    }
    const filled = text !== '—';
    let cls = 'dup-v';
    let attrs = '';
    if (field.state === 'conflict' && filled) { cls += ' is-pick'; attrs = ` data-dup-pick="${esc(field.key)}" data-dup-row="${row.id}" tabindex="0" role="button" aria-label="Garder cette valeur : ${esc(text)}"`; }
    else if (field.state === 'picked' && filled) { cls += field.pick === row.id ? ' is-picked' : ' is-dim'; attrs = ` data-dup-pick="${esc(field.key)}" data-dup-row="${row.id}" tabindex="0" role="button" aria-label="Garder cette valeur : ${esc(text)}"`; }
    else if (field.state === 'moved' && !row.kept && filled && text === field.resultText) cls += ' is-src';
    return `<td class="${cls}"${attrs} title="${esc(text)}">${esc(text)}</td>`;
  }
  function modalHtml() {
    const M = store.modal, group = M.group, c = compareOf(M), name = nameOfGroup(group);
    const sameNames = c.header.every(h => h.name === c.header[0].name);
    const head = `<tr><th></th>${c.header.map(h => `<th class="${h.kept ? 'is-kept' : ''}"><span class="dup-keepl"><input type="radio" name="dup-keep" value="${h.id}" id="dup-k${h.id}" aria-label="Garder #${h.id}"${h.kept ? ' checked' : ''}><label for="dup-k${h.id}">Garder</label> ${projectButton(h.id, `#${h.id}`, `Ouvrir la fiche #${h.id}`)}</span><small>${[sameNames ? '' : esc(h.name), h.refs ? esc(plural(h.refs, 'référence', 'références')) : ''].filter(Boolean).join(' · ') || '&nbsp;'}</small></th>`).join('')}<th class="is-res">Après fusion</th></tr>`;
    const body = c.fields.map(field => `<tr><td class="dup-f">${esc(field.label)}</td>${field.vals.map((item, at) => cellHtml(field, item, at, c, M)).join('')}<td class="dup-res is-${field.state}">${field.key === '__ope' ? (c.opesAfter.length ? c.opesAfter.map(id => { const head2 = c.header.find(h => h.opes.some(o => o.id === id)); const o = head2 && head2.opes.find(x => x.id === id); return o ? opeButton(o) : esc(`OPE #${id}`); }).join(' ') : '—') : esc(field.resultText)}</td></tr>`).join('');
    const refs = c.refs.length ? `<tr class="dup-section"><td colspan="${c.header.length + 2}">Reportées sur la ligne gardée</td></tr>${c.refs.map(ref => `<tr><td class="dup-f">${esc(ref.label)}</td>${c.header.map(h => `<td class="dup-v${!h.kept && ref.per[h.id] ? ' is-src' : ''}">${ref.per[h.id] || '—'}</td>`).join('')}<td class="dup-res is-moved">${Object.values(ref.per).reduce((sum, n) => sum + n, 0)}</td></tr>`).join('')}` : '';
    const gone = c.others.map(id => `#${id}`).join(' et ');
    const status = M.error ? `<span class="dup-todo">${esc(M.error)}</span>`
      : (c.ready ? `<span class="dup-hint">${esc(gone)} ${c.others.length > 1 ? 'seront supprimées' : 'sera supprimée'} de Projets</span><button type="button" class="dup-q" data-dup-delhelp aria-label="Que devient une ligne supprimée ?" title="Que devient une ligne supprimée ?">?</button>` : `<span class="dup-todo">${esc(c.reason)}</span>`);
    const disabled = !c.ready || !!store.busy;
    return `<div class="dup-scrim" data-dup-scrim><div class="dup-dlg" role="dialog" aria-modal="true" aria-labelledby="dup-dt"><header><h3 id="dup-dt">Fusionner ${esc(name)}</h3><button type="button" class="dup-x" data-dup-close aria-label="Fermer">✕</button></header>`
      + `<div class="dup-body"><table class="dup-cmp"><colgroup><col style="width:128px">${c.header.map(() => '<col>').join('')}<col style="width:200px"></colgroup><thead>${head}</thead><tbody>${body}${refs}</tbody></table>`
      + (c.same.length ? `<p class="dup-same">Inchangés : ${esc(c.same.join(' · '))}</p>` : '') + '</div>'
      + `<footer>${status}<span class="dup-sp"></span><button type="button" class="dup-btn is-plain" data-dup-close>Annuler</button><button type="button" class="dup-btn is-primary" data-dup-go${disabled ? ' disabled' : ''}${!c.ready ? ` title="${esc(c.reason)}"` : ''}>${store.busy === 'merge' ? 'Fusion…' : 'Fusionner'}</button></footer></div></div>`;
  }
  function drawModal() {
    const host = ensureLayer();
    const old = host.querySelector('.dup-scrim');
    const focusRow = old && old.querySelector('.dup-body') ? old.querySelector('.dup-body').scrollTop : 0;
    host.querySelector('[data-dup-modal]')?.remove();
    const holder = global.document.createElement('div');
    holder.setAttribute('data-dup-modal', '');
    holder.innerHTML = store.modal ? modalHtml() : '';
    host.insertBefore(holder, host.firstChild);
    const body = holder.querySelector('.dup-body');
    if (body && focusRow) body.scrollTop = focusRow;
  }
  function drawToast() {
    const host = ensureLayer();
    host.querySelector('[data-dup-toast]')?.remove();
    if (!store.toast) return;
    const el = global.document.createElement('div');
    el.className = 'dup-toast'; el.setAttribute('data-dup-toast', ''); el.setAttribute('role', 'status');
    el.innerHTML = `<span>${esc(store.toast.text)}</span>${store.toast.undo ? '<button type="button" class="dup-link" data-dup-undo>Annuler</button>' : ''}`;
    host.appendChild(el);
  }
  function toast(text, undo) {
    store.toast = { text, undo: undo || null };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { store.toast = null; drawToast(); }, 10000);
    drawToast();
  }

  function openMerge(key) {
    const group = groupByKey(key);
    if (!group || !store.input) return;
    store.modal = { group, ids: group.ids.slice(), keep: group.ids[0], choices: {}, error: '' };
    drawModal();
    const radio = ensureLayer().querySelector('input[name="dup-keep"]:checked');
    if (radio) radio.focus();
  }
  function closeModal() { store.modal = null; drawModal(); }

  // --- Actions (chacune annulable) ----------------------------------------------------------------------------------
  const notify = () => { try { global.dispatchEvent(new CustomEvent('project-created', { detail: { source: 'doublons' } })); } catch (err) { /* aucun écouteur */ } };
  const failure = (err, lead) => { const message = (global.CoreUtils && global.CoreUtils.failureReason ? global.CoreUtils.failureReason(err, { what: lead }) : '') || (err && err.message) || String(err); return `${lead} : ${message}`; };

  async function runUndo(entryId, doneText) {
    store.busy = 'undo'; draw();
    try {
      const out = await DH().undo(null, entryId);
      store.undo = store.undo.filter(item => item.entryId !== entryId);
      store.busy = ''; notify(); await load(true);
      const skipped = out.counts.skipped.length;
      toast(`${doneText}${skipped ? ` · ${plural(skipped, 'valeur modifiée depuis n\'a pas été touchée', 'valeurs modifiées depuis n\'ont pas été touchées')}` : ''}`, null);
    } catch (err) { store.busy = ''; draw(); toast(failure(err, 'Annulation impossible'), null); }
  }
  function remember(entryId, text, doneText) {
    store.undo.push({ entryId, doneText });
    toast(text, () => runUndo(entryId, doneText));
  }

  async function doMerge() {
    const M = store.modal;
    if (!M || store.busy) return;
    const c = compareOf(M);
    if (!c.ready) return;
    store.busy = 'merge'; M.error = ''; drawModal();
    const name = nameOfGroup(M.group);
    try {
      const prep = await DH().prepare(null, { table: 'Projets', ids: c.others });
      const built = DH().plan(Object.assign({}, prep, { keepId: c.keepId, label: name, motif: 'fusion', changes: c.changes }));
      if (!built.ok) throw new Error(built.reason);
      const done = await DH().apply(null, built);
      store.modal = null; store.busy = '';
      drawModal(); notify();
      await load(true);
      remember(done.entryId, `${name} fusionné · ${c.others.map(id => `#${id}`).join(' ')} supprimée${c.others.length > 1 ? 's' : ''}`, `Fusion de ${name} annulée`);
    } catch (err) { store.busy = ''; M.error = failure(err, 'Fusion impossible'); drawModal(); }
  }
  async function doDismiss(key) {
    const group = groupByKey(key);
    if (!group || store.busy) return;
    store.busy = 'dismiss'; draw();
    try {
      const done = await DH().mark(null, { table: 'Projets', ids: group.ids, label: nameOfGroup(group) });
      store.busy = ''; await load(true);
      remember(done.entryId, `${nameOfGroup(group)} : pas un doublon`, `${nameOfGroup(group)} remis dans la liste`);
    } catch (err) { store.busy = ''; draw(); toast(failure(err, 'Enregistrement impossible'), null); }
  }
  function undoLast() { const last = store.undo[store.undo.length - 1]; if (last) runUndo(last.entryId, last.doneText); }

  function openProject(id) {
    const row = global.CoreState && global.CoreState.getTable ? (global.CoreState.getTable('Projets') || []).find(item => item.id === id) : null;
    if (row && global.ProjectModal && global.ProjectModal.open) global.ProjectModal.open(row, {});
    else toast(`La fiche #${id} n'est pas chargée dans le widget.`, null);
  }
  function openOpe(id) { if (typeof global.openEditOpeModal === 'function') global.openEditOpeModal(id, () => notify()); }

  // Clics de la fenêtre (et de l'avis d'annulation)
  function onLayerClick(event) {
    const target = event.target.closest ? event.target.closest('[data-dup-close],[data-dup-go],[data-dup-pick],[data-dup-project],[data-dup-ope],[data-dup-undo],[data-dup-delhelp],[data-dup-scrim]') : null;
    if (!target) return;
    if (target.hasAttribute('data-dup-scrim')) { if (event.target === target) closeModal(); return; }
    if (target.hasAttribute('data-dup-close')) closeModal();
    else if (target.hasAttribute('data-dup-go')) { if (!target.disabled) doMerge(); }
    else if (target.hasAttribute('data-dup-pick') && store.modal) { store.modal.choices[target.getAttribute('data-dup-pick')] = Number(target.getAttribute('data-dup-row')); drawModal(); }
    else if (target.hasAttribute('data-dup-project')) openProject(Number(target.getAttribute('data-dup-project')));
    else if (target.hasAttribute('data-dup-ope')) openOpe(Number(target.getAttribute('data-dup-ope')));
    else if (target.hasAttribute('data-dup-undo')) { if (store.toast && store.toast.undo) store.toast.undo(); }
    else if (target.hasAttribute('data-dup-delhelp')) toast('Supprimée de Projets, copiée dans Historique_Suppressions : « Annuler » la remet, avec ses OPE et ses références.', null);
  }

  // Clics de la vue (Contrôle de gestion)
  function onViewClick(event) {
    const target = event.target.closest ? event.target.closest('[data-dup-tab],[data-dup-toggle],[data-dup-merge],[data-dup-dismiss],[data-dup-unmerge],[data-dup-restore],[data-dup-project],[data-dup-ope],[data-dup-help],[data-dup-retry]') : null;
    if (!target) return false;
    if (target.hasAttribute('data-dup-tab')) { const key = target.getAttribute('data-dup-tab'); store.tab = key; try { global.localStorage.setItem(TAB_KEY, key); } catch (err) { /* stockage bloqué */ } draw(); }
    else if (target.hasAttribute('data-dup-toggle')) { const key = target.getAttribute('data-dup-toggle'); if (store.open.has(key)) store.open.delete(key); else store.open.add(key); draw(); }
    else if (target.hasAttribute('data-dup-merge')) openMerge(target.getAttribute('data-dup-merge'));
    else if (target.hasAttribute('data-dup-dismiss')) doDismiss(target.getAttribute('data-dup-dismiss'));
    else if (target.hasAttribute('data-dup-unmerge')) { const id = Number(target.getAttribute('data-dup-unmerge')); runUndo(id, `Fusion de ${(store.history.find(entry => entry.id === id) || {}).label || 'ce projet'} annulée`); }
    else if (target.hasAttribute('data-dup-restore')) { const id = Number(target.getAttribute('data-dup-restore')); runUndo(id, `${(store.history.find(entry => entry.id === id) || {}).label || 'Le groupe'} remis dans la liste`); }
    else if (target.hasAttribute('data-dup-project')) openProject(Number(target.getAttribute('data-dup-project')));
    else if (target.hasAttribute('data-dup-ope')) openOpe(Number(target.getAttribute('data-dup-ope')));
    else if (target.hasAttribute('data-dup-help')) { store.helpOpen = !store.helpOpen; draw(); }
    else if (target.hasAttribute('data-dup-retry')) load(false);
    return true;
  }

  // --- Montage -----------------------------------------------------------------------------------------------------
  let viewRoot = null;
  function draw() {
    if (viewRoot && viewRoot.isConnected) viewRoot.innerHTML = viewHtml();
    if (importHooks && importHooks.render && store.importOpen) importHooks.render();
  }
  // Le Contrôle de gestion donne le conteneur de la vue ; chaque appel redessine (le conteneur est neuf à chaque rendu de la page).
  function mount(root) {
    viewRoot = root;
    if (!root.__dupWired) { root.__dupWired = true; root.addEventListener('click', onViewClick); }
    draw();
    if (store.status === 'idle') load(false);
  }
  const setSearch = value => { store.search = String(value || ''); draw(); };
  const searchValue = () => store.search;

  // --- Import : section « Doublons dans Grist » ---------------------------------------------------------------------
  const importGroups = () => store.groups.open.filter(group => group.kind !== 'check');
  function installImport(hooks) { importHooks = hooks; }
  function importSectionHtml() {
    const ready = store.status === 'ready';
    const open = store.importOpen;
    const groups = importGroups();
    const toCheck = store.groups.open.length - groups.length;
    const summary = store.status === 'loading' ? 'lecture…' : (store.status === 'error' ? 'illisible' : (!ready ? 'à chercher' : (groups.length ? plural(groups.length, 'groupe à fusionner', 'groupes à fusionner') : '✓ aucun')));
    const head = `<button type="button" class="dup-imp-head" data-dup-imp-toggle aria-expanded="${open}"><span class="dup-imp-tg" aria-hidden="true">${open ? '▾' : '▸'}</span> <span class="dup-pill">Dans Grist</span> <b>Doublons de projets</b> <span class="dup-muted">${esc(summary)}</span></button>`;
    let body = '';
    if (open && store.status === 'error') body = `<div class="dup-state is-err" role="alert">${esc(errorText())}<span class="dup-sp"></span><button type="button" class="dup-btn is-soft" data-dup-imp-retry>Réessayer</button></div>`;
    else if (open && ready) {
      body = groups.length ? `<table class="dup-t"><colgroup><col><col style="width:80px"><col style="width:136px"><col style="width:200px"><col style="width:264px"></colgroup><tbody>${groups.map(group => `<tr class="dup-main"><td class="dup-name">${esc(nameOfGroup(group))}</td><td class="r">${group.ids.length}</td><td class="dup-muted">${esc(programmeOf(group))}</td><td>${pillsOf(group).map(text => `<span class="dup-pill">${esc(text)}</span>`).join('')}</td><td><div class="dup-act"><button type="button" class="dup-btn is-soft" data-dup-imp-merge="${esc(group.key)}">Fusionner…</button><button type="button" class="dup-btn is-ghost" data-dup-imp-dismiss="${esc(group.key)}">Pas un doublon</button></div></td></tr>`).join('')}</tbody></table>` : '<div class="dup-state">✓ Aucun doublon quasi sûr dans Grist.</div>';
      if (toCheck) body += `<div class="dup-foot"><span class="dup-muted">${esc(plural(toCheck, 'groupe à vérifier', 'groupes à vérifier'))}</span><button type="button" class="dup-link" data-dup-imp-cg>Voir dans le Contrôle de gestion</button></div>`;
    } else if (open) body = '<div class="dup-state" role="status">Lecture de Projets…</div>';
    return `<section class="dup-imp" data-dup-imp>${head}${body ? `<div class="dup-imp-body">${body}</div>` : ''}</section>`;
  }
  function importOnClick(event) {
    const target = event.target && event.target.closest ? event.target.closest('[data-dup-imp]') : null;
    if (!target) return false;
    const control = event.target.closest('[data-dup-imp-toggle],[data-dup-imp-merge],[data-dup-imp-dismiss],[data-dup-imp-retry],[data-dup-imp-cg]');
    if (!control) return true;
    if (control.hasAttribute('data-dup-imp-toggle')) { store.importOpen = !store.importOpen; if (store.importOpen && (store.status === 'idle' || store.status === 'error')) { store.status = 'loading'; load(false); } if (importHooks) importHooks.render(); }
    else if (control.hasAttribute('data-dup-imp-merge')) openMerge(control.getAttribute('data-dup-imp-merge'));
    else if (control.hasAttribute('data-dup-imp-dismiss')) doDismiss(control.getAttribute('data-dup-imp-dismiss'));
    else if (control.hasAttribute('data-dup-imp-retry')) load(false);
    else if (control.hasAttribute('data-dup-imp-cg') && global.ControlGestionPage && global.ControlGestionPage.state) { global.ControlGestionPage.state.view = 'doublons'; store.tab = 'check'; global.ControlGestionPage.open(); }
    return true;
  }

  // Ctrl+Z annule la dernière fusion, hors saisie et hors fenêtre ; Échap ferme la fenêtre.
  global.document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && store.modal) { event.preventDefault(); closeModal(); return; }
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && String(event.key).toLowerCase() === 'z' && !store.modal && store.undo.length && viewRoot && viewRoot.isConnected && !/^(INPUT|TEXTAREA|SELECT)$/.test((global.document.activeElement || {}).tagName || '')) { event.preventDefault(); undoLast(); }
    else if ((event.key === 'Enter' || event.key === ' ') && event.target && event.target.matches && event.target.matches('td[data-dup-pick]')) { event.preventDefault(); event.target.click(); }
  });
  global.addEventListener('tables-refreshed', () => { if (store.status === 'ready' && viewRoot && viewRoot.isConnected && !store.busy) load(true); });

  global.DuplicatesUI = { mount, setSearch, searchValue, load, openMerge, installImport, importSectionHtml, importOnClick, state: store, _viewHtml: viewHtml, _modalHtml: () => (store.modal ? modalHtml() : ''), _reset() { Object.assign(store, { tab: readTab(), status: 'idle', error: '', result: null, input: null, groups: { open: [], dismissed: [] }, history: [], search: '', open: new Set(), helpOpen: false, modal: null, busy: '', toast: null, undo: [], importOpen: false, labels: new Map() }); pendingLoad = null; viewRoot = null; if (layer) { layer.remove(); layer = null; } } };
})(window);
