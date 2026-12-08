/**
 * Non-regression suite : Dashboard, « N décisions » d'UB Invest sur une OPE et triangle d'alerte « À régler » (04/12/2026).
 *
 * Antoine : « 1. sur un projet, une OPE ou tout élément encore à régler dans la review, un petit triangle d'alerte ; 2. OPE-2024-0020 a deux lignes sur UB Invest (2023 et 2026, une réattribution),
 * mais sur mon Dashboard j'ai la somme fusionnée des deux et pas le tag Réattribution : c'est normal ? on peut faire mieux ? ».
 * La ligne OPE additionne toutes les décisions : l'export réunit les décisions d'une ligne de financement en une valeur et garde le détail dans « Détail des décisions » (Detail_decisions, JSON) : on le relit,
 * comme la page d'import. Le widget n'affirme jamais « réattribution » : seul le Type d'une ligne de Projets le dit.
 * Suite (même jour, 14:32) : « au survol du triangle, qu'il indique le souci ; au clic, qu'on arrive sur l'ancre du projet dans l'import » : `causes` / `opeCauses` / `keys` de ImportWaitingLogic, infobulle du triangle,
 * clic qui ouvre l'import sur la ligne du projet (filtres levés pour la visite, ligne éclairée).
 * Règles pures : js/pages/dashboard-logic.js (decisionSplit, decisionsOfOpe), js/pages/import-waiting-logic.js (openCodes, causes) ; page : js/pages/page-dashboard.js. Données fictives.
 */
