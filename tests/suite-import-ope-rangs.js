/**
 * Non-regression suite : l'import UB Invest range chaque N° OPE dans le BON rang du projet (08/12/2026).
 *
 * Antoine (08/12, 09:02) : « l'import des OPE UB Invest semble avoir fait n'importe quoi, genre créer des OPE 2 sur des projets au lieu de prendre leur
 * OPE 1, du coup ça me met le bazar partout ». Règles (générales, vérifiées sur tous les états de départ d'un projet) :
 *  - une OPE (même N° OPE) n'est JAMAIS rangée deux fois sur un projet, même quand Lignes_OPE a deux lignes de ce N° OPE (c'est celle que le projet
 *    range déjà qui compte) ;
 *  - un rang vide se remplit AVANT un rang plus haut : l'OPE 1 vide est remplie en premier ;
 *  - une OPE qui ne sera pas écrite (« N° OPE déjà utilisé » non réglé) ne prend aucun rang avant celles qui sont écrites ;
 *  - une ligne OPE du projet SANS N° OPE (OPE 1 créée à la main) reçoit le N° OPE de l'export au lieu de voir naître une nouvelle ligne en OPE 2 ;
 *  - le réglage d'un projet déjà abîmé (même OPE deux fois, trou) : détecté, listé, remis en ordre en UN lot annulable (module ImportRangs).
 */
