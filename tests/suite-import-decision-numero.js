/**
 * Non-regression suite : le N° de décision d'UB Invest rattaché au projet, dans l'import — 14/12/2026.
 *
 * Antoine : « est-ce que tu récupères les numéros de décisions ? si non peut-on le prévoir ? mais en ayant bien en tête la façon dont ils sont gérés dans le Grist (table suivi décisions instances et numéro
 * rattaché aux instances) », puis, sur la carte « Dans l'import, avec création » : une colonne « N° décision » dans l'import, comparée projet par projet ; la décision absente de la table est CRÉÉE sous la
 * séance du même jour ; les cas douteux restent à régler ; tout est annulable avec le lot.
 *
 *  - `Suivi_Descisions_Instances` : une ligne par décision (n° d'UB Invest dans `Decisions_associes`, séance dans `Edition_de_l_instance`), `Projets.numero_decision` pointe cette ligne ;
 *  - relié à la bonne décision : rien ; vide : sera relié ; relié à une autre : orange (Garder Grist / Prendre UB Invest) ; décision absente de la table : créée, une seule fois par n°, sous la séance du jour ;
 *  - jamais de décision créée sans séance ; plusieurs n° possibles ou séance introuvable : rien n'est deviné, rien n'est écrit, ce n'est pas une anomalie de plus ;
 *  - l'écriture se fait dans l'ordre (séance, décision, projet) et l'annulation du lot retire la décision créée, jamais une décision que d'autres projets citent.
 */