(function () {
  'use strict';

  const L = () => window.DashboardLogic;
  const W = () => window.ImportWaitingLogic;
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const columnar = rows => {
    const columns = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(key => key !== 'id')));
    const out = { id: rows.map(row => row.id) };
    columns.forEach(col => { out[col] = rows.map(row => (row[col] === undefined ? null : row[col])); });
    return out;
  };

  // Le détail des décisions d'une ligne d'export : JSON [{ n, d, a, s }] (numéro, date, montant attribué, statuts).
  const detail = list => JSON.stringify(list.map(([n, d, a, st]) => ({ n, d, a, s: st || 'Accepté' })));
  const lineOf = (id, ope, extra) => Object.assign({ id, N_OPE: ope, Financeur: 'InnovationS' }, extra);
  const LINES = () => [
    // OPE-ALPHA : deux décisions (20231220_1 : 120 000 €, 20260119_1 : 180 000 €), dans le désordre
    lineOf(1, 'OPE-ALPHA', { Montant_attribue: 300000, N_decision: '20231220_1, 20260119_1', Detail_decisions: detail([['20260119_1', '2026-01-19', 180000], ['20231220_1', '2023-12-20', 120000]]) }),
    lineOf(2, 'OPE-SEULE', { Montant_attribue: 50000, Detail_decisions: detail([['20240101_1', '2024-01-01', 50000]]) }),
    // OPE-COFIN : la même décision chez deux financeurs = un co-financement, pas deux décisions
    lineOf(3, 'OPE-COFIN', { Montant_attribue: 70000, Detail_decisions: detail([['20240301_1', '2024-03-01', 70000]]) }),
    lineOf(4, 'OPE-COFIN', { Financeur: 'IdEx', Montant_attribue: 30000, Detail_decisions: detail([['20240301_1', '2024-03-01', 30000]]) }),
    // OPE-REFUS : une décision refusée à 0 € ne compte pas
    lineOf(5, 'OPE-REFUS', { Montant_attribue: 40000, Detail_decisions: detail([['20240401_1', '2024-04-01', 40000], ['20250401_1', '2025-04-01', 0, 'Refusé']]) }),
    // OPE-PROLONG : une prolongation acceptée sans montant est une décision de plus
    lineOf(6, 'OPE-PROLONG', { Montant_attribue: 100000, Detail_decisions: detail([['20240501_1', '2024-05-01', 100000], ['20250501_1', '2025-05-01', 0, 'Accepté']]) }),
    // OPE-ANCIEN : export sans détail ; OPE-ABIME : JSON illisible
    lineOf(7, 'OPE-ANCIEN', { Montant_attribue: 10000, N_decision: '20240601_1, 20250601_1' }),
    lineOf(8, 'OPE-ABIME', { Montant_attribue: 10000, Detail_decisions: '{pas du json' })
  ];

  describe('Dashboard — décisions d\'UB Invest d\'une OPE (règles pures)', function () {
    it('deux décisions sur une OPE : de la plus ancienne à la plus récente, avec leur date et leur montant ; une seule décision, ou la même chez deux financeurs : rien à signaler', function () {
      const split = L().decisionSplit(LINES());
      const alpha = L().decisionsOfOpe(split, [L().opeKey('OPE-ALPHA')]);
      assertEqual(alpha.length, 2);
      assertDeepEqual(alpha.map(item => item.number), ['20231220_1', '20260119_1'], 'la plus ancienne d\'abord, quel que soit l\'ordre de l\'export');
      assertDeepEqual(alpha.map(item => item.att), [120000, 180000]);
      assertDeepEqual(alpha.map(item => item.date), ['2023-12-20', '2026-01-19']);
      assertDeepEqual(L().decisionsOfOpe(split, [L().opeKey('OPE-SEULE')]), [], 'une seule décision');
      assertDeepEqual(L().decisionsOfOpe(split, [L().opeKey('OPE-COFIN')]), [], 'même décision, deux financeurs : un co-financement, pas deux décisions');
      assertEqual(split.get(L().opeKey('OPE-COFIN'))[0].att, 100000, 'les deux financeurs s\'additionnent sur la décision');
      assertDeepEqual(split.get(L().opeKey('OPE-COFIN'))[0].financeurs, ['InnovationS', 'IdEx']);
      assertDeepEqual(L().decisionsOfOpe(split, [L().opeKey('OPE-REFUS')]), [], 'une décision refusée à 0 € ne compte pas');
      assertDeepEqual(L().decisionsOfOpe(split, [L().opeKey('OPE-INCONNUE')]), []);
      assertDeepEqual(L().decisionsOfOpe(null, ['x']), []);
    });

    it('une prolongation acceptée sans montant est une décision de plus ; un export sans le détail (ancien) ou au JSON illisible ne donne rien, sans erreur', function () {
      const split = L().decisionSplit(LINES());
      const prolong = L().decisionsOfOpe(split, [L().opeKey('OPE-PROLONG')]);
      assertDeepEqual(prolong.map(item => item.att), [100000, 0]);
      assertDeepEqual(L().decisionsOfOpe(split, [L().opeKey('OPE-ANCIEN')]), [], 'sans « Détail des décisions » : rien à dire (le N° de décision réunit tout)');
      assertDeepEqual(L().decisionsOfOpe(split, [L().opeKey('OPE-ABIME')]), []);
      assertEqual(L().decisionSplit(null).size, 0);
    });

    it('deux lignes OPE d\'un même projet : leurs décisions se fusionnent par numéro', function () {
      const split = L().decisionSplit(LINES());
      const merged = L().decisionsOfOpe(split, [L().opeKey('OPE-SEULE'), L().opeKey('OPE-PROLONG')]);
      assertDeepEqual(merged.map(item => item.number), ['20240101_1', '20240501_1', '20250501_1']);
    });

    it('le jeu de données du Dashboard porte les décisions sur l\'OPE du projet qui en porte l\'attribué, jamais sur celui qui la partage', function () {
      const lignes = [{ id: 1, N_OPE: 'OPE-ALPHA', Montant_attribue: 300000, Attribue_2023: 120000, Attribue_2026: 180000, totalCPConsomme: 0, Consomme_AE: 0 }];
      const projets = [
        { id: 1, Acronyme: 'MERE', Projet: 'Mère', Programme: 1, Statut_operationnel_projet: 'en cours', Ligne_OPE: ['L', 1] },
        { id: 2, Acronyme: 'FILLE', Projet: 'Mère', Programme: 1, Statut_operationnel_projet: 'en cours', Ligne_OPE: ['L', 1], Projet_Parent_le_cas_echeant_: 1, Type_projet: 'Réattribution' }
      ];
      const dataset = L().buildDataset({ projets, programmes: [{ id: 1, Programme: 'P1' }], lignes, decisions: L().decisionSplit(LINES()) });
      const byAcr = acr => dataset.projects.find(project => project.acronyme === acr);
      assertEqual(byAcr('MERE').opes[0].decisions.length, 2);
      assertEqual(byAcr('FILLE').opes[0].decisions.length, 0, 'la ligne rattachée partage l\'OPE : elle n\'en répète pas les décisions');
      const model = L().compute(dataset, Object.assign(L().defaultState(), { reattrib: 'flat' }));
      const mere = model.groups[0].projects.find(entry => entry.project.acronyme === 'MERE');
      assertEqual(mere.opes[0].decisions.length, 2, 'repris par la ligne OPE de la liste');
    });
  });

  describe('Projets « À régler » dans la review : les lignes OPE ouvertes (règles pures)', function () {
    const STRUCTURES = [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire un' }, { id: 2, Acronyme: 'LAB2', Nom_Complet: 'Laboratoire deux' }];
    const exp = (id, projet, ope, extra) => Object.assign({
      id, Lot: '2026-11-30T09:00:00Z', Programme: 'FARE', Projet: projet, Financeur: 'InnovationS', N_OPE: ope, Ligne_budgetaire: 'CRB / SO',
      Date_debut: UTC(2024, 1, 1), Date_fin: UTC(2027, 12, 31), Structure: 'LAB1', Montant_attribue: 1000
    }, extra);
    const proj = (id, name, extra) => Object.assign({ id, Acronyme: name.replace(/\s+/g, '').slice(0, 8).toUpperCase(), Projet: name, Programme: 1, Statut_operationnel_projet: 'en cours', Date_debut_Projet: UTC(2024, 1, 1), Date_de_fin_Projet: UTC(2027, 12, 31) }, extra);
    const PROJETS = [proj(30, 'Projet Alpha', { Ligne_OPE: ['L', 1] }), proj(31, 'Projet Beta', { Ligne_OPE: ['L', 2] })];
    const LIGNES = [{ id: 1, N_OPE: 'OPE-ALPHA', installe_chez: 1, Type_ligne_OPE: 'Projet' }, { id: 2, N_OPE: 'OPE-BETA', installe_chez: 1, Type_ligne_OPE: 'Projet' }];
    const compute = rows => W().compute({ rows, lots: [], projets: PROJETS, lignes: LIGNES, programmes: [{ id: 1, Programme: 'FARE' }], structures: STRUCTURES, now: Date.UTC(2026, 11, 4) });

    it('une structure d\'export différente de celle de la ligne OPE (orange) laisse le projet « à régler » et nomme la ligne ouverte ; une ligne conforme n\'est pas ouverte', function () {
      const result = compute([exp(1, 'Projet Alpha', 'OPE-ALPHA', { Structure: 'LAB2' }), exp(2, 'Projet Beta', 'OPE-BETA')]);
      const alpha = result.byProject.get(30);
      assertEqual(alpha.status, 'todo');
      assertDeepEqual(alpha.openCodes, ['OPE-ALPHA'], 'la ligne OPE concernée');
      const beta = result.byProject.get(31);
      assertTrue(!beta || beta.status !== 'todo', 'Beta est conforme : rien à régler');
    });

    it('un projet « prêt à écrire » ou mis de côté n\'a pas de ligne ouverte', function () {
      const later = JSON.stringify({ v: 1, edits: [['projet alpha|later', '1']], decisions: [] });
      const result = W().compute({ rows: [exp(1, 'Projet Alpha', 'OPE-ALPHA', { Structure: 'LAB2' })], lots: [], projets: PROJETS, lignes: LIGNES, programmes: [{ id: 1, Programme: 'FARE' }], structures: STRUCTURES, draftJson: later, now: Date.UTC(2026, 11, 4) });
      assertEqual(result.byProject.get(30).status, 'later');
      assertDeepEqual(result.byProject.get(30).openCodes, []);
      assertDeepEqual(result.byProject.get(30).causes, [], 'mis de côté : plus rien à régler, donc aucun souci à afficher');
    });

    it('chaque projet « à régler » dit son souci précis (la structure qui diffère, avec les deux valeurs) et la ligne du tableau d\'import où le retrouver', function () {
      const result = compute([exp(1, 'Projet Alpha', 'OPE-ALPHA', { Structure: 'LAB2' }), exp(2, 'Projet Beta', 'OPE-BETA')]);
      const alpha = result.byProject.get(30);
      assertDeepEqual(alpha.causes, ['structure de OPE-ALPHA : Grist « LAB1 » ≠ UB Invest « LAB2 »'], 'les deux valeurs en clair');
      assertDeepEqual(alpha.opeCauses, { 'OPE-ALPHA': ['structure de OPE-ALPHA : Grist « LAB1 » ≠ UB Invest « LAB2 »'] }, 'le souci est aussi rangé par N° OPE : la ligne OPE du Dashboard ne montre que le sien');
      assertEqual(alpha.key, 'projet alpha', 'l\'ancre : la ligne du projet dans le tableau d\'import');
      assertDeepEqual(alpha.keys, ['projet alpha']);
      const beta = result.byProject.get(31);
      assertTrue(!beta || !(beta.causes || []).length, 'un projet conforme n\'a aucun souci');
    });

    it('les autres soucis sont nommés comme dans le tableau : structure inconnue, dates, rapprochement à trancher ou à confirmer, N° OPE d\'un autre projet', function () {
      const causesOf = (rows, id) => { const info = compute(rows).byProject.get(id); return info ? info.causes : null; };
      assertDeepEqual(causesOf([exp(1, 'Projet Alpha', 'OPE-ALPHA', { Structure: 'ZZZ' })], 30), ['structure de OPE-ALPHA « ZZZ » : Structure inconnue dans Grist']);
      assertDeepEqual(causesOf([exp(1, 'Projet Alpha', 'OPE-ALPHA', { Date_fin: UTC(2023, 1, 1) })], 30), ['fin de l\'OPE « 01/01/2023 » : Fin avant l\'ouverture']);
      assertEqual(causesOf([exp(1, 'Projet Alpha', 'OPE-ALPHA', { Date_debut: UTC(2025, 3, 1) })], 30), null, '07/12/2026 : le début n\'est plus une date à régler (c\'est celle de l\'instance ; Date_debut_Projet n\'est pas traitée) : plus de cause « début : Grist ≠ export »');
      const near = causesOf([exp(1, 'Projet Alpha 2', 'OPE-NEUF')], 30);
      assertEqual(near.length, 1);
      assertTrue(/^rapprochement à confirmer : titre complet proche/.test(near[0]), near[0]);
      const twin = W().compute({ rows: [exp(1, 'Projet Delta', 'OPE-ZZZ')], lots: [], programmes: [{ id: 1, Programme: 'FARE' }], structures: STRUCTURES, now: Date.UTC(2026, 11, 4),
        projets: PROJETS.concat([proj(32, 'Projet Delta', { Ligne_OPE: ['L', 3] }), proj(33, 'Projet Delta', { Ligne_OPE: ['L', 4] })]), lignes: LIGNES.concat([{ id: 3, N_OPE: 'OPE-D1', installe_chez: 1, Type_ligne_OPE: 'Projet' }, { id: 4, N_OPE: 'OPE-D2', installe_chez: 1, Type_ligne_OPE: 'Projet' }]) });
      assertDeepEqual(twin.byProject.get(32).causes, ['rapprochement à trancher : Plusieurs projets de Grist portent ce nom']);
    });

    it('le souci d\'une date est tiré d\'une case de projet : il reste au niveau du projet, aucune ligne OPE ne le porte', function () {
      const info = compute([exp(1, 'Projet Alpha', 'OPE-ALPHA', { Date_fin: UTC(2023, 1, 1) })]).byProject.get(30);
      assertDeepEqual(info.openCodes, []);
      assertDeepEqual(info.opeCauses, {});
      assertEqual(info.causes.length, 1);
    });
  });

  // ===========================================================================================================
  // Page
  const P = () => window.DashboardPage;
  const byId = id => document.getElementById(id);
  const view = () => byId('view-dashboard');
  const click = el => fireMouse(el, 'click');
  const norm = text => String(text).replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }];
  const STRUCTURES = [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire un' }, { id: 2, Acronyme: 'LAB2', Nom_Complet: 'Laboratoire deux' }];
  const p = (id, acr, name, extra) => Object.assign({ id, Acronyme: acr, Projet: name, Programme: 1, Statut_operationnel_projet: 'en cours', Date_debut_Projet: UTC(2024, 1, 1), Date_de_fin_Projet: UTC(2027, 12, 31) }, extra);
  // ALPHA : 2 décisions, une seule ligne dans Projets ; BETA : 2 décisions et une ligne de réattribution rattachée ; GAMMA : une seule décision.
  const PROJETS = [
    p(1, 'ALPHA', 'Projet Alpha', { Ligne_OPE: ['L', 1] }),
    p(2, 'BETA', 'Projet Beta', { Ligne_OPE: ['L', 2] }),
    p(3, 'BETAREAT', 'Projet Beta', { Ligne_OPE: ['L', 2], Projet_Parent_le_cas_echeant_: 2, Type_projet: 'Réattribution' }),
    p(4, 'GAMMA', 'Projet Gamma', { Ligne_OPE: ['L', 3] })
  ];
  const ligne = (id, code, att) => ({ id, N_OPE: code, installe_chez: 1, Type_ligne_OPE: 'Projet', Montant_attribue: att, Attribue_2023: 120000, Attribue_2026: att - 120000, totalCPConsomme: 1000, Consomme_AE: 2000 });
  const LIGNES = [ligne(1, 'OPE-ALPHA', 300000), ligne(2, 'OPE-BETA', 300000), { id: 3, N_OPE: 'OPE-GAMMA', installe_chez: 1, Type_ligne_OPE: 'Projet', Montant_attribue: 50000, Attribue_2024: 50000, totalCPConsomme: 1000, Consomme_AE: 2000 }];
  const exp = (id, projet, ope, number, extra) => Object.assign({
    id, Lot: '2026-11-30T09:00:00Z', Programme: 'FARE', Projet: projet, Financeur: 'InnovationS', N_OPE: ope, N_decision: number, Ligne_budgetaire: 'CRB / SO',
    Date_debut: UTC(2024, 1, 1), Date_fin: UTC(2027, 12, 31), Structure: 'LAB1', Statuts: 'Accepté'
  }, extra);
  const TWO = detail([['20231220_1', '2023-12-20', 120000], ['20260119_1', '2026-01-19', 180000]]);
  const EXPORT = () => [
    exp(1, 'Projet Alpha', 'OPE-ALPHA', '20231220_1, 20260119_1', { Montant_attribue: 300000, Attribue_2023: 120000, Attribue_2026: 180000, Structure: 'LAB2', Detail_decisions: TWO }),
    exp(2, 'Projet Beta', 'OPE-BETA', '20231220_1, 20260119_1', { Montant_attribue: 300000, Attribue_2023: 120000, Attribue_2026: 180000, Detail_decisions: TWO }),
    exp(3, 'Projet Gamma', 'OPE-GAMMA', '20240101_1', { Montant_attribue: 50000, Attribue_2024: 50000, Detail_decisions: detail([['20240101_1', '2024-01-01', 50000]]) })
  ];
  async function loadPage(tables, options) {
    const base = { Projets: PROJETS, Programmes: PROGRAMMES, Structures: STRUCTURES, Lignes_OPE: LIGNES, Depenses_OPE: [], Import_Financements: EXPORT() };
    Object.entries(Object.assign(base, tables || {})).forEach(([name, rows]) => window.__mockSetTable(name, columnar(rows)));
    window.__mockSetTable('_grist_Tables', { id: [1], tableId: ['Projets'] });
    window.__mockSetTable('_grist_Tables_column', { id: [], parentId: [], colId: [], type: [], widgetOptions: [], description: [] });
    await window.CoreGrist.loadColumnDescriptions();
    const loaded = await window.CoreGrist.loadAllTables();
    Object.entries(loaded).forEach(([name, data]) => window.CoreState.setTable(name, data));
    try { localStorage.removeItem(W().DRAFT_STORAGE_KEY); } catch (err) { /* stockage bloqué */ }
    P().resetState(); P().resetPrefsRow();
    P().state.engine = 'maison';
    if (options && options.flat) P().state.reattrib = 'flat';
    view().classList.remove('hidden');
    window.renderDashboard();
    await waitFor(() => P().state.expensesState === 'ready', 'dépenses lues');
    await wait(80); // le calcul des projets « À régler » se fait juste après le dessin de la liste
  }
  function unloadPage() { view().classList.add('hidden'); P().resetState(); P().resetPrefsRow(); }
  const openAll = () => { view().querySelectorAll('.db-vhead').forEach(head => { if (head.getAttribute('aria-expanded') !== 'true') click(head); }); };
  const prow = acr => Array.from(view().querySelectorAll('.db-prow:not(.db-kid)')).find(row => row.querySelector('.db-acr') && row.querySelector('.db-acr').textContent === acr);
  const openProject = acr => { const toggle = prow(acr).querySelector('[data-db-exp]'); if (toggle.getAttribute('aria-expanded') !== 'true') click(toggle); };
  const orowsOf = acr => { openProject(acr); const row = prow(acr); const out = []; let el = row.nextElementSibling; while (el && !el.classList.contains('db-prow') && !el.classList.contains('db-vol')) { if (el.classList.contains('db-exp')) out.push(...el.querySelectorAll('.db-orow')); el = el.nextElementSibling; } return out; };

  describe('Dashboard — « 2 décisions » : la somme fusionnée de deux décisions d\'UB Invest se lit', function () {
    it('un projet à une seule ligne dans Projets et deux décisions sur son OPE porte « 2 décisions » (ligne projet) avec le détail et l\'invitation à créer la ligne de réattribution', async function () {
      await loadPage();
      openAll();
      const badge = prow('ALPHA').querySelector('[data-db-decisions-badge]');
      assertTrue(!!badge, 'pastille sur la ligne projet');
      assertEqual(norm(badge.textContent), '2 décisions');
      assertIncludes(badge.title, '20231220_1 (déc. 2023) : 120 000 €');
      assertIncludes(badge.title, '20260119_1 (janv. 2026) : 180 000 €');
      assertIncludes(badge.title, 'leur somme est l\'attribué affiché');
      assertIncludes(badge.title, 'ce projet n\'a qu\'une ligne');
      assertTrue(!/réattribution\b(?! ou une prolongation)/i.test(badge.textContent), 'jamais affirmé : le Type d\'une ligne le dit');
      unloadPage();
    });

    it('la ligne OPE a la même pastille ; son volet liste les décisions avec leur date et leur montant', async function () {
      await loadPage();
      openAll();
      const orow = orowsOf('ALPHA')[0];
      const badge = orow.querySelector('[data-db-decisions-badge]');
      assertEqual(norm(badge.textContent), '2 décisions');
      click(orow.querySelector('[data-db-ope]'));
      const note = view().querySelector('[data-db-decisions]');
      assertTrue(!!note, 'volet de l\'OPE');
      const text = norm(note.textContent);
      assertIncludes(text, '20231220_1 (déc. 2023) 120 000 €');
      assertIncludes(text, '20260119_1 (janv. 2026) 180 000 €');
      assertIncludes(text, 'Leur somme est l\'attribué de l\'OPE');
      unloadPage();
    });

    it('un projet qui a déjà sa ligne de réattribution n\'a pas la pastille sur sa ligne (la ligne rattachée le dit), mais sa ligne OPE la garde ; une OPE à une décision n\'a rien', async function () {
      await loadPage();
      openAll();
      assertEqual(prow('BETA').querySelector('[data-db-decisions-badge]'), null, 'ligne projet : la réattribution rattachée est déjà là');
      const orow = orowsOf('BETA')[0];
      assertTrue(!!orow.querySelector('[data-db-decisions-badge]'), 'ligne OPE');
      assertTrue(!/ce projet n'a qu'une ligne/.test(orow.querySelector('[data-db-decisions-badge]').title), 'pas d\'invitation à créer une ligne : elle existe');
      assertEqual(prow('GAMMA').querySelector('[data-db-decisions-badge]'), null);
      assertEqual(orowsOf('GAMMA')[0].querySelector('[data-db-decisions-badge]'), null);
      unloadPage();
    });

    it('sans export d\'UB Invest (table vide), aucune pastille et aucune erreur', async function () {
      await loadPage({ Import_Financements: [] });
      openAll();
      assertEqual(view().querySelectorAll('[data-db-decisions-badge]').length, 0);
      assertTrue(view().querySelectorAll('.db-prow').length >= 3, 'la liste est affichée');
      unloadPage();
    });
  });

  describe('Dashboard — triangle d\'alerte : projet ou OPE encore « À régler » dans la review', function () {
    it('le projet « À régler » a un triangle sur sa ligne, sa ligne OPE ouverte aussi ; les projets conformes n\'en ont pas', async function () {
      await loadPage();
      openAll();
      const mark = prow('ALPHA').querySelector('.db-todo');
      assertTrue(!!mark, 'triangle sur la ligne du projet : sa structure d\'export diffère de celle de la ligne OPE');
      assertIncludes(mark.title, 'à régler dans l\'import UB Invest');
      assertTrue(mark.hasAttribute('data-db-import-open'), 'le clic ouvre l\'import');
      assertTrue(!!mark.getAttribute('aria-label'));
      assertTrue(!!orowsOf('ALPHA')[0].querySelector('.db-todo'), 'triangle sur la ligne OPE concernée');
      assertEqual(prow('BETA').querySelector('.db-todo'), null, 'projet conforme');
      assertEqual(orowsOf('BETA')[0].querySelector('.db-todo'), null);
      assertEqual(prow('GAMMA').querySelector('.db-todo'), null);
      unloadPage();
    });

    it('« Plus tard » (mis de côté) ou « prêt à écrire » : pas de triangle, seulement « À régler »', async function () {
      const later = [{ id: 1, Contenu: JSON.stringify({ v: 1, edits: [['projet alpha|later', '1']], decisions: [] }), Nb_choix: 1, Modifie_le: 100 }];
      await loadPage({ Import_Brouillon: later });
      openAll();
      assertEqual(prow('ALPHA').querySelector('.db-todo'), null, 'mis de côté : plus à régler');
      unloadPage();
    });

    it('au survol, le triangle du projet dit le souci précis (les deux valeurs, la ligne OPE), invite à ouvrir l\'import sur ce projet ; celui de la ligne OPE ne dit que le sien', async function () {
      await loadPage();
      openAll();
      const mark = prow('ALPHA').querySelector('.db-todo');
      const lines = mark.title.split('\n');
      assertEqual(lines[0], 'ALPHA : à régler dans l\'import UB Invest');
      assertEqual(lines[1], '• structure de OPE-ALPHA : Grist « LAB1 » ≠ UB Invest « LAB2 »');
      assertIncludes(lines[lines.length - 1], 'ouvrir l\'import sur ce projet');
      assertEqual(lines.length, 3, 'une cause, pas de bruit');
      assertDeepEqual(JSON.parse(mark.getAttribute('data-db-import-keys')), ['projet alpha'], 'l\'ancre du projet dans l\'import');
      const orowMark = orowsOf('ALPHA')[0].querySelector('.db-todo');
      assertIncludes(orowMark.title, '• structure de OPE-ALPHA : Grist « LAB1 » ≠ UB Invest « LAB2 »');
      assertIncludes(orowMark.title, 'OPE OPE-ALPHA : à régler');
      unloadPage();
    });

    it('au-delà de 5 soucis, l\'infobulle en compte les autres au lieu de grandir sans fin', function () {
      const info = { anomalies: 8, key: 'k', keys: ['k'], causes: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] };
      const html = window.DashboardPage.todoMarkHtml(info, 'ALPHA');
      const title = new DOMParser().parseFromString(html, 'text/html').querySelector('button').title.split('\n');
      assertEqual(title.length, 1 + 5 + 1 + 1, 'en-tête, 5 soucis, « … et 3 autres », invitation');
      assertEqual(title[6], '… et 3 autres');
    });

    it('le clic sur le triangle ouvre l\'import', async function () {
      await loadPage();
      openAll();
      const page = window.ImportHistoriquePage, original = page.open;
      let opened = 0;
      page.open = () => { opened += 1; return Promise.resolve(); };
      try {
        click(prow('ALPHA').querySelector('.db-todo'));
        assertEqual(opened, 1);
      } finally { page.open = original; unloadPage(); }
    });

    // Le clic arrive sur la ligne du projet dans l'import (Antoine, 04/12/2026) : l'import s'ouvre pour de vrai (tables fictives), la ligne est trouvée, centrée et éclairée.
    const importRow = key => Array.from(document.querySelectorAll('#ih-root tr.ih-tr[data-ih-entry]')).find(tr => tr.getAttribute('data-ih-entry') === key);
    const closeImport = () => { window.ImportHistoriquePage.resetState(); const root = document.getElementById('ih-root'); if (root) root.innerHTML = ''; document.getElementById('view-import-historique').classList.add('hidden'); };
    const withScrollSpy = async fn => {
      const seen = [], original = Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView = function () { seen.push(this); };
      try { await fn(seen); } finally { Element.prototype.scrollIntoView = original; }
    };

    it('le clic sur le triangle ouvre l\'import SUR la ligne du projet : elle est centrée à l\'écran et éclairée un instant', async function () {
      await loadPage();
      openAll();
      await withScrollSpy(async seen => {
        click(prow('ALPHA').querySelector('.db-todo'));
        await waitFor(() => !!importRow('projet alpha') && seen.length > 0, 'l\'import est ouvert sur le projet');
        const tr = importRow('projet alpha');
        assertEqual(seen[seen.length - 1], tr, 'la ligne du projet est celle qui défile jusqu\'au centre');
        assertTrue(tr.classList.contains('db-flash'), 'ligne éclairée');
        assertEqual(window.ImportHistoriquePage.state.tab, 'ubinvest');
      });
      closeImport();
      unloadPage();
    });

    it('si une puce, la recherche, le financeur ou un filtre de colonne cache la ligne, ils sont levés pour cette visite : on arrive quand même sur le projet', async function () {
      await loadPage();
      openAll();
      const page = window.ImportHistoriquePage, original = page.open;
      page.open = async function () {
        await original.apply(this, arguments);
        page.state.filter = 'same'; page.state.search = 'zzz-introuvable'; window.DashboardPage.setBailleurs('idex'); page.state.colHide = { name: new Set(['projet alpha']) };
        page.render();
      };
      try {
        await withScrollSpy(async seen => {
          assertEqual(importRow('projet alpha'), undefined, 'avant le clic : la ligne n\'est pas affichée');
          click(prow('ALPHA').querySelector('.db-todo'));
          await waitFor(() => !!importRow('projet alpha') && seen.length > 0, 'le projet est retrouvé malgré les filtres');
          assertEqual(page.state.filter, 'all');
          assertEqual(page.state.search, '');
          assertEqual(window.DashboardPage.bailleurMode(), 'both', 'le financeur du sous-header qui masquait la ligne est levé aussi');
          assertDeepEqual(page.state.colHide, {});
        });
      } finally { page.open = original; window.DashboardPage.setBailleurs('inn'); closeImport(); unloadPage(); }
    });

    it('un bouton « dans l\'import » sans ancre (ou un export illisible) ouvre simplement l\'import, sans erreur', async function () {
      await loadPage();
      openAll();
      const page = window.ImportHistoriquePage, original = page.open;
      let opened = 0;
      page.open = () => { opened += 1; return Promise.resolve(); };
      try {
        const bare = document.createElement('button');
        bare.setAttribute('data-db-import-open', '');
        view().appendChild(bare);
        click(bare);
        await wait(30);
        assertEqual(opened, 1);
        const broken = document.createElement('button');
        broken.setAttribute('data-db-import-open', ''); broken.setAttribute('data-db-import-keys', '{pas du json');
        view().appendChild(broken);
        click(broken);
        await wait(30);
        assertEqual(opened, 2, 'une ancre illisible n\'empêche pas l\'ouverture');
        bare.remove(); broken.remove();
      } finally { page.open = original; unloadPage(); }
    });

    it('sans export d\'UB Invest : aucun triangle', async function () {
      await loadPage({ Import_Financements: [] });
      openAll();
      assertEqual(view().querySelectorAll('.db-todo').length, 0);
      unloadPage();
    });
  });
})();
