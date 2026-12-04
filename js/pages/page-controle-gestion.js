/**
 * Page Contrôle de gestion (04/12/2026, d'après la maquette et la liste des huit cas validées par Antoine).
 *
 * Page cachée, comme l'import : Alt+Maj+G, ou le lien « Ouvrir le contrôle de gestion » de l'onglet Écarts des alertes du Dashboard. Trois blocs : la chaîne des chiffres (attribué
 * Projets et OPE, comparables ; positionné retrouvé, engagé AE, payé CP, OPE seulement), les compteurs des huit cas (un clic filtre le tableau), un tableau par N° OPE avec un détail
 * dépliant. Le financeur (InnovationS par défaut, Idex, ou les deux) est la même bascule que les puces du Dashboard et se retient avec elles (Dash_bailleurs).
 * Règles de calcul : control-gestion-logic.js. Lit les données déjà chargées par la page Dashboard (jeu de données, dépenses, export UB Invest). N'écrit RIEN dans les données du projet.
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
  const FIN_TITLES = { inn: 'OPE dont le bailleur est InnovationS (valeur par défaut)', idex: 'OPE dont le bailleur est Idex (ou un autre que InnovationS)', both: 'Toutes les OPE' };

  const state = { status: 'idle', error: '', filter: new Set(), search: '', open: new Set(), model: null, ubOpen: false };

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
    const why = unit.cases.length
      ? `<ul class="cg-why">${unit.cases.map(n => { const def = C.CASE_BY_N.get(n); return `<li><span class="cg-cb is-${def.tone}">${n}</span><span><b>${esc(def.label)}</b>${SOURCES[n]}<br>${whyHtml(unit, n)}</span></li>`; }).join('')}</ul>`
      : '<p class="cg-okmark">Aucun écart sur cette OPE.</p>';
    const links = unit.lineIds.map((id, index) => `<button type="button" class="cg-link" data-cg-ope-open="${esc(id)}">Ouvrir la ligne OPE ${esc(unit.codes[index] || '')}</button>`)
      .concat(unit.projects.slice(0, 4).map(project => `<button type="button" class="cg-link" data-cg-project="${esc(project.id)}">Ouvrir ${esc(project.label)}</button>`)).join('');
    return `<div class="cg-dgrid"><div><h3>Ce qui diffère</h3>${why}${links ? `<div class="cg-links">${links}</div>` : ''}</div>`
      + `<div><h3>Attribué par année</h3>${yearsTable(unit)}${consoTable(unit)}${financeursTable(unit)}</div></div>`;
  }

  // --- Tableau ---------------------------------------------------------------------------------------------
  function rowHtml(unit) {
    const open = state.open.has(unit.id);
    const code = unit.codes.length ? esc(unit.codes.join(' + ')) : '<span class="cg-none">sans OPE</span>';
    const first = unit.projects[0];
    const name = first ? `${esc(first.label)}${unit.projects.length > 1 ? ` <span class="cg-none">+${unit.projects.length - 1}</span>` : ''}` : '<span class="cg-none">Aucun projet</span>';
    const ecart = unit.ecart === null ? '<span class="cg-none">—</span>' : (Math.abs(unit.ecart) <= C.TOLERANCE ? '<span class="cg-ecart is-ok">0</span>' : `<span class="cg-ecart is-diff">${esc(signed(unit.ecart))}</span>`);
    const pos = unit.attO !== null && unit.hasConso ? unit.posAE : null;
    const cases = unit.cases.length ? `<div class="cg-cases">${unit.cases.map(n => { const def = C.CASE_BY_N.get(n); return `<span class="cg-cb is-${def.tone}" title="${esc(def.label)}">${n}</span>`; }).join('')}</div>` : '<span class="cg-okmark">OK</span>';
    const sub = unit.libelle ? `<small>${esc(unit.libelle)}</small>` : '';
    return `<tr class="cg-main" data-cg-row="${esc(unit.id)}" tabindex="0" aria-expanded="${open}"><td class="cg-code"><span class="cg-chev" aria-hidden="true">›</span>${code}</td><td class="cg-proj">${name}${sub}</td>`
      + `<td class="is-r">${cell(unit.attP)}</td><td class="is-r">${cell(unit.attO)}</td><td class="is-r">${ecart}</td><td class="is-r">${cell(pos)}</td>`
      + `<td class="is-r">${cell(unit.attO === null ? null : unit.ae)}</td><td class="is-r">${cell(unit.attO === null ? null : unit.cp)}</td><td>${cases}</td></tr>`
      + `<tr class="cg-det" data-cg-detail="${esc(unit.id)}"${open ? '' : ' hidden'}><td colspan="9">${open ? detailHtml(unit) : ''}</td></tr>`;
  }
  function tableHtml(units) {
    return `<table><thead><tr><th colspan="2"></th><th class="is-g is-cmp" colspan="3">Attribué : comparable</th><th class="is-g is-one" colspan="3">Seulement dans l'OPE</th><th></th></tr>`
      + '<tr><th>N° OPE</th><th>Projet</th><th class="is-r">Projets</th><th class="is-r">OPE</th><th class="is-r" title="OPE − Projets">Écart</th><th class="is-r" title="Déduit : engagé + disponible">Positionné</th><th class="is-r">Engagé AE</th><th class="is-r">Payé CP</th><th>Cas</th></tr></thead>'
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
    const P = global.DashboardPage, mode = P ? P.bailleurMode() : 'inn';
    const seg = ['inn', 'idex', 'both'].map(key => `<button type="button" data-cg-fin="${key}" class="${mode === key ? 'is-on' : ''}" aria-pressed="${mode === key}" title="${esc(FIN_TITLES[key])}">${FIN_LABELS[key]}</button>`).join('');
    return `<div class="project-filters cg-top" role="search" aria-label="Filtres du contrôle de gestion"><button type="button" class="btn btn-secondary" data-cg-back>← Dashboard</button><h2>Contrôle de gestion</h2>`
      + `<div class="cg-seg" role="group" aria-label="Financeur"><span class="cg-seg-lbl">Financeur</span>${seg}</div>`
      + `<label class="filter-search"><span class="visually-hidden">Recherche</span><input id="cg-search" type="search" placeholder="N° OPE, projet…" autocomplete="off" value="${esc(state.search)}"></label></div>`;
  }
  function footHtml() {
    return '<div class="cg-foot"><p><b>Lecture :</b> « Projets » = budget saisi dans les projets rattachés (OPE 1 à 4). « OPE » = lignes de l\'export UB Invest, tous financeurs de l\'OPE ; le financeur choisi en haut est le bailleur de l\'OPE, comme au Dashboard. '
      + 'Le positionné n\'est pas une colonne de l\'export : il se retrouve (engagé + disponible AE, exact d\'après le script d\'export) et peut différer de l\'attribué ; à confirmer avec l\'écran d\'UB Invest. « Écart » = OPE − Projets. Lecture seule : rien n\'est écrit dans Grist.</p></div>';
  }

  function render() {
    const root = $('cg-root');
    if (!root) return;
    const m = state.model;
    if (state.status === 'loading' && !m) { root.innerHTML = `${topHtml()}<p class="cg-state" role="status">Lecture des données…</p>`; return; }
    if (state.status === 'error') { root.innerHTML = `${topHtml()}<p class="cg-state" role="alert">Lecture impossible : ${esc(state.error)}</p>`; return; }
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
      + footHtml();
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
    document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.remove('active'));
    await load();
  }
  function back() {
    if (global.SuiviApp && typeof global.SuiviApp.showView === 'function') global.SuiviApp.showView('view-dashboard');
    else { document.querySelectorAll('.view').forEach(view => view.classList.add('hidden')); $('view-dashboard')?.classList.remove('hidden'); }
    document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.toggle('active', btn.id === 'btn-dashboard'));
  }
  function resetState() { Object.assign(state, { status: 'idle', error: '', filter: new Set(), search: '', open: new Set(), model: null, ubOpen: false }); }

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
  function onClick(event) {
    if (state.ubOpen && event.target.closest && !event.target.closest('#cg-ub, [data-cg-ub-toggle], [data-cg-fin]')) closeUbInPlace(); // un clic ailleurs ferme la bulle (sans tout redessiner : la ligne cliquée reste vivante)
    const target = event.target.closest ? event.target.closest('[data-cg-back],[data-cg-fin],[data-cg-case],[data-cg-reset],[data-cg-ope-open],[data-cg-project],[data-cg-row],[data-cg-ub-toggle],[data-cg-ub-close]') : null;
    if (!target) return;
    if (target.hasAttribute('data-cg-ub-toggle')) setUbOpen(!state.ubOpen, true);
    else if (target.hasAttribute('data-cg-ub-close')) setUbOpen(false, true);
    else if (target.hasAttribute('data-cg-back')) back();
    else if (target.hasAttribute('data-cg-fin')) { if (global.DashboardPage) { global.DashboardPage.setBailleurs(target.getAttribute('data-cg-fin')); refresh(); } }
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
      if (event.target && event.target.id === 'cg-search') { state.search = event.target.value; renderTable(); }
      else if (event.target && event.target.hasAttribute && event.target.hasAttribute('data-cg-ub-input')) { event.target.classList.remove('is-bad'); event.target.removeAttribute('aria-invalid'); }
    });
    root.addEventListener('change', event => { if (event.target && event.target.hasAttribute && event.target.hasAttribute('data-cg-ub-input')) onUbChange(event.target); });
    root.addEventListener('keydown', event => {
      if (event.key === 'Escape' && state.ubOpen && event.target.closest && event.target.closest('#cg-ub, [data-cg-ub-toggle]')) { event.preventDefault(); setUbOpen(false, true); return; }
      if ((event.key === 'Enter' || event.key === ' ') && event.target.matches && event.target.matches('tr.cg-main')) { event.preventDefault(); toggleRow(event.target); }
    });
  }

  // Alt+Maj+G : ouvre la page (cachée, comme l'import en Alt+Maj+I).
  document.addEventListener('keydown', event => {
    if (event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey && event.code === 'KeyG') { event.preventDefault(); open(); }
  });

  global.ControlGestionPage = { open, load, render, refresh, state, resetState, back };
})(window);
