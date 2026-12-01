/**
 * Non-regression suite : le Dashboard lit l'attribué sur la ligne OPE (01/12/2026).
 *
 * Décision d'Antoine (30/11 puis 01/12/2026) : « on bascule sur la lecture de l'attribué depuis la ligne OPE avec un module dédié de contrôle de gestion pour relever
 * les écarts et incohérences ; le Dashboard utilise en date de début celle de l'instance rattachée et de fin celle de fin de l'OPE ». Rien ne s'écrit dans
 * Lignes_OPE qui ne vienne d'UB Invest. Cas vu par Antoine (programme « Tiers lieux ») : 2 000 € attribués, 249 748 € consommés, 12 487 %. Données fictives.
 */
(function () {
  'use strict';

  const L = () => window.DashboardLogic;
  const A = () => window.AlertsLogic;
  const C = () => window.OpeControlLogic;
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const PROGRAMMES = [{ id: 1, Programme: 'Tiers lieux' }];
  const p = (id, acr, extra) => Object.assign({ id, Acronyme: acr, Projet: acr, Programme: 1, Statut_operationnel_projet: 'en cours' }, extra);
  const build = (projets, lignes) => L().buildDataset({ projets, programmes: PROGRAMMES, lignes, depenses: [] });
  const run = (projets, lignes, state) => L().compute(build(projets, lignes), Object.assign({ years: [2026] }, state));
  const entries = model => model.groups.flatMap(group => group.projects);
  const find = (model, acr) => entries(model).find(entry => entry.project.acronyme === acr);

  // OPE RH partagée : le projet « Technicien » porte la ligne (consommé 249 748 €), la réattribution a saisi 2 000 € dans Projets.
  const TIERS_LIGNES = [{ id: 1, N_OPE: 'OPE-RH', totalCPConsomme: 249748, Consomme_AE: 250000, Montant_attribue: 250000, Attribue_2025: 100000, Attribue_2026: 150000, Bailleur: ['L', 'InnovationS'] }];
  const TIERS = [
    p(1, 'TECHNICIEN', { Ligne_OPE: ['L', 1] }),
    p(2, 'COHABIT', { Ligne_OPE: ['L', 1], Projet_Parent_le_cas_echeant_: 1, c2026_M10_Fonctionnement: 2000, prolongation_numeroDecisionInitial: 'DEC-1' })
  ];

  describe('Dashboard — attribué lu sur la ligne OPE (import UB Invest), le saisi de Projets en repli', function () {
    it('le cas des Tiers lieux : l\'attribué de l\'OPE remplace le 2 000 € saisi, plus de 12 487 %', function () {
      const model = run(TIERS, TIERS_LIGNES, { years: null });
      const tech = find(model, 'TECHNICIEN');
      assertEqual(tech.att, 250000, 'Attribue_2025 100 000 + Attribue_2026 150 000 ; la réattribution n\'ajoute pas ses 2 000 saisis');
      assertEqual(tech.cons, 249748, 'le consommé reste sur le projet qui porte la ligne');
      assertEqual(model.kpi.att, 250000, 'l\'attribué de l\'OPE compté une seule fois, la réattribution n\'ajoute pas ses 2 000 saisis');
      assertTrue(model.kpi.pctN < 101, 'on lit 100 %, pas 12 487 %');
    });

    it('par année : Attribue_2023…2026 de la ligne, pas les colonnes budget saisies ; hors bilan (2022, 2027+) rien n\'est compté dans les années', function () {
      const lignes = [{ id: 1, N_OPE: 'OPE-1', totalCPConsomme: 0, Montant_attribue: 600000, Attribue_2022: 50000, Attribue_2024: 100000, Attribue_2026: 300000 }];
      const projets = [p(1, 'A', { Ligne_OPE: ['L', 1], c2026_M10_Fonctionnement: 999, c2024_M10_Fonctionnement: 999 })];
      const data = build(projets, lignes);
      assertEqual(data.projects[0].att[2024], 100000);
      assertEqual(data.projects[0].att[2026], 300000);
      assertEqual(data.projects[0].att[2023], 0);
      assertEqual(data.projects[0].opes[0].budget, 600000, 'le total tous exercices vient de Montant_attribue');
      assertEqual(data.projects[0].opes[0].typed.budget, 1998, 'le saisi reste disponible pour le contrôle');
      assertEqual(data.projects[0].opes[0].attSource, 'ope');
    });

    it('repli sur le saisi de Projets : ligne sans montant importé, ligne dont un seul montant manque, projet sans ligne', function () {
      const lignes = [
        { id: 1, N_OPE: 'OPE-SANS', totalCPConsomme: 0, Montant_attribue: 0 },
        { id: 2, N_OPE: 'OPE-AVEC', totalCPConsomme: 0, Montant_attribue: 70000, Attribue_2026: 70000 }
      ];
      const projets = [
        p(1, 'SANS', { Ligne_OPE: ['L', 1], c2026_M10_Fonctionnement: 40000 }),
        p(2, 'MIXTE', { Ligne_OPE: ['L', 1, 2], c2026_M10_Fonctionnement: 55000 }),
        p(3, 'SANSLIGNE', { c2026_M10_Fonctionnement: 30000 })
      ];
      const data = build(projets, lignes);
      const by = acr => data.projects.find(project => project.acronyme === acr);
      assertEqual(by('SANS').att[2026], 40000);
      assertEqual(by('SANS').opes[0].attSource, 'projet');
      assertEqual(by('MIXTE').att[2026], 55000, 'une ligne sans montant : on ne mélange pas OPE et saisi');
      assertEqual(by('SANSLIGNE').att[2026], 30000);
    });

    it('une ligne partagée porte l\'attribué sur un seul projet (celui du consommé) : pas de double compte, la réattribution est comprise dans l\'OPE', function () {
      const model = run(TIERS, TIERS_LIGNES);
      const tech = find(model, 'TECHNICIEN');
      assertEqual(tech.att, 150000, 'bilan 2026 : Attribue_2026');
      const cohabit = find(model, 'COHABIT');
      assertEqual(cohabit, undefined, 'sous son projet d\'origine (réattribution regroupée)');
      assertEqual(tech.kids.length, 1);
      assertEqual(tech.kids[0].att, 0, 'la réattribution affiche 0 : son complément est dans l\'attribué de l\'OPE');
      assertEqual(tech.kids[0].attShared, true);
      assertEqual(tech.att, 150000, 'total du groupe = attribué de l\'OPE, pas + 2 000');
      assertEqual(tech.opes[0].attSource, 'ope');
      assertEqual(tech.opes[0].shared, false);
    });

    it('À plat : le projet qui ne porte pas la ligne affiche 0 et le dit', function () {
      const model = run(TIERS, TIERS_LIGNES, { reattrib: 'flat' });
      assertEqual(find(model, 'TECHNICIEN').att, 150000);
      const cohabit = find(model, 'COHABIT');
      assertEqual(cohabit.att, 0);
      assertEqual(cohabit.opes[0].shared, true);
      assertEqual(cohabit.opes[0].attSource, 'ope');
    });

    it('OPE lue sur la ligne : pas de répartition par masse (null), saisi : répartition conservée', function () {
      const lignes = [{ id: 1, N_OPE: 'OPE-1', Montant_attribue: 1000, Attribue_2026: 1000 }, { id: 2, N_OPE: 'OPE-2' }];
      const projets = [p(1, 'LIGNE', { Ligne_OPE: ['L', 1], c2026_M10_Fonctionnement: 5 }), p(2, 'SAISI', { Ligne_OPE: ['L', 2], c2026_M10_Fonctionnement: 700, c2026_M30_Personnel: 300 })];
      const model = run(projets, lignes);
      assertEqual(find(model, 'LIGNE').opes[0].attMasse, null);
      assertEqual(find(model, 'SAISI').opes[0].attMasse.M10_Fonctionnement, 700);
    });

    it('les alertes et le Dashboard comptent la même chose : attribué de l\'OPE, bailleur de la ligne', function () {
      const lignes = [{ id: 1, N_OPE: 'OPE-IDEX', totalCPConsomme: 10, Montant_attribue: 5000, Attribue_2026: 5000, Bailleur: ['L', 'Idex'] }];
      const projets = [p(1, 'IDEXONLY', { Ligne_OPE: ['L', 1], Bailleur: 'InnovationS', c2026_M10_Fonctionnement: 5000 })];
      const byDefault = run(projets, lignes);
      assertEqual(entries(byDefault).length, 0, 'la ligne dit Idex : absent de la vue InnovationS, même si Projets dit InnovationS');
      const withIdex = run(projets, lignes, { idex: true, innovations: false });
      assertEqual(find(withIdex, 'IDEXONLY').att, 5000);
    });
  });

  describe('Dashboard — le contrôle de gestion compare toujours le saisi de Projets à l\'OPE', function () {
    it('le contrôle lit le saisi (pas l\'attribué affiché, qui vient de l\'OPE) : une OPE différente reste différente', function () {
      const projets = [p(1, 'DIFF', { Ligne_OPE: ['L', 1], c2026_M10_Fonctionnement: 90000 })];
      const lignes = [{ id: 1, N_OPE: 'OPE-1', Montant_attribue: 100000, Attribue_2026: 100000 }];
      const data = build(projets, lignes);
      assertEqual(data.projects[0].att[2026], 100000, 'le Dashboard affiche l\'OPE');
      const result = C().compute(data);
      assertEqual(result.items[0].status, 'diff', 'le contrôle voit toujours 100 000 − 90 000');
      assertEqual(result.items[0].project, 90000);
    });
  });

  describe('Alertes — la fin de l\'OPE fait foi pour l\'échéance, la date de l\'instance pour le début', function () {
    const TODAY = '2026-11-24';
    const row = extra => p(1, 'ECH', Object.assign({ Ligne_OPE: ['L', 1], Instance_ratache_date: UTC(2026, 1, 28), Date_limite_financement: UTC(2027, 6, 1) }, extra));
    const metrics = (lignes, extra) => A().metrics(build([row(extra)], lignes).projects[0], TODAY);

    it('Date_fin_OPE (la plus tardive des lignes) remplace Projets.Date_limite_financement ; sans elle, repli sur la date limite', function () {
      const lignes = [{ id: 1, N_OPE: 'OPE-1', Montant_attribue: 1000, Date_fin_OPE: UTC(2027, 1, 3) }];
      const m = metrics(lignes);
      assertEqual(m.deadline, '2027-01-03');
      assertEqual(m.deadlineSource, 'ope');
      assertEqual(m.start, '2026-01-28', 'début = date de l\'instance');
      const two = metrics([{ id: 1, N_OPE: 'OPE-1', Montant_attribue: 1000, Date_fin_OPE: UTC(2026, 12, 1) }, { id: 2, N_OPE: 'OPE-2', Montant_attribue: 1000, Date_fin_OPE: UTC(2027, 3, 1) }], { Ligne_OPE: ['L', 1, 2] });
      assertEqual(two.deadline, '2027-03-01');
      const without = metrics([{ id: 1, N_OPE: 'OPE-1', Montant_attribue: 1000 }]);
      assertEqual(without.deadline, '2027-06-01');
      assertEqual(without.deadlineSource, 'projet');
    });

    it('une fin d\'OPE passée met le projet en échéance dépassée, même si la date limite saisie est lointaine', function () {
      const lignes = [{ id: 1, N_OPE: 'OPE-1', Montant_attribue: 100000, Consomme_AE: 40000, totalCPConsomme: 10000, Date_fin_OPE: UTC(2026, 10, 1) }];
      const result = A().compute(build([row({ Statut_operationnel_projet: 'en cours' })], lignes), { today: TODAY, horizon: 3 });
      assertEqual(result.ech.items.length, 1);
      assertEqual(result.ech.items[0].risk, 'late');
    });
  });

  // ===========================================================================================================
  // Page : d'où vient le montant (bulle), blocs par masse sans « Attribué » quand l'OPE ne le répartit pas, réattribution toujours visible
  const P = () => window.DashboardPage;
  const byId = id => document.getElementById(id);
  const view = () => byId('view-dashboard');
  const list = () => byId('db-list');
  const click = el => fireMouse(el, 'click');
  const norm = text => String(text).replace(/ | /g, ' ');
  const columnar = rows => {
    const columns = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(key => key !== 'id')));
    const out = { id: rows.map(row => row.id) };
    columns.forEach(col => { out[col] = rows.map(row => (row[col] === undefined ? null : row[col])); });
    return out;
  };
  async function load(projets, lignes, depenses, years) {
    window.__mockSetTable('Projets', columnar(projets));
    window.__mockSetTable('Programmes', columnar(PROGRAMMES));
    window.__mockSetTable('Lignes_OPE', columnar(lignes));
    window.__mockSetTable('Depenses_OPE', columnar(depenses || []));
    window.__mockSetTable('_grist_Tables', { id: [1], tableId: ['Projets'] });
    window.__mockSetTable('_grist_Tables_column', { id: [], parentId: [], colId: [], type: [], widgetOptions: [], description: [] });
    await window.CoreGrist.loadColumnDescriptions();
    const tables = await window.CoreGrist.loadAllTables();
    Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
    P().resetState(); P().resetPrefsRow();
    P().state.engine = 'maison';
    P().state.years = years || null;
    view().classList.remove('hidden');
    window.renderDashboard();
    await waitFor(() => P().state.expensesState === 'ready', 'dépenses lues');
    Array.from(list().querySelectorAll('.db-vhead')).forEach(head => { if (head.getAttribute('aria-expanded') === 'false') click(head); });
  }
  function unload() { view().classList.add('hidden'); P().resetState(); P().resetPrefsRow(); }
  const prow = acr => Array.from(list().querySelectorAll('.db-prow:not(.db-kid)')).find(row => row.querySelector('.db-acr').textContent === acr);
  const DEPENSES = [
    { id: 1, Exercice: 2026, Code_operation: 'OPE-RH', Nature_depense: 'M30', CP_consomme: 1000, AE_consomme: 1000, Fournisseur: 'RH Université', Date_creation: UTC(2026, 3, 1) },
    { id: 2, Exercice: 2026, Code_operation: 'OPE-RH', Nature_depense: 'M10', CP_consomme: 500, AE_consomme: 500, Fournisseur: 'ACME', Date_creation: UTC(2026, 4, 1) }
  ];

  describe('Dashboard — page : attribué lu sur la ligne OPE', function () {
    it('la bulle du montant dit d\'où il vient ; le volet de l\'OPE n\'affiche pas d\'attribué par masse quand il vient de la ligne', async function () {
      await load(TIERS, TIERS_LIGNES, DEPENSES);
      const row = prow('TECHNICIEN');
      assertIncludes(norm(row.querySelector('.db-att').textContent), '250 000 €');
      click(row.querySelector('[data-db-exp]'));
      assertEqual(prow('TECHNICIEN').querySelector('.db-att').title, 'Attribué d\'après la ligne OPE (import UB Invest)');
      click(list().querySelector('.db-orow [data-db-ope]'));
      const blocks = list().querySelectorAll('[data-db-opepanel] [data-db-masse]');
      assertTrue(blocks.length >= 2, 'blocs par masse présents');
      assertTrue(!/Attribué/.test(blocks[0].querySelector('.db-mfig').textContent), 'UB Invest ne répartit pas l\'attribué par masse');
      assertIncludes(blocks[0].querySelector('.db-mfig').textContent, 'Consommé');
      unload();
    });

    it('une OPE sans montant importé garde l\'attribué par masse saisi et le dit dans la bulle', async function () {
      const lignes = [{ id: 1, N_OPE: 'OPE-RH', totalCPConsomme: 1500 }];
      const projets = [p(1, 'SAISI', { Ligne_OPE: ['L', 1], c2026_M10_Fonctionnement: 700, c2026_M30_Personnel: 300 })];
      await load(projets, lignes, DEPENSES);
      const row = prow('SAISI');
      click(row.querySelector('[data-db-exp]'));
      assertIncludes(prow('SAISI').querySelector('.db-att').title, 'saisi dans Projets');
      click(list().querySelector('.db-orow [data-db-ope]'));
      const m10 = list().querySelector('[data-db-opepanel] [data-db-masse="M10_Fonctionnement"] .db-mfig');
      assertIncludes(norm(m10.textContent), 'Attribué 700 €');
      unload();
    });

    it('la réattribution reste listée sous son projet d\'origine même sans montant dans l\'année choisie, avec une bulle', async function () {
      await load(TIERS, TIERS_LIGNES, DEPENSES, [2024]);
      const mother = prow('TECHNICIEN');
      assertTrue(!!mother, 'le projet d\'origine est listé');
      click(mother.querySelector('[data-db-kids]'));
      const kid = list().querySelector('.db-kid');
      assertTrue(!!kid, 'la réattribution reste visible : son complément est dans l\'attribué de l\'OPE, elle n\'a plus de montant propre');
      assertIncludes(kid.querySelector('.db-att').title, 'Compris dans l\'attribué de l\'OPE');
      unload();
    });
    it('« consommé > attribué » : le pourcentage passe en orange, y compris quand l\'attribué est à 0 (01/12/2026)', async function () {
      const lignes = [
        { id: 1, N_OPE: 'OPE-OK', totalCPConsomme: 400, Montant_attribue: 1000, Attribue_2026: 1000 },
        { id: 2, N_OPE: 'OPE-DEP', totalCPConsomme: 1500, Montant_attribue: 1000, Attribue_2026: 1000 },
        { id: 3, N_OPE: 'OPE-ZERO', totalCPConsomme: 900, Montant_attribue: 0 },
        { id: 4, N_OPE: 'OPE-PLEIN', totalCPConsomme: 5000, Montant_attribue: 5000, Attribue_2026: 5000 },
        { id: 5, N_OPE: 'OPE-PRESQUE', totalCPConsomme: 4994, Montant_attribue: 5000, Attribue_2026: 5000 }
      ];
      const projets = [p(1, 'SOUS', { Ligne_OPE: ['L', 1] }), p(2, 'DEPASSE', { Ligne_OPE: ['L', 2] }), p(3, 'SANSATTR', { Ligne_OPE: ['L', 3] }), p(4, 'PLEIN', { Ligne_OPE: ['L', 4] }), p(5, 'PRESQUE', { Ligne_OPE: ['L', 5] })];
      await load(projets, lignes, [], null);
      const pp = acr => prow(acr).querySelector('.db-pp');
      assertTrue(!pp('SOUS').classList.contains('is-warn'), 'consommé sous l\'attribué : pas d\'alerte');
      assertTrue(pp('DEPASSE').classList.contains('is-warn'), 'consommé au-dessus de l\'attribué : orange');
      assertIncludes(norm(pp('DEPASSE').title), 'supérieur à l\'attribué');
      assertTrue(pp('SANSATTR').classList.contains('is-warn'), 'attribué à 0 avec du consommé : orange aussi');
      assertEqual(pp('SANSATTR').textContent, '—');
      assertIncludes(norm(pp('SANSATTR').title), 'rien n\'est attribué');
      assertTrue(list().querySelector('.db-totalrow .db-pp').classList.contains('is-warn'), 'le total de la liste (dépassements) l\'est aussi');
      // Un vrai 100 % : juste le texte en vert, sans bulle ; 4 994 € sur 5 000 € n'est pas un 100 %.
      assertEqual(pp('PLEIN').textContent, '100 %');
      assertTrue(pp('PLEIN').classList.contains('is-full') && !pp('PLEIN').classList.contains('is-warn'), 'consommé = attribué : vert, pas orange');
      assertEqual(pp('PLEIN').title, '', 'pas de bulle');
      assertEqual(pp('PRESQUE').textContent, '>99 %');
      assertTrue(!pp('PRESQUE').classList.contains('is-full') && !pp('PRESQUE').classList.contains('is-warn'), 'il manque 6 € : ni vert ni orange');
      assertTrue(L().isFull(5000, 5000) && !L().isFull(4994, 5000) && !L().isFull(0, 0) && !L().isFull(5001, 5000), 'isFull : exact au centime, attribué > 0');
      assertTrue(L().exceeds(1001, 1000) === false && L().exceeds(1002, 1000) === true && L().exceeds(0, 0) === false && L().exceeds(5, 0) === true, 'tolérance de 1 €, attribué à 0 compris');
      unload();
    });

    it('le numéro de l\'OPE est un bouton qui ouvre la ligne OPE : projet à une OPE comme projet à plusieurs OPE (01/12/2026)', async function () {
      const lignes = [
        { id: 1, N_OPE: 'OPE-UNE', totalCPConsomme: 100, Montant_attribue: 1000, Attribue_2026: 1000 },
        { id: 2, N_OPE: 'OPE-DEUX-A', totalCPConsomme: 100, Montant_attribue: 1000, Attribue_2026: 1000 },
        { id: 3, N_OPE: 'OPE-DEUX-B', totalCPConsomme: 100, Montant_attribue: 1000, Attribue_2026: 1000 }
      ];
      const projets = [p(1, 'UNE', { Ligne_OPE: ['L', 1] }), p(2, 'DEUX', { Ligne_OPE: ['L', 2], Ligne_OPE_2: ['L', 3], c2026_M10_Fonctionnement: 1000, c2026_M10_Fonctionnement_2: 1000 })];
      await load(projets, lignes, [], null);
      click(prow('UNE').querySelector('[data-db-exp]'));
      const single = list().querySelector('.db-orow [data-db-ope-open]');
      assertTrue(!!single, 'même seule, l\'OPE a sa ligne, avec son numéro cliquable');
      assertEqual(single.textContent, 'OPE-UNE');
      assertEqual(list().querySelectorAll('[data-db-opepanel]').length, 0, 'le détail des dépenses reste replié');
      click(single);
      assertTrue(!!byId('cp-ope-modal'), 'la modale de la ligne OPE s\'ouvre');
      assertEqual(byId('cp-ope-modal').querySelector('#cpo-nope').value, 'OPE-UNE');
      assertEqual(byId('cp-ope-modal').querySelector('h2').textContent, 'Modifier la ligne OPE');
      byId('cp-ope-modal').remove();
      click(prow('DEUX').querySelector('[data-db-exp]'));
      const multi = prow('DEUX').nextElementSibling.querySelectorAll('.db-orow [data-db-ope-open]');
      assertEqual(multi.length, 2, 'un bouton par OPE');
      click(multi[1]);
      assertEqual(byId('cp-ope-modal').querySelector('#cpo-nope').value, 'OPE-DEUX-B');
      byId('cp-ope-modal').remove();
      unload();
    });
  });
})();
