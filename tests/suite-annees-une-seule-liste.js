/**
 * Non-regression suite : UNE seule liste d'années pour tout le widget (audit approfondi du 15/12/2026, constat C2 : « 13 listes d'années écrites en dur, la plupart s'arrêtent à 2026, à 17 jours de 2027 »).
 * Règle générale testée : aucune page ne réécrit une liste d'années, toutes lisent js/core/program-years.js (`CoreYears`) ; une année de 2027 à 2030 est lue, comparée et affichée comme une
 * année de 2022 à 2026 ; l'année en cours vieillit seule (le 01/01/2027, 2027 n'est plus « à venir »). Données fictives.
 */
(function () {
  'use strict';

  const Y = () => window.CoreYears;
  const L = () => window.DashboardLogic;
  const PROGRAMMES = [{ id: 1, Programme: 'P1' }];
  const at = iso => new Date(iso);
  // « Aujourd'hui » est fixé pour la durée d'un essai, puis remis comme avant (la suite entière tourne à une date fixe : loader.js).
  const withToday = (iso, fn) => { const before = Y().setToday(at(iso)); try { return fn(); } finally { Y().setToday(before); } };

  describe('Années du widget — la source unique (CoreYears)', function () {
    it('le programme court de 2022 à 2030, sans trou ; l\'attribué d\'UB Invest couvre le programme entier ; le budget de la fiche projet est celui de ses colonnes (2023 à 2029)', function () {
      assertDeepEqual(Y().list(), [2022, 2023, 2024, 2025, 2026, 2027, 2028, 2029, 2030]);
      assertDeepEqual(Y().attribue(), Y().list(), 'chaque année du programme peut porter un « Attribué AAAA »');
      assertDeepEqual(Y().budget(), [2023, 2024, 2025, 2026, 2027, 2028, 2029]);
      assertDeepEqual(Y().compared(), Y().budget().filter(year => Y().attribue().includes(year)), 'comparées : présentes des deux côtés');
      assertDeepEqual(Y().columns('Attribue_'), ['Attribue_2022', 'Attribue_2023', 'Attribue_2024', 'Attribue_2025', 'Attribue_2026', 'Attribue_2027', 'Attribue_2028', 'Attribue_2029', 'Attribue_2030']);
      assertTrue(Y().budget().every(year => Y().list().includes(year)), 'un budget de fiche ne peut pas tomber hors du programme');
    });

    it('chaque lecture rend une copie : un appelant qui trie ou complète sa liste ne change jamais celle des autres', function () {
      ['list', 'attribue', 'budget', 'compared'].forEach(name => {
        const first = Y()[name](); first.push(1999); first.reverse();
        assertEqual(Y()[name]().includes(1999), false, name + ' : une copie');
      });
    });

    it('l\'année en cours est l\'année civile de PARIS, et les années à venir vieillissent seules : 31/12/2026 → 2027 à 2030 ; le 01/01/2027 à Paris → 2028 à 2030 ; 2030 → plus aucune', function () {
      assertDeepEqual(Y().future(at('2026-12-31T12:00:00Z')), [2027, 2028, 2029, 2030]);
      assertDeepEqual(Y().future(at('2026-12-31T22:59:00Z')), [2027, 2028, 2029, 2030], '23 h 59 à Paris : encore 2026');
      assertDeepEqual(Y().future(at('2026-12-31T23:00:00Z')), [2028, 2029, 2030], 'minuit à Paris (UTC+1) : déjà 2027, alors qu\'il est encore 2026 à Londres');
      assertDeepEqual(Y().future(at('2027-01-01T12:00:00Z')), [2028, 2029, 2030]);
      assertDeepEqual(Y().future(at('2030-06-01T12:00:00Z')), []);
      assertEqual(Y().current(at('2027-07-14T10:00:00Z')), 2027);
    });

    it('« aujourd\'hui » se fixe pour un essai et se remet : setToday rend la valeur d\'avant', function () {
      const year0 = Y().current();
      const before = Y().setToday(at('2029-02-01T12:00:00Z'));
      try { assertEqual(Y().current(), 2029); assertDeepEqual(Y().future(), [2030]); }
      finally { Y().setToday(before); }
      assertEqual(Y().current(), year0, 'remis comme avant');
    });
  });

  describe('Années du widget — les pages lisent la source unique, et une année de 2027 à 2030 se lit comme les autres', function () {
    it('le Dashboard, l\'alerte de contrôle, le Contrôle de gestion et la comparaison des structures portent les listes de CoreYears, pas des copies', function () {
      assertDeepEqual(L().YEARS, Y().list(), 'puces d\'années du Dashboard');
      assertDeepEqual(L().OPE_YEARS, Y().attribue(), 'Attribué AAAA lu par le Dashboard et le Contrôle');
      assertDeepEqual(L().BUDGET_YEARS, Y().budget(), 'budget saisi dans la fiche projet');
      assertDeepEqual(window.ControlGestionLogic.PROJECT_YEARS, Y().compared(), 'années comparées du Contrôle de gestion');
      assertDeepEqual(window.OpeControlLogic.COMPARED_YEARS, Y().compared(), 'années comparées de l\'alerte « OPE différentes »');
    });

    it('un « Attribué 2027 » d\'UB Invest est lu : par OPE et par financeur (Dashboard), il compte dans le périmètre quand 2027 est cochée, jamais « Sans année »', function () {
      const rows = [{ id: 1, N_OPE: 'OPE-2027-0001', Financeur: 'InnovationS', Montant_attribue: 100000, Attribue_2026: 40000, Attribue_2027: 60000, Projet: 'ALPHA', Lot: '2026-12-10T09:00:00Z', Ligne_budgetaire: 'CRB / SO' }];
      const split = L().financeurSplit(rows), item = split.get('OPE-2027-0001')[0];
      assertEqual(item.years[2027], 60000, 'l\'année 2027 de l\'export est lue');
      assertEqual(item.years[2026], 40000);
      const dataset = L().buildDataset({ projets: [{ id: 1, Acronyme: 'ALPHA', Projet: 'ALPHA', Programme: 1, Statut_operationnel_projet: 'en cours', Ligne_OPE: ['L', 1] }], programmes: PROGRAMMES, lignes: [{ id: 1, N_OPE: 'OPE-2027-0001', Montant_attribue: 100000, Attribue_2026: 40000, Attribue_2027: 60000, Bailleur: ['L', 'InnovationS'] }], depenses: [] });
      assertEqual(dataset.projects[0].opes[0].lines[0].attYears[2027], 60000, 'la ligne OPE de Grist porte aussi son 2027');
      const only2027 = L().reconcileAttribue(dataset, split, { years: [2027] });
      assertEqual(only2027.ub, 60000, 'UB Invest dans le périmètre « 2027 » : 60 000 (avant : 0, rangé « Sans année »)');
      assertEqual(only2027.outside.annees, 40000, 'ce qui est hors du périmètre : 2026');
      assertTrue(only2027.exact, 'la décomposition reste exacte');
    });

    it('le Contrôle de gestion compare une année de 2027 des deux côtés : la fiche projet (budget 2027) et UB Invest (Attribue_2027)', function () {
      const lignes = [{ id: 1, N_OPE: 'OPE-2027-0001', Montant_attribue: 100000, Attribue_2026: 40000, Attribue_2027: 60000, Date_maj_conso: 1, Consomme_AE: 0, totalCPConsomme: 0, Disponible_AE: 0, Disponible_CP: 0 }];
      const projets = [{ id: 1, Acronyme: 'ALPHA', Projet: 'ALPHA', Programme: 1, Statut_operationnel_projet: 'en cours', Ligne_OPE: ['L', 1], c2026_M10_Fonctionnement: 40000, c2027_M10_Fonctionnement: 50000 }];
      const dataset = L().buildDataset({ projets, programmes: PROGRAMMES, lignes, depenses: [] });
      const result = window.ControlGestionLogic.compute({ dataset, lignes, grands: [], depenses: [], financeurs: null, installes: L().installeSplit([]), noOpe: [], bailleur: {} });
      const unit = result.units.find(item => item.codes.includes('OPE-2027-0001'));
      assertEqual(unit.yearsO[2027], 60000, 'UB Invest, 2027');
      assertEqual(unit.yearsP[2027], 50000, 'fiche projet, 2027 (avant : jamais lue, rangée dans « Reste »)');
      assertEqual(result.totals.years[2027].o, 60000); assertEqual(result.totals.years[2027].p, 50000);
      assertEqual(result.totals.years[2030].p, null, '2030 n\'a pas de colonne de budget dans la fiche : rien à comparer, jamais un 0');
    });

    it('le Dashboard s\'ouvre sur les années ÉCOULÉES et l\'année en cours, jamais sur celles à venir : au 17/12/2026, 2022 à 2026 ; au 01/01/2027, 2027 s\'y ajoute seule', function () {
      const dataset = L().buildDataset({ projets: [{ id: 1, Acronyme: 'ALPHA', Projet: 'ALPHA', Programme: 1, Statut_operationnel_projet: 'en cours' }], programmes: PROGRAMMES, lignes: [], depenses: [] });
      const opened = iso => withToday(iso, () => L().scopeOf(dataset, {}).selYears.filter(year => year !== L().NO_YEAR));
      assertDeepEqual(opened('2026-12-17T12:00:00Z'), [2022, 2023, 2024, 2025, 2026]);
      assertDeepEqual(opened('2027-01-01T12:00:00Z'), [2022, 2023, 2024, 2025, 2026, 2027], 'le 01/01/2027, l\'année en cours est cochée sans que personne ne touche au code');
      assertDeepEqual(opened('2028-05-01T12:00:00Z'), [2022, 2023, 2024, 2025, 2026, 2027, 2028]);
      assertDeepEqual(withToday('2027-03-01T12:00:00Z', () => L().futureYears()), [2028, 2029, 2030]);
    });
  });

  // Le balayage : aucun fichier du widget ne réécrit une liste d'années. Les exceptions sont de DEUX sortes, dites une par une : le schéma de Projets (colonnes d'OPE 2 à 4, formules d'origine), et les fichiers du fil
  // Imports, migrés par lui (il retire alors sa ligne d'ici).
  const EXCEPTIONS = {
    'js/core/program-years.js': 'la source unique',
    'js/core/ope-totals.js': 'schéma de Projets : formules d\'origine Total_2026/27/28',
    'js/core/project-opes.js': 'schéma de Projets : colonnes des OPE 2 à 4 (2026 à 2029)',
    'js/pages/redaction-variables.js': 'schéma de Projets : mêmes colonnes d\'OPE 2 à 4, pour les variables de rédaction',
    'js/pages/import-historique-logic.js': 'fil Imports : à migrer (CoreYears.columns(\'Attribue_\'))',
    'js/pages/import-lots-logic.js': 'fil Imports : à migrer (comparaison d\'un envoi à l\'autre)'
  };
  const codeOf = text => text.split('\n').map(row => row.trim()).filter(row => row && !row.startsWith('//') && !row.startsWith('*') && !row.startsWith('/*')).map(row => row.replace(/\s\/\/.*$/, '')).join('\n');
  const YEAR = '20(?:2[2-9]|30)';
  const LISTS = [
    new RegExp(`\\b${YEAR}\\s*,\\s*${YEAR}\\s*,\\s*${YEAR}\\b`),                                   // [2023, 2024, 2025]
    new RegExp(`['"\`]Attribue_${YEAR}['"\`]\\s*,\\s*['"\`]Attribue_${YEAR}['"\`]`),                 // ['Attribue_2025', 'Attribue_2026']
    new RegExp(`\\[\\s*['"\`]Attribue_${YEAR}['"\`][^\\]]*\\]\\s*,\\s*\\[\\s*['"\`]Attribue_${YEAR}`) // [['Attribue_2025', …], ['Attribue_2026', …]]
  ];

  describe('Années du widget — balayage : aucune page ne garde sa propre liste d\'années', function () {
    it('aucun fichier du widget n\'écrit de liste d\'années (trois années de suite ou plus, ou des colonnes « Attribue_AAAA » l\'une après l\'autre) hors des exceptions dites une par une', async function () {
      const html = await (await fetch('../index.html', { cache: 'no-store' })).text();
      const files = Array.from(new Set((html.match(/src="js\/[^"?]+\.js/g) || []).map(src => src.slice(5))));
      assertTrue(files.length > 80, `${files.length} fichiers lus`);
      const copies = [];
      for (const file of files) {
        const code = codeOf(await (await fetch('../' + file, { cache: 'no-store' })).text());
        if (LISTS.some(pattern => pattern.test(code)) && !EXCEPTIONS[file]) copies.push(file);
      }
      assertDeepEqual(copies, [], 'ces fichiers écrivent leur propre liste d\'années : lire CoreYears (list, attribue, budget, compared, columns)');
    });

    it('chaque exception est utile : un fichier listé qui n\'écrit plus de liste doit être retiré d\'ici (la liste des exceptions ne grossit pas en silence)', async function () {
      const idle = [];
      for (const file of Object.keys(EXCEPTIONS)) {
        if (file === 'js/core/program-years.js') continue;
        const code = codeOf(await (await fetch('../' + file, { cache: 'no-store' })).text());
        if (!LISTS.some(pattern => pattern.test(code))) idle.push(file);
      }
      assertDeepEqual(idle, [], 'ces fichiers n\'ont plus de liste en dur : les retirer des exceptions');
    });

    it('le balayage reconnaît bien ce qu\'il cherche (preuve par le contre-exemple)', function () {
      const bad = ['const YEARS = [2023, 2024, 2025, 2026];', "const A = ['Attribue_2025', 'Attribue_2026'];", "[['Attribue_2025', 'Attribué 2025', 'n'], ['Attribue_2026', 'Attribué 2026', 'n']]"];
      bad.forEach(line => assertTrue(LISTS.some(pattern => pattern.test(codeOf(line))), 'repéré : ' + line));
      const fine = ['const year = 2026;', 'const range = [2026, 2027];', '// [2022, 2023, 2024]', "const col = `Attribue_${year}`;", 'const d = new Date(2026, 11, 4);'];
      fine.forEach(line => assertFalse(LISTS.some(pattern => pattern.test(codeOf(line))), 'laissé : ' + line));
    });
  });
})();
