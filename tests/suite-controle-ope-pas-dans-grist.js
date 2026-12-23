/**
 * Non-regression suite : le « Déclaré UB Invest » du Contrôle de gestion compte AUSSI les OPE du dernier envoi qu'aucune ligne OPE de Grist ne porte encore.
 *
 * Antoine, 23/12/2026 : « j'ai un écart entre le total UB Invest indiqué dans le widget et le réel sur le site […] normalement c'est vraiment en lecture seule sans calcul poussé ou recoupement d'info, donc
 * les totaux devraient être les bons ».
 * Avant : le tableau partait des lignes OPE de Grist et des fiches projet ; une OPE présente dans l'envoi mais pas encore importée n'était ni comptée ni listée, sans un mot.
 *
 * Règles (générales, avec des montants inventés) :
 *   1. le déclaré UB Invest = la somme des lignes du dernier envoi (financeurs retenus par le filtre), que l'OPE soit ou non dans Grist, avec les financements sans N° OPE ;
 *   2. une OPE pas encore dans Grist est listée une fois, dans « Pas encore dans Grist », sans anomalie ni budget de fiche ; une OPE de Grist n'est jamais redite ;
 *   3. installé, engagé et payé se lisent par N° OPE ; ils valent pour toute l'OPE : un filtre qui écarte un financeur ne les compare pas ;
 *   4. rien n'est écrit dans Grist.
 */
