/**
 * Non-regression suite : reversement par OPE (demande d'Antoine du 07/12/2026) — qui a quelle OPE, quelle part de l'OPE est reversée, et les tranches de versement.
 *
 * Antoine : « quand il y a une convention de reversement, indiquer sous « Installée chez » le % du montant qui sera reversé chez le partenaire et le ou les partenaires ;
 * avec plusieurs OPE, dire qui a quelle OPE ». Vérifié le 07/12 : les partenaires, leurs montants et leurs signatures de `Projets` ne se reconnaissent que par la position ;
 * seule `Lignes_OPE.Reverse_a` (une Structure, écrite par l'import) nomme un destinataire. Retour d'Antoine (07/12, 14h) : le lien se range SUR LA LIGNE OPE
 * (« une colonne reversé à, et plusieurs colonnes si plusieurs cas »), c'est un Établissement parmi les partenaires de la convention du projet, une OPE = un partenaire par défaut ;
 * les tranches de versement (70 % puis 30 % au-delà de 20 000 €) ont aussi leurs colonnes dans la table des OPE (montant + date).
 *
 * Ce fichier couvre js/core/ope-reversement.js (colonnes de Lignes_OPE, lecture et écriture d'une ligne, tranches, calcul du % et du partage, lecture `targetsOf` pour la page OPE).
 * Données fictives.
 */
