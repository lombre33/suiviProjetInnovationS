/**
 * Non-regression suite : le libellé de l'opération et la ligne budgétaire d'UB Invest se copient sur la ligne OPE — 15/12/2026.
 *
 * Antoine (15/12) : « est-ce que le script peut récupérer le libellé de l'OPE et le mettre dans la colonne Libelle_Operation_IGEO ? Ça apparaît sous le nom « Libellé opération : », ainsi que
 * « Ligne budgétaire : », à mettre dans une colonne à créer. » Le script les lit déjà (opedata) et les envoie dans Import_Financements ; l'import les pose sur la ligne OPE (Lignes_OPE).
 *
 * Règles (générales) :
 *  - UNE valeur par OPE, sur sa ligne OPE : un projet à plusieurs OPE n'a pas un seul libellé ;
 *  - UB Invest fait foi : un texte différent saisi à la main est remplacé, jamais en silence (valeur d'avant gardée pour l'annulation du lot, dite « avant … » dans le récap) ;
 *  - une valeur absente de l'export n'efface rien ; un texte identique n'écrit rien ;
 *  - les deux colonnes sont créées en TEXTE par le widget, juste avant d'écrire, seulement si elles manquent ; une colonne à formule n'est jamais écrite et c'est dit dans le bilan ;
 *  - tuile du récap = tableau du récap ; le N° OPE est montré, jamais « #id » ; l'écriture se fait par id de ligne Grist, annulable avec le lot.
 */
