/**
 * Non-regression suite : l'instance et la date de l'instance de l'export UB Invest rattachées au projet — 30/11/2026.
 *
 * Antoine : « le script d'import récupère désormais l'instance avec son nom et la date pour pouvoir remplir la colonne instance rapportée (Instance, Date instance) ; il faut pouvoir
 * identifier si les instances existent et sinon les créer avec validation manuelle en un clic, pas besoin d'une modale. »
 *
 *  - l'export donne le NOM de l'instance et la DATE de sa décision (texte seul, ou une ligne « n° de décision : valeur » par décision) ;
 *  - dans Grist, Projets.Instance_ratachee pointe une séance (Suivi_Instance : instance de Instances + numéro + date) : type d'instance retrouvé par son nom, séance par type + date ;
 *  - séance trouvée : écrite dans le projet quand la case est vide (une autre séance déjà saisie reste, en écart) ;
 *  - séance absente : créée à « Écrire » seulement après UN clic dans le panneau (vaut pour tous les projets de la même séance, annulable) ;
 *  - instance inconnue de Grist : choisir l'instance de Grist ou la créer d'un clic avec sa séance.
 */
(function () {
  'use strict';

  const L = () => window.ImportHistoriqueLogic;
  const P = () => window.ImportHistoriquePage;
  const byId = id => document.getElementById(id);
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true }));
  const columnar = rows => {
    const keys = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(k => k !== 'id')));
    const out = { id: rows.map(row => row.id) };
    keys.forEach(k => { out[k] = rows.map(row => (row[k] === undefined ? null : row[k])); });
    return out;
  };
  const NOW = Date.UTC(2026, 10, 30);
  const STRUCTURES = [{ id: 1, Acronyme: 'DR', Nom_Complet: 'Délégation régionale' }];
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }];
  const TYPES = [{ id: 1, Instances: 'CTO Innovation' }, { id: 2, Instances: 'CTO FARE' }];
  const SEANCES = [{ id: 1, Instance: 1, Numero: '3', date: UTC(2026, 3, 5), Nom: 'CTO Innovation#3 - 2026-03-05' }];
  const exportLine = (extra = {}) => Object.assign({
    id: 1, Lot: '2026-11-30T09:00:00Z', Programme: 'FARE', Projet: 'Projet A', Financeur: 'InnovationS', N_OPE: 'OPE-A', Ligne_budgetaire: 'CRB / SO', Date_debut: UTC(2024, 1, 1),
    Date_fin: UTC(2027, 12, 31), Structure: 'DR', Montant_attribue: 1000, Instance: 'CTO Innovation', Date_instance: '2026-03-05', N_decision: '26-0001'
  }, extra);
  const projet = (extra = {}) => Object.assign({ id: 10, Acronyme: 'PA', Projet: 'Projet A', Programme: 1, Ligne_OPE: ['L', 1], Date_debut_Projet: UTC(2024, 1, 1), Date_de_fin_Projet: UTC(2027, 12, 31), Statut_operationnel_projet: 'En cours' }, extra);
  const ligne = (extra = {}) => Object.assign({ id: 1, N_OPE: 'OPE-A', installe_chez: 1, Type_ligne_OPE: 'Projet', Bailleur: ['L', 'InnovationS'] }, extra);

  function build({ journal, projets = [projet()], lignes = [ligne()], seances = SEANCES, types = TYPES, edits = new Map(), withInstance = true }) {
    const rows = journal.map((row, i) => Object.assign({ id: i + 1 }, row, { id: i + 1 }));
    const lines = L().latestVersions(rows).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
    const ctx = L().buildContext({ projets, lignes, programmes: PROGRAMMES, structures: STRUCTURES, seances, instanceTypes: types, withInstance });
    const matches = new Map(grouped.entries.map(entry => [entry.key, L().matchEntry(entry, ctx)]));
    const table = L().buildTable({ entries: grouped.entries, matches, decisions: new Map(), edits, ctx, now: NOW });
    return { table, ctx, row: table.rows[0], cell: table.rows[0].cells.inst, plan: table.plan };
  }
  const projetOps = plan => plan.phase2.filter(op => op.table === 'Projets');

  describe('Import — instance : lecture de l\'export', function () {
    it('un texte seul est repris tel quel ; plusieurs décisions donnent une ligne « n° : valeur » par décision', function () {
      assertDeepEqual(L().perDecision('CTO Innovation'), { all: 'CTO Innovation', by: new Map() });
      const multi = L().perDecision('23-0001 : CTO Innovation\n25-0042 : CTO FARE');
      assertEqual(multi.all, ''); assertEqual(multi.by.get('23-0001'), 'CTO Innovation'); assertEqual(multi.by.get('25-0042'), 'CTO FARE');
      assertDeepEqual(L().perDecision(null), { all: '', by: new Map() });
    });

    it('la date : AAAA-MM-JJ (le script) ou JJ/MM/AAAA ; une date impossible ou illisible donne rien', function () {
      assertEqual(L().isoOfExport('2026-03-05'), '2026-03-05'); assertEqual(L().isoOfExport('05/03/2026'), '2026-03-05');
      assertEqual(L().isoOfExport('2026-13-45'), ''); assertEqual(L().isoOfExport('bientôt'), ''); assertEqual(L().isoOfExport(''), '');
    });

    it('un projet de plusieurs décisions : l\'instance de la plus ancienne (la décision initiale)', function () {
      const info = L().instanceOfLines([exportLine({ Instance: '23-0001 : CTO Innovation\n25-0042 : CTO FARE', Date_instance: '23-0001 : 2023-06-14\n25-0042 : 2025-03-12', N_decision: '23-0001; 25-0042' })]);
      assertEqual(info.name, 'CTO Innovation'); assertEqual(info.date, '2023-06-14'); assertEqual(info.decision, '23-0001');
    });

    it('l\'export sans instance ni date : rien ; l\'un sans l\'autre : une information partielle, jamais une anomalie', function () {
      assertEqual(L().instanceOfLines([exportLine({ Instance: '', Date_instance: '' })]), null);
      const partial = L().instanceOfLines([exportLine({ Date_instance: '' })]);
      assertEqual(partial.name, 'CTO Innovation'); assertEqual(partial.date, '');
      const { cell, row } = build({ journal: [exportLine({ Date_instance: '' })] });
      assertEqual(row.inst.state, 'partial'); assertEqual(cell.pending, 'partial'); assertEqual(row.anomalies, 0);
    });

    it('les deux champs sont dans le journal d\'import, en texte', function () {
      const cols = new Map(L().SOURCE_COLUMNS.map(col => [col.id, col]));
      assertEqual(cols.get('Instance').type, 'Text'); assertEqual(cols.get('Date_instance').label, 'Date instance'); assertEqual(cols.get('Date_instance').type, 'Text');
    });
  });

  describe('Import — instance : rapprochement avec les séances de Grist', function () {
    const match = (name, date, extra = {}) => L().matchSeance({ name, date }, L().buildContext({ projets: [], lignes: [], programmes: [], structures: [], seances: extra.seances || SEANCES, instanceTypes: extra.types || TYPES, withInstance: true }), extra.edits || new Map());

    it('même instance, même jour : la séance est trouvée', function () {
      const m = match('CTO Innovation', '2026-03-05');
      assertEqual(m.state, 'found'); assertEqual(m.seance.id, 1);
    });

    it('le nom de l\'export contient celui de l\'instance de Grist (ou l\'inverse), mots entiers, accents et casse ignorés', function () {
      assertEqual(match('CTO Innovation du 5 mars', '2026-03-05').state, 'found');
      assertEqual(match('cto  innovation', '2026-03-05').state, 'found');
      assertEqual(match('CTO', '2026-03-05').state, 'type', '« CTO » est contenu dans les deux instances : on ne devine pas');
    });

    it('instance connue, aucune séance ce jour-là : à créer, et créée À « ÉCRIRE » sans validation (01/12/2026, Antoine : « juste créer les instances CTO auto, ne garder que si anomalie »)', function () {
      const m = match('CTO Innovation', '2026-04-09');
      assertEqual(m.state, 'create'); assertTrue(m.validated); assertEqual(m.type.id, 1); assertIncludes(m.key, 'seance-new|1|2026-04-09');
    });

    it('« CTO Institution » (nom d\'UB Invest) est « CTO Innovation » d\'office : aucune question ; un choix de l\'utilisateur passe avant', function () {
      const auto = match('CTO Institution', '2026-03-05');
      assertEqual(auto.state, 'found'); assertEqual(auto.type.name, 'CTO Innovation'); assertEqual(auto.seance.id, 1);
      assertEqual(match('CTO Institution', '2026-04-09').state, 'create', 'séance manquante : créée à l\'écriture');
      const chosen = match('CTO Institution', '2026-03-05', { edits: new Map([[L().INSTANCE_TYPE_PREFIX + L().normalize('CTO Institution'), '2']]) });
      assertEqual(chosen.type.name, 'CTO FARE', 'le choix de la personne l\'emporte sur l\'alias');
    });

    it('une séance du même jour mais d\'une AUTRE instance ne convient pas : la séance est à créer', function () {
      assertEqual(match('CTO FARE', '2026-03-05').state, 'create');
    });

    it('instance inconnue : à choisir ou à créer ; les séances du même jour sont proposées', function () {
      const m = match('Comité de sélection 2023', '2026-03-05');
      assertEqual(m.state, 'type'); assertDeepEqual(m.candidates, []); assertDeepEqual(m.sameDay, ['CTO Innovation#3 - 2026-03-05']);
    });

    it('l\'instance de Grist choisie pour ce nom (inst-type|…) est retenue, instance à créer comprise', function () {
      const nName = L().normalize('Comité de sélection 2023');
      const mapped = match('Comité de sélection 2023', '2026-03-05', { edits: new Map([[L().INSTANCE_TYPE_PREFIX + nName, '1']]) });
      assertEqual(mapped.state, 'found'); assertEqual(mapped.seance.id, 1);
      const fresh = match('Comité de sélection 2023', '2026-03-05', { edits: new Map([[L().INSTANCE_TYPE_PREFIX + nName, 'new']]) });
      assertEqual(fresh.state, 'create'); assertTrue(fresh.newType); assertEqual(fresh.typeName, 'Comité de sélection 2023');
    });

    it('sans fonction (table des séances illisible) ou sans colonne Instance_ratachee dans Projets : rien n\'est proposé', function () {
      assertEqual(build({ journal: [exportLine()], withInstance: false }).row.inst.state, 'none');
      const ctx = L().buildContext({ projets: [], lignes: [], programmes: [], structures: [], seances: SEANCES, instanceTypes: TYPES, withInstance: true, hasColumn: (table, col) => !(table === 'Projets' && col === 'Instance_ratachee') });
      assertFalse(ctx.instance.on);
    });
  });

  describe('Import — instance : plan d\'écriture', function () {
    it('séance trouvée, case vide dans Projets : la séance est écrite (l\'ancienne valeur gardée pour l\'annulation du lot)', function () {
      const { cell, plan, table } = build({ journal: [exportLine()] });
      assertEqual(cell.state, 'fill'); assertEqual(cell.v, 'CTO Innovation#3 - 2026-03-05'); assertEqual(table.rows[0].state, 'mod');
      const op = projetOps(plan)[0];
      assertEqual(op.fields.Instance_ratachee, 1); assertEqual(op.before.Instance_ratachee, 0); assertEqual(plan.counts.instancesRattachees, 1);
    });

    it('déjà la bonne séance : rien à écrire, projet inchangé', function () {
      const { cell, plan, table } = build({ journal: [exportLine()], projets: [projet({ Instance_ratachee: 1 })] });
      assertEqual(cell.state, 'same'); assertEqual(table.rows[0].state, 'same'); assertEqual(projetOps(plan).length, 0);
    });

    it('une AUTRE séance déjà saisie dans Projets : écart orange, jamais écrasée toute seule', function () {
      const seances = SEANCES.concat([{ id: 2, Instance: 2, Numero: '1', date: UTC(2026, 1, 15), Nom: 'CTO FARE#1 - 2026-01-15' }]);
      const { cell, plan } = build({ journal: [exportLine()], projets: [projet({ Instance_ratachee: 2 })], seances });
      assertEqual(cell.state, 'conf'); assertEqual(cell.v, 'CTO FARE#1 - 2026-01-15'); assertEqual(cell.alt, 'CTO Innovation#3 - 2026-03-05');
      assertEqual(projetOps(plan).length, 0);
    });

    it('séance manquante d\'une instance connue : créée automatiquement à l\'écriture, le projet n\'est PAS à régler (rien à valider)', function () {
      const { cell, plan, table, row } = build({ journal: [exportLine({ Date_instance: '2026-04-09' })] });
      assertEqual(cell.pending, ''); assertEqual(cell.state, 'fill'); assertIncludes(cell.v, '(nouvelle séance)'); assertFalse(!!cell.toSettle);
      assertEqual(plan.counts.seancesCreees, 1); assertEqual(plan.phase1.filter(op => op.table === 'Suivi_Instance').length, 1);
      assertEqual(row.anomalies, 0); assertEqual(table.todo, 0); assertEqual(plan.notReady.length, 0);
    });

    it('01/12/2026 (Antoine : « des projets dans Inchangés avec l\'instance qui n\'est pas validée, même pas en orange ») : une instance inconnue de Grist est à régler (orange, pas « Inchangé »)', function () {
      const { cell, row, table } = build({ journal: [exportLine({ Instance: 'Comité de sélection', Date_instance: '2026-03-05' })] });
      assertEqual(row.inst.state, 'type'); assertTrue(cell.toSettle); assertEqual(row.anomalies, 1); assertEqual(table.okSame, 0);
    });

    it('instance connue : rien à régler ; une instance dont l\'export ne donne que le nom ou la date n\'est qu\'un avertissement', function () {
      const known = build({ journal: [exportLine({ Date_instance: '2026-04-09' })] });
      assertFalse(!!known.cell.toSettle); assertEqual(known.row.anomalies, 0);
      const partial = build({ journal: [exportLine({ Date_instance: '' })] });
      assertEqual(partial.cell.pending, 'partial'); assertFalse(!!partial.cell.toSettle); assertEqual(partial.row.anomalies, 0);
    });

    it('un projet qui a déjà une instance rattachée dans Grist n\'est pas à régler pour une instance inconnue de l\'export', function () {
      const unknown = build({ journal: [exportLine({ Instance: 'Comité de sélection' })], projets: [projet({ Instance_ratachee: 1 })] });
      assertFalse(!!unknown.cell.toSettle); assertEqual(unknown.row.anomalies, 0);
    });

    it('« Pas d\'instance pour ce projet » (clé <projet>|noinst) règle la case : plus à régler, aucune séance créée, rien proposé', function () {
      const base = build({ journal: [exportLine({ Date_instance: '2026-04-09' })] });
      const key = L().noInstanceKey(base.row.key);
      const created = build({ journal: [exportLine({ Date_instance: '2026-04-09' })], edits: new Map([[key, '1']]) });
      assertTrue(created.cell.none); assertEqual(created.cell.v, null); assertEqual(created.table.plan.counts.seancesCreees, 0);
      assertEqual(created.table.plan.phase1.filter(op => op.table === 'Suivi_Instance').length, 0);
      const unknown = build({ journal: [exportLine({ Instance: 'Comité de sélection' })] });
      const decided = build({ journal: [exportLine({ Instance: 'Comité de sélection' })], edits: new Map([[L().noInstanceKey(unknown.row.key), '1']]) });
      assertTrue(decided.cell.none); assertFalse(decided.cell.toSettle); assertEqual(decided.row.anomalies, 0); assertEqual(decided.table.todo, 0); assertEqual(decided.table.instance.types.length, 0);
    });

    it('séance à créer : une séance (instance, date, sans numéro inventé) puis le projet qui la rattache', function () {
      const { cell, plan } = build({ journal: [exportLine({ Date_instance: '2026-04-09' })] });
      assertEqual(cell.state, 'fill');
      const add = plan.phase1.find(op => op.table === 'Suivi_Instance');
      assertDeepEqual(add.fields, { Instance: 1, date: UTC(2026, 4, 9), Numero: '' }); assertEqual(plan.counts.seancesCreees, 1);
      assertDeepEqual(projetOps(plan)[0].fields.Instance_ratachee, { tmp: add.tmp });
    });

    it('une même séance partagée par deux projets n\'est créée qu\'une fois', function () {
      const journal = [exportLine({ Date_instance: '2026-04-09' }), exportLine({ id: 2, Projet: 'Projet B', N_OPE: 'OPE-B', Date_instance: '2026-04-09' })];
      const { plan } = build({ journal, projets: [], lignes: [] });
      assertEqual(plan.phase1.filter(op => op.table === 'Suivi_Instance').length, 1); assertEqual(plan.counts.seancesCreees, 1);
      assertEqual(plan.phase2.filter(op => op.table === 'Projets' && op.fields.Instance_ratachee).length, 2, 'les deux projets créés la rattachent');
    });

    it('instance à créer : elle passe en premier (phase0), la séance la cite, le projet cite la séance', function () {
      const nName = L().normalize('Comité X');
      const edits = new Map([[L().INSTANCE_TYPE_PREFIX + nName, 'new'], [L().SEANCE_NEW_PREFIX + 'n:' + nName + '|2026-04-09', '1']]);
      const { plan } = build({ journal: [exportLine({ Instance: 'Comité X', Date_instance: '2026-04-09' })], edits });
      assertEqual(plan.phase0.length, 1); assertEqual(plan.phase0[0].table, 'Instances'); assertDeepEqual(plan.phase0[0].fields, { Instances: 'Comité X' });
      const seance = plan.phase1.find(op => op.table === 'Suivi_Instance');
      assertDeepEqual(seance.fields.Instance, { tmp: plan.phase0[0].tmp }); assertEqual(plan.counts.instancesCreees, 1); assertEqual(plan.counts.seancesCreees, 1);
    });

    it('un projet à créer reçoit la séance dès sa création', function () {
      const { plan } = build({ journal: [exportLine()], projets: [], lignes: [] });
      assertEqual(projetOps(plan)[0].kind, 'add'); assertEqual(projetOps(plan)[0].fields.Instance_ratachee, 1);
    });

    it('execute : l\'instance, la séance puis le projet s\'écrivent dans cet ordre et se citent par leurs vrais identifiants ; l\'annulation défait tout', async function () {
      const nName = L().normalize('Comité X');
      const edits = new Map([[L().INSTANCE_TYPE_PREFIX + nName, 'new'], [L().SEANCE_NEW_PREFIX + 'n:' + nName + '|2026-04-09', '1']]);
      const { plan } = build({ journal: [exportLine({ Instance: 'Comité X', Date_instance: '2026-04-09' })], edits });
      const actions = [], journal = [];
      let next = 50;
      const result = await L().execute(plan, { apply: async chunk => { chunk.forEach(a => actions.push(a)); return chunk.map(() => next++); }, addJournal: async rows => { journal.push(...rows); }, now: () => new Date('2026-11-30T12:00:00Z') });
      assertEqual(result.error, null);
      const order = actions.map(a => a[1]);
      assertTrue(order.indexOf('Instances') < order.indexOf('Suivi_Instance') && order.indexOf('Suivi_Instance') < order.indexOf('Projets'), order.join(','));
      const seanceAction = actions.find(a => a[1] === 'Suivi_Instance'), projetAction = actions.find(a => a[1] === 'Projets');
      assertEqual(seanceAction[3].Instance, 50, 'la séance cite l\'instance créée'); assertEqual(projetAction[3].Instance_ratachee, 51, 'le projet cite la séance créée');
      // Annulation du lot : le projet est remis comme avant, puis la séance, puis l'instance sont supprimées.
      const rowsOf = journal.map((row, i) => Object.assign({ id: i + 1 }, row));
      const tables = {
        Projets: [{ id: 10, Instance_ratachee: 51 }], Suivi_Instance: [{ id: 51, Instance: 50, date: UTC(2026, 4, 9), Numero: '' }], Instances: [{ id: 50, Instances: 'Comité X' }], Lignes_OPE: []
      };
      const undo = L().planUndo(rowsOf, result.lot, Object.assign({}, tables, { Projets: [] }));
      const removed = undo.actions.filter(a => a[0] === 'RemoveRecord').map(a => a[1] + ':' + a[2]);
      assertTrue(removed.includes('Suivi_Instance:51') && removed.includes('Instances:50'), 'supprimés : ' + removed.join(', '));
      assertTrue(removed.indexOf('Suivi_Instance:51') < removed.indexOf('Instances:50'), 'la séance avant son instance');
    });

    it('annuler : une séance encore citée par un projet, ou déjà utilisée dans la page Instances, n\'est jamais supprimée', function () {
      const rows = [{ id: 1, Lot: 'L1', Annule: false, Table_modifiee: 'Suivi_Instance', Ligne: 51, Operation: 'ajout', Apres: JSON.stringify({ Instance: 1, date: UTC(2026, 4, 9), Numero: '' }), Avant: 'null' }];
      const seance = extra => Object.assign({ id: 51, Instance: 1, date: UTC(2026, 4, 9), Numero: '' }, extra);
      const used = L().planUndo(rows, 'L1', { Projets: [{ id: 10, Instance_ratachee: 51 }], Suivi_Instance: [seance()], Instances: [] });
      assertEqual(used.skipped[0].why, 'encore utilisée par un projet');
      const worked = L().planUndo(rows, 'L1', { Projets: [], Suivi_Instance: [seance({ Commentaire: 'Réunion tenue' })], Instances: [] });
      assertEqual(worked.skipped[0].why, 'séance déjà utilisée dans la page Instances');
    });
  });

  // Aucune fenêtre modale : le bouton agit directement (la fenêtre de création de structure, elle, ajoute une classe d'ouverture à son conteneur).
  const global_ModalOpen = () => document.querySelector('.modal.is-open, .modal.open, .modal[open], dialog[open]');

  // 03/12/2026 (Antoine : « quand les projets ont le même nom mais que ce sont des réattributions / renouvellements, j'ai peur que ça propose de changer l'instance car ça confond les projets »)
  describe('Import — instance : plusieurs décisions, lignes de même nom (réattribution / renouvellement)', function () {
    const MULTI = { Instance: '23-0001 : CTO Innovation\n25-0042 : CTO FARE', Date_instance: '23-0001 : 2023-06-14\n25-0042 : 2026-01-15', N_decision: '23-0001; 25-0042' };
    const SEANCES2 = SEANCES.concat([{ id: 2, Instance: 2, Numero: '1', date: UTC(2026, 1, 15), Nom: 'CTO FARE#1 - 2026-01-15' }]);
    const lab = 'CTO FARE#1 - 2026-01-15';

    it('la séance déjà rattachée à la ligne de Grist est l\'une des décisions de l\'export : aucun écart, rien n\'est proposé ni créé (avant : la décision initiale de 2023 était proposée à sa place)', function () {
      const { cell, plan, table } = build({ journal: [exportLine(MULTI)], projets: [projet({ Instance_ratachee: 2 })], seances: SEANCES2 });
      assertEqual(cell.state, 'same'); assertEqual(cell.v, lab); assertEqual(table.rows[0].anomalies, 0);
      assertEqual(plan.counts.seancesCreees, 0); assertEqual(projetOps(plan).length, 0);
    });

    it('une ligne réattribuée ou prolongée sans instance reçoit la décision la plus RÉCENTE de l\'export, jamais la décision initiale', function () {
      const { cell, plan } = build({ journal: [exportLine(MULTI)], projets: [projet({ Type_projet: 'Réattribution' })], seances: SEANCES2 });
      assertEqual(cell.state, 'fill'); assertEqual(cell.v, lab); assertEqual(plan.counts.seancesCreees, 0);
      assertEqual(projetOps(plan)[0].fields.Instance_ratachee, 2);
    });

    it('la ligne initiale (ou sans type) garde la décision la plus ancienne', function () {
      const { cell, row } = build({ journal: [exportLine(MULTI)], projets: [projet()], seances: SEANCES2 });
      assertEqual(row.inst.date, '2023-06-14'); assertEqual(row.inst.state, 'create'); assertIncludes(cell.v, '(nouvelle séance)');
    });

    it('plusieurs lignes réattribuées / prolongées de même nom : l\'instance de celle-ci n\'est pas devinée (aucune proposition, aucune anomalie)', function () {
      const projets = [projet({ Type_projet: 'Réattribution' }), projet({ id: 11, Type_projet: 'Prolongation', Ligne_OPE: ['L', 2] })];
      const { cell, row, plan } = build({ journal: [exportLine(MULTI)], projets, lignes: [ligne(), ligne({ id: 2, N_OPE: 'OPE-B' })], seances: SEANCES2 });
      assertTrue(!!row.inst.ambiguous); assertEqual(cell.v, null); assertEqual(row.anomalies, 0); assertEqual(plan.counts.seancesCreees, 0); assertEqual(projetOps(plan).length, 0);
    });

    it('une séance de Grist qui ne correspond à AUCUNE décision de l\'export reste un vrai écart (orange)', function () {
      const journal = [exportLine({ Instance: '23-0001 : CTO Innovation\n25-0042 : CTO Innovation', Date_instance: '23-0001 : 2023-06-14\n25-0042 : 2025-03-12', N_decision: '23-0001; 25-0042' })];
      const { cell } = build({ journal, projets: [projet({ Instance_ratachee: 2 })], seances: SEANCES2 });
      assertEqual(cell.state, 'conf'); assertEqual(cell.v, lab);
    });
  });

  // 04/12/2026 (Antoine, « Animation des communautés », Ingénierie renouvellement : Grist « CTO Innovation#23 - 2026-04-27 », export « CTO Innovation 2023-07-19 » en « nouvelle séance » et la ligne « À régler » :
  // « si c'est un renouvellement c'est logique qu'il y ait deux dates, l'une correspond au projet parent et l'autre au renouvellement »)
  describe('Import — instance : une ligne qui poursuit un dossier (renouvellement) n\'hérite pas de la décision du dossier d\'origine', function () {
    const S23 = { id: 3, Instance: 1, Numero: '23', date: UTC(2026, 4, 27), Nom: 'CTO Innovation#23 - 2026-04-27' };
    const S2023 = { id: 4, Instance: 1, Numero: '2', date: UTC(2023, 7, 19), Nom: 'CTO Innovation#2 - 2023-07-19' };
    const S2025 = { id: 5, Instance: 1, Numero: '9', date: UTC(2025, 1, 10), Nom: 'CTO Innovation#9 - 2025-01-10' };
    const NAME = 'Animation des communautés';
    const journal = (extra = {}) => [exportLine(Object.assign({ Projet: NAME, Date_instance: '2023-07-19' }, extra))];
    const renewal = (extra = {}) => projet(Object.assign({ Projet: NAME, Acronyme: 'ANIM', Type_projet: 'Ingenierie_renouvellement', Instance_ratachee: 3 }, extra));
    const seances = SEANCES.concat([S23, S2023, S2025]);

    it('renouvellement avec sa propre séance (2026) et une décision d\'export plus ancienne (2023) : c\'est celle du dossier d\'origine, pas un écart ; rien n\'est créé ni modifié', function () {
      const { cell, row, plan } = build({ journal: journal(), projets: [renewal()], seances });
      assertEqual(cell.state, 'same'); assertEqual(cell.v, 'CTO Innovation#23 - 2026-04-27'); assertEqual(row.anomalies, 0);
      assertEqual(row.inst.state, 'none'); assertTrue(!!row.inst.ofOrigin, 'la décision d\'origine est gardée pour l\'affichage');
      assertEqual(row.inst.ofOrigin.date, '2023-07-19');
      assertEqual(plan.counts.seancesCreees, 0, 'la séance de 2023 n\'est pas créée'); assertEqual(projetOps(plan).length, 0);
    });

    it('la même ligne en Type « Projet » (ni renouvellement, ni parent) : la décision de 2023 reste un vrai écart (comme avant)', function () {
      const { cell, row } = build({ journal: journal(), projets: [renewal({ Type_projet: 'Projet' })], seances });
      assertEqual(cell.state, 'conf'); assertEqual(row.inst.state, 'found'); assertFalse(!!row.inst.ofOrigin);
    });

    it('réattribution, prolongation, ou ligne reliée à un parent : même règle', function () {
      ['reattribution', 'prolongation'].forEach(type => {
        const { cell, row } = build({ journal: journal(), projets: [renewal({ Type_projet: type })], seances });
        assertEqual(cell.state, 'same', type); assertEqual(row.anomalies, 0, type);
      });
      const parent = projet({ id: 12, Projet: NAME, Acronyme: 'ANIM0', Ligne_OPE: ['L', 2], Instance_ratachee: 4 });
      const child = renewal({ Type_projet: 'Projet', Projet_Parent_le_cas_echeant_: 12 });
      const { cell, row } = build({ journal: journal({ N_OPE: 'OPE-A' }), projets: [child, parent], lignes: [ligne(), ligne({ id: 2, N_OPE: 'OPE-B' })], seances });
      assertEqual(row.target.id, 10);
      assertEqual(cell.state, 'same'); assertEqual(row.anomalies, 0, 'une ligne reliée à un parent poursuit son dossier');
    });

    it('la décision de l\'export est celle de la séance du PARENT : elle n\'est pas recopiée sur la ligne qui n\'a pas encore d\'instance', function () {
      const parent = projet({ id: 12, Projet: NAME, Acronyme: 'ANIM0', Ligne_OPE: ['L', 2], Instance_ratachee: 4 });
      const child = renewal({ Instance_ratachee: null, Projet_Parent_le_cas_echeant_: 12 });
      const { cell, row, plan } = build({ journal: journal(), projets: [child, parent], lignes: [ligne(), ligne({ id: 2, N_OPE: 'OPE-B' })], seances });
      assertEqual(row.target.id, 10); assertEqual(row.inst.state, 'none'); assertTrue(!!row.inst.ofOrigin);
      assertEqual(cell.v, null); assertEqual(cell.state, 'empty'); assertEqual(row.anomalies, 0); assertEqual(projetOps(plan).length, 0);
    });

    it('une décision PLUS RÉCENTE que la séance de la ligne reste proposée (c\'est bien la décision du renouvellement) ; la plus ancienne est écartée', function () {
      const multi = { Instance: '23-0001 : CTO Innovation\n26-0002 : CTO Innovation', Date_instance: '23-0001 : 2023-07-19\n26-0002 : 2026-04-27', N_decision: '23-0001; 26-0002' };
      const { cell, row } = build({ journal: journal(multi), projets: [renewal({ Instance_ratachee: 5 })], seances });
      assertEqual(row.inst.state, 'found'); assertEqual(row.inst.seance.id, 3, 'la décision de 2026, pas celle de 2023');
      assertEqual(cell.state, 'conf', 'la ligne a la séance de 2025 : écart réel avec la décision de 2026');
      assertEqual(cell.alt, 'CTO Innovation#23 - 2026-04-27');
    });

    it('un renouvellement sans séance ni parent rattaché à une séance : rien ne change (la décision de l\'export est proposée)', function () {
      const { row } = build({ journal: journal(), projets: [renewal({ Instance_ratachee: null })], seances });
      assertEqual(row.inst.state, 'found'); assertEqual(row.inst.seance.id, 4); assertFalse(!!row.inst.ofOrigin);
    });
  });

  describe('Import — instance : la page', function () {
    async function setup({ journal, projets = [projet()], lignes = [ligne()], seances = SEANCES, types = TYPES }) {
      window.__mockSetTable('Import_Financements', columnar(journal.map((row, i) => Object.assign({}, row, { id: i + 1 }))));
      window.__mockSetTable('Projets', columnar(projets));
      window.__mockSetTable('Lignes_OPE', columnar(lignes));
      window.__mockSetTable('Programmes', columnar(PROGRAMMES));
      window.__mockSetTable('Structures', columnar(STRUCTURES));
      window.__mockSetTable('Instances', columnar(types));
      window.__mockSetTable('Suivi_Instance', columnar(seances));
      P().resetState();
      await P().open();
    }
    async function write() {
      window.__TEST_CALLS__.length = 0;
      click(byId('ih-write-open'));
      const box = byId('ih-ack'); box.checked = true; fire(box, 'change');
      click(byId('ih-write'));
      await waitFor(() => document.querySelector('.ih-banner, .ih-bilan'), 'résultat de l\'écriture');
    }
    const headers = () => Array.from(document.querySelectorAll('.ih-t thead th')).map(th => th.textContent.trim());

    it('l\'export sans instance : aucune colonne « Instance » (le tableau reste comme avant)', async function () {
      await setup({ journal: [exportLine({ Instance: '', Date_instance: '' })] });
      assertFalse(headers().includes('Instance'));
    });

    it('séance trouvée : la colonne « Instance » montre la séance (bleue : à écrire) ; l\'écriture la rattache au projet ; relu, tout est à jour', async function () {
      await setup({ journal: [exportLine()] });
      assertTrue(headers().includes('Instance'));
      const td = document.querySelector('[data-ih-cell$="|inst"]');
      assertIncludes(td.textContent, 'CTO Innovation#3 - 2026-03-05'); assertTrue(td.classList.contains('c-fill'));
      click(byId('ih-write-open'));
      assertIncludes(byId('ih-write-modal').textContent, '1 projet avec son instance rattachée');
      await write();
      const projets = await CoreGrist.getTable('Projets');
      assertEqual(projets[0].Instance_ratachee, 1);
      assertEqual(P().state.table.plan.counts.instancesRattachees, 0, 'relu : plus rien à rattacher');
      assertEqual(P().state.bilan.problems.length, 0, JSON.stringify(P().state.bilan.problems));
    });

    it('séance absente d\'une instance connue (01/12/2026, Antoine : « juste créer les instances CTO auto, ne garder que si anomalie ») : aucune validation, le projet n\'est pas à régler ; « Écrire » crée la séance et la rattache', async function () {
      await setup({ journal: [exportLine({ Date_instance: '2026-04-09' })] });
      const td = document.querySelector('[data-ih-cell$="|inst"]');
      assertIncludes(td.textContent, 'CTO Innovation - 2026-04-09 (nouvelle séance)'); assertTrue(td.classList.contains('c-fill'), 'bleue : à écrire');
      assertFalse(td.classList.contains('c-open'), 'pas orange'); assertFalse(!!document.querySelector('[data-ih-seances-all], [data-ih-seance-new]'), 'plus de bouton de validation');
      assertEqual(P().state.table.plan.counts.seancesCreees, 1); assertEqual(P().state.table.todo, 0);
      click(byId('ih-write-open'));
      assertIncludes(byId('ih-write-modal').textContent.replace(/\s+/g, ' '), '1 séance d\'instance créée', 'la confirmation le dit');
      await write();
      const seances = await CoreGrist.getTable('Suivi_Instance');
      assertEqual(seances.length, 2); assertEqual(seances[1].Instance, 1); assertEqual(seances[1].date, UTC(2026, 4, 9));
      const projets = await CoreGrist.getTable('Projets');
      assertEqual(projets[0].Instance_ratachee, seances[1].id);
      // Le bilan (bulle « Dernière écriture ») le dit : une séance créée, sans numéro.
      const pop = byId('ih-bilan-pop');
      assertTrue(!!pop, 'la bulle du bilan s\'ouvre après l\'écriture');
      assertTrue(Array.from(pop.querySelectorAll('.ih-kpi')).some(el => /1 séance créée/.test(el.textContent.replace(/\s+/g, ' '))), 'compteur « séance créée »');
      assertIncludes(pop.querySelector('.ih-notes').textContent, '1 séance créée dans Suivi_Instance');
    });

    it('séance à créer : « Pas d\'instance pour ce projet » empêche sa création, Ctrl+Z la rétablit (rien n\'est écrit avant « Écrire »)', async function () {
      await setup({ journal: [exportLine({ Date_instance: '2026-04-09' })] });
      click(document.querySelector('[data-ih-cell$="|inst"]'));
      const none = byId('ih-edit').querySelector('[data-ih-inst-none]');
      assertTrue(!!none, 'le bouton est dans le panneau de la séance à créer');
      click(none);
      assertEqual(P().state.table.plan.counts.seancesCreees, 0);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
      assertEqual(P().state.table.plan.counts.seancesCreees, 1);
    });

    it('plusieurs projets et plusieurs dates : toutes les séances manquantes sont créées d\'un coup à « Écrire » (une par instance + date), sans rien valider', async function () {
      const journal = [exportLine({ Date_instance: '2026-04-09' }), exportLine({ id: 2, Projet: 'Projet B', N_OPE: 'OPE-B', Date_instance: '2026-04-09' }), exportLine({ id: 3, Projet: 'Projet C', N_OPE: 'OPE-C', Instance: 'CTO FARE', Date_instance: '2026-05-14' }), exportLine({ id: 4, Projet: 'Projet D', N_OPE: 'OPE-D', Instance: 'CTO Institution', Date_instance: '2026-06-18' })];
      await setup({ journal, projets: [], lignes: [] });
      assertFalse(!!document.querySelector('[data-ih-seances-all]'), 'plus de bouton « Créer N séances manquantes »');
      assertEqual(P().state.table.plan.counts.seancesCreees, 3, '4 projets mais 3 séances (CTO Innovation 09/04 partagée, CTO FARE 14/05, « CTO Institution » = CTO Innovation 18/06)');
      assertEqual(P().state.table.todo, 0, 'aucun à régler : « CTO Institution » est reconnu d\'office');
    });

    it('« CTO Institution » : reconnu d\'office comme CTO Innovation, la séance du jour est retrouvée sans aucune question', async function () {
      await setup({ journal: [exportLine({ Instance: 'CTO Institution', Date_instance: '2026-03-05' })] });
      const td = document.querySelector('[data-ih-cell$="|inst"]');
      assertIncludes(td.textContent, 'CTO Innovation#3 - 2026-03-05'); assertFalse(td.classList.contains('c-open'));
      assertEqual(P().state.table.todo, 0); assertEqual(P().state.table.plan.counts.instancesRattachees, 1);
    });

    it('instance inconnue : le panneau offre de choisir l\'instance de Grist ou de la CRÉER d\'un clic avec sa séance', async function () {
      await setup({ journal: [exportLine({ Instance: 'Comité de sélection', Date_instance: '2026-04-09' })] });
      const td = document.querySelector('[data-ih-cell$="|inst"]');
      assertIncludes(td.textContent, '? Comité de sélection');
      click(td);
      const create = byId('ih-edit').querySelector('[data-ih-inst-newtype]');
      assertIncludes(create.textContent, 'créer l\'instance « Comité de sélection »');
      assertIncludes(create.parentElement.textContent, 'séance du 09/04/2026');
      click(create);
      assertEqual(P().state.table.plan.counts.instancesCreees, 1); assertEqual(P().state.table.plan.counts.seancesCreees, 1);
      await write();
      const types = await CoreGrist.getTable('Instances');
      assertEqual(types.length, 3); assertEqual(types[2].Instances, 'Comité de sélection');
      const seances = await CoreGrist.getTable('Suivi_Instance');
      assertEqual(seances[1].Instance, types[2].id);
      assertEqual((await CoreGrist.getTable('Projets'))[0].Instance_ratachee, seances[1].id);
    });

    it('instance inconnue (01/12/2026, Antoine : « CTO Institution c\'est le CTO Innovation : ça le fait pour chaque ligne ? ») : le choix du type vaut pour TOUS les projets du même nom, la séance se règle date par date ; le panneau le dit, la liste passe avant « créer »', async function () {
      const a = exportLine({ Instance: 'Comité de sélection', Date_instance: '2026-03-05', Projet: 'Projet A', N_OPE: 'OPE-A' });
      const b = exportLine({ Instance: 'Comité de sélection', Date_instance: '2026-06-18', Projet: 'Projet B', N_OPE: 'OPE-B' });
      await setup({ journal: [a, b], projets: [projet(), projet({ id: 11, Acronyme: 'PB', Projet: 'Projet B', Ligne_OPE: ['L', 2] })], lignes: [ligne(), ligne({ id: 2, N_OPE: 'OPE-B' })] });
      const cells = () => Array.from(document.querySelectorAll('[data-ih-cell$="|inst"]'));
      assertEqual(cells().length, 2); cells().forEach(td => assertIncludes(td.textContent, '? Comité de sélection'));
      click(cells()[0]);
      const panel = byId('ih-edit');
      assertIncludes(panel.querySelector('.ih-edit-added').textContent, 'Ton choix vaut pour 2 projets');
      assertTrue(panel.querySelector('[data-ih-type="insttype"]').compareDocumentPosition(panel.querySelector('[data-ih-inst-newtype]')) & Node.DOCUMENT_POSITION_FOLLOWING, 'la liste des instances de Grist passe avant « créer »');
      const select = panel.querySelector('[data-ih-type="insttype"]');
      select.value = '1'; fire(select, 'change');
      click(panel.querySelector('[data-ih-edit-ok]'));
      assertFalse(cells().some(td => td.textContent.includes('? Comité de sélection')), 'les DEUX projets ont reçu le type : plus aucune question');
      const states = P().state.table.rows.map(row => row.inst.state);
      assertDeepEqual(states, ['found', 'create'], 'la séance du 05/03 existe dans Grist ; celle du 18/06 est à créer (un clic), date par date');
    });

    it('01/12/2026 : une instance non résolue est ORANGE et le projet est dans « À régler », jamais dans « Inchangés » ; « Prochaine » y mène', async function () {
      await setup({ journal: [exportLine({ Instance: 'Comité de sélection', Date_instance: '2026-03-05' })] });
      const count = f => document.querySelector(`[data-ih-filter="${f}"] .kanban-count`).textContent;
      assertEqual(count('todo'), '1'); assertEqual(count('same'), '0', 'pas dans Inchangés');
      const td = document.querySelector('[data-ih-cell$="|inst"]');
      assertTrue(td.classList.contains('c-open'), 'case orange'); assertIncludes(td.textContent, '? Comité de sélection');
      assertIncludes(td.getAttribute('title'), 'À régler');
      assertIncludes(document.querySelector('.ih-tr .ih-pill').textContent, 'À régler');
      assertFalse(byId('ih-next').disabled);
      click(byId('ih-next'));
      assertTrue(td.classList.contains('flash'), '« Prochaine » atteint cette case orange');
    });

    it('« Pas d\'instance pour ce projet » : la case n\'est plus orange, le projet quitte « À régler », Ctrl+Z et « Rattacher quand même » reviennent en arrière', async function () {
      await setup({ journal: [exportLine({ Instance: 'Comité de sélection', Date_instance: '2026-03-05' })] });
      click(document.querySelector('[data-ih-cell$="|inst"]'));
      const none = byId('ih-edit').querySelector('[data-ih-inst-none]');
      assertTrue(!!none, 'le bouton est dans le panneau'); assertIncludes(none.textContent, 'Pas d\'instance');
      click(none);
      const count = f => document.querySelector(`[data-ih-filter="${f}"] .kanban-count`).textContent;
      assertEqual(count('todo'), '0'); assertFalse(byId('ih-edit') != null, 'le panneau se referme');
      let td = document.querySelector('[data-ih-cell$="|inst"]') || (document.querySelector('[data-ih-filter="all"]').click(), document.querySelector('[data-ih-cell$="|inst"]'));
      if (td) { assertFalse(td.classList.contains('c-open')); assertIncludes(td.textContent, 'sans instance'); }
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
      assertEqual(count('todo'), '1', 'Ctrl+Z : de nouveau à régler');
      click(document.querySelector('[data-ih-cell$="|inst"]')); click(byId('ih-edit').querySelector('[data-ih-inst-none]'));
      assertEqual(count('todo'), '0');
      document.querySelector('[data-ih-filter="all"]').click();
      click(document.querySelector('[data-ih-cell$="|inst"]'));
      const back = byId('ih-edit').querySelector('[data-ih-inst-some]');
      assertTrue(!!back, '« Rattacher quand même » remplace le bouton'); click(back);
      assertEqual(count('todo'), '1');
    });

    it('03/12/2026 (Antoine : « dans la modale, rajouter la date de l\'instance rattachée, ça m\'aidera à arbitrer ») : la fenêtre d\'arbitrage du début montre l\'instance rattachée et sa date', async function () {
      const facts = () => Array.from(byId('ih-edit').querySelectorAll('.ih-edit-fact')).map(el => el.textContent.replace(/\s+/g, ' ').trim());
      await setup({ journal: [exportLine({ Date_debut: UTC(2024, 6, 1) })], projets: [projet({ Instance_ratachee: 1 })] });
      click(document.querySelector('[data-ih-cell$="|start"]'));
      assertTrue(facts().some(f => f.startsWith('Instance rattachée') && f.includes('CTO Innovation #3') && f.includes('05/03/2026')), facts().join(' | '));
      assertTrue(facts().some(f => f.startsWith('Début projet (Grist)')) && facts().some(f => f.startsWith('OPE créée (UB Invest)')), 'chaque date dit de quelle date il s\'agit : ' + facts().join(' | '));
      assertEqual(document.querySelector('[data-ih-cell$="|end"]'), null, '07/12/2026 : la fin de l\'OPE est une information, pas une case à arbitrer (UB Invest fait foi)');
      assertIncludes(document.querySelector('td.c-info').title, 'Fin de l\'OPE (UB Invest)');
      click(document.querySelector('[data-ih-cell$="|acr"]'));
      assertFalse(facts().some(f => f.startsWith('Instance')), 'les autres colonnes n\'ont pas cette ligne (la fenêtre ne grandit pas pour rien)');
    });

    it('arbitrage des dates d\'un projet sans instance rattachée : l\'instance de l\'export est indiquée (pas encore rattachée) ; sans instance du tout, aucune ligne de plus', async function () {
      const facts = () => Array.from(byId('ih-edit').querySelectorAll('.ih-edit-fact')).map(el => el.textContent.replace(/\s+/g, ' ').trim());
      await setup({ journal: [exportLine({ Date_debut: UTC(2024, 6, 1), Date_instance: '2026-03-05' })], projets: [projet({ Instance_ratachee: null })] });
      click(document.querySelector('[data-ih-cell$="|start"]'));
      assertTrue(facts().some(f => f.startsWith('Instance (export)') && f.includes('05/03/2026') && f.includes('pas encore rattachée')), facts().join(' | '));
      await setup({ journal: [exportLine({ Date_debut: UTC(2024, 6, 1), Instance: '', Date_instance: '' })], projets: [projet({ Instance_ratachee: null })] });
      click(document.querySelector('[data-ih-cell$="|start"]'));
      assertFalse(facts().some(f => f.startsWith('Instance')));
    });

    it('04/12/2026 (Antoine : « si c\'est un renouvellement c\'est logique qu\'il y ait deux dates ») : renouvellement avec sa séance de 2026 et l\'export de 2023 = la ligne n\'est pas « À régler » et la fenêtre dit que c\'est la décision du dossier d\'origine', async function () {
      const facts = () => Array.from(byId('ih-edit').querySelectorAll('.ih-edit-fact')).map(el => el.textContent.replace(/\s+/g, ' ').trim());
      const S23 = { id: 3, Instance: 1, Numero: '23', date: UTC(2026, 4, 27), Nom: 'CTO Innovation#23 - 2026-04-27' };
      await setup({ journal: [exportLine({ Projet: 'Animation des communautés', Date_instance: '2023-07-19' })], projets: [projet({ Projet: 'Animation des communautés', Type_projet: 'Ingenierie_renouvellement', Instance_ratachee: 3 })], seances: SEANCES.concat([S23]) });
      const count = f => document.querySelector(`[data-ih-filter="${f}"] .kanban-count`).textContent;
      assertEqual(count('todo'), '0', 'plus rien à régler sur l\'instance');
      document.querySelector('[data-ih-filter="same"]').click();
      click(document.querySelector('[data-ih-cell$="|start"]'));
      assertTrue(facts().some(f => f.startsWith('Instance rattachée') && f.includes('27/04/2026') && f.includes('décision du dossier d\'origine') && f.includes('19/07/2023')), facts().join(' | '));
    });

    it('03/12/2026 (Antoine : « si un projet a eu des prolongations, j\'aimerais bien avoir l\'historique dans la modale des dates ») : la fenêtre des dates liste les lignes de même nom (initiale, prolongation), la ligne comparée en gras', async function () {
      const facts = () => Array.from(byId('ih-edit').querySelectorAll('.ih-edit-fact')).map(el => el.textContent.replace(/\s+/g, ' ').trim());
      const initiale = projet({ Instance_ratachee: 1, Date_debut_Projet: UTC(2023, 4, 1), Date_de_fin_Projet: UTC(2025, 3, 31) });
      const prolongation = projet({ id: 11, Type_projet: 'Prolongation', Ligne_OPE: ['L', 2], Projet_Parent_le_cas_echeant_: 10, Date_debut_Projet: UTC(2025, 4, 1), Date_de_fin_Projet: UTC(2026, 12, 31) });
      await setup({ journal: [exportLine({ Date_debut: UTC(2023, 6, 1) })], projets: [initiale, prolongation], lignes: [ligne(), ligne({ id: 2, N_OPE: 'OPE-B' })] });
      click(document.querySelector('[data-ih-cell$="|start"]'));
      const history = facts().find(f => f.startsWith('Historique'));
      assertTrue(!!history, facts().join(' | '));
      assertIncludes(history, '01/04/2023 → 31/03/2025'); assertIncludes(history, 'Prolongation 01/04/2025 → 31/12/2026'); assertIncludes(history, 'CTO Innovation #3 05/03/2026');
      assertTrue(history.indexOf('01/04/2023') < history.indexOf('01/04/2025'), 'de la plus ancienne à la plus récente');
      const current = byId('ih-edit').querySelector('.ih-hist-line.is-current');
      assertTrue(!!current && current.textContent.includes('01/04/2023') && current.textContent.includes('cette ligne'), 'la ligne comparée à l\'export est repérée');
      click(document.querySelector('[data-ih-cell$="|acr"]'));
      assertFalse(facts().some(f => f.startsWith('Historique')), 'pas dans les autres colonnes');
    });

    it('historique des dates : un projet à une seule ligne et à une seule décision n\'a pas de ligne « Historique » ; plusieurs décisions dans l\'export sans prolongation dans Grist : la ligne des décisions seule', async function () {
      const facts = () => Array.from(byId('ih-edit').querySelectorAll('.ih-edit-fact')).map(el => el.textContent.replace(/\s+/g, ' ').trim());
      await setup({ journal: [exportLine({ Date_debut: UTC(2023, 6, 1) })], projets: [projet({ Instance_ratachee: 1 })] });
      click(document.querySelector('[data-ih-cell$="|start"]'));
      assertFalse(facts().some(f => f.startsWith('Historique')));
      const MULTI = { Instance: '23-0001 : CTO Innovation\n25-0042 : CTO FARE', Date_instance: '23-0001 : 2023-06-14\n25-0042 : 2026-01-15', N_decision: '23-0001; 25-0042' };
      await setup({ journal: [exportLine(Object.assign({ Date_debut: UTC(2023, 6, 1) }, MULTI))], projets: [projet({ Instance_ratachee: 1 })] });
      click(document.querySelector('[data-ih-cell$="|start"]'));
      const history = facts().find(f => f.startsWith('Historique'));
      assertTrue(!!history); assertIncludes(history, 'Décisions de l\'export'); assertIncludes(history, 'CTO Innovation 14/06/2023'); assertIncludes(history, 'CTO FARE 15/01/2026');
      assertFalse(byId('ih-edit').querySelector('.ih-hist-line.is-current') != null, 'aucune ligne de Grist en plus');
    });

    it('instance inconnue : choisir l\'instance de Grist dans la liste (Valider) retrouve la séance du jour', async function () {
      await setup({ journal: [exportLine({ Instance: 'Comité de sélection', Date_instance: '2026-03-05' })] });
      click(document.querySelector('[data-ih-cell$="|inst"]'));
      const select = byId('ih-edit').querySelector('[data-ih-type="insttype"]');
      select.value = '1'; fire(select, 'change');
      click(byId('ih-edit').querySelector('[data-ih-edit-ok]'));
      assertIncludes(document.querySelector('[data-ih-cell$="|inst"]').textContent, 'CTO Innovation#3 - 2026-03-05');
      assertEqual(P().state.table.plan.counts.instancesRattachees, 1);
    });
  });
}());
