/* Plusieurs OPE par projet (demande d'Antoine du 24/11/2026) : noms des colonnes de Projets, lecture et totaux.
 *
 * Un projet a de une à quatre OPE. L'objet « ligne OPE » reste une ligne de Lignes_OPE ; c'est la table Projets qui porte l'affectation
 * (aucune nouvelle table, choix d'Antoine) :
 *  - OPE 1 : les colonnes historiques, inchangées (Ligne_OPE, Action_Ligne_OPE_a_faire, Commentaire_ligne_OPE, cAAAA_M10/M20/M30) ;
 *  - OPE 2, 3 et 4 : les mêmes colonnes suffixées _2, _3, _4 (Ligne_OPE_2, c2026_M10_Fonctionnement_2…), soit 15 colonnes saisies par OPE
 *    plus une colonne calculée « installée chez » (Ligne_OPE_installe_chez_2 = formule $Ligne_OPE_2.installe_chez, ReferenceList vers
 *    Structures, comme Ligne_OPE_installe_chez de l'OPE 1 ; demande d'Antoine du 26/11/2026 : les OPE d'un projet sont le plus souvent dans
 *    des structures différentes). Les 16 sont créées par le widget à l'enregistrement du premier projet qui en a besoin
 *    (CoreOpes.missingColumns + CoreGrist.ensureColumns). Le widget n'écrit JAMAIS la colonne calculée : columnsOf() ne la contient pas.
 *
 * Ce module ne fait que nommer, lire et additionner (aucun accès au document) : la modale projet, le Dashboard et le calcul des montants
 * l'utilisent pour ne jamais recopier le schéma des suffixes. Un montant de rang 2 à 4 absent (colonne pas encore créée) vaut 0.
 */
