/**
 * Garde-fou « UB Invest est le référentiel, le widget n'y touche jamais » — 10/12/2026.
 *
 * Antoine : « le widget ne devrait JAMAIS JAMAIS JAMAIS afficher côté UB Invest quelque chose qui n'est pas sur UB Invest, c'est du contrôle de gestion, UB Invest c'est le référentiel, tu ne le ré-écris JAMAIS ».
 * Import_Financements est la copie d'UB Invest (chaque envoi du script y ajoute ses lignes). Règles (js/core/source-guard.js, installé sur docApi.applyUserActions : un seul point pour toutes les pages) :
 *  - permis : ajouter des lignes (fichier d'export tel quel), poser `Lot` et `Retire_de_la_file` (suivi), créer la table et ses colonnes, retirer les lignes d'un chargement de fichier en l'annulant ;
 *  - refusé, avec la raison : toute autre modification (nom de projet, financeur, montant, ligne budgétaire…), toute suppression ailleurs, renommer / supprimer table ou colonne, remplacer les données.
 *  - balayage du code : aucun chemin d'écriture sur la table hors de la liste ci-dessous ; un nouveau chemin fait échouer ce test et dit quoi relire.
 */
(function () {
  'use strict';

  const G = () => window.SourceGuard;
  const T = 'Import_Financements';

  describe('Garde-fou — Import_Financements (le référentiel UB Invest) n\'est jamais réécrit par le widget', function () {
    const refused = [
      ['changer le nom d\'un projet', [['UpdateRecord', T, 4, { Projet: 'Autre nom' }]]],
      ['changer un montant', [['UpdateRecord', T, 4, { Montant_attribue: 1 }]]],
      ['changer une ligne budgétaire', [['UpdateRecord', T, 4, { Ligne_budgetaire: 'X' }]]],
      ['changer un financeur ET poser un lot dans la même action', [['UpdateRecord', T, 4, { Financeur: 'IDEX', Lot: 'L1' }]]],
      ['plusieurs lignes d\'un coup (BulkUpdateRecord) sur un nom', [['BulkUpdateRecord', T, [1, 2], { Projet: ['A', 'B'] }]]],
      ['supprimer une ligne', [['RemoveRecord', T, 4]]],
      ['supprimer des lignes', [['BulkRemoveRecord', T, [1, 2]]]],
      ['supprimer la table', [['RemoveTable', T]]],
      ['renommer la table', [['RenameTable', T, 'Autre']]],
      ['supprimer une colonne', [['RemoveColumn', T, 'Projet']]],
      ['renommer une colonne', [['RenameColumn', T, 'Projet', 'Nom']]],
      ['remplacer toutes les données', [['ReplaceTableData', T, [1], {}]]],
      ['ajouter-ou-mettre-à-jour (réécrit une ligne existante)', [['AddOrUpdateRecord', T, {}, {}]]],
      ['faire d\'une colonne d\'UB Invest une colonne formule (ses données seraient recalculées)', [['ModifyColumn', T, 'Montant_attribue', { isFormula: true, formula: '0' }]]],
      ['poser une formule sur une colonne', [['ModifyColumn', T, 'Projet', { formula: '$Acronyme' }]]],
      ['changer le type d\'une colonne (les valeurs seraient converties)', [['ModifyColumn', T, 'Montant_attribue', { type: 'Text' }]]],
      ['changer le recalcul d\'une colonne', [['ModifyColumn', T, 'Consomme_AE', { recalcWhen: 2, recalcDeps: [3] }]]],
      ['présentation ET type dans la même action', [['ModifyColumn', T, 'Projet', { description: 'x', type: 'Int' }]]],
      ['une action refusée au milieu d\'actions permises', [['UpdateRecord', 'Projets', 1, { Acronyme: 'x' }], ['UpdateRecord', T, 4, { Projet: 'x' }], ['AddRecord', 'Projets', null, {}]]]
    ];
    const allowed = [
      ['ajouter une ligne d\'un fichier d\'export, telle quelle', [['AddRecord', T, null, { Projet: 'Alpha', N_OPE: 'OPE-1', Montant_attribue: 10 }]]],
      ['ajouter des lignes', [['BulkAddRecord', T, [null, null], { Projet: ['A', 'B'] }]]],
      ['rattacher une ligne à son lot (Lot)', [['UpdateRecord', T, 4, { Lot: 'Reprise unique' }]]],
      ['retirer / remettre un projet de la file d\'attente (Retire_de_la_file)', [['BulkUpdateRecord', T, [1, 2], { Retire_de_la_file: ['2026-12-10T10:00:00Z', ''] }]]],
      ['créer la table et ses colonnes', [['AddTable', T, []], ['AddColumn', T, 'Lot', {}], ['ModifyColumn', T, 'Lot', {}]]],
      ['décrire une colonne (description, options d\'affichage) : la présentation ne touche pas aux données', [['ModifyColumn', T, 'Projet', { description: 'Nom court du projet', widgetOptions: '{"alignment":"left"}' }]]],
      ['toute écriture sur une AUTRE table, même du même nom de colonne', [['UpdateRecord', 'Projets', 1, { Projet: 'x', Montant_attribue: 3 }], ['RemoveRecord', 'Projets', 3]]]
    ];

    it('refus : toute modification des données d\'UB Invest, avec la raison dite en une phrase', function () {
      refused.forEach(([what, actions]) => {
        const why = G().refusal(actions);
        assertTrue(!!why, 'refusé : ' + what);
        assertTrue(why.includes(T), 'la raison nomme la table (' + what + ') : ' + why);
      });
    });

    it('permis : l\'ajout des envois tels quels, le suivi (Lot, file d\'attente), la création de la table, et toute autre table', function () {
      allowed.forEach(([what, actions]) => assertEqual(G().refusal(actions), '', 'permis : ' + what));
    });

    it('retirer des lignes n\'est permis QUE pour les lignes d\'un chargement de fichier annulé (allowRemoval(ids, tâche)), et le permis ne survit pas au bloc', async function () {
      const removal = [['BulkRemoveRecord', T, [1, 2]]];
      assertTrue(!!G().refusal(removal), 'refusé hors du bloc');
      await G().allowRemoval([1, 2], async () => { assertEqual(G().refusal(removal), '', 'permis dans le bloc, pour ses lignes'); });
      assertTrue(!!G().refusal(removal), 'refusé de nouveau après le bloc');
      try { await G().allowRemoval([1, 2], async () => { throw new Error('échec'); }); } catch (err) { /* attendu */ }
      assertTrue(!!G().refusal(removal), 'refusé aussi après un bloc qui a échoué');
    });

    it('le permis de retrait est lié aux LIGNES visées : pendant une annulation, supprimer une autre ligne reste refusé (audit F1)', async function () {
      await G().allowRemoval([1, 2], async () => {
        assertEqual(G().refusal([['RemoveRecord', T, 1]]), '', 'une ligne du chargement : permis');
        assertEqual(G().refusal([['BulkRemoveRecord', T, [2, 1]]]), '', 'ses deux lignes : permis');
        const why = G().refusal([['RemoveRecord', T, 3]]);
        assertTrue(!!why && why.includes(T) && why.includes('3'), 'une ligne qui n\'est pas du chargement : refusé, la raison nomme la ligne : ' + why);
        assertTrue(!!G().refusal([['BulkRemoveRecord', T, [1, 2, 3]]]), 'une seule ligne en trop suffit à tout refuser');
        assertTrue(!!G().refusal([['BulkRemoveRecord', T, []]]), 'une suppression sans ligne nommée n\'est jamais permise');
        assertEqual(G().refusal([['RemoveRecord', 'Projets', 3]]), '', 'une autre table n\'est pas concernée');
      });
    });

    it('deux annulations qui se chevauchent : chacune garde SES lignes, la fin de l\'une ne retire pas le permis de l\'autre', async function () {
      let releaseFirst;
      const first = G().allowRemoval([10], () => new Promise(resolve => { releaseFirst = resolve; }));
      await G().allowRemoval([20], async () => {
        assertEqual(G().refusal([['RemoveRecord', T, 10]]), '', 'ligne de la première annulation, toujours en cours');
        assertEqual(G().refusal([['RemoveRecord', T, 20]]), '', 'ligne de la seconde');
      });
      assertEqual(G().refusal([['RemoveRecord', T, 10]]), '', 'la première garde son permis après la fin de la seconde');
      assertTrue(!!G().refusal([['RemoveRecord', T, 20]]), 'la seconde a rendu le sien');
      releaseFirst(); await first;
      assertTrue(!!G().refusal([['RemoveRecord', T, 10]]), 'plus rien ne reste permis');
    });

    it('l\'ancienne forme allowRemoval(tâche), sans liste de lignes, est refusée : plus de permis de table', async function () {
      let message = '';
      try { await G().allowRemoval(async () => 'x'); } catch (err) { message = err.message; }
      assertTrue(/liste des lignes/.test(message), 'dit quoi fournir : ' + message);
      assertTrue(!!G().refusal([['RemoveRecord', T, 1]]), 'aucun permis laissé derrière');
    });

    it('removalsIn : les lignes qu\'un plan d\'annulation retire d\'Import_Financements, et seulement elles', function () {
      const ids = G().removalsIn([['RemoveRecord', T, 7], ['BulkRemoveRecord', T, [8, 9]], ['RemoveRecord', 'Projets', 99], ['UpdateRecord', 'Import_Journal', 1, { Annule: true }]]);
      assertDeepEqual(ids.sort((a, b) => a - b), [7, 8, 9], 'les lignes de la table source seulement');
    });

    it('branché sur Grist : une écriture refusée ne part PAS (aucun appel), l\'erreur dit pourquoi ; un ajout et un suivi partent', async function () {
      // Au démarrage du widget (CoreGrist.ready) : le garde-fou est posé le premier, au plus près de Grist, et son script est chargé avant grist-api.js.
      const startup = await (await fetch('../js/core/grist-api.js', { cache: 'no-store' })).text(), html = await (await fetch('../index.html', { cache: 'no-store' })).text();
      assertTrue(startup.indexOf('SourceGuard.install(gristInstance.docApi)') > 0 && startup.indexOf('SourceGuard.install(gristInstance.docApi)') < startup.indexOf('CoreUndo.install(gristInstance.docApi)'), 'grist-api.js pose le garde-fou avant l\'annulation');
      assertTrue(html.indexOf('js/core/source-guard.js') > 0 && html.indexOf('js/core/source-guard.js') < html.indexOf('js/core/grist-api.js'), 'index.html charge source-guard.js avant grist-api.js');
      window.__mockSetTable(T, { id: [1], Projet: ['Alpha'], Lot: [''] });
      const docApi = window.grist.docApi, wasInstalled = !!docApi.__sourceGuardInstalled, outermost = docApi.applyUserActions;
      try {
        G().install(docApi); // comme au démarrage ; idempotent
        G().install(docApi);
        assertTrue(!!docApi.__sourceGuardInstalled, 'le garde-fou enveloppe docApi.applyUserActions');
        await guardedChecks(docApi);
      } finally { if (!wasInstalled) { docApi.applyUserActions = outermost; delete docApi.__sourceGuardInstalled; } } // un test ne laisse aucune enveloppe de plus aux suivants
    });

    async function guardedChecks(docApi) {
      const before = window.__TEST_CALLS__.length;
      let message = '';
      try { await docApi.applyUserActions([['UpdateRecord', T, 1, { Projet: 'Réécrit' }]]); } catch (err) { message = err.message; }
      assertTrue(message.includes(T) && /copie d'UB Invest/.test(message), 'l\'erreur dit pourquoi : ' + message);
      assertEqual(window.__TEST_CALLS__.slice(before).filter(call => call.table === T).length, 0, 'rien n\'est envoyé à Grist');
      // Le suivi d'un lot, lui, part.
      await docApi.applyUserActions([['UpdateRecord', T, 1, { Lot: 'LOT-SUIVI' }]]);
      assertEqual(window.__TEST_CALLS__.slice(before).filter(call => call.table === T && call.fields && call.fields.Lot === 'LOT-SUIVI').length, 1, 'le suivi du lot est écrit');
      const table = await docApi.fetchTable(T);
      assertDeepEqual([table.Projet[0], table.Lot[0]], ['Alpha', 'LOT-SUIVI'], 'le nom du projet n\'a pas bougé, le lot oui');
    }

    it('balayage du code : aucun chemin d\'écriture sur Import_Financements hors de la liste connue (un nouveau chemin fait échouer ce test)', async function () {
      const html = await (await fetch('../index.html', { cache: 'no-store' })).text();
      const names = (html.match(/src="js\/[^"]+"/g) || []).map(src => src.slice(5, -1));
      assertTrue(names.length > 40, 'les scripts de index.html sont trouvés : ' + names.length);
      const files = {};
      await Promise.all(names.map(async name => { files[name] = await (await fetch('../' + name, { cache: 'no-store' })).text(); }));
      // Chaque action littérale ['Kind', <table = Import_Financements>, …] du code : fichier + genre d'action.
      const found = [];
      const TARGET = String.raw`(?:L\(\)\.SOURCE_TABLE|L\.SOURCE_TABLE|SOURCE_TABLE|'Import_Financements'|table)`;
      Object.keys(files).forEach(name => {
        const re = new RegExp(String.raw`\[\s*'(AddRecord|BulkAddRecord|UpdateRecord|BulkUpdateRecord|RemoveRecord|BulkRemoveRecord|ReplaceTableData|AddOrUpdateRecord|RenameTable|RemoveTable|RenameColumn|RemoveColumn)'\s*,\s*(${TARGET})\b`, 'g');
        let match;
        while ((match = re.exec(files[name]))) {
          // « table » seul est un nom de variable : on ne le retient que dans les fichiers qui parlent de la table source.
          if (match[2] === 'table' && !/SOURCE_TABLE|Import_Financements/.test(files[name].slice(Math.max(0, match.index - 400), match.index + 400))) continue;
          found.push(`${name} : ${match[1]}`);
        }
      });
      const known = [
        'js/pages/import-historique-logic.js : RemoveRecord',   // défaire un chargement de fichier (permis par SourceGuard.allowRemoval)
        'js/pages/import-lots-logic.js : UpdateRecord',          // Retire_de_la_file : un projet à la fois dans la file d'attente
        'js/pages/page-import-historique.js : UpdateRecord',     // Lot : rattacher d'anciennes lignes à leur lot
        'js/pages/page-import-historique.js : AddRecord'         // charger un fichier d'export tel quel
      ];
      const unknown = Array.from(new Set(found)).filter(item => !known.includes(item));
      assertDeepEqual(unknown, [], 'chemin d\'écriture NOUVEAU sur Import_Financements : le référentiel UB Invest ne se réécrit jamais (relire js/core/source-guard.js avant de l\'autoriser) : ' + unknown.join(' ; '));
    });
  });
})();
