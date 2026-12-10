/**
 * Non-regression suite : UN filtre « Financeur », dans le sous-header, sur TOUTES les vues Finance — 08/12/2026.
 *
 * Antoine (07/12 14:52, redit le 08/12 07:44 et 07:45, en majuscules) : « il est OÙ le filtre par financeur ???? Il ne doit même pas pouvoir manquer sur cette vue : sur le bandeau en haut,
 * dans le sous-header. » Le groupe InnovationS / Idex / Les deux était dessiné par chaque page (puces du Dashboard, bascule de l'OPE, bascule du contrôle de gestion sauf sur la Structure, menu de
 * l'import), donc absent ici ou là, et jamais le même d'une page à l'autre.
 *
 * Règles générales (pour toute page Finance, présente ou future) :
 *   1. chaque vue Finance (Dashboard, Import UB Invest, Contrôle de gestion Montants ET Structure, OPE, Plan d'engagement, RH) montre le groupe « Financeur », une seule fois, dans le sous-header
 *      (ou, sur le contrôle de gestion dont la barre porte déjà les entrées, dans cette barre-là) ; jamais une ligne de plus ;
 *   2. aucune page n'a plus son propre filtre de financeur (le sweep cherche tout groupe « Financeur » hors du sous-header) ;
 *   3. le choix est le même partout (celui du Dashboard, retenu par utilisateur) : il est marqué de la même façon sur toutes les vues ;
 *   4. il est actif partout : un clic redessine la page affichée (Dashboard ou `onFinanceurChanged()` de la page).
 */
