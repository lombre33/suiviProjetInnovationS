/**
 * Non-regression suite : l'email des porteurs d'un projet (demande d'Antoine du 03/12/2026) — « on rend l'email obligatoire dans le cas où la personne est ajoutée en tant
 * que porteur d'un projet (ça bloque la modale projet à la validation si les porteurs n'ont pas d'email), mais ça ne bloque pas la modale personne quand elle est appelée
 * dans un autre contexte ».
 *
 *  - modale projet : Porteur 1, 2 et 3 (pas VP porteur ni Accompagnateur) ; l'email se lit dans la fiche Annuaire ; refus à la création avec un message qui nomme chaque
 *    porteur, bascule sur l'onglet Porteurs et pastille « Email manquant · Compléter » ; en édition, jamais bloquant (bandeau orange), comme tous les champs obligatoires ;
 *  - modale personne : email exigé seulement quand elle est ouverte depuis un champ porteur (suite-person-modal.js et suite-person-create.js couvrent la fiche elle-même).
 */
(function () {
  'use strict';

  const modalEl = () => document.getElementById('cp-project-modal');
  const personModal = () => document.getElementById('cp-person-modal');
  const refInput = key => modalEl().querySelector(`[data-ref="${key}"]`);
  const note = key => modalEl().querySelector(`[data-email-missing="${key}"]`);
  const noteShown = key => !note(key).classList.contains('cp-hidden');
  function pickRef(key, query, matchText) {
    const input = refInput(key);
    setValue(input, query);
    fire(input, 'input');
    const button = Array.from(input.parentElement.querySelector('.cp-ref-list').querySelectorAll('button')).find(b => b.textContent === matchText);
    assertTrue(!!button, `aucune option "${matchText}" pour ${key}`);
    button.click();
  }
  const toColumns = rows => {
    const cols = {};
    rows.forEach(r => Object.keys(r).forEach(k => { cols[k] = []; }));
    Object.keys(cols).forEach(k => { cols[k] = rows.map(r => (r[k] === undefined ? null : r[k])); });
    return cols;
  };
  // Les fixtures : Alice et Bob ont un email. On ajoute Claire (sans email) et Denis (email fait d'espaces seuls), dans Grist (mock) comme dans CoreState.
  async function loadFixtureState() {
    const base = await window.CoreGrist.loadAllTables();
    window.__mockSetTable('Annuaire', toColumns([
      ...base.Annuaire,
      { id: 3, NOM: 'Sansmail', Prenom: 'Claire', Email: '', Telephone: '', Poste2: 0, nom_et_Prenom: 'Claire Sansmail' },
      { id: 4, NOM: 'Blanc', Prenom: 'Denis', Email: '   ', Telephone: '', Poste2: 0, nom_et_Prenom: 'Denis Blanc' }
    ]));
    const tables = await window.CoreGrist.loadAllTables();
    Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
    return tables;
  }
  // Même base que les autres suites de la modale projet : tous les champs obligatoires remplis (Porteur 1 = Alice Martin, qui a un email).
  async function fillMinimalValidProject() {
    window.ProjectModal.open();
    pickRef('Programme', 'Programme A', 'Programme A');
    setValue(modalEl().querySelector('#cp-Projet'), 'Mon nouveau projet');
    setValue(modalEl().querySelector('#cp-Acronyme'), 'MNP');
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
  const projectWrites = () => window.__TEST_CALLS__.filter(c => c.table === 'Projets' && (c.type === 'AddRecord' || c.type === 'UpdateRecord'));
  const closePersonModal = () => { const m = personModal(); if (m) m.remove(); };

  describe('Modale Projet — email des porteurs 1 à 3 obligatoire à la création (03/12/2026)', function () {
    it('un porteur 1 sans email : création refusée, le message nomme le porteur, la modale revient sur l\'onglet Porteurs, aucun appel Grist', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      pickRef('Porteur_1', 'Claire', 'Claire Sansmail');
      modalEl().querySelector('[data-cp-tab="budget"]').click();
      await save();
      assertIncludes(errorText(), 'Champs obligatoires manquants : Email du porteur 1 (Claire Sansmail).');
      assertEqual(modalEl().dataset.activeTab, 'porteurs', 'l\'onglet où se complète l\'email');
      assertEqual(projectWrites().length, 0, 'aucun appel Grist');
    });

    it('le message dit comment compléter (bouton « Compléter » à côté du porteur) ; il ne le dit pas quand l\'email n\'est pas en cause', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      pickRef('Porteur_1', 'Claire', 'Claire Sansmail');
      await save();
      assertIncludes(errorText(), '« Compléter »');
      pickRef('Porteur_1', 'Alice', 'Alice Martin');
      setValue(modalEl().querySelector('#cp-Description_rapide_projet'), '');
      await save();
      assertTrue(!errorText().includes('Compléter'), 'seule la description manque : pas de conseil sur l\'email');
    });

    it('un email fait d\'espaces seulement compte comme absent', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      pickRef('Porteur_1', 'Denis', 'Denis Blanc');
      await save();
      assertIncludes(errorText(), 'Email du porteur 1 (Denis Blanc)');
      assertEqual(projectWrites().length, 0);
    });

    it('les porteurs 2 et 3 comptent aussi dès qu\'une personne y est choisie ; plusieurs emails manquants sont tous nommés', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      pickRef('Porteur_1', 'Claire', 'Claire Sansmail');
      pickRef('Porteur_2', 'Denis', 'Denis Blanc');
      pickRef('Porteur_3', 'Bob', 'Bob Durand');
      await save();
      assertIncludes(errorText(), 'Email du porteur 1 (Claire Sansmail), Email du porteur 2 (Denis Blanc).');
      assertTrue(!errorText().includes('porteur 3'), 'Bob a un email : le porteur 3 n\'est pas cité');
      assertEqual(projectWrites().length, 0);
    });

    it('un porteur 2 sans email seul en cause bloque aussi', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      pickRef('Porteur_2', 'Claire', 'Claire Sansmail');
      await save();
      assertEqual(errorText().startsWith('Champs obligatoires manquants : Email du porteur 2 (Claire Sansmail).'), true);
      assertEqual(modalEl().dataset.activeTab, 'porteurs');
    });

    it('porteurs 2 et 3 laissés vides : rien n\'est exigé, la création passe', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      await save();
      assertEqual(errorText(), '');
      assertEqual(projectWrites().length, 1, 'projet créé');
      assertEqual(modalEl().querySelector('.cp-email-missing:not(.cp-hidden)'), null, 'aucune pastille');
    });

    it('VP porteur et Accompagnateur ne sont pas des porteurs : sans email, la création passe', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      pickRef('VP_porteur_signataire_notif', 'Claire', 'Claire Sansmail');
      pickRef('Accompagnateur', 'Denis', 'Denis Blanc');
      assertEqual(modalEl().querySelectorAll('.cp-email-missing').length, 3, 'une pastille par porteur 1 à 3, pas pour VP ni accompagnateur');
      await save();
      assertEqual(errorText(), '');
      assertEqual(projectWrites().length, 1);
    });

    it('les porteurs avec email passent : création écrite, Porteur_1 envoyé', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      pickRef('Porteur_2', 'Bob', 'Bob Durand');
      await save();
      assertEqual(projectWrites().length, 1);
      assertEqual(projectWrites()[0].fields.Porteur_1, 1);
      assertEqual(projectWrites()[0].fields.Porteur_2, 2);
    });

    it('le premier onglet incomplet reste le plus à gauche : un VP porteur manquant et un email manquant → Porteurs, dans l\'ordre des onglets', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      pickRef('Porteur_1', 'Claire', 'Claire Sansmail');
      const vp = refInput('VP_porteur_signataire_notif');
      vp.parentElement.querySelector('.cp-ref-clear').onmousedown(new Event('mousedown'));
      setValue(modalEl().querySelector('#cp-Date_limite_financement'), '');
      await save();
      assertIncludes(errorText(), 'VP porteur');
      assertIncludes(errorText(), 'Email du porteur 1');
      assertIncludes(errorText(), 'Date limite de financement');
      assertTrue(errorText().indexOf('VP porteur') < errorText().indexOf('Email du porteur 1'), 'ordre des champs de l\'onglet Porteurs');
      assertTrue(errorText().indexOf('Email du porteur 1') < errorText().indexOf('Date limite'), 'puis l\'onglet suivant');
      assertEqual(modalEl().dataset.activeTab, 'porteurs');
    });
  });

  describe('Modale Projet — pastille « Email manquant · Compléter » et fiche de la personne (03/12/2026)', function () {
    it('la pastille n\'apparaît que pour un porteur retenu qui n\'a pas d\'email, et suit le champ (choix, autre personne, croix, frappe)', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      ['Porteur_1', 'Porteur_2', 'Porteur_3'].forEach(key => assertFalse(noteShown(key), `${key} vide : rien`));
      pickRef('Porteur_1', 'Claire', 'Claire Sansmail');
      assertTrue(noteShown('Porteur_1'), 'Claire n\'a pas d\'email');
      assertFalse(noteShown('Porteur_2'), 'seul le champ concerné');
      assertEqual(note('Porteur_1').textContent, 'Email manquant · Compléter');
      pickRef('Porteur_1', 'Alice', 'Alice Martin');
      assertFalse(noteShown('Porteur_1'), 'une personne avec email : la pastille disparaît');
      pickRef('Porteur_1', 'Claire', 'Claire Sansmail');
      assertTrue(noteShown('Porteur_1'));
      refInput('Porteur_1').parentElement.querySelector('.cp-ref-clear').onmousedown(new Event('mousedown'));
      assertFalse(noteShown('Porteur_1'), 'croix : plus de personne');
      pickRef('Porteur_1', 'Claire', 'Claire Sansmail');
      setValue(refInput('Porteur_1'), 'Cla');
      fire(refInput('Porteur_1'), 'input');
      assertFalse(noteShown('Porteur_1'), 'la frappe retire la personne retenue : plus de pastille');
    });

    it('rouvrir la modale sur un autre projet recalcule les pastilles', async function () {
      const tables = await loadFixtureState();
      const record = tables.Projets.find(p => p.Acronyme === 'INNOVX');
      const person = tables.Annuaire.find(p => p.id === 3);
      window.ProjectModal.open({ ...record, Porteur_1: person.id });
      assertTrue(noteShown('Porteur_1'), 'projet dont le porteur 1 est Claire');
      window.ProjectModal.open(record);
      assertFalse(noteShown('Porteur_1'), 'INNOVX : le porteur a un email');
      window.ProjectModal.open();
      assertFalse(noteShown('Porteur_1'), 'création : rien');
    });

    it('un clic sur la pastille ouvre la fiche de CETTE personne en modification, email exigé (« Email * »), curseur dans l\'email', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      pickRef('Porteur_2', 'Claire', 'Claire Sansmail');
      note('Porteur_2').click();
      assertTrue(!!personModal(), 'la fiche s\'ouvre');
      assertEqual(personModal().querySelector('#cpp-title').textContent, 'Modifier une personne');
      assertEqual(personModal().querySelector('#cpp-nom').value, 'Sansmail');
      assertIncludes(personModal().querySelector('label[for="cpp-email"]').textContent, 'Email *');
      assertEqual(document.activeElement, personModal().querySelector('#cpp-email'), 'curseur dans l\'email, la seule chose à compléter');
      closePersonModal();
    });

    it('compléter l\'email : la fiche est mise à jour dans Grist, la pastille disparaît, la création passe', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      pickRef('Porteur_1', 'Claire', 'Claire Sansmail');
      await save();
      assertIncludes(errorText(), 'Email du porteur 1');
      note('Porteur_1').click();
      setValue(personModal().querySelector('#cpp-email'), 'claire.sansmail@example.org');
      await personModal().querySelector('[data-cp-save]').onclick();
      assertEqual(personModal(), null, 'fiche enregistrée et refermée');
      const update = window.__TEST_CALLS__.find(c => c.type === 'UpdateRecord' && c.table === 'Annuaire');
      assertTrue(!!update, 'UpdateRecord sur Annuaire');
      assertEqual(update.id, 3);
      assertEqual(update.fields.Email, 'claire.sansmail@example.org');
      assertFalse(noteShown('Porteur_1'), 'la pastille se retire dès que la fiche porte l\'email');
      assertEqual(refInput('Porteur_1').dataset.id, '3', 'Claire reste le porteur 1');
      await save();
      assertEqual(projectWrites().length, 1, 'création passée');
      assertEqual(projectWrites()[0].fields.Porteur_1, 3);
      assertTrue(modalEl().classList.contains('cp-hidden'), 'la modale se referme');
    });

    it('la fiche ouverte par « Compléter » refuse un email vide (rien n\'est écrit) et garde la pastille', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      pickRef('Porteur_1', 'Claire', 'Claire Sansmail');
      note('Porteur_1').click();
      await personModal().querySelector('[data-cp-save]').onclick();
      assertIncludes(personModal().querySelector('.cp-error').textContent, 'email est obligatoire');
      assertEqual(window.__TEST_CALLS__.length, 0, 'aucun appel Grist');
      closePersonModal();
      assertTrue(noteShown('Porteur_1'));
    });

    it('cliquer sur le nom d\'un porteur déjà choisi ouvre aussi sa fiche avec l\'email exigé ; le VP porteur, lui, ouvre une fiche à email facultatif', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      pickRef('Porteur_1', 'Alice', 'Alice Martin');
      pickRef('VP_porteur_signataire_notif', 'Bob', 'Bob Durand');
      refInput('Porteur_1').onclick(new MouseEvent('click', { cancelable: true }));
      assertIncludes(personModal().querySelector('label[for="cpp-email"]').textContent, 'Email *', 'depuis un champ porteur');
      closePersonModal();
      refInput('VP_porteur_signataire_notif').onclick(new MouseEvent('click', { cancelable: true }));
      assertEqual(personModal().querySelector('label[for="cpp-email"]').textContent.includes('*'), false, 'depuis le VP porteur : facultatif');
      closePersonModal();
    });
  });

  describe('Modale Projet — email des porteurs en édition : jamais bloquant, mais signalé (03/12/2026)', function () {
    it('un projet existant dont le porteur n\'a pas d\'email : bandeau orange dès l\'ouverture, pastille, et l\'enregistrement passe', async function () {
      const tables = await loadFixtureState();
      const record = { ...tables.Projets.find(p => p.Acronyme === 'INNOVX'), Porteur_1: 3 };
      window.ProjectModal.open(record);
      assertIncludes(warningText(), 'Email du porteur 1 (Claire Sansmail)');
      assertTrue(noteShown('Porteur_1'));
      setValue(modalEl().querySelector('#cp-comment'), 'Une correction'); // seule une colonne changée est écrite (audit E1) : elle prouve que l'enregistrement part
      await save();
      assertEqual(projectWrites().length, 1, 'l\'édition n\'est pas bloquée : beaucoup de fiches anciennes n\'ont pas d\'email');
      assertEqual(projectWrites()[0].type, 'UpdateRecord');
      assertEqual(errorText(), '');
    });

    it('en création, aucun bandeau orange (le message rouge bloquant suffit) même avec un porteur sans email', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      pickRef('Porteur_1', 'Claire', 'Claire Sansmail');
      assertEqual(warningText(), '');
    });
  });

  // La fiche Annuaire ne devient « email obligatoire » QUE depuis un champ porteur : ailleurs elle reste libre.
  describe('Fiche personne — email obligatoire seulement depuis un champ porteur (03/12/2026)', function () {
    const POSTE = 'Responsable innovation  Pôle valorisation - LAB1 - DIR1 - UBX 1';
    const fillPerson = async ({ email } = {}) => {
      const modal = personModal();
      setValue(modal.querySelector('#cpp-nom'), 'Dupont');
      setValue(modal.querySelector('#cpp-prenom'), 'Claire');
      if (email != null) setValue(modal.querySelector('#cpp-email'), email);
      const poste = modal.querySelector('#cpp-poste');
      setValue(poste, 'Responsable');
      fire(poste, 'input');
      Array.from(poste.parentElement.querySelector('.cp-ref-list').querySelectorAll('button')).find(b => b.textContent === POSTE).click();
      await modal.querySelector('[data-cp-save]').onclick();
    };
    const calls = type => window.__TEST_CALLS__.filter(c => c.type === type && c.table === 'Annuaire');

    it('« + Créer une personne » depuis le champ Porteur 1 : « Email * », refus sans email (aucune écriture, onglet Identité), puis création avec email', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      const input = refInput('Porteur_1');
      setValue(input, 'Claire Dupont');
      fire(input, 'input');
      Array.from(input.parentElement.querySelector('.cp-ref-list').querySelectorAll('button')).find(b => b.hasAttribute('data-create-person')).click();
      assertIncludes(personModal().querySelector('label[for="cpp-email"]').textContent, 'Email *');
      assertIncludes(personModal().querySelector('#cpp-email').placeholder, 'porteur');
      personModal().querySelector('[data-cp-tab="poste"]').click();
      await fillPerson();
      assertIncludes(personModal().querySelector('.cp-error').textContent, 'L\'email est obligatoire pour un porteur de projet');
      assertEqual(calls('AddRecord').length, 0, 'rien n\'est écrit sans email');
      assertFalse(personModal().querySelector('[data-cp-panel="identite"]').classList.contains('cp-hidden'), 'la fiche revient sur l\'onglet Identité, où se saisit l\'email');
      await fillPerson({ email: 'claire.dupont@example.org' });
      assertEqual(calls('AddRecord').length, 1, 'créée avec l\'email');
      assertEqual(calls('AddRecord')[0].fields.Email, 'claire.dupont@example.org');
      assertEqual(personModal(), null, 'fiche refermée');
      assertEqual(input.dataset.id, String(calls('AddRecord')[0].id), 'le champ retient la personne créée');
      assertFalse(noteShown('Porteur_1'), 'elle a un email : pas de pastille');
    });

    it('un email fait d\'espaces ne suffit pas depuis un champ porteur', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      const input = refInput('Porteur_3');
      setValue(input, 'Claire Dupont');
      fire(input, 'input');
      Array.from(input.parentElement.querySelector('.cp-ref-list').querySelectorAll('button')).find(b => b.hasAttribute('data-create-person')).click();
      await fillPerson({ email: '   ' });
      assertIncludes(personModal().querySelector('.cp-error').textContent, 'email est obligatoire');
      assertEqual(calls('AddRecord').length, 0);
      closePersonModal();
    });

    it('depuis le VP porteur et l\'Accompagnateur de la même modale : l\'email reste facultatif', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      for (const key of ['VP_porteur_signataire_notif', 'Accompagnateur']) {
        const input = refInput(key);
        setValue(input, 'Claire Dupont');
        fire(input, 'input');
        Array.from(input.parentElement.querySelector('.cp-ref-list').querySelectorAll('button')).find(b => b.hasAttribute('data-create-person')).click();
        assertEqual(personModal().querySelector('label[for="cpp-email"]').textContent, 'Email', `${key} : libellé sans astérisque`);
        assertEqual(personModal().querySelector('#cpp-email').required, false);
        await fillPerson();
        assertEqual(personModal(), null, `${key} : créée sans email`);
      }
      assertEqual(calls('AddRecord').length, 2, 'deux personnes créées sans email');
      assertEqual(calls('AddRecord')[0].fields.Email, '');
    });

    it('hors de la modale projet (PersonCreate sans option, Annuaire) : email facultatif, aucune mention', async function () {
      await loadFixtureState();
      window.PersonCreate.open({ query: 'Claire Dupont' });
      assertEqual(personModal().querySelector('label[for="cpp-email"]').textContent, 'Email');
      await fillPerson();
      assertEqual(personModal(), null, 'créée sans email');
      assertEqual(calls('AddRecord').length, 1);
      window.openCreatePersonModal('');
      assertEqual(personModal().querySelector('label[for="cpp-email"]').textContent, 'Email', 'comme l\'Annuaire');
      closePersonModal();
      window.openEditPersonModal((await window.CoreGrist.loadAllTables()).Annuaire[0]);
      assertEqual(personModal().querySelector('label[for="cpp-email"]').textContent, 'Email', 'modifier une fiche depuis l\'Annuaire : facultatif');
      closePersonModal();
    });

    it('PersonCreate.open({ emailRequired: true }) transmet l\'exigence à la fiche', async function () {
      await loadFixtureState();
      window.PersonCreate.open({ query: 'Claire Dupont', emailRequired: true });
      assertIncludes(personModal().querySelector('label[for="cpp-email"]').textContent, 'Email *');
      closePersonModal();
    });
  });
})();
