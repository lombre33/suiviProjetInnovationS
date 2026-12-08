/**
 * Non-regression suite : les rattachements dans l'outil de review de l'import UB Invest — 04/12/2026.
 *
 * Antoine : « fiabiliser la structure des projets et financements » ; cas « Fab Lab Coh@bit » : un projet d'UB Invest porte plusieurs lignes dans Projets (une « Emploi Etudiant » déjà rattachée,
 * deux postes de technicien faits à la main) qui partagent toutes l'OPE OPE-2023-0015. Modèle validé : la colonne `Projet parent` dit « rattaché à », le Type dit la nature, un seul dossier par ligne.
 * Outil unifié : les rattachements se règlent dans le tableau de review, sous le projet de l'export.
 *
 *  - plusieurs lignes de Grist portent l'OPE du projet de l'export : si une porte son nom (ou si elles forment déjà une famille), c'est le chef de file, au lieu d'un « à trancher » ;
 *  - les lignes sans parent qui portent cette OPE sont proposées au rattachement (cochées, décochables) ; rien n'est écrit sans « Écrire » ; une ligne rattachée ailleurs n'est jamais touchée ;
 *  - une ligne de même nom que son chef de file et de Type « Projet » est à qualifier (réattribution ou prolongation) : jamais devinée, non écrite tant que rien n'est choisi ;
 *  - les écritures sont annulables avec le lot (valeur d'avant) ; un parent ou un Type calculé par formule n'est pas écrit ;
 *  - le bloc « Dans Grist » se plie / se déplie, le statut dit « Rattachement », la puce Rattachements filtre.
 */
