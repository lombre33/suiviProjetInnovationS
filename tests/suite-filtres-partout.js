/**
 * Non-regression suite : les filtres valent PARTOUT — 08/12/2026.
 *
 * Antoine (08/12, 14:20) : « les filtres valent PARTOUT, si en plus tu les appliques à la carte, une ligne sur deux… ». Règle absolue : années, financeur, programme, statut et recherche s'appliquent à CHAQUE chiffre,
 * total, panneau et pastille des vues Finance ; un chiffre hors filtres est dit « hors filtres » à côté, jamais mis à la place.
 *
 * Garde-fous généraux (pas seulement le cas signalé) :
 *   1. UNE seule lecture du filtre Financeur (`DashboardLogic.financeurScope`) et UN seul périmètre de liste (`DashboardLogic.scopeOf`) : aucun autre fichier ne recopie la règle ;
 *   2. sous chaque combinaison d'années × financeur × filtres de liste, tout total affiché du Dashboard est la somme des lignes qui sont sous les yeux (liste, programmes, axes, graphiques, lignes de l'année) ;
 *   3. les alertes suivent le financeur ET les filtres de liste (une alerte « hors filtres » n'est ni listée ni comptée) ;
 *   4. le contrôle des montants ne liste ni ne compte une OPE d'un autre financeur que celui choisi, et son total est la somme de ses lignes.
 * Le rapprochement avec UB Invest a ses propres tests généraux (suite-dashboard-rapprochement.js : « le même périmètre que le total affiché »).
 */
