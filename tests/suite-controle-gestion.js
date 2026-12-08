/**
 * Non-regression suite : page « Contrôle de gestion » (04/12/2026).
 *
 * Antoine : « un vrai dashboard dédié au contrôle de gestion » ; huit cas à repérer en trois familles (A attribué, B consommation, C lecture du total) ; « Attribué (projet, OPE) et CP (OPE uniquement) »
 * ne se mélangent pas ; le financeur (InnovationS par défaut, Idex, ou les deux) est la bascule du Dashboard. Règles pures : js/pages/control-gestion-logic.js ; page : js/pages/page-controle-gestion.js.
 * Le positionné n'est pas exporté : le script d'export écrit disponible = Σ positionné − Σ consommé (AE et CP séparément), donc consommé + disponible le retrouve exactement. Données fictives.
 */
(function () {
  'use strict';

  const L = () => window.DashboardLogic;
  const G = () => window.ControlGestionLogic;
  const PROGRAMMES = [{ id: 1, Programme: 'P1' }];
  const proj = (id, acr, extra) => Object.assign({ id, Acronyme: acr, Projet: acr, Programme: 1, Statut_operationnel_projet: 'en cours' }, extra);
  const SEEN = Date.UTC(2026, 11, 4) / 1000;
  const ope = (id, code, extra) => Object.assign({ id, N_OPE: code, Date_maj_conso: SEEN, Consomme_AE: 0, totalCPConsomme: 0, Disponible_AE: 0, Disponible_CP: 0, Montant_attribue: 0 }, extra);

  // A : tout concorde ; B : projets 450 000 ≠ OPE 420 000 (cas 1) ; C : années 150 000 ≠ total 200 000 (3) ; D : positionné 86 400 ≠ attribué 80 000 (6) ; E : ligne OPE sans projet (2) ;
  // F : attribué 0 avec du consommé, projets 120 000 (1 et 4) ; G : payé 55 000 > engagé 40 000 (5) ; ZETA : projet avec un montant et sans ligne OPE (2).
  const LIGNES = () => [
    ope(1, 'OPE-A', { Montant_attribue: 300000, Attribue_2024: 150000, Attribue_2025: 150000, Consomme_AE: 210000, totalCPConsomme: 180000, Disponible_AE: 90000, Disponible_CP: 120000 }),
    ope(2, 'OPE-B', { Montant_attribue: 420000, Attribue_2023: 140000, Attribue_2024: 140000, Attribue_2025: 140000, Consomme_AE: 300000, totalCPConsomme: 250000, Disponible_AE: 120000, Disponible_CP: 170000 }),
    ope(3, 'OPE-C', { Montant_attribue: 200000, Attribue_2023: 50000, Attribue_2024: 50000, Attribue_2025: 50000, Consomme_AE: 120000, totalCPConsomme: 100000, Disponible_AE: 80000, Disponible_CP: 100000 }),
    ope(4, 'OPE-D', { Montant_attribue: 80000, Attribue_2024: 80000, Consomme_AE: 80000, totalCPConsomme: 80000, Disponible_AE: 6400, Disponible_CP: 6400 }),
    ope(5, 'OPE-E', { Montant_attribue: 150000, Attribue_2025: 150000, Consomme_AE: 60000, totalCPConsomme: 40000, Disponible_AE: 90000, Disponible_CP: 110000 }),
    ope(6, 'OPE-F', { Montant_attribue: 0, Consomme_AE: 35000, totalCPConsomme: 20000 }),
    ope(7, 'OPE-G', { Montant_attribue: 90000, Attribue_2025: 45000, Attribue_2026: 45000, Consomme_AE: 40000, totalCPConsomme: 55000, Disponible_AE: 50000, Disponible_CP: 35000 })
  ];
  const PROJETS = () => [
    proj(1, 'ALPHA', { Ligne_OPE: ['L', 1], c2024_M10_Fonctionnement: 150000, c2025_M30_Personnel: 150000 }),
    proj(2, 'BETA', { Ligne_OPE: ['L', 2], c2023_M10_Fonctionnement: 150000, c2024_M10_Fonctionnement: 150000, c2025_M10_Fonctionnement: 150000 }),
    proj(3, 'GAMMA', { Ligne_OPE: ['L', 3], c2026_M10_Fonctionnement: 200000 }),
    proj(4, 'DELTA', { Ligne_OPE: ['L', 4], c2024_M10_Fonctionnement: 80000 }),
    proj(6, 'ZETA', { Ligne_OPE: ['L', 6], c2026_M10_Fonctionnement: 120000 }),
    proj(7, 'ETA', { Ligne_OPE: ['L', 7], c2025_M10_Fonctionnement: 45000, c2026_M10_Fonctionnement: 45000 }),
    proj(8, 'SANSLIGNE', { c2026_M10_Fonctionnement: 60000 })
  ];
  const run = (extra) => {
    const input = Object.assign({ projets: PROJETS(), lignes: LIGNES(), depenses: [], grands: [], financeurs: null, bailleur: {} }, extra);
    const dataset = L().buildDataset({ projets: input.projets, programmes: PROGRAMMES, lignes: input.lignes, depenses: input.depenses, grandsProgrammes: input.grands, financeurs: input.financeurs });
    return G().compute({ dataset, lignes: input.lignes, grands: input.grands, depenses: input.depenses, financeurs: input.financeurs, bailleur: input.bailleur });
  };
  const unitOf = (result, code) => result.units.find(unit => unit.codes.includes(code));
  const casesOf = (result, code) => unitOf(result, code).cases.slice().sort();

  describe('Contrôle de gestion — les huit cas, par N° OPE', function () {
    it('chaque cas se déclenche sur la bonne OPE et seulement sur elle (1 à 6, ligne sans projet et projet sans ligne comprises)', function () {
      const result = run();
      assertEqual(result.available, true);
      assertDeepEqual(casesOf(result, 'OPE-A'), [], 'tout concorde : aucun cas');
      assertDeepEqual(casesOf(result, 'OPE-B'), [1], 'projets 450 000 ≠ OPE 420 000');
      assertDeepEqual(casesOf(result, 'OPE-C'), [3], 'années 150 000 ≠ total 200 000');
      assertDeepEqual(casesOf(result, 'OPE-D'), [6], 'positionné AE 86 400 ≠ attribué 80 000');
      assertDeepEqual(casesOf(result, 'OPE-E'), [2], 'ligne OPE sans projet');
      assertDeepEqual(casesOf(result, 'OPE-F'), [1, 4], 'attribué 0 avec du consommé, projets 120 000');
      assertDeepEqual(casesOf(result, 'OPE-G'), [5], 'payé 55 000 > engagé 40 000');
      const noLine = result.units.find(unit => unit.noLine);
      assertTrue(!!noLine, 'le projet sans ligne OPE a sa ligne');
      assertDeepEqual(noLine.cases, [2]);
      assertEqual(noLine.attO, null, 'pas de montant OPE à comparer');
      assertEqual(noLine.attP, 60000);
      assertDeepEqual(result.counts, { 1: 2, 2: 2, 3: 1, 4: 1, 5: 1, 6: 1, 7: 0 });
    });

    it('les lignes en cas (rouges : hors suivi, consommé sans attribué) passent avant les autres, les OPE sans écart en dernier', function () {
      const result = run();
      const bad = result.units.slice(0, 3).map(unit => unit.codes[0] || unit.projects[0].acronyme).sort();
      assertDeepEqual(bad, ['OPE-E', 'OPE-F', 'SANSLIGNE']);
      assertEqual(result.units[result.units.length - 1].codes[0], 'OPE-A', 'la seule OPE sans cas est en dernier');
    });

    it('la chaîne : attribué Projets et OPE (comparables) d\'un côté ; positionné, engagé et payé de l\'OPE seule de l\'autre', function () {
      const t = run().totals;
      assertEqual(t.attP, 1300000, 'attribué saisi dans Projets (projet sans ligne compris)');
      assertEqual(t.attO, 1240000, 'attribué des lignes OPE');
      assertEqual(t.ecart, -60000);
      assertEqual(t.ae, 845000); assertEqual(t.cp, 725000);
      assertEqual(t.pos, 1281400, 'positionné AE = engagé + disponible AE, OPE par OPE');
      assertEqual(t.posEcart, 41400, 'positionné − attribué de ces mêmes OPE');
    });

    it('le positionné se retrouve exactement : consommé + disponible, en AE et en CP (le script d\'export écrit disponible = Σ positionné − Σ consommé)', function () {
      const unit = unitOf(run(), 'OPE-D');
      assertEqual(unit.posAE, 86400); assertEqual(unit.posCP, 86400);
      const other = unitOf(run(), 'OPE-G');
      assertEqual(other.posAE, 90000); assertEqual(other.posCP, 90000);
      assertEqual(unitOf(run(), 'OPE-B').posCP, 420000, 'le positionné CP peut différer de l\'AE sans que rien soit faux : seul l\'AE se compare à l\'attribué');
      const lignes = LIGNES(); lignes[1].Disponible_CP = 999;
      assertDeepEqual(casesOf(run({ lignes }), 'OPE-B'), [1], 'un positionné CP différent n\'ajoute aucun cas');
    });

    it('cas 6 : seulement quand l\'export a écrit un disponible et un consommé, et pour un attribué > 0 (pas de faux écart sur une ligne jamais importée)', function () {
      const lignes = LIGNES().concat([ope(8, 'OPE-VIDE', { Montant_attribue: 50000 })]);
      const projets = PROJETS().concat([proj(9, 'VIDE', { Ligne_OPE: ['L', 8], c2025_M10_Fonctionnement: 50000 })]);
      const result = run({ lignes, projets });
      assertDeepEqual(casesOf(result, 'OPE-VIDE'), [], 'rien consommé ni disponible (même avec un jour d\'export) : le positionné est inconnu, pas à 0');
      assertTrue(!unitOf(result, 'OPE-F').cases.includes(6), 'attribué 0 : pas de cas 6');
    });

    it('cas 7 : le détail des dépenses (tous exercices) contre la ligne OPE ; sans aucun détail pour une OPE qui a consommé = cas 7 aussi ; table du détail vide = rien à comparer', function () {
      const depenses = [{ Code_operation: 'OPE-A', AE_consomme: 210000, CP_consomme: 150000 }, { Code_operation: 'ope-g', AE_consomme: 40000, CP_consomme: 55000 }];
      const result = run({ depenses });
      assertTrue(unitOf(result, 'OPE-A').cases.includes(7), 'payé 180 000 sur la ligne, 150 000 dans le détail');
      assertTrue(!unitOf(result, 'OPE-G').cases.includes(7), 'le détail concorde (code insensible à la casse)');
      assertTrue(unitOf(result, 'OPE-B').cases.includes(7), 'consommé sans aucun détail importé pour cette OPE');
      assertEqual(result.hasDetail, true);
      const none = run();
      assertEqual(none.hasDetail, false);
      assertEqual(none.counts[7], 0, 'Depenses_OPE vide : rien à comparer');
    });

    it('cas 3 : le reste hors 2022-2026 est signalé, une OPE sans aucune colonne d\'année n\'est pas jugée', function () {
      const result = run();
      assertTrue(unitOf(result, 'OPE-C').cases.includes(3));
      assertTrue(!unitOf(result, 'OPE-F').cases.includes(3), 'aucune année dans l\'export : rien à vérifier');
      assertEqual(unitOf(result, 'OPE-C').yearsO[2022], 0);
    });

    it('plusieurs lignes OPE sur un même rang forment une seule unité comparée ensemble', function () {
      const lignes = [ope(1, 'OPE-X1', { Montant_attribue: 100000 }), ope(2, 'OPE-X2', { Montant_attribue: 60000 })];
      const projets = [proj(1, 'DOUBLE', { Ligne_OPE: ['L', 1, 2], c2025_M10_Fonctionnement: 160000 })];
      const result = run({ lignes, projets });
      assertEqual(result.units.length, 1);
      assertEqual(result.units[0].multi, true);
      assertDeepEqual(result.units[0].codes.slice().sort(), ['OPE-X1', 'OPE-X2']);
      assertEqual(result.units[0].attO, 160000); assertEqual(result.units[0].attP, 160000);
      assertDeepEqual(result.units[0].cases, []);
    });
  });

  describe('Contrôle de gestion — financeur (InnovationS par défaut, Idex, ou les deux) et lecture du total', function () {
    const withIdex = () => { const lignes = LIGNES(); lignes[6].Bailleur = ['L', 'Idex']; return lignes; };

    it('par défaut InnovationS seul : l\'OPE Idex est masquée et comptée à part ; Idex seul ne montre qu\'elle ; les deux montrent tout ; jamais « aucun »', function () {
      const lignes = withIdex();
      const inn = run({ lignes });
      assertEqual(inn.units.length, 7, 'OPE-G (Idex) masquée : 6 OPE + le projet sans ligne');
      assertTrue(!unitOf(inn, 'OPE-G'));
      assertEqual(inn.counts[5], 0, 'les compteurs suivent le périmètre');
      assertEqual(inn.outOfScope.count, 1); assertEqual(inn.outOfScope.amount, 90000);
      const idex = run({ lignes, bailleur: { innovations: false, idex: true } });
      assertEqual(idex.units.length, 1);
      assertEqual(idex.units[0].codes[0], 'OPE-G');
      assertEqual(run({ lignes, bailleur: { innovations: true, idex: true } }).units.length, 8);
      assertEqual(run({ lignes, bailleur: { innovations: false, idex: false } }).units.length, 7, 'les deux décochées = InnovationS, comme au Dashboard');
    });

    it('cas 8 : le total de la table se décompose en affiché + hors financeur choisi + lignes sans N° OPE ou en double', function () {
      const lignes = withIdex().concat([ope(9, '', { Montant_attribue: 5000 }), ope(10, 'OPE-A', { Montant_attribue: 7000 })]);
      const result = run({ lignes });
      const b = result.bar;
      assertEqual(b.tableTotal, 1240000 + 12000, 'toute la table Lignes_OPE');
      assertEqual(b.other, 90000, 'l\'OPE Idex');
      assertEqual(b.unlinked, 12000, 'sans N° OPE (5 000) et second exemplaire d\'OPE-A (7 000)');
      assertEqual(b.shown + b.other + b.unlinked, b.tableTotal, 'rien ne se perd : le total affiché s\'explique entièrement');
    });

    it('sans colonne Montant_attribue (l\'import n\'a rien écrit), la page n\'a rien à contrôler ; jeu de données absent = indisponible', function () {
      const lignes = LIGNES().map(line => { const copy = Object.assign({}, line); delete copy.Montant_attribue; return copy; });
      assertEqual(run({ lignes }).available, false);
      assertEqual(G().compute(null).available, false);
    });

    it('les OPE à plusieurs financeurs gardent le détail par financeur dans leur fiche', function () {
      const split = L().financeurSplit([
        { N_OPE: 'OPE-B', Financeur: 'InnovationS', Montant_attribue: 300000 }, { N_OPE: 'OPE-B', Financeur: 'Idex', Montant_attribue: 120000 }
      ]);
      const unit = unitOf(run({ financeurs: split }), 'OPE-B');
      assertDeepEqual(unit.financeurs.map(item => item.name), ['InnovationS', 'Idex']);
      assertEqual(unitOf(run(), 'OPE-B').financeurs.length, 0, 'un seul financeur : rien à signaler');
    });

    it('filtre : par cas (une OPE reste si elle porte l\'un des cas choisis) et par recherche (N° OPE, libellé, projet)', function () {
      const result = run();
      assertEqual(G().filterUnits(result.units, new Set(), '').length, result.units.length);
      assertDeepEqual(G().filterUnits(result.units, new Set([1]), '').map(unit => unit.codes[0]).sort(), ['OPE-B', 'OPE-F']);
      assertEqual(G().filterUnits(result.units, new Set([1, 5]), '').length, 3);
      assertDeepEqual(G().filterUnits(result.units, new Set(), 'gamma').map(unit => unit.codes[0]), ['OPE-C'], 'recherche par projet, sans tenir compte de la casse');
      assertDeepEqual(G().filterUnits(result.units, new Set([1]), 'ope-b').map(unit => unit.codes[0]), ['OPE-B']);
    });
  });

  // ===========================================================================================================
  // Page
  const P = () => window.DashboardPage;
  const CG = () => window.ControlGestionPage;
  const byId = id => document.getElementById(id);
  const click = el => fireMouse(el, 'click');
  const norm = text => String(text).replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();
  const columnar = rows => {
    const columns = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(key => key !== 'id')));
    const out = { id: rows.map(row => row.id) };
    columns.forEach(col => { out[col] = rows.map(row => (row[col] === undefined ? null : row[col])); });
    return out;
  };
  async function loadPage(extra, options) {
    const tables = Object.assign({ Projets: PROJETS(), Programmes: PROGRAMMES, Lignes_OPE: withIdex(), Depenses_OPE: [] }, extra || {});
    Object.entries(tables).forEach(([name, rows]) => window.__mockSetTable(name, columnar(rows)));
    window.__mockSetTable('_grist_Tables', { id: [1], tableId: ['Projets'] });
    window.__mockSetTable('_grist_Tables_column', { id: [], parentId: [], colId: [], type: [], widgetOptions: [], description: [] });
    await window.CoreGrist.loadColumnDescriptions();
    const loaded = await window.CoreGrist.loadAllTables();
    Object.entries(loaded).forEach(([name, data]) => window.CoreState.setTable(name, data));
    P().resetState(); P().resetPrefsRow(); CG().resetState();
    window.SubNav.wire(); // le financeur du sous-header (comme app.js au démarrage)
    P().state.engine = 'maison';
    window.__TEST_CALLS__.length = 0;
    await CG().open();
    await waitFor(() => CG().state.status === 'ready' && (options && options.noTable ? !!CG().state.model : !!(byId('cg-tbl') && byId('cg-tbl').querySelector('tr.cg-main'))), 'page contrôle de gestion affichée');
  }
  function unloadPage() { byId('view-controle-gestion').classList.add('hidden'); CG().resetState(); P().resetState(); P().resetPrefsRow(); }
  const withIdex = () => { const lignes = LIGNES(); lignes[6].Bailleur = ['L', 'Idex']; return lignes; };
  const rowsShown = () => Array.from(byId('cg-tbl').querySelectorAll('tr.cg-main')).map(row => norm(row.querySelector('.cg-code').textContent).replace(/^›\s*/, ''));
  const chip = n => byId('cg-root').querySelector(`[data-cg-case="${n}"]`);

  describe('Page Contrôle de gestion — chaîne, compteurs, tableau', function () {
    it('la page cachée s\'ouvre (Alt+Maj+G ou open) sans écrire dans Grist ; elle montre la chaîne de l\'attribué au payé avec les deux sources de l\'attribué côte à côte', async function () {
      await loadPage();
      assertEqual(byId('view-controle-gestion').classList.contains('hidden'), false);
      const tiles = Array.from(byId('cg-root').querySelectorAll('.cg-tile')).map(tile => norm(tile.textContent));
      assertEqual(tiles.length, 5, 'Projets, OPE, positionné, engagé, payé');
      assertIncludes(tiles[0], 'Attribué dans Projets'); assertIncludes(tiles[1], 'Attribué dans l\'OPE');
      assertTrue(/Positionné/.test(tiles[2]) && /Engagé \(AE\)/.test(tiles[3]) && /Payé \(CP\)/.test(tiles[4]));
      assertIncludes(byId('cg-root').textContent, 'rien à comparer dans Projets');
      const writes = window.__TEST_CALLS__.filter(call => /^(Add|Update|Remove|BulkAdd|BulkUpdate)/.test(call.action || call.type || ''));
      assertEqual(writes.filter(call => call.table !== 'Preferences_Widget').length, 0, 'lecture seule');
      unloadPage();
    });

    it('par défaut InnovationS seul : l\'OPE Idex n\'est pas listée ; « Idex » ne montre qu\'elle ; « Les deux » toutes ; le financeur est celui du sous-header (le même que le Dashboard)', async function () {
      await loadPage();
      assertTrue(!rowsShown().includes('OPE-G'));
      assertEqual(rowsShown().length, 7);
      assertIncludes(byId('cg-root').textContent, '1 OPE masquée');
      click(byId('cg-root').querySelector('[data-subnav-fin="idex"]'));
      assertDeepEqual(rowsShown(), ['OPE-G']);
      assertEqual(P().bailleurMode(), 'idex', 'le financeur du sous-header est celui du Dashboard');
      click(byId('cg-root').querySelector('[data-subnav-fin="both"]'));
      assertEqual(rowsShown().length, 8);
      click(byId('cg-root').querySelector('[data-subnav-fin="inn"]'));
      assertEqual(rowsShown().length, 7);
      assertEqual(byId('cg-root').querySelector('[data-subnav-fin="inn"]').getAttribute('aria-pressed'), 'true');
      unloadPage();
    });

    it('un clic sur un compteur filtre le tableau, un second le rétablit ; « Tout afficher » vide le filtre ; le cas 7 est grisé sans détail de dépenses', async function () {
      await loadPage();
      assertEqual(chip(1).querySelector('b').textContent, '2');
      click(chip(1));
      assertDeepEqual(rowsShown().sort(), ['OPE-B', 'OPE-F']);
      assertEqual(chip(1).getAttribute('aria-pressed'), 'true');
      assertIncludes(byId('cg-sum').textContent, '2 OPE sur 7');
      click(chip(5));
      assertEqual(rowsShown().length, 2, 'le cas 5 (OPE-G, Idex) est hors du périmètre InnovationS');
      click(chip(1));
      assertEqual(byId('cg-reset').hidden, false);
      click(byId('cg-reset'));
      assertEqual(rowsShown().length, 7);
      assertEqual(chip(7).disabled, true, 'Depenses_OPE vide : rien à comparer');
      assertIncludes(chip(7).title, 'Aucun détail');
      unloadPage();
    });

    it('la recherche filtre sans perdre le focus ; une ligne s\'ouvre au clic et dit ce qui diffère, par année et pour la consommation', async function () {
      await loadPage();
      const search = byId('cg-search');
      search.focus(); search.value = 'beta';
      search.dispatchEvent(new Event('input', { bubbles: true }));
      assertDeepEqual(rowsShown(), ['OPE-B']);
      assertEqual(byId('cg-search'), search, 'le champ n\'est pas recréé pendant la frappe (il garde son focus)');
      const row = byId('cg-tbl').querySelector('tr.cg-main');
      click(row);
      assertEqual(row.getAttribute('aria-expanded'), 'true');
      const detail = row.nextElementSibling;
      assertEqual(detail.hidden, false);
      const text = norm(detail.textContent);
      assertIncludes(text, 'Projets ≠ OPE');
      assertIncludes(text, 'Projets 450 000 € · OPE 420 000 € · écart −30 000 €');
      assertIncludes(text, 'Attribué par année');
      assertIncludes(text, 'Consommation de l\'OPE');
      assertTrue(detail.querySelector('[data-cg-ope-open]') && detail.querySelector('[data-cg-project]'), 'liens vers la ligne OPE et le projet');
      click(row);
      assertEqual(detail.hidden, true);
      unloadPage();
    });

    it('le positionné est dit « retrouvé » (pas exporté) et jamais comparé à l\'engagé ; le cas 6 est gris', async function () {
      await loadPage();
      click(chip(6));
      const row = byId('cg-tbl').querySelector('tr.cg-main');
      assertIncludes(norm(row.textContent), 'OPE-D');
      assertTrue(row.querySelector('.cg-cb.is-info'), 'cas 6 : pastille grise (à confirmer)');
      click(row);
      const text = norm(row.nextElementSibling.textContent);
      assertIncludes(text, 'Positionné AE d\'UB Invest 86 400 € (retrouvé : engagé 80 000 € + disponible 6 400 €)');
      assertIncludes(text, 'à confirmer avec l\'écran d\'UB Invest');
      assertTrue(!/Positionné − engagé|positionné − engagé/.test(byId('cg-root').textContent), 'positionné − engagé = disponible, par construction : jamais affiché comme un écart');
      unloadPage();
    });

    it('le total de la table s\'explique : la barre du cas 8 donne affiché, hors financeur et lignes sans N° OPE', async function () {
      await loadPage({ Lignes_OPE: withIdex().concat([ope(9, '', { Montant_attribue: 5000 })]) });
      const legend = norm(byId('cg-root').querySelector('.cg-legend').textContent);
      assertIncludes(legend, 'Affiché'); assertIncludes(legend, 'Autres financeurs'); assertIncludes(legend, 'Sans N° OPE ou en double'); assertIncludes(legend, 'Total de la table');
      unloadPage();
    });

    it('le lien « Ouvrir le contrôle de gestion » de l\'onglet Écarts des alertes ouvre la page et ferme le tiroir ; « ← Dashboard » revient', async function () {
      await loadPage();
      byId('view-controle-gestion').classList.add('hidden'); byId('view-dashboard').classList.remove('hidden');
      window.renderDashboard();
      await waitFor(() => P().state.expensesState === 'ready', 'dépenses lues');
      const original = CG().open;
      let opened = 0;
      CG().open = () => { opened += 1; return Promise.resolve(); };
      try {
        click(byId('db-alerts-btn'));
        click(byId('db-alerts').querySelector('[data-db-alert-tab="ecart"]'));
        click(byId('db-alerts').querySelector('[data-db-control-open]'));
        assertEqual(opened, 1, 'la page s\'ouvre');
        assertEqual(byId('db-alerts').hidden, true, 'le tiroir se ferme');
      } finally { CG().open = original; }
      await CG().open();
      assertEqual(byId('cg-root').querySelector('[data-cg-back]'), null, 'plus de bouton « ← Dashboard » : le sous-header (Dashboard | Import UB Invest | Contrôle de gestion) ramène au Dashboard');
      CG().back(); // la fonction de retour reste disponible
      assertEqual(byId('view-dashboard').classList.contains('hidden'), false);
      assertEqual(byId('view-controle-gestion').classList.contains('hidden'), true);
      byId('view-dashboard').classList.add('hidden');
      unloadPage();
    });

    it('sans montant UB Invest dans Lignes_OPE : un message clair, aucun tableau, aucune erreur', async function () {
      await loadPage({ Lignes_OPE: [{ id: 1, N_OPE: 'OPE-A' }] }, { noTable: true });
      assertIncludes(byId('cg-root').textContent, 'Aucun montant UB Invest');
      assertEqual(byId('cg-tbl'), null);
      unloadPage();
    });
  });

  // ===========================================================================================================
  // Totaux d'UB Invest saisis à la main (demande d'Antoine du 04/12/2026 : « un champ libre pour rentrer le total attribué par année tel que je le vois sur UB Invest »)
  describe('Contrôle de gestion — totaux attribués par année : calculés et saisis (règles pures)', function () {
    it('le total de chaque année vient des lignes OPE (Attribue_<année>) et des projets (2023-2026) du financeur choisi ; 2022 n\'a pas d\'équivalent dans Projets', function () {
      const years = run({ lignes: withIdex() }).totals.years;
      assertDeepEqual(Object.keys(years).map(Number), [2022, 2023, 2024, 2025, 2026]);
      assertDeepEqual([2022, 2023, 2024, 2025, 2026].map(year => years[year].o), [0, 190000, 420000, 490000, 0], 'OPE, sans l\'OPE Idex');
      assertDeepEqual([2022, 2023, 2024, 2025, 2026].map(year => years[year].p), [null, 150000, 380000, 300000, 380000], 'Projets : 2022 absent, projet sans ligne OPE compris');
      const both = run({ lignes: withIdex(), bailleur: { innovations: true, idex: true } }).totals.years;
      assertEqual(both[2025].o, 535000, 'avec l\'OPE Idex : +45 000');
      assertEqual(both[2026].o, 45000);
    });

    it('un montant se lit comme on le tape : espaces, virgule des centimes, points de milliers, signe euro ; vide = rien ; du texte = refusé', function () {
      const read = G().parseAmount;
      assertEqual(read('1 250 000'), 1250000); assertEqual(read('1 250 000 €'), 1250000); assertEqual(read('1250000'), 1250000);
      assertEqual(read('1 250 000,50'), 1250000.5); assertEqual(read('1.250.000'), 1250000); assertEqual(read('1.250,5'), 1250.5); assertEqual(read('1,250.50'), 1250.5);
      assertEqual(read('1.234'), 1234, 'un point suivi de trois chiffres = séparateur de milliers');
      assertEqual(read('12,5'), 12.5); assertEqual(read('0'), 0); assertEqual(read('-500'), -500);
      assertEqual(read(''), null); assertEqual(read('   '), null); assertEqual(read(null), null);
      ['abc', '12a', '1.2345', '12.5.3', '1,2,3', '12 €uros 3'].forEach(text => assertTrue(Number.isNaN(read(text)), `« ${text} » est refusé`));
    });

    it('ce qui est lu dans Grist est nettoyé : JSON abîmé, autre financeur, montants non numériques écartés', function () {
      assertDeepEqual(G().cleanUbTotals('{"inn":{"2023":190000,"2024":"400000"},"idex":{"2025":10}}'), { inn: { 2023: 190000, 2024: 400000 }, idex: { 2025: 10 } });
      assertDeepEqual(G().cleanUbTotals('pas du json'), { inn: {}, idex: {} });
      assertDeepEqual(G().cleanUbTotals(''), { inn: {}, idex: {} });
      assertDeepEqual(G().cleanUbTotals({ inn: { 2023: 'x', 2024: null, 2025: '', '20x': 5, 2026: 0 }, autre: { 2023: 1 } }), { inn: { 2026: 0 }, idex: {} });
      assertEqual(G().hasUbTotals({ inn: {}, idex: {} }), false); assertEqual(G().hasUbTotals({ inn: {}, idex: { 2025: 0 } }), true, '0 est une saisie');
    });

    it('la comparaison donne, année par année, UB Invest − OPE et UB Invest − Projets ; le total ne porte que sur les années saisies ; « les deux » additionne', function () {
      const model = run();
      const cmp = G().compareUb(model, { inn: { 2023: 190000, 2024: 400000 }, idex: {} }, 'inn');
      const by = year => cmp.rows.find(row => row.year === year);
      assertEqual(cmp.rows.length, 5); assertEqual(cmp.entered, 2);
      assertEqual(by(2022).ub, null); assertEqual(by(2022).eo, null); assertEqual(by(2022).differs, false, 'rien saisi : rien à comparer');
      assertEqual(by(2023).eo, 0, 'UB Invest = OPE'); assertEqual(by(2023).ep, 40000, 'mais 40 000 de plus que Projets'); assertEqual(by(2023).differs, true);
      assertEqual(by(2024).eo, -20000); assertEqual(by(2024).ep, 20000);
      assertEqual(cmp.differing, 2);
      assertDeepEqual([cmp.total.ub, cmp.total.o, cmp.total.eo, cmp.total.p, cmp.total.ep], [590000, 610000, -20000, 530000, 60000]);
      const only2022 = G().compareUb(model, { inn: { 2022: 0 }, idex: {} }, 'inn');
      assertEqual(only2022.rows[0].eo, 0); assertEqual(only2022.rows[0].ep, null, '2022 : pas de total Projets'); assertEqual(only2022.differing, 0, '0 saisi et 0 calculé : concorde');
      assertEqual(G().compareUb(model, { inn: {}, idex: {} }, 'inn').total, null);
      const both = G().compareUb(model, { inn: { 2024: 100 }, idex: { 2024: 50, 2025: 5 } }, 'both');
      assertEqual(both.rows.find(row => row.year === 2024).ub, 150); assertEqual(both.rows.find(row => row.year === 2025).ub, 5, 'une seule saisie : elle compte seule'); assertEqual(both.rows.find(row => row.year === 2023).ub, null);
      assertEqual(G().compareUb(model, { inn: { 2024: 100 }, idex: { 2024: 50 } }, 'idex').rows.find(row => row.year === 2024).ub, 50, 'Idex lit ses propres saisies');
    });
  });

  describe('Page Contrôle de gestion — comparer à UB Invest (bulle du bandeau « Attribué »)', function () {
    const ubBtn = () => byId('cg-root').querySelector('[data-cg-ub-toggle]');
    const ubIn = year => (byId('cg-ub') ? byId('cg-ub').querySelector(`[data-cg-ub-input="${year}"]`) : null);
    const typeIn = (input, text) => { input.value = text; input.dispatchEvent(new Event('change', { bubbles: true })); };
    const rowOf = year => norm(byId('cg-ub').querySelector(`[data-cg-ub-year="${year}"]`).textContent);
    const prefsWrites = () => window.__TEST_CALLS__.filter(call => call.type === 'UpdateRecord' && call.table === 'Preferences_Widget');
    const openBubble = () => { click(ubBtn()); assertTrue(!!byId('cg-ub'), 'bulle ouverte'); };

    it('un bouton dans l\'en-tête du bloc « Attribué » (aucune ligne ajoutée) ouvre une bulle : une ligne par année, un champ libre pour le total d\'UB Invest', async function () {
      await loadPage();
      assertEqual(norm(ubBtn().textContent), 'Comparer à UB Invest');
      assertTrue(!!ubBtn().closest('.cg-grp-h') && !!ubBtn().closest('.cg-grp.is-cmp'), 'dans l\'en-tête du groupe de l\'attribué');
      assertEqual(byId('cg-ub'), null, 'fermée par défaut');
      assertEqual(ubBtn().getAttribute('aria-expanded'), 'false');
      openBubble();
      assertEqual(ubBtn().getAttribute('aria-expanded'), 'true');
      assertDeepEqual(Array.from(byId('cg-ub').querySelectorAll('[data-cg-ub-input]')).map(input => input.getAttribute('data-cg-ub-input')), ['2022', '2023', '2024', '2025', '2026']);
      assertIncludes(norm(byId('cg-ub').textContent), 'UB Invest (à saisir)');
      assertIncludes(norm(byId('cg-ub').textContent), 'InnovationS');
      assertIncludes(rowOf(2024), '420 000', 'le total OPE calculé de l\'année est déjà là');
      assertIncludes(rowOf(2024), '380 000', 'et le total Projets');
      assertTrue(Array.from(byId('cg-ub').querySelectorAll('input')).every(input => input.getAttribute('aria-label')), 'chaque champ est nommé');
      unloadPage();
    });

    it('saisir un total l\'enregistre, compare à l\'OPE et aux Projets sans redessiner le champ, et résume l\'état sur le bouton ; vider le champ retire la comparaison', async function () {
      await loadPage();
      openBubble();
      const input = ubIn(2023);
      typeIn(input, '190 000');
      assertEqual(P().getUbTotals().inn[2023], 190000);
      assertEqual(ubIn(2023), input, 'le champ n\'est pas recréé : on peut enchaîner avec Tab');
      assertEqual(input.value, '190 000');
      assertIncludes(rowOf(2023), '+40 000 €', 'UB Invest − Projets (150 000)');
      assertEqual(norm(ubBtn().textContent), 'UB Invest : 1 année en écart');
      assertTrue(ubBtn().classList.contains('is-diff'));
      typeIn(ubIn(2024), '400000,00 €');
      assertEqual(P().getUbTotals().inn[2024], 400000);
      assertIncludes(rowOf(2024), '−20 000 €', 'UB Invest − OPE');
      assertEqual(norm(ubBtn().textContent), 'UB Invest : 2 années en écart');
      assertIncludes(norm(byId('cg-ub').querySelector('[data-cg-ub-total]').textContent), '590 000', 'total des années saisies');
      typeIn(ubIn(2023), ''); typeIn(ubIn(2024), '');
      assertDeepEqual(P().getUbTotals().inn, {}, 'champ vidé = saisie retirée');
      assertEqual(norm(ubBtn().textContent), 'Comparer à UB Invest');
      typeIn(ubIn(2022), '0');
      assertEqual(P().getUbTotals().inn[2022], 0, '0 est une vraie saisie');
      assertEqual(norm(ubBtn().textContent), 'UB Invest : concorde');
      assertTrue(ubBtn().classList.contains('is-ok'));
      unloadPage();
    });

    it('un montant incompréhensible est signalé sur le champ et n\'est pas enregistré', async function () {
      await loadPage();
      openBubble();
      typeIn(ubIn(2025), '1 200 000');
      typeIn(ubIn(2025), 'beaucoup');
      assertTrue(ubIn(2025).classList.contains('is-bad')); assertEqual(ubIn(2025).getAttribute('aria-invalid'), 'true');
      assertIncludes(ubIn(2025).title, 'Montant non reconnu');
      assertEqual(P().getUbTotals().inn[2025], 1200000, 'la saisie précédente reste');
      ubIn(2025).dispatchEvent(new Event('input', { bubbles: true }));
      assertEqual(ubIn(2025).classList.contains('is-bad'), false, 'la marque disparaît dès qu\'on retape');
      unloadPage();
    });

    it('les totaux sont retenus par personne dans Preferences_Widget (Dash_ub_totaux), rien d\'autre n\'est écrit ; ils sont réappliqués à la réouverture', async function () {
      await loadPage();
      await window.loadKanbanUserPreferences();
      await window.loadDashboardUserPreferences();
      window.__TEST_CALLS__.length = 0;
      openBubble();
      typeIn(ubIn(2024), '400 000');
      await P().savePreferences();
      assertEqual(prefsWrites().slice(-1)[0].fields.Dash_ub_totaux, '{"inn":{"2024":400000},"idex":{}}');
      typeIn(ubIn(2024), '');
      await P().savePreferences();
      assertEqual(prefsWrites().slice(-1)[0].fields.Dash_ub_totaux, '', 'plus rien de saisi : colonne vide');
      typeIn(ubIn(2024), '400000');
      await P().savePreferences();
      const others = window.__TEST_CALLS__.filter(call => /^(Add|Update|Remove|BulkAdd|BulkUpdate)/.test(call.action || call.type || '') && call.table !== 'Preferences_Widget');
      assertEqual(others.length, 0, 'aucune donnée du projet n\'est touchée');
      window.__mockSetTable('Preferences_Widget', { id: [1], Email_utilisateur: [''], Dash_ub_totaux: ['{"inn":{"2024":400000},"idex":{"2025":10},"x":1}'] });
      try { localStorage.setItem('suiviProjetInnovationS:prefsRowId', '1'); } catch (err) { /* ignore */ }
      P().resetState(); P().resetPrefsRow();
      await window.loadDashboardUserPreferences();
      assertDeepEqual(P().getUbTotals(), { inn: { 2024: 400000 }, idex: { 2025: 10 } });
      unloadPage();
    });

    it('chaque financeur a ses propres saisies : la bascule du bandeau les échange sans fermer la bulle ; « Les deux » les additionne et ne les laisse pas modifier', async function () {
      await loadPage();
      P().setUbTotal('inn', 2024, 400000); P().setUbTotal('idex', 2025, 100);
      CG().refresh();
      openBubble();
      assertEqual(ubIn(2024).value, '400 000'); assertEqual(ubIn(2025).value, '');
      click(byId('cg-root').querySelector('[data-subnav-fin="idex"]'));
      assertTrue(!!byId('cg-ub'), 'la bulle reste ouverte');
      assertEqual(ubIn(2024).value, ''); assertEqual(ubIn(2025).value, '100'); assertIncludes(norm(byId('cg-ub').textContent), 'Idex');
      typeIn(ubIn(2026), '45 000');
      assertDeepEqual(P().getUbTotals().idex, { 2025: 100, 2026: 45000 }); assertDeepEqual(P().getUbTotals().inn, { 2024: 400000 });
      click(byId('cg-root').querySelector('[data-subnav-fin="both"]'));
      assertTrue(Array.from(byId('cg-ub').querySelectorAll('input')).every(input => input.disabled), 'en « les deux » on ne saisit pas');
      assertEqual(ubIn(2024).value, '400 000'); assertEqual(ubIn(2025).value, '100'); assertEqual(ubIn(2026).value, '45 000');
      assertIncludes(norm(byId('cg-ub').textContent), 'additionne');
      unloadPage();
    });

    it('Échap, « Fermer » et un clic ailleurs referment la bulle ; un clic sur une ligne du tableau la ferme ET ouvre la ligne', async function () {
      await loadPage();
      openBubble();
      ubIn(2024).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      assertEqual(byId('cg-ub'), null, 'Échap'); assertEqual(ubBtn().getAttribute('aria-expanded'), 'false');
      openBubble();
      click(byId('cg-ub').querySelector('[data-cg-ub-close]'));
      assertEqual(byId('cg-ub'), null, '« Fermer »');
      openBubble();
      click(ubBtn());
      assertEqual(byId('cg-ub'), null, 'le bouton rebascule');
      openBubble();
      const row = byId('cg-tbl').querySelector('tr.cg-main');
      click(row);
      assertEqual(byId('cg-ub'), null, 'clic ailleurs');
      assertEqual(row.getAttribute('aria-expanded'), 'true', 'la ligne cliquée s\'est bien ouverte');
      assertEqual(row.nextElementSibling.hidden, false);
      unloadPage();
    });

    it('sans montant UB Invest dans Lignes_OPE : pas de bouton (rien à comparer)', async function () {
      await loadPage({ Lignes_OPE: [{ id: 1, N_OPE: 'OPE-A' }] }, { noTable: true });
      assertEqual(ubBtn(), null);
      unloadPage();
    });
  });
  // Doublons de Projets (point 14, 07/12/2026) — Antoine : « pourquoi un onglet Doublons ? dans les outils existants » : une anomalie sur la ligne, « Fusionner… » sur place.
  describe('Page Contrôle de gestion — doublons de Projets sur la ligne de l\'OPE', function () {
    const schemaOf = rows => {
      const cols = { id: [], parentId: [], colId: [], type: [], widgetOptions: [], description: [] };
      Object.keys(columnar(rows)).filter(col => col !== 'id').forEach(col => { cols.id.push(cols.id.length + 1); cols.parentId.push(1); cols.colId.push(col); cols.type.push(col === 'Programme' ? 'Ref:Programmes' : (col === 'Ligne_OPE' ? 'RefList:Lignes_OPE' : (/^c20\d\d_/.test(col) ? 'Numeric' : 'Text'))); cols.widgetOptions.push(''); cols.description.push(''); });
      window.__mockSetTable('_grist_Tables', { id: [1, 2], tableId: ['Projets', 'Lignes_OPE'] });
      window.__mockSetTable('_grist_Tables_column', cols);
    };
    const withTwin = () => PROJETS().concat([proj(11, 'ALPHA', { Ligne_OPE: ['L', 1], c2024_M10_Fonctionnement: 150000, c2025_M30_Personnel: 150000 })]); // ALPHA existe deux fois, même OPE, mêmes montants
    const rowOfOpe = code => Array.from(byId('cg-tbl').querySelectorAll('tr.cg-main')).find(row => row.querySelector('.cg-code').textContent.includes(code));

    it('la barre n\'a pas d\'entrée « Doublons » ; la ligne de l\'OPE portée par deux fois le même projet a la pastille « Doublon », son détail dit avec qui, « Fusionner… » ouvre la fusion', async function () {
      window.DuplicatesUI._reset();
      schemaOf(withTwin());
      await loadPage({ Projets: withTwin(), Notifications: [], Historique_Suppressions: [] });
      schemaOf(withTwin()); // loadPage a remis un schéma vide : on remet celui du jeu d'essai avant la lecture des doublons
      window.DuplicatesUI._reset();
      try {
        CG().refresh();
        await waitFor(() => !!rowOfOpe('OPE-A') && !!rowOfOpe('OPE-A').querySelector('.dup-flag'), 'pastille « Doublon » sur la ligne OPE-A');
        assertEqual(Array.from(byId('cg-root').querySelectorAll('.cg-top [data-cg-view]')).map(button => button.getAttribute('data-cg-view')).join(','), 'montants,structure', 'aucune entrée « Doublons » dans la barre');
        assertEqual(norm(rowOfOpe('OPE-A').querySelector('.dup-flag').textContent), 'Doublon');
        assertEqual(rowOfOpe('OPE-B').querySelector('.dup-flag'), null, 'une OPE sans doublon n\'a pas de pastille');
        const row = rowOfOpe('OPE-A');
        click(row);
        const detail = row.nextElementSibling;
        const text = norm(detail.textContent);
        assertTrue(text.includes('Doublon') && text.includes('#11') && text.includes('#1'), text);
        const merge = detail.querySelector('[data-dup-open]');
        assertTrue(!!merge && norm(merge.textContent) === 'Fusionner…', 'bouton « Fusionner… » dans le détail');
        click(merge);
        await waitFor(() => !!document.querySelector('#dup-layer .dup-dlg'), 'fenêtre de fusion');
        assertTrue(norm(document.querySelector('#dup-layer .dup-dlg h3').textContent).includes('Fusionner ALPHA'));
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      } finally { document.querySelectorAll('#dup-layer').forEach(el => el.remove()); window.DuplicatesUI._reset(); unloadPage(); }
    });

    it('« Pas un doublon » dans le détail de la ligne : la pastille disparaît du contrôle sans ouvrir la fenêtre, le choix est retenu (historique, « écarté ») et se défait avec Ctrl+Z', async function () {
      window.DuplicatesUI._reset();
      schemaOf(withTwin());
      await loadPage({ Projets: withTwin(), Notifications: [], Historique_Suppressions: [] });
      schemaOf(withTwin());
      window.DuplicatesUI._reset();
      try {
        CG().refresh();
        await waitFor(() => !!rowOfOpe('OPE-A') && !!rowOfOpe('OPE-A').querySelector('.dup-flag'), 'pastille « Doublon » sur la ligne OPE-A');
        byId('view-controle-gestion').classList.remove('hidden'); // la page est à l'écran : c'est elle qui se redessine quand les doublons changent
        const row = rowOfOpe('OPE-A');
        click(row);
        const dismiss = row.nextElementSibling.querySelector('[data-dup-dismiss]');
        assertTrue(!!dismiss && norm(dismiss.textContent) === 'Pas un doublon', 'le bouton est dans le détail, à côté de « Fusionner… »');
        click(dismiss);
        await waitFor(() => !!rowOfOpe('OPE-A') && !rowOfOpe('OPE-A').querySelector('.dup-flag'), 'la pastille disparaît');
        assertEqual(document.querySelector('#dup-layer .dup-dlg'), null, 'aucune fenêtre');
        const history = await window.grist.docApi.fetchTable('Historique_Suppressions');
        assertEqual(history.Motif.join(','), 'écarté');
        assertEqual(JSON.parse(history.Modifs[0]).ids.slice().sort((a, b) => a - b).join(','), '1,11', 'pour ce groupe de lignes');
        assertFalse(!!(rowOfOpe('OPE-A').nextElementSibling && rowOfOpe('OPE-A').nextElementSibling.querySelector('[data-dup-open]')), 'plus de « Fusionner… »');
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
        await waitFor(() => !!rowOfOpe('OPE-A') && !!rowOfOpe('OPE-A').querySelector('.dup-flag'), 'Ctrl+Z ramène la pastille');
      } finally { document.querySelectorAll('#dup-layer').forEach(el => el.remove()); window.DuplicatesUI._reset(); unloadPage(); }
    });
  });
})();
