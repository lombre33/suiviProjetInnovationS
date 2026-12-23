/**
 * Non-regression suite GÉNÉRALE : toute fenêtre et toute action du widget n'écrit dans Grist QUE ce qui change — Antoine, 22/12/2026 :
 * « Les fiches Personne et Poste réécrivent tout à chaque enregistrement : à limiter à ce qui change… ça on peut le faire dès à présent sur l'ensemble des modales et des actions ».
 *
 * Pourquoi (js/core/write-changed.js) : une colonne réécrite avec sa propre valeur reçoit un nouvel horodatage, efface le changement qu'un autre a fait entre-temps (le futur
 * référentiel partagé recopie la ligne ENTIÈRE la plus récente : réécrire ses cinq colonnes pour en changer une fait gagner une vieille copie), et remplit la pile Ctrl+Z de pas qui
 * ne changent rien.
 *
 * Règle, pour CHAQUE fiche (Personne, Poste, Ligne OPE, Structure ; Projet a sa suite, tests/suite-project-modal-ecrit-le-modifie.js) et pour l'écriture de la page Instances :
 *  1. rien changé = aucune écriture, aucune relecture, aucun signal « directory-changed », et la fenêtre se referme quand même ;
 *  2. une colonne changée = cette colonne et AUCUNE autre (balayage de TOUTES les lignes du jeu, pas d'un seul cas) ;
 *  3. un nouveau chemin d'écriture d'une ligne dans le code fait échouer le balayage du code : il dit quoi décider (écrire le modifié, ou classer la raison).
 */
