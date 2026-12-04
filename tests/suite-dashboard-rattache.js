/**
 * Non-regression suite : un parent n'est pas une réattribution (04/12/2026).
 *
 * Antoine (04/12/2026) : « le programme Emploi Etudiant apparaît en réattribution alors que pas du tout, c'est une seule attribution » et « les deux postes de technicien sont en fait
 * rattachés au projet Fab Lab Coh@bit d'UB Invest ». Le Dashboard disait « réattribution » pour toute ligne qui a un `Projet parent`, quel que soit son Type. Désormais : la nature d'une
 * ligne est son Type (Prolongation, Réattribution : comme avant) ; toute autre ligne reliée à un projet est « rattachée à … » (même dossier UB Invest). Le projet le plus haut de la chaîne
 * des parents porte l'OPE. Données fictives (les montants de l'OPE-2023-0015 sont ceux de sa capture, sans les noms des financeurs).
 */
(function () {
  'use strict';

  const L = () => window.DashboardLogic;
  const P = () => window.DashboardPage;
  const byId = id => document.getElementById(id);
  const view = () => byId('view-dashboard');
  const list = () => byId('db-list');
  const click = el => fireMouse(el, 'click');
  const norm = text => String(text).replace(/ | /g, ' ');
  const columnar = rows => {
    const columns = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(key => key !== 'id')));
    const out = { id: rows.map(row => row.id) };
    columns.forEach(col => { out[col] = rows.map(row => (row[col] === undefined ? null : row[col])); });
    return out;
  };
  async function loadPage(programmes, projets, lignes) {
    window.__mockSetTable('Projets', columnar(projets));
    window.__mockSetTable('Programmes', columnar(programmes));
    window.__mockSetTable('Lignes_OPE', columnar(lignes));
    window.__mockSetTable('Depenses_OPE', columnar([]));
    window.__mockSetTable('_grist_Tables', { id: [1], tableId: ['Projets'] });
    window.__mockSetTable('_grist_Tables_column', { id: [], parentId: [], colId: [], type: [], widgetOptions: [], description: [] });
    await window.CoreGrist.loadColumnDescriptions();
    const tables = await window.CoreGrist.loadAllTables();
    Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
    P().resetState(); P().resetPrefsRow();
    P().state.engine = 'maison';
    P().state.years = [2026];
    view().classList.remove('hidden');
    window.renderDashboard();
    await waitFor(() => P().state.expensesState === 'ready', 'dépenses lues');
  }
  function unload() { view().classList.add('hidden'); P().resetState(); P().resetPrefsRow(); }
  const open = () => click(list().querySelector('.db-vhead'));
  const rows = () => Array.from(list().querySelectorAll('.db-prow'));
  const rowOf = acr => rows().find(row => row.querySelector('.db-acr').textContent === acr);

  // Le cas d'Antoine : un projet UB Invest (Fab Lab Coh@bit, OPE-2023-0015), quatre lignes de Projets qui portent la même OPE.
  const PROGRAMMES = [{ id: 1, Programme: 'Tiers lieux' }, { id: 2, Programme: 'Tiers lieux InnovationS' }];
  const LIGNES = [{ id: 1, N_OPE: 'OPE-2023-0015', totalCPConsomme: 249748, Consomme_AE: 249748, Montant_attribue: 332000, Attribue_2022: 174000, Attribue_2023: 0, Attribue_2024: 18000, Attribue_2025: 66000, Attribue_2026: 74000 }];
  const p = (id, acr, programme, extra) => Object.assign({ id, Acronyme: acr, Projet: acr, Programme: programme, Statut_operationnel_projet: 'en cours', Ligne_OPE: ['L', 1], Type_projet: 'Projet' }, extra);
  const FAB = 'Fab Lab Coh@bit', EE = 'Fab Lab Coh@bit Emploi Etudiant', T1 = 'Technicien exploitation', T2 = 'Technicien en formation';
  const family = (programmeOfKids = 1) => [
    p(1, FAB, 1),
    p(2, EE, programmeOfKids, { Projet_Parent_le_cas_echeant_: 1 }),
    p(3, T1, programmeOfKids, { Type_projet: 'Ingenierie_creation', Projet_Parent_le_cas_echeant_: 1 }),
    p(4, T2, programmeOfKids, { Type_projet: 'Ingenierie_creation', Projet_Parent_le_cas_echeant_: 1 })
  ];

  describe('Dashboard — un parent n\'est pas une réattribution (modèle)', function () {
    const model = (projets, state) => L().compute(L().buildDataset({ projets, programmes: PROGRAMMES, lignes: LIGNES, depenses: [] }), Object.assign({ years: [2026], reattrib: 'flat' }, state));
    const entries = m => m.groups.flatMap(group => group.projects);
    const entry = (m, acr) => entries(m).find(item => item.project.acronyme === acr);

    it('une ligne rattachée dit à quel projet elle l\'est, même quand ce projet est dans un autre groupe de la liste', function () {
      const m = model(family(2));
      const ee = entry(m, EE);
      assertEqual(ee.role, 'reattrib', 'le regroupement ne change pas');
      assertEqual(ee.parentName, FAB, 'le nom du projet d\'origine, pour l\'étiquette « rattaché à … »');
      assertEqual(ee.project.type.kind, '', 'son Type ne dit pas « réattribution »');
      assertEqual(entry(m, FAB).parentName, '', 'le chef de file n\'est rattaché à rien');
    });

    it('l\'OPE est portée par le chef de file, une seule fois : les trois lignes rattachées affichent 0, le total est celui de l\'OPE', function () {
      const m = model(family(2), { years: null });
      const fab = entry(m, FAB);
      assertEqual(fab.cons, 249748, 'le consommé de l\'OPE est sur le chef de file');
      [EE, T1, T2].forEach(acr => { assertEqual(entry(m, acr).cons, 0, acr); assertEqual(entry(m, acr).att, 0, acr); });
    });

    it('le projet le plus haut de la chaîne des parents porte l\'OPE, pas celui qui est plus haut dans la table', function () {
      // R n'a pas l'OPE ; G (petit-fils) est avant C (fils) dans la table : avant, G la portait.
      const projets = [
        p(1, 'G', 1, { Projet_Parent_le_cas_echeant_: 2 }),
        p(2, 'C', 1, { Projet_Parent_le_cas_echeant_: 3 }),
        p(3, 'R', 1, { Ligne_OPE: ['L'] })
      ];
      const m = model(projets, { years: null });
      assertEqual(entry(m, 'C').cons, 249748, 'le fils porte l\'OPE');
      assertEqual(entry(m, 'G').cons, 0, 'le petit-fils non');
    });

    it('à profondeur égale l\'ordre de la table reste la règle (deux projets indépendants sur une même OPE : le premier)', function () {
      const m = model([p(1, 'PREMIER', 1), p(2, 'SECOND', 1)], { years: null });
      assertEqual(entry(m, 'PREMIER').cons, 249748);
      assertEqual(entry(m, 'SECOND').cons, 0);
    });
  });

  describe('Dashboard — page : « rattaché à » et non « réattribution »', function () {
    it('à plat, Emploi Etudiant est « rattaché à Fab Lab Coh@bit », jamais « réattribution » ; ses repères sont dans la bulle', async function () {
      await loadPage(PROGRAMMES, family(2), LIGNES);
      try {
        click(list().querySelector('[data-db-reattrib="flat"]'));
        const heads = () => Array.from(list().querySelectorAll(':scope > .db-vol > .db-vhead'));
        for (let i = 0; i < heads().length; i += 1) { const head = heads()[i]; if (!head.closest('.db-vol').querySelector('.db-vbody')) click(head); }
        const row = rowOf(EE);
        const badge = row.querySelector('.db-reat');
        assertEqual(norm(badge.textContent), `rattaché à ${FAB}`);
        assertTrue(!/réattribution/i.test(row.querySelector('.db-acrline').textContent), 'ce n\'est pas une réattribution');
        assertIncludes(badge.getAttribute('title'), 'Ce n\'est pas une réattribution');
        assertEqual(norm(rowOf(EE).querySelector('.db-att').textContent), '0 €', 'son montant est compris dans l\'OPE du chef de file');
      } finally { unload(); }
    });

    it('regroupé : « + 3 lignes rattachées » sous le chef de file ; chaque ligne dépliée porte son propre nom et son type, sans « Réattribution 1 »', async function () {
      await loadPage(PROGRAMMES, family(1), LIGNES);
      try {
        open();
        assertEqual(rows().length, 1, 'une seule ligne : le dossier');
        const button = rowOf(FAB).querySelector('[data-db-kids]');
        assertEqual(norm(button.textContent), '+ 3 lignes rattachées');
        click(button);
        const kids = Array.from(list().querySelectorAll('.db-kid'));
        assertEqual(kids.length, 3);
        const names = kids.map(kid => kid.querySelector('.db-acr').textContent).sort();
        assertDeepEqual(names, [EE, T2, T1].sort());
        assertTrue(!/réattribution/i.test(rows().map(row => row.textContent).join(' ')), 'aucune ligne ne parle de réattribution');
        const tech = kids.find(kid => kid.querySelector('.db-acr').textContent === T1);
        assertIncludes(tech.textContent, 'Ingénierie création', 'le type reste visible à côté du nom');
      } finally { unload(); }
    });

    it('une ligne rattachée seule se dit « ligne rattachée » au singulier', async function () {
      await loadPage(PROGRAMMES, family(1).slice(0, 2), LIGNES);
      try {
        open();
        assertEqual(norm(rowOf(FAB).querySelector('[data-db-kids]').textContent), '+ 1 ligne rattachée');
      } finally { unload(); }
    });

    it('un Type Réattribution ou Prolongation garde son mot ; mélangé avec une ligne rattachée, le repère redevient « lignes rattachées »', async function () {
      const projets = family(1).slice(0, 2).concat([p(5, FAB, 1, { Type_projet: 'reattribution', Projet_Parent_le_cas_echeant_: 1 })]);
      await loadPage(PROGRAMMES, projets.slice(0, 1).concat(projets.slice(2)), LIGNES);
      try {
        open();
        assertEqual(norm(rowOf(FAB).querySelector('[data-db-kids]').textContent), '+ 1 réattribution');
      } finally { unload(); }
      await loadPage(PROGRAMMES, projets, LIGNES);
      try {
        open();
        assertEqual(norm(rowOf(FAB).querySelector('[data-db-kids]').textContent), '+ 2 lignes rattachées');
      } finally { unload(); }
    });
  });
})();
