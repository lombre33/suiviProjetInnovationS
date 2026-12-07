/**
 * Non-regression suite : l'import retient les correspondances de noms (programme, structure, instance) — 04/12/2026.
 *
 * Antoine : « est-ce que l'outil d'import peut retenir les choix de mapping ? Par exemple au dernier import j'avais défini que SPARK se mappe sur le programme SPARK-Bordeaux, et là un nouveau
 * projet était sur UB Invest et ça m'a redemandé. Quand c'est juste des enjeux de mapping, l'outil peut retenir ? »
 *
 * Une correspondance est une propriété de l'élément de Grist (colonne `Noms_UB_Invest` de Programmes, Structures ou Instances, noms séparés par « ; ») :
 *  - déjà dans la colonne : le nom d'export est reconnu, aucune question ;
 *  - une correction de TOUTES les cellules qui portent ce nom d'export vers le même élément de Grist : retenue à « Écrire » (une mise à jour de la colonne, valeur d'avant gardée, annulable avec le lot) ;
 *  - une cellule laissée de côté, ou une correction qui contredit une correspondance déjà retenue : une exception, rien n'est retenu ni changé ;
 *  - au moins deux projets reliés sans doute à des projets de Grist qui ont tous le même programme : déduite (rien d'écrit) ;
 *  - changée ou oubliée depuis la fenêtre « Correspondances » (clé `alias|<nature>|<nom>`).
 */