(function () {
  'use strict';

  const W = () => window.CoreWrite;
  const calls = (type, table) => window.__TEST_CALLS__.filter(c => c.type === type && (table == null || c.table === table));
  const written = table => calls('UpdateRecord', table).reduce((all, call) => all.concat(Object.keys(call.fields)), []);

  async function loadFixtureState() {
    const tables = await window.CoreGrist.loadAllTables();
    Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
    window.__TEST_CALLS__.length = 0;
    return tables;
  }
  const save = modal => modal.querySelector('[data-cp-save]').onclick();

  describe('Écrire seulement ce qui change — l\'outil commun (CoreWrite)', function () {
    it('une valeur identique n\'est pas un changement : vides équivalents, référence = son identifiant, liste = ses éléments', function () {
      assertTrue(W().same('', null) && W().same(undefined, '') && W().same([], null) && W().same(['L'], ''), 'vide, null, undefined, liste vide : tous « rien »');
      assertTrue(W().same(3, '3') && W().same({ id: 3 }, 3), 'une référence vaut son identifiant (objet, nombre ou texte)');
      assertTrue(W().same(['L', 1, 2], ['L', 1, 2]) && W().same(['L', 1, 2], [1, 2]), 'une liste vaut ses éléments');
      assertFalse(W().same(['L', 1, 2], ['L', 2, 1]), 'l\'ordre d\'une liste est un changement');
      assertFalse(W().same('a', 'A') || W().same('a', 'a '), 'une casse ou un espace changé est un changement : on n\'écarte pas ce que la personne a tapé');
      assertTrue(W().same(0, null, { ref: true }) && W().same('0', '', { ref: true }), '0 est « aucune référence »');
      assertFalse(W().same(0, null), 'hors référence, 0 est une vraie valeur : jamais écartée');
      assertFalse(W().same(false, null), 'faux n\'est pas vide');
    });

    it('changedFields ne rend que les colonnes qui diffèrent ; une colonne absente se compare au vide', function () {
      const before = { NOM: 'Martin', Prenom: 'Alice', Email: '', Poste2: { id: 1 } };
      assertDeepEqual(W().changedFields(before, { NOM: 'Martin', Prenom: 'Alice', Email: '', Poste2: 1 }, { refs: ['Poste2'] }), {}, 'rien changé');
      assertDeepEqual(W().changedFields(before, { NOM: 'Martin', Prenom: 'Alicia', Email: '', Poste2: 1 }), { Prenom: 'Alicia' }, 'une colonne');
      assertDeepEqual(W().changedFields(before, { Telephone: '' }), {}, 'colonne absente + vide = rien');
      assertDeepEqual(W().changedFields(before, { Telephone: '0600' }), { Telephone: '0600' }, 'colonne absente + valeur = changement');
      assertDeepEqual(W().changedFields(null, { A: 1 }), { A: 1 }, 'sans point de départ, tout part');
    });

    it('updateRow : rien de changé = aucun appel à Grist ; sinon UNE action avec les seules colonnes changées', async function () {
      await loadFixtureState();
      const none = await W().updateRow('Annuaire', 1, { NOM: 'Martin', Prenom: 'Alice' }, { before: { NOM: 'Martin', Prenom: 'Alice', Email: 'x' } });
      assertFalse(none.applied);
      assertEqual(window.__TEST_CALLS__.length, 0, 'aucune action envoyée');
      const one = await W().updateRow('Annuaire', 1, { NOM: 'Martin', Prenom: 'Alicia' }, { before: { NOM: 'Martin', Prenom: 'Alice' } });
      assertTrue(one.applied);
      assertEqual(calls('UpdateRecord', 'Annuaire').length, 1);
      assertDeepEqual(calls('UpdateRecord', 'Annuaire')[0].fields, { Prenom: 'Alicia' });
    });
  });

  describe('Fiche Personne — n\'écrit que ce qui change (22/12/2026)', function () {
    const modalEl = () => document.getElementById('cp-person-modal');
    const FIELDS = { '#cpp-nom': 'NOM', '#cpp-prenom': 'Prenom', '#cpp-email': 'Email', '#cpp-tel': 'Telephone' };

    it('rien changé, pour CHAQUE personne du jeu : aucune écriture, aucune relecture, aucun signal, la fiche se referme et onSaved reçoit la personne', async function () {
      const tables = await loadFixtureState();
      assertTrue(tables.Annuaire.length >= 2, 'le jeu contient plusieurs personnes');
      const signals = [];
      const listener = event => signals.push(event.detail);
      window.addEventListener('directory-changed', listener);
      try {
        for (const person of tables.Annuaire) {
          window.__TEST_CALLS__.length = 0;
          let saved = null;
          window.openEditPersonModal(person, null, { onSaved: row => { saved = row; } });
          await save(modalEl());
          assertEqual(window.__TEST_CALLS__.length, 0, `${person.NOM} : rien à écrire, rien à relire (${window.__TEST_CALLS__.map(c => c.type + ' ' + c.table).join(', ')})`);
          assertEqual(modalEl(), null, `${person.NOM} : la fiche se referme`);
          assertEqual(saved && saved.id, person.id, `${person.NOM} : onSaved reçoit la personne`);
        }
        assertEqual(signals.length, 0, 'aucun « directory-changed » : l\'Annuaire n\'a rien à relire');
      } finally { window.removeEventListener('directory-changed', listener); }
    });

    it('chaque champ de la fiche, pour CHAQUE personne : le modifier n\'écrit que sa colonne', async function () {
      const tables = await loadFixtureState();
      for (const person of tables.Annuaire) {
        for (const [selector, column] of Object.entries(FIELDS)) {
          window.__TEST_CALLS__.length = 0;
          window.openEditPersonModal(person);
          setValue(modalEl().querySelector(selector), 'Modifié ' + column);
          await save(modalEl());
          assertEqual(calls('UpdateRecord', 'Annuaire').length, 1, `${person.NOM} / ${column} : une seule écriture`);
          assertEqual(written('Annuaire').join(','), column, `${person.NOM} : seule la colonne ${column} part (pas ${written('Annuaire').join(', ')})`);
          assertEqual(calls('UpdateRecord', 'Annuaire')[0].id, person.id, 'la bonne ligne');
          window.CoreState.setTable('Annuaire', tables.Annuaire); // la fiche suivante repart de la ligne d'origine
        }
      }
    });

    it('changer le poste n\'écrit que Poste2 ; le vider aussi', async function () {
      const tables = await loadFixtureState();
      const alice = tables.Annuaire.find(p => p.Prenom === 'Alice');
      window.openEditPersonModal(alice);
      const poste = modalEl().querySelector('#cpp-poste');
      poste.dataset.id = '';
      poste.value = '';
      await save(modalEl());
      assertEqual(written('Annuaire').join(','), 'Poste2', 'seul le poste est écrit');
      assertTrue(!calls('UpdateRecord', 'Annuaire')[0].fields.Poste2, 'et il est vidé');
    });

    it('un espace en fin de champ, resté tel quel dans Grist, n\'est pas une modification de la personne', async function () {
      const tables = await loadFixtureState();
      const spaced = { ...tables.Annuaire[0], Email: ' alice.martin@example.org ', NOM: 'Martin ' };
      window.openEditPersonModal(spaced);
      await save(modalEl());
      assertEqual(window.__TEST_CALLS__.length, 0, 'la fiche ne réécrit pas ce que la personne n\'a pas touché');
    });
  });

  describe('Fiche Poste — n\'écrit que ce qui change (22/12/2026)', function () {
    const modalEl = () => document.getElementById('cp-poste-modal');

    it('rien changé, pour CHAQUE poste du jeu : aucune écriture, aucune relecture, aucun signal, la fiche se referme', async function () {
      const tables = await loadFixtureState();
      assertTrue(tables.Postes2.length >= 1, 'le jeu contient des postes');
      const signals = [];
      const listener = event => signals.push(event.detail);
      window.addEventListener('directory-changed', listener);
      try {
        for (const poste of tables.Postes2) {
          window.__TEST_CALLS__.length = 0;
          window.openPosteModal({ mode: 'edit', poste });
          await save(modalEl());
          assertEqual(window.__TEST_CALLS__.length, 0, `${poste.Titre} : rien à écrire (${window.__TEST_CALLS__.map(c => c.type + ' ' + c.table).join(', ')})`);
          assertEqual(modalEl(), null, `${poste.Titre} : la fiche se referme`);
        }
        assertEqual(signals.length, 0, 'aucun « directory-changed »');
      } finally { window.removeEventListener('directory-changed', listener); }
    });

    it('le titre, puis les précisions, pour CHAQUE poste : chacun n\'écrit que sa colonne', async function () {
      const tables = await loadFixtureState();
      for (const poste of tables.Postes2) {
        for (const [selector, column] of [['#cpp-titre', 'Titre'], ['#cpp-precisions', 'Precisions_Poste']]) {
          window.__TEST_CALLS__.length = 0;
          window.openPosteModal({ mode: 'edit', poste });
          setValue(modalEl().querySelector(selector), 'Modifié ' + column);
          await save(modalEl());
          assertEqual(written('Postes2').join(','), column, `${poste.Titre} : seule la colonne ${column} part (pas ${written('Postes2').join(', ')})`);
          assertEqual(calls('UpdateRecord', 'Postes2')[0].id, poste.id, 'la bonne ligne');
          window.CoreState.setTable('Postes2', tables.Postes2);
        }
      }
    });

    it('la structure changée n\'écrit que la structure (et la tutelle seulement si elle a changé aussi)', async function () {
      const tables = await loadFixtureState();
      const poste = tables.Postes2.find(p => p.Titre === 'Responsable innovation');
      const other = tables.Structures.find(s => Number(s.id) !== Number(poste.Structure2 && poste.Structure2.id ? poste.Structure2.id : poste.Structure2));
      window.openPosteModal({ mode: 'edit', poste });
      const select = modalEl().querySelector('#cpp-structure');
      select.value = String(other.id);
      select.dispatchEvent(new Event('change'));
      const employeur = modalEl().querySelector('#cpp-employeur');
      const stored = String(poste.Employeur_tutelle && poste.Employeur_tutelle.id ? poste.Employeur_tutelle.id : poste.Employeur_tutelle);
      if (employeur.querySelector(`option[value="${stored}"]`)) employeur.value = stored; // même tutelle qu'avant : non réécrite
      await save(modalEl());
      assertTrue(written('Postes2').includes('Structure2'), 'la structure part');
      assertFalse(written('Postes2').includes('Titre') || written('Postes2').includes('Precisions_Poste'), 'ni le titre ni les précisions : ils n\'ont pas bougé');
    });

    it('la création écrit toujours la fiche entière (rien n\'existe encore à comparer)', async function () {
      await loadFixtureState();
      window.openCreatePosteModal();
      const structure = modalEl().querySelector('#cpp-structure');
      structure.value = '1';
      structure.dispatchEvent(new Event('change'));
      const employeur = modalEl().querySelector('#cpp-employeur');
      if (!employeur.value && employeur.options.length > 1) employeur.value = employeur.options[1].value;
      setValue(modalEl().querySelector('#cpp-titre'), 'Poste neuf');
      await save(modalEl());
      const added = calls('AddRecord', 'Postes2');
      assertEqual(added.length, 1, 'un poste créé');
      ['Structure2', 'Employeur_tutelle', 'Titre', 'Precisions_Poste'].forEach(column => assertTrue(column in added[0].fields, column + ' est écrite à la création'));
    });
  });

  describe('Fiche Ligne OPE — n\'écrit que ce qui change (22/12/2026)', function () {
    const modalEl = () => document.getElementById('cp-ope-modal');

    it('rien changé, pour CHAQUE ligne du jeu : aucune écriture, la fiche se referme', async function () {
      const tables = await loadFixtureState();
      assertTrue(tables.Lignes_OPE.length >= 2, 'le jeu contient plusieurs lignes OPE');
      for (const line of tables.Lignes_OPE) {
        window.__TEST_CALLS__.length = 0;
        window.openEditOpeModal(line.id);
        await save(modalEl());
        assertEqual(window.__TEST_CALLS__.filter(c => c.type === 'UpdateRecord').length, 0, `${line.N_OPE} : rien à écrire`);
        assertEqual(modalEl(), null, `${line.N_OPE} : la fiche se referme`);
      }
    });

    it('le numéro, puis la structure, pour CHAQUE ligne : chacun n\'écrit que sa colonne', async function () {
      const tables = await loadFixtureState();
      for (const line of tables.Lignes_OPE) {
        window.__TEST_CALLS__.length = 0;
        window.openEditOpeModal(line.id);
        setValue(modalEl().querySelector('#cpo-nope'), line.N_OPE + 'B');
        await save(modalEl());
        assertEqual(written('Lignes_OPE').join(','), 'N_OPE', `${line.N_OPE} : seul le numéro part (pas ${written('Lignes_OPE').join(', ')})`);
        window.CoreState.setTable('Lignes_OPE', tables.Lignes_OPE);

        window.__TEST_CALLS__.length = 0;
        window.openEditOpeModal(line.id);
        const select = modalEl().querySelector('#cpo-structure');
        select.value = String(Number(select.value) === 3 ? 1 : 3);
        await save(modalEl());
        assertEqual(written('Lignes_OPE').join(','), 'installe_chez', `${line.N_OPE} : seule la structure part (pas ${written('Lignes_OPE').join(', ')})`);
        window.CoreState.setTable('Lignes_OPE', tables.Lignes_OPE);
      }
    });
  });

  describe('Fiche Structure — n\'écrit que ce qui change (déjà vrai avant le 22/12/2026, gardé par le balayage)', function () {
    const modalEl = () => document.getElementById('cp-structure-modal');

    it('rien changé, pour CHAQUE structure du jeu : aucune écriture ; l\'acronyme changé n\'écrit que l\'acronyme', async function () {
      const tables = await loadFixtureState();
      assertTrue(tables.Structures.length >= 2, 'le jeu contient plusieurs structures');
      for (const structure of tables.Structures) {
        window.__TEST_CALLS__.length = 0;
        window.openEditStructureModal(structure.id);
        await save(modalEl());
        assertEqual(window.__TEST_CALLS__.filter(c => c.type === 'UpdateRecord').length, 0, `${structure.Acronyme} : rien à écrire`);
        assertEqual(modalEl(), null, `${structure.Acronyme} : la fiche se referme`);

        window.__TEST_CALLS__.length = 0;
        window.openEditStructureModal(structure.id);
        setValue(modalEl().querySelector('#cps-acronyme'), structure.Acronyme + 'X');
        await save(modalEl());
        assertEqual(written('Structures').join(','), 'Acronyme', `${structure.Acronyme} : seul l'acronyme part (pas ${written('Structures').join(', ')})`);
        window.CoreState.setTable('Structures', tables.Structures);
      }
    });
  });

  describe('Page Instances — une mise à jour ne part qu\'avec les colonnes qui diffèrent de la ligne montrée (22/12/2026)', function () {
    const D = () => window.InstancesData;
    // Un magasin sur un petit jeu de lignes, et l'API Grist du test : on regarde ce qui est réellement envoyé.
    function store() {
      const raw = { Instance_Points: [{ id: 1, Titre: 'Point A', Ordre: 2, Seance: 5, Lie_a: 0, Invites: ['L', 1, 2] }, { id: 2, Titre: 'Point B', Ordre: 3, Seance: 5, Lie_a: 0, Invites: ['L'] }] };
      const columns = {};
      raw.Instance_Points.forEach(row => Object.keys(row).forEach(key => { columns[key] = raw.Instance_Points.map(r => (r[key] === undefined ? null : r[key])); }));
      window.__mockSetTable('Instance_Points', columns); // le simulateur de Grist porte les mêmes lignes
      window.__TEST_CALLS__.length = 0;
      return { raw, store: D().createStore(raw, {}) };
    }
    const upd = (id, fields) => ({ op: 'update', table: 'Instance_Points', id, fields });
    const sent = () => window.__TEST_CALLS__.filter(c => c.type === 'UpdateRecord' && c.table === 'Instance_Points');

    it('un lot dont toutes les colonnes sont déjà celles de la ligne n\'appelle pas Grist (et ne remplit pas la pile Ctrl+Z)', async function () {
      await loadFixtureState();
      const s = store();
      const ids = await s.store.commit([upd(1, { Titre: 'Point A', Ordre: 2 }), upd(2, { Invites: ['L'], Titre: 'Point B' })]);
      assertEqual(window.__TEST_CALLS__.length, 0, 'aucune écriture');
      assertDeepEqual(ids, []);
    });

    it('seule la colonne qui change part, la ligne montrée est mise à jour, une ligne sans changement disparaît du lot', async function () {
      await loadFixtureState();
      const s = store();
      await s.store.commit([upd(1, { Titre: 'Point A bis', Ordre: 2, Seance: 5 }), upd(2, { Ordre: 3 })]);
      assertEqual(sent().length, 1, 'une seule ligne écrite');
      assertEqual(sent()[0].id, 1);
      assertDeepEqual(sent()[0].fields, { Titre: 'Point A bis' }, 'une seule colonne');
      assertEqual(s.raw.Instance_Points[0].Titre, 'Point A bis', 'la page suit tout de suite');
    });

    it('un lot qui mélange ajout, suppression et mise à jour garde les ajouts et les suppressions tels quels', async function () {
      await loadFixtureState();
      const s = store();
      await s.store.commit([{ op: 'add', table: 'Instance_Points', fields: { Titre: 'Neuf', Ordre: 4, Seance: 5 } }, upd(1, { Titre: 'Point A' }), { op: 'remove', table: 'Instance_Points', id: 2 }]);
      assertEqual(calls('AddRecord', 'Instance_Points').length, 1, 'l\'ajout part');
      assertEqual(calls('RemoveRecord', 'Instance_Points').length, 1, 'la suppression part');
      assertEqual(sent().length, 0, 'la mise à jour sans changement ne part pas');
    });

    it('une valeur d\'une autre forme (0 pour « aucune référence » face à une cellule vide) reste écrite : on n\'écarte jamais ce dont on n\'est pas sûr', async function () {
      await loadFixtureState();
      const s = store();
      s.raw.Instance_Points[0].Lie_a = null;
      await s.store.commit([upd(1, { Lie_a: 0 })]);
      assertEqual(sent().length, 1, 'écrit');
    });
  });

  describe('Balayage du code — chaque écriture d\'une ligne (UpdateRecord, BulkUpdateRecord) est classée (un nouveau chemin fait échouer ce test)', function () {
    // Où le widget écrit une LIGNE EXISTANTE, et pourquoi ce chemin n'envoie que ce qui change. Un chemin neuf dans un de ces fichiers, ou un fichier neuf, fait échouer le test :
    // il faut écrire le modifié (CoreWrite.changedFields / updateRow, ou un point de départ comparé) PUIS ajouter la ligne ici avec sa raison.
    const KNOWN = {
      // — fenêtres : le point de départ est la fiche à l'ouverture (CoreWrite) ; une fiche sans changement n'écrit rien —
      'js/components/person-modal.js': [1, 'fiche Personne : CoreWrite.changedFields contre la fiche ouverte'],
      'js/components/poste-modal.js': [1, 'fiche Poste : CoreWrite.changedFields contre la ligne enregistrée'],
      'js/components/ope-modal.js': [1, 'fiche Ligne OPE : CoreWrite.changedFields contre la ligne enregistrée'],
      'js/components/structure-modal.js': [1, 'fiche Structure : `toWrite`, seulement les colonnes différentes'],
      'js/components/project-modal.js': [1, 'fiche Projet : `_baseline` (audit E1), seulement les colonnes différentes'],
      // — page Instances : un seul point d'écriture, le magasin (instances-data.js, createStore.commit → onlyChanged) —
      'js/pages/instances-data.js': [1, 'magasin de la page Instances : onlyChanged() retire les colonnes identiques'],
      // — une seule cellule choisie par le geste, déjà gardée contre l'identique (statut, jalon, commentaire, note) —
      'js/pages/page-administratif.js': [6, 'une cellule par geste (+ la date de dernière action) ; saveProjectColumn / moveConv / advanceNotif sortent si la valeur est déjà là ; préférences d\'affichage'],
      'js/pages/page-installation.js': [2, 'jalon (moveJalon sort si identique), commentaire (blur sans changement = rien) ; préférences d\'affichage'],
      'js/pages/page-dashboard.js': [2, 'statut du projet (changeStatus sort si identique) ; préférences d\'affichage'],
      'js/pages/page-finance-notes.js': [2, 'texte de la note (save sort si le brouillon n\'est pas modifié) ; année choisie'],
      'js/pages/dashboard-bi.js': [2, 'configuration JSON d\'un graphique : un document, une écriture'],
      'js/pages/page-finance-v2.js': [1, 'réglages de la page (une colonne, écrite quand un réglage change) ; le type d\'une OPE passe par CoreWrite'],
      'js/pages/page-ope.js': [2, 'type des lignes OPE choisies (seulement celles qui changent) ; préférences d\'affichage'],
      // — import et contrôle de gestion : chaque opération porte les seules colonnes à corriger et leur « avant » —
      'js/pages/import-historique-logic.js': [7, 'opérations d\'import : fields = correctifs, before = ancien état ; lots'],
      'js/pages/import-lots-logic.js': [6, 'état d\'un lot et file d\'attente : une colonne d\'état par geste'],
      'js/pages/page-import-historique.js': [8, 'opérations d\'import et de contrôle (fields/before), brouillon, annulations'],
      'js/core/deletion-history.js': [5, 'fusion de doublons et annulation : seules les colonnes changées (`changed`), état de la trace'],
      // — état d'écran propre à l'utilisateur (ligne de préférences) : pas une donnée métier —
      'js/pages/page-projets.js': [1, 'préférences d\'affichage'],
      'js/pages/page-todo.js': [2, 'préférences d\'affichage et personne choisie'],
      'js/pages/page-annuaire.js': [1, 'préférences d\'affichage'],
      'js/pages/page-instances.js': [1, 'préférences d\'affichage'],
      // — technique : schéma, brouillons, formulaire de saisie —
      'js/core/grist-api.js': [4, 'schéma : descriptions, colonne affichée, conversion de colonne, options'],
      'js/core/undo.js': [3, 'annuler / rétablir : ne remet que les cellules du geste défait, jamais la ligne entière'],
      'js/core/source-guard.js': [1, 'garde-fou d\'Import_Financements : décrit l\'écriture permise, n\'en fait aucune'],
      'js/core/write-changed.js': [1, 'l\'outil commun lui-même (updateRow)'],
      'js/core/drafts.js': [1, 'brouillon de création de projet : une ligne par brouillon, réécrite en bloc par construction'],
      'js/pages/import-form.js': [6, 'formulaire Grist de l\'import : métadonnées _grist_*']
    };

    it('aucune écriture de ligne hors de la liste classée ; le nombre de chemins par fichier ne grossit pas sans décision', async function () {
      const html = await (await fetch('../index.html', { cache: 'no-store' })).text();
      const names = (html.match(/src="js\/[^"]+"/g) || []).map(src => src.slice(5, -1));
      assertTrue(names.length > 40, 'les scripts de index.html sont trouvés : ' + names.length);
      const found = {};
      await Promise.all(names.map(async name => {
        const code = await (await fetch('../' + name, { cache: 'no-store' })).text();
        const count = (code.match(/\[\s*'(?:UpdateRecord|BulkUpdateRecord)'\s*,/g) || []).length;
        if (count) found[name] = count;
      }));
      const unknown = Object.keys(found).filter(name => !KNOWN[name]);
      assertDeepEqual(unknown, [], 'écriture de ligne NOUVELLE dans un fichier non classé : n\'envoyer que ce qui change (CoreWrite, js/core/write-changed.js), puis le classer ici : ' + unknown.join(' ; '));
      const grown = Object.keys(found).filter(name => found[name] > KNOWN[name][0]);
      assertDeepEqual(grown, [], 'un fichier a gagné un chemin d\'écriture de ligne : n\'envoyer que ce qui change, puis monter son nombre ici (' + grown.map(name => `${name} : ${found[name]} au lieu de ${KNOWN[name][0]}`).join(' ; ') + ')');
    });

    it('la liste ne garde pas de fichier qui n\'écrit plus (chaque classement existe encore)', async function () {
      const html = await (await fetch('../index.html', { cache: 'no-store' })).text();
      const names = (html.match(/src="js\/[^"]+"/g) || []).map(src => src.slice(5, -1));
      const gone = Object.keys(KNOWN).filter(name => !names.includes(name));
      assertDeepEqual(gone, [], 'fichier classé mais absent de index.html : ' + gone.join(' ; '));
    });

    it('les fichiers classés « écrit le modifié par CoreWrite » l\'appellent vraiment', async function () {
      for (const name of ['js/components/person-modal.js', 'js/components/poste-modal.js', 'js/components/ope-modal.js', 'js/pages/instances-data.js']) {
        const code = await (await fetch('../' + name, { cache: 'no-store' })).text();
        assertTrue(/CoreWrite\.changedFields/.test(code), name + ' compare ce qu\'il écrit à ce que la ligne porte (CoreWrite.changedFields)');
      }
    });
  });
})();
