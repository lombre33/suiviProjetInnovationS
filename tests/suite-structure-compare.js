/**
 * Non-regression suite : comparaison de la structure UB Invest (Programme > Projet > Financements) et du Dashboard, dans la page Contrôle de gestion (04/12/2026).
 *
 * Antoine : « dans la partie contrôle, avec le script d'import, recréer la structure d'UB Invest (Programme > Projet > Financements) et la comparer à la version du Dashboard pour voir les projets
 * manquants, puis les financements manquants ou en trop ». Règles pures : js/pages/structure-compare-logic.js (rejoue l'import : ImportWaitingLogic.replay). Données fictives.
 */
(function () {
  'use strict';

  const S = () => window.StructureCompareLogic;
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const proj = (id, name, extra) => Object.assign({ id, Acronyme: name.replace(/\s+/g, '').slice(0, 8).toUpperCase(), Projet: name, Programme: 1, Statut_operationnel_projet: 'en cours', Date_debut_Projet: UTC(2024, 1, 1), Date_de_fin_Projet: UTC(2027, 12, 31) }, extra);
  const lg = (id, code, extra) => Object.assign({ id, N_OPE: code, installe_chez: 1, Type_ligne_OPE: 'Projet', Bailleur: ['L', 1] }, extra);
  const exp = (id, projet, ope, financeur, extra) => Object.assign({
    id, Lot: '2026-11-30T09:00:00Z', Programme: 'FARE', Projet: projet, Financeur: financeur, N_OPE: ope, Ligne_budgetaire: 'CRB / SO',
    Date_debut: UTC(2024, 1, 1), Date_fin: UTC(2027, 12, 31), Structure: 'LAB1', Montant_attribue: 1000, Statuts: 'Accepté'
  }, extra);

  // Grist : Alpha (+ sa réattribution rattachée), Beta (une OPE de plus que l'export, un financeur de plus), Gamma, un projet sans dossier d'export, un programme sans projet dans l'export.
  const PROJETS = () => [
    proj(1, 'Projet Alpha', { Ligne_OPE: ['L', 1] }),
    proj(2, 'Projet Beta', { Ligne_OPE: ['L', 2], Ligne_OPE_2: ['L', 5] }),
    proj(3, 'Projet Gamma', { Ligne_OPE: ['L', 3] }),
    proj(5, 'Projet Orphelin', { Ligne_OPE: ['L', 6, 10] }),
    proj(6, 'Projet Reat', { Ligne_OPE: ['L', 7], Projet_Parent_le_cas_echeant_: 1, Type_projet: 'reattribution' }),
    proj(7, 'Projet Sans Export', { Programme: 3 })
  ];
  const LIGNES = () => [lg(1, 'OPE-ALPHA'), lg(2, 'OPE-BETA', { Bailleur: ['L', 1, 2] }), lg(3, 'OPE-GAMMA'), lg(5, 'OPE-BETA-X'), lg(6, 'OPE-ORPH'), lg(7, 'OPE-ALPHA-R'), lg(8, 'OPE-FREE'), lg(10, 'OPE-RH', { Type_ligne_OPE: 'RH' })];
  const ROWS = () => [
    exp(1, 'Projet Alpha', 'OPE-ALPHA', 'InnovationS'), exp(2, 'Projet Alpha', 'OPE-ALPHA', 'IdEx', { Montant_attribue: 500 }), exp(3, 'Projet Alpha', 'OPE-ALPHA-R', 'InnovationS'),
    exp(4, 'Projet Beta', 'OPE-BETA', 'InnovationS', { Programme: 'SAT' }),
    exp(5, 'Projet Gamma', 'OPE-GAMMA', 'InnovationS'), exp(6, 'Projet Gamma', 'OPE-GAMMA2', 'InnovationS'), exp(7, 'Projet Gamma', 'OPE-FREE', 'InnovationS'), exp(8, 'Projet Gamma', 'OPE-RH', 'InnovationS'),
    exp(9, 'Projet Epsilon', 'OPE-NEW', 'InnovationS', { Programme: 'Programmation inconnue' })
  ];
  const input = extra => Object.assign({
    rows: ROWS(), lots: [], projets: PROJETS(), lignes: LIGNES(), programmes: [{ id: 1, Programme: 'FARE' }, { id: 2, Programme: 'SAT' }, { id: 3, Programme: 'ORPH' }],
    structures: [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire un' }], grandsProgrammes: [{ id: 1, Nom: 'InnovationS' }, { id: 2, Nom: 'IdEx' }], now: Date.UTC(2026, 11, 4)
  }, extra);
  const nodeOf = (model, name) => model.programmes.flatMap(group => group.projects).find(node => node.name === name);
  const opeOf = (node, code) => node.opes.find(ope => ope.code === code);

  describe('Contrôle de gestion — structure UB Invest : l\'arbre Programme > Projet > Financements (règles pures)', function () {
    it('l\'export est relu comme un arbre : un programme par libellé, ses projets, et pour chacun ses N° OPE avec leurs lignes (financeur, ligne budgétaire, attribué)', function () {
      const model = S().compute(input());
      assertTrue(model.ready);
      assertEqual(model.lot, '2026-11-30T09:00:00Z', 'le lot de l\'export lu');
      assertDeepEqual(model.programmes.map(group => group.name), ['FARE', 'Programmation inconnue', 'SAT'], 'programmes triés par nom');
      assertDeepEqual(model.programmes[0].projects.map(node => node.name), ['Projet Alpha', 'Projet Gamma']);
      const alpha = nodeOf(model, 'Projet Alpha');
      assertDeepEqual(alpha.opes.map(ope => ope.code), ['OPE-ALPHA', 'OPE-ALPHA-R']);
      const lines = opeOf(alpha, 'OPE-ALPHA').lines;
      assertDeepEqual(lines.map(line => [line.financeur, line.ligne, line.att]), [['InnovationS', 'CRB / SO', 1000], ['IdEx', 'CRB / SO', 500]]);
      assertEqual(opeOf(alpha, 'OPE-ALPHA').att, 1500);
      assertEqual(model.counts.financements.ub, 9, 'neuf lignes d\'export');
    });

    it('un projet de l\'export sans projet correspondant dans Grist est « absent du Dashboard » ; ses financements sont comptés à part, pas comme des financements manquants', function () {
      const model = S().compute(input());
      const epsilon = nodeOf(model, 'Projet Epsilon');
      assertEqual(epsilon.status, 'missing');
      assertEqual(epsilon.project, null);
      assertTrue(epsilon.flags.has('missing'));
      assertEqual(opeOf(epsilon, 'OPE-NEW').state, 'projet-absent');
      assertEqual(model.counts.projects.missing, 1);
      assertEqual(model.counts.financements.inMissingProjects, 1);
      assertTrue(!epsilon.flags.has('finMissing'), 'ce n\'est pas un financement manquant d\'un projet présent : tout le projet manque');
    });

    it('un projet retrouvé (N° OPE) avec ses lignes rattachées (Projet parent) : les OPE de la famille comptent comme celles du projet', function () {
      const model = S().compute(input());
      const alpha = nodeOf(model, 'Projet Alpha');
      assertEqual(alpha.status, 'found');
      assertEqual(alpha.project.label, 'PROJETAL');
      assertDeepEqual(alpha.family.map(item => item.label).sort(), ['PROJETAL', 'PROJETRE'], 'Alpha et sa réattribution');
      assertEqual(opeOf(alpha, 'OPE-ALPHA-R').state, 'ok', 'OPE-ALPHA-R est portée par la ligne rattachée : elle est dans la famille');
      assertDeepEqual(alpha.extraOpes, [], 'aucune OPE en trop : l\'export cite celles de la famille');
    });

    it('financements manquants : N° OPE absent de Grist, existant mais relié à aucun projet, ou porté par un autre projet', function () {
      const model = S().compute(input());
      const gamma = nodeOf(model, 'Projet Gamma');
      assertEqual(opeOf(gamma, 'OPE-GAMMA').state, 'ok');
      assertEqual(opeOf(gamma, 'OPE-GAMMA2').state, 'absente');
      assertEqual(opeOf(gamma, 'OPE-FREE').state, 'a-relier');
      assertEqual(opeOf(gamma, 'OPE-RH').state, 'autre');
      assertIncludes(opeOf(gamma, 'OPE-RH').detail, 'PROJETOR');
      assertTrue(gamma.flags.has('finMissing'));
      assertEqual(gamma.gaps, 3);
    });

    it('financeur de l\'export pas noté dans le bailleur de la ligne OPE : financement manquant ; financeur noté que l\'export ne cite pas : en trop', function () {
      const model = S().compute(input());
      const alpha = nodeOf(model, 'Projet Alpha');
      assertDeepEqual(opeOf(alpha, 'OPE-ALPHA').lines.map(line => line.state), ['ok', 'financeur'], 'IdEx n\'est pas noté sur la ligne OPE (bailleur : InnovationS)');
      assertIncludes(opeOf(alpha, 'OPE-ALPHA').lines[1].note, 'IdEx');
      assertTrue(alpha.flags.has('finMissing'));
      const beta = nodeOf(model, 'Projet Beta');
      assertDeepEqual(opeOf(beta, 'OPE-BETA').extraFinanceurs, ['IdEx'], 'la ligne OPE note IdEx, l\'export n\'en cite pas');
      assertTrue(beta.flags.has('finExtra'));
    });

    it('financements en trop : un N° OPE du projet dans Grist que l\'export ne cite pas', function () {
      const model = S().compute(input());
      const beta = nodeOf(model, 'Projet Beta');
      assertDeepEqual(beta.extraOpes.map(item => item.code), ['OPE-BETA-X']);
      assertEqual(model.counts.financements.extraOpes, 1);
      assertEqual(model.counts.financements.extraFinanceurs, 1);
    });

    it('programme : inconnu de Grist, ou différent de celui du projet retrouvé', function () {
      const model = S().compute(input());
      assertEqual(nodeOf(model, 'Projet Epsilon').programmeGap.kind, 'inconnu');
      assertEqual(model.programmes.find(group => group.name === 'Programmation inconnue').known, false);
      const beta = nodeOf(model, 'Projet Beta');
      assertDeepEqual([beta.programmeGap.kind, beta.programmeGap.e, beta.programmeGap.g], ['different', 'SAT', 'FARE']);
      assertEqual(nodeOf(model, 'Projet Alpha').programmeGap, null);
      assertEqual(model.counts.programmes.unknown, 1);
    });

    it('à part : les projets de Grist avec une ligne OPE mais sans dossier d\'export, et les programmes de Grist sans projet dans l\'export ; un projet sans ligne OPE n\'est pas un projet d\'UB Invest', function () {
      const model = S().compute(input());
      assertDeepEqual(model.extraProjects.map(item => item.label), ['PROJETOR']);
      assertDeepEqual(model.extraProjects[0].codes, ['OPE-ORPH', 'OPE-RH']);
      assertDeepEqual(model.extraProgrammes.map(item => item.label), ['ORPH'], 'programme dont le seul projet n\'est pas dans l\'export');
      assertTrue(!model.extraProjects.some(item => item.name === 'Projet Sans Export'), 'sans ligne OPE : pas UB Invest');
    });

    it('les compteurs : ce que chaque filtre de l\'écran retient', function () {
      const model = S().compute(input());
      assertEqual(model.counts.projects.ub, 4);
      assertEqual(model.counts.projects.found, 3);
      assertDeepEqual(model.counts.byFilter, { missing: 1, confirm: 0, programme: 2, finMissing: 2, finExtra: 1 });
      assertEqual(model.counts.financements.missing, 4, 'IdEx non noté + OPE-GAMMA2 + OPE-FREE + OPE-RH');
      assertEqual(model.counts.financements.ok, 4);
    });

    it('un rapprochement à confirmer (nom proche) est « à confirmer », pas « absent » ; les choix du brouillon de l\'import comptent', function () {
      const rows = ROWS().concat([exp(20, 'Projet Alpha 2', 'OPE-NEUF', 'InnovationS')]);
      const model = S().compute(input({ rows }));
      const near = nodeOf(model, 'Projet Alpha 2');
      assertEqual(near.status, 'probable');
      assertTrue(near.flags.has('confirm') && !near.flags.has('missing'));
      assertEqual(near.project.label, 'PROJETAL', 'le projet proposé');
      assertEqual(model.counts.projects.probable, 1);
      // « C'est un nouveau projet » choisi dans l'import : le dossier est absent du Dashboard.
      const draft = JSON.stringify({ v: 1, edits: [], decisions: [['projet alpha 2', { mode: 'new' }]] });
      const decided = S().compute(input({ rows, draftJson: draft }));
      assertEqual(nodeOf(decided, 'Projet Alpha 2').status, 'missing');
    });

    it('plusieurs projets de Grist au même nom : « plusieurs candidats », avec les pistes', function () {
      const projets = PROJETS().concat([proj(30, 'Projet Delta', { Ligne_OPE: ['L', 31] }), proj(31, 'Projet Delta', { Ligne_OPE: ['L', 32] })]);
      const lignes = LIGNES().concat([lg(31, 'OPE-D1'), lg(32, 'OPE-D2')]);
      const rows = ROWS().concat([exp(30, 'Projet Delta', 'OPE-ZZZ', 'InnovationS')]);
      const model = S().compute(input({ rows, projets, lignes }));
      const delta = nodeOf(model, 'Projet Delta');
      assertEqual(delta.status, 'ambiguous');
      assertEqual(delta.candidates.length >= 2, true);
      assertTrue(delta.flags.has('confirm'));
    });

    it('sans export, ou sans les fonctions de l\'import : rien n\'est calculé, sans erreur', function () {
      assertEqual(S().compute(input({ rows: [] })).ready, false);
      assertEqual(S().compute(null).ready, false);
      assertDeepEqual(S().filterTree({ ready: false }, new Set(['missing']), ''), []);
    });

    it('sans table Grands_Programmes : aucun contrôle de financeur (rien d\'inventé), le reste est comparé', function () {
      const model = S().compute(input({ grandsProgrammes: [] }));
      const alpha = nodeOf(model, 'Projet Alpha');
      assertDeepEqual(opeOf(alpha, 'OPE-ALPHA').lines.map(line => line.state), ['ok', 'ok']);
      assertEqual(model.counts.financements.extraFinanceurs, 0);
    });
  });

  describe('Contrôle de gestion — structure UB Invest : filtres et recherche (règles pures)', function () {
    it('un filtre garde les dossiers qui portent cet écart ; plusieurs filtres s\'additionnent ; sans filtre, tout', function () {
      const model = S().compute(input());
      const names = tree => tree.flatMap(group => group.projects.map(node => node.name)).sort();
      assertDeepEqual(names(S().filterTree(model, new Set(), '')), ['Projet Alpha', 'Projet Beta', 'Projet Epsilon', 'Projet Gamma']);
      assertDeepEqual(names(S().filterTree(model, new Set(['missing']), '')), ['Projet Epsilon']);
      assertDeepEqual(names(S().filterTree(model, new Set(['finMissing']), '')), ['Projet Alpha', 'Projet Gamma']);
      assertDeepEqual(names(S().filterTree(model, new Set(['missing', 'finExtra']), '')), ['Projet Beta', 'Projet Epsilon']);
    });

    it('la recherche lit le projet, le programme, le projet de Grist, les N° OPE et les financeurs ; un programme sans projet gardé disparaît', function () {
      const model = S().compute(input());
      const names = tree => tree.flatMap(group => group.projects.map(node => node.name));
      assertDeepEqual(names(S().filterTree(model, new Set(), 'gamma2')), ['Projet Gamma'], 'N° OPE (sans accents ni casse)');
      assertDeepEqual(names(S().filterTree(model, new Set(), 'idex')), ['Projet Alpha'], 'financeur');
      assertDeepEqual(names(S().filterTree(model, new Set(), 'sat')), ['Projet Beta'], 'programme de l\'export');
      assertDeepEqual(names(S().filterTree(model, new Set(), 'PROJETBE')), ['Projet Beta'], 'projet de Grist');
      const tree = S().filterTree(model, new Set(), 'epsilon');
      assertDeepEqual(tree.map(group => group.name), ['Programmation inconnue'], 'les programmes vides de résultat sont retirés');
    });
  });

  // ===========================================================================================================
  // Page
  const P = () => window.DashboardPage;
  const CG = () => window.ControlGestionPage;
  const byId = id => document.getElementById(id);
  const click = el => fireMouse(el, 'click');
  const norm = text => String(text).replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();
  const columnar = rows => {
    const columns = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(key => key !== 'id')));
    const out = { id: rows.map(row => row.id) };
    columns.forEach(col => { out[col] = rows.map(row => (row[col] === undefined ? null : row[col])); });
    return out;
  };
  const withAmounts = () => LIGNES().map(line => Object.assign({ Montant_attribue: 100000, Attribue_2025: 100000, totalCPConsomme: 1000, Consomme_AE: 2000 }, line));
  async function loadPage(extra) {
    const tables = Object.assign({
      Projets: PROJETS(), Programmes: [{ id: 1, Programme: 'FARE' }, { id: 2, Programme: 'SAT' }, { id: 3, Programme: 'ORPH' }], Lignes_OPE: withAmounts(), Depenses_OPE: [], Import_Financements: ROWS(),
      Structures: [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire un' }], Grands_Programmes: [{ id: 1, Nom: 'InnovationS' }, { id: 2, Nom: 'IdEx' }]
    }, extra || {});
    Object.entries(tables).forEach(([name, rows]) => window.__mockSetTable(name, columnar(rows)));
    window.__mockSetTable('_grist_Tables', { id: [1], tableId: ['Projets'] });
    window.__mockSetTable('_grist_Tables_column', { id: [], parentId: [], colId: [], type: [], widgetOptions: [], description: [] });
    await window.CoreGrist.loadColumnDescriptions();
    const loaded = await window.CoreGrist.loadAllTables();
    Object.entries(loaded).forEach(([name, data]) => window.CoreState.setTable(name, data));
    try { localStorage.removeItem(window.ImportWaitingLogic ? 'suiviProjetInnovationS:importBrouillon' : ''); } catch (err) { /* stockage bloqué */ }
    P().resetState(); P().resetPrefsRow(); CG().resetState();
    P().state.engine = 'maison';
    window.__TEST_CALLS__.length = 0;
    await CG().open();
    await waitFor(() => CG().state.status === 'ready' && !!byId('cg-root').querySelector('[data-cg-view]'), 'page contrôle de gestion affichée');
  }
  function unloadPage() { byId('view-controle-gestion').classList.add('hidden'); CG().resetState(); P().resetState(); P().resetPrefsRow(); }
  const toStructure = () => { click(byId('cg-root').querySelector('[data-cg-view="structure"]')); };
  const srows = () => Array.from(byId('cg-stbl').querySelectorAll('tr.cg-main')).map(row => row.getAttribute('data-cg-srow'));
  const sChip = key => byId('cg-root').querySelector(`[data-cg-sfilter="${key}"]`);

  describe('Page Contrôle de gestion — vue « Structure UB Invest »', function () {
    it('un sélecteur « Vue » dans le bandeau (aucune ligne de plus) bascule entre Montants et Structure ; la structure remplace le Financeur, montre les cartes, les programmes et les projets', async function () {
      await loadPage();
      assertEqual(byId('cg-root').querySelectorAll('.cg-top').length, 1, 'un seul bandeau');
      assertTrue(!!byId('cg-root').querySelector('[data-cg-fin]'), 'vue Montants : le financeur est là');
      toStructure();
      const root = byId('cg-root');
      assertEqual(root.querySelectorAll('.cg-top').length, 1, 'toujours un seul bandeau : pas de ligne de plus');
      assertEqual(root.querySelector('[data-cg-view="structure"]').getAttribute('aria-pressed'), 'true');
      assertEqual(root.querySelector('[data-cg-fin]'), null, 'le financeur ne s\'applique pas à la structure');
      assertIncludes(norm(root.textContent), 'Programme > Projet > Financements');
      assertEqual(norm(byId('cg-ssum').textContent), '4 projets sur 4');
      assertDeepEqual(srows(), ['projet alpha', 'projet gamma', 'projet epsilon', 'projet beta'], 'groupés par programme (FARE, Programmation inconnue, SAT), projets triés par nom');
      assertEqual(sChip('missing').querySelector('b').textContent, '1');
      assertEqual(sChip('finMissing').querySelector('b').textContent, '2');
      assertEqual(sChip('finExtra').querySelector('b').textContent, '1');
      assertEqual(sChip('confirm').querySelector('b').textContent, '0');
      const groups = Array.from(byId('cg-stbl').querySelectorAll('tr.cg-prog')).map(row => norm(row.textContent));
      assertTrue(/^FARE · 2 projets/.test(groups[0]) && /Programmation inconnue/.test(groups[1]) && /Inconnu de Grist/.test(groups[1]) && /^SAT/.test(groups[2]), groups.join(' | '));
      unloadPage();
    });

    it('un compteur filtre les projets, un second le rétablit ; « Tout afficher » vide filtre et recherche ; la recherche garde le focus', async function () {
      await loadPage();
      toStructure();
      click(sChip('missing'));
      assertDeepEqual(srows(), ['projet epsilon'], 'projets absents du Dashboard');
      assertEqual(sChip('missing').getAttribute('aria-pressed'), 'true');
      click(sChip('missing'));
      assertEqual(srows().length, 4);
      click(sChip('finMissing'));
      assertDeepEqual(srows(), ['projet alpha', 'projet gamma']);
      click(sChip('finExtra'));
      assertDeepEqual(srows(), ['projet alpha', 'projet gamma', 'projet beta'], 'plusieurs filtres s\'additionnent');
      click(byId('cg-sreset'));
      assertEqual(srows().length, 4);
      const input = byId('cg-search');
      input.focus(); input.value = 'idex'; input.dispatchEvent(new Event('input', { bubbles: true }));
      assertDeepEqual(srows(), ['projet alpha'], 'la recherche lit les financeurs');
      assertEqual(byId('cg-search'), input, 'le champ n\'est pas recréé pendant la frappe (il garde son focus)');
      assertEqual(byId('cg-sreset').hidden, false, '« Tout afficher » apparaît avec une recherche');
      unloadPage();
    });

    it('une ligne s\'ouvre au clic : ce qui diffère en clair et les financements d\'UB Invest avec leur état dans le Dashboard', async function () {
      await loadPage();
      toStructure();
      click(byId('cg-stbl').querySelector('[data-cg-srow="projet gamma"]'));
      const detail = byId('cg-stbl').querySelector('[data-cg-sdetail="projet gamma"]');
      assertEqual(detail.hidden, false);
      const text = norm(detail.textContent);
      assertIncludes(text, 'OPE-GAMMA2 : absente de Grist');
      assertIncludes(text, 'OPE-FREE : à relier au projet');
      assertIncludes(text, 'OPE-RH : portée par un autre projet');
      const states = Array.from(detail.querySelectorAll('.cg-fintbl tbody tr')).map(row => norm(row.lastElementChild.textContent));
      assertDeepEqual(states, ['Dans le Dashboard', 'OPE absente de Grist', 'OPE à relier au projet', 'OPE d\'un autre projet']);
      assertTrue(!!detail.querySelector('[data-cg-project]') && !!detail.querySelector('[data-cg-simport]'), 'ouvrir le projet, voir le dossier dans l\'import');
      click(byId('cg-stbl').querySelector('[data-cg-srow="projet beta"]'));
      const beta = norm(byId('cg-stbl').querySelector('[data-cg-sdetail="projet beta"]').textContent);
      assertIncludes(beta, 'Programme « SAT » dans UB Invest, « FARE » pour le projet de Grist');
      assertIncludes(beta, 'OPE-BETA-X en trop');
      assertIncludes(beta, 'IdEx');
      click(byId('cg-stbl').querySelector('[data-cg-srow="projet gamma"]'));
      assertEqual(byId('cg-stbl').querySelector('[data-cg-sdetail="projet gamma"]').hidden, true, 'un second clic referme');
      unloadPage();
    });

    it('un projet absent du Dashboard le dit sans inventer de projet ; en bas de page, ce que Grist porte sans dossier d\'export', async function () {
      await loadPage();
      toStructure();
      const row = byId('cg-stbl').querySelector('[data-cg-srow="projet epsilon"]');
      assertIncludes(norm(row.textContent), 'Absent du Dashboard');
      click(row);
      assertIncludes(norm(byId('cg-stbl').querySelector('[data-cg-sdetail="projet epsilon"]').textContent), 'Projet absent du Dashboard');
      assertEqual(byId('cg-stbl').querySelector('[data-cg-sdetail="projet epsilon"]').querySelector('[data-cg-project]'), null, 'pas de projet à ouvrir');
      const extra = norm(byId('cg-root').querySelector('#cg-h-extra').parentElement.textContent);
      assertIncludes(extra, 'PROJETOR');
      assertIncludes(extra, 'OPE-ORPH, OPE-RH');
      assertIncludes(extra, 'ORPH');
      unloadPage();
    });

    it('« Voir ce dossier dans l\'import » ouvre l\'import sur ce dossier', async function () {
      await loadPage();
      toStructure();
      click(byId('cg-stbl').querySelector('[data-cg-srow="projet epsilon"]'));
      const page = window.ImportHistoriquePage, original = page.open;
      let opened = 0;
      page.open = () => { opened += 1; return Promise.resolve(); };
      try {
        click(byId('cg-stbl').querySelector('[data-cg-sdetail="projet epsilon"] [data-cg-simport]'));
        await wait(30);
        assertEqual(opened, 1);
      } finally { page.open = original; unloadPage(); }
    });

    it('revenir à « Montants » retrouve le tableau par N° OPE ; la vue Structure garde ses filtres d\'une visite à l\'autre', async function () {
      await loadPage();
      toStructure();
      click(sChip('missing'));
      click(byId('cg-root').querySelector('[data-cg-view="montants"]'));
      assertTrue(!!byId('cg-tbl').querySelector('tr.cg-main'), 'tableau par N° OPE');
      assertTrue(!!byId('cg-root').querySelector('[data-cg-fin]'));
      toStructure();
      assertEqual(sChip('missing').getAttribute('aria-pressed'), 'true');
      assertDeepEqual(srows(), ['projet epsilon']);
      unloadPage();
    });

    it('lecture seule (rien n\'est écrit) ; sans export d\'UB Invest, un message clair et aucune erreur', async function () {
      await loadPage();
      toStructure();
      const writes = window.__TEST_CALLS__.filter(call => /^(Add|Update|Remove|BulkAdd|BulkUpdate)/.test(call.action || call.type || ''));
      assertEqual(writes.filter(call => call.table !== 'Preferences_Widget').length, 0, 'lecture seule');
      unloadPage();
      await loadPage({ Import_Financements: [] });
      toStructure();
      assertIncludes(norm(byId('cg-root').textContent), 'Aucun export UB Invest dans Grist');
      assertEqual(byId('cg-stbl'), null);
      unloadPage();
    });
  });
})();
