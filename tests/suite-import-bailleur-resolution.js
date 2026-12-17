/**
 * Non-regression suite : un financeur de l'export absent de Grands programmes se règle depuis l'import — 07/12/2026.
 *
 * Antoine (07/12, 10:45) : « 9. c'est qui le truc de MESRI non noté ? » — la fenêtre « Structure · OPE-… » disait en orange « Bailleur — (MESRI : absent de Grands programmes, non noté) », sans dire quoi faire.
 *
 * Deux gestes, tous deux annulables (Ctrl+Z) et valables pour TOUTES les lignes OPE de ce financeur (la casse et les accents ne comptent pas) :
 *  - « Ajouter MESRI » : le grand programme est créé dans la table Grands programmes à « Écrire » (avant les lignes OPE qui le citent, seulement si une ligne écrite le cite), puis noté comme bailleur ;
 *  - « Rattacher à… » : le financeur est reconnu comme un grand programme de Grist ; la correspondance est retenue dans Grands_Programmes.Noms_UB_Invest (reconnue aux imports suivants, sans question).
 * Le lot, annulé, retire le grand programme ajouté (si personne ne l'a modifié ni ne s'en sert) et remet les bailleurs d'avant.
 */
(function () {
  'use strict';

  const L = () => window.ImportHistoriqueLogic;
  const C = () => window.ImportCorrespondances;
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
  const NOW = Date.UTC(2026, 11, 7);
  const STRUCTURES = [{ id: 1, Acronyme: 'DR', Nom_Complet: 'Délégation régionale' }];
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }];
  const GRANDS = [{ id: 1, Nom: 'InnovationS' }, { id: 2, Nom: 'PUI' }, { id: 3, Nom: 'DReaM' }, { id: 5, Nom: 'IdEx' }];
  const exportLine = (extra = {}) => Object.assign({
    id: 1, Lot: '2026-12-07T09:00:00Z', Programme: 'FARE', Projet: 'Mentorat étudiant', Financeur: 'InnovationS', N_OPE: 'OPE-A', Ligne_budgetaire: 'CRB / SO', Date_debut: UTC(2024, 1, 1),
    Date_fin: UTC(2027, 12, 31), Structure: 'DR', Montant_attribue: 1000
  }, extra);
  const projet = (extra = {}) => Object.assign({ id: 10, Acronyme: 'PA', Projet: 'Mentorat étudiant', Programme: 1, Ligne_OPE: ['L', 1], Date_debut_Projet: UTC(2024, 1, 1), Date_de_fin_Projet: UTC(2027, 12, 31), Statut_operationnel_projet: 'En cours' }, extra);
  const ligne = (extra = {}) => Object.assign({ id: 1, N_OPE: 'OPE-A', installe_chez: 1, Type_ligne_OPE: 'Projet' }, extra);

  // Un cas qui ressemble à l'export réel : MESRI finance deux lignes OPE de deux projets (écrit « MESRI » puis « mesri »), ANR une troisième, et un projet à créer est aussi financé par MESRI.
  const JOURNAL = [
    exportLine({ Financeur: 'InnovationS' }),
    exportLine({ id: 2, Financeur: 'MESRI', Ligne_budgetaire: 'CRB / SO 2' }),
    exportLine({ id: 3, Projet: 'Robotique agricole', N_OPE: 'OPE-B', Financeur: 'mesri' }),
    exportLine({ id: 4, Projet: 'Robotique agricole', N_OPE: 'OPE-B', Financeur: 'ANR', Ligne_budgetaire: 'CRB / SO 2' }),
    exportLine({ id: 5, Projet: 'Observatoire du littoral', N_OPE: 'OPE-C', Financeur: 'MESRI' })
  ];
  const PROJETS = [projet(), projet({ id: 11, Acronyme: 'PB', Projet: 'Robotique agricole', Ligne_OPE: ['L', 2] })];
  const LIGNES = [ligne({ Bailleur: ['L', 1], Date_fin_OPE: UTC(2026, 6, 30) }), ligne({ id: 2, N_OPE: 'OPE-B' })]; // OPE-A : la fin d'OPE change, la ligne est donc visible dans « À voir »

  function build({ journal = JOURNAL, projets = PROJETS, lignes = LIGNES, grands = GRANDS, edits = new Map() } = {}) {
    const rows = journal.map((row, i) => Object.assign({ id: i + 1 }, row, { id: i + 1 }));
    const lines = L().latestVersions(rows).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
    const ctx = L().buildContext({ projets, lignes, programmes: PROGRAMMES, structures: STRUCTURES, withBailleur: true, grandsProgrammes: grands });
    const matches = new Map(grouped.entries.map(entry => [entry.key, L().matchEntry(entry, ctx)]));
    const table = L().buildTable({ entries: grouped.entries, matches, decisions: new Map(), edits, ctx, now: NOW });
    return { table, entries: grouped.entries, ctx };
  }
  const rowOf = (table, name) => table.rows.find(row => row.entry.name === name);
  const lineOf = (table, name, ope) => rowOf(table, name).lines.find(line => line.ope === ope);
  const stateOf = (table, name, ope, financeur) => lineOf(table, name, ope).bailleur.names.find(item => item.n === L().normalize(financeur)).state;
  const grandAdds = table => table.plan.phase0.filter(op => op.table === 'Grands_Programmes');
  const opeOp = (table, ope) => table.plan.phase1.find(op => op.table === 'Lignes_OPE' && (op.label === 'OPE ' + ope));
  const addKey = name => L().bailleurAddKey(name);
  const linkKey = name => C().overrideKey('bail', L().normalize(name));

  describe('Import — financeur absent de Grands programmes : les règles', function () {
    it('sans choix : MESRI et ANR sont « absents » (une seule fois chacun, casse ignorée), rien n\'est écrit pour eux, les autres bailleurs s\'écrivent', function () {
      const { table } = build();
      assertEqual(stateOf(table, 'Mentorat étudiant', 'OPE-A', 'MESRI'), 'unknown'); assertEqual(stateOf(table, 'Robotique agricole', 'OPE-B', 'mesri'), 'unknown'); assertEqual(stateOf(table, 'Robotique agricole', 'OPE-B', 'ANR'), 'unknown');
      assertEqual(stateOf(table, 'Mentorat étudiant', 'OPE-A', 'InnovationS'), 'known');
      assertDeepEqual(table.plan.bailleursInconnus.map(L().normalize).sort(), ['anr', 'mesri'], '« MESRI » et « mesri » sont un seul financeur');
      assertEqual(table.plan.bailleursManquants.find(g => L().normalize(g.name) === 'mesri').lignes, 3, 'les trois lignes OPE qui le citent');
      assertEqual(grandAdds(table).length, 0, 'aucun grand programme créé sans choix');
    });

    it('« Ajouter MESRI » : UN grand programme créé pour toutes les lignes (casse ignorée), noté sur la ligne existante, sur celle de l\'autre projet et sur la ligne à créer ; ANR reste absent', function () {
      const { table } = build({ edits: new Map([[addKey('MESRI'), '1']]) });
      const adds = grandAdds(table);
      assertEqual(adds.length, 1, 'un seul ajout, pas un par ligne ni par projet'); assertDeepEqual(adds[0].fields, { Nom: 'MESRI' }); assertEqual(adds[0].tmp, 'grand:mesri');
      assertDeepEqual(opeOp(table, 'OPE-A').fields.Bailleur, ['L', 1, { tmp: 'grand:mesri' }], 'ajouté à InnovationS déjà noté');
      assertDeepEqual(opeOp(table, 'OPE-B').fields.Bailleur, ['L', { tmp: 'grand:mesri' }], 'ANR n\'est pas écrit');
      assertDeepEqual(table.plan.phase1.find(op => op.kind === 'add' && op.fields.N_OPE === 'OPE-C').fields.Bailleur, ['L', { tmp: 'grand:mesri' }], 'la ligne OPE créée le reçoit aussi');
      assertEqual(table.plan.counts.grandsCrees, 1); assertDeepEqual(table.plan.grandsAjoutes, ['MESRI']);
      assertDeepEqual(table.plan.bailleursInconnus, ['ANR'], 'seul ANR reste à régler');
      assertEqual(stateOf(table, 'Mentorat étudiant', 'OPE-A', 'MESRI'), 'add');
    });

    it('le grand programme est créé AVANT les lignes OPE qui le citent (phase 0), et le choix ne change pas l\'ordre des autres écritures', function () {
      const { table } = build({ edits: new Map([[addKey('MESRI'), '1']]) });
      assertEqual(table.plan.phase0.findIndex(op => op.table === 'Grands_Programmes'), 0);
      assertTrue(table.plan.phase1.every(op => op.table !== 'Grands_Programmes'));
    });

    it('un grand programme à ajouter que AUCUNE ligne écrite ne cite n\'est pas créé (projet à régler : programme inconnu)', function () {
      const journal = [exportLine({ Financeur: 'MESRI', Programme: 'Programme inconnu' })];
      const { table } = build({ journal, projets: [projet()], lignes: [ligne()], edits: new Map([[addKey('MESRI'), '1']]) });
      assertEqual(table.todo, 1, 'le projet est à régler : il n\'est pas écrit');
      assertEqual(grandAdds(table).length, 0); assertEqual(table.plan.counts.grandsCrees, 0);
    });

    it('la clé du choix ignore la casse, les accents et les espaces ; un choix périmé (le grand programme existe désormais) n\'ajoute rien en double', function () {
      assertEqual(addKey(' Mésri '), addKey('MESRI'));
      const { table } = build({ grands: GRANDS.concat([{ id: 7, Nom: 'MESRI' }]), edits: new Map([[addKey('MESRI'), '1']]) });
      assertEqual(grandAdds(table).length, 0, 'MESRI est déjà dans la table : aucun doublon');
      assertEqual(stateOf(table, 'Mentorat étudiant', 'OPE-A', 'MESRI'), 'known'); assertDeepEqual(opeOp(table, 'OPE-A').fields.Bailleur, ['L', 1, 7]);
    });

    it('le nom est écrit dans la colonne qui porte les noms de la table (« Nom », ou « Grands_Programmes » quand la table n\'a pas de colonne Nom)', function () {
      const grands = [{ id: 1, Grands_Programmes: 'InnovationS' }, { id: 2, Grands_Programmes: 'PUI' }];
      const { table, ctx } = build({ grands, edits: new Map([[addKey('MESRI'), '1']]) });
      assertEqual(ctx.grands.nameColumn, 'Grands_Programmes'); assertDeepEqual(grandAdds(table)[0].fields, { Grands_Programmes: 'MESRI' });
    });

    it('« Rattacher à PUI » : aucun grand programme créé, MESRI est noté comme PUI (partout, casse ignorée), la correspondance est écrite dans Noms_UB_Invest de PUI, annulable', function () {
      const { table } = build({ edits: new Map([[linkKey('MESRI'), '2']]) });
      assertEqual(grandAdds(table).length, 0);
      assertEqual(stateOf(table, 'Mentorat étudiant', 'OPE-A', 'MESRI'), 'alias'); assertEqual(stateOf(table, 'Robotique agricole', 'OPE-B', 'mesri'), 'alias');
      assertDeepEqual(opeOp(table, 'OPE-A').fields.Bailleur, ['L', 1, 2]); assertDeepEqual(opeOp(table, 'OPE-B').fields.Bailleur, ['L', 2]);
      const co = table.plan.phase1.filter(op => op.table === 'Grands_Programmes');
      assertEqual(co.length, 1); assertEqual(co[0].kind, 'update'); assertEqual(co[0].id, 2); assertDeepEqual(co[0].fields, { Noms_UB_Invest: 'MESRI' }); assertDeepEqual(co[0].before, { Noms_UB_Invest: '' });
      assertTrue(table.plan.neededAliases.includes('Grands_Programmes'), 'la colonne Noms UB Invest sera créée dans Grands programmes');
      assertDeepEqual(table.plan.bailleursInconnus, ['ANR']);
    });

    it('retenue dans Grist (Noms_UB_Invest de PUI) : l\'import suivant ne pose plus la question et n\'écrit plus la correspondance ; un second nom s\'ajoute au premier', function () {
      const retained = GRANDS.map(item => (item.id === 2 ? Object.assign({ Noms_UB_Invest: 'MESRI' }, item) : item));
      const next = build({ grands: retained });
      assertEqual(stateOf(next.table, 'Mentorat étudiant', 'OPE-A', 'MESRI'), 'alias'); assertEqual(next.table.plan.phase1.filter(op => op.table === 'Grands_Programmes').length, 0, 'rien à réécrire');
      assertDeepEqual(opeOp(next.table, 'OPE-A').fields.Bailleur, ['L', 1, 2]);
      const second = build({ grands: retained, edits: new Map([[linkKey('ANR'), '2']]) });
      assertDeepEqual(second.table.plan.phase1.find(op => op.table === 'Grands_Programmes').fields, { Noms_UB_Invest: 'MESRI ; ANR' });
      assertEqual(second.table.plan.bailleursInconnus.length, 0);
    });

    it('« Oublier » (volet Correspondances) : le nom retenu redevient inconnu et sa mention est retirée de la colonne', function () {
      const retained = GRANDS.map(item => (item.id === 2 ? Object.assign({ Noms_UB_Invest: 'MESRI' }, item) : item));
      const { table } = build({ grands: retained, edits: new Map([[linkKey('MESRI'), C().FORGET]]) });
      assertEqual(stateOf(table, 'Mentorat étudiant', 'OPE-A', 'MESRI'), 'unknown');
      const op = table.plan.phase1.find(item => item.table === 'Grands_Programmes');
      assertDeepEqual(op.fields, { Noms_UB_Invest: '' }); assertDeepEqual(op.before, { Noms_UB_Invest: 'MESRI' });
    });

    it('la correspondance « Financeur » est listée dans le volet Correspondances avec sa nature et le grand programme choisi', function () {
      const { table } = build({ edits: new Map([[linkKey('MESRI'), '2']]) });
      const item = table.correspondances.list.find(m => m.kind === 'bail');
      assertEqual(item.kindLabel, 'Financeur'); assertEqual(item.targetLabel, 'PUI'); assertEqual(item.raw, 'MESRI'); assertEqual(item.source, 'modifie');
      assertTrue(item.used >= 2, 'combien de fois le nom revient dans l\'export');
    });

    it('un nom propre ou un acronyme d\'un grand programme est reconnu sans rien décider ; le choix d\'un autre financeur ne touche pas ce rapprochement', function () {
      const { table } = build({ grands: [{ id: 1, Nom: 'InnovationS' }, { id: 4, Nom: 'Programme Mesure', Acronymes: 'MESRI' }] });
      assertEqual(stateOf(table, 'Mentorat étudiant', 'OPE-A', 'MESRI'), 'known');
    });
  });

  describe('Import — financeur absent de Grands programmes : le récapitulatif', function () {
    it('le tableau « Grands programmes ajoutés » nomme MESRI et compte les lignes qui le citent ; le tableau des bailleurs écrit son NOM (jamais un numéro ni « # »)', function () {
      const { table } = build({ edits: new Map([[addKey('MESRI'), '1']]) });
      const recap = window.ImportRecap.build(table);
      assertTrue(recap.order.includes('grandsCrees'), 'section présente : ' + recap.order.join(','));
      const row = recap.sections.grandsCrees.rows[0];
      assertEqual(String(row[1].t || row[1]), 'MESRI'); assertEqual(String(row[2].t || row[2]), '3');
      const bail = JSON.stringify(recap.sections.bailleurs.rows);
      assertIncludes(bail, 'MESRI'); assertFalse(/#\[object|#undefined|#NaN/.test(bail), bail);
      assertEqual(window.ImportRecapUI.SECTION_OF.grandsCrees, 'grandsCrees', 'la tuile ouvre ce tableau');
    });
  });

  describe('Import — financeur absent de Grands programmes : écrire, annuler', function () {
    const run = async table => {
      const actions = [], journal = [];
      let next = 100;
      const result = await L().execute(table.plan, { apply: async chunk => { chunk.forEach(a => actions.push(a)); return chunk.map(() => next++); }, addJournal: async rows => { journal.push(...rows); }, now: () => new Date('2026-12-07T15:00:00Z') });
      return { result, actions, journal: journal.map((item, i) => Object.assign({ id: i + 1 }, item)) };
    };

    it('« Écrire » : le grand programme est ajouté en premier, les lignes OPE le citent par son vrai numéro, le journal garde l\'ajout', async function () {
      const { table } = build({ edits: new Map([[addKey('MESRI'), '1']]) });
      const { result, actions, journal } = await run(table);
      assertEqual(result.error, null);
      assertDeepEqual(actions[0], ['AddRecord', 'Grands_Programmes', null, { Nom: 'MESRI' }], 'créé avant tout le reste');
      const update = actions.find(a => a[0] === 'UpdateRecord' && a[1] === 'Lignes_OPE' && a[2] === 1);
      assertDeepEqual(update[3].Bailleur, ['L', 1, 100], 'le numéro réel du grand programme créé');
      const row = journal.find(item => item.Table_modifiee === 'Grands_Programmes');
      assertEqual(row.Operation, 'ajout'); assertEqual(row.Ligne, 100); assertDeepEqual(JSON.parse(row.Apres), { Nom: 'MESRI' });
    });

    // Grist après l'écriture : les lignes d'avant, complétées par ce que le journal dit avoir écrit (ajouts et modifications).
    const gristAfter = journal => {
      const tables = { Grands_Programmes: GRANDS.map(row => Object.assign({}, row)), Lignes_OPE: LIGNES.map(row => Object.assign({}, row)), Projets: PROJETS.map(row => Object.assign({}, row)), Suivi_Instance: [], Instances: [] };
      journal.forEach(item => {
        const after = JSON.parse(item.Apres || '{}');
        if (item.Operation === 'ajout') (tables[item.Table_modifiee] = tables[item.Table_modifiee] || []).push(Object.assign({ id: item.Ligne }, after));
        else { const target = (tables[item.Table_modifiee] || []).find(r => Number(r.id) === Number(item.Ligne)); if (target) Object.assign(target, after); }
      });
      return tables;
    };

    it('annuler le lot : les bailleurs d\'avant sont remis PUIS le grand programme ajouté est supprimé', async function () {
      const { table } = build({ edits: new Map([[addKey('MESRI'), '1']]) });
      const { result, journal } = await run(table);
      const grist = gristAfter(journal), mesri = grist.Grands_Programmes.find(row => row.Nom === 'MESRI');
      assertTrue(!!mesri && grist.Lignes_OPE.filter(row => (row.Bailleur || []).includes(mesri.id)).length === 3, 'trois lignes OPE citent MESRI après l\'écriture');
      const undo = L().planUndo(journal, result.lot, grist);
      const restore = undo.actions.findIndex(a => a[0] === 'UpdateRecord' && a[1] === 'Lignes_OPE' && a[2] === 1), remove = undo.actions.findIndex(a => a[0] === 'RemoveRecord' && a[1] === 'Grands_Programmes');
      assertTrue(restore >= 0 && remove > restore, 'le bailleur d\'avant est remis avant de supprimer le grand programme : ' + JSON.stringify(undo.actions) + JSON.stringify(undo.skipped.map(i => i.why)));
      assertDeepEqual(undo.actions[restore][3].Bailleur, ['L', 1]); assertDeepEqual(undo.actions[remove], ['RemoveRecord', 'Grands_Programmes', mesri.id]);
      assertFalse(undo.skipped.some(item => item.row.Table_modifiee === 'Grands_Programmes'), 'le grand programme est bien supprimé : ' + JSON.stringify(undo.skipped.map(i => i.why)));
    });

    it('annuler : le grand programme n\'est PAS supprimé si une autre ligne OPE (hors lot) s\'en sert, ni s\'il a été modifié depuis ; la raison est dite', async function () {
      const { table } = build({ edits: new Map([[addKey('MESRI'), '1']]) });
      const { result, journal } = await run(table);
      const used = gristAfter(journal), mesri = used.Grands_Programmes.find(row => row.Nom === 'MESRI');
      used.Lignes_OPE.push({ id: 50, N_OPE: 'OPE-X', Bailleur: ['L', mesri.id] });
      const blocked = L().planUndo(journal, result.lot, used);
      assertFalse(blocked.actions.some(a => a[0] === 'RemoveRecord' && a[1] === 'Grands_Programmes'));
      assertTrue(blocked.skipped.some(item => item.row.Table_modifiee === 'Grands_Programmes' && /encore utilisé/.test(item.why)), JSON.stringify(blocked.skipped.map(item => item.why)));
      const renamed = gristAfter(journal); renamed.Grands_Programmes.find(row => row.Nom === 'MESRI').Nom = 'MESRI (ministère)';
      const changed = L().planUndo(journal, result.lot, renamed);
      assertFalse(changed.actions.some(a => a[0] === 'RemoveRecord' && a[1] === 'Grands_Programmes'));
      assertTrue(changed.skipped.some(item => item.row.Table_modifiee === 'Grands_Programmes' && /modifiée/.test(item.why)));
    });

    it('annuler un rattachement : la colonne Noms_UB_Invest de PUI retrouve sa valeur d\'avant (la table Grands programmes est relue pour l\'annulation)', async function () {
      const { table } = build({ edits: new Map([[linkKey('MESRI'), '2']]) });
      const { result, journal } = await run(table);
      const undo = L().planUndo(journal, result.lot, gristAfter(journal));
      assertDeepEqual(undo.actions.find(a => a[1] === 'Grands_Programmes'), ['UpdateRecord', 'Grands_Programmes', 2, { Noms_UB_Invest: '' }]);
    });
  });

  describe('Import — financeur absent de Grands programmes : la fenêtre de la case', function () {
    async function setup({ lignes = LIGNES, grands = GRANDS, journal = JOURNAL, projets = PROJETS } = {}) {
      window.__mockSetTable('Import_Financements', columnar(journal.map((row, i) => Object.assign({}, row, { id: i + 1 }))));
      window.__mockSetTable('Projets', columnar(projets));
      window.__mockSetTable('Lignes_OPE', columnar(lignes));
      window.__mockSetTable('Programmes', columnar(PROGRAMMES));
      window.__mockSetTable('Structures', columnar(STRUCTURES));
      window.__mockSetTable('Grands_Programmes', columnar(grands));
      window.SubNav.wire(); window.DashboardPage.setBailleurs('both'); // les lignes MESRI / IdEx de ce jeu ne doivent pas être masquées par le filtre Financeur du sous-header
      P().resetState();
      await P().open();
    }
    const calls = type => window.__TEST_CALLS__.filter(call => call.type === type);
    const lineA = () => P().state.table.rows.find(row => row.entry.name === 'Mentorat étudiant').lines.find(line => line.ope === 'OPE-A');
    const openPanel = () => { const el = document.querySelector(`[data-ih-cell="${lineA().cell.id}"]`); assertTrue(!!el, 'case de la ligne OPE-A introuvable : ' + lineA().cell.id + ' parmi ' + Array.from(document.querySelectorAll('[data-ih-cell]')).map(e => e.getAttribute('data-ih-cell')).slice(0, 8).join(' ; ') + ' | filtre ' + P().state.filter + ' | lignes ' + P().state.table.rows.map(r => r.entry.name + ':' + r.state + ':' + r.lines.map(l => l.ope + '/' + l.state).join(',')).join(' ; ')); el.click(); return byId('ih-edit'); };
    async function write() {
      click(byId('ih-write-open'));
      window.__TEST_CALLS__.length = 0;
      const box = byId('ih-ack'); box.checked = true; fire(box, 'change');
      click(byId('ih-write'));
      await waitFor(() => document.querySelector('.ih-banner'), 'résultat de l\'écriture');
    }

    it('la fenêtre dit QUI manque, sur combien de lignes, et propose deux gestes (plus de parenthèse orange sans issue) ; boutons de trois mots au plus', async function () {
      await setup();
      const panel = openPanel(), box = panel.querySelector('.ih-edit-bail');
      assertTrue(!!box, 'le bloc du financeur absent est dans la fenêtre : ' + panel.textContent.replace(/\s+/g, ' ').slice(0, 400) + ' / names=' + JSON.stringify(lineA().bailleur.names) + ' on=' + lineA().bailleur.on);
      const sentence = box.querySelector('.ih-edit-problem').textContent.replace(/\s+/g, ' ');
      assertIncludes(sentence, 'MESRI n\'est pas dans les Grands programmes'); assertIncludes(sentence, '3 lignes OPE', 'MESRI revient sur OPE-A, OPE-B et OPE-C');
      const add = box.querySelector('[data-ih-bail-add]'), pick = box.querySelector('select[data-ih-bail-set]');
      assertEqual(add.textContent.trim(), 'Ajouter MESRI'); assertTrue(add.textContent.trim().split(/\s+/).length <= 3);
      assertEqual(pick.options[0].textContent, 'Rattacher à…'); assertEqual(Array.from(pick.options).slice(1).map(o => o.textContent).join(','), 'InnovationS,PUI,DReaM,IdEx', 'les grands programmes de Grist, sans celui qui n\'existe pas');
      assertFalse(!!panel.querySelector('.ih-warn-inline'), 'plus de mention orange dans le fait « Bailleur »');
    });

    it('« Ajouter MESRI » : la phrase devient « sera ajouté… » (bleu, avec Annuler), la puce est notée à écrire, ANR reste signalé ; « Écrire » crée le grand programme et note le bailleur sur les 3 lignes', async function () {
      await setup({ journal: JOURNAL.concat([exportLine({ id: 6, Projet: 'Robotique agricole', N_OPE: 'OPE-B', Financeur: 'DReaM', Ligne_budgetaire: 'CRB / SO 3' })]) });
      openPanel().querySelector('[data-ih-bail-add]').click();
      const done = byId('ih-edit').querySelector('.ih-edit-bail');
      assertEqual(done.tagName, 'P'); assertIncludes(done.textContent.replace(/\s+/g, ' '), 'MESRI sera ajouté aux Grands programmes à « Écrire », puis noté sur 3 lignes OPE'); assertTrue(!!done.querySelector('[data-ih-bail-undo]'));
      assertEqual(P().state.table.plan.counts.grandsCrees, 1);
      const tag = document.querySelector('.ih-ln .ih-bail.is-fill'); assertTrue(!!tag, 'la puce du bailleur est « à écrire » (liseré bleu)');
      assertFalse(Array.from(document.querySelectorAll('.ih-ln .ih-bail')).some(el => /MESRI \?/.test(el.textContent)), 'plus aucune puce « MESRI ? » : seul ANR reste signalé');
      assertTrue(Array.from(document.querySelectorAll('.ih-ln .ih-bail.is-unknown')).every(el => /ANR \?/.test(el.textContent)), 'les puces orange restantes sont celles d\'ANR');
      click(byId('ih-write-open'));
      assertIncludes(byId('ih-write-modal').textContent.replace(/\s+/g, ' '), '1 grand programme ajouté');
      await write();
      const added = calls('AddRecord').filter(call => call.table === 'Grands_Programmes');
      assertEqual(added.length, 1, 'un seul grand programme créé'); assertEqual(added[0].fields ? added[0].fields.Nom : added[0].values && added[0].values.Nom, 'MESRI');
      const grands = await CoreGrist.getTable('Grands_Programmes'), mesri = grands.find(row => row.Nom === 'MESRI');
      assertTrue(!!mesri, 'MESRI est dans la table Grands programmes');
      const lignes = await CoreGrist.getTable('Lignes_OPE');
      assertDeepEqual(lignes.find(row => row.id === 1).Bailleur, ['L', 1, mesri.id]); assertDeepEqual(lignes.find(row => row.id === 2).Bailleur.slice(0, 1), ['L']); assertTrue(lignes.find(row => row.id === 2).Bailleur.includes(mesri.id));
      assertTrue(lignes.some(row => row.N_OPE === 'OPE-C' && (row.Bailleur || []).includes(mesri.id)), 'la ligne OPE créée le cite aussi');
      assertEqual(P().state.bilan.problems.filter(p => /MESRI/.test(JSON.stringify(p))).length, 0, 'MESRI n\'est plus un problème');
      assertEqual(stateOfPage('MESRI'), 'known', 'relu : MESRI est maintenant un grand programme de Grist');
    });

    function stateOfPage(name) { const line = lineA(); const item = line && line.bailleur.names.find(n => n.n === L().normalize(name)); return item ? item.state : null; }

    it('« Rattacher à… » PUI : la phrase dit « sera noté comme PUI… retenu » ; « Annuler » rétablit la question ; « Écrire » note PUI et retient « MESRI » dans la colonne Noms UB Invest (créée dans Grands programmes)', async function () {
      await setup();
      const select = openPanel().querySelector('select[data-ih-bail-set]');
      select.value = '2'; fire(select, 'change');
      const done = byId('ih-edit').querySelector('.ih-edit-bail');
      assertIncludes(done.textContent.replace(/\s+/g, ' '), 'MESRI sera noté comme PUI sur 3 lignes OPE, et retenu pour les imports suivants');
      assertEqual(P().state.table.plan.counts.grandsCrees, 0);
      // Annuler le choix : la question revient.
      done.querySelector('[data-ih-bail-undo]').click();
      assertTrue(!!byId('ih-edit').querySelector('.ih-edit-bail [data-ih-bail-add]'), 'la question est reposée');
      // Un choix en remplace un autre : « Ajouter » puis « Rattacher » ne laissent que le dernier.
      byId('ih-edit').querySelector('[data-ih-bail-add]').click();
      assertTrue(P().state.edits.has(L().bailleurAddKey('MESRI')));
      byId('ih-edit').querySelector('[data-ih-bail-undo]').click();
      const sel3 = byId('ih-edit').querySelector('select[data-ih-bail-set]'); sel3.value = '2'; fire(sel3, 'change');
      assertFalse(P().state.edits.has(L().bailleurAddKey('MESRI')), 'le choix « Ajouter » est remplacé'); assertTrue(P().state.edits.has(linkKey('MESRI')));
      await write();
      assertTrue(calls('AddColumn').some(call => call.table === 'Grands_Programmes' && call.colId === 'Noms_UB_Invest'), 'la colonne des correspondances est créée dans Grands programmes');
      assertEqual(calls('AddRecord').filter(call => call.table === 'Grands_Programmes').length, 0, 'aucun grand programme créé');
      const grands = await CoreGrist.getTable('Grands_Programmes');
      assertEqual(grands.find(row => row.id === 2).Noms_UB_Invest, 'MESRI');
      assertDeepEqual((await CoreGrist.getTable('Lignes_OPE')).find(row => row.id === 1).Bailleur, ['L', 1, 2]);
      assertEqual(P().state.table.plan.phase1.filter(op => op.table === 'Grands_Programmes').length, 0, 'relu : la correspondance est retenue, rien à réécrire');
      assertEqual(stateOfPage('MESRI'), 'alias');
    });

    it('une ligne dont le seul souci est ce financeur est « inchangée » (donc hors de « À voir ») : la recherche par son nom la retrouve et on peut la régler', async function () {
      // La ligne porte déjà son montant (1000), ses dates et sa ligne budgétaire : « Écrire » n'a rien à écrire pour ce projet. (Avec un montant à écrire, le projet « inchangé » reste dans « Tous » : audit M8, 17/12/2026.)
      await setup({ journal: [exportLine({ Financeur: 'MESRI' })], projets: [projet()], lignes: [ligne({ Montant_attribue: 1000, Date_fin_OPE: UTC(2027, 12, 31), Date_ouverture_OPE: UTC(2024, 1, 1), Ligne_Budgetaire_IGEO: 'CRB / SO' })] });
      assertEqual(P().state.table.rows[0].state, 'same'); assertEqual((P().state.table.rows[0].writes || []).length, 0, 'rien à écrire'); assertEqual(document.querySelector('.ih-ln .ih-bail'), null, 'la ligne n\'est pas dans le tableau « À voir »');
      const search = byId('ih-search'); search.value = 'mesri'; fire(search, 'input');
      const tag = document.querySelector('.ih-ln .ih-bail.is-unknown');
      assertTrue(!!tag && /MESRI \?/.test(tag.textContent), 'la recherche affiche la ligne et sa puce « MESRI ? »');
      document.querySelector(`[data-ih-cell="${P().state.table.rows[0].lines[0].cell.id}"]`).click();
      assertTrue(!!byId('ih-edit').querySelector('[data-ih-bail-add]'), 'la fenêtre propose d\'ajouter MESRI');
    });

    it('un financeur de Grands programmes ne pose aucune question : pas de bloc dans la fenêtre', async function () {
      await setup({ journal: [exportLine({ Financeur: 'IdEx' })], projets: [projet()], lignes: [ligne()] });
      assertEqual(openPanel().querySelector('.ih-edit-bail'), null);
    });
  });
})();