(function () {
  'use strict';

  const R = () => window.OpeReversement;
  const O = () => window.CoreOpes;
  const near = (actual, expected, msg) => assertTrue(Math.abs(actual - expected) < 1e-9, `${msg || ''} : ${actual} au lieu de ${expected}`);

  // Une ligne de Projets : OPE 1 = 100 000 € dont 80 000 € de Fonctionnement ; OPE 2 = 60 000 € dont 45 000 € de Fonctionnement. Les partenaires ne sont plus dans cette ligne.
  const project = extra => Object.assign({
    id: 1, Acronyme: 'TLN', Convention_de_reversement: true,
    Partenaire_s_convention_reversement: ['L', 1, 2], Convention_montant_partenaire_1: 80000, Convention_montant_partenaire_2: 30000,
    Ligne_OPE: ['L', 11], c2026_M10_Fonctionnement: 60000, c2027_M10_Fonctionnement: 20000, c2026_M20_Investissement: 20000,
    Ligne_OPE_2: ['L', 12], c2026_M10_Fonctionnement_2: 35000, c2027_M10_Fonctionnement_2: 10000, c2026_M20_Investissement_2: 5000, c2026_M30_Personnel_2: 10000
  }, extra);
  const singleOpe = () => project({ Ligne_OPE_2: ['L'], c2026_M10_Fonctionnement_2: 0, c2027_M10_Fonctionnement_2: 0, c2026_M20_Investissement_2: 0, c2026_M30_Personnel_2: 0 });
  const line = (id, extra) => Object.assign({ id, N_OPE: `OPE-${id}` }, extra);

  describe('Reversement par OPE — colonnes de la ligne OPE créées par le widget (js/core/ope-reversement.js)', function () {
    it('une colonne par partenaire (deux au plus) et quatre colonnes de tranches, toutes dans Lignes_OPE et à part de l\'import UB Invest', function () {
      assertDeepEqual(R().PARTNER_COLUMNS, ['Reverse_a_partenaire', 'Reverse_a_partenaire_2']);
      assertDeepEqual(R().AMOUNT_COLUMNS, ['Reversement_tranche_1_montant', 'Reversement_tranche_2_montant']);
      assertDeepEqual(R().DATE_COLUMNS, ['Reversement_tranche_1_date', 'Reversement_tranche_2_date']);
      assertEqual(R().COLUMNS.length, 6);
      assertEqual(R().LINE_TABLE, 'Lignes_OPE');
      assertEqual(R().COLUMNS.filter(col => col === 'Reverse_a').length, 0, 'Reverse_a (la Structure écrite par l\'import) n\'est pas touchée');
      const importOwned = ['Montant_attribue', 'Consomme_AE', 'totalCPConsomme', 'Attribue_2026', 'Disponible_2026', 'Reverse_a'];
      assertTrue(R().COLUMNS.every(col => !importOwned.includes(col)), 'aucune colonne que l\'import écrit');
      assertEqual(R().column(1), 'Reverse_a_partenaire');
      assertEqual(R().column(2), 'Reverse_a_partenaire_2');
    });

    it('définitions : références vers Établissements (jamais du texte) affichées par leur Acronyme, montants Numeric, dates Date, toutes saisies (jamais calculées) avec leur bulle', function () {
      const defs = R().columnDefinitions();
      assertEqual(defs.length, 6);
      defs.slice(0, 2).forEach(def => {
        assertEqual(def.type, 'Ref:Etablissements', `${def.id} : une référence`);
        assertDeepEqual(def.display, { column: 'Acronyme' }, `${def.id} : sans colonne affichée, Grist montrerait des numéros de ligne`);
        assertEqual(def.description, R().HELP);
      });
      defs.slice(2, 4).forEach(def => assertEqual(def.type, 'Numeric', def.id));
      defs.slice(4).forEach(def => assertEqual(def.type, 'Date', def.id));
      defs.slice(2).forEach(def => assertEqual(def.description, R().HELP_TRANCHES));
      assertTrue(defs.every(def => def.isFormula === false), 'le widget les écrit : jamais une colonne calculée');
      assertIncludes(R().HELP, 'onglet Convention');
      assertIncludes(R().HELP, 'total de l\'OPE');
      assertIncludes(R().HELP_TRANCHES, '70 %');
      assertIncludes(R().HELP_TRANCHES, '20 000');
    });

    it('la Description qu\'Antoine a écrite dans Grist pour une colonne est reprise ; à défaut, la bulle du widget', function () {
      const describe = col => (col === 'Reverse_a_partenaire' ? 'Ma description' : '');
      const defs = R().columnDefinitions(describe);
      assertEqual(defs[0].description, 'Ma description');
      assertEqual(defs[1].description, R().HELP);
    });

    it('seules les colonnes manquantes sont à créer, et seulement celles qu\'on demande', function () {
      assertEqual(R().missingColumns(new Set()).length, 6);
      assertEqual(R().missingColumns(new Set(['Reverse_a_partenaire', 'Reversement_tranche_1_date'])).length, 4);
      assertEqual(R().missingColumns(new Set(R().COLUMNS)).length, 0, 'rien à créer quand tout existe');
      assertDeepEqual(R().missingColumns(new Set(), null, ['Reverse_a_partenaire']).map(def => def.id), ['Reverse_a_partenaire'], 'un seul partenaire : une seule colonne');
    });
  });

  describe('Reversement par OPE — lire et écrire une ligne OPE', function () {
    it('lecture : les établissements des deux colonnes, dans l\'ordre, sans doublon ni vide ; colonnes absentes = personne', function () {
      assertDeepEqual(R().read(line(11, { Reverse_a_partenaire: 1 })), [1]);
      assertDeepEqual(R().read(line(11, { Reverse_a_partenaire: 2, Reverse_a_partenaire_2: 1 })), [2, 1]);
      assertDeepEqual(R().read(line(11, { Reverse_a_partenaire: 1, Reverse_a_partenaire_2: 1 })), [1], 'le même établissement deux fois : une seule');
      assertDeepEqual(R().read(line(11, { Reverse_a_partenaire: 0, Reverse_a_partenaire_2: 2 })), [2]);
      assertDeepEqual(R().read(line(11)), []);
      assertDeepEqual(R().read(null), []);
      assertDeepEqual(R().read(line(11, { Reverse_a_partenaire: { id: 1, Acronyme: 'UBX' } })), [1], 'une référence lue comme objet');
    });

    it('écriture : toujours les deux colonnes (celle qui n\'est plus utilisée est vidée), jamais plus de deux établissements', function () {
      assertDeepEqual(R().partnerValues([1]), { Reverse_a_partenaire: 1, Reverse_a_partenaire_2: 0 });
      assertDeepEqual(R().partnerValues([2, 1]), { Reverse_a_partenaire: 2, Reverse_a_partenaire_2: 1 });
      assertDeepEqual(R().partnerValues([]), { Reverse_a_partenaire: 0, Reverse_a_partenaire_2: 0 }, 'plus de partenaire : les deux colonnes vidées');
      assertDeepEqual(R().partnerValues([1, 1, 2, 3]), { Reverse_a_partenaire: 1, Reverse_a_partenaire_2: 2 });
    });

    it('tranches lues sur la ligne : montant (null = non stocké, la règle le propose) et date ISO ; toujours deux entrées', function () {
      const seconds = Date.UTC(2027, 2, 15) / 1000;
      assertDeepEqual(R().readTranches(line(11, { Reversement_tranche_1_montant: 56000, Reversement_tranche_1_date: seconds })),
        [{ amount: 56000, date: '2027-03-15' }, { amount: null, date: '' }]);
      assertDeepEqual(R().readTranches(line(11)), [{ amount: null, date: '' }, { amount: null, date: '' }]);
      assertDeepEqual(R().readTranches(line(11, { Reversement_tranche_2_montant: 0 }))[1], { amount: 0, date: '' }, 'un 0 saisi est un montant');
      assertDeepEqual(R().readTranches(line(11, { Reversement_tranche_1_montant: '', Reversement_tranche_1_date: 0 }))[0], { amount: null, date: '' });
      assertDeepEqual(R().readTranches(null), [{ amount: null, date: '' }, { amount: null, date: '' }]);
    });

    it('tranches écrites : le montant n\'est gardé que s\'il est corrigé ou si la tranche est versée (date) ; sinon la colonne est vidée', function () {
      const toSeconds = iso => Date.parse(`${iso}T00:00:00Z`) / 1000;
      const rules = [56000, 24000];
      assertDeepEqual(R().trancheValues([{ amount: null, date: '' }, { amount: null, date: '' }], rules, toSeconds),
        { Reversement_tranche_1_montant: null, Reversement_tranche_1_date: null, Reversement_tranche_2_montant: null, Reversement_tranche_2_date: null }, 'rien de saisi : rien de stocké');
      assertEqual(R().trancheValues([{ amount: 50000, date: '' }, { amount: null, date: '' }], rules, toSeconds).Reversement_tranche_1_montant, 50000, 'montant corrigé : stocké');
      assertEqual(R().trancheValues([{ amount: 56000, date: '' }, { amount: null, date: '' }], rules, toSeconds).Reversement_tranche_1_montant, null, 'saisi à l\'identique de la règle : pas un montant corrigé');
      const paid = R().trancheValues([{ amount: null, date: '2027-03-15' }, { amount: null, date: '' }], rules, toSeconds);
      assertEqual(paid.Reversement_tranche_1_montant, 56000, 'tranche versée : le montant de la règle est figé');
      assertEqual(paid.Reversement_tranche_1_date, toSeconds('2027-03-15'));
      assertEqual(paid.Reversement_tranche_2_date, null);
      assertEqual(R().trancheValues([{ amount: 8641.9694, date: '2027-03-15' }], [8641.969], toSeconds).Reversement_tranche_1_montant, 8641.97, 'arrondi au centime');
    });
  });

  describe('Reversement par OPE — tranches de versement (70 % puis 30 % au-delà de 20 000 €)', function () {
    it('la règle : une convention de plus de 20 000 € se verse en deux fois, sinon en une seule (20 000 € pile : une fois)', function () {
      assertDeepEqual(R().sharesFor(20001), [0.7, 0.3]);
      assertDeepEqual(R().sharesFor(110000), [0.7, 0.3]);
      assertDeepEqual(R().sharesFor(20000), [1]);
      assertDeepEqual(R().sharesFor(9000), [1]);
      assertDeepEqual(R().sharesFor(0), [1]);
      assertDeepEqual(R().sharesFor(null), [1]);
    });

    it('deux tranches proposées : 70 % et 30 % de ce que l\'OPE reverse ; montants non corrigés, non versés', function () {
      const list = R().tranches(80000, 110000, [{ amount: null, date: '' }, { amount: null, date: '' }]);
      assertEqual(list.length, 2);
      near(list[0].amount, 56000, 'tranche 1'); near(list[1].amount, 24000, 'tranche 2');
      assertTrue(list.every(tranche => !tranche.modified && !tranche.paid));
      near(list[0].share, 0.7);
      assertTrue(R().tranchesMatch(list, 80000), 'les tranches couvrent le montant reversé');
    });

    it('en dessous du seuil : un versement unique de 100 %', function () {
      const list = R().tranches(9000, 9000, [{ amount: null, date: '' }, { amount: null, date: '' }]);
      assertEqual(list.length, 1);
      near(list[0].amount, 9000); near(list[0].share, 1);
    });

    it('montant corrigé : retenu, signalé « modified » ; date saisie : tranche versée ; l\'écart avec le montant reversé se voit', function () {
      const list = R().tranches(80000, 110000, [{ amount: 50000, date: '2027-03-15' }, { amount: null, date: '' }]);
      near(list[0].amount, 50000); assertTrue(list[0].modified); assertTrue(list[0].paid);
      near(list[0].rule, 56000, 'la règle reste proposée');
      assertFalse(R().tranchesMatch(list, 80000));
      near(R().tranchesGap(list, 80000), 50000 + 24000 - 80000);
      assertTrue(R().tranchesMatch(R().tranches(80000.4, 110000, []), 80000), 'à 1 € près : les arrondis du prorata ne sont pas un écart');
    });

    it('une tranche 2 gardée sur la ligne alors que la convention passe sous le seuil : elle reste visible (rien ne disparaît en silence)', function () {
      const list = R().tranches(9000, 9000, [{ amount: null, date: '' }, { amount: 2700, date: '2027-06-01' }]);
      assertEqual(list.length, 2);
      near(list[1].share, 0); assertTrue(list[1].paid); near(list[1].amount, 2700);
      assertFalse(R().tranchesMatch(list, 9000), '9 000 + 2 700 ≠ 9 000 : à régler');
    });
  });

  describe('Reversement par OPE — le calcul (compute / forProject)', function () {
    const lines = () => [line(11, { Reverse_a_partenaire: 1 }), line(12, { Reverse_a_partenaire: 2 })];

    it('une seule OPE : tous les partenaires en relèvent, rien à affecter ; % = montants reversés ÷ total de l\'OPE', function () {
      const state = R().forProject(singleOpe(), { Lignes_OPE: [line(11)] });
      assertTrue(state.single);
      assertEqual(state.rows.length, 1);
      assertDeepEqual(state.rows[0].items.map(item => item.id), [1, 2]);
      near(state.rows[0].amount, 110000, 'montants des deux partenaires');
      near(state.rows[0].percent, 110000 / 100000, 'part de l\'OPE');
      assertDeepEqual(state.unassigned, []);
    });

    it('deux OPE, un partenaire inscrit sur chaque ligne : chaque OPE ne compte que son partenaire', function () {
      const state = R().forProject(project(), { Lignes_OPE: lines() });
      assertEqual(state.single, false);
      near(state.rows[0].amount, 80000, 'OPE 1 : partenaire 1');
      near(state.rows[0].percent, 0.8, 'OPE 1 : 80 % de 100 000');
      near(state.rows[1].amount, 30000, 'OPE 2 : partenaire 2');
      near(state.rows[1].percent, 0.5, 'OPE 2 : 50 % de 60 000');
      assertTrue(state.rows.every(row => row.items.every(item => !item.shared)), 'aucun partage');
    });

    it('un partenaire inscrit sur aucune ligne n\'est compté nulle part et se retrouve dans « à affecter » (jamais réparti au hasard)', function () {
      const state = R().forProject(project(), { Lignes_OPE: [line(11, { Reverse_a_partenaire: 1 }), line(12)] });
      assertDeepEqual(state.unassigned, [2]);
      near(state.rows[1].amount, 0, 'OPE 2 : rien');
      const none = R().forProject(project(), { Lignes_OPE: [line(11), line(12)] });
      assertDeepEqual(none.unassigned, [1, 2], 'ancien projet à deux OPE : tout est à affecter');
    });

    it('une OPE, deux partenaires : les deux colonnes de la ligne ; un partenaire sur deux OPE : le même établissement sur deux lignes, montant réparti au prorata du Fonctionnement (« ≈ »)', function () {
      const two = R().forProject(project(), { Lignes_OPE: [line(11, { Reverse_a_partenaire: 1, Reverse_a_partenaire_2: 2 }), line(12)] });
      assertDeepEqual(two.rows[0].items.map(item => item.id), [1, 2]);
      near(two.rows[0].amount, 110000);
      const state = R().forProject(project(), { Lignes_OPE: [line(11, { Reverse_a_partenaire: 1 }), line(12, { Reverse_a_partenaire: 1, Reverse_a_partenaire_2: 2 })] });
      // Fonctionnement : 80 000 (OPE 1) et 45 000 (OPE 2) ; le partenaire 1 (80 000 €) se partage 80/125 et 45/125.
      near(state.rows[0].items[0].amount, 80000 * 80 / 125, 'OPE 1');
      near(state.rows[1].items.find(item => item.id === 1).amount, 80000 * 45 / 125, 'OPE 2');
      assertTrue(state.rows[0].items[0].shared && state.rows[1].items.find(item => item.id === 1).shared, 'marqués « partagés »');
      assertTrue(!state.rows[1].items.find(item => item.id === 2).shared, 'le partenaire 2 n\'est que sur l\'OPE 2');
      near(state.rows[0].amount + state.rows[1].amount, 110000, 'rien ne se perd : la somme reste celle de la convention');
    });

    it('Fonctionnement nul : partage à parts égales ; OPE sans montant : pas de % (jamais de division par zéro)', function () {
      const state = R().compute([{ rank: 1, total: 0, fonct: 0, partnerIds: [7] }, { rank: 2, total: 1000, fonct: 0, partnerIds: [7] }], [{ id: 7, amount: 600 }]);
      near(state.rows[0].amount, 300); near(state.rows[1].amount, 300);
      assertEqual(state.rows[0].percent, null, 'OPE sans montant : pas de %');
      near(state.rows[1].percent, 0.3);
    });

    it('deux partenaires au plus : la convention ne porte que deux montants (un troisième établissement n\'est pas compté) ; un montant vide compte 0', function () {
      const row = project({ Partenaire_s_convention_reversement: ['L', 1, 2, 3], Convention_montant_partenaire_2: '' });
      assertDeepEqual(R().partnersOf(row), [{ id: 1, amount: 80000 }, { id: 2, amount: 0 }]);
      near(R().conventionTotal(project()), 110000, 'montant de la convention = somme des partenaires');
    });

    it('proposition par défaut : une OPE = un partenaire (partenaire i → OPE i), seulement avec autant de partenaires que d\'OPE (au moins deux)', function () {
      assertDeepEqual(R().proposal([1, 2], [5, 6]), [{ rank: 1, partnerIds: [5] }, { rank: 2, partnerIds: [6] }]);
      assertDeepEqual(R().proposal([1, 2], [5]), [], 'un seul partenaire pour deux OPE : rien à deviner');
      assertDeepEqual(R().proposal([1, 2, 3], [5, 6]), [], 'moins de partenaires que d\'OPE : rien à deviner');
      assertDeepEqual(R().proposal([1], [5]), [], 'une seule OPE : implicite, rien à proposer');
      assertDeepEqual(R().proposal([], []), []);
    });

    it('sans convention (case décochée, vide ou « false ») : rien n\'est calculé, aucune affectation ne compte', function () {
      assertEqual(R().forProject(project({ Convention_de_reversement: false })), null);
      assertEqual(R().forProject(project({ Convention_de_reversement: '' })), null);
      assertEqual(R().forProject(null), null);
      assertTrue(R().isOn({ Convention_de_reversement: 'true' }));
    });

    it('le % s\'écrit en entier avec une espace insécable ; « < 1 % » plutôt que 0 ; « — » sans montant', function () {
      assertEqual(R().formatPercent(0.8), '80 %');
      assertEqual(R().formatPercent(0.504), '50 %');
      assertEqual(R().formatPercent(0.004), '< 1 %');
      assertEqual(R().formatPercent(0), '0 %');
      assertEqual(R().formatPercent(null), '—');
      assertEqual(R().formatPercent(1.2), '120 %', 'un dépassement se voit tel quel');
    });
  });

  describe('Reversement par OPE — ce que la page OPE lit (OpeReversement.targetsOf)', function () {
    const etabs = [{ id: 1, Acronyme: 'UBX', Nom_complet: 'Université de Bordeaux' }, { id: 2, Acronyme: '', Nom_complet: 'Sciences Po' }];
    const structures = [{ id: 5, Acronyme: 'LABRI', Nom_Complet: 'Laboratoire bordelais' }];
    const tables = (projets, lignes) => ({ Projets: projets, Lignes_OPE: lignes, Etablissements: etabs, Structures: structures });
    const assigned = () => [{ id: 11, N_OPE: 'OPE-A', Reverse_a: 5, Reverse_a_partenaire: 1 }, { id: 12, N_OPE: 'OPE-B', Reverse_a_partenaire: 2 }, { id: 13, N_OPE: 'OPE-C' }];
    const bare = () => [{ id: 11, N_OPE: 'OPE-A', Reverse_a: 5 }, { id: 12, N_OPE: 'OPE-B' }, { id: 13, N_OPE: 'OPE-C' }];

    it('établissement inscrit sur la ligne : lu sur la ligne elle-même, avec sa part du total de l\'OPE quand un seul projet la porte', function () {
      const found = R().targetsOf(11, tables([project()], assigned()));
      assertEqual(found.length, 1);
      assertEqual(found[0].name, 'UBX');
      assertEqual(found[0].table, 'Etablissements');
      assertEqual(found[0].source, 'affecte');
      near(found[0].percent, 0.8, 'part de l\'OPE');
      assertEqual(R().targetsOf(12, tables([project()], assigned()))[0].name, 'Sciences Po', 'sans acronyme : le nom complet');
    });

    it('sans projet ni convention le renseignant, l\'établissement de la ligne se lit quand même (sans %) : c\'est une donnée de la ligne', function () {
      const found = R().targetsOf(11, tables([], assigned()));
      assertEqual(found[0].name, 'UBX');
      assertEqual(found[0].percent, undefined);
      assertEqual(R().targetsOf(11, tables([project({ Convention_de_reversement: false })], assigned()))[0].name, 'UBX');
    });

    it('une ligne à deux établissements les rend dans l\'ordre des colonnes', function () {
      const lignes = [{ id: 11, N_OPE: 'OPE-A', Reverse_a_partenaire: 2, Reverse_a_partenaire_2: 1 }];
      assertDeepEqual(R().targetsOf(11, tables([], lignes)).map(item => item.name), ['Sciences Po', 'UBX']);
    });

    // Règle d'Antoine (08/12/2026, OPE-2026-0258 et 0259 de « Entreprendre aux Suds » affichaient toutes deux « BSA, Sciences Po ») : « faut aller chercher sur la table OPE, pas Projet ».
    // Les partenaires de la convention sont ceux de TOUTES les OPE du projet : une ligne n'en nomme jamais que ce que ses propres colonnes portent.
    const bareNoStructure = () => [{ id: 11, N_OPE: 'OPE-A' }, { id: 12, N_OPE: 'OPE-B' }, { id: 13, N_OPE: 'OPE-C' }];
    // Un projet dont UN SEUL rang porte les deux lignes (RefList à deux éléments) : le cas de la capture d'Antoine.
    const oneRankTwoLines = () => project({ Ligne_OPE: ['L', 11, 12], Ligne_OPE_2: ['L'], c2026_M10_Fonctionnement_2: 0, c2027_M10_Fonctionnement_2: 0, c2026_M20_Investissement_2: 0, c2026_M30_Personnel_2: 0 });

    it('ligne sans partenaire inscrit : liste vide, jamais les partenaires de la convention du projet (une OPE ou plusieurs, un rang à deux lignes compris)', function () {
      [['projet à une seule OPE', singleOpe()], ['projet à deux OPE', project()], ['un seul rang portant deux lignes', oneRankTwoLines()]].forEach(([name, projet]) => {
        assertDeepEqual(R().targetsOf(11, tables([projet], bareNoStructure())), [], `${name} : la ligne OPE-A ne nomme personne`);
        assertDeepEqual(R().targetsOf(12, tables([projet], bareNoStructure())), [], `${name} : la ligne OPE-B ne nomme personne`);
      });
    });

    it('deux OPE d\'un même projet reversées à deux partenaires différents : chacune nomme le sien, que les deux lignes soient dans deux rangs ou dans un seul', function () {
      const lignes = [{ id: 11, N_OPE: 'OPE-A', Reverse_a_partenaire: 1 }, { id: 12, N_OPE: 'OPE-B', Reverse_a_partenaire: 2 }];
      [['deux rangs', project()], ['un rang, deux lignes', oneRankTwoLines()]].forEach(([name, projet]) => {
        assertDeepEqual(R().targetsOf(11, tables([projet], lignes)).map(item => item.name), ['UBX'], `${name} : OPE-A → UBX seul`);
        assertDeepEqual(R().targetsOf(12, tables([projet], lignes)).map(item => item.name), ['Sciences Po'], `${name} : OPE-B → Sciences Po seul`);
      });
    });

    // Général : sur des mondes tirés au hasard, targetsOf ne nomme JAMAIS un établissement que la ligne elle-même ne porte pas (ses colonnes Reverse_a_partenaire[_2]).
    it('général : sur 12 mondes tirés au hasard, les établissements d\'une ligne sont exactement ceux de ses colonnes de partenaire, quels que soient le projet, ses rangs et sa convention', function () {
      const prng = seed => () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
      let named = 0, empty = 0;
      for (let seed = 1; seed <= 12; seed++) {
        const rnd = prng(seed), between = (a, b) => a + Math.floor(rnd() * (b - a + 1));
        const projets = Array.from({ length: between(6, 20) }, (_, i) => {
          const row = { id: i + 1, Acronyme: `P${i + 1}`, Convention_de_reversement: rnd() < 0.8, Partenaire_s_convention_reversement: ['L', 1, 2], Convention_montant_partenaire_1: 80000, Convention_montant_partenaire_2: 30000 };
          for (let rank = 1; rank <= 3; rank++) {
            const ids = rnd() < 0.4 ? [] : Array.from({ length: between(1, 2) }, () => between(11, 24));
            const col = rank > 1 ? `Ligne_OPE_${rank}` : 'Ligne_OPE', suffix = rank > 1 ? `_${rank}` : '';
            row[col] = ids.length ? ['L', ...ids] : ['L'];
            if (ids.length) row[`c2026_M10_Fonctionnement${suffix}`] = between(1, 90) * 1000;
          }
          return row;
        });
        const lignes = Array.from({ length: 14 }, (_, i) => {
          const extra = {};
          const draw = between(0, 3);
          if (draw === 1) extra.Reverse_a_partenaire = between(1, 2);
          if (draw === 2) { extra.Reverse_a_partenaire = between(1, 2); extra.Reverse_a_partenaire_2 = 3 - extra.Reverse_a_partenaire; }
          return line(11 + i, extra);
        });
        const all = tables(projets, lignes);
        lignes.forEach(ligne => {
          const own = R().read(ligne), found = R().targetsOf(ligne.id, all).filter(item => item.table === 'Etablissements');
          assertDeepEqual(found.map(item => item.id), own, `graine ${seed}, ligne ${ligne.id} : les établissements sont ceux de la ligne (${own.join(',') || 'aucun'}), pas ceux d'un projet`);
          if (own.length) named += 1; else empty += 1;
        });
      }
      assertTrue(named > 20 && empty > 20, `les mondes tirés contiennent des lignes avec et sans partenaire (${named} / ${empty}) : le test ne prouve pas rien`);
    });

    it('plusieurs OPE sans rien d\'inscrit : rien d\'inventé ; la structure de l\'import (Reverse_a) sert de repli, marquée comme telle', function () {
      const found = R().targetsOf(11, tables([project()], bare()));
      assertEqual(found.length, 1);
      assertEqual(found[0].table, 'Structures');
      assertEqual(found[0].source, 'reverse_a');
      assertEqual(found[0].name, 'LABRI');
      assertDeepEqual(R().targetsOf(12, tables([project()], bare())), [], 'ni établissement ni Reverse_a : liste vide');
    });

    it('l\'établissement inscrit l\'emporte sur Reverse_a ; ligne inconnue ou sans projet ni inscription : liste vide', function () {
      assertDeepEqual(R().targetsOf(11, tables([project()], assigned())).map(item => item.name), ['UBX'], 'Reverse_a (LABRI) ne l\'emporte pas');
      assertDeepEqual(R().targetsOf(999, tables([project()], assigned())), []);
      assertDeepEqual(R().targetsOf(0, tables([project()], assigned())), []);
      assertDeepEqual(R().targetsOf(13, tables([project()], assigned())), [], 'ligne sans rien d\'inscrit, portée par aucun projet');
    });

    // Général (07/12/2026, passe de performance) : targetsOf ne calcule plus forProject que pour les projets dont une colonne Ligne_OPE[_2-4] nomme la ligne. Ce tri
    // ne doit JAMAIS écarter un projet qui la porte : le résultat avec tous les projets doit être celui qu'on obtient avec les seuls porteurs (test exact d'avant).
    it('le tri préalable des projets ne perd aucun porteur : mêmes porteurs et mêmes cibles que le calcul exact sur tous les projets (références sous toutes leurs formes, 4 rangs, 12 mondes tirés au hasard)', function () {
      const prng = seed => () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
      let carriersSeen = 0;
      for (let seed = 1; seed <= 12; seed++) {
        const rnd = prng(seed), between = (a, b) => a + Math.floor(rnd() * (b - a + 1));
        const shape = ids => { const kind = between(0, 4); if (!ids.length) return kind % 2 ? ['L'] : null; if (kind === 0) return ['L', ...ids]; if (kind === 1) return ids.length === 1 ? ids[0] : ['L', ...ids]; if (kind === 2) return ids.slice(); if (kind === 3) return ['L', ...ids.map(id => ({ id }))]; return ['L', ...ids.map(String)]; };
        const projets = Array.from({ length: between(8, 40) }, (_, i) => {
          const row = { id: i + 1, Acronyme: `P${i + 1}`, Convention_de_reversement: rnd() < 0.7, Partenaire_s_convention_reversement: ['L', 1, 2], Convention_montant_partenaire_1: 80000, Convention_montant_partenaire_2: 30000 };
          for (let rank = 1; rank <= 4; rank++) {
            const ids = rnd() < 0.5 ? [] : Array.from({ length: between(1, 2) }, () => between(11, 30));
            const col = rank > 1 ? `Ligne_OPE_${rank}` : 'Ligne_OPE', suffix = rank > 1 ? `_${rank}` : '';
            row[col] = shape(ids);
            if (ids.length) { row[`c2026_M10_Fonctionnement${suffix}`] = between(1, 90) * 1000; row[`c2026_M20_Investissement${suffix}`] = between(0, 30) * 1000; }
          }
          return row;
        });
        const lignes = Array.from({ length: 20 }, (_, i) => line(11 + i, Object.assign(rnd() < 0.3 ? { Reverse_a_partenaire: between(1, 2) } : {}, rnd() < 0.3 ? { Reverse_a: 5 } : {})));
        for (let id = 11; id <= 30; id++) {
          const all = tables(projets, lignes);
          const carriers = projets.filter(p => { const state = R().forProject(p, all); return state && state.opes.some(ope => ope.ligneIds.includes(id)); });
          carriersSeen += carriers.length;
          assertDeepEqual(R().carriersOf(id, all).map(item => item.project.id), carriers.map(p => p.id), `graine ${seed}, ligne ${id} : mêmes porteurs que le calcul exact sur tous les projets`);
          assertDeepEqual(R().targetsOf(id, all), R().targetsOf(id, tables(carriers, lignes)), `graine ${seed}, ligne ${id} : mêmes cibles avec les seuls porteurs`);
        }
      }
      assertTrue(carriersSeen > 200, `les mondes tirés contiennent bien des porteurs (${carriersSeen}) : le test ne prouve pas rien`);
    });

    it('une même ligne portée par deux projets : pas de % (il ne vaudrait pour aucun des deux)', function () {
      const other = project({ id: 2, Ligne_OPE: ['L', 12], Ligne_OPE_2: ['L', 11] });
      const found = R().targetsOf(11, tables([project(), other], assigned()));
      assertDeepEqual(found.map(item => item.name), ['UBX']);
      assertTrue(found.every(item => item.percent === undefined), 'pas de % avec deux projets');
    });

    it('lit l\'état du widget quand aucune table n\'est donnée (CoreState)', function () {
      const saved = ['Projets', 'Lignes_OPE', 'Etablissements', 'Structures'].map(name => [name, window.CoreState.getTable(name)]);
      try {
        window.CoreState.setTable('Projets', [project()]);
        window.CoreState.setTable('Lignes_OPE', assigned());
        window.CoreState.setTable('Etablissements', etabs);
        window.CoreState.setTable('Structures', structures);
        assertEqual(R().targetsOf(12)[0].name, 'Sciences Po');
        assertEqual(R().targetsOf({ id: 12, N_OPE: 'OPE-B', Reverse_a_partenaire: 2 })[0].name, 'Sciences Po', 'accepte aussi la ligne elle-même');
      } finally {
        saved.forEach(([name, rows]) => window.CoreState.setTable(name, rows || []));
      }
    });
  });
}());
