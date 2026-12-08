/**
 * Non-regression suite : filtre macro « Montants négatifs » — 08/12/2026.
 *
 * Antoine (08/12, 14:11) : « il me faut un filtre macro qui ne prend pas en compte les montants négatifs et me les affiche à part. Par défaut : pas de prise en compte, ni affichés, ni pris dans
 * les totaux. » Réglage de TOUTES les pages Finance (une seule lecture : js/core/negative-amounts.js), puce dans le sous-header (js/components/negative-panel.js), retenu par utilisateur
 * (Preferences_Widget.Dash_negatifs, écrit par le Dashboard).
 *
 * Règles générales (pas seulement un cas) :
 *   1. un montant négatif d'une des trois tables lues (dépenses de l'import BO, lignes OPE, lignes d'export UB Invest) vaut 0 dans toutes les lectures tant que le mode n'est pas « inclus » ;
 *      la ligne reste (N° OPE, structure) ; un « Disponible » négatif n'est pas un montant négatif ;
 *   2. AUCUN fichier du widget ne lit ces tables en brut pour additionner : le contrôle est statique (une lecture non enveloppée échoue) ;
 *   3. sous chaque mode et chaque combinaison de filtres, tout total affiché est la somme des lignes sous les yeux ; hors « inclus », aucun montant, aucun total n'est négatif à cause d'eux ;
 *   4. rien n'est perdu en silence : la puce dit le nombre et la somme de ce qui est écarté, le panneau liste chaque montant (mode « À part ») ;
 *   5. le réglage est présent et actif sur CHAQUE vue Finance : un clic redessine la page affichée et se retient (Dash_negatifs).
 */
