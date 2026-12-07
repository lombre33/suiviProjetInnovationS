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
  const listTotal = (input, state) => L().compute(input.dataset, Object.assign({ years: ALL_YEARS() }, state)).kpi.att;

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

    it('le total du Dashboard du rapprochement est celui de la liste (toutes années, sans filtre) quel que soit le financeur choisi', function () {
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

    it('quand des années ou des filtres réduisent le total affiché, le panneau le dit une fois et compte toutes les années comme UB Invest', async function () {
      const data = COFIN();
      await load(data.projets, data.lignes, data.rows, [2026]);
      click(pill());
      assertIncludes(norm(panel().querySelector('.db-rc-note').textContent), 'ne compte que les années et filtres choisis');
      assertEqual(norm(panel().querySelector('.db-rc-eq b').textContent), '337 000 €', 'toutes les années dans le rapprochement, quelle que soit la sélection');
      unload();
    });
  });
})();