(function () {
  'use strict';

  const L = () => window.ImportHistoriqueLogic;
  const R = () => window.ImportRattachements;
  const P = () => window.ImportHistoriquePage;
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const norm = text => String(text).replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();
  const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  const change = (el, value) => { if (value !== undefined) el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); };
  const VIEW_KEY = 'suiviProjetInnovationS:importTri';
  const FIN_KEY = 'suiviProjetInnovationS:importFinanceur';
  const NOW = Date.UTC(2026, 11, 4);
  const columnar = rows => {
    const keys = Array.from(new Set(rows.flatMap(r => Object.keys(r)).filter(k => k !== 'id')));
    const out = { id: rows.map(r => r.id) };
    keys.forEach(k => { out[k] = rows.map(r => (r[k] === undefined ? null : r[k])); });
    return out;
  };
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }];
  const STRUCTURES = [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire fictif' }];
  const OPE = 'OPE-2023-0015';
  const FAB = 'Fab Lab Coh@bit';
  const journal = (name = FAB) => [{
    id: 1, Lot: '2026-12-04T09:00:00Z', Programme: 'FARE', Projet: name, Financeur: 'InnovationS', N_OPE: OPE, Ligne_budgetaire: 'CRB / SO',
    Date_debut: UTC(2023, 1, 1), Date_fin: UTC(2027, 12, 31), Structure: 'LAB1', Montant_attribue: 90000
  }];
  const projet = (id, name, extra = {}) => Object.assign({ id, Acronyme: 'FL' + id, Projet: name, Programme: 1, Ligne_OPE: ['L', 1], Date_debut_Projet: UTC(2023, 1, 1), Date_de_fin_Projet: UTC(2027, 12, 31), Statut_operationnel_projet: 'en cours', Type_projet: 'Projet', Projet_Parent_le_cas_echeant_: 0 }, extra);
  // Le cas d'Antoine : le projet « Fab Lab Coh@bit », sa ligne « Emploi Etudiant » déjà rattachée, deux postes de technicien sans parent ; une seule OPE pour tous.
  const fabLab = () => [
    projet(1, FAB), projet(2, FAB + ' Emploi Etudiant', { Projet_Parent_le_cas_echeant_: 1 }),
    projet(3, 'Poste technicien 1'), projet(4, 'Poste technicien 2')
  ];
  const lignes = () => [{ id: 1, N_OPE: OPE, installe_chez: 1, Type_ligne_OPE: 'Projet' }];

  function build({ journalRows, projets, edits, decisions, isFormula, hasColumn }) {
    const rows = (journalRows || journal()).map((row, i) => Object.assign({ id: i + 1 }, row));
    const lines = L().latestVersions(rows).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
    const ctx = L().buildContext({ projets, lignes: lignes(), programmes: PROGRAMMES, structures: STRUCTURES, isFormula, hasColumn });
    const matches = new Map(grouped.entries.map(entry => [entry.key, L().matchEntry(entry, ctx)]));
    const table = L().buildTable({ entries: grouped.entries, matches, decisions: decisions || new Map(), edits: edits || new Map(), ctx, now: NOW });
    return { ctx, matches, entries: grouped.entries, table, row: table.rows[0], match: matches.get(grouped.entries[0].key) };
  }
  const roles = row => row.rattach.lines.map(line => [line.id, line.role]);
  const updates = table => table.plan.phase2.filter(op => op.table === 'Projets' && op.kind === 'update');

  async function setup(projets = fabLab(), journalRows = journal()) {
    try { localStorage.removeItem(VIEW_KEY); localStorage.removeItem(FIN_KEY); } catch (err) { /* pas de stockage */ }
    window.__mockSetTable('Import_Financements', columnar(journalRows));
    window.__mockSetTable('Projets', columnar(projets));
    window.__mockSetTable('Lignes_OPE', columnar(lignes()));
    window.__mockSetTable('Programmes', columnar(PROGRAMMES)); window.__mockSetTable('Structures', columnar(STRUCTURES));
    P().resetState();
    await P().open();
  }
  const clean = () => { try { localStorage.removeItem(VIEW_KEY); localStorage.removeItem(FIN_KEY); } catch (err) { /* pas de stockage */ } P().resetState(); };
  const withClean = body => async function () { try { await body(); } finally { clean(); } };
  const block = () => document.querySelector('.ih-ra-block');
  const lineEl = id => document.querySelector(`.ih-ra-line[data-ih-ra-line="${id}"]`);
  const chipCount = f => { const chip = document.querySelector(`[data-ih-filter="${f}"] .kanban-count`); return chip ? Number(chip.textContent) : null; };

  describe('Import — rattachements : trouver le chef de file parmi plusieurs lignes qui portent l\'OPE', function () {
    it('Fab Lab : quatre lignes portent l\'OPE, celle qui porte le nom de l\'export est le chef de file (sûr), plus de « à trancher »', function () {
      const { match, row } = build({ projets: fabLab() });
      assertEqual(match.status, 'sure'); assertEqual(match.projectId, 1); assertTrue(match.family, 'un chef de file de famille');
      assertEqual(row.target.id, 1);
      assertDeepEqual(roles(row), [[1, 'chief'], [2, 'attached'], [3, 'toAttach'], [4, 'toAttach']]);
      assertEqual(row.rattach.chiefId, 1); assertEqual(row.rattach.pending, 2, 'les deux postes sont proposés au rattachement');
      assertEqual(row.rattach.todo, 0);
    });

    it('une famille déjà écrite (un seul parent parmi les lignes qui portent l\'OPE) : le haut de la chaîne est le chef de file, même sans le nom', function () {
      const projets = [projet(1, 'Autre nom'), projet(2, 'Sous-projet', { Projet_Parent_le_cas_echeant_: 1 })];
      const { match, row } = build({ projets });
      assertEqual(match.status, 'sure'); assertEqual(match.projectId, 1);
      assertEqual(row.rattach.pending, 0, 'rien à écrire : la famille est déjà rattachée'); assertEqual(row.rattach.toAttach, 0);
      assertDeepEqual(roles(row), [[1, 'chief'], [2, 'attached']]);
      assertEqual(row.state, 'same'); row.lines.forEach(line => assertEqual(line.state === 'bad', false, 'les deux lignes qui portent l\'OPE sont de la même famille : pas de conflit d\'OPE'));
    });

    it('un nom un peu différent, seul de son genre : proposé « à confirmer », jamais sûr', function () {
      const projets = [projet(1, 'Fab Lab Cohabit'), projet(3, 'Poste technicien 1'), projet(4, 'Poste technicien 2')];
      const { match } = build({ projets });
      assertEqual(match.status, 'maybe'); assertEqual(match.projectId, 1); assertTrue(match.family);
    });

    it('aucune ligne ne ressemble à l\'export : rien n\'est deviné, le projet reste à trancher', function () {
      const projets = [projet(3, 'Poste technicien 1'), projet(4, 'Poste technicien 2')];
      const { match, row } = build({ projets });
      assertEqual(match.status, 'conflict'); assertEqual(row.rattach, null);
    });

    it('deux lignes de même nom parmi les têtes : conflit, jamais l\'une plutôt que l\'autre', function () {
      const projets = [projet(1, FAB), projet(2, FAB), projet(3, 'Poste technicien 1')];
      assertEqual(build({ projets }).match.status, 'conflict');
    });

    it('même nom avec une ligne initiale et une prolongation : la ligne initiale est le chef de file', function () {
      const projets = [projet(1, FAB, { Type_projet: 'prolongation' }), projet(2, FAB), projet(3, 'Poste technicien 1')];
      const { match } = build({ projets });
      assertEqual(match.projectId, 2); assertEqual(match.status, 'sure');
    });

    it('une boucle de parents dans Grist ne fige rien : la chaîne s\'arrête à la première répétition', function () {
      const projets = [projet(1, FAB, { Projet_Parent_le_cas_echeant_: 2 }), projet(2, 'Autre', { Projet_Parent_le_cas_echeant_: 1 }), projet(3, 'Poste technicien 1')];
      const ctx = L().buildContext({ projets, lignes: lignes(), programmes: PROGRAMMES, structures: STRUCTURES });
      assertDeepEqual(R().ancestorsOf(1, R().idMap(ctx)), [2]);
      assertEqual(R().familyOf(1, ctx).length, 2);
    });
  });

  describe('Import — rattachements : ce qui est proposé et ce qui est écrit', function () {
    it('les deux postes sont rattachés au chef de file : une mise à jour de Projets chacun, avec la valeur d\'avant pour annuler', function () {
      const { table, row } = build({ projets: fabLab() });
      const ops = updates(table).filter(op => op.fields.Projet_Parent_le_cas_echeant_ !== undefined);
      assertEqual(ops.length, 2); assertDeepEqual(ops.map(op => op.id).sort(), [3, 4]);
      ops.forEach(op => { assertEqual(op.fields.Projet_Parent_le_cas_echeant_, 1); assertEqual(op.before.Projet_Parent_le_cas_echeant_, 0); assertEqual(op.entry, row.entry.key); });
      assertEqual(table.plan.counts.rattaches, 2); assertEqual(table.plan.counts.typesQualifies, 0);
      assertEqual(row.state, 'mod'); assertTrue(row.structOnly, 'le seul changement est le rattachement');
    });

    it('décocher une ligne : elle n\'est pas écrite, l\'autre l\'est ; le brouillon (edits) le retient', function () {
      const edits = new Map([[R().offKey(build({ projets: fabLab() }).row.key, 3), 'off']]);
      const { table, row } = build({ projets: fabLab(), edits });
      assertDeepEqual(updates(table).map(op => op.id), [4]);
      assertEqual(row.rattach.lines.find(line => line.id === 3).checked, false);
      assertEqual(row.rattach.pending, 1);
    });

    it('tout décocher : plus rien à écrire, la ligne reste « à rattacher » (le projet n\'est pas à régler pour autant)', function () {
      const key = build({ projets: fabLab() }).row.key;
      const { table, row } = build({ projets: fabLab(), edits: new Map([[R().offKey(key, 3), 'off'], [R().offKey(key, 4), 'off']]) });
      assertEqual(updates(table).length, 0); assertEqual(row.rattach.pending, 0); assertEqual(row.rattach.toAttach, 2);
      assertEqual(row.state, 'same'); assertEqual(table.plan.counts.rattaches, 0);
    });

    it('une ligne déjà rattachée à un autre projet n\'est jamais touchée : « rattachée ailleurs », rien n\'est écrit pour elle', function () {
      const projets = [projet(1, FAB), projet(5, 'Autre dossier', { Ligne_OPE: ['L'] }), projet(3, 'Poste technicien 1', { Projet_Parent_le_cas_echeant_: 5 })];
      const { table, row } = build({ projets });
      assertDeepEqual(roles(row), [[1, 'chief'], [3, 'elsewhere']]);
      assertEqual(updates(table).length, 0);
    });

    it('le projet de l\'export relié à la main à une ligne qui ne porte pas l\'OPE : le porteur de l\'OPE n\'est pas proposé au rattachement, l\'OPE reste « prise par un autre projet »', function () {
      const projets = [projet(1, FAB, { Ligne_OPE: ['L'] }), projet(3, 'Poste technicien 1'), projet(4, 'Poste technicien 2')];
      const key = build({ projets }).entries[0].key;
      const { row, table } = build({ projets, decisions: new Map([[key, { mode: 'project', projectId: 1, confirmed: true }]]) });
      assertEqual(row.target.id, 1); assertEqual(row.rattach, null, 'aucune proposition : le chef de file ne porte pas l\'OPE');
      assertEqual(row.lines[0].state, 'bad', 'conflit d\'OPE conservé, à trancher comme avant'); assertEqual(updates(table).length, 0);
    });

    it('un projet sans autre ligne ne reçoit aucun bloc : rien ne change pour les projets simples', function () {
      const { row, table } = build({ projets: [projet(1, FAB)] });
      assertEqual(row.rattach, null); assertEqual(updates(table).length, 0);
    });

    it('une ligne de même nom que le chef de file et de Type « Projet » est à qualifier : jamais écrite, anomalie, tant que rien n\'est choisi', function () {
      const projets = [projet(1, FAB), projet(2, FAB, { Projet_Parent_le_cas_echeant_: 1 })];
      const first = build({ projets });
      assertDeepEqual(roles(first.row), [[1, 'chief'], [2, 'qualify']]);
      assertEqual(first.row.rattach.todo, 1); assertEqual(first.row.rattach.pending, 0);
      assertEqual(updates(first.table).length, 0, 'ni réattribution ni prolongation devinée');
      assertTrue(first.row.anomalies > 0, 'le projet est « à régler »');
      const chosen = build({ projets, edits: new Map([[R().natKey(first.row.key, 2), 'prolongation']]) });
      assertEqual(chosen.row.rattach.todo, 0);
      const op = updates(chosen.table)[0];
      assertEqual(op.id, 2); assertEqual(op.fields.Type_projet, 'prolongation'); assertEqual(op.before.Type_projet, 'Projet');
      assertEqual(op.fields.Projet_Parent_le_cas_echeant_, undefined, 'le parent est déjà là : seul le Type s\'écrit');
      assertEqual(chosen.table.plan.counts.typesQualifies, 1); assertEqual(chosen.table.plan.counts.rattaches, 0);
    });

    it('le Type écrit reprend la valeur du Choice de Grist (accents, majuscules)', function () {
      const projets = [projet(1, FAB), projet(2, FAB, { Projet_Parent_le_cas_echeant_: 1 })];
      const first = build({ projets });
      const { table } = build({ projets, edits: new Map([[R().natKey(first.row.key, 2), 'reattribution']]) });
      assertEqual(updates(table)[0].fields.Type_projet, 'reattribution');
    });

    it('colonne « Projet parent » calculée par une formule : rien n\'est écrit, la ligne dit pourquoi', function () {
      const { table, row } = build({ projets: fabLab(), isFormula: (t, col) => t === 'Projets' && col === 'Projet_Parent_le_cas_echeant_' });
      assertEqual(updates(table).length, 0);
      row.rattach.lines.filter(line => line.role === 'toAttach').forEach(line => assertIncludes(line.blocked, 'Projet parent'));
      assertEqual(row.rattach.toAttach, 0, 'les lignes bloquées ne comptent pas comme « à rattacher »');
    });

    it('colonne Type absente : la ligne à qualifier est bloquée avec la raison, rien n\'est écrit', function () {
      const projets = fabLab().concat([projet(5, FAB, { Projet_Parent_le_cas_echeant_: 1 })]);
      const noType = projets.map(p => { const copy = Object.assign({}, p); delete copy.Type_projet; return copy; });
      const { row, table } = build({ projets: noType, hasColumn: (t, c) => !(t === 'Projets' && c === 'Type_projet') });
      const qualify = row.rattach.lines.find(line => line.id === 5);
      assertEqual(qualify.role, 'qualify'); assertIncludes(qualify.blocked, 'Type'); assertEqual(row.rattach.todo, 0, 'une ligne bloquée n\'est pas une décision à prendre');
      assertEqual(updates(table).filter(op => op.fields.Type_projet !== undefined).length, 0);
    });

    it('les OPE partagées (RH) ne servent pas à regrouper : deux racines qui partagent une OPE RH restent des racines', function () {
      const rhLignes = [{ id: 1, N_OPE: OPE, installe_chez: 1, Type_ligne_OPE: 'RH' }];
      const rows = journal().map(row => Object.assign({ id: 1 }, row));
      const lines = L().latestVersions(rows).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
      const ctx = L().buildContext({ projets: fabLab(), lignes: rhLignes, programmes: PROGRAMMES, structures: STRUCTURES });
      const match = L().matchEntry(grouped.entries[0], ctx);
      assertTrue(match.status !== 'sure' || !match.family, 'une OPE RH ne désigne pas un chef de file de famille');
    });
  });

  describe('Import — rattachements : dans le tableau de review', function () {
    it('le bouton « N lignes · N à rattacher » est sous le nom, le bloc est ouvert d\'office, une ligne par projet de Grist', withClean(async function () {
      await setup();
      const toggle = document.querySelector('[data-ih-ra-toggle]');
      assertTrue(!!toggle, 'bouton sous le nom du projet');
      assertIncludes(toggle.textContent, '4 lignes'); assertIncludes(toggle.getAttribute('aria-label'), 'dans Grist'); assertIncludes(toggle.textContent, '2 à rattacher');
      assertEqual(toggle.getAttribute('aria-expanded'), 'true');
      assertEqual(document.querySelectorAll('.ih-ra-line').length, 4);
      assertIncludes(lineEl(1).textContent, 'chef de file'); assertIncludes(lineEl(2).textContent, 'déjà rattachée');
      assertTrue(lineEl(3).querySelector('[data-ih-ra-on]').checked); assertTrue(lineEl(4).querySelector('[data-ih-ra-on]').checked);
      assertEqual(document.querySelectorAll('.ih-ra-tr').length, 1, 'un seul bloc, pas de ligne en plus');
    }));

    it('plier et déplier : le bloc disparaît du tableau, le bouton le dit, et le choix est retenu', withClean(async function () {
      await setup();
      click(document.querySelector('[data-ih-ra-toggle]'));
      assertEqual(block(), null); assertEqual(document.querySelector('[data-ih-ra-toggle]').getAttribute('aria-expanded'), 'false');
      click(document.querySelector('[data-ih-ra-toggle]'));
      assertTrue(!!block());
      // Point 20 (07/12/2026) : les lignes de Grist montrent le titre complet du projet ; l'en-tête du bloc le dit (jamais « Projet » ni « Nom »).
      assertDeepEqual(Array.from(block().querySelectorAll('.ih-ra-cols span')).map(el => el.textContent.trim()).filter(Boolean), ['Titre complet', 'Type', 'Rattachement', 'OPE']);
    }));

    it('le statut du projet dit « Rattachement » (et le N° OPE du chef de file), la puce Rattachements le compte et le filtre', withClean(async function () {
      await setup();
      const tr = document.querySelector('tr[data-ih-entry]');
      assertIncludes(tr.querySelector('td.s1').textContent, 'Rattachement');
      assertIncludes(tr.querySelector('td.s1').textContent, '2 rattachements à écrire');
      assertEqual(chipCount('rat'), 1);
      click(document.querySelector('[data-ih-filter="rat"]'));
      assertEqual(document.querySelectorAll('tr[data-ih-entry]').length, 1);
      assertIncludes(document.querySelector('.ih-tally').textContent, 'à écrire');
    }));

    it('décocher une ligne dans le bloc : le compte du statut baisse ; Ctrl+Z la recoche ; « Tout décocher » puis « Tout cocher »', withClean(async function () {
      await setup();
      const box = lineEl(3).querySelector('[data-ih-ra-on]');
      box.checked = false; change(box);
      assertEqual(lineEl(3).querySelector('[data-ih-ra-on]').checked, false);
      assertIncludes(document.querySelector('tr[data-ih-entry] td.s1').textContent, '1 rattachement à écrire');
      assertEqual(P().state.table.plan.counts.rattaches, 1);
      P().stepHistory('undo');
      assertTrue(lineEl(3).querySelector('[data-ih-ra-on]').checked, 'Ctrl+Z rend la case');
      click(document.querySelector('[data-ih-ra-all]'));
      assertEqual(document.querySelectorAll('[data-ih-ra-on]:checked').length, 0);
      assertEqual(P().state.table.plan.counts.rattaches, 0);
      assertTrue(!!block(), 'tout décocher ne fait pas disparaître le projet de la liste : on peut recocher');
      click(document.querySelector('[data-ih-ra-all]'));
      assertEqual(document.querySelectorAll('[data-ih-ra-on]:checked').length, 2);
    }));

    it('une ligne à qualifier : la liste « À choisir… » demande la nature, le projet est « à régler » tant que rien n\'est choisi', withClean(async function () {
      await setup([projet(1, FAB), projet(2, FAB, { Projet_Parent_le_cas_echeant_: 1 })]);
      const select = lineEl(2).querySelector('[data-ih-ra-nat]');
      assertTrue(!!select); assertEqual(select.value, '');
      assertIncludes(lineEl(2).textContent, 'réattribution ou prolongation');
      assertTrue(P().state.table.rows[0].anomalies > 0);
      change(lineEl(2).querySelector('[data-ih-ra-nat]'), 'reattribution');
      assertEqual(lineEl(2).querySelector('[data-ih-ra-nat]').value, 'reattribution');
      assertEqual(P().state.table.rows[0].rattach.todo, 0); assertEqual(P().state.table.plan.counts.typesQualifies, 1);
    }));

    it('choisir un autre chef de file : le projet de l\'export est relié à cette ligne, les autres lui sont rattachées', withClean(async function () {
      await setup();
      const radio = lineEl(3).querySelector('[data-ih-ra-chief]');
      radio.checked = true; change(radio);
      const row = P().state.table.rows[0];
      assertEqual(row.target.id, 3); assertEqual(row.rattach.chiefId, 3);
    }));

    it('la fenêtre « Écrire » compte les lignes rattachées et dit que c\'est la colonne Projet parent', withClean(async function () {
      await setup();
      assertIncludes(document.querySelector('.ih-tally').textContent, 'à écrire');
      click(document.getElementById('ih-write-open'));
      assertIncludes(document.getElementById('ih-write-modal').textContent, '2 lignes rattachées à leur projet');
      assertIncludes(document.getElementById('ih-write-modal').textContent, 'Projet parent');
    }));

    it('écrire : les deux postes reçoivent leur Projet parent dans Grist, rien d\'autre n\'est touché ; au relancement du même export il n\'y a plus rien à rattacher', withClean(async function () {
      await setup();
      click(document.getElementById('ih-write-open')); const box = document.getElementById('ih-ack'); box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); click(document.getElementById('ih-write'));
      await waitFor(() => document.querySelector('.ih-banner'), 'résultat de l\'écriture');
      const projets = await CoreGrist.getTable('Projets');
      assertEqual(projets.find(p => p.id === 3).Projet_Parent_le_cas_echeant_, 1); assertEqual(projets.find(p => p.id === 4).Projet_Parent_le_cas_echeant_, 1);
      assertEqual(projets.find(p => p.id === 1).Projet_Parent_le_cas_echeant_ || 0, 0, 'le chef de file n\'a pas de parent'); assertEqual(projets.find(p => p.id === 2).Projet_Parent_le_cas_echeant_, 1);
      P().resetState(); await P().open();
      const row = P().state.table.rows[0];
      assertEqual(row.rattach.pending, 0); assertEqual(row.rattach.toAttach, 0); assertEqual(row.state, 'same');
      assertEqual(document.querySelector('[data-ih-filter="rat"]'), null, 'plus de puce Rattachements : tout est rattaché');
    }));

    it('annuler le lot : les deux lignes retrouvent leur valeur d\'avant (aucun parent), et rien n\'est défait si la ligne a changé depuis', async function () {
      const { table } = build({ projets: fabLab() });
      const written = [], journalRows = [];
      const result = await L().execute(table.plan, { apply: async actions => { written.push(...actions); return actions.map((a, i) => 100 + i); }, addJournal: async rows => { journalRows.push(...rows); }, now: () => new Date(Date.UTC(2026, 11, 4, 15)) });
      assertEqual(result.error, null);
      const updated = written.filter(a => a[0] === 'UpdateRecord' && a[1] === 'Projets');
      assertDeepEqual(updated.map(a => a[2]).sort(), [3, 4]);
      updated.forEach(a => assertEqual(a[3].Projet_Parent_le_cas_echeant_, 1));
      const nowProjects = fabLab().map(p => updated.some(a => a[2] === p.id) ? Object.assign({}, p, { Projet_Parent_le_cas_echeant_: 1 }) : p);
      const journalWithIds = journalRows.map((r, i) => Object.assign({ id: i + 1 }, r));
      const undo = L().planUndo(journalWithIds, result.lot, { Projets: nowProjects, Lignes_OPE: lignes() });
      assertEqual(undo.skipped.length, 0, JSON.stringify(undo.skipped));
      const back = undo.actions.filter(a => a[0] === 'UpdateRecord' && a[1] === 'Projets');
      assertDeepEqual(back.map(a => a[2]).sort(), [3, 4]);
      back.forEach(a => assertEqual(a[3].Projet_Parent_le_cas_echeant_, 0));
      const edited = nowProjects.map(p => p.id === 3 ? Object.assign({}, p, { Projet_Parent_le_cas_echeant_: 2 }) : p);
      const partial = L().planUndo(journalWithIds, result.lot, { Projets: edited, Lignes_OPE: lignes() });
      assertDeepEqual(partial.actions.filter(a => a[1] === 'Projets').map(a => a[2]), [4]); assertEqual(partial.skipped[0].why, 'modifiée depuis l\'import');
    });
  });
  // « Sans dossier » : les lignes de Grist que l'export ne cite pas et que rien ne rattache.
  describe('Import — rattachements : le bloc « Sans dossier »', function () {
    const NO_OPE = { Ligne_OPE: ['L'] };
    // Le dossier « Fab Lab Coh@bit » (porte l'OPE de l'export, déjà rattaché) + des lignes sans OPE : une réattribution de même nom, un poste d'ingénierie, un projet ordinaire hors UB Invest,
    // une prolongation qui a déjà son parent.
    const withOrphans = (extra = []) => [
      projet(1, FAB), projet(2, FAB + ' Emploi Etudiant', { Projet_Parent_le_cas_echeant_: 1 }),
      projet(5, FAB, Object.assign({ Type_projet: 'reattribution' }, NO_OPE)), projet(6, 'Technicien laboratoire', Object.assign({ Type_projet: 'Ingenierie_creation' }, NO_OPE)),
      projet(7, 'Projet hors UB Invest', NO_OPE), projet(8, 'Prolongation rattachée', Object.assign({ Type_projet: 'prolongation', Projet_Parent_le_cas_echeant_: 1 }, NO_OPE))
    ].concat(extra);
    const orphans = (projets, edits) => build({ projets, edits }).table.orphans;

    it('un poste, une réattribution ou une prolongation sans OPE ni parent sont en tête ; les autres Types sans OPE ni parent suivent à part (ratisser large) ; une ligne déjà rattachée ou qui porte une OPE n\'y est jamais', function () {
      const info = orphans(withOrphans());
      assertDeepEqual(info.main.map(line => line.id), [5, 6]); assertDeepEqual(info.more.map(line => line.id), [7], 'le projet ordinaire sans OPE est dans la liste « autres lignes »');
      assertDeepEqual(info.lines.map(line => line.id), [5, 6, 7]);
      assertDeepEqual(info.dossiers.map(item => item.id), [1], 'les dossiers proposés : les projets sans parent qui portent une OPE');
    });

    it('même nom qu\'un seul dossier : proposé d\'office (jamais écrit sans « Écrire ») ; sinon rien n\'est deviné ; le choix de l\'utilisateur et « laisser sans dossier » priment', function () {
      const line = (info, id) => info.lines.find(item => item.id === id);
      const first = orphans(withOrphans());
      assertEqual(line(first, 5).pickId, 1); assertTrue(line(first, 5).suggested, 'la réattribution se rattache à la ligne qu\'elle modifie');
      assertEqual(line(first, 6).pickId, 0, 'un poste sans nom commun : à choisir'); assertEqual(first.todo, 1); assertEqual(first.pending, 1);
      const set = orphans(withOrphans([projet(9, 'Autre dossier')]), new Map([[R().orphanKey(6), '9']]));
      assertEqual(line(set, 6).pickId, 9); assertEqual(line(set, 6).suggested, false); assertEqual(set.pending, 2);
      const declined = orphans(withOrphans(), new Map([[R().orphanKey(5), 'none']]));
      assertEqual(line(declined, 5).pickId, 0); assertTrue(line(declined, 5).declined); assertEqual(declined.pending, 0);
      const twins = orphans(withOrphans([projet(9, FAB)]));
      assertEqual(line(twins, 5).pickId, 0, 'deux dossiers de ce nom : rien n\'est deviné');
      const wrong = orphans(withOrphans(), new Map([[R().orphanKey(6), '77']]));
      assertEqual(line(wrong, 6).pickId, 0, 'un choix qui n\'est pas un dossier est ignoré');
    });

    it('une ligne d\'un autre Type (« Projet ») sans OPE ni parent : jamais proposée d\'office même si elle porte le nom d\'un dossier, mais rattachable au choix', function () {
      const twin = projet(9, FAB + ' bis', NO_OPE), same = projet(10, FAB, NO_OPE);
      const info = orphans(withOrphans([twin, same]));
      const line = id => info.more.find(item => item.id === id);
      assertEqual(line(10).pickId, 0); assertEqual(line(10).suggested, false, 'pas de proposition pour une ligne de Type Projet');
      const { table } = build({ projets: withOrphans([twin, same]), edits: new Map([[R().orphanKey(9), '1']]) });
      assertDeepEqual(updates(table).filter(op => op.id === 9).map(op => op.fields.Projet_Parent_le_cas_echeant_), [1]);
      assertEqual(table.orphans.todo, 1, 'seuls les postes / dérivés sans choix comptent comme « à choisir »');
    });

    it('le plan écrit Projet parent pour chaque ligne rattachée, avec sa valeur d\'avant, sans projet de l\'export derrière ; une colonne calculée par une formule n\'est pas écrite', function () {
      const { table } = build({ projets: withOrphans(), edits: new Map([[R().orphanKey(6), '1']]) });
      const ops = updates(table).filter(op => op.id === 5 || op.id === 6);
      assertDeepEqual(ops.map(op => op.id).sort(), [5, 6]);
      ops.forEach(op => { assertEqual(op.fields.Projet_Parent_le_cas_echeant_, 1); assertEqual(op.before.Projet_Parent_le_cas_echeant_, 0); assertEqual(op.entry, undefined); });
      assertEqual(table.plan.counts.rattaches, 2);
      const blocked = build({ projets: withOrphans(), isFormula: (t, col) => t === 'Projets' && col === 'Projet_Parent_le_cas_echeant_' });
      assertEqual(updates(blocked.table).length, 0); assertIncludes(blocked.table.orphans.lines[0].blocked, 'Projet parent'); assertEqual(blocked.table.orphans.todo, 0);
    });

    it('le bloc est sous le tableau (puces Tous et Rattachements), il compte dans la puce, se plie, et la recherche le filtre', withClean(async function () {
      await setup(withOrphans());
      const box = () => document.querySelector('[data-ih-ra-orphans]');
      assertTrue(!!box()); assertIncludes(box().textContent, '2 lignes que l\'export ne cite pas');
      assertDeepEqual(Array.from(box().querySelectorAll('.ih-ra-cols span')).map(el => el.textContent.trim()).filter(Boolean), ['Titre complet', 'Type', 'Rattacher à'], 'l\'en-tête de la liste dit que la première colonne est le titre complet');
      assertEqual(box().querySelectorAll('[data-ih-ra-orph-line]').length, 2);
      assertEqual(chipCount('rat'), 2, 'la puce Rattachements compte les lignes « Sans dossier »');
      click(document.querySelector('[data-ih-ra-orph-toggle]'));
      assertEqual(box().querySelectorAll('[data-ih-ra-orph-line]').length, 0); click(document.querySelector('[data-ih-ra-orph-toggle]'));
      assertEqual(box().querySelectorAll('[data-ih-ra-orph-line]').length, 2);
      P().state.search = 'technicien'; P().render();
      assertDeepEqual(Array.from(box().querySelectorAll('.ih-ra-nm')).map(el => el.textContent), ['Technicien laboratoire']);
      P().state.search = ''; click(document.querySelector('[data-ih-filter="mod"]'));
      assertEqual(box(), null, 'les autres puces ne montrent pas le bloc');
    }));

    it('les autres lignes sans OPE ni parent (tous Types) sont dans une liste repliée : « Voir aussi », ouverte par la recherche ; la puce ne les compte pas', withClean(async function () {
      await setup(withOrphans());
      const lines = () => Array.from(document.querySelectorAll('[data-ih-ra-orph-line]')).map(el => Number(el.getAttribute('data-ih-ra-orph-line')));
      assertDeepEqual(lines(), [5, 6]); assertEqual(chipCount('rat'), 2);
      const toggle = document.querySelector('[data-ih-ra-more-toggle]');
      assertIncludes(toggle.textContent, 'Voir aussi 1 autre ligne sans OPE ni parent');
      click(toggle); assertDeepEqual(lines(), [5, 6, 7]); assertIncludes(document.querySelector('[data-ih-ra-more-toggle]').textContent, 'Masquer');
      click(document.querySelector('[data-ih-ra-more-toggle]')); assertDeepEqual(lines(), [5, 6]);
      P().state.search = 'hors UB'; P().render();
      assertDeepEqual(lines(), [7], 'la recherche ouvre la liste et retrouve la ligne');
    }));

    it('choisir un dossier : le compte et le plan suivent, Ctrl+Z défait le choix ; « Laisser sans dossier » refuse la proposition', withClean(async function () {
      await setup(withOrphans());
      const pick = id => document.querySelector(`[data-ih-ra-orphan="${id}"]`);
      assertEqual(pick(5).value, '1'); assertEqual(P().state.table.plan.counts.rattaches, 1, 'seule la proposition même nom');
      pick(6).value = '1'; change(pick(6));
      assertEqual(P().state.table.plan.counts.rattaches, 2); assertEqual(pick(6).value, '1');
      P().stepHistory('undo');
      assertEqual(P().state.table.plan.counts.rattaches, 1); assertEqual(pick(6).value, '', 'le choix est défait');
      pick(5).value = 'none'; change(pick(5));
      assertEqual(P().state.table.plan.counts.rattaches, 0); assertIncludes(document.querySelector('[data-ih-ra-orph-line="5"]').textContent, 'Laissé sans dossier');
    }));

    it('une longue liste de dossiers a son champ de recherche (composant commun)', withClean(async function () {
      const many = Array.from({ length: 12 }, (_, i) => projet(20 + i, 'Dossier ' + (i + 1), { Ligne_OPE: ['L', 1] }));
      await setup(withOrphans(many));
      assertTrue(!!document.querySelector('[data-ih-ra-orphans] .ih-ss'), 'champ de recherche ajouté au-dessus de la liste');
    }));

    // Mise en page réelle (CSS injecté, comme les autres suites de mise en page) : la liste de recherche des dossiers (composant commun) s'ouvre par-dessus, en entier, dans la carte et la fenêtre.
    async function withLayout(fn, width = 1200) {
      const styles = [];
      for (const href of ['../style.css', '../css/import-historique.css', '../css/import-rattachements.css', '../css/date-input.css']) {
        const style = document.createElement('style');
        style.textContent = await (await fetch(href, { cache: 'no-store' })).text();
        document.head.appendChild(style); styles.push(style);
      }
      const host = document.getElementById('app-dom'), before = host.getAttribute('style'), view = document.getElementById('view-import-historique');
      host.style.cssText = `display:block;position:absolute;left:0;top:0;width:${width}px`;
      view.classList.remove('hidden'); view.style.display = 'block';
      try { await fn(); } finally {
        view.style.display = ''; view.classList.add('hidden');
        if (before == null) host.removeAttribute('style'); else host.setAttribute('style', before);
        styles.forEach(style => style.remove());
      }
    }

    it('la liste de recherche des dossiers s\'ouvre par-dessus : champ dans la carte, liste entière (plusieurs options visibles), sans couper la carte ni déborder à droite', withClean(async function () {
      const many = Array.from({ length: 30 }, (_, i) => projet(20 + i, 'Dossier numéro ' + (i + 1), { Ligne_OPE: ['L', 1] }));
      for (const width of [1200, 1500]) {
        await setup(withOrphans(many)); // page neuve à chaque largeur : la liste est refermée
        await withLayout(async () => {
          const orphans = document.querySelector('[data-ih-ra-orphans]'), line = document.querySelector('[data-ih-ra-orph-line="6"]'), input = line.querySelector('.ih-ss-input'), list = line.querySelector('select.ih-ss-list');
          assertTrue(!!input && !!list, 'le composant de recherche est en place');
          const card = line.getBoundingClientRect(), field = input.getBoundingClientRect();
          assertTrue(field.right <= card.right + 1 && field.left >= card.left, `le champ reste dans sa carte (${Math.round(field.left)}–${Math.round(field.right)} pour ${Math.round(card.left)}–${Math.round(card.right)}) à ${width} px`);
          assertEqual(getComputedStyle(list).display, 'none', 'liste fermée tant qu\'on n\'y touche pas');
          click(input);
          assertEqual(getComputedStyle(list).display, 'block', 'un clic dans le champ ouvre la liste');
          assertEqual(getComputedStyle(list).position, 'absolute', 'elle flotte par-dessus au lieu de pousser ou d\'être coupée par la carte');
          const open = list.getBoundingClientRect(), option = list.querySelector('option:not([disabled])').getBoundingClientRect(), fieldNow = input.getBoundingClientRect(); // la page a pu défiler pour montrer la liste : on mesure de nouveau
          assertTrue(open.height >= option.height * 5, `au moins 5 options visibles (liste de ${Math.round(open.height)} px pour des options de ${Math.round(option.height)} px)`);
          assertTrue(open.left >= fieldNow.left - 1 && open.right <= orphans.getBoundingClientRect().right + 1, 'la liste ne déborde pas de la section à droite');
          assertTrue(open.top >= fieldNow.bottom - 1, `elle s'ouvre sous le champ (liste ${Math.round(open.top)}–${Math.round(open.bottom)}, champ ${Math.round(fieldNow.top)}–${Math.round(fieldNow.bottom)})`);
          assertTrue(open.height <= option.height * 10, 'la liste reste d\'une taille raisonnable (elle défile ensuite)');
          // La carte ne grandit pas (la liste ne pousse pas les lignes suivantes) : la ligne d'en dessous garde sa place.
          const heightAfter = line.getBoundingClientRect().height;
          assertTrue(heightAfter <= card.height + 1, `la carte garde sa hauteur : la liste ne la fait pas grandir (${Math.round(card.height)} → ${Math.round(heightAfter)} px)`);
        }, width);
      }
    }));

    it('écrire : la ligne rattachée reçoit son Projet parent dans Grist ; le relancement du même export ne la propose plus ; elle est annulable avec le lot', withClean(async function () {
      await setup(withOrphans());
      click(document.getElementById('ih-write-open')); assertIncludes(document.getElementById('ih-write-modal').textContent, '1 ligne rattachée à son projet');
      const box = document.getElementById('ih-ack'); box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); click(document.getElementById('ih-write'));
      await waitFor(() => document.querySelector('.ih-banner'), 'résultat de l\'écriture');
      const projets = await CoreGrist.getTable('Projets');
      assertEqual(projets.find(p => p.id === 5).Projet_Parent_le_cas_echeant_, 1); assertEqual(projets.find(p => p.id === 6).Projet_Parent_le_cas_echeant_ || 0, 0, 'la ligne sans choix n\'est pas touchée');
      P().resetState(); await P().open();
      assertDeepEqual(P().state.table.orphans.main.map(line => line.id), [6], 'seule la ligne encore sans dossier reste');
    }));
  });
  // Doublons de Projets (point 14, 07/12/2026) — Antoine : pas de section « Doublons » dans l'import ; la pastille et « Fusionner… » sur la ligne de Grist concernée.
  describe('Import — rattachements : doublons de Projets sur les lignes de Grist', function () {
    it('deux lignes de Grist « Poste technicien 1 » (même OPE) portent chacune la pastille « Doublon » et « Fusionner… » ; les autres lignes n\'ont rien ; plus de section « Doublons »', withClean(async function () {
      window.DuplicatesUI._reset();
      const rows = fabLab().concat([projet(5, 'Poste technicien 1')]);
      const cols = { id: [], parentId: [], colId: [], type: [], isFormula: [], formula: [], visibleCol: [], label: [], widgetOptions: [], description: [] };
      Object.keys(columnar(rows)).filter(col => col !== 'id').forEach((col, at) => { cols.id.push(at + 1); cols.parentId.push(1); cols.colId.push(col); cols.type.push(col === 'Programme' ? 'Ref:Programmes' : (/^Ligne_OPE(_\d+)?$/.test(col) ? 'RefList:Lignes_OPE' : (col === 'Projet_Parent_le_cas_echeant_' ? 'Ref:Projets' : 'Text'))); cols.isFormula.push(false); cols.formula.push(''); cols.visibleCol.push(0); cols.label.push(col); cols.widgetOptions.push(''); cols.description.push(''); });
      window.__mockSetTable('_grist_Tables', { id: [1, 2], tableId: ['Projets', 'Lignes_OPE'] });
      window.__mockSetTable('_grist_Tables_column', cols);
      window.__mockSetTable('Historique_Suppressions', { id: [], Horodatage: [], Table_source: [], Motif: [], Libelle: [], Lignes: [], References: [], Modifs: [], Statut: [], Auteur: [], Annule_le: [] });
      await setup(rows);
      try {
        await waitFor(() => !!lineEl(3) && !!lineEl(3).querySelector('.dup-flag'), 'pastille « Doublon » sur la ligne #3 du bloc « Dans Grist »');
        assertTrue(!!lineEl(5).querySelector('.dup-flag'), 'la ligne jumelle aussi');
        assertEqual(norm(lineEl(3).querySelector('.dup-flag').textContent), 'Doublon');
        assertEqual(norm(lineEl(3).querySelector('.ih-ra-merge').textContent), 'Fusionner…');
        assertEqual(lineEl(1).querySelector('.dup-flag'), null, 'le chef de file n\'a pas de doublon');
        assertEqual(lineEl(4).querySelector('.dup-flag'), null, 'ni le poste 2');
        assertEqual(document.querySelector('.dup-imp'), null, 'plus de section « Doublons de projets » sous le tableau');
        assertEqual(norm(lineEl(3).querySelector('.ih-ra-dismiss').textContent), 'Pas un doublon', 'le refus est sur la ligne, à côté de « Fusionner… »');
        assertEqual(lineEl(1).querySelector('.ih-ra-dismiss'), null, 'rien sur la ligne sans doublon');
        click(lineEl(3).querySelector('.ih-ra-merge'));
        await waitFor(() => !!document.querySelector('#dup-layer .dup-dlg'), 'fenêtre de fusion');
        assertTrue(/^Fusionner (FL\d+|Poste technicien 1)$/.test(norm(document.querySelector('#dup-layer .dup-dlg h3').textContent)), norm(document.querySelector('#dup-layer .dup-dlg h3').textContent));
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      } finally { document.querySelectorAll('#dup-layer').forEach(el => el.remove()); window.DuplicatesUI._reset(); }
    }));

    it('« Pas un doublon » sur la ligne de Grist : les pastilles des deux lignes jumelles disparaissent de l\'import sans ouvrir la fenêtre, le choix est retenu (historique « écarté ») et la bulle « Annuler » les ramène', withClean(async function () {
      window.DuplicatesUI._reset();
      const rows = fabLab().concat([projet(5, 'Poste technicien 1')]);
      const cols = { id: [], parentId: [], colId: [], type: [], isFormula: [], formula: [], visibleCol: [], label: [], widgetOptions: [], description: [] };
      Object.keys(columnar(rows)).filter(col => col !== 'id').forEach((col, at) => { cols.id.push(at + 1); cols.parentId.push(1); cols.colId.push(col); cols.type.push(col === 'Programme' ? 'Ref:Programmes' : (/^Ligne_OPE(_\d+)?$/.test(col) ? 'RefList:Lignes_OPE' : (col === 'Projet_Parent_le_cas_echeant_' ? 'Ref:Projets' : 'Text'))); cols.isFormula.push(false); cols.formula.push(''); cols.visibleCol.push(0); cols.label.push(col); cols.widgetOptions.push(''); cols.description.push(''); });
      window.__mockSetTable('_grist_Tables', { id: [1, 2], tableId: ['Projets', 'Lignes_OPE'] });
      window.__mockSetTable('_grist_Tables_column', cols);
      window.__mockSetTable('Historique_Suppressions', { id: [], Horodatage: [], Table_source: [], Motif: [], Libelle: [], Lignes: [], References: [], Modifs: [], Statut: [], Auteur: [], Annule_le: [] });
      await setup(rows);
      try {
        await waitFor(() => !!lineEl(3) && !!lineEl(3).querySelector('.dup-flag') && !!lineEl(5).querySelector('.dup-flag'), 'pastilles sur les deux lignes jumelles');
        click(lineEl(3).querySelector('.ih-ra-dismiss'));
        await waitFor(() => !lineEl(3).querySelector('.dup-flag') && !lineEl(5).querySelector('.dup-flag') && !lineEl(3).querySelector('.ih-ra-dismiss'), 'plus de pastille ni de bouton, sur les deux lignes');
        assertEqual(document.querySelector('#dup-layer .dup-dlg'), null, 'aucune fenêtre');
        const history = await window.grist.docApi.fetchTable('Historique_Suppressions');
        assertEqual(history.Motif.join(','), 'écarté');
        assertEqual(JSON.parse(history.Modifs[0]).ids.slice().sort((a, b) => a - b).join(','), '3,5', 'pour ce groupe de lignes');
        click(document.querySelector('#dup-layer [data-dup-undo]'));
        await waitFor(() => !!lineEl(3).querySelector('.dup-flag') && !!lineEl(5).querySelector('.dup-flag'), '« Annuler » ramène les pastilles');
      } finally { document.querySelectorAll('#dup-layer').forEach(el => el.remove()); window.DuplicatesUI._reset(); }
    }));
  });
  // Test final de la chaîne (Antoine, 04/12 : « je vais relancer un export complet UB Invest ») : une fois la structure propre, relancer l'export complet n'écrit que ce qui a changé.
  describe('Import — rattachements : export complet relancé sur une structure propre', function () {
    const clean = () => fabLab().map(p => (p.id === 3 || p.id === 4 ? Object.assign({}, p, { Projet_Parent_le_cas_echeant_: 1, Type_projet: 'Ingenierie_creation' }) : p));
    const ligneAJour = (extra = {}) => [Object.assign({ id: 1, N_OPE: OPE, installe_chez: 1, Type_ligne_OPE: 'Projet', Montant_attribue: 90000, totalCPConsomme: 1000, Date_fin_OPE: UTC(2027, 12, 31), Date_ouverture_OPE: UTC(2023, 1, 1) }, extra)];
    const rerun = ({ consomme = 1000, projets = clean(), ligne = ligneAJour() } = {}) => {
      // L'ancien lot, puis l'export complet relancé (nouveau lot, mêmes lignes) : seule la dernière version de chaque ligne compte.
      const old = Object.assign({}, journal()[0], { id: 1, Lot: '2026-11-20T09:00:00Z', Consomme_CP: 1000 });
      const again = Object.assign({}, journal()[0], { id: 2, Lot: '2026-12-05T09:00:00Z', Consomme_CP: consomme });
      const lines = L().latestVersions([old, again]).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
      const ctx = L().buildContext({ projets, lignes: ligne, programmes: PROGRAMMES, structures: STRUCTURES, withAmounts: true });
      const matches = new Map(grouped.entries.map(entry => [entry.key, L().matchEntry(entry, ctx)]));
      return L().buildTable({ entries: grouped.entries, matches, decisions: new Map(), edits: new Map(), ctx, now: NOW });
    };

    it('structure propre, rien n\'a bougé : l\'export complet relancé n\'a rien à écrire (ni parent, ni Type, ni montant)', function () {
      const table = rerun();
      assertEqual(table.plan.actionCount, 0, JSON.stringify(table.plan.phase1.concat(table.plan.phase2)));
      assertEqual(table.rows[0].state, 'same'); assertEqual(table.rows[0].rattach.pending, 0); assertEqual(table.rows[0].rattach.toAttach, 0);
      assertEqual(table.plan.counts.rattaches, 0); assertEqual(table.plan.counts.typesQualifies, 0);
    });

    it('structure propre, un consommé a changé : une seule écriture, sur la ligne OPE, et rien dans Projets (ni parent ni Type)', function () {
      const table = rerun({ consomme: 1500 });
      const writes = table.plan.phase1.concat(table.plan.phase2);
      assertEqual(writes.length, 1, JSON.stringify(writes));
      assertEqual(writes[0].table, 'Lignes_OPE'); assertEqual(writes[0].fields.totalCPConsomme, 1500); assertEqual(writes[0].before.totalCPConsomme, 1000);
      assertDeepEqual(Object.keys(writes[0].fields).sort(), ['Date_maj_conso', 'totalCPConsomme'], 'seul le consommé (et sa date de mise à jour) est écrit');
      assertEqual(writes.filter(op => op.table === 'Projets').length, 0); assertEqual(table.plan.counts.rattaches, 0); assertEqual(table.plan.counts.typesQualifies, 0);
    });

    it('structure encore à nettoyer : l\'export complet ne propose que les rattachements, jamais de projet « nouveau » pour une ligne de Grist déjà là', function () {
      const table = rerun({ projets: fabLab() });
      assertEqual(table.rows.length, 1, 'un seul projet d\'export : les lignes de Grist ne deviennent pas des projets nouveaux');
      assertTrue(table.plan.phase2.every(op => op.table === 'Projets' && op.kind === 'update'), 'que des mises à jour de Projets');
      assertDeepEqual(table.plan.phase2.map(op => op.id).sort(), [3, 4]); assertEqual(table.plan.counts.projetsCrees, 0);
    });
  });
})();
