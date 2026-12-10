/**
 * Non-regression suite : la part de chaque projet dans ses OPE, posée « sans masse » par l'import UB Invest — 10/12/2026.
 *
 * Antoine : « la part de chaque projet est forcément dispo sur UB Invest puisque les attributions se font par projet » ; « sur Grist il y a plein de colonnes de budget, il faut trouver comment bien les remplir depuis
 * l'import » ; « les années 2022 à 2025, il me semble que des colonnes ont été créées pour cela » ; « je te propose une colonne "sans masse" plutôt que de deviner et de risquer des erreurs ; dans la modale projet,
 * uniquement quand la colonne est non vide, la rajouter dans les tableaux de budget ».
 *
 *  - une colonne par année et par rang, comme les trois masses : `c2024_M00_Sans_masse`, `c2024_M00_Sans_masse_2`… (CoreOpes) ; hors de `NATURES` (la fiche ne la saisit pas), mais comptée partout où l'on additionne ;
 *  - l'import pose, pour chaque projet de l'export et chaque OPE de ce projet, SA part d'UB Invest (les lignes de ce dossier, jamais le total de l'OPE), année par année ; le reste que l'export ne répartit pas va
 *    sur l'année du N° OPE ; les trois masses déjà saisies dans la fiche ne sont JAMAIS touchées : seul ce qu'elles ne couvrent pas va « sans masse » ;
 *  - une case de rang qui porte plusieurs OPE ne se découpe pas : rien n'est écrit, la raison est dite ; une colonne calculée n'est jamais écrite ;
 *  - les colonnes manquantes sont créées juste avant d'écrire (Numeric, avec leur bulle d'aide) ; un projet créé par l'import reçoit sa part avec le reste ; tout est annulable avec le lot.
 */
