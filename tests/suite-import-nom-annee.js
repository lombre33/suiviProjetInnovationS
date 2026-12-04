/**
 * Non-regression suite : deux noms qui ne diffèrent que par une année (ou un numéro) ne sont pas le même projet — 04/12/2026.
 *
 * Antoine : « j'ai des lignes OPE ajoutées par l'import par erreur sur ce projet » (« Programmation 2027 - formation innovation », dont l'OPE 1 est « N° à venir » ;
 * OPE-2024-0425, OPE-2025-0024 et OPE-2024-0747 s'étaient retrouvées en OPE 2, 3 et 4).
 *
 * Cause : « Programmation 2024 - formation innovation » (export) et « Programmation 2027 - formation innovation » (Grist) ne diffèrent que d'un chiffre ; le coefficient
 * de ressemblance des noms (bigrammes) les trouve proches à 90 % et l'import proposait « nom proche » : un clic sur « Confirmer » (ou la correction d'une case de la ligne, qui vaut
 * accord sur la piste) rangeait alors les OPE de l'export dans le projet de Grist. Une programmation, un appel, une édition par année sont des projets distincts.
 *
 *  - deux noms dont les nombres (2024, 2027, 24…) diffèrent ne sont jamais « proches » : la piste n'est pas proposée, le projet de l'export est « nouveau » ;
 *  - un nom sans nombre d'un côté, ou les mêmes nombres des deux côtés, reste rapproché comme avant ;
 *  - le choix explicite d'une personne (« Autre projet… ») n'est jamais empêché.
 */