(function (global) {
  'use strict';

  const MAX = 4;
  const YEARS = Object.freeze([2026, 2027, 2028, 2029]);
  const NATURES = Object.freeze([
    Object.freeze({ key: 'F', mass: 'M10_Fonctionnement', label: 'Fonctionnement', detail: 'Details_depense_s_Fonctionnement' }),
    Object.freeze({ key: 'I', mass: 'M20_Investissement', label: 'Investissement', detail: 'Details_depense_s_Investissement' }),
    Object.freeze({ key: 'P', mass: 'M30_Personnel', label: 'Personnel', detail: 'Details_depense_s_Personnel' })
  ]);
  // « Sans masse » (Antoine, 10/12/2026 : « une colonne "sans masse" plutôt que de deviner et de risquer des erreurs ») : la part d'UB Invest qui n'est pas encore répartie entre Fonctionnement, Investissement et Personnel.
  // Une colonne par année et par rang, comme les trois masses (`c2024_M00_Sans_masse`, `c2024_M00_Sans_masse_2`…) ; le widget ne la crée qu'au besoin (l'import UB Invest, « Prendre UB Invest »), la fiche projet ne l'affiche que
  // lorsqu'elle porte un montant. Hors de NATURES : la fiche saisit trois masses, la quatrième ligne est un constat à répartir, pas une saisie courante.
  const NO_MASS = Object.freeze({ key: 'S', mass: 'M00_Sans_masse', label: 'Sans masse', detail: '' });
  const NO_MASS_HELP = 'Part de ce projet attribuée par UB Invest sans masse précisée (Fonctionnement, Investissement ou Personnel). Écrite par l\'import UB Invest : à répartir dans la fiche du projet, puis à vider.';
  const ALL_NATURES = Object.freeze(NATURES.concat(NO_MASS));
  // Valeurs de la colonne Choice Action_Ligne_OPE_a_faire (les mêmes que OPE_OPTIONS dans la modale projet).
  const ACTION_CHOICES = Object.freeze(['Creation de ligne', 'Prolongation de ligne', 're-Abondement de ligne', 'à determiner']);
  const DEFAULT_ACTION = 'à determiner';
  // Bailleur de l'OPE (demande d'Antoine du 26/11/2026, onglet Budget et OPE) : InnovationS ou Idex, InnovationS par défaut. Aucune colonne existante n'y
  // convenait (`Financeur` n'existe que dans le journal d'import UB Invest, `Part_Idex` est une case au niveau du projet) : colonne Choice `Bailleur`
  // (OPE 1), `Bailleur_2/_3/_4`, créées par le widget à l'enregistrement.
  const BAILLEURS = Object.freeze(['InnovationS', 'Idex']);
  const DEFAULT_BAILLEUR = 'InnovationS';
  const BAILLEUR_HELP = 'Bailleur de cette OPE : InnovationS (par défaut) ou Idex.';
  const BASE = Object.freeze({ ligne: 'Ligne_OPE', action: 'Action_Ligne_OPE_a_faire', comment: 'Commentaire_ligne_OPE', installe: 'Ligne_OPE_installe_chez', bailleur: 'Bailleur' });

  const num = value => { const n = Number(value); return Number.isFinite(n) ? n : 0; };
  const text = value => (value == null ? '' : String(value));
  const ranks = () => Array.from({ length: MAX }, (_, i) => i + 1);
  const suffix = rank => (rank > 1 ? `_${rank}` : '');
  const natureOf = nature => (typeof nature === 'object' ? nature : ALL_NATURES.find(n => n.key === nature || n.mass === nature) || NATURES[nature]);

  const ligneColumn = rank => BASE.ligne + suffix(rank);
  const actionColumn = rank => BASE.action + suffix(rank);
  const commentColumn = rank => BASE.comment + suffix(rank);
  const bailleurColumn = rank => BASE.bailleur + suffix(rank);
  // nature : l'objet de NATURES, sa clé (F, I, P), sa masse (M10_Fonctionnement) ou son index.
  const amountColumn = (rank, year, nature) => `c${year}_${natureOf(nature).mass}${suffix(rank)}`;
  // Structures où la ligne OPE de ce rang est installée : colonne CALCULÉE de Projets (formule Grist), lue par le widget, jamais écrite.
  const installeColumn = rank => BASE.installe + suffix(rank);

  // Colonne d'une OPE 2 à 4 → colonne d'origine (Ligne_OPE_3 → Ligne_OPE) : les bulles d'aide, les types et les listes de choix de
  // l'OPE 1 servent à toutes. Une autre colonne est rendue telle quelle.
  function baseColumn(colId) {
    const match = /^(.*)_([2-4])$/.exec(text(colId));
    if (!match) return text(colId);
    const base = match[1];
    return (base === BASE.ligne || base === BASE.action || base === BASE.comment || base === BASE.installe || base === BASE.bailleur || /^c\d{4}_M\d0_/.test(base)) ? base : text(colId);
  }

  // Colonnes SAISIES (dans l'ordre : ligne, action, bailleur, commentaire, puis les montants année par année) d'une OPE : ce que la modale écrit.
  // La colonne calculée installeColumn(rank) n'y figure pas (jamais écrite) ; createdColumnsOf() la rajoute pour la création.
  function columnsOf(rank) {
    const list = [ligneColumn(rank), actionColumn(rank), bailleurColumn(rank), commentColumn(rank)];
    YEARS.forEach(year => NATURES.forEach(nature => list.push(amountColumn(rank, year, nature))));
    return list;
  }
  // Toutes les colonnes que le widget crée pour une OPE de rang 2 à 4 (saisies + calculée « installée chez »).
  const createdColumnsOf = rank => columnsOf(rank).concat(installeColumn(rank));

  // Colonne Choice du bailleur (liste InnovationS / Idex dans les options de la colonne).
  const bailleurType = () => ({ type: 'Choice', widgetOptions: JSON.stringify({ choices: BAILLEURS.slice() }) });
  // La colonne `Bailleur` de l'OPE 1 (les OPE 2 à 4 passent par columnDefinitions) : créée par le widget quand elle manque.
  const bailleurDefinition = () => Object.assign({ id: BASE.bailleur, isFormula: false }, bailleurType(), { description: BAILLEUR_HELP });
  const missingBailleurColumn = existing => ((existing || new Set()).has(BASE.bailleur) ? [] : [bailleurDefinition()]);

  // Définitions à passer à CoreGrist.ensureColumns('Projets', …) pour créer les colonnes d'une OPE 2 à 4 (17 : 16 saisies + la calculée). `describe(colId)` rend la
  // description de la colonne d'origine (bulles d'aide), quand on la connaît.
  function columnDefinitions(rank, describe) {
    // `fallback` : bulle d'aide d'une colonne que l'OPE 1 n'a pas encore dans Grist (le Bailleur), à défaut de description lue.
    const withHelp = (id, def, fallback) => {
      const description = (describe ? text(describe(baseColumn(id))) : '') || fallback || '';
      return Object.assign({ id, isFormula: false }, def, description ? { description } : {});
    };
    const defs = [
      // `display` : sans colonne affichée Grist montrerait le numéro de ligne (voir CoreGrist, applyReferenceDisplay) ; on recopie le réglage de l'OPE 1.
      withHelp(ligneColumn(rank), { type: 'RefList:Lignes_OPE', display: { like: BASE.ligne, column: 'N_OPE' } }),
      // Juste après la ligne : la formule en dépend, et les actions partent dans cet ordre dans un seul applyUserActions groupé.
      withHelp(installeColumn(rank), { type: 'RefList:Structures', isFormula: true, formula: `$${ligneColumn(rank)}.installe_chez`, display: { like: BASE.installe, column: 'Acronyme' } }),
      withHelp(actionColumn(rank), { type: 'Choice', widgetOptions: JSON.stringify({ choices: ACTION_CHOICES.slice() }) }),
      withHelp(bailleurColumn(rank), bailleurType(), BAILLEUR_HELP),
      withHelp(commentColumn(rank), { type: 'Text' })
    ];
    YEARS.forEach(year => NATURES.forEach(nature => defs.push(withHelp(amountColumn(rank, year, nature), { type: 'Numeric' }))));
    return defs;
  }

  // Totaux CALCULÉS que le widget crée et gère dans Projets (demandes d'Antoine du 26/11/2026, modèles de courrier de notification et tableau
  // « budget total attribué »). Colonnes de formule, jamais écrites par le widget :
  //  - PAR OPE (1 à 4) : Total_Fonctionnement_OPE_n, Total_Investissement_OPE_n, Total_Personnel_OPE_n (toutes années de l'OPE),
  //    Total_2026_OPE_n … Total_2029_OPE_n (toutes masses de l'OPE), Total_OPE_n (tout) ;
  //  - CROISÉES, pour TOUT le projet (OPE 1 à n additionnées) : Total_Fonctionnement_2026 … Total_Personnel_2029 (une masse, une année : 12 cases).
  // Distinctes de Total_2026… / Total_Fonctionnement… / Montant_attribue_Total (formules d'origine de Projets, js/core/ope-totals.js), qui
  // restent la ligne « Total », la colonne « Total Projet » et le total général du même tableau.
  const totalMassColumn = (rank, nature) => `Total_${natureOf(nature).label}_OPE_${rank}`;
  const totalYearColumn = (rank, year) => `Total_${year}_OPE_${rank}`;
  const totalOpeColumn = rank => `Total_OPE_${rank}`;
  const crossColumn = (nature, year) => `Total_${natureOf(nature).label}_${year}`;

  // Toutes les colonnes de totaux gérées : {id, kind: 'ope' | 'cross', rank (pour 'ope'), years, natures, what}.
  function ownedSpecs() {
    const specs = [];
    const whoIs = rank => `l'OPE ${rank}`;
    ranks().forEach(rank => {
      NATURES.forEach(nature => specs.push({ id: totalMassColumn(rank, nature), kind: 'ope', rank, years: YEARS, natures: [nature], what: `Total ${nature.label} de ${whoIs(rank)}` }));
      YEARS.forEach(year => specs.push({ id: totalYearColumn(rank, year), kind: 'ope', rank, years: [year], natures: NATURES, what: `Total ${year} de ${whoIs(rank)} (fonctionnement + investissement + personnel)` }));
      specs.push({ id: totalOpeColumn(rank), kind: 'ope', rank, years: YEARS, natures: NATURES, what: `Total de ${whoIs(rank)} (toutes masses)` });
    });
    YEARS.forEach(year => NATURES.forEach(nature => specs.push({ id: crossColumn(nature, year), kind: 'cross', years: [year], natures: [nature],
      what: `Total ${nature.label} ${year} du projet, toutes OPE réunies` })));
    return specs;
  }
  // `with2029` faux : les colonnes de 2029 de l'OPE 1 n'existent pas dans ce document, les totaux s'arrêtent à 2028 (comme les formules d'origine).
  const ownedYears = (spec, with2029) => spec.years.filter(year => year < 2029 || with2029 !== false);
  const ownedApplies = (spec, with2029) => ownedYears(spec, with2029).length > 0;
  // Colonnes de montants additionnées : l'OPE de la colonne (par OPE) ou les OPE 1 à `reach` (croisée).
  function ownedColumns(spec, reach, with2029) {
    const columnRanks = spec.kind === 'ope' ? [spec.rank] : ranks().filter(rank => rank <= (reach || 1));
    return [].concat(...columnRanks.map(rank => [].concat(...ownedYears(spec, with2029).map(year => spec.natures.map(nature => amountColumn(rank, year, nature))))));
  }
  const ownedScope = (spec, reach, with2029) => (spec.kind === 'ope' ? `OPE ${spec.rank}` : `OPE 1 à ${reach || 1}`) +
    (spec.years.length > 1 && with2029 !== false ? ', 2029 inclus' : '');
  // « vide » à 0 comme Total_2026… : un courrier ne doit pas imprimer de 0 dans une ligne sans montant.
  function ownedFormula(spec, reach, with2029) {
    const terms = ownedColumns(spec, reach, with2029).map(col => `(rec.${col} or 0)`).join(' + ');
    return `# Colonne calculée par le widget (${ownedScope(spec, reach, with2029)}) : ne pas modifier, réécrite par le widget quand une OPE s'ajoute.\n` +
      `total = ${terms}\nif total == 0:\n   return ""\nreturn total`;
  }
  // Première version des totaux par OPE (26/11/2026, 09:21) : somme simple, sans « vide à 0 ». Reconnue pour être remplacée ; jamais une autre.
  const ownedLegacyFormula = (spec, with2029) => (spec.kind === 'ope'
    ? `# Colonne calculée créée par le widget : ne pas modifier.\nreturn ${ownedColumns(spec, 1, with2029).map(col => `(rec.${col} or 0)`).join(' + ')}` : '');
  function ownedDefinition(spec, reach, with2029) {
    const years = ownedYears(spec, with2029);
    const range = spec.years.length > 1 ? ` (${years[0]}-${years[years.length - 1]})` : '';
    return { id: spec.id, type: 'Numeric', isFormula: true, formula: ownedFormula(spec, reach, with2029),
      description: `${spec.what}${range} : somme des montants saisis dans la fiche projet. Colonne calculée par le widget.` };
  }
  const ownedSpecsOf = (kind, rank) => ownedSpecs().filter(spec => spec.kind === kind && (kind === 'cross' || spec.rank === rank));
  // Totaux de l'OPE `rank` (8 colonnes, 7 sans 2029).
  function totalDefinitions(rank, options) {
    const with2029 = !options || options.with2029 !== false;
    return ownedSpecsOf('ope', rank).filter(spec => ownedApplies(spec, with2029)).map(spec => ownedDefinition(spec, 1, with2029));
  }
  // Totaux croisés du projet pour les OPE 1 à `upTo` (12 colonnes, 9 sans 2029).
  function crossDefinitions(upTo, options) {
    const with2029 = !options || options.with2029 !== false;
    return ownedSpecsOf('cross').filter(spec => ownedApplies(spec, with2029)).map(spec => ownedDefinition(spec, upTo || 1, with2029));
  }
  // Colonnes de totaux à créer pour les OPE 1 à `upTo` : celles que `existing` (Set de colId connus) n'a pas encore.
  function missingTotalColumns(existing, upTo, options) {
    const known = existing || new Set();
    return [].concat(...ranks().filter(rank => rank <= (upTo || 1)).map(rank => totalDefinitions(rank, rank === 1 ? options : null))).filter(def => !known.has(def.id));
  }
  function missingCrossColumns(existing, upTo, options) {
    const known = existing || new Set();
    return crossDefinitions(upTo, options).filter(def => !known.has(def.id));
  }

  // Identifiants d'une valeur ReferenceList de Grist (['L', 3, 5]), d'une référence simple (3) ou d'un objet {id}.
  function refIds(value) {
    const list = Array.isArray(value) ? value : (value == null || value === '' ? [] : [value]);
    return list.filter(v => v !== 'L' && v != null && v !== '' && v !== 0)
      .map(v => (typeof v === 'object' ? (v.id ?? v.rowId) : v)).map(Number).filter(n => Number.isFinite(n) && n > 0);
  }

  // Noms des colonnes de montants d'un rang, par nature (« c2026_M10_Fonctionnement_2 »…), calculés une fois : read() est appelée par projet et par rang (300 projets × 4 rangs
  // × 12 colonnes = 14 400 constructions de chaînes à l'ouverture de la page OPE, ≈ 140 ms avant cette mémorisation).
  const amountColumnCache = new Map();
  function amountColumnsOf(rank) {
    let columns = amountColumnCache.get(rank);
    if (!columns) {
      columns = {};
      ALL_NATURES.forEach(nature => { columns[nature.key] = YEARS.map(year => amountColumn(rank, year, nature)); });
      amountColumnCache.set(rank, columns);
    }
    return columns;
  }

  // Ce que Projets dit de l'OPE de ce rang : {rank, ligneIds, action, comment, amounts: {F: [4 années], I: […], P: […]}}.
  function read(project, rank) {
    const row = project || {};
    const amounts = {};
    const columns = amountColumnsOf(rank);
    ALL_NATURES.forEach(nature => { amounts[nature.key] = columns[nature.key].map(column => num(row[column])); });
    return {
      rank,
      ligneIds: refIds(row[ligneColumn(rank)]),
      action: text(row[actionColumn(rank)]),
      bailleur: text(row[bailleurColumn(rank)]),
      comment: text(row[commentColumn(rank)]),
      amounts
    };
  }

  const sum = list => list.reduce((total, value) => total + value, 0);
  const total = ope => sum(ALL_NATURES.map(nature => sum(ope.amounts[nature.key] || [])));

  // L'OPE existe-t-elle vraiment ? Une action « à déterminer » seule ne compte pas : c'est la valeur d'une OPE tout juste ajoutée.
  function hasData(ope) {
    return ope.ligneIds.length > 0 || ope.comment.trim() !== '' || total(ope) !== 0 || (ope.action !== '' && ope.action !== DEFAULT_ACTION);
  }

  // Nombre d'OPE à afficher pour ce projet : le plus haut rang utilisé (au moins 1).
  function count(project) {
    let highest = 1;
    ranks().forEach(rank => { if (rank > 1 && hasData(read(project, rank))) highest = rank; });
    return highest;
  }

  // Bailleurs du projet (filtre du Kanban) : celui de chaque OPE qui existe, l'OPE 1 comprise ; une OPE sans bailleur vaut InnovationS (valeur par défaut de la modale).
  function bailleurs(project) {
    const found = [];
    ranks().forEach(rank => {
      const ope = read(project, rank);
      if (rank > 1 && !hasData(ope)) return;
      const value = ope.bailleur.trim() || DEFAULT_BAILLEUR;
      if (!found.includes(value)) found.push(value);
    });
    return found;
  }

  // Toutes les lignes OPE du projet (OPE 1 à 4, sans doublon) : c'est elles que le Dashboard rattache aux dépenses.
  function ligneIds(project) {
    const seen = new Set();
    ranks().forEach(rank => read(project, rank).ligneIds.forEach(id => seen.add(id)));
    return Array.from(seen);
  }

  // Montant attribué d'une année (n'importe laquelle, y compris avant 2026) sur les OPE demandées (toutes par défaut).
  function yearAmount(project, year, onlyRanks) {
    const row = project || {};
    return sum((onlyRanks || ranks()).map(rank => sum(ALL_NATURES.map(nature => num(row[amountColumn(rank, year, nature)])))));
  }

  // Total croisé d'une liste d'OPE (forme de read()) : par nature × année, par année, par OPE et au global.
  // `yearList` : les années des colonnes de `amounts` (2026-2029 par défaut ; la fiche projet y ajoute celles d'avant ou d'après qui portent un montant).
  function combine(opes, yearList) {
    const list = yearList || YEARS, byNature = {};
    ALL_NATURES.forEach(nature => { byNature[nature.key] = list.map((year, i) => sum(opes.map(ope => num((ope.amounts[nature.key] || [])[i])))); });
    const byYear = list.map((year, i) => sum(ALL_NATURES.map(nature => byNature[nature.key][i])));
    return { opes, byNature, byYear, byRank: opes.map(total), grand: sum(byYear), years: list.slice() };
  }

  // Total croisé du projet : les OPE 1 à `upTo` (toutes par défaut) lues dans la ligne de Projets.
  function totals(project, upTo) {
    return combine(ranks().filter(rank => rank <= (upTo || MAX)).map(rank => read(project, rank)));
  }

  // Le budget SAISI dans la fiche projet pour UNE ligne OPE (Antoine, 08/12/2026 : « la modale OPE reprend le tableau de répartition des masses par années ») : LA lecture commune de la part d'un projet
  // sur une ligne, par nature (Fonctionnement, Investissement, Personnel) × année. Elle sert au contrôle de gestion (comparer la PART du projet à UB Invest) et à la modale de la ligne OPE : une seule règle.
  //  - la ligne est portée par le ou les rangs dont `Ligne_OPE[_2-4]` la nomme ; le budget est dans les colonnes `c{année}_{masse}[_rang]` de CES rangs, TOUTES années confondues (pas seulement 2026-2029) ;
  //  - `divisible` = faux quand une case de rang porte PLUSIEURS lignes : son montant couvre toutes ces lignes, il ne se découpe pas (`total` vaut alors le montant du rang, à ne pas comparer ligne à ligne) ;
  //  - `held` = faux quand le projet ne porte pas la ligne (tout vaut 0) ; `years` = 2026-2029 plus toute année qui porte un montant, dans l'ordre.
  // Rend { held, divisible, ranks, covers, years, byNature: { F|I|P: { année: montant } }, byYear: { année: montant }, total }. Lecture seule, aucun accès au document.
  const TYPED_COLUMN = /^c(\d{4})_(M10_Fonctionnement|M20_Investissement|M30_Personnel|M00_Sans_masse)(?:_([2-4]))?$/;
  function typedShare(project, ligneId) {
    const row = project || {}, id = Number(ligneId);
    const slots = ranks().map(rank => ({ rank, ids: refIds(row[ligneColumn(rank)]) })).filter(slot => slot.ids.includes(id));
    const share = { held: slots.length > 0, divisible: true, ranks: slots.map(slot => slot.rank), covers: slots.reduce((most, slot) => Math.max(most, slot.ids.length), 0), years: YEARS.slice(), byNature: { F: {}, I: {}, P: {}, S: {} }, byYear: {}, total: 0 };
    if (!slots.length) return share;
    share.divisible = slots.every(slot => slot.ids.length === 1);
    const wanted = new Set(slots.map(slot => slot.rank)), seen = new Set(YEARS);
    Object.keys(row).forEach(column => {
      const match = TYPED_COLUMN.exec(column);
      if (!match || !wanted.has(match[3] ? Number(match[3]) : 1)) return;
      const nature = ALL_NATURES.find(item => item.mass === match[2]), year = Number(match[1]), amount = num(row[column]);
      share.byNature[nature.key][year] = (share.byNature[nature.key][year] || 0) + amount;
      share.byYear[year] = (share.byYear[year] || 0) + amount;
      share.total += amount;
      if (amount !== 0) seen.add(year);
    });
    share.years = Array.from(seen).sort((a, b) => a - b);
    return share;
  }


  // La fiche projet affiche 2026-2029 × trois masses ; elle y ajoute, seulement quand ils portent un montant, la ligne « Sans masse » et les années d'avant 2026 ou d'après 2029 (Antoine, 10/12/2026 : « dans la modale projet
  // uniquement quand la colonne est non vide »). `gridShape` dit ce que la fiche doit montrer pour le rang `rank` d'après la ligne de Projets : { years, noMass }.
  function gridShape(row, rank) {
    const years = new Set(YEARS);
    let noMass = false;
    Object.keys(row || {}).forEach(column => {
      const match = TYPED_COLUMN.exec(column);
      if (!match || (match[3] ? Number(match[3]) : 1) !== rank || num(row[column]) === 0) return;
      years.add(Number(match[1]));
      if (match[2] === NO_MASS.mass) noMass = true;
    });
    return { years: Array.from(years).sort((a, b) => a - b), noMass };
  }
  // Une case que la fiche saisit toujours (2026-2029 × trois masses) ou une case « en plus » (sans masse, autre année) : seules les premières s'écrivent à chaque enregistrement.
  const isStandardColumn = colId => { const match = TYPED_COLUMN.exec(text(colId)); return !!match && YEARS.includes(Number(match[1])) && match[2] !== NO_MASS.mass; };
  // Les colonnes de montants « en plus » que la ligne de Projets porte pour ce rang (sans masse, autres années) : vidées avec l'OPE quand elle quitte le rang.
  const extraColumnsOf = (row, rank) => Object.keys(row || {}).filter(column => { const match = TYPED_COLUMN.exec(column); return !!match && (match[3] ? Number(match[3]) : 1) === rank && !isStandardColumn(column); });
  // Définition d'une colonne de montant « en plus » à créer (Numeric) : sans masse (avec sa bulle d'aide) ou une masse d'une année d'avant 2026 / d'après 2029 ; null si ce n'est pas une colonne de montant.
  function amountDefinition(colId, describe) {
    const match = TYPED_COLUMN.exec(text(colId));
    if (!match) return null;
    if (match[2] === NO_MASS.mass) return noMassDefinition(match[3] ? Number(match[3]) : 1, Number(match[1]));
    const description = describe ? text(describe(baseColumn(colId))) : '';
    return Object.assign({ id: text(colId), isFormula: false, type: 'Numeric' }, description ? { description } : {});
  }

  // Colonnes à créer dans Projets pour les OPE de rang 2 à `upTo` : celles que `existing` (Set de colId connus) n'a pas encore.
  function missingColumns(existing, upTo, describe) {
    const known = existing || new Set();
    const defs = [];
    ranks().filter(rank => rank > 1 && rank <= (upTo || MAX)).forEach(rank => {
      columnDefinitions(rank, describe).forEach(def => { if (!known.has(def.id)) defs.push(def); });
    });
    return defs;
  }

  // Colonnes référence des OPE 2 à `upTo` avec leur colonne affichée : pour régler l'affichage de celles créées avant que le widget le fasse.
  const referenceDisplaySpecs = upTo => ranks().filter(rank => rank > 1 && rank <= (upTo || MAX)).flatMap(rank => columnDefinitions(rank).filter(def => def.display));
  // Au mieux : règle la colonne affichée de ces colonnes dans Grist (jamais bloquant pour l'enregistrement qui l'appelle).
  async function ensureDisplays(upTo) {
    if (!global.CoreGrist || typeof global.CoreGrist.ensureReferenceDisplay !== 'function') return [];
    try { return await global.CoreGrist.ensureReferenceDisplay('Projets', referenceDisplaySpecs(upTo)); }
    catch (error) { console.warn('Colonne affichée des colonnes d\'OPE non réglée :', error.message); return []; }
  }

  // Type d'une ligne OPE (demande d'Antoine du 24/11/2026) : colonne Choice de Lignes_OPE, créée par le widget au premier enregistrement qui en a besoin.
  const LINE_TYPE_COLUMN = 'Type_ligne_OPE';
  const LINE_TYPES = Object.freeze(['Reversement', 'RH', 'Projet']);
  const lineTypeColumn = () => ({
    id: LINE_TYPE_COLUMN, label: 'Type de ligne OPE', type: 'Choice', isFormula: false, widgetOptions: JSON.stringify({ choices: LINE_TYPES.slice() }),
    description: 'Nature de la ligne OPE : Reversement (convention de reversement à un partenaire), RH (personnel) ou Projet (dépenses du projet).'
  });


  // ---------------------------------------------------------------------------------------------------------------------------------------------------------------
  // « Sans masse » (Antoine, 10/12/2026) : la part de chaque projet dans une OPE, telle qu'UB Invest la donne, posée dans la fiche SANS deviner la masse.
  // « la part de chaque projet est forcément dispo sur UB Invest puisque les attributions se font par projet » ; « je te propose une colonne "sans masse" plutôt que de deviner et de risquer des erreurs ».
  // Deux fonctions pures, partagées par l'import UB Invest (« Écrire ») et le correctif « Prendre UB Invest » du contrôle de gestion : une seule règle.
  // ---------------------------------------------------------------------------------------------------------------------------------------------------------------
  const NO_MASS_COLUMN = /^c(\d{4})_M00_Sans_masse(?:_([2-4]))?$/;
  const noMassColumn = (rank, year) => amountColumn(rank, year, NO_MASS);
  const isNoMassColumn = colId => NO_MASS_COLUMN.test(text(colId));
  // Définition de la colonne à créer dans Projets (Numeric, bulle d'aide) : le widget la crée juste avant d'écrire, jamais avant (aucune colonne vide à tout hasard).
  const noMassDefinition = (rank, year) => ({ id: noMassColumn(rank, year), isFormula: false, type: 'Numeric', description: NO_MASS_HELP });
  const cents = value => Math.round(num(value) * 100) / 100;
  const PROGRAM_YEARS = Object.freeze([2022, 2023, 2024, 2025, 2026, 2027, 2028, 2029, 2030]);

  // Le montant attribué à UN projet pour UNE OPE, année par année : `years` = « Attribué AAAA » d'UB Invest, `total` = « Montant attribué » (toutes années). UB Invest ne répartit pas toujours tout par année
  // (10/12/2026, OPE-2022-0452 : 1 175 300 € et aucune année) : le reste non réparti se pose sur l'année de l'OPE (celle de son numéro « OPE-2022-… »), jamais ailleurs, et la restitution le dit (`unsplit`).
  // Rend { wanted: { année: montant }, unsplit: { year, amount } | null, total } ou { error } quand UB Invest répartit par année PLUS que le total attribué (rien ne se pose alors case par case).
  function spreadShare(input, options) {
    const o = options || {}, tolerance = o.tolerance == null ? 0.5 : o.tolerance, programYears = o.programYears || PROGRAM_YEARS;
    const wanted = {};
    let placed = 0;
    Object.keys((input && input.years) || {}).forEach(year => { const amount = num(input.years[year]); if (amount !== 0) wanted[Number(year)] = cents(amount); placed += amount; });
    const total = input && input.total != null && Number.isFinite(Number(input.total)) ? Number(input.total) : placed;
    if (total - placed < -tolerance) return { error: 'UB Invest répartit par année plus que le total attribué : le montant ne se pose pas case par case' };
    let unsplit = null;
    if (total - placed > tolerance) {
      const fromCode = Number((/OPE-(\d{4})-/i.exec(text(input && input.code)) || [])[1]);
      const firstYear = Object.keys(wanted).map(Number).sort((a, b) => a - b).find(year => wanted[year] > 0);
      const year = programYears.includes(fromCode) ? fromCode : (firstYear || programYears[0]);
      unsplit = { year, amount: cents(total - placed) };
      wanted[year] = cents((wanted[year] || 0) + unsplit.amount);
    }
    return { wanted, unsplit, total: cents(total) };
  }

  // Ce que la case « sans masse » du rang `rank` doit porter pour que la part du projet soit celle d'UB Invest : ce qu'UB Invest attribue pour l'année MOINS ce que la fiche a déjà réparti sur les trois masses
  // (la fiche garde la main : une masse saisie n'est JAMAIS modifiée, le reste seul va « sans masse », jamais négatif). Une année que UB Invest ne cite plus et que « sans masse » porte encore est ramenée à 0.
  //  - `row` : la ligne de Projets (null pour un projet qui n'existe pas encore) ; `wanted` : { année: montant } de spreadShare ;
  //  - `options.has(colId)` : la colonne existe dans Projets (défaut : elle est dans `row`) ; `options.isFormula(colId)` : colonne calculée, impossible à écrire.
  // Rend { cells: [{ column, year, value, before, create, typed }], typed: { année: total des trois masses } } ou { why } (colonne calculée : la raison exacte).
  function planNoMass(row, rank, wanted, options) {
    const o = options || {}, source = row || {};
    const has = o.has || (col => col in source), formula = o.isFormula || (() => false);
    const years = new Set(Object.keys(wanted || {}).map(Number));
    Object.keys(source).forEach(col => { const match = NO_MASS_COLUMN.exec(col); if (match && (match[2] ? Number(match[2]) : 1) === rank && num(source[col]) !== 0) years.add(Number(match[1])); });
    const cells = [], typed = {};
    for (const year of Array.from(years).sort((a, b) => a - b)) {
      typed[year] = cents(sum(NATURES.map(nature => num(source[amountColumn(rank, year, nature)]))));
      const want = Math.max(0, cents(num((wanted || {})[year]) - typed[year])), column = noMassColumn(rank, year), exists = has(column), have = exists ? num(source[column]) : 0;
      if (Math.abs(have - want) <= 0.005) continue;
      if (exists && formula(column)) return { why: `la colonne ${column} de Projets est calculée : le widget ne peut pas l'écrire` };
      cells.push({ column, year, value: want, before: exists ? (source[column] == null ? 0 : source[column]) : null, create: !exists, typed: typed[year] });
    }
    return { cells, typed };
  }

  // Règle « sans masse » (valeur = part UB Invest de l'année − masses saisies, reste non réparti sur l'année du N° OPE) : NON VALIDÉE (fil expert, 10/12/2026 : « aucune règle de calcul sans validation »). Tant que
  // `validated` est faux, l'import n'écrit AUCUNE part dans la fiche des projets ; un seul interrupteur à passer à vrai quand Antoine a validé la règle (les tests le lèvent pour leurs propres scénarios).
  const shareRule = { validated: false };

  global.CoreOpes = {
    shareRule, MAX, YEARS, NATURES, NO_MASS, NO_MASS_HELP, ALL_NATURES, PROGRAM_YEARS, noMassColumn, isNoMassColumn, noMassDefinition, spreadShare, planNoMass, gridShape, isStandardColumn, extraColumnsOf, amountDefinition, ACTION_CHOICES, DEFAULT_ACTION, BAILLEURS, DEFAULT_BAILLEUR, BAILLEUR_HELP, bailleurs, bailleurColumn, bailleurDefinition, missingBailleurColumn, LINE_TYPE_COLUMN, LINE_TYPES, lineTypeColumn,
    ranks, ligneColumn, actionColumn, commentColumn, amountColumn, installeColumn, baseColumn, columnsOf, createdColumnsOf, columnDefinitions, missingColumns, referenceDisplaySpecs, ensureDisplays, totalMassColumn, totalYearColumn, totalOpeColumn, crossColumn, totalDefinitions, crossDefinitions, missingTotalColumns, missingCrossColumns,
    ownedSpecs, ownedApplies, ownedColumns, ownedFormula, ownedLegacyFormula,
    refIds, read, total, hasData, count, ligneIds, yearAmount, combine, totals, typedShare
  };
}(window));
