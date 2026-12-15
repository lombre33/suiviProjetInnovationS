/**
 * Non-regression suite : prolongation ou réattribution sans projet parent — 14/12/2026.
 *
 * Antoine (14/12) : « la gestion des prolongations n'est pas encore au point : j'ai un projet qui n'a que deux prolongations, et pas de projet parent renseigné ni même créé. Ça devrait être une anomalie. »
 *
 * Règles générales (pas seulement le cas signalé) :
 *   1. toute ligne de Projets de Type Prolongation ou Réattribution dont `Projet_Parent_le_cas_echeant_` est vide, pointe sur elle-même ou sur une ligne disparue est une anomalie ; aucune autre ne l'est
 *      (Projet, Ingénierie création / renouvellement : jamais) — la règle est balayée sur tous les types × tous les états du parent ;
 *   2. l'anomalie est posée SUR LES LIGNES du Contrôle de gestion (Montants, Structure) et de l'Import, avec les boutons qui la règlent (zéro impasse) : jamais dans un écran à part ;
 *   3. les boutons ÉCRIVENT tout de suite, sans fenêtre : « Rattacher à X » (la ligne initiale de même nom existe), « Rattacher à… » (liste de recherche), « Créer le projet initial » (aucune ligne initiale) ;
 *      la table du mock a changé ET un avis visible le dit ; un échec dit la raison exacte et n'écrit rien ; un parent qui ferait une boucle est refusé ;
 *   4. un lot du journal garde la valeur d'avant de chaque ligne (annulable) ; le Type n'est jamais changé.
 */
