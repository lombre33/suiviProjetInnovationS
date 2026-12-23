/**
 * Non-regression suite : « Où en est-il » (audit des parcours du 23/12/2026, validé par Antoine : « c'est très bien pour tout sauf finance, donc tu peux avancer ces éléments-là »).
 *
 * LA RÈGLE : depuis la fiche d'un projet, on lit d'un coup d'œil ses cinq étapes et un clic mène à SA ligne dans la bonne page.
 *  1. Les étapes disent ce que disent les pages : mêmes statuts, même ordre, un volet ajouté dans une page fait échouer la suite. Vert = validé seulement ; une OPE n'est verte que si son N° est
 *     dans le DERNIER envoi d'UB Invest. Aucun montant.
 *  2. Le clic montre toujours la ligne : malgré un filtre, un volet replié ou masqué, un lieu éteint, la partie repliée derrière « + » ; sans enregistrer un seul réglage de la personne.
 *  3. Projet précédent / suivant : l'ordre de la page d'où la fiche a été ouverte ; aux deux bouts, la flèche est grisée et dit pourquoi.
 *  4. Une saisie en cours n'est jamais perdue : la question passe d'abord, « Continuer » ne bouge rien, « Abandonner » mène où l'on allait.
 *  5. Clic molette / Ctrl + clic : la même ligne dans un nouvel onglet du navigateur.
 *  6. En création, rien de tout cela : il n'y a encore rien à situer.
 */
