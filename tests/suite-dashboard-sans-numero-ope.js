/**
 * Non-regression suite : les financements SANS N° OPE comptent dans le total d'UB Invest (règle R3, Antoine, 14/12/2026 : « oui ils ont bien été attribués » ; « on va éviter les calculs dans le widget autre
 * que des sommes de lignes »). Une ligne du DERNIER envoi valide sans N° OPE est une ligne d'UB Invest comme les autres : elle est dans le total, dans la chaîne « hors filtres » (① autres financeurs, ② années,
 * ③ filtres de liste), LISTÉE sous « Sans N° OPE · projet », jamais écartée ; la fonction `DashboardLogic.noOpeLines` la donne telle que l'envoi la porte (le contrôle de gestion la réutilise).
 * Règle générale testée : total d'UB Invest = somme de TOUTES les lignes du dernier envoi, avec ou sans N° OPE, sous n'importe quels filtres. Données fictives.
 */
(function () {
  'use strict';

  const L = () => window.DashboardLogic;
  const NA = () => window.NegativeAmounts;
  const PROGRAMMES = [{ id: 1, Programme: 'Programme fictif' }, { id: 2, Programme: 'Autre programme' }];
  const project = (id, acr, extra) => Object.assign({ id, Acronyme: acr, Projet: acr, Programme: 1, Statut_operationnel_projet: 'en cours' }, extra);
  const line = (id, code, extra) => Object.assign({ id, N_OPE: code, totalCPConsomme: 0, Montant_attribue: 0, Bailleur: ['L', 'InnovationS'] }, extra);
  const LOT = day => `2026-12-${String(day).padStart(2, '0')}T09:00:00Z`;
  // Une ligne de l'export : avec N° OPE (`code`) ou sans (code vide). `years` = { 2024: 100000, … }
  const row = (id, code, projet, financeur, amount, extra) => Object.assign({
    id, N_OPE: code, Projet: projet, Programme: 'Programme fictif', Financeur: financeur, Montant_attribue: amount, Lot: LOT(5), Ligne_budgetaire: 'CRB / SO'
  }, extra);
  const withYears = (item, years) => Object.assign(item, Object.keys(years).reduce((out, year) => Object.assign(out, { [`Attribue_${year}`]: years[year] }), {}));
  const ALL_YEARS = () => L().YEARS.concat([L().NO_YEAR]);
  const ok = (value, within) => Math.abs(value) <= (within || 0.02); // chaque ligne du rapprochement est arrondie au centime : la chaîne recoupe à 2 centimes près
  const setup = (projets, lignes, rows, lots) => {
    const dataset = L().buildDataset({ projets, programmes: PROGRAMMES, lignes, depenses: [] });
    const active = L().exportLines(rows, lots || []);
    return { dataset, split: L().financeurSplit(active), bare: L().noOpeLines(rows, lots || []) };
  };
  const recon = (input, state) => L().reconcileAttribue(input.dataset, input.split, state, input.bare);

  // Un export fictif : une OPE avec N° (1 000 €) et quatre lignes SANS N° OPE (dont une sans nom de projet), plus tout ce qui ne compte pas (envoi ancien, refusé, ligne retirée de la file).
  const EXPORT = () => ({
    rows: [
      row(1, 'OPE-A', 'ALPHA', 'InnovationS', 1000),
      withYears(row(2, '', 'Projet sans OPE X', 'InnovationS', 250000), { 2024: 100000, 2025: 150000 }),
      row(3, '', 'Projet sans OPE Y', 'IdEx', 120000),
      row(4, '', 'Projet sans OPE Z', '', 42500),
      row(5, '', '', 'InnovationS', 5000),
      row(6, '', 'Projet ancien', 'InnovationS', 999999, { Lot: LOT(4) }),               // envoi plus ancien : n'est plus UB Invest
      row(7, '', 'Projet refusé', 'InnovationS', 888888, { Lot: LOT(6) }),               // envoi refusé
      row(8, '', 'Projet retiré', 'InnovationS', 777777, { Retire_de_la_file: '2026-12-05T10:00:00Z' })
    ],
    lots: [{ id: 1, Lot: LOT(4), Statut: 'Valide' }, { id: 2, Lot: LOT(5), Statut: 'Valide' }, { id: 3, Lot: LOT(6), Statut: 'Refuse' }]
  });

  describe('Dashboard — les lignes sans N° OPE de l\'export : la fonction partagée `noOpeLines`', function () {
    it('donne les lignes du dernier envoi valide sans N° OPE, telles que l\'envoi les porte (id, Projet, Programme, Financeur, Montant_attribue), sans rien de l\'envoi ancien, refusé ou retiré', function () {
      const data = EXPORT();
      const lines = L().noOpeLines(data.rows, data.lots);
      assertDeepEqual(lines.map(item => item.id), [2, 3, 4, 5], 'les quatre lignes du dernier envoi, dans l\'ordre de l\'export');
      const x = lines[0];
      assertEqual(x.Projet, 'Projet sans OPE X'); assertEqual(x.Programme, 'Programme fictif'); assertEqual(x.Financeur, 'InnovationS'); assertEqual(x.Montant_attribue, 250000);
      assertEqual(x.Attribue_2024, 100000, 'les champs de l\'export sont intacts');
      assertEqual(lines.reduce((sum, item) => sum + item.Montant_attribue, 0), 417500, 'une somme de lignes, rien d\'autre');
      assertEqual(lines[3].Projet, '', 'une ligne sans N° OPE ni projet reste là aussi : son montant est dans le total d\'UB Invest');
    });

    it('une même ligne envoyée deux fois dans l\'envoi ne compte qu\'une fois (même règle que les autres lignes) ; une ligne AVEC N° OPE n\'y est jamais', function () {
      const rows = [row(1, 'OPE-A', 'ALPHA', 'InnovationS', 1000), row(2, '', 'Projet X', 'InnovationS', 300), row(3, '', 'Projet X', 'InnovationS', 400)];
      const lines = L().noOpeLines(rows, []);
      assertDeepEqual(lines.map(item => [item.id, item.Montant_attribue]), [[3, 400]], 'la dernière version de la ligne');
      assertFalse(lines.some(item => item.N_OPE), 'aucune ligne avec N° OPE');
    });

    it('lit les montants négatifs comme tout l\'export : écartés (lus 0, la ligne reste) par défaut, comptés quand le bouton « Afficher les négatifs » est allumé ; noOpeLinesRaw les garde tels quels', function () {
      const rows = [row(1, 'OPE-A', 'ALPHA', 'InnovationS', 1000), row(2, '', 'Projet X', 'InnovationS', 300), row(3, '', 'Projet N', 'MESRI', -30000)];
      try {
        assertDeepEqual(L().noOpeLines(rows, []).map(item => item.Montant_attribue), [300, 0], 'écarté : lu 0');
        assertDeepEqual(L().noOpeLinesRaw(rows, []).map(item => item.Montant_attribue), [300, -30000], 'brut : tel quel');
        NA().setMode('inclus');
        assertDeepEqual(L().noOpeLines(rows, []).map(item => item.Montant_attribue), [300, -30000], 'affiché : compté comme un autre montant');
      } finally { NA().setMode('ecartes'); }
    });

    it('sans export : rien ; jamais une ligne inventée', function () {
      assertDeepEqual(L().noOpeLines([], []), []);
      assertDeepEqual(L().noOpeLines(null, null), []);
    });
  });

  describe('Dashboard — lecture de l\'export : une ligne sans N° OPE est comptée, jamais « aucun montant »', function () {
    it('le total lu, les lignes comptées et les lignes non comptées recoupent : les lignes sans N° OPE sont dans le total et dans les lignes comptées', function () {
      const data = EXPORT();
      const r = L().exportReading(data.rows, data.lots);
      assertEqual(r.total, 8);
      assertEqual(r.read, 5, 'OPE-A et les quatre lignes sans N° OPE');
      assertEqual(r.noOpe, 4, 'dont quatre lignes sans N° OPE');
      assertEqual(r.amount, 1000 + 417500, 'tous financeurs, avec et sans N° OPE : le total d\'UB Invest');
      assertFalse(r.skipped.some(item => item.why === 'sans-numero' || /aucun montant/.test(item.label)), 'plus de « sans N° OPE (aucun montant) » : ' + JSON.stringify(r.skipped));
      assertEqual(r.read + r.skipped.reduce((sum, item) => sum + item.n, 0), r.total, 'jamais une ligne perdue sans raison');
    });
  });

  describe('Dashboard — rapprochement : les lignes sans N° OPE sont dans le total d\'UB Invest et dans la chaîne « hors filtres »', function () {
    const world = () => {
      const data = EXPORT();
      return setup([project(1, 'ALPHA', { Ligne_OPE: ['L', 1] })], [line(1, 'OPE-A', { Montant_attribue: 1000 })], data.rows, data.lots);
    };

    it('le total d\'UB Invest = toutes les lignes du dernier envoi (418 500 €) ; sous InnovationS, la ligne IdEx sort sur ① et les autres sont des lignes « Sans N° OPE · projet »', function () {
      const r = recon(world(), { years: ALL_YEARS() });
      assertEqual(r.ubExport, 418500, 'total d\'UB Invest : 1 000 + 250 000 + 120 000 + 42 500 + 5 000');
      assertEqual(r.outside.autres, 120000, '① : la ligne d\'un autre financeur (IdEx)');
      assertEqual(r.subtotal, 298500, 'UB Invest pour InnovationS');
      assertEqual(r.ub, 298500, 'dans le périmètre : toutes les années comptées');
      const seul = r.causes.find(cause => cause.kind === 'sans-ope');
      assertTrue(!!seul, 'les lignes que le Dashboard ne porte sur aucun projet sont listées sous leur propre cause « Attribué sans N° OPE »');
      assertFalse(r.causes.some(cause => cause.kind === 'export-seul'), 'jamais mélangées aux OPE de l\'export qu\'aucun projet ne porte (ici : aucune)');
      assertEqual(seul.amount, -297500);
      assertDeepEqual(seul.items.map(item => item.code).sort(), ['Sans N° OPE · Projet sans OPE X', 'Sans N° OPE · Projet sans OPE Z', 'Sans N° OPE · projet non précisé'].sort(), 'chaque ligne est nommée par son projet');
      assertEqual(r.dashboard, 1000); assertEqual(r.gap, 1000 - 298500);
      assertTrue(r.exact, 'la décomposition reste exacte à l\'euro près');
      const both = recon(world(), { innovations: true, idex: true, years: ALL_YEARS() });
      assertEqual(both.ub, 418500); assertEqual(both.outside.autres, 0, 'les deux financeurs comptés : plus rien hors périmètre');
      assertTrue(both.exact);
    });

    it('une année décochée sort sur ②, un filtre de liste met les lignes sans N° OPE sur ③ (aucun projet ne les porte) : elles ne disparaissent jamais', function () {
      const years = recon(world(), { years: [2022, 2023, 2024, 2026, L().NO_YEAR] });
      assertEqual(years.outside.annees, 150000, '② : l\'année 2025 de la ligne « Projet sans OPE X »');
      assertEqual(years.ubExport, 418500, 'le total d\'UB Invest ne bouge pas avec les années');
      assertTrue(years.exact);
      const filtered = recon(world(), { years: ALL_YEARS(), search: 'alpha' });
      assertEqual(filtered.outside.liste, 297500, '③ : sous un filtre de liste, les lignes qu\'aucun projet ne porte sortent du périmètre');
      assertEqual(filtered.outside.listeN, 3);
      assertEqual(filtered.ub, 1000);
      assertEqual(filtered.ubExport - filtered.outside.autres - filtered.outside.annees - filtered.outside.liste, filtered.ub, 'la chaîne recoupe');
      assertFalse(filtered.causes.some(cause => cause.kind === 'sans-ope' || cause.kind === 'export-seul'), 'plus de cause « Attribué sans N° OPE » : hors périmètre');
    });

    it('les montants négatifs : masqués, ils ne sont ni comptés ni listés (le total ne bouge pas) ; affichés, ils comptent comme tout autre montant, des deux côtés', function () {
      const rows = EXPORT().rows.concat([row(9, '', 'Projet négatif', 'InnovationS', -30000)]), lots = EXPORT().lots;
      const state = { years: ALL_YEARS() };
      try {
        const hidden = setup([project(1, 'ALPHA', { Ligne_OPE: ['L', 1] })], [line(1, 'OPE-A', { Montant_attribue: 1000 })], rows, lots);
        const off = recon(hidden, state);
        assertEqual(off.ubExport, 418500, 'masqués : le total d\'UB Invest ne les compte pas');
        assertFalse(JSON.stringify(off.causes).includes('Projet négatif'), 'masqués : aucune ligne sur eux (une ligne à 0 n\'est jamais listée)');
        NA().setMode('inclus');
        const shown = setup([project(1, 'ALPHA', { Ligne_OPE: ['L', 1] })], [line(1, 'OPE-A', { Montant_attribue: 1000 })], rows, lots);
        const on = recon(shown, state);
        assertEqual(on.ubExport, 418500 - 30000, 'affichés : comptés comme tout autre montant');
        assertTrue(on.causes.find(cause => cause.kind === 'sans-ope').items.some(item => item.code === 'Sans N° OPE · Projet négatif' && item.ub === -30000), 'et listés');
        assertTrue(on.exact);
      } finally { NA().setMode('ecartes'); }
    });

    it('un export fait SEULEMENT de lignes sans N° OPE a lui aussi son rapprochement (le total d\'UB Invest n\'est jamais perdu faute de N° OPE)', function () {
      const rows = [row(1, '', 'Projet X', 'InnovationS', 300)];
      const input = setup([project(1, 'ALPHA')], [], rows);
      assertEqual(input.split.size, 0, 'aucune OPE');
      const r = recon(input, {});
      assertTrue(!!r, 'un rapprochement existe');
      assertEqual(r.ubExport, 300); assertEqual(r.ub, 300);
      assertEqual(L().reconcileAttribue(input.dataset, input.split, {}, []), null, 'sans aucune ligne : rien');
    });

    it('règle générale : sur 300 exports aléatoires et chaque combinaison de filtres, le total d\'UB Invest = la somme de TOUTES les lignes du dernier envoi, la chaîne ①②③ recoupe et la décomposition est exacte', function () {
      let seed = 14122026;
      const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
      const pick = list => list[Math.floor(rand() * list.length)];
      const bad = [];
      let checked = 0, withBare = 0;
      for (let n = 0; n < 300; n++) {
        const rows = [], count = 2 + Math.floor(rand() * 10);
        let expected = 0;
        for (let i = 1; i <= count; i++) {
          const code = rand() > 0.4 ? `OPE-${1 + Math.floor(rand() * 5)}` : '';
          // Un projet distinct par ligne sans N° OPE, une ligne budgétaire distincte par ligne avec : aucune ligne n'est une version d'une autre (le total attendu est alors la somme brute).
          const amount = Math.round(rand() * 1e6) / 100 * (rand() > 0.85 ? -1 : 1);
          const years = {}; if (rand() > 0.5) years[pick([2023, 2024, 2025])] = Math.abs(amount) / 2;
          const added = withYears(row(i, code, code ? `Projet ${i}` : `Sans OPE ${i}`, pick(['InnovationS', 'InnovationS', 'IdEx', 'MESRI', '']), amount, { Ligne_budgetaire: `L${i}` }), years);
          rows.push(added);
          if (!code) withBare += 1;
          if (amount > 0) expected += amount;
        }
        const lines = rows.filter(item => item.N_OPE).map((item, index) => line(index + 1, item.N_OPE, { Montant_attribue: Math.max(0, item.Montant_attribue) }));
        const input = setup([project(1, 'P1', { Ligne_OPE: ['L', 1] }), project(2, 'P2', { Programme: 2, c2026_M10_Fonctionnement: 500 })], lines.slice(0, 1), rows);
        expected = Math.round(expected * 100) / 100;
        [{}, { innovations: true, idex: true }, { idex: true, innovations: false }, { years: [2024] }, { years: [2023, 2025, L().NO_YEAR], innovations: true, idex: true }, { search: 'p1' }, { programmes: ['Autre programme'], innovations: true, idex: true }].forEach(state => {
          const r = recon(input, state);
          if (!r) { bad.push(`jeu ${n} ${JSON.stringify(state)} : aucun rapprochement`); return; }
          checked += 1;
          if (!ok(r.ubExport - expected)) bad.push(`jeu ${n} ${JSON.stringify(state)} : total ${r.ubExport} ≠ somme des lignes ${expected}`);
          if (!ok(r.ubExport - r.outside.autres - r.subtotal)) bad.push(`jeu ${n} ${JSON.stringify(state)} : ① ne recoupe pas`);
          if (!ok(r.subtotal - r.outside.annees - r.outside.liste - r.ub)) bad.push(`jeu ${n} ${JSON.stringify(state)} : ② ③ ne recoupent pas : ${r.subtotal} − ${r.outside.annees} − ${r.outside.liste} ≠ ${r.ub}`);
          if (!r.exact) bad.push(`jeu ${n} ${JSON.stringify(state)} : écart ${r.gap} ≠ causes ${r.total}`);
          const reading = L().exportReading(rows, []);
          if (reading && !ok(reading.amount - r.ubExport)) bad.push(`jeu ${n} : lecture ${reading.amount} ≠ rapprochement ${r.ubExport}`);
        });
      }
      assertDeepEqual(bad.slice(0, 5), [], 'jamais une ligne sans N° OPE perdue, jamais un total différent');
      assertTrue(checked >= 2000 && withBare > 300, `${checked} combinaisons, ${withBare} lignes sans N° OPE`);
    });
  });

  // ===========================================================================================================
  // Page : le panneau « UB Invest » du Dashboard liste ces lignes, et son total est celui d'UB Invest.
  const P = () => window.DashboardPage;
  const byId = id => document.getElementById(id);
  const click = el => fireMouse(el, 'click');
  const norm = text => String(text).replace(/ | /g, ' ').replace(/\s+/g, ' ').trim();
  const columnar = rows => {
    const columns = Array.from(new Set(rows.flatMap(item => Object.keys(item)).filter(key => key !== 'id')));
    const out = { id: rows.map(item => item.id) };
    columns.forEach(col => { out[col] = rows.map(item => (item[col] === undefined ? null : item[col])); });
    return out;
  };
  async function load(projets, lignes, rows, lots) {
    window.__mockSetTable('Projets', columnar(projets));
    window.__mockSetTable('Programmes', columnar(PROGRAMMES));
    window.__mockSetTable('Import_Financements', columnar(rows));
    window.__mockSetTable('Import_Lots', columnar(lots || []));
    window.__mockSetTable('Lignes_OPE', columnar(lignes));
    window.__mockSetTable('Depenses_OPE', columnar([]));
    window.__mockSetTable('_grist_Tables', { id: [1], tableId: ['Projets'] });
    window.__mockSetTable('_grist_Tables_column', { id: [], parentId: [], colId: [], type: [], widgetOptions: [], description: [] });
    await window.CoreGrist.loadColumnDescriptions();
    const tables = await window.CoreGrist.loadAllTables();
    Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
    P().resetState(); P().resetPrefsRow();
    P().state.engine = 'maison';
    byId('view-dashboard').classList.remove('hidden');
    window.renderDashboard();
    await waitFor(() => P().state.expensesState === 'ready', 'dépenses lues');
  }
  function unload() { byId('view-dashboard').classList.add('hidden'); P().resetState(); P().resetPrefsRow(); }

  describe('Dashboard — page : le panneau « UB Invest » dit les lignes sans N° OPE', function () {
    it('le total d\'UB Invest du panneau compte les lignes sans N° OPE ; la cause « Attribué sans N° OPE » les liste, chacune « Sans N° OPE · projet » avec son montant', async function () {
      const data = EXPORT();
      await load([project(1, 'ALPHA', { Ligne_OPE: ['L', 1] })], [line(1, 'OPE-A', { Montant_attribue: 1000 })], data.rows, data.lots);
      try {
        const pill = byId('view-dashboard').querySelector('.db-totalrow .db-rc-pill');
        assertTrue(!!pill, 'le rapprochement existe');
        click(pill);
        const panel = byId('db-recon');
        assertTrue(!!panel, 'le panneau s\'ouvre');
        const out = norm(panel.querySelector('table.db-rc-out').textContent);
        assertIncludes(out, 'Total d\'UB Invest'); assertIncludes(out, '418 500 €'); assertIncludes(out, '120 000 €');
        const cause = panel.querySelector('tr[data-db-recon-cause="sans-ope"]');
        assertTrue(!!cause, 'la cause est listée');
        assertEqual(norm(cause.querySelectorAll('td')[1].textContent), '3 lignes', 'des lignes, jamais « 3 OPE »');
        assertIncludes(norm(cause.textContent), 'Attribué sans N° OPE');
        click(cause);
        const subs = Array.from(byId('db-recon').querySelectorAll('tr.db-rc-sub')).map(item => norm(item.textContent));
        assertEqual(subs.length, 3);
        assertTrue(subs.some(text => text.includes('Sans N° OPE · Projet sans OPE X') && text.includes('UB Invest 250 000 €') && text.includes('−250 000 €')), 'une ligne par financement, son montant : ' + JSON.stringify(subs));
        assertTrue(subs.some(text => text.includes('Sans N° OPE · projet non précisé') && text.includes('5 000 €')), 'même sans nom de projet');
        const reading = norm(byId('db-recon').querySelector('.db-rc-src').textContent);
        assertIncludes(reading, '8 lignes reçues, 5 comptées');
        assertFalse(/aucun montant/.test(reading), 'plus « aucun montant » : ' + reading);
      } finally { unload(); }
    });
  });
})();