(function () {
  'use strict';

  const L = () => window.DashboardLogic;
  const PROGS = [{ id: 1, Programme: 'Programme fictif' }, { id: 2, Programme: 'Autre programme' }];
  const project = (id, acr, extra) => Object.assign({ id, Acronyme: acr, Projet: acr, Programme: 1, Statut_operationnel_projet: 'en cours' }, extra);
  const line = (id, code, extra) => Object.assign({ id, N_OPE: code, totalCPConsomme: 0, Montant_attribue: 0, Bailleur: ['L', 'InnovationS'] }, extra);

  describe('Les filtres valent partout — une seule lecture, des totaux qui recoupent ce qu\'on voit', function () {
    // ---------------------------------------------------------------------------------------------------------------------
    it('général : la règle du filtre Financeur n\'est écrite qu\'à un seul endroit (DashboardLogic.financeurScope) ; aucun autre fichier du widget ne la recopie', async function () {
      const html = await (await fetch('../index.html', { cache: 'no-store' })).text();
      const files = Array.from(new Set((html.match(/src="js\/[^"?]+\.js/g) || []).map(src => src.slice(5))));
      assertTrue(files.length > 40, `${files.length} fichiers lus`);
      const copies = [];
      for (const file of files) {
        if (file === 'js/pages/dashboard-logic.js') continue;
        const code = (await (await fetch('../' + file, { cache: 'no-store' })).text()).split('\n').filter(row => !row.trim().startsWith('//') && !row.trim().startsWith('*')).join('\n');
        if (/\?\s*includeInn\s*:\s*includeIdx/.test(code) || /const\s+finClassOf\s*=/.test(code) || /===\s*'both'\s*\|\|\s*\w+\(name\)\s*===\s*finMode/.test(code)) copies.push(file);
      }
      assertDeepEqual(copies, [], 'ces fichiers recopient la règle du filtre Financeur : appeler DashboardLogic.financeurScope');
      // Et la fonction elle-même : modes, classes, aucun financeur « jamais ».
      const both = L().financeurScope('both'), inn = L().financeurScope('inn'), idex = L().financeurScope('idex'), none = L().financeurScope({ innovations: false, idex: false });
      assertDeepEqual([both.keeps('inn'), both.keeps('idx'), inn.keeps('inn'), inn.keeps('idx'), idex.keeps('inn'), idex.keeps('idx')], [true, true, true, false, false, true]);
      assertEqual(none.mode, 'inn', 'les deux décochés = InnovationS, jamais aucun financeur');
      assertTrue(L().financeurScope(undefined).keeps('idx') && L().financeurScope(undefined).counted({ bailleur: 'IdEx' }), 'sans choix, tout est compté');
      assertTrue(inn.counted({ bailleur: 'InnovationS' }) && inn.counted({ bailleur: '' }) && !inn.counted({ bailleur: 'IdEx' }), 'un bailleur vide compte comme InnovationS');
    });

    // ---------------------------------------------------------------------------------------------------------------------
    const world = () => {
      const projets = [
        project(1, 'ALPHA', { Ligne_OPE: ['L', 1] }), project(2, 'BETA', { Ligne_OPE: ['L', 2], Programme: 2, Statut_operationnel_projet: 'terminé' }),
        project(3, 'GAMMA', { c2026_M10_Fonctionnement: 800 }), project(4, 'DELTA', { Ligne_OPE: ['L', 4], Programme: 2 }),
        project(5, 'EPSILON', { Ligne_OPE: ['L', 5, 6], Programme: 2, Projet_Parent_le_cas_echeant_: 4, Type_projet: 'reattribution' })
      ];
      const lignes = [
        line(1, 'OPE-A', { Montant_attribue: 10000, Attribue_2024: 4000, Attribue_2025: 6000, Bailleur: ['L', 'InnovationS', 'IdEx'], totalCPConsomme: 3000 }),
        line(2, 'OPE-B', { Montant_attribue: 6000, Attribue_2023: 6000, Bailleur: ['L', 'IdEx'], totalCPConsomme: 2500 }),
        line(4, 'OPE-D', { Montant_attribue: 9000, Attribue_2026: 9000, totalCPConsomme: 1200 }),
        line(5, 'OPE-E', { Montant_attribue: 3000, Attribue_2026: 3000, Bailleur: ['L', 'IdEx'] }), line(6, 'OPE-F', { Montant_attribue: 1000, Attribue_2025: 1000 })
      ];
      return L().buildDataset({ projets, programmes: PROGS, lignes, depenses: [] });
    };
    const YEARS_SETS = () => [undefined, [2025], [2024, 2025], [2026], [2022, 2023, 2024, 2025, 2026, 2027, 2028, 2029, 2030, L().NO_YEAR], [L().NO_YEAR]];
    const FIN_SETS = [{}, { innovations: false, idex: true }, { innovations: true, idex: true }];
    const LIST_SETS = [{}, { programmes: ['Autre programme'] }, { statuts: ['terminé'] }, { search: 'alpha' }, { programmes: ['Programme fictif'], search: 'zzz' }, { search: 'delta' }];
    const states = () => YEARS_SETS().flatMap(years => FIN_SETS.flatMap(fin => LIST_SETS.map(list => Object.assign({ years }, fin, list))));
    const eq = (a, b, what, state) => assertTrue(Math.abs(a - b) <= 0.005, `${JSON.stringify(state)} : ${what} (${a} ≠ ${b})`);
    const add = (list, key) => list.reduce((sum, item) => sum + (item[key] || 0), 0);

    it('général : sous chaque combinaison d\'années × financeur × filtres de liste, chaque total affiché du Dashboard est la somme des lignes sous les yeux (total, programmes, axes, graphiques, lignes de l\'année)', function () {
      const dataset = world();
      let checked = 0;
      states().forEach(state => {
        const m = L().compute(dataset, state);
        eq(m.kpi.att, add(m.rows, 'att'), 'Total attribué = somme des lignes (projet × année)', state);
        eq(m.kpi.cons, add(m.rows, 'cons'), 'Total consommé = somme des lignes', state);
        eq(m.kpi.att, add(m.groups, 'att'), 'Total attribué = somme des programmes', state);
        eq(m.kpi.cons, add(m.groups, 'cons'), 'Total consommé = somme des programmes', state);
        m.groups.forEach(group => eq(group.att, group.projects.reduce((sum, entry) => sum + entry.att, 0), `programme « ${group.programme} » = somme de ses projets`, state));
        eq(m.kpi.att, add(m.chartA.items, 'att'), 'graphique des années = Total attribué', state);
        eq(m.kpi.att, add(m.chartB.items, 'att'), 'graphique des programmes = Total attribué', state);
        if (m.axeAvailable) eq(m.kpi.att, add(m.axeGroups, 'att'), 'axes = Total attribué', state);
        // Chaque projet affiché ne compte que ses OPE du financeur choisi.
        const fin = L().financeurScope({ innovations: state.innovations, idex: state.idex });
        m.groups.forEach(group => group.projects.forEach(entry => [entry].concat(entry.kids || []).forEach(own => own.opes.forEach(ope => assertTrue(fin.counted(ope), `${JSON.stringify(state)} : ${ope.code || ope.key} (${ope.bailleur}) affichée sous un autre financeur`)))));
        checked += 1;
      });
      assertTrue(checked >= 100, `${checked} combinaisons`);
    });

    it('le périmètre de liste est LE MÊME partout : les projets de la liste sont exactement ceux de `scopeOf(...).passes` (jamais une recherche lue autrement ailleurs)', function () {
      const dataset = world();
      states().forEach(state => {
        const m = L().compute(dataset, state), scope = L().scopeOf(dataset, state);
        const listed = new Set(m.groups.flatMap(group => group.projects.flatMap(entry => [entry].concat(entry.kids || []))).map(entry => entry.project.id));
        listed.forEach(id => assertTrue(scope.passes(dataset.projects.find(project => project.id === id)), `${JSON.stringify(state)} : projet ${id} listé alors qu'il ne passe pas les filtres de liste`));
      });
    });

    // ---------------------------------------------------------------------------------------------------------------------
    it('les alertes suivent le financeur ET les filtres de liste : une alerte hors filtres n\'est ni listée ni comptée', function () {
      const A = window.AlertsLogic;
      assertTrue(!!A, 'AlertsLogic chargé');
      // Trois projets « en cours » avec un budget et sans ligne OPE : alerte « OPE à compléter » ; deux dans un programme, un dans l'autre.
      const projets = [project(1, 'AAA', { c2026_M10_Fonctionnement: 5000 }), project(2, 'BBB', { c2026_M10_Fonctionnement: 7000, Programme: 2 }), project(3, 'CCC', { c2026_M10_Fonctionnement: 9000, Programme: 2 })];
      const dataset = L().buildDataset({ projets, programmes: PROGS, lignes: [], depenses: [] });
      const base = A.compute(dataset, { today: '2026-12-08' });
      const all = new Set(base.ope.items.map(item => item.project.acronyme));
      assertTrue(all.size >= 2, 'garde-fou : ces projets alertent sans filtre : ' + Array.from(all).join(','));
      [{ programmes: ['Autre programme'] }, { search: 'aaa' }, { statuts: ['terminé'] }, {}].forEach(list => {
        const state = Object.assign({}, list);
        const passes = L().scopeOf(dataset, state).passes;
        const result = A.compute(dataset, { today: '2026-12-08', passes });
        const shown = result.ope.items.map(item => item.project.acronyme).sort(), expected = Array.from(all).filter(name => passes(dataset.projects.find(project => project.acronyme === name))).sort();
        assertDeepEqual(shown, expected, `${JSON.stringify(list)} : les alertes sont celles des projets qui passent les filtres`);
        assertEqual(result.counts.total, new Set(result.ope.items.concat(result.ech.items, result.conso.items).map(item => item.project.id)).size, 'le total compte ce qui est listé');
      });
    });

    // ---------------------------------------------------------------------------------------------------------------------
    it('le contrôle des montants ne liste ni ne compte une OPE d\'un autre financeur que celui choisi, et son total est la somme de ses lignes', function () {
      const G = window.ControlGestionLogic;
      assertTrue(!!G, 'ControlGestionLogic chargé');
      const dataset = world();
      const lignes = [
        line(1, 'OPE-A', { Montant_attribue: 10000, Bailleur: ['L', 'InnovationS'], totalCPConsomme: 1 }), line(2, 'OPE-B', { Montant_attribue: 6000, Bailleur: ['L', 'IdEx'], totalCPConsomme: 1 }),
        line(4, 'OPE-D', { Montant_attribue: 9000, Bailleur: ['L', 'InnovationS'], totalCPConsomme: 1 }), line(5, 'OPE-E', { Montant_attribue: 3000, Bailleur: ['L', 'IdEx'], totalCPConsomme: 1 })
      ];
      FIN_SETS.forEach(fin => {
        const view = { innovations: fin.innovations, idex: fin.idex };
        const result = G.compute({ dataset: L().buildDataset({ projets: dataset.projects.map(item => item.row), programmes: PROGS, lignes, depenses: [] }), lignes, grands: [], depenses: [], financeurs: null, bailleur: view });
        if (!result.available) return;
        const scope = L().financeurScope(view);
        result.units.forEach(unit => assertTrue(scope.counted({ bailleur: unit.bailleur }), `${JSON.stringify(fin)} : ${unit.codes.join(',')} (${unit.bailleur}) listée sous un autre financeur`));
        eq(result.totals.attO, add(result.units, 'attO'), 'total « déclaré UB Invest » = somme des lignes listées', fin);
      });
    });
  });
})();
