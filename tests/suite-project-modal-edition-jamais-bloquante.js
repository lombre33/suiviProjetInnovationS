/**
 * Non-regression suite GÉNÉRALE : en modification d'un projet, aucune validation n'empêche l'enregistrement — 07/12/2026.
 *
 * Antoine (07/12/2026, après avoir été bloqué en modifiant un projet : « il me semblait que l'on avait dit plusieurs fois que les bloquants, c'était que à la création, pas
 * en modif ! en modif c'est juste en orange !!!! ») : un message rouge « Le budget de Fonctionnement doit couvrir la convention de reversement » retenait l'enregistrement,
 * en plus du bandeau orange des champs manquants.
 *
 * Règle : les contrôles ne bloquent qu'à la création. En modification : l'enregistrement part toujours, les manques sont dits en ORANGE (bandeau, ligne du Budget, champ date),
 * et le rouge n'apparaît nulle part (hors confirmation d'une suppression, jamais affichée ici, et échec réel d'écriture de Grist, qui n'est pas une validation).
 *
 * La suite ne liste pas les validations « à la main » à un seul endroit : elle déroule (1) CHAQUE faute possible, seule, (2) TOUTES ensemble, (3) un balayage des couleurs
 * calculées de tous les onglets. Une nouvelle validation (js/components/project-modal.js, collectIssues) qui retiendrait l'enregistrement en modification, ou qui s'afficherait en
 * rouge, fait échouer (2) ou (3) sans qu'il faille penser à l'ajouter ici ; la rendre testable seule = une ligne dans FAULTS.
 */
