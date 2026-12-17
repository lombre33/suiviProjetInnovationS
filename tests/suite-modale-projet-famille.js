/**
 * Non-regression suite : l'onglet « Réattribution / Prolongation » de la fiche projet — 17/12/2026.
 *
 * Antoine (17/12) : « que se passe-t-il quand un projet a plusieurs fils ? […] peux-tu prévoir un onglet dédié réattribution/prolongation dans la modale projet ? », puis, sur la maquette :
 * « si réattribution -> ajout financier donc nouveau montant à afficher ; si prolongation afficher la date de fin initiale et la nouvelle ».
 *
 * Règles générales (pas seulement le cas signalé) :
 *   1. la famille d'un projet (CoreProjectFamily.build) est l'arbre qui part du projet le plus haut de la chaîne des parents, quelle que soit la ligne depuis laquelle on la regarde ; une chaîne qui boucle,
 *      un parent disparu ou une fiche pas encore créée (id -1, jamais 0 = « sans parent ») ne font jamais une exception ni une ligne en double ;
 *   2. le « nouveau montant » = le budget du projet initial + celui de CHAQUE réattribution de la famille — et rien d'autre : une prolongation ou un arrêt n'ajoutent jamais ; sans réattribution, aucun total ;
 *   3. une prolongation montre la fin de financement de son parent puis la sienne ; les autres lignes la leur seule ;
 *   4. l'onglet est le DERNIER de la fiche, le champ « Projet parent » y vit (plus dans Général, qui n'en garde qu'un résumé), sa pastille dit le nombre de suites ou un « ! » orange si le parent manque ;
 *   5. la ligne de la fiche ouverte montre ce que la fiche contient À CET INSTANT ; « + Prolongation / + Réattribution / + Arrêt » ouvre une création déjà rattachée, sans rien écrire avant « Créer le projet » ;
 *   6. quitter la fiche pour une autre ne perd jamais une saisie : des modifications non enregistrées sont dites, avec « Abandonner et continuer » / « Rester ici » ;
 *   7. l'onglet ne lit que : il n'écrit jamais les colonnes copiées (prolongation_numeroDecisionInitial, prolongation_DateCTOInitial, Reattribution_montant) ; un parent manquant bloque la création
 *      (et mène à l'onglet) mais jamais la modification.
 */
