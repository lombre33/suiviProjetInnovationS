/**
 * Non-regression suite : rapprochement du total attribué du Dashboard avec celui d'UB Invest (Antoine, 07/12/2026 : « le total attribué dans Dashboard en haut à droite est supérieur au total
 * affiché sur UB Invest, une idée de pourquoi ? et comment ? »). Règle générale testée : la différence se décompose TOUJOURS, à l'euro près, en causes qui ne se recouvrent pas, et le total du
 * Dashboard du rapprochement est celui de la liste (même périmètre). Données fictives.
 */
(function () {
  'use strict';

  const L = () => window.DashboardLogic;
  const PROGRAMMES = [{ id: 1, Programme: 'Programme fictif' }];
  const project = (id, acr, extra) => Object.assign({ id, Acronyme: acr, Projet: acr, Programme: 1, Statut_operationnel_projet: 'en cours' }, extra);
  const line = (id, code, extra) => Object.assign({ id, N_OPE: code, totalCPConsomme: 0, Montant_attribue: 0, Bailleur: ['L', 'InnovationS'] }, extra);
  const exp = (id, code, financeur, amount) => ({ id, N_OPE: code, Financeur: financeur, Montant_attribue: amount });
  const ALL_YEARS = () => L().YEARS.concat([L().NO_YEAR]);
  const setup = ({ projets = [], lignes = [], rows = [] }) => {
    const dataset = L().buildDataset({ projets, programmes: PROGRAMMES, lignes, depenses: [] });
    return { dataset, split: L().financeurSplit(rows) };
  };
  const recon = (input, state) => L().reconcileAttribue(input.dataset, input.split, state);
  const kinds = result => result.causes.map(cause => [cause.kind, cause.amount]);
  // Le total que la LISTE affiche sous ces filtres (années, financeur, programme, statut, recherche) : celui que le rapprochement doit redire, toujours (Antoine, 08/12/2026 : « ça ne devrait pas être différent »).
  const listTotal = (input, state) => L().compute(input.dataset, state).kpi.att;

  describe('Dashboard — rapprochement du total attribué avec UB Invest', function () {
    it('OPE co-financée : la ligne porte le total de l\'OPE (332 000 €), UB Invest ne compte que la part InnovationS (158 000 €) : l\'écart est la part de l\'autre financeur', function () {
      const input = setup({
        projets: [project(1, 'TECHNICIEN', { Ligne_OPE: ['L', 1] })],
        lignes: [line(1, 'OPE-2023-0015', { Montant_attribue: 332000, Bailleur: ['L', 'InnovationS', 'IdEx'] })],
        rows: [exp(1, 'OPE-2023-0015', 'InnovationS', 158000), exp(2, 'OPE-2023-0015', 'IdEx', 174000)]
      });
      const r = recon(input);
      assertEqual(r.dashboard, 332000); assertEqual(r.ub, 158000); assertEqual(r.gap, 174000);
      assertDeepEqual(kinds(r), [['cofin', 174000]]);
      assertEqual(r.ubAll, 332000, 'tous financeurs : le total de l\'export');
      assertTrue(r.exact);
      assertEqual(recon(input, { innovations: true, idex: true }).gap, 0, 'les deux financeurs comptés : plus aucun écart');
    });

    it('ligne OPE pas à jour (25 200 € dans Grist, 14 000 € dans UB Invest) : cause « ecart », avec les deux montants', function () {
      const input = setup({
        projets: [project(1, 'KIC', { Ligne_OPE: ['L', 1] })],
        lignes: [line(1, 'OPE-2024-0609', { Montant_attribue: 25200 })],
        rows: [exp(1, 'OPE-2024-0609', 'InnovationS', 14000)]
      });
      const r = recon(input);
      assertDeepEqual(kinds(r), [['ecart', 11200]]);
      assertEqual(r.causes[0].items[0].grist, 25200); assertEqual(r.causes[0].items[0].ub, 14000);
      assertEqual(r.causes[0].items[0].code, 'OPE-2024-0609');
      assertTrue(r.exact);
    });

    it('chaque cause, seule : montant saisi dans Projets, ligne hors export, années au-dessus du total, OPE de l\'export sans projet', function () {
      const one = (extra, expected) => {
        const r = recon(setup(extra));
        assertDeepEqual(kinds(r), expected);
        assertTrue(r.exact, 'décomposition exacte');
        assertEqual(r.total, r.gap);
      };
      const base = [exp(9, 'OPE-REF', 'InnovationS', 1000)]; // l'export n'est jamais vide
      one({ projets: [project(1, 'SAISI', { c2026_M10_Fonctionnement: 5000 })], rows: base }, [['saisi', 5000], ['export-seul', -1000]]);
      one({ projets: [project(1, 'HORS', { Ligne_OPE: ['L', 1] })], lignes: [line(1, 'OPE-HORS', { Montant_attribue: 7000 })], rows: base }, [['hors-export', 7000], ['export-seul', -1000]]);
      one({ projets: [project(1, 'ANNEES', { Ligne_OPE: ['L', 1] })], lignes: [line(1, 'OPE-REF', { Montant_attribue: 1000, Attribue_2024: 600, Attribue_2025: 600 })], rows: base }, [['annees', 200]]);
      one({ projets: [], rows: base.concat([exp(10, 'OPE-SANS-PROJET', 'InnovationS', 3000)]) }, [['export-seul', -4000]]);
    });

    it('un montant saisi dans Projets sur une ligne OPE sans montant importé (le Dashboard retombe sur le saisi) : lu face à ce qu\'UB Invest en dit', function () {
      const input = setup({
        projets: [project(1, 'REPLI', { Ligne_OPE: ['L', 1], c2026_M10_Fonctionnement: 5000 })],
        lignes: [line(1, 'OPE-REPLI', { Montant_attribue: 0 })],
        rows: [exp(1, 'OPE-REPLI', 'InnovationS', 4000)]
      });
      const r = recon(input);
      assertEqual(r.dashboard, 5000); assertEqual(r.ub, 4000);
      assertDeepEqual(kinds(r), [['saisi', 1000]]);
      assertTrue(r.exact);
    });

    it('sans export chargé : pas de rapprochement (null), jamais un écart inventé', function () {
      const input = setup({ projets: [project(1, 'A', { c2026_M10_Fonctionnement: 100 })] });
      assertEqual(recon(input), null);
      assertEqual(L().reconcileAttribue(null, new Map([['x', []]])), null);
    });

    it('le total du Dashboard du rapprochement est celui de la liste (mêmes années, mêmes filtres) quel que soit le financeur choisi', function () {
      const input = setup({
        projets: [project(1, 'A', { Ligne_OPE: ['L', 1] }), project(2, 'B', { Ligne_OPE: ['L', 2] }), project(3, 'C', { c2026_M10_Fonctionnement: 800 })],
        lignes: [line(1, 'OPE-A', { Montant_attribue: 10000, Attribue_2025: 4000, Bailleur: ['L', 'InnovationS', 'IdEx'] }), line(2, 'OPE-B', { Montant_attribue: 6000, Bailleur: ['L', 'IdEx'] })],
        rows: [exp(1, 'OPE-A', 'InnovationS', 7000), exp(2, 'OPE-A', 'IdEx', 3000), exp(3, 'OPE-B', 'IdEx', 6000)]
      });
      [{}, { innovations: false, idex: true }, { innovations: true, idex: true }].forEach(state => {
        const r = recon(input, state);
        assertEqual(r.dashboard, listTotal(input, state), `périmètre ${r.perimeter} : même total que la liste`);
        assertTrue(r.exact, `périmètre ${r.perimeter} : décomposition exacte`);
      });
    });

    it('général : 300 jeux tirés au hasard (lignes co-financées ou non, montants saisis, années, OPE hors export ou sans projet) : la décomposition est toujours exacte et le total est celui de la liste', function () {
      let seed = 20261207;
      const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
      const pick = list => list[Math.floor(rand() * list.length)];
      const money = () => pick([0, 0, 500, 1200, 3000, 14000, 25200, 174000]);
      const bad = [];
      for (let n = 0; n < 300; n += 1) {
        const projets = [], lignes = [], rows = [];
        const count = 1 + Math.floor(rand() * 6);
        for (let i = 1; i <= count; i += 1) {
          const code = `OPE-${n}-${i}`, bailleur = pick([['L', 'InnovationS'], ['L', 'IdEx'], ['L', 'InnovationS', 'IdEx']]);
          const amount = money();
          const hasLine = rand() > 0.15;
          const years = rand() > 0.5 ? { Attribue_2024: pick([0, 500, 3000, 20000]), Attribue_2025: pick([0, 700, 9000]) } : {};
          if (hasLine) lignes.push(line(i, code, Object.assign({ Montant_attribue: amount, Bailleur: bailleur }, years)));
          projets.push(project(i, `P${n}-${i}`, Object.assign(hasLine ? { Ligne_OPE: ['L', i] } : {}, rand() > 0.6 ? { c2026_M10_Fonctionnement: pick([0, 800, 5000]) } : {})));
          if (rand() > 0.25) {
            if (rand() > 0.3) rows.push(exp(rows.length + 1, code, 'InnovationS', money()));
            if (rand() > 0.5) rows.push(exp(rows.length + 1, code, 'IdEx', money()));
          }
        }
        if (rand() > 0.5) rows.push(exp(rows.length + 1, `OPE-${n}-SEUL`, pick(['InnovationS', 'IdEx']), money()));
        if (!rows.length) rows.push(exp(1, `OPE-${n}-REF`, 'InnovationS', 100));
        const input = setup({ projets, lignes, rows });
        [{}, { innovations: false, idex: true }, { innovations: true, idex: true }].forEach(state => {
          const r = recon(input, state);
          if (!r.exact) bad.push(`jeu ${n} ${r.perimeter} : écart ${r.gap} ≠ causes ${r.total}`);
          const list = listTotal(input, state);
          if (Math.abs(r.dashboard - list) > 0.5) bad.push(`jeu ${n} ${r.perimeter} : rapprochement ${r.dashboard} ≠ liste ${list}`);
          if (r.causes.some(cause => cause.items.some(item => Math.abs(item.amount) <= 0.5))) bad.push(`jeu ${n} : une cause de 0 €`);
        });
      }
      assertDeepEqual(bad.slice(0, 5), [], 'toujours exact, toujours le total de la liste');
    });
  });

  // Antoine (08/12/2026, 14:20) : « pourquoi les montants diffèrent ? … ça ne devrait pas être différent ; les filtres valent PARTOUT ». Le « Dashboard » du panneau est le Total Attribué AFFICHÉ, sous les mêmes années, le
  // même financeur et les mêmes filtres de liste ; le côté UB Invest est compté sur le MÊME périmètre ; ce qui en sort est dit en lignes numérotées « hors filtres », et tout se recoupe à l'euro près.
  describe('Dashboard — rapprochement : le même périmètre que le total affiché, sous n\'importe quels filtres', function () {
    const PROGS = [{ id: 1, Programme: 'Programme fictif' }, { id: 2, Programme: 'Autre programme' }];
    const setupWide = ({ projets, lignes, rows }) => ({ dataset: L().buildDataset({ projets, programmes: PROGS, lignes, depenses: [] }), split: L().financeurSplit(rows) });
    const expY = (id, code, financeur, years) => Object.assign({ id, N_OPE: code, Financeur: financeur, Montant_attribue: Object.values(years).reduce((a, b) => a + b, 0) }, Object.keys(years).reduce((out, y) => Object.assign(out, { [`Attribue_${y}`]: years[y] }), {}));
    // Un jeu fixe qui a un peu de tout : deux programmes, deux statuts, trois financeurs, des années, une OPE sans projet, un montant saisi.
    const world = () => setupWide({
      projets: [
        project(1, 'ALPHA', { Ligne_OPE: ['L', 1] }), project(2, 'BETA', { Ligne_OPE: ['L', 2], Programme: 2, Statut_operationnel_projet: 'terminé' }),
        project(3, 'GAMMA', { c2026_M10_Fonctionnement: 800 }), project(4, 'DELTA', { Ligne_OPE: ['L', 4], Programme: 2 })
      ],
      lignes: [
        line(1, 'OPE-A', { Montant_attribue: 10000, Attribue_2024: 4000, Attribue_2025: 6000, Bailleur: ['L', 'InnovationS', 'IdEx'] }),
        line(2, 'OPE-B', { Montant_attribue: 6000, Attribue_2023: 6000, Bailleur: ['L', 'IdEx'] }), line(4, 'OPE-D', { Montant_attribue: 9000, Attribue_2026: 9000 })
      ],
      rows: [expY(1, 'OPE-A', 'InnovationS', { 2024: 4000, 2025: 3000 }), expY(2, 'OPE-A', 'IdEx', { 2025: 3000 }), expY(3, 'OPE-B', 'IdEx', { 2023: 6000 }), expY(4, 'OPE-D', 'InnovationS', { 2026: 9000 }),
        expY(5, 'OPE-SEULE', 'InnovationS', { 2025: 2500 }), expY(6, 'OPE-MESRI', 'MESRI', { 2022: 1500 })]
    });
    const STATES = () => {
      const years = [undefined, [2025], [2024, 2025], [2026], [2022, 2023, 2024, 2025, 2026, 2027, 2028, 2029, 2030, L().NO_YEAR], [L().NO_YEAR]];
      const out = [];
      years.forEach(y => [{}, { innovations: false, idex: true }, { innovations: true, idex: true }].forEach(f => [{}, { programmes: ['Autre programme'] }, { statuts: ['terminé'] }, { search: 'alpha' }, { programmes: ['Programme fictif'], search: 'zzz' }].forEach(list => out.push(Object.assign({ years: y }, f, list)))));
      return out;
    };
    const label = state => JSON.stringify(state);

    it('règle générale : sous chaque combinaison d\'années, de financeur et de filtres de liste, le « Dashboard » du panneau EST le Total Attribué affiché, et la décomposition est exacte', function () {
      const input = world();
      let checked = 0;
      STATES().forEach(state => {
        const r = recon(input, state), shown = L().compute(input.dataset, state).kpi.att;
        assertTrue(Math.abs(r.dashboard - shown) <= 0.005, `${label(state)} : panneau ${r.dashboard} ≠ total affiché ${shown}`);
        assertTrue(r.exact, `${label(state)} : écart ${r.gap} ≠ causes ${r.total}`);
        checked += 1;
      });
      assertTrue(checked >= 90, `${checked} combinaisons`);
    });

    it('les lignes « hors filtres » recoupent tout : UB Invest (export complet) − autres financeurs − années non cochées − hors filtres de liste = UB Invest dans le périmètre, à l\'euro près', function () {
      const input = world();
      STATES().forEach(state => {
        const r = recon(input, state), o = r.outside;
        assertTrue(Math.abs(r.ubExport - o.autres - o.annees - o.liste - r.ub) <= 0.005, `${label(state)} : ${r.ubExport} − ${o.autres} − ${o.annees} − ${o.liste} ≠ ${r.ub}`);
      });
      // Les nombres de l'export complet : 4 000 + 3 000 + 3 000 + 6 000 + 9 000 + 2 500 + 1 500 = 29 000, tous financeurs, toutes années.
      assertEqual(recon(input, {}).ubExport, 29000);
    });

    it('chaque filtre fait sortir son montant sur SA ligne : financeur → ①, années → ②, programme / statut / recherche → ③ ; sans filtre ces lignes valent 0', function () {
      const input = world();
      const plain = recon(input, { years: [2022, 2023, 2024, 2025, 2026], innovations: true, idex: true });
      assertDeepEqual([plain.outside.autres, plain.outside.annees, plain.outside.liste], [0, 0, 0], 'tout est compté : rien n\'est hors filtres');
      const onlyInn = recon(input, { years: [2022, 2023, 2024, 2025, 2026] });
      assertEqual(onlyInn.outside.autres, 3000 + 6000 + 1500, 'IdEx (OPE-A 3 000, OPE-B 6 000) et MESRI (1 500) sortent sous InnovationS');
      const oneYear = recon(input, { years: [2025], innovations: true, idex: true });
      assertEqual(oneYear.outside.annees, 4000 + 6000 + 9000 + 1500, 'les années décochées sortent : 2024 (4 000), 2023 (6 000), 2026 (9 000), 2022 (1 500)');
      const prog = recon(input, { years: [2022, 2023, 2024, 2025, 2026], innovations: true, idex: true, programmes: ['Autre programme'] });
      assertTrue(prog.outside.liste > 0 && prog.outside.listeN > 0, 'un filtre de programme met hors périmètre les OPE d\'un autre programme, et l\'OPE sans projet');
    });

    it('un filtre de liste n\'est jamais appliqué à un seul des deux côtés : programme « Autre programme » → UB Invest ne compte que les OPE de ses projets', function () {
      const input = world();
      const r = recon(input, { years: [2022, 2023, 2024, 2025, 2026], innovations: true, idex: true, programmes: ['Autre programme'] });
      // BETA (OPE-B 6 000, IdEx) et DELTA (OPE-D 9 000) : 15 000 des deux côtés.
      assertEqual(r.dashboard, 15000, 'le Dashboard : BETA et DELTA');
      assertEqual(r.ub, 15000, 'UB Invest, même périmètre : les mêmes deux OPE');
      assertTrue(r.exact && Math.abs(r.gap) <= 0.5, 'plus aucun écart : les deux côtés sont filtrés pareil');
    });
  });

  // Antoine (08/12/2026) : « aucun des deux chiffres ne match avec UB Invest, où j'ai 13 127 563,87 € ». Le chiffre « UB Invest » du rapprochement ne compte que le financeur choisi, sur l'envoi lu : l'écran doit DIRE de quel
  // envoi (date), combien de lignes sont comptées, POURQUOI les autres ne le sont pas, et donner le total de tous les financeurs (celui qu'affiche UB Invest), au centime.
  describe('Dashboard — rapprochement : d\'où vient le chiffre « UB Invest » (date de l\'export, lignes non comptées, tous financeurs)', function () {
    const LOT = (day, hh) => `2026-12-${String(day).padStart(2, '0')}T${String(hh || 9).padStart(2, '0')}:00:00Z`;
    const row = (id, code, financeur, amount, extra) => Object.assign({ id, N_OPE: code, Financeur: financeur, Montant_attribue: amount, Projet: `Projet ${code || id}`, Lot: LOT(4), Ligne_budgetaire: 'CRB / SO' }, extra);
    const SECONDS = lot => Date.UTC(2026, 11, Number(lot.slice(8, 10)), Number(lot.slice(11, 13))) / 1000;

    it('l\'envoi du 04/12 : date, lignes reçues et comptées, total de tous les financeurs au centime (13 127 563,87 €), chaque ligne non comptée a sa raison', function () {
      const rows = [
        row(1, 'OPE-A', 'InnovationS', 12201715.5), row(2, 'OPE-B', 'IdEx', 925848.37),
        row(3, 'OPE-A', 'InnovationS', 111, { Lot: LOT(5) }),                       // même ligne, version plus récente (id plus grand) : l'ancienne est remplacée
        row(4, 'OPE-R', 'InnovationS', 5000, { Lot: LOT(6) }),                      // envoi refusé
        row(5, 'OPE-E', 'InnovationS', 7000, { Lot: 'essai 1' }),                    // envoi d'essai
        row(6, 'OPE-T', 'InnovationS', 3000, { Retire_de_la_file: '2026-12-05T10:00:00Z' }),
        row(7, '', '', null, { Projet: 'Projet sans financement' })                  // projet sans N° OPE : aucun montant
      ].map(item => Object.assign({}, item));
      const lots = [{ id: 1, Lot: LOT(4), Statut: 'Valide' }, { id: 2, Lot: LOT(5), Statut: 'Valide' }, { id: 3, Lot: LOT(6), Statut: 'Refuse' }];
      const r = L().exportReading(rows, lots);
      assertEqual(r.total, 7); assertEqual(r.read, 2, 'OPE-A (dernière version) et OPE-B');
      assertEqual(r.date, SECONDS(LOT(5)), 'la date de l\'envoi le plus récent qui compte (le refusé et l\'essai n\'en font pas partie)');
      assertEqual(r.amount, 111 + 925848.37, 'tous financeurs, dernière version de chaque ligne');
      assertDeepEqual(r.skipped.map(item => [item.why, item.n]).sort(), [['ancienne', 1], ['lot', 1], ['lot', 1], ['retire', 1], ['sans-numero', 1]].sort(), 'chaque ligne écartée a sa raison');
      assertEqual(L().eurExact(13127563.87), '13 127 563,87 €', 'le centime est montré');
      assertEqual(L().eurExact(12201715), '12 201 715 €', 'pas de « ,00 »');
      assertEqual(L().eurExact(-0.5), '-0,50 €');
    });

    it('sans export : rien (null) ; un export sans date de lot : date 0, jamais une date inventée', function () {
      assertEqual(L().exportReading([], []), null);
      assertEqual(L().exportReading(null, null), null);
      const r = L().exportReading([row(1, 'OPE-A', 'InnovationS', 100, { Lot: '' })], []);
      assertEqual(r.date, 0); assertEqual(r.read, 1);
    });

    it('général : sur 300 exports aléatoires, lignes comptées + lignes non comptées = lignes reçues, et le total lu est celui du rapprochement (tous financeurs)', function () {
      let seed = 8122026;
      const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
      const pick = list => list[Math.floor(rand() * list.length)];
      const bad = [];
      for (let n = 0; n < 300; n++) {
        const rows = [], lots = [];
        const count = 1 + Math.floor(rand() * 14);
        for (let i = 1; i <= count; i++) {
          const code = rand() > 0.15 ? `OPE-${1 + Math.floor(rand() * 6)}` : '';
          rows.push(row(i, code, code ? pick(['InnovationS', 'IdEx', 'MESRI']) : '', code ? Math.round(rand() * 1e7) / 100 : null, {
            Projet: `Projet ${1 + Math.floor(rand() * 4)}`, Lot: pick([LOT(2), LOT(4), LOT(5), 'essai 7', '']), Ligne_budgetaire: pick(['CRB / SO', 'CRB / FO']),
            Retire_de_la_file: rand() > 0.9 ? '2026-12-06T10:00:00Z' : ''
          }));
        }
        [LOT(2), LOT(4), LOT(5)].forEach((lot, index) => lots.push({ id: index + 1, Lot: lot, Statut: pick(['Valide', 'Valide', 'Refuse', 'Annule', 'A valider']) }));
        const r = L().exportReading(rows, lots);
        const skipped = r.skipped.reduce((sum, item) => sum + item.n, 0);
        if (r.read + skipped !== r.total) bad.push(`jeu ${n} : ${r.read} + ${skipped} ≠ ${r.total}`);
        const split = L().financeurSplit(L().exportLines(rows, lots));
        let all = 0; split.forEach(group => group.forEach(item => { all += item.att; }));
        if (Math.abs(all - r.amount) > 0.005) bad.push(`jeu ${n} : total lu ${r.amount} ≠ ${all}`);
        const input = { dataset: L().buildDataset({ projets: [project(1, 'P', { c2026_M10_Fonctionnement: 1 })], programmes: PROGRAMMES, lignes: [], depenses: [] }), split };
        const recon = split.size ? L().reconcileAttribue(input.dataset, input.split, { innovations: true, idex: true }) : null;
        if (recon && Math.abs(recon.ubExport - r.amount) > 0.005) bad.push(`jeu ${n} : rapprochement ${recon.ubExport} ≠ ${r.amount}`);
      }
      assertDeepEqual(bad.slice(0, 5), [], 'jamais une ligne perdue sans raison, jamais un total différent de celui du rapprochement');
    });
  });

  // ===========================================================================================================
  // Page : la pastille de la ligne Total, le panneau sous elle, les OPE et les projets cités ouvrent leur fiche.
  const P = () => window.DashboardPage;
  const byId = id => document.getElementById(id);
  const list = () => byId('db-list');
  const click = el => fireMouse(el, 'click');
  const norm = text => String(text).replace(/ | /g, ' ').replace(/\s+/g, ' ').trim();
  const columnar = rows => {
    const columns = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(key => key !== 'id')));
    const out = { id: rows.map(row => row.id) };
    columns.forEach(col => { out[col] = rows.map(row => (row[col] === undefined ? null : row[col])); });
    return out;
  };
  async function load(projets, lignes, rows, years) {
    window.__mockSetTable('Projets', columnar(projets));
    window.__mockSetTable('Programmes', columnar(PROGRAMMES));
    window.__mockSetTable('Import_Financements', columnar(rows || []));
    window.__mockSetTable('Lignes_OPE', columnar(lignes));
    window.__mockSetTable('Depenses_OPE', columnar([]));
    window.__mockSetTable('_grist_Tables', { id: [1], tableId: ['Projets'] });
    window.__mockSetTable('_grist_Tables_column', { id: [], parentId: [], colId: [], type: [], widgetOptions: [], description: [] });
    await window.CoreGrist.loadColumnDescriptions();
    const tables = await window.CoreGrist.loadAllTables();
    Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
    P().resetState(); P().resetPrefsRow();
    P().state.engine = 'maison';
    P().state.years = years || null;
    byId('view-dashboard').classList.remove('hidden');
    window.renderDashboard();
    await waitFor(() => P().state.expensesState === 'ready', 'dépenses lues');
  }
  function unload() { byId('view-dashboard').classList.add('hidden'); P().resetState(); P().resetPrefsRow(); }
  const pill = () => list().querySelector('.db-totalrow .db-rc-pill');
  const panel = () => byId('db-recon');
  // Un clic redessine le panneau : chaque cause est relue après le précédent clic.
  const expandAll = () => Array.from(panel().querySelectorAll('tr.db-rc-cause')).map(row => row.dataset.dbReconCause).forEach(kind => click(panel().querySelector(`tr[data-db-recon-cause="${kind}"]`)));
  const COFIN = () => ({
    projets: [project(1, 'TECHNICIEN', { Ligne_OPE: ['L', 1] }), project(2, 'SAISI', { c2026_M10_Fonctionnement: 5000 })],
    lignes: [line(1, 'OPE-2023-0015', { Montant_attribue: 332000, Attribue_2022: 174000, Attribue_2024: 18000, Attribue_2025: 66000, Attribue_2026: 74000, Bailleur: ['L', 'InnovationS', 'IdEx'] })],
    rows: [exp(1, 'OPE-2023-0015', 'InnovationS', 158000), exp(2, 'OPE-2023-0015', 'IdEx', 174000)]
  });

  describe('Dashboard — page : l\'écart avec UB Invest se lit et se vérifie sur la ligne Total', function () {
    it('une pastille orange sur la ligne Total dit l\'écart ; un clic ouvre le rapprochement : Dashboard − UB Invest = écart, une ligne par cause, la somme des causes redit l\'écart', async function () {
      const data = COFIN();
      await load(data.projets, data.lignes, data.rows);
      assertTrue(!!pill(), 'pastille sur la ligne Total');
      assertEqual(norm(pill().textContent), 'UB Invest +179 000 €', 'cofin 174 000 + saisi 5 000');
      assertEqual(panel(), null, 'fermé par défaut');
      click(pill());
      assertTrue(!!panel(), 'le panneau s\'ouvre sous la ligne Total');
      assertEqual(pill().getAttribute('aria-expanded'), 'true');
      const boxes = Array.from(panel().querySelectorAll('.db-rc-eq b')).map(el => norm(el.textContent));
      assertDeepEqual(boxes, ['337 000 €', '158 000 €', '+179 000 €'], 'Dashboard − UB Invest = écart');
      const causes = Array.from(panel().querySelectorAll('tr.db-rc-cause')).map(row => [row.dataset.dbReconCause, norm(row.querySelector('b').textContent)]);
      assertDeepEqual(causes, [['cofin', '+174 000 €'], ['saisi', '+5 000 €']]);
      assertDeepEqual(Array.from(panel().querySelectorAll('tr.db-rc-sum td')).map(cell => norm(cell.textContent)), ['Total des causes', '', '+179 000 €', '= l\'écart']);
      click(pill());
      assertEqual(panel(), null, 'un second clic le referme');
      unload();
    });

    it('une cause se déplie en ses OPE : chaque N° OPE et chaque projet cité est un bouton qui ouvre sa fiche ; le montant de chaque OPE et les deux totaux y sont', async function () {
      const data = COFIN();
      await load(data.projets, data.lignes, data.rows);
      click(pill());
      click(panel().querySelector('tr[data-db-recon-cause="cofin"]'));
      const sub = panel().querySelector('tr.db-rc-sub');
      assertTrue(!!sub, 'la ligne de l\'OPE');
      assertIncludes(norm(sub.textContent), 'OPE-2023-0015'); assertIncludes(norm(sub.textContent), 'TECHNICIEN');
      assertIncludes(norm(sub.textContent), 'Grist 332 000 €'); assertIncludes(norm(sub.textContent), 'UB Invest 158 000 €'); assertIncludes(norm(sub.textContent), '+174 000 €');
      const opened = [];
      const realOpe = window.openEditOpeModal, realProject = window.openProject;
      window.openEditOpeModal = id => opened.push(['ope', id]);
      window.openProject = id => opened.push(['projet', id]);
      try {
        click(sub.querySelector('[data-db-ope-open]'));
        assertDeepEqual(opened, [['ope', 1]], 'le N° OPE ouvre la ligne OPE');
      } finally { window.openEditOpeModal = realOpe; window.openProject = realProject; }
      assertTrue(!!sub.querySelector('[data-db-open-project="1"]'), 'le projet cité ouvre sa fiche');
      assertEqual(panel().querySelectorAll('tr.db-rc-sub').length, 1, 'une seule cause dépliée');
      click(panel().querySelector('tr[data-db-recon-cause="cofin"]'));
      assertEqual(panel().querySelectorAll('tr.db-rc-sub').length, 0, 'elle se replie');
      unload();
    });

    it('chaque N° OPE et chaque projet affiché dans le panneau est cliquable, toutes causes dépliées', async function () {
      const data = COFIN();
      data.lignes.push(line(2, 'OPE-HORS-EXPORT', { Montant_attribue: 900 }));
      data.projets.push(project(3, 'ORPHELIN', { Ligne_OPE: ['L', 2] }));
      data.rows.push(exp(3, 'OPE-SANS-PROJET', 'InnovationS', 400));
      await load(data.projets, data.lignes, data.rows);
      click(pill());
      expandAll();
      const open = Array.from(panel().querySelectorAll('tr.db-rc-cause.is-open')).length;
      assertEqual(open, panel().querySelectorAll('tr.db-rc-cause').length, 'toutes les causes sont dépliées');
      const CODE = /\bOPE-[A-Z0-9]+(?:-[A-Z0-9]+)*\b/g, labels = ['TECHNICIEN', 'SAISI', 'ORPHELIN'];
      const loose = [];
      Array.from(panel().querySelectorAll('tr.db-rc-sub td:first-child')).forEach(cell => {
        const clone = cell.cloneNode(true);
        Array.from(clone.querySelectorAll('button')).forEach(button => button.remove());
        const rest = norm(clone.textContent);
        (rest.match(CODE) || []).forEach(code => { if (code !== 'OPE-SANS-PROJET') loose.push(code); });
        labels.filter(label => rest.includes(label)).forEach(label => loose.push(label));
      });
      assertDeepEqual(loose, [], 'aucun N° OPE ni projet hors d\'un bouton (seule l\'OPE de l\'export, sans ligne dans Grist, n\'a pas de fiche à ouvrir)');
      unload();
    });

    // Antoine (08/12/2026) : la ligne « Sans N° OPE » de « Saisi dans Projets » citait une cinquantaine de projets en texte brut, à la suite (« le pâté »). Règle (la même que pour l'OPE partagée de la vue Structure) :
    // JAMAIS une liste de projets en texte ; au-delà de 2, « N projets » puis une ligne par projet (acronyme cliquable, montant saisi), du plus gros au plus petit, 5 visibles puis « Voir les N autres ».
    const SAISIS = n => Array.from({ length: n }, (_, index) => { const rank = (index * 7) % n; return project(100 + index, `POSTE-${String(index + 1).padStart(2, '0')}`, { c2026_M10_Fonctionnement: (rank + 1) * 1000 }); }); // montants distincts, dans le désordre
    const withSaisis = n => { const data = COFIN(); data.projets = data.projets.filter(item => item.Acronyme !== 'SAISI').concat(SAISIS(n)); return data; };
    const subRows = () => Array.from(panel().querySelectorAll('tr.db-rc-proj'));
    const labelOf = row => norm(row.querySelector('.db-acr').textContent), amountOf = row => norm(row.querySelectorAll('td')[2].textContent);

    it('beaucoup de projets sans N° OPE : « 12 projets » puis une ligne par projet (acronyme cliquable + montant saisi), du plus gros au plus petit, 5 visibles et « Voir les 7 autres » ; jamais une liste en texte', async function () {
      const data = withSaisis(12);
      await load(data.projets, data.lignes, data.rows);
      click(pill()); click(panel().querySelector('tr[data-db-recon-cause="saisi"]'));
      const head = panel().querySelector('tr.db-rc-sub'), headText = norm(head.firstElementChild.textContent);
      assertIncludes(headText, 'Sans N° OPE'); assertIncludes(headText, '12 projets');
      assertEqual(head.querySelectorAll('[data-db-open-project]').length, 0, 'aucun projet cité sur la ligne d\'ensemble');
      assertTrue(!/POSTE-\d\d.*POSTE-\d\d/.test(headText) && (headText.match(/,/g) || []).length === 0, 'ni liste ni virgules : ' + headText);
      assertEqual(norm(head.querySelectorAll('td')[2].textContent), '+78 000 €', 'la ligne d\'ensemble porte le total saisi (1 000 + … + 12 000)');
      assertEqual(head.querySelectorAll('button').length, 0, 'pas de bouton sur la ligne d\'ensemble : chaque projet a le sien');
      assertEqual(subRows().length, 5, 'les 5 premiers projets seulement');
      assertDeepEqual(subRows().map(labelOf), ['POSTE-06', 'POSTE-11', 'POSTE-04', 'POSTE-09', 'POSTE-02'], 'du plus gros montant (12 000, 11 000, 10 000…) au plus petit');
    });

    // Relecture indépendante des captures (08/12/2026) : la cause « Saisi dans Projets » disait « OPE : 1 » et, dépliée, « Sans N° OPE · 50 projets » : deux unités pour le même fait. Règle : le nombre de chaque cause porte son unité
    // (OPE, ou projets pour un montant saisi) et recoupe ce que la cause déplie.
    // Antoine (08/12/2026, 14:20) : « pourquoi les montants diffèrent ? ça ne devrait pas être différent ». Avec une année décochée, le « Dashboard » du panneau est le Total Attribué affiché (plus « toutes les années » à
    // côté) ; ce qu'UB Invest a en plus sort sur des lignes numérotées « hors filtres », chacune avec le bouton qui le remet dans le périmètre.
    const COFIN_YEARS = () => {
      const data = COFIN();
      data.rows = [Object.assign(exp(1, 'OPE-2023-0015', 'InnovationS', 158000), { Attribue_2022: 80000, Attribue_2024: 18000, Attribue_2025: 30000, Attribue_2026: 30000 }),
        Object.assign(exp(2, 'OPE-2023-0015', 'IdEx', 174000), { Attribue_2022: 94000, Attribue_2025: 36000, Attribue_2026: 44000 })];
      return data;
    };
    const outRows = () => Array.from(panel().querySelectorAll('.db-rc-out tr.db-rc-offs')).map(row => norm(row.textContent));
    const boxes = () => Array.from(panel().querySelectorAll('.db-rc-eq b')).map(el => norm(el.textContent));
    it('une année décochée : le « Dashboard » du panneau est le total affiché ; UB Invest est compté sur la même année ; ① autres financeurs et ② années non cochées sont dites « hors filtres »', async function () {
      const data = COFIN_YEARS();
      await load(data.projets, data.lignes, data.rows, [2026]);
      const shown = norm(byId('db-total-att').textContent);
      assertEqual(shown, '79 000 €', 'garde-fou : 74 000 (ligne OPE 2026) + 5 000 (saisi)');
      click(pill());
      assertDeepEqual(boxes(), [shown, '30 000 €', '+49 000 €'], 'Dashboard (= total affiché) − UB Invest (2026, InnovationS) = écart');
      const lines = outRows();
      assertEqual(lines.length, 2, 'deux lignes hors filtres : ' + lines.join(' | '));
      assertTrue(/^①/.test(lines[0]) && /Autres financeurs/.test(lines[0]) && /174 000/.test(lines[0]) && /hors filtres/.test(lines[0]), lines[0]);
      assertTrue(/^②/.test(lines[1]) && /Années non cochées/.test(lines[1]) && /128 000/.test(lines[1]) && /hors filtres/.test(lines[1]), lines[1]);
      const sums = Array.from(panel().querySelectorAll('.db-rc-out tr')).map(row => norm(row.textContent));
      assertIncludes(sums[0], '332 000', 'le total d\'UB Invest, celui qu\'UB Invest affiche');
      assertIncludes(sums[sums.length - 1], '30 000', 'UB Invest dans ce périmètre = le chiffre de l\'équation');
      assertTrue(!panel().querySelector('.db-rc-note'), 'plus de note « ne compte que les années choisies » : les deux côtés comptent pareil');
      assertTrue(!/toutes les années, pas sur celles cochées/.test(pill().getAttribute('title')), 'la pastille ne dit plus « toutes les années »');
      unload();
    });

    it('« Cocher toutes les années » remet l\'année dans le périmètre : la ligne ② disparaît, le total affiché et le « Dashboard » du panneau bougent ENSEMBLE ; « Compter les deux » fait disparaître ①', async function () {
      const data = COFIN_YEARS();
      await load(data.projets, data.lignes, data.rows, [2026]);
      click(pill());
      click(panel().querySelector('[data-db-years-all]'));
      assertTrue(!!panel(), 'le panneau reste ouvert');
      assertEqual(boxes()[0], norm(byId('db-total-att').textContent), 'même total des deux côtés');
      assertTrue(!outRows().some(line => /^②/.test(line)), 'plus d\'années non cochées : ' + outRows().join(' | '));
      assertTrue(outRows().some(line => /^①/.test(line)), 'les autres financeurs restent hors filtres');
      click(panel().querySelector('[data-db-fin-both]'));
      assertEqual(outRows().length, 0, 'tout est compté : aucune ligne « hors filtres »');
      assertEqual(boxes()[0], norm(byId('db-total-att').textContent), 'toujours le total affiché');
      unload();
    });

    it('un filtre de liste (recherche) : la ligne ③ dit les OPE hors des filtres, « Retirer les filtres » les remet', async function () {
      const data = COFIN_YEARS();
      data.projets = data.projets.concat([project(3, 'AUTRE', { Ligne_OPE: ['L', 2] })]);
      data.lignes = data.lignes.concat([line(2, 'OPE-AUTRE', { Montant_attribue: 7000, Attribue_2026: 7000 })]);
      data.rows = data.rows.concat([Object.assign(exp(3, 'OPE-AUTRE', 'InnovationS', 7000), { Attribue_2026: 7000 })]);
      await load(data.projets, data.lignes, data.rows, [2026]);
      P().state.search = 'technicien';
      window.renderDashboard();
      click(pill());
      assertEqual(boxes()[0], norm(byId('db-total-att').textContent), 'la recherche s\'applique aux deux côtés');
      const third = outRows().find(line => /^③/.test(line));
      assertTrue(!!third && /7 000/.test(third) && /hors filtres/.test(third), 'la ligne ③ : ' + outRows().join(' | '));
      click(panel().querySelector('[data-db-list-reset]'));
      assertTrue(!outRows().some(line => /^③/.test(line)), 'filtres retirés : plus de ligne ③');
      assertEqual(boxes()[0], norm(byId('db-total-att').textContent));
      unload();
    });

    it('le nombre de chaque cause dit son unité et recoupe ce qu\'elle déplie (des OPE ; des projets pour un montant saisi)', async function () {
      const data = withSaisis(12);
      await load(data.projets, data.lignes, data.rows);
      click(pill());
      Array.from(panel().querySelectorAll('tr.db-rc-cause')).map(row => row.dataset.dbReconCause).forEach(kind => click(panel().querySelector(`tr[data-db-recon-cause="${kind}"]`)));   // le panneau se redessine à chaque clic : on reprend chaque ligne
      const causes = Array.from(panel().querySelectorAll('tr.db-rc-cause'));
      assertTrue(causes.length >= 2, 'garde-fou : plusieurs causes');
      causes.forEach(row => {
        const kind = row.dataset.dbReconCause, text = norm(row.querySelectorAll('td')[1].textContent);
        let n = 0; for (let next = row.nextElementSibling; next && !next.classList.contains('db-rc-cause') && !next.classList.contains('db-rc-sum'); next = next.nextElementSibling) {
          if (next.classList.contains('db-rc-sub')) n += kind === 'saisi' ? Number((norm(next.firstElementChild.textContent).match(/(\d+) projets?/) || [0, 1])[1]) : 1;
        }
        assertEqual(text, kind === 'saisi' ? `${n} projets` : `${n} OPE`, `${kind} : « ${text} » doit recouper les lignes dépliées (${n})`);
      });
      assertTrue(norm(panel().querySelector('thead').textContent).indexOf('Nombre') >= 0 && !/\bOPE\b/.test(norm(panel().querySelector('thead').textContent)), 'l\'en-tête ne dit plus « OPE » : l\'unité est dans la cellule');
      unload();
    });

    it('« Voir les 7 autres » montre tous les projets (toujours triés) et « Replier la liste » revient aux 5 ; le montant de chaque ligne recoupe le total ; chaque acronyme et chaque « Ouvrir » ouvre la fiche', async function () {
      const data = withSaisis(12);
      await load(data.projets, data.lignes, data.rows);
      click(pill()); click(panel().querySelector('tr[data-db-recon-cause="saisi"]'));
      const more = () => panel().querySelector('[data-db-recon-more]');
      assertEqual(norm(more().textContent), 'Voir les 7 autres');
      click(more());
      assertEqual(subRows().length, 12, 'les 12 projets');
      assertEqual(norm(more().textContent), 'Replier la liste');
      const amounts = subRows().map(row => Number(amountOf(row).replace(/[^\d-]/g, '')));
      assertDeepEqual(amounts, amounts.slice().sort((a, b) => b - a), 'tout est trié par montant décroissant');
      assertEqual(amounts.reduce((sum, value) => sum + value, 0), 78000, 'les montants des lignes font le total de la cause');
      assertTrue(subRows().every(row => !!row.querySelector('button.db-acr[data-db-open-project]') && !!row.querySelector('button.db-rc-act[data-db-open-project]')), 'chaque ligne : acronyme cliquable ET bouton « Ouvrir » (zéro impasse)');
      const opened = [], real = window.ProjectModal.open;
      window.ProjectModal.open = row => opened.push(row.id);
      try {
        click(subRows()[0].querySelector('button.db-acr')); click(subRows()[1].querySelector('button.db-rc-act'));
      } finally { window.ProjectModal.open = real; }
      assertDeepEqual(opened, [Number(subRows()[0].querySelector('button.db-acr').dataset.dbOpenProject), Number(subRows()[1].querySelector('button.db-acr').dataset.dbOpenProject)], 'les deux boutons ouvrent la fiche du projet de leur ligne');
      click(more());
      assertEqual(subRows().length, 5, 'replié : 5 lignes');
      click(panel().querySelector('tr[data-db-recon-cause="saisi"]'));
      click(panel().querySelector('tr[data-db-recon-cause="saisi"]'));
      assertEqual(subRows().length, 5, 'la liste reste repliée quand on referme puis rouvre la cause');
      unload();
    });

    it('règle générale : sur tout jeu, une ligne du panneau cite au plus 2 projets (boutons) et n\'en liste jamais en texte ; jusqu\'à 5 projets, une seule ligne, sans « Voir les autres »', async function () {
      for (const n of [1, 2, 3, 5, 6, 30]) {
        const data = withSaisis(n);
        await load(data.projets, data.lignes, data.rows);
        click(pill()); expandAll();
        Array.from(panel().querySelectorAll('tr.db-rc-sub td:first-child')).forEach(cell => {
          const cited = cell.querySelectorAll('[data-db-open-project]').length;
          assertTrue(cited <= 2, `${n} projets saisis : ${cited} projets cités sur une seule ligne`);
          const clone = cell.cloneNode(true); Array.from(clone.querySelectorAll('button')).forEach(button => button.remove());
          assertTrue(!/POSTE-\d\d/.test(clone.textContent), `${n} projets saisis : un projet cité en texte, hors d'un bouton : ${norm(cell.textContent).slice(0, 80)}`);
        });
        const expectedRows = n > 2 ? Math.min(n, 5) : 0;
        assertEqual(subRows().length, expectedRows, `${n} projets saisis : ${expectedRows} lignes de projet`);
        assertEqual(!!panel().querySelector('[data-db-recon-more]'), n > 5, `${n} projets saisis : « Voir les autres » seulement au-delà de 5`);
        unload();
      }
    });

    it('le panneau dit d\'où vient le chiffre « UB Invest » : date de l\'export, lignes reçues et comptées, financeur compté ET total de tous les financeurs (celui d\'UB Invest) ; une ligne non comptée est expliquée avec un bouton', async function () {
      const data = COFIN();
      const dated = data.rows.map(item => Object.assign({ Lot: '2026-12-04T09:00:00Z' }, item));
      await load(data.projets, data.lignes, dated);
      click(pill());
      const src = panel().querySelector('.db-rc-src');
      assertTrue(!!src, 'le bloc « source » est dans le panneau');
      const text = norm(src.textContent);
      assertIncludes(text, 'Export UB Invest du 04/12/2026'); assertIncludes(text, '2 lignes reçues, 2 comptées');
      assertIncludes(text, 'Périmètre : InnovationS');
      const outText = norm(panel().querySelector('.db-rc-out').textContent); // 158 000 + 174 000 = 332 000 : la différence avec le total d'UB Invest est nommée, ligne « hors filtres » ①, pas seulement le total
      assertIncludes(outText, '332 000'); assertIncludes(outText, 'Autres financeurs'); assertIncludes(outText, '174 000'); assertIncludes(outText, 'hors filtres');
      assertTrue(!/158 000/.test(text), 'le montant du périmètre est dans la carte « UB Invest », pas redit ici : ' + text);
      assertEqual(src.querySelectorAll('button').length, 0, 'rien de non compté : aucun bouton');
      assertTrue(!/non comptées/.test(text), 'ni « non comptées » quand tout est compté');
      unload();
      // Une ligne d'un envoi d'essai et une ligne sans N° OPE : écartées, chacune avec sa raison ; l'essai se règle dans l'import.
      const more = dated.concat([{ id: 9, N_OPE: 'OPE-ESSAI', Financeur: 'InnovationS', Montant_attribue: 900, Projet: 'Projet essai', Lot: 'essai 3' }, { id: 10, N_OPE: '', Financeur: '', Montant_attribue: null, Projet: 'Projet sans financement', Lot: '2026-12-04T09:00:00Z' }]);
      await load(data.projets, data.lignes, more);
      click(pill());
      const src2 = panel().querySelector('.db-rc-src'), text2 = norm(src2.textContent);
      assertIncludes(text2, '4 lignes reçues, 2 comptées'); assertIncludes(text2, 'non comptées : 1 d\'un envoi essai · 1 sans N° OPE (aucun montant)');
      assertEqual(src2.querySelectorAll('button[data-db-import-open]').length, 1, 'un bouton « Ouvrir l\'import » règle l\'envoi d\'essai (zéro impasse)');
      unload();
    });

    it('les montants du rapprochement gardent leurs centimes (13 127 563,87 €) pour se comparer à l\'écran d\'UB Invest', async function () {
      const input = [project(1, 'CENTS', { Ligne_OPE: ['L', 1] })], lignes = [line(1, 'OPE-C', { Montant_attribue: 1000.5 })];
      await load(input, lignes, [exp(1, 'OPE-C', 'InnovationS', 1000.25)].map(item => Object.assign({ Lot: '2026-12-04T09:00:00Z' }, item)));
      click(pill());
      const boxes = Array.from(panel().querySelectorAll('.db-rc-eq b')).map(el => norm(el.textContent));
      assertEqual(boxes[0], '1 000,50 €', 'Dashboard au centime'); assertEqual(boxes[1], '1 000,25 €', 'UB Invest au centime');
      unload();
    });

    it('aucun écart : la pastille est grise « ✓ », le panneau dit « aucune différence » ; sans export chargé : pas de pastille', async function () {
      await load([project(1, 'A', { Ligne_OPE: ['L', 1] })], [line(1, 'OPE-A', { Montant_attribue: 1000 })], [exp(1, 'OPE-A', 'InnovationS', 1000)]);
      assertEqual(norm(pill().textContent), 'UB Invest ✓');
      assertTrue(pill().classList.contains('is-same'), 'grise, jamais verte ni orange');
      click(pill());
      assertIncludes(norm(panel().textContent), 'Aucune différence');
      assertEqual(panel().querySelectorAll('tr.db-rc-cause').length, 0);
      unload();
      await load([project(1, 'A', { Ligne_OPE: ['L', 1] })], [line(1, 'OPE-A', { Montant_attribue: 1000 })], []);
      assertEqual(pill(), null, 'pas d\'export = pas de rapprochement inventé');
      unload();
    });

    it('mise en page : la ligne Total ne grandit pas avec la pastille, le panneau tient dans la page (1100 px), 4 tailles de police au plus', async function () {
      const data = COFIN();
      await load(data.projets, data.lignes, []);
      const bare = list().querySelector('.db-totalrow').getBoundingClientRect().height;
      unload();
      await load(data.projets, data.lignes, data.rows);
      const withPill = list().querySelector('.db-totalrow').getBoundingClientRect().height;
      assertTrue(Math.abs(withPill - bare) <= 1, `hauteur de la ligne Total : ${withPill} contre ${bare}`);
      click(pill());
      expandAll();
      const box = panel(), rect = box.getBoundingClientRect(), parent = list().getBoundingClientRect();
      assertTrue(box.scrollWidth <= box.clientWidth + 1, `rien ne déborde du panneau (${box.scrollWidth} > ${box.clientWidth})`);
      assertTrue(rect.left >= parent.left - 1 && rect.right <= parent.right + 1, 'le panneau reste dans la liste');
      const sizes = new Set(Array.from(box.querySelectorAll('*')).filter(el => el.childNodes.length && Array.from(el.childNodes).some(node => node.nodeType === 3 && node.textContent.trim())).map(el => getComputedStyle(el).fontSize));
      assertTrue(sizes.size <= 4, 'tailles de police : ' + Array.from(sizes).join(', '));
      unload();
    });

  });
})();
