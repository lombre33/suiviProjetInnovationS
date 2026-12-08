/**
 * Page Contrôle de gestion (04/12/2026, d'après la maquette et la liste des huit cas validées par Antoine).
 *
 * Page cachée, comme l'import : Alt+Maj+G, ou le lien « Ouvrir le contrôle de gestion » de l'onglet Écarts des alertes du Dashboard. Trois blocs : la chaîne des chiffres (attribué
 * Projets et OPE, comparables ; positionné retrouvé, engagé AE, payé CP, OPE seulement), les compteurs des huit cas (un clic filtre le tableau), un tableau par N° OPE avec un détail
 * dépliant. Le financeur (InnovationS par défaut, Idex, ou les deux) est la même bascule que les puces du Dashboard et se retient avec elles (Dash_bailleurs).
 * Règles de calcul : control-gestion-logic.js. Lit les données déjà chargées par la page Dashboard (jeu de données, dépenses, export UB Invest). N'écrit RIEN dans les données du projet.
 * Deuxième vue « Structure UB Invest » (04/12/2026, Antoine : « recréer la structure d'UB Invest (Programme > Projet > Financements) et la comparer à la version du Dashboard pour voir les projets manquants, puis
 * les financements manquants ou en trop ») : l'arbre de l'export relu par les fonctions de l'import (structure-compare-logic.js), comparé aux projets et aux lignes OPE de Grist. Lecture seule.
 * Seule exception : le bouton « Comparer à UB Invest » (bandeau de l'attribué) ouvre une bulle où l'on tape le total attribué de chaque année tel que le site d'UB Invest l'affiche ; ces
 * totaux sont comparés au total OPE et au total Projets de l'année et retenus par personne (Preferences_Widget, colonne Dash_ub_totaux, via le Dashboard).
 */
