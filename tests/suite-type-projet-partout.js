/**
 * Non-regression suite : le type de la ligne (Projets.Type_projet) pris en compte partout dans le widget — 30/11/2026.
 *
 * Antoine : « un projet pourra avoir plusieurs lignes, avec le même nom, lors d'une réattribution ou d'une prolongation ; il faudra bien
 * prendre en compte la case type partout dans le widget et dans les recherches », puis « si même nom et un doute, il peut me l'indiquer et me
 * proposer d'indiquer si prolongation / réattribution ».
 *
 * Une prolongation / réattribution est une ligne de plus du même projet, pas un doublon :
 *  - le type s'affiche à côté du nom (étiquette), les lignes de même nom se distinguent ;
 *  - le type se cherche avec le nom ;
 *  - aucun écran ne fusionne deux lignes de même nom (tout passe par l'id).
 * Ce fichier regroupe le module commun (js/core/project-type.js) puis, écran par écran, la même règle.
 */
(function () {
  'use strict';

  const T = () => window.CoreProjectType;
  const row = (id, extra = {}) => Object.assign({ id, Acronyme: 'INNOVX', Projet: 'Innovation X', Type_projet: 'Projet' }, extra);

  describe('Type de la ligne — module commun (CoreProjectType)', function () {
    it('mêmes libellés que l\'outil d\'import : ils ne divergent pas', function () {
      assertDeepEqual(Object.assign({}, T().LABELS), Object.assign({}, window.ImportHistoriqueLogic.TYPE_LABELS));
    });

    it('type autre que « Projet » : son libellé, toujours ; « Projet » ou vide sans homonyme : aucune étiquette', function () {
      const pool = [row(1, { Acronyme: 'A', Projet: 'Alpha' }), row(2, { Acronyme: 'B', Projet: 'Beta', Type_projet: 'prolongation' }), row(3, { Acronyme: 'C', Projet: 'Gamma', Type_projet: 'reattribution' }),
        row(4, { Acronyme: 'D', Projet: 'Delta', Type_projet: 'Ingenierie_creation' }), row(5, { Acronyme: 'E', Projet: 'Epsilon', Type_projet: null }), row(6, { Acronyme: 'F', Projet: 'Phi', Type_projet: 'myphd+' }),
        row(7, { Acronyme: 'G', Projet: 'Gee', Type_projet: 'valeur ajoutée dans Grist' })];
      assertDeepEqual(pool.map(r => T().tagOf(r, pool)), ['', 'Prolongation', 'Réattribution', 'Ingénierie création', '', 'MyPhD+', 'valeur ajoutée dans Grist']);
      assertDeepEqual(pool.map(r => T().describe(r, pool).kind), ['', 'derived', 'derived', 'typed', '', 'typed', 'typed']);
    });

    it('même nom : la ligne initiale est « Initiale », la prolongation et la réattribution portent leur libellé ; aucune ne disparaît', function () {
      const pool = [row(1), row(2, { Type_projet: 'prolongation' }), row(3, { Type_projet: 'reattribution' })];
      assertDeepEqual(pool.map(r => T().tagOf(r, pool)), ['Initiale', 'Prolongation', 'Réattribution']);
      assertDeepEqual(pool.map(r => T().describe(r, pool).homonyms), [2, 2, 2]);
    });

    it('même nom ET même type (aucune ligne ne dit laquelle est la prolongation) : « À qualifier » sur les deux, le doute est signalé', function () {
      const pool = [row(1), row(2), row(3, { Acronyme: 'AUTRE', Projet: 'Un autre projet' })];
      assertDeepEqual(pool.map(r => T().tagOf(r, pool)), ['À qualifier', 'À qualifier', '']);
      assertEqual(T().describe(pool[0], pool).kind, 'check');
      assertTrue(/prolongation ou d'une réattribution/.test(T().describe(pool[0], pool).title), 'l\'infobulle dit quoi faire');
      // un type vide compte comme « Projet » : même doute
      const withEmpty = [row(1, { Type_projet: null }), row(2, { Type_projet: 'Projet' })];
      assertEqual(T().tagOf(withEmpty[0], withEmpty), 'À qualifier');
    });

    it('les homonymes se reconnaissent par l\'acronyme OU par le titre, sans casse ni accents ni espaces en trop', function () {
      const byTitle = [row(1, { Acronyme: 'X1', Projet: 'Élan  du Sud' }), row(2, { Acronyme: 'X2', Projet: 'elan du sud', Type_projet: 'prolongation' })];
      assertDeepEqual(byTitle.map(r => T().tagOf(r, byTitle)), ['Initiale', 'Prolongation']);
      const byAcro = [row(1, { Acronyme: 'diese', Projet: 'Titre 1' }), row(2, { Acronyme: 'DIESE', Projet: 'Titre 2', Type_projet: 'reattribution' })];
      assertDeepEqual(byAcro.map(r => T().tagOf(r, byAcro)), ['Initiale', 'Réattribution']);
      const none = [row(1, { Acronyme: 'A', Projet: 'Alpha' }), row(2, { Acronyme: 'B', Projet: 'Beta' })];
      assertDeepEqual(none.map(r => T().tagOf(r, none)), ['', '']);
      // des noms vides ne sont jamais des homonymes
      const blanks = [row(1, { Acronyme: '', Projet: '' }), row(2, { Acronyme: null, Projet: null })];
      assertDeepEqual(blanks.map(r => T().tagOf(r, blanks)), ['', '']);
    });

    it('sans pool donné, lit la table Projets du widget ; une table remplacée en bloc est relue (pas de résultat périmé)', function () {
      const before = window.CoreState.getTable('Projets');
      try {
        window.CoreState.setTable('Projets', [row(1), row(2, { Type_projet: 'prolongation' })]);
        assertEqual(T().tagOf(window.CoreState.getTable('Projets')[0]), 'Initiale');
        window.CoreState.setTable('Projets', [row(1)]);
        assertEqual(T().tagOf(window.CoreState.getTable('Projets')[0]), '', 'une seule ligne : plus d\'homonyme');
      } finally { window.CoreState.setTable('Projets', before); }
    });

    it('étiquette HTML échappée (classe selon le type, infobulle) ; texte « nom · type » pour les toasts et les listes', function () {
      const pool = [row(1, { Acronyme: 'A<b>', Projet: 'A<b>' }), row(2, { Acronyme: 'A<b>', Projet: 'A<b>', Type_projet: 'prolongation' })];
      assertEqual(T().tagHtml(pool[1], pool).indexOf('<small class="type-tag is-derived" title="'), 0);
      assertTrue(T().tagHtml(pool[1], pool).includes('>Prolongation</small>'));
      assertTrue(T().tagHtml(pool[0], pool).includes('is-initial') && T().tagHtml(pool[0], pool).includes('>Initiale</small>'));
      assertEqual(T().tagHtml(row(9, { Acronyme: 'Z', Projet: 'Zz' }), [row(9, { Acronyme: 'Z', Projet: 'Zz' })]), '');
      assertEqual(T().withType('A<b>', pool[1], pool), 'A<b> · Prolongation');
      assertEqual(T().withType('Alpha', row(5, { Acronyme: 'Q', Projet: 'Q' }), []), 'Alpha');
    });

    it('la recherche trouve aussi par le type : libellé (sans accent ni casse), valeur du Choice, « initiale » ; le nom reste cherché comme avant', function () {
      const pool = [row(1), row(2, { Type_projet: 'prolongation' }), row(3, { Type_projet: 'reattribution' }), row(4, { Acronyme: 'ING', Projet: 'Poste', Type_projet: 'Ingenierie_renouvellement' })];
      const found = query => pool.filter(r => T().matches(r, query, pool)).map(r => r.id);
      assertDeepEqual(found('innov'), [1, 2, 3], 'le nom : les trois lignes du même projet');
      assertDeepEqual(found('PROLONG'), [2]);
      assertDeepEqual(found('réattribution'), [3]);
      assertDeepEqual(found('reattrib'), [3]);
      assertDeepEqual(found('ingénierie renouvel'), [4]);
      assertDeepEqual(found('ingenierie_renouvellement'), [4], 'la valeur brute du Choice');
      assertDeepEqual(found('initiale'), [1]);
      assertDeepEqual(found('innov prolong'), [2], 'nom + type dans la même saisie : « INNOVX prolongation » trouve la prolongation de INNOVX');
      assertDeepEqual(found('innov ingenierie'), [], 'tous les mots doivent être trouvés');
      assertDeepEqual(found(''), [1, 2, 3, 4]);
    });

    it('les pages dont la recherche ne porte que sur l\'acronyme (Administratif, Installation) gardent cette règle : le type se cherche, pas le titre', function () {
      const pool = [row(1), row(2, { Type_projet: 'prolongation' })];
      const found = query => pool.filter(r => T().matches(r, query, pool, { title: false })).map(r => r.id);
      assertDeepEqual(found('innovx'), [1, 2]);
      assertDeepEqual(found('innovation'), [], 'le titre « Innovation X » n\'est pas cherché');
      assertDeepEqual(found('prolong'), [2]);
      assertDeepEqual(found('innovx prolong'), [2]);
    });

    it('tri : à nom égal la ligne initiale passe avant ses prolongations / réattributions', function () {
      const list = [row(3, { Type_projet: 'reattribution' }), row(2, { Type_projet: 'prolongation' }), row(1), row(4, { Type_projet: 'Ingenierie_creation' })];
      assertDeepEqual(list.slice().sort(T().compare).map(r => r.id), [1, 4, 3, 2]);
    });
  });

  // ---------------------------------------------------------------------------------------------------------------------------------
  // Les écrans : une même base — le projet INNOVX (fixtures) et sa prolongation, même acronyme, même titre, même statut (donc même colonne / même carte).
  // La prolongation est ajoutée dans le magasin du mock (comme une vraie ligne de Grist : les écritures qui la visent trouvent leur ligne) ; EXT = son id.
  let EXT = 0;
  const act = actions => window.grist.docApi.applyUserActions(actions);
  // `extra` : { notification : une ligne Notifications pour la prolongation, convention : Convention_de_reversement coché pour tous }.
  async function loadWithHomonyms(extra = {}) {
    let tables = await window.CoreGrist.loadAllTables();
    const mother = tables.Projets.find(p => p.Acronyme === 'INNOVX');
    const fields = Object.assign({}, mother); delete fields.id;
    fields.Type_projet = 'prolongation'; fields.Projet_Parent_le_cas_echeant_ = mother.id;
    EXT = (await act([['AddRecord', 'Projets', null, fields]])).retValues[0];
    if (extra.notification) await act([['AddRecord', 'Notifications', null, { Projet: EXT, notifications_Statut: '1) Information projet saisies' }]]);
    tables = await window.CoreGrist.loadAllTables();
    if (extra.convention) tables.Projets.forEach(project => { project.Convention_de_reversement = true; });
    Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
    return { tables, mother: tables.Projets.find(p => p.id === mother.id), extension: tables.Projets.find(p => p.id === EXT) };
  }
  async function reloadPlain() {
    const tables = await window.CoreGrist.loadAllTables();
    Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
  }
  const tagsIn = el => Array.from(el.querySelectorAll('.type-tag')).map(tag => tag.textContent);

  // Mise en page réelle (pour mesurer des hauteurs) : les feuilles de style du widget, l'ossature affichée à `width` px, une seule vue visible.
  async function withLayout(viewId, sheets, fn, width = 1200) {
    const styles = [];
    for (const href of ['../style.css'].concat(sheets)) {
      const style = document.createElement('style');
      style.textContent = await (await fetch(href, { cache: 'no-store' })).text();
      document.head.appendChild(style); styles.push(style);
    }
    const host = document.getElementById('app-dom'), before = host.getAttribute('style');
    host.style.cssText = `display:block;position:absolute;left:0;top:0;width:${width}px`;
    const views = Array.from(document.querySelectorAll('.view')), wasHidden = views.map(view => view.classList.contains('hidden'));
    views.forEach(view => view.classList.toggle('hidden', view.id !== viewId));
    try { await fn(); } finally {
      views.forEach((view, i) => view.classList.toggle('hidden', wasHidden[i]));
      if (before == null) host.removeAttribute('style'); else host.setAttribute('style', before);
      styles.forEach(style => style.remove());
    }
  }

  describe('Type de la ligne — Kanban Projets', function () {
    it('deux lignes de même nom = deux cartes distinguées par leur étiquette (Initiale / Prolongation) ; les autres cartes restent sans étiquette', async function () {
      await loadWithHomonyms();
      window.renderProjectsKanban();
      const cards = Array.from(document.querySelectorAll('#projects-kanban .project-card'));
      const innovx = cards.filter(card => card.querySelector('.project-acronym').firstChild.textContent === 'INNOVX');
      assertEqual(innovx.length, 2, 'la prolongation n\'est pas fusionnée avec la ligne initiale');
      assertDeepEqual(innovx.map(card => tagsIn(card)).sort(), [['Initiale'], ['Prolongation']]);
      assertEqual(document.querySelectorAll('#projects-kanban .type-tag').length, 2, 'seules ces deux lignes portent une étiquette');
      assertEqual(new Set(innovx.map(card => card.dataset.projectId)).size, 2, 'chaque carte ouvre sa propre ligne');
      await reloadPlain();
      window.renderProjectsKanban();
    });

    it('l\'étiquette reste sur la ligne de l\'acronyme : la carte ne grandit pas', async function () {
      await withLayout('view-projects', ['../kanban.css'], async () => {
        await reloadPlain();
        window.renderProjectsKanban();
        const cardOf = id => Array.from(document.querySelectorAll('#projects-kanban .project-card')).find(card => card.dataset.projectId === id);
        const before = cardOf('10').getBoundingClientRect().height;
        assertTrue(before > 0, 'carte mesurable : ' + before);
        await loadWithHomonyms();
        window.renderProjectsKanban();
        assertTrue(!!cardOf('10').querySelector('.type-tag'), 'la carte porte maintenant son étiquette');
        assertTrue(Math.abs(cardOf('10').getBoundingClientRect().height - before) < 1, `hauteur de carte inchangée (${before} → ${cardOf('10').getBoundingClientRect().height})`);
        assertTrue(Math.abs(cardOf(String(EXT)).getBoundingClientRect().height - before) < 1, 'la prolongation a la même hauteur');
        await reloadPlain();
        window.renderProjectsKanban();
      });
    });

    it('la recherche trouve par le type : « prolongation » ne garde que la prolongation, « innovx » garde les deux lignes, « innovx prolong » la prolongation', async function () {
      await loadWithHomonyms();
      const search = document.getElementById('filter-search');
      const shownIds = () => Array.from(document.querySelectorAll('#projects-kanban .project-card')).map(card => card.dataset.projectId).sort();
      try {
        search.value = 'innovx'; fire(search, 'input');
        assertDeepEqual(shownIds(), ['10', String(EXT)].sort());
        search.value = 'PROLONGATION'; fire(search, 'input');
        assertDeepEqual(shownIds(), [String(EXT)]);
        search.value = 'innovx prolong'; fire(search, 'input');
        assertDeepEqual(shownIds(), [String(EXT)]);
        search.value = 'initiale'; fire(search, 'input');
        assertDeepEqual(shownIds(), ['10']);
        search.value = 'zzz'; fire(search, 'input');
        assertDeepEqual(shownIds(), []);
      } finally {
        search.value = ''; fire(search, 'input');
        await reloadPlain();
        window.renderProjectsKanban();
      }
    });
  });

  describe('Type de la ligne — Administratif', function () {
    const adminState = () => loadWithHomonyms({ notification: true, convention: true });
    const identities = col => Array.from(document.querySelectorAll(`#${col} .admin-card-identity .project-acronym`)).filter(el => el.firstChild.textContent === 'INNOVX');

    it('notifications : les deux lignes INNOVX sont deux cartes, chacune avec son étiquette ; une carte sans homonyme n\'en a pas', async function () {
      await adminState();
      window.renderAdministratif();
      const innovx = identities('admin-col-notif');
      assertEqual(innovx.length, 2);
      assertDeepEqual(innovx.map(el => tagsIn(el)).sort(), [['Initiale'], ['Prolongation']]);
      assertEqual(document.querySelectorAll('#admin-col-notif .type-tag').length, 2);
      await reloadPlain(); window.renderAdministratif();
    });

    it('conventions : même règle sur les cartes de l\'onglet Conventions', async function () {
      await adminState();
      window.renderAdministratif();
      const innovx = identities('admin-col-conv');
      assertEqual(innovx.length, 2);
      assertDeepEqual(innovx.map(el => tagsIn(el)).sort(), [['Initiale'], ['Prolongation']]);
      await reloadPlain(); window.renderAdministratif();
    });

    it('« Étape suivante » sur la prolongation écrit sur SA ligne Notifications ; le message dit de laquelle il s\'agit (« INNOVX · Prolongation → … »)', async function () {
      await adminState();
      window.renderAdministratif();
      document.getElementById('toast').textContent = '';
      window.__TEST_CALLS__.length = 0;
      const button = document.querySelector(`#admin-col-notif [data-advance-notif="${EXT}"]`);
      assertTrue(!!button, 'la prolongation a son propre bouton');
      fireMouse(button, 'click');
      await wait(0);
      const call = window.__TEST_CALLS__.find(c => c.type === 'UpdateRecord' && c.table === 'Notifications');
      const motherNotif = window.CoreState.getTable('Notifications').find(n => n.Projet === 10), extNotif = window.CoreState.getTable('Notifications').find(n => n.Projet === EXT);
      assertTrue(!!call && Number(call.id) === extNotif.id && call.id !== motherNotif.id, 'la ligne Notifications de la prolongation, pas celle de la ligne initiale');
      assertIncludes(document.getElementById('toast').textContent, 'INNOVX · Prolongation →');
      await reloadPlain(); window.renderAdministratif();
    });

    it('la recherche trouve par le type', async function () {
      await adminState();
      const search = document.getElementById('admin-filter-search');
      const ids = () => Array.from(document.querySelectorAll('#admin-col-notif .admin-card')).map(card => card.dataset.projectId).filter(id => id === '10' || id === String(EXT)).sort();
      try {
        search.value = 'innovx'; fire(search, 'input');
        assertDeepEqual(ids(), ['10', String(EXT)].sort());
        search.value = 'prolong'; fire(search, 'input');
        assertDeepEqual(ids(), [String(EXT)]);
      } finally { search.value = ''; fire(search, 'input'); await reloadPlain(); window.renderAdministratif(); }
    });

    it('la recherche reste sur l\'acronyme (et le type) : le titre du projet n\'est pas cherché', async function () {
      await adminState();
      const search = document.getElementById('admin-filter-search');
      const count = () => document.querySelectorAll('#admin-col-notif .admin-card').length;
      try {
        search.value = 'instruction'; fire(search, 'input'); // « Projet Instruction » est le titre d'INNOVX
        assertEqual(count(), 0);
      } finally { search.value = ''; fire(search, 'input'); }
    });

    it('l\'étiquette reste sur la ligne de l\'acronyme : les cartes ne grandissent pas', async function () {
      await withLayout('view-administratif', ['../kanban.css', '../css/administratif.css', '../css/date-input.css'], async () => {
        const heightOf = (col, id) => document.querySelector(`#${col} .admin-card[data-project-id="${id}"]`).getBoundingClientRect().height;
        await reloadPlain(); window.renderAdministratif();
        const before = heightOf('admin-col-notif', '10');
        assertTrue(before > 0, 'carte mesurable : ' + before);
        await adminState(); window.renderAdministratif();
        assertTrue(!!document.querySelector('#admin-col-notif .admin-card[data-project-id="10"] .type-tag'));
        assertTrue(Math.abs(heightOf('admin-col-notif', '10') - before) < 1, `hauteur inchangée (${before} → ${heightOf('admin-col-notif', '10')})`);
        await reloadPlain(); window.renderAdministratif();
      });
    });
  });

  describe('Type de la ligne — Installation des fonds', function () {
    const installCards = () => Array.from(document.querySelectorAll('#install-zones .install-card')).filter(card => card.querySelector('.install-acronym').firstChild.textContent === 'INNOVX');
    const reset = () => { document.querySelectorAll('[data-install-lieu]:not(.is-on)').forEach(btn => btn.click()); };

    it('deux lignes INNOVX = deux cartes, chacune avec son étiquette ; chaque carte garde son propre sélecteur d\'étape (écrit sur sa ligne)', async function () {
      await loadWithHomonyms();
      window.renderInstallation(); reset();
      const cards = installCards();
      assertEqual(cards.length, 2, 'la prolongation n\'est pas fusionnée avec la ligne initiale');
      assertDeepEqual(cards.map(card => tagsIn(card)).sort(), [['Initiale'], ['Prolongation']]);
      assertEqual(document.querySelectorAll('#install-zones .type-tag').length, 2);
      const selects = cards.map(card => card.querySelector('[data-install-status]'));
      assertDeepEqual(selects.map(select => select.dataset.installStatus).sort(), ['10', String(EXT)].sort());
      assertTrue(selects.some(select => select.getAttribute('aria-label') === 'Étape de INNOVX · Prolongation'), 'le nom accessible dit de quelle ligne il s\'agit');
    });

    it('changer l\'étape de la prolongation écrit sur SA ligne ; le message dit « INNOVX · Prolongation → … »', async function () {
      await loadWithHomonyms();
      window.renderInstallation(); reset();
      document.getElementById('toast').textContent = '';
      window.__TEST_CALLS__.length = 0;
      const select = document.querySelector(`#install-zones [data-install-status="${EXT}"]`);
      select.value = Array.from(select.options).find(option => option.value && option.value !== select.value).value;
      fire(select, 'change');
      await wait(0);
      const write = window.__TEST_CALLS__.find(c => c.type === 'UpdateRecord' && c.table === 'Projets');
      assertTrue(!!write && write.id === EXT, 'la ligne de la prolongation, pas celle de la ligne initiale');
      assertIncludes(document.getElementById('toast').textContent, 'INNOVX · Prolongation →');
    });

    it('la recherche trouve par le type', async function () {
      await loadWithHomonyms();
      const search = document.getElementById('install-filter-search');
      const ids = () => Array.from(document.querySelectorAll('#install-zones .install-card [data-install-status]')).map(el => el.dataset.installStatus).filter(id => id === '10' || id === String(EXT)).sort();
      try {
        window.renderInstallation(); reset();
        search.value = 'innovx'; fire(search, 'input');
        assertDeepEqual(ids(), ['10', String(EXT)].sort());
        search.value = 'prolong'; fire(search, 'input');
        assertDeepEqual(ids(), [String(EXT)]);
      } finally { search.value = ''; fire(search, 'input'); }
    });

    it('l\'étiquette reste sur la ligne de l\'acronyme : les cartes ne grandissent pas', async function () {
      await withLayout('view-installation-fonds', ['../css/installation.css', '../kanban.css'], async () => {
        const heightOf = id => document.querySelector(`#install-zones [data-install-status="${id}"]`).closest('.install-card').getBoundingClientRect().height;
        await window.CoreGrist.loadAllTables().then(tables => Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data)));
        window.renderInstallation(); reset();
        const before = heightOf('10');
        assertTrue(before > 0, 'carte mesurable : ' + before);
        await loadWithHomonyms();
        window.renderInstallation(); reset();
        assertTrue(!!document.querySelector('#install-zones [data-install-status="10"]').closest('.install-card').querySelector('.type-tag'));
        assertTrue(Math.abs(heightOf('10') - before) < 1, `hauteur inchangée (${before} → ${heightOf('10')})`);
      });
    });
  });

  describe('Type de la ligne — To Do', function () {
    it('les deux lignes INNOVX sont deux tâches distinguées par leur étiquette (Notifications) ; les autres cartes n\'en ont pas', async function () {
      await loadWithHomonyms({ notification: true, convention: true });
      window.renderTodo();
      const select = document.getElementById('todo-view-select');
      select.value = 'all'; fire(select, 'change');
      const innovx = () => Array.from(document.querySelectorAll('#todo-panels .admin-card .project-acronym')).filter(el => el.firstChild.textContent === 'INNOVX');
      fireMouse(document.querySelector('[data-todo-tab="notif"]'), 'click');
      assertEqual(innovx().length, 2, 'notifications : une tâche par ligne');
      assertDeepEqual(innovx().map(el => tagsIn(el)).sort(), [['Initiale'], ['Prolongation']]);
      assertEqual(document.querySelectorAll('#todo-panels .type-tag').length, 2);
      assertEqual(new Set(innovx().map(el => el.closest('.admin-card').querySelector('[data-open-project]').dataset.openProject)).size, 2, 'chaque tâche ouvre sa propre ligne');
    });
  });

  describe('Type de la ligne — Dashboard', function () {
    const L = () => window.DashboardLogic, P = () => window.DashboardPage;
    const byId = id => document.getElementById(id);
    const list = () => byId('db-list');
    const click = el => fireMouse(el, 'click');
    const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
    const PROG = [{ id: 1, Programme: 'P' }];
    const proj = (id, acr, extra) => Object.assign({ id, Acronyme: acr, Projet: acr + ' (titre)', Programme: 1, Statut_operationnel_projet: 'en cours', Type_projet: 'Projet', c2026_M10_Fonctionnement: 100 }, extra);
    const columnar = rows => {
      const columns = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(key => key !== 'id')));
      const out = { id: rows.map(row => row.id) };
      columns.forEach(col => { out[col] = rows.map(row => (row[col] === undefined ? null : row[col])); });
      return out;
    };
    async function loadPage(projets) {
      window.__mockSetTable('Projets', columnar(projets));
      window.__mockSetTable('Programmes', columnar(PROG));
      window.__mockSetTable('Lignes_OPE', columnar([{ id: 1, N_OPE: 'OPE-R', totalCPConsomme: 0 }]));
      window.__mockSetTable('Depenses_OPE', columnar([]));
      window.__mockSetTable('_grist_Tables', { id: [1], tableId: ['Projets'] });
      window.__mockSetTable('_grist_Tables_column', { id: [], parentId: [], colId: [], type: [], widgetOptions: [], description: [] });
      await window.CoreGrist.loadColumnDescriptions();
      const tables = await window.CoreGrist.loadAllTables();
      Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
      P().resetState(); P().resetPrefsRow();
      P().state.engine = 'maison'; P().state.years = [2026];
      byId('view-dashboard').classList.remove('hidden');
      window.renderDashboard();
      await waitFor(() => P().state.expensesState === 'ready', 'dépenses lues');
      click(list().querySelector('.db-vhead')); // déplie le volet du programme
    }
    const unload = () => { byId('view-dashboard').classList.add('hidden'); P().resetState(); P().resetPrefsRow(); };
    const rows = () => Array.from(list().querySelectorAll('.db-prow:not(.db-kid)'));
    const SAME = () => [proj(1, 'INNOVX'), proj(2, 'INNOVX', { Type_projet: 'prolongation', Projet_Parent_le_cas_echeant_: 1, prolongation_DateCTOInitial: UTC(2026, 5, 18) }), proj(3, 'AUTRE')];

    it('le modèle porte le type : étiquette, nom avec son type, texte de recherche ; une ligne sans homonyme n\'a rien', function () {
      const dataset = L().buildDataset({ projets: SAME(), programmes: PROG, lignes: [], depenses: [] });
      const by = id => dataset.projects.find(project => project.id === id);
      assertDeepEqual([1, 2, 3].map(id => by(id).type.tag), ['Initiale', 'Prolongation', '']);
      assertEqual(by(2).label, 'INNOVX · Prolongation');
      assertEqual(by(3).label, 'AUTRE');
    });

    it('la recherche du Dashboard trouve par le type, ou par nom + type', function () {
      const dataset = L().buildDataset({ projets: SAME(), programmes: PROG, lignes: [], depenses: [] });
      const acronyms = search => L().compute(dataset, { years: [2026], search, reattrib: 'flat' }).groups.flatMap(group => group.projects.map(entry => entry.project.id)).sort();
      assertDeepEqual(acronyms('innovx'), [1, 2]);
      assertDeepEqual(acronyms('prolong'), [2]);
      assertDeepEqual(acronyms('innovx prolong'), [2]);
      assertDeepEqual(acronyms('initiale'), [1]);
      assertDeepEqual(acronyms('autre'), [3]);
    });

    it('à plat, deux lignes de même nom restent côte à côte, la ligne initiale d\'abord (quel que soit l\'ordre dans Grist)', function () {
      const projets = [proj(2, 'INNOVX', { Type_projet: 'prolongation' }), proj(3, 'AUTRE'), proj(1, 'INNOVX')];
      const dataset = L().buildDataset({ projets, programmes: PROG, lignes: [], depenses: [] });
      const model = L().compute(dataset, { years: [2026], reattrib: 'flat' });
      assertDeepEqual(model.groups[0].projects.map(entry => entry.project.id), [3, 1, 2]);
    });

    it('page, à plat : le badge de rôle dit le type (« prolongation » et non « réattribution », « initial » pour la ligne initiale), sans étiquette en double', async function () {
      await loadPage(SAME());
      try {
        click(list().querySelector('[data-db-reattrib="flat"]'));
        const [first, second] = rows().filter(row => row.querySelector('.db-acr').textContent === 'INNOVX');
        assertEqual(rows().length, 3);
        assertEqual(tagsIn(first).length, 0, 'le badge « initial » du mode À plat dit déjà que c\'est la ligne initiale : pas de seconde étiquette');
        assertIncludes(first.textContent, 'initial');
        assertEqual(tagsIn(second).length, 0, 'une seule mention du type sur la ligne liée (le badge de rôle)');
        assertIncludes(second.querySelector('.db-reat').textContent, 'prolongation');
        assertTrue(!/réattribution/i.test(second.querySelector('.db-acrline').textContent), 'ce n\'est pas une réattribution');
        assertTrue(second.querySelector('[data-db-status]').getAttribute('aria-label').includes('INNOVX · Prolongation'));
      } finally { unload(); }
    });

    it('page, regroupé : « + 1 prolongation » (et non « réattribution ») et la ligne dépliée s\'appelle « Prolongation »', async function () {
      await loadPage(SAME());
      try {
        const mother = rows().find(row => row.querySelector('.db-acr').textContent === 'INNOVX');
        const button = mother.querySelector('[data-db-kids]');
        assertEqual(button.textContent.replace(/\s+/g, ' ').trim(), '+ 1 prolongation');
        click(button);
        const kid = list().querySelector('.db-kid');
        assertEqual(kid.querySelector('.db-acr').textContent, 'Prolongation');
      } finally { unload(); }
    });

    it('page : les lignes de même nom sans lien de parenté se distinguent par leur étiquette (« À qualifier » si le type ne les distingue pas)', async function () {
      await loadPage([proj(1, 'JUMEAU'), proj(2, 'JUMEAU')]);
      try {
        const twins = rows();
        assertEqual(twins.length, 2, 'les deux lignes restent deux lignes');
        assertDeepEqual(twins.map(row => tagsIn(row).join()), ['À qualifier', 'À qualifier']);
      } finally { unload(); }
    });
  });

  describe('Type de la ligne — Instances (ordre du jour)', function () {
    const root = () => document.getElementById('instances-root');
    const q = sel => root().querySelector(sel);
    const qa = sel => Array.from(root().querySelectorAll(sel));
    const act = (name, attrs) => q(`[data-act="${name}"]` + Object.keys(attrs || {}).map(k => `[data-${k}="${attrs[k]}"]`).join(''));
    const click = (name, attrs) => { const el = act(name, attrs); if (!el) throw new Error(`Bouton introuvable : ${name}`); fireMouse(el, 'click'); };
    // Le point 2 (« INNOVX — jalon ») de la séance n°14 est relié à INNOVX (id 10) et à sa prolongation (id 900, même acronyme, même titre).
    const withExtension = () => window.__instancesTestSetup({
      tables: tables => { const mother = tables.Projets.find(p => p.id === 10); tables.Projets.push(Object.assign({}, mother, { id: 900, Type_projet: 'prolongation', Projet_Parent_le_cas_echeant_: 10 })); },
      rows: data => { data.Instance_Points.find(point => point.id === 2).Projets = ['L', 10, 900]; }
    });

    it('les deux lignes INNOVX reliées à un point sont deux étiquettes distinctes (« INNOVX », « INNOVX · Prolongation »)', async function () {
      await withExtension();
      click('step', { v: 'odj' });
      const tags = Array.from(q('.in-pt[data-pt="2"]').querySelectorAll('.in-tag.in-proj')).map(tag => tag.firstChild.textContent);
      assertDeepEqual(tags.sort(), ['INNOVX · Initiale', 'INNOVX · Prolongation']);
    });

    it('le menu « Relier un projet » distingue les deux lignes (étiquette) et la recherche du menu trouve par le type ; relier la prolongation écrit SON id', async function () {
      await withExtension();
      click('step', { v: 'odj' });
      click('menu', { v: 'proj:1' });
      const items = qa('.in-menu .in-mi').filter(item => item.querySelector('.in-mi-main span').firstChild.textContent === 'INNOVX');
      assertEqual(items.length, 2, 'les deux lignes sont proposées');
      assertDeepEqual(items.map(item => Array.from(item.querySelectorAll('.in-type-tag')).map(tag => tag.textContent).join()).sort(), ['Initiale', 'Prolongation']);
      const extensionItem = items.find(item => item.dataset.v === '900');
      assertTrue(!!extensionItem, 'chaque entrée vise sa propre ligne');
      assertTrue(extensionItem.dataset.ft.includes('prolongation'), 'le texte filtré contient le type');
      click('pt-proj', { id: 1, v: 900 });
      const writes = window.__TEST_CALLS__.filter(c => c.type === 'UpdateRecord' && c.table === 'Instance_Points' && c.id === 1 && 'Projets' in c.fields);
      assertDeepEqual(writes[writes.length - 1].fields.Projets, ['L', 900]);
    });

    it('le menu garde la ligne initiale avant sa prolongation (à nom égal)', async function () {
      await withExtension();
      click('step', { v: 'odj' });
      click('menu', { v: 'proj:1' });
      const ids = qa('.in-menu .in-mi').map(item => item.dataset.v).filter(id => id === '10' || id === '900');
      assertDeepEqual(ids, ['10', '900']);
    });
  });

  describe('Type de la ligne — modale projet (doute « prolongation / réattribution ? »)', function () {
    const modal = () => document.getElementById('cp-project-modal');
    const note = () => modal().querySelector('#cp-homonyms');
    const typeValue = () => modal().querySelector('#cp-Type_projet').value;
    const typeIn = (field, value) => { const el = modal().querySelector(`#cp-${field}`); setValue(el, value); fire(el, 'input'); };

    it('création : aucun homonyme = aucune note (aucune place prise) ; un nom déjà pris la fait apparaître, avec les lignes existantes', async function () {
      await loadWithHomonyms();
      window.ProjectModal.open();
      assertTrue(note().hidden, 'rien à signaler au départ');
      typeIn('Acronyme', 'NOUVEAU'); typeIn('Projet', 'Un projet tout neuf');
      assertTrue(note().hidden, 'aucun homonyme');
      typeIn('Acronyme', 'innovx');
      assertFalse(note().hidden, 'même acronyme (sans casse) qu\'une ligne existante');
      assertIncludes(note().textContent, 'Des lignes portent déjà ce nom');
      assertIncludes(note().textContent, '(Projet)');
      assertIncludes(note().textContent, '(Prolongation)');
      assertEqual(note().querySelectorAll('[data-homonym-type]').length, 2, 'prolongation / réattribution en un clic');
      typeIn('Acronyme', 'NOUVEAU');
      assertTrue(note().hidden, 'le nom change : la note disparaît');
    });

    it('« C\'est une prolongation » règle le type de la ligne (le choix reste libre et annulable) et la note devient une simple information', async function () {
      await loadWithHomonyms();
      window.ProjectModal.open();
      typeIn('Acronyme', 'INNOVX');
      assertEqual(typeValue(), 'Projet');
      note().querySelector('[data-homonym-type="prolongation"]').click();
      assertEqual(typeValue(), 'prolongation');
      assertEqual(modal().querySelector('#cp-Type_projet').parentElement.querySelector('.cp-chip.active').textContent, 'Prolongation', 'la puce suit');
      assertFalse(note().hidden);
      assertIncludes(note().textContent, 'Cette ligne est une prolongation : ce n\'est pas un doublon.');
      assertEqual(note().querySelectorAll('[data-homonym-type]').length, 0, 'plus de bouton : le doute est levé');
      modal().querySelector('.cp-chip[data-value="reattribution"]').click();
      assertIncludes(note().textContent, 'une réattribution');
    });

    it('édition d\'une ligne : elle ne se compte pas elle-même ; sa prolongation, si', async function () {
      const { mother, extension } = await loadWithHomonyms();
      window.ProjectModal.open(mother);
      assertFalse(note().hidden, 'INNOVX a une prolongation du même nom');
      assertIncludes(note().textContent, '(Prolongation)');
      assertFalse(note().textContent.includes('(Projet)'), 'la ligne ouverte n\'est pas citée comme homonyme d\'elle-même');
      modal().remove();
      window.ProjectModal.open(extension);
      assertIncludes(note().textContent, '(Projet)');
      assertIncludes(note().textContent, 'Cette ligne est une prolongation');
    });

    it('un projet sans homonyme s\'ouvre sans note', async function () {
      await loadWithHomonyms();
      window.ProjectModal.open(window.CoreState.getTable('Projets').find(p => p.Acronyme === 'NOTIFY'));
      assertTrue(note().hidden);
    });
  });

  describe('Type de la ligne — Rédaction et Annuaire', function () {
    const byId = id => document.getElementById(id);

    it('Rédaction : le fil d\'ariane dit quelle ligne est ouverte (« INNOVX · Prolongation »)', async function () {
      await loadWithHomonyms({ notification: true });
      window.renderAdministratif();
      window.PageRedaction.reset(); window.PageRedaction.forgetTable(); window.PageRedaction.setTable('Projets');
      try {
        fireMouse(document.querySelector(`#admin-col-notif .admin-card[data-project-id="${EXT}"] [data-redact-notif]`), 'click');
        assertEqual(byId('redaction-project').textContent, 'INNOVX · Prolongation');
        try { await window.PageRedaction.opening; } catch (err) { /* pas de widget à imbriquer dans ce test */ }
      } finally {
        window.PageRedaction.reset(); window.PageRedaction.forgetTable();
        byId('view-administratif').classList.remove('hidden'); byId('view-redaction').classList.add('hidden');
      }
    });

    it('Annuaire : les projets d\'une personne sont listés avec leur type (deux lignes de même nom ne se confondent pas)', async function () {
      await loadWithHomonyms();
      const person = window.CoreState.getTable('Annuaire')[0];
      window.CoreState.getTable('Projets').forEach(project => { project.Porteur_1 = person.id; });
      window.AnnuaireTesting.resetState(); window.AnnuaireTesting.resetPrefsRow();
      const view = byId('view-annuaire'); view.classList.remove('hidden');
      try {
        window.renderAnnuaire();
        fireMouse(Array.from(document.querySelectorAll('#annu-content .annu-name[data-id]')).find(el => Number(el.dataset.id) === person.id), 'click');
        const chips = Array.from(document.querySelectorAll('#annu-drawer-root .annu-pj')).map(chip => chip.textContent);
        assertTrue(chips.includes('INNOVX · Initiale') && chips.includes('INNOVX · Prolongation'), 'les deux lignes sont distinguées : ' + chips.join(' | '));
      } finally { view.classList.add('hidden'); window.AnnuaireTesting.resetState(); }
    });
  });
})();