(function () {
  'use strict';

  const byId = id => document.getElementById(id);
  const click = el => fireMouse(el, 'click');
  const DB = () => window.DashboardPage;
  const columnar = rows => {
    const columns = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(key => key !== 'id')));
    const out = { id: rows.map(row => row.id) };
    columns.forEach(col => { out[col] = rows.map(row => (row[col] === undefined ? null : row[col])); });
    return out;
  };
  const UTC = (y, m, d) => Math.floor(Date.UTC(y, m - 1, d) / 1000);

  // Un petit document : un projet InnovationS et un projet Idex, chacun avec sa ligne OPE.
  const TABLES = () => ({
    Projets: [
      { id: 1, Acronyme: 'ALPHA', Projet: 'Alpha', Programme: 1, Statut_operationnel_projet: 'en cours', Type_projet: 'Projet', Ligne_OPE: ['L', 1], Date_debut_Projet: UTC(2024, 1, 1), Date_de_fin_Projet: UTC(2027, 12, 31) },
      { id: 2, Acronyme: 'BETA', Projet: 'Beta', Programme: 1, Statut_operationnel_projet: 'en cours', Type_projet: 'Projet', Ligne_OPE: ['L', 2], Date_debut_Projet: UTC(2024, 1, 1), Date_de_fin_Projet: UTC(2027, 12, 31) }
    ],
    Programmes: [{ id: 1, Programme: 'FARE' }],
    Grands_Programmes: [{ id: 1, Nom: 'InnovationS' }, { id: 2, Nom: 'IdEx' }],
    Structures: [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire un' }],
    Lignes_OPE: [
      { id: 1, N_OPE: 'OPE-A', installe_chez: 1, Type_ligne_OPE: 'Projet', Bailleur: ['L', 1], Montant_attribue: 1000, Attribue_2025: 1000 },
      { id: 2, N_OPE: 'OPE-B', installe_chez: 1, Type_ligne_OPE: 'Projet', Bailleur: ['L', 2], Montant_attribue: 2000, Attribue_2025: 2000 }
    ],
    Depenses_OPE: [],
    Import_Financements: [
      { id: 1, Lot: '2026-11-30T09:00:00Z', Programme: 'FARE', Projet: 'Alpha', Financeur: 'InnovationS', N_OPE: 'OPE-A', Ligne_budgetaire: 'CRB / SO', Montant_attribue: 1000, Date_debut: UTC(2024, 1, 1), Date_fin: UTC(2027, 12, 31), Structure: 'LAB1' },
      { id: 2, Lot: '2026-11-30T09:00:00Z', Programme: 'FARE', Projet: 'Beta', Financeur: 'IdEx', N_OPE: 'OPE-B', Ligne_budgetaire: 'CRB / SO', Montant_attribue: 2000, Date_debut: UTC(2024, 1, 1), Date_fin: UTC(2027, 12, 31), Structure: 'LAB1' }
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

  // Chaque vue Finance : comment l'ouvrir, quelle page la porte, et où est la page.
  const VIEWS = [
    { name: 'Dashboard', view: 'view-dashboard', page: () => DB(), open: async () => { byId('view-dashboard').classList.remove('hidden'); window.renderDashboard(); } },
    { name: 'Import UB Invest', view: 'view-import-historique', page: () => window.ImportHistoriquePage, open: async () => { window.ImportHistoriquePage.resetState(); await window.ImportHistoriquePage.open(); } },
    { name: 'Contrôle de gestion · Montants', view: 'view-controle-gestion', page: () => window.ControlGestionPage, open: async () => { window.ControlGestionPage.resetState(); await window.ControlGestionPage.open(); await waitFor(() => !!byId('cg-root').querySelector('[data-cg-view]'), 'contrôle affiché'); click(byId('cg-root').querySelector('[data-cg-view="montants"]')); } },
    { name: 'Contrôle de gestion · Structure', view: 'view-controle-gestion', page: () => window.ControlGestionPage, open: async () => { window.ControlGestionPage.resetState(); await window.ControlGestionPage.open(); await waitFor(() => !!byId('cg-root').querySelector('[data-cg-view]'), 'contrôle affiché'); click(byId('cg-root').querySelector('[data-cg-view="structure"]')); } },
    { name: 'OPE', view: 'view-ope', page: () => window.OpePage, open: async () => { window.OpePage.resetState(); await window.OpePage.open(); await waitFor(() => window.OpePage.state().status === 'ready', 'page OPE prête'); } },
    { name: 'Plan d\'engagement', view: 'view-plan-engagement', page: () => window.PlanEngagementPage, open: async () => { window.PlanEngagementPage.resetState(); await window.PlanEngagementPage.open(); } },
    { name: 'RH', view: 'view-rh', page: () => window.RhPage, open: async () => { window.RhPage.resetState(); await window.RhPage.open(); } }
  ];

  async function openView(entry) {
    hideAll();
    await entry.open();
    byId(entry.view).classList.remove('hidden');
    window.SubNav.sync();
    await wait(30);
  }
  function cleanUp() {
    hideAll();
    DB().setBailleurs('inn');
    ['ImportHistoriquePage', 'ControlGestionPage', 'OpePage', 'PlanEngagementPage', 'RhPage'].forEach(name => { try { window[name].resetState(); } catch (err) { /* page sans état */ } });
    DB().resetState(); DB().resetPrefsRow();
    window.SubNav.sync();
  }
  // Les groupes « Financeur » que l'utilisateur VOIT : celui de la bande (si elle est affichée) et celui de la barre du contrôle de gestion.
  const visibleGroups = entry => {
    const out = [], band = byId('subnav');
    if (band && !band.hidden) out.push(...band.querySelectorAll('.subnav-fin'));
    const view = byId(entry.view);
    if (view) out.push(...view.querySelectorAll('.subnav-fin'));
    return out;
  };
  const pressedOf = group => Array.from(group.querySelectorAll('[data-subnav-fin]')).filter(button => button.getAttribute('aria-pressed') === 'true').map(button => button.getAttribute('data-subnav-fin'));

  describe('Finance — UN filtre « Financeur », dans le sous-header, sur toutes les vues', function () {
    it('chaque vue Finance (Dashboard, Import, Contrôle Montants ET Structure, OPE, Plan, RH) montre le groupe InnovationS / Idex / Les deux, une seule fois, dans le sous-header (ou la barre du contrôle) ; jamais ailleurs', async function () {
      window.SubNav.wire();
      await loadTables();
      try {
        for (const entry of VIEWS) {
          await openView(entry);
          const groups = visibleGroups(entry);
          assertEqual(groups.length, 1, `${entry.name} : exactement un groupe « Financeur » visible (trouvé ${groups.length})`);
          const group = groups[0];
          assertDeepEqual(Array.from(group.querySelectorAll('[data-subnav-fin]')).map(button => button.textContent.trim()), ['InnovationS', 'Idex', 'Les deux'], `${entry.name} : les trois choix`);
          // Où : dans la bande du haut, ou dans la barre du contrôle qui porte les entrées du sous-header (jamais dans le corps d'une page).
          const home = group.closest('#subnav, .cg-top');
          assertTrue(!!home, `${entry.name} : le groupe est dans le sous-header ou la barre qui le remplace`);
          if (home.id === 'subnav') assertTrue(!home.hidden, `${entry.name} : le sous-header est affiché`);
          else assertTrue(!!home.querySelector('[data-subnav]'), `${entry.name} : la barre du contrôle porte aussi les entrées du sous-header`);
          // Aucune ligne de plus : le groupe est dans la barre, au même niveau que les entrées.
          assertEqual(group.parentElement, (group.closest('#subnav') || group.closest('.cg-top')), `${entry.name} : directement dans la barre (pas de ligne ajoutée)`);
        }
      } finally { cleanUp(); }
    });

    it('aucune page n\'a plus son propre filtre de financeur : aucun autre groupe « Financeur » (menu, bascule, puces) dans le corps d\'une vue Finance', async function () {
      window.SubNav.wire();
      await loadTables();
      try {
        for (const entry of VIEWS) {
          await openView(entry);
          const view = byId(entry.view);
          const own = Array.from(view.querySelectorAll('[aria-label="Financeur"], [aria-label="Bailleur"], #ih-bailleur, .ih-fin, [data-opg-fin], [data-cg-fin], [data-db-bailleur], #db-bailleurs, [data-fnp-fin], .opg-fin, .cg-fin'))
            .filter(el => !el.closest('.cg-top .subnav-fin'));
          assertEqual(own.length, 0, `${entry.name} : un filtre de financeur propre à la page existe encore : ` + own.map(el => el.tagName + '.' + el.className + '#' + el.id).join(' | '));
          // Un mot « Financeur » seul comme étiquette de menu ou de bouton, dans le corps de la page, serait un filtre de plus.
          const labels = Array.from(view.querySelectorAll('label, button, select')).filter(el => !el.closest('.subnav-fin') && /^financeur$/i.test(el.textContent.trim()));
          assertEqual(labels.length, 0, `${entry.name} : aucune étiquette « Financeur » dans la page`);
        }
      } finally { cleanUp(); }
    });

    it('le choix est le même partout : celui du Dashboard, marqué (aria-pressed) de la même façon sur chaque vue, et un choix fait sur l\'une est retrouvé sur toutes les autres', async function () {
      window.SubNav.wire();
      await loadTables();
      try {
        for (const mode of ['idex', 'both', 'inn']) {
          DB().setBailleurs(mode);
          for (const entry of VIEWS) {
            await openView(entry);
            assertDeepEqual(pressedOf(visibleGroups(entry)[0]), [mode], `${entry.name} : « ${mode} » est le seul choix marqué`);
          }
        }
      } finally { cleanUp(); }
    });

    it('il est actif partout : un clic sur « Idex » dans le sous-header change le financeur (le Dashboard le retient) et redessine la page affichée, sur chaque vue', async function () {
      window.SubNav.wire();
      await loadTables();
      try {
        for (const entry of VIEWS) {
          DB().setBailleurs('inn');
          await openView(entry);
          const page = entry.page();
          // Toute page Finance autre que le Dashboard (qui se redessine par setBailleurs) doit savoir se redessiner : `onFinanceurChanged()`.
          if (entry.view !== 'view-dashboard') assertEqual(typeof page.onFinanceurChanged, 'function', `${entry.name} : la page expose onFinanceurChanged()`);
          let redrawn = 0;
          const original = page.onFinanceurChanged;
          if (original) page.onFinanceurChanged = function () { redrawn += 1; return original.apply(this, arguments); };
          try {
            const idex = visibleGroups(entry)[0].querySelector('[data-subnav-fin="idex"]');
            click(idex);
            assertEqual(DB().bailleurMode(), 'idex', `${entry.name} : le clic change le financeur`);
            if (original) assertEqual(redrawn, 1, `${entry.name} : la page affichée est redessinée`);
            assertDeepEqual(pressedOf(visibleGroups(entry)[0]), ['idex'], `${entry.name} : le groupe se marque (y compris la copie de la barre du contrôle)`);
            // Un second clic sur le choix déjà actif ne redessine rien.
            click(visibleGroups(entry)[0].querySelector('[data-subnav-fin="idex"]'));
            if (original) assertEqual(redrawn, 1, `${entry.name} : un clic sur le choix actif ne relance rien`);
          } finally { if (original) page.onFinanceurChanged = original; }
        }
      } finally { cleanUp(); }
    });

    it('le filtre se voit réellement dans les données : OPE, Import et Contrôle (Montants comme Structure) ne montrent que le financeur choisi', async function () {
      window.SubNav.wire();
      await loadTables();
      try {
        const fin = mode => click(document.querySelector(`#subnav [data-subnav-fin="${mode}"], .cg-top [data-subnav-fin="${mode}"]`));
        // OPE : la ligne de chaque financeur.
        DB().setBailleurs('inn');
        await openView(VIEWS[4]);
        const opeCodes = () => Array.from(byId('ope-root').querySelectorAll('[data-opg-ope-open]')).map(el => el.textContent);
        assertDeepEqual(opeCodes(), ['OPE-A'], 'OPE : InnovationS seul'); fin('idex'); assertDeepEqual(opeCodes(), ['OPE-B'], 'OPE : Idex seul'); fin('both'); assertDeepEqual(opeCodes().sort(), ['OPE-A', 'OPE-B'], 'OPE : les deux');
        // Import : une ligne par projet de l'export.
        DB().setBailleurs('inn');
        await openView(VIEWS[1]);
        await waitFor(() => !!window.ImportHistoriquePage.state.table, 'import lu');
        window.ImportHistoriquePage.state.filter = 'same'; window.ImportHistoriquePage.render(); // les deux projets de l'export sont « inchangés »
        const imported = () => Array.from(byId('ih-root').querySelectorAll('tr[data-ih-entry]')).map(el => el.getAttribute('data-ih-entry')).sort();
        assertDeepEqual(imported(), ['alpha'], 'Import : InnovationS seul'); fin('idex'); assertDeepEqual(imported(), ['beta'], 'Import : Idex seul'); fin('both'); assertDeepEqual(imported(), ['alpha', 'beta'], 'Import : les deux');
        // Contrôle de gestion, vue Structure : un dossier par projet de l'export.
        DB().setBailleurs('inn');
        await openView(VIEWS[3]);
        const dossiers = () => Array.from(byId('cg-root').querySelectorAll('[data-cg-srow]')).map(el => el.getAttribute('data-cg-srow')).sort();
        const open = () => { const all = byId('cg-spall'); if (all && /déplier/.test(all.textContent)) click(all); };
        open();
        assertDeepEqual(dossiers(), ['alpha'], 'Structure : InnovationS seul'); fin('idex'); open(); assertDeepEqual(dossiers(), ['beta'], 'Structure : Idex seul'); fin('both'); open(); assertDeepEqual(dossiers(), ['alpha', 'beta'], 'Structure : les deux');
        assertEqual(norm(byId('cg-ssum').textContent), '2 projets sur 2', 'le compteur suit le financeur');
        fin('idex');
        // Le compte est celui de l'EXPORT (jamais un dossier absorbé en silence, Antoine 08/12) : « 1 projet sur 2 » et le dossier de l'autre financeur est dit « non affiché », pas oublié.
        assertEqual(norm(byId('cg-ssum').textContent), '1 projet sur 1', 'Structure : le dossier du financeur décoché n\'est ni affiché, ni compté, ni dit « non affiché » (Antoine, 10/12)');
      } finally { cleanUp(); }
    });
  });

  const norm = text => String(text || '').replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();
})();
