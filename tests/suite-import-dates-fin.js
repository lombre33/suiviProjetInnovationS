/**
 * Non-regression suite : les dates de début, d'ouverture et de fin dans l'import UB Invest — 07/12/2026.
 *
 * Antoine, règle définitive (après deux essais « pas clairs du tout ») : « date début projet (opérationnel) : on s'en contre-fout, jamais traité par notre widget ; date début : récupérer sur
 * l'instance ; date ouverture OPE : stockée dans la table OPE ». Et pour la fin : « Date_de_fin_Projet : on ne la prend pas en compte ; la fin de l'OPE, via UB Invest ; Date_limite_financement :
 * saisie dans la fiche projet, jamais touchée. L'import ne doit toucher QUE la fin d'OPE. »
 *
 *  - jamais lues ni écrites : `Projets.Date_debut_Projet`, `Projets.Date_de_fin_Projet` et `Projets.Date_limite_financement`, quel que soit le projet (créé ou de Grist) ou le choix fait ;
 *  - « Début (instance) » : la date de la séance d'instance rattachée au projet, une information (ni case à cliquer, ni fenêtre de choix, ni écart orange) ;
 *  - « Ouverture OPE » : la date d'ouverture de l'OPE dans UB Invest, écrite dans `Lignes_OPE.Date_ouverture_OPE` (colonne créée par le widget), colonne facultative ;
 *  - « Fin OPE » : la fin d'UB Invest en face de `Lignes_OPE.Date_fin_OPE` de Grist, une information, écrite sur la ligne OPE ;
 *  - chaque en-tête et chaque libellé dit de quelle date il parle : « Début (instance) », « Ouverture OPE », « Fin OPE ».
 */