(function () {
  'use strict';

  const modalEl = () => document.getElementById('cp-project-modal');
  const refInput = key => modalEl().querySelector(`[data-ref="${key}"]`);
  const field = id => modalEl().querySelector('#cp-' + id);
  const save = () => modalEl().querySelector('[data-cp-save]').onclick();
  const errorText = () => modalEl().querySelector('#cp-project-error').textContent;
  const warningText = () => modalEl().querySelector('#cp-project-warning').textContent;
  const projectWrites = () => window.__TEST_CALLS__.filter(c => c.table === 'Projets' && (c.type === 'AddRecord' || c.type === 'UpdateRecord'));
  const toColumns = rows => {
    const cols = {};
    rows.forEach(r => Object.keys(r).forEach(k => { cols[k] = []; }));
    Object.keys(cols).forEach(k => { cols[k] = rows.map(r => (r[k] === undefined ? null : r[k])); });
    return cols;
  };
  function pickRef(key, query, matchText) {
    const input = refInput(key);
    setValue(input, query);
    fire(input, 'input');
    const button = Array.from(input.parentElement.querySelector('.cp-ref-list').querySelectorAll('button')).find(b => b.textContent === matchText);
    assertTrue(!!button, `aucune option "${matchText}" pour ${key}`);
    button.click();
  }
  const clearRef = key => { const clear = refInput(key).parentElement.querySelector('.cp-ref-clear'); clear.onmousedown(new Event('mousedown')); };
  const typeDate = (key, text) => { const input = field(key); input.value = text; fire(input, 'input'); input.dispatchEvent(new Event('focusout', { bubbles: true })); }; // la saisie fausse est signalée à la sortie du champ
  const setFin = (column, value) => {
    const input = modalEl().querySelector(`[data-fin="${column}"]`);
    assertTrue(!!input, `champ de montant ${column} introuvable`);
    setValue(input, String(value));
    fire(input, 'input');
  };
  const setConvention = on => { const box = field('Convention_de_reversement'); box.checked = on; fire(box, 'change'); document.getElementById('cp-convention-7030-notice')?.classList.add('cp-hidden'); };
  const addOpe = () => modalEl().querySelector('[data-ope-add]').click();
  // Reversement par OPE : une ligne OPE choisie + un partenaire + un montant reversé (> 20 000 € : deux tranches), puis la date de versement de la tranche 2 à moitié tapée.
  const halfTypedTrancheDate = () => {
    pickRef('Ligne_OPE', 'OPE-2026-001', 'OPE-2026-001');
    setFin('c2026_M10_Fonctionnement', 100000);
    setConvention(true);
    pickRef('Partenaire_s_convention_reversement', 'UBX', 'UBX');
    const amount = field('Convention_montant_partenaire_1');
    setValue(amount, '90000'); fire(amount, 'input');
    const date = modalEl().querySelector('[data-tr-date="1"]');
    assertTrue(!!date, 'le bloc des tranches est affiché');
    date.value = '19/11'; fire(date, 'input'); date.dispatchEvent(new Event('focusout', { bubbles: true }));
  };

  // Annuaire : Alice et Bob ont un email ; Claire n'en a pas.
  async function loadFixtureState() {
    const base = await window.CoreGrist.loadAllTables();
    window.__mockSetTable('Annuaire', toColumns([
      ...base.Annuaire,
      { id: 3, NOM: 'Sansmail', Prenom: 'Claire', Email: '', Telephone: '', Poste2: 0, nom_et_Prenom: 'Claire Sansmail' }
    ]));
    const tables = await window.CoreGrist.loadAllTables();
    Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
    return tables;
  }
  // Projet COMPLET et conforme (aucun bandeau) : on part de là pour que chaque faute soit la seule cause d'un éventuel blocage.
  async function openCompleteProjectForEdit() {
    const tables = await loadFixtureState();
    const record = {
      ...tables.Projets.find(p => p.Acronyme === 'CONVENTIX'),
      Description_rapide_projet: 'Description du projet',
      VP_porteur_signataire_notif: 2,
      Date_limite_financement: 1805500800,
      Action_Ligne_OPE_a_faire: 'Creation de ligne',
      c2026_M10_Fonctionnement: 1000,
      Convention_de_reversement: false,
      Partenaire_s_convention_reversement: ['L']
    };
    window.ProjectModal.open(record);
    return record;
  }
  const calmCompleteProject = async () => {
    await openCompleteProjectForEdit();
    window.__TEST_CALLS__.length = 0;
  };

  // Chaque faute possible, SEULE : [nom, façon de la commettre, ce que le bandeau orange doit dire]. Une validation de plus = une ligne de plus.
  const FAULTS = [
    ['Programme retiré', () => clearRef('Programme'), 'Programme'],
    ['Projet vidé', () => setValue(field('Projet'), ''), 'Projet'],
    ['Acronyme vidé', () => setValue(field('Acronyme'), ''), 'Acronyme'],
    ['Type de projet vidé', () => { field('Type_projet').value = ''; }, 'Type de projet'],
    ['Arrêt sans projet parent', () => { const type = field('Type_projet'); type.value = 'Arret'; type.dispatchEvent(new Event('change')); }, 'Projet parent'],
    ['Description rapide vidée', () => setValue(field('Description_rapide_projet'), ''), 'Description rapide du projet'],
    ['Porteur 1 retiré', () => clearRef('Porteur_1'), 'Porteur 1'],
    ['Porteur 1 sans email', () => pickRef('Porteur_1', 'Claire', 'Claire Sansmail'), 'Email du porteur 1 (Claire Sansmail)'],
    ['VP porteur retiré', () => clearRef('VP_porteur_signataire_notif'), 'VP porteur'],
    ['Accompagnateur retiré', () => clearRef('Accompagnateur'), 'Accompagnateur'],
    ['Instance rattachée retirée', () => clearRef('Instance_ratachee'), 'Instance rattachée'],
    ['Date limite à moitié tapée', () => typeDate('Date_limite_financement', '20/03'), 'Date non enregistrée'],
    ['Date de début à moitié tapée', () => typeDate('Date_debut_Projet', '15/01'), 'Date non enregistrée'],
    ['Date de fin à moitié tapée', () => typeDate('Date_de_fin_Projet', '1/2'), 'Date non enregistrée'],
    ['Action ligne OPE décochée', () => modalEl().querySelector('.cp-chip-row [data-value="Creation de ligne"]').click(), 'Action ligne OPE'],
    ['Budget total à 0', () => { modalEl().querySelectorAll('[data-fin]').forEach(i => { setValue(i, '0'); fire(i, 'input'); }); }, 'Budget'],
    ['Convention sans partenaire', () => { setConvention(true); }, 'Partenaire(s) de convention'],
    ['Convention à 0 €', () => {
      setConvention(true);
      ['1', '2'].forEach(n => { const input = field('Convention_montant_partenaire_' + n); setValue(input, '0'); fire(input, 'input'); });
    }, 'Montant de convention'],
    ['Date de versement d\'une tranche à moitié tapée', halfTypedTrancheDate, 'Date de versement non enregistrée'],
    ['Convention non couverte par le Fonctionnement', () => { setFin('c2026_M10_Fonctionnement', 100); setFin('c2026_M20_Investissement', 5000); setConvention(true); }, 'ne couvre pas'],
    ['Convention non couverte, plusieurs OPE', () => { addOpe(); setFin('c2026_M10_Fonctionnement_2', 10); setFin('c2026_M20_Investissement', 5000); setConvention(true); }, 'toutes les OPE réunies']
  ];

  describe('Modale Projet — en modification, aucune validation ne bloque l\'enregistrement (07/12/2026)', function () {
    FAULTS.forEach(([name, commit, expected]) => {
      it(`${name} : l'enregistrement part, rien en rouge, le bandeau orange le dit`, async function () {
        await calmCompleteProject();
        assertEqual(warningText(), '', 'point de départ conforme : aucun bandeau');
        commit();
        setValue(field('comment'), 'Commentaire de contrôle'); // en modification seule une colonne changée est écrite (audit E1) : ce changement-ci prouve que l'enregistrement part
        await save();
        assertEqual(errorText(), '', `aucun message rouge : ${errorText()}`);
        assertEqual(projectWrites().length, 1, 'une seule écriture : la modification n\'est pas retenue');
        assertEqual(projectWrites()[0].type, 'UpdateRecord');
        assertIncludes(warningText(), expected, 'le constat est dit, en orange');
        assertTrue(modalEl().classList.contains('cp-hidden'), 'la modale se referme : enregistré');
      });
    });

    it('TOUTES les fautes ensemble : une seule écriture, aucun rouge, tous les constats dans le bandeau orange, l\'onglet ne change pas', async function () {
      await calmCompleteProject();
      clearRef('Programme');
      setValue(field('Projet'), '');
      setValue(field('Acronyme'), '');
      field('Type_projet').value = '';
      setValue(field('Description_rapide_projet'), '');
      pickRef('Porteur_1', 'Claire', 'Claire Sansmail');
      clearRef('VP_porteur_signataire_notif');
      clearRef('Accompagnateur');
      clearRef('Instance_ratachee');
      typeDate('Date_limite_financement', '20/03');
      typeDate('Date_debut_Projet', '15/01');
      typeDate('Date_de_fin_Projet', '1/2');
      modalEl().querySelector('.cp-chip-row [data-value="Creation de ligne"]').click();
      setFin('c2026_M10_Fonctionnement', 0);
      setFin('c2026_M20_Investissement', 500);
      setConvention(true);
      modalEl().querySelector('[data-cp-tab="budget"]').click();
      const tab = modalEl().dataset.activeTab;
      setValue(field('comment'), 'Commentaire de contrôle'); // seule une colonne changée est écrite (audit E1)
      await save();
      assertEqual(errorText(), '', `aucun message rouge : ${errorText()}`);
      assertEqual(projectWrites().length, 1, 'l\'enregistrement part malgré tout');
      assertEqual(modalEl().dataset.activeTab, tab, 'aucun saut d\'onglet : un blocage en provoquerait un');
      ['Programme', 'Projet', 'Acronyme', 'Type de projet', 'Description rapide du projet', 'Email du porteur 1', 'VP porteur', 'Accompagnateur', 'Instance rattachée',
        'Action ligne OPE', 'Partenaire(s) de convention', 'ne couvre pas', 'Date non enregistrée'].forEach(word => assertIncludes(warningText(), word));
      const fields = projectWrites()[0].fields;
      ['Date_limite_financement', 'Date_debut_Projet', 'Date_de_fin_Projet'].forEach(key => assertEqual(key in fields, false, `${key} : une date fausse n'est pas écrite (elle effacerait celle de la fiche)`));
    });

    it('garde de structure : le message rouge #cp-project-error n\'est écrit, hors remise à zéro et échec d\'écriture Grist, que par le blocage unique de la création (collectIssues / blockingIssue)', async function () {
      const source = await (await fetch('../js/components/project-modal.js', { cache: 'no-store' })).text();
      const writes = (source.match(/#cp-project-error'\)\.textContent = (?!'')/g) || []).length;
      assertEqual(writes, 1, 'une validation ajoutée directement dans saveProject() (ou ailleurs) écrirait en rouge sans passer par blockingIssue() : elle bloquerait aussi en modification. Ajoutez-la à collectIssues() et blockingIssue(), puis une ligne à FAULTS.');
      assertTrue(/function blockingIssue\(m, issues\) \{\s*if \(\(m\.dataset\.mode \|\| 'create'\) !== 'create'\) return null;/.test(source), 'blockingIssue() ne répond rien hors création');
    });

    it('à la CRÉATION, les mêmes fautes bloquent toujours (la règle ne s\'est pas relâchée partout)', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      await save();
      assertIncludes(errorText(), 'Champs obligatoires manquants');
      assertEqual(projectWrites().length, 0, 'aucune écriture');
      assertEqual(warningText(), '', 'pas de bandeau orange en création : le message bloquant suffit');
    });

    it('rien n\'est écrit pour une date à moitié tapée, mais les autres champs modifiés le sont', async function () {
      await calmCompleteProject();
      typeDate('Date_debut_Projet', '15/01');
      setValue(field('comment'), 'Commentaire modifié');
      await save();
      const fields = projectWrites()[0].fields;
      assertEqual(fields.comentaire_general_Suivi_projet, 'Commentaire modifié');
      assertEqual('Date_limite_financement' in fields, false, 'la date valide, inchangée, n\'est pas réécrite (audit E1)');
      assertEqual('Date_debut_Projet' in fields, false);
    });

    it('une erreur d\'un enregistrement précédent ne reste pas affichée pendant la nouvelle tentative', async function () {
      await calmCompleteProject();
      modalEl().querySelector('#cp-project-error').textContent = 'Modification impossible (échec précédent)';
      await save();
      assertEqual(errorText(), '');
    });
  });

  describe('Modale Projet — en modification, jamais de rouge : balayage des couleurs calculées de tous les onglets (07/12/2026)', function () {
    const SHEETS = ['../style.css', '../css/creation-projet.css', '../css/date-input.css'];
    async function withStyles(run) {
      const links = [];
      for (const href of SHEETS) await new Promise(resolve => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href + '?rouge=' + Date.now(); l.onload = l.onerror = resolve; document.head.appendChild(l); links.push(l); });
      try { await run(); } finally { links.forEach(l => l.remove()); }
    }
    // Les trois rouges du jeton --danger, tels que le navigateur les calcule.
    function reds() {
      const probe = document.createElement('span');
      document.body.appendChild(probe);
      const rgb = (prop, token) => { probe.style.cssText = ''; probe.style[prop] = `var(${token})`; return getComputedStyle(probe)[prop]; };
      const found = [rgb('color', '--danger'), rgb('backgroundColor', '--danger-soft'), rgb('borderTopColor', '--danger-soft-border')];
      probe.remove();
      return found;
    }
    // Tout élément visible du projet (texte, fond, liseré, ombre) qui prend un rouge du jeton.
    function redElements(root) {
      const palette = reds();
      const bad = [];
      root.querySelectorAll('*').forEach(el => {
        if (!el.getClientRects().length) return;
        const css = getComputedStyle(el);
        const painted = [css.color, css.backgroundColor, css.borderTopColor, css.borderBottomColor, css.borderLeftColor, css.borderRightColor, css.boxShadow, css.outlineColor];
        const hit = palette.find(red => painted.some(value => value && value.includes(red)));
        if (hit) bad.push(`${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).join('.') : ''} « ${(el.textContent || '').trim().slice(0, 30)} »`);
      });
      return bad;
    }
    const TABS = ['general', 'porteurs', 'dates', 'budget', 'conventions'];
    async function breakEverything() {
      await calmCompleteProject();
      clearRef('Programme');
      setValue(field('Projet'), '');
      setValue(field('Description_rapide_projet'), '');
      pickRef('Porteur_1', 'Claire', 'Claire Sansmail');
      clearRef('VP_porteur_signataire_notif');
      typeDate('Date_limite_financement', '20/03');
      typeDate('Date_debut_Projet', '15/01');
      modalEl().querySelector('.cp-chip-row [data-value="Creation de ligne"]').click();
      halfTypedTrancheDate();
      addOpe();
      setFin('c2026_M10_Fonctionnement', 100);
      setFin('c2026_M10_Fonctionnement_2', 10);
      setFin('c2026_M20_Investissement', 5000);
      setConvention(true);
      await save(); // la modale se referme mais reste dans le DOM : le bandeau est calculé
      modalEl().classList.remove('cp-hidden');
    }

    it('modification : aucun élément visible ne prend le rouge du jeton --danger, onglet par onglet, bandeau et ligne de contrôle compris', async function () {
      await withStyles(async () => {
        await breakEverything();
        assertTrue(warningText().length > 0, 'le bandeau orange est affiché');
        const control = modalEl().querySelector('.cp-conv');
        TABS.forEach(key => modalEl()._setActiveTab(key));
        const offenders = [];
        TABS.forEach(key => {
          modalEl()._setActiveTab(key);
          redElements(modalEl()).forEach(entry => offenders.push(`${key} : ${entry}`));
        });
        assertEqual(offenders.length, 0, `rouge en modification (réservé à la confirmation d'une suppression) : ${offenders.join(' | ')}`);
        assertTrue(control.classList.contains('warn') && !control.classList.contains('ko'), 'ligne de contrôle du Budget : orange (warn), jamais rouge (ko)');
        assertEqual(control.textContent.includes('refusé'), false, 'rien n\'est refusé en modification');
      });
    });

    it('témoin : le balayage voit bien le rouge du message bloquant de la création (sinon le test ci-dessus ne prouverait rien)', async function () {
      await withStyles(async () => {
        await loadFixtureState();
        window.ProjectModal.open();
        await save();
        assertTrue(errorText().length > 0, 'message bloquant affiché');
        assertTrue(redElements(modalEl()).some(entry => entry.includes('cp-project-error')), 'le message rouge de la création est repéré par le balayage');
      });
    });

    it('le champ date à moitié tapé est orange en modification (rouge seulement à la création)', async function () {
      await withStyles(async () => {
        await calmCompleteProject();
        typeDate('Date_debut_Projet', '15/01');
        modalEl().classList.remove('cp-hidden');
        modalEl()._setActiveTab('dates');
        const bad = field('Date_debut_Projet');
        assertTrue(bad.hasAttribute('data-dp-bad'), 'saisie fausse signalée');
        const warning = (() => { const p = document.createElement('span'); document.body.appendChild(p); p.style.borderTopColor = 'var(--warning)'; const c = getComputedStyle(p).borderTopColor; p.remove(); return c; })();
        assertEqual(getComputedStyle(bad).borderTopColor, warning, 'liseré orange en modification');

        window.ProjectModal.open();
        typeDate('Date_debut_Projet', '15/01');
        modalEl()._setActiveTab('dates');
        assertEqual(getComputedStyle(field('Date_debut_Projet')).borderTopColor, reds()[0], 'liseré rouge à la création : l\'enregistrement y est refusé');
      });
    });

    it('la ligne de contrôle du Budget reste rouge à la création (l\'enregistrement y est refusé) et dit « refusé »', async function () {
      await withStyles(async () => {
        await loadFixtureState();
        window.ProjectModal.open();
        setFin('c2026_M10_Fonctionnement', 100);
        addOpe();
        setFin('c2026_M20_Investissement', 5000);
        setConvention(true);
        const control = modalEl().querySelector('.cp-conv');
        assertTrue(control.classList.contains('ko'), 'création : rouge');
        assertIncludes(control.textContent, 'refusé');
      });
    });
  });

  describe('Modale Projet — la fiche d\'une personne n\'exige l\'email qu\'à la création du projet (07/12/2026)', function () {
    const personModal = () => document.getElementById('cp-person-modal');
    const close = () => { const m = personModal(); if (m) m.remove(); };
    const emailLabel = () => personModal().querySelector('label[for="cpp-email"]').textContent;

    it('modification du projet : « Compléter » ouvre la fiche, curseur dans l\'email, sans l\'exiger (enregistrer sans email n\'est pas refusé)', async function () {
      await loadFixtureState();
      const tables = await window.CoreGrist.loadAllTables();
      window.ProjectModal.open({ ...tables.Projets.find(p => p.Acronyme === 'INNOVX'), Porteur_1: 3 });
      modalEl().querySelector('[data-email-missing="Porteur_1"]').click();
      assertTrue(!!personModal(), 'la fiche s\'ouvre');
      assertEqual(emailLabel().includes('*'), false, 'email facultatif : projet en modification');
      assertEqual(document.activeElement, personModal().querySelector('#cpp-email'), 'le curseur arrive quand même dans l\'email');
      close();
    });

    it('modification du projet : cliquer un porteur déjà choisi ouvre une fiche à email facultatif ; à la création il est exigé', async function () {
      await loadFixtureState();
      const tables = await window.CoreGrist.loadAllTables();
      window.ProjectModal.open(tables.Projets.find(p => p.Acronyme === 'INNOVX'));
      refInput('Porteur_1').onclick(new MouseEvent('click', { cancelable: true }));
      assertEqual(emailLabel().includes('*'), false, 'projet en modification');
      close();
      window.ProjectModal.open();
      pickRef('Porteur_1', 'Alice', 'Alice Martin');
      refInput('Porteur_1').onclick(new MouseEvent('click', { cancelable: true }));
      assertIncludes(emailLabel(), 'Email *');
      close();
    });

    it('modification du projet : « + Créer une personne » depuis un porteur ne demande pas l\'email', async function () {
      await loadFixtureState();
      const tables = await window.CoreGrist.loadAllTables();
      window.ProjectModal.open(tables.Projets.find(p => p.Acronyme === 'INNOVX'));
      const input = refInput('Porteur_1');
      setValue(input, 'Zoé');
      fire(input, 'input');
      const create = input.parentElement.querySelector('.cp-ref-list [data-create-person]');
      assertTrue(!!create, 'entrée « + Créer une personne »');
      create.click();
      await waitFor(() => personModal(), 'fiche de création');
      assertEqual(emailLabel().includes('*'), false, 'projet en modification : email facultatif');
      close();
    });
  });
}());
