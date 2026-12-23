/* Création d'une ligne OPE (table Lignes_OPE) à la volée, depuis le champ
   "Ligne OPE" de l'onglet Budget et OPE de la modale Projet (carte de chaque OPE) — même patron que le
   "+ Créer" du champ Porteur (person-modal.js) : refField() (project-modal.js)
   propose ce bouton quand la recherche ne correspond à aucune ligne existante.
   Même modale pour modifier une ligne existante (openEditOpeModal) : la page
   Installation des fonds l'ouvre d'un clic sur le nom de l'OPE d'une carte. */
(function (global) {
  'use strict';

  const text = value => value == null ? '' : String(value);
  const rows = name => global.CoreState && typeof global.CoreState.getTable === 'function'
    ? (global.CoreState.getTable(name) || []) : [];
  const esc = value => global.CoreUtils.escapeHtml(value);
  const extractAddedRecordId = response => global.CoreUtils.extractAddedRecordId(response);
  // Bulle d'aide Grist (description de colonne) — toujours la table Lignes_OPE
  // ici, seule table que cette modale écrit (cf. js/components/help-tooltip.js).
  const withHelp = (labelEl, colId) => global.HelpTooltip?.attach(labelEl, 'Lignes_OPE', colId);

  const api = () => {
    const value = global.CoreGrist?.gristInstance;
    if (!value) throw new Error('API Grist indisponible. Rechargez la page puis réessayez.');
    return value;
  };

  // Colonnes de Lignes_OPE écrites par l'import UB Invest, montrées en LECTURE SEULE dans la fiche (Antoine, 01/12/2026 : « la modale OPE affiche les éléments
  // nouvellement créés dans la table OPE »). Rien ne s'y écrit depuis le widget : seul l'import les alimente (contrôle de gestion). Une colonne absente de la
  // ligne (pas encore créée par l'import) n'est pas montrée.
  // Textes et dates (liste sous le titre), puis deux tableaux : AE / CP × attribué, consommé, disponible ; attribué par année.
  const UB_META = [
    ['N_OPE_LibelleOperation', 'Libellé de l\'opération', 'text', true],
    ['Bailleur', 'Bailleur', 'list'], ['Reverse_a', 'Reversé à', 'structure'], ['Date_ouverture_OPE', 'Date d\'ouverture de l\'OPE', 'date'], ['Date_fin_OPE', 'Date de fin de l\'OPE', 'date'], ['Date_maj_conso', 'Données UB Invest au', 'date']
  ];
  const UB_AMOUNTS = [ // [libellé de ligne, attribué, consommé, disponible]
    ['AE', 'Montant_attribue', 'Consomme_AE', 'Disponible_AE'],
    ['CP', null, 'totalCPConsomme', 'Disponible_CP']
  ];
  const UB_YEARS = window.CoreYears.attribue();
  const isEmpty = value => value == null || value === '' || (Array.isArray(value) && value.filter(item => item !== 'L').length === 0);
  function formatUb(value, kind) {
    if (isEmpty(value)) return '—';
    if (kind === 'money') {
      const n = Math.round(Number(value));
      return Number.isFinite(n) ? `${n < 0 ? '-' : ''}${String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0')}\u00a0€` : text(value);
    }
    if (kind === 'date') {
      const n = Number(value);
      if (!Number.isFinite(n)) return text(value);
      const d = new Date(n * 1000);
      return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;
    }
    if (kind === 'list') return listItems(value).map(text).join(', ');
    if (kind === 'structure') { const s = rows('Structures').find(row => Number(row.id) === Number(value)); return s ? text(s.Acronyme) || text(s.Structure) || '—' : '—'; }
    return text(value);
  }
  const listItems = value => (Array.isArray(value) ? value.filter(item => item !== 'L') : [value]);
  // Bailleur = liste de références vers Grands_Programmes (colonne créée par l'import) : Grist rend des identifiants, on affiche les noms (lecture de la table à l'ouverture).
  function fillBailleurNames(cell, value) {
    const items = listItems(value);
    if (!items.some(item => typeof item === 'number') || !global.CoreGrist || typeof global.CoreGrist.getTable !== 'function') return;
    cell.textContent = '…';
    Promise.resolve(global.CoreGrist.getTable('Grands_Programmes')).then(table => {
      const names = new Map((table || []).map(row => [Number(row.id), text(row.Nom) || text(row.Acronymes) || text(row.Acronyme)]));
      cell.textContent = items.map(item => (typeof item === 'number' ? names.get(item) : text(item))).filter(Boolean).join(', ') || '—';
    }).catch(() => { cell.textContent = '—'; });
  }
  // Attribué par financeur (Antoine, 04/12/2026 : « 109 620 € de 2022… c'est peut-être un autre financeur ? ») : la ligne OPE additionne tous les financeurs de l'export ; le détail est relu
  // dans Import_Financements (dernières versions). Montré seulement quand plusieurs financeurs apportent de l'argent. Lecture seule, au mieux : une table illisible = pas de tableau.
  function fillFinanceurs(box, existing) {
    const L = global.DashboardLogic;
    if (!L || !L.exportLines || !global.CoreGrist || typeof global.CoreGrist.getTable !== 'function' || !text(existing.N_OPE)) return;
    Promise.all([global.CoreGrist.getTable('Import_Financements'), Promise.resolve(global.CoreGrist.getTable('Import_Lots')).catch(() => [])]).then(([rows, lots]) => {
      if (!rows || !rows.length || !box.isConnected) return;
      const list = L.financeursOfOpe(L.financeurSplit(L.exportLines(rows, lots)), [L.opeKey(existing.N_OPE)]);
      if (list.length < 2) return;
      const years = UB_YEARS.filter(year => list.some(item => item.years[year] > 0));
      const money = value => formatUb(value, 'money');
      const table = document.createElement('div');
      table.setAttribute('data-ub-financeurs', '');
      table.innerHTML = '<h4 class="cp-ub-sub">Attribué par financeur</h4>' +
        `<table class="cp-ub-table"><thead><tr><th scope="col"></th><th scope="col">Attribué</th>${years.map(year => `<th scope="col">${year}</th>`).join('')}</tr></thead><tbody>` +
        list.map(item => `<tr><th scope="row">${esc(item.name)}</th><td>${esc(money(item.att))}</td>${years.map(year => `<td>${item.years[year] > 0 ? esc(money(item.years[year])) : '—'}</td>`).join('')}</tr>`).join('') +
        '</tbody></table><small class="cp-hint">Le consommé et le disponible valent pour toute l\'OPE : ils ne se répartissent pas par financeur.</small>';
      box.appendChild(table);
    }).catch(() => { /* export illisible : pas de détail par financeur */ });
  }
  const hasCol = (existing, colId) => !!colId && Object.prototype.hasOwnProperty.call(existing, colId);
  const colHelp = colId => (global.CoreGrist && typeof global.CoreGrist.getColumnDescription === 'function' ? global.CoreGrist.getColumnDescription('Lignes_OPE', colId) : '') || '';
  // Cellule d'un tableau : la valeur de la colonne (lecture seule), ou « — » quand la colonne n'existe pas (l'import ne l'a pas encore créée).
  // `extra` (facultatif) : { cls, title, suffix } pour une cellule qui porte une marque (écart du disponible).
  function ubCell(existing, colId, kind, extra) {
    if (!hasCol(existing, colId)) return `<td class="is-na" title="${esc(colId ? 'Colonne pas encore créée par l\'import UB Invest' : 'UB Invest ne donne pas d\'attribué en CP, seulement en AE')}">—</td>`;
    const help = (extra && extra.title) || colHelp(colId);
    return `<td${extra && extra.cls ? ` class="${extra.cls}"` : ''} data-ub-col="${esc(colId)}"${help ? ` title="${esc(help)}"` : ''}>${esc(formatUb(existing[colId], kind))}${(extra && extra.suffix) || ''}</td>`;
  }
  // Le « Disponible » d'UB Invest n'est PAS attribué − consommé (04/12/2026, Antoine : « d'où vient les 4 000 de disponible alors que 47 250 AE et CP ? ») : le script d'export
  // le calcule sur le montant POSITIONNÉ dans UB Invest (positionné − consommé, cumulé sur tous les exercices), qui peut différer de l'attribué (décisions acceptées). Le widget
  // n'invente rien : il montre la valeur de l'export et, quand elle s'écarte de attribué − consommé, un « ≠ » dont la bulle donne le positionné déduit (consommé + disponible).
  const DISPO_HELP = 'Disponible d\'UB Invest = montant positionné − consommé (cumulé sur tous les exercices). Ce n\'est pas « attribué − consommé » : le positionné (budget ouvert dans UB Invest) peut être plus grand ou plus petit que l\'attribué (décisions acceptées).';
  const num = value => (value == null || value === '' ? null : (Number.isFinite(Number(value)) ? Number(value) : null));
  const eur = n => formatUb(n, 'money').replace(/\u00a0/g, ' ');
  // Écart d'une ligne AE/CP : { avail, gap, positioned, attribue } ou null quand les chiffres manquent ou s'accordent (au demi-euro).
  function dispoGap(existing, attCol, consCol, availCol) {
    const attribue = num(existing[attCol || 'Montant_attribue']), consumed = num(existing[consCol]), avail = num(existing[availCol]);
    if (attribue == null || consumed == null || avail == null) return null;
    const gap = avail - (attribue - consumed);
    return Math.abs(gap) <= 0.5 ? null : { avail, gap, positioned: consumed + avail, attribue, consumed };
  }
  function dispoCell(existing, att, cons, avail) {
    const gap = hasCol(existing, avail) ? dispoGap(existing, att, cons, avail) : null;
    if (!gap) return ubCell(existing, avail, 'money');
    const why = `Disponible UB Invest : ${eur(gap.avail)}. Attribué − consommé : ${eur(gap.attribue - gap.consumed)}. Écart : ${gap.gap > 0 ? '+' : '−'}${eur(Math.abs(gap.gap))}. `
      + `Positionné déduit (consommé + disponible) : ${eur(gap.positioned)}, pour ${eur(gap.attribue)} attribués.`;
    return ubCell(existing, avail, 'money', { cls: 'is-gap', title: why, suffix: ' <span class="cp-ub-gap" aria-label="Écart avec attribué − consommé">≠</span>' });
  }
  function ubSection(existing) {
    const meta = UB_META.filter(([colId]) => hasCol(existing, colId));
    const amounts = UB_AMOUNTS.some(row => row.slice(1).some(colId => hasCol(existing, colId)));
    const years = UB_YEARS.filter(year => hasCol(existing, `Attribue_${year}`));
    if (!meta.length && !amounts && !years.length) return null;
    const box = document.createElement('div');
    box.className = 'cp-full cp-ub';
    let html = '<h3 class="cp-ro-title">Données de l\'import UB Invest</h3><small class="cp-hint">Lecture seule : seul l\'import UB Invest écrit ces colonnes (contrôle de gestion).</small>';
    if (meta.length) {
      html += `<dl class="cp-ub-meta">${meta.map(([colId, label, kind, full]) => `<div${full ? ' class="is-wide"' : ''}><dt>${esc(label)}</dt><dd data-ub-col="${esc(colId)}">${esc(formatUb(existing[colId], kind))}</dd></div>`).join('')}</dl>`;
    }
    if (amounts) {
      html += '<table class="cp-ub-table"><thead><tr><th scope="col"></th><th scope="col">Attribué</th><th scope="col">Consommé</th><th scope="col"><span data-ub-dispo>Disponible</span></th></tr></thead><tbody>' +
        UB_AMOUNTS.map(([label, att, cons, avail]) => `<tr><th scope="row">${esc(label)}</th>${ubCell(existing, att, 'money')}${ubCell(existing, cons, 'money')}${dispoCell(existing, att, cons, avail)}</tr>`).join('') + '</tbody></table>';
    }
    if (years.length) {
      html += `<table class="cp-ub-table"><thead><tr><th scope="col"></th>${years.map(year => `<th scope="col">${year}</th>`).join('')}</tr></thead>` +
        `<tbody><tr><th scope="row">Attribué (AE)</th>${years.map(year => ubCell(existing, `Attribue_${year}`, 'money')).join('')}</tr></tbody></table>`;
    }
    box.innerHTML = html;
    fillFinanceurs(box, existing);
    if (hasCol(existing, 'Bailleur')) fillBailleurNames(box.querySelector('[data-ub-col="Bailleur"]'), existing.Bailleur);
    // Bulles d'aide (description de la colonne) : sur les libellés de la liste ; dans les tableaux, c'est la bulle de survol de la cellule.
    box.querySelectorAll('.cp-ub-meta > div').forEach(item => withHelp(item.querySelector('dt'), item.querySelector('dd').dataset.ubCol));
    const dispoHead = box.querySelector('[data-ub-dispo]');
    if (dispoHead && global.HelpTooltip) global.HelpTooltip.attach(dispoHead, 'Lignes_OPE', 'Disponible_AE', DISPO_HELP);
    return box;
  }

  // Le budget saisi dans la fiche projet (Antoine, 08/12/2026 : « quand on a l'info, via les infos saisies sur la modale projet, ça serait bien que la modale OPE reprenne le tableau de répartition des
  // masses par années »). Lecture seule, sous les montants d'UB Invest : le tableau Fonctionnement / Investissement / Personnel × années de CHAQUE projet qui porte la ligne, lu par la règle commune
  // `CoreOpes.typedShare` (la même que la part du projet dans le contrôle de gestion). Sans budget saisi : une ligne grise et le bouton qui ouvre la fiche. L'écart entre le total saisi et l'attribué
  // d'UB Invest est en orange avec son montant. `options.projectId` : la modale vient de la fiche de ce projet : seule sa part est montrée (rien à rouvrir, la fiche est dessous).
  const signedEur = n => `${n > 0 ? '+' : '−'}${eur(Math.abs(n))}`;
  function budgetSection(existing, options, actions) {
    const O = global.CoreOpes;
    if (!O || typeof O.typedShare !== 'function') return null;
    const id = Number(existing.id);
    const all = rows('Projets').map(project => ({ project, share: O.typedShare(project, id) })).filter(item => item.share.held);
    const fromProject = options && options.projectId ? Number(options.projectId) : 0;
    const shown = fromProject ? all.filter(item => Number(item.project.id) === fromProject) : all;
    if (!shown.length) return null;
    const box = document.createElement('div');
    box.className = 'cp-full cp-bud';
    box.setAttribute('data-ope-budget', '');
    const name = project => global.CoreUtils.projectName(project) || `Projet #${project.id}`;
    const link = project => (fromProject ? '' : `<button type="button" class="cp-bud-link" data-bud-open="${esc(project.id)}">Modifier dans la fiche projet</button>`);
    const money = value => (value ? esc(eur(value)) : '—');
    const block = ({ project, share }) => {
      const rank = share.ranks.length === 1 && (share.ranks[0] > 1 || O.count(project) > 1) ? ` <span class="cp-bud-rank">OPE ${share.ranks[0]}</span>` : '';
      const head = withLink => `<div class="cp-bud-head"><b>${esc(name(project))}</b>${rank}${withLink ? link(project) : ''}</div>`;
      if (!share.total) {
        const open = fromProject ? '' : `<button type="button" class="cp-bud-link" data-bud-open="${esc(project.id)}">Ouvrir la fiche projet</button>`;
        return `<div class="cp-bud-proj" data-bud-project="${esc(project.id)}">${head(false)}<p class="cp-bud-none" data-bud-none>Budget non saisi dans la fiche projet.${open ? ` ${open}` : ''}</p></div>`;
      }
      // « Sans masse » (la part posée par l'import UB Invest) n'apparaît que quand elle porte un montant, comme dans la fiche projet.
      const hasNoMass = share.years.some(year => (share.byNature.S && share.byNature.S[year]) || 0);
      const lines = O.NATURES.concat(hasNoMass ? [O.NO_MASS] : []).map(nature => {
        const by = share.byNature[nature.key] || {}, sum = share.years.reduce((total, year) => total + (by[year] || 0), 0);
        return `<tr data-bud-nature="${nature.key}"><th scope="row">${esc(nature.label)}</th>${share.years.map(year => `<td${by[year] ? '' : ' class="is-na"'}>${money(by[year])}</td>`).join('')}<td class="cp-bud-sum">${money(sum)}</td></tr>`;
      }).join('');
      const foot = `<tr class="cp-bud-foot" data-bud-total><th scope="row">Total</th>${share.years.map(year => `<td>${money(share.byYear[year])}</td>`).join('')}<td class="cp-bud-sum" data-bud-grand>${money(share.total)}</td></tr>`;
      const note = share.divisible ? '' : `<small class="cp-hint">Montant du rang, commun à ${esc(share.covers)} lignes OPE : il ne se découpe pas par ligne.</small>`;
      return `<div class="cp-bud-proj" data-bud-project="${esc(project.id)}">${head(true)}<table class="cp-bud-table"><thead><tr><th scope="col"></th>${share.years.map(year => `<th scope="col">${year}</th>`).join('')}<th scope="col">Total</th></tr></thead><tbody>${lines}${foot}</tbody></table>${note}</div>`;
    };
    // L'écart avec l'attribué d'UB Invest : seulement quand on peut comparer le même périmètre (tous les projets qui portent la ligne, chacun découpable, l'import a donné un attribué).
    const att = num(existing.Montant_attribue);
    const imported = hasCol(existing, 'Montant_attribue') && att != null && (att !== 0 || !isEmpty(existing.Date_maj_conso));
    const othersHidden = !!fromProject && all.length > shown.length;
    const comparable = imported && !othersHidden && shown.every(item => item.share.divisible);
    const sum = shown.reduce((total, item) => total + item.share.total, 0);
    let gapHtml = '';
    if (comparable && sum > 0 && Math.abs(sum - att) > 0.5) {
      const gap = sum - att;
      const detail = `Budget saisi dans la fiche projet : ${eur(sum)}. Attribué UB Invest : ${eur(att)}. Écart : ${signedEur(gap)}.`;
      gapHtml = `<p class="cp-bud-gap" data-bud-gap title="${esc(detail)}">${shown.length > 1 ? `Total des projets : ${esc(eur(sum))} · ` : ''}Écart avec l'attribué UB Invest : <b>${esc(signedEur(gap))}</b></p>`;
    } else if (comparable && sum > 0 && shown.length > 1) {
      // Plusieurs projets qui s'accordent avec UB Invest : le total est dit quand même (une ligne grise), sinon on ne saurait pas que la somme a été vérifiée.
      gapHtml = `<p class="cp-bud-total" data-bud-total-all>Total des projets : ${esc(eur(sum))}, égal à l'attribué UB Invest.</p>`;
    }
    const hidden = othersHidden ? `<small class="cp-hint">Part de ce projet ; l'OPE est partagée avec ${all.length - shown.length} autre${all.length - shown.length > 1 ? 's' : ''} projet${all.length - shown.length > 1 ? 's' : ''}.</small>` : '';
    box.innerHTML = `<h3 class="cp-ro-title">Budget saisi dans la fiche projet</h3><small class="cp-hint">Lecture seule : les masses par année saisies dans la fiche, à modifier là-bas.</small>${gapHtml}${shown.map(block).join('')}${hidden}`;
    if (gapHtml && shown.length === 1) { const cell = box.querySelector('[data-bud-grand]'); if (cell) { cell.classList.add('is-budget-gap'); cell.title = box.querySelector('[data-bud-gap]').title; } }
    box.onclick = event => {
      const button = event.target.closest && event.target.closest('[data-bud-open]');
      if (!button) return;
      const project = rows('Projets').find(row => String(row.id) === button.dataset.budOpen);
      if (project) actions.openProject(project);
    };
    return box;
  }

  function addRecord(fields) {
    return api().docApi.applyUserActions([['AddRecord', 'Lignes_OPE', null, fields]]);
  }

  function updateRecord(id, fields) {
    return api().docApi.applyUserActions([['UpdateRecord', 'Lignes_OPE', Number(id), fields]]);
  }

  // `existing` : ligne à modifier (mode modification) ; sinon création, avec le texte tapé pour numéro.
  // `defaultInstalleChez` : structure proposée d'office à la création d'une ligne SANS numéro (celle du porteur 1 du projet, demande
  // d'Antoine du 24/11/2026) ; sans effet si un numéro est déjà tapé ou en modification.
  function openOpeModal({ initialName = '', originInput, existing = null, onSaved, defaultInstalleChez = 0, projectId = 0 } = {}) {
    const old = document.getElementById('cp-ope-modal');
    if (old) old.remove();
    const modal = document.createElement('div');
    modal.id = 'cp-ope-modal';
    modal.className = 'cp-modal cp-person-modal cp-poste-modal';
    modal.innerHTML = `<div class="cp-box" role="dialog" aria-modal="true">` +
      `<div class="cp-head"><h2>${existing ? 'Modifier la ligne OPE' : 'Créer une ligne OPE'}</h2><button type="button" data-cp-close aria-label="Fermer">×</button></div>` +
      `<div class="cp-body"><div class="cp-grid" id="cpo-form"></div></div>` +
      `<p class="cp-error" role="alert"></p>` +
      `<div class="cp-actions"><button type="button" data-cp-cancel>Annuler</button><button type="button" data-cp-save>${existing ? 'Enregistrer' : 'Créer la ligne'}</button></div>` +
      `</div>`;
    document.body.appendChild(modal);
    const form = modal.querySelector('#cpo-form');

    const opeWrap = document.createElement('div');
    opeWrap.className = 'cp-field cp-full';
    opeWrap.innerHTML = '<label for="cpo-nope">N° de ligne OPE</label><input id="cpo-nope" type="text" placeholder="Pas encore attribué"><small class="cp-hint">Facultatif tant que la ligne n\'est pas ouverte.</small>';
    withHelp(opeWrap.querySelector('label'), 'N_OPE');
    form.appendChild(opeWrap);
    const opeInput = opeWrap.querySelector('input');
    opeInput.value = existing ? text(existing.N_OPE) : text(initialName).trim();

    // "installé chez" : sélection parmi les Structures existantes seulement (jamais de texte libre sur un champ référence, cf. memory grist-referenceList-vs-reference-fixe).
    // Champ de recherche (15/12/2026, Antoine : « ici dans la partie installée chez il me faudrait un champ de recherche ») : la liste des structures est longue ; on tape
    // l'acronyme ou le nom (↑/↓/Entrée/Échap), « + Créer la structure » s'offre si rien ne correspond. Le <select> caché garde l'id `cpo-structure` (même contrat `.value`).
    const structures = rows('Structures');
    const structureField = global.PosteModal.searchableRefSelect(form, 'cpo-structure', 'Installée chez', 'Structures', ['Acronyme', 'Nom_Complet'], null, 'installe_chez', { helpTable: 'Lignes_OPE', className: 'cp-full cp-half-wide', sorted: true });
    const structureWrap = structureField.wrap;
    structureWrap.insertAdjacentHTML('beforeend', '<small class="cp-hint">Structure où la ligne est ou sera ouverte.</small>');
    const structureSelect = structureField.select;
    if (existing) {
      const chez = existing.installe_chez && typeof existing.installe_chez === 'object' ? existing.installe_chez.id : existing.installe_chez;
      structureField.setValue(chez);
    } else {
      // Sans numéro, la structure où la ligne sera ouverte est obligatoire : on propose celle du porteur 1 (à changer si besoin).
      const preset = Number(defaultInstalleChez) || 0;
      if (preset && !opeInput.value.trim() && structures.some(s => Number(s.id) === preset)) {
        structureField.setValue(preset);
        structureWrap.querySelector('.cp-hint').textContent = 'Structure où la ligne est ou sera ouverte. Reprise du porteur 1 : à modifier si besoin.';
      }
    }

    // Type de la ligne (Reversement / RH / Projet) : facultatif. La colonne Type_ligne_OPE est créée par le widget au premier enregistrement qui en
    // a besoin ; tant qu'aucun type n'est choisi, rien n'est créé ni écrit.
    const typeWrap = document.createElement('div');
    typeWrap.className = 'cp-field cp-full cp-half-wide';
    typeWrap.innerHTML = `<label for="cpo-type">Type de ligne OPE</label><select id="cpo-type"><option value="">— Non précisé —</option>${global.CoreOpes.LINE_TYPES.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join('')}</select>`;
    typeWrap.insertAdjacentHTML('beforeend', '<small class="cp-hint">Reversement, RH ou Projet.</small>');
    withHelp(typeWrap.querySelector('label'), global.CoreOpes.LINE_TYPE_COLUMN);
    form.appendChild(typeWrap);
    const typeSelect = typeWrap.querySelector('select');
    if (existing && global.CoreOpes.LINE_TYPES.includes(text(existing[global.CoreOpes.LINE_TYPE_COLUMN]))) typeSelect.value = text(existing[global.CoreOpes.LINE_TYPE_COLUMN]);

    // Les montants et dates de l'import (lecture seule), seulement pour une ligne existante.
    const ub = existing ? ubSection(existing) : null;
    if (ub) { form.appendChild(ub); modal.classList.add('cp-ope-wide'); } // plus large : les montants sont en tableaux

    // Le budget saisi dans la fiche projet (lecture seule). « Modifier dans la fiche projet » ferme cette fenêtre : jamais avec des changements non enregistrés (le bouton Enregistrer règle).
    const isDirty = () => {
      if (!existing) return false;
      const chez = existing.installe_chez && typeof existing.installe_chez === 'object' ? existing.installe_chez.id : existing.installe_chez;
      return opeInput.value.trim() !== text(existing.N_OPE).trim() || (Number(structureSelect.value) || 0) !== (Number(chez) || 0) || typeSelect.value !== text(existing[global.CoreOpes.LINE_TYPE_COLUMN]);
    };
    const budget = existing ? budgetSection(existing, { projectId }, {
      openProject: project => {
        if (isDirty()) { modal.querySelector('.cp-error').textContent = 'Enregistrez ou annulez vos changements avant d\'ouvrir la fiche du projet.'; return; }
        modal.remove();
        if (global.ProjectModal && typeof global.ProjectModal.open === 'function') global.ProjectModal.open(project, { tab: 'budget' });
      }
    }) : null;
    if (budget) { form.appendChild(budget); modal.classList.add('cp-ope-wide'); }

    const close = () => modal.remove();
    modal.querySelector('[data-cp-close]').onclick = close;
    modal.querySelector('[data-cp-cancel]').onclick = close;

    modal.querySelector('[data-cp-save]').onclick = async () => {
      const error = modal.querySelector('.cp-error'), button = modal.querySelector('[data-cp-save]');
      const nOpe = opeInput.value.trim();
      const installeChez = Number(structureSelect.value) || null;
      // Le numéro peut manquer tant que la ligne n'est pas ouverte, à condition de savoir où elle le sera.
      if (!nOpe && !installeChez) {
        error.textContent = 'Renseignez le numéro de la ligne OPE ou, à défaut, la structure où elle sera ouverte (l\'un des deux est obligatoire).';
        return;
      }
      window.CoreUtils.greyOut(button, window.CoreUtils.BUSY);
      error.textContent = '';
      try {
        const fields = { N_OPE: nOpe, installe_chez: installeChez };
        // Le type n'est écrit que s'il est choisi ou s'il change (une ligne sans type n'en reçoit pas, et n'oblige pas à créer la colonne).
        const typeColumn = global.CoreOpes.LINE_TYPE_COLUMN, lineType = typeSelect.value;
        const typeChanged = existing ? lineType !== text(existing[typeColumn]) : !!lineType;
        if (existing) {
          // « Écrire seulement ce qui change » (22/12/2026) : le numéro et la structure ne partent que s'ils diffèrent de la ligne enregistrée ; rien de changé =
          // aucune écriture (CoreWrite, js/core/write-changed.js).
          const toWrite = global.CoreWrite.changedFields({ N_OPE: text(existing.N_OPE).trim(), installe_chez: existing.installe_chez }, fields, { refs: ['installe_chez'] });
          if (typeChanged) {
            if (lineType) await global.CoreGrist.ensureColumns('Lignes_OPE', [global.CoreOpes.lineTypeColumn()]);
            toWrite[typeColumn] = lineType;
          }
          if (Object.keys(toWrite).length) await updateRecord(existing.id, toWrite);
          const saved = { ...existing, ...toWrite };
          if (Object.keys(toWrite).length && global.CoreState?.setTable) {
            global.CoreState.setTable('Lignes_OPE', rows('Lignes_OPE').map(row => String(row.id) === String(existing.id) ? saved : row));
          }
          close();
          if (typeof onSaved === 'function') onSaved(saved);
          return;
        }
        if (typeChanged) {
          if (lineType) await global.CoreGrist.ensureColumns('Lignes_OPE', [global.CoreOpes.lineTypeColumn()]);
          fields[typeColumn] = lineType;
        }
        const result = await addRecord(fields);
        const current = rows('Lignes_OPE');
        let id = extractAddedRecordId(result);
        if (!id && nOpe) {
          const found = current.filter(row => row.N_OPE === nOpe).pop();
          id = found?.id;
        }
        if (!id) throw new Error('La ligne OPE a été créée mais son identifiant n’a pas pu être retrouvé.');

        const updated = { N_OPE: nOpe, installe_chez: installeChez, id: Number(id), ...(typeChanged ? { [typeColumn]: lineType } : {}) };
        if (global.CoreState?.setTable) {
          global.CoreState.setTable('Lignes_OPE', [...current, updated]);
        }
        if (originInput) {
          originInput.value = global.CoreUtils.opeLabel(updated);
          originInput.dataset.id = String(id);
          originInput._cpRefSync?.();
        }
        close();
      } catch (e) {
        window.CoreUtils.greyOut(button, '');
        global.CoreUtils.showErrorBox(error, e, `${existing ? 'Enregistrement' : 'Création'} impossible`, { what: `${existing ? 'modification' : 'création'} d'une ligne OPE (table Lignes_OPE)`, table: 'Lignes_OPE' });
      }
    };

    opeInput.focus();
    return modal;
  }

  // options.installeChez : id de la Structure proposée par défaut pour une ligne sans numéro.
  function openCreateOpeModal(initialName = '', originInput, options) {
    return openOpeModal({ initialName, originInput, defaultInstalleChez: options && options.installeChez });
  }

  // Ouvre la ligne OPE `ligneId` en modification ; `onSaved(ligne)` est appelé une fois enregistrée.
  // `options.projectId` : la modale s'ouvre depuis la fiche de ce projet (seule sa part du budget est montrée).
  function openEditOpeModal(ligneId, onSaved, options) {
    const existing = global.CoreUtils.findById(rows('Lignes_OPE'), ligneId);
    if (!existing) {
      global.CoreUtils.showToast('Ligne OPE introuvable', true);
      return null;
    }
    return openOpeModal({ existing, onSaved, projectId: options && options.projectId });
  }

  global.openCreateOpeModal = openCreateOpeModal;
  global.openEditOpeModal = openEditOpeModal;
}(window));
