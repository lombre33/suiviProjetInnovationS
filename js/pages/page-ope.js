/**
 * Page « OPE » : le type de chaque ligne OPE (RH / Projet / Reversement) se devine, se valide en masse et se corrige ligne à ligne.
 *
 * Demande d'Antoine (07/12/2026, point 6.2, maquette interactive validée) : « il faut qu'on tag les OPE RH / projet / reversement, avec une icône à côté de leur nom, et un outil qui m'aide à
 * remplir la colonne ; juste me rajouter 2 colonnes date début / fin ». 4e entrée du sous-header du Dashboard (Dashboard | Import UB Invest | Contrôle de gestion | OPE).
 *
 * Trois temps (guide d'interface, docs/ui-guidelines.md) : la barre dit OÙ est le travail (À typer, RH, Projet, Reversement, Toutes, Lignes vides, Financeur) ; le tableau dit LEQUEL (une ligne =
 * une OPE) ; la dernière colonne dit QUOI FAIRE (« Valider » le type deviné, un clic sur le type voulu, la poubelle). Les cas sûrs sont cochés d'avance, « Valider N cochées » (barre du bas) les
 * écrit d'un coup, tout s'annule (bouton « Annuler » de la bulle, ou Ctrl+Z). Rien n'est écrit sans validation.
 *
 * Écriture : la colonne `Lignes_OPE.Type_ligne_OPE` (CoreOpes.lineTypeColumn, créée par le widget au premier besoin), une seule écriture groupée par validation. Règles de déduction et
 * dates : js/pages/ope-types-logic.js. Filtres, recherche et tri retenus par utilisateur (Preferences_Widget : Ope_filtre, Ope_recherche, Ope_programme_tri, Ope_programmes_masques).
 *
 * Maquette validée par Antoine (07/12/2026 13:04, « prends de la largeur, et du scroll [horizontal] si besoin ») :
 *  - Programme : colonne triable (clic sur l'en-tête) et filtrable (entonnoir), le ou les programmes des projets qui portent la ligne ;
 *  - Financeur : le filtre du sous-header (InnovationS / Idex / Les deux, `DashboardPage.bailleurMode()`, js/core/subnav.js ; 08/12 : plus de bascule dans la barre de la page) ;
 *  - « Reversé à » : sous « Pourquoi », les établissements d'une ligne de reversement, lus UNIQUEMENT par `OpeReversement.targetsOf`, qui ne lit que la LIGNE OPE (jamais les partenaires de la convention du projet, ceux de toutes ses OPE ; une Structure ouvre sa fiche, un établissement n'en a pas) ; une ligne sans partenaire montre « Partenaire non affecté » + le bouton qui ouvre l'affectation (fiche du projet, onglet Convention) ;
 *  - « % consommé » : règle du Dashboard (`DashboardLogic.pctText`, jamais 0 % ni 100 % arrondis, orange quand le consommé dépasse l'attribué), un clic montre un tableau CP / AE / disponible PAR ANNÉE depuis l'ouverture de la ligne (OpeTypesLogic.yearsOf : import BO pour le consommé daté, import UB Invest pour l'attribué et les cumuls) ;
 *  - suppression d'une ligne OPE (vraie suppression, tout passe par `DeletionHistory` : historique commun, « Annuler » / Ctrl+Z la remet avec ses références) : poubelle sur chaque ligne,
 *    confirmation en bouton rouge qui dit d'où la ligne est retirée, refus expliqué quand la ligne porte des montants, des dépenses ou figure dans l'import ; filtre « Lignes vides » pour
 *    retrouver et supprimer d'un coup les lignes que la fenêtre de création de projet crée par défaut ;
 *  - le tableau défile de côté plutôt que d'écraser ses colonnes.
 */
