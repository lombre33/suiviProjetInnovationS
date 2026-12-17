/**
 * Type des lignes OPE (RH / Projet / Reversement) : ce que la page « OPE » déduit et affiche — règles pures (aucun accès au DOM ni à Grist ; tests : tests/suite-ope-types.js).
 *
 * Demande d'Antoine (07/12/2026, point 6.2) : « il faut qu'on tag les OPE RH / projet / reversement, que ça apparaisse plus clairement, et un outil qui m'aide à remplir la colonne ».
 * La colonne existe : `Lignes_OPE.Type_ligne_OPE` (Choice, js/core/ope-type.js l'affiche, l'import UB Invest la lit). Ce module DEVINE le type des lignes qui n'en ont pas, avec le motif
 * en trois mots, pour qu'on valide en masse ce qui est sûr et qu'on choisisse à la main le reste. Rien n'est jamais écrit sans validation.
 *
 * Déduction (dans cet ordre ; une famille = un projet et ses lignes de prolongation / réattribution, qui ne comptent pas comme des projets de plus) :
 *  - « Reversé à » rempli sur la ligne OPE                                   → Reversement, sûr (« Reversé à ») ;
 *  - un projet qui la porte a « Convention de reversement » cochée           → Reversement ; sûr si une seule famille la porte (« Convention »), sinon « À arbitrer » ;
 *  - tous les projets qui la portent sont de l'ingénierie (Type_projet)      → RH, sûr (« Ingénierie ») ;
 *  - portée par 3 familles ou plus                                           → RH, sûr (« Partagée ») : c'est le pool RH partagé par de nombreux projets ;
 *  - portée par 2 familles ou moins ET un indice de personnel                → RH, À CONFIRMER (« Dépenses RH » : au moins 80 % des dépenses importées sont en Personnel, M30 ;
 *                                                                              « Libellé RH » : le libellé de l'opération parle de RH, de personnel, de postes ou de salaires) ;
 *  - portée par 2 familles                                                   → rien de deviné (« À choisir ») : RH ou Projet ;
 *  - portée par une seule famille                                            → Projet, sûr (« Projet unique ») ;
 *  - portée par aucun projet                                                 → rien.
 * Une OPE RH portée par un seul projet (et sa réattribution) ressemble à une OPE de projet : sans indice de personnel elle sera devinée « Projet » (sûr) ; c'est la limite de la règle, d'où la relecture.
 *
 * Dates (règle d'Antoine, 07/12/2026 ; mêmes libellés que l'import UB Invest : « Début (instance) », « Ouverture OPE », « Fin OPE ») : le DÉBUT par défaut est la date de l'instance qui a validé
 * le projet (prolongation_DateCTOInitial, à défaut Instance_ratache_date ; le plus ancien des projets qui portent la ligne) ; l'OUVERTURE de l'OPE dans UB Invest (`Lignes_OPE.Date_ouverture_OPE`,
 * écrite par l'import ; à défaut `Date début` du dernier export) ne vient qu'en complément. La FIN est celle de l'OPE : `Lignes_OPE.Date_fin_OPE` (écrite par l'import), à défaut celle du dernier
 * export. Jamais `Date_limite_financement`.
 *
 * Colonnes de la page (07/12/2026, maquette validée par Antoine) : Programme (le ou les programmes des projets qui portent la ligne, `Programmes.Programme`), Financeur (même règle que le
 * Dashboard : `Lignes_OPE.Bailleur` → InnovationS ou Idex, `DashboardLogic.bailleurClass`), montants (attribué `Montant_attribue`, consommé CP `totalCPConsomme`, AE `Consomme_AE`) et suppression :
 *  - une ligne est « utilisée » (jamais supprimée d'ici) quand elle porte un montant attribué ou consommé, des dépenses détaillées (Depenses_OPE) ou qu'elle figure dans l'export UB Invest ;
 *  - une ligne est « vide » quand elle n'a ni N° OPE ni aucun usage : c'est la ligne que la fenêtre de création de projet crée par défaut. Une ligne vide n'a pas de type deviné.
 */
