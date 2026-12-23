/**
 * Non-regression suite : montants de l'OPE (import UB Invest) face aux projets — 30/11/2026.
 *
 * Demande d'Antoine : (1) vérifier que l'attribué AE de l'import (Lignes_OPE.Montant_attribue) correspond au total attribué dans Projets ;
 * (2) alertes sur les engagements (AE) ET les CP, en sous- et sur-consommation ; l'attribué de référence est celui de l'OPE ; la date de l'instance
 * fait foi pour le rythme ; le bailleur se lit sur Lignes_OPE.Bailleur. Données fictives uniquement. Aujourd'hui des tests = 2026-11-24.
 */
(function () {
  'use strict';

  const L = () => window.DashboardLogic;
  const A = () => window.AlertsLogic;
  const C = () => window.OpeControlLogic;
  const TODAY = '2026-11-24';
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const PROGRAMMES = [{ id: 1, Programme: 'P1' }];
  const base = (id, acr, statut, extra) => Object.assign({ id, Acronyme: acr, Projet: acr, Programme: 1, Statut_operationnel_projet: statut }, extra);
  const build = (projets, lignes) => L().buildDataset({ projets, programmes: PROGRAMMES, lignes, depenses: [] });
  const control = (projets, lignes) => C().compute(build(projets, lignes));
  const alerts = (projets, lignes, options) => A().compute(build(projets, lignes), Object.assign({ today: TODAY, horizon: 12 }, options));
  const itemOf = (result, code) => result.items.find(item => item.codes.includes(code));

  // ===========================================================================================================
  describe('Contrôle des montants — attribué de l\'OPE (UB Invest) comparé aux projets', function () {
    it('une OPE égale, différente, sans montant importé ou sans montant saisi reçoit son statut et son écart', function () {
      const lignes = [
        { id: 1, N_OPE: 'OPE-EGAL', Montant_attribue: 100000 },
        { id: 2, N_OPE: 'OPE-DIFF', Montant_attribue: 100000 },
        { id: 3, N_OPE: 'OPE-NOOPE', Montant_attribue: 0 },
        { id: 4, N_OPE: 'OPE-NOPROJ', Montant_attribue: 70000 }
      ];
      const projets = [
        base(1, 'EGAL', 'en cours', { Ligne_OPE: ['L', 1], c2025_M10_Fonctionnement: 60000, c2026_M30_Personnel: 40000 }),
        base(2, 'DIFF', 'en cours', { Ligne_OPE: ['L', 2], c2026_M10_Fonctionnement: 90000 }),
        base(3, 'NOOPE', 'en cours', { Ligne_OPE: ['L', 3], c2026_M10_Fonctionnement: 30000 }),
        base(4, 'NOPROJ', 'en cours', { Ligne_OPE: ['L', 4] })
      ];
      const result = control(projets, lignes);
      assertEqual(result.available, true);
      assertEqual(itemOf(result, 'OPE-EGAL').status, 'ok');
      assertEqual(itemOf(result, 'OPE-EGAL').project, 100000, 'toutes les années 2023-2029, pas seulement 2026-2028');
      const diff = itemOf(result, 'OPE-DIFF');
      assertEqual(diff.status, 'diff');
      assertEqual(diff.diff, 10000, 'OPE 100 000 − projets 90 000');
      assertEqual(itemOf(result, 'OPE-NOOPE').status, 'noope');
      assertEqual(itemOf(result, 'OPE-NOPROJ').status, 'noproj');
      assertEqual(JSON.stringify(result.items.map(item => item.status)), JSON.stringify(['diff', 'noope', 'noproj', 'ok']), 'les écarts d\'abord, les OPE égales en dernier');
      assertEqual(result.counts.ok + result.counts.diff + result.counts.noope + result.counts.noproj, result.counts.total);
      assertEqual(result.diffTotal, 10000);
    });

    it('du consommé sans aucun attribué (ni sur l\'OPE ni dans les projets) est un statut à part, trié avec les écarts ; sans consommé, rien à comparer', function () {
      const lignes = [
        { id: 1, N_OPE: 'OPE-0016', Montant_attribue: 0, totalCPConsomme: 37448, Consomme_AE: 40000 },
        { id: 2, N_OPE: 'OPE-0159', totalCPConsomme: 11546 },
        { id: 3, N_OPE: 'OPE-VIDE', Montant_attribue: 0, totalCPConsomme: 0, Consomme_AE: 0 },
        { id: 4, N_OPE: 'OPE-DIFF', Montant_attribue: 100, totalCPConsomme: 10 }
      ];
      const projets = [
        base(1, 'MANAGERIALE', 'Suposé cloturé sans information sur ...', { Ligne_OPE: ['L', 1], Ligne_OPE_2: ['L', 2] }),
        base(2, 'VIDE', 'en cours', { Ligne_OPE: ['L', 3] }),
        base(3, 'DIFF', 'en cours', { Ligne_OPE: ['L', 4], c2026_M10_Fonctionnement: 90 })
      ];
      const result = control(projets, lignes);
      assertEqual(itemOf(result, 'OPE-0016').status, 'noattrib');
      assertEqual(itemOf(result, 'OPE-0016').consumedCP, 37448);
      assertEqual(itemOf(result, 'OPE-0016').consumedAE, 40000);
      assertEqual(itemOf(result, 'OPE-0159').status, 'noattrib', 'colonne Montant_attribue absente de la ligne : même constat');
      assertTrue(!itemOf(result, 'OPE-VIDE'), 'ni attribué ni consommé : rien à signaler');
      assertEqual(result.counts.noattrib, 2);
      assertEqual(JSON.stringify(result.items.map(item => item.status)), JSON.stringify(['diff', 'noattrib', 'noattrib']));
      assertEqual(result.diffTotal, 10, 'le consommé sans attribué n\'entre pas dans l\'écart cumulé');
    });

    it('tolérance de 1 € ; deux zéros : rien à comparer ; colonne absente : contrôle indisponible', function () {
      const lignes = [{ id: 1, N_OPE: 'OPE-1', Montant_attribue: 1000.6 }, { id: 2, N_OPE: 'OPE-2', Montant_attribue: 0 }];
      const projets = [base(1, 'P', 'en cours', { Ligne_OPE: ['L', 1], c2026_M10_Fonctionnement: 1000 }), base(2, 'Q', 'en cours', { Ligne_OPE: ['L', 2] })];
      const result = control(projets, lignes);
      assertEqual(itemOf(result, 'OPE-1').status, 'ok', '0,60 € d\'écart');
      assertTrue(!itemOf(result, 'OPE-2'), 'ni montant OPE ni montant projet');
      const noColumn = control(projets, [{ id: 1, N_OPE: 'OPE-1', totalCPConsomme: 5 }, { id: 2, N_OPE: 'OPE-2' }]);
      assertEqual(noColumn.available, false, 'l\'import n\'a pas encore écrit Montant_attribue');
    });

    it('une réattribution ajoute son complément sur la même OPE ; une OPE RH partagée additionne ses projets', function () {
      const lignes = [{ id: 1, N_OPE: 'OPE-M', Montant_attribue: 150000 }, { id: 2, N_OPE: 'OPE-RH', Montant_attribue: 90000 }];
      const projets = [
        base(1, 'MERE', 'en cours', { Ligne_OPE: ['L', 1], c2026_M10_Fonctionnement: 100000 }),
        base(2, 'MERE', 'en cours', { Ligne_OPE: ['L', 1], Projet_Parent_le_cas_echeant_: 1, c2026_M10_Fonctionnement: 50000 }),
        base(3, 'RH1', 'en cours', { Ligne_OPE: ['L', 2], c2026_M30_Personnel: 60000 }),
        base(4, 'RH2', 'en cours', { Ligne_OPE: ['L', 2], c2026_M30_Personnel: 30000 })
      ];
      const result = control(projets, lignes);
      assertEqual(itemOf(result, 'OPE-M').status, 'ok', 'mère 100 000 + complément 50 000 = 150 000');
      assertEqual(itemOf(result, 'OPE-M').projects.length, 2);
      assertEqual(itemOf(result, 'OPE-RH').status, 'ok', '60 000 + 30 000 = 90 000');
    });

    it('OPE 2 à 4 d\'un projet : chaque OPE est comparée à son propre montant saisi', function () {
      const lignes = [{ id: 1, N_OPE: 'OPE-A', Montant_attribue: 100000 }, { id: 2, N_OPE: 'OPE-B', Montant_attribue: 40000 }];
      const projets = [base(1, 'DOUBLE', 'en cours', { Ligne_OPE: ['L', 1], Ligne_OPE_2: ['L', 2], c2026_M10_Fonctionnement: 100000, c2026_M10_Fonctionnement_2: 35000 })];
      const result = control(projets, lignes);
      assertEqual(itemOf(result, 'OPE-A').status, 'ok');
      assertEqual(itemOf(result, 'OPE-B').status, 'diff');
      assertEqual(itemOf(result, 'OPE-B').diff, 5000);
    });

    it('le détail par année (2023-2026) et les financeurs de la ligne accompagnent l\'écart ; une ligne sans N° OPE n\'est jamais comparée', function () {
      const lignes = [{ id: 1, N_OPE: 'OPE-Y', Montant_attribue: 100000, Attribue_2025: 60000, Attribue_2026: 40000, Bailleur: ['L', 'InnovationS', 'Idex'] }, { id: 2, N_OPE: '', Montant_attribue: 5 }];
      const projets = [base(1, 'Y', 'en cours', { Ligne_OPE: ['L', 1, 2], c2025_M10_Fonctionnement: 50000, c2026_M10_Fonctionnement: 40000 })];
      const item = itemOf(control(projets, lignes), 'OPE-Y');
      assertEqual(item.status, 'diff');
      assertEqual(item.yearsDiffer, true);
      assertEqual(JSON.stringify(item.years.map(year => [year.year, year.ope, year.project])), JSON.stringify([[2025, 60000, 50000], [2026, 40000, 40000]]));
      assertEqual(item.bailleurs.join(','), 'InnovationS,Idex');
      assertEqual(item.codes.join(','), 'OPE-Y', 'la ligne sans N° n\'entre pas dans l\'unité');
    });
  });

  // ===========================================================================================================
  // Audit R1 (23/12/2026) : l'onglet « Écarts » des alertes du Dashboard lisait Lignes_OPE.Montant_attribue (la copie de Grist) sous l'étiquette « UB Invest (AE) » : le même défaut que C1 dans le Contrôle de gestion.
  // Exemple (données inventées) : OPE-2099-0038 affichait « UB Invest 25 110 € contre 59 940 €, écart −34 830 € » pendant que le Contrôle, qui lit le dernier envoi, disait « pas dans l'envoi ».
  describe('Contrôle des montants — le côté UB Invest est le dernier envoi, comme dans le Contrôle de gestion (audit R1)', function () {
    const GRANDS = [{ id: 1, Nom: 'InnovationS' }];
    const sent = (code, amount, extra) => Object.assign({ N_OPE: code, Financeur: 'InnovationS', Montant_attribue: amount }, extra);
    const proj = (id, acr, code, budget) => base(id, acr, 'en cours', { Ligne_OPE: ['L', id], c2026_M10_Fonctionnement: budget });
    const lig = (id, code, amount) => ({ id, N_OPE: code, Bailleur: ['L', 1], Montant_attribue: amount });
    // `rows` : le dernier envoi (null = aucun envoi lu) ; les deux écrans lisent la même Map.
    const both = (projets, lignes, rows) => {
      const financeurs = rows === null ? null : L().financeurSplit(rows);
      const dataset = L().buildDataset({ projets, programmes: PROGRAMMES, lignes, depenses: [], grandsProgrammes: GRANDS, financeurs });
      return {
        ecarts: C().compute(dataset, { financeurs }),
        controle: window.ControlGestionLogic.compute({ dataset, lignes, grands: GRANDS, depenses: [], financeurs, bailleur: {} })
      };
    };

    it('exemple inventé : la ligne OPE de Grist dit 25 110, l\'envoi ne porte plus l\'OPE : « Absente », sans écart chiffré ni dans l\'écart cumulé, mais « à vérifier » (orange, Antoine 23/12/2026)', function () {
      const projets = [proj(1, 'ALPHA', 'OPE-2099-0038', 74000), proj(2, 'BETA', 'OPE-2026-0001', 50000)];
      const lignes = [lig(1, 'OPE-2099-0038', 31000), lig(2, 'OPE-2026-0001', 50000)];
      const { ecarts, controle } = both(projets, lignes, [sent('OPE-2026-0001', 50000)]);
      const item = itemOf(ecarts, 'OPE-2099-0038');
      assertEqual(item.status, 'absent');
      assertEqual(item.label, 'Absente', 'le mot de la pastille du Contrôle');
      assertEqual(item.absent, true);
      assertEqual(item.diff, 0, 'jamais l\'écart de −43 000 que la copie de Grist faisait lire');
      assertEqual(item.ligne, 31000, 'la copie de Grist reste dite, sous son nom « Ligne OPE (Grist) »');
      assertEqual(ecarts.counts.absent, 1); assertEqual(ecarts.counts.gaps, 1, '« à vérifier » : ce n\'est pas censé arriver'); assertEqual(ecarts.diffTotal, 0);
      assertEqual(ecarts.counts.ok, 1);
      assertTrue(controle.units.find(unit => unit.codes.includes('OPE-2099-0038')).absent, 'le Contrôle dit la même chose');
    });

    it('général : pour toute ligne OPE × tout envoi, le côté UB Invest, l\'absence et « pas à jour » sont ceux du Contrôle de gestion (une seule lecture)', function () {
      const amounts = [0, 60000, 99999, 1234.5];
      let checked = 0;
      amounts.forEach(grist => amounts.forEach(ub => {
        const projets = [proj(1, 'ALPHA', 'OPE-X', 60000), proj(2, 'AUTRE', 'OPE-Y', 1000)], lignes = [lig(1, 'OPE-X', grist), lig(2, 'OPE-Y', 1000)];
        const variants = {
          'dans l\'envoi': [sent('OPE-X', ub), sent('OPE-Y', 1000)],
          'absente d\'un envoi qui existe': [sent('OPE-Y', 1000)],
          'aucun envoi lu': null,
          'envoi vide': []
        };
        Object.keys(variants).forEach(name => {
          const { ecarts, controle } = both(projets, lignes, variants[name]);
          const item = itemOf(ecarts, 'OPE-X'), unit = controle.units.find(entry => entry.codes.includes('OPE-X')), label = `ligne ${grist} × envoi ${ub} (${name})`;
          assertTrue(!!item && !!unit, `${label} : l'OPE est comparée des deux côtés (le projet porte 60 000)`);
          assertEqual(!!item.absent, !!unit.absent, `${label} : « pas dans l'envoi » comme le Contrôle`);
          if (!item.absent) assertEqual(item.ope, unit.attO, `${label} : le côté UB Invest est celui du Contrôle`);
          assertEqual(item.ligne, unit.attG, `${label} : la copie de Grist est la même`);
          assertEqual(!!item.stale, !!unit.stale && !unit.absent, `${label} : « pas à jour » comme le Contrôle`);
          checked += 1;
        });
      }));
      assertEqual(checked, 64, 'les 4 × 4 montants × 4 situations d\'envoi ont été vérifiés');
    });

    it('changer un montant dans le dernier envoi bouge l\'écart comme dans le Contrôle (la ligne OPE de Grist n\'a pas bougé) ; sans envoi lu, la ligne OPE reste la seule source', function () {
      const projets = [proj(1, 'ALPHA', 'OPE-A', 100000)], lignes = [lig(1, 'OPE-A', 100000)];
      const before = both(projets, lignes, [sent('OPE-A', 100000)]);
      assertEqual(itemOf(before.ecarts, 'OPE-A').status, 'ok');
      const after = both(projets, lignes, [sent('OPE-A', 120000)]);
      const item = itemOf(after.ecarts, 'OPE-A');
      assertEqual(item.status, 'diff'); assertEqual(item.ope, 120000, 'le côté UB Invest suit l\'envoi'); assertEqual(item.diff, 20000);
      assertEqual(item.stale, true, 'la ligne OPE (Grist) à 100 000 n\'est plus à jour');
      assertEqual(item.ligne, 100000);
      assertEqual(after.ecarts.diffTotal, 20000);
      assertEqual(after.controle.units.find(unit => unit.codes.includes('OPE-A')).attO, 120000, 'le Contrôle dit le même montant');
      const none = both(projets, lignes, null);
      assertEqual(itemOf(none.ecarts, 'OPE-A').ope, 100000, 'aucun envoi lu : la ligne OPE'); assertEqual(none.ecarts.fromEnvoi, false);
    });

    it('un envoi qui porte l\'OPE sur deux lignes de financement (deux financeurs) : le côté UB Invest est leur somme, l\'année aussi', function () {
      const projets = [proj(1, 'ALPHA', 'OPE-A', 100000)], lignes = [lig(1, 'OPE-A', 70000)];
      const { ecarts } = both(projets, lignes, [sent('OPE-A', 70000, { Attribue_2026: 70000 }), sent('OPE-A', 30000, { Financeur: 'Idex', Attribue_2026: 30000 })]);
      const item = itemOf(ecarts, 'OPE-A');
      assertEqual(item.ope, 100000); assertEqual(item.status, 'ok');
    });
  });

  describe('Alertes — attribué de l\'OPE par défaut, engagements (AE) et paiements (CP), date de l\'instance', function () {
    // Instance il y a 300 jours (2026-01-28), limite dans 40 jours → ~88 % du temps écoulé.
    const dates = { Instance_ratache_date: UTC(2026, 1, 28), Date_limite_financement: UTC(2027, 1, 3) };

    it('l\'attribué de référence est celui de l\'OPE quand toutes les lignes en portent un, sinon le budget saisi du projet', function () {
      const projets = [
        base(1, 'AVEC', 'en cours', Object.assign({ Ligne_OPE: ['L', 1], c2026_M10_Fonctionnement: 999999 }, dates)),
        base(2, 'SANS', 'en cours', Object.assign({ Ligne_OPE: ['L', 2], c2026_M10_Fonctionnement: 50000 }, dates)),
        base(3, 'MIXTE', 'en cours', Object.assign({ Ligne_OPE: ['L', 1, 2], c2026_M10_Fonctionnement: 70000 }, dates))
      ];
      const lignes = [{ id: 1, N_OPE: 'OPE-1', Montant_attribue: 100000, Consomme_AE: 10000, totalCPConsomme: 5000 }, { id: 2, N_OPE: 'OPE-2', Montant_attribue: 0, Consomme_AE: 0, totalCPConsomme: 0 }];
      const dataset = build(projets, lignes);
      const m = id => A().metrics(dataset.projects.find(project => project.id === id), TODAY);
      assertEqual(m(1).total, 100000);
      assertEqual(m(1).source, 'ope');
      assertEqual(m(1).totalProject, 999999, 'le saisi reste disponible pour l\'écart');
      assertEqual(m(2).total, 50000);
      assertEqual(m(2).source, 'projet', 'aucun montant importé : repli sur le budget saisi');
      assertEqual(m(3).source, 'projet', 'une seule des deux lignes porte un montant : on ne mélange pas');
    });

    it('une réattribution n\'ajoute pas son complément quand l\'attribué vient de l\'OPE (il y est déjà)', function () {
      const projets = [
        base(1, 'MERE', 'en cours', Object.assign({ Ligne_OPE: ['L', 1], c2026_M10_Fonctionnement: 100000 }, dates)),
        base(2, 'MERE', 'en cours', { Ligne_OPE: ['L', 1], Projet_Parent_le_cas_echeant_: 1, c2026_M10_Fonctionnement: 50000 })
      ];
      const withOpe = alerts(projets, [{ id: 1, N_OPE: 'OPE-1', Montant_attribue: 150000, Consomme_AE: 30000, totalCPConsomme: 30000 }]);
      const mere = withOpe.ech.items.find(item => item.project.id === 1) || withOpe.conso.items.find(item => item.project.id === 1);
      assertEqual(mere.metrics.total, 150000, 'montant de l\'OPE, complément compris, sans le recompter');
      const without = alerts(projets, [{ id: 1, N_OPE: 'OPE-1', Consomme_AE: 30000, totalCPConsomme: 30000 }]);
      assertEqual(without.ech.items.find(item => item.project.id === 1).metrics.total, 150000, 'repli : budget de la mère + complément de la fille');
    });

    it('sur-engagement (AE) et sur-consommation (CP) : engagé ou consommé au-dessus de l\'attribué de l\'OPE', function () {
      const projets = [
        base(1, 'AEOVER', 'en cours', Object.assign({ Ligne_OPE: ['L', 1] }, dates)),
        base(2, 'CPOVER', 'en cours', Object.assign({ Ligne_OPE: ['L', 2] }, dates)),
        base(3, 'CLEAN', 'en cours', Object.assign({ Ligne_OPE: ['L', 3] }, dates))
      ];
      const lignes = [
        { id: 1, N_OPE: 'OPE-1', Montant_attribue: 100000, Consomme_AE: 120000, totalCPConsomme: 90000 },
        { id: 2, N_OPE: 'OPE-2', Montant_attribue: 100000, Consomme_AE: 150000, totalCPConsomme: 110000 },
        { id: 3, N_OPE: 'OPE-3', Montant_attribue: 100000, Consomme_AE: 95000, totalCPConsomme: 90000 }
      ];
      const result = alerts(projets, lignes);
      const byAcr = Object.fromEntries(result.conso.items.map(item => [item.project.acronyme, item]));
      assertEqual(byAcr.AEOVER.flags.map(flag => flag.kind).join(','), 'aeOver');
      assertEqual(byAcr.AEOVER.flags[0].over, 20000);
      assertEqual(byAcr.CPOVER.flags.map(flag => flag.kind).join(','), 'aeOver,cpOver');
      assertEqual(byAcr.CPOVER.flags[1].over, 10000);
      assertTrue(!byAcr.CLEAN, 'en dessous de l\'attribué et dans le rythme : rien');
      assertEqual(result.conso.over, 2);
      assertEqual(result.conso.overAmount, 20000 + 50000, 'le plus gros dépassement de chaque projet (AE 50 000 pour CPOVER)');
      assertEqual(result.conso.items[0].project.acronyme, 'CPOVER', 'les dépassements d\'abord, le plus gros en tête');
    });

    it('sous-consommation (CP) : retard de paiement sur le temps écoulé, mêmes seuils et même horizon que le rythme d\'engagement', function () {
      const projets = [
        base(1, 'CPHIGH', 'en cours', Object.assign({ Ligne_OPE: ['L', 1] }, dates)),
        base(2, 'CPMID', 'en cours', Object.assign({ Ligne_OPE: ['L', 2] }, dates)),
        base(3, 'CPOK', 'en cours', Object.assign({ Ligne_OPE: ['L', 3] }, dates)),
        base(4, 'CPFAR', 'en cours', { Ligne_OPE: ['L', 1], Instance_ratache_date: UTC(2026, 11, 1), Date_limite_financement: UTC(2028, 11, 1) })
      ];
      const lignes = [
        { id: 1, N_OPE: 'OPE-1', Montant_attribue: 100000, Consomme_AE: 90000, totalCPConsomme: 30000 },
        { id: 2, N_OPE: 'OPE-2', Montant_attribue: 100000, Consomme_AE: 90000, totalCPConsomme: 65000 },
        { id: 3, N_OPE: 'OPE-3', Montant_attribue: 100000, Consomme_AE: 90000, totalCPConsomme: 80000 }
      ];
      const result = alerts(projets, lignes, { horizon: 3 });
      const byAcr = Object.fromEntries(result.conso.items.map(item => [item.project.acronyme, item]));
      assertEqual(byAcr.CPHIGH.flags[0].kind, 'cpUnder');
      assertEqual(byAcr.CPHIGH.flags[0].risk, 'high', '30 % payés pour 88 % du temps : 58 points');
      assertEqual(byAcr.CPMID.flags[0].risk, 'mid', '65 % payés pour 88 % du temps : 23 points');
      assertTrue(!byAcr.CPOK, '80 % payés : 8 points de retard seulement');
      assertTrue(!byAcr.CPFAR, 'échéance dans 2 ans : hors horizon');
      assertEqual(result.conso.under, 2);
    });

    it('échéance passée : l\'attribué non consommé (CP) est signalé, pas quand tout est consommé', function () {
      const late = { Instance_ratache_date: UTC(2025, 1, 1), Date_limite_financement: UTC(2026, 10, 1) };
      const projets = [base(1, 'RESTE', 'En retard', Object.assign({ Ligne_OPE: ['L', 1] }, late)), base(2, 'SOLDE', 'En retard', Object.assign({ Ligne_OPE: ['L', 2] }, late))];
      const lignes = [{ id: 1, N_OPE: 'OPE-1', Montant_attribue: 100000, Consomme_AE: 100000, totalCPConsomme: 60000 }, { id: 2, N_OPE: 'OPE-2', Montant_attribue: 100000, Consomme_AE: 100000, totalCPConsomme: 100000 }];
      const result = alerts(projets, lignes, { horizon: 3 });
      const item = result.conso.items.find(entry => entry.project.acronyme === 'RESTE');
      assertEqual(item.flags[0].risk, 'late');
      assertTrue(!result.conso.items.some(entry => entry.project.acronyme === 'SOLDE'));
    });

    it('le badge compte des projets distincts (un projet en alerte de deux familles compte une fois) ; la puce de la liste dit « dépassé » ou « CP lents »', function () {
      const projets = [base(1, 'SLOWOVER', 'en cours', Object.assign({ Ligne_OPE: ['L', 1] }, dates)), base(2, 'SLOWPAY', 'en cours', Object.assign({ Ligne_OPE: ['L', 2], Instance_ratache_date: UTC(2026, 6, 1) }, { Date_limite_financement: UTC(2026, 12, 20) }))];
      const lignes = [
        { id: 1, N_OPE: 'OPE-1', Montant_attribue: 100000, Consomme_AE: 120000, totalCPConsomme: 100000 },
        { id: 2, N_OPE: 'OPE-2', Montant_attribue: 100000, Consomme_AE: 100000, totalCPConsomme: 20000 }
      ];
      const result = alerts(projets, lignes);
      assertEqual(result.counts.conso, 2);
      assertTrue(result.counts.total <= result.counts.ope + result.counts.ech + result.counts.conso);
      assertEqual(result.counts.total, new Set([].concat(result.ope.items, result.ech.items, result.conso.items).map(item => item.project.id)).size);
      assertEqual(A().chipFor(result, 1).label, 'dépassé');
      assertEqual(A().chipFor(result, 1).tab, result.ech.items.some(item => item.project.id === 1) ? 'ech' : 'conso');
      const only = alerts([projets[0]], [lignes[0]], { horizon: 3 });
      assertEqual(A().chipFor(only, 1).tab, 'conso', 'sans alerte d\'échéance, la puce ouvre la consommation');
    });

    it('seuls les projets suivis (en cours, en retard) alertent ; sans attribué, rien à comparer', function () {
      const projets = [
        base(1, 'ATTENTE', 'En attente des dispo des fonds', Object.assign({ Ligne_OPE: ['L', 1] }, dates)),
        base(2, 'ZERO', 'en cours', Object.assign({ Ligne_OPE: ['L', 2] }, dates))
      ];
      const lignes = [{ id: 1, N_OPE: 'OPE-1', Montant_attribue: 10, Consomme_AE: 99, totalCPConsomme: 99 }, { id: 2, N_OPE: 'OPE-2', Consomme_AE: 99, totalCPConsomme: 99 }];
      assertEqual(alerts(projets, lignes).conso.items.length, 0);
    });

    it('la date de l\'instance fait foi pour le rythme des CP comme des AE (Date_debut_Projet seulement en dernier recours)', function () {
      const row = { Ligne_OPE: ['L', 1], Date_limite_financement: UTC(2027, 1, 3), Date_debut_Projet: UTC(2026, 9, 1) };
      const lignes = [{ id: 1, N_OPE: 'OPE-1', Montant_attribue: 100000, Consomme_AE: 100000, totalCPConsomme: 62000 }];
      const withInstance = alerts([base(1, 'INST', 'en cours', Object.assign({ Instance_ratache_date: UTC(2026, 1, 28) }, row))], lignes);
      const operational = alerts([base(1, 'OPER', 'en cours', row)], lignes);
      assertEqual(withInstance.conso.items[0].metrics.start, '2026-01-28');
      assertTrue(withInstance.conso.items[0].metrics.elapsed > 0.8, 'depuis l\'instance : ~88 % du temps écoulé, 62 % payés = 26 points de retard');
      assertEqual(operational.conso.items.length, 0, 'depuis le démarrage opérationnel de septembre (68 % du temps écoulé), le même projet n\'a que 6 points de retard : dans le rythme');
    });
  });

  // ===========================================================================================================
  describe('Dashboard — bailleur lu sur la ligne OPE (Lignes_OPE.Bailleur), plus sur Projets pour un projet importé', function () {
    const bailleurOf = (projet, lignes) => build([projet], lignes).projects[0].opes[0].bailleur;

    it('la ligne OPE décide quand elle porte un bailleur, même si Projets.Bailleur dit autre chose', function () {
      const projet = base(1, 'IMP', 'en cours', { Ligne_OPE: ['L', 1], Bailleur: 'Idex' });
      assertEqual(bailleurOf(projet, [{ id: 1, N_OPE: 'OPE-1', Bailleur: ['L', 'InnovationS'] }]), 'InnovationS');
      assertEqual(bailleurOf(projet, [{ id: 1, N_OPE: 'OPE-1', Bailleur: ['L', 'Idex'] }]), 'Idex');
      assertEqual(bailleurOf(Object.assign({}, projet, { Bailleur: '' }), [{ id: 1, N_OPE: 'OPE-1', Bailleur: ['L', 'Idex'] }]), 'Idex');
    });

    it('sans bailleur sur la ligne (projet pas encore importé), repli sur Projets.Bailleur ; une OPE InnovationS + Idex compte côté InnovationS', function () {
      const projet = base(1, 'OLD', 'en cours', { Ligne_OPE: ['L', 1], Bailleur: 'Idex' });
      assertEqual(bailleurOf(projet, [{ id: 1, N_OPE: 'OPE-1' }]), 'Idex');
      assertEqual(bailleurOf(projet, [{ id: 1, N_OPE: 'OPE-1', Bailleur: ['L'] }]), 'Idex', 'liste vide = pas de bailleur noté');
      assertEqual(bailleurOf(projet, [{ id: 1, N_OPE: 'OPE-1', Bailleur: ['L', 'Idex', 'InnovationS'] }]), 'InnovationS', 'part Idex non séparable : l\'OPE reste dans la vue InnovationS');
      assertEqual(L().bailleurClass(bailleurOf(projet, [{ id: 1, N_OPE: 'OPE-1', Bailleur: ['L', 'Région'] }])), 'idx', 'un autre financeur que InnovationS est hors de la vue par défaut');
    });

    // L'import crée `Lignes_OPE.Bailleur` en liste de références vers Grands_Programmes (30/11/2026) : Grist rend des identifiants, pas des noms.
    it('une liste de références vers Grands_Programmes est lue par le nom du grand programme (jamais l\'identifiant, qui ferait passer toute OPE pour « Idex »)', function () {
      const grandsProgrammes = [{ id: 1, Nom: 'InnovationS' }, { id: 2, Nom: 'IdEx' }, { id: 3, Nom: 'PUI' }];
      const projet = base(1, 'REF', 'en cours', { Ligne_OPE: ['L', 1] });
      const bailleur = (value, grands) => L().buildDataset({ projets: [projet], programmes: [], lignes: [{ id: 1, N_OPE: 'OPE-1', Bailleur: value }], depenses: [], grandsProgrammes: grands }).projects[0].opes[0].bailleur;
      assertEqual(bailleur(['L', 1], grandsProgrammes), 'InnovationS');
      assertEqual(L().bailleurClass(bailleur(['L', 1], grandsProgrammes)), 'inn', 'InnovationS reste dans la vue par défaut');
      assertEqual(bailleur(['L', 2], grandsProgrammes), 'IdEx');
      assertEqual(L().bailleurClass(bailleur(['L', 3], grandsProgrammes)), 'idx', 'un autre grand programme est hors de la vue par défaut');
      assertEqual(bailleur(['L', 2, 1], grandsProgrammes), 'InnovationS', 'InnovationS + IdEx : l\'OPE reste côté InnovationS');
      assertEqual(bailleur(['L', 2], []), 'InnovationS', 'table Grands_Programmes illisible : pas de bailleur noté (repli sur Projets, InnovationS par défaut), pas « Idex » ni un numéro');
      assertEqual(bailleur(['L', 99], grandsProgrammes), 'InnovationS', 'identifiant inconnu ignoré (même repli)');
    });
  });
})();
