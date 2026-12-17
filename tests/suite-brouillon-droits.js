/**
 * Non-regression suite GÉNÉRALE : brouillon de projet enregistré au fil de l'eau + droits manquants annoncés dès l'ouverture de « Créer un projet » — 15/12/2026.
 *
 * Antoine (15/12/2026, après un « Création impossible : création de ligne refusée par une règle d'accès de Grist sur la table Projets » reçu APRÈS toute sa saisie) :
 * « on s'en rend compte trop tard : 1. pouvoir enregistrer en brouillon dans une table que le widget crée en tampon et les retrouver par user ; 2. que la modale indique dès le
 * départ, quand on fait nouveau projet, les erreurs de permissions qui bloqueront la saisie anyway » puis « la table brouillon, tant qu'à faire, elle save en temps réel dès qu'un
 * élément est saisi ».
 *
 * Ce que la suite garde (modules js/core/drafts.js, js/core/rights.js, js/components/project-draft-ui.js, branchés dans js/components/project-modal.js) :
 *  - le brouillon est écrit d'abord dans le navigateur (synchrone, marche sans aucun droit), puis dans Grist (table `Brouillons_Projets` créée au premier brouillon, une ligne par
 *    brouillon, auteur inscrit par Grist) ; jamais sur la pile Ctrl+Z, jamais dans une autre table, jamais retenté en boucle ;
 *  - une fiche ouverte puis refermée sans rien saisir ne laisse aucun brouillon ; en modification il n'y en a jamais ; un projet créé supprime le sien ; un refus le garde ;
 *  - reprendre un brouillon rend TOUTE la saisie (champs, cartes OPE, onglet) ;
 *  - un refus de Grist observé est retenu (session + navigateur) et dit à l'ouverture suivante, avec sa date ; une écriture du même droit qui réussit l'efface ; jamais d'essai
 *    d'écriture pour « tester » un droit ; une table vide ou absente n'est pas un droit manquant ;
 *  - zéro impasse : le message de refus porte « Réessayer », « Copier la demande » et « Voir les droits » ;
 *  - menus (Brouillons, Droits manquants) : `aria-haspopup` + `aria-expanded`, fermés par un clic ailleurs et par Échap.
 */