(function () {
  'use strict';

  const L = () => window.DashboardLogic;
  const G = () => window.ControlGestionLogic;
  const GRANDS = [{ id: 1, Nom: 'InnovationS' }, { id: 2, Nom: 'IdEx' }];
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }];
  const projet = (id, name, budget, extra) => Object.assign({ id, Acronyme: name, Projet: name, Programme: 1, Ligne_OPE: ['L', id], c2026_M10_Fonctionnement: budget }, extra);
  const ligne = (id, code, amount, extra) => Object.assign({ id, N_OPE: code, Bailleur: ['L', 1], Montant_attribue: amount }, extra);
  const sent = (code, amount, extra) => Object.assign({ N_OPE: code, Projet: `Projet de ${code}`, Programme: 'FARE', Financeur: 'InnovationS', Montant_attribue: amount, Installe: amount }, extra);

  const PROJETS = () => [projet(1, 'ALPHA', 100000), projet(2, 'BETA', 50000)];
  const LIGNES = () => [ligne(1, 'OPE-2026-0001', 100000), ligne(2, 'OPE-2026-0002', 50000)];
  // Le dernier envoi : les deux OPE de Grist, une OPE pas encore importée, une co-financée pas encore importée, une d'un autre financeur seulement.
  const ROWS = () => [
    sent('OPE-2026-0001', 100000, { Projet: 'ALPHA', Attribue_2026: 100000 }), sent('OPE-2026-0002', 50000, { Projet: 'BETA', Attribue_2026: 50000 }),
    sent('OPE-2026-0003', 30000, { Attribue_2026: 30000, Consomme_AE: 12000, Consomme_CP: 7000, Disponible_AE: 18000, Disponible_CP: 23000 }),
    sent('OPE-2026-0004', 20000, { Installe: 26000 }), sent('OPE-2026-0004', 6000, { Financeur: 'MESRI', Installe: 26000 }),
    sent('OPE-2026-0005', 9000, { Financeur: 'MESRI' })
  ];
  const BOTH = { innovations: true, idex: true };
  // `rows` : les lignes du dernier envoi, déjà lues selon le réglage des négatifs comme la page le fait ; null = aucun envoi.
  const compute = (rows, extra) => {
    const input = Object.assign({ projets: PROJETS(), lignes: LIGNES(), noOpe: [], bailleur: {} }, extra);
    const financeurs = rows === null ? null : L().financeurSplit(rows);
    const dataset = L().buildDataset({ projets: input.projets, programmes: PROGRAMMES, lignes: input.lignes, depenses: [], grandsProgrammes: GRANDS, financeurs });
    return G().compute({ dataset, lignes: input.lignes, grands: GRANDS, depenses: [], financeurs, installes: rows === null ? null : L().installeSplit(rows), consommes: rows === null ? null : L().consommeSplit(rows), noOpe: input.noOpe, horsGrist: true, bailleur: input.bailleur, negatives: input.negatives });
  };
  const offOf = result => result.units.filter(unit => unit.offGrist);
  const offUnit = (result, code) => offOf(result).find(unit => unit.codes[0] === code);

  describe('Contrôle de gestion — les OPE du dernier envoi pas encore dans Grist sont comptées et listées (Antoine, 23/12)', function () {
    it('règle générale : le déclaré UB Invest = la somme des lignes du dernier envoi du financeur choisi, OPE dans Grist ou non, avec les financements sans N° OPE', function () {
      const noOpe = [{ id: 90, Projet: 'GAMMA', Financeur: 'InnovationS', Montant_attribue: 4000 }];
      const total = rows => rows.reduce((sum, row) => sum + row.Montant_attribue, 0);
      const inn = ROWS().filter(row => row.Financeur === 'InnovationS');
      assertEqual(compute(ROWS(), { noOpe, bailleur: BOTH }).totals.attO, total(ROWS()) + 4000, '« Les deux » : toutes les lignes de l\'envoi');
      assertEqual(compute(ROWS(), { noOpe }).totals.attO, total(inn) + 4000, 'InnovationS : ses seules lignes, comme le filtre d\'UB Invest');
      assertEqual(compute(ROWS(), { noOpe }).bar.shown, total(inn) + 4000);
    });

    it('une OPE pas encore dans Grist est listée une fois, dans « Pas encore dans Grist » (après les programmes, avant « Sans N° OPE »), sans anomalie ; une OPE de Grist n\'est jamais redite', function () {
      const result = compute(ROWS(), { noOpe: [{ id: 90, Projet: 'GAMMA', Financeur: 'InnovationS', Montant_attribue: 4000 }] });
      assertDeepEqual(offOf(result).map(unit => unit.codes[0]), ['OPE-2026-0003', 'OPE-2026-0004']);
      const groups = G().groupByProgramme(result.units);
      assertDeepEqual(groups.map(group => group.name), ['FARE', G().NOT_IN_GRIST, G().NO_OPE]);
      assertEqual(groups[1].totals.attO, 50000);
      offOf(result).forEach(unit => {
        assertDeepEqual(unit.cases, [], 'aucune anomalie : le geste est l\'import');
        assertEqual(unit.attP, null, 'pas de fiche projet'); assertEqual(unit.attG, null, 'rien côté Grist');
        assertDeepEqual(unit.projects, [], 'aucun montant n\'est déplacé vers un projet');
      });
      assertEqual(result.units.filter(unit => !unit.bare && !unit.offGrist).length, 2);
      const spaced = compute(ROWS(), { lignes: [ligne(1, 'ope-2026-0001 ', 100000), ligne(2, 'OPE - 2026 - 0002', 50000)] });
      assertDeepEqual(offOf(spaced).map(unit => unit.codes[0]), ['OPE-2026-0003', 'OPE-2026-0004'], 'un N° OPE écrit avec une casse ou des espaces différents reste le même');
    });

    it('rien d\'autre ne bouge : budget comparé, anomalies, « sans écart » et OPE de Grist sont ceux d\'avant ; les totaux d\'installé, d\'engagé et de payé gagnent ceux des OPE ajoutées', function () {
      const base = compute(ROWS().filter(row => ['OPE-2026-0001', 'OPE-2026-0002'].includes(row.N_OPE))), all = compute(ROWS().filter(row => row.N_OPE !== 'OPE-2026-0004' && row.N_OPE !== 'OPE-2026-0005'));
      assertDeepEqual(all.counts, base.counts);
      assertEqual(all.totals.ok, base.totals.ok);
      assertEqual(all.totals.attP, base.totals.attP);
      assertEqual(all.totals.attLines, base.totals.attLines, 'la comparaison au budget des fiches ne lit que les OPE de Grist');
      assertEqual(all.totals.attOBase, base.totals.attOBase);
      assertEqual(all.totals.offN, 1); assertEqual(all.totals.attOff, 30000);
      assertEqual(all.totals.attO, all.totals.attLines + all.totals.attOff + all.totals.attBare);
      assertEqual(all.totals.inst, base.totals.inst + 30000);
      assertEqual(all.totals.ae, base.totals.ae + 12000); assertEqual(all.totals.cp, base.totals.cp + 7000);
      assertEqual(all.totals.instUnread, base.totals.instUnread);
    });

    it('installé, engagé, payé : lus par N° OPE ; une OPE à deux financeurs dont le filtre en écarte un n\'est pas comparée (ni écart, ni « pas reçu »), affichée pour les deux elle l\'est', function () {
      const inn = compute(ROWS()), three = offUnit(inn, 'OPE-2026-0003'), shared = offUnit(inn, 'OPE-2026-0004');
      assertEqual(three.inst, 30000); assertEqual(three.ae, 12000); assertEqual(three.cp, 7000); assertTrue(three.hasConso);
      assertEqual(shared.attO, 20000, 'sa part InnovationS');
      assertEqual(shared.instState, 'shared'); assertEqual(shared.inst, null); assertEqual(shared.ae, 0); assertFalse(shared.consoUnread);
      assertEqual(inn.totals.instUnread, 0, 'jamais compté comme « pas reçu »'); assertEqual(inn.totals.attShared, 20000);
      assertEqual(inn.totals.instBase + inn.totals.attUnread + inn.totals.attShared + inn.totals.attBare, inn.totals.attO, 'le total se refait à la main');
      const both = offUnit(compute(ROWS(), { bailleur: BOTH }), 'OPE-2026-0004');
      assertEqual(both.attO, 26000); assertEqual(both.inst, 26000);
      const noInstalled = offUnit(compute(ROWS().map(row => (row.N_OPE === 'OPE-2026-0003' ? Object.assign({}, row, { Installe: null, Consomme_AE: 0, Consomme_CP: 0, Disponible_AE: 0, Disponible_CP: 0 }) : row))), 'OPE-2026-0003');
      assertEqual(noInstalled.instState, 'unread'); assertTrue(noInstalled.consoUnread, 'rien reçu : « pas reçu », jamais un 0');
    });

    it('filtre Financeur : une OPE d\'un financeur décoché n\'est ni listée ni comptée, et le dit en « masquées »', function () {
      const inn = compute(ROWS()), idex = compute(ROWS(), { bailleur: { innovations: false, idex: true } });
      assertEqual(offUnit(inn, 'OPE-2026-0005'), undefined);
      assertEqual(inn.outOfScope.count, 1); assertEqual(inn.outOfScope.amount, 9000);
      assertDeepEqual(offOf(idex).map(unit => [unit.codes[0], unit.attO]), [['OPE-2026-0004', 6000], ['OPE-2026-0005', 9000]]);
    });

    it('montants par année, nom et recherche : l\'année du total les compte ; le projet de Grist de même nom exact est une référence ; on la trouve par son N° OPE ou son nom', function () {
      const result = compute(ROWS(), { projets: PROJETS().concat([projet(7, 'THETA', 30000, { Ligne_OPE: null, Noms_UB_Invest: 'Projet de OPE-2026-0003' })]) });
      const three = offUnit(result, 'OPE-2026-0003');
      assertDeepEqual(three.holder, { id: 7, label: 'THETA' });
      assertEqual(offUnit(result, 'OPE-2026-0004').holder, null);
      assertEqual(three.name, 'Projet de OPE-2026-0003'); assertEqual(three.programme, 'FARE');
      assertEqual(result.totals.years[2026].o, 180000, '100 000 + 50 000 + 30 000');
      assertDeepEqual(G().filterUnits(result.units, new Set(), 'ope-2026-0003').map(unit => unit.id), [three.id]);
      assertEqual(G().filterUnits(result.units, new Set(['budget']), '').filter(unit => unit.offGrist).length, 0);
    });

    it('négatifs : une OPE dont le montant lu est 0 (négatif masqué) n\'est pas listée ; affichés, elle se soustrait du total', function () {
      const rows = amount => ROWS().concat([sent('OPE-2026-0006', amount)]);
      assertEqual(offUnit(compute(rows(0)), 'OPE-2026-0006'), undefined);
      const shown = compute(rows(-5000), { negatives: 'inclus' });
      assertEqual(offUnit(shown, 'OPE-2026-0006').attO, -5000);
      assertEqual(shown.totals.attO, compute(ROWS()).totals.attO - 5000);
    });

    it('sans aucun envoi, rien n\'est inventé', function () {
      assertEqual(offOf(compute(null)).length, 0);
    });
  });

  describe('Page Contrôle de gestion — les OPE pas encore dans Grist : à l\'écran, dans le total, avec le geste (Antoine, 23/12)', function () {
    const K = () => window.__cgKit;
    const sentRows = () => ROWS().map((row, i) => Object.assign({ id: i + 1, Lot: 'LOT-2026-12-09T10-00-00' }, row));
    const load = () => K().loadPage({ Projets: PROJETS(), Programmes: PROGRAMMES, Lignes_OPE: LIGNES(), Depenses_OPE: [], Import_Financements: sentRows(), Grands_Programmes: GRANDS }, { fin: 'inn' });
    const tbl = () => K().byId('cg-tbl');
    const group = name => Array.from(tbl().querySelectorAll('tr.cg-prog')).find(row => row.getAttribute('data-cg-pg') === name);
    const declared = row => Number(K().norm(row.querySelectorAll('td')[3].childNodes[0].textContent).replace(/[^\d-]/g, ''));
    const openAll = () => K().click(K().byId('cg-root').querySelector('[data-cg-pgall]'));

    it('le total et le groupe « Pas encore dans Grist » les comptent : « dont 38 500 pas dans Grist », aucune pastille de budget ni ✓ sur ce groupe, les groupes recoupent le total', async function () {
      await load();
      const total = tbl().querySelector('tr.cg-tot'), off = group('Pas encore dans Grist');
      assertTrue(!!off, 'le groupe existe');
      assertEqual(K().norm(off.querySelector('small').textContent), '2 OPE · à importer');
      assertEqual(declared(off), 50000);
      assertEqual(declared(total), 200000, '100 000 + 50 000 + 30 000 + 20 000 : la part InnovationS de l\'envoi');
      assertEqual(declared(group('FARE')) + declared(off), declared(total));
      assertTrue(/dont 50 000 pas dans Grist/.test(K().norm(total.querySelectorAll('td')[3].textContent)), K().norm(total.querySelectorAll('td')[3].textContent));
      assertEqual(K().norm(off.querySelectorAll('td')[1].textContent), '—', 'aucune fiche projet');
      assertEqual(K().norm(off.querySelectorAll('td')[2].textContent), '', 'ni écart ni ✓ au budget');
      assertEqual(total.querySelectorAll('td')[2].querySelector('.cg-df'), null, 'aucun écart au budget des fiches à cause d\'elles');
      K().unloadPage();
    });

    it('chaque OPE pas encore dans Grist : « à importer », N° OPE et projet cliquables, « Dans l\'import » dans le détail ; rien n\'est écrit', async function () {
      await load();
      openAll();
      const rows = Array.from(tbl().querySelectorAll('tr.cg-off'));
      assertEqual(rows.length, 2);
      rows.forEach(row => {
        const pill = row.querySelectorAll('td')[2].querySelector('.cg-df');
        assertTrue(!!pill && K().norm(pill.textContent) === 'à importer', 'pastille « à importer »');
        assertIncludes(pill.getAttribute('title'), 'aucune ligne OPE à ce numéro dans Grist');
        const code = row.querySelector('.cg-code .cg-ref');
        assertTrue(!!code && code.getAttribute('data-cg-mimport') === row.getAttribute('data-cg-row'), 'le N° OPE est cliquable');
        assertTrue(!!row.querySelector('.cg-pn .cg-ref'), 'le projet aussi');
        K().click(row);
        const button = row.nextElementSibling.querySelector('.cg-act');
        assertTrue(!!button && K().norm(button.textContent) === 'Dans l\'import' && button.getAttribute('data-cg-mimport') === row.getAttribute('data-cg-row'), 'le geste');
        K().click(row);
        assertTrue(row.nextElementSibling.hidden, 'le même clic replie');
      });
      assertEqual(window.__TEST_CALLS__.filter(call => /^(Add|Update|Remove|BulkAdd|BulkUpdate)/.test(call.action || call.type || '') && call.table !== 'Preferences_Widget').length, 0, 'rien n\'est écrit');
      K().unloadPage();
    });

    it('le geste ouvre le dossier de l\'import qui porte cette OPE', async function () {
      await load();
      openAll();
      const row = tbl().querySelector('tr.cg-off'), real = window.ImportHistoriquePage.openOnDossier, opened = [];
      window.ImportHistoriquePage.openOnDossier = (keys, options) => { opened.push({ keys, options }); };
      try {
        K().click(row.querySelector('.cg-code .cg-ref'));
        assertEqual(opened.length, 1, 'un dossier est ouvert');
        assertEqual(row.querySelector('.cg-code .cg-ref').disabled, false);
      } finally { window.ImportHistoriquePage.openOnDossier = real; }
      K().unloadPage();
    });
  });
})();
