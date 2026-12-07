/**
 * Non-regression suite : reversement par OPE (demande d'Antoine du 07/12/2026) — qui a quelle OPE, et quelle part de l'OPE est reversée.
 *
 * Antoine : « quand il y a une convention de reversement, indiquer sous « Installée chez » le % du montant qui sera reversé chez le partenaire et le ou les partenaires ;
 * avec plusieurs OPE, dans l'onglet Convention, ne faut-il pas dire qui a quelle OPE ? je ne crois pas qu'on stocke cette info à date ».
 * Vérifié le 07/12 : les partenaires, leurs montants et leurs signatures de `Projets` ne se reconnaissent que par la position ; seule `Lignes_OPE.Reverse_a` (une Structure,
 * écrite par l'import) nomme un partenaire. Stockage retenu : une colonne par OPE dans Projets (`Partenaire_s_reversement_OPE`, `_2`…), liste de références vers Établissements.
 *
 * Ce fichier couvre js/core/ope-reversement.js (noms de colonnes, définitions, calcul du % et du partage, lecture `targetsOf` pour la page OPE). Données fictives.
 */
(function () {
  'use strict';

  const R = () => window.OpeReversement;
  const O = () => window.CoreOpes;
  const near = (actual, expected, msg) => assertTrue(Math.abs(actual - expected) < 1e-9, `${msg || ''} : ${actual} au lieu de ${expected}`);

  // Une ligne de Projets : OPE 1 = 100 000 € dont 80 000 € de Fonctionnement ; OPE 2 = 60 000 € dont 45 000 € de Fonctionnement.
  const project = extra => Object.assign({
    id: 1, Acronyme: 'TLN', Convention_de_reversement: true,
    Partenaire_s_convention_reversement: ['L', 1, 2], Convention_montant_partenaire_1: 80000, Convention_montant_partenaire_2: 30000,
    Ligne_OPE: ['L', 11], c2026_M10_Fonctionnement: 60000, c2027_M10_Fonctionnement: 20000, c2026_M20_Investissement: 20000,
    Ligne_OPE_2: ['L', 12], c2026_M10_Fonctionnement_2: 35000, c2027_M10_Fonctionnement_2: 10000, c2026_M20_Investissement_2: 5000, c2026_M30_Personnel_2: 10000
  }, extra);

  describe('Reversement par OPE — colonnes créées par le widget (js/core/ope-reversement.js)', function () {
    it('une colonne par OPE, suffixée comme les autres colonnes par OPE', function () {
      assertEqual(R().column(1), 'Partenaire_s_reversement_OPE');
      assertEqual(R().column(2), 'Partenaire_s_reversement_OPE_2');
      assertEqual(R().column(4), 'Partenaire_s_reversement_OPE_4');
      assertDeepEqual(R().columns(2), ['Partenaire_s_reversement_OPE', 'Partenaire_s_reversement_OPE_2']);
      assertEqual(R().columns().length, O().MAX, 'autant de colonnes que d\'OPE possibles');
    });

    it('définition : liste de références vers Établissements (jamais du texte), colonne affichée Acronyme, bulle d\'aide', function () {
      const def = R().columnDefinition(3);
      assertEqual(def.id, 'Partenaire_s_reversement_OPE_3');
      assertEqual(def.type, 'RefList:Etablissements');
      assertEqual(def.isFormula, false, 'jamais une colonne calculée : le widget l\'écrit');
      assertDeepEqual(def.display, { column: 'Acronyme' }, 'sans colonne affichée, Grist montrerait des numéros de ligne');
      assertTrue(def.description.length > 20, 'une Description pour la bulle d\'aide');
    });

    it('la Description écrite par Antoine dans Grist pour l\'OPE 1 est reprise pour les OPE 2 à 4 ; à défaut, la bulle du widget', function () {
      const describe = col => (col === 'Partenaire_s_reversement_OPE' ? 'Ma description' : '');
      assertEqual(R().columnDefinition(2, describe).description, 'Ma description');
      assertEqual(R().columnDefinition(2, () => '').description, R().HELP);
      assertEqual(R().missingColumns(new Set(), 3, describe).map(def => def.description).join('|'), 'Ma description|Ma description|Ma description');
      assertIncludes(R().HELP, 'onglet Convention');
      assertIncludes(R().HELP, 'total de l\'OPE');
    });

    it('seules les colonnes manquantes sont à créer, jusqu\'à l\'OPE demandée', function () {
      assertEqual(R().missingColumns(new Set(), 2).length, 2);
      assertEqual(R().missingColumns(new Set(['Partenaire_s_reversement_OPE']), 2).map(def => def.id).join(), 'Partenaire_s_reversement_OPE_2');
      assertEqual(R().missingColumns(new Set(R().columns()), 4).length, 0, 'rien à créer quand tout existe');
    });

    it('lecture d\'une ligne de Projets : identifiants des établissements affectés à chaque OPE', function () {
      const row = project({ Partenaire_s_reversement_OPE: ['L', 1], Partenaire_s_reversement_OPE_2: ['L', 2, 1] });
      assertDeepEqual(R().read(row, 1), [1]);
      assertDeepEqual(R().read(row, 2), [2, 1]);
      assertDeepEqual(R().read(row, 3), [], 'colonne absente = personne');
    });
  });

  describe('Reversement par OPE — le calcul (compute / forProject)', function () {
    it('une seule OPE : tous les partenaires en relèvent, rien à affecter ; % = montants reversés ÷ total de l\'OPE', function () {
      const state = R().forProject(project({ Ligne_OPE_2: ['L'], c2026_M10_Fonctionnement_2: 0, c2027_M10_Fonctionnement_2: 0, c2026_M20_Investissement_2: 0, c2026_M30_Personnel_2: 0 }));
      assertTrue(state.single);
      assertEqual(state.rows.length, 1);
      assertDeepEqual(state.rows[0].items.map(item => item.id), [1, 2]);
      near(state.rows[0].amount, 110000, 'montants des deux partenaires');
      near(state.rows[0].percent, 110000 / 100000, 'part de l\'OPE');
      assertDeepEqual(state.unassigned, []);
    });

    it('deux OPE, un partenaire chacune : chaque OPE ne compte que son partenaire', function () {
      const state = R().forProject(project({ Partenaire_s_reversement_OPE: ['L', 1], Partenaire_s_reversement_OPE_2: ['L', 2] }));
      assertEqual(state.single, false);
      near(state.rows[0].amount, 80000, 'OPE 1 : partenaire 1');
      near(state.rows[0].percent, 0.8, 'OPE 1 : 80 % de 100 000');
      near(state.rows[1].amount, 30000, 'OPE 2 : partenaire 2');
      near(state.rows[1].percent, 0.5, 'OPE 2 : 50 % de 60 000');
      assertTrue(state.rows.every(row => row.items.every(item => !item.shared)), 'aucun partage');
    });

    it('un partenaire sans OPE n\'est compté nulle part et se retrouve dans « à affecter » (jamais réparti au hasard)', function () {
      const state = R().forProject(project({ Partenaire_s_reversement_OPE: ['L', 1] }));
      assertDeepEqual(state.unassigned, [2]);
      near(state.rows[1].amount, 0, 'OPE 2 : rien');
      assertEqual(state.rows[1].items.length, 0);
      const none = R().forProject(project());
      assertDeepEqual(none.unassigned, [1, 2], 'ancien projet à deux OPE : tout est à affecter');
    });

    it('un partenaire affecté à plusieurs OPE : son montant est réparti au prorata de leur Fonctionnement (« ≈ »)', function () {
      const state = R().forProject(project({ Partenaire_s_reversement_OPE: ['L', 1], Partenaire_s_reversement_OPE_2: ['L', 1, 2] }));
      // Fonctionnement : 80 000 (OPE 1) et 45 000 (OPE 2) ; le partenaire 1 (80 000 €) se partage 80/125 et 45/125.
      near(state.rows[0].items[0].amount, 80000 * 80 / 125, 'OPE 1');
      near(state.rows[1].items.find(item => item.id === 1).amount, 80000 * 45 / 125, 'OPE 2');
      assertTrue(state.rows[0].items[0].shared && state.rows[1].items[0].shared, 'marqués « partagés »');
      assertTrue(!state.rows[1].items.find(item => item.id === 2).shared, 'le partenaire 2 n\'est que sur l\'OPE 2');
      near(state.rows[0].amount + state.rows[1].amount, 110000, 'rien ne se perd : la somme reste celle de la convention');
    });

    it('Fonctionnement nul : partage à parts égales ; OPE sans montant : pas de % (jamais de division par zéro)', function () {
      const state = R().compute([{ rank: 1, total: 0, fonct: 0, partnerIds: [7] }, { rank: 2, total: 1000, fonct: 0, partnerIds: [7] }], [{ id: 7, amount: 600 }]);
      near(state.rows[0].amount, 300); near(state.rows[1].amount, 300);
      assertEqual(state.rows[0].percent, null, 'OPE sans montant : pas de %');
      near(state.rows[1].percent, 0.3);
    });

    it('un partenaire sans montant (colonne vide) compte 0 ; au-delà de deux partenaires, pas de colonne de montant : 0', function () {
      const row = project({ Partenaire_s_convention_reversement: ['L', 1, 2, 3], Convention_montant_partenaire_2: '' });
      assertDeepEqual(R().partnersOf(row), [{ id: 1, amount: 80000 }, { id: 2, amount: 0 }, { id: 3, amount: 0 }]);
    });

    it('sans convention (case décochée, vide ou « false ») : rien n\'est calculé, aucune affectation ne compte', function () {
      assertEqual(R().forProject(project({ Convention_de_reversement: false })), null);
      assertEqual(R().forProject(project({ Convention_de_reversement: '' })), null);
      assertEqual(R().forProject(null), null);
      assertTrue(R().isOn({ Convention_de_reversement: 'true' }));
    });

    it('le % s\'écrit en entier avec une espace insécable ; « < 1 % » plutôt que 0 ; « — » sans montant', function () {
      assertEqual(R().formatPercent(0.8), '80 %');
      assertEqual(R().formatPercent(0.504), '50 %');
      assertEqual(R().formatPercent(0.004), '< 1 %');
      assertEqual(R().formatPercent(0), '0 %');
      assertEqual(R().formatPercent(null), '—');
      assertEqual(R().formatPercent(1.2), '120 %', 'un dépassement se voit tel quel');
    });
  });

  describe('Reversement par OPE — ce que la page OPE lit (OpeReversement.targetsOf)', function () {
    const etabs = [{ id: 1, Acronyme: 'UBX', Nom_complet: 'Université de Bordeaux' }, { id: 2, Acronyme: '', Nom_complet: 'Sciences Po' }];
    const lignes = [{ id: 11, N_OPE: 'OPE-A', Reverse_a: 5 }, { id: 12, N_OPE: 'OPE-B' }, { id: 13, N_OPE: 'OPE-C' }];
    const structures = [{ id: 5, Acronyme: 'LABRI', Nom_Complet: 'Laboratoire bordelais' }];
    const tables = projets => ({ Projets: projets, Lignes_OPE: lignes, Etablissements: etabs, Structures: structures });

    it('affectation faite dans la modale : les établissements de l\'OPE, avec leur part du total de l\'OPE', function () {
      const found = R().targetsOf(11, tables([project({ Partenaire_s_reversement_OPE: ['L', 1], Partenaire_s_reversement_OPE_2: ['L', 2] })]));
      assertEqual(found.length, 1);
      assertEqual(found[0].name, 'UBX');
      assertEqual(found[0].table, 'Etablissements');
      assertEqual(found[0].source, 'affecte');
      near(found[0].percent, 0.8, 'part de l\'OPE');
      const second = R().targetsOf(12, tables([project({ Partenaire_s_reversement_OPE: ['L', 1], Partenaire_s_reversement_OPE_2: ['L', 2] })]));
      assertEqual(second[0].name, 'Sciences Po', 'sans acronyme : le nom complet');
    });

    it('projet à une seule OPE : tous les partenaires de la convention, source « convention »', function () {
      const single = project({ Ligne_OPE_2: ['L'], c2026_M10_Fonctionnement_2: 0, c2027_M10_Fonctionnement_2: 0, c2026_M20_Investissement_2: 0, c2026_M30_Personnel_2: 0 });
      const found = R().targetsOf(11, tables([single]));
      assertDeepEqual(found.map(item => item.name), ['UBX', 'Sciences Po']);
      assertTrue(found.every(item => item.source === 'convention'));
    });

    it('plusieurs OPE sans affectation : rien d\'inventé ; la structure de l\'import (Reverse_a) sert de repli, marquée comme telle', function () {
      const found = R().targetsOf(11, tables([project()]));
      assertEqual(found.length, 1);
      assertEqual(found[0].table, 'Structures');
      assertEqual(found[0].source, 'reverse_a');
      assertEqual(found[0].name, 'LABRI');
      assertDeepEqual(R().targetsOf(12, tables([project()])), [], 'ni affectation ni Reverse_a : liste vide');
    });

    it('l\'affectation l\'emporte sur Reverse_a ; une convention décochée n\'affecte rien ; ligne inconnue ou sans projet : liste vide', function () {
      const assigned = R().targetsOf(11, tables([project({ Partenaire_s_reversement_OPE: ['L', 2], Partenaire_s_reversement_OPE_2: ['L', 1] })]));
      assertDeepEqual(assigned.map(item => item.name), ['Sciences Po']);
      const off = R().targetsOf(12, tables([project({ Convention_de_reversement: false, Partenaire_s_reversement_OPE_2: ['L', 2] })]));
      assertDeepEqual(off, []);
      assertDeepEqual(R().targetsOf(999, tables([project()])), []);
      assertDeepEqual(R().targetsOf(0, tables([project()])), []);
      assertDeepEqual(R().targetsOf(13, tables([project()])), [], 'ligne portée par aucun projet');
    });

    it('une même ligne portée par deux projets : établissements réunis sans doublon, pas de % (il ne vaudrait pour aucun des deux)', function () {
      const other = project({ id: 2, Ligne_OPE: ['L', 12], Ligne_OPE_2: ['L', 11], Partenaire_s_reversement_OPE: ['L', 2], Partenaire_s_reversement_OPE_2: ['L', 1, 2] });
      const found = R().targetsOf(11, tables([project({ Partenaire_s_reversement_OPE: ['L', 1], Partenaire_s_reversement_OPE_2: ['L', 2] }), other]));
      assertDeepEqual(found.map(item => item.name).sort(), ['Sciences Po', 'UBX'], 'UBX est cité par les deux projets : une seule fois');
      assertTrue(found.every(item => item.percent === undefined), 'pas de % avec deux projets');
    });

    it('lit l\'état du widget quand aucune table n\'est donnée (CoreState)', function () {
      const saved = ['Projets', 'Lignes_OPE', 'Etablissements', 'Structures'].map(name => [name, window.CoreState.getTable(name)]);
      try {
        window.CoreState.setTable('Projets', [project({ Partenaire_s_reversement_OPE: ['L', 1], Partenaire_s_reversement_OPE_2: ['L', 2] })]);
        window.CoreState.setTable('Lignes_OPE', lignes);
        window.CoreState.setTable('Etablissements', etabs);
        window.CoreState.setTable('Structures', structures);
        assertEqual(R().targetsOf(12)[0].name, 'Sciences Po');
        assertEqual(R().targetsOf({ id: 12, N_OPE: 'OPE-B' })[0].name, 'Sciences Po', 'accepte aussi la ligne elle-même');
      } finally {
        saved.forEach(([name, rows]) => window.CoreState.setTable(name, rows || []));
      }
    });
  });
}());
