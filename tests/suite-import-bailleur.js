/**
 * Non-regression suite : le bailleur de l'OPE noté par l'import financier — 30/11/2026.
 *
 * Antoine : « tu vérifies à un moment que le financeur soit bien InnovationS ? le programme commence en 2022/3 et là je vois des projets dès 2017/2019, sûrement Idex » puis
 * « mais oui il faut noter le bailleur sur l'OPE, c'est super important, et j'en ferai un champ rapporté sur Projet » puis (15:25) « le typage de la colonne bailleur prend le nom
 * de la table Grands programmes ».
 *
 *  - le « Financeur » de l'export est noté dans `Lignes_OPE.Bailleur`, une LISTE DE RÉFÉRENCES vers `Grands_Programmes` (InnovationS, PUI, DReaM, ACT, IdEx), créée par le widget ;
 *  - le financeur se rapproche d'une ligne de cette table par son nom ou son acronyme (accents et casse ignorés) ; un financeur absent de la table n'est pas écrit, il est signalé ;
 *  - l'import AJOUTE des bailleurs, il n'en retire jamais (un bailleur saisi à la main reste) ; une OPE à plusieurs financeurs en a plusieurs ;
 *  - une colonne « Bailleur » d'avant (liste de choix) est convertie, ses noms reportés en références ;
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
  const norm = text => String(text || '').replace(/\s+/g, ' ').trim();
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
  // La table « Grands programmes » du document d'Antoine.
  const GRANDS = [{ id: 1, Nom: 'InnovationS' }, { id: 2, Nom: 'PUI' }, { id: 3, Nom: 'DReaM' }, { id: 4, Nom: 'ACT' }, { id: 5, Nom: 'IdEx' }];
  const exportLine = (extra = {}) => Object.assign({
    id: 1, Lot: '2026-11-30T09:00:00Z', Programme: 'FARE', Projet: 'Projet A', Financeur: 'InnovationS', N_OPE: 'OPE-A', Ligne_budgetaire: 'CRB / SO', Date_debut: UTC(2024, 1, 1),
    Date_fin: UTC(2027, 12, 31), Structure: 'DR', Montant_attribue: 1000
  }, extra);
  const projet = (extra = {}) => Object.assign({ id: 10, Acronyme: 'PA', Projet: 'Projet A', Programme: 1, Ligne_OPE: ['L', 1], Date_debut_Projet: UTC(2024, 1, 1), Date_de_fin_Projet: UTC(2027, 12, 31), Statut_operationnel_projet: 'En cours' }, extra);
  const ligne = (extra = {}) => Object.assign({ id: 1, N_OPE: 'OPE-A', installe_chez: 1, Type_ligne_OPE: 'Projet' }, extra);

  function build({ journal, projets = [projet()], lignes = [ligne()], withBailleur = true, grandsProgrammes = GRANDS }) {
    const rows = journal.map((row, i) => Object.assign({ id: i + 1 }, row, { id: i + 1 }));
    const lines = L().latestVersions(rows).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
    const ctx = L().buildContext({ projets, lignes, programmes: PROGRAMMES, structures: STRUCTURES, withBailleur, grandsProgrammes });
    const matches = new Map(grouped.entries.map(entry => [entry.key, L().matchEntry(entry, ctx)]));
    const table = L().buildTable({ entries: grouped.entries, matches, decisions: new Map(), edits: new Map(), ctx, now: NOW });
    return { table, entries: grouped.entries, row: table.rows[0], line: table.rows[0].lines[0], ctx };
  }
  const opeOps = table => table.plan.phase1.filter(op => op.table === 'Lignes_OPE');

  describe('Import — bailleur de l\'OPE : règles pures', function () {
    it('la colonne : liste de références vers Grands programmes (jamais une formule, jamais une liste de choix), colonne affichée Nom, avec une bulle d\'aide', function () {
      const def = L().bailleurColumnDef();
      assertEqual(def.id, 'Bailleur'); assertEqual(def.type, 'RefList:Grands_Programmes'); assertFalse(def.isFormula);
      assertDeepEqual(def.display, { column: 'Nom' }); assertIncludes(def.description, 'champ rapporté');
      assertEqual(L().BAILLEUR_TABLE, 'Grands_Programmes');
    });

    it('une cellule RefList se lit en numéros : [\'L\', 1, 5], un numéro seul, vide ; un texte (reste d\'une liste de choix) ne compte pas comme numéro', function () {
      assertDeepEqual(L().bailleurIdsOf(['L', 1, 5]), [1, 5]); assertDeepEqual(L().bailleurIdsOf(5), [5]);
      assertDeepEqual(L().bailleurIdsOf(null), []); assertDeepEqual(L().bailleurIdsOf(['L']), []); assertDeepEqual(L().bailleurIdsOf(['L', 'IdEx']), []);
    });

    it('le financeur de l\'export se rapproche d\'un grand programme par son nom (casse et accents ignorés) ou son acronyme ; le bailleur est écrit comme dans la table', function () {
      const { line, ctx } = build({ journal: [exportLine({ Financeur: 'IDEX' })], grandsProgrammes: GRANDS.concat([{ id: 6, Nom: 'Programme Défis', Acronymes: 'DEFIS' }]) });
      assertDeepEqual(line.bailleur.eIds, [5]); assertDeepEqual(line.bailleur.e, ['IdEx']);
      assertEqual(ctx.grands.byN.get(L().normalize('défis')).id, 6, 'l\'acronyme rapproche aussi');
    });

    it('une OPE à plusieurs financeurs a plusieurs bailleurs ; un projet les cumule', function () {
      const { entries, line } = build({ journal: [exportLine(), exportLine({ id: 2, Financeur: 'IdEx', Ligne_budgetaire: 'CRB / SO 2' })], lignes: [], projets: [] });
      assertDeepEqual(entries[0].opes[0].bailleurs, ['InnovationS', 'IdEx']); assertDeepEqual(entries[0].bailleurs, ['InnovationS', 'IdEx']);
      assertDeepEqual(line.bailleur.eIds, [1, 5]);
    });

    it('ligne OPE déjà dans Grist SANS bailleur : elle est à compléter (rattrapage des imports d\'avant), le bailleur s\'écrit en liste de références [\'L\', 5]', function () {
      const { table, line, row } = build({ journal: [exportLine({ Financeur: 'IdEx' })] });
      assertTrue(line.bailleur.write); assertEqual(line.state, 'fill'); assertEqual(row.state, 'mod');
      const op = opeOps(table).find(item => item.kind === 'update');
      assertDeepEqual(op.fields.Bailleur, ['L', 5]); assertEqual(op.before.Bailleur, null, 'l\'ancienne valeur est gardée pour l\'annulation du lot');
      assertEqual(table.plan.counts.bailleursEcrits, 1); assertTrue(table.plan.neededBailleur); assertEqual(table.plan.bailleursInconnus.length, 0);
    });

    it('bailleur déjà noté : rien à écrire, la ligne reste « inchangée »', function () {
      const { table, line, row } = build({ journal: [exportLine()], lignes: [ligne({ Bailleur: ['L', 1] })] });
      assertFalse(line.bailleur.write); assertEqual(row.state, 'same');
      assertFalse(opeOps(table).some(op => op.fields && 'Bailleur' in op.fields)); assertEqual(table.plan.counts.bailleursEcrits, 0); assertFalse(table.plan.neededBailleur);
    });

    it('un bailleur saisi à la main reste : l\'import AJOUTE, il ne retire jamais', function () {
      const { table } = build({ journal: [exportLine()], lignes: [ligne({ Bailleur: ['L', 5] })] });
      assertDeepEqual(opeOps(table).find(item => item.kind === 'update').fields.Bailleur, ['L', 5, 1]);
    });

    it('une ligne à créer reçoit d\'emblée tous les bailleurs de l\'export', function () {
      const { table } = build({ journal: [exportLine({ N_OPE: 'OPE-NEW' }), exportLine({ id: 2, N_OPE: 'OPE-NEW', Financeur: 'IdEx', Ligne_budgetaire: 'CRB / SO 2' })], projets: [], lignes: [] });
      const add = opeOps(table).find(item => item.kind === 'add');
      assertDeepEqual(add.fields.Bailleur, ['L', 1, 5]); assertEqual(table.plan.counts.bailleursEcrits, 1);
    });

    it('un financeur absent de Grands programmes n\'est pas écrit : il est signalé (à ajouter dans la table), les autres bailleurs s\'écrivent', function () {
      const { table, line } = build({ journal: [exportLine({ Financeur: 'ANR' }), exportLine({ id: 2, Financeur: 'IdEx', Ligne_budgetaire: 'CRB / SO 2' })] });
      assertDeepEqual(line.bailleur.unknown, ['ANR']); assertDeepEqual(table.plan.bailleursInconnus, ['ANR']);
      assertDeepEqual(opeOps(table).find(item => item.kind === 'update').fields.Bailleur, ['L', 5]);
    });

    it('01/12/2026 (Antoine : « le truc en orange, c\'est forcément dans les projets à régler ? pas dans ceux qui seront écrits ? ») : les financeurs absents sont chiffrés sur les projets ÉCRITS seulement', function () {
      const journal = [exportLine({ Financeur: 'ANR' }), exportLine({ id: 2, Projet: 'Projet B', N_OPE: 'OPE-B', Programme: 'Programme inconnu', Financeur: 'ANR' }), exportLine({ id: 3, Projet: 'Projet B', N_OPE: 'OPE-B', Programme: 'Programme inconnu', Financeur: 'MESRI', Ligne_budgetaire: 'CRB / SO 2' })];
      const { table } = build({ journal, projets: [projet(), projet({ id: 11, Acronyme: 'PB', Projet: 'Projet B', Ligne_OPE: ['L', 2] })], lignes: [ligne(), ligne({ id: 2, N_OPE: 'OPE-B' })] });
      assertEqual(table.todo, 1, 'Projet B est à régler (programme inconnu)');
      assertDeepEqual(table.plan.bailleursManquants, [{ name: 'ANR', lignes: 1, projets: 1 }], 'seul le projet écrit compte ; MESRI (projet à régler) n\'est pas signalé');
    });

    it('seulement un financeur inconnu : rien à écrire pour le bailleur, la ligne reste « inchangée » et le financeur est signalé', function () {
      const { table, line, row } = build({ journal: [exportLine({ Financeur: 'ANR' })] });
      assertFalse(line.bailleur.write); assertEqual(row.state, 'same'); assertDeepEqual(table.plan.bailleursInconnus, ['ANR']); assertFalse(table.plan.neededBailleur);
    });

    it('une colonne d\'avant (liste de choix, des noms) : ses noms reconnus comptent comme déjà notés, l\'écriture ne les efface pas, et l\'annulation les restitue en références', function () {
      const { table } = build({ journal: [exportLine({ Financeur: 'IdEx' })], lignes: [ligne({ Bailleur: ['L', 'InnovationS'] })] });
      const op = opeOps(table).find(item => item.kind === 'update');
      assertDeepEqual(op.fields.Bailleur, ['L', 1, 5]); assertDeepEqual(op.before.Bailleur, ['L', 1], 'jamais des noms dans une colonne de références');
    });

    it('sans l\'option withBailleur (autres écrans, anciens appels), ou sans table Grands programmes lisible/remplie, rien n\'est ajouté au plan', function () {
      [build({ journal: [exportLine({ Financeur: 'IdEx' })], withBailleur: false }), build({ journal: [exportLine({ Financeur: 'IdEx' })], grandsProgrammes: [] })].forEach(({ table, line }) => {
        assertFalse(line.bailleur.write); assertFalse(opeOps(table).some(op => op.fields && 'Bailleur' in op.fields)); assertEqual(table.plan.counts.bailleursEcrits, 0); assertFalse(table.plan.neededBailleur);
      });
    });

    it('une OPE partagée (OPE RH) a les bailleurs de toutes ses lignes d\'export', function () {
      const rows = [exportLine({ Projet: 'Projet A', N_OPE: 'RH-1' }), exportLine({ id: 2, Projet: 'Projet B', N_OPE: 'RH-1', Financeur: 'IdEx' })];
      const lines = L().latestVersions(rows).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
      grouped.entries.forEach(entry => assertDeepEqual(entry.opes[0].bailleurs, ['InnovationS', 'IdEx']));
    });
  });

  describe('Import — bailleur de l\'OPE : la page', function () {
    async function setup({ journal, lignes = [ligne()], projets = [projet()], grands = GRANDS, meta = null }) {
      window.__mockSetTable('Import_Financements', columnar(journal.map((row, i) => Object.assign({}, row, { id: i + 1 }))));
      window.__mockSetTable('Projets', columnar(projets));
      window.__mockSetTable('Lignes_OPE', columnar(lignes));
      window.__mockSetTable('Programmes', columnar(PROGRAMMES));
      window.__mockSetTable('Structures', columnar(STRUCTURES));
      if (grands) window.__mockSetTable('Grands_Programmes', columnar(grands));
      if (meta) { window.__mockSetTable('_grist_Tables', meta.tables); window.__mockSetTable('_grist_Tables_column', meta.columns); await CoreGrist.loadColumnDescriptions(); }
      window.SubNav.wire(); window.DashboardPage.setBailleurs('both'); // ces tests lisent aussi les lignes IdEx / MESRI : le financeur du sous-header (InnovationS par défaut) ne doit rien masquer
      P().resetState();
      await P().open();
    }
    // Métadonnées Grist : Lignes_OPE (table 1) et Grands_Programmes (table 2) ; `bailleurType` = type de la colonne « Bailleur » d'avant (null = pas de colonne).
    function metaOf(bailleurType) {
      const cols = [{ id: 1, parentId: 1, colId: 'N_OPE', type: 'Text' }, { id: 2, parentId: 1, colId: 'installe_chez', type: 'Ref:Structures' }, { id: 3, parentId: 2, colId: 'Nom', type: 'Text' }];
      if (bailleurType) cols.push({ id: 4, parentId: 1, colId: 'Bailleur', type: bailleurType });
      const full = cols.map(col => Object.assign({ description: '', widgetOptions: '', visibleCol: 0, displayCol: 0, isFormula: false, formula: '' }, col));
      const columns = {}; Object.keys(full[0]).forEach(key => { columns[key] = full.map(col => col[key]); });
      return { tables: { id: [1, 2], tableId: ['Lignes_OPE', 'Grands_Programmes'] }, columns };
    }
    async function write() {
      click(byId('ih-write-open'));
      window.__TEST_CALLS__.length = 0;
      const box = byId('ih-ack'); box.checked = true; fire(box, 'change');
      click(byId('ih-write'));
      await waitFor(() => document.querySelector('.ih-banner'), 'résultat de l\'écriture');
    }
    const calls = type => window.__TEST_CALLS__.filter(call => call.type === type);

    it('la puce de la ligne montre le bailleur (en bleu : à noter) ; l\'écriture crée la colonne typée « liste de Grands programmes » avec sa colonne affichée, puis note le bailleur ; une fois relu, tout est à jour', async function () {
      await setup({ journal: [exportLine({ Financeur: 'IDEX' })], meta: metaOf(null) });
      const tag = document.querySelector('.ih-ln .ih-bail');
      assertEqual(tag.textContent.trim(), 'IdEx'); assertTrue(tag.classList.contains('is-fill')); assertTrue(tag.classList.contains('is-other')); assertFalse(tag.classList.contains('is-unknown'), 'IdEx est dans Grands programmes : ce n\'est pas un problème, donc pas d\'orange');
      assertEqual(P().state.table.plan.counts.bailleursEcrits, 1);
      click(byId('ih-write-open'));
      assertIncludes(byId('ih-write-modal').textContent, '1 ligne OPE avec son bailleur');
      await write();
      const added = calls('AddColumn').filter(call => call.table === 'Lignes_OPE' && call.colId === 'Bailleur');
      assertEqual(added.length, 1, 'la colonne « Bailleur » est créée'); assertEqual(added[0].colInfo.type, 'RefList:Grands_Programmes');
      const display = calls('SetDisplayFormula').filter(call => call.table === 'Lignes_OPE');
      assertEqual(display.length, 1, 'la colonne affichée est réglée (jamais un numéro de ligne)'); assertEqual(display[0].formula, '$Bailleur.Nom');
      assertIncludes(document.querySelector('.ih-banner').textContent, 'Colonne « Bailleur » créée dans Lignes_OPE');
      const lignes = await CoreGrist.getTable('Lignes_OPE');
      assertDeepEqual(lignes[0].Bailleur, ['L', 5]); assertEqual(lignes[0].installe_chez, 1, 'les autres colonnes de la ligne ne sont pas touchées');
      // Relecture : plus rien à écrire pour le bailleur, le bilan ne signale aucun problème.
      assertEqual(P().state.table.plan.counts.bailleursEcrits, 0, 'le bailleur est relu depuis Grist : plus à compléter');
      assertEqual(P().state.bilan.problems.length, 0, JSON.stringify(P().state.bilan.problems));
    });

    it('la colonne existe déjà en liste de Grands programmes : un nouveau bailleur s\'ajoute à celui déjà noté, sans recréer ni convertir la colonne', async function () {
      await setup({ journal: [exportLine({ Financeur: 'IdEx' })], lignes: [ligne({ Bailleur: ['L', 1] })], meta: metaOf('RefList:Grands_Programmes') });
      assertEqual(P().state.table.plan.counts.bailleursEcrits, 1);
      await write();
      assertFalse(calls('AddColumn').some(call => call.colId === 'Bailleur'), 'la colonne existe déjà'); assertEqual(calls('ModifyColumn').length, 0, 'déjà du bon type : jamais touchée');
      const lignes = await CoreGrist.getTable('Lignes_OPE');
      assertDeepEqual(lignes[0].Bailleur, ['L', 1, 5], 'le bailleur s\'ajoute à celui déjà noté');
    });

    it('une colonne « Bailleur » d\'avant (liste de choix) est CONVERTIE en liste de Grands programmes : ses noms sont reportés en références, rien n\'est perdu, le bailleur de l\'export s\'ajoute', async function () {
      await setup({ journal: [exportLine({ Financeur: 'IdEx' })], lignes: [ligne({ Bailleur: ['L', 'InnovationS'] })], meta: metaOf('ChoiceList') });
      await write();
      const modified = calls('ModifyColumn').filter(call => call.table === 'Lignes_OPE' && call.colId === 'Bailleur');
      assertEqual(modified.length, 1, 'colonne convertie'); assertEqual(modified[0].colInfo.type, 'RefList:Grands_Programmes');
      assertFalse(calls('AddColumn').some(call => call.colId === 'Bailleur'), 'pas recréée : ses valeurs sont gardées');
      const lignes = await CoreGrist.getTable('Lignes_OPE');
      assertDeepEqual(lignes[0].Bailleur, ['L', 1, 5], 'InnovationS reporté puis IdEx ajouté');
      assertIncludes(document.querySelector('.ih-banner').textContent, 'convertie en liste de Grands programmes');
    });

    it('la conversion est faite à la première écriture même quand ce lot n\'a aucun bailleur à noter ; un nom absent de Grands programmes est perdu ET dit', async function () {
      await setup({ journal: [exportLine()], lignes: [ligne({ Bailleur: ['L', 'InnovationS', 'ANR'] })], meta: metaOf('ChoiceList') });
      assertEqual(P().state.table.plan.counts.bailleursEcrits, 0, 'le bailleur de l\'export est déjà noté');
      // Un autre changement du lot pour que l'écriture ait lieu : le projet n'a pas son statut.
      window.__mockSetTable('Projets', columnar([projet({ Statut_operationnel_projet: null })]));
      P().resetState(); await P().open();
      await write();
      assertEqual(calls('ModifyColumn').filter(call => call.colId === 'Bailleur').length, 1);
      assertDeepEqual((await CoreGrist.getTable('Lignes_OPE'))[0].Bailleur, ['L', 1]);
      assertIncludes(document.querySelector('.ih-banner').textContent, 'Absents de Grands programmes, non reportés'); assertIncludes(document.querySelector('.ih-banner').textContent, 'ANR');
    });

    it('une colonne « Bailleur » d\'un autre type (liste de références vers une autre table) n\'est pas convertie : message clair, rien n\'est écrit', async function () {
      await setup({ journal: [exportLine({ Financeur: 'IdEx' })], lignes: [ligne({ Bailleur: null })], meta: metaOf('RefList:Programmes') });
      await write();
      assertEqual(calls('ModifyColumn').length, 0); assertEqual(calls('UpdateRecord').filter(call => call.table === 'Lignes_OPE').length, 0);
      assertIncludes(document.querySelector('.ih-banner').textContent, 'est de type RefList:Programmes');
    });

    it('le bilan de l\'écriture dit le bailleur noté (compteur) et le financeur absent de Grands programmes, avec comment le régler', async function () {
      await setup({ journal: [exportLine({ Financeur: 'IdEx' }), exportLine({ id: 2, Financeur: 'ANR', Ligne_budgetaire: 'CRB / SO 2' })], meta: metaOf(null) });
      await write();
      const pop = byId('ih-bilan-pop');
      assertTrue(Array.from(pop.querySelectorAll('.ih-kpi')).some(el => /1 bailleur noté/.test(el.textContent.replace(/\s+/g, ' '))), 'compteur « bailleur noté »');
      const notes = pop.querySelector('.ih-notes').textContent;
      assertIncludes(notes, 'Financeur absent de Grands programmes'); assertIncludes(notes, '« ANR » (1 ligne OPE)'); assertIncludes(notes, 'cherche son nom'); assertIncludes(notes, '« Ajouter » ou « Rattacher à… »');
      assertTrue(!!pop.querySelector('.ih-notes .is-warn'), 'signalé en orange');
    });

    it('la confirmation d\'écriture dit combien de projets écrits restent sans bailleur et comment l\'ajouter : ni orange, ni bloquant', async function () {
      await setup({ journal: [exportLine({ Financeur: 'IdEx' }), exportLine({ id: 2, Financeur: 'ANR', Ligne_budgetaire: 'CRB / SO 2' })], meta: metaOf(null) });
      click(byId('ih-write-open'));
      const modal = byId('ih-write-modal'), text = modal.textContent.replace(/\s+/g, ' ');
      assertIncludes(text, 'Bailleur non noté pour ce financeur (l\'écriture n\'est pas bloquée)');
      assertIncludes(text, '« ANR » (1 ligne OPE, 1 projet écrit) n\'est pas dans la table Grands programmes');
      assertIncludes(text, 'Les projets sont écrits quand même'); assertIncludes(text, 'cherche « ANR » dans le tableau'); assertIncludes(text, 'Rattacher à…');
      assertFalse(!!modal.querySelector('.ih-warn-inline'), 'pas la couleur orange des cases à régler'); assertTrue(!!modal.querySelector('.ih-info-inline'));
      assertFalse(byId('ih-write-open').disabled, 'jamais bloquant');
    });

    it('un bailleur déjà noté : puce grise, rien à écrire, aucune colonne créée', async function () {
      await setup({ journal: [exportLine()], lignes: [ligne({ Bailleur: ['L', 1] })] });
      document.querySelector('[data-ih-filter="same"]').click();
      const tag = document.querySelector('.ih-ln .ih-bail');
      assertTrue(!!tag && !tag.classList.contains('is-fill') && !tag.classList.contains('is-other'));
      assertEqual(P().state.table.plan.counts.bailleursEcrits, 0); assertFalse(P().state.table.plan.neededBailleur);
    });

    it('un financeur absent de Grands programmes : puce orange « ? », rien n\'est écrit pour lui, et la fenêtre d\'écriture dit de l\'ajouter à la table', async function () {
      await setup({ journal: [exportLine({ Financeur: 'ANR' })] });
      document.querySelector('[data-ih-filter="same"]').click();
      const tag = document.querySelector('.ih-ln .ih-bail');
      assertIncludes(tag.textContent, 'ANR'); assertIncludes(tag.textContent, '?'); assertTrue(tag.classList.contains('is-other')); assertTrue(tag.classList.contains('is-unknown'), 'absent de Grands programmes : seul cas orange');
      assertEqual(P().state.table.plan.counts.bailleursEcrits, 0);
    });

    it('sans table Grands programmes lisible : la fonction est éteinte (aucune puce de bailleur, rien à écrire), sans erreur', async function () {
      await setup({ journal: [exportLine({ Financeur: 'IdEx' })], grands: null });
      assertEqual(document.querySelectorAll('.ih-ln .ih-bail').length, 0); assertEqual(P().state.table.plan.counts.bailleursEcrits, 0);
    });

    it('le panneau de la ligne donne le bailleur parmi les faits', async function () {
      await setup({ journal: [exportLine({ Financeur: 'IdEx' })] });
      document.querySelector('.ih-ln').click();
      assertIncludes(byId('ih-edit').textContent, 'Bailleur'); assertIncludes(byId('ih-edit').textContent, 'sera complété : IdEx');
    });
  });

  describe('Import — le filtre « Financeur » est celui du sous-header', function () {
    const journal = () => [
      exportLine({ Projet: 'Alpha courant', N_OPE: 'OPE-A' }),
      exportLine({ id: 2, Projet: 'Beta ancien', N_OPE: 'OPE-OLD', Financeur: 'IDEX' })
    ];
    async function setup(lines) {
      window.__mockSetTable('Import_Financements', columnar(lines.map((row, i) => Object.assign({}, row, { id: i + 1 }))));
      window.__mockSetTable('Projets', columnar([]));
      window.__mockSetTable('Lignes_OPE', columnar([]));
      window.__mockSetTable('Programmes', columnar(PROGRAMMES));
      window.__mockSetTable('Structures', columnar(STRUCTURES));
      window.__mockSetTable('Grands_Programmes', columnar(GRANDS));
      window.SubNav.wire(); window.DashboardPage.setBailleurs('inn');
      P().resetState();
      await P().open();
    }
    const names = () => Array.from(document.querySelectorAll('.ih-grid tbody tr')).map(tr => tr.textContent).join(' | ');
    const fin = key => document.querySelector(`#subnav [data-subnav-fin="${key}"]`);
    const leave = () => window.DashboardPage.setBailleurs('inn');

    it('l\'export cite deux financeurs : plus de menu dans la barre de l\'import ; le sous-header filtre la liste (InnovationS par défaut, Idex, Les deux), sans rien exclure de l\'écriture', async function () {
      await setup(journal());
      assertEqual(byId('ih-bailleur'), null, 'plus de menu « Financeur » propre à l\'import');
      assertEqual(byId('ih-root').querySelector('.ih-fin, [data-subnav-fin]'), null, 'ni dans la page');
      assertIncludes(names(), 'Alpha courant'); assertFalse(names().includes('Beta ancien'), 'InnovationS par défaut : le projet IdEx est masqué : ' + names());
      const before = P().state.table.plan.actionCount;
      click(fin('idex'));
      assertIncludes(names(), 'Beta ancien'); assertFalse(names().includes('Alpha courant'), 'le projet InnovationS est masqué : ' + names());
      assertEqual(P().state.table.plan.actionCount, before, 'le filtre ne change rien à ce qui sera écrit');
      click(fin('both'));
      assertIncludes(names(), 'Beta ancien'); assertIncludes(names(), 'Alpha courant');
      leave();
    });

    it('un tableau vidé par le financeur le dit (« Masqués par : financeur « Idex » »), et « Effacer ces filtres » remet « Les deux » et ramène le projet : jamais un bouton sans effet', async function () {
      await setup([exportLine({ Projet: 'Alpha courant', N_OPE: 'OPE-A' })]);
      click(fin('idex'));
      assertEqual(byId('ih-root').querySelectorAll('tr[data-ih-entry]').length, 0, 'le seul projet est InnovationS : Idex le masque');
      const text = norm(byId('ih-root').textContent);
      assertIncludes(text, 'Masqués par : financeur « Idex »');
      const clear = byId('ih-root').querySelector('[data-ih-clear-filters]');
      assertTrue(!!clear, 'un bouton pour lever le filtre');
      click(clear);
      assertEqual(window.DashboardPage.bailleurMode(), 'both', 'le financeur est levé avec les autres filtres');
      assertEqual(byId('ih-root').querySelectorAll('tr[data-ih-entry]').length, 1, 'le projet revient');
      leave();
    });
  });

  // 07/12/2026, Antoine : « "Idex" a une étiquette orange, ça fait penser à une erreur, le orange est réservé pour ça ». Règle générale (docs/ui-guidelines.md §5) : orange/rouge = problème seulement.
  // On la vérifie sur TOUTES les feuilles de style, pas seulement sur l'étiquette signalée : aucune règle visant un financeur/bailleur (idex, bail, cofin, financeur) n'utilise une couleur
  // d'alerte, sauf les cas explicitement « problème » (`unknown` : financeur absent de Grands programmes ; `warn`).
  describe('Orange réservé aux problèmes — étiquettes de financeur', function () {
    const SHEETS = ['../css/dashboard.css', '../css/import-historique.css', '../css/controle-gestion.css', '../css/creation-projet.css', '../css/import-sens-inverse.css', '../css/import-rattachements.css', '../css/import-recap.css', '../css/import-correspondances.css', '../css/duplicates.css', '../css/parent-check.css', '../style.css', '../kanban.css'];
    const ALERT = /--warning|--ih-maybe|--ih-bad|--danger|#fff4e5|#e08a17|#f2c88a|#8a4b08|#b45309|#fbd9ab|#d84343/i;
    const FINANCEUR = /idex|bail|cofin|financeur|\.cg-fin|\.ih-fin\b/i;
    const PROBLEM = /unknown|warn|error|bad|danger|alert|missing/i;
    const read = async url => { const r = await fetch(url + '?orange=' + Date.now()); if (!r.ok) throw new Error(`${url} : HTTP ${r.status}`); return r.text(); };
    const rules = css => { const out = []; css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/([^{}]+)\{([^{}]*)\}/g, (all, selector, body) => { out.push({ selector: selector.trim(), body }); return all; }); return out; };

    it('aucune règle de style d\'une étiquette de financeur (Idex, bailleur, co-financement) n\'emploie l\'orange ou le rouge, hormis les cas « problème » nommés', async function () {
      const offenders = [];
      for (const url of SHEETS) {
        let css; try { css = await read(url); } catch (err) { continue; }
        rules(css).forEach(rule => { if (FINANCEUR.test(rule.selector) && !PROBLEM.test(rule.selector) && ALERT.test(rule.body)) offenders.push(`${url.replace('../', '')} : ${rule.selector}`); });
      }
      assertEqual(offenders.length, 0, 'étiquettes de financeur colorées comme une alerte : ' + offenders.join(' | '));
    });

    it('la puce « Idex » du Dashboard n\'est plus orange allumée, et l\'étiquette Idex de l\'import est grise ; seul un financeur absent de Grands programmes reste orange', async function () {
      const dash = rules(await read('../css/dashboard.css')), imp = rules(await read('../css/import-historique.css'));
      assertFalse(dash.some(rule => /is-idex/.test(rule.selector) && /#e08a17/i.test(rule.body)), 'plus de fond orange sur la puce Idex du bandeau');
      const idex = imp.find(rule => /ih-bail\.is-other/.test(rule.selector)), unknown = imp.find(rule => /ih-bail\.is-unknown/.test(rule.selector));
      assertTrue(!!idex && !ALERT.test(idex.body), 'financeur connu autre qu\'InnovationS : gris');
      assertTrue(!!unknown && /ih-maybe/.test(unknown.body), 'financeur absent de Grands programmes : orange (c\'est un problème)');
    });
  });
}());
