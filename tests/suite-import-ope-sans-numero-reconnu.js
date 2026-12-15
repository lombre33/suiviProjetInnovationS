/**
 * Non-regression suite : le projet créé avec une « Ligne OPE sans numéro » est reconnu dès que l'import montre son OPE — 15/12/2026.
 *
 * Antoine (15/12, capture de la modale projet : « + Ligne OPE sans numéro (où elle sera ouverte) ») : « lorsque je crée un nouveau projet je vais quasiment à chaque fois faire cette option pour l'OPE.
 * Il faudra que dès qu'un import permet d'identifier le projet : 1. tant que pas d'OPE sur le projet on touche pas ; 2. quand l'OPE sera rattachée sur UB Invest, au prochain import qui le montre on
 * fusionne les deux sur l'OPE 1 (on garde les montants écrits dans Grist pour avoir la répartition par masse, mais on met le bon numéro d'OPE). »
 *
 * Règles (générales) :
 *  - un projet de Grist retrouvé par son nom EXACT (acronyme, titre complet, nom UB Invest retenu), qui porte une ligne OPE sans numéro à lui seul, face à un dossier d'export dont une OPE n'est nulle part
 *    dans Lignes_OPE, est reconnu sans question (pas de « À confirmer ») : l'OPE prend la ligne sans numéro (OPE 1), le budget par masse et l'action de la fiche projet ne bougent pas ;
 *  - tout autre cas par le nom reste « à confirmer » (nom seulement proche, projet sans ligne sans numéro, OPE déjà dans Grist, ligne sans numéro partagée, deux projets au même nom) ;
 *  - tant qu'UB Invest ne montre aucune OPE (ligne d'export sans N° OPE) : aucune ligne, aucune écriture, aucun souci ;
 *  - l'écriture se fait par id de ligne Grist, la valeur d'avant est gardée, le lot s'annule.
 */
