/**
 * Non-regression suite : une ligne de financement d'UB Invest = UNE ligne lue, quel que soit le nombre d'envois du script — 10/12/2026.
 *
 * Antoine : OPE-2026-0728 « Couplage multi-fidélité » : « sur UB Invest il n'y en a qu'une » (2026, 67 500 €, InnovationS), le contrôle de gestion affichait « 1 OPE · 3 lignes · 202 500 » et en déduisait
 * « Montant différent » ; OPE-2026-0697 : « 1 OPE · 2 lignes ». Chaque envoi du script ajoute TOUTES ses lignes dans Import_Financements ; la ligne budgétaire (CRB / SO / sous-SO) est un attribut de l'OPE qui se remplit
 * au fil des envois pour une OPE neuve (vide, puis « 610 DSIN / 6110R IMB », puis complétée). Avec la ligne budgétaire dans la clé de la ligne, chaque variante gardait sa « dernière version » et leurs montants s'additionnaient.
 *
 *  - UB Invest EST ce que contient son DERNIER envoi (chaque envoi pousse toutes ses lignes) : une ligne d'un envoi plus ancien (variante, renommée, disparue) n'est jamais lue ;
 *  - propriété générale : pour toute OPE, la somme des lignes lues = la somme des financements du DERNIER envoi (jamais plus), partout où l'export est additionné (lecture de l'export, Dashboard, contrôle de gestion) ;
 *  - ce qui est réellement distinct le reste : deux financeurs sur une OPE, une OPE partagée entre projets, un montant qui change d'un envoi à l'autre (la dernière valeur gagne).
 * Aucune donnée réelle : noms et montants fictifs (hors les deux cas signalés, dont seuls les montants et noms de l'écran sont repris).
 */