(function () {
  'use strict';

  const L = () => window.ImportHistoriqueLogic;
  const C = () => window.ImportCorrespondances;
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const NOW = Date.UTC(2026, 11, 4);
  const withIds = rows => rows.map((row, i) => Object.assign({ id: i + 1 }, row));
  const exportLine = (extra = {}) => Object.assign({
    Programme: 'SPARK', Projet: 'Projet Un', Financeur: 'InnovationS', N_OPE: 'OPE-1', Ligne_budgetaire: 'CRB / SO', Date_debut: UTC(2025, 1, 1), Date_fin: UTC(2027, 12, 31), Structure: 'LAB1', Montant_attribue: 1000
  }, extra);
  const THREE = [exportLine(), exportLine({ Projet: 'Projet Deux', N_OPE: 'OPE-2' }), exportLine({ Projet: 'Projet Trois', N_OPE: 'OPE-3' })];
  // Un troisième projet au nom éloigné des deux autres (un nom proche le ferait « à confirmer » sur l'un d'eux).
  const ZETA = [exportLine(), exportLine({ Projet: 'Projet Deux', N_OPE: 'OPE-2' }), exportLine({ Projet: 'Dispositif Zeta', N_OPE: 'OPE-3' })];
  const programmes = (alias, extra = []) => [{ id: 1, Programme: 'FARE' }, { id: 2, Programme: 'SPARK-Bordeaux', Noms_UB_Invest: alias == null ? '' : alias }].concat(extra);
  const STRUCTURES = [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire fictif' }];
  const TYPES = [{ id: 1, Instances: 'CTO Innovation' }, { id: 2, Instances: 'CTO FARE' }];

  function build({ journal = THREE, progs = programmes(''), structures = STRUCTURES, types = TYPES, projets = [], lignes = [], seances = [], edits = new Map(), decisions = new Map(), withInstance = false } = {}) {
    const lines = L().latestVersions(withIds(journal)).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
    const ctx = L().buildContext({ projets, lignes, programmes: progs, structures, seances, instanceTypes: types, withInstance });
    const matches = new Map(grouped.entries.map(entry => [entry.key, L().matchEntry(entry, ctx)]));
    const table = L().buildTable({ entries: grouped.entries, matches, decisions, edits, ctx, now: NOW });
    return { ctx, matches, entries: grouped.entries, table };
  }
  const rowOf = (table, name) => table.rows.find(row => row.entry.name === name);
  const progOf = (table, name) => rowOf(table, name).cells.prog;
  const editAll = (entries, value, suffix = '|prog') => new Map(entries.map(entry => [entry.key + suffix, value]));
  const aliasOps = table => table.plan.phase1.filter(op => op.correspondance);

  describe('Import — correspondances retenues : programme', function () {
    it('sans correspondance, « SPARK » est inconnu de Grist pour les trois projets (comme avant)', function () {
      const { table } = build();
      THREE.forEach(line => { const cell = progOf(table, line.Projet); assertEqual(cell.state, 'bad'); assertEqual(cell.err, 'Programme inconnu dans Grist'); });
      assertEqual(aliasOps(table).length, 0); assertEqual(table.plan.neededAliases.length, 0);
    });

    it('« SPARK » déjà retenu dans Grist (colonne Noms_UB_Invest de SPARK-Bordeaux) : aucune question, y compris pour un nouveau projet de l\'export', function () {
      const { table } = build({ progs: programmes('SPARK') });
      THREE.forEach(line => {
        const cell = progOf(table, line.Projet);
        assertEqual(cell.state, 'add', 'le projet est nouveau : la valeur est ajoutée'); assertEqual(cell.v, 'SPARK-Bordeaux'); assertEqual(cell.via, 'SPARK', 'la case dit d\'où vient la valeur');
        assertEqual(rowOf(table, line.Projet).anomalies, 0);
      });
      assertEqual(aliasOps(table).length, 0, 'rien à réécrire : la correspondance y est déjà');
      assertEqual(table.correspondances.list.length, 1); assertEqual(table.correspondances.list[0].source, 'grist'); assertEqual(table.correspondances.list[0].targetLabel, 'SPARK-Bordeaux');
    });

    it('les noms sont reconnus sans tenir compte de la casse, des accents ni des espaces, et plusieurs noms peuvent être retenus (« ; »)', function () {
      const { table } = build({ progs: programmes('Spark Bdx ;  SPÀRK\n spark-b'), journal: [exportLine({ Programme: 'spark' }), exportLine({ Projet: 'Projet Deux', N_OPE: 'OPE-2', Programme: 'Spark Bdx' })] });
      assertEqual(progOf(table, 'Projet Un').v, 'SPARK-Bordeaux'); assertEqual(progOf(table, 'Projet Deux').v, 'SPARK-Bordeaux');
    });

    it('les trois projets « SPARK » corrigés vers SPARK-Bordeaux : la correspondance est retenue à « Écrire » (une mise à jour de Programmes, valeur d\'avant gardée)', function () {
      const probe = build();
      const { table } = build({ edits: editAll(probe.entries, 'SPARK-Bordeaux') });
      const ops = aliasOps(table);
      assertEqual(ops.length, 1); assertEqual(ops[0].table, 'Programmes'); assertEqual(ops[0].kind, 'update'); assertEqual(ops[0].id, 2);
      assertDeepEqual(ops[0].fields, { Noms_UB_Invest: 'SPARK' }); assertDeepEqual(ops[0].before, { Noms_UB_Invest: '' });
      assertEqual(table.plan.counts.correspondances, 1); assertDeepEqual(table.plan.neededAliases, ['Programmes'], 'la colonne est à créer avant d\'écrire');
      assertEqual(table.correspondances.list[0].source, 'choix'); assertTrue(table.correspondances.list[0].pendingWrite);
      assertEqual(table.correspondances.list[0].used, 3, 'trois projets de l\'export portent ce nom');
    });

    it('une correspondance déjà dans la colonne s\'ajoute aux autres : « SPK » retenu avant, « SPARK » ajouté, rien d\'effacé', function () {
      const probe = build({ progs: programmes('SPK'), journal: [exportLine(), exportLine({ Projet: 'Projet Deux', N_OPE: 'OPE-2', Programme: 'SPK' })] });
      const spark = probe.entries.filter(entry => entry.programme === 'SPARK');
      const { table } = build({ progs: programmes('SPK'), journal: [exportLine(), exportLine({ Projet: 'Projet Deux', N_OPE: 'OPE-2', Programme: 'SPK' })], edits: editAll(spark, 'SPARK-Bordeaux') });
      assertDeepEqual(aliasOps(table)[0].fields, { Noms_UB_Invest: 'SPK ; SPARK' }); assertDeepEqual(aliasOps(table)[0].before, { Noms_UB_Invest: 'SPK' });
    });

    it('une seule cellule corrigée (« Appliquer aussi » décoché) est une exception : rien n\'est retenu, les autres restent à corriger', function () {
      const probe = build();
      const { table } = build({ edits: new Map([[probe.entries[0].key + '|prog', 'SPARK-Bordeaux']]) });
      assertEqual(aliasOps(table).length, 0);
      assertEqual(progOf(table, probe.entries[0].name).state, 'add');
      assertEqual(progOf(table, probe.entries[1].name).state, 'bad'); assertEqual(progOf(table, probe.entries[2].name).state, 'bad');
    });

    it('des corrections vers deux programmes différents : rien n\'est retenu', function () {
      const probe = build();
      const { table } = build({ edits: new Map([[probe.entries[0].key + '|prog', 'SPARK-Bordeaux'], [probe.entries[1].key + '|prog', 'FARE'], [probe.entries[2].key + '|prog', 'SPARK-Bordeaux']]) });
      assertEqual(aliasOps(table).length, 0);
    });

    it('« Ne pas renseigner » n\'est pas une correspondance', function () {
      const probe = build();
      const { table } = build({ edits: editAll(probe.entries, null) });
      assertEqual(aliasOps(table).length, 0);
    });

    it('une correction qui contredit une correspondance déjà retenue est une exception : la colonne n\'est pas touchée', function () {
      const probe = build({ progs: programmes('SPARK') });
      const { table } = build({ progs: programmes('SPARK'), edits: new Map([[probe.entries[0].key + '|prog', 'FARE']]) });
      assertEqual(aliasOps(table).length, 0);
      assertEqual(progOf(table, probe.entries[0].name).v, 'FARE', 'la cellule garde le choix de la personne');
      assertEqual(progOf(table, probe.entries[1].name).v, 'SPARK-Bordeaux', 'les autres suivent la correspondance');
    });

    it('relue après « Écrire » (la colonne a le nom, les corrections sont gardées) : plus rien à écrire', function () {
      const probe = build();
      const { table } = build({ progs: programmes('SPARK'), edits: editAll(probe.entries, 'SPARK-Bordeaux') });
      assertEqual(aliasOps(table).length, 0); assertEqual(table.plan.neededAliases.length, 0);
    });

    it('la même correspondance sert aux projets d\'un autre import (nouveau nom de projet, même programme « SPARK »)', function () {
      const { table } = build({ progs: programmes('SPARK'), journal: [exportLine({ Projet: 'Un tout nouveau projet', N_OPE: 'OPE-99' })] });
      const cell = progOf(table, 'Un tout nouveau projet');
      assertEqual(cell.v, 'SPARK-Bordeaux'); assertEqual(cell.state, 'add'); assertEqual(rowOf(table, 'Un tout nouveau projet').anomalies, 0);
    });
  });

  describe('Import — correspondances retenues : déduites de ce que Grist dit déjà', function () {
    // Deux projets de Grist, reliés sans doute à l'export par leur N° OPE, déjà dans SPARK-Bordeaux ; le choix de l'import d'avant n'avait jamais été retenu.
    const grist = (count = 2) => ({
      journal: ZETA,
      projets: [{ id: 11, Acronyme: 'P1', Projet: 'Projet Un', Programme: 2, Ligne_OPE: ['L', 1] }, { id: 12, Acronyme: 'P2', Projet: 'Projet Deux', Programme: 2, Ligne_OPE: ['L', 2] }].slice(0, count),
      lignes: [{ id: 1, N_OPE: 'OPE-1', installe_chez: 1 }, { id: 2, N_OPE: 'OPE-2', installe_chez: 1 }]
    });

    it('deux projets reliés par leur N° OPE à SPARK-Bordeaux : « SPARK » est déduit, y compris pour le nouveau projet, sans rien écrire', function () {
      const { table } = build(grist(2));
      assertEqual(progOf(table, 'Projet Un').state, 'same'); assertEqual(progOf(table, 'Projet Deux').state, 'same');
      const neu = progOf(table, 'Dispositif Zeta');
      assertEqual(neu.state, 'add'); assertEqual(neu.v, 'SPARK-Bordeaux'); assertEqual(neu.via, 'SPARK');
      assertEqual(table.correspondances.list[0].source, 'deduit'); assertEqual(table.correspondances.list[0].from, 2);
      assertEqual(aliasOps(table).length, 0, 'une correspondance déduite n\'écrit rien');
    });

    it('un seul projet relié ne suffit pas (il peut être un cas à part) : « SPARK » reste inconnu', function () {
      const { table } = build(grist(1));
      assertEqual(progOf(table, 'Dispositif Zeta').state, 'bad'); assertEqual(table.correspondances.list.length, 0);
    });

    it('deux projets reliés à deux programmes différents : rien n\'est déduit', function () {
      const g = grist(2); g.projets[1].Programme = 1;
      const { table } = build(g);
      assertEqual(progOf(table, 'Dispositif Zeta').state, 'bad');
    });

    it('un projet « à confirmer » (nom proche, pas de N° OPE en commun) ne compte pas : seuls les rapprochements sûrs déduisent', function () {
      const g = grist(2); g.lignes = [{ id: 1, N_OPE: 'OPE-X', installe_chez: 1 }, { id: 2, N_OPE: 'OPE-Y', installe_chez: 1 }];
      const { table } = build(g);
      assertEqual(progOf(table, 'Dispositif Zeta').state, 'bad');
    });
  });

  describe('Import — correspondances retenues : changer ou oublier', function () {
    it('oublier une correspondance retenue : « SPARK » redevient inconnu, et « Écrire » retire le nom de la colonne (valeur d\'avant gardée)', function () {
      const { table } = build({ progs: programmes('SPARK'), edits: new Map([[C().overrideKey('prog', 'spark'), C().FORGET]]) });
      assertEqual(progOf(table, 'Projet Un').state, 'bad');
      const ops = aliasOps(table);
      assertEqual(ops.length, 1); assertDeepEqual(ops[0].fields, { Noms_UB_Invest: '' }); assertDeepEqual(ops[0].before, { Noms_UB_Invest: 'SPARK' });
      assertEqual(table.correspondances.list.find(m => m.source === 'oublie').raw, 'SPARK');
    });

    it('oublier un nom parmi plusieurs garde les autres', function () {
      const { table } = build({ progs: programmes('SPARK ; SPK'), edits: new Map([[C().overrideKey('prog', 'spark'), C().FORGET]]) });
      assertDeepEqual(aliasOps(table)[0].fields, { Noms_UB_Invest: 'SPK' });
    });

    it('changer la correspondance : « SPARK » passe à FARE, le nom quitte SPARK-Bordeaux et rejoint FARE (deux mises à jour)', function () {
      const { table } = build({ progs: programmes('SPARK'), edits: new Map([[C().overrideKey('prog', 'spark'), '1']]) });
      assertEqual(progOf(table, 'Projet Un').v, 'FARE'); assertEqual(progOf(table, 'Projet Un').via, 'SPARK');
      const ops = aliasOps(table);
      assertEqual(ops.length, 2);
      assertDeepEqual(ops.find(op => op.id === 2).fields, { Noms_UB_Invest: '' }); assertDeepEqual(ops.find(op => op.id === 1).fields, { Noms_UB_Invest: 'SPARK' });
      assertEqual(table.correspondances.list.find(m => m.source === 'modifie').targetLabel, 'FARE');
    });

    it('oublier une correspondance déduite : elle n\'est plus appliquée et rien n\'est écrit', function () {
      const { table } = build({
        journal: ZETA, projets: [{ id: 11, Acronyme: 'P1', Projet: 'Projet Un', Programme: 2, Ligne_OPE: ['L', 1] }, { id: 12, Acronyme: 'P2', Projet: 'Projet Deux', Programme: 2, Ligne_OPE: ['L', 2] }],
        lignes: [{ id: 1, N_OPE: 'OPE-1', installe_chez: 1 }, { id: 2, N_OPE: 'OPE-2', installe_chez: 1 }], edits: new Map([[C().overrideKey('prog', 'spark'), C().FORGET]])
      });
      assertEqual(progOf(table, 'Dispositif Zeta').state, 'bad'); assertEqual(aliasOps(table).length, 0);
    });

    it('écrite par l\'import, la mise à jour est journalisée (Programmes, valeur d\'avant) et l\'annulation du lot la défait', async function () {
      const probe = build();
      const { table } = build({ edits: editAll(probe.entries, 'SPARK-Bordeaux') });
      const actions = [], journal = [];
      let next = 1;
      const result = await L().execute(table.plan, { apply: async chunk => { chunk.forEach(a => actions.push(a)); return chunk.map(() => next++); }, addJournal: async rows => { journal.push(...rows); }, now: () => new Date('2026-12-04T15:00:00Z') });
      assertEqual(result.error, null);
      const update = actions.find(a => a[0] === 'UpdateRecord' && a[1] === 'Programmes');
      assertDeepEqual(update.slice(1), ['Programmes', 2, { Noms_UB_Invest: 'SPARK' }]);
      const row = journal.find(item => item.Table_modifiee === 'Programmes');
      assertEqual(row.Operation, 'modif'); assertEqual(row.Ligne, 2); assertDeepEqual(JSON.parse(row.Apres), { Noms_UB_Invest: 'SPARK' }); assertDeepEqual(JSON.parse(row.Avant), { Noms_UB_Invest: '' });
      const undo = L().planUndo(journal.map((item, i) => Object.assign({ id: i + 1 }, item)), result.lot, { Programmes: [{ id: 2, Programme: 'SPARK-Bordeaux', Noms_UB_Invest: 'SPARK' }], Projets: [], Lignes_OPE: [], Suivi_Instance: [], Instances: [] });
      assertDeepEqual(undo.actions.find(a => a[1] === 'Programmes'), ['UpdateRecord', 'Programmes', 2, { Noms_UB_Invest: '' }]);
    });
  });

  describe('Import — correspondances retenues : structure et instance', function () {
    const structureLines = [exportLine({ Programme: 'FARE', Structure: 'Labo fictif de Bordeaux' }), exportLine({ Programme: 'FARE', Projet: 'Projet Deux', N_OPE: 'OPE-2', Structure: 'Labo fictif de Bordeaux' })];

    it('structure : le nom que l\'export lui donne (colonne de Structures) est reconnu, la case le dit', function () {
      const { table } = build({ journal: structureLines, structures: [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire fictif', Noms_UB_Invest: 'Labo fictif de Bordeaux' }] });
      const cell = rowOf(table, 'Projet Un').lines[0].cell;
      assertEqual(cell.state, 'add'); assertEqual(cell.v, 'LAB1'); assertEqual(cell.via, 'Labo fictif de Bordeaux');
    });

    it('structure : toutes les lignes corrigées vers LAB1 retiennent le nom ; une seule corrigée est une exception', function () {
      const probe = build({ journal: structureLines });
      const all = new Map(); probe.entries.forEach(entry => entry.opes.forEach(ope => all.set(`${entry.key}|s|${ope.key}`, 'LAB1')));
      const learned = build({ journal: structureLines, edits: all }).table;
      const ops = aliasOps(learned);
      assertEqual(ops.length, 1); assertEqual(ops[0].table, 'Structures'); assertDeepEqual(ops[0].fields, { Noms_UB_Invest: 'Labo fictif de Bordeaux' }); assertDeepEqual(learned.plan.neededAliases, ['Structures']);
      const one = new Map([Array.from(all)[0]]);
      assertEqual(aliasOps(build({ journal: structureLines, edits: one }).table).length, 0);
    });

    const instLine = (extra = {}) => exportLine(Object.assign({ Programme: 'FARE', Instance: 'CTO Inst.', Date_instance: '2026-03-05', N_decision: '26-0001' }, extra));
    const seances = [{ id: 1, Instance: 1, Numero: '3', date: UTC(2026, 3, 5), Nom: 'CTO Innovation#3 - 2026-03-05' }];
    it('instance : le nom que l\'export lui donne (colonne de Instances) la désigne sans question', function () {
      const { table } = build({ journal: [instLine()], types: [{ id: 1, Instances: 'CTO Innovation', Noms_UB_Invest: 'CTO Inst.' }, { id: 2, Instances: 'CTO FARE' }], seances, withInstance: true });
      const row = rowOf(table, 'Projet Un');
      assertEqual(row.inst.state, 'found'); assertEqual(row.inst.type.name, 'CTO Innovation');
    });

    it('instance : sans correspondance, l\'instance est à choisir ; le choix (clé inst-type) est retenu à « Écrire » dans la colonne de Instances', function () {
      const plain = build({ journal: [instLine()], seances, withInstance: true });
      assertEqual(rowOf(plain.table, 'Projet Un').inst.state, 'type');
      const { table } = build({ journal: [instLine()], seances, withInstance: true, edits: new Map([[L().INSTANCE_TYPE_PREFIX + L().normalize('CTO Inst.'), '1']]) });
      assertEqual(rowOf(table, 'Projet Un').inst.state, 'found');
      const ops = aliasOps(table);
      assertEqual(ops.length, 1); assertEqual(ops[0].table, 'Instances'); assertEqual(ops[0].id, 1); assertDeepEqual(ops[0].fields, { Noms_UB_Invest: 'CTO Inst.' }); assertDeepEqual(table.plan.neededAliases, ['Instances']);
    });

    it('instance : « créer cette instance » n\'est pas une correspondance', function () {
      const { table } = build({ journal: [instLine()], seances, withInstance: true, edits: new Map([[L().INSTANCE_TYPE_PREFIX + L().normalize('CTO Inst.'), 'new']]) });
      assertEqual(aliasOps(table).length, 0);
    });
  });

  // 07/12/2026 (Antoine : « un acronyme volontairement différent du nom d'UB Invest : on garde ») : le nom que l'export donne à un projet se retient dans Projets.Noms_UB_Invest, par « Garder » dans le contrôle de gestion.
  describe('Import — correspondances retenues : projet (acronyme gardé)', function () {
    const PROJETS = (alias) => [{ id: 11, Acronyme: 'Chargés de projets', Projet: 'Titre de Grist', Programme: 1, Noms_UB_Invest: alias == null ? '' : alias }];
    const GARDER = new Map([['alias|proj|projet un', '11']]);

    it('la clé « alias|proj|<nom> » écrit UNE mise à jour de Projets.Noms_UB_Invest (valeur d\'avant gardée pour annuler) et dit que la colonne est à créer', function () {
      const { table } = build({ projets: PROJETS(''), edits: GARDER });
      const ops = aliasOps(table).filter(op => op.table === 'Projets');
      assertEqual(ops.length, 1);
      assertDeepEqual([ops[0].kind, ops[0].id, ops[0].fields, ops[0].before], ['update', 11, { Noms_UB_Invest: 'Projet Un' }, { Noms_UB_Invest: '' }]);
      assertTrue(table.plan.neededAliases.includes('Projets'), 'la colonne est créée avant d\'écrire');
      const kept = table.correspondances.list.find(item => item.kind === 'proj');
      assertDeepEqual([kept.n, kept.targetLabel, kept.kindLabel, kept.source, kept.pendingWrite], ['projet un', 'Chargés de projets', 'Projet', 'modifie', true]);
    });

    it('un nom déjà retenu dans Grist s\'ajoute aux autres sans rien réécrire ; il est reconnu sur le projet (aliasN) ; l\'oublier (fenêtre « Correspondances ») le retire', function () {
      const kept = build({ projets: PROJETS('Projet Un ; Autre nom') });
      assertDeepEqual(kept.table.ctx.projects[0].aliasN, ['projet un', 'autre nom']);
      assertEqual(aliasOps(kept.table).length, 0, 'déjà dans la colonne : rien à écrire');
      const forgotten = build({ projets: PROJETS('Projet Un ; Autre nom'), edits: new Map([['alias|proj|projet un', C().FORGET]]) });
      assertDeepEqual(forgotten.table.ctx.projects[0].aliasN, ['autre nom'], 'un nom oublié disparaît des listes');
      const op = aliasOps(forgotten.table).find(item => item.table === 'Projets');
      assertDeepEqual(op.fields, { Noms_UB_Invest: 'Autre nom' });
    });

    it('l\'acronyme du projet n\'est jamais une correspondance (il est déjà son nom) ; le TITRE complet peut l\'être : UB Invest nomme les projets par leur titre, l\'acronyme court de Grist est voulu ; un projet inconnu non plus', function () {
      const own = build({ projets: PROJETS(''), edits: new Map([['alias|proj|charges de projets', '11']]) });
      assertEqual(aliasOps(own.table).filter(op => op.table === 'Projets').length, 0, 'l\'acronyme lui-même');
      const title = build({ projets: PROJETS(''), edits: new Map([['alias|proj|titre de grist', '11']]) });
      assertEqual(aliasOps(title.table).filter(op => op.table === 'Projets').length, 1, 'le titre complet de Grist, retenu face à un acronyme court');
      const missing = build({ projets: PROJETS(''), edits: new Map([['alias|proj|projet un', '999']]) });
      assertEqual(aliasOps(missing.table).filter(op => op.table === 'Projets').length, 0);
    });

    it('le nom retenu fait retrouver le projet par son nom d\'export, comme son acronyme', function () {
      const { matches, entries } = build({ projets: PROJETS('Projet Un'), lignes: [] });
      const one = entries.find(entry => entry.name === 'Projet Un'), match = matches.get(one.key);
      assertEqual(match.projectId, 11, 'le projet qui porte ce nom d\'UB Invest : ' + JSON.stringify({ status: match.status, id: match.projectId }));
    });
  });

  describe('Import — correspondances retenues : la page', function () {
    const byId = id => document.getElementById(id);
    const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true }));
    const columnar = rows => {
      const keys = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(k => k !== 'id')));
      const out = { id: rows.map(row => row.id) };
      keys.forEach(k => { out[k] = rows.map(row => (row[k] === undefined ? null : row[k])); });
      return out;
    };
    const P = () => window.ImportHistoriquePage;
    const calls = type => window.__TEST_CALLS__.filter(call => call.type === type);
    // `alias` null : la table Programmes n'a pas encore la colonne (le cas du premier import après cette livraison).
    async function setup({ alias = null } = {}) {
      window.__mockSetTable('Import_Financements', columnar(THREE.map((row, i) => Object.assign({}, row, { id: i + 1 }))));
      window.__mockSetTable('Projets', columnar([]));
      window.__mockSetTable('Lignes_OPE', columnar([{ id: 1, N_OPE: 'OPE-X', installe_chez: 1 }]));
      window.__mockSetTable('Programmes', columnar(alias == null ? [{ id: 1, Programme: 'FARE' }, { id: 2, Programme: 'SPARK-Bordeaux' }] : programmes(alias)));
      window.__mockSetTable('Structures', columnar(STRUCTURES));
      P().resetState();
      await P().open();
    }
    const progCells = () => P().state.table.rows.map(row => row.cells.prog);
    const reopen = async () => { P().state.table = null; await P().open(); };
    const openBox = () => { click(byId('ih-tools-btn')); click(document.querySelector('[data-ih-open-box="correspondances"]')); };

    it('sans correspondance : l\'entrée du menu existe, le volet dit qu\'il n\'y en a pas encore', async function () {
      await setup();
      const item = document.querySelector('[data-ih-open-box="correspondances"]');
      assertTrue(!!item, 'dans ⋯ Outils');
      openBox();
      const box = document.querySelector('[data-ih-box="correspondances"]');
      assertTrue(box.open); assertIncludes(box.textContent, 'Aucune correspondance');
    });

    it('les trois projets « SPARK » corrigés vers SPARK-Bordeaux : « Écrire » crée la colonne Noms UB Invest, y note « SPARK », et le tableau relu n\'a plus rien à écrire', async function () {
      await setup();
      P().state.table.rows.forEach(row => P().state.edits.set(row.cells.prog.id, 'SPARK-Bordeaux'));
      await reopen();
      assertEqual(P().state.table.plan.counts.correspondances, 1);
      click(byId('ih-write-open'));
      assertIncludes(byId('ih-write-modal').textContent, '1 correspondance retenue');
      window.__TEST_CALLS__.length = 0;
      const box = byId('ih-ack'); box.checked = true; fire(box, 'change');
      click(byId('ih-write'));
      await waitFor(() => document.querySelector('.ih-banner'), 'résultat de l\'écriture');
      const added = calls('AddColumn').filter(call => call.table === 'Programmes' && call.colId === 'Noms_UB_Invest');
      assertEqual(added.length, 1, 'la colonne est créée'); assertEqual(added[0].colInfo.type, 'Text');
      assertIncludes(document.querySelector('.ih-banner').textContent, 'Colonne « Noms UB Invest » créée dans Programmes');
      assertIncludes(document.querySelector('.ih-banner').textContent, '1 correspondance retenue');
      const programmesNow = await CoreGrist.getTable('Programmes');
      assertEqual(programmesNow.find(row => row.id === 2).Noms_UB_Invest, 'SPARK'); assertEqual(programmesNow.find(row => row.id === 1).Programme, 'FARE', 'les autres lignes ne sont pas touchées');
      assertEqual(P().state.table.plan.counts.correspondances, 0, 'relue : la correspondance est dans Grist, plus rien à écrire');
      assertTrue(progCells().every(cell => cell.state !== 'bad'));
    });

    it('un nouveau projet « SPARK » d\'un autre import n\'est plus signalé : la valeur est reconnue et la case dit d\'où elle vient', async function () {
      await setup({ alias: 'SPARK' });
      assertTrue(progCells().every(cell => cell.state === 'add' && cell.v === 'SPARK-Bordeaux' && cell.via === 'SPARK'));
      assertEqual(P().state.table.correspondances.list.length, 1);
    });

    it('le volet liste la correspondance retenue ; « Oublier » la fait reposer (Ctrl+Z la rétablit), « Rétablir » aussi', async function () {
      await setup({ alias: 'SPARK' });
      openBox();
      const row = document.querySelector('[data-ih-co-row="prog|spark"]');
      assertTrue(!!row); assertIncludes(row.textContent, 'SPARK'); assertIncludes(row.textContent, 'retenue dans Grist'); assertIncludes(row.textContent, '3 fois dans l\'export');
      click(row.querySelector('[data-ih-co-forget]'));
      assertTrue(progCells().every(cell => cell.state === 'bad'), 'oubliée : la question est reposée');
      assertEqual(P().state.table.plan.counts.correspondances, 1, 'et le nom sera retiré de Grist à « Écrire »');
      assertIncludes(document.querySelector('[data-ih-co-row="prog|spark"]').textContent, 'oubliée');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
      assertTrue(progCells().every(cell => cell.state === 'add'), 'Ctrl+Z la rétablit'); assertEqual(P().state.table.plan.counts.correspondances, 0);
      click(document.querySelector('[data-ih-co-forget]'));
      click(document.querySelector('[data-ih-co-undo]'));
      assertTrue(progCells().every(cell => cell.state === 'add'), '« Rétablir » aussi');
    });

    it('changer l\'élément de Grist depuis la liste du volet : les cases suivent et le nom change de programme à « Écrire »', async function () {
      await setup({ alias: 'SPARK' });
      openBox();
      const select = document.querySelector('[data-ih-co-set="prog|spark"]');
      assertEqual(select.value, '2');
      select.value = '1'; fire(select, 'change');
      assertTrue(progCells().every(cell => cell.v === 'FARE'));
      assertEqual(P().state.table.plan.counts.correspondances, 2, 'une mise à jour pour chaque programme concerné');
    });
  });
})();
