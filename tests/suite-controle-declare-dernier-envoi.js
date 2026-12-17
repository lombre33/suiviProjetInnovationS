/**
 * Non-regression suite : le « Déclaré UB Invest » du Contrôle de gestion (vue Montants) est ce que le DERNIER ENVOI d'UB Invest dit — audit C1 du 15/12/2026, avis du fil expert le 17/12 (« c'est R1 et R2
 * appliquées »).
 *
 * Avant : la colonne lisait `Lignes_OPE.Montant_attribue`, la copie que Grist garde depuis le dernier « Écrire » de l'import. Preuve de l'audit : OPE-2024-0001 passe de 60 000 à 99 999 € dans l'envoi sans que
 * personne ait cliqué « Écrire » ; le Contrôle gardait « 60 000 ✓ 60 000 » (coche verte) et son total, alors que la pastille du Dashboard bougeait.
 *
 * Règles (valables pour toute OPE, pas seulement le cas de l'audit) :
 *   1. le déclaré UB Invest d'une OPE = la somme de ses lignes dans le dernier envoi valide (négatifs lus selon le réglage) ; la ligne OPE de Grist n'est que le côté « Grist » (`attG`) ;
 *   2. quand les deux diffèrent, l'anomalie « Ligne OPE pas à jour » (`stale`) porte UN bouton qui écrit : « Prendre UB Invest : X € » (un clic, un message, annulable), jamais « Ouvrir » ;
 *   3. une OPE absente du dernier envoi n'a plus de montant chez UB Invest (R2) : déclaré 0, jamais « à mettre à jour » ni « Prendre UB Invest : 0 € » ;
 *   4. sans AUCUN envoi lu, la ligne OPE reste la seule source (rien à comparer) ;
 *   5. le montant par année vient du même endroit (le déclaré et ses années ne se mélangent jamais) ;
 *   6. si Grist refuse l'écriture, l'erreur exacte est dite à côté du bouton, qui devient « Réessayer ».
 */
