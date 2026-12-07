/**
 * Non-regression suite : les doublons de Projets dans les pages (js/pages/duplicates-ui.js) — point 14 (07/12/2026).
 *
 * Antoine (07/12 12:03 puis 13:43) : pas d'outil à part, pas d'onglet « Doublons » : un doublon est une anomalie posée sur la ligne du Contrôle de gestion ou de l'Import qui porte le projet,
 * avec « Fusionner… » sur place ; la ligne en trop est SUPPRIMÉE de Projets tout de suite (historique pour annuler) ; projets et OPE affichés sont cliquables ; tout se défait en un clic.
 * Ici : le module (pastille, ligne de détail, bouton, pli « Fusions récentes », fenêtre de fusion) avec une page hôte factice ; les points d'accroche réels sont testés dans
 * suite-controle-gestion.js, suite-structure-compare.js et suite-import-rattachements.js. Données fictives, faux Grist.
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
  let host = null;
  // Une page hôte factice : une ligne par projet avec la pastille et le bouton, puis le pli « Fusions récentes » ; elle se redessine quand le module le demande, comme le Contrôle de gestion.
  const IDS = [41, 57, 62, 63, 70, 71, 80];
  const paint = () => { if (host) host.innerHTML = IDS.map(id => `<p data-id="${id}">${UI().flagHtml(id, 'x-pill')}${UI().mergeButtonHtml(id, 'x-btn')}</p>`).join('') + UI().recentHtml(); };
  async function mount() {
    install();
    UI()._reset();
    host = document.createElement('div');
    host.id = 'dup-test-host';
    document.body.appendChild(host);
    UI().warm('test', paint);
    await waitFor(() => UI().state.status === 'ready' && !!host.querySelector('.dup-flag'), 'doublons lus en arrière-plan');
  }
  function cleanup() { if (host) host.remove(); host = null; UI()._reset(); document.querySelectorAll('#dup-layer').forEach(el => el.remove()); }
  const click = el => fireMouse(el, 'click');
  async function until(check, label) { for (let i = 0; i < 60; i += 1) { if (await check()) return; await new Promise(resolve => setTimeout(resolve, 50)); } throw new Error(`Délai dépassé : ${label}`); }
  const layer = () => document.getElementById('dup-layer');
  const rowOf = id => host.querySelector(`p[data-id="${id}"]`);
  const flagged = () => IDS.filter(id => rowOf(id) && rowOf(id).querySelector('.dup-flag'));
  const idOf = name => ({ NanoVectors: 57, 'Frugal Lab': 62 }[name]);

  describe('Doublons de projets — pastille et fusion sur place (js/pages/duplicates-ui.js)', function () {
    it('sans doublon ni fusion récente, la lecture en arrière-plan ne redessine pas la page hôte (la ligne que l\'on vient de centrer reste la même) ; avec un doublon, elle la redessine une fois', async function () {
      try {
        install();
        const clean = { id: [1, 2], Acronyme: ['A', 'B'], Projet: ['Alpha', 'Bravo'], Type_projet: ['Projet', 'Projet'], Programme: [1, 1], Instance_ratachee: [0, 0], Description: ['', ''], Projet_Parent_le_cas_echeant_: [0, 0], Ligne_OPE: [['L'], ['L']], c2026_M10_Fonctionnement: [0, 0] };
        window.__mockSetTable('Projets', clean);
        UI()._reset();
        let painted = 0;
        UI().warm('test', () => { painted += 1; });
        await waitFor(() => UI().state.status === 'ready', 'lecture sans doublon');
        await new Promise(resolve => setTimeout(resolve, 50));
        assertEqual(painted, 0, 'aucun doublon, aucune fusion : rien à redessiner');
        UI()._reset();
        install();
        painted = 0;
        UI().warm('test', () => { painted += 1; });
        await waitFor(() => UI().state.status === 'ready', 'lecture avec doublons');
        await new Promise(resolve => setTimeout(resolve, 50));
        assertEqual(painted, 1, 'des doublons à poser : la page est redessinée une fois');
      } finally { cleanup(); }
    });

    it('chaque ligne d\'un groupe porte la pastille « Doublon » et le bouton « Fusionner… » ; un projet sans doublon n\'a rien', async function () {
      try {
        await mount();
        assertEqual(flagged().join(','), '41,57,62,63,70,71', 'les six lignes en double, pas ZETA');
        assertEqual(norm(rowOf(57).querySelector('.dup-flag').textContent), 'Doublon');
        assertEqual(norm(rowOf(57).querySelector('[data-dup-open]:not(.dup-flag)').textContent), 'Fusionner…');
        assertEqual(rowOf(80).querySelectorAll('button').length, 0, 'ZETA : ni pastille ni bouton');
        assertEqual(rowOf(57).querySelector('.dup-flag').getAttribute('data-dup-open'), rowOf(41).querySelector('.dup-flag').getAttribute('data-dup-open'), 'les deux lignes du groupe ouvrent la même fusion');
        assertTrue(norm(rowOf(57).querySelector('.dup-flag').title).includes('#41'), 'la bulle dit avec quelle ligne : ' + rowOf(57).querySelector('.dup-flag').title);
        assertEqual(UI().countIn([41, 57, 62]), 2, 'deux groupes touchés');
        assertEqual(UI().openCount(), 3);
      } finally { cleanup(); }
    });

    it('la phrase du détail dit avec qui et pourquoi ; aucune lecture n\'écrit dans Grist ; rien à l\'écran tant que la lecture dure', async function () {
      try {
        install(); UI()._reset();
        window.__TEST_CALLS__.length = 0;
        host = document.createElement('div'); document.body.appendChild(host);
        UI().warm('test', paint);
        paint();
        assertEqual(flagged().length, 0, 'pendant la lecture : aucune pastille, aucun « chargement » imposé à la page');
        await waitFor(() => UI().state.status === 'ready', 'lecture faite');
        const note = norm(document.createElement('div').appendChild(Object.assign(document.createElement('span'), { innerHTML: UI().noteHtml(57) })).textContent);
        assertTrue(note.includes('Doublon') && note.includes('#41') && note.includes('même OPE'), note);
        assertEqual(UI().noteHtml(80), '', 'pas de phrase pour un projet seul');
        // Un doublon « à vérifier » (même nom, rien d'autre en commun) ne dit pas deux fois « même nom » et prévient d'un possible mauvais rapprochement ; un nom proche ne dit pas « même nom ».
        const groups = UI().state.groups.open, before = groups.length;
        groups.push({ key: 'check:90-91', kind: 'check', sub: 'same', ids: [90, 91, 92], signals: [] }, { key: 'check:93-94', kind: 'check', sub: 'near', ids: [93, 94], signals: ['même OPE'] });
        const plain = id => norm(document.createElement('div').appendChild(Object.assign(document.createElement('span'), { innerHTML: UI().noteHtml(id) })).textContent);
        assertEqual(plain(90), 'Doublon possible : même nom que #91 et #92, mais ni OPE ni montants en commun : à vérifier avant de fusionner.');
        assertEqual(plain(93), 'Doublon possible : nom proche de #94 (même OPE).');
        groups.length = before;
        assertEqual(window.__TEST_CALLS__.filter(call => /Add|Update|Remove/.test(call.type || call.action || '')).length, 0, 'lecture seule');
      } finally { cleanup(); }
    });

    it('la page est prévenue quand la lecture change ce qu\'elle doit montrer, une seule fois ; une page déjà à jour ne relit pas', async function () {
      try {
        install(); UI()._reset();
        let calls = 0;
        host = document.createElement('div'); document.body.appendChild(host);
        UI().warm('test', () => { calls += 1; paint(); });
        await waitFor(() => UI().state.status === 'ready', 'lecture faite');
        await until(() => calls >= 1, 'page prévenue');
        const before = calls;
        UI().warm('test', () => { calls += 1; paint(); }); // la page se redessine : elle redemande
        await new Promise(resolve => setTimeout(resolve, 150));
        assertEqual(calls, before, 'données fraîches : pas de nouvelle lecture, pas de redessin en boucle');
      } finally { cleanup(); }
    });

    it('Projets illisible : aucune pastille, aucune erreur imposée à la page (le message n\'a pas d\'écran où s\'afficher)', async function () {
      const docApi = window.grist.docApi, original = docApi.fetchTable;
      docApi.fetchTable = function (name, ...rest) { if (name === 'Projets') return Promise.reject(new Error('Blocked by table read access rules')); return original.call(docApi, name, ...rest); };
      try {
        install(); UI()._reset();
        host = document.createElement('div'); document.body.appendChild(host);
        UI().warm('test', paint);
        await waitFor(() => UI().state.status === 'error', 'erreur de lecture');
        paint();
        assertEqual(flagged().length, 0);
        assertEqual(UI().flagHtml(57, 'x'), '');
        assertTrue(!/illisible : table Projets illisible/.test(UI().state.error), 'le motif ne répète pas son préfixe : ' + UI().state.error);
      } finally { docApi.fetchTable = original; cleanup(); }
    });

    it('un clic sur la pastille ou sur « Fusionner… » ouvre la fusion sans que la ligne qui les porte réagisse', async function () {
      try {
        await mount();
        let rowClicks = 0;
        host.addEventListener('click', () => { rowClicks += 1; });
        click(rowOf(57).querySelector('.dup-flag'));
        await waitFor(() => !!layer() && !!layer().querySelector('.dup-dlg'), 'fenêtre de fusion');
        assertEqual(rowClicks, 0, 'la page hôte ne reçoit pas le clic (sa ligne ne se déplie pas)');
        assertEqual(norm(layer().querySelector('.dup-dlg h3').textContent), 'Fusionner NanoVectors');
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        assertFalse(!!layer().querySelector('.dup-dlg'), 'Échap ferme');
        click(rowOf(62).querySelector('[data-dup-open]:not(.dup-flag)'));
        await waitFor(() => !!layer().querySelector('.dup-dlg'), 'fusion de Frugal Lab');
        assertEqual(norm(layer().querySelector('.dup-dlg h3').textContent), 'Fusionner Frugal Lab');
      } finally { cleanup(); }
    });

    it('un projet et une OPE de la fenêtre ouvrent leur fiche', async function () {
      try {
        await mount();
        click(rowOf(57).querySelector('.dup-flag'));
        await waitFor(() => !!layer().querySelector('.dup-dlg'), 'fenêtre');
        const opened = [];
        const projectOpen = window.ProjectModal && window.ProjectModal.open, opeOpen = window.openEditOpeModal;
        window.ProjectModal = Object.assign(window.ProjectModal || {}, { open: row => opened.push(`projet ${row.id}`) });
        window.openEditOpeModal = id => opened.push(`ope ${id}`);
        const state = window.CoreState; const original = state.getTable;
        state.getTable = name => (name === 'Projets' ? [{ id: 57 }, { id: 41 }] : original.call(state, name));
        try {
          click(layer().querySelector('[data-dup-project="57"]'));
          click(layer().querySelector('[data-dup-ope="10"]'));
        } finally { state.getTable = original; window.ProjectModal.open = projectOpen; window.openEditOpeModal = opeOpen; }
        assertEqual(opened.join(','), 'projet 57,ope 10');
      } finally { cleanup(); }
    });
  });

  describe('Doublons de projets — la fenêtre de fusion', function () {
    async function openGroup(name) {
      click(rowOf(idOf(name)).querySelector('[data-dup-open]:not(.dup-flag)'));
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
        assertEqual(norm(dlg.querySelector('[data-dup-dismiss]').textContent), 'Pas un doublon', 'le refus est dans la fenêtre : il n\'y a plus de liste où le faire');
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

    it('Fusionner supprime la ligne en trop de Projets, reporte les notifications, note tout dans l\'historique ; la pastille disparaît ; « Annuler » remet tout', async function () {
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
        await until(() => !rowOf(57).querySelector('.dup-flag'), 'pastille retirée de la page');
        assertEqual(flagged().join(','), '62,63,70,71', 'les autres groupes sont toujours signalés');
        assertTrue(norm(host.querySelector('[data-dup-recent]').textContent).includes('Fusions récentes'), 'le pli « Fusions récentes » apparaît');
        click(layer().querySelector('[data-dup-undo]'));
        await until(() => !!rowOf(57).querySelector('.dup-flag'), 'pastille de retour');
        const back = await table('Projets');
        assertTrue(back.id.includes(41), 'ligne #41 recréée sous son identifiant');
        assertEqual(back.Instance_ratachee[back.id.indexOf(57)], 0, 'champ repris : remis comme avant');
        assertEqual((await table('Notifications')).Projet.join(','), '57,57,57,41,63');
        assertEqual((await table('Historique_Suppressions')).Statut[0], 'Annulée');
      } finally { cleanup(); }
    });

    it('le pli « Fusions récentes » (replié, rien tant qu\'aucune fusion) permet d\'annuler plus tard ; Ctrl+Z défait la dernière fusion', async function () {
      try {
        await mount();
        assertEqual(host.querySelector('[data-dup-recent]'), null, 'aucune fusion : aucun pli');
        await openGroup('NanoVectors');
        click(layer().querySelector('[data-dup-go]'));
        await waitFor(() => !layer().querySelector('.dup-dlg'), 'fusion faite');
        await until(() => !!host.querySelector('[data-dup-recent]'), 'pli affiché');
        assertEqual(host.querySelector('.dup-rc-body'), null, 'replié d\'office');
        click(host.querySelector('[data-dup-recent-toggle]'));
        assertTrue(!!host.querySelector('.dup-rc-body'), 'déplié au clic');
        const row = norm(host.querySelector('.dup-rc-body tbody tr').textContent);
        assertTrue(row.includes('NanoVectors') && row.includes('Fusionné') && row.includes('Annuler la fusion'), row);
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); // un champ resté pris par une autre suite garderait son propre « annuler »
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
        await until(async () => (await table('Projets')).id.includes(41), 'Ctrl+Z : ligne revenue');
        await until(async () => (await table('Historique_Suppressions')).Statut[0] === 'Annulée', 'historique mis à jour');
        await until(() => !!rowOf(57).querySelector('.dup-flag'), 'pastille de retour');
      } finally { cleanup(); }
    });

    it('« Annuler la fusion » du pli, une fois l\'avis disparu, remet la ligne', async function () {
      try {
        await mount();
        await openGroup('NanoVectors');
        click(layer().querySelector('[data-dup-go]'));
        await waitFor(() => !layer().querySelector('.dup-dlg'), 'fusion faite');
        await until(() => !!host.querySelector('[data-dup-recent]'), 'pli affiché');
        UI().state.toast = null;
        click(host.querySelector('[data-dup-recent-toggle]'));
        click(host.querySelector('[data-dup-unmerge]'));
        await until(async () => (await table('Projets')).id.includes(41), 'ligne revenue');
        await until(() => !!rowOf(57).querySelector('.dup-flag'), 'pastille de retour');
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

    it('« Pas un doublon » (dans la fenêtre) retire la pastille sans rien supprimer ; « Remettre » (pli) la ramène', async function () {
      try {
        await mount();
        await openGroup('Frugal Lab');
        click(layer().querySelector('[data-dup-dismiss]'));
        await waitFor(() => !layer().querySelector('.dup-dlg'), 'fenêtre fermée');
        await until(() => !rowOf(62).querySelector('.dup-flag') && !rowOf(63).querySelector('.dup-flag'), 'pastilles retirées');
        assertEqual((await table('Projets')).id.length, 7, 'rien n\'est supprimé');
        assertEqual(flagged().join(','), '41,57,70,71');
        click(host.querySelector('[data-dup-recent-toggle]'));
        const row = norm(host.querySelector('.dup-rc-body tbody tr').textContent);
        assertTrue(row.includes('Frugal Lab') && row.includes('Pas un doublon') && row.includes('Remettre'), row);
        UI().state.toast = null;
        click(host.querySelector('[data-dup-restore]'));
        await until(() => !!rowOf(62).querySelector('.dup-flag'), 'pastille de retour');
      } finally { cleanup(); }
    });
  });

  describe('Doublons de projets — plus d\'entrée à part', function () {
    it('la barre du Contrôle de gestion n\'a que Montants et Structure ; l\'Import n\'a plus de section « Doublons »', async function () {
      install(); UI()._reset();
      const page = window.ControlGestionPage;
      try {
        await page.open();
        await waitFor(() => !!byId('cg-root').querySelector('.cg-top [data-cg-view]'), 'barre du contrôle');
        const views = Array.from(byId('cg-root').querySelectorAll('.cg-top [data-cg-view]')).map(button => button.getAttribute('data-cg-view'));
        assertEqual(views.join(','), 'montants,structure', 'aucune entrée « Doublons »');
        assertFalse(/Doublons/.test(byId('cg-root').querySelector('.cg-top').textContent), 'pas un mot « Doublons » dans la barre');
        assertEqual(typeof UI().importSectionHtml, 'undefined', 'plus de section dans l\'Import');
        assertEqual(typeof UI().mount, 'undefined', 'plus de vue à monter');
      } finally { page.resetState(); UI()._reset(); byId('cg-root').innerHTML = ''; }
    });
  });
})();