(function () {
  'use strict';

  const L = () => window.ImportHistoriqueLogic;
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;

  const columnar = (rows, columns) => {
    const out = { id: rows.map(row => row.id) };
    columns.forEach(col => { out[col] = rows.map(row => (row[col] === undefined ? null : row[col])); });
    return out;
  };
  const withIds = rows => rows.map((row, i) => Object.assign({ id: i + 1 }, row));
  const TARGET = 'Programmation 2027 - formation innovation';
  const line = (extra = {}) => Object.assign({
    Programme: 'FARE', Projet: 'Programmation 2025 - formation innovation', Financeur: 'InnovationS', Financeurs_du_projet: 'InnovationS', N_OPE: 'OPE-2025-0024', Ligne_budgetaire: 'CRB / SO',
    Date_debut: UTC(2025, 1, 1), Date_fin: UTC(2027, 12, 31), Structure: 'LAB1', Montant_attribue: 1000
  }, extra);
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }];
  const STRUCTURES = [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire fictif' }];
  const NOW = Date.UTC(2026, 11, 4);
  // Le projet de Grist : OPE 1 = une ligne « N° à venir » (sans numéro) ; les trois OPE de l'export existent dans Lignes_OPE mais ne sont rangées dans aucun projet.
  const LIGNES = [{ id: 1, N_OPE: '' }, { id: 2, N_OPE: 'OPE-2024-0425' }, { id: 3, N_OPE: 'OPE-2025-0024' }, { id: 4, N_OPE: 'OPE-2024-0747' }];
  const projets = (extra = {}) => [Object.assign({ id: 1, Acronyme: 'PROG27', Projet: TARGET, Programme: 1, Ligne_OPE: ['L', 1], Type_projet: 'Projet' }, extra)];

  const JOURNAL = [
    line({ Projet: 'Programmation 2024 - formation innovation', N_OPE: 'OPE-2024-0425' }),
    line({ Projet: 'Programmation 2024 - formation innovation', N_OPE: 'OPE-2024-0747', Ligne_budgetaire: 'CRB / SO 2' }),
    line({ Projet: 'Programmation 2025 - formation innovation', N_OPE: 'OPE-2025-0024' })
  ];

  function build({ journal = JOURNAL, projets: gristProjects = projets(), decisions, edits } = {}) {
    const lines = L().latestVersions(withIds(journal)).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
    const ctx = L().buildContext({ projets: gristProjects, lignes: LIGNES, programmes: PROGRAMMES, structures: STRUCTURES });
    const matches = new Map(grouped.entries.map(entry => [entry.key, L().matchEntry(entry, ctx)]));
    const table = L().buildTable({ entries: grouped.entries, matches, decisions: decisions || new Map(), edits: edits || new Map(), ctx, now: NOW });
    return { ctx, matches, entries: grouped.entries, table };
  }
  const updatesOf = table => table.plan.phase2.filter(op => op.table === 'Projets' && op.kind === 'update');

  describe('Import — des noms qui ne diffèrent que par une année ne sont pas le même projet', function () {
    it('« Programmation 2024 / 2025 » (export) n\'est pas rapproché de « Programmation 2027 » (Grist) : projets nouveaux, aucune piste', function () {
      const { matches, entries } = build();
      assertEqual(entries.length, 2, 'deux projets d\'export : 2024 (2 OPE) et 2025 (1 OPE)');
      entries.forEach(entry => {
        const m = matches.get(entry.key);
        assertEqual(m.status, 'new', `${entry.name} : aucun projet de Grist ne correspond`);
        assertEqual(m.projectId, null);
        assertFalse(m.candidates.some(c => c.id === 1), 'la programmation 2027 n\'est même pas listée comme piste');
      });
    });

    it('rien n\'est rangé dans le projet de Grist, même en validant toutes les pistes : les OPE vont à des projets créés, le projet 2027 n\'est pas touché', function () {
      const probe = build();
      // ce que fait « tout confirmer » (ou la correction d'une case d'une ligne « à confirmer ») : un accord sur la piste de chaque projet
      const decisions = new Map(probe.entries.filter(entry => probe.matches.get(entry.key).projectId).map(entry => [entry.key, { mode: 'project', projectId: probe.matches.get(entry.key).projectId, confirmed: true }]));
      assertEqual(decisions.size, 0, 'aucune piste à confirmer');
      const { table } = build({ decisions });
      assertEqual(updatesOf(table).length, 0, 'aucune modification de « Programmation 2027 »');
      assertEqual(table.plan.phase2.filter(op => op.table === 'Projets' && op.kind === 'add').length, 2, 'un projet créé par programmation de l\'export');
      table.rows.forEach(row => assertTrue(!row.target || row.target.id !== 1, 'aucune ligne n\'a pour cible la programmation 2027'));
    });

    it('même nom : le rapprochement ne change pas (à confirmer, comme avant)', function () {
      const { matches, entries } = build({ journal: [line({ Projet: TARGET })] });
      const m = matches.get(entries[0].key);
      assertEqual(m.projectId, 1); assertEqual(m.status, 'maybe');
    });

    it('les mêmes nombres des deux côtés, ou aucun nombre d\'un côté : toujours « nom proche » (rien de ce qui marchait ne casse)', function () {
      const near = (exportName, gristName) => build({ journal: [line({ Projet: exportName })], projets: projets({ Projet: gristName, Acronyme: 'XYZ' }) }).matches.values().next().value;
      assertEqual(near('Projet 24 heures de l\'innovation 2027', 'Projet 24 heures de l\'innovation 2027 bis').status, 'maybe', 'mêmes nombres');
      assertEqual(near('Programmation - formation innovation', TARGET).status, 'maybe', 'pas de nombre côté export');
      assertEqual(near('Programmation 2027 - formation innovation (suite)', 'Programmation - formation innovation').status, 'maybe', 'pas de nombre côté Grist');
      assertEqual(near('Programmation 2027 - formation innovation 2028', TARGET).status, 'maybe', 'les nombres de Grist sont inclus dans ceux de l\'export');
      assertEqual(near('Programmation 2025 - formation innovation', TARGET).status, 'new', 'deux années différentes');
      assertEqual(near('Semaine de l\'innovation 2026', 'Semaine de l\'innovation 2027').status, 'new', 'même règle pour tout nom millésimé');
    });

    it('le choix explicite d\'une personne reste possible : « Autre projet… » vers la programmation 2027 range bien les OPE', function () {
      const probe = build({ journal: [line({ Projet: 'Programmation 2025 - formation innovation' })] }), key = probe.entries[0].key;
      const { table } = build({ journal: [line({ Projet: 'Programmation 2025 - formation innovation' })], decisions: new Map([[key, { mode: 'project', projectId: 1, confirmed: true }]]) });
      const row = table.rows[0];
      assertEqual(row.target && row.target.id, 1, 'la cible est bien la programmation 2027 : c\'est le choix de la personne');
      assertTrue(row.lines.every(l => l.needsLink && l.rank > 1), 'l\'OPE est à ranger dans ce projet (rangs libres, après la ligne « N° à venir »)');
    });
  });
})();
