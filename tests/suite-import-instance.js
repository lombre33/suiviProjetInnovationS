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

    it('instance connue, aucune séance ce jour-là : à créer (jamais créée toute seule)', function () {
      const m = match('CTO Innovation', '2026-04-09');
      assertEqual(m.state, 'create'); assertFalse(m.validated); assertEqual(m.type.id, 1); assertIncludes(m.key, 'seance-new|1|2026-04-09');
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

    it('séance à créer NON validée : aucune séance n\'est créée et la case est à régler (le projet n\'est pas écrit tant que ce n\'est pas tranché)', function () {
      const { cell, plan, table, row } = build({ journal: [exportLine({ Date_instance: '2026-04-09' })] });
      assertEqual(cell.pending, 'create'); assertEqual(cell.v, null); assertEqual(plan.phase1.filter(op => op.table === 'Suivi_Instance').length, 0);
      assertEqual(table.instance.create.length, 1); assertEqual(table.instance.create[0].projects.length, 1);
      assertTrue(cell.toSettle, 'case orange'); assertEqual(row.anomalies, 1); assertEqual(table.todo, 1); assertEqual(table.okSame, 0, 'pas « Inchangé »');
      assertEqual(plan.notReady.length, 1);
    });

    it('01/12/2026 (Antoine : « des projets dans Inchangés avec l\'instance qui n\'est pas validée, même pas en orange ») : une instance inconnue de Grist est aussi à régler', function () {
      const { cell, row, table } = build({ journal: [exportLine({ Instance: 'CTO Institution', Date_instance: '2026-03-05' })] });
      assertEqual(row.inst.state, 'type'); assertTrue(cell.toSettle); assertEqual(row.anomalies, 1); assertEqual(table.okSame, 0);
    });

    it('instance connue et séance validée : rien à régler ; une instance dont l\'export ne donne que le nom ou la date n\'est qu\'un avertissement', function () {
      const validated = build({ journal: [exportLine({ Date_instance: '2026-04-09' })], edits: new Map([['seance-new|1|2026-04-09', '1']]) });
      assertFalse(validated.cell.toSettle); assertEqual(validated.row.anomalies, 0);
      const partial = build({ journal: [exportLine({ Date_instance: '' })] });
      assertEqual(partial.cell.pending, 'partial'); assertFalse(!!partial.cell.toSettle); assertEqual(partial.row.anomalies, 0);
    });

    it('un projet qui a déjà une instance rattachée dans Grist n\'est pas à régler pour une séance absente ou une instance inconnue', function () {
      const withSeance = [projet({ Instance_ratachee: 1 })];
      const missing = build({ journal: [exportLine({ Date_instance: '2026-04-09' })], projets: withSeance });
      assertFalse(!!missing.cell.toSettle); assertEqual(missing.row.anomalies, 0);
      const unknown = build({ journal: [exportLine({ Instance: 'CTO Institution' })], projets: withSeance });
      assertFalse(!!unknown.cell.toSettle); assertEqual(unknown.row.anomalies, 0);
    });

    it('« Pas d\'instance pour ce projet » (clé <projet>|noinst) règle la case : plus à régler, plus compté parmi les séances à créer ni les instances à choisir', function () {
      const base = build({ journal: [exportLine({ Date_instance: '2026-04-09' })] });
      const key = L().noInstanceKey(base.row.key);
      const { cell, row, table } = build({ journal: [exportLine({ Date_instance: '2026-04-09' })], edits: new Map([[key, '1']]) });
      assertTrue(cell.none); assertFalse(cell.toSettle); assertEqual(row.anomalies, 0); assertEqual(table.todo, 0);
      assertEqual(table.instance.create.length, 0); assertEqual(table.plan.phase1.filter(op => op.table === 'Suivi_Instance').length, 0);
      const unknown = build({ journal: [exportLine({ Instance: 'CTO Institution' })] });
      const decided = build({ journal: [exportLine({ Instance: 'CTO Institution' })], edits: new Map([[L().noInstanceKey(unknown.row.key), '1']]) });
      assertTrue(decided.cell.none); assertEqual(decided.row.anomalies, 0); assertEqual(decided.table.instance.types.length, 0);
    });

    it('séance à créer VALIDÉE d\'un clic : une séance (instance, date, sans numéro inventé) puis le projet qui la rattache', function () {
      const key = 'seance-new|1|2026-04-09';
      const { cell, plan } = build({ journal: [exportLine({ Date_instance: '2026-04-09' })], edits: new Map([[key, '1']]) });
      assertEqual(cell.state, 'fill');
      const add = plan.phase1.find(op => op.table === 'Suivi_Instance');
      assertDeepEqual(add.fields, { Instance: 1, date: UTC(2026, 4, 9), Numero: '' }); assertEqual(plan.counts.seancesCreees, 1);
      assertDeepEqual(projetOps(plan)[0].fields.Instance_ratachee, { tmp: add.tmp });
    });

    it('une même séance partagée par deux projets n\'est créée qu\'une fois', function () {
      const journal = [exportLine({ Date_instance: '2026-04-09' }), exportLine({ id: 2, Projet: 'Projet B', N_OPE: 'OPE-B', Date_instance: '2026-04-09' })];
      const { table, plan } = build({ journal, projets: [], lignes: [], edits: new Map([['seance-new|1|2026-04-09', '1']]) });
      assertEqual(plan.phase1.filter(op => op.table === 'Suivi_Instance').length, 1); assertEqual(plan.counts.seancesCreees, 1);
      assertEqual(table.instance.create.length, 0);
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

    it('séance absente : la case propose « + CTO Innovation · 09/04/2026 » ; le panneau la crée EN UN CLIC (sans fenêtre) ; « Écrire » crée la séance et la rattache', async function () {
      await setup({ journal: [exportLine({ Date_instance: '2026-04-09' })] });
      document.querySelector('[data-ih-filter="todo"]').click(); // 01/12/2026 : une séance à créer n'est pas résolue → le projet est « À régler » (et non « Inchangé ») ; elle se règle ici ou en bloc
      const td = document.querySelector('[data-ih-cell$="|inst"]');
      assertIncludes(td.textContent, '+ CTO Innovation · 09/04/2026'); assertEqual(P().state.table.plan.counts.seancesCreees, 0);
      click(td);
      const button = byId('ih-edit').querySelector('[data-ih-seance-new]');
      assertTrue(!!button, 'le bouton est dans le panneau'); assertIncludes(button.textContent, 'Créer la séance'); assertIncludes(button.textContent, '09/04/2026');
      assertFalse(!!global_ModalOpen(), 'aucune fenêtre ne s\'ouvre');
      click(button);
      assertEqual(P().state.table.plan.counts.seancesCreees, 1); assertFalse(!!byId('ih-edit'), 'le panneau se referme');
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

    it('Ctrl+Z annule la validation d\'une séance (rien n\'est écrit avant « Écrire »)', async function () {
      await setup({ journal: [exportLine({ Date_instance: '2026-04-09' })] });
      document.querySelector('[data-ih-filter="todo"]').click();
      click(document.querySelector('[data-ih-cell$="|inst"]'));
      click(byId('ih-edit').querySelector('[data-ih-seance-new]'));
      assertEqual(P().state.table.plan.counts.seancesCreees, 1);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
      assertEqual(P().state.table.plan.counts.seancesCreees, 0);
    });

    it('« Créer N séances manquantes » valide toutes les séances d\'un coup (une par instance + date)', async function () {
      const journal = [exportLine({ Date_instance: '2026-04-09' }), exportLine({ id: 2, Projet: 'Projet B', N_OPE: 'OPE-B', Date_instance: '2026-04-09' }), exportLine({ id: 3, Projet: 'Projet C', N_OPE: 'OPE-C', Instance: 'CTO FARE', Date_instance: '2026-05-14' })];
      await setup({ journal, projets: [], lignes: [] });
      const bulk = document.querySelector('[data-ih-seances-all]');
      assertIncludes(bulk.textContent, '2 séances manquantes', '3 projets mais 2 séances (même instance, même jour)');
      click(bulk);
      assertEqual(P().state.table.plan.counts.seancesCreees, 2); assertFalse(!!document.querySelector('[data-ih-seances-all]'));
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
      const a = exportLine({ Instance: 'CTO Institution', Date_instance: '2026-03-05', Projet: 'Projet A', N_OPE: 'OPE-A' });
      const b = exportLine({ Instance: 'CTO Institution', Date_instance: '2026-06-18', Projet: 'Projet B', N_OPE: 'OPE-B' });
      await setup({ journal: [a, b], projets: [projet(), projet({ id: 11, Acronyme: 'PB', Projet: 'Projet B', Ligne_OPE: ['L', 2] })], lignes: [ligne(), ligne({ id: 2, N_OPE: 'OPE-B' })] });
      const cells = () => Array.from(document.querySelectorAll('[data-ih-cell$="|inst"]'));
      assertEqual(cells().length, 2); cells().forEach(td => assertIncludes(td.textContent, '? CTO Institution'));
      click(cells()[0]);
      const panel = byId('ih-edit');
      assertIncludes(panel.querySelector('.ih-edit-added').textContent, 'Ton choix vaut pour 2 projets');
      assertTrue(panel.querySelector('[data-ih-type="insttype"]').compareDocumentPosition(panel.querySelector('[data-ih-inst-newtype]')) & Node.DOCUMENT_POSITION_FOLLOWING, 'la liste des instances de Grist passe avant « créer »');
      const select = panel.querySelector('[data-ih-type="insttype"]');
      select.value = '1'; fire(select, 'change');
      click(panel.querySelector('[data-ih-edit-ok]'));
      assertFalse(cells().some(td => td.textContent.includes('? CTO Institution')), 'les DEUX projets ont reçu le type : plus aucune question');
      const states = P().state.table.rows.map(row => row.inst.state);
      assertDeepEqual(states, ['found', 'create'], 'la séance du 05/03 existe dans Grist ; celle du 18/06 est à créer (un clic), date par date');
    });

    it('01/12/2026 : une instance non résolue est ORANGE et le projet est dans « À régler », jamais dans « Inchangés » ; « Prochaine » y mène', async function () {
      await setup({ journal: [exportLine({ Instance: 'CTO Institution', Date_instance: '2026-03-05' })] });
      const count = f => document.querySelector(`[data-ih-filter="${f}"] .kanban-count`).textContent;
      assertEqual(count('todo'), '1'); assertEqual(count('same'), '0', 'pas dans Inchangés');
      const td = document.querySelector('[data-ih-cell$="|inst"]');
      assertTrue(td.classList.contains('c-open'), 'case orange'); assertIncludes(td.textContent, '? CTO Institution');
      assertIncludes(td.getAttribute('title'), 'À régler');
      assertIncludes(document.querySelector('.ih-tr .ih-pill').textContent, 'À régler');
      assertFalse(byId('ih-next').disabled);
      click(byId('ih-next'));
      assertTrue(td.classList.contains('flash'), '« Prochaine » atteint cette case orange');
    });

    it('« Pas d\'instance pour ce projet » : la case n\'est plus orange, le projet quitte « À régler », Ctrl+Z et « Rattacher quand même » reviennent en arrière', async function () {
      await setup({ journal: [exportLine({ Instance: 'CTO Institution', Date_instance: '2026-03-05' })] });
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
