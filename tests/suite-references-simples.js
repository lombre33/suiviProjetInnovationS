/**
 * Non-regression suite : colonnes texte passées en références (30/11/2026, règle d'Antoine : « de manière générale on essaie de ne travailler que sur des
 * références pour avoir une donnée structurée et bien organisée »). Trois groupes, ceux de l'inventaire jugés simples :
 *  - Preferences_Widget.Inst_instance (dernière instance ouverte) : l'identifiant était écrit en texte → Ref:Instances ;
 *  - Preferences_Widget.Todo_personne (« C'est moi » de la page To Do) : idem → Ref:Annuaire ;
 *  - Instances.Modele_invitation / _invitation_specifique / Modele_CR / Modele_notification / Modele_courrier_notification : le nom d'un modèle Publipostage+
 *    → Ref vers la table des modèles (Publipostage_Templates ou Publipostage_Modeles).
 * Une colonne déjà créée en texte est convertie EN PLACE (CoreGrist.convertToReference), sans perdre sa valeur ; une valeur qui ne correspond à rien
 * bloque la conversion d'un modèle (rien n'est écrit) et se vide pour une préférence d'écran. Le widget lit et écrit encore le texte quand la conversion n'a
 * pas pu se faire (droits, modèle introuvable).
 */
(function () {
  'use strict';

  const calls = type => window.__TEST_CALLS__.filter(call => call.type === type);
  const D = () => window.InstancesData;
  const toastText = () => document.getElementById('toast').textContent;

  // Métadonnées Grist d'un petit document : { Table: { colonne: 'Type' } }, lues par CoreGrist.loadColumnDescriptions (types, colonnes connues).
  async function installMeta(spec) {
    const tableIds = Object.keys(spec);
    const tables = { id: tableIds.map((_, i) => i + 1), tableId: tableIds };
    const cols = { id: [], parentId: [], colId: [], type: [], description: [], widgetOptions: [], isFormula: [], formula: [], visibleCol: [], displayCol: [], parentPos: [] };
    tableIds.forEach((tableId, t) => {
      Object.keys(spec[tableId]).forEach(colId => {
        const n = cols.id.length + 1;
        cols.id.push(n); cols.parentId.push(t + 1); cols.colId.push(colId); cols.type.push(spec[tableId][colId]); cols.description.push('');
        cols.widgetOptions.push(''); cols.isFormula.push(false); cols.formula.push(''); cols.visibleCol.push(0); cols.displayCol.push(0); cols.parentPos.push(n);
      });
    });
    window.__mockSetTable('_grist_Tables', tables);
    window.__mockSetTable('_grist_Tables_column', cols);
    await window.CoreGrist.loadColumnDescriptions();
  }
  window.__installColumnMeta = installMeta;
  const column = async (table, colId) => (await window.grist.docApi.fetchTable(table))[colId];
  const cacheRowId = id => { try { localStorage.setItem('suiviProjetInnovationS:prefsRowId', String(id)); } catch (err) { /* ignore */ } };

  const MODEL_IDS = ['Modele_invitation', 'Modele_invitation_specifique', 'Modele_CR', 'Modele_notification', 'Modele_courrier_notification'];
  const textModels = () => Object.fromEntries(MODEL_IDS.map(id => [id, 'Text']));
  const PREFS_META = { Email_utilisateur: 'Text', Inst_instance: 'Text', Inst_seances: 'Text', Inst_etape: 'Text', Inst_vue_ensemble: 'Text', Inst_odj_vue: 'Text', Inst_cadre: 'Text', Inst_tri_invites: 'Text', Inst_notif_vue: 'Text', Inst_messagerie: 'Text', Inst_notif_large: 'Text', Inst_notif_programmes: 'Text', Inst_recap: 'Text' };
  const TEMPLATES = () => ({ id: [7, 9], Name: ['Invitation CTO', 'Invitation invité'], TemplateType: ['email', 'email'] });

  // ===========================================================================================================
  describe('Références plutôt que texte — conversion en place d\'une colonne texte (CoreGrist.convertToReference)', function () {
    const SPEC = { id: 'Inst_instance', type: 'Ref:Instances', display: { column: 'Instances' } };

    it('une colonne texte qui porte des identifiants devient une référence ; chaque valeur est gardée, un identifiant disparu est vidé, la colonne affichée est réglée', async function () {
      await installMeta({ Preferences_Widget: { Inst_instance: 'Text' }, Instances: { Instances: 'Text' } });
      window.__mockSetTable('Preferences_Widget', { id: [1, 2, 3], Inst_instance: ['2', '99', ''] });
      window.__mockSetTable('Instances', { id: [1, 2, 3], Instances: ['CTO Innovation', 'Comité innovation', 'COPIL'] });
      const result = await window.CoreGrist.convertToReference('Preferences_Widget', SPEC, { lenient: true, match: window.CoreGrist.matchById });
      assertEqual(result.status, 'converted');
      assertEqual(calls('ModifyColumn').length, 1);
      assertEqual(calls('ModifyColumn')[0].colInfo.type, 'Ref:Instances', 'type posé sur la colonne existante, jamais une colonne neuve');
      assertDeepEqual(await column('Preferences_Widget', 'Inst_instance'), [2, 0, 0], 'l\'identifiant « 2 » est gardé, « 99 » (instance disparue) et le vide deviennent « aucune »');
      assertEqual(window.CoreGrist.columnType('Preferences_Widget', 'Inst_instance'), 'Ref:Instances', 'le type connu est tenu à jour');
      assertEqual(calls('SetDisplayFormula').filter(c => c.table === 'Preferences_Widget')[0].formula, '$Inst_instance.Instances', 'colonne affichée : le nom de l\'instance, pas un numéro');
    });

    it('une seule tentative : une colonne déjà en référence ne réécrit rien, et un échec ne se rejoue pas pendant la session', async function () {
      await installMeta({ Preferences_Widget: { Inst_instance: 'Ref:Instances' }, Instances: { Instances: 'Text' } });
      window.__mockSetTable('Preferences_Widget', { id: [1], Inst_instance: [2] });
      assertEqual((await window.CoreGrist.convertToReference('Preferences_Widget', SPEC)).status, 'already');
      assertEqual(window.__TEST_CALLS__.length, 0, 'aucune écriture');
      // Colonne texte, cible illisible : « failed » une fois, puis « skipped » (aucun nouvel essai).
      await installMeta({ Preferences_Widget: { Inst_instance: 'Text' } });
      window.__mockSetTable('Preferences_Widget', { id: [1], Inst_instance: ['2'] });
      const first = await window.CoreGrist.convertToReference('Preferences_Widget', SPEC, { match: window.CoreGrist.matchById });
      assertEqual(first.status, 'failed', 'la table Instances n\'existe pas : conversion impossible, sans exception');
      assertEqual((await window.CoreGrist.convertToReference('Preferences_Widget', SPEC)).status, 'skipped');
      assertEqual(calls('ModifyColumn').length, 0);
      assertDeepEqual(await column('Preferences_Widget', 'Inst_instance'), ['2'], 'la valeur d\'origine est intacte');
    });

    it('sans métadonnées lisibles, ou pour une colonne qui n\'est pas du texte, rien n\'est converti', async function () {
      window.__mockSetTable('Preferences_Widget', { id: [1], Inst_instance: ['2'] });
      assertEqual((await window.CoreGrist.convertToReference('Preferences_Widget', SPEC)).status, 'skipped', 'types inconnus : on ne devine pas');
      await installMeta({ Preferences_Widget: { Inst_instance: 'Choice' }, Instances: { Instances: 'Text' } });
      assertEqual((await window.CoreGrist.convertToReference('Preferences_Widget', SPEC)).status, 'skipped', 'un Choice n\'est pas du texte à rapprocher');
      assertEqual(window.__TEST_CALLS__.length, 0);
    });

    it('sans option « lenient », une valeur sans correspondance BLOQUE la conversion : rien n\'est écrit et les valeurs en cause sont rendues', async function () {
      await installMeta({ Preferences_Widget: { Inst_instance: 'Text' }, Instances: { Instances: 'Text' } });
      window.__mockSetTable('Preferences_Widget', { id: [1, 2], Inst_instance: ['2', 'Mon texte'] });
      window.__mockSetTable('Instances', { id: [1, 2], Instances: ['CTO', 'Comité'] });
      const result = await window.CoreGrist.convertToReference('Preferences_Widget', SPEC, { match: window.CoreGrist.matchById });
      assertEqual(result.status, 'blocked');
      assertDeepEqual(result.unmatched, ['Mon texte']);
      assertEqual(calls('ModifyColumn').length, 0);
      assertDeepEqual(await column('Preferences_Widget', 'Inst_instance'), ['2', 'Mon texte'], 'rien n\'a changé');
    });
  });

  // ===========================================================================================================
  describe('Références plutôt que texte — page Instances : dernière instance ouverte (Preferences_Widget.Inst_instance)', function () {
    it('au chargement des préférences, une colonne créée en texte est convertie en référence vers Instances, valeur gardée', async function () {
      await installMeta({ Preferences_Widget: PREFS_META, Instances: { Instances: 'Text' } });
      window.__mockSetTable('Preferences_Widget', { id: [1], Email_utilisateur: [''], Inst_instance: ['2'] });
      window.__mockSetTable('Instances', { id: [1, 2], Instances: ['CTO Innovation', 'Comité innovation'] });
      cacheRowId(1);
      await window.loadInstancesUserPreferences();
      assertEqual(window.CoreGrist.columnType('Preferences_Widget', 'Inst_instance'), 'Ref:Instances');
      assertDeepEqual(await column('Preferences_Widget', 'Inst_instance'), [2]);
    });

    it('document sans la colonne : elle est créée directement en référence vers Instances (colonne affichée réglée), jamais en texte', async function () {
      const meta = Object.assign({}, PREFS_META); delete meta.Inst_instance;
      await installMeta({ Preferences_Widget: meta, Instances: { Instances: 'Text' } });
      window.__mockSetTable('Preferences_Widget', { id: [1], Email_utilisateur: [''] });
      window.__mockSetTable('Instances', { id: [1], Instances: ['CTO Innovation'] });
      await window.loadInstancesUserPreferences();
      const added = calls('AddColumn').find(c => c.table === 'Preferences_Widget' && c.colId === 'Inst_instance');
      assertTrue(!!added, 'colonne créée');
      assertEqual(added.colInfo.type, 'Ref:Instances');
      assertEqual(window.CoreGrist.columnType('Preferences_Widget', 'Inst_instance'), 'Ref:Instances', 'type connu tout de suite');
      assertTrue(calls('SetDisplayFormula').some(c => c.formula === '$Inst_instance.Instances'), 'colonne affichée : le nom de l\'instance');
    });

    it('sans table Instances dans le document, la colonne reste du texte et le démarrage ne tombe pas', async function () {
      const meta = Object.assign({}, PREFS_META); delete meta.Inst_instance;
      await installMeta({ Preferences_Widget: meta });
      window.__mockSetTable('Preferences_Widget', { id: [1], Email_utilisateur: [''] });
      await window.loadInstancesUserPreferences();
      const added = calls('AddColumn').find(c => c.table === 'Preferences_Widget' && c.colId === 'Inst_instance');
      assertEqual(added && added.colInfo.type, 'Text');
      assertEqual(calls('ModifyColumn').length, 0);
    });
  });

  // ===========================================================================================================
  describe('Références plutôt que texte — page To Do : « C\'est moi » (Preferences_Widget.Todo_personne)', function () {
    const TODO_META = { Email_utilisateur: 'Text', Todo_onglet_actif: 'Text', Todo_vue: 'Text', Todo_personne: 'Text', Todo_email: 'Text', Todo_notif_repliees: 'Text', Todo_conv_repliees: 'Text', Todo_install_repliees: 'Text' };
    async function loadFixtureState() {
      const tables = await window.CoreGrist.loadAllTables();
      Object.entries(tables).forEach(([name, data]) => window.CoreState.setTable(name, data));
    }

    it('au chargement, le numéro de fiche écrit en texte devient une référence vers l\'Annuaire, et la personne est reconnue', async function () {
      await loadFixtureState();
      await installMeta({ Preferences_Widget: TODO_META, Annuaire: { nom_et_Prenom: 'Text' } });
      window.__mockSetTable('Preferences_Widget', { id: [1], Email_utilisateur: [''], Todo_email: [''], Todo_personne: ['1'] });
      cacheRowId(1);
      await window.loadTodoUserPreferences();
      assertEqual(window.CoreGrist.columnType('Preferences_Widget', 'Todo_personne'), 'Ref:Annuaire');
      assertDeepEqual(await column('Preferences_Widget', 'Todo_personne'), [1], 'la fiche 1 est gardée');
      window.renderTodo();
      assertTrue(document.getElementById('todo-identify-notice').hidden, 'la personne choisie est retrouvée, sans redemander « Qui êtes-vous ? »');
    });

    it('une référence vide (0) vaut « personne » : la page redemande qui est la personne ; le choix se réécrit comme le numéro de la fiche', async function () {
      await loadFixtureState();
      await installMeta({ Preferences_Widget: Object.assign({}, TODO_META, { Todo_personne: 'Ref:Annuaire' }), Annuaire: { nom_et_Prenom: 'Text' } });
      window.__mockSetTable('Preferences_Widget', { id: [1], Email_utilisateur: [''], Todo_email: [''], Todo_personne: [0] });
      cacheRowId(1);
      await window.loadTodoUserPreferences();
      window.renderTodo();
      assertFalse(document.getElementById('todo-identify-notice').hidden, 'référence vide : non identifié');
      assertEqual(calls('ModifyColumn').filter(c => c.colId === 'Todo_personne').length, 0, 'déjà une référence : aucune conversion');
      const me = document.getElementById('todo-me-select');
      me.value = '2'; fire(me, 'change');
      await new Promise(resolve => setTimeout(resolve, 20));
      assertDeepEqual(await column('Preferences_Widget', 'Todo_personne'), [2], 'écrit comme le numéro de la fiche (un nombre)');
    });
  });

  // ===========================================================================================================
  describe('Références plutôt que texte — Instances : les cinq modèles de mail et de courrier (Publipostage+)', function () {
    const DATA = () => ({ id: [1, 2], Instances: ['CTO Innovation', 'Comité innovation'], Modele_invitation: ['Invitation CTO', 'Invitation invité'], Modele_invitation_specifique: ['', ''], Modele_CR: ['invitation cto', ''], Modele_notification: ['', ''], Modele_courrier_notification: ['', ''] });

    it('la table des modèles est retrouvée sous ses deux noms possibles (Publipostage_Templates, puis Publipostage_Modeles) ; sans aucune, les colonnes restent du texte', async function () {
      await installMeta({ Instances: textModels() });
      assertEqual(await D().findModelsTable(), '');
      await installMeta({ Instances: textModels(), Publipostage_Modeles: { Nom: 'Text' } });
      assertEqual(await D().findModelsTable(), 'Publipostage_Modeles');
      await installMeta({ Instances: textModels(), Publipostage_Modeles: { Nom: 'Text' }, Publipostage_Templates: { Name: 'Text' } });
      assertEqual(await D().findModelsTable(), 'Publipostage_Templates', 'la nouvelle table d\'abord, comme VisaMail');
      assertDeepEqual(D().instancesColumns('').filter(c => D().MODEL_COLUMN_IDS.includes(c.id)).map(c => c.type), ['Text', 'Text', 'Text', 'Text', 'Text']);
      const refs = D().instancesColumns('Publipostage_Modeles').filter(c => D().MODEL_COLUMN_IDS.includes(c.id));
      assertDeepEqual(refs.map(c => c.type), Array(5).fill('Ref:Publipostage_Modeles'));
      assertEqual(refs[0].display.column, 'Nom', 'l\'ancienne table se nomme par « Nom »');
      assertEqual(D().instancesColumns('Publipostage_Templates')[5].display.column, 'Name');
      assertTrue(refs.every(c => !/^Nom du modèle/.test(c.description)), 'la bulle d\'aide ne parle plus d\'un nom');
    });

    it('les cinq colonnes texte sont converties en place : chaque nom devient la ligne du modèle (majuscules ignorées si un seul modèle convient), un vide devient « aucun »', async function () {
      await installMeta({ Instances: textModels(), Publipostage_Templates: { Name: 'Text' } });
      window.__mockSetTable('Instances', DATA());
      window.__mockSetTable('Publipostage_Templates', TEMPLATES());
      const out = await D().convertModelColumns('Publipostage_Templates');
      assertDeepEqual(out.converted, MODEL_IDS);
      assertEqual(out.blocked.length, 0);
      assertDeepEqual(await column('Instances', 'Modele_invitation'), [7, 9]);
      assertDeepEqual(await column('Instances', 'Modele_CR'), [7, 0], 'invitation cto retrouvé malgré la casse ; vide = aucun');
      assertDeepEqual(await column('Instances', 'Modele_notification'), [0, 0]);
      MODEL_IDS.forEach(id => assertEqual(window.CoreGrist.columnType('Instances', id), 'Ref:Publipostage_Templates'));
      assertTrue(calls('SetDisplayFormula').some(c => c.table === 'Instances' && c.formula === '$Modele_CR.Name'), 'le nom du modèle est affiché, pas un numéro');
      assertIncludes(toastText(), 'converties en références', 'Antoine est prévenu une fois');
    });

    it('un nom qui ne correspond à aucun modèle BLOQUE seulement sa colonne : rien n\'y est écrit, le message dit quel nom corriger', async function () {
      await installMeta({ Instances: textModels(), Publipostage_Templates: { Name: 'Text' } });
      const data = DATA(); data.Modele_notification = ['Ancien modèle', ''];
      window.__mockSetTable('Instances', data);
      window.__mockSetTable('Publipostage_Templates', TEMPLATES());
      const out = await D().convertModelColumns('Publipostage_Templates');
      assertDeepEqual(out.blocked, [{ id: 'Modele_notification', unmatched: ['Ancien modèle'] }]);
      assertEqual(out.converted.length, 4, 'les autres colonnes sont converties');
      assertDeepEqual(await column('Instances', 'Modele_notification'), ['Ancien modèle', ''], 'la valeur d\'origine est intacte');
      assertEqual(window.CoreGrist.columnType('Instances', 'Modele_notification'), 'Text');
      assertIncludes(toastText(), 'Ancien modèle');
      assertIncludes(toastText(), 'Modele_notification');
    });

    it('sans table de modèles : aucune conversion, aucune écriture', async function () {
      await installMeta({ Instances: textModels() });
      window.__mockSetTable('Instances', DATA());
      const out = await D().convertModelColumns('');
      assertDeepEqual(out, { converted: [], blocked: [] });
      assertEqual(window.__TEST_CALLS__.length, 0);
    });

    it('lecture : une colonne en référence se lit comme un NOM (la table des modèles est lue avec) ; un modèle supprimé se lit « aucun » ; le texte d\'avant se lit comme avant', async function () {
      await installMeta({ Instances: Object.assign(textModels(), { Modele_CR: 'Ref:Publipostage_Templates', Modele_invitation: 'Ref:Publipostage_Templates' }), Publipostage_Templates: { Name: 'Text' } });
      const data = DATA(); data.Modele_invitation = [7, 42]; data.Modele_CR = [9, 0]; data.Modele_notification = ['Notification mail', ''];
      window.__mockSetTable('Instances', data);
      window.__mockSetTable('Publipostage_Templates', TEMPLATES());
      const raw = await D().fetchAll();
      assertEqual(raw.Publipostage_Templates.length, 2, 'la table des modèles est lue');
      const model = D().buildModel(raw, {});
      const cto = model.instances.find(i => i.id === 1).cfg, comite = model.instances.find(i => i.id === 2).cfg;
      assertEqual(cto.modInvitation, 'Invitation CTO');
      assertEqual(cto.modCr, 'Invitation invité');
      assertEqual(cto.modNotif, 'Notification mail', 'colonne encore en texte : le nom tel quel');
      assertEqual(comite.modInvitation, '', 'modèle 42 disparu');
      assertEqual(comite.modCr, '', 'référence vide');
    });

    it('écriture : le nom choisi s\'écrit comme l\'identifiant du modèle (0 pour « aucun ») quand la colonne est une référence, comme le nom quand elle est du texte ; un nom inconnu est refusé', async function () {
      await installMeta({ Instances: Object.assign(textModels(), { Modele_CR: 'Ref:Publipostage_Templates' }), Publipostage_Templates: { Name: 'Text' } });
      const raw = { Publipostage_Templates: [{ id: 7, Name: 'Invitation CTO' }, { id: 9, Name: 'Invitation invité' }] };
      assertEqual(D().modelWriteValue(raw, 'Modele_CR', 'Invitation invité'), 9);
      assertEqual(D().modelWriteValue(raw, 'Modele_CR', ''), 0, 'aucun modèle');
      assertEqual(D().modelWriteValue(raw, 'Modele_CR', 'Inconnu'), null, 'une référence ne retient pas un texte inconnu');
      assertEqual(D().modelWriteValue(raw, 'Modele_notification', 'Notification mail'), 'Notification mail', 'colonne encore en texte : le nom');
    });

    it('une colonne créée par le widget quand la table de modèles existe est directement une référence (colonne affichée réglée) ; sans cette table, du texte', async function () {
      await installMeta({ Instances: { Instances: 'Text' }, Publipostage_Modeles: { Nom: 'Text' } });
      window.__mockSetTable('Instances', { id: [1], Instances: ['CTO'] });
      window.__mockSetTable('Publipostage_Modeles', { id: [3], Nom: ['Invitation CTO'] });
      await D().ensureSchema();
      const created = calls('AddColumn').filter(c => c.table === 'Instances' && MODEL_IDS.includes(c.colId));
      assertEqual(created.length, 5);
      assertTrue(created.every(c => c.colInfo.type === 'Ref:Publipostage_Modeles'), 'cinq références vers l\'ancienne table');
      assertTrue(calls('SetDisplayFormula').some(c => c.table === 'Instances' && c.formula === '$Modele_CR.Nom'));
    });
  });
})();