(function (global) {
  'use strict';

  const VIEW_ID = 'view-ope';
  const ROOT_ID = 'ope-root';
  const COLUMN = 'Type_ligne_OPE';
  const PREFS_TABLE = 'Preferences_Widget';
  const EMAIL_TRIGGER_COLUMN = { id: 'Email_utilisateur', type: 'Text', isFormula: false, formula: 'user.Email', recalcWhen: 0 };
  const PREFS_COLUMNS = [{ id: 'Ope_filtre', type: 'Text' }, { id: 'Ope_recherche', type: 'Text' }, { id: 'Ope_programme_tri', type: 'Text' }, { id: 'Ope_programmes_masques', type: 'Text' }];
  const FILTERS = ['todo', 'RH', 'Projet', 'Reversement', 'all'];
  const FILTER_LABELS = { todo: 'À typer', RH: 'RH', Projet: 'Projet', Reversement: 'Reversement', all: 'Toutes' };
    const HELP = [['Reversement', '« Reversé à » rempli, ou convention cochée'], ['RH', 'Ingénierie, ou 3 projets et plus. Dépenses ou libellé de personnel : à confirmer'], ['Projet', 'Un seul projet, sans indice de personnel'], ['À choisir', '2 projets, ou des signaux qui se contredisent'], ['Reversé à', 'Les établissements de la ligne ; un clic sur une structure ouvre sa fiche']];
  const NO_PROGRAMME = 'Sans programme';
  const PATH = { bin: 'M3 6h18 M8 6V4h8v2 M6 6l1 14h10l1-14', trash: 'M3 6h18 M8 6V4h8v2 M6 6l1 14h10l1-14 M10 11v6 M14 11v6', funnel: 'M3 5h18l-7 8v6l-4 2v-8z', up: 'M6 15l6-6 6 6', down: 'M6 9l6 6 6-6' };

  const $ = id => document.getElementById(id);
  const esc = value => CoreUtils.escapeHtml(value);
  const text = value => (value == null ? '' : String(value).trim());
  const fold = value => text(value).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const table = name => (global.CoreState && CoreState.getTable(name)) || [];
  const frDate = iso => String(iso || '').split('-').reverse().join('/');
  const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
  const eur = value => (global.DashboardLogic ? DashboardLogic.eur(value) : `${Math.round(Number(value) || 0)} €`);
  const icon = (path, size, style) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${style ? ` style="${style}"` : ''}><path d="${path}"></path></svg>`;
  const freshState = () => ({
    status: 'idle', error: '', model: null, exportDates: null, exportKeys: null, exportFinanceurs: null, exportRaw: null, depenses: [], grands: [], filter: '', search: '',
    progSort: '', progOff: [], // tri du Programme ('', 'asc', 'desc') et programmes masqués par l'entonnoir ('' = lignes sans programme)
    emptyMode: false, // le filtre « Lignes vides » (les lignes sans N° OPE ni usage), à part des types
    sel: new Map(), // cases cochées ou décochées à la main : id → booléen (sans entrée : coché quand le type deviné est sûr)
    delSel: new Set(), // lignes vides cochées pour la suppression
    open: 0, amt: 0, ask: null, // ligne dont les projets / les montants / la suppression sont dépliés
    help: false, progPop: false, popAt: null, toast: '', canUndo: false, retry: null, hist: [], busy: false
  });
  let state = freshState();
  let toastTimer = null;
  let targetsCache = new Map();

  // --- Modèle ------------------------------------------------------------------------------------------------------
  // Montants négatifs (filtre macro des pages Finance, 08/12/2026) : les lignes OPE, les dépenses et l'export se lisent par NegativeAmounts, jamais en brut.
  const negatives = (source, rows) => (global.NegativeAmounts ? global.NegativeAmounts.apply(source, rows) : rows);
  function recompute() {
    const L = global.OpeTypesLogic;
    state.model = L.compute({
      lignes: negatives('lignes', table('Lignes_OPE')), projets: table('Projets'), structures: table('Structures'), depenses: negatives('depenses', state.depenses), exportDates: state.exportDates,
      programmes: table('Programmes'), grandsProgrammes: state.grands, exportKeys: state.exportKeys, exportFinanceurs: state.exportFinanceurs
    });
    targetsCache = new Map();
    if (!state.filter) state.filter = state.model.counts.todo ? 'todo' : 'all';
  }
  const rowOf = id => (state.model ? state.model.rows.find(row => row.id === Number(id)) : null) || null;
  // Les volets d'une ligne : la liste de ses projets (« N projets ») est le volet de l'OPE ; le tableau par année (clic sur le %) et la confirmation de suppression s'ouvrent SOUS elle.
  // Règle d'Antoine (08/12/2026 : « quand on replie le volet de l'OPE, le volet du pourcentage ne se replie pas ») : un sous-volet ne survit jamais à la fermeture de son parent.
  // Un seul volet de projets est ouvert à la fois : en ouvrir un autre ferme le précédent, donc aussi ses sous-volets. Une ligne que les filtres cachent perd ses volets (pruneVolets).
  function collapseSubs(id) {
    if (state.amt === id) state.amt = 0;
    if (state.ask && state.ask.id === id) state.ask = null;
  }
  function setOpen(id) {
    const before = state.open;
    state.open = before === id ? 0 : id;
    if (before && before !== state.open) collapseSubs(before);
  }
  function pruneVolets(rows) {
    const shown = new Set(rows.map(row => row.id));
    if (state.open && !shown.has(state.open)) state.open = 0;
    if (state.amt && !shown.has(state.amt)) state.amt = 0;
    if (state.ask && !shown.has(state.ask.id) && !state.busy) state.ask = null;
  }
  const proposed = row => (!row.type && row.guess ? row.guess : '');
  const isChecked = row => (state.emptyMode ? state.delSel.has(row.id) : !!proposed(row) && (state.sel.has(row.id) ? state.sel.get(row.id) : row.sure));
  // Le financeur choisi est celui du sous-header (js/core/subnav.js ; le même que le Dashboard, retenu avec lui) ; une ligne sans bailleur noté est InnovationS (règle du Dashboard).
  const finMode = () => (global.DashboardPage && DashboardPage.bailleurMode ? DashboardPage.bailleurMode() : 'inn');
  const finOk = row => global.DashboardLogic.financeurScope(finMode()).keeps(row.financeur); // la règle du filtre vit à un seul endroit (DashboardLogic.financeurScope)
  const liveRows = () => (state.model ? state.model.rows.filter(finOk) : []);
  const programmesOf = row => (row.programmes.length ? row.programmes : ['']);
  const progOk = row => !state.progOff.length || programmesOf(row).some(name => !state.progOff.includes(name));
  // Les établissements du reversement : une seule source, OpeReversement.targetsOf (jamais les colonnes des projets lues ici). Mémorisé jusqu'au prochain recalcul.
  function targetsFor(row) {
    if (!global.OpeReversement) return [];
    if (!targetsCache.has(row.id)) {
      let found = [];
      try { found = OpeReversement.targetsOf(row.id) || []; } catch (err) { found = []; }
      targetsCache.set(row.id, found);
    }
    return targetsCache.get(row.id);
  }
  const showsTargets = row => row.type === 'Reversement' || (!row.type && row.guess === 'Reversement');
  const matches = (row, q) => !q || fold([row.code, row.where].concat(row.projects.map(p => p.name), row.programmes, showsTargets(row) ? targetsFor(row).map(item => item.name) : []).join(' ')).includes(q);
  const visibleRows = () => {
    if (!state.model) return [];
    const q = fold(state.search);
    let rows = liveRows().filter(row => progOk(row) && matches(row, q) && (state.emptyMode ? row.empty : (state.filter === 'all' ? true : state.filter === 'todo' ? !row.type : row.type === state.filter)));
    if (state.progSort) {
      const key = row => row.programmes.map(fold).join(', '), sign = state.progSort === 'desc' ? -1 : 1;
      rows = rows.slice().sort((a, b) => {
        const ka = key(a), kb = key(b);
        if (!ka !== !kb) return ka ? -1 : 1; // les lignes sans programme à la fin, quel que soit le sens
        return (ka === kb ? 0 : ka.localeCompare(kb, 'fr') * sign) || (a.type ? 1 : 0) - (b.type ? 1 : 0) || a.id - b.id;
      });
    }
    return rows;
  };
  const programmeNames = () => {
    const names = new Set();
    (state.model ? state.model.rows : []).forEach(row => programmesOf(row).forEach(name => names.add(name)));
    return Array.from(names).sort((a, b) => (!a ? 1 : !b ? -1 : a.localeCompare(b, 'fr')));
  };
  // La date d'une colonne : la date, puis (en dessous, en gris) d'où elle vient quand ce n'est pas la règle.
  function startCell(row) {
    const { iso, from } = row.start;
    const opening = `Ouverture de l'OPE dans UB Invest : ${frDate(row.created)}`;
    const created = row.created && row.created !== iso ? `<small title="${esc(opening)}"><span>Ouverture OPE</span> <span>${esc(frDate(row.created).slice(0, 6) + frDate(row.created).slice(8))}</span></small>` : '';
    if (!iso) return row.created ? `<span class="opg-dim" title="${esc(opening)}">${esc(frDate(row.created))}</span><small><span>Ouverture OPE</span></small>` : '<span class="opg-dim">—</span>';
    const main = `<span title="${esc(from === 'instance' ? 'Date de l\'instance qui a validé le projet' : 'Début saisi du projet (aucune date d\'instance)')}">${esc(frDate(iso))}</span>`;
    return main + (from === 'projet' ? '<small>début projet</small>' : created);
  }
  function endCell(row) {
    const { iso, from } = row.end;
    if (!iso) return '<span class="opg-dim">—</span>';
    return from === 'grist'
      ? `<span title="Fin de l'OPE, écrite sur la ligne OPE par l'import UB Invest">${esc(frDate(iso))}</span>`
      : `<span class="opg-dim" title="Fin de l'OPE lue dans le dernier export UB Invest, pas encore écrite sur la ligne OPE">${esc(frDate(iso))}</span><small>UB Invest</small>`;
  }
  // Pourquoi une ligne ne se supprime pas d'ici : ses montants, ses dépenses, sa présence dans l'import (un fait par morceau, séparés par « · »).
  function usesText(row) {
    return row.uses.map(use => {
      if (use.kind === 'attribue') return `${eur(use.amount)} attribués`;
      if (use.kind === 'consomme') return use.cp > 0 ? `${eur(use.cp)} consommés (CP)` : `${eur(use.ae)} consommés (AE)`;
      if (use.kind === 'depenses') return plural(use.count, 'dépense détaillée', 'dépenses détaillées');
      return 'dans l\'import UB Invest';
    }).join(' · ');
  }

  // --- Dessin ------------------------------------------------------------------------------------------------------
  const SEG_ICON = type => (global.OpeType ? global.OpeType.icon(type) : '');
  const TYPE_PATH = type => ((global.OpeType && OpeType.META[type]) || {}).path || '';
  function tabsHtml(items, attr, on, label, title) {
    return `<div class="opg-tabs${attr === 'data-opg-fin' ? ' opg-fin' : ''}" role="group" aria-label="${esc(label)}"${title ? ` title="${esc(title)}"` : ''}>${items.map(([key, name, count, warn]) => {
      const pressed = on === key;
      return `<button type="button" class="opg-tab${pressed ? ' is-on' : ''}${warn ? ' is-warn' : ''}" ${attr}="${esc(key)}" aria-pressed="${pressed}">${esc(name)}${count == null ? '' : ` <b>${count}</b>`}</button>`;
    }).join('')}</div>`;
  }
  function bandHtml() {
    const live = liveRows(), counts = global.OpeTypesLogic.countsOf(live), emptyCount = live.filter(row => row.empty).length;
    const types = tabsHtml(FILTERS.map(key => [key, FILTER_LABELS[key], counts[key], key === 'todo' && counts.todo > 0]), 'data-opg-filter', state.emptyMode ? '' : state.filter, 'Type');
    const empty = emptyCount || state.emptyMode
      ? `<button type="button" class="opg-chip${state.emptyMode ? ' is-on' : ''}" data-opg-empty aria-pressed="${state.emptyMode}" title="Les lignes sans N° OPE ni montant, comme celles que crée la fenêtre de création de projet">${icon(PATH.bin, 14)}Lignes vides <b>${emptyCount}</b></button>` : '';
    return `<div class="project-filters opg-band" role="search" aria-label="Filtres des OPE"><label class="filter-search"><span class="visually-hidden">Recherche</span><input id="opg-search" type="search" placeholder="N° OPE, projet…" autocomplete="off" value="${esc(state.search)}"></label>${types}${empty}</div>`;
  }
  // Une barre du bas (comme « Écrire » dans l'import) : « Valider N cochées » pour les types, « Supprimer N lignes vides » dans le filtre des lignes vides ; rien tant qu'il n'y a rien à faire.
  function barHtml() {
    if (state.emptyMode) {
      const n = deletionIds().length;
      return `<div class="opg-bar" role="region" aria-label="Actions sur les lignes cochées"><span class="opg-bt">${n ? 'Supprime ces lignes OPE et les retire des projets qui les portent ; « Annuler » les remet.' : 'Cochez les lignes vides à supprimer, ou utilisez la poubelle d\'une ligne.'}</span>${n ? `<button type="button" class="opg-btn is-danger" data-opg-bulkdel>Supprimer ${plural(n, 'ligne vide', 'lignes vides')}</button>` : ''}</div>`;
    }
    const n = proposalIds().length;
    // « Valider N cochées » ne touche que ce qui est à l'écran : une ligne cochée mais cachée par le filtre ou la recherche n'est jamais écrite à l'insu de l'utilisateur.
    return n ? `<div class="opg-bar" role="region" aria-label="Actions sur les lignes cochées"><span class="opg-bt">Écrit seulement le type : rien n'est modifié dans l'import ni dans les projets.</span><button type="button" class="opg-bulk" data-opg-bulk>Valider ${plural(n, 'cochée', 'cochées')}</button></div>` : '';
  }
  function proposalIds() {
    return state.emptyMode ? [] : visibleRows().filter(row => isChecked(row)).map(row => row.id);
  }
  const deletionIds = () => (state.emptyMode ? visibleRows().filter(row => row.empty && state.delSel.has(row.id)).map(row => row.id) : []);
  // Les trois types : des pictogrammes seuls (le nom au survol et pour les lecteurs d'écran), le type est aussi devant le N° OPE.
  function segHtml(row) {
    const want = proposed(row);
    return `<span class="opg-seg" role="group" aria-label="Type de ${esc(row.code || 'la ligne')}">${['RH', 'Projet', 'Reversement'].map(type => {
      const on = row.type === type, prop = want === type;
      // Un clic sur le type posé le retire (Antoine, 10/12/2026) : la ligne revient dans « À typer ». Le nom du bouton le dit.
      const label = on ? `${type} : un clic retire le type` : (prop ? `${type} (deviné : « Valider » l'écrit)` : type);
      return `<button type="button" class="opg-sg${on ? ' is-on' : (prop ? ' is-prop' : '')}" data-opg-type="${row.id}|${type}" aria-pressed="${on}" aria-label="${esc(label)}" title="${esc(label)}">${icon(TYPE_PATH(type), 14)}</button>`;
    }).join('')}</span>`;
  }
  // % consommé : règle du Dashboard (jamais 0 % ni 100 % arrondis, orange quand le consommé dépasse l'attribué), une fine barre ; un clic montre les montants.
  function pctCell(row) {
    const D = global.DashboardLogic;
    if (!(row.att > 0)) {
      if (!(row.cp > 0)) return '<span class="opg-pc is-none" title="Aucun montant attribué"><span>—</span></span>';
      return `<button type="button" class="opg-pc is-over" data-opg-amt="${row.id}" aria-expanded="${state.amt === row.id}" title="Du consommé sans montant attribué : voir les montants"><span>—</span></button>`;
    }
    const over = D.exceeds(row.cp, row.att), width = Math.min(100, Math.max(row.cp > 0 ? 3 : 0, Math.round((row.cp / row.att) * 100)));
    return `<button type="button" class="opg-pc${over ? ' is-over' : ''}" data-opg-amt="${row.id}" aria-expanded="${state.amt === row.id}" title="Voir les montants"><span>${esc(D.pctText(row.cp, row.att))}</span><span class="opg-tk"><i style="width:${width}%"></i></span></button>`;
  }
  // Montants par année (demande d'Antoine, 08/12) : une ligne par année depuis l'ouverture de la ligne, puis « Non réparti » (ce qu'aucune année n'explique) et le total d'UB Invest.
  // Une cellule sans donnée est un « — » dont la bulle dit pourquoi (OpeTypesLogic.yearsOf : jamais de valeur inventée).
  function yearCell(cell, over) {
    if (cell.value == null) return `<td><span class="opg-yd" tabindex="0" title="${esc(cell.why)}" aria-label="${esc(`Pas de valeur : ${cell.why}`)}">—</span></td>`;
    const cls = over ? ' class="opg-yo"' : (cell.value === 0 ? ' class="opg-y0"' : '');
    return `<td><span${cls}>${esc(cell.value < 0 ? `−${eur(-cell.value)}` : eur(cell.value))}</span></td>`;
  }
  function amountsPanel(row) {
    const D = global.DashboardLogic, over = D.exceeds(row.cp, row.att);
    const ligne = negatives('lignes', table('Lignes_OPE')).find(item => Number(item.id) === row.id) || {}; // le tableau par année lit les montants comme la liste (négatifs selon le réglage)
    const data = global.OpeTypesLogic.yearsOf({ ligne, created: row.created, depenses: negatives('depenses', state.depenses) });
    const line = item => `<tr><td>${esc(String(item.year))}</td>${yearCell(item.att)}${yearCell(item.cp)}${yearCell(item.ae)}${yearCell(item.dispo, item.dispo.over)}</tr>`;
    const rest = data.rest ? `<tr><td><span class="opg-yl" title="${esc(data.rest.why)}">Non réparti</span></td>${yearCell(data.rest.att)}${yearCell(data.rest.cp)}${yearCell(data.rest.ae)}${yearCell(data.rest.dispo)}</tr>` : '';
    const total = data.total;
    const flag = over ? `<span class="opg-pill" title="${esc(`Le consommé dépasse l'attribué de ${eur(total.overBy)}`)}">Dépasse l'attribué</span>` : '';
    const totalRow = `<tr class="is-total"><td>Total ${flag}</td>${yearCell({ value: total.att })}${yearCell({ value: total.cp }, over)}${yearCell({ value: total.ae })}${yearCell({ value: total.dispo })}</tr>`;
    return `<div class="opg-pn opg-pna${over ? ' is-warn' : ' is-grey'}" role="region" aria-label="Montants de ${esc(row.code || 'la ligne')} par année">`
      + `<table class="opg-yt"><thead><tr><th scope="col">Année</th><th scope="col">Attribué</th><th scope="col">CP</th><th scope="col">AE</th><th scope="col">Dispo (AE)</th></tr></thead><tbody>${data.rows.map(line).join('')}${rest}${totalRow}</tbody></table>`
      + `<div class="opg-pnf">${data.note ? `<span class="opg-pnt">${esc(data.note.text)}</span>` : ''}<span class="opg-pnb">${data.note ? '<button type="button" class="opg-btn" data-opg-bo>Ouvrir l\'import BO</button>' : ''}<button type="button" class="opg-btn" data-opg-amt-close>Fermer</button></span></div></div>`;
  }
  // Un nom d'établissement : une structure s'ouvre, un établissement n'a pas de fiche (le nom seul).
  function targetHtml(item) {
    const hint = `${item.name}${item.percent != null && global.OpeReversement ? ` · ${OpeReversement.formatPercent(item.percent)} du montant de l'OPE` : ''}`;
    return item.table === 'Structures'
      ? `<button type="button" class="opg-lk opg-sm" data-opg-structure="${item.id}" title="${esc(`Ouvrir la fiche de ${item.name}`)}">${esc(item.name)}</button>`
      : `<span class="opg-tg" title="${esc(hint)}">${esc(item.name)}</span>`;
  }
  // Une OPE de reversement dont la LIGNE n'a pas de partenaire inscrit : jamais ceux du projet (ils sont ceux de toutes ses OPE). État orange + le bouton qui règle (zéro impasse) : la fiche du
  // projet qui porte la ligne, onglet Convention quand elle a une convention (c'est là qu'on dit quel partenaire reçoit quelle OPE), sinon l'onglet Budget pour la cocher. Sans projet : rien à affecter.
  function unassignedHtml(row) {
    if (!row.projects.length) return '<span class="opg-dim" title="Aucun projet ne porte cette ligne : il n\'y a pas de partenaire à lui affecter">—</span>';
    return `<button type="button" class="opg-un" data-opg-assign="${row.id}" title="Aucun partenaire n'est inscrit sur cette ligne OPE : ouvrir la fiche du projet pour l'affecter (onglet Convention)">Partenaire non affecté</button>`;
  }
  // Le projet (et l'onglet) où affecter le partenaire de la ligne : le premier porteur qui a une convention, à défaut le premier porteur (onglet Budget, où la convention se coche).
  function assignTarget(id) {
    const row = rowOf(id), projets = table('Projets');
    const carriers = (row ? row.projects : []).map(item => projets.find(project => Number(project.id) === Number(item.id))).filter(Boolean);
    const withConvention = carriers.find(project => global.OpeReversement && OpeReversement.isOn(project));
    const project = withConvention || carriers[0];
    return project ? { project, tab: withConvention ? 'conventions' : 'budget' } : null;
  }
  function whyCell(row) {
    const parts = [];
    if (row.why) parts.push(`<span class="opg-why">${row.unsure ? '<i class="opg-dot" aria-hidden="true"></i>' : ''}${esc(row.why)}</span>`);
    if (showsTargets(row)) {
      const found = targetsFor(row);
      parts.push(found.length ? `<span class="opg-rv">${found.map(targetHtml).join('')}</span>` : unassignedHtml(row));
    }
    return `<span class="opg-wy">${parts.join('')}</span>`;
  }
  // D'où la ligne est retirée : les projets qui la portent (rang de l'OPE dans le projet), les autres tables en un mot.
  function refsText(references) {
    const projets = new Map(table('Projets').map(row => [Number(row.id), CoreUtils.projectName(row) || `#${row.id}`]));
    return references.map(ref => {
      if (ref.table !== 'Projets') return `${ref.table} (ligne #${ref.row})`;
      const rank = /_(\d+)$/.exec(ref.column);
      return `${projets.get(Number(ref.row)) || `projet #${ref.row}`} : OPE ${rank ? rank[1] : 1}`;
    });
  }
  // Le panneau sous la ligne qui se supprime. Jamais d'impasse (règle d'Antoine, 08/12) : la corbeille SUPPRIME, même une ligne qui porte des montants (la confirmation les rappelle, en rouge),
  // et chaque panneau a son bouton qui règle la situation : « Supprimer la ligne », « Retirer du projet » quand un projet la porte, « Réessayer » si Grist n'a pas pu lire les références.
  function askPanel(row) {
    const ask = state.ask;
    if (!ask || ask.id !== row.id) return '';
    const label = esc(row.code || 'N° à venir');
    if (ask.refused) {
      return `<div class="opg-pn is-warn" role="alert"><ul><li><span>Ligne</span><span><b>${label}</b> ne peut pas être supprimée pour l'instant</span></li><li><span>Pourquoi</span><span>${esc(ask.refused)}</span></li><li><span>À faire</span><span>Donnez-vous accès à cette table dans Grist, puis cliquez sur « Réessayer ».</span></li></ul><span class="opg-pb"><button type="button" class="opg-btn" data-opg-del-retry>Réessayer</button><button type="button" class="opg-btn" data-opg-del-no>Fermer</button></span></div>`;
    }
    if (!ask.plan) return `<div class="opg-pn is-grey" role="status"><ul><li><span>Ligne</span><span><b>${label}</b> · lecture des projets qui la portent…</span></li></ul></div>`;
    const references = JSON.parse(ask.plan.entry.References || '[]');
    const refs = refsText(references), carried = row.uses.length ? usesText(row) : '';
    const detachable = references.some(ref => ref.table === 'Projets');
    const what = row.empty ? ' · ligne vide, sans N° OPE ni montant' : (carried ? '' : ' · aucun montant, aucune dépense, absente de l\'import');
    const detach = detachable ? `<button type="button" class="opg-btn" data-opg-detach title="Garde la ligne OPE et la retire seulement de la fiche du projet">${references.some(ref => ref.table === 'Projets' && Number(ref.row) !== Number(references[0].row)) ? 'Retirer des projets' : 'Retirer du projet'}</button>` : '';
    return `<div class="opg-pn is-danger" role="alertdialog" aria-label="Supprimer ${label}"><ul><li><span>Ligne</span><span><b>${label}</b>${esc(what)}</span></li>${carried ? `<li><span>Elle porte</span><span>${esc(carried)}</span></li>` : ''}<li><span>Retirée de</span><span>${esc(refs.length ? refs.join(', ') : 'aucun projet')}</span></li><li><span>Ensuite</span><span>Gardée dans l'historique des suppressions : « Annuler » (Ctrl+Z) la remet, avec ses références${carried ? ' et ses montants' : ''}.</span></li></ul><span class="opg-pb"><button type="button" class="opg-btn is-danger" data-opg-del-ok>Supprimer la ligne</button>${detach}<button type="button" class="opg-btn" data-opg-del-no>Garder</button></span></div>`;
  }
  function rowHtml(row) {
    const want = proposed(row), open = state.open === row.id, n = row.projects.length;
    const typeIcon = row.type ? SEG_ICON(row.type) : '<span class="ope-ty opg-unt" role="img" aria-label="OPE sans type" title="Type à choisir"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18 M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3 M12 17h.01"></path></svg></span>';
    const code = `<span class="opg-code">${typeIcon}<button type="button" class="opg-lk" data-opg-ope-open="${row.id}" title="${esc(`Ouvrir la ligne OPE${row.where ? ` · installée chez ${row.where}` : ''}`)}">${esc(row.code || 'N° à venir')}</button></span>`;
    let projects;
    // Un projet n'apparaît JAMAIS deux fois sur une ligne : le seul projet porte son nom ; plusieurs projets (une prolongation ou une réattribution compte) disent leur nombre, la liste dépliée
    // nomme chacun une fois, cliquable, avec son type.
    const label = plural(n, 'projet', 'projets');
    if (!n) projects = '<span class="opg-dim">Aucun projet</span>';
    else if (n === 1) projects = `<button type="button" class="opg-lk opg-nm" data-opg-project="${row.projects[0].id}" title="${esc(row.projects[0].name)}">${esc(row.projects[0].name)}</button>`;
    else projects = `<button type="button" class="opg-lk" data-opg-toggle="${row.id}" aria-expanded="${open}">${esc(label)}${icon(PATH.down, 14, open ? 'transform:rotate(180deg)' : '')}</button>`;
    const programme = `<span class="opg-pg">${row.programmes.length ? row.programmes.map(name => `<span class="opg-nm" title="${esc(name)}">${esc(name)}</span>`).join('') : '<span class="opg-dim">—</span>'}</span>`;
    const detail = open && n > 1 ? `<div class="opg-det">${row.projects.map(p => `<div><button type="button" class="opg-lk" data-opg-project="${p.id}">${esc(p.name)}</button><span class="opg-dim">${esc(p.kind || 'Projet')}</span></div>`).join('')}</div>` : '';
    const check = `<input type="checkbox" data-opg-check="${row.id}"${isChecked(row) ? ' checked' : ''}${state.emptyMode || want ? '' : ' disabled'} aria-label="Cocher ${esc(row.code || 'la ligne')}">`;
    const trash = `<button type="button" class="opg-tr${row.empty ? ' is-show' : ''}" data-opg-del="${row.id}" aria-label="Supprimer ${esc(row.code || 'la ligne')}" title="Supprimer cette ligne OPE">${icon(PATH.trash, 14)}</button>`;
    const act = `<span class="opg-act">${want ? `<button type="button" class="opg-ok" data-opg-ok="${row.id}">Valider</button>` : ''}${trash}</span>`;
    return `<div class="opg-rw" data-opg-row="${row.id}"><div class="opg-rg">${check}${code}<span class="opg-pj">${projects}</span>${programme}`
      + `<span class="opg-dt">${startCell(row)}</span><span class="opg-dt">${endCell(row)}</span>${pctCell(row)}${segHtml(row)}${whyCell(row)}${act}</div>${detail}`
      + `${state.amt === row.id && (row.att > 0 || row.cp > 0) ? amountsPanel(row) : ''}${askPanel(row)}</div>`;
  }
  function tableHtml() {
    const rows = visibleRows();
    pruneVolets(rows);
    const checkable = state.emptyMode ? rows : rows.filter(row => proposed(row) && row.sure);
    const all = checkable.length > 0 && checkable.every(row => isChecked(row));
    const sorted = state.progSort;
    const head = `<div class="opg-rg opg-hd"><input type="checkbox" data-opg-head${all ? ' checked' : ''}${checkable.length ? '' : ' disabled'} aria-label="${state.emptyMode ? 'Cocher les lignes vides' : 'Cocher les types sûrs'}"><span>N° OPE</span><span>Projets</span>`
      + `<span class="opg-hc"><button type="button" class="opg-hb" data-opg-sort aria-label="Trier par programme" title="Trier par programme">Programme${icon(PATH.up, 10, `opacity:${sorted ? 1 : .35}${sorted === 'desc' ? ';transform:rotate(180deg)' : ''}`)}</button>`
      + `<button type="button" class="opg-hb${state.progOff.length ? ' is-on' : ''}" data-opg-prog-pop aria-label="Filtrer par programme" aria-expanded="${state.progPop}" title="Filtrer par programme">${icon(PATH.funnel, 12)}</button></span>`
      + `<span>Début<br>(instance)</span><span>Fin<br>OPE</span><span>%<br>consommé</span><span>Type</span>`
      + `<span class="opg-hc opg-helpwrap"><span>Pourquoi /<br>Reversé à</span><button type="button" class="opg-q" data-opg-help aria-label="Comment les types sont devinés" aria-expanded="${state.help}">?</button></span><span></span></div>`;
    const body = rows.length ? rows.map(rowHtml).join('') : `<div class="opg-empty">${state.model && state.model.rows.length ? 'Aucune OPE ne correspond à ces filtres.' : 'Aucune ligne OPE dans ce document.'}</div>`;
    return `<div class="opg-card">${head}${body}</div>`;
  }
  // Les deux petites fenêtres de l'en-tête (aide, filtre des programmes) sont posées par rapport à l'écran : la carte du tableau défile de côté et les couperait.
  function popHtml() {
    const at = state.popAt || { top: 120, left: 24, right: 24 };
    if (state.help) return `<div class="opg-pop" role="note" style="top:${at.top}px;right:${at.right}px">${HELP.map(([k, v]) => `<div><b>${esc(k)}</b>${esc(v)}</div>`).join('')}</div>`;
    if (!state.progPop) return '';
    const names = programmeNames();
    return `<div class="opg-pgpop" role="group" aria-label="Programmes" style="top:${at.top}px;left:${at.left}px">${names.map(name => `<label><input type="checkbox" data-opg-prog="${esc(name)}"${state.progOff.includes(name) ? '' : ' checked'}>${esc(name || NO_PROGRAMME)}</label>`).join('')}${state.progOff.length ? '<button type="button" class="opg-lk" data-opg-prog-all>Tout afficher</button>' : ''}</div>`;
  }
  function toastHtml() {
    return state.toast ? `<div class="opg-toast${barHtml() ? ' has-bar' : ''}" role="status"><span>${esc(state.toast)}</span>${state.canUndo ? '<button type="button" data-opg-undo>Annuler</button>' : ''}${state.retry ? '<button type="button" data-opg-retry>Réessayer</button>' : ''}</div>` : '';
  }
  // La frappe dans la recherche ne redessine que le tableau et la barre du bas : le champ garde son focus et son curseur.
  function renderTable() {
    const card = document.querySelector(`#${ROOT_ID} .opg-card`);
    if (!card) { render(); return; }
    card.outerHTML = tableHtml();
    syncBar();
  }
  function syncBar() {
    const bar = document.querySelector(`#${ROOT_ID} .opg-bar`), html = barHtml();
    if (bar && html) bar.outerHTML = html;
    else if (bar) bar.remove();
    else if (html) document.querySelector(`#${ROOT_ID} .opg-card`).insertAdjacentHTML('afterend', html);
  }
  function render() {
    const root = $(ROOT_ID);
    if (!root) return;
    if (state.status === 'loading' && !state.model) { root.innerHTML = '<p class="opg-state" role="status">Lecture des lignes OPE…</p>'; return; }
    if (state.status === 'error') { root.innerHTML = `<div class="opg-state" role="alert"><p>Lecture impossible : ${esc(state.error)}</p><button type="button" class="opg-btn" data-opg-reload>Réessayer</button></div>`; return; }
    root.innerHTML = bandHtml() + tableHtml() + barHtml() + popHtml() + toastHtml();
  }

  // --- Écriture ----------------------------------------------------------------------------------------------------
  function api() {
    if (!global.CoreGrist || !CoreGrist.gristInstance) throw new Error('Grist n\'est pas prêt.');
    return CoreGrist.gristInstance;
  }
  // items : [{ id, to }] ; une seule écriture groupée. La colonne est créée au premier besoin (comme dans la fiche de la ligne OPE).
  async function write(items) {
    await CoreGrist.ensureColumns('Lignes_OPE', [CoreOpes.lineTypeColumn()]);
    // { undo: false } : la validation a sa propre annulation (bulle « Annuler », Ctrl+Z sur cette page) ; elle ne passe pas par la pile commune (js/core/undo.js).
    await api().docApi.applyUserActions([['BulkUpdateRecord', 'Lignes_OPE', items.map(item => item.id), { [COLUMN]: items.map(item => item.to) }]], { undo: false });
    const next = new Map(items.map(item => [Number(item.id), item.to]));
    CoreState.setTable('Lignes_OPE', table('Lignes_OPE').map(row => (next.has(Number(row.id)) ? { ...row, [COLUMN]: next.get(Number(row.id)) } : row)));
    recompute();
  }
  // `retry` : une panne ne laisse jamais la personne devant un message seul ; le bouton « Réessayer » refait le geste.
  function say(message, canUndo, retry) {
    state.toast = message; state.canUndo = !!canUndo; state.retry = retry || null;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { state.toast = ''; state.canUndo = false; state.retry = null; render(); }, retry ? 20000 : 7000);
  }
  const failure = (err, what) => (CoreUtils.failureReason ? CoreUtils.failureReason(err, { what }) : '') || (err && err.message) || String(err);
  // changes : [{ id, to }] ; garde de quoi annuler (le type d'avant de chaque ligne).
  async function apply(changes, message) {
    const todo = changes.filter(item => { const row = rowOf(item.id); return row && row.type !== item.to; });
    if (!todo.length || state.busy) return;
    const before = todo.map(item => ({ id: item.id, to: rowOf(item.id).type }));
    state.busy = true;
    try {
      await write(todo);
      // Un type retiré à la main revient décoché : la proposition reste visible (pointillés, « Valider »), mais « Valider N cochées » ne le retape pas d'office.
      todo.forEach(item => { if (item.to) state.sel.delete(item.id); else state.sel.set(item.id, false); });
      state.hist.push({ kind: 'types', before });
      say(message, true);
    } catch (err) {
      say(`Écriture impossible : ${failure(err, 'le type des lignes OPE')}`, false, () => apply(changes, message));
    }
    state.busy = false;
    render();
  }

  // --- Suppression -------------------------------------------------------------------------------------------------
  // Les autres pages relisent les tables de Grist quand on le leur dit (comme après l'enregistrement d'un projet) ; ici la page se met à jour tout de suite, sans attendre cette relecture.
  const notify = () => { try { global.dispatchEvent(new CustomEvent('project-created', { detail: { source: 'ope' } })); } catch (err) { /* aucun écouteur */ } };
  function dropLocally(ids, references) {
    const gone = new Set(ids.map(Number)), byTable = new Map();
    references.forEach(ref => { if (!byTable.has(ref.table)) byTable.set(ref.table, new Map()); byTable.get(ref.table).set(`${ref.row}|${ref.column}`, ref.apres); });
    CoreState.setTable('Lignes_OPE', table('Lignes_OPE').filter(row => !gone.has(Number(row.id))));
    byTable.forEach((changes, name) => {
      CoreState.setTable(name, table(name).map(row => {
        const patch = {};
        changes.forEach((value, key) => { const [id, column] = key.split('|'); if (Number(id) === Number(row.id)) patch[column] = value; });
        return Object.keys(patch).length ? { ...row, ...patch } : row;
      }));
    });
  }
  function restoreLocally(entry, skipped) {
    const lost = new Set((skipped || []).map(item => `${item.table}|${item.row}|${item.column}`));
    CoreState.setTable('Lignes_OPE', table('Lignes_OPE').concat(entry.deleted.map(item => ({ id: item.id, ...item.fields }))));
    const byTable = new Map();
    entry.references.forEach(ref => { if (lost.has(`${ref.table}|${ref.row}|${ref.column}`)) return; if (!byTable.has(ref.table)) byTable.set(ref.table, []); byTable.get(ref.table).push(ref); });
    byTable.forEach((list, name) => CoreState.setTable(name, table(name).map(row => {
      const patch = {};
      list.forEach(ref => { if (Number(ref.row) === Number(row.id)) patch[ref.column] = ref.avant; });
      return Object.keys(patch).length ? { ...row, ...patch } : row;
    })));
  }
  // Prépare la suppression (lecture des références de tout le document) : { ok, reason?, entry, counts }.
  async function planDeletion(ids, label) {
    const prep = await DeletionHistory.prepare(null, { table: 'Lignes_OPE', ids });
    return DeletionHistory.plan(Object.assign({}, prep, { label, motif: 'suppression' }));
  }
  // Le panneau qui s'ouvre sous une ligne se voit en entier, au-dessus de la barre collée en bas de l'écran (`scroll-margin-bottom` du panneau).
  function revealAsk() {
    const panel = document.querySelector(`#${ROOT_ID} .opg-pn`);
    if (panel && typeof panel.scrollIntoView === 'function') panel.scrollIntoView({ block: 'nearest' });
  }
  async function askDelete(id) {
    const row = rowOf(id);
    if (!row) return;
    if (state.ask && state.ask.id === row.id) { state.ask = null; render(); return; }
    state.ask = { id: row.id, plan: null, refused: '' }; state.amt = 0;
    render(); revealAsk();
    try {
      const plan = await planDeletion([row.id], row.code || 'N° à venir');
      if (!state.ask || state.ask.id !== row.id) return;
      if (plan.ok) state.ask.plan = plan; else state.ask.refused = plan.reason || 'suppression refusée';
    } catch (err) {
      if (!state.ask || state.ask.id !== row.id) return;
      state.ask.refused = failure(err, 'la lecture des références');
    }
    render(); revealAsk();
  }
  // ids : les lignes à supprimer ; `plan` : le plan déjà lu (une seule ligne, panneau de confirmation) ou lu ici (lot).
  async function deleteLines(ids, plan) {
    if (state.busy || !ids.length) return;
    const rows = ids.map(rowOf).filter(Boolean);
    state.busy = true;
    try {
      const built = plan || await planDeletion(ids, rows.length === 1 ? (rows[0].code || 'N° à venir') : `${rows.length} lignes OPE vides`);
      if (!built.ok) throw new Error(built.reason);
      const references = JSON.parse(built.entry.References || '[]');
      const done = await DeletionHistory.apply(null, built);
      dropLocally(ids, references);
      ids.forEach(id => { state.sel.delete(id); state.delSel.delete(id); });
      state.hist.push({ kind: 'delete', entryId: done.entryId });
      state.ask = null; state.amt = 0;
      const projects = new Set(references.filter(ref => ref.table === 'Projets').map(ref => ref.row)).size;
      recompute();
      if (state.emptyMode && !liveRows().some(row => row.empty)) state.emptyMode = false; // plus aucune ligne vide : retour aux types
      say(`${rows.length === 1 ? `${rows[0].code || 'N° à venir'} supprimée` : plural(ids.length, 'ligne supprimée', 'lignes supprimées')}${projects ? ` · retirée de ${plural(projects, 'projet', 'projets')}` : ''} (gardée dans l'historique)`, true);
      notify();
    } catch (err) {
      say(`Suppression impossible : ${failure(err, 'la suppression de la ligne OPE')}`, false, () => deleteLines(ids, plan));
    }
    state.busy = false;
    render();
  }
  // « Retirer du projet » : la ligne OPE reste, seules les références des projets sont retirées (un seul envoi, même historique que la suppression, motif « retrait » : « Annuler » les rétablit).
  async function detachLine() {
    const ask = state.ask, row = ask && ask.plan ? rowOf(ask.id) : null;
    if (!row || state.busy) return;
    state.busy = true;
    try {
      const prep = await DeletionHistory.prepare(null, { table: 'Lignes_OPE', ids: [row.id] });
      const built = DeletionHistory.plan(Object.assign({}, prep, { refs: prep.refs.filter(ref => ref.table === 'Projets'), failed: (prep.failed || []).filter(name => name === 'Projets'), label: `${row.code || 'N° à venir'} retirée du projet`, motif: 'retrait', detachOnly: true }));
      if (!built.ok) throw new Error(built.reason);
      const references = JSON.parse(built.entry.References || '[]');
      const done = await DeletionHistory.apply(null, built);
      dropLocally([], references);
      state.hist.push({ kind: 'detach', entryId: done.entryId });
      state.ask = null;
      const projects = new Set(references.map(ref => ref.row)).size;
      recompute();
      say(`${row.code || 'N° à venir'} retirée de ${plural(projects, 'projet', 'projets')} (la ligne est gardée)`, true);
      notify();
    } catch (err) {
      say(`Retrait impossible : ${failure(err, 'le retrait du projet')}`, false, detachLine);
    }
    state.busy = false;
    render();
  }
  async function undo() {
    if (state.busy) return; // une écriture est en cours : l'action à annuler reste dans l'historique
    const last = state.hist.pop();
    if (!last) return;
    state.busy = true;
    try {
      if (last.kind === 'delete' || last.kind === 'detach') {
        const out = await DeletionHistory.undo(null, last.entryId);
        const skipped = out.counts && out.counts.skipped ? out.counts.skipped : [];
        restoreLocally(out.entry, skipped);
        recompute(); notify();
        const back = out.entry.deleted.length ? plural(out.entry.deleted.length, 'ligne remise', 'lignes remises') : 'projet rétabli';
        say(`Annulé : ${back}${skipped.length ? ` · ${plural(skipped.length, 'référence modifiée depuis n\'a pas été touchée', 'références modifiées depuis n\'ont pas été touchées')}` : ''}`, false);
      } else { await write(last.before); say('Annulé', false); }
    } catch (err) { state.hist.push(last); say(`Annulation impossible : ${failure(err, 'l\'annulation')}`, false, undo); }
    state.busy = false;
    render();
  }

  // --- Préférences par utilisateur (Preferences_Widget : Ope_filtre, Ope_recherche, Ope_programme_tri, Ope_programmes_masques) ------------------
  let prefsRowId = null;
  const cachedPrefsRowId = CoreUtils.getCachedPrefsRowId;
  const parseNames = raw => { try { const list = JSON.parse(raw || '[]'); return Array.isArray(list) ? list.filter(item => typeof item === 'string') : []; } catch (err) { return []; } };
  async function loadPreferences() {
    if (!global.CoreGrist || !CoreGrist.gristInstance) return;
    try {
      await CoreGrist.ensureTable(PREFS_TABLE, [EMAIL_TRIGGER_COLUMN, ...PREFS_COLUMNS]);
      await CoreGrist.ensureColumns(PREFS_TABLE, PREFS_COLUMNS);
      const rows = await CoreGrist.getTable(PREFS_TABLE, { shared: true });
      const cachedId = cachedPrefsRowId();
      const row = cachedId != null ? rows.find(item => item.id === cachedId) : null;
      if (!row) {
        // Première utilisation dans ce navigateur : nouvelle ligne, partagée avec les autres pages.
        const result = await CoreGrist.gristInstance.docApi.applyUserActions([['AddRecord', PREFS_TABLE, null, {}]]);
        CoreGrist.invalidateTable(PREFS_TABLE);
        prefsRowId = CoreUtils.extractAddedRecordId(result);
        CoreUtils.setCachedPrefsRowId(prefsRowId);
        return;
      }
      prefsRowId = row.id;
      if (FILTERS.includes(text(row.Ope_filtre))) state.filter = text(row.Ope_filtre);
      state.search = text(row.Ope_recherche);
      state.progSort = ['asc', 'desc'].includes(text(row.Ope_programme_tri)) ? text(row.Ope_programme_tri) : '';
      state.progOff = parseNames(row.Ope_programmes_masques);
    } catch (err) { console.warn('Chargement des préférences OPE a échoué :', err.message); }
  }
  async function savePreferences() {
    saveSoon.cancel();
    if (!prefsRowId || !global.CoreGrist || !CoreGrist.gristInstance) return;
    try { await CoreGrist.gristInstance.docApi.applyUserActions([['UpdateRecord', PREFS_TABLE, prefsRowId, { Ope_filtre: state.filter, Ope_recherche: state.search, Ope_programme_tri: state.progSort, Ope_programmes_masques: JSON.stringify(state.progOff) }]]); }
    catch (err) { console.warn('Enregistrement des préférences OPE a échoué :', err.message); }
  }
  const saveSoon = CoreUtils.debounce(() => savePreferences(), 600);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveSoon.flush(); });

  // --- Données et ouverture ----------------------------------------------------------------------------------------
  // L'export UB Invest : les dates « Début / Fin » (complément : ouverture et fin de l'OPE quand la ligne ne les porte pas encore) et les N° OPE qu'il contient (une ligne qui y figure ne se
  // supprime pas d'ici). Lecture seule, au mieux.
  async function loadExportDates() {
    state.exportDates = null; state.exportKeys = null; state.exportFinanceurs = null; state.exportRaw = null;
    try {
      ['Import_Financements', 'Import_Lots'].forEach(name => CoreGrist.invalidateTable && CoreGrist.invalidateTable(name));
      const rows = (await CoreGrist.getTable('Import_Financements').catch(() => [])) || [];
      if (!rows.length) return;
      const lots = (await CoreGrist.getTable('Import_Lots').catch(() => [])) || [];
      state.exportRaw = DashboardLogic.exportLinesRaw(rows, lots);
      deriveExport();
    } catch (err) { state.exportDates = null; }
  }
  // Ce que la page tire des lignes d'export, lues selon le réglage « Montants négatifs » (relu quand le réglage change).
  function deriveExport() {
    if (!Array.isArray(state.exportRaw)) return;
    const lines = negatives('export', state.exportRaw);
    state.exportKeys = new Set(lines.map(line => DashboardLogic.opeKey(line.N_OPE)).filter(Boolean));
    state.exportDates = DashboardLogic.opeDatesSplit(lines);
    state.exportFinanceurs = DashboardLogic.financeurSplit(lines);
  }
  // Les dépenses détaillées (Depenses_OPE, import BO) : repérer les OPE de personnel (M30) et refuser de supprimer une ligne qui en porte. Lecture seule, au mieux : illisible ou vide = pas d'indice.
  async function loadDepenses() {
    state.depenses = [];
    try { state.depenses = (await CoreGrist.getTable('Depenses_OPE').catch(() => [])) || []; } catch (err) { state.depenses = []; }
  }
  // Le tableau par année lit l'import BO : on le relit à chaque ouverture du tableau (l'import a pu être écrit depuis un autre onglet, ou après l'ouverture de la page). Silencieux : le tableau
  // ne se redessine que si le détail a changé, jamais une panne de lecture (on garde ce qu'on avait).
  const detailSignature = list => `${list.length}:${list.reduce((sum, item) => sum + (Number(item.CP_consomme) || 0) + (Number(item.AE_consomme) || 0), 0)}`;
  async function refreshDepenses() {
    let next = null;
    try { next = await CoreGrist.getTable('Depenses_OPE'); } catch (err) { next = null; }
    if (!Array.isArray(next) || detailSignature(next) === detailSignature(state.depenses)) return;
    const countChanged = next.length !== state.depenses.length;
    state.depenses = next;
    if (countChanged) recompute();
    if (state.amt) render();
  }
  // « Ouvrir l'import BO » : la page d'import, onglet « Import BO » (le seul qui écrit le détail daté de Depenses_OPE).
  async function openBoImport() {
    const page = global.ImportHistoriquePage;
    if (!page || !page.open) return;
    await page.open();
    if (page.state && page.render) { page.state.tab = 'bo'; page.render(); }
  }
  // Les grands programmes (Grands_Programmes) : le nom du bailleur d'une ligne OPE (`Lignes_OPE.Bailleur` est une liste de références) ; comme le Dashboard, illisible = pas de bailleur noté (InnovationS).
  async function loadGrands() {
    state.grands = [];
    try { state.grands = (await CoreGrist.getTable('Grands_Programmes').catch(() => [])) || []; } catch (err) { state.grands = []; }
  }
  async function load() {
    state.status = 'loading'; render();
    try {
      await loadPreferences();
      await loadExportDates();
      await loadDepenses();
      await loadGrands();
      recompute();
      state.status = 'ready';
    } catch (err) { state.status = 'error'; state.error = err.message || String(err); }
    render();
  }
  async function open() {
    wire();
    if (global.SuiviApp && typeof global.SuiviApp.showView === 'function') global.SuiviApp.showView(VIEW_ID);
    else { document.querySelectorAll('.view').forEach(view => view.classList.add('hidden')); $(VIEW_ID)?.classList.remove('hidden'); }
    document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.toggle('active', btn.id === 'btn-dashboard')); // l'OPE fait partie de la famille Dashboard (sous-header)
    await load();
  }
  function resetState() { clearTimeout(toastTimer); state = freshState(); prefsRowId = null; targetsCache = new Map(); }

  // --- Événements --------------------------------------------------------------------------------------------------
  const closePops = () => { const was = state.help || state.progPop; state.help = false; state.progPop = false; return was; };
  function openPop(kind, target) {
    const rect = target.getBoundingClientRect(), width = global.innerWidth || 1100;
    state.popAt = { top: Math.round(rect.bottom + 6), left: Math.max(8, Math.min(Math.round(rect.left), width - 232)), right: Math.max(8, Math.round(width - rect.right)) };
    state.help = kind === 'help'; state.progPop = kind === 'prog';
  }
  function onClick(event) {
    const hit = selector => (event.target.closest ? event.target.closest(selector) : null);
    // Un clic ailleurs referme les petites fenêtres (sauf sur leurs boutons d'ouverture : ils posent la leur par rapport à l'élément cliqué, qu'un redessin préalable détacherait de la page).
    if (!hit('[data-opg-prog-pop], [data-opg-help]') && ((state.help && !hit('.opg-pop')) || (state.progPop && !hit('.opg-pgpop')))) { closePops(); render(); }
    let target;
    if ((target = hit('[data-opg-filter]'))) { state.filter = target.getAttribute('data-opg-filter'); state.emptyMode = false; state.ask = null; saveSoon(); render(); }
    else if (hit('[data-opg-empty]')) { state.emptyMode = !state.emptyMode; state.ask = null; render(); }
    else if (hit('[data-opg-sort]')) { state.progSort = state.progSort === '' ? 'asc' : state.progSort === 'asc' ? 'desc' : ''; saveSoon(); render(); }
    else if ((target = hit('[data-opg-prog-pop]'))) { if (state.progPop) closePops(); else openPop('prog', target); render(); }
    else if (hit('[data-opg-prog-all]')) { state.progOff = []; saveSoon(); render(); }
    else if ((target = hit('[data-opg-help]'))) { if (state.help) closePops(); else openPop('help', target); render(); }
    else if (hit('[data-opg-bulk]')) {
      const ids = proposalIds();
      apply(ids.map(id => ({ id, to: rowOf(id).guess })), `${plural(ids.length, 'OPE typée', 'OPE typées')}`);
    }
    else if (hit('[data-opg-bulkdel]')) deleteLines(deletionIds(), null);
    else if ((target = hit('[data-opg-ok]'))) { const row = rowOf(target.getAttribute('data-opg-ok')); if (row) apply([{ id: row.id, to: row.guess }], `${row.code || 'OPE'} typée ${row.guess}`); }
    else if ((target = hit('[data-opg-type]'))) {
      const [id, type] = target.getAttribute('data-opg-type').split('|'), row = rowOf(id);
      // Recliquer le type posé le retire : la ligne revient dans « À typer » (annulable : bulle « Annuler », Ctrl+Z).
      if (row) apply([{ id: row.id, to: row.type === type ? '' : type }], row.type === type ? `${row.code || 'OPE'} : type ${type} retiré, la ligne est dans « À typer »` : `${row.code || 'OPE'} typée ${type}`);
    }
    else if ((target = hit('[data-opg-toggle]'))) { setOpen(Number(target.getAttribute('data-opg-toggle'))); render(); }
    else if ((target = hit('[data-opg-amt]'))) { const id = Number(target.getAttribute('data-opg-amt')); state.amt = state.amt === id ? 0 : id; state.ask = null; render(); if (state.amt) refreshDepenses(); }
    else if (hit('[data-opg-amt-close]')) { state.amt = 0; render(); }
    else if (hit('[data-opg-bo]')) openBoImport();
    else if ((target = hit('[data-opg-del]'))) askDelete(Number(target.getAttribute('data-opg-del')));
    else if (hit('[data-opg-del-ok]')) { if (state.ask && state.ask.plan) deleteLines([state.ask.id], state.ask.plan); }
    else if (hit('[data-opg-detach]')) detachLine();
    else if (hit('[data-opg-del-retry]')) { const id = state.ask && state.ask.id; state.ask = null; if (id) askDelete(id); }
    else if (hit('[data-opg-del-no]')) { state.ask = null; render(); }
    else if (hit('[data-opg-retry]')) { const again = state.retry; state.toast = ''; state.retry = null; render(); if (again) again(); }
    else if (hit('[data-opg-reload]')) load();
    else if (hit('[data-opg-undo]')) undo();
    else if ((target = hit('[data-opg-structure]'))) { if (typeof global.openEditStructureModal === 'function') global.openEditStructureModal(Number(target.getAttribute('data-opg-structure')), () => { recompute(); render(); }); }
    else if ((target = hit('[data-opg-ope-open]'))) { if (typeof global.openEditOpeModal === 'function') global.openEditOpeModal(Number(target.getAttribute('data-opg-ope-open')), () => { recompute(); render(); }); }
    else if ((target = hit('[data-opg-assign]'))) {
      const goal = assignTarget(Number(target.getAttribute('data-opg-assign')));
      if (goal && global.ProjectModal && ProjectModal.open) ProjectModal.open(goal.project, { tab: goal.tab });
    }
    else if ((target = hit('[data-opg-project]'))) {
      const project = table('Projets').find(item => String(item.id) === target.getAttribute('data-opg-project'));
      if (project && global.ProjectModal && ProjectModal.open) ProjectModal.open(project, { tab: 'budget' });
    }
  }
  function onChange(event) {
    const box = event.target;
    if (!box.hasAttribute) return;
    if (box.hasAttribute('data-opg-check')) {
      const id = Number(box.getAttribute('data-opg-check'));
      if (state.emptyMode) { if (box.checked) state.delSel.add(id); else state.delSel.delete(id); } else state.sel.set(id, box.checked);
      render();
    } else if (box.hasAttribute('data-opg-head')) {
      if (state.emptyMode) visibleRows().forEach(row => { if (box.checked) state.delSel.add(row.id); else state.delSel.delete(row.id); });
      else visibleRows().filter(row => proposed(row) && row.sure).forEach(row => state.sel.set(row.id, box.checked));
      render();
    } else if (box.hasAttribute('data-opg-prog')) {
      const name = box.getAttribute('data-opg-prog');
      state.progOff = box.checked ? state.progOff.filter(item => item !== name) : state.progOff.concat(name);
      saveSoon(); render();
    }
  }
  let wired = null;
  function wire() {
    const root = $(ROOT_ID);
    if (!root || wired === root) return;
    wired = root;
    root.addEventListener('click', onClick);
    root.addEventListener('change', onChange);
    root.addEventListener('input', event => { if (event.target && event.target.id === 'opg-search') { state.search = event.target.value; saveSoon(); renderTable(); } });
    root.addEventListener('keydown', event => { if (event.key === 'Escape' && (state.help || state.progPop || state.ask)) { closePops(); state.ask = null; render(); } });
  }
  // Ctrl+Z / Cmd+Z annule la dernière action (validation ou suppression, hors champ de saisie) tant que la page est affichée.
  document.addEventListener('keydown', event => {
    const view = $(VIEW_ID);
    if (!view || view.classList.contains('hidden') || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || String(event.key).toLowerCase() !== 'z') return;
    const el = document.activeElement;
    if (el && (el.tagName === 'INPUT' && el.type !== 'checkbox' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return;
    if (document.querySelector('.cp-modal:not(.cp-hidden)')) return;
    if (state.hist.length) { event.preventDefault(); undo(); }
  });
  // Les petites fenêtres posées par rapport à l'écran se ferment quand la page défile.
  document.addEventListener('scroll', () => { const view = $(VIEW_ID); if (view && !view.classList.contains('hidden') && closePops()) render(); }, true);
  // Un projet ou une ligne OPE enregistré ailleurs : les tables sont relues par l'application, la page se recalcule si elle est à l'écran.
  const refreshIfShown = () => { const view = $(VIEW_ID); if (view && !view.classList.contains('hidden') && state.status === 'ready' && !state.busy) { recompute(); render(); } };
  global.addEventListener('project-created', () => setTimeout(refreshIfShown, 900));
  global.addEventListener('tables-refreshed', refreshIfShown);

  global.OpePage = { open, load, render, state: () => state, resetState, undo, onFinanceurChanged: () => render(), onNegativesChanged: () => { deriveExport(); if (state.status === 'ready') recompute(); render(); } };
})(window);