(function () {
  'use strict';

  const L = () => window.ImportHistoriqueLogic;
  const P = () => window.ImportHistoriquePage;
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const NOW = Date.UTC(2026, 11, 7);
  const byId = id => document.getElementById(id);
  const norm = text => String(text).replace(/\s+/g, ' ').trim();
  const NEVER = ['Date_debut_Projet', 'Date_de_fin_Projet', 'Date_limite_financement'];
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }];
  const STRUCTURES = [{ id: 1, Acronyme: 'DR', Nom_Complet: 'Délégation régionale' }];

  const exportLine = (extra = {}) => Object.assign({
    id: 1, Lot: '2026-12-07T09:00:00Z', Programme: 'FARE', Projet: 'Projet A', Financeur: 'InnovationS', N_OPE: 'OPE-A', Ligne_budgetaire: 'CRB / SO', Date_debut: UTC(2024, 1, 1),
    Date_fin: UTC(2028, 12, 31), Structure: 'DR', Montant_attribue: 1000
  }, extra);
  // Le projet de Grist porte une fin opérationnelle et une date limite de financement qui diffèrent de la fin de l'OPE d'UB Invest (renouvellement) : l'import n'y touche pas.
  const projet = (extra = {}) => Object.assign({ id: 10, Acronyme: 'PA', Projet: 'Projet A', Programme: 1, Ligne_OPE: ['L', 1], Date_debut_Projet: UTC(2023, 6, 1), Date_de_fin_Projet: UTC(2026, 3, 31),
    Date_limite_financement: UTC(2029, 6, 30), Statut_operationnel_projet: 'en cours' }, extra);
  const ligne = (extra = {}) => Object.assign({ id: 1, N_OPE: 'OPE-A', installe_chez: 1, Date_fin_OPE: UTC(2027, 12, 31) }, extra);

  function build({ journal = [exportLine()], projets = [projet()], lignes = [ligne()], edits, decisions = new Map() } = {}) {
    const rows = journal.map((row, i) => Object.assign({}, row, { id: i + 1 }));
    const lines = L().latestVersions(rows).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
    const ctx = L().buildContext({ projets, lignes, programmes: PROGRAMMES, structures: STRUCTURES, withAmounts: true });
    const matches = new Map(grouped.entries.map(entry => [entry.key, L().matchEntry(entry, ctx)]));
    const table = L().buildTable({ entries: grouped.entries, matches, decisions, edits: edits || new Map(), ctx, now: NOW });
    return { table, row: table.rows[0], ctx };
  }
  const allOps = table => [].concat(table.plan.phase0 || [], table.plan.phase1 || [], table.plan.phase2 || []);
  const neverWritten = table => allOps(table).filter(op => op.table === 'Projets').flatMap(op => NEVER.filter(col => col in (op.fields || {}) || col in (op.before || {})));
  // Toutes les façons de régler le projet : rien, une correction à la main (plus aucun choix de date : le début est celui de l'instance).
  const scenarios = key => ({
    'rien décidé': new Map(),
    'acronyme saisi à la main': new Map([[key + '|acr', 'PA2']])
  });
  const opesLigne = table => allOps(table).filter(op => op.table === 'Lignes_OPE');

  describe('Import — dates de fin : l\'import ne touche que la fin de l\'OPE', function () {
    it('un projet de Grist : aucune des trois dates de Projets n\'est écrite (ni Date_debut_Projet, ni Date_de_fin_Projet, ni Date_limite_financement), quel que soit le choix', function () {
      const key = build({ edits: new Map() }).row.key;
      Object.entries(scenarios(key)).forEach(([name, edits]) => {
        const { table } = build({ edits });
        assertTrue(allOps(table).length > 0, name + ' : le plan n\'est pas vide (sinon le test ne prouverait rien)');
        assertDeepEqual(neverWritten(table), [], name);
      });
    });

    it('un projet de Grist dont les deux dates sont vides : elles restent vides, début compris (l\'import ne les « complète » pas)', function () {
      const empty = { Date_debut_Projet: null, Date_de_fin_Projet: null, Date_limite_financement: null };
      const key = build({ projets: [projet(empty)], edits: new Map() }).row.key;
      Object.entries(scenarios(key)).forEach(([name, edits]) => {
        const { table } = build({ projets: [projet(empty)], edits });
        assertTrue(allOps(table).length > 0, name + ' : le plan n\'est pas vide');
        assertDeepEqual(neverWritten(table), [], name);
      });
    });

    it('un projet créé par l\'import : ni début opérationnel, ni fin opérationnelle, ni date limite de financement (même quand l\'export donne des dates)', function () {
      const { table, row } = build({ projets: [], lignes: [] });
      assertEqual(row.state, 'add');
      const created = table.plan.phase2.find(op => op.table === 'Projets' && op.kind === 'add');
      assertTrue(!!created, 'le projet est bien créé');
      assertFalse('Date_debut_Projet' in created.fields, 'le début du projet est celui de l\'instance : Date_debut_Projet n\'est jamais écrite');
      assertDeepEqual(neverWritten(table), []);
    });

    it('le filet de sécurité : même poussées par un autre chemin, ces deux dates sont retirées de toute écriture sur Projets (et seulement elles)', function () {
      const ctx = L().buildContext({ projets: [projet()], lignes: [ligne()], programmes: PROGRAMMES, structures: STRUCTURES, withAmounts: true });
      assertDeepEqual(L().NEVER_WRITTEN.Projets, NEVER);
      const out = L().writable(ctx, 'Projets', { Date_de_fin_Projet: 1, Date_limite_financement: 2, Date_debut_Projet: 3, Acronyme: 'PA2' });
      assertDeepEqual(Object.keys(out), ['Acronyme'], 'les trois dates sont retirées, le reste passe');
    });

    it('la fin de l\'OPE, elle, est toujours écrite sur la ligne OPE (la plus tardive des lignes de financement d\'UB Invest)', function () {
      const { table } = build();
      const update = table.plan.phase1.find(op => op.table === 'Lignes_OPE' && op.kind === 'update' && op.id === 1);
      assertTrue(!!update, 'la fin de l\'export (31/12/2028) diffère de celle de Grist (31/12/2027)');
      assertEqual(update.fields.Date_fin_OPE, UTC(2028, 12, 31)); assertEqual(update.before.Date_fin_OPE, UTC(2027, 12, 31), 'l\'ancienne fin est gardée pour annuler');
    });

    it('la case « Fin OPE » : la fin d\'UB Invest en face de celle de Grist, la date limite à voir ; une information, jamais un écart à régler', function () {
      const { row } = build();
      const end = row.cells.end;
      assertEqual(end.kind, 'end'); assertTrue(end.info, 'une information');
      assertEqual(end.e, '2028-12-31', 'fin de l\'OPE dans UB Invest'); assertEqual(end.g, '2027-12-31', 'fin de l\'OPE dans Grist (Lignes_OPE.Date_fin_OPE), pas la fin opérationnelle du projet (31/03/2026)');
      assertEqual(end.v, '2028-12-31'); assertEqual(end.state, 'same'); assertTrue(end.differs);
      assertEqual(end.limit, '2029-06-30', 'la date limite de financement de la fiche projet, à part');
      assertEqual(row.anomalies, 0, 'la fin de l\'OPE ne bloque rien, le début (instance) non plus : plus aucune date à régler');
    });

    it('plusieurs OPE : la fin de Grist est la plus tardive de leurs fins ; sans fin d\'OPE dans Grist, rien n\'est comparé', function () {
      const two = build({ projets: [projet({ Ligne_OPE: ['L', 1, 2] })], lignes: [ligne(), ligne({ id: 2, N_OPE: 'OPE-B', Date_fin_OPE: UTC(2028, 6, 30) })] });
      assertEqual(two.row.cells.end.g, '2028-06-30');
      const none = build({ lignes: [ligne({ Date_fin_OPE: null })] });
      assertEqual(none.row.cells.end.g, null); assertEqual(none.row.cells.end.differs, false); assertEqual(none.row.cells.end.v, '2028-12-31');
    });

    it('une date limite de financement différente de la fin de l\'OPE n\'est pas un écart : renouvellement normal', function () {
      const { row } = build({ lignes: [ligne({ Date_fin_OPE: UTC(2028, 12, 31) })] });
      assertEqual(row.cells.end.differs, false, 'même fin d\'OPE des deux côtés');
      assertEqual(row.cells.end.limit, '2029-06-30', 'la date limite (30/06/2029) diffère de la fin de l\'OPE, c\'est normal : elle est seulement montrée');
    });
  });

  describe('Import — début et ouverture : le début est l\'instance, l\'ouverture est stockée dans la ligne OPE', function () {
    const SEANCES = [{ id: 1, Instance: 1, Numero: '3', date: UTC(2026, 3, 5), Nom: 'CTO Innovation#3 - 2026-03-05' }];
    const TYPES = [{ id: 1, Instances: 'CTO Innovation' }];
    function buildWith({ journal = [exportLine()], projets = [projet()], lignes = [ligne()], withInstance = false } = {}) {
      const rows = journal.map((row, i) => Object.assign({}, row, { id: i + 1 }));
      const lines = L().latestVersions(rows).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
      const ctx = L().buildContext({ projets, lignes, programmes: PROGRAMMES, structures: STRUCTURES, withAmounts: true, seances: SEANCES, instanceTypes: TYPES, withInstance });
      const matches = new Map(grouped.entries.map(entry => [entry.key, L().matchEntry(entry, ctx)]));
      const table = L().buildTable({ entries: grouped.entries, matches, decisions: new Map(), edits: new Map(), ctx, now: NOW });
      return { table, row: table.rows[0], ctx };
    }

    it('Date_debut_Projet n\'est ni lue, ni comparée, ni proposée, ni écrite : la même ligne d\'export donne le même résultat quel que soit le début opérationnel de Grist', function () {
      const shapes = [null, UTC(2020, 1, 1), UTC(2024, 1, 1)].map(Date_debut_Projet => { const { table, row } = buildWith({ projets: [projet({ Date_debut_Projet })] }); return { row, table }; });
      shapes.forEach(({ row, table }) => {
        assertTrue(row.cells.start.info, 'une information'); assertEqual(row.cells.start.v, null, 'sans instance, aucune date : ni Date_debut_Projet ni la création de l\'OPE ne la remplacent');
        assertEqual(row.cells.start.state, 'empty'); assertEqual(row.anomalies, 0); assertEqual(row.state, 'mod', 'la fin et l\'ouverture de l\'OPE sont à écrire sur la ligne OPE, pas un écart de début');
        assertDeepEqual(neverWritten(table), []);
      });
      assertDeepEqual(shapes.map(({ table }) => allOps(table).length), [allOps(shapes[0].table).length, allOps(shapes[0].table).length, allOps(shapes[0].table).length], 'le même nombre d\'actions pour les trois');
    });

    it('le début est la date de la séance d\'instance rattachée au projet, pas la création de l\'OPE ni la date de Projets ; sans choix, sans fenêtre', function () {
      const { row } = buildWith({ journal: [exportLine({ Date_debut: UTC(2024, 6, 1), Instance: 'CTO Innovation', Date_instance: '2026-03-05' })], projets: [projet({ Instance_ratachee: 1, Date_debut_Projet: UTC(2020, 1, 1) })], withInstance: true });
      assertEqual(row.cells.start.v, '2026-03-05', 'la date de CTO Innovation #3');
      assertTrue(row.cells.start.info); assertEqual(row.cells.start.state, 'same'); assertEqual(row.anomalies, 0);
      assertEqual(row.cells.start.instance, row.cells.inst.v, 'et la case dit de quelle instance il s\'agit');
      const changed = buildWith({ journal: [exportLine({ Instance: 'CTO Innovation', Date_instance: '2026-03-05' })], projets: [projet({ Instance_ratachee: null })], withInstance: true });
      assertEqual(changed.row.cells.start.v, '2026-03-05', 'sans séance rattachée dans Grist : celle de l\'export, qui sera rattachée');
      const none = buildWith({ journal: [exportLine({ Instance: '', Date_instance: '' })], projets: [projet({ Instance_ratachee: null })], withInstance: true });
      assertEqual(none.row.cells.start.v, null, 'aucune instance : aucun début');
    });

    it('l\'ouverture de l\'OPE est écrite dans Lignes_OPE.Date_ouverture_OPE (colonne créée par le widget) : la plus ancienne « Date début » des lignes de financement du N° OPE', function () {
      const column = L().AMOUNT_COLUMNS.find(col => col.id === 'Date_ouverture_OPE');
      assertTrue(!!column, 'la colonne fait partie de celles que le widget crée'); assertEqual(column.type, 'Date'); assertEqual(column.label, 'Date d\'ouverture de l\'OPE');
      const journal = [exportLine(), exportLine({ Financeur: 'IDEX', Ligne_budgetaire: 'CRB / SO bis', Date_debut: UTC(2023, 6, 1) })];
      const { table, row } = buildWith({ journal });
      const update = table.plan.phase1.find(op => op.table === 'Lignes_OPE' && op.kind === 'update' && op.id === 1);
      assertEqual(update.fields.Date_ouverture_OPE, UTC(2023, 6, 1), 'la plus ancienne des deux lignes'); assertEqual(update.before.Date_ouverture_OPE, null, 'rien avant dans Grist');
      assertDeepEqual(row.lines[0].opening, { e: '2023-06-01', g: null });
      const same = buildWith({ journal, lignes: [ligne({ Date_ouverture_OPE: UTC(2023, 6, 1) })] });
      assertFalse(allOps(same.table).some(op => op.table === 'Lignes_OPE' && op.fields && 'Date_ouverture_OPE' in op.fields), 'déjà la bonne date : rien à réécrire');
      const moved = buildWith({ journal, lignes: [ligne({ Date_ouverture_OPE: UTC(2022, 1, 1) })] });
      assertEqual(moved.table.plan.phase1.find(op => op.table === 'Lignes_OPE' && op.id === 1).before.Date_ouverture_OPE, UTC(2022, 1, 1), 'l\'ancienne ouverture est gardée pour annuler');
    });
  });

  describe('Import — dates : chaque en-tête dit de quelle date il parle', function () {
    const columnar = rows => {
      const keys = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(k => k !== 'id')));
      const out = { id: rows.map(row => row.id) };
      keys.forEach(k => { out[k] = rows.map(row => (row[k] === undefined ? null : row[k])); });
      return out;
    };
    async function setup(stored) {
      window.__mockSetTable('Import_Financements', columnar([Object.assign({}, exportLine(), { id: 1 })]));
      window.__mockSetTable('Projets', columnar([projet()]));
      window.__mockSetTable('Lignes_OPE', columnar([ligne()]));
      window.__mockSetTable('Programmes', columnar(PROGRAMMES)); window.__mockSetTable('Structures', columnar(STRUCTURES));
      try { localStorage.removeItem('suiviProjetInnovationS:importColonnes'); } catch (err) { /* sans copie locale */ }
      if (stored) { try { localStorage.setItem('suiviProjetInnovationS:importColonnes', JSON.stringify(stored)); } catch (err) { /* sans copie locale */ } }
      P().resetState({ keepColumns: !!stored });
      await P().open();
    }
    const head = text => Array.from(document.querySelectorAll('.ih-t th')).find(th => th.textContent.trim() === text);

    it('« Début (instance) » et « Fin OPE » : le titre dit la date ; aucun autre nom de date (ni « Début projet », ni « OPE créée ») dans le tableau', async function () {
      await setup();
      assertTrue(!!head('Début (instance)'), 'ni « Début » seul'); assertTrue(!!head('Fin OPE'), 'ni « Fin » seul');
      assertEqual(head('Début'), undefined); assertEqual(head('Fin'), undefined); assertEqual(head('Début projet'), undefined); assertEqual(head('Fin de l\'OPE'), undefined);
      assertIncludes(head('Début (instance)').title, 'séance d\'instance rattachée'); assertIncludes(head('Début (instance)').title, 'Date_debut_Projet');
      assertIncludes(head('Fin OPE').title, 'date limite de financement'); assertIncludes(head('Fin OPE').title, 'n\'est jamais modifiée');
      const text = norm(document.querySelector('.ih-t').textContent);
      assertFalse(text.includes('OPE créée') || text.includes('Début projet'), 'les deux anciens noms n\'existent plus à l\'écran');
    });

    it('les cases de début et de fin ne sont pas cliquables (rien à arbitrer) ; leur info-bulle nomme la date et d\'où elle vient', async function () {
      await setup();
      assertEqual(document.querySelector('[data-ih-cell$="|end"]'), null); assertEqual(document.querySelector('[data-ih-cell$="|start"]'), null);
      assertEqual(document.querySelectorAll('td.c-info').length, 2, 'début et fin, en lecture');
      const cells = Array.from(document.querySelectorAll('td.c-info'));
      const start = cells[0], end = cells[1];
      assertIncludes(start.title, 'Début (instance)'); assertIncludes(start.title, 'aucune instance rattachée'); assertIncludes(start.title, 'Date_debut_Projet');
      assertIncludes(end.title, 'Fin OPE (UB Invest) : 31/12/2028'); assertIncludes(end.title, 'Fin OPE dans Grist : 31/12/2027');
      assertIncludes(end.title, 'Date limite de financement (fiche projet) : 30/06/2029');
      assertIncludes(norm(end.textContent), 'avant : 31/12/2027');
    });

    it('colonne facultative « Ouverture OPE » : la date d\'UB Invest de chaque OPE, écrite dans la ligne OPE ; « avant » quand Grist en avait une autre', async function () {
      await setup(['open']);
      assertTrue(!!head('Ouverture OPE'), 'la colonne est ajoutée');
      const td = document.querySelector('td.ih-xc-open');
      assertIncludes(norm(td.textContent), '01/01/2024'); assertTrue(td.classList.contains('is-write'), 'sera écrite');
      assertIncludes(td.title, 'Date d\'ouverture de l\'OPE');
      assertIncludes(head('Ouverture OPE').title, 'ligne OPE');
    });

    it('colonne facultative « Date limite de financement » : la date de la fiche projet, à côté de la fin de l\'OPE, jamais écrite', async function () {
      await setup(['limit']);
      assertTrue(!!head('Date limite de financement'), 'la colonne est ajoutée');
      const td = document.querySelector('td.ih-xc-limit');
      assertIncludes(norm(td.textContent), '30/06/2029'); assertIncludes(norm(td.textContent), 'Fin OPE 31/12/2028');
      assertFalse(td.classList.contains('is-write'), 'rien n\'est écrit dans cette colonne');
      assertIncludes(td.title, 'l\'import ne la modifie jamais');
    });
  });
})();