(function () {
  'use strict';

  const L = () => window.ImportHistoriqueLogic;
  const P = () => window.ImportHistoriquePage;
  const O = () => window.CoreOpes;
  const byId = id => document.getElementById(id);
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const NOW = Date.UTC(2026, 11, 10);
  const columnar = rows => {
    const keys = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(key => key !== 'id')));
    const out = { id: rows.map(row => row.id) };
    keys.forEach(key => { out[key] = rows.map(row => (row[key] === undefined ? null : row[key])); });
    return out;
  };
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }];
  const STRUCTURES = [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire fictif' }];
  const line = (project, ope, amount, years = {}, extra = {}) => Object.assign({
    Lot: '2026-12-10T09:00:00Z', Programme: 'FARE', Projet: project, Financeur: 'InnovationS', Financeurs_du_projet: 'InnovationS', N_OPE: ope, Ligne_budgetaire: 'CRB / SO',
    Date_debut: UTC(2024, 1, 1), Date_fin: UTC(2027, 12, 31), Structure: 'LAB1', Montant_attribue: amount
  }, Object.keys(years).reduce((acc, year) => Object.assign(acc, { [`Attribue_${year}`]: years[year] }), {}), extra);
  const withIds = rows => rows.map((row, i) => Object.assign({ id: i + 1 }, row));
  const ligne = (id, ope, extra = {}) => Object.assign({ id, N_OPE: ope, installe_chez: 1, Type_ligne_OPE: 'Projet' }, extra);
  const projet = (id, name, lignes, extra = {}) => Object.assign({ id, Acronyme: name.toUpperCase(), Projet: name, Programme: 1, Ligne_OPE: ['L'].concat(lignes), Statut_operationnel_projet: 'en cours', Type_projet: 'Projet' }, extra);

  // Contexte + tableau, comme la page (withAmounts et withShare allumés).
  function build({ journal, projets, lignes, hasColumn, isFormula, withShare = true }) {
    const lines = L().latestVersions(withIds(journal)).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
    const ctx = L().buildContext({ projets, lignes, programmes: PROGRAMMES, structures: STRUCTURES, withAmounts: true, withShare, hasColumn, isFormula });
    const matches = new Map(grouped.entries.map(entry => [entry.key, L().matchEntry(entry, ctx)]));
    const table = L().buildTable({ entries: grouped.entries, matches, decisions: new Map(), edits: new Map(), ctx, now: NOW });
    return { ctx, table, plan: table.plan };
  }
  const projetsOps = plan => plan.phase1.concat(plan.phase2).filter(op => op.table === 'Projets');
  const opOf = (plan, id) => projetsOps(plan).find(op => op.kind === 'update' && Number(op.id) === id);
  const rowOf = (table, name) => table.rows.find(row => row.entry.name === name);
  const sans = fields => Object.keys(fields || {}).filter(col => /Sans_masse/.test(col)).reduce((acc, col) => Object.assign(acc, { [col]: fields[col] }), {});

  // ===========================================================================================================
  describe('Sans masse — la colonne et sa lecture commune (CoreOpes)', function () {
    it('une colonne par année et par rang, sur le modèle des trois masses (c2024_M00_Sans_masse, _2, _3, _4) ; hors de NATURES', function () {
      assertEqual(O().noMassColumn(1, 2024), 'c2024_M00_Sans_masse');
      assertEqual(O().noMassColumn(3, 2026), 'c2026_M00_Sans_masse_3');
      assertEqual(O().amountColumn(2, 2025, 'F'), 'c2025_M10_Fonctionnement_2', 'les masses gardent leur nom');
      assertFalse(O().NATURES.some(n => n.key === 'S'), 'la fiche saisit trois masses : « sans masse » n\'est pas une quatrième saisie');
      assertTrue(O().isNoMassColumn('c2022_M00_Sans_masse') && O().isNoMassColumn('c2022_M00_Sans_masse_4'));
      assertFalse(O().isNoMassColumn('c2022_M10_Fonctionnement') || O().isNoMassColumn('c2022_M00_Sans_masse_5') || O().isNoMassColumn('M00_Sans_masse'));
      const def = O().noMassDefinition(2, 2023);
      assertEqual(def.id, 'c2023_M00_Sans_masse_2'); assertEqual(def.type, 'Numeric'); assertEqual(def.isFormula, false); assertTrue(def.description.length > 20, 'une bulle d\'aide');
    });

    it('elle est COMPTÉE partout où l\'on additionne : montant d\'une année, total d\'une OPE, croisé du projet, part du projet sur une ligne', function () {
      const row = { Ligne_OPE: ['L', 7], Ligne_OPE_2: ['L', 8], c2026_M10_Fonctionnement: 100, c2026_M00_Sans_masse: 40, c2024_M00_Sans_masse: 25, c2026_M00_Sans_masse_2: 5 };
      assertEqual(O().yearAmount(row, 2026), 145, 'trois masses + sans masse, toutes OPE');
      assertEqual(O().yearAmount(row, 2026, [1]), 140); assertEqual(O().yearAmount(row, 2024), 25, 'une année d\'avant 2026 aussi');
      const read = O().read(row, 1);
      assertDeepEqual(read.amounts.S, [40, 0, 0, 0], 'lue par année 2026-2029 comme les masses'); assertEqual(O().total(read), 140);
      assertEqual(O().combine([read, O().read(row, 2)]).grand, 145);
      const share = O().typedShare(row, 7);
      assertEqual(share.total, 165, 'la part du projet sur la ligne 7 = rang 1, toutes années, toutes colonnes dont sans masse');
      assertEqual(share.byNature.S[2024], 25); assertEqual(share.byNature.S[2026], 40); assertEqual(share.byNature.F[2026], 100);
      assertEqual(share.byYear[2026], 140); assertTrue(share.years.includes(2024), 'une année d\'avant 2026 portée seulement « sans masse » est une année du tableau');
      assertEqual(O().typedShare(row, 8).total, 5, 'rang 2 : sa colonne suffixée _2 seule');
    });

    it('spreadShare : « Attribué AAAA » année par année, le reste non réparti sur l\'année du N° OPE (jamais ailleurs), refus si les années dépassent le total', function () {
      assertDeepEqual(O().spreadShare({ total: 100, years: { 2024: 60, 2025: 40 }, code: 'OPE-2024-1' }).wanted, { 2024: 60, 2025: 40 });
      const none = O().spreadShare({ total: 1175300, years: {}, code: 'OPE-2022-0452' });
      assertDeepEqual(none.wanted, { 2022: 1175300 }); assertDeepEqual(none.unsplit, { year: 2022, amount: 1175300 }, 'le cas d\'Antoine : tout sur 2022, l\'année du N° OPE');
      const rest = O().spreadShare({ total: 100, years: { 2024: 60, 2025: 30 }, code: 'OPE-2023-9' });
      assertDeepEqual(rest.wanted, { 2023: 10, 2024: 60, 2025: 30 }); assertEqual(rest.unsplit.year, 2023);
      const noYearInCode = O().spreadShare({ total: 100, years: { 2025: 60 }, code: 'AO-X' });
      assertEqual(noYearInCode.unsplit.year, 2025, 'sans année dans le N° : la première année qui porte un montant');
      assertTrue(!!O().spreadShare({ total: 50, years: { 2024: 60 }, code: 'OPE-2024-1' }).error, 'plus par année que le total : rien ne se pose case par case');
      assertDeepEqual(O().spreadShare({ total: null, years: { 2024: 60 }, code: 'X' }).wanted, { 2024: 60 }, 'sans total : les années font foi, aucun reste');
    });

    it('planNoMass : seul ce que les trois masses ne couvrent pas va « sans masse » (jamais négatif), une masse saisie n\'est jamais touchée', function () {
      const row = { id: 1, c2024_M10_Fonctionnement: 20, c2025_M30_Personnel: 100, c2024_M00_Sans_masse: 5 };
      const plan = O().planNoMass(row, 1, { 2024: 60, 2025: 40, 2026: 10 });
      const byYear = Object.fromEntries(plan.cells.map(cell => [cell.year, cell]));
      assertEqual(byYear[2024].value, 40, '60 d\'UB Invest − 20 déjà en Fonctionnement'); assertEqual(byYear[2024].before, 5, 'la valeur d\'avant est gardée');
      assertEqual(byYear[2025], undefined, '100 en Personnel couvre déjà les 40 d\'UB Invest : rien à poser, rien d\'écrit');
      assertEqual(byYear[2026].value, 10); assertEqual(byYear[2026].create, true, 'colonne absente : à créer'); assertEqual(byYear[2026].before, null);
      assertTrue(plan.cells.every(cell => !/_M[123]0_/.test(cell.column)), 'aucune masse n\'est dans les cases à écrire');
      const same = O().planNoMass({ c2024_M00_Sans_masse: 40, c2024_M10_Fonctionnement: 20 }, 1, { 2024: 60 });
      assertEqual(same.cells.length, 0, 'déjà identique : rien à écrire');
      const gone = O().planNoMass({ c2023_M00_Sans_masse: 9 }, 1, { 2024: 3 });
      assertDeepEqual(gone.cells.map(cell => [cell.year, cell.value]), [[2023, 0], [2024, 3]], 'une année qu\'UB Invest ne cite plus est ramenée à 0');
      const formula = O().planNoMass({ c2024_M00_Sans_masse: 1 }, 1, { 2024: 3 }, { isFormula: col => col === 'c2024_M00_Sans_masse' });
      assertIncludes(formula.why, 'c2024_M00_Sans_masse'); assertEqual(formula.cells, undefined, 'une colonne calculée n\'est jamais écrite');
      assertEqual(O().planNoMass({ id: 1 }, 2, { 2024: 5 }).cells[0].column, 'c2024_M00_Sans_masse_2', 'le rang 2 écrit dans sa colonne suffixée');
    });
  });

  // ===========================================================================================================
  describe('Sans masse — ce que l\'import UB Invest écrit pour chaque projet', function () {
    // ALPHA et BETA se partagent OPE-2024-0001 (100 000 + 50 000 chez UB Invest), GAMMA porte l'OPE RH OPE-2022-0452 sans répartition par année, DELTA a deux OPE dans la même case.
    const LIGNES = () => [ligne(1, 'OPE-2024-0001'), ligne(2, 'OPE-2022-0452', { Type_ligne_OPE: 'RH' }), ligne(3, 'OPE-2024-0301'), ligne(4, 'OPE-2024-0302'), ligne(5, 'OPE-2025-0005')];
    const PROJETS = () => [
      projet(10, 'Projet Alpha', [1]), projet(11, 'Projet Beta', [1]), projet(12, 'Projet Gamma', [2], { c2022_M30_Personnel: 100000 }), projet(13, 'Projet Delta', [3, 4]),
      projet(14, 'Projet Epsilon', [5], { c2025_M10_Fonctionnement: 30000, c2025_M00_Sans_masse: 10000 })
    ];
    const JOURNAL = () => [
      line('Projet Alpha', 'OPE-2024-0001', 100000, { 2024: 60000, 2025: 40000 }), line('Projet Beta', 'OPE-2024-0001', 50000, { 2024: 50000 }),
      line('Projet Gamma', 'OPE-2022-0452', 1175300), line('Projet Delta', 'OPE-2024-0301', 70000, { 2024: 70000 }), line('Projet Epsilon', 'OPE-2025-0005', 60000, { 2025: 60000 })
    ];
    // Premier import : aucune colonne « sans masse » dans Grist (le widget les crée au besoin). `HERE` : toutes existent.
    const NONE = (table, col) => !(table === 'Projets' && /Sans_masse/.test(col)), HERE = () => true;
    const run = (extra = {}) => build(Object.assign({ journal: JOURNAL(), projets: PROJETS(), lignes: LIGNES(), hasColumn: NONE }, extra));

    it('une OPE PARTAGÉE : chaque projet reçoit SA part (100 000 et 50 000), jamais le total de l\'OPE (150 000)', function () {
      const { plan } = run();
      assertDeepEqual(sans(opOf(plan, 10).fields), { c2024_M00_Sans_masse: 60000, c2025_M00_Sans_masse: 40000 }, 'Alpha : ses lignes, année par année');
      assertDeepEqual(sans(opOf(plan, 11).fields), { c2024_M00_Sans_masse: 50000 }, 'Beta : sa part, pas celle d\'Alpha');
      assertTrue([10, 11].every(id => Object.values(sans(opOf(plan, id).fields)).every(value => value <= 60000)), 'aucune case d\'Alpha ou de Beta ne porte le total de l\'OPE (150 000) ni celui de l\'autre');
    });

    it('le cas d\'Antoine (OPE-2022-0452, 1 175 300 € sans année) : tout sur 2022, MOINS les 100 000 déjà saisis en Personnel ; la masse saisie n\'est pas touchée', function () {
      const { plan, table } = run();
      const op = opOf(plan, 12);
      assertDeepEqual(sans(op.fields), { c2022_M00_Sans_masse: 1075300 }, '1 175 300 − 100 000 déjà en Personnel');
      assertFalse('c2022_M30_Personnel' in op.fields, 'la masse saisie est intacte');
      const share = rowOf(table, 'Projet Gamma').lines[0].share;
      assertEqual(share.unsplit.year, 2022); assertEqual(share.unsplit.amount, 1175300, 'le reste non réparti est dit, sur l\'année du N° OPE');
    });

    it('chaque écriture garde la valeur d\'AVANT (lot annulable) : une colonne à créer vaut null, une case déjà remplie rend sa valeur', function () {
      const { plan } = run();
      assertDeepEqual(sans(opOf(plan, 10).before), { c2024_M00_Sans_masse: null, c2025_M00_Sans_masse: null }, 'colonne absente : rien avant');
      const known = run({ hasColumn: HERE });
      const epsilon = opOf(known.plan, 14);
      assertDeepEqual(sans(epsilon.fields), { c2025_M00_Sans_masse: 30000 }, '60 000 d\'UB Invest − 30 000 déjà en Fonctionnement');
      assertDeepEqual(sans(epsilon.before), { c2025_M00_Sans_masse: 10000 }, 'la valeur d\'avant');
    });

    it('une case de rang qui porte PLUSIEURS OPE ne se découpe pas : rien n\'est écrit, la raison est dite sur la ligne', function () {
      const { plan, table } = run();
      assertEqual(opOf(plan, 13), undefined, 'Delta : aucune écriture « sans masse »');
      const share = rowOf(table, 'Projet Delta').lines[0].share;
      assertTrue(share.on && !share.write); assertIncludes(share.why, 'plusieurs OPE');
    });

    it('les colonnes à créer sont annoncées au plan (une par année et rang), jamais celles qui existent déjà', function () {
      const { plan } = run();
      const names = plan.neededShare.map(item => item.column).sort();
      assertDeepEqual(names, ['c2022_M00_Sans_masse', 'c2024_M00_Sans_masse', 'c2025_M00_Sans_masse'].sort());
      const present = run({ hasColumn: (table, col) => NONE(table, col) || col === 'c2024_M00_Sans_masse' });
      assertFalse(present.plan.neededShare.some(item => item.column === 'c2024_M00_Sans_masse'), 'c2024 existe : pas recréée');
      assertTrue(present.plan.neededShare.some(item => item.column === 'c2022_M00_Sans_masse'));
    });

    it('relancer l\'import ne réécrit rien : une fois la part posée (et l\'OPE à jour), le plan ne contient plus de « sans masse »', function () {
      const first = run();
      const written = PROJETS().map(project => { const op = opOf(first.plan, project.id); return op ? Object.assign({}, project, sans(op.fields)) : project; });
      const again = build({ journal: JOURNAL(), projets: written, lignes: LIGNES(), hasColumn: () => true });
      assertTrue(projetsOps(again.plan).every(op => !Object.keys(sans(op.fields)).length), 'aucune case « sans masse » à réécrire');
      assertEqual(again.plan.counts.partsEcrites, 0); assertEqual(again.plan.neededShare.length, 0);
    });

    it('une masse saisie plus tard dans la fiche RÉDUIT la case « sans masse » à l\'import suivant (jamais de double compte), et la vide quand elle couvre tout', function () {
      const row = { id: 20, Acronyme: 'ZETA', Projet: 'Projet Zeta', Programme: 1, Ligne_OPE: ['L', 6], Statut_operationnel_projet: 'en cours', Type_projet: 'Projet', c2024_M00_Sans_masse: 70000, c2024_M10_Fonctionnement: 25000 };
      const covered = Object.assign({}, row, { c2024_M10_Fonctionnement: 70000 });
      const journal = [line('Projet Zeta', 'OPE-2024-0600', 70000, { 2024: 70000 })];
      const lignes = [ligne(6, 'OPE-2024-0600')];
      assertDeepEqual(sans(opOf(build({ journal, projets: [row], lignes, hasColumn: () => true }).plan, 20).fields), { c2024_M00_Sans_masse: 45000 }, '70 000 − 25 000 en Fonctionnement');
      assertDeepEqual(sans(opOf(build({ journal, projets: [covered], lignes, hasColumn: () => true }).plan, 20).fields), { c2024_M00_Sans_masse: 0 }, 'tout est réparti par masse : la case sans masse est vidée');
    });

    it('l\'OPE d\'un rang 2 écrit dans la colonne suffixée _2 ; un projet CRÉÉ par l\'import reçoit sa part avec le reste', function () {
      const journal = [line('Projet Eta', 'OPE-2024-0700', 30000, { 2024: 30000 }), line('Projet Eta', 'OPE-2025-0701', 20000, { 2025: 20000 }, { Date_debut: UTC(2025, 1, 1) }), line('Projet Nouveau', 'OPE-2026-0800', 90000, { 2026: 90000 })];
      const lignes = [ligne(7, 'OPE-2024-0700'), ligne(8, 'OPE-2025-0701')];
      const projets = [projet(30, 'Projet Eta', [7])];
      const { plan } = build({ journal, projets, lignes, hasColumn: () => true });
      assertDeepEqual(sans(opOf(plan, 30).fields), { c2024_M00_Sans_masse: 30000, c2025_M00_Sans_masse_2: 20000 }, 'OPE 1 : colonne nue ; OPE 2 : colonne _2');
      const created = projetsOps(plan).find(op => op.kind === 'add');
      assertDeepEqual(sans(created.fields), { c2026_M00_Sans_masse: 90000 }, 'un projet créé reçoit sa part avec ses autres champs');
    });

    it('colonne CALCULÉE (formule) : jamais écrite, la raison exacte est dite ; sans le réglage withShare (tests d\'autres chantiers) rien ne change', function () {
      const formula = run({ hasColumn: HERE, isFormula: (table, col) => col === 'c2024_M00_Sans_masse' });
      const share = rowOf(formula.table, 'Projet Alpha').lines[0].share;
      assertIncludes(share.why, 'c2024_M00_Sans_masse'); assertFalse(share.write);
      assertEqual(opOf(formula.plan, 10), undefined, 'aucune écriture : la raison est dite, rien ne part vers Grist');
      const off = run({ withShare: false });
      assertTrue(projetsOps(off.plan).every(op => !Object.keys(sans(op.fields)).length), 'sans withShare, aucune colonne « sans masse »');
    });

    it('un projet dont seule la part change est « à écrire » (pas « déjà à jour »), compté à part, et ne compte pas comme « projet complété »', function () {
      const { table, plan } = run();
      const alpha = rowOf(table, 'Projet Alpha');
      assertTrue(alpha.writes.includes('budget du projet (sans masse)'), 'le mot est dans ce que « Écrire » touche : ' + JSON.stringify(alpha.writes));
      assertTrue(plan.counts.partsEcrites >= 3, 'Alpha, Beta, Gamma, Epsilon : ' + plan.counts.partsEcrites);
      assertEqual(plan.counts.projetsLies, 0, 'seul le budget change : ce n\'est pas un projet « complété »');
    });
  });

  // ===========================================================================================================
  describe('Sans masse — la page d\'import écrit la part de chaque projet, crée les colonnes, annule', function () {
    const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    const VIEW_KEY = 'suiviProjetInnovationS:importTri', COLS_KEY = 'suiviProjetInnovationS:importColonnes';
    const LIGNES = () => [ligne(1, 'OPE-2024-0001'), ligne(2, 'OPE-2022-0452', { Type_ligne_OPE: 'RH' })];
    const PROJETS = () => [projet(10, 'Projet Alpha', [1]), projet(11, 'Projet Beta', [1]), projet(12, 'Projet Gamma', [2], { c2022_M30_Personnel: 100000 })];
    const JOURNAL = () => withIds([
      line('Projet Alpha', 'OPE-2024-0001', 100000, { 2024: 60000, 2025: 40000 }), line('Projet Beta', 'OPE-2024-0001', 50000, { 2024: 50000 }), line('Projet Gamma', 'OPE-2022-0452', 1175300)
    ]);
    async function setup() {
      window.__SUIVI_NO_BUDGET_SHARE__ = false; // les autres suites l'éteignent (voir tests/loader.js)
      window.CoreOpes.shareRule.validated = true; // la règle n'est pas validée par Antoine : en production l'import n'écrit rien (test « tant que la règle n'est pas validée »), ces scénarios la lèvent
      try { localStorage.removeItem(VIEW_KEY); localStorage.removeItem(COLS_KEY); } catch (err) { /* pas de stockage */ }
      window.__mockSetTable('Import_Financements', columnar(JOURNAL()));
      window.__mockSetTable('Projets', columnar(PROJETS()));
      window.__mockSetTable('Lignes_OPE', columnar(LIGNES()));
      window.__mockSetTable('Programmes', columnar(PROGRAMMES)); window.__mockSetTable('Structures', columnar(STRUCTURES));
      P().resetState();
      await P().open();
    }
    const clean = () => { window.__SUIVI_NO_BUDGET_SHARE__ = true; window.CoreOpes.shareRule.validated = false; try { localStorage.removeItem(VIEW_KEY); localStorage.removeItem(COLS_KEY); } catch (err) { /* pas de stockage */ } P().resetState(); };
    const withClean = body => async function () { try { await body(); } finally { clean(); } };
    const ack = () => { const box = byId('ih-ack'); box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); };
    const projectRow = async id => (await window.CoreGrist.getTable('Projets')).find(item => item.id === id);
    const added = () => window.__TEST_CALLS__.filter(call => call.type === 'AddColumn' && call.table === 'Projets').map(call => call.colId);

    it('la colonne « Budget du projet » du menu Colonnes montre la part de chaque projet, année par année, en bleu quand elle sera écrite ; le survol dit ce qui s\'écrit', withClean(async function () {
      await setup();
      const chip = document.querySelector('[data-ih-filter="all"]'); if (chip) chip.click(); // aucun écart à régler : les projets sont dans « Tous »
      click(byId('ih-cols-btn'));
      const entry = document.querySelector('[data-ih-col="part"]');
      assertTrue(!!entry, 'l\'entrée « Budget du projet » du menu'); click(entry);
      const cell = name => { const tr = Array.from(document.querySelectorAll('.ih-tr')).find(item => item.textContent.indexOf(name) >= 0); assertTrue(!!tr, `la ligne de ${name} est affichée : ${document.querySelector('.ih-t') ? document.querySelector('.ih-t').textContent.replace(/\\s+/g, ' ').slice(0, 400) : 'pas de tableau : ' + document.body.textContent.replace(/\\s+/g, ' ').slice(0, 400)}`); return tr.querySelector('td.ih-xc-part'); };
      const alpha = cell('Projet Alpha'), beta = cell('Projet Beta'), gamma = cell('Projet Gamma');
      const plain = text => String(text).replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ');
      assertIncludes(plain(alpha.textContent), '2024 : 60 000 €'); assertIncludes(plain(alpha.textContent), '2025 : 40 000 €');
      assertIncludes(plain(beta.textContent), '2024 : 50 000 €'); assertFalse(/150 000/.test(plain(beta.textContent)), 'la part de Beta, pas le total de l\'OPE');
      assertIncludes(plain(gamma.textContent), '2022 : 1 175 300 €');
      assertTrue(alpha.classList.contains('is-write'), 'sera écrit : barre bleue');
      assertIncludes(plain(gamma.getAttribute('title')), '2022 → 1 075 300 € sans masse'); assertIncludes(plain(gamma.getAttribute('title')), '100 000 € déjà répartis par masse');
      assertIncludes(plain(gamma.getAttribute('title')), 'posés sur 2022, l\'année du N° OPE');
    }));

    it('TANT QUE la règle « sans masse » n\'est pas validée par Antoine (défaut du widget : CoreOpes.shareRule.validated = faux), l\'import n\'écrit aucune part et ne crée aucune colonne', withClean(async function () {
      const showAll = () => { const chip = document.querySelector('[data-ih-filter="all"]'); if (chip) chip.click(); };
      const budgetPills = () => Array.from(document.querySelectorAll('.ih-pill')).filter(pill => /^\s*Budget\s*$/.test(pill.textContent)).length;
      await setup(); showAll();
      assertTrue(budgetPills() > 0, 'contrôle : une fois la règle validée, des projets n\'ont que leur budget à écrire (pastille « Budget »)');
      window.CoreOpes.shareRule.validated = false; // le défaut en production
      P().resetState(); await P().open(); showAll();
      assertEqual(budgetPills(), 0, 'aucune pastille « Budget » : aucune part à écrire tant que la règle n\'est pas validée');
      window.__TEST_CALLS__.length = 0;
      const button = byId('ih-write');
      if (button && !button.disabled) { ack(); click(button); await waitFor(() => !P().state.writing, 'fin de l\'écriture', 8000); }
      assertEqual(window.__TEST_CALLS__.filter(call => /Sans_masse/.test(JSON.stringify(call))).length, 0, 'ni colonne « sans masse » créée, ni case écrite');
    }));

    it('« Écrire » crée les colonnes « sans masse » AVANT d\'écrire (Numeric, avec bulle d\'aide), pose la part de chaque projet, laisse la masse saisie, garde la valeur d\'avant au journal et le dit', withClean(async function () {
      await setup();
      window.__TEST_CALLS__.length = 0;
      ack(); click(byId('ih-write'));
      await waitFor(() => document.querySelector('.ih-bilan-pill, .ih-banner') && !P().state.writing && P().state.result && P().state.result.kind === 'written', 'résultat de l\'écriture', 8000);
      assertDeepEqual(added().filter(id => /Sans_masse/.test(id)).sort(), ['c2022_M00_Sans_masse', 'c2024_M00_Sans_masse', 'c2025_M00_Sans_masse']);
      const created = window.__TEST_CALLS__.filter(call => call.type === 'AddColumn' && /Sans_masse/.test(call.colId));
      assertTrue(created.length === 3 && created.every(call => call.colInfo.type === 'Numeric' && call.colInfo.isFormula !== true), 'trois colonnes Numeric, jamais une formule');
      const firstUpdate = window.__TEST_CALLS__.findIndex(call => call.type === 'UpdateRecord' && call.table === 'Projets');
      assertTrue(firstUpdate > 0 && window.__TEST_CALLS__.findIndex(call => /Sans_masse/.test(call.colId || '')) < firstUpdate, 'les colonnes existent avant la première écriture de Projets');
      const [alpha, beta, gamma] = await Promise.all([10, 11, 12].map(projectRow));
      assertEqual(alpha.c2024_M00_Sans_masse, 60000); assertEqual(alpha.c2025_M00_Sans_masse, 40000);
      assertEqual(beta.c2024_M00_Sans_masse, 50000, 'la part de Beta');
      assertEqual(gamma.c2022_M00_Sans_masse, 1075300); assertEqual(gamma.c2022_M30_Personnel, 100000, 'la masse saisie n\'a pas bougé');
      const journal = JSON.stringify(window.__TEST_CALLS__.filter(call => /Import_Journal/.test(JSON.stringify(call))));
      assertTrue(/c2022_M00_Sans_masse/.test(journal) && /Avant/.test(journal), 'la valeur d\'avant est au journal : le lot est annulable');
      const text = document.body.textContent.replace(/\s+/g, ' ');
      assertIncludes(text, '3 colonnes « Sans masse » créées dans Projets');
    }));

    it('« Annuler ce lot » rend la fiche comme elle était (les cases « sans masse » reviennent à vide, la masse saisie n\'a jamais bougé)', withClean(async function () {
      await setup();
      ack(); click(byId('ih-write'));
      await waitFor(() => !P().state.writing && P().state.result && P().state.result.kind === 'written', 'écriture', 8000);
      assertEqual((await projectRow(10)).c2024_M00_Sans_masse, 60000);
      click(document.querySelector('[data-ih-undo]'));
      await waitFor(() => document.querySelector('[data-ih-undo-confirm]'), 'confirmation');
      click(document.querySelector('[data-ih-undo-confirm]'));
      await waitFor(() => !P().state.writing && !document.querySelector('[data-ih-undo-confirm]'), 'annulation', 8000);
      const [alpha, beta, gamma] = await Promise.all([10, 11, 12].map(projectRow));
      assertTrue(!alpha.c2024_M00_Sans_masse && !alpha.c2025_M00_Sans_masse && !beta.c2024_M00_Sans_masse && !gamma.c2022_M00_Sans_masse, 'plus aucune part posée par le lot : ' + JSON.stringify([alpha.c2024_M00_Sans_masse, beta.c2024_M00_Sans_masse, gamma.c2022_M00_Sans_masse]));
      assertEqual(gamma.c2022_M30_Personnel, 100000);
    }));

    it('Grist refuse de créer les colonnes : l\'erreur exacte s\'affiche et RIEN n\'est écrit (aucun projet à moitié rempli)', withClean(async function () {
      await setup();
      const docApi = window.CoreGrist.gristInstance.docApi, original = docApi.applyUserActions;
      docApi.applyUserActions = async actions => { if (JSON.stringify(actions).indexOf('Sans_masse') >= 0 && JSON.stringify(actions).indexOf('AddColumn') >= 0) throw new Error('Pas le droit d\'ajouter des colonnes à Projets (règle d\'accès)'); return original.call(docApi, actions); };
      try {
        window.__TEST_CALLS__.length = 0;
        ack(); click(byId('ih-write'));
        await waitFor(() => !P().state.writing && P().state.result && P().state.result.kind === 'error', 'erreur dite', 8000);
        const shown = document.body.textContent.replace(/\s+/g, ' ');
        assertIncludes(shown, 'Pas le droit d\'ajouter des colonnes à Projets'); assertIncludes(shown, 'Rien n\'a été écrit');
        assertEqual(window.__TEST_CALLS__.filter(call => (call.type === 'UpdateRecord' || call.type === 'AddRecord') && call.table === 'Projets').length, 0, 'aucune écriture de projet');
        assertTrue(!(await projectRow(10)).c2024_M00_Sans_masse);
      } finally { docApi.applyUserActions = original; }
    }));

    it('Grist refuse d\'écrire une case : l\'erreur exacte est dite, le lot interrompu garde son journal', withClean(async function () {
      await setup();
      const docApi = window.CoreGrist.gristInstance.docApi, original = docApi.applyUserActions;
      docApi.applyUserActions = async actions => { const text = JSON.stringify(actions); if (text.indexOf('UpdateRecord') >= 0 && text.indexOf('"Projets"') >= 0 && text.indexOf('Sans_masse') >= 0 && text.indexOf('Import_Journal') < 0) throw new Error('Colonne c2024_M00_Sans_masse en lecture seule'); return original.call(docApi, actions); };
      try {
        ack(); click(byId('ih-write'));
        await waitFor(() => !P().state.writing && P().state.result && (P().state.result.kind === 'error' || (P().state.result.value && P().state.result.value.error)), 'erreur dite', 8000);
        assertIncludes(document.body.textContent.replace(/\s+/g, ' '), 'en lecture seule');
      } finally { docApi.applyUserActions = original; }
    }));
  });
})();
