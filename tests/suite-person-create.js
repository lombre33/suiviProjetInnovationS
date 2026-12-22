/**
 * Non-regression suite : « + Créer une personne » dans TOUTES les listes où l'on choisit une personne (composant commun js/components/person-create.js,
 * demande d'Antoine du 03/12/2026 : « à chaque fois que l'on doit choisir une personne dans une liste, un bouton pour la créer, qui rappelle la modale de création de
 * personne déjà disponible » ; la modale ODJ des Instances en premier, mais partout).
 *
 * Inventaire des sélecteurs de personne et ce que chacun fait de la personne créée :
 *   modale projet (porteurs 1 à 3, VP porteur, accompagnateur) → le champ la retient · Instances : présenté par, invité d'un point, invité de la séance, relecteurs du CR,
 *   invités permanents → comme si on l'avait cliquée dans la liste · Administratif : responsables du next step → tagguée · To Do : « Qui êtes-vous ? » → c'est « moi ».
 * Pas concernés (ce sont des FILTRES, pas des choix d'une personne à enregistrer) : « Voir : … » du To Do, filtres de l'Annuaire.
 */
(function () {
  'use strict';

  const modalEl = () => document.getElementById('cp-person-modal');
  const calls = (type, table) => window.__TEST_CALLS__.filter(c => c.type === type && c.table === table);
  const POSTE = 'Responsable innovation  Pôle valorisation - LAB1 - DIR1 - UBX 1';

  async function loadFixtureState() {
    const tables = await window.CoreGrist.loadAllTables();
    Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
    return tables;
  }

  // Remplit la fiche ouverte (nom et prénom ne sont écrasés que s'ils sont donnés) puis l'enregistre ; rend la ligne créée dans Grist.
  async function fillAndSave({ nom, prenom, email } = {}) {
    const modal = modalEl();
    assertTrue(!!modal, 'la modale « Créer une personne » doit être ouverte');
    if (nom != null) setValue(modal.querySelector('#cpp-nom'), nom);
    if (prenom != null) setValue(modal.querySelector('#cpp-prenom'), prenom);
    if (email != null) setValue(modal.querySelector('#cpp-email'), email);
    const poste = modal.querySelector('#cpp-poste');
    setValue(poste, 'Responsable');
    fire(poste, 'input');
    Array.from(poste.parentElement.querySelector('.cp-ref-list').querySelectorAll('button')).find(b => b.textContent === POSTE).click();
    await modal.querySelector('[data-cp-save]').onclick();
    const added = calls('AddRecord', 'Annuaire');
    return added[added.length - 1];
  }
  // Comme Grist : la ligne relue après l'écriture porte le nom calculé (nom_et_Prenom = « Prénom NOM » pour les lignes qui n'en ont pas encore). Rendu au retour du test.
  let restoreNames = null;
  function withComputedNames() {
    if (restoreNames) return;
    const api = window.CoreGrist.gristInstance.docApi, original = api.fetchTable;
    api.fetchTable = async function (name) {
      const table = await original.call(api, name);
      if (name === 'Annuaire') table.id.forEach((id, i) => { if (!table.nom_et_Prenom[i]) table.nom_et_Prenom[i] = `${table.Prenom[i]} ${table.NOM[i]}`; });
      return table;
    };
    restoreNames = () => { api.fetchTable = original; restoreNames = null; };
  }
  // Menu qui défile : la page est affichée avec son CSS le temps du test (les tests ne chargent aucun CSS et masquent #app-dom, voir tests/index.html).
  async function withLayout(fn) {
    const css = await (await fetch('../css/instances.css', { cache: 'no-store' })).text();
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
    const host = document.getElementById('app-dom'), before = host.getAttribute('style');
    host.style.cssText = 'display:block;position:absolute;left:0;top:0;width:1600px';
    const view = document.getElementById('view-instances'), wasHidden = view.classList.contains('hidden');
    view.classList.remove('hidden');
    try { await fn(); } finally {
      view.classList.toggle('hidden', wasHidden);
      if (before == null) host.removeAttribute('style'); else host.setAttribute('style', before);
      style.remove();
    }
  }
  // Annuaire de la page Instances : Chloé et Dana n'existent que dans CoreState (suite-instances.js) ; sans elles dans Grist, la prochaine personne créée recevrait le numéro de Chloé.
  const toColumns = rows => {
    const cols = {};
    rows.forEach(r => Object.keys(r).forEach(k => { cols[k] = []; }));
    Object.keys(cols).forEach(k => { cols[k] = rows.map(r => (r[k] === undefined ? null : r[k])); });
    return cols;
  };
  const seedAnnuaire = tables => window.__mockSetTable('Annuaire', toColumns(tables.Annuaire));
  const cancelModal = () => modalEl().querySelector('[data-cp-cancel]').onclick();
  const closeModalCross = () => modalEl().querySelector('[data-cp-close]').onclick();
  const closeAnyModal = () => { const m = modalEl(); if (m) m.remove(); };

  describe('« + Créer une personne » — composant commun (PersonCreate)', function () {
    it('le libellé reprend le nom tapé ; l\'entrée porte le marqueur data-create-person et se met à jour avec la recherche', function () {
      assertEqual(window.PersonCreate.entryLabel(''), '+ Créer une personne');
      assertEqual(window.PersonCreate.entryLabel('  Claire   Dupont '), '+ Créer une personne « Claire Dupont »');
      const host = document.createElement('div');
      host.innerHTML = window.PersonCreate.entryHtml({ query: 'Dupont', cls: 'mi pcreate', attrs: 'data-act="person-new"' });
      const button = host.querySelector('button[data-create-person]');
      assertEqual(button.type, 'button');
      assertEqual(button.dataset.createPerson, 'Dupont');
      assertEqual(button.className, 'mi pcreate');
      assertEqual(button.dataset.act, 'person-new');
      window.PersonCreate.sync(host, 'Claire Martin');
      assertEqual(button.dataset.createPerson, 'Claire Martin');
      assertIncludes(button.textContent, 'Claire Martin');
      window.PersonCreate.sync(host, '');
      assertEqual(button.textContent, '+ Créer une personne');
    });

    it('un nom tapé qui contient du HTML reste du texte (jamais interprété)', function () {
      const host = document.createElement('div');
      host.innerHTML = window.PersonCreate.entryHtml({ query: '<img src=x onerror=alert(1)>' });
      assertEqual(host.querySelectorAll('img').length, 0);
      assertIncludes(host.querySelector('button').textContent, '<img src=x');
    });

    it('create() ouvre la modale préremplie, puis rend { id, name, row } et appelle onCreated une seule fois', async function () {
      await loadFixtureState();
      const got = [];
      const pending = window.PersonCreate.create({ query: 'Claire Dupont', onCreated: person => got.push(person) });
      assertEqual(modalEl().querySelector('#cpp-nom').value, 'Dupont', 'nom déduit du texte tapé');
      assertEqual(modalEl().querySelector('#cpp-prenom').value, 'Claire');
      const call = await fillAndSave();
      const person = await pending;
      assertEqual(got.length, 1, 'onCreated appelé une fois');
      assertEqual(person.id, call.id, 'l\'identifiant est celui que Grist a rendu');
      assertEqual(got[0].id, call.id);
      assertEqual(got[0].name, 'Claire Dupont', 'sans nom calculé par Grist : « Prénom NOM »');
      assertTrue(window.CoreState.getTable('Annuaire').some(r => Number(r.id) === call.id), 'la personne est déjà dans CoreState.Annuaire quand onCreated est appelé');
    });

    it('le nom affiché est celui que Grist calcule (nom_et_Prenom relu après l\'écriture), pas seulement ce qui vient d\'être saisi', async function () {
      await loadFixtureState();
      const api = window.CoreGrist.gristInstance.docApi, original = api.fetchTable;
      api.fetchTable = async function (name) {
        const table = await original.call(api, name);
        if (name === 'Annuaire') { const last = table.id.length - 1; table.nom_et_Prenom[last] = 'Claire DUPONT'; }
        return table;
      };
      try {
        const pending = window.PersonCreate.create({ query: 'Claire Dupont' });
        await fillAndSave();
        const person = await pending;
        assertEqual(person.name, 'Claire DUPONT');
        assertEqual(window.CoreState.getTable('Annuaire').find(r => Number(r.id) === person.id).nom_et_Prenom, 'Claire DUPONT', 'la ligne gardée en mémoire porte le nom calculé');
      } finally { api.fetchTable = original; }
    });

    it('Annuler ou fermer sans enregistrer : rien n\'est créé, onCreated n\'est pas appelé, create() rend null', async function () {
      await loadFixtureState();
      let called = 0;
      const one = window.PersonCreate.create({ query: 'Claire Dupont', onCreated: () => { called += 1; } });
      cancelModal();
      assertEqual(await one, null);
      const two = window.PersonCreate.create({ query: '', onCreated: () => { called += 1; } });
      closeModalCross();
      assertEqual(await two, null);
      assertEqual(called, 0);
      assertEqual(modalEl(), null, 'la modale est fermée');
      assertEqual(calls('AddRecord', 'Annuaire').length, 0, 'aucune écriture dans Grist');
    });

    it('rouvrir la fiche pendant qu\'une autre attend : la première est abandonnée (sa promesse se termine), pas laissée en suspens', async function () {
      await loadFixtureState();
      const first = window.PersonCreate.open({ query: 'Un' });
      const second = window.PersonCreate.open({ query: 'Deux' });
      assertEqual(await first, null);
      assertEqual(modalEl().querySelector('#cpp-nom').value, 'Deux');
      cancelModal();
      assertEqual(await second, null);
    });

    it('l\'Annuaire est prévenu (directory-changed, created) ; la modale d\'édition garde son comportement', async function () {
      await loadFixtureState();
      const seen = [];
      const listener = event => seen.push(event.detail);
      window.addEventListener('directory-changed', listener);
      try {
        const pending = window.PersonCreate.create({ query: 'Claire Dupont' });
        const call = await fillAndSave();
        await pending;
        assertEqual(seen.length, 1);
        assertEqual(seen[0].table, 'Annuaire');
        assertEqual(seen[0].id, call.id);
        assertEqual(seen[0].created, true);
        // Modifier une fiche : onSaved / onCancel s'appliquent aussi, la fiche reste modifiable comme avant.
        const person = window.CoreState.getTable('Annuaire').find(r => r.NOM === 'Martin');
        let saved = null;
        window.openEditPersonModal(person, null, { onSaved: row => { saved = row; } });
        const phone = modalEl().querySelector('#cpp-tel');
        phone.value = '04 99 00 00 01'; // une modification : sans elle, rien n'est écrit ni annoncé (22/12/2026, écrire seulement ce qui change)
        await modalEl().querySelector('[data-cp-save]').onclick();
        assertEqual(saved && saved.id, person.id);
        assertEqual(seen[1].created, false);
      } finally { window.removeEventListener('directory-changed', listener); }
    });
  });

  describe('« + Créer une personne » — modale projet (porteurs, VP, accompagnateur)', function () {
    const refInput = key => document.querySelector(`#cp-project-modal input[data-ref="${key}"]`);
    const listOf = input => input.parentElement.querySelector('.cp-ref-list');
    const entries = list => Array.from(list.querySelectorAll('button'));

    it('chacun des cinq champs personne propose « + Créer une personne » en DERNIÈRE entrée, même quand des personnes correspondent', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      ['Porteur_1', 'Porteur_2', 'Porteur_3', 'VP_porteur_signataire_notif', 'Accompagnateur'].forEach(key => {
        const input = refInput(key);
        fire(input, 'focus');
        const list = listOf(input), all = entries(list);
        assertTrue(all.length >= 3, `${key} : des personnes ET l'entrée de création`);
        const last = all[all.length - 1];
        assertTrue(last.hasAttribute('data-create-person'), `${key} : l'entrée de création est la dernière`);
        assertEqual(last.textContent, '+ Créer une personne');
        assertEqual(all.filter(b => b.hasAttribute('data-create-person')).length, 1, `${key} : une seule entrée de création`);
        setValue(input, 'ali');
        fire(input, 'input');
        const filtered = entries(list);
        assertTrue(filtered.some(b => b.textContent === 'Alice Martin'), `${key} : la recherche trouve Alice`);
        assertTrue(filtered[filtered.length - 1].hasAttribute('data-create-person'), `${key} : l'entrée reste la dernière après une recherche`);
        assertIncludes(filtered[filtered.length - 1].textContent, '« ali »');
      });
    });

    it('un clic ouvre la fiche préremplie, puis le champ retient la personne créée (nom affiché et identifiant Grist)', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      const input = refInput('Porteur_1');
      setValue(input, 'Claire Dupont');
      fire(input, 'input');
      entries(listOf(input)).find(b => b.hasAttribute('data-create-person')).click();
      assertEqual(modalEl().querySelector('#cpp-nom').value, 'Dupont');
      // Porteur 1 : l'email est exigé (03/12/2026, détail dans suite-project-modal-email-porteur.js).
      const call = await fillAndSave({ email: 'claire.dupont@example.org' });
      assertEqual(input.value, 'Claire Dupont');
      assertEqual(input.dataset.id, String(call.id), 'le champ porte l\'identifiant réellement créé (une référence, jamais du texte)');
      assertTrue(input.closest('.cp-ref').classList.contains('cp-ref-has-value'), 'la pastille de la personne est affichée');
    });

    it('annuler la fiche laisse le champ vide et la liste utilisable', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      const input = refInput('Accompagnateur');
      fire(input, 'focus');
      entries(listOf(input)).find(b => b.hasAttribute('data-create-person')).click();
      cancelModal();
      assertEqual(input.dataset.id || '', '');
      assertEqual(calls('AddRecord', 'Annuaire').length, 0);
    });

    it('le clavier atteint l\'entrée : ↓ jusqu\'à la dernière ligne puis Entrée ouvre la fiche', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      const input = refInput('Porteur_2');
      fire(input, 'focus');
      const n = entries(listOf(input)).length;
      for (let i = 0; i < n; i += 1) fireKey(input, 'ArrowDown');
      fireKey(input, 'Enter');
      assertTrue(!!modalEl(), 'Entrée sur « + Créer une personne » ouvre la modale');
      cancelModal();
    });
  });

  describe('« + Créer une personne » — Instances (ordre du jour, invités, paramétrage)', function () {
    const root = () => document.getElementById('instances-root');
    const q = sel => root().querySelector(sel);
    const qa = sel => Array.from(root().querySelectorAll(sel));
    const setup = opts => {
      withComputedNames();
      return window.__instancesTestSetup(Object.assign({ tables: seedAnnuaire }, opts || {}));
    };
    const bySel = (act, attrs) => `[data-act="${act}"]` + Object.keys(attrs || {}).map(k => `[data-${k}="${attrs[k]}"]`).join('');
    const click = (act, attrs) => { const el = q(bySel(act, attrs)); if (!el) throw new Error(`Bouton introuvable : ${act}`); fireMouse(el, 'click'); };
    const step = key => click('step', { v: key });
    const menuEntry = () => q('.in-menu [data-create-person]');
    const menuItems = () => qa('.in-menu > *').filter(el => el.classList.contains('in-mi'));

    it('chaque menu de personnes se termine par « + Créer une personne » (présenté par, invité du point, invité de la séance, relecteurs, invités permanents)', async function () {
      await setup();
      step('odj');
      const lastIsCreate = label => {
        const menu = q('.in-menu');
        assertTrue(!!menu, `${label} : menu ouvert`);
        const last = menu.lastElementChild;
        assertTrue(last.hasAttribute('data-create-person'), `${label} : l'entrée de création est la dernière`);
        assertEqual(last.textContent, '+ Créer une personne');
        assertEqual(menu.querySelectorAll('[data-create-person]').length, 1, `${label} : une seule entrée`);
        assertTrue(last.classList.contains('in-mi') && last.classList.contains('in-pcreate'), `${label} : mise en forme du menu`);
      };
      click('menu', { v: 'pres:1' }); lastIsCreate('Présenté par');
      click('menu', { v: 'inv:1' }); lastIsCreate('Invité du point');
      step('invites');
      click('menu', { v: 'addGuest' }); lastIsCreate('Invité de la séance');
      click('settings-open');
      click('menu', { v: 'relpick' }); lastIsCreate('Relecteurs du compte rendu');
      click('menu', { v: 'permpick' }); lastIsCreate('Invités permanents');
    });

    it('la recherche du menu ne masque jamais l\'entrée, qui reprend le texte tapé ; une recherche sans résultat ne laisse qu\'elle', async function () {
      await setup();
      step('odj');
      click('menu', { v: 'pres:1' });
      const search = q('.in-menu input[data-filter]');
      setValue(search, 'zzzz');
      fire(search, 'input');
      const visible = menuItems().filter(b => b.style.display !== 'none');
      assertEqual(visible.length, 1, 'rien ne correspond : il ne reste que la création');
      assertTrue(visible[0].hasAttribute('data-create-person'));
      assertIncludes(visible[0].textContent, '« zzzz »');
      assertEqual(visible[0].dataset.createPerson, 'zzzz');
    });

    it('présenté par : la personne créée présente le point (et est invitée, comme toute personne hors liste par défaut) ; le texte cherché préremplit la fiche', async function () {
      await setup();
      step('odj');
      click('menu', { v: 'pres:1' });
      const search = q('.in-menu input[data-filter]');
      setValue(search, 'Claire Dupont');
      fire(search, 'input');
      fireMouse(menuEntry(), 'click');
      assertEqual(q('.in-menu'), null, 'le menu est refermé le temps de la fiche');
      assertEqual(modalEl().querySelector('#cpp-nom').value, 'Dupont');
      assertEqual(modalEl().querySelector('#cpp-prenom').value, 'Claire');
      const call = await fillAndSave();
      await waitFor(() => calls('UpdateRecord', 'Instance_Points').some(c => c.id === 1 && c.fields.Presentateurs), 'présentateur écrit');
      const pres = calls('UpdateRecord', 'Instance_Points').filter(c => c.id === 1 && c.fields.Presentateurs).pop().fields.Presentateurs;
      assertDeepEqual(pres, ['L', call.id]);
      await waitFor(() => calls('AddRecord', 'Instance_Invites').some(c => c.fields.Personne === call.id), 'invitée à la séance');
      assertEqual(calls('AddRecord', 'Instance_Invites').find(c => c.fields.Personne === call.id).fields.Origine, 'Ajouté sur un point');
      await waitFor(() => q('.in-pt[data-pt="1"] .in-tag.in-pres'), 'étiquette du présentateur');
      assertIncludes(q('.in-pt[data-pt="1"] .in-tag.in-pres').title, 'Claire Dupont', 'la personne créée a son nom partout, sans recharger');
    });

    it('invité d\'un point : la personne créée est invitée sur le point', async function () {
      await setup();
      step('odj');
      click('menu', { v: 'inv:1' });
      fireMouse(menuEntry(), 'click');
      const call = await fillAndSave({ nom: 'Dupont', prenom: 'Claire' });
      await waitFor(() => calls('AddRecord', 'Instance_Invites').some(c => c.fields.Personne === call.id), 'invité ajouté à la séance');
      await waitFor(() => calls('UpdateRecord', 'Instance_Points').some(c => c.id === 1 && c.fields.Invites && c.fields.Invites.length > 1), 'lien au point');
      const guest = calls('AddRecord', 'Instance_Invites').find(c => c.fields.Personne === call.id);
      assertEqual(guest.fields.Seance, 2);
      const link = calls('UpdateRecord', 'Instance_Points').filter(c => c.id === 1 && c.fields.Invites).pop().fields.Invites;
      assertDeepEqual(link, ['L', guest.id]);
    });

    it('invité de la séance (étape Invités) : la personne créée est ajoutée à la liste', async function () {
      await setup();
      step('invites');
      click('menu', { v: 'addGuest' });
      fireMouse(menuEntry(), 'click');
      const call = await fillAndSave({ nom: 'Dupont', prenom: 'Claire' });
      await waitFor(() => calls('AddRecord', 'Instance_Invites').some(c => c.fields.Personne === call.id), 'invité ajouté');
      const guest = calls('AddRecord', 'Instance_Invites').find(c => c.fields.Personne === call.id);
      assertEqual(guest.fields.Seance, 2);
      assertEqual(guest.fields.Origine, 'Ajouté sur un point');
      await waitFor(() => qa('.in-grow').some(row => row.textContent.indexOf('Claire Dupont') >= 0), 'la ligne de l\'invité affiche son nom');
    });

    it('paramétrage : relecteur du compte rendu et invité permanent créés puis ajoutés à l\'instance', async function () {
      await setup();
      click('settings-open');
      click('menu', { v: 'relpick' });
      fireMouse(menuEntry(), 'click');
      const rel = await fillAndSave({ nom: 'Dupont', prenom: 'Claire' });
      await waitFor(() => calls('UpdateRecord', 'Instances').some(c => c.fields.Relecteurs_CR && c.fields.Relecteurs_CR.indexOf(rel.id) > 0), 'relecteur ajouté');
      assertDeepEqual(calls('UpdateRecord', 'Instances').filter(c => c.fields.Relecteurs_CR).pop().fields.Relecteurs_CR, ['L', 1, 2, rel.id], 'les relecteurs déjà là sont gardés');
      await waitFor(() => q('[data-act="menu"][data-v="permpick"]'), 'paramétrage encore ouvert');
      click('menu', { v: 'permpick' });
      fireMouse(menuEntry(), 'click');
      const perm = await fillAndSave({ nom: 'Martel', prenom: 'Jean' });
      await waitFor(() => calls('UpdateRecord', 'Instances').some(c => c.fields.Invites_permanents && c.fields.Invites_permanents.indexOf(perm.id) > 0), 'invité permanent ajouté');
      assertDeepEqual(calls('UpdateRecord', 'Instances').filter(c => c.fields.Invites_permanents).pop().fields.Invites_permanents, ['L', 1, 2, perm.id]);
      assertTrue(!!q('.in-dlg'), 'le paramétrage reste ouvert');
    });

    it('annuler la fiche : rien n\'est créé ni choisi, le menu est refermé', async function () {
      await setup();
      step('odj');
      click('menu', { v: 'pres:1' });
      fireMouse(menuEntry(), 'click');
      cancelModal();
      await wait(30);
      assertEqual(calls('AddRecord', 'Annuaire').length, 0);
      assertEqual(calls('UpdateRecord', 'Instance_Points').filter(c => c.fields.Presentateurs).length, 0, 'aucun présentateur choisi');
      assertEqual(calls('AddRecord', 'Instance_Invites').length, 0);
      assertEqual(q('.in-menu'), null);
    });

    it('au clavier : Entrée dans la recherche d\'un menu sans résultat ouvre la fiche, préremplie', async function () {
      await setup();
      step('odj');
      click('menu', { v: 'pres:1' });
      const search = q('.in-menu input[data-filter]');
      setValue(search, 'Zoé Inconnue');
      fire(search, 'input');
      fireKey(search, 'Enter');
      assertEqual(modalEl().querySelector('#cpp-nom').value, 'Inconnue');
      assertEqual(modalEl().querySelector('#cpp-prenom').value, 'Zoé');
      cancelModal();
    });

    it('rendu de la dernière entrée : collée en bas du menu qui défile, séparée des personnes, jamais sur deux lignes', async function () {
      await setup({ people: Array.from({ length: 30 }, (_, i) => ({ id: 20 + i, NOM: 'Nom' + i, Prenom: 'Prénom' + i, nom_et_Prenom: 'Prénom' + i + ' Nom' + i, Email: '', Poste2: 0 })) });
      step('odj');
      await withLayout(async () => {
        click('menu', { v: 'pres:1' });
        const menu = q('.in-menu'), entry = menu.querySelector('[data-create-person]');
        assertTrue(menu.scrollHeight > menu.clientHeight, 'le menu défile (30 personnes de plus)');
        const box = menu.getBoundingClientRect(), at = entry.getBoundingClientRect();
        assertTrue(at.bottom <= box.bottom + 1 && at.bottom >= box.bottom - 12, 'l\'entrée reste visible en bas sans faire défiler');
        assertTrue(at.height <= 40, 'une seule ligne');
        assertEqual(getComputedStyle(entry).position, 'sticky');
      });
    });
  });

  describe('« + Créer une personne » — Administratif (responsables du next step)', function () {
    const popoverEl = () => document.querySelector('.admin-popover');
    const innovCard = () => {
      const panel = Array.from(document.querySelectorAll('#admin-col-conv .admin-panel')).find(s => s.querySelector('.admin-panel-header h4')?.textContent === 'Convention en redaction');
      return Array.from(panel.querySelectorAll('.admin-card')).find(c => c.querySelector('.admin-card-identity .project-acronym')?.textContent === 'INNOVX');
    };
    async function open() {
      withComputedNames();
      const tables = await window.CoreGrist.loadAllTables();
      tables.Projets.forEach(p => { p.Convention_de_reversement = true; });
      Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
      window.renderAdministratif();
      fireMouse(innovCard().querySelector('[data-pop-anchor^="people:"]'), 'click');
    }
    const entry = () => popoverEl().querySelector('[data-create-person]');

    it('la liste des responsables se termine par « + Créer une personne » (aussi quand personne ne correspond), qui reprend la recherche', async function () {
      await open();
      const list = popoverEl().querySelector('.admin-pop-list');
      assertTrue(list.lastElementChild.hasAttribute('data-create-person'), 'dernière entrée de la liste');
      assertEqual(list.lastElementChild.textContent, '+ Créer une personne');
      assertEqual(popoverEl().querySelectorAll('[data-toggle-person]').length, 2, 'les personnes cochables sont inchangées');
      const search = popoverEl().querySelector('.admin-pop-search');
      setValue(search, 'Claire Dupont');
      fire(search, 'input');
      assertEqual(popoverEl().querySelectorAll('[data-toggle-person]').length, 0);
      assertEqual(list.querySelectorAll('[data-create-person]').length, 1);
      assertEqual(entry().dataset.createPerson, 'Claire Dupont');
      assertIncludes(entry().textContent, '« Claire Dupont »');
    });

    it('créer une personne la désigne aussitôt responsable (ReferenceList [\'L\', …] sur Projets) et affiche sa pastille', async function () {
      await open();
      const search = popoverEl().querySelector('.admin-pop-search');
      setValue(search, 'Claire Dupont');
      fire(search, 'input');
      fireMouse(entry(), 'click');
      assertEqual(modalEl().querySelector('#cpp-nom').value, 'Dupont');
      const call = await fillAndSave();
      await waitFor(() => window.__TEST_CALLS__.some(c => c.type === 'UpdateRecord' && 'next_step_responsable' in c.fields), 'responsable écrit');
      const write = window.__TEST_CALLS__.filter(c => c.type === 'UpdateRecord' && 'next_step_responsable' in c.fields).pop();
      assertEqual(write.table, 'Projets');
      assertDeepEqual(write.fields.next_step_responsable, ['L', call.id]);
      await waitFor(() => innovCard().querySelectorAll('.admin-tag').length === 1, 'pastille affichée');
      assertEqual(innovCard().querySelector('.admin-tag').title, 'Claire Dupont');
    });

    it('les responsables déjà désignés sont gardés ; annuler la fiche ne change rien', async function () {
      await open();
      fireMouse(popoverEl().querySelector('[data-toggle-person="1"]'), 'click');
      await wait(0);
      fireMouse(entry(), 'click');
      cancelModal();
      await wait(30);
      assertEqual(calls('AddRecord', 'Annuaire').length, 0);
      assertEqual(window.__TEST_CALLS__.filter(c => c.type === 'UpdateRecord' && 'next_step_responsable' in c.fields).length, 1, 'une seule écriture : celle de la personne cochée');
    });
  });

  describe('« + Créer une personne » — To Do (« Qui êtes-vous ? »)', function () {
    async function unidentified() {
      const tables = await window.CoreGrist.loadAllTables();
      Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
      window.__mockSetTable('Preferences_Widget', { id: [1], Email_utilisateur: [''] });
      try { localStorage.setItem('suiviProjetInnovationS:prefsRowId', '1'); } catch (err) { /* stockage bloqué */ }
      await window.loadTodoUserPreferences();
      window.renderTodo();
    }

    it('la liste « Qui êtes-vous ? » propose « + Créer une personne » juste sous l\'invite (liste native, longue, sans recherche)', async function () {
      await unidentified();
      const select = document.getElementById('todo-me-select');
      const options = Array.from(select.options);
      assertEqual(options[0].textContent, 'Qui êtes-vous ?');
      assertEqual(options[1].textContent, '+ Créer une personne');
      assertTrue(options.some(o => o.textContent === 'Alice Martin'), 'les personnes de l\'Annuaire sont toujours proposées');
      assertEqual(options.filter(o => o.textContent === '+ Créer une personne').length, 1);
    });

    it('créer sa fiche : la personne créée devient « moi » (référence Todo_personne retenue) et l\'invitation disparaît', async function () {
      await unidentified();
      const select = document.getElementById('todo-me-select');
      select.value = select.options[1].value;
      fire(select, 'change');
      assertEqual(select.value, '', 'la liste revient sur « Qui êtes-vous ? » pendant la fiche');
      const call = await fillAndSave({ nom: 'Dupont', prenom: 'Claire' });
      await waitFor(() => document.getElementById('todo-identify-notice').hidden, 'identifié');
      const prefs = await window.CoreGrist.gristInstance.docApi.fetchTable('Preferences_Widget');
      assertEqual(prefs.Todo_personne[0], call.id, 'le numéro de la fiche créée est retenu (une référence)');
    });

    it('fiche annulée : on reste non identifié, rien n\'est retenu', async function () {
      await unidentified();
      const select = document.getElementById('todo-me-select');
      select.value = select.options[1].value;
      fire(select, 'change');
      cancelModal();
      await wait(30);
      assertFalse(document.getElementById('todo-identify-notice').hidden, 'toujours non identifié');
      assertEqual(calls('AddRecord', 'Annuaire').length, 0);
    });
  });

  // Une fiche restée ouverte par un test qui a échoué ne doit pas gêner le suivant.
  describe('« + Créer une personne » — nettoyage', function () {
    it('aucune fiche personne ne reste ouverte, la lecture simulée de Grist est rendue telle qu\'elle était', function () {
      closeAnyModal();
      assertEqual(modalEl(), null);
      if (restoreNames) restoreNames();
      assertEqual(restoreNames, null);
    });
  });
}());
