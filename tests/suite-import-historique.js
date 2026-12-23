/**
 * Non-regression suite : outil « Import de l'historique financier » (js/pages/import-historique-logic.js + page-import-historique.js) — 18/11/2026.
 *
 * Planche validée par Antoine le 18/11/2026, puis tableau de contrôle (maquette v6) : une ligne par projet de l'export, des cellules
 * colorées (ajout, modification, écart où Grist garde sa valeur, anomalie), un clic sur une valeur pour la changer. L'outil relie le
 * journal Import_Financements aux projets et aux lignes OPE de Grist (création de ce qui manque), ne copie AUCUN montant, vérifie les
 * totaux contre le détail des dépenses, bloque l'écriture tant qu'il reste une anomalie, et tient un journal qui rend chaque lot annulable.
 *
 * Jeu de données (posé par load()) :
 *   Journal (6 envois) : FICTIF-0001 InnovationS (2 versions : id 1 puis id 3), FICTIF-0002 IDEX — les 2 lignes du tableur de test —,
 *     « OPE 001 » (Projet Alpha), « OPE-GAMMA-1 » (nom contenant l'acronyme GAMMA), « OPE-DEL-1 » (N° décision DEC-2023-045).
 *   Grist : Programmes 1 FARE, 2 CTO Innovation · Structures 1 LAB1 (« Laboratoire fictif »), 3 DIESE · Lignes OPE 1 « OPE001 » ·
 *     Projets 10 ALPHA (OPE 1, programme FARE), 12 GAMMA (rien), 14 DELTA (cite DEC-2023-045).
 *   Donc : « Projet Alpha (export) » = sûr (N° OPE), « Un tout autre libellé » = sûr (N° décision) mais sa structure « Structure inconnue » est
 *     une anomalie, « GAMMA - Projet Gamma financé » = à confirmer (acronyme dans le nom), « PROJET FICTIF - exemple de format » = nouveau
 *     (2 lignes OPE) mais son programme « Programme fictif (test) » est une anomalie. 3 anomalies au départ.
 */
