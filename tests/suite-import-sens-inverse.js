/**
 * Non-regression suite : la review va aussi de Grist vers l'export — 04/12/2026.
 *
 * Antoine : « pour l'histoire des OPE en trop, il faut que l'outil de review traite ça. Il doit gérer les deux sens : comparer projet de l'export → projet dans Grist, mais aussi dans l'autre sens,
 * pour vérifier que les éléments dans Grist soient bons. Le projet avec les 4 OPE qui ne doit pas les avoir devrait être dans « À régler ». »
 *
 *  - un projet de Grist qui porte des OPE que l'export donne à d'AUTRES projets ressort « À régler » (`table.extras`), même sans ligne d'export à son nom ;
 *  - chaque OPE en trop attend un choix : « Retirer de ce projet » (écrit à « Écrire », annulable) ou « Elle est bien ici » ;
 *  - un simple écart de nom (un seul projet d'export, aucun autre projet de Grist en vue) n'est pas doublé ; une OPE partagée, un projet de la famille, un écart de nom que la personne a réglé non plus ;
 *  - une OPE à retirer n'est plus un conflit pour le projet d'export qui la cite.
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
  const withIds = rows => rows.map((row, i) => Object.assign({ id: i + 1 }, row));
  const TARGET = 'Programmation 2027 - formation innovation';
  const N24 = 'Programmation 2024 - formation innovation', N25 = 'Programmation 2025 - formation innovation';
  const line = (extra = {}) => Object.assign({
    Programme: 'FARE', Projet: N25, Financeur: 'InnovationS', Financeurs_du_projet: 'InnovationS', N_OPE: 'OPE-2025-0024', Ligne_budgetaire: 'CRB / SO',
    Date_debut: UTC(2025, 1, 1), Date_fin: UTC(2027, 12, 31), Structure: 'LAB1', Montant_attribue: 1000
  }, extra);
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }];
  const STRUCTURES = [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire fictif' }];
  const NOW = Date.UTC(2026, 11, 4);
  const LIGNES = [{ id: 1, N_OPE: '', installe_chez: 1 }, { id: 2, N_OPE: 'OPE-2024-0425', installe_chez: 1 }, { id: 3, N_OPE: 'OPE-2025-0024', installe_chez: 1 }, { id: 4, N_OPE: 'OPE-2024-0747', installe_chez: 1 }];
  // Le projet de Grist : OPE 1 = ligne sans numéro (« N° à venir ») ; les trois OPE d'export rangées en OPE 2, 3 et 4.
  const wrongProject = (extra = {}) => Object.assign({ id: 1, Acronyme: 'PROG27', Projet: TARGET, Programme: 1, Type_projet: 'Projet', Ligne_OPE: ['L', 1], Ligne_OPE_2: ['L', 2], Ligne_OPE_3: ['L', 3], Ligne_OPE_4: ['L', 4] }, extra);
  const JOURNAL = [
    line({ Projet: N24, N_OPE: 'OPE-2024-0425' }),
    line({ Projet: N24, N_OPE: 'OPE-2024-0747', Ligne_budgetaire: 'CRB / SO 2' }),
    line({ Projet: N25, N_OPE: 'OPE-2025-0024' })
  ];

  function build({ journal = JOURNAL, projets = [wrongProject()], lignes = LIGNES, edits, decisions } = {}) {
    const lines = L().latestVersions(withIds(journal)).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
    const ctx = L().buildContext({ projets, lignes, programmes: PROGRAMMES, structures: STRUCTURES });
    const matches = new Map(grouped.entries.map(entry => [entry.key, L().matchEntry(entry, ctx)]));
    const table = L().buildTable({ entries: grouped.entries, matches, decisions: decisions || new Map(), edits: edits || new Map(), ctx, now: NOW });
    return { ctx, matches, entries: grouped.entries, table, extras: table.extras };
  }
  const keyOf = (entries, name) => entries.find(entry => entry.name === name).key;
  const updatesOf = (table, id) => table.plan.phase2.filter(op => op.table === 'Projets' && op.kind === 'update' && (id == null || op.id === id));
  const dropAll = (extras, value) => new Map(extras.projects.flatMap(project => project.lines.map(item => [window.ImportSensInverse.dropKey(project.id, item.ligneId), value])));

  describe('Import — review dans les deux sens : les OPE en trop d\'un projet de Grist', function () {
    it('« Programmation 2027 » n\'a aucune ligne d\'export à son nom mais porte les OPE de deux autres projets de l\'export : il ressort « À régler », avec ses 3 OPE en trop', function () {
      const { extras } = build();
      assertEqual(extras.projects.length, 1); assertEqual(extras.pending, 1, 'un projet de Grist à régler'); assertEqual(extras.pendingLines, 3);
      const project = extras.projects[0];
      assertEqual(project.id, 1); assertEqual(project.label, 'PROG27'); assertEqual(project.pending, 1 * 3);
      assertDeepEqual(project.lines.map(item => item.ope).sort(), ['OPE-2024-0425', 'OPE-2024-0747', 'OPE-2025-0024']);
      assertDeepEqual(project.lines.map(item => item.rank).sort(), [2, 3, 4], 'l\'OPE 1 (sans numéro) n\'est pas citée par l\'export : jamais touchée');
      const l25 = project.lines.find(item => item.ope === 'OPE-2025-0024');
      assertDeepEqual(l25.exportNames, [N25]); assertEqual(l25.decision, null);
    });

    it('rien n\'est écrit tant qu\'aucun choix n\'est fait', function () {
      const { table } = build();
      assertEqual(updatesOf(table, 1).length, 0); assertEqual(table.plan.counts.opesRetirees, 0);
    });

    it('« Retirer de ce projet » : une seule mise à jour, valeur d\'avant gardée, OPE 1 intacte ; le projet n\'est plus à régler', function () {
      const probe = build(), { extras, table } = build({ edits: dropAll(probe.extras, 'remove') });
      assertEqual(extras.pending, 0); assertEqual(extras.removals, 3);
      const ops = updatesOf(table, 1);
      assertEqual(ops.length, 1);
      assertDeepEqual(ops[0].fields, { Ligne_OPE_2: ['L'], Ligne_OPE_3: ['L'], Ligne_OPE_4: ['L'] });
      assertDeepEqual(ops[0].before, { Ligne_OPE_2: ['L', 2], Ligne_OPE_3: ['L', 3], Ligne_OPE_4: ['L', 4] });
      assertEqual(table.plan.counts.opesRetirees, 3);
    });

    it('« Elle est bien ici » : le choix est fait (plus à régler) et rien n\'est retiré', function () {
      const probe = build(), { extras, table } = build({ edits: dropAll(probe.extras, 'keep') });
      assertEqual(extras.pending, 0); assertEqual(extras.removals, 0); assertEqual(updatesOf(table, 1).length, 0);
      assertTrue(extras.projects[0].lines.every(item => item.decision === 'keep'), 'le projet reste listé, choix mémorisé');
    });

    it('un seul choix fait sur trois : le projet reste à régler pour les deux autres', function () {
      const probe = build(), ids = probe.extras.projects[0].lines.map(item => item.ligneId);
      const { extras } = build({ edits: new Map([[`gv|1|${ids[0]}`, 'remove']]) });
      assertEqual(extras.pending, 1); assertEqual(extras.pendingLines, 2); assertEqual(extras.removals, 1);
    });

    it('une OPE à retirer n\'est plus un conflit pour le projet d\'export qui la cite : « nouveau projet » s\'écrit avec ses OPE, et le retrait vient après', function () {
      const probe = build(), decisions = new Map(probe.entries.map(entry => [entry.key, { mode: 'new' }]));
      const blocked = build({ decisions });
      assertTrue(blocked.table.rows.every(row => row.lines.every(item => item.conflict && !item.conflict.resolved)), 'sans retrait : toutes en conflit');
      const { table } = build({ decisions, edits: dropAll(probe.extras, 'remove') });
      table.rows.forEach(row => { assertEqual(row.anomalies, 0, row.entry.name); row.lines.forEach(item => assertEqual(item.conflict, null)); });
      const adds = table.plan.phase2.filter(op => op.table === 'Projets' && op.kind === 'add'), update = updatesOf(table, 1)[0];
      assertEqual(adds.length, 2);
      assertTrue(table.plan.phase2.indexOf(update) > table.plan.phase2.lastIndexOf(adds[adds.length - 1]), 'le retrait suit la création des projets');
      assertEqual(table.plan.counts.opesRetirees, 3);
    });
  });

  describe('Import — review dans les deux sens : ce qui n\'est PAS signalé (pas de bruit)', function () {
    it('un simple écart de nom (un seul projet d\'export, aucun autre projet de Grist ressemblant) est déjà « À régler » sur la ligne de l\'export : pas doublé', function () {
      const journal = [line({ Projet: 'Intitulé UB Invest très différent', N_OPE: 'OPE-2024-0425' }), line({ Projet: 'Intitulé UB Invest très différent', N_OPE: 'OPE-2024-0747', Ligne_budgetaire: 'CRB / SO 2' })];
      const { extras, table } = build({ journal, projets: [wrongProject({ Ligne_OPE_4: ['L'], Ligne_OPE_3: ['L', 3] })] });
      assertEqual(extras.projects.length, 0);
      assertTrue(table.rows[0].anomalies > 0, 'l\'écart de nom est signalé sur la ligne de l\'export');
    });

    it('le nom de l\'export ressemble au projet de Grist : c\'est le sien', function () {
      const journal = [line({ Projet: TARGET, N_OPE: 'OPE-2024-0425' }), line({ Projet: N25, N_OPE: 'OPE-2025-0024' })];
      const { extras } = build({ journal, projets: [wrongProject({ Ligne_OPE_4: ['L'] })] });
      assertEqual(extras.projects.length, 0, 'une OPE est de son projet, l\'autre n\'est signalée que si une raison de croire qu\'elle est mal rangée existe (ici une seule OPE étrangère)');
    });

    it('deux projets d\'export qui ne sont pas le sien, mais la personne a dit « c\'est le même projet » (écart de nom réglé) : plus rien à signaler', function () {
      const probe = build(), edits = new Map(probe.entries.map(entry => [entry.key + '|name', TARGET]));
      const { extras } = build({ edits });
      assertEqual(extras.projects.length, 0);
    });

    it('une OPE partagée par plusieurs projets de l\'export (OPE RH) n\'est jamais « en trop »', function () {
      const journal = [line({ Projet: N24, N_OPE: 'OPE-2024-0425' }), line({ Projet: N25, N_OPE: 'OPE-2024-0425', Ligne_budgetaire: 'CRB / SO 2' }), line({ Projet: 'Programmation 2026 - formation innovation', N_OPE: 'OPE-2024-0425', Ligne_budgetaire: 'CRB / SO 3' })];
      const { extras } = build({ journal, projets: [wrongProject({ Ligne_OPE_3: ['L'], Ligne_OPE_4: ['L'] })] });
      assertEqual(extras.projects.length, 0);
    });

    it('un projet de la famille du projet d\'export (projet parent) n\'est pas « autre » : rien à signaler', function () {
      const parent = { id: 9, Acronyme: 'PARENT', Projet: 'Dossier formation innovation', Programme: 1, Type_projet: 'Projet', Ligne_OPE: ['L'] };
      const child = wrongProject({ Projet_Parent_le_cas_echeant_: 9 });
      const decisions = null; // rapprochement par N° OPE : les entrées pointent vers l'enfant
      const probe = build({ projets: [child, parent], decisions });
      assertTrue(probe.extras.projects.every(item => item.id !== 9), 'le parent n\'a pas d\'OPE : rien à lui reprocher');
    });

    it('une OPE que l\'export ne cite pas (ligne sans numéro, ou OPE absente du fichier) n\'est jamais signalée', function () {
      const journal = [line({ Projet: N24, N_OPE: 'OPE-2024-0425' }), line({ Projet: N25, N_OPE: 'OPE-2025-0024' })];
      const { extras } = build({ journal });
      assertDeepEqual(extras.projects[0].lines.map(item => item.ope).sort(), ['OPE-2024-0425', 'OPE-2025-0024'], 'OPE-2024-0747 n\'est pas dans l\'export : elle n\'est pas jugée');
    });
  });

  describe('Import — review dans les deux sens : un autre projet de Grist désigné par l\'export', function () {
    it('une seule OPE étrangère, mais le projet d\'export qui la cite ressemble à un AUTRE projet de Grist : c\'est lui qui devrait la porter', function () {
      const journal = [line({ Projet: N24, N_OPE: 'OPE-2024-0425' })];
      const other = { id: 2, Acronyme: 'PROG24', Projet: N24, Programme: 1, Type_projet: 'Projet', Ligne_OPE: ['L'] };
      const { extras } = build({ journal, projets: [wrongProject({ Ligne_OPE_3: ['L'], Ligne_OPE_4: ['L'] }), other] });
      assertEqual(extras.projects.length, 1);
      const item = extras.projects[0].lines[0];
      assertEqual(item.ope, 'OPE-2024-0425'); assertEqual(item.nearProject, 'PROG24');
    });
  });

  describe('Import — review dans les deux sens : la page', function () {
    async function setup() {
      window.__mockSetTable('Import_Financements', columnar(JOURNAL.map((row, i) => Object.assign({}, row, { id: i + 1 }))));
      window.__mockSetTable('Projets', columnar([wrongProject()]));
      window.__mockSetTable('Lignes_OPE', columnar(LIGNES));
      window.__mockSetTable('Programmes', columnar(PROGRAMMES));
      window.__mockSetTable('Structures', columnar(STRUCTURES));
      P().resetState();
      await P().open();
    }
    const count = f => document.querySelector(`[data-ih-filter="${f}"] .kanban-count`).textContent;

    it('le projet de Grist apparaît dans « À régler » et sa section « Dans Grist » liste ses OPE en trop avec ce que dit l\'export', async function () {
      await setup();
      const section = document.querySelector('[data-ih-sv]');
      assertTrue(!!section, 'la section est sous le tableau');
      assertIncludes(section.textContent, TARGET); assertIncludes(section.textContent, 'OPE-2024-0425'); assertIncludes(section.textContent, N25);
      assertEqual(section.querySelectorAll('[data-ih-sv-line]').length, 3);
      const todoAll = Number(count('todo'));
      assertTrue(todoAll >= 3 + 1 - 1, 'la puce À régler compte les projets de l\'export et le projet de Grist à vérifier : ' + todoAll);
      assertEqual(todoAll, P().state.table.todo + 1, 'le projet de Grist à vérifier compte une fois de plus');
      assertIncludes(document.querySelector('.ih-tally').textContent, '1 projet de Grist à vérifier');
      document.querySelector('[data-ih-filter="todo"]').click();
      assertTrue(!!document.querySelector('[data-ih-sv]'), 'la puce À régler montre aussi la section');
      document.querySelector('[data-ih-filter="mod"]').click();
      assertFalse(!!document.querySelector('[data-ih-sv]'), 'les autres puces ne la montrent pas');
    });

    it('chaque OPE de la section « Dans Grist » porte l\'icône de son type (Reversement, Projet) quand sa ligne OPE en a un, rien sinon (composant OpeType, 07/12/2026)', async function () {
      await setup();
      window.__mockSetTable('Lignes_OPE', columnar(LIGNES.map(item => Object.assign({}, item, { Type_ligne_OPE: { 2: 'Reversement', 3: 'Projet' }[item.id] || null }))));
      P().resetState(); await P().open();
      const spots = Array.from(document.querySelectorAll('[data-ih-sv] .ih-sv-ope'));
      assertEqual(spots.length, 3, 'une OPE par ligne de la section');
      const iconOf = el => { const icon = el.querySelector('.ope-ty'); return icon ? icon.getAttribute('data-ope-type') : ''; };
      const expected = { 'OPE-2024-0425': 'Reversement', 'OPE-2025-0024': 'Projet', 'OPE-2024-0747': '' };
      spots.forEach(el => { const code = Object.keys(expected).find(c => el.textContent.includes(c)); assertEqual(iconOf(el), expected[code], code); });
    });

    it('« Retirer de ce projet » fait un choix annulable avec Ctrl+Z, le projet n\'est plus à régler et la fenêtre « Écrire » annonce les OPE retirées', async function () {
      await setup();
      const before = Number(count('todo'));
      const buttons = Array.from(document.querySelectorAll('[data-ih-sv-do="remove"]'));
      assertEqual(buttons.length, 3, 'un bouton par OPE');
      click(document.querySelector('[data-ih-sv-all]'));
      assertEqual(Number(count('todo')), before - 1, 'plus à régler');
      assertEqual(P().state.table.plan.counts.opesRetirees, 3);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
      assertEqual(Number(count('todo')), before, 'Ctrl+Z remet le projet à régler');
      assertEqual(P().state.table.plan.counts.opesRetirees, 0);
    });
  });
})();
