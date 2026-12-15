/**
 * Comparaison de la structure UB Invest et du Dashboard — règles de calcul pures (tests/suite-structure-compare.js).
 *
 * Demande d'Antoine (04/12/2026, page Contrôle de gestion) : « recréer la structure d'UB Invest (Programme > Projet > Financements) avec le script d'import et la comparer à la version du Dashboard pour
 * voir les projets manquants, puis les financements manquants ou en trop ».
 *
 * L'export du script contient déjà tout (une ligne par projet × financeur × N° OPE × ligne budgétaire, avec Programme, Projet, Ligne budgétaire, Statuts) : le script n'a pas besoin d'être modifié.
 * Rien n'est recalculé à côté de l'import : on rejoue ses fonctions (ImportWaitingLogic.replay : dernières versions, regroupement par projet, rapprochement avec Grist, tableau de review avec les choix
 * du brouillon) et on lit le résultat comme un arbre :
 *   Programme (libellé de l'export)  >  Projet (dossier de l'export)  >  Financements (une ligne de l'export : N° OPE, financeur, ligne budgétaire, attribué).
 * « La version du Dashboard » est ce que Grist porte pour ce dossier : le projet retrouvé par l'import avec ses lignes rattachées (`Projet parent` + Type : sa famille), leurs lignes OPE
 * (Lignes_OPE.N_OPE) et le bailleur noté sur chaque ligne OPE (Lignes_OPE.Bailleur).
 *
 * Écarts relevés (rien n'est écrit, rien n'est décidé) :
 *   projet     : absent du Dashboard (aucun projet de Grist ne correspond), à confirmer (rapprochement probable), ambigu (plusieurs candidats) ou export illisible ;
 *   programme  : inconnu de Grist, ou différent de celui du projet retrouvé ;
 *   financement manquant : N° OPE absent de Lignes_OPE, présent mais relié à aucun projet de la famille, ou relié à un autre projet ; financeur de l'export pas noté sur la ligne OPE ;
 *   financement en trop  : N° OPE de la famille que l'export ne cite pas pour ce projet, financeur noté sur la ligne OPE que l'export ne cite pas ;
 *   à part     : projets de Grist qui portent une ligne OPE mais ne correspondent à aucun dossier de l'export ; programmes de Grist sans projet dans l'export.
 */
