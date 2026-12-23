/**
 * Non-regression suite : le FINANCEUR RÉEL d'une OPE décide du filtre « Financeur » — 08/12/2026.
 *
 * Antoine (08/12 14:09 et 14:10) : dans le Contrôle de gestion · Montants, avec le filtre InnovationS, « Déploiement de The hUB et V2 portail » apparaissait (déclaré UB Invest 0 € + « AE > attribué »,
 * une seule de ses deux OPE) : « en fait ça ne devrait même pas apparaître, car j'ai mis le filtre InnovationS. Là c'est des trucs de 2021 en plus ». UB Invest dit : OPE-2021-0730 = MESRI,
 * OPE-2021-0430 = IDEX. Cause : une ligne OPE dont le bailleur n'est pas noté (le financeur MESRI n'est pas dans Grands programmes, l'import n'a donc pas pu le noter) valait « InnovationS » par défaut,
 * alors que l'export d'UB Invest, déjà dans Grist, dit qui finance.
 *
 * Règles générales (toute vue Finance, présente ou future) :
 *   1. le financeur d'une OPE est, dans l'ordre : celui noté sur sa ligne OPE (Lignes_OPE.Bailleur) ; sinon celui de l'EXPORT d'UB Invest (Import_Financements, InnovationS dès que l'un des financeurs l'est) ;
 *      sinon celui du projet ; sinon InnovationS (défaut historique : on ne sait rien) ;
 *   2. sous le filtre InnovationS, AUCUNE OPE ni aucun projet dont le financeur réel est un autre financeur (Dashboard, alertes, Contrôle Montants et Structure, OPE, Import) ; sous Idex, ils y sont tous ;
 *   3. le filtre ne change JAMAIS un montant : l'attribué d'une OPE affichée est le même sous InnovationS et sous « Les deux » (jamais « AE > attribué » parce qu'un filtre cache l'attribué).
 */