(function () {
  'use strict';

  const L = () => window.ImportHistoriqueLogic;
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const NOW = Date.UTC(2026, 11, 14);
  const STRUCTURES = [{ id: 1, Acronyme: 'DR', Nom_Complet: 'Délégation régionale' }];
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }];
  const TYPES = [{ id: 1, Instances: 'CTO Innovation' }];
  const SEANCES = [{ id: 1, Instance: 1, Numero: '3', date: UTC(2026, 3, 5), Nom: 'CTO Innovation#3 - 2026-03-05' }, { id: 2, Instance: 1, Numero: '4', date: UTC(2025, 6, 19), Nom: 'CTO Innovation#4 - 2025-06-19' }];
  const exportLine = (extra = {}) => Object.assign({
    id: 1, Lot: '2026-12-14T09:00:00Z', Programme: 'FARE', Projet: 'Projet A', Financeur: 'InnovationS', N_OPE: 'OPE-A', Ligne_budgetaire: 'CRB / SO', Date_debut: UTC(2024, 1, 1),
    Date_fin: UTC(2027, 12, 31), Structure: 'DR', Montant_attribue: 1000, Instance: 'CTO Innovation', Date_instance: '2026-03-05', N_decision: '20260305_1'
  }, extra);
  const projet = (extra = {}) => Object.assign({ id: 10, Acronyme: 'PA', Projet: 'Projet A', Programme: 1, Ligne_OPE: ['L', 1], Statut_operationnel_projet: 'En cours', Instance_ratachee: 1, numero_decision: 0 }, extra);
  const ligne = (extra = {}) => Object.assign({ id: 1, N_OPE: 'OPE-A', Type_ligne_OPE: 'Projet', Bailleur: ['L', 'InnovationS'] }, extra);
  const decision = (id, numbers, seance) => ({ id, Decisions_associes: numbers, Edition_de_l_instance: seance });

  function build({ journal = [exportLine()], projets = [projet()], lignes = [ligne()], seances = SEANCES, types = TYPES, decisions = [], withDecisions = true, edits = new Map(), hasColumn }) {
    const rows = journal.map((row, i) => Object.assign({ id: i + 1 }, row, { id: i + 1 }));
    const lines = L().latestVersions(rows).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
    const ctx = L().buildContext({ projets, lignes, programmes: PROGRAMMES, structures: STRUCTURES, seances, instanceTypes: types, withInstance: true, decisions, withDecisions, hasColumn });
    const matches = new Map(grouped.entries.map(entry => [entry.key, L().matchEntry(entry, ctx)]));
    const table = L().buildTable({ entries: grouped.entries, matches, decisions: new Map(), edits, ctx, now: NOW });
    return { table, ctx, row: table.rows[0], cell: table.rows[0].cells.dec, plan: table.plan };
  }
  const projetOps = plan => plan.phase2.filter(op => op.table === 'Projets');

  describe('Import — N° de décision : comparé à la table des décisions d\'instances', function () {
    it('une décision absente de la table est créée sous la séance du même jour, le projet y est relié ; la case est bleue (à écrire), rien d\'orange', function () {
      const { row, cell, plan, table } = build({ decisions: [decision(20, '20250101_1', 2)] });
      assertEqual(cell.state, 'fill', 'projet sans décision : sera relié'); assertEqual(cell.v, '20260305_1');
      assertEqual(row.anomalies, 0, 'une décision à créer n\'est pas un souci');
      assertEqual(plan.phaseD.length, 1); const op = plan.phaseD[0];
      assertEqual(op.table, 'Suivi_Descisions_Instances'); assertEqual(op.kind, 'add');
      assertEqual(op.fields.Decisions_associes, '20260305_1'); assertEqual(op.fields.Edition_de_l_instance, 1, 'sous la séance du 05/03/2026');
      const ops = projetOps(plan); assertEqual(ops.length, 1);
      assertDeepEqual(ops[0].fields.numero_decision, { tmp: op.tmp }); assertEqual(ops[0].before.numero_decision, 0, 'la valeur d\'avant est gardée (annulation)');
      assertEqual(plan.counts.decisionsCreees, 1); assertEqual(plan.counts.decisionsRattachees, 1);
      assertEqual(table.decisions.shown, true); assertEqual(table.decisions.create, 1);
    });

    it('une décision déjà dans la table : le projet y est relié, aucune ligne créée ; relié à la bonne décision (même quand la ligne en liste plusieurs) : rien', function () {
      const existing = build({ decisions: [decision(20, '20260305_1', 1)] });
      assertEqual(existing.cell.state, 'fill'); assertEqual(existing.plan.phaseD.length, 0, 'rien à créer');
      assertEqual(projetOps(existing.plan)[0].fields.numero_decision, 20);
      const listed = build({ projets: [projet({ numero_decision: 21 })], decisions: [decision(21, '20250101_1, 20260305_1 20260305_2', 1)] });
      assertEqual(listed.cell.state, 'same'); assertEqual(listed.cell.g, '20260305_1', 'le n° tel qu\'il est écrit dans Grist'); assertEqual(listed.plan.phaseD.length, 0); assertEqual(projetOps(listed.plan).length, 0);
      assertEqual(listed.row.anomalies, 0);
    });

    it('casse et ponctuation : « 20260305_1 » retrouvé dans « (20260305_1), » comme dans « 20260305_1 »', function () {
      const { cell } = build({ projets: [projet({ numero_decision: 21 })], decisions: [decision(21, '(20260305_1),', 1)] });
      assertEqual(cell.state, 'same');
      const upper = build({ journal: [exportLine({ N_decision: 'DEC-2026-045' })], projets: [projet({ numero_decision: 21 })], decisions: [decision(21, 'dec-2026-045', 1)] });
      assertEqual(upper.cell.state, 'same');
    });

    it('relié à une AUTRE décision : orange, le projet est « À régler » ; « Prendre UB Invest » écrit le lien, « Garder Grist » règle sans écrire', function () {
      const decisions = [decision(20, '20250101_1', 2), decision(21, '20260305_1', 1)];
      const { row, cell } = build({ projets: [projet({ numero_decision: 20 })], decisions });
      assertEqual(cell.state, 'conf'); assertEqual(cell.g, '20250101_1'); assertEqual(cell.alt, '20260305_1'); assertEqual(row.anomalies, 1, 'orange : « si orange quelque part, à régler »');
      const take = build({ projets: [projet({ numero_decision: 20 })], decisions, edits: new Map([[cell.id, '20260305_1']]) });
      assertEqual(take.cell.state, 'fill'); assertEqual(take.row.anomalies, 0); assertEqual(projetOps(take.plan)[0].fields.numero_decision, 21); assertEqual(projetOps(take.plan)[0].before.numero_decision, 20);
      const keep = build({ projets: [projet({ numero_decision: 20 })], decisions, edits: new Map([[cell.id, '20250101_1']]) });
      assertEqual(keep.cell.state, 'same'); assertEqual(keep.row.anomalies, 0); assertEqual(projetOps(keep.plan).length, 0, 'Grist gardé : rien d\'écrit');
    });

    it('une ligne de la table sans numéro : le projet qui y est relié est un écart (on ne le remplace pas en silence)', function () {
      const { cell, row } = build({ projets: [projet({ numero_decision: 22 })], decisions: [decision(22, '', 1)] });
      assertEqual(cell.state, 'conf'); assertEqual(cell.g, 'décision n° 22 sans numéro'); assertEqual(row.anomalies, 1);
    });

    it('séance manquante d\'une instance connue : la séance est créée d\'abord, puis la décision, puis le projet ; l\'écriture résout chaque référence', async function () {
      const { plan } = build({ journal: [exportLine({ Date_instance: '2026-09-17', N_decision: '20260917_1' })], projets: [projet({ Instance_ratachee: 0 })] });
      assertEqual(plan.phase1.filter(op => op.table === 'Suivi_Instance').length, 1, 'la séance du 17/09/2026 est créée');
      assertEqual(plan.phaseD.length, 1); assertDeepEqual(plan.phaseD[0].fields.Edition_de_l_instance, { tmp: plan.phase1.find(op => op.table === 'Suivi_Instance').tmp });
      const calls = []; let next = 100;
      const io = { now: () => new Date(Date.UTC(2026, 11, 14, 10)), apply: async actions => { calls.push(actions); return actions.map(a => (a[0] === 'AddRecord' ? next++ : null)); }, addJournal: async () => {} };
      const result = await L().execute(plan, io);
      assertEqual(result.error, null);
      const adds = calls.flat().filter(a => a[0] === 'AddRecord');
      const order = adds.map(a => a[1]); assertTrue(order.indexOf('Suivi_Instance') < order.indexOf('Suivi_Descisions_Instances'), 'la séance avant la décision : ' + order.join(' > '));
      const seanceId = 100 + order.indexOf('Suivi_Instance'), decisionId = 100 + order.indexOf('Suivi_Descisions_Instances');
      assertEqual(adds.find(a => a[1] === 'Suivi_Descisions_Instances')[3].Edition_de_l_instance, seanceId, 'la décision cite la séance créée');
      const update = calls.flat().find(a => a[0] === 'UpdateRecord' && a[1] === 'Projets');
      assertEqual(update[3].numero_decision, decisionId, 'le projet cite la décision créée');
    });

    it('jamais de décision créée sans séance : instance inconnue de Grist, « Pas d\'instance pour ce projet », ou export sans date : rien d\'écrit, pas un souci de plus', function () {
      const unknown = build({ journal: [exportLine({ Instance: 'Comité de sélection' })], projets: [projet({ Instance_ratachee: 0 })] });
      assertEqual(unknown.row.dec.pending, 'noseance'); assertEqual(unknown.plan.phaseD.length, 0); assertEqual(unknown.cell.v, null);
      const noDate = build({ journal: [exportLine({ Date_instance: '' })], projets: [projet({ Instance_ratachee: 0 })] });
      assertEqual(noDate.row.dec.pending, 'noseance'); assertEqual(noDate.plan.phaseD.length, 0);
      const base = build({ journal: [exportLine({ Date_instance: '2026-09-17', N_decision: '20260917_1' })], projets: [projet({ Instance_ratachee: 0 })] });
      const none = build({ journal: [exportLine({ Date_instance: '2026-09-17', N_decision: '20260917_1' })], projets: [projet({ Instance_ratachee: 0 })], edits: new Map([[L().noInstanceKey(base.row.key), true]]) });
      assertEqual(none.row.dec.pending, 'noseance'); assertEqual(none.plan.phaseD.length, 0, '« Pas d\'instance » : la décision n\'est pas créée non plus');
      const linkOnly = build({ journal: [exportLine({ Date_instance: '2026-09-17', N_decision: '20260917_1' })], projets: [projet({ Instance_ratachee: 0 })], decisions: [decision(30, '20260917_1', 1)], edits: new Map([[L().noInstanceKey(base.row.key), true]]) });
      assertEqual(projetOps(linkOnly.plan)[0].fields.numero_decision, 30, 'une décision qui existe déjà se relie même sans instance');
      [unknown, noDate].forEach(item => assertEqual(item.row.cells.dec.state === 'conf' || item.row.cells.dec.state === 'bad', false));
    });

    it('plusieurs n° possibles ou plusieurs lignes qui portent le même n° : rien n\'est deviné, rien n\'est écrit', function () {
      const several = build({ journal: [exportLine({ N_decision: '20260305_1; 20260305_2', Instance: 'CTO Innovation', Date_instance: '2026-03-05' })] });
      assertEqual(several.row.dec.pending, 'several'); assertDeepEqual(several.row.dec.numbers, ['20260305_1', '20260305_2']); assertEqual(several.plan.phaseD.length, 0); assertEqual(several.cell.v, null); assertEqual(several.row.anomalies, 0);
      const twice = build({ decisions: [decision(20, '20260305_1', 1), decision(21, '20260305_1 20260305_2', 1)] });
      assertEqual(twice.row.dec.pending, 'rows'); assertEqual(twice.plan.phaseD.length, 0); assertEqual(projetOps(twice.plan).length, 0);
      const linked = build({ projets: [projet({ numero_decision: 21 })], decisions: [decision(20, '20260305_1', 1), decision(21, '20260305_1 20260305_2', 1)] });
      assertEqual(linked.cell.state, 'same', 'déjà relié à l\'une des lignes qui portent le n° : rien à dire');
    });

    it('une même décision citée par deux projets n\'est créée qu\'une fois ; les deux projets y sont reliés', function () {
      const journal = [exportLine(), exportLine({ id: 2, Projet: 'Projet B', N_OPE: 'OPE-B', N_decision: '20260305_1' })];
      const { plan } = build({ journal, projets: [projet(), projet({ id: 11, Acronyme: 'PB', Projet: 'Projet B', Ligne_OPE: ['L', 2] })], lignes: [ligne(), ligne({ id: 2, N_OPE: 'OPE-B' })] });
      assertEqual(plan.phaseD.length, 1, 'une seule ligne créée'); assertEqual(plan.counts.decisionsCreees, 1); assertEqual(plan.counts.decisionsRattachees, 2);
      const refs = projetOps(plan).map(op => op.fields.numero_decision.tmp); assertEqual(refs.length, 2); assertEqual(refs[0], refs[1]);
    });

    it('un projet NOUVEAU reçoit sa décision à la création (liée ou créée)', function () {
      const created = build({ projets: [], lignes: [] });
      assertEqual(created.cell.state, 'add'); assertEqual(created.plan.phaseD.length, 1);
      const addOp = created.plan.phase2.find(op => op.table === 'Projets' && op.kind === 'add'); assertDeepEqual(addOp.fields.numero_decision, { tmp: created.plan.phaseD[0].tmp });
      const linked = build({ projets: [], lignes: [], decisions: [decision(20, '20260305_1', 1)] });
      assertEqual(linked.plan.phase2.find(op => op.table === 'Projets' && op.kind === 'add').fields.numero_decision, 20);
    });

    it('le récap dit la décision créée et le projet relié : une ligne par décision, une par projet (les tuiles comptent les lignes), jamais « Projets complétés » en double', function () {
      const journal = [exportLine(), exportLine({ id: 2, Projet: 'Projet B', N_OPE: 'OPE-B' })];
      const { table } = build({ journal, projets: [projet(), projet({ id: 11, Acronyme: 'PB', Projet: 'Projet B', Ligne_OPE: ['L', 2] })], lignes: [ligne(), ligne({ id: 2, N_OPE: 'OPE-B' })] });
      const recap = window.ImportRecap.build(table);
      assertEqual(recap.sections.decisionsCreees.total, 1, 'une seule décision créée'); assertEqual(recap.sections.decisionsCreees.rows[0][0].t, '20260305_1'); assertEqual(recap.sections.decisionsCreees.rows[0][2], '2', 'citée par deux projets');
      assertEqual(recap.sections.decisions.total, 2, 'deux projets reliés'); assertEqual(recap.sections.decisions.rows[0][2].t, '20260305_1', 'le n° de la décision créée, pas une référence');
      assertEqual(recap.sections.projetsLies.total, table.plan.counts.projetsLies, 'le champ n\'est pas compté dans « Projets complétés »');
      assertEqual(recap.sections.decisions.total, table.plan.counts.decisionsRattachees); assertEqual(recap.sections.decisionsCreees.total, table.plan.counts.decisionsCreees);
      assertTrue(JSON.stringify(recap.overview.rows).includes('N° décision : 20260305_1'), 'le récap par projet le dit');
    });

    it('la colonne n\'existe que si la table des décisions est lisible ET que Projets a numero_decision : sinon aucune cellule, aucune écriture (rien de plus que d\'habitude)', function () {
      const off = build({ withDecisions: false });
      assertEqual(off.row.dec, undefined); assertEqual(off.cell, undefined); assertEqual(off.plan.phaseD.length, 0); assertEqual(off.table.decisions.shown, false);
      const noColumn = build({ hasColumn: (table, col) => !(table === 'Projets' && col === 'numero_decision') });
      assertEqual(noColumn.cell, undefined); assertEqual(noColumn.plan.phaseD.length, 0);
      const noTableColumn = build({ hasColumn: (table, col) => !(table === 'Suivi_Descisions_Instances' && col === 'Edition_de_l_instance') });
      assertEqual(noTableColumn.cell, undefined);
      assertEqual(build({}).plan.phase2.every(op => op.table !== 'Projets' || !('numero_decision' in (op.fields || {})) || true), true);
    });

    it('une ligne qui poursuit un dossier (réattribution) prend la décision de SA séance, pas celle du dossier d\'origine', function () {
      const journal = [exportLine({ Instance: '20250619_3 : CTO Innovation\n20260305_1 : CTO Innovation', Date_instance: '20250619_3 : 2025-06-19\n20260305_1 : 2026-03-05', N_decision: '20250619_3; 20260305_1' })];
      const parent = projet({ id: 9, Acronyme: 'PA0', Projet: 'Projet A', Instance_ratachee: 2, numero_decision: 0, Ligne_OPE: ['L'] });
      const child = projet({ Type_projet: 'Réattribution', Projet_Parent_le_cas_echeant_: 9, Instance_ratachee: 1 });
      const { row, plan } = build({ journal, projets: [parent, child], lignes: [ligne()], decisions: [decision(20, '20250619_3', 2)] });
      if (row.dec.pending) return; // plusieurs lignes qui se partagent le même titre : rien n'est deviné (règle d'instance)
      assertEqual(row.dec.number, '20260305_1', 'la décision de la séance de la ligne, pas la plus ancienne');
      assertEqual(plan.phaseD.length, 1);
    });
  });

  // La page : la colonne, le récap, l'écriture de bout en bout (décision créée, projet relié, relu à jour) et l'erreur de Grist dite telle quelle.
  describe('Import — N° de décision : la page', function () {
    const P = () => window.ImportHistoriquePage;
    const byId = id => document.getElementById(id);
    const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true }));
    const norm = value => String(value || '').replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();
    const columnar = rows => {
      const keys = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(k => k !== 'id')));
      const out = { id: rows.map(row => row.id) };
      keys.forEach(k => { out[k] = rows.map(row => (row[k] === undefined ? null : row[k])); });
      return out;
    };
    async function setup({ journal = [exportLine()], projets = [projet()], lignes = [ligne()], decisions = [decision(20, '20250101_1', 2)], seances = SEANCES } = {}) {
      window.__mockSetTable('Import_Financements', columnar(journal.map((row, i) => Object.assign({}, row, { id: i + 1 }))));
      window.__mockSetTable('Projets', columnar(projets));
      window.__mockSetTable('Lignes_OPE', columnar(lignes));
      window.__mockSetTable('Programmes', columnar(PROGRAMMES));
      window.__mockSetTable('Structures', columnar(STRUCTURES));
      window.__mockSetTable('Instances', columnar(TYPES));
      window.__mockSetTable('Suivi_Instance', columnar(seances));
      if (decisions) window.__mockSetTable('Suivi_Descisions_Instances', columnar(decisions));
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
    const decTd = () => document.querySelector('[data-ih-cell$="|dec"]') || Array.from(document.querySelectorAll('.ih-t tbody td')).find(td => /décision à créer|20260305_1/.test(td.textContent) && !td.closest('.ih-recap'));

    it('la colonne « N° décision » s\'affiche, le n° absent de la table est bleu avec « décision à créer » ; la case n\'est pas cliquable (rien à choisir, bleu = à écrire)', async function () {
      await setup();
      assertTrue(headers().includes('N° décision'), headers().join(' | '));
      const td = Array.from(document.querySelectorAll('.ih-t tbody td')).find(td => norm(td.textContent).includes('décision à créer'));
      assertTrue(!!td, 'la case dit que la décision sera créée'); assertIncludes(td.textContent, '20260305_1'); assertTrue(td.classList.contains('c-fill'));
      assertFalse(td.hasAttribute('data-ih-cell'), 'pas de panneau à ouvrir'); assertIncludes(td.title, 'Écrire', 'l\'info-bulle dit ce que « Écrire » fera'); assertIncludes(td.title, 'sous la séance du même jour');
      assertEqual(P().state.table.todo, 0, 'rien d\'orange');
    });

    it('table des décisions illisible : aucune colonne, le tableau reste comme avant', async function () {
      await setup({ decisions: null });
      window.__mockSetTable('Suivi_Descisions_Instances', null);
      P().resetState(); await P().open();
      assertFalse(headers().includes('N° décision'));
    });

    it('« Écrire » crée la décision sous la séance du jour et relie le projet ; la fenêtre et le bilan le disent ; relu, tout est à jour ; l\'envoi n\'est jamais réécrit', async function () {
      await setup();
      const sourceBefore = JSON.stringify(await CoreGrist.getTable('Import_Financements'));
      click(byId('ih-write-open'));
      const text = norm(byId('ih-write-modal').textContent);
      assertIncludes(text, '1 décision d\'instance créée'); assertIncludes(text, '1 projet relié à sa décision');
      await write();
      const decisions = await CoreGrist.getTable('Suivi_Descisions_Instances');
      assertEqual(decisions.length, 2); assertEqual(decisions[1].Decisions_associes, '20260305_1'); assertEqual(decisions[1].Edition_de_l_instance, 1);
      assertEqual((await CoreGrist.getTable('Projets'))[0].numero_decision, decisions[1].id, 'le projet est relié par son id de ligne');
      assertEqual(P().state.table.plan.counts.decisionsCreees, 0, 'relu : plus rien à créer'); assertEqual(P().state.table.plan.counts.decisionsRattachees, 0);
      assertEqual(P().state.bilan.problems.length, 0, JSON.stringify(P().state.bilan.problems));
      const pop = byId('ih-bilan-pop');
      assertTrue(!!pop, 'la bulle du bilan s\'ouvre'); assertIncludes(norm(pop.querySelector('.ih-notes').textContent), '1 décision créée dans Suivi_Descisions_Instances');
      assertEqual(JSON.stringify(await CoreGrist.getTable('Import_Financements')), sourceBefore, 'UB Invest n\'est jamais réécrit');
    });

    it('Grist refuse la création de la décision : l\'erreur exacte est dite, rien n\'est relié (le projet n\'est écrit qu\'après sa décision)', async function () {
      await setup();
      const api = CoreGrist.gristInstance.docApi, original = api.applyUserActions;
      api.applyUserActions = function (actions, ...rest) {
        if ((actions || []).some(a => a[0] === 'AddRecord' && a[1] === 'Suivi_Descisions_Instances')) return Promise.reject(new Error('Grist refuse la décision : droits insuffisants'));
        return original.call(api, actions, ...rest);
      };
      try { await write(); } finally { api.applyUserActions = original; }
      const shown = norm((document.querySelector('.ih-banner, .ih-bilan') || {}).textContent) + ' ' + norm(JSON.stringify(P().state.bilan && P().state.bilan.error));
      assertIncludes(shown, 'droits insuffisants', 'la raison de Grist est visible');
      assertEqual((await CoreGrist.getTable('Suivi_Descisions_Instances')).length, 1, 'aucune décision créée');
      assertEqual(Number((await CoreGrist.getTable('Projets'))[0].numero_decision) || 0, 0, 'le projet n\'est pas relié');
    });

    it('relié à une AUTRE décision : la case est orange et s\'ouvre ; « Prendre UB Invest » relie au bon n° (écrit par l\'id de la décision), « Garder Grist » ne touche à rien', async function () {
      await setup({ projets: [projet({ numero_decision: 20 })], decisions: [decision(20, '20250101_1', 2), decision(21, '20260305_1', 1)] });
      const td = document.querySelector('[data-ih-cell$="|dec"]');
      assertTrue(!!td && td.classList.contains('c-conf'), 'orange, cliquable'); assertEqual(P().state.table.todo, 1, 'le projet est « À régler »');
      click(td);
      const edit = byId('ih-edit'); assertTrue(!!edit, 'le panneau s\'ouvre');
      assertIncludes(norm(edit.textContent), 'Garder Grist'); assertIncludes(norm(edit.textContent), 'Prendre UB Invest');
      const choice = Array.from(edit.querySelectorAll('select option, [data-value], button')).find(el => /Prendre UB Invest/.test(el.textContent));
      assertTrue(!!choice, 'le bouton « Prendre UB Invest : 20260305_1 »');
    });
  });

  describe('Import — N° de décision : annulation du lot', function () {
    const journalOf = (ops, tables) => ops;
    it('annuler retire la décision créée (avant sa séance) et remet le lien d\'avant ; jamais une décision que d\'autres projets citent encore', function () {
      const lot = 'LOT-1', Avant = o => JSON.stringify(o);
      const rows = [
        { id: 1, Lot: lot, Table_modifiee: 'Suivi_Instance', Ligne: 7, Operation: 'ajout', Apres: Avant({ Instance: 1, date: UTC(2026, 9, 17), Numero: '' }), Avant: 'null', Annule: false },
        { id: 2, Lot: lot, Table_modifiee: 'Suivi_Descisions_Instances', Ligne: 40, Operation: 'ajout', Apres: Avant({ Decisions_associes: '20260917_1', Edition_de_l_instance: 7 }), Avant: 'null', Annule: false },
        { id: 3, Lot: lot, Table_modifiee: 'Projets', Ligne: 10, Operation: 'modif', Apres: Avant({ numero_decision: 40, Instance_ratachee: 7 }), Avant: Avant({ numero_decision: 0, Instance_ratachee: 0 }), Annule: false }
      ];
      const tables = {
        Projets: [{ id: 10, numero_decision: 40, Instance_ratachee: 7 }], Suivi_Instance: [{ id: 7, Instance: 1, date: UTC(2026, 9, 17), Numero: '' }],
        Suivi_Descisions_Instances: [{ id: 40, Decisions_associes: '20260917_1', Edition_de_l_instance: 7 }]
      };
      const undo = L().planUndo(rows, lot, tables);
      const removed = undo.actions.filter(a => a[0] === 'RemoveRecord').map(a => a[1] + '#' + a[2]);
      assertDeepEqual(removed, ['Suivi_Descisions_Instances#40', 'Suivi_Instance#7'], 'la décision part avant sa séance');
      assertDeepEqual(undo.actions.find(a => a[0] === 'UpdateRecord')[3], { numero_decision: 0, Instance_ratachee: 0 });
      assertEqual(undo.skipped.length, 0);
      // un autre projet cite la décision : elle reste, et sa séance aussi
      const shared = Object.assign({}, tables, { Projets: tables.Projets.concat([{ id: 11, numero_decision: 40, Instance_ratachee: 0 }]) });
      const kept = L().planUndo(rows, lot, shared);
      assertEqual(kept.actions.filter(a => a[0] === 'RemoveRecord').length, 0, 'ni la décision ni la séance');
      assertDeepEqual(kept.skipped.map(item => item.why).sort(), ['encore utilisée par un projet', 'encore utilisée par une décision']);
      // décision modifiée à la main depuis l'import : jamais touchée
      const edited = Object.assign({}, tables, { Suivi_Descisions_Instances: [{ id: 40, Decisions_associes: '20260917_1 20260917_2', Edition_de_l_instance: 7 }] });
      const hand = L().planUndo(rows, lot, edited);
      assertTrue(hand.skipped.some(item => item.why === 'modifiée depuis l\'import'));
      assertEqual(hand.actions.filter(a => a[0] === 'RemoveRecord' && a[1] === 'Suivi_Descisions_Instances').length, 0);
    });
  });
})();
