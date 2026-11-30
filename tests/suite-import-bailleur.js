/**
 * Non-regression suite : le bailleur de l'OPE noté par l'import financier — 30/11/2026.
 *
 * Antoine : « tu vérifies à un moment que le financeur soit bien InnovationS ? le programme commence en 2022/3 et là je vois des projets dès 2017/2019, sûrement Idex » puis
 * « mais oui il faut noter le bailleur sur l'OPE, c'est super important, et j'en ferai un champ rapporté sur Projet ».
 *
 *  - le « Financeur » de l'export est noté dans `Lignes_OPE.Bailleur` (liste de choix créée par le widget) : InnovationS et Idex écrits comme dans Projets.Bailleur, tout autre tel quel ;
 *  - l'import AJOUTE des bailleurs, il n'en retire jamais (un bailleur saisi à la main reste) ; une OPE à plusieurs financeurs en a plusieurs ;
 *  - une ligne OPE déjà dans Grist sans son bailleur devient « à compléter » (rattrapage des imports d'avant), une ligne à jour ne bouge pas ;
 *  - rien n'est exclu de l'écriture : un filtre « Financeur » dans la barre ne fait que réduire la liste.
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
  const NOW = Date.UTC(2026, 10, 30);
  const STRUCTURES = [{ id: 1, Acronyme: 'DR', Nom_Complet: 'Délégation régionale' }];
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }];
  const exportLine = (extra = {}) => Object.assign({
    id: 1, Lot: '2026-11-30T09:00:00Z', Programme: 'FARE', Projet: 'Projet A', Financeur: 'InnovationS', N_OPE: 'OPE-A', Ligne_budgetaire: 'CRB / SO', Date_debut: UTC(2024, 1, 1),
    Date_fin: UTC(2027, 12, 31), Structure: 'DR', Montant_attribue: 1000
  }, extra);
  const projet = (extra = {}) => Object.assign({ id: 10, Acronyme: 'PA', Projet: 'Projet A', Programme: 1, Ligne_OPE: ['L', 1], Date_debut_Projet: UTC(2024, 1, 1), Date_de_fin_Projet: UTC(2027, 12, 31), Statut_operationnel_projet: 'En cours' }, extra);
  const ligne = (extra = {}) => Object.assign({ id: 1, N_OPE: 'OPE-A', installe_chez: 1, Type_ligne_OPE: 'Projet' }, extra);

  function build({ journal, projets = [projet()], lignes = [ligne()], withBailleur = true }) {
    const rows = journal.map((row, i) => Object.assign({ id: i + 1 }, row, { id: i + 1 }));
    const lines = L().latestVersions(rows).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
    const ctx = L().buildContext({ projets, lignes, programmes: PROGRAMMES, structures: STRUCTURES, withBailleur });
    const matches = new Map(grouped.entries.map(entry => [entry.key, L().matchEntry(entry, ctx)]));
    const table = L().buildTable({ entries: grouped.entries, matches, decisions: new Map(), edits: new Map(), ctx, now: NOW });
    return { table, entries: grouped.entries, row: table.rows[0], line: table.rows[0].lines[0] };
  }
  const opeOps = table => table.plan.phase1.filter(op => op.table === 'Lignes_OPE');

  describe('Import — bailleur de l\'OPE : règles pures', function () {
    it('le financeur de l\'export devient le bailleur : InnovationS et Idex écrits comme dans Projets.Bailleur, tout autre financeur tel quel', function () {
      assertEqual(L().bailleurLabel('InnovationS'), 'InnovationS'); assertEqual(L().bailleurLabel(' innovations '), 'InnovationS');
      assertEqual(L().bailleurLabel('IDEX'), 'Idex'); assertEqual(L().bailleurLabel('ANR'), 'ANR'); assertEqual(L().bailleurLabel(''), '');
    });

    it('une cellule ChoiceList se lit sous toutes ses formes : [\'L\', …], tableau simple, texte séparé par des virgules, vide', function () {
      assertDeepEqual(L().choiceListOf(['L', 'Idex', 'ANR']), ['Idex', 'ANR']); assertDeepEqual(L().choiceListOf(['Idex']), ['Idex']);
      assertDeepEqual(L().choiceListOf('Idex, ANR'), ['Idex', 'ANR']); assertDeepEqual(L().choiceListOf(null), []); assertDeepEqual(L().choiceListOf(['L']), []);
    });

    it('la colonne : liste de choix (jamais une formule), InnovationS et Idex toujours proposés plus les financeurs de l\'export, avec une bulle d\'aide', function () {
      const def = L().bailleurColumnDef(['ANR', 'Idex']);
      assertEqual(def.id, 'Bailleur'); assertEqual(def.type, 'ChoiceList'); assertFalse(def.isFormula);
      assertDeepEqual(JSON.parse(def.widgetOptions).choices, ['InnovationS', 'Idex', 'ANR']); assertIncludes(def.description, 'champ rapporté');
    });

    it('une OPE à plusieurs financeurs a plusieurs bailleurs ; un projet les cumule', function () {
      const { entries } = build({ journal: [exportLine(), exportLine({ id: 2, Financeur: 'Idex', Ligne_budgetaire: 'CRB / SO 2' })], lignes: [], projets: [] });
      assertDeepEqual(entries[0].opes[0].bailleurs, ['InnovationS', 'Idex']); assertDeepEqual(entries[0].bailleurs, ['InnovationS', 'Idex']);
    });

    it('ligne OPE déjà dans Grist SANS bailleur : elle est à compléter (rattrapage des imports d\'avant), le bailleur s\'écrit en liste [\'L\', …]', function () {
      const { table, line, row } = build({ journal: [exportLine({ Financeur: 'Idex' })] });
      assertTrue(line.bailleur.write); assertEqual(line.state, 'fill'); assertEqual(row.state, 'mod');
      const op = opeOps(table).find(item => item.kind === 'update');
      assertDeepEqual(op.fields.Bailleur, ['L', 'Idex']); assertEqual(op.before.Bailleur, null, 'l\'ancienne valeur est gardée pour l\'annulation du lot');
      assertEqual(table.plan.counts.bailleursEcrits, 1); assertDeepEqual(table.plan.neededBailleurs, ['Idex']);
    });

    it('bailleur déjà noté (même écrit autrement) : rien à écrire, la ligne reste « inchangée »', function () {
      const { table, line, row } = build({ journal: [exportLine()], lignes: [ligne({ Bailleur: ['L', 'innovations'] })] });
      assertFalse(line.bailleur.write); assertEqual(row.state, 'same');
      assertFalse(opeOps(table).some(op => op.fields && 'Bailleur' in op.fields)); assertEqual(table.plan.counts.bailleursEcrits, 0); assertEqual(table.plan.neededBailleurs.length, 0);
    });

    it('un bailleur saisi à la main reste : l\'import AJOUTE, il ne retire jamais', function () {
      const { table } = build({ journal: [exportLine()], lignes: [ligne({ Bailleur: ['L', 'Idex'] })] });
      assertDeepEqual(opeOps(table).find(item => item.kind === 'update').fields.Bailleur, ['L', 'Idex', 'InnovationS']);
    });

    it('la colonne lue en tableau simple (sans le repère \'L\') est comprise de même', function () {
      const { table } = build({ journal: [exportLine()], lignes: [ligne({ Bailleur: ['Idex'] })] });
      assertDeepEqual(opeOps(table).find(item => item.kind === 'update').fields.Bailleur, ['L', 'Idex', 'InnovationS']);
    });

    it('une ligne OPE à créer reçoit d\'emblée tous les bailleurs de l\'export', function () {
      const { table } = build({ journal: [exportLine({ N_OPE: 'OPE-NEW' }), exportLine({ id: 2, N_OPE: 'OPE-NEW', Financeur: 'Idex', Ligne_budgetaire: 'CRB / SO 2' })], projets: [], lignes: [] });
      const add = opeOps(table).find(item => item.kind === 'add');
      assertDeepEqual(add.fields.Bailleur, ['L', 'InnovationS', 'Idex']); assertEqual(table.plan.counts.bailleursEcrits, 1);
    });

    it('sans l\'option withBailleur (autres écrans, anciens appels), rien n\'est ajouté au plan', function () {
      const { table, line } = build({ journal: [exportLine({ Financeur: 'Idex' })], withBailleur: false });
      assertFalse(line.bailleur.write); assertFalse(opeOps(table).some(op => op.fields && 'Bailleur' in op.fields)); assertEqual(table.plan.counts.bailleursEcrits, 0);
    });

    it('une OPE partagée (OPE RH) a les bailleurs de toutes ses lignes d\'export', function () {
      const rows = [exportLine({ Projet: 'Projet A', N_OPE: 'RH-1' }), exportLine({ id: 2, Projet: 'Projet B', N_OPE: 'RH-1', Financeur: 'Idex' })];
      const lines = L().latestVersions(rows).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
      grouped.entries.forEach(entry => assertDeepEqual(entry.opes[0].bailleurs, ['InnovationS', 'Idex']));
    });
  });

  describe('Import — bailleur de l\'OPE : la page', function () {
    async function setup({ journal, lignes = [ligne()], projets = [projet()] }) {
      window.__mockSetTable('Import_Financements', columnar(journal.map((row, i) => Object.assign({}, row, { id: i + 1 }))));
      window.__mockSetTable('Projets', columnar(projets));
      window.__mockSetTable('Lignes_OPE', columnar(lignes));
      window.__mockSetTable('Programmes', columnar(PROGRAMMES));
      window.__mockSetTable('Structures', columnar(STRUCTURES));
      P().resetState();
      await P().open();
    }
    async function write() {
      click(byId('ih-write-open'));
      window.__TEST_CALLS__.length = 0;
      const box = byId('ih-ack'); box.checked = true; fire(box, 'change');
      click(byId('ih-write'));
      await waitFor(() => document.querySelector('.ih-banner'), 'résultat de l\'écriture');
    }

    it('la puce de la ligne montre le bailleur (en bleu : à noter) ; l\'écriture crée la colonne avec les choix de l\'export puis note le bailleur ; une fois relu, tout est à jour', async function () {
      await setup({ journal: [exportLine({ Financeur: 'Idex' })] });
      const tag = document.querySelector('.ih-ln .ih-bail');
      assertEqual(tag.textContent.trim(), 'Idex'); assertTrue(tag.classList.contains('is-fill')); assertTrue(tag.classList.contains('is-other'));
      assertEqual(P().state.table.plan.counts.bailleursEcrits, 1);
      click(byId('ih-write-open'));
      assertIncludes(byId('ih-write-modal').textContent, '1 ligne OPE avec son bailleur');
      await write();
      const added = window.__TEST_CALLS__.filter(call => call.type === 'AddColumn' && call.table === 'Lignes_OPE' && call.colId === 'Bailleur');
      assertEqual(added.length, 1, 'la colonne « Bailleur » est créée'); assertEqual(added[0].colInfo.type, 'ChoiceList');
      assertDeepEqual(JSON.parse(added[0].colInfo.widgetOptions).choices, ['InnovationS', 'Idex']);
      assertIncludes(document.querySelector('.ih-banner').textContent, 'Colonne « Bailleur » créée dans Lignes_OPE');
      const lignes = await CoreGrist.getTable('Lignes_OPE');
      assertDeepEqual(lignes[0].Bailleur, ['L', 'Idex']); assertEqual(lignes[0].installe_chez, 1, 'les autres colonnes de la ligne ne sont pas touchées');
      // Relecture : plus rien à écrire pour le bailleur, le bilan ne signale aucun problème.
      assertEqual(P().state.table.plan.counts.bailleursEcrits, 0, 'le bailleur est relu depuis Grist : plus à compléter');
      assertEqual(P().state.bilan.problems.length, 0, JSON.stringify(P().state.bilan.problems));
    });

    it('une liste de choix qui a déjà la colonne : un nouveau financeur de l\'export est ajouté à ses choix, sans recréer la colonne', async function () {
      await setup({ journal: [exportLine({ Financeur: 'ANR' })], lignes: [ligne({ Bailleur: ['L', 'InnovationS'] })] });
      assertEqual(P().state.table.plan.counts.bailleursEcrits, 1);
      await write();
      assertFalse(window.__TEST_CALLS__.some(call => call.type === 'AddColumn' && call.colId === 'Bailleur'), 'la colonne existe déjà (elle est dans la ligne lue)');
      const lignes = await CoreGrist.getTable('Lignes_OPE');
      assertDeepEqual(lignes[0].Bailleur, ['L', 'InnovationS', 'ANR'], 'le bailleur s\'ajoute à celui déjà noté');
    });

    it('un bailleur déjà noté : puce grise, rien à écrire, aucune colonne créée', async function () {
      await setup({ journal: [exportLine()], lignes: [ligne({ Bailleur: ['L', 'InnovationS'] })] });
      document.querySelector('[data-ih-filter="same"]').click();
      const tag = document.querySelector('.ih-ln .ih-bail');
      assertTrue(!!tag && !tag.classList.contains('is-fill') && !tag.classList.contains('is-other'));
      assertEqual(P().state.table.plan.counts.bailleursEcrits, 0); assertEqual(P().state.table.plan.neededBailleurs.length, 0);
    });

    it('le panneau de la ligne donne le bailleur parmi les faits', async function () {
      await setup({ journal: [exportLine({ Financeur: 'Idex' })] });
      document.querySelector('.ih-ln').click();
      assertIncludes(byId('ih-edit').textContent, 'Bailleur'); assertIncludes(byId('ih-edit').textContent, 'sera complété : Idex');
    });
  });

  describe('Import — filtre « Financeur » de la barre', function () {
    const journal = () => [
      exportLine({ Projet: 'Alpha courant', N_OPE: 'OPE-A' }),
      exportLine({ id: 2, Projet: 'Beta ancien', N_OPE: 'OPE-OLD', Financeur: 'Idex' })
    ];
    async function setup(lines) {
      window.__mockSetTable('Import_Financements', columnar(lines.map((row, i) => Object.assign({}, row, { id: i + 1 }))));
      window.__mockSetTable('Projets', columnar([]));
      window.__mockSetTable('Lignes_OPE', columnar([]));
      window.__mockSetTable('Programmes', columnar(PROGRAMMES));
      window.__mockSetTable('Structures', columnar(STRUCTURES));
      P().resetState();
      await P().open();
    }
    const names = () => Array.from(document.querySelectorAll('.ih-grid tbody tr')).map(tr => tr.textContent).join(' | ');

    it('l\'export cite deux financeurs : le sélecteur est dans la barre (pas une ligne de plus), avec le nombre de projets ; filtrer réduit la liste, sans rien exclure de l\'écriture', async function () {
      await setup(journal());
      const select = byId('ih-bailleur');
      assertTrue(!!select && select.closest('.ih-bar') !== null, 'dans la barre existante');
      assertDeepEqual(Array.from(select.options).map(o => o.textContent), ['Tous les financeurs', 'InnovationS (1)', 'Idex (1)']);
      assertIncludes(names(), 'Beta ancien'); assertIncludes(names(), 'Alpha courant');
      const before = P().state.table.plan.actionCount;
      select.value = 'Idex'; fire(select, 'change');
      assertIncludes(names(), 'Beta ancien'); assertFalse(names().includes('Alpha courant'), 'le projet InnovationS est masqué : ' + names());
      assertEqual(P().state.table.plan.actionCount, before, 'le filtre ne change rien à ce qui sera écrit');
      assertTrue(byId('ih-bailleur').parentElement.classList.contains('is-on'));
    });

    it('le choix est retenu dans ce navigateur (rouvrir la page garde le filtre) et « Tous les financeurs » l\'efface', async function () {
      await setup(journal());
      const select = byId('ih-bailleur'); select.value = 'Idex'; fire(select, 'change');
      assertEqual(localStorage.getItem('suiviProjetInnovationS:importFinanceur'), 'Idex');
      const select2 = byId('ih-bailleur'); select2.value = ''; fire(select2, 'change');
      assertEqual(localStorage.getItem('suiviProjetInnovationS:importFinanceur'), null);
      assertIncludes(names(), 'Alpha courant');
    });

    it('un seul financeur dans l\'export : aucun sélecteur (rien à filtrer, la barre ne grandit pas)', async function () {
      await setup([exportLine()]);
      assertTrue(!byId('ih-bailleur'));
    });
  });
}());
