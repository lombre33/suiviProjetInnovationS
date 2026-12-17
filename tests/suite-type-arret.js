/**
 * Non-regression suite : la valeur « Arret » du Type de projet — 15/12/2026.
 *
 * Antoine (15/12) : « dans la colonne type projet j'ai rajouté la valeur possible « Arret » qui est forcément un projet fils dans le cas de l'arrêt d'un projet. »
 *
 * Règles générales (pas seulement le cas signalé) :
 *   1. « Arret » (ou « Arrêt », quelle que soit la casse) a son étiquette « Arrêt » partout, se cherche avec le nom (« arret », « arrêt »), et ses libellés ne divergent pas de l'outil d'import ;
 *   2. c'est un projet FILS : il exige un parent (`CoreProjectType.needsParent`, comme prolongation et réattribution) mais n'est PAS une ligne « dérivée » (`isDerived`) : aucune règle de calcul
 *      (compléments de montant, regroupement du Dashboard, compte des OPE) ne lui est inventée, le Type ne change aucun montant ;
 *   3. un Arrêt sans projet parent est une anomalie, sur les lignes du Contrôle de gestion et de l'import, avec les mêmes boutons qui écrivent (jamais une fenêtre) ; l'audit de structure le compte aussi ;
 *   4. la modale projet propose la puce « Arrêt » (écrite avec la graphie du Choice de Grist), montre le champ « Projet parent » pour ces trois Types seulement, l'exige à la création
 *      et ne fait que le signaler en orange à la modification ; pour les autres Types, la colonne n'est ni affichée ni écrite.
 */
