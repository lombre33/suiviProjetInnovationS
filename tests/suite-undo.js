/**
 * Non-regression suite : annuler / rétablir partout (js/core/undo.js) — demande d'Antoine du 07/12/2026 :
 * « besoin d'un Contrôle Z partout sur le widget, notamment dans Instances ».
 *
 * Trois parties : les fonctions pures (égalité de cellules, plan d'une écriture, pas à rejouer, libellés), la pile branchée sur le faux Grist
 * (modifier, ajouter, supprimer, annuler, rétablir, conflits, exclusions, gestes), puis le clavier, le message et les boutons de l'en-tête.
 * Données fictives ; les écritures passent par docApi.applyUserActions du faux Grist (tests/mock-grist.js).
 */
(function () {
  'use strict';

  const U = () => window.CoreUndo;
  const api = () => window.grist.docApi;
  const write = (actions, options) => api().applyUserActions(actions, options);
  const read = name => api().fetchTable(name);
  const cellOf = (table, id, col) => { const at = table.id.indexOf(id); return at < 0 ? undefined : table[col][at]; };
  const toast = () => document.getElementById('toast');
  const toastText = () => (toast() ? toast().textContent : '');
  const stack = () => U().state().undo.map(e => e.label);
  const META = {
    tables: { id: [1, 2, 3], tableId: ['Projets', 'Notifications', 'Instance_Points'] },
    columns: {
      id: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], parentId: [1, 1, 1, 1, 2, 2, 2, 3, 3, 3],
      colId: ['Acronyme', 'Statut_Macro', 'Ligne_OPE', 'Total', 'Projet', 'Texte', 'Projet_calcule', 'Titre', 'Duree_min', 'Parent'],
      type: ['Text', 'Text', 'RefList:Lignes_OPE', 'Numeric', 'Ref:Projets', 'Text', 'Ref:Projets', 'Text', 'Int', 'Ref:Instance_Points'],
      isFormula: [false, false, false, true, false, false, true, false, false, false],
      label: ['Acronyme', 'Statut macro', 'Ligne OPE', 'Total', 'Projet', 'Texte', 'Calculée', 'Titre', 'Durée', 'Parent']
    }
  };
  // Tables d'un petit document : trois projets, des notifications qui pointent vers les projets, des points d'ordre du jour.
  async function install() {
    window.__mockSetTable('_grist_Tables', META.tables);
    window.__mockSetTable('_grist_Tables_column', META.columns);
    window.__mockSetTable('Projets', { id: [1, 2, 3], Acronyme: ['ALPHA', 'BETA', 'GAMMA'], Statut_Macro: ['1) Instruction', '2) Suivi', ''], Ligne_OPE: [['L', 10], ['L'], null], Total: [10, 20, 30], manualSort: [1, 2, 3] });
    window.__mockSetTable('Notifications', { id: [1, 2, 3], Projet: [1, 2, 2], Texte: ['a', 'b', 'c'], Projet_calcule: [1, 2, 2] });
    window.__mockSetTable('Instance_Points', { id: [1, 2], Titre: ['Revue', 'Bilan'], Duree_min: [15, 30], Parent: [0, 0] });
    await window.CoreGrist.loadColumnDescriptions();
    U()._reset();
    U().wire();
  }
  const tick = () => new Promise(resolve => setTimeout(resolve, 0));
  async function settle() { await tick(); await tick(); }

  // ---------------------------------------------------------------------------------------------
  // Partie 1 — fonctions pures
  // ---------------------------------------------------------------------------------------------
  describe('Annuler partout — fonctions pures', function () {
    it('égalité de deux cellules : vide = null = \'\' = 0 = faux = liste vide ; [\'L\', 1] = [1] ; « 12 » = 12 ; deux textes différents ne le sont jamais', function () {
      const eq = U().eq;
      [[null, ''], [undefined, 0], [false, null], [['L'], null], [['L', 1, 2], [1, 2]], ['12', 12], [12.0, 12]].forEach(([a, b]) => assertTrue(eq(a, b), JSON.stringify([a, b])));
      [['a', 'b'], [1, 2], [['L', 1], ['L', 2]], ['', 'x'], [true, false]].forEach(([a, b]) => assertFalse(eq(a, b), JSON.stringify([a, b])));
    });

    it('buildPlan : l\'ancienne valeur vient de la copie, une cellule qui ne change pas n\'est pas un pas, une ligne vue deux fois dans le même paquet garde la bonne valeur d\'avant', function () {
      const raw = { id: [1, 2], Acronyme: ['A', 'B'], Statut: ['x', 'y'] };
      const ctx = { settled: false, raw: t => (t === 'Projets' ? raw : null), isFormula: () => false };
      const p = U().buildPlan([['UpdateRecord', 'Projets', 1, { Statut: 'z', Acronyme: 'A' }], ['UpdateRecord', 'Projets', 1, { Statut: 'w' }]], ctx);
      assertTrue(p.ok, p.reason);
      assertEqual(p.ops.length, 2, 'Acronyme identique : seule la cellule Statut compte');
      assertDeepEqual(p.ops[0].before, { Statut: 'x' }); assertDeepEqual(p.ops[0].after, { Statut: 'z' });
      assertDeepEqual(p.ops[1].before, { Statut: 'z' }, 'le deuxième paquet part de ce que le premier vient d\'écrire');
      const same = U().buildPlan([['UpdateRecord', 'Projets', 2, { Statut: 'y' }]], ctx);
      assertTrue(same.noop, 'rien ne change : rien à défaire');
      const bulk = U().buildPlan([['BulkUpdateRecord', 'Projets', [1, 2], { Statut: ['p', 'q'] }]], ctx);
      assertEqual(bulk.ops.length, 2); assertEqual(bulk.ops[1].before.Statut, 'y');
    });

    it('buildPlan : une table jamais lue ou une ligne absente de la copie est « à relire » ; après relecture, une colonne absente vaut vide, une ligne absente refuse', function () {
      const none = U().buildPlan([['UpdateRecord', 'Projets', 1, { Statut: 'z' }]], { settled: false, raw: () => null });
      assertFalse(none.ok); assertTrue(none.missing.has('Projets'));
      const raw = { id: [1], Acronyme: ['A'] };
      const col = U().buildPlan([['UpdateRecord', 'Projets', 1, { Neuf: 'v' }]], { settled: true, raw: () => raw });
      assertTrue(col.ok, col.reason); assertDeepEqual(col.ops[0].before, { Neuf: null }, 'colonne créée depuis : vide avant');
      const gone = U().buildPlan([['UpdateRecord', 'Projets', 9, { Acronyme: 'v' }]], { settled: true, raw: () => raw });
      assertFalse(gone.ok); assertIncludes(gone.reason, 'introuvable');
    });

    it('buildPlan : structure, préférences et tables de l\'import ne sont jamais suivies ; une action qu\'on ne sait pas défaire est refusée avec sa raison', function () {
      const ctx = { settled: true, raw: () => ({ id: [1], Nom: ['x'] }) };
      ['Preferences_Widget', 'Import_Brouillon', 'Import_Lots', 'Historique_Suppressions', 'Publipostage_Templates', 'Depenses_OPE'].forEach(t => {
        const p = U().buildPlan([['UpdateRecord', t, 1, { Nom: 'y' }]], ctx);
        assertEqual(p.tables.size, 0, t);
      });
      assertEqual(U().buildPlan([['AddColumn', 'Projets', 'Neuf', {}], ['ModifyColumn', 'Projets', 'Neuf', {}]], ctx).tables.size, 0, 'structure');
      const odd = U().buildPlan([['AddOrUpdateRecord', 'Projets', {}, {}]], ctx);
      assertFalse(odd.ok); assertIncludes(odd.reason, 'AddOrUpdateRecord');
    });

    it('stepActions : annuler rejoue à l\'envers (le dernier d\'abord), vérifie l\'état ACTUEL, recrée une ligne supprimée sous son numéro, refuse sur un conflit', function () {
      const ops = [{ k: 'set', table: 'T', id: 1, before: { c: 'a' }, after: { c: 'b' } }, { k: 'set', table: 'T', id: 1, before: { c: 'b' }, after: { c: 'c' } }];
      const now = { T: { id: [1], c: ['c'] } };
      const undo = U().stepActions(ops, 'undo', now);
      assertTrue(undo.ok);
      assertDeepEqual(undo.actions, [['UpdateRecord', 'T', 1, { c: 'b' }], ['UpdateRecord', 'T', 1, { c: 'a' }]]);
      const redo = U().stepActions(ops, 'redo', { T: { id: [1], c: ['a'] } });
      assertTrue(redo.ok); assertDeepEqual(redo.actions.map(a => a[3].c), ['b', 'c']);
      const changed = U().stepActions(ops, 'undo', { T: { id: [1], c: ['zzz'] } });
      assertFalse(changed.ok); assertEqual(changed.conflict.col, 'c'); assertEqual(changed.conflict.what, 'modifié depuis');
      const removed = U().stepActions(ops, 'undo', { T: { id: [], c: [] } });
      assertFalse(removed.ok); assertIncludes(removed.conflict.what, 'supprimée');
      const del = [{ k: 'del', table: 'T', id: 5, fields: { c: 'x' }, refs: [{ table: 'N', col: 'p', id: 1, before: 5, after: 0 }, { table: 'N', col: 'p', id: 2, before: 5, after: 0 }] }];
      const back = U().stepActions(del, 'undo', { T: { id: [], c: [] }, N: { id: [1, 2], p: [0, 7] } });
      assertTrue(back.ok);
      assertDeepEqual(back.actions, [['AddRecord', 'T', 5, { c: 'x' }], ['UpdateRecord', 'N', 1, { p: 5 }]], 'la référence vidée est remise ; celle qui a changé depuis n\'est pas touchée');
      const taken = U().stepActions(del, 'undo', { T: { id: [5], c: ['autre'] }, N: { id: [], p: [] } });
      assertFalse(taken.ok); assertIncludes(taken.conflict.what, 'déjà pris');
    });

    it('libellés : « Projet « ALPHA » : statut macro », « Ajout : point « Revue » », « 3 points : durée » ; colonnes des tables du widget en clair', function () {
      const D = U().describe;
      assertEqual(D([{ k: 'set', table: 'Projets', id: 1, before: {}, after: { Statut_Macro: 'x' }, name: 'ALPHA' }]), 'Projet « ALPHA » : statut macro');
      assertEqual(D([{ k: 'add', table: 'Instance_Points', id: 3, fields: {}, name: 'Revue' }]), 'Ajout : point « Revue »');
      assertEqual(D([{ k: 'del', table: 'Instance_Invites', id: 3, fields: {}, name: '' }]), 'Suppression : invité');
      assertEqual(D([1, 2, 3].map(id => ({ k: 'set', table: 'Instance_Points', id, before: {}, after: { Duree_min: 5 } }))), '3 points : durée');
      assertEqual(D([{ k: 'set', table: 'Instance_Points', id: 1, before: {}, after: { Titre: 'x', Duree_min: 5 }, name: 'Revue' }, { k: 'set', table: 'Instance_Invites', id: 1, before: {}, after: { Reponse: 'Oui' } }]), 'Point « Revue » : titre, durée (+1)');
    });
  });

  // ---------------------------------------------------------------------------------------------
  // Partie 2 — la pile, branchée sur le faux Grist
  // ---------------------------------------------------------------------------------------------
  describe('Annuler partout — la pile', function () {
    it('interrupteur : CoreUndo.config.enabled = false laisse docApi intact (aucune enveloppe, aucune lecture de plus)', async function () {
      const fake = { fetchTable: async () => ({ id: [] }), applyUserActions: async () => ({ retValues: [] }) };
      const f0 = fake.fetchTable, a0 = fake.applyUserActions;
      U().config.enabled = false;
      try {
        assertFalse(U().install(fake), 'refusé');
        assertTrue(fake.fetchTable === f0 && fake.applyUserActions === a0, 'docApi non touché');
      } finally { U().config.enabled = true; }
    });

    it('modifier une cellule : un pas « Projet « ALPHA » : statut macro » ; annuler remet l\'ancienne valeur, rétablir la nouvelle ; la réponse de Grist est rendue telle quelle', async function () {
      await install();
      const result = await write([['UpdateRecord', 'Projets', 1, { Statut_Macro: '3) Clos' }]]);
      assertTrue(!!result && Array.isArray(result.retValues), 'la réponse d\'origine (retValues) est rendue');
      assertDeepEqual(stack(), ['Projet « ALPHA » : statut macro']);
      const undone = await U().undo();
      assertTrue(undone.ok);
      assertEqual(cellOf(await read('Projets'), 1, 'Statut_Macro'), '1) Instruction');
      assertTrue(U().canRedo()); assertFalse(U().canUndo());
      const redone = await U().redo();
      assertTrue(redone.ok);
      assertEqual(cellOf(await read('Projets'), 1, 'Statut_Macro'), '3) Clos');
      assertTrue(U().canUndo() && !U().canRedo());
    });

    it('les paquets groupés (BulkUpdateRecord) : un pas pour toutes les lignes, chacune retrouve SA valeur', async function () {
      await install();
      await write([['BulkUpdateRecord', 'Projets', [1, 2, 3], { Statut_Macro: ['a', 'b', 'c'] }]]);
      assertEqual(stack().length, 1);
      assertEqual(stack()[0], '3 projets : statut macro');
      await U().undo();
      const t = await read('Projets');
      assertDeepEqual(t.Statut_Macro, ['1) Instruction', '2) Suivi', '']);
    });

    it('ajouter : annuler retire la ligne ; rétablir la recrée sous le MÊME numéro avec ses valeurs', async function () {
      await install();
      const res = await write([['AddRecord', 'Instance_Points', null, { Titre: 'Nouveau', Duree_min: 10, Parent: 0 }]]);
      const id = res.retValues[0];
      assertEqual(stack()[0], 'Ajout : point « Nouveau »');
      await U().undo();
      assertFalse((await read('Instance_Points')).id.includes(id), 'ligne retirée');
      await U().redo();
      const t = await read('Instance_Points');
      assertTrue(t.id.includes(id), 'même numéro');
      assertEqual(cellOf(t, id, 'Titre'), 'Nouveau'); assertEqual(cellOf(t, id, 'Duree_min'), 10);
    });

    it('supprimer : annuler recrée la ligne sous son numéro avec toutes ses colonnes de données (pas les formules) ; les références vidées par Grist sont remises, celles modifiées depuis ne le sont pas', async function () {
      await install();
      await read('Projets'); await read('Notifications'); // le widget les a lues
      await write([['RemoveRecord', 'Projets', 2]]);
      assertEqual(stack()[0], 'Suppression : projet « BETA »');
      // ce que Grist fait de ses références (elles sont vidées) — et une autre modifiée ensuite par quelqu'un
      await write([['BulkUpdateRecord', 'Notifications', [2, 3], { Projet: [0, 0] }]], { undo: false });
      await write([['UpdateRecord', 'Notifications', 3, { Projet: 1 }]], { undo: false });
      const result = await U().undo();
      assertTrue(result.ok, JSON.stringify(result));
      const projets = await read('Projets');
      assertTrue(projets.id.includes(2));
      assertEqual(cellOf(projets, 2, 'Acronyme'), 'BETA'); assertEqual(cellOf(projets, 2, 'Statut_Macro'), '2) Suivi');
      const notifs = await read('Notifications');
      assertEqual(cellOf(notifs, 2, 'Projet'), 2, 'la référence vidée est remise');
      assertEqual(cellOf(notifs, 3, 'Projet'), 1, 'celle qui a changé depuis n\'est pas écrasée');
    });

    it('un geste = un pas : ce qu\'une même action écrit (plusieurs paquets, plusieurs tables) s\'annule d\'un coup ; un autre geste, un autre pas', async function () {
      await install();
      await write([['UpdateRecord', 'Projets', 1, { Statut_Macro: 'x' }]]);
      await write([['UpdateRecord', 'Instance_Points', 1, { Titre: 'Revue 2' }]]);
      assertEqual(U().state().undo.length, 1, 'même geste : un seul pas');
      assertEqual(U().state().undo[0].ops, 2);
      U()._gesture();
      await write([['UpdateRecord', 'Projets', 2, { Statut_Macro: 'y' }]]);
      assertEqual(U().state().undo.length, 2);
      await U().undo();
      assertEqual(cellOf(await read('Projets'), 2, 'Statut_Macro'), '2) Suivi');
      assertEqual(cellOf(await read('Projets'), 1, 'Statut_Macro'), 'x', 'le premier geste est intact');
      await U().undo();
      assertEqual(cellOf(await read('Projets'), 1, 'Statut_Macro'), '1) Instruction');
      assertEqual(cellOf(await read('Instance_Points'), 1, 'Titre'), 'Revue');
    });

    it('la même cellule réécrite tout de suite (saisie au fil de l\'eau) reste un seul pas, de la toute première valeur à la dernière ; revenir au point de départ ne laisse rien à défaire', async function () {
      await install();
      await write([['UpdateRecord', 'Instance_Points', 1, { Titre: 'Rev' }]]); U()._gesture();
      await write([['UpdateRecord', 'Instance_Points', 1, { Titre: 'Revu' }]]); U()._gesture();
      await write([['UpdateRecord', 'Instance_Points', 1, { Titre: 'Revue du budget' }]]);
      assertEqual(U().state().undo.length, 1);
      await U().undo();
      assertEqual(cellOf(await read('Instance_Points'), 1, 'Titre'), 'Revue', 'retour à la valeur d\'avant la saisie');
      U()._reset(); await install();
      await write([['UpdateRecord', 'Projets', 1, { Statut_Macro: 'zzz' }]]); U()._gesture();
      await write([['UpdateRecord', 'Projets', 1, { Statut_Macro: '1) Instruction' }]]);
      assertEqual(U().state().undo.length, 0, 'remis comme au départ : plus rien à annuler');
    });

    it('une nouvelle action vide la pile « rétablir » ; Rien à annuler / rétablir : un message, jamais d\'erreur', async function () {
      await install();
      await write([['UpdateRecord', 'Projets', 1, { Statut_Macro: 'x' }]]);
      await U().undo();
      assertTrue(U().canRedo());
      U()._gesture();
      await write([['UpdateRecord', 'Projets', 2, { Statut_Macro: 'y' }]]);
      assertFalse(U().canRedo());
      assertEqual(U().state().undo.length, 1, 'seule la dernière action reste dans la pile');
      assertTrue((await U().undo()).ok);
      const none = await U().undo();
      assertTrue(none.empty); assertEqual(toastText(), 'Rien à annuler.');
      assertTrue((await U().redo()).ok);
      const noneRedo = await U().redo();
      assertTrue(noneRedo.empty); assertEqual(toastText(), 'Rien à rétablir.');
    });

    it('conflit : si la cellule a changé depuis (autre personne, autre action), RIEN n\'est écrit, le message dit laquelle, le pas est retiré', async function () {
      await install();
      await write([['UpdateRecord', 'Projets', 1, { Statut_Macro: 'mon choix' }]]);
      await write([['UpdateRecord', 'Projets', 1, { Statut_Macro: 'le choix d\'un collègue' }]], { undo: false });
      const calls = window.__TEST_CALLS__.length;
      const result = await U().undo();
      assertFalse(result.ok); assertEqual(result.conflict.col, 'Statut_Macro');
      assertEqual(window.__TEST_CALLS__.length, calls, 'aucune écriture');
      assertEqual(cellOf(await read('Projets'), 1, 'Statut_Macro'), 'le choix d\'un collègue');
      assertEqual(toastText(), 'Non annulé : « statut macro » de projet n°1 est modifié depuis.');
      assertTrue(toast().classList.contains('error'));
      assertFalse(U().canUndo(), 'le pas périmé est retiré : le suivant redevient accessible');
    });

    it('annuler l\'ajout d\'une ligne que quelqu\'un a modifiée depuis : refusé (on ne supprime pas le travail des autres)', async function () {
      await install();
      const id = (await write([['AddRecord', 'Instance_Points', null, { Titre: 'Nouveau', Duree_min: 10, Parent: 0 }]])).retValues[0];
      await write([['UpdateRecord', 'Instance_Points', id, { Titre: 'Retouché' }]], { undo: false });
      const result = await U().undo();
      assertFalse(result.ok);
      assertTrue((await read('Instance_Points')).id.includes(id), 'la ligne est toujours là');
    });

    it('exclus de la pile : { undo: false }, préférences, tables de l\'import, structure ; { undo: { label } } nomme le pas ; l\'option est retirée avant l\'envoi à Grist', async function () {
      await install();
      window.__mockSetTable('Preferences_Widget', { id: [1], Filtre: [''] });
      window.__mockSetTable('Import_Brouillon', { id: [1], Json: [''] });
      await write([['UpdateRecord', 'Projets', 1, { Statut_Macro: 'a' }]], { undo: false });
      await write([['UpdateRecord', 'Preferences_Widget', 1, { Filtre: 'x' }]]);
      await write([['UpdateRecord', 'Import_Brouillon', 1, { Json: 'x' }]]);
      await write([['AddColumn', 'Projets', 'Neuf', { type: 'Text' }]]);
      assertEqual(U().state().undo.length, 0);
      await write([['UpdateRecord', 'Projets', 2, { Statut_Macro: 'b' }]], { undo: { label: 'Changer le statut de BETA' } });
      assertDeepEqual(stack(), ['Changer le statut de BETA']);
      assertEqual(cellOf(await read('Projets'), 1, 'Statut_Macro'), 'a', 'l\'écriture exclue est bien partie');
    });

    it('une écriture refusée par Grist ne laisse aucun pas, et l\'erreur d\'origine est rendue à l\'appelant', async function () {
      await install();
      let error = null;
      try { await write([['UpdateRecord', 'Projets', 99, { Statut_Macro: 'x' }]]); } catch (err) { error = err; }
      assertTrue(!!error, 'l\'erreur remonte');
      assertEqual(U().state().undo.length, 0);
    });

    it('une copie périmée (plus de 5 minutes) est relue AVANT l\'écriture : l\'ancienne valeur est celle de Grist à cet instant, et les écritures gardent leur ordre', async function () {
      await install();
      await read('Projets');
      window.__mockSetTable('Projets', { id: [1, 2, 3], Acronyme: ['ALPHA', 'BETA', 'GAMMA'], Statut_Macro: ['changé ailleurs', '2) Suivi', ''], Ligne_OPE: [['L'], ['L'], null], Total: [10, 20, 30], manualSort: [1, 2, 3] });
      U()._expire('Projets');
      const first = write([['UpdateRecord', 'Projets', 1, { Statut_Macro: 'un' }]]);
      const second = write([['UpdateRecord', 'Projets', 1, { Statut_Macro: 'deux' }]]);
      await Promise.all([first, second]);
      const writes = window.__TEST_CALLS__.filter(c => c.type === 'UpdateRecord' && c.table === 'Projets').map(c => c.fields.Statut_Macro);
      assertDeepEqual(writes, ['un', 'deux'], 'dans l\'ordre');
      assertEqual(cellOf(await read('Projets'), 1, 'Statut_Macro'), 'deux');
      await U().undo();
      assertEqual(cellOf(await read('Projets'), 1, 'Statut_Macro'), 'changé ailleurs', 'la vraie valeur d\'avant, pas celle de la copie périmée');
    });

    it('ce que le widget lit alimente la copie : aucune relecture avant l\'écriture quand la table vient d\'être lue', async function () {
      await install();
      await read('Projets');
      let reads = 0; const original = api().fetchTable;
      api().fetchTable = async function (name) { reads += 1; return original.call(this, name); };
      try { await write([['UpdateRecord', 'Projets', 1, { Statut_Macro: 'x' }]]); } finally { api().fetchTable = original; }
      assertEqual(reads, 0, 'aucune lecture de plus');
      assertEqual(U().state().undo.length, 1);
    });

    it('un pas qu\'on ne sait pas défaire pose un repère : Ctrl+Z le dit et ne remonte pas silencieusement par-dessus ; le Ctrl+Z suivant défait l\'action d\'avant', async function () {
      await install();
      await write([['UpdateRecord', 'Projets', 1, { Statut_Macro: 'avant' }]]); U()._gesture();
      U()._barrier('Import de 40 projets');
      const first = await U().undo();
      assertTrue(first.barrier);
      assertIncludes(toastText(), 'Non annulable : Import de 40 projets');
      assertEqual(cellOf(await read('Projets'), 1, 'Statut_Macro'), 'avant', 'rien n\'a été défait par-dessus');
      await U().undo();
      assertEqual(cellOf(await read('Projets'), 1, 'Statut_Macro'), '1) Instruction');
    });

    it('les abonnés sont prévenus après chaque annulation / rétablissement, avec les tables touchées (les pages se relisent)', async function () {
      await install();
      const seen = [];
      const off = U().onApplied(info => { seen.push(`${info.direction}:${info.tables.join(',')}`); });
      try {
        await write([['UpdateRecord', 'Instance_Points', 2, { Duree_min: 45 }]]);
        await U().undo(); await U().redo();
      } finally { off(); }
      assertDeepEqual(seen, ['undo:Instance_Points', 'redo:Instance_Points']);
    });

    it('le nombre de pas est borné (50) : les plus anciens partent', async function () {
      await install();
      for (let i = 0; i < 55; i += 1) { U()._gesture(); await write([['UpdateRecord', 'Instance_Points', 1 + (i % 2), { Duree_min: 100 + i }]]); }
      assertEqual(U().state().undo.length, 50);
    });
  });

  // ---------------------------------------------------------------------------------------------
  // Partie 3 — clavier, message, boutons
  // ---------------------------------------------------------------------------------------------
  const keydown = (target, key, extra) => {
    const event = new KeyboardEvent('keydown', Object.assign({ key, ctrlKey: true, bubbles: true, cancelable: true }, extra || {}));
    target.dispatchEvent(event);
    return event;
  };
  describe('Annuler partout — clavier, message et boutons', function () {
    it('Ctrl+Z annule, Ctrl+Y et Ctrl+Maj+Z rétablissent (Cmd sur Mac) ; le message dit ce qui a été fait et propose de revenir', async function () {
      await install();
      await write([['UpdateRecord', 'Projets', 1, { Statut_Macro: 'x' }]]);
      const z = keydown(document.body, 'z');
      assertTrue(z.defaultPrevented, 'la touche est gardée');
      await waitFor(() => U().canRedo(), 'annulé');
      assertEqual(cellOf(await read('Projets'), 1, 'Statut_Macro'), '1) Instruction');
      assertEqual(toastText(), 'Annulé : Projet « ALPHA » : statut macro · cliquez ici pour rétablir (Ctrl+Y)');
      assertTrue(toast().classList.contains('has-detail') && !toast().classList.contains('error'));
      keydown(document.body, 'y');
      await waitFor(() => U().canUndo(), 'rétabli');
      assertEqual(toastText().indexOf('Rétabli : Projet « ALPHA » : statut macro'), 0);
      keydown(document.body, 'z', { ctrlKey: false, metaKey: true });
      await waitFor(() => U().canRedo(), 'annulé (Cmd+Z)');
      keydown(document.body, 'Z', { shiftKey: true });
      await waitFor(() => U().canUndo(), 'rétabli (Ctrl+Maj+Z)');
      assertEqual(cellOf(await read('Projets'), 1, 'Statut_Macro'), 'x');
    });

    it('cliquer sur le message rétablit (et inversement)', async function () {
      await install();
      await write([['UpdateRecord', 'Projets', 1, { Statut_Macro: 'x' }]]);
      await U().undo();
      fireMouse(toast(), 'click');
      await waitFor(() => U().canUndo(), 'rétabli par le message');
      assertEqual(cellOf(await read('Projets'), 1, 'Statut_Macro'), 'x');
    });

    it('un champ de saisie garde son annuler natif ; une fenêtre ouverte aussi ; une case à cocher ne gêne pas', async function () {
      await install();
      await write([['UpdateRecord', 'Projets', 1, { Statut_Macro: 'x' }]]);
      const host = document.createElement('div');
      host.innerHTML = '<input id="u-text" type="text"><textarea id="u-area"></textarea><select id="u-sel"><option>a</option></select><div id="u-edit" contenteditable="true"></div><input id="u-check" type="checkbox">';
      document.body.appendChild(host);
      try {
        ['u-text', 'u-area', 'u-sel', 'u-edit'].forEach(id => assertFalse(keydown(document.getElementById(id), 'z').defaultPrevented, `${id} : annuler natif`));
        assertTrue(U().canUndo(), 'rien n\'a été annulé');
        const modal = document.createElement('div'); modal.className = 'cp-modal'; modal.textContent = 'fenêtre'; document.body.appendChild(modal);
        assertFalse(keydown(document.body, 'z').defaultPrevented, 'fenêtre ouverte');
        modal.remove();
        assertTrue(keydown(document.getElementById('u-check'), 'z').defaultPrevented, 'case à cocher : on annule');
        await waitFor(() => U().canRedo(), 'annulé');
      } finally { host.remove(); }
    });

    it('le champ qui a le curseur décide, même si la touche est envoyée au document (page OPE : Ctrl+Z dans la recherche ne défait rien)', async function () {
      await install();
      await write([['UpdateRecord', 'Projets', 1, { Statut_Macro: 'x' }]]);
      const input = document.createElement('input'); input.type = 'text'; document.body.appendChild(input);
      try {
        input.focus();
        assertTrue(document.activeElement === input, 'curseur dans le champ');
        assertFalse(keydown(document, 'z').defaultPrevented, 'annuler natif du champ');
        await wait(60);
        assertTrue(U().canUndo() && !U().canRedo(), 'rien n\'a été annulé');
        input.blur();
        assertTrue(keydown(document, 'z').defaultPrevented, 'curseur sorti du champ : Ctrl+Z annule');
        await waitFor(() => U().canRedo(), 'annulé');
      } finally { input.remove(); }
    });

    it('un gestionnaire de page qui a gardé la touche passe avant (l\'import a son brouillon) ; Alt+Ctrl+Z et Ctrl+Maj+Y ne font rien', async function () {
      await install();
      await write([['UpdateRecord', 'Projets', 1, { Statut_Macro: 'x' }]]);
      const own = event => { if (event.key === 'z') event.preventDefault(); };
      document.addEventListener('keydown', own);
      try { keydown(document.body, 'z'); } finally { document.removeEventListener('keydown', own); }
      await settle();
      assertTrue(U().canUndo() && !U().canRedo(), 'la page a gardé la touche');
      assertFalse(keydown(document.body, 'z', { altKey: true }).defaultPrevented);
      assertFalse(keydown(document.body, 'y', { shiftKey: true }).defaultPrevented);
    });

    it('les boutons ↶ ↷ : désactivés avec leur raison dans la bulle, puis « Annuler : … (Ctrl+Z) » ; le clic fait la même chose que le clavier', async function () {
      const host = document.createElement('div');
      host.innerHTML = '<button id="btn-undo" disabled></button><button id="btn-redo" disabled></button>';
      document.body.appendChild(host);
      try {
        await install();
        U().mountUi();
        const undoBtn = document.getElementById('btn-undo'), redoBtn = document.getElementById('btn-redo');
        assertTrue(undoBtn.disabled && redoBtn.disabled);
        assertEqual(undoBtn.title, 'Rien à annuler (Ctrl+Z)'); assertEqual(redoBtn.title, 'Rien à rétablir (Ctrl+Y)');
        await write([['UpdateRecord', 'Projets', 1, { Statut_Macro: 'x' }]]);
        assertFalse(undoBtn.disabled); assertTrue(redoBtn.disabled);
        assertEqual(undoBtn.title, 'Annuler : Projet « ALPHA » : statut macro (Ctrl+Z)');
        assertEqual(undoBtn.getAttribute('aria-label'), undoBtn.title);
        undoBtn.click();
        await waitFor(() => U().canRedo(), 'annulé au bouton');
        assertFalse(redoBtn.disabled); assertTrue(undoBtn.disabled);
        assertEqual(redoBtn.title, 'Rétablir : Projet « ALPHA » : statut macro (Ctrl+Y)');
        redoBtn.click();
        await waitFor(() => U().canUndo(), 'rétabli au bouton');
        assertEqual(cellOf(await read('Projets'), 1, 'Statut_Macro'), 'x');
      } finally { host.remove(); }
    });

    it('offer() : le message d\'une action propose d\'annuler (Ctrl+Z) ; un clic annule CE pas, sauf si d\'autres ont suivi', async function () {
      await install();
      await write([['UpdateRecord', 'Projets', 1, { Statut_Macro: 'x' }]]);
      U().offer('Statut changé');
      assertEqual(toastText(), 'Statut changé · cliquez ici pour annuler (Ctrl+Z)');
      fireMouse(toast(), 'click');
      await waitFor(() => U().canRedo(), 'annulé par le message');
      U()._reset(); await install();
      await write([['UpdateRecord', 'Projets', 1, { Statut_Macro: 'x' }]]);
      U().offer('Statut changé');
      U()._gesture();
      await write([['UpdateRecord', 'Projets', 2, { Statut_Macro: 'y' }]]);
      fireMouse(toast(), 'click');
      await settle();
      assertEqual(U().state().undo.length, 2, 'rien n\'est annulé : un autre pas est passé dessus');
    });
  });
})();
