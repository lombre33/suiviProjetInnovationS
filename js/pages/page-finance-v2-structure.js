/**
 * Finance V2, onglet « Structure » (23/12/2026) : l'arborescence des deux côtés, Grist à gauche, UB Invest à droite.
 *
 * Antoine, 23/12/2026 : « est-ce que la V2 permettra aussi d'accéder à une vue contrôle de gestion côte à côte pour vérifier l'arborescence ? »
 *
 *  - LES MÊMES RAPPROCHEMENTS que la vue Structure du Contrôle de gestion (`StructureCompareLogic.compute`, le dernier envoi seul) ; aucun calcul de montant ici, des sommes de lignes.
 *  - Programme > projet > financements. Une ligne = un projet, son vis-à-vis en face ; ce qui diffère est orange du côté où il se lit, et dit en trois mots à droite.
 *  - « Régler » ouvre sous la ligne les gestes de l'onglet Import, les mêmes (`FinanceV2Import.inPlaceHtml`) : on règle où l'on voit l'écart. Ce fichier n'écrit rien lui-même.
 *  - Une ligne du Dashboard sans vis-à-vis dans l'envoi est là aussi, à gauche seulement : rien n'est tu.
 */
(function (global) {
  'use strict';

  const L = global.DashboardLogic, I = global.FinanceV2ImportLogic;
  const esc = value => CoreUtils.escapeHtml(value === null || value === undefined ? '' : String(value));
  const plural = (n, one, many) => `${n} ${n > 1 ? many || `${one}s` : one}`;
  const plain = value => (value === null || value === undefined ? '—' : L.eur(value).replace(/\s€$/, ''));
  const eur = value => L.eur(value);
  const uniq = list => Array.from(new Set(list.filter(Boolean)));
  const sum = (list, fn) => { const got = list.map(fn).filter(value => value !== null && value !== undefined); return got.length ? Math.round(got.reduce((total, value) => total + value, 0) * 100) / 100 : null; };

  // --- Règles (pures) --------------------------------------------------------------------------------------------------------------------------
  // Les écarts d'un dossier, du plus haut de l'arbre au plus bas. `at` : la case en cause (name, prog, amount, ope) ; `why` : une phrase qui dit les deux côtés.
  const OPE = { absente: ['OPE absente de Grist', code => `${code} est dans UB Invest, pas dans Grist.`], 'a-relier': ['OPE à relier', code => `${code} est dans Grist, sans être reliée à ce projet.`], autre: ['OPE d\'un autre projet', (code, ope) => `${code} est chez ${(ope.grist && ope.grist.holders.join(', ')) || 'un autre projet'} dans Grist.`] };
  function gapsOf(node, gone) {
    const out = [], add = (label, at, why, code) => out.push({ label, at, why, code: code || '' });
    if (node.status === 'missing') { add('Absent de Grist', 'name', 'UB Invest a ce projet, aucun projet de Grist ne lui correspond.'); return out; }
    if (node.status === 'blocked') { add('Ligne illisible', 'name', node.reason || 'Le nom ou le N° OPE d\'UB Invest est illisible.'); return out; }
    if (node.status !== 'found') add('À confirmer', 'name', node.candidates.length ? `Il ressemble à ${node.candidates.slice(0, 3).map(item => item.label).join(', ')}.` : node.reason || 'Le projet de Grist reste à choisir.');
    if (node.programmeGap && node.programmeGap.kind === 'different') add('Programme différent', 'prog', `« ${node.programmeGap.g} » dans Grist, « ${node.programmeGap.e} » dans UB Invest.`);
    if (node.nameGap) add(node.nameGap.identical.length ? 'Acronyme en double' : 'Acronyme différent', 'name', node.nameGap.identical.length ? `« ${node.nameGap.g} » est aussi l'acronyme d'un autre projet de Grist ; UB Invest dit « ${node.nameGap.e} ».` : `« ${node.nameGap.g} » dans Grist, « ${node.nameGap.e} » dans UB Invest.`);
    else if (node.nameCut) add('Acronyme coupé', 'name', `« ${node.nameCut.g} » dans Grist : un ancien import l'avait coupé.`);
    if (node.titleGap) add('Titre différent', 'name', `« ${node.titleGap.g} » dans Grist, « ${node.titleGap.e} » dans UB Invest.`);
    node.opes.forEach(ope => {
      if (OPE[ope.state]) add(OPE[ope.state][0], 'ope', OPE[ope.state][1](ope.code, ope), ope.code);
      ope.lines.filter(line => line.state === 'financeur').forEach(line => add('Financeur non noté', 'ope', `${ope.code} : ${line.note}`, ope.code));
      if (ope.extraFinanceurs.length) add('Financeur en trop', 'ope', `${ope.code} : ${ope.extraFinanceurs.join(', ')} est noté dans Grist, pas dans UB Invest.`, ope.code);
    });
    node.amountGaps.forEach(item => (item.byPart ? add('Part différente', 'amount', `${item.code}, OPE partagée : ${eur(item.g)} pour ce projet dans la fiche, ${eur(item.e)} dans UB Invest.`, item.code) : add('Ligne OPE pas à jour', 'amount', `${item.code} : ${eur(item.g)} dans la ligne OPE de Grist, ${eur(item.e)} dans UB Invest.`, item.code)));
    node.extraOpes.forEach(item => add(gone.has(L.opeKey(item.code)) ? 'Pas dans l\'envoi' : 'OPE en trop', 'ope', gone.has(L.opeKey(item.code)) ? `${item.code} est dans Grist, pas dans le dernier envoi d'UB Invest.` : `${item.code} est sur ce projet dans Grist, UB Invest ne la lui donne pas.`, item.code));
    return out.sort((a, b) => (a.label === 'À confirmer') - (b.label === 'À confirmer')); // le fait précis d'abord (« OPE absente de Grist »), « À confirmer » ensuite
  }
  // Rien à redire, mais rien de prouvé non plus : jamais de coche quand les deux montants ne sont pas les mêmes. Gris (une information), hors du compteur d'écarts.
  function waitOf(node, g, u, issue) {
    if (node.opes.some(ope => !ope.code)) return { label: 'Sans N° OPE', why: 'UB Invest attribue ce montant sans N° OPE : la ligne OPE de Grist viendra avec le numéro.' };
    // L'arbre et la ligne OPE sont bons, mais le Dashboard a quelque chose sur cette ligne (fiche ≠ attribué, installé ≠ attribué…) : pas de coche ici non plus.
    if (g !== null && u !== null && Math.abs(g - u) <= 0.5) return issue && !issue.grey ? { label: issue.label, why: issue.why, show: true } : null;
    if (node.opes.some(ope => ope.mixed)) return { label: 'OPE cofinancée', why: 'La ligne OPE de Grist porte tous les financeurs, cette colonne un seul : les deux montants ne se comparent pas.' };
    if (node.opes.some(ope => ope.sharedN > 1)) return { label: 'OPE partagée', why: 'La ligne OPE de Grist porte plusieurs projets, UB Invest donne la part de celui-ci : les deux montants ne se comparent pas.' };
    return { label: 'Non comparé', why: 'Les deux montants ne portent pas sur les mêmes financements.' };
  }
  // Les financements d'un dossier, un par ligne, chaque ligne OPE de Grist en face de la première de son N°.
  function fundsOf(node, neg) {
    const lines = node.opes.flatMap(ope => ope.lines.filter(line => neg || !(line.att < 0)).map((line, i) => ({ code: ope.code, ub: { name: ope.code || 'Sans N° OPE', sub: [line.financeur, line.ligne].filter(Boolean).join(' · '), att: line.att }, grist: i || !ope.grist || ope.state !== 'ok' ? null : { name: ope.code, sub: ope.grist.bailleurs.join(', '), att: ope.grist.att, shared: ope.sharedN > 1 ? ope.sharedN : 0 } })));
    return lines.concat(node.extraOpes.map(item => ({ code: item.code, ub: null, grist: { name: item.code, sub: item.bailleurs.join(', '), att: item.att, shared: 0 } })));
  }
  // compare, v2, settings : comme pour l'import ; `toFix` : Map(clé de dossier, id de ligne ou `p#` + id du projet → true), ce que l'onglet Import a « À régler ».
  // Rend { groups: [{ name, grist, rows, g, u, gaps }], g, u, gaps, n } ; `onlyGaps` ne garde que les lignes qui diffèrent.
  function tree({ compare, v2, settings, toFix, onlyGaps }) {
    const S = settings || {}, ctx = v2.ctx, scope = I.scopeOf({ compare, v2, settings }), gone = new Set((v2.every || []).filter(row => row.gone).flatMap(row => row.unit.keys)), covered = new Set(), groups = new Map(), fix = toFix || new Map();
    const groupOf = name => { const key = L.fold(name); if (!groups.has(key)) groups.set(key, { name, grist: [], ub: '', gap: null, rows: [] }); return groups.get(key); };
    scope.nodes.forEach(node => scope.rowsOf(node).forEach(row => covered.add(row)));
    scope.shown.forEach(node => {
      const rows = scope.rowsOf(node), gaps = gapsOf(node, gone), group = groupOf(ctx.programmeOf(node.programmeNamed || node.programme) || node.programmeNamed || node.programme || 'Sans programme');
      const kind = node.programmeGap && node.programmeGap.kind;
      if (node.programme && !group.ub) group.ub = node.programme;
      if (kind === 'inconnu' || kind === 'ecriture') { group.ub = node.programme; group.gap = { label: 'Programme différent', at: 'prog', node: node.key, why: kind === 'inconnu' ? `Aucun programme de Grist ne s'appelle « ${node.programmeGap.e} »${node.programmeGap.suggestion ? ` ; le plus proche est « ${node.programmeGap.suggestion} »` : ''}.` : `« ${node.programmeGap.g} » dans Grist, « ${node.programmeGap.e} » dans UB Invest.` }; } // le nom d'UB Invest qui diffère, celui que « Régler » ouvre
      rows.filter(row => row.issue && ['sans-parent', 'rang'].includes(row.issue.key)).slice(0, 1).forEach(row => gaps.push({ label: row.issue.label, at: '', why: row.issue.why, code: '' })); // la place du projet dans l'arbre de Grist en fait partie
      const v2row = rows.find(row => row.issue && row.issue.who === 'autre') || rows[0] || null, mate = node.project && !['missing', 'blocked'].includes(node.status);
      // Sans aucune ligne OPE de ce dossier dans Grist, il n'y a pas de montant à montrer : « — », jamais un 0 qui se lirait « attribué : rien ».
      const att = node.gristAtt || node.extraOpes.length || node.opes.some(ope => ope.grist && ope.state === 'ok') ? node.gristAtt : null, given = node.opes.length ? I.attOf(node, S.neg) : null;
      group.rows.push({
        id: node.key, node: node.key, row: v2row, gaps, wait: gaps.length ? null : waitOf(node, mate ? att : null, given, v2row && v2row.issue), funds: fundsOf(node, S.neg), fix: fix.has(node.key) || rows.some(row => fix.has(row.id)) || (!!mate && fix.has(`p#${node.project.id}`)),
        grist: mate ? { name: (ctx.projects.get(node.project.id) || node.project).label, id: node.project.id, sub: uniq(node.opes.filter(ope => ope.state === 'ok').map(ope => ope.code).concat(node.extraOpes.map(item => item.code))).join(' + ') || 'Sans OPE', att, more: node.family.length - 1 } : null,
        ub: { name: node.name, sub: uniq(node.opes.map(ope => ope.code)).join(' + ') || 'Sans N° OPE', att: given }
      });
    });
    // Ce que Grist porte et que l'envoi n'a pas : les lignes du Dashboard sans dossier en face.
    v2.scoped.filter(row => !covered.has(row)).forEach(row => {
      const issue = row.issue && !row.issue.grey ? row.issue : null, line = !row.unit.noLine && !row.unit.bare;
      groupOf(row.programme).rows.push({
        id: `g:${row.id}`, node: '', row, wait: null, fix: fix.has(row.id), funds: [], ub: null,
        gaps: issue ? [{ label: issue.label, at: issue.key === 'sans-parent' ? '' : 'ope', why: issue.why, code: '' }] : [{ label: 'Pas dans l\'envoi', at: 'ope', why: 'Aucun projet du dernier envoi d\'UB Invest ne lui correspond.', code: '' }],
        grist: { name: row.name, id: row.projects[0] ? row.projects[0].id : 0, sub: row.codes.join(' + ') || 'Sans OPE', att: line ? row.unit.attG : null, more: 0 }
      });
    });
    const known = new Set(Array.from(ctx.projects.values()).map(project => L.fold(project.programme)));
    const all = Array.from(groups.values()).map(group => {
      const rows = group.rows.sort((a, b) => (a.grist || a.ub).name.localeCompare((b.grist || b.ub).name, 'fr', { numeric: true }));
      return { name: group.name, grist: known.has(L.fold(group.name)) || rows.some(row => row.grist) ? group.name : '', ub: group.ub, gap: group.gap, rows, g: sum(rows, row => row.grist && row.grist.att), u: sum(rows, row => row.ub && row.ub.att), gaps: rows.filter(row => row.gaps.length).length + (group.gap ? 1 : 0) };
    }).sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }));
    const out = { g: sum(all, group => group.g), u: sum(all, group => group.u), gaps: all.reduce((n, group) => n + group.gaps, 0), n: all.reduce((n, group) => n + group.rows.length, 0) };
    out.groups = onlyGaps ? all.map(group => Object.assign({}, group, { rows: group.rows.filter(row => row.gaps.length) })).filter(group => group.gaps) : all;
    return out;
  }

  // --- Dessin --------------------------------------------------------------------------------------------------------------------------------------
  const fresh = () => ({ open: new Set(), rows: new Set(), fix: '', gaps: false });   // fix : la ligne (ou `p|programme`) dont les gestes sont ouverts, une à la fois
  const state = fresh();
  let sources = {}; // d'où vient chaque montant, dit au survol, les mêmes mots que le Dashboard
  let api = null, shown = null, lists = null;
  const CHEV = '<svg class="fv-cv" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const NONE = side => `<span class="fv-mu" title="${side === 'g' ? 'Rien en face dans Grist' : 'Rien en face dans le dernier envoi d\'UB Invest'}">—</span>`;
  const money = (value, bad) => (value === null || value === undefined ? '<span class="fv-mu">—</span>' : (bad ? `<span class="fv-dif">${esc(plain(value))}</span>` : esc(plain(value))));
  const two = (item, bad, sub, extra) => `<span class="fv-nl"><span class="fv-nm${bad ? ' fv-wr' : ''}"${extra || ''} title="${esc(item.name)}">${esc(item.name)}</span>${item.more > 0 ? `<span class="fv-more" title="Prolongations et réattributions rattachées">+${item.more}</span>` : ''}</span><span class="fv-op${sub ? ' fv-wr' : ''}" title="${esc(item.sub)}">${esc(item.sub)}</span>`;
  const isOpen = name => state.gaps || !!api.state.settings.q.trim() || state.open.has(name);
  const gapHtml = ({ gaps, wait }) => (wait ? `<span class="fv-mu" title="${esc(wait.why)}">${esc(wait.label)}</span>` : gaps.length ? `<span class="fv-wr" title="${esc(gaps.map(gap => `${gap.label} : ${gap.why}`).join('\n'))}">${esc(gaps[0].label)}${gaps.length > 1 ? ` +${gaps.length - 1}` : ''}</span>` : '<span class="fv-ok is-ok" title="Le même des deux côtés">✓</span>');
  const seeButton = () => api.button('data-fv-show', 'Voir la ligne', 'Ouvre cette OPE dans le Dashboard', 'is-quiet');
  const fixButton = key => (state.fix === key ? api.button(`data-fv-sfix="${esc(key)}" aria-expanded="true"`, 'Refermer', '', 'is-quiet') : api.button(`data-fv-sfix="${esc(key)}" aria-expanded="false"`, 'Régler', 'Montre ici ce qui peut s\'écrire, d\'un clic'));
  const fixHtml = (key, at, why) => (state.fix === key ? `<tr class="fv-d"><td colspan="5">${global.FinanceV2Import.inPlaceHtml(lists, at, why)}</td></tr>` : '');
  function goHtml(row) {
    if (!row.gaps.length) return row.wait && row.wait.show ? seeButton() : '';
    if (row.fix || state.fix === row.id) return fixButton(row.id);
    if (lists && lists.readyKeys.includes(row.node)) return api.button('data-fv-golist="ready"', 'Relire', 'Le choix est gardé : le relire, puis l\'écrire', 'is-quiet');
    if (row.row && row.row.issue && row.row.issue.who === 'autre') return api.button('data-fv-mail', 'Signaler', 'Prépare un message à copier. Rien n\'est envoyé.', 'is-quiet');
    return row.row ? seeButton() : api.button('data-fv-lots', 'Aller à l\'import', 'Ouvre la page Import UB Invest', 'is-quiet');
  }
  function rowHtml(row) {
    const open = state.rows.has(row.id), has = at => row.gaps.some(gap => gap.at === at), can = row.funds.length > 0;
    const left = row.grist ? two(row.grist, has('name'), has('ope') || !row.ub, row.grist.id ? ` data-fv-project="${esc(row.grist.id)}"` : '') : NONE('g'), right = row.ub ? two(row.ub, has('name'), has('ope')) : NONE('u');
    return `<tr class="fv-r${open ? ' is-open' : ''}"${row.row ? ` data-fv-row="${esc(row.row.id)}"` : ''} data-fv-srow="${esc(row.id)}"><td>${can ? `<button type="button" class="fv-nb fv-stog" data-fv-stoggle="${esc(row.id)}" aria-expanded="${open}" title="${open ? 'Replier' : 'Voir'} ses financements">${CHEV}<span>${left}</span></button>` : `<span class="fv-nb fv-stog">${left}</span>`}</td>`
      + `<td title="${esc(sources.ligne)}">${money(row.grist && row.grist.att, has('amount'))}</td><td class="fv-ubs">${right}</td><td title="${esc(sources.att)}">${money(row.ub && row.ub.att, has('amount'))}</td><td><div class="fv-do">${gapHtml(row)}${goHtml(row)}</div></td></tr>${!row.gaps.length ? '' : fixHtml(row.id, { node: row.node, row: row.row && row.row.id, project: row.grist ? Number(row.grist.id) : 0 }, row.gaps[0].why)}${open ? row.funds.map(item => fundHtml(item, row)).join('') : ''}`;
  }
  function fundHtml(item, row) {
    const own = row.gaps.filter(gap => gap.code && gap.code === item.code), bad = own.some(gap => gap.at === 'ope'), amount = own.some(gap => gap.at === 'amount');
    return `<tr class="fv-sf"><td>${item.grist ? two(item.grist, bad) : NONE('g')}</td><td>${item.grist ? (item.grist.shared ? `<span class="fv-mu" title="${esc(`Total de l'OPE, partagée par ${item.grist.shared} projets : ${eur(item.grist.att)}`)}">partagée</span>` : money(item.grist.att, amount)) : '<span class="fv-mu">—</span>'}</td>`
      + `<td class="fv-ubs">${item.ub ? two(item.ub, bad) : NONE('u')}</td><td>${item.ub ? money(item.ub.att, amount) : '<span class="fv-mu">—</span>'}</td><td><div class="fv-do">${own.length && (item.grist || item.ub) ? `<span class="fv-mu" title="${esc(own.map(gap => gap.why).join(' '))}">${esc(own[0].label)}</span>` : ''}</div></td></tr>`;
  }
  function groupHtml(group) {
    const open = isOpen(group.name), name = (label, bad) => `<span class="fv-gn${bad ? ' fv-wr' : ''}">${esc(label)}</span>`, rows = group.rows.filter(row => row.gaps.length).length;
    return `<tr class="fv-g"><td><button type="button" class="fv-tg" data-fv-sgroup="${esc(group.name)}" aria-expanded="${open}">${CHEV}${group.grist ? name(group.grist, !!group.gap) : '<span class="fv-mu">—</span>'}<span class="fv-mu">${group.rows.length}</span></button></td><td title="${esc(sources.ligne)}">${money(group.g)}</td><td class="fv-ubs">${group.ub ? name(group.ub, !!group.gap) : NONE('u')}</td><td title="${esc(sources.att)}">${money(group.u)}</td>`
      + `<td><div class="fv-do">${group.gap ? `<span class="fv-wr" title="${esc(group.gap.why)}">${esc(group.gap.label)}</span>${fixButton(`p|${group.ub}`)}` : (rows ? `<span class="fv-wr">${plural(rows, 'écart')}</span>` : '<span class="fv-ok is-ok">✓</span>')}</div></td></tr>${group.gap ? fixHtml(`p|${group.ub}`, { programme: group.ub }, group.gap.why) : ''}${open ? group.rows.map(rowHtml).join('') : ''}`;
  }
  function html(v2) {
    const compare = global.FinanceV2Import.compare(api.state.settings);
    if (!compare || !compare.ready) return `<div class="fv-empty"><b>Aucun envoi d'UB Invest</b><p>Il n'y a encore rien à mettre en face de Grist.</p>${api.button('data-fv-goimport', 'Aller à l\'import')}</div>`;
    sources = api.sourcesOf(v2.ctx, []); // cette vue compare toujours tous les exercices
    lists = global.FinanceV2Import.model(v2);
    const toFix = new Map();
    (lists ? lists.groups : []).forEach(group => group.items.forEach(item => { if (item.group !== 'programme') { if (item.node) toFix.set(item.node, true); if (item.row) toFix.set(item.row, true); if (item.names) toFix.set(`p#${item.names.id}`, true); } })); // un acronyme à rétablir est rangé par projet, pas par dossier
    const t = shown = tree({ compare, v2, settings: api.state.settings, toFix, onlyGaps: state.gaps });
    if (!t.n) return `<div class="fv-empty"><b>Rien ici</b><p>Aucun projet ne correspond à ces filtres.</p>${api.button('data-fv-clear', 'Effacer les filtres')}</div>`;
    const every = t.groups.length > 0 && t.groups.every(group => isOpen(group.name)), forced = state.gaps || !!api.state.settings.q.trim();
    const S = sources, head = (name, sub, extra, source) => `<th scope="col"${source ? ` title="${esc(source)}"` : ''}><span class="fv-st">${name}</span><span class="fv-src">${sub}</span>${extra || ''}</th>`;
    return `<div class="fv-card"><table class="fv-table fv-struct" aria-label="Programme, projet, financements : Grist et UB Invest côte à côte"><colgroup><col class="fv-s0"><col class="fv-s1"><col class="fv-s0"><col class="fv-s1"><col></colgroup><thead><tr class="fv-chain">`
      + head('Grist', 'programme, projet, ligne OPE', forced ? '' : `<button type="button" class="fv-lk fv-fold" data-fv-sfold>${every ? 'Tout replier' : 'Tout déplier'}</button>`) + head('Ligne OPE', 'attribué', `<span class="fv-amt">${esc(plain(t.g))}</span>`, S.ligne)
      + head('UB Invest', 'programme, projet, financement') + head('Attribué', 'dernier envoi', `<span class="fv-amt">${esc(plain(t.u))}</span>`, S.att)
      + head('Écarts', `sur ${plural(t.n, 'projet')}`, `<span class="fv-amt">${t.gaps}</span>${t.gaps ? `<button type="button" class="fv-flag is-grey" data-fv-sgaps aria-pressed="${state.gaps}" title="Ne garder que les lignes qui diffèrent">${state.gaps ? 'Tout réafficher' : 'Montrer'}</button>` : ''}`)
      + `</tr></thead><tbody>${t.groups.map(groupHtml).join('')}</tbody></table></div>`;
  }

  const flip = (set, value) => { if (set.has(value)) set.delete(value); else set.add(value); };
  const actions = {
    'data-fv-sgroup': el => { flip(state.open, el.dataset.fvSgroup); api.render(); },
    'data-fv-stoggle': el => { flip(state.rows, el.dataset.fvStoggle); api.render(); },
    // Déplier ouvre les programmes : chaque projet dit déjà ses N° OPE des deux côtés ; ses financements s'ouvrent d'un clic sur sa ligne.
    'data-fv-sfold': () => { const every = shown.groups.every(group => state.open.has(group.name)); state.open = new Set(every ? [] : shown.groups.map(group => group.name)); if (every) state.rows.clear(); api.render(); },
    'data-fv-sgaps': () => { state.gaps = !state.gaps; api.render(); },
    'data-fv-sfix': el => { const key = el.dataset.fvSfix; state.fix = state.fix === key ? '' : key; api.render(); }
  };
  function resetState() { Object.assign(state, fresh()); shown = null; lists = null; }

  global.FinanceV2Structure = { install: given => { api = given; }, state, html, tree, actions, resetState, shown: () => shown };
})(window);
