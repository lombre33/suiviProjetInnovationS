/**
 * Non-regression suite : description du projet et commentaire de la partie finance d'UB Invest dans l'outil d'import financier — 30/11/2026.
 *
 * Antoine : « l'export UB Invest récupère la description et les commentaires sur la partie finance des projets, j'en ai besoin aussi : que le script puisse les envoyer dans le
 * formulaire, que tu les stockes, que tu me les affiches en info-bulle au clic dans l'interface de review, et à stocker proprement dans la table Projets après import ».
 *
 *  - deux colonnes FACULTATIVES de l'export (« Description du projet », « Commentaire financement ») : colonnes et champs du formulaire créés par le widget ;
 *  - la description est celle du projet, le commentaire est propre à chaque OPE (précédé du N° OPE quand le projet en a plusieurs, du financeur quand ils en disent plusieurs) ;
 *  - elles s'écrivent dans deux colonnes NEUVES de Projets (`Description_UB_Invest`, `Commentaire_financement_UB_Invest`), créées par le widget juste avant d'écrire :
 *    `Description_rapide_projet` et `Commentaire_ligne_OPE`, saisis par l'équipe, ne sont jamais touchés ;
 *  - une valeur identique ne s'écrit pas, une valeur absente de l'export n'efface rien ;
 *  - un ⓘ dans la cellule du projet ouvre une bulle (description, commentaires, état de l'écriture).
 */
