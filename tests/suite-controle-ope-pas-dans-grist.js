/**
 * Non-regression suite : le « Déclaré UB Invest » du Contrôle de gestion compte AUSSI les OPE du dernier envoi qu'aucune ligne OPE de Grist ne porte encore.
 *
 * Antoine, 23/12/2026 : « j'ai un écart entre le total UB Invest indiqué dans le widget et le réel sur le site […] normalement c'est vraiment en lecture seule sans calcul poussé ou recoupement d'info, donc
 * les totaux devraient être les bons ».
 * Avant : le tableau partait des lignes OPE de Grist et des fiches projet ; une OPE présente dans l'envoi mais pas encore importée n'était ni comptée ni listée, sans un mot.
 *
 * Règles (générales, avec des montants inventés) :
 *   1. le déclaré UB Invest = la somme des lignes du dernier envoi (les OPE des financeurs retenus par le filtre, entières), que l'OPE soit ou non dans Grist, avec les financements sans N° OPE ;
 *   2. une OPE pas encore dans Grist est listée une fois, dans « Pas encore dans Grist », sans anomalie ni budget de fiche ; une OPE de Grist n'est jamais redite ;
 *   3. une OPE cofinancée compte entière, comme une ligne OPE importée : l'importer ne change pas le total ; installé, engagé et payé se lisent par N° OPE ;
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
    it('règle générale : le déclaré UB Invest = la somme des lignes du dernier envoi des OPE du financeur choisi, dans Grist ou non, avec les financements sans N° OPE', function () {
      const noOpe = [{ id: 90, Projet: 'GAMMA', Financeur: 'InnovationS', Montant_attribue: 4000 }];
      const total = rows => rows.reduce((sum, row) => sum + row.Montant_attribue, 0);
      const inn = ROWS().filter(row => row.N_OPE !== 'OPE-2026-0005');
      assertEqual(compute(ROWS(), { noOpe, bailleur: BOTH }).totals.attO, total(ROWS()) + 4000, '« Les deux » : toutes les lignes de l\'envoi');
      assertEqual(compute(ROWS(), { noOpe }).totals.attO, total(inn) + 4000, 'InnovationS : ses OPE, entières');
      assertEqual(compute(ROWS(), { noOpe }).bar.shown, total(inn) + 4000);
    });

    it('importer une OPE ne change pas le total déclaré : une OPE pas encore dans Grist compte comme la ligne OPE qu\'elle deviendra, sous chaque filtre Financeur', function () {
      const imported = LIGNES().concat([ligne(3, 'OPE-2026-0003', 30000), ligne(4, 'OPE-2026-0004', 26000), ligne(5, 'OPE-2026-0005', 9000, { Bailleur: ['L'] })]);
      [BOTH, { innovations: true, idex: false }, { innovations: false, idex: true }].forEach(bailleur => {
        const before = compute(ROWS(), { bailleur }), after = compute(ROWS(), { bailleur, lignes: imported });
        assertEqual(after.totals.attO, before.totals.attO, JSON.stringify(bailleur));
        assertEqual(after.totals.offN, 0);
      });
    });

    it('une OPE pas encore dans Grist est listée une fois, dans « Pas encore dans Grist » (après les programmes, avant « Sans N° OPE »), sans anomalie ; une OPE de Grist n\'est jamais redite', function () {
      const result = compute(ROWS(), { noOpe: [{ id: 90, Projet: 'GAMMA', Financeur: 'InnovationS', Montant_attribue: 4000 }] });
      assertDeepEqual(offOf(result).map(unit => unit.codes[0]), ['OPE-2026-0003', 'OPE-2026-0004']);
      const groups = G().groupByProgramme(result.units);
      assertDeepEqual(groups.map(group => group.name), ['FARE', G().NOT_IN_GRIST, G().NO_OPE]);
      assertEqual(groups[1].totals.attO, 56000);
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

    it('installé, engagé, payé : lus par N° OPE ; une OPE cofinancée compte entière, à côté de son installé qui vaut pour toute l\'OPE', function () {
      const inn = compute(ROWS()), three = offUnit(inn, 'OPE-2026-0003'), cofunded = offUnit(inn, 'OPE-2026-0004');
      assertEqual(three.inst, 30000); assertEqual(three.ae, 12000); assertEqual(three.cp, 7000); assertTrue(three.hasConso);
      assertEqual(cofunded.attO, 26000, 'tous ses financeurs'); assertEqual(cofunded.inst, 26000);
      assertDeepEqual(cofunded.financeurs.map(item => [item.name, item.att]), [['InnovationS', 20000], ['MESRI', 6000]], 'le détail dit qui finance quoi');
      assertEqual(inn.totals.instBase + inn.totals.attUnread + inn.totals.attBare, inn.totals.attO, 'le total se refait à la main');
      const noInstalled = offUnit(compute(ROWS().map(row => (row.N_OPE === 'OPE-2026-0003' ? Object.assign({}, row, { Installe: null, Consomme_AE: 0, Consomme_CP: 0, Disponible_AE: 0, Disponible_CP: 0 }) : row))), 'OPE-2026-0003');
      assertEqual(noInstalled.instState, 'unread'); assertTrue(noInstalled.consoUnread, 'rien reçu : « pas reçu », jamais un 0');
    });

    it('filtre Financeur : une OPE d\'un financeur décoché n\'est ni listée ni comptée, et le dit en « masquées »', function () {
      const inn = compute(ROWS()), idex = compute(ROWS(), { bailleur: { innovations: false, idex: true } });
      assertEqual(offUnit(inn, 'OPE-2026-0005'), undefined);
      assertEqual(inn.outOfScope.count, 1); assertEqual(inn.outOfScope.amount, 9000);
      assertDeepEqual(offOf(idex).map(unit => [unit.codes[0], unit.attO]), [['OPE-2026-0005', 9000]]);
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

    it('le total et le groupe « Pas encore dans Grist » les comptent : « dont 56 000 pas dans Grist », aucune pastille de budget ni ✓ sur ce groupe, les groupes recoupent le total', async function () {
      await load();
      const total = tbl().querySelector('tr.cg-tot'), off = group('Pas encore dans Grist');
      assertTrue(!!off, 'le groupe existe');
      assertEqual(K().norm(off.querySelector('small').textContent), '2 OPE · à importer');
      assertEqual(declared(off), 56000);
      assertEqual(declared(total), 206000, '100 000 + 50 000 + 30 000 + 26 000 : les OPE InnovationS de l\'envoi, entières');
      assertEqual(declared(group('FARE')) + declared(off), declared(total));
      assertTrue(/dont 56 000 pas dans Grist/.test(K().norm(total.querySelectorAll('td')[3].textContent)), K().norm(total.querySelectorAll('td')[3].textContent));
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

  describe('Finance V2 — les OPE du dernier envoi pas encore dans Grist : sur la ligne de leur projet, ou sur la leur (Antoine, 23/12)', function () {
    const F = () => window.FinanceV2Logic;
    const PROG = () => [{ id: 1, Programme: 'FARE', Axe_InnovationS: 'Axe 1' }];
    const ids = rows => rows.map((row, i) => Object.assign({ id: i + 1 }, row));
    const build = (rows, extra, settings) => {
      const raw = Object.assign({ projets: PROJETS(), programmes: PROG(), lignes: LIGNES(), depenses: [], grands: GRANDS, refNames: {}, exportRaw: ids(rows), noOpeRaw: [] }, extra);
      return F().build(raw, Object.assign({ fin: 'inn', neg: false }, settings), { now: 2026, today: '2026-12-23' });
    };
    const rowOf = (model, code) => model.every.find(row => row.codes.includes(code));
    const theta = () => projet(7, 'THETA', 30000, { Ligne_OPE: null, Noms_UB_Invest: 'Projet de OPE-2026-0003' });

    it('le total de Finance V2 est celui du Contrôle, sous chaque filtre Financeur', function () {
      [['inn', { innovations: true, idex: false }], ['both', BOTH], ['idex', { innovations: false, idex: true }]].forEach(([fin, bailleur]) => {
        assertEqual(build(ROWS(), {}, { fin }).totals.all.attO, compute(ROWS(), { bailleur }).totals.attO, fin);
      });
    });

    it('un projet sans OPE dont UB Invest porte l\'OPE : une seule ligne, avec la fiche, l\'attribué, l\'installé et les codes, et « À importer »', function () {
      const model = build(ROWS(), { projets: PROJETS().concat([theta()]) }), row = rowOf(model, 'OPE-2026-0003');
      assertEqual(model.every.filter(item => item.name === 'THETA').length, 1, 'le projet n\'est dit qu\'une fois');
      assertEqual(row.name, 'THETA'); assertEqual(row.values.g, 30000); assertEqual(row.values.att, 30000); assertEqual(row.values.inst, 30000);
      assertEqual(row.values.ae, 12000); assertEqual(row.values.cp, 7000); assertTrue(row.known);
      assertEqual(row.issue.key, 'attend'); assertEqual(row.issue.who, 'moi'); assertDeepEqual(row.off, ['att']);
      assertEqual(row.programme, 'FARE'); assertEqual(model.every.filter(item => item.codes.includes('OPE-2026-0003')).length, 1);
      assertDeepEqual(F().fundsOf(row, model.ctx).map(item => item.amount), [30000]);
      assertTrue(row.search.includes('ope-2026-0003') && row.search.includes('theta'));
    });

    it('une OPE sans projet reconnu fait sa ligne, dans son programme (ou « Pas encore dans Grist ») ; une colonne qui diffère reste orange', function () {
      const rows = ROWS().concat([sent('OPE-2026-0007', 5000, { Programme: 'INCONNU', Installe: 4000, Consomme_AE: 6000, Consomme_CP: 6500 })]);
      const model = build(rows), four = rowOf(model, 'OPE-2026-0004'), seven = rowOf(model, 'OPE-2026-0007');
      assertEqual(four.programme, 'FARE'); assertEqual(four.name, 'Projet de OPE-2026-0004'); assertEqual(four.values.att, 26000); assertEqual(four.values.g, null);
      assertDeepEqual(four.off, ['att']);
      assertEqual(seven.programme, G().NOT_IN_GRIST); assertEqual(seven.issue.key, 'attend');
      assertDeepEqual(seven.also.map(issue => issue.key), ['install', 'ae', 'cp']); assertDeepEqual(seven.off, ['att', 'inst', 'ae', 'cp']);
      assertEqual(model.groups[model.groups.length - 1].name, G().NOT_IN_GRIST, 'les groupes sans programme en dernier');
    });

    it('page : la ligne dit « À importer » et « Dans l\'import » mène à son dossier, même sans projet dans Grist', async function () {
      const K = window.__fvKit, data = K.tables((add, spent) => { add('BETA', Object.assign({ att: 1000 }, spent)); add('NOUVELLE', { att: 7000, projet: false, ligne: null }); });
      await K.on(data, async () => {
        const row = K.rowOf('NOUVELLE');
        const line = K.root().querySelector(`[data-fv-row="${CSS.escape(row.id)}"]`);
        assertTrue(!!line, 'la ligne est là');
        assertIncludes(K.norm(line.textContent), 'À importer');
        const button = line.querySelector('[data-fv-import]');
        assertTrue(!!button && K.norm(button.textContent) === 'Dans l\'import');
        K.click(button);
        await waitFor(() => K.root().querySelector('.fv-li.is-focus'), 'son dossier, marqué', 8000);
        assertEqual(K.norm(K.root().querySelector('.fv-li.is-focus .fv-who b').textContent), 'NOUVELLE');
        assertEqual(K.dataWrites().length, 0, 'rien n\'est écrit');
      });
    });
  });

  describe('Numéro d\'OPE peut-être mal saisi : une ligne « pas dans l\'envoi » et une « à importer » pour le même projet le disent (Antoine, 23/12, recette du fil expert)', function () {
    const wrong = () => window.__fvKit.tables((add, spent) => { add('BETA', Object.assign({ att: 1000 }, spent)); add('ALPHA', { att: 100000, code: 'OPE-2026-0001', sent: false }); });
    const withReal = () => {
      const data = wrong(), model = data.Import_Financements[0];
      data.Import_Financements.push(Object.assign({}, model, { id: data.Import_Financements.length + 1, N_OPE: 'OPE-2026-0010', Projet: 'ALPHA', Montant_attribue: 100000, Installe: 100000 }));
      return data;
    };
    const say = () => Array.from(window.__fvKit.root().querySelectorAll('.fv-li .fv-say')).map(el => window.__fvKit.norm(el.textContent)).join(' | ');

    it('Finance V2 : la ligne « Pas dans l\'envoi » dit l\'autre numéro, et l\'import dit que l\'OPE déjà saisie n\'est pas dans l\'envoi avant de rattacher', async function () {
      const K = window.__fvKit;
      await K.on(withReal(), async () => {
        const rows = K.model().every, gone = rows.find(row => row.codes.includes('OPE-2026-0001')), off = rows.find(row => row.codes.includes('OPE-2026-0010'));
        assertEqual(gone.issue.key, 'gone');
        assertIncludes(gone.issue.why, 'Un autre N° de ce projet est à importer : OPE-2026-0010.');
        K.click(K.root().querySelector(`[data-fv-row="${CSS.escape(off.id)}"] [data-fv-import]`));
        await waitFor(() => K.root().querySelector('.fv-li.is-focus'), 'son dossier', 8000);
        assertIncludes(say(), 'Le même que ALPHA ? Son OPE-2026-0001 n\'est pas dans le dernier envoi.');
        assertEqual(K.dataWrites().length, 0, 'aucune écriture');
      });
    });

    it('rien à dire quand aucune OPE du projet n\'attend d\'import', async function () {
      const K = window.__fvKit;
      await K.on(wrong(), async () => {
        const gone = K.model().every.find(row => row.codes.includes('OPE-2026-0001'));
        assertEqual(gone.issue.key, 'gone');
        assertFalse(gone.issue.why.includes('Un autre N°'));
      });
    });

    it('Contrôle de gestion : la ligne absente dit aussi l\'autre numéro', function () {
      const rows = [sent('OPE-2026-0002', 50000, { Projet: 'BETA' }), sent('OPE-2026-0010', 100000, { Projet: 'ALPHA' })];
      const result = compute(rows), gone = result.units.find(unit => unit.codes[0] === 'OPE-2026-0001'), ok = result.units.find(unit => unit.codes[0] === 'OPE-2026-0002');
      assertTrue(gone.absent);
      assertDeepEqual(gone.otherCodes, ['OPE-2026-0010']);
      assertDeepEqual(ok.otherCodes, []);
    });
  });
})();
