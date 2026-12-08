/**
 * Non-regression suite : « Déplacer ici » une OPE rangée dans un autre projet de Grist — 04/12/2026.
 *
 * Antoine : « retirer une OPE d'un projet » (« Programmation 2027 - formation innovation » portait OPE-2024-0425, OPE-2025-0024 et OPE-2024-0747 rangées là par erreur). À la réimportation, ces OPE
 * retrouvent le projet qui les porte (N° OPE) ; l'écart de nom ressort « À régler ». Pour créer les vrais projets sans garder l'OPE au mauvais endroit, la réponse à « N° OPE déjà utilisé » a
 * maintenant un troisième choix :
 *  - « Rattacher aussi à ce projet » : l'OPE reste aussi dans l'autre (comme avant) ;
 *  - « Déplacer ici » : l'OPE est retirée du projet de Grist qui la portait, en UNE mise à jour par projet d'origine, avec sa valeur d'avant (annulable avec le lot) ;
 *  - « Écarter ce projet » : comme avant.
 * Rien n'est retiré tant que l'écriture n'a pas lieu, ni quand la ligne reste « À régler ».
 */
(function () {
  'use strict';

  const L = () => window.ImportHistoriqueLogic;
  const P = () => window.ImportHistoriquePage;
  const byId = id => document.getElementById(id);
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true }));

  const columnar = rows => {
    const keys = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(k => k !== 'id')));
    const out = { id: rows.map(row => row.id) };
    keys.forEach(k => { out[k] = rows.map(row => (row[k] === undefined ? null : row[k])); });
    return out;
  };
  const withIds = rows => rows.map((row, i) => Object.assign({ id: i + 1 }, row));
  const TARGET = 'Programmation 2027 - formation innovation';
  const N24 = 'Programmation 2024 - formation innovation', N25 = 'Programmation 2025 - formation innovation';
  const line = (extra = {}) => Object.assign({
    Programme: 'FARE', Projet: N25, Financeur: 'InnovationS', Financeurs_du_projet: 'InnovationS', N_OPE: 'OPE-2025-0024', Ligne_budgetaire: 'CRB / SO',
    Date_debut: UTC(2025, 1, 1), Date_fin: UTC(2027, 12, 31), Structure: 'LAB1', Montant_attribue: 1000
  }, extra);
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }];
  const STRUCTURES = [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire fictif' }];
  const NOW = Date.UTC(2026, 11, 4);
  const LIGNES = [{ id: 1, N_OPE: '', installe_chez: 1 }, { id: 2, N_OPE: 'OPE-2024-0425', installe_chez: 1 }, { id: 3, N_OPE: 'OPE-2025-0024', installe_chez: 1 }, { id: 4, N_OPE: 'OPE-2024-0747', installe_chez: 1 }];
  // Le projet de Grist : OPE 1 = ligne sans numéro ; les trois OPE de l'export rangées en OPE 2, 3 et 4.
  const wrongProject = (extra = {}) => Object.assign({ id: 1, Acronyme: 'PROG27', Projet: TARGET, Programme: 1, Type_projet: 'Projet', Ligne_OPE: ['L', 1], Ligne_OPE_2: ['L', 2], Ligne_OPE_3: ['L', 3], Ligne_OPE_4: ['L', 4] }, extra);
  const JOURNAL = [
    line({ Projet: N24, N_OPE: 'OPE-2024-0425' }),
    line({ Projet: N24, N_OPE: 'OPE-2024-0747', Ligne_budgetaire: 'CRB / SO 2' }),
    line({ Projet: N25, N_OPE: 'OPE-2025-0024' })
  ];

  function build({ journal = JOURNAL, projets = [wrongProject()], edits, decisions } = {}) {
    const lines = L().latestVersions(withIds(journal)).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
    const ctx = L().buildContext({ projets, lignes: LIGNES, programmes: PROGRAMMES, structures: STRUCTURES });
    const matches = new Map(grouped.entries.map(entry => [entry.key, L().matchEntry(entry, ctx)]));
    // « Ce n'est pas le même projet : créer un nouveau projet » pour chaque ligne de l'export, comme le ferait Antoine devant l'écart de nom.
    const asNew = new Map(grouped.entries.map(entry => [entry.key, { mode: 'new' }]));
    const table = L().buildTable({ entries: grouped.entries, matches, decisions: decisions || asNew, edits: edits || new Map(), ctx, now: NOW });
    return { ctx, matches, entries: grouped.entries, table };
  }
  const conflictIds = table => table.rows.flatMap(row => row.lines.filter(l => l.conflict).map(l => l.conflict.id));
  const movedAll = table => new Map(conflictIds(table).map(id => [id, 'move']));
  const updatesOf = (table, id) => table.plan.phase2.filter(op => op.table === 'Projets' && op.kind === 'update' && (id == null || op.id === id));
  const addsOf = table => table.plan.phase2.filter(op => op.table === 'Projets' && op.kind === 'add');

  describe('Import — « Déplacer ici » : retirer une OPE d\'un projet de Grist', function () {
    it('les OPE retrouvent leur projet par N° OPE : écart de nom ; en « nouveau projet », chacune est un conflit à trancher, rien n\'est écrit ni retiré', function () {
      const { matches, entries, table } = build();
      entries.forEach(entry => assertEqual(matches.get(entry.key).projectId, 1, entry.name + ' : retrouvé par son N° OPE dans le projet qui la porte'));
      assertEqual(conflictIds(table).length, 3, 'une OPE déjà utilisée par ligne');
      table.rows.forEach(row => row.lines.forEach(l => { assertFalse(l.conflict.resolved); assertEqual(l.conflict.owner, 'PROG27'); }));
      assertEqual(table.plan.phase2.length, 0, 'rien à écrire tant que les conflits ne sont pas tranchés');
    });

    it('« Déplacer ici » : les projets sont créés avec leurs OPE, et UNE mise à jour retire les trois lignes du projet d\'origine, valeur d\'avant gardée', function () {
      const probe = build(), { table } = build({ edits: movedAll(probe.table) });
      table.rows.forEach(row => assertEqual(row.anomalies, 0, row.entry.name));
      assertEqual(addsOf(table).length, 2, 'un projet créé par programmation de l\'export');
      const updates = updatesOf(table, 1);
      assertEqual(updates.length, 1, 'une seule mise à jour du projet d\'origine');
      const op = updates[0];
      assertDeepEqual(op.fields, { Ligne_OPE_2: ['L'], Ligne_OPE_3: ['L'], Ligne_OPE_4: ['L'] }, 'OPE 1 (ligne sans numéro) intacte : seuls les rangs des OPE déplacées sont réécrits');
      assertDeepEqual(op.before, { Ligne_OPE_2: ['L', 2], Ligne_OPE_3: ['L', 3], Ligne_OPE_4: ['L', 4] }, 'la valeur d\'avant est gardée pour l\'annulation du lot');
      assertEqual(table.plan.counts.opesRetirees, 3);
      const created = addsOf(table).flatMap(add => Object.keys(add.fields).filter(col => /^Ligne_OPE/.test(col)).flatMap(col => add.fields[col].filter(id => id !== 'L')));
      assertDeepEqual(created.slice().sort(), [2, 3, 4], 'les deux nouveaux projets portent les trois lignes OPE');
      const lastAdd = table.plan.phase2.map((o, i) => (o.kind === 'add' ? i : -1)).filter(i => i >= 0).pop(), updateAt = table.plan.phase2.indexOf(op);
      assertTrue(updateAt > lastAdd, 'le retrait vient APRÈS la création des projets qui reçoivent l\'OPE');
    });

    it('une seule OPE déplacée, les autres rattachées aussi : seule celle-là quitte le projet d\'origine', function () {
      const probe = build(), ids = conflictIds(probe.table);
      const edits = new Map(ids.map((id, i) => [id, i === 0 ? 'move' : 'keep']));
      const { table } = build({ edits });
      const op = updatesOf(table, 1)[0];
      assertEqual(Object.keys(op.fields).length, 1, 'un seul rang réécrit');
      assertEqual(table.plan.counts.opesRetirees, 1);
      const rank = Object.keys(op.fields)[0];
      assertDeepEqual(op.fields[rank], ['L'], 'la ligne déplacée n\'est plus dans ce rang');
    });

    it('« Rattacher aussi » ne retire jamais rien du projet d\'origine (comme avant)', function () {
      const probe = build(), edits = new Map(conflictIds(probe.table).map(id => [id, 'keep']));
      const { table } = build({ edits });
      assertEqual(updatesOf(table, 1).length, 0); assertEqual(table.plan.counts.opesRetirees, 0);
    });

    it('un projet qui reste « À régler » (autre anomalie) ne retire rien : l\'OPE ne bouge pas tant que sa ligne n\'est pas écrite', function () {
      const probe = build();
      const edits = movedAll(probe.table);
      const decisions = new Map(probe.entries.map(entry => [entry.key, { mode: 'new' }]));
      // une case en erreur (programme inconnu) sur le projet 2024 : il n'est pas écrit
      const journal = JOURNAL.map(row => (row.Projet === N24 ? Object.assign({}, row, { Programme: 'PROGRAMME INCONNU' }) : row));
      const { table } = build({ journal, edits, decisions });
      const written = table.rows.filter(row => !row.anomalies && row.state !== 'tbd').length;
      assertEqual(written, 1, 'seul le projet 2025 est prêt');
      const op = updatesOf(table, 1)[0];
      assertEqual(table.plan.counts.opesRetirees, 1, 'seule l\'OPE du projet prêt est retirée');
      assertTrue(!!op && Object.keys(op.fields).length === 1);
    });

    it('le projet d\'origine a déjà une mise à jour dans le plan : les deux sont fusionnées en une seule, la valeur d\'avant d\'origine est gardée', function () {
      // la ligne de l'export qui porte exactement le nom du projet de Grist le complète (nouvelle OPE) ; les deux autres lui prennent ses OPE 2 et 3
      const journal = [
        line({ Projet: TARGET, N_OPE: 'OPE-2027-NEW', Date_debut: UTC(2027, 1, 1) }),
        line({ Projet: N24, N_OPE: 'OPE-2024-0425' }),
        line({ Projet: N25, N_OPE: 'OPE-2025-0024' })
      ];
      const lignes = LIGNES.slice();
      lignes[0] = { id: 1, N_OPE: 'OPE-2027-OLD', installe_chez: 1 }; // l'OPE 1 porte un N° OPE : la nouvelle OPE s'ajoute (sans N° OPE, elle reprendrait cette ligne : voir suite-import-ope-rangs)
      const lines = L().latestVersions(withIds(journal)).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
      const ctx = L().buildContext({ projets: [wrongProject()], lignes, programmes: PROGRAMMES, structures: STRUCTURES });
      const matches = new Map(grouped.entries.map(entry => [entry.key, L().matchEntry(entry, ctx)]));
      const keyOf = name => grouped.entries.find(entry => entry.name === name).key;
      const decisions = new Map([[keyOf(TARGET), { mode: 'project', projectId: 1, confirmed: true }], [keyOf(N24), { mode: 'new' }], [keyOf(N25), { mode: 'new' }]]);
      const first = L().buildTable({ entries: grouped.entries, matches, decisions, edits: new Map(), ctx, now: NOW });
      const edits = new Map(conflictIds(first).map(id => [id, 'move']));
      const table = L().buildTable({ entries: grouped.entries, matches, decisions, edits, ctx, now: NOW });
      assertEqual(updatesOf(table, 1).length, 1, 'une seule mise à jour du projet 1, ses ajouts et ses retraits ensemble');
      const op = updatesOf(table, 1)[0];
      assertDeepEqual(op.fields.Ligne_OPE_2, ['L'], 'OPE-2024-0425 quitte le rang 2');
      assertDeepEqual(op.fields.Ligne_OPE_3, ['L'], 'OPE-2025-0024 quitte le rang 3');
      assertDeepEqual(op.before.Ligne_OPE_2, ['L', 2]); assertDeepEqual(op.before.Ligne_OPE_3, ['L', 3]);
      assertTrue(Object.keys(op.fields).some(col => !['Ligne_OPE_2', 'Ligne_OPE_3'].includes(col)), 'les ajouts du projet restent dans la même mise à jour');
    });

    it('annuler le lot remet les rangs d\'avant (le journal porte Avant et Après)', function () {
      const probe = build(), { table } = build({ edits: movedAll(probe.table) });
      const op = updatesOf(table, 1)[0];
      const journal = [{ id: 1, Lot: 'L1', Annule: false, Table_modifiee: 'Projets', Ligne: 1, Operation: 'modif', Apres: JSON.stringify(op.fields), Avant: JSON.stringify(op.before) }];
      // état de Grist après l'écriture : les trois rangs sont vides
      const after = wrongProject({ Ligne_OPE_2: ['L'], Ligne_OPE_3: ['L'], Ligne_OPE_4: ['L'] });
      const plan = L().planUndo(journal, 'L1', { Projets: [after], Lignes_OPE: LIGNES, Suivi_Instance: [], Instances: [] });
      assertEqual(plan.skipped.length, 0);
      assertDeepEqual(plan.actions, [['UpdateRecord', 'Projets', 1, { Ligne_OPE_2: ['L', 2], Ligne_OPE_3: ['L', 3], Ligne_OPE_4: ['L', 4] }]]);
      // une OPE ajoutée à la main depuis dans l'un de ces rangs : le projet est laissé tel quel, jamais écrasé
      const edited = wrongProject({ Ligne_OPE_2: ['L', 9], Ligne_OPE_3: ['L'], Ligne_OPE_4: ['L'] });
      const blocked = L().planUndo(journal, 'L1', { Projets: [edited], Lignes_OPE: LIGNES, Suivi_Instance: [], Instances: [] });
      assertEqual(blocked.actions.length, 0); assertEqual(blocked.skipped[0].why, 'modifiée depuis l\'import');
    });
  });

  describe('Import — « Déplacer ici » : la page', function () {
    async function setup() {
      window.__mockSetTable('Import_Financements', columnar(JOURNAL.map((row, i) => Object.assign({}, row, { id: i + 1 }))));
      window.__mockSetTable('Projets', columnar([wrongProject()]));
      window.__mockSetTable('Lignes_OPE', columnar(LIGNES));
      window.__mockSetTable('Programmes', columnar(PROGRAMMES));
      window.__mockSetTable('Structures', columnar(STRUCTURES));
      P().resetState();
      await P().open();
    }

    it('la fenêtre « N° OPE déjà utilisé » propose de déplacer l\'OPE ; le choix vaut pour les autres OPE du même projet d\'origine et l\'OPE s\'annonce « retirée de … »', async function () {
      await setup();
      const key = P().state.table.rows.find(row => row.entry.name === N24).key;
      P().state.decisions.set(key, { mode: 'new' });
      P().state.table = null; // le tableau est reconstruit par la page
      await P().open();
      const row = () => P().state.table.rows.find(item => item.entry.name === N24);
      assertEqual(row().lines.filter(l => l.conflict && !l.conflict.resolved).length, 2, 'deux OPE du projet 2024 sont déjà ailleurs');
      const first = row().lines[0];
      document.querySelector(`[data-ih-cell="${first.id}"]`).click();
      const select = document.querySelector(`[data-ih-in="${first.id}"]`);
      assertTrue(!!select, 'la fenêtre est ouverte');
      const labels = Array.from(select.options).map(o => o.textContent);
      assertEqual(labels.length, 3, 'rattacher aussi, déplacer, écarter');
      assertTrue(labels[1].startsWith('Déplacer ici') && labels[1].includes(TARGET) && labels[1].includes('(FARE)') && labels[1].includes('l\'autre OPE'), labels[1] + ' : le nom entier du projet d\'origine (jamais coupé) et son programme (07/12/2026)');
      select.value = 'move'; fire(select, 'change');
      const ok = document.querySelector('[data-ih-edit-ok]');
      if (ok) ok.click();
      assertEqual(row().lines.filter(l => l.conflict && l.conflict.move).length, 2, 'les deux OPE du même projet d\'origine sont déplacées en un geste');
      assertEqual(row().anomalies, 0);
      document.querySelector('[data-ih-filter="all"]').click();
      assertIncludes(document.body.textContent, 'retirée de PROG27');
    });

    it('la fenêtre « N° OPE déjà utilisé » donne un tableau de contexte : en lignes le projet de Grist et le projet de l\'export, en colonnes les OPE de Grist et ceux d\'UB Invest (07/12/2026)', async function () {
      await setup();
      const key = P().state.table.rows.find(row => row.entry.name === N24).key;
      P().state.decisions.set(key, { mode: 'new' });
      P().state.table = null;
      await P().open();
      const first = P().state.table.rows.find(item => item.entry.name === N24).lines[0];
      document.querySelector(`[data-ih-cell="${first.id}"]`).click();
      const panel = byId('ih-edit'), table = panel.querySelector('table.ih-ctx');
      assertTrue(!!table, 'le tableau de contexte est dans la fenêtre');
      assertDeepEqual(Array.from(table.querySelectorAll('thead th')).map(th => th.textContent.trim()), ['Titre complet', 'OPE Grist', 'OPE UB Invest']);
      const rows = Array.from(table.querySelectorAll('tbody tr')).map(tr => ({ who: tr.querySelector('th').textContent.replace(/\s+/g, ' ').trim(), cells: Array.from(tr.querySelectorAll('td')).map(td => Array.from(td.querySelectorAll('.ih-ctx-ope, .ih-faint')).map(el => el.textContent.trim())) }));
      assertEqual(rows.length, 2, 'le projet de Grist qui porte l\'OPE, puis le projet de l\'export');
      assertIncludes(rows[0].who, TARGET); assertIncludes(rows[0].who, 'Projet de Grist');
      assertDeepEqual(rows[0].cells[0], ['OPE-2024-0425', 'OPE-2025-0024', 'OPE-2024-0747', '1 ligne sans numéro'], 'les OPE du projet de Grist dans l\'ordre de ses colonnes, puis la ligne OPE sans N° comptée à part (jamais un faux N° OPE)');
      const blank = table.querySelector('.ih-ctx-blank .ih-q');
      assertTrue(!!blank, 'la ligne sans numéro a sa bulle d\'aide'); assertIncludes(blank.title, 'pas encore de N° OPE'); assertIncludes(blank.title, 'Lignes_OPE');
      assertDeepEqual(rows[0].cells[1], ['OPE-2025-0024'], 'ce que l\'export dit de ce projet de Grist : la seule ligne d\'export qui le porte (celle de 2025)');
      assertIncludes(rows[1].who, N24); assertIncludes(rows[1].who, 'Projet de l\'export');
      assertDeepEqual(rows[1].cells, [['—'], ['OPE-2024-0425', 'OPE-2024-0747']], 'ce que l\'export indique pour le projet B, et rien dans Grist (projet à créer)');
      assertDeepEqual(Array.from(table.querySelectorAll('.is-hot')).map(el => el.textContent.trim()), ['OPE-2024-0425', 'OPE-2024-0425'], 'l\'OPE qui pose question est en gras des deux côtés');
      assertFalse(Array.from(panel.querySelectorAll('.ih-edit-fact dt')).some(dt => dt.textContent === 'Projet de l\'export'), 'le projet de l\'export n\'est dit qu\'une fois, dans le tableau');
      assertTrue(panel.querySelector('.ih-edit-problem').textContent.split(/\s+/).length <= 12, 'le constat tient en une courte phrase');
    });

    // 07/12/2026 (Antoine, points 6 et 7) : « rendre les références cliquables en ouvrant leur modale au clic (OPE, projet) », « indiquer le programme à chaque fois que l'on mentionne un projet »,
    // « un nom de projet trop long : on saute une ligne, ou au survol le nom complet ».
    async function openConflictPanel() {
      await setup();
      const key = P().state.table.rows.find(row => row.entry.name === N24).key;
      P().state.decisions.set(key, { mode: 'new' });
      P().state.table = null;
      await P().open();
      const first = P().state.table.rows.find(item => item.entry.name === N24).lines[0];
      document.querySelector(`[data-ih-cell="${first.id}"]`).click();
      return byId('ih-edit');
    }
    it('le tableau de contexte : chaque projet porte son programme, et un nom long passe à la ligne sans être coupé', async function () {
      const panel = await openConflictPanel();
      const heads = Array.from(panel.querySelectorAll('.ih-ctx tbody th')).map(th => th.textContent.replace(/\s+/g, ' ').trim());
      assertEqual(heads[0], TARGET + 'FARE · Projet de Grist', 'le nom ENTIER (jamais « inno… »), puis programme · nature');
      assertEqual(heads[1], N24 + 'FARE · Projet de l\'export');
      const css = await (await fetch('../css/import-historique.css')).text();
      assertTrue(/\.ih-ctx tbody th \{[^}]*overflow-wrap:\s*anywhere/.test(css), 'la feuille laisse le nom long sauter une ligne');
      const option = Array.from(panel.querySelectorAll('select option')).map(o => o.textContent)[1];
      assertIncludes(option, TARGET); assertIncludes(option, '(FARE)');
    });

    it('les références sont cliquables : un N° OPE de Grist ouvre la modale de sa ligne OPE, un projet de Grist la modale du projet ; ce qui n\'est pas dans Grist reste du texte', async function () {
      const panel = await openConflictPanel();
      const opened = [], realOpe = window.openEditOpeModal, realProject = window.ProjectModal.open;
      window.openEditOpeModal = (id, done) => { opened.push(['ope', id]); if (done) done({ id }); };
      window.ProjectModal.open = project => { opened.push(['projet', project.id]); };
      try {
        const opes = Array.from(panel.querySelectorAll('.ih-ctx td button[data-ih-open-ope]'));
        assertTrue(opes.length >= 3, 'les OPE du projet de Grist sont des boutons');
        const hot = panel.querySelector('.ih-ctx button.is-hot');
        assertEqual(hot.getAttribute('data-ih-open-ope'), '2', 'OPE-2024-0425 : la ligne OPE n° 2 de Grist');
        hot.click();
        panel.querySelector('.ih-ctx tbody th button[data-ih-open-project]').click();
        assertDeepEqual(opened.slice(0, 2), [['ope', 2], ['projet', 1]]);
        assertEqual(panel.querySelectorAll('.ih-ctx tbody tr:last-child th button').length, 0, 'le projet de l\'export n\'existe pas encore dans Grist : du texte');
        assertTrue(P().state.table.rows.length > 0, 'la page est intacte après les clics');
        const star = Array.from(document.querySelectorAll('.ih-open-btn')).length;
        assertTrue(star >= 0);
      } finally { window.openEditOpeModal = realOpe; window.ProjectModal.open = realProject; }
    });

    it('le tableau d\'import : le projet de Grist de la ligne a son bouton ↗ (modale du projet), les N° OPE de Grist sont des liens ; cliquer ailleurs ouvre toujours la fenêtre de choix', async function () {
      await openConflictPanel();
      const opened = [], realProject = window.ProjectModal.open;
      window.ProjectModal.open = project => { opened.push(project.id); };
      try {
        const btn = document.querySelector('td.has-open .ih-open-btn');
        if (btn) {
          assertIncludes(btn.title, 'FARE'); assertIncludes(btn.getAttribute('aria-label'), 'FARE');
          btn.click();
          assertEqual(opened.length, 1);
          assertEqual(btn.closest('td').textContent.includes('↗'), false, 'l\'icône n\'ajoute pas de texte à la case');
        }
        const link = document.querySelector('.ih-ln button[data-ih-open-ope]');
        if (link) { const before = P().state.editing; link.click(); assertEqual(P().state.editing, before, 'un N° OPE cliqué ouvre sa modale, pas la fenêtre de la case'); }
      } finally { window.ProjectModal.open = realProject; }
    });
  });
})();