(function () {
  'use strict';

  const L = () => window.DashboardLogic;
  const G = () => window.ControlGestionLogic;
  const byId = id => document.getElementById(id);
  const click = el => fireMouse(el, 'click');
  const DB = () => window.DashboardPage;
  const norm = text => String(text || '').replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();
  const UTC = (y, m, d) => Math.floor(Date.UTC(y, m - 1, d) / 1000);
  const columnar = rows => {
    const columns = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(key => key !== 'id')));
    const out = { id: rows.map(row => row.id) };
    columns.forEach(col => { out[col] = rows.map(row => (row[col] === undefined ? null : row[col])); });
    return out;
  };

  // ------------------------------------------------------------------------------------------------------------------
  // Le cas d'Antoine : un projet du programme The Hub, deux OPE de 2021 (MESRI sans bailleur noté, IDEX noté), plus un projet InnovationS et un projet Idex ordinaires.
  const HUB = /THEHUB|The h?Hub|OPE-2021-0[47]30/i;
  const TABLES = () => ({
    Projets: [
      { id: 1, Acronyme: 'ALPHA', Projet: 'Alpha', Programme: 1, Statut_operationnel_projet: 'en cours', Type_projet: 'Projet', Ligne_OPE: ['L', 1], Date_debut_Projet: UTC(2024, 1, 1), Date_de_fin_Projet: UTC(2027, 12, 31) },
      { id: 2, Acronyme: 'BETA', Projet: 'Beta', Programme: 1, Statut_operationnel_projet: 'en cours', Type_projet: 'Projet', Ligne_OPE: ['L', 2], Date_debut_Projet: UTC(2024, 1, 1), Date_de_fin_Projet: UTC(2027, 12, 31) },
      { id: 3, Acronyme: 'THEHUB', Projet: 'Déploiement de The hUB et V2 portail', Programme: 2, Statut_operationnel_projet: 'en cours', Type_projet: 'Projet', Ligne_OPE: ['L', 3], Ligne_OPE_2: ['L', 4], Date_debut_Projet: UTC(2021, 6, 1), Date_de_fin_Projet: UTC(2027, 12, 31) }
    ],
    Programmes: [{ id: 1, Programme: 'FARE' }, { id: 2, Programme: 'The Hub' }],
    Grands_Programmes: [{ id: 1, Nom: 'InnovationS' }, { id: 2, Nom: 'IdEx' }], // MESRI n'y est pas : l'import n'a pas pu le noter sur la ligne OPE-2021-0730
    Structures: [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire un' }],
    Lignes_OPE: [
      { id: 1, N_OPE: 'OPE-A', installe_chez: 1, Type_ligne_OPE: 'Projet', Bailleur: ['L', 1], Montant_attribue: 1000, Attribue_2025: 1000, Consomme_AE: 400, totalCPConsomme: 300 },
      { id: 2, N_OPE: 'OPE-B', installe_chez: 1, Type_ligne_OPE: 'Projet', Bailleur: ['L', 2], Montant_attribue: 2000, Attribue_2025: 2000, Consomme_AE: 500, totalCPConsomme: 400 },
      { id: 3, N_OPE: 'OPE-2021-0730', installe_chez: 1, Type_ligne_OPE: 'Projet', Bailleur: null, Montant_attribue: 0, Consomme_AE: 133181, totalCPConsomme: 120000 },
      { id: 4, N_OPE: 'OPE-2021-0430', installe_chez: 1, Type_ligne_OPE: 'Projet', Bailleur: ['L', 2], Montant_attribue: 60000, Attribue_2022: 60000, Consomme_AE: 10000, totalCPConsomme: 9000 }
    ],
    Depenses_OPE: [],
    Import_Financements: [
      { id: 1, Lot: '2026-11-30T09:00:00Z', Programme: 'FARE', Projet: 'Alpha', Financeur: 'InnovationS', N_OPE: 'OPE-A', Ligne_budgetaire: 'CRB / SO', Montant_attribue: 1000, Date_debut: UTC(2024, 1, 1), Date_fin: UTC(2027, 12, 31), Structure: 'LAB1' },
      { id: 2, Lot: '2026-11-30T09:00:00Z', Programme: 'FARE', Projet: 'Beta', Financeur: 'IdEx', N_OPE: 'OPE-B', Ligne_budgetaire: 'CRB / SO', Montant_attribue: 2000, Date_debut: UTC(2024, 1, 1), Date_fin: UTC(2027, 12, 31), Structure: 'LAB1' },
      { id: 3, Lot: '2026-11-30T09:00:00Z', Programme: 'The Hub', Projet: 'Déploiement de The hUB et V2 portail', Financeur: 'MESRI', N_OPE: 'OPE-2021-0730', Ligne_budgetaire: 'CRB / SO', Montant_attribue: 100000, Date_debut: UTC(2021, 6, 1), Date_fin: UTC(2027, 12, 31), Structure: 'LAB1' },
      { id: 4, Lot: '2026-11-30T09:00:00Z', Programme: 'The Hub', Projet: 'Déploiement de The hUB et V2 portail', Financeur: 'IDEX', N_OPE: 'OPE-2021-0430', Ligne_budgetaire: 'CRB / SO', Montant_attribue: 60000, Date_debut: UTC(2021, 6, 1), Date_fin: UTC(2027, 12, 31), Structure: 'LAB1' }
    ]
  });

  async function loadTables() {
    Object.entries(TABLES()).forEach(([name, rows]) => window.__mockSetTable(name, columnar(rows)));
    window.__mockSetTable('_grist_Tables', { id: [1], tableId: ['Projets'] });
    window.__mockSetTable('_grist_Tables_column', { id: [], parentId: [], colId: [], type: [], widgetOptions: [], description: [] });
    const loaded = await window.CoreGrist.loadAllTables();
    Object.entries(loaded).forEach(([name, data]) => window.CoreState.setTable(name, data));
    DB().resetState(); DB().resetPrefsRow();
    try { localStorage.setItem('suiviProjetInnovationS:prefsRowId', '1'); localStorage.removeItem('suiviProjetInnovationS:importBrouillon'); } catch (err) { /* stockage bloqué */ }
  }
  const hideAll = () => document.querySelectorAll('.view').forEach(view => view.classList.add('hidden'));
  const cleanUp = () => {
    hideAll(); DB().setBailleurs('inn');
    ['ImportHistoriquePage', 'ControlGestionPage', 'OpePage'].forEach(name => { try { window[name].resetState(); } catch (err) { /* page sans état */ } });
    DB().resetState(); DB().resetPrefsRow(); window.SubNav.sync();
  };

  // Chaque vue Finance qui sait filtrer : comment l'ouvrir, et la racine dont on lit le texte.
  const waitCg = async view => { await waitFor(() => !!byId('cg-root').querySelector('[data-cg-view]'), 'contrôle affiché'); click(byId('cg-root').querySelector(`[data-cg-view="${view}"]`)); };
  const VIEWS = [
    { name: 'Dashboard', view: 'view-dashboard', root: 'view-dashboard', rows: 'body', open: async () => { byId('view-dashboard').classList.remove('hidden'); window.renderDashboard(); } },
    { name: 'Contrôle de gestion · Montants', view: 'view-controle-gestion', root: 'cg-root', rows: 'table tr', open: async () => { window.ControlGestionPage.resetState(); await window.ControlGestionPage.open(); await waitCg('montants'); } },
    { name: 'Contrôle de gestion · Structure', view: 'view-controle-gestion', root: 'cg-root', rows: '[data-cg-srow]', open: async () => { window.ControlGestionPage.resetState(); await window.ControlGestionPage.open(); await waitCg('structure'); } },
    { name: 'OPE', view: 'view-ope', root: 'ope-root', rows: 'table tr, [data-opg-ope-open]', open: async () => { window.OpePage.resetState(); await window.OpePage.open(); await waitFor(() => window.OpePage.state().status === 'ready', 'page OPE prête'); } },
    { name: 'Import UB Invest', view: 'view-import-historique', root: 'ih-root', rows: 'tr[data-ih-entry]', open: async () => { window.ImportHistoriquePage.resetState(); await window.ImportHistoriquePage.open(); await waitFor(() => !!window.ImportHistoriquePage.state.table, 'import lu'); window.ImportHistoriquePage.state.filter = 'same'; window.ImportHistoriquePage.render(); } }
  ];
  async function openView(entry, mode) {
    DB().setBailleurs(mode);
    hideAll();
    await entry.open();
    byId(entry.view).classList.remove('hidden');
    window.SubNav.sync();
    await wait(30);
  }
  // Le texte des LIGNES de données d'une vue (le Dashboard : toute la page) : une légende peut dire « masqué par le filtre » (c'est dit, pas perdu) ; une ligne, jamais.
  const rowsText = entry => (entry.rows === 'body' ? [byId(entry.root)] : Array.from(byId(entry.root).querySelectorAll(entry.rows))).map(el => norm(el.textContent)).join(' | ');
  const expandAll = () => { ['cg-spall', 'cg-pgall'].forEach(id => { const all = byId(id); if (all && /déplier/i.test(all.textContent)) click(all); }); document.querySelectorAll('[data-cg-pgall]').forEach(button => { if (/déplier/i.test(button.textContent)) click(button); }); };

  describe('Financeur réel — une OPE dont le bailleur n\'est pas noté sur sa ligne prend celui de l\'export d\'UB Invest (règles pures)', function () {
    const split = () => L().financeurSplit(TABLES().Import_Financements);
    const key = code => L().opeKey(code);

    it('bailleurFromExport : le financeur de l\'export ; InnovationS dès que l\'un des financeurs l\'est ; « non précisé » et OPE inconnue = rien (on ne devine pas) ; plusieurs N° OPE fusionnés', function () {
      assertEqual(L().bailleurFromExport(split(), [key('OPE-2021-0730')]), 'MESRI');
      assertEqual(L().bailleurFromExport(split(), [key('OPE-2021-0430')]), 'IDEX');
      assertEqual(L().bailleurFromExport(split(), [key('OPE-A')]), 'InnovationS');
      assertEqual(L().bailleurFromExport(split(), [key('OPE-INCONNUE')]), '', 'une OPE absente de l\'export : rien à dire');
      assertEqual(L().bailleurFromExport(null, [key('OPE-A')]), '', 'sans export : rien');
      const mixed = L().financeurSplit([{ N_OPE: 'OPE-X', Financeur: 'MESRI', Montant_attribue: 90000 }, { N_OPE: 'OPE-X', Financeur: 'InnovationS', Montant_attribue: 10000 }]);
      assertEqual(L().bailleurFromExport(mixed, [key('OPE-X')]), 'InnovationS', 'une OPE co-financée par InnovationS compte côté InnovationS (comme sur la ligne OPE)');
      const blank = L().financeurSplit([{ N_OPE: 'OPE-Y', Financeur: '', Montant_attribue: 5000 }]);
      assertEqual(L().bailleurFromExport(blank, [key('OPE-Y')]), '', 'une ligne d\'export sans financeur ne dit pas « autre financeur »');
      assertEqual(L().bailleurFromExport(mixed.size ? L().financeurSplit([{ N_OPE: 'OPE-1', Financeur: 'MESRI', Montant_attribue: 5 }, { N_OPE: 'OPE-2', Financeur: 'IDEX', Montant_attribue: 9 }]) : null, [key('OPE-1'), key('OPE-2')]), 'IDEX', 'deux OPE d\'un même rang : le financeur le plus gros');
    });

    it('le cas d\'Antoine : sous InnovationS, ni OPE-2021-0730 (MESRI, bailleur non noté) ni OPE-2021-0430 (IDEX) ne figurent au Contrôle Montants ; sous Idex et « Les deux » elles y sont', function () {
      const t = TABLES();
      const dataset = L().buildDataset({ projets: t.Projets, programmes: t.Programmes, lignes: t.Lignes_OPE, depenses: [], grandsProgrammes: t.Grands_Programmes, financeurs: split() });
      const codes = bailleur => G().compute({ dataset, lignes: t.Lignes_OPE, grands: t.Grands_Programmes, depenses: [], financeurs: split(), bailleur }).units.flatMap(unit => unit.codes).sort();
      assertDeepEqual(codes({}), ['OPE-A'], 'InnovationS par défaut : seulement l\'OPE InnovationS');
      assertDeepEqual(codes({ innovations: false, idex: true }), ['OPE-2021-0430', 'OPE-2021-0730', 'OPE-B'], 'Idex : les trois OPE d\'un autre financeur, MESRI comprise');
      assertDeepEqual(codes({ innovations: true, idex: true }), ['OPE-2021-0430', 'OPE-2021-0730', 'OPE-A', 'OPE-B']);
      const hidden = G().compute({ dataset, lignes: t.Lignes_OPE, grands: t.Grands_Programmes, depenses: [], financeurs: split(), bailleur: {} }).outOfScope;
      assertEqual(hidden.count, 3, 'les trois sont comptées « masquées » (jamais perdues en silence)');
      // L'ancienne lecture : sans l'export, une ligne sans bailleur reste InnovationS (défaut historique, on ne sait rien).
      const blind = G().compute({ dataset: L().buildDataset({ projets: t.Projets, programmes: t.Programmes, lignes: t.Lignes_OPE, depenses: [], grandsProgrammes: t.Grands_Programmes }), lignes: t.Lignes_OPE, grands: t.Grands_Programmes, depenses: [], financeurs: null, bailleur: {} });
      assertDeepEqual(blind.units.flatMap(unit => unit.codes).sort(), ['OPE-2021-0730', 'OPE-A'], 'sans export, rien ne dit le contraire : InnovationS');
    });

    it('le Dashboard et les alertes lisent le même financeur : le projet The Hub n\'est listé ni alerté sous InnovationS, il l\'est sous Idex', function () {
      const t = TABLES();
      t.Projets[2].Date_limite_financement = UTC(2027, 1, 15); // une échéance proche : le projet alerte quand il est compté
      const dataset = L().buildDataset({ projets: t.Projets, programmes: t.Programmes, lignes: t.Lignes_OPE, depenses: [], grandsProgrammes: t.Grands_Programmes, financeurs: split() });
      const hub = dataset.projects.find(project => project.acronyme === 'THEHUB');
      assertDeepEqual(hub.opes.map(entry => entry.bailleur), ['MESRI', 'IdEx'], 'chaque OPE du projet porte son financeur réel (MESRI lu dans l\'export, IdEx noté sur la ligne)');
      assertDeepEqual(hub.opes.map(entry => entry.bailleurFrom), ['export', 'ligne'], 'et dit d\'où il vient');
      const listed = state => L().compute(dataset, state).rows.map(row => row.project.acronyme).sort();
      assertTrue(!listed({ years: null }).includes('THEHUB'), 'sous InnovationS, le projet n\'est pas listé');
      assertTrue(listed({ idex: true, innovations: false }).includes('THEHUB'), 'sous Idex, il l\'est');
      const A = window.AlertsLogic;
      const alerted = bailleur => { const r = A.compute(dataset, { today: '2026-12-08', horizon: 12, bailleur }); return [].concat(r.ope.items, r.ech.items, r.conso.items, r.clo.rel, r.clo.conf).filter(item => item.project && item.project.acronyme === 'THEHUB').length; };
      assertEqual(alerted({ innovations: true, idex: false }), 0, 'aucune alerte sur un projet que le filtre écarte');
      assertTrue(alerted({ innovations: false, idex: true }) > 0, 'sous Idex, ce projet (échéance dans 6 semaines) alerte bien : le test n\'est pas vide');
    });

    it('page OPE : la ligne d\'une OPE MESRI (bailleur non noté) est du financeur de l\'export, pas d\'InnovationS', function () {
      const t = TABLES();
      const out = window.OpeTypesLogic.compute({ lignes: t.Lignes_OPE, projets: t.Projets, programmes: t.Programmes, grandsProgrammes: t.Grands_Programmes, exportFinanceurs: split() });
      const by = code => out.rows.find(row => row.code === code).financeur;
      assertEqual(by('OPE-2021-0730'), 'idx'); assertEqual(by('OPE-2021-0430'), 'idx'); assertEqual(by('OPE-A'), 'inn'); assertEqual(by('OPE-B'), 'idx');
    });

    it('balayage : toute combinaison (bailleur noté sur la ligne × financeurs de l\'export) donne le financeur attendu, au Contrôle comme au Dashboard ; le filtre ne change jamais l\'attribué', function () {
      const noted = { 'rien': null, 'id inconnu': ['L', 99], InnovationS: ['L', 1], IdEx: ['L', 2] };
      const exported = { 'rien': [], InnovationS: ['InnovationS'], MESRI: ['MESRI'], 'InnovationS + MESRI': ['MESRI', 'InnovationS'], 'sans financeur': [''] };
      // L'oracle, écrit à part : ligne notée d'abord (InnovationS dès qu'elle l'est), sinon l'export (idem), sinon le défaut InnovationS.
      const expected = (n, e) => {
        if (n === 'InnovationS' || n === 'IdEx') return n === 'InnovationS' ? 'inn' : 'idx'; // un identifiant introuvable n'est pas un bailleur noté
        const names = exported[e].filter(Boolean);
        if (names.length) return names.includes('InnovationS') ? 'inn' : 'idx';
        return 'inn';
      };
      let checked = 0;
      Object.keys(noted).forEach(n => Object.keys(exported).forEach(e => {
        const lignes = [{ id: 1, N_OPE: 'OPE-Z', Bailleur: noted[n], Montant_attribue: 50000, Consomme_AE: 70000, totalCPConsomme: 1000 }];
        const projets = [{ id: 1, Acronyme: 'ZED', Projet: 'Zed', Programme: 1, Ligne_OPE: ['L', 1], c2026_M10_Fonctionnement: 50000 }];
        const export_ = exported[e].map((name, at) => ({ N_OPE: 'OPE-Z', Financeur: name, Montant_attribue: 25000 + at }));
        const financeurs = L().financeurSplit(export_);
        const grands = [{ id: 1, Nom: 'InnovationS' }, { id: 2, Nom: 'IdEx' }];
        const dataset = L().buildDataset({ projets, programmes: [{ id: 1, Programme: 'P' }], lignes, depenses: [], grandsProgrammes: grands, financeurs });
        const run = bailleur => G().compute({ dataset, lignes, grands, depenses: [], financeurs, bailleur });
        const inn = run({}), idex = run({ innovations: false, idex: true }), both = run({ innovations: true, idex: true });
        const want = expected(n, e), label = `ligne « ${n} » × export « ${e} »`;
        assertEqual(inn.units.length, want === 'inn' ? 1 : 0, `${label} : sous InnovationS`);
        assertEqual(idex.units.length, want === 'idx' ? 1 : 0, `${label} : sous Idex`);
        assertEqual(both.units.length, 1, `${label} : « Les deux » les montrent toutes`);
        // Audit C1 (17/12/2026) : le déclaré UB Invest est celui du DERNIER ENVOI (somme de ses lignes) ; la ligne OPE de Grist ne parle que lorsqu'aucun envoi ne dit rien de l'OPE (aucun envoi lu).
        const sent = exported[e].reduce((total, name, at) => total + 25000 + at, 0);
        assertEqual(both.units[0].attO, e === 'rien' ? 50000 : sent, `${label} : le déclaré de l'OPE est celui du dernier envoi (la ligne OPE à défaut d'envoi)`);
        if (inn.units.length) assertEqual(inn.units[0].attO, both.units[0].attO, `${label} : le filtre ne change jamais le déclaré`);
        if (inn.units.length) assertDeepEqual(inn.units[0].cases, both.units[0].cases, `${label} : le filtre ne change aucune anomalie`);
        assertEqual(DB && L().compute(dataset, {}).rows.some(row => row.project.acronyme === 'ZED'), want === 'inn', `${label} : le Dashboard suit le même financeur`);
        checked += 1;
      }));
      assertEqual(checked, 20, 'les 4 × 5 combinaisons ont été vérifiées');
    });

    it('le filtre ne cache jamais l\'attribué : une OPE co-financée garde, sous InnovationS comme sous « Les deux », le même déclaré et les mêmes anomalies (« AE > attribué » ne naît pas du filtre)', function () {
      const lignes = [{ id: 1, N_OPE: 'OPE-C', Bailleur: ['L', 1], Montant_attribue: 120000, Consomme_AE: 100000, totalCPConsomme: 90000 }];
      const projets = [{ id: 1, Acronyme: 'COFI', Projet: 'Cofi', Programme: 1, Ligne_OPE: ['L', 1], c2026_M10_Fonctionnement: 120000 }];
      const grands = [{ id: 1, Nom: 'InnovationS' }];
      const financeurs = L().financeurSplit([{ N_OPE: 'OPE-C', Financeur: 'InnovationS', Montant_attribue: 20000 }, { N_OPE: 'OPE-C', Financeur: 'MESRI', Montant_attribue: 100000 }]);
      const dataset = L().buildDataset({ projets, programmes: [{ id: 1, Programme: 'P' }], lignes, depenses: [], grandsProgrammes: grands, financeurs });
      const run = bailleur => G().compute({ dataset, lignes, grands, depenses: [], financeurs, bailleur }).units[0];
      assertEqual(run({}).attO, 120000, 'sous InnovationS : le déclaré est celui de toute l\'OPE (20 000 + 100 000), pas la seule part InnovationS');
      assertEqual(run({}).attO, run({ innovations: true, idex: true }).attO);
      assertTrue(!run({}).cases.includes('ae'), 'engagé 100 000 ≤ déclaré 120 000 : aucune alerte « AE > attribué »');
    });
  });

  describe('Financeur réel — balayage des vues Finance : sous InnovationS, aucune OPE ni aucun projet d\'un autre financeur (cas The hUB)', function () {
    it('sous InnovationS, ni le projet The hUB ni ses deux OPE (MESRI, IDEX) n\'apparaissent sur aucune vue Finance ; sous Idex, ils apparaissent sur chacune', async function () {
      window.SubNav.wire();
      await loadTables();
      try {
        for (const entry of VIEWS) {
          await openView(entry, 'inn');
          expandAll();
          const inn = rowsText(entry), hit = HUB.exec(inn);
          assertTrue(!hit, `${entry.name} : sous InnovationS, une ligne du projet The hUB / de ses OPE 2021 apparaît encore : « ${hit ? inn.slice(Math.max(0, hit.index - 80), hit.index + 80) : ''} »`);
          await openView(entry, 'idex');
          expandAll();
          assertTrue(HUB.test(rowsText(entry)), `${entry.name} : sous Idex, le projet The hUB (financeurs MESRI et IDEX) doit apparaître ; lignes lues : « ${rowsText(entry).slice(0, 300)} » ; page : « ${norm(byId(entry.root).textContent).slice(0, 400)} »`);
        }
      } finally { cleanUp(); }
    });

    it('Contrôle Montants, sous Idex : les deux OPE sont là, et l\'OPE MESRI dit clairement que le déclaré n\'est pas écrit dans Grist plutôt que « rien n\'est déclaré à UB Invest »', async function () {
      window.SubNav.wire();
      await loadTables();
      try {
        await openView(VIEWS[1], 'idex');
        expandAll();
        const rows = Array.from(byId('cg-root').querySelectorAll('tr.cg-main')).map(row => norm(row.textContent));
        assertTrue(rows.some(text => text.includes('OPE-2021-0730')) && rows.some(text => text.includes('OPE-2021-0430')), 'les deux OPE du projet sont listées');
        const main = Array.from(byId('cg-root').querySelectorAll('tr.cg-main')).find(row => row.textContent.includes('OPE-2021-0730'));
        click(main);
        const detail = norm(byId('cg-root').textContent);
        assertTrue(!/rien n'est attribué par UB Invest/.test(detail), 'UB Invest déclare bien un montant pour cette OPE : la phrase serait fausse');
        assertTrue(/100 000/.test(detail), 'le montant d\'UB Invest (export) est donné');
      } finally { cleanUp(); }
    });
  });
})();
