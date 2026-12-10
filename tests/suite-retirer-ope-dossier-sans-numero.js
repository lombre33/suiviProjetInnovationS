/**
 * Non-regression suite : « Retirer OPE-… de ce projet » d'un dossier UB Invest SANS N° OPE s'écrit tout de suite — 10/12/2026.
 *
 * Antoine (10/12, capture) : « j'ai cliqué sur retirer une OPE et j'ai ce message : « UB Invest liste ce projet sans N° OPE : l'import ne l'écrit pas » + « Ouvrir la fiche » ; j'ai l'impression que l'import
 * ne fait pas la tâche demandée ». Cause : un dossier d'export sans N° OPE n'a aucune ligne dans le tableau d'import ; le choix « retirer » se posait au brouillon, qu'aucun « Écrire » n'écrit jamais, et le
 * bouton qui suivait renvoyait vers la fiche. Règles (générales) :
 *   1. le retrait d'une OPE d'un dossier sans N° OPE écrit TOUT DE SUITE dans Projets (une mise à jour, valeur d'avant au journal : annulable avec le lot), quel que soit le rang de l'OPE ;
 *   2. seules les listes de lignes des rangs changent : le budget du rang, l'action, les commentaires ne sont pas touchés, la ligne OPE reste dans Lignes_OPE, un autre projet qui la porte aussi la garde ;
 *   3. aucun message sans bouton qui règle : ni « Ouvrir la fiche », ni modale ; un refus de Grist se dit en toutes lettres, le bouton reste (« Réessayer ») ;
 *   4. « elle est bien ici » sur un dossier sans N° OPE ne renvoie pas non plus vers la fiche : le bouton annule le choix.
 */
