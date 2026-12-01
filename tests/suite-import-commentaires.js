/**
 * Non-regression suite : commentaires saisis depuis le panneau de revue de l'import financier — 30/11/2026.
 *
 * Antoine : « dans l'outil d'import, j'aimerais pouvoir ajouter un commentaire, par exemple sur la ligne OPE dans ma cellule commentaire OPE, depuis le panneau de review ».
 *
 *  - un champ de commentaire sous la valeur de la case : celui de la ligne OPE (Projets.Commentaire_ligne_OPE, _2 à _4 selon le rang) sur une OPE, celui du suivi du projet
 *    (Projets.comentaire_general_Suivi_projet) sur le nom du projet ;
 *  - ils sont à l'équipe : jamais mélangés au commentaire importé d'UB Invest ;
 *  - la saisie est un choix du brouillon (annulable avec Ctrl+Z), écrite à « Écrire » avec l'ancienne valeur gardée pour l'annulation du lot ;
 *  - Entrée passe à la ligne dans le champ, Ctrl+Entrée valide.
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
  const NAME = 'Projet Commentaire';
  const line = (extra = {}) => Object.assign({
    Programme: 'FARE', Projet: NAME, Financeur: 'InnovationS', Financeurs_du_projet: 'InnovationS', N_OPE: 'COM-1', Ligne_budgetaire: 'CRB / SO', Date_debut: UTC(2024, 1, 1),
    Date_fin: UTC(2027, 12, 31), Structure: 'LAB1', Montant_attribue: 1000, Commentaire_financement: 'Commentaire UB Invest'
  }, extra);
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }];
  const STRUCTURES = [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire fictif' }, { id: 2, Acronyme: 'LAB2', Nom_Complet: 'Autre laboratoire' }];
  const NOW = Date.UTC(2026, 10, 30);
  const GRIST_PROJECT = { id: 10, Acronyme: 'COM', Projet: NAME, Programme: 1, Ligne_OPE: ['L', 1], Commentaire_ligne_OPE: 'ancien commentaire', comentaire_general_Suivi_projet: 'suivi actuel', Type_projet: 'Projet',
    Date_debut_Projet: UTC(2024, 1, 1), Date_de_fin_Projet: UTC(2027, 12, 31), Statut_operationnel_projet: 'en cours' };
  const LIGNES = [{ id: 1, N_OPE: 'COM-1', installe_chez: 1 }];

  function build({ journal, projets = [GRIST_PROJECT], lignes = LIGNES, edits = new Map(), decisions = new Map() }) {
    const lines = L().latestVersions(withIds(journal)).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
    const ctx = L().buildContext({ projets, lignes, programmes: PROGRAMMES, structures: STRUCTURES });
    const matches = new Map(grouped.entries.map(entry => [entry.key, L().matchEntry(entry, ctx)]));
    return L().buildTable({ entries: grouped.entries, matches, decisions, edits, ctx, now: NOW });
  }
  const keyOf = () => build({ journal: [line()] }).rows[0].key;

  describe('Import — commentaires saisis dans le panneau : ce qui est écrit', function () {
    it('un commentaire de ligne OPE saisi remplace celui de Grist dans Commentaire_ligne_OPE, ancienne valeur gardée ; une saisie identique n\'écrit rien', function () {
      const key = keyOf(), id = L().opeCommentKey(key, 'COM-1');
      const none = build({ journal: [line()] });
      assertEqual(none.rows[0].state, 'same'); assertEqual(none.plan.actionCount, 0, 'au départ : rien à écrire (le commentaire UB Invest va ailleurs, hors de ce test)');
      const table = build({ journal: [line()], edits: new Map([[id, 'nouveau commentaire']]) });
      const op = table.plan.phase2.find(item => item.table === 'Projets' && item.kind === 'update');
      assertDeepEqual(op.fields, { Commentaire_ligne_OPE: 'nouveau commentaire' }); assertDeepEqual(op.before, { Commentaire_ligne_OPE: 'ancien commentaire' });
      assertEqual(table.rows[0].state, 'mod'); assertEqual(table.rows[0].lines[0].comment.write, true);
      assertEqual(build({ journal: [line()], edits: new Map([[id, 'ancien commentaire']]) }).plan.actionCount, 0, 'la même valeur : aucun choix');
      assertEqual(build({ journal: [line()], edits: new Map([[id, 'ancien commentaire  \n']]) }).plan.actionCount, 0, 'les blancs de fin ne comptent pas');
      assertEqual(build({ journal: [line()], edits: new Map([[id, '']]) }).plan.phase2[0].fields.Commentaire_ligne_OPE, '', 'vider le champ efface le commentaire');
    });

    it('le commentaire d\'UB Invest n\'est jamais touché : seules les colonnes de l\'équipe reçoivent la saisie', function () {
      const key = keyOf();
      const table = build({ journal: [line()], edits: new Map([[L().opeCommentKey(key, 'COM-1'), 'x'], [L().projectCommentKey(key), 'y']]) });
      const cols = Object.keys(table.plan.phase2.find(item => item.kind === 'update').fields).sort();
      assertDeepEqual(cols, ['Commentaire_ligne_OPE', 'comentaire_general_Suivi_projet']);
      assertFalse(cols.some(col => /UB_Invest/.test(col)));
    });

    it('le commentaire du suivi du projet : écrit dans comentaire_general_Suivi_projet, ancienne valeur gardée', function () {
      const key = keyOf();
      const op = build({ journal: [line()], edits: new Map([[L().projectCommentKey(key), 'nouveau suivi']]) }).plan.phase2.find(item => item.kind === 'update');
      assertDeepEqual(op.fields, { comentaire_general_Suivi_projet: 'nouveau suivi' }); assertDeepEqual(op.before, { comentaire_general_Suivi_projet: 'suivi actuel' });
    });

    it('une OPE de rang 2 écrit dans Commentaire_ligne_OPE_2 (les colonnes du rang sont créées avant l\'écriture)', function () {
      const projets = [Object.assign({}, GRIST_PROJECT, { Ligne_OPE_2: ['L', 2], Commentaire_ligne_OPE_2: null })];
      const lignes = LIGNES.concat([{ id: 2, N_OPE: 'COM-2', installe_chez: 1 }]);
      const journal = [line(), line({ N_OPE: 'COM-2' })];
      const table0 = build({ journal, projets, lignes });
      assertEqual(table0.rows[0].lines.find(l => l.ope === 'COM-2').rank, 2);
      const table = build({ journal, projets, lignes, edits: new Map([[L().opeCommentKey(table0.rows[0].key, 'COM-2'), 'commentaire de l\'OPE 2']]) });
      const op = table.plan.phase2.find(item => item.kind === 'update');
      assertDeepEqual(op.fields, { Commentaire_ligne_OPE_2: 'commentaire de l\'OPE 2' }); assertEqual(table.plan.neededRank, 2);
    });

    it('un projet créé : les commentaires partent avec lui ; sans saisie, la note « Créé par l\'import » reste dans le suivi', function () {
      const projets = [];
      const key = build({ journal: [line()], projets, lignes: [] }).rows[0].key;
      const created = build({ journal: [line()], projets, lignes: [], edits: new Map([[L().opeCommentKey(key, 'COM-1'), 'mon commentaire OPE'], [L().projectCommentKey(key), 'mon suivi']]) });
      const add = created.plan.phase2.find(item => item.kind === 'add');
      assertEqual(add.fields.Commentaire_ligne_OPE, 'mon commentaire OPE'); assertEqual(add.fields.comentaire_general_Suivi_projet, 'mon suivi');
      const plain = build({ journal: [line()], projets, lignes: [] }).plan.phase2.find(item => item.kind === 'add');
      assertIncludes(plain.fields.comentaire_general_Suivi_projet, 'Créé par l\'import'); assertEqual(plain.fields.Commentaire_ligne_OPE, undefined);
    });
  });

  describe('Import — commentaires saisis dans le panneau : la page', function () {
    async function setup(extra = {}) {
      window.__mockSetTable('Import_Financements', toTable(withIds([line(extra.line || {})])));
      window.__mockSetTable('Projets', toTable([GRIST_PROJECT]));
      window.__mockSetTable('Lignes_OPE', toTable(LIGNES));
      window.__mockSetTable('Programmes', toTable(PROGRAMMES));
      window.__mockSetTable('Structures', toTable(STRUCTURES));
      P().resetState();
      await P().open();
      const same = document.querySelector('[data-ih-filter="same"]'); if (same) click(same); // un projet sans différence n'est pas montré d'office
    }
    const row = () => P().state.table.rows[0];
    const chip = () => document.querySelector('.ih-ln');
    const textarea = () => document.querySelector('.ih-edit textarea[data-ih-type="comment"]');
    const ok = () => document.querySelector('[data-ih-edit-ok]');
    const showAll = () => click(document.querySelector('[data-ih-filter="all"]'));
    const type = (el, value) => { el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };

    it('cliquer l\'OPE ouvre le panneau avec le commentaire actuel de Grist ; valider le garde dans le brouillon (💬 sur la ligne), rien n\'est écrit avant « Écrire »', async function () {
      await setup();
      chip().click();
      assertEqual(textarea().value, 'ancien commentaire'); assertIncludes(byId('ih-edit').textContent, 'remplace le commentaire actuel de Grist');
      assertIncludes(byId('ih-edit').textContent, 'Commentaire ligne OPE');
      assertFalse(ok().disabled, 'la structure de la ligne est déjà bonne : Valider est disponible');
      type(textarea(), 'Reporté à 2027, voir CTO de mars.');
      const mark = window.__TEST_CALLS__.length;
      ok().click(); showAll();
      assertEqual(P().state.edits.get(L().opeCommentKey(row().key, 'COM-1')), 'Reporté à 2027, voir CTO de mars.');
      assertTrue(!!chip().querySelector('.ih-cmt'), 'repère 💬 sur la ligne OPE'); assertIncludes(chip().querySelector('.ih-cmt').title, 'Reporté à 2027');
      assertEqual(window.__TEST_CALLS__.slice(mark).filter(c => c.table === 'Projets' && c.type === 'UpdateRecord').length, 0, 'rien n\'est écrit avant « Écrire »');
      assertEqual(row().state, 'mod');
      byId('ih-hist-undo').click();
      assertFalse(P().state.edits.has(L().opeCommentKey(row().key, 'COM-1')), 'Ctrl+Z retire le commentaire du brouillon'); assertEqual(document.querySelector('.ih-ln .ih-cmt'), null);
    });

    it('Entrée passe à la ligne dans le commentaire, Ctrl+Entrée valide', async function () {
      await setup();
      chip().click();
      type(textarea(), 'ligne 1\nligne 2');
      textarea().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      assertTrue(!!byId('ih-edit'), 'Entrée ne ferme pas le panneau');
      textarea().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true }));
      assertEqual(byId('ih-edit'), null, 'Ctrl+Entrée valide');
      assertEqual(P().state.edits.get(L().opeCommentKey(row().key, 'COM-1')), 'ligne 1\nligne 2');
    });

    it('sur le nom du projet : le commentaire du suivi ; sur une case en écart, un commentaire seul suffit (la valeur de la case ne change pas)', async function () {
      await setup({ line: { Structure: 'LAB2' } });
      const structure = row().lines[0].cell;
      assertEqual(structure.state, 'conf', 'la structure de Grist (LAB1) diffère de l\'export (LAB2)');
      assertEqual(row().anomalies, 1, 'depuis le 01/12/2026 un écart (orange) est « à régler » : le projet n\'est plus dans les « inchangés »'); showAll();
      chip().click();
      assertTrue(ok().disabled, 'une case en écart attend un choix');
      type(textarea(), 'À vérifier avec le labo.');
      assertFalse(ok().disabled, 'un commentaire seul rend Valider disponible'); ok().click(); showAll();
      assertEqual(row().lines[0].cell.state, 'conf', 'la structure n\'a pas changé'); assertEqual(P().state.edits.has(structure.id), false);
      assertEqual(P().state.edits.get(L().opeCommentKey(row().key, 'COM-1')), 'À vérifier avec le labo.');
      document.querySelector(`[data-ih-cell="${row().cells.name.id}"]`).click();
      assertEqual(byId('ih-edit').querySelector('textarea').value, 'suivi actuel'); assertIncludes(byId('ih-edit').textContent, 'Commentaire du suivi du projet');
    });

    it('écrire : le commentaire part dans Projets.Commentaire_ligne_OPE, sans toucher à celui d\'UB Invest ni au reste', async function () {
      await setup();
      chip().click(); type(textarea(), 'écrit depuis le panneau'); ok().click();
      const mark = window.__TEST_CALLS__.length;
      click(byId('ih-write-open')); const box = byId('ih-ack'); box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); click(byId('ih-write'));
      await waitFor(() => window.__TEST_CALLS__.slice(mark).some(c => c.table === 'Projets' && c.type === 'UpdateRecord'), 'écriture du projet');
      await new Promise(resolve => setTimeout(resolve, 200));
      const project = (await CoreGrist.getTable('Projets')).find(p => p.id === 10);
      assertEqual(project.Commentaire_ligne_OPE, 'écrit depuis le panneau'); assertEqual(project.comentaire_general_Suivi_projet, 'suivi actuel', 'le suivi n\'est pas touché');
      assertEqual(project.Commentaire_financement_UB_Invest || '', 'Commentaire UB Invest', 'celui d\'UB Invest est écrit dans sa propre colonne');
    });
  });
}());