(function () {
  'use strict';

  const W = () => window.ProjectWay, F = () => window.ProjectFocus;
  const byId = id => document.getElementById(id);
  const modal = () => byId('cp-project-modal');
  const isOpen = () => !!modal() && !modal().classList.contains('cp-hidden');
  const step = key => modal().querySelector(`[data-way-step="${key}"]`);
  const arrow = delta => modal().querySelector(`[data-cp-sibling="${delta}"]`);
  const title = () => modal().querySelector('.cp-head h2').textContent;
  const plain = value => String(value).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const prefsWrites = () => window.__TEST_CALLS__.flatMap(call => call.actions || call).filter(action => Array.isArray(action) && action[1] === 'Preferences_Widget');
  const NOW = new Date(2026, 11, 23, 12);

  const LOT = day => `2026-12-${String(day).padStart(2, '0')}T08:00:00Z#1`;
  const sent = (id, code, day) => ({ id, N_OPE: code, Projet: `Projet ${id}`, Programme: 'Programme fictif', Financeur: 'InnovationS', Montant_attribue: 1000, Lot: LOT(day), Ligne_budgetaire: 'CRB / SO' });
  const columnar = rows => { const out = { id: rows.map(row => row.id) }; Array.from(new Set(rows.flatMap(row => Object.keys(row)))).forEach(col => { out[col] = rows.map(row => (row[col] === undefined ? null : row[col])); }); return out; };

  // Le document de test, avec un dernier envoi qui porte OPE-2026-003 (NOTIFY) mais plus OPE-2026-001 (INNOVX), présente dans l'envoi d'avant seulement.
  async function load(mutate, sends) {
    window.__mockSetTable('Import_Financements', columnar(sends || [sent(1, 'OPE-2026-001', 4), sent(2, 'OPE-2026-003', 4), sent(3, 'OPE-2026-003', 9)]));
    window.__mockSetTable('Import_Lots', columnar([{ id: 1, Lot: LOT(4), Statut: 'Valide' }, { id: 2, Lot: LOT(9), Statut: 'Valide' }]));
    const tables = await window.CoreGrist.loadAllTables();
    if (mutate) mutate(tables, acronym => tables.Projets.find(project => project.Acronyme === acronym));
    Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
    W().lastSend.reset();
    W().setClock(() => NOW);
    return tables;
  }
  const project = acronym => window.CoreState.getTable('Projets').find(row => row.Acronyme === acronym);
  const read = (acronym, key) => W().steps(project(acronym)).find(item => item.key === key);
  async function readSend(acronym) { window.ProjectModal.open(project(acronym)); await waitFor(() => W().lastSend.keys, 'dernier envoi lu'); modal().classList.add('cp-hidden'); }

  // Le vrai affichage (feuilles de style, une seule page visible), puis tout comme avant. Les volets se cherchent DANS la page : To Do a les siens, au même attribut et parfois à la même clé.
  async function onScreen(view, run) {
    const styles = [];
    for (const href of ['../style.css', '../kanban.css', '../css/administratif.css', '../css/installation.css', '../css/creation-projet.css']) {
      const style = document.createElement('style');
      style.textContent = await (await fetch(href, { cache: 'no-store' })).text();
      document.head.appendChild(style); styles.push(style);
    }
    const host = byId('app-dom'), before = host.getAttribute('style'), views = Array.from(document.querySelectorAll('.view')).map(el => [el, el.classList.contains('hidden')]);
    host.style.cssText = 'display:block;position:absolute;left:0;top:0;width:1100px';
    // La barre de la page de test n'est pas câblée partout : un clic sur un onglet y affiche sa page, comme dans le widget.
    const nav = event => { const tab = event.target.closest('.nav-btn[data-view]'); if (tab) show(tab.dataset.view); };
    const show = id => views.forEach(([el]) => el.classList.toggle('hidden', el.id !== id));
    document.addEventListener('click', nav);
    show(view);
    try { await run(show); } finally {
      document.removeEventListener('click', nav);
      F().clear();
      if (modal()) { window.WindowGuard.dismissQuestion(modal()); modal().classList.add('cp-hidden'); modal().removeAttribute('data-cp-touched'); }
      ['admin-clear-filters', 'install-clear-filters'].forEach(id => byId(id).click());
      document.querySelector('[data-admin-tab="notif"]').click();
      views.forEach(([el, was]) => el.classList.toggle('hidden', was));
      if (before == null) host.removeAttribute('style'); else host.setAttribute('style', before);
      styles.forEach(style => style.remove());
      W().setClock(null); W().lastSend.reset();
    }
  }
  const row = (root, id) => document.querySelector(`${root} [data-project-id="${id}"]`);
  const type = (id, value) => { const input = byId(id); input.value = value; fire(input, 'input'); };

  describe('Où en est-il — les étapes disent ce que disent les pages', function () {
    it('autant de mots que de volets, dans le même ordre : un volet ajouté ou renommé dans une page se voit ici', async function () {
      await load();
      window.renderAdministratif();
      const panels = side => Array.from(document.querySelectorAll(`#admin-col-${side} .admin-panel h4, #admin-hidden-panels [data-restore-panel^="${side}:"]`)).length;
      assertEqual(panels('notif'), W().NOTIF.length, 'volets des Notifications');
      assertEqual(panels('conv'), W().CONV.length, 'volets des Conventions');
      assertEqual(window.InstallationLogic.JALONS.length, W().INSTALL.length, 'étapes de l\'Installation');
      const roots = { notif: ['saisie', 'relecture', 'cto', 'compl', 'vp', 'signee', 'transmise', 'archiv'], conv: ['redaction', 'relecture', 'en signature', 'signee', 'en cours'], install: ['ligne', 'attente df', 'ope disponible', 'projet en cours', 'reliquats', 'clotur'] };
      const labels = side => Array.from(document.querySelectorAll(`#admin-col-${side} .admin-panel h4`)).map(el => plain(el.textContent));
      [['notif', W().NOTIF, labels('notif')], ['conv', W().CONV, labels('conv')], ['install', W().INSTALL, window.InstallationLogic.JALONS.map(plain)]].forEach(([key, words, pages]) => roots[key].forEach((root, at) => {
        assertIncludes(plain(words[at]), root, `mot court ${key} ${at}`);
        assertIncludes(pages[at], root, `volet ${key} ${at}`);
      }));
    });

    it('chaque statut possible : vert à partir de « signée » (notification, convention) et de « disponible » (installation), gris avant, jamais autre chose', async function () {
      const notif = ['1) Information projet saisies', '2) Notification_relecture', '3) Prette pour CTO', '4) complète', '5) envoyée pour signature VP', '6) Signée', '7) Transmise au porteur', '8) Archivee'];
      const conv = ['1) Convention en redaction', '2) Convention en relecture', '3) Convention en signature', '4) Convention signée de toutes les parties'];
      for (let at = 0; at < notif.length; at += 1) {
        await load((tables, by) => {
          tables.Notifications.find(line => line.Projet === 12).notifications_Statut = notif[at];
          by('CONVENTIX').Conventions_statut = conv[Math.min(at, 3)];
          by('CONVENTIX').Jalon_installation_fonds = window.InstallationLogic.JALONS[Math.min(at, 5)];
        });
        assertEqual(read('CONVENTIX', 'notif').state, at >= 5 ? 'done' : 'now', notif[at]);
        assertEqual(read('CONVENTIX', 'conv').state, at >= 3 ? 'done' : 'now', conv[Math.min(at, 3)]);
        assertEqual(read('CONVENTIX', 'install').state, at >= 2 ? 'done' : 'now', window.InstallationLogic.JALONS[Math.min(at, 5)]);
      }
    });

    it('rien de commencé : gris, en toutes lettres, et l\'étape mène à l\'onglet de la fiche qui la commence', async function () {
      await load((tables, by) => { by('FINANCX').Conventions_statut = ''; by('FINANCX').Convention_de_reversement = true; by('FINANCX').Statut_installation_fonds = ''; });
      const at = key => read('FINANCX', key);
      assertDeepEqual(['instance', 'notif', 'conv', 'install', 'ope'].map(key => at(key).state), ['none', 'none', 'none', 'none', 'none']);
      assertDeepEqual(['instance', 'notif', 'conv', 'install', 'ope'].map(key => at(key).text), ['À choisir', 'Pas commencée', 'À rédiger', 'Pas commencée', 'Aucune ligne']);
      assertEqual(at('conv').tab, 'conventions'); assertEqual(at('instance').tab, 'dates'); assertEqual(at('ope').tab, 'budget');
      assertFalse(!!at('notif').goto, 'aucune ligne à montrer : pas de clic qui échoue');
      assertEqual(read('NOTIFY', 'conv').text, 'Sans reversement', 'un projet sans reversement n\'attend pas de convention');
    });

    it('l\'instance : verte une fois passée, en cours tant qu\'elle est à venir (le jour même compte comme passé)', async function () {
      const day = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
      for (const [value, state] of [[day(2026, 12, 22), 'done'], [day(2026, 12, 23), 'done'], [day(2026, 12, 24), 'now'], [null, 'now']]) {
        await load(tables => { tables.Suivi_Instance[0].date = value; });
        assertEqual(read('INNOVX', 'instance').state, state, String(value));
        assertEqual(read('INNOVX', 'instance').text, 'Comité innovation#3');
      }
    });

    it('l\'OPE n\'est verte que si son N° est dans le DERNIER envoi : un envoi plus ancien ne compte pas, sans numéro non plus', async function () {
      await load((tables, by) => { by('CONVENTIX').Ligne_OPE = ['L', 2, 3]; by('FINANCX').Ligne_OPE = ['L', 2]; tables.Lignes_OPE[1].N_OPE = ''; });
      assertEqual(read('NOTIFY', 'ope').state, 'none', 'avant la lecture de l\'envoi : jamais vert d\'avance');
      await readSend('NOTIFY');
      assertEqual(read('NOTIFY', 'ope').state, 'done'); assertEqual(read('NOTIFY', 'ope').text, 'OPE-2026-003');
      assertEqual(read('INNOVX', 'ope').state, 'warn', 'un N° saisi que le dernier envoi ne porte pas : orange, à vérifier (Antoine, 23/12) ; l\'envoi d\'avant ne compte pas'); assertEqual(read('INNOVX', 'ope').text, 'Pas dans l\'envoi');
      assertEqual(read('FINANCX', 'ope').text, 'Sans numéro'); assertEqual(read('FINANCX', 'ope').state, 'none');
      assertEqual(read('CONVENTIX', 'ope').text, '1 sur 2 dans l\'envoi', 'deux lignes, une seule dans l\'envoi'); assertEqual(read('CONVENTIX', 'ope').state, 'none');
      await load((tables, by) => { by('CONVENTIX').Ligne_OPE = ['L', 1, 3]; });
      await readSend('NOTIFY');
      assertEqual(read('CONVENTIX', 'ope').text, '1 sur 2 dans l\'envoi'); assertEqual(read('CONVENTIX', 'ope').state, 'warn', 'deux N° saisis, un seul dans l\'envoi');
      window.ProjectModal.open(project('INNOVX')); await waitFor(() => modal().querySelector('[data-way-step="ope"].is-warn'), 'étape orange dans la fiche');
      const step = modal().querySelector('[data-way-step="ope"]'), ink = document.createElement('i'); ink.style.color = 'var(--warning-ink)'; modal().appendChild(ink);
      assertEqual(getComputedStyle(step.querySelector('.cp-way-text')).color, getComputedStyle(ink).color); assertIncludes(step.getAttribute('aria-label'), 'à vérifier'); ink.remove(); modal().classList.add('cp-hidden');
      window.CoreState.getTable('Projets').forEach(item => W().steps(item).forEach(s => assertFalse(/€|\d[\s  ]\d{3}/.test(s.text + s.title), `aucun montant : ${s.title}`)));
    });

    it('un envoi illisible ne casse rien : le N° reste affiché, en gris, avec sa raison ; un import le fait relire', async function () {
      await load();
      window.__mockDropTable('Import_Financements');
      window.ProjectModal.open(project('NOTIFY'));
      await waitFor(() => W().lastSend.keys, 'essai de lecture');
      assertEqual(read('NOTIFY', 'ope').text, 'OPE-2026-003'); assertEqual(read('NOTIFY', 'ope').state, 'none');
      assertFalse(/dans le dernier envoi/.test(read('NOTIFY', 'ope').title) && !/pas pu/.test(read('NOTIFY', 'ope').title), 'ne prétend pas l\'avoir lu');
      window.__mockSetTable('Import_Financements', columnar([sent(3, 'OPE-2026-003', 9)]));
      window.dispatchEvent(new CustomEvent('tables-refreshed', { detail: { source: 'import' } }));
      window.ProjectModal.open(project('NOTIFY'));
      await waitFor(() => read('NOTIFY', 'ope').state === 'done', 'relu après un import');
      modal().classList.add('cp-hidden'); W().lastSend.reset(); W().setClock(null);
    });
  });

  describe('Où en est-il — un clic montre la ligne du projet', function () {
    // [bouton de la fiche, page, zone, projet, ce qui cacherait sa ligne]
    const HIDERS = {
      recherche: { notif: () => type('admin-filter-search', 'zzzz'), conv: () => type('admin-filter-search', 'zzzz'), install: () => type('install-filter-search', 'zzzz') }
    };
    const GOALS = [['notif', 'view-administratif', '#admin-col-notif', 'SIGNEX'], ['conv', 'view-administratif', '#admin-col-conv', 'CONVENTIX'], ['install', 'view-installation-fonds', '#install-zones', 'COURSIX']];

    GOALS.forEach(([key, view, root, acronym]) => {
      it(`${F().DESTINATIONS[key].label} : la page s'ouvre sur la ligne, entourée, même si la recherche ou un volet la cache ; aucun réglage n'est enregistré`, async function () {
        await load((tables, by) => { by('COURSIX').Jalon_installation_fonds = '5) Reliquats à traiter'; });
        await onScreen('view-projects', async () => {
          window.renderAdministratif(); window.renderInstallation();
          HIDERS.recherche[key]();
          const id = String(project(acronym).id);
          assertEqual(row(root, id), null, 'la recherche la cache');
          await wait(700); // l'enregistrement différé de la recherche, qui n'est pas en cause ici
          window.ProjectModal.open(project(acronym));
          assertEqual(title(), acronym, 'le titre dit quel projet');
          const before = prefsWrites().length;
          step(key).click();
          assertFalse(isOpen(), 'la fiche se ferme');
          assertFalse(byId(view).classList.contains('hidden'), 'la page est affichée');
          const line = row(root, id);
          assertTrue(!!line && line.getClientRects().length > 0, 'la ligne est là, visible');
          assertTrue(line.classList.contains('is-here'), 'entourée');
          assertTrue(line.contains(document.activeElement), 'le clavier y est aussi');
          assertIncludes(byId('toast').textContent, 'même si vos filtres le cachent');
          await wait(700);
          assertEqual(prefsWrites().length, before, 'aucun réglage écrit');
          // La personne reprend la main : son filtre redevient la règle.
          type(key === 'install' ? 'install-filter-search' : 'admin-filter-search', 'zzz');
          assertEqual(row(root, id), null, 'un filtre changé : le projet invité s\'en va');
        });
      });
    });

    it('un volet replié ou masqué s\'ouvre pour lui ; changer de page le remet comme la personne l\'avait laissé', async function () {
      await load();
      await onScreen('view-administratif', async () => {
        window.renderAdministratif();
        const key = document.querySelector('#admin-col-notif [data-project-id="11"]').closest('.admin-panel').querySelector('[data-toggle-panel]').dataset.togglePanel;
        const toggle = () => document.querySelector(`#view-administratif [data-toggle-panel="${key}"]`), open = () => toggle().getAttribute('aria-expanded') === 'true';
        if (open()) toggle().click();
        F().open('notif', 11);
        assertTrue(open() && row('#admin-col-notif', 11).getClientRects().length > 0, 'replié : ouvert pour lui');
        document.querySelector('.nav-btn[data-view="view-administratif"]').click();
        await wait(20);
        assertFalse(open(), 'il redevient replié');
        F().open('notif', 11);
        toggle().click();
        assertFalse(open(), 'un clic sur le volet ouvert le replie (jamais deux clics)');
        toggle().click();
        document.querySelector(`#view-administratif [data-hide-panel="${key}"]`).click();
        assertEqual(toggle(), null, 'masqué');
        F().open('notif', 11);
        assertTrue(!!row('#admin-col-notif', 11), 'masqué : montré pour lui');
        assertFalse(!!document.querySelector(`#view-administratif [data-restore-panel="${key}"]`), 'et sorti de la liste des volets masqués');
        F().clear(); window.renderAdministratif();
        document.querySelector(`#view-administratif [data-restore-panel="${key}"]`).click();
      });
    });

    it('Installation : un lieu éteint ne cache pas la carte qu\'on vient voir', async function () {
      await load();
      await onScreen('view-installation-fonds', async () => {
        window.renderInstallation();
        const other = document.querySelector('[data-install-lieu="autre"]');
        if (other.getAttribute('aria-pressed') === 'true') other.click();
        assertEqual(row('#install-zones', 10), null, 'INNOVX est installé ailleurs que chez DIESE : caché');
        F().open('install', 10);
        assertTrue(!!row('#install-zones', 10) && row('#install-zones', 10).getClientRects().length > 0);
      });
    });

    it('un projet sans ligne dans la page : un message le dit, jamais un clic muet ; une adresse inconnue est ignorée', async function () {
      await load();
      await onScreen('view-projects', async () => {
        assertFalse(F().open('notif', 13), 'FINANCX n\'a pas de notification');
        assertIncludes(byId('toast').textContent, 'FINANCX n\'a pas de ligne dans Notifications');
        ['', 'notif', 'notif:', 'notif:abc', 'autre:3', 'notif:3;x', null].forEach(value => assertEqual(F().parse(value), null, String(value)));
      });
    });

    it('chaque destination a sa page, son onglet et une étape qui y mène', async function () {
      await load();
      const used = new Set(window.CoreState.getTable('Projets').flatMap(item => W().steps(item)).map(item => item.goto).filter(Boolean).map(value => F().parse(value).key));
      assertDeepEqual(Object.keys(F().DESTINATIONS).filter(key => !used.has(key)), [], 'destinations sans étape');
      Object.values(F().DESTINATIONS).forEach(goal => {
        assertTrue(!!byId(goal.view), goal.view); assertTrue(!!document.querySelector(goal.root), goal.root);
        Object.entries(goal.tabs).forEach(([attr, value]) => assertTrue(!!document.querySelector(`#${goal.view} [${attr}="${value}"]`), `${attr}=${value}`));
      });
    });
  });

  describe('Où en est-il — projet précédent et suivant', function () {
    it('l\'ordre est celui de la page d\'où l\'on vient ; aux deux bouts la flèche est grisée et dit pourquoi ; l\'onglet reste le même', async function () {
      await load();
      await onScreen('view-administratif', async () => {
        window.renderAdministratif();
        document.querySelectorAll('#admin-col-notif [data-toggle-panel][aria-expanded="false"]').forEach(button => document.querySelector(`#view-administratif [data-toggle-panel="${button.dataset.togglePanel}"]`).click());
        const order = Array.from(document.querySelectorAll('#admin-col-notif [data-project-id]')).map(el => el.dataset.projectId).filter((id, at, all) => all.indexOf(id) === at);
        assertTrue(order.length >= 3, `projets à l'écran : ${order.length}`);
        const by = id => window.CoreState.getTable('Projets').find(item => String(item.id) === id);
        window.ProjectModal.open(by(order[0]), { tab: 'dates' });
        assertTrue(arrow(-1).disabled, 'premier : pas de précédent');
        assertIncludes(arrow(-1).title, 'Premier projet de la liste');
        order.slice(1).forEach((id, at) => {
          assertIncludes(arrow(1).title, window.CoreUtils.projectName(by(id)), 'la flèche dit où elle mène');
          arrow(1).click();
          assertEqual(title(), window.CoreUtils.projectName(by(id)));
          assertEqual(modal().querySelector('.cp-box').getAttribute('aria-label'), title(), 'le lecteur d\'écran aussi');
          assertEqual(modal().querySelector('.cp-sib-count').textContent, `${at + 2} sur ${order.length}`);
          assertEqual(modal().dataset.activeTab, 'dates', 'le même onglet, pour comparer');
          assertEqual(modal().querySelector('#cp-Acronyme').value, by(id).Acronyme, 'la fiche est bien la sienne');
        });
        assertTrue(arrow(1).disabled); assertIncludes(arrow(1).title, 'Dernier projet de la liste');
        arrow(-1).click();
        assertEqual(title(), window.CoreUtils.projectName(by(order[order.length - 2])), 'et retour');
      });
    });

    it('ouvert hors d\'une liste (projet absent de l\'écran, un seul projet) : aucune flèche', async function () {
      await load();
      await onScreen('view-administratif', async () => {
        window.renderAdministratif();
        window.ProjectModal.open(project('FINANCX'));
        assertTrue(modal().querySelector('[data-cp-siblings]').hidden, 'pas dans la page : pas de flèche');
      });
    });
  });

  describe('Où en est-il — une saisie en cours n\'est jamais perdue', function () {
    const ask = () => modal().querySelector('.cp-abandon');
    async function typing(run) {
      await load();
      await onScreen('view-administratif', async () => {
        window.renderAdministratif();
        document.querySelectorAll('#admin-col-notif [data-toggle-panel][aria-expanded="false"]').forEach(button => document.querySelector(`#view-administratif [data-toggle-panel="${button.dataset.togglePanel}"]`).click());
        window.ProjectModal.open(project('NOTIFY'));
        const field = modal().querySelector('#cp-Projet');
        field.focus(); setValue(field, 'Titre en cours de saisie');
        window.EscapeClose.markTouched(modal()); // une vraie frappe pose ce repère (un évènement fabriqué ne le pose pas : js/core/escape-close.js)
        await run(field);
      });
    }

    it('projet suivant : la question d\'abord ; « Continuer » garde la fiche et la saisie, « Abandonner » passe au suivant', async function () {
      await typing(async field => {
        const live = () => [1, -1].map(arrow).find(button => !button.disabled);
        live().click();
        assertTrue(!!ask(), 'la question est posée'); assertEqual(title(), 'NOTIFY');
        ask().querySelector('[data-cp-abandon-keep]').click();
        assertEqual(ask(), null); assertEqual(title(), 'NOTIFY'); assertEqual(field.value, 'Titre en cours de saisie');
        live().click();
        ask().querySelector('[data-cp-abandon-go]').click();
        assertTrue(isOpen() && title() !== 'NOTIFY', 'la fiche suivante, sans refermer la fenêtre');
        assertTrue(modal().querySelector('#cp-Projet').value !== 'Titre en cours de saisie');
        live().click();
        assertEqual(ask(), null, 'rien de saisi dans celle-ci : aucune question');
      });
    });

    it('une étape : même question ; abandonner ferme la fiche et montre la ligne ; rien n\'est écrit', async function () {
      await typing(async () => {
        const before = window.__TEST_CALLS__.length;
        step('install').click();
        assertTrue(!!ask() && isOpen(), 'la question est posée'); assertTrue(byId('view-installation-fonds').classList.contains('hidden'), 'on n\'est pas parti');
        ask().querySelector('[data-cp-abandon-go]').click();
        assertFalse(isOpen()); assertTrue(!!row('#install-zones', 11) && row('#install-zones', 11).classList.contains('is-here'));
        assertEqual(window.__TEST_CALLS__.length, before, 'aucune écriture');
      });
    });

    it('après « Continuer », la croix ferme la fiche sans emmener ailleurs', async function () {
      await typing(async () => {
        step('install').click();
        ask().querySelector('[data-cp-abandon-keep]').click();
        modal().querySelector('[data-cp-close]').click();
        ask().querySelector('[data-cp-abandon-go]').click();
        assertFalse(isOpen()); assertTrue(byId('view-installation-fonds').classList.contains('hidden'), 'toujours sur la page de départ');
      });
    });

    it('passer d\'un onglet de la fiche à l\'autre par une étape n\'est pas une saisie', async function () {
      await load();
      await onScreen('view-administratif', async () => {
        window.renderAdministratif();
        window.ProjectModal.open(project('NOTIFY'));
        // Un évènement fabriqué ne pose jamais le repère « modifiée » : la règle se vérifie sur la liste des boutons neutres que lit un vrai clic.
        modal().querySelectorAll('button[data-way-step], [data-cp-sibling]').forEach(button => assertTrue(button.matches(window.EscapeClose.NEUTRAL_BUTTON), `${button.getAttribute('aria-label')} : se déplacer n'est pas modifier`));
        step('ope').click();
        assertEqual(modal().dataset.activeTab, 'budget');
        step('instance').click();
        assertEqual(modal().dataset.activeTab, 'dates');
        modal().querySelector('[data-cp-close]').click();
        assertFalse(isOpen(), 'aucune question');
      });
    });
  });

  describe('Où en est-il — nouvel onglet, création', function () {
    const NT = () => window.NewTab;
    it('Ctrl + clic et clic molette sur une étape : la page, l\'onglet et la ligne partent dans un nouvel onglet, la fiche reste ouverte', async function () {
      await load();
      await onScreen('view-projects', async () => {
        const original = window.open, delay = NT().config.ackTimeoutMs, calls = [];
        window.open = function () { calls.push(Array.from(arguments)); return null; };
        NT().config.ackTimeoutMs = 3600000;
        try {
          window.SuiviApp.wireNewTabNav(); NT().reset(); localStorage.removeItem(NT()._internals.REQUEST_KEY);
          NT().setEnvironment({ referrer: 'https://grist.example.org/o/equipe/AbCd1234/Suivi/p/4', ancestorOrigin: 'https://grist.example.org', widgetUrl: 'https://widgets.example.org/suivi/' });
          window.ProjectModal.open(project('CONVENTIX'));
          assertDeepEqual(NT().targetOf(step('conv')), { view: 'view-administratif', tabs: { 'data-admin-tab': 'conv' }, goto: 'conv:12' });
          assertDeepEqual(NT().targetOf(step('install').querySelector('.cp-way-text')), { view: 'view-installation-fonds', tabs: {}, goto: 'install:12' });
          assertEqual(NT().targetOf(step('ope')), null, 'un onglet de la fiche n\'est pas une page');
          const list = () => JSON.parse(localStorage.getItem(NT()._internals.REQUEST_KEY) || '[]');
          step('conv').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }));
          step('install').dispatchEvent(new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 }));
          await waitFor(() => list().length === 2, 'demandes déposées');
          assertDeepEqual(list().map(item => item.goto), ['conv:12', 'install:12'], 'les deux demandes portent la ligne');
          assertEqual(calls.length, 2, 'deux onglets');
          // L'autre onglet du navigateur prend la demande (un onglet ne prend jamais la sienne).
          localStorage.setItem(NT()._internals.REQUEST_KEY, JSON.stringify([Object.assign(list()[0], { from: 'autre-onglet' })]));
          const target = NT().takeTarget();
          assertDeepEqual(target, { view: 'view-administratif', tabs: { 'data-admin-tab': 'conv' }, goto: 'conv:12' });
          localStorage.setItem(NT()._internals.REQUEST_KEY, JSON.stringify([{ id: 'q', view: 'view-administratif', at: Date.now(), from: 'autre-onglet', goto: 'conv:12"><b>' }]));
          assertDeepEqual(NT().takeTarget(), { view: 'view-administratif', tabs: {} }, 'une adresse mal formée est jetée');
          assertTrue(isOpen(), 'la fiche n\'a pas bougé');
          // Au démarrage du nouvel onglet : la page, son onglet, puis la ligne.
          modal().classList.add('cp-hidden');
          window.SuiviApp.openRequestedView(target);
          await window.SuiviApp.applyPendingTabs();
          assertTrue(!!row('#admin-col-conv', 12) && row('#admin-col-conv', 12).classList.contains('is-here'), 'le nouvel onglet montre la ligne');
        } finally { window.open = original; NT().config.ackTimeoutMs = delay; localStorage.removeItem(NT()._internals.REQUEST_KEY); NT().reset(); }
      });
    });

    it('en création : ni étapes, ni flèches ; et la fiche d\'un projet les retrouve ensuite', async function () {
      await load();
      window.ProjectModal.open(null);
      assertTrue(modal().querySelector('[data-cp-way-bar]').hidden); assertTrue(modal().querySelector('[data-cp-siblings]').hidden);
      assertEqual(title(), 'Créer un projet');
      window.ProjectModal.open(project('NOTIFY'));
      assertFalse(modal().querySelector('[data-cp-way-bar]').hidden);
      assertEqual(modal().querySelectorAll('[data-way-step]').length, W().ORDER.length);
      assertEqual(W().ORDER.join(' > '), 'instance > notif > conv > install > ope', 'la convention avant l\'installation (choix d\'Antoine, 23/12/2026)');
      modal().classList.add('cp-hidden'); W().setClock(null); W().lastSend.reset();
    });
  });
})();