(function () {
  'use strict';

  const L = () => window.ImportHistoriqueLogic;
  const S = () => window.StructureCompareLogic;
  const D = () => window.DashboardLogic;
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const NOW = Date.UTC(2026, 11, 10);
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }];
  const STRUCTURES = [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire un' }];

  let nextId = 1;
  const send = (lot, projet, ope, financeur, montant, ligne, extra) => Object.assign({
    id: nextId++, Lot: lot, Programme: 'FARE', Projet: projet, Financeur: financeur, Financeurs_du_projet: financeur, N_OPE: ope, Ligne_budgetaire: ligne,
    Date_debut: UTC(2026, 11, 16), Date_fin: UTC(2028, 5, 31), Structure: 'LAB1', Montant_attribue: montant, Attribue_2026: montant, Statuts: 'Accepté'
  }, extra);
  const lot = n => `2026-12-${String(n).padStart(2, '0')}T08:00:00Z`;
  const sumOf = (lines, ope) => lines.filter(line => line.N_OPE === ope).reduce((total, line) => total + (Number(line.Montant_attribue) || 0), 0);
  const nodeOf = (model, name) => model.programmes.flatMap(group => group.projects).find(node => node.name === name);
  const control = (rows, projets, lignes) => S().compute({ rows, lots: [], projets, lignes, programmes: PROGRAMMES, structures: STRUCTURES, grandsProgrammes: [{ id: 1, Nom: 'InnovationS' }], now: NOW });

  // Le cas d'Antoine : une seule ligne chez UB Invest, vue dans trois envois dont la ligne budgétaire de l'OPE se remplit.
  const COUPLAGE = 'Couplage multi-fidélité', OPE_0728 = 'OPE-2026-0728';
  const couplageRows = () => [
    send(lot(8), COUPLAGE, OPE_0728, 'InnovationS', 67500, ''),
    send(lot(9), COUPLAGE, OPE_0728, 'InnovationS', 67500, '610 DSIN / 6110R IMB'),
    send(lot(10), COUPLAGE, OPE_0728, 'InnovationS', 67500, 'UNIV BDX / 610 DSIN / 6110R IMB / NC')
  ];

  describe('Import UB Invest — un financement d\'UB Invest n\'est lu qu\'UNE fois, même vu dans plusieurs envois', function () {
    it('le cas d\'Antoine (OPE-2026-0728) : trois envois du même financement de 67 500 € → UNE ligne, 67 500 €, celle du dernier envoi', function () {
      const versions = L().latestVersions(window.ImportLotsLogic.activeRows(couplageRows(), []));
      assertEqual(versions.lines.length, 1, 'une ligne, pas ' + versions.lines.length);
      assertEqual(versions.lines[0].Montant_attribue, 67500);
      assertEqual(versions.lines[0].Ligne_budgetaire, 'UNIV BDX / 610 DSIN / 6110R IMB / NC', 'la dernière version de la ligne (son dernier envoi)');
    });

    it('le contrôle de gestion dit « 1 OPE · 1 ligne · 67 500 » et aucun « Montant différent » quand Grist porte 67 500', function () {
      const projets = [{ id: 1, Acronyme: COUPLAGE, Projet: COUPLAGE, Programme: 1, Ligne_OPE: ['L', 1], Type_projet: 'Projet' }];
      const lignes = [{ id: 1, N_OPE: OPE_0728, installe_chez: 1, Type_ligne_OPE: 'Projet', Montant_attribue: 67500, Bailleur: ['L'] }];
      const node = nodeOf(control(couplageRows(), projets, lignes), COUPLAGE);
      assertEqual(node.opes.length, 1);
      assertEqual(node.opes[0].lines.length, 1, 'une seule ligne côté UB Invest : ' + node.opes[0].lines.map(line => line.ligne || '(vide)').join(' | '));
      assertEqual(node.ubAtt, 67500, 'total UB Invest du dossier');
      assertFalse(node.flags.has('valeurs'), 'aucun écart de montant ni d\'acronyme (« Montant différent ») : ' + Array.from(node.flags).join(', '));
    });

    it('OPE-2026-0697 (2 lignes sur l\'écran d\'Antoine) : le même financement vu avec puis sans ligne budgétaire = 1 ligne', function () {
      const rows = [send(lot(8), 'Clinical diagnostic tool', 'OPE-2026-0697', 'InnovationS', 75000, ''), send(lot(9), 'Clinical diagnostic tool', 'OPE-2026-0697', 'InnovationS', 75000, '660 NEURO / 6621R INC')];
      const lines = L().latestVersions(window.ImportLotsLogic.activeRows(rows, [])).lines;
      assertEqual(lines.length, 1); assertEqual(lines[0].Montant_attribue, 75000);
    });

    it('PROPRIÉTÉ GÉNÉRALE : pour chaque OPE, somme lue = somme des financements du DERNIER envoi, en lecture de l\'export, au Dashboard et au contrôle de gestion', function () {
      // 7 envois ; 9 OPE de montants différents ; la ligne budgétaire de chaque OPE change d'un envoi à l'autre (vide, courte, longue) ; une OPE a deux financeurs, une est partagée par trois projets.
      const variants = ['', '610 DSIN / 6110R IMB', 'UNIV BDX / 610 DSIN / 6110R IMB / NC', 'CRB1', 'CRB1 / SO1', '   '];
      const opes = Array.from({ length: 9 }, (_, i) => `OPE-2026-${String(700 + i).padStart(4, '0')}`);
      const rows = [];
      const lastAmounts = new Map(); // OPE → somme du dernier envoi
      for (let n = 1; n <= 7; n++) {
        opes.forEach((ope, i) => {
          const variant = variants[(n * 5 + i * 3) % variants.length];
          const base = 10000 * (i + 1) + 125.5 * (i % 3);
          const amount = n === 7 && i === 4 ? base + 2500 : base; // une OPE voit son montant changer au dernier envoi : la dernière valeur gagne
          if (i === 2) { // deux financeurs : deux lignes, toujours
            rows.push(send(lot(n), 'Projet deux financeurs', ope, 'InnovationS', amount, variant), send(lot(n), 'Projet deux financeurs', ope, 'IDEX', amount / 2, variant));
            if (n === 7) lastAmounts.set(ope, amount + amount / 2);
          } else if (i === 6) { // OPE partagée : trois projets, chacun sa part
            ['Projet RH A', 'Projet RH B', 'Projet RH C'].forEach((projet, j) => rows.push(send(lot(n), projet, ope, 'InnovationS', amount / 3 + j, variant)));
            if (n === 7) lastAmounts.set(ope, amount + 3);
          } else {
            rows.push(send(lot(n), `Projet ${i}`, ope, 'InnovationS', amount, variant));
            if (n === 7) lastAmounts.set(ope, amount);
          }
        });
      }
      const lines = L().latestVersions(window.ImportLotsLogic.activeRows(rows, [])).lines;
      const exported = D().exportLines(rows, []);
      opes.forEach(ope => {
        assertTrue(Math.abs(sumOf(lines, ope) - lastAmounts.get(ope)) < 0.005, `${ope} : lu ${sumOf(lines, ope)} au lieu de ${lastAmounts.get(ope)} (derniers envois)`);
        assertTrue(Math.abs(sumOf(exported, ope) - lastAmounts.get(ope)) < 0.005, `${ope} (Dashboard) : ${sumOf(exported, ope)} au lieu de ${lastAmounts.get(ope)}`);
      });
      // Contrôle de gestion : chaque dossier à une OPE par projet donne, côté UB Invest, exactement le montant de son OPE.
      const single = [0, 1, 3, 4, 5, 7, 8];
      const projets = single.map((i, index) => ({ id: index + 1, Acronyme: `Projet ${i}`, Projet: `Projet ${i}`, Programme: 1, Ligne_OPE: ['L', index + 1], Type_projet: 'Projet' }));
      const lignes = single.map((i, index) => ({ id: index + 1, N_OPE: opes[i], installe_chez: 1, Type_ligne_OPE: 'Projet', Montant_attribue: lastAmounts.get(opes[i]), Bailleur: ['L'] }));
      const model = control(rows, projets, lignes);
      single.forEach(i => {
        const node = nodeOf(model, `Projet ${i}`);
        assertTrue(!!node, `Projet ${i} est dans le contrôle`);
        assertTrue(Math.abs(node.ubAtt - lastAmounts.get(opes[i])) < 0.005, `Projet ${i} : UB Invest ${node.ubAtt} au lieu de ${lastAmounts.get(opes[i])} (${node.opes.map(ope => ope.lines.length + ' lignes').join(', ')})`);
        assertEqual(node.opes[0].lines.length, 1, `Projet ${i} : une ligne`);
      });
    });

    it('ce qui est réellement distinct le reste : deux financeurs sur la même OPE (2 lignes), un montant qui change (la dernière valeur gagne)', function () {
      const rows = [
        send(lot(8), 'Projet X', 'OPE-2026-0100', 'InnovationS', 40000, 'A'), send(lot(8), 'Projet X', 'OPE-2026-0100', 'IDEX', 27500, 'A'),
        send(lot(9), 'Projet X', 'OPE-2026-0100', 'InnovationS', 45000, 'A / B'), send(lot(9), 'Projet X', 'OPE-2026-0100', 'IDEX', 27500, 'A / B')
      ];
      const lines = L().latestVersions(window.ImportLotsLogic.activeRows(rows, [])).lines;
      assertEqual(lines.length, 2);
      assertEqual(lines.find(line => line.Financeur === 'InnovationS').Montant_attribue, 45000, 'le montant du dernier envoi');
      assertEqual(sumOf(lines, 'OPE-2026-0100'), 72500);
    });

    it('UB Invest = le DERNIER envoi, tel quel : une ligne qui n\'y est plus (ou renommée) n\'est plus lue, ni côté export, ni au Dashboard, ni comme dossier du contrôle', function () {
      const rows = [
        send(lot(8), 'Ancien nom', 'OPE-2026-0200', 'InnovationS', 30000, 'X'), send(lot(8), 'Projet stable', 'OPE-2026-0201', 'InnovationS', 10000, 'Y'), send(lot(8), 'Ligne disparue', 'OPE-2026-0202', 'InnovationS', 5000, 'Z'),
        send(lot(9), 'Nouveau nom', 'OPE-2026-0200', 'InnovationS', 30000, 'X'), send(lot(9), 'Projet stable', 'OPE-2026-0201', 'InnovationS', 10000, 'Y')
      ];
      const lines = L().latestVersions(window.ImportLotsLogic.activeRows(rows, [])).lines;
      assertDeepEqual(lines.map(line => line.Projet).sort(), ['Nouveau nom', 'Projet stable']);
      assertEqual(sumOf(D().exportLines(rows, []), 'OPE-2026-0200'), 30000, 'l\'OPE renommée n\'est pas comptée deux fois');
      assertEqual(sumOf(D().exportLines(rows, []), 'OPE-2026-0202'), 0, 'une ligne absente du dernier envoi n\'est plus UB Invest');
      const projets = [{ id: 1, Acronyme: 'Nouveau nom', Projet: 'Nouveau nom', Programme: 1, Ligne_OPE: ['L', 1], Type_projet: 'Projet' }];
      const lignes = [{ id: 1, N_OPE: 'OPE-2026-0200', installe_chez: 1, Type_ligne_OPE: 'Projet', Montant_attribue: 30000, Bailleur: ['L'] }];
      const model = control(rows, projets, lignes);
      const names = model.programmes.flatMap(group => group.projects).map(node => node.name);
      assertFalse(names.includes('Ancien nom') || names.includes('Ligne disparue'), 'aucun dossier d\'un ancien envoi : ' + names.join(', '));
      assertDeepEqual((model.excluded || []).map(item => item.name), [], 'ni dans les « non affichés » : ' + JSON.stringify(model.excluded));
    });

    it('un dernier envoi refusé, annulé, incomplet (non validé) ou d\'essai ne compte pas : UB Invest redevient le dernier envoi qui compte', function () {
      const full = [send(lot(8), COUPLAGE, OPE_0728, 'InnovationS', 67500, 'A')];
      const lots = status => [{ id: 1, Lot: lot(8), Statut: 'Valide' }, { id: 2, Lot: lot(9), Statut: status }];
      ['Refuse', 'Annule'].forEach(status => {
        const rows = full.concat([send(lot(9), COUPLAGE, OPE_0728, 'InnovationS', 99999, 'B')]);
        assertEqual(sumOf(D().exportLines(rows, lots(status)), OPE_0728), 67500, status);
      });
      const half = [send(lot(9), COUPLAGE, OPE_0728, 'InnovationS', 99999, 'B')]; half[0].Lignes_du_lot = 5; // 1 ligne reçue sur 5 annoncées
      assertEqual(sumOf(D().exportLines(full.concat(half), lots('A valider')), OPE_0728), 67500, 'envoi incomplet non validé');
      assertEqual(sumOf(D().exportLines(full.concat([send('essai 1', COUPLAGE, OPE_0728, 'InnovationS', 99999, 'B')]), []), OPE_0728), 67500, 'essai');
    });

    it('deux lignes budgétaires DU MÊME dernier envoi restent deux lignes (UB Invest, tel quel : on ne fusionne rien)', function () {
      const rows = [send(lot(9), 'Projet RH', 'OPE-2024-0609', 'InnovationS', 4000, 'CRB / SO'), send(lot(9), 'Projet RH', 'OPE-2024-0609', 'InnovationS', 4000, 'CRB / AUTRE')];
      assertEqual(L().latestVersions(window.ImportLotsLogic.activeRows(rows, [])).lines.length, 2);
    });

    // --- La boucle « avant / après » d'Antoine (10/12, OPE 0792 « Nouvelles céramiques » et OPE 0426) : après « Écrire maintenant », DEUX dossiers se lisaient « NanOVEctors_Lysoso ». ----------------------------------
    // Une OPE vue sous deux noms dans deux envois donnait DEUX dossiers qui se rapprochent du MÊME projet de Grist (par le N° OPE) : chacun propose son nom, et corriger l'un défait l'autre, sans fin. Une OPE n'a qu'UN
    // nom dans UB Invest, celui du dernier envoi : corriger un acronyme règle le dossier, il n'en reste aucun autre qui réclame l'ancien nom.
    it('BOUCLE avant/après : une OPE renommée d\'un envoi à l\'autre est UN dossier, et « Prendre UB Invest » appliqué jusqu\'au bout converge en un seul clic (jamais l\'ancien nom qui revient)', function () {
      const OPE_A = 'OPE-2026-0426', OPE_B = 'OPE-2026-0792', OLD = 'Nouvelles céramiques', NEW = 'NanOVEctors_Lysoso';
      const rows = [
        send(lot(8), OLD, OPE_A, 'InnovationS', 14000, 'CRB / SO'), send(lot(8), OLD, OPE_B, 'InnovationS', 13000, 'CRB / SO'),
        send(lot(10), OLD, OPE_A, 'InnovationS', 14000, 'CRB / SO'), send(lot(10), NEW, OPE_B, 'InnovationS', 13000, 'CRB / SO')
      ];
      let projets = [
        { id: 1, Acronyme: OLD, Projet: OLD, Programme: 1, Ligne_OPE: ['L', 1], Type_projet: 'Projet' },
        { id: 2, Acronyme: OLD, Projet: OLD, Programme: 1, Ligne_OPE: ['L', 2], Type_projet: 'Projet' }
      ];
      const lignes = [
        { id: 1, N_OPE: OPE_A, installe_chez: 1, Type_ligne_OPE: 'Projet', Montant_attribue: 14000, Bailleur: ['L'] },
        { id: 2, N_OPE: OPE_B, installe_chez: 1, Type_ligne_OPE: 'Projet', Montant_attribue: 13000, Bailleur: ['L'] }
      ];
      const dossiers = model => model.programmes.flatMap(group => group.projects);
      assertDeepEqual(dossiers(control(rows, projets, lignes)).map(node => node.name).sort(), [NEW, OLD].sort(), 'un dossier par OPE, au nom du dernier envoi');
      let clicks = 0;
      for (; clicks < 6; clicks += 1) {
        const gap = dossiers(control(rows, projets, lignes)).find(node => node.nameGap && node.project);
        if (!gap) break;
        projets = projets.map(project => (Number(project.id) === Number(gap.project.id) ? Object.assign({}, project, { Acronyme: gap.name }) : project)); // « Prendre UB Invest : <nom> », un clic
      }
      assertEqual(clicks, 1, 'un seul clic règle tout (le projet de l\'OPE 0792 prend « ' + NEW + ' »), pas une boucle : ' + clicks + ' clics');
      assertDeepEqual(projets.map(project => project.Acronyme), [OLD, NEW], 'le projet de l\'OPE 0426 garde son nom, celui de l\'OPE 0792 prend le nouveau');
    });

    // --- « Ingénierie InnovationS : 10 projets · 1 non affiché » (Antoine, 10/12 : « lié à un autre financeur, pas nécessaire ») : un dossier n'est « non affiché » à cause d'un financeur que s'il l'est DANS LE DERNIER ENVOI. ---
    it('financeur décoché : un dossier dont l\'ancienne version d\'un ancien envoi avait un autre financeur n\'est jamais « non affiché » ; un dossier d\'un financeur décoché n\'est compté nulle part', function () {
      const rows = [
        send(lot(8), 'Projet X', 'OPE-2026-0300', 'IdEx', 5000, ''), send(lot(8), 'Projet Y', 'OPE-2026-0301', 'IdEx', 7000, ''), send(lot(8), 'Projet Z', 'OPE-2026-0302', 'IdEx', 900, ''), // Z a disparu d'UB Invest
        send(lot(10), 'Projet X', 'OPE-2026-0300', 'InnovationS', 5000, ''), send(lot(10), 'Projet Y', 'OPE-2026-0301', 'IdEx', 7000, '')
      ];
      const projets = [
        { id: 1, Acronyme: 'Projet X', Projet: 'Projet X', Programme: 1, Ligne_OPE: ['L', 1], Type_projet: 'Projet' },
        { id: 2, Acronyme: 'Projet Y', Projet: 'Projet Y', Programme: 1, Ligne_OPE: ['L', 2], Type_projet: 'Projet' }
      ];
      const lignes = [
        { id: 1, N_OPE: 'OPE-2026-0300', installe_chez: 1, Type_ligne_OPE: 'Projet', Montant_attribue: 5000, Bailleur: ['L', 1] },
        { id: 2, N_OPE: 'OPE-2026-0301', installe_chez: 1, Type_ligne_OPE: 'Projet', Montant_attribue: 7000, Bailleur: ['L', 2] }
      ];
      const run = fin => S().compute({ rows, lots: [], projets, lignes, programmes: PROGRAMMES, structures: STRUCTURES, grandsProgrammes: [{ id: 1, Nom: 'InnovationS' }, { id: 2, Nom: 'IdEx' }], fin, now: NOW });
      const names = model => model.programmes.flatMap(group => group.projects).map(node => node.name).sort();
      const inn = run('inn'), idex = run('idex'), both = run('both');
      assertDeepEqual(names(inn), ['Projet X'], 'sous InnovationS : seul le dossier InnovationS du dernier envoi');
      assertDeepEqual(inn.excluded, [], 'aucun « non affiché » : Projet Y (IdEx) n\'existe pas sous InnovationS : ' + JSON.stringify(inn.excluded));
      assertEqual(inn.counts.projects.exportTotal, 1, 'le compteur ne compte pas le dossier du financeur décoché');
      assertDeepEqual(names(idex), ['Projet Y'], 'sous IdEx : Projet X n\'est plus IdEx dans le dernier envoi, son ancienne version ne compte pas');
      assertDeepEqual(idex.excluded, [], 'ni « non affiché » sous IdEx : ' + JSON.stringify(idex.excluded));
      assertDeepEqual(names(both), ['Projet X', 'Projet Y']);
      assertDeepEqual(both.excluded, [], 'Projet Z a disparu d\'UB Invest (dernier envoi) : il n\'est pas « non affiché », il n\'existe plus : ' + JSON.stringify(both.excluded));
    });
  });
})();