(function () {
  'use strict';

  const L = () => window.ImportHistoriqueLogic;
  const P = () => window.ImportHistoriquePage;
  const byId = id => document.getElementById(id);
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

  const columnar = (rows, columns) => {
    const out = { id: rows.map(row => row.id) };
    columns.forEach(col => { out[col] = rows.map(row => (row[col] === undefined ? null : row[col])); });
    return out;
  };
  const toTable = rows => columnar(rows, Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(key => key !== 'id'))));
  const withIds = rows => rows.map((row, i) => Object.assign({ id: i + 1 }, row));
  const line = (ope, financeur, extra = {}, project = 'Projet Textes') => Object.assign({
    Programme: 'FARE', Projet: project, Financeur: financeur, Financeurs_du_projet: 'InnovationS', N_OPE: ope, Ligne_budgetaire: 'CRB / SO', Date_debut: UTC(2024, 1, 1),
    Date_fin: UTC(2027, 12, 31), Structure: 'LAB1', Montant_attribue: 1000
  }, extra);
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }];
  const STRUCTURES = [{ id: 1, Acronyme: 'LAB1', Nom_Complet: 'Laboratoire fictif' }];
  const NOW = Date.UTC(2026, 10, 30);

  const entriesOf = journal => { const lines = L().latestVersions(withIds(journal)).lines; return L().groupProjects(lines, L().checkLines(lines)).entries; };
  function build({ journal, projets = [], lignes = [], withTexts = true }) {
    const grouped = entriesOf(journal);
    const ctx = L().buildContext({ projets, lignes, programmes: PROGRAMMES, structures: STRUCTURES, withTexts });
    const matches = new Map(grouped.map(entry => [entry.key, L().matchEntry(entry, ctx)]));
    return { ctx, entries: grouped, table: L().buildTable({ entries: grouped, matches, decisions: new Map(), edits: new Map(), ctx, now: NOW }) };
  }
  const projectOps = plan => plan.phase1.concat(plan.phase2).filter(op => op.table === 'Projets');

  describe('Import — description et commentaire finance : lecture de l\'export et regroupement par projet', function () {
    it('les deux colonnes sont facultatives : lues quand elles sont là, un export sans elles reste accepté', function () {
      const headers = ['Programme', 'Projet', 'Financeur', 'Financeurs du projet', 'N° OPE', 'Libellé opération', 'Ligne budgétaire', 'Date début', 'Date fin', 'Montant attribué', 'Part du projet',
        'Attribué 2022', 'Attribué 2023', 'Attribué 2024', 'Attribué 2025', 'Attribué 2026', 'Consommé AE', 'Consommé CP', 'Disponible AE', 'Disponible CP', 'Statuts', 'N° décision', 'Structure', 'Établissement'];
      const extra = ['Description du projet', 'Commentaire financement'];
      const rowOf = withExtra => headers.concat(withExtra ? extra : []).map(h => (h === 'N° OPE' ? 'A-1' : h === 'Projet' ? 'P' : h === 'Description du projet' ? 'Un projet de test.' : h === 'Commentaire financement' ? 'À revoir en 2027.' : /Date/.test(h) ? 45000 : ''));
      const now = new Date(Date.UTC(2026, 10, 30, 12, 0, 0));
      const withCols = L().readExport([headers.concat(extra), rowOf(true)], now, () => UTC(2024, 1, 1));
      assertEqual(withCols.missing.length, 0); assertEqual(withCols.records[0].Description_du_projet, 'Un projet de test.'); assertEqual(withCols.records[0].Commentaire_financement, 'À revoir en 2027.');
      assertEqual(withCols.unknown.length, 0, 'ces colonnes ne sont pas « inconnues »');
      const without = L().readExport([headers, rowOf(false)], now, () => UTC(2024, 1, 1));
      assertEqual(without.missing.length, 0); assertEqual(without.records.length, 1); assertEqual(without.records[0].Commentaire_financement, undefined);
    });

    it('les colonnes et les champs du formulaire sont créés par le widget (libellés exacts de l\'export)', function () {
      const cols = L().SOURCE_COLUMNS.filter(col => ['Description_du_projet', 'Commentaire_financement'].includes(col.id));
      assertDeepEqual(cols.map(col => [col.label, col.type]), [['Description du projet', 'Text'], ['Commentaire financement', 'Text']]);
    });

    it('un projet porte sa description ; le commentaire est celui de son OPE, sans préfixe quand il n\'a qu\'une OPE', function () {
      const [entry] = entriesOf([line('OPE-1', 'InnovationS', { Description_du_projet: 'Décrit le projet.', Commentaire_financement: 'Solde à verser.' })]);
      assertEqual(entry.description, 'Décrit le projet.'); assertEqual(entry.opes[0].comment, 'Solde à verser.'); assertEqual(entry.comment, 'Solde à verser.');
    });

    it('plusieurs OPE : un bloc par OPE commentée, précédé de son N° OPE ; une OPE sans commentaire n\'apparaît pas', function () {
      const [entry] = entriesOf([line('OPE-1', 'InnovationS', { Commentaire_financement: 'Premier.' }), line('OPE-2', 'InnovationS', { Commentaire_financement: 'Second.' }), line('OPE-3', 'InnovationS')]);
      assertEqual(entry.comment, 'OPE-1 : Premier.\n\nOPE-2 : Second.');
    });

    it('une même OPE financée par deux financeurs : le texte commun n\'est pas répété, des textes différents sont précédés du financeur', function () {
      const same = entriesOf([line('OPE-1', 'InnovationS', { Commentaire_financement: 'Pareil.' }), line('OPE-1', 'IDEX', { Commentaire_financement: 'Pareil.' })])[0];
      assertEqual(same.opes[0].comment, 'Pareil.');
      const differ = entriesOf([line('OPE-1', 'InnovationS', { Commentaire_financement: 'Côté InnovationS.' }), line('OPE-1', 'IDEX', { Commentaire_financement: 'Côté IDEX.' })])[0];
      assertEqual(differ.opes[0].comment, 'InnovationS : Côté InnovationS.\nIDEX : Côté IDEX.');
    });

    it('sans ces colonnes (ancien export) : ni description ni commentaire', function () {
      const [entry] = entriesOf([line('OPE-1', 'InnovationS')]);
      assertEqual(entry.description, ''); assertEqual(entry.comment, ''); assertEqual(entry.opes[0].comment, '');
    });
  });

  describe('Import — description et commentaire finance : ce qui s\'écrit dans Projets', function () {
    const journal = [line('OPE-1', 'InnovationS', { Description_du_projet: 'Décrit le projet.', Commentaire_financement: 'Solde à verser.' })];

    it('projet CRÉÉ : les deux textes partent dans les colonnes neuves de Projets, leurs colonnes sont à créer, un compteur à part', function () {
      const { table } = build({ journal }), plan = table.plan;
      const [op] = projectOps(plan).filter(item => item.kind === 'add');
      assertEqual(op.fields.Description_UB_Invest, 'Décrit le projet.'); assertEqual(op.fields.Commentaire_financement_UB_Invest, 'Solde à verser.');
      assertEqual(op.fields.Description_rapide_projet, undefined, 'la description rapide (notifications) n\'est jamais touchée');
      assertEqual(op.fields.Commentaire_ligne_OPE, undefined, 'le commentaire saisi à la main non plus');
      assertTrue(plan.neededTexts); assertEqual(plan.counts.textesEcrits, 1);
    });

    it('sans l\'option withTexts (comme avant), rien n\'est écrit', function () {
      const { table } = build({ journal, withTexts: false });
      const [op] = projectOps(table.plan);
      assertEqual(op.fields.Description_UB_Invest, undefined); assertFalse(table.plan.neededTexts); assertEqual(table.plan.counts.textesEcrits, 0);
    });

    const existing = extra => [Object.assign({ id: 10, Acronyme: 'TEXTES', Projet: 'Projet Textes', Programme: 1, Ligne_OPE: ['L', 1], Date_debut_Projet: UTC(2024, 1, 1), Date_de_fin_Projet: UTC(2027, 12, 31),
      Statut_operationnel_projet: 'en cours' }, extra)];
    const lignes = [{ id: 1, N_OPE: 'OPE-1', installe_chez: 1 }];

    it('projet EXISTANT, colonnes vides : le texte s\'écrit (avec l\'ancienne valeur pour l\'annulation) ; le projet n\'est pas « complété » pour autant', function () {
      const { table } = build({ journal, projets: existing({}), lignes }), plan = table.plan;
      assertEqual(table.rows[0].state, 'same', 'les cellules du tableau ne changent pas');
      const [op] = projectOps(plan);
      assertEqual(op.kind, 'update'); assertEqual(op.id, 10);
      assertDeepEqual(op.fields, { Description_UB_Invest: 'Décrit le projet.', Commentaire_financement_UB_Invest: 'Solde à verser.' });
      assertDeepEqual(op.before, { Description_UB_Invest: '', Commentaire_financement_UB_Invest: '' });
      assertEqual(plan.counts.projetsLies, 0, 'seulement des textes : pas un projet complété'); assertEqual(plan.counts.textesEcrits, 1); assertEqual(plan.counts.dejaAJour, 0);
    });

    it('un texte identique à celui de Projets (même à des espaces près) ne s\'écrit pas ; un texte différent le remplace, l\'ancien est gardé pour l\'annulation', function () {
      const same = build({ journal, projets: existing({ Description_UB_Invest: 'Décrit  le projet. ', Commentaire_financement_UB_Invest: 'Solde à verser.' }), lignes }).table.plan;
      assertEqual(projectOps(same).length, 0, 'rien à écrire'); assertEqual(same.counts.textesEcrits, 0); assertEqual(same.counts.dejaAJour, 1);
      const changed = build({ journal, projets: existing({ Description_UB_Invest: 'Ancienne description.', Commentaire_financement_UB_Invest: 'Solde à verser.' }), lignes }).table.plan;
      const [op] = projectOps(changed);
      assertDeepEqual(op.fields, { Description_UB_Invest: 'Décrit le projet.' }); assertDeepEqual(op.before, { Description_UB_Invest: 'Ancienne description.' });
    });

    it('une valeur absente de l\'export n\'efface jamais celle de Projets', function () {
      const { table } = build({ journal: [line('OPE-1', 'InnovationS')], projets: existing({ Description_UB_Invest: 'Déjà là.', Commentaire_financement_UB_Invest: 'Déjà là aussi.' }), lignes });
      assertEqual(projectOps(table.plan).length, 0);
    });

    it('avec d\'autres changements du projet (ici le programme à compléter), le texte part dans la même écriture et le projet est bien « complété »', function () {
      const { table } = build({ journal, projets: existing({ Programme: 0 }), lignes }), plan = table.plan;
      const ops = projectOps(plan);
      assertEqual(ops.length, 1);
      assertEqual(ops[0].fields.Programme, 1); assertEqual(ops[0].fields.Description_UB_Invest, 'Décrit le projet.');
      assertEqual(plan.counts.projetsLies, 1); assertEqual(plan.counts.textesEcrits, 1);
    });
  });

  describe('Import — description et commentaire finance : la page (bulle ⓘ, écriture, journal)', function () {
    async function setup(journalRows, projets) {
      window.__mockSetTable('Import_Financements', toTable(withIds(journalRows)));
      window.__mockSetTable('Projets', toTable(projets || [{ id: 10, Acronyme: 'ALPHA', Projet: 'Projet Alpha', Programme: 1, Ligne_OPE: ['L'] }]));
      window.__mockSetTable('Lignes_OPE', toTable([{ id: 1, N_OPE: 'OTHER', installe_chez: 0 }]));
      window.__mockSetTable('Programmes', toTable(PROGRAMMES));
      window.__mockSetTable('Structures', toTable(STRUCTURES));
      P().resetState();
      await P().open();
    }
    const rows = () => [
      line('OPE-1', 'InnovationS', { Description_du_projet: 'Décrit le projet.', Commentaire_financement: 'Solde à verser.' }),
      line('OPE-2', 'InnovationS', { Commentaire_financement: 'Second texte.' }),
      line('OPE-9', 'InnovationS', {}, 'Projet Sans Texte')
    ];
    const infoBtn = name => Array.from(document.querySelectorAll('[data-ih-info]')).find(btn => btn.getAttribute('data-ih-info') === name);

    it('un ⓘ n\'apparaît que sur les projets qui ont une description ou un commentaire ; un clic ouvre la bulle, Échap ou un clic ailleurs la ferme', async function () {
      await setup(rows());
      assertEqual(document.querySelectorAll('[data-ih-info]').length, 1, 'un seul projet a du texte');
      assertTrue(!infoBtn('projet sans texte'), 'pas d\'ⓘ sur l\'autre');
      const btn = infoBtn('projet textes');
      assertTrue(!!btn, 'ⓘ du projet');
      click(btn);
      const bubble = byId('ih-bubble');
      assertTrue(!!bubble, 'la bulle s\'ouvre');
      assertEqual(P().state.editing, null, 'ouvrir la bulle n\'ouvre pas le panneau d\'édition de la cellule');
      assertIncludes(bubble.textContent, 'Projet Textes'); assertIncludes(bubble.textContent, 'Décrit le projet.');
      assertIncludes(bubble.textContent, 'OPE-1'); assertIncludes(bubble.textContent, 'Solde à verser.'); assertIncludes(bubble.textContent, 'OPE-2'); assertIncludes(bubble.textContent, 'Second texte.');
      assertIncludes(bubble.textContent, 'À écrire dans Projets', 'l\'état de l\'écriture est dit');
      assertEqual(infoBtn('projet textes').getAttribute('aria-expanded'), 'true');
      byId('ih-root').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      assertFalse(!!byId('ih-bubble'), 'Échap ferme');
      click(infoBtn('projet textes')); assertTrue(!!byId('ih-bubble'));
      click(infoBtn('projet textes')); assertFalse(!!byId('ih-bubble'), 'un second clic sur le ⓘ referme');
      click(infoBtn('projet textes')); click(byId('ih-root').querySelector('.ih-bar')); assertFalse(!!byId('ih-bubble'), 'un clic ailleurs ferme');
    });

    it('cliquer une cellule du projet ouvre son panneau d\'édition et ferme la bulle', async function () {
      await setup(rows());
      click(infoBtn('projet textes')); assertTrue(!!byId('ih-bubble'));
      const cell = document.querySelector('[data-ih-cell="projet textes|acr"]'); assertTrue(!!cell); click(cell);
      assertFalse(!!byId('ih-bubble'), 'la bulle se ferme'); assertTrue(!!byId('ih-edit'), 'le panneau s\'ouvre');
    });

    it('écrire : les deux colonnes de Projets sont créées avant, le texte est écrit, la fenêtre et le message le disent ; la bulle dit ensuite « déjà dans Projets »', async function () {
      await setup(rows());
      window.__TEST_CALLS__.length = 0;
      click(byId('ih-write-open'));
      const ack = byId('ih-ack'); ack.checked = true; fire(ack, 'change');
      assertIncludes(byId('ih-write-modal').textContent, 'description ou son commentaire UB Invest');
      click(byId('ih-write'));
      await waitFor(() => document.querySelector('.ih-banner'), 'résultat de l\'écriture');
      assertIncludes(document.querySelector('.ih-banner').textContent, 'Écrit');
      assertIncludes(document.querySelector('.ih-banner').textContent, '2 colonnes créées dans Projets pour la description et le commentaire UB Invest');
      const added = window.__TEST_CALLS__.filter(call => call.type === 'AddColumn' && call.table === 'Projets' && /UB_Invest/.test(call.colId)).map(call => call.colId); // (les colonnes de l'OPE 2 sont créées aussi : le projet a deux OPE)
      assertDeepEqual(added, ['Description_UB_Invest', 'Commentaire_financement_UB_Invest']);
      const firstWrite = window.__TEST_CALLS__.findIndex(call => ['AddRecord', 'UpdateRecord'].includes(call.type) && call.table === 'Projets');
      assertTrue(window.__TEST_CALLS__.findIndex(call => call.colId === 'Description_UB_Invest') < firstWrite, 'les colonnes existent avant la première écriture dans Projets');
      const created = (await CoreGrist.getTable('Projets')).find(p => p.Projet === 'Projet Textes');
      assertTrue(!!created, 'projet créé');
      assertEqual(created.Description_UB_Invest, 'Décrit le projet.');
      assertEqual(created.Commentaire_financement_UB_Invest, 'OPE-1 : Solde à verser.\n\nOPE-2 : Second texte.');
      assertFalse('Description_rapide_projet' in created && !!created.Description_rapide_projet, 'la description rapide reste vide');
      assertEqual(document.querySelectorAll('[data-ih-info]').length, 0, 'le projet est maintenant sans différence : plus proposé d\'office');
      document.querySelector('[data-ih-filter="same"]').click();
      click(infoBtn('projet textes'));
      assertIncludes(byId('ih-bubble').textContent, 'Déjà dans Projets, identique');
    });
  });
})();
