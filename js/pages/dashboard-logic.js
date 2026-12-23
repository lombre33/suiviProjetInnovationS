/**
 * Dashboard financier — règles de calcul (pures : aucun accès au DOM ni à Grist, testées dans tests/suite-dashboard.js).
 *
 * Maquette validée par Antoine le 10/11/2026 ; mise en œuvre le 18/11/2026. « Bilan » 2023-2026 pour l'instant.
 *
 * D'où viennent les chiffres (une seule fonction, buildDataset, lit Grist : changer de source ne touche que celle-là) :
 *  - Attribué, par année : Projets.cAAAA_M10_Fonctionnement + cAAAA_M20_Investissement + cAAAA_M30_Personnel (AAAA = 2023…2026),
 *    plus les mêmes colonnes suffixées _2/_3/_4 des OPE 2 à 4 d'un projet qui en porte plusieurs (js/core/project-opes.js).
 *    Ni Projets.Montant_attribue_Total (il ne somme que 2026-2028) ni Total_AAAA (formules qui renvoient "" à 0).
 *  - Consommé, par année : somme des lignes de la table Depenses_OPE (export FD02 « Consommation détaillée des AE ») dont
 *    Code_operation correspond à une ligne OPE du projet (Projets.Ligne_OPE, ou Ligne_OPE_2/_3/_4 → Lignes_OPE.N_OPE). CP = Total CP consommé,
 *    AE = Total AE consommé ; l'utilisateur choisit la mesure.
 *  - Reliquat « sans année » : Lignes_OPE.totalCPConsomme (un seul total par ligne OPE) moins les CP déjà détaillés dans
 *    Depenses_OPE, quand il est positif. Mesure CP seulement (il n'existe pas de total AE dans Lignes_OPE). Sans ce repli, un
 *    projet dont le détail n'a pas encore été importé afficherait 0 consommé.
 *  - Statut du projet : Projets.Statut_operationnel_projet (Choice ; Statut_Macro est une formule, donc non modifiable).
 *
 * Pastille « écart » (18/11/2026, avec le fil de fusion de l'historique) : sur un projet, elle signale que le consommé de ses lignes OPE
 *    (Lignes_OPE.totalCPConsomme, et Consomme_AE quand la colonne existe) ne correspond pas à la somme du détail Depenses_OPE de ces mêmes
 *    lignes, TOUS exercices confondus (donc indépendante des filtres de la page). Même règle que le contrôle des totaux de l'outil
 *    d'import historique (ImportHistoriqueLogic.checkTotals) : tolérance GAP_TOLERANCE, et un projet dont aucune ligne OPE n'a de détail
 *    est « sans détail » plutôt qu'en écart chiffré (sauf s'il n'a rien consommé : rien à signaler). Rien n'est signalé tant que
 *    Depenses_OPE est vide (détail pas encore importé : tous les projets seraient « sans détail »).
 *
 * Détail par OPE (24/11/2026, plusieurs OPE par projet) : project.opes = une entrée par OPE du projet (rang 1 toujours, rangs 2 à 4 quand ils portent
 *    des données) avec ses lignes OPE, son attribué par année (colonnes de CET OPE) et son consommé (dépenses de ses lignes + reliquat « sans année » ligne par
 *    ligne). Une ligne OPE posée sur deux rangs du même projet n'est comptée qu'au premier. Les totaux du projet restent la somme de toutes les OPE.
 *  - Bailleur de chaque OPE (26/11/2026) : Projets.Bailleur, Bailleur_2/_3/_4 (Choice InnovationS / Idex, vide = InnovationS ; toute autre valeur compte avec Idex). Le Dashboard ne compte
 *    qu'InnovationS par défaut ; la puce « Idex » du bandeau ajoute les OPE Idex. Le calcul est fait OPE par OPE : un projet n'est listé que si une de ses OPE est comptée, ses
 *    montants sont la somme des OPE comptées, et « + Idex » (idexHidden) marque un projet dont une OPE Idex n'est pas comptée. Un projet dont toutes les OPE sont comptées garde ses totaux d'origine.
 *  - Dépenses détaillées par OPE puis par grande masse (26/11/2026) : ope.expenses (dépenses des lignes de l'OPE, une ligne OPE posée sur deux rangs ne compte qu'au premier) classées en
 *    Fonctionnement / Investissement / Personnel d'après Depenses_OPE.Nature_depense (« FCT », « INV », « PRS », « M10 », « M20 », « M30 » ou le libellé de la masse) ; le reste va dans « Autres ».
 *  - Consommé CP d'une ligne OPE : Lignes_OPE.totalCPConsomme seule (l'import UB Invest y écrit le consommé CP ; la colonne Consomme_CP n'existera jamais, décision d'Antoine du 24/11).
 *
 * Choix de présentation : une dépense dont l'exercice sort de 2023-2026 n'est comptée nulle part (elle est signalée en bas de
 * page) ; une dépense dont le code opération ne correspond à aucune ligne OPE de projet va dans le volet « Sans projet
 * rattaché ». Quand une ligne OPE appartient à plusieurs projets, ses dépenses vont au premier (jamais comptées deux fois).
 */