(function () {
  'use strict';

  const L = () => window.DashboardLogic;
  const G = () => window.ControlGestionLogic;
  const K = () => window.__cgKit;
  const GRANDS = [{ id: 1, Nom: 'InnovationS' }, { id: 2, Nom: 'IdEx' }];
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }];

  // ---- Le calcul (pur) ----------------------------------------------------------------------------------------------------
  const projet = (id, name, budget) => ({ id, Acronyme: name, Projet: name, Programme: 1, Ligne_OPE: ['L', id], c2026_M10_Fonctionnement: budget });
  const ligne = (id, code, amount, extra) => Object.assign({ id, N_OPE: code, Bailleur: ['L', 1], Montant_attribue: amount }, extra);
  const sent = (code, amount, extra) => Object.assign({ N_OPE: code, Financeur: 'InnovationS', Montant_attribue: amount }, extra);
  // `rows` : les lignes du dernier envoi ; `null` = aucun envoi lu (financeurs absent).
  const compute = (projets, lignes, rows, extra) => {
    const financeurs = rows === null ? null : L().financeurSplit(rows);
    const dataset = L().buildDataset({ projets, programmes: PROGRAMMES, lignes, depenses: [], grandsProgrammes: GRANDS, financeurs });
    return G().compute(Object.assign({ dataset, lignes, grands: GRANDS, depenses: [], financeurs, bailleur: {} }, extra || {}));
  };
  const unitOf = (result, code) => result.units.find(unit => unit.codes.includes(code));

  describe('Contrôle de gestion — le déclaré UB Invest est celui du dernier envoi (audit C1)', function () {
    it('le cas de l\'audit : 60 000 sur la ligne OPE, 99 999 dans l\'envoi → le déclaré est 99 999, la ligne de Grist 60 000, « Ligne OPE pas à jour » ; le total suit l\'envoi', function () {
      const projets = [projet(1, 'ALPHA', 60000)], lignes = [ligne(1, 'OPE-2024-0001', 60000)];
      const before = compute(projets, lignes, [sent('OPE-2024-0001', 60000)]);
      assertEqual(unitOf(before, 'OPE-2024-0001').attO, 60000);
      assertFalse(unitOf(before, 'OPE-2024-0001').cases.includes('ligne'), 'envoi et ligne OPE identiques : rien à mettre à jour');
      const after = compute(projets, lignes, [sent('OPE-2024-0001', 99999)]);
      const unit = unitOf(after, 'OPE-2024-0001');
      assertEqual(unit.attO, 99999, 'le déclaré UB Invest lit le dernier envoi');
      assertEqual(unit.attG, 60000, 'la ligne OPE de Grist reste le côté Grist');
      assertTrue(unit.stale && unit.cases.includes('ligne'), 'l\'écart est dit : ' + unit.cases.join(','));
      assertEqual(after.counts.ligne, 1);
      assertEqual(after.totals.attO, 99999, 'le total du Contrôle suit l\'envoi, comme le Dashboard');
      assertEqual(unit.ecart, 99999 - 60000, 'l\'écart au budget de la fiche est celui d\'UB Invest');
      assertTrue(unit.cases.includes('budget'), 'le budget de la fiche (60 000) n\'est plus celui d\'UB Invest (99 999)');
    });

    it('général : pour toute ligne OPE × tout envoi, le déclaré est celui de l\'envoi (la ligne OPE à défaut d\'envoi), « pas à jour » seulement quand l\'OPE est dans l\'envoi ET que les montants diffèrent', function () {
      const amounts = [0, 60000, 99999, 1234.5];
      let checked = 0;
      amounts.forEach(grist => amounts.forEach(ub => {
        const projets = [projet(1, 'ALPHA', 60000), projet(2, 'AUTRE', 1000)], lignes = [ligne(1, 'OPE-X', grist), ligne(2, 'OPE-Y', 1000)];
        const variants = {
          'dans l\'envoi': { rows: [sent('OPE-X', ub), sent('OPE-Y', 1000)], attO: ub, inEnvoi: true },
          'absente d\'un envoi qui existe': { rows: [sent('OPE-Y', 1000)], attO: 0, inEnvoi: false },
          'aucun envoi lu': { rows: null, attO: grist, inEnvoi: false },
          'envoi vide': { rows: [], attO: grist, inEnvoi: false }
        };
        Object.keys(variants).forEach(name => {
          const variant = variants[name], unit = unitOf(compute(projets, lignes, variant.rows), 'OPE-X'), label = `ligne ${grist} × envoi ${ub} (${name})`;
          assertEqual(unit.attO, variant.attO, `${label} : le déclaré`);
          assertEqual(unit.attG, grist, `${label} : la ligne OPE de Grist reste visible`);
          assertEqual(unit.stale, variant.inEnvoi && Math.abs(grist - ub) > 0.5, `${label} : pas à jour`);
          assertEqual(unit.cases.includes('ligne'), unit.stale, `${label} : l'anomalie suit`);
          checked += 1;
        });
      }));
      assertEqual(checked, 64, 'les 4 × 4 montants × 4 situations d\'envoi ont été vérifiés');
    });

    it('une OPE absente du dernier envoi n\'a plus de montant chez UB Invest (R2) : déclaré 0, jamais « à mettre à jour », jamais un bouton « Prendre UB Invest : 0 € » ; son installé dit « pas dans le dernier envoi »', function () {
      const projets = [projet(1, 'GONE', 80000), projet(2, 'HERE', 1000)];
      const lignes = [ligne(1, 'OPE-GONE', 80000, { Consomme_AE: 5000 }), ligne(2, 'OPE-HERE', 1000)];
      const result = compute(projets, lignes, [sent('OPE-HERE', 1000)], { installes: L().installeSplit([{ N_OPE: 'OPE-HERE', Installe: 1000 }]) });
      const gone = unitOf(result, 'OPE-GONE');
      assertEqual(gone.attO, 0, 'plus comptée côté UB Invest');
      assertTrue(gone.absent && !gone.inEnvoi && !gone.stale, 'absente, pas « à mettre à jour »');
      assertFalse(gone.cases.includes('ligne'), 'aucune alerte « Ligne OPE pas à jour » : ' + gone.cases.join(','));
      assertEqual(gone.instWhy, 'absent', 'la cause est dite');
      assertEqual(result.totals.instUnread, 1, 'comptée parmi les « pas reçu » du total, avec sa cause');
      assertEqual(result.totals.instUnreadWhy.absent, 1);
      assertEqual(result.totals.attO, 1000, 'le total d\'UB Invest ne compte que ce que le dernier envoi dit');
    });

    it('le montant par année vient du même endroit que le déclaré : l\'envoi (2027 y compris), jamais un mélange ligne OPE + envoi', function () {
      const projets = [projet(1, 'ALPHA', 60000)];
      const lignes = [ligne(1, 'OPE-A', 60000, { Attribue_2026: 60000, Attribue_2027: 0 })];
      const result = compute(projets, lignes, [sent('OPE-A', 85111, { Attribue_2026: 60000, Attribue_2027: 25111 })]);
      const unit = unitOf(result, 'OPE-A');
      assertEqual(unit.yearsO[2026], 60000); assertEqual(unit.yearsO[2027], 25111, 'l\'année 2027 de l\'envoi');
      assertTrue(unit.hasYears, 'des années à lire');
      assertFalse(unit.aside.includes('annees'), 'les années de l\'envoi font le total de l\'envoi : aucun écart « années ≠ total » inventé');
      assertEqual(result.totals.years[2027].o, 25111, 'le total de l\'année suit');
    });

    it('plusieurs lignes d\'une même OPE dans l\'envoi (deux financeurs, deux lignes budgétaires) : leur somme, comme l\'import l\'écrit sur la ligne OPE ; le filtre Financeur ne change jamais le déclaré', function () {
      const projets = [projet(1, 'ALPHA', 120000)], lignes = [ligne(1, 'OPE-C', 120000)];
      const rows = [sent('OPE-C', 20000), sent('OPE-C', 100000, { Financeur: 'MESRI' })];
      const inn = unitOf(compute(projets, lignes, rows), 'OPE-C'), both = unitOf(compute(projets, lignes, rows, { bailleur: { innovations: true, idex: true } }), 'OPE-C');
      assertEqual(inn.attO, 120000, 'sous InnovationS : toute l\'OPE');
      assertEqual(both.attO, 120000);
      assertFalse(inn.stale, 'la ligne OPE a bien la somme');
    });

    it('les financements sans N° OPE gardent leur place : le total d\'UB Invest est la somme des OPE de l\'envoi + celles-ci (R3), la ligne OPE de Grist n\'y entre jamais', function () {
      const projets = [projet(1, 'ALPHA', 60000)], lignes = [ligne(1, 'OPE-A', 60000)];
      const noOpe = [{ id: 9, Projet: 'SANSOPE', Financeur: 'InnovationS', Montant_attribue: 7000 }];
      const result = compute(projets, lignes, [sent('OPE-A', 99999)], { noOpe });
      assertEqual(result.totals.attLines, 99999); assertEqual(result.totals.attBare, 7000); assertEqual(result.totals.attO, 106999);
    });
  });

  // ---- La page : le bouton qui écrit, de bout en bout -----------------------------------------------------------------------
  describe('Contrôle de gestion — « Ligne OPE pas à jour » : un clic écrit le montant d\'UB Invest (audit C1)', function () {
    const root = () => K().byId('cg-root');
    const noticeText = () => { const notice = root().querySelector('#cg-notice:not([hidden])'); return notice ? K().norm(notice.textContent) : ''; };
    const dataWrites = from => window.__TEST_CALLS__.slice(from).filter(call => /"(UpdateRecord|AddRecord|BulkUpdateRecord|RemoveRecord)"/.test(JSON.stringify(call)) && !/Brouillon|Import_Journal|Preferences_Widget/.test(JSON.stringify(call)));
    const refreshOn = () => window.addEventListener('project-created', window.SuiviApp.refreshAfterProjectSaved);
    const refreshOff = () => window.removeEventListener('project-created', window.SuiviApp.refreshAfterProjectSaved);
    const row = async (table, id) => { const data = await window.grist.docApi.fetchTable(table), at = data.id.indexOf(id); return Object.keys(data).reduce((acc, col) => Object.assign(acc, { [col]: data[col][at] }), {}); };
    const tables = options => {
      const k = K(), o = Object.assign({ sent: 99999, ligne: 60000 }, options || {});
      const projets = [k.proj(1, 'ALPHA', { Ligne_OPE: ['L', 1], c2026_M10_Fonctionnement: 60000 }), k.proj(2, 'BETA', { Ligne_OPE: ['L', 2], c2026_M10_Fonctionnement: 1000 })];
      const lignes = [k.lg(1, 'OPE-2024-0001', { Montant_attribue: o.ligne }), k.lg(2, 'OPE-2024-0002', { Montant_attribue: 1000 })];
      const rows = [k.exp(2, 'BETA', 'OPE-2024-0002', 'InnovationS', { Montant_attribue: 1000 })];
      if (!o.gone) rows.unshift(k.exp(1, 'ALPHA', 'OPE-2024-0001', 'InnovationS', { Montant_attribue: o.sent }));
      return { Projets: projets, Programmes: PROGRAMMES, Lignes_OPE: lignes, Import_Financements: rows, Import_Journal: [] };
    };
    const open = async options => { const k = K(); k.unloadPage(); await k.loadPage(tables(options), { schema: true }); await waitFor(() => !!window.ControlGestionPage.state.model && !!k.byId('cg-tbl') && !!k.byId('cg-tbl').querySelector('tr.cg-prog'), 'la page Contrôle est affichée', 6000); const all = root().querySelector('[data-cg-pgall]'); if (all && /déplier/.test(all.textContent)) k.click(all); }; // les programmes sont repliés à l'ouverture
    const unit = () => window.ControlGestionPage.state.model.units.find(item => item.codes.includes('OPE-2024-0001'));
    const detailOf = item => {
      const main = Array.from(K().byId('cg-tbl').querySelectorAll('tr.cg-main')).find(tr => tr.getAttribute('data-cg-row') === item.id);
      if (main && main.getAttribute('aria-expanded') !== 'true') K().click(main);
      return K().byId('cg-tbl').querySelector(`tr.cg-det[data-cg-detail="${item.id}"]`);
    };
    const takeButton = () => detailOf(unit()).querySelector('button[data-cg-take-ligne]');

    it('la page lit le dernier envoi (99 999), pas la ligne OPE (60 000) : la cellule « Déclaré », le panneau « Anomalies » et le détail disent l\'écart avec les deux côtés nommés', async function () {
      await open();
      const item = unit();
      assertEqual(item.attO, 99999); assertEqual(item.attG, 60000);
      const main = Array.from(K().byId('cg-tbl').querySelectorAll('tr.cg-main')).find(tr => tr.getAttribute('data-cg-row') === item.id);
      assertIncludes(K().norm(main.textContent), '99 999', 'le déclaré affiché est celui de l\'envoi');
      assertFalse(/60 000 ✓/.test(K().norm(main.textContent)), 'plus de coche verte sur un montant d\'UB Invest qui a bougé');
      const detail = K().norm(detailOf(item).textContent);
      assertIncludes(detail, 'Ligne OPE pas à jour');
      assertIncludes(detail, 'Ligne OPE de Grist 60 000'); assertIncludes(detail, 'UB Invest 99 999');
      assertIncludes(detail, 'soit 39 999 € de plus dans UB Invest', 'l\'écart se dit en mots, de quel côté');
      const button = takeButton();
      assertTrue(!!button, 'un bouton qui agit');
      assertEqual(K().norm(button.textContent), 'Prendre UB Invest : 99 999 €');
      assertDeepEqual(window.CoreLabels.lint(button.textContent, 'button'), [], 'le libellé respecte le dictionnaire (deux côtés, d\'où vient la valeur)');
      assertFalse(/Ouvrir/.test(K().norm(detailOf(item).querySelector('.cg-gap:nth-of-type(2), .cg-gap') ? Array.from(detailOf(item).querySelectorAll('.cg-gap')).filter(gap => /Ligne OPE pas à jour/.test(gap.textContent)).map(gap => gap.textContent).join(' ') : '')), 'ce correctif écrit : aucun « Ouvrir »');
      K().unloadPage();
    });

    it('UN clic écrit la ligne OPE (par son id), un message ✓ le dit, la ligne n\'est plus « pas à jour », le lot est au journal et son annulation remet 60 000', async function () {
      await open();
      const from = window.__TEST_CALLS__.length;
      refreshOn();
      K().click(takeButton());
      await waitFor(() => dataWrites(from).some(call => call.table === 'Lignes_OPE'), 'la ligne OPE s\'écrit', 8000);
      await waitFor(() => /✓/.test(noticeText()), 'un message visible dit ce qui est écrit', 6000);
      refreshOff();
      const writes = dataWrites(from).filter(call => call.table === 'Lignes_OPE');
      assertEqual(writes.length, 1, 'une seule ligne écrite (OPE-2024-0002 est à jour) : ' + JSON.stringify(writes).slice(0, 300));
      assertEqual(Number(writes[0].id), 1, 'par l\'id de la ligne Grist');
      const after = await row('Lignes_OPE', 1);
      assertEqual(after.Montant_attribue, 99999, 'la ligne OPE a le montant d\'UB Invest');
      assertEqual((await row('Lignes_OPE', 2)).Montant_attribue, 1000, 'l\'autre OPE n\'est pas touchée');
      assertIncludes(noticeText(), 'OPE-2024-0001', noticeText()); assertIncludes(noticeText(), '99 999', noticeText()); assertIncludes(noticeText(), 'annulable', noticeText());
      await waitFor(() => unit() && !unit().cases.includes('ligne'), 'Montants relit la ligne : plus « pas à jour »', 6000);
      assertEqual(unit().attG, 99999);
      // Annulable : le lot est au journal et le plan d'annulation remet la valeur d'avant.
      const LH = window.ImportHistoriqueLogic, journal = await window.grist.docApi.fetchTable('Import_Journal');
      const rows = journal.id.map((id, index) => Object.keys(journal).reduce((acc, col) => Object.assign(acc, { [col]: journal[col][index] }), {}));
      const lot = rows.map(item => item.Lot).filter(name => /^LOT-/.test(name)).pop();
      assertTrue(!!lot, 'un lot est au journal : ' + rows.map(item => item.Lot).join(','));
      const lignesNow = await window.grist.docApi.fetchTable('Lignes_OPE'), asRows = lignesNow.id.map((id, index) => Object.keys(lignesNow).reduce((acc, col) => Object.assign(acc, { [col]: lignesNow[col][index] }), {}));
      const restore = LH.planUndo(rows, lot, { Lignes_OPE: asRows }).actions.find(action => action[1] === 'Lignes_OPE' && action[2] === 1);
      assertTrue(!!restore, 'annuler le lot remet la ligne OPE');
      assertEqual(restore[3].Montant_attribue, 60000, 'la valeur d\'avant');
      K().unloadPage();
    });

    it('Grist refuse l\'écriture : « ✕ Non écrit » avec la raison exacte à côté du bouton et dans la page, rien n\'est écrit, le bouton devient « Réessayer » (puis un nouvel essai écrit)', async function () {
      await open();
      const api = window.CoreGrist.gristInstance.docApi, original = api.applyUserActions, reason = 'colonne Montant_attribue en lecture seule';
      api.applyUserActions = function (actions, ...rest) {
        if ((actions || []).some(action => /UpdateRecord/.test(action[0]) && action[1] === 'Lignes_OPE')) return Promise.reject(new Error(reason));
        return original.call(api, actions, ...rest);
      };
      const from = window.__TEST_CALLS__.length, button = takeButton();
      try {
        K().click(button);
        await waitFor(() => /✕/.test(noticeText()), 'l\'échec est écrit dans la page', 8000);
      } finally { api.applyUserActions = original; }
      assertEqual(dataWrites(from).filter(call => call.table === 'Lignes_OPE').length, 0, 'rien n\'est écrit');
      assertIncludes(noticeText(), reason, 'la raison exacte : ' + noticeText());
      const again = takeButton();
      assertIncludes(K().norm(again.textContent), 'Réessayer');
      assertFalse(again.disabled, 'le bouton est de nouveau actif');
      assertIncludes(K().norm(again.parentNode.textContent), reason, 'la raison est dite à côté du bouton');
      assertEqual((await row('Lignes_OPE', 1)).Montant_attribue, 60000, 'la ligne est intacte');
      refreshOn();
      K().click(again);
      await waitFor(() => /✓/.test(noticeText()), 'le nouvel essai écrit', 8000);
      refreshOff();
      assertEqual((await row('Lignes_OPE', 1)).Montant_attribue, 99999);
      K().unloadPage();
    });

    it('une OPE absente du dernier envoi : déclaré 0, aucune anomalie « Ligne OPE pas à jour », donc aucun bouton « Prendre UB Invest : 0 € » (R2 : rien à prendre)', async function () {
      await open({ gone: true });
      const item = unit();
      assertEqual(item.attO, 0); assertEqual(item.attG, 60000);
      assertFalse(item.cases.includes('ligne'));
      assertEqual(detailOf(item).querySelectorAll('button[data-cg-take-ligne]').length, 0, 'aucun bouton qui écrirait 0 €');
      K().unloadPage();
    });

    it('sans écart : aucune anomalie, aucun bouton (un envoi identique à la ligne OPE n\'écrit rien)', async function () {
      await open({ sent: 60000 });
      const item = unit();
      assertFalse(item.cases.includes('ligne')); assertEqual(item.attO, 60000);
      assertEqual(K().byId('cg-tbl').querySelectorAll('button[data-cg-take-ligne]').length, 0);
      K().unloadPage();
    });
  });
})();
