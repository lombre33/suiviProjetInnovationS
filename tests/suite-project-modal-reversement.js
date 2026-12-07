/**
 * Non-regression suite : reversement par OPE dans la modale projet (demande d'Antoine du 07/12/2026).
 *
 * Onglet « Budget et OPE » : sous « Installée chez » de chaque OPE, un bandeau dit à qui l'OPE est reversée et quelle part de son montant (seulement avec une convention de reversement).
 * Onglet « Convention » : sous chaque montant de partenaire, les OPE qui lui reviennent (seulement dès deux OPE). Une colonne par OPE dans Projets
 * (`Partenaire_s_reversement_OPE`, `_2`…, RefList → Etablissements) est créée par le widget au premier enregistrement qui affecte un partenaire.
 * Le calcul lui-même est testé dans suite-ope-reversement.js ; ici, ce que l'utilisateur voit et ce qui part dans Grist.
 */
(function () {
  'use strict';

  const RV = () => window.OpeReversement;
  const modalEl = () => document.getElementById('cp-project-modal');
  const refInput = key => modalEl().querySelector(`[data-ref="${key}"]`);
  const card = rank => modalEl().querySelector(`.cp-ope[data-ope-rank="${rank}"]`);
  const calls = type => window.__TEST_CALLS__.filter(call => call.type === type);
  const flat = text => text.replace(/[\s  ]+/g, ' ').trim();
  const strip = rank => modalEl().querySelector(`.cp-rv-slot[data-rv="${rank}"]`) || card(rank).querySelector('.cp-rv-slot');
  const stripText = rank => flat(strip(rank).textContent);
  const assignSlot = index => modalEl().querySelectorAll('#cp-Convention_montant_partenaire_1, #cp-Convention_montant_partenaire_2')[index].closest('.cp-field').querySelector('.cp-assign');
  const amountLabel = index => modalEl().querySelector(`#cp-Convention_montant_partenaire_${index}`).closest('.cp-field').querySelector('label').textContent;
  const reversementColumns = () => calls('AddColumn').filter(call => call.colId.indexOf('Partenaire_s_reversement_OPE') === 0);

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
  const setFin = (column, value) => {
    const input = modalEl().querySelector(`[data-fin="${column}"]`);
    assertTrue(!!input, `champ de montant ${column} introuvable`);
    setValue(input, String(value));
    fire(input, 'input');
  };
  const addOpe = () => { modalEl().querySelector('[data-ope-add]').click(); };
  const chip = (rank, value) => card(rank).querySelector(`.cp-chip-row [data-value="${value}"]`);
  const setAmount = (index, value) => { const input = modalEl().querySelector(`#cp-Convention_montant_partenaire_${index}`); setValue(input, String(value)); fire(input, 'input'); };
  const addPartner = name => pickRef('Partenaire_s_convention_reversement', name, name);
  const assign = (index, rank) => assignSlot(index).querySelector(`[data-assign-rank="${rank}"]`).click();
  const tickConvention = on => {
    const checkbox = modalEl().querySelector('#cp-Convention_de_reversement');
    checkbox.checked = on;
    fire(checkbox, 'change');
    ['cp-convention-notice', 'cp-convention-7030-notice'].forEach(id => document.getElementById(id)?.classList.add('cp-hidden'));
  };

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
    chip(1, 'Creation de ligne').click();
    setFin('c2026_M10_Fonctionnement', '1000');
  }
  // Un projet à 2 OPE avec convention, comme l'utilisateur le saisit : OPE 1 = 600 € de Fonctionnement, OPE 2 = 400 €, partenaire UBX pour 500 €.
  async function twoOpesWithPartner() {
    await loadFixtureState();
    await fillMinimalValidProject();
    setFin('c2026_M10_Fonctionnement', 600);
    addOpe();
    setFin('c2026_M10_Fonctionnement_2', 400);
    tickConvention(true);
    addPartner('UBX');
    setAmount(1, 500);
  }
  // Ajoute à Projets (magasin du mock) les colonnes des OPE 2 à `upTo` et, si demandé, celles du reversement, puis remplit la ligne `id`.
  async function giveProject(id, upTo, values, withReversementColumns) {
    const table = await window.grist.docApi.fetchTable('Projets');
    const at = table.id.indexOf(id);
    for (let rank = 2; rank <= upTo; rank += 1) {
      window.CoreOpes.createdColumnsOf(rank).forEach(col => { table[col] = table.id.map(() => (col.startsWith('Ligne_OPE') ? ['L'] : (/^c\d{4}_/.test(col) ? 0 : ''))); });
    }
    if (withReversementColumns) RV().columns(upTo).forEach(col => { table[col] = table.id.map(() => ['L']); });
    Object.entries(values || {}).forEach(([col, value]) => { table[col][at] = value; });
    window.__mockSetTable('Projets', table);
  }
  const projectRecord = id => window.CoreState.getTable('Projets').find(p => p.id === id);

  // ===========================================================================================================
  describe('Reversement par OPE — bandeau sous « Installée chez » (modale projet)', function () {
    it('sans convention de reversement : aucun bandeau, aucune affectation, libellés d\'origine', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      addOpe();
      [1, 2].forEach(rank => assertTrue(strip(rank).hidden, `OPE ${rank} : pas de bandeau sans convention`));
      assertTrue(assignSlot(0).hidden, 'rien à affecter sans convention');
      assertEqual(amountLabel(1), 'Montant partenaire 1');
    });

    it('le bandeau est la dernière ligne de la carte, juste sous « Installée chez », et reste dans la carte', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      tickConvention(true);
      const installe = card(1).querySelector('#cp-Ligne_OPE_installe_chez, [data-installe]') || card(1).querySelector('.cp-full');
      assertTrue(!!installe, 'repère « Installée chez » trouvé');
      const slot = strip(1);
      assertFalse(slot.hidden);
      assertTrue(card(1).contains(slot));
      const fields = Array.from(slot.parentElement.children);
      const before = fields[fields.indexOf(slot) - 1];
      assertIncludes(flat(before.textContent), 'Installée chez', 'le bandeau suit « Installée chez »');
    });

    it('convention cochée sans partenaire : bandeau orange « Aucun partenaire » avec « Choisir », qui ouvre l\'onglet Convention sur le champ des partenaires', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      tickConvention(true);
      assertTrue(strip(1).classList.contains('is-issue'), 'orange = souci');
      assertIncludes(stripText(1), 'Aucun partenaire');
      const go = strip(1).querySelector('[data-rv-go="partners"]');
      assertEqual(go.textContent, 'Choisir');
      go.click();
      assertEqual(modalEl().dataset.activeTab, 'conventions');
      assertTrue(modalEl().querySelector('[data-ref-chips="Partenaire_s_convention_reversement"]').classList.contains('cp-flash'), 'le champ clignote un instant');
    });

    it('une seule OPE : tous les partenaires de la convention en relèvent, sans rien affecter, avec leur montant et le % de l\'OPE', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      setFin('c2026_M10_Fonctionnement', 1000);
      tickConvention(true);
      addPartner('UBX');
      setAmount(1, 600);
      assertFalse(strip(1).classList.contains('is-issue'));
      assertIncludes(stripText(1), 'Reversée à');
      assertIncludes(stripText(1), 'UBX');
      assertIncludes(stripText(1), '600');
      assertIncludes(stripText(1), '60 %');
      assertTrue(assignSlot(0).hidden, 'avec une seule OPE, rien à affecter');
    });

    it('le % et le montant suivent la saisie (budget de l\'OPE, montant du partenaire)', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      setFin('c2026_M10_Fonctionnement', 1000);
      tickConvention(true);
      addPartner('UBX');
      setAmount(1, 600);
      assertIncludes(stripText(1), '60 %');
      setAmount(1, 250);
      assertIncludes(stripText(1), '25 %');
      setFin('c2027_M20_Investissement', 1000); // l'OPE vaut maintenant 2 000 € (toutes natures, toutes années)
      assertIncludes(stripText(1), '13 %', '250 ÷ 2 000 = 12,5 % arrondi');
    });

    it('un partenaire à qui on reverse plus que l\'OPE ne vaut : bandeau orange « dépasse l\'OPE »', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      setFin('c2026_M10_Fonctionnement', 1000);
      tickConvention(true);
      addPartner('UBX');
      setAmount(1, 1500);
      assertTrue(strip(1).classList.contains('is-issue'));
      assertIncludes(stripText(1), 'dépasse l’OPE');
      assertIncludes(stripText(1), '150 %');
    });

    it('le nom complet du partenaire est dans l\'infobulle, l\'acronyme dans le bandeau ; un nom très long ne fait pas déborder le bandeau', async function () {
      await loadFixtureState();
      const etab = window.CoreState.getTable('Etablissements').find(row => row.id === 1);
      etab.Acronyme = 'UNIVERSITE-DE-BORDEAUX-MONTAIGNE-ET-PARTENAIRES-ASSOCIES-DU-GRAND-SUD-OUEST';
      await fillMinimalValidProject();
      tickConvention(true);
      addPartner(etab.Acronyme);
      setAmount(1, 600);
      const chipEl = strip(1).querySelector('.cp-rv-chip');
      assertIncludes(chipEl.title, 'Université de Bordeaux');
      assertTrue(strip(1).scrollWidth <= strip(1).clientWidth + 1, `le bandeau déborde : ${strip(1).scrollWidth} > ${strip(1).clientWidth}`);
      assertTrue(card(1).scrollWidth <= card(1).clientWidth + 1, 'la carte ne déborde pas');
    });

    it('bulle d\'aide « ? » sur « Reversée à » : la description de la colonne, sinon celle du widget', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      tickConvention(true);
      const icon = strip(1).querySelector('.help-icon');
      assertTrue(!!icon, 'icône « ? »');
      assertEqual(icon.dataset.helpText, RV().HELP);
    });
  });

  // ===========================================================================================================
  describe('Reversement par OPE — affectation dans l\'onglet Convention (dès deux OPE)', function () {
    it('deux OPE, partenaire non affecté : bandeaux orange « Affecter », puces orange « À affecter » dans l\'onglet Convention, montant nommé par son partenaire', async function () {
      await twoOpesWithPartner();
      [1, 2].forEach(rank => {
        assertTrue(strip(rank).classList.contains('is-issue'), `OPE ${rank} orange`);
        assertIncludes(stripText(rank), 'Partenaire à affecter');
        assertEqual(strip(rank).querySelector('[data-rv-go]').textContent, 'Affecter');
      });
      assertFalse(assignSlot(0).hidden);
      assertTrue(assignSlot(0).classList.contains('is-issue'));
      assertIncludes(flat(assignSlot(0).textContent), 'À affecter');
      assertEqual(amountLabel(1), 'Montant partenaire 1 · UBX', 'le partenaire est nommé (la position 1 / 2 ne le disait pas)');
      assertEqual(assignSlot(0).querySelectorAll('[data-assign-rank]').length, 2, 'une puce par OPE');
      assertTrue(assignSlot(1).hidden, 'pas de partenaire 2 : rien à affecter');
    });

    it('« Affecter » ouvre l\'onglet Convention sur les puces à régler', async function () {
      await twoOpesWithPartner();
      strip(1).querySelector('[data-rv-go="assign"]').click();
      assertEqual(modalEl().dataset.activeTab, 'conventions');
      assertTrue(assignSlot(0).classList.contains('cp-flash'));
    });

    it('affecter UBX à l\'OPE 1 : son bandeau montre UBX, 500 € et 83 % ; l\'OPE 2 ne reçoit rien ; plus rien d\'orange', async function () {
      await twoOpesWithPartner();
      assign(0, 1);
      assertFalse(strip(1).classList.contains('is-issue'));
      assertIncludes(stripText(1), 'UBX');
      assertIncludes(stripText(1), '500');
      assertIncludes(stripText(1), '83 %', '500 ÷ 600');
      assertIncludes(stripText(2), 'Rien reversé depuis cette OPE');
      assertFalse(strip(2).classList.contains('is-issue'), 'un partenaire affecté ailleurs n\'est pas un souci pour l\'OPE 2');
      assertFalse(assignSlot(0).classList.contains('is-issue'));
      assertEqual(assignSlot(0).querySelector('[data-assign-rank="1"]').getAttribute('aria-pressed'), 'true');
      assertEqual(assignSlot(0).querySelector('[data-assign-rank="2"]').getAttribute('aria-pressed'), 'false');
    });

    it('cliquer une seconde fois sur la puce retire l\'affectation', async function () {
      await twoOpesWithPartner();
      assign(0, 1);
      assign(0, 1);
      assertTrue(assignSlot(0).classList.contains('is-issue'));
      assertIncludes(stripText(1), 'Partenaire à affecter');
    });

    it('un partenaire sur deux OPE : son montant est réparti au prorata du Fonctionnement, signalé par « ≈ »', async function () {
      await twoOpesWithPartner(); // Fonctionnement 600 + 400 = 1 000 ; UBX = 500 €
      assign(0, 1);
      assign(0, 2);
      assertIncludes(stripText(1), '≈');
      assertIncludes(stripText(1), '300', '500 × 600 ÷ 1 000');
      assertIncludes(stripText(2), '200', '500 × 400 ÷ 1 000');
      assertIncludes(stripText(1), '50 %', '300 ÷ 600');
      assertIncludes(stripText(2), '50 %', '200 ÷ 400');
    });

    it('deux partenaires : chacun a ses OPE, nommé dans le libellé de son montant', async function () {
      await twoOpesWithPartner();
      addPartner('CNRS');
      setAmount(2, 300);
      assertEqual(amountLabel(2), 'Montant partenaire 2 · CNRS');
      assign(0, 1);
      assign(1, 2);
      assertIncludes(stripText(1), 'UBX');
      assertFalse(stripText(1).includes('CNRS'));
      assertIncludes(stripText(2), 'CNRS');
      assertIncludes(stripText(2), '75 %', '300 ÷ 400');
    });

    it('retirer un partenaire de la convention le retire de ses OPE et des bandeaux', async function () {
      await twoOpesWithPartner();
      addPartner('CNRS');
      setAmount(2, 300);
      assign(0, 1);
      assign(1, 2);
      modalEl().querySelector('[data-ref-chips="Partenaire_s_convention_reversement"] [data-remove="1"]').click();
      assertFalse(stripText(1).includes('UBX'));
      // CNRS est devenu le partenaire 1 : plus d'OPE, à affecter de nouveau.
      assertEqual(amountLabel(1), 'Montant partenaire 1 · CNRS');
      assertIncludes(stripText(2), 'CNRS');
    });

    it('retirer l\'OPE 2 : le partenaire affecté à l\'OPE 3 passe à l\'OPE 2 avec ses montants, sans être perdu', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      setFin('c2026_M10_Fonctionnement', 600);
      addOpe();
      setFin('c2026_M10_Fonctionnement_2', 100);
      addOpe();
      setFin('c2026_M10_Fonctionnement_3', 400);
      tickConvention(true);
      addPartner('UBX');
      setAmount(1, 200);
      assign(0, 3);
      assertIncludes(stripText(3), '50 %', '200 ÷ 400');
      card(2).querySelector('.cp-ope-del').click();
      const confirm = card(2).querySelector('[data-ope-confirm-go]');
      if (confirm) confirm.click();
      assertEqual(modalEl().querySelectorAll('.cp-ope').length, 2);
      assertIncludes(stripText(2), 'UBX', 'l\'ancienne OPE 3 est devenue l\'OPE 2 et garde son partenaire');
      assertIncludes(stripText(2), '50 %');
      assertEqual(assignSlot(0).querySelectorAll('[data-assign-rank]').length, 2);
      assertEqual(assignSlot(0).querySelector('[data-assign-rank="2"]').getAttribute('aria-pressed'), 'true');
    });

    it('bulle d\'aide « ? » sur « OPE concernée(s) »', async function () {
      await twoOpesWithPartner();
      assertEqual(assignSlot(0).querySelector('.help-icon').dataset.helpText, RV().HELP);
    });

    it('décocher la convention cache les bandeaux et les affectations, mais garde ce qui a été choisi si on la recoche', async function () {
      await twoOpesWithPartner();
      assign(0, 1);
      tickConvention(false);
      assertTrue(strip(1).hidden);
      tickConvention(true);
      assertIncludes(stripText(1), 'UBX');
    });
  });

  // ===========================================================================================================
  describe('Reversement par OPE — enregistrement et colonnes créées par le widget', function () {
    it('projet à une seule OPE : aucune colonne créée, rien écrit (comportement d\'avant inchangé)', async function () {
      await loadFixtureState();
      await fillMinimalValidProject();
      tickConvention(true);
      addPartner('UBX');
      setAmount(1, 500);
      await modalEl().querySelector('[data-cp-save]').onclick();
      assertEqual(modalEl().querySelector('#cp-project-error').textContent, '');
      assertEqual(reversementColumns().length, 0);
      const fields = calls('AddRecord')[0].fields;
      assertEqual(Object.keys(fields).filter(key => key.indexOf('Partenaire_s_reversement_OPE') === 0).length, 0);
    });

    it('sans convention de reversement : jamais de colonne ni d\'écriture, même avec des affectations faites puis la convention décochée', async function () {
      await twoOpesWithPartner();
      assign(0, 1);
      tickConvention(false);
      await modalEl().querySelector('[data-cp-save]').onclick();
      assertEqual(reversementColumns().length, 0);
    });

    it('deux OPE avec un partenaire affecté : les colonnes sont créées AVANT l\'ajout (RefList → Etablissements, colonne affichée Acronyme, bulle), puis les identifiants partent dans chaque colonne', async function () {
      await twoOpesWithPartner();
      assign(0, 2);
      const defs = [];
      const ensure = window.CoreGrist.ensureColumns;
      window.CoreGrist.ensureColumns = async (table, columns) => { defs.push(...columns.map(col => Object.assign({ table }, col))); return ensure.call(window.CoreGrist, table, columns); };
      try {
        await modalEl().querySelector('[data-cp-save]').onclick();
      } finally {
        window.CoreGrist.ensureColumns = ensure;
      }
      assertEqual(modalEl().querySelector('#cp-project-error').textContent, '');
      assertDeepEqual(reversementColumns().map(call => call.colId), ['Partenaire_s_reversement_OPE', 'Partenaire_s_reversement_OPE_2']);
      const wanted = defs.filter(def => def.id.indexOf('Partenaire_s_reversement_OPE') === 0);
      assertEqual(wanted.length, 2);
      wanted.forEach(def => {
        assertEqual(def.table, 'Projets');
        assertEqual(def.type, 'RefList:Etablissements', 'une référence, jamais du texte');
        assertEqual(def.isFormula, false, 'jamais une colonne calculée : le widget l\'écrit');
        assertDeepEqual(def.display, { column: 'Acronyme' }, 'sans colonne affichée, Grist montrerait des numéros de ligne');
        assertEqual(def.description, RV().HELP, 'Description pour la bulle d\'aide');
      });
      reversementColumns().forEach(call => assertEqual(call.colInfo.type, 'RefList:Etablissements'));
      const order = window.__TEST_CALLS__.map(call => call.type);
      assertTrue(order.lastIndexOf('AddColumn') < order.indexOf('AddRecord'), 'colonnes créées avant l\'enregistrement du projet');
      const fields = calls('AddRecord')[0].fields;
      assertDeepEqual(fields.Partenaire_s_reversement_OPE, ['L'], 'OPE 1 : aucun partenaire');
      assertDeepEqual(fields.Partenaire_s_reversement_OPE_2, ['L', 1], 'OPE 2 : UBX');
    });

    it('seuls les partenaires encore dans la convention sont écrits', async function () {
      await twoOpesWithPartner();
      addPartner('CNRS');
      assign(0, 1);
      assign(1, 1);
      modalEl().querySelector('[data-ref-chips="Partenaire_s_convention_reversement"] [data-remove="2"]').click();
      await modalEl().querySelector('[data-cp-save]').onclick();
      assertDeepEqual(calls('AddRecord')[0].fields.Partenaire_s_reversement_OPE, ['L', 1]);
    });

    it('colonnes déjà là (créées lors d\'un enregistrement précédent) : rien n\'est recréé', async function () {
      await giveProject(11, 2, { Convention_de_reversement: true, Partenaire_s_convention_reversement: ['L', 1], Convention_montant_partenaire_1: 500, Ligne_OPE: ['L', 1], c2026_M10_Fonctionnement: 600, c2026_M10_Fonctionnement_2: 400 }, true);
      await loadFixtureState();
      window.ProjectModal.open(projectRecord(11));
      assign(0, 2);
      await modalEl().querySelector('[data-cp-save]').onclick();
      assertEqual(reversementColumns().length, 0, 'aucune colonne à créer');
      const fields = calls('UpdateRecord')[0].fields;
      assertDeepEqual(fields.Partenaire_s_reversement_OPE_2, ['L', 1]);
      assertDeepEqual(fields.Partenaire_s_reversement_OPE, ['L']);
    });

    it('ouverture d\'un projet déjà affecté : les puces et les bandeaux reprennent les colonnes de Projets', async function () {
      await giveProject(11, 2, {
        Convention_de_reversement: true, Partenaire_s_convention_reversement: ['L', 1, 2], Convention_montant_partenaire_1: 500, Convention_montant_partenaire_2: 300,
        c2026_M10_Fonctionnement: 600, c2026_M10_Fonctionnement_2: 400, Partenaire_s_reversement_OPE: ['L', 1], Partenaire_s_reversement_OPE_2: ['L', 2]
      }, true);
      await loadFixtureState();
      window.ProjectModal.open(projectRecord(11));
      assertIncludes(stripText(1), 'UBX');
      assertIncludes(stripText(1), '83 %');
      assertIncludes(stripText(2), 'CNRS');
      assertIncludes(stripText(2), '75 %');
      assertEqual(assignSlot(0).querySelector('[data-assign-rank="1"]').getAttribute('aria-pressed'), 'true');
      assertEqual(assignSlot(1).querySelector('[data-assign-rank="2"]').getAttribute('aria-pressed'), 'true');
    });

    it('enregistrer sans toucher aux affectations réécrit les mêmes valeurs (aucune perte)', async function () {
      await giveProject(11, 2, {
        Convention_de_reversement: true, Partenaire_s_convention_reversement: ['L', 1, 2], Convention_montant_partenaire_1: 500, Convention_montant_partenaire_2: 300,
        c2026_M10_Fonctionnement: 600, c2026_M10_Fonctionnement_2: 400, Partenaire_s_reversement_OPE: ['L', 1], Partenaire_s_reversement_OPE_2: ['L', 2]
      }, true);
      await loadFixtureState();
      window.ProjectModal.open(projectRecord(11));
      await modalEl().querySelector('[data-cp-save]').onclick();
      const fields = calls('UpdateRecord')[0].fields;
      assertDeepEqual(fields.Partenaire_s_reversement_OPE, ['L', 1]);
      assertDeepEqual(fields.Partenaire_s_reversement_OPE_2, ['L', 2]);
    });

    it('retirer l\'OPE 2 d\'un projet existant vide sa colonne de partenaires', async function () {
      await giveProject(11, 2, {
        Convention_de_reversement: true, Partenaire_s_convention_reversement: ['L', 1], Convention_montant_partenaire_1: 500,
        c2026_M10_Fonctionnement: 1000, c2026_M10_Fonctionnement_2: 400, Partenaire_s_reversement_OPE_2: ['L', 1]
      }, true);
      await loadFixtureState();
      window.ProjectModal.open(projectRecord(11));
      card(2).querySelector('.cp-ope-del').click();
      const confirm = card(2).querySelector('[data-ope-confirm-go]');
      if (confirm) confirm.click();
      setAmount(1, 500);
      await modalEl().querySelector('[data-cp-save]').onclick();
      assertEqual(modalEl().querySelector('#cp-project-error').textContent, '');
      const fields = calls('UpdateRecord')[0].fields;
      assertDeepEqual(fields.Partenaire_s_reversement_OPE_2, ['L'], 'l\'OPE retirée n\'a plus de partenaire');
    });

    it('un projet ancien sans ces colonnes s\'ouvre et s\'enregistre sans erreur, sans écrire une colonne que Grist ne connaît pas', async function () {
      await loadFixtureState();
      window.ProjectModal.open(projectRecord(11));
      await modalEl().querySelector('[data-cp-save]').onclick();
      assertEqual(modalEl().querySelector('#cp-project-error').textContent, '');
      const fields = calls('UpdateRecord')[0].fields;
      assertEqual(Object.keys(fields).filter(key => key.indexOf('Partenaire_s_reversement_OPE') === 0).length, 0);
    });

    it('sans droit de créer des colonnes : l\'enregistrement du projet continue, l\'affectation n\'est simplement pas écrite', async function () {
      await twoOpesWithPartner();
      assign(0, 1);
      const real = window.CoreGrist.ensureColumns;
      window.CoreGrist.ensureColumns = async (table, columns) => {
        if (columns.some(col => col.id.indexOf('Partenaire_s_reversement_OPE') === 0)) throw new Error('Grist refuse : pas le droit de modifier la structure');
        return real.call(window.CoreGrist, table, columns);
      };
      try {
        await modalEl().querySelector('[data-cp-save]').onclick();
      } finally {
        window.CoreGrist.ensureColumns = real;
      }
      assertEqual(calls('AddRecord').length, 1, 'le projet est bien enregistré');
      assertEqual(Object.keys(calls('AddRecord')[0].fields).filter(key => key.indexOf('Partenaire_s_reversement_OPE') === 0).length, 0);
    });
  });

  // ===========================================================================================================
  describe('Reversement par OPE — mise en page à 1 100 px', function () {
    it('la carte OPE, ses bandeaux et l\'onglet Convention ne débordent pas, avec deux partenaires affectés à deux OPE', async function () {
      await twoOpesWithPartner();
      addPartner('CNRS');
      setAmount(2, 300);
      assign(0, 1);
      assign(0, 2);
      assign(1, 2);
      [1, 2].forEach(rank => {
        const slot = strip(rank);
        assertTrue(slot.scrollWidth <= slot.clientWidth + 1, `bandeau de l'OPE ${rank} : ${slot.scrollWidth} > ${slot.clientWidth}`);
        assertTrue(slot.getBoundingClientRect().height <= 90, `bandeau de l'OPE ${rank} trop haut : ${slot.getBoundingClientRect().height} px`);
      });
      [0, 1].forEach(index => {
        const slot = assignSlot(index);
        assertTrue(slot.scrollWidth <= slot.clientWidth + 1, `affectation ${index + 1} : ${slot.scrollWidth} > ${slot.clientWidth}`);
      });
    });
  });
})();
