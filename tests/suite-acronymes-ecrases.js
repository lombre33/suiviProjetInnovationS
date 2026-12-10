/**
 * Non-regression suite : les acronymes ÉCRASÉS par une écriture croisée sont retrouvés dans le journal de l'import et rétablis — 10/12/2026.
 *
 * Antoine (10/12, SPARK) : trois projets de Grist s'appellent « Advancing Ebselen » (75 000 € chacun), en face de « Advancing Ebselen », de « Clinical diagnostic tool » et de « Long-read sequencing » ;
 * « les écritures croisées passées ont renommé des projets de Grist ». Le journal de l'import (Import_Journal) a gardé l'acronyme d'avant : `StructureCompareLogic.overwrittenNamesOf` le rend, la page
 * le montre dans un bandeau et UN bouton le remet, en un lot annulable (end-to-end : suite-controle-ecrire-bout-en-bout.js).
 *
 * Règle générale (jamais un doute, seulement une preuve du journal) :
 *   1. l'acronyme d'avant est celui de la dernière écriture NON annulée du journal, et seulement si l'acronyme d'aujourd'hui est exactement ce qu'elle a écrit ;
 *   2. un nom pris volontairement à UB Invest (le dossier relié porte ce nom) n'est jamais « écrasé » ;
 *   3. le croisement est prouvé par un autre projet : le nom est celui d'un dossier relié à un AUTRE projet, ou porté par un autre projet de Grist (un renommage d'UB Invest ne l'est pas) ;
 *   4. sa propre réparation n'est jamais reproposée (le rétablissement est l'inverse exact d'une écriture plus ancienne) ;
 *   5. sans journal, rien n'est proposé (rien n'est inventé).
 */
