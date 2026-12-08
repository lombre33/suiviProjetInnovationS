/**
 * Non-regression suite : l'INTERRUPTEUR de création automatique de la page Instances (07/12/2026, incident).
 * Antoine a vu « Error accessing document [MetaTableModel: tableData not yet loaded] » en ouvrant Instances, juste après la création de Suivi_Instance.Duree_min par le widget ; la création
 * a été coupée le temps de comprendre, puis rétablie le 08/12 (Antoine : c'était une montée de version de Grist sur l'instance Dinum, pas le widget). L'interrupteur
 * `InstancesData.config.autoSchema` reste une coupure de secours : coupé, ouvrir la page ne crée ni table, ni colonne, ni conversion, ne touche aucune métadonnée (`_grist_*`) ; la page lit
 * ce qui existe, fonctionne sans les colonnes absentes, et dit laquelle créer quand on veut écrire dedans. `ensureSchema({ force: true })` reste la porte d'une création voulue.
 */
(function () {
  'use strict';

  const D = window.InstancesData;
  const setup = opts => window.__instancesTestSetup(opts);
  const root = () => document.getElementById('instances-root');
  const q = sel => root().querySelector(sel);
  const calls = () => window.__TEST_CALLS__;
  const STRUCTURE = ['AddTable', 'AddColumn', 'ModifyColumn', 'RenameColumn', 'RemoveColumn', 'RemoveTable', 'SetDisplayFormula'];
  const touchesStructure = c => STRUCTURE.indexOf(c.type) >= 0 || /^_grist_/.test(String(c.table || ''));
  const wait = ms => new Promise(r => setTimeout(r, ms));

  async function withFrozen(fn) {
    const was = D.config.autoSchema;
    D.config.autoSchema = false;
    try { await fn(); } finally { D.config.autoSchema = was; }
  }

  describe('Instances — interrupteur de la création automatique (coupé : aucune écriture de structure à l\'ouverture)', function () {
    it('la création automatique est rétablie par défaut (le widget crée lui-même ce dont il a besoin) ; l\'interrupteur reste', function () {
      assertEqual(D.DEFAULT_AUTO_SCHEMA, true, 'valeur de production depuis le 08/12/2026');
      assertEqual(typeof D.config.autoSchema, 'boolean');
    });

    it('par défaut, un document sans Duree_min ni Commentaire_cellule_op les voit créées à l\'ouverture (comme avant l\'incident)', async function () {
      const was = D.config.autoSchema;
      D.config.autoSchema = D.DEFAULT_AUTO_SCHEMA;
      try {
        window.__TEST_CALLS__.length = 0;
        await setup({ noPrefs: true, rows: d => { d.Suivi_Instance.forEach(r => { delete r.Duree_min; delete r.Commentaire_cellule_op; }); } });
        const added = calls().filter(c => c.type === 'AddColumn' && c.table === 'Suivi_Instance').map(c => c.colId);
        assertTrue(added.indexOf('Duree_min') >= 0 && added.indexOf('Commentaire_cellule_op') >= 0, 'colonnes créées : ' + added.join(', '));
      } finally { D.config.autoSchema = was; }
    });

    it('document sans Duree_min, sans tables Instance_* : la page s\'ouvre, aucune table, colonne, conversion ni métadonnée n\'est écrite', async function () {
      await withFrozen(async () => {
        window.__TEST_CALLS__.length = 0;
        await setup({ noPrefs: true, rows: d => { d.Suivi_Instance.forEach(r => { delete r.Duree_min; }); } });
        assertEqual(q('.in-band [data-v="fin"]').textContent.trim(), '12:30', 'la page s\'ouvre et lit la durée habituelle');
        const bad = calls().filter(touchesStructure);
        assertEqual(bad.length, 0, 'aucune écriture de structure : ' + bad.map(c => c.type + ' ' + c.table).join(', '));
      });
    });

    it('même un document auquel il manque plusieurs colonnes de la page : rien n\'est créé à l\'ouverture', async function () {
      await withFrozen(async () => {
        window.__TEST_CALLS__.length = 0;
        await setup({ noPrefs: true, rows: d => { d.Suivi_Instance.forEach(r => { delete r.Mail_invitation_le; delete r.CR_V0_le; delete r.Duree_min; }); d.Instances.forEach(r => { delete r.Etapes_actives; delete r.Relecteurs_CR; }); } });
        assertFalse(calls().some(touchesStructure), 'aucune écriture de structure');
        assertTrue(!!q('.in-band'), 'la page est affichée');
      });
    });

    it('le chargement des préférences ne crée ni table ni colonne et ne convertit rien (Preferences_Widget lue telle quelle)', async function () {
      await withFrozen(async () => {
        window.InstancesPage._reset();
        window.__TEST_CALLS__.length = 0;
        await window.loadInstancesUserPreferences();
        const bad = calls().filter(touchesStructure);
        assertEqual(bad.length, 0, 'aucune écriture de structure : ' + bad.map(c => c.type + ' ' + c.table).join(', '));
      });
    });

    it('sans la colonne Duree_min, changer l\'heure de fin n\'écrit rien et dit quelle colonne créer', async function () {
      await withFrozen(async () => {
        await setup({ noPrefs: true });
        const real = window.CoreGrist.knownColumns;
        window.CoreGrist.knownColumns = table => (table === 'Suivi_Instance' ? new Set(['id', 'Instance', 'Numero', 'date', 'Heure', 'Salle']) : real.call(window.CoreGrist, table));
        try {
          window.__TEST_CALLS__.length = 0;
          fireMouse(q('[data-act="menu"][data-v="fin"]'), 'click');
          const field = q('[data-chg="seance-fin"]');
          setValue(field, '13h15');
          fire(field, 'change');
          await wait(60);
          assertEqual(calls().filter(c => c.type === 'UpdateRecord').length, 0, 'aucune écriture');
          assertIncludes(document.getElementById('toast').textContent, 'Duree_min');
          assertIncludes(document.getElementById('toast').textContent, 'Entier');
          assertTrue(document.getElementById('toast').classList.contains('error'));
        } finally { window.CoreGrist.knownColumns = real; }
      });
    });

    it('ensureSchema({ force: true }) crée toujours ce qui manque : la création voulue reste possible', async function () {
      await withFrozen(async () => {
        window.InstancesPage._reset();
        window.__mockSetTable('Instances', { id: [1], Instances: ['CTO Innovation'] });
        window.__mockSetTable('Suivi_Instance', { id: [1], Instance: [1], Numero: ['1'], date: [0], Heure: [0], Salle: [0] });
        await window.CoreGrist.loadAllTables();
        window.__TEST_CALLS__.length = 0;
        const skipped = await D.ensureSchema();
        assertTrue(!!skipped.skipped && skipped.issues.length === 0, 'sans force : rien');
        assertEqual(calls().filter(touchesStructure).length, 0);
        await D.ensureSchema({ force: true });
        assertTrue(calls().some(c => c.type === 'AddColumn' && c.table === 'Suivi_Instance' && c.colId === 'Duree_min'), 'avec force : la colonne est créée');
      });
    });
  });
}());