(function (global) {
  'use strict';

  // Années du Dashboard : une puce par année du programme, de 2022 (premier attribué d'UB Invest) à 2030 (fin du programme, Antoine 07/12/2026 : « prévoir dès à présent les années manquantes, décochées par défaut »).
  // Les années à venir (2027-2030) sont affichées mais décochées tant que personne ne les coche ; « Sans année » ne s'affiche que s'il reste un montant sans date.
  const YEARS = global.CoreYears.list(); // UNE seule liste d'années pour tout le widget (js/core/program-years.js, audit C2 du 15/12/2026)
  // Les années à venir (après l'année en cours) sont décochées par défaut ; elles vieillissent seules, lues à chaque calcul (01/01/2027 : 2027 devient l'année en cours, jamais « décochée » par un 2027 écrit en dur).
  const futureYears = () => global.CoreYears.future();
  const defaultYearsList = () => { const future = futureYears(); return YEARS.filter(year => !future.includes(year)); };
  const NO_YEAR = 0;
  const NO_YEAR_LABEL = 'Sans année';
  const NO_PROGRAMME = 'Sans programme';
  const MEASURES = ['CP', 'AE'];
  // Écart toléré entre le consommé d'une ligne OPE et la somme de son détail (euros) : celui de ImportHistoriqueLogic.checkTotals.
  const GAP_TOLERANCE = 0.5;
  const MASSES = ['M10_Fonctionnement', 'M20_Investissement', 'M30_Personnel'];
  // Valeurs de Projets.Statut_operationnel_projet (Choice) : sert quand le schéma n'a pas pu être lu.
  const STATUS_FALLBACK = ['en cours', 'Brouillon', 'En retard', 'cloturé avec Reliquat à traiter', 'Cloturé et reliquat traités', 'En attente des dispo des fonds', 'Suposé cloturé sans information sur ...'];
  // Couleurs des pastilles de statut : des jetons de css/theme.css (clair d'origine, version sombre quand Grist est en thème sombre), jamais un code en dur : la pastille doit se lire dans les deux thèmes.
  const statusTokens = (key, bg, fg, dot) => ({ bg: `var(--st-${key}-bg,${bg})`, fg: `var(--st-${key}-ink,${fg})`, dot: `var(--st-${key}-dot,${dot})` });
  const STATUS_COLORS = {
    'en cours': statusTokens('en-cours', '#e8f0fe', '#1d4fb8', '#2f6fed'),
    'Brouillon': statusTokens('brouillon', '#eef1f6', '#475467', '#98a2b3'),
    'En retard': statusTokens('en-retard', '#fbe9e9', '#b42323', '#d84343'),
    'cloturé avec Reliquat à traiter': statusTokens('reliquat-a-traiter', '#fef3c7', '#7c4a03', '#d97706'),
    'Cloturé et reliquat traités': statusTokens('reliquat-traites', '#e5f6ee', '#146c47', '#1a8f5e'),
    'En attente des dispo des fonds': statusTokens('attente-fonds', '#eceff7', '#444f78', '#7a86b6'),
    'Suposé cloturé sans information sur ...': statusTokens('suppose-clos', '#f3f0fa', '#5b4b8a', '#8b7bc0')
  };
  const STATUS_NEUTRAL = statusTokens('brouillon', '#eef1f6', '#475467', '#98a2b3');

  // --- Petits outils -----------------------------------------------------------------------------
  const text = value => (value == null ? '' : String(value).trim());
  const num = value => { const n = Number(value); return Number.isFinite(n) ? n : 0; };
  const fold = value => text(value).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  // Les codes opération s'écrivent avec ou sans espaces, en majuscules ou non selon l'export : on les compare sans.
  const opeKey = value => text(value).replace(/\s+/g, '').toUpperCase();
  function refId(value) {
    const raw = value && typeof value === 'object' ? (value.id ?? value.rowId) : value;
    const id = Number(raw);
    return Number.isFinite(id) && id > 0 ? id : 0;
  }
  // ReferenceList Grist : ['L', 3, 5] (le repère 'L' est réel) ; un identifiant seul est aussi accepté.
  function refIds(value) {
    if (Array.isArray(value)) return value.filter((item, i) => !(i === 0 && item === 'L')).map(refId).filter(Boolean);
    const id = refId(value);
    return id ? [id] : [];
  }
  // Date Grist : secondes depuis 1970 → AAAA-MM-JJ ('' quand vide).
  function isoDate(value) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value === 0) return '';
    return new Date(value * 1000).toISOString().slice(0, 10);
  }
  // ChoiceList Grist : ['L', 'a', 'b'] (le repère 'L' est réel) ; un tableau simple ou un texte séparé par des virgules est aussi accepté.
  function choiceList(value) {
    const list = Array.isArray(value) ? (value[0] === 'L' ? value.slice(1) : value) : (typeof value === 'string' && value.trim() ? value.split(',') : []);
    return list.map(text).filter(Boolean);
  }
  // Historique de la date de fin d'une OPE (Antoine, 04/12/2026 : « au passage de la souris sur la date de fin on voit l'historique, s'il y a eu des prolongations ») : l'import UB Invest
  // écrit `Lignes_OPE.Date_fin_OPE` seulement quand elle change et note chaque écriture dans Import_Journal (`Apres` = champs écrits, `Avant` = valeurs d'avant, JSON). On relit ce
  // journal : { identifiant de ligne OPE → [{ at, from, to, created }] } du plus ancien au plus récent ; un lot annulé ne compte pas.
  function endHistory(journalRows) {
    const byLine = new Map();
    (journalRows || []).forEach(row => {
      if (!row || row.Table_modifiee !== 'Lignes_OPE' || row.Annule || !Number(row.Ligne)) return;
      let after = null, before = null;
      try { after = JSON.parse(row.Apres || 'null'); before = JSON.parse(row.Avant || 'null'); } catch (err) { return; }
      if (!after || typeof after !== 'object' || !('Date_fin_OPE' in after)) return;
      const to = isoDate(after.Date_fin_OPE), from = before && typeof before === 'object' ? isoDate(before.Date_fin_OPE) : '';
      if (!to && !from) return;
      const list = byLine.get(Number(row.Ligne)) || [];
      list.push({ at: text(row.Horodatage), from, to, created: row.Operation === 'ajout' || !from });
      byLine.set(Number(row.Ligne), list);
    });
    byLine.forEach(list => list.sort((a, b) => a.at.localeCompare(b.at)));
    return byLine;
  }
  // Axe et actions d'un programme : colonnes de choix à l'origine, mais Grist rend des IDENTIFIANTS dès qu'elles sont converties en références (« 11 » au lieu du nom de l'action,
  // Antoine 04/12/2026). `names` = { identifiant → nom } lu dans la table cible (colonne affichée) ; un nombre sans nom connu s'affiche « #11 », jamais « 11 » nu.
  const refItems = value => (Array.isArray(value) ? (value[0] === 'L' ? value.slice(1) : value) : (typeof value === 'string' ? value.split(',') : (value == null || value === 0 ? [] : [value])));
  function namesOf(value, names) {
    return refItems(value).map(item => (typeof item === 'number' ? ((names && names.get(item)) || (item ? `#${item}` : '')) : text(item))).filter(Boolean);
  }
  // Nom d'une ligne de la table cible : la colonne affichée réglée dans Grist ; à défaut une colonne de nom usuelle, puis la première colonne texte.
  const NAME_COLUMNS = ['Nom', 'Name', 'Libelle', 'Libellé', 'Titre', 'Action', 'Actions', 'Axe', 'Label', 'Acronyme', 'Programme'];
  function refRowName(row, column) {
    if (column && row[column] != null && text(row[column])) return text(row[column]);
    const known = NAME_COLUMNS.find(col => row[col] != null && typeof row[col] === 'string' && text(row[col]));
    if (known) return text(row[known]);
    const first = Object.keys(row).find(key => !/^(id|manualSort|gristHelper_)/.test(key) && typeof row[key] === 'string' && text(row[key]));
    return first ? text(row[first]) : '';
  }
  const refNameMap = (rows, column) => new Map((rows || []).map(row => [Number(row.id), refRowName(row, column)]).filter(([id, name]) => id && name));
  const NO_AXE = 'Sans axe renseigné';
  const NO_ACTION = 'Sans action renseignée';
  // Bailleur d'une OPE : vide ou InnovationS → 'inn', tout le reste (Idex, autre bailleur) → 'idx'.
  const bailleurClass = value => { const f = fold(value); return !f || f === 'innovations' ? 'inn' : 'idx'; };
  // LA lecture unique du filtre Financeur (Antoine, 08/12/2026 : « une seule source des filtres actifs, une seule fonction de filtrage ») : la liste du Dashboard (`scopeOf`), ses alertes et le contrôle de gestion
  // (Montants) l'appellent au lieu de recopier la règle. view : { innovations, idex } (l'état du sous-header) ; sans view, tout est compté. Les deux décochés = InnovationS (jamais aucun financeur).
  //   counted(item) : l'objet porte un `bailleur` (OPE, unité…) du financeur choisi ?     mode : 'inn' | 'idex' | 'both'.
  //   keeps(classe)  : la classe d'un financeur ('inn' | 'idx') est-elle comptée ?   Accepte aussi le mode du sous-header ('inn' | 'idex' | 'both') à la place de view.
  function financeurScope(view) {
    const fromMode = typeof view === 'string' ? { innovations: view !== 'idex', idex: view === 'idex' || view === 'both' } : view;
    const includeIdx = !!(fromMode && fromMode.idex), includeInn = !fromMode || fromMode.innovations !== false || !includeIdx;
    const keeps = fromMode ? (cls => (cls === 'inn' ? includeInn : includeIdx)) : (() => true);
    return { includeInn, includeIdx, keeps, counted: item => keeps(bailleurClass(item.bailleur)), mode: includeIdx ? (includeInn ? 'both' : 'idex') : 'inn' };
  }
  const bailleurLabel = value => text(value) || 'InnovationS';
  // Grande masse d'une dépense FD02 d'après Nature_depense (colonne « Nature Dépenses » du fichier BO, vérifiée par Antoine le 08/12/2026) :
  //  - les CODES du fichier : FCT = fonctionnement, INV = investissement, PRS = personnel (casse, accents, espaces sans importance ; une suite après le code est permise : « FCT - Fonctionnement ») ;
  //  - « M10 »/« M20 »/« M30 » (avec ou sans suite) ou le libellé de la masse ; '' = non classée.
  // La masse n'est JAMAIS stockée à la place de la nature : elle se lit à l'affichage, donc les lignes déjà importées sont classées sans réimport.
  const MASSE_LABELS = { M10_Fonctionnement: 'Fonctionnement', M20_Investissement: 'Investissement', M30_Personnel: 'Personnel' };
  const MASSE_CODES = { fct: 'M10_Fonctionnement', inv: 'M20_Investissement', prs: 'M30_Personnel' };
  function masseOf(nature) {
    const f = fold(nature).replace(/\s+/g, '');
    if (!f) return '';
    const code = /^(fct|inv|prs)(?![a-z])/.exec(f);
    if (code) return MASSE_CODES[code[1]];
    if (/^m?10(?!\d)/.test(f) || f.includes('fonctionnement')) return 'M10_Fonctionnement';
    if (/^m?20(?!\d)/.test(f) || f.includes('investissement')) return 'M20_Investissement';
    if (/^m?30(?!\d)/.test(f) || f.includes('personnel')) return 'M30_Personnel';
    return '';
  }
  // Masse choisie à la main dans l'import BO quand la nature n'est pas reconnue : colonne `Masse` de Depenses_OPE (« M10_Fonctionnement »…), que l'import du fichier n'écrase jamais.
  const MASSE_CHOICE_COLUMN = 'Masse';
  const chosenMasse = value => { const v = text(value); return MASSES.includes(v) ? v : ''; };
  // La masse d'une ligne de Depenses_OPE : celle que dit sa nature d'abord (le fichier fait foi), sinon celle qui a été choisie ; '' = à régler.
  const masseOfLine = row => masseOf(row && row.Nature_depense) || chosenMasse(row && row[MASSE_CHOICE_COLUMN]);
  const yearLabel = year => (year === NO_YEAR ? NO_YEAR_LABEL : String(year));
  // Consommé CP d'une ligne OPE : totalCPConsomme (l'import UB Invest y écrit le consommé CP, il n'y a pas de colonne Consomme_CP).
  const lineCP = line => num(line.totalCPConsomme);
  const BUDGET_YEARS = global.CoreYears.budget(); // les années de budget saisi dans la fiche projet (colonnes cAAAA_… de Projets)
  // Montant attribué d'une année sur l'OPE d'un rang (rang 1 = colonnes historiques, 2 à 4 = colonnes suffixées).
  function rankAmount(row, year, rank, opes) {
    if (opes) return opes.yearAmount(row, year, [rank]);
    return rank === 1 ? MASSES.reduce((sum, mass) => sum + num(row[`c${year}_${mass}`]), 0) : 0;
  }
  // Montants de l'import UB Invest portés par une ligne OPE (30/11/2026) : `Montant_attribue` (attribué AE, toutes années) et `Attribue_2022…2026`,
  // `Bailleur` (ChoiceList notée par l'import). Colonnes créées par l'import : absentes tant qu'il n'a pas écrit, d'où `hasAttAE` / `attYears`.
  const OPE_YEARS = global.CoreYears.attribue(); // les années dont l'import écrit une colonne Attribue_AAAA : toutes celles du programme (audit C2 : plus d'arrêt à 2026)
  // Bailleur d'une OPE d'après ses lignes `Lignes_OPE.Bailleur` (l'import le note là, 30/11/2026 : on ne lit plus `Projets.Bailleur` pour un projet importé) ;
  // '' tant qu'aucune ligne n'en porte (projet pas encore importé : repli sur Projets). Une OPE à plusieurs financeurs reste une seule ligne, aux montants
  // additionnés : si InnovationS en fait partie elle compte côté InnovationS (la part Idex ne peut pas être séparée), sinon c'est le premier financeur.
  function bailleurFromLines(lines) {
    const list = Array.from(new Set([].concat(...lines.map(line => choiceList(line.Bailleur)))));
    if (!list.length) return '';
    return list.find(item => bailleurClass(item) === 'inn') || list[0];
  }
  // Fin de l'OPE : celle de la ligne OPE (`Date_fin_OPE`, écrite par l'import, avec son historique), à défaut celle du dernier export UB Invest (pas encore écrite : `endFrom` = 'export').
  function endOfOpe(ope) {
    const written = ope.lines.map(line => line.end).filter(Boolean).sort().pop() || '';
    if (written) return { end: written, endFrom: 'grist' };
    const exported = (ope.exportDates && ope.exportDates.end) || '';
    return exported ? { end: exported, endFrom: 'export' } : { end: '', endFrom: '' };
  }
  function lineInfo(line) {
    const attYears = {};
    YEARS.forEach(year => { attYears[year] = num(line[`Attribue_${year}`]); }); // une année sans colonne vaut 0
    const attAE = num(line.Montant_attribue);
    return {
      id: line.id, key: opeKey(line.N_OPE), code: text(line.N_OPE), libelle: text(line.N_OPE_LibelleOperation), CP: lineCP(line), AE: num(line.Consomme_AE),
      attAE, hasAttAE: attAE > 0, attYears, bailleurs: choiceList(line.Bailleur),
      // Disponible d'UB Invest (AE et CP) : lu par le contrôle de gestion (positionné retrouvé = consommé + disponible, 04/12/2026).
      dispoAE: num(line.Disponible_AE), dispoCP: num(line.Disponible_CP), hasDispo: Object.prototype.hasOwnProperty.call(line, 'Disponible_AE'), hasConso: num(line.Consomme_AE) > 0 || lineCP(line) > 0 || num(line.Disponible_AE) > 0 || num(line.Disponible_CP) > 0, // des montants d'UB Invest sont là (un 0 partout = rien lu : pas un positionné nul)
      // Date de fin de l'OPE (Antoine, 01/12/2026 : le Dashboard prend la fin de l'OPE) : colonne `Date_fin_OPE`, à écrire par l'import UB Invest ; '' tant qu'elle n'existe pas.
      end: isoDate(line.Date_fin_OPE)
    };
  }
  // Attribué d'une OPE par financeur (Antoine, 04/12/2026 : « 100 920 € de 2022, ça paraît bizarre qu'il y ait des fonds InnovationS en 2022, c'est peut-être un autre financeur ? »).
  // La ligne OPE additionne toutes les lignes de l'export (financeur × ligne budgétaire) : son attribué, par année, mélange donc les financeurs d'une OPE co-financée. L'export garde le détail :
  // on le relit ici (Import_Financements, dernières versions) pour dire QUI a attribué quoi. Le consommé (AE, CP) vaut pour toute l'OPE et ne se répartit pas par financeur : les pourcentages
  // restent ceux de l'OPE entière.
  // lines : lignes d'export (N_OPE, Financeur, Montant_attribue, Attribue_2022…2026) ; renvoie Map(code OPE normalisé → [{ name, inn, att, years }]), InnovationS d'abord puis par montant.
  const NO_FINANCEUR = 'Financeur non précisé'; // nom donné à une ligne d'export sans financeur : ce n'est PAS un autre financeur, juste un financeur inconnu
  // `names` (sur la Map rendue) : Map(code → { projets, programmes }), les noms qu'UB Invest donne à l'OPE, pour la nommer quand Grist ne l'a pas encore (Contrôle de gestion, « Pas encore dans Grist »).
  function financeurSplit(lines) {
    const byOpe = new Map(), names = new Map();
    (lines || []).forEach(line => {
      const key = opeKey(line.N_OPE);
      if (!key) return;
      const name = text(line.Financeur) || NO_FINANCEUR;
      const group = byOpe.get(key) || new Map();
      // `unknown` : la ligne ne dit pas qui finance (ce n'est pas « un autre financeur ») ; `code` : le N° OPE tel qu'il est écrit, pour les listes du rapprochement.
      const item = group.get(fold(name)) || { name, code: text(line.N_OPE), unknown: !text(line.Financeur), inn: !!text(line.Financeur) && bailleurClass(name) === 'inn', att: 0, years: {} };
      item.att += num(line.Montant_attribue);
      OPE_YEARS.forEach(year => { item.years[year] = (item.years[year] || 0) + num(line[`Attribue_${year}`]); });
      group.set(fold(name), item);
      byOpe.set(key, group);
      const known = names.get(key) || { projets: [], programmes: [] };
      [['projets', line.Projet], ['programmes', line.Programme]].forEach(([list, value]) => { if (text(value) && !known[list].includes(text(value))) known[list].push(text(value)); });
      names.set(key, known);
    });
    const order = (a, b) => (a.inn === b.inn ? b.att - a.att || a.name.localeCompare(b.name, 'fr') : (a.inn ? -1 : 1));
    return Object.assign(new Map(Array.from(byOpe, ([key, group]) => [key, Array.from(group.values()).sort(order)])), { names });
  }
  // Lignes de l'export UB Invest qui comptent : les envois valides (ni refusés, ni annulés, ni essais), dernière version de chaque ligne — mêmes règles que la page d'import.
  function exportLinesRaw(rows, lots) {
    const active = global.ImportLotsLogic ? global.ImportLotsLogic.activeRows(rows || [], lots || []) : (rows || []);
    return global.ImportHistoriqueLogic ? global.ImportHistoriqueLogic.latestVersions(active).lines : active;
  }
  // Les mêmes lignes, lues selon le réglage « Montants négatifs » (NegativeAmounts : un montant négatif y vaut 0 tant qu'il n'est pas « inclus »). Toute page qui additionne l'export passe par ici.
  function exportLines(rows, lots) {
    const lines = exportLinesRaw(rows, lots);
    return global.NegativeAmounts ? global.NegativeAmounts.apply('export', lines) : lines;
  }
  // R3 (Antoine, 14/12/2026 : « les financements acceptés sans N° OPE, oui ils ont bien été attribués » ; « pas d'autre opération que des sommes de lignes ») : les lignes du DERNIER envoi valide qui n'ont pas de
  // N° OPE comptent dans le total d'UB Invest, au même titre que les autres, et sont LISTÉES : jamais écartées. Une ligne par financement (la même clé que les autres : projet, financeur, ligne budgétaire) ; une
  // ligne qui n'a ni N° OPE ni nom de projet reste là aussi (son montant est dans le total d'UB Invest, rien ne le fait disparaître). Chaque ligne est celle de l'export, champs intacts (id, Projet, Programme,
  // Financeur, Montant_attribue, Attribue_AAAA…) : aucun montant n'est calculé ici, et le widget ne rattache jamais seul une ligne à un projet (rapprochement par le NOM, côté contrôle de gestion).
  // `noOpeLinesRaw` : tel que l'envoi le porte ; `noOpeLines` : lu selon le réglage « Montants négatifs » (un négatif y vaut 0 tant qu'il n'est pas affiché), comme `exportLines`. Le filtre financeur n'est PAS appliqué ici.
  function noOpeLinesRaw(rows, lots) {
    const IH = global.ImportHistoriqueLogic;
    if (!IH) return [];
    const active = global.ImportLotsLogic ? global.ImportLotsLogic.activeRows(rows || [], lots || []) : (rows || []);
    const nameless = active.filter(row => !text(row.N_OPE) && !text(row.Projet)).map(row => Object.assign({}, row, { _key: `|${row.id}` }));
    return IH.latestVersions(active).bare.concat(nameless).sort((a, b) => Number(a.id) - Number(b.id));
  }
  function noOpeLines(rows, lots) {
    const lines = noOpeLinesRaw(rows, lots);
    return global.NegativeAmounts ? global.NegativeAmounts.apply('export', lines) : lines;
  }
  // Les financeurs d'une OPE de projet (ses lignes OPE) : fusionnés par nom ; vide quand un seul financeur apporte de l'argent (rien à signaler).
  function financeursOfOpe(split, keys) {
    if (!(split instanceof Map)) return [];
    const merged = new Map();
    Array.from(new Set(keys.filter(Boolean))).forEach(key => (split.get(key) || []).forEach(item => {
      const mine = merged.get(fold(item.name)) || { name: item.name, inn: item.inn, att: 0, years: {} };
      mine.att += item.att;
      OPE_YEARS.forEach(year => { mine.years[year] = (mine.years[year] || 0) + (item.years[year] || 0); });
      merged.set(fold(item.name), mine);
    }));
    const list = Array.from(merged.values()).filter(item => item.att > 0 || OPE_YEARS.some(year => item.years[year] > 0));
    return list.length > 1 ? list.sort((a, b) => (a.inn === b.inn ? b.att - a.att : (a.inn ? -1 : 1))) : [];
  }
  // Bailleur RÉEL d'une OPE d'après l'export d'UB Invest (Antoine, 08/12/2026 : « avec le filtre InnovationS, ça ne devrait même pas apparaître » : OPE-2021-0730 est financée par le MESRI, OPE-2021-0430 par l'IDEX).
  // Une ligne OPE dont le bailleur n'est pas noté (l'import n'a pas pu le noter : financeur absent de Grands programmes, ou ligne jamais réécrite) valait « InnovationS » par défaut ; or l'export, déjà dans Grist, dit
  // qui finance. Même règle que `bailleurFromLines` : InnovationS dès qu'il fait partie des financeurs, sinon le plus gros. Une ligne d'export sans financeur ne dit rien (jamais « un autre financeur »), une OPE absente de
  // l'export non plus : '' = on ne sait pas (le repli reste le projet, puis InnovationS).
  // split : `financeurSplit` ; keys : N° OPE normalisés (les lignes OPE d'un même rang de projet).
  function bailleurFromExport(split, keys) {
    if (!(split instanceof Map)) return '';
    const merged = new Map();
    Array.from(new Set((keys || []).filter(Boolean))).forEach(key => (split.get(key) || []).forEach(item => {
      if (item.name === NO_FINANCEUR) return;
      const mine = merged.get(fold(item.name)) || { name: item.name, inn: item.inn, att: 0 };
      mine.att += item.att;
      merged.set(fold(item.name), mine);
    }));
    const list = Array.from(merged.values());
    if (!list.length) return '';
    return (list.find(item => item.inn) || list.sort((a, b) => b.att - a.att || a.name.localeCompare(b.name, 'fr'))[0]).name;
  }
  // Décisions d'UB Invest d'une OPE (Antoine, 04/12/2026 : « OPE-2024-0020 a deux lignes sur UB Invest (2023 et 2026, une réattribution) ; sur mon Dashboard j'ai la somme fusionnée des deux et pas de tag »).
  // La ligne OPE additionne toutes les décisions : l'export réunit les décisions d'une ligne de financement en une seule (N° décision et Montant attribué), et garde le détail dans sa colonne
  // « Détail des décisions » (`Detail_decisions`, JSON `[{ n, d, a, s }]` : numéro, date, montant, statuts ; lue comme la page d'import, ImportHistoriqueLogic.parseDecisions). On la relit pour
  // montrer « 2 décisions » et leurs montants, sans jamais affirmer que la seconde est une réattribution ou une prolongation (seul le Type d'une ligne de Projets le dit). Export sans cette colonne : rien.
  // lines : lignes d'export (N_OPE, Financeur, Detail_decisions) ; renvoie Map(code OPE normalisé → [{ number, date (AAAA-MM-JJ ou ''), att, financeurs }]), la plus ancienne d'abord.
  const decisionOrder = (a, b) => (a.date || '9999').localeCompare(b.date || '9999') || a.number.localeCompare(b.number, 'fr', { numeric: true });
  function decisionSplit(lines) {
    const byOpe = new Map();
    const IH = global.ImportHistoriqueLogic;
    if (!IH || !IH.parseDecisions) return byOpe;
    (lines || []).forEach(line => {
      const key = opeKey(line.N_OPE);
      if (!key) return;
      const financeur = text(line.Financeur);
      IH.parseDecisions(line.Detail_decisions).forEach(decision => {
        if (IH.decisionKind(decision) === 'ign') return; // refusée ou pas encore acceptée, sans montant : ce n'est pas une décision qui compte
        const group = byOpe.get(key) || new Map();
        const item = group.get(decision.number) || { number: decision.number, date: decision.date == null ? '' : new Date(decision.date * 1000).toISOString().slice(0, 10), att: 0, financeurs: [] };
        item.att += num(decision.amount);
        if (financeur && !item.financeurs.includes(financeur)) item.financeurs.push(financeur);
        group.set(decision.number, item);
        byOpe.set(key, group);
      });
    });
    return new Map(Array.from(byOpe, ([key, group]) => [key, Array.from(group.values()).sort(decisionOrder)]));
  }
  // Installé d'une OPE chez UB Invest (R5, Antoine 10/12/2026) : son « Montant total » (montantHtOpe de la synthèse d'OPE), lu TEL QUEL dans la colonne facultative `Installe` du dernier envoi valide, jamais recalculé
  // (ni engagé + disponible, ni somme des exercices). La même valeur est portée par toutes les lignes d'une OPE ; le script la laisse vide quand les exercices divergent. Rend
  // Map(N° OPE normalisé → { state: 'read' | 'unread' | 'divergent', value }) : « read » = une valeur (0 compris), « unread » = colonne absente ou vide (« non lu »), « divergent » = des valeurs différentes d'une ligne à
  // l'autre de la même OPE (aucune n'est choisie : ce serait une règle).
  // GARDE-FOU « colonne pas encore envoyée » : un envoi dont AUCUNE ligne ne porte un installé non nul n'a pas porté la colonne (Grist peut remplir à 0 les anciennes lignes quand le widget crée une colonne numérique,
  // avant que le script n'envoie la première fois « Installé ») : tout est « non lu », jamais un « 0 » qui ferait croire à 199 OPE non installées. Ce n'est pas une règle de calcul : un 0 d'une OPE reste lu
  // dès que l'envoi porte au moins un installé.
  // POURQUOI « pas reçu » (Antoine, 14/12 : « super clair sur les feedback pour remonter à la source ») : chaque OPE non lue porte sa cause dans `why`, pour que l'écran dise quoi faire :
  //   'no-column' : la colonne `Installe` n'existe pas dans l'envoi lu (le widget ne l'a pas encore créée : ouvrir la page Import UB Invest) ;
  //   'not-sent'  : la colonne existe mais AUCUNE OPE ne porte un installé non nul (script pas à jour ou pas relancé : le garde-fou ci-dessus) ;
  //   'empty'     : la colonne est portée pour d'autres OPE mais PAS pour celle-ci (le script l'a laissée vide : pas de ligne comptable, pas de « Montant total » dans l'API, ou totaux différents d'un exercice à l'autre) ;
  // et, pour une OPE « divergent », `values` = ses valeurs distinctes (aucune n'est choisie). Une OPE absente de la Map n'est pas dans le dernier envoi (cause 'absent', dite par le contrôle de gestion).
  function installeSplit(lines) {
    const byOpe = new Map();
    let carried = false, columnSeen = false;
    (lines || []).forEach(line => {
      const key = opeKey(line.N_OPE);
      if (!key) return;
      if (Object.prototype.hasOwnProperty.call(line, 'Installe')) columnSeen = true;
      const item = byOpe.get(key) || { state: 'unread', value: null, why: null, values: null, seen: [] };
      const raw = line.Installe;
      if (raw !== null && raw !== undefined && String(raw).trim() !== '' && Number.isFinite(Number(raw))) {
        item.seen.push(Number(raw));
        if (Number(raw) !== 0) carried = true;
      }
      byOpe.set(key, item);
    });
    byOpe.forEach(item => {
      if (carried && item.seen.length) {
        const first = item.seen[0];
        if (item.seen.every(value => Math.abs(value - first) <= 0.005)) { item.state = 'read'; item.value = first; } else { item.state = 'divergent'; item.why = 'divergent'; item.values = Array.from(new Set(item.seen)).sort((a, b) => a - b); }
      } else item.why = !columnSeen ? 'no-column' : (!carried ? 'not-sent' : 'empty');
      delete item.seen;
    });
    return byOpe;
  }
  // Consommé et disponible d'une OPE tels que le DERNIER envoi les donne (audit C1 « bis », recette du fil expert 17/12/2026 : « engagé et payé lisent eux aussi la copie de Grist : c'est le même défaut »).
  // UB Invest calcule, le widget LIT (R1) : aucune règle de plus, c'est la fonction de l'import (`ImportHistoriqueLogic.aggregateOpe`, la même qui écrit la ligne OPE) qui lit les lignes de l'OPE ; ce que
  // l'envoi ne donne pas reste `null` (jamais un 0 inventé). `att` = la somme de TOUTES les lignes de l'OPE, négatifs compris : ce que l'import écrit sur la ligne OPE (le réglage des négatifs ne la change pas ; il
  // ne joue que sur ce que le Contrôle affiche). lines : lignes du dernier envoi valide ; renvoie Map(code OPE normalisé → { att, AE, CP, dispoAE, dispoCP, conflict }).
  function consommeSplit(lines) {
    const out = new Map(), IH = global.ImportHistoriqueLogic;
    if (!IH || typeof IH.aggregateOpe !== 'function') return out;
    const byOpe = new Map();
    (lines || []).forEach(line => {
      const key = opeKey(line.N_OPE);
      if (!key) return;
      if (!byOpe.has(key)) byOpe.set(key, []);
      byOpe.get(key).push(line);
    });
    byOpe.forEach((group, key) => {
      const found = IH.aggregateOpe(group), pick = id => (found[id] === undefined ? null : found[id]);
      out.set(key, { att: pick('Montant_attribue'), AE: pick('Consomme_AE'), CP: pick(IH.CP_COLUMN), dispoAE: pick('Disponible_AE'), dispoCP: pick('Disponible_CP'), conflict: !!found.conflict });
    });
    return out;
  }
  // Début et fin d'une OPE d'après le dernier export d'UB Invest (Antoine, 04/12/2026 : « je n'étais pas censé avoir mes dates de début et de fin d'OPE ? ») : les colonnes « Date début » et « Date fin » de l'export
  // sont celles de l'OPE (`dateDebutOpe`, `dateFinOpe` du script d'export), une valeur par ligne de financement. Le début de l'OPE est le plus ancien, la fin la plus tardive. Lues dans l'export déjà dans
  // Grist (rien à écrire) : elles apparaissent dès le chargement de l'export, sans attendre « Écrire » dans l'import.
  // lines : lignes d'export (N_OPE, Date_debut, Date_fin) ; renvoie Map(code OPE normalisé → { start, end } en AAAA-MM-JJ, '' quand l'export n'en donne pas).
  function opeDatesSplit(lines) {
    const byOpe = new Map();
    (lines || []).forEach(line => {
      const key = opeKey(line.N_OPE);
      if (!key) return;
      const start = isoDate(typeof line.Date_debut === 'number' ? line.Date_debut : NaN), end = isoDate(typeof line.Date_fin === 'number' ? line.Date_fin : NaN);
      if (!start && !end) return;
      const known = byOpe.get(key) || { start: '', end: '' };
      if (start && (!known.start || start < known.start)) known.start = start;
      if (end && end > known.end) known.end = end;
      byOpe.set(key, known);
    });
    return byOpe;
  }
  // Les dates d'une OPE de projet (ses lignes OPE) : le plus ancien début et la fin la plus tardive de leurs lignes d'export.
  function datesOfOpe(split, keys) {
    const out = { start: '', end: '' };
    if (!(split instanceof Map)) return out;
    Array.from(new Set(keys.filter(Boolean))).forEach(key => {
      const item = split.get(key);
      if (!item) return;
      if (item.start && (!out.start || item.start < out.start)) out.start = item.start;
      if (item.end && item.end > out.end) out.end = item.end;
    });
    return out;
  }
  // Les décisions d'une OPE de projet (ses lignes OPE) : fusionnées par numéro ; vide tant qu'il n'y en a pas au moins deux (rien à signaler).
  function decisionsOfOpe(split, keys) {
    if (!(split instanceof Map)) return [];
    const merged = new Map();
    Array.from(new Set(keys.filter(Boolean))).forEach(key => (split.get(key) || []).forEach(item => {
      const mine = merged.get(item.number) || { number: item.number, date: item.date, att: 0, financeurs: [] };
      mine.att += item.att;
      item.financeurs.forEach(name => { if (!mine.financeurs.includes(name)) mine.financeurs.push(name); });
      merged.set(item.number, mine);
    }));
    return merged.size > 1 ? Array.from(merged.values()).sort(decisionOrder) : [];
  }
  // Attribué lu sur les lignes OPE d'un ensemble d'OPE de projets (une ligne posée sur deux rangs, ou sur deux projets, ne compte qu'une fois).
  // `complete` : chaque ligne porte un montant importé (sinon on retombe sur le budget saisi du projet, qui sert de repli).
  function opeAttribue(opes) {
    const seen = new Set();
    let amount = 0, count = 0, missing = 0;
    (opes || []).forEach(ope => ope.lines.forEach(line => {
      const id = line.id != null ? line.id : `#${seen.size}`;
      if (seen.has(id)) return;
      seen.add(id);
      count += 1;
      if (line.hasAttAE) amount += line.attAE; else missing += 1;
    }));
    return { amount, lines: count, missing, complete: count > 0 && missing === 0 };
  }

  // Une entrée par OPE du projet : le rang 1 toujours, les rangs 2 à 4 seulement quand ils portent des données.
  function opeEntries(row, ligneById, opes) {
    const ranks = opes ? opes.ranks().filter(rank => rank === 1 || opes.hasData(opes.read(row, rank))) : [1];
    return ranks.map(rank => {
      const read = opes ? opes.read(row, rank) : null;
      const ids = read ? read.ligneIds : refIds(row.Ligne_OPE);
      const att = {};
      const attMasse = {};
      MASSES.forEach(mass => { attMasse[mass] = {}; });
      YEARS.forEach(year => {
        att[year] = rankAmount(row, year, rank, opes);
        MASSES.forEach(mass => { attMasse[mass][year] = num(row[`c${year}_${mass}${rank > 1 ? `_${rank}` : ''}`]); });
      });
      const lines = ids.map(id => ligneById.get(id)).filter(Boolean);
      return {
        rank, ligneIds: ids, att, attMasse, budget: BUDGET_YEARS.reduce((sum, year) => sum + rankAmount(row, year, rank, opes), 0),
        // Le financeur : celui noté sur la ligne OPE ; à défaut (buildDataset, plus bas) celui de l'export d'UB Invest ; à défaut celui du projet, puis InnovationS.
        bailleur: bailleurFromLines(lines) || bailleurLabel(read ? read.bailleur : ''), bailleurFrom: bailleurFromLines(lines) ? 'ligne' : 'projet',
        lines: lines.map(lineInfo),
        cons: null, keys: new Set(), expenses: []
      };
    });
  }

  // Montants : « 719 200 € » (jamais de centimes), et « 0,7 M€ » / « 493 k€ » pour les graphiques.
  function eur(value) {
    const n = Math.round(num(value));
    return `${n < 0 ? '-' : ''}${String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} €`;
  }
  // Avec les centimes quand il y en a (UB Invest affiche « 7 613 987,04 € ») : un rapprochement « à l'euro près » qui arrondit ne peut pas être comparé au centime à l'écran d'UB Invest.
  function eurExact(value) {
    const n = Math.round(num(value) * 100) / 100;
    if (Math.abs(n - Math.round(n)) < 0.005) return eur(n);
    const [whole, cents] = Math.abs(n).toFixed(2).split('.');
    return `${n < 0 ? '-' : ''}${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')},${cents} €`;
  }
  function compact(value) {
    const n = num(value);
    if (n >= 1e6) return `${String(Math.round(n / 1e5) / 10).replace('.', ',')} M€`;
    if (n >= 1000) return `${Math.round(n / 1e3)} k€`;
    return n > 0 ? `${Math.round(n)} €` : '0 €';
  }
  const pctN = (cons, att) => (att > 0 ? Math.round((cons / att) * 100) : 0);
  // Pourcentage affiché (Antoine, 01/12/2026 : 5 797 € sur 5 800 € ne s'affichent pas « 100 % » — « en compta ce n'est pas rien » — et 1 € consommé ne s'affiche pas « 0 % ») :
  // l'arrondi ne montre 0 % ou 100 % que si c'est exact ; sinon « <1 % », « >99 % » (et « >100 % » juste au-dessus de l'attribué).
  function pctLabel(ratio) {
    const r = Math.round(ratio * 100);
    if (ratio > 0 && r < 1) return '<1 %';
    if (ratio < 1 && r >= 100) return '>99 %';
    if (ratio > 1 && r <= 100) return '>100 %';
    return `${r} %`;
  }
  // Un vrai 100 % (au centime) : le texte du pourcentage passe en vert, discrètement (Antoine, 01/12/2026), sans pastille ni bulle.
  const isFull = (cons, att) => num(att) > 0 && Math.round(num(cons) * 100) === Math.round(num(att) * 100);
  const pctText = (cons, att) => (att > 0 ? (isFull(cons, att) ? '100 %' : pctLabel(cons / att)) : (cons > 0 ? '—' : '0 %'));
  // Alerte orange des pourcentages (Antoine, 01/12/2026 : « si CP > AE, y compris si AE est à 0 ») : le consommé dépasse l'attribué affiché, à 1 € près
  // (un attribué à 0 avec du consommé en fait partie : le pourcentage n'existe pas, il est signalé quand même).
  const exceeds = (cons, att) => num(cons) - num(att) > 1;
  const statusColors = status => STATUS_COLORS[status] || STATUS_NEUTRAL;

  // --- Écart entre la ligne OPE et le détail des dépenses -------------------------------------------
  // Une ligne OPE n'est évaluée que par le projet à qui ses dépenses sont rattachées (le premier qui la porte).
  // Résultat : null (rien à signaler) ou { kind: 'gap' | 'nodetail', CP, detailCP, diffCP, AE, detailAE, diffAE, withAE, items }.
  function gapOf(project, weightOf, withAE) {
    const lines = new Map();
    project.opeLines.forEach(line => {
      const weight = line.key ? weightOf(project, line.key) : 0;
      if (!line.key || !weight) return;
      const merged = lines.get(line.key) || { code: line.code, CP: 0, AE: 0 };
      merged.CP += line.CP * weight; merged.AE += line.AE * weight; lines.set(line.key, merged);
    });
    const differs = (cp, ae) => Math.abs(cp) > GAP_TOLERANCE || (withAE && Math.abs(ae) > GAP_TOLERANCE);
    const total = { CP: 0, AE: 0, detailCP: 0, detailAE: 0, withDetail: false };
    const items = [];
    lines.forEach((line, key) => {
      const detail = project.detailByKey.get(key);
      total.CP += line.CP; total.AE += line.AE;
      if (detail) { total.withDetail = true; total.detailCP += detail.CP; total.detailAE += detail.AE; }
      const diffCP = line.CP - (detail ? detail.CP : 0), diffAE = line.AE - (detail ? detail.AE : 0);
      if (differs(diffCP, diffAE)) items.push({ code: line.code, kind: detail ? 'gap' : 'nodetail', CP: line.CP, detailCP: detail ? detail.CP : 0, diffCP, AE: line.AE, detailAE: detail ? detail.AE : 0, diffAE });
    });
    const diffCP = total.CP - total.detailCP, diffAE = total.AE - total.detailAE;
    // Même règle que checkTotals : sans aucun détail, « sans détail » (mais pas quand rien n'a été consommé) ; sinon un écart chiffré
    // (aussi quand deux lignes OPE du projet se compensent : l'écart d'une ligne reste un écart).
    const kind = total.withDetail ? (items.length || differs(diffCP, diffAE) ? 'gap' : '') : (differs(total.CP, total.AE) ? 'nodetail' : '');
    return kind ? { kind, CP: total.CP, detailCP: total.detailCP, diffCP, AE: total.AE, detailAE: total.detailAE, diffAE, withAE, items } : null;
  }

  // --- Attribué lu sur la ligne OPE (Antoine, 30/11 puis 01/12/2026 : « on bascule sur la lecture de l'attribué depuis la ligne OPE ») -------------------
  // Chaque OPE d'un projet garde son attribué saisi dans `typed` (le contrôle de gestion le compare à l'OPE) et affiche, par défaut, celui de ses lignes OPE
  // (`Lignes_OPE.Montant_attribue` pour le total, `Attribue_2023…2026` par année) quand TOUTES ses lignes en portent un ; sinon le saisi (`attSource: 'projet'`).
  // Une ligne OPE partagée (réattribution, OPE RH) porte l'attribué de toute l'OPE sur un seul projet, le même que pour son consommé (le premier sans parent) :
  // les autres projets qui la portent affichent 0 pour elle (`shared`), le total ne se compte pas deux fois. UB Invest ne donne pas de répartition par masse :
  // `attMasse` vaut null pour une OPE lue sur la ligne.
  // EXCEPTION (Antoine, 10/12/2026 : « chaque projet sa part ») : quand TOUS les projets d'une ligne OPE partagée ont leur part saisie dans Projets (`sharedParts`), chacun compte SA part de la ligne
  // (`entry.part.weight` = sa part saisie / la somme des parts saisies) pour l'attribué, année par année, ET pour le consommé : le total de la ligne ne change pas, il est réparti au prorata des parts.
  // Tant qu'un seul projet n'a pas sa part, la ligne reste sur son porteur (règle d'avant), donc rien ne bouge avant que l'import ait écrit les parts.
  // Les parts des projets sur une ligne OPE PARTAGÉE : N° OPE normalisé → Map(id du projet → poids), poids = part saisie du projet (somme de ses colonnes de budget pour cette OPE) / somme des parts saisies.
  // Seulement quand le partage est net, sinon la ligne garde son porteur : au moins deux projets, UNE seule ligne OPE (la même pour tous), un seul rang par projet qui ne porte que cette ligne (une case de rang
  // qui porte plusieurs lignes ne se découpe pas), un attribué sur la ligne, et une part saisie > 0 pour CHAQUE projet (un projet sans part ferait disparaître son montant du total).
  function sharedParts(projects) {
    const byKey = new Map(), holders = new Map();
    projects.forEach(project => project.ope.forEach(code => { const key = opeKey(code); if (!holders.has(key)) holders.set(key, new Set()); holders.get(key).add(project.id); }));
    projects.forEach(project => project.opes.forEach(entry => entry.lines.forEach(line => {
      if (!line.key) return;
      const list = byKey.get(line.key) || [];
      list.push({ project, entry, line });
      byKey.set(line.key, list);
    })));
    const weights = new Map();
    byKey.forEach((list, key) => {
      const ids = new Set(list.map(item => item.project.id)), every = holders.get(key) || new Set();
      if (ids.size < 2 || ids.size !== every.size || list.length !== ids.size) return;
      if (new Set(list.map(item => item.line.id)).size !== 1 || !list.every(item => item.entry.lines.length === 1 && item.line.hasAttAE)) return;
      const bases = list.map(item => YEARS.reduce((sum, year) => sum + ((item.entry.att || {})[year] || 0), 0));
      if (!bases.every(base => base > 0.5)) return;
      const sum = bases.reduce((total, base) => total + base, 0);
      weights.set(key, new Map(list.map((item, i) => [item.project.id, bases[i] / sum])));
    });
    return weights;
  }
  function resolveOpeAmounts(projects, weightOf, partWeights) {
    projects.forEach(project => {
      const seen = new Set();
      let fromOpe = false;
      project.opes.forEach(entry => {
        entry.typed = { att: entry.att, attMasse: entry.attMasse, budget: entry.budget };
        entry.attSource = 'projet';
        entry.shared = false;
        entry.part = null;
        if (!entry.lines.length || !entry.lines.every(line => line.hasAttAE)) return;
        const weight = line => (line.key ? weightOf(project, line.key) : 1);
        const mine = entry.lines.filter(line => !seen.has(line.id) && weight(line) > 0);
        mine.forEach(line => seen.add(line.id));
        const att = {};
        YEARS.forEach(year => { att[year] = mine.reduce((sum, line) => sum + (line.attYears[year] || 0) * weight(line), 0); });
        // Le reste de l'attribué de la ligne que les années 2022-2030 ne portent pas : rangé dans « Sans année », comme le consommé cumulé de la ligne. Sans lui, un projet
        // qui a reçu 100 920 € en 2022 sur 192 560 € affichait 91 640 € attribués pour 144 854 € consommés : 158 % au lieu de 75 % (Antoine, 04/12/2026).
        att[NO_YEAR] = mine.reduce((sum, line) => sum + Math.max(0, line.attAE - YEARS.reduce((total, year) => total + (line.attYears[year] || 0), 0)) * weight(line), 0);
        entry.att = att;
        entry.ownLines = mine; // les lignes dont cette OPE compte l'attribué (le rapprochement avec UB Invest les relit une à une)
        entry.budget = mine.reduce((sum, line) => sum + line.attAE * weight(line), 0);
        // Une OPE partagée dont chaque projet a sa part saisie : le projet ne compte que SA part de la ligne (`part.weight`), jamais le total sur l'un et 0 sur les autres.
        const shared = mine.length === 1 && mine[0].key ? partWeights.get(mine[0].key) : null;
        if (shared) { entry.part = { weight: weight(mine[0]), total: mine[0].attAE, holders: shared.size, key: mine[0].key, code: mine[0].code }; }
        entry.attMasse = null;
        entry.attSource = 'ope';
        entry.shared = mine.length < entry.lines.length;
        fromOpe = true;
      });
      if (!fromOpe) return;
      const att = {};
      YEARS.concat([NO_YEAR]).forEach(year => { att[year] = project.opes.reduce((sum, entry) => sum + (entry.att[year] || 0), 0); });
      project.att = att;
    });
  }

  // --- Données -----------------------------------------------------------------------------------
  // projets : lignes de Projets ; programmes : Programmes ; lignes : Lignes_OPE ; depenses : Depenses_OPE (peut être vide).
  // `Lignes_OPE.Bailleur` est une LISTE DE RÉFÉRENCES vers `Grands_Programmes` (l'import la crée ainsi, 30/11/2026) : Grist rend des identifiants (`['L', 3]`), pas des noms.
  // On les remplace par le nom du grand programme (colonne `Nom`) avant tout calcul ; un identifiant introuvable (table illisible) est ignoré = pas de bailleur noté (repli sur
  // Projets), jamais « Idex » par erreur. Les valeurs déjà textuelles (colonne de choix d'avant) passent telles quelles.
  function withBailleurNames(lignes, grandsProgrammes) {
    const names = new Map();
    (grandsProgrammes || []).forEach(row => { const name = text(row.Nom) || text(row.Acronymes) || text(row.Acronyme); if (name && Number(row.id)) names.set(Number(row.id), name); });
    return lignes.map(line => {
      const value = line.Bailleur;
      const items = Array.isArray(value) ? (value[0] === 'L' ? value.slice(1) : value) : (typeof value === 'number' ? [value] : []);
      if (!items.some(item => typeof item === 'number')) return line;
      return Object.assign({}, line, { Bailleur: ['L'].concat(items.map(item => (typeof item === 'number' ? names.get(item) : item)).filter(Boolean)) });
    });
  }
  function buildDataset({ projets = [], programmes = [], lignes: rawLignes = [], depenses = [], grandsProgrammes = [], refNames = {}, financeurs = null, decisions = null, opeDates = null } = {}) {
    const lignes = withBailleurNames(rawLignes, grandsProgrammes);
    const axeOf = row => (typeof row.Axe_InnovationS === 'string' ? text(row.Axe_InnovationS) : (namesOf(row.Axe_InnovationS, refNames.Axe_InnovationS)[0] || ''));
    const actionsOf = row => namesOf(row.Actions_InnovationS, refNames.Actions_InnovationS);
    const programmeInfo = new Map(programmes.map(row => [row.id, { label: text(row.Programme), axe: axeOf(row), actions: actionsOf(row) }]));
    const axeAvailable = programmes.some(row => axeOf(row) || actionsOf(row).length);
    const ligneById = new Map(lignes.map(row => [row.id, row]));
    const opeOwner = new Map(); // code opération normalisé → projet (le premier qui le porte)
    const projects = projets.map(row => {
      // Plusieurs OPE par projet (24/11/2026) : les lignes et les montants des OPE 2 à 4 (colonnes Ligne_OPE_2…, cAAAA_*_2…) s'ajoutent à ceux de l'OPE 1.
      const opes = global.CoreOpes;
      const lines = (opes ? opes.ligneIds(row) : refIds(row.Ligne_OPE)).map(id => ligneById.get(id)).filter(Boolean);
      const ope = lines.map(line => text(line.N_OPE)).filter(Boolean);
      const att = {};
      // Toutes les cases de la fiche, rangs 1 à 4 : les trois masses ET « sans masse » (`c{année}_M00_Sans_masse[_rang]`, la part que l'import UB Invest écrit pour chaque projet, 10/12/2026).
      YEARS.forEach(year => { att[year] = opes ? opes.yearAmount(row, year) : MASSES.reduce((sum, mass) => sum + num(row[`c${year}_${mass}`]), 0); });
      const acronyme = global.CoreUtils.projectName(row, `Projet ${row.id}`);
      // Type de la ligne (Projets.Type_projet, demande d'Antoine du 30/11/2026) : un projet peut avoir plusieurs lignes de même nom (prolongation, réattribution).
      // `type` : { tag, kind, title } (étiquette à côté du nom), `label` : le nom avec son type (libellés d'accessibilité), `typeText` : ce que la recherche trouve en plus du nom.
      const PT = global.CoreProjectType, type = PT ? PT.describe(row, projets) : { tag: '', kind: '', title: '', derived: false };
      const project = {
        type, label: type.tag ? `${acronyme} · ${type.tag}` : acronyme, typeText: PT ? PT.searchText(row, projets) : '', typeRank: PT ? PT.sortRank(row) : 0,
        id: row.id, row, acronyme, titre: text(row.Projet) && text(row.Projet) !== acronyme ? text(row.Projet) : '',
        programme: (programmeInfo.get(refId(row.Programme)) || {}).label || NO_PROGRAMME,
        axe: (programmeInfo.get(refId(row.Programme)) || {}).axe || '', actions: (programmeInfo.get(refId(row.Programme)) || {}).actions || [],
        // Réattribution / prolongation : ligne de Projets reliée à sa mère (vide pour la mère)
        parentId: refId(row.Projet_Parent_le_cas_echeant_), decision: text(row.prolongation_numeroDecisionInitial),
        decisionDate: isoDate(row.prolongation_DateCTOInitial) || isoDate(row.Instance_ratache_date),
        statut: text(row.Statut_operationnel_projet),
        // Date limite de financement saisie à la main dans la fiche projet (Antoine, 07/12/2026) : jamais écrite par l'import, donc vide pour un projet importé ; distincte de la fin de l'OPE (lignes OPE).
        limit: isoDate(row.Date_limite_financement),
        att, ope, totalCP: lines.reduce((sum, line) => sum + lineCP(line), 0),
        opeLines: lines.map(line => ({ key: opeKey(line.N_OPE), code: text(line.N_OPE), CP: lineCP(line), AE: num(line.Consomme_AE) })),
        opes: opeEntries(row, ligneById, opes),
        detailByKey: new Map(), gap: null,
        expenses: [], cons: { CP: {}, AE: {} }
      };
      return project;
    });
    // Qui porte une ligne OPE (ses dépenses et son consommé « sans année » ne comptent qu'une fois) : le premier projet qui la porte, les
    // projets sans parent d'abord — une réattribution partage l'OPE de sa mère, le consommé reste sur la mère.
    const knownIds = new Set(projects.map(project => project.id));
    const isChild = project => !!project.parentId && project.parentId !== project.id && knownIds.has(project.parentId);
    // Le chef de file d'un dossier porte l'OPE (04/12/2026, Antoine : « une structure claire ET fidèle à UB Invest ») : le projet le plus haut dans la chaîne des parents passe en premier,
    // jamais un poste ou une ligne rattachée parce qu'il est plus haut dans la table. À profondeur égale, l'ordre de la table (comme avant). Une chaîne qui boucle s'arrête.
    const byId = new Map(projects.map(project => [project.id, project]));
    const depthOf = project => {
      let depth = 0, current = project;
      const seen = new Set([project.id]);
      while (isChild(current) && depth < 8) { current = byId.get(current.parentId); if (!current || seen.has(current.id)) break; seen.add(current.id); depth += 1; }
      return depth;
    };
    const depths = new Map(projects.map(project => [project.id, depthOf(project)]));
    projects.map((project, order) => ({ project, order })).sort((a, b) => depths.get(a.project.id) - depths.get(b.project.id) || a.order - b.order).map(item => item.project).forEach(project => {
      project.ope.forEach(code => { if (!opeOwner.has(opeKey(code))) opeOwner.set(opeKey(code), project); });
    });
    // Consommé cumulé d'une ligne OPE à compter dans les totaux : seulement pour le projet qui la porte (sinon une réattribution, ou un second projet
    // qui partage la ligne, le compterait une seconde fois). `totalCP` garde toutes les lignes du projet (alertes : l'argent de la ligne est le sien aussi).
    // Une OPE partagée dont chaque projet a sa part saisie se répartit au prorata de ces parts (`sharedParts`) ; sinon elle reste sur le projet qui la porte.
    const partWeights = sharedParts(projects);
    const weightOf = (project, key) => { const parts = key ? partWeights.get(key) : null; return parts ? (parts.get(project.id) || 0) : (!key || opeOwner.get(key) === project ? 1 : 0); };
    projects.forEach(project => { project.ownedCP = project.opeLines.reduce((sum, line) => sum + line.CP * weightOf(project, line.key), 0); });
    // Un projet qui partage une ligne OPE avec un autre (réattribution et son projet d'origine, OPE RH partagée) reste listé même sans montant dans les années
    // choisies : son montant est compris dans celui de l'OPE du projet qui la porte, et le regroupement sous le projet d'origine doit rester lisible.
    const holders = new Map();
    projects.forEach(project => project.ope.forEach(code => { const key = opeKey(code); if (!holders.has(key)) holders.set(key, new Set()); holders.get(key).add(project.id); }));
    projects.forEach(project => { project.sharesLine = project.ope.some(code => holders.get(opeKey(code)).size > 1); });
    resolveOpeAmounts(projects, weightOf, partWeights);
    projects.forEach(project => project.opes.forEach(entry => {
      entry.financeurs = financeursOfOpe(financeurs, entry.lines.map(line => line.key));
      if (entry.bailleurFrom === 'projet') { // bailleur non noté sur la ligne OPE : l'export d'UB Invest dit qui finance (jamais InnovationS « par défaut » quand on sait que c'est le MESRI)
        const real = bailleurFromExport(financeurs, entry.lines.map(line => line.key));
        if (real) { entry.bailleur = real; entry.bailleurFrom = 'export'; }
      }
      entry.decisions = entry.shared || (entry.part && opeOwner.get(entry.part.key) !== project) ? [] : decisionsOfOpe(decisions, entry.lines.map(line => line.key)); // une OPE partagée n'affiche pas ses décisions sur le projet qui n'en porte pas l'attribué
      entry.exportDates = datesOfOpe(opeDates, entry.lines.map(line => line.key)); // les dates sont celles de l'OPE : elles se lisent aussi sur le projet qui la partage
    }));

    const withAE = lignes.some(line => Object.prototype.hasOwnProperty.call(line, 'Consomme_AE')); // colonne créée par le fil d'import
    const orphans = [];
    const outOfRange = { count: 0, CP: 0, AE: 0 };
    depenses.forEach(row => {
      const year = Number(row.Exercice);
      const expense = {
        id: row.id, year, code: text(row.Code_operation), key: opeKey(row.Code_operation),
        nature: text(row.Nature_depense), destination: text(row.Destination), destinationLibelle: text(row.Libelle_destination),
        ej: text(row.Num_EJ), typeObjet: text(row.Type_objet), libelle: text(row.Libelle_objet),
        date: isoDate(row.Date_creation), fournisseur: text(row.Fournisseur), etat: text(row.Etat),
        AE: num(row.AE_consomme), CP: num(row.CP_consomme), domaine: text(row.Domaine), masse: masseOfLine(row)
      };
      // Qui compte cette dépense : le projet qui porte la ligne OPE ; pour une OPE partagée dont chaque projet a sa part, chaque projet en compte SA part (copie au prorata, `part` = son poids).
      const expenseKey = opeKey(row.Code_operation), parts = partWeights.get(expenseKey), owner = opeOwner.get(expenseKey);
      const takers = parts ? Array.from(parts.entries()).map(([id, weight]) => ({ project: byId.get(id), weight })).filter(taker => taker.project) : (owner ? [{ project: owner, weight: 1 }] : []);
      const shareOf = (weight) => (weight === 1 ? expense : Object.assign({}, expense, { AE: expense.AE * weight, CP: expense.CP * weight, part: weight }));
      takers.forEach(({ project: taker, weight }) => { // détail par code opération, tous exercices (sert à la pastille « écart »)
        const detail = taker.detailByKey.get(expenseKey) || { CP: 0, AE: 0 };
        detail.CP += expense.CP * weight; detail.AE += expense.AE * weight; taker.detailByKey.set(expenseKey, detail);
      });
      if (!YEARS.includes(year)) { // hors du bilan : ni compté ni rattaché, mais signalé
        outOfRange.count += 1; outOfRange.CP += expense.CP; outOfRange.AE += expense.AE;
        takers.forEach(({ project: taker, weight }) => { taker.detailedCP = (taker.detailedCP || 0) + expense.CP * weight; });
        return;
      }
      if (takers.length) takers.forEach(({ project: taker, weight }) => taker.expenses.push(shareOf(weight))); else orphans.push(expense);
    });

    projects.forEach(project => {
      MEASURES.forEach(measure => { YEARS.forEach(year => { project.cons[measure][year] = 0; }); project.cons[measure][NO_YEAR] = 0; });
      project.expenses.forEach(expense => MEASURES.forEach(measure => { project.cons[measure][expense.year] += expense[measure]; }));
      project.expenses.sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.year - a.year || a.id - b.id);
      const detailedCP = project.expenses.reduce((sum, expense) => sum + expense.CP, 0) + (project.detailedCP || 0);
      project.undetailedCP = Math.max(0, project.ownedCP - detailedCP);
      project.cons.CP[NO_YEAR] = project.undetailedCP;
      project.gap = depenses.length ? gapOf(project, weightOf, withAE) : null;
      // Consommé de chaque OPE : ses dépenses par exercice, et le reliquat « sans année » ligne par ligne (une ligne posée sur deux rangs ne compte qu'une fois).
      const seenLines = new Set();
      project.opes.forEach(ope => {
        ope.cons = { CP: {}, AE: {} };
        MEASURES.forEach(measure => { YEARS.forEach(year => { ope.cons[measure][year] = 0; }); ope.cons[measure][NO_YEAR] = 0; });
        const keys = new Set();
        let undetailed = 0;
        ope.lines.forEach(line => {
          if (seenLines.has(line.id)) return;
          const weight = line.key ? weightOf(project, line.key) : 1;
          if (!weight) return; // portée par un autre projet (sa mère ou le premier)
          seenLines.add(line.id);
          if (line.key) { keys.add(line.key); ope.keys.add(line.key); }
          const detail = line.key ? project.detailByKey.get(line.key) : null;
          undetailed += Math.max(0, line.CP * weight - (detail ? detail.CP : 0));
        });
        project.expenses.forEach(expense => {
          if (!keys.has(expense.key)) return;
          ope.expenses.push(expense);
          MEASURES.forEach(measure => { ope.cons[measure][expense.year] += expense[measure]; });
        });
        ope.cons.CP[NO_YEAR] = undetailed;
      });
    });
    orphans.sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.year - a.year || a.id - b.id);
    return { projects, orphans, outOfRange, withAE, axeAvailable, hasReattributions: projects.some(isChild), hasOpeAmounts: lignes.some(line => Object.prototype.hasOwnProperty.call(line, 'Montant_attribue')) };
  }

  // --- Rapprochement du total attribué avec UB Invest (Antoine, 07/12/2026 : « le total attribué du Dashboard est supérieur au total affiché sur UB Invest, une idée de pourquoi ? ») ---------------------
  // Le Dashboard additionne, OPE par OPE, la ligne OPE de Grist (`Montant_attribue` : le TOTAL du N° OPE, tous financeurs et tous dossiers) ou, sans ligne chiffrée, le montant saisi dans Projets ; UB Invest
  // additionne les lignes de l'export du ou des financeurs choisis. La différence se décompose, à l'euro près, en causes qui ne se recouvrent jamais :
  //   cofin       : OPE co-financée, la ligne porte le total de l'OPE (UB Invest + un autre financeur) et UB Invest ne compte que la part du financeur choisi ;
  //   ecart       : montant de la ligne OPE ≠ celui de l'export (l'import n'a pas encore écrit, ou la ligne a été modifiée) ;
  //   saisi       : montant tapé dans Projets (pas de ligne OPE chiffrée) : UB Invest ne le connaît pas ;
  //   hors-export : ligne OPE de Grist dont le N° OPE n'est pas dans l'export ;
  //   annees      : somme des « Attribué AAAA » d'une ligne au-dessus de son montant total ;
  //   export-seul : OPE de l'export qu'aucun projet du Dashboard ne porte (écart négatif) ;
  //   sans-ope    : ligne d'export SANS N° OPE (R3, « Sans N° OPE · projet ») : un financement attribué dont l'OPE n'est pas encore créée ou rattachée, compté dans le total d'UB Invest, qu'aucun projet de Grist ne porte (écart négatif).
  // Périmètre (Antoine, 08/12/2026 : « les filtres valent PARTOUT ; le Dashboard du panneau doit être le Total Attribué affiché ») : EXACTEMENT celui de la liste, lu par `scopeOf` : années cochées, financeur choisi,
  // filtres de programme / statut / recherche. Les deux côtés sont comptés sur ce périmètre ; ce qui en sort est dit à côté, en lignes numérotées « hors filtres », jamais mélangé aux causes :
  //   outside.autres  ① : lignes d'un autre financeur que celui choisi (toutes années) ;
  //   outside.annees  ② : années non cochées des lignes du financeur choisi (négatif seulement si une ligne d'UB Invest se contredit : années au-dessus de son total) ;
  //   outside.liste   ③ : OPE hors des filtres de liste (portées par un projet que programme / statut / recherche écartent, ou sans projet quand un filtre de liste est actif) ;
  // et toujours : ubExport − ① = subtotal (UB Invest pour le financeur choisi, toutes années), et subtotal − ② − ③ = ub (UB Invest dans le périmètre). Les montants négatifs (recettes d'autres programmes, hors reporting InnovationS)
  // n'ont AUCUNE ligne ici : le réglage « Afficher les négatifs » (NegativeAmounts) décide, en amont, si `split` les contient ; masqués, ils ne sont ni d'un côté ni de l'autre (Antoine, 10/12/2026). `details` : de quelles lignes
  // chaque « hors filtres » est fait (financeurs puis OPE pour ①, OPE pour ② et ③). Quand l'export n'est pas chargé : null.
  // dataset : buildDataset ; split : financeurSplit(lignes d'export) ; state : l'état du Dashboard. Résultat : { perimeter, scope: { years, listFiltered }, dashboard, ub, ubAll, ubExport, outside, gap, total, exact, causes: [{ kind, amount, items: [{ code, key, projects: [{ id, label }], shares: [{ id, lab
  const RECON_KINDS = ['cofin', 'ecart', 'saisi', 'hors-export', 'annees', 'export-seul', 'sans-ope'];
  function reconcileAttribue(dataset, exportSplit, rawState, bareLines) {
    const bareList = Array.isArray(bareLines) ? bareLines : [];
    if (!dataset || !Array.isArray(dataset.projects) || (!bareList.length && !(exportSplit instanceof Map && exportSplit.size))) return null;
    // R3 (Antoine, 14/12/2026) : les lignes sans N° OPE de l'export (`noOpeLines`) sont des lignes d'UB Invest comme les autres. Elles entrent dans la MÊME chaîne (total d'UB Invest, ① autres financeurs, ② années, ③ filtres de
    // liste) sous une clé qui n'est jamais un N° OPE (`sans-ope|id`), une ligne par financement, nommée « Sans N° OPE · projet » ; aucun projet de Grist ne les porte (le rattachement par le nom est celui du contrôle de gestion),
    // elles se lisent donc, dans le périmètre, sous leur propre cause « Attribué sans N° OPE » (`sans-ope`). Aucun calcul : des sommes de lignes.
    const bareCodes = new Map(), split = new Map(exportSplit instanceof Map ? exportSplit : []);
    bareList.forEach(line => {
      const key = `sans-ope|${line.id}`, financeur = text(line.Financeur), label = `Sans N° OPE · ${text(line.Projet) || 'projet non précisé'}`, years = {};
      OPE_YEARS.forEach(year => { years[year] = num(line[`Attribue_${year}`]); });
      split.set(key, [{ name: financeur || NO_FINANCEUR, code: label, unknown: !financeur, inn: !!financeur && bailleurClass(financeur) === 'inn', att: num(line.Montant_attribue), years }]);
      bareCodes.set(key, label);
    });
    const scope = scopeOf(dataset, rawState);
    const { selYears, includeInn, includeIdx, counted, passes, listFiltered } = scope;
    const keeps = financeurScope({ innovations: includeInn, idex: includeIdx }).keeps;
    // Une ligne d'export qui ne dit pas qui finance n'est pas « un autre financeur » : elle suit l'OPE, classée comme le Dashboard la classe (`entry.bailleur`, InnovationS à défaut), sinon un montant compté
    // par le Dashboard sortait du chiffre d'UB Invest sans que rien ne le dise. Un financeur écrit dans la ligne reste celui de la ligne (OPE co-financée : la part de chacun).
    const classOfKey = new Map(), ligneOfKey = new Map();
    dataset.projects.forEach(project => project.opes.forEach(entry => entry.lines.forEach(line => {
      if (!line.key) return;
      if (!classOfKey.has(line.key)) classOfKey.set(line.key, bailleurClass(entry.bailleur));
      if (!ligneOfKey.has(line.key)) ligneOfKey.set(line.key, line.id);
    })));
    const inPerimeter = (item, key) => keeps(item.unknown ? (classOfKey.get(key) || 'inn') : (item.inn ? 'inn' : 'idx'));
    const round = value => Math.round(value * 100) / 100;
    // « Sans année » : quand la puce n'est pas proposée (aucun projet n'a de montant sans année), ce reste d'UB Invest ne peut être décoché par personne : il reste dans le périmètre.
    const datedSel = selYears.filter(year => year !== NO_YEAR), noYearSel = selYears.includes(NO_YEAR) || !scope.availableYears.includes(NO_YEAR);
    // Ce que Grist compte d'une ligne OPE dans les années cochées : ses « Attribué AAAA », plus le reste de son total (« Sans année ») quand cette puce est cochée (comme `resolveOpeAmounts`).
    const lineRest = line => Math.max(0, line.attAE - YEARS.reduce((sum, year) => sum + (line.attYears[year] || 0), 0));
    const lineScoped = line => datedSel.reduce((sum, year) => sum + (line.attYears[year] || 0), 0) + (noYearSel ? lineRest(line) : 0);
    // Ce que l'export d'UB Invest dit d'un financeur sur une OPE, dans les mêmes années (il date les années du programme, 2022 à 2030, CoreYears ; le reste de son total est « Sans année »).
    // Le reste non daté ne descend sous 0 que pour un montant NÉGATIF d'UB Invest (réglage « Inclus » des négatifs : il doit compter comme sur le site) ; un reste négatif parce que les années dépassent le total d'une ligne
    // positive est une incohérence d'UB Invest, dite par la cause « années au-dessus du total », jamais retranchée ici.
    const ubScoped = item => {
      const rest = item.att - OPE_YEARS.reduce((sum, year) => sum + (item.years[year] || 0), 0);
      return datedSel.filter(year => OPE_YEARS.includes(year)).reduce((sum, year) => sum + (item.years[year] || 0), 0) + (noYearSel ? (item.att < 0 ? rest : Math.max(0, rest)) : 0);
    };
    // Ce que Grist compte, par N° OPE normalisé ('' : un montant saisi sans N° OPE). Une ligne OPE n'est comptée que par le projet qui la porte (`ownLines`).
    // `outsideKeys` : les N° OPE que des projets écartés par les filtres de LISTE porteraient (même financeur) ; ils sortent du périmètre.
    const byKey = new Map(), outsideKeys = new Set(), outsideProjects = new Map(), outsideShare = new Map();   // outsideShare : N° OPE → part (0 à 1) d'une OPE partagée que portent des projets écartés
    const slot = (key, code) => { const item = byKey.get(key) || { key, code, ope: 0, typed: 0, projects: [], shares: new Map(), ligneId: 0 }; if (!item.code && code) item.code = code; byKey.set(key, item); return item; };
    const parts = [];
    dataset.projects.forEach(project => project.opes.filter(counted).forEach(entry => {
      if (!passes(project)) {
        (entry.attSource === 'ope' ? (entry.ownLines || []).map(line => line.key) : [(entry.lines.find(line => line.key) || {}).key || '']).forEach(key => {
          if (!key) return;
          outsideKeys.add(key);
          if (entry.part && entry.attSource === 'ope') outsideShare.set(key, (outsideShare.get(key) || 0) + entry.part.weight);
          const names = outsideProjects.get(key) || []; if (!names.includes(project.acronyme)) names.push(project.acronyme); outsideProjects.set(key, names);
        });
        return;
      }
      const addProject = item => { if (!item.projects.some(own => own.id === project.id)) item.projects.push({ id: project.id, label: project.acronyme }); };
      if (entry.attSource === 'ope') {
        (entry.ownLines || []).forEach(line => {
          const item = slot(line.key, line.code);
          // Une OPE partagée : ce projet n'en compte que sa part (`entry.part.weight`), les deux côtés sont lus au prorata (voir `ubOf`).
          const weight = entry.part ? entry.part.weight : 1;
          const years = YEARS.reduce((sum, year) => sum + (line.attYears[year] || 0), 0), over = years - line.attAE;
          // « Années au-dessus du total » : seulement quand aucune année décochée ne porte de montant sur cette ligne (sinon le surplus se lit dans l'écart, année par année).
          const annees = (over > 0.5 && YEARS.every(year => selYears.includes(year) || !(line.attYears[year] > 0)) ? over : 0) * weight;
          item.ope += lineScoped(line) * weight - annees; item.ligneId = item.ligneId || line.id; addProject(item);
          if (annees) parts.push({ kind: 'annees', key: line.key, code: line.code, projects: [{ id: project.id, label: project.acronyme }], grist: years * weight, ub: line.attAE * weight, amount: annees, ligneId: line.id });
        });
      } else {
        const first = entry.lines.find(line => line.key);
        const item = slot(first ? first.key : '', first ? first.code : '');
        const typedHere = selYears.reduce((sum, year) => sum + ((entry.att || {})[year] || 0), 0);
        item.typed += typedHere;
        if (first) item.ligneId = item.ligneId || first.id;
        addProject(item);
        // La part saisie de CHAQUE projet (Antoine, 08/12/2026 : « une ligne par projet, le montant saisi, triée par montant », jamais une liste de ~50 projets à la suite en texte).
        if (typedHere) { const share = item.shares.get(project.id) || { id: project.id, label: project.acronyme, amount: 0 }; share.amount += typedHere; item.shares.set(project.id, share); }
      }
    }));
    // Une OPE partagée dont certains projets sont écartés par un filtre de liste : UB Invest ne dit pas la part de chaque projet dans ce total, on retire celle des projets écartés (leurs parts saisies, comme le Dashboard
    // les lit) ; `cut` = ce qui sort ainsi du périmètre (ligne ③). Sans projet écarté, `keep` vaut 1 : rien ne change.
    const ubOf = key => {
      const group = split.get(key) || [], keep = byKey.has(key) ? Math.max(0, 1 - (outsideShare.get(key) || 0)) : 1;
      const mine = group.filter(item => inPerimeter(item, key)).reduce((sum, item) => sum + ubScoped(item), 0);
      return { all: group.reduce((sum, item) => sum + ubScoped(item), 0) * keep, mine: mine * keep, cut: mine * (1 - keep), known: split.has(key) };
    };
    const push = (item, kind, amount, grist, ub) => {
      if (Math.abs(amount) <= 0.5) return;
      // `shares` : pour un montant saisi, la part de chaque projet (du plus gros au plus petit) ; vide pour les autres causes (un montant d'OPE n'est pas découpé par projet).
      const shares = kind === 'saisi' ? Array.from(item.shares.values()).filter(share => Math.abs(share.amount) > 0.5).map(share => ({ id: share.id, label: share.label, amount: round(share.amount) })).sort((a, b) => b.amount - a.amount || String(a.label).localeCompare(String(b.label), 'fr')) : [];
      parts.push({ kind, key: item.key, code: item.code, projects: item.projects.slice(), shares, grist, ub, amount, ligneId: item.ligneId });
    };
    byKey.forEach(item => {
      const ub = item.key ? ubOf(item.key) : { all: 0, mine: 0, known: false };
      if (item.ope > 0 || !item.typed) { // une ligne OPE lue (même à 0), ou rien de saisi
        if (!ub.known) push(item, 'hors-export', item.ope, item.ope, 0);
        else if (Math.abs(item.ope - ub.all) <= 0.5 && ub.all - ub.mine > 0.5) push(item, 'cofin', item.ope - ub.mine, item.ope, ub.mine);
        else push(item, 'ecart', item.ope - ub.mine, item.ope, ub.mine);
        if (item.typed) push(item, 'saisi', item.typed, item.typed, 0);
      } else if (item.typed) push(item, 'saisi', item.typed - (ub.known ? ub.mine : 0), item.typed, ub.known ? ub.mine : 0);
    });
    // Ce qu'UB Invest a et que le Dashboard ne lit sur aucun projet : une cause... sauf quand un filtre de liste est actif (une OPE sans projet n'a ni programme, ni statut, ni nom : elle sort du périmètre).
    let ubTotal = 0, ubAll = 0, ubExport = 0, autres = 0, inPer = 0, annees = 0, liste = 0, listeN = 0;
    // Le détail de chaque ligne « hors filtres » (Antoine, 10/12/2026 : « je n'ai pas les mêmes chiffres que sur UB Invest, quelles lignes expliquent l'écart ? ») : les financeurs, puis les OPE, qui la composent.
    const dAutres = new Map(), dAnnees = new Map(), dListe = new Map();
    const addTo = (map, id, base, amount) => { const row = map.get(id) || Object.assign({ amount: 0 }, base); row.amount += amount; map.set(id, row); return row; };
    // Le total d'UB Invest et la part des autres financeurs se lisent sur le MÊME export que le reste du widget (négatifs masqués ou affichés, jamais à moitié).
    split.forEach((group, key) => group.forEach(item => {
      if (inPerimeter(item, key)) return;
      autres += item.att;
      const fin = addTo(dAutres, fold(item.name), { name: item.name, opes: new Map() }, item.att);
      addTo(fin.opes, key, { key, code: item.code, ligneId: ligneOfKey.get(key) || 0 }, item.att);
    }));
    split.forEach((group, key) => {
      group.forEach(item => {
        ubExport += item.att;
        if (!inPerimeter(item, key)) return;
        inPer += item.att;
        const over = item.att - ubScoped(item);
        annees += over;
        if (Math.abs(over) > 0.005) addTo(dAnnees, key, { key, code: item.code, ligneId: ligneOfKey.get(key) || 0 }, over);
      });
      const ub = ubOf(key);
      ubAll += ub.all;
      if (byKey.has(key)) {
        ubTotal += ub.mine;
        if (Math.abs(ub.cut) > 0.005) { liste += ub.cut; listeN += 1; addTo(dListe, key, { key, code: group[0].code, ligneId: ligneOfKey.get(key) || 0, projects: (outsideProjects.get(key) || []).slice() }, ub.cut); }   // la part des projets écartés d'une OPE partagée
        return;
      }
      if (outsideKeys.has(key) || listFiltered) {
        if (Math.abs(ub.mine) > 0.005) { liste += ub.mine; listeN += 1; addTo(dListe, key, { key, code: group[0].code, ligneId: ligneOfKey.get(key) || 0, projects: (outsideProjects.get(key) || []).slice() }, ub.mine); }
        return;
      }
      ubTotal += ub.mine;
      if (Math.abs(ub.mine) > 0.5) parts.push({ kind: bareCodes.has(key) ? 'sans-ope' : 'export-seul', key, code: bareCodes.get(key) || key, projects: [], grist: 0, ub: ub.mine, amount: -ub.mine, ligneId: 0 });   // (un montant négatif d'UB Invest, réglage « Inclus », s'y lit aussi)
    });
    let dashboard = 0;
    byKey.forEach(item => { dashboard += item.ope + item.typed; });
    parts.filter(part => part.kind === 'annees').forEach(part => { dashboard += part.amount; });
    const causes = RECON_KINDS.map(kind => {
      const items = parts.filter(part => part.kind === kind).sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount) || String(a.code).localeCompare(String(b.code), 'fr'));
      return { kind, amount: round(items.reduce((sum, part) => sum + part.amount, 0)), items: items.map(part => Object.assign({}, part, { amount: round(part.amount), grist: round(part.grist), ub: round(part.ub) })) };
    }).filter(cause => cause.items.length);
    const gap = round(dashboard - ubTotal), total = round(causes.reduce((sum, cause) => sum + cause.amount, 0));
    const rank = (a, b) => Math.abs(b.amount) - Math.abs(a.amount) || String(a.code).localeCompare(String(b.code), 'fr');
    const listOf = map => Array.from(map.values()).map(row => Object.assign({}, row, { amount: round(row.amount) })).filter(row => Math.abs(row.amount) > 0.005).sort(rank);
    const details = {
      autres: Array.from(dAutres.values()).map(fin => ({ name: fin.name, amount: round(fin.amount), opes: listOf(fin.opes) })).filter(fin => Math.abs(fin.amount) > 0.005).sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, 'fr')),
      annees: listOf(dAnnees), liste: listOf(dListe)
    };
    return {
      perimeter: includeIdx ? (includeInn ? 'both' : 'idex') : 'inn', scope: { years: selYears.slice(), listFiltered }, dashboard: round(dashboard), ub: round(ubTotal), ubAll: round(ubAll), ubExport: round(ubExport), subtotal: round(inPer),
      outside: { autres: round(autres), annees: round(annees), liste: round(liste), listeN }, details, gap, total, exact: Math.abs(gap - total) <= 0.5, causes
    };
  }

  // Ce que le rapprochement lit de l'export (Antoine, 08/12/2026 : « aucun des deux chiffres ne match avec UB Invest, où j'ai 7 613 987,04 € ») : la DATE de l'envoi, combien de lignes reçues sont comptées et POURQUOI les
  // autres ne le sont pas (jamais une ligne perdue en silence), et le total de TOUS les financeurs, négatifs lus selon le réglage (le panneau écrit le total d'UB Invest négatifs compris, et ses négatifs écartés sur sa ligne ④ ; le rapprochement ne compte que le financeur choisi).
  // Invariant : lignes comptées + lignes non comptées = lignes reçues. Renvoie null sans export.
  //   { total, read (dont noOpe : les lignes sans N° OPE, comptées elles aussi), date (secondes, 0 si inconnue), amount (tous financeurs), skipped: [{ why: 'lot' | 'retire' | 'ancienne', label, n }] }
  function exportReading(rows, lots) {
    const K = global.ImportLotsLogic, IH = global.ImportHistoriqueLogic;
    const all = Array.isArray(rows) ? rows : [];
    if (!all.length || !K || !IH) return null;
    const removedField = K.REMOVED_FIELD, status = new Map((Array.isArray(lots) ? lots : []).map(row => [text(row.Lot), row.Statut]));
    const active = K.activeRows(all, lots || []), kept = new Set(active), groups = K.lotGroups(all), newest = K.currentLot(all, lots || []);
    const skipped = [];
    const add = (why, label, n) => { if (n > 0) skipped.push({ why, label, n }); };
    add('retire', 'retirées de la file d\'attente de l\'import', all.filter(row => text(row[removedField])).length);
    const byReason = new Map();
    all.filter(row => !text(row[removedField]) && !kept.has(row)).forEach(row => {
      const group = groups.get(text(row.Lot)), reason = group ? K.excludedReason(group, status.get(text(row.Lot)), newest) : (newest ? 'ancien : remplacé par le dernier envoi' : '');
      const word = (reason || 'mis de côté').split(/[\s:]/)[0];
      byReason.set(word, (byReason.get(word) || 0) + 1);
    });
    byReason.forEach((n, word) => add('lot', `d'un envoi ${word}`, n));
    const latest = IH.latestVersions(active), bare = noOpeLinesRaw(rows, lots);
    // R3 : une ligne sans N° OPE est comptée (elle est dans le total d'UB Invest), jamais « aucun montant » ; ne restent « remplacées » que les versions plus anciennes d'une même ligne.
    add('ancienne', 'remplacées par une version plus récente', active.length - latest.lines.length - bare.length);
    const times = Array.from(K.lotGroups(active).values()).map(group => group.time).filter(Boolean);
    const lines = latest.lines.concat(bare), counted = global.NegativeAmounts ? global.NegativeAmounts.apply('export', lines) : lines; // le total du panneau lit les montants comme le reste (négatifs écartés par défaut)
    return { total: all.length, read: lines.length, noOpe: bare.length, date: times.length ? Math.max(...times) : 0, amount: Math.round(counted.reduce((sum, line) => sum + num(line.Montant_attribue), 0) * 100) / 100, skipped };
  }

  // --- Filtres et calcul --------------------------------------------------------------------------
  // state : { years: null | [..] (null = toutes), programmes: [], statuts: [], search: '', measure: 'CP' | 'AE', innovations: true, idex: false (bailleurs comptés ; jamais aucun) }
  // Graphiques repliés par défaut (demande d'Antoine du 18/11/2026) ; les totaux restent visibles dans la ligne « Total » de la liste.
  function defaultState() { return { years: null, programmes: [], statuts: [], search: '', measure: 'CP', charts: false, engine: 'bi', innovations: true, idex: false, groupBy: 'axe', reattrib: 'group' }; } // groupBy : 'axe' (axe › action › projet) ou 'programme' ; reattrib : 'group' (sous leur projet) ou 'flat' ; engine : 'bi' (Grist-BI) ou 'maison'

  // `dated` = consommé rattaché à une année : le reliquat « Sans année » (total de la ligne OPE, cumulé depuis l'origine, donc pas
  // comparable à l'attribué 2023-2026) n'est jamais signalé comme un dépassement.
  const sumRows = rows => rows.reduce((total, row) => ({ att: total.att + row.att, cons: total.cons + row.cons, dated: total.dated + (row.year === NO_YEAR ? 0 : row.cons) }), { att: 0, cons: 0, dated: 0 });

  // La recherche d'un projet : un morceau de l'acronyme ou du titre (comme avant), du type (« prolongation », « initiale »…) ou plusieurs mots (« INNOVX prolongation »)
  // dont chacun se trouve dans le nom ou le type. Plus permissive que la recherche sur le nom seul, jamais moins.
  function matchesQuery(project, query) {
    const names = fold(`${project.acronyme} ${project.titre}`);
    if (names.includes(query) || fold(project.typeText).includes(query)) return true;
    const words = query.split(/\s+/).filter(Boolean);
    return words.length > 1 && words.every(word => `${names} ${fold(project.typeText)}`.includes(word));
  }

  // LE PÉRIMÈTRE ACTIF, lu une seule fois (Antoine, 08/12/2026 : « les filtres valent PARTOUT… une seule source des filtres actifs et UNE fonction de filtrage ») : années, financeur, programmes, statuts et recherche.
  // `compute` (liste, totaux, graphiques) et `reconcileAttribue` (rapprochement avec UB Invest) passent par elle ; un chiffre hors de ce périmètre est dit « hors filtres » à côté, jamais mis à la place.
  //   counted(ope)  : l'OPE d'un projet est-elle du financeur choisi ?     passes(project) : le projet passe-t-il les filtres de liste (programme, statut, recherche) ?
  //   selYears      : les années comptées (« Sans année » comprise quand elle est cochée) ;   listFiltered : un filtre de liste est actif.
  function scopeOf(dataset, rawState) {
    const state = Object.assign(defaultState(), rawState || {});
    const measure = MEASURES.includes(state.measure) ? state.measure : 'CP';
    const hasNoYear = dataset.projects.some(project => project.cons[measure][NO_YEAR] > 0 || project.att[NO_YEAR] > 0);
    const availableYears = hasNoYear ? YEARS.concat([NO_YEAR]) : YEARS.slice();
    const defaultYears = hasNoYear ? defaultYearsList().concat([NO_YEAR]) : defaultYearsList(); // le choix quand personne n'a rien décoché : tout sauf les années à venir
    const picked = Array.isArray(state.years) ? state.years.filter(year => availableYears.includes(year)) : [];
    const selYears = picked.length ? picked : defaultYears;
    const allYears = defaultYears.every(year => selYears.includes(year)); // toutes les années du bilan (les années à venir sont en plus) : un projet sans montant reste listé
    // Le consommé sans année (cumul de la ligne OPE depuis l'origine : UB Invest ne le date pas) est compté dès que toutes les années du programme sont choisies, même « Sans année » décochée : décocher
    // une puce ne fait jamais tomber à 0 ce qui a été dépensé (Antoine, 08/12/2026 : « le consommé vaut 0 € avec « Sans année masquée » »). Avec une SEULE partie des années, il suit la puce (un cumul
    // depuis l'origine n'est pas comparable à l'attribué d'une année) et la pastille de la ligne Total dit ce qui est mis de côté.
    const everyDatedYear = defaultYearsList().every(year => selYears.includes(year));
    const undatedConsCounted = selYears.includes(NO_YEAR) || everyDatedYear;
    const query = fold(state.search);
    // Bailleurs comptés (OPE par OPE) : InnovationS par défaut, Idex à la demande ; jamais aucun (les deux décochés = InnovationS).
    const { includeInn, includeIdx, counted } = financeurScope({ innovations: state.innovations, idex: state.idex });
    const passes = project => (!state.programmes.length || state.programmes.includes(project.programme))
      && (!state.statuts.length || state.statuts.includes(project.statut))
      && (!query || matchesQuery(project, query));
    return { state, measure, availableYears, defaultYears, picked, selYears, allYears, undatedConsCounted, query, includeInn, includeIdx, counted, passes, listFiltered: !!(state.programmes.length || state.statuts.length || query) };
  }

  function compute(dataset, rawState, statusChoices) {
    const scope = scopeOf(dataset, rawState);
    const { state, measure, availableYears, defaultYears, picked, selYears, allYears, undatedConsCounted, query, includeInn, includeIdx, counted, passes } = scope;
    // Ce que le projet montre : ses OPE comptées (montants, dépenses, lignes). Toutes comptées = totaux d'origine du projet ; aucune = projet absent (null).
    function viewOf(project) {
      const opes = project.opes.filter(counted);
      if (!opes.length) return null;
      const excluded = project.opes.length - opes.length;
      if (!excluded) return { att: project.att, cons: project.cons, expenses: project.expenses, undetailedCP: project.undetailedCP, opes, excluded: 0 };
      const att = {}, cons = { CP: {}, AE: {} };
      YEARS.concat([NO_YEAR]).forEach(year => { att[year] = opes.reduce((sum, ope) => sum + (ope.att[year] || 0), 0); });
      MEASURES.forEach(measure => YEARS.concat([NO_YEAR]).forEach(year => { cons[measure][year] = opes.reduce((sum, ope) => sum + (ope.cons[measure][year] || 0), 0); }));
      const keys = new Set();
      opes.forEach(ope => ope.keys.forEach(key => keys.add(key)));
      return { att, cons, expenses: project.expenses.filter(expense => keys.has(expense.key)), undetailedCP: cons.CP[NO_YEAR], opes, excluded };
    }

    // Une ligne par projet visible et par année choisie.
    const rows = [];
    const perProject = [];
    let hiddenByBailleur = 0;
    // Ce que « Sans année » décoché met de côté (Antoine, 07/12/2026 : « en désactivant sans année je n'ai plus de consommé ») : jamais un 0 muet, on le dit. L'attribué non réparti suit la puce ;
    // le consommé sans année reste compté quand toutes les années sont choisies (voir `undatedConsCounted`).
    const hiddenNoYear = { att: 0, cons: 0 };
    const withUndatedCons = (rows, undated, project, programme) => (selYears.includes(NO_YEAR) || !undatedConsCounted || !(undated > 0) ? rows : rows.concat([{ project, programme, year: NO_YEAR, att: 0, cons: undated }]));
    dataset.projects.filter(passes).forEach(project => {
      const view = viewOf(project);
      if (!view) { hiddenByBailleur += 1; return; }
      if (!selYears.includes(NO_YEAR)) { hiddenNoYear.att += view.att[NO_YEAR] || 0; if (!undatedConsCounted) hiddenNoYear.cons += view.cons[measure][NO_YEAR] || 0; }
      const mine = withUndatedCons(selYears.map(year => ({ project, programme: project.programme, year, att: view.att[year] || 0, cons: view.cons[measure][year] || 0 })), view.cons[measure][NO_YEAR] || 0, project, project.programme);
      const total = sumRows(mine);
      // Quand toutes les années sont choisies, un projet sans montant reste listé (statut à renseigner) ; sinon il disparaît.
      // Exception : un projet qui partage une ligne OPE avec un autre (réattribution et son projet d'origine) reste listé quand son attribué est lu sur la ligne OPE
      // (voir `sharesLine`) ; avec des montants saisis dans Projets, la règle d'origine s'applique.
      if (!allYears && total.att + total.cons === 0 && !(project.sharesLine && project.opes.some(ope => ope.attSource === 'ope'))) return;
      rows.push(...mine);
      perProject.push({ project, view, att: total.att, cons: total.cons, dated: total.dated });
    });

    // Graphiques : détail progressif année > programme > projet (graphique 1) et programme > année > projet (graphique 2).
    // Cliquer une barre filtre sur sa valeur ; le fil d'Ariane remonte (il retire le filtre du niveau).
    const isOne = dim => (dim === 'year' ? !!(Array.isArray(state.years) && picked.length === 1) : state.programmes.length === 1);
    const valueOf = dim => (dim === 'year' ? picked[0] : state.programmes[0]);
    const chart = (dims, rootLabel) => {
      const level = isOne(dims[0]) ? (isOne(dims[1]) ? 2 : 1) : 0;
      const groupBy = level === 2 ? 'project' : dims[level];
      const groups = new Map();
      rows.forEach(row => {
        const key = groupBy === 'year' ? row.year : (groupBy === 'programme' ? row.programme : row.project.id);
        const group = groups.get(key) || { key, label: groupBy === 'year' ? yearLabel(row.year) : (groupBy === 'programme' ? row.programme : row.project.acronyme), att: 0, cons: 0, dated: 0 };
        group.att += row.att; group.cons += row.cons; group.dated += row.year === NO_YEAR ? 0 : row.cons;
        groups.set(key, group);
      });
      const items = Array.from(groups.values()).filter(group => group.att + group.cons > 0);
      items.sort(groupBy === 'year' ? (a, b) => (a.key === NO_YEAR ? 1 : b.key === NO_YEAR ? -1 : a.key - b.key) : (a, b) => b.att - a.att || String(a.label).localeCompare(String(b.label), 'fr'));
      const max = Math.max(1, ...items.map(group => Math.max(group.att, group.cons)));
      const labelOf = (dim, value) => (dim === 'year' ? yearLabel(value) : String(value));
      const crumbs = [{ label: rootLabel, reset: dims.slice(), current: level === 0 }];
      if (level >= 1) crumbs.push({ label: labelOf(dims[0], valueOf(dims[0])), reset: [dims[1]], current: level === 1 });
      if (level === 2) crumbs.push({ label: labelOf(dims[1], valueOf(dims[1])), reset: [], current: true });
      return {
        level, dim: level < 2 ? dims[level] : '', crumbs,
        items: items.map(group => ({
          key: group.key, label: group.label, att: group.att, cons: group.cons, over: group.dated > group.att, warn: !(groupBy === 'year' && group.key === NO_YEAR) && exceeds(group.cons, group.att), full: isFull(group.cons, group.att),
          pct: pctText(group.cons, group.att), ratio: { att: group.att / max, cons: group.cons / max }
        }))
      };
    };

    // Entrée d'un projet pour la liste : montants sur les années choisies, dépenses, une ligne par OPE comptée (attribué et consommé sur les
    // années choisies, dépenses détaillées, attribué par masse). Une seule entrée par projet, partagée par tous les regroupements.
    const projectEntries = new Map();
    const visibleIds = new Set(perProject.map(entry => entry.project.id));
    const parentOf = project => (project.parentId && project.parentId !== project.id && visibleIds.has(project.parentId) ? project.parentId : 0);
    // Nom du projet auquel une ligne est rattachée (étiquette « rattaché à … » du Dashboard) : lu dans tout le jeu de données, même quand ce projet est dans un autre groupe de la liste.
    const projectById = new Map(dataset.projects.map(project => [project.id, project]));
    const parentNameOf = project => { const parent = projectById.get(project.parentId); return parent && parent !== project ? parent.acronyme : ''; };
    const kidIds = new Set(), motherIds = new Set();
    perProject.forEach(entry => { const parent = parentOf(entry.project); if (parent) { kidIds.add(entry.project.id); motherIds.add(parent); } });
    const entryOf = entry => {
      const cached = projectEntries.get(entry.project.id);
      if (cached) return cached;
      const opeRows = entry.view.opes.map(ope => {
        const t = sumRows(withUndatedCons(selYears.map(year => ({ year, att: ope.att[year] || 0, cons: ope.cons[measure][year] || 0 })), ope.cons[measure][NO_YEAR] || 0, entry.project, entry.project.programme));
        let attMasse = null; // null : attribué lu sur la ligne OPE, UB Invest ne le répartit pas par masse
        if (ope.attMasse) {
          attMasse = {};
          MASSES.forEach(mass => { attMasse[mass] = selYears.reduce((sum, year) => sum + (ope.attMasse[mass][year] || 0), 0); });
        }
        return {
          key: `${entry.project.id}:${ope.rank}`, rank: ope.rank, codes: ope.lines.map(line => line.code).filter(Boolean), libelle: ope.lines.map(line => line.libelle).filter(Boolean).join(' · '),
          withoutLine: ope.lines.length === 0, lines: ope.lines.map(line => ({ id: line.id, code: line.code })), start: (ope.exportDates && ope.exportDates.start) || '', ...endOfOpe(ope), attSource: ope.attSource, shared: !!ope.shared, part: ope.part || null, financeurs: ope.financeurs || [], decisions: ope.decisions || [], bailleur: ope.bailleur, att: t.att, cons: t.cons, over: t.dated > t.att, pct: pctText(t.cons, t.att),
          expenses: ope.expenses.filter(expense => selYears.includes(expense.year)), attMasse,
          undetailed: undatedConsCounted && measure === 'CP' ? (ope.cons.CP[NO_YEAR] || 0) : 0
        };
      });
      const made = {
        project: entry.project, att: entry.att, cons: entry.cons, dated: entry.dated, over: entry.dated > entry.att, pct: pctText(entry.cons, entry.att),
        expenses: entry.view.expenses.filter(expense => selYears.includes(expense.year)),
        undetailed: undatedConsCounted && measure === 'CP' ? entry.view.undetailedCP : 0, opes: opeRows, excludedOpes: entry.view.excluded,
        // 'initial' : projet qui a des réattributions ; 'reattrib' : ligne de réattribution (sous sa mère, ou seule quand sa mère n'est pas dans la liste)
        attShared: opeRows.length > 0 && opeRows.every(row => row.attSource === 'ope' && row.shared),
        // D'où vient l'attribué du projet : 'ope' (toutes ses OPE lues sur la ligne), 'projet' (saisi), 'mixte'.
        attSource: !opeRows.length || opeRows.every(row => row.attSource !== 'ope') ? 'projet' : (opeRows.every(row => row.attSource === 'ope') ? 'ope' : 'mixte'),
        role: kidIds.has(entry.project.id) ? 'reattrib' : (motherIds.has(entry.project.id) ? 'initial' : ''), parentName: parentNameOf(entry.project), kids: []
      };
      projectEntries.set(entry.project.id, made);
      return made;
    };
    const sumEntries = list => list.reduce((total, entry) => ({ att: total.att + entry.att, cons: total.cons + entry.cons, dated: total.dated + entry.dated }), { att: 0, cons: 0, dated: 0 });
    const statusCountsOf = list => {
      const counts = new Map();
      list.forEach(entry => counts.set(entry.project.statut, (counts.get(entry.project.statut) || 0) + 1));
      return Array.from(counts.entries()).map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label, 'fr'));
    };
    // La ligne (projet ou prolongation) qui a la date limite de financement la plus lointaine, parmi celles qui en ont une (à égalité, la première de la liste).
    const farthestLimit = list => list.filter(item => item.project.limit).reduce((best, item) => (!best || item.project.limit > best.project.limit ? item : best), null);
    const byAcronyme = (a, b) => a.project.acronyme.localeCompare(b.project.acronyme, 'fr') || a.project.typeRank - b.project.typeRank; // à nom égal, la ligne initiale avant ses prolongations / réattributions
    // Réattributions sous leur projet : dans une liste, une ligne de réattribution dont la mère (ou une mère plus haute) est dans la même liste
    // passe sous elle ; le total de la mère devient mère + réattributions (montants des lignes filles = complément, décision du 26/11/2026),
    // le consommé reste sur la mère (même OPE). Sinon (mode « À plat », mère filtrée ou dans un autre groupe) la ligne reste seule.
    const nest = list => {
      if (state.reattrib === 'flat') return list.slice().sort(byAcronyme);
      const byId = new Map(list.map(entry => [entry.project.id, entry]));
      const rootOf = entry => {
        let current = entry;
        for (let hops = 0; hops < 6; hops += 1) {
          const parent = byId.get(current.project.parentId);
          if (!parent || parent === current) return current === entry ? null : current;
          current = parent;
        }
        return null;
      };
      const kidsOf = new Map(), top = [];
      list.forEach(entry => { const root = rootOf(entry); if (root) { if (!kidsOf.has(root)) kidsOf.set(root, []); kidsOf.get(root).push(entry); } else top.push(entry); });
      return top.map(entry => {
        const mine = kidsOf.get(entry);
        if (!mine) return entry;
        mine.sort((a, b) => (a.project.decisionDate || '9999').localeCompare(b.project.decisionDate || '9999') || byAcronyme(a, b));
        const t = sumEntries([entry].concat(mine));
        // Replié, le dossier montre la date limite de financement la plus lointaine (celle de la dernière prolongation) ; déplié, chaque ligne montre la sienne (Antoine, 07/12/2026).
        const far = farthestLimit([entry].concat(mine));
        return Object.assign({}, entry, { att: t.att, cons: t.cons, dated: t.dated, over: t.dated > t.att, pct: pctText(t.cons, t.att), ownAtt: entry.att, ownCons: entry.cons, kids: mine, limitFar: far ? far.project.limit : '', limitFarId: far ? far.project.id : 0 });
      }).sort(byAcronyme);
    };
    const groupTotals = list => { const t = sumEntries(list); return { att: t.att, cons: t.cons, pct: pctText(t.cons, t.att), over: t.dated > t.att }; };

    // Volets : un par programme, ses projets dessous.
    const byProgramme = new Map();
    perProject.forEach(entry => {
      const list = byProgramme.get(entry.project.programme) || [];
      list.push(entryOf(entry)); byProgramme.set(entry.project.programme, list);
    });
    const groups = Array.from(byProgramme.entries()).map(([programme, entries]) => {
      const projects = nest(entries);
      return Object.assign({ programme, count: projects.length, statusCounts: statusCountsOf(projects), projects }, groupTotals(entries));
    }).sort((a, b) => (a.programme === NO_PROGRAMME) - (b.programme === NO_PROGRAMME) || a.programme.localeCompare(b.programme, 'fr'));

    // Volets par axe InnovationS, puis par action, puis le projet (Programmes.Axe_InnovationS et Actions_InnovationS). Un projet est compté une
    // fois dans son axe et dans CHAQUE action de son programme (la somme des actions peut dépasser l'axe). Un programme sans axe : groupe « Sans axe renseigné ».
    const axeBuckets = new Map();
    perProject.forEach(raw => {
      const entry = entryOf(raw), axe = entry.project.axe;
      if (!axeBuckets.has(axe)) axeBuckets.set(axe, { entries: [], actions: new Map() });
      const bucket = axeBuckets.get(axe);
      bucket.entries.push(entry);
      if (!axe) return;
      (entry.project.actions.length ? entry.project.actions : [NO_ACTION]).forEach(action => {
        if (!bucket.actions.has(action)) bucket.actions.set(action, []);
        bucket.actions.get(action).push(entry);
      });
    });
    const markMulti = list => list.map(entry => (entry.project.actions.length > 1 ? Object.assign({}, entry, { multi: entry.project.actions.length }) : entry));
    const axeGroups = Array.from(axeBuckets.entries()).map(([axe, bucket]) => {
      const projects = nest(bucket.entries);
      const subs = Array.from(bucket.actions.entries()).map(([action, entries]) => {
        const list = nest(entries);
        return Object.assign({ key: `act|${axe}|${action}`, label: action, noAction: action === NO_ACTION, count: list.length, statusCounts: statusCountsOf(list), projects: markMulti(list) }, groupTotals(entries));
      }).sort((a, b) => (a.noAction - b.noAction) || a.label.localeCompare(b.label, 'fr'));
      return Object.assign({ key: `axe|${axe}`, label: axe || NO_AXE, noAxe: !axe, count: projects.length, statusCounts: statusCountsOf(projects), projects: axe ? [] : projects, subs: axe ? subs : [] }, groupTotals(bucket.entries));
    }).sort((a, b) => (a.noAxe - b.noAxe) || a.label.localeCompare(b.label, 'fr'));

    const total = sumRows(rows);
    const gapCount = { gap: 0, nodetail: 0 };
    perProject.forEach(entry => { if (entry.project.gap) gapCount[entry.project.gap.kind] += 1; });
    const statuses = (statusChoices && statusChoices.length ? statusChoices : STATUS_FALLBACK).slice();
    dataset.projects.forEach(project => { if (project.statut && !statuses.includes(project.statut)) statuses.push(project.statut); });
    const orphanExpenses = selYears.length ? dataset.orphans.filter(expense => selYears.includes(expense.year)) : [];
    const noProjectFilter = !state.programmes.length && !state.statuts.length && !query;

    return {
      measure, years: availableYears, defaultYears, selYears, allYears, hiddenNoYear: hiddenNoYear.att + hiddenNoYear.cons > 0 ? hiddenNoYear : null, rows,
      kpi: { att: total.att, cons: total.cons, pct: pctText(total.cons, total.att), pctN: pctN(total.cons, total.att), reste: Math.max(0, total.att - total.cons), over: total.dated > total.att },
      chartA: chart(['year', 'programme'], 'Années'), chartB: chart(['programme', 'year'], 'Programmes'),
      groups, axeGroups: dataset.axeAvailable ? axeGroups : [], groupBy: dataset.axeAvailable && state.groupBy !== 'programme' ? 'axe' : 'programme', axeAvailable: !!dataset.axeAvailable,
      reattrib: { group: state.reattrib !== 'flat', available: !!dataset.hasReattributions },
      count: groups.reduce((n, group) => n + group.count, 0), gapCount,
      bailleur: { innovations: includeInn, idex: includeIdx, idexProjects: dataset.projects.filter(project => project.opes.some(ope => bailleurClass(ope.bailleur) === 'idx')).length, hidden: hiddenByBailleur },
      options: { programmes: Array.from(new Set(dataset.projects.map(project => project.programme))).sort((a, b) => (a === NO_PROGRAMME) - (b === NO_PROGRAMME) || a.localeCompare(b, 'fr')), statuses },
      orphans: noProjectFilter && orphanExpenses.length ? { expenses: orphanExpenses, AE: orphanExpenses.reduce((s, e) => s + e.AE, 0), CP: orphanExpenses.reduce((s, e) => s + e.CP, 0) } : null,
      outOfRange: dataset.outOfRange.count ? dataset.outOfRange : null
    };
  }

  // --- Table plate pour Grist-BI --------------------------------------------------------------------------------------------------
  // Une ligne « Attribué » et une ligne « Consommé » par projet et par année choisie (« Sans année » comprise) : les graphiques de
  // Grist-BI additionnent `Montant` par `Mesure`. `Reste` = attribué − consommé, SIGNÉ, porté par la ligne Attribué : sa somme sur
  // n'importe quel regroupement est le reste de ce regroupement (un projet en dépassement a un reste négatif). Les lignes Attribué
  // viennent d'abord (ordre de la légende). Même filtres que le reste de la page (années, programmes, statuts, recherche, CP/AE).
  const BI_TABLE = 'Dashboard_Financier';
  const BI_MONEY = '{"numMode":"currency","currency":"EUR","decimals":0}';
  const BI_COLUMNS = [
    { id: 'Programme', type: 'Text' }, { id: 'Axe', type: 'Text' }, { id: 'Action', type: 'Text' }, { id: 'Projet', type: 'Text' }, { id: 'Statut', type: 'Text' },
    { id: 'Annee', type: 'Text' }, { id: 'Mesure', type: 'Text' },
    { id: 'Montant', type: 'Numeric', widgetOptions: BI_MONEY }, { id: 'Attribue', type: 'Numeric', widgetOptions: BI_MONEY },
    { id: 'Consomme', type: 'Numeric', widgetOptions: BI_MONEY }, { id: 'Reste', type: 'Numeric', widgetOptions: BI_MONEY }
  ];
  const BI_NO_STATUS = 'Sans statut';
  function biRows(result) {
    const kept = (result && result.rows || []).filter(row => row.att || row.cons);
    const base = row => ({ Programme: row.programme, Axe: row.project.axe || NO_AXE, Action: row.project.axe && row.project.actions.length ? row.project.actions.join(' + ') : NO_ACTION, Projet: row.project.acronyme, Statut: row.project.statut || BI_NO_STATUS, Annee: yearLabel(row.year) });
    const attribue = kept.map(row => Object.assign(base(row), { Mesure: 'Attribué', Montant: row.att, Attribue: row.att, Consomme: 0, Reste: row.att - row.cons }));
    const consomme = kept.map(row => Object.assign(base(row), { Mesure: 'Consommé', Montant: row.cons, Attribue: 0, Consomme: row.cons, Reste: 0 }));
    return attribue.concat(consomme);
  }

  // Applique le clic sur une barre ou un maillon du fil d'Ariane à l'état des filtres.
  function drillState(state, dim, value) {
    const next = Object.assign({}, state);
    if (dim === 'year') next.years = value == null ? null : [value];
    else next.programmes = value == null ? [] : [value];
    return next;
  }
  // Bascule d'une année dans le bandeau : null (= toutes) quand les cases sont à nouveau toutes cochées ; jamais « aucune ».
  function toggleYear(state, year, availableYears, defaultYears) {
    const base = defaultYears || availableYears;
    const current = Array.isArray(state.years) && state.years.length ? state.years.filter(y => availableYears.includes(y)) : base.slice();
    const next = current.includes(year) ? current.filter(y => y !== year) : current.concat([year]).sort((a, b) => (a === NO_YEAR ? 1 : b === NO_YEAR ? -1 : a - b));
    return next.length === 0 || (next.length === base.length && base.every(y => next.includes(y))) ? null : next;
  }

  global.DashboardLogic = {
    YEARS, futureYears, defaultYearsList, NO_YEAR, NO_YEAR_LABEL, NO_PROGRAMME, MEASURES, MASSES, GAP_TOLERANCE, STATUS_FALLBACK, STATUS_COLORS,
    NO_AXE, NO_ACTION, buildDataset, compute, scopeOf, financeurScope, reconcileAttribue, exportReading, RECON_KINDS, defaultState, drillState, toggleYear, statusColors, yearLabel,
    eur, eurExact, compact, pctN, pctText, pctLabel, exceeds, isFull, refNameMap, refRowName, endHistory, exportLines, exportLinesRaw, noOpeLines, noOpeLinesRaw, financeurSplit, financeursOfOpe, installeSplit, consommeSplit, bailleurFromExport, decisionSplit, decisionsOfOpe, opeDatesSplit, datesOfOpe, OPE_YEARS, refIds, isoDate, opeKey, fold, bailleurClass, bailleurLabel, bailleurFromLines, lineInfo, withBailleurNames, masseOf, masseOfLine, chosenMasse, MASSE_LABELS, MASSE_CHOICE_COLUMN,
    BI_TABLE, BI_COLUMNS, biRows, OPE_YEARS, BUDGET_YEARS, opeAttribue, choiceList
  };
})(window);
