/**
 * Non-regression suite: création d'une ligne OPE à la volée (js/components/ope-modal.js),
 * depuis le champ "Ligne OPE" de l'onglet Budget et OPE de la modale Projet (carte de chaque OPE) — même patron
 * que le "+ Créer" du champ Porteur (person-modal.js), mais table Lignes_OPE.
 */
(function () {
  'use strict';

  async function loadFixtureState() {
    const tables = await window.CoreGrist.loadAllTables();
    Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
    return tables;
  }

  function projectModalEl() { return document.getElementById('cp-project-modal'); }
  function ligneOpeInput() { return projectModalEl().querySelector('[data-ref="Ligne_OPE"]'); }
  function opeModalEl() { return document.getElementById('cp-ope-modal'); }

  describe('Modale Projet — champ Ligne OPE : création à la volée d\'une ligne OPE', function () {
    it('propose "+ Créer la ligne OPE" quand aucune ligne existante ne correspond', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      const input = ligneOpeInput();
      setValue(input, 'OPE-2026-999');
      fire(input, 'input');
      const list = input.parentElement.querySelector('.cp-ref-list');
      const createBtn = list.querySelector('[data-create-ope]');
      assertTrue(!!createBtn, 'un bouton "+ Créer la ligne OPE" doit apparaître quand aucune ligne OPE ne correspond');
      assertEqual(createBtn.dataset.createOpe, 'OPE-2026-999');
    });

    it('n\'empêche pas de choisir une ligne OPE existante (pas de bouton de création si ça matche)', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      const input = ligneOpeInput();
      setValue(input, 'OPE-2026-001');
      fire(input, 'input');
      const list = input.parentElement.querySelector('.cp-ref-list');
      assertTrue(!list.querySelector('[data-create-ope]'), 'pas de bouton de création quand une ligne OPE correspond déjà');
      assertTrue(!!list.querySelector('button[data-id]'), 'la ligne existante doit rester proposée');
    });

    it('crée la ligne OPE (N_OPE + installé chez) et renseigne le champ Ligne OPE d\'origine', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      const input = ligneOpeInput();
      setValue(input, 'OPE-2027-010');
      fire(input, 'input');
      const list = input.parentElement.querySelector('.cp-ref-list');
      list.querySelector('[data-create-ope]').click();

      assertTrue(!!opeModalEl(), 'la modale de création de ligne OPE doit s\'ouvrir');
      assertEqual(opeModalEl().querySelector('#cpo-nope').value, 'OPE-2027-010', 'le texte tapé doit préremplir le numéro de ligne');
      const structureSelect = opeModalEl().querySelector('#cpo-structure');
      assertTrue(structureSelect.querySelector('option[value="1"]') !== null, 'les Structures existantes (par Acronyme) doivent être proposées');
      structureSelect.value = '1';

      await opeModalEl().querySelector('[data-cp-save]').onclick();

      assertEqual(window.__TEST_CALLS__.length, 1, 'un seul appel Grist attendu');
      const call = window.__TEST_CALLS__[0];
      assertEqual(call.type, 'AddRecord');
      assertEqual(call.table, 'Lignes_OPE');
      assertEqual(call.fields.N_OPE, 'OPE-2027-010');
      assertEqual(call.fields.installe_chez, 1, 'la Structure sélectionnée (par Acronyme) doit être poussée comme référence');

      assertEqual(opeModalEl(), null, 'la modale de création doit se fermer après succès');
      assertEqual(input.value, 'OPE-2027-010', 'le champ Ligne OPE d\'origine doit afficher le numéro créé');
      assertEqual(input.dataset.id, String(call.id), 'le champ Ligne OPE d\'origine doit porter l\'id Grist réellement créé');
      assertTrue(input.closest('.cp-ref').classList.contains('cp-ref-has-value'), 'le champ doit immédiatement passer en "bulle" remplie après création');
      // Bug signalé par Antoine le 22/10/2026 : "Installée chez (rapporté)" ne se
      // mettait pas à jour tout seul après la création d'une ligne OPE depuis la modale.
      assertEqual(projectModalEl().querySelector('#cp-Ligne_OPE_installe_chez').value, 'LAB1',
        '"Installée chez (rapporté)" doit refléter tout de suite la Structure de la ligne OPE qui vient d\'être créée, sans attendre un réenregistrement');

      const lignesOpe = window.CoreState.getTable('Lignes_OPE');
      assertTrue(lignesOpe.some(row => Number(row.id) === Number(call.id) && row.N_OPE === 'OPE-2027-010'), 'la nouvelle ligne OPE doit être ajoutée au cache CoreState pour rester sélectionnable sans recharger');
    });

    it('refuse la création sans numéro de ligne OPE', async function () {
      await loadFixtureState();
      window.openCreateOpeModal('   ');
      await opeModalEl().querySelector('[data-cp-save]').onclick();
      assertIncludes(opeModalEl().querySelector('.cp-error').textContent, 'obligatoire');
      assertEqual(window.__TEST_CALLS__.length, 0, 'aucun appel Grist ne doit partir sans numéro de ligne OPE');
    });
  });

  describe('Modale ligne OPE — ligne sans numéro, seulement la structure où elle sera ouverte (12/11/2026)', function () {
    it('le numéro n\'est plus marqué obligatoire et la structure est expliquée', async function () {
      await loadFixtureState();
      const modal = window.openCreateOpeModal('');
      assertEqual(modal.querySelector('label[for="cpo-nope"]').textContent, 'N° de ligne OPE');
      assertFalse(modal.querySelector('#cpo-nope').required, 'le champ numéro n\'est pas requis');
      assertEqual(modal.querySelector('#cpo-nope').placeholder, 'Pas encore attribué');
      assertIncludes(modal.textContent, 'ou sera ouverte');
    });

    it('crée une ligne sans numéro quand la structure est indiquée, et le champ Ligne OPE l\'affiche', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      const input = ligneOpeInput();
      const list = input.parentElement.querySelector('.cp-ref-list');
      fire(input, 'focus');
      const tbd = list.querySelector('[data-create-ope-tbd]');
      assertTrue(!!tbd, 'l\'entrée « Ligne OPE sans numéro » doit être proposée dans la liste');
      tbd.click();
      assertTrue(!!opeModalEl(), 'c\'est la même modale OPE qui s\'ouvre (pas de doublon)');
      assertEqual(opeModalEl().querySelector('#cpo-nope').value, '', 'numéro laissé vide');
      opeModalEl().querySelector('#cpo-structure').value = '3';
      await opeModalEl().querySelector('[data-cp-save]').onclick();

      assertEqual(window.__TEST_CALLS__.length, 1);
      const call = window.__TEST_CALLS__[0];
      assertEqual(call.type, 'AddRecord');
      assertEqual(call.table, 'Lignes_OPE');
      assertDeepEqual(call.fields, { N_OPE: '', installe_chez: 3 });
      assertEqual(opeModalEl(), null, 'la modale se ferme');
      assertEqual(input.value, 'N° à venir · DIESE', 'sans numéro, le champ montre « N° à venir » et la structure');
      assertEqual(input.dataset.id, String(call.id));
      assertEqual(projectModalEl().querySelector('#cp-Ligne_OPE_installe_chez').value, 'DIESE');
    });

    it('l\'entrée « sans numéro » reste proposée même quand une ligne correspond à la recherche', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      const input = ligneOpeInput();
      setValue(input, 'OPE-2026-001');
      fire(input, 'input');
      const list = input.parentElement.querySelector('.cp-ref-list');
      assertTrue(!!list.querySelector('button[data-id]'), 'la ligne existante reste proposée');
      assertTrue(!!list.querySelector('[data-create-ope-tbd]'));
      assertTrue(!list.querySelector('[data-create-ope]'), 'pas de création « avec numéro » quand ça matche');
    });

    it('un clic sur la ligne OPE déjà choisie ouvre la même modale, en modification', async function () {
      await loadFixtureState();
      const tables = window.CoreState;
      const record = tables.getTable('Projets').find(p => p.Acronyme === 'INNOVX');
      window.ProjectModal.open(record);
      const input = ligneOpeInput();
      assertEqual(input.value, 'OPE-2026-001');
      fire(input, 'click');
      assertTrue(!!opeModalEl(), 'la modale OPE doit s\'ouvrir au clic');
      assertEqual(opeModalEl().querySelector('h2').textContent, 'Modifier la ligne OPE');
      setValue(opeModalEl().querySelector('#cpo-nope'), '');
      opeModalEl().querySelector('#cpo-structure').value = '3';
      await opeModalEl().querySelector('[data-cp-save]').onclick();
      const call = window.__TEST_CALLS__[0];
      assertEqual(call.type, 'UpdateRecord');
      assertDeepEqual(call.fields, { N_OPE: '', installe_chez: 3 });
      assertEqual(input.value, 'N° à venir · DIESE', 'le champ reflète la modification');
      assertEqual(projectModalEl().querySelector('#cp-Ligne_OPE_installe_chez').value, 'DIESE');
    });

    it('rouvrir un projet dont la ligne n\'a pas de numéro l\'affiche « N° à venir · structure »', async function () {
      await loadFixtureState();
      const lignes = window.CoreState.getTable('Lignes_OPE').map(l => l.id === 1 ? { ...l, N_OPE: '' } : l);
      window.CoreState.setTable('Lignes_OPE', lignes);
      const record = window.CoreState.getTable('Projets').find(p => p.Acronyme === 'INNOVX');
      window.ProjectModal.open(record);
      assertEqual(ligneOpeInput().value, 'N° à venir · LAB1');
    });

    it('CoreUtils.opeLabel : numéro seul, ou « N° à venir » avec la structure, ou rien', async function () {
      await loadFixtureState();
      assertEqual(window.CoreUtils.opeLabel({ N_OPE: ' OPE-1 ', installe_chez: 1 }), 'OPE-1');
      assertEqual(window.CoreUtils.opeLabel({ N_OPE: '', installe_chez: 3 }), 'N° à venir · DIESE');
      assertEqual(window.CoreUtils.opeLabel({ N_OPE: null, installe_chez: 0 }), 'N° à venir');
      assertEqual(window.CoreUtils.opeLabel(null), '');
    });

    it('modification : on peut garder la ligne sans numéro si la structure est renseignée', async function () {
      await loadFixtureState();
      const modal = window.openEditOpeModal(1);
      setValue(modal.querySelector('#cpo-nope'), '');
      await modal.querySelector('[data-cp-save]').onclick();
      assertEqual(window.__TEST_CALLS__.length, 1, 'structure LAB1 conservée : l\'enregistrement part');
      assertDeepEqual(window.__TEST_CALLS__[0].fields, { N_OPE: '' }, 'seul le numéro a changé : la structure (LAB1, gardée) n\'est pas réécrite (22/12/2026)');
      assertEqual(opeModalEl(), null);
    });
  });

  describe('Modale ligne OPE — modification d\'une ligne existante (12/11/2026, page Installation des fonds)', function () {
    it('s\'ouvre pré-remplie (numéro, installée chez) avec « Enregistrer », sans rien écrire', async function () {
      await loadFixtureState();
      const modal = window.openEditOpeModal(2);
      assertTrue(!!opeModalEl() && opeModalEl() === modal, 'la modale doit s\'ouvrir');
      assertEqual(modal.querySelector('h2').textContent, 'Modifier la ligne OPE');
      assertEqual(modal.querySelector('[data-cp-save]').textContent, 'Enregistrer');
      assertEqual(modal.querySelector('#cpo-nope').value, 'OPE-2026-002');
      assertEqual(modal.querySelector('#cpo-structure').value, '2', 'installée chez DIR1 (id 2)');
      assertEqual(window.__TEST_CALLS__.length, 0);
    });

    it('affiche en lecture seule les colonnes de l\'import UB Invest présentes dans la ligne, et n\'écrit que le numéro et la structure (01/12/2026)', async function () {
      await loadFixtureState();
      window.__mockSetTable('Grands_Programmes', { id: [1, 2], Nom: ['InnovationS', 'IdEx'] });
      window.CoreState.setTable('Lignes_OPE', window.CoreState.getTable('Lignes_OPE').map(l => (l.id === 2
        ? { ...l, N_OPE_LibelleOperation: 'Lab des usages', Bailleur: ['L', 1, 2], Reverse_a: 3, Date_fin_OPE: Date.UTC(2027, 5, 30) / 1000, Montant_attribue: 250000.4, totalCPConsomme: 777, Attribue_2026: 0, Disponible_CP: null }
        : l)));
      const modal = window.openEditOpeModal(2);
      const cell = col => modal.querySelector(`[data-ub-col="${col}"]`);
      const flat = el => el.textContent.replace(/[\u00a0\u202f]/g, ' ');
      assertTrue(!!modal.querySelector('.cp-ub'), 'le bloc « Données de l\'import UB Invest » est là');
      assertIncludes(modal.querySelector('.cp-ro-title').textContent, 'UB Invest');
      assertEqual(flat(cell('N_OPE_LibelleOperation')), 'Lab des usages');
      assertEqual(flat(cell('Montant_attribue')), '250 000 €');
      assertEqual(flat(cell('totalCPConsomme')), '777 €');
      assertEqual(flat(cell('Attribue_2026')), '0 €', 'un zéro importé est montré');
      assertEqual(flat(cell('Disponible_CP')), '—', 'une colonne vide est montrée vide');
      assertEqual(flat(cell('Date_fin_OPE')), '30/06/2027');
      assertEqual(flat(cell('Reverse_a')), 'DIESE', 'Reversé à : le nom de la structure, pas son identifiant');
      assertEqual(cell('Disponible_AE'), null, 'une colonne que l\'import n\'a pas encore créée n\'est pas montrée (cellule « — »)');
      const tables = modal.querySelectorAll('.cp-ub-table');
      assertEqual(tables.length, 2, 'deux tableaux : montants AE / CP, attribué par année');
      assertEqual(Array.from(tables[0].querySelectorAll('thead th')).map(th => th.textContent).join('|'), '|Attribué|Consommé|Disponible');
      assertEqual(Array.from(tables[0].querySelectorAll('tbody th')).map(th => th.textContent).join('|'), 'AE|CP');
      assertEqual(tables[0].querySelectorAll('td.is-na').length, 3, 'attribué CP (n\'existe pas), consommé AE et disponible AE (colonnes absentes) : « — »');
      assertEqual(Array.from(tables[1].querySelectorAll('thead th')).slice(1).map(th => th.textContent).join(','), '2026', 'seules les années présentes dans la table sont des colonnes');
      assertTrue(modal.classList.contains('cp-ope-wide'), 'modale plus large quand le bloc est là');
      assertEqual(modal.querySelector('.cp-ub-meta dt').textContent, 'Libellé de l\'opération');
      await waitFor(() => flat(cell('Bailleur')) === 'InnovationS, IdEx', 'noms des bailleurs (liste de références vers Grands_Programmes)');
      assertEqual(modal.querySelectorAll('.cp-ub input, .cp-ub select, .cp-ub textarea').length, 0, 'lecture seule : aucun champ à saisir');
      setValue(modal.querySelector('#cpo-nope'), 'OPE-2026-002B');
      await modal.querySelector('[data-cp-save]').onclick();
      assertEqual(window.__TEST_CALLS__.length, 1);
      assertDeepEqual(window.__TEST_CALLS__[0].fields, { N_OPE: 'OPE-2026-002B' }, 'le numéro changé, jamais les colonnes d\'UB Invest ni la structure qui n\'a pas bougé');
    });

    it('OPE co-financée (Antoine, 04/12/2026 : « 109 620 € de 2022… c\'est peut-être un autre financeur ? ») : « Attribué par financeur » relu dans l\'export ; rien avec un seul financeur', async function () {
      await loadFixtureState();
      const columnar = rows => { const cols = Array.from(new Set(rows.flatMap(r => Object.keys(r)))); const out = {}; cols.forEach(c => { out[c] = rows.map(r => (r[c] === undefined ? null : r[c])); }); return out; };
      const row = (id, financeur, att, extra) => Object.assign({ id, Lot: '', N_OPE: 'OPE-2026-002', Projet: 'Tiers lieux', Financeur: financeur, Ligne_budgetaire: `L${id}`, Montant_attribue: att }, extra);
      window.CoreState.setTable('Lignes_OPE', window.CoreState.getTable('Lignes_OPE').map(l => (l.id === 2 ? { ...l, Montant_attribue: 332000, Attribue_2022: 174000, Attribue_2024: 18000, Attribue_2025: 66000, Attribue_2026: 74000 } : l)));
      window.__mockSetTable('Import_Financements', columnar([
        row(1, 'InnovationS', 158000, { Attribue_2024: 18000, Attribue_2025: 66000, Attribue_2026: 74000 }),
        row(2, 'IdEx', 174000, { Attribue_2022: 174000 }),
        row(3, 'IdEx', 999, { Attribue_2022: 999, N_OPE: 'OPE-AUTRE' })
      ]));
      const flat = el => el.textContent.replace(/[\u00a0\u202f]/g, ' ');
      const modal = window.openEditOpeModal(2);
      await waitFor(() => modal.querySelector('[data-ub-financeurs]'), 'tableau par financeur');
      const box = modal.querySelector('[data-ub-financeurs]');
      assertEqual(Array.from(box.querySelectorAll('thead th')).map(th => th.textContent).join('|'), '|Attribué|2022|2024|2025|2026', 'une colonne par année qui porte un montant');
      const lines = Array.from(box.querySelectorAll('tbody tr')).map(tr => Array.from(tr.children).map(flat).join('|'));
      assertDeepEqual(lines, ['InnovationS|158 000 €|—|18 000 €|66 000 €|74 000 €', 'IdEx|174 000 €|174 000 €|—|—|—'], 'InnovationS d\'abord, le 2022 est celui d\'IdEx ; l\'autre OPE n\'est pas mélangée');
      assertIncludes(box.textContent, 'ne se répartissent pas par financeur');
      // un seul financeur : rien à ajouter
      window.__mockSetTable('Import_Financements', columnar([row(1, 'InnovationS', 332000, { Attribue_2022: 174000 })]));
      window.CoreGrist.invalidateTable('Import_Financements');
      const single = window.openEditOpeModal(2);
      await new Promise(resolve => setTimeout(resolve, 60));
      assertEqual(single.querySelector('[data-ub-financeurs]'), null, 'un seul financeur : pas de tableau');
    });

    it('2027 à 2030 (audit C2, contre-essai du 17/12/2026) : la fiche de l\'OPE montre l\'« Attribué AAAA » d\'UB Invest de 2027 et de 2030 comme celui de 2026, dans le tableau par année et dans « Attribué par financeur »', async function () {
      await loadFixtureState();
      const columnar = rows => { const cols = Array.from(new Set(rows.flatMap(r => Object.keys(r)))); const out = {}; cols.forEach(c => { out[c] = rows.map(r => (r[c] === undefined ? null : r[c])); }); return out; };
      const row = (id, financeur, att, extra) => Object.assign({ id, Lot: '', N_OPE: 'OPE-2026-002', Projet: 'Tiers lieux', Financeur: financeur, Ligne_budgetaire: `L${id}`, Montant_attribue: att }, extra);
      window.CoreState.setTable('Lignes_OPE', window.CoreState.getTable('Lignes_OPE').map(l => (l.id === 2 ? { ...l, Montant_attribue: 40000, Attribue_2026: 10000, Attribue_2027: 25111, Attribue_2030: 4889 } : l)));
      window.__mockSetTable('Import_Financements', columnar([
        row(1, 'InnovationS', 30000, { Attribue_2026: 10000, Attribue_2027: 20000 }),
        row(2, 'IdEx', 10000, { Attribue_2027: 5111, Attribue_2030: 4889 })
      ]));
      const flat = el => el.textContent.replace(/[\u00a0\u202f]/g, ' ');
      const modal = window.openEditOpeModal(2);
      await waitFor(() => modal.querySelector('[data-ub-financeurs]'), 'tableau par financeur');
      // Le tableau « Attribué (AE) » par année : une colonne par année que la ligne OPE porte, 2027 et 2030 comprises.
      assertEqual(flat(modal.querySelector('[data-ub-col="Attribue_2027"]')), '25 111 €', 'la fiche lit Attribue_2027');
      assertEqual(flat(modal.querySelector('[data-ub-col="Attribue_2030"]')), '4 889 €', 'la fiche lit Attribue_2030');
      // « Attribué par financeur » : une colonne par année qui porte un montant chez un financeur.
      const box = modal.querySelector('[data-ub-financeurs]');
      assertEqual(Array.from(box.querySelectorAll('thead th')).map(th => th.textContent).join('|'), '|Attribué|2026|2027|2030');
      const lines = Array.from(box.querySelectorAll('tbody tr')).map(tr => Array.from(tr.children).map(flat).join('|'));
      assertDeepEqual(lines, ['InnovationS|30 000 €|10 000 €|20 000 €|—', 'IdEx|10 000 €|—|5 111 €|4 889 €']);
    });

    it('le disponible d\'UB Invest (positionné − consommé) qui s\'écarte de attribué − consommé est marqué « ≠ » avec le positionné déduit, et le « ? » du libellé explique d\'où il vient (04/12/2026)', async function () {
      await loadFixtureState();
      window.CoreState.setTable('Lignes_OPE', window.CoreState.getTable('Lignes_OPE').map(l => (l.id === 2
        ? { ...l, Montant_attribue: 75000, Consomme_AE: 75000, totalCPConsomme: 75000, Disponible_AE: 4000, Disponible_CP: 4000 }
        : l)));
      const modal = window.openEditOpeModal(2);
      const flat = text => text.replace(/[\u00a0\u202f]/g, ' ');
      const ae = modal.querySelector('[data-ub-col="Disponible_AE"]'), cp = modal.querySelector('[data-ub-col="Disponible_CP"]');
      [ae, cp].forEach(cell => {
        assertTrue(cell.classList.contains('is-gap'), 'écart marqué');
        assertTrue(!!cell.querySelector('.cp-ub-gap'), 'le « ≠ » est dans la cellule (pas de ligne de plus)');
        const why = flat(cell.getAttribute('title'));
        assertIncludes(why, 'Disponible UB Invest : 4 000 €');
        assertIncludes(why, 'Attribué − consommé : 0 €');
        assertIncludes(why, 'Positionné déduit (consommé + disponible) : 79 000 €, pour 75 000 € attribués');
      });
      const head = modal.querySelector('[data-ub-dispo]').parentNode.querySelector('.help-icon');
      assertTrue(!!head, 'la bulle d\'aide est posée sur le libellé « Disponible »');
      assertIncludes(head.dataset.helpText, 'positionné − consommé');
      assertEqual(modal.querySelectorAll('.cp-ub-table')[0].querySelectorAll('tbody tr').length, 2, 'toujours deux lignes : AE et CP');
      assertEqual(Array.from(modal.querySelectorAll('.cp-ub-table')[0].querySelectorAll('thead th')).map(th => th.textContent).join('|'), '|Attribué|Consommé|Disponible');
    });

    it('pas de « ≠ » quand le disponible égale attribué − consommé, ni quand un chiffre manque', async function () {
      await loadFixtureState();
      const patch = fields => window.CoreState.setTable('Lignes_OPE', window.CoreState.getTable('Lignes_OPE').map(l => (l.id === 2 ? { ...l, ...fields } : l)));
      patch({ Montant_attribue: 75000, Consomme_AE: 70000, totalCPConsomme: 70000, Disponible_AE: 5000, Disponible_CP: 5000 });
      assertEqual(window.openEditOpeModal(2).querySelectorAll('.is-gap').length, 0, 'attribué − consommé = disponible : rien à signaler');
      patch({ Montant_attribue: 75000, Consomme_AE: 70000, totalCPConsomme: 70000, Disponible_AE: null, Disponible_CP: 4000 });
      const modal = window.openEditOpeModal(2);
      assertEqual(modal.querySelectorAll('.is-gap').length, 1, 'disponible AE vide : pas de comparaison ; CP 4 000 ≠ 5 000');
      assertEqual(modal.querySelector('.is-gap').dataset.ubCol, 'Disponible_CP');
    });

    it('pas de bloc UB Invest sur une ligne sans ces colonnes, ni à la création', async function () {
      await loadFixtureState();
      const plain = window.openEditOpeModal(2);
      assertEqual(plain.querySelector('.cp-ub'), null, 'ligne sans colonne d\'import : rien à montrer');
      assertTrue(!plain.classList.contains('cp-ope-wide'), 'et la modale garde sa largeur');
      const created = window.openCreateOpeModal('OPE-2027-001');
      assertEqual(created.querySelector('.cp-ub'), null, 'création : rien d\'importé');
    });

    it('enregistre par UpdateRecord (jamais AddRecord), met le cache à jour et prévient l\'appelant', async function () {
      await loadFixtureState();
      let saved = null;
      const modal = window.openEditOpeModal(2, row => { saved = row; });
      setValue(modal.querySelector('#cpo-nope'), '  OPE-2026-020  ');
      modal.querySelector('#cpo-structure').value = '1';
      await modal.querySelector('[data-cp-save]').onclick();

      assertEqual(window.__TEST_CALLS__.length, 1, 'un seul appel Grist');
      const call = window.__TEST_CALLS__[0];
      assertEqual(call.type, 'UpdateRecord');
      assertEqual(call.table, 'Lignes_OPE');
      assertEqual(call.id, 2);
      assertDeepEqual(call.fields, { N_OPE: 'OPE-2026-020', installe_chez: 1 });
      assertEqual(opeModalEl(), null, 'la modale se ferme après succès');
      const row = window.CoreState.getTable('Lignes_OPE').find(r => r.id === 2);
      assertEqual(row.N_OPE, 'OPE-2026-020', 'cache CoreState à jour');
      assertEqual(row.installe_chez, 1);
      assertEqual(window.CoreState.getTable('Lignes_OPE').length, 3, 'aucune ligne ajoutée');
      assertTrue(!!saved && saved.id === 2 && saved.N_OPE === 'OPE-2026-020', 'onSaved reçoit la ligne enregistrée');
    });

    it('permet de retirer la structure (installée chez vide) et refuse une ligne sans numéro ni structure', async function () {
      await loadFixtureState();
      const modal = window.openEditOpeModal(1);
      setValue(modal.querySelector('#cpo-nope'), '   ');
      modal.querySelector('#cpo-structure').value = '';
      await modal.querySelector('[data-cp-save]').onclick();
      assertIncludes(modal.querySelector('.cp-error').textContent, 'obligatoire');
      assertEqual(window.__TEST_CALLS__.length, 0, 'aucun appel Grist sans numéro ni structure');

      setValue(modal.querySelector('#cpo-nope'), 'OPE-2026-001');
      modal.querySelector('#cpo-structure').value = '';
      await modal.querySelector('[data-cp-save]').onclick();
      assertEqual(window.__TEST_CALLS__[0].fields.installe_chez, null);
    });

    it('un échec d\'écriture garde la modale ouverte, réactive le bouton et laisse le cache intact', async function () {
      await loadFixtureState();
      const original = window.grist.docApi.applyUserActions;
      window.grist.docApi.applyUserActions = async () => { throw new Error('boom'); };
      let modal;
      try {
        modal = window.openEditOpeModal(1);
        setValue(modal.querySelector('#cpo-nope'), 'OPE-X');
        await modal.querySelector('[data-cp-save]').onclick();
      } finally { window.grist.docApi.applyUserActions = original; }
      assertTrue(!!opeModalEl(), 'la modale reste ouverte');
      assertIncludes(modal.querySelector('.cp-error').textContent, 'Enregistrement impossible');
      assertFalse(modal.querySelector('[data-cp-save]').disabled, 'le bouton est de nouveau utilisable');
      assertEqual(window.CoreState.getTable('Lignes_OPE').find(r => r.id === 1).N_OPE, 'OPE-2026-001');
    });

    it('une ligne inconnue n\'ouvre rien et le dit', async function () {
      await loadFixtureState();
      assertEqual(window.openEditOpeModal(999), null);
      assertEqual(opeModalEl(), null);
      assertIncludes(document.getElementById('toast').textContent, 'introuvable');
    });
  });

  // Demande d'Antoine du 24/11/2026 : « + Ligne OPE sans numéro » en tête de la liste, et, pour une ligne créée sans numéro, le lieu
  // d'installation proposé d'office = la structure du porteur 1 du projet (Annuaire.Poste2 → Postes2.Structure2).
  // Fixtures : Alice Martin (Poste 1, structure 1 = LAB1), Bob Durand (aucun poste).
  describe('Ligne OPE sans numéro — en tête de liste et structure du porteur 1 par défaut', function () {
    function pickPorteur1(query, text) {
      const input = projectModalEl().querySelector('[data-ref="Porteur_1"]');
      setValue(input, query);
      fire(input, 'input');
      const button = Array.from(input.parentElement.querySelector('.cp-ref-list').querySelectorAll('button')).find(b => b.textContent === text);
      assertTrue(!!button, `porteur ${text} introuvable`);
      button.click();
    }
    function openTbd(refKey) {
      const input = refKey ? projectModalEl().querySelector(`[data-ref="${refKey}"]`) : ligneOpeInput();
      fire(input, 'focus');
      input.parentElement.querySelector('[data-create-ope-tbd]').click();
      return opeModalEl();
    }

    it('le bouton « + Ligne OPE sans numéro » est le premier de la liste, avant les lignes existantes', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      const input = ligneOpeInput();
      fire(input, 'focus');
      const buttons = Array.from(input.parentElement.querySelector('.cp-ref-list').querySelectorAll('button'));
      assertTrue(buttons.length >= 4, 'le bouton et les trois lignes existantes');
      assertTrue(buttons[0].hasAttribute('data-create-ope-tbd'), 'premier bouton = sans numéro');
      assertTrue(buttons.slice(1).every(b => !b.hasAttribute('data-create-ope-tbd')), 'un seul bouton « sans numéro »');
      assertTrue(buttons.slice(1).some(b => b.textContent === 'OPE-2026-001'), 'les lignes existantes suivent');
    });

    it('il reste en tête quand la recherche ne trouve rien (avec « + Créer la ligne OPE … » après lui) et Entrée ne le choisit jamais sans flèche', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      const input = ligneOpeInput();
      setValue(input, 'OPE-2099-777');
      fire(input, 'input');
      const buttons = Array.from(input.parentElement.querySelector('.cp-ref-list').querySelectorAll('button'));
      assertTrue(buttons[0].hasAttribute('data-create-ope-tbd'));
      assertTrue(buttons[1].hasAttribute('data-create-ope'));
      fireKey(input, 'Enter');
      assertEqual(opeModalEl(), null, 'Entrée sans flèche n\'ouvre aucune modale');
    });

    it('porteur 1 choisi : la structure de son poste est préselectionnée pour une ligne sans numéro, avec une aide qui le dit', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      pickPorteur1('Alice', 'Alice Martin');
      const modal = openTbd();
      assertEqual(modal.querySelector('#cpo-nope').value, '');
      assertEqual(modal.querySelector('#cpo-structure').value, '1', 'LAB1 = structure du poste d\'Alice');
      assertIncludes(modal.querySelector('#cpo-structure').closest('.cp-field').querySelector('.cp-hint').textContent, 'porteur 1');
    });

    it('la structure proposée se change, et c\'est celle choisie qui est enregistrée', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      pickPorteur1('Alice', 'Alice Martin');
      let modal = openTbd();
      await modal.querySelector('[data-cp-save]').onclick();
      assertDeepEqual(window.__TEST_CALLS__[0].fields, { N_OPE: '', installe_chez: 1 }, 'enregistrer tel quel garde la structure du porteur 1');
      assertEqual(ligneOpeInput().value, 'N° à venir · LAB1');
      assertEqual(projectModalEl().querySelector('#cp-Ligne_OPE_installe_chez').value, 'LAB1');

      window.__TEST_CALLS__.length = 0;
      fireMouse(ligneOpeInput().parentElement.querySelector('.cp-ref-clear'), 'mousedown');
      modal = openTbd();
      modal.querySelector('#cpo-structure').value = '3';
      await modal.querySelector('[data-cp-save]').onclick();
      assertDeepEqual(window.__TEST_CALLS__[0].fields, { N_OPE: '', installe_chez: 3 });
    });

    it('aucune structure par défaut : pas de porteur 1, porteur sans poste, ou poste hors Structures', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      assertEqual(openTbd().querySelector('#cpo-structure').value, '', 'aucun porteur 1 choisi');
      opeModalEl().remove();
      pickPorteur1('Bob', 'Bob Durand');
      assertEqual(openTbd().querySelector('#cpo-structure').value, '', 'Bob n\'a pas de poste');
      assertEqual(opeModalEl().querySelector('#cpo-structure').closest('.cp-field').querySelector('.cp-hint').textContent.includes('porteur 1'), false, 'pas d\'aide « porteur 1 » sans valeur reprise');
      opeModalEl().remove();
      const postes = window.CoreState.getTable('Postes2').map(p => (p.id === 1 ? { ...p, Structure2: 99 } : p));
      window.CoreState.setTable('Postes2', postes);
      pickPorteur1('Alice', 'Alice Martin');
      assertEqual(openTbd().querySelector('#cpo-structure').value, '', 'structure inconnue : jamais une valeur hors liste');
    });

    it('un numéro tapé (« + Créer la ligne OPE … ») ne reçoit pas de structure par défaut : elle reste facultative', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      pickPorteur1('Alice', 'Alice Martin');
      const input = ligneOpeInput();
      setValue(input, 'OPE-2027-010');
      fire(input, 'input');
      input.parentElement.querySelector('[data-create-ope]').click();
      assertEqual(opeModalEl().querySelector('#cpo-nope').value, 'OPE-2027-010');
      assertEqual(opeModalEl().querySelector('#cpo-structure').value, '');
    });

    it('la modification d\'une ligne existante garde sa propre structure (jamais celle du porteur 1)', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      pickPorteur1('Alice', 'Alice Martin');
      const modal = window.openEditOpeModal(3);
      assertEqual(modal.querySelector('#cpo-structure').value, '3');
    });

    it('même comportement pour la ligne OPE d\'une OPE 2 (carte ajoutée) : structure du porteur 1 d\'office', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      pickPorteur1('Alice', 'Alice Martin');
      projectModalEl().querySelector('[data-ope-add]').click();
      const modal = openTbd('Ligne_OPE_2');
      assertEqual(modal.querySelector('#cpo-structure').value, '1');
      await modal.querySelector('[data-cp-save]').onclick();
      assertEqual(projectModalEl().querySelector('[data-ref="Ligne_OPE_2"]').value, 'N° à venir · LAB1');
      assertEqual(projectModalEl().querySelector('#cp-Ligne_OPE_installe_chez_2').value, 'LAB1');
      assertEqual(ligneOpeInput().value, '', 'l\'OPE 1 n\'est pas touchée');
    });

    it('ouverte sans projet (aucune option), la modale OPE n\'a pas de structure par défaut', async function () {
      await loadFixtureState();
      assertEqual(window.openCreateOpeModal('').querySelector('#cpo-structure').value, '');
      opeModalEl().remove();
      assertEqual(window.openCreateOpeModal('', null, { installeChez: 2 }).querySelector('#cpo-structure').value, '2', 'option explicite honorée');
      opeModalEl().remove();
      assertEqual(window.openCreateOpeModal('OPE-9', null, { installeChez: 2 }).querySelector('#cpo-structure').value, '', 'ignorée dès qu\'un numéro est donné');
    });
  });

  // Demande d'Antoine du 24/11/2026 : en « voir en tant que » un autre utilisateur Grist, le champ Ligne OPE d'une ligne sans numéro affichait
  // un ID (« 1 ») à la place de « N° à venir · structure ». Quand la ligne OPE n'est pas lisible par l'utilisateur (règle d'accès Grist sur
  // Lignes_OPE : ligne ou table cachée), le widget ne peut pas la résoudre ; il affichait alors le numéro de ligne brut, pris pour un numéro
  // d'OPE. Il écrit maintenant « Ligne OPE (id 1) non lisible », explique pourquoi en infobulle et garde la référence telle quelle.
  describe('Ligne OPE non lisible par l\'utilisateur (règle d\'accès Grist) — jamais un ID brut', function () {
    const innovx = () => window.CoreState.getTable('Projets').find(p => p.Acronyme === 'INNOVX');
    async function hideOpeRow(id) {
      await loadFixtureState();
      window.CoreState.setTable('Lignes_OPE', window.CoreState.getTable('Lignes_OPE').filter(l => l.id !== id));
    }

    it('ligne cachée : « Ligne OPE (id 1) non lisible » au lieu de « 1 », avec la raison en infobulle, et la référence est conservée', async function () {
      await hideOpeRow(1);
      window.ProjectModal.open(innovx());
      const input = ligneOpeInput();
      assertEqual(input.value, 'Ligne OPE (id 1) non lisible');
      assertEqual(input.dataset.id, '1', 'la valeur reste la ligne 1');
      assertIncludes(input.title, 'droits d’accès');
      assertEqual(projectModalEl().querySelector('[data-ope-name]').textContent, 'Ligne OPE (id 1) non lisible', 'même libellé dans l\'en-tête de la carte OPE');
      assertEqual(input.closest('.cp-ref').querySelector('.cp-ref-avatar'), null, 'une ligne OPE n\'a pas d\'initiales');
    });

    it('table Lignes_OPE entière illisible : l\'infobulle dit que la table n\'a pas pu être lue, avec le message de Grist', async function () {
      await loadFixtureState();
      const docApi = window.CoreGrist.gristInstance.docApi;
      const original = docApi.fetchTable;
      docApi.fetchTable = name => name === 'Lignes_OPE' ? Promise.reject(new Error('Accès refusé à Lignes_OPE')) : original.call(docApi, name);
      try {
        const tables = await window.CoreGrist.loadAllTables();
        assertEqual(window.CoreGrist.readFailure('Lignes_OPE'), 'Accès refusé à Lignes_OPE');
        assertEqual(window.CoreGrist.readFailure('Structures'), '', 'une table lue n\'a pas d\'échec');
        Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
      } finally { docApi.fetchTable = original; }
      window.ProjectModal.open(innovx());
      assertEqual(ligneOpeInput().value, 'Ligne OPE (id 1) non lisible');
      assertIncludes(ligneOpeInput().title, 'La table Lignes_OPE n’a pas pu être lue');
      assertIncludes(ligneOpeInput().title, 'Accès refusé à Lignes_OPE');
      await window.CoreGrist.loadAllTables();
      assertEqual(window.CoreGrist.readFailure('Lignes_OPE'), '', 'le chargement suivant efface l\'échec');
    });

    it('ligne lisible : libellé normal (numéro ou « N° à venir · structure »), sans infobulle', async function () {
      await loadFixtureState();
      window.CoreState.setTable('Lignes_OPE', window.CoreState.getTable('Lignes_OPE').map(l => l.id === 1 ? { ...l, N_OPE: '' } : l));
      window.ProjectModal.open(innovx());
      assertEqual(ligneOpeInput().value, 'N° à venir · LAB1');
      assertEqual(ligneOpeInput().title, '');
      assertEqual(ligneOpeInput().dataset.unreadable, undefined);
    });

    it('au focus du champ : toute la liste est proposée, jamais « + Créer la ligne OPE "Ligne OPE (id 1) non lisible" »', async function () {
      await hideOpeRow(1);
      window.ProjectModal.open(innovx());
      const input = ligneOpeInput();
      fire(input, 'focus');
      const list = input.parentElement.querySelector('.cp-ref-list');
      assertEqual(list.querySelector('[data-create-ope]'), null, 'aucune création avec le libellé « non lisible »');
      assertTrue(list.querySelector('[data-create-ope-tbd]') !== null, 'le bouton « sans numéro » reste en tête');
      assertEqual(list.querySelectorAll('button[data-id]').length, 2, 'les deux lignes lisibles (2 et 3)');
      assertEqual(input.value, 'Ligne OPE (id 1) non lisible', 'le champ garde sa valeur tant qu\'on ne choisit rien');
    });

    it('choisir une autre ligne remplace le libellé « non lisible » : plus d\'infobulle, la nouvelle valeur est écrite', async function () {
      await hideOpeRow(1);
      window.ProjectModal.open(innovx());
      const input = ligneOpeInput();
      fire(input, 'focus');
      Array.from(input.parentElement.querySelectorAll('.cp-ref-list button[data-id]')).find(b => b.textContent === 'OPE-2026-002').click();
      assertEqual(input.value, 'OPE-2026-002');
      assertEqual(input.dataset.id, '2');
      assertEqual(input.title, '');
      assertEqual(input.dataset.unreadable, undefined);
    });

    it('enregistrer le projet sans toucher au champ garde la ligne OPE illisible (rien n\'est écrit à sa place)', async function () {
      await hideOpeRow(1);
      window.ProjectModal.open(innovx());
      setValue(projectModalEl().querySelector('#cp-comment'), 'Une correction'); // seule une colonne changée est écrite (audit E1) : elle prouve que l'enregistrement part
      await projectModalEl().querySelector('[data-cp-save]').onclick();
      const update = window.__TEST_CALLS__.filter(call => call.type === 'UpdateRecord')[0];
      assertTrue(!!update, 'l\'enregistrement part');
      assertFalse('Ligne_OPE' in update.fields, 'la référence illisible n\'est pas touchée : rien n\'est écrit à sa place (audit E1 : elle n\'est même pas renvoyée)');
    });

    it('même règle pour les autres références : un porteur illisible s\'écrit « Personne (id N) non lisible » (sans initiales) ; un texte non numérique reste tel quel', async function () {
      await loadFixtureState();
      window.CoreState.setTable('Annuaire', window.CoreState.getTable('Annuaire').filter(p => p.id !== 1));
      window.ProjectModal.open({ ...innovx(), Porteur_1: 1, Programme: 'Texte libre hérité' });
      const porteur = projectModalEl().querySelector('[data-ref="Porteur_1"]');
      assertEqual(porteur.value, 'Personne (id 1) non lisible');
      assertEqual(porteur.closest('.cp-ref').querySelector('.cp-ref-avatar').textContent, '', 'pas d\'initiales « PE » pour une personne illisible');
      assertEqual(projectModalEl().querySelector('[data-ref="Programme"]').value, 'Texte libre hérité');
    });
  });
  describe('Type de ligne OPE (24/11/2026) : Reversement, RH ou Projet, colonne créée par le widget au premier besoin', function () {
    const calls = () => window.__TEST_CALLS__;
    const typeOptions = modal => Array.from(modal.querySelectorAll('#cpo-type option')).map(o => o.value);

    it('le champ propose Reversement, RH et Projet, vide par défaut, en création comme en modification', async function () {
      await loadFixtureState();
      const created = window.openCreateOpeModal('OPE-T-1');
      assertDeepEqual(typeOptions(created), ['', 'Reversement', 'RH', 'Projet']);
      assertEqual(created.querySelector('#cpo-type').value, '');
      const edited = window.openEditOpeModal(2);
      assertDeepEqual(typeOptions(edited), ['', 'Reversement', 'RH', 'Projet']);
      assertEqual(edited.querySelector('#cpo-type').value, '', 'une ligne sans type n\'en montre pas');
    });

    it('sans type choisi, rien n\'est créé ni écrit en plus : pas de colonne, pas de champ Type_ligne_OPE', async function () {
      await loadFixtureState();
      const modal = window.openCreateOpeModal('OPE-T-2');
      modal.querySelector('#cpo-structure').value = '1';
      await modal.querySelector('[data-cp-save]').onclick();
      assertEqual(calls().length, 1);
      assertEqual(calls()[0].type, 'AddRecord');
      assertFalse('Type_ligne_OPE' in calls()[0].fields);
    });

    it('avec un type, la colonne Type_ligne_OPE (Choice à trois valeurs, avec sa description) est créée AVANT l\'écriture et le type est écrit', async function () {
      await loadFixtureState();
      const modal = window.openCreateOpeModal('OPE-T-3');
      modal.querySelector('#cpo-structure').value = '1';
      modal.querySelector('#cpo-type').value = 'RH';
      await modal.querySelector('[data-cp-save]').onclick();
      const column = calls().findIndex(call => call.type === 'AddColumn' && call.colId === 'Type_ligne_OPE');
      const record = calls().findIndex(call => call.type === 'AddRecord' && call.table === 'Lignes_OPE');
      assertTrue(column >= 0, 'la colonne est créée');
      assertTrue(column < record, 'avant l\'écriture de la ligne');
      assertEqual(calls()[column].table, 'Lignes_OPE');
      assertDeepEqual(JSON.parse(calls()[column].colInfo.widgetOptions).choices, ['Reversement', 'RH', 'Projet']);
      assertEqual(calls()[column].colInfo.type, 'Choice');
      assertEqual(calls()[record].fields.Type_ligne_OPE, 'RH');
      assertEqual(window.CoreState.getTable('Lignes_OPE').find(r => r.N_OPE === 'OPE-T-3').Type_ligne_OPE, 'RH', 'cache à jour');
    });

    it('modifier : le type existant est présélectionné ; le changer écrit le type (colonne déjà là : rien n\'est recréé) ; ne pas y toucher ne l\'écrit pas', async function () {
      window.__mockSetTable('Lignes_OPE', { id: [1, 2], N_OPE: ['OPE-A', 'OPE-B'], installe_chez: [1, 2], Type_ligne_OPE: ['Reversement', ''] });
      await loadFixtureState();
      const modal = window.openEditOpeModal(1);
      assertEqual(modal.querySelector('#cpo-type').value, 'Reversement');
      modal.querySelector('#cpo-type').value = 'Projet';
      await modal.querySelector('[data-cp-save]').onclick();
      assertFalse(calls().some(call => call.type === 'AddColumn'), 'la colonne existe déjà');
      const update = calls().find(call => call.type === 'UpdateRecord');
      assertEqual(update.fields.Type_ligne_OPE, 'Projet');
      assertEqual(window.CoreState.getTable('Lignes_OPE').find(r => r.id === 1).Type_ligne_OPE, 'Projet');
      calls().length = 0;
      const other = window.openEditOpeModal(2);
      setValue(other.querySelector('#cpo-nope'), 'OPE-B2');
      await other.querySelector('[data-cp-save]').onclick();
      assertEqual(calls().find(call => call.type === 'UpdateRecord').fields.N_OPE, 'OPE-B2');
      assertFalse('Type_ligne_OPE' in calls().find(call => call.type === 'UpdateRecord').fields, 'type inchangé : pas réécrit');
    });

    it('le type se retire : le vider écrit une valeur vide sans recréer la colonne', async function () {
      window.__mockSetTable('Lignes_OPE', { id: [1], N_OPE: ['OPE-A'], installe_chez: [1], Type_ligne_OPE: ['RH'] });
      await loadFixtureState();
      const modal = window.openEditOpeModal(1);
      modal.querySelector('#cpo-type').value = '';
      await modal.querySelector('[data-cp-save]').onclick();
      assertFalse(calls().some(call => call.type === 'AddColumn'));
      assertEqual(calls().find(call => call.type === 'UpdateRecord').fields.Type_ligne_OPE, '');
    });
  });

  // ===========================================================================================================
  // 08/12/2026 (Antoine) : « quand on a l'info, via les infos saisies sur la modale projet, ça serait bien que la modale OPE reprenne le tableau de répartition des masses par années ».
  // La lecture est CoreOpes.typedShare, la même que la part du projet dans le contrôle de gestion (structure-compare-logic).
  // ===========================================================================================================
  describe('Modale ligne OPE — budget saisi dans la fiche projet (CoreOpes.typedShare, masses × années, lecture seule)', function () {
    const flat = text => String(text).replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();
    const project = (id, acr, extra) => Object.assign({ id, Acronyme: acr, Projet: acr, Type_projet: 'Projet' }, extra);
    // OPE 1 de ALPHA = la ligne 2 : Fonctionnement 18 900 + 6 300, Personnel 20 000 + 3 150, Investissement 5 040 (2026).
    const ALPHA = extra => project(1, 'ALPHA', Object.assign({ Ligne_OPE: ['L', 2], c2026_M10_Fonctionnement: 30000, c2027_M10_Fonctionnement: 10000, c2026_M30_Personnel: 20000, c2028_M30_Personnel: 5000, c2026_M20_Investissement: 8000 }, extra));
    const setup = async (projets, ligne) => {
      await loadFixtureState();
      window.CoreState.setTable('Projets', projets);
      window.CoreState.setTable('Lignes_OPE', window.CoreState.getTable('Lignes_OPE').map(row => (row.id === 2 ? { ...row, ...(ligne || {}) } : row)));
      window.__TEST_CALLS__.length = 0;
    };
    const section = modal => modal.querySelector('[data-ope-budget]');
    const table = (modal, index) => Array.from(modal.querySelectorAll('[data-ope-budget] .cp-bud-table')[index || 0].querySelectorAll('tr')).map(tr => Array.from(tr.children).map(cell => flat(cell.textContent)));
    const withProjectModal = async run => {
      const real = window.ProjectModal.open, opened = [];
      window.ProjectModal.open = (record, options) => { opened.push({ id: record && record.id, tab: options && options.tab }); };
      try { await run(opened); } finally { window.ProjectModal.open = real; }
    };

    it('CoreOpes.typedShare : la part d\'un projet sur UNE ligne, par nature × année, des seuls rangs qui la portent (OPE 2 = colonnes _2), toutes années confondues', function () {
      const O = window.CoreOpes;
      const rank2 = O.typedShare(project(1, 'X', { Ligne_OPE: ['L', 9], Ligne_OPE_2: ['L', 2], c2026_M10_Fonctionnement: 111, c2026_M10_Fonctionnement_2: 40000, c2025_M30_Personnel_2: 700, c2029_M20_Investissement_2: 300 }), 2);
      assertTrue(rank2.held && rank2.divisible);
      assertDeepEqual(rank2.ranks, [2]);
      assertEqual(rank2.total, 41000, 'ni l\'OPE 1 (111 €) ni une autre masse : seulement les colonnes _2');
      assertDeepEqual(rank2.byNature, { F: { 2026: 40000 }, I: { 2029: 300 }, P: { 2025: 700 }, S: {} }, '« sans masse » (S) est lue avec les trois masses, vide ici');
      assertDeepEqual(rank2.byYear, { 2026: 40000, 2029: 300, 2025: 700 });
      assertDeepEqual(rank2.years, [2025, 2026, 2027, 2028, 2029], '2026-2029 plus l\'année qui porte un montant');
      const none = O.typedShare(project(1, 'X', { Ligne_OPE: ['L', 9], c2026_M10_Fonctionnement: 5 }), 2);
      assertTrue(!none.held && none.total === 0 && none.divisible, 'le projet ne porte pas la ligne : rien');
      const several = O.typedShare(project(1, 'X', { Ligne_OPE: ['L', 2, 3], c2026_M10_Fonctionnement: 9000 }), 2);
      assertTrue(several.held && !several.divisible && several.covers === 2, 'une case de rang qui porte deux lignes ne se découpe pas');
      assertEqual(several.total, 9000, 'le montant du rang, à ne pas comparer ligne à ligne');
      assertEqual(O.typedShare(null, 2).held, false, 'projet absent : rien, pas d\'erreur');
    });

    it('règle générale : sur 15 mondes tirés au hasard, le total est la somme des colonnes c{année}_{masse}[_rang] des rangs qui portent la ligne ; et le contrôle de gestion lit la même fonction (une seule règle)', function () {
      const prng = seed => () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
      const MASSES = ['M10_Fonctionnement', 'M20_Investissement', 'M30_Personnel'];
      let held = 0, split = 0;
      for (let seed = 1; seed <= 15; seed++) {
        const rnd = prng(seed), between = (a, b) => a + Math.floor(rnd() * (b - a + 1));
        const row = { id: 1 };
        for (let rank = 1; rank <= 4; rank++) {
          const ids = rnd() < 0.5 ? [] : Array.from({ length: between(1, 2) }, () => between(1, 3));
          row[rank > 1 ? `Ligne_OPE_${rank}` : 'Ligne_OPE'] = ids.length ? ['L', ...ids] : ['L'];
          for (let year = 2024; year <= 2030; year++) MASSES.forEach(mass => { if (rnd() < 0.4) row[`c${year}_${mass}${rank > 1 ? `_${rank}` : ''}`] = between(1, 90) * 100; });
        }
        for (let id = 1; id <= 3; id++) {
          const share = window.CoreOpes.typedShare(row, id);
          let expected = 0, slots = 0, multi = false;
          for (let rank = 1; rank <= 4; rank++) {
            const ids = (row[rank > 1 ? `Ligne_OPE_${rank}` : 'Ligne_OPE'] || []).filter(item => item !== 'L');
            if (!ids.includes(id)) continue;
            slots += 1; if (ids.length > 1) multi = true;
            for (let year = 2024; year <= 2030; year++) MASSES.forEach(mass => { expected += Number(row[`c${year}_${mass}${rank > 1 ? `_${rank}` : ''}`]) || 0; });
          }
          assertEqual(share.total, expected, `graine ${seed}, ligne ${id} : total`);
          assertEqual(share.held, slots > 0);
          assertEqual(share.divisible, !multi);
          assertEqual(Object.values(share.byYear).reduce((sum, value) => sum + value, 0), expected, 'les années additionnées donnent le total');
          if (slots) held += 1; if (multi) split += 1;
        }
      }
      assertTrue(held > 10 && split > 3, `les mondes tirés portent des lignes, dont des cases partagées (${held} / ${split})`);
    });

    it('une seule règle : la modale lit la part du projet par CoreOpes.typedShare (la même fonction que le contrôle de gestion), pas par un calcul à part', async function () {
      await setup([ALPHA()]);
      const original = window.CoreOpes.typedShare, asked = [];
      window.CoreOpes.typedShare = (project, ligneId) => { asked.push(ligneId); return { held: true, divisible: true, total: 4242, years: [2026], byNature: { F: { 2026: 4242 }, I: {}, P: {} }, byYear: { 2026: 4242 }, ranks: [1], covers: 1 }; };
      try {
        const modal = window.openEditOpeModal(2);
        assertTrue(asked.includes(2), 'la modale demande la part de la ligne 2 à la fonction commune');
        assertTrue(flat(section(modal).textContent).includes('4 242'), 'et affiche ce qu\'elle répond (valeur imposée par l\'espion)');
        modal.remove();
      } finally { window.CoreOpes.typedShare = original; }
    });

    it('la modale d\'une ligne portée par un projet montre le tableau masses × années (Fonctionnement, Investissement, Personnel, Total), lu dans la fiche, sans champ à saisir ni écriture', async function () {
      await setup([ALPHA()]);
      const modal = window.openEditOpeModal(2);
      assertTrue(!!section(modal), 'le bloc « Budget saisi dans la fiche projet » est là');
      assertEqual(flat(section(modal).querySelector('.cp-ro-title').textContent), 'Budget saisi dans la fiche projet');
      assertEqual(flat(section(modal).querySelector('.cp-bud-head b').textContent), 'ALPHA');
      assertDeepEqual(table(modal), [
        ['', '2026', '2027', '2028', '2029', 'Total'],
        ['Fonctionnement', '30 000 €', '10 000 €', '—', '—', '40 000 €'],
        ['Investissement', '8 000 €', '—', '—', '—', '8 000 €'],
        ['Personnel', '20 000 €', '—', '5 000 €', '—', '25 000 €'],
        ['Total', '58 000 €', '10 000 €', '5 000 €', '—', '73 000 €']
      ]);
      assertEqual(section(modal).querySelectorAll('input, select, textarea').length, 0, 'lecture seule');
      assertTrue(modal.classList.contains('cp-ope-wide'), 'modale large : le tableau a six colonnes');
      assertEqual(window.__TEST_CALLS__.length, 0, 'rien n\'est écrit en ouvrant la modale');
      assertEqual(modal.querySelector('[data-bud-open]').textContent, 'Modifier dans la fiche projet');
    });

    it('une ligne rangée en OPE 2 du projet : ses colonnes _2 seulement (l\'OPE 1 du projet est une autre ligne), et le rang est dit', async function () {
      await setup([project(1, 'BETA', { Ligne_OPE: ['L', 3], Ligne_OPE_2: ['L', 2], c2026_M10_Fonctionnement: 99999, c2026_M10_Fonctionnement_2: 12000, c2027_M30_Personnel_2: 3000 })]);
      const modal = window.openEditOpeModal(2);
      assertDeepEqual(table(modal)[1], ['Fonctionnement', '12 000 €', '—', '—', '—', '12 000 €']);
      assertEqual(table(modal).pop()[5], '15 000 €', 'ni l\'OPE 1 (99 999 €) ni une autre ligne');
      assertEqual(flat(section(modal).querySelector('.cp-bud-rank').textContent), 'OPE 2');
    });

    it('OPE partagée : la part de CHAQUE projet, chacun avec son lien ; depuis la fiche d\'un projet (projectId), seule sa part, sans lien ni écart, et la modale dit qu\'elle est partagée', async function () {
      await setup([ALPHA(), project(2, 'GAMMA', { Ligne_OPE: ['L', 2], c2026_M10_Fonctionnement: 12000 })], { Montant_attribue: 85000, Date_maj_conso: Date.UTC(2026, 11, 4) / 1000 });
      const modal = window.openEditOpeModal(2);
      assertEqual(section(modal).querySelectorAll('.cp-bud-proj').length, 2);
      assertDeepEqual(Array.from(section(modal).querySelectorAll('.cp-bud-head b')).map(el => el.textContent), ['ALPHA', 'GAMMA']);
      assertEqual(table(modal, 0).pop()[5], '73 000 €');
      assertEqual(table(modal, 1).pop()[5], '12 000 €');
      assertEqual(section(modal).querySelectorAll('[data-bud-open]').length, 2, 'un lien par projet');
      assertEqual(section(modal).querySelector('[data-bud-gap]'), null, '73 000 + 12 000 = 85 000 : égal à l\'attribué, aucun écart');
      assertEqual(flat(section(modal).querySelector('[data-bud-total-all]').textContent), 'Total des projets : 85 000 €, égal à l\'attribué UB Invest.', 'plusieurs projets qui s\'accordent : le total est dit quand même, en gris');
      assertEqual(section(modal).querySelector('[data-bud-total-all]').compareDocumentPosition(section(modal).querySelector('.cp-bud-proj')) & Node.DOCUMENT_POSITION_FOLLOWING, Node.DOCUMENT_POSITION_FOLLOWING, 'et avant les tableaux : le constat d\'abord, le détail ensuite');
      modal.remove();
      const own = window.openEditOpeModal(2, null, { projectId: 2 });
      assertEqual(section(own).querySelectorAll('.cp-bud-proj').length, 1);
      assertEqual(flat(section(own).querySelector('.cp-bud-head b').textContent), 'GAMMA');
      assertEqual(section(own).querySelectorAll('[data-bud-open]').length, 0, 'la fiche du projet est déjà ouverte dessous : pas de lien');
      assertEqual(section(own).querySelector('[data-bud-gap]'), null, 'une part n\'est pas comparée au total de l\'OPE');
      assertEqual(section(own).querySelector('[data-bud-total-all]'), null, 'ni résumée en « Total des projets » : un seul projet est montré');
      assertIncludes(flat(section(own).textContent), 'Part de ce projet ; l\'OPE est partagée avec 1 autre projet.');
    });

    it('budget non saisi : une ligne grise « Budget non saisi dans la fiche projet » et le bouton qui ouvre la fiche (onglet Budget) ; la modale se ferme', async function () {
      await setup([project(1, 'DELTA', { Ligne_OPE: ['L', 2] })], { Montant_attribue: 40000, Date_maj_conso: Date.UTC(2026, 11, 4) / 1000 });
      await withProjectModal(async opened => {
        const modal = window.openEditOpeModal(2);
        const none = section(modal).querySelector('[data-bud-none]');
        assertTrue(flat(none.textContent).startsWith('Budget non saisi dans la fiche projet.'));
        assertEqual(section(modal).querySelector('.cp-bud-table'), null, 'pas de tableau de zéros');
        assertEqual(section(modal).querySelector('[data-bud-gap]'), null, 'et pas d\'écart de plus : « non saisi » le dit déjà');
        const button = none.querySelector('[data-bud-open]');
        assertEqual(flat(button.textContent), 'Ouvrir la fiche projet');
        button.click();
        assertDeepEqual(opened, [{ id: 1, tab: 'budget' }], 'la fiche du projet, onglet Budget');
        assertEqual(opeModalEl(), null, 'la modale OPE se ferme (la fiche s\'ouvre à sa place)');
      });
    });

    it('l\'écart avec l\'attribué d\'UB Invest est en orange avec son montant ; rien quand ils s\'accordent, quand la ligne n\'a jamais été importée, ou quand le rang couvre plusieurs lignes', async function () {
      const imported = Date.UTC(2026, 11, 4) / 1000;
      await setup([ALPHA()], { Montant_attribue: 60000, Date_maj_conso: imported });
      let modal = window.openEditOpeModal(2);
      const gap = section(modal).querySelector('[data-bud-gap]');
      assertEqual(flat(gap.textContent), 'Écart avec l\'attribué UB Invest : +13 000 €');
      assertEqual(gap.compareDocumentPosition(section(modal).querySelector('.cp-bud-table')) & Node.DOCUMENT_POSITION_FOLLOWING, Node.DOCUMENT_POSITION_FOLLOWING, 'un seul projet : l\'écart aussi est au-dessus du tableau');
      assertIncludes(flat(gap.title), 'Budget saisi dans la fiche projet : 73 000 €. Attribué UB Invest : 60 000 €. Écart : +13 000 €.');
      assertTrue(section(modal).querySelector('[data-bud-grand]').classList.contains('is-budget-gap'), 'le total du tableau est marqué');
      modal.remove();
      window.CoreState.setTable('Lignes_OPE', window.CoreState.getTable('Lignes_OPE').map(row => (row.id === 2 ? { ...row, Montant_attribue: 80000 } : row)));
      modal = window.openEditOpeModal(2);
      assertEqual(flat(section(modal).querySelector('[data-bud-gap]').textContent), 'Écart avec l\'attribué UB Invest : −7 000 €', 'moins saisi qu\'attribué : signe moins');
      modal.remove();
      window.CoreState.setTable('Lignes_OPE', window.CoreState.getTable('Lignes_OPE').map(row => (row.id === 2 ? { ...row, Montant_attribue: 73000 } : row)));
      assertEqual(section(window.openEditOpeModal(2)).querySelector('[data-bud-gap]'), null, 'égal : rien à signaler');
      window.CoreState.setTable('Lignes_OPE', window.CoreState.getTable('Lignes_OPE').map(row => (row.id === 2 ? { ...row, Montant_attribue: 0, Date_maj_conso: null } : row)));
      assertEqual(section(window.openEditOpeModal(2)).querySelector('[data-bud-gap]'), null, 'jamais importée (attribué 0, pas de date) : rien à comparer');
      window.CoreState.setTable('Lignes_OPE', window.CoreState.getTable('Lignes_OPE').map(row => (row.id === 2 ? { ...row, Montant_attribue: 60000, Date_maj_conso: imported } : row)));
      window.CoreState.setTable('Projets', [ALPHA({ Ligne_OPE: ['L', 2, 3] })]);
      const shared = window.openEditOpeModal(2);
      assertEqual(section(shared).querySelector('[data-bud-gap]'), null, 'un rang qui couvre deux lignes ne se compare pas ligne à ligne');
      assertIncludes(flat(section(shared).textContent), 'commun à 2 lignes OPE : il ne se découpe pas par ligne');
    });

    it('plusieurs projets : « Total des projets » et l\'écart de la somme avec l\'attribué', async function () {
      await setup([ALPHA(), project(2, 'GAMMA', { Ligne_OPE: ['L', 2], c2026_M10_Fonctionnement: 12000 })], { Montant_attribue: 80000, Date_maj_conso: Date.UTC(2026, 11, 4) / 1000 });
      const modal = window.openEditOpeModal(2);
      assertEqual(flat(section(modal).querySelector('[data-bud-gap]').textContent), 'Total des projets : 85 000 € · Écart avec l\'attribué UB Invest : +5 000 €');
      assertEqual(section(modal).querySelector('[data-bud-total-all]'), null, 'écart : une seule ligne, l\'orange (le total n\'est pas dit deux fois)');
      assertEqual(section(modal).querySelector('[data-bud-gap]').compareDocumentPosition(section(modal).querySelector('.cp-bud-proj')) & Node.DOCUMENT_POSITION_FOLLOWING, Node.DOCUMENT_POSITION_FOLLOWING, 'l\'écart est AVANT les tableaux (on le voit sans défiler, même avec quatre projets)');
    });

    it('« Modifier dans la fiche projet » ouvre la fiche (onglet Budget) et ferme la modale ; avec des changements non enregistrés, elle reste ouverte et dit quoi faire', async function () {
      await setup([ALPHA()]);
      await withProjectModal(async opened => {
        const modal = window.openEditOpeModal(2);
        modal.querySelector('#cpo-nope').value = 'OPE-2026-002-MODIFIE';
        modal.querySelector('[data-bud-open]').click();
        assertEqual(opened.length, 0, 'rien ne s\'ouvre : le numéro tapé serait perdu');
        assertTrue(!!opeModalEl(), 'la modale reste ouverte');
        assertIncludes(flat(modal.querySelector('.cp-error').textContent), 'Enregistrez ou annulez vos changements');
        assertTrue(!!modal.querySelector('[data-cp-save]') && !!modal.querySelector('[data-cp-cancel]'), 'et les boutons qui règlent sont là');
        modal.querySelector('#cpo-nope').value = 'OPE-2026-002';
        modal.querySelector('[data-bud-open]').click();
        assertDeepEqual(opened, [{ id: 1, tab: 'budget' }]);
        assertEqual(opeModalEl(), null);
      });
    });

    it('rien à montrer sans projet porteur, ni à la création : pas de bloc, la modale garde sa largeur', async function () {
      await setup([project(1, 'ZETA', { Ligne_OPE: ['L', 3], c2026_M10_Fonctionnement: 1000 })]);
      const orphan = window.openEditOpeModal(2);
      assertEqual(section(orphan), null, 'aucun projet ne porte la ligne 2');
      assertTrue(!orphan.classList.contains('cp-ope-wide'));
      assertEqual(section(window.openCreateOpeModal('OPE-2027-001')), null, 'création : pas de ligne, pas de budget');
    });

    it('ouverte depuis la fiche d\'un projet enregistré : seule la part de CE projet (la fiche passe son identifiant)', async function () {
      await setup([ALPHA(), project(2, 'GAMMA', { Ligne_OPE: ['L', 2], c2026_M10_Fonctionnement: 12000 })]);
      window.ProjectModal.open(window.CoreState.getTable('Projets')[1]);
      const input = projectModalEl().querySelector('[data-ref="Ligne_OPE"]');
      assertEqual(input.dataset.id, '2', 'la fiche porte la ligne 2');
      input.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      const modal = opeModalEl();
      assertTrue(!!modal && !!section(modal), 'la modale de la ligne s\'ouvre avec le budget');
      assertDeepEqual(Array.from(section(modal).querySelectorAll('.cp-bud-head b')).map(el => el.textContent), ['GAMMA'], 'la part du projet de la fiche, pas celle d\'ALPHA');
      modal.remove();
    });

    it('à l\'écran réel (CSS et police du widget), le tableau, l\'écart et les liens tiennent dans la modale sans défilement de côté', async function () {
      await setup([ALPHA(), project(2, 'Plateforme mutualisée d\'observation et de suivi de la santé des sols agricoles en zone méditerranéenne', { Ligne_OPE: ['L', 2], c2026_M10_Fonctionnement: 123456789, c2027_M30_Personnel: 987654321 })], { Montant_attribue: 80000, Date_maj_conso: Date.UTC(2026, 11, 4) / 1000, Attribue_2026: 80000 });
      const style = document.createElement('style');
      style.textContent = (await Promise.all(['../css/fonts.css', '../style.css', '../kanban.css', '../css/creation-projet.css'].map(async url => (await fetch(url, { cache: 'no-store' })).text()))).join('\n');
      document.head.appendChild(style);
      try {
        await Promise.all([500, 600, 700, 800].map(weight => document.fonts.load(`${weight} 13px Manrope`)));
        await document.fonts.ready;
        if (!document.fonts.check('700 13px Manrope')) throw new Error('police Manrope introuvable : la mesure serait faussée');
        const modal = window.openEditOpeModal(2), box = modal.querySelector('.cp-box'), body = modal.querySelector('.cp-body'), block = section(modal);
        assertTrue(block.clientWidth > 0, 'le bloc est à l\'écran (sinon la mesure ne prouverait rien)');
        const inner = body.getBoundingClientRect();
        assertTrue(body.scrollWidth <= body.clientWidth + 1, `défilement de côté : ${body.scrollWidth} > ${body.clientWidth}`);
        block.querySelectorAll('.cp-bud-table, .cp-bud-head, .cp-bud-gap').forEach(el => { const r = el.getBoundingClientRect(); assertTrue(r.left >= inner.left - 1 && r.right <= inner.right + 1, `${el.className} sort de la modale (${Math.round(r.left)}–${Math.round(r.right)} pour ${Math.round(inner.left)}–${Math.round(inner.right)})`); });
        block.querySelectorAll('.cp-bud-table td, .cp-bud-table th').forEach(cell => assertTrue(cell.scrollWidth <= cell.clientWidth + 1, `cellule coupée : « ${cell.textContent} »`));
        assertTrue(box.getBoundingClientRect().width <= 760 + 1, 'la modale garde sa largeur maximale');
        const gap = block.querySelector('[data-bud-gap]');
        assertTrue(getComputedStyle(gap).color !== getComputedStyle(block.querySelector('.cp-bud-head')).color, 'l\'écart est en orange, pas en couleur du texte');
        modal.remove();
      } finally { style.remove(); }
    });
  });
})();