(function () {
  'use strict';

  const NA = () => window.NegativeAmounts;
  const L = () => window.DashboardLogic;
  const DB = () => window.DashboardPage;
  const byId = id => document.getElementById(id);
  const click = el => fireMouse(el, 'click');
  const PROGS = [{ id: 1, Programme: 'FARE' }];

  // ---- Jeux de données fictifs ---------------------------------------------------------------------------------------------
  const project = (id, acr, extra) => Object.assign({ id, Acronyme: acr, Projet: acr, Programme: 1, Statut_operationnel_projet: 'en cours', Type_projet: 'Projet' }, extra);
  const line = (id, code, extra) => Object.assign({ id, N_OPE: code, installe_chez: 1, Type_ligne_OPE: 'Projet', totalCPConsomme: 0, Montant_attribue: 0, Bailleur: ['L', 1] }, extra);
  const expense = (id, code, year, cp, ae) => ({ id, Code_operation: code, Exercice: year, CP_consomme: cp, AE_consomme: ae === undefined ? cp : ae, Nature_depense: 'Fonctionnement', Date_creation: Math.floor(Date.UTC(year, 5, 1) / 1000) });
  // OPE-A : 3 000 € dépensés dont une écriture de −500 € (AE et CP) ; OPE-B : un attribué négatif (−4 000, total et année) ; export : une ligne négative de −1 000 sur OPE-A (autre ligne budgétaire).
  const RAW = () => ({
    projets: [project(1, 'ALPHA', { Ligne_OPE: ['L', 1] }), project(2, 'BETA', { Ligne_OPE: ['L', 2] })],
    lignes: [
      line(1, 'OPE-A', { Montant_attribue: 10000, Attribue_2025: 10000, totalCPConsomme: 2500, Consomme_AE: 2500, Disponible_AE: -300 }),
      line(2, 'OPE-B', { Montant_attribue: -4000, Attribue_2025: -4000 })
    ],
    depenses: [expense(1, 'OPE-A', 2025, 2000), expense(2, 'OPE-A', 2025, -500), expense(3, 'OPE-A', 2025, 1000)],
    exportRows: [
      { id: 1, N_OPE: 'OPE-A', Financeur: 'InnovationS', Ligne_budgetaire: 'CRB / SO', Montant_attribue: 10000, Attribue_2025: 10000 },
      { id: 2, N_OPE: 'OPE-A', Financeur: 'InnovationS', Ligne_budgetaire: 'CRB / AUTRE', Montant_attribue: -1000, Attribue_2025: -1000 }
    ]
  });
  const datasetOf = (raw, mode) => L().buildDataset({
    projets: raw.projets, programmes: PROGS, lignes: NA().apply('lignes', raw.lignes, mode), depenses: NA().apply('depenses', raw.depenses, mode)
  });
  const eq = (a, b, what) => assertTrue(Math.abs(a - b) <= 0.005, `${what} (${a} ≠ ${b})`);
  const add = (list, key) => list.reduce((sum, item) => sum + (item[key] || 0), 0);

  describe('Montants négatifs — lecture unique (js/core/negative-amounts.js)', function () {
    it('le défaut est « Écartés » ; trois modes ; la préférence vide = le défaut ; une valeur inconnue ne casse rien', function () {
      assertDeepEqual(NA().MODES, ['ecartes', 'a-part', 'inclus']);
      assertEqual(NA().DEFAULT_MODE, 'ecartes');
      assertEqual(NA().fromPref(''), 'ecartes'); assertEqual(NA().fromPref(undefined), 'ecartes'); assertEqual(NA().fromPref('n\'importe quoi'), 'ecartes');
      assertEqual(NA().fromPref('a-part'), 'a-part'); assertEqual(NA().fromPref('inclus'), 'inclus');
      assertEqual(NA().toPref('ecartes'), '', 'le défaut ne s\'enregistre pas'); assertEqual(NA().toPref('inclus'), 'inclus'); assertEqual(NA().toPref('zzz'), '');
      assertEqual(NA().mode(), 'ecartes', 'au démarrage de la suite, le réglage est le défaut');
    });

    it('général : le repérage voit les négatifs des trois tables, UN par ligne et par famille (le total et ses années, l\'AE et le CP d\'une écriture = une seule somme), jamais un zéro, un positif, un vide ni un « Disponible » négatif', function () {
      const raw = RAW();
      const lignes = NA().scan('lignes', raw.lignes), depenses = NA().scan('depenses', raw.depenses), exportRows = NA().scan('export', raw.exportRows);
      assertDeepEqual(lignes.map(item => [item.ope, item.family, item.label, item.year, item.amount]), [['OPE-B', 'attribue', 'Attribué', 0, -4000]]);
      assertDeepEqual(lignes[0].cells, ['Montant_attribue', 'Attribue_2025'], 'le total ET son année sont lus à 0');
      assertDeepEqual(depenses.map(item => [item.ope, item.family, item.label, item.year, item.amount]), [['OPE-A', 'consomme', 'Consommé CP · AE', 2025, -500]]);
      assertDeepEqual(exportRows.map(item => [item.ope, item.family, item.amount]), [['OPE-A', 'attribue', -1000]]);
      assertEqual(lignes.concat(depenses, exportRows).filter(item => item.cells.includes('Disponible_AE')).length, 0, 'un disponible négatif est un dépassement, pas un montant négatif');
      // Une année seule négative (correction) : un montant, à son année ; deux années : un montant, sans année ; AE seul : « Consommé AE ».
      const parts = [{ id: 1, N_OPE: 'X', Montant_attribue: 10000, Attribue_2024: -2000, Attribue_2025: 12000 }, { id: 2, N_OPE: 'Y', Montant_attribue: 10000, Attribue_2024: -1000, Attribue_2025: -500, Attribue_2026: 11500 }, { id: 3, N_OPE: 'Z', Consomme_AE: -30, totalCPConsomme: 5 }];
      assertDeepEqual(NA().scan('lignes', parts).map(item => [item.ope, item.label, item.year, item.amount, item.cells.join('+')]), [['X', 'Attribué', 2024, -2000, 'Attribue_2024'], ['Y', 'Attribué', 0, -1500, 'Attribue_2024+Attribue_2025'], ['Z', 'Consommé AE', 0, -30, 'Consomme_AE']].sort((a, b) => a[3] - b[3]));
      // Valeurs limites
      const odd = [{ id: 1, N_OPE: 'X', Montant_attribue: 0 }, { id: 2, N_OPE: 'X', Montant_attribue: null }, { id: 3, N_OPE: 'X', Montant_attribue: '' }, { id: 4, N_OPE: 'X', Montant_attribue: 'abc' }, { id: 5, N_OPE: 'X', Montant_attribue: 12 }, { id: 6, N_OPE: 'X', Montant_attribue: '-7' }];
      assertDeepEqual(NA().scan('lignes', odd).map(item => [item.id, item.amount]), [[6, -7]]);
      assertDeepEqual(NA().scan('export', [{ id: 1, N_OPE: 'X', Consomme_CP: 4 }]), [], 'rien de négatif : rien repéré');
      assertDeepEqual(NA().scan('inconnue', odd), [], 'une source inconnue ne repère rien'); assertDeepEqual(NA().scan('lignes', null), []);
    });

    it('général : « Écartés » et « À part » lisent 0 à la place de chaque négatif (la ligne et son N° OPE restent) ; « Inclus » lit le tableau tel quel ; rien d\'autre ne change', function () {
      const raw = RAW();
      ['ecartes', 'a-part'].forEach(mode => {
        const lignes = NA().apply('lignes', raw.lignes, mode), depenses = NA().apply('depenses', raw.depenses, mode), exportRows = NA().apply('export', raw.exportRows, mode);
        assertEqual(lignes.length, raw.lignes.length); assertEqual(depenses.length, raw.depenses.length); assertEqual(exportRows.length, raw.exportRows.length);
        assertDeepEqual(lignes.map(row => row.N_OPE), ['OPE-A', 'OPE-B'], 'les lignes restent');
        assertEqual(lignes[1].Montant_attribue, 0, `${mode} : l'attribué négatif vaut 0`); assertEqual(lignes[1].Attribue_2025, 0);
        assertEqual(depenses[1].CP_consomme, 0, `${mode} : la dépense de −500 vaut 0`); assertEqual(depenses[1].AE_consomme, 0);
        assertEqual(exportRows[1].Montant_attribue, 0);
        assertEqual(lignes[0], raw.lignes[0], 'une ligne sans négatif reste le même objet'); assertEqual(depenses[0], raw.depenses[0]);
        assertEqual(lignes[0].Disponible_AE, -300, 'le disponible négatif n\'est pas touché');
        assertEqual(raw.lignes[1].Montant_attribue, -4000, 'jamais d\'écriture dans la table d\'origine');
        assertEqual(NA().apply('lignes', raw.lignes, mode), lignes, 'même tableau + même mode = même résultat (les caches des pages restent valables)');
      });
      assertEqual(NA().apply('lignes', raw.lignes, 'inclus'), raw.lignes, 'Inclus : le tableau tel quel');
      const clean = [{ id: 1, N_OPE: 'A', Montant_attribue: 5 }];
      assertEqual(NA().apply('lignes', clean, 'ecartes'), clean, 'rien à écarter : le même tableau');
      assertEqual(NA().apply('lignes', undefined, 'ecartes'), undefined);
    });

    it('le bilan dit combien et combien d\'euros, table par table, du plus négatif au moins négatif', function () {
      const raw = RAW();
      const report = NA().report({ lignes: raw.lignes, depenses: raw.depenses, export: raw.exportRows });
      assertEqual(report.count, 3); eq(report.total, -4000 - 500 - 1000, 'somme : chaque montant n\'est compté qu\'une fois');
      assertDeepEqual(report.bySource.map(item => [item.source, item.count, item.total]), [['depenses', 1, -500], ['lignes', 1, -4000], ['export', 1, -1000]]);
      assertDeepEqual(report.list.map(item => item.amount), [-4000, -1000, -500], 'la liste est triée');
      assertEqual(NA().report({}).count, 0); assertDeepEqual(NA().report(null).bySource, []);
      eq(add(report.bySource, 'total'), report.total, 'le total est la somme des tables');
    });

    it('un changement de réglage prévient les pages (onChange) une seule fois, jamais pour le même mode', function () {
      const seen = [], off = NA().onChange(mode => seen.push(mode));
      try {
        assertFalse(NA().setMode('ecartes'), 'déjà ce mode'); assertFalse(NA().setMode('zzz'), 'mode inconnu');
        assertTrue(NA().setMode('inclus')); assertTrue(NA().setMode('a-part')); assertTrue(NA().setMode('ecartes'));
        assertDeepEqual(seen, ['inclus', 'a-part', 'ecartes']);
      } finally { off(); NA().setMode('ecartes'); }
    });

    it('garde-fou statique : aucun fichier du widget n\'additionne les lignes OPE, les dépenses ou l\'export sans passer par NegativeAmounts (une lecture en brut échoue et dit où)', async function () {
      const read = async file => (await (await fetch('../' + file, { cache: 'no-store' })).text()).split('\n').filter(row => !row.trim().startsWith('//') && !row.trim().startsWith('*')).join('\n');
      const dash = await read('js/pages/page-dashboard.js'), control = await read('js/pages/page-controle-gestion.js'), ope = await read('js/pages/page-ope.js'), logic = await read('js/pages/dashboard-logic.js');
      const problems = [];
      // Les entrées de calcul : `lignes:` et `depenses:` passés aux fonctions de calcul sont toujours enveloppés.
      // Seule exception : le rapprochement de l'import (comparaison ligne à ligne avec l'export, `structures: aux.structures`) et le bilan du panneau (`NA.report`), qui lisent le brut exprès.
      [['page-dashboard.js', dash], ['page-controle-gestion.js', control], ['page-ope.js', ope]].forEach(([name, code]) => {
        code.split('\n').filter(row => !/structures: aux\.structures|NA\.report\(/.test(row)).forEach(row => {
          (row.match(/\blignes:\s*[^,}\n]+/g) || []).forEach(found => { if (/table\('Lignes_OPE'\)/.test(found) && !/negatives\(/.test(found)) problems.push(`${name} : ${found.trim()}`); });
          (row.match(/\bdepenses:\s*[^,}\n]+/g) || []).forEach(found => { if (/(state\.expenses|state\.depenses)/.test(found) && !/negatives\(/.test(found)) problems.push(`${name} : ${found.trim()}`); });
        });
      });
      // L'export : chaque découpage (financeurs, décisions, dates) lit des lignes déjà passées par le réglage.
      if (!/negatives\('export', state\.exportRaw\)/.test(dash)) problems.push('page-dashboard.js : l\'export n\'est pas lu par le réglage');
      if (!/negatives\('export', state\.exportRaw\)/.test(ope)) problems.push('page-ope.js : l\'export n\'est pas lu par le réglage');
      if (/L\.financeurSplit\(L\.exportLines/.test(dash) || /financeurSplit\(DashboardLogic\.exportLinesRaw/.test(ope)) problems.push('un découpage lit l\'export brut');
      if (!/NegativeAmounts\.apply\('export'/.test(logic)) problems.push('dashboard-logic.js : exportLines / exportReading ne lisent pas le réglage');
      assertDeepEqual(problems, [], 'lectures brutes de montants : passer par NegativeAmounts.apply');
      // La présence : le script est chargé, la préférence est lue et écrite.
      const html = await (await fetch('../index.html', { cache: 'no-store' })).text();
      assertIncludes(html, 'js/core/negative-amounts.js'); assertIncludes(html, 'js/components/negative-panel.js');
      assertTrue(html.indexOf('js/core/negative-amounts.js') < html.indexOf('js/pages/page-dashboard.js'), 'le réglage est chargé avant le Dashboard');
      assertTrue(/Dash_negatifs/.test(dash) && /NA\.toPref\(NA\.mode\(\)\)/.test(dash) && /NA\.fromPref\(row\.Dash_negatifs\)/.test(dash), 'préférence lue et écrite');
    });
  });

  describe('Montants négatifs — les totaux recoupent ce qu\'on voit, sous chaque mode et chaque filtre', function () {
    const YEARS_SETS = () => [undefined, [2025], [2024, 2025], [2026], [L().NO_YEAR], [2022, 2023, 2024, 2025, 2026, L().NO_YEAR]];
    const FIN_SETS = [{}, { innovations: false, idex: true }, { innovations: true, idex: true }];
    const LIST_SETS = [{}, { search: 'alpha' }, { search: 'beta' }, { statuts: ['terminé'] }];

    it('général : pour chaque mode × années × financeur × liste, le Total est la somme des lignes (projets, programmes, graphiques) ; hors « Inclus », aucun montant n\'est négatif', function () {
      const raw = RAW();
      let checked = 0;
      NA().MODES.forEach(mode => {
        const dataset = datasetOf(raw, mode);
        YEARS_SETS().forEach(years => FIN_SETS.forEach(fin => LIST_SETS.forEach(list => {
          const state = Object.assign({ years }, fin, list), m = L().compute(dataset, state), tag = `${mode} ${JSON.stringify(state)}`;
          eq(m.kpi.att, add(m.rows, 'att'), `${tag} : Total attribué = somme des lignes`);
          eq(m.kpi.cons, add(m.rows, 'cons'), `${tag} : Total consommé = somme des lignes`);
          eq(m.kpi.att, add(m.groups, 'att'), `${tag} : Total attribué = somme des programmes`);
          eq(m.kpi.att, add(m.chartA.items, 'att'), `${tag} : graphique des années = Total attribué`);
          if (mode !== 'inclus') {
            assertTrue(m.kpi.att >= 0 && m.kpi.cons >= 0, `${tag} : un total négatif alors que les négatifs sont écartés (${m.kpi.att} / ${m.kpi.cons})`);
            m.rows.forEach(row => assertTrue(row.att >= 0 && row.cons >= 0, `${tag} : une ligne négative alors que les négatifs sont écartés`));
          }
          checked += 1;
        })));
      });
      assertTrue(checked >= 200, `${checked} combinaisons`);
    });

    it('écarter change les totaux exactement de la somme écartée : Inclus − Écartés = la somme des négatifs de la période (attribué et consommé)', function () {
      const raw = RAW();
      const state = { years: [2025] };
      const out = L().compute(datasetOf(raw, 'ecartes'), state).kpi, inn = L().compute(datasetOf(raw, 'inclus'), state).kpi, apart = L().compute(datasetOf(raw, 'a-part'), state).kpi;
      assertEqual(JSON.stringify(out), JSON.stringify(apart), '« À part » ne compte pas plus que « Écartés » : hors des totaux');
      eq(out.cons, 3000, 'consommé 2025 sans la dépense de −500'); eq(inn.cons, 2500, 'consommé 2025 avec la dépense de −500');
      eq(inn.cons - out.cons, -500, 'Inclus − Écartés (consommé) = le négatif de 2025');
      eq(out.att, 10000, 'attribué'); eq(inn.att, out.att, 'le Dashboard ne compte déjà jamais l\'attribué total négatif d\'une ligne OPE (il lit alors le budget saisi) : même total sous chaque mode');
    });

    it('le contrôle des montants : hors « Inclus », aucune OPE ni aucun total négatif ; son total est la somme de ses lignes sous chaque mode', function () {
      const G = window.ControlGestionLogic;
      assertTrue(!!G, 'ControlGestionLogic chargé');
      const raw = RAW();
      NA().MODES.forEach(mode => {
        const lignes = NA().apply('lignes', raw.lignes, mode), depenses = NA().apply('depenses', raw.depenses, mode);
        const result = G.compute({ dataset: L().buildDataset({ projets: raw.projets, programmes: PROGS, lignes, depenses }), lignes, grands: [], depenses, financeurs: null, bailleur: { innovations: true, idex: true } });
        if (!result.available) return;
        eq(result.totals.attO, add(result.units, 'attO'), `${mode} : total « déclaré UB Invest » = somme des lignes`);
        if (mode !== 'inclus') result.units.forEach(unit => assertTrue(unit.attO >= 0, `${mode} : ${unit.codes.join(',')} a un déclaré négatif`));
        else assertTrue(result.units.some(unit => unit.attO < 0), 'Inclus : le négatif est bien compté (le test sait échouer)');
      });
    });

    it('l\'export : sous « Écartés » le total d\'UB Invest, les financeurs et les décisions ne comptent pas la ligne de −1 000 ; sous « Inclus » si', function () {
      const raw = RAW();
      const total = split => { let sum = 0; split.forEach(list => list.forEach(item => { sum += item.att; })); return sum; };
      eq(total(L().financeurSplit(NA().apply('export', raw.exportRows, 'ecartes'))), 10000, 'écartés');
      eq(total(L().financeurSplit(NA().apply('export', raw.exportRows, 'a-part'))), 10000, 'à part');
      eq(total(L().financeurSplit(NA().apply('export', raw.exportRows, 'inclus'))), 9000, 'inclus');
      // `exportLines` (lecture partagée du Dashboard, de l'OPE et du panneau) suit le réglage courant.
      const rows = raw.exportRows.map(row => Object.assign({ Lot: '2026-12-01T09:00:00Z', Projet: 'Alpha', Programme: 'FARE' }, row));
      try {
        NA().setMode('ecartes'); const kept = L().exportLines(rows, []);
        eq(add(kept, 'Montant_attribue'), 10000, 'exportLines (écartés)');
        NA().setMode('inclus'); eq(add(L().exportLines(rows, []), 'Montant_attribue'), 9000, 'exportLines (inclus)');
      } finally { NA().setMode('ecartes'); }
    });
  });

  describe('Montants négatifs — la puce et le panneau (js/components/negative-panel.js)', function () {
    const P = () => window.NegativePanel;
    const report = mode => Object.assign(NA().report({ lignes: RAW().lignes, depenses: RAW().depenses, export: RAW().exportRows }), { mode });

    it('la puce dit le nombre et la somme écartés en 3 mots au plus + le montant ; grise par défaut, bleue dès que le réglage est modifié, jamais orange', function () {
      const out = P().puceParts(report('ecartes')), apart = P().puceParts(report('a-part')), inn = P().puceParts(report('inclus'));
      assertEqual(out.label, '3 négatifs écartés'); assertEqual(out.amount, '−5 500 €'); assertFalse(out.set, 'défaut = gris');
      assertEqual(apart.label, '3 négatifs à part'); assertTrue(apart.set, 'modifié = bleu');
      assertEqual(inn.label, '3 négatifs inclus'); assertTrue(inn.set);
      [out, apart, inn].forEach(part => assertTrue(part.label.split(/\s+/).filter(word => !/^\d+$/.test(word)).length <= 3, `« ${part.label} » : 3 mots au plus (le chiffre n'en est pas un)`));
      assertEqual(P().puceParts(Object.assign(report('ecartes'), { count: 1, total: -500 })).label, '1 négatif écarté', 'singulier');
      assertEqual(P().puceParts({ mode: 'ecartes', count: 0, total: 0, bySource: [], list: [] }).label, 'Négatifs : aucun');
      assertEqual(P().puceParts({ mode: 'ecartes', count: 0, total: 0, bySource: [], list: [], pending: true }).label, 'Négatifs : lecture…', 'jamais « aucun » avant d\'avoir lu');
      const html = P().puceHtml(report('ecartes'));
      assertIncludes(html, 'data-subnav-neg'); assertFalse(/is-set/.test(html), 'gris par défaut'); assertTrue(/is-set/.test(P().puceHtml(report('inclus'))));
    });

    it('« Écartés » n\'affiche aucun montant à l\'écran (bilan par table seulement) ; « À part » les liste un par un, du plus négatif au moins négatif ; « Inclus » aussi', function () {
      const host = document.createElement('div');
      try {
        host.innerHTML = P().html(report('ecartes'), {});
        assertEqual(host.querySelectorAll('.neg-list').length, 0, 'Écartés : pas de liste');
        assertEqual(host.querySelectorAll('.neg-modes [data-neg-mode]').length, 3); assertEqual(host.querySelector('[data-neg-mode="ecartes"]').getAttribute('aria-pressed'), 'true');
        assertEqual(host.querySelector('.neg-hint [data-neg-mode="a-part"]').textContent.trim(), 'Afficher à part', 'zéro impasse : « Écartés » propose le geste qui les montre, pas une phrase');
        assertDeepEqual(Array.from(host.querySelectorAll('.neg-t tbody tr')).map(tr => tr.firstElementChild.textContent), ['Dépenses BO', 'Lignes OPE', 'Export UB Invest', 'Total']);
        host.innerHTML = P().html(report('a-part'), {});
        const rows = Array.from(host.querySelectorAll('.neg-list tbody tr'));
        assertEqual(rows.length, 3, 'une ligne par montant');
        assertDeepEqual(rows.map(tr => tr.lastElementChild.textContent), ['−4 000 €', '−1 000 €', '−500 €']);
        assertDeepEqual(rows.map(tr => tr.children[3].textContent), ['Attribué', 'Attribué', 'Consommé CP · AE']);
        assertEqual(host.querySelector('[data-neg-mode="a-part"]').getAttribute('aria-pressed'), 'true');
        host.innerHTML = P().html(report('inclus'), {});
        assertEqual(host.querySelectorAll('.neg-list tbody tr').length, 3, 'Inclus : la liste aide à voir ce qui est compté');
        host.innerHTML = P().html({ mode: 'a-part', count: 0, total: 0, bySource: [], list: [] }, {});
        assertIncludes(host.textContent, 'Aucun montant négatif', 'état vide dit');
      } finally { host.remove(); }
    });

    it('la liste montre 8 lignes puis « Voir les N autres » ; le N° OPE est un bouton seulement quand la ligne OPE existe', function () {
      const many = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, N_OPE: `OPE-${i}`, Montant_attribue: -(i + 1) * 10 }));
      const big = Object.assign(NA().report({ lignes: many }), { mode: 'a-part' });
      const host = document.createElement('div');
      try {
        host.innerHTML = P().html(big, { more: false, knownOpe: code => code === 'OPE-11' });
        assertEqual(host.querySelectorAll('.neg-list tbody tr').length, 8);
        assertEqual(host.querySelector('[data-neg-more]').textContent.trim(), 'Voir les 4 autres');
        host.innerHTML = P().html(big, { more: true, knownOpe: code => code === 'OPE-11' });
        assertEqual(host.querySelectorAll('.neg-list tbody tr').length, 12); assertEqual(host.querySelector('[data-neg-more]').textContent.trim(), 'Voir moins');
        assertEqual(host.querySelectorAll('[data-neg-ope]').length, 1, 'un seul N° OPE connu = un seul bouton'); assertEqual(host.querySelector('[data-neg-ope]').getAttribute('data-neg-ope'), 'OPE-11');
      } finally { host.remove(); }
    });
  });

  // ---- Le réglage sur chaque vue Finance (pages réelles, document fictif) -------------------------------------------------
  const columnar = rows => {
    const columns = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(key => key !== 'id')));
    const out = { id: rows.map(row => row.id) };
    columns.forEach(col => { out[col] = rows.map(row => (row[col] === undefined ? null : row[col])); });
    return out;
  };
  const UTC = (y, m, d) => Math.floor(Date.UTC(y, m - 1, d) / 1000);
  const TABLES = () => {
    const raw = RAW();
    return {
      Projets: raw.projets.map(p => Object.assign({}, p, { Date_debut_Projet: UTC(2024, 1, 1), Date_de_fin_Projet: UTC(2027, 12, 31) })),
      Programmes: PROGS,
      Grands_Programmes: [{ id: 1, Nom: 'InnovationS' }, { id: 2, Nom: 'IdEx' }],
      Structures: [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire un' }],
      Lignes_OPE: raw.lignes,
      Depenses_OPE: raw.depenses.map(row => Object.assign({}, row, { Libelle_objet: 'Achat', Fournisseur: 'Fournisseur fictif', Etat: 'Payé' })),
      Import_Financements: raw.exportRows.map(row => Object.assign({ Lot: '2026-11-30T09:00:00Z', Programme: 'FARE', Projet: 'Alpha', Ligne_budgetaire: 'CRB / SO', Date_debut: UTC(2024, 1, 1), Date_fin: UTC(2027, 12, 31) }, row))
    };
  };
  async function loadTables() {
    Object.entries(TABLES()).forEach(([name, rows]) => window.__mockSetTable(name, columnar(rows)));
    window.__mockSetTable('_grist_Tables', { id: [1], tableId: ['Projets'] });
    window.__mockSetTable('_grist_Tables_column', { id: [], parentId: [], colId: [], type: [], widgetOptions: [], description: [] });
    const loaded = await window.CoreGrist.loadAllTables();
    Object.entries(loaded).forEach(([name, data]) => window.CoreState.setTable(name, data));
    NA().setMode('ecartes');
    DB().resetState(); DB().resetPrefsRow();
    try { localStorage.setItem('suiviProjetInnovationS:prefsRowId', '1'); localStorage.removeItem('suiviProjetInnovationS:importBrouillon'); } catch (err) { /* stockage bloqué */ }
  }
  const hideAll = () => document.querySelectorAll('.view').forEach(view => view.classList.add('hidden'));
  const VIEWS = [
    { name: 'Dashboard', view: 'view-dashboard', open: async () => { byId('view-dashboard').classList.remove('hidden'); await DB().loadExpenses(true); DB().state.years = [2025]; DB().render(); } },
    { name: 'Import UB Invest', view: 'view-import-historique', open: async () => { window.ImportHistoriquePage.resetState(); await window.ImportHistoriquePage.open(); } },
    { name: 'Contrôle de gestion · Montants', view: 'view-controle-gestion', open: async () => { window.ControlGestionPage.resetState(); await window.ControlGestionPage.open(); await waitFor(() => window.ControlGestionPage.state.model, 'modèle du contrôle'); } },
    { name: 'OPE', view: 'view-ope', open: async () => { window.OpePage.resetState(); await window.OpePage.open(); await waitFor(() => window.OpePage.state().status === 'ready', 'page OPE prête'); } },
    { name: 'Plan d\'engagement', view: 'view-plan-engagement', open: async () => { window.PlanEngagementPage.resetState(); await window.PlanEngagementPage.open(); } },
    { name: 'RH', view: 'view-rh', open: async () => { window.RhPage.resetState(); await window.RhPage.open(); } }
  ];
  async function openView(entry) {
    hideAll();
    await entry.open();
    byId(entry.view).classList.remove('hidden');
    window.SubNav.sync();
    await wait(30);
  }
  function cleanUp() {
    try { window.NegativePanel.close(); } catch (err) { /* panneau absent */ }
    hideAll();
    NA().setMode('ecartes');
    DB().setBailleurs('inn');
    ['ImportHistoriquePage', 'ControlGestionPage', 'OpePage', 'PlanEngagementPage', 'RhPage'].forEach(name => { try { window[name].resetState(); } catch (err) { /* page sans état */ } });
    DB().resetState(); DB().resetPrefsRow();
    window.SubNav.sync();
  }
  // Les puces que l'utilisateur VOIT : celle de la bande (si elle est affichée) et celle de la légende du contrôle de gestion.
  const visibleChips = entry => {
    const out = [], band = byId('subnav');
    if (band && !band.hidden) out.push(...band.querySelectorAll('[data-subnav-neg]'));
    const view = byId(entry.view);
    if (view) out.push(...view.querySelectorAll('[data-subnav-neg]'));
    return out;
  };
  const chipText = chip => chip.textContent.replace(/\s+/g, ' ').trim();

  describe('Montants négatifs — le réglage est sur chaque vue Finance et il agit', function () {
    it('chaque vue Finance montre UNE puce « 3 négatifs écartés », grise par défaut (sous-header, ou légende du contrôle qui cache le sous-header)', async function () {
      window.SubNav.wire();
      await loadTables();
      try {
        await openView(VIEWS[0]); // le Dashboard lit les dépenses : la puce a de quoi compter
        for (const entry of VIEWS) {
          await openView(entry);
          const chips = visibleChips(entry);
          assertEqual(chips.length, 1, `${entry.name} : exactement une puce visible (trouvé ${chips.length})`);
          assertEqual(chipText(chips[0]), '3 négatifs écartés −5 500 €', `${entry.name} : texte de la puce`);
          assertFalse(chips[0].classList.contains('is-set'), `${entry.name} : grise par défaut`);
          assertEqual(chips[0].getAttribute('aria-haspopup'), 'dialog');
        }
      } finally { cleanUp(); }
    });

    it('un clic sur la puce ouvre le panneau ; Échap et un clic ailleurs le ferment ; le panneau liste les trois modes', async function () {
      window.SubNav.wire();
      await loadTables();
      try {
        await openView(VIEWS[0]);
        const chip = visibleChips(VIEWS[0])[0];
        click(chip);
        const panel = byId('neg-panel');
        assertTrue(!!panel && !panel.hidden, 'panneau ouvert'); assertEqual(panel.getAttribute('role'), 'dialog');
        assertEqual(visibleChips(VIEWS[0])[0].getAttribute('aria-expanded'), 'true', 'aria-expanded suit');
        assertDeepEqual(Array.from(panel.querySelectorAll('.neg-modes [data-neg-mode]')).map(button => button.textContent.trim()), ['Écartés', 'À part', 'Inclus']);
        assertEqual(panel.querySelector('.neg-list'), null, 'Écartés : pas de liste');
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        assertTrue(panel.hidden, 'Échap ferme');
        click(visibleChips(VIEWS[0])[0]); assertFalse(byId('neg-panel').hidden, 'rouvert');
        click(byId('view-dashboard')); assertTrue(byId('neg-panel').hidden, 'un clic ailleurs ferme');
        click(visibleChips(VIEWS[0])[0]); click(byId('neg-panel').querySelector('[data-neg-close]')); assertTrue(byId('neg-panel').hidden, 'la croix ferme');
        click(visibleChips(VIEWS[0])[0]); assertFalse(byId('neg-panel').hidden, 'rouvert');
        await openView(VIEWS[3]); assertTrue(byId('neg-panel').hidden, 'changer de page ferme le panneau (il ne suit pas dans une autre page)');
      } finally { cleanUp(); }
    });

    it('général : sur chaque vue, choisir « À part » puis « Inclus » redessine la page affichée avec les lignes lues par le réglage (Dashboard, contrôle, OPE) et se retient (Dash_negatifs)', async function () {
      window.SubNav.wire();
      await loadTables();
      const writes = () => window.__TEST_CALLS__.filter(call => call.type === 'UpdateRecord' && call.table === 'Preferences_Widget');
      const dashboardCons = () => DB().getModel().kpi.cons;
      const controlAtt = () => window.ControlGestionPage.state.model.totals.attO;
      const opeAtt = () => window.OpePage.state().model.rows.reduce((sum, row) => sum + row.att, 0);
      const choose = mode => { click(visibleChips(current)[0]); click(byId('neg-panel').querySelector(`[data-neg-mode="${mode}"]`)); };
      let current = VIEWS[0];
      try {
        await openView(VIEWS[0]);
        await window.loadKanbanUserPreferences(); await window.loadDashboardUserPreferences();
        window.__TEST_CALLS__.length = 0;
        const probes = [
          { entry: VIEWS[0], read: dashboardCons, ecartes: 3000, inclus: 2500 },
          { entry: VIEWS[2], read: controlAtt, ecartes: 10000, inclus: 6000 },
          { entry: VIEWS[3], read: opeAtt, ecartes: 10000, inclus: 6000 }
        ];
        for (const probe of probes) {
          current = probe.entry;
          await openView(probe.entry);
          eq(probe.read(), probe.ecartes, `${probe.entry.name} : total avec les négatifs écartés`);
          choose('a-part'); await wait(20);
          assertEqual(NA().mode(), 'a-part'); eq(probe.read(), probe.ecartes, `${probe.entry.name} : « À part » ne compte pas dans le total`);
          assertTrue(/à part/.test(chipText(visibleChips(probe.entry)[0])), `${probe.entry.name} : la puce dit « à part »`);
          assertTrue(visibleChips(probe.entry)[0].classList.contains('is-set'), 'bleue');
          assertEqual(byId('neg-panel').querySelectorAll('.neg-list tbody tr').length, 3, `${probe.entry.name} : le panneau liste les trois montants`);
          choose('inclus'); await wait(20);
          eq(probe.read(), probe.inclus, `${probe.entry.name} : « Inclus » compte le montant négatif`);
          choose('ecartes'); await wait(20);
          eq(probe.read(), probe.ecartes, `${probe.entry.name} : retour à « Écartés »`);
          window.NegativePanel.close(); NA().setMode('ecartes');
        }
        // Retenu par utilisateur : « Inclus » s'écrit, le défaut ne s'écrit pas.
        current = VIEWS[0]; await openView(VIEWS[0]);
        choose('inclus'); await DB().savePreferences();
        assertEqual(writes().slice(-1)[0].fields.Dash_negatifs, 'inclus', 'Dash_negatifs = inclus');
        choose('a-part'); await DB().savePreferences();
        assertEqual(writes().slice(-1)[0].fields.Dash_negatifs, 'a-part');
        choose('ecartes'); await DB().savePreferences();
        assertEqual(writes().slice(-1)[0].fields.Dash_negatifs, '', 'le défaut ne s\'enregistre pas');
      } finally { cleanUp(); }
    });

    it('la préférence enregistrée est réappliquée au chargement (Dash_negatifs = inclus) et l\'export du Dashboard est relu avec', async function () {
      await loadTables();
      const rows = TABLES();
      rows.Preferences_Widget = [{ id: 1, Dash_negatifs: 'inclus' }];
      Object.entries(rows).forEach(([name, list]) => window.__mockSetTable(name, columnar(list)));
      const loaded = await window.CoreGrist.loadAllTables();
      Object.entries(loaded).forEach(([name, data]) => window.CoreState.setTable(name, data));
      try {
        NA().setMode('ecartes');
        await DB().loadExpenses(true);
        const total = () => { let sum = 0; DB().state.financeurs.forEach(list => list.forEach(item => { sum += item.att; })); return sum; };
        eq(total(), 10000, 'écartés : la ligne d\'export de −1 000 n\'est pas comptée');
        await window.loadDashboardUserPreferences();
        assertEqual(NA().mode(), 'inclus', 'la préférence est réappliquée');
        eq(total(), 9000, 'inclus : l\'export du Dashboard a été relu avec le nouveau réglage');
      } finally { cleanUp(); }
    });
  });
})();
