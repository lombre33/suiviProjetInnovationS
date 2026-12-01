/**
 * Non-regression suite : compléments de la modale projet (js/components/project-modal.js) sur les deux règles de la
 * convention de reversement livrées les 02 et 03/11/2026 — garde-fou « le Fonctionnement doit couvrir le montant
 * reversé » (bloquant) et rappel versement 70 % / 30 % au-delà de 20 000 € (non bloquant). suite-project-modal.js couvre
 * les cas principaux ; ici les bornes et les cas limites : seuil strictement dépassé, remise à zéro en décochant, case
 * décochée, Fonctionnement cumulé sur plusieurs années, montants dans le message.
 */
(function () {
  'use strict';

  const modalEl = () => document.getElementById('cp-project-modal');
  const refInput = key => modalEl().querySelector(`[data-ref="${key}"]`);
  function pickRef(key, query, matchText) {
    const input = refInput(key);
    setValue(input, query);
    fire(input, 'input');
    const button = Array.from(input.parentElement.querySelector('.cp-ref-list').querySelectorAll('button')).find(b => b.textContent === matchText);
    assertTrue(!!button, `aucune option "${matchText}" pour ${key}`);
    button.click();
  }
  async function loadFixtureState() {
    const tables = await window.CoreGrist.loadAllTables();
    Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
    return tables;
  }
  // Même base que suite-project-modal.js : tous les champs obligatoires, Fonctionnement 2026 = 1 000 €.
  async function fillMinimalValidProject() {
    window.ProjectModal.open();
    pickRef('Programme', 'Programme A', 'Programme A');
    setValue(modalEl().querySelector('#cp-Projet'), 'Mon nouveau projet');
    setValue(modalEl().querySelector('#cp-Acronyme'), 'MNP');
    pickRef('Porteur_1', 'Alice', 'Alice Martin');
    pickRef('VP_porteur_signataire_notif', 'Bob', 'Bob Durand');
    pickRef('Accompagnateur', 'Bob', 'Bob Durand');
    pickRef('Instance_ratachee', 'Comité', 'Comité innovation#3 - 2026-03-15');
    setValue(modalEl().querySelector('#cp-Date_limite_financement'), '2027-01-15');
    modalEl().querySelector('.cp-chip-row [data-value="Creation de ligne"]').click();
    setFin('c2026_M10_Fonctionnement', '1000');
  }
  function setFin(key, value) {
    const input = modalEl().querySelector(`[data-fin="${key}"]`);
    setValue(input, value);
    fire(input, 'input');
  }
  function setPartners(p1, p2) {
    const a = modalEl().querySelector('#cp-Convention_montant_partenaire_1');
    const b = modalEl().querySelector('#cp-Convention_montant_partenaire_2');
    setValue(a, String(p1)); fire(a, 'input');
    setValue(b, String(p2)); fire(b, 'input');
  }
  function addPartner() {
    const partner = refInput('Partenaire_s_convention_reversement');
    fire(partner, 'focus');
    partner.parentElement.querySelector('.cp-ref-list button').click();
  }
  // Cocher la convention exige aussi la description du projet à la création (01/12/2026) : on la renseigne pour que ces tests restent sur leur sujet.
  function setConvention(checked) {
    const checkbox = modalEl().querySelector('#cp-Convention_de_reversement');
    checkbox.checked = checked;
    fire(checkbox, 'change');
    if (checked) setValue(modalEl().querySelector('#cp-Description_rapide_projet'), 'Description du projet de test');
  }
  const save = () => modalEl().querySelector('[data-cp-save]').onclick();
  const errorText = () => modalEl().querySelector('#cp-project-error').textContent;
  const notice7030 = () => document.getElementById('cp-convention-7030-notice');
  const projectWrites = () => window.__TEST_CALLS__.filter(c => c.table === 'Projets' && (c.type === 'AddRecord' || c.type === 'UpdateRecord'));

  describe('Modale Projet — rappel 70/30 : bornes du seuil de 20 000 €', function () {
    it('le seuil est strictement dépassé : 20 000 € pile ne déclenche rien, 20 001 € oui (somme des deux partenaires)', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      setConvention(true);
      setPartners(20000, 0);
      assertTrue(notice7030().classList.contains('cp-hidden'), '20 000 € : pas de pop-up');
      setPartners(20000, 1);
      assertFalse(notice7030().classList.contains('cp-hidden'), '20 001 € : pop-up');
    });

    it('la somme des deux partenaires compte, pas chaque montant : 10 000 + 10 001 dépasse le seuil', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      setConvention(true);
      setPartners(10000, 10000);
      assertTrue(notice7030().classList.contains('cp-hidden'), '2 × 10 000 € = 20 000 €');
      setPartners(10000, 10001);
      assertFalse(notice7030().classList.contains('cp-hidden'), 'dès 20 001 €');
    });

    it('décocher la case rend la pop-up à nouveau possible : la recocher au-dessus du seuil la rouvre', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      setConvention(true);
      setPartners(15000, 10000);
      assertFalse(notice7030().classList.contains('cp-hidden'));
      notice7030().querySelector('[data-cp-convention-7030-close]').click();
      assertTrue(notice7030().classList.contains('cp-hidden'), 'fermée');

      setConvention(false);
      assertTrue(notice7030().classList.contains('cp-hidden'), 'case décochée : rien');
      setConvention(true);
      assertFalse(notice7030().classList.contains('cp-hidden'), 'recochée avec 25 000 € : la pop-up revient');
    });

    it('case décochée, un montant élevé ne déclenche jamais la pop-up', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      setPartners(30000, 30000);
      setFin('c2026_M20_Investissement', '50000');
      assertTrue(notice7030().classList.contains('cp-hidden'));
    });

    it('rouvrir la modale sur un autre projet repart de zéro : la pop-up fermée d\'un projet n\'empêche pas celle du suivant', async function () {
      const tables = await loadFixtureState();
      await fillMinimalValidProject();
      setConvention(true);
      setPartners(25000, 0);
      assertFalse(notice7030().classList.contains('cp-hidden'));
      window.ProjectModal.open(tables.Projets.find(p => p.Acronyme === 'CONVENTIX'));
      assertTrue(notice7030().classList.contains('cp-hidden'), 'la pop-up du projet précédent est fermée à l\'ouverture');
      setConvention(false);
      setConvention(true);
      setPartners(25000, 0);
      assertFalse(notice7030().classList.contains('cp-hidden'), 'et peut se rouvrir pour ce projet-ci');
    });
  });

  describe('Modale Projet — garde-fou Fonctionnement : cas limites', function () {
    it('case « Convention de reversement » décochée : aucun contrôle, même avec des montants partenaires supérieurs au Fonctionnement', async function () {
      await loadFixtureState();
      await fillMinimalValidProject(); // Fonctionnement 1 000 €
      setPartners(5000, 5000);
      assertEqual(modalEl().querySelector('#cp-Convention_de_reversement').checked, false);
      await save();
      assertEqual(errorText(), '', 'aucun message');
      assertEqual(projectWrites().length, 1, 'le projet est enregistré');
    });

    it('le Fonctionnement est cumulé sur toutes les années : 1 000 € + 500 € couvrent 1 500 €, pas 1 500,01 €', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      setFin('c2027_M10_Fonctionnement', '500'); // Fonctionnement : 1 000 (2026) + 500 (2027)
      setConvention(true);
      addPartner();
      setPartners(1000, 500.01);
      await save();
      assertIncludes(errorText(), 'Fonctionnement', 'bloqué à 1 500,01 €');
      assertEqual(projectWrites().length, 0);
      setPartners(1000, 500);
      await save();
      assertEqual(projectWrites().length, 1, 'passe à 1 500 € pile');
    });

    it('l\'Investissement et le Personnel ne comptent jamais pour couvrir la convention', async function () {
      await loadFixtureState();
      await fillMinimalValidProject(); // Fonctionnement 1 000 €
      setFin('c2026_M20_Investissement', '9000');
      setFin('c2026_M30_Personnel', '9000');
      setConvention(true);
      addPartner();
      setPartners(1001, 0);
      await save();
      assertIncludes(errorText(), 'Fonctionnement');
      assertEqual(projectWrites().length, 0, 'bloqué malgré 19 000 € d\'Investissement et de Personnel');
    });

    it('le message cite les deux montants (budget de Fonctionnement et convention) en euros lisibles', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      setConvention(true);
      addPartner();
      setPartners(1200, 300);
      await save();
      assertIncludes(errorText(), '1 000 €', 'le budget de Fonctionnement');
      assertIncludes(errorText(), '1 500 €', 'le montant de la convention');
      assertEqual(modalEl().dataset.activeTab, 'budget', 'la modale ouvre l\'onglet Budget');
    });

    it('corriger le budget lève le blocage : le message précédent n\'empêche pas l\'enregistrement suivant', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      setConvention(true);
      addPartner();
      setPartners(1200, 300);
      await save();
      assertIncludes(errorText(), 'Fonctionnement');
      setFin('c2026_M10_Fonctionnement', '1500');
      await save();
      assertEqual(projectWrites().length, 1, 'enregistré après correction');
      assertTrue(modalEl().classList.contains('cp-hidden'), 'la modale se referme');
    });
  });

  // Demande d'Antoine du 01/12/2026 : « si Convention de reversement est cliqué, afficher le statut de description du projet de manière obligatoire »
  // (colonne `Description_rapide_projet`, choisie par Antoine sur la carte de décision). Affichée seulement convention cochée, exigée à la création
  // seulement (comme les autres champs obligatoires : une fiche ancienne reste modifiable), écrite par la modale (donc dans MODAL_FIELDS).
  describe('Modale Projet — description du projet exigée quand « Convention de reversement » est cochée (01/12/2026)', function () {
    const tick = checked => {
      const checkbox = modalEl().querySelector('#cp-Convention_de_reversement');
      checkbox.checked = checked;
      fire(checkbox, 'change');
    };
    const descriptionInput = () => modalEl().querySelector('#cp-Description_rapide_projet');
    const descriptionWrap = () => document.getElementById('cp-description-wrap');
    const writtenFields = () => projectWrites()[0].fields;

    it('le champ n\'apparaît que lorsque la case est cochée, et disparaît quand on la décoche (aucune hauteur prise sans convention)', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      assertTrue(descriptionWrap().classList.contains('cp-hidden'), 'masqué à l\'ouverture d\'une création : case décochée');
      tick(true);
      assertFalse(descriptionWrap().classList.contains('cp-hidden'), 'affiché dès que la case est cochée');
      assertIncludes(descriptionWrap().querySelector('label').textContent, 'Description du projet *', 'le libellé porte l\'astérisque des champs obligatoires');
      tick(false);
      assertTrue(descriptionWrap().classList.contains('cp-hidden'), 'masqué de nouveau quand on décoche');
    });

    it('création avec la convention cochée et sans description : refusée, message « Description du projet », onglet Convention, aucun appel Grist', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      tick(true);
      addPartner();
      setPartners(1000, 0);
      assertEqual(descriptionInput().value, '', 'vide par défaut');
      await save();
      assertIncludes(errorText(), 'Description du projet');
      assertTrue(!errorText().includes('Partenaire') && !errorText().includes('Montant'), 'seule la description manque : partenaires et montant sont remplis');
      assertEqual(modalEl().dataset.activeTab, 'conventions', 'la modale ouvre l\'onglet Convention, où le champ est visible');
      assertFalse(descriptionWrap().classList.contains('cp-hidden'), 'le champ manquant est affiché');
      assertEqual(projectWrites().length, 0, 'aucun appel Grist');
    });

    it('une description faite seulement d\'espaces compte comme vide', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      tick(true);
      addPartner();
      setPartners(1000, 0);
      setValue(descriptionInput(), '   \n  ');
      await save();
      assertIncludes(errorText(), 'Description du projet');
      assertEqual(projectWrites().length, 0);
    });

    it('avec la description renseignée la création passe, et le texte est écrit dans Projets.Description_rapide_projet', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      tick(true);
      addPartner();
      setPartners(1000, 0);
      setValue(descriptionInput(), 'Déploiement d\'un outil de suivi pour les laboratoires.');
      await save();
      assertEqual(errorText(), '');
      assertEqual(projectWrites().length, 1, 'projet créé');
      assertEqual(writtenFields().Description_rapide_projet, 'Déploiement d\'un outil de suivi pour les laboratoires.');
    });

    it('case décochée : la description n\'est pas exigée (création possible sans) et le message ne la cite pas', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      await save();
      assertEqual(errorText(), '');
      assertEqual(projectWrites().length, 1, 'création sans convention ni description');
      assertEqual(writtenFields().Description_rapide_projet, '', 'écrite vide, sans effet');
    });

    it('cocher puis décocher la case : la description n\'est plus exigée', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      tick(true);
      tick(false);
      await save();
      assertEqual(projectWrites().length, 1);
    });

    it('en édition d\'une fiche à convention sans description : jamais bloquant, mais le bandeau orange la liste ; la description saisie est écrite', async function () {
      const tables = await loadFixtureState();
      const record = tables.Projets.find(p => p.Acronyme === 'CONVENTIX'); // Convention_de_reversement déjà activée, description vide dans la fixture
      window.ProjectModal.open(record);
      assertFalse(descriptionWrap().classList.contains('cp-hidden'), 'affiché à l\'ouverture : la convention est déjà active');
      assertEqual(descriptionInput().value, '', 'reprend la valeur de la fiche');
      setValue(descriptionInput(), 'Texte saisi en édition');
      await save();
      assertEqual(projectWrites().length, 1, 'l\'édition n\'est pas bloquée par la description');
      assertEqual(writtenFields().Description_rapide_projet, 'Texte saisi en édition');
    });

    it('en édition : le bandeau orange liste la description manquante d\'une fiche à convention, sans rien bloquer', async function () {
      const tables = await loadFixtureState();
      const record = tables.Projets.find(p => p.Acronyme === 'CONVENTIX');
      window.ProjectModal.open(record);
      await save();
      assertIncludes(modalEl().querySelector('#cp-project-warning').textContent, 'Description du projet');
      assertEqual(projectWrites().length, 1, 'le bandeau est informatif');
    });

    it('la description d\'une fiche existante est reprise telle quelle (même masquée, case décochée) et réécrite sans changement', async function () {
      const tables = await loadFixtureState();
      const record = tables.Projets.find(p => p.Acronyme === 'INNOVX');
      record.Description_rapide_projet = 'Description déjà saisie dans Grist';
      window.ProjectModal.open(record);
      assertTrue(descriptionWrap().classList.contains('cp-hidden'), 'convention non activée : champ masqué');
      assertEqual(descriptionInput().value, 'Description déjà saisie dans Grist');
      await save();
      assertEqual(writtenFields().Description_rapide_projet, 'Description déjà saisie dans Grist', 'le texte masqué n\'est jamais effacé à l\'enregistrement');
    });

    it('rouvrir la modale sur un autre projet recalcule l\'affichage du champ', async function () {
      const tables = await loadFixtureState();
      window.ProjectModal.open(tables.Projets.find(p => p.Acronyme === 'CONVENTIX'));
      assertFalse(descriptionWrap().classList.contains('cp-hidden'));
      window.ProjectModal.open(tables.Projets.find(p => p.Acronyme === 'INNOVX'));
      assertTrue(descriptionWrap().classList.contains('cp-hidden'), 'INNOVX n\'a pas de convention : le champ du projet précédent ne reste pas affiché');
    });
  });
})();
