/**
 * Non-regression suite : plus aucun projet ne disparaît du Kanban (08/12/2026, Antoine : « j'ai plein de projets qui n'apparaissent pas, je pense que c'est dû à la
 * suppression de la table Notifications »).
 *
 * Cause : la colonne Statut_Macro de Projets est une formule qui lit la table Notifications ; la table supprimée, la cellule vaut ['E', 'NameError', …], que l'ancien
 * classement ne reconnaissait pas (classifyStatus() renvoyait null : le projet n'était dans aucune colonne, sans un mot).
 *
 * Règles gardées ici, GÉNÉRALES (pas seulement le cas signalé) :
 *  1. chaque projet de Projets apparaît EXACTEMENT UNE FOIS dans le Kanban, quelles que soient la valeur de son statut (lisible, vide, en erreur, masqué, inconnu, absent),
 *     la table Notifications (présente ou supprimée) et les tables absentes ;
 *  2. ce que les cinq colonnes n'accueillent pas va dans la colonne « À classer », avec sa raison, jamais masquable, absente quand elle est vide ;
 *  3. le classement ne lit jamais Notifications, et le widget ne la recrée jamais ;
 *  4. la formule Statut_Macro proposée ne lit pas Notifications et corrige « 5) » en « 4) » ;
 *  5. les autres écrans qui lisaient la table (Administratif, To Do, Instances, diagnostic d'accès, import) la supportent absente.
 */