(function () {
  'use strict';

  const K = () => window.__cgKit;
  const PC = () => window.ParentCheck;
  const UI = () => window.ParentCheckUI;
  const CG = () => window.ControlGestionPage;
  const IH = () => window.ImportHistoriquePage;
  const PARENT = 'Projet_Parent_le_cas_echeant_';
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const ZETA = 'Projet Zéta';
  const norm = text => K().norm(text);

  // Antoine : « un projet qui n'a que deux prolongations, et pas de projet parent renseigné ni même créé ».
  const zetaTables = extra => {
    const k = K(), initial = extra && extra.initial;
    const projets = k.PROJETS().concat([
      k.proj(20, ZETA, { Type_projet: 'prolongation', Ligne_OPE: ['L', 20], Programme: 2 }),
      k.proj(21, ZETA, { Type_projet: 'prolongation', Ligne_OPE: ['L', 21], Programme: 2 })
    ]).concat(initial ? [k.proj(22, ZETA, { Programme: 2 })] : []);
    return {
      Projets: projets,
      Lignes_OPE: k.withAmounts().concat([k.lg(20, 'OPE-ZETA-1'), k.lg(21, 'OPE-ZETA-2')]),
      Import_Financements: k.ROWS().concat([k.exp(80, ZETA, 'OPE-ZETA-1', 'InnovationS', { Programme: 'SAT' }), k.exp(81, ZETA, 'OPE-ZETA-2', 'InnovationS', { Programme: 'SAT' })])
    };
  };
  const refreshOn = () => window.addEventListener('project-created', window.SuiviApp.refreshAfterProjectSaved);
  const refreshOff = () => window.removeEventListener('project-created', window.SuiviApp.refreshAfterProjectSaved);
  const dataWrites = from => window.__TEST_CALLS__.slice(from).filter(call => /^(AddRecord|UpdateRecord|BulkUpdateRecord|RemoveRecord)$/.test(call.type) && !/^Import_(Journal|Lots)|Brouillon/.test(call.table));
  const projetWrites = from => dataWrites(from).filter(call => call.table === 'Projets');
  const toastText = () => { const el = document.querySelector('[data-pc-toast]'); return el ? norm(el.textContent) : ''; };
  const clearToast = () => { const el = document.querySelector('[data-pc-toast]'); if (el) el.querySelector('[data-pc-close]').click(); };
  const rowOfUnit = pred => Array.from(K().byId('cg-tbl').querySelectorAll('tr.cg-main')).find(row => { const unit = CG().state.model.units.find(item => item.id === row.getAttribute('data-cg-row')); return unit && pred(unit); });
  const montants = () => { K().click(K().byId('cg-root').querySelector('[data-cg-view="montants"]')); const all = K().byId('cg-root').querySelector('[data-cg-pgall]'); if (all && /déplier/.test(all.textContent)) K().click(all); };
  const zetaRow = () => rowOfUnit(unit => unit.projects.some(project => project.acronyme === ZETA));
  const openZeta = () => { const row = zetaRow(); if (row.getAttribute('aria-expanded') !== 'true') K().click(row); return row.nextElementSibling; };
  const unload = () => { UI()._reset(); K().unloadPage(); };

  describe('Prolongation ou réattribution sans projet parent — la règle (js/pages/parent-check-logic.js)', function () {
    const row = (id, extra) => Object.assign({ id, Acronyme: `P${id}`, Projet: `Projet ${id}`, Type_projet: 'Projet', [PARENT]: 0 }, extra);

    it('balayage : une ligne est sans parent si et seulement si son Type est prolongation / réattribution / arrêt ET que son parent est vide, elle-même ou disparu', function () {
      const types = ['', 'Projet', 'Ingenierie_creation', 'Ingenierie_renouvellement', 'myphd+', 'prolongation', 'reattribution', 'Prolongation', 'Arret', 'Arrêt', 'ARRET'];
      const parents = { vide: 0, elleMeme: 1, disparu: 99, valide: 2 };
      types.forEach(type => Object.keys(parents).forEach(state => {
        const pool = [row(1, { Type_projet: type, [PARENT]: parents[state] }), row(2, { Acronyme: 'AUTRE', Projet: 'Autre projet' })];
        const flagged = PC().orphans(pool).some(item => item.id === 1);
        const derived = /^(prolongation|reattribution|arr[eê]t)$/i.test(type);
        assertEqual(flagged, derived && state !== 'valide', `type « ${type} », parent ${state}`);
      }));
    });
    it('deux prolongations de même nom sans parent forment UN groupe ; une ligne initiale de même nom est proposée, jamais une prolongation ni une ligne qui descend d\'elles', function () {
      const pool = [row(1, { Acronyme: 'ZETA', Projet: 'Zéta', Type_projet: 'prolongation' }), row(2, { Acronyme: 'ZETA', Projet: 'Zéta', Type_projet: 'prolongation' }), row(3, { Acronyme: 'ZETA', Projet: 'Zéta' }), row(4, { Acronyme: 'AUTRE', Projet: 'Autre', Type_projet: 'prolongation' })];
      const orphans = PC().orphans(pool), first = orphans.find(item => item.id === 1);
      assertDeepEqual(first.group, [1, 2], 'les deux prolongations du même projet sont réglées ensemble');
      assertDeepEqual(first.initials.map(item => item.id), [3], 'la ligne initiale de même nom, et elle seule');
      assertDeepEqual(orphans.find(item => item.id === 4).group, [4], 'une autre prolongation reste seule');
      assertDeepEqual(orphans.find(item => item.id === 4).initials, [], 'aucune ligne initiale de ce nom : « Créer le projet initial »');
    });
    it('les parents possibles : tous sauf la ligne et ses descendantes (boucle), ceux de même nom d\'abord ; rattacher à une descendante est refusé', function () {
      const pool = [row(1, { Acronyme: 'ZETA', Projet: 'Zéta', Type_projet: 'prolongation' }), row(2, { Acronyme: 'ZETA', Projet: 'Zéta', Type_projet: 'prolongation', [PARENT]: 1 }), row(3, { Acronyme: 'ZETA', Projet: 'Zéta' }), row(5, { Acronyme: 'ALPHA', Projet: 'Alpha' })];
      const list = PC().candidates(pool, [1]);
      assertDeepEqual(list.map(item => item.id), [3, 5], 'ni elle (1) ni sa fille (2) ; la ligne de même nom en premier');
      const plan = PC().plan(pool, { ids: [1], parentId: 2 });
      assertTrue(/boucle/.test(plan.error || ''), 'une fille ne peut pas devenir le parent : ' + JSON.stringify(plan).slice(0, 200));
      assertTrue(/boucle/.test(PC().plan(pool, { ids: [1], parentId: 1 }).error || ''), 'ni elle-même');
    });
    it('le plan « rattacher » : une mise à jour par ligne avec sa valeur d\'avant ; rien à faire si le parent est déjà posé ; colonne en formule = raison exacte', function () {
      const pool = [row(1, { Type_projet: 'prolongation', [PARENT]: 99 }), row(2, { Type_projet: 'reattribution' }), row(3), row(4, { Type_projet: 'prolongation', [PARENT]: 3 })];
      const plan = PC().plan(pool, { ids: [1, 2, 4], parentId: 3 });
      assertDeepEqual(plan.phase2.map(op => [op.id, op.fields[PARENT], op.before[PARENT]]), [[1, 3, 99], [2, 3, 0]], 'la ligne déjà rattachée (4) n\'est pas touchée ; la valeur d\'avant est gardée (annulation)');
      assertTrue(plan.phase1.length === 0 && !plan.created, 'rien n\'est créé');
      assertTrue(PC().plan(pool, { ids: [4], parentId: 3 }).nothing === true, 'déjà rattachée : rien à faire');
      const blocked = PC().plan(pool, { ids: [1], parentId: 3 }, () => ({}));
      assertTrue(blocked.cannotWrite === true && /Projet parent/.test(blocked.error), 'colonne non écrivable : la raison exacte ' + blocked.error);
    });
    it('le plan « créer » : un projet initial de Type Projet (titre complet, acronyme, programme des prolongations), puis chaque ligne le désigne par sa référence ; le Type des lignes n\'est jamais touché', function () {
      const pool = [row(1, { Acronyme: 'ZETA', Projet: 'Zéta : le titre complet', Type_projet: 'prolongation', Programme: 7 }), row(2, { Acronyme: 'ZETA', Projet: 'Zéta : le titre complet', Type_projet: 'reattribution', Programme: 7 })];
      const plan = PC().plan(pool, { ids: [1, 2], create: true });
      assertEqual(plan.phase1.length, 1);
      const made = plan.phase1[0];
      assertEqual(made.kind, 'add');
      assertEqual(made.fields.Projet, 'Zéta : le titre complet'); assertEqual(made.fields.Acronyme, 'ZETA'); assertEqual(made.fields.Programme, 7); assertEqual(made.fields.Type_projet, 'Projet');
      assertTrue(plan.phase2.every(op => op.fields[PARENT] && op.fields[PARENT].tmp === made.tmp && Object.keys(op.fields).length === 1), 'chaque ligne reçoit le parent créé, et rien d\'autre (pas de Type)');
      assertTrue(plan.created && plan.count === 2);
    });
  });

  describe('Prolongation sans parent — sur les lignes du Contrôle de gestion et de l\'import, avec des boutons qui écrivent', function () {
    it('Montants : exactement les unités dont un projet est sans parent portent la pastille « Sans parent », l\'anomalie est comptée dans « Anomalies », et le détail dit le constat avec ses boutons', async function () {
      await K().loadPage(zetaTables(), { schema: true });
      montants();
      const flagged = new Set(PC().orphans(window.CoreState.getTable('Projets')).map(item => item.id));
      assertDeepEqual(Array.from(flagged).sort((a, b) => a - b), [20, 21], 'garde-fou : les deux prolongations de l\'exemple d\'Antoine sont sans parent (la réattribution du jeu de base, elle, a son parent)');
      const rows = Array.from(K().byId('cg-tbl').querySelectorAll('tr.cg-main'));
      const withPill = rows.filter(item => item.querySelector('.pc-flag')).map(item => item.getAttribute('data-cg-row'));
      const expected = CG().state.model.units.filter(unit => unit.projects.some(project => flagged.has(project.id))).map(unit => unit.id);
      assertTrue(expected.length === 2, 'garde-fou : deux lignes OPE, deux unités');
      assertDeepEqual(withPill.sort(), expected.slice().sort(), 'la pastille est sur ces lignes, et sur aucune autre');
      assertEqual(CG().state.model.counts['sans-parent'], 2, 'l\'anomalie est comptée');
      assertEqual(CG().state.model.units.filter(unit => unit.cases.includes('sans-parent')).length, 2);
      const detail = openZeta();
      const text = norm(detail.textContent);
      assertTrue(/Prolongation : 2 lignes portent ce nom, aucune ligne initiale n'existe/.test(text), 'le constat, en une phrase : ' + text.slice(0, 300));
      assertTrue(/Sans projet parent · Prolongation/.test(text) && (text.match(/sans (projet )?parent/gi) || []).length === 1, 'le libellé de l\'anomalie n\'est dit qu\'une fois dans la ligne : ' + text.slice(0, 300));
      assertEqual(norm(detail.querySelector('[data-pc-create]').textContent), 'Créer le projet initial');
      assertEqual(norm(detail.querySelector('[data-pc-pick]').textContent), 'Rattacher à…');
      assertTrue(!/Ouvrir/.test(norm(detail.querySelector('.pc-acts').textContent)), 'aucun « Ouvrir » : le correctif écrit');
      unload();
    });

    it('un projet dont les prolongations ont toutes leur parent n\'allume rien (ni pastille, ni anomalie)', async function () {
      const tables = zetaTables({ initial: true });
      tables.Projets.forEach(project => { if (project.id === 20 || project.id === 21) project[PARENT] = 22; });
      await K().loadPage(tables, { schema: true });
      assertEqual(PC().orphans(window.CoreState.getTable('Projets')).length, 0);
      assertEqual(K().byId('cg-root').querySelectorAll('.pc-flag').length, 0, 'aucune pastille');
      assertEqual(CG().state.model.counts['sans-parent'], 0);
      unload();
    });

    it('Structure : la pastille est sur la ligne du dossier et le détail porte la même phrase et les mêmes boutons ; « Seulement dans Grist » les porte aussi', async function () {
      const tables = zetaTables();
      tables.Import_Financements = K().ROWS(); // les prolongations ne sont pas dans UB Invest : elles sont « Seulement dans Grist »
      await K().loadPage(tables, { schema: true });
      K().toStructureOpen();
      const root = K().byId('cg-root');
      const pills = Array.from(root.querySelectorAll('.pc-flag'));
      assertTrue(pills.length >= 1, 'une pastille « Sans parent » dans la structure : ' + norm(root.textContent).slice(0, 200));
      const cell = pills[0].closest('tr');
      assertTrue(!!cell.querySelector('[data-pc-create]') && !!cell.querySelector('[data-pc-pick]'), 'la ligne « Seulement dans Grist » porte ses boutons : ' + cell.textContent.slice(0, 200));
      unload();
    });

    it('Structure : un dossier d\'UB Invest dont le projet de Grist est une prolongation sans parent le dit dans son détail', async function () {
      await K().loadPage(zetaTables(), { schema: true });
      K().toStructureOpen();
      const root = K().byId('cg-root');
      const main = Array.from(root.querySelectorAll('tr.cg-main')).find(item => item.querySelector('.pc-flag'));
      assertTrue(!!main, 'une ligne de dossier porte la pastille : ' + norm(K().byId('cg-stbl').textContent).slice(0, 300));
      K().click(main);
      const key = main.getAttribute('data-cg-srow'), detail = root.querySelector(`tr.cg-sw[data-cg-sd="${key}"]`);
      assertTrue(!!detail && /Prolongation sans projet parent/.test(norm(detail.textContent)), 'le détail dit le constat : ' + (detail ? norm(detail.textContent).slice(0, 300) : 'pas de détail'));
      assertTrue(!!detail.querySelector('[data-pc-create]') && !!detail.querySelector('[data-pc-pick]'), 'et propose de le régler');
      unload();
    });

    it('Import : sous le dossier dont le projet de Grist est sans parent, une ligne dit le constat avec ses boutons (jamais un avertissement sans geste)', async function () {
      await K().loadPage(zetaTables(), { schema: true });
      await IH().load();
      await waitFor(() => IH().state.phase === 'ready' && !!IH().state.table, 'l\'import est lu', 8000);
      const html = IH().state.table ? Array.from(document.querySelectorAll('.pc-tr')) : [];
      // Le tableau d'import n'est dessiné que dans sa vue : on lit ce que la page produit pour chaque ligne.
      const rows = IH().state.table.rows.filter(item => UI().firstOf(UI().idsOfRow(item)));
      assertTrue(rows.length >= 1, 'garde-fou : un dossier de l\'import a une prolongation sans parent : ' + IH().state.table.rows.map(item => [item.key, item.state, item.target && item.target.id, item.match && item.match.projectId, item.match && item.match.status, item.rattach && item.rattach.lines.map(line => line.id).join('/')].join(',')).join(' ; '));
      rows.forEach(item => {
        const markup = UI().rowHtml(item, 8);
        assertTrue(/pc-flag/.test(markup) && /Prolongation sans projet parent/.test(markup), 'le constat : ' + markup.slice(0, 200));
        assertTrue(/data-pc-create/.test(markup) && /data-pc-pick/.test(markup), 'et ses boutons');
      });
      assertTrue(html.length === 0 || html.every(item => item.querySelector('[data-pc-pick]')), 'chaque ligne affichée a son bouton');
      unload();
    });
  });

  describe('Prolongation sans parent — chaque bouton écrit, de bout en bout', function () {
    it('« Créer le projet initial » : le projet est créé et les deux prolongations le désignent ; la table a changé, l\'avis le dit, un lot du journal garde l\'avant, le Type n\'est pas touché, la pastille disparaît', async function () {
      await K().loadPage(zetaTables(), { schema: true });
      montants();
      const from = window.__TEST_CALLS__.length;
      // Deux lignes de même nom et de même Type, rien qui les relie : la liste des doublons les soupçonne (« Doublon ? »). Une fois rattachées au même parent, le soupçon doit tomber SANS rechargement.
      const DUP = window.DuplicatesUI, suspects = () => DUP.state.groups.open.filter(group => group.ids.includes(20) || group.ids.includes(21)).length;
      await DUP.load();
      assertEqual(suspects(), 1, 'garde-fou : avant le correctif, les deux prolongations de même nom sont soupçonnées d\'être un doublon');
      const detail = openZeta(); // après la relecture : l'écran a été redessiné
      refreshOn();
      K().click(detail.querySelector('[data-pc-create]'));
      await waitFor(() => /^✓/.test(toastText()), 'l\'avis ✓ s\'affiche : ' + toastText(), 10000);
      await waitFor(() => suspects() === 0, 'la liste des doublons se relit d\'elle-même : plus de soupçon une fois les deux lignes rattachées au même parent', 8000);
      await sleep(400);
      refreshOff();
      const writes = projetWrites(from), adds = writes.filter(call => call.type === 'AddRecord'), updates = writes.filter(call => call.type === 'UpdateRecord');
      assertEqual(adds.length, 1, 'un seul projet créé');
      assertEqual(adds[0].fields.Type_projet, 'Projet'); assertEqual(adds[0].fields.Acronyme, ZETA); assertEqual(adds[0].fields.Projet, ZETA); assertEqual(adds[0].fields.Programme, 2);
      assertDeepEqual(updates.map(call => [call.id, call.fields[PARENT]]).sort((a, b) => a[0] - b[0]), [[20, adds[0].id], [21, adds[0].id]], 'chaque prolongation désigne le projet créé');
      assertTrue(updates.every(call => Object.keys(call.fields).join() === PARENT), 'rien d\'autre n\'est écrit : le Type reste ' + JSON.stringify(updates.map(call => call.fields)));
      const text = toastText();
      assertTrue(/Projet initial « Projet Zéta » créé et 2 lignes rattachées/.test(text) && /lot LOT-/.test(text) && /annulable/.test(text), 'l\'avis dit ce qui est écrit : ' + text);
      const journal = window.__TEST_CALLS__.slice(from).filter(call => call.table === 'Import_Journal');
      assertTrue(journal.length >= 3, 'le journal garde les trois écritures (un lot annulable) : ' + journal.length);
      assertTrue(journal.some(call => call.type === 'AddRecord' && /"Avant":"\{\\"Projet_Parent_le_cas_echeant_\\":0\}"|Avant/.test(JSON.stringify(call.fields))), 'la valeur d\'avant du parent est au journal');
      assertEqual(K().byId('cg-root').querySelectorAll('.pc-flag').length, 0, 'une fois écrit, la pastille a disparu');
      assertEqual(PC().orphans(window.CoreState.getTable('Projets')).length, 0, 'plus aucune anomalie dans les projets relus');
      clearToast();
      unload();
    });

    it('« Rattacher à X » (la ligne initiale de même nom existe) : une mise à jour par prolongation, aucun projet créé', async function () {
      await K().loadPage(zetaTables({ initial: true }), { schema: true });
      montants();
      const detail = openZeta(), from = window.__TEST_CALLS__.length;
      assertFalse(!!detail.querySelector('[data-pc-create]'), 'la ligne initiale existe : « Créer » n\'est pas proposé (il en ferait un doublon)');
      const button = detail.querySelector('[data-pc-attach]');
      assertEqual(norm(button.textContent), 'Rattacher à Projet Zéta');
      assertTrue(/La ligne initiale|existe dans Grist/.test(norm(detail.textContent)) || /« Projet Zéta » existe dans Grist/.test(norm(detail.textContent)), 'le constat dit que la ligne existe : ' + norm(detail.textContent).slice(0, 200));
      refreshOn();
      K().click(button);
      await waitFor(() => /^✓/.test(toastText()), 'l\'avis ✓ : ' + toastText(), 10000);
      await sleep(300);
      refreshOff();
      const writes = projetWrites(from);
      assertEqual(writes.filter(call => call.type === 'AddRecord').length, 0, 'aucun projet créé');
      assertDeepEqual(writes.map(call => [call.id, call.fields[PARENT]]).sort((a, b) => a[0] - b[0]), [[20, 22], [21, 22]], 'les deux prolongations sont rattachées à la ligne 22');
      assertTrue(/2 lignes rattachées à « Projet Zéta »/.test(toastText()), 'l\'avis : ' + toastText());
      clearToast();
      unload();
    });

    it('« Rattacher à… » : une liste de recherche s\'ouvre (les projets de même nom d\'abord, jamais la ligne elle-même), se filtre à la frappe, se ferme au clic ailleurs et à Échap ; choisir un projet l\'écrit tout de suite', async function () {
      await K().loadPage(zetaTables(), { schema: true });
      montants();
      const detail = openZeta(), from = window.__TEST_CALLS__.length;
      const opener = detail.querySelector('[data-pc-pick]');
      assertEqual(opener.getAttribute('aria-expanded'), 'false');
      K().click(opener);
      await waitFor(() => !!document.querySelector('[data-pc-pop]'), 'la liste s\'ouvre');
      assertEqual(opener.getAttribute('aria-expanded'), 'true');
      const names = () => Array.from(document.querySelectorAll('[data-pc-pop] .pc-opt .pc-on')).map(el => norm(el.textContent));
      assertTrue(names().length >= 4 && !names().includes(ZETA), 'les projets de Grist, mais pas la prolongation elle-même : ' + names().join(' | '));
      // Un clic ailleurs et Échap la ferment.
      K().click(document.body);
      assertFalse(!!document.querySelector('[data-pc-pop]'), 'un clic ailleurs ferme la liste');
      assertEqual(opener.getAttribute('aria-expanded'), 'false');
      K().click(opener);
      await waitFor(() => !!document.querySelector('[data-pc-pop]'), 'la liste se rouvre');
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      assertFalse(!!document.querySelector('[data-pc-pop]'), 'Échap ferme la liste');
      // La frappe filtre ; choisir écrit.
      K().click(opener);
      await waitFor(() => !!document.querySelector('[data-pc-pop]'), 'la liste se rouvre une dernière fois');
      const q = document.querySelector('[data-pc-pop] .pc-q');
      q.value = 'gamma'; q.dispatchEvent(new Event('input', { bubbles: true }));
      assertDeepEqual(names(), ['Projet Gamma'], 'la frappe ne garde que les projets qui correspondent : ' + names().join(' | '));
      refreshOn();
      K().click(document.querySelector('[data-pc-pop] .pc-opt'));
      await waitFor(() => /^✓/.test(toastText()), 'l\'avis ✓ : ' + toastText(), 10000);
      await sleep(300);
      refreshOff();
      assertDeepEqual(projetWrites(from).map(call => [call.id, call.fields[PARENT]]).sort((a, b) => a[0] - b[0]), [[20, 3], [21, 3]], 'les deux prolongations sont rattachées à Projet Gamma (id 3)');
      assertFalse(!!document.querySelector('[data-pc-pop]'), 'la liste est refermée après l\'écriture');
      clearToast();
      unload();
    });

    it('un échec dit la raison exacte et n\'écrit rien : colonne « Projet parent » en formule → ✕ avec « Ouvrir la fiche » (seul cas où le widget ne peut pas écrire)', async function () {
      await K().loadPage(zetaTables(), { schema: true });
      montants();
      const original = window.CoreGrist.isFormulaColumn;
      window.CoreGrist.isFormulaColumn = (table, column) => (table === 'Projets' && column === PARENT) || original.call(window.CoreGrist, table, column);
      try {
        const detail = openZeta(), from = window.__TEST_CALLS__.length;
        K().click(detail.querySelector('[data-pc-create]'));
        await waitFor(() => /^✕/.test(toastText()), 'l\'avis ✕ : ' + toastText(), 10000);
        assertTrue(/colonne « Projet parent » de Projets n'est pas modifiable/.test(toastText()), 'la raison exacte : ' + toastText());
        assertEqual(projetWrites(from).length, 0, 'rien n\'est écrit');
        assertTrue(!!document.querySelector('[data-pc-toast] [data-pc-fiche]'), 'la fiche s\'ouvre en dernier recours, à côté de sa raison');
      } finally { window.CoreGrist.isFormulaColumn = original; clearToast(); }
      unload();
    });

    it('une écriture refusée par Grist : l\'erreur exacte s\'affiche, le bouton propose « Réessayer », aucune ligne n\'est modifiée', async function () {
      await K().loadPage(zetaTables(), { schema: true });
      montants();
      const api = window.CoreGrist.gristInstance.docApi, original = api.applyUserActions;
      api.applyUserActions = async actions => { if (JSON.stringify(actions).includes('"Projets"')) throw new Error('droits insuffisants sur Projets'); return original.call(api, actions); };
      try {
        const detail = openZeta(), button = detail.querySelector('[data-pc-create]'), from = window.__TEST_CALLS__.length;
        K().click(button);
        await waitFor(() => /^✕/.test(toastText()), 'l\'avis ✕ : ' + toastText(), 10000);
        assertTrue(/droits insuffisants sur Projets/.test(toastText()), 'l\'erreur exacte : ' + toastText());
        assertEqual(projetWrites(from).length, 0, 'rien n\'est écrit');
        assertEqual(norm(button.textContent), 'Réessayer');
        assertFalse(button.disabled, 'le bouton reste utilisable');
      } finally { api.applyUserActions = original; clearToast(); }
      unload();
    });
  });
})();
