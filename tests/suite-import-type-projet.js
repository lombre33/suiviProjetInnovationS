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
      assertIncludes(m.reason, 'partagé par 2 projets de même nom');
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
      assertDeepEqual(Array.from(status.options).slice(0, 2).map(o => o.textContent.replace(/\s+/g, ' ')), ['→ Projet Zeta (ZETA)', '→ Projet Zeta (ZETA-PRO) · Prolongation']);
      const type = inEl(row().key + '|type');
      assertTrue(!!type, 'le choix du type est proposé');
      assertDeepEqual(Array.from(type.options).map(o => o.textContent), ['Ne pas indiquer (pas de changement)', 'Projet (ligne initiale)', 'Ingénierie création', 'Ingénierie renouvellement', 'Réattribution', 'Prolongation', 'MyPhD+']);
      assertIncludes(byId('ih-edit').textContent, 'Grist a déjà des lignes à ce nom');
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

    it('sans ligne de ce nom dans Grist, le panneau ne propose pas de type', async function () {
      await setup([projet(1, 'Projet', { Projet: 'Tout autre projet', Acronyme: 'AUTRE' })]);
      statusCell().click();
      assertEqual(inEl(row().key + '|type'), null);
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
      assertDeepEqual(Array.from(inEl(name.id).options).map(o => o.value), [GRIST_NAME, EXPORT_NAME, '__new', '__other']);
      assertIncludes(inEl(name.id).options[2].textContent, 'créer un nouveau projet'); assertIncludes(inEl(name.id).options[2].textContent, 'n\'est pas touché');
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
}());