(function () {
  'use strict';

  const PF = () => window.CoreProjectFamily;
  const PARENT = 'Projet_Parent_le_cas_echeant_';
  const day = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const iso = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const row = (id, extra = {}) => Object.assign({ id, Acronyme: `P${id}`, Projet: `Projet ${id}`, Type_projet: 'Projet', [PARENT]: 0 }, extra);
  const cur = value => window.CoreUtils.formatCurrency(value);

  // Une famille : INNOVX (initial, 100 000, fin 15/06/2025) ; CONVENTIX et FINANCX (réattributions, 40 000 puis 10 000, FINANCX est une réattribution de CONVENTIX) ; COURSIX (arrêt, 5 000) ;
  // NOTIFY (prolongation, fin 15/06/2026) et SIGNEX (prolongation de la prolongation, fin 15/06/2027) ; INCONNUX n'est de la famille de personne.
  const family = () => [
    row(10, { Acronyme: 'INNOVX', c2026_M10_Fonctionnement: 100000, Date_limite_financement: day(2025, 6, 15), prolongation_numeroDecisionInitial: '20240601_1' }),
    row(12, { Acronyme: 'CONVENTIX', Type_projet: 'reattribution', [PARENT]: 10, c2026_M10_Fonctionnement: 40000, Date_limite_financement: day(2025, 12, 31) }),
    row(13, { Acronyme: 'FINANCX', Type_projet: 'reattribution', [PARENT]: 12, c2026_M10_Fonctionnement: 10000 }),
    row(14, { Acronyme: 'COURSIX', Type_projet: 'Arret', [PARENT]: 10, c2026_M10_Fonctionnement: 5000 }),
    row(11, { Acronyme: 'NOTIFY', Type_projet: 'prolongation', [PARENT]: 10, Date_limite_financement: day(2026, 6, 15) }),
    row(16, { Acronyme: 'SIGNEX', Type_projet: 'Prolongation', [PARENT]: 11, Date_limite_financement: day(2027, 6, 15) }),
    row(15, { Acronyme: 'INCONNUX' })
  ];
  const byName = (view, name) => view.lines.find(line => line.name === name);

  describe('Famille d\'un projet — les règles (CoreProjectFamily)', function () {
    it('la famille part du projet le plus haut, quelle que soit la fiche d\'où on la regarde ; chaque ligne une seule fois, le projet initial d\'abord', function () {
      const pool = family(), expected = ['INNOVX', 'CONVENTIX', 'FINANCX', 'COURSIX', 'NOTIFY', 'SIGNEX'];
      [10, 12, 13, 14, 11, 16].forEach(id => {
        const view = PF().build({ pool, self: pool.find(item => item.id === id) });
        assertEqual(view.rootId, 10, `fiche ${id} : le projet initial`);
        assertDeepEqual(view.lines.map(line => line.name), expected, `fiche ${id} : l'arbre`);
        assertEqual(view.others, 5, `fiche ${id} : cinq suites`);
        assertDeepEqual(view.lines.filter(line => line.current).map(line => line.id), [id], `fiche ${id} : seule sa ligne est « Cette fiche »`);
      });
      assertDeepEqual(PF().build({ pool, self: pool.find(item => item.id === 13) }).lines.map(line => line.depth), [0, 1, 2, 1, 1, 2], 'la profondeur suit la chaîne des parents');
      const alone = PF().build({ pool, self: pool.find(item => item.id === 15) });
      assertEqual(alone.lines.length, 1); assertEqual(alone.others, 0); assertEqual(alone.reattribution, null);
    });

    it('« nouveau montant » = projet initial + CHAQUE réattribution, jamais une prolongation ni un arrêt ; sans réattribution, aucun total (balayage des sortes de suite)', function () {
      const view = PF().build({ pool: family(), self: family()[0] });
      assertDeepEqual(view.reattribution, { count: 2, base: 100000, added: 50000, total: 150000 }, 'les deux réattributions (40 000 + 10 000) s\'ajoutent, l\'arrêt (5 000) non');
      assertEqual(byName(view, 'COURSIX').added, false, 'un arrêt n\'ajoute rien');
      assertEqual(byName(view, 'CONVENTIX').added, true);
      assertEqual(byName(view, 'INNOVX').added, false, 'le projet initial n\'est pas un ajout');
      ['reattribution', 'prolongation', 'Arret', 'Arrêt', 'Projet', 'Ingenierie_creation', 'myphd+'].forEach(type => {
        const pool = [row(1, { c2026_M10_Fonctionnement: 1000 }), row(2, { Type_projet: type, [PARENT]: 1, c2026_M10_Fonctionnement: 7 })];
        const one = PF().build({ pool, self: pool[0] });
        const isReattribution = type === 'reattribution';
        assertEqual(!!one.reattribution, isReattribution, `« ${type} » : total ${isReattribution ? 'donné' : 'absent'}`);
        if (isReattribution) assertEqual(one.reattribution.total, 1007, '1 000 + 7');
      });
      const pool = [row(1, { c2026_M10_Fonctionnement: 1000 }), row(2, { Type_projet: 'prolongation', [PARENT]: 1, c2026_M10_Fonctionnement: 500 }), row(3, { Type_projet: 'Arret', [PARENT]: 1, c2026_M10_Fonctionnement: 300 })];
      assertEqual(PF().build({ pool, self: pool[0] }).reattribution, null, 'prolongation + arrêt : aucun nouveau montant (rien ne dit qu\'ils ajoutent un financement)');
    });

    it('le budget d\'une ligne = la somme de ses montants saisis (toutes masses, toutes années, toutes OPE) ; une ligne sans montant vaut 0', function () {
      assertEqual(PF().rowBudget(row(1, { c2026_M10_Fonctionnement: 100, c2027_M20_Investissement: 20, c2025_M30_Personnel: 3, c2030_M00_Sans_masse: 4 })), 127);
      assertEqual(PF().rowBudget(row(1)), 0);
      assertEqual(PF().rowBudget(null), 0);
    });

    it('une prolongation montre la fin de son parent puis la sienne (jamais celle du projet initial pour la prolongation d\'une prolongation) ; les autres lignes la leur seule', function () {
      const view = PF().build({ pool: family(), self: family()[0] });
      const notify = byName(view, 'NOTIFY'), signex = byName(view, 'SIGNEX');
      assertEqual(notify.endFrom, iso(2025, 6, 15)); assertEqual(notify.endTo, iso(2026, 6, 15));
      assertEqual(signex.endFrom, iso(2026, 6, 15), 'la prolongation de NOTIFY prolonge la fin de NOTIFY'); assertEqual(signex.endTo, iso(2027, 6, 15));
      ['INNOVX', 'CONVENTIX', 'FINANCX', 'COURSIX'].forEach(name => assertEqual(byName(view, name).endFrom, '', `${name} : pas de « fin avant »`));
      assertEqual(byName(view, 'INNOVX').endTo, iso(2025, 6, 15));
      assertEqual(byName(view, 'FINANCX').endTo, '', 'sans date saisie : vide (jamais inventée)');
      assertEqual(PF().frDate(iso(2025, 6, 15)), '15/06/2025'); assertEqual(PF().frDate(''), '');
      assertEqual(PF().isoDate(day(2025, 6, 15)), iso(2025, 6, 15), 'une date de Grist (secondes) ou déjà en texte');
    });

    it('la décision d\'une ligne : le n° de la décision d\'instance reliée, à défaut le texte déjà saisi ; la date de l\'instance rattachée ; rien n\'est inventé', function () {
      const decisions = [{ id: 5, Decisions_associes: '20250307_2' }];
      assertDeepEqual(PF().decisionOf(row(1, { numero_decision: 5, Instance_ratache_date: day(2025, 3, 7) }), decisions), { number: '20250307_2', date: iso(2025, 3, 7) });
      assertDeepEqual(PF().decisionOf(row(1, { prolongation_numeroDecisionInitial: '20240601_1', prolongation_DateCTOInitial: day(2024, 6, 1) }), decisions), { number: '20240601_1', date: iso(2024, 6, 1) });
      assertDeepEqual(PF().decisionOf(row(1, { numero_decision: 99 }), decisions), { number: '', date: '' }, 'décision reliée introuvable : vide');
    });

    it('la fiche ouverte : ce qu\'elle contient à cet instant (Type, parent, date, budget), une création prend l\'id -1 (jamais 0), le projet initial peut ne pas la connaître', function () {
      const pool = family();
      const fresh = PF().build({ pool, self: row(0, { Acronyme: 'NEUF', Type_projet: 'prolongation', [PARENT]: 10, Date_limite_financement: iso(2028, 1, 31) }), selfBudget: 321 });
      assertEqual(fresh.selfId, -1); assertEqual(fresh.isNew, true); assertEqual(fresh.rootId, 10);
      const line = byName(fresh, 'NEUF');
      assertTrue(!!line && line.current && line.isNew && line.depth === 1, 'sa ligne est « Nouvelle », sous son parent');
      assertEqual(line.budget, 321); assertEqual(line.endFrom, iso(2025, 6, 15)); assertEqual(line.endTo, iso(2028, 1, 31));
      assertEqual(fresh.lines.filter(item => item.id === -1).length, 1);
      // la fiche d'une réattribution dont on change le Type en cours de saisie : plus un ajout
      const edit = PF().build({ pool, self: Object.assign({}, pool[1], { Type_projet: 'Projet' }) });
      assertEqual(byName(edit, 'CONVENTIX').added, false); assertEqual(edit.reattribution.added, 10000, 'seule FINANCX reste une réattribution');
      // sans parent choisi : la fiche est seule
      assertEqual(PF().build({ pool, self: row(0, { Type_projet: 'prolongation' }) }).others, 0);
    });

    it('jamais d\'exception ni de ligne en double : chaîne qui boucle, parent à elle-même, parent disparu', function () {
      const loop = [row(1, { [PARENT]: 2 }), row(2, { [PARENT]: 1, Type_projet: 'prolongation' })];
      const looped = PF().build({ pool: loop, self: loop[0] });
      assertEqual(new Set(looped.lines.map(line => line.id)).size, looped.lines.length, 'chaque ligne une fois');
      assertTrue(looped.lines.length >= 1 && looped.lines.length <= 2);
      assertEqual(PF().build({ pool: [row(1, { [PARENT]: 1 })], self: row(1, { [PARENT]: 1 }) }).parentState, 'self');
      const lost = PF().build({ pool: [row(1, { [PARENT]: 99 })], self: row(1, { [PARENT]: 99 }) });
      assertEqual(lost.parentState, 'missing'); assertEqual(lost.lines.length, 1);
      assertEqual(PF().build({ pool: [], self: row(0) }).lines.length, 1, 'aucune table : la fiche seule');
      assertEqual(PF().build({}).lines.length, 1);
    });
  });

  // --- La fiche projet -----------------------------------------------------------------------------------------------------------------------------------------------------------------
  const modalEl = () => document.getElementById('cp-project-modal');
  const refInput = key => modalEl().querySelector(`[data-ref="${key}"]`);
  const panelOf = el => el.closest('[data-cp-panel]').dataset.cpPanel;
  const tabs = () => Array.from(modalEl().querySelectorAll('.cp-tabbar [data-cp-tab]')).map(b => ({ key: b.dataset.cpTab, label: b.textContent.replace(/\d+$|!$/, '').trim() }));
  const badge = () => modalEl().querySelector('[data-cp-tab="suites"] .cp-tab-count');
  const body = () => modalEl().querySelector('[data-cp-fam-body]');
  const famRow = id => body().querySelector(`tr[data-fam-row="${id}"]`);
  const cell = (id, cls) => famRow(id).querySelector(cls).textContent.replace(/\s+/g, ' ').trim();
  const summary = () => modalEl().querySelector('[data-cp-parent-summary]');
  const typeChips = () => Array.from(modalEl().querySelector('#cp-Type_projet').closest('.cp-field').querySelectorAll('.cp-chip-row button'));
  const chooseType = value => { const chip = typeChips().find(button => button.dataset.value === value); assertTrue(!!chip, `puce « ${value} » introuvable`); chip.click(); };
  const closeModal = () => { const m = modalEl(); if (m) m.classList.add('cp-hidden'); };
  const writes = () => window.__TEST_CALLS__.filter(call => call.table === 'Projets' && (call.type === 'AddRecord' || call.type === 'UpdateRecord'));
  const toColumns = rows => {
    const cols = {};
    rows.forEach(r => Object.keys(r).forEach(k => { cols[k] = []; }));
    Object.keys(cols).forEach(k => { cols[k] = rows.map(r => (r[k] === undefined ? null : r[k])); });
    return cols;
  };
  // Les projets de la maquette (INNOVX, CONVENTIX, FINANCX…) deviennent la famille ci-dessus : mêmes id que les fixtures de base (10 à 16), colonnes de montants et de dates en plus.
  async function loadFamily(mutate) {
    const base = await window.CoreGrist.loadAllTables();
    const wanted = family();
    const merged = base.Projets.map(project => Object.assign({}, project, { [PARENT]: 0, Date_limite_financement: null, prolongation_numeroDecisionInitial: '' }, wanted.find(item => item.id === project.id) || {}));
    const projets = typeof mutate === 'function' ? mutate(merged) || merged : merged;
    window.__mockSetTable('Projets', toColumns(projets));
    const tables = await window.CoreGrist.loadAllTables();
    Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
    return tables;
  }
  const record = (tables, acronyme) => tables.Projets.find(project => project.Acronyme === acronyme);
  const open = (tables, acronyme, options) => window.ProjectModal.open(record(tables, acronyme), options);

  function pickRef(key, query, matchText) {
    const input = refInput(key);
    setValue(input, query);
    fire(input, 'input');
    const list = Array.from(input.parentElement.querySelector('.cp-ref-list').querySelectorAll('button'));
    const button = list.find(b => b.textContent === matchText);
    assertTrue(!!button, `aucune option « ${matchText} » pour ${key} : ${list.map(b => b.textContent).join(' | ')}`);
    button.click();
  }

  describe('Fiche projet — onglet « Réattribution / Prolongation » : place, parent, pastille', function () {
    it('l\'onglet est le DERNIER, avec le libellé d\'Antoine ; le champ « Projet parent » y vit, plus dans Général', async function () {
      const tables = await loadFamily();
      open(tables, 'NOTIFY');
      const all = tabs();
      assertEqual(all[all.length - 1].key, 'suites'); assertEqual(all[all.length - 1].label, 'Réattribution / Prolongation');
      assertEqual(panelOf(refInput(PARENT)), 'suites', 'le champ est dans le dernier onglet');
      assertTrue(Array.from(modalEl().querySelectorAll('[data-cp-panel="general"] [data-ref]')).every(el => el.dataset.ref !== PARENT), 'plus rien de tel dans Général');
      closeModal();
    });

    it('Général n\'en garde qu\'un résumé, pour les trois Types qui exigent un parent seulement ; « Modifier » / « Choisir » mène au champ du dernier onglet', async function () {
      const tables = await loadFamily();
      open(tables, 'INNOVX');
      assertTrue(summary().classList.contains('cp-hidden'), 'un projet ordinaire : pas de résumé');
      assertEqual(panelOf(summary()), 'general');
      ['reattribution', 'prolongation', 'Arret'].forEach(type => { chooseType(type); assertFalse(summary().classList.contains('cp-hidden'), `« ${type} » : résumé affiché`); });
      chooseType('Projet');
      assertTrue(summary().classList.contains('cp-hidden'));
      closeModal();
      open(tables, 'NOTIFY');
      assertIncludes(summary().textContent, 'INNOVX'); assertIncludes(summary().textContent, 'Modifier');
      summary().querySelector('[data-cp-parent-edit]').click();
      assertEqual(modalEl().dataset.activeTab, 'suites', 'le bouton mène à l\'onglet');
      closeModal();
      open(tables, 'INNOVX');
      chooseType('prolongation');
      assertIncludes(summary().textContent, 'Projet parent à renseigner'); assertIncludes(summary().textContent, 'Choisir');
      assertTrue(!!summary().querySelector('.cp-ps-todo'), 'dit en orange');
      closeModal();
    });

    it('pastille de l\'onglet : le nombre de suites (bleu), un « ! » orange tant que le parent manque, rien sans suite', async function () {
      const tables = await loadFamily();
      open(tables, 'INNOVX');
      assertFalse(badge().hidden); assertEqual(badge().textContent, '5'); assertFalse(badge().classList.contains('is-warn'));
      closeModal();
      open(tables, 'SIGNEX');
      assertEqual(badge().textContent, '5', 'la même famille vue d\'une suite');
      closeModal();
      open(tables, 'INCONNUX');
      assertTrue(badge().hidden, 'un projet sans suite : pas de pastille');
      chooseType('prolongation');
      assertFalse(badge().hidden); assertEqual(badge().textContent, '!'); assertTrue(badge().classList.contains('is-warn'), 'parent manquant : « ! » orange');
      assertIncludes(badge().getAttribute('aria-label'), 'Projet parent');
      pickRef(PARENT, 'INNOVX', 'INNOVX');
      assertEqual(badge().textContent, '6', 'une fois le parent choisi : la famille d\'INNOVX (cinq suites) et cette fiche en plus');
      assertFalse(badge().classList.contains('is-warn'));
      closeModal();
    });

    it('un Type sans parent : le champ est caché mais le parent déjà enregistré reste lu (la colonne n\'est pas touchée)', async function () {
      const tables = await loadFamily();
      open(tables, 'NOTIFY');
      chooseType('Projet');
      assertTrue(refInput(PARENT).closest('.cp-field').classList.contains('cp-hidden'));
      assertEqual(modalEl().dataset.activeTab, 'general');
      closeModal();
    });
  });

  describe('Fiche projet — onglet « Réattribution / Prolongation » : le tableau', function () {
    it('l\'arbre : une ligne par fiche de la famille, le projet initial d\'abord, « Cette fiche » sur la fiche ouverte, chaque suite avec son étiquette de Type', async function () {
      const tables = await loadFamily();
      open(tables, 'NOTIFY', { tab: 'suites' });
      const names = Array.from(body().querySelectorAll('tbody tr .cp-fam-name')).map(td => td.textContent.replace(/\s+/g, ' ').trim());
      assertEqual(names.length, 6);
      assertTrue(/^Initiale INNOVX/.test(names[0]), names[0]);
      assertTrue(/Réattribution CONVENTIX/.test(names[1]) && /Réattribution FINANCX/.test(names[2]) && /Arrêt COURSIX/.test(names[3]), names.join(' | '));
      assertTrue(/Prolongation NOTIFY Cette fiche/.test(names[4]) && /Prolongation SIGNEX/.test(names[5]), names.join(' | '));
      assertEqual(body().querySelectorAll('.cp-fam-here').length, 1, 'une seule ligne « Cette fiche »');
      assertTrue(famRow(11).classList.contains('is-current'));
      assertTrue(!!famRow(12).querySelector('[data-fam-open="12"]'), 'les autres lignes sont des liens vers leur fiche');
      assertFalse(!!famRow(11).querySelector('[data-fam-open]'), 'la ligne de la fiche ouverte n\'est pas un lien');
      closeModal();
    });

    it('réattribution : son montant s\'affiche « + montant » et le NOUVEAU MONTANT (initial + réattributions) est dit une fois, sous le tableau ; l\'arrêt n\'ajoute rien', async function () {
      const tables = await loadFamily();
      open(tables, 'INNOVX', { tab: 'suites' });
      assertEqual(cell(10, '.cp-fam-amt'), cur(100000), 'le projet initial : son budget');
      assertEqual(cell(12, '.cp-fam-amt'), `+ ${cur(40000)}`); assertEqual(cell(13, '.cp-fam-amt'), `+ ${cur(10000)}`);
      assertEqual(cell(14, '.cp-fam-amt'), cur(5000), 'un arrêt : son budget, sans « + »');
      assertEqual(cell(11, '.cp-fam-amt'), '—', 'sans montant saisi : un tiret, jamais 0 inventé');
      const total = modalEl().querySelectorAll('.cp-fam-total');
      assertEqual(total.length, 1, 'dit une seule fois');
      assertEqual(total[0].querySelector('b').textContent, cur(150000)); assertIncludes(total[0].textContent, 'Nouveau montant');
      closeModal();
      // sans réattribution : aucun total
      const bare = await loadFamily(rows => rows.map(r => (r.Type_projet === 'reattribution' ? Object.assign({}, r, { Type_projet: 'prolongation' }) : r)));
      open(bare, 'INNOVX', { tab: 'suites' });
      assertEqual(modalEl().querySelectorAll('.cp-fam-total').length, 0, 'aucune réattribution : aucun nouveau montant');
      closeModal();
    });

    it('prolongation : la fin de son parent puis la sienne (une flèche) ; les autres lignes la leur ; une date manquante est un tiret', async function () {
      const tables = await loadFamily();
      open(tables, 'INNOVX', { tab: 'suites' });
      assertEqual(cell(11, '.cp-fam-end'), '15/06/2025 → 15/06/2026'); assertEqual(cell(16, '.cp-fam-end'), '15/06/2026 → 15/06/2027');
      assertEqual(cell(10, '.cp-fam-end'), '15/06/2025'); assertEqual(cell(12, '.cp-fam-end'), '31/12/2025'); assertEqual(cell(13, '.cp-fam-end'), '—');
      closeModal();
      const noParentDate = await loadFamily(rows => rows.map(r => (r.id === 10 ? Object.assign({}, r, { Date_limite_financement: null }) : r)));
      open(noParentDate, 'INNOVX', { tab: 'suites' });
      assertEqual(cell(11, '.cp-fam-end'), '— → 15/06/2026', 'le parent n\'a pas de date : un tiret, rien d\'inventé');
      closeModal();
    });

    it('la décision est lue (n° et date), jamais écrite ; un tableau sans suite dit « Pas encore de prolongation ni de réattribution »', async function () {
      const tables = await loadFamily();
      open(tables, 'INNOVX', { tab: 'suites' });
      assertIncludes(cell(10, '.cp-fam-dec'), '20240601_1');
      closeModal();
      open(tables, 'INCONNUX', { tab: 'suites' });
      assertEqual(body().querySelectorAll('table').length, 0); assertIncludes(body().textContent, 'Pas encore de prolongation ni de réattribution.');
      closeModal();
    });

    it('la ligne de la fiche suit ce qu\'elle contient : date, budget et Type saisis dans les autres onglets se voient au retour sur l\'onglet', async function () {
      const tables = await loadFamily();
      open(tables, 'NOTIFY');
      setValue(modalEl().querySelector('#cp-Date_limite_financement'), '2026-09-30'); fire(modalEl().querySelector('#cp-Date_limite_financement'), 'input');
      const fin = modalEl().querySelector('[data-fin="c2026_M10_Fonctionnement"]');
      setValue(fin, '2500'); fire(fin, 'input');
      modalEl().querySelector('[data-cp-tab="suites"]').click();
      assertEqual(cell(11, '.cp-fam-end'), '15/06/2025 → 30/09/2026', 'la nouvelle fin saisie');
      assertEqual(cell(11, '.cp-fam-amt'), cur(2500), 'le budget saisi');
      chooseType('reattribution');
      assertEqual(cell(11, '.cp-fam-amt'), `+ ${cur(2500)}`, 'devenue réattribution : un ajout');
      assertEqual(modalEl().querySelector('.cp-fam-total b').textContent, cur(100000 + 40000 + 10000 + 2500), 'le nouveau montant suit');
      closeModal();
    });

    it('une création : sa ligne est « Nouvelle » sous le parent choisi ; sans parent choisi, le tableau invite à choisir (jamais une page vide)', async function () {
      await loadFamily();
      window.ProjectModal.open();
      modalEl().querySelector('[data-cp-tab="suites"]').click();
      assertIncludes(body().textContent, 'Pas encore de prolongation ni de réattribution.');
      chooseType('prolongation');
      assertIncludes(body().textContent, 'Choisissez le projet parent');
      pickRef(PARENT, 'INNOVX', 'INNOVX');
      assertEqual(body().querySelectorAll('.cp-fam-here')[0].textContent, 'Nouvelle');
      assertTrue(body().querySelector('tr.is-new') !== null, 'ligne bleue (une création)');
      assertTrue(modalEl().querySelector('[data-cp-fam-add]').classList.contains('cp-hidden'), 'les boutons « + » n\'existent que sur une fiche enregistrée');
      closeModal();
    });

    it('balayage : chaque Type × fiche enregistrée ou nouvelle, aucun « undefined », « NaN » ni « [object » dans l\'onglet ; aucun parent choisi = aucune exception', async function () {
      const tables = await loadFamily();
      ['Projet', 'Ingenierie_creation', 'Ingenierie_renouvellement', 'reattribution', 'prolongation', 'myphd+', 'Arret'].forEach(type => {
        [false, true].forEach(created => {
          if (created) window.ProjectModal.open(); else open(tables, 'INNOVX');
          chooseType(type);
          modalEl().querySelector('[data-cp-tab="suites"]').click();
          const shown = modalEl().querySelector('[data-cp-panel="suites"]').textContent + summary().textContent + badge().textContent;
          assertFalse(/undefined|NaN|\[object/.test(shown), `${type} ${created ? 'nouvelle' : 'enregistrée'} : ${shown}`);
          closeModal();
        });
      });
    });
  });

  describe('Fiche projet — onglet « Réattribution / Prolongation » : suites, garde-fou, écriture', function () {
    it('« + Prolongation » ouvre la création d\'une prolongation rattachée à la fiche (acronyme, titre, programme et parent repris) ; RIEN n\'est écrit avant « Créer le projet »', async function () {
      const tables = await loadFamily(), mother = record(tables, 'INNOVX');
      open(tables, 'INNOVX', { tab: 'suites' });
      window.__TEST_CALLS__.length = 0;
      modalEl().querySelector('[data-cp-fam-add-kind="prolongation"]').click();
      assertEqual(modalEl().dataset.mode, 'create', 'une création');
      assertEqual(modalEl().querySelector('#cp-Type_projet').value, 'prolongation');
      assertEqual(modalEl().querySelector('#cp-Acronyme').value, 'INNOVX'); assertEqual(modalEl().querySelector('#cp-Projet').value, mother.Projet);
      assertEqual(refInput(PARENT).dataset.id, String(mother.id)); assertEqual(refInput('Programme').dataset.id, String(mother.Programme));
      assertFalse(refInput(PARENT).closest('.cp-field').classList.contains('cp-hidden'), 'le champ parent est affiché');
      assertEqual(writes().length, 0, 'rien n\'est écrit à l\'ouverture');
      assertEqual(badge().textContent, '6', 'la famille est celle d\'INNOVX : ses cinq suites et la nouvelle');
      closeModal();
    });

    it('chaque bouton « + » met son Type : prolongation, réattribution, arrêt ; une suite créée s\'écrit avec son Type, son parent et ni décision ni montant copiés', async function () {
      const tables = await loadFamily(), motherId = record(tables, 'INNOVX').id;
      const wanted = { prolongation: 'prolongation', reattribution: 'reattribution', arret: 'Arret' };
      for (const kind of Object.keys(wanted)) {
        open(tables, 'INNOVX', { tab: 'suites' });
        modalEl().querySelector(`[data-cp-fam-add-kind="${kind}"]`).click();
        assertEqual(modalEl().querySelector('#cp-Type_projet').value, wanted[kind], `+ ${kind}`);
        assertEqual(refInput(PARENT).dataset.id, String(motherId));
        closeModal();
      }
      open(tables, 'INNOVX', { tab: 'suites' });
      modalEl().querySelector('[data-cp-fam-add-kind="reattribution"]').click();
      setValue(modalEl().querySelector('#cp-Description_rapide_projet'), 'Réattribution de test');
      pickRef('Porteur_1', 'Alice', 'Alice Martin'); pickRef('VP_porteur_signataire_notif', 'Bob', 'Bob Durand'); pickRef('Accompagnateur', 'Bob', 'Bob Durand');
      pickRef('Instance_ratachee', 'Comité', 'Comité innovation#3 - 2026-03-15');
      setValue(modalEl().querySelector('#cp-Date_limite_financement'), '2027-01-15');
      modalEl().querySelector('.cp-chip-row [data-value="Creation de ligne"]').click();
      const fin = modalEl().querySelector('[data-fin="c2026_M10_Fonctionnement"]');
      setValue(fin, '12000'); fire(fin, 'input');
      window.__TEST_CALLS__.length = 0;
      await modalEl().querySelector('[data-cp-save]').onclick();
      assertEqual(modalEl().querySelector('#cp-project-error').textContent, '', modalEl().querySelector('#cp-project-error').textContent);
      const add = writes().find(call => call.type === 'AddRecord');
      assertTrue(!!add, 'la suite est créée');
      assertEqual(add.fields.Type_projet, 'reattribution'); assertEqual(add.fields[PARENT], motherId); assertEqual(add.fields.Acronyme, 'INNOVX');
      ['prolongation_numeroDecisionInitial', 'prolongation_DateCTOInitial', 'Reattribution_montant'].forEach(col => assertFalse(col in add.fields, `la colonne ${col} n'est jamais écrite`));
      closeModal();
    });

    it('rien n\'est écrit dans les colonnes copiées en enregistrant une prolongation ou une réattribution déjà là', async function () {
      const tables = await loadFamily();
      const COPIED = ['prolongation_numeroDecisionInitial', 'prolongation_DateCTOInitial', 'Reattribution_montant'];
      for (const acronyme of ['NOTIFY', 'CONVENTIX', 'COURSIX']) {
        // Sans saisie : « Enregistrer » n'écrit que l'écart avec l'ouverture (audit E1), donc rien du tout dans Projets ; l'onglet n'ajoute aucune écriture.
        open(tables, acronyme, { tab: 'suites' });
        window.__TEST_CALLS__.length = 0;
        await modalEl().querySelector('[data-cp-save]').onclick();
        assertEqual(writes().length, 0, `${acronyme} : une fiche ouverte puis enregistrée telle quelle n'écrit rien`);
        closeModal();
        // Avec une saisie anodine : seule cette colonne part, jamais une colonne copiée, et le parent reste celui de Grist.
        open(tables, acronyme, { tab: 'suites' });
        setValue(modalEl().querySelector('#cp-Description_rapide_projet'), `Description revue pour ${acronyme}`); fire(modalEl().querySelector('#cp-Description_rapide_projet'), 'input');
        window.__TEST_CALLS__.length = 0;
        await modalEl().querySelector('[data-cp-save]').onclick();
        const update = writes().find(call => call.type === 'UpdateRecord');
        assertTrue(!!update, `${acronyme} : enregistré`);
        assertEqual(update.fields.Description_rapide_projet, `Description revue pour ${acronyme}`, `${acronyme} : la saisie part`);
        COPIED.forEach(col => assertFalse(col in update.fields, `${acronyme} : ${col} jamais écrite`));
        assertTrue(!(PARENT in update.fields) || update.fields[PARENT] === record(tables, acronyme)[PARENT], `${acronyme} : le parent est conservé`);
        closeModal();
      }
    });

    it('les boutons « + » ne se déclenchent pas dans le vide : sur une fiche propre ils ouvrent tout de suite, sur une fiche modifiée ils demandent', async function () {
      const tables = await loadFamily();
      open(tables, 'INNOVX', { tab: 'suites' });
      modalEl().querySelector('[data-cp-fam-add-kind="arret"]').click();
      assertEqual(modalEl().dataset.mode, 'create', 'fiche propre : aucune question');
      closeModal();
      open(tables, 'INNOVX', { tab: 'suites' });
      const bar = modalEl().querySelector('[data-cp-fam-confirm]');
      assertTrue(bar.classList.contains('cp-hidden'), 'aucun message au départ');
      setValue(modalEl().querySelector('#cp-Projet'), 'Titre modifié à la main'); fire(modalEl().querySelector('#cp-Projet'), 'input');
      modalEl().querySelector('[data-cp-fam-add-kind="arret"]').click();
      assertEqual(modalEl().dataset.mode, 'edit', 'la fiche reste ouverte'); assertFalse(bar.classList.contains('cp-hidden'), 'la question est posée');
      assertIncludes(bar.textContent, 'non enregistrées'); assertEqual(modalEl().querySelector('#cp-Projet').value, 'Titre modifié à la main', 'la saisie est intacte');
      modalEl().querySelector('[data-cp-fam-stay]').click();
      assertTrue(bar.classList.contains('cp-hidden'), '« Rester ici » referme la question'); assertEqual(modalEl().dataset.mode, 'edit');
      modalEl().querySelector('[data-cp-fam-add-kind="arret"]').click();
      modalEl().querySelector('[data-cp-fam-go]').click();
      assertEqual(modalEl().dataset.mode, 'create', '« Abandonner et continuer » ouvre la suite');
      closeModal();
    });

    it('cliquer le nom d\'une suite ouvre SA fiche, sur le même onglet ; sur une fiche modifiée la même question est posée', async function () {
      const tables = await loadFamily();
      open(tables, 'INNOVX', { tab: 'suites' });
      famRow(11).querySelector('[data-fam-open]').click();
      assertEqual(String(modalEl()._projectRecord.id), '11'); assertEqual(modalEl().dataset.activeTab, 'suites'); assertEqual(modalEl().querySelector('#cp-Acronyme').value, 'NOTIFY');
      assertTrue(famRow(11).classList.contains('is-current'), 'la famille est la même, vue de la nouvelle fiche');
      setValue(modalEl().querySelector('#cp-Acronyme'), 'NOTIFY2'); fire(modalEl().querySelector('#cp-Acronyme'), 'input');
      famRow(10).querySelector('[data-fam-open]').click();
      assertEqual(String(modalEl()._projectRecord.id), '11', 'rien n\'a changé de fiche');
      assertFalse(modalEl().querySelector('[data-cp-fam-confirm]').classList.contains('cp-hidden'));
      modalEl().querySelector('[data-cp-fam-go]').click();
      assertEqual(String(modalEl()._projectRecord.id), '10');
      closeModal();
    });

    it('création : un parent manquant refuse « Créer » (le message le nomme, rien n\'est écrit) ; modification : jamais refusé, dit en orange', async function () {
      const tables = await loadFamily();
      window.ProjectModal.open();
      chooseType('prolongation');
      await modalEl().querySelector('[data-cp-save]').onclick();
      assertIncludes(modalEl().querySelector('#cp-project-error').textContent, 'Projet parent');
      assertEqual(modalEl().dataset.activeTab, 'general', 'plusieurs champs manquent : on va au premier onglet qui en a un (Général)');
      closeModal();
      const lone = await loadFamily(rows => rows.map(r => (r.id === 11 ? Object.assign({}, r, { [PARENT]: 0 }) : r)));
      open(lone, 'NOTIFY');
      setValue(modalEl().querySelector('#cp-Description_rapide_projet'), 'Description revue'); fire(modalEl().querySelector('#cp-Description_rapide_projet'), 'input');
      window.__TEST_CALLS__.length = 0;
      await modalEl().querySelector('[data-cp-save]').onclick();
      assertEqual(modalEl().querySelector('#cp-project-error').textContent, '', 'jamais de rouge en modification');
      assertIncludes(modalEl().querySelector('#cp-project-warning').textContent, 'Projet parent');
      assertEqual(writes().length, 1, 'l\'enregistrement part');
      closeModal();
    });

    it('l\'ordre des constats suit celui des onglets : seul le parent manque = on arrive sur l\'onglet « Réattribution / Prolongation »', async function () {
      const tables = await loadFamily();
      open(tables, 'NOTIFY');
      // une création presque complète, sauf le parent
      closeModal();
      window.ProjectModal.open();
      setValue(modalEl().querySelector('#cp-Projet'), 'Suite sans parent'); setValue(modalEl().querySelector('#cp-Acronyme'), 'SSP');
      pickRef('Programme', 'Programme A', 'Programme A');
      setValue(modalEl().querySelector('#cp-Description_rapide_projet'), 'Description');
      pickRef('Porteur_1', 'Alice', 'Alice Martin'); pickRef('VP_porteur_signataire_notif', 'Bob', 'Bob Durand'); pickRef('Accompagnateur', 'Bob', 'Bob Durand');
      pickRef('Instance_ratachee', 'Comité', 'Comité innovation#3 - 2026-03-15');
      setValue(modalEl().querySelector('#cp-Date_limite_financement'), '2027-01-15');
      modalEl().querySelector('.cp-chip-row [data-value="Creation de ligne"]').click();
      const fin = modalEl().querySelector('[data-fin="c2026_M10_Fonctionnement"]');
      setValue(fin, '1000'); fire(fin, 'input');
      chooseType('reattribution');
      window.__TEST_CALLS__.length = 0;
      await modalEl().querySelector('[data-cp-save]').onclick();
      assertEqual(modalEl().querySelector('#cp-project-error').textContent, 'Champs obligatoires manquants : Projet parent.');
      assertEqual(modalEl().dataset.activeTab, 'suites'); assertEqual(writes().length, 0, 'rien n\'est écrit');
      closeModal();
    });

    it('un brouillon rouvert sur l\'onglet « Réattribution / Prolongation » y revient, parent compris', async function () {
      const tables = await loadFamily(), parentId = record(tables, 'INNOVX').id;
      const donnees = JSON.stringify({ v: 1, tab: 'suites', fields: { Programme: 1, Projet: 'Ma suite', Acronyme: 'MS', Type_projet: 'prolongation', [PARENT]: parentId }, opes: [], details: {}, conv: {} });
      window.ProjectModal.open(null, { draft: { id: 1, Cle: 'k', donnees } });
      assertEqual(modalEl().dataset.activeTab, 'suites'); assertEqual(refInput(PARENT).dataset.id, String(parentId));
      assertEqual(badge().textContent, '6', 'les cinq suites d\'INNOVX et la nouvelle');
      closeModal();
    });
  });
}());