(function () {
  'use strict';

  const L = () => window.ImportHistoriqueLogic;
  const R = () => window.ImportRangs;
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;

  const columnar = (rows, columns) => {
    const out = { id: rows.map(row => row.id) };
    columns.forEach(col => { out[col] = rows.map(row => (row[col] === undefined ? null : row[col])); });
    return out;
  };
  const toTable = rows => columnar(rows, Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(key => key !== 'id'))));

  const line = (ope, start, project = 'Projet Multi') => ({
    Programme: 'FARE', Projet: project, Financeur: 'InnovationS', Financeurs_du_projet: 'InnovationS', N_OPE: ope, Ligne_budgetaire: 'CRB / SO',
    Date_debut: UTC(start, 1, 1), Date_fin: UTC(2027, 12, 31), Structure: 'LAB1'
  });
  const withIds = rows => rows.map((row, i) => Object.assign({ id: i + 1 }, row));
  const link = projectId => () => ({ mode: 'project', projectId, confirmed: true }); // la ligne de l'export est reliée au projet de Grist
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }];
  const STRUCTURES = [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire fictif' }];
  const NOW = Date.UTC(2026, 10, 24);
  const norm = value => String(value == null ? '' : value).toUpperCase().replace(/\s+/g, '');

  function build({ journal, projets = [], lignes = [], decide = link(10), structures = STRUCTURES, edits = new Map() }) {
    const lines = L().latestVersions(withIds(journal)).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
    const ctx = L().buildContext({ projets, lignes, programmes: PROGRAMMES, structures });
    const matches = new Map(grouped.entries.map(entry => [entry.key, L().matchEntry(entry, ctx)]));
    const decisions = new Map();
    if (decide) grouped.entries.forEach(entry => { const d = decide(entry); if (d) decisions.set(entry.key, d); });
    return { ctx, entries: grouped.entries, matches, table: L().buildTable({ entries: grouped.entries, matches, decisions, edits, ctx, now: NOW }) };
  }

  // L'état de Grist APRÈS le plan : les lignes OPE créées reçoivent un id, les modifications de Lignes_OPE et de Projets sont appliquées.
  function applyPlan(projets, lignes, plan) {
    const ids = new Map(); let next = 1000;
    const ls = lignes.map(item => Object.assign({}, item)), ps = projets.map(item => Object.assign({}, item));
    const resolve = value => (Array.isArray(value) ? value.map(item => (item && item.tmp ? ids.get(item.tmp) : item)) : value);
    plan.phase0.concat(plan.phase1, plan.phase2).forEach(op => {
      const fields = {}; Object.keys(op.fields).forEach(col => { fields[col] = resolve(op.fields[col]); });
      if (op.table === 'Lignes_OPE') {
        if (op.kind === 'add') { next++; ids.set(op.tmp, next); ls.push(Object.assign({ id: next }, fields)); }
        else Object.assign(ls.find(item => item.id === op.id), fields);
      } else if (op.table === 'Projets') {
        if (op.kind === 'add') { next++; ids.set(op.tmp, next); ps.push(Object.assign({ id: next }, fields)); }
        else Object.assign(ps.find(item => item.id === op.id), fields);
      }
    });
    return { projets: ps, lignes: ls };
  }
  // Pour chaque rang (1 à 4), les clés OPE rangées par le projet.
  const rankKeys = (project, lignes) => [1, 2, 3, 4].map(rank => {
    const column = rank > 1 ? 'Ligne_OPE_' + rank : 'Ligne_OPE';
    return L().refListIds(project[column]).map(id => { const ligne = lignes.find(item => item.id === id); return ligne ? (norm(ligne.N_OPE) || '#' + id) : '?' + id; });
  });
  const flat = ranks => ranks.reduce((all, list) => all.concat(list), []);
  const dupKeys = ranks => { const seen = new Set(), dups = new Set(); flat(ranks).forEach(key => { if (seen.has(key) && !key.startsWith('#')) dups.add(key); seen.add(key); }); return Array.from(dups); };
  const holes = ranks => { let last = 0; ranks.forEach((list, i) => { if (list.length) last = i + 1; }); return ranks.slice(0, last).filter(list => !list.length).length; };
  const baseProject = extra => Object.assign({ id: 10, Acronyme: 'MULTI', Projet: 'Projet Multi', Programme: 1, Date_debut_Projet: UTC(2022, 1, 1), Date_de_fin_Projet: UTC(2027, 12, 31), Statut_operationnel_projet: 'en cours' }, extra);
  const ligneOf = (id, ope, extra) => Object.assign({ id, N_OPE: ope, installe_chez: 1 }, extra || {});

  // ===========================================================================================================
  describe('Import UB Invest : une OPE n\'est jamais rangée deux fois sur un projet (08/12/2026)', function () {
    it('deux lignes OPE portent le même N° OPE et le projet range la SECONDE : rien n\'est rangé en OPE 2', function () {
      const lignes = [ligneOf(1, 'OPE-A'), ligneOf(2, 'OPE-A')];
      const projets = [baseProject({ Ligne_OPE: ['L', 2] })];
      const { table } = build({ journal: [line('OPE-A', 2023)], projets, lignes });
      const l = table.rows[0].lines[0];
      assertEqual(l.existingId, 2, 'la ligne que le projet range déjà est celle qui compte');
      assertEqual(l.rank, 1); assertFalse(l.needsLink, 'rien à rattacher : le projet porte déjà cette OPE');
      const op = table.plan.phase2.find(item => item.table === 'Projets');
      assertFalse(!!op && Object.keys(op.fields).some(col => /^Ligne_OPE/.test(col)), 'aucun rang écrit');
    });

    it('le projet range la PREMIÈRE ligne du doublon dans l\'OPE 2 : elle garde son rang (pas de troisième ligne)', function () {
      const lignes = [ligneOf(1, 'OPE-A'), ligneOf(2, 'OPE-A'), ligneOf(3, 'OPE-Z')];
      const projets = [baseProject({ Ligne_OPE: ['L', 3], Ligne_OPE_2: ['L', 2] })];
      const { table } = build({ journal: [line('OPE-A', 2023), line('OPE-Z', 2022)], projets, lignes });
      assertDeepEqual(table.rows[0].lines.map(item => [item.ope, item.existingId, item.rank]).sort(), [['OPE-A', 2, 2], ['OPE-Z', 3, 1]]);
    });

    it('un projet déjà abîmé (même OPE en OPE 1 et en OPE 2) : l\'import n\'en range pas une troisième fois', function () {
      const lignes = [ligneOf(1, 'OPE-A'), ligneOf(2, 'OPE-A')];
      const projets = [baseProject({ Ligne_OPE: ['L', 1], Ligne_OPE_2: ['L', 2] })];
      const { table } = build({ journal: [line('OPE-A', 2023)], projets, lignes });
      const after = applyPlan(projets, lignes, table.plan);
      assertDeepEqual(rankKeys(after.projets[0], after.lignes), rankKeys(projets[0], lignes), 'rien ne bouge : la remise en ordre est à part');
    });

    it('un trou (OPE 1 vide, OPE 2 remplie) : une nouvelle OPE prend l\'OPE 1', function () {
      const lignes = [ligneOf(1, 'OPE-A')];
      const projets = [baseProject({ Ligne_OPE: ['L'], Ligne_OPE_2: ['L', 1] })];
      const { table } = build({ journal: [line('OPE-A', 2023), line('OPE-B', 2024)], projets, lignes });
      const b = table.rows[0].lines.find(item => item.ope === 'OPE-B');
      assertEqual(b.rank, 1, 'OPE-B comble l\'OPE 1 vide, elle ne prend pas l\'OPE 3');
    });

    it('une OPE bloquée (« N° OPE déjà utilisé » non réglé) ne prend pas l\'OPE 1 devant celle qui est écrite', function () {
      const lignes = [ligneOf(5, 'OPE-X')];
      const projets = [baseProject({ Ligne_OPE: ['L'] }), { id: 11, Acronyme: 'AUTRE', Projet: 'Autre projet', Programme: 1, Ligne_OPE: ['L', 5] }];
      const { table } = build({ journal: [line('OPE-X', 2022), line('OPE-Y', 2024)], projets, lignes });
      const row = table.rows.find(item => item.target && item.target.id === 10);
      assertTrue(row, 'la ligne de l\'export est reliée au projet 10');
      const x = row.lines.find(item => item.ope === 'OPE-X'), y = row.lines.find(item => item.ope === 'OPE-Y');
      assertTrue(x.conflict && !x.conflict.resolved, 'OPE-X est bloquée : elle appartient à un autre projet');
      assertEqual(y.rank, 1, 'OPE-Y, la seule qui sera écrite, prend l\'OPE 1 (plus ancienne OPE bloquée mise à part)');
      assertTrue(x.rank > y.rank, 'la bloquée vient après');
    });

    it('une ligne OPE sans N° OPE dans l\'OPE 1 reçoit le N° de l\'export : aucune nouvelle ligne en OPE 2', function () {
      const lignes = [ligneOf(1, '')];
      const projets = [baseProject({ Ligne_OPE: ['L', 1] })];
      const { table } = build({ journal: [line('OPE-B', 2024)], projets, lignes });
      const l = table.rows[0].lines[0];
      assertEqual(l.existingId, 1, 'la ligne sans N° OPE est reprise');
      assertEqual(l.rank, 1);
      assertEqual(table.plan.phase1.filter(op => op.table === 'Lignes_OPE' && op.kind === 'add').length, 0, 'aucune ligne OPE créée');
      const op = table.plan.phase1.find(item => item.table === 'Lignes_OPE' && item.kind === 'update' && item.id === 1);
      assertEqual(op.fields.N_OPE, 'OPE-B'); assertEqual(op.before.N_OPE, '', 'valeur d\'avant gardée : le lot est annulable');
      const after = applyPlan(projets, lignes, table.plan);
      assertDeepEqual(rankKeys(after.projets[0], after.lignes), [['OPE-B'], [], [], []]);
    });

    it('la ligne sans N° OPE n\'est reprise que par UNE OPE (la plus ancienne) ; l\'autre prend l\'OPE 2', function () {
      const lignes = [ligneOf(1, '')];
      const projets = [baseProject({ Ligne_OPE: ['L', 1] })];
      const { table } = build({ journal: [line('OPE-B', 2024), line('OPE-C', 2023)], projets, lignes });
      const after = applyPlan(projets, lignes, table.plan);
      assertDeepEqual(rankKeys(after.projets[0], after.lignes), [['OPE-C'], ['OPE-B'], [], []]);
    });

    it('cas réel « Programmation 2027 » (OPE 1 sans N° OPE, OPE 2 à 4 déjà prises) : la nouvelle OPE reprend l\'OPE 1 au lieu de s\'empiler au rang 4', function () {
      const lignes = [ligneOf(1, ''), ligneOf(2, 'OPE-2024-0425'), ligneOf(3, 'OPE-2025-0024'), ligneOf(4, 'OPE-2024-0747')];
      const projets = [baseProject({ Ligne_OPE: ['L', 1], Ligne_OPE_2: ['L', 2], Ligne_OPE_3: ['L', 3], Ligne_OPE_4: ['L', 4] })];
      const { table } = build({ journal: [line('OPE-2027-NEW', 2027)], projets, lignes });
      const l = table.rows[0].lines[0];
      assertEqual(l.rank, 1); assertEqual(l.existingId, 1);
      assertFalse(table.plan.phase2.some(op => op.table === 'Projets' && Object.keys(op.fields).some(col => /^Ligne_OPE/.test(col))), 'les quatre rangs du projet ne sont pas touchés');
    });

    it('une ligne sans N° OPE que ARRIVE un autre projet n\'est pas reprise (elle n\'est pas à ce seul projet)', function () {
      const lignes = [ligneOf(1, '')];
      const projets = [baseProject({ Ligne_OPE: ['L', 1] }), { id: 11, Acronyme: 'AUTRE', Projet: 'Autre', Programme: 1, Ligne_OPE: ['L', 1] }];
      const { table } = build({ journal: [line('OPE-B', 2024)], projets, lignes });
      assertEqual(table.rows[0].lines[0].isNew, true, 'ligne partagée : l\'OPE est créée à côté');
    });
  });

  // ===========================================================================================================
  describe('Import UB Invest : tous les états de départ d\'un projet (balayage)', function () {
    // États de Grist avant l'import : id 1 = OPE-A, id 2 = second exemplaire d'OPE-A (doublon), id 3 = OPE-Y (absente de l'export), id 4 = ligne sans N° OPE.
    const LIGNES = [ligneOf(1, 'OPE-A'), ligneOf(2, 'OPE-A'), ligneOf(3, 'OPE-Y'), ligneOf(4, '')];
    const STARTS = {
      vide: {},
      'A en OPE 1': { Ligne_OPE: ['L', 1] },
      'A en OPE 2 (OPE 1 vide)': { Ligne_OPE: ['L'], Ligne_OPE_2: ['L', 1] },
      'Y en OPE 1': { Ligne_OPE: ['L', 3] },
      'ligne sans N° en OPE 1': { Ligne_OPE: ['L', 4] },
      'doublon de A rangé (seconde ligne)': { Ligne_OPE: ['L', 2] },
      'A deux fois (OPE 1 et OPE 2)': { Ligne_OPE: ['L', 1], Ligne_OPE_2: ['L', 2] },
      'Y en OPE 1, A en OPE 3': { Ligne_OPE: ['L', 3], Ligne_OPE_3: ['L', 1] }
    };
    const EXPORTS = { 'A': ['A'], 'A + B': ['A', 'B'], 'B': ['B'], 'B + C': ['B', 'C'], 'A + B + C': ['A', 'B', 'C'] };
    const dates = { A: 2023, B: 2024, C: 2022 };

    Object.keys(STARTS).forEach(start => Object.keys(EXPORTS).forEach(exp => {
      it(`départ « ${start} », export ${exp} : jamais deux fois la même OPE, jamais plus de trous qu'avant, un trou comblé d'abord`, function () {
        const projets = [baseProject(STARTS[start])];
        const { table } = build({ journal: EXPORTS[exp].map(k => line('OPE-' + k, dates[k])), projets, lignes: LIGNES });
        assertEqual(table.rows.length, 1);
        assertTrue(table.rows[0].state !== 'tbd', 'projet relié sans question : ' + table.rows[0].state);
        const before = rankKeys(projets[0], LIGNES), after = applyPlan(projets, LIGNES, table.plan);
        const ranks = rankKeys(after.projets.find(item => item.id === 10), after.lignes);
        const dupBefore = dupKeys(before), dupAfter = dupKeys(ranks);
        assertDeepEqual(dupAfter.sort(), dupBefore.sort(), `aucune OPE de plus rangée deux fois (avant : ${JSON.stringify(before)}, après : ${JSON.stringify(ranks)})`);
        assertTrue(holes(ranks) <= holes(before), `aucun trou de plus (avant : ${JSON.stringify(before)}, après : ${JSON.stringify(ranks)})`);
        // Chaque N° OPE de l'export est rangé dans le projet.
        EXPORTS[exp].forEach(k => assertTrue(flat(ranks).includes('OPE-' + k), `OPE-${k} est rangée (${JSON.stringify(ranks)})`));
        // Les lignes que le projet rangeait déjà ne bougent pas de rang (jamais déplacées).
        before.forEach((keys, i) => keys.forEach(key => { if (!key.startsWith('#')) assertTrue(ranks[i].includes(key), `${key} reste en OPE ${i + 1}`); }));
        // Un trou de départ est comblé par la première OPE rangée en plus.
        const added = flat(ranks).length - flat(before).length;
        if (holes(before) > 0 && added > 0) assertTrue(holes(ranks) < holes(before), 'une OPE nouvelle comble le trou');
      });
    }));
  });

  // ===========================================================================================================
  describe('Import UB Invest : remettre en ordre les projets déjà abîmés (ImportRangs)', function () {
    const mk = (projets, lignes) => L().buildContext({ projets, lignes, programmes: PROGRAMMES, structures: STRUCTURES });
    const LIGNES = [ligneOf(1, 'OPE-A'), ligneOf(2, 'OPE-A'), ligneOf(3, 'OPE-B'), ligneOf(4, 'OPE-C')];

    it('un projet sain n\'est pas listé', function () {
      const ctx = mk([baseProject({ Ligne_OPE: ['L', 1], Ligne_OPE_2: ['L', 3] })], LIGNES);
      assertEqual(R().analyse(ctx).projects.length, 0);
    });

    it('la même OPE en OPE 1 et en OPE 2 : listée, le doublon de l\'OPE 2 est retiré du projet', function () {
      const projets = [baseProject({ Ligne_OPE: ['L', 1], Ligne_OPE_2: ['L', 2] })];
      const found = R().analyse(mk(projets, LIGNES));
      assertEqual(found.projects.length, 1);
      assertDeepEqual(found.projects[0].kinds, ['dup']);
      const plan = R().plan(mk(projets, LIGNES), [10]);
      assertEqual(plan.phase2.length, 1);
      const op = plan.phase2[0];
      assertEqual(op.table, 'Projets'); assertEqual(op.kind, 'update'); assertEqual(op.id, 10);
      assertDeepEqual(op.fields.Ligne_OPE_2, ['L']); assertDeepEqual(op.before.Ligne_OPE_2, ['L', 2], 'avant gardé pour annuler');
      assertFalse('Ligne_OPE' in op.fields, 'l\'OPE 1 n\'est pas touchée');
    });

    it('OPE 1 vide, OPE 2 remplie : l\'OPE 2 revient en OPE 1 avec TOUT ce qu\'elle porte (commentaire, bailleur, montants)', function () {
      const projets = [baseProject({ Ligne_OPE: ['L'], Ligne_OPE_2: ['L', 3], Commentaire_ligne_OPE_2: 'à suivre', Bailleur_2: 'Idex', c2026_M10_Fonctionnement_2: 1500, Action_Ligne_OPE_a_faire_2: 'Prolongation de ligne',
        Commentaire_ligne_OPE: '', Bailleur: '', c2026_M10_Fonctionnement: 0, Action_Ligne_OPE_a_faire: '' })];
      const ctx = mk(projets, LIGNES);
      const found = R().analyse(ctx);
      assertDeepEqual(found.projects[0].kinds, ['hole']);
      const op = R().plan(ctx, [10]).phase2[0];
      assertDeepEqual(op.fields.Ligne_OPE, ['L', 3]); assertDeepEqual(op.fields.Ligne_OPE_2, ['L']);
      assertEqual(op.fields.Commentaire_ligne_OPE, 'à suivre'); assertEqual(op.fields.Commentaire_ligne_OPE_2, '');
      assertEqual(op.fields.Bailleur, 'Idex'); assertEqual(op.fields.c2026_M10_Fonctionnement, 1500); assertEqual(op.fields.Action_Ligne_OPE_a_faire, 'Prolongation de ligne');
      assertEqual(op.before.Commentaire_ligne_OPE_2, 'à suivre', 'chaque valeur d\'avant est gardée');
      assertEqual(op.before.c2026_M10_Fonctionnement_2, 1500);
    });

    it('OPE 1 vide, OPE 2 et OPE 3 remplies : elles descendent d\'un rang chacune, dans l\'ordre', function () {
      const projets = [baseProject({ Ligne_OPE: ['L'], Ligne_OPE_2: ['L', 1], Ligne_OPE_3: ['L', 3] })];
      const ctx = mk(projets, LIGNES);
      const op = R().plan(ctx, [10]).phase2[0];
      assertDeepEqual(op.fields.Ligne_OPE, ['L', 1]); assertDeepEqual(op.fields.Ligne_OPE_2, ['L', 3]); assertDeepEqual(op.fields.Ligne_OPE_3, ['L']);
    });

    it('le résultat de la remise en ordre est un projet sain (plus rien à lister), et refaire ne change rien', function () {
      const projets = [baseProject({ Ligne_OPE: ['L'], Ligne_OPE_2: ['L', 1], Ligne_OPE_3: ['L', 2], Ligne_OPE_4: ['L', 3] })];
      const ctx = mk(projets, LIGNES);
      const plan = R().plan(ctx, [10]);
      const fixed = Object.assign({}, projets[0], plan.phase2[0].fields);
      const again = mk([fixed], LIGNES);
      assertEqual(R().analyse(again).projects.length, 0, 'plus rien à ranger');
      assertEqual(R().plan(again, [10]).actionCount, 0);
    });

    it('doublon ET trou ensemble : une seule modification du projet', function () {
      const projets = [baseProject({ Ligne_OPE: ['L', 1], Ligne_OPE_2: ['L', 2], Ligne_OPE_3: ['L', 3] })];
      const ctx = mk(projets, LIGNES);
      const found = R().analyse(ctx).projects[0];
      assertDeepEqual(found.kinds, ['dup', 'hole']);
      const plan = R().plan(ctx, [10]);
      assertEqual(plan.phase2.length, 1);
      assertFalse('Ligne_OPE' in plan.phase2[0].fields, 'l\'OPE 1 (OPE-A) ne bouge pas');
      assertDeepEqual(plan.phase2[0].fields.Ligne_OPE_2, ['L', 3], 'OPE-B descend dans l\'OPE 2 libérée par le doublon'); assertDeepEqual(plan.phase2[0].fields.Ligne_OPE_3, ['L']);
    });

    it('un rang vide qui porte un commentaire n\'est pas écrasé ; seul le doublon est retiré', function () {
      const projets = [baseProject({ Ligne_OPE: ['L', 1], Ligne_OPE_2: ['L', 2], Commentaire_ligne_OPE_2: 'note de la personne' })];
      const op = R().plan(mk(projets, LIGNES), [10]).phase2[0];
      assertDeepEqual(op.fields.Ligne_OPE_2, ['L']);
      assertFalse('Commentaire_ligne_OPE_2' in op.fields, 'le commentaire reste où il est');
    });

    // Antoine, 10/12/2026 (« 24h de l'innovation mars 2027 » : budget en OPE 1, ligne OPE-2026-0673 en OPE 2 ; « un projet qui a une OPE 2 sans OPE 1, c'est un bug qui aurait dû être identifié ») :
    // un rang SANS LIGNE qui porte le budget saisi n'était pas « vide », donc jamais repéré comme un trou.
    it('OPE 1 sans ligne mais avec son budget, ligne en OPE 2 : repéré comme trou ; la ligne monte en OPE 1, le budget y reste, ce que l\'OPE 2 portait de plus la suit', function () {
      const projets = [baseProject({ Ligne_OPE: ['L'], Ligne_OPE_2: ['L', 3], c2026_M10_Fonctionnement: 15000, c2026_M10_Fonctionnement_2: 0, Bailleur: 'InnovationS', Bailleur_2: 'Idex', Commentaire_ligne_OPE: '', Commentaire_ligne_OPE_2: 'à suivre' })];
      const ctx = mk(projets, LIGNES);
      const found = R().analyse(ctx);
      assertEqual(found.count, 1, 'le projet est listé');
      assertDeepEqual(found.projects[0].kinds, ['hole']);
      assertIncludes(found.projects[0].notes[0].text, 'son budget y est saisi');
      const op = R().plan(ctx, [10]).phase2[0];
      assertDeepEqual(op.fields.Ligne_OPE, ['L', 3]); assertDeepEqual(op.fields.Ligne_OPE_2, ['L']);
      assertFalse('c2026_M10_Fonctionnement' in op.fields, 'le budget de l\'OPE 1 n\'est pas touché');
      assertEqual(op.fields.Bailleur, 'Idex', 'le bailleur par défaut de l\'OPE 1 cède la place à celui de l\'OPE 2'); assertEqual(op.fields.Bailleur_2, 'InnovationS');
      assertEqual(op.fields.Commentaire_ligne_OPE, 'à suivre'); assertEqual(op.fields.Commentaire_ligne_OPE_2, '');
      assertDeepEqual(op.before.Ligne_OPE, ['L'], 'valeurs d\'avant gardées : annulable'); assertDeepEqual(op.before.Ligne_OPE_2, ['L', 3]);
      const after = mk([Object.assign({}, projets[0], op.fields)], LIGNES);
      assertEqual(R().analyse(after).count, 0, 'une fois rangé, plus rien à ranger');
    });

    it('OPE 1 sans ligne et OPE 2 qui ont chacune saisi un budget différent : le projet est listé avec la raison, rien ne s\'écrit (jamais deux budgets fusionnés au hasard)', function () {
      const projets = [baseProject({ Ligne_OPE: ['L'], Ligne_OPE_2: ['L', 3], c2026_M10_Fonctionnement: 15000, c2026_M10_Fonctionnement_2: 9000 })];
      const ctx = mk(projets, LIGNES);
      const found = R().analyse(ctx);
      assertEqual(found.count, 1, 'listé : un trou ne se tait jamais');
      assertTrue(!!found.projects[0].blocked && /c2026 M10 Fonctionnement/.test(found.projects[0].blocked), 'la raison est dite : ' + found.projects[0].blocked);
      assertEqual(R().plan(ctx, null).actionCount, 0, 'rien n\'est écrit');
    });

    // Règle générale (Antoine, 10/12/2026) : quels que soient les rangs où un projet range ses lignes, et où il saisit son budget, tout trou est repéré et la remise en ordre le comble sans perdre ni déplacer un budget.
    it('balayage : pour chaque façon de ranger une ligne (rangs 1 à 3) et de saisir un budget (rangs 1 à 3), tout rang sans ligne sous une ligne est repéré ; la remise en ordre ne laisse plus de trou, garde chaque budget où il est saisi et ne perd aucune ligne', function () {
      const LIG = [ligneOf(1, 'OPE-A'), ligneOf(2, 'OPE-B'), ligneOf(3, 'OPE-C')];   // une OPE par rang : jamais deux fois la même (ce serait un doublon, autre contrôle)
      const rankSets = [[1], [2], [3], [1, 2], [1, 3], [2, 3], [1, 2, 3]], budgetSets = [[1], [2], [3], [1, 2], [2, 3], []];
      let checked = 0;
      rankSets.forEach(lines => budgetSets.forEach(budgets => {
        const ids = [1, 2, 3];
        const extra = {};   // un vrai document a les quatre rangs de colonnes, même vides
        [1, 2, 3, 4].forEach(rank => { extra[rank > 1 ? 'Ligne_OPE_' + rank : 'Ligne_OPE'] = null; extra['c2026_M10_Fonctionnement' + (rank > 1 ? '_' + rank : '')] = null; });
        lines.forEach((rank, index) => { extra[rank > 1 ? 'Ligne_OPE_' + rank : 'Ligne_OPE'] = ['L', ids[index]]; });
        budgets.forEach(rank => { extra['c2026_M10_Fonctionnement' + (rank > 1 ? '_' + rank : '')] = 1000 * rank; });
        const projets = [baseProject(extra)], ctx = mk(projets, LIG);
        const hole = lines.some(rank => rank > 1 && !lines.includes(rank - 1)) || Math.min(...lines) > 1;
        const found = R().analyse(ctx), label = `lignes ${JSON.stringify(lines)}, budgets ${JSON.stringify(budgets)}`;
        assertEqual(found.count > 0, hole, `${label} : trou ${hole ? 'repéré' : 'absent'}`);
        checked += 1;
        if (!hole) return;
        const op = R().plan(ctx, [10]).phase2[0];
        if (!op) { assertTrue(!!found.projects[0].blocked, `${label} : sans écriture, la raison est dite`); return; }
        const fixed = Object.assign({}, projets[0], op.fields);
        assertEqual(R().analyse(mk([fixed], LIG)).count, 0, `${label} : plus aucun trou après la remise en ordre`);
        const keysOf = project => [1, 2, 3, 4].flatMap(rank => (Array.isArray(project[rank > 1 ? 'Ligne_OPE_' + rank : 'Ligne_OPE']) ? project[rank > 1 ? 'Ligne_OPE_' + rank : 'Ligne_OPE'].slice(1) : []));
        assertDeepEqual(keysOf(fixed).sort(), keysOf(projets[0]).sort(), `${label} : aucune ligne perdue`);
        const total = project => [1, 2, 3, 4].reduce((sum, rank) => sum + (Number(project['c2026_M10_Fonctionnement' + (rank > 1 ? '_' + rank : '')]) || 0), 0);
        assertEqual(total(fixed), total(projets[0]), `${label} : aucun budget perdu ni ajouté`);
      }));
      assertEqual(checked, rankSets.length * budgetSets.length);
    });

    it('une ligne OPE sans N° OPE n\'est jamais prise pour un doublon', function () {
      const lignes = [ligneOf(1, ''), ligneOf(2, '')];
      const ctx = mk([baseProject({ Ligne_OPE: ['L', 1], Ligne_OPE_2: ['L', 2] })], lignes);
      assertEqual(R().analyse(ctx).projects.length, 0);
    });

    it('ne touche que les projets demandés', function () {
      const projets = [baseProject({ Ligne_OPE: ['L', 1], Ligne_OPE_2: ['L', 2] }), baseProject({ id: 11, Acronyme: 'DEUX', Projet: 'Deux', Ligne_OPE: ['L', 3], Ligne_OPE_2: ['L', 3] })];
      const ctx = mk(projets, LIGNES);
      assertEqual(R().analyse(ctx).projects.length, 2);
      const plan = R().plan(ctx, [11]);
      assertEqual(plan.phase2.length, 1); assertEqual(plan.phase2[0].id, 11);
    });
  });

  // ===========================================================================================================
  describe('Import UB Invest : le volet « Rangs OPE » de la page (remise en ordre en un lot annulable)', function () {
    const P = () => window.ImportHistoriquePage;
    const byId = id => document.getElementById(id);
    const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    const LIGNES = [ligneOf(1, 'OPE-A'), ligneOf(2, 'OPE-A'), ligneOf(3, 'OPE-B'), ligneOf(4, 'OPE-C')];
    const PROJETS = () => [
      baseProject({ id: 10, Acronyme: 'DOUBLE', Projet: 'Projet Doublon', Ligne_OPE: ['L', 1], Ligne_OPE_2: ['L', 2] }),
      baseProject({ id: 11, Acronyme: 'TROU', Projet: 'Projet Trou', Ligne_OPE: ['L'], Ligne_OPE_2: ['L', 3], Commentaire_ligne_OPE: '', Commentaire_ligne_OPE_2: 'à suivre' }),
      baseProject({ id: 12, Acronyme: 'SAIN', Projet: 'Projet Sain', Ligne_OPE: ['L', 4], Ligne_OPE_2: ['L'] })
    ];
    async function setup(projets) {
      window.__mockSetTable('Import_Financements', toTable(withIds([line('OPE-A', 2023, 'Projet Doublon')])));
      window.__mockSetTable('Projets', toTable(projets || PROJETS()));
      window.__mockSetTable('Lignes_OPE', toTable(LIGNES));
      window.__mockSetTable('Programmes', toTable(PROGRAMMES));
      window.__mockSetTable('Structures', toTable(STRUCTURES));
      P().resetState();
      await P().open();
    }
    const drawer = () => document.querySelector('.ih-vol[data-ih-box="rangs"]');
    const projet = async id => (await CoreGrist.getTable('Projets')).find(item => item.id === id);

    it('le volet liste les projets mal rangés (pas le projet sain), un bouton par ligne, projet et OPE cliquables', async function () {
      await setup();
      assertTrue(!!drawer(), 'puce « Rangs OPE »');
      assertIncludes(drawer().querySelector('summary').textContent, 'Rangs OPE'); assertIncludes(drawer().querySelector('summary').textContent, '2 projets');
      const rows = drawer().querySelectorAll('tbody tr');
      assertEqual(rows.length, 2);
      assertIncludes(rows[0].textContent, 'DOUBLE'); assertIncludes(rows[1].textContent, 'TROU');
      assertFalse(drawer().textContent.includes('SAIN'));
      assertEqual(rows[0].querySelector('button[data-ih-rangs]').textContent.trim(), 'Retirer le doublon');
      assertEqual(rows[1].querySelector('button[data-ih-rangs]').textContent.trim(), 'Remettre en OPE 1');
      assertTrue(!!rows[0].querySelector('[data-ih-open-project="10"]'), 'le projet ouvre sa fiche');
      assertTrue(!!rows[0].querySelector('[data-ih-open-ope="2"]'), 'l\'OPE ouvre sa ligne');
    });

    // Antoine, 10/12/2026 (« 24h de l'innovation mars 2027 ») : l'OPE 1 qui ne porte que le budget saisi était prise pour un rang « rempli » : le trou n'était jamais listé.
    it('un OPE 1 sans ligne qui porte son budget, sous une ligne rangée en OPE 2, est listé et se remet en OPE 1 ; deux budgets différents : « Ouvrir la fiche », jamais un bouton qui n\'écrit rien', async function () {
      await setup([
        baseProject({ id: 20, Acronyme: 'BUDGET1', Projet: 'Projet Budget 1', Ligne_OPE: ['L'], Ligne_OPE_2: ['L', 3], c2026_M10_Fonctionnement: 15000, c2026_M10_Fonctionnement_2: null }),
        baseProject({ id: 21, Acronyme: 'DEUXB', Projet: 'Projet Deux budgets', Ligne_OPE: ['L'], Ligne_OPE_2: ['L', 4], c2026_M10_Fonctionnement: 5000, c2026_M10_Fonctionnement_2: 9000 })
      ]);
      assertIncludes(drawer().querySelector('summary').textContent, '2 projets');
      const rows = drawer().querySelectorAll('tbody tr');
      assertEqual(rows.length, 2);
      assertEqual(rows[0].querySelector('button[data-ih-rangs]').textContent.trim(), 'Remettre en OPE 1');
      assertFalse(!!rows[1].querySelector('button[data-ih-rangs]'), 'le projet aux deux budgets n\'a pas de bouton qui n\'écrit rien');
      assertEqual(rows[1].querySelector('button.btn[data-ih-open-project="21"]').textContent.trim(), 'Ouvrir la fiche', 'zéro impasse : sa fiche s\'ouvre');
      assertIncludes(rows[1].textContent, 'c2026 M10 Fonctionnement', 'la raison est dite');
      click(drawer().querySelector('[data-ih-rangs-all]'));
      await waitFor(async () => (await projet(20)).Ligne_OPE.length === 2, 'le projet 20 est rangé', 6000);
      assertDeepEqual((await projet(21)).Ligne_OPE_2, ['L', 4], 'le projet aux deux budgets n\'est pas touché');
      assertEqual((await projet(20)).c2026_M10_Fonctionnement, 15000, 'le budget reste en OPE 1');
    });

    // Le ✕ d'un volet FERMÉ (pastilles « Formulaire » / « Correspondances », sans puce) sortait de la fenêtre à 1100 px dès qu'une puce de plus s'ajoutait à la bande : le parcours
    // (tests/run-parcours.js, contrôle « coupe ») le voit sur le vrai écran ; ici, la règle qui l'évite : un volet fermé ne dessine rien.
    it('un volet fermé ne dessine rien (règle de la feuille de style, gardée par le parcours sur le vrai écran)', async function () {
      const css = await (await fetch('../css/import-historique.css')).text();
      assertTrue(/\.ih-vol:not\(\[open\]\) > \.ih-box-body\s*\{\s*display:\s*none/.test(css), 'la feuille cache le contenu d\'un volet fermé');
    });

    it('la puce « Rangs OPE » est TOUJOURS dans la rangée des puces, avec son compteur, même à 0 (Antoine : « où est-ce ? »)', async function () {
      await setup([PROJETS()[2]]);
      assertTrue(!!drawer(), 'la puce est là sans projet mal rangé');
      const summary = drawer().querySelector('summary').textContent;
      assertIncludes(summary, 'Rangs OPE'); assertIncludes(summary, '0 projet');
      assertTrue(drawer().classList.contains('is-ok'), 'ton calme : rien à régler');
      assertIncludes(drawer().textContent, 'Même OPE rangée deux fois', 'le volet dit ce qui a été contrôlé : chaque contrôle, un par un');
      assertEqual(drawer().querySelectorAll('[data-ih-rangs-control].is-ok').length, 3, 'les trois contrôles sont passés');
      assertFalse(!!drawer().querySelector('[data-ih-rangs-all]'), 'aucun bouton sans rien à ranger');
      const pills = Array.from(document.querySelectorAll('.ih-strip > .ih-vol')).map(box => box.getAttribute('data-ih-box'));
      assertTrue(pills.indexOf('rangs') > pills.indexOf('totals') && pills.indexOf('rangs') < pills.indexOf('legende'), 'entre « Totaux » et « Couleurs » : ' + pills.join(', '));
    });

    it('avec des projets mal rangés, la puce passe en orange avec leur nombre', async function () {
      await setup();
      assertTrue(drawer().classList.contains('is-warn'));
      assertIncludes(drawer().querySelector('summary').textContent, '2 projets');
    });

    it('« Remettre en OPE 1 » : le projet est rangé, tout ce que porte le rang descend avec lui, le lot est au journal avec les valeurs d\'avant', async function () {
      await setup();
      click(drawer().querySelector('[data-ih-rangs="11"]'));
      await waitFor(() => /remis? en ordre/.test((document.querySelector('.ih-banner') || {}).textContent || ''), 'bandeau de succès');
      const after = await projet(11);
      assertDeepEqual(after.Ligne_OPE, ['L', 3]); assertDeepEqual(after.Ligne_OPE_2, ['L']);
      assertEqual(after.Commentaire_ligne_OPE, 'à suivre'); assertEqual(after.Commentaire_ligne_OPE_2, '');
      assertEqual((await projet(10)).Ligne_OPE_2[1], 2, 'l\'autre projet n\'est pas touché');
      const journal = (await CoreGrist.getTable('Import_Journal')).filter(row => row.Table_modifiee === 'Projets');
      assertEqual(journal.length, 1);
      assertEqual(journal[0].Operation, 'modif'); assertEqual(journal[0].Ligne, 11);
      assertDeepEqual(JSON.parse(journal[0].Avant).Ligne_OPE_2, ['L', 3], 'valeur d\'avant gardée');
      assertFalse(!!drawer() && drawer().textContent.includes('TROU'), 'le projet n\'est plus listé');
    });

    it('annuler le lot rend le projet comme il était (et le volet le liste de nouveau)', async function () {
      await setup();
      click(drawer().querySelector('[data-ih-rangs="10"]'));
      await waitFor(() => /remis? en ordre/.test((document.querySelector('.ih-banner') || {}).textContent || ''), 'bandeau de succès');
      assertDeepEqual((await projet(10)).Ligne_OPE_2, ['L']);
      click(document.querySelector('[data-ih-undo]'));
      await waitFor(() => document.querySelector('[data-ih-undo-confirm]'), 'confirmation');
      click(document.querySelector('[data-ih-undo-confirm]'));
      await waitFor(() => /Lot annulé/.test(document.querySelector('.ih-banner').textContent), 'annulation');
      assertDeepEqual((await projet(10)).Ligne_OPE_2, ['L', 2], 'le doublon est de retour');
      await waitFor(() => !!drawer(), 'le volet revient');
    });

    it('« Tout ranger » remet tous les projets en UN seul lot', async function () {
      await setup();
      click(drawer().querySelector('[data-ih-rangs-all]'));
      await waitFor(() => /2 projets remis en ordre/.test((document.querySelector('.ih-banner') || {}).textContent || ''), 'bandeau');
      const journal = (await CoreGrist.getTable('Import_Journal')).filter(row => row.Table_modifiee === 'Projets');
      assertEqual(journal.length, 2); assertEqual(new Set(journal.map(row => row.Lot)).size, 1, 'un seul lot');
      assertIncludes(drawer().querySelector('summary').textContent, '0 projet', 'plus rien à ranger : la puce reste, à 0');
      assertFalse(drawer().querySelector('tbody'), 'plus de liste');
    });

    it('Grist refuse : le message dit pourquoi et propose « Relire Grist », le projet n\'est pas annoncé rangé', async function () {
      await setup();
      const original = window.grist.docApi.applyUserActions;
      window.grist.docApi.applyUserActions = async function (actions) {
        if (actions.some(action => action[0] === 'UpdateRecord' && action[1] === 'Projets')) throw new Error('Grist refuse (test)');
        return original.call(this, actions);
      };
      try {
        click(drawer().querySelector('[data-ih-rangs="10"]'));
        await waitFor(() => /impossible/.test((document.querySelector('.ih-banner') || {}).textContent || ''), 'message d\'échec');
      } finally { window.grist.docApi.applyUserActions = original; }
      assertIncludes(document.querySelector('.ih-banner').textContent, 'Remise en ordre impossible');
      assertTrue(!!document.querySelector('.ih-banner [data-ih-refresh]'), 'bouton qui règle : Relire Grist');
      assertDeepEqual((await projet(10)).Ligne_OPE_2, ['L', 2], 'rien n\'a changé dans Grist');
    });
  });

  // ===========================================================================================================
  // Le cas d'Antoine (08/12, carte « OPE 1 sans N° OPE ») : l'ancien import n'a pas reconnu l'OPE 1 sans numéro et a CRÉÉ une ligne numérotée en OPE 2 à côté.
  describe('Import UB Invest : réparer « OPE 1 sans N° OPE + ligne créée par l\'import en OPE 2 »', function () {
    const mk = (projets, lignes) => L().buildContext({ projets, lignes, programmes: PROGRAMMES, structures: STRUCTURES });
    const abime = () => ({
      projets: [baseProject({ Ligne_OPE: ['L', 1], Ligne_OPE_2: ['L', 5] })],
      lignes: [ligneOf(1, '', { Type_ligne_OPE: 'Reversement', Date_ouverture_OPE: UTC(2024, 3, 1) }), ligneOf(5, 'OPE-2025-0123', { installe_chez: 2, Type_ligne_OPE: '', Montant_attribue: 40000 })]
    });
    const created = new Set([5]);

    it('la ligne créée par l\'import prend l\'OPE 1, la ligne sans N° quitte le projet, et lui laisse ce qu\'elle portait', function () {
      const { projets, lignes } = abime(), ctx = mk(projets, lignes);
      const found = R().analyse(ctx, { created });
      assertEqual(found.count, 1); assertDeepEqual(found.projects[0].kinds, ['blank']);
      const plan = R().plan(ctx, null, { created });
      const project = plan.phase2[0], ligne = plan.phase1[0];
      assertDeepEqual(project.fields.Ligne_OPE, ['L', 5]); assertDeepEqual(project.fields.Ligne_OPE_2, ['L']);
      assertDeepEqual(project.before.Ligne_OPE, ['L', 1]); assertDeepEqual(project.before.Ligne_OPE_2, ['L', 5]);
      assertEqual(ligne.table, 'Lignes_OPE'); assertEqual(ligne.id, 5);
      assertEqual(ligne.fields.Type_ligne_OPE, 'Reversement', 'le type de la ligne sans N° est repris : la ligne créée ne l\'avait pas');
      assertEqual(ligne.fields.Date_ouverture_OPE, UTC(2024, 3, 1));
      assertFalse('installe_chez' in ligne.fields, 'ce que la ligne créée a déjà n\'est jamais remplacé');
      assertFalse('Montant_attribue' in ligne.fields); assertFalse('N_OPE' in ligne.fields);
      assertEqual(ligne.before.Type_ligne_OPE, '', 'valeur d\'avant gardée');
    });

    it('le repérage ne dépend PAS du journal d\'import (Antoine, 12:29 : la pastille ne voyait rien) : même sans aucune trace, OPE 1 sans N° + OPE réelle en OPE 2 est repérée et réparée', function () {
      const { projets, lignes } = abime(), ctx = mk(projets, lignes);
      [undefined, { created: new Set() }, { created }].forEach(options => {
        const found = R().analyse(ctx, options);
        assertEqual(found.count, 1); assertDeepEqual(found.projects[0].kinds, ['blank']); assertDeepEqual(found.counts, { dup: 0, hole: 0, blank: 1 });
        const op = R().plan(ctx, null, options).phase2[0];
        assertDeepEqual(op.fields.Ligne_OPE, ['L', 5]); assertDeepEqual(op.fields.Ligne_OPE_2, ['L']);
      });
    });

    it('une ligne sans N° OPE que d\'autres projets rangent aussi : le rang de CE projet est remis en ordre, mais aucune ligne partagée n\'est modifiée', function () {
      const { projets, lignes } = abime();
      projets.push(baseProject({ id: 11, Acronyme: 'AUTRE', Projet: 'Autre', Ligne_OPE: ['L', 1] }));
      const plan = R().plan(mk(projets, lignes), null, { created });
      assertEqual(plan.phase2.length, 1); assertDeepEqual(plan.phase2[0].fields.Ligne_OPE, ['L', 5]);
      assertEqual(plan.phase1.length, 0, 'la ligne sans N° est rangée par un autre projet : elle ne reçoit ni ne perd rien');
    });

    it('une OPE réelle que d\'autres projets rangent aussi (OPE partagée) est repérée aussi ; aucune ligne partagée n\'est modifiée', function () {
      const { projets, lignes } = abime();
      projets.push(baseProject({ id: 11, Acronyme: 'AUTRE', Projet: 'Autre', Ligne_OPE: ['L', 5] }));
      const plan = R().plan(mk(projets, lignes), null, { created });
      assertEqual(plan.phase2.length, 1); assertEqual(plan.phase2[0].id, 10); assertDeepEqual(plan.phase2[0].fields.Ligne_OPE, ['L', 5]);
      assertEqual(plan.phase1.length, 0, 'la ligne partagée n\'est pas modifiée');
    });

    it('plusieurs OPE réelles plus haut : celle que l\'import a créée (journal) est choisie, sinon la plus proche', function () {
      const lignes = [ligneOf(1, ''), ligneOf(5, 'OPE-A'), ligneOf(6, 'OPE-B')];
      const projets = [baseProject({ Ligne_OPE: ['L', 1], Ligne_OPE_2: ['L', 5], Ligne_OPE_3: ['L', 6] })];
      assertDeepEqual(R().plan(mk(projets, lignes), null, { created: new Set([6]) }).phase2[0].fields.Ligne_OPE, ['L', 6], 'créée par l\'import');
      assertDeepEqual(R().plan(mk(projets, lignes)).phase2[0].fields.Ligne_OPE, ['L', 5], 'sans journal : la plus proche');
    });

    it('ce qui n\'est PAS ce cas n\'est pas repéré : OPE sans N° seule, OPE sans N° au-dessus d\'une OPE réelle, projet dont toutes les OPE ont un N°', function () {
      const mkCount = (projets, lignes) => R().analyse(mk(projets, lignes), { created }).count;
      assertEqual(mkCount([baseProject({ Ligne_OPE: ['L', 1] })], [ligneOf(1, '')]), 0, 'une OPE 1 temporaire seule est normale (le budget attend son numéro)');
      assertEqual(mkCount([baseProject({ Ligne_OPE: ['L', 5], Ligne_OPE_2: ['L', 1] })], [ligneOf(1, ''), ligneOf(5, 'OPE-A')]), 0, 'la temporaire en OPE 2, l\'OPE réelle en OPE 1 : rien à remonter');
      assertEqual(mkCount([baseProject({ Ligne_OPE: ['L', 5], Ligne_OPE_2: ['L', 6] })], [ligneOf(5, 'OPE-A'), ligneOf(6, 'OPE-B')]), 0);
    });

    it('balayage : chaque écriture de « pas de N° » × chaque rang de l\'OPE réelle (2, 3, 4) × avec ou sans journal = repéré, réparé, puis plus rien à ranger', function () {
      ['', '   ', 'N° à venir', 'N° à venir · ' + 'Service Développement des compétences', 'n° a venir', 'N°A VENIR'].forEach(number => {
        [2, 3, 4].forEach(rank => [false, true].forEach(journal => {
          const col = 'Ligne_OPE_' + rank, lignes = [ligneOf(1, number), ligneOf(5, 'OPE-2024-0425', { installe_chez: 2 })];
          const projets = [baseProject({ Ligne_OPE: ['L', 1], [col]: ['L', 5] })], options = journal ? { created } : undefined;
          const where = `« ${number} » · OPE ${rank} · ${journal ? 'avec' : 'sans'} journal`;
          const found = R().analyse(mk(projets, lignes), options);
          assertEqual(found.count, 1, where); assertDeepEqual(found.projects[0].kinds, ['blank'], where);
          const after = applyPlan(projets, lignes, R().plan(mk(projets, lignes), null, options));
          assertDeepEqual(rankKeys(after.projets[0], after.lignes).map(list => list.map(key => (key.startsWith('#') ? '#' : key))), [['OPE-2024-0425'], [], [], []], where);
          assertEqual(R().analyse(mk(after.projets, after.lignes), options).count, 0, where + ' : plus rien à ranger');
        }));
      });
    });

    it('une seule paire par ligne sans N° : deux lignes sans N° et deux lignes créées donnent deux paires, dans l\'ordre des rangs', function () {
      const lignes = [ligneOf(1, ''), ligneOf(2, ''), ligneOf(5, 'OPE-A'), ligneOf(6, 'OPE-B')];
      const projets = [baseProject({ Ligne_OPE: ['L', 1], Ligne_OPE_2: ['L', 2], Ligne_OPE_3: ['L', 5], Ligne_OPE_4: ['L', 6] })];
      const op = R().plan(mk(projets, lignes), null, { created: new Set([5, 6]) }).phase2[0];
      assertDeepEqual(op.fields.Ligne_OPE, ['L', 5]); assertDeepEqual(op.fields.Ligne_OPE_2, ['L', 6]);
      assertDeepEqual(op.fields.Ligne_OPE_3, ['L']); assertDeepEqual(op.fields.Ligne_OPE_4, ['L']);
    });

    it('le trou laissé par la ligne reprise est comblé : l\'OPE 3 descend en OPE 2', function () {
      const lignes = [ligneOf(1, ''), ligneOf(5, 'OPE-A'), ligneOf(6, 'OPE-B')];
      const projets = [baseProject({ Ligne_OPE: ['L', 1], Ligne_OPE_2: ['L', 5], Ligne_OPE_3: ['L', 6] })];
      const op = R().plan(mk(projets, lignes), null, { created: new Set([5]) }).phase2[0];
      assertDeepEqual(op.fields.Ligne_OPE, ['L', 5]); assertDeepEqual(op.fields.Ligne_OPE_2, ['L', 6]); assertDeepEqual(op.fields.Ligne_OPE_3, ['L']);
    });

    it('réparé, le projet est sain : plus rien à ranger, et le prochain import ne crée rien (même OPE, même ligne)', function () {
      const { projets, lignes } = abime(), ctx = mk(projets, lignes);
      const plan = R().plan(ctx, null, { created });
      const after = applyPlan(projets, lignes, plan);
      assertEqual(R().analyse(mk(after.projets, after.lignes), { created }).count, 0);
      const { table } = build({ journal: [line('OPE-2025-0123', 2025)], projets: after.projets, lignes: after.lignes });
      assertEqual(table.rows[0].lines[0].rank, 1); assertEqual(table.rows[0].lines[0].existingId, 5);
      assertEqual(table.plan.phase1.filter(op => op.table === 'Lignes_OPE' && op.kind === 'add').length, 0, 'aucune ligne OPE créée');
    });

    describe('la page', function () {
      const P = () => window.ImportHistoriquePage;
      const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      async function setup(withJournal) {
        const { projets, lignes } = abime();
        window.__mockSetTable('Import_Financements', toTable(withIds([line('OPE-2025-0123', 2025)])));
        window.__mockSetTable('Projets', toTable(projets)); window.__mockSetTable('Lignes_OPE', toTable(lignes));
        window.__mockSetTable('Programmes', toTable(PROGRAMMES)); window.__mockSetTable('Structures', toTable(STRUCTURES));
        window.__mockSetTable('Import_Journal', toTable(withJournal ? [{ id: 1, Lot: 'LOT-20261207T100000', Horodatage: '2026-12-07T10:00:00.000Z', Table_modifiee: 'Lignes_OPE', Ligne: 5, Operation: 'ajout', Apres: '{"N_OPE":"OPE-2025-0123"}', Avant: 'null', Annule: false }]
          : [{ id: 1, Lot: 'LOT-20261207T100000', Horodatage: '2026-12-07T10:00:00.000Z', Table_modifiee: 'Projets', Ligne: 99, Operation: 'modif', Apres: '{}', Avant: '{}', Annule: false }]));
        P().resetState();
        await P().open();
      }
      const drawer = () => document.querySelector('.ih-vol[data-ih-box="rangs"]');

      it('le journal dit que la ligne a été créée par un import : le projet est listé avec « Remettre en OPE 1 »', async function () {
        await setup(true);
        assertIncludes(drawer().querySelector('summary').textContent, '1 projet');
        const row = drawer().querySelector('tbody tr');
        assertIncludes(row.textContent, 'OPE-2025-0123'); assertIncludes(row.textContent, 'n\'a pas de N° OPE');
        assertEqual(row.querySelector('[data-ih-rangs]').textContent.trim(), 'Remettre en OPE 1');
      });

      it('sans trace d\'import de cette ligne, le projet est listé quand même (le repérage ne dépend pas du journal)', async function () {
        await setup(false);
        assertIncludes(drawer().querySelector('summary').textContent, '1 projet');
        assertEqual(drawer().querySelector('[data-ih-rangs]').textContent.trim(), 'Remettre en OPE 1');
      });

      it('le volet liste CHAQUE contrôle passé avec son résultat : ⚠ avec le nombre de projets pour ceux qui trouvent, ✓ « aucun » pour les autres', async function () {
        await setup(false);
        const items = Array.from(drawer().querySelectorAll('[data-ih-rangs-control]'));
        assertDeepEqual(items.map(li => li.getAttribute('data-ih-rangs-control')), R().CONTROLS.map(control => control.kind), 'un contrôle par type de problème : aucun n\'est omis');
        const by = kind => items.find(li => li.getAttribute('data-ih-rangs-control') === kind);
        assertTrue(by('blank').classList.contains('is-warn')); assertIncludes(by('blank').textContent, '1 projet'); assertIncludes(by('blank').textContent, 'N° à venir');
        assertTrue(by('dup').classList.contains('is-ok')); assertIncludes(by('dup').textContent, 'aucun');
        assertTrue(by('hole').classList.contains('is-ok'));
        assertIncludes(drawer().textContent, 'Contrôlé sur 1 projet de Grist');
      });

      it('à 0, les trois contrôles sont listés en ✓ (et le nombre de projets contrôlés est dit)', async function () {
        window.__mockSetTable('Import_Financements', toTable(withIds([line('OPE-2025-0123', 2025)])));
        window.__mockSetTable('Projets', toTable([baseProject({ Ligne_OPE: ['L', 5] })])); window.__mockSetTable('Lignes_OPE', toTable([ligneOf(5, 'OPE-2025-0123')]));
        window.__mockSetTable('Programmes', toTable(PROGRAMMES)); window.__mockSetTable('Structures', toTable(STRUCTURES));
        window.__mockSetTable('Import_Journal', toTable([{ id: 1, Lot: 'LOT-X', Horodatage: '2026-12-07T10:00:00.000Z', Table_modifiee: 'Projets', Ligne: 99, Operation: 'modif', Apres: '{}', Avant: '{}', Annule: false }]));
        P().resetState(); await P().open();
        const items = Array.from(drawer().querySelectorAll('[data-ih-rangs-control]'));
        assertEqual(items.length, R().CONTROLS.length); assertTrue(items.every(li => li.classList.contains('is-ok') && /aucun/.test(li.textContent)), 'tous ✓');
        assertIncludes(drawer().textContent, 'Contrôlé sur 1 projet de Grist');
        assertIncludes(drawer().querySelector('summary').textContent, '0 projet');
      });

      it('« Remettre en OPE 1 » écrit le projet ET la ligne dans un lot ; « Annuler ce lot » rend tout comme avant', async function () {
        await setup(true);
        click(drawer().querySelector('[data-ih-rangs]'));
        await waitFor(() => /remis? en ordre/.test((document.querySelector('.ih-banner') || {}).textContent || ''), 'bandeau de succès');
        const project = (await CoreGrist.getTable('Projets')).find(item => item.id === 10), ligne = (await CoreGrist.getTable('Lignes_OPE')).find(item => item.id === 5);
        assertDeepEqual(project.Ligne_OPE, ['L', 5]); assertDeepEqual(project.Ligne_OPE_2, ['L']); assertEqual(ligne.Type_ligne_OPE, 'Reversement');
        assertIncludes(drawer().querySelector('summary').textContent, '0 projet');
        click(document.querySelector('[data-ih-undo]'));
        await waitFor(() => document.querySelector('[data-ih-undo-confirm]'), 'confirmation');
        click(document.querySelector('[data-ih-undo-confirm]'));
        await waitFor(() => /Lot annulé/.test(document.querySelector('.ih-banner').textContent), 'annulation');
        const back = (await CoreGrist.getTable('Projets')).find(item => item.id === 10), ligneBack = (await CoreGrist.getTable('Lignes_OPE')).find(item => item.id === 5);
        assertDeepEqual(back.Ligne_OPE, ['L', 1]); assertDeepEqual(back.Ligne_OPE_2, ['L', 5]);
        assertTrue(!ligneBack.Type_ligne_OPE, 'la ligne créée a retrouvé son type d\'avant (vide)');
      });
    });
  });
  // ===========================================================================================================
  // Le cas d'Antoine du 08/12 10:42 : l'OPE 1 d'un NOUVEAU projet est toujours une ligne temporaire « N° à venir · Service Développement des compétences » (action « Création de ligne »), créée pour
  // définir le budget. L'import a ajouté OPE-2024-0425 (installée chez AGRH, bailleur InnovationS) en OPE 2 au lieu de lui donner son numéro. Règles : le N° se donne à la ligne temporaire quelle que soit
  // la structure annoncée (la structure de l'export est proposée en BLEU, « avant : … » ; garder celle de Grist se choisit dans la case), le budget et l'action de l'OPE 1 ne bougent pas, et la
  // réparation (journal d'import) fusionne l'OPE 2 dans l'OPE 1 en un lot annulable en montrant le changement de « Installée chez ».
  describe('Import UB Invest : l\'OPE 1 temporaire « N° à venir · structure » reçoit son numéro (cas d\'Antoine, 08/12)', function () {
    const SDC = 'Service Développement des compétences';
    const STRUCT = [{ id: 1, Acronyme: '', Nom_Complet: SDC }, { id: 2, Acronyme: 'AGRH', Nom_Complet: 'Direction des ressources humaines' }];
    const OPE = 'OPE-2024-0425';
    const exportLine = () => Object.assign(line(OPE, 2024), { Structure: 'AGRH', Financeur: 'InnovationS' });
    const actionCol = () => window.CoreOpes.actionColumn(1);
    const BUDGET = () => ({ c2026_M10_Fonctionnement: 50000, c2027_M30_Personnel: 120000, [actionCol()]: 'Création de ligne' });
    const projectWith = extra => baseProject(Object.assign({ Ligne_OPE: ['L', 1] }, BUDGET(), extra));
    const temp = number => ligneOf(1, number, { installe_chez: 1, Date_ouverture_OPE: UTC(2024, 3, 1) });
    const rankCols = /^(Ligne_OPE|c20\d\d_|Action_ligne_OPE|Bailleur|Commentaire_ligne_OPE)/;

    it('le numéro va à la ligne temporaire : aucune ligne créée, structure de l\'export en BLEU avec « avant : … », N° et structure écrits ensemble (valeurs d\'avant gardées), budget et action intacts', function () {
      const projets = [projectWith()], lignes = [temp('')];
      const { table } = build({ journal: [exportLine()], projets, lignes, structures: STRUCT });
      const l = table.rows[0].lines[0];
      assertEqual(l.rank, 1); assertEqual(l.existingId, 1); assertTrue(l.adopt, 'ligne reprise');
      assertEqual(l.cell.state, 'fill', 'bleu, pas un conflit orange'); assertEqual(l.cell.v, 'AGRH'); assertEqual(l.cell.g, SDC); assertTrue(l.cell.replaces);
      assertEqual(table.plan.phase1.filter(op => op.table === 'Lignes_OPE' && op.kind === 'add').length, 0, 'aucune nouvelle ligne OPE');
      const ops = table.plan.phase1.filter(op => op.table === 'Lignes_OPE' && op.id === 1);
      assertEqual(ops.length, 1, 'une seule écriture sur la ligne');
      assertEqual(ops[0].fields.N_OPE, OPE); assertEqual(ops[0].fields.installe_chez, 2);
      assertEqual(ops[0].before.N_OPE, ''); assertEqual(ops[0].before.installe_chez, 1, 'structure d\'avant gardée (annulable)');
      assertFalse(table.plan.phase2.some(op => op.table === 'Projets' && Object.keys(op.fields).some(col => rankCols.test(col))), 'les rangs, le budget et l\'action du projet ne sont pas touchés');
      const after = applyPlan(projets, lignes, table.plan);
      assertDeepEqual(rankKeys(after.projets[0], after.lignes), [[OPE], [], [], []]);
      assertEqual(after.projets[0].c2026_M10_Fonctionnement, 50000); assertEqual(after.projets[0][actionCol()], 'Création de ligne');
    });

    it('garder la structure de Grist se choisit dans la case : le numéro est quand même donné, la structure n\'est pas écrite', function () {
      const projets = [projectWith()], lignes = [temp('')];
      const first = build({ journal: [exportLine()], projets, lignes, structures: STRUCT });
      const edits = new Map([[`${first.entries[0].key}|s|${norm(OPE)}`, SDC]]);
      const { table } = build({ journal: [exportLine()], projets, lignes, structures: STRUCT, edits });
      const l = table.rows[0].lines[0];
      assertEqual(l.cell.state, 'same'); assertEqual(l.cell.v, SDC);
      const op = table.plan.phase1.find(item => item.table === 'Lignes_OPE' && item.id === 1);
      assertEqual(op.fields.N_OPE, OPE); assertFalse('installe_chez' in op.fields, 'structure gardée');
    });

    it('balayage : toute écriture de « pas de numéro » (vide, espaces, « N° à venir », avec ou sans structure, sans accent ni casse) est reprise ; un vrai numéro ne l\'est pas', function () {
      ['', '   ', 'N° à venir', 'N° à venir · ' + SDC, 'n° a venir', 'N°A VENIR', 'N° À VENIR · AGRH', 'N° à venir · '].forEach(number => {
        assertTrue(L().noOpeNumber(number), `« ${number} » : pas de numéro`);
        const { table } = build({ journal: [exportLine()], projets: [projectWith()], lignes: [temp(number)], structures: STRUCT });
        const l = table.rows[0].lines[0];
        assertTrue(l.adopt && l.existingId === 1 && l.rank === 1, `« ${number} » est reprise en OPE 1`);
        assertEqual(table.plan.phase1.filter(op => op.table === 'Lignes_OPE' && op.kind === 'add').length, 0, `« ${number} » : aucune ligne créée`);
        const op = table.plan.phase1.find(item => item.table === 'Lignes_OPE' && item.id === 1);
        assertEqual(op.before.N_OPE, number.trim() === '' ? '' : number.trim(), 'valeur d\'avant gardée telle qu\'elle était');
      });
      ['OPE-2024-0001', 'N° 12', 'NOUVEAU', 'OPE-A'].forEach(number => assertFalse(L().noOpeNumber(number), `« ${number} » est un numéro`));
    });

    describe('réparer ce qui est déjà abîmé (journal d\'import)', function () {
      const mk = (projets, lignes) => L().buildContext({ projets, lignes, programmes: PROGRAMMES, structures: STRUCT });
      const abime = number => ({
        projets: [projectWith({ Ligne_OPE_2: ['L', 5] })],
        lignes: [temp(number), ligneOf(5, OPE, { installe_chez: 2 })]
      });
      const created = new Set([5]);

      it('« N° à venir » (vide ou écrit tel quel) est reconnu : la ligne créée prend l\'OPE 1, le changement de « Installée chez » est dit, budget et action de l\'OPE 1 gardés, la ligne temporaire reste dans Lignes_OPE', function () {
        ['', 'N° à venir', 'N° à venir · ' + SDC].forEach(number => {
          const { projets, lignes } = abime(number), ctx = mk(projets, lignes);
          const found = R().analyse(ctx, { created });
          assertEqual(found.count, 1, `« ${number} »`); assertDeepEqual(found.projects[0].kinds, ['blank']);
          const note = found.projects[0].notes[0];
          assertIncludes(note.text, 'n\'a pas de N° OPE');
          assertDeepEqual(note.change, { label: 'Installée chez', before: SDC, after: 'AGRH' });
          const plan = R().plan(ctx, null, { created }), op = plan.phase2[0];
          assertDeepEqual(Object.keys(op.fields).sort(), ['Ligne_OPE', 'Ligne_OPE_2'], 'seuls les deux rangs de lignes changent : budget, action, bailleur, commentaire de l\'OPE 1 intacts');
          assertDeepEqual(op.fields.Ligne_OPE, ['L', 5]); assertDeepEqual(op.fields.Ligne_OPE_2, ['L']);
          assertFalse(plan.phase1.some(item => 'installe_chez' in item.fields), 'la structure de l\'export (AGRH) n\'est jamais remplacée');
          assertFalse(plan.phase1.some(item => item.id === 1), 'la ligne temporaire n\'est pas modifiée ni supprimée');
        });
      });

      it('même structure des deux côtés : pas de ligne « Installée chez » à montrer', function () {
        const { projets, lignes } = abime('');
        lignes[0].installe_chez = 2;
        assertEqual(R().analyse(mk(projets, lignes), { created }).projects[0].notes[0].change, null);
      });

      it('après la remise en ordre, le prochain import ne crée rien et l\'état est sain', function () {
        const { projets, lignes } = abime('N° à venir');
        const after = applyPlan(projets, lignes, R().plan(mk(projets, lignes), null, { created }));
        assertDeepEqual(rankKeys(after.projets[0], after.lignes), [[OPE], [], [], []]);
        assertEqual(after.projets[0].c2026_M10_Fonctionnement, 50000); assertEqual(after.projets[0][actionCol()], 'Création de ligne');
        assertEqual(R().analyse(mk(after.projets, after.lignes), { created }).count, 0);
        const { table } = build({ journal: [exportLine()], projets: after.projets, lignes: after.lignes, structures: STRUCT });
        assertEqual(table.plan.phase1.filter(op => op.table === 'Lignes_OPE' && op.kind === 'add').length, 0);
      });

      describe('la page', function () {
        const P = () => window.ImportHistoriquePage;
        const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        async function setup() {
          const { projets, lignes } = abime('');
          window.__mockSetTable('Import_Financements', toTable(withIds([exportLine()])));
          window.__mockSetTable('Projets', toTable(projets)); window.__mockSetTable('Lignes_OPE', toTable(lignes));
          window.__mockSetTable('Programmes', toTable(PROGRAMMES)); window.__mockSetTable('Structures', toTable(STRUCT));
          window.__mockSetTable('Import_Journal', toTable([{ id: 1, Lot: 'LOT-20261207T100000', Horodatage: '2026-12-07T10:00:00.000Z', Table_modifiee: 'Lignes_OPE', Ligne: 5, Operation: 'ajout', Apres: `{"N_OPE":"${OPE}"}`, Avant: 'null', Annule: false }]));
          P().resetState();
          await P().open();
        }
        const drawer = () => document.querySelector('.ih-vol[data-ih-box="rangs"]');

        it('le volet liste ce projet, nomme « N° à venir · structure », montre « Installée chez » ancienne → nouvelle en bleu, et propose « Remettre en OPE 1 »', async function () {
          await setup();
          const row = drawer().querySelector('tbody tr');
          assertIncludes(row.textContent, OPE); assertIncludes(row.textContent, 'n\'a pas de N° OPE');
          const change = row.querySelector('.ih-chg');
          assertIncludes(change.textContent, 'Installée chez'); assertEqual(change.querySelector('.ih-fd-was').textContent.trim(), SDC); assertEqual(change.querySelector('.ih-fd-new').textContent.trim(), 'AGRH');
          assertEqual(row.querySelector('[data-ih-rangs]').textContent.trim(), 'Remettre en OPE 1');
        });

        it('« Remettre en OPE 1 » fusionne l\'OPE 2 dans l\'OPE 1 sans toucher au budget ; « Annuler ce lot » rend tout', async function () {
          await setup();
          click(drawer().querySelector('[data-ih-rangs]'));
          await waitFor(() => /remis? en ordre/.test((document.querySelector('.ih-banner') || {}).textContent || ''), 'bandeau de succès');
          const project = (await CoreGrist.getTable('Projets')).find(item => item.id === 10);
          assertDeepEqual(project.Ligne_OPE, ['L', 5]); assertDeepEqual(project.Ligne_OPE_2, ['L']);
          assertEqual(project.c2026_M10_Fonctionnement, 50000); assertEqual(project[actionCol()], 'Création de ligne');
          click(document.querySelector('[data-ih-undo]'));
          await waitFor(() => document.querySelector('[data-ih-undo-confirm]'), 'confirmation');
          click(document.querySelector('[data-ih-undo-confirm]'));
          await waitFor(() => /Lot annulé/.test(document.querySelector('.ih-banner').textContent), 'annulation');
          const back = (await CoreGrist.getTable('Projets')).find(item => item.id === 10);
          assertDeepEqual(back.Ligne_OPE, ['L', 1]); assertDeepEqual(back.Ligne_OPE_2, ['L', 5]);
          assertEqual(back.c2026_M10_Fonctionnement, 50000);
        });
      });
    });

    // Antoine, 12:29 : « Contrôlé sur 256 projets de Grist : aucune OPE rangée deux fois, aucun rang vide » alors que sa fiche est exactement ce cas.
    // Le repérage ne doit rien devoir au journal d'import (lot écrit par un autre poste, journal vidé, ligne créée à la main…).
    describe('sa fiche exacte, sans aucune trace dans le journal, au milieu de 255 projets sains (12:29)', function () {
      const P = () => window.ImportHistoriquePage;
      const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      const pad = n => String(n).padStart(4, '0');
      const healthy = () => {
        const projets = [], lignes = [];
        for (let i = 1; i <= 255; i++) {
          projets.push(baseProject({ id: 100 + i, Acronyme: 'SAIN' + i, Projet: 'Projet sain ' + i, Ligne_OPE: ['L', 2000 + i] }));
          lignes.push(ligneOf(2000 + i, 'OPE-2025-' + pad(i), { installe_chez: 2 }));
        }
        return { projets, lignes };
      };
      // La fiche : OPE 1 « N° à venir · Service Développement des compétences » (N° vide) + OPE-2024-0425 en OPE 2, budget et action sur l'OPE 1.
      const fiche = () => ({ projets: [projectWith({ Ligne_OPE_2: ['L', 5] })], lignes: [temp(''), ligneOf(5, OPE, { installe_chez: 2 })] });
      const state = () => { const a = healthy(), b = fiche(); return { projets: a.projets.concat(b.projets), lignes: a.lignes.concat(b.lignes) }; };
      const mk = (projets, lignes) => L().buildContext({ projets, lignes, programmes: PROGRAMMES, structures: STRUCT });
      const drawer = () => document.querySelector('.ih-vol[data-ih-box="rangs"]');

      it('le module la repère (et elle seule) avec ou sans journal, la répare et plus rien ne reste', function () {
        const { projets, lignes } = state();
        [undefined, { created: new Set() }].forEach(options => {
          const found = R().analyse(mk(projets, lignes), options);
          assertEqual(found.count, 1, 'une seule fiche sur 256'); assertEqual(found.projects[0].id, 10); assertDeepEqual(found.projects[0].kinds, ['blank']);
          const after = applyPlan(projets, lignes, R().plan(mk(projets, lignes), null, options));
          assertDeepEqual(rankKeys(after.projets.find(item => item.id === 10), after.lignes), [[OPE], [], [], []]);
          assertEqual(after.projets.find(item => item.id === 10).c2026_M10_Fonctionnement, 50000, 'budget gardé');
          assertEqual(R().analyse(mk(after.projets, after.lignes), options).count, 0);
        });
      });

      it('OPE-2024-0425 aussi rangée par un autre projet (ex. « Programmation 2027 ») : repérée quand même, seul le rang de CE projet change', function () {
        const { projets, lignes } = state();
        projets.push(baseProject({ id: 999, Acronyme: 'PROG2027', Projet: 'Programmation 2027', Ligne_OPE: ['L', 5] }));
        const found = R().analyse(mk(projets, lignes));
        assertEqual(found.count, 1); assertEqual(found.projects[0].id, 10);
        const plan = R().plan(mk(projets, lignes));
        assertEqual(plan.phase2.length, 1); assertEqual(plan.phase2[0].id, 10); assertDeepEqual(plan.phase2[0].fields.Ligne_OPE, ['L', 5]);
        assertEqual(plan.phase1.length, 0, 'la ligne partagée n\'est pas modifiée');
        assertFalse(plan.phase2.some(op => op.id === 999), 'l\'autre projet n\'est pas touché');
      });

      it('la page : sans une ligne de journal, la puce passe à « 1 projet », le volet liste ce projet, « Remettre en OPE 1 » le règle, le volet dit alors « Contrôlé sur 256 projets »', async function () {
        const { projets, lignes } = state();
        window.__mockSetTable('Import_Financements', toTable(withIds([exportLine()])));
        window.__mockSetTable('Projets', toTable(projets)); window.__mockSetTable('Lignes_OPE', toTable(lignes));
        window.__mockSetTable('Programmes', toTable(PROGRAMMES)); window.__mockSetTable('Structures', toTable(STRUCT));
        window.__mockSetTable('Import_Journal', toTable([{ id: 1, Lot: 'LOT-X', Horodatage: '2026-12-07T10:00:00.000Z', Table_modifiee: 'Projets', Ligne: 999, Operation: 'modif', Apres: '{}', Avant: '{}', Annule: false }]));
        P().resetState(); await P().open();
        assertIncludes(drawer().querySelector('summary').textContent, '1 projet');
        const row = drawer().querySelector('tbody tr');
        assertIncludes(row.textContent, 'MULTI'); assertIncludes(row.textContent, OPE); assertIncludes(row.textContent, 'n\'a pas de N° OPE');
        assertEqual(row.querySelector('[data-ih-rangs]').textContent.trim(), 'Remettre en OPE 1');
        assertTrue(drawer().querySelector('[data-ih-rangs-control="blank"]').classList.contains('is-warn'));
        click(row.querySelector('[data-ih-rangs]'));
        await waitFor(() => /remis? en ordre/.test((document.querySelector('.ih-banner') || {}).textContent || ''), 'bandeau de succès');
        const saved = (await CoreGrist.getTable('Projets')).find(item => item.id === 10);
        assertDeepEqual(saved.Ligne_OPE, ['L', 5]); assertDeepEqual(saved.Ligne_OPE_2, ['L']);
        assertIncludes(drawer().querySelector('summary').textContent, '0 projet');
        assertIncludes(drawer().textContent, 'Contrôlé sur 256 projets de Grist');
        assertEqual(drawer().querySelectorAll('[data-ih-rangs-control].is-ok').length, 3);
      });
    });

    describe('la relecture de l\'import', function () {
      const P = () => window.ImportHistoriquePage;
      it('la ligne temporaire reprise montre la structure de l\'export en bleu avec « avant : … » (pas de conflit orange)', async function () {
        window.__mockSetTable('Import_Financements', toTable(withIds([exportLine()])));
        window.__mockSetTable('Projets', toTable([projectWith()])); window.__mockSetTable('Lignes_OPE', toTable([temp('')]));
        window.__mockSetTable('Programmes', toTable(PROGRAMMES)); window.__mockSetTable('Structures', toTable(STRUCT));
        window.__mockSetTable('Import_Journal', toTable([{ id: 1, Lot: 'LOT-X', Horodatage: '2026-12-07T10:00:00.000Z', Table_modifiee: 'Projets', Ligne: 99, Operation: 'modif', Apres: '{}', Avant: '{}', Annule: false }]));
        // Le projet est déjà confirmé (brouillon de l'écran) : sans cela l'export n'est qu'« à confirmer » et ne montre pas encore sa ligne OPE.
        const key = build({ journal: [exportLine()], projets: [projectWith()], lignes: [temp('')], structures: STRUCT }).entries[0].key;
        window.__mockSetTable('Import_Brouillon', toTable([{ id: 1, Contenu: JSON.stringify({ v: 1, edits: [], decisions: [[key, { mode: 'project', projectId: 10, confirmed: true }]] }), Modifie_le: Math.floor(Date.now() / 1000) + 5 }]));
        P().resetState();
        await P().open();
        const text = document.getElementById('ih-root').textContent.replace(/\s+/g, ' ');
        assertIncludes(text, 'avant : ' + SDC, 'l\'ancienne structure est montrée à côté de celle de l\'export');
        assertIncludes(text, 'OPE-2024-0425 · AGRH');
        assertFalse(/Écart à régler/.test(Array.from(document.querySelectorAll('.ih-table tbody tr')).map(row => row.textContent).join(' ')), 'aucune case en écart à régler');
      });
    });
  });
})();