(function () {
  'use strict';

  const KS = () => window.CoreKanbanStatus;
  const FIVE = ['Instruction', 'Notifications', 'Conventions', 'Installation des fonds', 'Projet en cours'];
  const NAME_ERROR = ['E', 'NameError', "name 'Notifications' is not defined"];
  const WAITING = 'En attente des dispo des fonds';

  async function loadState(edit) {
    const tables = await window.CoreGrist.loadAllTables();
    if (edit) edit(tables);
    Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
    ['filter-bailleur', 'filter-programme', 'filter-instance'].forEach(id => { const el = document.getElementById(id); if (el) { el.dataset.selectedValues = ''; el.value = ''; } });
    const search = document.getElementById('filter-search'); if (search) search.value = '';
    window.renderProjectsKanban();
    return tables;
  }
  const cardIds = () => Array.from(document.querySelectorAll('#projects-kanban .project-card')).map(card => card.dataset.projectId);
  const lane = () => Array.from(document.querySelectorAll('#projects-kanban .kanban-column')).find(section => section.querySelector('h3')?.textContent === 'À classer') || null;
  const laneCards = () => (lane() ? Array.from(lane().querySelectorAll('.project-card')) : []);
  const sorted = list => list.map(String).sort((a, b) => Number(a) - Number(b));

  // Chaque projet de la table apparaît exactement une fois (ni perdu, ni en double).
  function assertEachOnce(tables, label) {
    const shown = cardIds();
    const expected = tables.Projets.map(p => String(p.id));
    const seen = new Map();
    shown.forEach(id => seen.set(id, (seen.get(id) || 0) + 1));
    const lost = expected.filter(id => !seen.has(id));
    const twice = Array.from(seen.entries()).filter(([, n]) => n > 1).map(([id]) => id);
    assertEqual(lost.length, 0, `${label} : projets absents du Kanban (ids ${lost.join(', ')})`);
    assertEqual(twice.length, 0, `${label} : projets affichés plusieurs fois (ids ${twice.join(', ')})`);
    assertEqual(shown.length, expected.length, `${label} : autant de cartes que de projets`);
  }

  describe('Kanban — classement d\'un projet (CoreKanbanStatus.classify)', function () {
    const project = fields => Object.assign({ id: 1, Acronyme: 'X', Convention_de_reversement: false, Conventions_statut: '', Statut_operationnel_projet: WAITING }, fields);
    const colOf = (fields, ctx) => KS().classify(project(fields), ctx).column;

    it('un statut lisible et reconnu garde la colonne d\'avant, accents et casse ignorés', function () {
      assertEqual(colOf({ Statut_Macro: '1) Information projet saisies' }), 'Instruction');
      assertEqual(colOf({ Statut_Macro: '3) Prette pour CTO' }), 'Instruction');
      assertEqual(colOf({ Statut_Macro: 'En attente statut Notifications' }), 'Instruction');
      assertEqual(colOf({ Statut_Macro: '5) envoyée pour signature VP' }), 'Notifications');
      assertEqual(colOf({ Statut_Macro: '5) ENVOYEE POUR SIGNATURE VP' }), 'Notifications');
      assertEqual(colOf({ Statut_Macro: 'Finance_En Attente Gestionnaire' }), 'Installation des fonds');
      assertEqual(colOf({ Statut_Macro: 'en cours' }), 'Projet en cours');
      assertEqual(colOf({ Statut_Macro: 'En retard' }), 'Projet en cours');
    });

    it('une convention cochée et non signée passe en premier, même quand le statut est en erreur, vide ou inconnu', function () {
      [NAME_ERROR, '', null, ['C'], 'n\'importe quoi', 'En cours'].forEach(macro => {
        assertEqual(colOf({ Statut_Macro: macro, Convention_de_reversement: true, Conventions_statut: '2) Convention en relecture' }), 'Conventions', `Statut_Macro ${JSON.stringify(macro)}`);
      });
      assertEqual(colOf({ Statut_Macro: NAME_ERROR, Convention_de_reversement: true, Conventions_statut: '4) Convention signée de toutes les parties' }), 'À classer', 'convention signée : ne bloque plus');
    });

    it('formule en erreur : le statut d\'origine est relu (En cours → Projet en cours) ; « En attente des dispo des fonds » dépendait de Notifications : À classer', function () {
      assertEqual(colOf({ Statut_Macro: NAME_ERROR, Statut_operationnel_projet: 'En cours' }), 'Projet en cours');
      assertEqual(colOf({ Statut_Macro: NAME_ERROR, Statut_operationnel_projet: 'en retard' }), 'Projet en cours');
      const waiting = KS().classify(project({ Statut_Macro: ['E', 'NameError'] }));
      assertEqual(waiting.column, 'À classer');
      assertEqual(waiting.cause, 'error', 'une erreur qui ne nomme pas Notifications reste une erreur de formule');
      assertIncludes(waiting.reason, 'NameError');
    });

    it('la raison dit « Table Notifications absente » quand le document n\'a plus la table, ou quand l\'erreur la nomme', function () {
      assertEqual(KS().classify(project({ Statut_Macro: NAME_ERROR }), { notificationsAbsent: true }).cause, 'notifications');
      assertEqual(KS().classify(project({ Statut_Macro: NAME_ERROR })).cause, 'notifications', 'le texte de l\'erreur nomme Notifications');
      assertEqual(KS().classify(project({ Statut_Macro: ['E', 'ZeroDivisionError'] })).cause, 'error', 'une autre erreur reste une erreur de formule');
      assertEqual(KS().classify(project({ Statut_Macro: NAME_ERROR }), { notificationsAbsent: true }).reason, 'Table Notifications absente');
    });

    it('statut masqué, vide, colonne absente, inconnu : chacun a sa cause, sa raison, et va dans « À classer »', function () {
      const cases = [[['C'], 'hidden'], ['', 'empty'], [null, 'empty'], ['   ', 'empty'], [['L'], 'empty'], [undefined, 'absent'], ['Un statut que personne ne connaît', 'unknown'], ['terminé', 'unknown']];
      cases.forEach(([macro, cause]) => {
        const result = KS().classify(project({ Statut_Macro: macro }));
        assertEqual(result.column, 'À classer', `${JSON.stringify(macro)}`);
        assertEqual(result.cause, cause, `${JSON.stringify(macro)}`);
        assertTrue(result.reason.length > 0 && result.reason.length < 60, `raison courte pour ${JSON.stringify(macro)} : « ${result.reason} »`);
      });
      assertIncludes(KS().classify(project({ Statut_Macro: 'terminé' })).reason, 'terminé', 'le statut inconnu est cité');
    });

    it('statut vide ou masqué mais statut d\'origine « En cours » : Projet en cours (la formule le transmettait tel quel)', function () {
      ['', null, ['C'], undefined].forEach(macro => assertEqual(colOf({ Statut_Macro: macro, Statut_operationnel_projet: 'En cours' }), 'Projet en cours', JSON.stringify(macro)));
    });

    it('statut d\'origine inconnu (« terminé », « Supposé clôturé… ») : À classer avec ce statut, jamais perdu', function () {
      const result = KS().classify(project({ Statut_Macro: ['E', 'X'], Statut_operationnel_projet: 'Suposé cloturé sans information sur ...' }));
      assertEqual(result.column, 'À classer');
      assertEqual(result.cause, 'unknown');
      assertIncludes(result.reason, 'Suposé cloturé');
    });

    it('jamais une colonne hors des six, quelles que soient les valeurs (balayage de combinaisons)', function () {
      const values = [undefined, null, '', ' ', 0, 1, true, false, 'xxx', 'En cours', WAITING, NAME_ERROR, ['E'], ['C'], ['L'], ['L', 1, 2], {}, { id: 3 }, '4) complète', 'Finance_X'];
      const allowed = FIVE.concat(['À classer']);
      let n = 0;
      values.forEach(macro => values.forEach(op => values.forEach(conv => {
        const result = KS().classify({ id: 1, Statut_Macro: macro, Statut_operationnel_projet: op, Convention_de_reversement: conv, Conventions_statut: conv }, { notificationsAbsent: n % 2 === 0 });
        n += 1;
        assertTrue(allowed.includes(result.column), `colonne « ${result.column} » pour ${JSON.stringify([macro, op, conv])}`);
        if (result.column === 'À classer') assertTrue(!!result.cause && !!result.reason, `raison manquante pour ${JSON.stringify([macro, op, conv])}`);
      })));
      assertTrue(n === values.length ** 3, 'balayage complet');
    });
  });

  describe('Kanban — chaque projet apparaît exactement une fois (08/12/2026)', function () {
    it('fixtures telles quelles', async function () {
      const tables = await loadState();
      assertEachOnce(tables, 'fixtures');
    });

    it('table Notifications supprimée du document et Statut_Macro en erreur pour tous les projets « En attente des dispo des fonds »', async function () {
      window.__mockDropTable('Notifications');
      const tables = await loadState(t => t.Projets.forEach((p, i) => { p.Statut_operationnel_projet = i % 2 ? WAITING : 'En cours'; p.Statut_Macro = i % 2 ? NAME_ERROR : 'En cours'; }));
      assertEachOnce(tables, 'sans Notifications');
      assertTrue(laneCards().length > 0, 'des projets sont dans « À classer »');
    });

    it('même quand TOUS les statuts sont en erreur', async function () {
      window.__mockDropTable('Notifications');
      const tables = await loadState(t => t.Projets.forEach(p => { p.Statut_Macro = NAME_ERROR; p.Convention_de_reversement = false; p.Statut_operationnel_projet = WAITING; }));
      assertEachOnce(tables, 'tout en erreur');
      assertEqual(laneCards().length, tables.Projets.length, 'tous sont dans « À classer »');
      FIVE.forEach(label => assertEqual(Array.from(document.querySelectorAll('#projects-kanban .kanban-column')).find(s => s.querySelector('h3').textContent === label).querySelectorAll('.project-card').length, 0, label));
    });

    it('valeurs piégées de toutes sortes dans le statut (vide, nul, masqué, objet, nombre, texte inconnu, colonne absente)', async function () {
      const junk = [null, '', ' ', ['C'], ['E', 'X'], ['L'], 0, 7, true, 'terminé', 'Suposé cloturé sans information sur ...', '<b>gras</b> & "x"', { id: 2 }, undefined];
      const tables = await loadState(t => t.Projets.forEach((p, i) => { p.Statut_Macro = junk[i % junk.length]; p.Statut_operationnel_projet = junk[(i * 3) % junk.length]; if (i % 5 === 0) delete p.Statut_Macro; }));
      assertEachOnce(tables, 'valeurs piégées');
      assertEqual(document.querySelectorAll('#projects-kanban b').length, 0, 'le HTML d\'un statut est échappé');
    });

    it('jeu de 300 projets aux statuts tirés au hasard (graine fixe) : tous présents une fois', async function () {
      let seed = 20261208;
      const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
      const pool = ['1) Information projet saisies', '4) complète', 'Finance_En Attente Gestionnaire', 'En cours', 'En retard', '', null, NAME_ERROR, ['C'], 'inconnu', 'terminé', undefined];
      const tables = await loadState(t => {
        const base = t.Projets[0];
        t.Projets = Array.from({ length: 300 }, (_, i) => Object.assign({}, base, { id: 1000 + i, Acronyme: 'P' + i, Statut_Macro: pool[Math.floor(rand() * pool.length)], Statut_operationnel_projet: pool[Math.floor(rand() * pool.length)], Convention_de_reversement: rand() < 0.2, Conventions_statut: '2) Convention en relecture' }));
      });
      assertEachOnce(tables, '300 projets');
    });

    it('un filtre retire des projets sans en dupliquer ; la colonne disparaît quand tous ses projets sont filtrés', async function () {
      window.__mockDropTable('Notifications');
      const tables = await loadState(t => { t.Projets.find(p => p.Acronyme === 'INNOVX').Statut_Macro = NAME_ERROR; t.Projets.find(p => p.Acronyme === 'INNOVX').Statut_operationnel_projet = WAITING; });
      assertEachOnce(tables, 'sans filtre');
      assertTrue(laneCards().some(card => card.querySelector('.project-acronym').textContent === 'INNOVX'), 'INNOVX est dans « À classer »');
      const search = document.getElementById('filter-search');
      search.value = 'notify'; window.renderProjectsKanban();   // sans événement « input » : pas de sauvegarde différée de préférences qui déborderait sur un autre test
      assertEqual(cardIds().length, 1, 'un seul projet correspond');
      assertTrue(lane() === null, 'la colonne disparaît quand tous ses projets sont filtrés');
      search.value = ''; window.renderProjectsKanban();
      assertTrue(lane() !== null, 'et revient avec eux');
    });
  });

  describe('Kanban — la colonne « À classer »', function () {
    // Le gabarit de test n'a que `#projects-kanban` : on lui donne, le temps d'un test, son cadre `#view-projects` (la vraie page l'a) pour vérifier la classe de largeur ;
    // le cadre est retiré ensuite (d'autres suites lisent `#view-projects` et ne doivent pas le trouver).
    async function withView(run) {
      const board = document.getElementById('projects-kanban');
      const view = document.createElement('div'); view.id = 'view-projects';
      board.parentNode.insertBefore(view, board); view.appendChild(board);
      try { await run(view); } finally { if (view.parentNode) { view.parentNode.insertBefore(board, view); view.remove(); } }
    }

    async function withLane(edit) {
      window.__mockDropTable('Notifications');
      return loadState(t => {
        t.Projets.find(p => p.Acronyme === 'INNOVX').Statut_Macro = NAME_ERROR; t.Projets.find(p => p.Acronyme === 'INNOVX').Statut_operationnel_projet = WAITING;
        t.Projets.find(p => p.Acronyme === 'NOTIFY').Statut_Macro = ['C'];  t.Projets.find(p => p.Acronyme === 'NOTIFY').Statut_operationnel_projet = WAITING;
        t.Projets.find(p => p.Acronyme === 'COURSIX').Statut_Macro = 'terminé'; t.Projets.find(p => p.Acronyme === 'COURSIX').Statut_operationnel_projet = 'terminé';
        if (edit) edit(t);
      });
    }

    it('absente quand tous les projets ont une colonne', async function () {
      await loadState(t => t.Projets.forEach(p => { if (p.Acronyme === 'INCONNUX') p.Statut_Macro = 'En cours'; }));
      assertTrue(lane() === null, 'aucune colonne vide à l\'écran');
    });

    it('première colonne, à gauche des cinq autres (un backlog), avec le nombre de cartes et une puce par cause dont les chiffres font le total', async function () {
      await withLane();
      const section = lane();
      assertTrue(!!section, 'la colonne existe');
      assertTrue(section.classList.contains('kanban-lane'));
      const board = document.getElementById('projects-kanban');
      assertTrue(board.firstElementChild === section, 'la première colonne du tableau, à gauche des cinq autres (comme un backlog)');
      assertEqual(board.querySelectorAll(':scope > .kanban-column').length, 6, 'six colonnes : « À classer » et les cinq autres');
      assertTrue(Array.from(board.children).slice(1).every(el => el.classList.contains('kanban-column') && !el.classList.contains('kanban-lane')), 'les cinq autres suivent, dans leur ordre');
      assertTrue(board.classList.contains('has-lane'), 'le tableau le sait (grille de six colonnes côte à côte, « À classer » en tête)');
      assertTrue(section.querySelector('.kanban-lane-info') !== null && section.querySelector('.kanban-lane-info').compareDocumentPosition(section.querySelector('.kanban-cards')) & Node.DOCUMENT_POSITION_FOLLOWING, 'causes et boutons entre le titre et les cartes');
      assertEqual(section.querySelector('.kanban-count').textContent, String(laneCards().length), 'compteur = nombre de cartes');
      const chips = Array.from(section.querySelectorAll('.kanban-cause')).map(el => el.textContent);
      assertTrue(chips.length >= 3, 'une puce par cause : ' + chips.join(' | '));
      assertEqual(chips.reduce((sum, text) => sum + Number(text.match(/^\d+/)[0]), 0), laneCards().length, 'les chiffres des puces font le total');
      chips.forEach(text => assertTrue(text.replace(/^\d+\s*/, '').split(/\s+/).length <= 3, `puce de 3 mots au plus : « ${text} »`));
    });

    it('six colonnes côte à côte : la page prend la largeur de l\'écran (kanban-wide) tant que « À classer » existe, puis la rend', async function () {
      await withView(async view => {
        await withLane();
        assertTrue(view.classList.contains('kanban-wide'), 'la page s\'élargit pour six colonnes lisibles');
        await loadState(t => t.Projets.forEach(p => { if (p.Acronyme === 'INCONNUX') p.Statut_Macro = 'En cours'; }));
        assertFalse(view.classList.contains('kanban-wide'), 'plus de colonne « À classer » : la page retrouve sa largeur');
      });
    });

    it('colonnes étroites : une pastille de programme coupée par « … » porte toujours son nom complet en infobulle (toutes les colonnes)', async function () {
      await withLane();
      const badges = Array.from(document.querySelectorAll('#projects-kanban .programme-badge'));
      assertTrue(badges.length > 5, 'il y a des pastilles de programme à vérifier');
      badges.forEach(badge => assertIncludes(badge.title, badge.textContent.trim(), 'infobulle = nom complet : ' + badge.textContent));
    });

    it('reste la première colonne même quand d\'autres colonnes sont masquées ; la grille retrouve ses cinq colonnes quand elle disparaît', async function () {
      await withLane();
      const board = document.getElementById('projects-kanban');
      board.querySelector('[data-hide-column="Instruction"]').click();
      board.querySelector('[data-hide-column="Conventions"]').click();
      assertTrue(document.getElementById('projects-kanban').firstElementChild.classList.contains('kanban-lane'), '« À classer » reste à gauche');
      assertEqual(document.getElementById('projects-kanban').querySelectorAll(':scope > .kanban-column').length, 4, '« À classer » + 3 colonnes visibles');
      for (let chip = document.querySelector('.kanban-restore-chip'); chip; chip = document.querySelector('.kanban-restore-chip')) chip.click();
      await loadState(t => t.Projets.forEach(p => { if (p.Acronyme === 'INCONNUX') p.Statut_Macro = 'En cours'; }));
      assertFalse(document.getElementById('projects-kanban').classList.contains('has-lane'), 'plus de colonne « À classer », la grille retrouve ses cinq colonnes');
    });

    it('chaque carte dit sa raison à la place de « Statut macro » (même nombre de lignes de texte), le statut d\'origine dans l\'infobulle', async function () {
      await withLane();
      const cards = laneCards();
      cards.forEach(card => {
        const line = card.querySelector('.project-substatus');
        assertTrue(line.classList.contains('is-unclassified'));
        assertIncludes(line.textContent, 'Raison :');
        assertTrue(line.title.length > 0, 'infobulle');
      });
      const byName = name => laneCards().find(card => card.querySelector('.project-acronym').textContent === name);
      assertIncludes(byName('INNOVX').querySelector('.project-substatus').textContent, 'Table Notifications absente');
      assertIncludes(byName('NOTIFY').querySelector('.project-substatus').textContent, 'masqué');
      assertIncludes(byName('COURSIX').querySelector('.project-substatus').textContent, 'terminé');
      const normal = document.querySelector('#projects-kanban .kanban-column:not(.kanban-lane) .project-card .project-substatus');
      assertEqual(normal.querySelectorAll('strong').length, cards[0].querySelectorAll('.project-substatus strong').length, 'même structure de ligne');
    });

    it('jamais masquable : pas d\'œil dans la colonne, aucune persistance de masquage, repliable', async function () {
      await withLane();
      assertEqual(lane().querySelectorAll('[data-hide-column]').length, 0, 'aucun bouton « Masquer »');
      const toggle = lane().querySelector('[data-toggle-collapse]');
      toggle.click();
      assertTrue(lane().classList.contains('is-collapsed'), 'repliée');
      assertEqual(cardIds().length, (await window.CoreGrist.loadAllTables()).Projets.length, 'replier ne retire aucun projet du Kanban');
      lane().querySelector('[data-toggle-collapse]').click();
      assertFalse(lane().classList.contains('is-collapsed'), 'dépliée');
    });

    it('classique : un clic sur une carte de la colonne ouvre la fiche du projet (l\'action pour un statut inconnu)', async function () {
      await withLane();
      const opened = [];
      const original = window.ProjectModal.open;
      window.ProjectModal.open = project => opened.push(project.Acronyme);
      try { laneCards().find(card => card.querySelector('.project-acronym').textContent === 'COURSIX').click(); } finally { window.ProjectModal.open = original; }
      assertDeepEqual(opened, ['COURSIX']);
    });

    it('aucune alerte sans bouton : la colonne ne pose aucun role="alert", ses boutons règlent la cause', async function () {
      await withLane();
      assertEqual(lane().querySelectorAll('[role="alert"]').length, 0);
      assertTrue(!!lane().querySelector('[data-lane-formula]'), 'formule en erreur : bouton « Formule Grist »');
      assertTrue(!!lane().querySelector('[data-lane-access]'), 'statut masqué : bouton « Droits d\'accès »');
      assertTrue(lane().querySelector('[data-lane-formula]').textContent.trim().split(/\s+/).length <= 3, 'bouton de 3 mots au plus');
    });

    it('seuls des statuts inconnus : ni « Formule Grist » ni « Droits d\'accès » (la carte est l\'action)', async function () {
      window.__mockDropTable('Notifications');
      await loadState(t => t.Projets.forEach(p => { if (p.Acronyme === 'INCONNUX') p.Statut_Macro = 'Inconnu'; }));
      assertTrue(lane() !== null);
      assertEqual(lane().querySelectorAll('.kanban-lane-btn').length, 0);
    });

    it('« Droits d\'accès » ouvre le diagnostic d\'accès (onglet Accès)', async function () {
      await withLane();
      const original = window.CoreAccess.openPanel; let called = null;
      window.CoreAccess.openPanel = options => { called = options; };
      try { lane().querySelector('[data-lane-access]').click(); } finally { window.CoreAccess.openPanel = original; }
      assertEqual(called && called.tab, 'access');
    });
  });

  describe('Kanban — « Formule Grist » : la formule Statut_Macro sans Notifications, prête à coller', function () {
    const dialog = () => document.getElementById('cp-macro-formula-modal');

    async function openDialog() {
      window.__mockDropTable('Notifications');
      await loadState(t => { const p = t.Projets.find(x => x.Acronyme === 'INNOVX'); p.Statut_Macro = NAME_ERROR; p.Statut_operationnel_projet = WAITING; });
      lane().querySelector('[data-lane-formula]').click();
      return dialog();
    }

    it('la formule proposée ne lit jamais Notifications, compare l\'étape « 4) » (plus « 5) ») et rend toujours une valeur', function () {
      const formula = KS().MACRO_FORMULA;
      assertFalse(/notifications/i.test(formula), 'aucune lecture de Notifications');
      assertIncludes(formula, '4) Convention signée de toutes les parties');
      assertFalse(formula.includes('5) Convention'), 'l\'ancienne étape « 5) » a disparu');
      assertIncludes(formula, 'return rec.Statut_operationnel_projet');
      assertIncludes(formula, 'return rec.Conventions_statut');
      assertIncludes(formula, 'return rec.Statut_Financier');
      assertTrue(/else:\s*\n\s+return/.test(formula), 'chaque chemin rend une valeur (jamais « Erreure statut »)');
    });

    it('la formule proposée, jouée sur les cas, donne un statut que le Kanban sait classer', function () {
      // Même logique que la formule Python, rejouée : statut d'origine ≠ « en attente » → lui-même ; convention non signée → son statut ; sinon le statut financier.
      const run = p => p.Statut_operationnel_projet !== WAITING ? p.Statut_operationnel_projet
        : (p.Convention_de_reversement && p.Conventions_statut !== '4) Convention signée de toutes les parties') ? p.Conventions_statut : p.Statut_Financier;
      const cases = [
        [{ Statut_operationnel_projet: 'En cours' }, 'Projet en cours'],
        [{ Statut_operationnel_projet: WAITING, Statut_Financier: 'Finance_En Attente Gestionnaire', Convention_de_reversement: false }, 'Installation des fonds'],
        [{ Statut_operationnel_projet: WAITING, Statut_Financier: 'Finance_En Attente Gestionnaire', Convention_de_reversement: true, Conventions_statut: '4) Convention signée de toutes les parties' }, 'Installation des fonds'],
        [{ Statut_operationnel_projet: WAITING, Statut_Financier: 'Finance_X', Convention_de_reversement: true, Conventions_statut: '2) Convention en relecture' }, 'Conventions']
      ];
      cases.forEach(([fields, column]) => {
        const p = Object.assign({ id: 1 }, fields);
        p.Statut_Macro = run(p);
        assertEqual(KS().classify(p).column, column, JSON.stringify(fields));
      });
    });

    it('le bouton ouvre la fenêtre : titre, formule dans un champ en lecture seule, « Copier la formule » en bouton principal', async function () {
      const modal = await openDialog();
      assertTrue(!!modal, 'fenêtre ouverte');
      assertEqual(modal.querySelector('h2').textContent, 'Formule Statut_Macro');
      const area = modal.querySelector('.cp-macro-code');
      assertTrue(area.readOnly, 'lecture seule');
      assertEqual(area.value, KS().MACRO_FORMULA, 'exactement la formule du module');
      assertEqual(modal.querySelectorAll('[data-cp-save]').length, 1, 'un seul bouton principal');
      assertEqual(modal.querySelector('[data-cp-save]').textContent, 'Copier la formule');
      assertTrue(modal.querySelectorAll('p').length <= 2, 'deux lignes d\'explication au plus');
      modal.querySelector('[data-cp-close]').click();
      assertTrue(dialog() === null, 'la croix referme');
    });

    it('« Copier la formule » copie, et le dit ; si la copie est refusée, la formule reste sélectionnée et on le dit', async function () {
      const modal = await openDialog();
      const original = Object.getOwnPropertyDescriptor(Navigator.prototype, 'clipboard');
      const copied = [];
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: text => { copied.push(text); return Promise.resolve(); } } });
      try {
        modal.querySelector('[data-cp-save]').click();
        await wait(20);
        assertDeepEqual(copied, [KS().MACRO_FORMULA]);
        assertIncludes(modal.querySelector('.cp-macro-status').textContent, 'Copiée');
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('refusé')) } });
        const exec = document.execCommand; document.execCommand = () => false;
        try { modal.querySelector('[data-cp-save]').click(); await wait(20); } finally { document.execCommand = exec; }
        assertIncludes(modal.querySelector('.cp-macro-status').textContent, 'Ctrl+C');
      } finally {
        if (original) Object.defineProperty(Navigator.prototype, 'clipboard', original); else delete navigator.clipboard;
        modal.remove();
      }
    });

    it('Échap referme la fenêtre ; rien n\'est écrit dans Grist (une colonne formule ne s\'écrit pas)', async function () {
      const before = window.__TEST_CALLS__.length;
      const modal = await openDialog();
      modal.querySelector('.cp-macro-copy').focus();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await wait(10);
      assertTrue(dialog() === null, 'Échap referme');
      assertEqual(window.__TEST_CALLS__.slice(before).filter(call => /Record$|Table$|Column$/.test(call.type)).length, 0, 'aucune écriture');
    });
  });

  describe('Table Notifications supprimée : le widget la traite comme absente, ne la lit pas pour classer et ne la recrée jamais', function () {
    it('CoreGrist.tableAbsent : vraie pour une table supprimée, fausse pour une table lue et pour une table REFUSÉE par une règle d\'accès', async function () {
      window.__mockDropTable('Notifications');
      await window.CoreGrist.loadAllTables();
      assertTrue(window.CoreGrist.tableAbsent('Notifications'), 'supprimée');
      assertFalse(window.CoreGrist.tableAbsent('Projets'), 'lue');
      const original = window.grist.docApi.fetchTable;
      window.grist.docApi.fetchTable = async name => { if (name === 'Notifications') throw new Error('Blocked by table read access rules'); return original(name); };
      try {
        await window.CoreGrist.loadAllTables();
        assertFalse(window.CoreGrist.tableAbsent('Notifications'), 'refusée par une règle d\'accès : pas « absente »');
      } finally { window.grist.docApi.fetchTable = original; }
    });

    it('lecture de toutes les tables et affichage des écrans sans la table : aucune écriture dans Notifications, aucune table Notifications créée', async function () {
      window.__mockDropTable('Notifications');
      const tables = await loadState();
      window.renderAdministratif(); window.renderTodo();
      const touched = window.__TEST_CALLS__.filter(call => call.table === 'Notifications');
      assertEqual(touched.length, 0, 'le widget ne recrée pas et n\'écrit pas la table Notifications');
      assertTrue(!(await window.grist.docApi.listTables()).includes('Notifications'), 'la table n\'existe toujours pas');
      assertEachOnce(tables, 'sans Notifications');
    });

    it('le classement ne lit jamais Notifications : même table présente et pleine, le statut vient de Projets', async function () {
      const tables = await loadState(t => { t.Projets.find(p => p.Acronyme === 'INNOVX').Statut_Macro = NAME_ERROR; t.Projets.find(p => p.Acronyme === 'INNOVX').Statut_operationnel_projet = WAITING; });
      // Les fixtures donnent une ligne Notifications « 1) Information… » au projet n°10 ; elle ne change pas la colonne d'un projet dont Statut_Macro est en erreur.
      assertTrue(laneCards().some(card => card.querySelector('.project-acronym').textContent === 'INNOVX'));
      assertEachOnce(tables, 'table présente');
    });

    it('Administratif : l\'onglet Notifications dit « Table Notifications absente » avec un bouton « Voir les conventions », au lieu de huit volets vides', async function () {
      window.__mockDropTable('Notifications');
      await loadState();
      window.renderAdministratif();
      const root = document.getElementById('admin-col-notif');
      const notice = root.querySelector('.absent-table');
      assertTrue(!!notice, 'ligne d\'information');
      assertIncludes(notice.textContent, 'Table Notifications absente');
      assertEqual(root.querySelectorAll('[data-toggle-panel]').length, 0, 'plus de volets vides');
      const button = notice.querySelector('button');
      assertTrue(!!button && button.textContent.trim().split(/\s+/).length <= 3, 'bouton de 3 mots au plus');
      button.click();
      assertEqual(document.querySelector('[data-admin-tab="conv"]').getAttribute('aria-selected'), 'true', 'le bouton ouvre l\'onglet Conventions');
      document.querySelector('[data-admin-tab="notif"]').click();
      await wait(150);   // laisse finir les enregistrements de préférences lancés par les clics
    });

    it('Administratif : avec la table, l\'onglet Notifications est inchangé (volets, aucune ligne « absente »)', async function () {
      await loadState();
      window.renderAdministratif();
      const root = document.getElementById('admin-col-notif');
      assertEqual(root.querySelectorAll('.absent-table').length, 0);
      assertTrue(root.querySelectorAll('[data-toggle-panel]').length > 0, 'volets présents');
    });

    it('To Do : l\'onglet Notifications dit « Table Notifications absente » avec un bouton vers les Conventions ; les autres onglets sont intacts', async function () {
      window.__mockDropTable('Notifications');
      await loadState();
      document.querySelector('[data-todo-tab="notif"]').click();
      const root = document.getElementById('todo-panels');
      assertTrue(!!root.querySelector('.absent-table'), 'ligne d\'information');
      root.querySelector('.absent-table button').click();
      assertEqual(document.querySelector('[data-todo-tab="conv"]').getAttribute('aria-selected'), 'true', 'bouton : onglet Conventions');
      assertEqual(document.getElementById('todo-panels').querySelectorAll('.absent-table').length, 0, 'aucune ligne « absente » sur les Conventions');
      document.querySelector('[data-todo-tab="notif"]').click();
      await wait(150);   // laisse finir les enregistrements de préférences lancés par les clics
    });

    it('diagnostic d\'accès : une table Notifications SUPPRIMÉE n\'est pas un problème d\'accès (pas de pastille) ; REFUSÉE, elle l\'est toujours', async function () {
      const A = window.CoreAccess;
      window.__mockDropTable('Notifications');
      await window.CoreGrist.loadAllTables();
      assertEqual(A.problems().filter(p => p.scope === 'table' && p.table === 'Notifications').length, 0, 'supprimée : rien à signaler');
      const original = window.grist.docApi.fetchTable;
      window.grist.docApi.fetchTable = async name => { if (name === 'Notifications') throw new Error('Blocked by table read access rules'); return original(name); };
      try {
        await window.CoreGrist.loadAllTables();
        assertEqual(A.problems().filter(p => p.scope === 'table' && p.table === 'Notifications').length, 1, 'refusée : signalée');
      } finally { window.grist.docApi.fetchTable = original; }
    });

    it('diagnostic d\'accès : le contrôle Kanban compte les projets « À classer » et cite la cause (formule, masqué, inconnu)', async function () {
      window.__mockDropTable('Notifications');
      await loadState(t => {
        const p = t.Projets.find(x => x.Acronyme === 'INNOVX'); p.Statut_Macro = NAME_ERROR; p.Statut_operationnel_projet = WAITING;
        const q = t.Projets.find(x => x.Acronyme === 'NOTIFY'); q.Statut_Macro = ['C']; q.Statut_operationnel_projet = WAITING;
      });
      await window.CoreGrist.loadAllTables();
      const check = window.CoreAccess.problems().find(p => p.scope === 'check' && p.pages.includes('Kanban'));
      assertTrue(!!check, 'contrôle Kanban');
      assertIncludes(check.headline, '« À classer »');
      assertIncludes(check.detail, 'Notifications');
      assertIncludes(check.detail, 'masquée');
    });
  });
})();
