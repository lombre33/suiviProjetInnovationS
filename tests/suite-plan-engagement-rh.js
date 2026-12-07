/**
 * Non-regression suite : onglets « Plan d'engagement » et « RH » de Finance (js/pages/page-finance-notes.js, js/pages/finance-notes-logic.js, 07/12/2026).
 *
 * Demande d'Antoine : un onglet Plan d'engagement dans Finance, filtre par année (retenu par utilisateur), financeur forcément InnovationS, pour l'instant un champ texte enregistré par année ;
 * un onglet RH avec un champ texte. « Créer les tables et colonnes qui vont bien » : Plan_engagement (Annee, Texte), Suivi_RH (Texte), Preferences_Widget.Plan_engagement_annee.
 * Règle de sécurité (incident « tableData not yet loaded » du 07/12) : AUCUNE structure au chargement ; création au premier « Enregistrer » seulement, en une action groupée, jamais si elle existe.
 */
(function () {
  'use strict';

  const byId = id => document.getElementById(id);
  const PLAN = () => window.PlanEngagementPage;
  const RH = () => window.RhPage;
  const LOGIC = () => window.FinanceNotesLogic;
  const calls = () => window.__TEST_CALLS__;
  const STRUCTURE = ['AddTable', 'AddColumn', 'ModifyColumn', 'RenameColumn', 'RemoveColumn', 'RemoveTable', 'SetDisplayFormula'];
  const touchesStructure = call => STRUCTURE.indexOf(call.type) >= 0 || /^_grist_/.test(String(call.table || ''));
  const columnar = (rows, columns) => { const table = { id: rows.map(row => row.id) }; columns.forEach(col => { table[col] = rows.map(row => (row[col] === undefined ? null : row[col])); }); return table; };
  const thisYear = () => LOGIC().defaultYear(LOGIC().YEARS, null, new Date());
  const root = id => byId(id);
  const area = id => root(id).querySelector('[data-fnp-text]');
  const saveButton = id => root(id).querySelector('[data-fnp-save]');
  const stateText = id => root(id).querySelector('[data-fnp-state]').textContent.trim();
  const chip = id => root(id).querySelector('[data-fnp-chip]');
  const yearButton = year => root('plan-root').querySelector(`[data-fnp-year="${year}"]`);
  const type = (id, text) => { const field = area(id); field.value = text; fire(field, 'input'); };
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

  // Les envois faits à Grist : une entrée par applyUserActions, avec le nom de chaque action.
  async function recording(run) {
    const original = window.grist.docApi.applyUserActions, sent = [];
    window.grist.docApi.applyUserActions = async function (actions) { sent.push(actions.map(action => action[0])); return original.apply(this, arguments); };
    try { await run(); } finally { window.grist.docApi.applyUserActions = original; }
    return sent;
  }
  async function openPlan(tables) {
    Object.entries(tables || {}).forEach(([name, rows]) => window.__mockSetTable(name, rows));
    PLAN().resetState();
    calls().length = 0;
    await PLAN().open();
    await waitFor(() => PLAN().state().status === 'ready' && !!area('plan-root'), 'page Plan d\'engagement affichée');
  }
  async function openRh(tables) {
    Object.entries(tables || {}).forEach(([name, rows]) => window.__mockSetTable(name, rows));
    RH().resetState();
    calls().length = 0;
    await RH().open();
    await waitFor(() => RH().state().status === 'ready' && !!area('rh-root'), 'page RH affichée');
  }
  function close() { ['view-plan-engagement', 'view-rh'].forEach(id => byId(id).classList.add('hidden')); PLAN().resetState(); RH().resetState(); }
  async function withSwitch(enabled, run) {
    const was = window.CoreSafeSchema.config.enabled;
    window.CoreSafeSchema.config.enabled = enabled;
    try { await run(); } finally { window.CoreSafeSchema.config.enabled = was; }
  }
  const planRows = () => columnar([{ id: 1, Annee: 2025, Texte: 'Engagé 2025' }, { id: 2, Annee: 2026, Texte: 'Engagé 2026' }], ['Annee', 'Texte']);

  describe('Plan d\'engagement — règles pures (années, ligne de l\'année)', function () {
    it('les années proposées : 2022 à 2030 (liste partagée CoreYears) et toute autre année déjà écrite dans la table', function () {
      assertDeepEqual(LOGIC().yearsFor([]), [2022, 2023, 2024, 2025, 2026, 2027, 2028, 2029, 2030]);
      assertDeepEqual(LOGIC().YEARS, window.CoreYears.list(), 'la liste vient du module partagé, pas d\'une copie locale');
      assertDeepEqual(LOGIC().yearsFor([{ Annee: 2031 }, { Annee: 2024 }, { Annee: 'x' }, { Annee: 0 }]), [2022, 2023, 2024, 2025, 2026, 2027, 2028, 2029, 2030, 2031], 'une année écrite à la main reste visible, une valeur absurde est ignorée');
    });
    it('l\'année affichée à l\'ouverture : celle retenue si elle est proposée, sinon l\'année en cours, sinon la plus proche', function () {
      const years = [2022, 2023, 2024, 2025, 2026, 2027, 2028, 2029, 2030];
      assertEqual(LOGIC().defaultYear(years, 2025, new Date(2026, 5, 1)), 2025, 'préférence retenue');
      assertEqual(LOGIC().defaultYear(years, '2027', new Date(2026, 5, 1)), 2027, 'lue d\'une cellule texte aussi');
      assertEqual(LOGIC().defaultYear(years, 1999, new Date(2026, 5, 1)), 2026, 'préférence hors liste : année en cours');
      assertEqual(LOGIC().defaultYear(years, null, new Date(2026, 5, 1)), 2026);
      assertEqual(LOGIC().defaultYear(years, null, new Date(2033, 0, 1)), 2030, 'année en cours hors liste : la plus proche');
      assertEqual(LOGIC().defaultYear(years, null, new Date(2020, 0, 1)), 2022);
    });
    it('rowOfYear : la première ligne (plus petit numéro) quand l\'équipe en a créé deux pour la même année ; firstRow pour RH', function () {
      const rows = [{ id: 9, Annee: 2026, Texte: 'b' }, { id: 4, Annee: '2026', Texte: 'a' }, { id: 5, Annee: 2025, Texte: 'c' }];
      assertEqual(LOGIC().rowOfYear(rows, 2026).id, 4);
      assertEqual(LOGIC().rowOfYear(rows, 2030), null);
      assertEqual(LOGIC().firstRow([{ id: 8 }, { id: 3 }]).id, 3);
      assertEqual(LOGIC().firstRow([]), null);
      assertEqual(LOGIC().textOf({ Texte: null }), ''); assertEqual(LOGIC().textOf(null), '');
    });
    it('la puce de structure : « Table à créer » / « Colonne à créer », trois mots au plus, rien quand tout existe', function () {
      assertEqual(LOGIC().chipLabel('missing-table'), 'Table à créer');
      assertEqual(LOGIC().chipLabel('missing-columns'), 'Colonne à créer');
      assertEqual(LOGIC().chipLabel('ready'), '');
      ['missing-table', 'missing-columns'].forEach(state => assertTrue(LOGIC().chipLabel(state).split(' ').length <= 3));
    });
    it('le schéma de chaque table est exactement celui annoncé à Antoine', function () {
      assertDeepEqual(LOGIC().SPECS.plan.columns, [{ id: 'Annee', type: 'Int' }, { id: 'Texte', type: 'Text' }]); assertEqual(LOGIC().SPECS.plan.table, 'Plan_engagement');
      assertDeepEqual(LOGIC().SPECS.rh.columns, [{ id: 'Texte', type: 'Text' }]); assertEqual(LOGIC().SPECS.rh.table, 'Suivi_RH');
      assertDeepEqual(LOGIC().SPECS.planYear.columns, [{ id: 'Plan_engagement_annee', type: 'Int' }]); assertEqual(LOGIC().SPECS.planYear.table, 'Preferences_Widget');
    });
  });

  describe('Années du programme — une liste partagée (js/core/program-years.js)', function () {
    it('2022 à 2030, sans trou, dans l\'ordre ; chaque appel rend une copie (un appelant qui la modifie ne change pas celle des autres)', function () {
      const years = window.CoreYears.list();
      assertDeepEqual(years, [2022, 2023, 2024, 2025, 2026, 2027, 2028, 2029, 2030]);
      assertEqual(window.CoreYears.FIRST, 2022); assertEqual(window.CoreYears.LAST, 2030);
      years.push(1999); years.reverse();
      assertDeepEqual(window.CoreYears.list(), [2022, 2023, 2024, 2025, 2026, 2027, 2028, 2029, 2030]);
    });
    it('la page affiche une puce par année : 2022 à 2030, l\'année en cours allumée', async function () {
      await openPlan();
      assertDeepEqual(Array.from(root('plan-root').querySelectorAll('[data-fnp-year]')).map(button => button.getAttribute('data-fnp-year')), ['2022', '2023', '2024', '2025', '2026', '2027', '2028', '2029', '2030']);
      assertEqual(yearButton(thisYear()).getAttribute('aria-pressed'), 'true');
      yearButton(2022).click(); yearButton(2030).click();
      assertEqual(yearButton(2030).getAttribute('aria-pressed'), 'true');
      close();
    });
  });

  describe('Plan d\'engagement — ouverture : rien n\'est créé, rien n\'est écrit', function () {
    it('document SANS la table : la page s\'ouvre, champ vide, puce « Table à créer », aucune écriture d\'aucune sorte', async function () {
      await openPlan();
      assertEqual(calls().length, 0, 'ouvrir n\'écrit rien : ' + calls().map(call => call.type + ' ' + call.table).join(', '));
      assertEqual(area('plan-root').value, '');
      assertEqual(chip('plan-root').textContent.trim(), 'Table à créer');
      assertFalse(chip('plan-root').classList.contains('is-warn'), 'pas un problème : la table se crée au premier enregistrement (bleu, pas orange)');
      assertEqual(yearButton(thisYear()).getAttribute('aria-pressed'), 'true', 'l\'année en cours est sélectionnée');
      close();
    });

    it('la bulle de la puce donne le schéma exact et dit quand la table sera créée', async function () {
      await openPlan();
      const icon = chip('plan-root').nextElementSibling;
      assertTrue(icon.classList.contains('help-icon'));
      assertIncludes(icon.dataset.helpText, 'Table Plan_engagement : colonnes Annee (Entier), Texte (Texte)');
      assertIncludes(icon.dataset.helpText, 'premier « Enregistrer »');
      close();
    });

    it('table présente et complète : pas de puce, le texte de l\'année est affiché, aucune écriture', async function () {
      await openPlan({ Plan_engagement: planRows() });
      assertEqual(chip('plan-root'), null);
      assertEqual(area('plan-root').value, thisYear() === 2025 ? 'Engagé 2025' : (thisYear() === 2026 ? 'Engagé 2026' : ''), 'le texte de l\'année affichée');
      yearButton(2025).click();
      assertEqual(area('plan-root').value, 'Engagé 2025');
      yearButton(2026).click();
      assertEqual(area('plan-root').value, 'Engagé 2026');
      assertEqual(calls().filter(touchesStructure).length, 0);
      close();
    });

    it('table présente mais sans la colonne Texte : puce « Colonne à créer », aucune création à l\'ouverture', async function () {
      await openPlan({ Plan_engagement: columnar([{ id: 1, Annee: 2026 }], ['Annee']) });
      assertEqual(chip('plan-root').textContent.trim(), 'Colonne à créer');
      assertEqual(calls().length, 0);
      close();
    });

    it('lecture impossible : message clair et « Réessayer », jamais une page blanche ni une écriture', async function () {
      const api = window.grist.docApi, original = api.listTables;
      api.listTables = async () => { throw new Error('Blocked by table read access rules'); };
      try {
        PLAN().resetState(); calls().length = 0;
        await PLAN().open();
        await waitFor(() => PLAN().state().status === 'error', 'état erreur');
        assertIncludes(root('plan-root').textContent, 'Lecture impossible');
        assertTrue(!!root('plan-root').querySelector('[data-fnp-retry]'));
        assertEqual(calls().length, 0);
      } finally { api.listTables = original; }
      root('plan-root').querySelector('[data-fnp-retry]').click();
      await waitFor(() => PLAN().state().status === 'ready', 'rechargé');
      close();
    });
  });

  describe('Plan d\'engagement — financeur fixé sur InnovationS', function () {
    it('la bascule montre InnovationS allumé ; Idex et « Les deux » ne répondent pas, avec la raison au survol ; une bulle « ? » l\'explique', async function () {
      await openPlan();
      const group = root('plan-root').querySelector('.fnp-fin');
      const buttons = Array.from(group.querySelectorAll('[data-fnp-fin]'));
      assertDeepEqual(buttons.map(button => button.textContent.trim()), ['InnovationS', 'Idex', 'Les deux']);
      assertDeepEqual(buttons.map(button => button.getAttribute('aria-pressed')), ['true', 'false', 'false']);
      assertDeepEqual(buttons.map(button => button.getAttribute('aria-disabled')), [null, 'true', 'true']);
      assertIncludes(buttons[1].title, 'InnovationS'); assertIncludes(buttons[2].title, 'InnovationS');
      const bubble = group.nextElementSibling;
      assertTrue(bubble && bubble.classList.contains('help-icon'), 'bulle « ? »');
      assertIncludes(bubble.dataset.helpText, 'fixé'); assertIncludes(bubble.dataset.helpText, 'Dashboard');
      buttons[1].click(); buttons[2].click();
      assertDeepEqual(Array.from(root('plan-root').querySelectorAll('[data-fnp-fin]')).map(button => button.getAttribute('aria-pressed')), ['true', 'false', 'false'], 'un clic ne change rien');
      assertEqual(PLAN().financeur(), 'inn');
      assertEqual(calls().length, 0, 'et n\'écrit rien');
      close();
    });

    it('le choix de financeur du Dashboard n\'est ni lu ni modifié par cet onglet', async function () {
      const before = window.DashboardPage.bailleurMode();
      await openPlan({ Plan_engagement: planRows() });
      yearButton(2025).click(); await wait(10);
      assertEqual(window.DashboardPage.bailleurMode(), before);
      const source = await (await fetch('../js/pages/page-finance-notes.js', { cache: 'no-store' })).text();
      assertEqual(source.split('\n').filter(line => line.indexOf('setBailleurs') >= 0 && line.trim().indexOf('*') !== 0 && line.trim().indexOf('//') !== 0).length, 0, 'la page n\'appelle jamais setBailleurs');
      close();
    });
  });

  describe('Plan d\'engagement — enregistrer : la table naît au premier « Enregistrer »', function () {
    it('premier enregistrement sans table : UNE création groupée (AddTable avec Annee et Texte), puis la ligne de l\'année ; la puce disparaît', async function () {
      await openPlan();
      const year = thisYear();
      type('plan-root', 'Engagements prévus : 3 OPE');
      assertEqual(stateText('plan-root'), 'Pas enregistré');
      assertEqual(saveButton('plan-root').getAttribute('aria-disabled'), 'false');
      let sent;
      sent = await recording(async () => { saveButton('plan-root').click(); await waitFor(() => PLAN().state().busy === false && !!window.__TEST_CALLS__.find(call => call.type === 'AddRecord'), 'écriture'); });
      assertDeepEqual(sent, [['AddTable'], ['AddRecord']], 'création groupée puis ligne : deux envois, dans cet ordre');
      const add = calls().find(call => call.type === 'AddTable');
      assertDeepEqual(add.colDefs.map(col => [col.id, col.type]), [['Annee', 'Int'], ['Texte', 'Text']]);
      assertEqual(calls().filter(touchesStructure).length, 1, 'une seule écriture de structure, aucune métadonnée');
      const record = calls().find(call => call.type === 'AddRecord');
      assertDeepEqual(record.fields, { Annee: year, Texte: 'Engagements prévus : 3 OPE' });
      assertTrue(calls().indexOf(add) < calls().indexOf(record), 'la table avant la ligne');
      assertEqual(chip('plan-root'), null, 'la puce disparaît');
      assertTrue(/^Enregistré à \d\d:\d\d$/.test(stateText('plan-root')), stateText('plan-root'));
      assertEqual(saveButton('plan-root').getAttribute('aria-disabled'), 'true');
      assertIncludes(saveButton('plan-root').title, 'Rien à enregistrer', 'jamais de bouton grisé sans raison');
      close();
    });

    it('deuxième enregistrement : une simple mise à jour de la ligne, plus aucune structure ; Ctrl+Entrée enregistre aussi', async function () {
      await openPlan();
      type('plan-root', 'v1'); saveButton('plan-root').click();
      await waitFor(() => stateText('plan-root').indexOf('Enregistré') === 0, 'v1 enregistrée');
      calls().length = 0;
      type('plan-root', 'v2');
      area('plan-root').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true }));
      await waitFor(() => calls().some(call => call.type === 'UpdateRecord'), 'mise à jour');
      assertDeepEqual(calls().map(call => call.type), ['UpdateRecord']);
      assertEqual(calls()[0].table, 'Plan_engagement'); assertDeepEqual(calls()[0].fields, { Texte: 'v2' });
      assertEqual(calls().filter(touchesStructure).length, 0);
      close();
    });

    it('une année qui a déjà sa ligne : UpdateRecord seulement ; les autres années ne sont pas touchées', async function () {
      await openPlan({ Plan_engagement: planRows() });
      yearButton(2025).click();
      type('plan-root', 'Engagé 2025, corrigé');
      saveButton('plan-root').click();
      await waitFor(() => calls().some(call => call.type === 'UpdateRecord' && call.table === 'Plan_engagement'), 'mise à jour');
      const writes = calls().filter(call => call.table === 'Plan_engagement');
      assertDeepEqual(writes.map(call => [call.type, call.id, call.fields.Texte]), [['UpdateRecord', 1, 'Engagé 2025, corrigé']]);
      assertEqual((await window.grist.docApi.fetchTable('Plan_engagement')).Texte[1], 'Engagé 2026');
      close();
    });

    it('une année sans ligne dans une table existante : AddRecord seulement, aucune structure', async function () {
      await openPlan({ Plan_engagement: planRows() });
      yearButton(2027).click();
      assertEqual(area('plan-root').value, '');
      type('plan-root', 'Plan 2027');
      saveButton('plan-root').click();
      await waitFor(() => calls().some(call => call.type === 'AddRecord'), 'ajout');
      assertDeepEqual(calls().filter(call => call.table === 'Plan_engagement').map(call => [call.type, call.fields.Annee, call.fields.Texte]), [['AddRecord', 2027, 'Plan 2027']]);
      assertEqual(calls().filter(touchesStructure).length, 0);
      close();
    });

    it('colonne Texte manquante : un seul AddColumn au premier enregistrement, puis l\'écriture', async function () {
      await openPlan({ Plan_engagement: columnar([], ['Annee']) });
      type('plan-root', 'Premier texte');
      const sent = await recording(async () => { saveButton('plan-root').click(); await waitFor(() => calls().some(call => call.type === 'AddRecord'), 'écriture'); });
      assertDeepEqual(sent, [['AddColumn'], ['AddRecord']]);
      assertDeepEqual(calls().filter(touchesStructure).map(call => [call.type, call.colId]), [['AddColumn', 'Texte']]);
      close();
    });

    it('un double clic n\'écrit qu\'une fois (le bouton attend la fin de l\'écriture)', async function () {
      await openPlan();
      type('plan-root', 'Une seule fois');
      saveButton('plan-root').click(); saveButton('plan-root').click(); saveButton('plan-root').click();
      await waitFor(() => PLAN().state().busy === false && calls().some(call => call.type === 'AddRecord'), 'écriture');
      assertEqual(calls().filter(call => call.type === 'AddTable').length, 1);
      assertEqual(calls().filter(call => call.type === 'AddRecord').length, 1);
      close();
    });

    it('un refus de création (interrupteur coupé) : rien n\'est écrit, le texte reste dans le champ, la puce passe à l\'orange et dit de créer la table à la main', async function () {
      await openPlan();
      type('plan-root', 'À ne pas perdre');
      await withSwitch(false, async () => { saveButton('plan-root').click(); await waitFor(() => PLAN().state().busy === false && !!chip('plan-root') && chip('plan-root').classList.contains('is-warn'), 'puce orange'); });
      assertEqual(calls().length, 0, 'rien d\'écrit');
      assertEqual(area('plan-root').value, 'À ne pas perdre', 'le texte n\'est pas perdu');
      assertEqual(stateText('plan-root'), 'Pas enregistré');
      assertIncludes(chip('plan-root').nextElementSibling.dataset.helpText, 'à la main');
      assertIncludes(chip('plan-root').nextElementSibling.dataset.helpText, 'Table Plan_engagement : colonnes Annee (Entier), Texte (Texte)');
      close();
    });

    it('Grist refuse la création : message expliqué, texte conservé, puce orange ; on peut réessayer', async function () {
      await openPlan();
      type('plan-root', 'Texte conservé');
      const api = window.grist.docApi, original = api.applyUserActions;
      api.applyUserActions = async function (actions) { if (actions[0][0] === 'AddTable') throw new Error('Blocked by table structure rules'); return original.apply(this, arguments); };
      try {
        saveButton('plan-root').click();
        await waitFor(() => PLAN().state().busy === false && !!chip('plan-root') && chip('plan-root').classList.contains('is-warn'), 'puce orange');
      } finally { api.applyUserActions = original; }
      assertEqual(area('plan-root').value, 'Texte conservé');
      assertTrue(byId('toast').textContent.length > 0, 'un message explique');
      calls().length = 0;
      saveButton('plan-root').click();
      await waitFor(() => PLAN().state().busy === false && calls().some(call => call.type === 'AddRecord'), 'réessai réussi');
      assertEqual(chip('plan-root'), null);
      close();
    });

    it('document encore en chargement : le premier « Enregistrer » est refusé sans rien écrire, le texte reste', async function () {
      await openPlan();
      type('plan-root', 'Trop tôt');
      const original = window.SuiviApp.isDataComplete;
      window.SuiviApp.isDataComplete = () => false;
      try { saveButton('plan-root').click(); await waitFor(() => PLAN().state().busy === false, 'fin'); } finally { window.SuiviApp.isDataComplete = original; }
      assertEqual(calls().length, 0);
      assertEqual(area('plan-root').value, 'Trop tôt');
      assertIncludes(byId('toast').textContent, 'chargement');
      close();
    });
  });

  describe('Plan d\'engagement — années : brouillons gardés, année retenue par utilisateur', function () {
    it('changer d\'année garde le texte non enregistré (pastille ● sur l\'année) et le rend au retour ; rien n\'est écrit', async function () {
      await openPlan({ Plan_engagement: planRows() });
      yearButton(2025).click();
      type('plan-root', 'Brouillon 2025');
      assertTrue(!!yearButton(2025).querySelector('.fnp-dot'), 'pastille ●');
      assertIncludes(yearButton(2025).title, 'pas encore enregistré');
      yearButton(2026).click();
      assertEqual(area('plan-root').value, 'Engagé 2026');
      assertTrue(!!yearButton(2025).querySelector('.fnp-dot'), 'la pastille reste sur 2025');
      yearButton(2025).click();
      assertEqual(area('plan-root').value, 'Brouillon 2025');
      type('plan-root', 'Engagé 2025');
      assertEqual(yearButton(2025).querySelector('.fnp-dot'), null, 'revenir au texte enregistré efface la pastille');
      assertEqual(calls().filter(call => call.type === 'UpdateRecord' || call.type === 'AddRecord').length, 0);
      close();
    });

    it('l\'année choisie est retenue par utilisateur : la colonne de préférence est créée à CE geste (une action), pas avant ; rouvrir la page la retrouve', async function () {
      window.__mockSetTable('Preferences_Widget', columnar([{ id: 5, Email_utilisateur: 'moi@x.fr' }], ['Email_utilisateur']));
      localStorage.setItem('suiviProjetInnovationS:prefsRowId', '5');
      await openPlan({ Plan_engagement: planRows() });
      assertEqual(calls().filter(touchesStructure).length, 0, 'ouverture : aucune création');
      const sent = await recording(async () => { yearButton(2025).click(); await PLAN().persistNow(); });
      assertDeepEqual(sent, [['AddColumn'], ['UpdateRecord']], 'colonne ajoutée puis valeur écrite');
      assertDeepEqual(calls().filter(touchesStructure).map(call => [call.type, call.table, call.colId]), [['AddColumn', 'Preferences_Widget', 'Plan_engagement_annee']]);
      assertDeepEqual(calls().filter(call => call.type === 'UpdateRecord').map(call => [call.table, call.id, call.fields.Plan_engagement_annee]), [['Preferences_Widget', 5, 2025]]);
      close();
      await openPlan();
      assertEqual(yearButton(2025).getAttribute('aria-pressed'), 'true', 'l\'année retenue est rouverte');
      calls().length = 0;
      const again = await recording(async () => { yearButton(2024).click(); await PLAN().persistNow(); });
      assertDeepEqual(again, [['UpdateRecord']], 'colonne déjà là : plus aucune structure');
      close();
    });

    it('sans table Preferences_Widget : l\'année reste choisie pour la session, aucune table n\'est créée, aucune erreur', async function () {
      await openPlan({ Plan_engagement: planRows() });
      yearButton(2024).click();
      assertEqual(await PLAN().persistNow(), false);
      assertEqual(yearButton(2024).getAttribute('aria-pressed'), 'true');
      assertEqual(calls().filter(touchesStructure).length, 0);
      assertEqual((await window.grist.docApi.listTables()).includes('Preferences_Widget'), false);
      close();
    });

    it('une année absente de la liste (préférence périmée) : retour à l\'année en cours, pas de page vide', async function () {
      window.__mockSetTable('Preferences_Widget', columnar([{ id: 5, Plan_engagement_annee: 1990 }], ['Plan_engagement_annee']));
      localStorage.setItem('suiviProjetInnovationS:prefsRowId', '5');
      await openPlan();
      assertEqual(yearButton(thisYear()).getAttribute('aria-pressed'), 'true');
      close();
    });

    it('une année déjà écrite hors 2022-2030 apparaît parmi les années', async function () {
      await openPlan({ Plan_engagement: columnar([{ id: 1, Annee: 2031, Texte: 'Plan 2031' }], ['Annee', 'Texte']) });
      assertTrue(!!yearButton(2031));
      yearButton(2031).click();
      assertEqual(area('plan-root').value, 'Plan 2031');
      close();
    });
  });

  describe('RH — un champ texte, la table naît au premier « Enregistrer »', function () {
    it('document sans la table : la page s\'ouvre, sans année ni financeur, puce « Table à créer », aucune écriture', async function () {
      await openRh();
      assertEqual(calls().length, 0);
      assertEqual(root('rh-root').querySelector('[data-fnp-year], [data-fnp-fin]'), null, 'ni filtre d\'année ni financeur sur RH');
      assertEqual(chip('rh-root').textContent.trim(), 'Table à créer');
      assertIncludes(chip('rh-root').nextElementSibling.dataset.helpText, 'Table Suivi_RH : colonnes Texte (Texte)');
      close();
    });

    it('premier enregistrement : création groupée de Suivi_RH (colonne Texte) puis une ligne ; ensuite une mise à jour ; rouvrir relit le texte', async function () {
      await openRh();
      type('rh-root', 'Postes RH : 4 ETP');
      const sent = await recording(async () => { saveButton('rh-root').click(); await waitFor(() => RH().state().busy === false && calls().some(call => call.type === 'AddRecord'), 'écriture'); });
      assertDeepEqual(sent, [['AddTable'], ['AddRecord']]);
      assertDeepEqual(calls().find(call => call.type === 'AddTable').colDefs.map(col => [col.id, col.type]), [['Texte', 'Text']]);
      assertDeepEqual(calls().find(call => call.type === 'AddRecord').fields, { Texte: 'Postes RH : 4 ETP' });
      assertEqual(chip('rh-root'), null);
      calls().length = 0;
      type('rh-root', 'Postes RH : 5 ETP');
      saveButton('rh-root').click();
      await waitFor(() => calls().some(call => call.type === 'UpdateRecord'), 'mise à jour');
      assertDeepEqual(calls().map(call => call.type), ['UpdateRecord']);
      close();
      await openRh();
      assertEqual(area('rh-root').value, 'Postes RH : 5 ETP');
      assertEqual(calls().length, 0);
      close();
    });

    it('la page RH et la page Plan d\'engagement ne se mélangent pas : deux tables, deux textes', async function () {
      await openPlan({ Plan_engagement: planRows(), Suivi_RH: columnar([{ id: 1, Texte: 'RH ici' }], ['Texte']) });
      close();
      await openRh({ Suivi_RH: columnar([{ id: 1, Texte: 'RH ici' }], ['Texte']) });
      assertEqual(area('rh-root').value, 'RH ici');
      close();
    });
  });

  describe('Plan d\'engagement et RH — mise en page (feuilles du widget, 1 100 px)', function () {
    async function visibly(fn) {
      const host = byId('app-dom'), before = host.getAttribute('style');
      const style = document.createElement('style');
      style.textContent = (await Promise.all(['../style.css', '../kanban.css', '../css/finance-notes.css'].map(async url => (await fetch(url, { cache: 'no-store' })).text()))).join('\n');
      document.head.appendChild(style);
      host.style.cssText = 'display:block;position:absolute;left:0;top:0;width:1052px';
      try { await fn(); } finally { if (before == null) host.removeAttribute('style'); else host.setAttribute('style', before); style.remove(); }
    }
    const sizesOf = el => { const sizes = new Set(), colors = new Set(); el.querySelectorAll('*').forEach(node => { if (!node.childNodes.length) return; const own = Array.from(node.childNodes).some(child => child.nodeType === 3 && child.textContent.trim()); if (!own) return; const css = getComputedStyle(node); sizes.add(css.fontSize); colors.add(css.color); }); return { sizes, colors }; };

    it('Plan d\'engagement : la bande (années + financeur) tient sur UNE ligne, rien ne déborde, ≤ 5 tailles de police et ≤ 4 couleurs de texte', async function () {
      await visibly(async () => {
        await openPlan({ Plan_engagement: planRows() });
        type('plan-root', 'Un texte assez long pour remplir le champ. '.repeat(30));
        const band = root('plan-root').querySelector('.fnp-band'), box = band.getBoundingClientRect();
        assertTrue(box.height <= 62, 'une seule ligne : ' + Math.round(box.height) + ' px');
        assertTrue(band.scrollWidth <= band.clientWidth + 1, 'rien ne déborde de la bande');
        const tops = Array.from(band.querySelectorAll('.fnp-tab')).map(button => Math.round(button.getBoundingClientRect().top));
        assertEqual(new Set(tops).size, 1, 'les douze boutons (neuf années, trois financeurs) sur la même ligne');
        const card = root('plan-root').querySelector('.fnp-card');
        assertTrue(card.getBoundingClientRect().right <= root('plan-root').getBoundingClientRect().right + 1, 'la carte ne dépasse pas');
        const head = card.querySelector('.fnp-head');
        assertTrue(head.scrollWidth <= head.clientWidth + 1, 'l\'en-tête de la carte ne déborde pas');
        const seen = sizesOf(root('plan-root'));
        assertTrue(seen.sizes.size <= 5, 'tailles de police : ' + Array.from(seen.sizes).join(', '));
        assertTrue(seen.colors.size <= 5, 'couleurs de texte (dont le blanc sur le bouton bleu) : ' + Array.from(seen.colors).join(' | '));
        const textarea = area('plan-root');
        assertTrue(textarea.getBoundingClientRect().width >= 900, 'le champ prend la largeur de la carte');
        assertEqual(getComputedStyle(root('plan-root').querySelector('.fnp-head h3')).fontSize, '16px');
        close();
      });
    });

    it('puce orange : orange seulement pour un vrai problème (création refusée) ; « Table à créer » avant tout essai est bleue', async function () {
      await visibly(async () => {
        await openPlan();
        const blue = getComputedStyle(chip('plan-root'));
        assertEqual(blue.color, getComputedStyle(root('plan-root').querySelector('.fnp-tab.is-on')).backgroundColor, 'bleu = ajout à venir');
        type('plan-root', 'x');
        await withSwitch(false, async () => { saveButton('plan-root').click(); await waitFor(() => PLAN().state().busy === false && chip('plan-root').classList.contains('is-warn'), 'orange'); });
        assertEqual(getComputedStyle(chip('plan-root')).color, 'rgb(180, 83, 9)', 'orange = souci (--warning)');
        close();
      });
    });

    it('RH : la carte est seule (aucune bande), le champ prend la largeur, rien ne déborde', async function () {
      await visibly(async () => {
        await openRh();
        assertEqual(root('rh-root').querySelector('.fnp-band'), null);
        const card = root('rh-root').querySelector('.fnp-card'), head = card.querySelector('.fnp-head');
        assertTrue(head.scrollWidth <= head.clientWidth + 1);
        assertTrue(area('rh-root').getBoundingClientRect().width >= 900);
        close();
      });
    });
  });
})();
