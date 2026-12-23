/**
 * Doublons de Projets (point 14, 07/12/2026) — pas d'écran à part (Antoine, 07/12 13:43 : « pourquoi un onglet Doublons, j'ai dit dans les outils existants ») :
 * un doublon est une anomalie comme les autres, posée sur la ligne du Contrôle de gestion ou de l'Import qui porte le projet (pastille « Doublon », une ligne dans le détail,
 * un bouton « Fusionner… »). Ce fichier fournit aux pages hôtes la lecture (warm), les pastilles et lignes de détail (flagHtml, noteHtml, mergeButtonHtml), le pli « Fusions récentes »
 * (recentHtml : annuler une fusion, remettre un groupe écarté) et la fenêtre de fusion, qui s'ouvre par-dessus la page. Les règles sont dans duplicates-logic.js, la suppression
 * annulable dans js/core/deletion-history.js, la détection dans js/core/structure-audit.js.
 *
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
  const FRESH_MS = 30000;
  const pad = n => String(n).padStart(2, '0');

  const store = { status: 'idle', error: '', result: null, input: null, groups: { open: [], dismissed: [] }, history: [], modal: null, busy: '', toast: null, undo: [], labels: new Map(), loadedAt: 0, stale: false, recentOpen: false, everReady: false };
  let layer = null, toastTimer = null, pendingLoad = null;
  const listeners = new Map();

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

  const signature = () => store.groups.open.map(group => group.key).sort().join('|');
  async function load() {
    if (pendingLoad) return pendingLoad;
    store.stale = false;
    pendingLoad = (async () => {
      const before = signature();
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
      store.loadedAt = Date.now();
      pendingLoad = null;
      const first = store.status === 'ready' && !store.everReady;
      if (store.status === 'ready') store.everReady = true;
      redrawRecent();
      // Une page hôte n'est redessinée que s'il y a quelque chose de neuf à y poser : sans doublon ni fusion récente, la lecture ne touche pas l'écran (la ligne que l'on vient de centrer reste la même).
      if ((first && (store.groups.open.length || recentEntries().length)) || before !== signature()) notifyHosts();
    })();
    return pendingLoad;
  }

  // --- Libellés ----------------------------------------------------------------------------------------------------
  const lineOf = id => DL().describe(store.input, id);
  const nameOfGroup = group => lineOf(group.ids[0]).name || `#${group.ids[0]}`;
  const opeIcon = ope => (global.OpeType && global.OpeType.iconFor ? global.OpeType.iconFor({ id: ope.id, code: ope.code }) : '');
  const opeButton = ope => `<button type="button" class="ih-ref dup-ope" data-dup-ope="${ope.id}" title="Ouvrir la ligne OPE ${esc(ope.code)}">${opeIcon(ope)}${esc(ope.code)}</button>`;
  const projectButton = (id, label, title) => `<button type="button" class="ih-ref" data-dup-project="${id}" title="${esc(title || `Ouvrir la fiche de ${label}`)}">${esc(label)}</button>`;

  // --- Ce que les pages hôtes (Contrôle de gestion, Import) en voient ----------------------------------------------
  const mergedEntries = () => store.history.filter(entry => entry.motif === 'fusion' && entry.status === 'Faite' && entry.table === 'Projets');
  const dismissedEntries = () => store.history.filter(entry => entry.motif === 'écarté' && entry.status === 'Faite' && entry.table === 'Projets');
  const KIND_WORD = { sure: 'Doublon', shell: 'Doublon', check: 'Doublon ?' };
  const notifyHosts = () => listeners.forEach(fn => { try { fn(); } catch (err) { /* la page n'est plus là */ } });

  // Chaque page appelle warm() à son dessin : la lecture se fait en arrière-plan (rien à l'écran tant qu'elle dure), `fn` est rappelée quand les doublons changent.
  function warm(owner, fn) {
    if (fn) listeners.set(owner, fn);
    const fresh = store.status !== 'idle' && !store.stale && Date.now() - store.loadedAt < FRESH_MS;
    if (!fresh && !pendingLoad) load();
  }
  const groupOfProject = id => store.groups.open.find(group => group.ids.includes(Number(id))) || null;
  const countIn = ids => { const wanted = new Set(Array.from(ids || []).map(Number)); return store.groups.open.filter(group => group.ids.some(id => wanted.has(id))).length; };
  const openCount = () => store.groups.open.length;
  function reasonOf(group) {
    if (group.kind === 'sure') return group.signals.slice(0, 2).join(', ');
    if (group.kind === 'shell') return 'lignes vides';
    return group.sub === 'near' ? `nom proche, ${/RH/.test(group.signals.join(' ')) ? 'OPE RH' : 'même OPE'}` : 'même nom, rien en commun';
  }
  // La pastille posée sur la ligne du projet ; `cls` = la classe de pastille de la page (orange : c'est une anomalie).
  function flagHtml(id, cls) {
    const group = groupOfProject(id);
    if (!group) return '';
    const others = group.ids.filter(other => other !== Number(id));
    return `<button type="button" class="${esc(cls || '')} dup-flag" data-dup-open="${esc(group.key)}" title="${esc(`${KIND_WORD[group.kind] === 'Doublon' ? 'Doublon' : 'Doublon possible'} de ${others.map(other => `#${other}`).join(', ')} : ${reasonOf(group)}. Cliquer pour fusionner.`)}">${KIND_WORD[group.kind]}</button>`;
  }
  // La phrase du détail : « Même projet que #41 et #88 (même OPE, mêmes montants) » ; le bouton est à part (mergeButtonHtml).
  function noteHtml(id) {
    const group = groupOfProject(id);
    if (!group) return '';
    const others = group.ids.filter(other => other !== Number(id)).map(other => `<b>#${other}</b>`);
    const list = others.length > 1 ? `${others.slice(0, -1).join(', ')} et ${others[others.length - 1]}` : others.join('');
    // Un doublon « à vérifier » ne dit pas deux fois la même chose : « même nom, mais ni OPE ni montants en commun » = peut-être un mauvais rapprochement, pas une copie.
    if (group.kind === 'check') return `<b>Doublon possible</b> : ${group.sub === 'near' ? `nom proche de ${list} (${esc(reasonOf(group).replace(/^nom proche, /, ''))})` : `même nom que ${list}, mais ni OPE ni montants en commun : à vérifier avant de fusionner`}.`;
    return `<b>Doublon</b> : même projet que ${list} (${esc(reasonOf(group))}).`;
  }
  // « Pas un doublon » posé sur la ligne elle-même (Antoine, 07/12 14:52 : « parfois ça n'en est pas un : il faut pouvoir dire que c'est reçu et OK pour effacer l'erreur ») : même enregistrement que dans la fenêtre
  // (Motif « écarté » de l'historique commun, pour ce groupe de lignes), l'orange disparaît partout, Ctrl+Z ou « Remettre » le ramène.
  function dismissButtonHtml(id, cls) {
    const group = groupOfProject(id);
    return group ? `<button type="button" class="${esc(cls || 'dup-btn is-ghost')}" data-dup-dismiss="${esc(group.key)}" title="Ces lignes ne sont pas les mêmes projets : plus de pastille nulle part, rien n'est supprimé (Ctrl+Z annule)">Pas un doublon</button>` : '';
  }
  function mergeButtonHtml(id, cls) {
    const group = groupOfProject(id);
    return group ? `<button type="button" class="${esc(cls || 'dup-btn is-soft')}" data-dup-open="${esc(group.key)}" title="Compare les lignes et garde la bonne : les autres sont supprimées de Projets (annulable)">Fusionner…</button>` : '';
  }

  // --- Fusions récentes : le pli qui permet d'annuler plus tard (rien tant qu'aucune fusion n'a eu lieu) ---------------
  const when = iso => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  function recentEntries() { return mergedEntries().concat(dismissedEntries()).sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 12); }
  function recentHtml() {
    const entries = recentEntries();
    if (!entries.length) return '';
    const open = store.recentOpen;
    const head = `<button type="button" class="dup-rc-head" data-dup-recent-toggle aria-expanded="${open}"><span class="dup-rc-tg" aria-hidden="true">${open ? '▾' : '▸'}</span> <b>Fusions récentes</b> <span class="dup-muted">${entries.length}</span></button>`;
    const rows = entries.map(entry => {
      const merged = entry.motif === 'fusion', kept = entry.modifs && entry.modifs.id;
      const lines = merged ? entry.deleted.length + 1 : ((entry.modifs && entry.modifs.ids) || []).length;
      const title = merged ? `${entry.deleted.map(row => `#${row.id}`).join(' et ')} supprimée${entry.deleted.length > 1 ? 's' : ''}, gardée${kept ? ` #${kept}` : ''}` : '';
      const act = merged ? `<button type="button" class="dup-btn is-ghost" data-dup-unmerge="${entry.id}"${store.busy ? ' disabled title="Écriture en cours"' : ''}>Annuler la fusion</button>` : `<button type="button" class="dup-btn is-ghost" data-dup-restore="${entry.id}"${store.busy ? ' disabled title="Écriture en cours"' : ''}>Remettre</button>`;
      return `<tr class="dup-main"><td class="dup-name"${title ? ` title="${esc(title)}"` : ''}>${esc(entry.label || '—')}</td><td class="r">${lines}</td><td class="dup-muted">${esc(when(entry.at))}</td><td><span class="dup-pill${merged ? ' is-new' : ''}">${merged ? 'Fusionné' : 'Pas un doublon'}</span></td><td><div class="dup-act">${act}</div></td></tr>`;
    }).join('');
    const body = open ? `<div class="dup-rc-body"><table class="dup-t"><colgroup><col><col style="width:80px"><col style="width:136px"><col style="width:200px"><col style="width:200px"></colgroup><thead><tr><th>Projet</th><th class="r">Lignes</th><th>Quand</th><th>État</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : '';
    return `<section class="dup-recent" data-dup-recent>${head}${body}</section>`;
  }
  function redrawRecent() {
    Array.from(global.document.querySelectorAll('[data-dup-recent]')).forEach(node => { const holder = global.document.createElement('div'); holder.innerHTML = recentHtml(); if (holder.firstElementChild) node.replaceWith(holder.firstElementChild); else node.remove(); });
  }

  // --- Libellés des groupes ---------------------------------------------------------------------------------------
  function pillsOf(group) {
    const word = text => text.charAt(0).toUpperCase() + text.slice(1);
    if (group.kind === 'sure') return group.signals.slice(0, 2).map(word);
    if (group.kind === 'shell') return ['Lignes vides'];
    if (group.sub === 'near') return ['Nom proche', /RH/.test(group.signals.join(' ')) ? 'OPE RH' : 'Même OPE'];
    return ['Rien en commun'];
  }

  // --- La fenêtre de fusion ----------------------------------------------------------------------------------------
  const groupByKey = key => store.groups.open.find(group => group.key === key) || null;
  const compareOf = M => DL().compare(store.input, M.ids, M.keep, M.choices);
  function ensureLayer() {
    if (layer && layer.isConnected) return layer;
    layer = global.document.createElement('div');
    layer.id = 'dup-layer';
    layer.addEventListener('click', onLayerClick);
    layer.addEventListener('change', event => { if (event.target && event.target.name === 'dup-keep' && store.modal) { store.modal.keep = Number(event.target.value); drawModal(); const radio = layer.querySelector('input[name="dup-keep"]:checked'); if (radio) radio.focus(); } });
    global.document.body.appendChild(layer);
    return layer;
  }
  // Une case de valeur. Les colonnes ne bougent jamais (ordre du groupe) ; une valeur à choisir est un vrai bouton : ○ à choisir (orange), ● gardée (bleu, « gardé »), grise quand l'autre est gardée ; re-cliquer la valeur gardée annule le choix.
  function cellHtml(field, item, at, c) {
    const row = c.header[at];
    const text = field.shown[at];
    if (field.key === '__ope') {
      const codes = item.v.map(id => { const head = c.header.find(h => h.opes.some(ope => ope.id === id)); const ope = head && head.opes.find(o => o.id === id); return ope ? opeButton(ope) : esc(`OPE #${id}`); });
      const src = field.state === 'moved' && !row.kept && item.v.some(id => !c.header[0].opes.some(ope => ope.id === id));
      return `<td class="dup-v${src ? ' is-src' : ''}">${codes.length ? codes.join(' ') : '<span class="dup-muted">—</span>'}</td>`;
    }
    const filled = text !== '—';
    const pickable = filled && (field.state === 'conflict' || field.state === 'picked');
    if (pickable) {
      const chosen = field.state === 'picked' && field.pick === row.id;
      const cls = field.state === 'conflict' ? 'is-pick' : (chosen ? 'is-picked' : 'is-dim');
      const help = chosen ? 'Valeur gardée : clique pour annuler ce choix' : (field.state === 'picked' ? 'Garder plutôt cette valeur' : 'Garder cette valeur');
      return `<td class="dup-v ${cls}"><button type="button" class="dup-opt" data-dup-pick="${esc(field.key)}" data-dup-row="${row.id}" aria-pressed="${chosen}" title="${esc(help)}"><span class="dup-mk" aria-hidden="true"></span><span class="dup-ot">${esc(text)}</span>${chosen ? '<span class="dup-tag">gardé</span>' : ''}</button></td>`;
    }
    const src = field.state === 'moved' && !row.kept && filled && text === field.resultText;
    return `<td class="dup-v${src ? ' is-src' : ''}">${esc(text)}</td>`;
  }
  function modalHtml() {
    const M = store.modal, group = M.group, c = compareOf(M), name = nameOfGroup(group);
    const sameNames = c.header.every(h => h.name === c.header[0].name);
    const order = M.ids, at = id => c.header.findIndex(h => h.id === id); // colonnes dans l'ordre du groupe, jamais réordonnées par le choix de la ligne gardée
    const head = `<tr><th></th>${order.map(id => { const h = c.header[at(id)]; return `<th class="${h.kept ? 'is-kept' : ''}"><span class="dup-keepl"><label><input type="radio" name="dup-keep" value="${h.id}" aria-label="Garder #${h.id}"${h.kept ? ' checked' : ''}> Garder</label> ${projectButton(h.id, `#${h.id}`, `Ouvrir la fiche #${h.id}`)}</span><small>${[sameNames ? '' : esc(h.name), h.refs ? esc(plural(h.refs, 'référence', 'références')) : ''].filter(Boolean).join(' · ') || '&nbsp;'}</small></th>`; }).join('')}<th class="is-res">Après fusion</th></tr>`;
    const resultOf = field => (field.key === '__ope' ? (c.opesAfter.length ? c.opesAfter.map(id => { const head2 = c.header.find(h => h.opes.some(o => o.id === id)); const o = head2 && head2.opes.find(x => x.id === id); return o ? opeButton(o) : esc(`OPE #${id}`); }).join(' ') : '—') : esc(field.resultText));
    const body = c.fields.map(field => `<tr><td class="dup-f">${esc(field.label)}</td>${order.map(id => cellHtml(field, field.vals[at(id)], at(id), c)).join('')}<td class="dup-res is-${field.state}">${resultOf(field)}</td></tr>`).join('');
    const refs = c.refs.length ? `<tr class="dup-section"><td colspan="${order.length + 2}">Reportées sur la ligne gardée</td></tr>${c.refs.map(ref => `<tr><td class="dup-f">${esc(ref.label)}</td>${order.map(id => `<td class="dup-v${id !== c.keepId && ref.per[id] ? ' is-src' : ''}">${ref.per[id] || '—'}</td>`).join('')}<td class="dup-res is-moved">${Object.values(ref.per).reduce((sum, n) => sum + n, 0)}</td></tr>`).join('')}` : '';
    const choosing = c.fields.some(field => field.state === 'conflict' || field.state === 'picked');
    const how = choosing ? `<p class="dup-how">${c.conflicts ? 'Clique la valeur à garder dans chaque case orange.' : 'Choix faits (bleu) : clique l\'autre valeur pour changer, la même pour annuler.'}</p>` : '';
    const sameOpen = !!M.showSame;
    const same = c.same.length ? `<p class="dup-same">${esc(plural(c.same.length, 'champ identique', 'champs identiques'))} <button type="button" class="dup-link" data-dup-same aria-expanded="${sameOpen}">${sameOpen ? 'masquer' : 'voir'}</button>${sameOpen ? `<span class="dup-same-list">${esc(c.same.join(' · '))}</span>` : ''}</p>` : '';
    const gone = c.others.map(id => `#${id}`).join(' et ');
    const status = M.error ? `<span class="dup-todo">${esc(M.error)}</span>`
      : (c.ready ? `<span class="dup-hint">${esc(gone)} ${c.others.length > 1 ? 'seront supprimées' : 'sera supprimée'} de Projets</span><button type="button" class="dup-q" data-dup-delhelp aria-label="Que devient une ligne supprimée ?" title="Que devient une ligne supprimée ?">?</button>` : `<span class="dup-todo">${esc(c.reason)}</span>`);
    const disabled = !c.ready || !!store.busy;
    return `<div class="dup-scrim" data-dup-scrim><div class="dup-dlg" role="dialog" aria-modal="true" aria-labelledby="dup-dt"><header><h3 id="dup-dt">Fusionner ${esc(name)}</h3><button type="button" class="dup-x" data-dup-close aria-label="Fermer">✕</button></header>`
      + `<div class="dup-body">${how}<table class="dup-cmp"><colgroup><col style="width:136px">${c.header.map(() => '<col>').join('')}<col style="width:232px"></colgroup><thead>${head}</thead><tbody>${body}${refs}</tbody></table>${same}</div>`
      + `<footer>${status}<span class="dup-sp"></span><button type="button" class="dup-btn is-ghost" data-dup-dismiss="${esc(group.key)}"${store.busy ? ' disabled' : ''} title="Ces lignes ne sont pas les mêmes projets : plus de pastille, rien n\'est supprimé (annulable)">Pas un doublon</button><button type="button" class="dup-btn is-plain" data-dup-close>Annuler</button><button type="button" class="dup-btn is-primary" data-dup-go${disabled ? ' disabled' : ''}${disabled ? ` title="${esc(c.ready ? 'Écriture en cours' : c.reason)}"` : ''}>${store.busy === 'merge' ? 'Fusion…' : 'Fusionner'}</button></footer></div></div>`;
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

  const draw = () => { redrawRecent(); if (store.modal) drawModal(); };

  // --- Actions (chacune annulable) ----------------------------------------------------------------------------------
  const notify = () => { try { global.dispatchEvent(new CustomEvent('project-created', { detail: { source: 'doublons' } })); } catch (err) { /* aucun écouteur */ } };
  const failure = (err, lead) => { const message = (global.CoreUtils && global.CoreUtils.failureReason ? global.CoreUtils.failureReason(err, { what: lead }) : '') || (err && err.message) || String(err); return `${lead} : ${message}`; };

  async function runUndo(entryId, doneText) {
    store.busy = 'undo'; draw();
    try {
      const out = await DH().undo(null, entryId);
      store.undo = store.undo.filter(item => item.entryId !== entryId);
      store.busy = ''; notify(); await load();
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
      await load();
      remember(done.entryId, `${name} fusionné · ${c.others.map(id => `#${id}`).join(' ')} supprimée${c.others.length > 1 ? 's' : ''}`, `Fusion de ${name} annulée`);
    } catch (err) { store.busy = ''; M.error = failure(err, 'Fusion impossible'); drawModal(); }
  }
  async function doDismiss(key) {
    const group = groupByKey(key);
    if (!group || store.busy) return;
    store.busy = 'dismiss'; draw();
    try {
      const done = await DH().mark(null, { table: 'Projets', ids: group.ids, label: nameOfGroup(group) });
      store.modal = null; drawModal(); store.busy = ''; await load();
      remember(done.entryId, `${nameOfGroup(group)} : pas un doublon`, `${nameOfGroup(group)} remis parmi les doublons`);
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
    const target = event.target.closest ? event.target.closest('[data-dup-close],[data-dup-go],[data-dup-dismiss],[data-dup-pick],[data-dup-same],[data-dup-project],[data-dup-ope],[data-dup-undo],[data-dup-delhelp],[data-dup-scrim]') : null;
    if (!target) return;
    if (target.hasAttribute('data-dup-scrim')) { if (event.target === target) closeModal(); return; }
    if (target.hasAttribute('data-dup-close')) closeModal();
    else if (target.hasAttribute('data-dup-go')) { if (!target.disabled) doMerge(); }
    else if (target.hasAttribute('data-dup-dismiss')) { if (!target.disabled) doDismiss(target.getAttribute('data-dup-dismiss')); }
    else if (target.hasAttribute('data-dup-pick') && store.modal) {
      const key = target.getAttribute('data-dup-pick'), row = Number(target.getAttribute('data-dup-row'));
      if (store.modal.choices[key] === row) delete store.modal.choices[key]; else store.modal.choices[key] = row; // re-cliquer la valeur gardée = revenir à « à choisir »
      drawModal();
      const again = ensureLayer().querySelector(`[data-dup-pick="${key.replace(/"/g, '\\"')}"][data-dup-row="${row}"]`);
      if (again) again.focus();
    }
    else if (target.hasAttribute('data-dup-same') && store.modal) { store.modal.showSame = !store.modal.showSame; drawModal(); }
    else if (target.hasAttribute('data-dup-project')) openProject(Number(target.getAttribute('data-dup-project')));
    else if (target.hasAttribute('data-dup-ope')) openOpe(Number(target.getAttribute('data-dup-ope')));
    else if (target.hasAttribute('data-dup-undo')) { if (store.toast && store.toast.undo) store.toast.undo(); }
    else if (target.hasAttribute('data-dup-delhelp')) toast('Supprimée de Projets, copiée dans Historique_Suppressions : « Annuler » la remet, avec ses OPE et ses références.', null);
  }

  // Ctrl+Z annule la dernière fusion tant que sa page est à l'écran (pastille, pli « Fusions récentes » ou avis d'annulation visibles), hors saisie et hors fenêtre ; Échap ferme la fenêtre.
  const visibleHost = () => !!store.toast || Array.from(global.document.querySelectorAll('.dup-flag,[data-dup-recent]')).some(node => node.getClientRects().length > 0);
  global.document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && store.modal) { event.preventDefault(); closeModal(); return; }
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && String(event.key).toLowerCase() === 'z' && !store.modal && store.undo.length && visibleHost() && !/^(INPUT|TEXTAREA|SELECT)$/.test((global.document.activeElement || {}).tagName || '')) { event.preventDefault(); undoLast(); }
  });
  // Les contrôles posés dans les pages hôtes (pastille, « Fusionner… », pli « Fusions récentes ») : un écouteur du document, en phase de capture, pour que la ligne qui les porte
  // (qui se déplie au clic) ne réagisse pas en même temps.
  global.document.addEventListener('click', event => {
    const target = event.target && event.target.closest ? event.target.closest('[data-dup-open],[data-dup-dismiss],[data-dup-recent-toggle],[data-dup-unmerge],[data-dup-restore]') : null;
    if (!target || (layer && layer.contains(target))) return;
    event.preventDefault(); event.stopPropagation();
    if (target.hasAttribute('data-dup-open')) openMerge(target.getAttribute('data-dup-open'));
    else if (target.hasAttribute('data-dup-dismiss')) { if (!target.disabled) doDismiss(target.getAttribute('data-dup-dismiss')); }
    else if (target.hasAttribute('data-dup-recent-toggle')) { store.recentOpen = !store.recentOpen; redrawRecent(); }
    else if (target.hasAttribute('data-dup-unmerge')) { const id = Number(target.getAttribute('data-dup-unmerge')); runUndo(id, `Fusion de ${(store.history.find(entry => entry.id === id) || {}).label || 'ce projet'} annulée`); }
    else if (target.hasAttribute('data-dup-restore')) { const id = Number(target.getAttribute('data-dup-restore')); runUndo(id, `${(store.history.find(entry => entry.id === id) || {}).label || 'Le groupe'} remis parmi les doublons`); }
  }, true);
  // Une écriture a eu lieu quelque part : on relit à la prochaine occasion (tout de suite si une page hôte est ouverte).
  // Une écriture quelque part : la lecture est périmée ; elle est refaite au prochain dessin d'une page hôte (warm), jamais en arrière-plan pour une page qui n'est pas à l'écran.
  global.addEventListener('tables-refreshed', () => { store.stale = true; });

  global.DuplicatesUI = {
    warm, groupOfProject, countIn, openCount, flagHtml, noteHtml, mergeButtonHtml, dismissButtonHtml, recentHtml, openMerge, load, state: store,
    _modalHtml: () => (store.modal ? modalHtml() : ''),
    _reset() { Object.assign(store, { status: 'idle', error: '', result: null, input: null, groups: { open: [], dismissed: [] }, history: [], modal: null, busy: '', toast: null, undo: [], labels: new Map(), loadedAt: 0, stale: false, recentOpen: false, everReady: false }); pendingLoad = null; listeners.clear(); if (layer) { layer.remove(); layer = null; } }
  };
})(window);