(function (global) {
  'use strict';

  const L = global.DashboardLogic;
  const C = global.ControlGestionLogic;
  const esc = value => CoreUtils.escapeHtml(value);
  const $ = id => document.getElementById(id);
  const table = name => (global.CoreState && CoreState.getTable(name)) || [];
  const VIEW_ID = 'view-controle-gestion';
  const FIN_LABELS = { inn: 'InnovationS', idex: 'Idex', both: 'Les deux' };

  const freshState = () => ({ status: 'idle', error: '', filter: new Set(), search: '', open: new Set(), model: null, ubOpen: false, view: 'montants', sFilter: new Set(), sSearch: '', sOpen: new Set(), sPgOpen: new Set(), sPgShut: new Set(), sEmbed: null, sAuto: true, sLast: null, structure: null });
  const state = freshState();

  const eur = value => L.eur(value);
  const plain = value => L.eur(value).replace(/\s€$/, '');
  const signed = value => `${value > 0 ? '+' : (value < 0 ? '−' : '')}${L.eur(Math.abs(value))}`;
  const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
  const cell = value => (value === null || value === undefined ? '<span class="cg-none">—</span>' : esc(plain(value)));

  function buildModel() {
    const P = global.DashboardPage;
    if (!P || !C) return null;
    return C.compute({
      dataset: P.getDataset(), lignes: table('Lignes_OPE'), grands: P.state.grands, depenses: P.state.expenses, financeurs: P.state.financeurs,
      bailleur: { innovations: P.state.innovations !== false, idex: !!P.state.idex }
    });
  }
  function refresh() { state.model = buildModel(); render(); }

  // --- Doublons de Projets (point 14, 07/12/2026) : une anomalie comme les autres, posée sur la ligne du projet, avec « Fusionner… » sur place (js/pages/duplicates-ui.js) ---
  const DUP = () => global.DuplicatesUI || null;
  const dupFirst = ids => { const D = DUP(); return D ? (ids || []).find(id => D.groupOfProject(id)) || 0 : 0; };
  const dupIdsOfNode = node => [node.project && node.project.id].concat((node.family || []).map(member => member.id), (node.candidates || []).map(item => item.id)).map(Number).filter(Boolean);
  const dupRecent = () => (DUP() ? DUP().recentHtml() : '');
  function dupWarm() {
    const D = DUP();
    if (D) D.warm('cg', () => { const view = $(VIEW_ID); if (view && !view.classList.contains('hidden')) render(); });
  }

  // --- Détail d'une ligne ------------------------------------------------------------------------------
  const SOURCES = {
    1: '<span class="cg-pill is-p">Projets</span><span class="cg-pill is-o">OPE</span>', 2: '<span class="cg-pill is-p">Projets</span><span class="cg-pill is-o">OPE</span>',
    3: '<span class="cg-pill is-o">OPE</span>', 4: '<span class="cg-pill is-o">OPE</span>', 5: '<span class="cg-pill is-o">OPE</span>',
    6: '<span class="cg-pill is-d">retrouvé</span><span class="cg-pill is-o">OPE</span>', 7: '<span class="cg-pill is-o">OPE</span>'
  };
  function whyHtml(unit, n) {
    const years = Object.values(unit.yearsO).reduce((a, b) => a + b, 0);
    if (n === 1) {
      return `Projets <b>${esc(eur(unit.attP))}</b> · OPE <b>${esc(eur(unit.attO))}</b> · écart <b>${esc(signed(unit.ecart))}</b>`
        + (unit.financeurs.length > 1 ? ' · OPE à plusieurs financeurs : l\'écart peut venir de la part d\'un autre financeur' : '')
        + (unit.multi ? ' · plusieurs lignes OPE sur un même rang : comparées ensemble' : '');
    }
    if (n === 2) {
      return unit.attP === null ? 'Ligne OPE sans projet rattaché : relier la ligne à son projet (onglet Budget et OPE de la fiche projet).'
        : `Projet avec un montant saisi (<b>${esc(eur(unit.attP))}</b>) mais sans ligne OPE reliée : « Écrire » dans l'import UB Invest, ou relier la ligne dans la fiche projet.`;
    }
    if (n === 3) {
      const rest = unit.attO - years;
      return `Total OPE <b>${esc(eur(unit.attO))}</b> · somme des années 2022-2026 <b>${esc(eur(years))}</b> · `
        + (rest > 0 ? `reste <b>${esc(eur(rest))}</b> hors 2022-2026 (rangé dans « Sans année » du Dashboard)` : `années au-dessus du total de <b>${esc(eur(-rest))}</b>`);
    }
    if (n === 4) return `Engagé <b>${esc(eur(unit.ae))}</b> et payé <b>${esc(eur(unit.cp))}</b> pour un attribué à 0 : montants UB Invest pas encore écrits sur cette ligne, ou attribution à saisir.`;
    if (n === 5) return `Payé <b>${esc(eur(unit.cp))}</b> au-dessus de l'engagé <b>${esc(eur(unit.ae))}</b> (${esc(eur(unit.cp - unit.ae))} de plus).`;
    if (n === 6) {
      return `Positionné AE d'UB Invest <b>${esc(eur(unit.posAE))}</b> (retrouvé : engagé ${esc(eur(unit.ae))} + disponible ${esc(eur(unit.dispoAE))}) · attribué <b>${esc(eur(unit.attO))}</b> · écart <b>${esc(signed(unit.posAE - unit.attO))}</b>. `
        + 'Le positionné n\'est pas une colonne de l\'export mais se retrouve exactement ; à confirmer avec l\'écran d\'UB Invest.';
    }
    return unit.detail.any
      ? `Ligne OPE : engagé <b>${esc(eur(unit.ae))}</b>, payé <b>${esc(eur(unit.cp))}</b> · détail des dépenses : engagé <b>${esc(eur(unit.detail.ae))}</b>, payé <b>${esc(eur(unit.detail.cp))}</b>`
      : `Aucun détail de dépense importé pour cette OPE (engagé ${esc(eur(unit.ae))}, payé ${esc(eur(unit.cp))} sur la ligne).`;
  }
  function yearsTable(unit) {
    const years = C.PROJECT_YEARS, all = L.OPE_YEARS;
    const sumP = years.reduce((total, year) => total + (unit.yearsP[year] || 0), 0), sumO = all.reduce((total, year) => total + unit.yearsO[year], 0);
    const head = `<tr><th></th>${all.map(year => `<th>${year}</th>`).join('')}<th title="Ce qui n'est pas dans les années affichées (après 2026, ou avant 2022)">Reste</th><th>Total</th></tr>`;
    const projRow = unit.attP === null ? `<tr><td>Projets</td>${all.map(() => '<td class="cg-none">—</td>').join('')}<td class="cg-none">—</td><td class="cg-none">—</td></tr>`
      : `<tr><td>Projets</td>${all.map(year => (year < 2023 ? '<td class="cg-none">—</td>' : `<td${unit.attO !== null && unit.hasYears && Math.abs((unit.yearsP[year] || 0) - unit.yearsO[year]) > C.TOLERANCE ? ' class="is-diff"' : ''}>${esc(plain(unit.yearsP[year] || 0))}</td>`)).join('')}<td>${esc(plain(Math.max(0, unit.attP - sumP)))}</td><td>${esc(plain(unit.attP))}</td></tr>`;
    const opeRow = unit.attO === null ? `<tr><td>OPE</td>${all.map(() => '<td class="cg-none">—</td>').join('')}<td class="cg-none">—</td><td class="cg-none">—</td></tr>`
      : `<tr><td>OPE</td>${all.map(year => `<td>${esc(plain(unit.yearsO[year]))}</td>`).join('')}<td>${esc(plain(Math.max(0, unit.attO - sumO)))}</td><td>${esc(plain(unit.attO))}</td></tr>`;
    return `<div class="cg-sc"><table class="cg-mini"><thead>${head}</thead><tbody>${projRow}${opeRow}</tbody></table></div>`;
  }
  function consoTable(unit) {
    if (unit.attO === null || !unit.hasConso) return '';
    const row = (label, consumed, dispo, pos) => `<tr><td>${label}</td><td>${esc(plain(consumed))}</td><td>${esc(plain(dispo))}</td><td>${esc(plain(pos))}</td></tr>`;
    return `<h3 style="margin-top:10px">Consommation de l'OPE <span class="cg-pill is-o" style="margin-left:4px">OPE</span></h3><div class="cg-sc"><table class="cg-mini"><thead><tr><th></th><th>Consommé</th><th>Disponible</th><th title="Retrouvé : consommé + disponible. Le positionné (positionneAe, positionneCp) n'est pas une colonne de l'export. Seul le positionné AE se compare à l'attribué.">Positionné</th></tr></thead><tbody>`
      + row('Engagé (AE)', unit.ae, unit.dispoAE, unit.posAE) + row('Payé (CP)', unit.cp, unit.dispoCP, unit.posCP) + '</tbody></table></div>'
      + `<p class="cg-note">Valable pour toute l'OPE : le consommé et le disponible ne se répartissent pas par financeur. Attribué de l'OPE : ${esc(eur(unit.attO))}.</p>`;
  }
  function financeursTable(unit) {
    if (unit.financeurs.length < 2) return '';
    return `<div class="cg-fin"><h3>Attribué par financeur</h3><div class="cg-sc"><table class="cg-mini"><thead><tr><th>Financeur</th><th>Attribué</th></tr></thead><tbody>${unit.financeurs.map(item => `<tr><td>${esc(item.name)}</td><td>${esc(plain(item.att))}</td></tr>`).join('')}</tbody></table></div></div>`;
  }
  function detailHtml(unit) {
    const dupId = dupFirst(unit.projects.map(project => project.id));
    const dupLi = dupId ? `<li><span class="cg-cb is-bad" aria-hidden="true">≡</span><span>${DUP().noteHtml(dupId)} ${DUP().mergeButtonHtml(dupId, 'cg-act')} ${DUP().dismissButtonHtml(dupId, 'cg-link')}</span></li>` : '';
    const why = unit.cases.length || dupId
      ? `<ul class="cg-why">${dupLi}${unit.cases.map(n => { const def = C.CASE_BY_N.get(n); return `<li><span class="cg-cb is-${def.tone}">${n}</span><span><b>${esc(def.label)}</b>${SOURCES[n]}<br>${whyHtml(unit, n)}</span></li>`; }).join('')}</ul>`
      : '<p class="cg-okmark">Aucun écart sur cette OPE.</p>';
    const links = unit.lineIds.map((id, index) => `<button type="button" class="cg-link" data-cg-ope-open="${esc(id)}">Ouvrir la ligne OPE ${esc(unit.codes[index] || '')}</button>`)
      .concat(unit.projects.slice(0, 4).map(project => `<button type="button" class="cg-link" data-cg-project="${esc(project.id)}">Ouvrir ${esc(project.label)}</button>`)).join('');
    return `<div class="cg-dgrid"><div><h3>Ce qui diffère</h3>${why}${links ? `<div class="cg-links">${links}</div>` : ''}</div>`
      + `<div><h3>Attribué par année</h3>${yearsTable(unit)}${consoTable(unit)}${financeursTable(unit)}</div></div>`;
  }

  // --- Tableau ---------------------------------------------------------------------------------------------
  function rowHtml(unit) {
    const open = state.open.has(unit.id);
    const code = unit.codes.length ? unit.codes.map((one, i) => OpeType.iconFor({ id: unit.lineIds[i], code: one }) + opeRef(one, unit.lineIds[i])).join(' + ') : '<span class="cg-none">sans OPE</span>';
    const first = unit.projects[0];
    const name = first ? `${projectRef(first)}${unit.projects.length > 1 ? ` <span class="cg-none">+${unit.projects.length - 1}</span>` : ''}` : '<span class="cg-none">Aucun projet</span>';
    const ecart = unit.ecart === null ? '<span class="cg-none">—</span>' : (Math.abs(unit.ecart) <= C.TOLERANCE ? '<span class="cg-ecart is-ok">0</span>' : `<span class="cg-ecart is-diff">${esc(signed(unit.ecart))}</span>`);
    const pos = unit.attO !== null && unit.hasConso ? unit.posAE : null;
    const dupFlagHtml = DUP() ? DUP().flagHtml(dupFirst(unit.projects.map(project => project.id)), 'cg-pill is-w') : '';
    const cases = unit.cases.length || dupFlagHtml ? `<div class="cg-cases">${dupFlagHtml}${unit.cases.map(n => { const def = C.CASE_BY_N.get(n); return `<span class="cg-cb is-${def.tone}" title="${esc(def.label)}">${n}</span>`; }).join('')}</div>` : '<span class="cg-okmark">OK</span>';
    const sub = unit.libelle ? `<small>${esc(unit.libelle)}</small>` : '';
    return `<tr class="cg-main" data-cg-row="${esc(unit.id)}" tabindex="0" aria-expanded="${open}"><td class="cg-code"><span class="cg-chev" aria-hidden="true">›</span>${code}</td><td class="cg-proj">${name}${sub}</td>`
      + `<td class="is-r">${cell(unit.attP)}</td><td class="is-r">${cell(unit.attO)}</td><td class="is-r">${ecart}</td><td class="is-r">${cell(pos)}</td>`
      + `<td class="is-r">${cell(unit.attO === null ? null : unit.ae)}</td><td class="is-r">${cell(unit.attO === null ? null : unit.cp)}</td><td>${cases}</td></tr>`
      + `<tr class="cg-det" data-cg-detail="${esc(unit.id)}"${open ? '' : ' hidden'}><td colspan="9">${open ? detailHtml(unit) : ''}</td></tr>`;
  }
  function tableHtml(units) {
    return `<table><thead><tr><th colspan="2"></th><th class="is-g is-cmp" colspan="3">Attribué : comparable</th><th class="is-g is-one" colspan="3">Seulement dans l'OPE</th><th></th></tr>`
      + '<tr><th>N° OPE</th><th title="Acronyme du projet (à défaut d\'acronyme, son titre complet)">Acronyme</th><th class="is-r">Projets</th><th class="is-r">OPE</th><th class="is-r" title="OPE − Projets">Écart</th><th class="is-r" title="Déduit : engagé + disponible">Positionné</th><th class="is-r">Engagé AE</th><th class="is-r">Payé CP</th><th>Cas</th></tr></thead>'
      + `<tbody>${units.map(rowHtml).join('')}</tbody></table>${units.length ? '' : '<div class="cg-empty">Aucune OPE pour ce filtre.</div>'}`;
  }
  function renderTable() {
    const m = state.model, host = $('cg-tbl');
    if (!m || !m.available || !host) return;
    const units = C.filterUnits(m.units, state.filter, state.search);
    host.innerHTML = tableHtml(units);
    const picked = Array.from(state.filter).sort();
    const sum = $('cg-sum'), reset = $('cg-reset');
    if (sum) sum.textContent = `${plural(units.length, 'OPE', 'OPE')} sur ${m.units.length}${picked.length ? ` · filtre : ${picked.map(n => `cas ${n}`).join(', ')}` : ''}${state.search ? ` · recherche « ${state.search} »` : ''}`;
    if (reset) reset.hidden = !picked.length && !state.search;
  }

  // --- Blocs du haut ---------------------------------------------------------------------------------------
  function chainHtml(m) {
    const t = m.totals;
    const pct = value => (t.attO > 0 ? `${L.pctLabel(value / t.attO)} de l'attribué OPE` : '');
    const posNote = `Écart positionné − attribué OPE : <span class="cg-delta">${esc(signed(t.posEcart))}</span>`;
    return '<div class="cg-chain">'
      + `<div class="cg-grp is-cmp"><div class="cg-grp-h"><b>Attribué : deux sources, comparables</b>${ubButtonHtml()}</div><div class="cg-tiles2">`
      + `<div class="cg-tile"><i>Attribué dans Projets</i><strong>${esc(eur(t.attP))}</strong><span class="cg-pill is-p">Projets (saisi)</span><small>Écart OPE − Projets : <span class="cg-delta">${esc(signed(t.ecart))}</span></small></div>`
      + `<div class="cg-tile"><i>Attribué dans l'OPE</i><strong>${esc(eur(t.attO))}</strong><span class="cg-pill is-o">OPE (UB Invest)</span><small>Somme des lignes de l'export</small></div></div></div>`
      + `<div class="cg-grp"><b>Seulement dans l'OPE : rien à comparer dans Projets</b><div class="cg-tiles3">`
      + `<div class="cg-tile"><i>Positionné</i><strong>${esc(eur(t.pos))}</strong><span class="cg-pill is-d" title="Retrouvé : engagé + disponible AE. Pas une colonne de l'export.">Retrouvé : engagé + disponible</span><small>${posNote}</small></div>`
      + `<div class="cg-tile"><i>Engagé (AE)</i><strong>${esc(eur(t.ae))}</strong><span class="cg-pill is-o">OPE</span><small>${esc(pct(t.ae))}</small></div>`
      + `<div class="cg-tile"><i>Payé (CP)</i><strong>${esc(eur(t.cp))}</strong><span class="cg-pill is-o">OPE</span><small>${esc(pct(t.cp))}</small></div></div></div>${state.ubOpen ? ubPopHtml() : ''}</div>`;
  }

  // --- Totaux d'UB Invest saisis (bulle du bandeau « Attribué ») ------------------------------------------------
  const ubMode = () => (global.DashboardPage ? global.DashboardPage.bailleurMode() : 'inn');
  const ubEntered = () => (global.DashboardPage && global.DashboardPage.getUbTotals ? global.DashboardPage.getUbTotals() : { inn: {}, idex: {} });
  const ubCompare = () => C.compareUb(state.model, ubEntered(), ubMode());
  function ubLabel(cmp) {
    if (!cmp.entered) return 'Comparer à UB Invest';
    return cmp.differing ? `UB Invest : ${plural(cmp.differing, 'année en écart', 'années en écart')}` : 'UB Invest : concorde';
  }
  const ubClass = cmp => `cg-ubbtn${cmp.entered ? (cmp.differing ? ' is-diff' : ' is-ok') : ''}`;
  function ubButtonHtml() {
    const cmp = ubCompare();
    return `<button type="button" class="${ubClass(cmp)}" data-cg-ub-toggle aria-expanded="${state.ubOpen}" aria-controls="cg-ub" title="Taper le total attribué de chaque année tel que le site d'UB Invest l'affiche, pour le comparer aux totaux calculés">${esc(ubLabel(cmp))}</button>`;
  }
  const ubDiff = value => (value === null ? '<span class="cg-none">—</span>' : (Math.abs(value) <= C.TOLERANCE ? '<span class="cg-ecart is-ok">0</span>' : `<span class="cg-ecart is-diff">${esc(signed(value))}</span>`));
  const ubCalcCells = row => `<td class="is-r">${cell(row.o)}</td><td class="is-r">${ubDiff(row.eo)}</td><td class="is-r">${cell(row.p)}</td><td class="is-r">${ubDiff(row.ep)}</td>`;
  function ubPopHtml() {
    const mode = ubMode(), both = mode === 'both', cmp = ubCompare(), who = mode === 'idex' ? 'idex' : 'inn';
    const rows = cmp.rows.map(row => {
      const input = `<input type="text" inputmode="decimal" class="cg-ubin" data-cg-ub-input="${row.year}" autocomplete="off" aria-label="Total attribué ${row.year} dans UB Invest, en euros" placeholder="${both ? '—' : 'ex. 1 250 000'}"`
        + `${both ? ' disabled' : ''} value="${row.ub === null ? '' : esc(plain(row.ub))}">`;
      return `<tr data-cg-ub-year="${row.year}"><th scope="row">${row.year}</th><td>${input}</td>${ubCalcCells(row)}</tr>`;
    }).join('');
    const total = cmp.total
      ? `<td class="is-r">${esc(plain(cmp.total.ub))}</td>${ubCalcCells({ o: cmp.total.o, eo: cmp.total.eo, p: cmp.total.p, ep: cmp.total.ep })}`
      : `<td class="is-r cg-none">—</td><td class="is-r cg-none">—</td><td class="is-r cg-none">—</td><td class="is-r cg-none">—</td><td class="is-r cg-none">—</td>`;
    return `<div class="cg-ub" id="cg-ub" role="group" aria-label="Totaux attribués par année dans UB Invest">`
      + `<div class="cg-ub-h"><b>Total attribué par année, tel qu'UB Invest l'affiche</b><span class="cg-pill is-d">${esc(FIN_LABELS[mode])}</span><button type="button" class="cg-link" data-cg-ub-close aria-label="Fermer">Fermer</button></div>`
      + `<div class="cg-sc"><table class="cg-mini cg-ubtbl"><thead><tr><th>Année</th><th>UB Invest (à saisir)</th><th>OPE</th><th title="UB Invest − OPE">UB − OPE</th><th>Projets</th><th title="UB Invest − Projets">UB − Projets</th></tr></thead>`
      + `<tbody>${rows}</tbody><tfoot><tr class="cg-ubtot" data-cg-ub-total><th scope="row" title="Seules les années saisies sont additionnées">Années saisies</th>${total}</tr></tfoot></table></div>`
      + `<p class="cg-note">${both ? '« Les deux » additionne les totaux saisis pour InnovationS et pour Idex : choisis l\'un des deux financeurs pour les modifier.'
        : `Tape, pour ${esc(FIN_LABELS[who])}, le total attribué que le site d'UB Invest affiche pour chaque année ; laisse vide pour ne pas comparer. Écart = UB Invest − l'autre source.`} `
      + 'Les montants saisis sont retenus pour toi dans Grist (Preferences_Widget) ; rien d\'autre n\'est écrit.</p></div>';
  }
  // Après une saisie : seuls les chiffres calculés et le libellé du bouton changent, le champ en cours de frappe n'est pas redessiné.
  function updateUbCells() {
    const cmp = ubCompare(), pop = $('cg-ub');
    const btn = document.querySelector('[data-cg-ub-toggle]');
    if (btn) { btn.className = ubClass(cmp); btn.textContent = ubLabel(cmp); }
    if (!pop) return;
    cmp.rows.forEach(row => {
      const tr = pop.querySelector(`[data-cg-ub-year="${row.year}"]`);
      if (!tr) return;
      Array.from(tr.children).slice(2).forEach(td => td.remove());
      tr.insertAdjacentHTML('beforeend', ubCalcCells(row));
    });
    const tot = pop.querySelector('[data-cg-ub-total]');
    if (tot) tot.innerHTML = `<th scope="row" title="Seules les années saisies sont additionnées">Années saisies</th>${cmp.total
      ? `<td class="is-r">${esc(plain(cmp.total.ub))}</td>${ubCalcCells({ o: cmp.total.o, eo: cmp.total.eo, p: cmp.total.p, ep: cmp.total.ep })}`
      : '<td class="is-r cg-none">—</td><td class="is-r cg-none">—</td><td class="is-r cg-none">—</td><td class="is-r cg-none">—</td><td class="is-r cg-none">—</td>'}`;
  }
  function onUbChange(input) {
    const P = global.DashboardPage, year = Number(input.getAttribute('data-cg-ub-input'));
    if (!P || !P.setUbTotal || ubMode() === 'both') return;
    const value = C.parseAmount(input.value);
    if (Number.isNaN(value)) { input.classList.add('is-bad'); input.setAttribute('aria-invalid', 'true'); input.title = 'Montant non reconnu : tape des chiffres, par exemple 1 250 000 ou 1250000,50.'; return; }
    input.classList.remove('is-bad'); input.removeAttribute('aria-invalid'); input.removeAttribute('title');
    P.setUbTotal(ubMode(), year, value);
    input.value = value === null ? '' : plain(value);
    updateUbCells();
  }
  function closeUbInPlace() {
    state.ubOpen = false;
    const pop = $('cg-ub'), btn = document.querySelector('[data-cg-ub-toggle]');
    if (pop) pop.remove();
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }
  function setUbOpen(open, focus) {
    state.ubOpen = open; render();
    const target = open ? document.querySelector('[data-cg-ub-input]:not([disabled])') || document.querySelector('[data-cg-ub-toggle]') : document.querySelector('[data-cg-ub-toggle]');
    if (focus && target && target.focus) target.focus();
  }
  function chipHtml(m, def) {
    const disabled = def.n === 7 && !m.hasDetail;
    const count = m.counts[def.n] || 0;
    const tone = disabled ? 'is-info' : (count === 0 ? 'is-zero' : `is-${def.tone}`);
    const title = disabled ? 'Aucun détail de dépense importé (Depenses_OPE vide) : rien à comparer.' : def.help;
    return `<button type="button" class="cg-cnt ${tone}" data-cg-case="${def.n}" aria-pressed="${state.filter.has(def.n)}" title="${esc(title)}"${disabled ? ' disabled' : ''}><span class="cg-num">${def.n}</span>${esc(def.label)} <b>${disabled ? '—' : count}</b></button>`;
  }
  function barHtml(m) {
    const b = m.bar, total = b.tableTotal;
    const width = value => (total > 0 ? `${Math.max(0, value / total * 100).toFixed(2)}%` : '0%');
    const other = m.scope.idex && !m.scope.innovations ? 'Autres financeurs (InnovationS)' : (m.scope.idex ? 'Hors périmètre' : 'Autres financeurs (Idex…)');
    return `<div class="cg-bar" role="img" aria-label="Du total de la table Lignes_OPE au total affiché"><span class="is-s1" style="width:${width(b.shown)}"></span><span class="is-s2" style="width:${width(b.other)}"></span><span class="is-s3" style="width:${width(b.unlinked)}"></span></div>`
      + `<div class="cg-legend"><span><i style="background:var(--accent)"></i>Affiché <b>${esc(L.compact(b.shown))}</b></span>`
      + (b.other > 0 ? `<span><i style="background:var(--cg-proj);opacity:.8"></i>${esc(m.scope.idex && m.scope.innovations ? 'Hors périmètre' : other)} <b>${esc(L.compact(b.other))}</b></span>` : '')
      + (b.unlinked > 0 ? `<span title="Lignes de Lignes_OPE sans N° OPE, ou un second exemplaire d'un N° OPE déjà listé"><i style="background:var(--text-faint);opacity:.7"></i>Sans N° OPE ou en double <b>${esc(L.compact(b.unlinked))}</b></span>` : '')
      + `<span>Total de la table <b>${esc(L.compact(total))}</b></span></div>`;
  }
  function casesHtml(m) {
    const family = name => C.CASES.filter(def => def.family === name).map(def => chipHtml(m, def)).join('');
    return '<div class="cg-fam">'
      + `<div class="cg-card"><span class="cg-t">A · Attribué<span>Projets ou OPE</span></span><div class="cg-row">${family('A')}</div></div>`
      + `<div class="cg-card"><span class="cg-t">B · Consommation<span>OPE seulement</span></span><div class="cg-row">${family('B')}</div></div>`
      + `<div class="cg-card"><span class="cg-t">C · Total affiché<span>lecture, pas une erreur</span></span>${barHtml(m)}</div></div>`;
  }
  function topHtml() {
    const structure = state.view === 'structure';
    const views = [['montants', 'Montants', 'Attribué, engagé, payé : les cas à repérer par N° OPE'], ['structure', 'Structure', 'Structure UB Invest : Programme > Projet > Financements d\'UB Invest comparés au Dashboard']]
      .map(([key, label, title]) => `<button type="button" data-cg-view="${key}" class="${state.view === key ? 'is-on' : ''}" aria-pressed="${state.view === key}" title="${esc(title)}">${label}</button>`).join('');
    // Un seul bandeau : les entrées du sous-header (Dashboard | Import UB Invest | Contrôle de gestion) sont dans cette barre, la bande du haut est cachée (SubNav, INLINE).
    return `<div class="project-filters cg-top" role="group" aria-label="Navigation et filtres du contrôle de gestion"><h2 class="visually-hidden">Contrôle de gestion</h2>`
      + (global.SubNav ? global.SubNav.tabsHtml('cg') : '')
      + `<div class="cg-seg" role="group" aria-label="Vue">${views}</div>`
      + (global.SubNav ? global.SubNav.finHtml() : '') // le financeur du sous-header, sur les deux vues (Montants ET Structure)
      + `<label class="filter-search"><span class="visually-hidden">Recherche</span><input id="cg-search" type="search" placeholder="${structure ? 'Acronyme, titre complet, programme, N° OPE…' : 'N° OPE, acronyme…'}" autocomplete="off" value="${esc(structure ? state.sSearch : state.search)}"></label></div>`;
  }
  function footHtml() {
    return '<div class="cg-foot"><p><b>Lecture :</b> « Projets » = budget saisi dans les projets rattachés (OPE 1 à 4). « OPE » = lignes de l\'export UB Invest, tous financeurs de l\'OPE ; le financeur choisi en haut est le bailleur de l\'OPE, comme au Dashboard. '
      + 'Le positionné n\'est pas une colonne de l\'export : il se retrouve (engagé + disponible AE, exact d\'après le script d\'export) et peut différer de l\'attribué ; à confirmer avec l\'écran d\'UB Invest. « Écart » = OPE − Projets. Lecture seule : rien n\'est écrit dans Grist.</p></div>';
  }

  // --- Vue « Structure UB Invest » ---------------------------------------------------------------------------
  const SC = () => global.StructureCompareLogic; // lu à l'appel : ce script est chargé avant structure-compare-logic.js
  // Le calcul rejoue la review de l'import : mémorisé tant que l'export, le brouillon et les tables de Grist ne changent pas.
  function structureModel() {
    const P = global.DashboardPage;
    if (!P || !SC() || !P.importInputs) return null;
    const input = P.importInputs();
    if (!input) return { ready: false, empty: true };
    input.fin = P.bailleurMode(); // le financeur du sous-header : les dossiers d'un autre financeur ne sont ni listés ni comptés
    const sig = [input.rows, input.lots, input.projets, input.lignes, input.programmes, input.grandsProgrammes, input.draftJson, input.fin];
    if (state.structure && state.structure.sig.every((item, index) => item === sig[index])) return state.structure.model;
    const model = SC().compute(input);
    state.structure = { sig, model };
    return model;
  }
  const findNode = (model, key) => (model && model.ready ? model.programmes.flatMap(group => group.projects).find(node => node.key === key) : null);
  const FILTER_MARK = { missing: '✕', confirm: '?', programme: '≠', valeurs: '≠', todo: '▲', finMissing: '−', finExtra: '+' };
  function sChipHtml(model, def) {
    const count = model.counts.byFilter[def.key] || 0;
    const tone = count === 0 ? 'is-zero' : `is-${def.tone}`;
    return `<button type="button" class="cg-cnt ${tone}" data-cg-sfilter="${def.key}" aria-pressed="${state.sFilter.has(def.key)}" title="${esc(def.help)}"><span class="cg-num">${FILTER_MARK[def.key]}</span>${esc(def.label)} <b>${count}</b></button>`;
  }
  function structureCardsHtml(model) {
    const c = model.counts, chip = key => sChipHtml(model, SC().FILTERS.find(def => def.key === key));
    const confirm = c.projects.probable + c.projects.ambiguous;
    const finExtra = c.financements.extraOpes + c.financements.extraFinanceurs;
    return '<div class="cg-fam">'
      + `<div class="cg-card"><span class="cg-t">Projets<span>${plural(c.projects.ub, 'dossier', 'dossiers')} dans UB Invest · ${plural(c.programmes.ub, 'programme', 'programmes')}</span></span><div class="cg-row">${chip('missing')}${chip('confirm')}${chip('programme')}${chip('valeurs')}${chip('todo')}</div>`
        + `<div class="cg-legend"><span><b>${c.projects.found}</b> retrouvés dans le Dashboard</span>${confirm ? `<span><b>${confirm}</b> à confirmer</span>` : ''}${c.programmes.unknown ? `<span><b>${c.programmes.unknown}</b> programme${c.programmes.unknown > 1 ? 's' : ''} inconnu${c.programmes.unknown > 1 ? 's' : ''} de Grist</span>` : ''}<span title="Dans la review de l'import : projets qui n'attendent plus que « Écrire » (prêts), ou déjà à jour"><b>${c.imp.ready}</b> prêts à écrire · <b>${c.imp.same}</b> à jour</span></div></div>`
      + `<div class="cg-card"><span class="cg-t">Financements<span>${plural(c.financements.ub, 'ligne', 'lignes')} d'export (N° OPE × financeur × ligne budgétaire)</span></span><div class="cg-row">${chip('finMissing')}${chip('finExtra')}</div>`
        + `<div class="cg-legend"><span><b>${c.financements.ok}</b> dans le Dashboard</span><span><b>${c.financements.missing}</b> manquantes</span><span><b>${finExtra}</b> en trop</span>${c.financements.inMissingProjects ? `<span><b>${c.financements.inMissingProjects}</b> dans des projets absents</span>` : ''}</div>`
          + `<div class="cg-legend" title="Chaque écart propose son correctif, dans le détail d'un dossier"><span>Correctifs :</span><span><b>${c.fixes.auto}</b> réglés par « Écrire »</span><span><b>${c.fixes.choice}</b> choix à faire dans l'import</span><span><b>${c.fixes.manual}</b> à la main</span>${c.fixes.done ? `<span><b>${c.fixes.done}</b> posé${c.fixes.done > 1 ? 's' : ''} au brouillon</span>` : ''}</div></div>`
      + `<div class="cg-card"><span class="cg-t">Seulement dans le Dashboard<span>à part, en bas de page</span></span><div class="cg-legend"><span><b>${c.projects.extra}</b> projet${c.projects.extra > 1 ? 's' : ''} avec une ligne OPE, sans dossier d'export</span><span><b>${c.programmes.extra}</b> programme${c.programmes.extra > 1 ? 's' : ''} sans projet dans l'export</span></div></div></div>`;
  }
  const ST_PILL = { found: 'is-d', probable: 'is-w', ambiguous: 'is-w', blocked: 'is-b', missing: 'is-b' };
  const ICON_TODO = '<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true" focusable="false"><path d="M8 1.6 15 14H1z" fill="currentColor" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="M8 6v4" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/><circle cx="8" cy="12" r=".9" fill="#fff"/></svg>';
  // Le dossier dans la review de l'import (Antoine, 07/12/2026) : « À régler » = au moins une case rouge ou orange, ou une ligne de Grist à vérifier.
  const IMP_LABEL = { todo: 'À régler dans l\'import', later: 'Mis de côté (⏱ Plus tard)', ready: 'Prêt à écrire', same: 'À jour dans l\'import', skip: 'Écarté dans l\'import' };
  const impOpen = node => node.imp.status === 'todo' || node.imp.gristPending > 0;
  function impTitle(node) {
    const lines = [IMP_LABEL[node.imp.status] + (node.imp.gristPending ? ` · ${plural(node.imp.gristPending, 'ligne de Grist à vérifier', 'lignes de Grist à vérifier')}` : '')].concat(node.imp.causes.slice(0, 5).map(cause => `• ${cause}`));
    if (node.imp.causes.length > 5) lines.push(`… et ${node.imp.causes.length - 5} autre${node.imp.causes.length - 5 > 1 ? 's' : ''}`);
    lines.push('Cliquer pour ouvrir ce dossier dans l\'import.');
    return lines.join('\n');
  }
  // Ce que le côté UB Invest additionne pour une OPE : sa part dans ce dossier + celle de chaque autre dossier qui cite le même N° OPE (Grist porte le total de la ligne).
  const othersText = others => others.slice(0, 2).map(part => `${eur(part.att)} (${part.name})`).join(' + ') + (others.length > 2 ? ` + ${others.length - 2} autre${others.length > 3 ? 's' : ''}` : '');
  // Le côté UB Invest d'un écart de montant : la part de ce dossier pour une OPE partagée (jamais le total de l'OPE), le montant de la ligne sinon.
  const ubSide = item => `${eur(item.e)} dans UB Invest`;
  const gapWords = item => (item.byPart ? `part de ce projet ${eur(item.g)} dans Grist, ${ubSide(item)}` : `montant attribué ${eur(item.g)} dans Grist, ${ubSide(item)}`);
  const valuesTitle = node => [node.nameGap ? `Acronyme : « ${node.nameGap.g} » dans Grist, « ${node.nameGap.e} » dans UB Invest${node.nameGap.identical.length ? ` (même acronyme que ${node.nameGap.identical.map(item => item.label).slice(0, 3).join(', ')}…)` : ''}` : ''].concat(node.amountGaps.map(item => `${item.code} : ${gapWords(item)}`)).filter(Boolean).join('\n');
  function sBadgesHtml(node) {
    const badges = [];
    const dupId = dupFirst(dupIdsOfNode(node));
    if (dupId) badges.push(DUP().flagHtml(dupId, 'cg-pill is-w'));
    if (impOpen(node)) badges.push(`<button type="button" class="cg-todo" data-cg-simport="${esc(node.key)}" title="${esc(impTitle(node))}" aria-label="${esc(IMP_LABEL.todo)}">${ICON_TODO}</button>`);
    if (node.status === 'missing') badges.push('<span class="cg-pill is-b">Absent du Dashboard</span>');
    else if (node.status !== 'found') badges.push(`<span class="cg-pill is-w">${esc(node.statusLabel)}</span>`);
    const view = SC().programmeGapView(node);
    if (view) badges.push(`<span class="cg-pill is-w" title="${esc(view.title)}">${esc(view.pill)}</span>`);
    // Nom ou montant différent (jamais un ✓ « conforme » : Antoine, 07/12/2026) : une seule pastille, le détail dit lequel.
    // Un nom que l'import a coupé (08/12/2026) : pas un écart, une information grise ; le bouton « Rétablir » est dans le bandeau du détail.
    if (node.nameCut && !node.nameGap) badges.push(`<span class="cg-pill is-d" title="${esc(`L'acronyme de Grist « ${node.nameCut.g} » est le début du nom de l'export : l'import l'avait coupé. « Rétablir le nom complet » dans le détail du projet.`)}">Nom coupé</span>`);
    if (node.titleGap) badges.push(`<span class="cg-pill is-w" title="${esc(`Titre complet : « ${node.titleGap.g} » dans Grist, « ${node.titleGap.e} » dans UB Invest. Le dossier reste à régler tant que les deux diffèrent.`)}">Titre différent</span>`);
    if (node.nameGap || node.amountGaps.length) badges.push(`<span class="cg-pill is-w" title="${esc(valuesTitle(node))}">${node.nameGap && node.amountGaps.length ? 'Acronyme et montant' : (node.nameGap ? (node.nameGap.identical.length ? 'Acronyme identique' : 'Acronyme différent') : 'Montant différent')}</span>`);
    const missing = node.opes.filter(ope => ['absente', 'a-relier', 'autre'].includes(ope.state)).length + node.opes.reduce((sum, ope) => sum + ope.lines.filter(line => line.state === 'financeur').length, 0);
    const extra = node.extraOpes.length + node.opes.reduce((sum, ope) => sum + ope.extraFinanceurs.length, 0);
    if (missing) badges.push(`<span class="cg-pill is-b" title="Financements d'UB Invest absents du Dashboard">${plural(missing, 'manquant', 'manquants')}</span>`);
    if (extra) badges.push(`<span class="cg-pill is-w" title="Dans le Dashboard, pas dans l'export d'UB Invest">${extra} en trop</span>`);
    if (badges.length) return `<div class="cg-cases">${badges.join('')}</div>`;
    // Conforme, mais avec une OPE partagée : le total de Grist (25 200) n'est pas la part de ce dossier (14 000) ; la pastille grise dit pourquoi les deux nombres de la ligne diffèrent.
    const shared = node.opes.filter(ope => ope.state === 'ok' && ope.sharedN > 1);
    return shared.length ? `<div class="cg-cases"><span class="cg-pill is-d" title="${esc(shared.map(sharedTitle).join('\n'))}">Partagée ×${Math.max(...shared.map(ope => ope.sharedN))}</span></div>` : '<span class="cg-okmark">OK</span>';
  }
  // Deux côtés alignés (Antoine, 04/12/2026 : « un côté Grist / Dashboard et l'autre côté UB Invest, les volets se déplient en même temps pour garder l'alignement ») : les mêmes sept colonnes pour
  // les en-têtes, les programmes, les projets et leurs financements (table à largeurs fixes), de sorte qu'une ligne du Dashboard et la ligne d'UB Invest qui lui correspond sont l'une en face de l'autre.
  // Un projet = un <tbody> : sa ligne, puis (dépliée) une bande « ce qui diffère » et une ligne par financement d'UB Invest, avec en face la ligne OPE de Grist.
  // Références cliquables (règle permanente d'Antoine, 07/12/2026 : « toute OPE ou tout projet affiché ouvre sa modale », des deux côtés) : un projet de Grist ouvre sa fiche, une ligne OPE de Grist sa modale ;
  // ce que Grist ne connaît pas encore (OPE ou projet qui n'existe que dans l'export) ouvre son dossier dans l'import. Un bouton « cg-ref » : il n'ouvre ni ne replie la ligne qui le porte.
  // Un nom long peut être raccourci par la mise en page (3 lignes) : le survol le dit en entier.
  const refBtn = (label, attrs, title) => `<button type="button" class="cg-ref" ${attrs} title="${esc(String(label).length > 30 ? `${label} : ${title}` : title)}">${esc(label)}</button>`;
  const projectRef = (project, label) => (project && project.id ? refBtn(label || project.label, `data-cg-project="${esc(project.id)}"`, 'Ouvrir la fiche du projet') : esc(label || (project && project.label) || ''));
  const opeRef = (code, ligneId, dossierKey) => {
    if (!code) return '—';
    if (ligneId) return refBtn(code, `data-cg-ope-open="${esc(ligneId)}"`, 'Ouvrir la ligne OPE');
    return dossierKey ? refBtn(code, `data-cg-simport="${esc(dossierKey)}"`, 'Pas encore dans Grist : ouvre ce dossier dans l\'import') : esc(code);
  };
  // La ligne OPE de Grist d'un N° OPE d'un dossier (les OPE de l'export, puis celles que Grist porte en plus).
  const ligneIdOf = (node, code) => {
    const ope = node.opes.find(item => item.code === code && item.grist), extra = node.extraOpes.find(item => item.code === code);
    return ope ? ope.grist.ligneId : (extra ? extra.ligneId : 0);
  };
  const codeRef = (node, code) => opeRef(code, ligneIdOf(node, code), node.key);
  // Une phrase du détail qui cite des projets de Grist par leur nom : chaque nom devient une référence (le texte reste échappé).
  const withProjectRefs = (text, refs) => (refs || []).reduce((html, ref) => html.split(esc(ref.label)).join(projectRef(ref)), esc(text));
  const GLYPH = { ok: ['✓', 'is-ok', 'Identique de chaque côté'], diff: ['≠', 'is-warn', 'Écart'], miss: ['✕', 'is-bad', 'Manque dans le Dashboard'], extra: ['+', 'is-warn', 'Seulement dans le Dashboard'], ask: ['?', 'is-warn', 'À confirmer'], mute: ['·', 'is-mute', ''], cut: ['≈', 'is-mute', 'Nom coupé : l\'acronyme de Grist est le début du nom de l\'export'] };
  const glyph = (kind, title) => { const [mark, tone, hint] = GLYPH[kind]; return `<span class="cg-gl ${tone}" title="${esc(title || hint)}">${mark}</span>`; };
  const projectGlyph = node => (node.status === 'missing' || node.status === 'blocked' ? 'miss' : (node.status !== 'found' ? 'ask' : (node.gaps || node.titleGap ? 'diff' : (node.nameCut ? 'cut' : 'ok'))));
  const opeGlyph = ope => (ope.state === 'ok' ? (ope.amountGap || ope.lines.some(line => line.state === 'financeur') ? 'diff' : 'ok') : (ope.state === 'projet-absent' || ope.state === 'sans-numero' ? 'mute' : 'miss'));
  function sRowHtml(node) {
    const open = state.sOpen.has(node.key);
    const lines = node.opes.reduce((sum, ope) => sum + ope.lines.length, 0), codes = node.opes.filter(ope => ope.key).length;
    const pill = node.status === 'found' ? '' : `<span class="cg-pill ${ST_PILL[node.status]}">${esc(node.statusLabel)}</span> `;
    const more = node.family.length > 1 ? ` <span class="cg-none" title="${esc(node.family.slice(1).map(item => item.label).join(', '))}">+${node.family.length - 1} rattachée${node.family.length > 2 ? 's' : ''}</span>` : '';
    // Un acronyme GARDÉ (« volontairement différent », Antoine 07/12/2026) : pas d'alerte, le nom de Grist reste, et le nom que l'export lui donne est dit en petit dessous, en gris.
    const kept = node.keptName ? `<small class="cg-kept" title="Nom que l'export UB Invest donne à ce projet : correspondance retenue, ce n'est pas un écart. Elle se retire dans l'import, fenêtre « Correspondances ».">UB Invest : « ${esc(node.keptName)} »</small>` : '';
    const left = node.project
      ? `${pill}<b>${projectRef(node.project)}</b>${more}${kept}`
      : `${pill}${node.candidates.length ? `<small class="cg-cands" title="${esc(node.candidates.map(item => item.label).join(' · '))}">${node.candidates.map(item => `<span class="cg-cand">${projectRef(item)}</span>`).join('')}</small>` : ''}`;
    // Le titre de l'export ouvre le projet de Grist qui lui correspond ; sans projet trouvé, le dossier dans l'import.
    const title = node.project ? refBtn(node.name, `data-cg-project="${esc(node.project.id)}"`, 'Ouvrir la fiche du projet de Grist') : refBtn(node.name, `data-cg-simport="${esc(node.key)}"`, 'Ce projet n\'est pas encore dans Grist : ouvre son dossier dans l\'import');
    return `<tr class="cg-main" data-cg-srow="${esc(node.key)}" tabindex="0" aria-expanded="${open}"><td class="cg-proj cg-lc"><span class="cg-chev" aria-hidden="true">›</span>${left}</td>`
      + `<td class="is-r cg-lc">${node.gristAtt === null ? '<span class="cg-none">—</span>' : esc(plain(node.gristAtt))}</td><td class="cg-mid">${glyph(projectGlyph(node), projectGlyph(node) === 'diff' ? 'Écart : le détail du dossier dit lequel' : node.statusLabel)}</td>`
      + `<td class="cg-proj cg-rc"><b>${title}</b></td><td class="is-r cg-rc">${codes ? `${plural(codes, 'OPE', 'OPE')} · ${plural(lines, 'ligne', 'lignes')}` : '<span class="cg-none">sans N° OPE</span>'}</td>`
      + `<td class="is-r cg-rc">${codes ? esc(plain(node.ubAtt)) : '<span class="cg-none">—</span>'}</td><td>${sBadgesHtml(node)}</td></tr>`;
  }
  // Les trois sortes de correctif : réglé tout seul à « Écrire », un choix à faire dans l'import, ou à faire à la main dans Grist.
  const FIX_TONE = { auto: ['Automatique', 'L\'import le règle à « Écrire », rien à décider'], choice: ['Choix à faire', 'Un choix à faire dans l\'import (la review le propose)'], manual: ['À la main', 'Hors de l\'import : à faire dans Grist'], done: ['Posé au brouillon', 'Le choix est dans le brouillon de l\'import : il reste à « Écrire » (Ctrl+Z dans l\'import l\'annule)'] };
  const OPE_WHY = { absente: 'absente de Grist', 'a-relier': 'à relier au projet', autre: 'portée par un autre projet' };
  // La bande d'un projet déplié (Antoine, 07/12/2026 : « tout est fouillis ») : UN tableau « Écart | Correctif » (chaque écart face à son correctif, un seul endroit), puis
  // « Dans l'import » (l'état du dossier dans la review, et le bouton pour l'y ouvrir), puis les liens vers les fiches. Le détail de chaque correctif est dans son infobulle.
  const gapTone = tone => (tone === 'bad' ? ['−', 'is-bad'] : ['+', 'is-warn']);
  // Chaque écart est suivi de son correctif (`fixes` suit le même ordre que les écarts, rangés par `gap` et N° OPE).
  function pairFixes(items, fixes) {
    const used = new Set();
    const rows = items.map(item => {
      const index = fixes.findIndex((fix, i) => !used.has(i) && fix.gap === item.gap && fix.code === (item.code || ''));
      if (index < 0) return Object.assign({ fix: null }, item);
      used.add(index);
      return Object.assign({ fix: fixes[index] }, item);
    });
    fixes.forEach((fix, i) => { if (!used.has(i) && fix.gap !== 'coupe') rows.push({ tone: 'warn', html: `<b>${esc(fix.label)}</b>`, gap: fix.gap, code: fix.code, fix }); }); // « coupe » : pas un écart, son bouton est dans le bandeau
    return rows;
  }
  const writeButton = key => `<button type="button" class="cg-act is-main" data-cg-write="${esc(key)}" title="Ouvre le récapitulatif « Écrire dans Grist » : tu relis, tu valides, ça part">Écrire maintenant</button>`;
  // Ce que « Écrire » fera VRAIMENT de ce dossier (08/12/2026, Antoine : « je clique sur Écrire maintenant, puis sur Écrire : il se passe rien ») : un dossier qui reste « À régler » (une autre case orange du tableau d'import,
  // par exemple le titre complet) n'est pas écrit, même avec un correctif posé au brouillon. On ne lui propose donc pas « Écrire maintenant » : on dit ce qui reste à trancher, avec un bouton qui ouvre sa ligne d'import.
  const writableNode = node => !!node && !!node.imp && (node.imp.status === 'ready' || (node.imp.status === 'same' && !!node.imp.writes && node.imp.writes.length > 0));
  const blockedWhy = node => {
    const st = node.imp.status, causes = node.imp.causes || [];
    if (st === 'todo') return causes.length ? `« Écrire » n'écrit pas ce dossier tant qu'il reste à régler : ${causes.join(' ; ')}.` : 'Ce dossier reste à régler dans l\'import : « Écrire » ne l\'écrit pas.';
    if (st === 'later') return 'Ce dossier est mis de côté (⏱) : « Écrire » ne l\'écrit pas.';
    if (st === 'skip') return 'Ce dossier est écarté : « Écrire » ne l\'écrit pas.';
    return 'Rien à écrire pour ce dossier.';
  };
  const writeCta = (node, key) => (!node ? writeButton(key) : writableNode(node) ? writeButton(node.key)
    : `<button type="button" class="cg-act" data-cg-blocked="${esc(node.key)}" title="${esc(blockedWhy(node))}">${node.imp.status === 'todo' ? 'À régler d\'abord' : 'Pas écrit'}</button>`);
  function fixCellHtml(node, fix, index) {
    if (!fix) return '';
    const [word, help] = FIX_TONE[fix.tone];
    const acts = fix.acts.map((act, i) => `<button type="button" class="cg-act" data-cg-fix="${esc(node.key)}|${index}|${i}" title="${esc(actTitle(act))}">${esc(act.label)}</button>`).join('');
    // Avec des boutons, ce sont eux le correctif ; sans bouton, le libellé dit quoi faire ; posé au brouillon, on dit ce qui est prévu.
    // Posé au brouillon : « Écrire maintenant » juste à côté (Antoine, 07/12/2026 : « me laisse pas dans une impasse ») ; il rouvre la fenêtre de confirmation de l'import.
    const what = fix.done ? `<span class="cg-fdone">${esc(fix.done)}</span>${writeCta(node)}` : (acts || `<span class="cg-flabel">${esc(fix.label)}</span>`);
    return `<span class="cg-fx is-${fix.tone}" title="${esc(`${help}. ${fix.how}`)}">${esc(word)}</span>${what}`;
  }
  function sWhyRowHtml(node) {
    const why = [];
    if (node.status === 'missing') why.push({ tone: 'bad', gap: 'projet', html: '<b>Projet absent du Dashboard</b> : aucun projet de Grist ne correspond.' });
    else if (node.status !== 'found') why.push({ tone: 'warn', gap: 'projet', html: `<b>${esc(node.statusLabel)}</b> : ${esc(node.reason || 'rapprochement avec Grist à confirmer dans l\'import')}` });
    const gapView = SC().programmeGapView(node);
    if (gapView) why.push({ tone: 'warn', gap: 'programme', html: `<b>${esc(gapView.scale)}</b> : ${esc(gapView.why)}` });
    if (node.nameGap) why.push({ tone: 'warn', gap: 'nom', html: node.nameGap.identical.length
      ? `<b>Acronyme identique, à distinguer</b> : « ${esc(node.nameGap.g)} » est aussi l'acronyme de ${node.nameGap.identical.length} autre${node.nameGap.identical.length > 1 ? 's' : ''} projet${node.nameGap.identical.length > 1 ? 's' : ''} de Grist ; UB Invest dit « ${esc(node.nameGap.e)} ».`
      : `<b>Acronyme différent</b> : « ${esc(node.nameGap.g)} » dans Grist, « ${esc(node.nameGap.e)} » dans UB Invest.` });
    if (node.titleGap) why.push({ tone: 'warn', gap: 'titre', html: `<b>Titre complet différent</b> : « ${esc(node.titleGap.g)} » dans Grist, « ${esc(node.titleGap.e)} » dans UB Invest.` });
    node.amountGaps.forEach(item => why.push({ tone: 'warn', gap: 'montant', code: item.code, html: `<b>${codeRef(node, item.code)}</b> : ${esc(gapWords(item))}${item.byPart ? ` (OPE partagée ×${item.sharedN} : chaque côté compte la part de ce projet)` : ''}.` }));
    node.opes.forEach(ope => {
      if (ope.state === 'absente' || ope.state === 'a-relier' || ope.state === 'autre') why.push({ tone: 'bad', gap: 'ope', code: ope.code, html: `<b>${codeRef(node, ope.code)}</b> : ${esc(OPE_WHY[ope.state])}. ${withProjectRefs(ope.detail, ope.grist ? ope.grist.holderRefs : [])}` });
      ope.lines.filter(line => line.state === 'financeur').forEach(line => why.push({ tone: 'bad', gap: 'financeur', code: ope.code, html: `<b>${codeRef(node, ope.code)}</b> : ${esc(line.note)}` }));
      if (ope.extraFinanceurs.length) why.push({ tone: 'warn', gap: 'financeur', code: ope.code, html: `<b>${codeRef(node, ope.code)}</b> : bailleur ${esc(ope.extraFinanceurs.join(', '))} noté dans Grist, absent de l'export.` });
    });
    node.extraOpes.forEach(item => why.push({ tone: 'warn', gap: 'extra', code: item.code, html: `<b>${codeRef(node, item.code)}</b> en trop : dans Grist (${esc(eur(item.att))}), pas dans l'export.` }));
    const dupId = dupFirst(dupIdsOfNode(node));
    if (dupId) why.push({ tone: 'warn', gap: 'doublon', html: DUP().noteHtml(dupId), fixHtml: `<span class="cg-fx is-choice" title="Compare les deux lignes et garde la bonne ; les autres sont supprimées de Projets (annulable)">Choix à faire</span>${DUP().mergeButtonHtml(dupId, 'cg-act')}${DUP().dismissButtonHtml(dupId, 'cg-link')}` });
    const rows = pairFixes(why, node.fixes);
    const gaps = rows.length
      ? '<div class="cg-gaps" role="table" aria-label="Écarts et correctifs"><div class="cg-gh" role="row"><span role="columnheader">Écart</span><span role="columnheader">Correctif</span></div>'
        + rows.map(row => { const [mark, cls] = gapTone(row.tone); return `<div class="cg-gap" role="row"><span class="cg-cb ${cls}" aria-hidden="true">${mark}</span><p class="cg-gt" role="cell">${row.html}</p><div class="cg-gf" role="cell">${row.fixHtml || fixCellHtml(node, row.fix, node.fixes.indexOf(row.fix))}</div></div>`; }).join('') + '</div>'
      : '';
    // « Dans l'import » : l'état du dossier dans la review (les mêmes cases rouges et orange que le tableau d'import) et ce qu'il reste à y faire.
    // Point 21 (07/12/2026) : un dossier « inchangé » dont la description, les montants ou un rattachement s'écrivent n'est pas « à jour » : la bande dit ce que « Écrire » en fait (comme la barre de la ligne d'import).
    const imp = node.imp, pend = imp.status === 'same' && imp.writes && imp.writes.length > 0, impStatus = pend ? 'ready' : imp.status, impTone = impOpen(node) ? 'is-b' : (imp.status === 'later' ? 'is-w' : 'is-d');
    const impWhat = imp.status === 'todo' ? `${plural(imp.anomalies, 'point reste', 'points restent')} à trancher avant « Écrire »${imp.causes && imp.causes.length ? ` : ${imp.causes[0]}${imp.causes.length > 1 ? ` (+${imp.causes.length - 1})` : ''}` : ''}`
      : imp.status === 'later' ? 'mis de côté avec ⏱ : ni à régler, ni écrit'
        : pend ? `« Écrire » écrit : ${imp.writes.join(', ')}`
          : imp.status === 'ready' ? (imp.creates ? '« Écrire » crée le projet et ses lignes OPE' : '« Écrire » applique les changements à Grist')
            : imp.status === 'skip' ? 'ce dossier est écarté : l\'import ne l\'écrira pas' : 'Grist est à jour pour ce dossier, rien à écrire';
    const impGrist = imp.gristPending ? ` · ${plural(imp.gristPending, 'ligne de Grist à vérifier', 'lignes de Grist à vérifier')}` : '';
    const embedOn = state.sEmbed === node.key;
    // Acronyme coupé par l'import (08/12/2026) : pas un écart, un seul geste dans le bandeau : rétablir le nom complet (au brouillon, puis la fenêtre « Écrire »).
    const cutIndex = node.fixes.findIndex(item => item.gap === 'coupe'), cutFix = cutIndex >= 0 ? node.fixes[cutIndex] : null;
    const cutHtml = !cutFix ? '' : (cutFix.done ? `<span class="cg-fdone">${esc(cutFix.done)}</span>${writeCta(node)}`
      : cutFix.acts.map((act, i) => `<button type="button" class="cg-act is-main" data-cg-fix="${esc(node.key)}|${cutIndex}|${i}" title="${esc(`${cutFix.how} ${actTitle(act)}`.trim())}">${esc(act.label)}</button>`).join(''));
    // Un dossier à jour : la pastille suffit (la phrase « rien à écrire » la répéterait).
    const calm = imp.status === 'same' && !pend && !impGrist;
    // Un acronyme coupé n'est pas un écart (≈), mais « Aucun écart ✓ » serait faux à côté de « Rétablir le nom complet » : la bande dit ce qui est vrai.
    const noGap = node.nameCut
      ? `<span class="cg-bstate">${glyph('cut')}Nom coupé</span><span class="cg-bsep" aria-hidden="true"></span>`
      : `<span class="cg-bstate">${glyph('ok', 'Identique de chaque côté')}Aucun écart</span><span class="cg-bsep" aria-hidden="true"></span>`;
    const impBlock = `<div class="cg-imp"><div class="cg-impbar">${rows.length ? '' : noGap}<h4>Dans l'import</h4><span class="cg-pill ${impTone}">${esc(IMP_LABEL[impStatus])}</span>${calm ? '' : `<span class="cg-how">${esc(impWhat + impGrist)}</span>`}`
      + `<span class="cg-impacts">${cutHtml}<button type="button" class="cg-act${embedOn && !cutHtml ? '' : ' is-main'}" data-cg-sembed="${esc(node.key)}" aria-pressed="${embedOn}" title="${embedOn ? 'Cache la ligne d\'import' : 'Affiche ici la ligne de ce dossier, telle qu\'elle est dans le tableau d\'import : cellules modifiables, annuler, Écrire'}">${embedOn ? 'Masquer la ligne' : 'Modifier la ligne ici'}</button>`
      + `<button type="button" class="cg-act cg-impgo" data-cg-simport="${esc(node.key)}" title="Ouvre l'import sur ce dossier seul, avec un bouton pour revenir ici">Ouvrir dans l'import</button></span></div>`
      + `${embedOn ? `<div class="cg-embed" data-cg-embed="${esc(node.key)}"><p class="cg-embed-wait" role="status">Lecture du tableau d'import…</p></div>` : ''}</div>`;
    // Plus de liens « Ouvrir le projet » ni « Ouvrir la ligne OPE » : le projet et chaque N° OPE affichés sont eux-mêmes cliquables (Antoine, 07/12/2026).
    return `<tr class="cg-sd cg-sw" data-cg-sd="${esc(node.key)}"><td colspan="7"><div class="cg-swin">${gaps ? `<section class="cg-sec">${gaps}</section>` : ''}<section class="cg-sec cg-band">${impBlock}</section></div></td></tr>`;
  }
  // OPE partagée (Antoine, 08/12/2026) : chaque côté montre et compare la PART du projet ; le total de l'OPE n'apparaît qu'en gris, dans la fenêtre « Partagée ×N » (jamais sur une ligne de projet ou d'OPE).
  const sharedTitle = ope => `OPE partagée par ${ope.sharedN} projets : ${ope.part !== null ? `part de ce projet ${eur(ope.part)} dans Grist, ` : ''}${eur(ope.att)} dans UB Invest. Clique pour voir les parts.`;
  const sharedKey = (node, ope) => `${node.key}|${ope.key}`;
  const sharedPill = (node, ope) => (ope.sharedN > 1 && ope.state === 'ok'
    ? `<button type="button" class="cg-pill is-d cg-shared" data-cg-shared="${esc(sharedKey(node, ope))}" aria-expanded="false" title="${esc(sharedTitle(ope))}">Partagée ×${ope.sharedN}</button>${sharedPopHtml(node, ope)}` : '');
  // La fenêtre d'une OPE partagée : la part de chaque projet qui la porte (cliquable), puis, en gris, le total de l'OPE des deux côtés. Hauteur bornée : la liste défile, la ligne du tableau ne grandit pas.
  function sharedPopHtml(node, ope) {
    const total = (ope.grist ? ope.grist.att : 0), own = node.project ? node.project.id : 0;
    const holders = ope.holderShares.map(item => `<li class="${Number(item.id) === Number(own) ? 'is-own' : ''}"><span>${projectRef(item)}</span><span class="is-r">${item.share === null ? '—' : esc(plain(item.share))}</span></li>`).join('');
    const ub = [{ name: node.name, att: ope.att }].concat(ope.others).map(part => `<li><span>${esc(part.name)}</span><span class="is-r">${esc(plain(part.att))}</span></li>`).join('');
    return `<div class="cg-sp" data-cg-sp="${esc(sharedKey(node, ope))}" role="dialog" aria-label="OPE partagée ${esc(ope.code)}" hidden>`
      + `<div class="cg-sp-h"><b>${esc(ope.code)} · partagée par ${ope.sharedN} projets</b><button type="button" class="cg-sp-x" data-cg-sp-close aria-label="Fermer">×</button></div>`
      + `<div class="cg-sp-b"><h5>Grist : part de chaque projet</h5><ul>${holders || '<li><span class="cg-none">aucun projet</span></li>'}</ul><h5>UB Invest : part de chaque dossier</h5><ul>${ub}</ul></div>`
      + `<p class="cg-sp-t">Total de l'OPE : ${esc(plain(total))} dans Grist · ${esc(plain(ope.total))} dans UB Invest</p></div>`;
  }
  // Le côté Dashboard d'un N° OPE : la ligne OPE de Grist (montant, bailleur noté, projet qui la porte) ou ce qui manque.
  function sGristCells(node, ope, span) {
    const g = ope.grist;
    let body;
    // Jamais plus de deux projets cités (Antoine, 08/12/2026) : « +N » dit le reste, la ligne OPE (cliquable) les montre tous.
    const refs = g ? g.holderRefs : [];
    const holders = refs.slice(0, 2).map(item => projectRef(item)).join(', ') + (refs.length > 2 ? ` <span class="cg-none" title="${esc(refs.slice(2).map(item => item.label).join(', '))}">+${refs.length - 2}</span>` : '');
    if (ope.state === 'projet-absent' || ope.state === 'sans-numero') body = g ? `<b>${OpeType.iconFor(ope.code)}${opeRef(ope.code, g.ligneId, node.key)}</b><small>déjà dans Grist${holders ? ` · ${holders}` : ', reliée à aucun projet'}</small>` : '<span class="cg-none">—</span>';
    else if (ope.state === 'absente') body = '<span class="cg-miss">absente de Grist</span>';
    else {
      // Jamais la liste des projets qui partagent l'OPE (11 noms = une cellule de 350 px, Antoine 08/12) : « Partagée ×N » est une pastille cliquable qui les montre.
      const bits = [g && g.bailleurs.length ? `bailleur : ${esc(g.bailleurs.join(', '))}` : (g ? 'bailleur non noté' : ''), ope.state === 'ok' ? '' : (ope.state === 'a-relier' ? 'reliée à aucun projet' : `portée par ${holders}`)].filter(Boolean);
      body = `<b>${OpeType.iconFor(ope.code)}${opeRef(ope.code, g.ligneId, node.key)}</b>${bits.length ? `<small>${bits.join(' · ')}</small>` : ''}`;
    }
    const att = g && ope.state !== 'absente' ? esc(plain(ope.part !== null && ope.part !== undefined ? ope.part : g.att)) : '<span class="cg-none">—</span>'; // la part du projet pour une OPE partagée, jamais le total de la ligne
    return `<td rowspan="${span}" class="cg-proj cg-lc is-sub">${body}</td><td rowspan="${span}" class="is-r cg-lc">${att}</td>`
      + `<td rowspan="${span}" class="cg-mid">${glyph(opeGlyph(ope), ope.state === 'ok' && opeGlyph(ope) === 'diff' ? (ope.amountGap ? 'Montant attribué différent de celui d\'UB Invest' : 'Financeur non noté sur la ligne OPE') : (ope.state === 'ok' && ope.sharedN > 1 ? sharedTitle(ope) : (SC().FIN_STATE[ope.state] || '')))}</td>`;
  }
  // Les lignes d'un projet déplié : la bande « ce qui diffère », puis une ligne par financement d'UB Invest (le côté Dashboard en face, sur autant de lignes que le N° OPE en a),
  // puis, pour finir, les N° OPE que Grist porte et que l'export ne cite pas.
  function sDetailRowsHtml(node) {
    const rows = [];
    node.opes.forEach(ope => {
      const lines = ope.lines.length ? ope.lines : [{ financeur: '', ligne: '', att: 0, statuts: '', state: ope.state, note: '' }];
      lines.forEach((line, index) => {
        const flagged = line.state === 'financeur';
        const right = `<td class="cg-proj cg-rc is-sub">${index === 0 ? `<b>${opeRef(ope.code, ope.grist && ope.grist.ligneId, node.key)}</b>` : ''}</td><td class="cg-rc is-sub${flagged ? ' is-flag' : ''}" title="${esc(line.note || '')}">${esc([line.financeur, line.ligne].filter(Boolean).join(' · ') || '—')}${line.statuts && line.statuts !== 'Accepté' ? ` <small>${esc(line.statuts)}</small>` : ''}${flagged ? '<small class="cg-miss">non noté sur la ligne OPE</small>' : ''}</td><td class="is-r cg-rc is-sub">${line.att ? esc(plain(line.att)) : ''}</td>`;
        rows.push(`<tr class="cg-sd" data-cg-sd="${esc(node.key)}">${index === 0 ? sGristCells(node, ope, lines.length) : ''}${right}<td class="cg-spc">${index === 0 ? sharedPill(node, ope) : ''}</td></tr>`);
      });
    });
    node.extraOpes.forEach(item => rows.push(`<tr class="cg-sd is-extra" data-cg-sd="${esc(node.key)}"><td class="cg-proj cg-lc is-sub"><b>${OpeType.iconFor(item.code)}${opeRef(item.code, item.ligneId, node.key)}</b><small>${item.bailleurs.length ? `bailleur : ${esc(item.bailleurs.join(', '))} · ` : ''}${projectRef({ id: item.projectId, label: item.project })}</small></td><td class="is-r cg-lc">${esc(plain(item.att))}</td><td class="cg-mid">${glyph('extra', 'Seulement dans le Dashboard')}</td><td colspan="3" class="cg-rc is-sub"><span class="cg-miss is-soft">absente de l'export d'UB Invest</span></td><td></td></tr>`));
    rows.push(sWhyRowHtml(node)); // Antoine, 07/12/2026 : les OPE juste sous le projet, puis UN bandeau d'une ligne (écart + import + boutons)
    return rows.join('');
  }
  // Programmes repliés par défaut (Antoine, 07/12/2026 : « les programmes repliés par défaut, et dé/re pliables à la demande »). Un programme est ouvert quand la personne l'a ouvert (`sPgOpen`) ;
  // pendant un filtre ou une recherche, les programmes qui ont des résultats s'ouvrent d'eux-mêmes (sinon on ne verrait pas ce qu'on cherche), sauf ceux qu'elle a refermés (`sPgShut`).
  const sFiltering = () => state.sFilter.size > 0 || !!String(state.sSearch || '').trim();
  const pgOpen = name => state.sPgOpen.has(name) || (sFiltering() && !state.sPgShut.has(name));
  function setPgOpen(name, open) {
    if (open) { state.sPgOpen.add(name); state.sPgShut.delete(name); } else { state.sPgOpen.delete(name); if (sFiltering()) state.sPgShut.add(name); }
  }
  function toggleProgramme(row) {
    const name = row.getAttribute('data-cg-spg');
    setPgOpen(name, !pgOpen(name));
    renderStructureTable();
    const again = Array.from($('cg-stbl').querySelectorAll('tr.cg-prog')).find(item => item.getAttribute('data-cg-spg') === name);
    if (again && again.focus) again.focus();
  }
  // « Tout déplier » / « Tout replier » : les programmes affichés (ceux du filtre en cours).
  function toggleAllProgrammes() {
    const model = structureModel();
    if (!model || !model.ready) return;
    const names = SC().filterTree(model, state.sFilter, state.sSearch).map(group => group.name), open = !names.every(pgOpen);
    names.forEach(name => setPgOpen(name, open));
    renderStructureTable();
  }
  // Ce que fait un bouton de correctif, dit vrai : écrit tout de suite (renommer, garder) ou posé au brouillon.
  const actTitle = act => (act.immediate ? 'Écrit tout de suite dans Grist, seul : lot annulable dans l\'import' : 'Pose ce choix au brouillon de l\'import : rien n\'est écrit dans Grist avant « Écrire » (Ctrl+Z l\'annule dans l\'import)');
  function dupCountOf(group) {
    const n = group.projects.filter(node => dupFirst(dupIdsOfNode(node))).length;
    return n ? ` <span class="dup-count" title="Projets de ce programme présents deux fois dans Grist : la pastille « Doublon » du projet ouvre la fusion">${plural(n, 'doublon', 'doublons')}</span>` : '';
  }
  function sTableHtml(model, tree) {
    const head = '<colgroup><col style="width:22%"><col style="width:8%"><col style="width:3.5%"><col style="width:19%"><col style="width:21%"><col style="width:8%"><col style="width:18.5%"></colgroup>'
      + '<thead><tr><th class="is-g is-cmp" colspan="2">Dashboard (Grist)</th><th class="cg-mid"></th><th class="is-g is-one" colspan="3">UB Invest (export)</th><th></th></tr>'
      + '<tr><th title="Acronyme du projet dans Grist (à défaut d\'acronyme, son titre complet)">Acronyme · N° OPE</th><th class="is-r">Attribué</th><th class="cg-mid"></th><th title="Titre complet du projet, tel qu\'UB Invest l\'écrit dans l\'export">Titre complet · N° OPE</th><th>Financeur · ligne budgétaire</th><th class="is-r">Attribué</th><th>Écarts</th></tr></thead>';
    const body = tree.map((group, groupIndex) => {
      // Le « ≠ » du programme dit toujours pourquoi, avec les mêmes mots que la ligne du projet et la bande du détail (`programmeGapView`) : écriture différente (avec son bouton « Renommer en … »),
      // nom inconnu de Grist, ou l'écart d'un projet (autre programme).
      const nodeOf = kind => group.projects.find(node => node.programmeGap && node.programmeGap.kind === kind);
      const elsewhere = group.projects.filter(node => node.programmeGap && node.programmeGap.kind === 'different');
      const pillOf = (view, title) => ` <span class="cg-pill is-w" title="${esc(title || view.title)}">${esc(view.pill)}</span>`;
      const unknownNode = group.name && !group.known ? nodeOf('inconnu') : null, spellingNode = group.spelling ? nodeOf('ecriture') : null;
      const gap = (unknownNode ? pillOf(SC().programmeGapView(unknownNode)) : '')
        + (elsewhere.length ? pillOf(SC().programmeGapView(elsewhere[0]), elsewhere.map(node => `${node.name} : ${SC().programmeGapView(node).title}`).join(' · ')) : '')
        + (spellingNode ? pillOf(SC().programmeGapView(spellingNode)) : '');
      const gristName = group.gristProgrammes.length ? esc(group.gristProgrammes.join(', ')) : '<span class="cg-none">—</span>';
      const same = !!group.name && !group.mismatch && group.gristProgrammes.length >= 1;
      const glyphKind = !group.name ? 'mute' : (group.mismatch ? 'diff' : (same ? 'ok' : 'mute'));
      const glyphHint = !group.name ? 'Pas de programme dans l\'export' : (group.spelling ? `Écrit « ${group.spelling.g} » dans Grist, « ${group.spelling.e} » dans l'export` : (group.mismatch ? 'Écart de programme : le détail des projets dit lequel' : (same ? 'Même programme de chaque côté' : '')));
      const pf = group.programmeFix;
      const fixCell = !pf ? '' : (pf.done ? `<span class="cg-fdone cg-pfd" title="${esc(pf.done)}">✓ Posé</span>${writeCta(findNode(structureModel(), pf.key), pf.key)}`
        : pf.acts.map((act, i) => `<button type="button" class="cg-act" data-cg-fix="${esc(pf.key)}|${pf.index}|${i}" title="${esc(actTitle(act))}">${esc(act.label)}</button>`).join(''));
      const open = pgOpen(group.name), label = `${group.name || 'Sans programme'} : ${open ? 'replier' : 'déplier'} les ${plural(group.projects.length, 'projet', 'projets')}`;
      // Une seule ligne, jamais plus haute : le nom, ses pastilles et ses comptes se raccourcissent (points de suspension, le titre dit tout) AVANT que le bouton ne soit coupé.
      return (groupIndex ? '<tbody class="cg-air" aria-hidden="true"><tr><td colspan="7"></td></tr></tbody>' : '') + `<tbody class="cg-pg"><tr class="cg-prog" data-cg-spg="${esc(group.name)}" tabindex="0" aria-expanded="${open}" title="${esc(label)}"><td colspan="2" class="cg-lc"><span class="cg-chev" aria-hidden="true">›</span><b>${gristName}</b></td><td class="cg-mid">${glyph(glyphKind, glyphHint)}</td>`
        + `<td colspan="4" class="cg-rc cg-pgc"><div class="cg-pgl"><span class="cg-pgn"><b>${group.name ? esc(group.name) : 'Sans programme'}</b>${gap}<span class="cg-none"> · ${plural(group.projects.length, 'projet', 'projets')}${group.counts.gaps ? ` · ${plural(group.counts.gaps, 'écart', 'écarts')}` : ''}</span>${dupCountOf(group)}${group.counts.todo ? ` <span class="cg-pill is-b" title="${esc(`${plural(group.counts.todo, 'projet', 'projets')} de ce programme que la review de l'import garde en « À régler »`)}">${group.counts.todo} à régler</span>` : ''}</span>${fixCell ? `<span class="cg-pf">${fixCell}</span>` : ''}</div></td></tr></tbody>`
        + (open ? group.projects.map(node => `<tbody class="cg-st" data-cg-sgrp="${esc(node.key)}">${sRowHtml(node)}${state.sOpen.has(node.key) ? sDetailRowsHtml(node) : ''}</tbody>`).join('') : '');
    }).join('');
    return `<table class="cg-split">${head}${body}</table>${tree.length ? '' : '<div class="cg-empty">Aucun projet pour ce filtre.</div>'}`;
  }
  function sExtraHtml(model) {
    if (!model.extraProjects.length && !model.extraProgrammes.length) return '';
    const projects = model.extraProjects.length
      ? `<div class="cg-tbl"><table class="cg-extra"><thead><tr><th>Programme</th><th title="Acronyme du projet (à défaut d'acronyme, son titre complet)">Acronyme (Dashboard)</th><th>N° OPE</th><th class="is-r">Attribué</th><th>Dans l'import</th><th></th></tr></thead><tbody>${model.extraProjects.map(item => `<tr><td>${esc(item.programme || '—')}</td><td><b>${projectRef(item)}</b>${item.type ? ` <span class="cg-none">${esc(item.type)}</span>` : ''}</td><td>${item.lines.map(line => opeRef(line.code, line.ligneId)).join(', ')}${item.sharedLines.length ? ` <span class="cg-pill is-d" title="${esc(item.sharedLines.map(line => `${line.code} : portée par ${line.n} projets de Grist`).join(' · '))}. Le montant affiché est la part de ce projet, jamais le total de l'OPE.">Partagée ×${Math.max.apply(null, item.sharedLines.map(line => line.n))}</span>` : ''}</td><td class="is-r">${item.att === null ? '<span class="cg-none" title="Part de ce projet non saisie par ligne OPE : voir sa fiche">—</span>' : esc(plain(item.att))}</td><td>${(DUP() ? DUP().flagHtml(item.id, 'cg-pill is-w') : '') + (item.gristPending ? `<span class="cg-pill is-b" title="Section « Dans Grist, à vérifier » de l'import : l'export donne ces OPE à d'autres projets">${plural(item.gristPending, 'ligne à vérifier', 'lignes à vérifier')}</span>` : '') || '<span class="cg-none">—</span>'}</td><td>${DUP() && DUP().groupOfProject(item.id) ? `${DUP().mergeButtonHtml(item.id, 'cg-act')} ${DUP().dismissButtonHtml(item.id, 'cg-link')}` : ''}</td></tr>`).join('')}</tbody></table></div>` : '';
    const programmes = model.extraProgrammes.length ? `<p class="cg-note">Programmes de Grist sans projet dans l'export : ${model.extraProgrammes.map(item => `<b>${esc(item.label)}</b> (${plural(item.projects, 'projet', 'projets')})`).join(', ')}.</p>` : '';
    return `<section aria-labelledby="cg-h-extra"><h3 class="cg-h" id="cg-h-extra">Seulement dans le Dashboard<span>(des projets avec une ligne OPE mais sans dossier dans l'export, des programmes sans projet dans l'export)</span></h3>${projects}${programmes}</section>`;
  }
  // La ligne d'import prêtée au détail d'un dossier (#ih-root, déplacé par ImportHistoriquePage.embedRow) vit DANS le tableau : on la rend à sa vue avant de redessiner le tableau, puis on la remet.
  const IH = () => global.ImportHistoriquePage;
  let mountToken = 0;
  function parkImport() { mountToken += 1; const page = IH(); if (page && page.releaseEmbed) page.releaseEmbed(); } // une ligne encore en cours de lecture n'est plus attendue
  function mountImport() {
    const key = state.sEmbed, page = IH(), root = $('cg-root');
    if (!key || state.view !== 'structure' || !page || !page.embedRow || !root) return Promise.resolve(false);
    const slot = Array.from(root.querySelectorAll('[data-cg-embed]')).find(el => el.getAttribute('data-cg-embed') === key);
    if (!slot) return Promise.resolve(false);
    const token = mountToken += 1, wait = slot.querySelector('.cg-embed-wait'), node = findNode(structureModel(), key);
    const fail = text => { if (wait && wait.isConnected) wait.textContent = text; };
    return page.embedRow(slot, key, { label: node ? node.name : key, onChange: refreshAfterImport, stillWanted: () => token === mountToken && slot.isConnected }).then(ok => {
      if (token !== mountToken) return false;
      if (ok) { if (wait) wait.remove(); } else fail('Ce dossier n\'est pas (ou plus) dans le tableau de l\'import.');
      return !!ok;
    }).catch(err => { console.warn('Structure UB Invest : ligne d\'import non affichée :', err); fail('Le tableau d\'import n\'a pas pu s\'afficher ici : ouvre le dossier dans l\'import.'); return false; });
  }
  // Un choix ou une écriture dans la ligne d'import : la comparaison est recalculée (cartes, tableau, bande), la ligne d'import revient à sa place.
  function refreshAfterImport() {
    if (awaitingTables || state.view !== 'structure' || !$('cg-stbl')) return; // une relecture de Grist est en cours : on redessine à son arrivée
    const model = structureModel();
    if (!model || !model.ready || model === state.sLast) return;
    const cards = $('cg-scards');
    if (cards) cards.innerHTML = structureCardsHtml(model);
    renderStructureTable();
  }
  function toggleEmbed(key) {
    state.sEmbed = state.sEmbed === key ? null : key;
    renderStructureTable();
  }
  function renderStructureTable() { parkImport(); drawStructureTable(); mountImport(); }
  function drawStructureTable() {
    const model = structureModel(), host = $('cg-stbl');
    if (!model || !model.ready || !host) return;
    state.sLast = model;
    if (!sFiltering()) state.sPgShut.clear(); // les programmes refermés pendant un filtre ne le restent que le temps du filtre
    const tree = SC().filterTree(model, state.sFilter, state.sSearch);
    host.innerHTML = sTableHtml(model, tree);
    const picked = SC().FILTERS.filter(def => state.sFilter.has(def.key));
    const shown = tree.reduce((sum, group) => sum + group.projects.length, 0);
    const sum = $('cg-ssum'), reset = $('cg-sreset');
    if (sum) sum.textContent = `${plural(shown, 'projet', 'projets')} sur ${model.counts.projects.ub}${picked.length ? ` · filtre : ${picked.map(def => def.label.toLowerCase()).join(', ')}` : ''}${state.sSearch ? ` · recherche « ${state.sSearch} »` : ''}`;
    if (reset) reset.hidden = !picked.length && !state.sSearch;
    const all = $('cg-spall');
    if (all) { const every = tree.length > 0 && tree.every(group => pgOpen(group.name)); all.textContent = every ? 'Tout replier' : 'Tout déplier'; all.hidden = !tree.length; }
  }
  function structureHtml() {
    const model = structureModel();
    if (!model) return '<p class="cg-state">Comparaison indisponible.</p>';
    if (!model.ready) return '<p class="cg-state">Aucun export UB Invest dans Grist pour l\'instant : le script d\'export l\'envoie dans <b>Import_Financements</b>, l\'import (Alt+Maj+I) le relit. Rien à comparer.</p>';
    const lot = model.lot ? ` · export du ${esc(model.lot.slice(0, 10).split('-').reverse().join('/'))}` : '';
    return `<section aria-labelledby="cg-h-sc"><h3 class="cg-h" id="cg-h-sc">Programme &gt; Projet &gt; Financements<span>(UB Invest comparé au Dashboard${lot})</span></h3><div id="cg-scards">${structureCardsHtml(model)}</div></section>`
      + `<section aria-labelledby="cg-h-st"><div class="cg-tbhead"><h3 class="cg-h" id="cg-h-st">Dossiers de l'export</h3><span class="cg-sum" id="cg-ssum"></span><button type="button" class="cg-reset" id="cg-sreset" data-cg-sreset hidden>Tout afficher</button><button type="button" class="cg-reset" id="cg-spall" data-cg-spall>Tout déplier</button></div><div class="cg-tbl" id="cg-stbl"></div></section>`
      + sExtraHtml(model)
      + '<div class="cg-foot"><p><b>Lecture :</b> l\'arbre est celui de l\'export UB Invest (le même que l\'outil d\'import : une ligne par projet × financeur × N° OPE × ligne budgétaire). « Dans le Dashboard » = ce que Grist porte pour le dossier retrouvé par l\'import : le projet et ses lignes rattachées (Projet parent), leurs lignes OPE et le bailleur noté sur chaque ligne OPE. '
        + 'Les choix déjà faits dans l\'import (brouillon) sont pris en compte. Lecture seule : rien n\'est écrit dans Grist.</p></div>';
  }
  // Le dossier dans l'import (Antoine, 07/12/2026 : « afficher sa ligne dans l'UI du tableau d'import, que je puisse faire les modifs puis tout traiter ») : le vrai tableau d'import, filtré sur ce dossier, avec « ← Contrôle de gestion »
  // pour revenir ici (la comparaison est alors recalculée avec ce qui a été fait). À défaut, l'ancien geste : l'import entier, la ligne repérée.
  function openInImport(key) {
    const page = global.ImportHistoriquePage, node = findNode(structureModel(), key);
    if (page && page.openOnDossier) { page.openOnDossier([key], { label: node ? node.name : key, back: () => open(), backLabel: 'Contrôle de gestion' }); return; }
    if (global.DashboardPage && global.DashboardPage.openImportOn) global.DashboardPage.openImportOn([key]);
  }
  // Un bouton de correctif : pose le choix au brouillon de l'import (même brouillon, même Ctrl+Z que dans le tableau), puis recalcule la comparaison. Rien n'est écrit dans Grist.
  async function applyFix(button) {
    const [key, fixIndex, actIndex] = button.getAttribute('data-cg-fix').split('|'), node = findNode(structureModel(), key);
    const fix = node && node.fixes[Number(fixIndex)], act = fix && fix.acts[Number(actIndex)];
    const page = global.ImportHistoriquePage;
    if (!act || !page || !page.applyChoices || !SC()) return;
    button.disabled = true;
    // « Renommer » s'applique tout de suite dans Grist (lot annulable) ; les autres choix se posent au brouillon de l'import, « Écrire » les applique.
    if (act.immediate && typeof page.renameProgrammeNow === 'function' && typeof page.keepProgrammeNow === 'function' && typeof page.createProgrammeNow === 'function' && typeof page.removeBailleurNow === 'function') { await applyNow(button, act, node, page); return; }
    let placed = false;
    try { placed = await page.applyChoices(`${act.label} (${node.name}, depuis le contrôle de gestion)`, stores => SC().applyAct(act, stores)); }
    catch (err) { console.warn('Structure UB Invest : correctif non posé :', err); }
    if (!placed) { button.disabled = false; button.textContent = 'Non posé : à faire dans l\'import'; button.title = 'Le choix n\'a pas pu se poser au brouillon : ouvre le dossier dans l\'import.'; return; }
    state.structure = null;
    // Un dossier qui reste « À régler » ne sera pas écrit : pas de fenêtre « Écrire » qui écrirait autre chose en silence ; sa ligne d'import s'ouvre, avec ce qui reste à trancher.
    const fresh = findNode(structureModel(), node.key);
    if (fresh && !writableNode(fresh)) { await showEmbed(fresh); return; }
    // Le choix est au brouillon : la fenêtre « Écrire » s'ouvre tout de suite (Antoine, 07/12/2026 : « propose-le moi directement, je relis et pouf ça part »). « Retour » le laisse au brouillon,
    // et le correctif porte « Écrire maintenant ».
    await askWrite(node, true);
  }
  // Ouvre la fenêtre « Écrire dans Grist » de l'import pour ce dossier. Elle vit dans la ligne d'import du dossier : programme et dossier dépliés, ligne d'import affichée, puis la fenêtre. Si l'écran filtré
  // cache le dossier, la fenêtre s'ouvre dans l'import lui-même (même fenêtre, même brouillon).
  // Affiche la ligne d'import de ce dossier sous lui (programme et dossier dépliés) : c'est là qu'on tranche ce qui reste « À régler ».
  async function showEmbed(node) {
    setPgOpen(node.programme || '', true); state.sOpen.add(node.key); state.sEmbed = node.key;
    parkImport(); renderPage();
    return mountImport();
  }
  async function askWrite(node, redraw) {
    const page = IH();
    if (!page || !page.openWriteConfirm || !node) return { ok: false, reason: 'L\'import n\'est pas disponible ici.' };
    const current = findNode(structureModel(), node.key) || node;
    if (!writableNode(current)) { await showEmbed(current); return { ok: false, reason: blockedWhy(current) }; }
    const hostOf = () => Array.from(($('cg-root') || document).querySelectorAll('[data-cg-embed]')).find(el => el.getAttribute('data-cg-embed') === node.key);
    let shown = !redraw && state.sEmbed === node.key && !!hostOf() && !!hostOf().querySelector('#ih-root');
    if (!shown) {
      setPgOpen(node.programme || '', true); state.sOpen.add(node.key); state.sEmbed = node.key;
      parkImport(); renderPage();
      shown = await mountImport();
    }
    if (!shown) { await page.openOnDossier([node.key], { label: node.name, back: () => open(), backLabel: 'Contrôle de gestion' }); }
    return page.openWriteConfirm();
  }
  async function writeNow(button) {
    const key = button.getAttribute('data-cg-write'), node = findNode(structureModel(), key);
    button.disabled = true;
    const outcome = await askWrite(node);
    const again = Array.from($('cg-root') ? $('cg-root').querySelectorAll('[data-cg-write]') : []).find(el => el.getAttribute('data-cg-write') === key);
    if (!again) return;
    again.disabled = false;
    if (!outcome.ok) { again.textContent = 'À régler d\'abord'; again.title = outcome.reason; }
  }
  // Pose le renommage au brouillon (sauf s'il y est déjà), l'écrit seul, puis laisse l'application relire Grist : la comparaison se redessine d'elle-même à ce moment (`tables-refreshed`).
  let awaitingTables = null;
  async function applyNow(button, act, node, page) {
    const keep = act.now === 'keep', create = act.now === 'create', bailleur = act.now === 'bailleur';
    button.textContent = keep ? 'Enregistrement…' : (create ? 'Création…' : (bailleur ? 'Retrait…' : 'Renommage…'));
    let outcome = { ok: false, message: '' };
    try {
      let placed = !!act.applyOnly;
      if (!placed) placed = await page.applyChoices(`${act.label} (${node.name}, depuis le contrôle de gestion)`, stores => SC().applyAct(act, stores));
      if (!placed) outcome = { ok: false, message: 'Le renommage n\'a pas pu se poser au brouillon : ouvre le dossier dans l\'import.' };
      else {
        clearTimeout(awaitingTables); awaitingTables = setTimeout(() => { awaitingTables = null; }, 8000); // pas de redessin sur d'anciennes données pendant la relecture
        outcome = keep ? await (act.kind === 'proj' ? page.keepProjectNow(act.projectId, act.exportName) : page.keepProgrammeNow(act.programmeId, act.exportName)) : (create ? await page.createProgrammeNow(act.exportName) : (bailleur ? await page.removeBailleurNow(act.ligneId, act.removeIds) : await page.renameProgrammeNow(act.change.programmeId)));
        if (!outcome.ok) { clearTimeout(awaitingTables); awaitingTables = null; }
      }
    } catch (err) { console.warn('Structure UB Invest : correctif immédiat impossible :', err); outcome = { ok: false, message: 'Écriture impossible : voir l\'import.' }; }
    if (!outcome.ok) { button.disabled = false; button.textContent = 'Non appliqué'; button.title = outcome.message || 'Le correctif n\'a pas pu s\'appliquer : ouvre le dossier dans l\'import.'; return; }
    button.textContent = keep ? 'Retenu ✓' : (create ? 'Créé ✓' : (bailleur ? 'Retiré ✓' : 'Renommé ✓')); button.title = outcome.message;
  }
  // Un clic sur la ligne du projet déplie (ou replie) d'un seul geste les deux côtés : les lignes de détail s'insèrent dans le même <tbody>, sous les mêmes colonnes.
  function toggleStructureRow(row) {
    const key = row.getAttribute('data-cg-srow'), open = !state.sOpen.has(key), node = findNode(structureModel(), key);
    if (!node) return;
    parkImport();
    const before = state.sEmbed;
    if (open) { state.sOpen.add(key); if (state.sAuto && (node.imp.status === 'todo' || node.imp.gristPending)) state.sEmbed = key; } // un dossier à régler s'ouvre avec sa ligne d'import (une seule à la fois)
    else { state.sOpen.delete(key); if (state.sEmbed === key) state.sEmbed = null; }
    if (before !== state.sEmbed && before && state.sOpen.has(before) && before !== key) { drawStructureTable(); mountImport(); return; } // la ligne d'import change de dossier : l'autre bande se redessine
    row.setAttribute('aria-expanded', String(open));
    const group = row.parentElement;
    Array.from(group.querySelectorAll('tr.cg-sd')).forEach(item => item.remove());
    if (open) row.insertAdjacentHTML('afterend', sDetailRowsHtml(node));
    mountImport();
  }

  function render() { parkImport(); renderPage(); mountImport(); }
  function renderPage() {
    const root = $('cg-root');
    if (!root) return;
    const m = state.model;
    if (state.status === 'loading' && !m) { root.innerHTML = `${topHtml()}<p class="cg-state" role="status">Lecture des données…</p>`; return; }
    if (state.status === 'error') { root.innerHTML = `${topHtml()}<p class="cg-state" role="alert">Lecture impossible : ${esc(state.error)}</p>`; return; }
    dupWarm(); // doublons de Projets : lecture en arrière-plan, la page se redessine quand ils changent
    if (state.view === 'structure') { root.innerHTML = `${topHtml()}${structureHtml()}${dupRecent()}`; drawStructureTable(); return; }
    if (!m) { root.innerHTML = `${topHtml()}<p class="cg-state">Contrôle indisponible.</p>`; return; }
    if (!m.available) {
      root.innerHTML = `${topHtml()}<p class="cg-state">Aucun montant UB Invest dans <b>Lignes_OPE</b> pour l'instant : l'import (Alt+Maj+I) les écrit, colonne <code>Montant_attribue</code>, au premier « Écrire » avec les montants. Rien à contrôler.</p>`;
      return;
    }
    const hidden = m.outOfScope.count ? `<span class="cg-sum"> · ${plural(m.outOfScope.count, 'OPE masquée', 'OPE masquées')} par le financeur choisi</span>` : '';
    root.innerHTML = `${topHtml()}`
      + `<section aria-labelledby="cg-h-chain"><h3 class="cg-h" id="cg-h-chain">De l'attribué au payé${hidden}</h3>${chainHtml(m)}</section>`
      + `<section aria-labelledby="cg-h-cas"><h3 class="cg-h" id="cg-h-cas">Les cas à repérer<span>(un clic filtre le tableau)</span></h3>${casesHtml(m)}</section>`
      + `<section aria-labelledby="cg-h-tab"><div class="cg-tbhead"><h3 class="cg-h" id="cg-h-tab">Par N° OPE</h3><span class="cg-sum" id="cg-sum"></span><button type="button" class="cg-reset" id="cg-reset" data-cg-reset hidden>Tout afficher</button></div><div class="cg-tbl" id="cg-tbl"></div></section>`
      + footHtml() + dupRecent();
    renderTable();
  }

  // --- Données et ouverture --------------------------------------------------------------------------------
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function load() {
    const P = global.DashboardPage;
    state.status = 'loading'; render();
    try {
      if (!P) throw new Error('Le Dashboard n\'est pas chargé.');
      await P.loadExpenses(false);
      for (let i = 0; i < 100 && P.state.expensesState === 'loading'; i += 1) await pause(100); // le Dashboard lit encore : on attend la fin de sa lecture
      state.status = 'ready';
    } catch (err) { state.status = 'error'; state.error = err.message || String(err); }
    refresh();
  }
  async function open() {
    wire();
    if (global.SuiviApp && typeof global.SuiviApp.showView === 'function') global.SuiviApp.showView(VIEW_ID);
    else { document.querySelectorAll('.view').forEach(view => view.classList.add('hidden')); $(VIEW_ID)?.classList.remove('hidden'); }
    document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.toggle('active', btn.id === 'btn-dashboard')); // le contrôle fait partie du Dashboard (menu ▾ de l'onglet) : l'onglet reste allumé
    await load();
  }
  function back() {
    if (global.SuiviApp && typeof global.SuiviApp.showView === 'function') global.SuiviApp.showView('view-dashboard');
    else { document.querySelectorAll('.view').forEach(view => view.classList.add('hidden')); $('view-dashboard')?.classList.remove('hidden'); }
    document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.toggle('active', btn.id === 'btn-dashboard'));
  }
  function resetState() { parkImport(); Object.assign(state, freshState()); }

  // --- Événements ------------------------------------------------------------------------------------------
  function toggleRow(row) {
    const id = row.getAttribute('data-cg-row'), open = !state.open.has(id);
    if (open) state.open.add(id); else state.open.delete(id);
    row.setAttribute('aria-expanded', String(open));
    const detail = row.nextElementSibling, unit = state.model && state.model.units.find(item => item.id === id);
    if (!detail || !unit) return;
    detail.hidden = !open;
    detail.firstElementChild.innerHTML = open ? detailHtml(unit) : '';
  }
  // Fenêtres « Partagée ×N » : une seule ouverte à la fois ; un clic ailleurs ou Échap les ferme.
  function closeSharedPops(except) {
    Array.from(document.querySelectorAll('.cg-sp:not([hidden])')).forEach(pop => { if (pop !== except) pop.hidden = true; });
    Array.from(document.querySelectorAll('[data-cg-shared][aria-expanded="true"]')).forEach(button => { if (!except || button.nextElementSibling !== except) button.setAttribute('aria-expanded', 'false'); });
  }
  function toggleShared(button) {
    const pop = button.nextElementSibling && button.nextElementSibling.classList.contains('cg-sp') ? button.nextElementSibling : null;
    if (!pop) return;
    const open = pop.hidden;
    closeSharedPops(open ? pop : null);
    pop.hidden = !open; button.setAttribute('aria-expanded', String(open));
  }
  function onClick(event) {
    if (event.target.closest && !event.target.closest('.cg-sp, [data-cg-shared]')) closeSharedPops(null);
    if (state.ubOpen && event.target.closest && !event.target.closest('#cg-ub, [data-cg-ub-toggle], [data-subnav-fin]')) closeUbInPlace(); // un clic ailleurs ferme la bulle (sans tout redessiner : la ligne cliquée reste vivante)
    const target = event.target.closest ? event.target.closest('[data-cg-shared],[data-cg-sp-close],[data-cg-back],[data-cg-view],[data-cg-case],[data-cg-reset],[data-cg-sfilter],[data-cg-sreset],[data-cg-simport],[data-cg-sembed],[data-cg-blocked],[data-cg-ope-open],[data-cg-project],[data-cg-row],[data-cg-srow],[data-cg-ub-toggle],[data-cg-ub-close],[data-cg-fix],[data-cg-write],[data-cg-spg],[data-cg-spall]') : null;
    if (!target) return;
    if (target.hasAttribute('data-cg-shared')) toggleShared(target);
    else if (target.hasAttribute('data-cg-sp-close')) closeSharedPops(null);
    else if (target.hasAttribute('data-cg-view')) { const wanted = target.getAttribute('data-cg-view'), view = wanted === 'structure' ? wanted : 'montants'; if (view !== state.view) { state.view = view; state.ubOpen = false; render(); } }
    else if (target.hasAttribute('data-cg-sfilter')) { const key = target.getAttribute('data-cg-sfilter'); if (state.sFilter.has(key)) state.sFilter.delete(key); else state.sFilter.add(key); render(); }
    else if (target.hasAttribute('data-cg-sreset')) { state.sFilter.clear(); state.sSearch = ''; render(); }
    else if (target.hasAttribute('data-cg-simport')) openInImport(target.getAttribute('data-cg-simport'));
    else if (target.hasAttribute('data-cg-sembed')) toggleEmbed(target.getAttribute('data-cg-sembed'));
    else if (target.hasAttribute('data-cg-blocked')) { const blocked = findNode(structureModel(), target.getAttribute('data-cg-blocked')); if (blocked) showEmbed(blocked); }
    else if (target.hasAttribute('data-cg-spg')) toggleProgramme(target);
    else if (target.hasAttribute('data-cg-spall')) toggleAllProgrammes();
    else if (target.hasAttribute('data-cg-fix')) applyFix(target);
    else if (target.hasAttribute('data-cg-write')) writeNow(target);
    else if (target.hasAttribute('data-cg-srow')) toggleStructureRow(target);
    else if (target.hasAttribute('data-cg-ub-toggle')) setUbOpen(!state.ubOpen, true);
    else if (target.hasAttribute('data-cg-ub-close')) setUbOpen(false, true);
    else if (target.hasAttribute('data-cg-back')) back();
    else if (target.hasAttribute('data-cg-case')) {
      const n = Number(target.getAttribute('data-cg-case'));
      if (state.filter.has(n)) state.filter.delete(n); else state.filter.add(n);
      render();
    } else if (target.hasAttribute('data-cg-reset')) { state.filter.clear(); state.search = ''; render(); }
    else if (target.hasAttribute('data-cg-ope-open')) { if (typeof global.openEditOpeModal === 'function') global.openEditOpeModal(Number(target.getAttribute('data-cg-ope-open')), () => refresh()); }
    else if (target.hasAttribute('data-cg-project')) {
      const row = table('Projets').find(item => String(item.id) === target.getAttribute('data-cg-project'));
      if (row && global.ProjectModal && ProjectModal.open) ProjectModal.open(row, { tab: 'budget' });
    } else if (target.hasAttribute('data-cg-row')) toggleRow(target);
  }
  let wired = null;
  function wire() {
    const root = $('cg-root');
    if (!root || wired === root) return;
    wired = root;
    root.addEventListener('click', onClick);
    root.addEventListener('input', event => {
      if (event.target && event.target.id === 'cg-search') { if (state.view === 'structure') { state.sSearch = event.target.value; renderStructureTable(); } else { state.search = event.target.value; renderTable(); } }
      else if (event.target && event.target.hasAttribute && event.target.hasAttribute('data-cg-ub-input')) { event.target.classList.remove('is-bad'); event.target.removeAttribute('aria-invalid'); }
    });
    root.addEventListener('change', event => { if (event.target && event.target.hasAttribute && event.target.hasAttribute('data-cg-ub-input')) onUbChange(event.target); });
    root.addEventListener('keydown', event => {
      if (event.key === 'Escape' && document.querySelector('.cg-sp:not([hidden])')) { event.preventDefault(); closeSharedPops(null); return; }
      if (event.key === 'Escape' && state.ubOpen && event.target.closest && event.target.closest('#cg-ub, [data-cg-ub-toggle]')) { event.preventDefault(); setUbOpen(false, true); return; }
      if ((event.key === 'Enter' || event.key === ' ') && event.target.matches && event.target.matches('tr.cg-main, tr.cg-prog')) { event.preventDefault(); if (event.target.hasAttribute('data-cg-spg')) toggleProgramme(event.target); else if (event.target.hasAttribute('data-cg-srow')) toggleStructureRow(event.target); else toggleRow(event.target); }
    });
  }

  // Alt+Maj+G : ouvre la page (cachée, comme l'import en Alt+Maj+I).
  document.addEventListener('keydown', event => {
    if (event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey && event.code === 'KeyG') { event.preventDefault(); open(); }
  });

  // Après une écriture ou un enregistrement de projet, l'application relit les tables de Grist puis le dit (`tables-refreshed`) : la comparaison (projets, programmes, manquants, alertes) se recalcule
  // à ce moment-là, sur les données relues (07/12/2026, Antoine : « que ça refresh bien les infos du projet et du programme, pour des alertes cohérentes en temps réel »). Un délai fixe aurait
  // recalculé sur les anciennes données quand la relecture est lente.
  global.addEventListener('tables-refreshed', () => {
    clearTimeout(awaitingTables); awaitingTables = null;
    const view = $(VIEW_ID);
    if (!view || view.classList.contains('hidden')) return;
    if (state.view === 'structure') refreshAfterImport();
    else if (state.model) refresh();
  });

  // Le financeur du sous-header a changé : le tableau (Montants) et la structure se recalculent pour le nouveau financeur.
  const onFinanceurChanged = () => { state.structure = null; if (state.model) refresh(); else render(); };
  global.ControlGestionPage = { open, load, render, refresh, state, resetState, back, onFinanceurChanged };
})(window);