(function () {
  'use strict';

  const D = () => window.CoreDrafts;
  const R = () => window.CoreRights;
  const A = () => window.CoreAccess;
  const calls = () => window.__TEST_CALLS__;
  const modalEl = () => document.getElementById('cp-project-modal');
  const refInput = key => modalEl().querySelector(`[data-ref="${key}"]`);
  const q = selector => modalEl().querySelector(selector);
  const hidden = el => !el || el.hidden || el.classList.contains('cp-hidden');
  const STORAGE = 'suiviProjetInnovationS:brouillons';
  const DENIED = 'Blocked by table create access rules';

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
  const typeIn = (selector, value) => { const el = q(selector); setValue(el, value); fire(el, 'input'); };
  function fillRequired() {
    pickRef('Programme', 'Programme A', 'Programme A');
    typeIn('#cp-Projet', 'Mon nouveau projet');
    typeIn('#cp-Acronyme', 'MNP');
    typeIn('#cp-Description_rapide_projet', 'Description du projet de test');
    pickRef('Porteur_1', 'Alice', 'Alice Martin');
    pickRef('VP_porteur_signataire_notif', 'Bob', 'Bob Durand');
    pickRef('Accompagnateur', 'Bob', 'Bob Durand');
    pickRef('Instance_ratachee', 'Comité', 'Comité innovation#3 - 2026-03-15');
    typeIn('#cp-Date_limite_financement', '2027-01-15');
    q('.cp-chip-row [data-value="Creation de ligne"]').click();
    const fin = q('[data-fin="c2026_M10_Fonctionnement"]');
    setValue(fin, '1000'); fire(fin, 'input');
  }
  const save = () => q('[data-cp-save]').onclick();
  const drafts = () => D().list();
  const stored = () => { try { return JSON.parse(window.localStorage.getItem(window.CoreUtils.scopedKey(STORAGE)) || '{}'); } catch (err) { return {}; } };
  const storedKeys = () => Object.keys(stored().items || {});
  const draftWrites = () => calls().filter(c => c.table === 'Brouillons_Projets');
  // Les délais du brouillon sont réduits : un test n'attend pas des centaines de millisecondes.
  async function quick(run) {
    const was = { auto: window.ProjectDraftUi.settings.autosaveMs, grist: D().config.debounceMs };
    window.ProjectDraftUi.settings.autosaveMs = 5; D().config.debounceMs = 5;
    try { await run(); } finally { window.ProjectDraftUi.settings.autosaveMs = was.auto; D().config.debounceMs = was.grist; }
  }
  const settle = async () => { await wait(40); await D().flush(); await wait(20); await D().flush(); };
  // Refuse (comme Grist, avec son message) toute écriture dont le test dit qu'elle l'est ; les options passées (undo) sont consignées.
  async function withWrites({ deny = () => null }, run) {
    const api = window.grist.docApi, original = api.applyUserActions, sent = [];
    api.applyUserActions = function (actions, options) {
      sent.push({ actions, options });
      const why = deny(actions);
      if (why) return Promise.reject(new Error(why));
      return original.apply(this, arguments);
    };
    A().instrument(api);   // le refus vient « d'en dessous » : CoreAccess le voit comme un vrai refus de Grist
    try { await run(sent); } finally { api.applyUserActions = original; }
    return sent;
  }
  const writeProjects = fields => window.grist.docApi.applyUserActions([['AddRecord', 'Projets', null, fields || { Projet: 'x' }]]);
  const toastText = () => (document.getElementById('toast') || {}).textContent || '';
  const denyTable = (table, message) => actions => (actions.some(a => a[1] === table) ? message : null);
  const chip = name => q(`[data-cp-${name}]`);
  const click = el => { el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); };
  const popOpen = btn => btn.getAttribute('aria-expanded') === 'true';

  // ------------------------------------------------------------------------------------------------------------------------------------------------
  describe('Brouillons — le module (js/core/drafts.js) : navigateur d\'abord, Grist ensuite', function () {
    it('garder une saisie l\'écrit TOUT DE SUITE dans le navigateur, sans attendre ni appeler Grist', function () {
      D().save('k1', { titre: 'Projet A', donnees: '{"a":1}' });
      assertEqual(storedKeys().join(','), 'k1');
      assertEqual(calls().length, 0, 'aucun appel Grist avant le délai');
      assertEqual(D().status('k1').where, 'pending');
    });

    it('au premier brouillon le widget crée la table `Brouillons_Projets` (Auteur = formule d\'évènement user.Email, jamais écrit par le widget), puis la ligne ; la saisie suivante met la MÊME ligne à jour', async function () {
      await quick(async () => {
        D().save('k1', { titre: 'Projet A', donnees: '{"a":1}' });
        await settle();
        const table = calls().find(c => c.type === 'AddTable');
        assertTrue(!!table && table.table === 'Brouillons_Projets', 'table créée');
        const author = table.colDefs.find(col => col.id === 'Auteur');
        assertTrue(!!author, 'colonne Auteur');
        assertEqual(author.formula, 'user.Email'); assertEqual(author.isFormula, false); assertEqual(author.recalcWhen, 0);
        ['Cle', 'Titre', 'Donnees', 'Modifie', 'Refus'].forEach(col => assertTrue(table.colDefs.some(c => c.id === col), 'colonne ' + col));
        const added = calls().filter(c => c.type === 'AddRecord' && c.table === 'Brouillons_Projets');
        assertEqual(added.length, 1);
        assertEqual(added[0].fields.Cle, 'k1'); assertEqual(added[0].fields.Titre, 'Projet A'); assertEqual(added[0].fields.Donnees, '{"a":1}');
        assertTrue(!('Auteur' in added[0].fields), 'l\'auteur est inscrit par Grist, pas par le widget');
        assertEqual(D().status('k1').where, 'grist');

        D().save('k1', { titre: 'Projet A2', donnees: '{"a":2}' });
        await settle();
        assertEqual(calls().filter(c => c.type === 'AddRecord' && c.table === 'Brouillons_Projets').length, 1, 'pas de seconde ligne');
        assertEqual(calls().filter(c => c.type === 'AddTable').length, 1, 'la table n\'est créée qu\'une fois');
        const upd = calls().filter(c => c.type === 'UpdateRecord' && c.table === 'Brouillons_Projets');
        assertEqual(upd.length, 1); assertEqual(upd[0].fields.Donnees, '{"a":2}');
        assertEqual(D().status('k1').where, 'grist');
      });
    });

    it('chaque écriture du brouillon passe par applyUserActions(…, { undo: false }) : jamais sur la pile Ctrl+Z, jamais dans une autre table', async function () {
      await quick(async () => {
        const undoBefore = window.CoreUndo && window.CoreUndo.canUndo ? window.CoreUndo.canUndo() : false;
        const sent = await withWrites({}, async () => {
          D().save('k1', { titre: 'A', donnees: '{}' }); await settle();
          D().save('k1', { titre: 'B', donnees: '{"b":1}' }); await settle();
          await D().remove('k1');
        });
        assertTrue(sent.length >= 3, 'création de la table, ligne, mise à jour, suppression : ' + sent.length);
        sent.forEach(entry => {
          // La création de la table (structure : js/core/safe-schema.js) n'est jamais sur la pile Ctrl+Z (undo.js ne suit pas les actions de structure) ; les lignes, elles, portent undo:false.
          if (entry.actions[0][0] !== 'AddTable') assertTrue(!!entry.options && entry.options.undo === false, 'undo:false sur ' + entry.actions.map(a => a[0]).join('+'));
          entry.actions.forEach(a => assertEqual(a[1], 'Brouillons_Projets', 'seule table écrite : ' + a[0]));
        });
        if (window.CoreUndo && window.CoreUndo.canUndo) assertEqual(window.CoreUndo.canUndo(), undoBefore, 'rien sur la pile d\'annulation');
      });
    });

    it('Grist refuse la création de la table : le brouillon reste dans le navigateur, le dit avec la raison, et n\'est JAMAIS retenté en boucle', async function () {
      await quick(async () => {
        const sent = await withWrites({ deny: actions => (actions[0][0] === 'AddTable' ? 'Blocked by table structure access rules' : null) }, async () => {
          D().save('k1', { titre: 'A', donnees: '{"a":1}' }); await settle();
          D().save('k1', { titre: 'A', donnees: '{"a":2}' }); await settle();
          D().save('k2', { titre: 'B', donnees: '{"b":1}' }); await settle();
        });
        assertEqual(sent.length, 1, 'un seul essai pour toute la session : ' + sent.length);
        assertEqual(storedKeys().sort().join(','), 'k1,k2', 'rien n\'est perdu');
        const st = D().status('k1');
        assertEqual(st.where, 'local'); assertTrue(!!st.reason, 'la raison est dite');
        assertEqual(D().get('k1').donnees, '{"a":2}', 'la dernière saisie est gardée');
      });
    });

    it('« Réessayer » (retryRemote) renvoie à Grist ce qui n\'y est pas, une fois les droits obtenus', async function () {
      await quick(async () => {
        let deny = true;
        await withWrites({ deny: actions => (deny && actions[0][0] === 'AddTable' ? 'Blocked by table structure access rules' : null) }, async () => {
          D().save('k1', { titre: 'A', donnees: '{"a":1}' }); await settle();
          assertEqual(D().status('k1').where, 'local');
          deny = false;
          await D().retryRemote(); await settle();
        });
        assertEqual(D().status('k1').where, 'grist');
        assertEqual(calls().filter(c => c.type === 'AddRecord' && c.table === 'Brouillons_Projets').length, 1);
      });
    });

    it('le stockage du navigateur refusé ET Grist refusé : « non gardé », dit clairement', async function () {
      await quick(async () => {
        const proto = Object.getPrototypeOf(window.localStorage), original = proto.setItem;
        proto.setItem = function () { throw new Error('QuotaExceededError'); };
        try {
          await withWrites({ deny: () => 'Blocked by table structure access rules' }, async () => {
            D().save('k1', { titre: 'A', donnees: '{}' }); await settle();
          });
          const st = D().status('k1');
          assertEqual(st.where, 'none'); assertIncludes(st.reason, 'navigateur');
        } finally { proto.setItem = original; }
      });
    });

    it('supprimer un brouillon le retire du navigateur ET de Grist ; « Annuler » le rend tel quel', async function () {
      await quick(async () => {
        D().save('k1', { titre: 'A', donnees: '{"a":1}' }); await settle();
        const gone = await D().remove('k1');
        assertEqual(storedKeys().length, 0);
        assertEqual(calls().filter(c => c.type === 'RemoveRecord' && c.table === 'Brouillons_Projets').length, 1);
        assertEqual((await drafts()).length, 0);
        D().restore(gone); await settle();
        const back = await drafts();
        assertEqual(back.length, 1); assertEqual(back[0].donnees, '{"a":1}'); assertEqual(back[0].titre, 'A');
        assertEqual(D().status('k1').where, 'grist', 'renvoyé à Grist');
      });
    });

    it('« par user » : la liste ne montre que MES brouillons (adresse du compte), jamais ceux d\'une autre personne ; ceux créés depuis un autre ordinateur y sont', async function () {
      await quick(async () => {
        window.__mockSetTable('Brouillons_Projets', {
          id: [1, 2, 3],
          Cle: ['autre-pc', 'd-un-autre', 'sans-auteur'],
          Auteur: ['moi@exemple.fr', 'quelquun@exemple.fr', ''],
          Titre: ['Depuis mon autre PC', 'Brouillon de quelqu\'un d\'autre', 'Sans auteur'],
          Donnees: ['{"v":1}', '{"v":1}', '{"v":1}'],
          Modifie: [1800000000, 1800000100, 1800000200],
          Refus: ['', '', '']
        });
        window.CoreAccess.setIdentity({ email: 'moi@exemple.fr' });
        const list = await drafts();
        assertEqual(list.map(item => item.cle).join(','), 'autre-pc', 'seul le mien');
        assertEqual(list[0].where, 'grist');
        assertEqual(storedKeys().join(','), 'autre-pc', 'gardé aussi dans ce navigateur (la liste reste juste sans Grist)');
      });
    });

    it('la ligne de Grist plus récente (modifiée depuis un autre ordinateur) l\'emporte sur la copie d\'ici ; une ligne retirée à la main de Grist est renvoyée au prochain enregistrement', async function () {
      await quick(async () => {
        D().save('k1', { titre: 'Ancien', donnees: '{"v":1}' }); await settle();
        const id = (await window.grist.docApi.fetchTable('Brouillons_Projets')).id[0];
        window.__mockSetTable('Brouillons_Projets', { id: [id], Cle: ['k1'], Auteur: [''], Titre: ['Récent'], Donnees: ['{"v":2}'], Modifie: [Date.now() / 1000 + 100], Refus: [''] });
        let list = await drafts();
        assertEqual(list[0].titre, 'Récent'); assertEqual(list[0].donnees, '{"v":2}');
        window.__mockSetTable('Brouillons_Projets', { id: [], Cle: [], Auteur: [], Titre: [], Donnees: [], Modifie: [], Refus: [] });
        list = await drafts();
        assertEqual(list.length, 1, 'le navigateur garde la saisie');
        assertEqual(list[0].where, 'local', 'plus dans Grist : dit « local »');
      });
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------------------------
  describe('Brouillons — dans la fenêtre « Créer un projet » (enregistrement au fil de l\'eau)', function () {
    it('une fiche ouverte puis refermée sans rien saisir ne laisse AUCUN brouillon, ni appel à Grist', async function () {
      await quick(async () => {
        await loadFixtureState();
        window.ProjectModal.open();
        await settle();
        modalEl().classList.add('cp-hidden');
        await settle();
        assertEqual(storedKeys().length, 0);
        assertEqual(draftWrites().length, 0);
        assertTrue(hidden(chip('draft-state')), 'aucune pastille d\'état');
        assertTrue(hidden(chip('drafts')), 'aucune pastille « Brouillons »');
      });
    });

    it('dès le premier élément saisi : brouillon dans le navigateur puis dans Grist, pastille « ✓ Brouillon enregistré », menu « Brouillons 1 » ; chaque saisie met la même ligne à jour', async function () {
      await quick(async () => {
        await loadFixtureState();
        window.ProjectModal.open();
        typeIn('#cp-Acronyme', 'MNP');
        await wait(30);
        assertEqual(storedKeys().length, 1, 'écrit dans le navigateur dès la frappe');
        await settle();
        assertEqual(draftWrites().filter(c => c.type === 'AddRecord').length, 1, 'une ligne dans Grist');
        assertIncludes(chip('draft-state').textContent, 'Brouillon enregistré');
        assertFalse(chip('draft-state').hidden);
        assertEqual(chip('drafts').textContent.trim(), 'Brouillons 1');
        const first = D().get(storedKeys()[0]);
        assertEqual(first.titre, 'MNP', 'titre = acronyme du projet');

        typeIn('#cp-Projet', 'Un titre complet');
        await settle();
        assertEqual(draftWrites().filter(c => c.type === 'AddRecord').length, 1, 'toujours une seule ligne');
        assertTrue(draftWrites().some(c => c.type === 'UpdateRecord'), 'mise à jour de la ligne');
        assertEqual(storedKeys().length, 1, 'un seul brouillon');
        assertIncludes(D().get(storedKeys()[0]).donnees, 'Un titre complet');
      });
    });

    it('en MODIFICATION d\'un projet : jamais de brouillon (celui-ci ne sert qu\'à la création)', async function () {
      await quick(async () => {
        const tables = await loadFixtureState();
        window.ProjectModal.open(tables.Projets[0]);
        typeIn('#cp-Acronyme', 'AUTRE');
        await settle();
        assertEqual(storedKeys().length, 0);
        assertEqual(draftWrites().length, 0);
        assertTrue(hidden(chip('draft-state')) && hidden(chip('drafts')) && hidden(chip('rights')), 'rien dans l\'en-tête en modification');
      });
    });

    it('le projet est créé : son brouillon disparaît (navigateur et Grist) et la fermeture n\'en refait pas un autre', async function () {
      await quick(async () => {
        await loadFixtureState();
        window.ProjectModal.open();
        fillRequired();
        await settle();
        assertEqual(storedKeys().length, 1, 'brouillon en cours');
        await save();
        await settle();
        assertEqual(calls().filter(c => c.type === 'AddRecord' && c.table === 'Projets').length, 1, 'projet créé');
        assertTrue(modalEl().classList.contains('cp-hidden'), 'fenêtre fermée');
        assertEqual(storedKeys().length, 0, 'plus aucun brouillon dans le navigateur');
        assertEqual((await drafts()).length, 0, 'ni dans la liste');
        assertEqual((await window.grist.docApi.fetchTable('Brouillons_Projets')).id.length, 0, 'ni dans Grist');
      });
    });

    it('création lancée tout de suite après la saisie (avant tout enregistrement automatique) : aucun brouillon ne survit à la fermeture de la fenêtre', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      fillRequired();
      await save();   // délais réels : l'enregistrement automatique n'a pas eu le temps de passer
      await wait(30);
      assertEqual(calls().filter(c => c.type === 'AddRecord' && c.table === 'Projets').length, 1, 'projet créé');
      assertTrue(modalEl().classList.contains('cp-hidden'));
      assertEqual(storedKeys().length, 0, 'la fermeture ne refait pas de brouillon du projet qui vient d\'être créé');
      await wait(700);
      assertEqual(draftWrites().length, 0, 'et rien n\'est écrit dans Grist');
      assertEqual(toastText().includes('Brouillon gardé'), false, 'aucun « Brouillon gardé » après une création réussie');
    });

    it('création REFUSÉE par Grist : la saisie reste en brouillon, avec la raison du refus', async function () {
      await quick(async () => {
        await loadFixtureState();
        window.ProjectModal.open();
        fillRequired();
        await settle();
        await withWrites({ deny: denyTable('Projets', DENIED) }, async () => { await save(); await settle(); });
        assertEqual(calls().filter(c => c.type === 'AddRecord' && c.table === 'Projets').length, 0, 'rien créé');
        assertFalse(modalEl().classList.contains('cp-hidden'), 'la fenêtre reste ouverte');
        assertEqual(storedKeys().length, 1, 'brouillon gardé');
        const kept = D().get(storedKeys()[0]);
        assertTrue(!!kept.refus, 'raison du refus gardée');
        assertIncludes(kept.donnees, 'Mon nouveau projet');
        const row = (await window.grist.docApi.fetchTable('Brouillons_Projets'));
        assertTrue(row.Refus.some(text => !!text), 'la raison est aussi dans la table pour la personne qui gère les droits');
      });
    });

    it('fermer la fenêtre avec une saisie garde le brouillon et le dit (toast) ; la rouvrir le propose dans « Brouillons »', async function () {
      await quick(async () => {
        await loadFixtureState();
        window.ProjectModal.open();
        typeIn('#cp-Acronyme', 'GARDE');
        await wait(30);
        modalEl().classList.add('cp-hidden');
        await settle();
        assertEqual(storedKeys().length, 1);
        assertIncludes(toastText(), 'Brouillon gardé');
        window.ProjectModal.open();
        await settle();
        assertEqual(chip('drafts').textContent.trim(), 'Brouillons 1');
        assertTrue(hidden(chip('draft-state')), 'une fiche neuve n\'est pas encore un brouillon');
        assertEqual(modalEl().querySelector('#cp-Acronyme').value, '', 'fiche vierge');
      });
    });

    it('reprendre un brouillon rend TOUTE la saisie : champs, personnes, budget, carte OPE 2, onglet ; sans écraser par des valeurs par défaut ni refaire de brouillon', async function () {
      await quick(async () => {
        await loadFixtureState();
        window.ProjectModal.open();
        fillRequired();
        q('[data-ope-add]').click();
        const second = modalEl().querySelectorAll('.cp-ope')[1];
        assertTrue(!!second, 'seconde carte OPE');
        const fin2 = second.querySelector('[data-fin]');
        const fin2Key = fin2 && fin2.getAttribute('data-fin');
        assertTrue(!!fin2, 'budget de la carte 2');
        setValue(fin2, '2500'); fire(fin2, 'input');
        q('[data-cp-tab="budget"]').click();
        await settle();
        const before = storedKeys();
        assertEqual(before.length, 1);
        const key = before[0];
        const snapshot = D().get(key).donnees;
        const countBefore = draftWrites().length;
        modalEl().classList.add('cp-hidden');
        await settle();
        window.ProjectModal.open();
        await settle();
        click(chip('drafts')); await wait(20);
        const resume = q(`[data-draft="${key}"] [data-draft-open]`);
        assertTrue(!!resume, 'bouton « Reprendre »');
        click(resume);
        await wait(30);
        assertEqual(q('#cp-Projet').value, 'Mon nouveau projet');
        assertEqual(q('#cp-Acronyme').value, 'MNP');
        assertEqual(refInput('Porteur_1').value, 'Alice Martin');
        assertEqual(refInput('Instance_ratachee').value, 'Comité innovation#3 - 2026-03-15');
        assertEqual(q('#cp-Description_rapide_projet').value, 'Description du projet de test');
        assertEqual(modalEl().querySelectorAll('.cp-ope').length, 2, 'les deux cartes OPE');
        assertEqual(modalEl().querySelectorAll('.cp-ope')[1].querySelector(`[data-fin="${fin2Key}"]`).value.replace(/\s/g, ''), '2500');
        assertEqual(modalEl().dataset.activeTab, 'budget', 'l\'onglet où l\'on était');
        assertEqual(D().get(key).donnees, snapshot, 'la reprise ne réécrit pas le brouillon');
        assertEqual(storedKeys().length, 1, 'toujours un seul brouillon');
        assertEqual(chip('draft-state').hidden, false, 'le brouillon repris est le brouillon en cours');
        // Le projet repris s'enregistre tel que saisi.
        await save();
        const created = calls().filter(c => c.type === 'AddRecord' && c.table === 'Projets');
        assertEqual(created.length, 1);
        assertEqual(created[0].fields.Acronyme, 'MNP');
        assertEqual(storedKeys().length, 0, 'le projet créé supprime le brouillon repris');
        assertTrue(countBefore >= 0);
      });
    });

    it('supprimer un brouillon depuis le menu : retiré (navigateur + Grist), « Annuler » le rend', async function () {
      await quick(async () => {
        await loadFixtureState();
        D().save('autre', { titre: 'Brouillon d\'avant', donnees: JSON.stringify({ v: 1, tab: 'general', fields: { Acronyme: 'AVANT' }, opes: [], details: [], conv: {} }) });
        await settle();
        window.ProjectModal.open();
        await settle();
        click(chip('drafts')); await wait(30);
        const row = q('[data-draft="autre"]');
        assertTrue(!!row, 'ligne du brouillon');
        click(row.querySelector('[data-draft-del]')); await wait(40);
        assertEqual(storedKeys().length, 0);
        const undo = q('[data-draft="autre"] [data-draft-undo]');
        assertTrue(!!undo, 'bouton « Annuler » sur la ligne supprimée');
        click(undo); await wait(40);
        assertEqual(storedKeys().join(','), 'autre');
      });
    });

    it('un brouillon illisible (JSON cassé) ne casse pas l\'ouverture : message clair, fiche vierge', async function () {
      await quick(async () => {
        await loadFixtureState();
        D().save('casse', { titre: 'Cassé', donnees: '{pas du json' });
        window.ProjectModal.open(null, { draft: D().get('casse') });
        await wait(30);
        assertFalse(modalEl().classList.contains('cp-hidden'), 'la fenêtre s\'ouvre quand même');
        assertEqual(q('#cp-Acronyme').value, '');
        assertTrue(/illisible|brouillon/i.test(toastText()), 'le dit : ' + toastText());
      });
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------------------------
  describe('Droits manquants — dits dès l\'ouverture de « Créer un projet », avant toute saisie (js/core/rights.js)', function () {
    const refuseCreate = async () => {
      await withWrites({ deny: denyTable('Projets', DENIED) }, async () => {
        try { await writeProjects(); } catch (err) { /* refus attendu */ }
      });
    };

    it('aucun refus connu : rien n\'est affiché (pas de pastille inutile) et AUCUNE écriture d\'essai ne part', async function () {
      await loadFixtureState();
      window.ProjectModal.open();
      await wait(30);
      assertTrue(hidden(chip('rights')), 'pas de pastille');
      assertEqual(R().count(), 0);
      assertEqual(calls().filter(c => c.type !== 'AddTable' || c.table !== 'Brouillons_Projets').length, 0, 'rien n\'est écrit pour « tester » un droit');
    });

    it('un refus de création dans Projets est retenu avec sa date, et annoncé à l\'ouverture suivante : « 1 droit manquant », ligne « Créer un projet · Refusé par Grist · 15/12 à … »', async function () {
      await loadFixtureState();
      await refuseCreate();
      assertEqual(R().count(), 1);
      assertTrue(!!window.localStorage.getItem(window.CoreUtils.scopedKey('suiviProjetInnovationS:refus')), 'retenu dans le navigateur (survit au rechargement)');
      window.ProjectModal.open();
      await wait(30);
      assertFalse(chip('rights').hidden, 'pastille visible dès l\'ouverture');
      assertEqual(chip('rights').textContent.trim(), '1 droit manquant');
      click(chip('rights')); await wait(20);
      const pop = q('[data-cp-rights-pop]');
      assertFalse(pop.hidden);
      const row = pop.querySelector('[data-right="Projets|create"]');
      assertTrue(!!row, 'ligne Projets|create');
      assertIncludes(row.textContent, 'Créer un projet');
      assertIncludes(row.textContent, 'Refusé par Grist');
      assertTrue(/\d{2}\/\d{2}(\/\d{4})? à \d{2}:\d{2}/.test(row.textContent), 'avec la date : ' + row.textContent);
    });

    it('le refus survit au rechargement de la page : mémoire de la session perdue, le navigateur le rend avec sa date, et la pastille revient à l\'ouverture', async function () {
      await loadFixtureState();
      await refuseCreate();
      const at = R().rows()[0].at;
      R()._reload();
      assertEqual(R().count(), 1, 'relu depuis le navigateur');
      assertEqual(R().rows()[0].at, at, 'avec sa date');
      window.ProjectModal.open(); await wait(30);
      assertEqual(chip('rights').textContent.trim(), '1 droit manquant');
    });

    it('« Droit obtenu » l\'oublie à la main ; une écriture du MÊME droit qui réussit l\'efface seule (les droits ont été corrigés)', async function () {
      await loadFixtureState();
      await refuseCreate();
      window.ProjectModal.open(); await wait(30);
      click(chip('rights')); await wait(20);
      click(q('[data-right="Projets|create"] [data-right-ok]')); await wait(20);
      assertEqual(R().count(), 0);
      assertTrue(hidden(chip('rights')), 'pastille retirée');

      await refuseCreate();
      assertEqual(R().count(), 1);
      await writeProjects({ Projet: 'ok' });   // réussit : le droit est là
      assertEqual(R().count(), 0, 'effacé par une écriture réussie');
    });

    it('un refus d\'un AUTRE droit ou d\'une AUTRE table n\'efface pas le refus connu ; un refus hors création de projet (Kanban, To Do…) n\'est pas annoncé', async function () {
      await loadFixtureState();
      await refuseCreate();
      await window.grist.docApi.applyUserActions([['AddRecord', 'Lignes_OPE', null, { N_OPE: 'OPE-2026-999' }]]).catch(() => null);
      assertEqual(R().count(), 1, 'une réussite dans Lignes_OPE n\'efface pas le refus de Projets');
      await withWrites({ deny: denyTable('Notifications', 'Blocked by table update access rules') }, async () => {
        try { await window.grist.docApi.applyUserActions([['UpdateRecord', 'Notifications', 1, { A: 1 }]]); } catch (err) { /* refus */ }
      });
      assertEqual(R().rows().map(r => r.table).join(','), 'Projets', 'seule la création de projet est annoncée');
    });

    it('une table que la fiche doit lire (Programmes, Annuaire, Suivi_Instance) et que Grist cache à ce compte est dite « illisible » ; une table VIDE ou ABSENTE n\'est pas un droit manquant', async function () {
      await loadFixtureState();
      A().noteReadFailure('Programmes', new Error('Blocked by table read access rules'));
      A().noteReadFailure('Annuaire', new Error('Mock Grist: unknown table Annuaire'));
      const rows = R().rows();
      assertEqual(rows.map(r => r.table).join(','), 'Programmes', 'seule la table refusée : ' + rows.map(r => r.table).join(','));
      assertEqual(rows[0].state, 'unreadable');
      window.ProjectModal.open(); await wait(30);
      assertEqual(chip('rights').textContent.trim(), '1 droit manquant');
    });

    it('« Copier la demande » écrit un message prêt à envoyer (qui, quoi, la date, le message de Grist) dans le presse-papiers', async function () {
      await loadFixtureState();
      await refuseCreate();
      const text = R().requestText();
      assertIncludes(text, 'Bonjour');
      assertIncludes(text, 'créer des lignes dans la table Projets');
      assertIncludes(text, 'Merci');
      assertIncludes(text, DENIED, 'le message d\'origine de Grist y est');
      let copied = null;
      const original = window.navigator.clipboard;
      Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: { writeText: async value => { copied = value; } } });
      try {
        window.ProjectModal.open(); await wait(30);
        click(chip('rights')); await wait(20);
        click(q('[data-right-copy]')); await wait(30);
        assertEqual(copied, text, 'le texte copié est celui de la demande');
      } finally { Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: original }); }
    });

    it('en MODIFICATION d\'un projet, la pastille ne s\'affiche pas (elle ne concerne que la création)', async function () {
      const tables = await loadFixtureState();
      await refuseCreate();
      window.ProjectModal.open(tables.Projets[0]); await wait(30);
      assertTrue(hidden(chip('rights')));
    });

    it('la table des brouillons ne fait jamais apparaître de ⚠ « accès » (table silencieuse), même refusée', async function () {
      await quick(async () => {
        await withWrites({ deny: () => 'Blocked by table structure access rules' }, async () => {
          D().save('k1', { titre: 'A', donnees: '{}' }); await settle();
        });
        assertEqual(A().problems().filter(p => p.table === 'Brouillons_Projets').length, 0);
        assertEqual(R().count(), 0, 'et pas un « droit manquant » de création de projet');
      });
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------------------------
  describe('Message de refus : zéro impasse — chaque refus porte les boutons qui règlent le problème', function () {
    async function refusedCreation() {
      await loadFixtureState();
      window.ProjectModal.open();
      fillRequired();
      await settle();
      await withWrites({ deny: denyTable('Projets', DENIED) }, async () => { await save(); await settle(); });
    }

    it('refus de droits : « Réessayer » (primaire), « Copier la demande » et « Voir les droits » à côté du message, et « Votre saisie est gardée en brouillon »', async function () {
      await quick(async () => {
        await refusedCreation();
        const box = q('#cp-project-error');
        assertIncludes(box.textContent, 'Création impossible');
        assertTrue(!!box.querySelector('[data-cp-retry]'), 'Réessayer');
        assertTrue(!!box.querySelector('[data-cp-copy-request]'), 'Copier la demande');
        assertTrue(!!box.querySelector('[data-cp-see-rights]'), 'Voir les droits');
        assertIncludes(box.textContent, 'gardée en brouillon');
        assertTrue(box.querySelector('[data-cp-retry]').classList.contains('is-primary'), 'Réessayer est le bouton principal');
      });
    });

    it('« Réessayer » renvoie l\'enregistrement (un projet créé une fois les droits donnés) ; les boutons ne s\'accumulent pas', async function () {
      await quick(async () => {
        await refusedCreation();
        click(q('#cp-project-error [data-cp-retry]'));
        await wait(40);
        assertEqual(calls().filter(c => c.type === 'AddRecord' && c.table === 'Projets').length, 1, 'projet créé au nouvel essai');
        assertTrue(modalEl().classList.contains('cp-hidden'));
        assertEqual(storedKeys().length, 0, 'brouillon consommé');
      });
    });

    it('« Copier la demande » du message copie la demande ET les autres droits déjà refusés ; « Voir les droits » ouvre le panneau d\'accès', async function () {
      await quick(async () => {
        await refusedCreation();
        let copied = null, opened = 0;
        const original = window.navigator.clipboard, openPanel = A().openPanel;
        Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: { writeText: async value => { copied = value; } } });
        A().openPanel = () => { opened += 1; };
        try {
          click(q('#cp-project-error [data-cp-copy-request]')); await wait(30);
          assertIncludes(copied || '', 'Projets');
          click(q('#cp-project-error [data-cp-see-rights]'));
          assertEqual(opened, 1);
        } finally { Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: original }); A().openPanel = openPanel; }
      });
    });

    it('un échec qui n\'est PAS un refus de droits (réseau…) a quand même « Réessayer », sans demande de droits', async function () {
      await quick(async () => {
        await loadFixtureState();
        window.ProjectModal.open();
        fillRequired();
        await settle();
        await withWrites({ deny: denyTable('Projets', 'Network error') }, async () => { await save(); await settle(); });
        const box = q('#cp-project-error');
        assertTrue(!!box.querySelector('[data-cp-retry]'));
        assertFalse(!!box.querySelector('[data-cp-copy-request]'), 'pas de demande de droits pour une panne');
      });
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------------------------
  describe('Menus de l\'en-tête (Brouillons, Droits manquants) : ouverts/fermés comme tous les menus du widget', function () {
    async function openWithBoth() {
      await loadFixtureState();
      await withWrites({ deny: denyTable('Projets', DENIED) }, async () => { try { await writeProjects(); } catch (err) { /* refus */ } });
      D().save('k1', { titre: 'A', donnees: JSON.stringify({ v: 1, tab: 'general', fields: { Acronyme: 'A' }, opes: [], details: [], conv: {} }) });
      window.ProjectModal.open();
      await wait(40);
    }

    it('chaque bouton porte aria-haspopup + aria-expanded ; un clic ouvre, un second ferme', async function () {
      await openWithBoth();
      [['drafts', 'menu'], ['rights', 'dialog']].forEach(([name, kind]) => {
        const b = chip(name);
        assertFalse(b.hidden, name + ' visible');
        assertEqual(b.getAttribute('aria-haspopup'), kind);
        assertEqual(b.getAttribute('aria-expanded'), 'false');
        click(b); assertTrue(popOpen(b), name + ' ouvert');
        click(b); assertFalse(popOpen(b), name + ' refermé');
      });
    });

    it('un clic ailleurs (en-tête de la fenêtre, fond, autre page) et Échap ferment le menu', async function () {
      await openWithBoth();
      for (const name of ['drafts', 'rights']) {
        const b = chip(name);
        click(b); assertTrue(popOpen(b));
        document.body.dispatchEvent(new MouseEvent('click', { bubbles: true })); assertFalse(popOpen(b), name + ' : clic ailleurs');
        click(b); assertTrue(popOpen(b));
        q('.cp-head h2').dispatchEvent(new MouseEvent('click', { bubbles: true })); assertFalse(popOpen(b), name + ' : clic sur le titre');
        click(b); assertTrue(popOpen(b));
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); assertFalse(popOpen(b), name + ' : Échap');
        assertFalse(modalEl().classList.contains('cp-hidden'), 'Échap ferme le menu, pas la fenêtre');
      }
    });

    it('un seul menu ouvert à la fois : ouvrir l\'un ferme l\'autre', async function () {
      await openWithBoth();
      click(chip('drafts')); assertTrue(popOpen(chip('drafts')));
      click(chip('rights'));
      assertTrue(popOpen(chip('rights')));
      assertFalse(popOpen(chip('drafts')), 'le premier est refermé par le clic sur l\'autre');
    });

    it('refermer la fenêtre ferme aussi les menus', async function () {
      await openWithBoth();
      click(chip('drafts')); assertTrue(popOpen(chip('drafts')));
      modalEl().classList.add('cp-hidden'); await wait(20);
      assertFalse(popOpen(chip('drafts')));
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------------------------
  describe('Brouillons et droits — garde-fous de code (rien d\'écrit en douce)', function () {
    async function source(path) { const res = await fetch(path); return res.text(); }

    it('drafts.js n\'écrit que dans Brouillons_Projets, toujours en { undo: false } ; aucun AddRecord/UpdateRecord ailleurs', async function () {
      const text = await source('../js/core/drafts.js');
      assertTrue(/applyUserActions\(actions, \{ undo: false \}\)/.test(text), 'applyUserActions avec undo:false');
      const actionLines = text.split('\n').filter(line => /\['(AddRecord|UpdateRecord|RemoveRecord|BulkUpdateRecord|AddTable|AddColumn)'/.test(line));
      assertTrue(actionLines.length >= 3, 'les écritures existent');
      actionLines.forEach(line => assertTrue(line.includes('TABLE'), 'écriture hors de la table des brouillons : ' + line.trim()));
    });

    it('rights.js n\'écrit jamais dans Grist (il retient ce qui a été VU : aucun essai d\'écriture pour tester un droit)', async function () {
      const text = await source('../js/core/rights.js');
      assertFalse(/applyUserActions|addRecord|updateRecord|AddRecord|UpdateRecord|RemoveRecord/.test(text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')), 'aucune écriture');
    });

    it('la table des brouillons est « silencieuse » dans le diagnostic d\'accès et hors pile Ctrl+Z', async function () {
      const access = await source('../js/core/access-diagnostic.js');
      assertTrue(/QUIET_TABLE\s*=\s*\/\^Brouillons_Projets\$\//.test(access), 'table silencieuse');
      const undo = await source('../js/core/undo.js');
      assertTrue(/Brouillons_Projets/.test(undo), 'table hors pile d\'annulation');
    });

    it('le brouillon ne vit que dans la création : snapshot nul hors création, consommé après la création, refus gardé', async function () {
      const text = await source('../js/components/project-modal.js');
      assertTrue(/function draftSnapshot\(m, refs\) \{\s*if \(\(m\.dataset\.mode \|\| 'create'\) !== 'create'\) return null;/.test(text), 'pas de brouillon hors création');
      assertTrue(text.includes("m._draft.consumed()"), 'consommé');
      assertTrue(text.includes('m._draft.refused(e)') && text.includes('m._draft.failureActions('), 'refus gardé + boutons');
    });
  });
})();