(function (global) {
  'use strict';

  const TYPES = ['RH', 'Projet', 'Reversement'];
  const text = value => (value == null ? '' : String(value).trim());
  const fold = value => text(value).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const refId = value => { const raw = value && typeof value === 'object' ? (value.id ?? value.rowId) : value; const id = Number(raw); return Number.isFinite(id) && id > 0 ? id : 0; };
  const isoOf = value => (global.DashboardLogic && typeof global.DashboardLogic.isoDate === 'function' ? global.DashboardLogic.isoDate(value) : '') || '';
  const typeOf = value => (global.OpeType ? global.OpeType.normalize(value) : (TYPES.find(type => type.toLowerCase() === text(value).toLowerCase()) || ''));
  const isIngenierie = row => /^ingenierie/.test(fold(row && row.Type_projet));
  const isDerived = row => (global.CoreProjectType ? global.CoreProjectType.isDerived(row && row.Type_projet) : /^(reattribution|prolongation)$/.test(fold(row && row.Type_projet)));
  const nameOf = row => (global.CoreUtils ? global.CoreUtils.projectName(row, '') : text(row && (row.Acronyme || row.Projet))) || `#${row && row.id}`;
  const num = value => { const n = Number(value); return Number.isFinite(n) ? n : 0; };
  const tagOf = (row, pool) => (global.CoreProjectType ? global.CoreProjectType.tagOf(row, pool) : '');

  // L'identifiant de la « famille » de chaque projet : le projet d'origine (Projet_Parent_le_cas_echeant_, de proche en proche), et, pour une ligne de prolongation / réattribution
  // sans parent renseigné, le projet de même nom. Sans cela une réattribution compterait comme un projet de plus et ferait passer une OPE de projet pour une OPE RH.
  function familiesOf(projets) {
    const byId = new Map(projets.map(row => [Number(row.id), row]));
    const plainByName = new Map();
    projets.forEach(row => { if (!isDerived(row) && fold(nameOf(row))) plainByName.set(fold(nameOf(row)), Number(row.id)); });
    const rootOf = id => {
      const seen = new Set();
      let current = Number(id);
      while (!seen.has(current)) {
        seen.add(current);
        const row = byId.get(current), parent = row ? refId(row.Projet_Parent_le_cas_echeant_) : 0;
        if (parent && byId.has(parent)) current = parent;
        else if (row && isDerived(row) && plainByName.has(fold(nameOf(row))) && plainByName.get(fold(nameOf(row))) !== current) current = plainByName.get(fold(nameOf(row)));
        else break;
      }
      return current;
    };
    const map = new Map();
    projets.forEach(row => map.set(Number(row.id), rootOf(row.id)));
    return map;
  }

  // Début « instance » d'un projet : la date de l'instance qui l'a validé (la décision initiale pour une prolongation ou une réattribution) ; à défaut le démarrage saisi du projet.
  function instanceStart(row) {
    const decided = [row.prolongation_DateCTOInitial, row.Instance_ratache_date].map(isoOf).filter(Boolean)[0];
    if (decided) return { iso: decided, from: 'instance' };
    const started = isoOf(row.Date_debut_Projet);
    return started ? { iso: started, from: 'projet' } : { iso: '', from: '' };
  }

  // Indice de « personnel » d'une ligne OPE : '' ou le motif à afficher. Dépenses (Depenses_OPE, import BO) : au moins 80 % du consommé en Personnel (M30) ; sinon le libellé de l'opération.
  const RH_WORDS = /(^|[^a-z])rh([^a-z]|$)|ressources humaines|personnel|(^|[^a-z])postes?([^a-z]|$)|salari/;
  const amountOf = row => { const cp = Number(row.CP_consomme), ae = Number(row.AE_consomme); return Math.abs(Number.isFinite(cp) && cp !== 0 ? cp : (Number.isFinite(ae) ? ae : 0)); };
  function personnelShares(depenses) {
    const masseOf = global.DashboardLogic && global.DashboardLogic.masseOfLine, opeKey = global.DashboardLogic ? global.DashboardLogic.opeKey : text;
    const byOpe = new Map();
    (depenses || []).forEach(row => {
      const key = opeKey(row.Code_operation);
      if (!key) return;
      const item = byOpe.get(key) || { total: 0, personnel: 0 };
      const amount = amountOf(row);
      item.total += amount;
      if (masseOf && masseOf(row) === 'M30_Personnel') item.personnel += amount;
      byOpe.set(key, item);
    });
    return byOpe;
  }
  function personnelSignal(ligne, shares) {
    const opeKey = global.DashboardLogic ? global.DashboardLogic.opeKey : text;
    const share = shares.get(opeKey(ligne.N_OPE));
    if (share && share.total > 0 && share.personnel / share.total >= 0.8) return 'Dépenses RH';
    return RH_WORDS.test(fold(ligne.N_OPE_LibelleOperation)) ? 'Libellé RH' : '';
  }

  // Nombre de dépenses détaillées (Depenses_OPE, import BO) par OPE : une ligne qui en porte ne se supprime pas.
  function expenseCounts(depenses) {
    const opeKey = global.DashboardLogic ? global.DashboardLogic.opeKey : text;
    const byOpe = new Map();
    (depenses || []).forEach(row => { const key = opeKey(row.Code_operation); if (key) byOpe.set(key, (byOpe.get(key) || 0) + 1); });
    return byOpe;
  }
  // Pourquoi une ligne ne se supprime pas : [] quand elle ne sert à rien d'autre. Chaque motif est un fait (le montant est mis en forme par la page).
  function usesOf(item) {
    const out = [];
    if (item.att > 0) out.push({ kind: 'attribue', amount: item.att });
    if (item.cp > 0 || item.ae > 0) out.push({ kind: 'consomme', cp: item.cp, ae: item.ae });
    if (item.expenses > 0) out.push({ kind: 'depenses', count: item.expenses });
    if (item.exported) out.push({ kind: 'export' });
    return out;
  }

  // Le type deviné d'une ligne : { type, sure, why } ('' sans devinette). `rh` : l'indice de personnel de la ligne ('' sans indice).
  function guessFor({ ligne, families, projects, rh = '' }) {
    const n = families.size;
    if (refId(ligne.Reverse_a)) return { type: 'Reversement', sure: true, why: 'Reversé à' };
    if (projects.some(row => row.Convention_de_reversement === true || /^(true|oui|1)$/i.test(text(row.Convention_de_reversement)))) {
      return n <= 1 ? { type: 'Reversement', sure: true, why: 'Convention' } : { type: 'Reversement', sure: false, why: 'À arbitrer' };
    }
    if (projects.length && projects.every(isIngenierie)) return { type: 'RH', sure: true, why: 'Ingénierie' };
    if (n >= 3) return { type: 'RH', sure: true, why: 'Partagée' };
    if (rh) return { type: 'RH', sure: false, why: rh };
    if (n === 2) return { type: '', sure: false, why: 'À choisir' };
    if (n === 1) return { type: 'Projet', sure: true, why: projects.length > 1 ? 'Même projet' : 'Projet unique' }; // un projet et sa prolongation / réattribution : « 2 projets » dans la colonne, un seul projet pour le type
    return { type: '', sure: false, why: '' };
  }

  // lignes : Lignes_OPE ; projets : Projets ; structures : Structures ; depenses : Depenses_OPE (indice de personnel) ; exportDates : Map(code OPE normalisé → { start, end }) lue dans l'export UB Invest
  // (DashboardLogic.opeDatesSplit), ou null.
  // programmes : Programmes (nom du programme d'un projet) ; grandsProgrammes : Grands_Programmes (nom du bailleur de `Lignes_OPE.Bailleur`, une liste de références) ; exportKeys : Set des N° OPE
  // (normalisés) présents dans l'export UB Invest, ou null ; exportFinanceurs : DashboardLogic.financeurSplit de l'export (financeur réel d'une ligne sans bailleur noté), ou null.
  function compute({ lignes = [], projets = [], structures = [], depenses = [], exportDates = null, programmes = [], grandsProgrammes = [], exportKeys = null, exportFinanceurs = null } = {}) {
    const shares = personnelShares(depenses);
    const expenses = expenseCounts(depenses);
    const programmeById = new Map((programmes || []).map(row => [Number(row.id), text(row.Programme)]));
    const DL = global.DashboardLogic;
    const named = DL && DL.withBailleurNames ? DL.withBailleurNames(lignes, grandsProgrammes) : lignes;
    const CoreOpes = global.CoreOpes;
    const family = familiesOf(projets);
    const projectsOf = new Map();
    projets.forEach(row => {
      const ids = CoreOpes ? CoreOpes.ligneIds(row) : [];
      ids.forEach(id => { if (!projectsOf.has(id)) projectsOf.set(id, []); projectsOf.get(id).push(row); }); // ligneIds ne rend chaque ligne qu'une fois par projet (OPE 1 et OPE 2 identiques = un seul rattachement)
    });
    const structureById = new Map(structures.map(row => [Number(row.id), row]));
    const opeKey = code => (global.DashboardLogic ? global.DashboardLogic.opeKey(code) : text(code).toUpperCase());
    const rows = lignes.map((ligne, at) => {
      const projects = projectsOf.get(Number(ligne.id)) || [];
      const families = new Set(projects.map(row => family.get(Number(row.id))));
      const type = typeOf(ligne.Type_ligne_OPE);
      const code = text(ligne.N_OPE);
      const used = { att: num(ligne.Montant_attribue), cp: num(ligne.totalCPConsomme), ae: num(ligne.Consomme_AE), expenses: (code && expenses.get(opeKey(code))) || 0, exported: !!(code && exportKeys && exportKeys.has(opeKey(code))) };
      const uses = usesOf(used);
      const empty = !code && !uses.length;
      const guess = type || empty ? { type: '', sure: false, why: '' } : guessFor({ ligne, families, projects, rh: personnelSignal(ligne, shares) });
      const programmesOf = Array.from(new Set(projects.map(row => programmeById.get(refId(row.Programme))).filter(Boolean)));
      // Le financeur : celui noté sur la ligne ; à défaut celui de l'export d'UB Invest (08/12/2026 : une ligne sans bailleur noté n'est pas « InnovationS » quand l'export dit MESRI) ; sinon InnovationS.
      const financeur = DL && DL.bailleurClass ? DL.bailleurClass(DL.bailleurFromLines([named[at]]) || (DL.bailleurFromExport ? DL.bailleurFromExport(exportFinanceurs, [opeKey(code)]) : '')) : 'inn';
      const structure = structureById.get(refId(ligne.installe_chez));
      const instance = projects.map(instanceStart).filter(item => item.iso);
      const decided = instance.filter(item => item.from === 'instance');
      const pool = decided.length ? decided : instance;
      const start = pool.length ? pool.map(item => item.iso).sort()[0] : '';
      const startFrom = pool.length ? pool[0].from : '';
      const exported = (exportDates && code && exportDates.get(opeKey(code))) || { start: '', end: '' };
      const written = isoOf(ligne.Date_fin_OPE);
      return {
        id: Number(ligne.id), code, where: structure ? text(structure.Acronyme || structure.Nom_Complet) : '', programmes: programmesOf, financeur, att: used.att, cp: used.cp, ae: used.ae, uses, empty,
        type, guess: guess.type, sure: guess.sure, why: type ? '' : guess.why, unsure: !type && !!guess.why && !guess.sure,
        families: families.size, projects: projects.map(row => ({ id: Number(row.id), name: nameOf(row), kind: tagOf(row, projets), derived: isDerived(row) })),
        start: { iso: start, from: startFrom }, created: isoOf(ligne.Date_ouverture_OPE) || exported.start || '',
        end: written ? { iso: written, from: 'grist' } : (exported.end ? { iso: exported.end, from: 'export' } : { iso: '', from: '' })
      };
    });
    // Les lignes sans type d'abord (ce qu'il reste à faire), puis les autres ; dans chaque groupe, l'ordre de la table.
    rows.sort((a, b) => (a.type ? 1 : 0) - (b.type ? 1 : 0) || a.id - b.id);
    return { rows, counts: countsOf(rows) };
  }
  function countsOf(rows) {
    const counts = { all: rows.length, todo: 0, RH: 0, Projet: 0, Reversement: 0 };
    rows.forEach(row => { if (!row.type) counts.todo += 1; else counts[row.type] += 1; });
    return counts;
  }

  // ---------------------------------------------------------------------------------------------------------------------------------------------------
  // Montants par année d'une ligne OPE (demande d'Antoine, 08/12/2026 : au clic sur le consommé, un tableau CP / AE / dispo PAR ANNÉE depuis l'ouverture de la ligne, puis un total).
  // Deux sources, jamais mélangées ni inventées :
  //  - le DÉTAIL DE L'IMPORT BO (`Depenses_OPE`, une ligne par objet de gestion, `Exercice`, `CP_consomme`, `AE_consomme`, rattachée par `Code_operation` = N° OPE) : seule source qui date le consommé ;
  //  - l'IMPORT UB INVEST (`Lignes_OPE`) : `Montant_attribue`, `Attribue_2022…2026` (l'attribué par année), et les CUMULS `totalCPConsomme` / `Consomme_AE` (pas de date).
  // Une cellule sans donnée vaut `null` et porte `why` (la bulle) : jamais de 0 € à la place d'une donnée absente. Ce que les années n'expliquent pas est dans la ligne `rest` (« Non réparti ») :
  // cumul UB Invest moins détail BO, attribué non détaillé par année. Le TOTAL est celui d'UB Invest (le même que le « % consommé » de la ligne) ; son disponible = attribué − AE, jamais négatif.
  // Le disponible d'une année = attribué de l'année − AE de l'année, seulement si les deux sont connus (négatif = orange : `over`).
  // Les années : de l'ouverture de l'OPE (ou de la première année où une donnée existe) jusqu'à aujourd'hui (ou la dernière année de donnée).
  const ATTRIBUE_YEARS = global.CoreYears.attribue(); // les années dont l'import UB Invest écrit une colonne Attribue_AAAA
  const eurText = value => `${Math.round(value).toLocaleString('fr-FR')} €`;
  function yearsOf({ ligne = {}, created = '', depenses = [], thisYear = new Date().getFullYear() } = {}) {
    const code = text(ligne.N_OPE), key = code ? opeKeyOf(code) : '';
    const att = num(ligne.Montant_attribue), cp = num(ligne.totalCPConsomme), ae = num(ligne.Consomme_AE);
    const detail = new Map();
    let detailed = 0, mine = 0;
    const everything = depenses || [];
    everything.forEach(item => {
      if (!key || opeKeyOf(item.Code_operation) !== key) return;
      mine += 1;
      const year = Math.trunc(Number(item.Exercice));
      if (!Number.isFinite(year) || year < 1990 || year > 2100) return;
      const entry = detail.get(year) || { cp: 0, ae: 0 };
      entry.cp += num(item.CP_consomme); entry.ae += num(item.AE_consomme); detail.set(year, entry); detailed += 1;
    });
    const attByYear = new Map(ATTRIBUE_YEARS.map(year => [year, num(ligne[`Attribue_${year}`])]));
    const breakdown = ATTRIBUE_YEARS.some(year => attByYear.get(year) > 0);
    const opened = Number(text(created).slice(0, 4)) || 0;
    const known = Array.from(detail.keys()).concat(breakdown ? ATTRIBUE_YEARS.filter(year => attByYear.get(year) > 0) : []);
    const first = Math.min(...[opened || thisYear].concat(known));
    const last = Math.max(thisYear, ...known, opened || 0);
    const years = [];
    for (let year = first; year <= last && years.length < 40; year += 1) years.push(year);
    const sum = (list, pick) => list.reduce((total, item) => total + pick(item), 0);
    const restAtt = breakdown ? Math.max(0, att - sum(ATTRIBUE_YEARS, year => attByYear.get(year))) : att;
    const restCP = Math.max(0, cp - sum(Array.from(detail.values()), item => item.cp)), restAE = Math.max(0, ae - sum(Array.from(detail.values()), item => item.ae));
    // « Non réparti » n'est une ligne que s'il dit autre chose que le total (aucune année expliquée : seul le total existe, il n'est pas dit deux fois).
    const hasRest = (restAtt > 0 || restCP > 0 || restAE > 0) && !(restAtt === att && restCP === cp && restAE === ae);
    const where = hasRest ? 'la ligne « Non réparti »' : 'le total';
    // Où en est l'import BO pour CETTE OPE (demande d'Antoine, 08/12/2026, OPE-2025-0477 : tout le consommé en « Non réparti » alors que l'import BO venait d'être chargé) :
    //  - 'empty' : Depenses_OPE est vide (import BO pas encore écrit dans Grist, ou table illisible) ;
    //  - 'other' : la table a des dépenses, aucune pour ce N° OPE ;
    //  - 'undated' : des dépenses de cette OPE, sans exercice utilisable (elles ne peuvent pas être rangées dans une année) ;
    //  - 'ok' : le détail de cette OPE est daté.
    const undatedCount = mine - detailed;
    const source = !everything.length ? 'empty' : !mine ? 'other' : (undatedCount > 0 ? 'undated' : 'ok');
    const spent = cp > 0 || ae > 0;
    // `note` : ce que la page dit sous le tableau (une ligne) avec le bouton « Ouvrir l'import BO » ; seulement quand il y a du consommé qu'aucune date n'explique.
    const note = !spent ? null
      : source === 'empty' ? { text: 'Import BO pas encore écrit : le consommé n\'est pas daté.' }
      : source === 'other' ? { text: 'Aucune dépense de cette OPE dans l\'import BO.' }
      : source === 'undated' ? { text: `${undatedCount} dépense${undatedCount > 1 ? 's' : ''} de l'import BO sans exercice : ${undatedCount > 1 ? 'elles restent' : 'elle reste'} non réparti${undatedCount > 1 ? 'es' : 'e'}.` }
      : null;
    const cell = (value, why) => (value == null ? { value: null, why } : { value, why: '' });
    const noAtt = att > 0 ? `UB Invest ne détaille pas l'attribué par année pour cette OPE : il n'est que dans ${where}.` : 'Aucun montant attribué sur cette OPE.';
    const rows = years.map(year => {
      const inside = ATTRIBUE_YEARS.includes(year);
      const attCell = breakdown ? (inside ? cell(attByYear.get(year), '') : cell(null, `UB Invest ne donne l'attribué par année que de ${global.CoreYears.FIRST} à ${global.CoreYears.LAST}.`)) : cell(null, noAtt);
      const spent = detail.get(year);
      const noDetail = source === 'empty' ? 'L\'import BO n\'est pas encore écrit dans Grist'
        : source === 'other' ? 'L\'import BO ne contient aucune dépense pour cette OPE'
        : 'Les dépenses de l\'import BO pour cette OPE n\'ont pas d\'exercice';
      const none = detailed ? `Aucune dépense détaillée en ${year} dans l'import BO pour cette OPE.` : `${noDetail} : UB Invest ne donne que le cumul, dans ${where}.`;
      const cpCell = spent ? cell(spent.cp, '') : cell(null, none), aeCell = spent ? cell(spent.ae, '') : cell(null, none);
      let dispo = cell(null, attCell.value == null ? 'Pas d\'attribué pour cette année : pas de disponible.' : 'Pas de consommé AE daté pour cette année : pas de disponible.');
      if (attCell.value != null && aeCell.value != null) dispo = { value: attCell.value - aeCell.value, why: '', over: aeCell.value > attCell.value };
      return { year, att: attCell, cp: cpCell, ae: aeCell, dispo };
    });
    const rest = hasRest
      ? { att: cell(restAtt, ''), cp: cell(restCP, ''), ae: cell(restAE, ''), dispo: cell(null, 'Le disponible se calcule année par année.'),
          why: source === 'ok' ? 'Consommé qu\'UB Invest compte et que le détail daté de l\'import BO ne retrouve pas, ou attribué qu\'UB Invest ne détaille pas par année.'
            : source === 'undated' ? 'Montants d\'UB Invest qu\'aucune année n\'explique : des dépenses de l\'import BO n\'ont pas d\'exercice, et l\'attribué n\'est pas détaillé par année.'
            : `Montants d'UB Invest qu'aucune année n'explique : ${source === 'empty' ? 'l\'import BO n\'est pas encore écrit' : 'l\'import BO n\'a rien pour cette OPE'}, le cumul consommé n'est pas daté.` }
      : null;
    return { rows, rest, hasDetail: detailed > 0, source, note, breakdown, total: { att, cp, ae, dispo: Math.max(0, att - ae), overBy: Math.max(0, cp - att) } };
  }
  const opeKeyOf = value => (global.DashboardLogic ? global.DashboardLogic.opeKey(value) : text(value).replace(/\s+/g, '').toUpperCase());

  global.OpeTypesLogic = { TYPES, compute, countsOf, guessFor, instanceStart, familiesOf, usesOf, yearsOf, ATTRIBUE_YEARS };
}(window));
