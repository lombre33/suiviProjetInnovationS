/**
 * Non-regression suite : l'écran des doublons de Projets (js/pages/duplicates-ui.js) — point 14 (07/12/2026).
 *
 * Antoine : pas d'outil à part, la fusion vit dans le Contrôle de gestion (vue « Doublons ») et dans l'Import (section repliée) ; la ligne en trop est SUPPRIMÉE de
 * Projets tout de suite (historique pour annuler) ; projets et OPE affichés sont cliquables ; tout se défait en un clic. Données fictives, faux Grist.
 */
(function () {
  'use strict';

  const UI = () => window.DuplicatesUI;
  const byId = id => document.getElementById(id);
  const norm = text => String(text).replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();
  const table = name => window.grist.docApi.fetchTable(name);
  const PROJETS_COLUMNS = [['Acronyme', 'Text'], ['Projet', 'Text'], ['Type_projet', 'Choice'], ['Programme', 'Ref:Programmes'], ['Instance_ratachee', 'Ref:Suivi_Instance'], ['Description', 'Text'],
    ['Projet_Parent_le_cas_echeant_', 'Ref:Projets'], ['Ligne_OPE', 'RefList:Lignes_OPE'], ['c2026_M10_Fonctionnement', 'Numeric']];
  const EMPTY = { Acronyme: '', Projet: '', Type_projet: 'Projet', Programme: 1, Instance_ratachee: 0, Description: '', Projet_Parent_le_cas_echeant_: 0, Ligne_OPE: ['L'], c2026_M10_Fonctionnement: 0 };
  const ROWS = [
    { id: 41, Acronyme: 'NanoVectors', Projet: 'NanoVectors', Instance_ratachee: 5, Ligne_OPE: ['L', 10], c2026_M10_Fonctionnement: 14000 },
    { id: 57, Acronyme: 'NanoVectors', Projet: 'NanoVectors', Ligne_OPE: ['L', 10], c2026_M10_Fonctionnement: 14000, Description: 'Note reprise' },
    { id: 62, Acronyme: 'Frugal Lab', Projet: 'Frugal Lab', Instance_ratachee: 5, Ligne_OPE: ['L', 20], c2026_M10_Fonctionnement: 12000 },
    { id: 63, Acronyme: 'Frugal Lab', Projet: 'Frugal Lab', Instance_ratachee: 6, Ligne_OPE: ['L', 20], c2026_M10_Fonctionnement: 12500 },
    { id: 70, Acronyme: 'Nouvelles céramiques', Projet: 'Nouvelles céramiques' },
    { id: 71, Acronyme: 'Nouvelles céramiques', Projet: 'Nouvelles céramiques' },
    { id: 80, Acronyme: 'ZETA', Projet: 'ZETA', Programme: 2 }
  ];
  function install() {
    const ids = [];
    const columns = { id: [], parentId: [], colId: [], type: [], isFormula: [], formula: [], visibleCol: [], label: [] };
    const push = (id, parentId, colId, type) => { columns.id.push(id); columns.parentId.push(parentId); columns.colId.push(colId); columns.type.push(type); columns.isFormula.push(false); columns.formula.push(''); columns.visibleCol.push(0); columns.label.push(colId); ids.push(id); };
    PROJETS_COLUMNS.forEach(([colId, type], at) => push(100 + at, 1, colId, type));
    push(200, 2, 'Projet', 'Ref:Projets'); push(201, 2, 'Texte', 'Text'); push(300, 3, 'N_OPE', 'Text');
    window.__mockSetTable('_grist_Tables', { id: [1, 2, 3], tableId: ['Projets', 'Notifications', 'Lignes_OPE'] });
    window.__mockSetTable('_grist_Tables_column', columns);
    const out = { id: ROWS.map(row => row.id) };
    PROJETS_COLUMNS.forEach(([col]) => { out[col] = ROWS.map(row => (row[col] === undefined ? EMPTY[col] : row[col])); });
    window.__mockSetTable('Projets', out);
    window.__mockSetTable('Lignes_OPE', { id: [10, 20], N_OPE: ['OPE-2023-0101', 'OPE-2023-0103'], Type_ligne_OPE: ['', ''] });
    window.__mockSetTable('Programmes', { id: [1, 2], Programme: ['Booster', 'Ingénierie'] });
    window.__mockSetTable('Notifications', { id: [1, 2, 3, 4, 5], Projet: [57, 57, 57, 41, 63], Texte: ['a', 'b', 'c', 'd', 'e'] });
    window.__mockSetTable('Historique_Suppressions', { id: [], Horodatage: [], Table_source: [], Motif: [], Libelle: [], Lignes: [], References: [], Modifs: [], Statut: [], Auteur: [], Annule_le: [] });
  }
  let root = null;
  async function mount() {
    try { localStorage.removeItem('suivi.doublons.onglet'); } catch (err) { /* sans stockage */ }
    install();
    UI()._reset();
    root = document.createElement('div');
    root.id = 'dup-test-root';
    document.body.appendChild(root);
    UI().mount(root);
    await waitFor(() => UI().state.status === 'ready' && !!root.querySelector('.dup-t'), 'vue des doublons');
  }
  function cleanup() { if (root) root.remove(); root = null; try { localStorage.removeItem('suivi.doublons.onglet'); } catch (err) { /* sans stockage */ } UI()._reset(); document.querySelectorAll('#dup-layer').forEach(el => el.remove()); }
  const click = el => fireMouse(el, 'click');
  async function until(check, label) { for (let i = 0; i < 60; i += 1) { if (await check()) return; await new Promise(resolve => setTimeout(resolve, 50)); } throw new Error(`Délai dépassé : ${label}`); }
  const rowsText = () => Array.from(root.querySelectorAll('tr.dup-main')).map(row => norm(row.textContent));
  const layer = () => document.getElementById('dup-layer');

  describe('Doublons de projets — la vue (js/pages/duplicates-ui.js)', function () {
    it('une ligne par groupe, rangés par puces (quasi sûrs, lignes vides, à vérifier, fusionnés, écartés) avec leur compte', async function () {
      try {
        await mount();
        const chips = Array.from(root.querySelectorAll('.dup-chip')).map(chip => norm(chip.textContent));
        assertEqual(chips.join(' | '), '2Quasi sûrs | 1Lignes vides | 0À vérifier | 0Fusionnés | 0Écartés');
        assertEqual(root.querySelector('.dup-chip[aria-pressed="true"]').textContent.includes('Quasi sûrs'), true, 'les quasi sûrs d\'abord');
        const rows = rowsText();
        assertEqual(rows.length, 2);
        assertTrue(rows[0].includes('NanoVectors') && rows[0].includes('2') && rows[0].includes('Booster') && rows[0].includes('Même OPE') && rows[0].includes('Mêmes montants'), rows[0]);
        assertTrue(rows[0].includes('Fusionner…') && rows[0].includes('Pas un doublon'), 'une action par ligne, à droite');
        assertFalse(rows.some(text => text.includes('ZETA')), 'un projet sans doublon n\'est pas listé');
        click(root.querySelector('[data-dup-tab="shell"]'));
        assertTrue(rowsText()[0].includes('Nouvelles céramiques') && rowsText()[0].includes('Lignes vides'));
      } finally { cleanup(); }
    });

    it('un groupe se déplie en une liste de lignes ; chaque projet et chaque OPE est cliquable', async function () {
      try {
        await mount();
        click(root.querySelector('[data-dup-toggle]'));
        const detail = root.querySelector('.dup-detail');
        assertTrue(!!detail, 'détail déplié');
        assertEqual(detail.querySelectorAll('[data-dup-project]').length, 2, 'un lien par ligne');
        assertEqual(detail.querySelectorAll('[data-dup-ope]').length, 2, 'l\'OPE de chaque ligne');
        assertTrue(norm(detail.textContent).includes('OPE-2023-0101') && norm(detail.textContent).includes('14 000 €'));
        assertTrue(norm(detail.textContent).includes('Notifications : 3'), 'références : ' + norm(detail.textContent));
        assertTrue(norm(detail.querySelector('.dup-lines tbody tr').textContent).includes('À garder'), 'la ligne que le plus de références visent est proposée : ' + norm(detail.textContent));
      } finally { cleanup(); }
    });

    it('un projet de la liste ouvre sa fiche, une OPE ouvre sa ligne OPE', async function () {
      try {
        await mount();
        const opened = [];
        const projectOpen = window.ProjectModal && window.ProjectModal.open, opeOpen = window.openEditOpeModal;
        window.CoreState.setTable ? null : null;
        window.ProjectModal = Object.assign(window.ProjectModal || {}, { open: row => opened.push(`projet ${row.id}`) });
        window.openEditOpeModal = id => opened.push(`ope ${id}`);
        const state = window.CoreState; const original = state.getTable;
        state.getTable = name => (name === 'Projets' ? [{ id: 57 }, { id: 41 }] : original.call(state, name));
        try {
          click(root.querySelector('[data-dup-toggle]'));
          click(root.querySelector('[data-dup-project="57"]'));
          click(root.querySelector('[data-dup-ope="10"]'));
        } finally { state.getTable = original; window.ProjectModal.open = projectOpen; window.openEditOpeModal = opeOpen; }
        assertEqual(opened.join(','), 'projet 57,ope 10');
      } finally { cleanup(); }
    });

    it('états : lecture en cours, rien à traiter, Projets illisible (avec « Réessayer »)', async function () {
      try {
        install(); UI()._reset();
        root = document.createElement('div'); document.body.appendChild(root);
        UI().mount(root);
        assertTrue(norm(root.textContent).includes('Lecture de Projets…'), 'chargement affiché tout de suite');
        await waitFor(() => UI().state.status === 'ready' && !!root.querySelector('.dup-t'), 'liste');
        cleanup();
        const docApi = window.grist.docApi, original = docApi.fetchTable;
        docApi.fetchTable = function (name, ...rest) { if (name === 'Projets') return Promise.reject(new Error('Blocked by table read access rules')); return original.call(docApi, name, ...rest); };
        try {
          install(); UI()._reset();
          root = document.createElement('div'); document.body.appendChild(root);
          UI().mount(root);
          await waitFor(() => UI().state.status === 'error' && !!root.querySelector('.dup-state.is-err'), 'erreur');
          assertTrue(norm(root.textContent).includes('Projets illisible'), norm(root.textContent));
          assertTrue(!!root.querySelector('[data-dup-retry]'), 'Réessayer');
        } finally { docApi.fetchTable = original; }
        cleanup();
        install();
        window.__mockSetTable('Projets', { id: [1], Acronyme: ['SEUL'], Projet: ['SEUL'], Type_projet: ['Projet'], Programme: [1] });
        UI()._reset(); root = document.createElement('div'); document.body.appendChild(root); UI().mount(root);
        await waitFor(() => UI().state.status === 'ready', 'vide');
        assertTrue(norm(root.textContent).includes('Plus de doublon à traiter'), norm(root.textContent));
      } finally { cleanup(); }
    });

    it('la recherche filtre les groupes par nom', async function () {
      try {
        await mount();
        UI().setSearch('frugal');
        assertEqual(rowsText().length, 1);
        assertTrue(rowsText()[0].includes('Frugal Lab'));
        UI().setSearch('introuvable');
        assertTrue(norm(root.textContent).includes('Aucun groupe ne correspond'), norm(root.textContent));
        UI().setSearch('');
      } finally { cleanup(); }
    });
  });

  describe('Doublons de projets — la fenêtre de fusion', function () {
    async function openGroup(name) {
      const button = Array.from(root.querySelectorAll('tr.dup-main')).find(row => row.textContent.includes(name)).querySelector('[data-dup-merge]');
      click(button);
      await waitFor(() => !!layer() && !!layer().querySelector('.dup-dlg'), 'fenêtre de fusion');
    }

    it('compare ligne par ligne : la valeur reprise est bleue, le titre ne se répète pas, les OPE sont cliquables, le bouton dit ce qu\'il fait', async function () {
      try {
        await mount();
        await openGroup('NanoVectors');
        const dlg = layer().querySelector('.dup-dlg');
        assertEqual(norm(dlg.querySelector('h3').textContent), 'Fusionner NanoVectors');
        assertEqual(dlg.querySelectorAll('input[name="dup-keep"]').length, 2);
        assertTrue(dlg.querySelector('input[name="dup-keep"]:checked').value === '57', 'la ligne que le plus de références visent est gardée d\'office');
        const text = norm(dlg.textContent);
        assertEqual((text.match(/NanoVectors/g) || []).length, 1, 'le nom du projet est dit une seule fois (dans le titre)');
        assertTrue(dlg.querySelectorAll('[data-dup-ope]').length >= 2, 'OPE cliquables');
        assertTrue(text.includes('Instance') && text.includes('Reportées sur la ligne gardée') && text.includes('Notifications'), text);
        const instance = Array.from(dlg.querySelectorAll('tbody tr')).find(row => row.textContent.includes('Instance'));
        assertTrue(instance.querySelector('.dup-res.is-moved'), 'valeur reprise = bleu');
        assertTrue(norm(dlg.querySelector('footer').textContent).includes('#41 sera supprimée de Projets'), norm(dlg.querySelector('footer').textContent));
        assertFalse(dlg.querySelector('[data-dup-go]').disabled);
      } finally { cleanup(); }
    });

    it('un conflit (deux instances, deux montants) = cases orange à choisir ; le bouton reste grisé avec la raison jusqu\'au choix', async function () {
      try {
        await mount();
        await openGroup('Frugal Lab');
        let dlg = layer().querySelector('.dup-dlg');
        assertTrue(dlg.querySelectorAll('.dup-v.is-pick').length >= 2, 'cases orange');
        const go = dlg.querySelector('[data-dup-go]');
        assertTrue(go.disabled);
        assertTrue(norm(go.title).includes('Choisis la valeur à garder pour 2 champs'), go.title);
        assertTrue(norm(dlg.querySelector('footer').textContent).includes('Choisis la valeur à garder'), 'la raison est visible, pas seulement au survol');
        for (let i = 0; i < 2; i += 1) click(layer().querySelector('.dup-v[data-dup-pick][data-dup-row="63"].is-pick')); // la fenêtre se redessine à chaque choix
        dlg = layer().querySelector('.dup-dlg');
        assertFalse(dlg.querySelector('[data-dup-go]').disabled, 'tout est tranché');
        assertTrue(dlg.querySelectorAll('.dup-v.is-picked').length >= 2 && dlg.querySelectorAll('.dup-v.is-dim').length >= 2, 'le choix se voit (bleu) et l\'autre valeur est barrée');
      } finally { cleanup(); }
    });

    it('Fusionner supprime la ligne en trop de Projets, reporte les notifications, note tout dans l\'historique ; « Annuler » remet tout', async function () {
      try {
        await mount();
        await openGroup('NanoVectors');
        click(layer().querySelector('[data-dup-go]'));
        await waitFor(() => !layer().querySelector('.dup-dlg') && !!layer().querySelector('.dup-toast'), 'fusion faite');
        const projets = await table('Projets');
        assertFalse(projets.id.includes(41), 'la ligne #41 est supprimée de Projets (aucune colonne « archivée »)');
        assertEqual(projets.Instance_ratachee[projets.id.indexOf(57)], 5, 'l\'instance de la ligne supprimée est reprise sur la ligne gardée');
        assertEqual((await table('Notifications')).Projet.join(','), '57,57,57,57,63', 'la notification de #41 vise #57');
        const history = await table('Historique_Suppressions');
        assertEqual(history.Motif[0], 'fusion');
        assertEqual(history.Statut[0], 'Faite');
        assertEqual(JSON.parse(history.Lignes[0])[0].id, 41, 'la ligne supprimée est copiée en entier');
        assertTrue(norm(layer().querySelector('.dup-toast').textContent).includes('NanoVectors fusionné · #41 supprimée'), norm(layer().querySelector('.dup-toast').textContent));
        assertEqual(rowsText().some(text => text.includes('NanoVectors')), false, 'le groupe a disparu de la liste');
        assertEqual(root.querySelector('[data-dup-tab="merged"] b').textContent, '1', 'puce « Fusionnés »');
        click(layer().querySelector('[data-dup-undo]'));
        await waitFor(() => rowsText().some(text => text.includes('NanoVectors')), 'groupe de retour');
        const back = await table('Projets');
        assertTrue(back.id.includes(41), 'ligne #41 recréée sous son identifiant');
        assertEqual(back.Instance_ratachee[back.id.indexOf(57)], 0, 'champ repris : remis comme avant');
        assertEqual((await table('Notifications')).Projet.join(','), '57,57,57,41,63');
        assertEqual((await table('Historique_Suppressions')).Statut[0], 'Annulée');
      } finally { cleanup(); }
    });

    it('« Annuler la fusion » dans la puce Fusionnés, et Ctrl+Z, défont la dernière fusion', async function () {
      try {
        await mount();
        await openGroup('NanoVectors');
        click(layer().querySelector('[data-dup-go]'));
        await waitFor(() => !layer().querySelector('.dup-dlg'), 'fusion faite');
        await waitFor(() => root.querySelector('[data-dup-tab="merged"] b') && root.querySelector('[data-dup-tab="merged"] b').textContent === '1', 'puce Fusionnés');
        click(root.querySelector('[data-dup-tab="merged"]'));
        assertTrue(rowsText()[0].includes('NanoVectors') && rowsText()[0].includes('Fusionné'), rowsText()[0]);
        assertTrue(!!root.querySelector('[data-dup-unmerge]'), 'Annuler la fusion');
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); // un champ resté pris par une autre suite garderait son propre « annuler »
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
        await until(async () => (await table('Projets')).id.includes(41), 'Ctrl+Z : ligne revenue');
        await until(async () => (await table('Historique_Suppressions')).Statut[0] === 'Annulée', 'historique mis à jour');
        assertEqual((await table('Historique_Suppressions')).Statut[0], 'Annulée');
      } finally { cleanup(); }
    });

    it('garder une autre ligne change ce qui est supprimé et repris', async function () {
      try {
        await mount();
        await openGroup('NanoVectors');
        const other = layer().querySelector('input[name="dup-keep"][value="41"]');
        other.checked = true; other.dispatchEvent(new Event('change', { bubbles: true }));
        const dlg = layer().querySelector('.dup-dlg');
        assertTrue(norm(dlg.querySelector('footer').textContent).includes('#57 sera supprimée'), norm(dlg.querySelector('footer').textContent));
        click(dlg.querySelector('[data-dup-go]'));
        await waitFor(() => !layer().querySelector('.dup-dlg'), 'fusion faite');
        const projets = await table('Projets');
        assertFalse(projets.id.includes(57));
        assertEqual(projets.Description[projets.id.indexOf(41)], 'Note reprise', 'la description de #57 est reprise sur #41');
        assertEqual((await table('Notifications')).Projet.join(','), '41,41,41,41,63');
      } finally { cleanup(); }
    });

    it('si Grist refuse, la fenêtre reste ouverte avec la raison et rien n\'est supprimé', async function () {
      try {
        await mount();
        await openGroup('NanoVectors');
        const docApi = window.grist.docApi, original = docApi.applyUserActions;
        docApi.applyUserActions = function () { return Promise.reject(new Error('Blocked by table update access rules')); };
        try {
          click(layer().querySelector('[data-dup-go]'));
          await waitFor(() => /Fusion impossible/.test(layer().querySelector('.dup-dlg footer').textContent), 'erreur dans la fenêtre');
        } finally { docApi.applyUserActions = original; }
        assertTrue((await table('Projets')).id.includes(41), 'aucune ligne supprimée');
        assertFalse(layer().querySelector('[data-dup-go]').disabled, 'on peut réessayer');
      } finally { cleanup(); }
    });

    it('« Pas un doublon » écarte le groupe sans rien supprimer ; « Remettre » le ramène ; Échap ferme la fenêtre', async function () {
      try {
        await mount();
        click(Array.from(root.querySelectorAll('tr.dup-main')).find(row => row.textContent.includes('Frugal Lab')).querySelector('[data-dup-dismiss]'));
        await waitFor(() => !rowsText().some(text => text.includes('Frugal Lab')), 'groupe écarté');
        assertEqual((await table('Projets')).id.length, 7, 'rien n\'est supprimé');
        assertEqual(root.querySelector('[data-dup-tab="dismissed"] b').textContent, '1');
        click(root.querySelector('[data-dup-tab="dismissed"]'));
        assertTrue(rowsText()[0].includes('Frugal Lab') && rowsText()[0].includes('Pas un doublon'));
        click(root.querySelector('[data-dup-restore]'));
        await waitFor(() => root.querySelector('[data-dup-tab="dismissed"] b').textContent === '0', 'remis');
        click(root.querySelector('[data-dup-tab="sure"]'));
        assertTrue(rowsText().some(text => text.includes('Frugal Lab')), 'de retour dans la liste');
        await openGroup('NanoVectors');
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        assertFalse(!!layer().querySelector('.dup-dlg'), 'Échap ferme');
      } finally { cleanup(); }
    });
  });

  describe('Doublons de projets — les deux points d\'accroche', function () {
    it('Contrôle de gestion : la bascule « Doublons » est dans la barre, sans financeur, et ouvre la vue', async function () {
      install(); UI()._reset();
      const page = window.ControlGestionPage;
      try {
        await page.open();
        await waitFor(() => !!byId('cg-root').querySelector('.cg-top [data-cg-view="doublons"]'), 'barre du contrôle');
        click(byId('cg-root').querySelector('[data-cg-view="doublons"]'));
        await waitFor(() => !!byId('cg-root').querySelector('[data-cg-view="doublons"].is-on'), 'vue Doublons');
        const top = byId('cg-root').querySelector('.cg-top');
        assertTrue(!!top.querySelector('[data-cg-view="doublons"].is-on'), 'bascule allumée');
        assertEqual(top.querySelector('[data-cg-fin]'), null, 'pas de choix de financeur pour des doublons');
        assertTrue(!!byId('cg-root').querySelector('#dup-root'), 'conteneur de la vue');
        await waitFor(() => !!byId('cg-root').querySelector('.dup-t'), 'liste des doublons dans le Contrôle');
        const search = byId('cg-search');
        search.value = 'nano'; search.dispatchEvent(new Event('input', { bubbles: true }));
        assertEqual(byId('cg-root').querySelectorAll('tr.dup-main').length, 1, 'la recherche de la barre filtre les groupes');
      } finally { page.resetState(); UI()._reset(); byId('cg-root').innerHTML = ''; }
    });

    it('Import : section « Doublons dans Grist » repliée par défaut, qui ne lit rien tant qu\'on ne l\'ouvre pas, puis liste les groupes à fusionner', async function () {
      install(); UI()._reset();
      let draws = 0;
      UI().installImport({ render: () => { draws += 1; } });
      try {
        const host = document.createElement('div');
        document.body.appendChild(host);
        const paint = () => { host.innerHTML = UI().importSectionHtml(); };
        paint();
        assertTrue(norm(host.textContent).includes('Doublons de projets') && norm(host.textContent).includes('à chercher'), norm(host.textContent));
        assertEqual(host.querySelectorAll('tr').length, 0, 'repliée : aucune ligne');
        window.__TEST_CALLS__.length = 0;
        click(host.querySelector('[data-dup-imp-toggle]'));
        const event = { target: host.querySelector('[data-dup-imp-toggle]') };
        assertTrue(UI().importOnClick(event), 'le clic est pour nous');
        await waitFor(() => UI().state.status === 'ready', 'lecture faite');
        paint();
        assertTrue(norm(host.textContent).includes('3 groupes à fusionner'), norm(host.textContent));
        assertEqual(host.querySelectorAll('tr.dup-main').length, 3, 'quasi sûrs et lignes vides, pas les « à vérifier »');
        assertEqual(window.__TEST_CALLS__.filter(call => /Add|Update|Remove/.test(call.type)).length, 0, 'lecture seule');
        assertTrue(draws >= 1, 'la page d\'import est redessinée à la fin de la lecture');
        host.remove();
      } finally { UI()._reset(); }
    });
  });
})();