(function () {
  'use strict';

  const T = () => window.CoreProjectType;
  const PC = () => window.ParentCheck;
  const K = () => window.__cgKit;
  const CG = () => window.ControlGestionPage;
  const PARENT = 'Projet_Parent_le_cas_echeant_';
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const norm = text => K().norm(text);
  const row = (id, extra = {}) => Object.assign({ id, Acronyme: `P${id}`, Projet: `Projet ${id}`, Type_projet: 'Projet', [PARENT]: 0 }, extra);

  describe('Type « Arrêt » — le module commun (CoreProjectType)', function () {
    it('« Arret » et « Arrêt » ont le même libellé, quelle que soit la casse ; une autre valeur inconnue reste telle quelle', function () {
      ['Arret', 'arret', 'ARRET', 'Arrêt', 'arrêt', ' Arret '].forEach(value => assertEqual(T().label(value), 'Arrêt', `« ${value} »`));
      assertEqual(T().label('valeur ajoutée'), 'valeur ajoutée');
      assertEqual(window.ImportHistoriqueLogic.typeTag('Arret'), 'Arrêt', 'l\'outil d\'import dit le même mot');
      assertEqual(window.ImportHistoriqueLogic.typeTag('Arrêt'), 'Arrêt');
      assertTrue(window.ImportHistoriqueLogic.DEFAULT_TYPE_CHOICES.includes('Arret'), 'la liste de repli de l\'import connaît la valeur');
    });

    it('balayage : exiger un parent = prolongation, réattribution, arrêt (tous les autres Types non) ; « dérivée » = prolongation et réattribution seulement', function () {
      const wanted = { '': [false, false], 'Projet': [false, false], 'Ingenierie_creation': [false, false], 'Ingenierie_renouvellement': [false, false], 'myphd+': [false, false], 'valeur ajoutée': [false, false],
        'prolongation': [true, true], 'Prolongation': [true, true], 'reattribution': [true, true], 'Arret': [true, false], 'Arrêt': [true, false], 'ARRET': [true, false] };
      Object.keys(wanted).forEach(type => {
        assertEqual(T().needsParent(type), wanted[type][0], `needsParent « ${type} »`);
        assertEqual(T().isDerived(type), wanted[type][1], `isDerived « ${type} »`);
        assertEqual(PC().orphans([row(1, { Type_projet: type }), row(2)]).some(item => item.id === 1), wanted[type][0], `anomalie « ${type} »`);
      });
      assertTrue(T().NEEDS_PARENT.includes('arret') && !T().DERIVED.includes('arret'), 'la liste dit la même chose');
    });

    it('l\'étiquette « Arrêt » s\'affiche à côté du nom (jamais celle d\'une prolongation), avec une bulle qui dit « projet fils » ; une recherche par le type le trouve', function () {
      const pool = [row(1, { Acronyme: 'ALPHA', Projet: 'Alpha' }), row(2, { Acronyme: 'ALPHA-STOP', Projet: 'Alpha : arrêt', Type_projet: 'Arret', [PARENT]: 1 }), row(3, { Acronyme: 'BETA', Projet: 'Beta', Type_projet: 'Prolongation', [PARENT]: 1 })];
      const info = T().describe(pool[1], pool);
      assertEqual(info.tag, 'Arrêt'); assertEqual(info.kind, 'typed', 'un projet fils à part entière, pas une ligne « dérivée » du Dashboard'); assertEqual(info.derived, false);
      assertTrue(/fils/.test(info.title), info.title);
      assertTrue(/is-typed/.test(T().tagHtml(pool[1], pool)) && /Arrêt/.test(T().tagHtml(pool[1], pool)), T().tagHtml(pool[1], pool));
      assertEqual(T().tagOf(pool[2], pool), 'Prolongation', 'la prolongation garde son étiquette');
      ['arret', 'arrêt', 'Arrêt', 'arr', 'ALPHA arret'].forEach(query => assertTrue(T().matches(pool[1], query, pool), `la recherche « ${query} » trouve l'arrêt`));
      assertFalse(T().matches(pool[0], 'arret', pool) && T().matches(pool[2], 'arret', pool), 'une autre ligne n\'est pas trouvée par son type');
      assertEqual(T().compare(pool[0], pool[1]) < 0, true, 'à nom égal, la ligne initiale d\'abord');
    });

    it('même avec un parent, l\'Arrêt n\'est jamais lu comme une réattribution par le Dashboard : aucun regroupement ni complément de montant ne lui est appliqué', function () {
      const DL = window.DashboardLogic;
      assertTrue(!!DL, 'le Dashboard est chargé');
      const pool = [row(1, { Acronyme: 'ALPHA', Projet: 'Alpha' }), row(2, { Acronyme: 'ALPHA-STOP', Projet: 'Alpha : arrêt', Type_projet: 'Arret', [PARENT]: 1 })];
      const kids = pool.map(item => T().describe(item, pool).kind);
      assertDeepEqual(kids, ['', 'typed'], 'jamais « derived » : c\'est ce qui déclenche le regroupement des réattributions sous leur mère');
    });
  });

  // Un projet « Omega » arrêté : une ligne de Type Arret, sans parent ; (avec `initial`) sa ligne initiale existe.
  const omegaTables = extra => {
    const k = K(), initial = extra && extra.initial;
    const projets = k.PROJETS().concat([k.proj(30, 'Projet Oméga', { Type_projet: 'Arret', Ligne_OPE: ['L', 30], Programme: 2 })]).concat(initial ? [k.proj(31, 'Projet Oméga', { Programme: 2 })] : []);
    return {
      Projets: projets,
      Lignes_OPE: k.withAmounts().concat([k.lg(30, 'OPE-OMEGA-1')]),
      Import_Financements: k.ROWS().concat([k.exp(90, 'Projet Oméga', 'OPE-OMEGA-1', 'InnovationS', { Programme: 'SAT' })])
    };
  };
  const refreshOn = () => window.addEventListener('project-created', window.SuiviApp.refreshAfterProjectSaved);
  const refreshOff = () => window.removeEventListener('project-created', window.SuiviApp.refreshAfterProjectSaved);
  const projetWrites = from => window.__TEST_CALLS__.slice(from).filter(call => /^(AddRecord|UpdateRecord)$/.test(call.type) && call.table === 'Projets');
  const toastText = () => { const el = document.querySelector('[data-pc-toast]'); return el ? norm(el.textContent) : ''; };
  const montants = () => { K().click(K().byId('cg-root').querySelector('[data-cg-view="montants"]')); const all = K().byId('cg-root').querySelector('[data-cg-pgall]'); if (all && /déplier/.test(all.textContent)) K().click(all); };
  const omegaRow = () => Array.from(K().byId('cg-tbl').querySelectorAll('tr.cg-main')).find(r => { const unit = CG().state.model.units.find(item => item.id === r.getAttribute('data-cg-row')); return unit && unit.projects.some(project => project.acronyme === 'Projet Oméga'); });
  const openOmega = () => { const r = omegaRow(); if (r.getAttribute('aria-expanded') !== 'true') K().click(r); return r.nextElementSibling; };
  const unload = () => { window.ParentCheckUI._reset(); K().unloadPage(); };

  describe('Type « Arrêt » — sans projet parent : anomalie sur les lignes, boutons qui écrivent', function () {
    it('Contrôle de gestion, Montants : la pastille « Sans parent » et le détail disent « Arrêt », avec « Créer le projet initial » et « Rattacher à… » (aucun « Ouvrir »)', async function () {
      await K().loadPage(omegaTables(), { schema: true });
      montants();
      assertDeepEqual(PC().orphans(window.CoreState.getTable('Projets')).map(item => item.id), [30], 'garde-fou : l\'Arrêt est le seul projet sans parent du jeu');
      const r = omegaRow();
      assertTrue(!!r && !!r.querySelector('.pc-flag'), 'la pastille est sur la ligne de l\'Arrêt');
      assertEqual(CG().state.model.counts['sans-parent'], 1, 'comptée dans « Anomalies »');
      const detail = openOmega(), text = norm(detail.textContent);
      assertTrue(/Sans projet parent · Arrêt : aucun projet parent n'est renseigné, ni créé/.test(text), 'le constat dit « Arrêt » : ' + text.slice(0, 300));
      assertEqual(norm(detail.querySelector('[data-pc-create]').textContent), 'Créer le projet initial');
      assertEqual(norm(detail.querySelector('[data-pc-pick]').textContent), 'Rattacher à…');
      assertTrue(!/Ouvrir/.test(norm(detail.querySelector('.pc-acts').textContent)), 'le correctif écrit : jamais « Ouvrir »');
      unload();
    });

    it('« Rattacher à X » (la ligne initiale de même nom existe) : le parent s\'écrit tout de suite, le Type « Arret » n\'est PAS touché, un lot annulable garde l\'avant', async function () {
      await K().loadPage(omegaTables({ initial: true }), { schema: true });
      montants();
      const detail = openOmega(), from = window.__TEST_CALLS__.length;
      assertFalse(!!detail.querySelector('[data-pc-create]'), 'la ligne initiale existe : « Créer » n\'est pas proposé');
      const button = detail.querySelector('[data-pc-attach]');
      assertEqual(norm(button.textContent), 'Rattacher à Projet Oméga');
      refreshOn();
      K().click(button);
      await waitFor(() => /^✓/.test(toastText()), 'l\'avis ✓ : ' + toastText(), 10000);
      await sleep(300);
      refreshOff();
      const writes = projetWrites(from);
      assertDeepEqual(writes.map(call => [call.type, call.id, call.fields]), [['UpdateRecord', 30, { [PARENT]: 31 }]], 'une seule écriture : le parent, rien d\'autre');
      assertTrue(window.__TEST_CALLS__.slice(from).some(call => call.table === 'Import_Journal'), 'le lot est au journal (annulable)');
      assertEqual(K().byId('cg-root').querySelectorAll('.pc-flag').length, 0, 'plus d\'anomalie');
      assertEqual(window.CoreState.getTable('Projets').find(item => item.id === 30).Type_projet, 'Arret', 'le Type reste « Arret »');
      document.querySelector('[data-pc-toast] [data-pc-close]')?.click();
      unload();
    });

    it('« Créer le projet initial » : le projet est créé (Type Projet) et l\'Arrêt le désigne comme parent ; l\'avis le dit', async function () {
      await K().loadPage(omegaTables(), { schema: true });
      montants();
      const detail = openOmega(), from = window.__TEST_CALLS__.length;
      refreshOn();
      K().click(detail.querySelector('[data-pc-create]'));
      await waitFor(() => /^✓/.test(toastText()), 'l\'avis ✓ : ' + toastText(), 10000);
      await sleep(300);
      refreshOff();
      const writes = projetWrites(from), add = writes.find(call => call.type === 'AddRecord'), update = writes.find(call => call.type === 'UpdateRecord');
      assertEqual(add.fields.Type_projet, 'Projet'); assertEqual(add.fields.Acronyme, 'Projet Oméga');
      assertDeepEqual([update.id, update.fields[PARENT]], [30, add.id]);
      assertTrue(/Projet initial « Projet Oméga » créé et 1 ligne rattachée/.test(toastText()), toastText());
      assertEqual(window.CoreState.getTable('Projets').find(item => item.id === 30).Type_projet, 'Arret');
      document.querySelector('[data-pc-toast] [data-pc-close]')?.click();
      unload();
    });

    it('un Arrêt et une prolongation de même nom sans parent : chacun reste lui-même, et un Arrêt n\'est jamais proposé comme ligne initiale', function () {
      const pool = [row(1, { Acronyme: 'OMEGA', Projet: 'Omega', Type_projet: 'Arret' }), row(2, { Acronyme: 'OMEGA', Projet: 'Omega', Type_projet: 'prolongation' }), row(3, { Acronyme: 'OMEGA', Projet: 'Omega' })];
      const orphans = PC().orphans(pool);
      orphans.forEach(item => assertDeepEqual(item.initials.map(other => other.id), [3], `les initiales de #${item.id} : la ligne de Type Projet seulement`));
      assertEqual(orphans.find(item => item.id === 1).typeLabel, 'Arrêt');
      assertTrue(/Arrêt sans projet parent/.test(PC().note(orphans.find(item => item.id === 1)).replace(/<[^>]+>/g, '')), 'la phrase isolée dit « Arrêt sans projet parent »');
      const plan = PC().plan(pool, { ids: [1], parentId: 3 }, (table, fields) => fields);
      assertTrue(!plan.error && plan.phase2.length === 1, 'le rattachement est planifié');
    });
  });

  // --- La modale projet -------------------------------------------------------------------------------------------------------------------------------------------------------
  const modalEl = () => document.getElementById('cp-project-modal');
  const refInput = key => modalEl().querySelector(`[data-ref="${key}"]`);
  const parentWrap = () => refInput(PARENT).closest('.cp-field');
  const parentShown = () => !parentWrap().classList.contains('cp-hidden');
  const typeSelect = () => modalEl().querySelector('#cp-Type_projet');
  const chips = () => Array.from(modalEl().querySelectorAll('.cp-chip-row [data-type-chip], #cp-Type_projet ~ .cp-chip-row [data-value]'));
  const typeChips = () => Array.from(typeSelect().closest('.cp-field').querySelectorAll('.cp-chip-row button'));
  const chooseType = value => { const chip = typeChips().find(button => button.dataset.value === value); assertTrue(!!chip, `puce « ${value} » introuvable parmi ${typeChips().map(button => button.dataset.value).join(', ')}`); chip.click(); };
  function pickRef(key, query, matchText) {
    const input = refInput(key);
    setValue(input, query);
    fire(input, 'input');
    const button = Array.from(input.parentElement.querySelector('.cp-ref-list').querySelectorAll('button')).find(b => b.textContent === matchText);
    assertTrue(!!button, `aucune option "${matchText}" pour ${key} : ${Array.from(input.parentElement.querySelector('.cp-ref-list').querySelectorAll('button')).map(b => b.textContent).join(' | ')}`);
    button.click();
  }
  const optionsOf = key => { const input = refInput(key); setValue(input, ''); fire(input, 'input'); input.dispatchEvent(new Event('focus')); return Array.from(input.parentElement.querySelector('.cp-ref-list').querySelectorAll('button')).map(b => b.textContent); };
  const toColumns = rows => {
    const cols = {};
    rows.forEach(r => Object.keys(r).forEach(k => { cols[k] = []; }));
    Object.keys(cols).forEach(k => { cols[k] = rows.map(r => (r[k] === undefined ? null : r[k])); });
    return cols;
  };
  // Comme dans le vrai Grist, Projets porte la colonne « Projet parent » (les fixtures de base ne l'ont pas).
  async function loadState() {
    const base = await window.CoreGrist.loadAllTables();
    window.__mockSetTable('Projets', toColumns(base.Projets.map(project => Object.assign({}, project, { [PARENT]: 0 }))));
    const tables = await window.CoreGrist.loadAllTables();
    Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
    return tables;
  }
  async function fillMinimalValidProject() {
    window.ProjectModal.open();
    pickRef('Programme', 'Programme A', 'Programme A');
    setValue(modalEl().querySelector('#cp-Projet'), 'Mon arrêt de projet');
    setValue(modalEl().querySelector('#cp-Acronyme'), 'MAP');
    setValue(modalEl().querySelector('#cp-Description_rapide_projet'), 'Description du projet de test');
    pickRef('Porteur_1', 'Alice', 'Alice Martin');
    pickRef('VP_porteur_signataire_notif', 'Bob', 'Bob Durand');
    pickRef('Accompagnateur', 'Bob', 'Bob Durand');
    pickRef('Instance_ratachee', 'Comité', 'Comité innovation#3 - 2026-03-15');
    setValue(modalEl().querySelector('#cp-Date_limite_financement'), '2027-01-15');
    modalEl().querySelector('.cp-chip-row [data-value="Creation de ligne"]').click();
    const fin = modalEl().querySelector('[data-fin="c2026_M10_Fonctionnement"]');
    setValue(fin, '1000');
    fire(fin, 'input');
  }
  const save = () => modalEl().querySelector('[data-cp-save]').onclick();
  const errorText = () => modalEl().querySelector('#cp-project-error').textContent;
  const warningText = () => modalEl().querySelector('#cp-project-warning').textContent;
  const writes = () => window.__TEST_CALLS__.filter(call => call.table === 'Projets' && (call.type === 'AddRecord' || call.type === 'UpdateRecord'));
  const closeModal = () => { const m = modalEl(); if (m) { m.classList.add('cp-hidden'); } };

  describe('Type « Arrêt » — la modale projet', function () {
    it('la puce « Arrêt » existe (valeur « Arret ») ; si le Choice de Grist l\'écrit autrement, c\'est sa graphie qui est écrite ; une valeur de plus du Choice a sa puce', async function () {
      await loadState();
      window.ProjectModal.open();
      const stock = typeChips().map(button => [button.dataset.value, button.textContent]);
      assertTrue(stock.some(([value, label]) => value === 'Arret' && label === 'Arrêt'), JSON.stringify(stock));
      closeModal();
      const original = window.CoreGrist.columnChoices;
      window.CoreGrist.columnChoices = (table, col) => (table === 'Projets' && col === 'Type_projet' ? ['Projet', 'Ingenierie_creation', 'Ingenierie_renouvellement', 'reattribution', 'prolongation', 'myphd+', 'Arrêt', 'Nouveau type'] : original.call(window.CoreGrist, table, col));
      try {
        window.ProjectModal.open();
        const real = typeChips().map(button => [button.dataset.value, button.textContent]);
        assertTrue(real.some(([value, label]) => value === 'Arrêt' && label === 'Arrêt'), 'la graphie de Grist : ' + JSON.stringify(real));
        assertFalse(real.some(([value]) => value === 'Arret'), 'pas de doublon « Arret » + « Arrêt »');
        assertTrue(real.some(([value, label]) => value === 'Nouveau type' && label === 'Nouveau type'), 'une valeur ajoutée dans Grist a sa puce : ' + JSON.stringify(real));
      } finally { window.CoreGrist.columnChoices = original; closeModal(); }
    });

    it('« Projet parent » : affiché pour prolongation, réattribution et arrêt seulement, jamais pour les autres Types ; revenir à « Projet » le cache', async function () {
      await loadState();
      window.ProjectModal.open();
      assertFalse(parentShown(), 'Type Projet (défaut) : caché');
      const shown = {};
      ['Ingenierie_creation', 'Ingenierie_renouvellement', 'myphd+', 'reattribution', 'prolongation', 'Arret', 'Projet'].forEach(value => { chooseType(value); shown[value] = parentShown(); });
      assertDeepEqual(shown, { 'Ingenierie_creation': false, 'Ingenierie_renouvellement': false, 'myphd+': false, 'reattribution': true, 'prolongation': true, 'Arret': true, 'Projet': false });
      closeModal();
    });

    it('création : un Arrêt sans projet parent est refusé (le message le nomme, aucune écriture) ; avec un parent, il s\'écrit avec son Type et son parent', async function () {
      const tables = await loadState(), parentId = tables.Projets.find(p => p.Acronyme === 'CONVENTIX').id;
      await fillMinimalValidProject();
      chooseType('Arret');
      await save();
      assertIncludes(errorText(), 'Champs obligatoires manquants : Projet parent.');
      assertEqual(writes().length, 0, 'rien n\'est écrit');
      window.__TEST_CALLS__.length = 0;
      pickRef(PARENT, 'CONVENTIX', 'CONVENTIX');
      await save();
      assertEqual(errorText(), '', 'plus de refus : ' + errorText());
      const add = writes().find(call => call.type === 'AddRecord');
      assertTrue(!!add, 'le projet est créé');
      assertEqual(add.fields.Type_projet, 'Arret');
      assertEqual(add.fields[PARENT], parentId, 'le parent choisi (CONVENTIX) est écrit');
    });

    it('création d\'un projet ordinaire : aucun parent exigé, la colonne n\'est pas écrite ; même règle pour une prolongation (parent exigé)', async function () {
      await loadState();
      await fillMinimalValidProject();
      await save();
      assertEqual(errorText(), '', 'un projet ordinaire n\'a besoin d\'aucun parent : ' + errorText());
      const add = writes().find(call => call.type === 'AddRecord');
      assertTrue(!!add && !(PARENT in add.fields), 'la colonne « Projet parent » n\'est pas écrite pour un projet ordinaire : ' + JSON.stringify(add && add.fields[PARENT]));
      window.__TEST_CALLS__.length = 0;
      await fillMinimalValidProject();
      chooseType('prolongation');
      await save();
      assertIncludes(errorText(), 'Projet parent');
      assertEqual(writes().length, 0);
    });

    it('modification : un Arrêt sans parent n\'empêche rien (bandeau orange), l\'enregistrement part ; un projet ordinaire garde son parent tel quel (colonne jamais touchée)', async function () {
      const tables = await loadState();
      const conventix = tables.Projets.find(p => p.Acronyme === 'CONVENTIX');
      window.ProjectModal.open(Object.assign({}, conventix, { Type_projet: 'Arret', [PARENT]: 0, Description_rapide_projet: 'x' }));
      assertTrue(parentShown(), 'un Arrêt déjà enregistré montre son champ');
      setValue(modalEl().querySelector('#cp-comment'), 'Une correction'); // seule une colonne changée est écrite (audit E1) : elle prouve que l'enregistrement part
      await save();
      assertEqual(errorText(), '', 'jamais de rouge en modification : ' + errorText());
      assertIncludes(warningText(), 'Projet parent');
      assertEqual(writes().length, 1, 'l\'enregistrement part');
      assertFalse('Type_projet' in writes()[0].fields, 'le Type, inchangé, n\'est pas réécrit');
      window.__TEST_CALLS__.length = 0;
      window.ProjectModal.open(Object.assign({}, conventix, { Type_projet: 'Projet', [PARENT]: 1, Description_rapide_projet: 'x' }));
      assertFalse(parentShown(), 'un projet ordinaire ne montre pas le champ');
      setValue(modalEl().querySelector('#cp-comment'), 'Une correction');
      await save();
      assertTrue(writes().length === 1 && !(PARENT in writes()[0].fields), 'la colonne n\'est pas dans l\'écriture : ' + JSON.stringify(writes()[0] && writes()[0].fields[PARENT]));
    });

    it('un brouillon de création rouvert garde l\'Arrêt et son projet parent (la saisie n\'est jamais perdue)', async function () {
      const tables = await loadState(), parentId = tables.Projets.find(p => p.Acronyme === 'CONVENTIX').id;
      const donnees = JSON.stringify({ v: 1, tab: 'general', fields: { Programme: 1, Projet: 'Mon arrêt', Acronyme: 'MAP', Type_projet: 'Arret', [PARENT]: parentId }, opes: [], details: {}, conv: {} });
      window.ProjectModal.open(null, { draft: { id: 1, Cle: 'k', donnees } });
      assertEqual(typeSelect().value, 'Arret', 'le Type est restitué');
      assertTrue(parentShown(), 'le champ « Projet parent » est affiché');
      assertEqual(refInput(PARENT).dataset.id, String(parentId), 'le parent est restitué');
      assertEqual(refInput(PARENT).value, 'CONVENTIX');
      closeModal();
    });

    it('la liste des parents ne propose jamais le projet lui-même ni ceux qui descendent de lui (boucle)', async function () {
      const tables = await loadState();
      const conventixId = tables.Projets.find(p => p.Acronyme === 'CONVENTIX').id;
      const projets = tables.Projets.map(project => Object.assign({}, project, { [PARENT]: project.Acronyme === 'FINANCX' ? conventixId : 0 })); // FINANCX descend de CONVENTIX
      window.__mockSetTable('Projets', toColumns(projets));
      const fresh = await window.CoreGrist.loadAllTables();
      Object.entries(fresh).forEach(([name, data]) => window.CoreState.setTable(name, data));
      const conventix = fresh.Projets.find(p => p.Acronyme === 'CONVENTIX');
      window.ProjectModal.open(Object.assign({}, conventix, { Type_projet: 'Arret', Description_rapide_projet: 'x' }));
      const names = optionsOf(PARENT);
      assertFalse(names.includes('CONVENTIX'), 'pas lui-même : ' + names.join(' | '));
      assertFalse(names.includes('FINANCX'), 'pas son descendant : ' + names.join(' | '));
      assertTrue(names.includes('INNOVX'), 'les autres projets restent proposés : ' + names.join(' | '));
    });
  });
})();
