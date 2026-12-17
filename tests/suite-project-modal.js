/**
 * Non-regression suite: modale "Nouveau projet" / édition (js/components/project-modal.js).
 *
 * DOM convention: refField() inputs carry data-ref="<Key>" exactly matching the Grist
 * field name passed to refField() in project-modal.js (e.g. data-ref="Porteur_1",
 * data-ref="Programme", data-ref="Instance_ratachee") — see project_app_overview memory.
 */
(function () {
  'use strict';

  function modalEl() { return document.getElementById('cp-project-modal'); }
  function refInput(key) { return modalEl().querySelector(`[data-ref="${key}"]`); }

  function pickRef(key, query, matchText) {
    const input = refInput(key);
    setValue(input, query);
    fire(input, 'input');
    const list = input.parentElement.querySelector('.cp-ref-list');
    const button = Array.from(list.querySelectorAll('button')).find(b => b.textContent === matchText);
    assertTrue(!!button, `aucune option "${matchText}" pour ${key} (recherche "${query}") — options: ${Array.from(list.querySelectorAll('button')).map(b => b.textContent).join(', ')}`);
    button.click();
  }

  async function loadFixtureState() {
    const tables = await window.CoreGrist.loadAllTables();
    Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
    return tables;
  }

  // Remplit tous les champs obligatoires à la création (cf. validateRequiredFields()
  // dans project-modal.js, demande d'Antoine du 13/10/2026) : Programme, Projet,
  // Acronyme, Type de projet (valeur par défaut déjà posée), Porteur 1, VP porteur,
  // Accompagnateur, Instance rattachée, Date limite de financement, Action ligne OPE,
  // et un budget total non nul.
  async function fillMinimalValidProject() {
    window.ProjectModal.open();
    pickRef('Programme', 'Programme A', 'Programme A');
    setValue(modalEl().querySelector('#cp-Projet'), 'Mon nouveau projet');
    setValue(modalEl().querySelector('#cp-Acronyme'), 'MNP');
    setValue(modalEl().querySelector('#cp-Description_rapide_projet'), 'Description du projet de test'); // obligatoire à la création, toujours (03/12/2026)
    pickRef('Porteur_1', 'Alice', 'Alice Martin');
    pickRef('VP_porteur_signataire_notif', 'Bob', 'Bob Durand');
    pickRef('Accompagnateur', 'Bob', 'Bob Durand');
    pickRef('Instance_ratachee', 'Comité', 'Comité innovation#3 - 2026-03-15');
    setValue(modalEl().querySelector('#cp-Date_limite_financement'), '2027-01-15');
    const opeChip = modalEl().querySelector('.cp-chip-row [data-value="Creation de ligne"]');
    opeChip.click();
    const fin = modalEl().querySelector('[data-fin="c2026_M10_Fonctionnement"]');
    setValue(fin, '1000');
    fire(fin, 'input');
  }

  describe('Modale Projet — validation des champs obligatoires', function () {
    it('refuse la création sans Programme/Projet/Acronyme/Porteur 1 et n\'appelle pas Grist', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      await modalEl().querySelector('[data-cp-save]').onclick();
      assertIncludes(modalEl().querySelector('#cp-project-error').textContent, 'obligatoires');
      assertEqual(window.__TEST_CALLS__.length, 0, 'aucun appel Grist ne doit partir tant que les champs obligatoires manquent');
    });
  });

  describe('Modale Projet — création', function () {
    it('crée un projet avec les valeurs par défaut (Type_projet, Statut opérationnel)', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      await modalEl().querySelector('[data-cp-save]').onclick();

      assertEqual(window.__TEST_CALLS__.length, 1, 'un seul appel Grist attendu');
      const call = window.__TEST_CALLS__[0];
      assertEqual(call.type, 'AddRecord');
      assertEqual(call.table, 'Projets');
      assertEqual(call.fields.Programme, 1);
      assertEqual(call.fields.Projet, 'Mon nouveau projet');
      assertEqual(call.fields.Acronyme, 'MNP');
      assertEqual(call.fields.Porteur_1, 1);
      // Bug signalé par Antoine le 22/10/2026 : VP porteur doit être poussé dans
      // VP_porteur_signataire_notif, pas dans VP_porteur_2 (colonne Grist distincte).
      assertEqual(call.fields.VP_porteur_signataire_notif, 2, 'VP porteur doit être poussé dans VP_porteur_signataire_notif');
      assertEqual(call.fields.VP_porteur_2, undefined, 'VP_porteur_2 ne doit plus jamais être écrit par la modale');
      assertEqual(call.fields.Type_projet, 'Projet', 'valeur par défaut de Type_projet');
      assertEqual(call.fields.Statut_operationnel_projet, 'En attente des dispo des fonds', 'valeur par défaut du statut opérationnel');
      assertTrue(modalEl().classList.contains('cp-hidden'), 'la modale doit se refermer après création');
    });

    // Revue de bugs du 10/11/2026 : rien n'empêchait un second clic (ou Entrée) pendant l'aller-retour avec
    // Grist, qui créait le projet en double.
    it('un second clic sur "Créer le projet" avant la réponse de Grist ne crée pas le projet en double', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      const original = window.grist.docApi.applyUserActions;
      let release;
      window.grist.docApi.applyUserActions = (actions) => new Promise(resolve => { release = () => resolve(original(actions)); });
      try {
        const saveButton = modalEl().querySelector('[data-cp-save]');
        const first = saveButton.onclick();
        const second = saveButton.onclick();
        assertTrue(saveButton.disabled, 'le bouton doit être grisé pendant l\'enregistrement');
        await wait(0);
        release();
        await Promise.all([first, second]);
      } finally { window.grist.docApi.applyUserActions = original; }
      assertEqual(window.__TEST_CALLS__.filter(c => c.type === 'AddRecord' && c.table === 'Projets').length, 1, 'un seul projet créé');
      assertFalse(modalEl().querySelector('[data-cp-save]').disabled, 'le bouton est de nouveau actif après l\'enregistrement');
    });

    it('après un échec d\'enregistrement, le bouton redevient actif et un nouvel essai part', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      const original = window.grist.docApi.applyUserActions;
      window.grist.docApi.applyUserActions = async () => { throw new Error('boom'); };
      try {
        await modalEl().querySelector('[data-cp-save]').onclick();
      } finally { window.grist.docApi.applyUserActions = original; }
      assertIncludes(modalEl().querySelector('#cp-project-error').textContent, 'boom');
      assertFalse(modalEl().querySelector('[data-cp-save]').disabled, 'le bouton doit redevenir actif');
      await modalEl().querySelector('[data-cp-save]').onclick();
      assertEqual(window.__TEST_CALLS__.filter(c => c.type === 'AddRecord' && c.table === 'Projets').length, 1, 'le nouvel essai crée le projet');
    });

    it('déclenche l\'évènement project-created pour rafraîchir le Kanban', async function () {
      await loadFixtureState();
      let fired = false;
      const onCreated = () => { fired = true; };
      window.addEventListener('project-created', onCreated);
      try {
        await fillMinimalValidProject();
        await modalEl().querySelector('[data-cp-save]').onclick();
        assertTrue(fired, 'l\'évènement project-created doit être émis après une création réussie');
      } finally {
        window.removeEventListener('project-created', onCreated);
      }
    });

    it('propose "+ Créer" dans un champ Annuaire sans résultat et ouvre la fiche personne', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      const input = refInput('Porteur_1');
      setValue(input, 'Personne Inexistante');
      fire(input, 'input');
      const list = input.parentElement.querySelector('.cp-ref-list');
      const createBtn = list.querySelector('[data-create-person]');
      assertTrue(!!createBtn, 'un bouton "+ Créer" doit apparaître quand aucune personne ne correspond');
      const original = window.openCreatePersonModal;
      let calledWith = null;
      window.openCreatePersonModal = (name) => { calledWith = name; };
      try {
        createBtn.click();
        assertEqual(calledWith, 'Personne Inexistante');
      } finally {
        window.openCreatePersonModal = original;
      }
    });
  });

  describe('Modale Projet — édition', function () {
    it('pré-remplit les champs texte, référence et budget depuis l\'enregistrement Grist', async function () {
      const tables = await loadFixtureState();
      const record = tables.Projets.find(p => p.Acronyme === 'INNOVX');
      window.ProjectModal.open(record);

      assertEqual(modalEl().querySelector('#cp-Projet').value, 'Projet Instruction');
      assertEqual(modalEl().querySelector('#cp-Acronyme').value, 'INNOVX');
      assertEqual(refInput('Programme').value, 'Programme A');
      assertEqual(refInput('Porteur_1').value, 'Alice Martin');
      assertEqual(refInput('Instance_ratachee').value, 'Comité innovation#3 - 2026-03-15');
      assertEqual(modalEl().querySelector('[data-fin="c2026_M10_Fonctionnement"]').value, '1000');
      // Ligne_OPE est une ReferenceList (['L', 1]) : la modale n'en affiche qu'une
      // valeur, elle doit déballer le tableau plutôt que d'afficher un champ vide.
      assertEqual(refInput('Ligne_OPE').value, 'OPE-2026-001', 'Ligne_OPE (ReferenceList) doit être déballée pour l\'affichage');
    });

    // Bug signalé par Antoine le 16/10/2026 : "Date limite de financement" (et les deux
    // autres champs date) n'affichait rien en édition. Cause : Grist stocke une colonne
    // Date() en timestamp Unix (secondes, un nombre), jamais en chaîne ISO — l'ancienne
    // fonction locale dateInputValue() se contentait de découper une chaîne, ce qui
    // laissait le <input type="date"> avec une valeur invalide (silencieusement vidée
    // par le navigateur). Les fixtures de ces 3 champs sont toujours à null, d'où le
    // test ici avec un enregistrement modifié plutôt que la fixture partagée.
    it('affiche la date dans les champs Date_limite_financement/Date_debut_Projet/Date_de_fin_Projet en édition', async function () {
      const tables = await loadFixtureState();
      const base = tables.Projets.find(p => p.Acronyme === 'INNOVX');
      const record = { ...base, Date_limite_financement: 1805500800, Date_debut_Projet: 1798675200, Date_de_fin_Projet: 1830297600 };
      window.ProjectModal.open(record);
      // Affichage jj/mm/aaaa (le champ natif suivait la langue du navigateur : mm/jj/aaaa chez Antoine, 19/11/2026).
      assertEqual(modalEl().querySelector('#cp-Date_limite_financement').value, '20/03/2027');
      assertEqual(modalEl().querySelector('#cp-Date_debut_Projet').value, '31/12/2026');
      assertEqual(modalEl().querySelector('#cp-Date_de_fin_Projet').value, '01/01/2028');
    });

    // 04/12/2026, Antoine : « ils sont en mode projet, et pas en Ingenierie_renouvellement, je suis presque sûr de les avoir entrés à la main correctement » : `chipGroup` n'avait pas le garde-fou des autres
    // Choice de la fiche (voir « valeurs inconnues ») ; une valeur absente de la liste fixe vidait le select et l'enregistrement écrivait « Projet » à la place.
    it('enregistrer la fiche ne change jamais un Type de projet que la liste fixe ne connaît pas (autre graphie, autre casse) : il reste, avec sa puce', async function () {
      const tables = await loadFixtureState();
      const base = tables.Projets.find(p => p.Acronyme === 'INNOVX');
      for (const stored of ['Ingénierie renouvellement', 'Ingenierie_Renouvellement', 'Type ajouté dans Grist']) {
        window.__TEST_CALLS__.length = 0;
        window.ProjectModal.open({ ...base, Type_projet: stored });
        const select = modalEl().querySelector('#cp-Type_projet');
        assertEqual(select.value, stored, 'la valeur enregistrée reste sélectionnée : ' + stored);
        const active = Array.from(select.parentNode.querySelectorAll('.cp-chip.active')).map(chip => chip.dataset.value);
        assertDeepEqual(active, [stored], 'et sa puce est active');
        setValue(modalEl().querySelector('#cp-Acronyme'), 'INNOVX2'); // une simple correction ailleurs dans la fiche
        await modalEl().querySelector('[data-cp-save]').onclick();
        assertEqual(window.__TEST_CALLS__[0].fields.Acronyme, 'INNOVX2', 'la correction part');
        assertFalse('Type_projet' in window.__TEST_CALLS__[0].fields, 'le Type de Grist n\'est ni remplacé par « Projet » ni même réécrit (audit E1 : seule la colonne changée part)');
        window.ProjectModal.open({ ...base, Type_projet: 'Projet' });
        assertEqual(modalEl().querySelector('#cp-Type_projet').querySelectorAll('option[data-cp-extra]').length, 0, 'l\'option ajoutée est retirée à l\'ouverture suivante');
      }
    });

    it('un Type connu (Ingenierie_renouvellement) reste tel quel ; une case vide devient « Projet » ; on peut toujours changer de type', async function () {
      const tables = await loadFixtureState();
      const base = tables.Projets.find(p => p.Acronyme === 'INNOVX');
      window.ProjectModal.open({ ...base, Type_projet: 'Ingenierie_renouvellement' });
      assertEqual(modalEl().querySelectorAll('option[data-cp-extra]').length, 0, 'valeur de la liste : aucune option ajoutée');
      assertEqual(modalEl().querySelector('#cp-Type_projet').value, 'Ingenierie_renouvellement', 'le Type de la liste reste sélectionné');
      setValue(modalEl().querySelector('#cp-comment'), 'Simple correction');
      await modalEl().querySelector('[data-cp-save]').onclick();
      assertFalse('Type_projet' in window.__TEST_CALLS__[0].fields, 'Type inchangé : il n\'est pas réécrit (audit E1)');
      window.__TEST_CALLS__.length = 0;
      window.ProjectModal.open({ ...base, Type_projet: null });
      setValue(modalEl().querySelector('#cp-comment'), 'Simple correction');
      await modalEl().querySelector('[data-cp-save]').onclick();
      assertFalse('Type_projet' in window.__TEST_CALLS__[0].fields, 'vide et non touché : rien n\'est écrit à la place (un type vide se lit « Projet » partout), la valeur de Grist n\'est pas fabriquée');
      window.__TEST_CALLS__.length = 0;
      window.ProjectModal.open({ ...base, Type_projet: 'Ingénierie renouvellement' });
      modalEl().querySelector('#cp-Type_projet').parentNode.querySelector('.cp-chip[data-value="prolongation"]').click();
      await modalEl().querySelector('[data-cp-save]').onclick();
      assertEqual(window.__TEST_CALLS__[0].fields.Type_projet, 'prolongation', 'le choix de la personne prime');
    });

    it('envoie UpdateRecord (pas AddRecord) avec l\'id existant lors de l\'enregistrement', async function () {
      const tables = await loadFixtureState();
      const record = tables.Projets.find(p => p.Acronyme === 'INNOVX');
      window.ProjectModal.open(record);
      setValue(modalEl().querySelector('#cp-Acronyme'), 'INNOVX2');
      await modalEl().querySelector('[data-cp-save]').onclick();

      assertEqual(window.__TEST_CALLS__.length, 1);
      const call = window.__TEST_CALLS__[0];
      assertEqual(call.type, 'UpdateRecord');
      assertEqual(call.table, 'Projets');
      assertEqual(call.id, 10);
      assertEqual(call.fields.Acronyme, 'INNOVX2');
    });

    // Revue de bugs du 10/11/2026 : la liste du statut opérationnel n'a que 7 valeurs fixes. Un projet dont
    // le statut vient d'ailleurs (saisi dans Grist, ancienne valeur) voyait la liste se vider à l'ouverture,
    // et le moindre enregistrement (une simple correction de commentaire) effaçait son statut.
    it('un statut opérationnel hors de la liste fixe est conservé : affiché à l\'ouverture, jamais effacé ni réécrit à l\'enregistrement', async function () {
      const tables = await loadFixtureState();
      const record = { ...tables.Projets.find(p => p.Acronyme === 'INNOVX'), Statut_operationnel_projet: 'Reporté à 2027' };
      window.ProjectModal.open(record);
      assertEqual(modalEl().querySelector('#cp-statut').value, 'Reporté à 2027', 'le statut du projet doit rester sélectionné');
      setValue(modalEl().querySelector('#cp-comment'), 'Simple correction de commentaire');
      await modalEl().querySelector('[data-cp-save]').onclick();
      assertEqual(window.__TEST_CALLS__.length, 1);
      assertEqual(window.__TEST_CALLS__[0].fields.comentaire_general_Suivi_projet, 'Simple correction de commentaire');
      assertFalse('Statut_operationnel_projet' in window.__TEST_CALLS__[0].fields, 'le statut de Grist ne doit pas être effacé : il n\'est même pas envoyé (audit E1)');
    });

    it('le statut hors liste n\'est pas reporté sur le projet ouvert ensuite (création ou autre projet)', async function () {
      const tables = await loadFixtureState();
      const record = { ...tables.Projets.find(p => p.Acronyme === 'INNOVX'), Statut_operationnel_projet: 'Reporté à 2027' };
      window.ProjectModal.open(record);
      window.ProjectModal.open(); // création
      const select = modalEl().querySelector('#cp-statut');
      assertEqual(select.value, 'En attente des dispo des fonds', 'valeur par défaut à la création');
      assertFalse(Array.from(select.options).some(option => option.value === 'Reporté à 2027'), 'l\'option ajoutée pour le projet précédent doit disparaître');
      assertEqual(select.options.length, 7, 'la liste fixe de 7 valeurs seulement');
    });

    // Signalé par le fil Installation des fonds (12/11/2026) : le Grist d'Antoine contient des valeurs d'Action ligne
    // OPE que la modale ne propose pas (ex. « ligne validée »). Le <select> se vidait à l'ouverture et le moindre
    // enregistrement effaçait l'action dans Grist.
    it('une Action ligne OPE hors liste (« ligne validée ») est conservée : puce affichée à l\'ouverture, jamais effacée ni réécrite à l\'enregistrement', async function () {
      const tables = await loadFixtureState();
      const record = { ...tables.Projets.find(p => p.Acronyme === 'INNOVX'), Action_Ligne_OPE_a_faire: 'ligne validée' };
      window.ProjectModal.open(record);
      assertEqual(modalEl().querySelector('#cp-Action_Ligne_OPE_a_faire').value, 'ligne validée', 'l\'action doit rester sélectionnée');
      const chip = modalEl().querySelector('.cp-chip-row [data-value="ligne validée"]');
      assertTrue(!!chip && chip.classList.contains('active'), 'une puce active doit montrer la valeur inconnue');
      setValue(modalEl().querySelector('#cp-comment'), 'Simple correction de commentaire');
      await modalEl().querySelector('[data-cp-save]').onclick();
      assertEqual(window.__TEST_CALLS__.length, 1);
      assertEqual(window.__TEST_CALLS__[0].fields.comentaire_general_Suivi_projet, 'Simple correction de commentaire');
      assertFalse('Action_Ligne_OPE_a_faire' in window.__TEST_CALLS__[0].fields, 'l\'action de Grist ne doit pas être effacée : elle n\'est même pas envoyée (audit E1)');
    });

    it('la puce d\'une Action ligne OPE hors liste peut être décochée puis recochée, et choisir une autre action la remplace', async function () {
      const tables = await loadFixtureState();
      const record = { ...tables.Projets.find(p => p.Acronyme === 'INNOVX'), Action_Ligne_OPE_a_faire: 'ligne validée' };
      window.ProjectModal.open(record);
      const select = modalEl().querySelector('#cp-Action_Ligne_OPE_a_faire');
      const chip = () => modalEl().querySelector('.cp-chip-row [data-value="ligne validée"]');
      chip().click();
      assertEqual(select.value, '', 'cliquer la puce active la décoche');
      assertTrue(!!chip(), 'la puce reste proposée pour pouvoir la recocher');
      chip().click();
      assertEqual(select.value, 'ligne validée');
      modalEl().querySelector('.cp-chip-row [data-value="Prolongation de ligne"]').click();
      assertEqual(select.value, 'Prolongation de ligne', 'choisir une autre action remplace la valeur hors liste');
    });

    it('l\'Action ligne OPE hors liste n\'est pas reportée sur le projet ouvert ensuite (création ou autre projet)', async function () {
      const tables = await loadFixtureState();
      const record = { ...tables.Projets.find(p => p.Acronyme === 'INNOVX'), Action_Ligne_OPE_a_faire: 'ligne validée' };
      window.ProjectModal.open(record);
      window.ProjectModal.open(); // création
      const select = modalEl().querySelector('#cp-Action_Ligne_OPE_a_faire');
      assertEqual(select.value, '', 'aucune action à la création');
      assertEqual(select.options.length, 5, 'la liste fixe de 5 valeurs seulement');
      assertFalse(!!modalEl().querySelector('.cp-chip-row [data-value="ligne validée"]'), 'la puce du projet précédent doit disparaître');
    });
  });

  describe('Modale Projet — champs référence (Ligne_OPE, texte libre)', function () {
    it('pousse Ligne_OPE au format ReferenceList (["L", id]), jamais un id nu', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      pickRef('Ligne_OPE', 'OPE', 'OPE-2026-001');
      await modalEl().querySelector('[data-cp-save]').onclick();

      const call = window.__TEST_CALLS__[0];
      assertDeepEqual(call.fields.Ligne_OPE, ['L', 1]);
    });

    it('pousse Ligne_OPE=["L"] (jamais 0 ni null) quand aucune ligne OPE n\'est sélectionnée', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      await modalEl().querySelector('[data-cp-save]').onclick();

      const call = window.__TEST_CALLS__[0];
      assertDeepEqual(call.fields.Ligne_OPE, ['L']);
    });

    // Bugs signalés par Antoine le 22/10/2026 (capture à l'appui) sur le champ rapporté
    // "Installée chez" : 1) affichait le brut Grist "L,43" (String(['L', 43])) au lieu du
    // nom de la structure, 2) ne se mettait pas à jour tant qu'on changeait la ligne OPE
    // dans la modale sans la réenregistrer. Cause commune : le champ lisait directement
    // la formule Ligne_OPE_installe_chez (ReferenceList, recalculée côté Grist seulement
    // après sauvegarde) au lieu de la recalculer lui-même depuis la ligne OPE réellement
    // sélectionnée.
    it('"Installée chez (rapporté)" affiche le nom de la structure en édition, jamais le brut Grist ("L,43")', async function () {
      const tables = await loadFixtureState();
      const record = tables.Projets.find(p => p.Acronyme === 'INNOVX');
      window.ProjectModal.open(record);
      assertEqual(modalEl().querySelector('#cp-Ligne_OPE_installe_chez').value, 'LAB1',
        'doit résoudre la Structure réelle de la ligne OPE, pas afficher ["L", id] tel quel');
    });

    it('"Installée chez (rapporté)" se met à jour sans réenregistrer quand on choisit une autre ligne OPE existante', async function () {
      const tables = await loadFixtureState();
      const record = tables.Projets.find(p => p.Acronyme === 'INNOVX');
      window.ProjectModal.open(record);
      assertEqual(modalEl().querySelector('#cp-Ligne_OPE_installe_chez').value, 'LAB1');
      pickRef('Ligne_OPE', 'OPE-2026-002', 'OPE-2026-002');
      assertEqual(modalEl().querySelector('#cp-Ligne_OPE_installe_chez').value, 'DIR1',
        'changer de ligne OPE dans la modale doit recalculer "Installée chez" tout de suite');
    });

    it('"Installée chez (rapporté)" se vide quand on retire la ligne OPE (croix de suppression)', async function () {
      const tables = await loadFixtureState();
      const record = tables.Projets.find(p => p.Acronyme === 'INNOVX');
      window.ProjectModal.open(record);
      assertEqual(modalEl().querySelector('#cp-Ligne_OPE_installe_chez').value, 'LAB1');
      fireMouse(refInput('Ligne_OPE').parentElement.querySelector('.cp-ref-clear'), 'mousedown');
      assertEqual(modalEl().querySelector('#cp-Ligne_OPE_installe_chez').value, '', 'retirer la ligne OPE doit aussi vider le champ rapporté');
    });

    it('efface le texte tapé dans un champ référence si aucune suggestion n\'est cliquée', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      const input = refInput('Porteur_2');
      setValue(input, 'Alice');
      fire(input, 'input');
      assertEqual(input.value, 'Alice', 'le texte tapé reste affiché pendant la recherche');
      fire(input, 'blur');
      await wait(200);
      assertEqual(input.value, '', 'sans clic sur une suggestion, le texte libre ne doit pas rester affiché');
      assertEqual(input.dataset.id, '', 'aucun id ne doit être retenu');
    });

    it('ne pousse jamais un Porteur_2 texte-libre : seule une personne cliquée dans la liste est enregistrée', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      const input = refInput('Porteur_2');
      setValue(input, 'Personne qui n\'existe pas');
      fire(input, 'input');
      fire(input, 'blur');
      await wait(200);
      await modalEl().querySelector('[data-cp-save]').onclick();

      const call = window.__TEST_CALLS__[0];
      assertEqual(call.fields.Porteur_2, null, 'un texte non sélectionné ne doit jamais être poussé comme porteur');
    });
  });

  describe('Modale Projet — champs référence affichés "en bulle" avec croix de suppression', function () {
    it('passe en "bulle" (cp-ref-has-value) dès qu\'une valeur est sélectionnée, puis en sort si on retape', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      const input = refInput('Porteur_1');
      assertTrue(!input.closest('.cp-ref').classList.contains('cp-ref-has-value'), 'pas de bulle tant qu\'aucune valeur n\'est retenue');

      pickRef('Porteur_1', 'Alice', 'Alice Martin');
      assertTrue(input.closest('.cp-ref').classList.contains('cp-ref-has-value'), 'la bulle doit apparaître une fois une personne sélectionnée');

      fire(input, 'input');
      assertTrue(!input.closest('.cp-ref').classList.contains('cp-ref-has-value'), 'retaper doit faire sortir du mode bulle (la valeur n\'est plus retenue tant que rien n\'est recliqué)');
    });

    it('la croix de suppression retire la valeur retenue sans ouvrir la fiche personne', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      pickRef('Porteur_1', 'Alice', 'Alice Martin');
      const input = refInput('Porteur_1');
      assertEqual(input.dataset.id, '1');

      const original = window.openEditPersonModal;
      let editOpened = false;
      window.openEditPersonModal = () => { editOpened = true; };
      try {
        const clearBtn = input.closest('.cp-ref').querySelector('.cp-ref-clear');
        assertTrue(!!clearBtn, 'un bouton de suppression doit exister sur le champ référence');
        clearBtn.onmousedown(fakeEvent());
      } finally {
        window.openEditPersonModal = original;
      }

      assertEqual(input.value, '', 'la croix doit vider le champ');
      assertEqual(input.dataset.id, '', 'la croix doit retirer l\'id retenu');
      assertTrue(!input.closest('.cp-ref').classList.contains('cp-ref-has-value'), 'la bulle doit disparaître après suppression');
      assertFalse(editOpened, 'cliquer la croix ne doit pas ouvrir la fiche personne (contrairement à un clic sur la bulle elle-même)');
    });

    it('ne pousse plus le porteur retiré via la croix lors de l\'enregistrement', async function () {
      // Porteur_3 reste optionnel (contrairement à Accompagnateur, devenu obligatoire
      // le 13/10/2026) : on peut donc le vider puis enregistrer sans être bloqué par
      // validateRequiredFields().
      await loadFixtureState();
      await fillMinimalValidProject();
      pickRef('Porteur_3', 'Bob', 'Bob Durand');
      const input = refInput('Porteur_3');
      input.closest('.cp-ref').querySelector('.cp-ref-clear').onmousedown(fakeEvent());

      await modalEl().querySelector('[data-cp-save]').onclick();
      const call = window.__TEST_CALLS__[0];
      assertEqual(call.fields.Porteur_3, null, 'le champ vidé via la croix ne doit pas être enregistré');
    });
  });

  describe('Modale Projet — prévisionnel financier et conventions', function () {
    it('calcule les totaux par année, par ligne et le total général', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      const table = modalEl().querySelector('.cp-fin');
      setValue(table.querySelector('[data-fin="c2026_M10_Fonctionnement"]'), '100');
      fire(table.querySelector('[data-fin="c2026_M10_Fonctionnement"]'), 'input');
      setValue(table.querySelector('[data-fin="c2026_M20_Investissement"]'), '50');
      fire(table.querySelector('[data-fin="c2026_M20_Investissement"]'), 'input');
      setValue(table.querySelector('[data-fin="c2027_M10_Fonctionnement"]'), '30');
      fire(table.querySelector('[data-fin="c2027_M10_Fonctionnement"]'), 'input');

      assertEqual(table.querySelector('[data-total="2026"]').textContent, '150');
      assertEqual(table.querySelector('[data-total="2027"]').textContent, '30');
      assertEqual(table.querySelector('[data-row-total="Details_depense_s_Fonctionnement"]').textContent, '130');
      assertEqual(table.querySelector('[data-grand-total]').textContent, '180');
    });

    it('synchronise les montants partenaires sur le total tant qu\'ils ne sont pas modifiés à la main', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      const table = modalEl().querySelector('.cp-fin');
      const fin = table.querySelector('[data-fin="c2026_M10_Fonctionnement"]');
      setValue(fin, '180');
      fire(fin, 'input');

      const p1 = modalEl().querySelector('#cp-Convention_montant_partenaire_1');
      const p2 = modalEl().querySelector('#cp-Convention_montant_partenaire_2');
      assertEqual(p1.value, '180', 'partenaire 1 doit suivre le total tant qu\'il n\'est pas modifié');
      assertEqual(p2.value, '0');

      setValue(p1, '50');
      fire(p1, 'input');
      assertEqual(p2.value, '130', 'partenaire 2 = total - partenaire 1');

      setValue(fin, '200');
      fire(fin, 'input');
      assertEqual(p1.value, '50', 'partenaire 1 modifié manuellement ne doit plus suivre le total');
      assertEqual(p2.value, '150', 'partenaire 2 continue de suivre (total - partenaire 1 manuel)');
    });
  });

  describe('Modale Projet — stabilité visuelle entre onglets', function () {
    // Ce runner de tests ne charge aucune feuille de style (cf. tests/index.html :
    // "ces tests valident les données/le DOM, pas la mise en page visuelle"), donc
    // une hauteur mesurée via getBoundingClientRect() serait ininterprétable ici
    // (sans CSS, .cp-hidden ne masque rien : tous les panneaux restent empilés,
    // quel que soit l'onglet "actif"). On vérifie donc directement, dans la feuille
    // de style réelle, la règle qui fixe la hauteur de la boîte — sans elle, la
    // boîte reprend sa hauteur au contenu et se redimensionne à chaque onglet.
    it('la feuille de style fixe une hauteur (pas seulement max-height) pour la boîte de la modale Projet', async function () {
      const res = await fetch('../css/creation-projet.css', { cache: 'no-store' });
      const css = await res.text();
      assertTrue(
        /#cp-project-modal\s+\.cp-box\s*\{[^}]*\bheight\s*:/i.test(css),
        'attendu une règle "#cp-project-modal .cp-box { height: ... }" pour empêcher le redimensionnement de la boîte au changement d\'onglet'
      );
    });

    it('rejoue l\'animation d\'entrée sur le panneau qui devient actif', function () {
      window.ProjectModal.open();
      modalEl().querySelector('[data-cp-tab="budget"]').click();
      const panel = modalEl().querySelector('[data-cp-panel="budget"]');
      assertTrue(panel.classList.contains('cp-panel-enter'), 'le panneau nouvellement actif doit recevoir la classe d\'animation d\'entrée');
    });

    it('ne redéclenche pas l\'animation en re-cliquant sur l\'onglet déjà actif', function () {
      window.ProjectModal.open();
      const panel = modalEl().querySelector('[data-cp-panel="general"]');
      panel.classList.remove('cp-panel-enter');
      modalEl().querySelector('[data-cp-tab="general"]').click();
      assertFalse(panel.classList.contains('cp-panel-enter'), 'cliquer sur l\'onglet déjà actif ne doit pas rejouer l\'animation');
    });
  });

  describe('Modale Projet — onglet Budget : saisie numérique stricte', function () {
    it('n\'est plus un <input type="number"> (supprime les flèches natives +/-)', function () {
      window.ProjectModal.open();
      const input = modalEl().querySelector('[data-fin="c2026_M10_Fonctionnement"]');
      assertEqual(input.type, 'text', 'les champs du prévisionnel budgétaire ne doivent plus être type="number"');
    });

    it('filtre la saisie pour ne garder que des chiffres et un seul point décimal', function () {
      window.ProjectModal.open();
      const input = modalEl().querySelector('[data-fin="c2026_M10_Fonctionnement"]');
      setValue(input, '12a3b.4.5xyz');
      fire(input, 'input');
      assertEqual(input.value, '123.45', 'les lettres doivent être retirées et un seul point décimal conservé');
    });
  });

  describe('Modale Projet — champs obligatoires à la création (13/10/2026)', function () {
    it('liste les champs manquants dans le message d\'erreur et bascule sur le premier onglet concerné (de gauche à droite)', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      pickRef('Programme', 'Programme A', 'Programme A');
      setValue(modalEl().querySelector('#cp-Projet'), 'Mon nouveau projet');
      setValue(modalEl().querySelector('#cp-Acronyme'), 'MNP');
      setValue(modalEl().querySelector('#cp-Description_rapide_projet'), 'Description du projet de test'); // sinon c'est Général le premier onglet incomplet (suite-project-modal-complements.js)
      // Rien dans Porteurs/Dates/Budget : le premier onglet avec un champ manquant,
      // en partant de la gauche (Général, Porteurs, Instance et dates, Budget et OPE, Convention),
      // est Porteurs.
      modalEl().querySelector('[data-cp-tab="budget"]').click();
      assertEqual(modalEl().dataset.activeTab, 'budget');

      await modalEl().querySelector('[data-cp-save]').onclick();

      const error = modalEl().querySelector('#cp-project-error').textContent;
      assertIncludes(error, 'Porteur 1');
      assertIncludes(error, 'VP porteur');
      assertIncludes(error, 'Accompagnateur');
      assertIncludes(error, 'Instance rattachée');
      assertIncludes(error, 'Date limite de financement');
      assertIncludes(error, 'Action ligne OPE');
      assertIncludes(error, 'Budget');
      assertTrue(!error.includes('Programme'), 'Programme est déjà rempli, il ne doit pas apparaître dans les champs manquants');
      assertTrue(!error.includes('Acronyme'), 'Acronyme est déjà rempli, il ne doit pas apparaître dans les champs manquants');
      assertEqual(modalEl().dataset.activeTab, 'porteurs', 'doit basculer sur le premier onglet incomplet en partant de la gauche (Porteurs), pas rester sur Budget');
      assertEqual(window.__TEST_CALLS__.length, 0, 'aucun appel Grist tant que des champs obligatoires manquent');
    });

    it('bascule sur Budget si seul le budget total est manquant (tous les autres champs remplis)', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      setValue(modalEl().querySelector('[data-fin="c2026_M10_Fonctionnement"]'), '0');
      fire(modalEl().querySelector('[data-fin="c2026_M10_Fonctionnement"]'), 'input');

      await modalEl().querySelector('[data-cp-save]').onclick();

      assertIncludes(modalEl().querySelector('#cp-project-error').textContent, 'Budget');
      assertEqual(modalEl().dataset.activeTab, 'budget');
      assertEqual(window.__TEST_CALLS__.length, 0);
    });

    it('Convention de reversement cochée : exige au moins un partenaire et un montant non nul', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      const checkbox = modalEl().querySelector('#cp-Convention_de_reversement');
      checkbox.checked = true;
      fire(checkbox, 'change');
      setValue(modalEl().querySelector('#cp-Convention_montant_partenaire_1'), '0');
      setValue(modalEl().querySelector('#cp-Convention_montant_partenaire_2'), '0');

      await modalEl().querySelector('[data-cp-save]').onclick();

      const error = modalEl().querySelector('#cp-project-error').textContent;
      assertIncludes(error, 'Partenaire');
      assertIncludes(error, 'Montant de convention');
      assertEqual(modalEl().dataset.activeTab, 'conventions');
      assertEqual(window.__TEST_CALLS__.length, 0);
    });

    it('Convention de reversement décochée : aucune exigence sur partenaires/montant', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      assertFalse(modalEl().querySelector('#cp-Convention_de_reversement').checked, 'décochée par défaut');

      await modalEl().querySelector('[data-cp-save]').onclick();

      assertEqual(window.__TEST_CALLS__.length, 1, 'la création doit réussir sans convention activée');
    });

    it('bloque la création si le Fonctionnement ne couvre pas la convention', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      const investissement = modalEl().querySelector('[data-fin="c2026_M20_Investissement"]');
      setValue(investissement, '500');
      fire(investissement, 'input'); // Fonctionnement=1000, total=1500 : p1/p2 auto-synchronisés sur 1500
      const partner = refInput('Partenaire_s_convention_reversement');
      fire(partner, 'focus');
      partner.parentElement.querySelector('.cp-ref-list button').click();
      const checkbox = modalEl().querySelector('#cp-Convention_de_reversement');
      checkbox.checked = true;
      fire(checkbox, 'change');

      await modalEl().querySelector('[data-cp-save]').onclick();

      assertIncludes(modalEl().querySelector('#cp-project-error').textContent, 'Fonctionnement');
      assertEqual(modalEl().dataset.activeTab, 'budget', 'doit basculer sur l\'onglet Budget');
      assertEqual(window.__TEST_CALLS__.length, 0, 'aucun enregistrement tant que le Fonctionnement ne couvre pas la convention');
    });

    it('n\'empêche pas la création quand le Fonctionnement couvre exactement la convention', async function () {
      await loadFixtureState();
      await fillMinimalValidProject(); // Fonctionnement=1000, aucune autre ligne : p1/p2 auto-synchronisés sur 1000
      const partner = refInput('Partenaire_s_convention_reversement');
      fire(partner, 'focus');
      partner.parentElement.querySelector('.cp-ref-list button').click();
      const checkbox = modalEl().querySelector('#cp-Convention_de_reversement');
      checkbox.checked = true;
      fire(checkbox, 'change');

      await modalEl().querySelector('[data-cp-save]').onclick();

      assertEqual(window.__TEST_CALLS__.length, 1, 'le Fonctionnement couvre exactement la convention : l\'enregistrement doit passer');
    });

    it('en édition, un Fonctionnement qui ne couvre pas la convention n\'empêche rien : bandeau orange, pas de message rouge, l\'enregistrement passe', async function () {
      const tables = await loadFixtureState();
      const record = tables.Projets.find(p => p.Acronyme === 'CONVENTIX'); // Convention_de_reversement déjà activée dans la fixture
      window.ProjectModal.open(record);
      const investissement = modalEl().querySelector('[data-fin="c2026_M20_Investissement"]');
      setValue(investissement, '500');
      fire(investissement, 'input'); // Fonctionnement=0 (fixture), convention auto-synchronisée sur 500

      await modalEl().querySelector('[data-cp-save]').onclick();

      assertEqual(modalEl().querySelector('#cp-project-error').textContent, '', 'aucun message rouge en modification (règle d\'Antoine du 07/12/2026)');
      assertEqual(window.__TEST_CALLS__.length, 1, 'l\'édition n\'est jamais bloquée, seule la création l\'est');
      assertEqual(window.__TEST_CALLS__[0].type, 'UpdateRecord');
    });

    it('en édition, le constat de la convention est dit en orange, sans « doit » ni « refusé »', async function () {
      const tables = await loadFixtureState();
      const record = tables.Projets.find(p => p.Acronyme === 'CONVENTIX');
      window.ProjectModal.open(record);
      const investissement = modalEl().querySelector('[data-fin="c2026_M20_Investissement"]');
      setValue(investissement, '500');
      fire(investissement, 'input');
      await modalEl().querySelector('[data-cp-save]').onclick();
      const warning = modalEl().querySelector('#cp-project-warning').textContent;
      assertIncludes(warning, 'Le budget de Fonctionnement');
      assertIncludes(warning, 'ne couvre pas l\'intégralité du montant de la convention de reversement');
      assertTrue(!warning.includes('doit') && !warning.includes('refus'), 'un avertissement, pas une règle qui refuse : ' + warning);
    });

    it('la pop-up d\'explication apparaît quand l\'utilisateur coche la case, pas à l\'ouverture d\'un projet où elle l\'est déjà', async function () {
      const tables = await loadFixtureState();
      const record = tables.Projets.find(p => p.Acronyme === 'CONVENTIX');
      window.ProjectModal.open(record);
      assertTrue(document.getElementById('cp-convention-notice').classList.contains('cp-hidden'),
        'la pop-up ne doit pas s\'afficher seulement parce que la convention était déjà active dans la fiche');

      const checkbox = modalEl().querySelector('#cp-Convention_de_reversement');
      checkbox.checked = false;
      fire(checkbox, 'change');
      assertTrue(document.getElementById('cp-convention-notice').classList.contains('cp-hidden'), 'décocher ne doit pas afficher la pop-up');
      checkbox.checked = true;
      fire(checkbox, 'change');
      assertFalse(document.getElementById('cp-convention-notice').classList.contains('cp-hidden'), 'cocher doit afficher la pop-up d\'explication');
    });

    it('le bouton "Relire l\'onglet Budget" de la pop-up referme la pop-up et bascule sur l\'onglet Budget', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      modalEl()._setActiveTab('conventions');
      const checkbox = modalEl().querySelector('#cp-Convention_de_reversement');
      checkbox.checked = true;
      fire(checkbox, 'change');
      const notice = document.getElementById('cp-convention-notice');
      assertFalse(notice.classList.contains('cp-hidden'));

      notice.querySelector('[data-cp-convention-review]').click();

      assertTrue(notice.classList.contains('cp-hidden'), 'la pop-up doit se refermer');
      assertEqual(modalEl().dataset.activeTab, 'budget', 'doit basculer sur l\'onglet Budget');
    });

    it('le message permanent de l\'onglet Budget suit l\'état de la case, y compris à l\'ouverture d\'un projet où elle est déjà cochée', async function () {
      const tables = await loadFixtureState();
      window.ProjectModal.open();
      const banner = () => document.getElementById('cp-budget-convention-notice');
      assertTrue(banner().classList.contains('cp-hidden'), 'masqué par défaut en création (case décochée)');

      const checkbox = modalEl().querySelector('#cp-Convention_de_reversement');
      checkbox.checked = true;
      fire(checkbox, 'change');
      assertFalse(banner().classList.contains('cp-hidden'), 'visible dès que la case est cochée');
      checkbox.checked = false;
      fire(checkbox, 'change');
      assertTrue(banner().classList.contains('cp-hidden'), 'masqué à nouveau si la case est décochée');

      const record = tables.Projets.find(p => p.Acronyme === 'CONVENTIX');
      window.ProjectModal.open(record);
      assertFalse(banner().classList.contains('cp-hidden'), 'doit être visible dès l\'ouverture d\'un projet où la convention est déjà active');
    });

    it('n\'applique aucune validation de champs obligatoires en édition (une fiche ancienne incomplète reste modifiable)', async function () {
      const tables = await loadFixtureState();
      // INNOVX (fixture) n'a ni VP_porteur_signataire_notif, ni Date_limite_financement, ni Action
      // ligne OPE renseignés — désormais tous obligatoires à la création, mais pas
      // en édition : la fiche doit rester enregistrable telle quelle.
      const record = tables.Projets.find(p => p.Acronyme === 'INNOVX');
      window.ProjectModal.open(record);
      assertEqual(refInput('VP_porteur_signataire_notif').dataset.id, '', 'VP porteur non renseigné dans la fixture');
      assertEqual(modalEl().querySelector('#cp-Date_limite_financement').value, '', 'Date limite de financement non renseignée dans la fixture');

      setValue(modalEl().querySelector('#cp-comment'), 'Une correction'); // seule une colonne changée est écrite (audit E1) : elle prouve que l'enregistrement part
      await modalEl().querySelector('[data-cp-save]').onclick();

      assertEqual(window.__TEST_CALLS__.length, 1, 'l\'édition doit réussir malgré les champs obligatoires manquants');
      assertEqual(window.__TEST_CALLS__[0].type, 'UpdateRecord');
      assertEqual(modalEl().querySelector('#cp-project-error').textContent, '');
    });

    // Demande d'Antoine du 22/10/2026 : en édition, ne jamais bloquer l'enregistrement
    // (déjà le cas ci-dessus), mais afficher un bandeau orange (non bloquant, distinct
    // du message d'erreur rouge) listant ce qui manque encore.
    it('affiche un bandeau orange listant les champs obligatoires manquants en édition, sans bloquer', async function () {
      const tables = await loadFixtureState();
      const record = tables.Projets.find(p => p.Acronyme === 'INNOVX');
      window.ProjectModal.open(record);
      const warning = modalEl().querySelector('#cp-project-warning');
      assertIncludes(warning.textContent, 'Description rapide du projet');
      assertIncludes(warning.textContent, 'VP porteur');
      assertIncludes(warning.textContent, 'Date limite de financement');
      assertIncludes(warning.textContent, 'Action ligne OPE');

      setValue(modalEl().querySelector('#cp-comment'), 'Une correction'); // seule une colonne changée est écrite (audit E1)
      await modalEl().querySelector('[data-cp-save]').onclick();
      assertEqual(window.__TEST_CALLS__.length, 1, 'le bandeau est informatif, il ne doit jamais bloquer l\'enregistrement');
    });

    it('n\'affiche aucun bandeau en édition quand tous les champs obligatoires sont déjà remplis', async function () {
      const tables = await loadFixtureState();
      // INNOVX (fixture) n'a que 4 champs manquants : Description rapide du projet, VP porteur, Date limite de
      // financement et Action ligne OPE (Porteur_1/Accompagnateur/Instance_ratachee/
      // budget sont déjà renseignés) — on les complète pour obtenir un cas réellement
      // complet et vérifier que le bandeau se vide en conséquence.
      const record = tables.Projets.find(p => p.Acronyme === 'INNOVX');
      window.ProjectModal.open(record);
      pickRef('VP_porteur_signataire_notif', 'Bob', 'Bob Durand');
      setValue(modalEl().querySelector('#cp-Description_rapide_projet'), 'Description du projet de test');
      setValue(modalEl().querySelector('#cp-Date_limite_financement'), '2027-01-15');
      const opeChip = modalEl().querySelector('.cp-chip-row [data-value="Creation de ligne"]');
      opeChip.click();
      // Le bandeau ne se recalcule qu'à l'ouverture et au clic sur Enregistrer (comme la
      // validation de création) : on déclenche donc l'enregistrement pour le rafraîchir.
      await modalEl().querySelector('[data-cp-save]').onclick();
      assertEqual(modalEl().querySelector('#cp-project-warning').textContent, '', 'plus aucun champ manquant : le bandeau doit rester vide');
    });

    it('n\'affiche jamais le bandeau orange en création (le message rouge bloquant suffit)', function () {
      window.ProjectModal.open();
      assertEqual(modalEl().querySelector('#cp-project-warning').textContent, '', 'pas de bandeau orange en création');
    });
  });

  // Demande d'Antoine du 03/11/2026 : au-delà de 20 000 €, rappeler (pop-up non bloquante)
  // que le versement d'une convention de reversement se fait en 70 % puis 30 %.
  describe('Modale Projet — rappel versement 70/30 au-delà de 20 000 € (03/11/2026)', function () {
    function notice() { return document.getElementById('cp-convention-7030-notice'); }
    // Fait passer le total du budget (donc le montant de convention, synchronisé
    // automatiquement sur le total tant que les deux champs partenaire ne sont pas
    // modifiés à la main) au-dessus ou en dessous du seuil, via la ligne Investissement.
    function setInvestissement(value) {
      const investissement = modalEl().querySelector('[data-fin="c2026_M20_Investissement"]');
      setValue(investissement, value);
      fire(investissement, 'input');
    }

    it('affiche la pop-up quand le montant dépasse 20 000 € via une ligne de budget (synchronisation automatique)', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      const checkbox = modalEl().querySelector('#cp-Convention_de_reversement');
      checkbox.checked = true;
      fire(checkbox, 'change');
      assertTrue(notice().classList.contains('cp-hidden'), 'pas encore affichée : montant à 1000 sous le seuil');

      setInvestissement('24000'); // Fonctionnement=1000 + Investissement=24000 => total 25000, synchronisé sur les partenaires
      assertFalse(notice().classList.contains('cp-hidden'), 'le montant synchronisé automatiquement doit déclencher la pop-up');
    });

    it('affiche la pop-up quand les deux champs partenaire sont modifiés à la main pour dépasser 20 000 €', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      const checkbox = modalEl().querySelector('#cp-Convention_de_reversement');
      checkbox.checked = true;
      fire(checkbox, 'change');

      // Une fois les deux champs modifiés à la main, la synchronisation automatique
      // (qui recalque sinon l'un sur le total moins l'autre) ne les touche plus.
      const p1 = modalEl().querySelector('#cp-Convention_montant_partenaire_1');
      const p2 = modalEl().querySelector('#cp-Convention_montant_partenaire_2');
      setValue(p1, '15000');
      fire(p1, 'input');
      setValue(p2, '10000');
      fire(p2, 'input');
      assertFalse(notice().classList.contains('cp-hidden'), '15000 + 10000 = 25000 > 20000 doit déclencher la pop-up');
    });

    it('affiche la pop-up en cochant la case si le montant est déjà au-dessus du seuil', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      setInvestissement('24000');
      assertTrue(notice().classList.contains('cp-hidden'), 'la case n\'est pas encore cochée : pas de pop-up');

      const checkbox = modalEl().querySelector('#cp-Convention_de_reversement');
      checkbox.checked = true;
      fire(checkbox, 'change');
      assertFalse(notice().classList.contains('cp-hidden'), 'cocher la case alors que le montant dépasse déjà 20 000 € doit afficher la pop-up');
    });

    it('ne réaffiche pas la pop-up à chaque frappe tant que le montant reste au-dessus du seuil', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      const checkbox = modalEl().querySelector('#cp-Convention_de_reversement');
      checkbox.checked = true;
      fire(checkbox, 'change');
      setInvestissement('24000');
      assertFalse(notice().classList.contains('cp-hidden'));
      notice().querySelector('[data-cp-convention-7030-close]').click();
      assertTrue(notice().classList.contains('cp-hidden'), 'fermée par l\'utilisateur');

      setInvestissement('29000'); // total 30000, toujours au-dessus du seuil
      assertTrue(notice().classList.contains('cp-hidden'), 'ne doit pas se rouvrir toute seule : le seuil n\'a pas été re-franchi depuis le bas');
    });

    it('réarme la pop-up si le montant redescend sous le seuil puis le dépasse à nouveau', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      const checkbox = modalEl().querySelector('#cp-Convention_de_reversement');
      checkbox.checked = true;
      fire(checkbox, 'change');
      setInvestissement('24000'); // total 25000
      assertFalse(notice().classList.contains('cp-hidden'));
      notice().querySelector('[data-cp-convention-7030-close]').click();

      setInvestissement('14000'); // total 15000, sous le seuil
      assertTrue(notice().classList.contains('cp-hidden'), 'redescend sous le seuil : toujours masquée');

      setInvestissement('20000'); // total 21000, repasse au-dessus
      assertFalse(notice().classList.contains('cp-hidden'), 'un nouveau franchissement du seuil doit réafficher la pop-up');
    });

    it('n\'affiche pas la pop-up seulement parce qu\'on ouvre un projet déjà au-dessus du seuil', async function () {
      const tables = await loadFixtureState();
      const record = tables.Projets.find(p => p.Acronyme === 'CONVENTIX');
      record.Convention_montant_partenaire_1 = 25000;
      window.ProjectModal.open(record);
      assertTrue(notice().classList.contains('cp-hidden'), 'l\'ouverture seule ne doit jamais déclencher la pop-up');
    });

    it('le bouton Fermer referme la pop-up', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      const checkbox = modalEl().querySelector('#cp-Convention_de_reversement');
      checkbox.checked = true;
      fire(checkbox, 'change');
      setInvestissement('24000');
      assertFalse(notice().classList.contains('cp-hidden'));
      notice().querySelector('[data-cp-convention-7030-close]').click();
      assertTrue(notice().classList.contains('cp-hidden'));
    });
  });

  describe('Modale Projet — champ Instance rattachée dans Instance et dates', function () {
    it('se trouve dans le panneau Instance et dates, plus dans Porteurs', function () {
      window.ProjectModal.open();
      assertTrue(!!modalEl().querySelector('[data-cp-panel="dates"] [data-ref="Instance_ratachee"]'), 'Instance_ratachee doit être dans le panneau Instance et dates');
      assertTrue(!modalEl().querySelector('[data-cp-panel="porteurs"] [data-ref="Instance_ratachee"]'), 'Instance_ratachee ne doit plus être dans le panneau Porteurs');
    });
  });

  // Pré-remplissages demandés le 15/10/2026 : uniquement à la création (jamais en
  // édition), le champ reste modifiable/effaçable ensuite. Les fixtures standards
  // (Annuaire sans "Etienne DUGUET", Suivi_Instance sans colonne `date`) ne
  // déclenchent aucun pré-remplissage : déjà couvert par les tests "champs
  // obligatoires" plus haut, qui s'appuient sur ces deux champs restant vides.
  describe('Modale Projet — pré-remplissage VP porteur (Etienne DUGUET) à la création (15/10/2026)', function () {
    function addAnnuaireRow(row) {
      const current = window.CoreState.getTable('Annuaire');
      window.CoreState.setTable('Annuaire', [...current, row]);
      return row.id;
    }

    it('pré-remplit VP porteur quand une seule fiche "Etienne DUGUET" existe (insensible aux accents)', async function () {
      const tables = await loadFixtureState();
      const id = Math.max(...tables.Annuaire.map(r => r.id)) + 1;
      addAnnuaireRow({ id, NOM: 'DUGUET', Prenom: 'Étienne', nom_et_Prenom: 'Étienne DUGUET' });
      window.ProjectModal.open();
      assertEqual(refInput('VP_porteur_signataire_notif').dataset.id, String(id), 'Étienne DUGUET doit être pré-rempli comme VP porteur à la création');
      assertEqual(refInput('VP_porteur_signataire_notif').value, 'Étienne DUGUET');
    });

    it('ne pré-remplit rien si plusieurs fiches "Etienne DUGUET" existent (ambigu)', async function () {
      const tables = await loadFixtureState();
      const base = Math.max(...tables.Annuaire.map(r => r.id));
      addAnnuaireRow({ id: base + 1, NOM: 'DUGUET', Prenom: 'Etienne', nom_et_Prenom: 'Etienne DUGUET' });
      addAnnuaireRow({ id: base + 2, NOM: 'DUGUET', Prenom: 'Etienne', nom_et_Prenom: 'Etienne DUGUET' });
      window.ProjectModal.open();
      assertEqual(refInput('VP_porteur_signataire_notif').dataset.id, '', 'deux fiches correspondantes : trop ambigu pour en présélectionner une');
    });

    it('la valeur pré-remplie reste modifiable et effaçable', async function () {
      const tables = await loadFixtureState();
      const id = Math.max(...tables.Annuaire.map(r => r.id)) + 1;
      addAnnuaireRow({ id, NOM: 'DUGUET', Prenom: 'Etienne', nom_et_Prenom: 'Etienne DUGUET' });
      window.ProjectModal.open();
      assertEqual(refInput('VP_porteur_signataire_notif').dataset.id, String(id));
      pickRef('VP_porteur_signataire_notif', 'Alice', 'Alice Martin');
      assertEqual(refInput('VP_porteur_signataire_notif').dataset.id, '1', 'doit pouvoir remplacer la valeur pré-remplie par un autre choix');
      refInput('VP_porteur_signataire_notif').closest('.cp-ref').querySelector('.cp-ref-clear').onmousedown(fakeEvent());
      assertEqual(refInput('VP_porteur_signataire_notif').dataset.id, '', 'doit pouvoir effacer la valeur pré-remplie via la croix');
    });

    it('ne s\'applique pas en édition, même si une fiche "Etienne DUGUET" correspond', async function () {
      const tables = await loadFixtureState();
      const id = Math.max(...tables.Annuaire.map(r => r.id)) + 1;
      addAnnuaireRow({ id, NOM: 'DUGUET', Prenom: 'Etienne', nom_et_Prenom: 'Etienne DUGUET' });
      const record = window.CoreState.getTable('Projets').find(p => p.Acronyme === 'INNOVX');
      window.ProjectModal.open(record);
      assertEqual(refInput('VP_porteur_signataire_notif').dataset.id, '', 'INNOVX n\'a pas de VP porteur dans la fixture : l\'édition ne doit pas en choisir un à sa place');
    });
  });

  describe('Modale Projet — pré-remplissage Instance rattachée (date la plus proche) à la création (15/10/2026)', function () {
    function daysFromNow(days) { return Math.floor(Date.now() / 1000) + days * 86400; }

    it('choisit la prochaine instance à venir plutôt qu\'une passée ou plus lointaine', async function () {
      await loadFixtureState();
      window.CoreState.setTable('Suivi_Instance', [
        { id: 1, Nom: 'CTO Innovation#1 - Comité passé', date: daysFromNow(-30) },
        { id: 2, Nom: 'CTO FARE#2 - Comité prochain', date: daysFromNow(10) },
        { id: 3, Nom: 'CTO Innovation#3 - Comité plus tard', date: daysFromNow(60) }
      ]);
      window.ProjectModal.open();
      assertEqual(refInput('Instance_ratachee').dataset.id, '2', 'doit choisir la plus proche instance à venir');
    });

    it('retombe sur l\'instance passée la plus récente si aucune n\'est à venir', async function () {
      await loadFixtureState();
      window.CoreState.setTable('Suivi_Instance', [
        { id: 1, Nom: 'CTO Innovation#1 - Comité ancien', date: daysFromNow(-90) },
        { id: 2, Nom: 'CTO FARE#2 - Comité récent', date: daysFromNow(-5) }
      ]);
      window.ProjectModal.open();
      assertEqual(refInput('Instance_ratachee').dataset.id, '2', 'doit choisir la plus récente passée en l\'absence d\'instance à venir');
    });

    it('laisse le champ vide si aucune instance n\'a de date renseignée', async function () {
      await loadFixtureState();
      window.CoreState.setTable('Suivi_Instance', [{ id: 1, Nom: 'CTO Innovation#1 - Comité sans date' }]);
      window.ProjectModal.open();
      assertEqual(refInput('Instance_ratachee').dataset.id, '', 'aucune date connue : ne doit rien présélectionner');
    });

    it('la valeur pré-remplie reste modifiable', async function () {
      await loadFixtureState();
      window.CoreState.setTable('Suivi_Instance', [
        { id: 1, Nom: 'CTO Innovation#1 - Comité passé', date: daysFromNow(-30) },
        { id: 2, Nom: 'CTO FARE#2 - Comité prochain', date: daysFromNow(10) }
      ]);
      window.ProjectModal.open();
      assertEqual(refInput('Instance_ratachee').dataset.id, '2');
      pickRef('Instance_ratachee', 'Comité passé', 'CTO Innovation#1 - Comité passé');
      assertEqual(refInput('Instance_ratachee').dataset.id, '1', 'doit pouvoir remplacer la valeur pré-remplie par un autre choix');
    });

    it('ne s\'applique pas en édition', async function () {
      await loadFixtureState();
      window.CoreState.setTable('Suivi_Instance', [{ id: 99, Nom: 'CTO Innovation#1 - Comité prochain', date: daysFromNow(10) }]);
      const record = window.CoreState.getTable('Projets').find(p => p.Acronyme === 'NOTIFY');
      window.ProjectModal.open(record);
      assertEqual(refInput('Instance_ratachee').dataset.id, '', 'NOTIFY n\'a pas d\'instance rattachée dans la fixture : l\'édition ne doit pas en choisir une à sa place');
    });

    // Demande d'Antoine du 03/11/2026 : ne retenir que les instances CTO Innovation
    // ou CTO FARE — le type est le préfixe de Nom avant le "#" (Instances n'est pas
    // chargée, voir docs/grist_usage.md).
    it('ignore les instances d\'un autre type, même si elles sont plus proches dans le temps', async function () {
      await loadFixtureState();
      window.CoreState.setTable('Suivi_Instance', [
        { id: 1, Nom: 'Comité scientifique#5 - Comité proche', date: daysFromNow(2) },
        { id: 2, Nom: 'CTO Innovation#1 - Comité plus loin', date: daysFromNow(20) }
      ]);
      window.ProjectModal.open();
      assertEqual(refInput('Instance_ratachee').dataset.id, '2', 'le Comité scientifique n\'est pas CTO Innovation/FARE : doit être ignoré même s\'il est plus proche');
    });

    it('retient un comité CTO FARE tout autant qu\'un CTO Innovation (insensible à la casse)', async function () {
      await loadFixtureState();
      window.CoreState.setTable('Suivi_Instance', [{ id: 1, Nom: 'cto fare#9 - Comité FARE', date: daysFromNow(15) }]);
      window.ProjectModal.open();
      assertEqual(refInput('Instance_ratachee').dataset.id, '1');
    });

    it('laisse le champ vide si seules des instances d\'un autre type ont une date', async function () {
      await loadFixtureState();
      window.CoreState.setTable('Suivi_Instance', [{ id: 1, Nom: 'Comité scientifique#5 - Comité proche', date: daysFromNow(5) }]);
      window.ProjectModal.open();
      assertEqual(refInput('Instance_ratachee').dataset.id, '', 'aucune instance CTO Innovation/FARE : ne doit rien présélectionner');
    });
  });

  // Demande d'Antoine du 15/12/2026 : « pour le choix auto du CTO, peux-tu prendre le plus proche ? et pas forcément le suivant ? comme ça si rentré juste après un CTO
  // ça reprend le bon ». Règle générale testée : la séance CTO la plus proche de la date du jour, passée OU à venir ; à égale distance, celle À VENIR (règle d'avant) ;
  // jamais un autre type de comité ; rien si aucune séance CTO datée. Les dates sont des jours entiers (Grist Date() = minuit UTC), comme dans Grist.
  describe('Modale Projet — Instance rattachée : la séance CTO la plus PROCHE, passée ou à venir (15/12/2026)', function () {
    // Minuit UTC du jour local, décalé de `days` jours : la forme exacte d'un Grist Date().
    const day = days => { const d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 1000 + days * 86400; };
    const at = (rowsList, now) => { const r = window.ProjectModal.nearestCtoSeance(rowsList, now); return r ? r.id : null; };
    const cto = (id, days, type) => ({ id, Nom: `${type || 'CTO Innovation'}#${id} - séance ${id}`, date: day(days) });
    // Midi, heure locale, du jour `days` jours après aujourd'hui : « maintenant » à un instant précis de la journée.
    const noon = days => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, 12, 0, 0); };

    it('séance PASSÉE plus proche que la suivante : on reprend la passée (le cas « saisi juste après un CTO »)', async function () {
      assertEqual(at([cto(1, -3), cto(2, 20)], noon(0)), 1);
      assertEqual(at([cto(2, 20), cto(1, -3)], noon(0)), 1, 'l\'ordre des lignes n\'y change rien');
      assertEqual(at([cto(1, -1), cto(2, 2)], noon(0)), 1, 'hier plutôt qu\'après-demain');
    });

    it('séance à VENIR plus proche que la dernière passée : on prend la prochaine', async function () {
      assertEqual(at([cto(1, -40), cto(2, 5)], noon(0)), 2);
      assertEqual(at([cto(1, -40), cto(2, 5), cto(3, 60)], noon(0)), 2, 'la plus proche des deux à venir');
    });

    it('à ÉGALE distance (10 jours avant, 10 jours après) : la séance à venir l\'emporte, dans les deux ordres de lignes', async function () {
      assertEqual(at([cto(1, -10), cto(2, 10)], noon(0)), 2);
      assertEqual(at([cto(2, 10), cto(1, -10)], noon(0)), 2);
      assertEqual(at([cto(1, -1), cto(2, 1)], noon(0)), 2, 'la veille et le lendemain');
    });

    it('séance d\'AUJOURD\'HUI : distance zéro, quelle que soit l\'heure de la journée, même avec une séance demain ou hier', async function () {
      assertEqual(at([cto(1, -1), cto(2, 0), cto(3, 1)], new Date(noon(0).getFullYear(), noon(0).getMonth(), noon(0).getDate(), 0, 1)), 2, 'à 00 h 01');
      assertEqual(at([cto(1, -1), cto(2, 0), cto(3, 1)], new Date(noon(0).getFullYear(), noon(0).getMonth(), noon(0).getDate(), 23, 59)), 2, 'à 23 h 59');
    });

    it('seule séance connue, très ancienne ou très lointaine : on la prend quand même (c\'est la plus proche)', async function () {
      assertEqual(at([cto(1, -400)], noon(0)), 1);
      assertEqual(at([cto(1, 400)], noon(0)), 1);
    });

    it('CTO FARE et CTO Innovation comptent pareil ; un autre type de comité, même le plus proche, est ignoré', async function () {
      assertEqual(at([cto(1, -2, 'CTO FARE'), cto(2, 30, 'CTO Innovation')], noon(0)), 1, 'CTO FARE passé plus proche');
      assertEqual(at([cto(1, 0, 'Comité scientifique'), cto(2, -4, 'cto innovation'), cto(3, 9, 'Comité de pilotage')], noon(0)), 2);
    });

    it('même date pour deux séances (CTO Innovation et CTO FARE le même jour) : toujours la même, la première de la table', async function () {
      assertEqual(at([cto(7, 3, 'CTO FARE'), cto(4, 3)], noon(0)), 4);
      assertEqual(at([cto(4, 3), cto(7, 3, 'CTO FARE')], noon(0)), 4);
    });

    it('AUCUNE séance CTO : rien (table vide, aucune table, seulement d\'autres comités, séances sans date ou à date 0)', async function () {
      assertEqual(at([], noon(0)), null);
      assertEqual(at(undefined, noon(0)), null);
      assertEqual(at([cto(1, 2, 'Comité scientifique')], noon(0)), null);
      assertEqual(at([{ id: 1, Nom: 'CTO Innovation#1 - sans date' }, { id: 2, Nom: 'CTO FARE#2 - zéro', date: 0 }], noon(0)), null);
      assertEqual(at([{ id: 1, Nom: 'CTO Innovation#1 - sans date' }, cto(2, -8)], noon(0)), 2, 'une séance sans date n\'empêche pas de prendre la datée');
    });

    it('la création pré-remplit bien cette séance dans le champ « Instance rattachée » (passée plus proche, puis à venir plus proche), et le champ reste modifiable', async function () {
      await loadFixtureState();
      window.CoreState.setTable('Suivi_Instance', [cto(1, -3), cto(2, 20), cto(3, -90)]);
      window.ProjectModal.open();
      assertEqual(refInput('Instance_ratachee').dataset.id, '1', 'juste après un CTO : le CTO qui vient d\'avoir lieu');
      window.CoreState.setTable('Suivi_Instance', [cto(1, -30), cto(2, 6, 'CTO FARE'), cto(3, 60)]);
      window.ProjectModal.open();
      assertEqual(refInput('Instance_ratachee').dataset.id, '2', 'quelques jours avant le prochain : le prochain');
      pickRef('Instance_ratachee', 'séance 1', 'CTO Innovation#1 - séance 1');
      assertEqual(refInput('Instance_ratachee').dataset.id, '1', 'modifiable');
    });

    it('en modification, rien n\'est pré-rempli : un projet sans instance en garde pas une choisie à sa place', async function () {
      await loadFixtureState();
      window.CoreState.setTable('Suivi_Instance', [cto(99, -2)]);
      const record = window.CoreState.getTable('Projets').find(p => p.Acronyme === 'NOTIFY');
      window.ProjectModal.open(record);
      assertEqual(refInput('Instance_ratachee').dataset.id, '');
    });
  });

  // Demande d'Antoine du 03/11/2026 : dans la modale projet, si elles existent, un moyen
  // de visualiser/télécharger la notification signée et la convention de reversement
  // (colonnes Attachments de Projets). « Enregistrer » ne les écrit jamais ; la petite croix de chaque fichier (15/12/2026) a sa suite : suite-modale-pieces-jointes-croix.js.
  describe('Modale Projet — pièces jointes Notification / Convention (03/11/2026)', function () {
    function flush() { return new Promise(resolve => setTimeout(resolve, 0)); }
    function attachmentsEl(colId) { return modalEl().querySelector(`[data-cp-attachments="${colId}"]`); }

    it('affiche "Aucun fichier." pour les deux champs quand la colonne est vide ou absente', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      assertEqual(attachmentsEl('Notifications_Signees').textContent, 'Aucun fichier.');
      assertEqual(attachmentsEl('Convention_de_reversement_le_cas_echeant').textContent, 'Aucun fichier.');
    });

    it('liste un lien par pièce jointe, avec le vrai nom de fichier connu via _grist_Attachments', async function () {
      const tables = await loadFixtureState();
      window.__mockSetTable('_grist_Attachments', { id: [501, 502], fileName: ['Notification_signee.pdf', 'Avenant.pdf'] });
      const record = tables.Projets.find(p => p.Acronyme === 'CONVENTIX');
      record.Notifications_Signees = ['L', 501];
      record.Convention_de_reversement_le_cas_echeant = ['L', 501, 502];
      window.ProjectModal.open(record);
      await flush();
      const notif = attachmentsEl('Notifications_Signees');
      assertEqual(notif.querySelectorAll('a').length, 1, 'une seule pièce jointe pour la notification');
      assertEqual(notif.querySelector('a').textContent, 'Notification_signee.pdf');
      const convention = attachmentsEl('Convention_de_reversement_le_cas_echeant');
      assertEqual(convention.querySelectorAll('a').length, 2, 'deux pièces jointes pour la convention');
      assertEqual(convention.querySelectorAll('a')[1].textContent, 'Avenant.pdf');
    });

    it('le lien pointe vers l\'URL de téléchargement Grist, avec la cellule (tableId/colId/rowId) pour une preuve d\'accès directe', async function () {
      const tables = await loadFixtureState();
      window.__mockSetTable('_grist_Attachments', { id: [501], fileName: ['Notification_signee.pdf'] });
      const record = tables.Projets.find(p => p.Acronyme === 'CONVENTIX');
      record.Notifications_Signees = ['L', 501];
      window.ProjectModal.open(record);
      await flush();
      const href = attachmentsEl('Notifications_Signees').querySelector('a').getAttribute('href');
      assertEqual(href, `http://127.0.0.1/api/docs/test/attachments/501/download?auth=jeton-de-test&tableId=Projets&colId=Notifications_Signees&rowId=${record.id}`);
    });

    // Audit E6 (17/12/2026) : un jeton qui porte le vrai rôle (écriture) n'est plus mis dans l'adresse d'un fichier que le navigateur garde (historique, journaux,
    // en-tête Referer) quand la lecture seule suffit. Mais un jeton readOnly:true est plafonné au rôle Lecteur côté Grist : une règle d'accès qui limite la pièce
    // jointe à Éditeur/Propriétaire (le document d'Antoine, 03/11/2026) le refuse, et le téléchargement retombe alors sur le jeton qui porte le vrai rôle.
    async function openWithTokens(headStatus) {
      const tables = await loadFixtureState();
      window.__mockSetTable('_grist_Attachments', { id: [501], fileName: ['Notification_signee.pdf'] });
      const record = tables.Projets.find(p => p.Acronyme === 'CONVENTIX');
      record.Notifications_Signees = ['L', 501];
      const calls = [], probes = [];
      const realGetAccessToken = window.grist.docApi.getAccessToken, realFetch = window.fetch;
      window.grist.docApi.getAccessToken = async function (options) {
        calls.push(options);
        return Object.assign({}, await realGetAccessToken(options), { token: options && options.readOnly ? 'jeton-lecture' : 'jeton-complet' });
      };
      window.fetch = async function (url, init) { probes.push({ url: String(url), init }); return new Response('', { status: String(url).includes('jeton-lecture') ? headStatus : 200 }); };
      window.CoreAttachments.resetCaches();
      try {
        window.ProjectModal.open(record);
        await flush(); await flush();
      } finally { window.grist.docApi.getAccessToken = realGetAccessToken; window.fetch = realFetch; }
      return { calls, probes, href: attachmentsEl('Notifications_Signees').querySelector('a').getAttribute('href'), record };
    }

    it('E6 — le fichier se lit avec un jeton en LECTURE SEULE quand Grist l\'accepte : le jeton complet n\'est même pas demandé', async function () {
      const { calls, probes, href, record } = await openWithTokens(200);
      assertTrue(calls.length >= 1 && calls.every(opts => opts.readOnly === true), 'jetons demandés : ' + JSON.stringify(calls));
      assertEqual(href, `http://127.0.0.1/api/docs/test/attachments/501/download?auth=jeton-lecture&tableId=Projets&colId=Notifications_Signees&rowId=${record.id}`);
      assertEqual(probes.length, 1, 'une seule sonde');
      assertEqual(probes[0].init.method, 'HEAD'); assertEqual(probes[0].init.credentials, 'omit', 'aucun cookie');
    });

    it('E6 — une règle d\'accès qui limite la pièce jointe à Éditeur/Propriétaire refuse la lecture seule : le jeton complet reprend, le téléchargement marche comme avant (03/11/2026)', async function () {
      for (const status of [401, 403, 404]) {
        const { calls, href, record } = await openWithTokens(status);
        assertDeepEqual(calls.map(opts => opts.readOnly).filter((v, i, all) => all.indexOf(v) === i).sort(), [false, true], 'lecture seule essayée, puis jeton complet (HTTP ' + status + ')');
        assertEqual(href, `http://127.0.0.1/api/docs/test/attachments/501/download?auth=jeton-complet&tableId=Projets&colId=Notifications_Signees&rowId=${record.id}`, 'HTTP ' + status);
      }
    });

    it('E6 — une sonde qui échoue (réseau coupé, trop lente) ne bloque jamais le fichier : repli sur le jeton complet', async function () {
      const tables = await loadFixtureState();
      window.__mockSetTable('_grist_Attachments', { id: [501], fileName: ['Notification_signee.pdf'] });
      const record = tables.Projets.find(p => p.Acronyme === 'CONVENTIX');
      record.Notifications_Signees = ['L', 501];
      const realGetAccessToken = window.grist.docApi.getAccessToken, realFetch = window.fetch;
      window.grist.docApi.getAccessToken = async function (options) { return Object.assign({}, await realGetAccessToken(options), { token: options && options.readOnly ? 'jeton-lecture' : 'jeton-complet' }); };
      window.fetch = async () => { throw new TypeError('Failed to fetch'); };
      window.CoreAttachments.resetCaches();
      try { window.ProjectModal.open(record); await flush(); await flush(); } finally { window.grist.docApi.getAccessToken = realGetAccessToken; window.fetch = realFetch; }
      assertIncludes(attachmentsEl('Notifications_Signees').querySelector('a').getAttribute('href'), 'auth=jeton-complet');
    });

    it('une pièce jointe sans métadonnée connue affiche un libellé de repli plutôt que rien', async function () {
      const tables = await loadFixtureState();
      // _grist_Attachments reste vide (fixture par défaut) : id 999 n'y figure pas.
      const record = tables.Projets.find(p => p.Acronyme === 'CONVENTIX');
      record.Convention_de_reversement_le_cas_echeant = ['L', 999];
      window.ProjectModal.open(record);
      await flush();
      assertEqual(attachmentsEl('Convention_de_reversement_le_cas_echeant').querySelector('a').textContent, 'Pièce jointe #999');
    });

    it('une réponse tardive du projet précédent n\'écrase pas l\'affichage après réouverture sur un autre projet', async function () {
      const tables = await loadFixtureState();
      window.__mockSetTable('_grist_Attachments', { id: [501], fileName: ['Notification_signee.pdf'] });
      const withFile = tables.Projets.find(p => p.Acronyme === 'CONVENTIX');
      withFile.Notifications_Signees = ['L', 501];
      window.ProjectModal.open(withFile); // déclenche un chargement asynchrone, pas encore résolu
      const withoutFile = tables.Projets.find(p => p.Acronyme === 'NOTIFY');
      window.ProjectModal.open(withoutFile); // réutilise la même modale avant la fin du chargement précédent
      await flush();
      assertEqual(attachmentsEl('Notifications_Signees').textContent, 'Aucun fichier.', 'NOTIFY n\'a pas de pièce jointe : la réponse tardive de CONVENTIX ne doit pas s\'appliquer après coup');
    });

    // Demande d'Antoine du 17/11/2026 : « je ne le veux pas dans un nouvel onglet mais dans une visionneuse ».
    // Le nom d'une pièce jointe PDF de la fiche projet s'affiche dans la visionneuse du widget (celle de la
    // page Administratif), le lien garde son adresse pour tous les autres usages.
    describe('Modale Projet — le nom d\'une pièce jointe PDF s\'affiche dans la visionneuse (17/11/2026)', function () {
      const BASE = 'http://127.0.0.1/api/docs/test';
      async function makePdf() {
        const pdf = await window.PDFLib.PDFDocument.create();
        pdf.addPage([300, 400]);
        return pdf.save();
      }
      const viewer = () => document.querySelector('[data-pdf-viewer]');
      function stubFetch(handler) {
        const original = window.fetch, log = [];
        window.fetch = async function (url, init) { log.push({ url: String(url), init }); return handler(String(url), init); };
        return { log, restore() { window.fetch = original; } };
      }
      function stubOpen() {
        const original = window.open, opened = [];
        window.open = function (url) { const win = { location: { href: url || '' }, close() {} }; opened.push(win); return win; };
        return { opened, restore() { window.open = original; } };
      }
      // Clic sur le lien ; renvoie false si la modale a bloqué le comportement par défaut (donc l'onglet). Un
      // écouteur placé plus haut (document) note le résultat puis annule lui-même la navigation, pour que le
      // test n'ouvre jamais de vraie fenêtre vers l'adresse Grist factice.
      function click(link, init = {}) {
        let prevented = false;
        const spy = event => { prevented = event.defaultPrevented; event.preventDefault(); };
        document.addEventListener('click', spy);
        try { link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...init })); } finally { document.removeEventListener('click', spy); }
        return !prevented;
      }
      async function openWith(files, col = 'Convention_de_reversement_le_cas_echeant') {
        const tables = await loadFixtureState();
        window.__mockSetTable('_grist_Attachments', { id: [501, 502], fileName: files });
        const record = tables.Projets.find(p => p.Acronyme === 'CONVENTIX');
        record[col] = ['L', 501, 502];
        window.ProjectModal.open(record);
        await flush();
        return { record, links: attachmentsEl(col).querySelectorAll('a') };
      }

      it('un clic sur un PDF ouvre la visionneuse, lit le fichier avec la preuve d\'accès sur la cellule, sans nouvel onglet', async function () {
        const { record, links } = await openWith(['Convention_ACME.pdf', 'Avenant.pdf']);
        const open = stubOpen();
        const rest = stubFetch(async () => new Response(await makePdf()));
        try {
          assertFalse(click(links[0]), 'le comportement par défaut du lien (onglet / téléchargement) est bloqué');
          assertTrue(!!viewer(), 'visionneuse ouverte tout de suite');
          assertEqual(viewer().querySelector('.pdfv-title').textContent, 'Convention_ACME.pdf');
          await waitFor(() => viewer().querySelectorAll('canvas').length === 1, 'page dessinée');
          assertEqual(open.opened.length, 0, 'pas de nouvel onglet');
          assertEqual(rest.log.length, 1);
          assertEqual(rest.log[0].url, `${BASE}/attachments/501/download?auth=jeton-de-test&tableId=Projets&colId=Convention_de_reversement_le_cas_echeant&rowId=${record.id}`);
          assertEqual(rest.log[0].init.credentials, 'omit', 'aucun cookie');
        } finally { window.PdfViewer.close(); open.restore(); rest.restore(); }
      });

      it('marche aussi pour la notification signée, et chaque fichier ouvre le sien', async function () {
        const { links } = await openWith(['Notification_signee.pdf', 'Avenant.pdf'], 'Notifications_Signees');
        const rest = stubFetch(async () => new Response(await makePdf()));
        try {
          click(links[1]);
          assertEqual(viewer().querySelector('.pdfv-title').textContent, 'Avenant.pdf');
          await waitFor(() => rest.log.length === 1, 'fichier demandé');
          assertTrue(rest.log[0].url.includes('/attachments/502/download') && rest.log[0].url.includes('colId=Notifications_Signees'), rest.log[0].url);
        } finally { window.PdfViewer.close(); rest.restore(); }
      });

      it('le lien garde son adresse de téléchargement : Ctrl/Cmd/Maj/clic milieu = comportement habituel du navigateur', async function () {
        const { links } = await openWith(['Convention_ACME.pdf', 'Avenant.pdf']);
        assertTrue(links[0].getAttribute('href').includes('/attachments/501/download'), 'href conservé');
        [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { button: 1 }].forEach(init => {
          assertTrue(click(links[0], init), `${JSON.stringify(init)} : le navigateur garde la main`);
          assertFalse(!!viewer(), `${JSON.stringify(init)} : pas de visionneuse`);
        });
      });

      it('un fichier qui n\'est visiblement pas un PDF garde le comportement habituel (téléchargement)', async function () {
        const { links } = await openWith(['Tableau_budget.xlsx', 'Avenant.PDF']);
        assertTrue(click(links[0]), 'tableur : le lien fait son travail');
        assertFalse(!!viewer());
        const rest = stubFetch(async () => new Response(await makePdf()));
        try {
          assertFalse(click(links[1]), 'extension .PDF en majuscules : visionneuse');
          assertTrue(!!viewer());
        } finally { window.PdfViewer.close(); rest.restore(); }
      });

      it('une pièce jointe sans nom connu s\'ouvre quand même dans la visionneuse (qui dira si ce n\'est pas un PDF)', async function () {
        const tables = await loadFixtureState();
        const record = tables.Projets.find(p => p.Acronyme === 'CONVENTIX');
        record.Convention_de_reversement_le_cas_echeant = ['L', 999];
        window.ProjectModal.open(record);
        await flush();
        const rest = stubFetch(async () => new Response('pas un pdf', { status: 200 }));
        try {
          assertFalse(click(attachmentsEl('Convention_de_reversement_le_cas_echeant').querySelector('a')));
          assertEqual(viewer().querySelector('.pdfv-title').textContent, 'Pièce jointe #999');
          await waitFor(() => viewer().querySelector('.pdfv-error'), 'message d\'erreur');
          assertTrue(viewer().querySelector('.pdfv-error').textContent.includes('Ce fichier n\'est pas un PDF.'));
          assertTrue(!!viewer().querySelector('[data-pdfv-download]'), 'le bouton Télécharger reste proposé');
        } finally { window.PdfViewer.close(); rest.restore(); }
      });

      it('réouvrir la fiche plusieurs fois n\'empile pas d\'écouteurs : un clic = un seul fichier lu', async function () {
        const tables = await loadFixtureState();
        window.__mockSetTable('_grist_Attachments', { id: [501], fileName: ['Convention_ACME.pdf'] });
        const record = tables.Projets.find(p => p.Acronyme === 'CONVENTIX');
        record.Convention_de_reversement_le_cas_echeant = ['L', 501];
        for (let i = 0; i < 3; i++) { window.ProjectModal.open(record); await flush(); }
        const rest = stubFetch(async () => new Response(await makePdf()));
        try {
          click(attachmentsEl('Convention_de_reversement_le_cas_echeant').querySelector('a'));
          await waitFor(() => viewer().querySelectorAll('canvas').length === 1, 'page dessinée');
          assertEqual(rest.log.length, 1);
        } finally { window.PdfViewer.close(); rest.restore(); }
      });

      it('depuis la fiche d\'un AUTRE projet : la cellule du clic est celle du projet affiché (pas celle de la fiche précédente)', async function () {
        const tables = await loadFixtureState();
        window.__mockSetTable('_grist_Attachments', { id: [501], fileName: ['Convention_ACME.pdf'] });
        const first = tables.Projets.find(p => p.Acronyme === 'CONVENTIX');
        const second = tables.Projets.find(p => p.Acronyme === 'SIGNEX');
        first.Convention_de_reversement_le_cas_echeant = ['L', 501];
        second.Convention_de_reversement_le_cas_echeant = ['L', 501];
        window.ProjectModal.open(first); await flush();
        window.ProjectModal.open(second); await flush();
        const rest = stubFetch(async () => new Response(await makePdf()));
        try {
          click(attachmentsEl('Convention_de_reversement_le_cas_echeant').querySelector('a'));
          await waitFor(() => rest.log.length === 1, 'fichier demandé');
          assertTrue(rest.log[0].url.endsWith(`rowId=${second.id}`), rest.log[0].url);
        } finally { window.PdfViewer.close(); rest.restore(); }
      });

      it('le bouton « Télécharger » de la visionneuse télécharge la pièce jointe (adresse Grist, sans « inline »)', async function () {
        const { record, links } = await openWith(['Convention_ACME.pdf', 'Avenant.pdf']);
        const open = stubOpen();
        const rest = stubFetch(async () => new Response(await makePdf()));
        try {
          click(links[0]);
          viewer().querySelector('[data-pdfv-download]').click();
          await waitFor(() => open.opened[0] && open.opened[0].location.href.includes('/attachments/'), 'téléchargement lancé');
          assertEqual(open.opened[0].location.href, `${BASE}/attachments/501/download?auth=jeton-de-test&tableId=Projets&colId=Convention_de_reversement_le_cas_echeant&rowId=${record.id}`);
        } finally { window.PdfViewer.close(); open.restore(); rest.restore(); }
      });

      it('sans visionneuse chargée, le lien garde son comportement habituel (jamais un clic mort)', async function () {
        const { links } = await openWith(['Convention_ACME.pdf', 'Avenant.pdf']);
        const viewerApi = window.PdfViewer;
        window.PdfViewer = undefined;
        try { assertTrue(click(links[0]), 'le lien fait son travail'); } finally { window.PdfViewer = viewerApi; }
      });
    });
  });

  // Demande d'Antoine du 22/10/2026 : « flèche du bas ne permet pas de naviguer dans
  // le dropdown » — CoreUtils.wireRefListKeyNav() (js/core/utils.js), branché sur
  // refField() ET multiRefField(). Ces tests vérifient le vrai déplacement (pas
  // seulement "une touche ne plante pas") en identifiant l'option surlignée par son
  // texte avant/après chaque touche.
  describe('Modale Projet — navigation clavier dans les dropdowns de recherche', function () {
    it('Programme (refField) : les flèches déplacent la surbrillance avec effet de boucle, Entrée valide l\'option surlignée', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      const input = refInput('Programme');
      setValue(input, 'Programme');
      fire(input, 'input');
      const list = input.parentElement.querySelector('.cp-ref-list');
      const buttons = () => Array.from(list.querySelectorAll('button'));
      assertEqual(buttons().length, 2, 'les fixtures proposent deux programmes (Programme A, Programme B)');

      fireKey(input, 'ArrowDown');
      assertTrue(buttons()[0].classList.contains('is-active'), 'la première flèche bas doit surligner la première option');
      fireKey(input, 'ArrowDown');
      assertFalse(buttons()[0].classList.contains('is-active'), 'la surbrillance doit quitter la première option');
      assertTrue(buttons()[1].classList.contains('is-active'), 'la deuxième flèche bas doit surligner la deuxième option');
      fireKey(input, 'ArrowDown');
      assertTrue(buttons()[0].classList.contains('is-active'), 'après la dernière option, la flèche bas doit boucler sur la première');
      fireKey(input, 'ArrowUp');
      assertTrue(buttons()[1].classList.contains('is-active'), 'depuis la première option, la flèche haut doit boucler sur la dernière');

      fireKey(input, 'Enter');
      assertEqual(input.value, 'Programme B', 'Entrée doit valider l\'option surlignée (la deuxième), pas la première');
      assertTrue(!!input.dataset.id, 'un id doit être retenu après une sélection au clavier');
      assertTrue(list.classList.contains('cp-hidden'), 'la liste doit se refermer après Entrée');
    });

    it('Programme (refField) : Échap referme la liste sans rien valider', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      const input = refInput('Programme');
      setValue(input, 'Programme A');
      fire(input, 'input');
      const list = input.parentElement.querySelector('.cp-ref-list');
      assertFalse(list.classList.contains('cp-hidden'), 'la liste doit être ouverte avant Échap');
      fireKey(input, 'Escape');
      assertTrue(list.classList.contains('cp-hidden'), 'Échap doit refermer la liste');
      assertEqual(input.dataset.id, '', 'Échap ne doit valider aucune option');
    });

    it('Partenaire(s) de convention (multiRefField) : les flèches déplacent la surbrillance, Entrée ajoute la bonne puce', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      const input = refInput('Partenaire_s_convention_reversement');
      fire(input, 'focus');
      const list = input.parentElement.querySelector('.cp-ref-list');
      const buttons = () => Array.from(list.querySelectorAll('button'));
      assertTrue(buttons().length >= 2, 'les fixtures Etablissements proposent plusieurs partenaires');
      const secondLabel = buttons()[1].textContent;

      fireKey(input, 'ArrowDown');
      fireKey(input, 'ArrowDown');
      assertTrue(buttons()[1].classList.contains('is-active'), 'la deuxième flèche bas doit surligner la deuxième option');

      fireKey(input, 'Enter');
      const chips = input.parentElement.querySelector('.cp-ref-chips');
      assertIncludes(chips.textContent, secondLabel, 'Entrée doit ajouter la puce de l\'option surlignée (la deuxième), pas la première');
      assertEqual(chips.children.length, 1, 'une seule puce ajoutée');
    });

    it('Partenaire(s) de convention (multiRefField) : Échap referme la liste sans ajouter de puce', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      const input = refInput('Partenaire_s_convention_reversement');
      fire(input, 'focus');
      const list = input.parentElement.querySelector('.cp-ref-list');
      assertFalse(list.classList.contains('cp-hidden'), 'la liste doit être ouverte avant Échap');
      fireKey(input, 'Escape');
      assertTrue(list.classList.contains('cp-hidden'), 'Échap doit refermer la liste');
      assertEqual(input.parentElement.querySelector('.cp-ref-chips').children.length, 0, 'Échap ne doit ajouter aucune puce');
    });
  });
})();