(function () {
  'use strict';

  const L = () => window.ImportHistoriqueLogic;
  const P = () => window.ImportHistoriquePage;
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const byId = id => document.getElementById(id);
  const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true }));
  const withIds = rows => rows.map((row, i) => Object.assign({ id: i + 1 }, row));
  const columnar = rows => {
    const keys = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(k => k !== 'id')));
    const out = { id: rows.map(row => row.id) };
    keys.forEach(k => { out[k] = rows.map(row => (row[k] === undefined ? null : row[k])); });
    return out;
  };
  const NOW = Date.UTC(2026, 11, 15);
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }];
  const STRUCT = [{ id: 1, Acronyme: 'AGRH', Nom_Complet: 'Direction des ressources humaines' }];
  const OPE = 'OPE-2026-0511', OPE2 = 'OPE-2026-0512';
  const LIB = 'Chaire innovation en sciences participatives en santé - phase 1', LIG = 'CRB 1012 / SO 56';
  const COL_LIB = 'Libelle_Operation_IGEO', COL_LIG = 'Ligne_Budgetaire_IGEO';
  const exportLine = (extra = {}, ope = OPE, name = 'Chaire santé') => Object.assign({
    Programme: 'FARE', Projet: name, Financeur: 'InnovationS', Financeurs_du_projet: 'InnovationS', N_OPE: ope, Libelle_operation: LIB, Ligne_budgetaire: LIG,
    Date_debut: UTC(2026, 1, 1), Date_fin: UTC(2028, 12, 31), Structure: 'AGRH', Montant_attribue: 178400
  }, extra);
  const projet = extra => Object.assign({ id: 10, Acronyme: 'CHAIRE', Projet: 'Chaire santé', Programme: 1, Ligne_OPE: ['L', 1], Statut_operationnel_projet: 'en cours' }, extra);
  // La ligne OPE de Grist : mêmes montants et dates que l'export, pour que seuls le libellé et la ligne budgétaire restent à écrire.
  const ligne = extra => Object.assign({ id: 1, N_OPE: OPE, installe_chez: 1, Montant_attribue: 178400, Date_fin_OPE: UTC(2028, 12, 31), Date_ouverture_OPE: UTC(2026, 1, 1) }, extra);

  function build({ journal = [exportLine()], projets = [projet()], lignes = [ligne()], isFormula = null }) {
    const lines = L().latestVersions(withIds(journal)).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
    const ctx = L().buildContext({ projets, lignes, programmes: PROGRAMMES, structures: STRUCT, withAmounts: true, withInfo: true, isFormula });
    const matches = L().matchAll(grouped.entries, ctx);
    const table = L().buildTable({ entries: grouped.entries, matches, decisions: new Map(), edits: new Map(), ctx, now: NOW });
    return { ctx, entries: grouped.entries, table, row: table.rows[0], plan: table.plan };
  }
  const ligneOp = (plan, id = 1) => plan.phase1.find(op => op.table === 'Lignes_OPE' && op.id === id);
  const flat = value => JSON.stringify(value).replace(/[  ]/g, ' ');

  describe('Import UB Invest : libellé et ligne budgétaire posés sur la ligne OPE (règles)', function () {
    it('chaque texte va dans SA colonne de Lignes_OPE, tel qu\'UB Invest le donne, et rien d\'autre n\'est écrit', function () {
      const { plan } = build({});
      const op = ligneOp(plan);
      assertTrue(!!op, 'une écriture sur la ligne OPE, par son id'); assertEqual(op.kind, 'update');
      assertDeepEqual(Object.keys(op.fields).sort(), [COL_LIB, COL_LIG].sort(), 'seulement ces deux colonnes : montants et dates sont déjà ceux d\'UB Invest');
      assertEqual(op.fields[COL_LIB], LIB); assertEqual(op.fields[COL_LIG], LIG);
      assertDeepEqual(op.before, { [COL_LIB]: '', [COL_LIG]: '' }, 'valeur d\'avant gardée (annulable)');
      assertEqual(plan.counts.libellesEcrits, 1); assertEqual(plan.counts.montantsEcrits, 0, 'aucun montant ne change : la tuile « montants » ne compte pas ce texte');
      assertTrue(plan.neededInfo, 'les colonnes sont à créer avant l\'écriture');
    });

    it('un texte identique à celui de Grist n\'écrit rien ; un texte saisi à la main qui diffère est remplacé AVEC sa valeur d\'avant gardée', function () {
      const same = build({ lignes: [ligne({ [COL_LIB]: LIB, [COL_LIG]: LIG })] });
      assertFalse(!!ligneOp(same.plan), 'identique : rien à écrire'); assertEqual(same.plan.counts.libellesEcrits, 0); assertFalse(same.plan.neededInfo);
      const spaced = build({ lignes: [ligne({ [COL_LIB]: `  ${LIB} `, [COL_LIG]: LIG })] });
      assertFalse(!!ligneOp(spaced.plan), 'les espaces autour ne comptent pas comme une différence');
      const typed = build({ lignes: [ligne({ [COL_LIB]: 'Chaire santé (saisi à la main)', [COL_LIG]: LIG })] });
      const op = ligneOp(typed.plan);
      assertEqual(op.fields[COL_LIB], LIB, 'UB Invest fait foi'); assertEqual(op.before[COL_LIB], 'Chaire santé (saisi à la main)', 'le texte d\'avant est gardé');
      assertFalse(COL_LIG in op.fields, 'la ligne budgétaire identique n\'est pas réécrite');
    });

    it('une valeur absente de l\'export n\'efface jamais le texte de Grist', function () {
      const { plan } = build({ journal: [exportLine({ Libelle_operation: '', Ligne_budgetaire: null })], lignes: [ligne({ [COL_LIB]: 'Libellé saisi', [COL_LIG]: 'Ligne saisie' })] });
      assertFalse(!!ligneOp(plan), 'rien n\'est écrit, rien n\'est vidé'); assertEqual(plan.counts.libellesEcrits, 0);
      const half = build({ journal: [exportLine({ Ligne_budgetaire: '' })] });
      assertDeepEqual(Object.keys(ligneOp(half.plan).fields), [COL_LIB], 'seul le texte que l\'export donne est écrit');
    });

    it('lecture de l\'export : le dernier texte renseigné des lignes de l\'OPE ; un export sans texte ne donne rien', function () {
      const lines = [{ id: 1, Libelle_operation: 'Ancien libellé', Ligne_budgetaire: 'CRB / SO' }, { id: 2, Libelle_operation: '', Ligne_budgetaire: 'CRB / SO' }, { id: 3, Libelle_operation: '  Libellé récent ', Ligne_budgetaire: null }];
      assertDeepEqual(L().infoOfOpe(lines), { [COL_LIB]: 'Libellé récent', [COL_LIG]: 'CRB / SO' });
      assertDeepEqual(L().infoOfOpe([{ id: 1, Libelle_operation: '', Ligne_budgetaire: '  ' }]), {});
      assertDeepEqual(L().infoOfOpe([]), {});
      assertDeepEqual(L().INFO_COLUMNS.map(col => [col.id, col.type]), [[COL_LIB, 'Text'], [COL_LIG, 'Text']], 'deux colonnes TEXTE (le bon type)');
      assertTrue(L().INFO_COLUMNS.every(col => Object.keys(col).sort().join() === 'id,label,type'), 'la définition part telle quelle à AddColumn : rien d\'autre que id, label, type');
    });

    it('une OPE par ligne : un projet à deux OPE garde un libellé par OPE, chacun sur sa ligne (jamais un seul libellé pour le projet)', function () {
      const journal = [exportLine({ Libelle_operation: 'Libellé de la première', Ligne_budgetaire: 'L1' }), exportLine({ Libelle_operation: 'Libellé de la seconde', Ligne_budgetaire: 'L2', Montant_attribue: 50000 }, OPE2)];
      const { plan } = build({ journal, projets: [projet({ Ligne_OPE: ['L', 1], Ligne_OPE_2: ['L', 2] })], lignes: [ligne(), ligne({ id: 2, N_OPE: OPE2, Montant_attribue: 50000 })] });
      assertEqual(ligneOp(plan, 1).fields[COL_LIB], 'Libellé de la première'); assertEqual(ligneOp(plan, 2).fields[COL_LIB], 'Libellé de la seconde');
      assertEqual(ligneOp(plan, 1).fields[COL_LIG], 'L1'); assertEqual(ligneOp(plan, 2).fields[COL_LIG], 'L2');
      assertEqual(plan.counts.libellesEcrits, 2);
    });

    it('une ligne OPE créée par l\'import reçoit ses deux textes dans le même ajout', function () {
      const { plan } = build({ lignes: [], projets: [] }); // projet inconnu de Grist : l'import le crée avec sa ligne OPE
      const add = plan.phase1.find(op => op.table === 'Lignes_OPE' && op.kind === 'add');
      assertTrue(!!add, 'la ligne OPE est créée'); assertEqual(add.fields[COL_LIB], LIB); assertEqual(add.fields[COL_LIG], LIG);
      assertEqual(plan.counts.libellesEcrits, 1); assertTrue(plan.neededInfo);
    });

    it('une colonne à FORMULE n\'est jamais écrite : l\'autre texte l\'est, et le plan dit laquelle est refusée (jamais en silence)', function () {
      const isFormula = (table, col) => table === 'Lignes_OPE' && col === COL_LIB;
      const { plan } = build({ isFormula });
      assertDeepEqual(Object.keys(ligneOp(plan).fields), [COL_LIG]); assertDeepEqual(plan.infoRefusees, [COL_LIB]);
      const both = build({ isFormula: (table, col) => table === 'Lignes_OPE' && (col === COL_LIB || col === COL_LIG) });
      assertFalse(!!ligneOp(both.plan), 'rien à écrire'); assertDeepEqual(both.plan.infoRefusees.sort(), [COL_LIB, COL_LIG].sort()); assertEqual(both.plan.counts.libellesEcrits, 0);
      assertDeepEqual(build({}).plan.infoRefusees, [], 'rien de refusé quand tout s\'écrit');
    });

    it('le récap : tuile = tableau, le N° OPE est montré (jamais « #id »), le texte d\'avant est dit', function () {
      const { table } = build({ lignes: [ligne({ [COL_LIB]: 'Ancien libellé saisi' })] });
      const recap = window.ImportRecap.build(table), tile = recap.sections.libelles;
      assertTrue(!!tile, 'une section « libellé et ligne budgétaire »'); assertEqual(tile.total, table.plan.counts.libellesEcrits, 'la tuile et le tableau disent la même chose');
      const shown = flat(tile.rows);
      assertIncludes(shown, OPE); assertIncludes(shown, LIB); assertIncludes(shown, LIG); assertIncludes(shown, 'avant Ancien libellé saisi');
      assertFalse(/"t":"#/.test(shown), 'jamais « #id » à la place du N° OPE');
      assertFalse(recap.order.includes('montants'), 'aucun montant ne change : pas de tableau de montants'); assertTrue(recap.order.includes('libelles'), 'le tableau du libellé est au récap');
      assertIncludes(flat(recap.overview.rows), 'libellé', 'le récap par projet le dit aussi');
    });

    it('un projet sans rien d\'autre à écrire est « prêt » à cause du seul libellé, puis « à jour » une fois écrit', function () {
      const before = build({});
      assertEqual(before.row.state === 'same' ? 'same' : 'pas-same', 'same', 'les cellules du tableau n\'ont aucun écart');
      assertEqual(before.plan.actionCount, 1, 'une action : la mise à jour de la ligne OPE');
      const after = build({ lignes: [ligne({ [COL_LIB]: LIB, [COL_LIG]: LIG })] });
      assertEqual(after.plan.actionCount, 0, 'relu : plus rien à écrire');
    });

    it('le bilan relu depuis Grist signale un texte qu\'UB Invest donne et que la ligne OPE n\'a pas gardé', function () {
      const tableBefore = build({}).table, planned = tableBefore.plan;
      const result = { lot: 'LOT-TEST', ajouts: { Projets: [], Lignes_OPE: [] }, modifs: { Projets: [], Lignes_OPE: [1] } };
      const bilan = L().buildBilan({ plan: planned, tableBefore, tableAfter: tableBefore, result, at: '2026-12-15T09:00:00Z' });
      assertTrue(bilan.problems.length > 0 || bilan.clean === 0, 'écrit mais toujours à écrire après relecture : pas « à jour »');
      assertTrue(bilan.problems.some(item => /libellé ou ligne budgétaire/.test(item.cause)), JSON.stringify(bilan.problems));
    });
  });

  describe('Import UB Invest : la page écrit le libellé et la ligne budgétaire (colonnes créées en texte, erreur dite, annulable)', function () {
    // Les autres suites éteignent la copie du libellé (voir tests/loader.js) : celle-ci l'allume, et le dernier test de la série la rééteint.
    let realKnown = null; // la vraie lecture du schéma, rendue aux suites suivantes par le dernier test
    async function setup(opts = {}) {
      window.__SUIVI_NO_OPE_INFO__ = false;
      if (!realKnown) realKnown = window.CoreGrist.knownColumns;
      window.__mockSetTable('Import_Financements', columnar(withIds(opts.journal || [exportLine()])));
      window.__mockSetTable('Projets', columnar([projet()])); window.__mockSetTable('Lignes_OPE', columnar([ligne(opts.ligne || {})]));
      window.__mockSetTable('Programmes', columnar(PROGRAMMES)); window.__mockSetTable('Structures', columnar(STRUCT));
      window.__mockSetTable('Import_Lots', columnar([]));
      window.__TEST_CALLS__.length = 0;
      window.CoreGrist.knownColumns = opts.known || (() => null);
      P().resetState(); await P().open();
    }
    async function write() {
      click(byId('ih-write-open'));
      const box = byId('ih-ack'); box.checked = true; fire(box, 'change');
      click(byId('ih-write'));
      await waitFor(() => document.querySelector('.ih-banner, .ih-bilan'), 'résultat de l\'écriture');
    }
    const calls = type => window.__TEST_CALLS__.filter(call => call.type === type);

    it('« Écrire » crée les deux colonnes en TEXTE, pose les textes sur la ligne par son id, le dit, et la relecture ne trouve plus rien à écrire', async function () {
      await setup();
      assertEqual(P().state.table.plan.counts.libellesEcrits, 1);
      await write();
      const added = calls('AddColumn').filter(call => call.table === 'Lignes_OPE' && [COL_LIB, COL_LIG].includes(call.colId));
      assertDeepEqual(added.map(call => call.colId).sort(), [COL_LIB, COL_LIG].sort(), 'les deux colonnes créées');
      assertTrue(added.every(call => call.colInfo.type === 'Text'), 'type Texte');
      const lignes = await CoreGrist.getTable('Lignes_OPE');
      assertEqual(lignes.length, 1, 'aucune ligne OPE créée'); assertEqual(lignes[0].id, 1); assertEqual(lignes[0][COL_LIB], LIB); assertEqual(lignes[0][COL_LIG], LIG);
      assertEqual(P().state.bilan.problems.length, 0, JSON.stringify(P().state.bilan.problems));
      assertIncludes((document.querySelector('.ih-banner, .ih-bilan') || {}).textContent.replace(/\s+/g, ' '), 'colonnes créées dans Lignes_OPE pour le libellé et la ligne budgétaire');
      assertEqual(P().state.table.plan.counts.libellesEcrits, 0, 'relu : plus rien à écrire');
    });

    it('une colonne déjà là (Libelle_Operation_IGEO) est reprise telle quelle : seule la ligne budgétaire est créée, le texte saisi est remplacé avec sa valeur d\'avant au récap', async function () {
      await setup({ ligne: { [COL_LIB]: 'Libellé saisi à la main' } });
      const known = new Set(['N_OPE', 'installe_chez', 'Montant_attribue', 'Date_fin_OPE', 'Date_ouverture_OPE', COL_LIB]);
      window.CoreGrist.knownColumns = table => (table === 'Lignes_OPE' ? known : null);
      P().resetState(); await P().open();
      const recap = window.ImportRecap.build(P().state.table);
      assertIncludes(flat(recap.sections.libelles.rows), 'avant Libellé saisi à la main');
      await write();
      const added = calls('AddColumn').filter(call => call.table === 'Lignes_OPE').map(call => call.colId);
      assertTrue(added.includes(COL_LIG) && !added.includes(COL_LIB), `créées : ${added.join(', ')}`);
      assertEqual((await CoreGrist.getTable('Lignes_OPE'))[0][COL_LIB], LIB);
    });

    it('Grist refuse l\'écriture de la ligne OPE : l\'erreur exacte est dite, aucun texte n\'est posé', async function () {
      await setup();
      const api = CoreGrist.gristInstance.docApi, original = api.applyUserActions;
      api.applyUserActions = function (actions, ...rest) {
        if ((actions || []).some(a => a[0] === 'UpdateRecord' && a[1] === 'Lignes_OPE')) return Promise.reject(new Error('Grist refuse la ligne OPE : droits insuffisants'));
        return original.call(api, actions, ...rest);
      };
      try { await write(); } finally { api.applyUserActions = original; }
      const shown = (document.querySelector('.ih-banner, .ih-bilan') || {}).textContent + ' ' + JSON.stringify(P().state.bilan && P().state.bilan.error);
      assertIncludes(shown, 'droits insuffisants');
      assertEqual(((await CoreGrist.getTable('Lignes_OPE'))[0][COL_LIB]) || '', '', 'aucun libellé posé');
    });

    it('Grist refuse de CRÉER les colonnes : l\'erreur est dite et rien n\'est écrit', async function () {
      await setup();
      const api = CoreGrist.gristInstance.docApi, original = api.applyUserActions;
      api.applyUserActions = function (actions, ...rest) {
        if ((actions || []).some(a => a[0] === 'AddColumn' && a[1] === 'Lignes_OPE')) return Promise.reject(new Error('droits de structure insuffisants'));
        return original.call(api, actions, ...rest);
      };
      try { await write(); } finally { api.applyUserActions = original; }
      const shown = (document.querySelector('.ih-banner, .ih-bilan') || {}).textContent + ' ' + JSON.stringify(P().state.bilan && P().state.bilan.error);
      assertIncludes(shown, 'droits de structure insuffisants'); assertIncludes(shown, 'Rien n\'a été écrit');
      assertEqual(((await CoreGrist.getTable('Lignes_OPE'))[0][COL_LIB]) || '', '');
    });

    it('« Annuler ce lot » remet le texte d\'avant (vide, ou celui saisi à la main)', async function () {
      await setup({ ligne: { [COL_LIB]: 'Libellé saisi à la main' } });
      const known = new Set(['N_OPE', 'installe_chez', 'Montant_attribue', 'Date_fin_OPE', 'Date_ouverture_OPE', COL_LIB]);
      window.CoreGrist.knownColumns = table => (table === 'Lignes_OPE' ? known : null);
      P().resetState(); await P().open();
      await write();
      assertEqual((await CoreGrist.getTable('Lignes_OPE'))[0][COL_LIB], LIB);
      click(document.querySelector('[data-ih-undo]'));
      await waitFor(() => document.querySelector('[data-ih-undo-confirm]'), 'confirmation');
      click(document.querySelector('[data-ih-undo-confirm]'));
      await waitFor(() => /Lot annulé/.test(document.querySelector('.ih-banner').textContent), 'annulation');
      const back = (await CoreGrist.getTable('Lignes_OPE'))[0];
      assertEqual(back[COL_LIB], 'Libellé saisi à la main', 'le texte saisi est revenu'); assertEqual(back[COL_LIG] || '', '', 'la ligne budgétaire revient vide');
    });

    it('une colonne à formule : rien n\'y est écrit, l\'autre texte l\'est, et le bilan nomme la colonne refusée (jamais en silence)', async function () {
      const original = CoreGrist.isFormulaColumn;
      CoreGrist.isFormulaColumn = (table, col) => (table === 'Lignes_OPE' && col === COL_LIB) || original.call(CoreGrist, table, col);
      try {
        await setup();
        assertDeepEqual(P().state.table.plan.infoRefusees, [COL_LIB]);
        await write();
        const back = (await CoreGrist.getTable('Lignes_OPE'))[0];
        assertEqual(back[COL_LIB] || '', '', 'la colonne à formule n\'est jamais écrite'); assertEqual(back[COL_LIG], LIG, 'l\'autre texte, lui, l\'est');
        const shown = (document.querySelector('.ih-banner, .ih-bilan') || {}).textContent.replace(/\s+/g, ' ');
        assertIncludes(shown, `« ${COL_LIB} » de Lignes_OPE est une colonne à formule`);
      } finally { CoreGrist.isFormulaColumn = original; }
    });

    it('la colonne facultative « Libellé OPE » montre ce qu\'UB Invest donne et ce qui sera écrit', async function () {
      await setup();
      const same = document.querySelector('[data-ih-filter="same"]'); if (same) same.click(); // aucun écart de cellule : le projet est dans « Inchangés » (le texte s'écrit avec lui, comme les montants)
      const menuBtn = byId('ih-cols-btn'); assertTrue(!!menuBtn, 'le menu Colonnes existe');
      click(menuBtn);
      const item = document.querySelector('[data-ih-col="lib"]'); assertTrue(!!item, 'l\'entrée « Libellé OPE » est au menu');
      assertIncludes(item.textContent, 'Libellé OPE'); assertIncludes(item.textContent, '1', 'le nombre de projets qui ont une valeur');
      click(item);
      const cell = document.querySelector('td.ih-xc-lib'); assertTrue(!!cell, 'la colonne est affichée');
      assertIncludes(cell.textContent, LIB); assertIncludes(cell.textContent, LIG);
      assertTrue(cell.classList.contains('is-write'), 'barre bleue : ce sera écrit');
      assertIncludes(cell.getAttribute('title'), 'Sera écrit dans Lignes_OPE');
    });

    it('(nettoyage) la copie du libellé est rééteinte et la lecture du schéma rendue aux suites suivantes (tests/loader.js)', function () {
      window.__SUIVI_NO_OPE_INFO__ = true;
      if (realKnown) window.CoreGrist.knownColumns = realKnown;
      assertTrue(window.__SUIVI_NO_OPE_INFO__);
    });
  });
})();
