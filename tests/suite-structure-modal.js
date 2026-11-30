/**
 * Non-regression suite : modale « Créer / modifier une structure » (js/components/structure-modal.js), 30/11/2026.
 * Fixtures Structures (tests/fixtures.js) : LAB1 (id 1, mère DIR1, tutelles UBX + CNRS), DIR1 (id 2), DIESE (id 3).
 * Etablissements : UBX (1), CNRS (2), INSERM (3).
 */
(function () {
  'use strict';

  function nextTick() { return new Promise(resolve => setTimeout(resolve, 0)); }

  async function loadFixtureState() {
    const tables = await window.CoreGrist.loadAllTables();
    Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
    return tables;
  }

  const modalEl = () => document.getElementById('cp-structure-modal');
  const q = selector => modalEl().querySelector(selector);
  const save = () => q('[data-cp-save]').onclick();
  const typeIn = (selector, value) => { const el = q(selector); setValue(el, value); fire(el, 'input'); };
  const pickSelect = (selector, value) => { const el = q(selector); el.value = String(value); fire(el, 'change'); };
  // Choisit une structure mère dans la liste de recherche, comme au clic.
  function pickMere(label) {
    const input = q('#cps-mere-search');
    fire(input, 'focus');
    const button = Array.from(input.parentElement.querySelectorAll('.cp-ref-list button')).find(b => b.textContent === label);
    if (!button) throw new Error(`Structure « ${label} » absente de la liste`);
    button.onclick();
  }
  const listLabels = () => {
    const input = q('#cps-mere-search');
    fire(input, 'focus');
    return Array.from(input.parentElement.querySelectorAll('.cp-ref-list button')).map(b => b.textContent);
  };

  describe('Modale Structure — ouverture', function () {
    it('création : acronyme et nom vides, un seul libellé court devient l\'acronyme', async function () {
      await loadFixtureState();
      window.openCreateStructureModal('LMTC');
      assertEqual(q('#cps-acronyme').value, 'LMTC');
      assertEqual(q('#cps-nom').value, '');
      assertEqual(q('[data-cp-save]').textContent, 'Créer la structure');
    });

    it('création : un libellé de plusieurs mots devient le nom complet', async function () {
      await loadFixtureState();
      window.openCreateStructureModal('Laboratoire matériaux et transitions climatiques');
      assertEqual(q('#cps-acronyme').value, '');
      assertEqual(q('#cps-nom').value, 'Laboratoire matériaux et transitions climatiques');
    });

    it('modification : pré-remplit acronyme, nom, mère et tutelles ; « Autres tutelles » s\'ouvre quand il y en a', async function () {
      await loadFixtureState();
      window.openEditStructureModal(1);
      assertEqual(q('#cps-acronyme').value, 'LAB1');
      assertEqual(q('#cps-nom').value, 'Laboratoire Un');
      assertEqual(q('#cps-mere').value, '2');
      assertEqual(q('#cps-mere-search').value, 'DIR1');
      assertEqual(q('#cps-tutelle').value, '1');
      assertEqual(q('#cps-co1').value, '2');
      assertTrue(q('details').open, 'LAB1 a une co-tutelle : le volet est ouvert');
      assertIncludes(q('.cp-cofin-sum').textContent, 'CNRS');
      window.openEditStructureModal(2);
      assertTrue(!q('details').open, 'DIR1 n\'a pas d\'autre tutelle : le volet reste replié');
    });

    it('les choix de Type viennent de Grist, et une valeur actuelle hors liste est conservée', async function () {
      await loadFixtureState();
      const original = window.CoreGrist.columnChoices;
      window.CoreGrist.columnChoices = (table, col) => table === 'Structures' && col === 'Type' ? ['Laboratoire', 'Service'] : [];
      try {
        window.openCreateStructureModal();
        assertDeepEqual(Array.from(q('#cps-type').options).map(o => o.value), ['', 'Laboratoire', 'Service']);
        window.openStructureModal({ existing: { id: 99, Acronyme: 'X', Nom_Complet: 'X', Type: 'Équipe' } });
        assertDeepEqual(Array.from(q('#cps-type').options).map(o => o.value), ['', 'Laboratoire', 'Service', 'Équipe'], 'la valeur actuelle reste choisissable');
        assertEqual(q('#cps-type').value, 'Équipe');
      } finally { window.CoreGrist.columnChoices = original; }
    });
  });

  describe('Modale Structure — validation', function () {
    it('refuse la création sans acronyme ni nom, sans rien écrire dans Grist', async function () {
      await loadFixtureState();
      window.openCreateStructureModal();
      await save();
      assertIncludes(q('.cp-error').textContent, 'obligatoires');
      assertEqual(window.__TEST_CALLS__.length, 0);
    });

    it('refuse la création sans tutelle gestionnaire (sans elle, aucun employeur pour les postes)', async function () {
      await loadFixtureState();
      window.openCreateStructureModal();
      typeIn('#cps-acronyme', 'NOUV');
      typeIn('#cps-nom', 'Nouvelle structure');
      await save();
      assertIncludes(q('.cp-error').textContent, 'tutelle gestionnaire');
      assertEqual(window.__TEST_CALLS__.length, 0);
    });

    it('signale en direct un acronyme déjà pris (sans accents ni casse) et refuse l\'enregistrement', async function () {
      await loadFixtureState();
      window.openCreateStructureModal();
      typeIn('#cps-acronyme', 'lab1');
      assertIncludes(q('.cp-warning-banner').textContent, 'LAB1');
      typeIn('#cps-nom', 'Autre labo');
      pickSelect('#cps-tutelle', 1);
      await save();
      assertEqual(window.__TEST_CALLS__.length, 0, 'aucun doublon écrit');
      assertIncludes(q('.cp-error').textContent, 'existe déjà');
      typeIn('#cps-acronyme', 'LAB9');
      assertEqual(q('.cp-warning-banner').textContent, '');
    });

    it('en modification, l\'acronyme de la structure elle-même n\'est pas un doublon', async function () {
      await loadFixtureState();
      window.openEditStructureModal(1);
      assertEqual(q('.cp-warning-banner').textContent, '');
    });

    it('en modification, la tutelle gestionnaire n\'est pas exigée (structure ancienne sans tutelle)', async function () {
      await loadFixtureState();
      window.openEditStructureModal(1);
      pickSelect('#cps-tutelle', '');
      typeIn('#cps-nom', 'Laboratoire Un renommé');
      await save();
      const call = window.__TEST_CALLS__[0];
      assertEqual(call.type, 'UpdateRecord');
      assertEqual(call.fields.Etablissement_Tutuelle_gestionaire, 0, 'référence vide = 0');
    });
  });

  describe('Modale Structure — structure mère', function () {
    it('à la création, propose toutes les structures', async function () {
      await loadFixtureState();
      window.openCreateStructureModal();
      assertDeepEqual(listLabels(), ['DIESE', 'DIR1', 'LAB1']);
    });

    it('en modification, ne propose ni la structure ni ses descendantes (pas de cycle)', async function () {
      await loadFixtureState();
      // DIR1 (2) est la mère de LAB1 (1) : DIR1 ne peut avoir ni elle-même ni LAB1 pour mère.
      window.openEditStructureModal(2);
      assertDeepEqual(listLabels(), ['DIESE']);
      assertDeepEqual(Array.from(window.StructureModal.descendantIds(2)).sort(), [1, 2]);
    });
  });

  describe('Modale Structure — création', function () {
    it('envoie AddRecord avec seulement les champs renseignés et jamais de colonne formule', async function () {
      await loadFixtureState();
      window.openCreateStructureModal();
      typeIn('#cps-acronyme', 'LMTC');
      typeIn('#cps-nom', 'Laboratoire matériaux et transitions climatiques');
      pickMere('DIR1');
      pickSelect('#cps-tutelle', 1);
      pickSelect('#cps-co1', 2);
      await save();

      assertEqual(window.__TEST_CALLS__.length, 1);
      const call = window.__TEST_CALLS__[0];
      assertEqual(call.type, 'AddRecord');
      assertEqual(call.table, 'Structures');
      assertEqual(call.fields.Acronyme, 'LMTC');
      assertEqual(call.fields.Nom_Complet, 'Laboratoire matériaux et transitions climatiques');
      assertEqual(call.fields.Directon_Structure_mere, 2);
      assertEqual(call.fields.Etablissement_Tutuelle_gestionaire, 1);
      assertEqual(call.fields.Co_tutuelle_1_Principale, 2);
      assertTrue(!('Type' in call.fields), 'un Type non choisi n\'est pas écrit');
      assertTrue(!('Tutuelle_Secondaire_1' in call.fields), 'une tutelle non choisie n\'est pas écrite');
      ['Toutes_les_tutelles', 'Nom_Complet_clean', 'Duplica_dans_Acronyme'].forEach(col =>
        assertTrue(!(col in call.fields), `${col} est une formule : jamais écrite`));
      assertTrue(!modalEl(), 'la modale se ferme après l\'enregistrement');
    });

    it('ajoute la structure à CoreState.Structures (avec ses tutelles), prévient la page et appelle onSaved', async function () {
      await loadFixtureState();
      const events = [];
      const listener = event => events.push(event.detail);
      window.addEventListener('directory-changed', listener);
      let saved = null;
      try {
        window.openCreateStructureModal('NOUV', null, { onSaved: row => { saved = row; } });
        typeIn('#cps-nom', 'Nouvelle structure');
        pickSelect('#cps-tutelle', 1);
        pickSelect('#cps-sec1', 3);
        await save();
      } finally { window.removeEventListener('directory-changed', listener); }

      const call = window.__TEST_CALLS__[0];
      const created = window.CoreState.getTable('Structures').find(row => Number(row.id) === call.id);
      assertTrue(!!created, 'la structure doit apparaître dans CoreState.Structures sans tout recharger');
      assertEqual(created.Acronyme, 'NOUV');
      assertDeepEqual(created.Toutes_les_tutelles, ['L', 1, 3], 'les employeurs de la structure sont proposés tout de suite aux postes');
      assertEqual(events.length, 1);
      assertDeepEqual(events[0], { table: 'Structures', id: call.id, created: true });
      assertEqual(saved && saved.id, call.id);
    });

    it('renseigne le champ d\'origine (ex. une anomalie ou une recherche) avec la structure créée', async function () {
      await loadFixtureState();
      const origin = document.createElement('input');
      document.body.appendChild(origin);
      try {
        window.openCreateStructureModal('NOUV', origin);
        typeIn('#cps-nom', 'Nouvelle structure');
        pickSelect('#cps-tutelle', 1);
        await save();
        assertEqual(origin.value, 'NOUV');
        assertEqual(origin.dataset.id, String(window.__TEST_CALLS__[0].id));
      } finally { origin.remove(); }
    });

    it('StructureModal.ask rend la structure créée, ou null quand la modale est fermée sans enregistrer', async function () {
      await loadFixtureState();
      const created = window.StructureModal.ask({ initialName: 'NOUV', nom: 'Nouvelle structure', tutelle: 1 });
      await nextTick();
      await save();
      const row = await created;
      assertEqual(row.Acronyme, 'NOUV');
      assertEqual(row.Etablissement_Tutuelle_gestionaire, 1, 'la tutelle passée en option est présélectionnée');

      const cancelled = window.StructureModal.ask({ initialName: 'AUTRE' });
      await nextTick();
      q('[data-cp-cancel]').onclick();
      assertEqual(await cancelled, null);
    });
  });

  describe('Modale Structure — modification', function () {
    it('n\'écrit que ce qui change', async function () {
      await loadFixtureState();
      window.openEditStructureModal(1);
      typeIn('#cps-nom', 'Laboratoire Un (renommé)');
      await save();
      assertEqual(window.__TEST_CALLS__.length, 1);
      const call = window.__TEST_CALLS__[0];
      assertEqual(call.type, 'UpdateRecord');
      assertEqual(call.table, 'Structures');
      assertEqual(call.id, 1);
      assertDeepEqual(call.fields, { Nom_Complet: 'Laboratoire Un (renommé)' });
    });

    it('une modification sans changement n\'écrit rien dans Grist', async function () {
      await loadFixtureState();
      let saved = null;
      window.openEditStructureModal(1, row => { saved = row; });
      await save();
      assertEqual(window.__TEST_CALLS__.length, 0);
      assertEqual(saved && saved.id, 1);
      assertTrue(!modalEl());
    });

    it('retirer la structure mère ou une tutelle écrit 0 (référence vide)', async function () {
      await loadFixtureState();
      window.openEditStructureModal(1);
      q('#cps-mere-search').parentElement.querySelector('.cp-ref-clear').onmousedown(fakeEvent());
      pickSelect('#cps-co1', '');
      await save();
      const call = window.__TEST_CALLS__[0];
      assertEqual(call.fields.Directon_Structure_mere, 0);
      assertEqual(call.fields.Co_tutuelle_1_Principale, 0);
    });
  });

  describe('Modale Structure — depuis la modale Poste', function () {
    it('une structure introuvable propose « + Créer la structure » ; une fois créée elle est choisie et ses tutelles sont proposées', async function () {
      await loadFixtureState();
      window.openCreatePosteModal();
      const posteModal = document.getElementById('cp-poste-modal');
      const input = posteModal.querySelector('#cpp-structure-search');
      setValue(input, 'ZZNOUV');
      fire(input, 'input');
      const create = input.parentElement.querySelector('[data-create-structure]');
      assertTrue(!!create, 'proposition de création quand rien ne correspond');
      assertEqual(create.dataset.createStructure, 'ZZNOUV');
      create.onclick();
      assertEqual(q('#cps-acronyme').value, 'ZZNOUV', 'le texte cherché devient l\'acronyme');
      typeIn('#cps-nom', 'Structure nouvelle');
      pickSelect('#cps-tutelle', 1);
      pickSelect('#cps-co1', 3);
      await save();
      const createdId = window.__TEST_CALLS__[0].id;
      assertEqual(posteModal.querySelector('#cpp-structure').value, String(createdId), 'la structure créée est choisie dans la fiche Poste');
      assertEqual(input.value, 'ZZNOUV');
      const employeurs = Array.from(posteModal.querySelector('#cpp-employeur').options).filter(o => o.value).map(o => o.textContent).sort();
      assertDeepEqual(employeurs, ['INSERM', 'UBX'], 'les employeurs de la nouvelle structure sont proposés tout de suite');
      posteModal.remove();
    });

    it('une recherche qui trouve une structure ne propose pas la création', async function () {
      await loadFixtureState();
      window.openCreatePosteModal();
      const input = document.getElementById('cp-poste-modal').querySelector('#cpp-structure-search');
      setValue(input, 'LAB');
      fire(input, 'input');
      assertTrue(!input.parentElement.querySelector('[data-create-structure]'));
      document.getElementById('cp-poste-modal').remove();
    });
  });

  describe('Modale Structure — page Annuaire', function () {
    it('un changement de structure fait relire la table Structures par la page Annuaire', async function () {
      await loadFixtureState();
      assertTrue(typeof window.AnnuaireTesting.onDirectoryChanged === 'function');
      window.CoreState.setTable('Structures', []);
      await window.AnnuaireTesting.onDirectoryChanged({ detail: { table: 'Structures', id: 1, created: false } });
      assertEqual(window.CoreState.getTable('Structures').length, 3, 'Structures relue dans Grist');
    });
  });
}());
