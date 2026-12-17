/**
 * Non-regression suite GÉNÉRALE : « Enregistrer » la fiche projet n'écrit que ce que la personne a changé — audit approfondi du 15/12/2026, constat E1.
 *
 * Constat : en ne changeant que la description, « Enregistrer les modifications » envoyait 39 colonnes à Grist, dont 22 différaient de ce qui était stocké ;
 * `Convention_montant_partenaire_1` passait de 0 au total du budget (30 000, 42 000, 54 000 €) sur des projets SANS convention de reversement. Un montant s'écrivait sans que
 * personne ne l'ait saisi, et une fiche restée ouverte pendant un « Écrire » de l'import remettait ses anciennes valeurs de budget. Le message d'annulation (Ctrl+Z) listait
 * trente colonnes illisibles.
 *
 * Règle (contrôle de gestion : aucun montant n'est écrit sans saisie) :
 *  1. en MODIFICATION, seules les colonnes dont la valeur a changé depuis l'ouverture de la fiche partent vers Grist : une modification = une colonne écrite ; rien de changé = aucune
 *     écriture dans Projets ;
 *  2. les montants des partenaires de la convention ne s'écrivent que si la convention est cochée, et seulement s'ils ont changé (ou si la convention vient d'être cochée) ;
 *  3. à la CRÉATION aussi : pas de montant de convention sans convention.
 *
 * La suite ne liste pas les colonnes une à une : elle balaie TOUS les projets du jeu, TOUTES les cases du budget et tous les champs texte de la fiche (une colonne de plus dans
 * la fiche, ou une normalisation de plus à l'enregistrement, fait échouer sans qu'il faille penser à l'ajouter ici).
 */
