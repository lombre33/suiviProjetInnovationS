/**
 * Non-regression suite : le type de la ligne (Projets.Type_projet) dans l'outil d'import financier — 30/11/2026.
 *
 * Antoine : « un projet pourra avoir plusieurs lignes avec le même nom, lors d'une réattribution ou d'une prolongation ; il faudra bien prendre en compte la case type partout »,
 * puis « si même nom et un doute, il peut me l'indiquer et me proposer d'indiquer si prolongation / réattribution ».
 *
 *  - une prolongation ou une réattribution est une ligne de plus du même projet, pas un doublon : à égalité de nom, c'est la ligne initiale qui est proposée (jamais fusionnée sans confirmation) ;
 *  - le type s'affiche à côté du nom partout où l'import liste ou propose des projets de Grist ;
 *  - quand Grist a déjà une ligne à ce nom, le panneau propose le type (les valeurs du Choice de Grist) ; le choix s'écrit dans Projets.Type_projet (projet créé ou ligne liée).
 */
(function () {
  'use strict';

  const L = () => window.ImportHistoriqueLogic;
  const P = () => window.ImportHistoriquePage;
  const byId = id => document.getElementById(id);
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

  const columnar = (rows, columns) => {
    const out = { id: rows.map(row => row.id) };
    columns.forEach(col => { out[col] = rows.map(row => (row[col] === undefined ? null : row[col])); });
    return out;
  };
  const toTable = rows => columnar(rows, Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(key => key !== 'id'))));
  const withIds = rows => rows.map((row, i) => Object.assign({ id: i + 1 }, row));
  const NAME = 'Projet Zeta';
  const line = (extra = {}) => Object.assign({
    Programme: 'FARE', Projet: NAME, Financeur: 'InnovationS', Financeurs_du_projet: 'InnovationS', N_OPE: 'ZETA-NOUVELLE', Ligne_budgetaire: 'CRB / SO', Date_debut: UTC(2024, 1, 1),
    Date_fin: UTC(2027, 12, 31), Structure: 'LAB1', Montant_attribue: 1000
  }, extra);
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }];
  const STRUCTURES = [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire fictif' }];
  const NOW = Date.UTC(2026, 10, 30);
  const projet = (id, type, extra = {}) => Object.assign({ id, Acronyme: 'ZETA' + id, Projet: NAME, Programme: 1, Ligne_OPE: ['L'], Type_projet: type }, extra);

  function build({ journal, projets, edits, decisions }) {
    const lines = L().latestVersions(withIds(journal)).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
    const ctx = L().buildContext({ projets, lignes: [], programmes: PROGRAMMES, structures: STRUCTURES });
    const matches = new Map(grouped.entries.map(entry => [entry.key, L().matchEntry(entry, ctx)]));
    return { ctx, matches, entries: grouped.entries, table: L().buildTable({ entries: grouped.entries, matches, decisions: decisions || new Map(), edits: edits || new Map(), ctx, now: NOW }) };
  }

  describe('Import — type de la ligne : des lignes de même nom ne sont pas des doublons', function () {
    it('le type est lu dans Projets.Type_projet : libellé lisible, « Projet » (et un type vide) n\'affichent rien, ni ne comptent comme dérivés', function () {
      const ctx = L().buildContext({ projets: [projet(1, 'Projet'), projet(2, 'prolongation'), projet(3, 'reattribution'), projet(4, 'Ingenierie_creation'), projet(5, null), projet(6, 'myphd+')], lignes: [], programmes: PROGRAMMES, structures: STRUCTURES });
      assertDeepEqual(ctx.projects.map(p => p.typeTag), ['', 'Prolongation', 'Réattribution', 'Ingénierie création', '', 'MyPhD+']);
      assertDeepEqual(ctx.projects.map(p => p.derived), [false, true, true, false, false, false], 'seules la prolongation et la réattribution sont des lignes dérivées');
      assertDeepEqual(ctx.typeChoices, L().DEFAULT_TYPE_CHOICES, 'liste de Grist inconnue : les valeurs connues');
      assertEqual(L().typeOptionLabel('Projet'), 'Projet (ligne initiale)'); assertEqual(L().typeOptionLabel('reattribution'), 'Réattribution');
    });

    it('même nom : la ligne initiale est proposée (à confirmer), la prolongation ne passe jamais devant ; les candidats portent leur type', function () {
      const prolongation = projet(2, 'prolongation'), initiale = projet(1, 'Projet');
      [[prolongation, initiale], [initiale, prolongation]].forEach(projets => {
        const { matches, entries } = build({ journal: [line()], projets });
        const m = matches.get(entries[0].key);
        assertEqual(m.status, 'maybe', 'à confirmer, jamais fusionné d\'office'); assertEqual(m.rung, 3); assertTrue(m.byType);
        assertEqual(m.projectId, 1, 'la ligne initiale, quel que soit l\'ordre dans Grist');
        assertDeepEqual(m.candidates.map(c => [c.id, c.type]), [[1, ''], [2, 'Prolongation']]);
        assertIncludes(m.reason, 'la ligne initiale est proposée'); assertIncludes(m.reason, 'Prolongation');
      });
      assertEqual(build({ journal: [line()], projets: [projet(1, null), projet(2, 'reattribution')] }).matches.values().next().value.projectId, 1, 'un type vide vaut « Projet »');
    });

    it('même nom sans ligne initiale unique : rien n\'est deviné (deux « Projet », ou que des prolongations / réattributions)', function () {
      const first = projets => { const { matches } = build({ journal: [line()], projets }); return matches.values().next().value; };
      assertEqual(first([projet(1, 'Projet'), projet(2, 'Projet')]).status, 'conflict');
      assertEqual(first([projet(1, 'reattribution'), projet(2, 'prolongation')]).status, 'conflict');
      assertEqual(first([projet(1, 'Projet'), projet(2, 'Ingenierie_creation')]).status, 'conflict', 'une ingénierie n\'est pas une ligne dérivée : deux lignes initiales possibles');
      assertDeepEqual(first([projet(1, 'Projet'), projet(2, 'Projet')]).candidates.map(c => c.id), [1, 2]);
    });

    it('un N° décision partagé (la prolongation cite la décision initiale) et le même nom : la ligne initiale est proposée', function () {
      const projets = [projet(2, 'prolongation', { prolongation_numeroDecisionInitial: 'DEC-ZETA-1' }), projet(1, 'Projet', { numero_descisions_OLD: 'DEC-ZETA-1' })];
      const { matches, entries } = build({ journal: [line({ N_decision: 'DEC-ZETA-1' })], projets });
      const m = matches.get(entries[0].key);
      assertEqual(m.rung, 2); assertEqual(m.status, 'maybe'); assertEqual(m.projectId, 1); assertTrue(m.byName && m.byType);
      assertIncludes(m.reason, 'partagé par 2 projets de même titre complet');
    });

    it('le type choisi dans le panneau s\'écrit : projet créé avec son type, ligne liée mise à jour avec l\'ancien type pour l\'annulation', function () {
      const projets = [projet(1, 'Projet'), projet(2, 'Projet')];
      const key = build({ journal: [line()], projets }).entries[0].key;
      // Créer une ligne de plus, de type prolongation.
      const created = build({ journal: [line()], projets, decisions: new Map([[key, { mode: 'new' }]]), edits: new Map([[key + '|type', 'prolongation']]) }).table;
      const add = created.plan.phase2.find(op => op.table === 'Projets' && op.kind === 'add');
      assertEqual(add.fields.Type_projet, 'prolongation'); assertEqual(created.rows[0].cells.name.typeTag, 'Prolongation', 'le type s\'affiche à côté du nom');
      assertEqual(build({ journal: [line()], projets, decisions: new Map([[key, { mode: 'new' }]]) }).table.plan.phase2.find(op => op.kind === 'add').fields.Type_projet, undefined, 'sans choix : la colonne garde son défaut');
      // Lier à une ligne de Grist et en changer le type.
      const linked = build({ journal: [line()], projets, decisions: new Map([[key, { mode: 'project', projectId: 2, confirmed: true }]]), edits: new Map([[key + '|type', 'reattribution']]) }).table;
      const update = linked.plan.phase2.find(op => op.table === 'Projets' && op.kind === 'update' && op.id === 2);
      assertEqual(update.fields.Type_projet, 'reattribution'); assertEqual(update.before.Type_projet, 'Projet'); assertEqual(linked.rows[0].state, 'mod');
      // Même type que Grist : rien à écrire pour lui.
      const same = build({ journal: [line()], projets, decisions: new Map([[key, { mode: 'project', projectId: 2, confirmed: true }]]), edits: new Map([[key + '|type', 'Projet']]) }).table;
      assertFalse(same.plan.phase2.some(op => op.fields && 'Type_projet' in op.fields), 'le type de Grist est déjà celui-là');
    });

    it('lignes de Grist au même nom : l\'export les connaît (sameName), avec leur type', function () {
      const { table } = build({ journal: [line()], projets: [projet(1, 'Projet'), projet(2, 'prolongation')] });
      assertDeepEqual(table.rows[0].sameName.map(p => [p.id, p.type]), [[1, ''], [2, 'Prolongation']]);
      assertEqual(build({ journal: [line({ Projet: 'Un tout autre projet' })], projets: [projet(1, 'Projet')] }).table.rows[0].sameName.length, 0);
    });
  });

  describe('Import — type de la ligne : la page', function () {
    async function setup(projets) {
      window.__mockSetTable('Import_Financements', toTable(withIds([line()])));
      window.__mockSetTable('Projets', toTable(projets));
      window.__mockSetTable('Lignes_OPE', toTable([{ id: 1, N_OPE: 'AUTRE', installe_chez: 0 }]));
      window.__mockSetTable('Programmes', toTable(PROGRAMMES));
      window.__mockSetTable('Structures', toTable(STRUCTURES));
      P().resetState();
      await P().open();
    }
    const row = () => P().state.table.rows[0];
    const statusCell = () => document.querySelector('tr[data-ih-entry] td.s1.st');
    const inEl = id => document.querySelector(`[data-ih-in="${id}"]`);
    const pick = (el, value) => { el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); };

    it('deux lignes « Projet » au même nom : le panneau les nomme avec leur type et propose le type de celle-ci (valeurs du Choice)', async function () {
      await setup([projet(1, 'Projet'), projet(2, 'prolongation')].map(p => Object.assign(p, { Acronyme: p.id === 1 ? 'ZETA' : 'ZETA-PRO' })));
      assertEqual(row().state, 'tbd', 'même nom : à confirmer');
      assertIncludes(statusCell().textContent, 'ligne initiale', 'la ligne initiale est la piste');
      statusCell().click();
      const status = inEl(row().key + '|status');
      assertDeepEqual(Array.from(status.options).slice(0, 2).map(o => o.textContent.replace(/\s+/g, ' ')), ['→ Projet Zeta (ZETA) · FARE', '→ Projet Zeta (ZETA-PRO) · FARE · Prolongation']);
      const type = inEl(row().key + '|type');
      assertTrue(!!type, 'le choix du type est proposé');
      assertDeepEqual(Array.from(type.options).map(o => o.textContent), ['Ne pas indiquer (pas de changement)', 'Projet (ligne initiale)', 'Ingénierie création', 'Ingénierie renouvellement', 'Réattribution', 'Prolongation', 'MyPhD+', 'Arrêt']); // la liste de repli (Choice de Grist illisible) connaît « Arret » depuis le 15/12/2026
      assertIncludes(byId('ih-edit').textContent, 'Grist a déjà des lignes au même titre complet');
    });

    it('créer la ligne comme prolongation : le type est écrit dans Projets, affiché à côté du nom, et Ctrl+Z le retire', async function () {
      await setup([projet(1, 'Projet'), projet(2, 'Projet')]);
      statusCell().click();
      pick(inEl(row().key + '|status'), 'new'); pick(inEl(row().key + '|type'), 'prolongation');
      assertEqual(P().state.edits.get(row().key + '|type'), undefined, 'rien ne s\'applique avant Valider');
      document.querySelector('[data-ih-edit-ok]').click();
      assertEqual(row().state, 'add'); assertEqual(P().state.edits.get(row().key + '|type'), 'prolongation');
      assertIncludes(document.querySelector('tr[data-ih-entry] td.c-add, tr[data-ih-entry] td.c').textContent, 'Prolongation');
      click(byId('ih-hist-undo'));
      assertEqual(P().state.edits.get(row().key + '|type'), undefined, 'Ctrl+Z défait la décision et le type ensemble');
      statusCell().click();
      pick(inEl(row().key + '|status'), 'new'); pick(inEl(row().key + '|type'), 'prolongation');
      document.querySelector('[data-ih-edit-ok]').click();
      click(byId('ih-write-open'));
      const ack = byId('ih-ack'); ack.checked = true; ack.dispatchEvent(new Event('change', { bubbles: true }));
      click(byId('ih-write'));
      await waitFor(() => document.querySelector('.ih-banner'), 'résultat de l\'écriture');
      const created = (await CoreGrist.getTable('Projets')).filter(p => p.Projet === NAME);
      assertEqual(created.length, 3, 'une ligne de plus, les deux existantes ne sont pas touchées');
      assertDeepEqual(created.map(p => p.Type_projet).sort(), ['Projet', 'Projet', 'prolongation']);
    });

    it('sans ligne de ce nom dans Grist, le type n\'est pas demandé (il ne l\'est que pour une ligne fille)', async function () {
      await setup([projet(1, 'Projet', { Projet: 'Tout autre projet', Acronyme: 'AUTRE' })]);
      statusCell().click();
      assertTrue(inEl(row().key + '|type').closest('.ih-edit-type').hidden, 'bloc du type caché');
    });
  });

  // Antoine (30/11/2026, capture du panneau Projet « Chargés de projets - formation des personnels… » rapproché à tort de « formation des personnels à l'innovation 2027 ») :
  // « l'import confond deux projets ; je veux ajouter comme dit dans l'export sans toucher au projet existant : comment faire ? »
  describe('Import — « ce n\'est pas le même projet » depuis le panneau du Projet', function () {
    const EXPORT_NAME = 'Chargés de projets - formation des personnels à l\'innovation';
    const GRIST_NAME = 'formation des personnels à l\'innovation 2027';
    async function setup() {
      window.__mockSetTable('Import_Financements', toTable(withIds([line({ Projet: EXPORT_NAME, N_OPE: 'CHARGES-1' })])));
      window.__mockSetTable('Projets', toTable([{ id: 1, Acronyme: 'FPI27', Projet: GRIST_NAME, Programme: 1, Ligne_OPE: ['L'], Type_projet: 'Projet' }]));
      window.__mockSetTable('Lignes_OPE', toTable([{ id: 1, N_OPE: 'AUTRE', installe_chez: 0 }]));
      window.__mockSetTable('Programmes', toTable(PROGRAMMES));
      window.__mockSetTable('Structures', toTable(STRUCTURES));
      P().resetState();
      await P().open();
    }
    const row = () => P().state.table.rows[0];
    const inEl = id => document.querySelector(`[data-ih-in="${id}"]`);
    const pick = (el, value) => { el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); };
    const open = id => document.querySelector(`[data-ih-cell="${id}"]`).click();
    const projects = () => CoreGrist.getTable('Projets');
    const ack = () => { const box = byId('ih-ack'); box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); };
    // Le tableau relu après l'écriture peut remplacer le bandeau « Écrit » par le message du brouillon : on attend l'écriture dans Projets elle-même.
    const writeAll = async () => { const mark = window.__TEST_CALLS__.length; click(byId('ih-write-open')); ack(); click(byId('ih-write')); await waitFor(() => window.__TEST_CALLS__.slice(mark).some(c => c.table === 'Projets' && c.type === 'AddRecord'), 'écriture du projet'); await new Promise(resolve => setTimeout(resolve, 200)); };

    it('un nom différent de Grist (écart) : la liste propose, en plus de garder Grist ou prendre l\'export, « pas le même projet : créer un nouveau projet » et « autre projet »', async function () {
      await setup();
      const name = row().cells.name;
      assertEqual(name.state, 'conf', 'départ : écart de nom sur le projet de Grist trouvé par son nom proche');
      open(name.id);
      assertDeepEqual(Array.from(inEl(name.id).options).map(o => o.value), [GRIST_NAME, EXPORT_NAME, '__new', '__child', '__other']);
      assertIncludes(inEl(name.id).options[2].textContent, 'créer un nouveau projet');
      // 01/12/2026 (Antoine : « on ne lit pas la fin de la ligne ») : une liste ouverte ne passe pas à la ligne ; aucun libellé ne dépasse ce qui tient dans le panneau, l'explication est sous la liste.
      Array.from(inEl(name.id).options).forEach(o => assertTrue(o.textContent.length <= 70, `libellé trop long pour la liste : « ${o.textContent} »`));
      assertIncludes(byId('ih-edit').querySelector('.ih-edit-listnote').textContent, 'ne modifie pas le projet de Grist');
      assertIncludes(byId('ih-edit').textContent, 'est-ce le même projet');
    });

    it('« créer un nouveau projet » : un projet est ajouté avec le nom de l\'export, le projet de Grist n\'est ni modifié ni renommé (rien ne s\'applique avant Valider)', async function () {
      await setup();
      const key = row().key, id = row().cells.name.id;
      open(id); pick(inEl(id), '__new');
      assertEqual(P().state.decisions.get(key), undefined, 'rien avant Valider');
      document.querySelector('[data-ih-edit-ok]').click();
      assertEqual(P().state.decisions.get(key).mode, 'new'); assertEqual(row().state, 'add'); assertEqual(row().cells.name.v, EXPORT_NAME, 'le nom de l\'export, pas celui de Grist');
      assertEqual(row().target, null);
      assertEqual(P().state.table.plan.phase2.filter(op => op.table === 'Projets' && op.kind === 'update').length, 0, 'aucune modification du projet existant dans le plan');
      await writeAll();
      const all = await projects();
      assertEqual(all.length, 2); assertEqual(all.find(p => p.id === 1).Projet, GRIST_NAME, 'le projet de Grist garde son nom');
      assertTrue(all.some(p => p.Projet === EXPORT_NAME), 'le projet de l\'export est créé');
      assertDeepEqual(all.find(p => p.id === 1).Ligne_OPE, ['L'], 'ses lignes OPE ne bougent pas');
    });

    it('Ctrl+Z annule la décision : le projet est de nouveau rapproché de celui de Grist', async function () {
      await setup();
      const key = row().key, id = row().cells.name.id;
      open(id); pick(inEl(id), '__new'); document.querySelector('[data-ih-edit-ok]').click();
      assertEqual(row().state, 'add');
      click(byId('ih-hist-undo'));
      assertEqual(P().state.decisions.get(key), undefined); assertEqual(row().state, 'tbd', 'de nouveau à confirmer avec la piste de Grist');
    });

    it('« autre projet » : le panneau Quel projet de Grist s\'ouvre sur la liste de tous les projets', async function () {
      await setup();
      const id = row().cells.name.id;
      open(id); pick(inEl(id), '__other'); document.querySelector('[data-ih-edit-ok]').click();
      assertEqual(P().state.decisions.get(row().key).mode, 'other');
      assertEqual(P().state.editing, row().key + '|status', 'le panneau du statut s\'ouvre');
      assertFalse(byId('ih-edit').querySelector('.ih-edit-other').hidden, 'la liste de tous les projets est visible');
    });

    it('une case sans écart (projet déjà confirmé) propose aussi « pas le même projet » en un clic, sans toucher au projet de Grist', async function () {
      await setup();
      const key = row().key;
      open(key + '|status'); pick(inEl(key + '|status'), 'p:1'); document.querySelector('[data-ih-edit-ok]').click();
      assertTrue(row().state !== 'tbd', 'rapproché');
      // La cellule Projet est toujours en écart ici : on prend l'export, ce qui la rend « sans écart » (liste remplacée par un champ).
      const id = row().cells.name.id;
      open(id); pick(inEl(id), EXPORT_NAME); document.querySelector('[data-ih-edit-ok]').click();
      open(id);
      const button = byId('ih-edit').querySelector('[data-ih-notsame="new"]');
      assertTrue(!!button, 'le bouton « Créer un nouveau projet » est là');
      button.click();
      assertEqual(row().state, 'add'); assertEqual(P().state.editing, null);
      assertEqual(P().state.table.plan.phase2.filter(op => op.kind === 'update').length, 0);
    });

    it('un projet sans projet de Grist en face (créé) ne propose pas « pas le même projet »', async function () {
      window.__mockSetTable('Import_Financements', toTable(withIds([line({ Projet: 'Un projet sans rapport', N_OPE: 'SANS-1' })])));
      window.__mockSetTable('Projets', toTable([{ id: 1, Acronyme: 'FPI27', Projet: GRIST_NAME, Programme: 1, Ligne_OPE: ['L'], Type_projet: 'Projet' }]));
      window.__mockSetTable('Lignes_OPE', toTable([{ id: 1, N_OPE: 'AUTRE', installe_chez: 0 }]));
      window.__mockSetTable('Programmes', toTable(PROGRAMMES));
      window.__mockSetTable('Structures', toTable(STRUCTURES));
      P().resetState(); await P().open();
      assertEqual(row().state, 'add');
      open(row().cells.name.id);
      assertEqual(byId('ih-edit').querySelector('[data-ih-notsame]'), null);
    });
  });

  // Antoine (30/11/2026, capture « Quel projet de Grist ? » : Fab Lab Coh@bit et « Fab Lab Coh@bit Emploi Etudiant 2026-2027 ») : « ici il faudrait pouvoir rattacher à un projet
  // parent/fils ? » ; la colonne Projet_Parent_le_cas_echeant_ (Ref:Projets) existe déjà dans son Grist : elle est utilisée, jamais créée.
  describe('Import — ligne fille : créer une prolongation / réattribution reliée à un projet parent', function () {
    async function setup(projets) {
      window.__mockSetTable('Import_Financements', toTable(withIds([line({ Projet: 'Fab Lab Coh@bit', N_OPE: 'FAB-2026' })])));
      window.__mockSetTable('Projets', toTable(projets || [
        { id: 1, Acronyme: 'Fab Lab Coh@bit', Projet: 'Fab Lab Coh@bit', Programme: 1, Ligne_OPE: ['L'], Type_projet: 'Projet', Projet_Parent_le_cas_echeant_: 0 },
        { id: 2, Acronyme: 'Fab Lab Emploi', Projet: 'Fab Lab Coh@bit', Programme: 1, Ligne_OPE: ['L'], Type_projet: 'prolongation', Projet_Parent_le_cas_echeant_: 1 }]));
      window.__mockSetTable('Lignes_OPE', toTable([{ id: 1, N_OPE: 'AUTRE', installe_chez: 0 }]));
      window.__mockSetTable('Programmes', toTable(PROGRAMMES));
      window.__mockSetTable('Structures', toTable(STRUCTURES));
      P().resetState();
      await P().open();
    }
    const row = () => P().state.table.rows[0];
    const inEl = id => document.querySelector(`[data-ih-in="${id}"]`);
    const pick = (el, value) => { el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); };
    const ok = () => document.querySelector('[data-ih-edit-ok]');
    const openStatus = () => document.querySelector(`[data-ih-cell="${row().key}|status"]`).click();

    it('le panneau propose « Créer une ligne fille… » ; le projet parent et le type n\'apparaissent qu\'une fois choisie, Valider attend les deux', async function () {
      await setup();
      openStatus();
      const key = row().key, status = inEl(key + '|status');
      assertTrue(Array.from(status.options).some(o => o.value === 'child' && /ligne fille/.test(o.textContent)));
      assertTrue(byId('ih-edit').querySelector('.ih-edit-child').hidden, 'le projet parent est caché tant que l\'option n\'est pas choisie');
      pick(status, 'child');
      assertFalse(byId('ih-edit').querySelector('.ih-edit-child').hidden, 'le projet parent apparaît');
      assertFalse(byId('ih-edit').querySelector('.ih-edit-type').hidden, 'et le type');
      assertTrue(ok().disabled, 'Valider attend le parent et le type');
      pick(inEl(key + '|parent'), '1'); assertTrue(ok().disabled, 'il manque le type');
      pick(inEl(key + '|type'), 'prolongation'); assertFalse(ok().disabled);
      assertIncludes(Array.from(inEl(key + '|parent').options).map(o => o.textContent).join('|'), 'Fab Lab Emploi — Fab Lab Coh@bit · Prolongation', 'les projets de Grist sont listés avec leur type');
    });

    it('Valider : le projet est créé comme ligne fille (type + parent), « ligne fille de … » dans le statut, le projet parent n\'est pas touché', async function () {
      await setup();
      openStatus();
      const key = row().key;
      pick(inEl(key + '|status'), 'child'); pick(inEl(key + '|parent'), '1'); pick(inEl(key + '|type'), 'reattribution');
      assertEqual(P().state.decisions.get(key), undefined, 'rien avant Valider');
      ok().click();
      assertEqual(row().state, 'add'); assertEqual(row().parentId, 1);
      assertIncludes(document.querySelector('tr[data-ih-entry] td.s1.st').textContent, 'ligne fille de « Fab Lab Coh@bit »');
      const add = P().state.table.plan.phase2.find(op => op.table === 'Projets' && op.kind === 'add');
      assertEqual(add.fields.Projet_Parent_le_cas_echeant_, 1); assertEqual(add.fields.Type_projet, 'reattribution');
      assertEqual(P().state.table.plan.phase2.filter(op => op.kind === 'update').length, 0, 'le projet parent n\'est pas modifié');
      assertEqual(row().cells.name.typeTag, 'Réattribution');
    });

    it('sans type, l\'option est refusée avec un message ; Ctrl+Z défait la ligne fille', async function () {
      await setup();
      openStatus();
      const key = row().key;
      pick(inEl(key + '|status'), 'child'); pick(inEl(key + '|parent'), '1');
      ok().disabled = false; ok().click(); // forcé : le garde-fou de applyEdit répond
      assertIncludes(byId('ih-edit').querySelector('.ih-edit-hint').textContent, 'type de la ligne');
      assertEqual(P().state.decisions.get(key), undefined);
      pick(inEl(key + '|type'), 'prolongation'); ok().click();
      assertEqual(P().state.decisions.get(key).mode, 'child');
      click(byId('ih-hist-undo'));
      assertEqual(P().state.decisions.get(key), undefined); assertEqual(row().parentId, null);
    });

    it('la colonne « projet parent » n\'est jamais créée : absente de Projets, l\'option n\'est pas proposée', async function () {
      await setup();
      const real = P().state.ctx.hasColumn;
      P().state.ctx.hasColumn = (table, col) => (col === L().PARENT_COLUMN ? false : real(table, col));
      P().render(); openStatus();
      assertFalse(Array.from(inEl(row().key + '|status').options).some(o => o.value === 'child'), 'pas d\'option « ligne fille »');
      assertEqual(L().PARENT_COLUMN, 'Projet_Parent_le_cas_echeant_');
    });

    it('écrire : la ligne fille est ajoutée à Projets avec son parent et son type, les deux lignes de même nom de Grist restent intactes', async function () {
      await setup();
      openStatus();
      const key = row().key;
      pick(inEl(key + '|status'), 'child'); pick(inEl(key + '|parent'), '2'); pick(inEl(key + '|type'), 'prolongation'); ok().click();
      const mark = window.__TEST_CALLS__.length;
      click(byId('ih-write-open')); const box = byId('ih-ack'); box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); click(byId('ih-write'));
      await waitFor(() => window.__TEST_CALLS__.slice(mark).some(c => c.table === 'Projets' && c.type === 'AddRecord'), 'écriture du projet');
      await new Promise(resolve => setTimeout(resolve, 200));
      const all = await CoreGrist.getTable('Projets');
      assertEqual(all.length, 3);
      const kid = all.find(p => p.id > 2);
      assertEqual(kid.Projet_Parent_le_cas_echeant_, 2); assertEqual(kid.Type_projet, 'prolongation');
      assertEqual(all.find(p => p.id === 2).Projet_Parent_le_cas_echeant_, 1, 'les projets existants gardent leur parent');
    });
  });

  // Antoine (03/12/2026, capture « Projet » : « Fab Lab Coh@bit » dans l'export, « Fab Lab Coh@bit Emploi Etudiant » dans Grist) : « sur UB Invest c'est bien deux projets différents, mais certaines fois j'aimerais que ce soit
  // un projet à part MAIS avec le projet similaire en projet parent ; qu'il devine qui est parent (le plus ancien) et que je puisse modifier. » Même colonne que la ligne fille : Projet_Parent_le_cas_echeant_ (Ref:Projets).
  describe('Import — « pas le même projet » : nouveau projet avec un projet parent proposé', function () {
    const EXPORT = 'Fab Lab Coh@bit', EARLY = 'Fab Lab Coh@bit 2024-2025', LATE = 'Fab Lab Coh@bit Emploi Etudiant';
    const PROJETS = () => [
      { id: 1, Acronyme: 'FabLab', Projet: EARLY, Programme: 1, Ligne_OPE: ['L'], Type_projet: 'Projet', Projet_Parent_le_cas_echeant_: 0, Date_debut_Projet: UTC(2024, 9, 1) },
      { id: 2, Acronyme: 'FabLab-EE', Projet: LATE, Programme: 1, Ligne_OPE: ['L'], Type_projet: 'Projet', Projet_Parent_le_cas_echeant_: 0, Date_debut_Projet: UTC(2026, 9, 1) }];
    async function setup(projets) {
      window.__mockSetTable('Import_Financements', toTable(withIds([line({ Projet: EXPORT, N_OPE: 'FAB-2026' })])));
      window.__mockSetTable('Projets', toTable(projets || PROJETS()));
      window.__mockSetTable('Lignes_OPE', toTable([{ id: 1, N_OPE: 'AUTRE', installe_chez: 0 }]));
      window.__mockSetTable('Programmes', toTable(PROGRAMMES));
      window.__mockSetTable('Structures', toTable(STRUCTURES));
      P().resetState();
      await P().open();
    }
    const row = () => P().state.table.rows[0];
    const inEl = id => document.querySelector(`[data-ih-in="${id}"]`);
    const pick = (el, value) => { el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); };
    const open = id => document.querySelector(`[data-ih-cell="${id}"]`).click();
    const ok = () => document.querySelector('[data-ih-edit-ok]');
    const choose = async () => { const id = row().cells.name.id; open(id); pick(inEl(id), '__child'); ok().click(); };

    it('la liste du Projet propose « nouveau, avec un projet parent… » juste après « créer un nouveau projet » ; rien ne s\'applique avant Valider', async function () {
      await setup();
      const name = row().cells.name;
      assertEqual(name.state, 'conf', 'départ : écart de nom avec le projet de Grist proposé par son nom proche');
      open(name.id);
      const values = Array.from(inEl(name.id).options).map(o => o.value);
      assertDeepEqual(values.slice(2), ['__new', '__child', '__other']);
      Array.from(inEl(name.id).options).forEach(o => assertTrue(o.textContent.length <= 70, `libellé trop long : « ${o.textContent} »`));
      pick(inEl(name.id), '__child');
      assertEqual(P().state.decisions.get(row().key), undefined, 'rien avant Valider');
    });

    it('Valider : le panneau « Quel projet de Grist ? » s\'ouvre avec le projet parent déjà choisi (le plus ancien des projets semblables), dit pourquoi, et demande le type', async function () {
      await setup();
      await choose();
      const key = row().key;
      assertEqual(P().state.decisions.get(key).mode, 'child'); assertEqual(P().state.editing, key + '|status');
      assertFalse(byId('ih-edit').querySelector('.ih-edit-child').hidden, 'le projet parent est visible');
      assertFalse(byId('ih-edit').querySelector('.ih-edit-type').hidden, 'le type aussi');
      assertEqual(inEl(key + '|parent').value, '1', 'le parent proposé est le projet de 2024, pas celui de 2026');
      assertIncludes(byId('ih-edit').querySelector('.ih-edit-child').textContent, 'le plus ancien des projets semblables');
      assertFalse(byId('ih-edit').querySelector('.ih-edit-child').textContent.includes('01/09/2024'), '07/12/2026 : aucune date de début opérationnel (jamais traitée par le widget) n\'est montrée');
      assertTrue(ok().disabled, 'Valider attend le type');
      pick(inEl(key + '|type'), 'reattribution'); assertFalse(ok().disabled);
    });

    it('Valider (2e temps) : un nouveau projet est créé avec Projet_Parent_le_cas_echeant_ = id du parent (Ref) et son type ; les deux projets de Grist ne sont pas modifiés', async function () {
      await setup();
      await choose();
      const key = row().key;
      pick(inEl(key + '|type'), 'reattribution'); ok().click();
      assertEqual(row().state, 'add'); assertEqual(row().parentId, 1); assertEqual(row().target, null);
      assertIncludes(document.querySelector('tr[data-ih-entry] td.s1.st').textContent, 'ligne fille de « ' + EARLY + ' »');
      const add = P().state.table.plan.phase2.find(op => op.table === 'Projets' && op.kind === 'add');
      assertEqual(add.fields.Projet_Parent_le_cas_echeant_, 1, 'la référence est un identifiant, pas un texte'); assertEqual(add.fields.Type_projet, 'reattribution'); assertEqual(add.fields.Projet, EXPORT);
      assertEqual(P().state.table.plan.phase2.filter(op => op.table === 'Projets' && op.kind === 'update').length, 0, 'aucun projet existant n\'est modifié');
    });

    it('le parent proposé se change dans la liste (avec recherche) ; c\'est le choix de la personne qui est écrit', async function () {
      await setup();
      await choose();
      const key = row().key;
      assertTrue(Array.from(inEl(key + '|parent').options).some(o => o.value === '2'), 'tous les projets de Grist sont dans la liste');
      pick(inEl(key + '|parent'), '2'); pick(inEl(key + '|type'), 'prolongation'); ok().click();
      assertEqual(row().parentId, 2);
      assertEqual(P().state.table.plan.phase2.find(op => op.table === 'Projets' && op.kind === 'add').fields.Projet_Parent_le_cas_echeant_, 2);
    });

    it('Ctrl+Z : un pas défait la ligne fille (retour au parent à choisir), un autre ramène le rapprochement d\'origine', async function () {
      await setup();
      await choose();
      const key = row().key;
      pick(inEl(key + '|type'), 'prolongation'); ok().click();
      assertEqual(row().state, 'add');
      click(byId('ih-hist-undo'));
      assertEqual(row().state === 'add', false, 'plus de ligne fille');
      click(byId('ih-hist-undo'));
      assertEqual(P().state.decisions.get(key), undefined); assertEqual(row().cells.name.state, 'conf', 'de nouveau l\'écart de nom d\'origine');
    });

    it('écrire : le projet est ajouté à Projets avec son parent (Ref) ; les projets de Grist gardent leurs valeurs', async function () {
      await setup();
      await choose();
      const key = row().key;
      pick(inEl(key + '|type'), 'prolongation'); ok().click();
      const mark = window.__TEST_CALLS__.length;
      click(byId('ih-write-open')); const box = byId('ih-ack'); box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); click(byId('ih-write'));
      await waitFor(() => window.__TEST_CALLS__.slice(mark).some(c => c.table === 'Projets' && c.type === 'AddRecord'), 'écriture du projet');
      await new Promise(resolve => setTimeout(resolve, 200));
      const all = await CoreGrist.getTable('Projets');
      assertEqual(all.length, 3);
      const kid = all.find(p => p.id > 2);
      assertEqual(kid.Projet_Parent_le_cas_echeant_, 1); assertEqual(kid.Type_projet, 'prolongation'); assertEqual(kid.Projet, EXPORT);
      assertEqual(all.find(p => p.id === 2).Projet, LATE, 'le projet de Grist garde son nom'); assertEqual(all.find(p => p.id === 2).Projet_Parent_le_cas_echeant_, 0);
    });

    it('sous la case Projet sans écart : « Nouveau projet avec un parent… » mène au même panneau', async function () {
      await setup();
      const key = row().key, id = row().cells.name.id;
      open(key + '|status'); pick(inEl(key + '|status'), 'p:2'); ok().click();
      open(id); pick(inEl(id), EXPORT); ok().click();
      open(id);
      const button = byId('ih-edit').querySelector('[data-ih-notsame="child"]');
      assertTrue(!!button, 'le bouton est là');
      button.click();
      assertEqual(P().state.decisions.get(key).mode, 'child'); assertEqual(P().state.editing, key + '|status');
      assertEqual(inEl(key + '|parent').value, '1');
    });

    it('la colonne « projet parent » est absente de Projets : l\'option n\'est pas proposée (elle n\'est jamais créée)', async function () {
      await setup();
      const real = P().state.ctx.hasColumn;
      P().state.ctx.hasColumn = (table, col) => (col === L().PARENT_COLUMN ? false : real(table, col));
      P().render();
      const id = row().cells.name.id; open(id);
      assertFalse(Array.from(inEl(id).options).some(o => o.value === '__child'));
    });

    it('le parent deviné : le plus ancien des projets semblables ; une ligne fille remonte à l\'origine de sa chaîne ; sans date, l\'ordre des pistes (ligne initiale avant prolongation)', function () {
      const guessFor = (projets, journal) => { const { ctx, table } = build({ journal: journal || [line({ Projet: NAME })], projets }); return L().guessParent(table.rows[0], ctx); };
      const p = (id, type, extra = {}) => projet(id, type, extra);
      // dates : le plus ancien gagne, quel que soit l'ordre dans Grist
      assertEqual(guessFor([p(1, 'Projet', { Date_debut_Projet: UTC(2026, 1, 1) }), p(2, 'Projet', { Date_debut_Projet: UTC(2024, 1, 1) })]).id, 2);
      assertEqual(guessFor([p(1, 'Projet', { Date_debut_Projet: UTC(2026, 1, 1) }), p(2, 'Projet', { Date_debut_Projet: UTC(2024, 1, 1) })]).start, '2024-01-01');
      // sans date : la ligne initiale avant la prolongation
      assertEqual(guessFor([p(1, 'prolongation'), p(2, 'Projet')]).id, 2);
      // la plus ancienne est elle-même une ligne fille : on remonte à son parent
      assertEqual(guessFor([p(1, 'Projet', { Projet: 'Origine', Date_debut_Projet: UTC(2020, 1, 1) }), p(2, 'prolongation', { Projet_Parent_le_cas_echeant_: 1, Date_debut_Projet: UTC(2023, 1, 1) }), p(3, 'Projet', { Date_debut_Projet: UTC(2025, 1, 1) })]).id, 1);
      // une boucle dans Grist (A parent de B, B parent de A) ne bloque pas
      assertTrue(!!guessFor([p(1, 'Projet', { Projet_Parent_le_cas_echeant_: 2, Date_debut_Projet: UTC(2020, 1, 1) }), p(2, 'Projet', { Projet_Parent_le_cas_echeant_: 1, Date_debut_Projet: UTC(2021, 1, 1) })]));
      // rien de semblable : pas de proposition
      assertEqual(guessFor([p(1, 'Projet', { Projet: 'Tout autre sujet' })], [line({ Projet: 'Un projet sans rapport' })]), null);
    });
  });

  // 04/12/2026, Antoine : « ils sont en mode projet, et pas en Ingenierie_renouvellement, je pense que c'est un changement fait par l'outil d'import ». L'import n'écrit Projets.Type_projet que sur un choix
  // explicite (le type choisi dans le panneau d'un projet, ou la nature d'une ligne « à qualifier ») : jamais sur une ligne rattachée, modifiée ou « Sans dossier » sans choix.
  describe('Import — le Type des lignes de Grist n\'est jamais réécrit sans choix explicite (04/12/2026)', function () {
    const OPE = 'OPE-2023-0015', FAB = 'Fab Lab Coh@bit';
    const journal = [line({ Projet: FAB, N_OPE: OPE, Montant_attribue: 90000, Date_debut: UTC(2023, 1, 1) })];
    const lignes = [{ id: 1, N_OPE: OPE, installe_chez: 1, Type_ligne_OPE: 'Projet' }];
    const ing = (id, name, type, extra = {}) => ({ id, Acronyme: 'FL' + id, Projet: name, Programme: 1, Ligne_OPE: ['L', 1], Type_projet: type, Date_debut_Projet: UTC(2023, 1, 1), Date_de_fin_Projet: UTC(2027, 12, 31), ...extra });
    function buildFab({ projets, edits }) {
      const lines = L().latestVersions(withIds(journal)).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
      const ctx = L().buildContext({ projets, lignes, programmes: PROGRAMMES, structures: STRUCTURES });
      const matches = new Map(grouped.entries.map(entry => [entry.key, L().matchEntry(entry, ctx)]));
      return L().buildTable({ entries: grouped.entries, matches, decisions: new Map(), edits: edits || new Map(), ctx, now: NOW });
    }
    const projetOps = table => table.plan.phase2.filter(op => op.table === 'Projets' && op.kind === 'update');

    it('deux postes d\'ingénierie saisis à la main, rattachés au projet : seule la colonne « Projet parent » est écrite, jamais le Type', function () {
      const table = buildFab({ projets: [ing(1, FAB, 'Projet'), ing(3, 'Poste technicien 1', 'Ingenierie_renouvellement'), ing(4, 'Poste technicien 2', 'Ingénierie renouvellement')] });
      const ops = projetOps(table).filter(op => op.id === 3 || op.id === 4);
      assertEqual(ops.length, 2, 'les deux postes sont rattachés (cochés par défaut)');
      ops.forEach(op => {
        assertDeepEqual(Object.keys(op.fields), ['Projet_Parent_le_cas_echeant_'], 'seul le parent est écrit');
        assertTrue(!('Type_projet' in op.fields) && !('Type_projet' in op.before), 'le Type n\'est ni écrit ni dans les valeurs d\'avant');
      });
    });

    it('une ligne de Grist complétée par l\'export (programme) : aucune écriture de Type_projet, même quand son Type est « Ingenierie_renouvellement » ou une autre graphie', function () {
      ['Ingenierie_renouvellement', 'Ingénierie renouvellement', 'Projet', null].forEach(type => {
        const table = buildFab({ projets: [ing(1, FAB, type, { Programme: 0 })] }); // programme absent de Grist : l'export le complète (une mise à jour de Projets)
        const ops = projetOps(table);
        assertTrue(ops.length >= 1, 'le programme de l\'export est écrit : ' + type);
        ops.forEach(op => assertTrue(!('Type_projet' in op.fields), 'pas de Type_projet pour ' + type));
      });
    });

    it('le Type n\'est écrit que sur un choix explicite : la nature choisie pour une ligne à qualifier, ou le type choisi dans le panneau du projet', function () {
      const projets = [ing(1, FAB, 'Projet', { Programme: 0 })];
      const key = L().groupProjects(L().latestVersions(withIds(journal)).lines, []).entries[0].key;
      const nothing = buildFab({ projets });
      assertTrue(projetOps(nothing).every(op => !('Type_projet' in op.fields)), 'sans choix : rien');
      const chosen = buildFab({ projets, edits: new Map([[key + '|type', 'prolongation']]) });
      assertTrue(chosen.rows[0].type.write, 'le choix du panneau est écrit');
      assertTrue(projetOps(chosen).some(op => op.fields.Type_projet === 'prolongation'));
    });
  });
}());