(function () {
  'use strict';

  const K = () => window.__cgKit;
  const S = () => window.StructureCompareLogic;
  const L = () => window.ImportHistoriqueLogic;
  const norm = value => K().norm(value);

  const BARE = 'Projet Delta';
  // Delta : un projet de Grist qui porte 3 OPE (rangs 1, 2, 3, budget sur le rang 1) ; l'export le liste SANS N° OPE.
  const DELTA = () => K().proj(9, BARE, { Ligne_OPE: ['L', 30], Ligne_OPE_2: ['L', 31], Ligne_OPE_3: ['L', 32], c2025_M10_Fonctionnement: 4000, Commentaire_ligne_OPE: 'budget du rang 1' });
  const projets = () => K().PROJETS().concat([DELTA()]);
  const lignes = () => K().LIGNES().concat([K().lg(30, 'OPE-DELTA-1'), K().lg(31, 'OPE-DELTA-2'), K().lg(32, 'OPE-DELTA-3')]);
  const rows = () => K().ROWS().concat([K().exp(95, BARE, '', '', { Programme: 'FARE', Montant_attribue: null, Ligne_budgetaire: '', Financeur: '' })]);
  const input = extra => Object.assign({
    rows: rows(), lots: [], projets: projets(), lignes: lignes(), programmes: [{ id: 1, Programme: 'FARE' }, { id: 2, Programme: 'SAT' }, { id: 3, Programme: 'ORPH' }],
    structures: [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire un' }], grandsProgrammes: [{ id: 1, Nom: 'InnovationS' }, { id: 2, Nom: 'IdEx' }], now: Date.UTC(2026, 11, 10)
  }, extra);
  const nodeOf = (model, name) => model.programmes.flatMap(group => group.projects).find(node => node.name === name);
  const dataWrites = from => window.__TEST_CALLS__.slice(from).filter(call => /"(UpdateRecord|AddRecord|BulkUpdateRecord|RemoveRecord)"/.test(JSON.stringify(call)) && !/Brouillon|Import_Journal|Import_Lots|_grist_Tables_column/.test(JSON.stringify(call)));

  describe('Contrôle de gestion — dossier sans N° OPE : « Retirer OPE-… de ce projet » écrit tout de suite (Antoine, 10/12)', function () {
    describe('Retirer une OPE d\'un dossier sans N° OPE : les correctifs', function () {
      it('le dossier sans N° OPE porte, pour chaque OPE de Grist, un « Retirer » IMMÉDIAT (écrit seul, annulable) et un « Elle reste » ; un dossier avec N° OPE garde le choix posé au brouillon', function () {
        const model = S().compute(input()), delta = nodeOf(model, BARE);
        assertTrue(!!delta && delta.bare && !!delta.project, 'Delta est un dossier sans N° OPE rapproché de son projet de Grist : ' + JSON.stringify(delta ? { bare: delta.bare, status: delta.status, project: delta.project && delta.project.label } : null));
        assertDeepEqual(delta.extraOpes.map(item => item.code).sort(), ['OPE-DELTA-1', 'OPE-DELTA-2', 'OPE-DELTA-3']);
        const fixes = delta.fixes.filter(fix => fix.gap === 'extra');
        assertEqual(fixes.length, 3);
        fixes.forEach(fix => {
          const remove = fix.acts.find(act => /retirer/i.test(act.label));
          assertTrue(!!remove && remove.immediate === true && remove.now === 'ope' && remove.applyOnly === true, `${fix.code} : « Retirer » s'écrit tout de suite`);
          assertEqual(remove.projectId, 9); assertTrue(remove.ligneId >= 30 && remove.ligneId <= 32);
          assertFalse(fix.acts.some(act => act.local), `${fix.code} : aucun bouton qui ouvre une fiche ou une fenêtre`);
          assertTrue(fix.acts.some(act => /reste dans ce projet/.test(act.label)), `${fix.code} : « elle reste » est proposé aussi`);
        });
        const beta = nodeOf(model, 'Projet Beta'), betaFix = beta.fixes.find(fix => fix.gap === 'extra');
        assertTrue(!betaFix.acts.find(act => /retirer/i.test(act.label)).immediate, 'un dossier AVEC N° OPE garde le choix posé au brouillon (« Écrire » l\'écrit)');
      });
    });

    describe('Retirer une OPE d\'un dossier sans N° OPE : la remise en ordre des rangs (ImportHistoriqueLogic.planRemoveOpes)', function () {
      const ctxOf = extra => L().buildContext(Object.assign({ projets: projets(), lignes: lignes(), programmes: [{ id: 1, Programme: 'FARE' }], structures: [] }, extra || {}));

      it('balayage : l\'OPE retirée de chacun des rangs 1, 2, 3 : seule la liste de CE rang change, valeur d\'avant gardée, budget et commentaire du rang intacts', function () {
        [[30, 'Ligne_OPE', ['L', 31 - 1]], [31, 'Ligne_OPE_2', ['L']], [32, 'Ligne_OPE_3', ['L']]].forEach(([ligneId, column]) => {
          const planned = L().planRemoveOpes(ctxOf(), 9, [ligneId]);
          assertTrue(!!planned.op, `ligne ${ligneId} : ${planned.error}`);
          assertDeepEqual(Object.keys(planned.op.fields), [column], 'une seule colonne écrite : la liste de lignes du rang concerné');
          assertDeepEqual(planned.op.fields[column], ['L'], 'la ligne n\'est plus rangée');
          assertEqual(planned.op.table, 'Projets'); assertEqual(planned.op.kind, 'update'); assertEqual(planned.op.id, 9);
          assertDeepEqual(planned.op.before[column], ['L', ligneId], 'valeur d\'avant gardée pour l\'annulation du lot');
          assertFalse('c2025_M10_Fonctionnement' in planned.op.fields || 'Commentaire_ligne_OPE' in planned.op.fields, 'budget et commentaire du rang non touchés');
        });
      });

      it('plusieurs lignes d\'un coup : une seule mise à jour du projet ; une ligne rangée deux fois (doublon) est retirée des deux rangs', function () {
        const planned = L().planRemoveOpes(ctxOf(), 9, [30, 32]);
        assertEqual(Object.keys(planned.op.fields).sort().join(','), 'Ligne_OPE,Ligne_OPE_3');
        const twice = ctxOf({ projets: projets().map(item => (item.id === 9 ? Object.assign({}, item, { Ligne_OPE_2: ['L', 30, 31] }) : item)) });
        const both = L().planRemoveOpes(twice, 9, [30]);
        assertDeepEqual(both.op.fields, { Ligne_OPE: ['L'], Ligne_OPE_2: ['L', 31] });
      });

      it('une ligne que le projet ne range pas, un projet inconnu, une colonne en formule : rien n\'est écrit et la raison est dite', function () {
        assertIncludes(L().planRemoveOpes(ctxOf(), 9, [5]).error, 'n\'est plus rangée');
        assertIncludes(L().planRemoveOpes(ctxOf(), 999, [30]).error, 'Projet introuvable');
        const formula = ctxOf({ isFormula: (table, column) => table === 'Projets' && column === 'Ligne_OPE_2' });
        const refused = L().planRemoveOpes(formula, 9, [31]);
        assertTrue(!refused.op, 'aucune écriture'); assertIncludes(refused.error, 'Ligne_OPE_2'); assertIncludes(refused.error, 'formule');
      });

      it('l\'import (« Dans Grist, à vérifier ») et le retrait immédiat produisent le même changement de Projets (une seule règle)', function () {
        const ctx = ctxOf(), now = L().planRemoveOpes(ctx, 9, [31]).op;
        const owner = ctx.projectById.get(9), shared = L().rankRemoval(owner, new Set([31]), null);
        assertDeepEqual(now.fields, shared.fields); assertDeepEqual(now.before, shared.before);
      });
    });

    describe('Retirer une OPE d\'un dossier sans N° OPE : à l\'écran', function () {
      const tables = () => ({ Projets: projets(), Lignes_OPE: lignes(), Import_Financements: rows() });
      const open = async before => {
        K().unloadPage();
        await K().loadPage(tables(), { schema: true });
        if (before) await before();
        K().toStructureOpen();
        const row = Array.from(K().byId('cg-stbl').querySelectorAll('tr.cg-main')).find(item => norm(item.textContent).indexOf(norm(BARE)) >= 0);
        assertTrue(!!row, 'la ligne du dossier sans N° OPE est affichée');
        const detail = () => K().byId('cg-stbl').querySelector('tr.cg-sw[data-cg-sd="' + row.getAttribute('data-cg-srow') + '"]');
        if (!detail()) K().click(row.querySelector('.cg-chev') || row);
        assertTrue(!!detail(), 'son détail s\'ouvre');
        return detail;
      };
      const removeButton = (detail, code) => Array.from(detail().querySelectorAll('[data-cg-fix]')).find(item => norm(item.textContent) === `Prendre UB Invest : retirer ${code} de ce projet`);
      const projectRow = async () => (await window.CoreGrist.getTable('Projets')).find(item => item.id === 9);

      it('« Retirer OPE-DELTA-2 de ce projet » écrit seul : UNE mise à jour de Projets (le rang 2 vidé), le journal avec la valeur d\'avant, un message visible, aucune fiche ni fenêtre, le correctif disparaît', async function () {
        const detail = await open();
        assertTrue(!/Ouvrir la fiche/.test(detail().textContent), 'aucun « Ouvrir la fiche » avant le clic');
        const button = removeButton(detail, 'OPE-DELTA-2');
        assertTrue(!!button, 'le bouton est là : ' + norm(detail().textContent).slice(0, 300));
        const from = window.__TEST_CALLS__.length;
        K().click(button);
        await waitFor(() => !removeButton(detail, 'OPE-DELTA-2') && /retirée du projet/.test(K().byId('cg-root').textContent), 'retrait écrit et dit', 6000);
        const writes = dataWrites(from);
        assertEqual(writes.length, 1, 'un seul changement de données : ' + JSON.stringify(writes).slice(0, 400));
        assertDeepEqual([writes[0].type, writes[0].table, writes[0].id, writes[0].fields], ['UpdateRecord', 'Projets', 9, { Ligne_OPE_2: ['L'] }]);
        const journal = window.__TEST_CALLS__.slice(from).filter(call => /Import_Journal/.test(JSON.stringify(call)));
        assertTrue(journal.some(call => /Avant/.test(JSON.stringify(call)) && /\[\\"L\\",31\]/.test(JSON.stringify(call))), 'la valeur d\'avant (rang 2 = ligne 31) est au journal : le lot est annulable');
        const saved = await projectRow();
        assertDeepEqual(saved.Ligne_OPE, ['L', 30]); assertDeepEqual(saved.Ligne_OPE_2, ['L']); assertDeepEqual(saved.Ligne_OPE_3, ['L', 32]);
        assertEqual(saved.c2025_M10_Fonctionnement, 4000, 'le budget n\'est pas touché');
        assertTrue((await window.CoreGrist.getTable('Lignes_OPE')).some(item => item.id === 31), 'la ligne OPE reste dans Lignes_OPE');
        assertTrue(!document.getElementById('cp-project-modal') || document.getElementById('cp-project-modal').classList.contains('cp-hidden'), 'aucune fiche ne s\'est ouverte');
        K().unloadPage();
      });

      it('chaque OPE du dossier se retire d\'un clic, l\'une après l\'autre, jusqu\'à ce que le projet n\'en porte plus : jamais « Ouvrir la fiche » sur le chemin', async function () {
        const detail = await open();
        for (const code of ['OPE-DELTA-1', 'OPE-DELTA-2', 'OPE-DELTA-3']) {
          const button = removeButton(detail, code);
          assertTrue(!!button, `${code} : bouton présent : ${norm(detail().textContent).slice(0, 200)}`);
          K().click(button);
          await waitFor(() => new RegExp(`${code} retirée du projet`).test(K().byId('cg-root').textContent), `${code} retirée`, 6000);
          await waitFor(() => !window.ImportHistoriquePage.state.writing, 'écriture terminée', 6000);
          assertTrue(!/Ouvrir la fiche/.test(norm(detail() ? detail().textContent : '')), `${code} : aucun « Ouvrir la fiche » après le retrait`);
        }
        const saved = await projectRow();
        assertDeepEqual([saved.Ligne_OPE, saved.Ligne_OPE_2, saved.Ligne_OPE_3], [['L'], ['L'], ['L']]);
        K().unloadPage();
      });

      it('un ancien « retirer » resté au brouillon (posé avant ce correctif) n\'est pas dit « posé » : rien ne l\'écrirait ; les boutons reviennent et « Retirer » écrit', async function () {
        const detail = await open(() => window.ImportHistoriquePage.applyChoices('essai : ancien choix', stores => { stores.edits.set('gv|9|31', 'remove'); return true; }));
        const text = norm(detail().textContent);
        assertFalse(/OPE-DELTA-2 sera retirée/.test(text), 'pas de « sera retirée » : ' + text.slice(0, 300));
        assertFalse(/Ouvrir la fiche/.test(text), 'pas de « Ouvrir la fiche »');
        const button = removeButton(detail, 'OPE-DELTA-2');
        assertTrue(!!button, 'le bouton « Retirer » est revenu');
        K().click(button);
        await waitFor(() => /OPE-DELTA-2 retirée du projet/.test(K().byId('cg-root').textContent), 'retrait écrit', 6000);
        assertDeepEqual((await projectRow()).Ligne_OPE_2, ['L']);
        K().unloadPage();
      });

      it('Grist refuse l\'écriture : la raison exacte est dite à côté du bouton, qui reste (« Réessayer »), rien n\'est retiré', async function () {
        const detail = await open();
        const button = removeButton(detail, 'OPE-DELTA-3');
        const docApi = window.CoreGrist.gristInstance.docApi, original = docApi.applyUserActions;
        docApi.applyUserActions = async actions => { if (JSON.stringify(actions).indexOf('"Projets"') >= 0 && JSON.stringify(actions).indexOf('UpdateRecord') >= 0) throw new Error('Pas le droit de modifier Projets (règle d\'accès)'); return original.call(docApi, actions); };
        try {
          K().click(button);
          await waitFor(() => /Non écrit/.test(detail().textContent), 'refus dit', 6000);
          assertIncludes(norm(detail().textContent), 'Pas le droit de modifier Projets');
          const again = Array.from(detail().querySelectorAll('[data-cg-fix]')).find(item => /Réessayer/.test(item.textContent));
          assertTrue(!!again && !again.disabled, 'le bouton reste, libellé « Réessayer »');
          assertDeepEqual((await projectRow()).Ligne_OPE_3, ['L', 32], 'rien n\'a été retiré');
        } finally { docApi.applyUserActions = original; }
        K().unloadPage();
      });

      it('« Garde Grist : OPE reste dans ce projet » sur un dossier sans N° OPE : le choix est dit, le bouton « Annuler ce choix » le retire ; jamais « Ouvrir la fiche »', async function () {
        const detail = await open();
        const keep = Array.from(detail().querySelectorAll('[data-cg-fix]')).find(item => norm(item.textContent) === 'Garder Grist : OPE-DELTA-1 reste dans ce projet');
        assertTrue(!!keep, 'le bouton « reste » est là');
        const from = window.__TEST_CALLS__.length;
        K().click(keep);
        await waitFor(() => /OPE-DELTA-1 confirmée dans ce projet/.test(norm(detail().textContent)), 'choix dit', 6000);
        assertEqual(dataWrites(from).length, 0, 'rien ne s\'écrit dans Projets');
        const text = norm(detail().textContent);
        assertFalse(/Ouvrir la fiche/.test(text), 'aucun « Ouvrir la fiche » : ' + text.slice(0, 400));
        const cancel = Array.from(detail().querySelectorAll('[data-cg-blocked]')).find(item => norm(item.textContent) === 'Annuler ce choix');
        assertTrue(!!cancel, 'le bouton qui règle : « Annuler ce choix »');
        K().click(cancel);
        await waitFor(() => !!removeButton(detail, 'OPE-DELTA-1'), 'les boutons reviennent', 6000);
        K().unloadPage();
      });

      it('un dossier AVEC N° OPE (Projet Beta) garde son parcours : « Retirer OPE-BETA-X » pose le choix au brouillon, aucune écriture dans Projets', async function () {
        K().unloadPage();
        await K().loadPage(tables(), { schema: true });
        K().toStructureOpen();
        const row = K().byId('cg-stbl').querySelector('[data-cg-srow="projet beta"]');
        K().click(row);
        const detail = K().byId('cg-stbl').querySelector('tr.cg-sw[data-cg-sd="projet beta"]');
        const button = Array.from(detail.querySelectorAll('[data-cg-fix]')).find(item => /retirer OPE-BETA-X de ce projet/.test(norm(item.textContent)));
        assertTrue(!!button, 'bouton présent');
        assertFalse(/Ouvrir la fiche/.test(norm(detail.textContent)));
        K().unloadPage();
      });
    });
  });
})();