(function () {
  'use strict';

  const modalEl = () => document.getElementById('cp-project-modal');
  const field = id => modalEl().querySelector('#cp-' + id);
  const save = () => modalEl().querySelector('[data-cp-save]').onclick();
  const updates = () => window.__TEST_CALLS__.filter(c => c.table === 'Projets' && c.type === 'UpdateRecord');
  const adds = () => window.__TEST_CALLS__.filter(c => c.table === 'Projets' && c.type === 'AddRecord');
  const writtenColumns = () => updates().reduce((all, call) => all.concat(Object.keys(call.fields)), []);
  const hidden = () => modalEl().classList.contains('cp-hidden');
  const CONVENTION_AMOUNTS = ['Convention_montant_partenaire_1', 'Convention_montant_partenaire_2'];

  async function loadFixtureState() {
    const tables = await window.CoreGrist.loadAllTables();
    Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
    window.__TEST_CALLS__.length = 0;
    return tables;
  }
  const typeIn = (el, value) => { setValue(el, value); fire(el, 'input'); };

  describe('Fiche projet — « Enregistrer » n\'écrit que ce qui a changé (audit E1)', function () {
    it('une description changée = UNE colonne écrite, pour chacun des projets du jeu (aucun montant de convention)', async function () {
      const tables = await loadFixtureState();
      assertTrue(tables.Projets.length >= 7, 'le jeu contient plusieurs projets, avec et sans convention');
      for (const record of tables.Projets) {
        window.__TEST_CALLS__.length = 0;
        window.ProjectModal.open(record);
        typeIn(field('Description_rapide_projet'), 'Nouvelle description de ' + record.Acronyme);
        await save();
        const columns = writtenColumns();
        assertEqual(columns.join(','), 'Description_rapide_projet', `${record.Acronyme} : une seule colonne écrite, pas ${columns.length} (${columns.slice(0, 6).join(', ')}…)`);
        assertEqual(updates()[0].id, record.id, `${record.Acronyme} : la bonne ligne`);
        assertTrue(hidden(), `${record.Acronyme} : la fiche se referme`);
      }
    });

    it('rien changé = aucune écriture dans Projets, et la fiche se referme quand même', async function () {
      const tables = await loadFixtureState();
      for (const record of tables.Projets) {
        window.__TEST_CALLS__.length = 0;
        window.ProjectModal.open(record);
        await save();
        assertEqual(window.__TEST_CALLS__.filter(c => c.table === 'Projets').length, 0, `${record.Acronyme} : rien à écrire`);
        assertTrue(hidden(), `${record.Acronyme} : la fiche se referme`);
      }
    });

    it('une case du budget changée = cette colonne et aucune autre (balayage de toutes les cases du budget)', async function () {
      const tables = await loadFixtureState();
      const record = tables.Projets.find(p => p.Acronyme === 'INNOVX');
      window.ProjectModal.open(record);
      const columns = Array.from(modalEl().querySelectorAll('.cp-ope [data-fin]')).map(input => input.dataset.fin);
      modalEl().classList.add('cp-hidden');
      assertTrue(columns.length >= 9, `les cases du budget sont balayées (${columns.length})`);
      for (const column of columns) {
        window.__TEST_CALLS__.length = 0;
        window.ProjectModal.open(record);
        const input = modalEl().querySelector(`[data-fin="${column}"]`);
        const before = Number(input.value) || 0;
        typeIn(input, String(before + 125));
        await save();
        assertEqual(writtenColumns().join(','), column, `case ${column} : seule cette colonne part`);
        assertEqual(updates()[0].fields[column], before + 125, `case ${column} : la valeur saisie`);
      }
    });

    it('chaque champ texte de la fiche : le modifier n\'écrit que sa colonne', async function () {
      const tables = await loadFixtureState();
      const record = tables.Projets.find(p => p.Acronyme === 'INNOVX');
      const text = { cp_Projet: 'Projet', cp_Acronyme: 'Acronyme', cp_comment: 'comentaire_general_Suivi_projet', cp_Commentaire_ligne_OPE: 'Commentaire_ligne_OPE', cp_Description_rapide_projet: 'Description_rapide_projet' };
      for (const [id, column] of Object.entries(text)) {
        window.__TEST_CALLS__.length = 0;
        window.ProjectModal.open(record);
        const input = modalEl().querySelector('#' + id.replace('_', '-'));
        assertTrue(!!input, `champ ${id} présent`);
        typeIn(input, 'Valeur modifiée ' + column);
        await save();
        assertEqual(writtenColumns().join(','), column, `${id} : seule la colonne ${column} part`);
      }
    });

    it('une valeur stockée que la fiche ne sait pas dire (Type, statut hors liste) n\'est ni écrasée ni réécrite', async function () {
      const tables = await loadFixtureState();
      const record = { ...tables.Projets.find(p => p.Acronyme === 'INNOVX'), Type_projet: 'Ingenierie_renouvellement', Statut_operationnel_projet: 'Reporté à 2027', Action_Ligne_OPE_a_faire: 'ligne validée' };
      window.ProjectModal.open(record);
      typeIn(field('comment'), 'Simple correction');
      await save();
      assertEqual(writtenColumns().join(','), 'comentaire_general_Suivi_projet', 'le Type, le statut et l\'action restent ceux de Grist : ils ne sont même pas envoyés');
    });

    it('une fiche restée ouverte pendant un « Écrire » de l\'import ne remet pas les anciennes valeurs du budget', async function () {
      const tables = await loadFixtureState();
      const record = tables.Projets.find(p => p.Acronyme === 'INNOVX');
      window.ProjectModal.open(record);
      // Pendant ce temps, l'import écrit un nouveau budget dans Grist (la fiche garde ce qu'elle a lu à l'ouverture).
      const imported = { ...record, c2026_M10_Fonctionnement: 48000, c2027_M10_Fonctionnement: 12000 };
      window.CoreState.setTable('Projets', tables.Projets.map(p => (p.id === record.id ? imported : p)));
      typeIn(field('Description_rapide_projet'), 'Relue pendant l\'import');
      await save();
      assertEqual(writtenColumns().join(','), 'Description_rapide_projet', 'le budget de l\'import n\'est pas écrasé par l\'ancienne valeur de la fiche');
    });

    it('en modification, une colonne changée ET une colonne laissée telle quelle : seule la première part, dans UN seul appel', async function () {
      const tables = await loadFixtureState();
      const record = tables.Projets.find(p => p.Acronyme === 'INNOVX');
      window.ProjectModal.open(record);
      typeIn(field('Acronyme'), 'INNOVX2');
      typeIn(modalEl().querySelector('[data-fin="c2026_M20_Investissement"]'), '300');
      await save();
      assertEqual(updates().length, 1, 'un seul appel');
      assertEqual(Object.keys(updates()[0].fields).sort().join(','), 'Acronyme,c2026_M20_Investissement');
    });
  });

  describe('Fiche projet — les montants des partenaires de la convention ne s\'écrivent jamais seuls (audit E1)', function () {
    it('sans convention : changer le budget n\'écrit AUCUN montant de partenaire (c\'était 0 → total du budget)', async function () {
      const tables = await loadFixtureState();
      for (const record of tables.Projets.filter(p => !p.Convention_de_reversement)) {
        window.__TEST_CALLS__.length = 0;
        window.ProjectModal.open(record);
        typeIn(modalEl().querySelector('[data-fin="c2026_M10_Fonctionnement"]'), '30000');
        await save();
        assertEqual(writtenColumns().join(','), 'c2026_M10_Fonctionnement', `${record.Acronyme} : seul le budget part`);
        CONVENTION_AMOUNTS.forEach(column => assertFalse(column in updates()[0].fields, `${record.Acronyme} : ${column} n'est pas écrit`));
      }
    });

    it('convention cochée dans la fiche : le budget qui change entraîne le montant du partenaire 1, qui est la valeur affichée', async function () {
      const tables = await loadFixtureState();
      const record = { ...tables.Projets.find(p => p.Acronyme === 'CONVENTIX'), Convention_montant_partenaire_1: 0, Convention_montant_partenaire_2: 0 };
      window.ProjectModal.open(record);
      typeIn(modalEl().querySelector('[data-fin="c2026_M10_Fonctionnement"]'), '40000');
      assertEqual(field('Convention_montant_partenaire_1').value, '40000', 'le montant suit le budget à l\'écran');
      await save();
      assertEqual(updates()[0].fields.Convention_montant_partenaire_1, 40000, 'ce qui est affiché est ce qui est écrit');
      assertEqual(writtenColumns().sort().join(','), 'Convention_montant_partenaire_1,c2026_M10_Fonctionnement');
    });

    it('convention déjà cochée, montants jamais saisis : changer la description n\'écrit pas le total par défaut affiché', async function () {
      const tables = await loadFixtureState();
      const record = { ...tables.Projets.find(p => p.Acronyme === 'CONVENTIX'), c2026_M10_Fonctionnement: 54000, Convention_montant_partenaire_1: 0, Convention_montant_partenaire_2: 0 };
      window.ProjectModal.open(record);
      assertEqual(field('Convention_montant_partenaire_1').value, '54000', 'le défaut s\'affiche (total du budget)');
      typeIn(field('Description_rapide_projet'), 'Seule la description change');
      await save();
      assertEqual(writtenColumns().join(','), 'Description_rapide_projet', 'le défaut affiché n\'est pas une saisie : rien n\'est écrit pour lui');
    });

    it('convention déjà cochée, montant saisi : le modifier écrit ce montant et lui seul (la saisie compte)', async function () {
      const tables = await loadFixtureState();
      const record = { ...tables.Projets.find(p => p.Acronyme === 'CONVENTIX'), c2026_M10_Fonctionnement: 54000, Convention_montant_partenaire_1: 30000, Convention_montant_partenaire_2: 24000 };
      window.ProjectModal.open(record);
      typeIn(field('Convention_montant_partenaire_1'), '35000');
      await save();
      assertEqual(writtenColumns().join(','), 'Convention_montant_partenaire_1', 'le partenaire 2, non touché, reste tel quel');
      assertEqual(updates()[0].fields.Convention_montant_partenaire_1, 35000);
    });

    it('cocher la convention (projet qui n\'en avait pas) écrit la case ET les montants affichés ; la décocher n\'efface rien', async function () {
      const tables = await loadFixtureState();
      const record = tables.Projets.find(p => p.Acronyme === 'INNOVX'); // budget 1 000 €, sans convention
      window.ProjectModal.open(record);
      const box = field('Convention_de_reversement');
      box.checked = true; fire(box, 'change');
      document.getElementById('cp-convention-7030-notice')?.classList.add('cp-hidden');
      const shown = Number(field('Convention_montant_partenaire_1').value);
      assertTrue(shown > 0, 'le montant du partenaire 1 s\'affiche à la case cochée');
      await save();
      assertEqual(updates()[0].fields.Convention_de_reversement, true, 'la case est écrite');
      assertEqual(updates()[0].fields.Convention_montant_partenaire_1, shown, 'le montant écrit est celui que la personne voit');
      // Décochée : seule la case part, les montants déjà enregistrés restent.
      window.__TEST_CALLS__.length = 0;
      const withAmounts = { ...tables.Projets.find(p => p.Acronyme === 'CONVENTIX'), Convention_montant_partenaire_1: 30000 };
      window.ProjectModal.open(withAmounts);
      const off = field('Convention_de_reversement'); off.checked = false; fire(off, 'change');
      await save();
      assertEqual(writtenColumns().join(','), 'Convention_de_reversement', 'décocher n\'écrit que la case');
    });

    it('création : sans convention aucun montant de partenaire n\'est envoyé ; avec convention, il l\'est', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      await fillMinimalCreation();
      assertEqual(field('Convention_de_reversement').checked, false, 'pas de convention');
      assertTrue(Number(field('Convention_montant_partenaire_1').value) > 0, 'le défaut s\'affiche pourtant (total du budget)');
      await save();
      assertEqual(adds().length, 1, 'le projet est créé');
      CONVENTION_AMOUNTS.forEach(column => assertTrue(!adds()[0].fields[column], `${column} : aucun montant sans convention`));

      window.__TEST_CALLS__.length = 0;
      window.ProjectModal.open();
      await fillMinimalCreation();
      const box = field('Convention_de_reversement'); box.checked = true; fire(box, 'change');
      document.getElementById('cp-convention-7030-notice')?.classList.add('cp-hidden');
      pickRef('Partenaire_s_convention_reversement', 'UBX', 'UBX');
      await save();
      assertEqual(adds().length, 1, 'le projet est créé avec sa convention : ' + modalEl().querySelector('#cp-project-error').textContent);
      assertEqual(adds()[0].fields.Convention_de_reversement, true);
      assertEqual(adds()[0].fields.Convention_montant_partenaire_1, 1000, 'avec convention, le montant affiché est écrit');
    });
  });

  function pickRef(key, query, matchText) {
    const input = modalEl().querySelector(`[data-ref="${key}"]`);
    setValue(input, query); fire(input, 'input');
    const button = Array.from(input.parentElement.querySelector('.cp-ref-list').querySelectorAll('button')).find(b => b.textContent === matchText);
    assertTrue(!!button, `aucune option « ${matchText} » pour ${key}`);
    button.click();
  }

  // Création complète, sans convention (mêmes champs obligatoires que suite-project-modal.js).
  async function fillMinimalCreation() {
    pickRef('Programme', 'Programme A', 'Programme A');
    setValue(field('Projet'), 'Mon nouveau projet'); setValue(field('Acronyme'), 'MNP');
    setValue(field('Description_rapide_projet'), 'Description du projet de test');
    pickRef('Porteur_1', 'Alice', 'Alice Martin');
    pickRef('VP_porteur_signataire_notif', 'Bob', 'Bob Durand');
    pickRef('Accompagnateur', 'Bob', 'Bob Durand');
    pickRef('Instance_ratachee', 'Comité', 'Comité innovation#3 - 2026-03-15');
    setValue(field('Date_limite_financement'), '2027-01-15');
    modalEl().querySelector('.cp-chip-row [data-value="Creation de ligne"]').click();
    typeIn(modalEl().querySelector('[data-fin="c2026_M10_Fonctionnement"]'), '1000');
  }
})();
