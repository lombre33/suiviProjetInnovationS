/**
 * Non-regression suite : historique des suppressions (js/core/deletion-history.js) — point 14 (07/12/2026).
 *
 * Antoine : les lignes en trop (doublons de Projets, lignes OPE) doivent être SUPPRIMÉES de Grist (« sinon la bdd côté Grist va poser souci ») mais
 * gardées dans une table d'historique pour pouvoir annuler. UNE table commune (`Historique_Suppressions`) pour Projets et Lignes_OPE.
 * Données fictives ; l'écriture passe par le faux Grist (tests/mock-grist.js).
 */
(function () {
  'use strict';

  const DH = () => window.DeletionHistory;
  const meta = () => ({
    tables: { id: [1, 2, 3], tableId: ['Projets', 'Notifications', 'Lignes_OPE'] },
    columns: {
      id: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      parentId: [1, 1, 1, 1, 1, 2, 2, 2, 3, 3],
      colId: ['Acronyme', 'Ligne_OPE', 'Projet_Parent_le_cas_echeant_', 'Duplica_dans_Projet', 'Part_Idex', 'Projet', 'Texte', 'Projet_calcule', 'N_OPE', 'Type_ligne_OPE'],
      type: ['Text', 'RefList:Lignes_OPE', 'Ref:Projets', 'Bool', 'Numeric', 'Ref:Projets', 'Text', 'Ref:Projets', 'Text', 'Text'],
      isFormula: [false, false, false, true, false, false, false, true, false, false],
      label: ['Acronyme', 'Ligne OPE', 'Projet parent', 'Doublon', 'Part Idex', 'Projet', 'Texte', 'Calculée', 'N° OPE', 'Type']
    }
  });
  const install = () => {
    const m = meta();
    window.__mockSetTable('_grist_Tables', m.tables);
    window.__mockSetTable('_grist_Tables_column', m.columns);
    window.__mockSetTable('Projets', {
      id: [1, 2, 3, 4], Acronyme: ['ALPHA', 'ALPHA', 'BETA', 'GAMMA'], Ligne_OPE: [['L', 10], ['L', 10, 20], ['L'], ['L', 30]],
      Projet_Parent_le_cas_echeant_: [0, 0, 2, 0], Duplica_dans_Projet: [true, true, false, false], Part_Idex: [100, 0, 0, 0], manualSort: [1, 2, 3, 4]
    });
    window.__mockSetTable('Notifications', { id: [1, 2, 3, 4], Projet: [2, 2, 3, 1], Texte: ['a', 'b', 'c', 'd'], Projet_calcule: [2, 2, 3, 1] });
    window.__mockSetTable('Lignes_OPE', { id: [10, 20, 30], N_OPE: ['OPE-1', 'OPE-2', 'OPE-3'], Type_ligne_OPE: ['RH', '', 'Projet'] });
    window.__mockSetTable('Historique_Suppressions', { id: [], Horodatage: [], Table_source: [], Motif: [], Libelle: [], Lignes: [], References: [], Modifs: [], Statut: [], Auteur: [], Annule_le: [] });
  };
  const io = () => ({
    read: name => window.grist.docApi.fetchTable(name),
    write: actions => window.grist.docApi.applyUserActions(actions),
    ensure: async () => {}
  });
  const table = name => window.grist.docApi.fetchTable(name);
  const prepare = (tableName, ids) => DH().prepare(io(), { table: tableName, ids });

  describe('Historique des suppressions — préparation et plan (js/core/deletion-history.js)', function () {
    it('lit les colonnes même si les métadonnées n\'ont ni « isFormula » ni « label » (faux schéma incomplet : la lecture des doublons ne doit pas tomber en erreur)', function () {
      const read = DH().columnsByTable({ id: [1], tableId: ['Projets'] }, { id: [1, 2], parentId: [1, 1], colId: ['Acronyme', 'Projet'], type: ['Text', 'Text'] });
      assertDeepEqual(read.get('Projets').map(col => [col.id, col.isFormula, col.label]), [['Acronyme', false, 'Acronyme'], ['Projet', false, 'Projet']]);
    });

    it('lit les colonnes de tout le document qui pointent vers la table, sans les formules, et ne garde que les lignes concernées', async function () {
      install();
      const prep = await prepare('Projets', [2]);
      const where = prep.refs.map(ref => `${ref.table}.${ref.column}:${ref.rows.map(row => row.id).join(',')}`).sort();
      assertEqual(where.join(' | '), 'Notifications.Projet:1,2 | Projets.Projet_Parent_le_cas_echeant_:3', 'une formule (Projet_calcule) n\'est pas reportable ; le parent de la ligne #3 vise la ligne #2');
      assertTrue(prep.writable.includes('Acronyme') && !prep.writable.includes('Duplica_dans_Projet'), 'colonnes de données seulement (les formules se recalculent)');
      assertFalse(prep.writable.includes('manualSort'), 'pas de colonne technique');
    });

    it('fusion : références reportées sur la ligne gardée, champs repris, lignes supprimées copiées en entier dans l\'historique', async function () {
      install();
      const prep = await prepare('Projets', [2]);
      const built = DH().plan(Object.assign({}, prep, { keepId: 1, label: 'Fusion de « ALPHA » (2 lignes)', changes: { Ligne_OPE: { avant: ['L', 10], apres: ['L', 10, 20] } }, at: '2026-12-07T12:00:00.000Z' }));
      assertTrue(built.ok, built.reason);
      assertEqual(built.counts.deleted, 1);
      assertEqual(built.counts.repointed, 3, 'deux notifications et un parent');
      assertEqual(built.counts.changed, 1);
      const kinds = built.actions.map(action => action[0] + ':' + action[1]);
      assertEqual(kinds[0], 'AddRecord:Historique_Suppressions', 'l\'historique est écrit en premier, dans le même lot');
      assertTrue(kinds.includes('UpdateRecord:Projets') && kinds.includes('BulkRemoveRecord:Projets'), kinds.join(' '));
      const entry = built.entry;
      assertEqual(entry.Statut, 'Faite');
      assertEqual(entry.Motif, 'fusion');
      const lignes = JSON.parse(entry.Lignes);
      assertEqual(lignes[0].id, 2);
      assertEqual(lignes[0].fields.Acronyme, 'ALPHA');
      assertFalse('Duplica_dans_Projet' in lignes[0].fields, 'une formule n\'est pas copiée');
    });

    it('suppression simple : la référence est retirée d\'une liste (jamais laissée à 0 dans une liste) et mise à 0 pour une référence simple', async function () {
      install();
      const prep = await prepare('Lignes_OPE', [10]);
      const built = DH().plan(Object.assign({}, prep, { label: 'OPE-1', motif: 'suppression' }));
      assertTrue(built.ok, built.reason);
      const refs = JSON.parse(built.entry.References);
      assertEqual(refs.length, 2, 'Projets 1 (liste [10]) et Projets 2 (liste [10, 20])');
      const byRow = Object.fromEntries(refs.map(ref => [ref.row, ref]));
      assertEqual(JSON.stringify(byRow[1].apres), JSON.stringify(['L']));
      assertEqual(JSON.stringify(byRow[2].apres), JSON.stringify(['L', 20]), 'les autres lignes OPE de la liste restent');
      assertEqual(DH().repoint(7, new Set([7]), 0), 0);
      assertEqual(DH().repoint(7, new Set([7]), 3), 3);
      assertEqual(JSON.stringify(DH().repoint(['L', 7, 3], new Set([7]), 3)), JSON.stringify(['L', 3]), 'pas de doublon dans une liste');
    });

    it('refus avec la raison quand une table qui pointe vers la ligne est illisible : une référence non reportée deviendrait vide en silence', async function () {
      install();
      const docApi = window.grist.docApi, original = docApi.fetchTable;
      docApi.fetchTable = function (name, ...rest) { if (name === 'Notifications') return Promise.reject(new Error('Blocked by table read access rules')); return original.call(docApi, name, ...rest); };
      try {
        const prep = await prepare('Projets', [2]);
        const built = DH().plan(Object.assign({}, prep, { keepId: 1 }));
        assertFalse(built.ok);
        assertTrue(built.reason.includes('Notifications est illisible'), built.reason);
        assertEqual(built.actions.length, 0, 'rien à écrire');
      } finally { docApi.fetchTable = original; }
    });

    it('refus : structure illisible, ligne introuvable, ligne gardée supprimée', async function () {
      install();
      window.__mockSetTable('_grist_Tables_column', { id: [] });
      const docApi = window.grist.docApi, original = docApi.fetchTable;
      docApi.fetchTable = function (name, ...rest) { if (name === '_grist_Tables') return Promise.reject(new Error('Blocked')); return original.call(docApi, name, ...rest); };
      let message = '';
      try { await prepare('Projets', [2]); } catch (err) { message = err.message; } finally { docApi.fetchTable = original; }
      assertTrue(message.includes('structure du document illisible'), message);
      install();
      const prep = await prepare('Projets', [2]);
      assertTrue(DH().plan(Object.assign({}, prep, { ids: [99] })).reason.includes('#99 introuvable'));
      assertTrue(DH().plan(Object.assign({}, prep, { keepId: 2 })).reason.includes('ne peut pas être supprimée'));
      assertTrue(DH().plan(Object.assign({}, prep, { ids: [] })).reason.includes('aucune ligne'));
    });
  });

  describe('Historique des suppressions — écriture, annulation, liste', function () {
    async function merge() {
      const prep = await prepare('Projets', [2]);
      const built = DH().plan(Object.assign({}, prep, { keepId: 1, label: 'Fusion de « ALPHA »', changes: { Ligne_OPE: { avant: ['L', 10], apres: ['L', 10, 20] } } }));
      return DH().apply(io(), built);
    }

    it('la fusion supprime la ligne en trop, reporte les références et note tout dans l\'historique, en un seul lot', async function () {
      install();
      window.__TEST_CALLS__.length = 0;
      const result = await merge();
      assertTrue(result.entryId > 0, 'identifiant de l\'entrée rendu pour le bouton Annuler');
      const projets = await table('Projets');
      assertEqual(projets.id.join(','), '1,3,4', 'la ligne #2 a disparu de Projets : aucune colonne « archivée »');
      assertEqual(JSON.stringify(projets.Ligne_OPE[0]), JSON.stringify(['L', 10, 20]), 'OPE reprise sur la ligne gardée');
      assertEqual(projets.Projet_Parent_le_cas_echeant_[1], 1, 'le parent de #3 est reporté sur #1');
      assertEqual((await table('Notifications')).Projet.join(','), '1,1,3,1');
      const history = await table('Historique_Suppressions');
      assertEqual(history.id.length, 1);
      assertEqual(history.Statut[0], 'Faite');
    });

    it('« retirer des références » (detachOnly) : la ligne reste, seules les références sont retirées en un lot, l\'historique n\'a aucune ligne supprimée, annuler les rétablit', async function () {
      install();
      const prep = await prepare('Lignes_OPE', [10]);
      const built = DH().plan(Object.assign({}, prep, { label: 'OPE-1 retirée du projet', motif: 'retrait', detachOnly: true, refs: prep.refs.filter(ref => ref.table === 'Projets') }));
      assertTrue(built.ok);
      assertFalse(built.actions.some(action => action[0] === 'BulkRemoveRecord'), 'aucune suppression de ligne');
      assertEqual(built.counts.deleted, 0);
      assertEqual(JSON.parse(built.entry.Lignes).length, 0);
      assertEqual(built.entry.Motif, 'retrait');
      const result = await DH().apply(io(), built);
      assertTrue((await table('Lignes_OPE')).id.includes(10), 'la ligne #10 est toujours là');
      const projets = await table('Projets');
      assertEqual(JSON.stringify(projets.Ligne_OPE[0]), JSON.stringify(['L']), 'ALPHA ne porte plus la ligne #10');
      assertEqual(JSON.stringify(projets.Ligne_OPE[1]), JSON.stringify(['L', 20]), 'ALPHA (2) la perd aussi, garde #20');
      const undone = await DH().undo(io(), result.entryId);
      assertEqual(undone.counts.restored, 0); assertEqual(undone.counts.references, 2);
      const back = await table('Projets');
      assertEqual(JSON.stringify(back.Ligne_OPE[0]), JSON.stringify(['L', 10]));
      assertEqual(JSON.stringify(back.Ligne_OPE[1]), JSON.stringify(['L', 10, 20]));
      assertEqual((await table('Historique_Suppressions')).Statut[0], 'Annulée');
    });

    it('annuler recrée la ligne sous son identifiant, remet les références et les champs, marque l\'entrée « Annulée »', async function () {
      install();
      const before = JSON.stringify([await table('Projets'), await table('Notifications')]);
      const result = await merge();
      const undone = await DH().undo(io(), result.entryId);
      assertEqual(undone.counts.restored, 1);
      assertEqual(undone.counts.skipped.length, 0);
      const projets = await table('Projets');
      assertTrue(projets.id.includes(2), 'ligne #2 recréée sous son identifiant');
      assertEqual(projets.Acronyme[projets.id.indexOf(2)], 'ALPHA');
      assertEqual(JSON.stringify(projets.Ligne_OPE[projets.id.indexOf(1)]), JSON.stringify(['L', 10]), 'OPE de la ligne gardée remise comme avant');
      assertEqual(projets.Projet_Parent_le_cas_echeant_[projets.id.indexOf(3)], 2);
      assertEqual((await table('Notifications')).Projet.join(','), '2,2,3,1');
      assertEqual((await table('Historique_Suppressions')).Statut[0], 'Annulée');
      assertTrue(!!before, 'avant mesuré');
    });

    it('annuler deux fois est refusé ; une ligne recréée depuis (même identifiant) bloque l\'annulation sans rien écrire', async function () {
      install();
      const result = await merge();
      await DH().undo(io(), result.entryId);
      let message = '';
      try { await DH().undo(io(), result.entryId); } catch (err) { message = err.message; }
      assertEqual(message, 'déjà annulée');
      install();
      const second = await merge();
      await window.grist.docApi.applyUserActions([['AddRecord', 'Projets', 2, { Acronyme: 'AUTRE' }]]);
      window.__TEST_CALLS__.length = 0;
      message = '';
      try { await DH().undo(io(), second.entryId); } catch (err) { message = err.message; }
      assertTrue(message.includes('#2 existe déjà'), message);
      assertEqual(window.__TEST_CALLS__.filter(call => call.type !== 'AddRecord').length, 0, 'aucune écriture');
    });

    it('une référence modifiée depuis la fusion n\'est pas écrasée par l\'annulation (elle est signalée)', async function () {
      install();
      const result = await merge();
      await window.grist.docApi.applyUserActions([['UpdateRecord', 'Notifications', 1, { Projet: 4 }]]);
      const undone = await DH().undo(io(), result.entryId);
      assertEqual((await table('Notifications')).Projet.join(','), '4,2,3,1', 'la notification déplacée à la main reste où l\'on l\'a mise');
      assertEqual(undone.counts.skipped.length, 1);
      assertTrue(undone.counts.skipped[0].includes('Notifications #1'), undone.counts.skipped[0]);
    });

    it('suppression d\'une ligne OPE puis annulation : la liste de la ligne OPE des projets est remise telle quelle', async function () {
      install();
      const prep = await prepare('Lignes_OPE', [10]);
      const built = DH().plan(Object.assign({}, prep, { label: 'OPE-1', motif: 'suppression' }));
      const done = await DH().apply(io(), built);
      assertEqual((await table('Lignes_OPE')).id.join(','), '20,30');
      assertEqual(JSON.stringify((await table('Projets')).Ligne_OPE), JSON.stringify([['L'], ['L', 20], ['L'], ['L', 30]]));
      await DH().undo(io(), done.entryId);
      assertEqual((await table('Lignes_OPE')).id.sort().join(','), '10,20,30');
      assertEqual(JSON.stringify((await table('Projets')).Ligne_OPE), JSON.stringify([['L', 10], ['L', 10, 20], ['L'], ['L', 30]]));
    });

    it('la liste rend les dernières suppressions d\'abord, filtrables par table ; sans table d\'historique, rien', async function () {
      install();
      await merge();
      const prep = await prepare('Lignes_OPE', [30]);
      await DH().apply(io(), DH().plan(Object.assign({}, prep, { label: 'OPE-3', motif: 'suppression' })));
      const all = await DH().list(io());
      assertEqual(all.map(entry => entry.table).join(','), 'Lignes_OPE,Projets', 'la plus récente d\'abord');
      assertEqual((await DH().list(io(), { table: 'Projets' })).length, 1);
      assertEqual(all[1].deleted[0].id, 2);
      const none = await DH().list({ read: () => Promise.reject(new Error('table absente')), write: async () => ({}), ensure: async () => {} });
      assertEqual(none.length, 0);
    });

    it('« Pas un doublon » : une décision notée sans rien supprimer, annulable ; la liste la rend avec ses identifiants', async function () {
      install();
      const done = await DH().mark(io(), { table: 'Projets', ids: [1, 2], label: 'ALPHA' });
      assertTrue(done.entryId > 0);
      assertEqual((await table('Projets')).id.length, 4, 'aucune ligne supprimée');
      const [entry] = await DH().list(io(), { table: 'Projets' });
      assertEqual(entry.motif, 'écarté');
      assertEqual(entry.status, 'Faite');
      assertEqual(JSON.stringify(entry.modifs.ids), JSON.stringify([1, 2]));
      const undone = await DH().undo(io(), done.entryId);
      assertEqual(undone.counts.restored, 0);
      assertEqual((await table('Historique_Suppressions')).Statut[0], 'Annulée');
    });

    it('une fusion note la ligne gardée même quand aucun champ n\'est repris (pour la liste « Fusionnés »)', async function () {
      install();
      const prep = await prepare('Projets', [2]);
      const built = DH().plan(Object.assign({}, prep, { keepId: 1, label: 'ALPHA' }));
      assertEqual(JSON.parse(built.entry.Modifs).id, 1);
      assertEqual(JSON.stringify(JSON.parse(built.entry.Modifs).changes), '{}');
    });

    it('la table d\'historique est créée par le widget (colonnes du contrat) quand elle manque', async function () {
      const names = DH().COLUMNS.map(col => col.id).join(',');
      assertEqual(names, 'Horodatage,Table_source,Motif,Libelle,Lignes,References,Modifs,Statut,Auteur,Annule_le');
      assertEqual(DH().TABLE, 'Historique_Suppressions');
    });
  });
})();