(function (global) {
  'use strict';

  const text = value => (value == null ? '' : String(value).trim());
  const num = value => { const n = Number(value); return Number.isFinite(n) ? n : 0; };
  const AMOUNT_TOLERANCE = 0.5; // un montant se compare à l'euro près (les arrondis d'affichage ne font pas un écart)
  const ATT_YEARS = [2022, 2023, 2024, 2025, 2026]; // les années dont l'export donne un « Attribué AAAA » (colonnes Attribue_AAAA)
  const TYPED_MASSES = ['M10_Fonctionnement', 'M20_Investissement', 'M30_Personnel']; // les trois masses saisies dans la fiche projet (colonnes c{année}_{masse}[_rang])
  const TYPED_YEARS = [2022, 2023, 2024, 2025, 2026, 2027, 2028, 2029, 2030];
  const unique = list => Array.from(new Set(list));
  const fmtEur = value => (global.DashboardLogic && global.DashboardLogic.eur ? global.DashboardLogic.eur(value) : `${Math.round(Number(value) || 0).toLocaleString('fr-FR')} €`);
  // Une liste de noms dans une phrase ne dépasse jamais deux noms (une OPE partagée par 11 projets ferait un paragraphe) : « A, B et 9 autres ».
  const shortList = names => (names.length <= 3 ? names.join(', ') : `${names.slice(0, 2).join(', ')} et ${names.length - 2} autres`);
  const refIdOf = value => { const n = Array.isArray(value) ? NaN : Number(value); return Number.isFinite(n) && n > 0 ? n : 0; };
  const STATUS = {
    found: 'Dans Grist', probable: 'À confirmer', ambiguous: 'Plusieurs candidats', blocked: 'UB Invest illisible', missing: 'Absent de Grist'
  };
  // Les états d'un financement (une ligne d'export) : « ok », puis les manques.
  const FIN_STATE = {
    ok: 'Dans Grist', 'projet-absent': 'Projet absent de Grist', absente: 'OPE absente de Grist', 'a-relier': 'OPE à relier au projet', autre: 'OPE d\'un autre projet',
    financeur: 'Financeur non noté dans Grist', 'sans-numero': 'Sans N° OPE'
  };
  const FILTERS = [
    { key: 'missing', label: 'Projets absents de Grist', help: 'Dossiers d\'UB Invest sans projet correspondant dans Grist : l\'import les créerait.', tone: 'bad' },
    { key: 'confirm', label: 'Projets à confirmer', help: 'Rapprochement probable ou ambigu : le projet de Grist n\'est pas encore choisi avec certitude (à confirmer dans l\'import).', tone: 'warn' },
    { key: 'programme', label: 'Programme différent', help: 'Programme d\'UB Invest inconnu de Grist, ou différent de celui du projet retrouvé.', tone: 'warn' },
    { key: 'valeurs', label: 'Acronyme ou montant différent', help: 'Dossier retrouvé dans Grist (par son N° OPE), mais l\'acronyme du projet n\'est pas le nom d\'UB Invest (ou le même acronyme sert à plusieurs projets), ou le montant attribué d\'une de ses OPE n\'est pas celui d\'UB Invest : jamais un « conforme ».', tone: 'warn' },
    { key: 'todo', label: 'À régler dans l\'import', help: 'Dossiers que la review de l\'import garde en « À régler » (case rouge ou orange, rapprochement à confirmer, ligne de Grist à vérifier) : à traiter dans l\'import avant « Écrire ».', tone: 'warn' },
    { key: 'finMissing', label: 'Financements manquants', help: 'N° OPE d\'UB Invest absent de Lignes_OPE, relié à aucun projet de la famille ou à un autre projet, ou financeur non noté sur la ligne OPE.', tone: 'bad' },
    { key: 'finExtra', label: 'Financements en trop', help: 'N° OPE ou financeur noté dans Grist pour ce projet qu\'UB Invest ne cite pas.', tone: 'warn' }
  ];

  // Libellé de projet de Grist (acronyme, à défaut le nom) : celui du Dashboard.
  const labelOf = project => (project ? project.label : '');

  // Les dossiers de l'export que la vue ne montre PAS, et pourquoi (`why` : financeur, lot, retire, meme-nom, inconnu). `inconnu` ne doit jamais arriver : le test général du comptage le garantit.
  // Un dossier se compte PAR PROGRAMME (un programme + un nom de projet) : la vue et UB Invest donnent le même nombre de projets pour chaque programme.
  function excludedDossiers(input, nodes, allNodes, IH, rowInScope) {
    const K = global.ImportLotsLogic, norm = IH.normalize;
    const shown = new Set(nodes.map(node => `${norm(node.programme)}|${node.key}`)), shownAnywhere = new Set(nodes.map(node => node.key)), filtered = new Set(allNodes.map(node => node.key));
    const status = new Map(((input && input.lots) || []).map(row => [text(row.Lot), row.Statut]));
    const groups = K ? K.lotGroups(input.rows) : new Map();
    const removedField = K ? K.REMOVED_FIELD : 'Retire_de_la_file';
    // Les lignes COURANTES de l'export (dernière version de chaque ligne, envois valides) : c'est d'elles que dépend le financeur d'un dossier. Une ancienne version (autre financeur, avant correction de l'export) ne le
    // rend pas « non affiché » : Antoine, 10/12/2026, « 1 non affiché lié à un autre financeur : pas nécessaire » (ligne du programme).
    let currentIds = null;
    try { const versions = IH.latestVersions(K ? K.activeRows(input.rows || [], input.lots || []) : (input.rows || [])); currentIds = new Set(versions.lines.concat(versions.bare || []).map(row => row.id)); } catch (err) { currentIds = null; }
    const dossiers = new Map();
    // Les envois valides plus anciens que le dernier ne sont plus UB Invest (10/12/2026) : leurs dossiers ne sont jamais « non affichés », ils n'existent plus.
    const older = new Set(K ? K.supersededRows(input.rows || [], input.lots || []) : []);
    (input.rows || []).forEach(row => {
      if (older.has(row)) return;
      const key = norm(row.Projet);
      if (!key) return;
      const pair = `${norm(row.Programme)}|${key}`;
      if (!dossiers.has(pair)) dossiers.set(pair, { key, rows: [] });
      dossiers.get(pair).rows.push(row);
    });
    const out = [];
    dossiers.forEach(({ key, rows }, pair) => {
      if (shown.has(pair)) return;
      // Le filtre Financeur vaut pour TOUTE la page (Antoine, 10/12/2026 : « si le financeur n'est pas coché, ses dossiers n'apparaissent pas du tout sur la page ») : un dossier dont aucune ligne n'est du financeur coché
      // n'est pas « non affiché », il n'existe pas ici (ni dans la liste, ni dans le compteur, ni dans le total).
      const currentRows = currentIds ? rows.filter(row => currentIds.has(row.id)) : [];
      if (rowInScope && !(currentRows.length ? currentRows : rows).some(rowInScope)) return;
      const names = rows.map(row => text(row.Projet)).filter(Boolean), programmes = rows.map(row => text(row.Programme)).filter(Boolean);
      const item = { key, name: names[0], programme: programmes[0] || '', why: 'inconnu', detail: '' };
      const queued = rows.filter(row => !text(row[removedField]));
      if (shownAnywhere.has(key)) { item.why = 'meme-nom'; item.detail = 'même nom d\'UB Invest qu\'un dossier d\'un autre programme : l\'import les regroupe en un seul projet'; }
      else if (filtered.has(key)) return; // masqué par le filtre Financeur : n'apparaît nulle part (règle ci-dessus)
      else if (!queued.length) { item.why = 'retire'; item.detail = 'retiré de la file d\'attente de l\'import'; }
      else if (K) {
        const reasons = unique(queued.map(row => { const group = groups.get(text(row.Lot)); return group ? K.excludedReason(group, status.get(text(row.Lot))) : ''; }).filter(Boolean));
        if (reasons.length) { item.why = 'lot'; item.detail = `envoi mis de côté (${reasons[0]})`; }
      }
      out.push(item);
    });
    return out.sort((a, b) => a.programme.localeCompare(b.programme, 'fr') || a.name.localeCompare(b.name, 'fr'));
  }

  function compute(input) {
    const W = global.ImportWaitingLogic;
    const out = { ready: false, lot: '', programmes: [], extraProjects: [], extraProgrammes: [], counts: null };
    if (!W || !W.replay || !input) return out;
    let replayed = null;
    try { replayed = W.replay(input, { withBare: true }); } catch (err) { console.warn('Structure UB Invest : calcul impossible :', err); return out; }
    if (!replayed) return out;
    const { IH, ctx, table, versions } = replayed, draftChoices = (replayed.draft && replayed.draft.decisions) || new Map();
    const renamedTo = new Set((table.renames || []).map(item => item.to)); // programmes de Grist que le brouillon renomme comme l'export
    const compactOf = label => IH.normalize(label).replace(/\s+/g, ''); // sans espaces : « KIC Raw Materials » = « KIC RawMaterials »
    // Deux noms de programme se ressemblent (casse, espaces, ou l'un contenu dans l'autre en mots entiers : « SPARK » / « SPARK-Bordeaux », « Bordeaux SPARK », « SPARK Bordeaux 2030 »). C'est la seule
    // porte d'un alignement de programmes (Antoine, 07/12/2026 : « Labcom'UP » et « Attractivité des carrières » n'ont aucun rapport, un projet rapproché ne les relie pas).
    const wordsOf = label => IH.normalize(label).split(' ').filter(Boolean);
    const namesRelated = (a, b) => {
      if (compactOf(a) === compactOf(b)) return !!compactOf(a);
      const wa = wordsOf(a), wb = wordsOf(b), small = wa.length <= wb.length ? wa : wb, big = wa.length <= wb.length ? wb : wa;
      return small.length > 0 && small.join('').length >= 4 && small.every(word => big.includes(word));
    };
    // Les noms que l'export donne à chaque programme, RETENUS (colonne Noms_UB_Invest de Grist, ou posés au brouillon). Une correspondance seulement déduite (« tous les projets retrouvés sont dans ce programme »)
    // n'est écrite nulle part : le nom diffère bel et bien dans Grist, c'est un écart à dire (Renommer / Garder), pas un nom retenu.
    const deducedAliases = new Set(((table.correspondances && table.correspondances.list) || []).filter(m => m.kind === 'prog' && m.source === 'deduit').map(m => `${m.targetId}|${m.n}`));
    const aliasesOfProject = new Map(((table.ctx || ctx).projects || []).map(project => [project.id, project.aliasN || []])); // les noms que l'export donne à chaque projet, retenus (Garder)
    const linksOfProject = new Map(((table.ctx || ctx).projects || []).map(project => [project.id, project.linkN || []])); // les dossiers d'UB Invest RELIÉS à ce projet (« C'est le même projet »), sans que l'écart d'acronyme soit accepté
    const aliasesOfProgramme = new Map(((table.ctx || ctx).programmeList || []).map(p => [p.id, (p.aliasN || []).filter(n => !deducedAliases.has(`${p.id}|${n}`))]));

    // --- Les projets de Grist, leurs familles et leurs lignes OPE ----------------------------------------------------------------------
    const byId = new Map(ctx.projects.map(project => [project.id, project]));
    const children = new Map();
    ctx.projects.forEach(project => { if (project.parentId && byId.has(project.parentId)) { if (!children.has(project.parentId)) children.set(project.parentId, []); children.get(project.parentId).push(project.id); } });
    const rootOf = id => { const seen = new Set(); let cur = id; while (cur && !seen.has(cur)) { seen.add(cur); const parent = byId.get(cur) && byId.get(cur).parentId; if (!parent || !byId.has(parent)) return cur; cur = parent; } return id; };
    const familyOf = root => { const list = [], seen = new Set(); const walk = id => { if (seen.has(id)) return; seen.add(id); list.push(id); (children.get(id) || []).forEach(walk); }; walk(root); return list; };
    const codesOf = id => unique((ctx.slotsByProject.get(id) || []).flatMap(slot => slot.ids)).map(ligneId => ctx.ligneById.get(ligneId)).filter(Boolean)
      .map(ligne => ({ key: IH.opeKey(ligne.N_OPE), code: text(ligne.N_OPE), ligneId: Number(ligne.id), att: num(ligne.Montant_attribue) })).filter(item => item.key);
    const programmeIdOfProject = id => { const raw = ctx.projectById.get(id); return raw ? refIdOf(raw.Programme) : 0; };
    const programmeOfProject = id => { const raw = ctx.projectById.get(id); const p = raw ? ctx.programmeById.get(refIdOf(raw.Programme)) : null; return p ? p.label : ''; };
    // Les bailleurs notés sur une ligne OPE de Grist (RefList vers Grands_Programmes, ou noms d'une ancienne colonne de choix).
    const bailleurNamesOf = ligne => {
      const raw = ligne ? ligne[IH.BAILLEUR_COLUMN || 'Bailleur'] : null;
      const items = Array.isArray(raw) ? raw : (raw == null || raw === '' ? [] : [raw]);
      return unique(items.map(item => (typeof item === 'number' ? (ctx.grands.byId.get(item) || {}).name : (typeof item === 'string' && item !== 'L' ? item : ''))).filter(Boolean));
    };
    // « Dans Grist, à vérifier » de l'import : la ligne de ce projet que l'export attribue à d'autres, avec le choix déjà fait (retirer / garder). Absente de cette liste, l'import ne propose rien pour elle.
    const reviewOf = (projectId, ligneId) => {
      const info = table.extras, project = info && info.projects ? info.projects.find(item => item.id === projectId) : null;
      const line = project ? project.lines.find(item => item.ligneId === ligneId && !item.blocked) : null;
      return line ? { decision: line.decision || '' } : null;
    };
    // La colonne de Projets qui porte cette ligne est-elle une formule ? Alors le retrait ne peut pas s'écrire : à faire à la main (jamais un bouton qui ne ferait rien).
    const blockedColumn = (projectId, ligneId) => {
      const slot = (ctx.slotsByProject.get(projectId) || []).find(item => item.ids.includes(ligneId));
      return slot && ctx.isFormula && ctx.isFormula('Projets', slot.column) ? slot.column : '';
    };
    const labelsOfHolders = (ids, exclude) => unique(ids.flatMap(ligneId => ctx.projectsByLigne.get(ligneId) || []).filter(id => !exclude || !exclude.has(id)).map(id => labelOf(byId.get(id))).filter(Boolean));
    // Les mêmes projets avec leur identifiant : la page en fait des références cliquables (règle d'Antoine, 07/12/2026 : tout projet affiché ouvre sa fiche).
    const refsOfHolders = ids => unique(ids.flatMap(ligneId => ctx.projectsByLigne.get(ligneId) || [])).map(id => ({ id, label: labelOf(byId.get(id)) })).filter(item => item.label);

    // todo = au moins une case rouge ou orange · later = mis de côté (⏱) · ready = prêt à écrire · same = Grist est à jour · skip = écarté.
    const importOf = row => {
      const found = W.causesOf ? W.causesOf(row) : { all: [], byOpe: new Map() }, state = row.state === 'skip' ? 'skip' : ((W.stateOf ? W.stateOf(row) : null) || 'same');
      const byOpe = {};
      found.byOpe.forEach((list, code) => { byOpe[code] = list; });
      return { status: state, anomalies: row.anomalies || 0, causes: state === 'todo' || state === 'later' ? found.all : [], byOpe, creates: row.state === 'add', gristPending: 0, writes: row.state === 'skip' || row.anomalies ? [] : (row.writes || []), noOp: text(row.noOpWhy), lost: row.lostCols || [] }; // writes : ce que « Écrire » écrit pour ce dossier (même « inchangé » : description, montants…)
    };
    // --- Le financeur du sous-header, appliqué LIGNE PAR LIGNE (08/12/2026, Antoine, sur InnovationS : « je sais même pas pourquoi ça m'affiche la ligne IdEx et ça prend en compte son montant ») ------------------
    // Sous un filtre Financeur (InnovationS ou Idex), une ligne d'export d'un autre financeur n'est ni affichée ni comptée, des deux côtés : l'OPE qui n'a plus aucune ligne du financeur choisi disparaît avec ses écarts
    // et ses correctifs, un projet qui n'a plus rien disparaît. Même classement que le Dashboard : un nom de financeur vide ou « InnovationS » = 'inn', tout autre = 'idex'. « Les deux » garde tout.
    const finMode = input.fin === 'inn' || input.fin === 'idex' ? input.fin : 'both';
    // La règle du filtre vit à UN seul endroit (DashboardLogic.financeurScope : liste du Dashboard, alertes, contrôle des montants, structure) ; ici seulement l'application à un nom de financeur d'export.
    const finScope = global.DashboardLogic.financeurScope(finMode);
    const finClassesOf = names => { const classes = new Set(names.map(name => (global.DashboardLogic.bailleurClass(name) === 'inn' ? 'inn' : 'idex'))); if (!classes.size) classes.add('inn'); return classes; };
    const finKeeps = name => finScope.counted({ bailleur: name });
    // --- Un nœud par dossier de l'export -----------------------------------------------------------------------------------------------
    const nodes = [], rootsMapped = new Map(); // id de la racine → { keys: Set des N° OPE cités par l'export, nodes }
    table.rows.forEach(row => {
      const entry = row.entry, match = row.match || {};
      const decided = row.target ? byId.get(Number(row.target.id)) || null : null;
      const guess = match.projectId != null ? byId.get(Number(match.projectId)) || null : null;
      // Un dossier SANS aucun N° OPE (UB Invest le liste sans financement) ne se rapproche que par son nom ; l'import ne le traite pas, donc aucun choix ne pourrait confirmer un rapprochement. Un nom qui ressemble
      // à celui d'un projet DÉJÀ pris par un autre dossier (« formation des personnels… » contenu dans « Chargés de projets - formation des personnels… ») n'est jamais rapproché de force : le dossier est absent du Dashboard.
      const bareEntry = entry.opes.length > 0 && entry.opes.every(ope => !ope.key);
      const mapped = bareEntry && match.claimedBy ? null : (decided || (row.decision && row.decision.action === 'create' ? null : guess));
      let status;
      if (!mapped && bareEntry) status = 'missing';
      else if (!mapped) status = match.status === 'blocked' ? 'blocked' : (match.status === 'conflict' && !(row.decision && row.decision.action === 'create') ? 'ambiguous' : 'missing');
      else status = match.status === 'sure' || (bareEntry && match.retained) || (decided && row.state !== 'tbd') ? 'found' : 'probable'; // dossier sans N° OPE : aucun choix du brouillon ne le confirme, seule la correspondance retenue (« C'est le même projet ») le fait
      const root = mapped ? rootOf(mapped.id) : 0, family = root ? new Set(familyOf(root)) : new Set();
      const node = {
        key: row.key, name: text(entry.name), programme: text(entry.programme), status, statusLabel: STATUS[status], reason: text(match.reason),
        project: mapped ? { id: mapped.id, label: mapped.label, name: mapped.name, type: mapped.typeTag || '', programme: programmeOfProject(mapped.id) } : null,
        family: family.size ? Array.from(family).map(id => ({ id, label: labelOf(byId.get(id)), type: (byId.get(id) || {}).typeTag || '' })) : [],
        candidates: status === 'ambiguous' || status === 'probable' ? (match.candidates || []).map(item => ({ id: item.id, label: item.label })) : [],
        claimedBy: match.claimedBy ? match.claimedBy.name : '', // un autre dossier de l'export a déjà retrouvé ce projet de Grist (par son N° OPE) : celui-ci attend un choix
        programmeGap: null, opes: [], extraOpes: [], issues: {}, flags: new Set(),
        // Un dossier SANS aucun N° OPE (UB Invest le liste sans financement) : il se montre et se compare par son nom, mais l'import ne le traite pas (il ne traite que les lignes avec N° OPE).
        bare: bareEntry,
        // La fiche du projet dans UB Invest (15/12/2026) : ses deux identifiants, lus tels que le dernier envoi les donne ; null quand l'envoi n'en porte pas (le script à jour les envoie).
        ub: global.CoreUbLink ? global.CoreUbLink.fromLines(entry.lines) : null,
        // Ce que le brouillon de l'import dit déjà : projet à créer, cellule Programme déjà corrigée (un correctif déjà posé n'est plus à proposer).
        // Où en est ce dossier dans la review de l'import (Antoine, 07/12/2026 : « dire si le projet est quelque part dans À régler ») : les mêmes états et les mêmes causes que le tableau d'import et les triangles du Dashboard.
        imp: importOf(row),
        planned: row.decision && row.decision.action === 'create' && row.decision.confirmed ? ((draftChoices.get(row.key) || {}).mode === 'new' ? 'chosen' : 'default') : '',
        // La case « Titre complet » du tableau d'import : orange (`conf`) tant que le nom de l'export ne correspond à rien de ce que Grist appelle ainsi le projet (acronyme, titre, nom retenu) ; le dossier reste alors « À régler » et « Écrire » ne l'écrit pas.
        nameCell: row.cells && row.cells.name ? { state: row.cells.name.state, g: text(row.cells.name.g), e: text(row.cells.name.alt != null ? row.cells.name.alt : row.cells.name.raw), edited: !!row.cells.name.edited } : null,
        acrEdited: !!(row.cells && row.cells.acr && row.cells.acr.edited), acrValue: row.cells && row.cells.acr && row.cells.acr.edited ? text(row.cells.acr.v) : '',
        progEdited: !!(row.cells && row.cells.prog && row.cells.prog.edited), progValue: row.cells && row.cells.prog && row.cells.prog.edited ? text(row.cells.prog.v) : '', progCell: row.key + '|prog'
      };
      if (node.bare) node.imp = { status: 'bare', anomalies: 0, causes: [], byOpe: {}, creates: false, gristPending: 0, writes: [] };
      // Programme : inconnu de Grist, ou différent de celui du projet retrouvé. Deux échelles (Antoine, 07/12/2026) : 1) le projet est-il dans le bon programme de Grist ? (`different`) ;
      // 2) le programme de Grist porte-t-il le nom d'UB Invest ? (`ecriture` : même programme, écrit autrement, un renommage règle ; `inconnu` : aucun programme de ce nom, parfois un proche).
      if (node.programme && ctx.programmeList.length) {
        const found = IH.matchLabel(node.programme, ctx.programmeList, p => [p.n]), n = IH.normalize(node.programme);
        const renamedProgramme = (table.renames || []).find(item => item.to === node.programme);
        // Une correspondance retenue (colonne Noms_UB_Invest, ou posée au brouillon) dit que l'export nomme ce programme autrement : c'est voulu, pas un écart de nom.
        const alias = !found.exact ? ctx.programmeList.find(p => p.n !== n && (aliasesOfProgramme.get(p.id) || []).includes(n)) || null : null;
        const projectProgramme = node.project ? node.project.programme : '';
        // Le programme de Grist qui porte CE NOM d'export (exact, écrit autrement, correspondance retenue, nom proche confirmé) : c'est lui, et lui seul, que la ligne du programme montre à gauche. Le programme
        // d'un projet rapproché, lui, se dit sur la ligne du projet (« Autre programme »), jamais en le mêlant au nom du programme.
        node.programmeNamed = found.exact ? found.item.label : '';
        if (!found.exact && renamedProgramme) { node.programmeNamed = renamedProgramme.from; node.programmeGap = { kind: 'ecriture', e: node.programme, g: renamedProgramme.from, programmeId: renamedProgramme.id, planned: true }; } // « renommer comme l'export » posé au brouillon : à écrire
        else if (alias) { node.programmeNamed = alias.label; if (projectProgramme && alias.label !== projectProgramme) node.programmeGap = { kind: 'different', e: alias.label, g: projectProgramme, suggestion: '' }; }
        else if (!found.exact) {
          const near = found.suggestion;
          // Le même nom à une espace près (« KIC Raw Materials » / « KIC RawMaterials ») : c'est le même programme, écrit autrement, quand le projet y est déjà.
          const sameProgramme = near && compactOf(near.label) === compactOf(node.programme) && (!projectProgramme || projectProgramme === near.label);
          // Aligné par le projet (07/12/2026, Antoine : « SPARK-Bordeaux » dans Grist, « SPARK » dans l'export, alignés mais dits « inconnus ») : le dossier est RETROUVÉ dans Grist (N° OPE, décision) et le projet
          // est dans ce programme : le contrôle a déjà aligné les deux noms, c'est le même cas qu'une écriture différente (suffixe, préfixe, nom proche) : renommer, ou garder le nom de Grist (correspondance retenue).
          // « Inconnu » est réservé à un programme que rien n'aligne.
          const projectProgrammeId = node.status === 'found' && node.project ? programmeIdOfProject(node.project.id) : 0;
          // Jamais par le projet seul (07/12/2026, Antoine : « Labcom'UP » et « Attractivité des carrières » vus comme fusionnés, aucun rapport) : le NOM doit déjà être proche (suffixe, préfixe, nom voisin)
          // et le projet retrouvé confirme que c'est ce programme ; un projet rapproché à tort ne rapproche jamais deux programmes.
          const aligned = !sameProgramme && projectProgramme && projectProgrammeId && ((near && near.label === projectProgramme) || namesRelated(node.programme, projectProgramme));
          node.programmeNamed = sameProgramme ? near.label : (aligned ? projectProgramme : '');
          node.programmeGap = sameProgramme
            ? { kind: 'ecriture', e: node.programme, g: near.label, programmeId: near.id, planned: false, keep: true }
            : (aligned ? { kind: 'ecriture', e: node.programme, g: projectProgramme, programmeId: projectProgrammeId, planned: false, keep: true, alignedBy: 'projet' }
              : { kind: 'inconnu', e: node.programme, g: projectProgramme, suggestion: near ? near.label : '', suggestionId: near ? near.id : 0 });
        }
        else if (node.project && projectProgramme && found.item.label !== projectProgramme) node.programmeGap = { kind: 'different', e: found.item.label, g: projectProgramme, suggestion: '' };
        // Même programme, écrit autrement (07/12/2026, Antoine : « « boosters » / « Boosters » : un écart, mais aucune explication, aucun bouton ») : l'import le rapproche déjà (majuscules, accents et
        // ponctuation ne comptent pas), mais le nom de Grist n'est pas celui de l'export. Un écart se dit toujours : constat + correctif (renommer le programme de Grist comme l'export).
        else if (found.exact && found.item.label !== node.programme) node.programmeGap = { kind: 'ecriture', e: node.programme, g: found.item.label, programmeId: found.item.id, planned: !!renamedProgramme };
        node.programmeKnown = !!found.exact || !!alias;
      } else { node.programmeKnown = true; node.programmeNamed = ''; }
      // Financements : une entrée par N° OPE de l'export, ses lignes (financeur × ligne budgétaire) dedans.
      node.hadOpes = entry.opes.length > 0;
      entry.opes.forEach((ope, index) => {
        // Filtre Financeur : seules les lignes du financeur choisi comptent ; une OPE qui n'en garde aucune n'est pas montrée (ni ses écarts, ni ses correctifs).
        const keptLines = ope.lines.filter(src => finKeeps(text(src.Financeur)));
        if (finMode !== 'both' && !(keptLines.length || (!ope.lines.length && finMode === 'inn'))) return;
        const mixed = keptLines.length < ope.lines.length; // une OPE cofinancée : Grist en porte le total, jamais la part d'un seul financeur
        const line = row.lines.find(item => item.key === ope.key) || row.lines[index] || null;
        const ids = ctx.ligneIdsByKey.get(ope.key) || [];
        const holders = unique(ids.flatMap(ligneId => ctx.projectsByLigne.get(ligneId) || []));
        let state, detail = '';
        if (!ope.key) { state = 'sans-numero'; detail = 'Ce projet n\'a aucune ligne de financement avec N° OPE dans UB Invest.'; }
        else if (!mapped) { state = 'projet-absent'; detail = holders.length ? `N° OPE déjà dans Grist (${shortList(labelsOfHolders(ids))}), relié à aucun projet de cet export` : ''; }
        else if (!ids.length) { state = 'absente'; detail = 'Aucune ligne OPE avec ce numéro dans Grist : l\'import la créerait.'; }
        else if (holders.some(id => family.has(id))) state = 'ok';
        else if (!holders.length) { state = 'a-relier'; detail = 'La ligne OPE existe dans Grist mais aucun projet ne la porte : à relier à ce projet.'; }
        else { state = 'autre'; detail = `Ligne OPE portée par ${shortList(labelsOfHolders(ids, family))}, pas par ce projet.`; }
        const bailleur = line && line.bailleur && line.bailleur.on ? line.bailleur : null;
        const gristNames = bailleur ? bailleur.g : [], exportNames = bailleur ? bailleur.e : [];
        const lines = keptLines.map(src => {
          const financeur = text(src.Financeur);
          const gp = bailleur && financeur ? ctx.grands.byN.get(IH.normalize(financeur)) || null : null;
          let lineState = state;
          // Financeur de l'export pas noté sur la ligne OPE de Grist (Bailleur) : l'OPE est là mais le Dashboard ne sait pas qui l'a attribuée.
          let note = '';
          if (state === 'ok' && bailleur && financeur) {
            if (!gp) note = 'Financeur absent de la table Grands_Programmes : il ne peut pas être noté sur la ligne OPE.';
            else if (!bailleur.gIds.includes(gp.id)) { lineState = 'financeur'; note = `« ${financeur} » n'est pas noté dans le bailleur de la ligne OPE (${gristNames.join(', ') || 'vide'}).`; }
          }
          return { financeur, ligne: text(src.Ligne_budgetaire), att: num(src.Montant_attribue), years: ATT_YEARS.reduce((acc, year) => Object.assign(acc, { [year]: num(src[`Attribue_${year}`]) }), {}), statuts: text(src.Statuts), state: lineState, note,
            // Le financement de cette ligne dans UB Invest (15/12/2026) : son identifiant, lu tel que le dernier envoi le donne (0 = pas de lien ; js/core/ub-link.js).
            fundId: global.CoreUbLink ? global.CoreUbLink.idOf(src.ID_financement) : 0 };
        });
        // Le bailleur en trop d'un autre financeur que le filtre n'est pas montré non plus (Idex noté sur une OPE vue sous InnovationS).
        const extraFinanceurs = state === 'ok' && bailleur ? gristNames.filter(name => !exportNames.includes(name) && finKeeps(name)) : [];
        const extraBailleurIds = state === 'ok' && bailleur ? bailleur.gIds.filter(id => !bailleur.eIds.includes(id) && finKeeps(gristNames[bailleur.gIds.indexOf(id)] || '')) : []; // les bailleurs de Grist que l'export ne cite pas pour cette OPE (de quoi les retirer)
        // Le côté Dashboard de ce financement : la ligne OPE de Grist qui porte ce N° OPE (montant, bailleur noté, projet qui la porte), même quand elle n'est pas reliée à ce projet.
        const ligne = ids.length ? ctx.ligneById.get(ids[0]) : null;
        const grist = ligne ? { ligneId: Number(ligne.id), att: num(ligne.Montant_attribue), bailleurs: bailleurNamesOf(ligne), holders: labelsOfHolders(ids), holderRefs: refsOfHolders(ids), linked: state === 'ok' } : null;
        node.opes.push({ key: ope.key, code: text(ope.ope), state, detail, att: lines.reduce((sum, item) => sum + item.att, 0), mixed, lines, extraFinanceurs, extraBailleurIds, bailleurIds: bailleur ? bailleur.gIds.slice() : [], shared: !!ope.shared, grist, conflict: line && line.conflict ? { id: line.conflict.id, resolved: !!line.conflict.resolved, move: !!line.conflict.move } : null });
      });
      // Les N° OPE de la famille de Grist que l'export ne cite pour aucun dossier de cette famille : en trop (complété plus bas, une fois tous les dossiers lus).
      if (root) {
        if (!rootsMapped.has(root)) rootsMapped.set(root, { keys: new Set(), nodes: [], family });
        const group = rootsMapped.get(root);
        entry.opes.forEach(ope => { if (ope.key) group.keys.add(ope.key); });
        group.nodes.push(node);
      }
      nodes.push(node);
    });
    rootsMapped.forEach((group, root) => {
      const seen = new Set();
      const extra = [];
      Array.from(group.family).forEach(id => codesOf(id).forEach(item => {
        if (group.keys.has(item.key) || seen.has(item.key)) return;
        seen.add(item.key);
        if (finMode !== 'both' && !finClassesOf(bailleurNamesOf(ctx.ligneById.get(item.ligneId))).has(finMode)) return; // l'OPE d'un autre financeur (bailleur noté sur la ligne) : ni affichée ni comptée
        extra.push({ code: item.code, att: item.att, project: labelOf(byId.get(id)), projectId: id, ligneId: item.ligneId, bailleurs: bailleurNamesOf(ctx.ligneById.get(item.ligneId)), review: reviewOf(id, item.ligneId), blocked: blockedColumn(id, item.ligneId) });
      }));
      if (extra.length) group.nodes[0].extraOpes = extra; // portés par le premier dossier de la famille (les autres ne les répètent pas)
    });

    // Un même nom d'export aligné par ses projets sur PLUSIEURS programmes de Grist : le programme où vont le plus de dossiers est celui de l'export ; les projets des autres sont « Autre programme »
    // (« Mettre dans … »). Un dossier de ce nom que rien n'aligne (projet absent, à confirmer) prend l'alignement du groupe : « Inconnu » ne reste que pour un programme aligné avec rien.
    const alignedBy = new Map();
    nodes.forEach(node => { const gap = node.programmeGap; if (gap && gap.alignedBy === 'projet') { const k = IH.normalize(node.programme); if (!alignedBy.has(k)) alignedBy.set(k, []); alignedBy.get(k).push(node); } });
    alignedBy.forEach((list, k) => {
      const tally = new Map();
      list.forEach(node => tally.set(node.programmeGap.programmeId, (tally.get(node.programmeGap.programmeId) || 0) + 1));
      const winner = Array.from(tally).sort((a, b) => (b[1] - a[1]) || (a[0] - b[0]))[0][0], win = list.find(node => node.programmeGap.programmeId === winner).programmeGap;
      list.forEach(node => { node.programmeNamed = win.g; if (node.programmeGap.programmeId !== winner) node.programmeGap = { kind: 'different', e: win.g, g: node.programmeGap.g, suggestion: '' }; });
      nodes.forEach(node => {
        const gap = node.programmeGap;
        if (gap && gap.kind === 'inconnu' && IH.normalize(node.programme) === k && (!gap.suggestion || gap.suggestion === win.g)) {
          // Le programme du groupe est celui de l'export ; un dossier retrouvé dans un AUTRE programme de Grist (sans rapport de nom) n'est pas « écrit autrement » : son projet est à mettre dans le bon programme.
          node.programmeNamed = win.g;
          node.programmeGap = gap.g && gap.g !== win.g ? { kind: 'different', e: win.g, g: gap.g, suggestion: '' } : { kind: 'ecriture', e: node.programme, g: win.g, programmeId: win.programmeId, planned: false, keep: true, alignedBy: 'groupe' };
        }
      });
    });

    // Montants attribués de chaque côté : tout ce que Grist porte pour la famille du projet, tout ce que l'export attribue au dossier.
    nodes.forEach(node => {
      node.ubAtt = node.opes.reduce((sum, ope) => sum + ope.att, 0);
      node.gristAtt = node.project ? 0 : null; // complété plus bas, une fois la part de ce projet connue pour chaque OPE
    });

    // Acronyme et montants (Antoine, 07/12/2026 : « rien ne correspond, le nom n'est pas le même, le budget n'est pas le même, et ça apparaît vert » ; 15:19 : « quand je dis nom, par abus de langage, on parle de
    // l'acronyme ») : un dossier retrouvé par son N° OPE n'est « conforme » que si l'ACRONYME du projet de Grist est le nom de l'export (casse, accents et espaces près ; à défaut d'acronyme, le titre, comme à l'écran)
    // ET si le montant attribué de chacune de ses OPE est celui d'UB Invest. Sinon c'est un écart (jamais un ✓). Une OPE absente, à relier, d'un autre projet ou en trop a déjà son propre écart : seuls les N° OPE reliés
    // au projet (`ok`) sont comparés, le montant n'est donc jamais dit deux fois.
    // Le montant d'une ligne OPE de Grist est celui que l'import écrit (ImportHistoriqueLogic.aggregateOpe) : la SOMME de toutes les lignes d'export qui portent ce N° OPE, tous financeurs ET tous dossiers confondus.
    // Un dossier d'export ne voit que sa part : une OPE citée par plusieurs dossiers (« partagée ») a donc, chez chacun, moins que le total de Grist, sans que rien soit faux (Antoine, 07/12/2026 : « 25 200 d'un
    // côté, 14 000 de l'autre, avec une coche verte »). On compare donc le total de Grist au total d'UB Invest (ce dossier + les autres), et on dit toujours de quoi il se compose.
    const partsByKey = new Map();
    nodes.forEach(node => node.opes.forEach(ope => { if (ope.key) { if (!partsByKey.has(ope.key)) partsByKey.set(ope.key, []); partsByKey.get(ope.key).push({ owner: node, name: node.name, att: ope.att }); } }));
    nodes.forEach(node => node.opes.forEach(ope => {
      const parts = (ope.key && partsByKey.get(ope.key)) || [];
      ope.others = parts.filter(part => part.owner !== node).map(part => ({ name: part.name, att: part.att }));
      ope.total = ope.att + ope.others.reduce((sum, part) => sum + part.att, 0);
    }));
    // La PART du projet (Antoine, 08/12/2026, remplace la règle du 07/12 « la ligne OPE porte le total » : « ce n'est pas le total par OPE qu'il faut, mais le total DU PROJET EN QUESTION quand l'OPE est
    // partagée ») : une OPE portée par plusieurs projets de Grist, ou citée par plusieurs dossiers de l'export, se compare PART contre PART. Côté UB Invest, la part du dossier = la somme de SES lignes pour cette
    // OPE (`ope.att`) ; côté Grist, la part du projet = le montant attribué à CE projet dans ses colonnes budget (`c{année}_{masse}[_rang]` de Projets, par rang d'OPE). Le total de l'OPE (72 382…) n'est
    // plus jamais comparé ni affiché sur une ligne de projet ou d'OPE : il reste en gris dans la fenêtre « Partagée ×N ». Une OPE non partagée garde sa règle (montant de la ligne OPE = total d'UB Invest).
    // Une case de rang qui porte PLUSIEURS lignes OPE ne se découpe pas (son montant couvre toutes les lignes) : on revient alors à la règle du total pour cette OPE seulement (`part` = null).
    // La part saisie d'un projet de Grist sur une ligne OPE : la somme des cases de rang qui portent cette ligne seule ; null quand une case porte plusieurs lignes (non découpable).
    const holdsLigne = (projectId, ligneId) => (ctx.slotsByProject.get(projectId) || []).some(slot => slot.ids.includes(ligneId));
    // La lecture est celle de la modale de la ligne OPE (CoreOpes.typedShare, une seule règle) : le total saisi sur les rangs qui portent la ligne.
    const typedShareOf = (projectId, ligneId) => {
      const share = global.CoreOpes.typedShare(ctx.projectById.get(projectId), ligneId);
      return share.divisible ? share.total : null;
    };
    // « Prendre UB Invest : X € » : ce que le bouton écrirait dans la fiche du projet qui porte la ligne (colonne « sans masse » du rang de cette OPE, année par année, d'après l'« Attribué AAAA » de l'export).
    // Antoine, 10/12/2026 : « jamais deviner la masse » (OPE-2022-0452 : le bouton visait c2022_M30_Personnel, colonne absente) → UB Invest ne donne aucune masse, la part va dans la colonne « sans masse » de l'année
    // (CoreOpes.noMassColumn), créée au premier usage par le widget ; les trois masses saisies ne sont JAMAIS touchées (la valeur écrite = la part de l'année moins ce qui est déjà saisi en masses).
    // Rend { take } (cellules { column, year, value, before, create }, dites une à une au retour) ou { takeWhy } : seule une case de rang qui porte plusieurs OPE, ou une colonne en formule, empêche d'écrire seul.
    const takePlanOf = (node, ope) => {
      // « Aucune règle de calcul sans validation » (Antoine, 10/12/2026 ; fil expert) : la valeur écrite (part d'UB Invest moins les masses saisies, le reste posé sur l'année du N° OPE) n'est PAS validée. Même interrupteur
      // que l'import (CoreOpes.shareRule.validated) : tant qu'il est faux, le widget n'écrit aucune part dans la fiche du projet et le dit, la raison à côté du bouton.
      if (!(global.CoreOpes.shareRule && global.CoreOpes.shareRule.validated)) return { takeWhy: 'la règle qui répartit le montant d\'UB Invest dans la fiche du projet n\'est pas validée : le widget ne l\'écrit pas' };
      const ligneId = ope.grist.ligneId, member = node.family.find(item => holdsLigne(item.id, ligneId));
      if (!member) return { takeWhy: 'aucun projet de ce dossier ne porte la ligne OPE' };
      const slot = (ctx.slotsByProject.get(Number(member.id)) || []).find(item => item.ids.includes(ligneId));
      if (!slot || slot.ids.length > 1) return { takeWhy: 'la case de ce rang porte plusieurs OPE : le montant ne se découpe pas' };
      const raw = ctx.projectById.get(Number(member.id)) || {};
      const years = ATT_YEARS.reduce((acc, year) => Object.assign(acc, { [year]: ope.lines.reduce((sum, line) => sum + num(line.years[year]), 0) }), {});
      // UB Invest ne répartit pas toujours tout par année : le reste se pose sur l'année de l'OPE (celle de son numéro, « OPE-2022-… » → 2022), le total de la fiche est celui d'UB Invest, le message le dit.
      // Une seule règle, celle de l'import (CoreOpes.spreadShare puis planNoMass : colonne « sans masse » c{année}_M00_Sans_masse[_rang], valeur = la part de l'année moins les masses saisies, jamais touchées).
      const spread = global.CoreOpes.spreadShare({ total: ope.att, years, code: ope.code }, { tolerance: AMOUNT_TOLERANCE });
      if (spread.error) return { takeWhy: spread.error };
      const plan = global.CoreOpes.planNoMass(raw, slot.rank, spread.wanted, { has: col => ctx.hasColumn('Projets', col), isFormula: col => ctx.isFormula('Projets', col) });
      if (plan.why) return { takeWhy: plan.why };
      if (!plan.cells.length) return { takeWhy: 'les cases de la fiche portent déjà ces montants : l\'écart vient d\'ailleurs' };
      return { take: { projectId: Number(member.id), label: labelOf(byId.get(Number(member.id))), rank: slot.rank, mass: '', cells: plan.cells, typed: plan.typed, total: ope.att, code: ope.code, unsplit: spread.unsplit } };
    };
    nodes.forEach(node => node.opes.forEach(ope => {
      // Les projets d'une même famille (le projet et ses lignes rattachées : prolongation, réattribution) ne sont qu'UN dossier : une OPE portée par la mère et sa fille n'est pas « partagée » pour autant.
      const familyIds = new Set(node.family.map(member => Number(member.id)));
      const holdersOutside = ope.state === 'ok' && ope.grist ? ope.grist.holderRefs.filter(ref => !familyIds.has(Number(ref.id))).length : 0;
      const holderProjects = ope.state === 'ok' && ope.grist ? holdersOutside + (holdersOutside < ope.grist.holderRefs.length ? 1 : 0) : 0;
      ope.sharedN = ope.state === 'ok' && ope.grist ? Math.max(ope.others.length + 1, holderProjects) : 1;
      ope.part = null; ope.holderShares = [];
      if (ope.sharedN < 2 || !ope.grist) return;
      // La part de ce dossier côté Grist : celle des projets de sa famille (le projet et ses lignes rattachées) qui portent la ligne.
      const shares = node.family.filter(member => holdsLigne(member.id, ope.grist.ligneId)).map(member => typedShareOf(member.id, ope.grist.ligneId));
      if (shares.length && shares.every(value => value !== null)) ope.part = shares.reduce((sum, value) => sum + value, 0);
      // Chaque projet qui porte la ligne, avec sa part saisie (pour la fenêtre « Partagée ×N »).
      ope.holderShares = ope.grist.holderRefs.map(ref => ({ id: ref.id, label: ref.label, share: typedShareOf(Number(ref.id), ope.grist.ligneId) }));
    }));
    nodes.forEach(node => {
      node.nameGap = null; node.nameCut = null; node.titleGap = null; node.amountGaps = [];
      if (!node.project || node.status !== 'found') return;
      // Titre complet différent (08/12/2026, Antoine : « j'ai posé le correctif d'acronyme, « Écrire » ne fait rien ») : c'est une case orange du tableau d'import qui bloque le dossier ; elle se dit et se règle ICI aussi.
      // Elle n'est orange que si le nom d'UB Invest ne correspond ni à l'acronyme, ni au titre, ni à un nom retenu de Grist (10/12/2026, Antoine : « si les noms correspondent, pas d'alerte sur le nom du tout »).
      if (node.nameCell && node.nameCell.state === 'conf' && node.nameCell.g && node.nameCell.e) node.titleGap = { g: node.nameCell.g, e: node.nameCell.e, shorter: IH.normalize(node.nameCell.e).length < IH.normalize(node.nameCell.g).length };
      const raw = byId.get(Number(node.project.id)) || {}, exportName = IH.normalize(node.name);
      node.gristName = raw.nAcr || raw.nName || '';
      // Un acronyme volontairement différent, GARDÉ (Antoine, 07/12/2026 : « on garde, la ligne prend le nom Grist, sans alerte, et le nom UB Invest associé s'affiche en dessous ») : le nom de l'export est
      // retenu dans Projets.Noms_UB_Invest. Ce n'est plus un écart ; `keptName` dit le nom d'UB Invest à montrer sous celui de Grist.
      const kept = !!exportName && (aliasesOfProject.get(Number(node.project.id)) || []).includes(exportName);
      node.keptName = kept && exportName !== node.gristName ? node.name : '';
      node.linked = !kept && !!exportName && (linksOfProject.get(Number(node.project.id)) || []).includes(exportName);
      // Un acronyme que le WIDGET a lui-même raccourci (Antoine, 08/12/2026 : « le nom a l'air le même, il a été tronqué par le widget lui-même ») : l'import coupait le nom de l'export à 40 caractères (et
      // avant « - »). Ce n'est pas un écart de nom : la ligne le dit en gris (« Acronyme coupé ») et propose de rétablir le nom complet.
      const cut = !!exportName && !!node.gristName && exportName !== node.gristName && !kept && IH.isCutAcronyme(node.name, node.gristName);
      node.nameCut = cut ? { g: node.project.label, e: IH.defaultAcronyme(node.name) } : null;
      if (exportName && node.gristName && exportName !== node.gristName && !kept && !cut) node.nameGap = { g: node.project.label, e: node.name, identical: [] };
      // Une information, une seule fois (Antoine, 10/12/2026, NanOVEctors_Lysoso : « Titre complet différent » en double de « Acronyme différent », mêmes boutons, plus une pastille « Titre différent ») : UB Invest ne donne qu'UN nom,
      // comparé à l'acronyme. Dès que la ligne « Acronyme » parle (écart ou nom coupé), la ligne et la pastille « Titre » disparaissent : régler l'acronyme règle aussi la case « Titre complet » de l'import (`titleCovered`).
      node.titleCovered = !!node.titleGap && !!(node.nameGap || node.nameCut);
      if (node.titleCovered) node.titleGap = null;
      node.opes.forEach(ope => {
        ope.amountGap = null;
        if (ope.state !== 'ok' || !ope.key || !ope.grist) return;
        if (ope.mixed) return; // OPE cofinancée vue sous un seul financeur : Grist en porte le TOTAL, on ne le compare pas à la part d'un financeur (jamais un faux écart)
        // OPE partagée dont la part du projet se lit : part contre part. Sinon (OPE seule, ou case de rang non découpable) : le montant de la ligne OPE contre le total d'UB Invest.
        const byPart = ope.part !== null, g = byPart ? ope.part : ope.grist.att, e = byPart ? ope.att : ope.total;
        if (Math.abs(g - e) <= AMOUNT_TOLERANCE) return;
        ope.amountGap = { g, e, part: ope.att, others: ope.others, byPart, shared: ope.sharedN > 1, sharedN: ope.sharedN, total: ope.total, ligneTotal: ope.grist.att, ligneId: ope.grist.ligneId };
        // De quoi régler l'écart d'un clic (Antoine, 08/12/2026 : « je ne sais pas quel est le souci ni comment le corriger » : « Chef de projet Alumni », « Pilotage RH ») : la part du projet se lit dans ses colonnes budget ;
        // « Prendre UB Invest » les écrit au bon rang (jamais quand le chiffre ne se découpe pas : la raison est dite, et « Ouvrir la fiche budget » reste).
        if (byPart) Object.assign(ope.amountGap, takePlanOf(node, ope));
        node.amountGaps.push(Object.assign({ code: ope.code }, ope.amountGap));
      });
    });

    // Ce que Grist porte pour CE dossier : les lignes OPE de sa famille que SON export cite, plus celles en trop qu'il porte (une famille peut avoir plusieurs dossiers d'export : une prolongation créée
    // sous un projet parent ; leurs lignes ne se comptent que chez celui qui les cite). Une OPE partagée compte pour la PART du projet, jamais pour le total de la ligne (72 382…).
    nodes.forEach(node => {
      if (!node.project) return;
      const seen = new Set(), wanted = new Set(node.opes.map(ope => ope.key).filter(Boolean).concat(node.extraOpes.map(item => IH.opeKey(item.code))));
      const partOf = new Map(node.opes.filter(ope => ope.part !== null && ope.key).map(ope => [ope.key, ope.part]));
      node.gristAtt = node.family.reduce((sum, member) => sum + codesOf(member.id).reduce((total, item) => {
        if (seen.has(item.key) || !wanted.has(item.key)) return total;
        seen.add(item.key);
        return total + (partOf.has(item.key) ? partOf.get(item.key) : item.att);
      }, 0), 0);
    });

    // Un même acronyme sur plusieurs projets de Grist (Antoine, 07/12/2026, trois lignes « 2025_SCIENCE DE LEDUCATION ET FORMATION_ » en face de trois dossiers _DIPLOMES, _PORTRAIT, _RENCONTRE) : ce ne sont pas des doublons,
    // ils portent seulement le même acronyme recopié. Chacun est signalé « Acronyme identique, à distinguer » avec, pour correctif, l'acronyme de son propre dossier d'export.
    const byAcronym = new Map();
    nodes.forEach(node => { if (node.project && node.status === 'found' && node.gristName) { const list = byAcronym.get(node.gristName) || new Map(); list.set(Number(node.project.id), node.project.label); byAcronym.set(node.gristName, list); } });
    nodes.forEach(node => {
      if (!node.nameGap) return;
      const group = byAcronym.get(node.gristName);
      if (group && group.size > 1) node.nameGap.identical = Array.from(group.entries()).filter(([id]) => id !== Number(node.project.id)).map(([id, label]) => ({ id, label }));
    });

    // --- Le correctif de chaque écart (04/12/2026, Antoine : « être capable, en cas de défaut, de proposer un correctif ») ---------------------------------------
    // Trois sortes : « auto » = l'import le règle tout seul à « Écrire » une fois le dossier rapproché (rien à décider) ; « choice » = un choix à faire dans l'import (la review
    // le propose déjà) ; Plus de « manual » (08/12/2026) : un correctif hors de l'import a un bouton qui ouvre la fiche, la ligne OPE ou l'import. Chaque correctif nomme le geste de l'import, pour que l'outil de review le retrouve.
    // Un correctif de choix peut se poser au brouillon de l'import (Antoine, 04/12/2026 : « proposer un correctif, posé au brouillon ») : `acts` = les boutons, chacun une `change` que `applyAct` rejoue
    // sur les choix de l'import (aucune écriture dans Grist, annulable avec Ctrl+Z dans l'import) ; `done` = ce que le brouillon dit déjà (le correctif est alors posé, il reste à « Écrire »).
    const fixesOf = node => {
      const fixes = [];
      const LB = global.CoreLabels;
      // `btn` : le bouton d'un correctif réglé par « Écrire » (il ouvre la fenêtre « Écrire » de ce dossier) ; `side` de chaque bouton : 'grist' (Garder Grist : …), 'ub' (Prendre UB Invest : …) ou '' (il ne choisit pas un côté).
      // `cannotWrite` : la raison, dite à l'écran, pour laquelle le widget ne PEUT PAS écrire ce correctif (colonne en formule, chiffre qui ne se découpe pas…). C'est la seule excuse d'un bouton qui ouvre une fiche au lieu
      // d'écrire (Antoine, 10/12/2026 : « la modif ne peut pas être faite par un bouton d'action comme le reste ? ») : sans raison, aucun correctif n'ouvre une fenêtre (test général : suite-libelles-clairs.js).
      const add = (gap, tone, label, how, code, acts, done, btn, cannotWrite) => fixes.push({ gap, tone: done ? 'done' : tone, label, how, code: code || '', acts: done ? [] : (acts || []), done: done || '', btn: btn || '', cannotWrite: done ? '' : (cannotWrite || '') });
      const name = node.project ? labelOf(node.project) : '';
      const decide = (act, label, patch) => (typeof label === 'object' ? { act, label: label.label, full: label.full, side: '', change: { type: 'decision', key: node.key, patch } } : { act, label, side: '', change: { type: 'decision', key: node.key, patch } });
      // Deux projets de Grist peuvent porter le même acronyme : le bouton de chacun dit en plus son programme et sa première OPE, pour qu'on les distingue (« Choisir Grist : A · FARE · OPE-2024-0001 »).
      const candidateLabel = item => {
        const codes = unique(familyOf(item.id).flatMap(id => codesOf(id)).map(entry => entry.code)), programme = programmeOfProject(item.id);
        const more = codes[0] ? `${codes[0]}${codes.length > 1 ? ` +${codes.length - 1}` : ''}` : programme;
        return { label: LB.verbs.pick(more ? `${LB.clip(item.label, 24)} · ${more}` : item.label, 64), full: [item.label, programme, codes.join(', ')].filter(Boolean).join(' · ') };
      };
      // Les gestes qui n'écrivent rien mais OUVRENT ce qu'il faut pour régler (Antoine, 08/12/2026 : « le code dit « à la main », c'est si dur à identifier partout et à corriger ? ») : la fiche du projet, une ligne OPE,
      // le dossier dans l'import, la création d'un projet préremplie. Jamais une consigne sans bouton.
      const programmeIdOf = () => { const found = node.programme && ctx.programmeList.length ? IH.matchLabel(node.programme, ctx.programmeList, p => [p.n]) : null; return found && found.exact ? Number(found.item.id) : 0; };
      const openProject = (projectId, label) => ({ act: 'open-project', local: 'project', projectId: Number(projectId), label: label || 'Ouvrir la fiche du projet' });
      const aliasKeyOf = (kind, to) => (global.ImportCorrespondances ? global.ImportCorrespondances.overrideKey(kind, IH.normalize(to)) : `alias|${kind}|${IH.normalize(to)}`);
      // « Créer dans Grist : X » écrit TOUT DE SUITE le projet (titre complet, acronyme, programme du dossier ; lot annulable dans l'import), SANS la fenêtre de création : ses champs obligatoires (porteur, budget…)
      // ne s'appliquent pas à un projet que l'import ajoute, il se complète ensuite dans sa fiche (Antoine, 10/12/2026 : « dans le cadre des imports, pas besoin de passer par la modale »).
      const createProject = () => ({ act: 'create-project', immediate: true, now: 'project', applyOnly: true, side: '', label: LB.verbs.create(node.name), prefill: { titre: node.name, acronyme: IH.defaultAcronyme(node.name), programmeId: programmeIdOf() } });
      // « C'est le même projet : X » : le dossier d'UB Invest est ce projet de Grist ; la correspondance est retenue TOUT DE SUITE (colonne Noms_UB_Invest de Projets, lot annulable), jamais une fiche à ouvrir pour vérifier.
      // « C'est le même projet » RELIE le dossier au projet (colonne Dossiers_UB_Invest) ; cela n'accepte PAS que les acronymes diffèrent : l'écart d'acronyme reste, « Garder Grist » le retient (Antoine, 10/12/2026).
      const sameProject = project => ({ act: 'link', immediate: true, now: 'link', applyOnly: true, side: 'grist', projectId: Number(project.id), exportName: node.name, label: LB.verbs.same(project.label || project.name), full: project.label });
      const notSame = () => ({ act: 'unlink', immediate: true, now: 'unlink', applyOnly: true, side: '', projectId: Number(node.project.id), exportName: node.name, label: LB.verbs.notSame() });
      // Un dossier SANS N° OPE n'est jamais écrit par « Écrire » (l'import ne le traite pas) : un choix posé au brouillon n'aboutirait nulle part. Ses écarts de programme, de titre complet et d'acronyme
      // s'écrivent donc TOUT DE SUITE dans la fiche du projet (journal et lot annulable dans l'import), comme « Créer dans Grist » : un clic, un message, aucune fenêtre.
      const bareProject = node.bare && !!node.project;
      const fieldAct = (side, label, fields, what, shown) => ({ act: 'set-field', immediate: true, now: 'field', applyOnly: true, side, label, full: shown, write: { projectId: Number(node.project.id), fields, what, shown, label: node.project.label } });
      const openImport = label => ({ act: 'open-import', local: 'import', label: label || 'Ouvrir le dossier dans l\'import' });
      // « Rattacher à un projet de Grist… » : la ligne d'import du dossier s'ouvre sous lui avec sa liste « Quel projet de Grist ? » (même interface que l'onglet Import) ; le choix s'écrit tout de suite pour un dossier sans N° OPE.
      const attach = () => ({ act: 'attach', local: 'attach', side: '', label: LB.verbs.attach() });
      if (node.bare) {
        // Un dossier sans N° OPE : l'import ne le traite pas, donc aucun choix du brouillon ne peut l'écrire. Les boutons agissent sur Grist directement, sans fenêtre : créer le projet, ou retenir que c'est celui qui lui ressemble.
        if (node.status !== 'found') {
          // « Pourquoi le faire en deux étapes ? » (Antoine, 10/12/2026) : UNE ligne par projet de Grist proposé (trois au plus, jamais un seul choisi au hasard) avec SES boutons, et chaque bouton relie le dossier à ce
          // projet ET règle le nom en un seul clic annulable : « Garder Grist : A » (le projet garde son acronyme, plus d'alerte) ou « Prendre UB Invest : X » (le nom d'UB Invest devient son acronyme). Quand l'acronyme
          // est déjà celui du dossier : un seul bouton, « C'est le même projet : A » (il n'y a rien à régler). Un acronyme porté par plusieurs projets de Grist n'est jamais « gardé » (il faut les distinguer).
          const candidates = node.candidates.length > 1 ? node.candidates.slice(0, 3) : (node.project ? [node.project] : []);
          const metaOf = item => { const codes = unique(familyOf(item.id).flatMap(id => codesOf(id)).map(entry => entry.code)); return [programmeOfProject(item.id), codes.slice(0, 2).join(', ') + (codes.length > 2 ? ` +${codes.length - 2}` : '')].filter(Boolean).join(' · '); };
          const settleActs = project => {
            const acronym = (byId.get(Number(project.id)) || {}).acronyme || project.label || project.name || '';
            if (IH.normalize(acronym) === IH.normalize(node.name)) return [sameProject(project)];
            const alike = ctx.projects.filter(item => IH.normalize(item.acronyme) === IH.normalize(acronym)).length > 1;
            const settle = mode => ({ act: mode === 'keep' ? 'link-keep' : 'link-take', immediate: true, now: mode === 'keep' ? 'linkkeep' : 'linktake', applyOnly: true, side: mode === 'keep' ? 'grist' : 'ub', projectId: Number(project.id), exportName: node.name,
              label: mode === 'keep' ? LB.keepGrist(acronym) : LB.takeUb(node.name), full: mode === 'keep' ? acronym : node.name });
            return alike ? [settle('take')] : [settle('keep'), settle('take')];
          };
          add('projet', 'choice', node.status === 'missing' ? 'Créer le projet dans Grist' : (node.candidates.length > 1 ? `Quel projet est « ${name} » ? Ou le créer` : `Rapprocher de « ${name} », ou créer le projet`), 'UB Invest liste ce projet sans financement (aucun N° OPE) et l\'import ne traite que les lignes avec N° OPE : les boutons écrivent dans Grist tout de suite (lot annulable dans l\'import), sans fenêtre.', '',
            [attach(), createProject()]);
          candidates.forEach(project => {
            add('candidat', 'choice', 'Même projet ?', 'Relie le dossier d\'UB Invest à ce projet de Grist et règle son acronyme en un seul clic, annulable dans l\'import.', '', settleActs(project));
            fixes[fixes.length - 1].who = { id: Number(project.id), label: project.label || project.name, meta: metaOf(project) };
          });
        }
      }
      else if (node.status === 'missing') {
        // Un dossier sans projet de Grist que l'import ne rapproche de rien est créé tout seul à « Écrire » (l'import l'appelle « nouveau ») ; seule une création choisie à la main se dit « posée ».
        if (node.planned === 'default') add('projet', 'auto', 'Créer le projet dans Grist', 'Rien à décider : « Écrire » dans l\'import le crée, ou « Rattacher » l\'attache à un projet de Grist.', '', [attach()], '', LB.verbs.create(node.name));
        else add('projet', 'choice', 'Créer le projet dans Grist', 'Dans l\'import : « Nouveau projet », puis « Écrire ».', '', [attach(), decide('create', LB.verbs.create(node.name), { mode: 'new' })], node.planned === 'chosen' ? 'Projet à créer dans Grist' : '');
      }
      else if (node.status === 'probable' && node.claimedBy) add('projet', 'choice', `« ${name} » est déjà pris par « ${node.claimedBy} » : le garder, en choisir un autre ou créer`, 'Dans l\'import : « Autre projet… » ou « Nouveau projet ». Rien n\'est repris en silence : un projet de Grist retrouvé par un dossier ne va à un autre qu\'après confirmation.', '',
        [decide('create', LB.verbs.create(node.name), { mode: 'new' })].concat(node.candidates.slice(0, 3).map(item => decide(Number(item.id) === Number(node.project.id) ? 'confirm' : 'pick', candidateLabel(item), { mode: 'project', projectId: Number(item.id), confirmed: true }))));
      else if (node.status === 'probable') add('projet', 'choice', `Confirmer le rapprochement avec « ${name} »`, 'Dans l\'import : confirmer le projet proposé, ou en choisir un autre.', '', [decide('confirm', LB.verbs.same(name), { mode: 'project', projectId: Number(node.project.id), confirmed: true })]);
      else if (node.status === 'ambiguous') add('projet', 'choice', `Choisir le bon projet parmi ${node.candidates.length} candidats`, 'Dans l\'import : « Autre projet… », puis le projet de Grist.', '', node.candidates.slice(0, 4).map(item => decide('pick', candidateLabel(item), { mode: 'project', projectId: Number(item.id), confirmed: true })));

      else if (node.status === 'blocked') add('projet', 'choice', 'Corriger la ligne illisible d\'UB Invest', 'Le nom ou le N° OPE de la ligne est illisible : le dossier s\'ouvre dans l\'import, qui permet de corriger la case ou d\'ignorer la ligne.', '', [openImport('Corriger dans l\'import')], '', '',
        'La ligne d\'UB Invest est illisible : seule une correction de la case peut la réparer (l\'import l\'ignore en attendant)');
      const gap = node.programmeGap;
      // Renommer un programme de Grist comme l'export : le bouton l'applique TOUT DE SUITE (journal et lot annulable comme « Écrire », sans les autres projets ; Antoine, 07/12/2026 : « pourquoi ce n'est
      // pas appliqué directement ? »). Déjà posé au brouillon (cellule Programme de l'import) : le bouton ne fait que l'appliquer.
      // Deux boutons quand le nom de l'export n'est pas déjà un nom de Grist à la casse près (`keepable`) : « Renommer en « export » » (tout de suite) ou « Garder « nom de Grist » » (la correspondance
      // « export = Grist » est retenue dans la colonne Noms_UB_Invest de Programmes, tout de suite aussi : les prochains imports ne reposent plus la question). « À la main » seulement sans aucun bouton possible.
      const aliasKey = to => aliasKeyOf('prog', to);
      const renameFix = (from, to, programmeId, planned, how, keepable) => {
        const can = ctx.canRename !== false && !!programmeId;
        const act = { act: 'rename', immediate: true, now: 'rename', applyOnly: !!planned, side: planned ? '' : 'ub', label: planned ? LB.verbs.apply(to) : LB.takeUb(to), change: { type: 'rename', cell: node.progCell, programmeId: Number(programmeId), to } };
        const keep = keepable && !planned && programmeId ? { act: 'keep', immediate: true, now: 'keep', side: 'grist', programmeId: Number(programmeId), exportName: to, label: LB.keepGrist(from), change: { type: 'edit', id: aliasKey(to), value: String(programmeId) } } : null;
        const acts = (can ? [act] : []).concat(keep ? [keep] : []);
        const shown = acts.length ? acts : [node.project ? openProject(node.project.id, 'Changer le programme du projet') : openImport()];
        add('programme', 'choice', planned ? `Renommage prévu : « ${from} » deviendra « ${to} »` : `Programme : « ${from} » dans Grist, « ${to} » dans UB Invest`,
          can ? how : 'La colonne Programme de la table Programmes est une formule : le widget ne peut pas la renommer.' + (keep ? ' Garder le nom de Grist retient la correspondance.' : ' La fiche du projet permet de le ranger dans un programme existant.'), '', shown, '', '',
          acts.length ? '' : (ctx.canRename === false ? 'la colonne Programme de la table Programmes est une formule : le widget ne peut pas la renommer' : 'ce programme n\'est pas retrouvé dans Grist : le widget ne peut pas le renommer'));
      };
      if (gap && gap.kind === 'inconnu') {
        // Un proche existe : le même bouton que pour une écriture différente (« Renommer en « export » »), appliqué tout de suite. La cellule Programme du projet, déjà corrigée dans l'import, est dite telle quelle.
        if (gap.suggestion && node.progEdited && node.progValue) add('programme', 'choice', `Programme du projet : « ${node.progValue} »`, 'La cellule Programme du projet est déjà corrigée dans l\'import : « Écrire » l\'applique.', '', [], `Programme du projet posé à « ${node.progValue} », à écrire`);
        else if (gap.suggestion) renameFix(gap.suggestion, gap.e, gap.suggestionId, false, 'Le programme de Grist prend le nom d\'UB Invest, tout de suite (lot annulable dans l\'import), ou son nom est gardé et la correspondance retenue. Autre choix : la cellule Programme du projet, dans l\'import.', true);
        else if (ctx.canRename !== false) add('programme', 'choice', `Ajouter « ${gap.e} » à la table Programmes`, 'Aucun programme de Grist n\'y ressemble : le bouton crée la ligne tout de suite (lot annulable dans l\'import).', '',
          [{ act: 'create-programme', immediate: true, now: 'create', applyOnly: true, side: '', exportName: gap.e, label: LB.verbs.create(gap.e), change: { type: 'create-programme', name: gap.e } }]);
        else add('programme', 'choice', `Ajouter « ${gap.e} » à la table Programmes`, 'La colonne Programme de la table Programmes est une formule : le widget ne peut pas y écrire. La fiche du projet permet de le ranger dans un programme existant.', '', [node.project ? openProject(node.project.id, 'Changer le programme du projet') : openImport()], '', '',
          'la colonne Programme de la table Programmes est une formule : le widget ne peut pas y écrire');
      } else if (gap && gap.kind === 'ecriture') {
        renameFix(gap.g, gap.e, gap.programmeId, gap.planned, gap.keep
          ? 'Les deux noms désignent le même programme (le projet y est rattaché). « Renommer » l\'applique tout de suite dans Grist (lot annulable dans l\'import) ; « Garder » retient « export = Grist » pour les prochains imports.'
          : 'Même programme, seule l\'écriture diffère (majuscules, accents…). « Renommer » l\'applique tout de suite dans Grist (lot annulable dans l\'import) ; ne rien faire est possible : rien n\'est faux dans les données.', !!gap.keep);
      } else if (gap && bareProject && programmeIdOf() && ctx.hasColumn('Projets', 'Programme') && !ctx.isFormula('Projets', 'Programme')) add('programme', 'choice', `Mettre le projet dans « ${gap.e} »`, 'Le bouton écrit le programme dans la fiche du projet tout de suite (lot annulable dans l\'import) : l\'import ne traite pas un dossier sans N° OPE.', '',
        [fieldAct('ub', LB.takeUb(gap.e), { Programme: programmeIdOf() }, 'Programme', gap.e)]);
      else if (gap) add('programme', 'choice', `Mettre le projet dans « ${gap.e} »`, 'Dans l\'import : cellule Programme du projet (orange tant qu\'elle diffère), « Écrire ».', '', [{ act: 'programme', side: 'ub', label: LB.takeUb(gap.e), change: { type: 'export-value', cell: node.progCell } }], node.progEdited ? `Programme « ${gap.e} » à écrire` : '');
      // Acronyme ou montant différent : le correctif est un choix dans l'import (la case « Acronyme » ou « Attribué » du dossier, orange tant que les deux valeurs diffèrent) ; rien n'est écrit sans « Écrire ».
      if (node.nameGap) {
        const alike = node.nameGap.identical.length, take = IH.normalize(node.acrValue) === IH.normalize(node.name);
        add('nom', 'choice', alike ? `Distinguer : prendre « ${node.nameGap.e} » d'UB Invest comme acronyme` : `Acronyme : « ${node.project.label} » dans Grist, « ${node.nameGap.e} » dans UB Invest`,
          `Dans l'import : la case « Acronyme » de ce dossier, puis « Écrire ». Tant que l'acronyme de Grist n'est pas le nom d'UB Invest, le dossier n'est jamais « conforme ».${alike ? ` Le même acronyme sert à ${alike} autre${alike > 1 ? 's' : ''} projet${alike > 1 ? 's' : ''} de Grist : ce ne sont pas des doublons, il faut les distinguer.` : ''}`,
          '', [bareProject ? fieldAct('ub', LB.takeUb(node.nameGap.e), { Acronyme: node.name }, 'Acronyme', node.nameGap.e) : { act: 'acronyme', side: 'ub', label: LB.takeUb(node.nameGap.e), full: node.nameGap.e, change: { type: 'edit', id: `${node.key}|acr`, value: node.name } }]
            // Deux gestes : prendre le nom de l'export comme acronyme, ou GARDER celui de Grist (la correspondance est retenue, plus d'alerte ; seulement quand l'acronyme est propre à ce projet).
            .concat(!alike && !take ? [{ act: 'keep', immediate: true, now: 'keep', side: 'grist', kind: 'proj', projectId: Number(node.project.id), exportName: node.name, label: LB.keepGrist(node.project.label), full: node.project.label, change: { type: 'edit', id: aliasKeyOf('proj', node.name), value: String(node.project.id) } }] : [])
            // Le lien a été posé par « C'est le même projet » : un clic de trop se défait ici (Antoine, zéro impasse).
            .concat(node.bare && node.linked ? [notSame()] : []),
          node.acrEdited && take ? `Acronyme « ${node.nameGap.e} » à écrire` : '');
      }
      // Titre complet différent : deux gestes, prendre le titre d'UB Invest (écrit dans Projets au « Écrire ») ou garder celui de Grist (la case redevient identique). Ce n'est pas compté dans `gaps` : l'état « À régler » du dossier le porte déjà.
      // JAMAIS « Prendre UB Invest » quand le nom d'UB Invest est plus COURT que le titre de Grist (Antoine, 10/12/2026 : UB Invest ne donne qu'un nom, souvent court ; il ne remplace pas un titre complet) : seul « Garder Grist »
      // est proposé, et la ligne « Acronyme » règle le reste (prendre ce nom comme acronyme, ou le retenir) ; quand elle est là, la ligne du titre se tait (une information, une seule fois).
      if (node.titleGap) add('titre', 'choice', `Titre complet : « ${node.titleGap.g} » dans Grist, « ${node.titleGap.e} » dans UB Invest`, 'Dans l\'import : la case « Titre complet » de ce dossier (orange tant que le nom d\'UB Invest ne correspond ni à l\'acronyme ni au titre) ; le dossier n\'est pas écrit tant qu\'elle reste orange.', '',
        (node.titleGap.shorter ? [] : [bareProject ? fieldAct('ub', LB.takeUb(node.titleGap.e), { Projet: node.titleGap.e }, 'Titre complet', node.titleGap.e) : { act: 'titre', side: 'ub', label: LB.takeUb(node.titleGap.e), full: node.titleGap.e, change: { type: 'edit', id: `${node.key}|name`, value: node.titleGap.e } }]).concat([
          { act: 'titre', side: 'grist', label: LB.keepGrist(node.titleGap.g), full: node.titleGap.g, change: { type: 'edit', id: `${node.key}|name`, value: node.titleGap.g } }]));
      // Acronyme coupé par l'import : un seul geste, rétablir le nom complet (au brouillon de l'import, puis la fenêtre « Écrire »). Ce n'est pas un écart : `gaps` et les filtres ne le comptent pas.
      if (node.nameCut) add('coupe', 'choice', `Acronyme coupé : « ${node.nameCut.g} » dans Grist, « ${node.nameCut.e} » dans UB Invest`, 'L\'acronyme de Grist est le début du nom d\'UB Invest : l\'import l\'avait coupé à 40 caractères. La case « Acronyme » du dossier reprend le nom complet, puis « Écrire ».', '',
        [bareProject ? fieldAct('ub', LB.takeUb('nom complet'), { Acronyme: node.nameCut.e }, 'Acronyme', node.nameCut.e) : { act: 'acronyme', side: 'ub', label: LB.takeUb('nom complet'), full: node.nameCut.e, change: { type: 'edit', id: `${node.key}|acr`, value: node.nameCut.e } }], node.acrEdited && IH.normalize(node.acrValue) === IH.normalize(node.nameCut.e) ? `Acronyme « ${node.nameCut.e} » à écrire` : '');
      // Un écart de montant : ce qu'on y voit, puis des boutons qui AGISSENT (jamais un « Choix à faire » sans bouton). « Prendre UB Invest : X € » écrit la part dans la fiche du projet, tout de suite (lot annulable) ;
      // « Ouvrir la fiche budget » ouvre la fiche à l'onglet des montants ; une ligne OPE non partagée se corrige à « Écrire » (la fenêtre s'ouvre) ou dans sa ligne OPE.
      node.amountGaps.forEach(item => {
        const acts = [], toUb = `${fmtEur(item.e)} sur ${item.code}`;
        let cannot = '', waits = false;
        const openLigne = () => (item.ligneId ? { act: 'open-ope', local: 'ope', ligneId: Number(item.ligneId), label: `Ouvrir la ligne ${item.code}` } : (node.project ? openProject(node.project.id, 'Ouvrir la fiche du projet') : openImport()));
        if (item.take) acts.push({ act: 'take-amount', immediate: true, now: 'amount', applyOnly: true, side: 'ub', take: item.take, label: `Prendre UB Invest : ${fmtEur(item.e)}`, change: { type: 'amount', projectId: item.take.projectId } });
        else if (item.byPart) {
          // La part de ce projet ne se découpe pas en cases (plusieurs masses, plusieurs OPE dans la case…) : le widget ne peut pas choisir à la place de la personne ; la fiche budget est le seul geste, et la raison est dite.
          cannot = `« Prendre UB Invest » n'est pas possible : ${item.takeWhy || 'la part de ce projet ne se lit que dans sa fiche budget'}`;
          if (node.project) acts.push({ act: 'open-budget', local: 'budget', projectId: Number(node.project.id), label: 'Ouvrir la fiche budget' });
        } else if (item.ligneId) {
          // Une ligne OPE non partagée : l'import écrit le montant de l'export, « Écrire » le fait (la fenêtre s'ouvre pour relire). Un dossier encore « À régler » ne s'écrit pas : le bouton dit ce qui reste et le règle
          // (« Régler ce dossier », voir autoButton) ; jamais une ligne OPE à ouvrir pour saisir le chiffre à la main.
          const writes = node.imp && node.imp.writes && node.imp.writes.some(word => /montant/i.test(word));
          if (node.imp && node.imp.status !== 'todo' && node.imp.status !== 'later' && node.imp.status !== 'skip' && node.imp.status !== 'bare' && writes) acts.push({ act: 'write', local: 'write', side: 'ub', label: LB.takeUb(toUb), full: toUb });
          else if (node.imp && ['todo', 'later', 'skip'].includes(node.imp.status) && ctx.withAmounts) waits = true;
          else { cannot = node.imp && node.imp.noOp ? `l'import n'écrit pas ce montant : ${node.imp.noOp}` : 'l\'import n\'écrit pas le montant de cette ligne OPE (colonne absente ou dossier non traité par l\'import)'; acts.push(openLigne()); }
        } else { cannot = `la ligne OPE ${item.code} est introuvable dans Grist`; acts.push(openLigne()); }
        const how = item.byPart ? `La part de ce projet se lit dans sa fiche (cases du rang de l'OPE) ; UB Invest en attribue ${fmtEur(item.e)}.${item.takeWhy ? ` « Prendre UB Invest » n'est pas proposé : ${item.takeWhy}.` : ` « Prendre UB Invest » écrit ces cases tout de suite (lot annulable dans l'import).${item.take && item.take.unsplit ? ` UB Invest ne répartit pas ${fmtEur(item.take.unsplit.amount)} par année : ils se posent sur ${item.take.unsplit.year} (l'année de l'OPE), à répartir ensuite dans la fiche.` : ''}`}`
          : `Le montant de la ligne OPE de Grist (${fmtEur(item.g)}) diffère du total d'UB Invest (${fmtEur(item.e)}).${item.shared ? ' OPE partagée : Grist porte le total de la ligne (tous les dossiers), UB Invest donne une part par dossier.' : ''}`;
        add('montant', waits ? 'auto' : 'choice', `Montant de ${item.code} : ${fmtEur(item.g)} dans Grist, ${fmtEur(item.e)} dans UB Invest`, how, item.code, acts, '', waits ? LB.takeUb(toUb) : '', cannot);
      });
      const matched = node.status === 'found';
      node.opes.forEach(ope => {
        const wait = matched ? '' : ' (une fois le projet rapproché)';
        if (ope.state === 'absente') add('ope', 'auto', `Créer la ligne OPE ${ope.code}`, `« Écrire » dans l'import la crée${wait}.`, ope.code, [], '', LB.verbs.create(ope.code));
        else if (ope.state === 'a-relier') add('ope', 'auto', `Relier ${ope.code} au projet`, `« Écrire » dans l'import la rattache${wait} (rattachements du projet).`, ope.code, [], '', `Relier ${ope.code} à ce projet`);
        else if (ope.state === 'autre' && !ope.conflict) add('ope', 'auto', `Rattacher ${ope.code} aussi à ce projet`, `OPE partagée : « Écrire » dans l'import la rattache${wait} sans la retirer de ${ope.grist && ope.grist.holders.length ? ope.grist.holders.join(', ') : 'l\'autre projet'}.`, ope.code, [], '', `Rattacher ${ope.code} aussi à ce projet`);
        else if (ope.state === 'autre') {
          const owner = ope.grist && ope.grist.holders.length ? ope.grist.holders.join(', ') : 'l\'autre projet';
          const acts = ope.conflict ? [{ act: 'move', side: '', label: `Déplacer ${ope.code} ici`, change: { type: 'edit', id: ope.conflict.id, value: 'move' } }, { act: 'keep', side: '', label: `Laisser ${ope.code} dans les deux projets`, change: { type: 'edit', id: ope.conflict.id, value: 'keep' } }] : [];
          add('ope', 'choice', `Déplacer ${ope.code} ici, ou la laisser chez ${owner}`, 'Dans l\'import : « Déplacer ici » (retire l\'OPE de l\'autre projet) ou la garder aux deux.', ope.code, acts, ope.conflict && ope.conflict.resolved ? (ope.conflict.move ? `${ope.code} sera déplacée ici` : `${ope.code} gardée aux deux projets`) : '');
        }
        ope.lines.filter(line => line.state === 'financeur').forEach(line => add('financeur', 'auto', `Noter ${line.financeur} comme bailleur de ${ope.code}`, `« Écrire » dans l'import l'ajoute au bailleur de la ligne OPE${wait}.`, ope.code, [], '', `Noter ${line.financeur} sur ${ope.code}`));
        if (ope.extraFinanceurs.length) {
          // Retirer le bailleur en trop : un bouton, tout de suite (lot annulable dans l'import) ; « à la main » seulement si la colonne Bailleur n'est pas une liste de références (le widget n'y écrirait pas).
          const can = ctx.withBailleur && ope.grist && ope.grist.ligneId && ope.extraBailleurIds.length;
          const names = ope.extraFinanceurs.join(', ');
          add('financeur', 'choice', `Retirer ${names} du bailleur de ${ope.code} si c'est une erreur`,
            can ? 'Le bouton retire ce bailleur de la ligne OPE tout de suite (lot annulable dans l\'import). Rien à faire si le bailleur est bon.' : 'La colonne Bailleur de la ligne OPE n\'est pas une liste de références : le widget n\'y écrit pas : le bouton ouvre la ligne OPE.', ope.code,
            can ? [{ act: 'remove-bailleur', immediate: true, now: 'bailleur', applyOnly: true, side: 'ub', ligneId: ope.grist.ligneId, removeIds: ope.extraBailleurIds.slice(), label: LB.takeUb(`retirer ${names}`), change: { type: 'remove-bailleur', ligneId: ope.grist.ligneId, ids: ope.extraBailleurIds.slice() } }] : [ope.grist && ope.grist.ligneId ? { act: 'open-ope', local: 'ope', ligneId: Number(ope.grist.ligneId), label: `Ouvrir la ligne ${ope.code}` } : openImport()],
            '', '', can ? '' : 'la colonne Bailleur de la ligne OPE n\'est pas une liste de références : le widget ne peut pas y écrire');
        }
      });
      node.extraOpes.forEach(item => {
        const key = global.ImportSensInverse && global.ImportSensInverse.dropKey ? global.ImportSensInverse.dropKey(item.projectId, item.ligneId) : `gv|${item.projectId}|${item.ligneId}`;
        // Deux boutons, que la review de l'import propose déjà l'OPE ou non (07/12/2026, Antoine : « pourquoi à la main et pas un bouton ici ? ») : le choix se pose au brouillon, « Écrire » retire l'OPE de
        // ce projet (valeur d'avant gardée, annulable avec le lot ; la ligne OPE n'est pas supprimée). Seule une colonne en formule empêche le retrait : seul cas « à la main ».
        // Un dossier d'export SANS N° OPE n'a aucune ligne dans le tableau d'import : un choix posé au brouillon n'y serait jamais écrit (10/12/2026, Antoine : « j'ai cliqué sur retirer une OPE et j'ai ce message »).
        // Son « Retirer » écrit donc TOUT DE SUITE le retrait dans Projets (lot annulable dans l'import) ; un ancien choix « retirer » resté au brouillon n'est plus « posé » : le bouton redonne le geste.
        const removeAct = node.bare
          ? { act: 'remove-ope', immediate: true, now: 'ope', applyOnly: true, side: 'ub', projectId: Number(item.projectId), ligneId: Number(item.ligneId), code: item.code, label: LB.takeUb(`retirer ${item.code} de ce projet`), change: { type: 'remove-ope', projectId: Number(item.projectId), ligneId: Number(item.ligneId) } }
          : { act: 'remove', side: 'ub', label: LB.takeUb(`retirer ${item.code} de ce projet`), change: { type: 'edit', id: key, value: 'remove' } };
        const acts = item.blocked ? [] : [removeAct, { act: 'keep', side: 'grist', label: LB.keepGrist(`${item.code} reste dans ce projet`), change: { type: 'edit', id: key, value: 'keep' } }];
        const decided = item.review && item.review.decision && !(node.bare && item.review.decision === 'remove') ? item.review.decision : '';
        const done = decided ? (decided === 'remove' ? `${item.code} sera retirée de ce projet` : `${item.code} confirmée dans ce projet`) : '';
        add('extra', 'choice', `Retirer ${item.code} de ce projet, ou confirmer qu'elle est bien ici`,
          item.blocked ? `La colonne ${item.blocked} de Projets est une formule : le retrait ne peut pas s'écrire ; le bouton ouvre la fiche du projet.` : 'Le choix se pose au brouillon de l\'import : « Écrire » retire l\'OPE de ce projet (annulable avec le lot) ; la ligne OPE n\'est pas supprimée.',
          item.code, item.blocked ? [openProject(item.projectId, 'Ouvrir la fiche du projet')] : acts, done, '', item.blocked ? `la colonne ${item.blocked} de Projets est une formule : le retrait ne peut pas s'écrire` : '');
        fixes[fixes.length - 1].editId = key; // le choix du brouillon que « Annuler ce choix » retire (un dossier sans N° OPE n'a pas d'autre geste après « elle est bien ici »)
      });
      return fixes;
    };

    const pendingOfProject = new Map(table.extras && table.extras.projects ? table.extras.projects.map(item => [item.id, item.pending || 0]) : []);
    // --- Les écarts de chaque dossier ---------------------------------------------------------------------------------------------------
    nodes.forEach(node => {
      const flags = node.flags;
      if (node.status === 'missing') flags.add('missing');
      if (node.status === 'probable' || node.status === 'ambiguous' || node.status === 'blocked') flags.add('confirm');
      if (node.programmeGap) flags.add('programme');
      if (node.nameGap || node.amountGaps.length) flags.add('valeurs');
      node.imp.gristPending = node.family.reduce((sum, member) => sum + (pendingOfProject.get(member.id) || 0), 0); // lignes de Grist « à vérifier » (section « Dans Grist » de l'import) pour ce projet et ses lignes rattachées
      if (node.imp.status === 'todo' || node.imp.gristPending) flags.add('todo');
      node.opes.forEach(ope => {
        if (['absente', 'a-relier', 'autre'].includes(ope.state) || ope.lines.some(line => line.state === 'financeur')) flags.add('finMissing');
        if (ope.extraFinanceurs.length) flags.add('finExtra');
      });
      if (node.extraOpes.length) flags.add('finExtra');
      node.gaps = (node.status === 'found' ? 0 : 1) + (node.programmeGap ? 1 : 0) + (node.nameGap ? 1 : 0) + node.amountGaps.length
        + node.opes.filter(ope => ['absente', 'a-relier', 'autre'].includes(ope.state)).length + node.opes.reduce((sum, ope) => sum + ope.lines.filter(line => line.state === 'financeur').length, 0)
        + node.extraOpes.length + node.opes.reduce((sum, ope) => sum + ope.extraFinanceurs.length, 0);
      node.fixes = fixesOf(node);
    });

    // Un dossier dont il ne reste aucune OPE du financeur choisi n'est ni listé ni compté (un dossier sans N° OPE se range chez InnovationS) ; les programmes de Grist « absents de l'export » restent calculés sur TOUT l'export.
    const allNodes = nodes.slice();
    if (finMode !== 'both') {
      for (let index = nodes.length - 1; index >= 0; index--) {
        const node = nodes[index];
        if (node.hadOpes ? !node.opes.length : finMode !== 'inn') nodes.splice(index, 1);
      }
    }

    // --- À part : ce que Grist porte sans dossier d'export -------------------------------------------------------------------------------
    const extraProjects = [];
    ctx.projects.forEach(project => {
      if (project.parentId && byId.has(project.parentId)) return; // les lignes rattachées suivent leur mère
      if (rootsMapped.has(project.id)) return;
      const codes = unique(familyOf(project.id).flatMap(id => codesOf(id)).map(item => item.code));
      if (!codes.length) return; // un projet sans ligne OPE n'est pas un projet d'UB Invest
      const lines = codes.map(code => ({ code, ligneId: (familyOf(project.id).flatMap(id => codesOf(id)).find(item => item.code === code) || {}).ligneId }));
      // Une OPE partagée (portée par plusieurs projets de Grist) : la ligne n'affiche jamais le total de l'OPE (Antoine, 08/12/2026), mais la part saisie de CE projet ; « — » quand la part n'est pas découpable.
      const members = familyOf(project.id);
      const sharedLines = [];
      let att = 0, undetermined = false;
      Array.from(new Map(members.flatMap(id => codesOf(id)).map(item => [item.ligneId, item])).values()).forEach(item => {
        const holders = (ctx.projectsByLigne.get(item.ligneId) || []).filter(id => !members.includes(id)).concat(members.some(id => holdsLigne(id, item.ligneId)) ? [project.id] : []); // la famille compte pour un seul projet
        if (holders.length < 2) { att += item.att; return; }
        const shares = members.filter(id => holdsLigne(id, item.ligneId)).map(id => typedShareOf(id, item.ligneId));
        sharedLines.push({ code: item.code, ligneId: item.ligneId, n: holders.length });
        if (shares.length && shares.every(value => value !== null)) att += shares.reduce((sum, value) => sum + value, 0); else undetermined = true;
      });
      if (undetermined) att = null;
      const family = new Set(familyOf(project.id)), review = table.extras && table.extras.projects ? table.extras.projects.filter(item => family.has(item.id)) : [];
      if (finMode !== 'both' && !finClassesOf(lines.flatMap(line => bailleurNamesOf(ctx.ligneById.get(line.ligneId)))).has(finMode)) return; // l'autre financeur
      extraProjects.push({ id: project.id, label: project.label, name: project.name, type: project.typeTag || '', programme: programmeOfProject(project.id), codes, lines, att, sharedLines, gristPending: review.reduce((sum, item) => sum + (item.pending || 0), 0) });
    });
    extraProjects.sort((a, b) => a.programme.localeCompare(b.programme, 'fr') || a.label.localeCompare(b.label, 'fr'));
    const exportProgrammeIds = new Set();
    allNodes.forEach(node => { if (node.programme && ctx.programmeList.length) { const found = IH.matchLabel(node.programme, ctx.programmeList, p => [p.n]); if (found.exact) exportProgrammeIds.add(found.item.id); } });
    const countByProgramme = new Map();
    ctx.projects.forEach(project => { const raw = ctx.projectById.get(project.id); const pid = raw ? refIdOf(raw.Programme) : 0; if (pid) countByProgramme.set(pid, (countByProgramme.get(pid) || 0) + 1); });
    const extraProgrammes = ctx.programmeList.filter(p => !exportProgrammeIds.has(p.id) && countByProgramme.get(p.id)).map(p => ({ id: p.id, label: p.label, projects: countByProgramme.get(p.id) }));

    // --- L'arbre Programme > Projet ------------------------------------------------------------------------------------------------------
    const byProgramme = new Map();
    nodes.forEach(node => { const name = node.programme || ''; if (!byProgramme.has(name)) byProgramme.set(name, []); byProgramme.get(name).push(node); });
    const programmes = Array.from(byProgramme, ([name, list]) => {
      list.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
      const gap = list.find(node => node.programmeGap && node.programmeGap.kind === 'inconnu');
      const spelling = list.find(node => node.programmeGap && node.programmeGap.kind === 'ecriture');
      // Un seul renommage règle tout le programme : le correctif du premier dossier concerné se montre sur la ligne du programme.
      let programmeFix = null;
      list.some(node => {
        if (!node.programmeGap || !['inconnu', 'ecriture'].includes(node.programmeGap.kind)) return false;
        const index = node.fixes.findIndex(fix => fix.gap === 'programme');
        const fix = index < 0 ? null : node.fixes[index];
        if (fix && (fix.acts.length || fix.done)) { programmeFix = { key: node.key, index, tone: fix.tone, label: fix.label, how: fix.how, acts: fix.acts, done: fix.done }; return true; }
        return false;
      });
      return {
        name, projects: list, known: !gap, suggestion: gap ? gap.programmeGap.suggestion : '',
        // Le « ≠ » de la ligne du programme n'existe que s'il y a un écart à dire : un nom inconnu de Grist, ou au moins un dossier avec son écart de programme.
        mismatch: !!gap || list.some(node => node.programmeGap),
        spelling: spelling ? { e: spelling.programmeGap.e, g: spelling.programmeGap.g, planned: !!spelling.programmeGap.planned } : null, programmeFix,
        gristProgrammes: unique(list.map(node => node.programmeNamed || '').filter(Boolean)),
        counts: { projects: list.length, missing: list.filter(node => node.status === 'missing').length, confirm: list.filter(node => node.flags.has('confirm')).length, todo: list.filter(node => node.flags.has('todo')).length, gaps: list.reduce((sum, node) => sum + node.gaps, 0) }
      };
    }).sort((a, b) => (a.name ? 0 : 1) - (b.name ? 0 : 1) || a.name.localeCompare(b.name, 'fr'));

    // --- Compteurs ------------------------------------------------------------------------------------------------------------------------
    const allOpes = nodes.flatMap(node => node.opes.filter(ope => ope.key).map(ope => ({ node, ope })));
    const finLines = allOpes.flatMap(item => item.ope.lines.map(line => ({ node: item.node, ope: item.ope, line })));
    const counts = {
      programmes: { ub: programmes.filter(item => item.name).length, unknown: programmes.filter(item => item.name && !item.known).length, spelling: programmes.filter(item => item.spelling).length, extra: extraProgrammes.length },
      projects: {
        ub: nodes.length, found: nodes.filter(node => node.status === 'found').length, probable: nodes.filter(node => node.status === 'probable').length,
        ambiguous: nodes.filter(node => node.status === 'ambiguous' || node.status === 'blocked').length, missing: nodes.filter(node => node.status === 'missing').length,
        programmeGap: nodes.filter(node => node.programmeGap).length, extra: extraProjects.length
      },
      financements: {
        ub: finLines.length,
        ok: finLines.filter(item => item.line.state === 'ok').length,
        missing: finLines.filter(item => ['absente', 'a-relier', 'autre', 'financeur'].includes(item.line.state)).length,
        inMissingProjects: finLines.filter(item => item.line.state === 'projet-absent').length,
        extraOpes: nodes.reduce((sum, node) => sum + node.extraOpes.length, 0),
        extraFinanceurs: allOpes.reduce((sum, item) => sum + item.ope.extraFinanceurs.length, 0),
        withoutNumber: nodes.filter(node => node.opes.some(ope => !ope.key)).length
      },
      imp: { todo: nodes.filter(node => node.imp.status === 'todo').length, later: nodes.filter(node => node.imp.status === 'later').length, ready: nodes.filter(node => node.imp.status === 'ready').length, same: nodes.filter(node => node.imp.status === 'same').length, skip: nodes.filter(node => node.imp.status === 'skip').length, gristPending: table.extras ? table.extras.pendingLines || 0 : 0 },
      fixes: { auto: 0, choice: 0, done: 0 },
      byFilter: {}
    };
    nodes.forEach(node => node.fixes.forEach(fix => { if (fix.gap !== 'coupe') counts.fixes[fix.tone] += 1; })); // un nom coupé n'est pas un écart : son geste « Rétablir » n'entre pas dans le décompte des correctifs
    FILTERS.forEach(def => { counts.byFilter[def.key] = nodes.filter(node => node.flags.has(def.key)).length; });
    // --- Jamais un dossier absorbé en silence (Antoine, 08/12/2026 : « dans UB Invest j'ai 4 projets, la vue n'en montre que 3, sans message ») ---------------------------------------------------
    // Tout dossier de l'export (toute ligne reçue qui porte un projet) est affiché, ou figure dans `excluded` avec SA raison : filtre Financeur, envoi mis de côté (essai, refusé, annulé, incomplet), projet
    // retiré de la file de l'import. `counts.projects.exportTotal` = affichés + non affichés : le même nombre que dans UB Invest.
    out.excluded = excludedDossiers(input, nodes, allNodes, IH, row => finKeeps(text(row.Financeur)));
    counts.projects.excluded = out.excluded.length; counts.projects.exportTotal = nodes.length + out.excluded.length;
    const lots = versions && versions.lines ? versions.lines.map(line => text(line.Lot)).filter(Boolean).sort() : [];
    out.ready = true; out.lot = lots.length ? lots[lots.length - 1] : '';
    out.programmes = programmes; out.extraProjects = extraProjects; out.extraProgrammes = extraProgrammes; out.counts = counts;
    out.cutNames = cutNamesOf(ctx, allNodes || nodes);
    out.overwritten = overwrittenNamesOf(ctx, allNodes || nodes, input.journal);
    return out;
  }

  // Les acronymes que le widget a lui-même coupés (Antoine, 08/12/2026 : « le nom complet tronqué, c'était ton code qui a cassé des noms entiers ? ») : jusqu'au 08/12 l'import écrivait, pour un projet qu'il CRÉAIT,
  // la partie du nom d'export avant « - » COUPÉE à 40 caractères dans Projets.Acronyme (jamais le titre complet `Projets.Projet`, resté entier). Tout projet de Grist (retrouvé ou non dans l'export) dont l'acronyme est
  // le début de 40 caractères de la tête de son titre est listé avec le nom complet à rétablir : celui de l'export quand le dossier est retrouvé, sinon celui du titre de Grist.
  // Rend [{ id, label, from, to, source: 'export' | 'titre' }] ; vide quand rien n'a été coupé.
  function cutNamesOf(ctx, nodes) {
    const IH = global.ImportHistoriqueLogic, out = [], seen = new Set();
    const fromExport = new Map();
    (nodes || []).forEach(node => { if (node.nameCut && node.project) fromExport.set(Number(node.project.id), node.nameCut.e); });
    (ctx.projects || []).forEach(project => {
      if (!project.acronyme || !project.name || !IH.isCutAcronyme(project.name, project.acronyme)) return;
      const id = Number(project.id), fromExp = fromExport.has(id);
      seen.add(id);
      out.push({ id, label: project.label, from: project.acronyme, to: fromExp ? fromExport.get(id) : IH.defaultAcronyme(project.name), source: fromExp ? 'export' : 'titre' });
    });
    fromExport.forEach((to, id) => { // un dossier retrouvé dont le titre de Grist n'est pas celui de l'export : l'acronyme coupé se voit quand même
      if (seen.has(id)) return;
      const project = (ctx.projects || []).find(item => Number(item.id) === id);
      if (project) out.push({ id, label: project.label, from: project.acronyme, to, source: 'export' });
    });
    return out.filter(item => item.to && item.to !== item.from).sort((a, b) => String(a.label).localeCompare(String(b.label), 'fr'));
  }

  // Les acronymes ÉCRASÉS (Antoine, 10/12/2026, SPARK : « Advancing Ebselen » sur trois projets de Grist, « NanOVEctors_Lysoso » sur deux) : une écriture passée a mis le nom d'UN dossier d'UB Invest dans l'acronyme
  // d'UN AUTRE projet. Le journal de l'import a gardé l'acronyme d'avant (`Avant`) : il est rendu ici pour être remis en un clic annulable. On ne propose JAMAIS à partir d'un doute, seulement quand le journal le prouve :
  //   - la dernière écriture NON annulée du journal sur l'acronyme de ce projet a mis exactement l'acronyme d'aujourd'hui (rien ne l'a changé depuis) ;
  //   - ce nom n'est celui d'aucun dossier relié à ce projet (un nom pris volontairement à UB Invest n'est jamais écrasé) ;
  //   - ce nom est celui d'un dossier relié à UN AUTRE projet, ou porté par un autre projet de Grist (c'est ce qui prouve le croisement : un renommage normal d'UB Invest ne l'est pas) ;
  //   - la dernière écriture n'est pas elle-même un rétablissement (l'inverse exact d'une écriture plus ancienne : sinon le bandeau proposerait de défaire sa propre réparation).
  // Rend [{ id, label, from, to, lot, at }] : `from` = l'acronyme d'aujourd'hui, `to` = celui d'avant ; vide quand le journal ne dit rien.
  function overwrittenNamesOf(ctx, nodes, journal) {
    const IH = global.ImportHistoriqueLogic;
    if (!IH || !ctx || !Array.isArray(journal) || !journal.length) return [];
    const parse = raw => { try { const value = JSON.parse(raw || 'null'); return value && typeof value === 'object' ? value : null; } catch (err) { return null; } };
    const history = new Map();
    journal.filter(row => row && row.Table_modifiee === 'Projets' && row.Operation === 'modif' && !row.Annule).sort((a, b) => Number(a.id) - Number(b.id)).forEach(row => {
      const before = parse(row.Avant), after = parse(row.Apres);
      if (!before || !after || typeof before.Acronyme !== 'string' || typeof after.Acronyme !== 'string' || before.Acronyme === after.Acronyme) return;
      const id = Number(row.Ligne);
      if (!history.has(id)) history.set(id, []);
      history.get(id).push({ from: before.Acronyme, to: after.Acronyme, lot: text(row.Lot), at: text(row.Horodatage) });
    });
    if (!history.size) return [];
    const attached = new Map(); // projet de Grist -> ses dossiers d'UB Invest retrouvés
    (nodes || []).forEach(node => {
      if (!node.project || node.status !== 'found') return;
      const id = Number(node.project.id);
      if (!attached.has(id)) attached.set(id, []);
      attached.get(id).push(node);
    });
    const ownersOfName = new Map(); // nom d'un dossier d'UB Invest -> projets de Grist auxquels il est relié
    attached.forEach((list, id) => list.forEach(node => { const key = IH.normalize(node.name); if (!key) return; if (!ownersOfName.has(key)) ownersOfName.set(key, new Set()); ownersOfName.get(key).add(id); }));
    const carriers = new Map(); // acronyme normalisé -> projets de Grist qui le portent
    (ctx.projects || []).forEach(project => { const key = IH.normalize(project.acronyme); if (!key) return; if (!carriers.has(key)) carriers.set(key, new Set()); carriers.get(key).add(Number(project.id)); });
    const out = [];
    (ctx.projects || []).forEach(project => {
      const id = Number(project.id), list = history.get(id);
      if (!list || !list.length || !project.acronyme) return;
      const last = list[list.length - 1], key = IH.normalize(project.acronyme);
      if (last.to !== project.acronyme || !last.from || IH.normalize(last.from) === key) return;
      if (list.slice(0, -1).some(op => op.from === last.to && op.to === last.from)) return; // un rétablissement : l'inverse exact d'une écriture plus ancienne
      if ((attached.get(id) || []).some(node => IH.normalize(node.name) === key || !node.nameGap)) return; // son propre dossier porte ce nom (ou n'a aucun écart de nom) : pas écrasé
      const foreign = Array.from(ownersOfName.get(key) || []).some(other => other !== id) || Array.from(carriers.get(key) || []).some(other => other !== id);
      if (!foreign) return;
      out.push({ id, label: project.label, from: project.acronyme, to: last.from, lot: last.lot, at: last.at });
    });
    return out.sort((a, b) => String(a.label).localeCompare(String(b.label), 'fr') || a.id - b.id);
  }

  // Rejoue un bouton de correctif sur les choix de l'import : `stores` = { decisions, edits (Maps de la page d'import), table }. Rien n'est écrit dans Grist ; faux quand le choix n'a pas pu se poser.
  function applyAct(act, stores) {
    const change = act && act.change, IH = global.ImportHistoriqueLogic;
    if (!change || !stores || !IH) return false;
    const { decisions, edits, table } = stores;
    if (change.type === 'decision') { decisions.set(change.key, Object.assign({}, decisions.get(change.key) || { mode: 'auto' }, change.patch)); return true; }
    if (change.type === 'edit') { edits.set(change.id, change.value); return true; }
    if (change.type === 'export-value') {
      const cell = table && table.cellIndex ? table.cellIndex.get(change.cell) : null;
      if (!cell || cell.e == null || cell.e === '') return false;
      IH.applyChoice(table, edits, change.cell, cell.e);
      return true;
    }
    if (change.type === 'rename') return !!(table && IH.renameProgramme(table, edits, change.cell, change.programmeId, change.to));
    return false;
  }

  // Tableau filtré : les filtres choisis (union : un dossier est gardé s'il porte au moins l'un des écarts choisis) et la recherche (programme, projet, N° OPE, financeur, projet de Grist).
  function filterTree(model, filters, search) {
    if (!model || !model.ready) return [];
    const picked = filters instanceof Set ? filters : new Set(filters || []);
    const needle = IHNormalize(search);
    const keep = node => {
      if (picked.size && !Array.from(picked).some(key => node.flags.has(key))) return false;
      if (!needle) return true;
      const hay = [node.name, node.programme, node.project && node.project.label, node.project && node.project.name].concat(node.opes.map(ope => ope.code)).concat(node.opes.flatMap(ope => ope.lines.map(line => line.financeur))).join(' ');
      return IHNormalize(hay).includes(needle);
    };
    return model.programmes.map(group => Object.assign({}, group, { projects: group.projects.filter(keep) })).filter(group => group.projects.length);
  }
  function IHNormalize(value) {
    const IH = global.ImportHistoriqueLogic;
    return IH && IH.normalize ? IH.normalize(value) : text(value).toLowerCase();
  }

  // Le vocabulaire d'un écart de programme, dit UNE fois pour les trois endroits (ligne du programme, ligne du projet, bande du détail ; Antoine, 07/12/2026 : « il faut bien uniformiser les éléments,
  // sinon le contrôle devient compliqué ») : la même pastille (orange), la même phrase, le même bouton. Deux échelles : le nom du programme (écriture différente / inconnu) et le programme du projet (autre programme).
  const GAP_PILL = { ecriture: 'Écriture différente', inconnu: 'Programme inconnu', different: 'Autre programme' };
  function programmeGapView(node) {
    const gap = node && node.programmeGap;
    if (!gap) return null;
    const inIt = node.project && node.project.programme === gap.g ? ' Projet bien rattaché.' : '';
    if (gap.kind === 'ecriture') return { pill: GAP_PILL.ecriture, scale: 'Nom du programme', why: `« ${gap.g} » dans Grist, « ${gap.e} » dans UB Invest.${inIt}`, title: `« ${gap.g} » dans Grist, « ${gap.e} » dans UB Invest : c'est le même programme, écrit autrement. Le Dashboard et l'import les rapprochent déjà ; rien n'est faux dans les données.` };
    if (gap.kind === 'inconnu') { const why = `« ${gap.e} » absent de Programmes de Grist${gap.suggestion ? ` (proche : « ${gap.suggestion} »)` : ''}.`; return { pill: GAP_PILL.inconnu, scale: 'Nom du programme', why, title: why }; }
    return { pill: GAP_PILL.different, scale: 'Programme du projet', why: `« ${gap.g} » dans Grist, « ${gap.e} » dans UB Invest.`, title: `« ${gap.g} » dans Grist, « ${gap.e} » dans UB Invest : le projet n'est pas dans le programme d'UB Invest.` };
  }

  global.StructureCompareLogic = { compute, filterTree, applyAct, programmeGapView, overwrittenNamesOf, FILTERS, STATUS, FIN_STATE, AMOUNT_TOLERANCE };
})(window);