(function () {
  'use strict';

  const L = () => window.ImportHistoriqueLogic;
  const P = () => window.ImportHistoriquePage;
  const UTC = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
  const byId = id => document.getElementById(id);
  const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true }));
  const withIds = rows => rows.map((row, i) => Object.assign({ id: i + 1 }, row));
  const columnar = rows => {
    const keys = Array.from(new Set(rows.flatMap(row => Object.keys(row)).filter(k => k !== 'id')));
    const out = { id: rows.map(row => row.id) };
    keys.forEach(k => { out[k] = rows.map(row => (row[k] === undefined ? null : row[k])); });
    return out;
  };
  const NOW = Date.UTC(2026, 11, 15);
  const PROGRAMMES = [{ id: 1, Programme: 'FARE' }];
  const SDC = 'Service Développement des compétences';
  const STRUCT = [{ id: 1, Acronyme: '', Nom_Complet: SDC }, { id: 2, Acronyme: 'AGRH', Nom_Complet: 'Direction des ressources humaines' }];
  const OPE = 'OPE-2026-0511';
  const TITLE = 'Chaire innovation en sciences participatives en santé';
  const exportLine = (name = TITLE, ope = OPE, extra = {}) => Object.assign({
    Programme: 'FARE', Projet: name, Financeur: 'InnovationS', Financeurs_du_projet: 'InnovationS', N_OPE: ope, Ligne_budgetaire: 'CRB / SO', Date_debut: UTC(2026, 1, 1), Date_fin: UTC(2028, 12, 31),
    Structure: 'AGRH', Montant_attribue: 178400
  }, extra);
  const actionCol = () => window.CoreOpes.actionColumn(1);
  const budget = () => ({ c2026_M10_Fonctionnement: 50000, c2027_M30_Personnel: 128400, [actionCol()]: 'Création de ligne' });
  const projet = extra => Object.assign({ id: 10, Acronyme: 'CHAIRE', Projet: TITLE, Programme: 1, Ligne_OPE: ['L', 1], Statut_operationnel_projet: 'en cours' }, budget(), extra);
  const blank = (number = '', extra) => Object.assign({ id: 1, N_OPE: number, installe_chez: 1 }, extra || {});
  const rankCols = /^(Ligne_OPE|c20\d\d_|Action_ligne_OPE|Bailleur|Commentaire_ligne_OPE)/;

  function build({ journal = [exportLine()], projets = [projet()], lignes = [blank()], decide = null, edits = new Map(), aliases = null, withAmounts = false }) {
    const lines = L().latestVersions(withIds(journal)).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
    const ctx = L().buildContext({ projets, lignes, programmes: PROGRAMMES, structures: STRUCT, withAmounts });
    const matches = L().matchAll ? L().matchAll(grouped.entries, ctx) : new Map(grouped.entries.map(entry => [entry.key, L().matchEntry(entry, ctx)]));
    const decisions = new Map();
    if (decide) grouped.entries.forEach(entry => { const d = decide(entry); if (d) decisions.set(entry.key, d); });
    const table = L().buildTable({ entries: grouped.entries, matches, decisions, edits, ctx, now: NOW });
    return { ctx, entries: grouped.entries, matches, table, row: table.rows[0] };
  }
  const nameForms = { 'titre complet': TITLE, 'acronyme': 'CHAIRE', 'titre sans casse ni accents': 'chaire innovation en sciences participatives en sante' };

  describe('Import UB Invest : un projet à « Ligne OPE sans numéro » est reconnu dès que son OPE apparaît', function () {
    it('titre complet ou acronyme exact : reconnu sans question, l\'OPE prend la ligne sans numéro (OPE 1), budget et action de la fiche projet intacts, valeur d\'avant gardée', function () {
      Object.keys(nameForms).forEach(form => {
        const { row, table } = build({ journal: [exportLine(nameForms[form])] });
        assertEqual(row.match.status, 'sure', `${form} : reconnu`); assertEqual(row.state, 'mod', `${form} : à écrire, pas « à confirmer »`);
        assertEqual(row.anomalies, 0, `${form} : rien d'orange`); assertEqual(table.plan.counts.aConfirmer, 0);
        assertTrue(row.lines[0].adopt && row.lines[0].existingId === 1 && row.lines[0].rank === 1, `${form} : la ligne sans numéro devient l'OPE 1`);
        const ops = table.plan.phase1.filter(op => op.table === 'Lignes_OPE');
        assertEqual(ops.length, 1, `${form} : une seule écriture de ligne OPE, aucune ligne créée`); assertEqual(ops[0].kind, 'update'); assertEqual(ops[0].id, 1);
        assertEqual(ops[0].fields.N_OPE, OPE); assertEqual(ops[0].before.N_OPE, '', 'valeur d\'avant gardée (annulable)');
        assertFalse(table.plan.phase2.some(op => op.table === 'Projets' && Object.keys(op.fields).some(col => rankCols.test(col))), `${form} : rangs, budget et action de la fiche projet intacts`);
      });
    });

    it('nom UB Invest retenu (Noms_UB_Invest) : reconnu aussi', function () {
      const { row } = build({ journal: [exportLine('Chaire santé participative')], projets: [projet({ Noms_UB_Invest: 'Chaire santé participative' })] });
      assertEqual(row.match.status, 'sure'); assertEqual(row.anomalies, 0); assertTrue(row.lines[0].adopt);
    });

    it('balayage : toute écriture de « pas de numéro » (vide, espaces, « N° à venir », avec ou sans structure) × chaque façon d\'écrire le nom exact = reconnu et repris en OPE 1', function () {
      ['', '   ', 'N° à venir', 'N° à venir · ' + SDC, 'n° a venir', 'N°A VENIR'].forEach(number => {
        Object.keys(nameForms).forEach(form => {
          const { row, table } = build({ journal: [exportLine(nameForms[form])], lignes: [blank(number)] });
          assertEqual(row.match.status, 'sure', `« ${number} » / ${form}`); assertTrue(row.lines[0].adopt && row.lines[0].rank === 1);
          assertEqual(table.plan.phase1.filter(op => op.table === 'Lignes_OPE' && op.kind === 'add').length, 0, `« ${number} » : aucune ligne créée`);
        });
      });
    });

    it('la ligne sans numéro peut être dans un autre rang que l\'OPE 1 : elle est reprise de même', function () {
      const { row } = build({ projets: [projet({ Ligne_OPE: ['L'], Ligne_OPE_2: ['L', 1] })] });
      assertEqual(row.match.status, 'sure'); assertTrue(row.lines[0].adopt && row.lines[0].existingId === 1);
    });

    it('les AUTRES cas par le nom restent « à confirmer » : nom seulement proche, projet sans ligne sans numéro, OPE déjà dans Grist, ligne sans numéro partagée', function () {
      const asked = (label, args) => { const { row } = build(args); assertEqual(row.match.status, 'maybe', `${label} : le statut reste une question`); assertEqual(row.state, 'tbd', `${label} : à confirmer`); };
      asked('nom proche', { journal: [exportLine('Chaire innovation en sciences participatives')] });
      asked('projet sans ligne sans numéro (une vraie OPE)', { lignes: [blank('OPE-2025-0001')] });
      asked('OPE déjà dans Grist (aucune OPE nouvelle)', { lignes: [blank(), { id: 2, N_OPE: OPE, installe_chez: 2 }] });
      asked('ligne sans numéro rangée aussi par un autre projet', { projets: [projet(), projet({ id: 11, Acronyme: 'AUTRE', Projet: 'Un autre projet' })] });
    });

    it('deux projets de Grist au même nom (ligne initiale et réattribution) : jamais reconnu d\'office', function () {
      const { row } = build({ projets: [projet(), projet({ id: 11, Ligne_OPE: ['L', 2], Type_projet: 'reattribution' })], lignes: [blank(), { id: 2, N_OPE: 'OPE-2025-0009', installe_chez: 1 }] });
      assertEqual(row.match.status, 'maybe'); assertEqual(row.state, 'tbd');
    });

    it('garde-fous du fil expert : plusieurs OPE nouvelles pour le projet, plusieurs lignes sans numéro, ou un acronyme porté par deux projets : rien n\'est deviné, « à confirmer »', function () {
      const two = build({ journal: [exportLine(TITLE, OPE), exportLine(TITLE, 'OPE-2026-0512')] });
      assertEqual(two.row.match.status, 'maybe', 'deux OPE nouvelles : une seule peut prendre l\'OPE 1, laquelle ?'); assertEqual(two.row.state, 'tbd');
      const blanks = build({ projets: [projet({ Ligne_OPE: ['L', 1, 3] })], lignes: [blank(), blank('N° à venir', { id: 3 })] });
      assertEqual(blanks.row.match.status, 'maybe', 'deux lignes sans numéro : laquelle recevrait le N° ?');
      const sameAcronym = build({ journal: [exportLine('CHAIRE')], projets: [projet(), projet({ id: 11, Projet: 'Une autre chaire', Ligne_OPE: ['L', 2] })], lignes: [blank(), { id: 2, N_OPE: 'OPE-2025-0002', installe_chez: 1 }] });
      assertTrue(sameAcronym.row.match.status !== 'sure', 'deux projets portent l\'acronyme : jamais un choix à la place de la personne');
    });

    it('la raison est dite en français clair (« trouvé par même titre complet + ligne sans N° OPE »)', function () {
      const { row } = build({});
      assertIncludes(row.match.reason, 'ligne sans N° OPE'); assertTrue(!!row.match.awaiting);
    });

    it('un projet reconnu par un N° OPE ou un N° de décision n\'est pas changé : toujours « sûr », même sans ligne sans numéro', function () {
      const { row } = build({ projets: [projet({ Ligne_OPE: ['L', 2] })], lignes: [{ id: 2, N_OPE: OPE, installe_chez: 2 }] });
      assertEqual(row.match.status, 'sure'); assertEqual(row.match.rung, 1);
    });

    it('un dossier d\'export dont le nom n\'est pas le sien ne prend pas sa place : seul le dossier de même nom le reconnaît, l\'autre reste à confirmer', function () {
      const journal = [exportLine(TITLE, OPE), exportLine('Chaire de santé participative bis', 'OPE-2026-0512')];
      const { matches, entries } = build({ journal });
      const own = entries.find(entry => entry.name === TITLE), other = entries.find(entry => entry.name !== TITLE);
      assertEqual(matches.get(own.key).status, 'sure');
      assertTrue(matches.get(other.key).status !== 'sure', 'l\'autre dossier n\'est pas reconnu d\'office');
    });
  });

  describe('Import UB Invest : ce que la ligne sans numéro reçoit d\'UB Invest se voit « avant → après » et s\'annule', function () {
    it('un montant déjà saisi sur la ligne sans numéro est remplacé par celui d\'UB Invest (référentiel) mais jamais en silence : valeur d\'avant gardée pour l\'annulation et dite dans le récap ; le budget par masse de la fiche projet ne bouge pas', function () {
      const { table } = build({ journal: [exportLine(TITLE, OPE, { Montant_attribue: 178400, Consomme_AE: 20000 })], lignes: [blank('', { Montant_attribue: 40000, Consomme_AE: 1000 })], withAmounts: true });
      const op = table.plan.phase1.find(item => item.table === 'Lignes_OPE' && item.id === 1);
      assertTrue(!!op, 'une écriture sur la ligne sans numéro (par son id)'); assertEqual(op.kind, 'update'); assertEqual(op.fields.N_OPE, OPE);
      assertEqual(op.fields.Montant_attribue, 178400, 'le montant d\'UB Invest fait foi'); assertEqual(op.before.Montant_attribue, 40000, 'valeur d\'avant gardée');
      assertEqual(op.fields.Consomme_AE, 20000); assertEqual(op.before.Consomme_AE, 1000);
      const recap = window.ImportRecap.build(table), shown = JSON.stringify(recap.sections.montants.rows);
      const flat = shown.replace(/[\u00a0\u202f]/g, ' ');
      assertIncludes(flat, 'avant 40 000 €', 'le récap dit la valeur d\'avant du montant attribué'); assertIncludes(flat, 'avant 1 000 €', 'et celle du consommé');
      assertFalse(table.plan.phase2.some(item => item.table === 'Projets' && Object.keys(item.fields).some(col => rankCols.test(col))), 'budget par masse et action de la fiche projet intacts');
    });
    it('le récap dit le N° OPE posé (jamais « #id »), dans « Lignes OPE complétées » même quand la structure et les montants sont déjà ceux d\'UB Invest ou écrits en même temps : tuile = tableau', function () {
      [{ label: 'structure identique, montants à écrire', extra: {}, ligne: { installe_chez: 2 } },
       { label: 'structure différente, montants à écrire', extra: {}, ligne: { installe_chez: 1 } },
       { label: 'structure identique, rien d\'autre à écrire', extra: { Montant_attribue: null }, ligne: { installe_chez: 2 } }].forEach(cas => {
        const { table } = build({ journal: [exportLine(TITLE, OPE, Object.assign({ Structure: 'AGRH' }, cas.extra))], lignes: [blank('', cas.ligne)], withAmounts: true });
        const recap = window.ImportRecap.build(table), tile = recap.sections.opesCompletees;
        assertEqual(table.plan.counts.opesCompletees, 1, `${cas.label} : la ligne reprise est comptée « complétée » une fois`);
        assertEqual(tile.total, table.plan.counts.opesCompletees, `${cas.label} : la tuile et le tableau disent la même chose`);
        const flat = JSON.stringify(tile.rows).replace(/[\u00a0\u202f]/g, ' ');
        assertIncludes(flat, OPE, `${cas.label} : le N° OPE posé est montré`); assertIncludes(flat, 'avant : sans numéro', `${cas.label} : la ligne n\'en avait pas`);
        assertFalse(/"#1"|"t":"#/.test(JSON.stringify([tile.rows, (recap.sections.montants || { rows: [] }).rows])), `${cas.label} : jamais « #id » à la place du N° OPE`);
      });
    });
    it('une ligne sans numéro vide de montants : rien d\'avant à montrer, rien n\'est inventé', function () {
      const { table } = build({ journal: [exportLine(TITLE, OPE, { Montant_attribue: 178400 })], withAmounts: true });
      const op = table.plan.phase1.find(item => item.table === 'Lignes_OPE' && item.id === 1);
      assertTrue(op.before.Montant_attribue == null || op.before.Montant_attribue === 0, 'aucune valeur d\'avant saisie');
      assertEqual(op.fields.Montant_attribue, 178400);
    });
  });

  describe('Import UB Invest : tant qu\'UB Invest ne montre aucune OPE, rien n\'est touché (Antoine, 15/12 : « tant que pas d\'OPE sur le projet on touche pas »)', function () {
    it('un dossier d\'export sans N° OPE ne crée aucune ligne ni écriture, et le projet de Grist n\'a rien à régler', function () {
      const lines = L().latestVersions(withIds([exportLine(TITLE, '')])).lines, grouped = L().groupProjects(lines, L().checkLines(lines));
      const ctx = L().buildContext({ projets: [projet()], lignes: [blank()], programmes: PROGRAMMES, structures: STRUCT });
      assertEqual(grouped.entries.length, 0, 'aucun dossier importé : il n\'a pas d\'OPE');
      const table = L().buildTable({ entries: grouped.entries, matches: new Map(), decisions: new Map(), edits: new Map(), ctx, now: NOW });
      assertEqual(table.rows.length, 0); assertEqual(table.plan.actionCount, 0);
    });

    it('un projet à ligne sans numéro que l\'export ne cite pas n\'est ni modifié ni listé « à régler »', function () {
      const other = exportLine('Un autre projet', 'OPE-2026-0600');
      const { table } = build({ journal: [other], projets: [projet(), { id: 20, Acronyme: 'AUTRE', Projet: 'Un autre projet', Programme: 1, Ligne_OPE: ['L', 5] }], lignes: [blank(), { id: 5, N_OPE: 'OPE-2026-0600', installe_chez: 1 }] });
      assertFalse(table.plan.phase1.concat(table.plan.phase2).some(op => op.id === 10 || op.id === 1), 'ni le projet ni sa ligne sans numéro ne sont écrits');
    });
  });

  describe('Import UB Invest : la page reconnaît le projet à ligne sans numéro, l\'écrit, et l\'annule', function () {
    async function setup(opts = {}) {
      window.__mockSetTable('Import_Financements', columnar(withIds([exportLine()])));
      window.__mockSetTable('Projets', columnar([projet()])); window.__mockSetTable('Lignes_OPE', columnar([blank('', { Date_ouverture_OPE: UTC(2026, 1, 1) })]));
      window.__mockSetTable('Programmes', columnar(PROGRAMMES)); window.__mockSetTable('Structures', columnar(STRUCT));
      window.__mockSetTable('Import_Lots', columnar([]));
      P().resetState(); await P().open();
    }
    async function write() {
      click(byId('ih-write-open'));
      const box = byId('ih-ack'); box.checked = true; fire(box, 'change');
      click(byId('ih-write'));
      await waitFor(() => document.querySelector('.ih-banner, .ih-bilan'), 'résultat de l\'écriture');
    }

    it('aucune question « même projet ? » : la ligne est « Modification », « trouvé par même titre complet », rien en orange ; « Écrire » donne son numéro à la ligne, le budget reste', async function () {
      await setup();
      const row = P().state.table.rows[0];
      assertEqual(row.state, 'mod'); assertEqual(P().state.table.todo, 0, 'rien à régler');
      assertFalse(/Clique pour confirmer|même projet que/.test(document.querySelector('.ih-t tbody').textContent), 'aucune question sur le projet');
      assertIncludes(document.querySelector('.ih-t tbody').textContent.replace(/\s+/g, ' '), 'trouvé par même titre complet + ligne sans N° OPE');
      await write();
      const lignes = await CoreGrist.getTable('Lignes_OPE');
      assertEqual(lignes.length, 1, 'aucune ligne OPE créée'); assertEqual(lignes[0].N_OPE, OPE); assertEqual(lignes[0].id, 1);
      const projets = await CoreGrist.getTable('Projets');
      assertDeepEqual(projets[0].Ligne_OPE, ['L', 1], 'le projet range toujours sa ligne en OPE 1'); assertEqual(projets[0].c2026_M10_Fonctionnement, 50000); assertEqual(projets[0].c2027_M30_Personnel, 128400); assertEqual(projets[0][actionCol()], 'Création de ligne');
      assertEqual(P().state.bilan.problems.length, 0, JSON.stringify(P().state.bilan.problems));
      assertEqual(P().state.table.plan.counts.opesCompletees, 0, 'relu : plus rien à reprendre');
    });

    it('Grist refuse la reprise du numéro : l\'erreur exacte est dite, la ligne reste sans numéro', async function () {
      await setup();
      const api = CoreGrist.gristInstance.docApi, original = api.applyUserActions;
      api.applyUserActions = function (actions, ...rest) {
        if ((actions || []).some(a => a[0] === 'UpdateRecord' && a[1] === 'Lignes_OPE')) return Promise.reject(new Error('Grist refuse la ligne OPE : droits insuffisants'));
        return original.call(api, actions, ...rest);
      };
      try { await write(); } finally { api.applyUserActions = original; }
      const shown = (document.querySelector('.ih-banner, .ih-bilan') || {}).textContent + ' ' + JSON.stringify(P().state.bilan && P().state.bilan.error);
      assertIncludes(shown, 'droits insuffisants');
      assertEqual((await CoreGrist.getTable('Lignes_OPE'))[0].N_OPE || '', '', 'la ligne n\'a pas de numéro');
    });

    it('« Annuler ce lot » rend la ligne sans numéro, comme avant', async function () {
      await setup();
      await write();
      click(document.querySelector('[data-ih-undo]'));
      await waitFor(() => document.querySelector('[data-ih-undo-confirm]'), 'confirmation');
      click(document.querySelector('[data-ih-undo-confirm]'));
      await waitFor(() => /Lot annulé/.test(document.querySelector('.ih-banner').textContent), 'annulation');
      assertEqual((await CoreGrist.getTable('Lignes_OPE'))[0].N_OPE || '', '');
    });
  });
})();