(function () {
  'use strict';

  const K = () => window.__cgKit;
  const S = () => window.StructureCompareLogic;
  const SPARK = ['Advancing Ebselen', 'Clinical diagnostic tool', 'Long-read sequencing'];

  // Grist après les écritures croisées : les projets 2 et 3 s'appellent comme le dossier du projet 1 ; chaque projet reste relié à SON OPE (donc à SON dossier d'UB Invest).
  const grist = extra => {
    const k = K();
    return Object.assign({
      projets: [
        k.proj(1, SPARK[0], { Ligne_OPE: ['L', 1] }),
        k.proj(2, SPARK[0], { Projet: 'Clinical diagnostic tool : outil de diagnostic', Ligne_OPE: ['L', 2] }),
        k.proj(3, SPARK[0], { Projet: 'Long-read sequencing : séquençage long', Ligne_OPE: ['L', 3] })
      ],
      lignes: [k.lg(1, 'OPE-2026-0690', { Montant_attribue: 75000 }), k.lg(2, 'OPE-2026-0697', { Montant_attribue: 75000 }), k.lg(3, 'OPE-2026-0701', { Montant_attribue: 75000 })],
      rows: [
        k.exp(1, SPARK[0], 'OPE-2026-0690', 'InnovationS', { Montant_attribue: 75000, Programme: 'SPARK' }),
        k.exp(2, SPARK[1], 'OPE-2026-0697', 'InnovationS', { Montant_attribue: 75000, Programme: 'SPARK' }),
        k.exp(3, SPARK[2], 'OPE-2026-0701', 'InnovationS', { Montant_attribue: 75000, Programme: 'SPARK' })
      ]
    }, extra);
  };
  const input = extra => Object.assign({
    lots: [], programmes: [{ id: 1, Programme: 'SPARK' }], structures: [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire un' }],
    grandsProgrammes: [{ id: 1, Nom: 'InnovationS' }], journal: [], now: Date.UTC(2026, 11, 10)
  }, grist(), extra);
  // Une écriture du journal sur l'acronyme d'un projet.
  let journalId = 0;
  const op = (projectId, from, to, extra) => Object.assign({
    id: ++journalId, Lot: 'LOT-2026-12-09T10-00-00', Horodatage: '2026-12-09T10:00:00.000Z', Table_modifiee: 'Projets', Ligne: projectId, Operation: 'modif',
    Apres: JSON.stringify({ Acronyme: to }), Avant: JSON.stringify({ Acronyme: from }), Annule: false
  }, extra);
  const SPARK_JOURNAL = () => [op(2, SPARK[1], SPARK[0]), op(3, SPARK[2], SPARK[0])];
  const found = journal => S().compute(input({ journal })).overwritten;
  const summary = list => list.map(item => `${item.id}:${item.from}→${item.to}`).sort();

  describe('Acronymes écrasés — retrouvés dans le journal de l\'import (règles pures)', function () {
    it('SPARK (Antoine, 10/12) : les deux projets écrasés retrouvent leur acronyme d\'avant ; le projet 1, qui porte bien le nom de son dossier, n\'est pas touché', function () {
      const model = S().compute(input({ journal: SPARK_JOURNAL() }));
      assertTrue(model.ready, 'la comparaison est calculée');
      assertDeepEqual(summary(model.overwritten), ['2:Advancing Ebselen→Clinical diagnostic tool', '3:Advancing Ebselen→Long-read sequencing']);
    });

    it('sans journal (ou un journal vide, ou sans écriture sur Projets) : rien n\'est proposé, rien n\'est inventé', function () {
      assertDeepEqual(found([]), []);
      assertDeepEqual(found(undefined), []);
      assertDeepEqual(found([op(2, SPARK[1], SPARK[0], { Table_modifiee: 'Lignes_OPE' }), op(3, SPARK[2], SPARK[0], { Operation: 'ajout' })]), []);
      assertDeepEqual(found([op(2, SPARK[1], SPARK[0], { Avant: 'pas du JSON' }), op(3, '', SPARK[0])]), [], 'une écriture illisible ou sans acronyme d\'avant ne propose rien');
    });

    it('une écriture ANNULÉE du journal ne compte pas : l\'import l\'a déjà défaite', function () {
      assertDeepEqual(summary(found([op(2, SPARK[1], SPARK[0], { Annule: true }), op(3, SPARK[2], SPARK[0])])), ['3:Advancing Ebselen→Long-read sequencing']);
    });

    it('l\'acronyme a changé depuis la dernière écriture du journal (modifié à la main) : on ne l\'écrase pas', function () {
      // Le projet 2 a été renommé à la main « Long-read sequencing » (le nom d'un autre dossier) APRÈS l'écriture du journal : l'écriture du journal n'est plus ce qu'il porte, rien à défaire.
      const projets = grist().projets.map(item => (item.id === 2 ? Object.assign({}, item, { Acronyme: SPARK[2] }) : item));
      const model = S().compute(input({ projets, journal: SPARK_JOURNAL() }));
      assertDeepEqual(summary(model.overwritten), ['3:Advancing Ebselen→Long-read sequencing']);
    });

    it('un nom pris VOLONTAIREMENT à UB Invest n\'est jamais « écrasé » : le dossier relié porte exactement ce nom', function () {
      // Le projet 3 est une copie qui porte le même acronyme (cas « Acronyme identique, à distinguer ») : même avec un autre projet au même nom, le projet 2 porte le nom de SON dossier.
      const projets = grist().projets.map(item => (item.id === 2 || item.id === 3 ? Object.assign({}, item, { Acronyme: SPARK[1] }) : item));
      const model = S().compute(input({ projets, journal: [op(2, 'Ancien nom du projet 2', SPARK[1])] }));
      assertDeepEqual(model.overwritten, [], 'le journal est celui d\'une écriture « Prendre UB Invest » normale (acronyme de Grist = nom du dossier)');
    });

    it('UB Invest a renommé son dossier APRÈS la dernière écriture : l\'ancien nom n\'est celui d\'aucun autre projet, rien n\'est proposé (ce n\'est pas un croisement)', function () {
      const projets = grist().projets.map(item => (item.id === 2 ? Object.assign({}, item, { Acronyme: 'Ancien nom UB Invest' }) : item));
      const model = S().compute(input({ projets, journal: [op(2, 'Tout premier nom', 'Ancien nom UB Invest')] }));
      assertDeepEqual(model.overwritten, [], 'sans autre projet qui porte ce nom, rien ne prouve un écrasement');
    });

    it('le rétablissement n\'est JAMAIS reproposé comme un écrasement : il est l\'inverse exact d\'une écriture plus ancienne', function () {
      // 2 : « Clinical diagnostic tool » → « Advancing Ebselen » (écrasement), puis rétabli ; l'acronyme d'aujourd'hui est « Clinical diagnostic tool » : rien à faire.
      const projets = grist().projets.map(item => (item.id === 2 ? Object.assign({}, item, { Acronyme: 'Clinical diagnostic tool (Grist)' }) : item));
      const journal = [op(2, 'Clinical diagnostic tool (Grist)', SPARK[0]), op(2, SPARK[0], 'Clinical diagnostic tool (Grist)')];
      assertDeepEqual(S().compute(input({ projets, journal })).overwritten, []);
      // Même situation mais l'acronyme rétabli est le nom d'un autre projet : sans la règle de l'inverse exact, le bandeau proposerait de défaire sa propre réparation.
      const crossed = grist().projets.map(item => (item.id === 2 ? Object.assign({}, item, { Acronyme: SPARK[2] }) : item));
      const both = [op(2, SPARK[2], SPARK[0]), op(2, SPARK[0], SPARK[2])];
      assertDeepEqual(S().compute(input({ projets: crossed, journal: both })).overwritten, [], 'le rétablissement ne se propose pas lui-même');
      // Le rétablissement ANNULÉ (Ctrl+Z dans l'import) : l'écrasement est de nouveau là, proposé de nouveau.
      const undone = [op(2, SPARK[1], SPARK[0]), op(2, SPARK[0], SPARK[1], { Annule: true }), op(3, SPARK[2], SPARK[0])];
      assertDeepEqual(summary(found(undone)), ['2:Advancing Ebselen→Clinical diagnostic tool', '3:Advancing Ebselen→Long-read sequencing']);
    });

    it('plusieurs écrasements d\'affilée : on rend l\'acronyme d\'AVANT la dernière écriture (jamais celui d\'il y a deux écritures)', function () {
      const journal = [op(2, 'Tout premier', SPARK[1]), op(2, SPARK[1], SPARK[0])];
      assertDeepEqual(summary(found(journal)), ['2:Advancing Ebselen→Clinical diagnostic tool']);
    });

    it('PROPRIÉTÉ : rétablir tout ce qui est proposé (et le journaliser comme l\'import le fait) ne laisse plus rien à proposer', function () {
      let journal = SPARK_JOURNAL(), projets = grist().projets;
      for (let round = 0; round < 3; round += 1) {
        const list = S().compute(input({ projets, journal })).overwritten;
        if (!list.length) break;
        list.forEach(item => {
          journal = journal.concat([op(item.id, item.from, item.to)]);
          projets = projets.map(project => (project.id === item.id ? Object.assign({}, project, { Acronyme: item.to }) : project));
        });
      }
      assertDeepEqual(S().compute(input({ projets, journal })).overwritten, [], 'après le rétablissement, plus aucun acronyme écrasé');
      assertDeepEqual(projets.map(project => project.Acronyme), [SPARK[0], SPARK[1], SPARK[2]], 'chaque projet a retrouvé son acronyme d\'avant');
    });

    it('deux projets de Grist au même acronyme SANS dossier relié : le croisement est prouvé par l\'autre projet qui porte le nom', function () {
      const k = K();
      const projets = [k.proj(1, 'Doublon écrasé'), k.proj(2, 'Doublon écrasé')];
      const model = S().compute(input({ projets, lignes: [], rows: [k.exp(9, 'Un dossier sans rapport', 'OPE-2026-9999', 'InnovationS', { Programme: 'SPARK' })], journal: [op(2, 'Nom d\'avant', 'Doublon écrasé')] }));
      assertDeepEqual(summary(model.overwritten), ['2:Doublon écrasé→Nom d\'avant']);
    });
  });
})();
