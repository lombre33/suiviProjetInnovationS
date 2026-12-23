/**
 * Finance V2, onglet « Import UB Invest » (23/12/2026) : le dessin et les gestes. Ce qu'il y a à faire est rangé par finance-v2-import-logic.js.
 *
 *  - MÊMES écritures que l'import et le Contrôle de gestion : ce fichier n'écrit rien lui-même, il appelle leurs fonctions (un lot annulable par geste) et montre leur réponse. Le brouillon de l'import est
 *    commun : un choix fait ici se retrouve là-bas, et inversement.
 *  - L'écran « BO » et la ligne d'un projet « Autre case à choisir » sont les vrais, prêtés par la page d'import (`embedBo`, `embedRow`) et rendus avant chaque redessin.
 *  - Relire et écrire restent deux gestes : « J'ai relu » ne vaut que pour le plan affiché (sa signature) ; s'il change, la coche tombe et l'import refuse d'écrire.
 */
(function (global) {
  'use strict';

  const L = global.DashboardLogic, F = global.FinanceV2Logic, I = global.FinanceV2ImportLogic, LB = global.CoreLabels;
  const $ = id => document.getElementById(id);
  const IH = () => global.ImportHistoriquePage, SC = () => global.StructureCompareLogic;
  const esc = value => CoreUtils.escapeHtml(value === null || value === undefined ? '' : String(value));
  const plural = (n, one, many) => `${n} ${n > 1 ? many || `${one}s` : one}`;
  const eur = value => L.eur(value);
  const LISTS = [['fix', 'À régler'], ['ready', 'Prêts à écrire'], ['signal', 'À signaler'], ['none', 'Rien à faire']];
  const PAGE = 100, FIELDS = 8, FOUND = 6; // lignes d'une liste, valeurs d'un projet et projets proposés montrés d'abord ; le reste se déplie

  const fresh = () => ({ source: 'ub', list: 'fix', read: '', reading: false, row: '', focus: [], more: {}, wide: new Set(), error: '' });
  const state = fresh();
  let api = null, compared = null, planned = null, loading = null, token = 0;

  // --- Données ----------------------------------------------------------------------------------------------------------------------------
  const pageReady = () => { const page = IH(); return !!page && page.state.phase === 'ready' && !!page.state.table; };
  // La comparaison de la vue Structure du Contrôle, sur le brouillon de l'import tel qu'il est à l'écran. Gardée tant que rien n'a changé.
  function compare(settings) {
    const input = global.DashboardPage && global.DashboardPage.importInputs ? global.DashboardPage.importInputs() : null;
    if (!input || !SC()) return null;
    if (pageReady()) input.draftJson = JSON.stringify({ v: 1, edits: Array.from(IH().state.edits), decisions: Array.from(IH().state.decisions) });
    input.fin = settings.fin;
    const sig = [input.rows, input.lots, input.projets, input.lignes, input.programmes, input.grandsProgrammes, input.draftJson, input.fin, input.journal];
    if (!compared || compared.sig.some((item, i) => item !== sig[i])) compared = { sig, model: SC().compute(input) };
    return compared.model;
  }
  const statesOf = () => new Map(pageReady() ? IH().state.table.rows.map(row => [row.key, row.state === 'skip' ? 'skip' : global.ImportWaitingLogic.stateOf(row) || 'same']) : []);
  // Ce que l'import écrira pour ces dossiers et eux seuls, valeur par valeur.
  function changesOf(keys) {
    if (!pageReady() || !keys.length) return { map: new Map(), sign: '' };
    const table = IH().state.table, id = keys.join('\n');
    if (!planned || planned.table !== table) planned = { table, byKeys: new Map() };
    if (!planned.byKeys.has(id)) planned.byKeys.set(id, { map: global.ImportRecap.build(Object.assign({}, table, { plan: IH().planOf(keys) })).changes });
    return planned.byKeys.get(id);
  }
  function model(v2) {
    const settings = api.state.settings, found = v2 && v2.available ? compare(settings) : null;
    return found && found.ready ? I.lists({ compare: found, v2, states: statesOf(), changesOf, settings }) : null;
  }
  // Le nombre de l'onglet, sans ouvrir l'import : les mêmes règles, sur ce que la page Finance a déjà lu. null = pas d'envoi.
  function countOf(v2) { const lists = model(v2); return lists ? lists.fix : null; }

  // L'import se lit la première fois que l'onglet s'ouvre (la même lecture que sa propre page).
  function ensureLoaded() {
    const page = IH();
    if (!page || loading || pageReady() || state.error) return;
    loading = Promise.resolve(page.load()).then(() => { if (page.state.phase !== 'ready') state.error = page.state.phase === 'missing' ? 'La table des envois d\'UB Invest n\'existe pas encore dans ce document.' : page.state.error || 'L\'import ne s\'est pas ouvert.'; }, err => { state.error = err.message || String(err); }).then(() => { loading = null; api.render(); });
  }

  // --- Dessin ------------------------------------------------------------------------------------------------------------------------------
  const button = (attrs, label, title, cls) => api.button(attrs, label, title, cls);
  // La ligne où l'on arrive depuis un autre onglet : son dossier, sa ligne du Dashboard, ou son programme.
  const isFocus = item => state.focus.length > 0 && [item.node, item.row, String(item.id).replace(/^[^:]*:/, '')].concat(item.rows || []).some(key => key && state.focus.includes(key));
  const line = (item, middle, right, attrs, cls) => `<div class="fv-li${cls ? ` ${cls}` : ''}${isFocus(item) ? ' is-focus' : ''}" data-fv-item="${esc(item.id)}"${attrs || ''}><div class="fv-who"><b title="${esc(item.name)}">${esc(item.name)}</b><span title="${esc(item.sub || '')}">${esc(item.sub || '')}</span></div>${middle}<div class="fv-do">${right}</div></div>`;
  const done = (title, text, go) => `<div class="fv-done"><b>${esc(title)}</b><p>${esc(text)}</p>${go || ''}</div>`;
  const goTo = (list, label) => button(`data-fv-golist="${list}"`, label);
  function cut(kind, list, draw) {
    const all = state.more[kind] || list.length <= PAGE;
    return (all ? list : list.slice(0, PAGE)).map(draw).join('') + (all ? '' : `<div class="fv-foot">${button(`data-fv-more="${kind}"`, `Afficher les ${list.length - PAGE} autres`, '', 'is-quiet')}</div>`);
  }
  function actButton(act, i, item) {
    if (act.kind === 'pick') return `<button type="button" class="fv-b${act.quiet ? ' is-quiet' : ''}" data-fv-pop="${esc(`pick:${item.id}`)}" aria-haspopup="true" aria-expanded="${api.state.pop === `pick:${item.id}`}" title="Choisir parmi les projets de Grist">${esc(act.label)}</button>`;
    return button(`data-fv-do="${i}"`, act.label, act.title, act.quiet ? 'is-quiet' : '');
  }
  const BULK = { ligne: n => [LB.takeUbAll(n), 'Met ces lignes OPE à jour avec le dernier envoi, en un seul lot annulable'], nouveau: n => [`Relire les ${n}`, 'Les met dans « Prêts à écrire » : rien n\'est créé avant votre relecture'], coupe: n => [`Rétablir les ${n}`, 'Remet tous ces acronymes entiers, en un seul lot annulable'], ecrase: n => [`Rétablir les ${n}`, 'Remet tous ces acronymes d\'avant, en un seul lot annulable'] };
  const bulkOf = group => (BULK[group.id] ? group.items.filter(item => group.id !== 'nouveau' || item.bulk) : []);
  function groupHead(group) {
    const items = bulkOf(group), bulk = items.length > 1 ? BULK[group.id](items.length) : null;
    return `<div class="fv-grp"><h3>${esc(group.label)}</h3><span class="fv-n is-grey">${group.items.length}</span>${group.help ? `<span class="fv-q" tabindex="0" role="img" aria-label="${esc(group.help)}" title="${esc(group.help)}">?</span>` : ''}${bulk ? button(`data-fv-bulk="${group.id}"`, bulk[0], bulk[1]) : ''}</div>`;
  }
  function fixHtml(lists) {
    if (!lists.groups.length) return done('Rien à régler', 'Aucun choix n\'attend dans cet envoi.', lists.ready.length ? goTo('ready', `Voir ${plural(lists.ready.length, 'prêt')} à écrire`) : '');
    return lists.groups.map(group => groupHead(group) + cut(group.id, group.items, item => {
      const row = item.own && api.state.model.scoped.find(one => one.id === item.row), at = row || item.group === 'ligne' ? ` data-fv-row="${esc(item.row)}"` : '';
      return line(item, `<div class="fv-say" title="${esc(item.say)}">${sayHtml(item)}</div>`, row ? api.doHtml(row) : actsHtml(item), at, group.id === 'later' ? 'is-grey' : '') + hostHtml(item);
    })).join('');
  }
  const sayHtml = item => `${esc(item.say)}${item.cannot ? `<span class="fv-mu"> Le widget ne peut pas l'écrire : ${esc(item.cannot)}.</span>` : ''}`;
  const rowOpen = item => !!item.node && state.row === item.node && item.acts.some(one => one.kind === 'row');
  const actsHtml = item => item.acts.map((one, i) => (rowOpen(item) && one.kind === 'row' ? button(`data-fv-do="${i}"`, 'Refermer', '', 'is-quiet') : actButton(one, i, item))).join('');
  const hostHtml = item => (rowOpen(item) ? `<div class="fv-host" data-fv-host="${esc(item.node)}"><p class="fv-mu" role="status">Lecture de sa ligne…</p></div>` : '');
  // Les mêmes gestes, sous une ligne de l'onglet Structure : on règle où l'on voit l'écart, sans changer d'onglet (fil expert, 23/12/2026). `at` : { node, row, project } ou { programme }.
  const itemsFor = (lists, at) => (lists ? lists.groups.flatMap(group => group.items) : []).filter(item => (at.programme ? item.group === 'programme' && item.key === `p|${at.programme}`
    : item.group !== 'programme' && ((!!at.node && item.node === at.node) || (!!at.row && item.row === at.row) || (!!at.project && !!item.names && Number(item.names.id) === at.project))));
  function inPlaceHtml(lists, at, why) { // why : la phrase de l'écart, dite à la place du constat de l'import quand il n'y a qu'un geste à faire
    ensureLoaded();
    if (state.error) return `<div class="fv-why" role="alert"><span>${esc(state.error)}</span>${again()}</div>`;
    if (!pageReady()) return '<p class="fv-mu" role="status">Lecture de l\'import…</p>';
    shown = lists;
    const items = itemsFor(lists, at);
    if (!items.length) return lists && lists.readyKeys.includes(at.node) ? `<div class="fv-why"><span>Le choix est gardé, il attend sa relecture.</span>${goTo('ready', 'Relire')}</div>` : `<div class="fv-why"><span>Ce choix se fait dans la page Import UB Invest.</span>${button('data-fv-lots', 'Aller à l\'import')}</div>`;
    return items.map(item => {
      const row = item.own && api.state.model.scoped.find(one => one.id === item.row);
      return `<div class="fv-why" data-fv-item="${esc(item.id)}"${item.row ? ` data-fv-row="${esc(item.row)}"` : ''}><span>${items.length === 1 ? sayHtml(Object.assign({}, item, { say: why || item.say })) : sayHtml(item)}</span>${row ? api.actsHtml(row) : actsHtml(item)}</div>${hostHtml(item)}`;
    }).join('');
  }
  // Une valeur qui change : son nom, ce que Grist porte aujourd'hui, ce qui sera écrit (bleu = modification).
  const changeHtml = change => `<li><span class="fv-mu">${esc(change.field)}</span><span class="fv-was" title="${esc(change.before || 'Vide dans Grist')}">${change.before ? esc(change.before) : '—'}</span><span class="fv-now" title="${esc(change.after)}">${esc(change.after || 'vidé')}</span></li>`;
  function changesHtml(id, changes) {
    const all = state.wide.has(id) || changes.length <= FIELDS + 1;
    return `<ul class="fv-chg">${(all ? changes : changes.slice(0, FIELDS)).map(changeHtml).join('')}${all ? '' : `<li><button type="button" class="fv-lk" data-fv-wide="${esc(id)}">${changes.length - FIELDS} autres valeurs</button></li>`}</ul>`;
  }
  const signature = lists => (lists.readyKeys.length && pageReady() ? IH().signatureOf(lists.readyKeys) : '');
  function readyHtml(lists) {
    if (!lists.ready.length) return done('Rien à écrire', 'Tout ce qui est décidé est déjà dans Grist.', lists.fix ? goTo('fix', `Voir ${lists.fix} à régler`) : '');
    const sign = signature(lists), read = !!sign && state.read === sign, n = lists.ready.length;
    return `<div class="fv-li is-ready is-head" aria-hidden="true"><span>Projet</span><ul class="fv-chg"><li><span>Ce qui change</span><span>Grist aujourd'hui</span><span>Après</span></li></ul></div>`
      + cut('ready', lists.ready, item => `<div class="fv-li is-ready" data-fv-item="${esc(item.id)}"><div class="fv-who"><b title="${esc(item.name)}">${esc(item.name)}</b><span title="${esc(item.sub)}">${esc(item.sub)}</span></div>${changesHtml(item.id, item.changes)}</div>`)
      + (lists.loose.length ? `<div class="fv-li is-ready" data-fv-item="loose"><div class="fv-who"><b>En même temps</b><span>créé ou déplacé avec ces projets</span></div>${changesHtml('loose', lists.loose)}</div>` : '')
      + (n > PAGE && !state.more.ready ? '' : `<div class="fv-foot"><label class="fv-ack"><input type="checkbox" id="fv-ack"${read ? ' checked' : ''}>J'ai relu ${n > 1 ? `ces ${n} projets` : 'ce projet'}</label><button type="button" class="fv-b is-full" data-fv-write${read ? '' : ' disabled title="Cochez d\'abord « J\'ai relu »"'}>Écrire ${plural(n, 'projet')}</button></div>`); // « J'ai relu » n'apparaît qu'une fois toute la liste montrée
  }
  const subOf = row => [row.codes.join(' + ') || (row.bares.length ? 'Sans N° OPE' : 'Sans OPE'), row.programme].join(' · ');
  function signalHtml(lists) {
    if (!lists.signal.length) return done('Rien à signaler', 'UB Invest et les fiches sont d\'accord.', '');
    const groups = new Map();
    lists.signal.forEach(row => { const label = row.issue.label; if (!groups.has(label)) groups.set(label, []); groups.get(label).push(row); });
    return Array.from(groups, ([label, rows]) => groupHead({ id: 'signal', label, items: rows, help: 'Le widget n\'écrit rien ici : la correction se fait dans UB Invest ou dans la fiche. « Signaler » prépare un message à copier.' }) + cut(`signal:${label}`, rows, row => line({ id: `signal:${row.id}`, row: row.id, name: row.name, sub: subOf(row) }, `<div class="fv-say" title="${esc(row.issue.why)}">${esc(row.issue.why)}</div>`, button('data-fv-mail', 'Signaler', 'Prépare un message à copier. Rien n\'est envoyé.', 'is-quiet'), ` data-fv-row="${esc(row.id)}"`))).join('');
  }
  const value = (label, amount) => `<div class="fv-val"><small>${esc(label)}</small><span>${amount === null || amount === undefined ? '—' : esc(eur(amount))}</span></div>`;
  function noneHtml(lists) {
    if (!lists.none.length) return done('Aucune ligne ici', 'Chaque ligne a quelque chose dans une autre liste.', '');
    return cut('none', lists.none, row => line({ id: `none:${row.id}`, row: row.id, name: row.name, sub: subOf(row) }, `<div class="fv-vals">${value('Fiche Grist', row.values.g)}${value('Attribué, UB Invest', row.values.att)}</div>`, api.doHtml(row), ` data-fv-row="${esc(row.id)}"`));
  }
  // « Lire l'envoi » : où sont passées ses lignes, et le total à comparer au site.
  function envoiHtml(v2) {
    const ctx = v2.ctx, settings = api.state.settings, name = { inn: 'InnovationS', idex: 'Idex' }[settings.fin];
    const keep = rows => (global.NegativeAmounts ? global.NegativeAmounts.apply('export', rows || [], settings.neg ? 'inclus' : 'ecartes') : rows || []);
    const inGrist = new Set(ctx.lignes.map(row => L.opeKey(row.N_OPE)).filter(Boolean)), x = I.envoi(ctx.lines.concat(keep(global.DashboardPage.state.noOpeRaw)), settings.fin, one => { const key = L.opeKey(one.N_OPE); return !key || inGrist.has(key); });
    const tr = (label, item, cls) => `<tr${cls ? ` class="${cls}"` : ''}><th scope="row">${esc(label)}</th><td>${item.n}</td><td><span>${esc(eur(item.att))}</span></td></tr>`;
    return `<div class="fv-envoi"><table class="fv-mini"><thead><tr><th scope="col">Tous exercices et tous programmes</th><th scope="col">Lignes</th><th scope="col">Attribué</th></tr></thead><tbody>${tr('OPE dans Grist et financements sans N° OPE', x.known)}${x.wait.n ? tr('OPE pas encore dans Grist', x.wait) : ''}${tr(name ? `Total ${name} du Dashboard, à comparer au site UB Invest filtré sur ${name}` : 'Total du Dashboard, à comparer au site UB Invest', x.total, 'is-tot')}${x.other.n ? tr('Autre financeur, hors filtres', x.other) : ''}</tbody></table><button type="button" class="fv-lk" data-fv-lots title="La page Import UB Invest actuelle garde la liste des envois et des écritures, chacune annulable">Envois et écritures passés</button></div>`;
  }
  function readingOf() { const P = global.DashboardPage.state; return L.exportReading(P.importRows, P.importLots); }
  const when = seconds => { if (!seconds) return 'date inconnue'; const d = new Date(seconds * 1000); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()} à ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const again = () => button('data-fv-reimport', 'Réessayer');
  function sourcesHtml(v2, gaps) {
    const read = readingOf(), tile = (key, name, sub, right) => `<button type="button" role="tab" class="fv-source" data-fv-source-tab="${key}" aria-selected="${state.source === key}"><b>${name}</b><span>${esc(sub)}</span><span class="fv-mu">${esc(right)}</span></button>`;
    return `<div class="fv-sources" role="tablist" aria-label="Source">${tile('ub', 'UB Invest', read ? `envoi du ${when(read.date)}` : 'aucun envoi', read ? plural(read.read, 'ligne') : '')}${tile('bo', 'BO', v2.ctx.boDate ? `dépenses au ${F.frDate(v2.ctx.boDate)}` : 'aucun fichier daté', gaps.length ? `${plural(gaps.length, 'écart')} avec les OPE` : '')}</div>`;
  }
  function boHtml(gaps) {
    const rows = gaps.length ? groupHead({ id: 'bo', label: 'Payé différent entre le BO et l\'OPE', items: gaps, help: 'Une information : le BO est chargé chaque mois, l\'envoi d\'UB Invest peut être plus récent.' }) + cut('bo', gaps, item => line({ id: `bo:${item.row.id}`, row: item.row.id, name: item.row.name, sub: subOf(item.row) }, `<div class="fv-vals">${value('Payé, OPE', item.ope)}${value('Payé, BO', item.bo)}</div>`, button('data-fv-show', 'Voir la ligne', 'Ouvre cette OPE dans le Dashboard, avec ses dépenses par exercice', 'is-quiet'), ` data-fv-row="${esc(item.row.id)}"`)) : '';
    return `<div class="fv-host" data-fv-host="bo"><p class="fv-mu" role="status">Lecture du BO…</p></div>${rows ? `<div class="fv-card fv-lists">${rows}</div>` : ''}`;
  }
  let shown = null; // les listes à l'écran : un bouton agit sur ce qui est affiché, jamais sur un calcul plus récent
  function html(v2) {
    ensureLoaded();
    const gaps = I.boGaps(v2.scoped, 0.5);
    if (state.source === 'bo') return sourcesHtml(v2, gaps) + boHtml(gaps);
    const lists = shown = pageReady() ? model(v2) : null, count = { fix: lists && lists.fix, ready: lists && lists.ready.length, signal: lists && lists.signal.length, none: lists && lists.none.length };
    const tabs = `<div class="fv-lhead"><div class="fv-seg" role="tablist" aria-label="Que faire de cet envoi">${LISTS.map(([key, label]) => `<button type="button" role="tab" data-fv-list-tab="${key}" aria-selected="${state.list === key}">${label}${lists ? `<span class="fv-n${key === 'fix' && count[key] ? '' : ' is-grey'}">${count[key]}</span>` : ''}</button>`).join('')}</div>${lists ? `<button type="button" class="fv-lk" data-fv-read aria-expanded="${state.reading}">${state.reading ? 'Refermer la lecture' : 'Lire l\'envoi'}</button>` : ''}</div>`;
    const body = state.error ? `<div class="fv-done" role="alert"><b>Import non lu</b><p>${esc(state.error)}</p>${again()}</div>` : (!lists ? (pageReady() ? done('Aucun envoi d\'UB Invest', 'Le script n\'a encore rien envoyé dans ce document.', button('data-fv-lots', 'Aller à l\'import')) : '<p class="fv-done" role="status">Lecture de l\'envoi…</p>') : { fix: fixHtml, ready: readyHtml, signal: signalHtml, none: noneHtml }[state.list](lists));
    return `${sourcesHtml(v2, gaps)}<div class="fv-card fv-lists">${tabs}${lists && state.reading ? envoiHtml(v2) : ''}${body}</div>`;
  }

  // Les vrais écrans prêtés par l'import : la ligne d'un projet, le BO. Rendus avant chaque redessin (release), repris après (mount).
  function release() { token += 1; const page = IH(); if (page && page.state.embed && page.state.embed.host && page.state.embed.host.closest('#fv-root')) page.releaseEmbed(); }
  function mount() {
    const mine = token += 1, host = document.querySelector('#fv-root [data-fv-host]');
    if (!host) return;
    const key = host.dataset.fvHost, page = IH(), options = { onChange: () => api.render(), stillWanted: () => mine === token };
    Promise.resolve(key === 'bo' ? page.embedBo(host, options) : page.embedRow(host, key, options)).then(ok => {
      if (mine !== token || !host.isConnected) return;
      const wait = host.querySelector(':scope > p'); if (wait) wait.remove();
      if (!ok) host.innerHTML = `<div class="fv-done" role="alert"><b>${key === 'bo' ? 'BO non lu' : 'Ligne non lue'}</b><p>${esc(page.state.error || 'L\'import ne l\'a pas rendue.')}</p>${again()}</div>`;
    });
  }

  // --- Gestes --------------------------------------------------------------------------------------------------------------------------------
  const itemOf = el => { const holder = el.closest('[data-fv-item]'); return holder && shown ? shown.groups.flatMap(group => group.items).find(item => item.id === holder.dataset.fvItem) || null : null; };
  const nodeOf = item => (shown ? shown.nodes.find(node => node.key === item.node) : null);
  const stateNow = key => statesOf().get(key);
  const page = method => { const found = IH(); if (!found || typeof found[method] !== 'function') throw new Error('l\'import n\'est pas disponible ici'); return found; };
  const relire = { label: 'Relire', run: () => { state.list = 'ready'; state.read = ''; api.setTab('import'); } };
  // Un choix qui passe par le brouillon de l'import : il ne s'écrit qu'après relecture. La réponse dit où il attend.
  async function choose(node, label, change, name) {
    if (!(await page('applyChoices').applyChoices(label, change))) return { ok: false, message: 'ce choix n\'a pas pu être gardé.' };
    if (stateNow(node.key) === 'ready') return { ok: true, message: `${name} : choix gardé, à relire dans « Prêts à écrire ».`, go: relire };
    return { ok: true, message: `${name} : choix gardé. Il reste une case à choisir.` };
  }
  async function writeOne(node) {
    if (stateNow(node.key) !== 'ready') { state.row = node.key; return { ok: false, message: `« ${node.name} » a encore une case à choisir : ${I.causeOf({ imp: { causes: global.ImportWaitingLogic.causesOf(IH().state.table.rows.find(row => row.key === node.key) || {}).all } })}`, final: true }; }
    return page('writeReadyNow').writeReadyNow([node.key]);
  }
  // Décider puis écrire, d'un clic : refusé par Grist, le brouillon redevient celui d'avant et la ligne reste où elle était, avec la raison et « Réessayer ».
  async function orBack(label, run) {
    const copy = map => new Map(Array.from(map, ([key, value]) => [key, value && typeof value === 'object' ? Object.assign({}, value) : value])), before = { edits: copy(IH().state.edits), decisions: copy(IH().state.decisions) };
    const back = stores => { ['edits', 'decisions'].forEach(name => { stores[name].clear(); before[name].forEach((value, key) => stores[name].set(key, value)); }); return true; };
    const outcome = await run();
    if (!outcome.ok && !outcome.final) await page('applyChoices').applyChoices(`${label} : non écrit`, back);
    return outcome;
  }
  const decideAndWrite = (node, label, patch) => orBack(label, async () => { await page('applyChoices').applyChoices(label, stores => SC().applyAct({ change: { type: 'decision', key: node.key, patch } }, stores)); return writeOne(node); });
  const RUN = {
    take: item => page('takeLigneAmountsNow').takeLigneAmountsNow(item.ids),
    cut: item => page('restoreCutNamesNow').restoreCutNamesNow([item.names]),
    over: item => page('restoreOverwrittenNamesNow').restoreOverwrittenNamesNow([item.names]),
    write: async (item, act) => {
      const node = nodeOf(item);
      return act.confirm && stateNow(node.key) !== 'ready' ? decideAndWrite(node, `C'est le même projet (${node.name})`, { mode: 'project', projectId: act.confirm, confirmed: true }) : writeOne(node);
    },
    create: item => { const node = nodeOf(item); return decideAndWrite(node, `Nouveau projet (${node.name})`, { mode: 'new' }); },
    resume: async item => { const key = global.ImportHistoriqueLogic.laterKey(item.node); return (await page('applyChoices').applyChoices(`Repris (${item.name})`, stores => stores.edits.delete(key))) ? { ok: true, message: `${item.name} est de nouveau à régler.` } : { ok: false, message: 'l\'import ne l\'a pas repris.' }; },
    fix: async (item, act) => {
      const fix = act.act, node = nodeOf(item), kinds = global.ControlGestionPage && global.ControlGestionPage.NOW_KINDS;
      const set = (fields, what, value) => page('setProjectFieldsNow').setProjectFieldsNow({ projectId: Number(node.project.id), fields, what, shown: value, label: node.project.label });
      if (fix.act === 'acronyme' && node.project) return set({ Acronyme: fix.change.value }, 'Acronyme', fix.change.value);
      if (fix.act === 'titre' && fix.side === 'ub' && node.project) return set({ Projet: fix.change.value }, 'Titre complet', fix.change.value);
      if (fix.act === 'remove') { const [, projectId, ligneId] = fix.change.id.split('|').map(Number); return page('removeOpeNow').removeOpeNow(projectId, ligneId); } // retirer une OPE s'écrit tout de suite : un plan limité à un projet n'emporte pas les retraits du brouillon
      if (fix.immediate) return orBack(`${fix.label} (${item.name})`, async () => {
        if (!fix.applyOnly && !(await page('applyChoices').applyChoices(`${fix.label} (${item.name})`, stores => SC().applyAct(fix, stores)))) return { ok: false, message: 'ce choix n\'a pas pu être gardé.' };
        return kinds[fix.now].run(fix, IH());
      });
      return choose(node, `${fix.label} (${node.name})`, stores => SC().applyAct(fix, stores), item.name);
    }
  };
  const OPEN = { // ce que le widget ne peut vraiment pas écrire (la raison est dite sur la ligne) : la fiche ou la ligne OPE
    project: act => global.ProjectModal.open(((global.CoreState && CoreState.getTable('Projets')) || []).find(row => Number(row.id) === act.projectId)),
    budget: act => global.ProjectModal.open(((global.CoreState && CoreState.getTable('Projets')) || []).find(row => Number(row.id) === act.projectId), { tab: 'budget' }),
    ope: act => global.openEditOpeModal(Number(act.ligneId), () => api.render())
  };
  function act(el) {
    const item = itemOf(el), one = item && item.acts[Number(el.dataset.fvDo)];
    if (!one) return;
    if (one.kind === 'row') { state.row = state.row === item.node ? '' : item.node; api.render(); return; }
    if (one.kind === 'fix' && OPEN[one.act.local]) { OPEN[one.act.local](one.act); return; }
    api.write(() => RUN[one.kind](item, one), el, one.kind === 'create' ? 'Création…' : 'Écriture…');
  }
  function bulk(el) {
    const group = shown && shown.groups.find(one => one.id === el.dataset.fvBulk), items = group ? bulkOf(group) : [];
    if (!items.length) return;
    if (group.id === 'ligne') api.write(() => page('takeLigneAmountsNow').takeLigneAmountsNow(items.flatMap(item => item.ids)), el, 'Mise à jour…');
    if (group.id === 'coupe') api.write(() => page('restoreCutNamesNow').restoreCutNamesNow(items.map(item => item.names)), el, 'Rétablissement…');
    if (group.id === 'ecrase') api.write(() => page('restoreOverwrittenNamesNow').restoreOverwrittenNamesNow(items.map(item => item.names)), el, 'Rétablissement…');
    if (group.id === 'nouveau') api.write(async () => {
      const kept = await page('applyChoices').applyChoices(`${items.length} nouveaux projets à créer`, stores => { items.forEach(item => SC().applyAct({ change: { type: 'decision', key: item.node, patch: { mode: 'new' } } }, stores)); return true; });
      if (!kept) return { ok: false, message: 'ces choix n\'ont pas pu être gardés.' };
      const left = items.filter(item => stateNow(item.node) !== 'ready').length;
      state.list = 'ready'; state.read = '';
      return { ok: true, message: `${plural(items.length - left, 'nouveau projet', 'nouveaux projets')} à relire${left ? ` ; ${left} ${left > 1 ? 'ont' : 'a'} encore une case à choisir` : ''}. Rien n'est créé avant « Écrire ».` };
    }, el, 'Préparation…');
  }
  function writeAll(el) {
    if (!shown || !shown.readyKeys.length) return;
    const keys = shown.readyKeys.slice(), read = state.read;
    api.write(async () => { const outcome = await page('writeReadyNow').writeReadyNow(keys, read); state.read = ''; return outcome.changed ? Object.assign(outcome, { final: true }) : outcome; }, el, 'Écriture…');
  }

  // « Rattacher à… » : les projets qui lui ressemblent d'abord, puis tous, avec une recherche ; et créer le projet s'il n'existe pas.
  function pickItem() { const id = String(api.state.pop || '').replace(/^pick:/, ''); return shown ? shown.groups.flatMap(group => group.items).find(item => item.id === id) || null : null; }
  function pickList() {
    const item = pickItem(), ctx = api.state.model.ctx;
    if (!item) return '';
    const near = ((item.acts.find(one => one.kind === 'pick') || {}).candidates || []).map(Number), words = L.fold(api.state.popQ).split(/\s+/).filter(Boolean), all = Array.from(ctx.projects.values());
    const says = project => { const value = L.fold([project.label, project.titre, project.programme, project.typeText].join(' ')); return words.every(word => value.includes(word)); };
    const found = all.filter(says).sort((a, b) => near.includes(Number(b.id)) - near.includes(Number(a.id)) || a.label.localeCompare(b.label, 'fr', { numeric: true })), first = found.slice(0, FOUND);
    return (first.length ? first.map(project => `<button type="button" class="fv-opt" data-fv-picked="${esc(project.id)}" title="${esc(project.titre || project.label)}"><b>${esc(project.label)}</b><span class="fv-mu">${esc([near.includes(Number(project.id)) ? 'lui ressemble' : '', project.programme].filter(Boolean).join(' · '))}</span></button>`).join('') : '<p class="fv-mu">Aucun projet de Grist ne correspond.</p>') + (found.length > first.length ? `<p class="fv-mu">${found.length - first.length} autres : précisez la recherche.</p>` : '');
  }
  function popHtml() {
    const item = pickItem(), node = item && nodeOf(item);
    if (!node) return '';
    return `<h3>Quel projet de Grist est « ${esc(node.name)} » ?</h3><input id="fv-popq" class="fv-search" type="search" placeholder="Acronyme, titre ou programme…" aria-label="Chercher un projet de Grist" autocomplete="off" value="${esc(api.state.popQ)}"><div id="fv-popl" class="fv-opts">${pickList()}</div>${item.group === 'nouveau' ? '' : `<div class="fv-popf">${button('data-fv-newone', 'Créer dans Grist', 'Aucun de ces projets : le créer', 'is-quiet')}</div>`}`;
  }
  function picked(projectId) {
    const item = pickItem(), node = item && nodeOf(item), project = api.state.model.ctx.projects.get(projectId) || api.state.model.ctx.projects.get(Number(projectId));
    api.closePop();
    if (!node || !project) return;
    if (node.bare) { api.write(() => page('linkProjectNow').linkProjectNow(Number(project.id), node.name)); return; }
    api.write(() => choose(node, `C'est le même projet : ${project.label} (${node.name})`, stores => SC().applyAct({ change: { type: 'decision', key: node.key, patch: { mode: 'project', projectId: Number(project.id), confirmed: true } } }, stores), `${node.name} est ${project.label}`));
  }
  function createPicked() {
    const item = pickItem(), node = item && nodeOf(item);
    api.closePop();
    if (!node) return;
    const own = node.fixes.flatMap(fix => fix.acts).find(one => one.act === 'create-project');
    api.write(() => (node.bare && own ? IH().createProjectNow(own.prefill) : RUN.create(item)), null);
  }

  // Un attribut = un geste (lu par page-finance-v2.js, comme les siens).
  const actions = {
    'data-fv-source-tab': el => { state.source = el.dataset.fvSourceTab; state.row = ''; api.render(); },
    'data-fv-list-tab': el => { state.list = el.dataset.fvListTab; state.row = ''; state.focus = []; api.render(); },
    'data-fv-golist': el => { state.source = 'ub'; state.list = el.dataset.fvGolist; api.setTab('import'); },
    'data-fv-read': () => { state.reading = !state.reading; api.render(); },
    'data-fv-more': el => { state.more[el.dataset.fvMore] = true; api.render(); },
    'data-fv-wide': el => { state.wide.add(el.dataset.fvWide); api.render(); },
    'data-fv-do': act,
    'data-fv-bulk': bulk,
    'data-fv-write': writeAll,
    'data-fv-picked': el => picked(el.dataset.fvPicked),
    'data-fv-newone': createPicked,
    'data-fv-lots': () => { release(); IH().open(); },
    'data-fv-reimport': () => { state.error = ''; loading = null; compared = null; IH().state.phase = 'idle'; api.render(); },
    'data-fv-show': el => api.show(api.rowOf(el))
  };
  function onChange(event) { if (event.target.id === 'fv-ack') { state.read = event.target.checked && shown ? signature(shown) : ''; api.render(); } }
  // Une ligne du Dashboard mène à son dossier : l'onglet s'ouvre sur « À régler », la ligne est en vue.
  function focusRow(row, node) { state.source = 'ub'; state.list = 'fix'; state.focus = [node, row && row.id].filter(Boolean); }
  function reveal() { if (!state.focus.length) return; const el = document.querySelector('#fv-root .fv-li.is-focus'); if (el) { el.scrollIntoView({ block: 'center' }); const first = el.querySelector('button'); if (first) first.focus({ preventScroll: true }); if (pageReady()) setTimeout(() => { state.focus = []; const now = document.querySelector('#fv-root .fv-li.is-focus'); if (now) now.classList.remove('is-focus'); }, 2500); } }
  function resetState() { release(); Object.assign(state, fresh()); compared = null; planned = null; loading = null; shown = null; }

  global.FinanceV2Import = { install: given => { api = given; }, state, html, countOf, release, mount, popHtml, pickList, actions, onChange, focusRow, reveal, resetState, compare, model, itemsFor, inPlaceHtml, shown: () => shown };
})(window);