(function () {
  'use strict';

  // Les deux boutons d'une confirmation sont distincts : rouge pour retirer ou défaire, vert pour garder (classes ; les couleurs et l'écart sont dans
  // css/import-historique.css, que la page de tests ne charge pas).
  const assertDistinctButtons = (yes, no, what) => {
    assertTrue(!!yes && !!no, what + ' : les deux boutons existent');
    assertTrue(yes.tagName === 'BUTTON' && no.tagName === 'BUTTON', what + ' : de vrais boutons, pas des liens');
    assertTrue(yes.classList.contains('is-danger') && no.classList.contains('is-keep'), what + ' : « oui » en rouge, « garder » en vert');
    assertTrue(yes.parentElement === no.parentElement && yes.parentElement.classList.contains('ih-confirm-btns'), what + ' : groupés');
  };

  const L = () => window.ImportHistoriqueLogic;
  const P = () => window.ImportHistoriquePage;
  const byId = id => document.getElementById(id);
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const FICTIF = 'PROJET FICTIF - exemple de format';
  const LIGNE_BUDGET = 'CRB-FICTIF / SO-FICTIF / SSO-FICTIF';

  const columnar = (rows, columns) => {
    const out = { id: rows.map(row => row.id) };
    columns.forEach(col => { out[col] = rows.map(row => (row[col] === undefined ? null : row[col])); });
    return out;
  };
  const toTable = rows => columnar(rows, Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(key => key !== 'id'))));

  // Les deux lignes du tableur de test (et une version plus ancienne de FICTIF-0001), puis trois projets pour les autres échelons.
  const fictif1 = {
    Programme: 'Programme fictif (test)', Projet: FICTIF, Financeur: 'InnovationS', Financeurs_du_projet: 'IDEX; InnovationS', N_OPE: 'FICTIF-0001',
    Libelle_operation: 'Opération fictive FICTIF-0001', Ligne_budgetaire: LIGNE_BUDGET, Date_debut: UTC(2023, 1, 1), Date_fin: UTC(2025, 12, 31),
    Montant_attribue: 45000, Part_du_projet: 0.6, Attribue_2022: 0, Attribue_2023: 30000, Attribue_2024: 15000, Attribue_2025: 0, Attribue_2026: 0,
    Consomme_AE: 37500, Consomme_CP: 30000, Disponible_AE: 7500, Disponible_CP: 15000, Statuts: 'Accepté', N_decision: 'DEC-FICTIVE-001',
    Structure: 'Laboratoire fictif', Etablissement: 'Établissement fictif'
  };
  const fictif2 = Object.assign({}, fictif1, {
    Financeur: 'IDEX', N_OPE: 'FICTIF-0002', Libelle_operation: 'Opération fictive FICTIF-0002', Date_debut: UTC(2022, 1, 1), Montant_attribue: 30000,
    Part_du_projet: 0.4, Attribue_2022: 30000, Attribue_2023: 0, Attribue_2024: 0, Consomme_AE: 30000, Consomme_CP: 30000, Disponible_AE: 0, Disponible_CP: 0,
    N_decision: 'DEC-FICTIVE-002'
  });
  const alpha = {
    Programme: 'FARE', Projet: 'Projet Alpha (export)', Financeur: 'InnovationS', Financeurs_du_projet: 'InnovationS', N_OPE: 'OPE 001', Ligne_budgetaire: 'CRB-A / SO-A',
    Date_debut: UTC(2024, 1, 1), Date_fin: UTC(2026, 12, 31), Montant_attribue: 3000, Part_du_projet: 1, Attribue_2024: 1000, Attribue_2025: 2000,
    Consomme_AE: 1500, Consomme_CP: 1200, Disponible_AE: 1500, Disponible_CP: 1800, Statuts: 'Accepté', Structure: 'LAB1'
  };
  const gamma = {
    Programme: 'CTO Innovation', Projet: 'GAMMA - Projet Gamma financé', Financeur: 'InnovationS', Financeurs_du_projet: 'InnovationS', N_OPE: 'OPE-GAMMA-1',
    Ligne_budgetaire: 'CRB-G / SO-G', Date_debut: UTC(2023, 6, 1), Date_fin: UTC(2024, 5, 31), Montant_attribue: 800, Part_du_projet: 1, Attribue_2023: 800,
    Consomme_AE: 800, Consomme_CP: 800, Disponible_AE: 0, Disponible_CP: 0, Structure: 'DIESE'
  };
  const delta = {
    Programme: 'FARE', Projet: 'Un tout autre libellé', Financeur: 'InnovationS', Financeurs_du_projet: 'InnovationS', N_OPE: 'OPE-DEL-1', Ligne_budgetaire: 'CRB-D / SO-D',
    Date_debut: UTC(2023, 9, 1), Date_fin: UTC(2024, 8, 31), Montant_attribue: 500, Part_du_projet: 1, Attribue_2023: 500, Consomme_AE: 100, Consomme_CP: 100,
    Disponible_AE: 400, Disponible_CP: 400, N_decision: 'DEC-2023-045', Structure: 'Structure inconnue'
  };
  const oldFictif1 = Object.assign({}, fictif1, { Consomme_AE: 10000, Consomme_CP: 5000, Disponible_AE: 35000, Disponible_CP: 40000 });
  const JOURNAL = [oldFictif1, fictif2, fictif1, alpha, gamma, delta].map((row, i) => Object.assign({ id: i + 1 }, row));

  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }, { id: 2, Programme: 'CTO Innovation' }];
  const STRUCTURES = [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire fictif', Nom_Complet_clean: 'Laboratoire fictif (LAB1)' }, { id: 3, Acronyme: 'DIESE', Nom_Complet: 'DIESE' }];
  const LIGNES = [{ id: 1, N_OPE: 'OPE001', installe_chez: 0, totalCPConsomme: 1200 }];
  const PROJETS = [
    { id: 10, Acronyme: 'ALPHA', Projet: 'Projet Alpha', Programme: 1, Ligne_OPE: ['L', 1], Date_debut_Projet: null, Date_de_fin_Projet: null },
    { id: 12, Acronyme: 'GAMMA', Projet: 'Projet Gamma', Programme: 0, Ligne_OPE: ['L'] },
    { id: 14, Acronyme: 'DELTA', Projet: 'Projet Delta', Programme: 0, Ligne_OPE: ['L'], numero_descisions_OLD: 'DEC-2023-045 CTO du 12/04' }
  ];

  async function setup(options = {}) {
    window.__mockSetTable('Import_Financements', toTable(options.journal || JOURNAL));
    window.__mockSetTable('Projets', toTable(options.projets || PROJETS));
    window.__mockSetTable('Lignes_OPE', toTable(options.lignes || LIGNES));
    window.__mockSetTable('Programmes', toTable(options.programmes || PROGRAMMES));
    window.__mockSetTable('Structures', toTable(STRUCTURES));
    if (options.depenses) window.__mockSetTable('Depenses_OPE', toTable(options.depenses));
    P().resetState();
    await P().open();
  }
  const KEY = { fictif: 'projet fictif exemple de format', gamma: 'gamma projet gamma finance', alpha: 'projet alpha export', delta: 'un tout autre libelle' };
  const rowEl = key => document.querySelector(`tr[data-ih-entry="${key}"]`);
  const rowOfName = name => Array.from(document.querySelectorAll('.ih-tr')).find(row => row.textContent.includes(name));
  const rowState = name => { const el = rowOfName(name); return el ? el.className.replace(/.*is-(\w+).*/, '$1') : null; };
  const cellEl = id => document.querySelector(`[data-ih-cell="${id}"]`);
  const click = id => byId(id).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  const writeCalls = () => window.__TEST_CALLS__.filter(call => ['Projets', 'Lignes_OPE'].includes(call.table) && ['AddRecord', 'UpdateRecord', 'RemoveRecord'].includes(call.type));
  const grist = name => CoreGrist.getTable(name);
  // Ouvre une cellule du tableau, y choisit une valeur (ou en tape une) comme le ferait l'utilisateur.
  const openCell = id => { const el = cellEl(id); assertTrue(!!el, 'cellule ' + id); el.click(); };
  const inEl = id => document.querySelector(`[data-ih-in="${id}"]`);
  // Panneau d'édition (30/11/2026) : choisir une valeur ne l'applique pas, il faut Valider.
  const pickIn = (id, value) => { const el = inEl(id); assertTrue(!!el, 'éditeur ' + id); setValue(el, value); fire(el, 'change'); };
  const okBtn = () => document.querySelector('[data-ih-edit-ok]');
  const okEdit = () => { const ok = okBtn(); assertTrue(!!ok && !ok.disabled, 'Valider est disponible'); ok.click(); };
  const fixCell = (id, value) => { openCell(id); pickIn(id, value); okEdit(); };
  // Règle les points de départ : GAMMA confirmé, programme fictif non renseigné, structure inconnue non renseignée, et (01/12/2026 : une case orange est à régler comme une rouge)
  // les trois écarts de nom (ALPHA, GAMMA, DELTA) tranchés en faveur de Grist.
  const fixAll = () => {
    fixCell(KEY.gamma + '|status', 'p:12');
    fixCell(KEY.fictif + '|prog', '__none');
    fixCell(KEY.delta + '|s|OPE-DEL-1', '__none');
    fixCell(KEY.alpha + '|name', 'Projet Alpha'); fixCell(KEY.gamma + '|name', 'Projet Gamma'); fixCell(KEY.delta + '|name', 'Projet Delta');
  };
  const ackWrite = async () => {
    click('ih-write-open');
    assertFalse(byId('ih-write-modal').hidden, 'la fenêtre de confirmation s\'ouvre');
    const ack = byId('ih-ack'); ack.checked = true; fire(ack, 'change');
    click('ih-write');
    assertTrue(byId('ih-write-modal') === null || byId('ih-write-modal').hidden, 'la fenêtre se referme dès le clic');
    await waitFor(() => document.querySelector('.ih-banner'), 'résultat de l\'écriture');
  };
  const fixAndWrite = async () => { fixAll(); await ackWrite(); };

  // ===========================================================================================================
  describe('Import historique — le journal devient une version par ligne de financement', function () {
    it('garde la dernière version (plus grand id) de chaque N° OPE + financeur + ligne budgétaire ; « OPE 001 » et « ope001 » sont la même ligne', function () {
      const v = L().latestVersions(JOURNAL);
      assertEqual(v.total, 6);
      assertEqual(v.lines.length, 5, '6 envois, FICTIF-0001 compté une fois');
      const f1 = v.lines.find(line => line.N_OPE === 'FICTIF-0001');
      assertEqual(f1.id, 3, 'la version la plus récente');
      assertEqual(f1.Consomme_AE, 37500);
      assertEqual(L().opeKey(' ope 00 1 '), 'OPE001');
      const same = L().latestVersions([{ id: 1, N_OPE: 'OPE 001', Financeur: 'X', Ligne_budgetaire: 'A', Consomme_AE: 1 }, { id: 2, N_OPE: 'ope001', Financeur: ' x ', Ligne_budgetaire: 'a', Consomme_AE: 2 }]);
      assertEqual(same.lines.length, 1);
      assertEqual(same.lines[0].Consomme_AE, 2);
    });

    it('un même N° OPE avec deux financeurs ou deux lignes budgétaires donne deux lignes', function () {
      const rows = [{ id: 1, N_OPE: 'A', Financeur: 'IDEX', Ligne_budgetaire: 'L1' }, { id: 2, N_OPE: 'A', Financeur: 'InnovationS', Ligne_budgetaire: 'L1' }, { id: 3, N_OPE: 'A', Financeur: 'IDEX', Ligne_budgetaire: 'L2' }];
      assertEqual(L().latestVersions(rows).lines.length, 3);
    });

    it('une ligne sans N° OPE est ignorée et comptée', function () {
      const v = L().latestVersions([{ id: 1, N_OPE: '', Projet: 'X' }, { id: 2, N_OPE: null, Projet: 'Y' }, { id: 3, N_OPE: 'A', Projet: 'Z' }]);
      assertEqual(v.lines.length, 1);
      assertEqual(v.ignored, 2);
    });
  });

  describe('Import historique — normalize (mémorisée) rend toujours la même chose que la règle d\'origine', function () {
    const reference = value => (value == null ? '' : String(value).trim()).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    it('accents, majuscules, ponctuation, espaces multiples, nombres, null / undefined : même résultat, au premier appel comme depuis la mémoire', function () {
      const samples = ['Éole — santé', '  Zéphyr  &  Océan ', "L'eau, sols & forêts", 'ÅNGSTRÖM', 'PRJ-02 / bis', 'Projet 2027', '', '   ', null, undefined, 42, 'œuvre', 'Naïveté', '\u00a0insécable\u00a0'];
      for (let pass = 0; pass < 3; pass++) samples.forEach(sample => assertEqual(L().normalize(sample), reference(sample), `passe ${pass} : « ${sample} »`));
    });

    it('plus de 20 000 chaînes différentes : la mémoire se vide sans rien changer aux résultats', function () {
      for (let i = 0; i < 20500; i++) { const value = `Projet Éloïse ${i}`; if (L().normalize(value) !== reference(value)) throw new Error('écart sur ' + value); }
      assertEqual(L().normalize('Projet Éloïse 3'), 'projet eloise 3');
    });
  });

  describe('Import historique — contrôles de cohérence de l\'export', function () {
    const lines = () => L().latestVersions(JOURNAL).lines;
    it('les deux lignes du tableur de test passent les 7 contrôles', function () {
      const test = lines().filter(line => /^FICTIF/.test(line.N_OPE));
      assertEqual(L().checkLines(test).length, 0);
      assertEqual(L().CHECKS.length, 6, 'six contrôles : « parts du projet » n\'existe plus (audit M10 : la part est calculée par le script)');
    });

    it('signale chaque écart : années, disponible, CP > AE, financeurs, dates (jamais « parts » : la part est calculée par le script, audit M10)', function () {
      const bad = Object.assign({}, fictif1, { _key: 'x', Attribue_2024: 99, Disponible_CP: 1, Consomme_CP: 99999, Part_du_projet: 0.9, Financeurs_du_projet: 'IDEX', Date_fin: UTC(2020, 1, 1) });
      const checks = L().checkLines([bad, Object.assign({}, fictif2, { _key: 'y', Part_du_projet: 0.9 })]).map(issue => issue.check);
      ['annees', 'disponible', 'cp-ae', 'financeurs', 'dates'].forEach(check => assertTrue(checks.includes(check), 'écart « ' + check + ' » signalé'));
      assertFalse(checks.includes('parts'), 'la part du projet est une valeur du script : aucun contrôle ne la présente comme donnée d\'UB Invest');
    });

    it('disponible (04/12/2026) : « 4 000 » alors que 75 000 attribués et consommés = positionné − consommé côté UB Invest ; un seul écart AE et CP, avec le positionné déduit', function () {
      const base = { _key: 'a', Projet: 'P1', Financeur: 'InnovationS', N_OPE: 'OPE-2024-0427', Montant_attribue: 75000, Consomme_AE: 75000, Consomme_CP: 75000, Disponible_AE: 4000, Disponible_CP: 4000 };
      const flat = text => text.replace(/[\u00a0\u202f]/g, ' ');
      const issues = L().checkLines([base]).filter(issue => issue.check === 'disponible');
      assertEqual(issues.length, 1, 'AE et CP identiques : un seul écart, pas deux');
      assertEqual(issues[0].level, 'warn');
      assertEqual(issues[0].ope, 'OPE-2024-0427');
      const message = flat(issues[0].message);
      assertIncludes(message, 'Disponible AE et CP 4 000 ≠ attribué − consommé (0)');
      assertIncludes(message, 'calculé par le script, pas donné par UB Invest (positionné − consommé)', 'une valeur calculée par le script n\'est jamais dite « d\'UB Invest » (audit M10)');
      assertIncludes(message, '79 000 positionnés pour 75 000 attribués');
      // AE et CP qui ne s'écartent pas pareil : un écart par ligne.
      const two = L().checkLines([Object.assign({}, base, { Disponible_CP: 100 })]).filter(issue => issue.check === 'disponible').map(issue => flat(issue.message));
      assertEqual(two.length, 2);
      assertTrue(two[0].startsWith('Disponible AE 4 000') && two[1].startsWith('Disponible CP 100'), 'AE puis CP');
      // Disponible = attribué − consommé : rien.
      assertEqual(L().checkLines([Object.assign({}, base, { Consomme_AE: 70000, Consomme_CP: 70000, Disponible_AE: 5000, Disponible_CP: 5000 })]).filter(issue => issue.check === 'disponible').length, 0);
    });

    it('disponible : le consommé et le disponible valent pour tout le N° OPE, on les compare à l\'attribué de toutes ses lignes (deux financeurs = deux lignes), une fois par OPE', function () {
      const common = { Projet: 'P1', N_OPE: 'OPE-2023-0015', Consomme_AE: 75000, Consomme_CP: 75000, Disponible_AE: 0, Disponible_CP: 0 };
      const lines = [Object.assign({ _key: 'a', Financeur: 'InnovationS', Montant_attribue: 40000 }, common), Object.assign({ _key: 'b', Financeur: 'IdEx', Montant_attribue: 35000 }, common)];
      assertEqual(L().checkLines(lines).filter(issue => issue.check === 'disponible').length, 0, '40 000 + 35 000 = 75 000 : aucun écart (chaque ligne seule en aurait signalé un)');
      const gap = L().checkLines(lines.map(line => Object.assign({}, line, { Disponible_AE: 15000, Disponible_CP: 15000 }))).filter(issue => issue.check === 'disponible');
      assertEqual(gap.length, 1, 'un écart pour l\'OPE, pas un par ligne');
      assertIncludes(gap[0].message.replace(/[\u00a0\u202f]/g, ' '), '90 000 positionnés pour 75 000 attribués');
    });

    it('une ligne sans nom de projet est une erreur qui exclut la ligne ; un N° OPE partagé par deux projets est une simple information (OPE RH)', function () {
      const issues = L().checkLines([{ _key: 'a', N_OPE: 'A', Projet: '' }, { _key: 'b', N_OPE: 'B', Projet: 'P1' }, { _key: 'c', N_OPE: 'B', Projet: 'P2', Financeur: 'Z' }]);
      assertTrue(issues.some(i => i.check === 'projet-vide' && i.level === 'error'));
      assertEqual(issues.filter(i => i.check === 'ope-projets' && i.level === 'error').length, 0, 'plus d\'erreur : une OPE RH sert à de nombreux projets (Antoine 26/11)');
      assertEqual(issues.filter(i => i.check === 'ope-projets' && i.level === 'warn').length, 1);
      const grouped = L().groupProjects([{ _key: 'b', N_OPE: 'B', Projet: 'P1' }, { _key: 'c', N_OPE: 'B', Projet: 'P2' }], issues);
      assertTrue(grouped.entries.every(entry => !entry.blocked), 'les deux projets sont gardés');
    });

  });

  describe('Import historique — retrouver le projet (N° OPE, N° décision, nom, sinon nouveau)', function () {
    function context() { return L().buildContext({ projets: PROJETS, lignes: LIGNES, programmes: PROGRAMMES, structures: STRUCTURES }); }
    function matches() {
      const lines = L().latestVersions(JOURNAL).lines, grouped = L().groupProjects(lines, L().checkLines(lines)), ctx = context();
      return { grouped, ctx, by: name => L().matchEntry(grouped.entries.find(e => e.name === name), ctx) };
    }
    it('1 · un N° OPE déjà rattaché à un projet : sûr', function () {
      const m = matches().by('Projet Alpha (export)');
      assertEqual(m.status, 'sure'); assertEqual(m.rung, 1); assertEqual(m.projectId, 10);
    });
    it('2 · un N° décision déjà cité par un projet : sûr', function () {
      const m = matches().by('Un tout autre libellé');
      assertEqual(m.status, 'sure'); assertEqual(m.rung, 2); assertEqual(m.projectId, 14);
    });
    it('3 · l\'acronyme dans le nom : à confirmer, avec le projet proposé', function () {
      const m = matches().by('GAMMA - Projet Gamma financé');
      assertEqual(m.status, 'maybe'); assertEqual(m.rung, 3); assertEqual(m.projectId, 12);
      assertTrue(m.candidates[0].score >= 0.6);
    });
    it('un acronyme passe-partout (« [projet] », « test ») ne rapproche jamais : #155 « Projet 24 heures… » n\'est plus attiré par le projet test, mais un vrai acronyme dans le nom rapproche toujours', function () {
      const entry = { key: 'projet 24 heures de l innovation x keolis', name: 'Projet 24 heures de l\'innovation X Keolis', opes: [{ key: 'X', ope: 'X' }], decisions: [] };
      const withTest = L().buildContext({ projets: [{ id: 1, Projet: 'NomProjetTest', Acronyme: '[projet]' }], lignes: [], programmes: [], structures: [] });
      assertEqual(L().matchEntry(entry, withTest).status, 'new', 'le mot « projet » du nom ne suffit pas');
      const real = L().buildContext({ projets: [{ id: 1, Projet: 'NomProjetTest', Acronyme: '[projet]' }, { id: 2, Projet: 'Navettes', Acronyme: 'KEOLIS' }], lignes: [], programmes: [], structures: [] });
      const m = L().matchEntry(entry, real);
      assertEqual(m.status, 'maybe'); assertEqual(m.projectId, 2, 'l\'acronyme KEOLIS, lui, est dans le nom');
      ['[projet]', ' [Nom du projet] ', 'Test', 'PROJET', 'Acronyme', 'TBD'].forEach(acr => assertTrue(L().isGenericAcronym(acr), acr + ' est passe-partout'));
      ['GAMMA', 'KEOLIS', 'FIC-MODIF', ''].forEach(acr => assertFalse(L().isGenericAcronym(acr), acr + ' est un vrai acronyme'));
    });
    it('4 · rien ne correspond : nouveau projet', function () {
      const m = matches().by(FICTIF);
      assertEqual(m.status, 'new'); assertEqual(m.projectId, null);
    });
    it('même nom sans accents ni majuscules : à confirmer ; deux projets de Grist au même nom : à trancher', function () {
      const ctx = L().buildContext({ projets: [{ id: 1, Projet: 'Café Été', Acronyme: 'CE1' }], lignes: [], programmes: [], structures: [] });
      const entry = { key: 'cafe ete', name: 'CAFE ETE', opes: [{ key: 'X', ope: 'X' }], decisions: [] };
      const m = L().matchEntry(entry, ctx);
      assertEqual(m.status, 'maybe'); assertEqual(m.projectId, 1);
      const twice = L().buildContext({ projets: [{ id: 1, Projet: 'Café Été' }, { id: 2, Projet: 'cafe ete' }], lignes: [], programmes: [], structures: [] });
      assertEqual(L().matchEntry(entry, twice).status, 'conflict');
    });
    it('des N° OPE déjà dans deux projets différents : à trancher', function () {
      const ctx = L().buildContext({ projets: [{ id: 1, Projet: 'A', Ligne_OPE: ['L', 1] }, { id: 2, Projet: 'B', Ligne_OPE: ['L', 2] }], lignes: [{ id: 1, N_OPE: 'X1' }, { id: 2, N_OPE: 'X2' }], programmes: [], structures: [] });
      const entry = { key: 'k', name: 'Autre', opes: [{ key: 'X1', ope: 'X1' }, { key: 'X2', ope: 'X2' }], decisions: [] };
      assertEqual(L().matchEntry(entry, ctx).status, 'conflict');
    });
    it('programmes et structures : égalité exacte d\'abord, suggestion très proche à relire, sinon rien', function () {
      const { ctx } = matches();
      const prog = label => L().matchLabel(label, ctx.programmeList, p => [p.n]), struct = label => L().matchLabel(label, ctx.structureList, s => s.names);
      assertTrue(prog('FARE').exact); assertEqual(prog('fare').item.id, 1, 'sans accents ni majuscules');
      assertEqual(prog('Programme fictif (test)').item, null, 'aucun programme proche : rien n\'est renseigné'); assertEqual(prog('Programme fictif (test)').suggestion, null);
      assertEqual(struct('Laboratoire fictif').item.id, 1, 'le nom complet suffit'); assertEqual(struct('DIESE').item.id, 3);
      assertEqual(struct('Structure inconnue').item, null);
      const close = struct('Laboratoire fictiv');
      assertFalse(close.exact); assertEqual(close.suggestion.id, 1, 'un libellé très proche est suggéré, à relire');
    });
    it('programme : la parenthèse ou la fin du libellé ne masque plus la suggestion (« … (ex Salles de créativité) » ↔ « … (NEA) »)', function () {
      const ctx = L().buildContext({ projets: [], lignes: [], programmes: [
        { id: 1, Programme: 'Nouveaux espaces d\'apprentissage (NEA)' }, { id: 2, Programme: 'Prématuration' }, { id: 3, Programme: 'Premat-société' }, { id: 4, Programme: 'Chaires Innovations' }
      ], structures: [] });
      const prog = label => L().matchLabel(label, ctx.programmeList, p => [p.n], p => [p.label]);
      const nea = prog('Nouveaux espaces d\'apprentissage (ex Salles de créativité)');
      assertFalse(nea.exact); assertEqual(nea.suggestion && nea.suggestion.id, 1, 'même début, parenthèses différentes : suggéré');
      assertEqual(prog('Nouveaux espaces d\'apprentissage').suggestion.id, 1, 'sans la parenthèse : suggéré aussi');
      assertEqual(prog('Nouveaux espaces numériques (NEA)').suggestion, null, 'deux mots en commun, mais ni la même base ni un début : rien');
      assertEqual(prog('Nouveaux espaces d\'apprentissage connectés').suggestion.id, 1, 'le libellé de Grist est le début de celui de l\'export : suggéré');
      assertEqual(prog('Chaires').suggestion, null, 'un seul mot en commun : rien');
      assertEqual(prog('Prématuration (2024)').suggestion.id, 2, 'seule la parenthèse diffère');
      assertEqual(L().matchLabel('Nouveaux espaces d\'apprentissage (ex Salles de créativité)', ctx.programmeList, p => [p.n]).suggestion, null, 'sans libellés bruts, l\'ancienne règle seule s\'applique (structures inchangées)');
    });
  });

  describe('Import historique — le tableau de contrôle : une cellule par valeur, une couleur par sens', function () {
    function build(options = {}) {
      const lines = L().latestVersions(options.journal || JOURNAL).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
      const ctx = Object.assign(L().buildContext({ projets: options.projets || PROJETS, lignes: options.lignes || LIGNES, programmes: PROGRAMMES, structures: STRUCTURES, statusChoices: options.statusChoices }), options.ctx || {});
      const matches = new Map(grouped.entries.map(e => [e.key, L().matchEntry(e, ctx)]));
      return L().buildTable({ entries: grouped.entries, matches, decisions: options.decisions || new Map(), edits: options.edits || new Map(), ctx, now: Date.UTC(2026, 10, 18) });
    }
    const rowOf = (t, key) => t.rows.find(r => r.key === key);
    const states = row => Object.fromEntries(Object.keys(row.cells).map(k => [k, row.cells[k].state]));
    // 01/12/2026 : l'écart de nom d'ALPHA (orange) est une décision à prendre comme les autres : ici, « garder Grist ».
    const resolved = () => ({ decisions: new Map([[KEY.gamma, { mode: 'project', projectId: 12, confirmed: true }]]), edits: new Map([[KEY.fictif + '|prog', null], [KEY.delta + '|s|OPE-DEL-1', null], [KEY.alpha + '|name', 'Projet Alpha'], [KEY.gamma + '|name', 'Projet Gamma'], [KEY.delta + '|name', 'Projet Delta']]) });

    it('une ligne par projet, avec son état : ajout, modification, à confirmer', function () {
      const t = build();
      assertEqual(t.rows.length, 4);
      assertEqual(rowOf(t, KEY.fictif).state, 'add'); assertEqual(rowOf(t, KEY.alpha).state, 'mod'); assertEqual(rowOf(t, KEY.delta).state, 'mod');
      assertEqual(rowOf(t, KEY.gamma).state, 'tbd', 'nom proche : attend un choix');
      assertDeepEqual({ add: t.add, mod: t.mod, same: t.same, tbd: t.tbd, skip: t.skip, todo: t.todo, left: t.left }, { add: 1, mod: 2, same: 0, tbd: 1, skip: 0, todo: 4, left: 5 });
    });

    it('projet créé : tout est « ajouté », l\'acronyme vient du nom avant « - », les dates sont les plus larges, le statut suit la date de fin', function () {
      const row = rowOf(build(), KEY.fictif);
      assertEqual(row.cells.name.state, 'add'); assertEqual(row.cells.acr.v, 'PROJET FICTIF');
      assertEqual(row.cells.start.v, null, '07/12/2026 : le début est la date de l\'instance (information) ; sans instance, rien, et jamais la création de l\'OPE'); assertTrue(row.cells.start.info); assertEqual(row.cells.end.v, '2025-12-31');
      assertEqual(row.cells.stat.v, L().STATUS_CLOSED); assertEqual(row.cells.stat.state, 'add');
      assertDeepEqual(row.lines.map(l => [l.ope, l.state, l.cell.v]).sort(), [['FICTIF-0001', 'add', 'LAB1'], ['FICTIF-0002', 'add', 'LAB1']], 'le nom complet de la structure est reconnu : LAB1');
    });

    it('projet de Grist : vide = modifié (bleu), identique = inchangé, rempli et différent = écart, Grist garde sa valeur', function () {
      const alpha = rowOf(build(), KEY.alpha);
      assertDeepEqual(states(alpha), { name: 'conf', acr: 'same', prog: 'same', start: 'empty', end: 'same', stat: 'empty' });
      assertEqual(alpha.cells.name.v, 'Projet Alpha', 'la valeur de Grist reste affichée'); assertEqual(alpha.cells.name.alt, 'Projet Alpha (export)', 'celle de l\'export est montrée à côté');
      assertEqual(alpha.lines[0].state, 'fill', 'la structure de la ligne OPE était vide dans Grist'); assertEqual(alpha.lines[0].cell.v, 'LAB1');
      const full = rowOf(build({ projets: [Object.assign({}, PROJETS[0], { Programme: 2, Date_debut_Projet: UTC(2020, 1, 1) }), ...PROJETS.slice(1)] }), KEY.alpha);
      assertEqual(full.cells.prog.state, 'conf'); assertEqual(full.cells.prog.v, 'CTO Innovation'); assertEqual(full.cells.prog.alt, 'FARE');
      assertEqual(full.cells.start.v, null, '07/12/2026 : Date_debut_Projet de Grist n\'est jamais lue pour le début (c\'est la date de l\'instance)'); assertTrue(full.cells.start.info);
    });

    it('une valeur que Grist n\'accepte pas est une anomalie, avec sa raison et une suggestion quand un libellé est proche', function () {
      const t = build({ statusChoices: ['en cours', 'En retard'] });
      const fictif = rowOf(t, KEY.fictif);
      assertEqual(fictif.cells.prog.state, 'bad'); assertEqual(fictif.cells.prog.err, 'Programme inconnu dans Grist'); assertEqual(fictif.cells.prog.v, 'Programme fictif (test)');
      assertEqual(fictif.cells.stat.state, 'add', 'le statut que l\'import propose n\'est pas une anomalie, même absent de la liste : l\'écriture l\'y ajoute');
      assertTrue(fictif.cells.stat.willAdd, 'et la cellule sait qu\'il sera ajouté à la liste de choix');
      assertEqual(rowOf(t, KEY.delta).lines[0].state, 'bad'); assertEqual(rowOf(t, KEY.delta).lines[0].cell.err, 'Structure inconnue dans Grist');
      assertEqual(fictif.anomalies, 1, 'seul le programme reste à régler');
      const typed = build({ statusChoices: ['en cours', 'En retard'], edits: new Map([[KEY.fictif + '|stat', 'Statut inventé']]) });
      assertEqual(rowOf(typed, KEY.fictif).cells.stat.state, 'bad', 'une valeur choisie à la main hors de la liste reste refusée');
      assertEqual(rowOf(typed, KEY.fictif).cells.stat.err, 'Absent de la liste de choix');
      assertFalse(rowOf(typed, KEY.fictif).cells.stat.willAdd);
      const near = build({ journal: JOURNAL.map(r => (r.N_OPE === 'OPE-DEL-1' ? Object.assign({}, r, { Structure: 'Laboratoire fictiv' }) : r)) });
      assertEqual(rowOf(near, KEY.delta).lines[0].cell.hint, 'LAB1');
      const reversed = build({ journal: JOURNAL.map(r => (r.N_OPE === 'OPE-GAMMA-1' ? Object.assign({}, r, { Date_fin: UTC(2020, 1, 1) }) : r)) });
      assertEqual(rowOf(reversed, KEY.gamma).cells.end.state, 'bad'); assertEqual(rowOf(reversed, KEY.gamma).cells.end.err, 'Fin avant l\'ouverture');
      assertTrue(rowOf(reversed, KEY.gamma).cells.end.info, '07/12/2026 : la fin de l\'OPE reste une information (non modifiable ici) ; seule une fin avant l\'ouverture de l\'OPE est signalée');
    });

    it('statut proposé : écrit comme l\'option RÉELLE de la colonne de Grist (faute, accent, numéro devant), et seulement à défaut ajouté à la liste', function () {
      const past = UTC(2020, 1, 1), future = UTC(2030, 1, 1), now = UTC(2026, 11, 18), propose = (end, list) => L().proposeStatus(end, now, list);
      assertDeepEqual(propose(past, ['en cours', L().STATUS_CLOSED]), { value: L().STATUS_CLOSED, missing: false }, 'libellé identique : tel quel');
      assertDeepEqual(propose(past, ['en cours', 'Supposé clôturé, sans information']), { value: 'Supposé clôturé, sans information', missing: false }, 'autre orthographe : celle de Grist');
      assertDeepEqual(propose(past, ['2) En cours', '6) Suposé cloturé sans information sur ...']), { value: '6) Suposé cloturé sans information sur ...', missing: false }, 'numéro devant');
      assertDeepEqual(propose(future, ['2) En cours', 'En retard']), { value: '2) En cours', missing: false }, 'en cours aussi');
      assertDeepEqual(propose(past, ['en cours', 'En retard', 'Cloturé et reliquat traités']), { value: L().STATUS_CLOSED, missing: true }, 'aucun statut de ce sens dans la liste : à ajouter');
      assertDeepEqual(propose(past, []), { value: L().STATUS_CLOSED, missing: false }, 'liste inconnue : aucun contrôle, rien à ajouter');
      const t = build({ statusChoices: ['en cours', 'Supposé clôturé, sans information'] });
      assertEqual(rowOf(t, KEY.fictif).cells.stat.v, 'Supposé clôturé, sans information'); assertEqual(rowOf(t, KEY.fictif).cells.stat.state, 'add'); assertFalse(rowOf(t, KEY.fictif).cells.stat.willAdd);
    });

    it('un N° décision partagé par plusieurs projets n\'est pas une anomalie : l\'export est rapproché de celui dont le nom (ou l\'acronyme) ressemble nettement plus ; confirmation seulement si le nom ne départage pas', function () {
      const epsilon = Object.assign({}, delta, { Projet: 'Projet Epsilon financé', N_OPE: 'EPS-1', N_decision: 'DEC-2023-045', Structure: 'LAB1' });
      const decided = text => ({ numero_descisions_OLD: text });
      const projets = [
        Object.assign({ id: 20, Acronyme: 'ZZZ', Projet: 'Autre sujet', Programme: 0, Ligne_OPE: ['L'] }, decided('DEC-2023-045')),
        Object.assign({ id: 21, Acronyme: 'EPS', Projet: 'Projet Epsilon', Programme: 0, Ligne_OPE: ['L'] }, decided('DEC-2023-045 CTO'))
      ];
      const row = build({ journal: [Object.assign({ id: 1 }, epsilon)], projets }).rows[0];
      assertEqual(row.match.status, 'sure'); assertEqual(row.match.rung, 2); assertEqual(row.match.projectId, 21, 'le nom le plus proche est retenu, sans rien demander');
      assertTrue(row.match.byName, 'départagé par le nom'); assertIncludes(row.match.reason, 'partagé par 2 projets');
      assertTrue(row.state !== 'tbd', 'plus de ligne « À confirmer »'); assertEqual(row.target.id, 21);
      // Le cas d'Antoine (30/11/2026, capture « Quel projet de Grist ? ») : deux projets citent 20260921_2, le nom de l'export est celui du premier.
      const mars = Object.assign({ id: 1 }, delta, { Projet: '24h de l\'innovation mars 2027', N_OPE: 'OPE-2026-0673', N_decision: '20260921_2', Structure: 'LAB1' });
      const deux = [
        Object.assign({ id: 30, Acronyme: '24h inno 2027', Projet: '24h de l\'innovation mars 2027', Programme: 0, Ligne_OPE: ['L'] }, decided('20260921_2')),
        Object.assign({ id: 31, Acronyme: 'Semaine Inno 2026', Projet: 'Semaine de l\'innovation 2026', Programme: 0, Ligne_OPE: ['L'] }, decided('20260921_2'))
      ];
      const antoine = build({ journal: [mars], projets: deux }).rows[0];
      assertEqual(antoine.match.status, 'sure'); assertEqual(antoine.match.projectId, 30); assertEqual(antoine.state === 'tbd', false);
      // Le nom ne départage pas : aucun projet ne ressemble, ou plusieurs autant. Alors seulement, c'est à l'utilisateur de choisir.
      const flat = build({ journal: [Object.assign({ id: 1 }, epsilon, { Projet: 'Quelque chose de différent' })], projets }).rows[0];
      assertEqual(flat.state, 'tbd'); assertEqual(flat.match.status, 'conflict'); assertEqual(flat.match.rung, 2);
      assertEqual(flat.match.candidates.length, 2); assertFalse(flat.match.candidates.some(c => c.best), 'aucune piste signalée');
      const jumeaux = [
        Object.assign({ id: 40, Acronyme: 'EPA', Projet: 'Projet Epsilon A', Programme: 0, Ligne_OPE: ['L'] }, decided('DEC-2023-045')),
        Object.assign({ id: 41, Acronyme: 'EPB', Projet: 'Projet Epsilon B', Programme: 0, Ligne_OPE: ['L'] }, decided('DEC-2023-045'))
      ];
      const twin = build({ journal: [Object.assign({ id: 1 }, epsilon, { Projet: 'Projet Epsilon' })], projets: jumeaux }).rows[0];
      assertEqual(twin.match.status, 'conflict', 'deux noms aussi proches : on ne devine pas');
      assertDeepEqual(twin.match.candidates.map(c => c.id).sort(), [40, 41]);
    });

    // Renommer un programme de Grist comme UB Invest l'appelle (30/11/2026).
    const renameJournal = (...labels) => labels.map((label, i) => Object.assign({ id: i + 1 }, alpha, { Projet: 'Projet ' + (i + 1), N_OPE: 'N-' + (i + 1), Programme: label, Structure: 'LAB1' }));
    const keyOf = i => 'projet ' + i;

    it('renommer un programme comme UB Invest : la cellule et toutes celles qui disent pareil deviennent valides, le plan renomme Programmes.Programme (avec l\'ancien nom pour l\'annulation)', function () {
      const journal = renameJournal('CTO Innovations', 'CTO Innovations');
      const base = { journal, projets: [], lignes: [] };
      const t0 = build(base), cell0 = t0.rows[0].cells.prog;
      assertEqual(cell0.state, 'bad'); assertEqual(cell0.hint, 'CTO Innovation', 'la suggestion proche');
      assertDeepEqual(t0.renames, []); assertEqual(t0.plan.counts.programmesRenommes, 0);
      const edits = new Map();
      assertTrue(L().renameProgramme(t0, edits, keyOf(1) + '|prog', 2));
      assertEqual(edits.get('rename-programme|2'), 'CTO Innovations', 'le nom d\'UB Invest devient celui du programme');
      assertFalse(L().renameProgramme(t0, edits, 'inconnue|prog', 2), 'cellule inconnue : rien');
      assertFalse(L().renameProgramme(t0, edits, keyOf(1) + '|start', 2), 'seulement une cellule de programme');
      const t1 = build(Object.assign({ edits }, base));
      assertEqual(t1.rows[0].cells.prog.state, 'add'); assertEqual(t1.rows[1].cells.prog.state, 'add', 'sans « appliquer aux autres » : le programme porte déjà le nom');
      assertEqual(t1.rows[0].anomalies, 0);
      assertDeepEqual(t1.renames, [{ id: 2, from: 'CTO Innovation', to: 'CTO Innovations' }]);
      const op = t1.plan.phase1.find(o => o.table === 'Programmes');
      assertDeepEqual({ kind: op.kind, id: op.id, fields: op.fields, before: op.before }, { kind: 'update', id: 2, fields: { Programme: 'CTO Innovations' }, before: { Programme: 'CTO Innovation' } });
      assertEqual(t1.plan.counts.programmesRenommes, 1);
      assertEqual(addOfPlan(t1.plan, 'Projets').every(o => o.fields.Programme === 2), true, 'les projets créés pointent le programme renommé (même identifiant)');
      // Conséquence : une ligne qui dit encore l'ancien nom devient inconnue.
      const t2 = build({ journal: renameJournal('CTO Innovations', 'CTO Innovation'), projets: [], lignes: [], edits });
      assertEqual(t2.rows[1].cells.prog.state, 'bad', 'l\'ancien nom n\'existe plus dans Grist');
      // Un nom déjà pris par un autre programme ne renomme rien ; un programme déjà au bon nom non plus.
      assertDeepEqual(build({ journal, projets: [], lignes: [], edits: new Map([['rename-programme|2', 'FARE']]) }).renames, []);
      assertDeepEqual(build({ journal, projets: [], lignes: [], edits: new Map([['rename-programme|2', 'CTO Innovation']]) }).renames, []);
    });
    const addOfPlan = (plan, table) => plan.phase1.concat(plan.phase2).filter(op => op.kind === 'add' && op.table === table);

    it('annuler un lot défait le renommage d\'un programme, sauf si quelqu\'un l\'a renommé depuis', function () {
      const row = { id: 1, Lot: 'LOT-X', Table_modifiee: 'Programmes', Ligne: 2, Operation: 'modif', Apres: JSON.stringify({ Programme: 'CTO Innovations' }), Avant: JSON.stringify({ Programme: 'CTO Innovation' }), Annule: false };
      const undone = L().planUndo([row], 'LOT-X', { Programmes: [{ id: 2, Programme: 'CTO Innovations' }] });
      assertDeepEqual(undone.actions, [['UpdateRecord', 'Programmes', 2, { Programme: 'CTO Innovation' }]]);
      const changed = L().planUndo([row], 'LOT-X', { Programmes: [{ id: 2, Programme: 'Autre nom' }] });
      assertEqual(changed.actions.length, 0); assertEqual(changed.skipped[0].why, 'modifiée depuis l\'import');
    });

    it('une valeur choisie remplace celle de l\'export et lève l\'anomalie ; « ne pas renseigner » aussi', function () {
      const t = build({ edits: new Map([[KEY.fictif + '|prog', 'FARE'], [KEY.delta + '|s|OPE-DEL-1', 'DIESE']]) });
      assertEqual(rowOf(t, KEY.fictif).cells.prog.state, 'add'); assertEqual(rowOf(t, KEY.fictif).cells.prog.v, 'FARE');
      assertEqual(rowOf(t, KEY.delta).lines[0].cell.v, 'DIESE'); assertEqual(rowOf(t, KEY.delta).lines[0].state, 'add');
      assertEqual(t.left, 3, 'restent GAMMA à confirmer et, depuis le 01/12/2026, les écarts de nom (orange) d\'ALPHA et de DELTA : une case orange est à régler');
      const none = build({ edits: new Map([[KEY.fictif + '|prog', null]]) });
      assertEqual(rowOf(none, KEY.fictif).cells.prog.state, 'empty'); assertEqual(rowOf(none, KEY.fictif).anomalies, 0);
    });

    it('la même valeur invalide sur plusieurs projets se règle d\'un coup, sur demande seulement', function () {
      const twin = (name, ope) => Object.assign({}, alpha, { Projet: name, N_OPE: ope, Programme: 'CTO Innov. 2024', Structure: 'LAB1' });
      const journal = [Object.assign({ id: 1 }, twin('Projet Un', 'N-1')), Object.assign({ id: 2 }, twin('Projet Deux', 'N-2')), Object.assign({ id: 3 }, twin('Projet Trois', 'N-3'))];
      const t = build({ journal, projets: [], lignes: [] });
      const ids = t.rows.map(r => r.cells.prog.id);
      assertEqual(t.rows.every(r => r.cells.prog.state === 'bad'), true);
      assertEqual(L().similarBad(t, ids[0]).length, 2, 'deux autres projets disent la même chose');
      const all = new Map(); L().applyChoice(t, all, ids[0], 'FARE', true);
      assertEqual(all.size, 3);
      assertEqual(build({ journal, projets: [], lignes: [], edits: all }).left, 0);
      const one = new Map(); L().applyChoice(t, one, ids[0], 'FARE', false);
      assertEqual(one.size, 1, 'sans la case, une seule cellule change');
    });

    it('un N° OPE déjà sur un autre projet : anomalie à trancher (rattacher aussi, ou écarter le projet)', function () {
      const decisions = new Map([[KEY.alpha, { mode: 'project', projectId: 12, confirmed: true }]]);
      const line = t => rowOf(t, KEY.alpha).lines[0];
      const t = build({ decisions });
      assertEqual(line(t).state, 'bad'); assertEqual(line(t).conflict.owner, 'ALPHA'); assertEqual(rowOf(t, KEY.alpha).anomalies, 2, 'la ligne OPE prise + (01/12/2026) le nom de l\'export face à celui de GAMMA, orange');
      const keep = build({ decisions, edits: new Map([[KEY.alpha + '|c|OPE001', 'keep'], [KEY.alpha + '|name', 'Projet Gamma']]) });
      assertEqual(line(keep).state, 'fill'); assertEqual(rowOf(keep, KEY.alpha).anomalies, 0);
      assertTrue(keep.plan.phase2.some(op => op.id === 12 && op.fields.Ligne_OPE.includes(1)), 'la ligne OPE est rattachée au projet choisi');
    });

    it('décisions : « autre projet » sans choix attend ; écarter met de côté ; un projet absent de Grist n\'attend plus d\'accord', function () {
      const E = L().effectiveDecision;
      assertEqual(E({ status: 'new' }, null).confirmed, true); assertEqual(E({ status: 'new' }, null).action, 'create');
      assertEqual(E({ status: 'maybe', projectId: 12 }, null).confirmed, false);
      assertEqual(E({ status: 'maybe', projectId: 12 }, { mode: 'project', projectId: 12 }).confirmed, true);
      assertEqual(E({ status: 'sure', projectId: 10 }, { mode: 'other' }).action, 'pending');
      assertEqual(E({ status: 'conflict' }, null).action, 'pending');
      assertEqual(E({ status: 'sure', projectId: 10 }, { mode: 'skip' }).action, 'skip');
      assertEqual(E({ status: 'blocked' }, { mode: 'project', projectId: 3 }).action, 'skip');
    });
  });

  describe('Import historique — la simulation : ce qui sera écrit, et seulement ce que décrit la planche', function () {
    function plan(options = {}) {
      const lines = L().latestVersions(JOURNAL).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
      const ctx = Object.assign(L().buildContext({ projets: options.projets || PROJETS, lignes: LIGNES, programmes: PROGRAMMES, structures: STRUCTURES }), options.ctx || {});
      const matches = new Map(grouped.entries.map(e => [e.key, L().matchEntry(e, ctx)]));
      return L().buildPlan({ entries: grouped.entries, matches, decisions: options.decisions || new Map(), edits: options.edits || new Map(), ctx, now: Date.UTC(2026, 10, 18) });
    }
    const gammaOk = { mode: 'project', projectId: 12, confirmed: true };
    // Les points de départ réglés : GAMMA confirmé, programme fictif et structure inconnue non renseignés, écart de nom d'ALPHA (orange, à régler depuis le 01/12/2026) tranché pour Grist.
    const settled = (extra = {}) => ({
      decisions: new Map([[KEY.gamma, gammaOk]].concat(extra.decisions || [])),
      edits: new Map([[KEY.fictif + '|prog', null], [KEY.delta + '|s|OPE-DEL-1', null], [KEY.alpha + '|name', 'Projet Alpha'], [KEY.gamma + '|name', 'Projet Gamma'], [KEY.delta + '|name', 'Projet Delta']].concat(extra.edits || []))
    });
    const addOf = (p, table) => p.phase1.concat(p.phase2).filter(op => op.kind === 'add' && op.table === table);

    it('tant qu\'un projet porte une anomalie, un écart orange ou attend un choix, rien n\'est prévu pour lui : seul ALPHA (écart de nom tranché pour Grist) est prêt', function () {
      const p = plan({ edits: new Map([[KEY.alpha + '|name', 'Projet Alpha']]) });
      assertEqual(p.counts.aConfirmer, 3);
      assertEqual(plan().counts.aConfirmer, 4, 'sans ce choix, l\'écart de nom d\'ALPHA (orange) est à régler comme les trois autres');
      assertEqual(p.counts.projetsCrees, 0);
      assertEqual(p.counts.projetsLies, 0, '07/12/2026 : plus rien à compléter dans Projets pour ALPHA (son début est l\'instance, jamais écrit dans Date_debut_Projet)');
      assertEqual(p.counts.opesCompletees, 1, 'la structure de OPE001');
      assertEqual(p.counts.opesCreees, 0);
      assertTrue(p.phase1.concat(p.phase2).every(op => op.entry === KEY.alpha));
    });

    it('le plan dit quels statuts ajouter à la liste de choix (une fois chacun), et rien quand la liste a déjà l\'option', function () {
      const stat = list => plan(Object.assign(settled(), { ctx: { statusChoices: list } })).neededChoices;
      assertDeepEqual(stat(['en cours', 'En retard']), [L().STATUS_CLOSED], 'le statut fabriqué par l\'import manque');
      assertDeepEqual(stat(['en cours', 'Supposé clôturé, sans information']), [], 'l\'option réelle existe : rien à ajouter');
      assertDeepEqual(stat([]), [], 'liste inconnue : rien à ajouter');
    });

    it('anomalies réglées : crée le projet fictif et ses 2 lignes OPE, relie GAMMA, complète ALPHA et DELTA', function () {
      const p = plan(settled());
      assertDeepEqual({ projetsCrees: p.counts.projetsCrees, projetsLies: p.counts.projetsLies, opesCreees: p.counts.opesCreees, opesCompletees: p.counts.opesCompletees, aConfirmer: p.counts.aConfirmer, dejaAJour: p.counts.dejaAJour },
        { projetsCrees: 1, projetsLies: 2, opesCreees: 4, opesCompletees: 1, aConfirmer: 0, dejaAJour: 0 });
      assertEqual(p.actionCount, 8);
    });

    it('table Notifications supprimée : la colonne remplissage_automatique_Notifications n\'existe plus, l\'import ne l\'écrit pas et la création du projet ne casse pas (08/12/2026)', function () {
      const created = addOf(plan(Object.assign(settled(), { ctx: { hasColumn: (table, col) => col !== 'remplissage_automatique_Notifications' } })), 'Projets')[0].fields;
      assertFalse('remplissage_automatique_Notifications' in created, 'une colonne absente n\'est jamais écrite (Grist refuserait toute la création)');
      assertEqual(created.Projet, FICTIF, 'le projet est créé quand même');
    });

    it('un projet créé porte le nom, l\'acronyme avant « - », les dates min/max, le statut selon la date de fin, une note, et AUCUNE ligne Notifications', function () {
      const created = addOf(plan(settled()), 'Projets')[0].fields;
      assertEqual(created.Projet, FICTIF);
      assertEqual(created.Acronyme, 'PROJET FICTIF');
      assertFalse('Date_debut_Projet' in created, '07/12/2026 : le début du projet est celui de l\'instance ; Date_debut_Projet n\'est jamais écrite par l\'import');
      assertFalse('Date_de_fin_Projet' in created, '07/12/2026 : la fin opérationnelle du projet n\'est pas écrite par l\'import');
      assertFalse('Date_limite_financement' in created, 'ni la date limite de financement (saisie dans la fiche projet)');
      assertEqual(created.Statut_operationnel_projet, L().STATUS_CLOSED, 'fin passée : supposé clôturé');
      assertEqual(created.remplissage_automatique_Notifications, 0, 'la valeur par défaut créerait une ligne Notifications');
      assertEqual(created.Programme, 0, 'programme de l\'export inconnu de Grist, non renseigné : rien n\'est écrit');
      assertIncludes(created.comentaire_general_Suivi_projet, 'Créé par l\'import');
      assertDeepEqual(created.Ligne_OPE.slice(0, 1), ['L']);
      assertEqual(created.Ligne_OPE.length, 2, 'OPE 1 : la ligne InnovationS');
      assertEqual(created.Ligne_OPE_2.length, 2, 'OPE 2 : la ligne IDEX (une ligne par rang, voir suite-import-historique-ope-multiples.js)');
      const edited = plan(settled({ edits: [[KEY.fictif + '|acr', 'FIC'], [KEY.fictif + '|prog', 'CTO Innovation']] }));
      const fields = addOf(edited, 'Projets')[0].fields;
      assertEqual(fields.Acronyme, 'FIC', 'l\'acronyme modifié à l\'écran est repris'); assertEqual(fields.Programme, 2, 'le programme choisi est écrit par son id');
      assertFalse('Date_debut_Projet' in fields); assertFalse('Date_de_fin_Projet' in fields);
    });

    it('un projet de Grist garde son contenu : on ajoute la ligne OPE sans retirer les autres, programme et dates seulement s\'ils sont vides, l\'écart reste visible', function () {
      const projets = [Object.assign({}, PROJETS[0], { Programme: 2, Date_debut_Projet: UTC(2020, 1, 1), Ligne_OPE: ['L', 1, 99] }), ...PROJETS.slice(1)];
      // 01/12/2026 : un écart (orange) est à régler ; tant qu'il ne l'est pas, ALPHA n'est pas écrit du tout.
      const open = plan(Object.assign({ projets }, settled(), { edits: new Map([[KEY.fictif + '|prog', null], [KEY.delta + '|s|OPE-DEL-1', null]]) }));
      assertEqual(open.phase2.find(op => op.id === 10), undefined, 'écarts de programme, de date et de nom non tranchés : ALPHA n\'est pas écrit');
      assertEqual(open.counts.ecarts, 4, 'programme d\'ALPHA, et le nom des trois projets de Grist (le début n\'est plus un écart : c\'est la date de l\'instance)');
      const kept = settled(); kept.edits.set(KEY.alpha + '|prog', 'CTO Innovation');
      const p = plan(Object.assign({ projets }, kept));
      const alphaUpdate = p.phase2.find(op => op.id === 10) || { fields: {} }; // 07/12/2026 : plus aucune date à compléter, ALPHA peut n'avoir aucune écriture
      assertEqual(alphaUpdate.fields.Programme, undefined, 'programme déjà renseigné : jamais écrasé');
      assertEqual(alphaUpdate.fields.Date_debut_Projet, undefined, 'jamais écrite, même si elle diffère de l\'export');
      assertFalse('Date_de_fin_Projet' in alphaUpdate.fields, '07/12/2026 : même vide dans Grist, la fin opérationnelle du projet n\'est plus complétée par l\'import');
      assertFalse('Date_limite_financement' in alphaUpdate.fields, 'la date limite de financement n\'est jamais touchée');
      const delta = p.phase2.find(op => op.id === 14);
      assertDeepEqual(delta.fields.Ligne_OPE.slice(0, 1), ['L']);
      assertEqual(delta.before.Ligne_OPE[0], 'L');
    });

    it('prendre la valeur de l\'export à la place de celle de Grist : cellule par cellule, l\'ancienne valeur est gardée pour l\'annulation', function () {
      const projets = [Object.assign({}, PROJETS[0], { Programme: 2 }), ...PROJETS.slice(1)];
      const p = plan(Object.assign({ projets }, settled({ edits: [[KEY.alpha + '|prog', 'FARE']] })));
      const alphaUpdate = p.phase2.find(op => op.id === 10);
      assertEqual(alphaUpdate.fields.Programme, 1); assertEqual(alphaUpdate.before.Programme, 2);
    });

    it('la structure d\'une ligne OPE n\'est complétée que si elle est vide', function () {
      const p = plan(settled());
      const upd = p.phase1.find(op => op.kind === 'update');
      assertEqual(upd.id, 1); assertEqual(upd.fields.installe_chez, 1);
      const adds = addOf(p, 'Lignes_OPE').reduce((acc, op) => Object.assign(acc, { [op.fields.N_OPE]: op.fields.installe_chez }), {});
      assertDeepEqual(Object.keys(adds).sort().map(k => [k, adds[k]]), [['FICTIF-0001', 1], ['FICTIF-0002', 1], ['OPE-DEL-1', 0], ['OPE-GAMMA-1', 3]]);
      const lignes = [{ id: 1, N_OPE: 'OPE001', installe_chez: 3 }];
      const lines = L().latestVersions(JOURNAL).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
      const ctx = L().buildContext({ projets: PROJETS, lignes, programmes: PROGRAMMES, structures: STRUCTURES });
      const matches = new Map(grouped.entries.map(e => [e.key, L().matchEntry(e, ctx)]));
      const kept = L().buildTable({ entries: grouped.entries, matches, decisions: new Map(), edits: new Map(), ctx, now: Date.UTC(2026, 10, 18) });
      assertEqual(kept.rows.find(r => r.key === KEY.alpha).lines[0].state, 'conf', 'structure déjà renseignée et différente : Grist garde');
      assertFalse(kept.plan.phase1.some(op => op.kind === 'update'));
    });

    it('n\'écrit jamais une colonne calculée, ni une colonne absente du document ; jamais aucun montant', function () {
      const p = plan(Object.assign({ ctx: { isFormula: (t, c) => t === 'Projets' && c === 'Acronyme', hasColumn: (t, c) => !(t === 'Projets' && c === 'comentaire_general_Suivi_projet') } }, settled()));
      const created = addOf(p, 'Projets')[0].fields;
      assertFalse('Acronyme' in created, 'colonne calculée');
      assertFalse('comentaire_general_Suivi_projet' in created, 'colonne absente');
      const all = p.phase1.concat(p.phase2).flatMap(op => Object.keys(op.fields));
      assertFalse(all.some(col => /Attribue|Consomme|Disponible|Montant|^c20\d\d_|totalCP|Total_/.test(col)), 'aucun montant dans les écritures : ' + Array.from(new Set(all)).join(', '));
    });

    it('un projet mis de côté, ou bloqué par une erreur de l\'export, n\'écrit rien', function () {
      const s = settled({ decisions: [[KEY.alpha, { mode: 'skip' }]] });
      const p = plan(s);
      assertEqual(p.counts.misDeCote, 1);
      assertFalse(p.phase2.some(op => op.id === 10));
    });
  });

  describe('Import historique — les lots d\'import (Import_Lots, contrat avec les imports réguliers)', function () {
    const lot = (id, extra) => Object.assign({ id, Lot: '2026-11-18T10:00:00Z', Type: 'Reprise unique', Source: 'Fichier', Statut: 'A valider', Lot_journal: '' }, extra);

    it('un identifiant de lot est la date et l\'heure UTC à la seconde', function () {
      assertEqual(L().lotIdOf(Date.UTC(2026, 10, 18, 12, 45, 30, 987)), '2026-11-18T12:45:30Z');
    });

    it('la table Import_Lots a les colonnes du contrat, avec les listes de choix', function () {
      const cols = Object.fromEntries(L().LOTS_COLUMNS.map(c => [c.id, c]));
      assertDeepEqual(L().LOTS_COLUMNS.map(c => c.id), ['Lot', 'Type', 'Source', 'Fichier', 'Donnees_au', 'Recu_le', 'Lignes', 'Statut', 'Compare_a', 'Ajoutees', 'Modifiees', 'Absentes', 'Anomalies', 'Inchangees', 'Valide_par', 'Valide_le', 'Lot_journal', 'Note']);
      assertEqual(L().LOTS_TABLE, 'Import_Lots');
      assertDeepEqual(JSON.parse(cols.Type.widgetOptions).choices, ['Reprise unique', 'Macro', 'Détail']);
      assertDeepEqual(JSON.parse(cols.Source.widgetOptions).choices, ['Script', 'Fichier']);
      assertDeepEqual(JSON.parse(cols.Statut.widgetOptions).choices, ['A valider', 'Valide', 'Refuse', 'Annule', 'Remplace']);
      assertEqual(cols.Donnees_au.type, 'Date'); assertEqual(cols.Recu_le.type, 'DateTime:Europe/Paris'); assertEqual(cols.Lignes.type, 'Int');
      assertFalse(L().LOTS_COLUMNS.some(c => c.isFormula), 'aucune colonne calculée');
    });

    it('un fichier lu porte un même lot sur toutes ses lignes, et la ligne de lot naît « A valider »', function () {
      const headers = ['Programme', 'Projet', 'Financeur', 'Financeurs du projet', 'N° OPE', 'Libellé opération', 'Ligne budgétaire', 'Statuts', 'N° décision', 'Structure', 'Établissement', 'Date début', 'Date fin', 'Montant attribué', 'Part du projet',
        'Attribué 2022', 'Attribué 2023', 'Attribué 2024', 'Attribué 2025', 'Attribué 2026', 'Consommé AE', 'Consommé CP', 'Disponible AE', 'Disponible CP'];
      const row = n => headers.map(h => (h === 'N° OPE' ? n : (h === 'Projet' ? 'P' : (/Date/.test(h) ? '2024-01-01' : 0))));
      const parsed = L().readExport([headers, row('A-1'), row('A-2')], new Date(Date.UTC(2026, 10, 18, 12, 45, 30)), () => UTC(2024, 1, 1));
      assertEqual(parsed.records.length, 2);
      assertEqual(parsed.lot, '2026-11-18T12:45:30Z');
      assertTrue(parsed.records.every(r => r.Lot === '2026-11-18T12:45:30Z'), 'même Lot partout');
      const fields = L().newLotFields({ lot: parsed.lot, fichier: 'export.xlsx', recuLe: parsed.exporteLe, lignes: 2 });
      assertDeepEqual(fields, { Lot: '2026-11-18T12:45:30Z', Type: 'Reprise unique', Source: 'Fichier', Fichier: 'export.xlsx', Recu_le: parsed.exporteLe, Lignes: 2, Statut: 'A valider' });
    });

    it('un test d\'une ligne écrit au journal ne « valide » plus tout le chargement antérieur (257 lignes jamais écrites) ; un lot marqué Valide à tort est remis à valider', function () {
      const many = Array.from({ length: 40 }, (_, i) => ({ id: i + 1, Exporte_le: 1790000000, Lot: '', Projet: 'Projet ' + i }));
      const oneWrite = [{ Operation: 'ajout', Annule: false, Table_modifiee: 'Projets', Ligne: 5 }];
      assertEqual(L().planLegacyLot(many, [], oneWrite, new Date()).create.Statut, 'A valider', 'une écriture sur 40 projets ne valide pas le chargement');
      assertFalse(L().legacyWritten(many, oneWrite));
      const half = Array.from({ length: 20 }, (_, i) => ({ Operation: 'modif', Annule: false, Table_modifiee: 'Projets', Ligne: i + 100 }));
      assertTrue(L().legacyWritten(many, half), 'la moitié des projets écrits : le chargement est écrit');
      assertFalse(L().legacyWritten(many, half.map(r => Object.assign({}, r, { Annule: true }))), 'écritures annulées : rien d\'écrit');
      assertFalse(L().legacyWritten(many, [{ Operation: 'ajout', Annule: false, Table_modifiee: 'Lignes_OPE', Ligne: 1 }]), 'seules les lignes de Projets comptent');
      // Réparation du lot déjà marqué Valide (cas du 24/11) : même lot, jamais validé par « Écrire » (ni Lot_journal, ni Valide_le).
      const lines = many.map(r => Object.assign({}, r, { Lot: '2026-11-24T15:51:00Z' }));
      const wrong = lot(7, { Lot: '2026-11-24T15:51:00Z', Statut: 'Valide', Note: 'Chargement antérieur aux lots', Lot_journal: '', Valide_le: null });
      const fix = L().planLegacyRepair(lines, [wrong], oneWrite);
      assertDeepEqual(fix.lots, ['2026-11-24T15:51:00Z']);
      assertEqual(fix.actions.length, 1); assertEqual(fix.actions[0][2], 7); assertEqual(fix.actions[0][3].Statut, 'A valider'); assertIncludes(fix.actions[0][3].Note, 'remis à valider');
      assertEqual(L().planLegacyRepair(lines, [Object.assign({}, wrong, { Lot_journal: '2026-11-24T16:00:00Z' })], oneWrite).actions.length, 0, 'validé par « Écrire » : jamais touché');
      assertEqual(L().planLegacyRepair(lines, [Object.assign({}, wrong, { Valide_le: 1790000500 })], oneWrite).actions.length, 0, 'une date de validation : jamais touché');
      assertEqual(L().planLegacyRepair(lines, [wrong], half).actions.length, 0, 'vraiment écrit : le lot reste Valide');
      assertEqual(L().planLegacyRepair(lines, [Object.assign({}, wrong, { Note: 'autre' })], oneWrite).actions.length, 0, 'seuls les chargements antérieurs aux lots');
      assertEqual(L().planLegacyRepair(lines, [Object.assign({}, wrong, { Statut: 'A valider' })], oneWrite).actions.length, 0, 'déjà à valider : rien à faire');
    });

    it('les lignes sans lot (anciens chargements) sont rattachées à UN lot « Reprise unique », créé une seule fois', function () {
      const rows = [{ id: 1, Exporte_le: 1790000000, Lot: '' }, { id: 2, Exporte_le: 1790000100, Lot: null }, { id: 3, Exporte_le: 1790000200, Lot: '2026-11-01T00:00:00Z' }];
      const plan = L().planLegacyLot(rows, [], [], new Date(Date.UTC(2026, 10, 18)));
      assertEqual(plan.lot, L().lotIdOf(1790000000 * 1000), 'daté du plus ancien envoi');
      assertDeepEqual(plan.ids, [1, 2], 'seules les lignes sans lot');
      assertEqual(plan.create.Statut, 'A valider'); assertEqual(plan.create.Type, 'Reprise unique'); assertEqual(plan.create.Lignes, 2);
      const named = rows.map((r, i) => Object.assign({}, r, { Projet: 'Projet ' + 'AB'[i] || 'Projet' }));
      const wrote = ligne => ({ Operation: 'ajout', Annule: false, Table_modifiee: 'Projets', Ligne: ligne });
      const written = L().planLegacyLot(named, [], [wrote(10), wrote(11)], new Date());
      assertEqual(written.create.Statut, 'Valide', 'le journal a écrit tous les projets du chargement : le lot est déjà validé');
      const undone = L().planLegacyLot(named, [], [{ Operation: 'ajout', Annule: true, Table_modifiee: 'Projets', Ligne: 10 }, { Operation: 'chargement', Annule: false }], new Date());
      assertEqual(undone.create.Statut, 'A valider', 'écritures annulées ou simple chargement : rien n\'est validé');
      assertEqual(L().planLegacyLot(rows, [lot(9, { Lot: plan.lot })], [], new Date()).create, null, 'le lot existe déjà : pas de doublon');
      assertEqual(L().planLegacyLot(rows.slice(2), [], [], new Date()), null, 'tout porte déjà un lot');
    });

    it('validation : le lot du tableau passe en Valide avec la photo du contrôle, le lot validé d\'avant en Remplace', function () {
      const lots = [lot(1, { Lot: '2026-10-01T08:00:00Z', Statut: 'Valide' }), lot(2, { Lot: '2026-11-18T10:00:00Z' }), lot(3, { Lot: '2026-11-18T11:00:00Z', Type: 'Macro' }), lot(4, { Lot: '2026-11-17T09:00:00Z', Statut: 'Refuse' })];
      const actions = L().planLotValidation(lots, { lots: ['2026-11-18T10:00:00Z', '2026-11-18T11:00:00Z'], counts: { add: 3, mod: 5, same: 7, left: 0 }, journalLot: 'LOT-20261118125000', now: Date.UTC(2026, 10, 18, 13, 0, 0) });
      assertEqual(actions.length, 3, 'le lot validé d\'avant en Remplace, puis les deux lots du tableau en Valide (reprise unique et envoi du script)');
      assertDeepEqual(actions[0], ['UpdateRecord', 'Import_Lots', 1, { Statut: 'Remplace' }]);
      assertDeepEqual(actions[1], ['UpdateRecord', 'Import_Lots', 2, { Statut: 'Valide', Compare_a: '2026-10-01T08:00:00Z', Ajoutees: 3, Modifiees: 5, Inchangees: 7, Absentes: 0, Anomalies: 0, Valide_le: Date.UTC(2026, 10, 18, 13) / 1000, Lot_journal: 'LOT-20261118125000' }]);
      assertEqual(actions[2][2], 3); assertEqual(actions[2][3].Statut, 'Valide');
      assertDeepEqual(L().planLotValidation(lots, { lots: ['2026-11-17T09:00:00Z'], counts: {}, journalLot: 'X', now: Date.now() }), [], 'un lot refusé n\'est pas validé par une écriture');
      assertDeepEqual(L().planLotValidation(lots, { lots: ['2026-10-01T08:00:00Z'], counts: {}, journalLot: 'X', now: Date.now() }), [], 'déjà validé : rien à faire');
    });

    it('annulation : le lot du fichier (par son Lot) ou les lots écrits (par leur Lot_journal) passent en Annule, avec le motif', function () {
      const lots = [lot(1, { Lot: 'A' }), lot(2, { Lot: 'B', Statut: 'Valide', Lot_journal: 'LOT-1' }), lot(3, { Lot: 'C', Statut: 'Annule', Lot_journal: 'LOT-1' })];
      assertDeepEqual(L().planLotCancel(lots, { lot: 'A', note: 'Chargement annulé' }), [['UpdateRecord', 'Import_Lots', 1, { Statut: 'Annule', Note: 'Chargement annulé' }]]);
      assertDeepEqual(L().planLotCancel(lots, { journalLot: 'LOT-1', note: 'Écritures annulées' }), [['UpdateRecord', 'Import_Lots', 2, { Statut: 'Annule', Note: 'Écritures annulées' }]], 'un lot déjà annulé n\'est pas retouché');
      assertDeepEqual(L().planLotCancel(lots, { lot: '', journalLot: '' }), [], 'sans identifiant, rien ne correspond');
    });
  });

  describe('Import historique — contrôle des totaux : consommé de l\'export = somme du détail des dépenses', function () {
    const grouped = () => { const lines = L().latestVersions(JOURNAL).lines; return { lines, entries: L().groupProjects(lines, []).entries }; };
    it('sans détail des dépenses importé, le contrôle le dit au lieu de conclure', function () {
      const { lines, entries } = grouped();
      assertFalse(L().checkTotals(lines, entries, []).available);
    });
    it('concordance exacte : « OPE 001 » du détail retrouve « OPE 001 » de l\'export, sans espaces ni casse', function () {
      const { lines, entries } = grouped();
      const detail = [
        { Code_operation: 'FICTIF-0001', AE_consomme: 30000, CP_consomme: 20000 }, { Code_operation: 'fictif-0001', AE_consomme: 7500, CP_consomme: 10000 },
        { Code_operation: 'FICTIF-0002', AE_consomme: 30000, CP_consomme: 30000 }, { Code_operation: 'OPE001', AE_consomme: 1500, CP_consomme: 1200 },
        { Code_operation: 'OPE-GAMMA-1', AE_consomme: 800, CP_consomme: 800 }, { Code_operation: 'OPE-DEL-1', AE_consomme: 100, CP_consomme: 100 }
      ];
      const t = L().checkTotals(lines, entries, detail);
      assertTrue(t.available); assertEqual(t.gaps, 0); assertEqual(t.projectGaps, 0);
      assertEqual(t.total.diffAE, 0); assertEqual(t.total.diffCP, 0);
    });
    it('signale l\'écart par OPE et au total, un OPE sans détail, et un OPE du détail absent de l\'export', function () {
      const { lines, entries } = grouped();
      const detail = [{ Code_operation: 'FICTIF-0001', AE_consomme: 37000, CP_consomme: 30000 }, { Code_operation: 'FICTIF-0002', AE_consomme: 30000, CP_consomme: 30000 }, { Code_operation: 'ZZZ-1', AE_consomme: 5, CP_consomme: 5 }];
      const t = L().checkTotals(lines, entries, detail);
      const f1 = t.rows.find(r => r.ope === 'FICTIF-0001');
      assertEqual(f1.status, 'ecart'); assertEqual(f1.diffAE, 500); assertEqual(f1.diffCP, 0);
      assertEqual(t.rows.find(r => r.ope === 'OPE-DEL-1').status, 'sans-detail');
      assertDeepEqual(t.extra, ['ZZZ-1']);
      assertEqual(t.projects.find(p => p.name === FICTIF).status, 'ecart', 'le total du projet est lui aussi en écart');
      assertTrue(t.gaps >= 4);
    });
  });

  describe('Import historique — lecture de l\'export Excel (valeurs, dates, erreurs)', function () {
    const HEAD = ['Programme', 'Projet', 'Financeur', 'Financeurs du projet', 'N° OPE', 'Libellé opération', 'Ligne budgétaire', 'Date début', 'Date fin', 'Montant attribué', 'Part du projet', 'Attribué 2022', 'Attribué 2023', 'Attribué 2024', 'Attribué 2025', 'Attribué 2026', 'Consommé AE', 'Consommé CP', 'Disponible AE', 'Disponible CP', 'Statuts', 'N° décision', 'Structure', 'Établissement'];
    const row = (patch = {}) => HEAD.map(h => (h in patch ? patch[h] : null));
    const read = (rows, head = HEAD) => L().readExport([head].concat(rows), new Date('2026-11-18T13:00:00Z'), XlsxReader.excelDateToUnix);

    it('reconnaît les en-têtes sans accent ni casse, lit texte, nombres, pourcentages et dates (série Excel, JJ/MM/AAAA, AAAA-MM-JJ)', function () {
      const head = HEAD.map(h => h.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '') + ' ');
      const out = read([row({ 'N° OPE': ' OPE 1 ', Projet: 'P', Financeur: 'InnovationS', 'Ligne budgétaire': 'L1', 'Date début': { excelDate: 44927 }, 'Date fin': '31/12/2025', 'Montant attribué': '1 234,5', 'Part du projet': '60 %', 'Consommé AE': 10, 'N° décision': 9876 }),
        row({ 'N° OPE': 'OPE 2', Projet: 'P', 'Date début': '2024-02-29' })], head);
      assertEqual(out.errorCount, 0); assertEqual(out.records.length, 2);
      const r = out.records[0];
      assertEqual(r.N_OPE, 'OPE 1'); assertEqual(r.Date_debut, Date.UTC(2023, 0, 1) / 1000); assertEqual(r.Date_fin, Date.UTC(2025, 11, 31) / 1000);
      assertEqual(r.Montant_attribue, 1234.5); assertEqual(r.Part_du_projet, 0.6); assertEqual(r.Consomme_AE, 10); assertEqual(r.N_decision, '9876', 'un numéro lu comme nombre reste un texte');
      assertEqual(out.records[1].Date_debut, Date.UTC(2024, 1, 29) / 1000);
      assertFalse('Consomme_CP' in r, 'une cellule vide n\'écrit rien');
    });

    it('ajoute la clé de ligne et l\'instant du chargement (le même pour toutes les lignes) ; ignore les lignes vides et sans N° OPE', function () {
      const out = read([row({ 'N° OPE': 'A1', Financeur: 'F', 'Ligne budgétaire': 'LB' }), row(), row({ Projet: 'sans numéro' }), row({ 'N° OPE': 'A2' })]);
      assertEqual(out.records.length, 2); assertEqual(out.total, 3, 'la ligne entièrement vide n\'est pas comptée'); assertEqual(out.ignored, 1);
      assertEqual(out.records[0].Cle_ligne, 'A1|F|LB'); assertEqual(out.records[1].Cle_ligne, 'A2||');
      assertEqual(out.records[0].Exporte_le, new Date('2026-11-18T13:00:00Z').getTime() / 1000);
      assertEqual(out.records[0].Exporte_le, out.records[1].Exporte_le);
      assertEqual(out.projets, 0); assertEqual(out.opes, 2);
    });

    it('colonnes absentes : rien n\'est chargé et elles sont nommées ; colonnes en plus : listées', function () {
      const out = read([row({ 'N° OPE': 'A1' })], HEAD.filter(h => h !== 'Consommé CP' && h !== 'Statuts').concat(['Commentaire']));
      assertDeepEqual(out.missing, ['Consommé CP', 'Statuts']); assertEqual(out.records.length, 0);
      assertDeepEqual(out.unknown, ['Commentaire']);
      assertEqual(L().readExport([], new Date(), XlsxReader.excelDateToUnix).missing.length, 24, 'feuille vide : tout manque');
    });

    it('une valeur illisible est signalée avec sa ligne et sa colonne, et la ligne n\'est pas retenue', function () {
      const out = read([row({ 'N° OPE': 'A1' }), row({ 'N° OPE': 'A2', 'Consommé AE': 'abc', 'Date début': 'pas une date', 'Date fin': '31/02/2025' })]);
      assertEqual(out.errorCount, 3); assertEqual(out.records.length, 1);
      assertDeepEqual(out.errors.map(e => [e.line, e.column, e.value]), [[3, 'Date début', 'pas une date'], [3, 'Date fin', '31/02/2025'], [3, 'Consommé AE', 'abc']].sort((a, b) => out.errors.findIndex(e => e.column === a[1]) - out.errors.findIndex(e => e.column === b[1])));
    });
  });

  describe('Import historique — annuler un chargement de fichier', function () {
    it('retire les lignes de ce chargement (même instant) et seulement elles ; le chargement est un lot à part dans la liste', function () {
      const journal = [{ id: 5, Lot: 'CHARGEMENT-1', Horodatage: '2026-11-18T13:00:00Z', Table_modifiee: 'Import_Financements', Ligne: 0, Operation: 'chargement', Apres: JSON.stringify({ exporte_le: 1000.5, fichier: 'export.xlsx', lignes: 2 }), Annule: false },
        { id: 6, Lot: 'LOT-1', Horodatage: '2026-11-18T14:00:00Z', Table_modifiee: 'Projets', Ligne: 10, Operation: 'modif', Apres: '{}', Avant: '{}', Annule: false }];
      const rows = [{ id: 1, Exporte_le: 1000.5 }, { id: 2, Exporte_le: 1000.5 }, { id: 3, Exporte_le: 2000 }, { id: 4, Exporte_le: null }];
      const plan = L().planUnload(journal, 'CHARGEMENT-1', rows);
      assertDeepEqual(plan.actions, [['RemoveRecord', 'Import_Financements', 1], ['RemoveRecord', 'Import_Financements', 2]]);
      assertDeepEqual(plan.done, [5]);
      assertEqual(L().planUnload(journal, 'LOT-1', rows).actions.length, 0, 'un lot d\'écriture n\'est pas un chargement');
      const lots = L().summarizeLots(journal);
      const load = lots.find(l => l.lot === 'CHARGEMENT-1');
      assertEqual(load.kind, 'chargement'); assertEqual(load.info.fichier, 'export.xlsx'); assertEqual(load.modifs, 0); assertEqual(lots.find(l => l.lot === 'LOT-1').kind, 'ecriture');
    });
  });

  describe('Import historique — la page : lecture, tableau de contrôle, corrections', function () {
    it('Alt+Maj+I ouvre la page cachée ; sans table Import_Financements, elle la crée avec les colonnes de l\'export et dit comment la remplir', async function () {
      const mark = window.__TEST_CALLS__.length;
      document.dispatchEvent(new KeyboardEvent('keydown', { altKey: true, shiftKey: true, code: 'KeyI', bubbles: true }));
      await waitFor(() => !byId('view-import-historique').classList.contains('hidden'), 'page ouverte');
      await waitFor(() => /Choisir le fichier Excel/.test(byId('ih-root').textContent), 'invitation à choisir le fichier');
      const calls = window.__TEST_CALLS__.slice(mark);
      const created = calls.find(call => call.type === 'AddTable' && call.table === 'Import_Financements');
      assertTrue(!!created, 'la table du journal est créée par l\'outil');
      const byIdCol = Object.fromEntries(created.colDefs.map(col => [col.id, col]));
      const laterYears = window.CoreYears.list().filter(year => year > 2026).length; // 2027 à 2030 : colonnes facultatives de l'export (audit C2, 17/12/2026)
      assertEqual(created.colDefs.length, 38 + laterYears, '24 colonnes de l\'export + Attribué 2027 à 2030, Détail des décisions, Description du projet, Commentaire financement, Instance, Date instance, Installé, ID programme, ID projet, ID financement, Cle_ligne, Exporte_le, Lot, Lignes du lot et Retire_de_la_file');
      assertEqual(byIdCol.N_OPE.label, 'N° OPE', 'l\'étiquette reprend l\'en-tête Excel : l\'import de fichier associe tout seul');
      assertEqual(byIdCol.Attribue_2024.label, 'Attribué 2024'); assertEqual(byIdCol.Etablissement.label, 'Établissement');
      assertEqual(byIdCol.Date_debut.type, 'Date'); assertEqual(byIdCol.Consomme_AE.type, 'Numeric');
      assertFalse(created.colDefs.some(col => col.isFormula), 'aucune colonne calculée : le formulaire doit pouvoir tout envoyer');
      ['Programme', 'Projet', 'Financeur', 'Financeurs_du_projet', 'N_OPE', 'Libelle_operation', 'Ligne_budgetaire', 'Statuts', 'N_decision', 'Structure', 'Etablissement', 'Date_debut', 'Date_fin', 'Montant_attribue', 'Part_du_projet',
        'Attribue_2022', 'Attribue_2023', 'Attribue_2024', 'Attribue_2025', 'Attribue_2026', 'Consomme_AE', 'Consomme_CP', 'Disponible_AE', 'Disponible_CP', 'Cle_ligne', 'Exporte_le', 'Lot', 'Lignes_du_lot', 'Retire_de_la_file', 'Detail_decisions', 'Instance', 'Date_instance'].forEach(id => assertTrue(!!byIdCol[id], 'colonne ' + id));
      assertTrue(calls.some(call => call.type === 'AddTable' && call.table === 'Import_Journal'), 'le journal des écritures est créé aussi');
      assertIncludes(byId('ih-root').querySelector('.ih-prepared').textContent, `table Import_Financements (${38 + laterYears} colonnes)`);
      assertFalse(calls.some(call => call.table === 'Lignes_OPE' || call.table === 'Projets'), 'rien n\'est touché dans Projets ni Lignes_OPE (pas de formule de montant, pas de conversion)');
      assertTrue(!!byId('ih-pick') && !!byId('ih-file') && !byId('ih-write'), 'bouton pour choisir le fichier, pas de tableau sur un journal vide');
      assertFalse(!!document.querySelector('.nav-btn[data-view="view-import-historique"]'), 'pas dans la barre de navigation');
    });

    it('rouvrir la page ne recrée rien', async function () {
      await P().open();
      const mark = window.__TEST_CALLS__.length;
      await P().open();
      assertFalse(window.__TEST_CALLS__.slice(mark).some(call => ['AddTable', 'AddColumn', 'ModifyColumn'].includes(call.type)), 'aucune création au second passage');
    });

    it('une table Import_Financements déjà faite à la main : seules les colonnes manquantes sont ajoutées, les lignes ne sont pas touchées', async function () {
      const mark = window.__TEST_CALLS__.length;
      await setup();
      const calls = window.__TEST_CALLS__.slice(mark);
      const added = calls.filter(call => call.type === 'AddColumn' && call.table === 'Import_Financements').map(call => call.colId);
      assertTrue(added.length > 0 && added.includes('Cle_ligne') && added.includes('Exporte_le'), 'les colonnes absentes sont ajoutées');
      assertFalse(added.includes('N_OPE') || added.includes('Projet') || added.includes('Consomme_AE'), 'celles qui existent ne sont pas recréées');
      assertFalse(calls.some(call => call.table === 'Import_Financements' && ['RemoveRecord', 'AddRecord'].includes(call.type)), 'aucune ligne du journal n\'est ajoutée ni retirée');
      assertTrue(calls.filter(call => call.table === 'Import_Financements' && call.type === 'UpdateRecord').every(call => Object.keys(call.fields).join() === 'Lot'), 'seule la colonne Lot est posée sur les lignes (rattachement à un lot)');
      assertEqual((await grist('Import_Financements')).length, 6, 'les 6 envois sont toujours là');
      assertEqual(document.querySelectorAll('.ih-tr').length, 4, 'et l\'outil travaille sur eux comme avant');
    });

    it('journal vide : la page le dit et ne propose pas d\'écrire', async function () {
      await setup({ journal: [] });
      assertIncludes(byId('ih-root').textContent, 'Charge le fichier Excel d\'UB Invest');
      assertFalse(!!byId('ih-write'));
    });

    it('si Grist refuse la création de la table, la page le dit au lieu de rester vide', async function () {
      window.__mockSetTable('Import_Financements', { id: [], N_OPE: [] });
      window.__mockSetTable('Projets', toTable(PROJETS)); window.__mockSetTable('Lignes_OPE', toTable(LIGNES));
      P().resetState();
      const original = window.grist.docApi.applyUserActions;
      window.grist.docApi.applyUserActions = async function (actions) {
        if (actions.some(action => action[0] === 'AddColumn')) throw new Error('droits insuffisants');
        return original.apply(this, arguments);
      };
      try { await P().open(); } finally { window.grist.docApi.applyUserActions = original; }
      assertIncludes(byId('ih-root').textContent, 'Préparation de Grist impossible');
      assertIncludes(byId('ih-root').textContent, 'droits insuffisants');
    });

    it('un tableau : une ligne par projet, ses états, ses couleurs, des compteurs par filtre, une légende et un résumé', async function () {
      await setup();
      assertEqual(document.querySelectorAll('.ih-tr').length, 4);
      assertEqual(rowState(FICTIF), 'add'); assertEqual(rowState('Projet Alpha (export)'), 'mod'); assertEqual(rowState('Un tout autre libellé'), 'mod'); assertEqual(rowState('GAMMA - Projet Gamma financé'), 'tbd', 'à confirmer');
      const head = Array.from(document.querySelectorAll('.ih-t th')).map(th => th.textContent);
      assertDeepEqual(head, ['Statut', 'Titre complet', 'Acronyme', 'Programme', 'Début (instance)', 'Fin OPE', 'Statut du projet', 'Attribué', 'Lignes OPE · structure']);
      assertTrue(!!cellEl(KEY.fictif + '|prog').classList.contains('c-bad'), 'programme inconnu : cellule rouge');
      assertTrue(cellEl(KEY.fictif + '|name').classList.contains('c-add'), 'projet créé : cellule verte');
      assertEqual(cellEl(KEY.alpha + '|start'), null, '07/12/2026 : le début est la date de l\'instance, une information : aucune case à cliquer, aucune couleur d\'écart');
      assertTrue(cellEl(KEY.alpha + '|name').classList.contains('c-conf'), 'nom différent de celui de Grist : cellule orange, Grist garde');
      assertIncludes(cellEl(KEY.alpha + '|name').textContent, 'UB Invest : Projet Alpha (export)');
      assertIncludes(cellEl(KEY.fictif + '|prog').textContent, 'Programme inconnu dans Grist');
      const counts = Array.from(document.querySelectorAll('[data-ih-filter]')).reduce((acc, b) => Object.assign(acc, { [b.dataset.ihFilter]: b.querySelector('.kanban-count').textContent }), {});
      assertDeepEqual(counts, { all: '4', todo: '4', mod: '0', add: '0', same: '0', skip: '0' }, 'chaque projet est dans une seule case : 01/12/2026, une case orange (écart de nom d\'ALPHA et de DELTA) est à régler comme une rouge : 4 à régler, 0 prêt');
      assertDeepEqual(Array.from(document.querySelectorAll('[data-ih-filter]')).map(b => b.dataset.ihFilter), ['all', 'todo', 'mod', 'add', 'same', 'skip'], 'les filtres qui servent le plus d\'abord');
      assertDeepEqual(Array.from(document.querySelectorAll('[data-ih-filter].is-zero')).map(b => b.dataset.ihFilter), ['mod', 'add', 'same', 'skip'], 'un filtre à zéro est marqué (le style le masque tant qu\'il n\'est pas choisi)');
      assertEqual(document.querySelectorAll('.ih-legend .ih-sw').length, 4, 'légende : ajouté, modifié, écart, anomalie');
      const summary = byId('ih-root').querySelector('.ih-summary');
      assertIncludes(summary.textContent, '5 lignes d\'UB Invest'); assertIncludes(summary.textContent, '5 N° OPE'); assertFalse(/projet/.test(summary.textContent), 'le nombre de projets n\'est plus répété ici (puce Tous et pied de page)');
      assertDeepEqual(Array.from(summary.querySelectorAll('.ih-wide-only')).map(el => el.textContent.trim()).slice(0, 2), ['d\'UB Invest', 'N°'], '23/12/2026 : sous 1 263 px, le résumé perd les mots que les puces disent déjà et tient sur leur rangée');
      assertTrue(summary.title.includes('5 lignes de financement') && summary.title.includes('sur 6 reçues'), 'la phrase complète est dans l\'infobulle');
      assertTrue(!!byId('ih-root').querySelector('.ih-strip [data-ih-box="legende"] .ih-legend'), 'la légende est dans le volet « Couleurs »');
      assertEqual(byId('ih-root').querySelector('[data-ih-box="checks"] summary').textContent.includes('7 sur 7'), true);
    });

    it('filtres et recherche : « Ajouts » et la saisie d\'un N° OPE ne gardent que les projets concernés', async function () {
      await setup();
      document.querySelector('[data-ih-filter="add"]').click();
      assertEqual(document.querySelectorAll('.ih-tr').length, 0, 'le seul projet à créer a encore une anomalie : il est compté dans « À régler », pas dans « Ajouts »');
      document.querySelector('[data-ih-filter="todo"]').click();
      assertEqual(document.querySelectorAll('.ih-tr').length, 4, 'les projets à régler');
      document.querySelector('[data-ih-filter="todo"]').click();
      const search = byId('ih-search'); search.value = 'ope-del'; fire(search, 'input');
      assertEqual(document.querySelectorAll('.ih-tr').length, 1);
      assertIncludes(document.querySelector('.ih-tr').textContent, 'Un tout autre libellé');
    });

    it('cliquer une case ouvre un panneau d\'édition sous elle ; le choix ne s\'applique qu\'au clic sur Valider ; Échap, Annuler ou un clic ailleurs abandonnent', async function () {
      await setup();
      assertIncludes(document.querySelector('.ih-actions-bar').textContent, '4 à régler');
      assertFalse(!!byId('ih-edit'), 'aucun panneau avant le clic');
      openCell(KEY.fictif + '|prog');
      const panel = byId('ih-edit');
      assertTrue(!!panel, 'le panneau s\'ouvre');
      assertTrue(!panel.closest('td'), 'hors du tableau : la ligne ne grandit pas');
      assertIncludes(panel.textContent, 'Programme');
      assertIncludes(panel.textContent, 'Programme fictif (test)', 'ce que dit l\'export');
      assertIncludes(panel.querySelector('.ih-edit-problem').textContent, 'Programme inconnu dans Grist', 'le problème est dit');
      const select = inEl(KEY.fictif + '|prog');
      assertEqual(select.tagName, 'SELECT');
      assertFalse(select.size > 1, 'une liste FERMÉE (une ligne) : le panneau ne devient pas long');
      assertDeepEqual(Array.from(select.options).map(o => o.value), ['', 'FARE', 'CTO Innovation', '__none'], 'une invite, les programmes de Grist, et « ne pas renseigner »');
      assertEqual(select.value, '', 'rien n\'est choisi d\'avance');
      assertTrue(okBtn().disabled, 'Valider attend un choix');
      pickIn(KEY.fictif + '|prog', 'FARE');
      assertFalse(okBtn().disabled, 'un choix fait, Valider est possible');
      assertTrue(cellEl(KEY.fictif + '|prog').classList.contains('c-bad'), 'choisir n\'applique RIEN');
      assertIncludes(document.querySelector('.ih-actions-bar').textContent, '4 à régler');
      assertEqual(P().state.hist.past.length, 0, 'aucune étape annulable : rien n\'a changé');
      byId('ih-root').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      assertFalse(!!byId('ih-edit'), 'Échap referme sans rien changer');
      assertTrue(cellEl(KEY.fictif + '|prog').classList.contains('c-bad'));
      openCell(KEY.fictif + '|prog'); pickIn(KEY.fictif + '|prog', 'FARE');
      byId('ih-edit').querySelector('[data-ih-edit-cancel]').click();
      assertFalse(!!byId('ih-edit'), 'Annuler referme');
      assertTrue(cellEl(KEY.fictif + '|prog').classList.contains('c-bad'));
      openCell(KEY.fictif + '|prog'); pickIn(KEY.fictif + '|prog', 'FARE');
      byId('ih-root').querySelector('.ih-actions-bar').click();
      assertFalse(!!byId('ih-edit'), 'un clic ailleurs abandonne la saisie');
      assertTrue(cellEl(KEY.fictif + '|prog').classList.contains('c-bad'));
      openCell(KEY.fictif + '|prog'); pickIn(KEY.fictif + '|prog', 'FARE');
      okBtn().click();
      assertFalse(!!byId('ih-edit'), 'Valider referme');
      assertTrue(cellEl(KEY.fictif + '|prog').classList.contains('c-add'));
      assertEqual(cellEl(KEY.fictif + '|prog').textContent.trim(), 'FARE');
      assertIncludes(document.querySelector('.ih-actions-bar').textContent, '3 à régler');
      assertEqual(P().state.hist.past.length, 1, 'une étape annulable');
      assertEqual(writeCalls().length, 0, 'une correction n\'écrit rien dans Grist');
    });

    it('Entrée valide, double-clic sur une valeur aussi ; ouvrir une autre case laisse la première intacte', async function () {
      await setup();
      openCell(KEY.fictif + '|prog'); pickIn(KEY.fictif + '|prog', 'CTO Innovation');
      byId('ih-edit').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      assertFalse(!!byId('ih-edit')); assertEqual(cellEl(KEY.fictif + '|prog').textContent.trim(), 'CTO Innovation', 'Entrée valide');
      openCell(KEY.fictif + '|prog'); pickIn(KEY.fictif + '|prog', 'FARE');
      inEl(KEY.fictif + '|prog').dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
      assertFalse(!!byId('ih-edit')); assertEqual(cellEl(KEY.fictif + '|prog').textContent.trim(), 'FARE', 'le double-clic sur une valeur valide');
      openCell(KEY.fictif + '|acr'); inEl(KEY.fictif + '|acr').value = 'ZZ'; fire(inEl(KEY.fictif + '|acr'), 'input');
      openCell(KEY.fictif + '|name');
      assertEqual(cellEl(KEY.fictif + '|acr').textContent.trim(), 'PROJET FICTIF', 'ouvrir une autre case abandonne la saisie de la première');
    });

    it('un texte se change au clavier ; une cellule orange propose de garder Grist ou de prendre l\'export', async function () {
      await setup();
      fixCell(KEY.fictif + '|acr', 'FIC');
      assertEqual(cellEl(KEY.fictif + '|acr').textContent.trim(), 'FIC');
      openCell(KEY.alpha + '|name');
      assertDeepEqual(Array.from(inEl(KEY.alpha + '|name').options).map(o => o.textContent.slice(0, 40)), ['Garder Grist : Projet Alpha', 'Prendre UB Invest : Projet Alpha (export', 'Ce n\'est pas le même projet : créer un n', 'Pas le même projet : nouveau, avec un pr', 'Ce n\'est pas celui-là : choisir un autre']); // 30/11/2026 : deux options de plus ; 03/12/2026 : une troisième, « avec un projet parent » (voir suite-import-type-projet.js)
      assertIncludes(byId('ih-edit').querySelector('.ih-edit-problem').textContent, 'laquelle garder');
      pickIn(KEY.alpha + '|name', 'Projet Alpha (export)'); okEdit();
      assertTrue(cellEl(KEY.alpha + '|name').classList.contains('c-fill'), 'valeur de l\'export prise : cellule bleue');
      assertEqual(cellEl(KEY.alpha + '|name').textContent.trim(), 'Projet Alpha (export)');
      fixCell(KEY.alpha + '|name', 'Projet Alpha');
      assertTrue(cellEl(KEY.alpha + '|name').classList.contains('c-same'), 'Grist gardé : plus d\'écart');
    });

    it('la même valeur invalide sur plusieurs projets : la case « appliquer aux autres » règle tout, ou une seule cellule', async function () {
      const twin = (name, ope, id) => Object.assign({ id }, alpha, { Projet: name, N_OPE: ope, Programme: 'CTO Innov. 2024', Structure: 'LAB1' });
      await setup({ journal: [twin('Projet Un', 'N-1', 1), twin('Projet Deux', 'N-2', 2), twin('Projet Trois', 'N-3', 3)], projets: [], lignes: [] });
      assertEqual(document.querySelectorAll('.ih-t td.c-bad').length, 3);
      openCell('projet un|prog');
      assertIncludes(document.querySelector('.ih-all').textContent, 'Appliquer aussi aux 2 autres « CTO Innov. 2024 »');
      pickIn('projet un|prog', 'FARE'); okEdit();
      assertEqual(document.querySelectorAll('.ih-t td.c-bad').length, 0, 'les trois sont réglées');
      assertIncludes(document.querySelector('.ih-actions-bar').textContent, 'Prêt à écrire');
      await setup({ journal: [twin('Projet Un', 'N-1', 1), twin('Projet Deux', 'N-2', 2)], projets: [], lignes: [] });
      openCell('projet un|prog');
      assertIncludes(document.querySelector('.ih-all').textContent, 'Appliquer aussi à l\'autre « CTO Innov. 2024 »', 'au singulier quand il n\'y en a qu\'un');
      const box = document.querySelector('[data-ih-all]'); box.checked = false; fire(box, 'change');
      pickIn('projet un|prog', 'FARE'); okEdit();
      assertEqual(document.querySelectorAll('.ih-t td.c-bad').length, 1, 'case décochée : une seule cellule change');
    });

    it('04/12/2026 (Antoine : « ça m\'a redemandé ») : corriger toutes les cases d\'un même nom d\'export retient la correspondance ; une seule case corrigée est une exception, rien n\'est retenu', async function () {
      const twin = (name, ope, id) => Object.assign({ id }, alpha, { Projet: name, N_OPE: ope, Programme: 'CTO Innov. 2024', Structure: 'LAB1' });
      await setup({ journal: [twin('Projet Un', 'N-1', 1), twin('Projet Deux', 'N-2', 2), twin('Projet Trois', 'N-3', 3)], projets: [], lignes: [] });
      assertEqual(P().state.table.plan.counts.correspondances, 0, 'rien de retenu tant que les cases sont rouges');
      openCell('projet un|prog'); pickIn('projet un|prog', 'FARE'); okEdit();
      assertEqual(P().state.table.plan.counts.correspondances, 1, '« CTO Innov. 2024 » = FARE est retenu (écrit à « Écrire »)');
      assertEqual(P().state.table.correspondances.list[0].raw, 'CTO Innov. 2024');
      assertDeepEqual(P().state.table.plan.neededAliases, ['Programmes']);
      await setup({ journal: [twin('Projet Un', 'N-1', 1), twin('Projet Deux', 'N-2', 2)], projets: [], lignes: [] });
      openCell('projet un|prog');
      const box = document.querySelector('[data-ih-all]'); box.checked = false; fire(box, 'change');
      pickIn('projet un|prog', 'FARE'); okEdit();
      assertEqual(P().state.table.plan.counts.correspondances, 0, 'case décochée : une exception, pas une correspondance');
    });

    it('« Prochaine anomalie » mène à la prochaine cellule rouge, et se grise quand il n\'y en a plus', async function () {
      await setup();
      assertFalse(byId('ih-next').disabled);
      click('ih-next');
      assertTrue(document.querySelectorAll('.ih-t .flash').length === 1, 'la cellule visée clignote');
      fixAll();
      assertTrue(byId('ih-next').disabled);
    });

    it('le statut d\'un projet : choisir un projet de Grist, en créer un, ou l\'écarter ; « Autre projet… » attend le choix', async function () {
      await setup();
      openCell(KEY.gamma + '|status');
      assertDeepEqual(Array.from(inEl(KEY.gamma + '|status').options).map(o => o.textContent.replace(/\s+/g, ' ')), ['→ Projet Gamma (GAMMA) (90 %)', 'Créer un nouveau projet', 'Créer une ligne fille (prolongation, réattribution)…', 'Autre projet…', 'Écarter ce projet', 'Retirer de la file d\'attente…']);
      assertTrue(byId('ih-edit').querySelector('.ih-edit-other').hidden, 'la liste de tous les projets reste cachée');
      pickIn(KEY.gamma + '|status', 'p:12'); okEdit();
      assertEqual(rowState('GAMMA - Projet Gamma financé'), 'mod', 'confirmé : le projet est complété');
      openCell(KEY.fictif + '|status');
      pickIn(KEY.fictif + '|status', 'other');
      assertEqual(rowState(FICTIF), 'add', 'rien ne change tant qu\'on n\'a pas validé');
      assertFalse(byId('ih-edit').querySelector('.ih-edit-other').hidden, 'la liste de tous les projets de Grist apparaît');
      assertTrue(okBtn().disabled, 'Valider attend le projet choisi');
      pickIn(KEY.fictif + '|other', '12');
      assertFalse(okBtn().disabled); okEdit();
      assertEqual(rowState(FICTIF), 'mod', 'relié à GAMMA');
      assertIncludes(rowOfName(FICTIF).querySelector('.s1').textContent, 'trouvé par');
      fixCell(KEY.fictif + '|status', 'skip');
      assertEqual(rowState(FICTIF), 'skip');
      assertFalse(!!rowOfName(FICTIF).querySelector('.c-bad'), 'un projet écarté n\'a plus d\'anomalie');
    });

    it('« À confirmer » avec une piste (nom proche) : corriger la case Projet confirme la piste, le Statut passe au vert sans second clic (ligne #49 d\'Antoine) ; Ctrl+Z rend les deux', async function () {
      await setup();
      const status = () => rowOfName('GAMMA - Projet Gamma financé').querySelector('td.s1.st');
      assertTrue(status().classList.contains('c-bad'), 'au départ : « À confirmer »'); assertEqual(rowState('GAMMA - Projet Gamma financé'), 'tbd');
      assertEqual(P().state.decisions.get(KEY.gamma), undefined, 'aucune décision au départ');
      fixCell(KEY.gamma + '|name', 'GAMMA - Projet Gamma financé'); // il corrige le nom dans la colonne Projet : « Prendre l'export »
      assertEqual(P().state.table.rows.find(r => r.key === KEY.gamma).cells.name.v, 'GAMMA - Projet Gamma financé');
      assertFalse(status().classList.contains('c-bad'), 'le Statut n\'est plus rouge');
      assertTrue(rowState('GAMMA - Projet Gamma financé') !== 'tbd', 'plus « à confirmer »');
      assertDeepEqual({ mode: P().state.decisions.get(KEY.gamma).mode, projectId: P().state.decisions.get(KEY.gamma).projectId, confirmed: P().state.decisions.get(KEY.gamma).confirmed }, { mode: 'project', projectId: 12, confirmed: true });
      assertIncludes(status().textContent, 'trouvé par');
      const todoBefore = P().state.table.todo;
      byId('ih-hist-undo').click();
      assertTrue(status().classList.contains('c-bad'), 'Ctrl+Z : le Statut redevient à confirmer, avec la case Projet');
      assertEqual(P().state.decisions.get(KEY.gamma), undefined);
      assertEqual(P().state.table.todo, todoBefore + 1);
    });

    it('sans piste (plusieurs projets de Grist en conflit), corriger une case ne devine rien : le Statut reste à régler', async function () {
      const jumeaux = [
        { id: 40, Acronyme: 'EPA', Projet: 'Projet Epsilon A', Programme: 0, Ligne_OPE: ['L'], numero_descisions_OLD: 'DEC-2023-045' },
        { id: 41, Acronyme: 'EPB', Projet: 'Projet Epsilon B', Programme: 0, Ligne_OPE: ['L'], numero_descisions_OLD: 'DEC-2023-045' }
      ];
      await setup({ journal: [Object.assign({ id: 1 }, delta, { Projet: 'Quelque chose de différent' })], projets: jumeaux });
      const key = 'quelque chose de different';
      assertEqual(P().state.table.rows[0].state, 'tbd'); assertEqual(P().state.table.rows[0].match.status, 'conflict');
      fixCell(key + '|s|OPE-DEL-1', '__none');
      assertEqual(P().state.table.rows[0].state, 'tbd', 'toujours à confirmer : aucune piste à valider');
      assertEqual(P().state.decisions.get(key), undefined);
    });

    it('« À confirmer » par le nom : la case Statut pose une question courte (pas un diagnostic), la fenêtre explique le souci puis ce qu\'il faut faire, sans rouge ni liste de types qui mange la place (01/12/2026)', async function () {
      await setup();
      const status = rowOfName('GAMMA - Projet Gamma financé').querySelector('td.s1.st');
      assertIncludes(status.querySelector('small').textContent, 'même projet que « Projet Gamma »');
      assertTrue(status.querySelector('small').textContent.length < 60, 'le texte tient dans la colonne sans la grandir');
      assertIncludes(status.getAttribute('title'), 'Tant que ce n\'est pas décidé, ce projet n\'est pas écrit');
      openCell(KEY.gamma + '|status');
      const panel = byId('ih-edit');
      assertEqual(panel.querySelector('.ih-edit-title').textContent, 'Quel projet de Grist ?');
      assertFalse(!!panel.querySelector('.ih-edit-problem'), 'pas de bandeau rouge : ce n\'est pas une erreur de l\'export');
      const ask = panel.querySelector('.ih-edit-ask').textContent;
      assertIncludes(ask, 'Le souci'); assertIncludes(ask, 'À faire'); assertIncludes(ask, 'Projet Gamma');
      assertIncludes(ask, 'aucun N° OPE ni N° de décision d\'UB Invest n\'est déjà dans ce projet');
      assertIncludes(ask, 'Créer un nouveau projet');
      const type = panel.querySelector('[data-ih-type="rowtype"]');
      assertFalse(type.hasAttribute('size'), 'le type d\'une ligne est une liste à une ligne, pas 9 lignes');
    });

    it('« Quel projet de Grist ? » : le tableau de contexte met les projets de Grist en piste et la ligne de l\'export face à face, avec leurs OPE de chaque côté (07/12/2026)', async function () {
      await setup();
      openCell(KEY.gamma + '|status');
      const table = byId('ih-edit').querySelector('table.ih-ctx');
      assertTrue(!!table, 'le tableau de contexte est dans la fenêtre');
      assertDeepEqual(Array.from(table.querySelectorAll('thead th')).map(th => th.textContent.trim()), ['Titre complet', 'OPE Grist', 'OPE UB Invest']);
      const rows = Array.from(table.querySelectorAll('tbody tr')), who = tr => tr.querySelector('th').textContent.replace(/\s+/g, ' ').trim();
      assertTrue(rows.length >= 2, 'au moins un projet de Grist, puis l\'export');
      assertIncludes(who(rows[0]), 'Projet de Grist'); assertIncludes(who(rows[0]), 'Projet Gamma');
      assertIncludes(who(rows[rows.length - 1]), 'Projet d\'UB Invest'); assertIncludes(who(rows[rows.length - 1]), 'GAMMA - Projet Gamma financé');
      assertFalse(Array.from(byId('ih-edit').querySelectorAll('.ih-edit-fact dt')).some(dt => dt.textContent === 'N° OPE' || dt.textContent === 'Ligne de l\'export'), 'le nom de la ligne et ses N° OPE ne sont dits qu\'une fois, dans le tableau');
    });

    it('écriture partielle (30/11/2026, Antoine : « oui ») : « Écrire » reste actif tant qu\'un projet est prêt, même s\'il reste du rouge ; la fenêtre dit combien de projets ne seront pas écrits ; la case « relu » reste obligatoire ; rien n\'est écrit avant le clic', async function () {
      await setup();
      assertEqual(P().state.table.ready, 0, 'au départ rien n\'est prêt : depuis le 01/12/2026, l\'écart de nom d\'ALPHA (orange) est à régler lui aussi');
      fixCell(KEY.alpha + '|name', 'Projet Alpha');
      const t = P().state.table;
      assertEqual(t.todo, 3, '3 projets à régler une fois ALPHA tranché'); assertTrue(t.ready >= 1, 'et au moins un projet prêt');
      assertFalse(byId('ih-write-open').disabled, 'actif : des projets sont prêts, ceux à régler ne sont simplement pas écrits');
      assertIncludes(byId('ih-write-open').title, 'ne sont pas écrits');
      assertIncludes(document.querySelector('.ih-actions-bar').textContent, '3 projets à régler ne seront pas écrits');
      assertFalse(byId('ih-ack').disabled, 'la case « relu » est disponible malgré le rouge');
      assertTrue(byId('ih-write').disabled, 'l\'écriture attend la case « relu »');
      byId('ih-ack').checked = true; fire(byId('ih-ack'), 'change');
      assertFalse(byId('ih-write').disabled);
      assertIncludes(byId('ih-write').textContent, `Écrire ${t.plan.actionCount} action`);
      assertIncludes(byId('ih-write-modal').textContent, '3 projets restent à régler : ils ne sont pas écrits');
      assertEqual(writeCalls().length, 0, 'aucune écriture');
      fixCell(KEY.fictif + '|prog', '__none');
      assertFalse(byId('ih-ack').checked, 'une correction demande de relire');
      assertTrue(byId('ih-write').disabled);
    });

    it('un bouton inactif se voit inactif : « Écrire » est grisé (avec la raison au survol) quand rien n\'est prêt, jamais bleu plein sans effet', async function () {
      await setup({ journal: JOURNAL.filter(row => row.Projet === 'Un tout autre libellé') });
      const t = P().state.table;
      assertEqual(t.ready, 0); assertTrue(t.todo > 0);
      assertTrue(byId('ih-write-open').disabled, 'rien n\'est prêt : rien à écrire');
      assertIncludes(byId('ih-write-open').title, 'Rien n\'est prêt à être écrit');
      assertIncludes(document.querySelector('.ih-actions-bar').textContent, 'Rien à écrire pour l\'instant');
    });

    it('un N° OPE partagé par deux projets dans l\'export (OPE RH) : les deux projets sont gardés, la ligne OPE est créée une seule fois', async function () {
      const shared = [Object.assign({ id: 1 }, alpha, { Projet: 'P1', N_OPE: 'B' }), Object.assign({ id: 2 }, alpha, { Projet: 'P2', N_OPE: 'B', Financeur: 'IDEX' })];
      await setup({ journal: shared });
      assertEqual(document.querySelectorAll('.ih-tr.is-skip').length, 0, 'aucun projet écarté');
      assertEqual(P().state.table.rows.length, 2);
      assertIncludes(document.querySelector('.ih-tr').textContent, 'partagée');
      const opes = P().state.table.plan.phase1.filter(op => op.table === 'Lignes_OPE' && op.kind === 'add');
      assertEqual(opes.length, 1, 'une seule ligne OPE pour les deux projets');
    });

    it('le contrôle des totaux s\'affiche sous le bandeau quand le détail des dépenses existe', async function () {
      await setup({ depenses: [{ Code_operation: 'FICTIF-0001', AE_consomme: 1, CP_consomme: 1 }] });
      assertIncludes(byId('ih-root').querySelector('[data-ih-box="totals"]').textContent, 'OPE en écart');
      assertTrue(byId('ih-root').querySelector('[data-ih-box="totals"]').classList.contains('is-bad'), 'la puce passe en rouge quand il y a un écart (le volet reste fermé : rien ne pousse le tableau)');
      assertFalse(byId('ih-root').querySelector('[data-ih-box="totals"]').open);
    });

    it('les chiffres s\'additionnent : N projets = à régler + à écrire + déjà à jour + écartés (même total sur les puces, le pied de page et le bouton), les actions seulement dans la confirmation', async function () {
      const check = (label, expected) => {
        const t = P().state.table, sum = t.todo + t.okAdd + t.okMod + t.okSame + t.skip;
        assertEqual(sum, t.projects, label + ' : chaque projet est dans une seule case');
        const chips = Array.from(document.querySelectorAll('[data-ih-filter]')).reduce((acc, b) => Object.assign(acc, { [b.dataset.ihFilter]: Number(b.querySelector('.kanban-count').textContent) }), {});
        assertEqual(chips.all, t.projects, label + ' : puce Tous'); assertEqual(chips.todo + chips.add + chips.mod + chips.same + chips.skip, chips.all, label + ' : les puces s\'additionnent');
        const tally = document.querySelector('.ih-actions-bar .ih-tally').textContent;
        assertIncludes(tally, `${t.projects} ${t.projects > 1 ? 'projets' : 'projet'} : `, label + ' : le total en tête du pied de page');
        assertFalse(/action/.test(document.querySelector('.ih-actions-bar .ih-left').textContent), label + ' : pas d\'action dans le décompte des projets');
        Object.keys(expected).forEach(part => assertIncludes(tally, expected[part], label + ' : ' + part));
        assertEqual(document.querySelectorAll('.ih-tr').length, t.projects, label + ' : une ligne de tableau par projet');
        return t;
      };
      await setup();
      let t = check('au départ', { aRegler: '4 à régler' });
      assertEqual(t.projects, 4);
      fixCell(KEY.alpha + '|name', 'Projet Alpha');
      t = check('ALPHA tranché', { aRegler: '3 à régler', aEcrire: '1 à écrire' });
      const tip = document.querySelector('.ih-actions-bar .ih-tally').title;
      assertIncludes(tip, 'compté une seule fois : 4 = 3 à régler'); assertIncludes(tip, '4 anomalies en tout'); assertIncludes(tip, 'au moins une cellule rouge ou orange'); assertIncludes(tip, '+ 1 à écrire'); assertIncludes(tip, '+ 0 déjà à jour');
      assertIncludes(byId('ih-write-open').textContent, 'Écrire 1 projet…');
      fixCell(KEY.fictif + '|status', 'skip');
      t = check('un projet écarté', { aRegler: '2 à régler', aEcrire: '1 à écrire', ecarte: '1 écarté' });
      fixAll();
      t = check('tout réglé', { aEcrire: '3 à écrire', ecarte: '1 écarté', rien: 'rien à régler' });
      assertEqual(t.ready, 3); assertIncludes(byId('ih-write-open').textContent, 'Écrire 3 projets…');
      await setup({ journal: JOURNAL.filter(row => row.N_OPE === 'OPE 001'), projets: PROJETS, lignes: LIGNES });
      check('un projet déjà à jour ou à compléter', {});
    });

    // Annuler / rétablir (30/11/2026, demande urgente d'Antoine : un mauvais clic l'a obligé à tout vider).
    const press = (key, extra, target) => {
      const event = new KeyboardEvent('keydown', Object.assign({ key, ctrlKey: true, bubbles: true, cancelable: true }, extra || {}));
      (target || document).dispatchEvent(event);
      return event;
    };
    const stat = () => document.querySelector('.ih-actions-bar .ih-tally').textContent;

    it('Ctrl+Z annule la dernière correction, Ctrl+Y et Ctrl+Maj+Z la rétablissent, sur plusieurs étapes ; une nouvelle correction vide « rétablir »', async function () {
      await setup();
      assertTrue(byId('ih-hist-undo').disabled && byId('ih-hist-redo').disabled, 'au départ, rien à annuler ni à rétablir');
      fixCell(KEY.fictif + '|prog', 'FARE');
      fixCell(KEY.fictif + '|acr', 'FIC2');
      fixCell(KEY.gamma + '|status', 'p:12');
      assertEqual(P().state.hist.past.length, 3, 'trois corrections, trois étapes');
      assertIncludes(stat(), '3 à régler'); // ALPHA, GAMMA et DELTA : depuis le 01/12/2026 leur écart de nom (orange) est à régler aussi
      assertFalse(byId('ih-hist-undo').disabled);
      assertIncludes(byId('ih-hist-undo').title, 'Annuler : statut de « GAMMA - Projet Gamma financé »');
      const first = press('z');
      assertTrue(first.defaultPrevented, 'le navigateur ne fait pas son propre annuler');
      assertEqual(rowState('GAMMA - Projet Gamma financé'), 'tbd', 'le projet relié par erreur redevient « à confirmer »');
      assertIncludes(stat(), '3 à régler');
      press('z');
      assertEqual(cellEl(KEY.fictif + '|acr').textContent.trim(), 'PROJET FICTIF', 'l\'acronyme retrouve la valeur d\'avant');
      press('z');
      assertTrue(cellEl(KEY.fictif + '|prog').classList.contains('c-bad'), 'le programme est de nouveau en anomalie');
      assertIncludes(stat(), '4 à régler');
      assertEqual(P().state.edits.size + P().state.decisions.size, 0, 'tout est revenu au départ');
      assertTrue(byId('ih-hist-undo').disabled, 'plus rien à annuler');
      assertEqual(writeCalls().length, 0, 'annuler n\'écrit rien dans Grist');
      press('y');
      assertTrue(cellEl(KEY.fictif + '|prog').classList.contains('c-add'), 'Ctrl+Y rétablit le programme');
      press('z', { shiftKey: true });
      assertEqual(cellEl(KEY.fictif + '|acr').textContent.trim(), 'FIC2', 'Ctrl+Maj+Z rétablit l\'acronyme');
      click('ih-hist-undo');
      assertEqual(cellEl(KEY.fictif + '|acr').textContent.trim(), 'PROJET FICTIF', 'le bouton ↶ fait la même chose que Ctrl+Z');
      click('ih-hist-redo');
      assertEqual(cellEl(KEY.fictif + '|acr').textContent.trim(), 'FIC2', 'le bouton ↷ aussi');
      click('ih-hist-undo');
      fixCell(KEY.fictif + '|acr', 'FIC');
      assertTrue(byId('ih-hist-redo').disabled, 'une nouvelle correction vide les étapes à rétablir');
      press('y');
      assertEqual(cellEl(KEY.fictif + '|acr').textContent.trim(), 'FIC', 'rétablir ne fait plus rien');
    });

    it('un message de quelques secondes dit ce qui a été annulé (ou qu\'il n\'y a rien) ; les champs de texte gardent leur propre Ctrl+Z', async function () {
      await setup();
      const note = () => document.querySelector('.ih-actions-bar .ih-note');
      assertTrue(note().classList.contains('visually-hidden'), '23/12/2026 : au repos, la note ne répète pas le compteur à l\'écran (elle reste lue par un lecteur d\'écran)');
      press('z');
      assertEqual(note().textContent, 'Rien à annuler.'); assertTrue(note().classList.contains('is-flash')); assertFalse(note().classList.contains('visually-hidden'), 'le message se voit');
      fixCell(KEY.fictif + '|prog', 'FARE');
      press('z');
      assertIncludes(note().textContent, 'Annulé : programme de « PROJET FICTIF - exemple de format »');
      press('y');
      assertIncludes(note().textContent, 'Rétabli : programme de');
      const search = byId('ih-search');
      const typed = press('z', null, search);
      assertFalse(typed.defaultPrevented, 'dans la recherche, Ctrl+Z reste celui du champ de texte');
      assertEqual(P().state.hist.past.length, 1, 'l\'historique n\'a pas bougé');
      assertFalse(press('z', { ctrlKey: false }).defaultPrevented, 'sans Ctrl, rien');
      assertFalse(press('z', { altKey: true }).defaultPrevented, 'avec Alt, rien (autre raccourci)');
    });

    it('« appliquer aux autres » (une valeur posée sur plusieurs projets) s\'annule d\'un seul Ctrl+Z', async function () {
      const twin = (name, ope, id) => Object.assign({ id }, alpha, { Projet: name, N_OPE: ope, Programme: 'CTO Innov. 2024', Structure: 'LAB1' });
      await setup({ journal: [twin('Projet Un', 'N-1', 1), twin('Projet Deux', 'N-2', 2), twin('Projet Trois', 'N-3', 3)], projets: [], lignes: [] });
      assertEqual(document.querySelectorAll('.ih-t td.c-bad').length, 3);
      fixCell('projet un|prog', 'FARE');
      assertEqual(document.querySelectorAll('.ih-t td.c-bad').length, 0, 'les trois réglées d\'un coup');
      assertEqual(P().state.hist.past.length, 1, 'une seule étape');
      press('z');
      assertEqual(document.querySelectorAll('.ih-t td.c-bad').length, 3, 'un Ctrl+Z défait les trois');
      press('y');
      assertEqual(document.querySelectorAll('.ih-t td.c-bad').length, 0);
    });

    it('un projet écarté ou relié à tort se récupère : le statut est une étape comme une cellule', async function () {
      await setup();
      assertEqual(rowState(FICTIF), 'add');
      fixCell(KEY.fictif + '|status', 'skip');
      assertEqual(rowState(FICTIF), 'skip');
      press('z');
      assertEqual(rowState(FICTIF), 'add', 'le projet écarté par un mauvais clic est de nouveau dans le tableau');
      openCell(KEY.fictif + '|status'); pickIn(KEY.fictif + '|status', 'other');
      assertTrue(!!inEl(KEY.fictif + '|other'));
      pickIn(KEY.fictif + '|other', '12'); okEdit();
      assertEqual(rowState(FICTIF), 'mod', 'relié à GAMMA');
      press('z');
      assertEqual(rowState(FICTIF), 'add', 'une seule étape : relié à GAMMA (choisir « autre projet » sans valider n\'en est pas une)');
    });

    it('« Repartir de zéro » n\'est plus définitif : Ctrl+Z rend tous les choix, et le brouillon est de nouveau enregistré', async function () {
      await setup();
      fixAll();
      assertEqual(P().state.edits.size + P().state.decisions.size, 6, 'les trois corrections de départ + (01/12/2026) les trois écarts de nom tranchés');
      click('ih-tools-btn'); click('ih-draft-clear'); click('ih-draft-clear-confirm');
      await waitFor(() => P().state.edits.size + P().state.decisions.size === 0, 'choix oubliés');
      assertIncludes(stat(), '4 à régler');
      assertIncludes(document.querySelector('.ih-actions-bar .ih-note').textContent, 'Ctrl+Z les rétablit');
      press('z');
      assertEqual(P().state.edits.size + P().state.decisions.size, 6, 'les six choix sont revenus');
      assertIncludes(stat(), 'rien à régler');
      await P().flushDraft();
      const rows = await grist('Import_Brouillon');
      assertEqual(Number(rows[rows.length - 1].Nb_choix), 6, 'le brouillon de Grist suit');
    });

    it('après « Écrire », la pile d\'étapes est vidée (les choix écrits ne s\'annulent plus)', async function () {
      await setup();
      fixAll();
      assertTrue(P().state.hist.past.length >= 3);
      await ackWrite();
      assertEqual(P().state.hist.past.length, 0); assertEqual(P().state.hist.future.length, 0);
      assertTrue(byId('ih-hist-undo').disabled);
    });

    it('page allégée : une barre (filtres, recherche, ⋯ Outils), un bandeau de puces, aucune phrase de commandes dans la page', async function () {
      await setup();
      const root = byId('ih-root');
      const bar = root.querySelector('.ih-bar');
      assertTrue(!!bar.querySelector('#ih-search') && !!bar.querySelector('#ih-tools-btn') && !!bar.querySelector('.ih-chips'), 'filtres, recherche et Outils dans la même barre');
      assertTrue(byId('ih-tools-menu').hidden, 'le menu est fermé au départ');
      fixCell(KEY.alpha + '|name', 'Projet Alpha'); // la puce « Montants » n'existe que s'il y a des montants à écrire : il faut un projet prêt (ALPHA, écart de nom tranché)
      const pills = Array.from(root.querySelectorAll('.ih-strip > .ih-vol')).map(el => el.getAttribute('data-ih-box'));
      assertDeepEqual(pills, ['envois', 'montants', 'checks', 'totals', 'rangs', 'legende', 'formulaire', 'correspondances'], 'puces : envois, montants, contrôles, totaux, rangs OPE (toujours là, même à 0), couleurs ; « formulaire » et « correspondances » n\'ont pas de puce (leur résumé est caché par le style, ils s\'ouvrent depuis Outils)');
      assertFalse(root.querySelector('.ih-vol[open]') !== null, 'aucun volet ouvert d\'office : rien ne pousse le tableau');
      assertTrue(!!byId('ih-write').closest('#ih-write-modal'), 'le bouton final de l\'écriture est dans la fenêtre de confirmation, pas dans la barre');
      assertTrue(byId('ih-write-modal').hidden, 'fenêtre fermée au départ');
      const menu = Array.from(byId('ih-tools-menu').querySelectorAll('.ih-item')).map(el => el.textContent.replace(/\s+/g, ' ').trim());
      assertTrue(menu.some(text => text.startsWith('Charger un autre fichier')), 'charger un autre fichier est dans le menu');
      assertTrue(menu.some(text => text.startsWith('Formulaire du script')), 'le formulaire du script est dans le menu');
      assertTrue(menu.some(text => text.startsWith('Correspondances')), 'les correspondances retenues sont dans le menu (04/12/2026)');
    });

    it('les volets n\'ont pas la classe des pastilles de statut (« ih-pill » : texte gras, sans retour à la ligne) et la légende explique chaque couleur', async function () {
      await setup();
      const root = byId('ih-root');
      assertEqual(root.querySelectorAll('.ih-strip details.ih-pill').length, 0, 'la classe des volets est « ih-vol » : « ih-pill » force white-space:nowrap et font-weight:800, ce qui coupait le texte du volet');
      assertTrue(root.querySelectorAll('.ih-strip details.ih-vol').length >= 5);
      root.querySelectorAll('.ih-strip details.ih-vol').forEach(box => {
        assertTrue(!!box.querySelector('.ih-drawer-head > .ih-drawer-title') && !!box.querySelector('.ih-drawer-head > [data-ih-close-box]'), 'en-tête (titre + croix) : ' + box.getAttribute('data-ih-box'));
      });
      const items = Array.from(root.querySelectorAll('[data-ih-box="legende"] .ih-legend .ih-sw'));
      assertEqual(items.length, 4);
      items.forEach(sw => assertTrue(sw.parentElement.querySelector('b').textContent.length > 2 && sw.parentElement.querySelector('em').textContent.length > 10, 'chaque couleur a un nom et une explication'));
      assertIncludes(root.querySelector('[data-ih-box="legende"] .ih-legend').textContent, 'Anomalie à régler');
    });

    it('le menu ⋯ Outils s\'ouvre au clic, se referme au clic ailleurs et sur Échap', async function () {
      await setup();
      click('ih-tools-btn');
      assertFalse(byId('ih-tools-menu').hidden); assertTrue(P().state.tools); assertEqual(byId('ih-tools-btn').getAttribute('aria-expanded'), 'true');
      click('ih-tools-btn');
      assertTrue(byId('ih-tools-menu').hidden, 'un second clic le referme'); assertEqual(byId('ih-tools-btn').getAttribute('aria-expanded'), 'false');
      click('ih-tools-btn');
      document.querySelector('.ih-t').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      assertTrue(byId('ih-tools-menu').hidden, 'un clic dans le tableau le referme'); assertFalse(P().state.tools);
      click('ih-tools-btn');
      byId('ih-root').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      assertTrue(byId('ih-tools-menu').hidden, 'Échap le referme');
    });

    it('« Formulaire du script » (menu Outils) ouvre son volet ; un volet à la fois ; ✕, Échap et un clic ailleurs le ferment ; le tableau ne bouge pas', async function () {
      await setup();
      const box = id => byId('ih-root').querySelector(`[data-ih-box="${id}"]`);
      click('ih-tools-btn');
      document.querySelector('[data-ih-open-box="formulaire"]').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      assertTrue(box('formulaire').open, 'le volet du formulaire s\'ouvre'); assertTrue(byId('ih-tools-menu').hidden, 'le menu se referme');
      const rows = document.querySelectorAll('.ih-tr').length;
      box('checks').open = true; fire(box('checks'), 'toggle');
      assertTrue(box('checks').open); assertFalse(box('formulaire').open, 'un seul volet à la fois');
      assertEqual(document.querySelectorAll('.ih-tr').length, rows, 'les volets ne changent pas le tableau');
      document.querySelector('[data-ih-close-box="checks"]').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      assertFalse(box('checks').open, 'la croix ferme le volet');
      box('legende').open = true; fire(box('legende'), 'toggle');
      byId('ih-root').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      assertFalse(box('legende').open, 'Échap ferme le volet');
      box('totals').open = true; fire(box('totals'), 'toggle');
      document.querySelector('.ih-t').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      assertFalse(box('totals').open, 'un clic dans le tableau ferme le volet');
    });

    it('« Écrire N actions… » ouvre une fenêtre de confirmation (récapitulatif + case « relu ») ; Retour la ferme sans rien écrire ; seule la case débloque l\'écriture', async function () {
      await setup();
      assertTrue(byId('ih-write-open').disabled, 'au départ rien n\'est prêt (01/12/2026 : l\'écart de nom d\'ALPHA, orange, est à régler)');
      fixCell(KEY.alpha + '|name', 'Projet Alpha');
      assertFalse(byId('ih-write-open').disabled, 'actif : un projet est prêt (écriture partielle), les projets à régler ne sont simplement pas écrits');
      assertIncludes(document.querySelector('.ih-actions-bar').textContent, '3 projets à régler ne seront pas écrits');
      fixAll();
      assertFalse(byId('ih-write-open').disabled);
      assertIncludes(byId('ih-write-open').textContent, 'Écrire 4 projets…', 'le bouton parle en projets, comme le reste de la page');
      assertIncludes(document.querySelector('.ih-actions-bar').textContent, 'rien à régler');
      assertTrue(byId('ih-write-modal').hidden, 'la fenêtre n\'est pas ouverte avant le clic');
      click('ih-write-open');
      assertFalse(byId('ih-write-modal').hidden); assertTrue(P().state.confirmWrite);
      assertIncludes(byId('ih-write-modal').textContent, 'Prêt à écrire : 4 projets, soit 8 actions dans Grist'); assertIncludes(byId('ih-write-modal').textContent, '1 projet créé');
      assertTrue(byId('ih-write').disabled, 'l\'écriture attend la case « J\'ai relu le tableau »');
      document.querySelector('[data-ih-write-cancel]').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      assertTrue(byId('ih-write-modal').hidden); assertFalse(P().state.confirmWrite);
      click('ih-write-open');
      byId('ih-root').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      assertTrue(byId('ih-write-modal').hidden, 'Échap ferme la fenêtre');
      click('ih-write-open');
      byId('ih-write-modal').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      assertTrue(byId('ih-write-modal').hidden, 'un clic sur le fond la ferme');
      assertEqual(writeCalls().length, 0, 'rien n\'a été écrit');
      click('ih-write-open');
      const ack = byId('ih-ack'); ack.checked = true; fire(ack, 'change');
      assertFalse(byId('ih-write').disabled);
      click('ih-write');
      await waitFor(() => document.querySelector('.ih-banner'), 'résultat de l\'écriture');
      assertEqual(writeCalls().length, 8, 'l\'écriture a bien eu lieu après la confirmation');
      assertTrue(byId('ih-write-modal') === null || byId('ih-write-modal').hidden);
    });

    it('le message « Créé dans Grist » est un bandeau flottant qui se ferme d\'un clic et disparaît seul (il ne pousse pas le tableau)', async function () {
      await setup();
      const state = P().state;
      state.prepared = ['colonne Test']; state.preparedHidden = false; state.preparedTimer = null;
      P().render();
      const toast = document.querySelector('.ih-prepared');
      assertTrue(!!toast && toast.classList.contains('ih-toast'), 'bandeau flottant');
      assertTrue(!!state.preparedTimer, 'un minuteur le fait disparaître');
      toast.querySelector('[data-ih-dismiss-prepared]').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      assertTrue(!document.querySelector('.ih-prepared'), 'la croix le retire');
      assertEqual(state.preparedTimer, null, 'minuteur arrêté');
      P().render();
      assertTrue(!document.querySelector('.ih-prepared'), 'il ne revient pas au rendu suivant');
    });

    it('« Créé dans Grist » : bande discrète tout en bas, plusieurs structures résumées (« 11 structures créées »), détail au survol ou au clic sur « détail » (Antoine : « vraiment tout en bas »)', async function () {
      await setup();
      const state = P().state;
      const names = ['UF SE', 'UF STAPs', 'UF CHIMIE', 'UF Physique', 'UF SDI', 'DSPEG', 'TechnoShop', 'Département Droit', 'Service RH', 'Département Sciences', 'LAMC'];
      state.prepared = names.map(name => `structure « ${name} »`); state.preparedHidden = false; state.preparedDetail = false; state.preparedTimer = null;
      P().render();
      const strip = document.querySelector('.ih-prepared');
      assertTrue(strip.classList.contains('ih-strip-bottom'), 'une bande tout en bas de l\'écran, pas une carte au-dessus du pied de page');
      assertIncludes(strip.textContent, '11 structures créées'); assertFalse(strip.textContent.includes('UF STAPs'), 'la liste est résumée');
      assertIncludes(strip.title, 'structure « UF STAPs »'); assertIncludes(strip.title, 'structure « LAMC »'); // détail au survol
      const more = strip.querySelector('[data-ih-prepared-detail]');
      assertTrue(!!more, 'un lien « détail »'); more.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      const open = document.querySelector('.ih-prepared');
      assertTrue(open.classList.contains('is-open')); assertIncludes(open.textContent, 'structure « UF STAPs »'); assertIncludes(open.textContent, 'réduire');
      document.querySelector('[data-ih-prepared-detail]').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      assertFalse(document.querySelector('.ih-prepared').classList.contains('is-open'), 'se réduit de nouveau');
      // Une seule structure ou un autre message : dit tel quel, sans lien « détail ».
      state.prepared = ['structure « STRI »', 'colonne Test']; state.preparedDetail = false; P().render();
      assertIncludes(document.querySelector('.ih-prepared').textContent, 'structure « STRI », colonne Test'); assertEqual(document.querySelector('[data-ih-prepared-detail]'), null);
    });
  });

  describe('Import historique — écriture, journal, annulation', function () {
    const GRIST_INITIAL = () => ({ projets: PROJETS.length, lignes: LIGNES.length });

    // Statut proposé vs liste de choix de Grist (30/11/2026) : l'import fabrique le statut, il doit coller à la colonne Choice (ou y être ajouté).
    // La liste de choix de Grist est simulée au niveau de CoreGrist (columnChoices / ensureChoices) : les métadonnées du mock ne décrivent pas tout le document.
    const STATUS_COL = ['Projets', 'Statut_operationnel_projet'];
    function stubStatusChoices(initial, options = {}) {
      const real = { columnChoices: CoreGrist.columnChoices, ensureChoices: CoreGrist.ensureChoices }, calls = [];
      let list = initial.slice();
      CoreGrist.columnChoices = (table, col) => (table === STATUS_COL[0] && col === STATUS_COL[1] ? list.slice() : real.columnChoices.call(CoreGrist, table, col));
      CoreGrist.ensureChoices = async (table, col, choices) => {
        calls.push({ table, col, choices: choices.slice() });
        if (options.refuse) throw new Error('droits insuffisants');
        list = choices.slice();
        return true;
      };
      return { calls, restore() { CoreGrist.columnChoices = real.columnChoices; CoreGrist.ensureChoices = real.ensureChoices; } };
    }

    it('ligne « À confirmer » (le nom ne départage pas deux projets qui partagent le N° décision) : la case Statut nomme les projets de Grist en cause et dit quoi faire', async function () {
      const epsilon = Object.assign({ id: 1 }, JOURNAL[5], { Projet: 'Quelque chose de différent', N_OPE: 'EPS-1', N_decision: 'DEC-2023-045', Structure: 'LAB1' });
      const projets = [
        { id: 20, Acronyme: 'ZZZ', Projet: 'Autre sujet', Programme: 0, Ligne_OPE: ['L'], numero_descisions_OLD: 'DEC-2023-045' },
        { id: 21, Acronyme: 'EPS', Projet: 'Projet Epsilon', Programme: 0, Ligne_OPE: ['L'], numero_descisions_OLD: 'DEC-2023-045 CTO' }
      ];
      await setup({ journal: [epsilon], projets });
      const td = document.querySelector('tr[data-ih-entry] td.s1.st');
      assertIncludes(td.textContent, 'N° décision cité par 2 projets');
      assertIncludes(td.textContent, '« Autre sujet »'); assertIncludes(td.textContent, '« Projet Epsilon »');
      assertFalse(td.textContent.includes('titre complet le plus proche'), 'aucune piste : le nom ne ressemble à aucun');
      assertIncludes(td.textContent, 'Clique pour choisir');
      assertIncludes(td.title, 'DEC-2023-045', 'l\'info-bulle redit le N° décision en cause');
      assertIncludes(td.title, 'créer un nouveau projet');
    });

    it('un N° décision partagé par deux projets n\'est plus « À confirmer » quand le nom de l\'export désigne l\'un d\'eux : la ligne est rapprochée, « trouvé par N° décision et nom »', async function () {
      const mars = Object.assign({ id: 1 }, JOURNAL[5], { Projet: '24h de l\'innovation mars 2027', N_OPE: 'OPE-2026-0673', N_decision: '20260921_2', Structure: 'LAB1' });
      const projets = [
        { id: 30, Acronyme: '24h inno 2027', Projet: '24h de l\'innovation mars 2027', Programme: 0, Ligne_OPE: ['L'], numero_descisions_OLD: '20260921_2' },
        { id: 31, Acronyme: 'Semaine Inno 2026', Projet: 'Semaine de l\'innovation 2026', Programme: 0, Ligne_OPE: ['L'], numero_descisions_OLD: '20260921_2' }
      ];
      await setup({ journal: [mars], projets });
      const td = document.querySelector('tr[data-ih-entry] td.s1.st');
      assertFalse(td.classList.contains('c-bad'), 'pas de case rouge');
      assertIncludes(td.textContent, 'trouvé par N° décision et titre complet');
      assertEqual(P().state.table.rows[0].target.id, 30);
      assertEqual(P().state.table.todo, 0, 'rien à régler');
    });

    it('le statut d\'un projet qui existe déjà dans Grist est signalé « valeur de Grist, inchangée » : l\'import ne propose un statut que pour un projet créé', async function () {
      const projets = PROJETS.map(p => (p.id === 10 ? Object.assign({}, p, { Statut_operationnel_projet: 'En attente des dispo des fonds' }) : p));
      await setup({ projets });
      const cell = cellEl(KEY.alpha + '|stat');
      assertIncludes(cell.textContent, 'En attente des dispo des fonds');
      assertIncludes(cell.querySelector('small.src').textContent, 'valeur de Grist, inchangée');
      assertIncludes(cell.title, 'jamais changé par l\'import');
      assertTrue(!cellEl(KEY.fictif + '|stat').querySelector('small.src'), 'le statut d\'un projet créé est celui que l\'import propose : pas de mention');
      const t = P().state.table, alpha10 = t.rows.find(r => r.key === KEY.alpha);
      assertEqual(alpha10.cells.stat.state, 'same'); assertEqual(t.plan.phase2.filter(op => op.fields && op.fields.Statut_operationnel_projet !== undefined && op.kind === 'update').length, 0, 'jamais écrit pour un projet existant');
    });

    it('structure inconnue : « + Créer la structure » ouvre la fenêtre de l\'Annuaire préremplie ; fermée sans enregistrer rien ne change ; enregistrée, la case retrouve la structure', async function () {
      await setup();
      const tables = await CoreGrist.loadAllTables();
      Object.entries(tables).forEach(([name, data]) => CoreState.setTable(name, data));
      const id = KEY.delta + '|s|OPE-DEL-1', modal = () => document.getElementById('cp-structure-modal'), q = sel => modal().querySelector(sel);
      const before = (await grist('Structures')).length;
      openCell(id);
      assertIncludes(byId('ih-edit').querySelector('.ih-edit-problem').textContent, 'Structure inconnue dans Grist');
      assertTrue(!!byId('ih-edit').querySelector('[data-ih-edit-create-structure]'), 'le bouton est proposé sur une structure inconnue');
      assertIncludes(byId('ih-edit').querySelector('[data-ih-edit-create-structure]').textContent, 'Structure inconnue');
      byId('ih-edit').querySelector('[data-ih-edit-create-structure]').click();
      await waitFor(() => modal(), 'la fenêtre de création');
      assertEqual(q('#cps-nom').value, 'Structure inconnue', 'plusieurs mots : le libellé de l\'export devient le nom complet');
      q('[data-cp-cancel]').click();
      await waitFor(() => !modal(), 'fenêtre fermée');
      assertEqual((await grist('Structures')).length, before, 'rien n\'est écrit tant que la fenêtre n\'est pas enregistrée');
      assertTrue(!!byId('ih-edit'), 'fenêtre fermée sans enregistrer : le panneau reste ouvert');
      byId('ih-edit').querySelector('[data-ih-edit-create-structure]').click();
      await waitFor(() => modal(), 'la fenêtre de création');
      setValue(q('#cps-acronyme'), 'STRI'); fire(q('#cps-acronyme'), 'input');
      q('#cps-tutelle').value = '1'; fire(q('#cps-tutelle'), 'change');
      q('[data-cp-save]').onclick();
      await waitFor(() => !modal() && !byId('ih-edit'), 'structure enregistrée, panneau refermé');
      assertEqual((await grist('Structures')).length, before + 1);
      const line = P().state.table.rows.find(r => r.key === KEY.delta).lines[0];
      assertTrue(line.cell.state !== 'bad', 'la case retrouve la structure créée : ' + line.cell.state + ' ' + line.cell.err);
      assertEqual(line.cell.v, 'STRI');
      assertIncludes(document.querySelector('.ih-prepared').textContent, 'structure « STRI »');
    });

    it('programme inconnu avec un libellé proche : la suggestion est EN HAUT de la liste, suivie de « Renommer comme UB Invest » ; Valider renomme le programme dans Grist à l\'écriture, journalisé', async function () {
      const twin = (name, ope, id) => Object.assign({ id }, alpha, { Projet: name, N_OPE: ope, Programme: 'CTO Innovations', Structure: 'LAB1' });
      await setup({ journal: [twin('Projet Un', 'N-1', 1), twin('Projet Deux', 'N-2', 2)], projets: [], lignes: [] });
      openCell('projet un|prog');
      const select = inEl('projet un|prog');
      const groups = Array.from(select.querySelectorAll('optgroup')).map(g => [g.label, Array.from(g.querySelectorAll('option')).map(o => o.value)]);
      assertDeepEqual(groups[0], ['Suggestion', ['CTO Innovation', '__rename:2']], 'la suggestion d\'abord, puis le renommage');
      assertDeepEqual(groups[1], ['Tous les autres', ['FARE', '__none']]);
      assertEqual(select.value, '', 'rien n\'est présélectionné');
      assertFalse(select.size > 1, 'liste fermée');
      const quick = Array.from(byId('ih-edit').querySelectorAll('[data-ih-quick]'));
      assertDeepEqual(quick.map(b => b.getAttribute('data-ih-quick')), ['CTO Innovation', '__rename:2'], 'la suggestion et le renommage sont aussi en grands boutons AU-DESSUS de la liste');
      assertTrue(byId('ih-edit').querySelector('.ih-quick').compareDocumentPosition(select) & Node.DOCUMENT_POSITION_FOLLOWING, 'les boutons précèdent la liste');
      quick[1].click();
      assertEqual(select.value, '__rename:2', 'cliquer un raccourci choisit la valeur dans la liste');
      assertEqual(quick[1].getAttribute('aria-pressed'), 'true'); assertEqual(quick[0].getAttribute('aria-pressed'), 'false');
      assertEqual(P().state.hist.past.length, 0, 'rien n\'est appliqué avant Valider');
      assertIncludes(select.querySelector('option[value="__rename:2"]').textContent, 'Renommer « CTO Innovation » en « CTO Innovations »');
      pickIn('projet un|prog', '__rename:2'); okEdit();
      assertEqual(document.querySelectorAll('.ih-t td.c-bad').length, 0, 'les deux projets sont réglés d\'un coup : le programme porte le nom d\'UB Invest');
      assertIncludes(document.querySelector('.ih-actions-bar .ih-note').textContent, 'sera renommé');
      assertEqual((await grist('Programmes')).find(p => p.id === 2).Programme, 'CTO Innovation', 'rien n\'est écrit avant « Écrire »');
      assertEqual(P().state.hist.past.length, 1, 'une étape annulable');
      click('ih-write-open');
      assertIncludes(byId('ih-write-modal').textContent, '1 programme renommé comme UB Invest');
      assertIncludes(byId('ih-write-modal').textContent, '« CTO Innovation » → « CTO Innovations »');
      const ack = byId('ih-ack'); ack.checked = true; fire(ack, 'change');
      click('ih-write');
      await waitFor(() => document.querySelector('.ih-banner'), 'résultat de l\'écriture');
      assertEqual((await grist('Programmes')).find(p => p.id === 2).Programme, 'CTO Innovations', 'le programme de Grist porte le nom d\'UB Invest');
      const update = window.__TEST_CALLS__.find(call => call.type === 'UpdateRecord' && call.table === 'Programmes');
      assertDeepEqual(update.fields, { Programme: 'CTO Innovations' });
      const journal = (await grist('Import_Journal')).find(row => row.Table_modifiee === 'Programmes');
      assertEqual(journal.Operation, 'modif'); assertEqual(JSON.parse(journal.Avant).Programme, 'CTO Innovation', 'l\'ancien nom est gardé pour l\'annulation');
      const created = (await grist('Projets')).filter(p => /^Projet (Un|Deux)$/.test(p.Projet));
      assertEqual(created.length, 2); assertTrue(created.every(p => p.Programme === 2), 'les projets créés pointent ce programme');
    });

    it('exemple d\'Antoine : « Nouveaux espaces d\'apprentissage (ex Salles de créativité) » (export) pour « … (NEA) » (Grist) : suggestion et renommage en haut, liste fermée', async function () {
      const NEA = 'Nouveaux espaces d\'apprentissage (NEA)', EXPORT = 'Nouveaux espaces d\'apprentissage (ex Salles de créativité)';
      const row = Object.assign({ id: 1 }, alpha, { Projet: 'AMI ESTIA - Créativ\'Lab', N_OPE: 'N-1', Programme: EXPORT, Structure: 'LAB1' });
      await setup({ journal: [row], projets: [], lignes: [], programmes: [{ id: 1, Programme: 'FARE' }, { id: 2, Programme: 'Prématuration' }, { id: 3, Programme: NEA }, { id: 4, Programme: 'OpenLab' }] });
      const id = 'ami estia creativ lab|prog';
      assertEqual(P().state.table.rows[0].cells.prog.hint, NEA, 'le libellé de Grist le plus proche est retrouvé malgré la parenthèse');
      openCell(id);
      const panel = byId('ih-edit'), select = inEl(id);
      assertFalse(select.size > 1, 'la liste est fermée : le panneau reste court');
      assertDeepEqual(Array.from(panel.querySelectorAll('[data-ih-quick]')).map(b => b.getAttribute('data-ih-quick')), [NEA, '__rename:3'], 'suggestion puis renommage, en grands boutons');
      assertIncludes(panel.querySelector('.ih-quick').textContent, 'Renommer comme UB Invest');
      assertIncludes(panel.querySelector('.ih-quick').textContent, '« ' + NEA + ' » devient « ' + EXPORT + ' »');
      assertEqual(select.querySelector('optgroup').label, 'Suggestion', 'et le premier groupe de la liste');
      assertEqual(select.querySelector('optgroup option').value, NEA, 'la suggestion est la première valeur de la liste');
      panel.querySelector('[data-ih-quick="__rename:3"]').click(); okEdit();
      assertEqual(document.querySelectorAll('.ih-t td.c-bad').length, 0);
      assertEqual(P().state.table.plan.counts.programmesRenommes, 1);
    });

    it('mode réduit : un bouton de la barre masque l\'en-tête, les puces et les compteurs ; retenu dans ce navigateur, annulable', async function () {
      const KEYC = 'suiviProjetInnovationS:importReduit', view = () => byId('view-import-historique');
      localStorage.removeItem(KEYC);
      try {
        await setup();
        assertFalse(view().classList.contains('is-compact'), 'par défaut : tout est montré');
        assertEqual(byId('ih-compact').getAttribute('aria-pressed'), 'false');
        click('ih-compact');
        assertTrue(view().classList.contains('is-compact'), 'réduit');
        assertEqual(byId('ih-compact').getAttribute('aria-pressed'), 'true');
        assertEqual(localStorage.getItem(KEYC), '1', 'retenu');
        assertTrue(!!document.querySelector('.ih-bar') && !!document.querySelector('.ih-grid'), 'la barre et le tableau restent');
        await setup();
        assertTrue(view().classList.contains('is-compact'), 'retrouvé à la réouverture');
        click('ih-compact');
        assertFalse(view().classList.contains('is-compact'), 'ré-affiché');
        assertEqual(localStorage.getItem(KEYC), '0');
        click('ih-compact');
        document.querySelector('[data-ih-tab="bo"]').click();
        assertFalse(view().classList.contains('is-compact'), 'sur l\'onglet BO (sans le bouton pour en sortir), rien n\'est masqué');
        assertEqual(document.querySelector('[data-ih-tab="ubinvest"]').getAttribute('title').includes('totaux par OPE'), true, 'les précisions des onglets restent en infobulle');
      } finally { localStorage.removeItem(KEYC); P().resetState(); }
    });

    it('la recherche trouve aussi un projet par son nom dans Grist (celui du projet rapproché), pas seulement par celui de l\'export', async function () {
      await setup();
      const search = byId('ih-search'); search.value = 'Projet Delta'; fire(search, 'input');
      assertEqual(document.querySelectorAll('tr[data-ih-entry]').length, 1, 'DELTA : « Un tout autre libellé » dans l\'export, « Projet Delta » dans Grist');
    });

    it('le statut du projet créé manque à la liste de choix de Grist : il n\'est pas rouge, la confirmation le dit, et l\'écriture l\'ajoute à la liste (couleurs conservées)', async function () {
      const stub = stubStatusChoices(['en cours', 'En retard']);
      try {
        await setup();
        assertTrue(!cellEl(KEY.fictif + '|stat').classList.contains('c-bad'), 'pas de « Absent de la liste de choix »');
        assertIncludes(cellEl(KEY.fictif + '|stat').title, 'l\'écriture l\'y ajoutera');
        fixAll();
        click('ih-write-open');
        assertIncludes(byId('ih-write-modal').textContent, 'ajouté à la liste de choix du statut du projet');
        assertIncludes(byId('ih-write-modal').textContent, L().STATUS_CLOSED);
        assertEqual(stub.calls.length, 0, 'rien n\'est touché avant le clic d\'écriture');
        const ack = byId('ih-ack'); ack.checked = true; fire(ack, 'change');
        click('ih-write');
        await waitFor(() => document.querySelector('.ih-banner'), 'résultat de l\'écriture');
        assertEqual(stub.calls.length, 1, 'la liste est mise à jour une seule fois');
        assertDeepEqual(stub.calls[0], { table: 'Projets', col: 'Statut_operationnel_projet', choices: ['en cours', 'En retard', L().STATUS_CLOSED] }, 'la valeur est ajoutée à la fin, les autres options restent');
        const created = (await grist('Projets')).find(p => p.Projet === FICTIF);
        assertEqual(created.Statut_operationnel_projet, L().STATUS_CLOSED);
        assertIncludes(document.querySelector('.ih-banner').textContent, 'Statut ajouté à la liste de choix');
        assertDeepEqual(CoreGrist.columnChoices('Projets', 'Statut_operationnel_projet'), ['en cours', 'En retard', L().STATUS_CLOSED]);
      } finally { stub.restore(); }
    });

    it('la liste de Grist a déjà l\'option sous une autre orthographe : c\'est CELLE-LÀ qui est écrite, la liste n\'est pas modifiée', async function () {
      const stub = stubStatusChoices(['en cours', 'Supposé clôturé, sans information']);
      try {
        await setup();
        assertEqual(rowEl(KEY.fictif).querySelector(`[data-ih-cell="${KEY.fictif}|stat"] .v`).textContent, 'Supposé clôturé, sans information');
        await fixAndWrite();
        assertEqual(stub.calls.length, 0, 'aucune option à ajouter');
        const created = (await grist('Projets')).find(p => p.Projet === FICTIF);
        assertEqual(created.Statut_operationnel_projet, 'Supposé clôturé, sans information');
      } finally { stub.restore(); }
    });

    it('Grist refuse d\'ajouter l\'option : le projet est écrit quand même et le bandeau dit d\'ajouter le statut à la main', async function () {
      const stub = stubStatusChoices(['en cours', 'En retard'], { refuse: true });
      try {
        await setup();
        await fixAndWrite();
        const banner = document.querySelector('.ih-banner').textContent;
        assertIncludes(banner, 'n\'a pas pu ajouter');
        assertIncludes(banner, L().STATUS_CLOSED);
        const created = (await grist('Projets')).find(p => p.Projet === FICTIF);
        assertEqual(created.Statut_operationnel_projet, L().STATUS_CLOSED, 'la valeur est écrite quand même');
      } finally { stub.restore(); }
    });

    it('écrit seulement Projets, Lignes_OPE et le journal ; Ligne_OPE au format liste Grist ; les montants seulement dans les colonnes simples de l\'outil', async function () {
      await setup();
      await fixAndWrite();
      assertIncludes(document.querySelector('.ih-banner').textContent, 'Écrit');
      assertIncludes(document.querySelector('.ih-banner').textContent, '1 projet créé');
      const calls = writeCalls();
      assertEqual(calls.length, 8);
      assertTrue(calls.every(call => ['Projets', 'Lignes_OPE'].includes(call.table)), 'seulement les deux tables prévues');
      const projets = await grist('Projets'), lignes = await grist('Lignes_OPE');
      assertEqual(projets.length, GRIST_INITIAL().projets + 1);
      assertEqual(lignes.length, GRIST_INITIAL().lignes + 4);
      const created = projets.find(p => p.Projet === FICTIF);
      const ids = created.Ligne_OPE.slice(1).concat(created.Ligne_OPE_2.slice(1));
      assertEqual(created.Ligne_OPE[0], 'L');
      assertDeepEqual(ids.map(id => lignes.find(l => l.id === id).N_OPE).sort(), ['FICTIF-0001', 'FICTIF-0002']);
      assertEqual(created.Statut_operationnel_projet, L().STATUS_CLOSED);
      assertEqual(created.remplissage_automatique_Notifications, 0);
      assertEqual(projets.find(p => p.id === 14).Ligne_OPE.length, 2, 'DELTA : une ligne OPE de plus');
      assertEqual(projets.find(p => p.id === 10).Date_debut_Projet, null, '07/12/2026 : Date_debut_Projet n\'est jamais écrite, quel que soit l\'export');
      assertEqual(lignes.find(l => l.N_OPE === 'FICTIF-0001').Date_ouverture_OPE, UTC(2023, 1, 1), '07/12/2026 : la date d\'ouverture de l\'OPE (UB Invest) est écrite sur la ligne OPE, colonne créée par l\'outil');
      assertEqual(lignes.find(l => l.N_OPE === 'FICTIF-0002').Date_ouverture_OPE, UTC(2022, 1, 1));
      assertEqual(lignes.find(l => l.id === 1).installe_chez, 1, 'structure complétée sur la ligne OPE existante');
      assertEqual(lignes.find(l => l.id === 1).totalCPConsomme, 1200, 'totalCPConsomme reçoit le Consommé CP de l\'export (ici déjà identique : inchangé)');
      const keys = new Set(calls.flatMap(c => Object.keys(c.fields || {})));
      assertFalse(Array.from(keys).some(k => /^Total_|Statut_Macro|^c20\d\d_/.test(k)), 'jamais une colonne de total de Projets ni de budget');
      assertTrue(Array.from(keys).filter(k => /Attribue|Consomme|Disponible|Montant/.test(k)).every(k => L().AMOUNT_COLUMNS.some(col => col.id === k)), 'les montants vont seulement dans les colonnes simples créées par l\'outil');
    });

    it('les corrections faites dans le tableau sont ce qui est écrit : programme choisi, valeur de l\'export prise à la place de celle de Grist', async function () {
      await setup({ projets: [Object.assign({}, PROJETS[0], { Programme: 2 }), ...PROJETS.slice(1)] });
      fixCell(KEY.gamma + '|status', 'p:12');
      fixCell(KEY.fictif + '|prog', 'CTO Innovation');
      fixCell(KEY.delta + '|s|OPE-DEL-1', 'DIESE');
      fixCell(KEY.alpha + '|prog', 'FARE');
      fixCell(KEY.alpha + '|name', 'Projet Alpha'); fixCell(KEY.gamma + '|name', 'Projet Gamma'); fixCell(KEY.delta + '|name', 'Projet Delta'); // 01/12/2026 : un écart de nom (orange) est à trancher avant d'écrire
      await ackWrite();
      const projets = await grist('Projets'), lignes = await grist('Lignes_OPE'), journal = await grist('Import_Journal');
      assertEqual(projets.find(p => p.Projet === FICTIF).Programme, 2, 'programme choisi à l\'écran');
      assertEqual(lignes.find(l => l.N_OPE === 'OPE-DEL-1').installe_chez, 3, 'structure choisie à l\'écran');
      assertEqual(projets.find(p => p.id === 10).Programme, 1, 'la valeur de l\'export remplace celle de Grist, parce que l\'utilisateur l\'a demandé');
      const alphaJournal = journal.find(r => r.Table_modifiee === 'Projets' && r.Ligne === 10);
      assertEqual(JSON.parse(alphaJournal.Avant).Programme, 2, 'l\'ancienne valeur est au journal : le lot reste annulable');
    });

    it('à l\'ouverture, les lignes sans lot reçoivent un lot « Reprise unique » (une fois), sans rien écrire d\'autre', async function () {
      await setup();
      const lots = await grist('Import_Lots'), rows = await grist('Import_Financements');
      assertEqual(lots.length, 1);
      assertDeepEqual({ Type: lots[0].Type, Source: lots[0].Source, Statut: lots[0].Statut, Lignes: lots[0].Lignes }, { Type: 'Reprise unique', Source: 'Fichier', Statut: 'A valider', Lignes: 6 });
      assertTrue(rows.every(r => r.Lot === lots[0].Lot), 'toutes les lignes portent le lot');
      const mark = window.__TEST_CALLS__.length;
      await P().open();
      assertFalse(window.__TEST_CALLS__.slice(mark).some(call => call.table === 'Import_Lots' || (call.table === 'Import_Financements' && call.type === 'UpdateRecord')), 'rouvrir ne recrée rien');
      assertEqual((await grist('Import_Lots')).length, 1);
    });

    it('l\'écriture valide le lot : statut, photo du contrôle, lien vers le lot du journal ; l\'annulation le passe en Annule', async function () {
      await setup();
      assertEqual((await grist('Import_Lots'))[0].Statut, 'A valider');
      await fixAndWrite();
      const journalLot = (await grist('Import_Journal'))[0].Lot;
      let lot = (await grist('Import_Lots'))[0];
      assertEqual(lot.Statut, 'Valide'); assertEqual(lot.Lot_journal, journalLot);
      assertDeepEqual({ Ajoutees: lot.Ajoutees, Modifiees: lot.Modifiees, Inchangees: lot.Inchangees, Anomalies: lot.Anomalies, Absentes: lot.Absentes, Compare_a: lot.Compare_a }, { Ajoutees: 1, Modifiees: 3, Inchangees: 0, Anomalies: 0, Absentes: 0, Compare_a: '' });
      assertTrue(lot.Valide_le > 0, 'date de validation');
      document.querySelector('[data-ih-undo]').click();
      await waitFor(() => document.querySelector('[data-ih-undo-confirm]'), 'aperçu de l\'annulation');
      assertDistinctButtons(document.querySelector('[data-ih-undo-confirm]'), document.querySelector('[data-ih-undo-cancel]'), 'annuler un lot');
      document.querySelector('[data-ih-undo-confirm]').click();
      await waitFor(() => /Lot annulé/.test(byId('ih-root').textContent), 'annulation faite');
      lot = (await grist('Import_Lots'))[0];
      assertEqual(lot.Statut, 'Annule'); assertEqual(lot.Note, 'Écritures annulées');
    });

    it('une écriture interrompue ne valide pas le lot', async function () {
      await setup();
      const original = window.grist.docApi.applyUserActions;
      window.grist.docApi.applyUserActions = async function (actions) {
        if (actions.some(action => action[1] === 'Projets')) throw new Error('Grist refuse (test)');
        return original.call(this, actions);
      };
      try { await fixAndWrite(); } finally { window.grist.docApi.applyUserActions = original; }
      assertEqual((await grist('Import_Lots'))[0].Statut, 'A valider');
    });

    it('si le lot ne peut pas être marqué Valide, l\'écriture reste faite et la raison est donnée', async function () {
      await setup();
      const original = window.grist.docApi.applyUserActions;
      window.grist.docApi.applyUserActions = async function (actions) {
        if (actions.some(action => action[1] === 'Import_Lots')) throw new Error('Import_Lots verrouillée (test)');
        return original.call(this, actions);
      };
      try { await fixAndWrite(); } finally { window.grist.docApi.applyUserActions = original; }
      assertIncludes(document.querySelector('.ih-banner').textContent, 'Écrit');
      assertIncludes(document.querySelector('.ih-banner').textContent, 'Import_Lots verrouillée (test)');
      assertEqual((await grist('Projets')).length, GRIST_INITIAL().projets + 1, 'les projets sont bien écrits');
    });

    it('le journal garde chaque écriture (avant / après) sous un même lot', async function () {
      await setup();
      await fixAndWrite();
      const journal = await grist('Import_Journal');
      assertEqual(journal.length, 8);
      assertEqual(new Set(journal.map(r => r.Lot)).size, 1);
      assertTrue(journal.every(r => r.Annule === false));
      const delta = journal.find(r => r.Table_modifiee === 'Projets' && r.Operation === 'modif' && r.Ligne === 14);
      assertDeepEqual(JSON.parse(delta.Avant).Ligne_OPE, ['L']);
      assertEqual(JSON.parse(delta.Apres).Ligne_OPE.length, 2);
      assertIncludes(byId('ih-root').querySelector('[data-ih-box="lots"]').textContent, 'Annuler ce lot');
    });

    it('relançable : une fois écrit, le tableau ne prévoit plus rien (aucun doublon), les corrections restent', async function () {
      await setup();
      await fixAndWrite();
      assertEqual(P().state.table.plan.actionCount, 0);
      assertEqual(P().state.table.plan.counts.projetsCrees, 0);
      assertEqual(P().state.table.plan.counts.dejaAJour, 4);
      assertEqual(P().state.table.left, 0, 'les corrections de l\'utilisateur sont gardées : pas de nouvelle anomalie');
      document.querySelector('[data-ih-filter="same"]').click();
      assertEqual(rowState(FICTIF), 'same', 'le projet créé est maintenant retrouvé par son N° OPE');
      assertIncludes(document.querySelector('.ih-actions-bar').textContent, 'Rien à écrire');
    });

    it('après un import validé, un nouvel envoi du script ne repropose pas les projets sans différence : « À voir » est vide, « Inchangés » les garde un clic plus loin, la recherche les retrouve', async function () {
      await setup();
      await fixAndWrite();
      const chip = id => document.querySelector(`[data-ih-filter="${id}"]`);
      assertEqual(P().state.table.okSame, 4); assertEqual(P().state.table.projects, 4);
      assertIncludes(chip('all').textContent, 'À voir'); assertIncludes(chip('all').textContent, '0', 'plus rien à voir');
      assertIncludes(chip('all').getAttribute('title'), 'sauf les 4 déjà à jour');
      assertIncludes(chip('same').textContent, '4');
      assertEqual(document.querySelectorAll('tr[data-ih-entry]').length, 0, 'aucun projet proposé d\'office');
      assertIncludes(document.querySelector('.ih-grid').textContent, 'Tout est à jour');
      document.querySelector('.ih-grid [data-ih-filter="same"]').click();
      assertEqual(document.querySelectorAll('tr[data-ih-entry]').length, 4, '« Voir les inchangés » les montre');
      document.querySelector('[data-ih-filter="same"]').click();   // le même clic revient à la puce de départ
      assertEqual(document.querySelectorAll('tr[data-ih-entry]').length, 0);
      const search = byId('ih-search'); search.value = 'Projet Alpha'; fire(search, 'input');
      assertTrue(document.querySelectorAll('tr[data-ih-entry]').length >= 1, 'la recherche trouve un projet inchangé même sans filtre');
    });

    it('sans projet inchangé (première reprise), la première puce reste « Tous » avec tous les projets', async function () {
      await setup();
      assertEqual(P().state.table.okSame, 0);
      assertIncludes(document.querySelector('[data-ih-filter="all"]').textContent, 'Tous');
      assertEqual(document.querySelectorAll('tr[data-ih-entry]').length, P().state.table.rows.length);
    });

    it('annuler un lot : remet les champs d\'avant, supprime ce qui a été créé, marque le journal', async function () {
      await setup();
      await fixAndWrite();
      document.querySelector('[data-ih-undo]').click();
      await waitFor(() => document.querySelector('[data-ih-undo-confirm]'), 'aperçu de l\'annulation');
      assertIncludes(document.querySelector('.ih-undo').textContent, '8 actions seront défaites');
      document.querySelector('[data-ih-undo-confirm]').click();
      await waitFor(() => /Lot annulé/.test(byId('ih-root').textContent), 'annulation faite');
      const projets = await grist('Projets'), lignes = await grist('Lignes_OPE'), journal = await grist('Import_Journal');
      assertEqual(projets.length, GRIST_INITIAL().projets);
      assertEqual(lignes.length, GRIST_INITIAL().lignes);
      assertDeepEqual(projets.find(p => p.id === 14).Ligne_OPE, ['L']);
      assertEqual(lignes.find(l => l.id === 1).installe_chez, 0);
      assertEqual(projets.find(p => p.id === 10).Date_debut_Projet, null);
      assertTrue(journal.every(r => r.Annule === true));
    });

    it('annuler ne touche pas ce qui a été modifié depuis : le projet créé puis édité à la main reste, la raison est donnée', async function () {
      await setup();
      await fixAndWrite();
      const created = (await grist('Projets')).find(p => p.Projet === FICTIF);
      await CoreGrist.gristInstance.docApi.applyUserActions([['UpdateRecord', 'Projets', created.id, { Statut_operationnel_projet: 'en cours', Acronyme: 'FIC-MODIFIE' }]]);
      document.querySelector('[data-ih-undo]').click();
      await waitFor(() => document.querySelector('[data-ih-undo-confirm]'), 'aperçu');
      assertIncludes(document.querySelector('.ih-undo').textContent, 'modifiée depuis l\'import');
      document.querySelector('[data-ih-undo-confirm]').click();
      await waitFor(() => /Lot annulé/.test(byId('ih-root').textContent), 'annulation faite');
      const projets = await grist('Projets'), lignes = await grist('Lignes_OPE');
      assertTrue(projets.some(p => p.id === created.id && p.Acronyme === 'FIC-MODIFIE'), 'projet édité conservé');
      assertTrue(lignes.some(l => l.N_OPE === 'FICTIF-0001'), 'ses lignes OPE restent aussi : il les utilise encore');
      assertEqual(projets.length, GRIST_INITIAL().projets + 1);
    });

    it('annuler un lot dont les lignes ont été supprimées à la main : la fenêtre dit pourquoi il n\'y a rien à défaire et propose de clore le lot', async function () {
      // Antoine : projet de test créé par l'import puis supprimé à la main ; « Annuler ce lot » restait grisé sans un mot.
      await setup({ journal: [fictif1, fictif2].map((row, i) => Object.assign({ id: i + 1 }, row)) });
      fixCell(KEY.fictif + '|prog', '__none');
      await ackWrite();
      const journal = await grist('Import_Journal');
      assertTrue(journal.length >= 3 && journal.every(r => r.Operation === 'ajout'), 'un projet et ses lignes OPE, que des ajouts');
      await CoreGrist.gristInstance.docApi.applyUserActions(journal.map(r => ['RemoveRecord', r.Table_modifiee, Number(r.Ligne)]));
      document.querySelector(`[data-ih-undo="${journal[0].Lot}"]`).click();
      await waitFor(() => document.querySelector('.ih-undo'), 'fenêtre d\'annulation');
      const box = document.querySelector('.ih-undo');
      assertEqual(L().undoMode(P().state.undo.plan, P().state.undo.kind).mode, 'close');
      assertIncludes(box.textContent, 'Il n\'y a plus rien à défaire');
      assertIncludes(box.textContent, 'n\'existent plus dans Grist'); assertIncludes(box.textContent, 'supprimées à la main');
      assertIncludes(box.textContent, 'rien ne change dans Projets ni Lignes_OPE');
      const confirm = box.querySelector('[data-ih-undo-confirm]');
      assertTrue(!!confirm && !confirm.disabled, 'plus de bouton grisé');
      assertIncludes(confirm.textContent, 'Clore le lot');
      const before = window.__TEST_CALLS__.length;
      confirm.click();
      await waitFor(() => /Lot clos/.test(byId('ih-root').textContent), 'lot clos');
      assertTrue((await grist('Import_Journal')).every(r => r.Annule === true), 'toutes les lignes du journal sont marquées annulées');
      assertFalse(window.__TEST_CALLS__.slice(before).some(call => ['Projets', 'Lignes_OPE'].includes(call.table) && ['AddRecord', 'UpdateRecord', 'RemoveRecord'].includes(call.type)), 'rien n\'est touché dans Projets ni Lignes_OPE');
      assertTrue(!!byId('ih-root').querySelector('[data-ih-box="lots"] .ih-tag.is-ok'), 'le lot est désormais « annulé »');
      assertTrue(!document.querySelector(`[data-ih-undo="${journal[0].Lot}"]`), 'plus de bouton « Annuler ce lot »');
    });

    it('annuler un lot dont les lignes ont changé depuis : la fenêtre explique chaque raison et la suite, sans bouton grisé', async function () {
      await setup();
      await fixAndWrite();
      const created = (await grist('Projets')).find(p => p.Projet === FICTIF);
      const journal = await grist('Import_Journal');
      // Le lot ne garde que l'ajout du projet créé, édité à la main depuis : rien ne peut être défait.
      const keep = journal.find(r => r.Operation === 'ajout' && r.Table_modifiee === 'Projets' && Number(r.Ligne) === created.id);
      window.__mockSetTable('Import_Journal', columnar(journal.filter(r => r.id === keep.id), Object.keys(journal[0]).filter(k => k !== 'id')));
      await CoreGrist.gristInstance.docApi.applyUserActions([['UpdateRecord', 'Projets', created.id, { Acronyme: 'MODIF-MAIN' }]]);
      P().state.undo = null; await P().load();
      document.querySelector(`[data-ih-undo="${keep.Lot}"]`).click();
      await waitFor(() => document.querySelector('.ih-undo'), 'fenêtre d\'annulation');
      const box = document.querySelector('.ih-undo');
      assertIncludes(box.textContent, 'Rien ne peut être défait automatiquement');
      assertIncludes(box.textContent, 'modifiée depuis l\'import');
      assertIncludes(box.textContent, 'défais ces changements dans Grist');
      assertTrue(!box.querySelector('[data-ih-undo-confirm]'), 'aucun bouton de confirmation (il n\'y a rien à confirmer) ni bouton grisé');
      assertIncludes(box.querySelector('[data-ih-undo-cancel]').textContent, 'Fermer');
      box.querySelector('[data-ih-undo-cancel]').click();
      assertTrue(!document.querySelector('.ih-undo'));
    });

    it('chaque lot et chaque chargement affichent leur date et leur heure (Paris), l\'identifiant restant en petit', async function () {
      await setup();
      await fixAndWrite();
      const lotBox = byId('ih-root').querySelector('[data-ih-box="lots"]');
      const item = lotBox.querySelector('li');
      const when = item.querySelector('.ih-lot-when');
      assertTrue(!!when && /^\d{2}\/\d{2}\/\d{4}( à)? \d{2}:\d{2}$/.test(when.textContent.trim()), 'date et heure lisibles : ' + (when && when.textContent));
      assertTrue(/^LOT-\d{8}T\d{6}$/.test(item.querySelector('.ih-lot-id').textContent), 'l\'identifiant est gardé, en petit');
      assertTrue(item.textContent.indexOf(when.textContent) < item.textContent.indexOf(item.querySelector('.ih-lot-id').textContent), 'la date vient avant l\'identifiant');
    });

    it('undoMode : défaire, clore (lignes disparues ou fichier déjà retiré), bloqué (lignes modifiées) ou vide', function () {
      const row = id => ({ id, Operation: 'ajout' });
      assertEqual(L().undoMode({ actions: [['RemoveRecord', 'Projets', 1]], skipped: [], done: [1] }, 'ecriture').mode, 'undo');
      const gone = L().undoMode({ actions: [], skipped: [{ row: row(7), why: 'ligne disparue' }, { row: row(8), why: 'ligne disparue' }], done: [] }, 'ecriture');
      assertEqual(gone.mode, 'close'); assertDeepEqual(gone.ids, [7, 8]);
      assertEqual(L().undoMode({ actions: [], skipped: [{ row: row(7), why: 'ligne disparue' }, { row: row(8), why: 'modifiée depuis l\'import' }], done: [] }, 'ecriture').mode, 'blocked', 'une seule ligne modifiée suffit à bloquer la clôture');
      assertEqual(L().undoMode({ actions: [], skipped: [{ row: row(7), why: 'encore utilisée par un projet' }], done: [] }, 'ecriture').mode, 'blocked');
      assertEqual(L().undoMode({ actions: [], skipped: [], done: [] }, 'ecriture').mode, 'empty');
      const unload = L().undoMode({ actions: [], skipped: [], done: [5] }, 'chargement');
      assertEqual(unload.mode, 'close'); assertDeepEqual(unload.ids, [5]);
      assertEqual(L().undoMode({ actions: [], skipped: [], done: [] }, 'chargement').mode, 'empty');
    });

    it('si Grist refuse la création des projets, les lignes OPE déjà écrites restent annulables et l\'erreur est dite', async function () {
      await setup();
      const original = window.grist.docApi.applyUserActions;
      window.grist.docApi.applyUserActions = async function (actions) {
        if (actions.some(action => action[1] === 'Projets' && /Record$/.test(action[0]))) throw new Error('Grist refuse (test)'); // la création des colonnes OPE 2 passe
        return original.call(this, actions);
      };
      try { await fixAndWrite(); } finally { window.grist.docApi.applyUserActions = original; }
      assertIncludes(document.querySelector('.ih-banner').textContent, 'Écriture interrompue');
      assertIncludes(document.querySelector('.ih-banner').textContent, 'Grist refuse (test)');
      assertIncludes(document.querySelector('.ih-banner').textContent, '5 écritures sont passées');
      assertTrue(!!document.querySelector('.ih-banner [data-ih-retry-write]'), 'zéro impasse : « Réessayer l\'écriture » est dans le message d\'erreur');
      fireMouse(document.querySelector('.ih-banner [data-ih-retry-write]'), 'click');
      assertFalse(byId('ih-write-modal').hidden, 'le bouton rouvre la fenêtre « Écrire dans Grist » : on peut réécrire');
      assertFalse(!!document.querySelector('.ih-bilan'), 'le bilan se referme pour laisser la fenêtre');
      const journal = await grist('Import_Journal');
      assertEqual(journal.length, 5, 'journal des écritures passées');
      assertEqual((await grist('Projets')).length, GRIST_INITIAL().projets);
      assertTrue(!!document.querySelector('[data-ih-undo]'), 'le lot est annulable');
    });

    // Règle d'Antoine (08/12) « zéro impasse » : un message d'erreur de l'import propose l'action qui règle le problème, DANS le message.
    it('zéro impasse : chaque message d\'erreur de l\'import (erreur générale, écriture du détail interrompue, brouillon non enregistré, page en erreur de lecture) porte un bouton qui règle le problème', async function () {
      await setup();
      const alerts = () => Array.from(document.querySelectorAll('#ih-root [role="alert"]'));
      const DISMISS = /^(compris|fermer|ok|garder|annuler|non|×|✕|x)$/i;
      const actionsIn = el => Array.from(el.querySelectorAll('button, a[href]')).filter(b => !DISMISS.test(b.textContent.trim()));
      const state = P().state;
      const saved = { result: state.result, error: state.draft.error, phase: state.phase, tab: state.tab };
      try {
        state.result = { kind: 'error', message: 'Renommage impossible : refus de Grist' }; P().render();
        assertEqual(alerts().length, 1);
        assertTrue(!!alerts()[0].querySelector('[data-ih-refresh]'), 'erreur générale : « Relire Grist »');
        state.result = { kind: 'detail', tab: state.tab, value: { error: 'refus (test)', lot: 'LOT-1', ajouts: { [L().DETAIL_TABLE]: [] }, modifs: { [L().DETAIL_TABLE]: [] } }, plan: {}, name: 'f.xlsx' };
        state.tab = 'ubinvest'; state.result.tab = 'ubinvest'; P().render();
        assertTrue(alerts().some(el => el.querySelector('[data-ih-fd-retry]')), 'écriture du détail interrompue : « Recharger le fichier »');
        state.result = null; state.draft.error = 'refus (test)'; P().render();
        const warn = alerts().find(el => /non enregistré/.test(el.textContent));
        assertTrue(!!warn && !!warn.querySelector('#ih-draft-retry'), 'brouillon non enregistré : « Réessayer »');
        state.draft.error = ''; state.phase = 'error'; state.error = 'Grist ne répond pas (test)'; P().render();
        assertTrue(!!alerts()[0].querySelector('#ih-reload'), 'page en erreur de lecture : « Réessayer »');
        state.phase = 'error';
        alerts().forEach(el => assertTrue(actionsIn(el).length > 0, 'message sans bouton : ' + el.textContent.slice(0, 60)));
      } finally {
        state.result = saved.result; state.draft.error = saved.error; state.phase = saved.phase; state.tab = saved.tab; P().render();
      }
    });

    it('relit Grist avant d\'écrire : un tableau qui date de plus de 10 minutes est relu ; si ce qui sera écrit a changé, rien n\'est écrit et l\'écriture demande une nouvelle relecture', async function () {
      await setup();
      fixAll();
      P().state.readAt = Date.now() - 11 * 60 * 1000;
      // Ce que « Écrire » écrirait n'est plus ce que la personne a relu (Grist a changé entre-temps) : on simule en ajoutant au plan relu une écriture que la relecture ne retrouvera pas.
      P().state.table.plan.phase1.push({ table: 'Projets', kind: 'update', id: 999, fields: { Projet: 'x' }, before: { Projet: 'y' }, label: 'écriture disparue', entry: null });
      byId('ih-ack').checked = true; fire(byId('ih-ack'), 'change');
      click('ih-write');
      await waitFor(() => document.querySelector('.ih-banner.is-error'), 'refus');
      assertIncludes(document.querySelector('.ih-banner').textContent, 'plus de 10 minutes');
      assertIncludes(document.querySelector('.ih-banner').textContent, 'a changé');
      assertEqual(writeCalls().length, 0);
      assertFalse(byId('ih-ack').checked, 'à relire de nouveau');
      assertEqual(P().state.table.left, 0, 'les corrections de l\'utilisateur survivent à la relecture');
    });

    it('un tableau qui date de plus de 10 minutes, relu à l\'identique : « Écrire » écrit sans refuser (la relecture de la personne vaut toujours)', async function () {
      await setup();
      fixAll();
      P().state.readAt = Date.now() - 11 * 60 * 1000;
      byId('ih-ack').checked = true; fire(byId('ih-ack'), 'change');
      click('ih-write');
      await waitFor(() => document.querySelector('.ih-bilan, #ih-bilan-pop, .ih-banner.is-ok'), 'écriture');
      assertFalse(!!document.querySelector('.ih-banner.is-error'), 'pas de refus');
      assertTrue(writeCalls().length > 0, 'les données sont écrites');
      assertTrue(Date.now() - P().state.readAt < 60 * 1000, 'le tableau a été relu');
    });
  });

  describe('Import historique — choisir le fichier Excel dans la page', function () {
    const xlsxFile = (key, name) => new File([Uint8Array.from(atob(window.__XLSX_FIXTURES__[key]), ch => ch.charCodeAt(0))], name, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const pick = file => { const input = byId('ih-file'); const dt = new DataTransfer(); dt.items.add(file); input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true })); };
    const emptySetup = () => setup({ journal: [] });

    it('lit le classeur dans le navigateur et montre ce qu\'il contient avant de rien écrire', async function () {
      await emptySetup();
      const mark = window.__TEST_CALLS__.length;
      pick(xlsxFile('bon', 'financements_test.xlsx'));
      await waitFor(() => byId('ih-upload-confirm'), 'aperçu du fichier');
      const preview = document.querySelector('.ih-upload').textContent;
      assertIncludes(preview, 'financements_test.xlsx'); assertIncludes(preview, 'feuille Reporting');
      assertIncludes(preview, '2 lignes'); assertIncludes(preview, '1 projet'); assertIncludes(preview, '2 N° OPE');
      assertIncludes(preview, '1 ligne sans N° OPE ignorée'); assertIncludes(preview, 'colonnes non utilisées : Commentaire');
      assertFalse(window.__TEST_CALLS__.slice(mark).some(call => call.type === 'AddRecord'), 'rien n\'est écrit à la lecture');
    });

    it('« Charger » ajoute les lignes à Import_Financements (types Grist, clé de ligne, même instant) et tient un lot annulable', async function () {
      await emptySetup();
      pick(xlsxFile('bon', 'financements_test.xlsx'));
      await waitFor(() => byId('ih-upload-confirm'), 'aperçu du fichier');
      click('ih-upload-confirm');
      await waitFor(() => /Fichier chargé/.test(byId('ih-root').textContent), 'résultat du chargement');
      const rows = await grist('Import_Financements');
      assertEqual(rows.length, 2);
      const first = rows.find(r => r.N_OPE === 'FICTIF-0001'), second = rows.find(r => r.N_OPE === 'FICTIF-0002');
      assertEqual(first.Projet, FICTIF); assertEqual(first.Date_debut, UTC(2023, 1, 1)); assertEqual(first.Date_fin, UTC(2025, 12, 31)); assertEqual(first.Part_du_projet, 0.6);
      assertEqual(first.Consomme_AE, 37500); assertEqual(first.N_decision, 'DEC-FICTIVE-001'); assertEqual(first.Etablissement, 'Établissement fictif');
      assertEqual(first.Cle_ligne, 'FICTIF-0001|InnovationS|' + LIGNE_BUDGET); assertEqual(second.Financeur, 'IDEX');
      assertTrue(first.Exporte_le > 0 && first.Exporte_le === second.Exporte_le, 'toutes les lignes du fichier portent le même instant');
      const journal = await grist('Import_Journal');
      const load = journal.find(r => r.Operation === 'chargement');
      assertTrue(!!load && /^CHARGEMENT-/.test(load.Lot), 'le chargement est journalisé');
      assertEqual(JSON.parse(load.Apres).fichier, 'financements_test.xlsx'); assertEqual(JSON.parse(load.Apres).exporte_le, first.Exporte_le);
      assertTrue(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(first.Lot) && first.Lot === second.Lot, 'toutes les lignes du fichier portent le même Lot (date UTC)');
      const lots = await grist('Import_Lots');
      assertEqual(lots.length, 1);
      assertDeepEqual({ Lot: lots[0].Lot, Type: lots[0].Type, Source: lots[0].Source, Fichier: lots[0].Fichier, Lignes: lots[0].Lignes, Statut: lots[0].Statut }, { Lot: first.Lot, Type: 'Reprise unique', Source: 'Fichier', Fichier: 'financements_test.xlsx', Lignes: 2, Statut: 'A valider' });
      assertEqual(lots[0].Recu_le, first.Exporte_le);
      assertEqual(JSON.parse(load.Apres).lot, first.Lot, 'le journal du chargement retrouve son lot');
      assertIncludes(document.querySelector('.ih-banner').textContent, 'lot ' + first.Lot);
      // La page enchaîne sur le rapprochement du journal chargé.
      await waitFor(() => document.querySelectorAll('.ih-tr').length === 1, 'le projet du fichier est rapproché');
      assertEqual(rowState(FICTIF), 'add');
      assertTrue(!!byId('ih-pick'), '« Charger un autre fichier » reste proposé');
    });

    it('annuler le chargement retire ses lignes et ramène la page à l\'invitation de départ', async function () {
      await emptySetup();
      pick(xlsxFile('bon', 'financements_test.xlsx'));
      await waitFor(() => byId('ih-upload-confirm'), 'aperçu');
      click('ih-upload-confirm');
      await waitFor(() => document.querySelectorAll('.ih-tr').length === 1, 'journal chargé');
      const lot = (await grist('Import_Journal')).find(r => r.Operation === 'chargement').Lot;
      document.querySelector('[data-ih-box="lots"] summary').click();
      document.querySelector(`[data-ih-undo="${lot}"]`).dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await waitFor(() => document.querySelector(`[data-ih-undo-confirm="${lot}"]`), 'demande de confirmation');
      assertIncludes(document.querySelector('.ih-undo').textContent, '2 lignes seront retirées');
      document.querySelector(`[data-ih-undo-confirm="${lot}"]`).dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await waitFor(() => byId('ih-pick') && !document.querySelector('.ih-tr'), 'page revenue à l\'invitation');
      assertEqual((await grist('Import_Financements')).length, 0);
      assertTrue((await grist('Import_Journal')).find(r => r.Operation === 'chargement').Annule === true, 'le journal marque le chargement annulé');
      const lots = await grist('Import_Lots');
      assertEqual(lots.length, 1); assertEqual(lots[0].Statut, 'Annule'); assertEqual(lots[0].Note, 'Chargement annulé');
    });

    it('annuler un chargement dont les lignes ont déjà été retirées : la fenêtre dit qu\'il n\'y a plus rien à retirer et permet de le clore', async function () {
      await emptySetup();
      pick(xlsxFile('bon', 'financements_test.xlsx'));
      await waitFor(() => byId('ih-upload-confirm'), 'aperçu');
      click('ih-upload-confirm');
      await waitFor(() => document.querySelectorAll('.ih-tr').length === 1, 'journal chargé');
      const lot = (await grist('Import_Journal')).find(r => r.Operation === 'chargement').Lot;
      const lines = await grist('Import_Financements');
      // Quelqu'un d'autre retire les lignes dans Grist (le widget, lui, ne le fait que pour défaire un chargement : source-guard.js) : le test joue cet acteur extérieur.
      await window.SourceGuard.allowRemoval(lines.map(r => r.id), () => CoreGrist.gristInstance.docApi.applyUserActions(lines.map(r => ['RemoveRecord', 'Import_Financements', r.id])));
      CoreGrist.invalidateTable('Import_Financements');
      await P().load();
      const summary = document.querySelector('[data-ih-box="lots"] summary');
      if (summary) summary.click();
      document.querySelector(`[data-ih-undo="${lot}"]`).dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await waitFor(() => document.querySelector('.ih-undo'), 'fenêtre d\'annulation');
      assertIncludes(document.querySelector('.ih-undo').textContent, 'Il n\'y a plus rien à retirer');
      const confirm = document.querySelector(`[data-ih-undo-confirm="${lot}"]`);
      assertTrue(!!confirm && !confirm.disabled); assertIncludes(confirm.textContent, 'Clore le chargement');
      confirm.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await waitFor(() => /Chargement clos/.test(byId('ih-root').textContent), 'chargement clos');
      assertTrue((await grist('Import_Journal')).find(r => r.Operation === 'chargement').Annule === true);
      const lots = await grist('Import_Lots');
      assertEqual(lots[0].Statut, 'Annule'); assertIncludes(lots[0].Note, 'Chargement clos');
    });

    it('colonne absente : le fichier n\'est pas chargé et la colonne est nommée', async function () {
      await emptySetup();
      const mark = window.__TEST_CALLS__.length;
      pick(xlsxFile('sans_colonne', 'incomplet.xlsx'));
      await waitFor(() => document.querySelector('.ih-banner.is-error'), 'erreur affichée');
      assertIncludes(document.querySelector('.ih-banner').textContent, 'il manque 1 colonne');
      assertIncludes(document.querySelector('.ih-banner').textContent, 'Consommé AE');
      assertFalse(!!byId('ih-upload-confirm')); assertFalse(window.__TEST_CALLS__.slice(mark).some(call => call.type === 'AddRecord'));
    });

    it('valeur illisible : ligne et colonne sont dites, rien n\'est chargé', async function () {
      await emptySetup();
      pick(xlsxFile('illisible', 'abime.xlsx'));
      await waitFor(() => document.querySelector('.ih-banner.is-error'), 'erreur affichée');
      const text = document.querySelector('.ih-banner').textContent;
      assertIncludes(text, '2 valeurs illisibles'); assertIncludes(text, 'Ligne 2'); assertIncludes(text, 'Consommé AE'); assertIncludes(text, 'abc');
      assertFalse(!!byId('ih-upload-confirm'));
    });

    it('un fichier qui n\'est pas un classeur Excel : message clair', async function () {
      await emptySetup();
      pick(new File(['pas un classeur'], 'notes.xlsx'));
      await waitFor(() => document.querySelector('.ih-banner.is-error'), 'erreur affichée');
      assertIncludes(document.querySelector('.ih-banner').textContent, 'n\'est pas un classeur Excel');
    });

    it('si Grist refuse l\'ajout des lignes, l\'erreur est dite et le chargement vide n\'encombre pas la liste des lots actifs', async function () {
      await emptySetup();
      pick(xlsxFile('bon', 'financements_test.xlsx'));
      await waitFor(() => byId('ih-upload-confirm'), 'aperçu');
      const original = window.grist.docApi.applyUserActions;
      window.grist.docApi.applyUserActions = async function (actions) {
        if (actions.some(action => action[0] === 'AddRecord' && action[1] === 'Import_Financements')) throw new Error('droits insuffisants');
        return original.apply(this, arguments);
      };
      try { click('ih-upload-confirm'); await waitFor(() => /Chargement impossible/.test(byId('ih-root').textContent), 'erreur de chargement'); } finally { window.grist.docApi.applyUserActions = original; }
      assertIncludes(byId('ih-root').textContent, 'droits insuffisants');
      assertEqual((await grist('Import_Financements')).length, 0);
      assertTrue((await grist('Import_Journal')).filter(r => r.Operation === 'chargement').every(r => r.Annule === true), 'le lot sans ligne est marqué annulé');
    });
  });
  // ===========================================================================================================
  describe('Import historique — brouillon de tri : les choix sont enregistrés tant que « Écrire » n\'a pas été cliqué (24/11/2026)', function () {
    const LS = () => window.CoreUtils.scopedKey('suiviProjetInnovationS:importBrouillon'); // la clé porte l'identifiant du document (audit M2)
    it('rétroactif (01/12/2026, Antoine : « la première colonne en erreur n\'a pas été corrigée rétroactivement ») : un brouillon enregistré avec une case corrigée mais sans accord sur la piste confirme la piste à la réouverture', async function () {
      await setup();
      // Brouillon d'avant la règle « corriger une case = accord » : la correction est là, aucune décision.
      P().state.edits.set(KEY.gamma + '|name', 'GAMMA - Projet Gamma financé');
      assertEqual(P().state.decisions.get(KEY.gamma), undefined);
      await P().flushDraft();
      localStorage.removeItem(LS());
      await reload(false);
      const decision = P().state.decisions.get(KEY.gamma);
      assertDeepEqual({ mode: decision.mode, projectId: decision.projectId, confirmed: decision.confirmed }, { mode: 'project', projectId: 12, confirmed: true });
      assertTrue(rowState('GAMMA - Projet Gamma financé') !== 'tbd', 'plus « à confirmer » dès l\'ouverture');
      assertFalse(rowOfName('GAMMA - Projet Gamma financé').querySelector('td.s1.st').classList.contains('c-bad'), 'le Statut n\'est plus rouge');
      await P().flushDraft();
      await reload(false);
      assertEqual(P().state.decisions.get(KEY.gamma).projectId, 12, 'la décision est enregistrée avec le brouillon');
    });

    it('rétroactif : un choix déjà fait (écarter) n\'est pas remplacé par la confirmation de la piste', async function () {
      await setup();
      P().state.decisions.set(KEY.gamma, { mode: 'skip' });
      P().state.edits.set(KEY.gamma + '|name', 'GAMMA - Projet Gamma financé');
      await P().flushDraft();
      localStorage.removeItem(LS());
      await reload(false);
      assertEqual(P().state.decisions.get(KEY.gamma).mode, 'skip', 'le choix de l\'utilisateur prime');
      assertEqual(rowState('GAMMA - Projet Gamma financé'), 'skip');
    });

    it('la fenêtre d\'édition se déplace par son en-tête (glisser où l\'on veut pour lire les colonnes derrière) ; elle y reste, double-clic la remet sous la case, la fermer oublie la position', async function () {
      await setup();
      openCell(KEY.alpha + '|name');
      const panel = byId('ih-edit'), head = panel.querySelector('[data-ih-drag]');
      assertTrue(!!head, 'l\'en-tête est la poignée');
      const home = { left: panel.style.left, top: panel.style.top };
      const fire = (target, type, x, y) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0, pointerId: 7 }));
      const box = panel.getBoundingClientRect();
      fire(head, 'pointerdown', box.left + 40, box.top + 10);
      fire(window, 'pointermove', box.left + 240, box.top + 150);
      fire(window, 'pointerup', box.left + 240, box.top + 150);
      assertEqual(parseInt(panel.style.left, 10), Math.round(box.left + 200), 'décalée de 200 px vers la droite');
      assertEqual(parseInt(panel.style.top, 10), Math.round(box.top + 140), 'et de 140 px vers le bas');
      assertTrue(panel.classList.contains('is-moved'));
      // un autre rendu (choisir une valeur) ne la ramène pas sous la case
      const moved = { left: panel.style.left, top: panel.style.top };
      window.dispatchEvent(new Event('resize'));
      assertEqual(panel.style.left + '|' + panel.style.top, moved.left + '|' + moved.top, 'un redimensionnement ne la ramène pas sous la case');
      head.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      assertEqual(panel.style.left + '|' + panel.style.top, home.left + '|' + home.top, 'double-clic : retour sous la case');
      fire(head, 'pointerdown', 100, 100); fire(window, 'pointermove', 160, 180); fire(window, 'pointerup', 160, 180);
      assertTrue(!!P().state.editPos);
      byId('ih-edit').querySelector('[data-ih-edit-cancel]').click();
      assertEqual(P().state.editPos, null, 'fermée : la position est oubliée');
    });

    const draftRows = () => grist('Import_Brouillon');
    const draftWrites = () => window.__TEST_CALLS__.filter(call => call.table === 'Import_Brouillon' && ['AddRecord', 'UpdateRecord'].includes(call.type));
    // Un rechargement du widget : la mémoire repart de zéro, la copie locale du navigateur reste (ou non).
    async function reload(keepLocal = true) {
      const kept = localStorage.getItem(LS());
      P().resetState();
      if (keepLocal && kept != null) localStorage.setItem(LS(), kept);
      await P().open();
    }

    it('un choix est enregistré dans Grist (une seule ligne de Import_Brouillon, mise à jour ensuite) sans rien écrire dans Projets ni Lignes_OPE', async function () {
      await setup();
      window.__TEST_CALLS__.length = 0;
      fixCell(KEY.fictif + '|prog', 'FARE');
      await P().flushDraft();
      let rows = await draftRows();
      assertEqual(rows.length, 1);
      assertEqual(rows[0].Nb_choix, 1);
      assertEqual(JSON.parse(rows[0].Contenu).edits[0][0], KEY.fictif + '|prog');
      fixCell(KEY.fictif + '|acr', 'FIC');
      await P().flushDraft();
      rows = await draftRows();
      assertEqual(rows.length, 1, 'toujours une seule ligne');
      assertEqual(rows[0].Nb_choix, 2);
      assertEqual(writeCalls().length, 0, 'rien dans Projets ni Lignes_OPE');
    });

    it('après un rechargement, les choix sont retrouvés d\'après Grist (copie locale absente : autre navigateur) et signalés ; rien n\'est réécrit', async function () {
      await setup();
      fixCell(KEY.fictif + '|prog', 'FARE');
      fixCell(KEY.gamma + '|status', 'p:12');
      await P().flushDraft();
      localStorage.removeItem(LS());
      window.__TEST_CALLS__.length = 0;
      await reload(false);
      assertEqual(P().state.edits.get(KEY.fictif + '|prog'), 'FARE');
      assertEqual(P().state.decisions.get(KEY.gamma).projectId, 12);
      assertFalse(!!document.querySelector('.ih-banner'), 'plus de bandeau vert qui pousse le tableau');
      assertIncludes(document.querySelector('.ih-info-toast').textContent, 'Brouillon retrouvé');
      assertIncludes(byId('ih-root').textContent, '2 choix enregistrés'); assertIncludes(byId('ih-root').querySelector('.ih-choices').title, 'Enregistrés automatiquement', 'la bulle dit que c\'est automatique');
      assertEqual(draftWrites().length, 0, 'le brouillon retrouvé n\'est pas réécrit à l\'identique');
    });

    it('« Brouillon retrouvé » flotte au lieu de pousser le tableau : il se ferme d\'un clic et ne revient pas au rendu suivant', async function () {
      await setup();
      fixCell(KEY.fictif + '|prog', 'FARE');
      await P().flushDraft();
      await reload(false);
      const toast = document.querySelector('.ih-info-toast');
      assertTrue(!!toast, 'le message est un message flottant');
      assertFalse(!!document.querySelector('.ih-banner'));
      toast.querySelector('[data-ih-dismiss-info]').click();
      assertFalse(!!document.querySelector('.ih-info-toast'), 'fermé d\'un clic');
      P().render();
      assertFalse(!!document.querySelector('.ih-info-toast'), 'il ne revient pas quand la page est redessinée');
    });

    it('un envoi coupé avant d\'atteindre Grist : la copie locale, plus récente, fait foi', async function () {
      await setup();
      fixCell(KEY.fictif + '|prog', 'FARE');
      await P().flushDraft();
      fixCell(KEY.fictif + '|acr', 'FIC');   // copie locale écrite aussitôt, Grist jamais atteinte (rechargement avant la pause)
      await reload(true);
      assertEqual(P().state.edits.get(KEY.fictif + '|acr'), 'FIC');
      assertEqual(P().state.edits.get(KEY.fictif + '|prog'), 'FARE');
      await P().flushDraft();
      assertEqual((await draftRows())[0].Nb_choix, 2, 'Grist rattrape la copie locale');
    });

    it('sans aucun choix : rien n\'est enregistré, pas de bandeau « retrouvé », pas de compteur', async function () {
      await setup();
      await P().flushDraft();
      assertEqual((await draftRows()).length, 0);
      assertFalse(!!document.querySelector('.ih-banner'));
      assertFalse(byId('ih-root').textContent.includes('automatiquement'));
    });

    it('« Repartir de zéro » demande confirmation, puis oublie les choix partout (Grist et copie locale)', async function () {
      await setup();
      fixCell(KEY.fictif + '|prog', 'FARE');
      await P().flushDraft();
      click('ih-draft-clear');
      assertTrue(!!byId('ih-draft-clear-confirm'), 'la confirmation apparaît');
      assertDistinctButtons(byId('ih-draft-clear-confirm'), byId('ih-draft-clear-cancel'), 'repartir de zéro');
      assertEqual(P().state.edits.size, 1, 'rien n\'est encore oublié');
      click('ih-draft-clear-cancel');
      assertTrue(!!byId('ih-draft-clear') && !byId('ih-draft-clear-confirm'));
      click('ih-draft-clear'); click('ih-draft-clear-confirm');
      await waitFor(() => P().state.edits.size === 0 && !byId('ih-draft-clear-confirm'), 'choix oubliés');
      assertEqual((await draftRows())[0].Contenu, '');
      await reload(true);
      assertEqual(P().state.edits.size, 0, 'rien ne revient au rechargement');
      assertFalse(!!document.querySelector('.ih-banner'));
    });

    it('un brouillon illisible est ignoré (aucune erreur, le tableau s\'ouvre normalement)', async function () {
      await setup();
      window.__mockSetTable('Import_Brouillon', { id: [1], Contenu: ['{pas du json'], Nb_choix: [3], Modifie_le: [1] });
      localStorage.setItem(LS(), 'n\'importe quoi');
      P().resetState(); localStorage.setItem(LS(), 'n\'importe quoi');
      await P().open();
      assertEqual(P().state.phase, 'ready');
      assertEqual(P().state.edits.size, 0);
    });

    it('après l\'écriture, le brouillon suit la mémoire (Grist = ce qui reste de choix), sans réécrire quoi que ce soit dans Projets ni Lignes_OPE de plus', async function () {
      await setup();
      fixAll();
      await P().flushDraft();
      assertEqual((await draftRows())[0].Nb_choix, 6, 'les six corrections (trois de départ + les trois écarts de nom, 01/12/2026) sont en brouillon avant l\'écriture');
      await ackWrite();
      await P().flushDraft();
      const state = P().state;
      assertEqual((await draftRows())[0].Nb_choix, state.edits.size + state.decisions.size, 'le brouillon reflète la mémoire après l\'écriture');
      assertEqual((await draftRows()).length, 1);
    });
  });
})();
